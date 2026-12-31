/**
 * Las rutas del estudio de Imágenes (`/api/flow/estudio…`) y su cola, tal como contestan hoy: quién atiende cada ruta y
 * método, el orden en que se mira cada pedido, lo que se manda a cada motor, lo que se escribe y lo que se mueve o se
 * borra. Todo motor es de mentira: ninguna prueba genera una imagen, abre un navegador, sale a la red ni gasta. La vía de
 * Google Flow se prueba hasta su puerta: la imagen «ya estaba hecha» (su `.huella`) o la cuenta contesta que no.
 *
 * Las skills son de mentira también (`HERMIT_SKILLS`): la música la «sintetiza» un guion que escribe un WAV en silencio.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { type TestContext, test } from 'node:test'
import { setTimeout as esperar } from 'node:timers/promises'
import type { ImagenEstudio, MarcaImagen } from '../shared/estilos-imagen.ts'
import { ponerIdioma } from '../shared/idioma.ts'
import { enIdioma } from './textos/index.ts'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-estudio-rutas-'))
/** En Windows un archivo recién soltado aún puede estar tomado: se reintenta. */
const quitar = (ruta: string) => rm(ruta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
test.after(() => quitar(raiz))
// Lo temporal (la música) también va a la carpeta de la prueba.
for (const v of ['TMPDIR', 'TEMP', 'TMP']) process.env[v] = raiz
process.env.HERMIT_SKILLS = join(raiz, 'skills')
mkdirSync(join(raiz, 'skills', 'video-base', 'scripts'), { recursive: true })
writeFileSync(
  join(raiz, 'skills', 'video-base', 'scripts', 'cama.py'),
  `import sys, wave
with wave.open(sys.argv[2], 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
    w.writeframes(b'\\0\\0' * int(8000 * float(sys.argv[1])))
`
)

const { flow } = await import('./flow/index.ts')
const { SinEmpezar } = await import('./flow/pagina.ts')
const { responderError } = await import('./http.ts')
const { duracion, tieneAudio } = await import('./medios.ts')
const { apartadero, barrerApartadas, CARPETA_APARTADAS } = await import('./papelera-imagenes.ts')

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const hayPython = ['python', 'python3', 'py'].some((p) => spawnSync(p, ['-c', 'import wave']).status === 0)

type Servicio = ReturnType<typeof flow>
type Google = Parameters<typeof flow>[1]
type Motores = NonNullable<Parameters<typeof flow>[2]>

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2WQAAAAASUVORK5CYII=',
  'base64'
)
/** Lo justo de un JPEG para que se lea su tamaño: un APP0, una tabla Huffman (que no es el tamaño) y su SOF2. */
function jpeg(ancho: number, alto: number) {
  const b = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc4, 0, 9, 8, 0, 1, 0, 1, 0, 0, 0xff, 0xff, 0xc2, 0, 11, 8, 0, 0, 0, 0,
    1, 1, 0, 0, 0xff, 0xd9
  ])
  b.writeUInt16BE(alto, 25)
  b.writeUInt16BE(ancho, 27)
  return b
}

const BASE = '/api/flow/estudio'
const PEDIDO = { prompt: 'Un árbol', estilo: 'libre', modelo: 'chatgpt', formato: '1:1' }
const DE_FLOW = { ...PEDIDO, modelo: 'Nano Banana 2.1' }
const SIN_CUENTA =
  'No hay cuenta de Google conectada: que el usuario conecte una en Opciones → Voz o agregue una en Opciones → Google Flow.'
const SIN_DERECHOS =
  'Para mandar imágenes a Flow (referencias o fotogramas), el usuario debe confirmar que tiene sus derechos, en Opciones → Google Flow. No se generó nada.'
const PAUSA = /^Google Flow limitó temporalmente la generación\. Prueba después de las .+ o elige ChatGPT\.$/

const google = (correo: string | null = null, enEdge?: () => Promise<never>): Google => ({
  cuenta: () => correo,
  enEdge:
    enEdge ??
    (async () => {
      throw new Error('La prueba no abre Google Flow')
    }),
  abrirEnEdge: async () => {}
})

/** Una papelera de mentira: anota lo que recibe y lo quita. */
function papelera() {
  const recibidas: string[] = []
  return {
    recibidas,
    async papelera(rutas: string[]) {
      recibidas.push(...rutas.map((r) => r.split(/[\\/]/).pop()!))
      for (const r of rutas) await rm(r, { recursive: true, force: true })
      return []
    }
  }
}

function carpetas(t: TestContext) {
  const app = mkdtempSync(join(raiz, 'app-'))
  const estudio = join(app, 'data', 'imagenes')
  mkdirSync(estudio, { recursive: true })
  t.after(() => quitar(app))
  return { app, estudio }
}

/** Una petición, como la atiende el servidor. `null` si ninguna ruta la contestó. */
async function pedir(s: Servicio, metodo: string, ruta: string, cuerpo?: unknown) {
  const texto = cuerpo === undefined ? undefined : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)
  const req = Object.assign(Readable.from(texto === undefined ? [] : [Buffer.from(texto)]), {
    method: metodo,
    url: ruta,
    headers: {}
  }) as unknown as IncomingMessage
  const partes: Buffer[] = []
  const r = { status: 0, headers: {} as Record<string, string | number> }
  const destino = new Writable({
    write(trozo: Buffer, _e, listo) {
      partes.push(Buffer.from(trozo))
      listo()
    }
  })
  const res = Object.assign(destino, {
    writeHead(status: number, headers: Record<string, string | number> = {}) {
      r.status = status
      r.headers = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
    }
  }) as unknown as ServerResponse
  const terminada = new Promise((ok) => destino.on('finish', ok))
  try {
    if (!(await s.api(req, res, ruta.split('?')[0]))) return null
  } catch (error) {
    responderError(res, error)
  }
  await terminada
  const bytes = Buffer.concat(partes)
  let datos: any
  try {
    datos = JSON.parse(bytes.toString())
  } catch {}
  return { ...r, bytes, datos }
}
const leer = async (s: Servicio, consulta = '') => (await pedir(s, 'GET', BASE + consulta))!.datos

/** Comprueba el estado y el error de una petición, y que con su `clave` se diga igual en español y de otra forma en inglés. */
async function falla(
  s: Servicio,
  metodo: string,
  ruta: string,
  cuerpo: unknown,
  status: number,
  error: string | RegExp
) {
  const r = await pedir(s, metodo, ruta, cuerpo)
  const que = `${metodo} ${ruta} ${JSON.stringify(cuerpo)}`
  assert.equal(r?.status, status, `${que}: ${r?.datos?.error}`)
  const { clave, datos, ...resto } = r?.datos ?? {}
  if (typeof error === 'string') assert.deepEqual(resto, { error }, que)
  else assert.match(resto.error, error, que)
  if (!clave) return
  assert.equal(enIdioma('', { clave, datos }), resto.error, que)
  ponerIdioma('en')
  const enIngles = enIdioma('', { clave, datos })
  ponerIdioma('es-419')
  assert.ok(enIngles && enIngles !== resto.error, `${que}: ${enIngles}`)
}

async function hasta(cumple: () => boolean | Promise<boolean>, que: string) {
  const fin = Date.now() + 10_000
  while (!(await cumple())) {
    if (Date.now() > fin) assert.fail(`No llegó: ${que}`)
    await esperar(5)
  }
}
/** Que la cola del estudio acabe con todo. */
const quieto = (s: Servicio) => hasta(() => s.ocupado() === null, 'la cola en reposo')

const idDe = (i: number) => `${1795276800000 + i * 1000}-${i.toString(16).padStart(12, '0')}`
function sembrar(estudio: string, i: number, mas: Partial<ImagenEstudio> = {}, bytes: Buffer = PNG) {
  const id = idDe(i)
  const imagen: ImagenEstudio = {
    id,
    prompt: `Imagen ${i}`,
    estilo: 'realista',
    modelo: 'chatgpt',
    formato: '1:1',
    creada: 1795276800000 + i * 1000,
    ...mas
  }
  writeFileSync(join(estudio, `${id}.json`), JSON.stringify(imagen))
  writeFileSync(join(estudio, `${id}.jpg`), bytes)
  writeFileSync(join(estudio, `${id}.jpg.huella`), 'terminada')
  return imagen
}

/** ChatGPT de mentira: anota cada pedido y lo contesta cuando la prueba lo suelta (o al momento con `solo`). */
function motorDeMentira(solo = false) {
  const llegados: { prompt: string; formato: string; carpeta: string; referencia?: string; original?: Buffer }[] = []
  const sueltas: { dar: (b: Uint8Array) => void; fallar: (e: Error) => void }[] = []
  const motores: Motores = {
    async preparar() {
      throw new Error('Nadie pidió un orquestador')
    },
    chatgpt(prompt, formato, carpeta, referencia) {
      llegados.push({
        prompt,
        formato,
        carpeta,
        referencia,
        original: referencia ? readFileSync(referencia) : undefined
      })
      if (solo) return Promise.resolve(PNG)
      return new Promise<Uint8Array>((dar, fallar) => sueltas.push({ dar, fallar }))
    }
  }
  return { motores, llegados, sueltas }
}

