/**
 * Los cuerpos del Editor y de las galerías (fase 5.7 de la Spec 5): `server/etapas.ts`, `server/piezas.ts`,
 * `server/recortes.ts`, `server/subtitulos.ts` y la pista que se sube (`server/video-de-imagen.ts`). El que manda cada
 * cliente de hoy (la web y el MCP del Editor) llega a la ruta; una forma equivocada es 400 con el nombre del campo, y uno
 * que pasa del tope es 413 y el cliente lo lee. Lo que guarda el Editor no se rechaza nunca: tampoco el de una versión
 * vieja, ni uno con campos que esta no conoce, y lo escrito es lo mismo que antes de tener esquema.
 *
 * Todo va por HTTP de verdad, con los errores contestados como en `server/index.ts`. Nada lanza un agente, un export ni
 * FFmpeg: los cuerpos que lo harían se prueban por un camino que contesta antes.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, beforeEach, test } from 'node:test'
import type { Card, SessionMeta } from '../shared/types.ts'
import { etapasApi } from './etapas.ts'
import { piezasApi } from './piezas.ts'
import { json, responderError } from './http.ts'
import { recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { subtitulos } from './subtitulos.ts'
import { subirPista } from './video-de-imagen.ts'

const MB = 1024 * 1024
/** Lo que cabe en los JSON pequeños y en lo que guarda el Editor. */
const TOPE = MB
const TOPE_EDITOR = 16 * MB

const app = mkdtempSync(join(tmpdir(), 'hermit-esquemas-editor-'))
const trabajo = join(app, 'estilo')
const proyecto = join(trabajo, 'caso')
const video = join(proyecto, 'out', 'caso.mp4')
const pistas = join(app, 'musica')

/** El proyecto de cada test, desde cero: una foto declarada en la pista principal y un MP4 en `out/`. */
beforeEach(() => {
  rmSync(proyecto, { recursive: true, force: true })
  for (const c of ['out', 'imagenes', 'audio']) mkdirSync(join(proyecto, c), { recursive: true })
  writeFileSync(video, 'no es un video de verdad')
  writeFileSync(join(proyecto, 'imagenes', 'foto.png'), 'foto')
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({ version: 2, clips: {}, fuentes: [{ id: 'img-1', ruta: 'imagenes/foto.png', tipo: 'imagen' }] })
  )
})

const meta = { id: 's1', cwd: trabajo, carpeta: 'caso', cardId: 'estilo', title: 'Caso' } as unknown as SessionMeta
const sessions = {
  meta: (id: string) => (id === 's1' ? meta : undefined),
  list: () => [meta],
  setCarpeta: (_id: string, carpeta: string) => {
    meta.carpeta = carpeta
  }
} as unknown as Sessions
const cards = [
  { id: 'estilo', title: 'Estilo', cwd: trabajo, produce: 'video', etapas: [{ id: 'v', listo: 'out/*.mp4' }] }
] as unknown as Card[]

/** Un agente trabaja en la carpeta: «Rearmar» contesta antes de lanzar nada. */
const editor = recortes(
  app,
  () => cards,
  sessions,
  () => true,
  () => ''
)
const subtitular = subtitulos({ carpeta: () => proyecto, scripts: app, python: () => null, banderas: [] })

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://local')
  try {
    // La biblioteca de música del test, en su carpeta temporal y no en `data/musica/`.
    if (url.pathname === '/pista') return json(res, 200, { pista: await subirPista(req, 'tema.mp3', pistas) })
    const atendida =
      (await subtitular.api(req, res, url)) ||
      (await editor.api(req, res, url)) ||
      (await piezasApi(req, res, url, sessions, cards)) ||
      (await etapasApi(
        req,
        res,
        url,
        sessions,
        cards,
        () => {},
        async (f) => f
      ))
    if (!atendida) json(res, 404, { error: 'ruta desconocida' })
  } catch (error) {
    responderError(res, error)
  }
})
await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
const { port } = servidor.address() as AddressInfo
after(async () => {
  await new Promise((ok) => servidor.close(ok).closeAllConnections())
  rmSync(app, { recursive: true, force: true })
})

type Respuesta = { status: number; datos: { error?: string; [k: string]: unknown } }

