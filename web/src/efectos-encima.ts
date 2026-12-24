/**
 * Los efectos encima del video en el Editor (Spec 15.K2), sin React: cómo entra, se mueve, se duplica o cambia uno, y qué
 * cuadro de su máscara toca en cada momento. Los dibuja `EfectosEncima.tsx` y los prueba `efectos-encima.test.ts`.
 *
 * Lo que se ve es lo que exporta `unir.py`: la misma máscara (`mascaraDeEfecto`), en el mismo cuadro del video.
 */
import {
  colorDeEfecto,
  DURACION_EFECTO,
  type EfectoEncima,
  MIN_EFECTO,
  normalizarEfectos,
  type ParamsEfecto,
  ritmoDeEfecto,
  type TipoEfecto,
  TOPE_EFECTOS
} from '../../shared/efectos'
import { listaEncima } from './filas-encima'
import type { Medida } from './imagenes-encima'

export const NOMBRES_EFECTO: Record<TipoEfecto, string> = {
  vineta: 'Viñeta',
  cine: 'Barras de cine',
  estelas: 'Estelas',
  barrido: 'Barrido de luz'
}

const lista = listaEncima<EfectoEncima>({ prefijo: 'ef', tope: TOPE_EFECTOS, normalizar: normalizarEfectos })
export const cambiarEfecto = lista.cambiar
export const conCambioEfecto = lista.conCambio
export const moverEfecto = lista.mover
export const duplicarEfecto = lista.duplicar

/** El efecto con esos ajustes cambiados y los demás como estaban. */
export const conParams = (ef: EfectoEncima, params: ParamsEfecto) =>
  lista.conCambio(ef, { params: { ...ef.params, ...params } })

/**
 * Pone un efecto nuevo en el segundo `en` de un video de `largo` segundos, delante de los de su hora. Un efecto no alarga
 * el video: acaba con él, y puesto ya en su final, entra antes, para que se vea. `undefined` si ya no caben más.
 */
export function ponerEfecto(efectos: EfectoEncima[], tipo: TipoEfecto, en: number, largo: number) {
  const dura = DURACION_EFECTO[tipo]
  const desde = en > largo - MIN_EFECTO ? Math.max(0, largo - dura) : en
  return lista.anadir(efectos, { tipo, desde, hasta: Math.min(desde + dura, largo) })
}

/** El tamaño de un lienzo del monitor: el que se ve, en píxeles de la pantalla, sin pasar del `video` exportado. */
export const medidaDeLienzo = (marco: Medida, video: Medida, densidad: number): Medida => ({
  ancho: Math.max(1, Math.min(video.ancho, Math.round(marco.ancho * densidad))),
  alto: Math.max(1, Math.min(video.alto, Math.round(marco.alto * densidad)))
})

/** Lo que decide una máscara: con lo mismo sale la misma, y no se vuelve a dibujar. */
export type CuadroDeEfecto = { t: number; dur: number; color: string }

/**
 * El cuadro del efecto que se ve en el segundo `t` de la salida, o `undefined` si no se ve. Cuenta en cuadros del export
 * (`fps`), como `tramo_encima` de `unir.py`. Si ya no cambia o vuelve a empezar (`ritmoDeEfecto`), es siempre el mismo.
 */
export function cuadroDeEfecto(ef: EfectoEncima, t: number, fps: number): CuadroDeEfecto | undefined {
  const cuadro = Math.floor(t * fps + 1e-4)
  const [desde, hasta] = [ef.desde, ef.hasta].map((s) => Math.ceil(s * fps - 1e-4))
  if (cuadro < desde || cuadro >= hasta) return undefined
  const { cambia, repite } = ritmoDeEfecto(ef.tipo, ef.params)
  const local = Math.max(0, cuadro / fps - ef.desde)
  const suyo = repite ? local % cambia : Math.min(local, cambia)
  return {
    t: Math.round(suyo * 1e6) / 1e6,
    // Solo cuenta en los que cambian hasta el final: alargar una viñeta no la dibuja otra vez.
    dur: cambia === Number.POSITIVE_INFINITY ? ef.hasta - ef.desde : 0,
    color: colorDeEfecto(ef.tipo, ef.params)
  }
}

/** Pinta en `pixeles` (RGBA) el `color` con lo que tapa cada píxel de `mascara`. */
export function pintar(pixeles: Uint8ClampedArray, mascara: Uint8Array, color: string) {
  const n = Number.parseInt(color.slice(1), 16)
  // De una vez los cuatro canales, que en la memoria van al revés: alfa, azul, verde y rojo.
  const rgb = ((n & 255) << 16) | (n & 0xff00) | (n >> 16)
  const palabras = new Uint32Array(pixeles.buffer, pixeles.byteOffset, mascara.length)
  for (let i = 0; i < mascara.length; i++) palabras[i] = rgb | (mascara[i] << 24)
}
