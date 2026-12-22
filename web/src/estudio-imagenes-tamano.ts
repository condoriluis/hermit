/**
 * La celda de la galería de Imágenes (`EstudioImagenes.tsx` y `MisImagenes.tsx`): todas iguales y cuadradas, con la
 * imagen entera dentro. Aquí está su ancho mínimo en cada tamaño (pequeño, mediano o grande), el que se recuerda en esta
 * computadora, y la forma que se escribe en su sello, la misma en las dos secciones.
 */

export type TamanoCelda = 'pequeno' | 'mediano' | 'grande'
export const TAMANOS_CELDA: readonly TamanoCelda[] = ['pequeno', 'mediano', 'grande']
/** El ancho mínimo de la columna en píxeles: las columnas se reparten lo que sobra. */
export const CELDA_PX: Record<TamanoCelda, number> = { pequeno: 144, mediano: 200, grande: 280 }
export const NOMBRE_TAMANO: Record<TamanoCelda, string> = {
  pequeno: 'Miniaturas pequeñas',
  mediano: 'Miniaturas medianas',
  grande: 'Miniaturas grandes'
}
export const CLAVE_TAMANO = 'imagenes:tamano'

type Lee = { getItem(clave: string): string | null }
type Escribe = { setItem(clave: string, valor: string): void }

/** Lo que no es uno de los tres tamaños vuelve al mediano. */
export const tamanoDe = (v: unknown): TamanoCelda =>
  TAMANOS_CELDA.includes(v as TamanoCelda) ? (v as TamanoCelda) : 'mediano'

/** El tamaño guardado; sin almacenamiento (o si falla), el mediano. */
export function leerTamano(almacen: Lee | undefined = globalThis.localStorage): TamanoCelda {
  try {
    return tamanoDe(almacen?.getItem(CLAVE_TAMANO))
  } catch {
    return 'mediano'
  }
}

export function guardarTamano(tamano: TamanoCelda, almacen: Escribe | undefined = globalThis.localStorage) {
  try {
    almacen?.setItem(CLAVE_TAMANO, tamano)
  } catch {
    // Sin almacenamiento, el tamaño dura lo que la página.
  }
}

export type Forma = 'vertical' | 'horizontal' | 'cuadrada'
export const NOMBRE_FORMA: Record<Forma, string> = {
  cuadrada: 'Cuadrada',
  vertical: 'Vertical',
  horizontal: 'Horizontal'
}

/** La orientación de una imagen por su tamaño; con menos de un 2 % de diferencia, cuadrada. */
export const formaDe = (ancho: number, alto: number): Forma =>
  alto > ancho * 1.02 ? 'vertical' : ancho > alto * 1.02 ? 'horizontal' : 'cuadrada'

/** La orientación de un formato del estudio («16:9» → horizontal); uno que no se entiende, cuadrada. */
export function formaDeFormato(formato: string): Forma {
  const [a, b] = formato.split(':').map(Number)
  return a > 0 && b > 0 ? formaDe(a, b) : 'cuadrada'
}
