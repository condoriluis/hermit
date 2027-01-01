/** Las demás plantas del huerto: cada una crece por su forma (sale, se estira, abre hojas, da flor y fruto), nunca agrandándose. */
import { ejes, type Malla } from './malla.ts'
import { hojita, pintaRaiz, raiz, seca, trifolio, unaVez, viento, type Aire, type Meta } from './plantas.ts'
import { alto, azar, brinca, col, cruz, entre, lim, mas, mez, paso, uni, type V } from './util.ts'

/** Una planta en su lugar: `g`, de 0 (semilla) a 1 (adulta). */
export type Planta = { x: number; z: number; s: number; g: number; flor: number; fruto: number; mustia: number }
const VERDE = ['#3f7f2f', '#7fb544']
const cae = (p: Planta) => p.mustia

/** El punto de un tallo que se mece y, si le falta agua, se dobla. */
const enTallo = (p: Planta, y: number, H: number, a: Aire): V => {
  const k = lim(y / Math.max(0.05, H))
  const m = cae(p)
  const w = viento(p.x, y, a, p.s) * 0.13 * k * k * Math.min(1, H)
  const d = m * k ** 2.2 * H
  return [
    p.x + w + 0.03 * Math.sin(y * 3 + p.s) + d * 0.62,
    alto(p.x, p.z) + y - d * 0.72 * k,
    p.z + 0.02 * Math.sin(y * 4 + p.s * 2) + d * 0.1
  ]
}
const tallo = (M: Malla, p: Planta, H: number, r: number, a: Aire, c = '#7fa84a', c2 = '#6d5a3a') => {
  const n = 18
  const pts: V[] = []
  for (let i = 0; i < n; i++) pts.push(enTallo(p, -0.05 + ((H + 0.05) * i) / (n - 1), H, a))
  M.tubo(
    pts,
    (s) => r * (1 - 0.55 * s),
    9,
    { t: 4, c: seca(col(c), a, p.s), c2: seca(col(c2), a, p.s), luz: 0.25, brillo: 0.25, s: p.s },
    (i) => 0.6 * (1 - paso(0, 0.3, i / n))
  )
}
/** Los dos cotiledones con que nace casi todo. */
const nace = (M: Malla, p: Planta, a: Aire, H: number) => {
  const g = paso(0.01, 0.1, p.g) * (1 - paso(0.35, 0.6, p.g))
  if (g <= 0) return
  const b = enTallo(p, H * 0.5, H, a)
  for (const q of [0.4, 3.5]) {
    const d = uni([Math.cos(q), 0.5, Math.sin(q)] as V)
    hojita(M, b, d, uni(cruz(uni(cruz(d, [0, 1, 0])), d)), 0.2, g, q, a, col('#77b548'))
  }
}

