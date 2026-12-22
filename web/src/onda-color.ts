/**
 * El color de la onda según su nivel, como en un medidor de picos: cada columna de la onda se lee en dBFS, después del
 * volumen del audio y de sus fundidos, y cae en una de tres bandas. La línea de tiempo (`LineaDeTiempo.tsx`) pinta la
 * banda normal en amarillo (`--warn`), la fuerte en naranja (mezcla de `--warn` y `--bad`) y la de picos en rojo (`--bad`).
 *
 * Un pico de la onda va de 0 a 255 y es la raíz de la amplitud (`picosFFmpeg` en `server/motor.ts` y la onda de Rust):
 * la amplitud es `(pico / 255)²`. Sin `log` por columna: los umbrales se pasan una vez a amplitud.
 */

/**
 * Desde aquí la onda es fuerte. −12 dBFS es la marca habitual de los medidores de picos digitales, donde termina la zona
 * normal y empieza la de advertencia (el margen de −12 a −18 dBFS es el nivel de trabajo de una mezcla).
 */
export const UMBRAL_FUERTE_DBFS = -12
/** Desde aquí la onda roza la saturación: −3 dBFS es donde los medidores encienden el rojo, antes del 0 que recorta. */
export const UMBRAL_PICO_DBFS = -3

export const BANDA_NORMAL = 0
export const BANDA_FUERTE = 1
export const BANDA_PICO = 2
export type Banda = typeof BANDA_NORMAL | typeof BANDA_FUERTE | typeof BANDA_PICO

const AMP_FUERTE = 10 ** (UMBRAL_FUERTE_DBFS / 20)
const AMP_PICO = 10 ** (UMBRAL_PICO_DBFS / 20)

/** La amplitud (0 a 1, o más si el volumen pasa del 100 %) de un pico de la onda con su ganancia. */
function amplitud(pico: number, ganancia: number): number {
  const r = pico / 255
  return r * r * Math.max(0, ganancia)
}

/** El nivel en dBFS de un pico (0 a 255) con la ganancia del audio (volumen × fundido). */
export function dbfsDePico(pico: number, ganancia: number): number {
  const a = amplitud(pico, ganancia)
  return a > 0 ? 20 * Math.log10(a) : Number.NEGATIVE_INFINITY
}

/** La banda de color de un pico (0 a 255) con la ganancia del audio (volumen × fundido). */
export function bandaDeNivel(pico: number, ganancia: number): Banda {
  const a = amplitud(pico, ganancia)
  return a >= AMP_PICO ? BANDA_PICO : a >= AMP_FUERTE ? BANDA_FUERTE : BANDA_NORMAL
}

/**
 * Dónde se dibuja la onda dentro de un audio de la línea de tiempo (issue 140), como en un editor profesional: llena casi
 * todo su alto, bajo la franja de su nombre. Va anclada abajo, no simétrica: el pico es la raíz de la amplitud, sin
 * signo, así que reflejarlo repetiría lo mismo a la mitad de alto, y en un audio de 34 px esa mitad no se lee. Anclada
 * abajo, además, sube con la línea de volumen, que también sube con el nivel.
 */

/** Lo que mide la franja del nombre arriba de cada audio, en px (`--franja-nombre` en `LineaDeTiempo.css`). */
export const FRANJA_NOMBRE = 13
/** El aire entre la onda y la franja, y entre la onda y el borde de abajo, en px. */
export const MARGEN_ONDA = 1
/** Lo menos que mide la onda bajo el nombre; si no cabe, ocupa todo el alto del audio. */
const ONDA_MIN = 10

export type CajaDeOnda = { y: number; alto: number }

/** La caja de la onda en un audio de `alto` px: lo que queda bajo la `franja` del nombre, menos un margen. */
export function cajaDeOnda(alto: number, franja = FRANJA_NOMBRE): CajaDeOnda {
  if (!(alto > 2 * MARGEN_ONDA)) return { y: 0, alto: Math.max(0, alto || 0) }
  const bajoNombre = alto - franja - 2 * MARGEN_ONDA
  if (franja > 0 && bajoNombre >= ONDA_MIN) return { y: franja + MARGEN_ONDA, alto: bajoNombre }
  return { y: MARGEN_ONDA, alto: alto - 2 * MARGEN_ONDA }
}

/**
 * El alto de la columna de un pico (0 a 255) con su ganancia (volumen × fundido) en una caja de `alto` px. La escala es
 * la del servidor, la raíz de la amplitud: 0 dBFS llega al borde de la caja (más, por encima del 100 %, no se sale) y
 * lo callado sigue a la vista. Lo mudo o el silencio dejan una raya de 1 px.
 */
export function altoDePico(pico: number, ganancia: number, alto: number): number {
  const h = (pico / 255) * Math.sqrt(Math.max(0, ganancia)) * alto
  return Math.min(alto, Math.max(1, h))
}
