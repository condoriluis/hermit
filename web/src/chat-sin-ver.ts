import { partirOpciones } from '../../shared/opciones.ts'
import type { AgentEvent } from '../../shared/types.ts'

/**
 * Lo que el agente dijo con el chat del estudio cerrado, para la marca de su botón. `visto`: cuántos eventos del hilo
 * había la última vez que el chat estuvo a la vista.
 */

/** Un mensaje suyo (no de un subagente) o un turno que se cortó con un error, que el chat explica. */
const dice = (e: AgentEvent) => (e.t === 'text' && !e.parent) || (e.t === 'turn_end' && !e.ok)

/** Dónde empieza la pregunta con respuestas (`<opciones>`) que cierra el hilo y nadie contestó; -1 si no la hay. */
function preguntaAbierta(events: AgentEvent[]): number {
  let id: string | undefined
  let desde = -1
  let texto = ''
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.t === 'user') break
    if (e.t !== 'text' || e.parent) continue
    id ??= e.id
    if (e.id !== id) break
    desde = i
    texto = e.delta + texto
  }
  return partirOpciones(texto).opciones.length ? desde : -1
}

export function chatSinVer(events: AgentEvent[], visto: number): 'pregunta' | 'mensaje' | null {
  for (let i = visto; i < events.length; i++)
    if (dice(events[i])) return preguntaAbierta(events) >= 0 ? 'pregunta' : 'mensaje'
  return null
}

/** Un hilo que se abre con el chat cerrado: lo de antes cuenta como visto, salvo la pregunta que sigue abierta. */
export function vistoAlAbrir(events: AgentEvent[]): number {
  const pregunta = preguntaAbierta(events)
  return pregunta >= 0 ? pregunta : events.length
}
