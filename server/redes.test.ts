/**
 * Cuándo guardan y avisan las redes (`server/redes/index.ts`): solo si algo cambió. La interfaz contesta a cada aviso
 * volviendo a pedir las redes, así que un aviso sin un cambio la deja pidiendo sin fin. Y al revés: lo que cambia de verdad
 * (una hora que pasó, algo que salió o falló, un reintento, una sesión) se guarda y se avisa siempre.
 *
 * Nada sale a la red: la nube y YouTube son `fetch` simulado, los datos viven en una carpeta temporal y las vueltas de cada
 * tres minutos se dan a mano.
 */
import assert from 'node:assert/strict'
import proceso, { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { after, afterEach, before, mock, type TestContext, test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { fechaRitmo, RITMO_YOUTUBE } from '../shared/ritmo.ts'
import type { Card, Publicacion, ServerPush, SessionMeta, VideoHecho } from '../shared/types.ts'
import { huella } from './disco.ts'
import type { Sessions } from './sessions.ts'

type Aviso = Extract<ServerPush, { type: 'redes' }>

// La dirección de la nube, sin tocar las llaves de verdad: en Mac y Linux van bajo APPDATA, y en Windows las guardaría un
// PowerShell que aquí no se lanza.
const llaves = mkdtempSync(join(tmpdir(), 'hermit-redes-llaves-'))
const appdata = process.env.APPDATA
let redes: typeof import('./redes/index.ts').redes
before(async () => {
  process.env.APPDATA = llaves
  const lanzar = mock.method(proceso, 'execFileSync', () => '')
  syncBuiltinESMExports()
  const { escribir } = await import('./opciones.ts')
  escribir('HERMIT_NUBE', 'https://nube.prueba')
  redes = (await import('./redes/index.ts')).redes
  lanzar.mock.restore()
  syncBuiltinESMExports()
})
after(() => {
  if (appdata === undefined) delete process.env.APPDATA
  else process.env.APPDATA = appdata
  delete process.env.HERMIT_NUBE
  rmSync(llaves, { recursive: true, force: true })
})

afterEach(() => ponerIdioma('es-419'))

/** Lo que contestan la nube y YouTube; cada prueba cambia lo suyo. */
function mundo() {
  return {
    /** `null`: la nube no contesta. */
    instagram: { cuenta: '@prueba' as string | null, firma: 1 } as { cuenta: string | null; firma: number } | null,
    paginas: [{ id: 'p1', nombre: 'Página uno' }],
    posts: [] as Record<string, unknown>[],
    /** Las publicaciones de Instagram en la nube, por `ref`. */
    enNube: [] as Record<string, unknown>[],
    /** El error con que la nube rechaza un video, si lo hace. */
    rechaza: '',
    /** El canal de YouTube, y si autorizó programar. */
    canal: null as string | null,
    permiso: true
  }
}
type Mundo = ReturnType<typeof mundo>

function contestar(m: Mundo, url: string, init?: RequestInit) {
  const ruta = url.replace('https://nube.prueba', '')
  if (ruta === '/cuenta') {
    if (!m.instagram) return Response.json({ error: 'caída' }, { status: 500 })
    // Como la red: la misma foto llega con otra firma en cada consulta.
    const foto = `https://cdn.prueba/foto.jpg?firma=${m.instagram.firma++}`
    return Response.json({ cuenta: m.instagram.cuenta, ...(m.instagram.cuenta ? { foto } : {}) })
  }
  if (ruta === '/fb/cuenta') return Response.json({ cuenta: 'Persona', paginas: m.paginas })
  if (ruta === '/fb/posts') return Response.json(m.posts)
  if (ruta === '/publicaciones') return Response.json(m.enNube)
  if (init?.method === 'PUT' && ruta.startsWith('/publicaciones/'))
    return m.rechaza ? Response.json({ error: m.rechaza }, { status: 500 }) : Response.json({})
  if (init?.method === 'HEAD') return new Response(null)
  return Response.json({})
}

interface Opciones {
  m?: Mundo
  datos?: Record<string, unknown>
  app?: string
  cards?: Card[]
  hilos?: SessionMeta[]
}

/** Las redes recién arrancadas sobre una carpeta temporal, con lo que avisan y las veces que se escribió redes.json. */
async function arrancar(t: TestContext, { m = mundo(), datos, app, cards = [], hilos = [] }: Opciones = {}) {
  const dir = app ?? mkdtempSync(join(tmpdir(), 'hermit-redes-'))
  if (!app) t.after(() => rmSync(dir, { recursive: true, force: true }))
  const archivo = join(dir, 'data', 'redes', 'redes.json')
  mkdirSync(join(dir, 'data', 'redes'), { recursive: true })
  // Instagram ya se miró alguna vez: sin eso no se pregunta por su cuenta.
  if (!app || datos)
    writeFileSync(archivo, JSON.stringify({ ...datos, cuentas: { instagram: '@prueba', ...(datos?.cuentas ?? {}) } }))
  t.mock.method(globalThis, 'fetch', async (url: string | URL, init?: RequestInit) => contestar(m, String(url), init))
  const vueltas: (() => void)[] = []
  const intervalo = t.mock.method(globalThis, 'setInterval', (fn: () => void) => vueltas.push(fn))
  const avisos: Aviso[] = []
  const { api, marcas } = redes(
    dir,
    { list: () => hilos } as unknown as Sessions,
    () => cards,
    (msg) => msg.type === 'redes' && avisos.push(msg),
    undefined,
    undefined,
    {
      canal: () => 'UC',
      token: async () => 'token',
      cuenta: async () => (m.canal ? { id: 'UC', nombre: m.canal } : null),
      programar: () => m.permiso
    }
  )
  intervalo.mock.restore()

  const pedir = async (ruta: string, cuerpo?: unknown) => {
    const req = Object.assign(Readable.from(cuerpo === undefined ? [] : [Buffer.from(JSON.stringify(cuerpo))]), {
      method: cuerpo === undefined ? 'GET' : 'POST',
      url: ruta,
      headers: {}
    })
    const r = { status: 0, texto: '' }
    const res = {
      writeHead: (status: number) => {
        r.status = status
        return res
      },
      end: (texto: string) => {
        r.texto = texto
        return res
      }
    }
    const atendida = await api(
      req as unknown as IncomingMessage,
      res as unknown as ServerResponse,
      new URL(ruta, 'http://127.0.0.1')
    )
    assert.ok(atendida, `nadie atendió ${ruta}`)
    return { status: r.status, datos: JSON.parse(r.texto) }
  }
  /** Lo que tenga pendiente la cola (todo simulado, sin esperas de verdad). */
  const reposo = async () => {
    for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r))
  }
  const MARCA = new Date(2001, 1, 1)
  /** Hace algo y dice cuántos avisos salieron y si redes.json se escribió. */
  const tras = async (hacer: () => unknown) => {
    await reposo()
    if (existsSync(archivo)) utimesSync(archivo, MARCA, MARCA)
    const antes = avisos.length
    await hacer()
    await reposo()
    const escrito = existsSync(archivo) && statSync(archivo).mtimeMs !== MARCA.getTime()
    return { avisos: avisos.length - antes, escrito }
  }
  const leer = () => JSON.parse(readFileSync(archivo, 'utf8'))
  const vuelta = () => {
    for (const fn of vueltas) fn()
  }
  return { dir, m, archivo, avisos, pedir, marcas, reposo, tras, leer, vuelta }
}

