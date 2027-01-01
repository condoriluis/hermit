/** Maíz, frijol y calabaza con su botánica: cada hoja nace enrollada o doblada, se abre, se arquea y se mece. */
import { ejes, type Malla } from './malla.ts'
import { alto, azar, brinca, col, cruz, entre, lim, mas, men, mez, onda, paso, por, uni, type V } from './util.ts'

const C = {
  maiz: '#4f8a2b',
  maizClaro: '#93b944',
  tallo: '#7fa23c',
  paja: '#d2a75a',
  pajaO: '#9a6a34',
  frijol: '#3c8430',
  frijolClaro: '#86b545',
  calabaza: '#437f3c',
  calabazaClara: '#8fbf5c',
  flor: '#ffb31f',
  florO: '#ff8a12',
  raiz: '#b88f6c',
  raizF: '#ecd3a6',
  nodulo: '#d9605f',
  noduloC: '#ff9c86'
}
export type Aire = { t: number; fuerza: number; seco: number }
/** El viento: ráfagas que pasan de izquierda a derecha, con lo de arriba más atrasado. */
export const viento = (x: number, y: number, a: Aire, s = 0) =>
  a.fuerza * (0.5 + 0.5 * Math.sin(a.t * 0.9 - x * 0.35)) * (onda(a.t * 1.7 - x * 0.5 - y * 0.18, s) * 0.8 + 0.45)
export const seca = (c: V, a: Aire, s: number, antes = 0): V => {
  const k = paso(0, 1, a.seco * 1.5 - azar(s, 77) * 0.45 + antes)
  return entre(c, entre(col(C.paja), col(C.pajaO), azar(s, 78) * 0.7), k)
}

// ── Maíz ──
export type Maiz = {
  x: number
  z: number
  alto: number
  s: number /** 0 a 1: de la semilla a la espiga. */
  edad: number
  giro: number
  mazorca?: number
  lod?: number
}
const NUDOS = 13
/** El tallo a la altura `y`: se mece más cuanto más arriba. */
export const talloMaiz = (m: Maiz, y: number, a: Aire): V => {
  const k = lim(y / m.alto, 0, 1.3)
  return [
    m.x + viento(m.x, y, a, m.s) * 0.34 * k * k + 0.05 * Math.sin(y * 0.9 + m.s),
    alto(m.x, m.z) + y,
    m.z + 0.04 * Math.sin(y * 1.3 + m.s * 2)
  ]
}
/** Lo que ha estirado cada entrenudo: primero los de abajo. */
const ENTRE = Array.from({ length: NUDOS }, (_, k) => 0.045 + 0.115 * Math.sin(((k + 1.2) / (NUDOS + 1)) * 2.5))
const TODO = ENTRE.reduce((a, b) => a + b, 0)
const nudo = (m: Maiz, i: number) => {
  let y = 0
  for (let k = 0; k < i; k++) y += ENTRE[k] * paso(0.16 + k * 0.045, 0.42 + k * 0.052, m.edad)
  return (y * m.alto) / TODO
}
export const altura = (m: Maiz) => nudo(m, NUDOS) + 0.02

