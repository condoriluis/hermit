/**
 * El motor de la vista previa de clips (`MonitorRecortes` en `RecortesClip.tsx`): dos `<video>` que se relevan.
 * Mientras suena uno, el otro espera el tramo siguiente cargado y en su primer cuadro (`precargar`); en cada unión
 * entra con un corte o con la mezcla de su transición, como las une `unir.py` (xfade): a su hora, ni un cuadro antes,
 * y con los pesos de xfade. `paso` es un cuadro de pantalla de la reproducción: no sabe de React ni del navegador, y
 * así se prueba sin él (`reproduccion-clips.test.ts`).
 */
import { clamp } from '../../shared/formato'
import {
  type AjusteClip,
  type AjusteColor,
  CORTE_SUTIL,
  type ClipRecorte,
  type CropClip,
  type KeyframeTransform,
  type ResultadoPosiciones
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
 * imagen y la unión con el siguiente. `fuente` da el archivo de cada clip (la fuente o su proxy). Entre bloques, como
 * en `unir.py`: si alguna unión lleva transición, las que no la llevan pasan con un `fade` de `CORTE_SUTIL` (xfade en
 * toda la cadena), que también se come su parte de la línea; sin ninguna, se pegan (concat). Los tramos de un mismo
 * bloque siempre se pegan.
 */
export function programaDe(
  { eff, trans }: Pick<ResultadoPosiciones, 'eff' | 'trans'>,
  ajustes: Record<string, Partial<AjusteClip> | undefined>,
  fuente: (c: ClipRecorte) => string
): SegProg[] {
  const out: SegProg[] = []
  const hay = trans.some((t) => t > 0)
  eff.forEach((e, i) => {
    const sutil = hay && i < eff.length - 1 && !trans[i]
    const tr = sutil ? CORTE_SUTIL : (trans[i] ?? 0)
    const tipo = sutil ? 'fade' : e.transicion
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
        tipo: ultimo && tr ? tipo : '',
        tr: ultimo ? tr : 0
      })
    })
  })
  return out
}

/**
 * Lo que xfade pinta píxel a píxel en una transición, y la mezcla con opacidades no da (`Entorno.lienzo`):
 * - `disolver`: en `dissolve`, la parte de los píxeles del video exportado que ya son de lo que entra (0 a 1).
 * - `bloque`: en `pixelize`, el lado de los cuadros del mosaico, en fracción del lado corto del cuadro.
 */
export type Lienzo = { disolver: number } | { bloque: number }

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
  /** La hora del cuadro anterior: de ahí sale cuánto dura un cuadro de pantalla. */
  antes: number
  /**
   * Cuánto va la vista previa por detrás del montaje (s): cada relevo cae en un cuadro de pantalla, no en el instante
   * justo, y lo que entra arranca en su primer cuadro. Se descuenta en el relevo siguiente, así no se suma.
   */
  deuda: number
}

/** Lo que pone el componente: los dos videos, su imagen (crop, color, keyframes) y su sonido. */
export type Entorno<V extends Video = Video> = {
  a: V
  b: V
  /** La imagen del tramo `seg` en su segundo `localOut`, con la opacidad multiplicada y una transformación extra. */
  visual(v: V, seg: SegProg | undefined, localOut: number, multOpacidad?: number, extraTransform?: string): void
  ganancia(v: V, g: number): void
  /** Lo que asoma bajo los dos videos: el negro del monitor o, en `fadewhite`, blanco. */
  fondo(blanco: boolean): void
  /**
   * `v` se ve por su lienzo, con lo que xfade pinta píxel a píxel (`dissolve`, `pixelize`) y su misma imagen (opacidad,
   * transformación, recorte, color, orden); `null`: se ve el video tal cual.
   */
  lienzo(v: V, efecto: Lienzo | null): void
  /** El volumen del audio de un clip en su segundo `localT` (volumen, mudo, fundidos). */
  gananciaClip(clipNombre: string, localT: number, dur: number): number
}

export const otro = (k: Cual): Cual => (k === 'a' ? 'b' : 'a')