/** Tomate o chile: hojas de varias piezas, flores amarillas o blancas y racimos que maduran. */
export function tomatera(M: Malla, p: Planta, a: Aire, chile = false) {
  if (p.g <= 0.005) return
  const H = (chile ? 1.5 : 2.3) * paso(0, 1, p.g ** 0.8) + 0.05
  tallo(M, p, H, (chile ? 0.035 : 0.045) * mez(0.35, 1, p.g), a)
  nace(M, p, a, H)
  const n = chile ? 15 : 17
  for (let i = 0; i < n; i++) {
    const q = (i + 1.2) / (n + 0.4)
    const y = q * H
    const g = paso(0, 1, (p.g - 0.05 - q * 0.62) / 0.24)
    if (g <= 0) continue
    const s = p.s * 7 + i
    const az = i * 2.4 + p.s
    const b = enTallo(p, y, H, a)
    const L = (chile ? 0.42 : 0.62) * (1 - 0.35 * q) * (0.85 + 0.3 * azar(s, 2))
    const baja = 0.5 - 0.5 * g - p.mustia * 1.6
    const d = uni([Math.cos(az), 0.55 * (1 - q * 0.3) + baja * 0.5, Math.sin(az)] as V)
    const pts: V[] = []
    for (let k = 0; k < 7; k++) {
      const u = k / 6
      pts.push([
        b[0] + d[0] * L * g * u,
        b[1] + d[1] * L * g * u - (0.3 + p.mustia) * u * u * L * g,
        b[2] + d[2] * L * g * u
      ])
    }
    const cl = seca(entre(col(VERDE[0]), col(VERDE[1]), 0.5), a, s)
    M.tubo(pts, (u) => 0.014 * (1 - 0.5 * u), 5, { t: 0, c: cl, luz: 0.3 })
    const c = seca(entre(col(chile ? '#2f7a34' : '#467f35'), col('#8dbb4c'), azar(s, 3) * 0.35 + (1 - g) * 0.6), a, s)
    const fr = uni(mas(pts[6], pts[4], -1))
    const arr = uni(cruz(uni(cruz(fr, [0, 1, 0])), fr))
    hojita(M, pts[6], fr, arr, (chile ? 0.4 : 0.34) * (1 - 0.2 * q), g, s, a, c)
    if (!chile)
      for (const k of [2, 4])
        for (const l of [-1, 1]) {
          const A = az + l * 1.15
          const f = uni([Math.cos(A), fr[1] - 0.12, Math.sin(A)] as V)
          hojita(
            M,
            pts[k],
            f,
            uni(cruz(uni(cruz(f, [0, 1, 0])), f)),
            0.21 + 0.035 * k,
            lim(g * 1.1 - 0.1),
            s + k + l,
            a,
            c
          )
        }
    if (i > 3 && i % 3 === 1) {
      // el racimo
      const A = az + 1.1
      const o = mas(b, [Math.cos(A), 0.1, Math.abs(Math.sin(A)) + 0.35], 0.16)
      const gf = brinca(0, 1, p.flor * 1.9 - q * 0.8) * (1 - paso(0.1, 0.35, p.fruto))
      const gr = paso(0, 1, p.fruto * 1.6 - q * 0.5)
      if (gf <= 0 && gr <= 0) continue
      M.tubo([b, entre(b, o, 0.6), mas(o, [0, -0.04, 0])], () => 0.011, 5, { t: 0, c: cl })
      if (gf > 0)
        for (let j = 0; j < 3; j++) {
          const f = mas(o, [Math.cos(j * 2.1) * 0.06, -0.03 * j, 0.03 + Math.sin(j * 2.1) * 0.04])
          for (let k = 0; k < 5; k++) {
            const t = k * 1.257
            M.bulto(
              mas(f, [Math.cos(t) * 0.032 * gf, Math.sin(t) * 0.032 * gf, 0]),
              ejes([Math.cos(t), Math.sin(t), 0.25], 0.014 * gf, 0.034 * gf, 0.006),
              { t: 7, c: col(chile ? '#f6f3ea' : '#ffd23c'), luz: 0.6 },
              5,
              6
            )
          }
          M.bulto(mas(f, [0, 0, 0.012]), ejes([0, 0, 1], 0.012 * gf, 0.022 * gf), { t: 0, c: col('#f0a92a') }, 5, 6)
        }
      if (gr > 0)
        for (let j = 0; j < (chile ? 2 : 3); j++) {
          const ro = paso(0.45, 1, gr - 0.1 * j)
          const r = (chile ? 0.05 : 0.125) * mez(0.2, 1, gr) * (1 - 0.12 * j)
          const f = mas(o, [(j - 1) * 0.13, -0.08 - r - 0.1 * (j % 2), 0.05 * j])
          if (chile) frutoChile(M, mas(f, [0, 0.1, 0]), 0.42 * mez(0.25, 1, gr), ro, s + j)
          else tomate(M, f, r, ro, s + j)
        }
    }
  }
}
/** Un tomate, suelto o en su mata: `ro`, de verde a rojo. */
export function tomate(M: Malla, o: V, r: number, ro: number, s: number, gira = 0) {
  M.bulto(
    o,
    [
      [r, 0, 0],
      [0, r * 0.86, 0],
      [0, 0, r]
    ],
    {
      t: 24,
      c: entre(col('#8fb64a'), col('#d8341f'), ro),
      c2: entre(col('#6f9a3a'), col('#f0802e'), ro),
      brillo: 0.95,
      luz: 0.25,
      s
    },
    16,
    26,
    (v, a) => 1 + 0.035 * Math.cos(a * 5 + s) * Math.sin(v * 3.14) - 0.14 * Math.exp(-((1 - v) ** 2) * 90),
    (i) => 0.7 * paso(0.72, 1, i / 15)
  )
  for (let k = 0; k < 5; k++) {
    const t = k * 1.257 + s + gira
    const e: V = [Math.cos(t), 0, Math.sin(t)]
    M.tubo(
      [mas(o, [0, r * 0.76, 0]), mas(mas(o, [0, r * 0.84, 0]), e, r * 0.3), mas(mas(o, [0, r * 0.7, 0]), e, r * 0.66)],
      (u) => r * 0.1 * (1 - u * 0.9),
      5,
      { t: 0, c: col('#4c8a35'), luz: 0.3 }
    )
  }
  M.tubo([mas(o, [0, r * 0.74, 0]), mas(o, [r * 0.05, r * 1.08, 0])], () => r * 0.07, 6, { t: 4, c: col('#5d9440') })
}
export function frutoChile(M: Malla, o: V, L: number, ro: number, s: number) {
  const pts: V[] = []
  for (let i = 0; i < 14; i++) {
    const q = i / 13
    pts.push([o[0] + 0.14 * L * Math.sin(q * 2.2 + s), o[1] - L * q, o[2] + 0.05 * L * Math.sin(q * 3)])
  }
  M.tubo(pts, (q) => 0.13 * L * (1 - q ** 1.8) ** 0.7 * (0.75 + 0.25 * paso(0, 0.15, q)) + 0.002, 12, {
    t: 24,
    c: entre(col('#3f8a33'), col('#c9261a'), ro),
    brillo: 1,
    luz: 0.2,
    s
  })
  M.bulto(mas(o, [0, 0.015, 0]), ejes([0, 1, 0], 0.12 * L, 0.05 * L), { t: 0, c: col('#5d9440') }, 6, 8)
  M.tubo([o, mas(o, [0.02, 0.16 * L, 0])], () => 0.025 * L, 5, { t: 4, c: col('#5d9440') })
}
/** Una lechuga: las hojas salen del centro, las de afuera caen y las de adentro se cierran. */
export function lechuga(M: Malla, p: Planta, a: Aire) {
  if (p.g <= 0.005) return
  const n = 22
  const y0 = alto(p.x, p.z)
  const R = 0.62 * mez(0.2, 1, p.g)
  for (let i = 0; i < n; i++) {
    const g = paso(0, 1, (p.g * 1.25 - i * 0.042) / 0.3)
    if (g <= 0) continue
    const s = p.s * 5 + i
    const az = i * 2.39996
    const q = i / n
    const abre = mez(1.25, 0.28, q) * mez(0.5, 1, g) + p.mustia * 0.7 * (1 - q)
    const L = R * mez(1, 0.62, q) * mez(0.35, 1, g)
    const d: V = [Math.cos(az), 0, Math.sin(az)]
    const la: V = [-d[2], 0, d[0]]
    const c = seca(entre(entre(col('#5fa838'), col('#c9e07a'), q * 0.9), col('#a8a04a'), p.mustia * 0.5), a, s)
    M.tela(
      11,
      13,
      (k, j, o) => {
        const v = k / 10
        const u = (j / 12) * 2 - 1
        const th = abre * v ** 0.8 - 0.55 * q * v * v + p.mustia * v * v * 0.8
        const ri = Math.sin(u * 17 + s) * 0.05 * v * v + Math.sin(u * 31 + s * 2) * 0.02 * v ** 3
        const w = L * 0.62 * Math.sin(Math.PI * lim(v ** 0.62 * 0.86 + 0.03)) ** 0.75
        const h = L * v
        const fo = u * u * w * 0.55 * (1 - 0.5 * abre)
        const r = 0.03 + h * Math.sin(th) - fo * Math.cos(th) * 0.5 + ri * L
        const y = h * Math.cos(th) + fo * Math.sin(th) * 0.4 + ri * L * 1.6
        o[0] = p.x + d[0] * r + la[0] * u * w
        o[1] = y0 + 0.02 + Math.max(0, y)
        o[2] = p.z + d[2] * r + la[2] * u * w
        o[3] = u
        o[4] = v
      },
      { t: 2, c, c2: seca(col('#eef2b4'), a, s), luz: 1, brillo: 0.3, s: azar(s, 4) },
      false,
      (k) => 0.75 * (1 - paso(0, 0.45, k / 10))
    )
  }
}
/** Zanahoria o rábano: hojas finas arriba y la raíz que engorda en el corte. */
export function deRaiz(M: Malla, p: Planta, a: Aire, rabano = false) {
  if (p.g <= 0.005) return
  const y0 = alto(p.x, p.z)
  const gr = paso(0.3, 1, p.g)
  const L = (rabano ? 0.42 : 1.15) * mez(0.15, 1, gr)
  const R = (rabano ? 0.2 : 0.155) * mez(0.1, 1, gr)
  const pts: V[] = []
  for (let i = 0; i < 26; i++) {
    const q = i / 25
    pts.push([p.x + 0.03 * Math.sin(q * 4 + p.s) * q, y0 + 0.07 - L * q, 0.02 + R * 0.25])
  }
  M.tubo(
    pts,
    (q) =>
      (rabano
        ? R * Math.sin(Math.PI * lim(q * 0.9 + 0.12)) ** 0.6 * (1 - paso(0.75, 1, q) * 0.9)
        : R * (1 - q) ** 0.62 * (0.8 + 0.2 * paso(0, 0.06, q))) + 0.004,
    16,
    {
      t: rabano ? 24 : 5,
      c: col(rabano ? '#c8264a' : '#ef7d1c'),
      c2: col(rabano ? '#f7e7df' : '#ffa54a'),
      luz: 0.3,
      brillo: rabano ? 0.8 : 0.3,
      s: p.s
    },
    (i) => (rabano ? paso(0.6, 0.95, i / 25) : 0),
    (i) => 1 + (rabano ? 0 : 0.035 * Math.sin(i * 2.7))
  )
  for (const d of [0.3, 0.5, 0.72, 1])
    M.tubo(
      [
        [p.x, y0 + 0.07 - L * d, 0.05],
        [p.x + 0.12 * ((d * 9) % 2 < 1 ? 1 : -1), y0 - 0.04 - L * d, 0.06],
        [p.x + 0.2 * ((d * 9) % 2 < 1 ? 1 : -1), y0 - 0.14 - L * d, 0.05]
      ],
      (q) => 0.008 * gr * (1 - q * 0.8) + 0.001,
      4,
      { t: 5, c: col('#ecd3a6') }
    )
  const n = rabano ? 7 : 11
  for (let i = 0; i < n; i++) {
    const g = paso(0, 1, (p.g * 1.15 - i * 0.05) / 0.4)
    if (g <= 0) continue
    const s = p.s * 3 + i
    const az = i * 2.4
    const H = (rabano ? 0.75 : 1.05) * (0.75 + 0.35 * azar(s, 1)) * g
    const ab = (0.22 + 0.4 * azar(s, 2)) * (1 + p.mustia * 2.2)
    const q: V[] = []
    for (let k = 0; k < 9; k++) {
      const u = k / 8
      const th = ab * (0.4 + u)
      q.push([
        p.x + Math.cos(az) * Math.sin(th) * H * u + viento(p.x, 1, a, s) * 0.09 * u * u,
        y0 + 0.05 + H * u * Math.cos(th),
        p.z + 0.03 + Math.sin(az) * Math.sin(th) * H * u
      ])
    }
    const c = seca(entre(col('#3f8a34'), col('#86bb4b'), azar(s, 3)), a, s)
    M.tubo(q, (u) => 0.016 * (1 - 0.7 * u), 5, { t: 4, c: seca(col('#8ebb56'), a, s), luz: 0.3 })
    for (let k = 3; k < 9; k++)
      for (const l of k === 8 ? [0] : [-1, 1]) {
        const fr = uni(mas(q[k], q[k - 1], -1))
        const A = Math.atan2(fr[2], fr[0]) + l * 1.1
        const d = uni([Math.cos(A), fr[1] + 0.25, Math.sin(A)] as V)
        hojita(
          M,
          q[k],
          d,
          uni(cruz(uni(cruz(d, [0, 1, 0])), d)),
          (rabano ? 0.3 : 0.2) * (1.25 - k * 0.07),
          g,
          s + k + l,
          a,
          c
        )
      }
  }
}
/** Cebolla o ajo: tubos verdes y el bulbo medio salido. */
export function cebollin(M: Malla, p: Planta, a: Aire) {
  if (p.g <= 0.005) return
  const y0 = alto(p.x, p.z)
  const gr = paso(0.35, 1, p.g)
  cebolla(M, [p.x, y0 - 0.03, 0.06], 0.25 * mez(0.16, 1, gr), p.s)
  for (let i = 0; i < 8; i++) {
    const g = paso(0, 1, (p.g * 1.1 - i * 0.06) / 0.35)
    if (g <= 0) continue
    const s = p.s + i
    const az = i * 2.4
    const H = 1.35 * (0.7 + 0.4 * azar(s, 1)) * g
    const q: V[] = []
    for (let k = 0; k < 12; k++) {
      const u = k / 11
      const th = (0.12 + 0.3 * azar(s, 2)) * (1 + u * 1.3) + p.mustia * 1.5 * u * u
      q.push([
        p.x + Math.cos(az) * Math.sin(th) * H * u + viento(p.x, 1, a, s) * 0.1 * u * u,
        y0 + 0.1 + H * u * Math.cos(th),
        p.z + 0.05 + Math.sin(az) * Math.sin(th) * H * u
      ])
    }
    M.tubo(
      q,
      (u) => 0.034 * (1 - u ** 1.6) + 0.003,
      9,
      { t: 4, c: seca(col('#4f9a45'), a, s), c2: seca(col('#dfe9b8'), a, s), luz: 0.5, brillo: 0.4 },
      (k) => 0.9 * (1 - paso(0, 0.3, k / 11))
    )
  }
}
export function cebolla(M: Malla, o: V, r: number, s: number, c = '#c98a4a') {
  M.bulto(
    o,
    [
      [r, 0, 0],
      [0, r, 0],
      [0, 0, r]
    ],
    { t: 24, c: col(c), c2: col('#f4e3c4'), brillo: 0.8, luz: 0.3, s },
    22,
    30,
    (v, a) =>
      (1 + 0.012 * Math.sin(a * 11)) * (v > 0.82 ? mez(1, 1.32, (v - 0.82) / 0.18) : 1) * (1 - 0.1 * (1 - v) ** 3),
    (i, j) => 0.3 * Math.max(0, Math.sin((j / 30) * 69)) + 0.5 * paso(0.86, 1, i / 21)
  )
  for (let k = 0; k < 9; k++) {
    const t = k * 0.7
    M.tubo(
      [
        mas(o, [0, -r * 0.96, 0]),
        mas(o, [Math.cos(t) * r * 0.25, -r * 1.12, Math.sin(t) * r * 0.25]),
        mas(o, [Math.cos(t) * r * 0.42, -r * 1.2, Math.sin(t) * r * 0.42])
      ],
      () => r * 0.018,
      4,
      { t: 5, c: col('#e9d6b0') }
    )
  }
}
/** Un tallito con sus hojas partidas, como el cilantro o el perejil. `base` y `punta` mandan: sirve en la tierra y en un ramo. */
export function ramita(
  M: Malla,
  base: V,
  d: V,
  L: number,
  g: number,
  s: number,
  a: Aire,
  mustia: number,
  ancha = false,
  /** Cuánto perdió el color, si no va con lo que cuelga. */
  palida = mustia
) {
  const n = 9
  const q: V[] = [base]
  let v = uni(d)
  const ds = (L * mez(0.3, 1, g)) / (n - 1)
  for (let k = 1; k < n; k++) {
    const u = k / (n - 1)
    v = uni([
      v[0] + (azar(s, k) - 0.5) * 0.12 + d[0] * mustia * 0.12,
      v[1] - mustia * (0.05 + 0.42 * u * u),
      v[2] + (azar(s, k + 20) - 0.5) * 0.12 + d[2] * mustia * 0.12
    ])
    q.push(mas(mas(q[k - 1], v, ds), [viento(base[0], 1, a, s) * 0.006 * u, 0, 0]))
  }
  const tono = entre(entre(col('#3f9436'), col('#7fc04a'), azar(s, 31) * 0.7), col('#9c8a3a'), palida * 0.88)
  const c = seca(tono, a, s)
  const cl = seca(entre(col('#8cc765'), col('#8f8048'), palida), a, s)
  M.tubo(q, (u) => 0.0135 * (1 - 0.5 * u), 6, { t: 4, c: cl, luz: 0.5, brillo: 0.5, s })
  const oscuro = seca(entre(col('#256b2a'), col('#6d5f28'), palida * 0.88), a, s)
  const hoja = (b: V, az: number, tam: number, sube: number, gg: number, k: number) => {
    const f = uni([Math.cos(az), sube - mustia * 1.1, Math.sin(az)] as V)
    const la = uni(cruz(f, [0, 1, 0.01]))
    const ar = uni(cruz(la, f))
    const nr = ancha ? 6 : 4
    const nt = ancha ? 15 : 21
    // en abanico: la albahaca, entera; el cilantro, en tres lóbulos hondos y cada uno con sus dientes
    M.tela(
      nr,
      nt,
      (i, j, o) => {
        const r = i / (nr - 1)
        const th = ((j / (nt - 1)) * 2 - 1) * (ancha ? 1.0 : 1.55)
        const lo = ancha
          ? Math.cos(th * 1.2)
          : (0.5 + 0.5 * Math.abs(Math.cos(th * 1.9)) ** 0.8) * (0.9 + 0.13 * Math.cos(th * 11.4))
        const R = tam * r * lo * mez(0.35, 1, gg)
        const x = R * Math.cos(th)
        const y = R * Math.sin(th) * mez(0.3, 1, gg) * (1 - (ancha ? 0.5 : 0.25) * mustia)
        // mustia, cada lóbulo cuelga y se enrolla por su lado
        const z =
          -0.35 * r * r * tam * (0.4 + mustia * (ancha ? 1.8 : 0.5)) +
          (0.09 + (ancha ? 0 : 0.2 * mustia)) * tam * Math.sin(th * (5 - 2 * mustia) + s + k) * r
        for (let n = 0; n < 3; n++) o[n] = b[n] + f[n] * x + la[n] * y + ar[n] * z
        o[3] = (j / (nt - 1)) * 2 - 1
        o[4] = r
      },
      {
        t: 2,
        c: ancha ? c : entre(oscuro, c, azar(s * 3 + k, 8) ** 0.7),
        c2: seca(entre(col('#b9dc6c'), col('#a8924c'), palida), a, s),
        luz: 0.95 - 0.5 * palida,
        brillo: 0.35 - 0.25 * palida,
        s: azar(s + k, 5)
      },
      false,
      (i) => 0.3 * (1 - i / (nr - 1))
    )
  }
  const az = Math.atan2(d[2], d[0]) + s
  // Cada rama acaba en tres hojitas; una sola, grande, en la albahaca.
  const brote = (b: V, dir: V, A: number, tam: number, gg: number, k: number) => {
    if (ancha) return hoja(b, A, tam, 0.55, gg, k)
    for (const [n, l] of [0, 1, -1].entries()) {
      const e = mas(b, uni([Math.cos(A + l * 1.15), dir[1], Math.sin(A + l * 1.15)] as V), tam * (l ? 0.42 : 0.75) * gg)
      M.tubo([b, e], () => 0.005, 4, { t: 4, c: cl, luz: 0.5 })
      hoja(
        e,
        A + l * (0.95 + 0.3 * azar(s + n, k)),
        tam * (l ? 0.72 : 0.86),
        0.45 + 0.5 * azar(s + n, k + 3),
        gg,
        k * 3 + n
      )
    }
  }
  brote(q[n - 1], [0, 0.9 - mustia, 0], az, 0.15 * mez(0.5, 1, g) * (ancha ? 1.45 : 1), g, 0)
  for (const [k, l] of [
    [7, 1],
    [6, -1],
    [5, 1],
    [4, -1]
  ] as const) {
    const gg = lim(g * 1.3 - (8 - k) * 0.1)
    if (gg <= 0) continue
    const A = az + l * (1.2 + 0.5 * azar(s, k))
    const e = mas(q[k], uni([Math.cos(A), 0.7 - mustia, Math.sin(A)] as V), 0.15 * gg)
    M.tubo([q[k], e], () => 0.007, 4, { t: 4, c: cl })
    brote(e, [0, 0.5 - mustia, 0], A, 0.125 * (ancha ? 1.45 : 1) * mez(0.7, 1, azar(s, k + 7)), gg, k)
  }
}
/** Una mata de hierbas: cilantro, perejil, o albahaca con `ancha`. */
export function hierbas(M: Malla, p: Planta, a: Aire, ancha = false) {
  if (p.g <= 0.005) return
  const n = 15
  for (let i = 0; i < n; i++) {
    const g = paso(0, 1, (p.g * 1.2 - i * 0.035) / 0.45)
    if (g <= 0) continue
    const s = p.s * 9 + i
    const az = i * 2.4
    const ab = 0.12 + 0.5 * (i / n)
    ramita(
      M,
      [p.x + Math.cos(az) * 0.03, alto(p.x, p.z) - 0.02, p.z + Math.sin(az) * 0.03],
      [Math.cos(az) * ab, 1, Math.sin(az) * ab],
      (0.95 - 0.3 * (i / n)) * (0.85 + 0.3 * azar(s, 1)),
      g,
      s,
      a,
      p.mustia,
      ancha
    )
  }
}
/** Una flor alta (cempasúchil, girasol con `sol`): capullo, y pétalos que se abren por vueltas. */
export function florAlta(M: Malla, p: Planta, a: Aire, sol = false, color = '#ff9a14') {
  if (p.g <= 0.005) return
  const H = (sol ? 2.9 : 1.35) * paso(0, 1, p.g ** 0.85) + 0.05
  tallo(M, p, H, (sol ? 0.055 : 0.035) * mez(0.35, 1, p.g), a)
  nace(M, p, a, H)
  const n = sol ? 11 : 13
  for (let i = 0; i < n; i++) {
    const q = (i + 1) / (n + 1)
    const g = paso(0, 1, (p.g - 0.06 - q * 0.6) / 0.24)
    if (g <= 0) continue
    const s = p.s * 3 + i
    const az = i * 2.4
    const b = enTallo(p, q * H, H, a)
    if (sol) {
      const d = uni([Math.cos(az), 0.35 - p.mustia, Math.sin(az)] as V)
      const e = mas(b, d, 0.22 * g)
      M.tubo([b, e], () => 0.017, 5, { t: 4, c: seca(col('#8ab04c'), a, s) })
      hojita(M, e, d, uni(cruz(uni(cruz(d, [0, 1, 0])), d)), 0.62 * (1 - 0.35 * q), g, s, a, seca(col('#4b8a35'), a, s))
    } else trifolio(M, b, az, g, 0.26 * (1 - 0.3 * q), s, a)
  }
  const gc = paso(0.72, 0.95, p.g)
  const fl = lim(p.flor)
  if (gc <= 0) return
  const b = enTallo(p, H, H, a)
  const R = (sol ? 0.5 : 0.27) * mez(0.35, 1, fl)
  const d = uni([0.18 + viento(p.x, H, a, p.s) * 0.08, (sol ? 0.5 : 1.1) - p.mustia * 1.6, 0.85] as V)
  const e = ejes(d, 1, 1)
  M.bulto(b, ejes(d, (sol ? 0.2 : 0.1) * gc, (sol ? 0.08 : 0.11) * gc), { t: 0, c: seca(col('#5f9440'), a, 3) }, 8, 14)
  const vueltas = sol ? 2 : 5
  for (let v = 0; v < vueltas; v++) {
    const m = sol ? 21 : 15 - v * 2
    const g = paso(0, 1, fl * 1.5 - v * 0.12)
    if (g <= 0) continue
    for (let k = 0; k < m; k++) {
      const t = (k / m) * 6.283 + v * 0.3
      const s = v * 30 + k
      const el = mez(1.35, sol ? 0.12 : 0.15 + v * 0.27, g)
      const L = R * (sol ? 1 - 0.14 * v : 1 - 0.15 * v) * (0.9 + 0.2 * azar(s, 6))
      const r0 = sol ? R * 0.36 : 0.02
      const di = mas(mas([0, 0, 0], e[0], Math.cos(t)), e[2], Math.sin(t))
      const la = mas(mas([0, 0, 0], e[0], -Math.sin(t)), e[2], Math.cos(t))
      const c = seca(entre(col(color), col(sol ? '#ffd84a' : '#ffc23c'), azar(s, 7) * 0.6), a, s)
      M.tela(
        6,
        5,
        (i, j, o) => {
          const w = i / 5
          const u = (j / 4) * 2 - 1
          const an = L * (sol ? 0.17 : 0.3) * Math.sin(Math.PI * lim(w ** 0.7 * 0.88 + 0.04)) ** 0.7
          const x = r0 + L * w * Math.cos(el) * 0.8
          const y =
            0.04 + L * w * Math.sin(el) + Math.sin(u * 7 + s) * 0.02 * w * (sol ? 0.3 : 1) - (sol ? 0.1 * w * w * L : 0)
          for (let n = 0; n < 3; n++) o[n] = b[n] + di[n] * x + la[n] * u * an + d[n] * y
          o[3] = u * 0.3
          o[4] = 0.5 + w * 0.5
        },
        { t: 7, c, c2: col('#d4480e'), luz: 0.8, s: 0.2 },
        false,
        (i) => (sol ? 0 : 0.5 * (1 - i / 5))
      )
    }
  }
  if (sol)
    M.bulto(
      mas(b, d, 0.05),
      ejes(d, R * 0.42, 0.06),
      { t: 17, c: seca(col('#5a3014'), a, 4), c2: col('#2c160a'), brillo: 0.1 },
      9,
      26
    )
}

/** Las raíces de estas plantas, a la vista en el corte. `meta`: la olla de barro que buscan. */
export function raices(M: Malla, x: number, l: number, seco: number, s: number, fina = false, meta?: Meta) {
  if (l <= 0) return
  const R = unaVez(`otra ${x} ${s} ${fina} ${meta ? [meta.x, meta.y, meta.r].join() : ''}`, () =>
    Array.from({ length: fina ? 9 : 11 }, (_, i) => {
      const q = i / (fina ? 8 : 10) - 0.5
      return raiz(
        [x + q * 0.1, alto(x, 0) - 0.05, -0.01],
        q * (meta ? 1.3 : 2.3) + (azar(i, s + 61) - 0.5) * 0.3,
        (meta ? 1.25 : 1.1) + 0.9 * azar(i, s + 62),
        (fina ? 0.008 : 0.014) + 0.007 * azar(i, s + 63),
        0.015,
        s * 13 + i + 3,
        1,
        0,
        meta
      )
    })
  )
  R.forEach((r, i) =>
    pintaRaiz(M, r, l - 0.07 * (i % 4), entre(col('#dcbd8c'), col('#7a5430'), seco), col('#fff3d6'), 1 - 0.45 * seco)
  )
}
