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
import { after, before, mock, type TestContext, test } from 'node:test'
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
  t.after(() => rmSync(dir, { recursive: true, force: true }))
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
