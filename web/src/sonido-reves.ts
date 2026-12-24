/**
 * El sonido de un clip al revés en la vista previa, como lo exporta `unir.py`: los tramos de su bloque juntos y luego al
 * revés (el último primero), a su velocidad, con su volumen, sus fundidos, su `audioOffset` y el cruce de cada unión. Con
 * voz generada, la del MP4 de la voz. Y el audio separado de un clip así (`PistaAudio.reversa`), como una pista más. El navegador no reproduce hacia atrás: el servidor da bloques de pocos segundos ya
 * al revés (`server/sonido-reves.ts`), y aquí se decide cuáles y cuándo suenan.
 *
 * `bloquesReves` hace las cuentas; `ReproductorReves` los pide y los empalma en el reloj del
 * `AudioContext`. Solo guarda lo que suena y lo que viene en `ADELANTO` segundos (dos o tres bloques, unos 6 MB, dure lo
 * que dure el clip). La reproducción nunca lo espera: un bloque que tarda entra donde vaya el cabezal, y uno que falla
 * calla.
 */
import { clamp } from '../../shared/formato'
import {
  type AjusteClip,
  gananciaAlFinal,
  type LineaDeVoz,
  type PistaAudio,
  piezasDeAudio,
  type ResultadoPosiciones,
  velocidadDe
} from '../../shared/recortes'
import { fuenteDeAudio, mudosDe, sinMudos, sonidoExtra } from './reproduccion-clips'

/** Lo que dura un bloque, en segundos de salida: lo que se guarda en memoria y lo que tarda en llegar. */
export const BLOQUE = 5
/** Lo que un bloque trae de más al final si le sigue otro del mismo tramo: `atempo` se deja unas centésimas sin dar. */
const COLA = 0.08
/** Lo que se cruzan dos bloques seguidos: a otra velocidad no empalman muestra a muestra, y de golpe harían un clic. */
const CRUCE = 0.02
/** Con cuánto tiempo se pide el bloque que sigue. */
const ADELANTO = 5
/** Lo que el sonido se puede apartar de la imagen antes de volver a ponerlo en su sitio. */
const DESVIO = 0.08
/** El fundido con que `unir.py` acaba todo clip que no lleva el suyo. */
const FUNDIDO_FINAL = 0.06

/** El bloque del montaje al que pertenece un sonido: dónde suena, su volumen, sus fundidos y lo que se cruza con los de
 *  al lado (`entra`, `sale`), en segundos de salida. */
type PiezaReves = {
  en: number
  d: number
  volumen: number
  fadeIn: number
  fadeOut: number
  entra: number
  sale: number
}

/** Un pedazo de sonido al revés: los segundos `desde`–`hasta` de `src` a `velocidad`, desde el segundo `en` de salida. */
export type BloqueReves = {
  id: string
  src: string
  desde: number
  hasta: number
  velocidad: number
  en: number
  /** Lo que suena, sin lo que se cruza con el siguiente. */
  d: number
  /** Si se empalma con el bloque de antes o con el de después (`desde` ya cuenta la cola). */
  sigue: boolean
  continua: boolean
  /** Su volumen en el segundo `t` de salida, con los fundidos. */
  ganancia: (t: number) => number
}

const r3 = (n: number) => Math.round(n * 1000) / 1000

/** Los bloques de un tramo de fuente que suena al revés desde el segundo `en`; `clave` distingue los de otro sonido. */
function enBloques(
  { inicio, fin, en }: { inicio: number; fin: number; en: number },
  velocidad: number,
  src: string,
  clave: string | number,
  ganancia: BloqueReves['ganancia']
): BloqueReves[] {
  const largo = (fin - inicio) / velocidad
  // El último se queda con lo que sobra si es poco: un bloque de centésimas no se podría empalmar.
  const n = Math.max(1, Math.ceil((largo - 0.5) / BLOQUE))
  return Array.from({ length: n }, (_, k) => {
    const continua = k < n - 1
    const d = continua ? BLOQUE : largo - k * BLOQUE
    const hasta = fin - k * BLOQUE * velocidad
    const b = {
      src,
      desde: r3(hasta - (d + (continua ? COLA : 0)) * velocidad),
      hasta: r3(hasta),
      velocidad,
      en: r3(en + k * BLOQUE)
    }
    const id = [src, clave, b.desde, b.hasta, velocidad, b.en].join('|')
    return { id, ...b, d, sigue: k > 0, continua, ganancia }
  })
}

