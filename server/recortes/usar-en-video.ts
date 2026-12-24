import { existsSync, readFileSync, statSync } from 'node:fs'
import { open } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, join, relative } from 'node:path'
import { z } from 'zod'
import { NOMBRE_MAXIMO } from '../papelera-imagenes.ts'
import type { VideoParaImagen } from '../../shared/recortes.ts'
import type { Card, SessionMeta } from '../../shared/types.ts'
import { copiarImagenAlProyecto, MAX_IMPORTAR, medirImagen } from '../biblioteca-medios.ts'
import { imagenPieza } from '../etapas.ts'
import { folderOf } from '../carpetas.ts'
import { cuerpo, ErrorHttp, json } from '../http.ts'
import type { Sessions } from '../sessions.ts'
import { apuntarEnviada, imagenesEnviadas, quitarEnviada } from './enviadas.ts'

/**
 * «Usar en video» (Spec 23.7): mandar una imagen de la biblioteca de Imágenes, del estudio o de un chat, a un video del
 * Editor. Se copia al proyecto con la misma copia por contenido del panel Medios y queda en su pestaña Imágenes, en «De
 * este video»; en la línea de tiempo no se pone nada. La imagen de la biblioteca solo se lee.
 *
 *   GET  /api/recortes/enviadas/videos                          → los videos que se abren en el Editor, del más nuevo
 *   GET  /api/recortes/enviadas?sesion=…&video=…                → las de ese video, con su carpeta
 *   POST /api/recortes/enviadas {sesion…, origen, id}           → copia una; `yaEstaba` si ese video ya la tenía
 *   POST /api/recortes/enviadas/quitar {sesion…, src}           → la quita de la lista
 */

const RUTA = '/api/recortes/enviadas'
const ID_ESTUDIO = /^\d{13}-[a-f0-9]{12}$/

/** De qué video: por su hilo, su MP4 o su carpeta, y cuál si la carpeta tiene varios. */
const DONDE = {
  sesion: z.string().optional(),
  ruta: z.string().optional(),
  proyecto: z.string().optional(),
  video: z.string().optional()
}
/** `id`: el de una imagen del estudio, o la ruta de una de un chat, como en la galería. */
const PedidoEnviar = z.object({ ...DONDE, origen: z.enum(['estudio', 'chat']), id: z.string() })
const PedidoQuitar = z.object({ ...DONDE, src: z.string() })

type Donde = { sesion?: string; ruta?: string; proyecto?: string; video?: string }

/** Lo que pone `server/recortes.ts`: qué se abre en el Editor y cómo se encuentra. */
export type Contexto = {
  app: string
  cards: Card[]
  sessions: Sessions
  proyectoDe(donde: Donde): Promise<{ proyecto: string } | null>
  seAbre(carpeta: string): boolean
  /** Los videos de una carpeta con varios; ninguno si es de uno. */
  videosDe(carpeta: string): { nombre: string; ruta: string; t: number }[]
  carpetaDelVideo(carpeta: string, video: string): string
  exportando(proyecto: string): boolean
  avisar(proyecto: string): void
}

const YA_NO = 'Esa imagen ya no está en tu biblioteca.'

/** La extensión de una imagen por sus primeros bytes: las del estudio se llaman todas `.jpg`, también un PNG. */
async function extensionReal(ruta: string): Promise<string> {
  const f = await open(ruta, 'r')
  try {
    const { buffer } = await f.read(Buffer.alloc(4), 0, 4, 0)
    return buffer[0] === 0x89 ? '.png' : buffer.toString('latin1') === 'RIFF' ? '.webp' : '.jpg'
  } finally {
    await f.close()
  }
}

/** El archivo y el nombre de una imagen de la biblioteca; nada si no es una de las que enseña. */
function deLaBiblioteca(c: Contexto, origen: 'estudio' | 'chat', id: string) {
  if (origen === 'chat') {
    const pieza = imagenPieza(c.cards, c.sessions, id)
    return pieza && { ruta: pieza.ruta, nombre: pieza.titulo }
  }
  if (!ID_ESTUDIO.test(id)) return undefined
  const base = join(c.app, 'data', 'imagenes', id)
  if (!existsSync(`${base}.jpg.huella`) || !existsSync(`${base}.jpg`)) return undefined
  try {
    const d = JSON.parse(readFileSync(`${base}.json`, 'utf8')) as { nombre?: string; prompt?: string }
    return { ruta: `${base}.jpg`, nombre: d.nombre || d.prompt || 'Imagen' }
  } catch {
    return undefined
  }
}