/**
 * Espera a que no quede nada abierto ni un programa en marcha: Instagram y Facebook pasan el video por ffmpeg, y tras
 * programar se mira su carpeta. `reposo` no los espera, y Windows no deja borrar una carpeta con un archivo en uso.
 */
async function enCalma() {
  const limite = Date.now() + 30_000
  for (let quietas = 0; quietas < 30; ) {
    const enUso = process.getActiveResourcesInfo().filter((r) => /^(FS|CloseReq|Process)/.test(r))
    assert.ok(Date.now() < limite, `sigue en marcha: ${enUso.join(', ')}`)
    quietas = enUso.length ? 0 : quietas + 1
    await (enUso.length ? new Promise((ok) => setTimeout(ok, 5)) : new Promise((ok) => setImmediate(ok)))
  }
}

const dentroDe = (ms: number) => fechaRitmo(new Date(Date.now() + ms))
const DIA = 86_400_000

/** Una publicación de Instagram, como la guarda la cola. */
const publicacion = (cambios: Partial<Publicacion> = {}): Publicacion =>
  ({
    red: 'instagram',
    cardId: 'estilo',
    ruta: '/no/esta.mp4',
    huella: 'h1',
    texto: 'Texto',
    tags: [],
    cuando: dentroDe(2 * DIA),
    estado: 'programado',
    ref: 'r1',
    t: 1,
    ...cambios
  }) as Publicacion

const NADA = { avisos: 0, escrito: false }
const UNA_VEZ = { avisos: 1, escrito: true }

test('un GET sin cambios ni escribe ni avisa; con un cambio hace las dos cosas, una vez', async (t) => {
  const r = await arrancar(t)
  // El primero ve por primera vez las cuentas y las páginas.
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), UNA_VEZ)
  // La foto de Instagram llega con otra firma en cada consulta: es la misma, pero se contesta la que aún vale.
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), NADA)
  const { datos } = await r.pedir('/api/redes')
  assert.match(datos.find((x: { id: string }) => x.id === 'instagram').foto, /firma=3$/)

  r.m.paginas.push({ id: 'p2', nombre: 'Página dos' })
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), UNA_VEZ)
  assert.equal(r.leer().facebook.paginas.length, 2)
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), NADA)
})

