import { api } from './api'
import type { Resumen } from './fin-de-turno'
import { emitir } from './senales'

/**
 * «Deshacer» el último turno desde su tarjeta (`FinDeTurno.tsx`): lo que se le pide al servidor
 * (`server/deshacer-turno.ts`), que es quien decide y dice por qué no, y lo que se le escribe al agente cuando no se puede.
 */

export type AccionTurno = 'deshacer' | 'rehacer'

/**
 * Deshace el turno, o lo rehace. La acción va siempre dicha: repetir el pedido, porque no llegó la respuesta, nunca hace lo
 * contrario. Da lo que se puede hacer ahora y, si lo hay, el aviso. Si no se pudo, lanza el motivo.
 */
export async function pedirAlServidor(sessionId: string, turno: number, accion: AccionTurno) {
  const hecho = await api<{ accion: AccionTurno; aviso?: string }>(`/api/sessions/${sessionId}/deshacer-turno`, {
    turno,
    accion
  })
  // El Inspector tiene su copia de la edición a mano: sin releerla, guardaría encima la de antes.
  emitir('edicion', sessionId)
  return hecho
}

const juntas = (cosas: string[]) =>
  cosas.length > 1 ? `${cosas.slice(0, -1).join(', ')} y ${cosas.at(-1)}` : cosas.join('')

/** Lo que se le escribe al agente para que lo deshaga él, con lo que cambió por su nombre. Lo manda la persona. */
export function mensajeParaDeshacer({ cambio, borrado, mas }: Resumen): string {
  const cambiadas = cambio.map((c) => c.texto)
  if (mas) cambiadas.push(mas === 1 ? '1 archivo más' : `${mas} archivos más`)
  return [
    'Deshaz lo que cambiaste en tu último turno.',
    cambiadas.length && `Deja como estaba antes: ${juntas(cambiadas)}.`,
    borrado.length && `Recupera lo que se borró: ${juntas(borrado.map((c) => c.texto))}.`,
    'No toques nada más, ni lo que haya cambiado yo. Si algo no se puede deshacer, dímelo.'
  ]
    .filter(Boolean)
    .join(' ')
}