export function hojaMaiz(
  M: Malla,
  b: V,
  az: number,
  L: number,
  W: number,
  g: number,
  caida: number,
  s: number,
  a: Aire,
  nl: number,
  seco0: number
) {
  if (g < 0.02) return
  const dir: V = [Math.cos(az), 0, Math.sin(az)]
  const lat: V = [-Math.sin(az), 0, Math.cos(az)]
  const abre = paso(0.35, 1, g)
  const e = Math.min(1, g * 1.15)
  const n = nl
  const ds = (L * e) / (n - 1)
  let p: V = b
  const eje: { p: V; t: V; v: number }[] = []
  const vx = viento(b[0], b[1], a, s * 1.3)
  const vz = viento(b[0] + 3, b[1], a, s * 2.1) * 0.5
  for (let i = 0; i < n; i++) {
    const q = i / (n - 1)
    const th =
      mez(0.07, 0.42 + 0.22 * azar(s, 3), abre) + (caida * abre + a.seco * 0.9) * q ** 1.35 + 0.05 * Math.sin(q * 9 + s)
    const az2 = (azar(s, 4) - 0.5) * 1.1 * q * abre
    const d: V = [dir[0] * Math.cos(az2) + lat[0] * Math.sin(az2), 0, dir[2] * Math.cos(az2) + lat[2] * Math.sin(az2)]
    const t = uni([d[0] * Math.sin(th) + vx * q * q * 0.42, Math.cos(th) + 0.0, d[2] * Math.sin(th) + vz * q * q * 0.3])
    if (i) p = mas(p, t, ds)
    eje.push({ p, t, v: 1 - e + q * e })
  }
  const nc = nl > 12 ? 9 : 5
  const c = seca(entre(col(C.maiz), col(C.maizClaro), azar(s, 5) * 0.4 + (1 - abre) * 0.45), a, s, seco0)
  M.tela(
    n,
    nc,
    (i, j, o) => {
      const { p, t, v } = eje[i]
      const u = (j / (nc - 1)) * 2 - 1
      const w =
        W * mez(0.3, 1, paso(0.1, 0.7, g)) * (0.42 + 0.58 * paso(0, 0.3, v)) * Math.max(0.0, 1 - v ** 2.3) ** 0.85
      const q = i / (n - 1)
      const punta = mez(0.25 + 0.75 * paso(0, 0.4, q), 1, abre)
      const suelta = paso(0.3, 0.95, g + q * 0.35) * (1 - a.seco * 0.35)
      const ro = mez(2.9, 0.75, suelta)
      const A = uni(cruz(t, cruz([0, 1, 0], dir[0] || dir[2] ? dir : t)))
      const la = uni(cruz(t, A))
      const arr = cruz(la, t)
      const x = (w * punta * Math.sin(u * ro)) / ro
      const ond = Math.sin(v * 17 + s * 3 + (u > 0 ? 1.3 : 0)) * u * u * w * 0.3 * suelta
      const y = (w * punta * (1 - Math.cos(u * ro))) / ro + ond
      const tw = (azar(s, 6) - 0.5) * 1.3 * q * q * suelta
      const X = x * Math.cos(tw) - y * Math.sin(tw)
      const Y = x * Math.sin(tw) + y * Math.cos(tw)
      for (let k = 0; k < 3; k++) o[k] = p[k] + la[k] * X + arr[k] * Y
      o[3] = u
      o[4] = v
    },
    { t: 1, c, luz: 0.85 * (1 - a.seco * 0.4), brillo: 0.34, s: azar(s, 9), c2: seca(col('#c9b84c'), a, s, 0.2) },
    false,
    (i) => 0.28 * paso(0.86, 1, i / (n - 1))
  )
}
function mazorca(M: Malla, m: Maiz, a: Aire, i: number, az: number, g: number, abre: number) {
  if (g <= 0) return
  const y = nudo(m, i)
  const b = talloMaiz(m, y, a)
  const d = uni([Math.cos(az) * 0.5, 1, Math.sin(az) * 0.5] as V)
  const L = 1.0 * mez(0.25, 1, g)
  const R = 0.155 * mez(0.3, 1, g)
  const o = mas(b, [Math.cos(az), 0, Math.sin(az)], 0.13)
  const f = cruz(d, uni(cruz(d, [0, 0, 1])))
  const e = ejes(d, 1, 1)
  const P = (h: number, r: number, t: number): V => mas(mas(mas(o, d, h), e[0], r * Math.cos(t)), e[2], r * Math.sin(t))
  const perfil = (v: number) => R * Math.sin(Math.PI * Math.min(0.97, 0.16 + v * 0.8)) ** 0.62
  if (abre > 0) {
    // los granos: hileras, cada uno un bultito de su color
    const TONOS = ['#ffcf3f', '#ffc02e', '#f7a325', '#7a2f6b', '#3f3a78', '#c8452f']
    const nh = 15
    const na = 17
    M.bulto(P(L * 0.5, 0, 0), ejes(d, R * 0.72, L * 0.47), { t: 0, c: col('#e9b43a') }, 8, 10)
    for (let h = 0; h < nh; h++)
      for (let k = 0; k < na; k++) {
        const v = (h + 0.6 + (k % 2) * 0.12) / (nh + 0.6)
        const t = (k / na) * 6.283
        const r = perfil(v) * 0.84
        const rr = azar(h * 31 + k, 41)
        const c = col(TONOS[rr < 0.58 ? Math.floor(rr * 5.1) : rr < 0.72 ? 3 : rr < 0.86 ? 4 : 5])
        const ce = P(L * (0.04 + v * 0.92), r, t)
        const ra = uni(men(ce, P(L * (0.04 + v * 0.92), 0, 0)))
        M.bulto(
          ce,
          ejes(d, ((r * 6.283) / na) * 0.56, (L / nh) * 0.52, 0.035, ra),
          { t: 6, c, brillo: 0.85, luz: 0.25 },
          5,
          6
        )
      }
  }
  for (let h = 0; h < 7; h++) {
    // las hojas que la envuelven
    const t0 = (h / 7) * 6.283 * 2.4 + i
    const cara = Math.cos(t0 - 1.35) > 0.05 ? 1 : 0
    const ab = abre * cara
    const Lh = L * (1.06 + 0.16 * azar(h, 42))
    const c = seca(entre(col('#a6c65a'), col('#6f9c3a'), h / 7), a, h + i * 9, 0.15)
    M.tela(
      10,
      6,
      (p, q, out) => {
        const v = p / 9
        const u = (q / 5) * 2 - 1
        const cu = ab * 2.2 * paso(0.12, 1, v) * v
        const anc = 0.95 * (1 - v ** 3.2) + 0.03
        const r = (perfil(Math.min(1, v * 0.97)) + 0.014 + 0.006 * h) * (v > 0.85 ? mez(1, 0.5, (v - 0.85) / 0.15) : 1)
        const h1 = v * Lh
        const z = P(h1 * mez(1, Math.cos(cu * 0.6), ab), r + Math.sin(cu) * Lh * 0.42, t0 + u * anc)
        out[0] = z[0]
        out[1] = z[1] - ab * v * v * 0.25
        out[2] = z[2]
        out[3] = u
        out[4] = v
      },
      { t: 1, c, luz: 0.6, brillo: 0.2, s: azar(h, 43) }
    )
  }
  const ns = Math.round(26 * paso(0.35, 0.8, g))
  for (let h = 0; h < ns; h++) {
    // el cabello
    const t0 = azar(h, 44) * 6.283
    const la = 0.2 + 0.28 * azar(h, 45)
    const pts: V[] = []
    for (let k = 0; k < 7; k++) {
      const q = k / 6
      const z = P(
        L * 1.0 + la * q * (1 - 0.6 * q),
        0.02 + 0.2 * q * q * (0.5 + azar(h, 46)),
        t0 + Math.sin(q * 5 + h) * 0.4
      )
      pts.push([z[0] + viento(z[0], z[1], a, h) * 0.06 * q, z[1] - 0.25 * q * q * azar(h, 47), z[2]])
    }
    M.tubo(pts, (s) => 0.0055 * (1 - s * 0.6), 3, {
      t: 0,
      c: seca(entre(col('#ffe59a'), col('#d9663a'), azar(h, 48)), a, h),
      luz: 0.6
    })
  }
  void f
}
export function maiz(M: Malla, m: Maiz, a: Aire) {
  const g = m.edad
  if (g <= 0) return
  const lod = m.lod ?? 0
  const H = altura(m)
  const R = 0.115 * mez(0.28, 1, paso(0.05, 0.6, g)) * (m.alto / 6)
  const n = lod ? 9 : 46
  const pts: V[] = []
  for (let i = 0; i < n; i++) pts.push(talloMaiz(m, -0.06 + ((H + 0.06) * i) / (n - 1), a))
  const ny = Array.from({ length: NUDOS + 1 }, (_, i) => nudo(m, i))
  const tt = seca(col(C.tallo), a, m.s)
  M.tubo(
    pts,
    (s) => {
      const y = s * H
      let b = 1
      if (!lod) for (const q of ny) b = Math.max(b, 1 + 0.2 * Math.exp(-(((y - q) / 0.028) ** 2)))
      return R * (1 - s * 0.55) * b
    },
    lod ? 5 : 12,
    { t: 4, c: tt, brillo: 0.3, s: m.s, c2: seca(col('#8c4a55'), a, m.s) },
    (i) => (lod ? 0 : 0.55 * (1 - paso(0, 0.16, i / n)))
  )
  for (let i = 0; i < NUDOS + 1; i++) {
    const nace = 0.01 + i * 0.05
    const gh = lim((g - nace) / 0.3)
    if (gh <= 0) continue
    const s = m.s * 13 + i
    const az = m.giro + (i % 2) * Math.PI + (azar(s, 1) - 0.5) * 0.9
    const q = i / NUDOS
    const L =
      (0.8 + 2.35 * Math.sin(Math.PI * (0.18 + q * 0.68))) *
      (m.alto / 6) *
      (0.86 + 0.28 * azar(s, 2)) *
      mez(0.5, 1, paso(0.1, 0.5, g))
    const va = (i < NUDOS ? (ny[i + 1] - ny[i]) * 0.78 : 0.05) + 0.03
    const b = talloMaiz(m, ny[i] + va, a)
    hojaMaiz(
      M,
      b,
      az,
      L,
      (0.1 + 0.075 * Math.sin(Math.PI * (0.15 + q * 0.7))) * (m.alto / 6) * 1.8,
      gh,
      1.35 + 0.85 * azar(s, 7),
      s,
      a,
      lod ? 7 : 34,
      i < 2 ? paso(0.75, 1.0, g) * 0.8 : 0
    )
    if (!lod && gh > 0.4 && i < NUDOS) {
      const y0 = ny[i] - 0.01
      const y1 = ny[i] + va
      const p2: V[] = [0, 0.25, 0.5, 0.75, 0.93, 1].map((k) => talloMaiz(m, mez(y0, y1, k), a))
      M.tubo(
        p2,
        (k) => R * (1.07 + 0.18 * Math.exp(-k * 9) + 0.1 * k + 0.16 * paso(0.85, 1, k)) * (1 - q * 0.55),
        14,
        {
          t: 4,
          c: seca(entre(col(C.tallo), col(C.maizClaro), azar(s, 8)), a, s),
          brillo: 0.25,
          s,
          c2: seca(col('#d5e08c'), a, s)
        },
        (k) => (k > 3 ? 0.7 : 0)
      )
    }
  }
  const ge = paso(0.72, 0.98, g)
  if (ge > 0) {
    // la espiga
    const b = talloMaiz(m, H, a)
    for (let k = 0; k < (lod ? 4 : 11); k++) {
      const az = k * 2.4 + m.s
      const ab = k ? mez(0.05, 0.38 + 0.4 * azar(k, 51), ge) : 0.03
      const L = (k ? 0.5 + 0.25 * azar(k, 52) : 0.95) * ge * (m.alto / 6)
      const pp: V[] = []
      for (let i = 0; i < 9; i++) {
        const q = i / 8
        const an = ab * (0.6 + q * 1.1)
        pp.push([
          b[0] + Math.cos(az) * Math.sin(an) * L * q + viento(b[0], b[1], a, k) * 0.16 * q * q,
          b[1] + k * 0.02 + Math.cos(an) * L * q,
          b[2] + Math.sin(az) * Math.sin(an) * L * q
        ])
      }
      M.tubo(pp, (s) => 0.014 * (1 - s * 0.6), 4, { t: 0, c: seca(col('#c9b35a'), a, k) })
      if (!lod)
        for (let i = 1; i < 9; i++)
          for (let j = 0; j < 4; j++) {
            const t0 = j * 1.6 + i
            const c = mas(pp[i], [Math.cos(t0) * 0.022, -0.01, Math.sin(t0) * 0.022])
            M.bulto(
              c,
              ejes([Math.cos(t0) * 0.5, 0.9, Math.sin(t0) * 0.5], 0.0135, 0.042),
              { t: 0, c: seca(entre(col('#e8c766'), col('#b8694f'), azar(i * 5 + j, 53)), a, j), luz: 0.5 },
              4,
              4
            )
          }
    }
  }
  if (!lod && m.mazorca) {
    const k = paso(0.78, 1, g)
    mazorca(M, m, a, 7, 0.35, k, m.mazorca - 1)
    mazorca(M, m, a, 6, Math.PI - 0.5, k * 0.8, 0)
  }
}