test('quién contesta cada ruta y método del estudio; lo demás sigue de largo sin tocar nada', async (t) => {
  const { app, estudio } = carpetas(t)
  const s = flow(app, google())
  const { id } = sembrar(estudio, 1)
  const antes = readdirSync(estudio)
  for (const [metodo, ruta] of [
    ['GET', '/api/otra'],
    ['PUT', BASE],
    ['DELETE', BASE],
    ['GET', `${BASE}/`],
    ['GET', `${BASE}s`],
    ['GET', `${BASE}/otra`],
    ['POST', `${BASE}/otra`],
    ['POST', `${BASE}/musica`],
    ['GET', `${BASE}/video`],
    ['GET', `${BASE}/subir`],
    ['GET', `${BASE}/deshacer`],
    ['GET', `${BASE}/soltar`],
    ['GET', `${BASE}/${id}/borrar`],
    ['GET', `${BASE}/${id}/nombre`],
    ['POST', `${BASE}/${id}`],
    ['DELETE', `${BASE}/${id}`],
    ['POST', `${BASE}/${id}/otra`],
    ['POST', `${BASE}/${id}x/borrar`],
    ['GET', `${BASE}/123-abc`],
    ['GET', '/api/flow/otra']
  ])
    assert.equal(await pedir(s, metodo, ruta, metodo === 'POST' ? {} : undefined), null, `${metodo} ${ruta}`)
  assert.deepEqual(readdirSync(estudio), antes)

  // Las de la cola de Google Flow siguen contestando ellas, no el estudio.
  assert.deepEqual((await pedir(s, 'GET', '/api/flow'))?.datos.cuentas, [])
  assert.equal((await pedir(s, 'GET', '/api/flow/trabajos/abc'))?.status, 404)
  assert.equal((await pedir(s, 'GET', BASE))?.status, 200)
})

test('una ruta del estudio que nadie contesta deja la petición sin leer y la respuesta sin tocar', async (t) => {
  const { app } = carpetas(t)
  const s = flow(app, google())
  for (const metodo of ['GET', 'POST', 'PUT', 'DELETE'])
    for (const ruta of [`${BASE}/`, `${BASE}/otra`, `${BASE}/${idDe(1)}/otra`, `${BASE}s`]) {
      const req = Object.assign(Readable.from([Buffer.from('{"token":"x"}')]), {
        method: metodo,
        url: ruta,
        headers: {}
      })
      // Tocar cualquier cosa de la respuesta lanza.
      const res = new Proxy({} as ServerResponse, {
        get: (_, que) => assert.fail(`${metodo} ${ruta} toca la respuesta: ${String(que)}`)
      })
      assert.equal(await s.api(req as unknown as IncomingMessage, res, ruta), false, `${metodo} ${ruta}`)
      assert.equal(req.readableDidRead, false, `${metodo} ${ruta} leyó el cuerpo`)
    }
})

test('un cuerpo grande, mal escrito o mal formado no llega a ninguna ruta de una imagen', async (t) => {
  const { app, estudio } = carpetas(t)
  const s = flow(app, google())
  const { id } = sembrar(estudio, 1)
  const grande = JSON.stringify({ relleno: 'a'.repeat(1024 * 1024) })
  for (const [ruta, campo] of [
    [`${BASE}/deshacer`, 'token'],
    [`${BASE}/soltar`, 'token'],
    [`${BASE}/${id}/nombre`, 'nombre']
  ]) {
    assert.equal((await pedir(s, 'POST', ruta, grande))?.status, 413, ruta)
    await falla(s, 'POST', ruta, '{"a":', 400, 'JSON inválido')
    await falla(s, 'POST', ruta, { [campo]: 5 }, 400, new RegExp(`^${campo}: `))
  }
  // El cuerpo se lee antes de buscar la imagen: el de una que no está también se comprueba.
  assert.equal((await pedir(s, 'POST', `${BASE}/${idDe(9)}/nombre`, { nombre: 5 }))?.status, 400)
  assert.equal((await pedir(s, 'POST', `${BASE}/${idDe(9)}/nombre`, { nombre: ' ' }))?.status, 400)
  await falla(s, 'POST', `${BASE}/${idDe(9)}/nombre`, { nombre: 'Hola' }, 404, 'Esa imagen ya no está.')
})

test('pedir una imagen: cada rechazo con su estado y su texto, en su orden, y nada escrito', async (t) => {
  const { app, estudio } = carpetas(t)
  const { id: origen } = sembrar(estudio, 1)
  const { motores } = motorDeMentira(true)
  const s = flow(app, google(), motores)
  const antes = readdirSync(estudio)
  const no = (cambios: object, status: number, error: string | RegExp, servicio = s) =>
    falla(servicio, 'POST', BASE, { ...PEDIDO, ...cambios }, status, error)

  const descripcion = 'Escribe una descripción de hasta 4000 caracteres.'
  await no({ prompt: undefined }, 400, descripcion)
  await no({ prompt: '  ', estilo: 'raro' }, 400, descripcion)
  await no({ prompt: 'x'.repeat(4001) }, 400, descripcion)
  const eleccion = 'Elige un estilo, modelo y formato disponibles.'
  for (const mal of [
    { estilo: 'raro' },
    { modelo: '' },
    { modelo: 'Otro' },
    { formato: '2:1' },
    { formato: 'toString' }
  ])
    await no({ ...mal, orquestador: 'x'.repeat(161) }, 400, eleccion)
  await no({ orquestador: 'x'.repeat(161), origen: 'mal' }, 400, 'Elige un orquestador de la lista.')
  const deGaleria = 'Elige una imagen de la galería para editar.'
  for (const mal of ['mal', '../secreto', idDe(9)]) await no({ origen: mal, marcas: [] }, 400, deGaleria)

  const marca = { x: 10, y: 10, ancho: 20, alto: 20 }
  const contorno = [
    { x: 10, y: 10 },
    { x: 30, y: 10 },
    { x: 20, y: 30 }
  ]
  const zonas = 'Las zonas marcadas no son válidas.'
  await no({ marcas: [marca] }, 400, zonas)
  await no({ origen, marcas: Array(9).fill(marca) }, 400, zonas)
  for (const mal of [
    { x: -1 },
    { y: 101 },
    { ancho: 0 },
    { alto: 0 },
    { x: 81 },
    { y: 81 },
    { herramienta: 'otra' },
    { contorno: contorno.slice(1) },
    { contorno: Array(65).fill(contorno[0]) },
    { contorno: [...contorno, { x: 31, y: 20 }] },
    { contorno: [...contorno, { x: 9, y: 20 }] },
    { contorno: [...contorno, { x: 20, y: 9 }] },
    { contorno: [...contorno, { x: 20, y: 31 }] },
    { contorno: [contorno[0], contorno[0], contorno[0]] }
  ])
    await no({ origen, marcas: [marca, { ...marca, ...mal }] }, 400, zonas)

  const ajustes = 'Los ajustes de edición no son válidos.'
  await no({ ajustesEdicion: ['luz'] }, 400, ajustes)
  await no({ origen, ajustesEdicion: ['otro'] }, 400, ajustes)
  await no({ origen, ajustesEdicion: Array(16).fill('luz') }, 400, ajustes)
  await no({ origen, modelo: 'recorte-local', ajustesEdicion: [] }, 400, ajustes)

  // El recorte local: solo sobre una imagen, sin orquestador y con marcas de conservar.
  const recorte = { modelo: 'recorte-local', prompt: undefined }
  const soloConservar = 'Elige una imagen y usa solo marcas de conservación para el recorte local.'
  await no(recorte, 400, soloConservar)
  await no({ ...recorte, origen, orquestador: 'claude' }, 400, soloConservar)
  await no({ ...recorte, origen, marcas: [marca] }, 400, soloConservar)
  await no({ ...recorte, origen, marcas: [{ ...marca, herramienta: 'quitar' }] }, 400, soloConservar)
  await no({ ...recorte, origen }, 409, 'El recorte local no está disponible.')

  // Google Flow: primero los derechos (si va una imagen), luego la cuenta, luego la pausa.
  await no({ modelo: DE_FLOW.modelo, origen }, 409, SIN_DERECHOS)
  await no({ modelo: DE_FLOW.modelo }, 409, SIN_CUENTA)

  // Sin motores: ni ChatGPT ni un orquestador, y se dice antes de mirar la imagen de partida.
  const solo = flow(app, google())
  await no({ origen: 'mal' }, 409, 'Los agentes del estudio no están disponibles.', solo)
  await no(
    { modelo: DE_FLOW.modelo, orquestador: 'claude' },
    409,
    'Los agentes del estudio no están disponibles.',
    solo
  )
  await no({ ...recorte, origen }, 409, 'El recorte local no está disponible.', solo)

  assert.deepEqual(readdirSync(estudio), antes, 'ningún rechazo escribe')
  assert.deepEqual((await leer(s)).pedidos, [])
  assert.equal(s.ocupado(), null)
})

