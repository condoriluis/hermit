/**
 * Lo que libera las carpetas de los videos que ya salieron (`limpiar` en las redes) y «Eliminar los que ya se
 * programaron»: qué borran y, sobre todo, todo lo que hoy los para. Lo que cambia entre el arranque y la limpieza está en
 * `redes.test.ts`.
 *
 * Para saber que la limpieza ya miró una carpeta y la dejó como estaba no se espera un rato: detrás va siempre otro estilo
 * que sí toca limpiar (`testigo`), y van uno detrás de otro. Cuando el testigo está limpio, lo de antes ya se decidió.
 *
 * Nada sale a la red ni a la Papelera: la nube es `fetch` simulado y los programas que se lanzan, también. Los videos son
 * de verdad (ffmpeg), en una carpeta temporal.
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import proceso from 'node:child_process'
import disco, {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import promesas, { rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import { Readable } from 'node:stream'
import { after, before, mock, type TestContext, test } from 'node:test'
import type { Card, Publicacion, ServerPush, SessionMeta } from '../shared/types.ts'
import type { Sessions } from './sessions.ts'

const DIA = 86_400_000
const borrar = (dir: string) => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })

// El de verdad, para ffmpeg: abajo se cambia por uno que no lanza nada.
const { execFile, execFileSync } = proceso
const antes = process.env.APPDATA
const llaves = mkdtempSync(join(tmpdir(), 'hermit-limpieza-llaves-'))
let redes: typeof import('./redes/index.ts').redes
let huella: typeof import('./disco.ts').huella
/** Lo que se mandó a la Papelera. Aquí, solo cambia de nombre. */
const papelera: string[] = []
before(async () => {
  process.env.APPDATA = llaves
  mock.method(proceso, 'execFileSync', () => '')
  // La Papelera de cada sistema: PowerShell con las rutas en una variable; `osascript` y `gio`, como argumentos. Se
  // cambia a mano porque `mock.method` conserva el `promisify` del original, que lo lanzaría de verdad.
  proceso.execFile = ((programa: string, args: string[], ...resto: unknown[]) => {
    assert.match(programa, /^(powershell\.exe|osascript|gio)$/)
    const opciones = resto[0] as { env?: Record<string, string> }
    const rutas: string[] = opciones?.env?.HERMIT_PAPELERA ? JSON.parse(opciones.env.HERMIT_PAPELERA) : args.slice(2)
    for (const ruta of rutas) {
      papelera.push(ruta)
      renameSync(ruta, `${ruta}.papelera`)
    }
    const listo = resto.at(-1) as (error: null, salida: { stdout: string; stderr: string }) => void
    listo(null, { stdout: '', stderr: '' })
  }) as unknown as typeof proceso.execFile
  syncBuiltinESMExports()
  huella = (await import('./disco.ts')).huella
  const { escribir } = await import('./opciones.ts')
  escribir('HERMIT_NUBE', 'https://nube.prueba')
  redes = (await import('./redes/index.ts')).redes
})
after(async () => {
  mock.restoreAll()
  proceso.execFile = execFile
  syncBuiltinESMExports()
  if (antes === undefined) delete process.env.APPDATA
  else process.env.APPDATA = antes
  delete process.env.HERMIT_NUBE
  await borrar(llaves)
})

// Cada video es distinto (otro tamaño) y se acabó hace un día: uno recién escrito aún no cuenta como terminado.
let hechos = 0
type Forma = 'vertical' | 'cuadrado' | 'horizontal'
function hacer(video: string, forma: Forma = 'vertical') {
  const n = 96 + 2 * hechos++
  const medida = { vertical: `${n}x400`, cuadrado: `${n}x${n}`, horizontal: `400x${n}` }[forma]
  mkdirSync(dirname(video), { recursive: true })
  // Con el índice delante (`faststart`), subirlo no lanza nada para moverlo.
  const fuente = ['-f', 'lavfi', '-i', `color=s=${medida}:d=0.1:r=10`]
  execFileSync('ffmpeg', ['-v', 'error', ...fuente, '-movflags', '+faststart', '-y', video])
  const t = (Date.now() - DIA) / 1000 + hechos
  utimesSync(video, t, t)
  return video
}
const poner = (ruta: string) => {
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, 'algo')
}
/** Todo lo que hay en una carpeta, sin seguir enlaces. */
const loQueHay = (dir: string) =>
  (readdirSync(dir, { recursive: true, encoding: 'utf8' }) as string[]).map((r) => r.replaceAll('\\', '/')).sort()

