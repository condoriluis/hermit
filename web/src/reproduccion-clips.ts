/**
 * El motor de la vista previa de clips (`MonitorRecortes` en `RecortesClip.tsx`): dos `<video>` que se relevan.
 * Mientras suena uno, el otro espera el tramo siguiente cargado y en su primer cuadro (`precargar`); en cada unión
 * entra con un corte o con la mezcla de su transición, como las une `unir.py` (xfade). `paso` es un cuadro de pantalla
 * de la reproducción: no sabe de React ni del navegador, y así se prueba sin él (`reproduccion-clips.test.ts`).
 */
import { clamp } from '../../shared/formato'
import type {
  AjusteClip,
  AjusteColor,
  ClipRecorte,
  CropClip,
  KeyframeTransform,
  ResultadoPosiciones
} from '../../shared/recortes'

/** Un tramo del programa: lo que suena de un clip entre dos cortes, con su velocidad, su imagen y su unión de salida. */
export type SegProg = {
  clipNombre: string
  src: string
  desde: number
  fin: number
  /** Lo que dura en el video final. */
  d: number
  vel: number
  reversa: boolean
  congelarEn?: number
  crop?: CropClip
  color?: AjusteColor
  keyframes?: KeyframeTransform[]
  /** La transición hacia el tramo siguiente (`''`: corte) y cuánto dura. */
  tipo: string
  tr: number
}

/**
 * El programa de la vista previa: cada tramo que queda de cada bloque (`calcularPosiciones`), con su velocidad, su
 * imagen y la unión con el siguiente. `fuente` da el archivo de cada clip (la fuente o su proxy).
 */
export function programaDe(
  { eff, trans }: Pick<ResultadoPosiciones, 'eff' | 'trans'>,
  ajustes: Record<string, Partial<AjusteClip> | undefined>,
  fuente: (c: ClipRecorte) => string
): SegProg[] {
  const out: SegProg[] = []
  eff.forEach((e, i) => {
    const tr = trans[i] ?? 0
    const src = fuente(e.c)
    const aj = ajustes[e.c.nombre]
    e.segs.forEach(([a, b], j) => {
      const ultimo = j === e.segs.length - 1
      out.push({
        clipNombre: e.c.nombre,
        src,
        desde: a,
        fin: b,
        d: e.congelarEn !== undefined ? e.d : (b - a) / e.vel,
        vel: e.vel,
        reversa: e.reversa,
        congelarEn: e.congelarEn,
        crop: aj?.crop,
        color: aj?.color,
        keyframes: aj?.keyframes,
        tipo: ultimo && tr ? e.transicion : '',
        tr: ultimo ? tr : 0
      })
    })
  })
  return out
}

/** Lo que el motor usa de un `<video>`. */
export type Video = {
  src: string
  currentTime: number
  playbackRate: number
  readonly paused: boolean
  readonly ended: boolean
  getAttribute(nombre: string): string | null
  play(): Promise<void>
  pause(): void
  style: Pick<CSSStyleDeclaration, 'opacity' | 'transform' | 'clipPath' | 'filter' | 'zIndex'>
}

export type Cual = 'a' | 'b'

/** Dónde va la reproducción. `prep`: el tramo que ya espera en el video de reserva (`precargar`). */
export type EstadoMotor = {
  /** El tramo que suena y el video que lo pone. */
  i: number
  cur: Cual
  /** Si hay una transición en curso: desde cuándo (`t0`), cuánto dura en ms y cuál es. */
  blend: boolean
  t0: number
  dur: number
  tipo: string
  /** Cuándo empezó el tramo que suena, para los congelados y la reversa (que no avanzan con el video). */
  segT0: number
  revT0: number
  prep: string
}

/** Lo que pone el componente: los dos videos, su imagen (crop, color, keyframes) y su sonido. */
export type Entorno<V extends Video = Video> = {
  a: V
  b: V
  /** La imagen del tramo `seg` en su segundo `localOut`, con la opacidad multiplicada y una transformación extra. */
  visual(v: V, seg: SegProg | undefined, localOut: number, multOpacidad?: number, extraTransform?: string): void
  ganancia(v: V, g: number): void
  /** El volumen del audio de un clip en su segundo `localT` (volumen, mudo, fundidos). */
  gananciaClip(clipNombre: string, localT: number, dur: number): number
}

export const otro = (k: Cual): Cual => (k === 'a' ? 'b' : 'a')

export function estadoInicial(i = 0, ahora = 0): EstadoMotor {
  return { i, cur: 'a', blend: false, t0: 0, dur: 0, tipo: '', segT0: ahora, revT0: ahora, prep: '' }
}

/** El primer segundo de la fuente que suena en un tramo. */
export const inicioDe = (s: SegProg) => (s.congelarEn !== undefined ? s.congelarEn : s.reversa ? s.fin - 0.04 : s.desde)