test('la pausa de Google Flow (429): frena lo de Flow, con su cuenta y sus derechos, no ChatGPT ni el recorte', async (t) => {
  const { app, estudio } = carpetas(t)
  const { id: origen } = sembrar(estudio, 1)
  mkdirSync(join(app, 'data', 'flow'), { recursive: true })
  const ajustes = (mas: object) => writeFileSync(join(app, 'data', 'flow', 'ajustes.json'), JSON.stringify(mas))
  const { motores } = motorDeMentira(true)
  motores.quitarFondo = async () => PNG
  ajustes({ calmaHasta: Date.now() + 60_000 })
  await falla(flow(app, google(), motores), 'POST', BASE, DE_FLOW, 409, SIN_CUENTA)
  const s = flow(app, google('yo@ejemplo.test'), motores)
  await falla(s, 'POST', BASE, { ...DE_FLOW, origen }, 409, SIN_DERECHOS)
  await falla(s, 'POST', BASE, DE_FLOW, 429, PAUSA)
  assert.equal((await pedir(s, 'POST', BASE, PEDIDO))?.status, 200)
  assert.equal((await pedir(s, 'POST', BASE, { ...PEDIDO, modelo: 'recorte-local', origen }))?.status, 200)
  await quieto(s)
  assert.equal((await leer(s)).total, 3)

  // Los derechos confirmados en Opciones se ven al momento; la pausa sigue.
  await pedir(s, 'POST', '/api/flow/ajustes', { derechos: true })
  await falla(s, 'POST', BASE, { ...DE_FLOW, origen }, 429, PAUSA)
  // Una pausa vencida no frena.
  ajustes({ calmaHasta: Date.now() - 1 })
  const vencida = flow(app, google('yo@ejemplo.test'), motores)
  assert.equal((await pedir(vencida, 'POST', BASE, DE_FLOW))?.status, 200)
  await hasta(async () => (await leer(vencida)).pedidos[0]?.estado === 'error', 'el pedido sin navegador')
  assert.equal((await leer(vencida)).pedidos[0].error, 'La prueba no abre Google Flow')
})

test('un pedido aceptado: lo que contesta, su .json y lo que se manda al motor', async (t) => {
  const { app, estudio } = carpetas(t)
  const m = motorDeMentira()
  const s = flow(app, google(), m.motores)
  const { datos } = (await pedir(s, 'POST', BASE, {
    ...PEDIDO,
    prompt: '  Un árbol ',
    formato: '9:16',
    marcas: undefined
  }))!
  assert.match(datos.id, /^\d{13}-[a-f0-9]{12}$/)
  assert.equal(datos.creada, Number(datos.id.slice(0, 13)))
  const imagen = {
    id: datos.id,
    prompt: 'Un árbol',
    estilo: 'libre',
    modelo: 'chatgpt',
    formato: '9:16',
    creada: datos.creada
  }
  assert.deepEqual(datos, { ...imagen, estado: 'generando', paso: 'generar' })
  assert.deepEqual(JSON.parse(readFileSync(join(estudio, `${datos.id}.json`), 'utf8')), imagen)
  assert.equal(s.ocupado(), 'Hay un pedido en curso en Imágenes.')
  // En la galería va como pedido, no como imagen, aunque su `.json` ya está.
  const a = await leer(s)
  assert.deepEqual(a.imagenes, [])
  assert.deepEqual(a.pedidos, [datos])
  assert.deepEqual(m.llegados, [
    {
      prompt: 'Instrucción original del usuario: Un árbol',
      formato: '9:16',
      carpeta: join(estudio, 'pedidos', datos.id),
      referencia: undefined,
      original: undefined
    }
  ])
  assert.ok(existsSync(join(estudio, 'pedidos', datos.id)))
  m.sueltas[0].dar(PNG)
  await quieto(s)
  assert.deepEqual(readFileSync(join(estudio, `${datos.id}.jpg`)), PNG)
  assert.equal(readFileSync(join(estudio, `${datos.id}.jpg.huella`), 'utf8'), 'chatgpt')
  const b = await leer(s)
  assert.deepEqual(b.imagenes, [imagen])
  assert.deepEqual(b.pedidos, [])
})

test('una edición: el pedido entero, la imagen de la que parte la cadena, y la referencia se quita al acabar', async (t) => {
  const { app, estudio } = carpetas(t)
  const m = motorDeMentira()
  const registro: unknown[] = []
  m.motores.registrar = (base, pedido) => {
    registro.push(['abre', base.id, pedido.id])
    return {
      promptListo: (p) => registro.push(['prompt', p.texto]),
      terminar: (error) => registro.push(['fin', error])
    }
  }
  m.motores.preparar = async (modelo, prompt, formato, carpeta) => {
    registro.push(['prepara', modelo, prompt, formato, carpeta])
    const { estado, paso } = (await leer(s)).pedidos[0]
    assert.deepEqual([estado, paso], ['preparando', 'prompt'])
    return { texto: 'Con luz de tarde.' }
  }
  const s = flow(app, google(), m.motores)
  // 1 → 2 → 3: la 3 no dice su raíz (las de antes no la guardaban) y se sigue por `origen` hasta la primera.
  const jpg = jpeg(10, 10)
  const primera = sembrar(estudio, 1)
  sembrar(estudio, 2, { origen: primera.id })
  const tercera = sembrar(estudio, 3, { origen: idDe(2) }, jpg)
  const marcas: MarcaImagen[] = [
    { x: 1, y: 2, ancho: 3, alto: 4 },
    {
      x: 1,
      y: 2,
      ancho: 3,
      alto: 4,
      herramienta: 'quitar',
      contorno: [
        { x: 1, y: 2 },
        { x: 4, y: 2 },
        { x: 4, y: 6 }
      ]
    }
  ]
  const cuerpo = {
    ...PEDIDO,
    estilo: 'anime',
    prompt: 'Más luz',
    origen: tercera.id,
    orquestador: 'claude-x',
    marcas,
    ajustesEdicion: ['luz', 'color', 'luz']
  }
  const { datos } = (await pedir(s, 'POST', BASE, cuerpo))!
  assert.equal(datos.estado, 'preparando')
  assert.equal(datos.paso, 'referencia')
  await hasta(() => m.llegados.length === 1, 'ChatGPT')
  const carpeta = join(estudio, 'pedidos', datos.id)
  const descripcion = [
    'Edita la imagen original adjunta. Conserva el contenido, la identidad y el encuadre fuera de los cambios pedidos. No dibujes marcas ni números en el resultado.',
    'Instrucción original del usuario: Más luz',
    'Equilibra la exposición, recupera detalle en las sombras y suaviza las altas luces. Conserva la dirección de la luz y la composición.',
    'Corrige el balance de blancos y los dominantes de color. Ajusta el contraste y la saturación con un acabado natural.',
    'Zona 1: x=1%, y=2%, ancho=3%, alto=4% desde la esquina superior izquierda.',
    'Zona 2: Contorno cerrado, pares (x,y) en % desde la esquina superior izquierda: (1,2) (4,2) (4,6). Solo el interior delimitado por este contorno pertenece a la zona. Borra el objeto de esta zona y rellena el hueco de forma coherente.'
  ].join('\n\n')
  assert.deepEqual(m.llegados[0], {
    prompt: `${descripcion}\n\nSugerencias de composición (solo si respetan la instrucción original): Con luz de tarde.`,
    formato: '1:1',
    carpeta,
    referencia: join(carpeta, 'original.jpg'),
    original: jpg
  })
  const enCurso = (await leer(s)).pedidos[0]
  assert.equal(enCurso.estado, 'generando')
  assert.equal(enCurso.paso, 'generar')
  m.sueltas[0].dar(PNG)
  await quieto(s)
  assert.deepEqual(registro, [
    ['abre', primera.id, datos.id],
    ['prepara', 'claude-x', descripcion, '1:1', carpeta],
    ['prompt', 'Con luz de tarde.'],
    ['fin', undefined]
  ])
  assert.deepEqual(readdirSync(carpeta), [], 'la copia de la original no se queda')
  assert.deepEqual(JSON.parse(readFileSync(join(estudio, `${datos.id}.json`), 'utf8')), {
    id: datos.id,
    prompt: 'Más luz',
    estilo: 'anime',
    modelo: 'chatgpt',
    formato: '1:1',
    creada: datos.creada,
    orquestador: 'claude-x',
    origen: tercera.id,
    marcas,
    ajustesEdicion: ['luz', 'color'],
    raiz: primera.id,
    promptPreparado: 'Con luz de tarde.'
  })

  // Con la primera ya borrada, la raíz que la imagen recuerda se queda; un círculo no cuelga la cola.
  sembrar(estudio, 5, { origen: idDe(4), raiz: idDe(4) })
  sembrar(estudio, 6, { origen: idDe(7) })
  sembrar(estudio, 7, { origen: idDe(6) })
  // Si dice de qué raíz es, vale esa y no la cadena de su `origen`.
  sembrar(estudio, 8)
  sembrar(estudio, 9, { origen: idDe(2), raiz: idDe(8) })
  // Un PNG va como PNG.
  for (const [origen, raizEsperada] of [
    [idDe(5), idDe(4)],
    [idDe(6), idDe(7)],
    [idDe(9), idDe(8)]
  ]) {
    const n = m.llegados.length
    const otra = (await pedir(s, 'POST', BASE, { ...PEDIDO, origen }))!.datos
    await hasta(() => m.llegados.length > n, 'la siguiente')
    assert.equal(m.llegados[n].referencia, join(estudio, 'pedidos', otra.id, 'original.png'))
    m.sueltas[n].dar(PNG)
    await quieto(s)
    assert.equal(JSON.parse(readFileSync(join(estudio, `${otra.id}.json`), 'utf8')).raiz, raizEsperada)
  }
})