/**
 * Si una carpeta ya se borró del todo: la que la contiene no la lista. En Windows, `existsSync` puede decir que no está
 * mientras aún se borra, y listar entonces lo de alrededor falla al entrar en ella.
 */
const yaNoEsta = (dir: string) => !readdirSync(dirname(dir)).includes(basename(dir))

/** Un estilo de video con su carpeta. */
const estilo = (app: string, id: string, cambios: Partial<Card> = {}) =>
  ({
    id,
    title: id,
    produce: 'video',
    cwd: join(app, id),
    etapas: [{ nombre: 'Video', listo: 'out/final*.mp4', muestra: 'out/final*.mp4' }],
    ...cambios
  }) as unknown as Card

const pub = (video: string, cambios: Partial<Publicacion> = {}): Publicacion =>
  ({
    red: 'instagram',
    cardId: 'estilo',
    ruta: video,
    huella: huella(video),
    texto: 'Texto',
    tags: [],
    cuando: '2099-01-01 12:00',
    estado: 'programado',
    ref: `r-${huella(video).slice(0, 12)}-${cambios.red ?? 'instagram'}`,
    t: 1,
    ...cambios
  }) as Publicacion

/** Las cuentas conectadas. */
const INSTAGRAM = { cuentas: { instagram: '@prueba' } }
const CON_FACEBOOK = {
  cuentas: { instagram: '@prueba', facebook: 'Persona' },
  facebook: { paginas: [{ id: 'p1', nombre: 'Página uno' }] }
}
const EN_FACEBOOK = { red: 'facebook', cuenta: 'p1' } as const

interface Escena {
  app: string
  card: Card
  cwd: string
  /** La carpeta del video, con todo lo que se rehace solo y lo que no. */
  carpeta: string
  video: string
  pubs: Publicacion[]
  hilos: SessionMeta[]
  cards: Card[]
  cuentas: object
}

/** Un video que ya salió en todo, listo para que se limpie su carpeta. Cada prueba cambia una cosa. */
function escena(t: TestContext): Escena {
  const app = mkdtempSync(join(tmpdir(), 'hermit-limpieza-'))
  t.after(() => borrar(app))
  const card = estilo(app, 'estilo')
  const carpeta = join(card.cwd, 'uno')
  const video = hacer(join(carpeta, 'out', 'final.mp4'))
  poner(join(carpeta, 'out', 'partes', 'a.mp4'))
  poner(join(carpeta, 'out', 'redes', 'partes', 'b.mp4'))
  return { app, card, cwd: card.cwd, carpeta, video, pubs: [pub(video)], hilos: [], cards: [card], cuentas: INSTAGRAM }
}