/** Un POST en su propia conexión. Un corte en vez de una respuesta, o que no conteste, hace fallar el test. */
function mandar(ruta: string, trozos: Iterable<Buffer>, cabeceras: Record<string, string> = {}) {
  return new Promise<Respuesta>((ok, mal) => {
    const opciones = { host: '127.0.0.1', port, path: ruta, method: 'POST', headers: cabeceras, agent: false }
    const pedido = request(opciones, async (res) => {
      let texto = ''
      for await (const trozo of res) texto += trozo
      ok({ status: res.statusCode ?? 0, datos: JSON.parse(texto) })
    })
    pedido.on('error', mal)
    pedido.setTimeout(20_000, () => pedido.destroy(new Error(`${ruta} no contestó`)))
    for (const trozo of trozos) pedido.write(trozo)
    pedido.end()
  })
}

const post = (ruta: string, cuerpo: unknown) =>
  mandar(ruta, [Buffer.from(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo))])

/** `total` bytes en trozos de 1 MB, que son siempre el mismo. */
function* trozosDe(total: number) {
  const trozo = Buffer.alloc(MB, 32)
  for (let falta = total; falta > 0; falta -= MB) yield falta < MB ? trozo.subarray(0, falta) : trozo
}

/** Lo que pasa de `max` es 413 con ese mensaje: anunciado en `content-length` (sin mandarlo) y por trozos sin él. */
async function pasaDelTope(ruta: string, max: number, mensaje: string) {
  const anunciado = await mandar(ruta, [Buffer.alloc(1)], { 'content-length': String(max + 1) })
  assert.deepEqual(anunciado, { status: 413, datos: { error: mensaje } }, `${ruta} con content-length`)
  const porTrozos = await mandar(ruta, trozosDe(max + 1))
  assert.deepEqual(porTrozos, { status: 413, datos: { error: mensaje } }, `${ruta} por trozos`)
}

const guardado = () => JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
const edicionGuardada = () => JSON.parse(readFileSync(join(proyecto, 'public', 'edicion.json'), 'utf8'))

const DONDE = { sesion: 's1' }

/** Cada ruta: lo que mandan hoy sus clientes y lo que contesta, un cuerpo con otra forma y el campo de su 400. */
const RUTAS: {
  ruta: string
  bien: unknown
  contesta: [status: number, error?: RegExp]
  mal: [cuerpo: unknown, campo: RegExp][]
  tope?: number
}[] = [
  {
    ruta: '/api/piezas/borrar',
    bien: { ruta: '/no/esta.mp4' },
    contesta: [404, /Esa pieza ya no está/],
    mal: [[{ ruta: 5 }, /^ruta: /]]
  },
  {
    ruta: '/api/musica/categoria',
    bien: { pista: 'no-esta-en-la-biblioteca.mp3', categoria: 'Épica' },
    contesta: [404, /Esa pista no está/],
    mal: [
      [{ categoria: 'Épica' }, /^pista: /],
      [{ pista: 'a.mp3', categoria: 3 }, /^categoria: /]
    ]
  },
  {
    ruta: '/api/piezas/video',
    bien: { ruta: '/no/esta.png', musica: true, pista: 'a.mp3', segundos: 6, modo: 1, volumen: 80 },
    contesta: [404, /Esa imagen ya no está/],
    mal: [
      [{ ruta: '/a.png', segundos: '6' }, /^segundos: /],
      [{ ruta: '/a.png', musica: 'sí' }, /^musica: /]
    ]
  },
  {
    ruta: '/api/sessions/s1/carpeta',
    bien: { carpeta: 'caso' },
    contesta: [200],
    mal: [[{ carpeta: ['caso'] }, /^carpeta: /]]
  },
  {
    ruta: '/api/sessions/s1/edicion',
    bien: { escenas: { '1. Gancho': { entrada: 'fundido' } }, subtitulos: { tamano: 80 } },
    contesta: [200],
    mal: [
      [{ subtitulos: [] }, /^subtitulos: /],
      [{ escenas: 'todas' }, /^escenas: /],
      [[], /^cuerpo: /]
    ],
    tope: TOPE_EDITOR
  },
  {
    ruta: '/api/sessions/s1/subtitulos',
    bien: {
      ruta: 'out/caso.mp4',
      opciones: { estilo: 'resaltada', tamano: 'mediano', posicion: 'abajo' },
      textos: ['Hola']
    },
    contesta: [200],
    mal: [
      [{ ruta: 'out/caso.mp4', textos: 'Hola' }, /^textos: /],
      [{ ruta: 'out/caso.mp4', textos: ['Hola', 5] }, /^textos\.1: /],
      [{ ruta: 'out/caso.mp4', opciones: 'grandes' }, /^opciones: /]
    ]
  },
  {
    ruta: '/api/recortes/hilo',
    bien: { ruta: video, cardId: 'estilo' },
    contesta: [200],
    mal: [[{ ruta: video, cardId: 7 }, /^cardId: /]]
  },
  {
    ruta: '/api/recortes',
    bien: { ...DONDE, recortes: { version: 2, clips: {}, audios: [], textos: [], subtitulos: [] } },
    contesta: [200],
    mal: [
      [{ ...DONDE, recortes: 'todos' }, /^recortes: /],
      [{ ...DONDE, recortes: [] }, /^recortes: /],
      [{ ...DONDE }, /^recortes: /],
      [{ sesion: 1, recortes: {} }, /^sesion: /]
    ],
    tope: TOPE_EDITOR
  },
  {
    ruta: '/api/recortes/acciones',
    bien: { proyecto, acciones: [{ tipo: 'addText', texto: 'Hola', desde: 0, hasta: 2 }] },
    contesta: [200],
    mal: [
      [{ proyecto, acciones: { tipo: 'delete' } }, /^acciones: /],
      [{ proyecto, acciones: ['delete'] }, /^acciones\.0: /],
      [{ proyecto, accion: 'delete' }, /^accion: /]
    ],
    tope: TOPE_EDITOR
  },
  {
    ruta: '/api/recortes/medio',
    bien: { ...DONDE, origen: 'musica', id: 'no-esta.mp3' },
    contesta: [404, /ya no está en la biblioteca/],
    mal: [[{ ...DONDE, origen: 'musica', id: 5 }, /^id: /]],
    tope: TOPE_EDITOR
  },
  {
    ruta: '/api/recortes/subtitulos',
    bien: DONDE,
    contesta: [409, /está editando/],
    mal: [[{ sesion: {} }, /^sesion: /]],
    tope: TOPE_EDITOR
  },
  {
    ruta: '/api/recortes/rearmar',
    bien: { ...DONDE, formato: 'vertical', exportar: { resolucion: 1080 }, soloAudio: 'wav' },
    contesta: [409],
    mal: [[{ ruta: 5 }, /^ruta: /]],
    tope: TOPE_EDITOR
  },
  {
    ruta: '/api/recortes/cancelar',
    bien: DONDE,
    contesta: [409, /No se está exportando/],
    mal: [[{ proyecto: false }, /^proyecto: /]],
    tope: TOPE_EDITOR
  }
]

