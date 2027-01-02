/** Lo que hay en el segundo `t`, hecho malla: las cosas del plan, sus raíces, los bichos, la tierra que salta y las motas de
 *  luz, agua y vapor. Sin three ni navegador: lo usan el pintor (`escena.ts`), el encuadre del plan y `--revisa`. */
import { abeja, hormiga, lombriz, mariquita, mosca, type Gesto } from './bichos.ts'
import { anchoOlla, cosa, COSAS, estaca, nivel, PARED, TALLO, type Cosa } from './cosas.ts'
import { cebollin, deRaiz, florAlta, hierbas, lechuga, raices, tomatera, type Planta } from './especies.ts'
import { ejes, Malla } from './malla.ts'
import { PLANTAS, type Plan, type Ser } from './plan.ts'
import {
  altura,
  calabaza,
  frijol,
  maiz,
  noduloAbierto,
  nodulos,
  raicesCalabaza,
  raicesFrijol,
  raicesMaiz,
  semilla,
  talloMaiz,
  viento,
  type Aire,
  type Frijol,
  type Maiz
} from './plantas.ts'
import { alto, azar, brinca, col, entre, lim, mas, men, mez, paso, ponLlano, sale, uni, type V } from './util.ts'

export const MOTAS = 1100
/** Quien acompaña el video, para medirlo con `solo`. */
export const MASCOTA = '@mascota'
/** Lo que cambia en los sombreadores del suelo y de la luz. */
export type Mundo = {
  hoyos: [number, number, number, number, number][]
  ollas: [number, number, number, number][]
  /** El foso abierto alrededor de una olla: centro, hasta dónde está lleno, medio ancho y si lo hay. */
  foso: [number, number, number, number]
  halos: [number, number, number, number][]
  frente: number
  hayFrente: number
  mojado: number
  brilla: number
  bx: number
  lampara: V
  fuerza: number
}
type Mota = (p: V, c: V, a: number, tx: number, ty: number, f: number) => void
const suave = (a: number, z: number, t: number) => paso(a, z, t)

export class Arma {
  M = new Malla(360000)
  T = new Malla(60000)
  W = new Malla(26000)
  mO = new Float32Array(MOTAS * 3)
  mC = new Float32Array(MOTAS * 4)
  mT = new Float32Array(MOTAS * 3)
  nm = 0
  plan: Plan
  constructor(plan: Plan) {
    this.plan = plan
  }
  private mota: Mota = (p, c, a, tx, ty, f) => {
    if (this.nm >= MOTAS || a <= 0.004) return
    const i = this.nm++
    this.mO.set(p, i * 3)
    this.mC.set([...c, a], i * 4)
    this.mT.set([tx, ty, f], i * 3)
  }
  aire(t: number): Aire {
    const D = this.plan.dura
    const n = Math.max(1, Math.round(D / 6.7))
    return {
      t: (t / D) * 6.28319 * n,
      fuerza: (1 + 0.5 * Math.sin((t / D) * 12.566)) * (this.plan.llano ? 0.12 : 1),
      seco: this.plan.tumba.en(t)
    }
  }

  /** Todo lo que se ve en `t`. `solo`: para medir, nada más esas cosas. */
  arma(t: number, solo?: string[]): Mundo {
    const P = this.plan
    ponLlano(P.llano)
    const { M } = this
    M.vacia()
    this.T.vacia()
    this.W.vacia()
    this.nm = 0
    const a = this.aire(t)
    const fin = P.tumba.en(t)
    const w: Mundo = {
      hoyos: [],
      ollas: [],
      foso: [0, 0, 0, 0],
      halos: [],
      frente: P.frente.en(t),
      hayFrente: P.hayFrente.en(t),
      mojado: P.mojado.en(t) * (1 - Math.max(fin, P.vuelve.en(t))),
      brilla: P.brilla.en(t),
      bx: 0.6,
      lampara: [0, 0, 0],
      fuerza: 0
    }
    // Lo que entró a medio video ya salió del cuadro cuando se vuelve al principio.
    const ido = (s: Ser) => P.lazo && t > P.dura - 0.5 && s.desde > 0 && !s.fijo && !s.planta
    const todos = [...P.seres.values()].filter(
      (s) => t >= s.desde && t < s.fuera && !ido(s) && (!solo || solo.includes(s.id))
    )
    const plantas = todos.filter((s) => s.planta)
    const v0 = M.nv
    if (fin < 1) for (const s of plantas) this.planta(s, t, a)
    if (!solo && !P.llano) this.hierba(t, a)
    if (fin > 0) this.acuesta(v0, fin)
    for (const s of plantas) {
      if (fin < 1) this.raiz(s, t, fin)
      this.siembra(s, t, w)
    }
    for (const s of todos) if (!s.planta) this.objeto(s, t, a, w)
    if (solo?.includes(MASCOTA)) this.mascota(t, a)
    if (solo) return w
    this.chorros(t)
    this.adentros(t, w)
    this.plagas(t, a)
    this.golpes(t)
    this.ambiente(t, a)
    this.mascota(t, a)
    return w
  }
  // ── Las plantas ──
  private frijolDe(s: Ser, t: number): Frijol {
    const g = s.g.en(t)
    const P = this.plan
    const so = P.ser(s.sobre)
    return {
      x: s.x,
      z: 0,
      s: s.s,
      brota: lim(g / 0.12),
      sube: 5.25 * lim((g - 0.1) / 0.9),
      flor: s.flor.en(t),
      vaina: s.fruto.en(t),
      poste:
        so?.c.es === 'maiz'
          ? this.maizDe(so, t)
          : { x: so?.x ?? s.x - 0.55, z: -0.03, alto: 4.5, s: 3, edad: 1, giro: 0 }
    }
  }
  private maizDe(s: Ser, t: number): Maiz {
    return { x: s.x, z: -0.03, alto: 4.5, s: s.s + 1, edad: s.g.en(t), giro: 0.35, mazorca: 1 + s.fruto.en(t) }
  }
  private planta(s: Ser, t: number, a0: Aire) {
    const M = this.M
    const g = s.g.en(t)
    if (g <= 0) return
    const mu = s.mustia.en(t)
    const a = mu > 0 ? { ...a0, seco: Math.max(a0.seco, mu * 0.55) } : a0
    const p: Planta = { x: s.x, z: s.z, s: s.s, g, flor: s.flor.en(t), fruto: s.fruto.en(t), mustia: Math.max(mu, 0) }
    switch (s.c.es) {
      case 'maiz':
        maiz(M, this.maizDe(s, t), a)
        break
      case 'frijol':
        if (!s.sobre && g > 0.1) estaca(M, [s.x - 0.55, alto(s.x - 0.55, 0), -0.03], 3.6)
        frijol(M, this.frijolDe(s, t), a)
        break
      case 'calabaza':
        calabaza(
          M,
          {
            x: s.x,
            z: -0.02,
            s: s.s,
            brota: lim(g / 0.1),
            corre: 5.2 * lim((g - 0.08) / 0.92) ** 1.15,
            flor: p.flor,
            fruto: p.fruto * (1 - a0.seco)
          },
          a
        )
        break
      case 'tomate':
      case 'chile':
        if (s.c.es === 'tomate' && g > 0.35) estaca(M, [s.x + 0.1, alto(s.x, 0), -0.08], 2.5 * paso(0.3, 0.5, g))
        tomatera(M, p, a, s.c.es === 'chile')
        break
      case 'lechuga':
        lechuga(M, p, a)
        break
      case 'zanahoria':
      case 'rabano':
        deRaiz(M, p, a, s.c.es === 'rabano')
        break
      case 'cebolla':
        cebollin(M, p, a)
        break
      case 'cilantro':
      case 'perejil':
      case 'albahaca':
        hierbas(M, p, a, s.c.es === 'albahaca')
        break
      case 'cempasuchil':
      case 'girasol':
        florAlta(M, p, a, s.c.es === 'girasol', s.c.color)
        break
    }
    if (s.semilla && g < 0.14) {
      const y = alto(s.x, 0)
      const k = paso(0, 0.06, g)
      const pts: V[] = []
      for (let i = 0; i < 12; i++) {
        const q = i / 11
        pts.push([s.x + 0.04 * Math.sin(q * 3) * (1 - q), mez(y - 0.5, mez(y - 0.48, y + 0.1, k), q), mez(0.07, 0, q)])
      }
      M.tubo(pts, (q) => 0.03 * (1 - 0.7 * q ** 3), 9, {
        t: 4,
        c: entre(col('#f3eec0'), col('#a9cc5a'), paso(0.03, 0.1, g)),
        luz: 0.4,
        brillo: 0.4
      })
    }
  }
  private raiz(s: Ser, t: number, fin: number) {
    const M = this.M
    const g = s.g.en(t)
    const k = (1 - fin * 0.5) * lim(g * 12)
    const se = Math.max(fin, s.pudre.en(t))
    if (g <= 0) return
    const meta = this.plan.ser(s.olla)
    if (s.c.es === 'maiz') raicesMaiz(M, s.x, 3.6 * g ** 0.45 * k, se)
    else if (s.c.es === 'calabaza') raicesCalabaza(M, s.x, 1.5 * g ** 0.5 * k, se)
    else if (s.c.es === 'frijol') {
      raicesFrijol(M, s.x, 3.5 * g ** 0.55 * k, s.nod.en(t), s.vivo.en(t) * (1 - s.pudre.en(t) * 0.7), se, t)
      const ab = s.abre.en(t) * (1 - s.pudre.en(t))
      noduloAbierto(M, s.x, paso(0.3, 0.8, s.nod.en(t)), ab, se, t)
    } else
      raices(
        M,
        s.x,
        2.9 *
          g ** 0.6 *
          k *
          (meta ? mez(0.24, 1, s.busca.en(t)) : 1) *
          (s.c.es === 'lechuga' || s.c.es === 'cebolla' ? 0.6 : 1),
        se,
        s.s,
        ['zanahoria', 'rabano', 'cebolla', 'cilantro', 'perejil'].includes(s.c.es),
        meta ? { x: meta.x, y: alto(meta.x, 0) + this.plan.hundido(meta) + 0.5 * meta.k, r: 0.57 * meta.k } : undefined
      )
  }
  /** La semilla, mientras no se gasta, y el hoyo que se cierra encima. */
  private siembra(s: Ser, t: number, w: Mundo) {
    if (!s.semilla) return
    const P = this.plan
    const cierre = t > P.dura - 1.25 && P.lazo
    if (s.ve.en(t) > 0.5 && !cierre) return
    const g = cierre ? 1 : 1 - s.gasta.en(t)
    if (g < 0.03) return
    const u = cierre ? t - P.dura : t
    const p = P.donde(s, t)
    const y0 = alto(p[0], 0)
    const suelta = paso(0.1, 0.5, p[1] - y0)
    const v = uni([
      Math.sin(u * (1.1 + s.s * 0.2) + s.s * 2.1 + 0.4) * 0.7,
      Math.cos(u * (0.9 + s.s * 0.13) + s.s * 1.3) * 0.6 + 0.35,
      0.25
    ] as V)
    const n = PLANTAS[s.c.es].semilla
    const tam = [0.2, 0.2, 0.19, 0.12, 0.1][n]
    semilla(
      this.M,
      Math.min(n, 2),
      p,
      uni(entre([0.25, -1, 0.1], v, suelta)),
      tam * (0.4 + 0.6 * g),
      uni(entre([0, 0, 1], [Math.sin(u * 1.3 + s.s * 2) * 0.8, 0.1, 1], suelta))
    )
    const h = P.seres.get(s.id)?.hechos.at(-1)
    if (h && p[1] < y0 + 0.02) {
      const q = t - h.z
      if (q > -0.1 && q < 1.2)
        w.hoyos.push([s.x, y0 + 0.1, s.x, Math.min(y0, p[1]), 0.15 * paso(-0.1, 0, q) * (1 - paso(0.3, 1, q))])
    }
  }
  /** Al final, la planta se seca y la tierra se la traga: de ahí salen otra vez las semillas. */
  private acuesta(v0: number, fin: number) {
    const M = this.M
    const k = 1 - fin
    for (let i = v0 * 3; i < M.nv * 3; i += 3) {
      const x = M.p[i]
      const y = M.p[i + 1]
      const z = M.p[i + 2]
      const s = alto(x, z)
      const h = Math.max(0, y - s)
      if (y < s - 0.3) continue
      const q = lim(fin * 1.9 - h * 0.1)
      M.p[i] = x + h * 0.55 * q * (1 + 0.3 * Math.sin(x * 3))
      M.p[i + 1] = s + h * k ** 1.7 * (1 - 0.5 * q) - 0.34 * paso(0.6, 1, fin)
      M.p[i + 2] = mez(z - h * 0.35 * q, Math.min(z, -0.12) - h * 0.35 * q, paso(0.1, 0.6, fin))
    }
  }