// ── Frijol ──
export type Frijol = {
  x: number
  z: number
  s: number /** Segundos desde que salió. */
  sube: number
  brota: number
  flor: number
  vaina: number
  poste: Maiz
}
const GIRO = 6.28319 / 0.82
/** La guía a la altura `h`: va del suelo al maíz y se enrosca con hélice a la derecha. */
export function guia(f: Frijol, h: number, a: Aire): V {
  const k = paso(0.12, 0.62, h)
  const t = talloMaiz(f.poste, h, a)
  const r = 0.125 * (1 - 0.5 * lim(h / f.poste.alto)) + 0.028
  const an = 2.6 + Math.max(0, h - 0.4) * GIRO
  const e: V = [t[0] + Math.cos(an) * r, t[1], t[2] - Math.sin(an) * r]
  const b: V = [f.x, alto(f.x, f.z) + h * 0.9, f.z + 0.03]
  return entre(b, e, k)
}
export function hojita(M: Malla, b: V, d: V, arr: V, L: number, g: number, s: number, a: Aire, c: V) {
  if (g <= 0.02) return
  const la = uni(cruz(d, arr))
  const n = 14
  const L1 = L * mez(0.3, 1, g)
  const dob = mez(1.45, 0.16, paso(0.2, 1, g))
  const cae = 0.9 * paso(0.3, 1, g) + a.seco * 1.4
  M.tela(
    n,
    7,
    (i, j, o) => {
      const v = i / (n - 1)
      const u = (j / 6) * 2 - 1
      const w = L1 * 0.44 * Math.sin(Math.PI * Math.min(1, v ** 0.58)) ** 0.8 * (1 - 0.15 * v) + 0.002
      const x = Math.cos(dob) * u * w
      const y =
        Math.abs(u) * Math.sin(dob) * w - cae * v * v * L1 * 0.42 + Math.sin(v * 11 + s + u * 3) * 0.018 * L1 * g
      for (let k = 0; k < 3; k++) o[k] = b[k] + d[k] * v * L1 + la[k] * x + arr[k] * y
      o[3] = u
      o[4] = v
    },
    { t: 2, c, luz: 0.9, brillo: 0.22, s: azar(s, 12) }
  )
}
export function trifolio(M: Malla, b: V, az: number, g: number, tam: number, s: number, a: Aire) {
  if (g <= 0) return
  const w = viento(b[0], b[1], a, s)
  const d: V = uni([Math.cos(az), 0.55 - 0.2 * g, Math.sin(az)])
  const L = tam * mez(0.15, 0.95, g)
  const pts: V[] = []
  for (let i = 0; i < 6; i++) {
    const q = i / 5
    pts.push([b[0] + d[0] * L * q + w * 0.07 * q * q, b[1] + d[1] * L * q * (1 - 0.25 * q * g), b[2] + d[2] * L * q])
  }
  const cl = seca(col('#93b957'), a, s)
  M.tubo(pts, (q) => 0.0135 * (1 - 0.35 * q), 5, { t: 0, c: cl, luz: 0.3 })
  const e = pts[5]
  const c = seca(entre(col(C.frijol), col(C.frijolClaro), (1 - g) * 0.8 + azar(s, 13) * 0.3), a, s)
  const flap = w * 0.25
  const A = az + flap
  const sube = mez(0.9, -0.12, g)
  const fr: V = uni([Math.cos(A), sube, Math.sin(A)])
  const arr = uni(cruz(uni(cruz(fr, [0, 1, 0])), fr))
  const m = mas(e, fr, tam * 0.2 * g)
  M.tubo([e, m], () => 0.008, 4, { t: 0, c: cl })
  hojita(M, m, fr, arr, tam * 1.0, g, s, a, c)
  for (const q of [-1, 1]) {
    const B = A + q * mez(0.35, 1.45, g)
    const f2: V = uni([Math.cos(B), sube - 0.1 + flap * q, Math.sin(B)])
    hojita(
      M,
      e,
      f2,
      uni(cruz(uni(cruz(f2, [0, 1, 0])), f2)),
      tam * (0.84 + 0.1 * azar(s, 14 + q)),
      lim(g * 1.1 - 0.06),
      s + q * 7,
      a,
      c
    )
  }
}
export function florecita(M: Malla, b: V, g: number, s: number, a: Aire) {
  if (g <= 0) return
  const r = 0.085 * g
  const d = uni([Math.cos(s * 2.1), 0.3, Math.abs(Math.sin(s * 2.1)) + 0.5] as V)
  const e = ejes(d, 1, 1)
  const c = seca(entre(col('#e9b6ff'), col('#fff0fb'), azar(s, 15)), a, s, 0.4)
  for (let k = 0; k < 5; k++) {
    const an = (k / 5) * 6.283 + 0.3
    const gr = k === 0 ? 1.5 : 1
    M.tela(
      5,
      5,
      (i, j, o) => {
        const v = i / 4
        const u = (j / 4) * 2 - 1
        const w = Math.sin(Math.PI * Math.min(1, v ** 0.7 * 0.94)) * r * 0.62 * gr
        const q = v * r * gr
        const y = q * mez(1.2, 0.35, g) + (k === 1 || k === 2 ? r * 0.4 : 0)
        for (let n = 0; n < 3; n++)
          o[n] =
            b[n] +
            (e[0][n] * Math.cos(an) + e[2][n] * Math.sin(an)) * q +
            (-e[0][n] * Math.sin(an) + e[2][n] * Math.cos(an)) * u * w +
            d[n] * (y + u * u * r * 0.1)
        o[3] = u
        o[4] = v
      },
      { t: 7, c, luz: 0.9, s: 0.3 },
      false
    )
  }
}
export function frijol(M: Malla, f: Frijol, a: Aire) {
  const b = f.brota
  if (b <= 0) return
  const y0 = alto(f.x, f.z)
  if (b < 1 || f.sube < 1.2) {
    // el codo que rompe la tierra y se endereza con sus dos cotiledones
    const e = paso(0.35, 0.95, b)
    const H = 0.34 * paso(0, 0.9, b)
    const pts: V[] = []
    for (let i = 0; i < 12; i++) {
      const q = i / 11
      const gan = (1 - e) * 2.6 * Math.max(0, q - 0.45) ** 1.1
      pts.push([
        f.x + Math.sin(gan) * 0.14 * (1 - e) * (q > 0.45 ? 1 : 0) + Math.sin(q * 3) * 0.02,
        y0 - 0.05 + H * q * (1 - (1 - e) * 0.5 * Math.max(0, q - 0.55) * 2),
        f.z + 0.03
      ])
    }
    M.tubo(pts, (s) => 0.032 * (1 - 0.25 * s), 8, { t: 4, c: entre(col('#c9cf86'), col('#a7be6a'), b), luz: 0.3 })
    const p = pts[11]
    const caen = paso(0.6, 1.2, f.sube)
    for (const q of [-1, 1]) {
      const ab = paso(0.5, 1, b) * 1.15
      const d: V = uni([q * Math.sin(ab) + (1 - e) * 0.8, Math.cos(ab) - (1 - e) * 1.5, 0.15])
      M.bulto(
        mas(p, d, 0.075),
        ejes(d, 0.055 * (1 - caen), 0.095 * (1 - caen), 0.026),
        { t: 0, c: entre(col('#d8c77a'), col('#8fae4e'), e), luz: 0.3, brillo: 0.3 },
        7,
        8
      )
    }
    for (const q of [-1, 1]) {
      const g = paso(0.62, 1, b) * (1 - caen * 0.3)
      const A = q > 0 ? 0.5 : 2.7
      const d: V = uni([Math.cos(A), 0.45, Math.sin(A)])
      hojita(M, p, d, uni(cruz(uni(cruz(d, [0, 1, 0])), d)), 0.3, g, q + 4, a, col('#6fae45'))
    }
  }
  const h = f.sube
  if (h <= 0) return
  const n = Math.max(10, Math.round(h * 26))
  const ba = mez(0.1, -0.14, paso(0.9, 1.2, h))
  const pts: V[] = []
  for (let i = 0; i <= n; i++) {
    const y = ba + ((h + 0.1 - ba) * i) / n
    const p = guia(f, y, a)
    const q = lim((y - h + 0.35) / 0.45)
    const w = a.t * 3.1
    pts.push([p[0] + Math.cos(w) * 0.13 * q * q * (1 - a.seco), p[1], p[2] + (Math.sin(w) * 0.13 + 0.08) * q * q])
  } // la punta busca en círculos
  M.tubo(
    pts,
    (s) => mez(0.037, 0.012, paso(0.4, 1, s)),
    7,
    { t: 4, c: seca(col('#a9c95c'), a, 5), c2: seca(col('#8a3550'), a, 5), luz: 0.2, brillo: 0.4, s: 2 },
    (i) => 0.95 * (1 - paso(0.72, 1, i / n))
  )
  const NH = 20
  for (let k = 0; k < NH; k++) {
    const y = 0.4 + k * 0.225
    if (y > h) break
    const s = k * 3 + f.s
    const g = brinca(0, 1.05, (h - y) * 1.05)
    const p = guia(f, y, a)
    const t = talloMaiz(f.poste, y, a)
    const base = Math.atan2(p[2] - t[2], p[0] - t[0])
    const az = base + (azar(s, 16) - 0.5) * 0.9 + 0.25
    trifolio(M, p, az, lim(g, 0, 1.08), (0.45 + 0.13 * azar(s, 17)) * (1 - 0.3 * (k / NH)), s, a)
    const gf = brinca(0, 1, f.flor * 2.2 - k * 0.07)
    if (k % 2 && k > 2) {
      const pe: V = [p[0] + Math.cos(az + 0.9) * 0.16, p[1] + 0.1, p[2] + Math.sin(az + 0.9) * 0.16 + 0.05]
      if (f.flor > 0 && f.vaina < 0.5) {
        M.tubo([p, pe], () => 0.007, 4, { t: 0, c: seca(col('#93b957'), a, s) })
        for (let j = 0; j < 3; j++)
          florecita(
            M,
            mas(pe, [Math.cos(j * 2 + s) * 0.05, j * 0.05 - 0.02, 0.03]),
            gf * (1 - paso(0.1, 0.5, f.vaina)),
            s + j,
            a
          )
      }
    }
    if (k % 3 === 1 && f.vaina > 0 && k > 2)
      for (let j = 0; j < 2; j++) {
        const gv = paso(0, 1, f.vaina * 1.4 - 0.1 * (k % 4))
        if (gv < 0.02) continue
        const L = 0.5 * gv
        const x0 = p[0] + Math.cos(az + 1.2 + j) * 0.12
        const z0 = p[2] + Math.sin(az + 1.2 + j) * 0.12 + 0.05
        const pp: V[] = []
        for (let i = 0; i < 12; i++) {
          const q = i / 11
          pp.push([
            x0 + Math.sin(q * 1.5 + j) * 0.09 * (j ? 1 : -1) + viento(x0, p[1], a, s) * 0.06 * q,
            p[1] - L * q,
            z0
          ])
        }
        M.tubo([p, pp[0]], () => 0.008, 4, { t: 0, c: seca(col('#93b957'), a, s) })
        M.tubo(
          pp,
          (q) => 0.034 * Math.sin(Math.PI * lim(q * 0.94 + 0.04)) ** 0.45,
          8,
          {
            t: 0,
            c: seca(entre(col('#a6cf62'), col('#c45a6e'), azar(s + j, 18) * 0.5), a, s + j),
            luz: 0.4,
            brillo: 0.35
          },
          undefined,
          (i) => 1 + 0.22 * Math.sin(i * 1.9)
        )
      }
  }
}