test('un estilo con guía la suma en una imagen nueva; el recorte guarda su PNG y su huella, sin carpeta de pedido', async (t) => {
  const { app, estudio } = carpetas(t)
  const m = motorDeMentira(true)
  const recortes: unknown[] = []
  let recorte: Buffer = PNG
  m.motores.quitarFondo = async (...a) => {
    recortes.push(a)
    const { estado, paso } = (await leer(s)).pedidos.at(-1)
    assert.deepEqual([estado, paso], ['generando', 'recortar'])
    return recorte
  }
  const cierres: unknown[] = []
  m.motores.registrar = () => ({ promptListo() {}, terminar: (e) => cierres.push(e) })
  const s = flow(app, google(), m.motores, apartadero({ papelera: papelera().papelera }))
  await pedir(s, 'POST', BASE, { ...PEDIDO, estilo: 'realista' })
  await quieto(s)
  assert.equal(
    m.llegados[0].prompt,
    'Instrucción original del usuario: Un árbol\n\nDirección visual: Fotografía realista. Luz natural, proporciones creíbles y texturas detalladas.'
  )
  const { id: origen } = sembrar(estudio, 1)
  const marcas = [{ x: 1, y: 1, ancho: 5, alto: 5, herramienta: 'conservar' }]
  const quitarFondo = { ...PEDIDO, prompt: 'no se usa', modelo: 'recorte-local', origen }
  const uno = (await pedir(s, 'POST', BASE, { ...quitarFondo, marcas }))!.datos
  assert.equal(uno.prompt, 'Quitar el fondo')
  await quieto(s)
  assert.equal(readFileSync(join(estudio, `${uno.id}.jpg.huella`), 'utf8'), 'recorte-local')
  assert.deepEqual(readFileSync(join(estudio, `${uno.id}.jpg`)), PNG)
  assert.equal(existsSync(join(estudio, 'pedidos', uno.id)), false)
  await pedir(s, 'POST', BASE, quitarFondo)
  await quieto(s)
  assert.deepEqual(recortes, [
    [join(estudio, `${origen}.jpg`), marcas],
    [join(estudio, `${origen}.jpg`), []]
  ])
  // Acabado, ya no es un pedido: se borra como cualquier imagen.
  assert.equal(typeof (await pedir(s, 'POST', `${BASE}/${uno.id}/borrar`))?.datos.deshacer, 'string')
  // Lo que no es un PNG no se guarda: ni un JPEG ni unos bytes cualesquiera.
  for (const mal of [jpeg(4, 4), Buffer.from([0x89, 1, 2])]) {
    recorte = mal
    const otro = (await pedir(s, 'POST', BASE, quitarFondo))!.datos
    await quieto(s)
    assert.equal((await leer(s)).pedidos.at(-1).error, 'El recorte no devolvió un PNG válido.')
    assert.equal(existsSync(join(estudio, `${otro.id}.jpg`)), false)
  }
  assert.deepEqual(cierres, [
    undefined,
    undefined,
    undefined,
    { error: 'El recorte no devolvió un PNG válido.', clave: 'imagenes.recorteInvalido' },
    { error: 'El recorte no devolvió un PNG válido.', clave: 'imagenes.recorteInvalido' }
  ])
})

test('la cola: de una en una y en orden, un fallo no para a los demás, y de los fallos quedan los 12 últimos', async (t) => {
  const { app, estudio } = carpetas(t)
  const m = motorDeMentira()
  const s = flow(app, google(), m.motores)
  const ids: string[] = []
  for (const prompt of ['uno', 'dos', 'tres']) ids.push((await pedir(s, 'POST', BASE, { ...PEDIDO, prompt }))!.datos.id)
  await esperar(30)
  assert.equal(m.llegados.length, 1, 'una a la vez')
  assert.deepEqual(
    (await leer(s)).pedidos.map((p: { id: string; estado: string }) => [p.id, p.estado]),
    [
      [ids[0], 'generando'],
      [ids[1], 'en-fila'],
      [ids[2], 'en-fila']
    ]
  )
  m.sueltas[0].fallar(new Error('Se acabó la cuota.\nMás detalle que no se enseña'))
  await hasta(() => m.llegados.length === 2, 'la segunda')
  m.sueltas[1].dar(Buffer.from('esto no es una imagen'))
  await hasta(() => m.llegados.length === 3, 'la tercera')
  // Una que llega mientras la cola corre entra en la misma vuelta.
  ids.push((await pedir(s, 'POST', BASE, { ...PEDIDO, prompt: 'cuatro' }))!.datos.id)
  m.sueltas[2].dar(PNG)
  await hasta(() => m.llegados.length === 4, 'la cuarta')
  m.sueltas[3].dar(PNG)
  await quieto(s)
  assert.deepEqual(
    m.llegados.map((l) => l.prompt.split(': ')[1]),
    ['uno', 'dos', 'tres', 'cuatro']
  )
  const a = await leer(s)
  assert.deepEqual(
    a.pedidos.map((p: { id: string; estado: string; error: string }) => [p.id, p.estado, p.error]),
    [
      [ids[0], 'error', 'Se acabó la cuota.'],
      [ids[1], 'error', 'ChatGPT devolvió un archivo de imagen inválido.']
    ]
  )
  assert.equal(existsSync(join(estudio, `${ids[1]}.jpg`)), false)
  assert.equal(a.total, 2)

  // Los que fallaron no ocupan sitio en la cola: se pueden pedir muchos más que su límite.
  m.motores.chatgpt = async () => {
    throw new Error('no')
  }
  const fallidos: string[] = []
  for (let i = 0; i < 14; i++) {
    const r = await pedir(s, 'POST', BASE, PEDIDO)
    assert.equal(r?.status, 200)
    fallidos.push(r!.datos.id)
    await quieto(s)
  }
  assert.deepEqual(
    (await leer(s)).pedidos.map((p: { id: string }) => p.id),
    fallidos.slice(-12)
  )
})

test('la original de una edición que ya no es una imagen: el pedido falla y no llega al motor', async (t) => {
  const { app, estudio } = carpetas(t)
  const m = motorDeMentira(true)
  const s = flow(app, google(), m.motores)
  const { id: origen } = sembrar(estudio, 1, {}, Buffer.from('otra cosa'))
  await pedir(s, 'POST', BASE, { ...PEDIDO, origen })
  await quieto(s)
  assert.equal((await leer(s)).pedidos[0].error, 'La imagen original no está disponible.')
  assert.equal(m.llegados.length, 0)
})

test('con un modelo de Google Flow, la imagen se pide a su misma fila: tipo, modelo, formato, prompt y referencia', async (t) => {
  const { app, estudio } = carpetas(t)
  const m = motorDeMentira()
  let abiertas = 0
  const cuenta = google('yo@ejemplo.test', async () => {
    abiertas++
    throw new Error('La prueba no abre Google Flow')
  })
  const s = flow(app, cuenta, m.motores)
  await pedir(s, 'POST', '/api/flow/ajustes', { derechos: true })
  assert.equal((await leer(s)).derechos, true)
  const { id: origen } = sembrar(estudio, 1)
  // Con la cola parada en ChatGPT, se deja hecho lo que la fila de Flow reconoce como el mismo pedido: su huella.
  await pedir(s, 'POST', BASE, PEDIDO)
  await hasta(() => m.sueltas.length === 1, 'ChatGPT')
  const hecho = (id: string, formato: string, prompt: string, referencia?: Buffer) => {
    const suma = createHash('sha1').update(`imagen\n${DE_FLOW.modelo}\nflow\n${formato}\n${prompt}`)
    if (referencia) suma.update(referencia)
    writeFileSync(join(estudio, `${id}.jpg`), PNG)
    writeFileSync(join(estudio, `${id}.jpg.huella`), suma.digest('hex'))
  }
  const nueva = (await pedir(s, 'POST', BASE, { ...DE_FLOW, formato: '16:9' }))!.datos
  assert.equal(nueva.estado, 'en-fila')
  hecho(nueva.id, '16:9', 'Instrucción original del usuario: Un árbol')
  const edicion = (await pedir(s, 'POST', BASE, { ...DE_FLOW, origen }))!.datos
  hecho(
    edicion.id,
    '1:1',
    'Edita la imagen original adjunta. Conserva el contenido, la identidad y el encuadre fuera de los cambios pedidos. No dibujes marcas ni números en el resultado.\n\nInstrucción original del usuario: Un árbol',
    PNG
  )
  // Con sus tres archivos ya es una imagen, aunque su pedido siga en la cola: no sale dos veces.
  assert.equal((await leer(s)).pedidos.length, 1)
  m.sueltas[0].dar(PNG)
  await quieto(s)
  assert.deepEqual((await leer(s)).pedidos, [])
  assert.equal((await leer(s)).total, 4)
  assert.equal(abiertas, 0, 'ninguna abrió el navegador')
  assert.deepEqual(readdirSync(join(estudio, 'pedidos', edicion.id)), [])
  assert.equal(existsSync(join(estudio, 'pedidos', nueva.id)), false)
})

