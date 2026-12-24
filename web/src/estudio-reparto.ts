/**
 * Cómo se reparten el ancho del estudio el centro y el chat. Primero cede el chat, hasta su mínimo; si aun así el centro
 * no conserva el suyo, el chat se abre encima. El ancho que eligió el usuario no se toca al cambiar la ventana: se pasa
 * por aquí cada vez, y vuelve entero en cuanto cabe.
 */

export const CENTRO_MIN = 480
export const CHAT_MIN = 320
export const CHAT_MAX = 750
export const CHAT_DEFECTO = 380
/** Lo que se sigue viendo del centro a la izquierda del chat abierto encima. */
const ASOMA = 48

/** `espacio`: el ancho del estudio. `guardado`: el del chat que eligió el usuario. */
export function repartirEstudio(espacio: number, guardado: number): { encima: boolean; chat: number } {
  const querido = Math.min(CHAT_MAX, Math.max(CHAT_MIN, guardado))
  if (espacio - CENTRO_MIN >= CHAT_MIN) return { encima: false, chat: Math.min(querido, espacio - CENTRO_MIN) }
  return { encima: true, chat: Math.min(espacio, Math.max(CHAT_MIN, Math.min(querido, espacio - ASOMA))) }
}

/** El ancho guardado del chat, tal como está en `localStorage`. */
export function anchoRecordado(texto: string | null): number {
  const n = Number(texto)
  return n > 0 && Number.isFinite(n) ? n : CHAT_DEFECTO
}
