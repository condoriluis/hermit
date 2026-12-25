import { IDIOMAS, type Idioma } from './idioma.ts'
import { SE_ELIGE, VENTA } from './venta.ts'

/**
 * Los que se pueden elegir (`SE_ELIGE`): el español alargado solo sirve para programar, y no sale de aquí. Aparte de
 * `idioma.ts`, que lo carga casi todo y no mira si la app es la que se vende.
 */
export const IDIOMAS_A_ELEGIR: readonly Idioma[] = SE_ELIGE
  ? IDIOMAS.filter((i) => !VENTA || i !== 'es-419-x-largo')
  : []
