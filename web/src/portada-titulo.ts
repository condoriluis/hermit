/**
 * El título de la portada desde un cuadro del video (Spec 15.B.2, `skills/video-base/PORTADA.md`): las cuentas del
 * diálogo (`EditorPortada.tsx`), puras, y los tipos de `portada_html.mjs`, el módulo de la skill que arma la página de
 * la portada. Esa página es la misma que captura `portada_sin_ia.mjs` al aplicarla: la vista previa la dibuja en un
 * iframe, y lo que se ve es lo que se exporta.
 */
// @ts-expect-error: un script de la skill, sin tipos (los pone este archivo)
import * as modulo from '../../skills/video-base/scripts/portada_html.mjs'

/** `portada.json`, ya limpio (`normalizarAjustes`). `fuente` es la ruta guardada; el diálogo usa la dirección del servidor. */
export type AjustesPortada = {
  version: 1
  /** El título que propuso el agente; vacío si no hay. */
  propuesto: string
  titulo: string
  /** El segundo del cuadro en la línea de tiempo; `null`, el de siempre (el 40 % del video). */
  t: number | null
  fuente: string | null
  color: string | null
  /** px; `null`, el más grande que cabe. */
  tamano: number | null
  /** De 0 (arriba de la zona) a 1 (abajo). */
  posicion: number
  /** Grosor del contorno, en em. */
  contorno: number
  /** Opacidad de la sombra. */
  sombra: number
  resaltar: string
}

/** La zona del título, en px de la portada. */
export type Zona = { arriba: number; abajo: number; izquierda: number; derecha: number }

/** La página de la portada: `fondo` y `fuente` son direcciones, y los ajustes ya pasados por `opcionesDeAjustes`. */
export const htmlPortada: (o: Record<string, unknown> & { fondo: string; fuente: string | null }) => string =
  modulo.htmlPortada
/** Las opciones de la página para unos ajustes: las mismas que el script saca de sus banderas. */
export const opcionesDeAjustes: (a: AjustesPortada, horizontal: boolean) => Record<string, unknown> =
  modulo.opcionesDeAjustes
/**
 * La letra más grande que cabe (con `fijo`, la que ya trae) y el aire entre renglones que piden las tildes, sobre el
 * documento de la página: la misma cuenta que hace el script. Devuelve px.
 */
export const ajustarTitulo: (doc: Document, fijo?: boolean) => Promise<number> = modulo.ajustarTitulo
export const zonaDe: (horizontal: boolean) => Zona = modulo.zonaDe
export const tamanoDe: (horizontal: boolean) => { w: number; h: number } = modulo.tamanoDe
export const LIMITES: Record<'tamano' | 'posicion' | 'contorno' | 'sombra', [number, number]> = modulo.LIMITES
const DEFECTO: Pick<AjustesPortada, 'tamano' | 'posicion' | 'contorno' | 'sombra' | 'resaltar'> = modulo.DEFECTO

/** Unos ajustes sin nada del agente: sin título y con el aspecto de siempre. */
export const AJUSTES_VACIOS: AjustesPortada = modulo.normalizarAjustes({})

const limitar = (v: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, v))

/**
 * Dónde queda el título si su centro va a la altura `y` (px de la portada): su posición en la zona, de 0 a 1. El bloque
 * mide `alto`; nunca sale de la zona. Si la llena entera, no hay a dónde moverlo: centrado.
 */
export function posicionDesdePuntero(y: number, alto: number, zona: Zona): number {
  const sobra = zona.abajo - zona.arriba - alto
  if (sobra <= 0) return 0.5
  return Math.round(limitar((y - alto / 2 - zona.arriba) / sobra, [0, 1]) * 1000) / 1000
}

/**
 * El tamaño pedido, entre sus límites, y que quepa en la zona: `medida` es el alto del bloque y el ancho de su palabra
 * más ancha, medidos en la vista previa a `medida.px`; si a `px` pasarían del alto o del ancho de la zona, baja a lo que
 * cabe.
 */