// ── Calabaza ──
export type Calabaza = {
  x: number
  z: number
  s: number
  brota: number /** Largo de las guías. */
  corre: number
  flor: number
  fruto: number
}
const lobulo = (t: number) => {
  const a = Math.abs(t)
  return (0.74 + 0.26 * Math.abs(Math.cos(t * 2.5)) ** 0.9) * (1 - 0.1 * (a / 3.14)) * mez(1, 0.3, paso(2.55, 3.1, a))
}
/** Una hoja grande: nace como sombrilla cerrada, se abre y queda ahuecada con la orilla ondulada. */
export function hojaCalabaza(M: Malla, b: V, nor: V, frente: V, R: number, g: number, s: number, a: Aire, seco0 = 0) {
  if (g <= 0.02) return
  const arr = uni(nor)
  const la = uni(cruz(frente, arr))
  const fr = cruz(arr, la)
  const nr = 9
  const nt = 46
  const R1 = R * mez(0.22, 1, g)
  const ab = paso(0.15, 1, g)
  const cop = mez(1.35, 0.2 + 0.2 * azar(s, 21), ab) - a.seco * 1.2
  const c = seca(entre(col(C.calabaza), col(C.calabazaClara), (1 - ab) * 0.7 + azar(s, 22) * 0.28), a, s, seco0)
  M.tela(
    nr,
    nt,
    (i, j, o) => {
      const q = (i / (nr - 1)) ** 0.85
      const t = ((j / (nt - 1)) * 2 - 1) * 3.1
      const r = R1 * q * lobulo(t) * (1 + 0.035 * Math.sin(t * 31 + s) * q * q)
      const el = cop * (1 - 0.55 * q)
      const pl = (1 - ab) * 0.3 * Math.cos(t * 5) * q
      const x = r * Math.cos(el)
      const y =
        r * Math.sin(el) +
        R1 *
          (0.055 * Math.sin(t * 3 + s * 2) * q * q +
            0.05 * Math.sin(t * 7 + s) * q ** 3 -
            0.18 * q * q * ab * (0.5 + azar(s, 23)) -
            0.045 * Math.abs(Math.sin(t * 2.5)) * q +
            pl)
      for (let k = 0; k < 3; k++) o[k] = b[k] + fr[k] * x * Math.cos(t) + la[k] * x * Math.sin(t) + arr[k] * y
      o[3] = t / 3.1416
      o[4] = q
    },
    { t: 3, c, luz: 0.8, brillo: 0.16, s: azar(s, 24) }
  )
}
function florCalabaza(M: Malla, b: V, d: V, g: number, s: number, a: Aire) {
  if (g <= 0) return
  const e = ejes(d, 1, 1)
  const R = 0.3
  const ab = paso(0.3, 1, g)
  const c = seca(col(C.flor), a, s, 0.5)
  M.tela(
    9,
    40,
    (i, j, o) => {
      const v = i / 8
      const t = (j / 40) * 6.2832
      const pet = Math.abs(Math.cos(t * 2.5))
      const tubo = 0.07 + 0.05 * v
      const r = mez(tubo, tubo + R * 0.95 * v ** 1.8, ab) * (1 - 0.0 * pet) + 0.02 * Math.sin(t * 10) * v * ab
      const y = R * (v * (0.9 + 0.28 * pet * v) * mez(0.75, 1.0, g) - 0.5 * ab * v ** 4 * pet) * mez(0.4, 1, g)
      for (let k = 0; k < 3; k++) o[k] = b[k] + e[0][k] * Math.cos(t) * r + e[2][k] * Math.sin(t) * r + d[k] * y
      o[3] = t / 6.2832
      o[4] = v
    },
    { t: 7, c, luz: 0.95, brillo: 0.15, s: 0.8, c2: seca(col('#ffd75a'), a, s, 0.5) },
    true,
    (i) => paso(0.4, 1, i / 8) * 0.55
  )
  M.bulto(mas(b, d, R * 0.34), ejes(d, 0.035 * g, 0.12 * g), { t: 0, c: col('#ffcf45'), luz: 0.3 }, 7, 8)
  for (let k = 0; k < 5; k++) {
    const t = (k / 5) * 6.283 + 0.6
    const q = mas(b, uni(mas(por(e[0], Math.cos(t)), e[2], Math.sin(t))), 0.07)
    M.tubo([mas(b, d, -0.02), mas(q, d, 0.05), mas(mas(q, d, 0.15), men(q, b), 0.5)], (x) => 0.012 * (1 - x * 0.8), 4, {
      t: 0,
      c: seca(col('#8fb552'), a, s)
    })
  }
}
/** Los nudos de las guías: dónde va cada hoja, flor y zarcillo. */
type Nudo = { rama: number; d: number; lado: number; R: number; tallo: number; s: number }
const RAMAS: { dir: number; curva: V[] }[] = [
  {
    dir: 1,
    curva: [
      [0, 0, 0],
      [0.5, 0, 0.1],
      [1.1, 0, 0.02],
      [1.8, 0, -0.16],
      [2.6, 0, 0.0],
      [3.4, 0, -0.2],
      [4.3, 0, 0.02],
      [5.2, 0, -0.3]
    ]
  },
  {
    dir: -1,
    curva: [
      [0, 0, 0],
      [-0.5, 0, 0.14],
      [-1.2, 0, 0.1],
      [-2.0, 0, -0.1],
      [-2.7, 0, 0.06],
      [-3.4, 0, -0.1],
      [-4.2, 0, 0.06],
      [-5, 0, -0.2],
      [-6, 0, 0]
    ]
  },
  {
    dir: -1,
    curva: [
      [0, 0, 0],
      [-0.3, 0, -0.5],
      [-0.9, 0, -1.0],
      [-1.7, 0, -1.3],
      [-2.6, 0, -1.25],
      [-3.5, 0, -1.6],
      [-4.5, 0, -1.4]
    ]
  },
  {
    dir: 1,
    curva: [
      [0, 0, 0],
      [0.5, 0, -0.5],
      [1.2, 0, -1.0],
      [2.1, 0, -1.2],
      [3.1, 0, -1.5],
      [4.2, 0, -1.3]
    ]
  }
]
const enRama = (c: Calabaza, r: number, d: number): V => {
  const q = RAMAS[r].curva
  const k = lim(d / 0.72, 0, q.length - 1.001)
  const i = Math.floor(k)
  const f = k - i
  const P = (n: number) => q[lim(n, 0, q.length - 1)]
  const [A, B, D, E] = [P(i - 1), P(i), P(i + 1), P(i + 2)]
  const h = (n: number) =>
    0.5 *
    (2 * B[n] +
      (D[n] - A[n]) * f +
      (2 * A[n] - 5 * B[n] + 4 * D[n] - E[n]) * f * f +
      (3 * B[n] - A[n] - 3 * D[n] + E[n]) * f ** 3)
  const x = c.x + h(0)
  const z = c.z + h(2)
  return [x, alto(x, z) + 0.05 + 0.05 * Math.abs(Math.sin(d * 4 + r)) * lim(d * 3), z]
}
const NUDOSC: Nudo[] = []
RAMAS.forEach((r, i) => {
  const L = (r.curva.length - 1) * 0.72
  let k = 0
  for (let d = 0.3; d < L - 0.1; d += 0.33 + 0.13 * azar(i * 10 + k, 25)) {
    const s = i * 20 + k
    NUDOSC.push({ rama: i, d, lado: k % 2 ? 1 : -1, R: 0.52 + 0.3 * azar(s, 26), tallo: 0.5 + 0.42 * azar(s, 27), s })
    k++
  }
})
export function calabaza(M: Malla, c: Calabaza, a: Aire) {
  if (c.brota <= 0) return
  const y0 = alto(c.x, c.z)
  const b = c.brota
  {
    const H = 0.26 * paso(0, 0.8, b)
    const p: V = [c.x, y0 + H, c.z]
    M.tubo([[c.x, y0 - 0.05, c.z], [c.x + 0.015, y0 + H * 0.5, c.z], p], (s) => 0.034 * (1 - 0.2 * s), 8, {
      t: 4,
      c: seca(col('#b5cf7e'), a, 1),
      luz: 0.3
    })
    const mu = 1 - paso(1.2, 2.2, c.corre)
    if (mu > 0)
      for (const q of [-1, 1]) {
        const ab = paso(0.35, 1, b)
        const d: V = uni([q * Math.sin(ab * 1.25), Math.cos(ab * 1.25), 0.12])
        const arr = uni(cruz(uni(cruz(d, [0, 0, 1])), d))
        const L = 0.25 * mu * mez(0.4, 1, b)
        M.tela(
          8,
          7,
          (i, j, o) => {
            const v = i / 7
            const u = (j / 6) * 2 - 1
            const w = L * 0.34 * Math.sin(Math.PI * lim(v ** 0.75 * 0.95)) ** 0.6
            for (let k = 0; k < 3; k++)
              o[k] = p[k] + d[k] * v * L + (k === 2 ? u * w : 0) + arr[k] * u * u * w * 0.2 * q
            o[3] = u
            o[4] = v
          },
          { t: 2, c: col('#7cb653'), luz: 0.7, brillo: 0.3 }
        )
      }
  }
  const L = c.corre
  if (L <= 0) return
  RAMAS.forEach((_, r) => {
    const l = Math.min(L * (r < 2 ? 1 : 0.85), (RAMAS[r].curva.length - 1) * 0.72)
    const n = Math.max(6, Math.round(l * 12))
    const pts: V[] = []
    for (let i = 0; i <= n; i++) {
      const d = (l * i) / n
      const p = enRama(c, r, d)
      const q = lim((d - l + 0.3) / 0.3)
      pts.push([p[0], p[1] + 0.2 * q * q + Math.sin(a.t * 2 + r) * 0.02 * q, p[2]])
    }
    M.tubo(pts, (s) => mez(0.042, 0.016, paso(0.4, 1, s)), 8, { t: 4, c: seca(col('#8dbb57'), a, r), luz: 0.2, s: 5 })
  })
  for (const k of NUDOSC) {
    const l = L * (k.rama < 2 ? 1 : 0.85)
    const g = paso(0, 1, (l - k.d + 0.1) * 0.85)
    if (l < k.d) continue
    const p = enRama(c, k.rama, k.d)
    const q = enRama(c, k.rama, k.d + 0.05)
    const t = uni(men(q, p))
    const la: V = [-t[2] * k.lado, 0, t[0] * k.lado]
    const w = viento(p[0], 0.5, a, k.s)
    const Ht = k.tallo * mez(0.2, 1, lim(g))
    const z2 = k.rama < 2 && la[2] > 0 ? 0.16 : 0.24
    const e: V = [p[0] + la[0] * z2 * g + w * 0.08 + t[0] * 0.08, p[1] + Ht, p[2] + la[2] * z2 * g]
    const me: V = [mez(p[0], e[0], 0.35), mez(p[1], e[1], 0.62), mez(p[2], e[2], 0.35)]
    M.tubo([p, entre(p, me, 0.5), me, entre(me, e, 0.6), e], (s) => 0.027 * (1 - 0.35 * s), 7, {
      t: 4,
      c: seca(col('#9cc566'), a, k.s),
      luz: 0.35,
      s: 7
    })
    const nor: V = uni([
      la[0] * 0.35 + w * 0.22 + (azar(k.s, 28) - 0.5) * 0.5,
      1,
      0.78 + la[2] * 0.25 + (azar(k.s, 29) - 0.5) * 0.3
    ])
    const fr = uni(cruz(cruz(nor, uni([la[0] + t[0] * 0.4, 0, la[2] + 0.5] as V)), nor))
    hojaCalabaza(M, e, nor, fr, k.R, lim(g, 0, 1.06), k.s, a, 0)
    if (k.s % 3 === 1 && g > 0.5) {
      const pts: V[] = []
      const g2 = lim(g * 2 - 1)
      for (let i = 0; i < 34; i++) {
        const u = (i / 33) * g2
        const r = 0.05 * (1 - u * 0.4) * paso(0.25, 0.5, u)
        const an = u * 30
        pts.push([
          p[0] + t[0] * u * 0.4 - la[0] * 0.1 * u + Math.cos(an) * r,
          p[1] + 0.08 + u * 0.34 + Math.sin(an) * r,
          p[2] + 0.05 + u * 0.16
        ])
      }
      M.tubo(pts, (s) => 0.0085 * (1 - s * 0.5), 4, { t: 0, c: seca(col('#b4d77a'), a, k.s), luz: 0.4 })
    }
    if (k.s % 4 === 2 && k.rama < 2 && c.flor > 0) {
      const gf = brinca(0, 1, c.flor * 1.7 - 0.25 * azar(k.s, 30))
      const d = uni([0.25 * k.lado + w * 0.1, 0.72, 0.75] as V)
      const o: V = [p[0] + 0.12 * k.lado, p[1] + 0.52 + 0.14 * azar(k.s, 31), p[2] + 0.26]
      M.tubo([p, [mez(p[0], o[0], 0.5), p[1] + 0.32, p[2] + 0.1], o], () => 0.018, 6, {
        t: 4,
        c: seca(col('#9cc566'), a, k.s),
        luz: 0.3
      })
      florCalabaza(M, o, d, lim(gf, 0, 1.05), k.s, a)
    }
  }
  if (c.fruto > 0) {
    const p = enRama(c, 0, 1.35)
    const r = 0.36 * mez(0.15, 1, c.fruto)
    const o: V = [p[0] + 0.05, p[1] + r * 0.62 - 0.05, p[2] + 0.3]
    M.bulto(
      o,
      [
        [r, 0, 0],
        [0, r * 0.74, 0],
        [0, 0, r]
      ],
      {
        t: 6,
        c: entre(col('#4f8a3c'), col('#ef8a24'), paso(0.3, 1, c.fruto)),
        c2: entre(col('#cfd98a'), col('#ffb648'), paso(0.3, 1, c.fruto)),
        brillo: 0.5
      },
      16,
      60,
      (_, t) => 1 - 0.085 * Math.abs(Math.cos(t * 5)) ** 6,
      (_, j) => 0.6 * Math.abs(Math.sin((j / 60) * 31.4)) ** 4
    )
    M.tubo(
      [
        [o[0], o[1] + r * 0.66, o[2]],
        [o[0] - 0.02, o[1] + r * 0.9, o[2] - 0.03],
        [o[0] - 0.1, o[1] + r * 1.02, o[2] - 0.12]
      ],
      (s) => 0.05 * (1 - 0.35 * s),
      6,
      { t: 4, c: seca(col('#7a9a4a'), a, 2) }
    )
  }
}

