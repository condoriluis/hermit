/** Las cosas de la cocina, la casa y el huerto que no crecen: se hacen al torno o a mano en su propio lugar (la base en el
 *  origen) y `coloca` las lleva a donde están, giradas e inclinadas. Lo de vidrio, el agua y el hielo van en mallas aparte. */
import { cebolla, frutoChile, ramita, tomate } from './especies.ts'
import { ejes, Malla, type Tinta } from './malla.ts'
import type { Aire } from './plantas.ts'
import { azar, col, cruz, entre, lim, mas, mez, paso, uni, type V } from './util.ts'

/** Cómo está una cosa en un momento. */
export type Cosa = {
  p: V
  k: number
  giro: number /** Inclinada hacia un lado, en radianes. */
  vuelca: number
  lleno: number /** Abierta por delante para ver adentro. */
  corte: number
  tapa: number
  abre: number
  /** Ya volcada, hacia dónde apunta sobre la mesa. */
  rumbo?: number
  mustia: number /** Tallos cortados, fruta partida o lo que se limpió. */
  corta: number
  moja: number
  hierve: number
  s: number
  color?: string
  liquido: string
}
export type Lienzos = {
  M: Malla /** Vidrio, bolsa y hielo. */
  T: Malla /** Agua y otros líquidos. */
  W: Malla
  a: Aire
  t: number
}
type Perfil = [number, number][]

/** Gira, inclina y lleva a su sitio todo lo dibujado desde el vértice `v0`. */
function coloca(M: Malla, v0: number, c: Cosa) {
  const [cg, sg, cv, sv] = [Math.cos(c.giro), Math.sin(c.giro), Math.cos(c.vuelca), Math.sin(c.vuelca)]
  const [cr, sr] = [Math.cos(c.rumbo ?? 0), Math.sin(c.rumbo ?? 0)]
  const { p, n } = M
  for (let i = v0 * 3; i < M.nv * 3; i += 3)
    for (const [q, k, d] of [
      [p, c.k, c.p],
      [n, 1, [0, 0, 0]]
    ] as [Float32Array, number, V][]) {
      const x = (q[i] * cg + q[i + 2] * sg) * k
      const y = q[i + 1] * k
      const z = (-q[i] * sg + q[i + 2] * cg) * k
      const u = x * cv - y * sv
      q[i] = u * cr + z * sr + d[0]
      q[i + 1] = x * sv + y * cv + d[1]
      q[i + 2] = z * cr - u * sr + d[2]
    }
}
/** Un perfil en medio círculo o entero: `abre` es lo que se quita por delante (0 nada, 1 la mitad). */
function torno(
  M: Malla,
  f: Perfil,
  q: Tinta,
  n = 40,
  abre = 0,
  tono?: (i: number, j: number) => number,
  rara?: (v: number, a: number) => number
) {
  const h = (abre * Math.PI) / 2
  const entero = abre <= 0
  const m = entero ? n : n + 1
  let L = 0
  const D = f.map((x, i) => (L += i ? Math.hypot(x[0] - f[i - 1][0], x[1] - f[i - 1][1]) : 0))
  M.tela(
    f.length,
    m,
    (i, j, o) => {
      const a = Math.PI / 2 + h + (j / n) * (2 * Math.PI - 2 * h)
      const r = f[i][0] * (rara ? rara(i / (f.length - 1), a) : 1)
      o[0] = Math.cos(a) * r
      o[1] = f[i][1]
      o[2] = Math.sin(a) * r
      o[3] = j / n
      o[4] = D[i]
    },
    q,
    entero,
    tono
  )
}
/** Redondea un perfil: pasa una curva por sus puntos. */
const curva = (f: Perfil, n = 5): Perfil => {
  const s: Perfil = []
  const P = (i: number) => f[lim(i, 0, f.length - 1)]
  for (let i = 0; i < f.length - 1; i++)
    for (let k = 0; k < n; k++) {
      const u = k / n
      const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)]
      const h = (e: 0 | 1) =>
        0.5 *
        (2 * b[e] +
          (c[e] - a[e]) * u +
          (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * u * u +
          (3 * b[e] - a[e] - 3 * c[e] + d[e]) * u ** 3)
      s.push([Math.max(0, h(0)), h(1)])
    }
  s.push(f[f.length - 1])
  return s
}
const radio = (f: Perfil, y: number) => {
  let r = 0
  for (let i = 1; i < f.length; i++) {
    const [a, b] = [f[i - 1], f[i]]
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) r = Math.max(r, mez(a[0], b[0], (y - a[1]) / (b[1] - a[1])))
  }
  return r
}
/** Lo que hay dentro de un perfil hasta la altura `y`: el cuerpo, la cara de arriba con su menisco y, si está cortado, el frente. */
function liquido(W: Malla, dentro: Perfil, y0: number, y: number, color: string, t: number, abre = 0, n = 40) {
  if (y <= y0 + 0.004) return
  const q: Tinta = { t: 31, c: col(color), brillo: 1 }
  const f: Perfil = []
  for (let i = 0; i <= 10; i++) {
    const h = mez(y0, y, i / 10)
    f.push([radio(dentro, h) * 0.985, h])
  }
  torno(W, f, q, n, abre)
  const R = f[10][0]
  const on = (r: number, a: number) => 0.006 * Math.sin(r * 30 - t * 5) * (1 - r) + 0.004 * Math.sin(a * 3 + t * 3)
  const h = (abre * Math.PI) / 2
  W.tela(
    6,
    n + 1,
    (i, j, o) => {
      const r = i / 5
      const a = Math.PI / 2 + h + (j / n) * (2 * Math.PI - 2 * h)
      o[0] = Math.cos(a) * r * R
      o[1] = y + on(r, a) + 0.02 * r ** 8
      o[2] = Math.sin(a) * r * R
      o[3] = r
      o[4] = a
    },
    { ...q, s: 1 }
  )
  if (abre > 0.5)
    W.tela(
      11,
      13,
      (i, j, o) => {
        const u = (j / 12) * 2 - 1
        o[0] = u * f[i][0]
        o[1] = f[i][1] + (i === 10 ? 0.02 * Math.abs(u) ** 8 : 0)
        o[2] = 0.006
        o[3] = u
        o[4] = i / 10
      },
      { ...q, s: 2 }
    )
}
/** La orilla del corte de una pared: lo grueso, entre el perfil de afuera y el de adentro. */
function grueso(M: Malla, fuera: Perfil, dentro: Perfil, q: Tinta) {
  const n = 46
  const y0 = fuera[0][1]
  const y1 = fuera[fuera.length - 1][1]
  const yb = dentro[0][1]
  for (const s of [-1, 1])
    M.tela(
      n + 1,
      3,
      (i, j, o) => {
        const y = mez(y0, y1, i / n)
        const re = radio(fuera, mez(y, (y0 + y1) / 2, 0.002))
        const ri = y < yb ? 0 : radio(dentro, mez(y, (yb + y1) / 2, 0.002))
        o[0] = s * mez(ri, re, j / 2)
        o[1] = y
        o[2] = 0.004
        o[3] = j / 2
        o[4] = y
      },
      q
    )
}

// ── Del huerto ──
const BARRO = '#c0623a'
const OL_F = curva([
  [0.001, 0],
  [0.24, 0.01],
  [0.46, 0.2],
  [0.56, 0.5],
  [0.46, 0.84],
  [0.22, 1.05],
  [0.17, 1.17],
  [0.235, 1.28]
])
const OL_D = curva([
  [0.001, 0.07],
  [0.2, 0.08],
  [0.395, 0.25],
  [0.485, 0.51],
  [0.395, 0.8],
  [0.165, 1.01],
  [0.115, 1.17],
  [0.17, 1.28]
])
/** El hueco de una olla de barro enterrada, para abrirle sitio en el corte del suelo: medio ancho a cada altura. */
export const anchoOlla = (y: number) => radio(OL_F, y)
/** La pared de la olla, de muy cerca: los granos del barro cocido y, entre ellos, los huecos por donde cruza el agua. `k` es cuánto
 *  se dejan ver y `pasa`, hasta dónde llegó, de 0 a 1. */
