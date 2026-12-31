import { type Dato, type Dicho, mensaje } from '../../shared/errores'
import { api, ErrorApi } from './api'
import type { Resumen } from './fin-de-turno'
import { emitir } from './senales'
import { textos } from './textos/index'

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

/** Por qué falló, para dejarlo a la vista: con su `clave`, se dice en el idioma de ahora (`enIdioma`). */
export function falloDe(e: unknown): Dicho & { texto: string } {
  const datos = e instanceof ErrorApi ? e.datos?.datos : undefined
  return {
    texto: mensaje(e),
    clave: e instanceof ErrorApi ? e.clave : undefined,
    datos: Array.isArray(datos) ? (datos as Dato[]) : undefined
  }
}

/** Lo que se le escribe al agente para que lo deshaga él, con lo que cambió por su nombre. Lo manda la persona. */
export function mensajeParaDeshacer({ cambio, borrado, mas }: Resumen): string {
  const t = textos('chat')
  const cambiadas = cambio.map((c) => c.texto)
  if (mas) cambiadas.push(t.archivosMas(mas))
  return [
    t.deshazTurno,
    cambiadas.length && t.dejaComoAntes(cambiadas),
    borrado.length && t.recupera(borrado.map((c) => c.texto)),
    t.nadaMas
  ]
    .filter(Boolean)
    .join(' ')
}