// ── Raíces ──
type Raiz = { p: V[]; r: number; nace: number; hijas: Raiz[]; L: number }
const P0 = 0.045
/** Lo que una raíz busca: una olla de barro con agua. Va hacia ella y la rodea. */
export type Meta = { x: number; y: number; r: number }
const hacia = (a: number, q: V, m: Meta, i: number) => {
  const dx = m.x - q[0]
  const dy = m.y - q[1]
  const d = Math.hypot(dx, dy)
  const va = Math.atan2(dx, -dy)
  const lado = Math.sign(dx) || 1
  const meta = d > m.r * 1.12 ? va : va - lado * 1.5
  let e = meta - a
  while (e > Math.PI) e -= 6.28319
  while (e < -Math.PI) e += 6.28319
  return a + e * (d > m.r * 1.12 ? 0.05 + 0.1 * lim(i / 30) : 0.5)
}
/** Una raíz que busca: baja, se ladea, esquiva y vuelve. Va pegada al corte del suelo, a la vista. */
export function raiz(
  o: V,
  an: number,
  L: number,
  r: number,
  cae: number,
  s: number,
  prof: number,
  nace: number,
  va?: Meta,
  esquiva = va
): Raiz {
  const p: V[] = [o]
  let a = an
  const n = Math.round(L / P0)
  for (let i = 1; i <= n; i++) {
    a += (azar(i, s) - 0.5) * 0.34 + Math.sin(i * 0.21 + s * 7) * 0.055 - a * cae
    const q = p[i - 1]
    if (va) a = hacia(a, q, va, i)
    const z = 0.045 + 0.035 * Math.sin(i * 0.17 + s * 3) + r * 0.6
    const s1: V = [q[0] + Math.sin(a) * P0, Math.min(alto(q[0], 0) - 0.05, q[1] - Math.cos(a) * P0), mez(q[2], z, 0.16)]
    if (esquiva) {
      const d = Math.hypot(s1[0] - esquiva.x, s1[1] - esquiva.y)
      const k = (esquiva.r * 1.05 + r) / Math.max(0.01, d)
      if (k > 1) {
        s1[0] = esquiva.x + (s1[0] - esquiva.x) * k
        s1[1] = esquiva.y + (s1[1] - esquiva.y) * k
      }
    }
    p.push(s1)
  }
  const hijas: Raiz[] = []
  if (prof > 0)
    for (
      let i = 5;
      i < n - 3;
      i += prof > 1 ? 5 + Math.floor(azar(i, s + 1) * 5) : 6 + Math.floor(azar(i, s + 1) * 7)
    ) {
      const la = azar(i, s + 2) > 0.5 ? 1 : -1
      const d = Math.atan2(p[i][0] - p[i - 1][0], -(p[i][1] - p[i - 1][1]))
      hijas.push(
        raiz(
          p[i],
          d + la * (0.8 + 0.6 * azar(i, s + 3)),
          L * (prof > 1 ? 0.3 : 0.2) * (0.35 + azar(i, s + 4)),
          r * 0.4,
          cae * 0.6,
          s * 3.1 + i,
          prof - 1,
          i * P0,
          undefined,
          esquiva
        )
      )
    }
  return { p, r, nace, hijas, L }
}
export function pintaRaiz(M: Malla, R: Raiz, l: number, c: V, c2: V, vivo: number) {
  if (l <= 0.03) return
  const e = Math.min(l, R.L)
  const k = e / P0
  const n = Math.min(R.p.length - 1, Math.floor(k))
  const pts = R.p.slice(0, n + 1)
  if (n < R.p.length - 1) pts.push(entre(R.p[n], R.p[n + 1], k - n))
  if (pts.length < 2) return
  const N = pts.length
  const gr = Math.min(1, 0.35 + l * 0.5)
  M.tubo(
    pts,
    (s) => R.r * gr * vivo * (1 - 0.72 * s) * (s > 0.985 ? 0.5 : 1) + 0.0012,
    R.r > 0.012 ? 8 : 4,
    { t: 5, c, c2, luz: 0.2, brillo: 0.12, s: R.r },
    (i) => paso(N - 9, N - 1, i) * 0.9
  )
  for (const h of R.hijas) pintaRaiz(M, h, (l - h.nace) * 0.75, c, c2, vivo)
}
/** Las raíces de cada planta, en el lugar donde está: se calculan una vez. */
const HECHAS = new Map<string, Raiz[]>()
export const unaVez = (k: string, haz: () => Raiz[]) => {
  let r = HECHAS.get(k)
  if (!r) {
    r = haz()
    HECHAS.set(k, r)
  }
  return r
}
const deMaiz = (x: number) =>
  unaVez(`maiz ${x}`, () =>
    Array.from({ length: 14 }, (_, i) => {
      const q = i / 13
      return raiz(
        [x + (q - 0.5) * 0.17, alto(x, 0) - 0.14, -0.02],
        (q - 0.66) * 2.5 + (azar(i, 61) - 0.5) * 0.3,
        1.7 + 1.7 * azar(i, 62) + (i === 8 ? 0.8 : 0),
        0.019 + 0.008 * azar(i, 63),
        0.018,
        i + 3,
        1,
        0
      )
    })
  )
