import type { Dicho } from '../errores.ts'
import type { Idioma } from '../idioma.ts'
import type { Model } from './agentes.ts'
import type { Card } from './cards.ts'
import type { VivoEstado, VivoSegmento } from './clips-vivo.ts'
import type { AvanceCorto } from './estudio.ts'
import type { TrabajoYT } from './ideas.ts'
import type { AvisoRedes, RedId, TandaRedes } from './redes.ts'
import type { AgentEvent, FileDraft, SessionMeta } from './sesiones.ts'

/** Lo que el servidor empuja por el WebSocket. */
export type ServerPush =
  | { type: 'events'; sessionId: string; from: number; events: AgentEvent[] }
  | { type: 'draft'; sessionId: string; draft: FileDraft }
  | { type: 'session'; session: SessionMeta }
  | { type: 'removed'; sessionId: string }
  | { type: 'cards'; cards: Card[] }
  /** La app cambió de idioma, en esta ventana o en otra: cada pantalla se vuelve a dibujar y pide otra vez lo suyo. */
  | { type: 'idioma'; idioma: Idioma }
  /** El catálogo de modelos, cuando llega: `/api/state` no lo espera. */
  | { type: 'models'; models: Model[] }
  /** Panel de etapas: cambió algo de la carpeta de un hilo, y su avance se vuelve a pedir. */
  | { type: 'etapas'; sessionId: string }
  /** Barra lateral: el video de un hilo avanzó (o se miró por primera vez). */
  | { type: 'avance'; sessionId: string; avance: AvanceCorto }
  /** Ideas: con `trabajo`, un paso de la investigación; sin él, cambió un archivo de la carpeta del canal. */
  | { type: 'ideas'; canalId: string; trabajo?: TrabajoYT }
  /** Redes: cambió algo de lo programado (va cada vez que se guarda), con lo que pide atención; con `acabo`, al terminar lo que mandaste; con `foto`, cuando llega la foto de una cuenta; con `borrador`, el paso en que va cada página al escribir su post de Facebook. */
  | {
      type: 'redes'
      aviso: AvisoRedes
      acabo?: TandaRedes
      foto?: { red: RedId; cuenta: string; url: string }
      borrador?: { pasos: Record<string, string> }
    }
  /** Comunidad: se publicó algo desde esta computadora fuera de la sección (desde un hilo, o el agente). */
  | { type: 'comunidad' }
  /** Clips en vivo: cambió el estado del live (se conectó, falló, terminó, cerró) o un clip. */
  | { type: 'envivo'; vivo: VivoEstado | null }
  /** Clips en vivo: frases nuevas de la transcripción, desde el índice `desde` de la lista. */
  | { type: 'envivo-texto'; desde: number; segmentos: VivoSegmento[] }
  /** Editor de clips (F6): el agente o el servidor actualizó la línea de tiempo o el estado de render. */
  | {
      type: 'recortes'
      proyecto: string
      evento: 'timeline' | 'render'
      /** La marca de lo guardado, si lo que cambió fue la edición: quien la guardó la reconoce y no vuelve a leer. */
      huella?: string
      /** Su `clave` y sus `datos` dicen `etapa` en otro idioma. */
      estado?: Dicho & { estado: string; progreso?: number; etapa?: string; codigo?: number }
    }
