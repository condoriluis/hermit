/**
 * La tira de fotogramas de un bloque de la línea de tiempo, armada con el índice de miniaturas de su fuente
 * (`server/tiras.ts`). El servidor saca el índice una vez; aquí solo se elige qué cuadro va en cada celda, así que un
 * recorte, un cambio de velocidad o un movimiento se ven al momento, sin pedir nada.
 */

/** El índice de una fuente, como lo da `GET /api/recortes/tiras`: un cuadro cada `cada` segundos, `n` en total, en
 *  hojas de `porHoja` cuadros de `ancho`×`alto` px en fila. `listas`: las hojas hechas; `pendientes`: las que faltan y se
 *  están haciendo. `ancho` es 0 mientras no hay ninguna hoja. */
export type IndiceTira = {
  v: string
  cada: number
  n: number
  porHoja: number
  ancho: number
  alto: number
  listas: number[]
  pendientes: number
}

/** Lo que dibuja la tira de un bloque: el índice de su fuente, la URL de cada hoja y qué parte de la fuente muestra el
 *  bloque (sus tramos, como los arma `calcularPosiciones`, al revés o congelado). */
export type Tira = {
  indice: IndiceTira
  url: (hoja: number) => string
  segs: [number, number][]
  reversa?: boolean
  congelarEn?: number
}

/** Una celda de la tira: su sitio en el bloque (px) y el cuadro `k` de la hoja `hoja`, que tiene `m` cuadros. */
export type Celda = { x: number; w: number; hoja: number; k: number; m: number }

/** El segundo de la fuente que se ve a la fracción `f` (0 a 1) del bloque. */
export function segundoDeFuente(tira: Pick<Tira, 'segs' | 'reversa' | 'congelarEn'>, f: number): number {
  if (tira.congelarEn !== undefined) return tira.congelarEn
  const total = tira.segs.reduce((t, [a, b]) => t + b - a, 0)
  let resto = Math.min(1, Math.max(0, tira.reversa ? 1 - f : f)) * total
  for (const [a, b] of tira.segs) {
    if (resto <= b - a) return a + resto
    resto -= b - a
  }
  return tira.segs.at(-1)?.[1] ?? 0
}

/**
 * Las celdas de un bloque de `anchoBloque` px con celdas de `altoCelda` px de alto (y la forma del video), solo las que
 * caen entre `x0` y `x1` (lo visible del bloque). Cada una enseña el cuadro del índice del segundo de su centro; las de
 * hojas que aún no están no salen, y aparecen cuando la hoja llega.
 */
export function celdas(tira: Tira, anchoBloque: number, altoCelda: number, x0: number, x1: number): Celda[] {
  const { indice } = tira
  if (!indice.ancho || !indice.alto || anchoBloque <= 0 || altoCelda <= 0) return []
  const listas = new Set(indice.listas)
  const cw = (altoCelda * indice.ancho) / indice.alto
  const fin = Math.min(anchoBloque, x1)
  const out: Celda[] = []
  for (let i = Math.max(0, Math.floor(x0 / cw)); i * cw < fin; i++) {
    const t = segundoDeFuente(tira, Math.min(anchoBloque, (i + 0.5) * cw) / anchoBloque)
    const j = Math.min(indice.n - 1, Math.max(0, Math.floor(t / indice.cada + 1e-6)))
    const hoja = Math.floor(j / indice.porHoja)
    if (!listas.has(hoja)) continue
    // En píxeles enteros: sin costuras entre celdas.
    const x = Math.round(i * cw)
    out.push({
      x,
      w: Math.round((i + 1) * cw) - x,
      hoja,
      k: j - hoja * indice.porHoja,
      m: Math.min(indice.porHoja, indice.n - hoja * indice.porHoja)
    })
  }
  return out
}