export const raicesMaiz = (M: Malla, x: number, l: number, seco: number) => {
  const gc = paso(1.0, 2.4, l) * (1 - paso(0.3, 0.8, seco))
  if (gc > 0) {
    const y = alto(x, 0)
    M.tubo(
      [0.02, -0.03, -0.07, -0.11, -0.15].map((d): V => [x, y + d, 0.0]),
      (s) => 0.095 * gc * (1 - 0.55 * s * s) * (1 - 0.4 * seco),
      12,
      { t: 5, c: entre(col('#b99a55'), col('#6a4526'), seco), c2: col('#8fa548'), luz: 0.2, brillo: 0.12, s: 1 },
      (i) => 0.6 * (1 - i / 4)
    )
  }
  deMaiz(x).forEach((R, i) =>
    pintaRaiz(
      M,
      R,
      l * (i % 3 === 2 ? 1 : 0.9) - (i === 8 ? 0 : 0.35 + 0.1 * (i % 4)),
      entre(col(C.raiz), col('#8a6038'), seco),
      entre(col('#fff6dc'), col('#8a6038'), seco),
      1 - 0.5 * seco
    )
  )
}
type Nodulo = { p: V; r: number; o: number }
const deFrijol = (x: number) =>
  unaVez(`frijol ${x}`, () => [
    raiz([x, 0.04, 0], 0.06, 3.3, 0.024, 0.05, 41, 2, 0),
    ...[0, 1, 2, 3, 4].map((i) =>
      raiz([x + (i - 2) * 0.025, 0.0, 0], (i - 2) * 0.55 + 0.12, 1.5 + 0.8 * azar(i, 64), 0.0125, 0.03, 50 + i, 1, 0)
    )
  ])