/** Arranca las redes con lo que hay en la escena. La limpieza no corre hasta `minuto`. */
function arrancar(
  t: TestContext,
  e: Escena,
  {
    list = () => e.hilos,
    json,
    fetch,
    escribiendo
  }: {
    list?: () => SessionMeta[]
    json?: string
    fetch?: () => unknown
    /** Dónde escribe Hermit sin agente, como lo dice `server/index.ts`. */
    escribiendo?: () => string[]
  } = {}
) {
  const archivo = join(e.app, 'data', 'redes', 'redes.json')
  mkdirSync(dirname(archivo), { recursive: true })
  writeFileSync(archivo, json ?? JSON.stringify({ ...e.cuentas, publicaciones: e.pubs }))
  t.mock.method(globalThis, 'fetch', async () => (await fetch?.()) ?? Response.json([]))
  t.mock.method(console, 'log', () => {})
  const errores = t.mock.method(console, 'error', () => {})
  const intervalo = t.mock.method(globalThis, 'setInterval', () => {})
  let minuto = () => assert.fail('nadie dejó la limpieza para después de arrancar')
  const deVerdad = globalThis.setTimeout
  const espera = t.mock.method(globalThis, 'setTimeout', ((fn: () => never, ms?: number, ...args: unknown[]) => {
    if (ms !== 60_000) return deVerdad(fn, ms, ...args)
    minuto = fn
    return { unref: () => {} }
  }) as unknown as typeof setTimeout)
  const avisos: ServerPush[] = []
  const { api } = redes(
    e.app,
    { list } as unknown as Sessions,
    () => e.cards,
    (m) => avisos.push(m),
    undefined,
    undefined,
    undefined,
    escribiendo
  )
  intervalo.mock.restore()
  espera.mock.restore()
  const eliminar = async (rutas: string[]) => {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ rutas }))]), { method: 'POST', headers: {} })
    let texto = ''
    const res = {
      writeHead: () => res,
      end: (x: string) => {
        texto = x
      }
    }
    const url = new URL('/api/redes/eliminar', 'http://127.0.0.1')
    assert.ok(await api(req as unknown as IncomingMessage, res as unknown as ServerResponse, url))
    return JSON.parse(texto) as { borrados: number; quedan: number; motivo?: string }
  }
  return { minuto, avisos, eliminar, errores: () => errores.mock.calls.map((c) => String(c.arguments[0])) }
}

/** Espera a que pase algo: vuelve en cuanto pasa, y falla si no pasa nunca. */
async function hasta(que: string, paso: () => boolean) {
  for (const fin = Date.now() + 20_000; !paso(); await new Promise((ok) => setImmediate(ok)))
    assert.ok(Date.now() < fin, `no pasó: ${que}`)
}

/** Limpia y devuelve lo que se borró de la carpeta de la escena, cuando ya se decidió (lo dice el testigo). */
async function limpiar(t: TestContext, e: Escena, opciones: Parameters<typeof arrancar>[2] = {}) {
  const testigo = estilo(e.app, 'testigo')
  const suyo = hacer(join(testigo.cwd, 'dos', 'out', 'final.mp4'))
  const partes = join(testigo.cwd, 'dos', 'out', 'partes')
  poner(join(partes, 'a.mp4'))
  e.cards = [...e.cards, testigo]
  e.pubs = [...e.pubs, pub(suyo), pub(suyo, EN_FACEBOOK)]
  const antes = loQueHay(e.app)
  const r = arrancar(t, e, opciones)
  r.minuto()
  await hasta('la limpieza del testigo', () => yaNoEsta(partes))
  const quedan = new Set(loQueHay(e.app))
  const delTestigo = relative(e.app, partes).replaceAll('\\', '/')
  const suya = `${relative(e.app, e.carpeta).replaceAll('\\', '/')}/`
  const borrado = antes.filter((x) => !quedan.has(x) && !x.startsWith(delTestigo))
  return { ...r, borrado: borrado.map((x) => x.replace(suya, '')) }
}

const LO_QUE_SE_REHACE = ['out/partes', 'out/partes/a.mp4', 'out/redes/partes', 'out/redes/partes/b.mp4']

