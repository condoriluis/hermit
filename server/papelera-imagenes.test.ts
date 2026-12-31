import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { test } from 'node:test'
import { setTimeout as esperar } from 'node:timers/promises'
import type { Card, PiezasDeTodos, SessionMeta } from '../shared/types.ts'
import { imagenPieza, piezasApi } from './piezas.ts'
import {
  apartadero,
  apartarHuerfanas,
  barrerApartadas,
  CARPETA_APARTADAS,
  limpiarNombre,
  NOMBRE_MAXIMO,
  nombresEn
} from './papelera-imagenes.ts'
import type { Sessions } from './sessions.ts'

/** Una papelera de mentira: anota lo que le llega y lo quita del disco, como la del sistema. */
function papeleraFalsa(fallan: string[] = []) {
  const recibidas: string[] = []
  return {
    recibidas,
    async papelera(rutas: string[]) {
      recibidas.push(...rutas)
      for (const r of rutas) if (!fallan.includes(r)) await rm(r, { force: true })
      return rutas.filter((r) => existsSync(r))
    }
  }
}

const temporal = async (t: { after(fn: () => Promise<void>): void }) => {
  const dir = await mkdtemp(join(tmpdir(), 'hermit-papelera-imagenes-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('apartar mueve los archivos a la carpeta oculta de su raíz y deshacer los devuelve idénticos', async (t) => {
  const raiz = await temporal(t)
  const { papelera, recibidas } = papeleraFalsa()
  const apartadas = apartadero({ papelera, espera: 60_000 })
  const foto = join(raiz, 'tanda-01', 'foto.png')
  const datos = join(raiz, 'tanda-01', 'foto.json')
  await mkdir(join(raiz, 'tanda-01'))
  await writeFile(foto, Buffer.from([1, 2, 3, 4]))
  await writeFile(datos, '{"a":1}')
  const antes = (await stat(foto)).mtimeMs

  const token = apartadas.apartar(raiz, [foto, datos])
  assert.equal(existsSync(foto), false)
  assert.equal(existsSync(datos), false)
  const enHold = await readdir(join(raiz, CARPETA_APARTADAS, token))
  assert.deepEqual(enHold.sort(), ['foto.json', 'foto.png'])

  assert.equal(apartadas.devolver(token), true)
  assert.deepEqual(await readFile(foto), Buffer.from([1, 2, 3, 4]))
  assert.equal(await readFile(datos, 'utf8'), '{"a":1}')
  assert.equal((await stat(foto)).mtimeMs, antes, 'la fecha no cambia: la imagen vuelve a su sitio en la lista')
  assert.equal(existsSync(join(raiz, CARPETA_APARTADAS, token)), false)
  // Ya devuelta, no hay nada que deshacer ni que mandar a la papelera.
  assert.equal(apartadas.devolver(token), false)
  await apartadas.soltar(token)
  assert.deepEqual(recibidas, [])
})

test('al vencer, lo apartado va a la papelera del sistema y ya no se puede deshacer', async (t) => {
  const raiz = await temporal(t)
  const { papelera, recibidas } = papeleraFalsa()
  const apartadas = apartadero({ papelera, espera: 30 })
  const foto = join(raiz, 'foto.png')
  await writeFile(foto, 'x')
  const token = apartadas.apartar(raiz, [foto])
  // La carpeta se quita al final, cuando la papelera ya contestó: se espera a eso, no a un tiempo fijo.
  for (let i = 0; i < 500 && existsSync(join(raiz, CARPETA_APARTADAS, token)); i++) await esperar(20)
  assert.deepEqual(recibidas, [join(raiz, CARPETA_APARTADAS, token, 'foto.png')])
  assert.equal(apartadas.devolver(token), false)
  assert.equal(existsSync(join(raiz, CARPETA_APARTADAS, token)), false)
})

test('soltar manda a la papelera al momento; lo que la papelera no aceptó se queda para el barrido', async (t) => {
  const raiz = await temporal(t)
  const apartada = (token: string) => join(raiz, CARPETA_APARTADAS, token, 'foto.png')
  const { papelera, recibidas } = papeleraFalsa([])
  const apartadas = apartadero({ papelera, espera: 60_000 })
  await writeFile(join(raiz, 'foto.png'), 'x')
  const token = apartadas.apartar(raiz, [join(raiz, 'foto.png')])
  await apartadas.soltar(token)
  assert.deepEqual(recibidas, [apartada(token)])

  // Sin papelera que funcione (`gio` falta, un archivo en uso): nada se borra a la fuerza.
  const otra = apartadero({ papelera: async (rutas) => rutas, espera: 60_000 })
  await writeFile(join(raiz, 'foto.png'), 'y')
  const t2 = otra.apartar(raiz, [join(raiz, 'foto.png')])
  await otra.soltar(t2)
  assert.equal(await readFile(apartada(t2), 'utf8'), 'y')
})

test('al arrancar, lo que quedó apartado de antes (un cierre, una caída) va a la papelera', async (t) => {
  const raiz = await temporal(t)
  const vieja = join(raiz, CARPETA_APARTADAS, 'de-antes')
  await mkdir(vieja, { recursive: true })
  await writeFile(join(vieja, 'foto.png'), 'x')
  await writeFile(join(vieja, 'foto.json'), '{}')
  const { papelera, recibidas } = papeleraFalsa()
  await barrerApartadas([raiz, join(raiz, 'no-existe')], papelera)
  assert.deepEqual(recibidas.sort(), [join(vieja, 'foto.json'), join(vieja, 'foto.png')])
  assert.equal(existsSync(vieja), false)
})

test('al arrancar, los datos de un pedido que nunca tuvo imagen se apartan; todo lo demás se queda igual', async (t) => {
  const dir = await temporal(t)
  const ahora = Date.now()
  const hace = (dias: number, n: number) => `${ahora - dias * 86_400_000}-${n.toString(16).padStart(12, '0')}`
  const datos = (id: string, mas: object = {}) =>
    JSON.stringify({
      id,
      prompt: 'Un árbol',
      estilo: 'libre',
      modelo: 'chatgpt',
      formato: '1:1',
      creada: Number(id.slice(0, 13)),
      ...mas
    })
  const poner = async (nombre: string, texto: string) => {
    await mkdir(dirname(join(dir, nombre)), { recursive: true })
    await writeFile(join(dir, nombre), texto)
  }
  // Se van: una sola, una con la referencia que se le quedó y una con su carpeta vacía.
  const [sola, conReferencia, vacia] = [1, 2, 3].map((n) => hace(3, n))
  for (const id of [sola, conReferencia, vacia]) await poner(`${id}.json`, datos(id))
  await poner(`pedidos/${conReferencia}/original.png`, 'referencia')
  await mkdir(join(dir, 'pedidos', vacia))
  const seVan = await readdir(dir, { recursive: true })

  // Se quedan: una imagen, su origen y su raíz sin imagen, y el origen que nombra una sin imagen y sin leer del todo.
  const [imagen, origen, raiz, deDanada, danada] = [10, 11, 12, 13, 14].map((n) => hace(3, n))
  await poner(`${imagen}.json`, datos(imagen, { origen, raiz }))
  await poner(`${imagen}.jpg`, 'imagen')
  await poner(`${imagen}.jpg.huella`, 'chatgpt')
  for (const id of [origen, raiz, deDanada]) await poner(`${id}.json`, datos(id))
  await poner(`${danada}.json`, `{"id":"${danada}","origen":"${deDanada}"`)
  // La que tiene su imagen sin huella, la que tiene algo al lado, y la que dejó algo más en su carpeta.
  const [sinHuella, conVecino, conAlgoMas] = [20, 21, 22].map((n) => hace(3, n))
  for (const id of [sinHuella, conVecino, conAlgoMas]) await poner(`${id}.json`, datos(id))
  await poner(`${sinHuella}.jpg`, 'imagen')
  await poner(`${conVecino}.png`, 'de alguien')
  await poner(`pedidos/${conAlgoMas}/dibujo.png`, 'de un motor')
  // La de hace un rato, que otra Hermit abierta puede tener en su cola; y la de una fecha que aún no llega.
  for (const id of [hace(0.1, 30), hace(-3, 31)]) await poner(`${id}.json`, datos(id))
  // Lo que no es de Hermit o no se entiende.
  const [deOtra, incompleta, carpeta] = [40, 41, 42].map((n) => hace(3, n))
  await poner(`${deOtra}.json`, datos(hace(3, 60)))
  await poner(`${incompleta}.json`, JSON.stringify({ id: incompleta }))
  await mkdir(join(dir, `${carpeta}.json`))
  await poner('notas.json', '{}')
  await poner(`pedidos/${hace(3, 50)}/original.png`, 'sin sus datos')
  const antes = (await readdir(dir, { recursive: true })).filter((n) => !seVan.includes(n) || n === 'pedidos').sort()

  apartarHuerfanas(dir)
  const quedan = await readdir(dir, { recursive: true })
  assert.deepEqual(quedan.filter((n) => !n.startsWith(CARPETA_APARTADAS)).sort(), antes)
  assert.equal(await readFile(join(dir, `${imagen}.jpg`), 'utf8'), 'imagen')
  // Lo apartado va a la papelera del sistema con el barrido de siempre: nada se borra con `rm`.
  const recibidas: string[] = []
  await barrerApartadas([dir], async (rutas) => {
    recibidas.push(...rutas.map((r) => basename(r)))
    for (const r of rutas) await rm(r, { recursive: true, force: true })
    return []
  })
  assert.deepEqual(
    recibidas.sort(),
    [`${sola}.json`, conReferencia, `${conReferencia}.json`, vacia, `${vacia}.json`].sort()
  )
  assert.equal(existsSync(join(dir, CARPETA_APARTADAS)), false)
  // Otra vez no hay nada que apartar, y sin carpeta tampoco falla.
  apartarHuerfanas(dir)
  apartarHuerfanas(join(dir, 'no-existe'))
  assert.equal(existsSync(join(dir, CARPETA_APARTADAS)), false)
})

test('deshacer no pisa un archivo que ocupó su sitio: lo apartado sigue apartado', async (t) => {
  const raiz = await temporal(t)
  const apartadas = apartadero({ papelera: papeleraFalsa().papelera, espera: 60_000 })
  const foto = join(raiz, 'foto.png')
  await writeFile(foto, 'vieja')
  const token = apartadas.apartar(raiz, [foto])
  await writeFile(foto, 'nueva')
  assert.throws(() => apartadas.devolver(token), /otro archivo/)
  assert.equal(await readFile(foto, 'utf8'), 'nueva')
  assert.equal(await readFile(join(raiz, CARPETA_APARTADAS, token, 'foto.png'), 'utf8'), 'vieja')
})

test('el nombre: sin espacios de más; vacío o demasiado largo, no', () => {
  assert.equal(limpiarNombre('  Mi   foto  '), 'Mi foto')
  const vacio = { error: 'Escribe un nombre.', clave: 'imagenes.sinNombre' }
  assert.deepEqual(limpiarNombre('   '), vacio)
  assert.deepEqual(limpiarNombre(42), vacio)
  assert.equal(limpiarNombre('a'.repeat(NOMBRE_MAXIMO)), 'a'.repeat(NOMBRE_MAXIMO))
  assert.match((limpiarNombre('a'.repeat(NOMBRE_MAXIMO + 1)) as { error: string }).error, /120/)
})

test('los nombres de las imágenes de los chats se guardan en un archivo y siguen tras reiniciar', async (t) => {
  const dir = await temporal(t)
  const archivo = join(dir, 'data', 'imagenes-nombres.json')
  await mkdir(join(dir, 'data'))
  const nombres = nombresEn(() => archivo)
  assert.equal(nombres.de('/a.png'), undefined)
  nombres.poner('/a.png', 'Atardecer')
  assert.equal(nombresEn(() => archivo).de('/a.png'), 'Atardecer')
  nombres.quitar('/a.png')
  assert.equal(nombresEn(() => archivo).de('/a.png'), undefined)
})

/** Una petición a `piezasApi`, esperando a que termine la respuesta. */
async function pedir(
  atender: (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<boolean>,
  ruta: string,
  cuerpo?: object
) {
  const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []), {
    method: cuerpo ? 'POST' : 'GET',
    url: ruta,
    headers: {}
  })
  const partes: Buffer[] = []
  let status = 0
  const res = Object.assign(
    new Writable({
      write(trozo: Buffer, _e, listo) {
        partes.push(trozo)
        listo()
      }
    }),
    {
      writeHead(codigo: number) {
        status = codigo
      }
    }
  )
  const fin = new Promise((ok) => res.on('finish', ok))
  assert.equal(
    await atender(req as unknown as IncomingMessage, res as unknown as ServerResponse, new URL(ruta, 'http://x')),
    true
  )
  await fin
  const texto = Buffer.concat(partes).toString()
  return { status, datos: texto ? JSON.parse(texto) : {} }
}