test('Google Flow frena un pedido del estudio: no pasa a otra cuenta, y lo que seguía en la cola ve la pausa', async (t) => {
  const { app } = carpetas(t)
  let soltar!: () => void
  const puerta = new Promise<void>((ok) => {
    soltar = ok
  })
  let abiertas = 0
  const cuenta = google('yo@ejemplo.test', async () => {
    abiertas++
    await puerta
    throw new SinEmpezar('Flow notó actividad inusual en la cuenta.')
  })
  const m = motorDeMentira()
  const s = flow(app, cuenta, m.motores, apartadero({ papelera: papelera().papelera }))
  await pedir(s, 'POST', BASE, DE_FLOW)
  await hasta(() => abiertas === 1, 'la cuenta')
  assert.equal((await leer(s)).pedidos[0].paso, 'turno')
  await pedir(s, 'POST', BASE, { ...DE_FLOW, prompt: 'dos', orquestador: 'claude-x' })
  await pedir(s, 'POST', BASE, { ...PEDIDO, prompt: 'tres' })
  soltar()
  await hasta(() => m.sueltas.length === 1, 'la de ChatGPT')
  m.sueltas[0].dar(PNG)
  await quieto(s)
  const a = await leer(s)
  assert.deepEqual(
    a.pedidos.map((p: { prompt: string }) => p.prompt),
    ['Un árbol', 'dos']
  )
  assert.match(a.pedidos[0].error, /^Google Flow limitó temporalmente la generación\. Vuelve a probar después de las /)
  assert.match(a.pedidos[1].error, PAUSA)
  assert.equal(a.total, 1, 'la de ChatGPT sí salió')
  assert.equal(abiertas, 1)
  await falla(s, 'POST', BASE, DE_FLOW, 429, PAUSA)
  // Al quitar la pausa en Opciones, el estudio vuelve a aceptar: comparten los mismos ajustes.
  await pedir(s, 'POST', '/api/flow/ajustes', { despertar: true, derechos: true })
  await pedir(s, 'POST', BASE, PEDIDO)
  const r = await pedir(s, 'POST', BASE, DE_FLOW)
  assert.equal(r?.status, 200)
  assert.equal((await pedir(s, 'POST', `${BASE}/${r?.datos.id}/borrar`))?.status, 200)
  await hasta(() => m.sueltas.length === 2, 'la otra de ChatGPT')
  m.sueltas[1].dar(PNG)
  await quieto(s)
  assert.equal(abiertas, 1)
})

test('la pausa que llega mientras un agente escribe el prompt frena el pedido antes de la fila de Flow', async (t) => {
  const { app } = carpetas(t)
  let abiertas = 0
  const cuenta = google('yo@ejemplo.test', async () => {
    abiertas++
    throw new SinEmpezar('Flow notó actividad inusual en la cuenta.')
  })
  const { motores } = motorDeMentira()
  // Mientras escribe, un agente pide otra imagen por el MCP y Flow frena la cuenta.
  motores.preparar = async () => {
    await pedir(s, 'POST', '/api/flow/generar', { tipo: 'imagen', prompt: 'x', salida: join(app, 'x.jpg') })
    await hasta(async () => !!(await pedir(s, 'GET', '/api/flow'))?.datos.cuentas[0].descansa, 'la frenada')
    return { texto: 'escrito' }
  }
  const s: Servicio = flow(app, cuenta, motores)
  await pedir(s, 'POST', BASE, { ...DE_FLOW, orquestador: 'claude-x' })
  await hasta(async () => (await leer(s)).pedidos[0]?.estado === 'error', 'el pedido frenado')
  const [pedido] = (await leer(s)).pedidos
  assert.match(pedido.error, PAUSA)
  assert.equal(pedido.promptPreparado, 'escrito')
  assert.equal(abiertas, 1)
})

test('una cuenta que se va mientras el pedido espera: el pedido falla y lo dice', async (t) => {
  const { app } = carpetas(t)
  let correo: string | null = 'yo@ejemplo.test'
  const m = motorDeMentira()
  const s = flow(app, { ...google(), cuenta: () => correo }, m.motores)
  await pedir(s, 'POST', BASE, PEDIDO)
  await pedir(s, 'POST', BASE, DE_FLOW)
  assert.equal((await leer(s)).conectado, true)
  correo = null
  m.sueltas[0].dar(PNG)
  await quieto(s)
  const a = await leer(s)
  assert.equal(a.conectado, false)
  assert.equal(a.pedidos[0].error, SIN_CUENTA)
})

test('la galería: qué cuenta como terminada, cuántas por página, la imagen pedida aparte y lo disponible', async (t) => {
  const { app, estudio } = carpetas(t)
  const vacia = flow(join(app, 'nueva'), google())
  assert.deepEqual(await leer(vacia), {
    imagenes: [],
    total: 0,
    siguiente: null,
    pedidos: [],
    conectado: false,
    chatgpt: false,
    recorte: false,
    derechos: false
  })
  const m = motorDeMentira()
  assert.equal((await leer(flow(app, google(), m.motores))).chatgpt, true)
  assert.equal((await leer(flow(app, google(), m.motores))).recorte, false)
  assert.equal((await leer(flow(app, google(), { ...m.motores, quitarFondo: async () => PNG }))).recorte, true)

  const s = flow(app, google())
  const imagenes = Array.from({ length: 5 }, (_, i) => sembrar(estudio, i + 1)).reverse()
  const ids = (d: { imagenes: { id: string }[] }) => d.imagenes.map((i) => i.id)
  const todas = imagenes.map((i) => i.id)
  // Lo incompleto o con otro nombre no cuenta; una con el `.json` dañado cuenta en el total y no se enseña.
  for (const falta of ['.jpg', '.jpg.huella', '.json']) {
    const id = sembrar(estudio, 20 + falta.length).id
    await rm(join(estudio, id + falta))
  }
  writeFileSync(join(estudio, 'notas.json'), '{}')
  assert.deepEqual(ids(await leer(s)), todas)
  const rota = sembrar(estudio, 9)
  writeFileSync(join(estudio, `${rota.id}.json`), '{')
  const conRota = await leer(s)
  assert.deepEqual(ids(conRota), todas)
  assert.equal(conRota.total, 6)
  for (const ext of ['.jpg', '.jpg.huella', '.json']) await rm(join(estudio, rota.id + ext))

  for (const [n, cuantas] of [
    ['2', 2],
    ['2.9', 2],
    ['0', 5],
    ['-3', 1],
    ['muchas', 5]
  ] as const) {
    const d = await leer(s, `?n=${n}`)
    assert.equal(d.imagenes.length, cuantas, `n=${n}`)
    assert.equal(d.siguiente, cuantas < 5 ? todas[cuantas - 1] : null)
  }
  assert.deepEqual(ids(await leer(s, `?antes=${todas[1]}&n=2`)), todas.slice(2, 4))
  assert.equal((await leer(s, `?antes=${todas[1]}&n=3`)).siguiente, null)
  for (const mal of ['mal', '0']) assert.deepEqual(ids(await leer(s, `?antes=${mal}`)), todas)
  for (const n of ['', '&n=2']) {
    const final = await leer(s, `?antes=${todas[4]}${n}`)
    assert.deepEqual([final.imagenes, final.siguiente, final.total], [[], null, 5])
  }

  // `imagen` solo viene si se pide, aunque no esté en la página; si no está o su id no vale, `null`.
  assert.equal('imagen' in (await leer(s, '?n=1')), false)
  const aparte = await leer(s, `?n=1&imagen=${todas[4]}`)
  assert.deepEqual(aparte.imagen, imagenes[4])
  assert.deepEqual(ids(aparte), [todas[0]])
  for (const ext of ['.jpg', '.jpg.huella']) writeFileSync(join(estudio, `notas${ext}`), 'x')
  for (const mal of [idDe(77), 'mal', 'notas', '']) assert.equal((await leer(s, `?imagen=${mal}`)).imagen, null)
  for (let i = 100; i < 305; i++) sembrar(estudio, i)
  assert.equal((await leer(s, '?n=999')).imagenes.length, 200)
  assert.equal((await leer(s)).imagenes.length, 60)
})

test('la música de una imagen: el WAV, y lo que falta', { skip: !hayPython }, async (t) => {
  const { app, estudio } = carpetas(t)
  const s = flow(app, google())
  const { id } = sembrar(estudio, 1)
  await falla(s, 'GET', `${BASE}/musica`, undefined, 400, 'Esa imagen no existe.')
  await falla(s, 'GET', `${BASE}/musica?id=../x`, undefined, 400, 'Esa imagen no existe.')
  await falla(s, 'GET', `${BASE}/musica?id=${idDe(9)}`, undefined, 404, 'Esa imagen ya no está.')
  for (const [seg, segundos] of [
    ['', 6],
    ['&seg=8', 8]
  ] as const) {
    const r = (await pedir(s, 'GET', `${BASE}/musica?id=${id}${seg}`))!
    assert.equal(r.status, 200)
    assert.deepEqual(r.headers, {
      'content-type': 'audio/wav',
      'content-length': r.bytes.length,
      'cache-control': 'no-cache'
    })
    assert.equal(r.bytes.length, 44 + 8000 * 2 * segundos)
  }
})

test('«Pasar a video»: los rechazos, en su orden, y sin crear ninguna carpeta', async (t) => {
  const { app, estudio } = carpetas(t)
  const s = flow(app, google())
  const { id } = sembrar(estudio, 1)
  const no = (cuerpo: object, status: number, error: string) =>
    falla(s, 'POST', `${BASE}/video`, { id, ...cuerpo }, status, error)
  await no({ id: 'mal', segundos: 1 }, 400, 'Esa imagen no existe.')
  for (const segundos of [4.9, 20.1]) await no({ segundos, modo: -1 }, 400, 'La duración va de 5 a 20 segundos.')
  for (const modo of [-1, 1.5, 999]) await no({ modo, volumen: 101 }, 400, 'Ese movimiento no existe.')
  for (const volumen of [-1, 101]) await no({ id: idDe(9), volumen }, 400, 'El volumen va de 0 a 100.')
  await no({ id: idDe(9) }, 404, 'Esa imagen ya no está.')
  assert.equal(existsSync(join(estudio, 'videos')), false)
})

