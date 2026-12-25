import assert from 'node:assert/strict'
import proceso, { type ChildProcess } from 'node:child_process'
import fs, { mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { Server } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import test, { mock } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { AgentEvent, ServerPush } from '../shared/types.ts'
import type { AgentOptions } from './agent.ts'

/*
 * Un programa que no arranca no cierra el servidor (issue 546). Cada caso corre en su propio Node, sin nadie que atrape
 * lo que se escape, como el servidor: si se cae, sale con otro código y aquí se ve su error. `spawn` está cambiado, así
 * que ningún programa de verdad se abre, y falla de las dos formas que tiene Node:
 *
 * - `noExiste`: un programa que no está. Node lo avisa después, con el evento `error`.
 * - `deGolpe`: sin memoria, o parado por un antivirus en Windows (EPERM, UNKNOWN). `spawn` lanza el error ahí mismo.
 */

type Salida = 'noExiste' | 'deGolpe' | string[]
const NO_ESTA = join(tmpdir(), 'hermit-este-programa-no-existe')
/** Los programas pedidos, y cómo sale cada uno: con una lista, corre este Node con esos argumentos. */
const pedidos: string[] = []
let sale: (programa: string, args: string[]) => Salida = () => 'noExiste'

/** En el proceso de un caso: `spawn` de mentira para todos los módulos, que se cargan después. */
function cambiarSpawn() {
  const deVerdad = proceso.spawn
  proceso.spawn = ((programa: string, args: string[], opciones: object) => {
    pedidos.push([programa, ...args].join(' '))
    const como = sale(programa, args)
    if (como === 'deGolpe') throw Object.assign(new Error('spawn ENOMEM'), { code: 'ENOMEM' })
    return como === 'noExiste' ? deVerdad(NO_ESTA, args, opciones) : deVerdad(process.execPath, como, opciones)
  }) as typeof proceso.spawn
  syncBuiltinESMExports()
}

/** Para los que buscan un programa instalado antes de abrirlo. */
function hacerQueExista(cual: RegExp) {
  const deVerdad = fs.existsSync
  fs.existsSync = (ruta) => cual.test(String(ruta)) || deVerdad(ruta)
  syncBuiltinESMExports()
}

const dormir = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
async function hasta(que: string, listo: () => unknown, ms = 10_000) {
  for (const fin = Date.now() + ms; !(await listo()); await dormir(20))
    if (Date.now() > fin) assert.fail(`no llegó: ${que}`)
}

type Api = (req: IncomingMessage, res: ServerResponse, ruta: string) => Promise<boolean>
async function pedir(api: Api, ruta: string, method = 'GET', cuerpo?: unknown) {
  const req = Object.assign(Readable.from(cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []), { method, headers: {} })
  let salida = ''
  const res = { writeHead: () => res, end: (s: string) => (salida = s) }
  await api(req as unknown as IncomingMessage, res as unknown as ServerResponse, ruta)
  return JSON.parse(salida)
}

const CASA = process.env.APPDATA ?? ''
function escribir(ruta: string, texto = '') {
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, texto)
}

async function conRadar(como: Salida) {
  sale = () => como
  const { radar } = await import('./radar/index.ts')
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const r = radar(CASA)
  const rastreando = async () =>
    (await pedir((req, res, u) => r.api(req, res, new URL(u, 'http://x')), '/api/radar')).rastreando
  const unRato = async () => {
    for (let i = 0; i < 50; i++) await new Promise((ok) => setImmediate(ok))
  }
  mock.timers.tick(60_000)
  await unRato()
  assert.equal(pedidos.length, 1)
  assert.equal(await rastreando(), false, 'no dice que se está leyendo')
  assert.match(
    readFileSync(join(CASA, 'data', 'radar', 'ultima-pasada.log'), 'utf8'),
    /no arrancó: spawn .*(ENOENT|ENOMEM)/
  )
  mock.timers.tick(5 * 60_000)
  await unRato()
  assert.ok(pedidos.length >= 2, 'lo intenta en la pasada siguiente')
  r.cerrar()
}

/** Una carpeta donde va el registro: escribirlo falla, como con el disco lleno. */
async function conRegistroRoto(como: Salida) {
  sale = () => como
  const { radar } = await import('./radar/index.ts')
  mock.timers.enable({ apis: ['setInterval'] })
  mkdirSync(join(CASA, 'data', 'radar', 'ultima-pasada.log'), { recursive: true })
  const r = radar(CASA)
  mock.timers.tick(5 * 60_000)
  assert.equal(pedidos.length, 1)
  const api: Api = (req, res, u) => r.api(req, res, new URL(u, 'http://x'))
  await hasta('que deje de leer', async () => !(await pedir(api, '/api/radar')).rastreando)
  mock.timers.tick(5 * 60_000)
  assert.equal(pedidos.length, 2, 'lo intenta en la pasada siguiente')
  await hasta('que deje de leer', async () => !(await pedir(api, '/api/radar')).rastreando)
  r.cerrar()
}

