/** Los que acompañan el video (la hormiga arriera en el huerto, la catarina en la cocina), la abeja y la lombriz. */
import { ejes, type Malla } from './malla.ts'
import { azar, col, cruz, entre, mas, mez, por, uni, type V } from './util.ts'

export type Gesto = {
  p: V /** Hacia dónde mira. */
  d: V
  arriba?: V
  k: number /** Pasos dados. */
  anda: number
  cabeza?: number
  gira?: number
  ojos?: number
  abre?: number
  brazos?: number
  sudor?: number /** La catarina abre el caparazón y vuela, de 0 a 1. */
  vuela?: number
}
export function hormiga(M: Malla, g: Gesto, t: number, alas?: Malla) {
  // Con `alas` es la catarina que venía en el ramo: la misma cara y las mismas patas, con su caparazón.
  const up = g.arriba ?? [0, 1, 0]
  const la = uni(cruz(g.d, up))
  const ar = cruz(la, uni(g.d))
  const d = uni(g.d)
  const k = g.k
  const P = (x: number, y: number, z: number): V => mas(mas(mas(g.p, d, x * k), ar, y * k), la, z * k)
  const D = (x: number, y: number, z: number): V => uni(mas(mas(por(d, x), ar, y), la, z))
  const c = col(alas ? '#2a1c1e' : '#b23a1e')
  const osc = col(alas ? '#140c0e' : '#5e1810')
  const pata = col(alas ? '#2a1c1e' : '#8e2b18')
  const q = { t: 8, c, c2: osc, brillo: 0.95, luz: 0.12 }
  const re = Math.sin(t * 5) * 0.015
  if (alas) caparazon(M, alas, P, D, k, g.vuela ?? 0, t)
  else {
    M.bulto(
      P(-0.52, 0.42 + re, 0),
      ejes(D(-1, 0.22, 0), 0.25 * k, 0.34 * k, 0.25 * k, la),
      { ...q, s: 3 },
      14,
      18,
      undefined,
      (i) => (i % 4 === 0 ? 0.55 : 0)
    )
    M.bulto(P(-0.17, 0.33, 0), ejes(D(1, 0.1, 0), 0.07 * k, 0.09 * k, 0.07 * k, la), q, 7, 9)
    M.bulto(P(0.05, 0.37, 0), ejes(D(1, 0.25, 0), 0.125 * k, 0.2 * k, 0.12 * k, la), q, 10, 12)
    for (const s of [-1, 1]) {
      const esp = P(0.0, 0.53, s * 0.06)
      M.tubo([P(0, 0.45, s * 0.05), esp, mas(esp, ar, 0.05 * k)], (x) => 0.022 * k * (1 - x), 5, q)
    }
  }
  // patas: trípodes que se turnan
  for (let i = 0; i < 3; i++)
    for (const s of [-1, 1]) {
      const fase = g.anda * 6.283 + ((i + (s > 0 ? 1 : 0)) % 2) * Math.PI
      const bra = i === 0 ? (g.brazos ?? 0) : 0
      const x0 = 0.15 - i * 0.12
      const av = Math.cos(fase) * 0.11
      const al = Math.max(0, Math.sin(fase)) * 0.1
      const A = P(x0, 0.32, s * 0.08)
      const pie = entre(
        P(0.34 - i * 0.36 + av, al, s * (0.36 + 0.03 * i)),
        P(0.34, 0.72 + 0.08 * Math.sin(t * 11 + s), s * 0.3),
        bra
      )
      const ro = entre(P(0.24 - i * 0.24 + av * 0.5, 0.48 + al * 0.6, s * 0.26), P(0.22, 0.5, s * 0.33), bra)
      M.tubo([A, entre(A, ro, 0.55), ro, entre(ro, pie, 0.5), pie], (x) => 0.026 * k * (1 - 0.45 * x), 6, {
        ...q,
        c: pata
      })
    }
  // cabeza
  const yaw = g.gira ?? 0
  const pit = g.cabeza ?? 0
  const H = P(0.33, 0.47 + 0.04 * pit, 0)
  const hd = uni(
    [0, 1, 2].map(
      (n) => d[n] * Math.cos(yaw) * Math.cos(pit) + la[n] * Math.sin(yaw) + ar[n] * Math.sin(pit) * Math.cos(yaw)
    ) as V
  )
  const hl = uni(cruz(hd, ar))
  const ha = cruz(hl, hd)
  const Q = (x: number, y: number, z: number): V => mas(mas(mas(H, hd, x * k), ha, y * k), hl, z * k)
  M.bulto(
    H,
    [por(hl, 0.25 * k), por(ha, 0.225 * k), por(hd, 0.215 * k)],
    q,
    14,
    18,
    (v, a) => 1 + 0.07 * (v > 0.5 ? 1 : 0) * Math.abs(Math.cos(a))
  )
  const oj = (g.ojos ?? 1) * (Math.abs(((t + 0.6) % 2.9) - 0.07) < 0.06 ? 0.15 : 1)
  const ab = 1 + 0.25 * (g.abre ?? 0)
  for (const s of [-1, 1]) {
    const o = Q(0.115, 0.075, s * 0.145)
    const n = uni([0, 1, 2].map((i) => hd[i] * 0.86 + hl[i] * s * 0.45 + ha[i] * 0.22) as V)
    const ol = uni(cruz(n, ha))
    const oa = cruz(ol, n)
    const r = 0.115 * k * ab
    M.bulto(
      o,
      [por(ol, r), por(oa, r * Math.max(0.12, oj)), por(n, r * 0.72)],
      { t: 9, c: col('#fff8ea'), brillo: 1 },
      24,
      36
    )
    const pu = mas(mas(mas(o, n, r * 0.42), oa, r * 0.12 * (1 + pit)), hl, -s * r * 0.12)
    M.bulto(
      pu,
      [por(ol, r * 0.52), por(oa, r * 0.56 * Math.max(0.1, oj)), por(n, r * 0.42)],
      { t: 9, c: col('#1a0d0a'), brillo: 1, s: 1 },
      20,
      30
    )
    M.bulto(
      mas(mas(mas(pu, n, r * 0.39), oa, r * 0.2 * oj), ol, r * 0.16),
      [por(ol, r * 0.15), por(oa, r * 0.15 * oj), por(n, r * 0.06)],
      { t: 10, c: col('#ffffff'), c2: col('#ffffff'), luz: 1 },
      5,
      6
    )
    const mue = Math.sin(t * 6.5 + s) * 0.05 + Math.sin(t * 2.3) * 0.04
    M.tubo(
      [
        Q(0.13, 0.16, s * 0.08),
        Q(0.2, 0.34, s * 0.16),
        Q(0.3, 0.44 + mue, s * 0.21),
        Q(0.45, 0.45 + mue * 2, s * 0.27),
        Q(0.55, 0.38 + mue * 2.4, s * 0.29)
      ],
      (x) => 0.02 * k * (1 - 0.3 * x),
      6,
      { ...q, c: pata }
    )
    M.tubo(
      [Q(0.17, -0.11, s * 0.09), Q(0.27, -0.14, s * 0.1), Q(0.31, -0.15, s * 0.03)],
      (x) => 0.03 * k * (1 - 0.6 * x),
      6,
      { ...q, c: osc }
    )
  }
}
/** El caparazón de la catarina: dos mitades rojas con sus puntos que se abren para volar, y las alas debajo. */
function caparazon(
  M: Malla,
  A: Malla,
  P: (x: number, y: number, z: number) => V,
  D: (x: number, y: number, z: number) => V,
  k: number,
  vuela: number,
  t: number
) {
  const re = Math.sin(t * 5) * 0.012
  M.bulto(
    P(-0.2, 0.33, 0),
    ejes(D(1, 0.06, 0), 0.27 * k, 0.42 * k, 0.15 * k, D(0, 0, 1)),
    { t: 8, c: col('#1c1214'), brillo: 0.7 },
    12,
    16
  )
  for (const s of [-1, 1]) {
    const ab = vuela * 1.15
    M.tela(
      18,
      15,
      (i, j, o) => {
        // v va de adelante a atrás y u de la línea de en medio a la orilla
        const v = i / 17
        const u = (j / 14) * 1.62
        const th = 0.16 + v * (Math.PI - 0.2)
        const x = Math.cos(th) * 0.5
        const r = Math.sin(th) ** 0.72 * 0.43
        let y = Math.cos(u) * r * 0.98
        let z = Math.sin(u) * r + 0.004
        const [cy, sy] = [Math.cos(ab * 0.9), Math.sin(ab * 0.9)]
        ;[y, z] = [y * cy + z * sy * 0.2, z * cy + y * sy * 0.9 + 0.12 * vuela]
        const q = P(-0.24 + x - 0.12 * vuela * v, 0.33 + re + y + 0.22 * vuela * (1 - v), s * z)
        for (let n = 0; n < 3; n++) o[n] = q[n]
        o[3] = j / 14
        o[4] = v
      },
      { t: 8, c: col('#e23418'), c2: col('#1a0d0c'), brillo: 1, luz: 0.12, s: 1 },
      false,
      (i, j) => {
        const v = i / 17
        const u = j / 14
        if (j === 0) return 0.75
        const d = Math.min(
          ...[
            [0.3, 0.42],
            [0.56, 0.24],
            [0.6, 0.78],
            [0.84, 0.48]
          ].map(([a, b]) => Math.hypot((v - a) * 1.25, (u - b) * 0.85))
        )
        return 1 - Math.min(1, Math.max(0, (d - 0.085) / 0.04))
      }
    )
    if (vuela > 0.05) {
      const al = Math.sin(t * 71 + s * 0.2) * 0.7
      A.tela(
        6,
        5,
        (i, j, o) => {
          const v = i / 5
          const w = (j / 4) * 2 - 1
          const q = P(
            -0.15 - 0.25 * v + w * 0.17 * Math.sin(Math.PI * Math.min(1, 0.1 + v * 0.9)) ** 0.6,
            0.6 + v * 0.75 * Math.sin(al + 0.3) * vuela,
            s * (0.1 + v * 0.95 * Math.cos(al) * vuela)
          )
          for (let n = 0; n < 3; n++) o[n] = q[n]
          o[3] = w
          o[4] = v
        },
        { t: 20, c: [0.9, 0.95, 1], luz: 0.34 }
      )
    }
  }
  // el cuello negro con sus dos manchas claras
  M.bulto(
    P(0.16, 0.42, 0),
    ejes(D(1, 0.1, 0), 0.25 * k, 0.15 * k, 0.24 * k, D(0, 0, 1)),
    { t: 8, c: col('#1c1214'), brillo: 0.9 },
    12,
    16
  )
  for (const s of [-1, 1])
    M.bulto(
      P(0.2, 0.5, s * 0.17),
      ejes(D(0.5, 0.5, s * 0.8), 0.07 * k, 0.05 * k),
      { t: 8, c: col('#fff1d2'), brillo: 0.8 },
      7,
      10
    )
}
export function abeja(M: Malla, A: Malla, p: V, d0: V, k: number, t: number) {
  const d = uni(d0)
  const la = uni(cruz(d, [0, 1, 0]))
  const ar = cruz(la, d)
  const P = (x: number, y: number, z: number): V => mas(mas(mas(p, d, x * k), ar, y * k), la, z * k)
  M.bulto(
    P(-0.35, -0.08, 0),
    ejes(uni(mas(por(d, -1), ar, -0.3)), 0.25 * k, 0.42 * k, 0.25 * k, la),
    { t: 8, c: col('#f5a81c'), c2: col('#2a160c'), brillo: 0.5, s: 2 },
    15,
    14,
    undefined,
    (i) => (i % 4 < 2 && i > 3 ? 1 : 0)
  )
  M.bulto(
    P(0.12, 0.02, 0),
    ejes(d, 0.24 * k, 0.24 * k),
    { t: 0, c: col('#c98a2c'), brillo: 0.1 },
    10,
    12,
    (v, a) => 1 + 0.07 * azar(Math.round(v * 9) * 13 + Math.round(a * 2), 2)
  )
  M.bulto(P(0.42, 0, 0), ejes(d, 0.17 * k, 0.15 * k), { t: 8, c: col('#2f1a10'), brillo: 0.6 }, 9, 11)
  for (const s of [-1, 1]) {
    M.bulto(P(0.47, 0.03, s * 0.12), ejes(ar, 0.07 * k, 0.1 * k), { t: 9, c: col('#150a07'), brillo: 1, s: 1 }, 7, 8)
    M.tubo([P(0.5, 0.1, s * 0.05), P(0.62, 0.24, s * 0.1), P(0.76, 0.22, s * 0.14)], () => 0.015 * k, 4, {
      t: 0,
      c: col('#2f1a10')
    })
    for (let i = 0; i < 3; i++)
      M.tubo(
        [P(0.2 - i * 0.14, -0.15, s * 0.14), P(0.16 - i * 0.18, -0.36, s * 0.24), P(0.06 - i * 0.2, -0.5, s * 0.16)],
        () => 0.022 * k,
        4,
        { t: 0, c: col('#2f1a10') }
      )
    const al = Math.sin(t * 67 + s * 0.2) * 0.75
    for (const [n, L] of [
      [0, 0.95],
      [1, 0.62]
    ]) {
      const w = uni(
        [0, 1, 2].map((i) => la[i] * s * Math.cos(al) + ar[i] * (0.35 + Math.sin(al)) + d[i] * (n ? -0.55 : 0.12)) as V
      )
      A.tela(
        6,
        5,
        (i, j, o) => {
          const v = i / 5
          const u = (j / 4) * 2 - 1
          const an = 0.2 * k * L * Math.sin(Math.PI * Math.min(1, 0.08 + v * 0.92) ** 1.4) ** 0.6
          const b = P(0.14 - n * 0.14, 0.18, s * 0.08)
          for (let q = 0; q < 3; q++) o[q] = b[q] + w[q] * v * L * k + d[q] * u * an
          o[3] = u
          o[4] = v
        },
        { t: 20, c: [0.9, 0.95, 1], luz: 0.34 }
      )
    }
  }
}
/** Una mariquita: el caparazón con sus puntos, la cabeza y seis patas que van por turnos. */
export function mariquita(M: Malla, p: V, d0: V, arriba: V, k: number, t: number) {
  const d = uni(d0)
  const la = uni(cruz(d, arriba))
  const ar = cruz(la, d)
  const P = (x: number, y: number, z: number): V => mas(mas(mas(p, d, x * k), ar, y * k), la, z * k)
  M.bulto(
    P(0, 0.14, 0),
    [por(la, 0.4 * k), por(ar, 0.34 * k), por(d, 0.48 * k)],
    { t: 8, c: col('#d6301c'), c2: col('#1a0d0a'), brillo: 1, luz: 0.15 },
    20,
    26,
    undefined,
    (i, j) => {
      const v = i / 19
      const a = (j / 26) * 6.283
      return [
        [0.62, 0.8],
        [0.62, 2.34],
        [0.8, 0.4],
        [0.8, 2.74],
        [0.72, 1.57]
      ].some(([b, e]) => Math.hypot((v - b) * 3, Math.cos(a) - Math.cos(e), Math.sin(a) - Math.sin(e)) < 0.34)
        ? 1
        : 0
    }
  )
  M.bulto(P(0.48, 0.12, 0), ejes(d, 0.22 * k, 0.17 * k, 0.2 * k, la), { t: 8, c: col('#1a0d0a'), brillo: 0.9 }, 9, 12)
  for (const s of [-1, 1]) {
    M.bulto(P(0.58, 0.2, s * 0.13), ejes(d, 0.07 * k, 0.05 * k), { t: 9, c: col('#fff8ea'), brillo: 1 }, 7, 8)
    for (let i = 0; i < 3; i++) {
      const f = t * 13 + i * 2.1 + (s > 0 ? 3.14 : 0)
      M.tubo(
        [
          P(0.25 - i * 0.25, 0.05, s * 0.3),
          P(0.28 - i * 0.28, 0.02, s * 0.46),
          P(0.3 - i * 0.3 + 0.07 * Math.cos(f), -0.12 + 0.05 * Math.max(0, Math.sin(f)), s * 0.54)
        ],
        () => 0.03 * k,
        5,
        { t: 0, c: col('#1a0d0a') }
      )
    }
  }
}
/** Una mosca, que vuela inquieta. */
export function mosca(M: Malla, A: Malla, p: V, d0: V, k: number, t: number) {
  const d = uni(d0)
  const la = uni(cruz(d, [0, 1, 0]))
  const ar = cruz(la, d)
  const P = (x: number, y: number, z: number): V => mas(mas(mas(p, d, x * k), ar, y * k), la, z * k)
  M.bulto(P(-0.25, 0, 0), ejes(d, 0.17 * k, 0.3 * k), { t: 8, c: col('#2c3a3a'), brillo: 0.9 }, 9, 11)
  M.bulto(P(0.15, 0.03, 0), ejes(d, 0.17 * k, 0.17 * k), { t: 8, c: col('#22282a'), brillo: 0.6 }, 8, 10)
  for (const s of [-1, 1]) {
    M.bulto(P(0.34, 0.05, s * 0.1), ejes(d, 0.1 * k, 0.09 * k), { t: 9, c: col('#8a2a1c'), brillo: 1 }, 8, 9)
    const al = Math.sin(t * 71 + s) * 0.8
    A.tela(
      4,
      4,
      (i, j, o) => {
        const v = i / 3
        const u = (j / 3) * 2 - 1
        const b = P(
          0.05 - v * 0.45 + u * 0.1 * Math.sin(v * 3),
          0.12 + Math.sin(al) * v * 0.35,
          s * (0.08 + v * 0.42 * Math.cos(al * 0.5))
        )
        o[0] = b[0]
        o[1] = b[1]
        o[2] = b[2] + u * 0.05 * k
        o[3] = u
        o[4] = v
      },
      { t: 20, c: [0.9, 0.95, 1], luz: 0.3 }
    )
  }
}
/** La lombriz asoma de su túnel en el corte y se encoge a oleadas. */
export function lombriz(M: Malla, o: V, t: number, s: number) {
  const pts: V[] = []
  for (let i = 0; i < 40; i++) {
    const q = i / 39
    pts.push([
      o[0] + (q - 0.5) * 0.85 + 0.035 * Math.sin(t * 1.4 + q * 5),
      o[1] + 0.085 * Math.sin(q * 7 + s - t * 0.9) * (0.4 + q),
      0.02 + 0.05 * Math.sin(q * 3.1416) + 0.01 * Math.sin(q * 9 + t)
    ])
  }
  M.tubo(
    pts,
    (q) => 0.042 * Math.sin(Math.PI * mez(0.04, 0.96, q)) ** 0.35,
    10,
    { t: 8, c: col('#c9776a'), c2: col('#8f4a48'), brillo: 0.9, luz: 0.2 },
    (i) => (i > 9 && i < 14 ? -0.5 : (i % 2) * 0.4),
    (i) => 1 + 0.06 * (i % 2) + 0.14 * Math.sin(i * 0.5 - t * 4)
  )
}
