import { spawn } from 'node:child_process'
import { errorDe } from '../shared/errores.ts'
import { idioma, langDe } from '../shared/idioma.ts'
import { falla } from './http.ts'
import { textos } from './textos/index.ts'
import { existsSync, readFileSync, statSync, watch } from 'node:fs'
import { readFile } from 'node:fs/promises'
import type { ServerResponse } from 'node:http'
import { basename, extname, join, matchesGlob, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { largo } from './disco.ts'
import { picosAudioNativo } from './native.ts'
import { cspAjena } from './origen.ts'

/**
 * El motor en vivo: el video de un hilo reproducido en el navegador tal cual saldrá, sin renderizarlo, sea cual sea su
 * estilo, mientras esté hecho con Remotion. Hermit arma la página él solo, con el esbuild y el Player que ya trae el
 * proyecto, y la vuelve a armar en cuanto cambia algo de lo que entra en el video: el agente escribe una escena y en un
 * segundo se puede ver y recorrer. Las skills no hacen nada para tenerlo. La página es `motor-pagina.jsx`; el monitor la
 * cambia por la nueva sin parpadear ni perder el segundo (`web/src/Monitor.tsx`). Los motores que ya no se ven se
 * liberan tras cinco minutos; al volver, su versión sigue avanzando para que el monitor recargue el código correcto.
 *
 * El script va por su huella (`motor/motor-<hash>.js`) y las imágenes y fuentes que importa el código, como archivos
 * (`motor/<nombre>-<hash>.png`): los dos se guardan en el navegador para siempre, y una recarga que no cambió el código
 * no vuelve a bajar nada. La edición a mano (`public/edicion.json`) no recarga la página: el Inspector se la manda al
 * monitor al instante, y lo que la cambie desde fuera (el agente) sube `edicion` para que la página la relea.
 */

/**
 * Cómo va el motor de una carpeta: `v` sube con cada versión que se puede ver; `error`, por qué no salió la última;
 * `edicion`, con cada cambio de `public/edicion.json` que no hizo el Inspector.
 */
export type EstadoMotor = { v: number; armando: boolean; error?: string; edicion: number }

/** Un archivo de la página armada (el script o una imagen que importa), por su nombre con huella. */
type Salida = { tipo: string; datos: Uint8Array }

type Motor = EstadoMotor & {
  folder: string
  entrada: string
  /** El nombre del script de la versión que se ve (`motor-<hash>.js`). */
  js?: string
  /** Lo armado, por nombre: la versión que se ve y la anterior (una página que aún la carga no se queda sin ella). */
  salidas: Map<string, Salida>
  anteriores: Map<string, Salida>
  /** El último `edicion.json` que se vio en el disco y el último que escribió el Inspector (`edicionEscrita`). */
  edicionVista?: string
  edicionEscrita?: string
  /** El armado incremental de esbuild: la segunda vez solo relee lo que cambió. */
  ctx?: Promise<any>
  /** La hora de `motor-pagina.jsx` con que se hizo `ctx`: si la página cambia, se vuelve a hacer. */
  pagina?: number
  /** Los archivos del proyecto que entraron en la última versión, por su ruta en minúsculas y con `/`. */
  entradas: Set<string>
  /** Cuándo empezó la versión que se ve: lo que no cambió desde entonces no la deja vieja. */
  desde: number
  /** Lo que no cuenta aunque cambie: lo que el propio render deja dentro de `public/` (los `!…` de `entradas` en la card). */
  ignorar: string[]
  cerrar(): void
  avisar(): void
  otraVez: boolean
  usado: number
}

/** Los motores abiertos, por carpeta. Como mucho `MAX`: el que lleva más tiempo sin mirarse se cierra. */
const motores = new Map<string, Motor>()
const MAX = 6
const OCIOSO = 5 * 60_000
let version = 0

/** Libera compiladores y vigilantes de los videos que ya no se ven, conservando los abiertos en otras ventanas. */
export function cerrarMotoresOciosos(abiertos: string[]) {
  const viendo = new Set(abiertos.map((f) => clave(resolve(f))))
  for (const [ruta, m] of motores) if (!viendo.has(ruta) && Date.now() - m.usado >= OCIOSO) m.cerrar()
}

const ENTRADAS = ['src/index.ts', 'src/index.tsx', 'src/index.js', 'src/index.jsx']
const PAGINA = new URL('./motor-pagina.jsx', import.meta.url)

const clave = (ruta: string) => ruta.replaceAll('\\', '/').toLowerCase()

/** El archivo con `registerRoot` de un proyecto de Remotion con lo que hace falta instalado, o nada. */
function entradaDe(folder: string): string | undefined {
  const nm = join(folder, 'node_modules')
  if (
    !existsSync(join(nm, '@remotion', 'player')) ||
    !existsSync(join(nm, 'esbuild')) ||
    !existsSync(join(nm, 'remotion'))
  )
    return
  return ENTRADAS.map((e) => join(folder, e)).find((e) => existsSync(e))
}

/**
 * El motor de la carpeta de un hilo, si es un proyecto de Remotion: lo abre (y arma la primera versión) la primera vez que
 * alguien mira el hilo. `avisar` se llama cada vez que hay una versión nueva o un error, para que la interfaz relea.
 * `ignorar`: globs de la carpeta que no cuentan aunque cambien.
 */
export function motorDe(folder: string, avisar: () => void, ignorar: string[] = []): EstadoMotor | undefined {
  folder = resolve(folder)
  let m = motores.get(clave(folder))
  if (!m) {
    const entrada = entradaDe(folder)
    if (!entrada) return
    m = abrir(folder, entrada)
  }
  m.avisar = avisar
  m.ignorar = ignorar.map((g) => g.toLowerCase())
  m.usado = Date.now()
  return { v: m.v, armando: m.armando, error: m.error, edicion: m.edicion }
}

/**
 * El Inspector guardó `edicion.json` en `folder` (`POST …/edicion`): ese cambio ya lo tiene la página, así que el
 * vigilante no la hace releer. Se llama antes de escribirlo.
 */
export function edicionEscrita(folder: string, texto: string) {
  const m = motores.get(clave(resolve(folder)))
  if (m) m.edicionEscrita = texto
}

/** `public/edicion.json` y el temporal con que lo escribe `guardar()`, en la forma de `clave`. */
const EDICION = /^public\/edicion\.json(\.tmp)?$/

function abrir(folder: string, entrada: string): Motor {
  if (motores.size >= MAX) [...motores.values()].sort((a, b) => a.usado - b.usado)[0].cerrar()
  let timer: ReturnType<typeof setTimeout> | undefined
  let rearmar = false
  const m: Motor = {
    folder,
    entrada,
    v: 0,
    edicion: 0,
    armando: false,
    salidas: new Map(),
    anteriores: new Map(),
    entradas: new Set(),
    desde: 0,
    ignorar: [],
    otraVez: false,
    usado: Date.now(),
    avisar: () => {},
    cerrar
  }
  // Lo que cambia en la carpeta: lo que entra en el video se vuelve a armar; lo de `public/` (imágenes, la voz) solo
  // pide recargar la página, salvo `edicion.json`, que la página relee sin recargar. Se juntan los cambios de un cuarto
  // de segundo. Windows también avisa cuando solo se lee un archivo: lo que no cambió desde la versión que se ve no cuenta.
  let w: ReturnType<typeof watch> | undefined
  // `edicion.json` tiene su propio vigilante, solo de `public/` y sin `recursive`: el recursivo de Node en Linux deja de
  // avisar de un archivo en cuanto se reemplaza, que es como lo escriben `guardar()` y el agente. Lo que avise cualquiera
  // de los dos se relee una vez (`releerEdicion` compara con lo último que vio). Los dos vigilan la carpeta con sus
  // nombres largos (`largo`): con uno corto de Windows, libuv aborta el proceso al primer cambio.
  let wEdicion: ReturnType<typeof watch> | undefined
  let timerEdicion: ReturnType<typeof setTimeout> | undefined
  const cambioEdicion = () => {
    clearTimeout(timerEdicion)
    timerEdicion = setTimeout(() => void releerEdicion(m), 100)
  }
  const vigilarEdicion = () => {
    if (wEdicion) return
    try {
      wEdicion = watch(largo(join(folder, 'public')), (_e, nombre) => {
        if (nombre && EDICION.test(clave(`public/${nombre}`))) cambioEdicion()
      })
      wEdicion.on('error', () => {
        wEdicion?.close()
        wEdicion = undefined
      })
    } catch {
      // Aún no hay `public/`: se vuelve a intentar cuando aparezca.
    }
  }
  vigilarEdicion()
  try {
    w = watch(largo(folder), { recursive: true }, (_e, nombre) => {
      const ruta = clave(nombre ?? '')
      if (!ruta || /(^|\/)(node_modules|\.git)(\/|$)/.test(ruta)) return
      if (ruta.startsWith('public')) vigilarEdicion()
      if (EDICION.test(ruta)) return cambioEdicion()
      const entra = m.entradas.has(ruta) || ruta.startsWith('src/')
      if ((!entra && !ruta.startsWith('public/')) || m.ignorar.some((g) => matchesGlob(ruta, g))) return
      const st = statSync(join(folder, nombre!), { throwIfNoEntry: false })
      if (st && (st.isDirectory() || st.mtimeMs < m.desde)) return
      rearmar ||= entra
      clearTimeout(timer)
      timer = setTimeout(() => {
        timer = undefined
        const todo = rearmar || !m.js
        rearmar = false
        if (todo) return void armar(m)
        m.desde = Date.now()
        m.v = ++version
        m.avisar()
      }, 250)
    })
    w.on('error', cerrar)
  } catch {}
  function cerrar() {
    clearTimeout(timer)
    clearTimeout(timerEdicion)
    w?.close()
    wEdicion?.close()
    m.otraVez = false
    m.avisar = () => {}
    void m.ctx?.then((c) => c.dispose()).catch(() => {})
    if (motores.get(clave(folder)) === m) motores.delete(clave(folder))
  }
  motores.set(clave(folder), m)
  void armar(m)
  void leerEdicion(m).then((texto) => {
    m.edicionVista ??= texto
  })
  return m
}

/** El `public/edicion.json` de un motor tal cual está en el disco (`''` si no está). */
const leerEdicion = (m: Motor) => readFile(join(m.folder, 'public', 'edicion.json'), 'utf8').catch(() => '')

/**
 * Cambió `public/edicion.json`: si no es lo que ya escribió el Inspector (lo cambió el agente, o a mano), `edicion` sube y
 * la interfaz le pide a la página que lo relea, sin recargarla.
 */
async function releerEdicion(m: Motor) {
  const texto = await leerEdicion(m)
  if (motores.get(clave(m.folder)) !== m || texto === m.edicionVista) return
  m.edicionVista = texto
  if (texto === m.edicionEscrita) return
  m.edicion++
  m.avisar()
}

/** El esbuild del proyecto, el mismo con que Remotion arma sus renders: así no hace falta otro. */
const esbuilds = new Map<string, Promise<any>>()
function esbuildDe(folder: string): Promise<any> {
  const main = join(folder, 'node_modules', 'esbuild', 'lib', 'main.js')
  if (!esbuilds.has(main))
    esbuilds.set(
      main,
      import(pathToFileURL(main).href).then((mod) => mod.default ?? mod)
    )
  return esbuilds.get(main)!
}

/**
 * Lo que cambia la página para leer el video: el proyecto importa `remotion` y aquí recibe uno igual, salvo que
 * `registerRoot` y `<Composition>` solo anotan qué video es (`motor-pagina.jsx` lo lee) en vez de abrir el Studio.
 */
const REMOTION = `
export * from 'remotion'
const g = globalThis
export const registerRoot = (raiz) => { g.__hermitRaiz = raiz }
export const Composition = (props) => { (g.__hermitComposiciones ??= []).push(props); return null }
export const Still = (props) => { (g.__hermitComposiciones ??= []).push({ ...props, durationInFrames: 1, fps: 30, still: true }); return null }
export const Folder = ({ children }) => children
`

/** El armado de la página de una carpeta, para volver a correrlo con `rebuild()`. */
async function contexto(m: Motor) {
  const esbuild = await esbuildDe(m.folder)
  const plugin = {
    name: 'hermit-motor',
    setup(b: any) {
      b.onResolve({ filter: /^hermit:raiz$/ }, () => ({ path: m.entrada }))
      // El `remotion` del proyecto pasa por la página; el de las librerías y el de la propia página, no.
      b.onResolve({ filter: /^remotion$/ }, (args: any) =>
        args.namespace === 'hermit' || /[\\/]node_modules[\\/]/.test(args.importer)
          ? undefined
          : { path: 'remotion', namespace: 'hermit' }
      )
      b.onLoad({ filter: /.*/, namespace: 'hermit' }, () => ({
        contents: REMOTION,
        resolveDir: m.folder,
        loader: 'js'
      }))
    }
  }
  // Las imágenes y las fuentes que importa el código van aparte, con su huella en el nombre, como en el render: dentro
  // del script (en base64) lo inflaban y se volvían a bajar con cada versión.
  const archivos = Object.fromEntries(
    ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.woff', '.woff2', '.ttf', '.otf'].map((e) => [e, 'file'])
  )
  return esbuild.context({
    stdin: {
      contents: readFileSync(PAGINA, 'utf8'),
      resolveDir: m.folder,
      sourcefile: 'hermit-motor.jsx',
      loader: 'jsx'
    },
    absWorkingDir: m.folder,
    bundle: true,
    write: false,
    // No se escribe nada (`write: false`): la carpeta solo da nombre a las salidas, que se sirven desde la memoria.
    outdir: join(m.folder, '.hermit-motor'),
    entryNames: 'motor-[hash]',
    assetNames: '[name]-[hash]',
    // Relativa a la página (`…/motor`): las imágenes se piden a `…/motor/<nombre>`.
    publicPath: 'motor',
    metafile: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    jsx: 'automatic',
    loader: archivos,
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
    plugins: [plugin]
  })
}

/** Arma la página. Si ya se está armando, lo vuelve a hacer al acabar, con lo último. */
async function armar(m: Motor) {
  if (motores.get(clave(m.folder)) !== m) return
  if (m.armando) return void (m.otraVez = true)
  m.armando = true
  m.avisar()
  const inicio = Date.now()
  try {
    const pagina = statSync(PAGINA).mtimeMs
    if (m.ctx && m.pagina !== pagina) {
      void m.ctx.then((c) => c.dispose()).catch(() => {})
      m.ctx = undefined
    }
    m.pagina = pagina
    m.ctx ??= contexto(m)
    const r = await (await m.ctx).rebuild()
    if (motores.get(clave(m.folder)) !== m) return
    const salidas = new Map<string, Salida>()
    for (const f of r.outputFiles as { path: string; contents: Uint8Array }[]) {
      const nombre = basename(f.path)
      salidas.set(nombre, {
        tipo: TIPOS[extname(nombre).toLowerCase()] ?? 'application/octet-stream',
        datos: f.contents
      })
    }
    const js = [...salidas.keys()].find((n) => n.endsWith('.js'))
    // Lo mismo de antes (un archivo que se guardó sin cambiar, o que Windows avisa con solo leerlo) no es otra versión:
    // la huella del script incluye la de todo lo que importa.
    const igual = !!js && js === m.js
    if (js && !igual) {
      m.js = js
      m.anteriores = m.salidas
      m.salidas = salidas
    }
    m.entradas = new Set(
      Object.keys(r.metafile.inputs)
        .filter((i) => !i.includes('node_modules') && !i.includes(':'))
        .map(clave)
    )
    m.error = undefined
    m.desde = inicio
    if (!igual) m.v = ++version
  } catch (e: any) {
    // Si ni siquiera empezó (falta algo del proyecto), la próxima vez se intenta desde cero.
    if (!e?.errors) m.ctx = undefined
    // De un error de esbuild, el primero con su archivo y su línea; si no, el mensaje.
    const x = e?.errors?.[0]
    m.error = x ? `${x.location ? `${x.location.file}:${x.location.line}: ` : ''}${x.text}` : String(e?.message ?? e)
  } finally {
    m.armando = false
    if (m.otraVez) {
      m.otraVez = false
      void armar(m)
    } else m.avisar()
  }
}

const TIPOS: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf'
}

