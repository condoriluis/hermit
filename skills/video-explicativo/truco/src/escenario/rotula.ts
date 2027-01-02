/** Dónde va cada rótulo: se prueban varios sitios alrededor de lo que nombra y queda el que no toca los subtítulos ni a otro
 *  rótulo, no tapa ninguna de las cosas que se nombran a la vez ni a la mascota, y lleva el hilo más corto. Se decide una vez
 *  por rótulo, así que no baila. */
import { Arma, MASCOTA } from './arma.ts'
import { proyecta, type Plan } from './plan.ts'
import { lim } from './util.ts'

export const LETRA = 62
export type Sitio = {
  /** Del punto al centro del nombre, en px del cuadro. */ dx: number
  dy: number
  ancho: number
  alto: number /** Con qué choca, si no hubo sitio limpio. */
  choca?: string
}
type Caja = [number, number, number, number]
const cruza = (a: Caja, b: Caja, m = 0) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m
/** Lo que mide el nombre con la letra del estilo, a 1080 de lado corto. */
export const mideNombre = (texto: string, S: number): [number, number] => [
  ([...texto].length * LETRA * 0.52 + 52) * S,
  LETRA * 1.34 * S
]
/** La zona donde puede ir un rótulo: bajo los subtítulos y lejos de los botones de la app. */
export const zona = (p: Plan): Caja => {
  const { ancho: w, alto: h } = p.doc
  return p.vertical
    ? [0.04 * w, p.banda[3] * h + 0.012 * h, 0.95 * w, 0.84 * h]
    : [0.03 * w, 0.05 * h, 0.97 * w, 0.95 * h]
}
const clava = (x: number, y: number, [aw, ah]: [number, number], z: Caja): [number, number] => [
  lim(x, z[0] + aw / 2, z[2] - aw / 2),
  lim(y, z[1] + ah / 2, z[3] - ah / 2)
]
const hechos = new WeakMap<Plan, Map<string, Sitio>>()
export function sitios(p: Plan): Map<string, Sitio> {
  const ya = hechos.get(p)
  if (ya) return ya
  const fuera = new Map<string, Sitio>()
  hechos.set(p, fuera)
  if (!p.rotulos.length) return fuera
  const { ancho: w, alto: h } = p.doc
  const asp = w / h
  const S = Math.min(w, h) / 1080
  const z = zona(p)
  const A = new Arma(p)
  const banda: Caja = [p.banda[0] * w, p.banda[1] * h, p.banda[2] * w, p.banda[3] * h]
  const puestos: { a: number; z: number; cajas: Caja[]; punto: [number, number][] }[] = []
  const [gw, gh] = [Math.round(w / 24), Math.round(h / 24)]
  for (const r of p.rotulos) {
    // Al principio, más seguido: lo que nombra puede venir cayendo.
    const ts = [r.a, r.a + 0.2, (r.a + r.z) / 2, r.z - 0.1, ...[0.6, 1].map((q) => r.a + q).filter((t) => t < r.z)]
    const m = mideNombre(r.texto, S)
    const pts = ts.map((t) => {
      const q = proyecta(p.camara(t), asp, r.punto(t))
      return [q[0] * w, q[1] * h] as [number, number]
    })
    A.arma(ts[2])
    const c = p.camara(ts[2])
    const lleno = new Uint8Array(gw * gh)
    for (let i = 0; i < A.M.nv; i += 3) {
      const q = proyecta(c, asp, [A.M.p[i * 3], A.M.p[i * 3 + 1], A.M.p[i * 3 + 2]])
      const X = Math.floor(q[0] * gw)
      const Y = Math.floor(q[1] * gh)
      if (X >= 0 && X < gw && Y >= 0 && Y < gh) lleno[Y * gw + X] = 1
    }
    // Las cosas que se nombran mientras este se lee, con los puntos de cada una en el cuadro: una semilla se tapa con poco.
    const juntas = new Set(p.rotulos.filter((o) => o.z > r.a && o.a < r.z).map((o) => o.cosa))
    const siluetas = ts.map((t) => {
      const cam = p.camara(t)
      return [...juntas, MASCOTA].map((id) => {
        A.arma(t, [id])
        const van: [number, number][] = []
        for (let i = 0; i < A.M.nv; i += 3) {
          const q = proyecta(cam, asp, [A.M.p[i * 3], A.M.p[i * 3 + 1], A.M.p[i * 3 + 2]])
          if (q[0] > 0 && q[0] < 1 && q[1] > 0 && q[1] < 1) van.push([q[0] * w, q[1] * h])
        }
        return van
      })
    })
    let mejor: Sitio | null = null
    let menos = Infinity
    let suyas: Caja[] = []
    const L = m[0] / 2
    for (const [fx, fy] of [
      [1, 0],
      [-1, 0],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
      [0, 1],
      [0, -1],
      [1, 2],
      [-1, 2],
      [1, -2],
      [-1, -2],
      [0, 2],
      [0, -2]
    ])
      for (const k of [0.75, 1.15, 1.7, 2.3]) {
        const dx = fx * (L + 70 * S * k)
        const dy = fy * 105 * S * k + (fx ? 0 : Math.sign(fy) * 25 * S)
        let costo = Math.hypot(Math.abs(dx) - (fx ? L : 0), dy) * 0.0016 + (fy < 0 ? 0.05 : 0)
        let choca: string | undefined
        const cajas: Caja[] = []
        pts.forEach((q, i) => {
          const [X, Y] = clava(q[0] + dx, q[1] + dy, m, z)
          const b: Caja = [X - L, Y - m[1] / 2, X + L, Y + m[1] / 2]
          cajas.push(b)
          costo += Math.hypot(X - q[0] - dx, Y - q[1] - dy) * 0.004
          if (cruza(b, banda, 4)) {
            costo += 9
            choca = 'los subtítulos'
          }
          if (q[0] > b[0] - 8 * S && q[0] < b[2] + 8 * S && q[1] > b[1] - 8 * S && q[1] < b[3] + 8 * S) {
            costo += 3
            choca ??= 'lo que nombra'
          }
          for (const s of siluetas[i]) {
            const bajo = s.reduce((n, q) => n + Number(cruza(b, [...q, ...q], 16 * S)), 0)
            costo += (bajo / Math.max(1, s.length)) * 14
          }
          for (const o of puestos)
            if (o.z > r.a && o.a < r.z) {
              if (cruza(b, o.cajas[i], 10 * S)) {
                costo += 7
                choca ??= 'otro rótulo'
              }
              const [u, v] = o.punto[i]
              if (u > b[0] - 14 && u < b[2] + 14 && v > b[1] - 14 && v < b[3] + 14) costo += 2
            }
        })
        const b = cajas[2]
        let n = 0
        let si = 0
        for (let y = Math.max(0, Math.floor((b[1] / h) * gh)); y <= Math.min(gh - 1, (b[3] / h) * gh); y++)
          for (let x = Math.max(0, Math.floor((b[0] / w) * gw)); x <= Math.min(gw - 1, (b[2] / w) * gw); x++) {
            n++
            si += lleno[y * gw + x]
          }
        costo += (si / Math.max(1, n)) * 0.7
        if (costo < menos) {
          menos = costo
          mejor = { dx, dy, ancho: m[0], alto: m[1], choca }
          suyas = cajas
        }
      }
    fuera.set(r.id, mejor as Sitio)
    puestos.push({ a: r.a, z: r.z, cajas: suyas, punto: pts })
  }
  return fuera
}
/** El centro del nombre, con su punto en (`x`, `y`) y el ancho que de verdad tiene. */
export const centro = (p: Plan, s: Sitio, x: number, y: number, ancho = s.ancho): [number, number] =>
  clava(x + s.dx + (s.dx ? (Math.sign(s.dx) * (ancho - s.ancho)) / 2 : 0), y + s.dy, [ancho, s.alto], zona(p))