/**
 * Lo que suena al revés en el montaje, en orden: los clips en reversa y, de `audios` (ya sin sus líneas mudas,
 * `audiosSinLineasMudas`), las pistas separadas de uno. Un clip mudo, separado (suena por su pista) o congelado no da nada.
 */
export function bloquesReves(
  { eff, S, total }: Pick<ResultadoPosiciones, 'eff' | 'S' | 'total'>,
  ajustes: Record<string, Partial<AjusteClip> | undefined>,
  lineas: Pick<LineaDeVoz, 'clip' | 'sinRegenerar' | 'inicio' | 'fin'>[] = [],
  audios: PistaAudio[] = []
): BloqueReves[] {
  const out: BloqueReves[] = []
  for (const p of piezasDeAudio({ eff, S }, ajustes)) {
    const e = eff[p.i]
    const a = ajustes[p.nombre]
    const volumen = clamp(a?.volumen ?? 1, 0, 2)
    if (!e.reversa || e.c.tipo === 'imagen' || a?.silencio || a?.audioSeparado || volumen <= 0.001) continue
    const [antes, despues] = [eff[p.i - 1], S[p.i + 1]]
    const pieza: PiezaReves = {
      en: S[p.i],
      d: e.d,
      volumen,
      fadeIn: a?.fadeIn ?? 0,
      fadeOut: a?.fadeOut ?? 0,
      entra: antes ? S[p.i - 1] + antes.d - S[p.i] : 0,
      sale: despues === undefined ? 0 : S[p.i] + e.d - despues
    }
    for (const t of sinMudos(p, e.c.voz ? mudosDe(p.nombre, lineas) : []))
      out.push(...enBloques(t, p.velocidad, fuenteDeAudio(e.c), e.c.mtime ?? 0, (s) => gananciaReves(pieza, s)))
  }
  for (const a of audios) {
    if (!a.reversa || a.silencio || a.volumen <= 0.001) continue
    // Como cualquier otra pista: su volumen, sus fundidos y el final del video.
    const ganancia = (s: number) => (sonidoExtra(a, s, { total })?.ganancia ?? 0) * gananciaAlFinal(a, s, total)
    out.push(...enBloques(a, velocidadDe(a), a.src, a.id, ganancia))
  }
  return out.sort((x, y) => x.en - y.en)
}

/** El volumen de una pieza en el segundo `t` de salida, como en `unir.py`: sus `afade` y el `acrossfade` de sus uniones. */
function gananciaReves(p: PiezaReves, t: number): number {
  const x = clamp(t - p.en, 0, p.d)
  const tope = Math.max(p.d - 0.05, 0)
  const rampa = (va: number, dura: number) => (dura > 0.001 ? clamp(va / dura, 0, 1) : 1)
  const entrada = Math.min(p.fadeIn, tope)
  const salida = Math.min(p.fadeOut, tope)
  return (
    p.volumen *
    rampa(x, entrada > 0.01 ? entrada : 0) *
    rampa(p.d - x, salida > 0.01 ? salida : FUNDIDO_FINAL) *
    rampa(x, p.entra) *
    rampa(p.d - x, p.sale)
  )
}

/** Los bordes de un bloque que se empalma con otro, en rampa: la suma de los dos suena como uno solo. */
function cruzar(sonido: AudioBuffer, { d, sigue, continua }: BloqueReves) {
  const n = Math.round(CRUCE * sonido.sampleRate)
  const fin = Math.round(d * sonido.sampleRate)
  for (let c = 0; c < sonido.numberOfChannels; c++) {
    const datos = sonido.getChannelData(c)
    if (sigue) for (let i = 0; i < n && i < datos.length; i++) datos[i] *= i / n
    if (continua) for (let i = fin; i < datos.length; i++) datos[i] *= Math.max(0, 1 - (i - fin) / n)
  }
}

