import { IDIOMA } from './idioma.ts'

/**
 * Cómo se escriben fechas, horas, duraciones y cifras en Hermit. Todo lo que depende del idioma sale de `IDIOMA` con
 * `Intl`, nunca escrito a mano, para que el inglés salga solo al cambiar ese valor. Lo usan el servidor y la web.
 */

/** Dos cifras: `5` → `'05'`. Para armar nombres de carpeta y horas fijas (`'2026-10-27 12:00'`). */
export const dos = (n: number) => String(n).padStart(2, '0')

/** Un número entre `min` y `max`. Si no hay espacio (`min > max`), gana `max`. */
export const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)

const meses = (month: 'short' | 'long') =>
  Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(IDIOMA, { month }).format(new Date(2026, i, 1)))
/** Los meses abreviados, de enero a diciembre: `ene`, `feb`… `sept`… `dic`. */
export const MESES_CORTOS = meses('short')
/** Los meses con su nombre entero: `enero`… `diciembre`. */
export const MESES = meses('long')

const relativo = new Intl.RelativeTimeFormat(IDIOMA, { numeric: 'auto', style: 'short' })

/** Cuánto pasó desde `t` (ms), dicho corto: `ahora`, `hace 5 min`, `hace 3 h`, `ayer`, `hace 4 días`. */
export function hace(t: number, ahora = Date.now()) {
  const min = Math.max(0, ahora - t) / 60_000
  if (min < 1) return relativo.format(0, 'second')
  if (min < 60) return relativo.format(-Math.round(min), 'minute')
  if (min < 24 * 60) return relativo.format(-Math.round(min / 60), 'hour')
  return relativo.format(-Math.round(min / 1440), 'day')
}

/** El día de `t` (ms), corto: `14 sept`, y con el año si no es el de `ahora`: `14 sept 2025`. */
export function fechaCorta(t: number, ahora = Date.now()) {
  const d = new Date(t)
  const otroAño = d.getFullYear() !== new Date(ahora).getFullYear()
  return d.toLocaleDateString(IDIOMA, { day: 'numeric', month: 'short', ...(otroAño ? { year: 'numeric' } : {}) })
}

/** Una duración en segundos como reloj: `1:05`, o con `fino`, `1:05.32`. Lo negativo o vacío es `0:00`. */
export function mmss(s: number, fino = false) {
  const total = Math.max(0, s || 0)
  const m = Math.floor(total / 60)
  const r = total - m * 60
  return fino ? `${m}:${r.toFixed(2).padStart(5, '0')}` : `${m}:${dos(Math.floor(r))}`
}

/** Un momento de un subtítulo `.srt`, en segundos: `1.5` → `00:00:01,500`. */
export function tiempoSrt(seg: number) {
  const ms = Math.max(0, Math.round(seg * 1000))
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  const s = Math.floor((ms % 60_000) / 1000)
  return `${dos(h)}:${dos(m)}:${dos(s)},${String(ms % 1000).padStart(3, '0')}`
}
