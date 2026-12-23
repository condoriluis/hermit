// Tipos de estado.mjs (JS para que también lo importe render.mjs, que corre en Node sin TypeScript).

type Palabra = { s: number; e: number }
type Subtitulo = { inicio: number; fin: number; palabras?: Palabra[] }
type Texto = { desde: number; hasta: number; animacion?: string }

export type Estado = {
  /** El subtítulo a la vista (su índice) y sus palabras activas. */
  sub: { i: number; activas: number[] } | null
  /** Los textos a la vista (su índice), con su opacidad y la transformación extra de su animación. */
  textos: { i: number; op: number; extraT: string }[]
}

/** La tabla de medidas en px de video y `em` (copia de `MEDIDAS_SUB` de `shared/subtitulos.ts`). */
export const MEDIDAS: Readonly<Record<'letraAncho' | 'letraAlto' | 'paso' | 'letraMinima' | 'textos' | 'textosMinima' | 'posicionY' | 'margenX' | 'interlineado' | 'subirSlide', number>> & { readonly espaciado: Readonly<Record<string, number>> }

export function estadoDe(props: { subtitulos?: Subtitulo[]; textos?: Texto[] }, frame: number, fps: number): Estado
export function firmaDe(estado: Estado): string