for (const { ruta, bien, contesta, mal, tope = TOPE } of RUTAS) {
  test(`${ruta}: el cuerpo de hoy llega; otra forma es 400 con su campo, y de más es 413`, async () => {
    const r = await post(ruta, bien)
    assert.equal(r.status, contesta[0], JSON.stringify(r.datos))
    if (contesta[1]) assert.match(String(r.datos.error), contesta[1])
    // Los subtítulos trabajan después de contestar: aquí acaban enseguida, porque falta el transcriptor.
    while (subtitular.ocupado()) await new Promise((ok) => setImmediate(ok))
    for (const [cuerpo, campo] of mal) {
      const e = await post(ruta, cuerpo)
      assert.equal(e.status, 400, `${JSON.stringify(cuerpo)}: ${JSON.stringify(e.datos)}`)
      assert.match(String(e.datos.error), campo)
    }
    assert.deepEqual(await post(ruta, '{"a":'), { status: 400, datos: { error: 'JSON inválido' } })
    await pasaDelTope(ruta, tope, `Es demasiado grande: el límite es de ${tope / MB} MB.`)
  })
}

test('un guardado rechazado no toca el proyecto', async () => {
  const antes = readFileSync(join(proyecto, 'recortes.json'), 'utf8')
  for (const recortes of [undefined, null, [], 'todos'])
    assert.equal((await post('/api/recortes', { ...DONDE, recortes })).status, 400)
  assert.equal(readFileSync(join(proyecto, 'recortes.json'), 'utf8'), antes)
})

