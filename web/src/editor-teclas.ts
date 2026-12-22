/**
 * El cabezal del Editor: adónde va el segundo pedido (un clic o un arrastre en la regla, el inicio de un texto, probar
 * una transición) y si lo busca el monitor. Sin React; lo usa `irA` de `Editor.tsx`.
 *
 * El monitor (`useMonitor`, `Monitor.tsx`) topa su `ir` en el largo de lo que carga: el MP4 exportado, la vista en vivo
 * de la skill o la composición del motor.
 */

/** La vista Editor de clips: el largo de su línea de tiempo y si su vista previa es la composición del monitor. */
export type LineaEditor = { total: number; motorEnVivo: boolean }

/** El segundo donde queda el cabezal y si hay que pasárselo al monitor (`m.ir`, que lo topa en lo que carga). */
export type Cabezal = { t: number; monitor: boolean }

/** Adónde va el cabezal pedido en `t`: todo segundo va al monitor, también en la vista Editor (`editor`). */
export function destinoCabezal(t: number, _editor?: LineaEditor): Cabezal {
  return { t, monitor: true }
}
