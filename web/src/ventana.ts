/**
 * Los cortes de la interfaz: los únicos que hay (lo comprueba `ventana.test.ts`). En CSS no se pueden leer de aquí
 * (`@media` no admite variables): se escriben con estos números, que explica `tokens.css`.
 */

/** La ventana, para su marco (`@media`): estrecha por debajo de 1200, ancha desde 1920 y baja por debajo de 760. */
export const VENTANA = { estrecha: 1200, ancha: 1920, baja: 760 } as const
/** Lo de dentro de una página, por el ancho de su sitio (`@container`). */
export const CONTENEDOR = [480, 720, 960] as const

/** Una ventana estrecha, para `matchMedia`. Cuenta en píxeles de la interfaz: con más zoom, la misma ventana mide menos. */
export const ESTRECHA = `(width < ${VENTANA.estrecha}px)`
/** Una ventana baja, para `matchMedia`. */
export const BAJA = `(height < ${VENTANA.baja}px)`

/**
 * Lo que eligió el usuario a mano (en localStorage), por separado en una ventana estrecha y en una que no lo es: abrir la
 * barra en la estrecha no la deja abierta para siempre en la otra, ni al revés. Sin elegir, decide el ancho.
 */
export type Plegado = { ancha?: boolean; estrecha?: boolean }

/** `asomada`: la barra se abrió sola un momento (buscar, renombrar) y volverá a como estaba, sin guardar nada. */
export type EstadoBarra = { elegido: Plegado; estrecha: boolean; asomada: boolean }

const segunVentana = ({ elegido, estrecha }: EstadoBarra) =>
  estrecha ? (elegido.estrecha ?? true) : (elegido.ancha ?? false)

/** Si la barra lateral va plegada. */
export const estaPlegada = (b: EstadoBarra) => !b.asomada && segunVentana(b)

/** Lo que queda elegido al plegarla o desplegarla a mano. Volver a plegar la que solo se asomaba no elige nada nuevo. */
export function alElegir(b: EstadoBarra, plegada: boolean): Plegado {
  if (plegada === segunVentana(b)) return b.elegido
  return { ...b.elegido, [b.estrecha ? 'estrecha' : 'ancha']: plegada }
}