test('mientras el testigo se borra, Windows lo sigue listando aunque ya no exista: se espera a que se vaya del todo', async (t) => {
  const e = escena(t)
  const partes = join(e.app, 'testigo', 'dos', 'out', 'partes')
  // Ese estado, en cualquier sistema: `existsSync` dice que no está, su carpeta la lista y entrar en ella falla.
  let empezado = false
  let visto = false
  const { existsSync: existe, readdirSync: listar } = disco
  const { rm: quitar } = promesas
  const borrandose = () => empezado && existe(partes)
  const cambios = [
    t.mock.method(disco, 'existsSync', (ruta: string) => !(ruta === partes && borrandose()) && existe(ruta)),
    t.mock.method(disco, 'readdirSync', ((dir: string, opciones?: { recursive?: boolean }) => {
      if ((dir === partes || (opciones?.recursive && partes.startsWith(join(dir, '/')))) && borrandose())
        throw Object.assign(new Error(`ENOENT: no such file or directory, scandir '${partes}'`), { code: 'ENOENT' })
      return listar(dir, opciones as never)
    }) as unknown as typeof readdirSync),
    t.mock.method(promesas, 'rm', (async (ruta: string, opciones?: object) => {
      if (ruta === partes) {
        empezado = true
        visto = !existsSync(partes) && readdirSync(dirname(partes)).includes('partes')
        for (let i = 0; i < 50; i++) await new Promise((ok) => setImmediate(ok))
      }
      await quitar(ruta, opciones)
    }) as typeof rm)
  ]
  syncBuiltinESMExports()
  try {
    assert.deepEqual((await limpiar(t, e)).borrado, LO_QUE_SE_REHACE)
    assert.ok(visto, 'el testigo no pasó por ese estado')
  } finally {
    for (const c of cambios) c.mock.restore()
    syncBuiltinESMExports()
  }
})

test('de una carpeta que ya salió se borra lo que se rehace solo, y nada más: ni el video ni lo que se llama parecido', async (t) => {
  const e = escena(t)
  poner(join(e.carpeta, 'out', 'v1', '_bundle_rev', 'x.js'))
  for (const seQueda of [
    ['guion.md'],
    ['partes', 'a.mp4'],
    ['_bundle_rev', 'x.js'],
    ['out', 'redes', '1-corte.mp4'],
    ['out', 'otro', 'partes', 'a.mp4'],
    ['out', 'redes', 'otro', 'partes', 'a.mp4'],
    ['out', 'node_modules', '_bundle_rev', 'x.js']
  ])
    poner(join(e.carpeta, ...seQueda))
  const { borrado } = await limpiar(t, e)
  assert.deepEqual(borrado, [...LO_QUE_SE_REHACE, 'out/v1/_bundle_rev', 'out/v1/_bundle_rev/x.js'])
  assert.ok(existsSync(e.video))
})

/** Lo que tiene que dejar la carpeta como está. */
const PARAN: Record<string, (e: Escena) => void> = {
  'un hilo del estilo trabaja': (e) => e.hilos.push(hilo({ cwd: join(e.app, 'otra') })),
  'un hilo del estilo dejó algo en marcha': (e) => e.hilos.push(hilo({ running: false, background: [{}] as never })),
  'un hilo de otra card trabaja en la carpeta del estilo, escrita con otras mayúsculas': (e) =>
    e.hilos.push(hilo({ cardId: 'crear-estilo', cwd: e.cwd.toUpperCase() })),
  'su estilo no produce videos': (e) => Object.assign(e.card, { produce: 'articulo' }),
  'el video falló en la red': (e) => (e.pubs[0].estado = 'error'),
  'el video se descartó en una red conectada': (e) => (e.pubs[0].estado = 'descartado'),
  'el video no está en ninguna red': (e) => (e.pubs = []),
  'falta en una de las redes conectadas': (e) => (e.cuentas = CON_FACEBOOK),
  'falló en una red que ya no está conectada': (e) => e.pubs.push(pub(e.video, { ...EN_FACEBOOK, estado: 'error' })),
  'espera en la cola de una red que ya no está conectada': (e) =>
    e.pubs.push(pub(e.video, { ...EN_FACEBOOK, estado: 'cola' })),
  'otro vertical de su carpeta no ha salido': (e) => hacer(join(e.carpeta, 'out', 'final-2.mp4')),
  'un cuadrado de su carpeta no ha salido en Facebook, conectado': (e) => {
    e.cuentas = CON_FACEBOOK
    e.pubs.push(pub(e.video, EN_FACEBOOK))
    hacer(join(e.carpeta, 'out', 'final-2.mp4'), 'cuadrado')
  },
  'en su carpeta solo hay un horizontal, que no va a las redes': (e) => {
    rmSync(e.video)
    e.pubs = [pub(hacer(e.video, 'horizontal'))]
  },
  'el video aún se está escribiendo': (e) => utimesSync(e.video, new Date(), new Date()),
  'su carpeta «out» es un enlace': (e) => {
    renameSync(join(e.carpeta, 'out'), join(e.app, 'fuera'))
    symlinkSync(join(e.app, 'fuera'), join(e.carpeta, 'out'), 'junction')
  }
}
const hilo = (cambios: Partial<SessionMeta> = {}) =>
  ({ id: 'h', cardId: 'estilo', cwd: '/otra', running: true, ...cambios }) as SessionMeta