test('«Pasar a video»: su carpeta, su copia, su .txt y su mp4; otra vez, en la misma carpeta', {
  skip: !hayFfmpeg
}, async (t) => {
  const { app, estudio } = carpetas(t)
  const s = flow(app, google())
  const pasar = async (cuerpo: object) => {
    const r = (await pedir(s, 'POST', `${BASE}/video`, { segundos: 5, musica: false, ...cuerpo }))!
    assert.equal(r.status, 200, r.datos.error)
    assert.equal(r.datos.ok, true)
    return r.datos.video as string
  }
  const lugar = (slug: string) => join(estudio, 'videos', slug, `${slug}-video.mp4`)
  // Con dibujo, para que cada movimiento se note.
  const dibujo = join(app, 'dibujo.png')
  spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=64x64', '-frames:v', '1', dibujo])
  const foto = readFileSync(dibujo)
  const { id } = sembrar(estudio, 1, { prompt: '  ¡Un ÁRBOL, al sol! ' }, foto)
  const video = await pasar({ id, modo: 0 })
  assert.equal(video, lugar('un-arbol-al-sol'))
  const carpeta = join(estudio, 'videos', 'un-arbol-al-sol')
  assert.deepEqual(readdirSync(carpeta).sort(), [
    'un-arbol-al-sol-video.mp4',
    'un-arbol-al-sol.jpg',
    'un-arbol-al-sol.txt'
  ])
  assert.deepEqual(readFileSync(join(carpeta, 'un-arbol-al-sol.jpg')), foto)
  assert.equal(
    readFileSync(join(carpeta, 'un-arbol-al-sol.txt'), 'utf8'),
    `Imagen: ${id}\nPrompt:   ¡Un ÁRBOL, al sol! \nEstilo: Realista\nModelo: chatgpt\nFormato: 1:1\n`
  )
  assert.ok(Math.abs((await duracion(video)) - 5) < 0.2)
  assert.equal(await tieneAudio(video), false)
  // Rehecho con otro movimiento, en su misma carpeta.
  const primero = readFileSync(video)
  assert.equal(await pasar({ id, modo: 0 }), video)
  assert.ok(readFileSync(video).equals(primero), 'el mismo pedido da el mismo video')
  assert.equal(await pasar({ id, modo: 2 }), video)
  assert.ok(!readFileSync(video).equals(primero), 'otro movimiento, otro video')

  // Otra con el mismo prompt, en otra carpeta; sin letras en el prompt o sin datos, «imagen».
  assert.equal(await pasar({ id: sembrar(estudio, 2, { prompt: 'Un árbol al sol' }).id }), lugar('un-arbol-al-sol-2'))
  assert.equal(await pasar({ id: sembrar(estudio, 3, { prompt: '¿?' }).id }), lugar('imagen'))
  const sinDatos = sembrar(estudio, 4).id
  await rm(join(estudio, `${sinDatos}.json`))
  assert.equal(await pasar({ id: sinDatos }), lugar('imagen-2'))
  assert.equal(
    readFileSync(join(estudio, 'videos', 'imagen-2', 'imagen-2.txt'), 'utf8'),
    `Imagen: ${sinDatos}\nPrompt: \nEstilo: \nModelo: \nFormato: \n`
  )
  const largo = await pasar({ id: sembrar(estudio, 5, { prompt: 'a'.repeat(80) }).id })
  assert.equal(largo, lugar('a'.repeat(48)))
  // Una que no se puede leer: 500, con lo que dijo FFmpeg.
  const { id: rota } = sembrar(estudio, 6, { prompt: 'rota' }, Buffer.from('nada'))
  await falla(s, 'POST', `${BASE}/video`, { id: rota, musica: false }, 500, /^No pude pasar la imagen a video: /)
})

test('«Pasar a video» lleva música si no se quita, y con el volumen a 0 no', {
  skip: !hayFfmpeg || !hayPython
}, async (t) => {
  const { app, estudio } = carpetas(t)
  const s = flow(app, google())
  const { id } = sembrar(estudio, 1)
  const pasar = async (cuerpo: object) =>
    (await pedir(s, 'POST', `${BASE}/video`, { id, segundos: 5, ...cuerpo }))!.datos.video as string
  assert.equal(await tieneAudio(await pasar({})), true)
  assert.equal(await tieneAudio(await pasar({ volumen: 0 })), false)
})

test('subir una imagen: el formato por su tamaño, sus archivos, y lo que no se acepta', async (t) => {
  const { app, estudio } = carpetas(t)
  const s = flow(app, google())
  const adjuntos = join(app, 'data', 'attachments')
  mkdirSync(join(adjuntos, 'dentro'), { recursive: true })
  const poner = (nombre: string, b: Buffer) => {
    writeFileSync(join(adjuntos, nombre), b)
    return join(adjuntos, nombre)
  }
  for (const [ancho, alto, formato] of [
    [900, 1600, '9:16'],
    [1600, 900, '16:9'],
    [1000, 1000, '1:1'],
    [1200, 900, '4:3'],
    [900, 1200, '3:4']
  ] as const) {
    const bytes = jpeg(ancho, alto)
    const r = (await pedir(s, 'POST', `${BASE}/subir`, { ruta: poner('a.jpg', bytes) }))!
    assert.equal(r.status, 200)
    const { id, creada } = r.datos
    assert.deepEqual(r.datos, { id, prompt: 'Imagen subida', estilo: 'libre', modelo: 'subida', formato, creada })
    assert.deepEqual(readFileSync(join(estudio, `${id}.jpg`)), bytes)
    assert.equal(readFileSync(join(estudio, `${id}.jpg.huella`), 'utf8'), 'subida')
    assert.deepEqual(JSON.parse(readFileSync(join(estudio, `${id}.json`), 'utf8')), r.datos)
  }
  // En inglés se guarda lo mismo: el nombre que se ve lo pone la pantalla al enseñarlo.
  ponerIdioma('en')
  t.after(() => ponerIdioma('es-419'))
  const enIngles = (await pedir(s, 'POST', `${BASE}/subir`, { ruta: poner('a.jpg', jpeg(10, 10)) }))!.datos
  assert.equal(JSON.parse(readFileSync(join(estudio, `${enIngles.id}.json`), 'utf8')).prompt, 'Imagen subida')
  ponerIdioma('es-419')
  const antes = readdirSync(estudio)
  const fuera = 'Esa imagen no está subida a Hermit.'
  writeFileSync(join(app, 'secreto.png'), PNG)
  await falla(s, 'POST', `${BASE}/subir`, { ruta: '' }, 400, fuera)
  await falla(s, 'POST', `${BASE}/subir`, { ruta: join(app, 'secreto.png') }, 400, fuera)
  await falla(s, 'POST', `${BASE}/subir`, { ruta: join(app, 'data', 'attachments-otra', 'a.png') }, 400, fuera)
  const ilegible = 'La imagen no se pudo leer o pesa más de 25 MB.'
  await falla(s, 'POST', `${BASE}/subir`, { ruta: join(adjuntos, 'no.png') }, 400, ilegible)
  await falla(s, 'POST', `${BASE}/subir`, { ruta: join(adjuntos, 'dentro') }, 400, ilegible)
  const grande = Buffer.alloc(25 * 1024 * 1024 + 1)
  PNG.copy(grande)
  await falla(s, 'POST', `${BASE}/subir`, { ruta: poner('grande.png', grande) }, 400, ilegible)
  assert.deepEqual(readdirSync(estudio), antes)
  assert.equal((await pedir(s, 'POST', `${BASE}/subir`, { ruta: poner('b.png', grande.subarray(1)) }))?.status, 400)
  const noVale = 'Sube una imagen PNG o JPG.'
  await falla(s, 'POST', `${BASE}/subir`, { ruta: poner('c.png', Buffer.from('hola, no soy una imagen')) }, 400, noVale)
  const otroTipo = jpeg(5, 5)
  otroTipo[0] = 0
  await falla(s, 'POST', `${BASE}/subir`, { ruta: poner('f.jpg', otroTipo) }, 400, noVale)
  await falla(s, 'POST', `${BASE}/subir`, { ruta: poner('d.png', PNG.subarray(0, 20)) }, 400, noVale)
  await falla(s, 'POST', `${BASE}/subir`, { ruta: poner('e.jpg', jpeg(5, 5).subarray(0, 19)) }, 400, noVale)
  assert.deepEqual(readdirSync(estudio), antes)
})