/** Cambia el archivo de `v` solo si es otro: volver a poner el mismo `src` lo descarga y lo decodifica de nuevo. */
export function cargar(v: Video, src: string): boolean {
  if (v.getAttribute('src') === src) return false
  v.src = src
  return true
}

/** El segundo del tramo (en tiempo de salida) que pone `v`. */
export function localOutDe(e: EstadoMotor, seg: SegProg, v: Video, ahora: number): number {
  if (seg.congelarEn !== undefined) return clamp((ahora - e.segT0) / 1000, 0, seg.d)
  if (seg.reversa) return clamp((ahora - e.revT0) / 1000, 0, seg.d)
  return clamp((v.currentTime - seg.desde) / seg.vel, 0, seg.d)
}

/** Deja `v` listo para poner `seg`: su velocidad, su imagen y su volumen. */
export function reponer<V extends Video>(env: Entorno<V>, v: V, gain = 1, seg?: SegProg, localOut = 0) {
  v.playbackRate = seg && seg.congelarEn === undefined && !seg.reversa ? seg.vel : 1
  env.visual(v, seg, localOut, 1)
  env.ganancia(v, gain)
}

/**
 * Quién va delante. Los dos videos ocupan el mismo sitio y sin esto delante va siempre `b`, el último en la página,
 * suene o no: tras pasar de `b` a `a`, `b` tapaba al que sonaba con su último cuadro. `.monitor` aísla sus capas
 * (`isolation`), así que el de detrás no baja del fondo del monitor, y lo que va encima de los videos (textos,
 * subtítulos, avisos) sigue encima.
 */
export function apilar(delante: Video, detras: Video) {
  delante.style.zIndex = '0'
  detras.style.zIndex = '-1'
}

/** El video que acaba de salir, o el que no se usa: en pausa, transparente, sin transformación ni recorte, y callado. */
export function retirar<V extends Video>(env: Entorno<V>, v: V) {
  v.pause()
  v.style.opacity = '0'
  v.style.transform = ''
  v.style.clipPath = ''
  env.ganancia(v, 0)
}

/** Un solo video en pantalla, `v` (al empezar o al ver un fotograma en pausa): el otro se retira detrás. */
export function solo<V extends Video>(env: Entorno<V>, v: V) {
  const w = v === env.a ? env.b : env.a
  retirar(env, w)
  apilar(v, w)
}

/**
 * Deja el tramo que sigue al `e.i` cargado y en su primer cuadro en el video de reserva, oculto: al llegar el corte
 * solo falta reproducirlo, sin esperar a que baje y busque.
 */
export function precargar<V extends Video>(e: EstadoMotor, p: SegProg[], env: Entorno<V>) {
  const ns = p[e.i + 1]
  const nxt = env[otro(e.cur)]
  if (!ns) return
  const prep = `${e.i + 1}|${ns.src}|${inicioDe(ns)}`
  if (e.prep === prep) return
  e.prep = prep
  nxt.pause()
  nxt.style.opacity = '0'
  cargar(nxt, ns.src)
  nxt.currentTime = inicioDe(ns)
}

/** Pone en `nxt` el tramo `ns`, que entra ahora: si `precargar` ya lo dejó listo, no se toca. */
export function entrar(e: EstadoMotor, nxt: Video, ns: SegProg) {
  if (e.prep !== `${e.i + 1}|${ns.src}|${inicioDe(ns)}`) {
    cargar(nxt, ns.src)
    nxt.currentTime = inicioDe(ns)
  }
  e.prep = ''
  nxt.playbackRate = ns.congelarEn === undefined && !ns.reversa ? ns.vel : 1
}

/** La mezcla del borde: soporta todas las transiciones de `unir.py` con duración configurable. */
export function mezcla<V extends Video>(
  env: Entorno<V>,
  a: V,
  b: V,
  pr: number,
  tipo: string,
  gA = 1,
  gB = 1,
  segA?: SegProg,
  segB?: SegProg,
  tA = 0,
  tB = 0
) {
  const { visual } = env
  if (tipo === 'slideleft') {
    visual(a, segA, tA, 1, `translateX(${-pr * 30}%)`)
    visual(b, segB, tB, 1, `translateX(${(1 - pr) * 100}%)`)
  } else if (tipo === 'slideright') {
    visual(a, segA, tA, 1, `translateX(${pr * 30}%)`)
    visual(b, segB, tB, 1, `translateX(${-(1 - pr) * 100}%)`)
  } else if (tipo === 'slideup') {
    visual(a, segA, tA, 1, `translateY(${-pr * 30}%)`)
    visual(b, segB, tB, 1, `translateY(${(1 - pr) * 100}%)`)
  } else if (tipo === 'slidedown') {
    visual(a, segA, tA, 1, `translateY(${pr * 30}%)`)
    visual(b, segB, tB, 1, `translateY(${-(1 - pr) * 100}%)`)
  } else if (tipo === 'circleopen' || tipo === 'circleclose' || tipo === 'radial') {
    visual(a, segA, tA, 1)
    visual(b, segB, tB, 1)
    const rPct = tipo === 'circleclose' ? (1 - pr) * 75 : pr * 75
    if (tipo === 'circleclose') a.style.clipPath = `circle(${rPct.toFixed(1)}% at 50% 50%)`
    else b.style.clipPath = `circle(${rPct.toFixed(1)}% at 50% 50%)`
  } else if (tipo === 'fadeblack' || tipo === 'fadewhite') {
    const opA = pr < 0.5 ? 1 - pr * 2 : 0
    const opB = pr < 0.5 ? 0 : (pr - 0.5) * 2
    visual(a, segA, tA, opA)
    visual(b, segB, tB, opB)
  } else {
    visual(a, segA, tA, 1 - pr)
    visual(b, segB, tB, pr)
  }
  env.ganancia(a, gA * Math.max(0, 1 - pr))
  env.ganancia(b, gB * Math.min(1, pr))
}