  // ── Lo que no crece ──
  estado(s: Ser, t: number): Cosa {
    return {
      p: this.plan.donde(s, t),
      k: s.k,
      giro: s.giro.en(t) + (s.fijo ? 0 : 0.02 * Math.sin(t)),
      vuelca: s.vuelca.en(t),
      rumbo: s.rumbo,
      lleno: s.lleno.en(t),
      corte: s.corte.en(t),
      tapa: s.tapa.en(t),
      abre: s.c.es === 'trapo' ? 1 - s.moja.en(t) : s.abre.en(t),
      mustia: s.mustia.en(t),
      corta: s.corta.en(t),
      moja: s.moja.en(t),
      hierve: s.hierve.en(t),
      s: s.s,
      color: s.c.color,
      liquido: s.c.liquido ?? '#9fd0e8'
    }
  }
  private objeto(s: Ser, t: number, a: Aire, w: Mundo) {
    const c = this.estado(s, t)
    cosa({ M: this.M, T: this.T, W: this.W, a, t }, s.c.es, c)
    if (s.c.es === 'olla_barro') {
      const y = alto(s.x, 0)
      if (c.p[1] < y - 0.05) w.ollas.push([c.p[0], c.p[1], c.k, lim((y - c.p[1]) * 2)])
      const fl = s.flojo.en(t)
      if (fl > 0.01 && c.p[1] < y - 0.5) this.cuello(c, fl, y, w)
      const q = this.plan.sudor.find((x) => x.id === s.id)
      if (q)
        w.halos.push([
          c.p[0],
          c.p[1] + 0.5 * c.k,
          0.55 * c.k + 0.75 * sale(q.a, q.a + 3.2, t),
          suave(q.a, q.a + 0.5, t) * (1 - this.plan.vuelve.en(t)) * (1 - 0.5 * suave(q.z + 3, q.z + 7, t))
        ])
    }
    if (s.c.es === 'refri') {
      w.lampara = [c.p[0], 2.9, 0.6]
      w.fuerza = s.abre.en(t)
      // El aire frío que se derrama al abrir.
      const t0 = s.abre.tramos[0]?.[0] ?? Infinity
      for (let i = 0; i < 60; i++) {
        const q = (azar(i, 191) + (t - t0) * 0.3) % 1
        if (t < t0) break
        const f = 0.35 + 0.65 * Math.exp(-(t - t0) * 0.7)
        this.mota(
          [
            c.p[0] + (azar(i, 192) - 0.5) * 2.7 + 0.1 * Math.sin(t + i),
            0.06 + 0.5 * azar(i, 193) - q * 0.5,
            c.p[2] - 0.9 + 1.7 * q
          ],
          [0.75, 0.9, 1],
          0.1 * f * w.fuerza * Math.sin(q * 3.14),
          0.55 + 0.5 * q,
          0.3,
          0
        )
      }
    }
    if (c.hierve > 0) {
      const H = nivel(s.c.es, c.lleno) * c.k
      const R = (COSAS[s.c.es].ancho / 2) * 0.75 * c.k
      for (let i = 0; i < 34; i++) {
        const q = (azar(i, 161) + t * (0.35 + 0.2 * azar(i, 162))) % 1
        const an = azar(i, 163) * 6.283
        this.mota(
          [
            c.p[0] + Math.cos(an) * R * azar(i, 164) * (1 + q * 0.5) + 0.16 * Math.sin(q * 6 + i),
            c.p[1] + H + 0.1 + q * 1.5,
            c.p[2] + Math.sin(an) * R * 0.6
          ],
          [0.95, 0.97, 1],
          c.hierve * 0.16 * Math.sin(q * 3.14),
          0.3 + 0.5 * q,
          0.4 + 0.6 * q,
          0
        )
      }
      for (let i = 0; i < 26; i++) {
        const q = (azar(i, 165) + t * 1.7) % 1
        const an = azar(i, 166) * 6.283
        const r = R * 1.1 * Math.sqrt(azar(i, 167))
        this.T.bulto(
          [c.p[0] + Math.cos(an) * r, c.p[1] + H, c.p[2] + Math.sin(an) * r],
          ejes([0, 1, 0], 0.05 * q * c.hierve + 0.001, 0.035 * q * c.hierve + 0.001),
          { t: 30, c: col('#f2fbff'), brillo: 1, s: 2 },
          6,
          9
        )
      }
    }
  }
  /** El foso alrededor de la olla, que se llena hasta el cuello: la pared del fondo, la tierra que sube y los terrones que caen. */
  private cuello(c: Cosa, f: number, y: number, w: Mundo) {
    const M = this.M
    const x = c.p[0]
    const nivelT = y + 0.1 - 0.72 * f * c.k
    w.foso = [x, nivelT, 0.66 * c.k, 1]
    const ruido = (a: number, b: number) => 0.035 * Math.sin(a * 13 + b * 7) + 0.022 * Math.sin(a * 31 - b * 19)
    const hw = 1.05 * c.k
    // el fondo del foso
    M.tela(
      10,
      40,
      (i, j, o) => {
        const u = (j / 39) * 2 - 1
        const v = i / 9
        o[0] = x + u * (hw + 0.75)
        o[1] = mez(nivelT - 0.5, alto(o[0], -0.6) + 0.01, v)
        o[2] = -0.61 - 0.06 * Math.sin(v * 3.1) + ruido(u, v * 2)
        o[3] = u
        o[4] = v
      },
      { t: 6, c: col('#3a2214'), c2: col('#5a3820'), brillo: 0.03 },
      false,
      (i, j) => azar(i * 41 + j, 251)
    )
    // la tierra que ya está dentro, a los dos lados de la olla y por detrás
    const R = anchoOlla((nivelT - c.p[1]) / c.k) * c.k + 0.015
    const fuera = (u: number, z: number) => Math.max(u * hw, Math.sqrt(Math.max(0, R * R - z * z)))
    for (const l of [-1, 1]) {
      M.tela(
        12,
        26,
        (i, j, o) => {
          const u = j / 25
          const v = i / 11
          o[2] = mez(0.03, -0.6, v)
          o[0] = x + l * fuera(u, o[2])
          o[1] = nivelT + 0.02 + ruido(u * 2 * l, v) + 0.05 * u * u
          o[3] = u
          o[4] = v
        },
        { t: 6, c: col('#4d2f1b'), c2: col('#6e472a'), brillo: 0.03 },
        false,
        (i, j) => azar(i * 53 + j, 252)
      )
      for (let i = 0; i < 60; i++) {
        const r = 0.014 + 0.026 * azar(i + l, 254) ** 2
        const z = 0.04 - 0.5 * azar(i + l, 255)
        M.bulto(
          [x + l * (fuera(azar(i + l, 253), z) + r), nivelT + 0.03, z],
          ejes(uni([Math.sin(i * 3), 1, Math.cos(i * 5)]), r, r * 0.8),
          { t: 6, c: entre(col('#3f2616'), col('#6e472a'), azar(i, 256)), brillo: 0.03 },
          5,
          7
        )
      }
    }
    if (f > 0.99) return
    for (let i = 0; i < 170; i++) {
      // cada terrón salta de la orilla y se queda donde va la tierra
      const q = lim(((1 - f) * 1.25 - azar(i, 231)) * 4)
      if (q <= 0 || q >= 1) continue
      const l = i % 2 ? 1 : -1
      const px = mez(1.15, 0.28 + 0.6 * azar(i, 232), q ** 0.8)
      const py = mez(y + 0.1, nivelT, q * q) + 0.5 * (0.5 + azar(i, 233)) * q * (1 - q) * 2
      const r = (0.012 + 0.026 * azar(i, 235) ** 2) * paso(0, 0.12, q)
      M.bulto(
        [x + l * Math.max(px * c.k, anchoOlla((py - c.p[1]) / c.k) * c.k + r), py, 0.06 - 0.3 * azar(i, 236)],
        ejes(uni([Math.sin(q * 9 + i), 1, Math.cos(q * 7 + i)]), r, r * 1.3),
        { t: 6, c: entre(col('#3a2214'), col('#65401f'), azar(i, 237)), brillo: 0.03 },
        6,
        8
      )
    }
  }
  /** El agua que va de la olla a cada planta por sus raíces. */
  private beben(t: number) {
    const P = this.plan
    for (const s of P.seres.values()) {
      const o = P.ser(s.olla)
      const b = s.busca.en(t) * (1 - P.vuelve.en(t))
      if (!o || !s.planta || b < 0.6) continue
      const c = P.donde(o, t)
      const y = alto(s.x, 0)
      const l = Math.sign(s.x - c[0]) || 1
      for (let i = 0; i < 16; i++) {
        const q = (azar(i, 241 + s.s) + t * (0.3 + 0.12 * azar(i, 242))) % 1
        const de: V = [c[0] + l * 0.58 * o.k, c[1] + (0.25 + 0.5 * azar(i, 243)) * o.k, 0.1]
        const a: V = [s.x - l * 0.03, y + 0.05, 0.1]
        const m: V = [mez(de[0], a[0], 0.55), Math.min(de[1], a[1]) - 0.06 - 0.12 * azar(i, 244), 0.11]
        const p = entre(entre(de, m, q), entre(m, a, q), q)
        const r = 0.021 * paso(0.6, 0.9, b) * Math.sin(Math.PI * q) ** 0.5
        this.mota(p, [0.25, 0.75, 1.25], 0.95, r, r * 1.25, 3)
      }
    }
  }
  private chorros(t: number) {
    for (const c of this.plan.chorros) {
      if (t < c.a || t > c.z + 0.3) continue
      const s = this.plan.ser(c.en) as Ser
      const o = c.de(Math.min(t, c.z))
      const p = this.plan.donde(s, t)
      const es = s.c.es
      const y = s.planta ? alto(o[0] + 0.3, 0) : p[1] + (es in COSAS ? nivel(es, s.lleno.en(t)) * s.k : 0)
      const k0 = lim((t - c.a) / 0.16)
      const k1 = lim((t - c.z) / 0.2)
      if (c.lluvia) {
        for (let i = 0; i < 120; i++) {
          const q = (azar(i, 31) + t * 2.3) % 1
          const s0 = t - q * 0.5
          if (s0 < c.a || s0 > c.z) continue
          const an = azar(i, 32) * 6.283
          const r = 0.13 * Math.sqrt(azar(i, 33))
          const X = s.planta
            ? o[0] + (0.25 + 0.3 * azar(i, 34)) * q + Math.cos(an) * r * (1 + q * 3)
            : mez(o[0] + Math.cos(an) * r, p[0] + Math.cos(an) * r * 1.6, q)
          this.mota(
            [X, mez(o[1], y, q ** 1.6), o[2] + Math.sin(an) * r * (1 + q)],
            [0.6, 0.95, 1.3],
            0.75,
            0.014,
            0.13,
            1
          )
        }
        continue
      }
      const pts: V[] = []
      for (let i = 0; i < 22; i++) {
        const q = mez(k1, k0, i / 21)
        pts.push([
          mez(o[0], p[0], Math.min(1, q * 2.2) * 0.9) + 0.01 * Math.sin(q * 20 - t * 22),
          mez(o[1], y, q * q * 0.55 + q * 0.45),
          mez(o[2], p[2], q)
        ])
      }
      if (k0 - k1 > 0.03)
        this.W.tubo(pts, (q) => (0.05 - 0.02 * q) * (1 + 0.12 * Math.sin(q * 26 - t * 30)) * s.k ** 0.5, 12, {
          t: 31,
          c: col(c.color),
          brillo: 1,
          s: 2
        })
      if (k0 >= 1 && k1 <= 0)
        for (let i = 0; i < 16; i++) {
          const q = (azar(i, 41) + t * 2.6) % 1
          const an = azar(i, 42) * 6.283
          this.mota(
            [
              p[0] + Math.cos(an) * 0.24 * q,
              y + 0.16 * Math.sin(q * 3.14) * azar(i, 43),
              p[2] + 0.1 + Math.sin(an) * 0.2 * q
            ],
            [0.8, 1.05, 1.25],
            0.8 * (1 - q),
            0.022,
            0.022,
            2
          )
        }
    }
  }
  /** Por dónde baja el aire a los nódulos: la pareja 0 es la que se nombra. */
  par(x: number, a: number, z: number, i: number, t: number): { p: V; q: number } | null {
    const N = nodulos(x)
    const D = z - a
    const t0 = i % 4 ? a - 0.5 + D * 0.95 * azar(i, 141) : a + 0.25 + D * 0.72 * (i / 20)
    const q = lim((t - t0) / (i ? 1.8 : Math.min(2.1, D * 0.75)))
    if (q <= 0 || q >= 1) return null
    const m = i % 4 ? N.todos[(i * 7) % N.todos.length].p : N.elegido.p
    const o: V = [
      i ? m[0] + (azar(i, 142) - 0.5) * 0.7 : m[0] + 0.24,
      i ? Math.min(-0.1, m[1] + 0.3 + 0.2 * azar(i, 143)) : m[1] + 0.3,
      0.25
    ]
    const e = paso(0, 1, q)
    return {
      q,
      p: [
        mez(o[0], m[0], e ** 0.8) + 0.07 * Math.sin(q * 9 + i),
        mez(o[1], m[1], e),
        mez(0.25, m[2] + (i % 4 ? 0.06 : 0.2), e)
      ]
    }
  }
  private adentros(t: number, w: Mundo) {
    for (const d of this.plan.adentros) {
      const s = this.plan.ser(d.id) as Ser
      if (t < d.a - 0.6 || t > d.z + 2) continue
      if (d.que === 'bacterias') {
        const C = this.plan.camara(t)
        const techo = C[1] + C[3] * 0.5359 * (0.5 - this.plan.banda[3]) - 0.06
        for (let i = 0; i < 22; i++) {
          const q = this.par(s.x, d.a, d.z, i, t)
          if (!q) continue
          const { p } = q
          const an = t * 2.4 + i
          const r =
            (i ? 0.046 : 0.06) *
            lim(q.q * 6) *
            (1 - paso(0.9, 1, q.q)) *
            (t < d.z ? 1 - paso(techo - 0.12, techo, p[1]) : 1)
          for (const k of [-1, 1])
            this.mota(
              [p[0] + Math.cos(an) * r * 0.42 * k, p[1] + Math.sin(an) * r * 0.42 * k, p[2] + 0.01 * k],
              [0.45, 1, 1.5],
              0.95,
              r,
              r,
              2
            )
          this.mota(p, [0.3, 0.8, 1.3], 0.26, r * 3.2, r * 3.2, 0)
        }
        const N = nodulos(s.x).todos
        for (let i = 0; i < N.length; i += 2) {
          const q = (t - d.a - 0.9 - 1.6 * azar(i, 144)) / 0.7
          if (q > 0 && q < 1)
            this.mota([N[i].p[0], N[i].p[1], 0.16], [1.6, 0.75, 0.5], 0.5 * (1 - q), 0.16 + 0.3 * q, 0.16 + 0.3 * q, 0)
        }
      } else if (d.que === 'abono') {
        w.bx = s.x
        const N = nodulos(s.x).todos
        const ab = suave(d.a, d.a + 0.9, t) * (1 - suave(d.z - 0.3, d.z + 0.9, t))
        const planta = s.c.es === 'frijol'
        if (ab > 0)
          for (let i = 0; i < 90; i++) {
            const n: V = planta
              ? N[(i * 5) % N.length].p
              : [s.x + (azar(i, 150) - 0.5) * 0.7, -0.3 - 0.9 * azar(i, 149), 0]
            const q = (azar(i, 151) + (t - d.a) * 0.42) % 1
            const an = azar(i, 152) * 6.283
            const e = 0.9 * sale(0, 1, q)
            this.mota(
              [n[0] + Math.cos(an) * e, n[1] + Math.sin(an) * e * 0.8, 0.12],
              [1.9, 1.15, 0.3],
              ab * 0.9 * Math.sin(q * 3.14),
              0.028,
              0.028,
              0
            )
          }
      } else if (d.que === 'poros') {
        const p = this.plan.donde(s, t)
        const D = d.z - d.a
        const ab = suave(d.a + D * 0.7, d.z, t) * (1 - suave(d.z + 0.5, d.z + 1.5, t))
        for (let i = 0; i < 90; i++) {
          const q = (azar(i, 171) + t * (0.22 + 0.12 * azar(i, 172))) % 1
          const l = azar(i, 173) > 0.5 ? 1 : -1
          const y = 0.12 + 0.85 * azar(i, 174)
          const R = anchoOlla(y)
          const x = mez(R - 0.09, R + 0.5 * (0.4 + 0.6 * azar(i, 175)), q)
          const r = (0.016 + 0.02 * azar(i, 176)) * Math.sin(Math.PI * lim(q * 1.05)) * ab
          this.mota(
            [p[0] + l * x * s.k, p[1] + (y - 0.1 * q * q) * s.k, 0.07],
            [0.16, 0.55, 1.05],
            0.95,
            r * 1.3,
            r * 1.3,
            3
          )
        }
      } else {
        const p = this.plan.donde(s, t)
        const ab = suave(d.a, d.a + 0.5, t) * (1 - suave(d.z, d.z + 0.5, t))
        const L = (COSAS[s.c.es]?.alto ?? 1.4) * s.k
        const abierto = d.que === 'tallos' && s.c.es.startsWith('ramo')
        if (abierto) continue
        for (let i = 0; i < 70; i++) {
          const q = (azar(i, 181) + t * (0.3 + 0.15 * azar(i, 182))) % 1
          const az = i * 2.39996
          const R = 0.13 * Math.sqrt(azar(i, 183)) * (1 + 2.2 * paso(0.45, 1, q))
          const r = (0.02 + 0.014 * azar(i, 184)) * ab * Math.sin(Math.PI * lim(q * 1.02)) ** 0.5
          this.mota(
            [p[0] + Math.cos(az) * R, p[1] + q * L * 0.92, p[2] + 0.17 + Math.abs(Math.sin(az)) * R * 0.5],
            [0.3, 0.85, 1.4],
            0.95,
            r,
            r * 1.5,
            3
          )
          this.mota(
            [p[0] + Math.cos(az) * R, p[1] + q * L * 0.92, p[2] + 0.15],
            [0.3, 0.8, 1.3],
            0.16 * ab,
            r * 5,
            r * 6,
            0
          )
        }
      }
    }
  }

