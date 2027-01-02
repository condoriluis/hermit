/** El plan del video: convierte los pasos de `momentos.json` (ya con sus segundos) en lo que hay, dónde está y cómo va en cada
 *  instante: las cosas, la cámara, la luz, los golpes, los rótulos y lo que suena. Aquí no hay nada de three ni del navegador:
 *  `arma.ts` lo vuelve malla, `escena.ts` lo pinta, y `--revisa` y las pruebas miran las mismas cuentas. */
import { anchoOlla, COSAS, nivel, PARED, TALLO } from './cosas.ts'
import { nodulos } from './plantas.ts'
import { alto, azar, entre, lim, mas, mez, paso, pista, ponLlano, Va, type V } from './util.ts'

export type Camara = { zoom?: number; giro?: number; alto?: number; mira?: V; dist?: number }
export type Rotulo = { texto: string; cosa?: string; punto?: string; desde?: number }
export type Paso = {
  paso: string /** Cuándo empieza y acaba, en segundos. */
  a: number
  z: number
  cosa?: string
  cosas?: string[]
  con?: string
  en?: string
  junto?: string
  hasta?: number
  que?: string
  frena?: string
  contra?: string
  accion?: string
  crecen?: Record<string, number>
  camara?: Camara
  hora?: string
  clima?: string
  rotulos?: Rotulo[]
  sonido?: string
  guia?: string
  dias?: number
}
export type DeCosa = {
  es: string
  x?: number
  z?: number
  talla?: number
  color?: string
  giro?: number
  sobre?: string
  liquido?: string
  lleno?: number
  etapa?: number
  mustia?: number
}
export type Doc = {
  ancho: number
  alto: number
  dura: number
  lugar: { es: string; pared?: string; mesa?: string; hora?: string }
  cosas: Record<string, DeCosa>
  pasos: Paso[]
  mascota?: boolean
  /** Con la voz ya grabada, cuánto se perdona a lo que dura un paso (0.3 = 30 %). */
  holgura?: number
  lazo?: boolean /** Lo que ocupan los subtítulos, de 0 a 1: izquierda, arriba, derecha, abajo. */
  banda?: [number, number, number, number]
}

/** Lo que se siembra: su nombre, cuánto levanta de adulta y su semilla. */
export const PLANTAS: Record<string, { es: string; alto: number; semilla: number }> = {
  maiz: { es: 'maíz', alto: 5.3, semilla: 0 },
  frijol: { es: 'frijol', alto: 4.6, semilla: 1 },
  calabaza: { es: 'calabaza', alto: 1.1, semilla: 2 },
  tomate: { es: 'tomate', alto: 2.5, semilla: 3 },
  chile: { es: 'chile', alto: 1.7, semilla: 3 },
  lechuga: { es: 'lechuga', alto: 0.6, semilla: 4 },
  zanahoria: { es: 'zanahoria', alto: 1.1, semilla: 4 },
  rabano: { es: 'rábano', alto: 0.9, semilla: 3 },
  cebolla: { es: 'cebolla', alto: 1.4, semilla: 4 },
  cilantro: { es: 'cilantro', alto: 1, semilla: 3 },
  perejil: { es: 'perejil', alto: 1, semilla: 4 },
  albahaca: { es: 'albahaca', alto: 1, semilla: 4 },
  cempasuchil: { es: 'cempasúchil', alto: 1.5, semilla: 4 },
  girasol: { es: 'girasol', alto: 3, semilla: 2 }
}
/** Cada paso: qué pide, qué puede llevar, cuánto tarda en verse y dónde se puede usar. */
export const PASOS: Record<string, { pide: string[]; lleva: string[]; minimo: number; lugar?: string }> = {
  gancho: { pide: [], lleva: ['cosa', 'cosas', 'accion', 'en'], minimo: 1 },
  muestra: { pide: ['cosa'], lleva: [], minimo: 0.8 },
  entierra: { pide: ['cosa'], lleva: ['junto'], minimo: 1, lugar: 'huerto' },
  riega: { pide: ['cosa'], lleva: ['con', 'hasta'], minimo: 1.2, lugar: 'huerto' },
  crece: { pide: ['cosa', 'hasta'], lleva: ['con'], minimo: 1, lugar: 'huerto' },
  corte: { pide: ['cosa'], lleva: ['que', 'hasta'], minimo: 1, lugar: 'huerto' },
  adentro: { pide: ['cosa', 'que'], lleva: ['hasta'], minimo: 1.5 },
  compara: { pide: ['cosa', 'contra', 'que'], lleva: ['hasta', 'con'], minimo: 1.6 },
  peligro: { pide: ['que', 'cosa'], lleva: ['frena'], minimo: 1.4 },
  pone: { pide: ['cosa'], lleva: ['en', 'junto', 'con'], minimo: 0.9 },
  vierte: { pide: ['en'], lleva: ['con', 'hasta'], minimo: 1.2 },
  tapa: { pide: ['cosa'], lleva: ['con'], minimo: 0.9 },
  destapa: { pide: ['cosa'], lleva: [], minimo: 0.8 },
  corta: { pide: ['cosa'], lleva: ['con'], minimo: 1, lugar: 'cocina' },
  limpia: { pide: ['cosa', 'con'], lleva: [], minimo: 1.4, lugar: 'cocina' },
  calienta: { pide: ['cosa'], lleva: [], minimo: 1.4, lugar: 'cocina' },
  derrite: { pide: ['cosa'], lleva: ['hasta'], minimo: 1.2, lugar: 'cocina' },
  espera: { pide: ['dias'], lleva: ['cosa'], minimo: 1.2 },
  resultado: { pide: [], lleva: ['cosa', 'cosas'], minimo: 1.4 },
  cierre: { pide: [], lleva: ['cosa', 'cosas'], minimo: 1.8 }
}
export const COMUNES = [
  'paso',
  'palabra',
  'vez',
  'crecen',
  'camara',
  'hora',
  'clima',
  'rotulos',
  'sonido',
  'guia',
  'hecho',
  'nombre'
]
export const QUE: Record<string, string[]> = {
  adentro: ['bacterias', 'agua', 'poros', 'tallos'],
  compara: ['mustia', 'seca', 'crece'],
  peligro: ['maleza', 'sol', 'pulgones', 'moscas'],
  corte: ['abono', 'raices', 'humedad']
}
export const HORAS: Record<string, number[]> = {
  alba: [-0.9, 0.62, 2.9, 1, 0.84, 0.62, 0.35],
  dia: [-0.6, 0.88, 3.1, 1, 0.95, 0.83, 1],
  tarde: [0.72, 0.74, 3.1, 1, 0.84, 0.58, 1.08],
  ocaso: [1, 0.5, 3, 1, 0.7, 0.4, 1.7],
  noche: [0.2, 0.9, 0.55, 0.5, 0.65, 1, 3]
}

/** La caja de unas cosas en un segundo; `parte`, si importa solo lo de arriba, lo enterrado… */
export type Mide = (p: Plan, ids: string[], t: number, parte: string) => [V, V] | null
type Meta = { id?: string; off: V }
type Hecho = { a: number; z: number; de: V; hasta: V; pega?: string; off: V; arco: number; cae: boolean }
export class Ser {
  planta: boolean
  s: number
  semilla = false
  desde = Infinity
  fuera = Infinity
  x: number
  z: number
  k: number
  fijo = false
  hechos: Hecho[] = []
  giro: Va
  vuelca = new Va(0)
  /** Ya volcada, hacia dónde apunta. */
  rumbo = 0
  g: Va
  mustia: Va
  flor = new Va(0)
  fruto = new Va(0)
  lleno: Va
  corte = new Va(0)
  tapa = new Va(0)
  abre = new Va(0)
  /** La tierra que aún no le llega al cuello, de 1 a 0. */
  flojo = new Va(0)
  corta = new Va(0)
  moja = new Va(0)
  hierve = new Va(0)
  nod = new Va(0)
  vivo = new Va(0)
  ve = new Va(0)
  pudre = new Va(0)
  gasta = new Va(0) /** Cuánto se acercaron sus raíces a la olla. */
  busca = new Va(0)
  /** Con qué se sostiene, y la olla que buscan sus raíces. */ sobre?: string
  olla?: string
  id: string
  c: DeCosa
  constructor(id: string, c: DeCosa, i: number) {
    this.id = id
    this.c = c
    this.planta = c.es in PLANTAS
    this.s = i + 2
    this.x = c.x ?? 0
    this.z = c.z ?? 0
    this.k = c.talla ?? 1
    this.giro = new Va(c.giro ?? 0)
    this.g = new Va(c.etapa ?? 0)
    this.lleno = new Va(c.lleno ?? 0)
    this.mustia = new Va(c.mustia ?? 0)
    this.sobre = c.sobre
  }
}
export type Golpe = { t: number; p: V; f: number; en: 'tierra' | 'mesa' | 'agua' | 'hondo' }
export type Cue = [number, string, number]
export type Ancla = { id: string; paso: number; cosa: string; texto: string; a: number; z: number; punto: (t: number) => V }
type Toma = { a: number; z: number; de: number[]; hasta: number[]; medio: [number, number[]][] }
/** Otra toma dentro del mismo paso: en la parte `f` de lo que dura, la cámara llega a mirar `mira` desde `dist`. Sin
 *  `mira`, sigue en la primera. */