export const PARED = { y: 0.55, alto: 0.24 }
function poros({ M, W, t }: Lienzos, k: number, pasa: number) {
  const z = 0.006
  const TONOS = ['#b5623a', '#d08a5c', '#8c4326', '#dfa678', '#a2512f'].map(col)
  const n = 9
  const canal = (i: number) => PARED.y - PARED.alto + ((i + 0.5) / n) * 2 * PARED.alto
  const sube = (i: number, q: number) =>
    canal(i) + 0.011 * Math.sin(q * 7 + i * 2.1) + 0.006 * Math.sin(q * 15 + i * 4.3) - 0.01 * q
  for (let i = 0; i < 860; i++) {
    const y = PARED.y + (azar(i, 221) * 2 - 1) * (PARED.alto + 0.17)
    const [a, b] = [radio(OL_D, y), radio(OL_F, y)]
    const q = azar(i, 222)
    // hacia las puntas se pierden en la pared
    const r =
      (0.0035 + 0.0055 * azar(i, 223) ** 1.6) * k * (1 - paso(PARED.alto, PARED.alto + 0.17, Math.abs(y - PARED.y)))
    if (r < 0.0012) continue
    // los canales quedan libres de granos
    const c = Math.round(((y - PARED.y + PARED.alto) / (2 * PARED.alto)) * n - 0.5)
    if (c >= 0 && c < n && Math.abs(sube(c, q) - y) < 0.0062 + r * 0.5) continue
    M.bulto(
      [mez(a + 0.004, b - 0.004, q), y, z],
      ejes(uni([Math.sin(i * 1.7), Math.cos(i * 2.3), 0.2]), r, r * (1 + 0.5 * azar(i, 224)), r * 0.7),
      { t: 18, c: TONOS[i % 5], brillo: 0.2, s: 1 },
      6,
      8
    )
  }
  for (let i = 0; i < n; i++) {
    const p: V[] = Array.from({ length: 22 }, (_, j) => {
      const q = j / 21
      const y = sube(i, q)
      return [mez(radio(OL_D, y) - 0.002, radio(OL_F, y) + 0.003, q), y, z]
    })
    const gr = (q: number) => 0.0052 + 0.0018 * Math.sin(q * 19 + i * 3)
    M.tubo(p, (q) => gr(q) * 1.25 * k, 8, { t: 18, c: col('#4a2012'), brillo: 0.1, s: 1 })
    const f = lim(pasa * 1.5 - 0.3 * azar(i, 225))
    if (f <= 0.02) continue
    const agua: V[] = p.map((_, j) => {
      const u = (j / 21) * f * 21
      const a = Math.floor(u)
      return mas(entre(p[a], p[Math.min(21, a + 1)], u - a), [0, 0, 0.004])
    })
    M.tubo(
      agua,
      (q) => gr(q * f) * 0.95 * k,
      9,
      { t: 8, c: col('#1478c0'), c2: col('#6cc8f2'), brillo: 1, luz: 0.5 },
      (j) => Math.max(0, Math.sin(j * 0.9 - t * 8 + i)) ** 3
    )
    M.bulto(agua[21], ejes([1, 0, 0], 0.006 * k, 0.005 * k), { t: 10, c: col('#bfeaff'), luz: 0.5 }, 6, 9)
    // del otro lado asoma la gota, crece y la tierra se la lleva
    if (f >= 1)
      for (let j = 0; j < 2; j++) {
        const q = (t * (0.5 + 0.2 * azar(i, 226)) + azar(i, 227) + j * 0.5) % 1
        const r = 0.0135 * paso(0, 0.4, q) * (1 - paso(0.75, 1, q)) * k
        if (r < 0.0006) continue
        W.bulto(
          mas(p[21], [0.006 + 0.075 * paso(0.35, 1, q), -0.045 * paso(0.35, 1, q) ** 2, 0.012]),
          ejes([0, 1, 0], r, r * 1.15),
          { t: 31, c: col('#6cc4ee'), brillo: 1 },
          12,
          16
        )
      }
  }
}
function ollaBarro(l: Lienzos, c: Cosa) {
  const { M, W, t } = l
  if (c.abre > 0.02) poros(l, c.abre, c.corta)
  const q: Tinta = { t: 18, c: col(c.color ?? BARRO), c2: col('#7c3a24'), brillo: 0.12, s: c.moja }
  const ab = c.corte
  torno(M, OL_F, q, 56, ab, (i) => c.moja * 0.7 * paso(1.0, 0.75, OL_F[i][1]))
  torno(
    M,
    OL_D,
    { ...q, c: col('#a8532f') },
    56,
    ab,
    (i) => 0.75 * paso(0.02, -0.05, OL_D[i][1] - mez(0.07, 1.0, c.lleno))
  )
  torno(
    M,
    [
      [0.17, 1.28],
      [0.2, 1.3],
      [0.235, 1.28]
    ],
    q,
    56,
    ab
  )
  if (ab > 0.9) grueso(M, OL_F, OL_D, { ...q, c: col('#d27a4c'), c2: col('#8a4226'), s: 1 })
  liquido(W, OL_D, 0.07, mez(0.07, 1.0, c.lleno), c.liquido, t, ab, 40)
  if (c.tapa > 0) {
    const y = 1.3 + (1 - c.tapa) * 1.9
    const x = (1 - c.tapa) * 0.7
    const v0 = M.nv
    torno(
      M,
      curva(
        [
          [0.001, 0.13],
          [0.06, 0.125],
          [0.05, 0.07],
          [0.12, 0.055],
          [0.29, 0.02],
          [0.28, -0.015],
          [0.001, -0.02]
        ],
        3
      ),
      q,
      36
    )
    for (let i = v0; i < M.nv; i++) {
      M.p[i * 3] += x
      M.p[i * 3 + 1] += y
    }
  }
}
function maceta({ M }: Lienzos, c: Cosa) {
  const q: Tinta = { t: 18, c: col(c.color ?? BARRO), brillo: 0.15, s: c.moja }
  torno(
    M,
    [
      [0.001, 0],
      [0.36, 0],
      [0.37, 0.02],
      [0.52, 0.68],
      [0.6, 0.69],
      [0.62, 0.72],
      [0.62, 0.9],
      [0.6, 0.93],
      [0.54, 0.93],
      [0.52, 0.9],
      [0.5, 0.78]
    ],
    q,
    48
  )
  M.tela(
    7,
    40,
    (i, j, o) => {
      const r = (i / 6) * 0.505
      const a = (j / 40) * 6.2832
      o[0] = Math.cos(a) * r
      o[1] = 0.8 + 0.03 * Math.sin(a * 7 + r * 20) + 0.02 * azar(i * 40 + j, 2)
      o[2] = Math.sin(a) * r
      o[3] = r * 3
      o[4] = a
    },
    { t: 17, c: col('#3b2214'), c2: col('#6a4024'), brillo: 0.05 },
    true,
    (i, j) => azar(i * 40 + j, 3)
  )
}
function regadera({ M }: Lienzos, c: Cosa) {
  const q: Tinta = { t: 15, c: col(c.color ?? '#3f8f86'), brillo: 0.6 }
  torno(
    M,
    [
      [0.001, 0],
      [0.42, 0],
      [0.44, 0.03],
      [0.4, 0.72],
      [0.42, 0.74],
      [0.4, 0.76],
      [0.37, 0.73],
      [0.38, 0.06]
    ],
    q,
    40
  )
  M.tubo(
    [
      [0.38, 0.16, 0],
      [0.62, 0.36, 0],
      [0.86, 0.7, 0],
      [1.02, 0.94, 0]
    ],
    (s) => mez(0.085, 0.05, s),
    14,
    q
  )
  {
    const o: V = [1.02, 0.94, 0]
    const d = uni([0.62, 0.78, 0])
    const e = ejes(d, 1, 1)
    M.tela(
      5,
      24,
      (i, j, s) => {
        const [r, h] = [
          [0.05, 0],
          [0.17, 0.14],
          [0.175, 0.17],
          [0.16, 0.18],
          [0.001, 0.2]
        ][i]
        const a = (j / 24) * 6.2832
        for (let k = 0; k < 3; k++) s[k] = o[k] + e[0][k] * Math.cos(a) * r + e[2][k] * Math.sin(a) * r + d[k] * h
        s[3] = j / 24
        s[4] = h
      },
      q,
      true
    )
  }
  const asa: V[] = []
  for (let i = 0; i < 16; i++) {
    const a = mez(-0.5, 2.6, i / 15)
    asa.push([-0.3 - 0.34 * Math.cos(a - 0.9), 0.5 + 0.42 * Math.sin(a), 0])
  }
  M.tubo(asa, () => 0.035, 10, { ...q, c: col('#c9a15a'), t: 19 })
}
function monton({ M }: Lienzos, c: Cosa, tipo: 'paja' | 'composta' | 'hojas') {
  const n = tipo === 'paja' ? 420 : 240
  const g = c.abre
  const A = 1.9
  for (let i = 0; i < n; i++) {
    if (i / n > g) break
    const s = i + c.s * 50
    const x = (azar(s, 1) * 2 - 1) * A * mez(0.25, 1, g)
    const z = -0.02 - 0.9 * azar(s, 2)
    const h = 0.02 + 0.13 * azar(s, 3) * (1 - (x / A) ** 2)
    const an = azar(s, 4) * 3.14
    if (tipo === 'paja') {
      const L = 0.2 + 0.2 * azar(s, 5)
      const d: V = [Math.cos(an) * L, 0.09 * (azar(s, 6) - 0.3), Math.sin(an) * L * 0.6]
      M.tubo(
        [
          [x - d[0], h, z - d[2]],
          [x, h + 0.04 * azar(s, 7), z],
          [x + d[0], h + d[1], z + d[2]]
        ],
        () => 0.013,
        4,
        { t: 19, c: entre(col('#e7c368'), col('#b98a3a'), azar(s, 8)), luz: 0.4, brillo: 0.3 }
      )
    } else {
      const r = 0.03 + 0.06 * azar(s, 9)
      M.bulto(
        [x, h, z],
        ejes(uni([azar(s, 10) - 0.5, 1, azar(s, 11) - 0.5]), r, r * 0.6),
        {
          t: tipo === 'hojas' ? 2 : 17,
          c: entre(col('#2d1a10'), col(azar(s, 12) > 0.8 ? '#6f8a3a' : '#5a3820'), azar(s, 13)),
          brillo: 0.06
        },
        5,
        7,
        (v, a) => 1 + 0.3 * Math.sin(a * 3 + s) * Math.sin(v * 3)
      )
    }
  }
}
function piedra({ M }: Lienzos, c: Cosa) {
  M.bulto(
    [0, 0.2, 0],
    [
      [0.42, 0, 0],
      [0, 0.26, 0],
      [0, 0, 0.34]
    ],
    { t: 22, c: col(c.color ?? '#8d8378'), brillo: 0.12 },
    16,
    22,
    (v, a) => 1 + 0.1 * Math.sin(a * 2 + c.s) * Math.sin(v * 4) + 0.05 * Math.sin(a * 5 + v * 7)
  )
}
export function estaca(M: Malla, b: V, H: number, c = '#b88a4e') {
  const pts: V[] = []
  for (let i = 0; i < 20; i++) {
    const q = i / 19
    pts.push([b[0] + 0.02 * Math.sin(q * 5), b[1] - 0.35 + (H + 0.35) * q, b[2] + 0.015 * Math.sin(q * 7)])
  }
  M.tubo(pts, (s) => 0.045 * (1 + 0.14 * Math.exp(-((((s * 5) % 1) - 0.5) ** 2) * 90)) * (s > 0.99 ? 0.6 : 1), 10, {
    t: 19,
    c: col(c),
    brillo: 0.35
  })
}

