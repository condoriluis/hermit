/**
 * El alto de la línea de tiempo frente al monitor, como en un editor de video: un divisor entre los dos que se arrastra
 * (`LineaDeTiempo.tsx`). El monitor conserva su mínimo (la imagen y la barra de transporte entera) y la línea el suyo
 * (la barra, la regla, las filas fijas y una fila más); lo que no cabe se desplaza dentro de la línea. Sin alto elegido,
 * la línea mide lo que sus filas, hasta el tope: un proyecto cuyas filas caben se ve igual que siempre.
 */

/** Lo menos que mide el monitor: la imagen y la barra de transporte entera, aunque esta se parta en dos líneas. */
export const MONITOR_MIN = 280
/** Lo que la línea suma a sus filas: su barra (28 px) con el borde de arriba, y el pie bajo las pistas. */
const BARRA = 29
const PIE = 8

/** Dónde se recuerda el alto elegido en esta computadora. */
export const CLAVE_ALTO = 'hermit-linea-tiempo'

export type Limites = { min: number; max: number }

/** El alto mínimo de la línea: su barra, las `fijas` primeras filas (regla, Texto, Video) y la fila que les sigue. */
export function altoMinimo(filas: number[], fijas: number): number {
  return BARRA + filas.slice(0, fijas + 1).reduce((s, f) => s + f, 0) + PIE
}

/** Entre qué altos va la línea en un `espacio` (el monitor más la línea). Si no caben los dos mínimos, gana el suyo. */
export function limitesLinea({ espacio, minimo }: { espacio: number; minimo: number }): Limites {
  if (!(espacio > 0)) return { min: minimo, max: Number.POSITIVE_INFINITY }
  return { min: minimo, max: Math.max(minimo, espacio - MONITOR_MIN) }
}

/** El alto elegido con el divisor, en píxeles enteros dentro de los límites. */
export function altoElegido(alto: number, l: Limites): number {
  return Math.round(Math.min(l.max, Math.max(l.min, alto)))
}

/** El alto recordado (`{ alto }` en JSON), o `null`: automático, la línea mide lo que sus filas. */
export function leerAlto(texto: string | null): number | null {
  try {
    const alto = (JSON.parse(texto ?? 'null') as { alto?: unknown } | null)?.alto
    return typeof alto === 'number' && alto > 0 && alto < 10_000 ? alto : null
  } catch {
    return null
  }
}

/**
 * Arrastrando algo sobre las pistas (un medio del panel o un audio a otra fila), lo que se desplazan en un paso: hacia
 * abajo junto al borde de abajo de la vista, hacia arriba justo bajo las filas fijas. Así se llega a una fila que no
 * se ve. `vista` es la de las pistas en la pantalla; `fijo`, lo que miden sus filas fijas.
 */
export function pasoEnBorde(y: number, vista: { arriba: number; abajo: number; fijo: number }): number {
  if (y > vista.abajo - 28) return 10
  const bajoFijas = vista.arriba + vista.fijo
  if (y > bajoFijas && y < bajoFijas + 20) return -10
  return 0
}
/** Cada cuánto se repite el paso mientras el puntero sigue quieto junto al borde: lo que tarda el navegador entre dos
 *  `dragover` al soltar un medio. */
export const PASO_BORDE_MS = 50
