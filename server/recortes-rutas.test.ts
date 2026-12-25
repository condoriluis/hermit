import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, beforeEach, test } from 'node:test'
import { Worker } from 'node:worker_threads'
import type { Card, ServerPush, SessionMeta } from '../shared/types.ts'
import { json, responderError } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * Las rutas del Editor (issue 476): qué contesta cada una, bien y cuando se niega, y en qué orden se miran. El orden
 * decide la respuesta: hay prefijos (`/prox`, `/enviadas`, `/portada`, `/voz`), unas leen el cuerpo antes de buscar el
 * proyecto y otras después. Los videos son de mentira, y lo único que se lanza es FFmpeg y los programas del test.
 */

const hay = !spawnSync(rutaPython(), ['--version']).error && !spawnSync('ffmpeg', ['-version']).error

const raiz = mkdtempSync(join(tmpdir(), 'hermit-rutas-'))
const app = join(raiz, 'app')
const trabajo = join(raiz, 'estilo')
const FOTO = join(trabajo, 'foto')
const DOS = join(trabajo, 'dos')
const CLIPS = join(trabajo, 'clips')
const FUERA = join(raiz, 'fuera')

function escribir(dir: string, rel: string, contenido: unknown): string {
  const ruta = join(dir, rel)
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, typeof contenido === 'string' ? contenido : JSON.stringify(contenido))
  return ruta
}

const FUENTES = [{ id: 'img-1', ruta: 'imagenes/foto.png', tipo: 'imagen' }]
const hiloDeFoto = {
  id: 's1',
  cwd: trabajo,
  carpeta: 'foto',
  cardId: 'estilo',
  title: 'Foto'
} as unknown as SessionMeta
const hiloVacio = { id: 's2', cwd: trabajo, carpeta: 'nada', cardId: 'estilo', title: 'Nada' } as unknown as SessionMeta

/** Lo que cambia de un test a otro. */
let trabaja = false
let avisos: ServerPush[] = []
let hilos: SessionMeta[] = []
let donante: string | undefined
let buscado: string[][] = []
let adoptado: unknown[] = []

const limpiar = () => rm(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })

/** Los tres proyectos, desde cero: una foto declarada, dos MP4 terminados y una escena de `clips/`. */
beforeEach(async () => {
  await limpiar()
  escribir(FOTO, 'imagenes/foto.png', 'foto')
  escribir(FOTO, 'recortes.json', { version: 2, clips: {}, fuentes: FUENTES })
  for (const f of ['1-uno.mp4', '2-dos.mp4']) escribir(DOS, `out/redes/${f}`, f)
  escribir(CLIPS, 'clips/esc-01.mp4', 'escena')
  escribir(FUERA, 'out/a.mp4', 'ajeno')
  trabaja = false
  avisos = []
  hilos = [hiloDeFoto, hiloVacio]
  donante = undefined
  buscado = []
  adoptado = []
})

const sessions = {
  meta: (id: string) => hilos.find((h) => h.id === id),
  list: () => hilos,
  create: (datos: Partial<SessionMeta>) => {
    const meta = { ...datos, id: `n${hilos.length}` } as SessionMeta
    hilos.push(meta)
    return meta
  },
  buscaEnHistorial: (...agujas: string[]) => {
    buscado.push(agujas)
    return donante
  },
  adoptar: (...datos: unknown[]) => adoptado.push(datos)
} as unknown as Sessions
const cards = [
  {
    id: 'estilo',
    title: 'Estilo',
    cwd: trabajo,
    produce: 'video',
    etapas: [{ id: 'v', listo: 'out/*.mp4', fase: 'video' }]
  },
  { id: 'herramienta', title: 'Herramienta', cwd: join(raiz, 'otra') }
] as unknown as Card[]

const { api } = recortes(
  app,
  () => cards,
  sessions,
  () => trabaja,
  () => 'modelo',
  (m) => avisos.push(m),
  { papelera: async () => [], ejecutarPortada: async () => {}, finalDe: () => undefined }
)
const NADIE = { status: 404, datos: 'nadie la atiende' }
const servidor = createServer(async (req, res) => {
  try {
    if (!(await api(req, res, new URL(req.url ?? '/', 'http://local')))) json(res, NADIE.status, NADIE.datos)
  } catch (error) {
    responderError(res, error)
  }
})
await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
const { port } = servidor.address() as AddressInfo
after(async () => {
  await new Promise((ok) => servidor.close(ok).closeAllConnections())
  await limpiar()
})

type Respuesta = { status: number; datos: unknown }
/** Una petición en su propia conexión; un cuerpo que no es texto va como JSON. */
function pedir(metodo: string, ruta: string, cuerpo?: unknown): Promise<Respuesta> {
  return new Promise((ok, mal) => {
    const texto = cuerpo === undefined || typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)
    const headers = texto === undefined ? {} : { 'content-length': Buffer.byteLength(texto) }
    const opciones = { host: '127.0.0.1', port, path: ruta, method: metodo, headers, agent: false }
    const pedido = request(opciones, async (res) => {
      let leido = ''
      for await (const trozo of res) leido += trozo
      ok({ status: res.statusCode ?? 0, datos: JSON.parse(leido) })
    })
    pedido.on('error', mal)
    pedido.setTimeout(20_000, () => pedido.destroy(new Error(`${metodo} ${ruta} no contestó`)))
    pedido.end(texto)
  })
}
/** Un error, y con `clave` el de una frase del área `exportar`. Lo que lee el agente va sin ella (`delAgente`). */
const con = (status: number, error: string, clave?: string, ...datos: unknown[]): Respuesta => ({
  status,
  datos: { error, ...(clave ? { clave: `exportar.${clave}` } : {}), ...(datos.length ? { datos } : {}) }
})
const delAgente = ({ status, datos }: Respuesta) => con(status, (datos as { error: string }).error)
const en = (proyecto: string, mas = '') => `?proyecto=${encodeURIComponent(proyecto)}${mas}`

/* ---------- Quién atiende, y cuándo se lee el cuerpo ---------- */

const SIN_CLIPS = con(404, 'Ese proyecto no tiene clips.', 'sinClips')
const HILO_404 = con(404, 'Ese hilo no tiene clips para recortar.', 'hiloSinClips')
const HILO_403 = con(403, 'Ese hilo no tiene clips para recortar.', 'hiloSinClips')
const FUERA_404 = con(404, 'Fuera de las carpetas de tus piezas', 'fueraDeTusPiezas')
const FUERA_403 = con(403, 'Fuera de las carpetas de tus piezas', 'fueraDeTusPiezas')
const JSON_MAL = con(400, 'JSON inválido')
const RECORTES_MAL = con(400, 'recortes: Entrada inválida: se esperaba registro, recibido indefinido')
const VIDEO_404 = con(404, 'Ese video ya no está o no se abre en el Editor.', 'videoNoSeAbre')
const CAMINO = '/api/recortes'