// ── De la cocina ──
const VIDRIO = (c?: string): Tinta => ({ t: 30, c: col(c ?? '#e4f2ee'), brillo: 1 })
const VA_F: Perfil = [
  [0.001, 0],
  [0.3, 0],
  [0.33, 0.03],
  [0.4, 1.16],
  [0.395, 1.18]
]
const VA_D: Perfil = [
  [0.001, 0.09],
  [0.27, 0.09],
  [0.3, 0.13],
  [0.37, 1.16],
  [0.395, 1.18]
]
const FR_F = curva(
  [
    [0.001, 0],
    [0.4, 0.0],
    [0.46, 0.07],
    [0.47, 0.5],
    [0.47, 0.95],
    [0.4, 1.12],
    [0.35, 1.17],
    [0.35, 1.34]
  ],
  4
)
const FR_D = curva(
  [
    [0.001, 0.06],
    [0.37, 0.06],
    [0.43, 0.12],
    [0.44, 0.5],
    [0.44, 0.94],
    [0.37, 1.1],
    [0.32, 1.17],
    [0.32, 1.34]
  ],
  4
)
const BO_F = curva(
  [
    [0.001, 0],
    [0.3, 0],
    [0.34, 0.06],
    [0.345, 0.5],
    [0.34, 1.05],
    [0.25, 1.3],
    [0.12, 1.5],
    [0.105, 1.75],
    [0.12, 1.84]
  ],
  4
)
const BO_D: Perfil = BO_F.map(([r, y]) => [Math.max(0.001, r - 0.03), Math.max(0.05, y)])
const DENTRO: Record<string, [Perfil, number, number]> = {
  vaso: [VA_D, 0.09, 1.1],
  frasco: [FR_D, 0.06, 1.08],
  botella: [BO_D, 0.05, 1.45]
}
function envase({ M, T, W, t }: Lienzos, c: Cosa, es: 'vaso' | 'frasco' | 'botella') {
  const [F, n] = es === 'vaso' ? [VA_F, 52] : es === 'frasco' ? [FR_F, 52] : [BO_F, 44]
  const [D, y0, y1] = DENTRO[es]
  torno(T, F, VIDRIO(c.color), n, c.corte)
  torno(T, D, { ...VIDRIO(c.color), s: 1 }, n, c.corte)
  if (c.corte > 0.5) grueso(T, F, D, { ...VIDRIO(c.color), s: 3 })
  liquido(W, D, y0, mez(y0, y1, c.lleno), c.liquido, t, c.corte, n)
  // Recién metido al frío, el vidrio suda.
  if (c.moja > 0.02 && c.corte <= 0)
    for (let i = 0; i < 90; i++) {
      const an = azar(i, 51) * 6.283
      const y = mez(0.1, mez(y0, y1, c.lleno), azar(i, 52))
      const r = (0.009 + 0.016 * azar(i, 53) ** 2) * lim(c.moja * 1.8 - azar(i, 54) * 0.8)
      if (r < 0.002) continue
      const R = radio(F, y)
      T.bulto(
        [Math.cos(an) * R, y - 0.05 * c.moja * azar(i, 55), Math.sin(an) * R],
        ejes([0, 1, 0], r, r * 1.35),
        { t: 30, c: col('#f4fdff'), brillo: 1, s: 2 },
        6,
        8
      )
    }
  const cu = 1 - c.tapa
  const yT = { vaso: 1.19, frasco: 1.16, botella: 1.72 }[es] + cu * 1.8
  if (c.tapa <= 0) return
  const v0 = M.nv
  if (es === 'frasco') {
    torno(
      M,
      [
        [0.001, 0.23],
        [0.34, 0.23],
        [0.375, 0.215],
        [0.385, 0.18],
        [0.385, 0.02],
        [0.37, 0]
      ],
      { t: 15, c: col('#d9b458'), brillo: 0.8 },
      60,
      0,
      undefined,
      (v, a) => 1 + (v > 0.5 ? 0.012 * Math.sin(a * 40) : 0)
    )
  } else if (es === 'botella')
    torno(
      M,
      [
        [0.001, 0.2],
        [0.13, 0.2],
        [0.14, 0.18],
        [0.14, 0]
      ],
      { t: 14, c: col('#d8483a'), brillo: 0.6 },
      40,
      0,
      undefined,
      (_, a) => 1 + 0.02 * Math.sin(a * 28)
    )
  else
    torno(
      M,
      [
        [0.001, 0.05],
        [0.42, 0.05],
        [0.44, 0.02],
        [0.42, 0]
      ],
      { t: 14, c: col('#f2ead8'), brillo: 0.6 },
      44
    )
  for (let i = v0; i < M.nv; i++) {
    M.p[i * 3] += cu * 0.8
    M.p[i * 3 + 1] += yT
  }
}
/** La altura del líquido de un envase, para lo que flota o se mete en él. */
export const nivel = (es: string, lleno: number) => {
  const d = DENTRO[es]
  return d
    ? mez(d[1], d[2], lleno)
    : es === 'olla'
      ? 0.05 + 0.6 * lleno
      : es === 'bol'
        ? 0.05 + 0.34 * lleno
        : es === 'sarten'
          ? 0.04 + 0.12 * lleno
          : es === 'olla_barro'
            ? mez(0.07, 1, lleno)
            : 0
}
const METAL = (c = '#b9bcc0'): Tinta => ({ t: 15, c: col(c), brillo: 0.9 })
function sarten({ M, W, t }: Lienzos, c: Cosa) {
  const neg: Tinta = { t: 14, c: col(c.color ?? '#2b2a2c'), brillo: 0.35 }
  torno(
    M,
    [
      [0.001, 0],
      [0.62, 0],
      [0.68, 0.03],
      [0.84, 0.24],
      [0.86, 0.25],
      [0.84, 0.26]
    ],
    METAL('#8f9397'),
    60
  )
  torno(
    M,
    [
      [0.001, 0.03],
      [0.61, 0.03],
      [0.67, 0.06],
      [0.84, 0.26]
    ],
    neg,
    60
  )
  liquido(
    W,
    [
      [0.001, 0.03],
      [0.61, 0.03],
      [0.67, 0.06],
      [0.84, 0.26]
    ],
    0.03,
    mez(0.03, 0.19, c.lleno),
    c.liquido,
    t,
    0,
    50
  )
  M.tubo(
    [
      [0.82, 0.22, 0],
      [1.0, 0.27, 0],
      [1.3, 0.34, 0],
      [1.75, 0.37, 0],
      [1.9, 0.36, 0]
    ],
    (s) => 0.055 * (s < 0.1 ? 0.6 : 1) * (1 - 0.5 * paso(0.95, 1, s)),
    14,
    neg,
    undefined,
    (_, a) => 1 - 0.35 * Math.abs(Math.sin(a))
  )
}
function olla({ M, W, t }: Lienzos, c: Cosa) {
  const D: Perfil = [
    [0.001, 0.05],
    [0.62, 0.05],
    [0.66, 0.1],
    [0.66, 0.84]
  ]
  torno(
    M,
    [
      [0.001, 0],
      [0.64, 0],
      [0.7, 0.06],
      [0.7, 0.82],
      [0.73, 0.85],
      [0.7, 0.87],
      [0.66, 0.84]
    ],
    METAL(c.color),
    60
  )
  torno(M, D, METAL('#a5a8ab'), 60)
  liquido(W, D, 0.05, mez(0.05, 0.72, c.lleno), c.liquido, t, 0, 50)
  for (const s of [-1, 1])
    M.tubo(
      [
        [s * 0.68, 0.62, -0.2],
        [s * 0.86, 0.64, -0.17],
        [s * 0.92, 0.65, 0],
        [s * 0.86, 0.64, 0.17],
        [s * 0.68, 0.62, 0.2]
      ],
      () => 0.04,
      10,
      { t: 14, c: col('#2b2a2c'), brillo: 0.4 }
    )
  if (c.tapa > 0) {
    const v0 = M.nv
    torno(
      M,
      curva(
        [
          [0.001, 0.3],
          [0.09, 0.29],
          [0.07, 0.2],
          [0.3, 0.16],
          [0.6, 0.06],
          [0.73, 0]
        ],
        3
      ),
      METAL('#c6c9cc'),
      60
    )
    for (let i = v0; i < M.nv; i++) {
      M.p[i * 3] += (1 - c.tapa) * 1
      M.p[i * 3 + 1] += 0.87 + (1 - c.tapa) * 1.7
    }
  }
}
function bol({ M, W, t }: Lienzos, c: Cosa, plato = false) {
  const q: Tinta = { t: 14, c: col(c.color ?? '#f4ecdc'), brillo: 0.8, c2: col('#3f7f9a') }
  const D: Perfil = plato
    ? [
        [0.001, 0.05],
        [0.5, 0.05],
        [0.62, 0.1],
        [0.86, 0.15]
      ]
    : [
        [0.001, 0.06],
        [0.28, 0.07],
        [0.46, 0.18],
        [0.6, 0.46]
      ]
  const F: Perfil = plato
    ? [
        [0.001, 0],
        [0.45, 0],
        [0.5, 0.02],
        [0.84, 0.12],
        [0.88, 0.15],
        [0.86, 0.16]
      ]
    : [
        [0.001, 0],
        [0.24, 0],
        [0.26, 0.04],
        [0.5, 0.18],
        [0.63, 0.46],
        [0.62, 0.475],
        [0.6, 0.46]
      ]
  torno(M, curva(F, 3), q, 60, 0, (i) => (i > 3 * (F.length - 3) && i < 3 * (F.length - 2) ? 0.8 : 0))
  torno(M, curva(D, 3), q, 60)
  if (!plato) liquido(W, D, 0.06, mez(0.06, 0.4, c.lleno), c.liquido, t, 0, 50)
}
/** Un trapo: tirado con sus pliegues, o apretado (`abre` 0) en la mano que talla. */
function trapo({ M }: Lienzos, c: Cosa) {
  const n = 38
  const g = c.abre
  M.tela(
    n,
    n,
    (i, j, o) => {
      const u = (i / (n - 1)) * 2 - 1
      const v = (j / (n - 1)) * 2 - 1
      const r = Math.hypot(u, v)
      const ap = mez(0.5, 1, g)
      const pl =
        0.11 * Math.sin(u * 4.1 + v * 2.3 + c.s) + 0.07 * Math.sin(v * 6.3 - u * 3.1) + 0.045 * Math.sin(u * 11 + v * 7)
      o[0] = u * 0.8 * ap + 0.06 * Math.sin(v * 5)
      o[1] = Math.max(0.015, 0.05 + pl * mez(1.9, 0.75, g) + mez(0.34, 0.03, g) * Math.exp(-r * r * 2.4))
      o[2] = v * 0.62 * ap + 0.05 * Math.sin(u * 6)
      o[3] = u
      o[4] = v
    },
    { t: 16, c: entre(col(c.color ?? '#e9dfc8'), col('#8a9aa0'), c.moja * 0.4), c2: col('#c8503a'), brillo: 0.05 },
    false,
    (i, j) =>
      Math.abs(i - 5) < 1.5 || Math.abs(i - n + 6) < 1.5 || Math.abs(j - 5) < 1.5 || Math.abs(j - n + 6) < 1.5
        ? 0.85
        : 0
  )
}
function caja(M: Malla, a: V, b: V, q: Tinta, r = 0.03) {
  // una caja con las esquinas suaves
  const c = entre(a, b, 0.5)
  const h: V = [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2, (b[2] - a[2]) / 2]
  const R = Math.min(r, h[0], h[1], h[2])
  const at = (k: number, w: number) =>
    [-h[w], -h[w] + 0.42 * R, -h[w] + R, -0.34 * (h[w] - R), 0.34 * (h[w] - R), h[w] - R, h[w] - 0.42 * R, h[w]][k]
  // Cada punto de la cara, empujado hacia fuera desde la caja de adentro: los bordes de dos caras caen en el mismo sitio.
  const red = (x: V): [V, V] => {
    const d: V = [lim(x[0], R - h[0], h[0] - R), lim(x[1], R - h[1], h[1] - R), lim(x[2], R - h[2], h[2] - R)]
    const n = uni([x[0] - d[0], x[1] - d[1], x[2] - d[2]])
    return [mas(d, n, R), n]
  }
  for (const [e, u, v] of [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1]
  ] as const)
    for (const s of [-1, 1]) {
      const v0 = M.nv
      const ns: V[] = []
      M.tela(
        8,
        8,
        (i, j, o) => {
          const x: V = [0, 0, 0]
          x[e] = s * h[e]
          x[u] = at(s > 0 ? i : 7 - i, u)
          x[v] = at(j, v)
          o[3] = x[u]
          o[4] = x[v]
          const [p, n] = red(x)
          ns.push(n)
          for (let k = 0; k < 3; k++) o[k] = c[k] + p[k]
        },
        q
      )
      if (M.nv > v0) ns.forEach((n, i) => M.n.set(n, (v0 + i) * 3))
    }
}
function esponja({ M, T }: Lienzos, c: Cosa) {
  caja(
    M,
    [-0.5, 0.12, -0.3],
    [0.5, 0.36, 0.3],
    { t: 17, c: col(c.color ?? '#f2c14a'), c2: col('#b87f12'), brillo: 0.05, luz: 0.3 },
    0.09
  )
  caja(M, [-0.505, 0, -0.305], [0.505, 0.15, 0.305], { t: 16, c: col('#4c7f52'), brillo: 0.05, s: 1 }, 0.06)
  for (let i = 0; i < 46 * c.moja; i++) {
    const r = 0.03 + 0.06 * azar(i, 3)
    T.bulto(
      [(azar(i, 1) - 0.5) * 1.15, 0.02 + r * 0.4 + 0.07 * azar(i, 4), (azar(i, 2) - 0.5) * 0.9],
      [
        [r, 0, 0],
        [0, r, 0],
        [0, 0, r]
      ],
      { t: 30, c: col('#f2fbff'), brillo: 1, s: 2 },
      8,
      10
    )
  }
}
/** Un tallo abierto a lo largo: la piel, las células y los tubos por donde sube el agua. `k` es cuánto se abrió y `sube`, hasta
 *  dónde llegó el agua, de 0 a 1. */