test('tras reiniciar el servidor, lo que ya estaba guardado no se escribe ni se avisa otra vez', async (t) => {
  const antes = await arrancar(t, { datos: { publicaciones: [publicacion()] } })
  await antes.pedir('/api/redes')
  const guardado = antes.leer()
  const r = await arrancar(t, { app: antes.dir, m: antes.m })
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), NADA)
  assert.deepEqual(r.leer(), guardado)
})

test('una subida cortada por el reinicio se guarda como fallo y se avisa', async (t) => {
  const r = await arrancar(t, { datos: { publicaciones: [publicacion({ estado: 'subiendo' })] } })
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), UNA_VEZ)
  assert.equal(r.leer().publicaciones[0].estado, 'error')
  assert.equal(r.avisos.at(-1)?.aviso.sinVideo.length, 1)
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), NADA)
})

test('dos ventanas que vuelven a pedir con cada aviso se quedan quietas, también si el servidor acaba de arrancar', async (t) => {
  const r = await arrancar(t, { datos: { publicaciones: [publicacion({ estado: 'subiendo' })] } })
  r.m.posts = [{ ref: 'a', tipo: 'texto', texto: 'Hola', cuando: Date.now() + DIA, pagina: 'p1', estado: 'espera' }]
  let vistos = -1
  let vueltas = 0
  while (vistos !== r.avisos.length) {
    assert.ok(++vueltas < 6, 'las ventanas no paran de pedir')
    vistos = r.avisos.length
    // Lo que «Mis publicaciones» pide con cada aviso, en las dos ventanas a la vez.
    const rutas = ['/api/redes', '/api/redes/facebook/posts', '/api/redes/facebook/borradores']
    await Promise.all([...rutas, ...rutas].map((ruta) => r.pedir(ruta)))
    await r.reposo()
  }
})

test('una hora de la cola que ya pasó toma otro hueco, y se guarda y se avisa', async (t) => {
  const pub = publicacion({ red: 'youtube', ref: undefined, estado: 'cola', cuando: dentroDe(-DIA) })
  const datos = {
    // Un hueco al día, a la hora que fue hace una: el siguiente cae fuera del horizonte de YouTube y espera en la cola.
    ritmos: { youtube: { ...RITMO_YOUTUBE, desde: dentroDe(-3_600_000).slice(11) } },
    cuentas: { youtube: 'Canal' },
    publicaciones: [pub]
  }
  const m = mundo()
  m.canal = 'Canal'
  const r = await arrancar(t, { datos, m })
  await r.pedir('/api/redes')
  const nueva = r.leer().publicaciones[0].cuando
  assert.ok(nueva > dentroDe(0), `la hora no se movió: ${nueva}`)
  assert.equal(r.leer().publicaciones[0].estado, 'cola')

  // Pasa el tiempo sin nadie mirando: la vuelta de cada tres minutos la mueve, la guarda y lo avisa.
  await r.reposo()
  const ahora = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now: ahora + 3 * DIA })
  assert.deepEqual(await r.tras(r.vuelta), UNA_VEZ)
  assert.ok(r.leer().publicaciones[0].cuando > nueva)
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), NADA)
})

test('lo que sale o falla en la red se guarda y se avisa', async (t) => {
  const datos = { publicaciones: [publicacion(), publicacion({ ref: 'r2', huella: 'h2' })] }
  const r = await arrancar(t, { datos })
  await r.pedir('/api/redes')
  r.m.enNube = [
    { ref: 'r1', estado: 'publicado' },
    { ref: 'r2', estado: 'error', error: 'No lo aceptó' }
  ]
  assert.deepEqual(await r.tras(r.vuelta), UNA_VEZ)
  const [uno, dos] = r.leer().publicaciones
  assert.deepEqual([uno.estado, dos.estado, dos.error], ['publicado', 'error', 'No lo aceptó'])
  assert.equal(r.avisos.at(-1)?.aviso.sinVideo[0].ref, 'r2')
})

test('un post de Facebook que sale en la nube, o que se quita, se avisa sin escribir redes.json', async (t) => {
  const r = await arrancar(t)
  const post = { ref: 'a', tipo: 'texto', texto: 'Hola', cuando: Date.now() + DIA, pagina: 'p1', estado: 'espera' }
  r.m.posts = [post]
  await r.pedir('/api/redes')
  await r.pedir('/api/redes/facebook/posts')
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes/facebook/posts')), NADA)
  r.m.posts = [{ ...post, estado: 'publicado' }]
  assert.deepEqual(await r.tras(r.vuelta), { avisos: 1, escrito: false })
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes/facebook/posts/a', {})), { avisos: 1, escrito: false })
  // La nube ya no lo tiene: se lee otra vez antes de mandar el siguiente.
  r.m.posts = []
  // Uno nuevo, como los manda la skill: lo ve la ventana que esté abierta.
  const nuevo = { tipo: 'texto', texto: 'Otro', cuando: new Date(Date.now() + DIA).toISOString(), pagina: 'p1' }
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes/facebook/posts', nuevo)), { avisos: 1, escrito: false })
})

