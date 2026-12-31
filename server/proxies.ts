/**
 * Los proxies del Editor (Spec 14, fase C): una copia ligera de cada fuente para la vista previa. Las fuentes son H.264
 * o HEVC con un cuadro clave cada ~250 (`unir.py`): ir a un segundo puede decodificar ocho antes de enseñar nada. El
 * proxy tiene el lado mayor a 960 px como mucho (540×960 en vertical), un cuadro clave cada 10 y nada que haga lento
 * decodificarlo (`-tune fastdecode`): buscar un cuadro tarda unos milisegundos. Es H.264 con AAC en MP4, lo que el
 * Chromium de Electron reproduce en Windows, Mac y Linux.
 *
 * Solo lo usa la vista previa: el export (`unir.py`) recibe del servidor las rutas de las fuentes, nunca un proxy.
 * Mientras un proxy no está, la vista previa usa la fuente.
 *
 *   GET /api/recortes/proxies?<proyecto>  → `{ proxies: { <ruta de la fuente>: <url del proxy> }, faltan }`; pone en
 *                                           la fila los que no están
 *   GET /api/recortes/proxy?<proyecto>&v=<clave> → el proxy, con caché larga (la clave cambia si cambia la fuente)
 *
 * Se hacen en segundo plano, de uno en uno para todo el servidor (`fila`) y con prioridad baja: FFmpeg ocupa todos los
 * núcleos y la vista previa no debe esperarlo. La clave es la ruta, el tamaño y la fecha de la fuente, más la receta
 * (`RECETA`). Viven en `revision/proxies/` del proyecto, nunca en el repo. Al pedir la lista se borran los que ya no
 * son de ninguna fuente del proyecto (la fuente cambió o ya no está); los de un proyecto que no se vuelve a abrir se
 * quedan en su carpeta y se van con ella.
 */
