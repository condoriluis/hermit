/** Cuentas que comparten la escena, las plantas y la cámara. Todo sale del tiempo: dos navegadores dan lo mismo. */
export type V = [number, number, number]
export const lim = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mez = (a: number, b: number, t: number) => a + (b - a) * t
export const paso = (a: number, b: number, x: number) => {
  const t = lim((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Entra rápido y se posa: lo que crece. */
export const sale = (a: number, b: number, x: number) => 1 - (1 - lim((x - a) / (b - a))) ** 3
/** Se pasa un poco y vuelve. */
export const brinca = (a: number, b: number, x: number) => {
  const t = lim((x - a) / (b - a))
  return t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2
}
export const azar = (i: number, s = 0) => {
  const x = Math.sin(i * 127.1 + s * 311.7 + 11.3) * 43758.5453
  return x - Math.floor(x)
}
export const onda = (x: number, s = 0) =>
  Math.sin(x * 1.0 + s) * 0.5 + Math.sin(x * 2.13 + s * 1.7) * 0.3 + Math.sin(x * 4.37 + s * 2.9) * 0.2
export const mas = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const por = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k]
export const men = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const cruz = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const punto = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const largo = (a: V) => Math.hypot(a[0], a[1], a[2])
export const uni = (a: V): V => {
  const l = largo(a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
export const entre = (a: V, b: V, t: number): V => [mez(a[0], b[0], t), mez(a[1], b[1], t), mez(a[2], b[2], t)]
/** Un color #rrggbb a lineal. */
const HECHOS = new Map<string, V>()
export const col = (h: string): V => {
  let c = HECHOS.get(h)
  if (!c) {
    const n = parseInt(h.slice(1), 16)
    c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => {
      const v = x / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    }) as V
    HECHOS.set(h, c)
  }
  return c
}
/** Una curva suave (Catmull-Rom con tangentes por tiempo) que pasa por cada punto en su segundo. */
export const pista =
  (claves: [number, ...number[]][]) =>
  (t: number): number[] => {
    const n = claves.length
    if (t <= claves[0][0]) return claves[0].slice(1)
    if (t >= claves[n - 1][0]) return claves[n - 1].slice(1)
    let i = 0
    while (claves[i + 1][0] < t) i++
    const [a, b] = [claves[i], claves[i + 1]]
    const d = b[0] - a[0]
    const s = (t - a[0]) / d
    const tan = (k: number, c: number) => {
      if (k <= 0 || k >= n - 1) return 0
      const [p, q, r] = [claves[k - 1], claves[k], claves[k + 1]]
      const [m0, m1] = [(q[c] - p[c]) / (q[0] - p[0]), (r[c] - q[c]) / (r[0] - q[0])]
      return m0 * m1 <= 0 ? 0 : (2 * m0 * m1) / (m0 + m1)
    }
    const s2 = s * s
    const s3 = s2 * s
    return a.slice(1).map((_, k) => {
      const c = k + 1
      return (
        (2 * s3 - 3 * s2 + 1) * a[c] +
        (s3 - 2 * s2 + s) * d * tan(i, c) +
        (-2 * s3 + 3 * s2) * b[c] +
        (s3 - s2) * d * tan(i + 1, c)
      )
    })
  }
/** El suelo del lugar. En el huerto, un montículo suave donde se siembra y surcos atrás (igual en `alto` de sombra.ts); en la
 *  cocina y en la casa, la mesa: una tabla en y = 0. Se pone al empezar cada cuadro, así que no guarda nada entre videos. */
let llano = false
export const ponLlano = (si: boolean) => {
  llano = si
}
export const alto = (x: number, z: number) =>
  llano
    ? 0
    : 0.2 * Math.exp(-(x * x * 0.8 + (z + 0.1) ** 2 * 0.7)) +
      0.03 * Math.sin(x * 1.7 + 0.5) +
      0.018 * Math.sin(x * 4.1 + z * 2.0) +
      (z < -1.6 ? (0.11 * Math.cos(z * 2.4) + 0.1) * lim((-1.6 - z) / 1.5) : 0)
/** Un valor que va de uno a otro por tramos: [empieza, acaba, hasta]. */
export class Va {
  tramos: [number, number, number][] = []
  de: number
  constructor(de = 0) {
    this.de = de
  }
  a(a: number, z: number, v: number) {
    this.tramos.push([a, Math.max(z, a + 0.01), v])
    this.tramos.sort((x, y) => x[0] - y[0])
    return this
  }
  en(t: number) {
    let v = this.de
    for (const [a, z, b] of this.tramos) {
      if (t <= a) break
      v = mez(v, b, paso(a, z, t))
    }
    return v
  }
  get fin() {
    return this.tramos.length ? this.tramos[this.tramos.length - 1][2] : this.de
  }
}