test('reintentar: cada paso de la cola se guarda y se avisa, hasta quedar programado o volver a fallar', async (t) => {
  const r = await arrancar(t, { datos: { publicaciones: [publicacion({ estado: 'error', error: 'Antes' })] } })
  await r.pedir('/api/redes')
  const pedido = { ruta: '', red: 'instagram', ref: 'r1' }

  r.m.rechaza = 'La nube no pudo'
  const mal = await r.tras(() => r.pedir('/api/redes/reintentar', pedido))
  // En cola, subiendo, falló, y el de la tanda que acabó.
  assert.deepEqual(mal, { avisos: 4, escrito: true })
  assert.deepEqual([r.leer().publicaciones[0].estado, r.leer().publicaciones[0].error], ['error', 'La nube no pudo'])
  assert.equal(r.avisos.at(-1)?.acabo?.fallaron, 1)

  r.m.rechaza = ''
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes/reintentar', pedido)), { avisos: 4, escrito: true })
  assert.equal(r.leer().publicaciones[0].estado, 'programado')
  assert.equal(r.avisos.at(-1)?.acabo?.bien, 1)
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), NADA)
})

test('un borrador se guarda y se avisa una vez al crearlo, quitarlo y restaurarlo; repetirlo igual, no', async (t) => {
  const r = await arrancar(t)
  await r.pedir('/api/redes')
  const b = { hilo: 'h1', titulo: 'Uno', texto: 'Hola' }
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes/facebook/borradores', b)), UNA_VEZ)
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes/facebook/borradores', b)), NADA)
  const { id } = r.leer().facebook.borradores[0]
  assert.deepEqual(await r.tras(() => r.pedir(`/api/redes/facebook/borradores/${id}`, {})), UNA_VEZ)
  const restaurar = () => r.pedir(`/api/redes/facebook/papelera/${id}`, { accion: 'restaurar' })
  assert.deepEqual(await r.tras(restaurar), UNA_VEZ)
  // Con el enlace cambiado solo en lo que va tras el «?», es otro borrador.
  for (const link of ['https://a.prueba/?x=1', 'https://a.prueba/?x=2'])
    assert.deepEqual(await r.tras(() => r.pedir('/api/redes/facebook/borradores', { ...b, link })), UNA_VEZ)
})

test('si la red rechaza la sesión aunque la cuenta se vea conectada, la cola no lo intenta con cada GET', async (t) => {
  const m = mundo()
  m.canal = 'Canal'
  const r = await arrancar(t, { m })
  m.permiso = false
  const video = join(r.dir, 'video.mp4')
  writeFileSync(video, 'video')
  const pub = publicacion({
    red: 'youtube',
    ref: undefined,
    ruta: video,
    huella: huella(video),
    estado: 'cola',
    cuando: dentroDe(3_600_000)
  })
  const s = await arrancar(t, { app: r.dir, m, datos: { cuentas: { youtube: 'Canal' }, publicaciones: [pub] } })
  await s.pedir('/api/redes')
  await s.reposo()
  assert.equal(s.avisos.at(-1)?.aviso.sinSesion[0]?.red, 'youtube')
  assert.equal(s.leer().publicaciones[0].estado, 'cola')
  assert.deepEqual(await s.tras(() => s.pedir('/api/redes')), NADA)
  // Pasado un minuto se intenta otra vez: así sigue sola cuando el permiso vuelve.
  const ahora = Date.now()
  t.mock.method(Date, 'now', () => ahora + 61_000)
  assert.equal((await s.tras(() => s.pedir('/api/redes'))).escrito, true)
})

test('un video fallido que se borra del disco cambia lo que pide atención, y se avisa', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-redes-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const video = join(dir, 'video.mp4')
  writeFileSync(video, 'video')
  const pub = publicacion({ ruta: video, huella: huella(video), estado: 'error', error: 'Falló' })
  const r = await arrancar(t, { app: dir, datos: { publicaciones: [pub] } })
  await r.pedir('/api/redes')
  assert.equal(r.avisos.at(-1)?.aviso.fallos.length, 1)
  renameSync(video, `${video}.fuera`)
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), { avisos: 1, escrito: false })
  assert.equal(r.avisos.at(-1)?.aviso.sinVideo.length, 1)
  assert.deepEqual(await r.tras(() => r.pedir('/api/redes')), NADA)
})