/** Las carpetas de los agentes que se bajan, con su archivo en su sitio: el programa «está», pero no arranca. */
async function conAgente(p: 'cursor' | 'pi') {
  const { rutaAgente, versionFija } = await import('./agentes.ts')
  const piezas = process.platform === 'darwin' && process.arch === 'arm64' ? 'agentes-arm64' : 'agentes'
  const paquete = join(CASA, 'hermit', 'piezas', piezas, p, versionFija(p)!, 'node_modules')
  escribir(
    p === 'cursor'
      ? join(paquete, '@cursor', 'sdk', 'package.json')
      : join(paquete, '@earendil-works', 'pi-coding-agent', 'dist', 'bundle', 'cli.js'),
    '{}'
  )
  assert.ok(rutaAgente(p), 'sin su archivo de mentira se bajaría el de verdad')
}

/** Un hilo cuyo agente no arranca: el turno acaba con el motivo, y se avisa de que el agente ya no está. */
async function hiloSinAgente(start: (o: AgentOptions) => { send(t: string): void }, model: string) {
  const eventos: AgentEvent[] = []
  const cierres: unknown[] = []
  const run = start({
    cwd: CASA,
    model,
    conLlave: false,
    onEvent: (e: AgentEvent) => eventos.push(e),
    onProviderSession() {},
    onExit: (caida: unknown) => cierres.push(caida)
  } as unknown as AgentOptions)
  run.send('hola')
  await hasta('el final del turno', () => eventos.some((e) => e.t === 'turn_end'))
  const fin = eventos.find((e) => e.t === 'turn_end') as { ok: boolean; error?: string }
  assert.equal(fin.ok, false)
  assert.match(fin.error ?? '', /no pudo arrancar: spawn .*ENOENT/)
  assert.equal(cierres.length, 1, 'Sessions suelta el agente, una vez')
  assert.match(JSON.stringify(cierres[0]), /no pudo arrancar/)
}

/** El Python de Hermit «está» (vacío: nunca se corre de verdad). */
async function conPython(id = 'x-hermit') {
  const { rutas } = await import('./almacenamiento.ts')
  const exe = process.platform === 'win32' ? ['python.exe'] : ['bin', 'python3']
  const python = join(rutas().pythonHermit, id, 'python', ...exe)
  assert.ok(python.startsWith(CASA), 'el Python de mentira no toca el de esta computadora')
  escribir(python)
}

const LIVE = {
  id: 'x',
  title: 'Prueba',
  is_live: true,
  formats: [{ url: 'http://127.0.0.1:9/x.m3u8', protocol: 'm3u8_native', vcodec: 'avc1', acodec: 'mp4a', height: 720 }]
}
/** Un live conectado: yt-dlp contesta, y lo demás sale como diga `resto`. */
async function conLive(resto: (programa: string, args: string[]) => Salida) {
  await conPython()
  // FFprobe dice que cada archivo dura 20 s y tiene sonido.
  const medida = JSON.stringify({ format: { duration: '20', start_time: '0' }, streams: ['audio'] })
  proceso.execFile = Object.assign((() => {}) as unknown as typeof proceso.execFile, {
    [promisify.custom]: async () => ({ stdout: medida, stderr: '' })
  }) as typeof proceso.execFile
  syncBuiltinESMExports()
  escribir(join(CASA, 'skills', 'video-base', 'scripts', 'en_vivo.py'))
  sale = (programa, args) =>
    args.includes('yt_dlp') ? ['-e', `console.log(${JSON.stringify(JSON.stringify(LIVE))})`] : resto(programa, args)
  const { enVivo } = await import('./en-vivo.ts')
  const v = enVivo(CASA, (_: ServerPush) => {})
  const conectado = await pedir(v.api, '/api/en-vivo', 'POST', { url: 'http://127.0.0.1:9/directo' })
  assert.ok(conectado.id, JSON.stringify(conectado))
  return { v, estado: async () => (await pedir(v.api, '/api/en-vivo')).vivo }
}
/** Un programa que sigue abierto (con un tope, por si la prueba falla antes de cerrarlo). */
const QUIETO = ['-e', 'setTimeout(() => {}, 20_000)']

