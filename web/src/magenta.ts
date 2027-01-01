/**
 * Los dibujos que se recortan se piden sobre un magenta liso (FF00FF). Ese fondo es del taller: aquí se quita en la
 * pantalla, mientras el recorte de verdad no está. Trabaja con los bytes RGBA de un lienzo.
 */

/** Cuánto de magenta lleva un punto, de 0 a 255: lo que el rojo y el azul pasan del verde. */
const tinte = (d: Uint8ClampedArray, i: number) => Math.min(d[i], d[i + 2]) - d[i + 1]
/** El fondo, aunque el JPEG lo haya movido un poco. Un morado o un rosa de un dibujo no llega. */
const esMagenta = (d: Uint8ClampedArray, i: number) => d[i + 3] > 0 && tinte(d, i) > 170
/** Con esta parte del borde, es un recorte: el resto puede tocarlo el dibujo (una cuerda, un cuerpo cortado abajo). */
const PARTE_DEL_BORDE = 0.25

/** Qué es lo que rodea al dibujo: su fondo magenta, nada (ya está recortado) o el dibujo mismo, que llena el cuadro. */
export function rodea(d: Uint8ClampedArray, ancho: number, alto: number): 'magenta' | 'nada' | 'dibujo' {
  let magenta = 0
  let nada = 0
  let total = 0
  for (let y = 0; y < alto; y++)
    for (let x = 0; x < ancho; x += y === 0 || y === alto - 1 ? 1 : Math.max(1, ancho - 1)) {
      const i = (y * ancho + x) * 4
      total++
      if (d[i + 3] < 128) nada++
      else if (esMagenta(d, i)) magenta++
    }
  if (magenta > total * PARTE_DEL_BORDE) return 'magenta'
  return nada > total * PARTE_DEL_BORDE ? 'nada' : 'dibujo'
}

/**
 * Deja transparente el magenta, también el que se ve entre las cuerdas. Junto a él, el filo del dibujo viene mezclado: se
 * le quita su parte de magenta, para que no quede un halo rosa. Un morado de dentro del dibujo no se toca.
 */
export function quitarMagenta(d: Uint8ClampedArray, ancho: number, alto: number): void {
  const fondo = new Uint8Array(ancho * alto)
  for (let p = 0; p < fondo.length; p++) if (esMagenta(d, p * 4)) fondo[p] = 1
  const FILO = 3
  const cerca = (x: number, y: number) => {
    for (let b = Math.max(0, y - FILO); b <= Math.min(alto - 1, y + FILO); b++)
      for (let a = Math.max(0, x - FILO); a <= Math.min(ancho - 1, x + FILO); a++) if (fondo[b * ancho + a]) return true
    return false
  }
  for (let y = 0; y < alto; y++)
    for (let x = 0; x < ancho; x++) {
      const p = y * ancho + x
      const i = p * 4
      if (fondo[p]) {
        d[i + 3] = 0
        continue
      }
      const m = tinte(d, i)
      if (m < 12 || !cerca(x, y)) continue
      const queda = 1 - m / 255
      d[i] = (d[i] - m) / queda
      d[i + 1] = d[i + 1] / queda
      d[i + 2] = (d[i + 2] - m) / queda
      d[i + 3] = d[i + 3] * queda
    }
}