/**
 * `GET /api/sessions/<id>/motor`: la página del motor de la carpeta `folder`; `/motor/<nombre>`, lo que armó (su script
 * y las imágenes que importa), que lleva su huella en el nombre y se guarda para siempre. `base` es la ruta desde la que
 * se sirve la carpeta del hilo: de ahí lee la página lo de `public/` (`staticFile`).
 */
export function servirMotor(res: ServerResponse, folder: string, sub: string | undefined, base: string): true {
  const m = motores.get(clave(resolve(folder)))
  if (sub !== undefined) {
    let nombre = sub
    try {
      nombre = decodeURIComponent(sub)
    } catch {}
    const s = m?.salidas.get(nombre) ?? m?.anteriores.get(nombre)
    if (!s) return texto(res, 404, 'text/plain; charset=utf-8', textos('exportar').sinArmar)
    res.writeHead(200, {
      'content-type': s.tipo,
      'cache-control': 'public, max-age=31536000, immutable',
      ...cspAjena(s.tipo, res.req?.headers.host)
    })
    res.end(s.datos)
    return true
  }
  const t = textos('exportar')
  const html = `<!doctype html>
<html lang="${langDe(idioma())}">
<meta charset="utf-8" />
<title>${t.enVivo}</title>
<style>html, body, #raiz { margin: 0; height: 100%; background: #000; overflow: hidden; }</style>
<div id="raiz"></div>
<script>
  window.remotion_staticBase = ${JSON.stringify(`${base}/public`)}
  // Quien apunte aquí una función recibe la edición a mano (\`public/edicion.json\`) en cuanto cambia, sin preguntar
  // (\`motor-pagina.jsx\`).
  window.__hermitEdicion = new Set()
  // La dirección de la ventana de Hermit que la enmarca: solo a ella se le habla y se le oye.
  window.__hermitVentana = document.referrer ? new URL(document.referrer).origin : '*'
  // Lo que dice \`motor-pagina.jsx\` si no hay video, en el idioma de la app.
  window.__hermitTextos = ${enPagina({ sinRegisterRoot: t.sinRegisterRoot, sinComposicion: t.sinComposicion })}
  // Antes que nada: si el video falla al cargar (el código del proyecto corre antes que el de la página), el monitor se
  // entera y se queda con la versión anterior.
  const fallo = (e) => { const m = String(e?.message ?? e ?? 'Error'); if (!/ResizeObserver/.test(m)) parent.postMessage({ vivo: 'error', mensaje: m.slice(0, 400) }, window.__hermitVentana) }
  addEventListener('error', (e) => fallo(e.error ?? e.message))
  addEventListener('unhandledrejection', (e) => fallo(e.reason))
</script>
${m?.js ? `<script src="motor/${m.js}"></script>` : ''}
`
  return texto(res, 200, 'text/html; charset=utf-8', html)
}