/** Un estilo con un video terminado ayer y, en su carpeta, lo que se rehace solo (`partes`). */
function estiloConVideo(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-redes-'))
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  const cwd = join(dir, 'videos')
  const out = join(cwd, 'uno', 'out')
  const partes = join(out, 'partes')
  mkdirSync(partes, { recursive: true })
  writeFileSync(join(partes, 'a.mp4'), 'tramo')
  // Cada uno, terminado un segundo después que el anterior: la huella se recuerda por tamaño y fecha.
  let viejo = Date.now() - DIA
  const hacer = (nombre: string, medida: string) => {
    const video = join(out, nombre)
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=s=${medida}:d=0.1:r=10`, '-y', video])
    viejo += 1000
    utimesSync(video, viejo / 1000, viejo / 1000)
    return video
  }
  const card = {
    id: 'estilo',
    title: 'Estilo',
    produce: 'video',
    cwd,
    etapas: [{ nombre: 'Video', listo: 'out/final*.mp4', muestra: 'out/final*.mp4' }]
  } as unknown as Card
  return { dir, cwd, partes, video: hacer('final.mp4', '90x160'), hacer, card }
}

test('cuando todo lo de una carpeta ya salió se borra lo que se rehace solo, y queda guardado', async (t) => {
  const { dir, partes, video, card } = estiloConVideo(t)
  const pub = publicacion({ ruta: video, huella: huella(video), estado: 'error', error: 'Falló' })
  const r = await arrancar(t, { app: dir, cards: [card], datos: { publicaciones: [pub] } })
  // Solo Instagram conectada: con Facebook también tendría que salir ahí.
  assert.ok(existsSync(partes), 'aún no ha salido')
  t.mock.method(console, 'log', () => {})
  await r.pedir('/api/redes/reintentar', { ruta: video, red: 'instagram' })
  for (let i = 0; i < 200 && existsSync(partes); i++) await new Promise((ok) => setTimeout(ok, 25))
  assert.ok(!existsSync(partes), 'no se liberó el espacio')
  assert.ok(existsSync(video))
  assert.equal(r.leer().publicaciones[0].estado, 'programado')
})

test('lo que falló en un estilo se avisa con su título en el idioma de la app', async (t) => {
  const { dir, video, card } = estiloConVideo(t)
  const pub = publicacion({ ruta: video, huella: huella(video), estado: 'error', error: 'Falló' })
  const suya = { ...card, en: { title: 'Style' } } as Card
  const r = await arrancar(t, { app: dir, cards: [suya], datos: { publicaciones: [pub] } })
  const fallos = async () => (await r.pedir('/api/redes/aviso')).datos.fallos
  assert.deepEqual(await fallos(), [{ cardId: 'estilo', titulo: 'Estilo', n: 1 }])
  ponerIdioma('en')
  assert.deepEqual(await fallos(), [{ cardId: 'estilo', titulo: 'Style', n: 1 }])
})

/** Guarda lo que las redes dejan para después de arrancar: la prueba dice cuándo pasa el minuto. */
function minuto(t: TestContext) {
  const esperan: { fn: () => void; suelto: boolean }[] = []
  const deVerdad = globalThis.setTimeout
  t.mock.method(globalThis, 'setTimeout', ((fn: () => void, ms?: number, ...args: unknown[]) => {
    if (ms !== 60_000) return deVerdad(fn, ms, ...args)
    const uno = { fn, suelto: false }
    esperan.push(uno)
    return { unref: () => (uno.suelto = true) }
  }) as unknown as typeof setTimeout)
  t.mock.method(console, 'log', () => {})
  return { esperan, pasa: () => esperan.at(-1)?.fn() }
}
const existe = async (ruta: string, ms = 1500) => {
  for (const hasta = Date.now() + ms; existsSync(ruta) && Date.now() < hasta; )
    await new Promise((ok) => setImmediate(ok))
  return existsSync(ruta)
}

test('lo que ya había salido se limpia pasado el arranque, no al abrir', async (t) => {
  const { dir, partes, video, card } = estiloConVideo(t)
  const { esperan, pasa } = minuto(t)
  const pub = publicacion({ ruta: video, huella: huella(video) })
  await arrancar(t, { app: dir, cards: [card], datos: { publicaciones: [pub] } })
  assert.ok(await existe(partes, 300), 'limpió al arrancar')
  assert.equal(esperan.length, 1)
  assert.ok(esperan[0].suelto, 'la espera no deja cerrar el servidor')
  pasa()
  assert.ok(!(await existe(partes)), 'no limpió pasado el arranque')
  assert.ok(existsSync(video))
})

test('si Hermit se cierra antes de limpiar, limpia la vez siguiente', async (t) => {
  const { dir, partes, video, card } = estiloConVideo(t)
  const { pasa } = minuto(t)
  const pub = publicacion({ ruta: video, huella: huella(video) })
  const antes = await arrancar(t, { app: dir, cards: [card], datos: { publicaciones: [pub] } })
  await arrancar(t, { app: dir, cards: [card], m: antes.m })
  assert.ok(existsSync(partes))
  pasa()
  assert.ok(!(await existe(partes)))
})

/** Lo que puede pasar entre el arranque y la limpieza, y que deja la carpeta como está. */
const ENTRETANTO: Record<string, (e: ReturnType<typeof estiloConVideo>, hilos: SessionMeta[]) => void> = {
  'el video se borró': ({ video }) => rmSync(video),
  'el video se volvió a exportar': ({ hacer }) => void hacer('final.mp4', '92x160'),
  'hay otro video sin publicar': ({ hacer }) => void hacer('final-2.mp4', '94x160'),
  'un agente trabaja en el estilo': ({ cwd }, hilos) =>
    void hilos.push({ id: 'h', cardId: 'estilo', cwd, running: true } as SessionMeta)
}
for (const [que, hacer] of Object.entries(ENTRETANTO))
  test(`la limpieza mira lo que hay cuando le toca: si ${que}, no borra nada`, async (t) => {
    const estilo = estiloConVideo(t)
    const { pasa } = minuto(t)
    const hilos: SessionMeta[] = []
    const pub = publicacion({ ruta: estilo.video, huella: huella(estilo.video) })
    await arrancar(t, { app: estilo.dir, cards: [estilo.card], hilos, datos: { publicaciones: [pub] } })
    hacer(estilo, hilos)
    pasa()
    assert.ok(await existe(estilo.partes, 500), 'borró lo que no tocaba')
  })

test('la forma sale de la cabecera, sin lanzar ffprobe: cada video, a las redes que lo aceptan', async (t) => {
  const { dir, video, hacer, card } = estiloConVideo(t)
  const cuadrado = hacer('final-c.mp4', '96x96')
  const horizontal = hacer('final-h.mp4', '160x90')
  const paginas = [{ id: 'p1', nombre: 'Página uno' }]
  const r = await arrancar(t, {
    app: dir,
    cards: [card],
    datos: { cuentas: { facebook: 'Persona' }, facebook: { paginas } }
  })
  const camino = process.env.PATH
  process.env.PATH = dir
  t.after(() => {
    process.env.PATH = camino
  })
  const m = await r.marcas([video, cuadrado, horizontal].map((ruta) => ({ ruta, t: 1 }) as VideoHecho))
  assert.deepEqual(m?.verticales, [video, cuadrado])
  assert.deepEqual(m?.cuadradas, [cuadrado])
})

test('un fallo guardado con su clave se lee en el idioma de ahora; uno de antes, sin ella, como se guardó', async (t) => {
  const { dir, video, hacer, card } = estiloConVideo(t)
  const otro = hacer('final-2.mp4', '90x162')
  const sinRepetir = 'Se cortó a la mitad: revisa en la red si quedó antes de reintentar.'
  const fallo = (cambios: Partial<Publicacion>) => publicacion({ estado: 'error', ...cambios })
  const r = await arrancar(t, {
    app: dir,
    cards: [card],
    datos: {
      publicaciones: [
        // Se corta al arrancar: el fallo se guarda ahora, con su clave.
        publicacion({ ruta: video, huella: huella(video), estado: 'subiendo', ref: 'r1' }),
        fallo({ ruta: otro, huella: huella(otro), ref: 'r2', error: sinRepetir }),
        fallo({ huella: 'h3', ref: 'r3', error: 'Instagram: no', clave: 'redes.instagramDijo', datos: ['no'] }),
        fallo({ huella: 'h4', ref: 'r4', error: 'De otra versión', clave: 'redes.laQueNoExiste' })
      ]
    }
  })
  const leidos = async () => {
    const m = await r.marcas([video, otro].map((ruta) => ({ ruta, t: 1 }) as VideoHecho))
    const { datos } = await r.pedir('/api/redes/aviso')
    return [
      ...[video, otro].map((ruta) => m?.publicaciones[ruta][0].error),
      ...datos.sinVideo.map((p: Publicacion) => p.error)
    ]
  }
  const enEspanol = [sinRepetir, sinRepetir, 'Instagram: no', 'De otra versión']
  assert.deepEqual(await leidos(), enEspanol)
  await r.pedir('/api/redes')
  assert.equal(r.leer().publicaciones[0].clave, 'redes.seCorto')
  ponerIdioma('en')
  assert.deepEqual(await leidos(), [
    'The upload was cut off halfway. Check the site to see whether it went through before you retry.',
    sinRepetir,
    'Instagram: no',
    'De otra versión'
  ])
  ponerIdioma('es-419')
  assert.deepEqual(await leidos(), enEspanol)
})

test('lo que falla en la nube se guarda con su clave, y al reintentarlo no queda nada del fallo', async (t) => {
  const r = await arrancar(t, { datos: { publicaciones: [publicacion()] } })
  const dicho = { clave: 'redes.instagramNoProceso', datos: ['ERROR'] }
  r.m.enNube = [{ ref: 'r1', estado: 'error', error: 'Instagram no pudo procesar el video: ERROR', ...dicho }]
  await r.tras(r.vuelta)
  const [p] = r.leer().publicaciones
  assert.deepEqual([p.clave, p.datos], [dicho.clave, dicho.datos])
  ponerIdioma('en')
  assert.equal(
    (await r.pedir('/api/redes/aviso')).datos.sinVideo[0].error,
    'Instagram couldn’t process the video: ERROR'
  )
  // La nube lo toma otra vez: ni el texto, ni la clave, ni los datos.
  r.m.enNube = []
  await r.pedir('/api/redes/reintentar', { ruta: '', red: 'instagram', ref: 'r1' })
  await r.reposo()
  const [otra] = r.leer().publicaciones
  assert.equal(otra.estado, 'programado')
  assert.deepEqual([otra.error, otra.clave, otra.datos], [undefined, undefined, undefined])
})

test('con redes.json dañado, el aviso y la respuesta van en el idioma de ahora', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-redes-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  mkdirSync(join(app, 'data', 'redes'), { recursive: true })
  writeFileSync(join(app, 'data', 'redes', 'redes.json'), '{')
  t.mock.method(console, 'error', () => {})
  const r = await arrancar(t, { app })
  assert.match((await r.pedir('/api/redes/aviso')).datos.roto, /^data\/redes\/redes\.json está dañado/)
  ponerIdioma('en')
  assert.match((await r.pedir('/api/redes/aviso')).datos.roto, /^data\/redes\/redes\.json is damaged/)
  const { status, datos } = await r.pedir('/api/redes')
  assert.equal(status, 500)
  assert.match(datos.error, /^data\/redes\/redes\.json is damaged/)
  assert.equal(datos.clave, 'redes.redesRoto')
})

/** Una nube de mentira con el código de `nube/src/index.ts` y un R2 en memoria; Instagram contesta lo que diga `instagram`. */
async function nubeDeVerdad(t: TestContext, instagram: (url: string) => Response) {
  Object.assign(crypto.subtle, {
    timingSafeEqual: (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b))
  })
  const ruta = '../nube/src/index.ts'
  const worker = (
    (await import(ruta)) as { default: Record<'fetch' | 'scheduled', (x: unknown, env: object) => Promise<Response>> }
  ).default
  const objetos = new Map<string, { valor: string; customMetadata?: object }>()
  const leer = (key: string) => {
    const o = objetos.get(key)
    return o ? { key, customMetadata: o.customMetadata, json: async () => JSON.parse(o.valor) } : null
  }
  const VIDEOS = {
    get: async (key: string) => leer(key),
    head: async (key: string) => leer(key),
    put: async (key: string, valor: string, extra: { customMetadata?: object } = {}) => {
      objetos.set(key, { valor, ...extra })
    },
    delete: async (keys: string | string[]) => {
      for (const key of [keys].flat()) objetos.delete(key)
    },
    list: async ({ prefix }: { prefix: string }) => ({
      objects: [...objetos.keys()].filter((k) => k.startsWith(prefix)).map(leer)
    })
  }
  const env = { VIDEOS, SECRETO: 's', ORIGEN: 'https://nube.prueba' }
  t.mock.method(globalThis, 'fetch', async (url: string | URL) => instagram(String(url)))
  const pedir = async (metodo: string, camino: string, cuerpo?: object, secreto = 's') => {
    const r = await worker.fetch(
      new Request(`https://nube.prueba${camino}`, {
        method: metodo,
        headers: { authorization: `Bearer ${secreto}` },
        body: cuerpo && JSON.stringify(cuerpo)
      }),
      env
    )
    return { status: r.status, datos: await r.json() }
  }
  return { VIDEOS, pedir, cron: () => worker.scheduled(undefined, env) }
}