const CON = new Map<number, { todos: Nodulo[]; elegido: Nodulo }>()
/** Dónde va cada nódulo de un frijol sembrado en `x`, sobre sus raíces, y el que se abre para ver adentro: a su derecha. */
export function nodulos(x: number) {
  let n = CON.get(x)
  if (n) return n
  const todos: Nodulo[] = []
  let k = 0
  const mete = (R: Raiz, cada: number) => {
    for (let i = 6; i < Math.min(R.p.length - 4, 40); i += cada + Math.floor(azar(k, 65) * cada)) {
      const p = R.p[i]
      const d = (azar(k, 66) > 0.5 ? 1 : -1) * 0.75
      const r = 0.026 + 0.026 * azar(k, 67)
      if (p[1] < -0.16) todos.push({ p: [p[0] + d * (R.r + r * 0.55), p[1], p[2] + 0.02], r, o: azar(k, 68) })
      k++
    }
  }
  deFrijol(x).forEach((R) => {
    mete(R, 4)
    R.hijas.forEach((h) => mete(h, 7))
  })
  const lejos = (q: Nodulo) => Math.hypot(q.p[0] - x - 0.12, q.p[1] + 0.72)
  n = { todos, elegido: todos.reduce((a, b) => (lejos(b) < lejos(a) ? b : a)) }
  CON.set(x, n)
  return n
}
/** Un nódulo partido: la cáscara rosa, lo rojo de adentro y las bacterias que se mueven. */
export function noduloAbierto(M: Malla, x: number, g: number, ab: number, seco: number, t: number) {
  if (g <= 0) return
  const r = mez(0.05, 0.115, ab) * g * (1 - 0.5 * seco)
  const o = mas(nodulos(x).elegido.p, [0, 0, 0.05 * ab])
  const th = mez(0.02, 1.25, ab)
  const n = 26
  M.tela(
    n,
    40,
    (i, j, s) => {
      const q = i / (n - 1)
      const fuera = q < 0.55
      const k = fuera ? q / 0.55 : (q - 0.55) / 0.45
      const an = fuera ? mez(3.13, th, k) : mez(th, 3.13, k)
      const R =
        (fuera ? r : r * mez(0.97, 0.84, paso(0, 0.16, k))) *
        (1 + 0.035 * Math.sin((j / 40) * 6.283 * 3 + an * 4) + 0.02 * Math.sin((j / 40) * 6.283 * 7))
      const b = (j / 40) * 6.28319
      s[0] = o[0] + Math.sin(an) * Math.cos(b) * R
      s[1] = o[1] + Math.sin(an) * Math.sin(b) * R
      s[2] = o[2] + Math.cos(an) * R * (fuera ? 1 : 0.55)
      s[3] = j / 40
      s[4] = q
    },
    { t: 10, c: entre(col('#e0696a'), col('#4b2a16'), seco), c2: col('#8c1626'), luz: 0.12 * (1 - seco), brillo: 0.22 },
    true,
    (i) => paso(0.58, 0.7, i / (n - 1))
  )
  if (ab > 0.05)
    for (let k = 0; k < 26; k++) {
      const fi = k * 2.39996
      const ro = r * 0.72 * Math.sqrt((k + 0.5) / 26)
      const w = t * (0.8 + azar(k, 171)) + k
      const p: V = [
        o[0] + Math.cos(fi + 0.16 * Math.sin(w)) * ro,
        o[1] + Math.sin(fi + 0.16 * Math.cos(w * 0.8)) * ro,
        o[2] + r * (0.05 + 0.22 * azar(k, 172)) * ab
      ]
      const d = fi * 1.7 + 0.6 * Math.sin(w * 1.3)
      const a = r * 0.135
      const pts: V[] = []
      for (let i = 0; i < 8; i++) {
        const q = i / 7 - 0.5
        const on = Math.sin(q * 5 - t * 6 + k) * a * 0.14
        pts.push([
          p[0] + Math.cos(d) * a * 2 * q - Math.sin(d) * on,
          p[1] + Math.sin(d) * a * 2 * q + Math.cos(d) * on,
          p[2]
        ])
      }
      M.tubo(pts, (s) => r * 0.06 * ab * Math.sin(Math.PI * mez(0.07, 0.93, s)) ** 0.4, 8, {
        t: 10,
        c: entre(col('#d6ec7a'), col('#8fdcb0'), azar(k, 173)),
        luz: 0.45,
        brillo: 0.6
      })
    }
}
export function raicesFrijol(M: Malla, x: number, l: number, nod: number, pulso: number, seco: number, t: number) {
  deFrijol(x).forEach((R, i) =>
    pintaRaiz(
      M,
      R,
      l - i * 0.12,
      entre(col(C.raizF), col('#3d2413'), seco),
      entre(col('#fff3d2'), col('#3d2413'), seco),
      1 - 0.45 * seco
    )
  )
  const N = nodulos(x)
  for (const q of N.todos) {
    if (q === N.elegido) continue
    const g = brinca(0, 0.26, nod - q.o * 0.74) * (1 - 0.65 * seco)
    if (g <= 0) continue
    const r = q.r * g * (1 + 0.07 * pulso * Math.sin(t * 7 + q.o * 20))
    M.bulto(
      q.p,
      [
        [r, 0, 0],
        [0, r * 0.94, 0],
        [0, 0, r]
      ],
      {
        t: 10,
        c: entre(col(C.nodulo), col('#4b2a16'), seco),
        c2: col(C.noduloC),
        luz: pulso * (1 - seco),
        brillo: 0.5,
        s: q.o
      },
      8,
      11,
      (v, a) => 1 + 0.13 * Math.sin(a * 3 + q.o * 9) * Math.sin(v * 8 + q.o * 5) + 0.06 * Math.sin(a * 7)
    )
  }
}
const deCalabaza = (x: number) =>
  unaVez(`calabaza ${x}`, () =>
    [0, 1, 2, 3, 4, 5].map((i) =>
      raiz([x + (i - 2.5) * 0.03, 0, 0], (i - 2.5) * 0.52, 1.1 + azar(i, 69), 0.02, -0.004, 70 + i, 1, 0)
    )
  )
