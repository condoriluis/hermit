/**
 * Cómo se reparten el ancho del estudio el centro y el chat. Primero cede el chat, hasta su mínimo; si aun así el centro
 * no conserva el suyo, el chat se abre encima. El ancho que eligió el usuario no se toca al cambiar la ventana: se pasa
 * por aquí cada vez, y vuelve entero en cuanto cabe.
 *
 * En la vista Editor el chat va siempre encima, quepa o no al lado: el Editor no cambia de ancho al abrirlo.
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

/** Entre qué anchos se mueve el chat en ese estudio: los mismos con el ratón y con el teclado. */
export const limitesDelChat = (espacio: number) => ({
  min: repartirEstudio(espacio, 0).chat,
  max: repartirEstudio(espacio, CHAT_MAX).chat
})

/** Lo que mueve cada flecha del separador, y con Mayús. */
const PASO = 16
const PASO_GRANDE = 64

/**
 * El ancho del chat tras una tecla en su separador, o `undefined` si la tecla no es suya. La flecha lleva el separador
 * hacia donde apunta: con el chat a la derecha, la izquierda lo ensancha. Inicio y Fin, a sus límites.
 */
export function anchoConTecla(
  { key, shiftKey }: { key: string; shiftKey: boolean },
  chat: number,
  espacio: number,
  lado: LadoChat
): number | undefined {
  const { min, max } = limitesDelChat(espacio)
  if (key === 'Home') return min
  if (key === 'End') return max
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return undefined
  const ensancha = (key === 'ArrowLeft') === (lado === 'derecha')
  return repartirEstudio(espacio, chat + (shiftKey ? PASO_GRANDE : PASO) * (ensancha ? 1 : -1)).chat
}

/** El ancho guardado del chat, tal como está en `localStorage`. */
export function anchoRecordado(texto: string | null): number {
  const n = Number(texto)
  return n > 0 && Number.isFinite(n) ? n : CHAT_DEFECTO
}

/** Cómo va el chat: al lado del centro, encima porque no caben los dos, o encima del Editor. */
export type ModoChat = 'lado' | 'encima' | 'editor'
export const modoDelChat = (encima: boolean, enEditor: boolean): ModoChat =>
  enEditor ? 'editor' : encima ? 'encima' : 'lado'

/** De qué lado del Editor se abre: a la derecha tapa el Inspector y «Exportar»; a la izquierda, los Medios. */
export type LadoChat = 'izquierda' | 'derecha'

/** Dónde se guarda, en `localStorage`, si el chat quedó abierto en cada modo, y de qué lado del Editor. */
export const CLAVE_CHAT = {
  lado: 'hermit-estudio-chat-colapsado',
  editor: 'hermit-estudio-chat-editor',
  ladoEditor: 'hermit-estudio-chat-editor-lado'
}

/** Lo que eligió el usuario en cada modo. Al lado empieza abierto; encima, cerrado. `leer`: el texto guardado. */
export const chatRecordado = (leer: (clave: string) => string | null) => ({
  lado: leer(CLAVE_CHAT.lado) !== 'true',
  // Encima porque no caben: solo se abre a mano, y no se recuerda.
  encima: false,
  editor: leer(CLAVE_CHAT.editor) === 'abierto',
  ladoEditor: (leer(CLAVE_CHAT.ladoEditor) === 'izquierda' ? 'izquierda' : 'derecha') as LadoChat
})
