/**
 * El alto de la línea de tiempo frente al monitor, como en un editor de video: un divisor entre los dos que se arrastra
 * (`LineaDeTiempo.tsx`). La imagen conserva su mínimo, aparte de su barra de transporte, y la línea el suyo (la barra, la
 * regla, las filas fijas y una fila más) si le queda sitio; lo que no cabe se desplaza dentro de la línea. Sin alto elegido,
 * la línea mide lo que sus filas, hasta el tope: un proyecto cuyas filas caben se ve igual que siempre.
 */

/** Lo menos que mide la imagen, sin su barra de transporte: esto o su parte del alto libre, lo que sea más. */
export const IMAGEN_MIN = 240
const IMAGEN_PARTE = 0.4
/** Lo que el monitor gasta alrededor de la imagen (su relleno y la barra en una línea), mientras no se ha medido. */
export const MARCO_MONITOR = 74
/** Lo que la línea suma a sus filas: su barra (28 px) con el borde de arriba, y el pie bajo las pistas. */
const BARRA = 29
const PIE = 8
/** Lo menos que mide la línea si no caben los dos: su barra, la regla y un trozo de fila, que se desplaza. */
export const LINEA_MIN = 108

/** Dónde se recuerda el alto elegido en esta computadora. */
export const CLAVE_ALTO = 'hermit-linea-tiempo'

/** `sueltas`: no caben las filas fijas y una más; solo la regla se queda arriba, y Texto y Video se desplazan. */
export type Limites = { min: number; max: number; sueltas: boolean }

/** El alto mínimo de la línea: su barra, las `fijas` primeras filas (regla, Texto, Video) y la fila que les sigue. */
export function altoMinimo(filas: number[], fijas: number): number {
  return BARRA + filas.slice(0, fijas + 1).reduce((s, f) => s + f, 0) + PIE
}

/**
 * Entre qué altos va la línea en un `espacio` (el monitor más la línea). `marco` es lo del monitor que no es imagen: la
 * barra puede ir en dos líneas, y no se le descuenta a la imagen. `minimo`, el de `altoMinimo`.
 */
export function limitesLinea({ espacio, marco, minimo }: { espacio: number; marco: number; minimo: number }): Limites {
  if (!(espacio > 0)) return { min: minimo, max: Number.POSITIVE_INFINITY, sueltas: false }
  const imagen = Math.max(IMAGEN_MIN, espacio * IMAGEN_PARTE)
  const max = Math.max(LINEA_MIN, Math.floor(espacio - marco - imagen))
  const sueltas = max < minimo
  return { min: sueltas ? LINEA_MIN : minimo, max, sueltas }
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

/**
 * El alto de cada pista de audio (issue 140), como en un editor profesional: el borde de abajo de su nombre se arrastra
 * y un doble clic la devuelve a la de por defecto. Cada fila se recuerda aparte, por su clave (`'voz'` o el número de
 * su carril), en esta computadora.
 */

/** Lo menos que mide una pista de audio: lo que medían todas antes. */
export const ALTO_PISTA_MIN = 44
/** Lo que mide sin tocarla: algo más que el mínimo, para leer la onda de un vistazo (su caja pasa de 18 a unos 30 px). */
export const ALTO_PISTA_DEFECTO = 56
/** Lo más que mide. */
export const ALTO_PISTA_MAX = 120

/** Dónde se recuerdan los altos de las pistas de audio en esta computadora. */
export const CLAVE_ALTOS_PISTAS = 'hermit-pistas-audio'

export type AltosPistas = Record<string, number>

const enLimites = (alto: number) => Math.round(Math.min(ALTO_PISTA_MAX, Math.max(ALTO_PISTA_MIN, alto)))

/** El alto de la pista `clave`: el elegido, o el de por defecto. */
export function altoDePista(altos: AltosPistas, clave: string): number {
  return altos[clave] ?? ALTO_PISTA_DEFECTO
}

/** Los altos con el de la pista `clave` cambiado, en px enteros dentro de los límites; `null` la vuelve a la de por defecto. */
export function conAltoDePista(altos: AltosPistas, clave: string, alto: number | null): AltosPistas {
  const { [clave]: _, ...resto } = altos
  return alto === null ? resto : { ...resto, [clave]: enLimites(alto) }
}

/** Los altos recordados (`{ clave: alto }` en JSON): solo los números razonables, cada uno dentro de los límites. */
export function leerAltosPistas(texto: string | null): AltosPistas {
  try {
    const crudo: unknown = JSON.parse(texto ?? 'null')
    if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return {}
    const altos: AltosPistas = {}
    for (const [clave, alto] of Object.entries(crudo))
      if (typeof alto === 'number' && Number.isFinite(alto) && alto > 0) altos[clave] = enLimites(alto)
    return altos
  } catch {
    return {}
  }
}