/** Un bloque pedido: su sonido cuando llega; `null` si falló. */
type Carga = { corta: AbortController; sonido?: AudioBuffer | null }

export class ReproductorReves {
  private readonly cargas = new Map<string, Carga>()
  private readonly suenan = new Map<string, { nodo: AudioBufferSourceNode; volumen: GainNode }>()
  /** El segundo del `AudioContext` en que cae el 0 de la salida, mientras suena algo. */
  private cero = 0

  /** `pedir` trae el WAV de un bloque. */
  constructor(private readonly pedir: (b: BloqueReves, corta: AbortSignal) => Promise<ArrayBuffer>) {}

  /** Pide lo que suena en el segundo `t` y lo que viene, y suelta lo demás. Al pausar o recorrer, para que suene al dar
   *  a reproducir. */
  preparar(ctx: BaseAudioContext, bloques: BloqueReves[], t: number): BloqueReves[] {
    const cerca = bloques.filter((b) => b.en < t + ADELANTO && b.en + b.d + CRUCE > t)
    const ids = new Set(cerca.map((b) => b.id))
    for (const [id, c] of this.cargas) {
      if (ids.has(id)) continue
      c.corta.abort()
      this.cargas.delete(id)
    }
    for (const b of cerca) if (!this.cargas.has(b.id)) void this.cargar(ctx, b)
    return cerca
  }

  private async cargar(ctx: BaseAudioContext, b: BloqueReves) {
    const carga: Carga = { corta: new AbortController() }
    this.cargas.set(b.id, carga)
    try {
      const sonido = await ctx.decodeAudioData(await this.pedir(b, carga.corta.signal))
      cruzar(sonido, b)
      carga.sonido = sonido
    } catch {
      carga.sonido = null
    }
  }

  /** Un cuadro de la reproducción en el segundo `t`: cada bloque que ya llegó suena en su sitio y con su volumen. */
  seguir(ctx: AudioContext, bloques: BloqueReves[], t: number) {
    const cerca = this.preparar(ctx, bloques, t)
    const ids = new Set(cerca.map((b) => b.id))
    for (const id of this.suenan.keys()) if (!ids.has(id)) this.callar(id)
    // Suspendido, su reloj no corre: lo que se pusiera sonaría tarde.
    if (ctx.state !== 'running') return
    const cero = ctx.currentTime - t
    if (!this.suenan.size || Math.abs(cero - this.cero) > DESVIO) {
      this.callarTodo()
      this.cero = cero
    }
    for (const b of cerca) {
      const sonido = this.cargas.get(b.id)?.sonido
      if (!sonido) continue
      const suena = this.suenan.get(b.id) ?? this.poner(ctx, b, sonido)
      suena.volumen.gain.value = b.ganancia(t)
    }
  }

  private poner(ctx: AudioContext, b: BloqueReves, sonido: AudioBuffer) {
    const nodo = ctx.createBufferSource()
    const volumen = ctx.createGain()
    nodo.buffer = sonido
    nodo.connect(volumen).connect(ctx.destination)
    // El que llega tarde entra por donde va el cabezal, no por su principio.
    const tarde = Math.max(0, ctx.currentTime - this.cero - b.en)
    nodo.start(this.cero + b.en + tarde, tarde, Math.max(0, b.d + (b.continua ? CRUCE : 0) - tarde))
    const suena = { nodo, volumen }
    this.suenan.set(b.id, suena)
    return suena
  }

  private callar(id: string) {
    const suena = this.suenan.get(id)
    if (!suena) return
    this.suenan.delete(id)
    suena.nodo.stop()
    suena.volumen.disconnect()
  }

  private callarTodo() {
    for (const id of this.suenan.keys()) this.callar(id)
  }

  /** Calla ya. Lo cargado se queda, para seguir desde ahí; lo que falló se pedirá otra vez. */
  parar() {
    this.callarTodo()
    for (const [id, c] of this.cargas) if (c.sonido === null) this.cargas.delete(id)
  }

  /** Calla y suelta lo cargado: la fuente cambió o el monitor se va. */
  soltar() {
    this.parar()
    for (const c of this.cargas.values()) c.corta.abort()
    this.cargas.clear()
  }
}