/** Unos textos dentro de un `<script>`: con `<` escapado, ninguno lo cierra. */
const enPagina = (suyos: Record<string, string>) => JSON.stringify(suyos).replaceAll('<', '\\u003c')

function texto(res: ServerResponse, status: number, tipo: string, cuerpo: string): true {
  res.writeHead(status, {
    'content-type': tipo,
    'cache-control': 'no-store',
    ...cspAjena(tipo, res.req?.headers.host)
  })
  res.end(cuerpo)
  return true
}

/** Cuántos picos por segundo lleva la onda de un audio. */
const POR_SEGUNDO = 50
const MAX_ONDAS = 32
/** Solo una versión por archivo, en bytes; lo que ya no se mira sale por antigüedad. */
const ondas = new Map<string, { marca: string; picos: Uint8Array }>()
type OndaPendiente = { lectores: Set<ServerResponse>; valor: Promise<Uint8Array | undefined> }
const ondasEnCurso = new Map<string, OndaPendiente>()
let colaOndas: Promise<unknown> = Promise.resolve()

function ondaDe(file: string, marca: string, res: ServerResponse): Promise<Uint8Array | undefined> {
  const guardada = ondas.get(file)
  if (guardada?.marca === marca) {
    ondas.delete(file)
    ondas.set(file, guardada)
    return Promise.resolve(guardada.picos)
  }
  const k = `${file}|${marca}`
  let pedido = ondasEnCurso.get(k)
  if (!pedido) {
    // FFmpeg de uno en uno: abrir un video con muchas pistas no compite con su render por todos los núcleos.
    const nuevo: OndaPendiente = {
      lectores: new Set(),
      valor: colaOndas
        .then(() => (nuevo.lectores.size ? picos(file) : undefined))
        .then((p) => {
          if (p) {
            ondas.delete(file)
            ondas.set(file, { marca, picos: p })
            if (ondas.size > MAX_ONDAS) ondas.delete(ondas.keys().next().value!)
          }
          return p
        })
        .finally(() => ondasEnCurso.delete(k))
    }
    pedido = nuevo
    ondasEnCurso.set(k, pedido)
    colaOndas = pedido.valor.catch(() => {})
  }
  const actual = pedido
  const soltar = () => actual.lectores.delete(res)
  if (!res.destroyed) actual.lectores.add(res)
  res.once('close', soltar)
  return actual.valor.finally(() => {
    soltar()
    res.off('close', soltar)
  })
}