type Plano = { f: number; mira?: (t: number) => V; dist?: number; giro?: number; alto?: number }
/** La mascota del huerto en un paso. */
export type Andar = {
  a: number
  z: number
  modo: 'suelo' | 'trepa' | 'galeria' | 'tallo' | 'pared' | 'no'
  x: number
  id?: string
  animo: string
  p?: V
}
/** Lo que tarda una cosa en llegar al refri. */
const VIAJE = 0.85
const ABERTURA = 0.5359 // lo que abarca la cámara de alto, a una unidad de distancia (30°)
const GIROS = [-0.2, 0.2, -0.12, 0.3, -0.28, 0.1, 0.24, -0.06]

export class Plan {
  dura: number
  llano: boolean
  banda: [number, number, number, number]
  vertical: boolean
  seres = new Map<string, Ser>()
  golpes: Golpe[] = []
  cues: Cue[] = []
  rotulos: Ancla[] = []
  andar: Andar[] = []
  tomas: Toma[] = []
  fallos: string[] = []
  lluvia = new Va(0)
  frente = new Va(0)
  hayFrente = new Va(0)
  mojado = new Va(0)
  brilla = new Va(0)
  tumba = new Va(0)
  /** El regreso al primer cuadro, de 0 a 1. */
  vuelve = new Va(0)
  vapor = new Va(0)
  maleza: { a: number; muere: number; x: number } | null = null
  plagas: { que: string; a: number; frena: number; z: number; id: string }[] = []
  sudor: { id: string; a: number; z: number }[] = []
  chorros: { a: number; z: number; de: (t: number) => V; en: string; color: string; lluvia?: boolean }[] = []
  adentros: { que: string; id: string; a: number; z: number }[] = []
  dias: [number, number, number][] = []
  private cam: (t: number) => number[]
  private sol: (t: number) => number[]
  private gancho: string[] = []
  lazo: boolean
  private arriba = new Map<string, V>()
  /** Lo que va de un lugar a otro lejos, con la cámara detrás. */
  private viajes: { id: string; a: number; z: number }[] = []
  /** `mide`: la caja de unas cosas en un segundo (la da `arma.ts`, que las dibuja): con ella se encuadra. */
  doc: Doc
  private mide: Mide
  constructor(doc: Doc, mide: Mide) {
    this.doc = doc
    this.mide = mide
    this.dura = doc.dura
    this.llano = doc.lugar.es !== 'huerto'
    ponLlano(this.llano)
    this.vertical = doc.alto > doc.ancho
    this.banda = doc.banda ?? (this.vertical ? [0.06, 0.1, 0.94, 0.255] : [0.2, 0.05, 0.8, 0.27])
    this.lazo = doc.lazo !== false
    const HUECO = this.llano ? [0, 1.3, -1.35, 2.5, -2.5] : [0, 0.62, -1.05, 1.6, -2.1]
    Object.entries(doc.cosas).forEach(([id, c], i) => {
      const s = new Ser(id, c, i)
      // Un tomate en la cocina es el fruto; en el huerto, la planta.
      if (this.llano && c.es in COSAS) s.planta = false
      if (c.x === undefined) {
        s.x = c.es === 'refri' ? 7.2 : c.es === 'desague' ? -6.6 : (HUECO[i] ?? i * 0.9)
      }
      if (c.es === 'refri' || c.es === 'desague') {
        s.fijo = true
        s.desde = -1
        s.z = c.es === 'refri' ? -0.2 : 0
      }
      this.seres.set(id, s)
    })
    for (const s of this.seres.values()) {
      if (s.planta && !s.sobre)
        s.sobre = [...this.seres.values()].find((o) => o.c.es === 'maiz' || o.c.es === 'estaca')?.id
      if (s.planta)
        s.olla = [...this.seres.values()].find((o) => o.c.es === 'olla_barro' && Math.abs(o.x - s.x) < 2)?.id
      if (s.planta && (s.c.etapa ?? 0) > 0) s.desde = -1
    }
    doc.pasos.forEach((p, i) => this.haz(p, i))
    // Un montón (paja, composta, hojas) se riega al llegar; si ya estaba, está regado.
    for (const s of this.seres.values())
      if (['paja', 'composta', 'hojas_secas'].includes(s.c.es) && !s.abre.tramos.length) {
        if (s.desde <= 0) s.abre.de = 1
        else s.abre.a(s.desde, s.desde + 0.9, 1)
      }
    this.cierra()
    this.filma()
    this.cam = pista(this.claves())
    this.sol = pista(this.luces())
    this.golpes.sort((a, b) => a.t - b.t)
    this.cues.sort((a, b) => a[0] - b[0])
    this.anota()
  }
  ser(id?: string) {
    return id === undefined ? undefined : this.seres.get(id)
  }
  suelo(x: number, z = 0) {
    return alto(x, z)
  }

  // ── Dónde está cada cosa ──
  donde(s: Ser, t: number): V {
    if (this.lazo && this.gancho.includes(s.id) && t > this.dura - 1.25) {
      const c = this.caida(s, t - this.dura)
      if (t > this.dura - 0.55 || s.planta) return c
      const k = paso(this.dura - 1.2, this.dura - 0.62, t)
      return mas(this.enSuLugar(s, t), [0, 7.5 * k * k, 0.3 * k])
    }
    const p = this.enSuLugar(s, t)
    if (this.lazo && s.desde <= 0 && t > this.dura - 1.2)
      return entre(p, this.enSuLugar(s, 0), paso(this.dura - 1.2, this.dura - 0.5, t))
    if (this.lazo && !s.fijo && !s.planta && t > this.dura - 1.2)
      return mas(p, [
        (s.x >= 0 ? 1 : -1) * 5 * paso(this.dura - 1.2, this.dura - 0.55, t) ** 2,
        4 * paso(this.dura - 1.2, this.dura - 0.55, t) ** 2,
        0
      ])
    return p
  }
  private enSuLugar(s: Ser, t: number): V {
    let u: Hecho | undefined
    for (const h of s.hechos) {
      if (h.a <= t || !u) u = h
      else break
    }
    if (!u) return [s.x, alto(s.x, s.z) + this.hundido(s), s.z]
    if (t <= u.a) return u.de
    const q = lim((t - u.a) / Math.max(0.01, u.z - u.a))
    if (q >= 1) {
      if (u.pega) {
        const o = this.ser(u.pega)
        if (o) return mas(this.donde(o, t), u.off)
      }
      return u.hasta
    }
    const k = u.cae ? q * q : q * q * (3 - 2 * q)
    const p = entre(u.de, u.hasta, k)
    return [p[0], p[1] + u.arco * 4 * q * (1 - q), p[2]]
  }
  /** Cuánto baja una cosa enterrada hasta quedar en su sitio. */
  hundido(s: Ser) {
    return s.c.es === 'olla_barro' ? -1.12 * s.k : s.planta ? -0.24 : 0
  }
  private caida(s: Ser, u: number): V {
    // el gancho: lo que está en el aire en el primer cuadro y cae en 0,3 s
    const o = this.arriba.get(s.id) ?? [s.x, 1, 0]
    const g = this.gancho.indexOf(s.id)
    if (u >= 0) return o
    if (s.planta) {
      const a0 = -1.0 + 0.08 * g
      const q = lim((u - a0) / -a0)
      const k = 1 - (1 - q) ** 2.4
      return [o[0], mez(alto(o[0], -0.3) - 0.3, o[1], k), mez(-0.3, o[2], paso(0.25, 0.8, q))]
    }
    return mas(o, [0, 7 * (u / 0.55) ** 2, 0])
  }
  private lleva(id: string, a: number, z: number, m: Meta, arco = 0.6, cae = false, de?: V) {
    const s = this.ser(id)
    if (!s) return
    if (s.desde > a) s.desde = a
    const des = de ?? this.enSuLugar(s, a - 0.001)
    const hasta = m.id ? mas(this.enSuLugar(this.ser(m.id) as Ser, z), m.off) : m.off
    s.hechos.push({ a, z, de: des, hasta, pega: m.id, off: m.off, arco, cae })
    s.hechos.sort((x, y) => x.a - y.a)
  }
  /** Cómo entra una cosa que aún no estaba: cae de arriba a su lugar. */
  private entra(id: string, a: number, dura = 0.42, lado = 0) {
    const s = this.ser(id)
    if (!s || s.desde <= a) return false
    const fin: V = [s.x, alto(s.x, s.z) + this.hundido(s), s.z]
    this.lleva(id, a, a + dura, { off: fin }, 0, true, mas(fin, [lado * 6, 6, 0]))
    this.pega(a + dura, fin, s.c.es === 'trapo' || s.c.es === 'ramo' ? 0.35 : 0.6)
    return true
  }
  private pega(t: number, p: V, f: number, en: Golpe['en'] = this.llano ? 'mesa' : 'tierra') {
    this.golpes.push({ t, p, f, en })
    this.cues.push([
      Math.max(0, t - 0.01),
      en === 'tierra' ? 'golpe_tierra' : en === 'agua' ? 'chapuzon' : en === 'hondo' ? 'golpe_hondo' : 'golpe_mesa',
      f
    ])
  }
  private arribaDe(s: Ser, t: number): V {
    const p = this.enSuLugar(s, t)
    const c = COSAS[s.c.es]
    return mas(p, [0, s.planta ? PLANTAS[s.c.es].alto * s.g.en(t) : (c?.alto ?? 1) * s.k, 0])
  }