export function estadoInicial(i = 0, ahora = 0): EstadoMotor {
  return {
    i,
    cur: 'a',
    blend: false,
    t0: 0,
    dur: 0,
    tipo: '',
    segT0: ahora,
    revT0: ahora,
    prep: '',
    antes: 0,
    deuda: 0
  }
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
export const localOutDe = (e: EstadoMotor, seg: SegProg, v: Video, ahora: number) =>
  clamp(transcurrido(e, seg, v, ahora), 0, seg.d)

/** Lo mismo sin el tope del tramo: cuánto se pasó de su final (o le faltó) en el cuadro en que se releva. */
function transcurrido(e: EstadoMotor, seg: SegProg, v: Video, ahora: number): number {
  if (seg.congelarEn !== undefined) return (ahora - e.segT0) / 1000
  if (seg.reversa) return (ahora - e.revT0) / 1000
  return (v.currentTime - seg.desde) / seg.vel
}

/** Deja `v` listo para poner `seg`: su velocidad, su imagen y su volumen. */
export function reponer<V extends Video>(env: Entorno<V>, v: V, gain = 1, seg?: SegProg, localOut = 0) {
  v.playbackRate = seg && seg.congelarEn === undefined && !seg.reversa ? seg.vel : 1
  env.lienzo(v, null)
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
  env.lienzo(v, null)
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
  env.fondo(false)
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

const suave = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * Cuánto pesan lo que sale y lo que entra en el cuadro `pr` (0 a 1) de un fundido, como xfade (`vf_xfade.c`, que
 * cuenta `progress` de 1 a 0). En `fadeblack`/`fadewhite` lo que sale se va al fondo en el primer 20 % y lo que entra
 * sale de él poco a poco; lo que falta para 1 es el fondo.
 */
export function pesos(tipo: string, pr: number): [number, number] {
  const p = 1 - clamp(pr, 0, 1)
  if (tipo === 'fadeblack' || tipo === 'fadewhite') return [p * suave(0.8, 1, p), (1 - p) * (1 - suave(0.2, 1, p))]
  return [p, 1 - p]
}

/**
 * El lado del mosaico de `pixelize` en el cuadro `pr`, en fracción del lado corto del cuadro, como xfade
 * (`vf_xfade.c`: `dist = ceil(min(p, 1 − p)·50)/50`, cuadros de `2·dist·lado/20`): crece a saltos hasta la mitad de la
 * unión y vuelve. 0 en los extremos, sin mosaico.
 */
export function bloquePixelize(pr: number): number {
  const p = 1 - clamp(pr, 0, 1)
  return Math.ceil(Math.min(p, 1 - p) * 50) / 50 / 10
}

/**
 * La máscara de `dissolve` en un lienzo de `w`×`h` px, como se ve el MP4 a ese tamaño. xfade pasa cada píxel exportado
 * (`W`×`H`) entero de lo que sale a lo que entra, en un orden al azar fijo; en la parte `pr` de la unión ya pasó esa parte
 * de ellos. El navegador reduce el MP4 al monitor con el bilineal: cada píxel de pantalla mezcla los cuatro exportados
 * que rodean su centro. Así que cada píxel del lienzo deja ver lo que entra en el peso de los suyos que ya pasaron: el
 * grano es el del MP4 en el monitor, ni más ni menos. `alfa` es RGBA para `putImageData`, con la máscara en el alfa, y
 * cada cuadro solo toca los píxeles que pasan en él.
 */
export class MascaraDisolver {
  readonly alfa: Uint8ClampedArray<ArrayBuffer>
  /** Cuánto de cada píxel del lienzo ya pasó: la suma de los pesos de sus cuatro píxeles exportados que cambiaron. */
  private readonly paso: Float32Array
  /** Dónde cae el centro de cada columna y fila del lienzo entre dos píxeles exportados (0 a 1): sus pesos. */
  private readonly fx: Float32Array
  private readonly fy: Float32Array
  /** Los cuatro píxeles exportados de cada uno del lienzo (`j·4 + esquina`), en el orden en que pasan. */
  private readonly orden: Uint32Array
  private hechos = 0
  constructor(
    readonly w: number,
    readonly h: number,
    readonly W: number,
    readonly H: number,
    azar: () => number = Math.random
  ) {
    const entre = (n: number, N: number) =>
      Float32Array.from({ length: n }, (_, i) => {
        const s = clamp(((i + 0.5) * N) / n - 0.5, 0, N - 1)
        return s - Math.floor(s)
      })
    this.fx = entre(w, W)
    this.fy = entre(h, H)
    this.alfa = new Uint8ClampedArray(w * h * 4)
    this.paso = new Float32Array(w * h)
    this.orden = new Uint32Array(w * h * 4)
    for (let i = 0; i < this.orden.length; i++) this.orden[i] = i
    // Fisher–Yates: el orden al azar en que pasan.
    for (let i = this.orden.length - 1; i > 0; i--) {
      const r = Math.floor(azar() * (i + 1))
      const t = this.orden[i]
      this.orden[i] = this.orden[r]
      this.orden[r] = t
    }
  }
  /** La máscara en la parte `pr` de la unión. Hacia atrás (otra unión, o el cabezal), vuelve a empezar. */
  hasta(pr: number) {
    const n = Math.floor(clamp(pr, 0, 1) * this.orden.length)
    if (n < this.hechos) {
      this.alfa.fill(0)
      this.paso.fill(0)
      this.hechos = 0
    }
    const { w, fx, fy, paso, alfa, orden } = this
    for (let i = this.hechos; i < n; i++) {
      const e = orden[i]
      const j = e >>> 2
      const x = j % w
      const y = (j - x) / w
      paso[j] += (e & 1 ? fx[x] : 1 - fx[x]) * (e & 2 ? fy[y] : 1 - fy[y])
      alfa[j * 4 + 3] = Math.round(paso[j] * 255)
    }
    this.hechos = n
  }
}

/**
 * La mezcla del borde, en el cuadro `pr` de la unión: todas las transiciones de `unir.py` con su duración. `b`, lo
 * que entra, va encima (`paso` lo apila así), salvo en `circleclose`.
 */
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
  } else if (tipo === 'dissolve') {
    // Cada píxel del video exportado es entero de lo que sale o de lo que entra: `b`, encima, deja ver los suyos que ya
    // cambiaron, una parte `pr`.
    visual(a, segA, tA, 1)
    visual(b, segB, tB, 1)
  } else {
    // Los fundidos (y `pixelize`, que funde los dos en mosaico): `b` va encima, así que `b` pesa su opacidad y `a`,
    // debajo, la suya por lo que deja ver `b`; el resto es el fondo.
    const [wA, wB] = pesos(tipo, pr)
    visual(a, segA, tA, wB < 1 ? wA / (1 - wB) : 0)
    visual(b, segB, tB, wB)
  }
  // Lo que xfade pinta píxel a píxel va por el lienzo de cada video, después de su imagen (que el lienzo copia).
  const bloque = tipo === 'pixelize' ? bloquePixelize(pr) : 0
  env.lienzo(a, bloque ? { bloque } : null)
  env.lienzo(b, bloque ? { bloque } : tipo === 'dissolve' ? { disolver: clamp(pr, 0, 1) } : null)
  env.fondo(tipo === 'fadewhite')
  env.ganancia(a, gA * Math.max(0, 1 - pr))
  env.ganancia(b, gB * Math.min(1, pr))
}