async function chats(t: { after(fn: () => Promise<void>): void }, hilos: Partial<SessionMeta>[] = []) {
  const raiz = await temporal(t)
  const cwd = join(raiz, 'trabajo', 'imagenes')
  const tanda = join(cwd, 'tanda-01')
  await mkdir(tanda, { recursive: true })
  await mkdir(join(raiz, 'data'))
  const foto = join(tanda, 'foto.png')
  await writeFile(foto, Buffer.from('imagen de un chat'))
  const cards = [{ id: 'imagenes', title: 'Imágenes', cwd, produce: 'imagen' } as Card]
  const sesiones = { list: () => hilos } as unknown as Sessions
  const falsa = papeleraFalsa()
  const biblioteca = {
    apartadas: apartadero({ papelera: falsa.papelera, espera: 60_000 }),
    nombres: nombresEn(() => join(raiz, 'data', 'imagenes-nombres.json'))
  }
  const api = (req: IncomingMessage, res: ServerResponse, url: URL) =>
    piezasApi(req, res, url, sesiones, cards, undefined, undefined, undefined, undefined, biblioteca)
  const piezas = async () => ((await pedir(api, '/api/piezas')).datos as PiezasDeTodos).piezas
  return { raiz, cwd, tanda, foto, api, piezas, falsa, biblioteca, cards, sesiones }
}