  // ── Cada paso ──
  private haz(p: Paso, i: number) {
    const { a, z } = p
    const D = z - a
    const s = this.ser(p.cosa)
    const cu = (t: number, n: string, v = 0.5) => this.cues.push([t, n, v])
    const fin = (f: number) => a + D * f
    for (const [id, g] of Object.entries(p.crecen ?? {})) {
      const o = this.ser(id)
      if (o) {
        o.g.a(a, z, g)
        if (o.desde > a) o.desde = a
      }
    }
    if (i && p.paso !== 'adentro') cu(Math.max(0, a - 0.14), 'aire', 0.2)
    switch (p.paso) {
      case 'gancho': {
        const ids = (p.cosas ?? (p.cosa ? [p.cosa] : [])).filter((x) => this.seres.has(x))
        this.gancho = ids
        const n = ids.length
        const agua = p.accion === 'chapuzon' ? this.ser(p.en) : undefined
        if (agua) {
          agua.desde = -1
          if (!agua.lleno.de) agua.lleno.de = 0.6
        }
        ids.forEach((id, k) => {
          const o = this.ser(id) as Ser
          o.desde = -1
          const x = agua
            ? agua.x
            : o.planta
              ? n > 1
                ? (k === 0 ? 0 : k % 2 ? 0.47 : -0.47) * (k > 2 ? 2 : 1)
                : o.x
              : o.x
          const y0 = alto(x, o.z)
          const t1 = 0.2 + 0.07 * k
          const de: V = [
            x,
            y0 + (o.planta ? 0.62 : agua ? (COSAS[agua.c.es]?.alto ?? 1) * agua.k + 0.2 : 0.95) + 0.05 * (k % 2),
            o.planta ? 0.1 : o.z
          ]
          this.arriba.set(id, de)
          if (agua) {
            this.lleva(id, 0.05, t1 + 0.12, { id: agua.id, off: [0, 0.1, 0] }, 0, true, de)
            this.pega(t1 + 0.06, mas(this.donde(agua, 0), [0, nivel(agua.c.es, 0.9), 0]), 1.7, 'agua')
            return
          }
          const hasta: V = o.planta ? [x, y0 + 0.02, 0.07] : [x, y0 + this.hundido(o), o.z]
          this.lleva(id, 0.04, t1, { off: hasta }, 0, true, de)
          this.pega(t1, [x, y0, 0], o.planta ? 0.75 : 1.25)
          if (o.planta) o.semilla = true
          else if (o.c.es === 'olla_barro') {
            o.corte.a(t1 - 0.02, t1 + 0.14, 1)
            // si luego se enseña, la tierra le llega al cuello entonces
            if (this.doc.pasos.some((x, j) => j && x.paso === 'muestra' && x.cosa === id)) o.flojo.a(t1 - 0.02, t1, 1)
          }
        })
        this.va(p, ids.length ? ids : agua ? [agua.id] : [], 'todo', { alto: 0.1 })
        if (agua) this.va(p, [agua.id, ...ids], 'todo', { alto: -0.03, giro: 0.24, zoom: 1.15 })
        else if (!ids.some((x) => this.ser(x)?.planta)) this.va(p, ids, 'todo', { alto: -0.01, giro: 0.2, zoom: 1.3 })
        this.guia(p, 'suelo', ids[0], 'asombro')
        break
      }
      case 'muestra': {
        if (!s) break
        if (!this.entra(s.id, a, 0.4)) cu(a + 0.1, 'campanita', 0.3)
        if (s.flojo.en(a) > 0.5) {
          const en = (x: number, y: number) => (t: number) => mas(this.enSuLugar(s, t), [x * s.k, y * s.k, 0.1])
          s.flojo.a(a + D * 0.5, a + D * 0.86, 0)
          for (const f of [0.52, 0.66, 0.78]) cu(a + D * f, 'tierra', 0.4)
          cu(a + D * 0.88, 'golpe_tierra', 0.3)
          this.va(p, [s.id], 'todo', { giro: 0.3 }, { mira: en(0.42, 0.5)(a), dist: 1.9, giro: 0.5, alto: 0.1 }, [
            { f: 0.4, mira: en(0.3, 0.52), dist: 2.6, giro: 0.28, alto: 0.06 },
            { f: 0.6, mira: en(0, 0.9), dist: 4, giro: -0.12, alto: 0.2 },
            { f: 1, mira: en(0, 0.95), dist: 3.6, giro: -0.3, alto: 0.12 }
          ])
        } else this.va(p, [s.id], 'todo')
        this.guia(p, 'suelo', s.id, 'mira')
        break
      }
      case 'entierra': {
        if (!s) break
        const t1 = a + Math.min(0.55, D * 0.5)
        const x = s.x
        const y = alto(x, 0)
        const ya = s.hechos.length > 0 && this.gancho.includes(s.id)
        if (ya && Math.abs(this.enSuLugar(s, a)[0] - x) < 0.1) {
          this.lleva(s.id, t1 - 0.2, t1, { off: [x, y + this.hundido(s), 0.06] }, 0, true)
        } else {
          const o: V = [x + (x >= 0 ? 1.1 : -1.1), y + 0.75, 0.1]
          if (ya) {
            s.hechos = s.hechos.filter((h) => h.z < a - 0.5)
          }
          this.lleva(
            s.id,
            a - 0.05,
            t1,
            { off: [x, y + this.hundido(s), 0.06] },
            0.25,
            true,
            ya ? undefined : mas(o, [o[0] > 0 ? 2 : -2, 1.5, 0])
          )
        }
        // las demás del gancho saltan fuera: vuelven cuando les toca
        for (const id of this.gancho) {
          const o = this.ser(id) as Ser
          if (id === s.id || !o.planta || o.ve.tramos.length || o.g.en(a) > 0) continue
          const q = this.enSuLugar(o, a)
          const l = q[0] >= x ? 1 : -1
          this.lleva(id, a + 0.02, a + 0.5, { off: [q[0] + l * 2.3, q[1] + 0.2, 0.3] }, 0.45)
          o.ve.a(a + 0.5, a + 0.51, 1)
          cu(a + 0.02, 'salto', 0.3)
        }
        if (s.planta) {
          s.semilla = true
          s.ve = new Va(0)
          s.g.a(t1 + 0.35, z + 0.2, Math.max(0.06, s.g.fin))
          s.gasta.a(z, z + 1.6, 1)
        } else {
          s.corte.a(t1 - 0.05, t1 + 0.35, 1)
        }
        if (s.desde > a) s.desde = a - 0.05
        this.pega(t1, [x, y, 0], s.planta ? 0.8 : 1.2)
        cu(Math.min(z, t1 + 0.4), 'crece', 0.3)
        this.va(p, [s.id], 'siembra', { alto: 0.08 })
        this.guia(p, 'suelo', s.id, 'asombro')
        break
      }
      case 'riega': {
        if (!s) break
        const con = this.ser(p.con)
        const u = a + 0.25
        if (con) {
          con.desde = Math.min(con.desde, a)
          const ob = this.arribaDe(s, a)
          const de: V = [s.x - 1.35 * con.k, ob[1] + 0.35, 0.3]
          this.lleva(
            con.id,
            a - 0.05,
            a + 0.4,
            { off: de },
            0.2,
            false,
            con.hechos.length ? undefined : mas(de, [-5, 2.5, 0])
          )
          con.vuelca.a(a + 0.3, a + 0.6, -0.62).a(z - 0.3, z, 0)
          this.lleva(con.id, z - 0.15, z + 0.6, { off: mas(de, [-6, 2, 0]) }, 0)
          this.chorros.push({
            a: a + 0.5,
            z: z - 0.2,
            de: (t) => {
              const q = this.enSuLugar(con, t)
              const v = con.vuelca.en(t)
              const k = con.k
              return [
                q[0] + k * (1.12 * Math.cos(v) - 1.06 * Math.sin(v)),
                q[1] + k * (1.12 * Math.sin(v) + 1.06 * Math.cos(v)),
                q[2]
              ]
            },
            en: s.id,
            color: '#8fc4e6',
            lluvia: true
          })
          cu(a + 0.5, 'riego', 0.4)
        } else {
          this.lluvia.a(a, a + 0.4, 1).a(z - 0.3, z + 0.1, 0)
          cu(a, 'lluvia', 0.5)
        }
        this.hayFrente.a(u, u + 0.2, 1).a(z + 2, z + 5, 0)
        this.frente.a(u, z + 0.6, p.hasta ?? 1.3)
        s.mustia.a(u + 0.4, z + 0.5, 0)
        cu(a + 0.5, 'gotas', 0.3)
        this.va(p, [s.id], 'suelo')
        this.guia(p, 'suelo', s.id, 'mira')
        break
      }
      case 'crece': {
        if (!s) break
        const g = p.hasta ?? 1
        s.g.a(a, z + 0.15, g)
        if (s.desde > a) s.desde = a
        if (p.con) s.sobre = p.con
        if (g > 0.85) s.flor.a(z - 0.2, z + 1.2, 1)
        cu(a + 0.1, g - s.g.en(a) > 0.3 ? 'crece_largo' : 'crece', 0.4)
        const sobre = this.ser(s.sobre)
        const trepa = s.c.es === 'frijol' && g > 0.3
        for (let k = 0; k < Math.min(8, Math.floor(D * 2.6)); k++) cu(a + 0.25 + k * 0.36, `hoja_${1 + (k % 5)}`, 0.22)
        this.va(p, trepa && sobre ? [s.id, sobre.id] : [s.id], g > 0.3 ? 'arriba' : 'todo', trepa ? { alto: 0.02 } : {})
        this.guia(p, trepa ? 'trepa' : 'suelo', s.id, 'mira')
        break
      }
      case 'corte': {
        if (!s) break
        cu(a - 0.1, 'baja', 0.5)
        if (s.c.es === 'frijol') s.nod.a(a + 0.2, z, 0.55)
        if (!s.planta) s.corte.a(a, a + 0.4, 1)
        if (p.que === 'abono') {
          s.pudre.a(a + 0.1, fin(0.75), 0.95).a(z + 1, z + 2.2, 0)
          this.brilla.a(a + 0.2, fin(0.8), 1).a(z + 0.6, z + 2, 0)
          this.adentros.push({ que: 'abono', id: s.id, a: a + 0.3, z: z + 1 })
          cu(a + 0.1, 'tierra', 0.4)
          cu(fin(0.7), 'campanita', 0.4)
        } else if (p.que === 'humedad') this.suda(s, a, z)
        this.ramas(s, a, z, p.hasta)
        const planta = this.conRaices(s)
          .map((id) => this.ser(id) as Ser)
          .find((o) => o.planta)
        if (p.que === 'raices' && planta && !s.planta) {
          // de la planta a la olla, con las puntas que crecen; al final, todo
          const y0 = alto(planta.x, 0)
          const en = (k: number, y: number): V => [mez(planta.x, s.x, k), y0 - y, 0.05]
          this.va(p, planta ? this.conRaices(s) : [s.id], 'abajo', { alto: 0.03 }, { mira: en(0.2, 0.25), dist: 3 }, [
            { f: 0.34, mira: () => en(0.34, 0.42), dist: 2.8, giro: 0.16, alto: 0.05 },
            { f: 0.62, mira: () => en(0.6, 0.6), dist: 2.9, giro: -0.1, alto: 0.02 },
            { f: 0.97 }
          ])
        } else this.va(p, this.conRaices(s), 'abajo', { alto: 0.03 })
        this.guia(p, 'galeria', s.id, 'mira')
        break
      }
      case 'adentro': {
        if (!s) break
        cu(a - 0.2, 'baja', 0.5)
        this.adentros.push({ que: p.que ?? '', id: s.id, a, z })
        if (p.que === 'bacterias') {
          s.nod.a(a - 0.4, a + 0.9, 1.05)
          s.vivo.a(a + 0.5, a + 1.3, 1).a(z + 1, z + 2, 0.3)
          s.abre.a(a, a + 0.7, 1).a(z + 0.2, z + 0.9, 0)
          cu(a + 0.4, 'nace', 0.4)
          cu(a + 0.5, 'burbujas', 0.35)
        } else if (p.que === 'poros') {
          this.suda(s, a - 0.3, z)
          s.abre.a(a - 0.1, a + 0.3, 1).a(z + 0.2, z + 0.6, 0)
          s.corta.a(a + D * 0.2, a + D * 0.6, 1).a(z + 0.7, z + 0.71, 0)
          cu(a + 0.3, 'gotas', 0.5)
        } else cu(a + 0.3, 'sube', 0.4)
        if (p.que === 'tallos' && s.c.es.startsWith('ramo')) this.porElTallo(p, s)
        else if (p.que === 'poros') {
          const en = (x: number, y: number) => (t: number) =>
            mas(this.enSuLugar(s, t), [(anchoOlla(PARED.y) + x) * s.k, (PARED.y + y) * s.k, 0])
          this.va(p, [s.id], 'dentro poros', { alto: 0.02 }, {}, [
            { f: 0.26, mira: en(-0.03, -0.02), dist: 0.66, giro: -0.22, alto: 0.06 },
            { f: 0.74, mira: en(0.015, 0.05), dist: 0.58, giro: 0.2, alto: -0.02 },
            { f: 1, mira: en(0.07, 0.06), dist: 1.5, giro: 0.1, alto: 0.04 }
          ])
          this.guia(p, 'pared', s.id, 'toca')
        } else {
          this.va(p, [s.id], `dentro ${p.que}`, { alto: 0.02 })
          this.guia(p, p.que === 'bacterias' ? 'galeria' : 'no', s.id, 'toca')
        }
        break
      }
      case 'compara': {
        const o = this.ser(p.contra)
        if (!s || !o) break
        const tirado = this.llano && o.c.es.startsWith('ramo') && p.que === 'mustia' && o.desde > a
        if (tirado) {
          // suelto: acostado en la mesa, con las hojas hacia la cámara
          o.x -= 0.5
          o.z = 0.05
          o.vuelca.de = -1.42
          o.rumbo = -0.62
        }
        for (const x of [s, o]) {
          if (x.planta) {
            if (x.desde > a) x.desde = -1
          } else this.entra(x.id, a - 0.05, 0.4, x === s ? 1 : -1)
        }
        const h = p.hasta ?? 0.85
        if (p.que === 'crece') {
          o.g.a(a, z, h * 0.4)
          s.g.a(a, z, h)
        } else {
          o.mustia.a(a + 0.35, tirado ? a + D * 0.42 : z + 0.1, tirado ? 1 : h)
          if (p.que === 'seca') this.plagas.push({ que: 'sol', a: a + 0.1, frena: z + 0.5, z: z + 0.8, id: o.id })
        }
        cu(a + 0.35, 'mustia', 0.45)
        const cerca = this.llano && !o.planta
        this.va(
          p,
          [s.id, o.id],
          this.llano ? 'todo' : 'arriba',
          {},
          {},
          cerca
            ? [
                { f: lim(1.75 / D, 0.46, 0.6) },
                { f: 0.74, mira: (t) => this.punto(o, 'caidas', t), dist: 2.2, giro: 0.5, alto: 0.2 },
                { f: 1, mira: (t) => mas(this.punto(o, 'caidas', t), [0, 0.1, 0]), dist: 1.9, giro: 0.3, alto: 0.12 }
              ]
            : []
        )
        // Ya comparado, se va entero: no se queda asomado a medias en las tomas que siguen.
        const sigue = this.doc.pasos.slice(i + 1).some((x) => JSON.stringify(x).includes(`"${o.id}"`))
        if (cerca && !sigue) {
          this.lleva(o.id, z, z + 0.4, { off: mas(this.enSuLugar(o, z), [3, 9, 0.3]) }, 0)
          cu(z, 'aire', 0.3)
        }
        this.guia(p, 'suelo', o.id, 'pena')
        break
      }
      case 'peligro': {
        if (!s) break
        const f = fin(p.frena ? 0.5 : 1.5)
        if (p.que === 'maleza') {
          this.maleza = { a: a - 3.2, muere: f, x: s.x }
          cu(a + 0.2, 'crece', 0.25)
        }
        this.plagas.push({ que: p.que ?? '', a, frena: f, z: z + 0.5, id: s.id })
        const deOlla = p.que === 'sol' && this.ser(p.frena)?.c.es === 'olla_barro' && !this.llano
        if (deOlla) this.mojado.a(a - 0.3, a - 0.1, 0.9).a(a + 0.2, f, 0)
        else if (p.que === 'sol' && p.frena) this.mojado.a(f, z, 1)
        if (p.que === 'maleza' && p.frena) this.mojado.a(f, z + 0.3, 1)
        if (p.que === 'moscas' || p.que === 'pulgones') cu(a, 'zumba', 0.3)
        if (p.frena) cu(f, 'campanita', 0.45)
        const fr = this.ser(p.frena)
        if (fr && !fr.planta && fr.c.es !== 'olla_barro') {
          if (fr.desde > f - 0.4) {
            fr.desde = f - 0.3
            fr.abre.a(f - 0.3, fin(0.85), 1)
            cu(f - 0.3, 'paja', 0.4)
          }
        }
        // A lo ancho, de cerca, las hojas que tapan la maleza llegan a los subtítulos.
        const entreDos = (y: number) => (): V => [mez(s.x, fr?.x ?? s.x, 0.5), alto(s.x, 0) + y, 0.05]
        this.va(
          p,
          [s.id],
          p.que === 'maleza' || p.que === 'sol' ? 'suelo' : 'arriba',
          { alto: 0.07, zoom: p.que === 'maleza' && !this.vertical ? 0.62 : 1 },
          deOlla ? { mira: entreDos(0.3)(), dist: 3.9, alto: 0.1 } : {},
          // arriba, lo que se lleva el sol; abajo, lo que se queda
          deOlla
            ? [
                { f: 0.46, mira: entreDos(0.28), dist: 3.5, giro: 0.24, alto: 0.07 },
                { f: 0.68, mira: entreDos(-0.5), dist: 3.5, giro: -0.06, alto: 0.02 },
                { f: 1, mira: entreDos(-0.55), dist: 3.1, giro: -0.2, alto: 0.03 }
              ]
            : []
        )
        this.guia(p, 'suelo', s.id, p.que === 'sol' ? 'calor' : 'pena')
        break
      }
      case 'pone': {
        if (!s) break
        const m = this.ser(p.en)
        const t1 = a + Math.min(0.6, D * 0.55)
        let meta: Meta
        let agua = false
        if (m) {
          const c = COSAS[m.c.es]
          if (m.c.es === 'refri') {
            meta = {
              id: m.id,
              off: [
                p.junto
                  ? 0.75
                  : -0.35 + 0.9 * [...this.seres.values()].filter((q) => q.hechos.some((h) => h.pega === m.id)).length,
                0,
                -0.5
              ]
            }
            m.abre.a(a - 0.4, a + 0.2, 1)
            cu(a - 0.3, 'puerta', 0.4)
          } else {
            const hondo = ['vaso', 'frasco', 'botella', 'olla', 'bol'].includes(m.c.es)
            agua = hondo && m.lleno.en(a) > 0.05
            const fo = nivel(m.c.es, 0) + 0.02
            const fl = agua && ['limon', 'naranja', 'manzana', 'hielo', 'huevo', 'tomate'].includes(s.c.es)
            meta = {
              id: m.id,
              off: [
                0,
                (hondo
                  ? fl
                    ? nivel(m.c.es, m.lleno.en(a)) - 0.2
                    : fo + 0.05 * (s.c.es.startsWith('ramo') ? 1 : 0)
                  : (c?.alto ?? 0)) * m.k,
                0
              ]
            }
          }
        } else {
          const j = this.ser(p.junto)
          const x = j
            ? j.x + (COSAS[j.c.es]?.ancho ?? 1) * 0.5 * j.k + (COSAS[s.c.es]?.ancho ?? 1) * 0.5 * s.k + 0.15
            : s.x
          s.x = x
          meta = { off: [x, alto(x, s.z) + this.hundido(s), s.z] }
        }
        const nuevo = s.desde > a
        const lejos = m?.c.es === 'refri'
        const de = nuevo
          ? mas(meta.id ? mas(this.enSuLugar(m as Ser, a), meta.off) : meta.off, [0, 5.5, 0.2])
          : undefined
        if (m && m.desde > a) this.entra(m.id, a - 0.1, 0.35)
        this.lleva(s.id, lejos ? a : a + 0.05, lejos ? a + VIAJE : t1, meta, lejos ? 0.5 : nuevo ? 0 : 1.9, nuevo, de)
        const fp = lejos ? a + VIAJE : t1
        if (lejos) this.viajes.push({ id: s.id, a, z: fp })
        const pf = this.enSuLugar(s, fp + 0.01)
        if (agua && m) {
          this.pega(fp, mas(this.enSuLugar(m, fp), [0, nivel(m.c.es, m.lleno.en(fp)), 0]), 0.6, 'agua')
          m.lleno.a(fp, fp + 0.1, Math.min(0.95, m.lleno.en(fp) + 0.08))
        } else this.pega(fp, pf, 0.45)
        if (s.c.es.startsWith('ramo') && agua) s.mustia.a(fp + 0.2, z + 0.6, 0)
        s.vuelca.a(a, a + 0.02, 0)
        if (lejos) s.moja.a(a + 0.5, z + 1.4, 1)
        this.va(
          p,
          m && !lejos ? [s.id, m.id] : [s.id],
          'todo',
          lejos ? { zoom: 0.84, giro: 0.16, alto: 0.06 } : agua ? { giro: 0.3, alto: 0.12 } : {},
          agua ? { alto: 1.08, giro: -0.5, zoom: 0.95 } : {}
        )
        this.guia(p, 'suelo', s.id, 'mira')
        break
      }
      case 'vierte': {
        const m = this.ser(p.en)
        if (!m) break
        const con = this.ser(p.con)
        if (m.desde > a) this.entra(m.id, a - 0.1, 0.35)
        const h = p.hasta ?? 0.6
        const t0 = a + Math.min(0.45, D * 0.3)
        const boca = (t: number): V => mas(this.enSuLugar(m, t), [0, ((COSAS[m.c.es]?.alto ?? 1) + 0.75) * m.k, 0])
        let de = (t: number): V => mas(boca(t), [0, 5, 0])
        const color = m.c.liquido ?? '#9fd0e8'
        if (con) {
          const q = boca(a + 0.3)
          const es = con.c.es
          const r = es === 'regadera' ? 1.1 : (COSAS[es]?.alto ?? 1.4) * 0.97
          const v = -1.9
          const k = con.k
          const o: V =
            es === 'regadera'
              ? [q[0] - 1.45 * k, q[1] + 0.05, q[2]]
              : [q[0] + r * k * Math.sin(v) - 0.05, q[1] - r * k * Math.cos(v) + 0.05, q[2]]
          if (!con.lleno.de) con.lleno.de = 0.85
          this.lleva(con.id, a - 0.1, a + 0.35, { off: o }, 0.3, false, con.desde > a ? mas(o, [-5, 2, 0]) : undefined)
          con.desde = Math.min(con.desde, a - 0.1)
          con.vuelca.a(a + 0.2, t0, es === 'regadera' ? -0.62 : v).a(z - 0.35, z - 0.05, 0)
          con.lleno.a(t0, z - 0.3, 0.3)
          this.lleva(con.id, z - 0.2, z + 0.5, { off: mas(o, [-5.5, 8, 0]) }, 0)
          de = (t) => {
            const w = con.vuelca.en(t)
            const b = this.enSuLugar(con, t)
            return es === 'regadera'
              ? [
                  b[0] + k * (1.12 * Math.cos(w) - 1.06 * Math.sin(w)),
                  b[1] + k * (1.12 * Math.sin(w) + 1.06 * Math.cos(w)),
                  b[2]
                ]
              : [b[0] - Math.sin(w) * r * k, b[1] + Math.cos(w) * r * k, b[2]]
          }
        }
        this.chorros.push({
          a: t0,
          z: z - 0.3,
          de,
          en: m.id,
          color,
          lluvia: con?.c.es === 'regadera' && m.c.es !== 'olla_barro'
        })
        m.lleno.a(t0 + 0.12, z - 0.2, h)
        m.moja.a(t0, z + 1, m.c.es === 'olla_barro' ? 0.8 : 0)
        cu(t0, 'vierte', 0.5)
        this.va(p, [m.id], 'boca', { alto: 0.16 }, { alto: 0.8, zoom: 1.15 })
        this.guia(p, 'suelo', m.id, 'mira')
        break
      }
      case 'tapa': {
        if (!s) break
        const con = this.ser(p.con)
        const t1 = a + Math.min(0.6, D * 0.5)
        if (con) {
          const de = con.desde > a
          const off: V = [
            0,
            con.c.es === 'bolsa' ? (COSAS[s.c.es]?.alto ?? 1) * s.k * 0.72 : (COSAS[s.c.es]?.alto ?? 1) * s.k,
            0
          ]
          const q = mas(this.enSuLugar(s, t1), off)
          this.lleva(con.id, a, t1 + 0.15, { id: s.id, off }, 0, false, de ? mas(q, [0.4, 5, 0]) : undefined)
          con.desde = Math.min(con.desde, a)
        } else s.tapa.a(a + 0.05, t1, 1)
        this.cues.push([t1, con?.c.es === 'bolsa' ? 'bolsa' : 'tapa', 0.5])
        if (!con) this.golpes.push({ t: t1, p: this.arribaDe(s, t1), f: 0.15, en: 'hondo' })
        this.va(p, con ? [s.id, con.id] : [s.id], con?.c.es === 'bolsa' ? 'todo' : 'boca', { alto: 0.1 }, { alto: 0.3 })
        this.guia(p, 'suelo', s.id, 'mira')
        break
      }
      case 'destapa': {
        if (!s) break
        s.tapa.a(a + 0.05, a + 0.5, 0)
        for (const o of this.seres.values())
          if (o.hechos.some((h) => h.pega === s.id) && ['bolsa', 'plato', 'trapo'].includes(o.c.es)) {
            this.lleva(o.id, a, a + 0.6, { off: mas(this.enSuLugar(o, a), [1, 6, 0]) }, 0)
          }
        cu(a + 0.1, 'bolsa', 0.4)
        this.va(p, [s.id], 'boca')
        this.guia(p, 'suelo', s.id, 'mira')
        break
      }
      case 'corta': {
        if (!s) break
        const con = this.ser(p.con)
        if (s.desde > a) this.entra(s.id, a - 0.15, 0.35)
        const t1 = a + Math.min(0.75, D * 0.5)
        const ramo = s.c.es.startsWith('ramo')
        const q = this.enSuLugar(s, t1)
        if (ramo) {
          s.vuelca.a(a - 0.1, a + 0.3, 1.45)
          this.lleva(s.id, a - 0.1, a + 0.3, { off: [q[0] + 0.55, alto(0, 0) + 0.15, q[2] + 0.75] }, 0.5)
          s.vuelca.a(z - 0.13, z, 0)
          this.lleva(s.id, z - 0.13, z + 0.04, { off: mas(q, [0, 0.02, 0]) }, 0.5)
        }
        const c: V = ramo ? [q[0] + 0.66, 0.5, q[2] + 0.77] : [q[0] + 0.55, q[1] + 0.6, q[2] + 0.05]
        if (con) {
          this.lleva(
            con.id,
            a,
            t1 - 0.14,
            { off: mas(c, [0, 0.55, 0]) },
            0,
            false,
            con.desde > a ? mas(c, [3, 3.5, 0]) : undefined
          )
          con.desde = Math.min(con.desde, a)
          con.giro.a(a - 0.02, a, ramo ? 1.5 : 0.25)
          this.lleva(con.id, t1 - 0.13, t1, { off: mas(c, [0, -0.38, 0]) }, 0, true)
          this.lleva(con.id, t1 + 0.25, z + 0.3, { off: mas(c, [3, 9, 0]) }, 0)
        }
        s.corta.a(t1 - 0.01, t1 + (ramo ? 0.5 : 0.03), 1)
        cu(t1, 'corta', 0.6)
        this.golpes.push({ t: t1, p: c, f: 0.3, en: 'mesa' })
        this.va(
          p,
          [s.id],
          'todo',
          { zoom: ramo ? 0.95 : 1.1, alto: 0.2 },
          {},
          ramo
            ? [
                {
                  f: lim((t1 - 0.12 - a) / D, 0.2, 0.6),
                  mira: () => [c[0], 0.24, c[2]],
                  dist: 3.1,
                  giro: 0.42,
                  alto: 0.24
                },
                { f: 1, mira: () => [c[0] + 0.05, 0.2, c[2]], dist: 2.2, giro: 0.7, alto: 0.15 }
              ]
            : []
        )
        this.guia(p, 'suelo', s.id, 'asombro')
        break
      }
      case 'limpia': {
        const con = this.ser(p.con)
        if (!s || !con) break
        if (s.desde > a) s.desde = Math.min(s.desde, this.doc.pasos[0].a - 1)
        con.moja.a(a, a + 0.1, 0.7)
        const o: V = [s.x, 0.02, s.z + 0.05]
        const de = con.desde > a
        const casa = this.enSuLugar(con, a - 0.06)
        this.lleva(
          con.id,
          a - 0.05,
          a + 0.35,
          { off: mas(o, [-0.45, 0, 0]) },
          0.2,
          false,
          de ? mas(o, [-4, 3, 0]) : undefined
        )
        con.desde = Math.min(con.desde, a - 0.05)
        const n = Math.max(3, Math.round((D - 0.6) / 0.24))
        const w = (D - 0.6) / n
        for (let k = 0; k < n; k++)
          this.lleva(
            con.id,
            a + 0.36 + k * w,
            a + 0.36 + (k + 1) * w - 0.01,
            { off: mas(o, [k % 2 ? -0.42 : 0.42, 0, 0.14 * Math.sin(k * 1.7)]) },
            0
          )
        // Acabado, vuelve a su sitio o se va por donde vino.
        this.lleva(con.id, z - 0.2, z + 0.4, { off: de ? mas(o, [3, 9, 0]) : casa }, 0.5)
        s.corta.a(a + 0.4, z - 0.25, 1)
        cu(a + 0.36, 'talla', 0.5)
        cu(z - 0.2, 'campanita', 0.4)
        this.va(p, [s.id], 'todo', { alto: 0.42, zoom: 0.72 })
        this.guia(p, 'no', s.id, 'mira')
        break
      }
      case 'calienta': {
        if (!s) break
        s.hierve.a(a, a + D * 0.5, 1).a(z + 1.5, z + 3, 0)
        cu(a + 0.2, 'hierve', 0.45)
        this.va(p, [s.id], 'boca', { alto: 0.36 })
        this.guia(p, 'suelo', s.id, 'calor')
        break
      }
      case 'derrite': {
        if (!s) break
        if (s.desde > a) this.entra(s.id, a - 0.1, 0.35)
        s.corta.a(a + 0.2, z, p.hasta ?? 0.9)
        cu(a + 0.4, 'gotas', 0.5)
        this.va(p, [s.id], 'todo')
        this.guia(p, 'suelo', s.id, 'mira')
        break
      }
      case 'espera': {
        const n = lim(p.dias ?? 3, 1, 9)
        this.dias.push([a, z, n])
        for (let k = 0; k < n; k++) cu(a + ((k + 0.5) * D) / n, 'tic', 0.35)
        const ids = s ? [s.id] : this.vivos(a)
        this.va(p, ids, 'todo')
        this.guia(p, 'suelo', ids[0], 'mira')
        break
      }
      case 'resultado':
      case 'cierre': {
        const ids = (p.cosas ?? (p.cosa ? [p.cosa] : this.vivos(a))).filter((x) => this.seres.has(x))
        if (p.paso === 'resultado') {
          cu(a + 0.15, 'campanita', 0.5)
          for (const o of this.seres.values())
            if (o.planta && o.desde < a && o.mustia.en(a) < 0.3) {
              o.flor.a(a - 0.3, a + 1, 1)
              o.fruto.a(a + 0.1, z + 0.4, 1)
            }
        }
        this.va(p, ids, this.llano ? 'todo' : p.paso === 'resultado' ? 'entero' : 'arriba', { alto: 0.07 })
        this.guia(p, 'suelo', ids[0], 'mira')
        break
      }
    }
    // De lo que habla el paso, lo que aún no estaba llega con él.
    for (const id of [p.cosa, p.en, p.contra, ...(p.cosas ?? [])]) {
      const o = this.ser(id)
      if (o && !o.planta && o.desde === Infinity) this.entra(o.id, a - 0.1, 0.35)
    }
    if (p.sonido) cu(a + 0.1, p.sonido, 0.6)
  }
  /** La cámara entra por el corte de un tallo, sube con el agua por sus tubos y sale a las hojas. */
  private porElTallo(p: Paso, s: Ser) {
    const { a, z } = p
    const D = z - a
    const m = this.ser(s.hechos.filter((h) => h.a <= a).at(-1)?.pega)
    for (const v of [s.abre, m?.corte]) v?.a(a - 0.25, a + 0.3, 1).a(z - 0.05, z + 0.4, 0)
    s.tapa.a(a + D * 0.14, a + D * 0.78, 1).a(z + 0.5, z + 0.51, 0)
    const en =
      (y: number, x = 0) =>
      (t: number) =>
        mas(this.enSuLugar(s, t), [x * s.k, y * s.k, TALLO.z * s.k])
    this.va(p, [s.id], 'dentro tallos', {}, {}, [
      { f: 0.2, mira: en(0.05, -0.016), dist: 0.56, giro: 0.3, alto: 0.1 },
      { f: 0.62, mira: en(0.33, -0.022), dist: 0.52, giro: -0.16, alto: 0.02 },
      { f: 0.78, mira: en(0.5), dist: 0.75, giro: -0.1, alto: -0.08 },
      { f: 1, mira: en(1.12), dist: 2.3, giro: 0.14, alto: -0.06 }
    ])
    this.cues.push([a + D * 0.15, 'burbujas', 0.35])
    this.guia(p, 'tallo', s.id, 'toca')
  }
  private vivos(t: number) {
    const v = [...this.seres.values()].filter(
      (s) =>
        s.desde < t &&
        !s.fijo &&
        s.fuera > t &&
        !(s.ve.en(t) > 0.5) &&
        (s.planta ? s.g.en(t) > 0.05 : Math.abs(this.enSuLugar(s, t)[0]) < 5)
    )
    return (v.length ? v : [...this.seres.values()].slice(0, 1)).map((s) => s.id)
  }
  private conRaices(s: Ser) {
    return s.c.es === 'olla_barro'
      ? [s.id, ...[...this.seres.values()].filter((o) => o.planta && o.olla === s.id).map((o) => o.id)]
      : [s.id]
  }
  private ramas(s: Ser, a: number, z: number, hasta?: number) {
    for (const id of this.conRaices(s)) {
      const o = this.ser(id) as Ser
      if (o.planta && hasta) o.g.a(a, z, hasta)
      if (o.planta && o.id !== s.id) o.busca.a(a, a + (z - a) * 0.85, 1)
    }
  }
  private suda(s: Ser, a: number, z: number) {
    const ya = this.sudor.find((x) => x.id === s.id)
    if (ya) ya.z = Math.max(ya.z, z)
    else this.sudor.push({ id: s.id, a, z })
    s.moja.a(a, a + 1, 1)
    this.cues.push([a + 0.3, 'gotas', 0.3])
  }
  private guia(p: Paso, modo: Andar['modo'], id: string | undefined, animo: string) {
    const s = this.ser(id)
    const m = (p.guia ?? modo) as Andar['modo']
    const x = s ? s.x : 0
    this.andar.push({ a: p.a, z: p.z, modo: m, x, id, animo })
  }