const CASOS: Record<string, () => Promise<void>> = {
  'radar: un programa que no existe': () => conRadar('noExiste'),
  'radar: sin memoria': () => conRadar('deGolpe'),

  'radar: no arranca y el registro no se puede escribir': () => conRegistroRoto('deGolpe'),
  'radar: acaba y el registro no se puede escribir': () => conRegistroRoto(['-e', 'console.log(1)']),

  async 'cursor: un hilo'() {
    await conAgente('cursor')
    await hiloSinAgente((await import('./cursor.ts')).startCursor, 'cursor:x')
  },
  async 'cursor: mirar la cuenta'() {
    await conAgente('cursor')
    const { cuentaCursor } = await import('./cursor.ts')
    assert.equal((await cuentaCursor()).conectada, false)
  },
  async 'cursor: conectar la cuenta'() {
    await conAgente('cursor')
    const { conectandoCursor, conectarCursor } = await import('./cursor.ts')
    assert.match((await conectarCursor()).error ?? '', /ENOENT/)
    assert.equal(conectandoCursor(), null, 'no se queda conectando')
  },
  async 'pi: un hilo'() {
    await conAgente('pi')
    await hiloSinAgente((await import('./pi.ts')).startPi, 'pi:prov/x')
  },

  async 'chromium: con ventana y sin ella'() {
    const { lanzarChromium } = await import('./chromium.ts')
    const fallos: Error[] = []
    lanzarChromium(NO_ESTA, [], false)
    lanzarChromium(NO_ESTA, [], true, (e) => fallos.push(e))
    await hasta('el aviso', () => fallos.length)
    assert.match(fallos[0].message, /ENOENT/)
  },
  async 'entrar con Google en la app: un programa que no existe'() {
    await conGoogle('noExiste')
  },
  async 'entrar con Google en la app: sin memoria'() {
    await conGoogle('deGolpe')
  },
  async 'el navegador de las cuentas de investigación'() {
    hacerQueExista(/msedge\.exe$/)
    globalThis.fetch = () => Promise.reject(new Error('nadie contesta'))
    const { navegador } = await import('./ideas/navegador-investigacion.ts')
    await assert.rejects(navegador(CASA), /No se pudo abrir Microsoft Edge: spawn .*ENOENT/)
  },

  async 'terminar el árbol de un proceso en Windows, sin memoria'() {
    const { matarArbol } = await import('./rpc-lineas.ts')
    Object.defineProperty(process, 'platform', { value: 'win32' })
    sale = () => 'deGolpe'
    let muertos = 0
    const p = { pid: 1, exitCode: null, signalCode: null, kill: () => !!++muertos }
    // Como lo llaman los hilos: desde un reloj, donde nadie atrapa el error.
    setTimeout(() => matarArbol(p), 1)
    await dormir(50)
    assert.equal(muertos, 1, 'se termina al menos al padre')
  },
  async 'cerrar Codex en Windows, sin memoria'() {
    hacerQueExista(/codex(\.exe)?$/)
    sale = (programa) => (programa === 'taskkill' ? 'deGolpe' : QUIETO)
    const { CodexRpc } = await import('./codex-rpc.ts')
    let cerrado = false
    const rpc = new CodexRpc(undefined, () => (cerrado = true), {}, null)
    const { proc } = rpc as unknown as { proc: ChildProcess }
    Object.defineProperty(process, 'platform', { value: 'win32' })
    setTimeout(() => rpc.close(), 1)
    await hasta('el cierre', () => cerrado && proc.killed)
  },

  async 'en vivo: relanzar FFmpeg y la voz, sin memoria'() {
    let ffmpegs = 0
    const { v, estado } = await conLive((p) => (p === 'ffmpeg' && !ffmpegs++ ? ['-e', 'process.exit(1)'] : 'deGolpe'))
    await hasta('el fallo del live', async () => (await estado()).estado === 'error')
    assert.match((await estado()).error, /No pude lanzar FFmpeg: spawn ENOMEM/)
    assert.equal((await estado()).voz, false)
    v.cerrar()
  },
  async 'en vivo: un transcriptor que deja de leer a medias'() {
    // Cierra su entrada y sigue abierto: escribirle da EPIPE, como si se muriera justo antes.
    const { v, estado } = await conLive((_, args) =>
      args.some((a) => a.endsWith('en_vivo.py'))
        ? ['-e', "require('fs').closeSync(0); console.log('sin entrada'); setTimeout(() => {}, 20_000)"]
        : QUIETO
    )
    const { carpetaTrabajo } = await import('./trabajo.ts')
    const clips = join(carpetaTrabajo(CASA), 'video-clips')
    const wav = join(clips, readdirSync(clips)[0], 'voz', 'voz-00000.wav')
    writeFileSync(wav, 'x')
    utimesSync(wav, 1, 1)
    await hasta('que se le mande el trozo', async () => (await estado()).vozPendientes === 1)
    await dormir(300)
    v.cerrar()
  },
  'en vivo: el render de un clip con un programa que no existe': () => conRender('noExiste', /ENOENT/),
  'en vivo: el render de un clip, sin memoria': () => conRender('deGolpe', /ENOMEM/),

  async 'conectar Facebook, sin memoria'() {
    sale = () => 'deGolpe'
    // El puerto de la vuelta es fijo: aquí, uno libre, por si otra prueba lo usa.
    const escuchar = Server.prototype.listen
    Server.prototype.listen = function (this: Server, _puerto: number, ...resto: unknown[]) {
      return (escuchar as (...a: unknown[]) => Server).call(this, 0, ...resto)
    } as typeof escuchar
    // Las opciones, sin tocar las variables del usuario: el archivo de la carpeta temporal o, en Windows, lo que diría `reg`.
    const opciones = { FACEBOOK_APP_ID: 'x', FACEBOOK_APP_SECRET: 'x', HERMIT_NUBE: 'https://nube.prueba' }
    escribir(join(CASA, 'hermit', 'variables.json'), JSON.stringify(opciones))
    proceso.execFileSync = ((_: string, args: string[]) => {
      const nombre = args.at(-1) as keyof typeof opciones
      return `    ${nombre}    REG_SZ    ${opciones[nombre] ?? ''}`
    }) as typeof proceso.execFileSync
    syncBuiltinESMExports()
    const { conectarFacebook } = await import('./redes/facebook.ts')
    await assert.rejects(conectarFacebook(), /No pude abrir el navegador: spawn ENOMEM/)
  },

  'tu equipo: medir la voz, sin memoria': conMedida,
  async 'proxies: sin memoria'() {
    sale = () => 'deGolpe'
    const { proxyDe } = await import('./proxies.ts')
    const fuente = join(CASA, 'fuente.mp4')
    writeFileSync(fuente, 'x')
    assert.equal((await proxyDe(CASA, fuente)).estado, 'haciendo')
    await hasta('que se dé por fallido', async () => (await proxyDe(CASA, fuente)).estado === 'sin')
  },
  async 'modelos 3D: armar el visor, sin memoria'() {
    sale = () => 'deGolpe'
    const { modelos3d } = await import('./modelos3d.ts')
    const raiz = join(CASA, 'modelos-3d')
    const modelo = join(raiz, 'modelos', 'cubo')
    escribir(join(modelo, 'modelo.json'), JSON.stringify({ nombre: 'Cubo', categoria: 'x', etiquetas: [] }))
    escribir(join(modelo, 'cubo.tsx'))
    const m = modelos3d(raiz, { python: () => NO_ESTA })
    const mirar = () => pedir((req, res, u) => m.api(req, res, new URL(u, 'http://x')), '/api/modelos3d')
    assert.equal((await mirar()).modelos.length, 1)
    await dormir(50)
    // Algo cambia: se vuelve a armar, que con `armando` puesto no pasaría.
    utimesSync(join(modelo, 'cubo.tsx'), 4e9, 4e9)
    await hasta('que lo vuelva a intentar', async () => (await mirar(), pedidos.length === 2))
    m.cerrar()
  },
  async 'la voz cargada, sin memoria'() {
    sale = () => 'deGolpe'
    await conPython('x-cu126-hermit')
    const { motorHermit } = await import('./requisitos.ts')
    assert.equal(motorHermit(), 'whisper')
    const { mantenerVoz } = await import('./voz-viva.ts')
    void mantenerVoz(CASA)
    await dormir(50)
    void mantenerVoz(CASA)
    await dormir(50)
    assert.equal(pedidos.length, 2, 'lo vuelve a intentar en su turno')
  }
}

