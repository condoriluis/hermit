/**
 * El cabezal del Editor: adónde va el segundo pedido (un clic o un arrastre en la regla, el inicio de un texto, probar
 * una transición) y si lo busca el monitor. Sin React, probado en `editor-teclas.test.ts`; lo usa `irA` de `Editor.tsx`.
 *
 * El monitor (`useMonitor`, `Monitor.tsx`) topa su `ir` en el largo de lo que carga: el MP4 exportado, la vista en vivo
 * de la skill o la composición del motor. En la vista Editor de clips no se ve el monitor sino la vista previa de los
 * clips (`RecortesClip.tsx`), así que el tope es la línea de tiempo: pasarle el segundo al monitor dejaba el cabezal en
 * el largo del último MP4 exportado (issue 136). Solo en los estilos de motor (`post`) la vista previa es la composición
 * en vivo del monitor, que sigue al cabezal con su `ir`.
 */

/** La vista Editor de clips: el largo de su línea de tiempo y si su vista previa es la composición del monitor. */
export type LineaEditor = { total: number; motorEnVivo: boolean }

/** El segundo donde queda el cabezal y si hay que pasárselo al monitor (`m.ir`, que lo topa en lo que carga). */
export type Cabezal = { t: number; monitor: boolean }

/** Adónde va el cabezal pedido en `t`: en la vista Editor (`editor`), dentro de su línea; en las demás, al monitor. */
export function destinoCabezal(t: number, editor?: LineaEditor): Cabezal {
  if (!editor) return { t: Math.max(0, t), monitor: true }
  return { t: Math.min(Math.max(0, t), Math.max(0, editor.total)), monitor: editor.motorEnVivo }
}

/**
 * Si Ctrl+Z y Ctrl+Y son del campo que tiene el foco (`el`) y no de la edición: donde se escribe, el navegador deshace lo
 * escrito, y la edición lo sigue como a cualquier letra. Un deslizador, un color, una casilla o una lista se quedan con
 * el foco al soltarlos y no tienen nada suyo que deshacer.
 */
export function deshaceElCampo(el: { tagName: string; type?: string; isContentEditable?: boolean } | null): boolean {
  if (!el) return false
  if (el.tagName === 'INPUT') return !SIN_ESCRIBIR.includes(el.type ?? 'text')
  return el.tagName === 'TEXTAREA' || !!el.isContentEditable
}
const SIN_ESCRIBIR = ['range', 'color', 'checkbox', 'radio']