export const raicesCalabaza = (M: Malla, x: number, l: number, seco: number) =>
  deCalabaza(x).forEach((R, i) =>
    pintaRaiz(M, R, l - i * 0.06, entre(col('#f0d8a8'), col('#8a6038'), seco), col('#fff3d2'), 1 - 0.45 * seco)
  )

// ── Semillas ──
/** 0 maíz, 1 frijol, 2 calabaza. `d`: hacia dónde apunta. */
export function semilla(M: Malla, cual: number, p: V, d: V, r: number, guiaN: V = [0, 0, 1]) {
  if (cual === 0)
    M.bulto(
      p,
      ejes(d, r * 0.82, r * 1.08, r * 0.5, guiaN),
      { t: 11, c: col('#ffb51f'), c2: col('#fff0c4'), brillo: 0.9, luz: 0.3, s: 0 },
      18,
      22,
      (v, a) =>
        (1 - 0.34 * (1 - v) ** 2) * (1 - 0.09 * Math.exp(-((v - 0.98) ** 2) / 0.004)) * (1 + 0.02 * Math.sin(a * 4)),
      (i) => 1 - paso(0.0, 0.3, i / 17)
    )
  else if (cual === 1)
    M.bulto(
      p,
      ejes(d, r * 0.62, r * 1.05, r * 0.55, guiaN),
      { t: 12, c: col('#8c1f3a'), c2: col('#f3d2c0'), brillo: 1, s: 1 },
      18,
      22,
      (v, a) => 1 - 0.3 * Math.max(0, Math.cos(a)) ** 3 * Math.sin(Math.PI * v) ** 4,
      (i, j) => (Math.cos((j / 22) * 6.283) > 0.93 && Math.abs(i / 17 - 0.5) < 0.12 ? 1 : 0)
    )
  else
    M.bulto(
      p,
      ejes(d, r * 0.74, r * 1.4, r * 0.24, guiaN),
      { t: 13, c: col('#f0d9a4'), c2: col('#a8702f'), brillo: 0.5, luz: 0.3, s: 2 },
      18,
      26,
      (v) => 1 - 0.66 * v ** 3.4,
      (_, j) => Math.exp(-((Math.abs(Math.sin((j / 26) * 6.283)) / 0.34) ** 2)) * 0.95
    )
}