test('la nube manda su error en español, como siempre, y al lado su clave y sus datos', async (t) => {
  const contesta = { token: () => Response.json({ error: { message: 'Invalid token' } }, { status: 400 }) }
  const n = await nubeDeVerdad(t, () => contesta.token())
  assert.deepEqual(await n.pedir('GET', '/cuenta', undefined, 'otro'), {
    status: 401,
    datos: { error: 'No', clave: 'redes.nubeNo' }
  })
  assert.deepEqual(await n.pedir('GET', '/nada'), {
    status: 404,
    datos: { error: 'No existe', clave: 'redes.nubeNoExiste' }
  })
  assert.deepEqual(await n.pedir('PUT', '/token', { token: 'x' }), {
    status: 400,
    datos: {
      error: 'Instagram no aceptó ese token (Instagram: Invalid token). Cópialo entero, sin espacios.',
      clave: 'redes.instagramDijoToken',
      datos: ['Invalid token']
    }
  })
  contesta.token = () => new Response('', { status: 400 })
  assert.deepEqual((await n.pedir('PUT', '/token', { token: 'x' })).datos, {
    error: 'Instagram no aceptó ese token (Instagram: respondió 400). Cópialo entero, sin espacios.',
    clave: 'redes.instagramRespondioToken',
    datos: [400]
  })
  // El cron, sin token: el video queda en error, con su clave guardada.
  const ref = '00000000-0000-4000-8000-000000000001'
  await n.VIDEOS.put(`videos/${ref}.mp4`, '')
  await n.pedir('PUT', `/publicaciones/${ref}`, { caption: 'Hola', cuando: Date.now() })
  await n.cron()
  const [item] = (await n.pedir('GET', '/publicaciones')).datos
  assert.equal(item.error, 'Falta el token de Instagram: pégalo en Hermit, en ⚙ Opciones → Redes.')
  assert.equal(item.clave, 'redes.nubeSinToken')
})