test('la imagen entera: su tipo por sus bytes, su nombre al descargarla, y lo que no se manda', async (t) => {
  const { app, estudio } = carpetas(t)
  const s = flow(app, google())
  const { id: png } = sembrar(estudio, 1)
  const bytes = jpeg(3, 3)
  const { id: jpg } = sembrar(estudio, 2, {}, bytes)
  for (const [id, esperados, tipo, ext] of [
    [png, PNG, 'image/png', 'png'],
    [jpg, bytes, 'image/jpeg', 'jpg']
  ] as const) {
    // Con `?mini` de una que FFmpeg no puede leer (este JPEG no tiene píxeles) va la entera.
    for (const consulta of id === jpg ? ['', '?mini'] : ['']) {
      const r = (await pedir(s, 'GET', `${BASE}/${id}${consulta}`))!
      assert.equal(r.status, 200)
      assert.deepEqual(r.headers, {
        'content-type': tipo,
        'content-length': esperados.length,
        'content-disposition': `inline; filename="hermit-${id}.${ext}"`,
        'cache-control': 'private, max-age=86400'
      })
      assert.deepEqual(r.bytes, esperados)
    }
  }
  const { id: texto } = sembrar(estudio, 3, {}, Buffer.from('<script>alert(1)</script>'))
  await falla(s, 'GET', `${BASE}/${texto}`, undefined, 404, 'El archivo no es una imagen válida.')
  await falla(s, 'GET', `${BASE}/${idDe(9)}`, undefined, 404, 'No encuentro esta imagen.')
  // Sin su huella (a medias) no se manda aunque el archivo esté; con huella y sin archivo, tampoco.
  await rm(join(estudio, `${png}.jpg.huella`))
  await falla(s, 'GET', `${BASE}/${png}`, undefined, 404, 'No encuentro esta imagen.')
  await rm(join(estudio, `${jpg}.jpg`))
  await falla(s, 'GET', `${BASE}/${jpg}`, undefined, 404, 'No encuentro esta imagen.')
  await falla(s, 'GET', `${BASE}/${jpg}?mini`, undefined, 404, 'No encuentro esta imagen.')
})

test('la miniatura guardada se sirve preguntando cada vez, y no caduca al arrancar', async (t) => {
  const { app, estudio } = carpetas(t)
  const { id } = sembrar(estudio, 1)
  const mini = join(estudio, 'miniaturas', `${id}.webp`)
  mkdirSync(join(estudio, 'miniaturas'))
  writeFileSync(mini, 'mini')
  // Las dos de hace un año: la miniatura, un poco más nueva que su imagen.
  const hace = Date.now() / 1000 - 365 * 86_400
  utimesSync(join(estudio, `${id}.jpg`), hace, hace)
  utimesSync(mini, hace + 60, hace + 60)
  const s = flow(app, google())
  const r = (await pedir(s, 'GET', `${BASE}/${id}?mini`))!
  assert.equal(r.bytes.toString(), 'mini')
  assert.equal(r.headers['content-type'], 'image/webp')
  assert.equal(r.headers['cache-control'], 'private, no-cache')
})

test('los datos se leen una vez y se recuerdan; renombrar los guarda enteros y borrar o deshacer los vuelve a leer', async (t) => {
  const { app, estudio } = carpetas(t)
  const s = flow(app, google(), undefined, apartadero({ papelera: papelera().papelera }))
  const imagen = sembrar(estudio, 1, { promptPreparado: 'p', ajustesEdicion: ['luz'] })
  const datos = join(estudio, `${imagen.id}.json`)
  await leer(s)
  writeFileSync(datos, JSON.stringify({ ...imagen, prompt: 'cambiado a mano' }))
  assert.equal((await leer(s)).imagenes[0].prompt, 'Imagen 1', 'lo recordado')
  const r = await pedir(s, 'POST', `${BASE}/${imagen.id}/nombre`, { nombre: ' Mi   foto ' })
  assert.deepEqual(r?.datos, { ok: true, imagen: { ...imagen, nombre: 'Mi foto' } })
  assert.deepEqual(JSON.parse(readFileSync(datos, 'utf8')), { ...imagen, nombre: 'Mi foto' })
  assert.deepEqual((await leer(s)).imagenes, [{ ...imagen, nombre: 'Mi foto' }])
  // Tras renombrar no queda lo de antes en memoria: se lee del disco.
  await pedir(s, 'POST', `${BASE}/${imagen.id}/nombre`, { nombre: 'Otra' })
  writeFileSync(datos, JSON.stringify(imagen))
  assert.deepEqual((await leer(s)).imagenes, [imagen])
  writeFileSync(datos, JSON.stringify({ ...imagen, nombre: 'En disco' }))
  const { deshacer } = (await pedir(s, 'POST', `${BASE}/${imagen.id}/borrar`))!.datos
  const devuelta = await pedir(s, 'POST', `${BASE}/deshacer`, { token: deshacer })
  assert.deepEqual(devuelta?.datos, { ok: true, imagen: { ...imagen, nombre: 'En disco' } })
  assert.deepEqual((await leer(s)).imagenes, [{ ...imagen, nombre: 'En disco' }])
  // Sin su `.huella` no está terminada: no se renombra.
  await rm(join(estudio, `${imagen.id}.jpg.huella`))
  await falla(s, 'POST', `${BASE}/${imagen.id}/nombre`, { nombre: 'x' }, 404, 'Esa imagen ya no está.')
})

test('borrar un pedido: en fila o fallido va ya a la papelera; empezado o de una edición en curso, 409', async (t) => {
  const { app, estudio } = carpetas(t)
  const p = papelera()
  const m = motorDeMentira()
  const s = flow(app, google(), m.motores, apartadero({ papelera: p.papelera }))
  const { id: origen } = sembrar(estudio, 1)
  const borrar = (id: string) => pedir(s, 'POST', `${BASE}/${id}/borrar`)
  const uno = (await pedir(s, 'POST', BASE, PEDIDO))!.datos.id
  const dos = (await pedir(s, 'POST', BASE, { ...PEDIDO, origen }))!.datos.id
  const enUso = 'Esta imagen se está usando para una edición. Espera a que termine para borrarla.'
  await falla(s, 'POST', `${BASE}/${origen}/borrar`, undefined, 409, enUso)
  await falla(
    s,
    'POST',
    `${BASE}/${uno}/borrar`,
    undefined,
    409,
    'Este pedido ya empezó. Podrás borrarlo cuando termine.'
  )
  await falla(s, 'POST', `${BASE}/${idDe(9)}/borrar`, undefined, 404, 'El pedido ya no está en la galería.')
  // En fila: se quita, sin «Deshacer», y ya no llega al motor. La original queda libre.
  const r = await borrar(dos)
  assert.deepEqual([r?.status, r?.datos], [200, { ok: true }])
  assert.deepEqual(p.recibidas, [`${dos}.json`])
  assert.deepEqual(readdirSync(join(estudio, CARPETA_APARTADAS)), [])
  m.sueltas[0].fallar(new Error('no'))
  await quieto(s)
  assert.equal(m.llegados.length, 1)
  // Fallido: igual, con la carpeta de su pedido.
  assert.deepEqual((await borrar(uno))?.datos, { ok: true })
  assert.deepEqual(p.recibidas, [`${dos}.json`, `${uno}.json`, uno])
  assert.deepEqual((await leer(s)).pedidos, [])
  // Una edición que falló no retiene a su original.
  await pedir(s, 'POST', BASE, { ...PEDIDO, origen })
  await hasta(() => m.sueltas.length === 2, 'la edición')
  m.sueltas[1].fallar(new Error('no'))
  await quieto(s)
  assert.equal(typeof (await borrar(origen))?.datos.deshacer, 'string')
})

test('borrar y deshacer: si no se puede mover sigue igual, no se pisa otra, y su video se queda', async (t) => {
  const { app, estudio } = carpetas(t)
  const p = papelera()
  const real = apartadero({ papelera: p.papelera })
  let tomada = true
  const apartadas = {
    ...real,
    apartar(...a: Parameters<typeof real.apartar>) {
      if (tomada) throw new Error('EBUSY')
      return real.apartar(...a)
    }
  }
  const s = flow(app, google(), undefined, apartadas)
  const imagen = sembrar(estudio, 1)
  const { id } = imagen
  mkdirSync(join(estudio, 'videos', 'foto'), { recursive: true })
  writeFileSync(join(estudio, 'videos', 'foto', 'foto.txt'), `Imagen: ${id}\n`)
  await falla(
    s,
    'POST',
    `${BASE}/${id}/borrar`,
    undefined,
    409,
    'No pude moverla: puede que otro programa la tenga abierta.'
  )
  assert.deepEqual((await leer(s)).imagenes, [imagen])
  tomada = false
  const { deshacer: token } = (await pedir(s, 'POST', `${BASE}/${id}/borrar`))!.datos
  assert.ok(existsSync(join(estudio, 'videos', 'foto', 'foto.txt')))
  assert.equal((await pedir(s, 'POST', `${BASE}/${id}/borrar`))?.status, 404)
  // Otra ocupó su sitio: 409 sin mover nada; quitada, la misma ficha la devuelve.
  writeFileSync(join(estudio, `${id}.jpg`), 'otra')
  await falla(s, 'POST', `${BASE}/deshacer`, { token }, 409, /para no pisarlo/)
  assert.equal(readFileSync(join(estudio, `${id}.jpg`), 'utf8'), 'otra')
  await rm(join(estudio, `${id}.jpg`))
  assert.deepEqual((await pedir(s, 'POST', `${BASE}/deshacer`, { token }))?.datos, { ok: true, imagen })
  const yaNo = 'Ya está en la papelera de tu sistema.'
  for (const mal of [token, 'mal', '']) await falla(s, 'POST', `${BASE}/deshacer`, { token: mal }, 410, yaNo)
  // Soltar contesta igual aunque no haya nada con ese nombre.
  for (const mal of [token, 'mal'])
    assert.deepEqual((await pedir(s, 'POST', `${BASE}/soltar`, { token: mal }))?.datos, { ok: true })
  assert.deepEqual(p.recibidas, [])
  assert.deepEqual((await leer(s)).imagenes, [imagen])
})