  // ── Lo que amenaza ──
  /** Maleza: sale al sol y se apaga cuando le cae la sombra o la tapan. */
  private hierba(t: number, a: Aire) {
    const h = this.plan.maleza
    if (!h || t < h.a) return
    const M = this.M
    const X = [...this.plan.seres.values()].filter((s) => s.planta).map((s) => s.x)
    for (let i = 0; i < 60; i++) {
      const x = i < 6 ? h.x + [0.15, 0.75, -0.4, 1.35, -0.2, 0.85][i] : h.x - 1.65 + 4.6 * azar(i, 101)
      const z = i < 6 ? 0 : i % 3 ? -0.01 - 0.1 * azar(i, 104) : -0.1 - 1.9 * azar(i, 102) ** 1.5
      if (X.some((q) => Math.abs(x - q) < 0.15)) continue
      const g = sale(h.a + 2 * azar(i, 103), h.a + 3.4 + azar(i, 103), t)
      const mu = paso(0, 1, (t - (h.muere + Math.abs(x - h.x) * 0.3)) / 1.4)
      if (g <= 0 || mu >= 1) continue
      const c = entre(entre(col('#b9dc55'), col('#7fbf3a'), azar(i, 105)), col('#a98a4a'), mu)
      const n = 4 + Math.floor(azar(i, 106) * 4)
      for (let k = 0; k < n; k++) {
        const az = k * 2.4 + i
        const L = (i < 6 ? 1.5 : 1) * (0.2 + 0.26 * azar(i * 9 + k, 107)) * g * (1 - 0.55 * mu)
        const do_ = 0.35 + 0.7 * azar(i * 9 + k, 108) + mu * 1.3
        M.tela(
          7,
          3,
          (p, q, o) => {
            const v = p / 6
            const u = q - 1
            const th = do_ * v
            const w = 0.026 * (1 - v ** 2) * (1 - 0.5 * mu)
            const r = L * v * Math.sin(th + 0.15)
            const wv = viento(x, 0.2, a, i) * 0.05 * v * v
            o[0] = x + Math.cos(az) * r - Math.sin(az) * u * w + wv
            o[1] = alto(x, z) - 0.01 + L * v * Math.cos(th)
            o[2] = z + Math.sin(az) * r + Math.cos(az) * u * w
            o[3] = u
            o[4] = v
          },
          { t: 1, c, luz: 0.7, brillo: 0.2, s: azar(k, 2) }
        )
      }
    }
  }
  /** El agua que se va por las hojas de lo que se marchita. */
  private seSeca(t: number) {
    for (const p of this.plan.doc.pasos) {
      if (p.paso !== 'compara' || p.que !== 'mustia' || t < p.a + 0.3 || t > p.z + 0.2) continue
      const s = this.plan.ser(p.contra) as Ser
      if (s.planta) continue
      const o = this.plan.punto(s, 'caidas', t)
      const ab = suave(p.a + 0.3, p.a + 0.8, t) * (1 - suave(p.z - 0.2, p.z + 0.2, t))
      for (let i = 0; i < 64; i++) {
        // la gota asoma en la hoja, se suelta, sube y se deshace en vapor
        const q = (azar(i, 201) + (t - p.a) * (0.3 + 0.18 * azar(i, 202))) % 1
        const an = azar(i, 203) * 6.283
        const R = 0.62 * Math.sqrt(azar(i, 204)) * s.k
        const sube = paso(0.22, 1, q)
        const c: V = [
          o[0] + Math.cos(an) * R + 0.07 * Math.sin(q * 8 + i) * sube,
          o[1] + (0.02 + 0.16 * azar(i, 206) + 0.85 * sube) * s.k,
          o[2] + Math.sin(an) * R * 0.7 + 0.08
        ]
        const r = (0.017 + 0.019 * azar(i, 205)) * ab * paso(0, 0.2, q) * (1 - paso(0.55, 0.85, q))
        this.mota(c, [0.35, 0.85, 1.3], 0.95, r, r * (1.15 + 0.5 * sube), 3)
        const n = 0.15 + 0.2 * q
        this.mota(c, [0.85, 0.95, 1.05], 0.13 * ab * Math.sin(Math.PI * lim(q * 1.2 - 0.2)), n, n * 1.3, 0)
      }
    }
  }
  private plagas(t: number, a: Aire) {
    const M = this.M
    this.seSeca(t)
    this.beben(t)
    for (const q of this.plan.plagas) {
      if (t < q.a - 0.3 || t > q.z + 0.6) continue
      const s = this.plan.ser(q.id) as Ser
      const ab = suave(q.a - 0.3, q.a + 0.3, t) * (1 - suave(q.frena, q.frena + 0.8, t))
      const p = this.plan.donde(s, t)
      const y0 = alto(s.x, 0)
      const H = s.planta ? PLANTAS[s.c.es].alto * s.g.en(t) : (COSAS[s.c.es]?.alto ?? 1) * s.k
      if (q.que === 'sol') {
        for (let i = 0; i < 40; i++) {
          const k = (azar(i, 161) + t * 0.5) % 1
          const x = s.x - 1.3 + 2.6 * azar(i, 162)
          this.mota(
            [x + 0.07 * Math.sin(k * 8 + i), (this.plan.llano ? 0 : alto(x, 0)) + k * 0.9, 0.02 - 0.5 * azar(i, 163)],
            [1.05, 1, 0.92],
            ab * 0.2 * Math.sin(k * 3.14),
            0.16 + 0.12 * k,
            0.3 + 0.2 * k,
            0
          )
        }
        // el sol, bajo, entre las plantas del fondo
        if (!this.plan.llano)
          for (const [k, r] of [
            [1, 0.3],
            [0.8, 0.75],
            [0.34, 1.7]
          ])
            this.mota([s.x - 0.7, y0 + 0.75, -1.6], [1.5, 1.1, 0.5], ab * k, r, r, 0)
        // las gotas que quedaban en la tierra se encogen y suben
        if (!this.plan.llano)
          for (let i = 0; i < 54; i++) {
            const k = (azar(i, 151) + t * (0.34 + 0.2 * azar(i, 152))) % 1
            const x = s.x - 1.5 + 2.6 * azar(i, 153) + 0.05 * Math.sin(k * 9 + i)
            const r = (0.02 + 0.024 * azar(i, 154)) * ab * paso(0, 0.12, k) * (1 - paso(0.45, 1, k))
            this.mota(
              [x, alto(x, 0) + 0.03 + 0.85 * paso(0.15, 1, k), 0.1 - 0.35 * azar(i, 155)],
              [0.45, 0.9, 1.3],
              0.95,
              r,
              r * (1.1 + 0.6 * k),
              3
            )
          }
        const hu = suave(q.frena + 0.1, q.frena + 0.8, t) * (1 - suave(q.z, q.z + 0.6, t))
        if (hu > 0 && q.frena < q.z && !this.plan.llano) this.humedad(s.x, t, q.frena, hu)
      }
      if (q.que === 'maleza') {
        const hu = suave(q.frena + 0.3, q.frena + 1, t) * (1 - suave(q.z, q.z + 0.6, t))
        if (hu > 0) this.humedad(s.x + 0.85, t, q.frena + 0.4, hu)
      }
      if (q.que === 'moscas')
        for (let i = 0; i < 5; i++) {
          const se = t > q.frena ? 3.5 * (t - q.frena) ** 1.3 : 0
          const f = (u: number): V => [
            p[0] + Math.cos(u * (1.7 + 0.3 * i) + i * 2) * (0.55 + 0.12 * i) + se * (i % 2 ? 1 : -1),
            p[1] + H * 0.75 + 0.3 * Math.sin(u * 2.3 + i * 1.7) + se * 0.5,
            p[2] + 0.3 + 0.35 * Math.sin(u * (1.7 + 0.3 * i) + i * 2)
          ]
          const e = mez(3, 0, suave(q.a - 0.3, q.a + 0.5, t))
          const o = mas(f(t), [e * (i % 2 ? 1 : -1), e, 0])
          mosca(M, this.T, o, men(f(t + 0.04), f(t)), 0.15, t + i)
        }
      if (q.que === 'pulgones') {
        const pun = (k: number): V => {
          const y = H * (0.3 + 0.5 * k)
          if (s.c.es === 'maiz') {
            const c = talloMaiz(this.maizDe(s, t), y, a)
            return [c[0], c[1], c[2] + 0.1]
          }
          return [s.x + 0.02, y0 + y, 0.06]
        }
        const n = 26
        const come = t > q.frena ? lim((t - q.frena) / Math.max(0.6, q.z - 0.5 - q.frena)) : 0
        for (let i = 0; i < n; i++) {
          const k = i / n
          if (k < come || azar(i, 7) > suave(q.a - 0.3, q.a + 0.9, t) * 1.05) continue
          const c = mas(pun(k), [0.05 * Math.sin(i * 2.4), 0, 0.02 * Math.cos(i * 1.7)])
          M.bulto(
            mas(c, [0.004 * Math.sin(t * 7 + i), 0, 0]),
            ejes([0.2 * Math.sin(i), 1, 0.1], 0.026, 0.038),
            { t: 8, c: col('#a5cf4a'), brillo: 0.5, luz: 0.3 },
            7,
            8
          )
        }
        if (q.frena < q.z && t > q.frena - 0.6) {
          const k = come
          const e = paso(q.frena - 0.6, q.frena, t)
          const c = mas(pun(k * 0.98), [0.9 * (1 - e), 0.6 * (1 - e), 0.09])
          mariquita(M, c, [-0.25 * (1 - e) + 0.12 * Math.sin(t * 5), 1, 0], [0, 0, 1], 0.24, t)
        }
      }
    }
  }
  /** Las gotas que se quedan en la tierra. */
  private humedad(x0: number, t: number, a: number, hu: number) {
    for (let i = 0; i < 46; i++) {
      const x = x0 - 2.1 + 4 * azar(i, 164)
      const d = 0.1 + 0.55 * azar(i, 165)
      // dentro de la olla no hay tierra
      if ([...this.plan.seres.values()].some((s) => s.c.es === 'olla_barro' && Math.abs(x - s.x) < 0.62 * s.k)) continue
      const r = (0.022 + 0.028 * azar(i, 167)) * brinca(0, 0.5, t - a - 0.9 * azar(i, 166)) * hu
      if (r > 0)
        this.mota([x, alto(x, 0) - d + 0.012 * Math.sin(t * 2 + i), 0.11], [0.12, 0.5, 1], 0.95, r * 1.25, r * 1.45, 3)
    }
  }