/**
 * Lo que el relevo de ahora adelanta (negativo) o atrasa respecto a su hora se suma a `deuda`. Con tope de un poco más
 * de un cuadro: un video que se acabó antes de tiempo no hace que el siguiente se pase de su final.
 */
function pagar(e: EstadoMotor, desvio: number) {
  e.deuda = clamp(e.deuda + desvio, -0.02, 0.02)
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
  // Medio cuadro de pantalla: cada unión cae en el cuadro más cercano a su hora, ni el anterior ni el siguiente.
  const medio = e.antes ? clamp((ahora - e.antes) / 2000, 0, 0.025) : 0
  e.antes = ahora
  if (!e.blend) {
    precargar(e, p, env)
    env.visual(cur, seg, localCur, 1)
    env.ganancia(cur, env.gananciaClip(seg.clipNombre, localCur, seg.d))
    // El tramo acaba en su segundo `d` de salida (o al acabarse su video), y su unión empieza `tr` antes, como en
    // `unir.py`: si el relevo se adelanta, cada unión se come un trozo y la vista previa se adelanta al MP4.
    const restan = seg.d - localCur - medio - e.deuda
    const acabo = restan <= 0 || (seg.congelarEn === undefined && !seg.reversa && cur.ended)
    const ns = p[e.i + 1]
    const nxt = env[otro(e.cur)]
    if (ns && seg.tr > 0 && (acabo || restan <= seg.tr)) {
      pagar(e, transcurrido(e, seg, cur, ahora) - (seg.d - seg.tr))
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
      e.dur = seg.tr * 1000
      e.tipo = seg.tipo
      // Y este mismo cuadro ya es el primero de la mezcla (abajo), no uno con lo que entra encima y entero.
    } else if (acabo) {
      if (!ns) return 'fin'
      pagar(e, transcurrido(e, seg, cur, ahora) - seg.d)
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
      return 'sigue'
    } else return 'sigue'
  }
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
    env.fondo(false)
    e.cur = nuevo
    e.i++
    e.blend = false
  }
  return 'sigue'
}
