/** La ventana de crop del formato dentro de la fuente, igual que `ventana()` de `encuadre.py` de
 *  video-base: fuente más ancha que el formato → panea en X con todo el alto; más alta → en Y con
 *  todo el ancho. `maxX`/`maxY` es el recorrido del crop (0 cuando el formato ya cubre la fuente). */
export function ventanaEncuadre(sw: number, sh: number, formato: 'vertical' | 'horizontal') {
  const [dw, dh] = formato === 'vertical' ? [1080, 1920] : [1920, 1080]
  if (sw / sh > dw / dh) {
    const h = sh
    let w = Math.round((h * dw) / dh)
    w -= w % 2
    return { w, h, eje: 'x' as const, maxX: sw - w, maxY: sh - h }
  }
  const w = sw
  let h = Math.round((w * dh) / dw)
  h -= h % 2
  return { w, h, eje: 'y' as const, maxX: sw - w, maxY: sh - h }
}

/** Lo que el reencuadre «quien habla» recuerda por formato: dónde va el crop (esquina sup. izq. en
 *  coordenadas de la fuente), el centro de la cara suavizado y cuándo se actualizó por última vez. */
export interface CaraEnVivo {
  x: number
  y: number
  suave: { x: number; y: number } | null
  /** ms de la última muestra (para el paneo por segundo). */
  t: number
}

/**
 * Una muestra del reencuadre en vivo: la misma regla que `encuadre.trayectoria` de video-base, pero sobre
 * UN frame (el más nuevo del buffer): la cara principal es la de mayor alto, su centro se suaviza (ALFA
 * 0,4), la cámara no se mueve dentro de la zona muerta (22 % de la ventana) y panea a lo sumo 1,2
 * ventanas por segundo. Sin cara, la cámara se queda donde estaba. `ahora` en ms.
 */
export function pasoPersona(
  estado: CaraEnVivo,
  cara: { x: number; y: number } | null,
  sw: number,
  sh: number,
  formato: 'vertical' | 'horizontal',
  ahora: number
): CaraEnVivo {
  const v = ventanaEncuadre(sw, sh, formato)
  const suave = cara
    ? estado.suave
      ? { x: estado.suave.x + 0.4 * (cara.x - estado.suave.x), y: estado.suave.y + 0.4 * (cara.y - estado.suave.y) }
      : { ...cara }
    : estado.suave
  const dt = Math.min(Math.max((ahora - estado.t) / 1000, 0.1), 5)
  const pos = { x: estado.x, y: estado.y }
  const e = v.eje
  const dim = e === 'x' ? v.w : v.h
  const tope = e === 'x' ? v.maxX : v.maxY
  if (suave && tope > 0) {
    const fc = e === 'x' ? suave.x : suave.y
    const rel = fc - (pos[e] + dim / 2)
    if (Math.abs(rel) > dim * 0.22) {
      const objetivo = Math.min(Math.max(fc - dim / 2, 0), tope)
      const vmax = 1.2 * dim
      pos[e] = Math.min(Math.max(pos[e] + Math.min(Math.max(objetivo - pos[e], -vmax * dt), vmax * dt), 0), tope)
    }
  }
  return { x: pos.x, y: pos.y, suave, t: ahora }
}