for (const [que, cambiar] of Object.entries(PARAN))
  test(`no borra nada si ${que}`, async (t) => {
    const e = escena(t)
    cambiar(e)
    assert.deepEqual((await limpiar(t, e)).borrado, [])
  })

/** Lo que se parece a lo de arriba y no la para. */
const NO_PARAN: Record<string, (e: Escena) => void> = {
  'el hilo del estilo está quieto': (e) => e.hilos.push(hilo({ cwd: e.cwd, running: false, background: [] })),
  'el que trabaja es de otro estilo, en otra carpeta': (e) => e.hilos.push(hilo({ cardId: 'otro' })),
  'el video ya se publicó': (e) => (e.pubs[0].estado = 'publicado'),
  'salió en todas las conectadas': (e) => {
    e.cuentas = CON_FACEBOOK
    e.pubs.push(pub(e.video, EN_FACEBOOK))
  },
  'se descartó en una red que ya no está conectada': (e) =>
    e.pubs.push(pub(e.video, { ...EN_FACEBOOK, estado: 'descartado' })),
  'un cuadrado no ha salido y no hay Facebook': (e) => hacer(join(e.carpeta, 'out', 'final-2.mp4'), 'cuadrado'),
  'un horizontal no ha salido': (e) => hacer(join(e.carpeta, 'out', 'final-2.mp4'), 'horizontal')
}
for (const [que, cambiar] of Object.entries(NO_PARAN))
  test(`sí limpia si ${que}`, async (t) => {
    const e = escena(t)
    cambiar(e)
    assert.deepEqual((await limpiar(t, e)).borrado, LO_QUE_SE_REHACE)
  })

test('no borra nada mientras el video se sube a otra red; al acabar de subir, sí', async (t) => {
  const e = escena(t)
  e.cuentas = CON_FACEBOOK
  e.pubs.push(pub(e.video, { ...EN_FACEBOOK, estado: 'cola', ref: undefined }))
  let soltar = () => {}
  const subida = new Promise<void>((ok) => (soltar = ok))
  assert.deepEqual((await limpiar(t, e, { fetch: () => subida })).borrado, [])
  const { publicaciones } = JSON.parse(readFileSync(join(e.app, 'data', 'redes', 'redes.json'), 'utf8'))
  assert.equal(publicaciones.find((p: Publicacion) => p.red === 'facebook').estado, 'subiendo')
  soltar()
  const dos = [join(e.carpeta, 'out', 'partes'), join(e.carpeta, 'out', 'redes', 'partes')]
  await hasta('la limpieza al acabar de subir', () => !dos.some((d) => existsSync(d)))
  assert.ok(existsSync(e.video))
})

test('cada carpeta va por su cuenta: la que no ha salido se queda y la otra se limpia', async (t) => {
  const e = escena(t)
  hacer(join(e.cwd, 'pendiente', 'out', 'final.mp4'))
  poner(join(e.cwd, 'pendiente', 'out', 'partes', 'a.mp4'))
  assert.deepEqual((await limpiar(t, e)).borrado, LO_QUE_SE_REHACE)
})