  // ── El final y su regreso al principio ──
  private cierra() {
    if (!this.lazo) return
    const D = this.dura
    // Si empezó con semillas, las plantas se secan y de la tierra salen otra vez; si no, todo se deshace hasta como estaba.
    this.vuelve.a(D - 1.2, D - 0.6, 1)
    if (this.gancho.some((id) => this.ser(id)?.planta)) this.tumba.a(D - 2.1, D - 0.65, 1)
    for (const s of this.seres.values()) {
      if (s.planta && this.tumba.tramos.length) continue
      for (const v of Object.values(s))
        if (v instanceof Va && v.tramos.length) v.a(v === s.corta ? D - 0.61 : D - 1.2, D - 0.6, v.en(0))
    }
    for (const id of this.gancho) {
      const s = this.ser(id) as Ser
      if (s.planta) this.cues.push([D - 0.95 + 0.08 * this.gancho.indexOf(id), 'brota', 0.3])
    }
    this.cues.push([D - 1.3, 'vuelve', 0.5])
  }

  // ── La cámara ──
  private pide: { p: Paso; ids: string[]; parte: string; o: Camara; de: Camara; planos: Plano[] }[] = []
  /** Qué se encuadra en un paso. `de`: por dónde entra la cámara, si no es por donde se queda. */
  private va(p: Paso, ids: string[], parte: string, o: Camara = {}, de: Camara = {}, planos: Plano[] = []) {
    const k = this.pide.findIndex((q) => q.p === p)
    const x = { p, ids, parte, o, de, planos }
    if (k >= 0) this.pide[k] = x
    else this.pide.push(x)
  }
  /** La distancia y el punto al que se mira para que una caja quede bajo los subtítulos y dentro del cuadro. */
  encuadra([m, n]: [V, V], giro: number, alt: number, zoom: number): number[] {
    const asp = this.doc.ancho / this.doc.alto
    const f0 = this.banda[3] + 0.025
    const f1 = this.vertical ? 0.84 : 0.95
    const an = (n[0] - m[0]) * Math.cos(giro) + (n[2] - m[2]) * Math.abs(Math.sin(giro))
    const h = n[1] - m[1] + (n[2] - m[2]) * Math.sin(Math.max(0, alt))
    const d = lim(
      Math.max(h / (ABERTURA * (f1 - f0)), an / (ABERTURA * asp * 0.86)) / zoom + (n[2] - m[2]) * 0.4,
      1.35,
      19
    )
    const c = entre(m, n, 0.5)
    return [c[0], c[1] + ((f0 + f1) / 2 - 0.5) * ABERTURA * d, c[2], d, giro, alt]
  }
  /** Unas cosas con lo que llevan dentro o encima en `t`. */
  private conLoSuyo(ids: string[], t: number) {
    const v = [...ids]
    for (let n = 0; n < v.length; n++)
      for (const s of this.seres.values()) {
        const h = s.hechos.filter((q) => q.a <= t).at(-1)
        if (!v.includes(s.id) && h?.pega === v[n] && !(this.ser(v[n]) as Ser).fijo) v.push(s.id)
      }
    return v
  }
  private filma() {
    this.doc.pasos.forEach((p, i) => {
      const q = this.pide.find((x) => x.p === p)
      const c = { ...q?.o, ...p.camara }
      const a = p.a
      const z = p.z
      const g = c.giro ?? GIROS[i % GIROS.length]
      const al = c.alto ?? (this.llano ? 0.15 : 0.08) + 0.03 * ((i * 7) % 3)
      const zo = c.zoom ?? 1
      const ids = q?.ids.length ? q.ids : this.vivos(z)
      const de = i ? mez(a, z, 0.45) : 0.35
      const caja = (t: number): [V, V] =>
        this.mide(this, this.conLoSuyo(ids, t), t, q?.parte ?? 'todo') ?? [
          [-0.6, 0, -0.2],
          [0.6, 1, 0.2]
        ]
      const abre = (): [V, V] => {
        const [m, n] = caja(0)
        const [u, v] = caja(0.6)
        const w = this.doc.mascota === false ? 0 : this.llano ? 0.1 : 0.42
        return [
          [Math.min(m[0], u[0]) - w, Math.min(m[1], u[1]), m[2]],
          [Math.max(n[0], v[0]), Math.max(n[1], v[1]) + 0.05, n[2]]
        ]
      }
      const b1 = caja(Math.min(z - 0.05, this.lazo ? this.dura - 2.15 : this.dura))
      const b0 = i ? caja(de) : abre()
      if (!i) {
        b1[0][0] = Math.min(b1[0][0], b0[0][0])
      }
      const crece = p.paso === 'crece'
      const e = p.camara ? {} : (q?.de ?? {})
      let k0 = this.encuadra(crece ? b1 : b0, e.giro ?? g, e.alto ?? al, zo * (e.zoom ?? 1))
      const centro = (this.banda[3] + (this.vertical ? 0.84 : 0.95)) / 2 - 0.5
      if (e.mira && e.dist) k0 = [e.mira[0], e.mira[1] + centro * ABERTURA * e.dist, e.mira[2], e.dist, k0[4], k0[5]]
      // Lo que dura mucho con lo mismo a la vista lleva un viaje más largo: el gancho se acerca y el cierre le da la vuelta.
      const largo = z - a > 2.6 && !p.camara && !q?.planos.length
      const entraC = largo && p.paso === 'gancho'
      const rodeaC = largo && p.paso === 'cierre'
      const vira = entraC || rodeaC ? 0.34 : 0.14
      let k1 = this.encuadra(
        entraC ? caja(z - 0.05) : b1,
        g + (g > 0 ? -vira : vira),
        entraC ? 0.03 : al + 0.02,
        zo * (crece || rodeaC ? 1 : entraC ? 1 : 1.07)
      )
      if (rodeaC) {
        // baja mientras le da la vuelta; más cerca, las plantas llegarían a los subtítulos
        k0 = [...k1.slice(0, 4), g + (g > 0 ? 0.4 : -0.4), al + 0.16]
        if (this.llano) {
          // en la cocina no hay a dónde girar: de las hojas de cerca a la cosa entera
          k0 = this.encuadra(b0, 0.3, 0.02, zo * 1.25)
          k1 = this.encuadra(b1, -0.24, 0.12, zo * 0.86)
        }
      }
      if (crece) {
        const s = this.encuadra(caja(mez(a, z, 0.25)), g, al, zo)
        k0 = s[3] > k0[3] * 0.5 ? s : k0.map((v, j) => mez(v, s[j], 0.6))
      }
      if (c.mira || c.dist)
        for (const k of [k0, k1]) {
          if (c.mira) [k[0], k[1], k[2]] = c.mira
          if (c.dist) k[3] = c.dist * (k === k1 ? 0.95 : 1)
        }
      const medio = (q?.planos ?? []).map(({ f, mira, dist = 3, giro = g, alto = al }): [number, number[]] => {
        if (!mira) return [f, this.encuadra(b0, g, al + 0.01, zo * 1.04)]
        const m = mira(mez(a, z, f))
        const d = dist / (c.zoom && p.camara ? c.zoom : 1)
        return [f, [m[0], m[1] + centro * ABERTURA * d, m[2], d, giro, alto]]
      })
      if (medio.length && medio[medio.length - 1][0] >= 1) k1 = (medio.pop() as [number, number[]])[1]
      this.tomas.push({ a, z, de: k0, hasta: k1, medio })
    })
  }
  private claves(): [number, ...number[]][] {
    const T = this.tomas
    const k: [number, ...number[]][] = []
    T.forEach((t, i) => {
      const D = t.z - t.a
      const k0 = i ? t.a + Math.min(t.medio.length ? 0.35 : 0.6, D * (t.medio.length ? 0.12 : 0.3)) : 0
      k.push([k0, ...t.de] as [number, ...number[]])
      for (const [f, c] of t.medio) k.push([Math.max(k0 + 0.2, t.a + D * f), ...c] as [number, ...number[]])
      k.push([t.z - Math.min(0.16, D * 0.1), ...t.hasta] as [number, ...number[]])
    })
    if (this.lazo) {
      k[k.length - 1][0] = Math.max(k[k.length - 2][0] + 0.1, this.dura - 1.25)
      k.push([this.dura - 0.3, ...T[0].de.map((v, i) => (i === 3 ? v * 1.02 : v))] as [number, ...number[]])
      k.push([this.dura, ...T[0].de] as [number, ...number[]])
    }
    return k
  }
  /** Hacia dónde mira la cámara: punto, distancia, giro e inclinación. */
  camara(t: number) {
    let c = [...this.cam(t)]
    // Con lo que viaja lejos, la cámara no se adelanta: lo lleva en el cuadro todo el camino.
    for (const v of this.viajes) {
      if (t <= v.a || t >= v.z) continue
      const s = this.ser(v.id) as Ser
      const [p, q, r] = [v.a, t, v.z].map((u) => this.enSuLugar(s, u))
      const k = lim((q[0] - p[0]) / (r[0] - p[0] || 1))
      const [u, w] = [this.cam(v.a), this.cam(v.z)]
      c = u.map((x, j) => mez(x, w[j], k))
      c[1] += 0.6 * (q[1] - mez(p[1], r[1], k))
    }
    let sx = 0
    let sy = 0
    for (const g of this.golpes) {
      const q = t - g.t
      if (q > 0 && q < 0.45 && g.f > 0.25) {
        const e = g.f * 0.022 * c[3] * Math.exp(-q * 9)
        sx += e * 0.35 * Math.sin(q * 61)
        sy -= e * Math.sin(q * 47)
      }
    }
    c[0] += sx
    c[1] += sy
    return c
  }