async function enviar(c: Contexto, proyecto: string, origen: 'estudio' | 'chat', id: string) {
  const imagen = deLaBiblioteca(c, origen, id)
  if (!imagen) throw new ErrorHttp(404, YA_NO)
  const nombre = imagen.nombre.replace(/\s+/g, ' ').trim().slice(0, NOMBRE_MAXIMO)
  try {
    if (statSync(imagen.ruta).size > MAX_IMPORTAR) throw new ErrorHttp(413, 'Esa imagen pesa más de 100 MB.')
    if (!(await medirImagen(imagen.ruta))) {
      if (!existsSync(imagen.ruta)) throw new ErrorHttp(404, YA_NO)
      throw new ErrorHttp(400, 'Esa imagen está dañada: no se puede usar en un video.')
    }
    const ext = origen === 'estudio' ? await extensionReal(imagen.ruta) : undefined
    const copiar = () => copiarImagenAlProyecto(proyecto, imagen.ruta, nombre, ext)
    const copia = await copiar()
    const nueva = apuntarEnviada(proyecto, basename(copia.src), nombre)
    // Abrir el proyecto justo entre la copia y su apunte la habría limpiado: ya apuntada, se queda.
    if (!existsSync(join(proyecto, copia.src))) await copiar()
    return { imagen: copia, yaEstaba: !nueva }
  } catch (e) {
    // La borraron mientras se copiaba.
    if ((e as NodeJS.ErrnoException).code === 'ENOENT' && !existsSync(imagen.ruta)) throw new ErrorHttp(404, YA_NO)
    throw e
  }
}

const fechaDe = (ruta: string) => statSync(ruta, { throwIfNoEntry: false })?.mtimeMs ?? 0

/**
 * Los videos con hilo que se abren en el Editor, del más reciente al más viejo: solo nombres y fechas, sin medir ningún
 * archivo. Dos hilos de la misma carpeta son un video. Cede el turno cada tanto para no detener el servidor.
 */
async function videos(c: Contexto): Promise<VideoParaImagen[]> {
  const conEditor = new Map(
    c.cards.filter((k) => k.produce === 'video' && k.etapas?.some((e) => e.fase)).map((k) => [k.id, k.title])
  )
  const hilos = new Map<string, SessionMeta>()
  for (const meta of c.sessions.list()) {
    if (!conEditor.has(meta.cardId)) continue
    const carpeta = folderOf(meta)
    if ((hilos.get(carpeta)?.updatedAt ?? 0) < meta.updatedAt) hilos.set(carpeta, meta)
  }
  const lista: VideoParaImagen[] = []
  let n = 0
  for (const [carpeta, meta] of hilos) {
    if (++n % 20 === 0) await new Promise((r) => setImmediate(r))
    try {
      if (!c.seAbre(carpeta)) continue
      const comun = { sesion: meta.id, titulo: meta.title, estilo: conEditor.get(meta.cardId) ?? '' }
      const varios = c.videosDe(carpeta)
      for (const v of varios) {
        const suya = c.carpetaDelVideo(carpeta, v.nombre)
        lista.push({
          ...comun,
          video: v.nombre,
          archivo: relative(carpeta, v.ruta).replaceAll('\\', '/'),
          t: Math.max(v.t, fechaDe(join(suya, 'recortes.json'))),
          exportando: c.exportando(suya)
        })
      }
      if (!varios.length)
        lista.push({
          ...comun,
          t: Math.max(meta.updatedAt, fechaDe(join(carpeta, 'recortes.json'))),
          exportando: c.exportando(carpeta)
        })
    } catch {
      // Una carpeta que no se lee no deja sin lista a las demás.
    }
  }
  return lista.sort((a, b) => b.t - a.t)
}

/** Las rutas de arriba. Devuelve si atendió la petición. */
export async function usarEnVideoApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  c: Contexto
): Promise<boolean> {
  const sub = url.pathname.startsWith(RUTA) ? url.pathname.slice(RUTA.length) : undefined
  const proyectoDe = async (donde: Donde) => {
    const p = await c.proyectoDe(donde)
    if (!p) throw new ErrorHttp(404, 'Ese video ya no está o no se abre en el Editor.')
    return p.proyecto
  }
  if (sub === '/videos' && req.method === 'GET') return json(res, 200, { videos: await videos(c) })
  if (sub === '' && req.method === 'GET') {
    const de = (clave: string) => url.searchParams.get(clave) || undefined
    const proyecto = await proyectoDe({
      sesion: de('sesion'),
      ruta: de('ruta'),
      proyecto: de('proyecto'),
      video: de('video')
    })
    return json(res, 200, { proyecto, imagenes: imagenesEnviadas(proyecto) })
  }
  if (sub === '' && req.method === 'POST') {
    const d = await cuerpo(req, PedidoEnviar)
    const proyecto = await proyectoDe(d)
    const r = await enviar(c, proyecto, d.origen, d.id)
    c.avisar(proyecto)
    return json(res, 200, { ok: true, ...r })
  }
  if (sub === '/quitar' && req.method === 'POST') {
    const d = await cuerpo(req, PedidoQuitar)
    const proyecto = await proyectoDe(d)
    if (!quitarEnviada(proyecto, d.src)) throw new ErrorHttp(404, 'Esa imagen ya no está en este video.')
    c.avisar(proyecto)
    return json(res, 200, { ok: true })
  }
  return false
}