/**
 * Un cuadro de pantalla de la reproducción, a la hora `ahora` (ms): sigue la reversa, mezcla la transición en curso o
 * la empieza, y en cada corte pasa al otro video. `'fin'` cuando acabó el último tramo.
 */
export function paso<V extends Video>(e: EstadoMotor, p: SegProg[], env: Entorno<V>, ahora: number): 'sigue' | 'fin' {
  const cur = env[e.cur]
  const seg = p[e.i]
  if (seg.reversa && seg.congelarEn === undefined) {
    const localRev = clamp((ahora - e.revT0) / 1000, 0, seg.d)
    const targetSrc = clamp(seg.fin - localRev * seg.vel, seg.desde, seg.fin - 0.04)
    if (Math.abs(cur.currentTime - targetSrc) > 0.05) {
      try {
        cur.currentTime = targetSrc
      } catch {}
    }
  }
  const localCur = localOutDe(e, seg, cur, ahora)
  if (e.blend) {
    const pr = Math.min(1, (ahora - e.t0) / Math.max(1, e.dur))
    const nxt = env[otro(e.cur)]
    const ns = p[e.i + 1]
    const gCur = env.gananciaClip(seg.clipNombre, localCur, seg.d)
    const localNxt = ns ? localOutDe(e, ns, nxt, ahora) : 0
    const gNxt = ns ? env.gananciaClip(ns.clipNombre, localNxt, ns.d) : 0
    mezcla(env, cur, nxt, pr, e.tipo, gCur, gNxt, seg, ns, localCur, localNxt)
    if (pr >= 1) {
      // Acabó la unión: el que entró se queda delante y el que salió se va (si no, en `slide*` y `circle*` seguía a
      // la vista con su último cuadro).
      const nuevo = otro(e.cur)
      retirar(env, cur)
      reponer(env, env[nuevo], gNxt, ns, localNxt)
      apilar(env[nuevo], cur)
      e.cur = nuevo
      e.i++
      e.blend = false
    }
    return 'sigue'
  }
  precargar(e, p, env)
  const gCur = env.gananciaClip(seg.clipNombre, localCur, seg.d)
  env.visual(cur, seg, localCur, 1)
  env.ganancia(cur, gCur)
  const restan = seg.d - localCur
  const tr = seg.tr
  if (e.i < p.length - 1 && tr > 0 && restan <= tr + 0.06) {
    const ns = p[e.i + 1]
    const nxt = env[otro(e.cur)]
    entrar(e, nxt, ns)
    reponer(env, nxt, 0, ns, 0)
    e.segT0 = ahora
    e.revT0 = ahora
    if (ns.congelarEn === undefined && !ns.reversa) void nxt.play().catch(() => {})
    // Como xfade: lo que entra se desliza o se abre encima de lo que sale; en `circleclose` lo que sale se cierra
    // encima de lo que entra.
    if (seg.tipo === 'circleclose') apilar(cur, nxt)
    else apilar(nxt, cur)
    e.blend = true
    e.t0 = ahora
    e.dur = tr * 1000
    e.tipo = seg.tipo
  } else if (
    localCur >= seg.d - 0.04 ||
    (seg.congelarEn === undefined && !seg.reversa && (cur.currentTime >= seg.fin - 0.04 || cur.ended))
  ) {
    if (e.i >= p.length - 1) return 'fin'
    const ns = p[e.i + 1]
    const nxt = env[otro(e.cur)]
    entrar(e, nxt, ns)
    reponer(env, nxt, env.gananciaClip(ns.clipNombre, 0, ns.d), ns, 0)
    e.segT0 = ahora
    e.revT0 = ahora
    if (ns.congelarEn === undefined && !ns.reversa) void nxt.play().catch(() => {})
    else nxt.pause()
    retirar(env, cur)
    apilar(nxt, cur)
    e.cur = otro(e.cur)
    e.i++
  }
  return 'sigue'
}