test('al cerrar Hermit con algo apartado: no vuelve a la galería ni se deshace, y el barrido lo lleva a la papelera', async (t) => {
  const { app, estudio } = carpetas(t)
  const p = papelera()
  const s = flow(app, google(), undefined, apartadero({ papelera: p.papelera }))
  const { id } = sembrar(estudio, 1)
  const { deshacer: token } = (await pedir(s, 'POST', `${BASE}/${id}/borrar`))!.datos
  const otro = flow(app, google(), undefined, apartadero({ papelera: p.papelera }))
  assert.equal((await leer(otro)).total, 0)
  assert.equal((await pedir(otro, 'POST', `${BASE}/deshacer`, { token }))?.status, 410)
  assert.deepEqual(readdirSync(join(estudio, CARPETA_APARTADAS)), [token])
  await barrerApartadas([estudio], p.papelera)
  assert.deepEqual(p.recibidas.sort(), [`${id}.jpg`, `${id}.jpg.huella`, `${id}.json`])
  assert.equal(existsSync(join(estudio, CARPETA_APARTADAS)), false)
})

test('las imágenes de un chat: las de su cadena con todo lo suyo, y nada de fuera', async (t) => {
  const { app, estudio } = carpetas(t)
  const s = flow(app, google())
  // Lo que no es el id de una imagen no lleva a ningún archivo, aunque esté.
  writeFileSync(join(estudio, 'mal.json'), '{}')
  assert.deepEqual(s.archivosDelHilo('mal'), { ids: new Set(['mal']), archivos: [], ocupado: false })
  const nueva = flow(join(app, 'nueva'), google())
  assert.deepEqual(nueva.archivosDelHilo(idDe(1)), { ids: new Set([idDe(1)]), archivos: [], ocupado: false })

  const [a, b, c, d, e] = [1, 2, 3, 4, 5].map(idDe)
  sembrar(estudio, 1)
  sembrar(estudio, 2, { origen: a })
  sembrar(estudio, 3, { origen: b })
  // Editada de una que ya no está: la une su raíz. La 5 es de otro chat.
  sembrar(estudio, 4, { origen: idDe(99), raiz: a })
  sembrar(estudio, 5)
  // Un `.json` dañado, uno que dice ser otra y uno que es un enlace no cuentan.
  writeFileSync(join(estudio, `${idDe(6)}.json`), '{')
  writeFileSync(join(estudio, `${idDe(7)}.json`), JSON.stringify({ id: idDe(8), raiz: a, creada: 1 }))
  let conEnlace = true
  try {
    writeFileSync(join(app, 'fuera.json'), JSON.stringify({ id: idDe(10), raiz: a, creada: 1 }))
    symlinkSync(join(app, 'fuera.json'), join(estudio, `${idDe(10)}.json`))
  } catch {
    conEnlace = false // Windows sin permiso para enlaces.
  }
  mkdirSync(join(estudio, 'pedidos', b), { recursive: true })
  mkdirSync(join(estudio, 'pedidos', e), { recursive: true })
  await rm(join(estudio, `${c}.jpg.huella`))
  const plan = s.archivosDelHilo(a)
  assert.deepEqual([...plan.ids], [a, b, c, d])
  assert.equal(plan.ocupado, false)
  const de = (id: string, ...ext: string[]) => ext.map((x) => join(estudio, id + x))
  assert.deepEqual(plan.archivos, [
    ...de(a, '.jpg', '.jpg.huella', '.json'),
    ...de(b, '.jpg', '.jpg.huella', '.json'),
    join(estudio, 'pedidos', b),
    ...de(c, '.jpg', '.json'),
    ...de(d, '.jpg', '.jpg.huella', '.json')
  ])
  if (conEnlace) assert.ok(existsSync(join(estudio, `${idDe(10)}.json`)))
})

test('mover las imágenes de un chat: se van de la galería, vuelven si algo falla, y limpiar olvida todo lo suyo', async (t) => {
  const { app, estudio } = carpetas(t)
  const m = motorDeMentira()
  const s = flow(app, google(), m.motores)
  const a = sembrar(estudio, 1)
  const b = sembrar(estudio, 2, { origen: a.id })
  const c = sembrar(estudio, 3)
  const mini = (id: string) => join(estudio, 'miniaturas', `${id}.webp`)
  mkdirSync(join(estudio, 'miniaturas'))
  for (const i of [a, b, c]) writeFileSync(mini(i.id), 'mini')

  // Con una edición de la cadena en marcha no se mueve nada; de otra, sí.
  for (const origen of [b.id, a.id]) {
    const n = m.sueltas.length
    const { id } = (await pedir(s, 'POST', BASE, { ...PEDIDO, origen }))!.datos
    await hasta(() => m.sueltas.length > n, 'la edición')
    const plan = s.archivosDelHilo(a.id)
    assert.equal(plan.ocupado, true)
    assert.throws(() => s.moverImagenesDelHilo(plan), {
      message:
        'Espera a que terminen las imágenes de este chat, o cancela en Imágenes las que esperan, antes de eliminarlas.'
    })
    assert.equal(s.archivosDelHilo(c.id).ocupado, false)
    assert.ok(existsSync(join(estudio, `${a.id}.jpg`)))
    m.sueltas[n].fallar(new Error('no'))
    await quieto(s)
    assert.ok(s.archivosDelHilo(a.id).ids.has(id), 'la fallida también es de su chat')
  }
  // La primera de un chat, mientras se hace, también lo retiene.
  const nueva = (await pedir(s, 'POST', BASE, PEDIDO))!.datos.id
  assert.equal(s.archivosDelHilo(nueva).ocupado, true)
  await hasta(() => m.sueltas.length === 3, 'la nueva')
  m.sueltas[2].fallar(new Error('no'))
  await quieto(s)
  assert.equal(s.archivosDelHilo(nueva).ocupado, false)
  // Las fallidas no lo retienen.
  assert.equal(s.archivosDelHilo(a.id).ocupado, false)
  assert.equal((await leer(s)).total, 3)
  assert.equal((await leer(s)).pedidos.length, 3)

  const movidas = s.moverImagenesDelHilo(s.archivosDelHilo(a.id))
  assert.deepEqual((await leer(s)).imagenes, [c])
  movidas.restaurar()
  assert.deepEqual((await leer(s)).imagenes, [c, b, a])
  assert.deepEqual(readFileSync(join(estudio, `${a.id}.jpg`)), PNG)
  assert.ok(existsSync(mini(a.id)))

  const otraVez = s.moverImagenesDelHilo(s.archivosDelHilo(a.id))
  assert.deepEqual(await otraVez.limpiar(), [])
  await hasta(() => !existsSync(mini(a.id)) && !existsSync(mini(b.id)), 'sus miniaturas fuera')
  assert.ok(existsSync(mini(c.id)))
  const final = await leer(s)
  assert.deepEqual(final.imagenes, [c])
  assert.deepEqual(
    final.pedidos.map((p: { id: string }) => p.id),
    [nueva],
    'solo queda la de otro chat'
  )
  assert.deepEqual(readdirSync(join(estudio, 'pedidos')), [nueva])
  assert.deepEqual(
    readdirSync(estudio).filter((n) => n.startsWith('.')),
    []
  )
  // Lo recordado de una limpiada se olvida: otra con su mismo id se lee del disco.
  sembrar(estudio, 1, { prompt: 'nueva' })
  assert.equal((await leer(s, `?imagen=${a.id}`)).imagen.prompt, 'nueva')
})

test('cada `flow()` lleva lo suyo: su cola, sus pedidos, lo que recuerda y lo que deja deshacer', async (t) => {
  const uno = carpetas(t)
  const dos = carpetas(t)
  const mUno = motorDeMentira()
  const mDos = motorDeMentira()
  const p = papelera()
  const a = flow(uno.app, google(), mUno.motores, apartadero({ papelera: p.papelera }))
  const b = flow(dos.app, google(), mDos.motores, apartadero({ papelera: p.papelera }))
  sembrar(uno.estudio, 1, { prompt: 'de uno' })
  sembrar(dos.estudio, 1, { prompt: 'de dos' })
  assert.equal((await leer(a)).imagenes[0].prompt, 'de uno')
  assert.equal((await leer(b)).imagenes[0].prompt, 'de dos')

  for (let i = 0; i < 10; i++) assert.equal((await pedir(a, 'POST', BASE, PEDIDO))?.status, 200)
  await falla(a, 'POST', BASE, PEDIDO, 409, 'La cola está llena. Espera a que termine alguna imagen.')
  assert.equal(b.ocupado(), null)
  assert.deepEqual((await leer(b)).pedidos, [])
  assert.equal((await pedir(b, 'POST', BASE, PEDIDO))?.status, 200)
  await hasta(() => mDos.sueltas.length === 1, 'la de la segunda no espera a la primera')
  mDos.sueltas[0].dar(PNG)
  await quieto(b)
  assert.equal((await leer(b)).total, 2)
  assert.equal(a.ocupado(), 'Hay un pedido en curso en Imágenes.')

  const { deshacer: token } = (await pedir(b, 'POST', `${BASE}/${idDe(1)}/borrar`))!.datos
  assert.equal((await pedir(a, 'POST', `${BASE}/deshacer`, { token }))?.status, 410)
  assert.equal((await pedir(b, 'POST', `${BASE}/deshacer`, { token }))?.datos.imagen.prompt, 'de dos')
  for (let i = 0; i < 10; i++) {
    await hasta(() => mUno.sueltas.length > i, `la ${i + 1}`)
    mUno.sueltas[i].dar(PNG)
  }
  await quieto(a)
  assert.equal((await leer(a)).total, 11)
})