async function conRender(como: Salida, motivo: RegExp) {
  // FFmpeg solo copia un archivo a su último argumento cuando junta la fuente del clip.
  const { v, estado } = await conLive((_, args) =>
    args.includes('concat')
      ? ['-e', `require('fs').writeFileSync(${JSON.stringify(args.at(-1))}, 'x')`]
      : args.some((a) => a.endsWith('hacer.py'))
        ? como
        : QUIETO
  )
  const { carpetaTrabajo } = await import('./trabajo.ts')
  const clips = join(carpetaTrabajo(CASA), 'video-clips')
  const buffer = join(clips, readdirSync(clips)[0], 'buffer')
  for (const f of ['seg-00000.ts', 'seg-00001.ts', 'seg-00002.ts']) {
    writeFileSync(join(buffer, f), f)
    utimesSync(join(buffer, f), 1, 1)
  }
  await hasta('los segmentos', async () => (await estado()).estado === 'en-vivo')
  assert.deepEqual(await pedir(v.api, '/api/en-vivo/clip', 'POST', { segundos: 15 }), { ok: true })
  await hasta('el fallo del clip', async () => (await estado()).clips[0].estado === 'error')
  assert.match((await estado()).clips[0].error, /No pude lanzar el render: spawn/)
  // Y se queda ese motivo cuando el proceso termina de cerrarse.
  await dormir(200)
  assert.match((await estado()).clips[0].error, motivo)
  assert.doesNotMatch(v.ocupado() ?? '', /renderizando/)
  v.cerrar()
}

