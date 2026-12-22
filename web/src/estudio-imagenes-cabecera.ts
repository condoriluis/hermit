/**
 * La cabecera de «Imágenes» (`EstudioImagenes.tsx`) y la cuenta de la sección de los chats (`MisImagenes.tsx`): el total
 * de la biblioteca, cuándo está vacía (entonces se ve la portada con sus dos botones en vez de la fila compacta), el
 * filtro con que empieza la sección de los chats y cuándo se pliega el compositor fijo.
 */
import { IDIOMA } from '../../shared/idioma'
import type { Forma } from './estudio-imagenes-tamano'

export type FiltroForma = 'todas' | Forma
/** La sección de los chats empieza enseñándolas todas, de cualquier forma. */
export const FORMA_INICIAL: FiltroForma = 'todas'

/** «1 imagen», «4 imágenes». */
export const textoImagenes = (n: number) => `${n.toLocaleString(IDIOMA)} ${n === 1 ? 'imagen' : 'imágenes'}`

/** Las del estudio más las de los chats; `undefined` mientras una de las dos no ha llegado. */
export const totalBiblioteca = (estudio: number | undefined, chats: number | undefined) =>
  estudio === undefined || chats === undefined ? undefined : estudio + chats

/** Vacía solo cuando las dos fuentes respondieron sin nada y no hay pedidos en curso. */
export const bibliotecaVacia = (n: { estudio?: number; pedidos: number; chats?: number }) =>
  n.estudio === 0 && n.chats === 0 && n.pedidos === 0

const ADJETIVO: Record<Forma, [string, string]> = {
  vertical: ['vertical', 'verticales'],
  horizontal: ['horizontal', 'horizontales'],
  cuadrada: ['cuadrada', 'cuadradas']
}

/** «1 imagen vertical», «4 imágenes verticales»; con «Todas», solo el número. */
export function cuentaDeForma(n: number, forma: FiltroForma) {
  if (forma === 'todas') return textoImagenes(n)
  return `${textoImagenes(n)} ${ADJETIVO[forma][n === 1 ? 0 : 1]}`
}

/**
 * Si el compositor va plegado tras un scroll a `arriba` px. Se pliega al pasar `umbral` y solo se despliega arriba del
 * todo: al plegarse la página se acorta y el scroll puede retroceder, y con un solo umbral iría y vendría.
 */
export const plegarCompositor = (plegado: boolean, arriba: number, umbral: number) =>
  plegado ? arriba > 0 : arriba > umbral
