import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { z } from 'zod'
import type { Card } from '../../shared/types.ts'
import { enPiezas } from '../piezas.ts'
import { folderOf } from '../carpetas.ts'
import { ErrorHttp, falla } from '../http.ts'
import type { Sessions } from '../sessions.ts'
import { enEspanol } from '../textos/exportar/de-python.ts'
import { carpetaDelVideo, tieneFuentesProyecto, type VideoTerminado, videosSueltos } from './fuentes.ts'

/**
 * De qué proyecto del Editor habla una petición: lo que dice (`Donde`, en su cuerpo o en su dirección), la card a la que
 * pertenece esa carpeta y, si tiene varios MP4 terminados, la de cuál. Este archivo nunca importa `server/recortes.ts`.
 */

export const DONDE = {
  sesion: z.string().optional(),
  ruta: z.string().optional(),
  proyecto: z.string().optional(),
  /** Cuál de los videos de una carpeta con varios MP4 terminados (`videosSueltos`). */
  video: z.string().optional()
}
export type Donde = z.output<z.ZodObject<typeof DONDE>>

/**
 * El error como lo lee el agente: en español, sea cual sea el idioma de la app, y sin `clave`, que es de la ventana. Lo
 * que no es de esta área se queda como está.
 */
export const paraElAgente = (e: unknown): unknown =>
  e instanceof ErrorHttp && e.clave ? new ErrorHttp(e.status, enEspanol(e.message, e)) : e

/** La carpeta del proyecto de un video: la de `out/` un nivel arriba, o la del propio video. */
export const proyectoDe = (video: string) => {
  let dir = dirname(video)
  if (basename(dir) === 'redes' && basename(dirname(dir)) === 'out') dir = dirname(dir)
  return basename(dir).toLowerCase() === 'out' ? dirname(dir) : dir
}

/** Lee dónde trabaja una petición; el que devuelve lo mira también en su dirección. */
export function dondeDeUrl(url: URL) {
  const q = url.searchParams.get('sesion') ?? ''
  const qr = url.searchParams.get('ruta') ?? ''
  const qp = url.searchParams.get('proyecto') ?? ''
  const qv = url.searchParams.get('video') ?? ''
  /** Dónde trabaja la petición: lo que diga su cuerpo y, lo que no, su dirección. */
  const dondeDe = (d: Donde = {}): Donde => ({
    sesion: d.sesion || q || undefined,
    ruta: d.ruta || qr || undefined,
    proyecto: d.proyecto || qp || undefined,
    video: d.video || qv || undefined
  })
  return dondeDe
}

/** El mismo sitio, como parte de una dirección: las que da la respuesta nombran el proyecto como la petición. */
export const comoConsulta = (donde: Donde) =>
  new URLSearchParams(Object.entries(donde).filter((e): e is [string, string] => !!e[1])).toString()

/** El proyecto de una petición: su carpeta, su card y, si es uno de varios videos, cuál y los que hay. */
export type ProyectoPedido = { proyecto: string; cardId?: string; video?: string; videos?: VideoTerminado[] }

export function proyectosDelEditor({
  cards,
  sessions,
  repartirEdicion
}: {
  cards: () => Card[]
  sessions: Sessions
  /** Reparte lo editado entre los videos de la carpeta, si aún no se hizo (`repartir.ts`). */
  repartirEdicion: (padre: string, videos: VideoTerminado[]) => Promise<void>
}) {
  function cardDeProyecto(proyecto: string): Card | undefined {
    const pAbs = resolve(proyecto)
    return cards().find((c) => {
      if (!c.cwd) return false
      const rel = relative(resolve(c.cwd), pAbs)
      return !!rel && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
    })
  }

  /** La carpeta pedida, con su card: por `sesion` (hilo), `ruta` (MP4) o `proyecto` (dentro de una card). */
  function carpetaPedida({ sesion, ruta, proyecto }: Donde): { proyecto: string; cardId?: string } | null {
    if (sesion) {
      const meta = sessions.meta(sesion)
      if (!meta) return null
      const proyecto = folderOf(meta)
      return tieneFuentesProyecto(proyecto) ? { proyecto, cardId: meta.cardId } : null
    }
    if (proyecto) {
      const abs = resolve(proyecto)
      const card = cardDeProyecto(abs)
      if (!card || !tieneFuentesProyecto(abs)) return null
      return { proyecto: abs, cardId: card.id }
    }
    const video = resolve(ruta ?? '')
    if (!enPiezas(cards(), video)) return null
    const py = proyectoDe(video)
    return { proyecto: py, cardId: cardDeProyecto(py)?.id }
  }

  /**
   * El proyecto del Editor que pide una petición. En una carpeta con varios videos, la del que diga `video` (o su MP4 en
   * `ruta`, o su carpeta en `proyecto`): el que se pide se busca entre los que hay, y nunca forma una ruta. Sin decirlo,
   * con `elPrimero` se abre el primero, y si no, 409 con sus nombres; uno que no está, 404 con los que quedan.
   */
  async function proyectoDePeticion(
    donde: Donde,
    elPrimero = false
  ): Promise<{ proyecto: string; cardId?: string; video?: string; videos?: VideoTerminado[] } | null> {
    const p = carpetaPedida(donde)
    if (!p) return null
    const deUno = basename(dirname(p.proyecto)) === 'editor' && !!cardDeProyecto(dirname(dirname(p.proyecto)))
    const padre = deUno ? dirname(dirname(p.proyecto)) : p.proyecto
    const videos = videosSueltos(padre)
    const porRuta = !donde.sesion && !donde.proyecto && donde.ruta ? resolve(donde.ruta) : undefined
    const pedido =
      donde.video ||
      (deUno ? basename(p.proyecto) : undefined) ||
      videos.find((v) => porRuta && resolve(v.ruta) === porRuta)?.nombre
    if (!videos.length && !pedido) return p
    const nombres = videos.map((v) => v.nombre)
    if (!pedido && videos.length > 1 && !elPrimero) throw falla(409, 'exportar', 'variosVideos', videos.length, nombres)
    const video = pedido ? videos.find((v) => v.nombre === pedido) : videos[0]
    if (!video)
      throw videos.length
        ? falla(404, 'exportar', 'sinEseVideo', String(pedido), nombres)
        : falla(404, 'exportar', 'videoSobra', String(pedido))
    await repartirEdicion(padre, videos)
    return { proyecto: carpetaDelVideo(padre, video.nombre), cardId: p.cardId, video: video.nombre, videos }
  }

  return { cardDeProyecto, proyectoDePeticion }
}