/** Las que leen: su ruta, lo que contestan a un hilo sin video y a una carpeta de fuera. */
const LECTURAS: [ruta: string, hilo: Respuesta, fuera: Respuesta][] = [
  ['/proxies', SIN_CLIPS, SIN_CLIPS],
  ['/proxy', SIN_CLIPS, SIN_CLIPS],
  ['/proxima', SIN_CLIPS, SIN_CLIPS],
  ['/reves', SIN_CLIPS, SIN_CLIPS],
  ['/enviadas', VIDEO_404, VIDEO_404],
  ['/portada', SIN_CLIPS, SIN_CLIPS],
  ['/portada/ajustes', SIN_CLIPS, SIN_CLIPS],
  ['/portada/cuadro', SIN_CLIPS, SIN_CLIPS],
  ['/portada/fuente', SIN_CLIPS, SIN_CLIPS],
  ['/voz/estado', SIN_CLIPS, SIN_CLIPS],
  ['', HILO_404, FUERA_404],
  ['/timeline', HILO_404, FUERA_404],
  ['/audios', HILO_404, FUERA_404],
  ['/estado', HILO_404, FUERA_404],
  ['/tiras', HILO_404, FUERA_404],
  ['/tiras/hoja', HILO_404, FUERA_404],
  ['/onda', HILO_404, FUERA_404]
]

/** Las que reciben un cuerpo JSON: lo mínimo que pasa su esquema y lo que contestan a los mismos dos. */
const ESCRITURAS: [ruta: string, cuerpo: object, hilo: Respuesta, fuera: Respuesta][] = [
  ['/portada/deshacer', {}, SIN_CLIPS, SIN_CLIPS],
  ['/portada/aplicar', {}, SIN_CLIPS, SIN_CLIPS],
  ['/voz', {}, SIN_CLIPS, SIN_CLIPS],
  ['/voz/regenerar', {}, SIN_CLIPS, SIN_CLIPS],
  ['', { recortes: {} }, HILO_403, FUERA_403],
  ['/acciones', {}, HILO_403, FUERA_403],
  ['/medio', {}, HILO_403, FUERA_403],
  ['/subtitulos', {}, HILO_403, FUERA_403],
  ['/rearmar', {}, HILO_403, FUERA_403],
  ['/cancelar', {}, HILO_403, FUERA_403]
]
const ALIAS: Record<string, string> = {
  '/timeline': '/timeline',
  '/estado': '/estado',
  '/acciones': '/timeline/acciones'
}
/** Las de otro nombre son las que lee el agente. */
const segun = (ruta: string, r: Respuesta) => (ALIAS[ruta] ? delAgente(r) : r)

test('sin proyecto, cada lectura contesta lo suyo, también la que solo comparte prefijo', async () => {
  for (const [ruta, hilo, fuera] of LECTURAS)
    for (const camino of [CAMINO + ruta, ...(ALIAS[ruta] ? [ALIAS[ruta]] : [])]) {
      for (const sesion of ['s2', 'no-hay'])
        assert.deepEqual(await pedir('GET', `${camino}?sesion=${sesion}`), segun(ruta, hilo), `${camino} por ${sesion}`)
      assert.deepEqual(await pedir('GET', camino + en(FUERA)), segun(ruta, fuera), `${camino} de fuera`)
      const mp4 = encodeURIComponent(join(FUERA, 'out', 'a.mp4'))
      assert.deepEqual(await pedir('GET', `${camino}?ruta=${mp4}`), segun(ruta, fuera), `${camino} por un MP4 de fuera`)
      assert.deepEqual(await pedir('GET', camino), segun(ruta, fuera), `${camino} sin decir cuál`)
    }
})