/**
 * `GET /api/sessions/<id>/onda?ruta=…`: la onda de un audio de la carpeta del hilo, para la línea de tiempo: un pico por
 * cada 20 ms, de 0 a 255. FFmpeg trabaja de uno en uno, compartido entre peticiones. La caché conserva 32 archivos en
 * bytes, una versión por archivo; las ondas que esperan sin lectores ya no se calculan.
 */
export async function servirOnda(res: ServerResponse, file: string): Promise<true> {
  const st = statSync(file, { throwIfNoEntry: false })
  if (!st?.isFile())
    return texto(res, 404, 'application/json', JSON.stringify(errorDe(falla(404, 'exportar', 'noExiste'))))
  try {
    const p = await ondaDe(file, `${st.mtimeMs}|${st.size}`, res)
    if (!p || res.destroyed) return true
    // La URL no lleva versión: el archivo puede cambiar mientras se edita el video.
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' })
    res.end(JSON.stringify({ porSegundo: POR_SEGUNDO, picos: Array.from(p) }))
  } catch (e) {
    texto(res, 500, 'application/json', JSON.stringify(errorDe(e)))
  }
  return true
}

async function picos(file: string): Promise<Uint8Array> {
  // Ruta rápida: Rust decodifica en su propio hilo, sin abrir un FFmpeg por audio.
  // Si no está o no reconoce el formato, queda el extractor de FFmpeg de siempre.
  return (await picosAudioNativo(file)) ?? picosFFmpeg(file)
}

function picosFFmpeg(file: string): Promise<Uint8Array> {
  const RATE = 8000
  const cada = RATE / POR_SEGUNDO
  return new Promise((ok, mal) => {
    const p = spawn(
      'ffmpeg',
      ['-v', 'error', '-nostdin', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'],
      { windowsHide: true }
    )
    const out: number[] = []
    let max = 0
    let n = 0
    let resto: Buffer | undefined
    p.stdout.on('data', (d: Buffer) => {
      const b = resto ? Buffer.concat([resto, d]) : d
      const par = b.length - (b.length % 2)
      for (let i = 0; i < par; i += 2) {
        const v = Math.abs(b.readInt16LE(i))
        if (v > max) max = v
        if (++n === cada) {
          // La raíz levanta lo bajo: la voz se ve aunque esté grabada floja.
          out.push(Math.round(Math.sqrt(max / 32768) * 255))
          max = n = 0
        }
      }
      resto = par < b.length ? b.subarray(par) : undefined
    })
    p.on('error', mal)
    p.on('close', (code) =>
      code === 0 ? ok(Uint8Array.from(out)) : mal(falla(500, 'exportar', 'ffmpegSalio', String(code)))
    )
  })
}
