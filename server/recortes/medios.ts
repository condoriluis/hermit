import { existsSync, readdirSync, statSync } from 'node:fs'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { type ImagenEncima, rutaDeFuente, videoQueNombra } from '../../shared/recortes.ts'
import { type ErrorHttp, falla } from '../http.ts'
import { duracionAudio, duracionClip } from '../medios.ts'
import { armadoAMano, clipsDe, escenasDe, rutaDeAhora, terminadosSinMedir } from './fuentes.ts'

/**
 * Los medios de un proyecto del Editor: el archivo que nombra una petición o una acción, comprobado, los audios que ya
 * están en la carpeta y las imágenes que ya no. Este archivo nunca importa `server/recortes.ts`.
 */

/** Solo rutas de archivo locales razonables para audios desprendidos. */
export function rutaSegura(src: string): string | null {
  const s = (src || '').trim()
  if (!s || /[\x00-\x1f]/.test(s)) return null
  // Permitimos rutas absolutas o relativas; el render corre en la carpeta del proyecto.
  // Bloquea URLs remotas.
  if (/^[a-z]+:\/\//i.test(s)) return null
  return s
}

/** El archivo que pide `src`, del proyecto o de uno de sus clips. */
export async function archivoPedido(proyecto: string, url: URL): Promise<{ ruta: string } | ErrorHttp> {
  const segura = rutaSegura(url.searchParams.get('src') ?? '')
  if (!segura) return falla(400, 'exportar', 'rutaInvalida')
  const pedida = resolve(proyecto, rutaDeAhora(proyecto, segura))
  const videos =
    escenasDe(proyecto).length || armadoAMano(proyecto) ? [] : ((await terminadosSinMedir(proyecto))?.fuentes ?? [])
  const ruta = resolve(videoQueNombra(pedida, videos)?.ruta ?? pedida)
  if (ruta.startsWith(resolve(proyecto) + sep) || (await clipsDe(proyecto)).some((c) => resolve(c.ruta) === ruta))
    return { ruta }
  return falla(403, 'exportar', 'fueraDelProyecto')
}

const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'])

/** Los audios que ya están en el proyecto, con su ruta dentro de él. */
export async function audiosDe(proyecto: string): Promise<{ nombre: string; src: string; duracion: number }[]> {
  const out: { nombre: string; src: string; abs: string }[] = []
  for (const sub of ['audio', 'musica', 'voz', 'voces', '']) {
    const dir = sub ? join(proyecto, sub) : proyecto
    if (!existsSync(dir)) continue
    let files: string[] = []
    try {
      files = readdirSync(dir).sort()
    } catch {
      continue
    }
    for (const f of files) {
      const ext = extname(f).toLowerCase()
      if (!AUDIO_EXT.has(ext)) continue
      const abs = join(dir, f)
      try {
        if (!statSync(abs).isFile()) continue
      } catch {
        continue
      }
      out.push({ nombre: basename(f, ext), src: sub ? `${sub}/${f}` : f, abs })
    }
  }
  return Promise.all(out.map(async ({ abs, ...a }) => ({ ...a, duracion: await duracionAudio(abs) })))
}

/**
 * El archivo que nombra un `addMedia`, comprobado: dentro de la carpeta del proyecto (una ruta absoluta de dentro pasa a
 * relativa) y en el disco. Mide los videos y los audios en `largos`, por esa ruta relativa, que devuelve. Lo de fuera del
 * proyecto no entra: copiarlo dentro es cosa del panel Medios (15.I).
 */
export async function medioDelProyecto(
  proyecto: string,
  accion: { medio?: unknown; ruta?: unknown },
  largos: Record<string, number>
): Promise<string> {
  const pedida = typeof accion.ruta === 'string' ? accion.ruta.trim() : ''
  const abs = resolve(proyecto, pedida)
  const relativa = relative(resolve(proyecto), abs)
  const ruta = !pedida || isAbsolute(relativa) ? undefined : rutaDeFuente(relativa)
  // texto-fijo: lo lee el agente, que es quien manda `addMedia`
  if (!ruta) throw new Error(`«${pedida}» no está dentro de la carpeta del proyecto.`)
  // texto-fijo: lo lee el agente
  if (!statSync(abs, { throwIfNoEntry: false })?.isFile()) throw new Error(`«${ruta}» no está en el proyecto.`)
  if (accion.medio === 'video') largos[ruta] = await duracionClip(abs)
  else if (accion.medio === 'audio') largos[ruta] = await duracionAudio(abs)
  return ruta
}

/** Las imágenes encima, con `falta` la que ya no tiene su archivo: el Editor la avisa y el export no sale sin ella. */
export const conFalta = (proyecto: string, imagenes: ImagenEncima[]): (ImagenEncima & { falta?: true })[] =>
  imagenes.map((im) =>
    statSync(join(proyecto, im.src), { throwIfNoEntry: false })?.isFile() ? im : { ...im, falta: true }
  )