  // ── La luz ──
  private luces(): [number, ...number[]][] {
    const P = this.doc.pasos
    const k: [number, ...number[]][] = []
    const n = P.length
    const h0 = this.doc.lugar.hora
    const auto = (i: number) => {
      const q = i / Math.max(1, n - 1)
      return q < 0.12 ? 'alba' : q < 0.62 ? 'dia' : q < 0.88 ? 'tarde' : this.llano ? 'tarde' : 'ocaso'
    }
    P.forEach((p, i) => {
      const h = HORAS[p.hora ?? h0 ?? auto(i)] ?? HORAS.dia
      const v = [...h]
      if (this.llano) {
        v[2] *= 0.86
        v[1] = lim(v[1], 0.5, 0.8)
        v[0] = v[0] > 0 ? 0.55 : v[0]
      }
      if (p.clima === 'lluvia' || p.clima === 'nublado' || (p.paso === 'riega' && !p.con)) {
        v[2] *= 0.58
        v[3] = 0.86
        v[4] = 0.93
        v[5] = 1
      }
      if (p.clima === 'sol' || p.que === 'sol') v[2] *= 1.12
      const D = p.z - p.a
      k.push([i ? p.a + Math.min(0.5, D * 0.3) : 0, ...v] as [number, ...number[]])
      k.push([p.z - Math.min(0.1, D * 0.1), ...v] as [number, ...number[]])
    })
    if (this.lazo) {
      k[k.length - 1][0] = Math.max(k[k.length - 2][0] + 0.05, this.dura - 1.5)
      if (!this.llano) k.push([this.dura - 0.95, ...HORAS.noche] as [number, ...number[]])
      k.push([this.dura, ...k[0].slice(1)] as [number, ...number[]])
    }
    return k
  }
  luz(t: number) {
    const v = [...this.sol(t)]
    for (const [a, z, n] of this.dias)
      if (t > a && t < z) {
        const q = ((t - a) / (z - a)) * n
        const f = q - Math.floor(q)
        const no = paso(0.5, 0.72, f) * (1 - paso(0.84, 1, f)) * lim((t - a) * 6) * lim((z - t) * 6)
        v[0] = mez(v[0], -1.1 + 2.2 * f, 0.7)
        const N = HORAS.noche
        for (let i = 2; i < 7; i++) v[i] = mez(v[i], i === 6 && this.llano ? 3 : N[i], no * 0.88)
      }
    return v
  }