test('una imagen de un chat se borra a lo apartado, «Deshacer» la devuelve igual y al soltarla va a la papelera', async (t) => {
  const { cwd, foto, api, piezas, falsa } = await chats(t)
  const antes = await stat(foto)
  assert.equal((await piezas()).length, 1)

  const borrada = await pedir(api, '/api/piezas/borrar', { ruta: foto })
  assert.equal(borrada.status, 200)
  assert.equal(typeof borrada.datos.deshacer, 'string')
  assert.equal(existsSync(foto), false)
  assert.deepEqual(await piezas(), [])
  assert.ok(existsSync(join(cwd, CARPETA_APARTADAS, borrada.datos.deshacer, 'foto.png')))
  assert.deepEqual(falsa.recibidas, [], 'nada va a la papelera mientras se puede deshacer')

  assert.equal((await pedir(api, '/api/piezas/deshacer', { token: borrada.datos.deshacer })).status, 200)
  assert.deepEqual(await readFile(foto), Buffer.from('imagen de un chat'))
  assert.equal((await stat(foto)).mtimeMs, antes.mtimeMs)
  assert.equal((await piezas()).length, 1)
  assert.equal((await pedir(api, '/api/piezas/deshacer', { token: borrada.datos.deshacer })).status, 410)

  const otra = await pedir(api, '/api/piezas/borrar', { ruta: foto })
  assert.equal((await pedir(api, '/api/piezas/soltar', { token: otra.datos.deshacer })).status, 200)
  assert.deepEqual(falsa.recibidas, [join(cwd, CARPETA_APARTADAS, otra.datos.deshacer, 'foto.png')])
  assert.equal((await pedir(api, '/api/piezas/deshacer', { token: otra.datos.deshacer })).status, 410)
  assert.equal((await pedir(api, '/api/piezas/deshacer', { token: '../../x' })).status, 410)
})

