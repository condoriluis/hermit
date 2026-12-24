// Tipos de estado.mjs (JS para que también lo importe render.mjs, que corre en Node sin TypeScript).

type Palabra = { t?: string; s: number; e: number }
type Ficha = { t: string; p?: number; pegada?: true }
type Subtitulo = { inicio: number; fin: number; texto?: string; palabras?: Palabra[]; fichas?: Ficha[]; lineas?: number[] }
type Texto = { desde: number; hasta: number; texto?: string; animacion?: string; anim?: ParamsAnim }

/** Lo que un proyecto cambia de una animación (`ParamsAnim` de `shared/subtitulos.ts`). */
export type ParamsAnim = {
  dur?: number
  curva?: string
  rebote?: number
  direccion?: string
  recorrido?: number
  escala?: number
  porPalabra?: number
  letras?: number
  cursor?: boolean
}

/** Una animación resuelta (`animResuelta`): sus medidas, o `legado` en un texto de antes de 22.C2. */
export type Anim = {
  id: string
  legado?: true
  dur: number
  curva: string
  rebote: number
  desde: number
  pico: number
  direccion: string
  recorrido: number
  escala: number
  porPalabra: number
  letras: number
  cursor: boolean
}

/** Una unidad que se anima: cuándo entra y sale, y sus tandas (cada palabra, o la frase en Máquina de escribir). */
export type UnidadAnim = {
  ini: number
  fin: number
  entrada: boolean
  salida: boolean
  tandas: { t0: number; n: number }[]
}

/** Lo que va por pieza en Palabra a palabra (`pal`: opacidad y lo que baja) y en Máquina de escribir. */
export type AnimPiezas = { pal?: [number, number][]; letras?: number[]; cursor?: [number, number] }

/** El punto de una animación: el del bloque (opacidad, escala, lo que baja en `em`) y el de cada pieza. */
export type EstadoAnim = AnimPiezas & { op: number; s: number; dy: number }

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

/** Cómo va un texto: su opacidad, la transformación extra de su animación y lo de cada pieza. */
export type EstadoTexto = { op: number; extraT: string; an?: AnimPiezas }
/** Cómo va la animación de un subtítulo: la opacidad, la transformación extra y lo de cada pieza. */
export type EstadoSubAnim = AnimPiezas & { op: number; t: string }

export type Estado = {
  /** El subtítulo a la vista (su índice), sus palabras activas y su animación. */
  sub: { i: number; activas: number[]; an?: EstadoSubAnim } | null
  /** Los textos a la vista (su índice), con su opacidad y la transformación extra de su animación. */
  textos: ({ i: number } & EstadoTexto)[]
}

/** Una pieza del subtítulo: su texto, lo que va antes (`\n` es un salto de renglón), si es la que suena, su palabra
 *  (`w`) y las letras de ella que van antes (`o`). */
export type PiezaSub = { t: string; antes: '' | ' ' | '\n'; activa: boolean; w: number; o: number }
/** Una pieza de un texto: una palabra con los espacios o saltos que van antes. */
export type PiezaTexto = { t: string; antes: string; w: number; o: number }
/** Una parte de una pieza: lo que se ve, lo que aún no se escribió (`oculta`) o el cursor. */
export type ParteAnim = { t: string; oculta?: true; cursor?: true }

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
    | 'interlineadoTextos'
    | 'subirSlide'
    | 'textosAncho',
    number
  >
> & {
  readonly estilos: Readonly<Record<string, Omit<EstiloSubResuelto, 'id' | 'color' | 'trazoColor'> & { animacion: string }>>
  readonly color: string
  readonly trazoColor: string
  readonly plantillasTexto: Readonly<Record<string, PlantillaTexto>>
}

/** Una plantilla de los textos encima del video (`MEDIDAS_SUB.plantillasTexto`), en px de video. */
export type PlantillaTexto = {
  peso: number
  espaciado: number
  sombraY: number
  sombraDifuso: number
  sombraOpacidad: number
  rellenoX: number
  rellenoY: number
  radio: number
  fondoColor: string
  fondoOpacidad: number
  borde: number
  bordeColor: string
}

export function estadoDe(
  props: {
    subtitulos?: Subtitulo[]
    textos?: Texto[]
    estilo?: { id?: string; activa?: string }
    subEstilo?: { animacion?: string; anim?: ParamsAnim }
  },
  frame: number,
  fps: number
): Estado
export function firmaDe(estado: Estado): string
export function activasDe(sub: Subtitulo, pos: number, estilo?: { activa?: string }): number[]
export function piezasSub(sub: Subtitulo, activas: number[], estilo?: { activa?: string }): PiezaSub[]
export function conAlfa(hex: string, opacidad: number): string
export function anillo(r: number, color: string): string[]
/** Una capa de un subtítulo: el estilo de su envoltorio, el de su texto, el de cada palabra y su opacidad propia. */
export type CapaSub = {
  capa: Estilo
  texto: Estilo
  palabra: (activa: boolean) => Estilo | undefined
  opacidad?: number
}
export function cssSub(
  e: EstiloSubResuelto,
  letra: number,
  familia: string,
  animada?: boolean
): {
  caja: Estilo
  capas: CapaSub[]
}
export function capaAnimada(c: CapaSub, an: { op: number } | null | undefined): Estilo
type TextoCss = { plantilla?: string; color?: string; fondo?: string }
export function tintaTexto(ov: TextoCss, op?: number): Estilo
export function cssTexto(ov: TextoCss, letra: number, familia: string, op?: number): Estilo
export function estiloPiezaTexto(ov: TextoCss, estilo: Estilo | undefined, op?: number): Estilo | undefined

export function curvaAnim(curva: string, u: number): number
export function animResuelta(id: string | undefined, anim?: ParamsAnim | null, texto?: boolean): Anim | null
export function animSubDe(
  subEstilo: { animacion?: string; anim?: ParamsAnim } | undefined,
  estilo: { id?: string } | undefined
): Anim | null
export function durAnim(a: Anim, u: UnidadAnim): number
export function letraEn(a: Anim, t0: number, j: number): number
export function estadoAnim(a: Anim, u: UnidadAnim, t: number): EstadoAnim
export function unidadSub(sub: Subtitulo, pos: number, estilo: { activa?: string } | undefined, piezas: PiezaSub[]): UnidadAnim
export function piezasTexto(ov: Texto, a?: Anim | null): { piezas: PiezaTexto[]; fin: string }
export function unidadTexto(ov: { desde: number; hasta: number }, a: Anim, piezas: PiezaTexto[]): UnidadAnim
export function estadoTexto(ov: Texto, pos: number): EstadoTexto | null
export function estadoSubAnim(
  sub: Subtitulo,
  pos: number,
  estilo: { activa?: string } | undefined,
  a: Anim | null
): EstadoSubAnim | null
export const ESTILO_OCULTO: Estilo
export const ESTILO_CURSOR: Estilo
export function partesPieza(
  p: { t: string; w: number; o: number },
  an: AnimPiezas | undefined
): { estilo: Estilo | undefined; partes: ParteAnim[] }