  // ── Lo que acompaña ──
  private golpes(t: number) {
    const M = this.M
    const P = this.plan
    const g = [...P.golpes]
    if (P.lazo && !P.llano)
      for (const s of P.seres.values())
        if (s.semilla && P.golpes.some((q) => q.t < 0.6 && Math.abs(q.p[0] - P.donde(s, 0)[0]) < 0.05))
          g.push({ t: P.dura - 0.9, p: P.donde(s, 0), f: 0.5, en: 'tierra' })
    for (const { t: t0, p, f, en } of g) {
      const q = t - t0
      const dura = t0 > P.dura - 1 ? P.dura - 0.04 - t0 : 1.5
      if (q < 0 || q > dura) continue
      if (en === 'tierra') {
        const n = Math.round(16 + 22 * f)
        for (let i = 0; i < n; i++) {
          const s = i + t0 * 31
          const an = azar(s, 111) * 6.283
          const v = (0.45 + 0.75 * f) * (0.5 + azar(s, 112))
          const vy = (0.5 + 0.7 * f) * (1.1 + 1.5 * azar(s, 113))
          const X = p[0] + Math.cos(an) * v * q * 0.62
          const Z = Math.min(0.12, 0.03 + Math.sin(an) * v * q * 0.3 - 0.05)
          const y = Math.max(alto(X, Z), alto(p[0], 0) + 0.02 + vy * q - 3.9 * q * q)
          const r = (0.012 + 0.034 * azar(s, 114) ** 2) * (1 - paso(dura * 0.69, dura, q))
          M.bulto(
            [X, y, Z],
            ejes(uni([Math.sin(q * 9 + i), 1, Math.cos(q * 7 + i)]), r, r * 1.3),
            { t: 6, c: entre(col('#4a2c1a'), col('#7a4a2a'), azar(s, 115)), brillo: 0.05 },
            5,
            6
          )
        }
        for (let i = 0; i < 14; i++)
          this.mota(
            [
              p[0] + (azar(i, 116) - 0.5) * (0.6 + f) * sale(0, 0.8, q),
              alto(p[0], 0) + 0.06 + 0.3 * azar(i, 117) * sale(0, 1, q),
              0.05
            ],
            col('#a97a50'),
            0.22 * f * (1 - q / dura),
            0.5,
            0.35,
            0
          )
      } else if (en === 'agua') {
        for (let i = 0; i < 58 * f; i++) {
          const s = i + t0 * 17
          const an = azar(s, 111) * 6.283
          const v = 0.4 + 0.9 * azar(s, 112)
          const vy = (1.6 + 2.2 * azar(s, 113)) * f ** 0.5
          const y = p[1] + vy * q - 3.9 * q * q
          if (y < -0.02) continue
          const r = (0.018 + 0.036 * azar(s, 114) ** 2) * (1 - q / dura)
          // unas cuantas vienen hacia la cámara
          const ven = f > 1.2 && i % 7 === 0 ? 2.4 : 1
          this.W.bulto(
            [
              p[0] + Math.cos(an) * (0.2 + v * q * 0.8),
              y,
              p[2] + Math.sin(an) * (0.2 + v * q * 0.6) * (ven > 1 ? 0.3 : 1) + (ven - 1) * v * q
            ],
            ejes([Math.cos(an) * v, vy - 7.8 * q, 0.1], r, r * 1.5),
            { t: 31, c: col('#bfe4f4'), brillo: 1 },
            7,
            9
          )
        }
        const k = q / 0.5
        if (k < 1)
          this.W.tela(
            9,
            108,
            (i, j, o) => {
              const a = (j / 108) * 6.2832
              const v = i / 8
              const h = f ** 0.8 * 0.17 * Math.sin(k * 3.14) * (1 + 0.35 * Math.sin(a * 9) + 0.2 * Math.sin(a * 5 + 1))
              const R = 0.3 + 0.16 * k + 0.15 * v * v * f
              o[0] = p[0] + Math.cos(a) * R
              o[1] = p[1] + h * v
              o[2] = p[2] + Math.sin(a) * R
              o[3] = j / 108
              o[4] = v
            },
            { t: 31, c: col('#bfe4f4'), brillo: 1 },
            true
          )
        // los chorritos que salen de la corona, con su gota en la punta
        if (q < 0.7)
          for (let i = 0; i < 17 * f; i++) {
            const a = ((i + 0.6 * azar(i, 211)) / (17 * f)) * 6.2832
            const v0 = (1.5 + 1.7 * azar(i, 212)) * f ** 0.5
            const sal = 0.35 + 0.5 * azar(i, 213)
            const pts: V[] = []
            for (let n = 0; n < 9; n++) {
              const u = Math.max(0, q - 0.011 * n - 0.03 * (q / 0.7) * n * azar(i, 214))
              const y = v0 * u - 3.9 * u * u
              pts.push([
                p[0] + Math.cos(a) * (0.3 + sal * u),
                p[1] + Math.max(-0.02, y),
                p[2] + Math.sin(a) * (0.3 + sal * u)
              ])
            }
            const r = (0.019 + 0.014 * azar(i, 215)) * (1 - q / 0.7) ** 0.6
            const agua = { t: 31, c: col('#bfe4f4'), brillo: 1 }
            this.W.tubo(pts, (x) => r * (1 - 0.75 * x), 8, agua)
            this.W.bulto(pts[0], ejes([0, 1, 0], r * 1.5, r * 1.7), agua, 8, 11)
          }
      } else if (en === 'mesa' && f > 0.2)
        for (let i = 0; i < 12; i++) {
          const an = (i / 12) * 6.283
          const e = sale(0, 0.5, q)
          this.mota(
            [p[0] + Math.cos(an) * (0.35 + 0.5 * e), p[1] + 0.05 + 0.06 * e, p[2] + 0.1 + Math.sin(an) * 0.3],
            [0.95, 0.9, 0.8],
            0.13 * f * (1 - paso(0, 0.6, q)),
            0.24,
            0.16,
            0
          )
        }
    }
  }
  private ambiente(t: number, a: Aire) {
    const P = this.plan
    const c = P.camara(t)
    const o: V = [
      c[0] + c[3] * Math.sin(c[4]) * Math.cos(c[5]),
      c[1] + c[3] * Math.sin(c[5]),
      c[2] + c[3] * Math.cos(c[4]) * Math.cos(c[5])
    ]
    for (let i = 0; i < (P.llano ? 90 : 150); i++) {
      const s = azar(i, 121)
      const x = c[0] * (P.llano ? 1 : 0) + ((azar(i, 122) * 9 + t * (0.1 + 0.16 * s) * (P.llano ? 0.25 : 1)) % 9) - 4.5
      const y = 0.1 + 6.5 * azar(i, 123) ** 1.4 * (P.llano ? 0.6 : 1) + 0.16 * Math.sin(t * (0.5 + s) + i)
      const z = -2.2 + (P.llano ? 3.2 : 4.3) * azar(i, 124)
      if (Math.hypot(o[0] - x, o[1] - y, o[2] - z) < 1.6) continue
      this.mota(
        [x, y, z],
        [1.9, 1.5, 0.85],
        (P.llano ? 0.2 : 0.42) * (0.5 + 0.5 * Math.sin(t * 2 * s + i)),
        0.022 + 0.03 * s,
        0.022 + 0.03 * s,
        0
      )
    }
    const ll = P.lluvia.en(t)
    if (ll > 0)
      for (let i = 0; i < 260; i++) {
        const q = (azar(i, 131) + t * (1.9 + azar(i, 132) * 0.5)) % 1
        const x = c[0] - 2.2 + 4.4 * azar(i, 133) + q * 0.12
        const z = -2.2 + 3.1 * azar(i, 134) ** 0.7
        const s = alto(x, Math.min(0, z))
        if (i / 260 > ll) continue
        const y = mez(s + 3.4, z > 0.02 ? -1 : s, q)
        if (z > 0.02 && y < s) continue
        this.mota([x, y, z], [0.85, 1.1, 1.3], 0.5, 0.012, 0.26, 1)
        if (z <= 0 && q < 0.28) {
          const r = q / 0.28
          for (const d of [-1, 0.2, 1])
            this.mota(
              [x + d * r * 0.07, s + 0.09 * Math.sin(r * 3.14), z],
              [0.9, 1.1, 1.25],
              0.75 * (1 - r),
              0.018,
              0.018,
              2
            )
        }
      }
    if (P.llano) return
    lombriz(this.M, [-0.95 + 0.12 * Math.sin(t * 0.37), -1.0, 0], t, 0)
    lombriz(this.M, [1.95, -0.62 + 0.05 * Math.sin(t * 0.3), 0], t + 4, 2)
    // las abejas llegan cuando hay flor
    const fl = [...P.seres.values()].filter((s) => s.planta && s.flor.tramos.length)
    fl.slice(0, 3).forEach((s, i) => {
      const t0 = s.flor.tramos[0][0] + 0.2
      const t1 = P.dura - 2.2
      if (t < t0 || t > t1 || s.flor.de) return
      const e = Math.min(1, (t - t0) / 1.3, t1 - t)
      const H = Math.min(4.4, PLANTAS[s.c.es].alto * s.g.en(t))
      const b: V = [s.x + (i ? 0.9 : -0.75), alto(s.x, 0) + H * 0.72 + 0.25, 0.7]
      const f = (q: number): V => [
        b[0] + 0.3 * Math.sin(q * 1.9 + i) + (1 - e) * (i ? 2.6 : -2.6),
        b[1] + 0.18 * Math.sin(q * 3.1 + i) + (1 - e) * 1.3,
        b[2] + 0.22 * Math.cos(q * 1.9 + i) + (1 - e) * 0.8
      ]
      const d = men(f(t + 0.05), f(t))
      abeja(this.M, this.T, f(t), uni([d[0] + 0.06 * (i % 2 ? -1 : 1), d[1] * 0.4, d[2] + 0.03]), 0.3, t)
    })
    void a
  }
  private mascota(t: number, a: Aire) {
    const g = this.gesto(t, a)
    if (g) hormiga(this.M, g, t, this.plan.llano ? this.T : undefined)
    if (g?.sudor) {
      const q = (t * 1.4) % 1
      this.mota(
        [g.p[0] - 0.03, g.p[1] + 0.27 - q * q * 0.2, g.p[2] + 0.07],
        [0.2, 0.6, 1.1],
        g.sudor * (1 - q * 0.5),
        0.03,
        0.042,
        3
      )
    }
  }
  /** Dónde está la hormiga y qué hace: camina de un paso al otro, salta con los golpes, trepa lo que crece y baja a su túnel. */
  gesto(t: number, a: Aire): Gesto | null {
    const P = this.plan
    if (P.doc.mascota === false) return null
    if (P.llano) return this.enLaMesa(t)
    const A = P.andar
    let i = A.findIndex((x) => t < x.z)
    if (i < 0) i = A.length - 1
    let m = A[i]
    if (!m) return null
    const D = P.dura
    let u = t
    if (P.lazo && t > D - 1.0) {
      m = A[0]
      u = t - D
      i = 0
    }
    const lado = (x: Andar2, k: number) => {
      const s = P.ser(x.id)
      const ancho =
        k === 0 && s
          ? s.x -
            Math.min(...this.plan.golpes.filter((g) => g.t < 0.7).map((g) => g.p[0]), s.x) +
            (s.planta ? 0.5 : 0.7)
          : s && s.g.en(x.z) < 0.15 && s.planta
            ? 0.34
            : s?.c.es === 'calabaza'
              ? -0.42
              : s?.c.es === 'olla_barro'
                ? 0.62
                : 0.46
      const b = x.x - ancho - (k === 0 && P.seres.size > 1 ? 0.0 : 0)
      return k === 0 ? Math.min(b, -0.36) : b
    }
    const giros = P.golpes.filter((g) => u >= g.t && u < g.t + 0.5 && g.f > 0.3 && g.en === 'tierra')
    const sal = giros.length ? Math.sin(((u - giros[0].t) / 0.5) * Math.PI) : 0
    const an = m.animo
    const q = u - m.a
    if (m.modo === 'no') return null
    if (m.modo === 'suelo') {
      const x1 = lado(m, i)
      const ant = A[i - 1]
      const x0 = ant?.modo === 'suelo' ? lado(ant, i - 1) : x1 - 1.6
      const e = paso(0.05, 0.95, i ? q : 1)
      const x = mez(x0, x1, e)
      const va = i > 0 && e > 0 && e < 1
      const z = mez(-0.1, 0.04, 0.5 + 0.5 * Math.sin(x1 * 9))
      const dir = va && x1 < x0 ? -1 : 1
      const calor = an === 'calor' ? paso(0.2, 0.8, q) * (1 - paso(m.z - 0.5, m.z, t)) : 0
      return {
        p: [x, alto(x, z) + 0.34 * sal * lim(giros[0]?.f ?? 0), z],
        d: uni([0.78 * dir, 0, 0.7]),
        k: 0.32,
        anda: x * 6,
        cabeza: (an === 'mira' ? 0.34 : an === 'pena' ? -0.15 : 0.12) + 0.08 * Math.sin(t * 2.1) - 0.2 * calor,
        gira: 0.1 + 0.22 * Math.sin(t * 1.6) * (va ? 0.3 : 1),
        ojos: mez(1, 0.55, calor),
        abre: sal ? 1 : an === 'asombro' ? 0.5 : 0.2,
        brazos: sal ? 0.9 : calor * 0.5 * (0.5 + 0.5 * Math.sin(t * 9)),
        sudor: calor
      }
    }
    if (m.modo === 'trepa') {
      const s = P.ser(m.id)
      const po = P.ser(s?.sobre) ?? s
      if (!s || !po || !s.planta) return null
      const mz = this.maizDe(po, t)
      if (po.c.es !== 'maiz') {
        mz.edad = 1
      }
      const f = this.frijolDe(s, t)
      const y =
        (s.c.es === 'frijol' ? Math.min(f.sube + 0.3, altura(mz) - 0.4) : altura(mz) * 0.6) * paso(0, 0.9, q) + 0.12
      const ang = 1.5708 - P.camara(t)[4] - 0.75
      const c = talloMaiz(mz, y, a)
      const n: V = [Math.cos(ang), 0, Math.sin(ang)]
      const c2 = talloMaiz(mz, y + 0.1, a)
      return {
        p: mas(c, n, 0.085),
        d: uni(men(c2, c)),
        arriba: n,
        k: 0.3,
        anda: y * 5,
        cabeza: 0.1 + 0.2 * Math.sin(t * 2),
        gira: 0.35 * Math.sin(t * 2.3),
        abre: 0.4
      }
    }
    if (m.modo === 'pared') {
      const s = P.ser(m.id) as Ser
      const c = P.donde(s, t)
      const y = PARED.y - 0.1 + 0.12 * paso(0.2, 1, q / (m.z - m.a))
      const k = 0.05 * paso(0.1, 0.45, q) * (1 - paso(m.z - 0.7, m.z - 0.3, t))
      if (k < 0.004) return null
      return {
        p: [c[0] + (anchoOlla(y) + 0.002) * s.k, c[1] + y * s.k, c[2] + 0.02],
        d: uni([-0.12, 1, 0.2]),
        arriba: uni([0.9, 0.1, 0.45]),
        k,
        anda: y * 30,
        cabeza: 0.1 + 0.15 * Math.sin(t * 2),
        gira: -0.4 - 0.25 * Math.sin(t * 1.7),
        abre: 0.7,
        brazos: 0.6 * paso(1, 1.4, q)
      }
    }
    const g = this.tunel(m, t)
    const pr = A[i - 1]?.modo === 'galeria' && A[i - 1].id === m.id
    const sg = A[i + 1]?.modo === 'galeria' && A[i + 1].id === m.id
    const e = (pr ? 1 : paso(0.1, 1, q)) * (sg ? 1 : 1 - paso(m.z - 0.5, m.z + 0.3, t))
    return {
      p: [g[0] - 0.75 * (1 - e), g[1], 0.06],
      d: uni([0.84, 0, 0.55]),
      k: 0.19,
      anda: g[0] * 7 - 5 * (1 - e),
      cabeza: 0.25 + 0.3 * Math.sin(t * 1.9),
      gira: 0.1 + 0.25 * Math.sin(t * 1.1),
      abre: an === 'toca' ? 0.8 : 0.3,
      brazos: an === 'toca' ? 0.7 * paso(0.9, 1.3, q) * (1 - paso(m.z - 0.5, m.z, t)) : 0
    }
  }
  /** Dónde va la catarina en la cocina en un paso: junto a lo que se mira, del lado que no estorba. */
  private puesto(m: Andar2): V {
    const P = this.plan
    const s = P.ser(m.id)
    const paso_ = P.doc.pasos.find((p) => p.a === m.a)
    if (!s) return [-0.5, 0, 0.6]
    const t = Math.min(m.z - 0.05, P.dura - 1.3)
    const o = P.ser(paso_?.en)
    const p = P.donde(o && !o.fijo ? o : s, t)
    const es = (o && !o.fijo ? o : s).c.es
    if (paso_?.paso === 'compara') return [p[0] - 0.72, 0, 0.62]
    if (paso_?.paso === 'corta' && s.c.es.startsWith('ramo')) return [p[0] + 1.2, 0, 0.3]
    if (es === 'refri' || Math.abs(p[0]) > 5) return [p[0] + 0.56, p[1], p[2] + 0.42]
    const r = (COSAS[es]?.ancho ?? 0.8) * 0.5 * s.k
    return [p[0] - Math.min(0.72, r * 0.62 + 0.18), 0, p[2] + Math.min(1.05, r * 0.7 + 0.36)]
  }
  private enLaMesa(t: number): Gesto | null {
    const P = this.plan
    const A = P.andar
    if (!A.length) return null
    const D = P.dura
    const vuelta = P.lazo && t > D - 0.75
    const u = vuelta ? t - D : t
    let i = vuelta ? 0 : A.findIndex((x) => t < x.z)
    if (i < 0) i = A.length - 1
    const m = A[i]
    if (m.modo === 'no') return null
    const q = u - m.a
    if (m.modo === 'tallo') {
      const s = P.ser(m.id) as Ser
      const c = P.donde(s, t)
      const y = Math.min(0.42, 0.44 * s.tapa.en(t) + 0.03)
      const k = 0.05 * paso(0.1, 0.45, q) * (1 - paso(m.z - 0.3, m.z, t))
      if (k < 0.004) return null
      return {
        p: [c[0] - (TALLO.r + 0.004) * s.k, c[1] + y * s.k, c[2] + (TALLO.z + 0.004) * s.k],
        d: uni([0.1, 1, 0.25]),
        arriba: uni([-0.9, 0, 0.5]),
        k,
        anda: y * 26,
        cabeza: 0.1 + 0.14 * Math.sin(t * 2),
        gira: 0.45 + 0.25 * Math.sin(t * 1.7),
        abre: 0.7,
        ojos: 1
      }
    }
    const p1 = this.puesto(m)
    const ant = A[i - 1]
    const p0 = ant && ant.modo !== 'no' ? this.puesto(ant) : ant ? mas(p1, [-1.4, 0.7, 0.2]) : p1
    const e = i ? paso(0.05, 0.75, q) : 1
    const lejos = Math.hypot(p1[0] - p0[0], p1[2] - p0[2])
    const vuelo = lejos > 0.9 ? Math.sin(e * Math.PI) : 0
    const c = entre(p0, p1, e)
    const g = P.golpes.find((x) => u >= x.t && u < x.t + 0.55 && x.f > 0.28 && Math.abs(x.p[0] - c[0]) < 2.5)
    const salto = g ? Math.sin(((u - g.t) / 0.55) * Math.PI) * Math.min(1, g.f) : 0
    const frio = Math.abs(c[0]) > 5 ? paso(0.6, 1.1, q + (i && Math.abs(p0[0]) > 5 ? 2 : 0)) : 0
    const tiembla = frio * 0.008 * Math.sin(t * 58)
    const an = m.animo
    const va = e > 0.02 && e < 0.98 && lejos > 0.1
    return {
      p: [c[0] + tiembla, c[1] + 0.36 * salto + vuelo * Math.min(1.1, 0.3 + lejos * 0.25), c[2]],
      d: uni([an === 'pena' ? 0.75 : 0.42 + 0.15 * Math.sin(t * 0.9), 0, 0.85]),
      k: 0.27,
      anda: c[0] * 5,
      cabeza: (an === 'mira' ? 0.3 : an === 'pena' ? 0.05 : 0.18) + 0.07 * Math.sin(t * 2.1) - 0.12 * frio,
      gira: 0.16 + 0.2 * Math.sin(t * 1.6) * (va ? 0.3 : 1),
      ojos: mez(1, 0.5, frio),
      abre: salto > 0.05 ? 1 : an === 'asombro' ? 0.6 : 0.2,
      brazos: Math.max(salto > 0.05 ? 0.9 : 0, frio * 0.55),
      vuela: Math.max(lim(vuelo * 3), 0.5 * salto)
    }
  }
  /** La galería por donde se asoma al corte, junto a lo que se mira. */
  tunel(m: { id?: string }, _t: number): V {
    const s = this.plan.ser(m.id)
    if (!s) return [0, -0.9, 0]
    if (s.c.es === 'frijol') {
      const e = nodulos(s.x).elegido.p
      return [e[0] - 0.29, e[1] - 0.17, 0]
    }
    return [s.x - (s.c.es === 'olla_barro' ? 1.05 : 0.5), alto(s.x, 0) - 0.95, 0]
  }
}
type Andar2 = { a: number; z: number; modo: string; x: number; id?: string; animo: string }