test('las que reciben JSON lo leen y lo comprueban antes de buscar el proyecto', async () => {
  for (const [ruta, cuerpo, hilo, fuera] of ESCRITURAS)
    for (const camino of [CAMINO + ruta, ...(ALIAS[ruta] ? [ALIAS[ruta]] : [])]) {
      assert.deepEqual(await pedir('POST', camino, { ...cuerpo, sesion: 's2' }), segun(ruta, hilo), camino)
      assert.deepEqual(await pedir('POST', camino, { ...cuerpo, proyecto: FUERA }), segun(ruta, fuera), camino)
      assert.deepEqual(await pedir('POST', camino, '{"a":'), JSON_MAL, camino)
      const campo = await pedir('POST', camino, { ...cuerpo, sesion: 5 })
      assert.equal(campo.status, 400, camino)
      assert.match(JSON.stringify(campo.datos), /^\{"error":"sesion: /, camino)
    }
  assert.deepEqual(await pedir('POST', CAMINO, { sesion: 's2' }), RECORTES_MAL)
})

test('las de cuerpo crudo buscan el proyecto antes de leerlo, y lo descartan', async () => {
  // Con lo que anuncian pasarían de su tope (413), si lo hubieran mirado.
  const grande = 'x'.repeat(41 * 1024 * 1024)
  assert.deepEqual(await pedir('POST', `${CAMINO}/portada?sesion=s2`, grande), SIN_CLIPS)
  assert.deepEqual(await pedir('POST', `${CAMINO}/importar?sesion=s2&nombre=a.mp3`, grande), HILO_404)
  assert.deepEqual(await pedir('POST', `${CAMINO}/importar${en(FUERA)}&nombre=a.mp3`, 'x'), HILO_404)
})

test('el proyecto lo dice el cuerpo o la dirección en la portada y la voz; en las demás, solo el cuerpo', async () => {
  // Un `sesion` del cuerpo manda sobre el de la dirección.
  for (const ruta of ['/portada/deshacer', '/voz']) {
    const suyo = await pedir('POST', `${CAMINO}${ruta}?sesion=s1`, {})
    assert.notDeepEqual(suyo, SIN_CLIPS, ruta)
    assert.deepEqual(await pedir('POST', `${CAMINO}${ruta}?sesion=s1`, { sesion: 's2' }), SIN_CLIPS, ruta)
  }
  for (const [ruta, cuerpo] of [
    ['', { recortes: {} }],
    ['/acciones', {}],
    ['/cancelar', {}]
  ] as const)
    assert.deepEqual(await pedir('POST', `${CAMINO}${ruta}?sesion=s1`, cuerpo), segun(ruta, FUERA_403), ruta)
})

test('lo que ninguna atiende sigue de largo, sin leer su cuerpo', async () => {
  for (const [metodo, ruta] of [
    ['GET', '/api/recortes/proxima?sesion=s1'],
    ['POST', '/api/recortes/proxies'],
    ['POST', '/api/recortes/reves'],
    ['POST', '/api/recortes/sonidos'],
    ['POST', '/api/recortes/sonido'],
    ['GET', '/api/recortes/enviadas-otra'],
    ['DELETE', '/api/recortes/enviadas'],
    ['GET', '/api/recortes/importar'],
    ['GET', '/api/recortes/portada/otra'],
    ['GET', '/api/recortes/portadas'],
    ['GET', '/api/recortes/portada/aplicar'],
    ['GET', '/api/recortes/portada/deshacer'],
    ['POST', '/api/recortes/portada/ajustes'],
    ['POST', '/api/recortes/portada/cuadro'],
    ['POST', '/api/recortes/portada/fuente'],
    ['DELETE', '/api/recortes/portada'],
    ['GET', '/api/recortes/voz'],
    ['POST', '/api/recortes/voz/estado'],
    ['GET', '/api/recortes/voz/regenerar'],
    ['GET', '/api/recortes/voz/otra'],
    ['PUT', '/api/recortes'],
    ['POST', '/api/recortes/timeline'],
    ['POST', '/timeline'],
    ['GET', '/timeline/acciones'],
    ['GET', '/api/recortes/acciones'],
    ['POST', '/api/recortes/audios'],
    ['POST', '/api/recortes/estado'],
    ['POST', '/estado'],
    ['POST', '/api/recortes/tiras'],
    ['POST', '/api/recortes/tiras/hoja'],
    ['POST', '/api/recortes/onda'],
    ['GET', '/api/recortes/medio'],
    ['GET', '/api/recortes/subtitulos'],
    ['GET', '/api/recortes/rearmar'],
    ['GET', '/api/recortes/cancelar'],
    ['GET', '/api/recortes/hilo'],
    ['GET', '/api/recortes/nuevo'],
    ['GET', '/api/recortes/'],
    ['GET', '/api/recortes/otra'],
    ['GET', '/api/otra']
  ])
    assert.deepEqual(await pedir(metodo, ruta, metodo === 'GET' ? undefined : '{"a":'), NADIE, `${metodo} ${ruta}`)
})

test('con varios videos, todas piden decir cuál menos la que abre el Editor; uno que no está es 404', async () => {
  const cual = con(409, 'Este proyecto tiene 2 videos: di cuál en `video`. Son «1-uno», «2-dos».', 'variosVideos', 2, [
    '1-uno',
    '2-dos'
  ])
  const no = con(404, 'Este proyecto no tiene un video «3-tres». Tiene «1-uno», «2-dos».', 'sinEseVideo', '3-tres', [
    '1-uno',
    '2-dos'
  ])
  for (const [ruta] of LECTURAS) {
    if (ruta) assert.deepEqual(await pedir('GET', CAMINO + ruta + en(DOS)), segun(ruta, cual), ruta)
    assert.deepEqual(await pedir('GET', CAMINO + ruta + en(DOS, '&video=3-tres')), segun(ruta, no), ruta)
  }
  for (const [ruta, cuerpo] of ESCRITURAS) {
    assert.deepEqual(await pedir('POST', CAMINO + ruta, { ...cuerpo, proyecto: DOS }), segun(ruta, cual), ruta)
    assert.deepEqual(
      await pedir('POST', CAMINO + ruta, { ...cuerpo, proyecto: DOS, video: '3-tres' }),
      segun(ruta, no),
      ruta
    )
  }
  for (const ruta of ['/portada', '/importar']) {
    assert.deepEqual(await pedir('POST', CAMINO + ruta + en(DOS), 'x'), cual, ruta)
    assert.deepEqual(await pedir('POST', CAMINO + ruta + en(DOS, '&video=3-tres'), 'x'), no, ruta)
  }
  assert.deepEqual(
    await pedir('GET', `${CAMINO}/estado${en(FOTO, '&video=otro')}`),
    con(404, 'Este proyecto no tiene varios videos: «otro» sobra en `video`.')
  )
  assert.deepEqual(readdirSync(DOS), ['out'], 'nada de esto escribe')
  assert.deepEqual(avisos, [])
})

/* ---------- Cada ruta, con su proyecto ---------- */

test('las lecturas de un proyecto: lo que dan y lo que niegan', async () => {
  const q = en(FOTO)
  assert.deepEqual(await pedir('GET', `${CAMINO}/proxies${q}`), { status: 200, datos: { proxies: {}, faltan: 0 } })
  assert.deepEqual(await pedir('GET', `${CAMINO}/tiras${q}`), { status: 200, datos: { fuentes: {} } })
  assert.deepEqual(await pedir('GET', `${CAMINO}/tiras/hoja${q}`), con(400, 'Esa hoja no existe.', 'sinHoja'))
  assert.deepEqual(await pedir('GET', `${CAMINO}/voz/estado${q}`), { status: 200, datos: { regenerando: null } })
  assert.deepEqual(await pedir('GET', `${CAMINO}/enviadas${q}`), {
    status: 200,
    datos: { proyecto: FOTO, imagenes: [] }
  })
  assert.deepEqual(await pedir('GET', `${CAMINO}/sonido?id=no-hay`), con(404, 'Ese sonido no está.', 'sinSonido'))
  const { sonidos } = (await pedir('GET', `${CAMINO}/sonidos`)).datos as { sonidos: { id: string; nombre: string }[] }
  assert.ok(sonidos.length)
  assert.ok(!sonidos.some((s) => 'ruta' in s), 'la ruta del disco no sale')
  const { audio } = (await pedir('POST', `${CAMINO}/medio`, { proyecto: CLIPS, origen: 'sonido', id: sonidos[0].id }))
    .datos as { audio: { nombre: string; src: string } }
  assert.equal(audio.nombre, sonidos[0].nombre)
  assert.ok(existsSync(join(CLIPS, audio.src)))
  assert.deepEqual(
    await pedir('POST', `${CAMINO}/portada${q}`),
    con(400, 'Sube una imagen de menos de 40 MB.', 'imagenMuyGrande')
  )
  // El archivo de `src`: uno que no es una ruta, uno de fuera y uno que no está.
  for (const ruta of ['/reves', '/onda']) {
    for (const src of ['', '%20', 'https://otra.parte/a.wav', 'a%0Ab'])
      assert.deepEqual(
        await pedir('GET', `${CAMINO}${ruta}${q}&src=${src}`),
        con(400, 'Ruta inválida', 'rutaInvalida'),
        src
      )
    for (const src of ['../clips/clips/esc-01.mp4', join(FUERA, 'out', 'a.mp4'), '.'])
      assert.deepEqual(
        await pedir('GET', `${CAMINO}${ruta}${q}&src=${encodeURIComponent(src)}`),
        con(403, 'Fuera del proyecto', 'fueraDelProyecto'),
        src
      )
  }
  assert.deepEqual(await pedir('GET', `${CAMINO}/onda${q}&src=audio/no.wav`), con(404, 'No existe', 'noExiste'))
  assert.equal((await pedir('GET', `${CAMINO}/reves${q}&src=imagenes/foto.png`)).status, 400)
})

test('los audios del proyecto salen por carpetas, en su orden, y solo los que son audio', async () => {
  for (const f of [
    'voces/d.ogg',
    'voz/c.m4a',
    'musica/b.mp3',
    'audio/z.WAV',
    'audio/a.flac',
    'raiz.aac',
    'audio/no.txt'
  ])
    escribir(FOTO, f, 'x')
  mkdirSync(join(FOTO, 'audio', 'carpeta.mp3'))
  const { status, datos } = await pedir('GET', `${CAMINO}/audios${en(FOTO)}`)
  assert.equal(status, 200)
  assert.deepEqual(datos, {
    audios: [
      ['a', 'audio/a.flac'],
      ['z.WAV', 'audio/z.WAV'],
      ['b', 'musica/b.mp3'],
      ['c', 'voz/c.m4a'],
      ['d', 'voces/d.ogg'],
      ['raiz', 'raiz.aac']
    ].map(([nombre, src]) => ({ nombre, src, duracion: 0 }))
  })
})

test('abrir el proyecto, leerlo como el agente y su estado', async () => {
  const guardada = [{ id: 'i1', src: 'imagenes/no.png', desde: 0, hasta: 1 }]
  escribir(FOTO, 'recortes.json', { version: 2, clips: {}, fuentes: FUENTES, imagenes: guardada })
  const abierto = (await pedir('GET', CAMINO + en(FOTO))).datos as Record<string, unknown>
  assert.deepEqual(Object.keys(abierto), ABIERTO)
  assert.deepEqual([abierto.proyecto, abierto.modo, abierto.fuentes], [FOTO, 'clips', FUENTES])
  assert.equal((abierto.imagenes as { falta?: boolean }[])[0].falta, true)
  assert.deepEqual(abierto.estado, { estado: 'listo' })
  const linea = (await pedir('GET', `${CAMINO}/timeline${en(FOTO)}`)).datos as Record<string, unknown>
  assert.deepEqual(Object.keys(linea), LINEA)
  assert.equal((linea.imagenes as { falta?: boolean }[])[0].falta, true)
  assert.deepEqual([linea.total, linea.formato, linea.exportar, linea.lineasVoz], [6, 'vertical', null, []])
  // Los alias dan lo mismo.
  assert.deepEqual((await pedir('GET', `/timeline${en(FOTO)}`)).datos, linea)
  const estado = { status: 200, datos: { estado: 'listo', proyecto: FOTO, log: '' } }
  assert.deepEqual(await pedir('GET', `${CAMINO}/estado?sesion=s1`), estado)
  assert.deepEqual(await pedir('GET', '/estado?sesion=s1'), estado)
  // Con varios videos abre el primero, y los dice.
  const primero = (await pedir('GET', CAMINO + en(DOS))).datos as Record<string, unknown>
  assert.deepEqual(Object.keys(primero), ['proyecto', 'huella', 'modo', 'video', 'videos', ...ABIERTO_VACIO])
  assert.deepEqual([primero.video, primero.proyecto], ['1-uno', join(DOS, 'editor', '1-uno')])
  // La dirección de su portada dice de cuál es, aunque no se pidiera.
  escribir(DOS, 'portada/1-uno.png', 'x')
  const { portada } = (await pedir('GET', CAMINO + en(DOS))).datos as { portada: { url: string } }
  assert.match(portada.url, /[?&]video=1-uno(&|$)/)
})
const ABIERTO_VACIO = ['clips', 'audios', 'textos', 'subtitulos', 'portada', 'estado']
const ABIERTO = [
  'proyecto',
  'huella',
  'modo',
  'clips',
  'fuentes',
  'audios',
  'textos',
  'imagenes',
  'subtitulos',
  'portada',
  'estado'
]
const LINEA =
  'proyecto total orden clips fuentes bloques audios textos imagenes subtitulos lineasVoz formato exportar estado'.split(
    ' '
  )

test('guardar: escribe, avisa y dice lo guardado; se niega sin clips, con un audio de fuera o si cambió', async () => {
  const antes = readFileSync(join(FOTO, 'recortes.json'), 'utf8')
  const audio = (src: string) => ({ id: 'a1', src, nombre: 'A', inicio: 0, fin: 1, en: 0, volumen: 1 })
  const recs = (mas: object = {}) => ({ version: 2, clips: {}, ...mas })
  const guardar = (recortes: object, mas: object = {}) => pedir('POST', CAMINO, { sesion: 's1', recortes, ...mas })
  assert.deepEqual(
    await guardar(recs({ audios: [audio('https://otra.parte/a.wav')] })),
    con(400, 'Ruta de audio no permitida: https://otra.parte/a.wav', 'audioNoPermitido', 'https://otra.parte/a.wav')
  )
  const cambio = await guardar(recs(), { huella: 'vieja' })
  assert.equal(cambio.status, 409)
  assert.equal((cambio.datos as { error: string }).error, 'La edición cambió mientras tanto.')
  assert.equal(readFileSync(join(FOTO, 'recortes.json'), 'utf8'), antes)
  assert.deepEqual(avisos, [])

  const { status, datos } = await guardar(recs({ audios: [audio('audio/a.wav')], formato: 'horizontal' }))
  assert.equal(status, 200)
  const { huella } = datos as { huella: string }
  assert.deepEqual(Object.keys(datos as object), GUARDADO)
  assert.deepEqual(avisos, [{ type: 'recortes', proyecto: FOTO, evento: 'timeline', huella }])
  const leerDoc = () => JSON.parse(readFileSync(join(FOTO, 'recortes.json'), 'utf8'))
  const doc = leerDoc()
  assert.deepEqual([doc.formato, doc.audios[0].src, doc.fuentes], ['horizontal', 'audio/a.wav', FUENTES])

  // Las imágenes que el Editor no manda se quedan.
  const imagenes = [{ id: 'i1', src: 'imagenes/foto.png', desde: 0, hasta: 1 }]
  assert.equal((await guardar(recs({ imagenes }))).status, 200)
  assert.equal((await guardar(recs())).status, 200)
  assert.equal(leerDoc().imagenes[0].src, 'imagenes/foto.png')

  // Una carpeta que ya solo tiene la copia sin editar de un video que no está se abre, pero no tiene qué guardar.
  escribir(join(trabajo, 'solo-copia'), 'revision/maestro-01.mp4', 'copia')
  escribir(join(trabajo, 'solo-copia'), 'revision/maestro.json', {
    modo: 'post',
    salida: join(trabajo, 'solo-copia', 'out', 'a.mp4'),
    fuentes: [
      { nombre: 'video-01', origen: join(trabajo, 'solo-copia', 'out', 'a.mp4'), maestro: 'revision/maestro-01.mp4' }
    ]
  })
  const nada = { proyecto: join(trabajo, 'solo-copia') }
  assert.deepEqual(
    await pedir('POST', CAMINO, { ...nada, recortes: recs() }),
    con(404, 'Ese proyecto no tiene clips para recortar.', 'sinClipsParaRecortar')
  )
  assert.deepEqual(
    await pedir('POST', `${CAMINO}/acciones`, { ...nada, accion: { tipo: 'render' } }),
    con(404, 'Ese proyecto no tiene clips para recortar.')
  )
  // La carpeta de uno de varios nace al guardar, y no la crea nada antes.
  assert.equal(existsSync(join(DOS, 'editor')), false)
  assert.equal((await pedir('POST', CAMINO, { proyecto: DOS, video: '2-dos', recortes: recs() })).status, 200)
  assert.deepEqual(readdirSync(join(DOS, 'editor', '2-dos')), ['recortes.json'])
  // Y también se abre por ella.
  const suyo = (await pedir('GET', CAMINO + en(join(DOS, 'editor', '2-dos')))).datos as { video: string }
  assert.equal(suyo.video, '2-dos')
})
const GUARDADO = ['ok', 'huella', 'orden', 'audios', 'formato', 'textos', 'subtitulos', 'edicion']

test('las acciones: sin ninguna, un medio de fuera, una que falla a medias y la portada de fuera', async () => {
  const antes = readFileSync(join(FOTO, 'recortes.json'), 'utf8')
  const mandar = (cuerpo: object) => pedir('POST', `${CAMINO}/acciones`, { sesion: 's1', ...cuerpo })
  for (const cuerpo of [{}, { acciones: [] }, { accion: null }])
    assert.deepEqual(await mandar(cuerpo), con(400, 'Envía `accion` o `acciones`.'))
  const addMedia = (ruta: string) => ({ accion: { tipo: 'addMedia', medio: 'imagen', ruta } })
  for (const ruta of ['', '../clips/clips/esc-01.mp4'])
    assert.deepEqual(await mandar(addMedia(ruta)), con(400, `«${ruta}» no está dentro de la carpeta del proyecto.`))
  assert.deepEqual(await mandar(addMedia('imagenes/no.png')), con(400, '«imagenes/no.png» no está en el proyecto.'))
  assert.equal(existsSync(join(FOTO, 'revision')), false, 'negada antes de escribir nada')

  // La segunda falla: no se guarda ninguna, ni queda apuntada la primera.
  const texto = { tipo: 'addText', texto: 'Hola', desde: 0, hasta: 1, idempotencyKey: 'k1' }
  escribir(FUERA, 'a.png', 'x')
  const portada = '../../fuera/a.png'
  assert.deepEqual(
    await mandar({ acciones: [texto, { tipo: 'setCover', archivo: portada }] }),
    con(400, `La portada tiene que ser una imagen dentro del proyecto: «${portada}» no lo es.`)
  )
  assert.equal(readFileSync(join(FOTO, 'recortes.json'), 'utf8'), antes)
  assert.deepEqual(avisos, [])
  assert.equal(existsSync(join(FOTO, 'revision')), false, 'un lote que falla a medias no deja rastro')

  // Repetido con las mismas llaves, se aplica entero; otra vez, ya no.
  const lote = { acciones: [texto, { ...texto, idempotencyKey: 'k2' }] }
  const r = await mandar(lote)
  assert.equal(r.status, 200, JSON.stringify(r.datos))
  assert.deepEqual(Object.keys(r.datos as object), ['ok', 'resultados', 'total'])
  assert.deepEqual(
    resultadosDe(r).map((x) => x.idempotente),
    [false, false]
  )
  assert.equal(textosDe(FOTO), 2)
  assert.equal(avisos.length, 1)
  assert.deepEqual(llavesDe(FOTO), ['k1', 'k2'])
  assert.deepEqual(resultadosDe(await mandar(lote)), [
    { tipo: 'addText', idempotencyKey: 'k1', cambiado: false, idempotente: true, detalle: 'Ya aplicada (k1)' },
    { tipo: 'addText', idempotencyKey: 'k2', cambiado: false, idempotente: true, detalle: 'Ya aplicada (k2)' }
  ])
  assert.equal(textosDe(FOTO), 2)
  assert.equal(avisos.length, 1)

  // Ni dos veces en el mismo lote.
  const doble = { ...texto, idempotencyKey: 'k0' }
  assert.equal(resultadosDe(await mandar({ acciones: [doble, doble] }))[1].detalle, 'Ya aplicada (k0)')
  assert.equal(textosDe(FOTO), 3)
  assert.deepEqual(llavesDe(FOTO), ['k1', 'k2', 'k0'])
})

/* ---------- Un lote del agente que falla se puede repetir (issue 486) ---------- */

type ResultadoDeAccion = { idempotencyKey?: string; idempotente: boolean; detalle: string; pendiente?: boolean }
const resultadosDe = (r: Respuesta) => (r.datos as { resultados: ResultadoDeAccion[] }).resultados
const textosDe = (dir: string) => (JSON.parse(readFileSync(join(dir, 'recortes.json'), 'utf8')).textos ?? []).length
const registroDe = (dir: string) => join(dir, 'revision', 'acciones.jsonl')
/** Las llaves apuntadas en `revision/acciones.jsonl`, en su orden. */
const llavesDe = (dir: string): string[] =>
  existsSync(registroDe(dir))
    ? readFileSync(registroDe(dir), 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l).idempotencyKey)
    : []
const lote = (proyecto: string, ...acciones: object[]) => pedir('POST', `${CAMINO}/acciones`, { proyecto, acciones })
const poner = (idempotencyKey: string) => ({ tipo: 'addText', texto: 'Hola', desde: 0, hasta: 1, idempotencyKey })
/** De cada acción: `ya` (de una vez anterior), `falta` o `hecha`. */
const comoQuedo = (r: Respuesta) => resultadosDe(r).map((x) => (x.pendiente ? 'falta' : x.idempotente ? 'ya' : 'hecha'))
/** Quita un archivo o una carpeta como lo permite Windows. */
const quitar = (ruta: string) => rm(ruta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
async function acabaElExport(proyecto: string) {
  const estado = async () =>
    ((await pedir('GET', `${CAMINO}/estado${en(proyecto)}`)).datos as { estado: string }).estado
  for (let i = 0; i < 1200 && (await estado()) === 'corriendo'; i++) await new Promise((ok) => setTimeout(ok, 25))
}

test('un render negado no queda apuntado: el mismo lote otra vez solo lanza el render', { skip: !hay }, async () => {
  escribir(app, 'skills/video-base/scripts/unir.py', UNIR)
  const render = { tipo: 'render', idempotencyKey: 'r1' }
  trabaja = true
  // La llave repetida de algo que falta tampoco se da por hecha.
  const negado = await lote(CLIPS, poner('t1'), render, render)
  assert.equal(negado.status, 409)
  assert.deepEqual(Object.keys(negado.datos as object), ['error', 'resultados'])
  assert.match((negado.datos as { error: string }).error, /agente/)
  assert.deepEqual(comoQuedo(negado), ['hecha', 'falta', 'falta'])
  assert.deepEqual([textosDe(CLIPS), llavesDe(CLIPS)], [1, ['t1']])

  trabaja = false
  escribir(CLIPS, 'espera', '')
  try {
    const bien = await lote(CLIPS, poner('t1'), render)
    assert.equal(bien.status, 200, JSON.stringify(bien.datos))
    assert.deepEqual((bien.datos as { render: object }).render, { ok: true })
    assert.deepEqual(comoQuedo(bien), ['ya', 'hecha'])
    // Mientras ese export corre, otro render se niega; el que ya se lanzó no se repite.
    const otro = await lote(CLIPS, { ...render, idempotencyKey: 'r2' })
    assert.deepEqual([otro.status, comoQuedo(otro)], [409, ['falta']])
    const repetido = await lote(CLIPS, render)
    assert.deepEqual([repetido.status, comoQuedo(repetido)], [200, ['ya']])
    assert.equal('render' in (repetido.datos as object), false)
  } finally {
    await quitar(join(CLIPS, 'espera'))
    await acabaElExport(CLIPS)
  }
  const luego = await lote(CLIPS, { ...render, idempotencyKey: 'r2' })
  await acabaElExport(CLIPS)
  assert.deepEqual([luego.status, comoQuedo(luego)], [200, ['hecha']])
  assert.deepEqual([textosDe(CLIPS), llavesDe(CLIPS)], [1, ['t1', 'r1', 'r2']])
})

test('una portada negada no queda apuntada: el mismo lote otra vez solo la cambia', { skip: !hay }, async () => {
  const portada = { tipo: 'setCover', archivo: 'imagenes/foto.png', idempotencyKey: 'p1' }
  const acciones = [poner('t1'), portada]
  const negada = await lote(FOTO, ...acciones)
  assert.equal(negada.status, 400)
  assert.match((negada.datos as { error: string }).error, /No pude abrir esa imagen/)
  assert.deepEqual(comoQuedo(negada), ['hecha', 'falta'])
  assert.deepEqual([textosDe(FOTO), llavesDe(FOTO)], [1, ['t1']])

  const png = ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1']
  const hecho = spawnSync('ffmpeg', [...png, join(FOTO, 'imagenes', 'foto.png')])
  assert.equal(hecho.status, 0, String(hecho.stderr))
  const bien = await lote(FOTO, ...acciones)
  assert.equal(bien.status, 200, JSON.stringify(bien.datos))
  assert.deepEqual(comoQuedo(bien), ['ya', 'hecha'])
  const { portada: puesta } = (await pedir('GET', CAMINO + en(FOTO))).datos as { portada: { existe: boolean } }
  assert.equal(puesta.existe, true)
  assert.deepEqual(comoQuedo(await lote(FOTO, ...acciones)), ['ya', 'ya'])
  assert.deepEqual([textosDe(FOTO), llavesDe(FOTO)], [1, ['t1', 'p1']])
})

/** Un `voz_tts.py` de mentira: apunta qué línea le piden y falla en la que diga el archivo `falla` del proyecto. */
const VOZ_TTS = `import sys
from pathlib import Path
_, proyecto, _, indice = sys.argv[1:]
with open(Path(proyecto) / "pedidas.txt", "a") as f:
    f.write(indice)
falla = Path(proyecto) / "falla"
if falla.exists() and falla.read_text() == indice:
    sys.exit("la voz no salió")
`

test('una línea de voz que falla no queda apuntada: el mismo lote otra vez solo pide esa', { skip: !hay }, async () => {
  escribir(app, 'skills/video-base/scripts/voz_tts.py', VOZ_TTS)
  escribir(CLIPS, 'voces/personajes.json', { Ana: 'voz-a' })
  escribir(CLIPS, 'voces/esc-01.json', [
    { quien: 'Ana', texto: 'Hola.' },
    { quien: 'Ana', texto: 'Adiós.' }
  ])
  const pedidas = () => (existsSync(join(CLIPS, 'pedidas.txt')) ? readFileSync(join(CLIPS, 'pedidas.txt'), 'utf8') : '')
  const regen = (indice: number) => ({ tipo: 'regenVoiceLine', clip: 'esc-01', indice, idempotencyKey: `v${indice}` })
  const linea = { tipo: 'setVoiceLine', clip: 'esc-01', indice: 0, texto: 'Buenas.', idempotencyKey: 'l0' }
  const acciones = [regen(0), poner('t1'), linea, regen(1)]

  trabaja = true
  const negada = await lote(CLIPS, ...acciones)
  assert.deepEqual([negada.status, comoQuedo(negada)], [409, ['falta', 'hecha', 'hecha', 'falta']])
  assert.deepEqual([pedidas(), llavesDe(CLIPS)], ['', ['t1', 'l0']])

  trabaja = false
  escribir(CLIPS, 'falla', '1')
  const aMedias = await lote(CLIPS, ...acciones)
  assert.equal(aMedias.status, 500)
  assert.equal((aMedias.datos as { error: string }).error, 'la voz no salió')
  assert.deepEqual(comoQuedo(aMedias), ['hecha', 'ya', 'ya', 'falta'])
  assert.deepEqual([pedidas(), llavesDe(CLIPS)], ['01', ['t1', 'l0', 'v0']])

  await quitar(join(CLIPS, 'falla'))
  const bien = await lote(CLIPS, ...acciones)
  assert.deepEqual([bien.status, comoQuedo(bien)], [200, ['ya', 'ya', 'ya', 'hecha']])
  assert.deepEqual([pedidas(), llavesDe(CLIPS)], ['011', ['t1', 'l0', 'v0', 'v1']])
  assert.equal(textosDe(CLIPS), 1)
})

test('si el documento o las voces no se pueden escribir, solo queda apuntado lo que sí se guardó', async () => {
  // Una carpeta con el nombre del temporal de `guardar` no deja escribir, en los tres sistemas.
  const tapa = join(FOTO, 'recortes.json.tmp')
  mkdirSync(tapa)
  assert.equal((await lote(FOTO, poner('t1'))).status, 500)
  assert.deepEqual([textosDe(FOTO), llavesDe(FOTO), avisos], [0, [], []])
  await quitar(tapa)
  assert.deepEqual(comoQuedo(await lote(FOTO, poner('t1'))), ['hecha'])
  assert.equal(textosDe(FOTO), 1)

  escribir(CLIPS, 'voces/personajes.json', { Ana: 'voz-a' })
  escribir(CLIPS, 'voces/esc-01.json', [{ quien: 'Ana', texto: 'Hola.' }])
  const linea = { tipo: 'setVoiceLine', clip: 'esc-01', indice: 0, texto: 'Buenas.', idempotencyKey: 'l0' }
  const tapaVoz = join(CLIPS, 'voces', 'esc-01.json.tmp')
  mkdirSync(tapaVoz)
  avisos = []
  const aMedias = await lote(CLIPS, linea, poner('t1'))
  assert.deepEqual([aMedias.status, comoQuedo(aMedias)], [500, ['falta', 'hecha']])
  assert.deepEqual([textosDe(CLIPS), llavesDe(CLIPS), avisos.length], [1, ['t1'], 1])
  await quitar(tapaVoz)
  assert.deepEqual(comoQuedo(await lote(CLIPS, linea, poner('t1'))), ['hecha', 'ya'])
  assert.match(readFileSync(join(CLIPS, 'voces', 'esc-01.json'), 'utf8'), /Buenas/)
  assert.deepEqual([textosDe(CLIPS), llavesDe(CLIPS)], [1, ['t1', 'l0']])
})

test('si no se puede apuntar después de guardar, la respuesta dice lo guardado y lo avisa', async () => {
  mkdirSync(registroDe(FOTO), { recursive: true })
  const r = await lote(FOTO, poner('t1'))
  assert.equal(r.status, 200, JSON.stringify(r.datos))
  assert.deepEqual(comoQuedo(r), ['hecha'])
  assert.match((r.datos as { aviso: string }).aviso, /acciones\.jsonl/)
  assert.deepEqual([textosDe(FOTO), avisos.length], [1, 1])
  // También si algo se niega después.
  trabaja = true
  const negado = await lote(FOTO, poner('t2'), { tipo: 'render' })
  assert.deepEqual([negado.status, comoQuedo(negado)], [409, ['hecha', 'falta']])
  assert.match((negado.datos as { aviso: string }).aviso, /acciones\.jsonl/)
})

test('un registro de antes se lee igual, y una línea que quedó a medias no tapa las demás', async () => {
  const viejo = (k: string) =>
    JSON.stringify({ ts: 1, idempotencyKey: k, tipo: 'addText', cambiado: true, detalle: '' })
  escribir(FOTO, 'revision/acciones.jsonl', `${viejo('a1')}\r\n\n${viejo('a2')}\n{"ts":2,"idempot`)
  assert.deepEqual(comoQuedo(await lote(FOTO, poner('a1'), poner('a2'), poner('a3'))), ['ya', 'ya', 'hecha'])
  assert.deepEqual(comoQuedo(await lote(FOTO, poner('a3'))), ['ya'])
  assert.equal(textosDe(FOTO), 1)
})

test('el mismo lote dos veces a la vez se aplica una', { skip: !hay }, async () => {
  // Medir el audio lleva su rato: el segundo lote llega antes de que el primero se aplique.
  mkdirSync(join(FOTO, 'audio'))
  const wav = join(FOTO, 'audio', 'a.wav')
  const hecho = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', wav])
  assert.equal(hecho.status, 0, String(hecho.stderr))
  const medio = { tipo: 'addMedia', medio: 'audio', ruta: 'audio/a.wav', idempotencyKey: 'm1' }
  const dos = await Promise.all([1, 2].map(() => lote(FOTO, medio, poner('t1'))))
  assert.deepEqual(dos.map(comoQuedo).sort(), [
    ['hecha', 'hecha'],
    ['ya', 'ya']
  ])
  assert.deepEqual([textosDe(FOTO), llavesDe(FOTO)], [1, ['m1', 't1']])
})

test('un medio de la biblioteca que no está, exportar, cancelar y solo el audio', async () => {
  const medio = (datos: object) => pedir('POST', `${CAMINO}/medio`, { sesion: 's1', ...datos })
  const no = con(404, 'Ese medio ya no está en la biblioteca.', 'sinEseMedio')
  for (const datos of [
    {},
    { origen: 'otro', id: 'x' },
    { origen: 'musica', id: '../x.mp3' },
    { origen: 'sonido', id: 'x' }
  ])
    assert.deepEqual(await medio(datos), no, JSON.stringify(datos))
  assert.deepEqual(
    await medio({ origen: 'imagen', id: 'x' }),
    con(404, 'Esa imagen ya no está en «Mis imágenes».', 'sinEsaImagen')
  )
  assert.deepEqual(readdirSync(FOTO).sort(), ['imagenes', 'recortes.json'])

  const rearmar = (datos: object) => pedir('POST', `${CAMINO}/rearmar`, { sesion: 's1', ...datos })
  for (const datos of [{ soloAudio: 'mp3' }, { audioId: 'a1' }])
    assert.deepEqual(
      await rearmar(datos),
      con(400, 'Solo el audio sale en WAV o M4A: `soloAudio` es «wav» o «m4a».', 'formatoDeSoloAudio')
    )
  trabaja = true
  assert.equal((await rearmar({})).status, 409)
  assert.deepEqual(
    await pedir('POST', `${CAMINO}/cancelar`, { sesion: 's1' }),
    con(409, 'No se está exportando este video.', 'noSeExporta')
  )
})

test('la voz: sin líneas no se guarda, y regenerar dice por qué no', async () => {
  const voz = (ruta: string, datos: object = {}) => pedir('POST', `${CAMINO}/voz${ruta}`, { proyecto: CLIPS, ...datos })
  assert.deepEqual(await voz(''), con(404, 'Este video no tiene voz generada.', 'sinVoz'))
  assert.deepEqual(
    await voz('/regenerar', { clip: 'esc-01' }),
    con(404, 'La escena «esc-01» no tiene voz generada.', 'escenaSinVoz', 'esc-01')
  )
  escribir(CLIPS, 'voces/personajes.json', { Ana: 'voz-a' })
  escribir(CLIPS, 'voces/esc-01.json', [{ quien: 'Ana', texto: 'Hola.' }])
  assert.deepEqual(
    await voz('/regenerar', { clip: 'esc-01', indice: 3 }),
    con(400, '«esc-01» no tiene la línea 3.', 'sinEsaLinea', 'esc-01', '3')
  )
  const voces = (texto: string) => ({
    personajes: { Ana: 'voz-a' },
    escenas: { 'esc-01': [{ quien: 'Ana', texto }] }
  })
  // El cambio de otro se dice antes que lo que esté mal en lo que se manda.
  assert.equal((await voz('', { voces: 5, huella: 'vieja' })).status, 409)
  assert.equal((await voz('', { voces: 5 })).status, 400)
  assert.deepEqual(avisos, [])
  const r = await voz('', { voces: voces('Adiós.') })
  assert.equal(r.status, 200, JSON.stringify(r.datos))
  const { huella } = r.datos as { huella: string }
  assert.deepEqual(avisos, [{ type: 'recortes', proyecto: CLIPS, evento: 'timeline', huella }])
  assert.match(readFileSync(join(CLIPS, 'voces', 'esc-01.json'), 'utf8'), /Adiós/)
  // Guardar lo mismo no escribe ni avisa.
  assert.equal((await voz('', { voces: voces('Adiós.') })).status, 200)
  assert.equal(avisos.length, 1)
  // El agente la cambia con su acción, que también avisa y no crea `recortes.json`.
  const accion = { tipo: 'setVoiceLine', clip: 'esc-01', indice: 0, texto: 'Otra vez.' }
  const a = await pedir('POST', `${CAMINO}/acciones`, { proyecto: CLIPS, accion })
  assert.equal(a.status, 200, JSON.stringify(a.datos))
  assert.match(readFileSync(join(CLIPS, 'voces', 'esc-01.json'), 'utf8'), /Otra vez/)
  assert.equal(avisos.length, 2)
  assert.equal(existsSync(join(CLIPS, 'recortes.json')), false)
})

/* ---------- «Auto» ---------- */

/** Un `subtitular.py` que apunta lo que recibe, pone lo «oído» en su sitio y contesta lo que diga `guion.json`. */
const SUBTITULAR = `import json, shutil, sys
from pathlib import Path
args = sys.argv[1:]
en = Path(args[args.index("--en") + 1])
fuentes = json.loads(Path(args[args.index("--fuentes") + 1]).read_text(encoding="utf-8"))
(en / "recibido.json").write_text(json.dumps(fuentes), encoding="utf-8")
guion = json.loads((en / "guion.json").read_text(encoding="utf-8"))
if (en / "oido.json").exists():
    shutil.copy(en / "oido.json", en / "revision" / "transcripcion-clips.json")
print(guion.get("error", ""), end="", file=sys.stderr)
print(guion.get("dice", ""))
sys.exit(guion.get("codigo", 0))
`

test('«Auto»: con un agente dentro, sin video, y lo que contesta el transcriptor', { skip: !hay }, async () => {
  const auto = (proyecto: string) => pedir('POST', `${CAMINO}/subtitulos`, { proyecto })
  trabaja = true
  assert.deepEqual(await auto(CLIPS), con(409, 'El hilo está editando el video ahora mismo.', 'hiloEditando'))
  trabaja = false
  assert.deepEqual(await auto(FOTO), con(404, 'No encontré video o clips para transcribir.', 'nadaQueTranscribir'))
  escribir(app, 'skills/video-base/scripts/subtitular.py', SUBTITULAR)
  // Lo que no dura nada no está en la línea: un clip de verdad, de un segundo.
  const escena = join(CLIPS, 'clips', 'esc-01.mp4')
  const hecho = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=10:d=1', escena])
  assert.equal(hecho.status, 0, String(hecho.stderr))
  const casos: [guion: object, contesta: Respuesta][] = [
    [{ codigo: 3, error: 'a\nb\nc\nse cayó' }, con(500, 'b c se cayó')],
    [{ codigo: 3, dice: 'por aquí' }, con(500, 'por aquí')],
    [{ codigo: 3 }, con(500, 'Error al transcribir (código 3)', 'transcribirFallo', 3)],
    [{ dice: '{"idioma": "es"}' }, con(422, 'No se detectó voz audible para subtitular.', 'nadieHabla')]
  ]
  for (const [guion, contesta] of casos) {
    escribir(CLIPS, 'guion.json', guion)
    assert.deepEqual(await auto(CLIPS), contesta, JSON.stringify(guion))
  }
  escribir(CLIPS, 'guion.json', { dice: 'esto no es JSON' })
  const roto = await auto(CLIPS)
  assert.equal(roto.status, 500)
  assert.match((roto.datos as { error: string }).error, /^Respuesta inválida al transcribir: /)

  assert.deepEqual(JSON.parse(readFileSync(join(CLIPS, 'recibido.json'), 'utf8')), [{ id: 'esc-01', ruta: escena }])

  // Lo que oyó entra en su segundo; después ya no se vuelve a transcribir, y no hay idioma que decir.
  const huella = createHash('sha256').update(readFileSync(escena)).digest('hex')
  escribir(CLIPS, 'oido.json', { 'esc-01': { huella, segmentos: [{ start: 0.2, end: 0.8, text: 'Hola' }] } })
  escribir(CLIPS, 'guion.json', { dice: 'Cargando\n{"idioma": "es"}' })
  const bien = await auto(CLIPS)
  const datos = bien.datos as { subtitulos: { texto: string; inicio: number; fin: number }[] }
  assert.deepEqual(Object.keys(datos), ['ok', 'idioma', 'subtitulos'])
  assert.deepEqual(
    datos.subtitulos.map((s) => [s.texto, s.inicio, s.fin]),
    [['Hola', 0.2, 0.8]]
  )
  escribir(CLIPS, 'guion.json', { codigo: 9 })
  assert.deepEqual(await auto(CLIPS), { status: 200, datos: { ok: true, subtitulos: datos.subtitulos } })
})

/** Un `unir.py` que espera hasta que se borra el archivo `espera` del proyecto. */
const UNIR = `import sys, time
from pathlib import Path
en = Path(sys.argv[sys.argv.index("--en") + 1])
while (en / "espera").exists():
    time.sleep(0.02)
`

test('mientras se exporta, «Usar en video» lo dice de ese video y de los demás no', { skip: !hay }, async () => {
  escribir(app, 'skills/video-base/scripts/unir.py', UNIR)
  escribir(CLIPS, 'espera', '')
  hilos = ['foto', 'clips'].map((carpeta, i) => ({ ...hiloDeFoto, id: i ? 's3' : 's1', carpeta, updatedAt: 1 }))
  const exportando = async () => {
    const { videos } = (await pedir('GET', `${CAMINO}/enviadas/videos`)).datos as {
      videos: { sesion: string; exportando: boolean }[]
    }
    return Object.fromEntries(videos.map((v) => [v.sesion, v.exportando]))
  }
  const rearmar = await pedir('POST', `${CAMINO}/rearmar`, { sesion: 's3' })
  assert.equal(rearmar.status, 200, JSON.stringify(rearmar.datos))
  try {
    assert.deepEqual(await exportando(), { s1: false, s3: true })
  } finally {
    await rm(join(CLIPS, 'espera'), { force: true, maxRetries: 10, retryDelay: 200 })
    const estado = async () => ((await pedir('GET', `${CAMINO}/estado?sesion=s3`)).datos as { estado: string }).estado
    for (let i = 0; i < 1200 && (await estado()) === 'corriendo'; i++) await new Promise((ok) => setTimeout(ok, 25))
  }
  assert.deepEqual(await exportando(), { s1: false, s3: false })
})

/* ---------- El hilo de un video ---------- */

test('«Abrir su hilo»: el que ya tiene, el que lo hizo o uno nuevo; lo de fuera se niega', async () => {
  const abrir = (ruta: string, cardId = 'estilo') => pedir('POST', `${CAMINO}/hilo`, { ruta, cardId })
  const no = con(404, 'Ese video no tiene clips para recortar.', 'videoSinClips')
  const mp4 = join(CLIPS, 'out', 'clips.mp4')
  assert.deepEqual(await abrir(join(FUERA, 'out', 'a.mp4')), no)
  assert.deepEqual(await abrir(mp4, 'herramienta'), no)
  assert.deepEqual(await abrir(mp4, 'no-hay'), no)
  const lejos = con(400, 'Ese proyecto no está en la carpeta de su estilo.', 'fueraDeSuEstilo')
  assert.deepEqual(await abrir(join(FOTO, 'otro', 'out', 'c.mp4')), lejos)
  assert.deepEqual(await abrir(join(trabajo, 'suelto.mp4')), no)
  assert.equal(hilos.length, 2)

  assert.deepEqual(await abrir(join(FOTO, 'out', 'foto.mp4')), { status: 200, datos: { id: 's1' } })
  assert.deepEqual(buscado, [], 'si ya tiene hilo no se busca otro')

  // El chat que lo hizo pasa a su card. La carpeta de `out/redes` es la del video.
  donante = 'viejo'
  assert.deepEqual(await abrir(join(CLIPS, 'out', 'redes', 'clips.mp4')), { status: 200, datos: { id: 'viejo' } })
  assert.deepEqual(adoptado, [['viejo', { cardId: 'estilo', cwd: trabajo, carpeta: 'clips', title: 'clips' }]])
  const aguja = CLIPS.replaceAll('/', '\\')
  assert.deepEqual(buscado, [[aguja, aguja.replaceAll('\\', '\\\\'), CLIPS]])

  // Sin él, por el nombre de la carpeta; y si tampoco, uno nuevo.
  donante = undefined
  buscado = []
  assert.deepEqual(await abrir(mp4), { status: 200, datos: { id: 'n2' } })
  assert.deepEqual(buscado[1], ['clips'])
  assert.deepEqual(hilos[2], {
    cardId: 'estilo',
    title: 'clips',
    model: 'modelo',
    cwd: trabajo,
    carpeta: 'clips',
    id: 'n2'
  })
})

test('un proyecto nuevo: solo de una card de video', async () => {
  const nuevo = (datos: object) => pedir('POST', `${CAMINO}/nuevo`, datos)
  const no = con(404, 'Esa card no hace videos.', 'cardSinVideos')
  for (const datos of [{}, { cardId: 'no-hay' }, { cardId: 'herramienta' }]) assert.deepEqual(await nuevo(datos), no)
  assert.deepEqual(await nuevo({ cardId: 'estilo', nombre: ' Pan ', formato: 'raro' }), {
    status: 200,
    datos: { id: 'n2', proyecto: join(trabajo, 'pan') }
  })
  assert.deepEqual(hilos[2], {
    cardId: 'estilo',
    title: 'Pan',
    model: 'modelo',
    cwd: trabajo,
    carpeta: 'pan',
    id: 'n2'
  })
  assert.equal(
    readFileSync(join(trabajo, 'pan', 'recortes.json'), 'utf8'),
    JSON.stringify({ version: 2, clips: {}, fuentes: [], subtitulos: [], formato: 'vertical' }, null, 1)
  )
})

/** `POST /nuevo` en otro hilo, como en la app que se vende (`VENTA`, que se decide al cargar). */
const EN_VENTA = `const { parentPort, workerData } = require('node:worker_threads')
const { Readable } = require('node:stream')
globalThis.__VENTA__ = true
import(workerData.modulo).then(async ({ recortes }) => {
  const card = { id: 'privada', cwd: workerData.cwd, produce: 'video', soloCreador: true }
  const { api } = recortes(workerData.cwd, () => [card], {}, () => false, () => '')
  const req = Object.assign(Readable.from([Buffer.from('{"cardId":"privada"}')]), { method: 'POST', headers: {} })
  let status
  const res = { writeHead: (s) => { status = s }, end: (t) => parentPort.postMessage({ status, datos: JSON.parse(t) }) }
  await api(req, res, new URL('http://local/api/recortes/nuevo'))
})`

test('en la app que se vende, un proyecto nuevo de una card del creador se niega', async () => {
  const modulo = new URL('./recortes.ts', import.meta.url).href
  const env = { ...process.env, APPDATA: raiz, PUBLICAR: '' }
  const cwd = join(raiz, 'privada')
  const hilo = new Worker(EN_VENTA, { eval: true, env, workerData: { modulo, cwd } })
  try {
    const r = await new Promise((ok, mal) => hilo.once('message', ok).once('error', mal))
    assert.deepEqual(r, con(403, 'Esa card es solo del creador de Hermit.', 'cardDelCreador'))
    assert.equal(existsSync(cwd), false)
  } finally {
    await hilo.terminate()
  }
})