export const TALLO = { z: 0.175, r: 0.052, alto: 0.5 }
function talloAbierto({ M, W, t }: Lienzos, k: number, sube: number, s: number) {
  const R = mez(0.016, TALLO.r, k)
  const z0 = mez(0.125, TALLO.z, k)
  const H = TALLO.alto
  const [m, w] = [M.nv, W.nv]
  const verde: Tinta = { t: 4, c: col('#6fb04a'), c2: col('#cfe08c'), luz: 0.6, brillo: 0.6, s }
  if (k < 0.05) {
    M.tubo(
      [
        [0, 0, z0],
        [0, H / 2, z0],
        [0, H, z0]
      ],
      () => R,
      9,
      verde
    )
    return
  }
  const n = 24
  const perfil = (r: number): Perfil => Array.from({ length: n }, (_, i) => [r, (H * i) / (n - 1)])
  torno(M, perfil(R), verde, 30, 1, undefined, (_, a) => 1 + 0.03 * Math.cos(a * 9))
  // la cara del corte: la orilla verde y las células
  const cara = (x0: number, x1: number, z: number, q: Tinta) =>
    M.tela(
      n,
      7,
      (i, j, o) => {
        o[0] = mez(x0, x1, j / 6)
        o[1] = (H * i) / (n - 1)
        o[2] = z
        o[3] = j / 6
        o[4] = i / n
      },
      q
    )
  // cada tubo, con su sitio y su ancho
  const TUBOS = [
    [-0.66, 0.075],
    [-0.37, 0.12],
    [0, 0.165],
    [0.39, 0.13],
    [0.68, 0.08]
  ]
  const pulpa: Tinta = { t: 26, c: col('#b4d07c'), brillo: 0.6, luz: 0.25 }
  let x0 = -0.9 * R
  for (const [q, r] of TUBOS) {
    cara(x0, (q - r) * R, 0, pulpa)
    x0 = (q + r) * R
  }
  cara(x0, 0.9 * R, 0, pulpa)
  for (const l of [-1, 1]) cara(l * 0.9 * R, l * R, 0.0012, { t: 4, c: col('#5c9f3c'), brillo: 0.7, luz: 0.3 })
  const lleno = sube * H * 1.06
  for (const [b, [q, r0]] of TUBOS.entries()) {
    const x = q * R
    const rt = r0 * R
    const media = (L: Malla, r: number, y0: number, y1: number, fondo: number, tinta: Tinta, f = 26) =>
      L.tela(
        f,
        9,
        (i, j, o) => {
          const a = (j / 8) * Math.PI
          o[0] = x + Math.cos(a) * r
          o[1] = mez(y0, y1, i / (f - 1))
          o[2] = fondo * Math.sin(a) * r
          o[3] = j / 8
          o[4] = (o[1] / r) * 0.1
        },
        tinta
      )
    media(M, rt, 0, H, -1, { t: 8, c: col('#5f7f38'), brillo: 0.6 })
    // los anillos que mantienen abierto el tubo
    for (let i = 0; i < 46; i++) {
      const y = (H * (i + 0.5)) / 46
      const p: V[] = []
      for (let j = 0; j <= 8; j++) {
        const a = (j / 8) * Math.PI
        p.push([x + Math.cos(a) * rt, y + 0.0016 * Math.cos(a), -Math.sin(a) * rt])
      }
      M.tubo(p, () => rt * 0.16, 5, { t: 4, c: col('#f0e7a8'), brillo: 0.8, luz: 0.4 })
    }
    const y1 = Math.min(H, lleno - 0.045 * azar(b, 61) * (1 - sube))
    if (y1 > 0.004) {
      const agua: Tinta = { t: 8, c: col('#0f6fb8'), c2: col('#49b4ec'), brillo: 1, luz: 0.5 }
      media(W, rt * 0.86, 0, y1, 0.42, { ...agua, t: 31, c: col('#3aa4e6'), s: 0 }, 40)
      M.tela(
        30,
        3,
        (i, j, o) => {
          o[0] = x + (j - 1) * rt * 0.8
          o[1] = (y1 * i) / 29
          o[2] = -rt * 0.25
          o[3] = j / 2
          o[4] = i
        },
        agua,
        false,
        (i) => 0.5 + 0.5 * Math.sin(i * 1.1 - t * 9 + b)
      )
      // lo que va en el agua: se ve que corre hacia arriba
      for (let i = 0; i < 16; i++) {
        const v = (azar(i * 5 + b, 62) + t * (0.55 + 0.2 * azar(i, 63))) % 1
        if (v * H > y1) continue
        const r = rt * (0.14 + 0.16 * azar(i, 64))
        M.bulto(
          [x + rt * 0.5 * Math.sin(i * 2.4 + v * 9), v * H, rt * 0.34],
          ejes([0, 1, 0], r, r * 1.5),
          { t: 10, c: col('#d8f6ff'), luz: 0.9 },
          5,
          7
        )
      }
      M.bulto([x, y1, 0], ejes([0, 1, 0], rt * 0.84, rt * 0.55), { t: 10, c: col('#bdeeff'), luz: 0.6 }, 6, 9)
    }
  }
  for (let i = m; i < M.nv; i++) M.p[i * 3 + 2] += z0
  for (let i = w; i < W.nv; i++) W.p[i * 3 + 2] += z0
}
/** Hierbas cortadas en ramo: tallos juntos y hojas abiertas. `corta` les quita la punta; `mustia` las dobla. La base es el corte. */
function ramo(l: Lienzos, c: Cosa, ancha = false) {
  const { M, a } = l
  talloAbierto(l, c.abre, c.tapa, c.s)
  const quieto: Aire = { ...a, fuerza: a.fuerza * 0.25 }
  // acostado, lo que cuelga cae hacia la mesa (`reposa`) y no hacia los tallos
  const cae = c.mustia * (1 - 0.72 * Math.abs(Math.sin(c.vuelca)))
  for (let i = 0; i < 30; i++) {
    const az = i * 2.39996
    const q = Math.sqrt((i + 0.5) / 30)
    const b: V = [Math.cos(az) * 0.13 * q, 0.19 * 0 + 0.02 * azar(i, 4), Math.sin(az) * 0.13 * q]
    const v = mas(b, [Math.cos(az) * 0.02 * q, 0.5, Math.sin(az) * 0.02 * q])
    M.tubo(
      [b, entre(b, v, 0.5), v],
      () => 0.016,
      7,
      {
        t: 4,
        c: entre(col('#9fce78'), col('#9a8a4a'), c.mustia * 0.85),
        c2: entre(col('#e8efc0'), col('#a8935a'), c.mustia * 0.85),
        luz: 0.6 - 0.35 * c.mustia,
        brillo: 0.55 - 0.4 * c.mustia,
        s: i
      },
      (k) => (k ? 0 : 0.9)
    )
    M.bulto(b, ejes([0, 1, 0], 0.0155, 0.004), { t: 4, c: col('#dfe8b0'), luz: 0.5, brillo: 0.6 }, 5, 8)
    if (c.corta < 1) {
      const e = c.corta
      const f: V = [b[0] * (1 + e * 2.5) + e * 0.15, b[1] - 0.16 - e * 0.55, b[2] * (1 + e * 2.5)]
      M.tubo([mas(f, [e * 0.05 * (i % 3), 0.15, 0]), f], () => 0.0155, 6, {
        t: 4,
        c: entre(col('#9fce78'), col('#a98a52'), 0.6),
        luz: 0.3,
        s: i
      })
    }
    ramita(
      M,
      v,
      [Math.cos(az) * 0.5 * q, 1, Math.sin(az) * 0.5 * q],
      0.92 * (0.8 + 0.3 * azar(i, 5)),
      1,
      i + c.s * 40,
      quieto,
      cae * (0.75 + 0.4 * azar(i, 6)),
      ancha,
      c.mustia * (0.8 + 0.3 * azar(i, 7))
    )
  }
  M.tela(
    5,
    20,
    (i, j, o) => {
      const t = (j / 20) * 6.2832
      const r = 0.155 + 0.012 * Math.sin(((i / 4) * 2 - 1) * 1.5)
      o[0] = Math.cos(t) * r
      o[1] = 0.42 + 0.05 * (i / 4) + 0.01 * Math.sin(t)
      o[2] = Math.sin(t) * r
      o[3] = j / 20
      o[4] = i / 4
    },
    { t: 14, c: col('#d6402f'), brillo: 0.3 },
    true
  )
}
/** Una bolsa que cae floja encima de algo: hondas arrugas y la boca abierta abajo. */
function bolsa({ T }: Lienzos, c: Cosa) {
  const n = 54
  const f: Perfil = curva(
    [
      [0.001, 1.46],
      [0.22, 1.43],
      [0.5, 1.22],
      [0.64, 0.82],
      [0.62, 0.42],
      [0.56, 0.1],
      [0.6, 0]
    ],
    4
  )
  torno(
    T,
    f,
    { t: 33, c: col(c.color ?? '#eef6f8'), brillo: 1, s: c.s },
    n,
    0,
    undefined,
    (v, a) =>
      1 +
      (0.035 + 0.06 * v) * Math.sin(a * 7 + v * 5 + c.s) +
      0.035 * Math.sin(a * 13 - v * 9) +
      0.02 * Math.sin(a * 29 + v * 16)
  )
}
function hielo({ T, W }: Lienzos, c: Cosa) {
  const n = 3
  for (let i = 0; i < n; i++) {
    const k = 0.26 * (1 - c.corta * 0.85)
    const x = [-0.27, 0.22, -0.02][i]
    const y = [k, k, k * 2.75][i]
    const g = i * 0.7 + 0.3
    const v0 = T.nv
    const e = 0.16
    T.tela(
      13,
      20,
      (p, q, o) => {
        const v = (p / 12) * Math.PI
        const a = (q / 20) * 6.2832
        const s: V = [Math.sin(v) * Math.cos(a), -Math.cos(v), Math.sin(v) * Math.sin(a)]
        const m = (s[0] ** 8 + s[1] ** 8 + s[2] ** 8) ** (-1 / 8)
        const r = mez(m, 1, e + c.corta * 0.5) * k
        const X = s[0] * r
        const Z = s[2] * r
        o[0] = x + X * Math.cos(g) - Z * Math.sin(g)
        o[1] = y + s[1] * r
        o[2] = X * Math.sin(g) + Z * Math.cos(g) + (i === 2 ? 0.05 : 0)
        o[3] = q / 20
        o[4] = p / 12
      },
      { t: 32, c: col('#dff3fb'), brillo: 1, s: i },
      true
    )
    void v0
  }
  if (c.corta > 0.03) {
    const R = 0.85 * Math.sqrt(c.corta)
    W.tela(
      6,
      40,
      (i, j, o) => {
        const r = (i / 5) * R * (1 + 0.12 * Math.sin((j / 40) * 6.283 * 3 + 1))
        const a = (j / 40) * 6.2832
        o[0] = Math.cos(a) * r
        o[1] = 0.022 * (1 - (i / 5) ** 4) + 0.002
        o[2] = Math.sin(a) * r * 0.7
        o[3] = i / 5
        o[4] = a
      },
      { t: 31, c: col(c.liquido), brillo: 1, s: 1 },
      true
    )
  }
}
/** Un cuchillo de cocinero: la hoja ancha con su filo claro, el mango con remaches. El filo mira abajo y la punta, a la izquierda. */
function cuchillo({ M }: Lienzos, c: Cosa) {
  const L = 1.75
  const hoja = (z: number) =>
    M.tela(
      26,
      9,
      (i, j, o) => {
        const v = i / 25
        const u = j / 8
        const lomo = 0.14 - 0.13 * paso(0.5, 1, v) ** 1.6
        const filo = -0.27 + 0.26 * paso(0.42, 1, v) ** 2
        o[0] = -v * L
        o[1] = mez(lomo, filo, u)
        o[2] = z * (1 - paso(0.72, 1, u)) * (1 - 0.6 * v)
        o[3] = v
        o[4] = u
      },
      { ...METAL('#8b979f'), c2: col('#ffffff'), luz: 0.16 },
      false,
      // el brillo de la ventana le cruza la hoja de lado, y el filo va claro
      (i, j) => (j > 5 ? 1 : 0.15 + 0.85 * Math.exp(-(((i / 25 - 0.34 - j * 0.02) / 0.11) ** 2)) + 0.05 * j)
    )
  hoja(0.022)
  hoja(-0.022)
  caja(M, [-0.06, -0.26, -0.03], [0.05, 0.15, 0.03], METAL('#c9ced3'), 0.012)
  const mango: V[] = Array.from({ length: 12 }, (_, i) => [0.04 + i * 0.078, 0.06 - 0.05 * Math.sin((i / 11) * 2.6), 0])
  M.tubo(
    mango,
    (q) => 0.088 + 0.014 * Math.sin(q * 6.3) + 0.018 * q,
    16,
    { t: 19, c: col(c.color ?? '#4a2416'), brillo: 0.7, s: 0 },
    undefined,
    (_, a) => 1 - 0.3 * Math.abs(Math.sin(a))
  )
  M.bulto(mango[11], ejes([1, 0, 0], 0.08, 0.05), { t: 19, c: col(c.color ?? '#4a2416'), brillo: 0.7 }, 8, 14)
  for (const i of [2, 5, 8])
    for (const z of [-1, 1])
      M.bulto(mas(mango[i], [0, 0, z * 0.07]), ejes([0, 0, 1], 0.022, 0.02), METAL('#d9c48a'), 6, 10)
}
function tabla({ M }: Lienzos, c: Cosa) {
  caja(M, [-1.15, 0, -0.62], [1.15, 0.09, 0.62], { t: 19, c: col(c.color ?? '#c88f52'), brillo: 0.25 }, 0.03)
}
function huevo({ M }: Lienzos, c: Cosa) {
  M.bulto(
    [0, 0.27, 0],
    [
      [0.21, 0, 0],
      [0, 0.28, 0],
      [0, 0, 0.21]
    ],
    { t: 24, c: col(c.color ?? '#e2b48c'), c2: col('#c98f66'), brillo: 0.3 },
    18,
    26,
    (v) => 1 + 0.12 * Math.sin(v * 3.14) * (0.5 - v)
  )
}
function limon({ M }: Lienzos, c: Cosa, color = '#f6d32b') {
  const p = c.corta
  const r = 0.28
  const q: Tinta = { t: 24, c: col(c.color ?? color), c2: col('#c8b82a'), brillo: 0.6, luz: 0.3, s: 9 }
  if (p < 0.5) {
    M.bulto(
      [0, r, 0],
      [
        [r * 1.22, 0, 0],
        [0, r, 0],
        [0, 0, r]
      ],
      q,
      20,
      28,
      (v, a) => 1 + 0.02 * Math.sin(a * 9 + v * 20)
    )
    for (const s of [-1, 1])
      M.bulto(
        [s * r * 1.2, r, 0],
        [
          [r * 0.2, 0, 0],
          [0, r * 0.2, 0],
          [0, 0, r * 0.2]
        ],
        q,
        6,
        10
      )
    return
  }
  for (const s of [-1, 1]) {
    const o: V = [s * 0.4, r * 0.95, 0.1]
    M.tela(
      12,
      30,
      (i, j, e) => {
        const v = (i / 11) * (Math.PI / 2)
        const a = (j / 30) * 6.2832
        e[0] = o[0] + Math.cos(a) * r * Math.sin(v)
        e[1] = o[1] + Math.sin(a) * r * Math.sin(v)
        e[2] = o[2] - Math.cos(v) * r * 1.15
        e[3] = j / 30
        e[4] = i / 11
      },
      q,
      true
    )
    M.tela(
      9,
      41,
      (i, j, e) => {
        const R = (i / 8) * r
        const a = (j / 40) * 6.2832
        e[0] = o[0] + Math.cos(a) * R
        e[1] = o[1] + Math.sin(a) * R
        e[2] = o[2] + 0.004
        e[3] = a
        e[4] = i / 8
      },
      { t: 25, c: col('#fbe98a'), c2: col('#fffbe6'), brillo: 0.9, luz: 0.6 },
      false,
      (i, j) => (i === 8 || i === 0 || (i > 1 && j % 4 === 0) ? 1 : 0)
    )
  }
}
function manzana({ M }: Lienzos, c: Cosa) {
  const r = 0.34
  M.bulto(
    [0, r * 0.95, 0],
    [
      [r, 0, 0],
      [0, r * 0.95, 0],
      [0, 0, r]
    ],
    { t: 24, c: col(c.color ?? '#c62a24'), c2: col('#f0c25a'), brillo: 0.9, luz: 0.2, s: 4 },
    22,
    30,
    (v, a) =>
      1 - 0.3 * Math.exp(-((1 - v) ** 2) * 60) - 0.16 * Math.exp(-(v ** 2) * 70) + 0.03 * Math.cos(a * 5) * (1 - v),
    (i, j) => 0.6 * paso(0.75, 1, i / 21) + 0.25 * azar(j, 2)
  )
  M.tubo(
    [
      [0, r * 1.62, 0],
      [0.02, r * 1.9, 0],
      [0.07, r * 2.1, 0]
    ],
    () => 0.018,
    6,
    { t: 19, c: col('#5a3a20') }
  )
}
function papa({ M }: Lienzos, c: Cosa) {
  M.bulto(
    [0, 0.25, 0],
    [
      [0.4, 0, 0],
      [0, 0.26, 0],
      [0, 0, 0.28]
    ],
    { t: 22, c: col(c.color ?? '#c79a5e'), brillo: 0.12 },
    18,
    26,
    (v, a) =>
      1 +
      0.07 * Math.sin(a * 2 + 1) * Math.sin(v * 5) +
      0.04 * Math.sin(a * 5 + v * 8) -
      0.05 * Math.exp(-(((a - 1.3) ** 2 + (v - 0.5) ** 2) * 60))
  )
}
function platano({ M }: Lienzos, c: Cosa) {
  for (let k = 0; k < 3; k++) {
    const pts: V[] = []
    for (let i = 0; i < 16; i++) {
      const q = i / 15
      const an = -0.9 + q * 1.9
      pts.push([Math.sin(an) * 0.75, 0.95 - Math.cos(an) * 0.75 + k * 0.03, (k - 1) * 0.2 * (1 - q * 0.6)])
    }
    M.tubo(
      pts,
      (q) => 0.125 * Math.sin(Math.PI * mez(0.06, 0.95, q)) ** 0.4,
      10,
      {
        t: 24,
        c: entre(col(c.color ?? '#f7cf38'), col('#5a3a1c'), c.mustia * 0.7),
        c2: col('#4a3018'),
        brillo: 0.35,
        luz: 0.2,
        s: k + 6
      },
      (i) => (i < 1 || i > 14 ? 1 : 0),
      (_, a) => 1 + 0.07 * Math.cos(a * 5)
    )
  }
}
function zanahoriaSuelta({ M, a }: Lienzos, c: Cosa) {
  const pts: V[] = []
  for (let i = 0; i < 26; i++) {
    const q = i / 25
    pts.push([-0.7 + 1.45 * q, 0.16 * (1 - q * 0.75), 0.03 * Math.sin(q * 5)])
  }
  M.tubo(
    pts,
    (q) => 0.16 * (1 - q) ** 0.55 * paso(-0.1, 0.06, q) + 0.005,
    16,
    { t: 5, c: col('#ef7d1c'), c2: col('#ffa54a'), luz: 0.3, brillo: 0.3 },
    undefined,
    (i) => 1 + 0.035 * Math.sin(i * 2.7)
  )
  for (let i = 0; i < 6; i++)
    ramita(
      M,
      [-0.7, 0.16, 0],
      [-1, 0.5 + 0.2 * Math.sin(i * 2), Math.cos(i * 2.1) * 0.5],
      0.6,
      1,
      i,
      { ...a, fuerza: 0 },
      0.2 + c.mustia
    )
}
/** Otra cosa del catálogo, puesta dentro de la que se dibuja. */
function pon(l: Lienzos, es: string, p: V, o: Partial<Cosa> = {}) {
  cosa(l, es, {
    p,
    k: 1,
    giro: 0,
    vuelca: 0,
    lleno: 0,
    corte: 0,
    tapa: 0,
    abre: 0,
    mustia: 0,
    corta: 0,
    moja: 0,
    hierve: 0,
    s: 3,
    liquido: '#9fd0e8',
    ...o
  })
}
/** El refrigerador abierto, con lo de una casa: repisas de vidrio, el cajón de las verduras, la luz de arriba y la puerta con sus
 *  huevos y botellas. La repisa del medio queda en y = 0. */