async function conMedida() {
  sale = () => 'deGolpe'
  await conPython()
  // Ni la tarjeta de video ni lo que le falta al Python se miran de verdad.
  proceso.execFile = ((...a: unknown[]) =>
    (a.at(-1) as (e: Error, s: string) => void)(new Error('no'), '')) as unknown as typeof proceso.execFile
  syncBuiltinESMExports()
  const { equipo } = await import('./equipo.ts')
  const e = equipo({ app: CASA, ocupado: () => null })
  // Mirar el equipo mide también el encoder, de fondo: tampoco puede fallar.
  await pedir(e.api, '/api/equipo/medir', 'POST')
  await dormir(100)
  const visto = await pedir(e.api, '/api/equipo')
  assert.equal(visto.midiendo, false, 'no se queda midiendo')
  assert.match(visto.error, /ENOMEM/)
  assert.equal(e.ocupado(), null)
  assert.ok(pedidos.some((p) => p.includes('medirEncoder')))
}

async function conGoogle(como: Salida) {
  sale = () => como
  hacerQueExista(/(chrome|msedge|chromium)(\.exe)?$|Google Chrome$/)
  globalThis.fetch = () => Promise.reject(new Error('nadie contesta'))
  const { vigilarGoogle } = await import('../electron/google.ts')
  const oyentes = new Map<string, (...a: unknown[]) => void>()
  const wc = {
    on: (que: string, oye: (...a: unknown[]) => void) => oyentes.has(que) || oyentes.set(que, oye),
    once() {},
    isDestroyed: () => false
  }
  const avisos: (string | undefined)[] = []
  vigilarGoogle({ cookies: { get: async () => [] } } as never, CASA, wc as never, {
    esperar() {},
    listo: (_wc, _url, error) => avisos.push(error)
  })
  for (let vez = 1; vez <= 2; vez++) {
    oyentes.get('did-navigate')!({}, 'https://accounts.google.com/signin')
    await hasta('el aviso', () => avisos.length === vez, 3000)
    assert.match(avisos[vez - 1] ?? '', /^No se pudo abrir .+: spawn .*(ENOENT|ENOMEM)/)
  }
}

const caso = process.env.HERMIT_CASO
if (caso) {
  cambiarSpawn()
  await CASOS[caso]()
  process.stdout.write('sigue vivo')
  process.exit(0)
}

test('un programa que no arranca no cierra el servidor', { concurrency: 3 }, async (t) => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-no-arranca-'))
  // Sin bloquear: Windows tarda un momento en soltar la carpeta de un programa que acaba de cerrarse.
  t.after(() => rm(casa, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const { NODE_TEST_CONTEXT: _, ...entorno } = process.env
  await Promise.all(
    Object.keys(CASOS).map((nombre, i) =>
      t.test(nombre, async () => {
        const suya = join(casa, String(i))
        mkdirSync(suya)
        const casas = { HOME: suya, USERPROFILE: suya, APPDATA: suya, LOCALAPPDATA: suya, CODEX_HOME: suya }
        const { codigo, salida } = await new Promise<{ codigo: unknown; salida: string }>((ok) =>
          proceso.execFile(
            process.execPath,
            ['--import', 'tsx', fileURLToPath(import.meta.url)],
            {
              cwd: join(import.meta.dirname, '..'),
              env: { ...entorno, ...casas, HERMIT_CASO: nombre },
              timeout: 60_000
            },
            (e, dicho, error) => ok({ codigo: e ? (e.code ?? e.signal) : 0, salida: `${dicho}${error}` })
          )
        )
        assert.equal(codigo, 0, salida)
        assert.match(salida, /sigue vivo/)
      })
    )
  )
})