test('un enlace no se borra ni se sigue, y lo que lleva uno dentro se queda entero', async (t) => {
  const e = escena(t)
  const ajeno = join(e.app, 'ajeno')
  poner(join(ajeno, '_bundle_rev', 'mio.txt'))
  symlinkSync(ajeno, join(e.carpeta, 'out', 'partes', 'enlace'), 'junction')
  symlinkSync(ajeno, join(e.carpeta, 'out', '_bundle_rev'), 'junction')
  symlinkSync(ajeno, join(e.carpeta, 'out', 'v1'), 'junction')
  assert.deepEqual((await limpiar(t, e)).borrado, ['out/redes/partes', 'out/redes/partes/b.mp4'])
})

test('si un agente empieza cuando ya se estaba mirando la carpeta, no se borra nada', async (t) => {
  const e = escena(t)
  let veces = 0
  // Al empezar no había nadie. Los hilos del testigo no cuentan: el que trabaja es del estilo.
  assert.deepEqual((await limpiar(t, e, { list: () => (veces++ ? [hilo()] : []) })).borrado, [])
})

test('si un agente empieza a media limpieza, se para en lo que iba', async (t) => {
  const e = escena(t)
  const dos = [join(e.carpeta, 'out', 'partes'), join(e.carpeta, 'out', 'redes', 'partes')]
  const { borrado } = await limpiar(t, e, { list: () => (dos.every((d) => existsSync(d)) ? [] : [hilo()]) })
  assert.equal(borrado.length, 2)
  assert.equal(dos.filter((d) => existsSync(d)).length, 1)
})

test('no borra nada mientras se renderiza sin agente otro video del estilo; al acabar, la siguiente limpieza sí', async (t) => {
  const e = escena(t)
  e.cuentas = CON_FACEBOOK
  const partes = join(e.carpeta, 'out', 'partes')
  let escribiendo = [join(e.cwd, 'dos')]
  // Este ya salió en todo. Otro sigue subiendo a Facebook: cuando acabe, se limpia otra vez.
  const otro = hacer(join(e.cwd, 'tres', 'out', 'final.mp4'))
  e.pubs.push(pub(e.video, EN_FACEBOOK), pub(otro), pub(otro, { ...EN_FACEBOOK, estado: 'cola', ref: undefined }))
  let soltar = () => {}
  const subida = new Promise<void>((ok) => (soltar = ok))
  assert.deepEqual((await limpiar(t, e, { fetch: () => subida, escribiendo: () => escribiendo })).borrado, [])
  escribiendo = []
  soltar()
  await hasta('la limpieza al acabar el render', () => !existsSync(partes))
  assert.ok(existsSync(e.video))
})

/** Lo que Hermit escribe sin agente en una carpeta de video, según de dónde sale. */
const SIN_AGENTE: Record<string, (e: Escena) => string> = {
  'se renderiza': (e) => e.carpeta,
  'se renderiza, con otras mayúsculas': (e) => e.carpeta.toUpperCase(),
  'se exporta desde el Editor uno de sus videos': (e) => join(e.carpeta, 'editor', 'final'),
  'se le ponen subtítulos': (e) => e.video
}
for (const [que, donde] of Object.entries(SIN_AGENTE)) {
  test(`no borra nada de una carpeta mientras ${que}, sin agente`, async (t) => {
    const e = escena(t)
    assert.deepEqual((await limpiar(t, e, { escribiendo: () => [donde(e)] })).borrado, [])
  })
  test(`«Eliminar» no toca un video mientras ${que}, sin agente, y dice por qué`, async (t) => {
    const e = escena(t)
    const otro = hacer(join(e.cwd, 'uno-2', 'out', 'final.mp4'))
    e.pubs.push(pub(otro))
    papelera.length = 0
    const { borrados, quedan, motivo } = await arrancar(t, e, { escribiendo: () => [donde(e)] }).eliminar([
      e.video,
      otro
    ])
    assert.deepEqual([borrados, quedan], [1, 1])
    assert.match(motivo ?? '', /renderizando/)
    assert.deepEqual(papelera, [otro])
    assert.ok(existsSync(e.video))
  })
}

