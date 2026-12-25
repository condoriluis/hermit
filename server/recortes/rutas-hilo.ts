import { mkdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { z } from 'zod'
import { normalizarFormato, type RecortesDoc } from '../../shared/recortes.ts'
import { type Card, esDeVideo } from '../../shared/types.ts'
import { carpetaDePieza } from '../carpeta-de-pieza.ts'
import { guardar } from '../disco.ts'
import { enPiezas } from '../piezas.ts'
import { folderOf } from '../carpetas.ts'
import { cuerpo, falla, json, responderError } from '../http.ts'
import { permite } from '../permisos.ts'
import type { Sessions } from '../sessions.ts'
import { textos } from '../textos/index.ts'
import { proyectoDe } from './peticion.ts'

/**
 * Las rutas que dan su hilo a un proyecto del Editor: el vacío (`/api/recortes/nuevo`) y el de un video que no lo tiene
 * (`/api/recortes/hilo`). Este archivo nunca importa `server/recortes.ts`.
 */

const PedidoNuevo = z.object({
  cardId: z.string().optional(),
  nombre: z.unknown().optional(),
  formato: z.unknown().optional()
})
const PedidoHilo = z.object({ ruta: z.string().optional(), cardId: z.string().optional() })

export function rutasDeHilo({
  cards,
  sessions,
  modeloDefecto
}: {
  cards: () => Card[]
  sessions: Sessions
  modeloDefecto: () => string
}) {
  // El proyecto vacío (Spec 15.H): el hilo de una card de video y su carpeta, con un `recortes.json` que declara sus
  // fuentes (ninguna) y sus subtítulos (ninguno, hasta que los pidan). Sin mandarle nada al agente, como «Abrir su
  // hilo»: el usuario arma el video en el Editor, y el agente entra solo si le escribe.
  async function crearProyecto(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const d = await cuerpo(req, PedidoNuevo)
    const card = cards().find((c) => c.id === d.cardId)
    if (!card || !esDeVideo(card)) return responderError(res, falla(404, 'exportar', 'cardSinVideos'))
    if (card.soloCreador && !permite('privadas')) return responderError(res, falla(403, 'exportar', 'cardDelCreador'))
    const nombre = typeof d.nombre === 'string' ? d.nombre.trim().slice(0, 80) : ''
    mkdirSync(card.cwd, { recursive: true })
    // La carpeta, como la de cualquier pieza: las palabras de su nombre o, sin nombre, `video-MMDD-HHMM`.
    const carpeta = carpetaDePieza(sessions, card, nombre)
    const titulo = nombre || textos('exportar').videoManual
    const proyecto = join(card.cwd, carpeta)
    mkdirSync(proyecto)
    const doc: RecortesDoc = {
      version: 2,
      clips: {},
      fuentes: [],
      subtitulos: [],
      formato: normalizarFormato({ formato: d.formato }) ?? 'vertical'
    }
    guardar(join(proyecto, 'recortes.json'), JSON.stringify(doc, null, 1))
    const meta = sessions.create({ cardId: card.id, title: titulo, model: modeloDefecto(), cwd: card.cwd, carpeta })
    return (json(res, 200, { id: meta.id, proyecto }), true)
  }

  // «Abrir su hilo»: un video de clips hecho desde otro chat (una frutinovela pedida en «Nuevo estilo») no tiene
  // hilo propio; se le crea uno de su card que ya apunta a la carpeta del proyecto —sin mandar mensaje, así que
  // no gasta agente— y el usuario cae en su pestaña Video con la línea de tiempo y el editor.
  async function abrirHilo(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const d = await cuerpo(req, PedidoHilo)
    const card = cards().find((c) => c.id === d.cardId)
    const video = resolve(d.ruta ?? '')
    if (!card?.etapas?.length || !enPiezas(cards(), video))
      return responderError(res, falla(404, 'exportar', 'videoSinClips'))
    const proyecto = proyectoDe(video)
    const rel = relative(card.cwd, proyecto)
    if (!rel || rel === '..' || isAbsolute(rel) || rel.includes(sep))
      return responderError(res, falla(400, 'exportar', 'fueraDeSuEstilo'))
    const yaEsta = sessions.list().find((s) => s.cardId === card.id && resolve(folderOf(s)) === resolve(proyecto))
    if (yaEsta) return (json(res, 200, { id: yaEsta.id }), true)
    // El chat que lo hizo desde otra card (una frutinovela pedida en «Nuevo estilo») se adopta: pasa a la card del
    // estilo y a la carpeta del proyecto, y amanece con sus pestañas de video. Si no aparece, nace un hilo vacío.
    const aguja = proyecto.replaceAll('/', '\\')
    const donor =
      sessions.buscaEnHistorial(aguja, aguja.replaceAll('\\', '\\\\'), proyecto) ??
      sessions.buscaEnHistorial(basename(proyecto))
    if (donor) {
      sessions.adoptar(donor, { cardId: card.id, cwd: card.cwd, carpeta: rel, title: basename(proyecto) })
      return (json(res, 200, { id: donor }), true)
    }
    const meta = sessions.create({
      cardId: card.id,
      title: basename(proyecto),
      model: modeloDefecto(),
      cwd: card.cwd,
      carpeta: rel
    })
    return (json(res, 200, { id: meta.id }), true)
  }

  return { crearProyecto, abrirHilo }
}
