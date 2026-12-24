/**
 * El sonido de un clip al revés en la vista previa, como lo exporta `unir.py`: los tramos de su bloque juntos y luego al
 * revés (el último primero), a su velocidad, con su volumen, sus fundidos, su `audioOffset` y el cruce de cada unión. Con
 * voz generada, la del MP4 de la voz. Y el audio separado de un clip así (`PistaAudio.reversa`), como una pista más. El
 * navegador no reproduce hacia atrás: el servidor da bloques de pocos segundos ya al revés (`server/sonido-reves.ts`), y
 * aquí se decide cuáles y cuándo suenan.
 *
 * `bloquesReves` hace las cuentas (el volumen es el de `gananciaDe`, como todo lo que suena); `ReproductorReves` los
 * pide y los empalma en el reloj del `AudioContext`. Solo guarda lo que suena y lo que viene en `ADELANTO` segundos (dos
 * o tres bloques, unos 6 MB, dure lo que dure el clip). La reproducción nunca lo espera: un bloque que tarda entra donde
 * vaya el cabezal, y uno que falla calla.
 */
import {
  type AjusteClip,
  gananciaAlFinal,
  type LineaDeVoz,
  piezasDeAudio,
  type ResultadoPosiciones,
  velocidadDe
} from '../../shared/recortes'
import {
  type AudioDeLinea,
  fuenteDeAudio,
  gananciaDe,
  mudosDe,
  piezaEnMontaje,
  sinMudos,
  sonidoExtra
} from './reproduccion-clips'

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
 * Lo que suena al revés en el montaje, en orden: los clips en reversa y, de `audios` (ya con lo que callan,
 * `audiosSinLineasMudas`), las pistas separadas de uno. Un clip mudo, separado (suena por su pista) o congelado no da nada.
 */
export function bloquesReves(
  { eff, S, total }: Pick<ResultadoPosiciones, 'eff' | 'S' | 'total'>,
  ajustes: Record<string, Partial<AjusteClip> | undefined>,
  lineas: Pick<LineaDeVoz, 'clip' | 'sinRegenerar' | 'inicio' | 'fin'>[] = [],
  audios: AudioDeLinea[] = []
): BloqueReves[] {
  const out: BloqueReves[] = []
  for (const p of piezasDeAudio({ eff, S }, ajustes)) {
    const e = eff[p.i]
    const a = ajustes[p.nombre]
    if (!e.reversa || e.c.tipo === 'imagen' || a?.silencio || a?.audioSeparado || (a?.volumen ?? 1) <= 0.001) continue
    const pieza = piezaEnMontaje({ eff, S }, p.i, a)
    for (const t of sinMudos(p, e.c.voz ? mudosDe(p.nombre, lineas) : []))
      out.push(...enBloques(t, p.velocidad, fuenteDeAudio(e.c), e.c.mtime ?? 0, (s) => gananciaDe(pieza, s)))
  }
  for (const a of audios) {
    if (!a.reversa || a.silencio || (a.volumen ?? 1) <= 0.001) continue
    // Como cualquier otra pista: su volumen, sus fundidos y el final del video; sin lo que calla (`mudos`).
    const ganancia = (s: number) => (sonidoExtra(a, s, { total })?.ganancia ?? 0) * gananciaAlFinal(a, s, total)
    for (const t of sinMudos(a, a.mudos ?? [])) out.push(...enBloques(t, velocidadDe(a), a.src, a.id, ganancia))
  }
  return out.sort((x, y) => x.en - y.en)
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