import { type ChildProcess, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { availableParallelism, constants, setPriority } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { servir } from './servir.ts'
import { falla, json, responderError } from './http.ts'
import { fila } from './medios.ts'

/** Cambia si cambia `argsProxy`: los proxies hechos con la receta anterior se rehacen y los viejos se borran. */
export const RECETA = 1
/** El lado mayor del proxy, en px: 540×960 en vertical, 960×540 en horizontal. Una fuente más chica no se agranda. */
export const LADO = 960
/** Un cuadro clave cada tantos: buscar un cuadro decodifica 10 como mucho (un tercio de segundo a 30 cuadros). */
export const GOP = 10

/** Lo que FFmpeg recibe para hacer el proxy de `entrada` en `salida` (MP4 aunque el nombre no lo diga). */
export function argsProxy(entrada: string, salida: string, hilos = 0): string[] {
  return [
    ...['-nostdin', '-y', '-v', 'error', '-i', entrada],
    // El primer video y, si hay, el primer audio: la vista previa suena con el audio del clip.
    ...['-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn'],
    ...[
      '-vf',
      `scale=w='min(${LADO},iw)':h='min(${LADO},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`
    ],
    ...['-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'fastdecode', '-crf', '26', '-pix_fmt', 'yuv420p'],
    ...['-g', String(GOP), '-bf', '0', ...(hilos > 0 ? ['-threads', String(hilos)] : [])],
    ...['-c:a', 'aac', '-b:a', '128k'],
    // El índice al principio: el navegador empieza a reproducir sin bajar el final del archivo.
    ...['-movflags', '+faststart', '-f', 'mp4', salida]
  ]
}

/** La clave del proxy de una fuente: su ruta, tamaño y fecha, y la receta. 16 cifras hexadecimales. */
export function claveProxy(ruta: string, tamano: number, mtimeMs: number): string {
  return createHash('sha1')
    .update([RECETA, resolve(ruta), tamano, mtimeMs].join('\n'))
    .digest('hex')
    .slice(0, 16)
}

export const carpetaProxies = (proyecto: string) => join(proyecto, 'revision', 'proxies')

/** Uno a la vez en todo el servidor: cada FFmpeg ya usa varios núcleos. */
const turnos = fila(1)
/** Los que están en la fila o haciéndose, por archivo de destino: dos peticiones no lo hacen dos veces. */
const haciendo = new Map<string, Promise<boolean>>()
/** Los que FFmpeg no pudo hacer (sin libx264, fuente rota): no se reintentan hasta que cambie la fuente o el servidor. */
const fallaron = new Set<string>()
/** Los FFmpeg en marcha: se cierran con el servidor, para no dejar uno escribiendo un proxy que nadie verá. */
const vivos = new Set<ChildProcess>()
let cierreAtado = false

/** FFmpeg con la mitad de los núcleos: la otra mitad queda para la interfaz y la vista previa. */
const HILOS = Math.max(1, Math.floor(availableParallelism() / 2))

function correr(args: string[]): Promise<boolean> {
  if (!cierreAtado) {
    cierreAtado = true
    process.once('exit', () => {
      for (const p of vivos) p.kill()
    })
  }
  return new Promise((listo) => {
    const p = spawn('ffmpeg', args, { windowsHide: true, stdio: 'ignore' })
    vivos.add(p)
    // Prioridad baja en los tres sistemas (en Windows, «por debajo de lo normal»): es trabajo de fondo.
    try {
      if (p.pid) setPriority(p.pid, constants.priority.PRIORITY_BELOW_NORMAL)
    } catch {}
    p.on('error', () => {
      vivos.delete(p)
      listo(false)
    })
    p.on('close', (codigo) => {
      vivos.delete(p)
      listo(codigo === 0)
    })
  })
}

/** Hace el proxy de `fuente` en `archivo`: primero en un `.parte`, que solo pasa a su nombre si salió entero. */
function hacer(fuente: string, archivo: string, tamano: number, mtimeMs: number): Promise<boolean> {
  const ya = haciendo.get(archivo)
  if (ya) return ya
  const parte = `${archivo}.parte`
  const trabajo = turnos(async () => {
    await mkdir(dirname(archivo), { recursive: true })
    // Sin memoria, `spawn` no avisa con `error`: falla ahí mismo. Es otro proxy que no salió.
    let ok = await correr(argsProxy(fuente, parte, HILOS)).catch(() => false)
    // Si la fuente cambió mientras tanto, lo hecho no es de esta clave: se tira, y la próxima lista pide el nuevo.
    const st = await stat(fuente).catch(() => undefined)
    if (ok && (st?.size !== tamano || st.mtimeMs !== mtimeMs)) ok = false
    else if (!ok) fallaron.add(archivo)
    if (ok) await rename(parte, archivo).catch(() => (ok = false))
    if (!ok) await rm(parte, { force: true }).catch(() => {})
    return ok
  }).finally(() => haciendo.delete(archivo))
  haciendo.set(archivo, trabajo)
  return trabajo
}

const esArchivo = (s: { isFile(): boolean }) => s.isFile()

export type EstadoProxy = { estado: 'listo'; clave: string } | { estado: 'haciendo' | 'sin'; clave?: string }

/** Si el proxy de `fuente` ya está; si no, lo pone en la fila (`haciendo`), salvo que no se pueda hacer (`sin`). */
export async function proxyDe(proyecto: string, fuente: string): Promise<EstadoProxy> {
  const st = await stat(fuente).catch(() => undefined)
  if (!st?.isFile()) return { estado: 'sin' }
  const clave = claveProxy(fuente, st.size, st.mtimeMs)
  const archivo = join(carpetaProxies(proyecto), `${clave}.mp4`)
  if (haciendo.has(archivo)) return { estado: 'haciendo', clave }
  if (await stat(archivo).then(esArchivo, () => false)) return { estado: 'listo', clave }
  if (fallaron.has(archivo)) return { estado: 'sin', clave }
  void hacer(fuente, archivo, st.size, st.mtimeMs)
  return { estado: 'haciendo', clave }
}

/** Borra de `revision/proxies/` lo que no es de `claves` ni se está haciendo: proxies de fuentes que ya no están. */
async function limpiar(proyecto: string, claves: Set<string>): Promise<void> {
  const dir = carpetaProxies(proyecto)
  const nombres = await readdir(dir).catch(() => [] as string[])
  await Promise.all(
    nombres
      .filter((n) => {
        const clave = n.replace(/\.mp4(\.parte)?$/, '')
        return !claves.has(clave) && !haciendo.has(join(dir, `${clave}.mp4`))
      })
      .map((n) => rm(join(dir, n), { force: true }).catch(() => {}))
  )
}

/** Atiende las dos rutas de los proxies de `proyecto`, cuyas fuentes da `fuentes`. Devuelve si la ruta era suya. */
export async function proxiesApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  proyecto: string,
  fuentes: () => Promise<{ ruta: string }[]>
): Promise<boolean> {
  if (url.pathname === '/api/recortes/proxy') {
    const v = url.searchParams.get('v') ?? ''
    if (!/^[0-9a-f]{16}$/.test(v)) return responderError(res, falla(400, 'exportar', 'sinProxy'))
    // Caché larga: la clave cambia con la fuente, así que la URL de un proxy siempre trae lo mismo.
    return servir(req, res, join(carpetaProxies(proyecto), `${v}.mp4`))
  }
  if (url.pathname !== '/api/recortes/proxies') return false
  const lista = await fuentes()
  const estados = await Promise.all(lista.map((f) => proxyDe(proyecto, f.ruta)))
  await limpiar(proyecto, new Set(estados.flatMap((e) => (e.clave ? [e.clave] : []))))
  // La URL de cada proxy nombra el proyecto igual que esta petición (hilo, video o carpeta).
  const donde = new URLSearchParams(
    ['sesion', 'ruta', 'proyecto', 'video'].flatMap((k) => {
      const valor = url.searchParams.get(k)
      return valor ? [[k, valor]] : []
    })
  )
  const proxies: Record<string, string> = {}
  lista.forEach((f, i) => {
    const e = estados[i]
    if (e.estado === 'listo') proxies[f.ruta.replaceAll('\\', '/')] = `/api/recortes/proxy?${donde}&v=${e.clave}`
  })
  return json(res, 200, { proxies, faltan: estados.filter((e) => e.estado === 'haciendo').length })
}