test('la carpeta de un export del Editor se está escribiendo hasta que acaba, bien, mal o sin poder arrancar', async (t) => {
  const e = escena(t)
  const { exportDelEditor, proyectosExportando } = await import('./recortes/exportar.ts')
  const unir = join(e.app, 'unir.py')
  poner(unir)
  poner(join(e.carpeta, 'clips', 'esc-01.mp4'))
  const { lanzarRearme } = exportDelEditor({
    unir,
    planDelExport: async () =>
      ({ card: e.card, estilo: 'estilo', nombre: 'uno', formato: 'vertical', salida: e.video }) as never,
    regenerando: { has: () => false },
    trabajaEnPieza: () => false,
    finalDelEstilo: () => undefined
  })
  // `unir.py` no se lanza: acaba cuando lo dice la prueba.
  const { spawn } = proceso
  let hijo = new EventEmitter()
  proceso.spawn = (() => (hijo = new EventEmitter())) as unknown as typeof proceso.spawn
  syncBuiltinESMExports()
  try {
    for (const acaba of [
      () => hijo.emit('close', 0),
      () => hijo.emit('close', 1),
      () => hijo.emit('error', new Error('no está'))
    ]) {
      assert.deepEqual(proyectosExportando(), [])
      assert.deepEqual(await lanzarRearme(e.carpeta, 'estilo'), { ok: true })
      assert.deepEqual(proyectosExportando(), [e.carpeta])
      acaba()
      await hasta('el final del export', () => !proyectosExportando().length)
    }
  } finally {
    proceso.spawn = spawn
    syncBuiltinESMExports()
  }
})

test('el video al que se le ponen subtítulos se dice cuál es, y al fallar ya no', async (t) => {
  const e = escena(t)
  const { subtitulos } = await import('./subtitulos.ts')
  // Sin Python no hay transcriptor: falla sin lanzar nada.
  const s = subtitulos({ carpeta: () => e.carpeta, scripts: e.app, python: () => null, banderas: [] })
  const req = Object.assign(Readable.from([Buffer.from('{"ruta":"out/final.mp4"}')]), { method: 'POST', headers: {} })
  let alContestar: string[] = []
  const res = {
    writeHead: () => {
      alContestar = s.subtitulando()
      return res
    },
    end: () => {}
  }
  const url = new URL('/api/sessions/h/subtitulos', 'http://127.0.0.1')
  assert.deepEqual(s.subtitulando(), [])
  await s.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, url)
  assert.deepEqual(alContestar, [e.video])
  await hasta('el final de los subtítulos', () => !s.ocupado())
  assert.deepEqual(s.subtitulando(), [])
})

test('el servidor le dice a la limpieza todo lo que escribe sin agente', () => {
  // `server/index.ts` arranca la app: aquí solo se lee. Sin esto, quitar una fuente no haría fallar nada.
  const codigo = readFileSync(new URL('./index.ts', import.meta.url), 'utf8')
  const escribiendo = /const escribiendo = \(\) => \[([^\]]*)\]/.exec(codigo)?.[1] ?? ''
  for (const fuente of ['carpetasRenderizando()', 'proyectosExportando()', 'subtitular.subtitulando()'])
    assert.ok(escribiendo.includes(`...${fuente}`), fuente)
  assert.match(codigo, /const publicar = redes\([^=]*\bescribiendo\b/)
})

test('un render sin agente en la carpeta de otro estilo no para la limpieza', async (t) => {
  const e = escena(t)
  const { borrado } = await limpiar(t, e, { escribiendo: () => [join(e.app, 'otro', 'uno'), `${e.cwd}-2`] })
  assert.deepEqual(borrado, LO_QUE_SE_REHACE)
})

test('si un render sin agente empieza entre dos carpetas de la misma limpieza, la que falta se queda', async (t) => {
  const e = escena(t)
  const otra = join(e.cwd, 'dos')
  const video = hacer(join(otra, 'out', 'final.mp4'))
  poner(join(otra, 'out', 'partes', 'a.mp4'))
  e.pubs.push(pub(video))
  const carpetas = [e.carpeta, otra]
  const enteras = () => carpetas.filter((c) => existsSync(join(c, 'out', 'partes')))
  // En cuanto una se vació, empieza el render de la otra.
  await limpiar(t, e, { escribiendo: () => (enteras().length === 1 ? enteras() : []) })
  assert.equal(enteras().length, 1)
})

