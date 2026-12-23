// Tipos de estado.mjs (JS para que también lo importe render.mjs, que corre en Node sin TypeScript).

type Palabra = { t?: string; s: number; e: number }
type Ficha = { t: string; p?: number; pegada?: true }
type Subtitulo = { inicio: number; fin: number; texto?: string; palabras?: Palabra[]; fichas?: Ficha[]; lineas?: number[] }
type Texto = { desde: number; hasta: number; animacion?: string }

/** El estilo resuelto que se dibuja (`EstiloSub` de `shared/subtitulos.ts`). */
export type EstiloSubResuelto = {
  id: string
  fuente: string
  peso: number
  mayusculas: boolean
  espaciado: number
  color: string
  acento: string
  trazo: number
  trazoColor: string
  sombra: number
  sombraDist: number
  fondo: '' | 'renglon' | 'banda' | 'bloque'
  fondoColor: string
  fondoOpacidad: number
  fondoRadio: number
  activa: 'color' | 'pildora' | 'halo' | 'sola'
  escala: number
}

export type Estado = {
  /** El subtítulo a la vista (su índice) y sus palabras activas. */
  sub: { i: number; activas: number[] } | null
  /** Los textos a la vista (su índice), con su opacidad y la transformación extra de su animación. */
  textos: { i: number; op: number; extraT: string }[]
}

/** Una pieza del subtítulo: su texto, lo que va antes (`\n` es un salto de renglón) y si es la que suena. */
export type PiezaSub = { t: string; antes: '' | ' ' | '\n'; activa: boolean }

type Estilo = Record<string, string | number>

/** La tabla de medidas en px de video y `em` (copia de `MEDIDAS_SUB` de `shared/subtitulos.ts`). */
export const MEDIDAS: Readonly<
  Record<
    | 'letraAncho'
    | 'letraAlto'
    | 'paso'
    | 'letraMinima'
    | 'textos'
    | 'textosMinima'
    | 'posicionY'
    | 'margenX'
    | 'interlineado'
    | 'subirSlide'
    | 'textosAncho',
    number
  >
> & {
  readonly estilos: Readonly<Record<string, Omit<EstiloSubResuelto, 'id' | 'color' | 'trazoColor'>>>
  readonly color: string
  readonly trazoColor: string
}

export function estadoDe(
  props: { subtitulos?: Subtitulo[]; textos?: Texto[]; estilo?: { activa?: string } },
  frame: number,
  fps: number
): Estado
export function firmaDe(estado: Estado): string
export function activasDe(sub: Subtitulo, pos: number, estilo?: { activa?: string }): number[]
export function piezasSub(sub: Subtitulo, activas: number[], estilo?: { activa?: string }): PiezaSub[]
export function conAlfa(hex: string, opacidad: number): string
export function anillo(r: number, color: string): string[]
export function cssSub(
  e: EstiloSubResuelto,
  letra: number,
  familia: string
): {
  caja: Estilo
  capas: { capa: Estilo; texto: Estilo; palabra: (activa: boolean) => Estilo | undefined }[]
}