test('el Editor guarda un proyecto con campos que esta versión no conoce: se guarda lo conocido', async () => {
  const texto = { id: 't1', texto: 'Hola', desde: 0, hasta: 2 }
  const recortes = {
    version: 2,
    clips: { 'img-1': { desde: 0, hasta: 3, transicion: '', delFuturo: { a: 1 } } },
    orden: ['img-1'],
    audios: [{ id: 'a1', src: 'audio/musica.wav', inicio: 0, fin: 5, en: 1, volumen: 0.5, delFuturo: true }],
    textos: [{ ...texto, delFuturo: 'x' }],
    subtitulos: [],
    subEstilo: null,
    formato: 'horizontal',
    fuentes: [{ id: 'img-1', ruta: 'imagenes/foto.png', tipo: 'imagen', delFuturo: 1 }],
    pistasDelFuturo: [{ x: 1 }]
  }
  const r = await post('/api/recortes', { ...DONDE, recortes, delFuturo: [1, 2] })
  assert.equal(r.status, 200, JSON.stringify(r.datos))
  const doc = guardado()
  assert.equal(doc.version, 2)
  assert.equal(doc.formato, 'horizontal')
  assert.equal(doc.clips['img-1'].hasta, 3)
  assert.equal(doc.audios[0].src, 'audio/musica.wav')
  assert.equal(doc.textos[0].texto, 'Hola')
  assert.equal(doc.fuentes[0].id, 'img-1')
  assert.doesNotMatch(JSON.stringify(doc), /delFuturo/i)
})

test('un guardado con la forma de la primera versión (el mapa de clips, con su orden y sus audios dentro) se acepta', async () => {
  const recortes = {
    'img-1': { desde: 0, hasta: 4, transicion: '' },
    orden: ['img-1'],
    audios: [{ id: 'a1', src: 'audio/musica.wav', inicio: 0, fin: 5, en: 0, volumen: 1 }]
  }
  const r = await post('/api/recortes', { ...DONDE, recortes })
  assert.equal(r.status, 200, JSON.stringify(r.datos))
  const doc = guardado()
  assert.equal(doc.version, 2)
  assert.deepEqual(doc.orden, ['img-1'])
  assert.equal(doc.fuentes[0].id, 'img-1')
  assert.equal(doc.audios[0].src, 'audio/musica.wav')
})

test('un proyecto largo, de varios MB, se guarda entero', async () => {
  const subtitulos = Array.from({ length: 30_000 }, (_, i) => ({
    id: `s${i}`,
    texto: `Una línea de subtítulos con acentos, la número ${i}`,
    desde: i,
    hasta: i + 0.9
  }))
  const cuerpo = { ...DONDE, recortes: { version: 2, clips: {}, audios: [], textos: [], subtitulos } }
  assert.ok(JSON.stringify(cuerpo).length > 2 * MB)
  assert.equal((await post('/api/recortes', cuerpo)).status, 200)
})

test('la edición a mano de una versión vieja se guarda, y lo que no conoce no llega al archivo', async () => {
  const frases = [{ palabras: [{ t: 'Hola', s: 0, e: 0.5, delFuturo: 1 }] }]
  const r = await post('/api/sessions/s1/edicion', {
    version: 1,
    capas: { c2: { texto: 'VIEJA' } },
    // «mono» es el id que la monoespaciada tenía antes.
    subtitulos: { fuente: 'mono', frases, delFuturo: true },
    escenas: { '1. Gancho': { entrada: 'fundido', delFuturo: 2 } }
  })
  assert.equal(r.status, 200, JSON.stringify(r.datos))
  assert.deepEqual(edicionGuardada(), {
    subtitulos: { fuente: 'jbmono', frases: [{ palabras: [{ t: 'Hola', s: 0, e: 0.5 }] }] },
    escenas: { '1. Gancho': { entrada: 'fundido' } }
  })
})

test('la portada de más de 40 MB es 413 con su mensaje, y el cliente lo lee', async () => {
  const ruta = '/api/recortes/portada?sesion=s1&nombre=p.png'
  assert.equal((await mandar(ruta, [])).status, 400)
  await pasaDelTope(ruta, 40 * MB, 'Sube una imagen de menos de 40 MB.')
})

test('la pista de más de 100 MB es 413 con su mensaje y no deja archivo, en la biblioteca ni en el proyecto', async () => {
  const mensaje = 'Sube un audio de verdad (.mp3, .wav, .m4a, .ogg, .aac o .flac), de menos de 100 MB.'
  await pasaDelTope('/pista', 100_000_000, mensaje)
  assert.deepEqual(existsSync(pistas) ? readdirSync(pistas) : [], [])
  const importar = '/api/recortes/importar?sesion=s1&nombre=tema.mp3'
  const r = await mandar(importar, [Buffer.alloc(1)], { 'content-length': '100000001' })
  assert.deepEqual(r, { status: 413, datos: { error: mensaje } })
  assert.deepEqual(readdirSync(join(proyecto, 'audio')), [])
})