function refri(l: Lienzos, c: Cosa) {
  const { M, T } = l
  const b: Tinta = { t: 14, c: col('#dfe9ec'), brillo: 0.5, s: 7 }
  const d: Tinta = { ...b, c: col('#a9c3cf'), brillo: 0.35 }
  const [w, y0, y1, zf, zb] = [1.5, -2.6, 3.6, 0.35, -1.7]
  const e = 0.16
  caja(M, [-w - e, y0, zb - e], [w + e, y1, zb], d)
  for (const s of [-1, 1]) {
    caja(M, [s > 0 ? w + 0.03 : -w - e, y0, zb], [s > 0 ? w + e : -w - 0.03, y1, zf], b, 0.05)
    caja(M, [s > 0 ? w : -w - 0.04, y0, zb], [s > 0 ? w + 0.04 : -w, y1, zf - 0.06], d, 0.01)
    for (let i = 0; i < 9; i++) {
      const y = -2.1 + i * 0.66
      caja(
        M,
        [s > 0 ? w - 0.05 : -w, y, zb],
        [s > 0 ? w : -w + 0.05, y + 0.05, zf - 0.2],
        { ...d, c: col('#c4d8e0') },
        0.02
      )
    }
  }
  for (let i = 0; i < 9; i++)
    caja(M, [-1.32 + i * 0.31, y0, zb - 0.01], [-1.16 + i * 0.31, y1, zb + 0.035], { ...d, c: col('#b9d0da') }, 0.02)
  caja(M, [-w - e, y1, zb - e], [w + e, y1 + 0.18, zf], b, 0.05)
  caja(M, [-w, y0, zb], [w, y0 + 0.12, zf], d)
  for (const y of [-0.06, 2.3]) {
    caja(T, [-w, y, zb + 0.05], [w, y + 0.05, zf - 0.12], { t: 30, c: col('#d6efe9'), brillo: 1, s: 3 }, 0.01)
    caja(M, [-w, y - 0.03, zf - 0.13], [w, y + 0.07, zf - 0.07], { t: 15, c: col('#cfd6da'), brillo: 0.8 }, 0.02)
  }
  // la luz, arriba y en los cantos
  caja(M, [-0.85, y1 - 0.1, -0.7], [0.85, y1 - 0.02, 0.05], { t: 23, c: col('#eafaff'), luz: 1.5 }, 0.02)
  for (const s of [-1, 1])
    caja(
      M,
      [s * 1.43 - 0.02, 0.15, zb + 0.06],
      [s * 1.43 + 0.02, 2.1, zb + 0.1],
      { t: 23, c: col('#dff6ff'), luz: 0.9 },
      0.01
    )
  // el cajón de las verduras
  caja(T, [-1.42, -1.7, -1.5], [1.42, -0.42, 0.18], { t: 30, c: col('#cfeaf2'), brillo: 1, s: 3 }, 0.06)
  caja(M, [-1.44, -0.44, 0.1], [1.44, -0.34, 0.24], { t: 14, c: col('#eef5f6'), brillo: 0.7 }, 0.03)
  for (let i = 0; i < 4; i++)
    pon(l, 'zanahoria', [-0.95 + 0.06 * i, -1.5 + 0.17 * i, -0.3 - 0.2 * (i % 2)], { giro: 0.2 * i, s: i })
  for (let i = 0; i < 5; i++)
    pon(l, 'tomate', [0.25 + 0.5 * (i % 3), -1.6 + 0.42 * Math.floor(i / 3), -0.35 - 0.3 * (i % 2)], { k: 0.9, s: i })
  // las repisas
  const bote = (x: number, y: number, z: number, k: number, r: number, tono: string, tapa: string) => {
    M.tubo(
      Array.from({ length: 18 }, (_, i): V => [x, y + (k * i) / 17, z]),
      (v) => r * (v < 0.04 ? 0.9 : v < 0.7 ? 1 : mez(1, 0.5, paso(0.7, 0.88, v))),
      26,
      { t: 14, c: col(tono), brillo: 0.75 }
    )
    M.tubo(
      [0, 0.5, 0.98, 1].map((q): V => [x, y + k + 0.13 * q, z]),
      (q) => (q > 0.99 ? 0.001 : r * 0.56),
      22,
      { t: 14, c: col(tapa), brillo: 0.6 }
    )
  }
  const caja_ = (x: number, y: number, z: number, an: number, al: number, tono: string, tapa: string) => {
    caja(M, [x - an, y, z - an * 0.7], [x + an, y + al, z + an * 0.7], { t: 14, c: col(tono), brillo: 0.6 }, 0.05)
    caja(
      M,
      [x - an - 0.03, y + al - 0.02, z - an * 0.7 - 0.03],
      [x + an + 0.03, y + al + 0.07, z + an * 0.7 + 0.03],
      { t: 14, c: col(tapa), brillo: 0.6 },
      0.03
    )
  }
  bote(1.18, 0, -1.2, 1.3, 0.24, '#f6efdf', '#3f8fc4')
  bote(-1.14, 0, -1.15, 0.72, 0.25, '#a8321e', '#d9b458')
  bote(-0.66, 0, -1.42, 0.56, 0.2, '#d9a02a', '#f2ead8')
  caja_(0.62, 0, -1.42, 0.3, 0.34, '#5f9fb8', '#e9f3f5')
  caja_(0.6, 0.41, -1.42, 0.27, 0.26, '#d98a4a', '#f6ead6')
  pon(l, 'limon', [0.88, 0, -0.62], { k: 0.62, s: 4 })
  pon(l, 'limon', [1.24, 0, -0.5], { k: 0.6, giro: 1.2, s: 6 })
  caja_(-0.85, 2.36, -1.0, 0.45, 0.4, '#c9523a', '#f6ead6')
  bote(0.05, 2.36, -1.2, 0.8, 0.2, '#7fa84a', '#2f5f3a')
  for (let i = 0; i < 3; i++) pon(l, 'naranja', [0.62 + 0.34 * i, 2.36, -0.9 - 0.2 * (i % 2)], { k: 0.55, s: i })
  const an = mez(0.02, 1.95, c.abre)
  const P = (x: number, y: number, z: number): V => [
    w + e + x * -Math.cos(an) + z * Math.sin(an),
    y,
    zf + 0.02 + x * Math.sin(an) + z * Math.cos(an)
  ]
  const v0 = [M.nv, T.nv, l.W.nv]
  const A = 2 * (w + e)
  caja(M, [0, y0, 0], [A, y1 + 0.18, 0.18], { ...b, c: col(c.color ?? '#c9ded9') }, 0.06)
  caja(M, [0.12, y0 + 0.15, -0.07], [A - 0.12, y1, 0.01], d, 0.04)
  for (const y of [-1.7, -0.2, 1.3]) {
    caja(M, [0.2, y, -0.5], [A - 0.2, y + 0.06, -0.02], { ...d, c: col('#c4d8e0') }, 0.02)
    caja(T, [0.2, y + 0.05, -0.5], [A - 0.2, y + 0.34, -0.46], { t: 30, c: col('#d6efe9'), brillo: 1, s: 3 }, 0.02)
  }
  for (let i = 0; i < 6; i++) pon(l, 'huevo', [0.5 + 0.4 * i, 1.36, -0.26], { k: 0.72, s: i })
  bote(0.55, -0.14, -0.26, 0.95, 0.17, '#8a2f1e', '#f2ead8')
  bote(1.0, -0.14, -0.26, 0.75, 0.17, '#e2b23a', '#c9402c')
  bote(1.5, -0.14, -0.26, 1.05, 0.19, '#5f8f4a', '#f2ead8')
  pon(l, 'botella', [2.15, -0.14, -0.26], { k: 0.66, lleno: 0.9, liquido: '#e08a2a', tapa: 1 })
  bote(0.7, -1.64, -0.26, 1.15, 0.2, '#f6efdf', '#c9402c')
  bote(1.3, -1.64, -0.26, 1.1, 0.19, '#3f7f9a', '#e9f3f5')
  for (const [L, n] of [
    [M, v0[0]],
    [T, v0[1]],
    [l.W, v0[2]]
  ] as [Malla, number][])
    for (let i = n; i < L.nv; i++) {
      L.p.set(P(L.p[i * 3], L.p[i * 3 + 1], L.p[i * 3 + 2]), i * 3)
      const nx = L.n[i * 3]
      const nz = L.n[i * 3 + 2]
      L.n[i * 3] = -nx * Math.cos(an) + nz * Math.sin(an)
      L.n[i * 3 + 2] = nx * Math.sin(an) + nz * Math.cos(an)
    }
}
/** El fregadero partido por la mitad: la tina, el desagüe y el tubo con su curva, donde se queda agua. */
function desague({ M, W, t }: Lienzos, c: Cosa) {
  const q: Tinta = { t: 15, c: col('#c3c8cc'), brillo: 0.85 }
  const R = 0.1
  M.tela(
    20,
    30,
    (i, j, o) => {
      const v = i / 19
      const a = Math.PI + (j / 29) * Math.PI
      const r = v < 0.5 ? mez(R, 0.98, v * 2) : 0.98 + 0.06 * (v - 0.5) * 2
      o[0] = Math.cos(a) * r
      o[1] = v < 0.5 ? -0.72 + 0.05 * v : mez(-0.69, 0.02, (v - 0.5) * 2)
      o[2] = Math.sin(a) * r * 0.9
      o[3] = j / 29
      o[4] = v
    },
    q
  )
  caja(M, [1.04, -0.13, -2.1], [2.3, 0, 0], { t: 22, c: col('#d9d0c2'), brillo: 0.5 }, 0.02)
  caja(M, [-2.3, -0.13, -2.1], [-1.04, 0, 0], { t: 22, c: col('#d9d0c2'), brillo: 0.5 }, 0.02)
  // El mueble de abajo por dentro, con lo que se guarda ahí.
  const ma: Tinta = { t: 19, c: col('#8a6a48'), brillo: 0.15, s: 4 }
  caja(M, [-2.3, -2.75, -1.75], [2.3, -0.1, -1.66], ma, 0.01)
  caja(M, [-2.3, -2.75, -1.75], [2.3, -2.62, 0.02], { ...ma, c: col('#a5815a') }, 0.02)
  for (const s of [-1, 1]) caja(M, [s * 2.3 - 0.06, -2.75, -1.75], [s * 2.3 + 0.06, -0.1, 0.04], ma, 0.02)
  for (const [x, z, k, tono] of [
    [-1.55, -1.0, 1.05, '#c9805a'],
    [-1.05, -1.25, 0.85, '#7fa39a'],
    [1.55, -1.1, 1, '#d9b45f']
  ] as [number, number, number, string][])
    M.tubo(
      Array.from({ length: 16 }, (_, i): V => [x, -2.62 + (k * i) / 15, z]),
      (v) => (v < 0.06 ? 0.19 : v < 0.62 ? 0.21 : v < 0.82 ? mez(0.21, 0.08, paso(0.62, 0.82, v)) : 0.08),
      20,
      { t: 14, c: col(tono), brillo: 0.6 }
    )
  const eje: V[] = []
  for (let i = 0; i <= 12; i++) eje.push([0, mez(-0.7, -1.45, i / 12), 0])
  for (let i = 1; i <= 16; i++) {
    const a = Math.PI + (i / 16) * Math.PI
    eje.push([0.3 + Math.cos(a) * 0.3, -1.45 + Math.sin(a) * 0.3, 0])
  }
  for (let i = 1; i <= 4; i++) eje.push([0.6, -1.45 + i * 0.07, 0])
  for (let i = 1; i <= 10; i++) {
    const a = Math.PI - (i / 10) * (Math.PI / 2)
    eje.push([0.8 + Math.cos(a) * 0.2, -1.17 + Math.sin(a) * 0.2, 0])
  }
  for (let i = 1; i <= 8; i++) eje.push([0.8 + i * 0.18, -0.97 - i * 0.004, 0])
  const media = (L: Malla, r: number, z: number, qq: Tinta, d0 = 0, d1 = eje.length - 1, llena?: (x: V) => number) =>
    L.tela(
      d1 - d0 + 1,
      15,
      (i, j, o) => {
        const k = i + d0
        const A = eje[Math.max(0, k - 1)]
        const B = eje[Math.min(eje.length - 1, k + 1)]
        const T = uni([B[0] - A[0], B[1] - A[1], 0])
        const N: V = [-T[1], T[0], 0]
        const a = (j / 14) * Math.PI
        const f = llena ? llena(eje[k]) : 1
        const u = Math.cos(a) * r
        for (let n = 0; n < 2; n++) o[n] = eje[k][n] + N[n] * u
        if (llena) o[1] = Math.min(o[1], f)
        o[2] = z - Math.sin(a) * r * (llena ? 0.9 : 1)
        o[3] = j / 14
        o[4] = k * 0.06
      },
      qq
    )
  const pl: Tinta = { t: 14, c: col(c.color ?? '#e9e6df'), brillo: 0.5 }
  media(M, 0.135, 0, pl)
  media(M, R, 0.002, { ...pl, c: col('#c9c5bb') })
  for (const s of [-1, 1])
    M.tela(
      eje.length,
      2,
      (i, j, o) => {
        const A = eje[Math.max(0, i - 1)]
        const B = eje[Math.min(eje.length - 1, i + 1)]
        const T = uni([B[0] - A[0], B[1] - A[1], 0])
        const r = (j ? 0.135 : R) * s
        o[0] = eje[i][0] - T[1] * r
        o[1] = eje[i][1] + T[0] * r
        o[2] = 0.003
        o[3] = j
        o[4] = i
      },
      { ...pl, c: col('#fffdf6') }
    )
  const tope = mez(-1.5, -1.12, c.lleno)
  W.tela(
    28,
    9,
    (i, j, o) => {
      const k = mez(4, 32, i / 27)
      const n = Math.floor(k)
      const f = k - n
      const A = eje[n]
      const B = eje[Math.min(eje.length - 1, n + 1)]
      const T = uni([B[0] - A[0], B[1] - A[1], 0])
      const u = ((j / 8) * 2 - 1) * R * 0.98
      o[0] = mez(A[0], B[0], f) - T[1] * u
      o[1] = Math.min(tope + 0.006 * Math.sin(t * 3 + i), mez(A[1], B[1], f) + T[0] * u)
      o[2] = 0.02
      o[3] = u
      o[4] = i / 27
    },
    { t: 31, c: col(c.liquido), brillo: 1, s: 2 }
  )
}
function mancha({ M }: Lienzos, c: Cosa) {
  const g = 1 - c.corta
  if (g <= 0.02) return
  for (let k = 0; k < 7; k++) {
    const x = (azar(k, 1) - 0.5) * 0.9
    const z = (azar(k, 2) - 0.5) * 0.6
    const R = (0.14 + 0.2 * azar(k, 3)) * g
    M.tela(
      4,
      52,
      (i, j, o) => {
        const a = (j / 52) * 6.2832
        const r = (i / 3) * R * (1 + 0.16 * Math.sin(a * 3 + k) + 0.05 * Math.sin(a * 5 + k * 2))
        o[0] = x + Math.cos(a) * r
        o[1] = 0.004 + 0.014 * (1 - (i / 3) ** 3)
        o[2] = z + Math.sin(a) * r
        o[3] = i / 3
        o[4] = a
      },
      { t: 24, c: col(c.color ?? '#8a4a1e'), brillo: 0.9 },
      true
    )
  }
}