test('una imagen de un chat donde trabaja un agente no se borra (409)', async (t) => {
  const hilo = { id: 'h1', cardId: 'imagenes', carpeta: 'tanda-01', running: true }
  const { cwd, foto, api } = await chats(t, [hilo])
  ;(hilo as Partial<SessionMeta>).cwd = cwd
  const r = await pedir(api, '/api/piezas/borrar', { ruta: foto })
  assert.equal(r.status, 409)
  assert.match(r.datos.error, /agente/)
  assert.ok(existsSync(foto))
})

test('renombrar una imagen de un chat cambia solo su nombre: el archivo sigue igual y el nombre sigue tras reiniciar', async (t) => {
  const { raiz, foto, api, piezas, biblioteca, cards, sesiones } = await chats(t)
  const antes = await stat(foto)
  const r = await pedir(api, '/api/piezas/nombre', { ruta: foto, nombre: '  Atardecer   en la playa ' })
  assert.equal(r.status, 200)
  assert.equal(r.datos.nombre, 'Atardecer en la playa')
  const [pieza] = await piezas()
  assert.equal(pieza.titulo, 'Atardecer en la playa')
  assert.equal(pieza.ruta, foto)
  assert.deepEqual(await readdir(join(foto, '..')), ['foto.png'])
  assert.equal((await stat(foto)).mtimeMs, antes.mtimeMs)
  assert.deepEqual(await readFile(foto), Buffer.from('imagen de un chat'))
  // Otro servidor, el mismo archivo de nombres.
  const otra = nombresEn(() => join(raiz, 'data', 'imagenes-nombres.json'))
  assert.equal(otra.de(foto), 'Atardecer en la playa')
  assert.equal(biblioteca.nombres.de(foto), 'Atardecer en la playa')
  // Lo que la usa fuera de la galería (el panel Medios, un hilo) la nombra igual.
  assert.equal(imagenPieza(cards, sesiones, foto, biblioteca.nombres)?.titulo, 'Atardecer en la playa')

  assert.equal((await pedir(api, '/api/piezas/nombre', { ruta: foto, nombre: '   ' })).status, 400)
  assert.equal(
    (await pedir(api, '/api/piezas/nombre', { ruta: foto, nombre: 'x'.repeat(NOMBRE_MAXIMO + 1) })).status,
    400
  )
  assert.equal((await pedir(api, '/api/piezas/nombre', { ruta: join(raiz, 'otra.png'), nombre: 'Hola' })).status, 404)
  assert.equal((await piezas())[0].titulo, 'Atardecer en la playa')
})
