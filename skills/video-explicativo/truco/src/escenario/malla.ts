/** Una malla que se rehace en cada cuadro: todo lo vivo se dibuja punto por punto según su edad, no se agranda. Aquí no hay
 *  three: `escena.ts` la sube a la tarjeta, y `--revisa` y las pruebas la miden sin navegador. */
import { cruz, lim, uni, type V } from './util.ts'

/** Con qué se pinta (`t`): 0 liso, 1 hoja de maíz, 2 hojita, 3 hoja de calabaza, 4 tallo, 5 raíz, 6 grano, 7 flor, 8 quitina,
 *  9 ojo, 10 lo que brilla solo, 11 a 13 semillas, 14 loza y plástico, 15 metal, 16 tela, 17 esponja, 18 barro, 19 madera,
 *  21 azulejo, 22 piedra de mesa, 23 luz, 24 piel de fruta, 26 células, 27 granito, 28 tablones. En la malla de lo transparente: 20 ala, 30 vidrio, 31 agua,
 *  32 hielo, 33 bolsa. */
export type Tinta = { t: number; c: V; luz?: number; brillo?: number; s?: number; c2?: V }

export class Malla {
  nv = 0
  ni = 0
  p: Float32Array
  n: Float32Array
  c: Float32Array
  m: Float32Array
  u: Float32Array
  i: Uint32Array
  cap: number
  constructor(cap: number) {
    this.cap = cap
    this.p = new Float32Array(cap * 3)
    this.n = new Float32Array(cap * 3)
    this.c = new Float32Array(cap * 3)
    this.m = new Float32Array(cap * 4)
    this.u = new Float32Array(cap * 2)
    this.i = new Uint32Array(cap * 6)
  }
  vacia() {
    this.nv = this.ni = 0
  }
  /** Una tela de `a` × `b` puntos. `f` deja en `o` el punto y su uv. `cierra`: la orilla se une con el principio. */
  tela(
    a: number,
    b: number,
    f: (i: number, j: number, o: number[]) => void,
    q: Tinta,
    cierra = false,
    tono?: (i: number, j: number) => number
  ) {
    if (this.nv + a * b > this.cap) return
    const v0 = this.nv
    const o = [0, 0, 0, 0, 0]
    for (let i = 0; i < a; i++)
      for (let j = 0; j < b; j++) {
        f(i, j, o)
        const k = this.nv++
        const k3 = k * 3
        const w = tono ? tono(i, j) : 0
        const c = q.c
        const d = q.c2 ?? c
        this.p[k3] = o[0]
        this.p[k3 + 1] = o[1]
        this.p[k3 + 2] = o[2]
        this.u[k * 2] = o[3]
        this.u[k * 2 + 1] = o[4]
        this.c[k3] = c[0] + (d[0] - c[0]) * w
        this.c[k3 + 1] = c[1] + (d[1] - c[1]) * w
        this.c[k3 + 2] = c[2] + (d[2] - c[2]) * w
        this.m[k * 4] = q.t
        this.m[k * 4 + 1] = q.luz ?? 0
        this.m[k * 4 + 2] = q.brillo ?? 0.15
        this.m[k * 4 + 3] = q.s ?? 0
        this.n[k3] = this.n[k3 + 1] = this.n[k3 + 2] = 0
      }
    const nb = cierra ? b : b - 1
    const { p, n } = this
    for (let i = 0; i < a - 1; i++)
      for (let j = 0; j < nb; j++) {
        const A = v0 + i * b + j
        const B = v0 + i * b + ((j + 1) % b)
        const C = A + b
        const D = B + b
        for (const [x, y, z] of [
          [A, B, C],
          [B, D, C]
        ]) {
          this.i[this.ni++] = x
          this.i[this.ni++] = y
          this.i[this.ni++] = z
          const [X, Y, Z] = [x * 3, y * 3, z * 3]
          const e0 = p[Y] - p[X]
          const e1 = p[Y + 1] - p[X + 1]
          const e2 = p[Y + 2] - p[X + 2]
          const g0 = p[Z] - p[X]
          const g1 = p[Z + 1] - p[X + 1]
          const g2 = p[Z + 2] - p[X + 2]
          const nx = e1 * g2 - e2 * g1
          const ny = e2 * g0 - e0 * g2
          const nz = e0 * g1 - e1 * g0
          for (const W of [X, Y, Z]) {
            n[W] += nx
            n[W + 1] += ny
            n[W + 2] += nz
          }
        }
      }
    for (let k = v0 * 3; k < this.nv * 3; k += 3) {
      const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1
      n[k] /= l
      n[k + 1] /= l
      n[k + 2] /= l
    }
  }
  /** Un tubo por unos puntos, con su grueso. uv: vuelta y distancia. */
  tubo(
    pts: V[],
    r: (s: number) => number,
    lados: number,
    q: Tinta,
    tono?: (i: number, j: number) => number,
    rara?: (i: number, a: number) => number
  ) {
    const n = pts.length
    if (n < 2) return
    let lado: V = [0, 0, 0]
    const M: [V, V][] = []
    const L = [0]
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)]
      const b = pts[Math.min(n - 1, i + 1)]
      const t = uni([b[0] - a[0], b[1] - a[1], b[2] - a[2]])
      if (!i) lado = uni(cruz(t, Math.abs(t[2]) < 0.8 ? [0, 0, 1] : [1, 0, 0]))
      else {
        const k = t[0] * lado[0] + t[1] * lado[1] + t[2] * lado[2]
        lado = uni([lado[0] - t[0] * k, lado[1] - t[1] * k, lado[2] - t[2] * k])
        L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]))
      }
      M.push([lado, cruz(t, lado)])
    }
    this.tela(
      n,
      lados,
      (i, j, o) => {
        const a = (j / lados) * 6.28319
        const g = r(i / (n - 1)) * (rara ? rara(i, a) : 1)
        const [x, y] = [Math.cos(a) * g, Math.sin(a) * g]
        const [A, B] = M[i]
        const P = pts[i]
        o[0] = P[0] + A[0] * x + B[0] * y
        o[1] = P[1] + A[1] * x + B[1] * y
        o[2] = P[2] + A[2] * x + B[2] * y
        o[3] = j / lados
        o[4] = L[i]
      },
      q,
      true,
      tono
    )
  }
  /** Un bulto: esfera estirada por sus tres ejes, con `forma` para abollarla. */
  bulto(
    c: V,
    ejes: [V, V, V],
    q: Tinta,
    na = 9,
    nb = 12,
    forma?: (v: number, a: number) => number,
    tono?: (i: number, j: number) => number
  ) {
    this.tela(
      na,
      nb,
      (i, j, o) => {
        const v = (i / (na - 1)) * Math.PI
        const a = (j / nb) * 6.28319
        const k = forma ? forma(i / (na - 1), a) : 1
        const [x, y, z] = [Math.sin(v) * Math.cos(a) * k, -Math.cos(v) * k, Math.sin(v) * Math.sin(a) * k]
        for (let e = 0; e < 3; e++) o[e] = c[e] + ejes[0][e] * x + ejes[1][e] * y + ejes[2][e] * z
        o[3] = j / nb
        o[4] = i / (na - 1)
      },
      q,
      true,
      tono
    )
  }
}
/** Tres ejes de un bulto: su largo va en `d`. */
export const ejes = (d: V, rx: number, ry: number, rz = rx, guia: V = [0, 0, 1]): [V, V, V] => {
  const y = uni(d)
  const x = uni(cruz(y, Math.abs(y[0] * guia[0] + y[1] * guia[1] + y[2] * guia[2]) > 0.95 ? [1, 0, 0] : guia))
  const z = cruz(x, y)
  return [
    [x[0] * rx, x[1] * rx, x[2] * rx],
    [y[0] * ry, y[1] * ry, y[2] * ry],
    [z[0] * rz, z[1] * rz, z[2] * rz]
  ]
}
export const edad = (t: number, a: number, d: number) => lim((t - a) / d)