export function limitarTamano(
  px: number,
  medida: { px: number; alto: number; palabra?: number } | undefined,
  zona: Zona
): number {
  let v = Math.round(limitar(px, LIMITES.tamano))
  if (medida && medida.px > 0) {
    const cabe = (medido: number | undefined, lado: number) => {
      if (medido && medido > 0 && (medido * v) / medida.px > lado) v = Math.floor((lado * medida.px) / medido)
    }
    cabe(medida.alto, zona.abajo - zona.arriba)
    // Al ancho le deja un 5 %: una palabra justa al borde se parte distinto en la vista y en el render.
    cabe(medida.palabra, (zona.derecha - zona.izquierda) * 0.95)
  }
  return Math.max(LIMITES.tamano[0], v)
}

/** Las palabras del título, con dónde empieza y acaba cada una en el texto. */
export function palabrasDe(titulo: string): { texto: string; desde: number; hasta: number }[] {
  return [...titulo.matchAll(/\S+/g)].map((m) => ({ texto: m[0], desde: m.index, hasta: m.index + m[0].length }))
}

/**
 * Las palabras que pinta `resaltar` (primera y última), buscado como lo busca el script: sin mayúsculas, la primera
 * vez que aparece. `null` si no aparece.
 */
export function rangoResaltado(titulo: string, resaltar: string): [number, number] | null {
  const r = resaltar.trim()
  if (!r) return null
  const i = titulo.toLowerCase().indexOf(r.toLowerCase())
  if (i < 0) return null
  const ps = palabrasDe(titulo)
  const tocadas = ps.map((p, k) => (p.hasta > i && p.desde < i + r.length ? k : -1)).filter((k) => k >= 0)
  return tocadas.length ? [tocadas[0], tocadas[tocadas.length - 1]] : null
}

/** Un clic en la palabra `i`: la resalta, alarga el tramo hasta ella, acorta un extremo o, en medio, se queda sola. */
export function alternarPalabra(rango: [number, number] | null, i: number): [number, number] | null {
  if (!rango) return [i, i]
  const [a, b] = rango
  if (a === b && i === a) return null
  if (i === a) return [a + 1, b]
  if (i === b) return [a, b - 1]
  if (i < a) return [i, b]
  if (i > b) return [a, i]
  return [i, i]
}

/** El texto que se resalta para un tramo de palabras: del principio de la primera al final de la última. */
export function resaltarDe(titulo: string, rango: [number, number] | null): string {
  if (!rango) return ''
  const ps = palabrasDe(titulo)
  const a = ps[rango[0]]
  const b = ps[rango[1]]
  return a && b ? titulo.slice(a.desde, b.hasta) : ''
}

/** El título nuevo; el resaltado sigue solo si todavía aparece. */
export function conTitulo(a: AjustesPortada, titulo: string): AjustesPortada {
  return { ...a, titulo, resaltar: a.resaltar && rangoResaltado(titulo, a.resaltar) ? a.resaltar : '' }
}

/** «Restablecer»: el título del agente con el aspecto de siempre, en el mismo cuadro y con la letra del estilo. */
export function restablecer(a: AjustesPortada): AjustesPortada {
  return { ...a, ...DEFECTO, titulo: a.propuesto }
}

/** El cuadro a `n` cuadros de `t` (1 con las flechas, `fps` con Shift), siempre en un cuadro y dentro del video. */
export function cuadroVecino(t: number, fps: number, n: number, duracion: number): number {
  const ultimo = Math.max(0, Math.ceil(duracion * fps - 1e-6) - 1)
  return limitar(Math.round(t * fps) + n, [0, ultimo]) / fps
}

/**
 * La portada según el formato de salida que el Editor tiene ahora: el GET la trajo con el de entonces, y cambiar de 9:16
 * a 16:9 cambia qué es (portada o miniatura) y su tamaño. Como el servidor, solo `vertical` es vertical; sin formato
 * elegido manda el del servidor.
 */
export function portadaDelFormato<T extends { vertical: boolean }>(info: T | undefined, formato: string | undefined) {
  if (!info || !formato) return info
  const vertical = formato === 'vertical'
  return vertical === info.vertical ? info : { ...info, vertical }
}