/** La caja de unas cosas en `t`: `parte` dice si importa lo de arriba, lo enterrado, la boca… Es la que usa la cámara. */
export function medidor(): (p: Plan, ids: string[], t: number, parte: string) => [V, V] | null {
  let A: Arma | null = null
  return (p, ids, t, parte) => {
    const s = p.ser(ids[0]) as Ser
    if (!s) return null
    const y0 = alto(s.x, 0)
    if (parte.startsWith('dentro')) {
      if (parte.endsWith('bacterias')) {
        const e = nodulos(s.x).elegido.p
        return [
          [e[0] - 0.24, e[1] - 0.27, 0],
          [e[0] + 0.24, e[1] + 0.25, 0.1]
        ]
      }
      const q = p.donde(s, t)
      return parte.endsWith('poros')
        ? [
            [q[0] - 0.05, q[1] + 0.2, 0],
            [q[0] + 1.0 * s.k, q[1] + 1.0 * s.k, 0.1]
          ]
        : [
            [q[0] - 0.42 * s.k, q[1] + 0.02, -0.1],
            [q[0] + 0.42 * s.k, q[1] + 1.5 * s.k, 0.2]
          ]
    }
    if (parte === 'siembra')
      return [
        [s.x - 0.55, y0 - 0.75, 0],
        [s.x + 0.55, y0 + 0.55, 0]
      ]
    if (parte === 'suelo')
      return [
        [s.x - 0.95, y0 - 0.62, -0.3],
        [s.x + 0.95, y0 + 0.62, 0.3]
      ]
    if (parte === 'abajo' && s.c.es === 'frijol') {
      const e = nodulos(s.x).elegido.p
      return [
        [e[0] - 0.85, e[1] - 0.72, 0],
        [e[0] + 0.62, e[1] + 0.52, 0.1]
      ]
    }
    if (!A || A.plan !== p) A = new Arma(p)
    A.arma(t, ids)
    const v: number[][] = [[], [], []]
    for (const m of [A.M, A.T]) {
      const n = Math.max(1, Math.floor(m.nv / 5000))
      for (let i = 0; i < m.nv; i += n) {
        const y = m.p[i * 3 + 1]
        if (
          (parte === 'abajo' && y > y0 + 0.3) ||
          ((parte === 'arriba' || parte === 'entero') && y < y0 - 0.3 && !p.llano)
        )
          continue
        for (let k = 0; k < 3; k++) v[k].push(m.p[i * 3 + k])
      }
    }
    if (v[0].length < 8)
      return [
        [s.x - 0.6, y0 - 0.3, -0.2],
        [s.x + 0.6, y0 + 0.7, 0.2]
      ]
    for (const x of v) x.sort((a, b) => a - b)
    const r = (k: number, q: number) => v[k][Math.floor((v[k].length - 1) * q)]
    const m: V = [r(0, 0.02), r(1, 0.005), r(2, 0.04)]
    const n: V = [r(0, 0.98), r(1, 0.996), r(2, 0.96)]
    if (parte === 'boca') {
      const q = p.donde(s, t)
      m[1] = Math.max(m[1], q[1] + (COSAS[s.c.es]?.alto ?? 1) * s.k - 0.75)
      n[1] = Math.max(m[1] + 1.35, Math.min(n[1], m[1] + 1.9))
    }
    if (!p.llano && parte !== 'abajo') m[1] = Math.min(m[1], y0 - 0.32)
    if (!p.llano && parte === 'entero') m[1] = y0 - 1.05
    if (p.llano && parte !== 'boca') m[1] -= 0.12
    if (s.c.es === 'desague')
      return [
        [s.x - 1.15, -2.05, -0.6],
        [s.x + 1.35, 0.1, 0.1]
      ]
    if (parte === 'abajo') {
      m[1] = Math.max(m[1], y0 - 2.2)
      n[1] = Math.max(n[1], y0 - 0.05)
      const l = s.c.es === 'olla_barro' ? 1.8 : 1.15
      m[0] = Math.max(m[0], s.x - l)
      n[0] = Math.min(n[0], s.x + l)
    }
    return [m, n]
  }
}