/** Cada cosa del catálogo: cómo se dibuja y cuánto mide (ancho y alto), para la cámara y para ponerle otra encima. */
type Hace = (l: Lienzos, c: Cosa) => void
export const COSAS: Record<
  string,
  { es: string; haz: Hace; ancho: number; alto: number; lugar: 'huerto' | 'cocina' | 'ambos'; guarda?: boolean }
> = {
  olla_barro: { es: 'olla de barro', haz: ollaBarro, ancho: 1.12, alto: 1.3, lugar: 'huerto', guarda: true },
  maceta: { es: 'maceta', haz: maceta, ancho: 1.24, alto: 0.93, lugar: 'ambos' },
  regadera: { es: 'regadera', haz: regadera, ancho: 1.7, alto: 1.2, lugar: 'ambos' },
  paja: { es: 'paja', haz: (l, c) => monton(l, c, 'paja'), ancho: 3.6, alto: 0.2, lugar: 'huerto' },
  composta: { es: 'composta', haz: (l, c) => monton(l, c, 'composta'), ancho: 3.6, alto: 0.2, lugar: 'huerto' },
  hojas_secas: { es: 'hojas secas', haz: (l, c) => monton(l, c, 'hojas'), ancho: 3.6, alto: 0.2, lugar: 'huerto' },
  piedra: { es: 'piedra', haz: piedra, ancho: 0.84, alto: 0.46, lugar: 'ambos' },
  estaca: { es: 'estaca', haz: ({ M }) => estaca(M, [0, 0, 0], 2.9), ancho: 0.1, alto: 2.9, lugar: 'huerto' },
  vaso: { es: 'vaso', haz: (l, c) => envase(l, c, 'vaso'), ancho: 0.8, alto: 1.18, lugar: 'ambos', guarda: true },
  frasco: { es: 'frasco', haz: (l, c) => envase(l, c, 'frasco'), ancho: 0.94, alto: 1.4, lugar: 'ambos', guarda: true },
  botella: {
    es: 'botella',
    haz: (l, c) => envase(l, c, 'botella'),
    ancho: 0.7,
    alto: 1.92,
    lugar: 'ambos',
    guarda: true
  },
  sarten: { es: 'sartén', haz: sarten, ancho: 1.72, alto: 0.27, lugar: 'cocina', guarda: true },
  olla: { es: 'olla', haz: olla, ancho: 1.5, alto: 0.87, lugar: 'cocina', guarda: true },
  bol: { es: 'bol', haz: bol, ancho: 1.26, alto: 0.48, lugar: 'cocina', guarda: true },
  plato: { es: 'plato', haz: (l, c) => bol(l, c, true), ancho: 1.76, alto: 0.16, lugar: 'cocina', guarda: true },
  trapo: { es: 'trapo', haz: trapo, ancho: 1.6, alto: 0.2, lugar: 'cocina' },
  esponja: { es: 'esponja', haz: esponja, ancho: 1, alto: 0.36, lugar: 'cocina' },
  mancha: { es: 'mancha', haz: mancha, ancho: 1, alto: 0.03, lugar: 'cocina' },
  cuchillo: { es: 'cuchillo', haz: cuchillo, ancho: 2, alto: 0.2, lugar: 'cocina' },
  tabla: { es: 'tabla', haz: tabla, ancho: 2.3, alto: 0.09, lugar: 'cocina', guarda: true },
  bolsa: { es: 'bolsa', haz: bolsa, ancho: 1.3, alto: 1.46, lugar: 'cocina' },
  hielo: { es: 'hielo', haz: hielo, ancho: 0.9, alto: 0.95, lugar: 'cocina' },
  refri: { es: 'refrigerador', haz: refri, ancho: 3.3, alto: 5.5, lugar: 'cocina', guarda: true },
  desague: { es: 'desagüe', haz: desague, ancho: 2.3, alto: 1.8, lugar: 'cocina' },
  ramo: { es: 'ramo de hierbas', haz: ramo, ancho: 0.95, alto: 1.5, lugar: 'cocina' },
  ramo_albahaca: { es: 'ramo de albahaca', haz: (l, c) => ramo(l, c, true), ancho: 1, alto: 1.5, lugar: 'cocina' },
  tomate: {
    es: 'tomate',
    haz: ({ M }, c) => tomate(M, [0, 0.28, 0], 0.32, 1, c.s),
    ancho: 0.64,
    alto: 0.6,
    lugar: 'cocina'
  },
  chile: {
    es: 'chile',
    haz: ({ M }, c) => frutoChile(M, [0, 0.95, 0], 0.9, 1, c.s),
    ancho: 0.3,
    alto: 0.95,
    lugar: 'cocina'
  },
  cebolla: {
    es: 'cebolla',
    haz: ({ M }, c) => cebolla(M, [0, 0.33, 0], 0.33, c.s, c.color),
    ancho: 0.66,
    alto: 0.76,
    lugar: 'cocina'
  },
  ajo: {
    es: 'ajo',
    haz: ({ M }, c) => cebolla(M, [0, 0.2, 0], 0.2, c.s, c.color ?? '#efe4d4'),
    ancho: 0.4,
    alto: 0.46,
    lugar: 'cocina'
  },
  limon: { es: 'limón', haz: limon, ancho: 0.8, alto: 0.56, lugar: 'cocina' },
  naranja: {
    es: 'naranja',
    haz: (l, c) => limon(l, { ...c, k: c.k * 1.2 }, '#f2861c'),
    ancho: 0.8,
    alto: 0.6,
    lugar: 'cocina'
  },
  manzana: { es: 'manzana', haz: manzana, ancho: 0.68, alto: 0.7, lugar: 'cocina' },
  papa: { es: 'papa', haz: papa, ancho: 0.8, alto: 0.5, lugar: 'cocina' },
  platano: { es: 'plátano', haz: platano, ancho: 1.4, alto: 0.6, lugar: 'cocina' },
  zanahoria: { es: 'zanahoria', haz: zanahoriaSuelta, ancho: 1.9, alto: 0.4, lugar: 'cocina' },
  huevo: { es: 'huevo', haz: huevo, ancho: 0.42, alto: 0.55, lugar: 'cocina' }
}
/** Un ramo acostado descansa en la mesa: nada la atraviesa, y marchito se aplasta contra ella. */
function reposa(M: Malla, v0: number, c: Cosa) {
  const ac = paso(0.3, 0.9, Math.abs(Math.sin(c.vuelca)))
  if (ac <= 0) return
  const e = 0.07
  for (let i = v0; i < M.nv; i++) {
    const y = M.p[i * 3 + 1]
    const lejos = Math.hypot(M.p[i * 3] - c.p[0], M.p[i * 3 + 2] - c.p[2]) / c.k
    const s = 0.012 + e * Math.log(1 + Math.exp((y - 0.02) / e))
    M.p[i * 3 + 1] = mez(y, s * (1 - 0.55 * c.mustia * paso(0.5, 1.2, lejos)), ac)
  }
}
export function cosa(l: Lienzos, es: string, c: Cosa) {
  const v = [l.M.nv, l.T.nv, l.W.nv]
  COSAS[es].haz(l, c)
  coloca(l.M, v[0], c)
  if (es.startsWith('ramo')) reposa(l.M, v[0], c)
  coloca(l.T, v[1], c)
  coloca(l.W, v[2], c)
  void cruz
}