test('si la limpieza de un estilo falla, lo dice y sigue con la del siguiente', async (t) => {
  const e = escena(t)
  let veces = 0
  const { borrado, errores } = await limpiar(t, e, {
    list: () => {
      if (!veces++) throw new Error('no se pudo')
      return []
    }
  })
  assert.deepEqual(borrado, [])
  assert.deepEqual(
    errores().filter((x) => /espacio/.test(x)),
    ['redes: no pude liberar espacio:']
  )
})

/** Sin redes no limpia ni el testigo: aquí se dan las vueltas de sobra para que lo hiciera. */
for (const [que, cambiar, json] of [
  ['no hay ninguna red conectada', (e: Escena) => (e.cuentas = {}), undefined],
  ['redes.json está dañado', () => {}, '{"cuentas":']
] as const)
  test(`no borra nada si ${que}`, async (t) => {
    const e = escena(t)
    cambiar(e)
    const r = arrancar(t, e, { json })
    const habia = loQueHay(e.cwd)
    r.minuto()
    for (let i = 0; i < 200; i++) await new Promise((ok) => setImmediate(ok))
    assert.deepEqual(loQueHay(e.cwd), habia)
  })

/** Lo que «Eliminar los que ya se programaron» no manda a la Papelera. */
const SE_QUEDAN: Record<string, (e: Escena) => void> = {
  'un hilo trabaja en su carpeta': (e) => e.hilos.push(hilo({ cwd: e.cwd, carpeta: 'uno' })),
  'un hilo dejó algo en marcha en su carpeta': (e) =>
    e.hilos.push(hilo({ cwd: e.cwd, carpeta: 'uno', running: false, background: [{}] as never })),
  'un hilo sin carpeta propia trabaja en la del estilo': (e) => e.hilos.push(hilo({ cwd: e.cwd })),
  'no ha salido en una red conectada': (e) => (e.cuentas = CON_FACEBOOK),
  'espera en una cola': (e) => e.pubs.push(pub(e.video, { ...EN_FACEBOOK, estado: 'cola' })),
  'no es un video terminado de un estilo': (e) => (e.cards = [])
}
for (const [que, cambiar] of Object.entries(SE_QUEDAN))
  test(`«Eliminar» no toca el video si ${que}`, async (t) => {
    const e = escena(t)
    cambiar(e)
    papelera.length = 0
    const { motivo, ...queda } = await arrancar(t, e).eliminar([e.video])
    assert.deepEqual(queda, { borrados: 0, quedan: 1 })
    assert.equal(motivo, /^un hilo /.test(que) ? 'un agente trabaja en su carpeta' : undefined)
    assert.deepEqual(papelera, [])
    assert.ok(existsSync(e.video))
  })

test('«Eliminar» manda a la Papelera los que ya salieron, y avisa', async (t) => {
  const e = escena(t)
  // No cuentan: el que trabaja en la carpeta de otro video, el que está quieto y el de una card que no hace videos.
  e.hilos.push(
    hilo({ cwd: e.cwd, carpeta: 'otro' }),
    hilo({ cwd: e.cwd, carpeta: 'uno', running: false }),
    hilo({ cardId: 'crear-estilo', cwd: e.cwd })
  )
  e.cards.push(estilo(e.app, 'crear-estilo', { produce: undefined }))
  const pendiente = hacer(join(e.cwd, 'pendiente', 'out', 'final.mp4'))
  papelera.length = 0
  const r = arrancar(t, e)
  assert.deepEqual(await r.eliminar([e.video, pendiente, '/no/es.mp4']), { borrados: 1, quedan: 2 })
  assert.deepEqual(papelera, [e.video])
  assert.deepEqual(
    r.avisos.map((a) => a.type),
    ['redes']
  )
})