  // ── Los rótulos ──
  /** El punto de una cosa que tiene nombre: «raiz», «hoja», «agua»… */
  punto(s: Ser, cual: string | undefined, t: number): V {
    const p = this.donde(s, t)
    const y0 = alto(s.x, s.z)
    const H = s.planta ? PLANTAS[s.c.es].alto * s.g.en(t) : (COSAS[s.c.es]?.alto ?? 1) * s.k
    const es = s.c.es
    if (s.planta) {
      if (cual === 'nodulo') return mas(nodulos(s.x).elegido.p, [0.03, -0.05, 0.14])
      const o = this.ser(s.olla)
      // hacia la olla: el haz de raíces que se ve llegar
      if (cual === 'raiz' && o && s.busca.en(t) > 0.2) {
        const k = s.busca.en(t)
        return [mez(s.x, o.x, mez(0.14, 0.5, k)), y0 - mez(0.25, 0.62, k), 0.06]
      }
      if (cual === 'raiz') return [s.x + (s.c.es === 'frijol' ? 0.02 : 0.05), y0 - 0.55 * lim(0.4 + s.g.en(t)), 0.05]
      if (cual === 'semilla' || (s.semilla && s.g.en(t) < 0.03)) return p
      if (cual === 'suelo') return [s.x - 0.35, y0 - 0.12, 0.05]
      if (es === 'calabaza') return [s.x - 0.5 * lim(s.g.en(t) * 2), y0 + 0.5 * lim(s.g.en(t) * 2.5), 0.4]
      if (es === 'maiz' || es === 'frijol') {
        const k = es === 'frijol' && s.sobre ? this.ser(s.sobre) : s
        return [(k ?? s).x + 0.04, y0 + Math.min(H * 0.42, 2.0), 0.14]
      }
      return [s.x, y0 + H * (cual === 'hoja' ? 0.75 : 0.45), 0.08]
    }
    if (cual === 'agua')
      return mas(p, [0, nivel(es, s.lleno.en(t)) * s.k * 0.7, es === 'olla_barro' ? 0.02 : 0.25 * s.k])
    if (cual === 'pared' && es === 'olla_barro')
      return mas(p, [(anchoOlla(PARED.y) - 0.02) * s.k, (PARED.y + 0.03) * s.k, 0.01])
    if (cual === 'pared') return mas(p, [0.5 * s.k, 0.5 * s.k, 0.02])
    if (cual === 'boca' || cual === 'tapa') return mas(p, [0, H, 0.1])
    if (cual === 'tallos') return mas(p, [0.018, 0.02 + 0.44 * s.k * s.tapa.en(t), TALLO.z * s.k])
    const ac = -s.vuelca.en(t)
    if (es.startsWith('ramo') && s.rumbo && ac > 1) {
      // acostado: a lo largo de la mesa
      const l = (cual === 'caidas' ? 1.25 : 0.95) * s.k * Math.sin(ac)
      return mas(p, [l * Math.cos(s.rumbo), 0.26 * s.k, -l * Math.sin(s.rumbo)])
    }
    if (cual === 'caidas') return mas(p, [-0.2, (1.35 - 0.3 * s.mustia.en(t)) * s.k, 0.3])
    if (cual === 'hojas') return mas(p, [0.1, 1.15 * s.k * (1 - 0.6 * s.mustia.en(t)), 0.2])
    return mas(p, [0, H * 0.5, 0.2 * s.k])
  }
  private anota() {
    this.doc.pasos.forEach((p, i) => {
      const D = p.z - p.a
      ;(p.rotulos ?? []).forEach((r, k) => {
        const s = this.ser(r.cosa ?? p.cosa ?? p.en)
        if (!s) return
        const a = i || (r.desde ?? 0) > 0 ? p.a + (r.desde ?? Math.min(0.45, D * 0.28) + k * 0.28) : 0
        // Si el paso cambia de toma, el nombre se va con la suya.
        const corte = this.tomas[i].medio.find(([f]) => p.a + D * f > a + 0.7)?.[0] ?? 1
        const z = Math.max(
          a + 0.8,
          p.paso === 'adentro' ? p.a + D * (corte < 1 ? 0.74 : 1) - 0.06 : p.a + D * corte - 0.06
        )
        this.rotulos.push({
          id: `rotulo-${i + 1}-${k + 1}`,
          paso: i,
          cosa: s.id,
          texto: r.texto,
          a,
          z,
          punto: (t) => this.punto(s, r.punto, t)
        })
        if (a > 0) this.cues.push([a, 'rotulo', 0.22])
      })
    })
  }
}
/** Un punto del mundo en el cuadro, de 0 a 1, visto por la cámara del segundo `t`. El tercero es lo lejos que está. */
export function proyecta(c: number[], asp: number, p: V): [number, number, number] {
  const [x, y, z, d, g, i] = c
  const o: V = [x + d * Math.sin(g) * Math.cos(i), y + d * Math.sin(i), z + d * Math.cos(g) * Math.cos(i)]
  const f: V = [(x - o[0]) / d, (y - o[1]) / d, (z - o[2]) / d]
  const l = Math.hypot(f[0], f[2]) || 1
  const r: V = [-f[2] / l, 0, f[0] / l]
  const u: V = [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]]
  const q: V = [p[0] - o[0], p[1] - o[1], p[2] - o[2]]
  const w = q[0] * f[0] + q[1] * f[1] + q[2] * f[2]
  const k = 2 / (ABERTURA * Math.max(0.05, w))
  return [
    0.5 + ((q[0] * r[0] + q[2] * r[2]) * k) / asp / 2,
    0.5 - ((q[0] * u[0] + q[1] * u[1] + q[2] * u[2]) * k) / 2,
    w
  ]
}
export { azar }
