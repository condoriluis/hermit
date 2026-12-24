/**
 * Qué se dibuja en cada columna de la onda de un audio de la línea de tiempo (`OndaClip` en `LineaDeTiempo.tsx`): el pico
 * de lo que suena en ese segundo y con qué ganancia. No hace cuentas propias: el segundo de la fuente (también a otra
 * velocidad y al revés) y la ganancia son los de `sonidoExtra`, los de la vista previa y el MP4 (issue 356). Los picos son
 * los que ya hay: al revés, los mismos leídos hacia atrás. Aquí no hay React ni lienzo, y así se prueba.
 */
import { clamp } from '../../shared/formato'
import {
  type AjusteClip,
  durPista,
  type PiezaAudio,
  type ResultadoPosiciones,
  velocidadDe
} from '../../shared/recortes'
import { type AudioExtra, piezaEnMontaje, sonidoExtra } from './reproduccion-clips'

/** Los picos de un archivo (`servirOnda` en `server/motor.ts`): de 0 a 255, `porSegundo` cada segundo. */
export type Onda = { porSegundo: number; picos: number[] }

/**
 * Los fundidos de un audio de la línea. En el audio enlazado de un clip son los de su bloque entero, y `antes` y
 * `despues` son los segundos del bloque que van antes y después de este tramo: así un tramo de dentro no los repite, y un
 * fundido más largo que el primer tramo sigue en el segundo. Una pista separada lleva los suyos, sin `antes` ni `despues`.
 */
export type FundidosDeTramo = { fadeIn?: number; fadeOut?: number; antes?: number; despues?: number }

/** El tramo de fuente que ocupa un audio de la línea, como en su pista: con `reversa`, suena de `fin` a `inicio`. */
export type TramoDeOnda = FundidosDeTramo & Pick<AudioExtra, 'inicio' | 'fin' | 'velocidad' | 'reversa' | 'volumen'>

const r3 = (n: number) => Math.round(n * 1000) / 1000

/** Los fundidos con que se dibuja el tramo `p` del audio enlazado de un clip: los que suenan en su bloque. El de 0,06 s
 *  con que acaba todo clip sin fundido de salida no lo puso nadie, y no se dibuja. */
export function fundidosDeTramo(
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  p: PiezaAudio,
  a: Partial<AjusteClip> | undefined
): Required<FundidosDeTramo> {
  const { en, d, fadeIn, fadeOut: salida } = piezaEnMontaje(pos, p.i, a)
  const fadeOut = (a?.fadeOut ?? 0) > 0.01 ? salida : 0
  // Sin fundidos da igual el resto del bloque: así, recortarlo no vuelve a dibujar los tramos que no cambian.
  if (fadeIn <= 0.01 && !fadeOut) return { fadeIn: 0, fadeOut: 0, antes: 0, despues: 0 }
  const antes = Math.max(0, r3(p.en - en))
  return { fadeIn, fadeOut, antes, despues: Math.max(0, r3(d - antes - durPista(p))) }
}

/** El tramo como un sonido que empieza en 0, para preguntarle a `sonidoExtra`. Se hace una vez por dibujo. */
export function sonidoDeTramo({ antes, despues = 0, ...a }: TramoDeOnda): AudioExtra {
  if (antes === undefined) return { ...a, en: 0 }
  const { fadeIn = 0, fadeOut = 0 } = a
  const volumen = clamp(a.volumen ?? 1, 0, 2)
  const d = antes + durPista(a) + despues
  return { ...a, en: 0, pieza: { en: -antes, d, volumen, fadeIn, fadeOut, entra: 0, sale: 0 } }
}

/** El pico más alto entre dos segundos de la fuente; al menos mira uno, y fuera del archivo no hay nada. */
export function picoEntre({ porSegundo, picos }: Onda, desde: number, hasta: number): number {
  const i0 = Math.max(0, Math.floor(desde * porSegundo))
  const i1 = Math.min(picos.length, Math.max(i0 + 1, Math.floor(hasta * porSegundo)))
  let v = 0
  for (let i = i0; i < i1; i++) v = Math.max(v, picos[i])
  return v
}

/** Lo que se dibuja en la columna que va del segundo `t` del audio a `t + paso`: su pico y su ganancia. */
export function nivelEn(onda: Onda, a: AudioExtra, t: number, paso: number): { pico: number; ganancia: number } {
  const s = sonidoExtra(a, t, { total: Number.POSITIVE_INFINITY })
  if (!s) return { pico: 0, ganancia: 0 }
  const ancho = paso * velocidadDe(a)
  if (!a.reversa) return { pico: picoEntre(onda, s.srcT, s.srcT + ancho), ganancia: s.ganancia }
  // Al revés, la columna avanza hacia atrás en la fuente. El pelo de más: que un redondeo no traiga el pico de al lado.
  const hasta = s.srcT + 1e-6
  return { pico: picoEntre(onda, hasta - ancho, hasta), ganancia: s.ganancia }
}