// ── El cuarto: se dibuja una vez ──
/** La cocina: mesa de piedra, pared de azulejo o lisa, una ventana a la izquierda y una repisa con frascos al fondo. */
export function cuarto(M: Malla, pared: string, mesa: string, liso: boolean) {
  const P: Tinta = { t: liso ? 22 : 21, c: col(pared), brillo: liso ? 0.1 : 0.7, s: 3 }
  const z = -2.5
  const [x0, x1, y0, y1] = [-3.4, -1.0, 0.9, 4.6] // la ventana
  for (const [a, b] of [
    [
      [-14, -4, z],
      [x0, 15, z]
    ],
    [
      [x1, -4, z],
      [14, 15, z]
    ],
    [
      [x0, -4, z],
      [x1, y0, z]
    ],
    [
      [x0, y1, z],
      [x1, 15, z]
    ]
  ] as [V, V][])
    M.tela(
      3,
      3,
      (i, j, o) => {
        o[0] = mez(a[0], b[0], j / 2)
        o[1] = mez(a[1], b[1], i / 2)
        o[2] = z
        o[3] = o[0]
        o[4] = o[1]
      },
      P
    )
  // Una pared lisa lleva su zócalo de azulejo: de cerca, el fondo nunca es un plano vacío.
  if (liso) {
    const k = entre(col(pared), col('#fff6e6'), 0.55)
    M.tela(
      3,
      3,
      (i, j, o) => {
        o[0] = mez(-14, 14, j / 2)
        o[1] = mez(-0.4, 0.74, i / 2)
        o[2] = z + 0.02
        o[3] = o[0]
        o[4] = o[1]
      },
      { t: 21, c: k, brillo: 0.7, s: 3 }
    )
    caja(M, [-14, 0.74, z], [14, 0.79, z + 0.05], { t: 14, c: k, brillo: 0.6 }, 0.015)
  }
  const ma: Tinta = { t: 19, c: col('#f3ead9'), brillo: 0.4, s: 2 }
  for (const [a, b] of [
    [
      [x0 - 0.12, y0 - 0.12, z - 0.3],
      [x1 + 0.12, y0, z + 0.16]
    ],
    [
      [x0 - 0.12, y1, z - 0.3],
      [x1 + 0.12, y1 + 0.12, z + 0.08]
    ],
    [
      [x0 - 0.12, y0, z - 0.3],
      [x0, y1, z + 0.08]
    ],
    [
      [x1, y0, z - 0.3],
      [x1 + 0.12, y1, z + 0.08]
    ],
    [
      [(x0 + x1) / 2 - 0.05, y0, z - 0.2],
      [(x0 + x1) / 2 + 0.05, y1, z - 0.1]
    ],
    [
      [x0, 2.9, z - 0.2],
      [x1, 3.0, z - 0.1]
    ]
  ] as [V, V][])
    caja(M, a, b, ma, 0.02)
  const mes: Tinta = {
    t: mesa === 'madera' ? 28 : 27,
    c: col(mesa === 'madera' ? '#a8642f' : mesa === 'oscura' ? '#3a3633' : '#8d7a66'),
    brillo: mesa === 'madera' ? 0.5 : 0.85,
    s: 5
  }
  M.tela(
    3,
    40,
    (i, j, o) => {
      o[0] = mez(-3.6, 5.2, j / 39)
      o[1] = 0
      o[2] = mez(1.4, z, i / 2)
      o[3] = o[0]
      o[4] = o[2]
    },
    mes
  )
  M.tela(
    5,
    40,
    (i, j, o) => {
      const a = (i / 4) * (Math.PI / 2)
      o[0] = mez(-3.6, 5.2, j / 39)
      o[1] = -0.03 + 0.03 * Math.cos(a)
      o[2] = 1.4 + 0.03 * Math.sin(a)
      o[3] = o[0]
      o[4] = i
    },
    mes
  )
  M.tela(
    2,
    40,
    (i, j, o) => {
      o[0] = mez(-3.6, 5.2, j / 39)
      o[1] = mez(-0.03, -0.17, i)
      o[2] = 1.43
      o[3] = o[0]
      o[4] = o[1]
    },
    mes
  )
  const mu: Tinta = { t: 19, c: col('#2f5750'), brillo: 0.35, s: 4 }
  for (let i = 0; i < 6; i++) {
    caja(M, [-3.6 + i * 1.47, -3.4, 1.1], [-2.17 + i * 1.47, -0.2, 1.3], mu, 0.03)
    M.tubo(
      [
        [-2.35 + i * 1.47, -0.75, 1.3],
        [-2.35 + i * 1.47, -0.75, 1.42],
        [-2.35 + i * 1.47, -1.15, 1.42],
        [-2.35 + i * 1.47, -1.15, 1.3]
      ],
      () => 0.025,
      8,
      METAL('#d2b06a')
    )
  }
  caja(M, [0.1, 3.05, z], [4.6, 3.16, z + 0.62], { t: 19, c: col('#a4673a'), brillo: 0.3 }, 0.02)
  for (let i = 0; i < 8; i++) {
    const x = 0.5 + i * 0.54
    const h = 0.45 + 0.4 * azar(i, 5)
    const c = ['#d9a441', '#8a3f24', '#5f7f3a', '#e6d6b0', '#b8502f', '#d9c27a', '#6a4a2e', '#c98a3a'][i]
    const v0 = M.nv
    torno(
      M,
      curva(
        [
          [0.001, 0],
          [0.2, 0],
          [0.215, 0.05],
          [0.215, h],
          [0.16, h + 0.06]
        ],
        3
      ),
      { t: 14, c: col(c), brillo: 0.8 },
      20
    )
    torno(
      M,
      [
        [0.001, h + 0.18],
        [0.17, h + 0.18],
        [0.18, h + 0.06]
      ],
      METAL('#b98a4a'),
      20
    )
    for (let k = v0; k < M.nv; k++) {
      M.p[k * 3] += x
      M.p[k * 3 + 1] += 3.16
      M.p[k * 3 + 2] += z + 0.32
    }
  }
  for (let i = 0; i < 9; i++) {
    const x = 0.55 + i * 0.42
    if (i % 3 === 2) continue
    M.tubo(
      [
        [x, 2.95, z + 0.05],
        [x, 2.85, z + 0.13],
        [x, 2.15 - 0.2 * (i % 2), z + 0.13]
      ],
      () => 0.022,
      6,
      METAL('#9a8f80')
    )
    M.bulto(
      [x, 2.0 - 0.2 * (i % 2), z + 0.13],
      [
        [0.13, 0, 0],
        [0, 0.17, 0],
        [0, 0, 0.03]
      ],
      i % 2 ? METAL('#9a8f80') : { t: 19, c: col('#c08a50'), brillo: 0.3 },
      9,
      14
    )
  }
  fondo(M, z)
}
/** Lo que hay al fondo de la mesa: nadie cocina en una mesa vacía. Casi siempre se ve borroso. */
function fondo(M: Malla, z: number) {
  const nada = new Malla(9000)
  const l: Lienzos = { M, T: nada, W: nada, a: { t: 0, fuerza: 0, seco: 0 }, t: 0 }
  const tablon = (x: number, an: number, al: number, tono: string, g: number) => {
    const v0 = M.nv
    caja(M, [-an, 0, 0], [an, al, 0.07], { t: 19, c: col(tono), brillo: 0.35, s: 3 }, 0.1)
    M.tubo(
      [
        [0, al - 0.02, 0.035],
        [0, al + 0.2, 0.035],
        [0, al + 0.36, 0.035]
      ],
      (q) => 0.09 + 0.03 * q,
      14,
      { t: 19, c: col(tono), brillo: 0.35 }
    )
    for (let i = v0; i < M.nv; i++) {
      const [X, Y, Z] = [M.p[i * 3], M.p[i * 3 + 1], M.p[i * 3 + 2]]
      M.p.set([x + X + Y * g, Y, z + 0.42 - Y * 0.17 + Z], i * 3)
    }
  }
  tablon(1.5, 0.55, 1.35, '#a86a38', 0.03)
  tablon(1.95, 0.42, 1.0, '#c98f54', -0.04)
  // el bote de las cucharas
  const P: Perfil = curva(
    [
      [0.001, 0],
      [0.26, 0.01],
      [0.3, 0.3],
      [0.27, 0.62],
      [0.3, 0.72],
      [0.26, 0.7],
      [0.24, 0.5]
    ],
    4
  )
  const v0 = M.nv
  torno(M, P, { t: 14, c: col('#e6dcc6'), brillo: 0.8 }, 30)
  for (const [i, tono] of ['#b9793f', '#d0a063', '#8a4f2a', '#c2c6c9'].entries()) {
    const a = i * 1.7 + 0.4
    const p: V = [Math.cos(a) * 0.34, 1.35 + 0.16 * (i % 2), Math.sin(a) * 0.2]
    M.tubo([[Math.cos(a) * 0.05, 0.2, 0], entre([0, 0.2, 0], p, 0.6), p], () => 0.03, 7, {
      t: 19,
      c: col(tono),
      brillo: 0.3
    })
    M.bulto(p, ejes(uni([p[0], 1.2, p[2]]), 0.12, 0.19, 0.04), { t: 19, c: col(tono), brillo: 0.4 }, 9, 14)
  }
  for (let i = v0; i < M.nv; i++) {
    M.p[i * 3] -= 0.55
    M.p[i * 3 + 2] += z + 0.5
  }
  // el frutero y una maceta en la ventana
  pon(l, 'bol', [3.3, 0, z + 0.85], { k: 1.1, color: '#c9532f' })
  for (const [i, es] of ['naranja', 'limon', 'manzana', 'naranja'].entries())
    pon(l, es, [3.3 + [-0.28, 0.27, 0.02, 0.1][i], [0.26, 0.28, 0.5, 0.24][i], z + 0.85 + [0, 0.05, 0, 0.3][i]], {
      k: 0.72,
      s: i + 2
    })
  pon(l, 'maceta', [-2.75, 0.9, z + 0.22], { k: 0.5 })
  pon(l, 'ramo_albahaca', [-2.75, 1.15, z + 0.22], { k: 0.85 })
}