test('por qué no se renovó el token viaja con su clave', async (t) => {
  const n = await nubeDeVerdad(t, (url) =>
    url.includes('refresh_access_token')
      ? Response.json({ error: { message: 'Expired' } }, { status: 400 })
      : Response.json({ user_id: '1', username: 'prueba' })
  )
  await n.VIDEOS.put('privado/token.json', JSON.stringify({ token: 'x', renovado: 0 }))
  const { datos } = await n.pedir('GET', '/cuenta')
  assert.equal(datos.renovacion, 'Instagram no renovó el token: Expired')
  assert.deepEqual(datos.renovacionDicho, { clave: 'redes.renovarDijo', datos: ['Expired'] })
})

test('un Short guarda el idioma de su pieza al programarlo, y sale con él aunque su hilo se borre antes', async (t) => {
  const { cwd, video, card } = estiloConVideo(t)
  const m = mundo()
  m.canal = 'Canal'
  // Sin el permiso de programar, el Short espera en la cola.
  m.permiso = false
  // Cada vez, en su propia carpeta de datos: la cola de la anterior aún puede escribir en la suya.
  const programar = async (idioma?: 'en') => {
    const hilo = { id: 'h', cardId: 'estilo', cwd, carpeta: 'uno', createdAt: 1, idioma } as SessionMeta
    const r = await arrancar(t, {
      m,
      cards: [card],
      hilos: [hilo],
      datos: {
        cuentas: { youtube: 'Canal', facebook: 'Persona' },
        facebook: { paginas: [{ id: 'p1', nombre: 'Página uno' }] }
      }
    })
    await r.pedir('/api/redes/programar', { cardId: 'estilo', borradores: [{ ruta: video, texto: 'Texto', tags: [] }] })
    await enCalma()
    return r.leer().publicaciones as Publicacion[]
  }
  const guardadas = await programar('en')
  const de = (red: string) => guardadas.find((p) => p.red === red)
  assert.deepEqual([de('youtube')?.estado, de('youtube')?.idioma], ['cola', 'en'])
  // A las demás redes no les dice nada: guardan lo de siempre.
  for (const red of ['instagram', 'facebook']) assert.ok(de(red) && !('idioma' in de(red)!), red)
  assert.equal((await programar()).find((p) => p.red === 'youtube')?.idioma, 'es-419')

  // Vuelve el permiso, y su hilo ya no está. Una de antes, sin idioma, sale en español.
  m.permiso = true
  for (const [idioma, espero] of [
    ['en', 'en'],
    [undefined, 'es']
  ]) {
    const pub = { ...de('youtube'), ref: undefined, cuando: dentroDe(3_600_000), idioma }
    const s = await arrancar(t, {
      m,
      cards: [card],
      datos: { cuentas: { youtube: 'Canal' }, publicaciones: [pub] }
    })
    const idiomas: string[][] = []
    t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
      const url = String(input)
      if (!url.includes('googleapis.com')) return contestar(m, url, init)
      if (init?.method === 'PUT' && url.includes('/upload/')) return Response.json({ id: 'subido' })
      if (!init?.method) return Response.json({ items: [{ status: { privacyStatus: 'private' } }] })
      const cuerpo = JSON.parse(String(init.body))
      idiomas.push([init.method, cuerpo.snippet.defaultLanguage, cuerpo.snippet.defaultAudioLanguage])
      const location = 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=x'
      return init.method === 'POST' ? new Response(null, { headers: { location } }) : Response.json(cuerpo)
    })
    await s.pedir('/api/redes')
    for (let i = 0; i < 200 && s.leer().publicaciones[0].estado !== 'programado'; i++)
      await new Promise((ok) => setTimeout(ok, 25))
    assert.equal(s.leer().publicaciones[0].estado, 'programado')
    assert.deepEqual(idiomas, [
      ['POST', espero, espero],
      ['PUT', espero, espero]
    ])
    await enCalma()
  }
})
