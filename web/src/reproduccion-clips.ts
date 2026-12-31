/**
 * El motor de la vista previa de clips (`MonitorRecortes` en `RecortesClip.tsx`): dos `<video>` que se relevan.
 * Mientras suena uno, el otro espera el tramo siguiente cargado y en su primer cuadro (`precargar`); en cada unión
 * entra con un corte o con la mezcla de su transición, como las une `unir.py` (xfade): a su hora, ni un cuadro antes,
 * y con los pesos de xfade. `paso` es un cuadro de pantalla de la reproducción: no sabe de React ni del navegador, y
 * así se prueba sin él (`reproduccion-clips.test.ts`).
 *
 * Una foto de la pista principal (una fuente declarada con `tipo: 'imagen'`, Spec 15.H) es un tramo quieto: su reloj es
 * el de la pantalla, como el de un congelado, y se ve por la capa de imagen de su video (`Entorno.imagen`), un `<img>`
 * encuadrado como la recorta el export. Las 5 transiciones nuevas (Spec 22.D2) no salen de estilos sobre los videos: el
 * motor da los números de cada cuadro (`cuadroTransicion`, los del export) y el monitor pinta la unión entera en un lienzo
 * (`Entorno.componer`). En pausa o al recorrer, `cuadroEn` da el mismo cuadro que al sonar. Abajo, lo puro de armar un video a mano (Spec 15.I): insertar en el cabezal
 * (`insertarEnLinea`), la fuente nueva con su largo (`fuenteAlInsertar`) y el formato del primer video
 * (`formatoAlInsertar`).
 */
import { clamp } from '../../shared/formato'
import {
  type AjusteClip,
  type AjusteColor,
  ajusteBase,
  CORTE_SUTIL,
  type ClipRecorte,
  type CropClip,
  type CuadroTransicion,
  calcularPosiciones,
  clipsActivos,
  cuadrosTransicion,
  cuadroTransicion,
  durPista,
  type ExportPreset,
  type FormatoVideo,
  type FpsExport,
  type FuenteDeclarada,
  factorDucking,
  fuenteEn,
  hastaAlInsertar,
  idDeFuenteNueva,
  interpolarTransform,
  type KeyframeTransform,
  keyframesDeBloque,
  type LineaDeVoz,
  PARAMS_TRANSICION,
  type ParamsTransicion,
  enLinea,
  piezasDeAudio,
  type ResolucionExport,
  type ResultadoPosiciones,
  type TipoFuente,
  velocidadDe,
  largoDelProyecto
} from '../../shared/recortes'
import { textos } from '../../shared/textos/index.ts'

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
  /** Los segundos de su bloque que van antes de este tramo y lo que dura el bloque entero: los keyframes cuentan desde el
   *  principio del bloque, y los de salida acaban en su final. Sin ellos, el tramo es el bloque. */
  enBloque?: number
  largo?: number
  /** La transición hacia el tramo siguiente (`''`: corte), cuánto dura y sus ajustes. */
  tipo: string
  tr: number
  params?: ParamsTransicion
  /** Lo que se ve la mezcla de una transición nueva: `tr` en cuadros enteros del export. Sin él, `tr`. */
  union?: number
  /** Una foto quieta (`src` es la imagen): corre con el reloj y se ve por la capa de imagen (`Entorno.imagen`). */
  imagen?: true
}

/**
 * El programa de la vista previa: cada tramo que queda de cada bloque (`calcularPosiciones`), con su velocidad, su
 * imagen y la unión con el siguiente. `fuente` da el archivo de cada clip (la fuente o su proxy). Entre bloques, como
 * en `unir.py`: si alguna unión lleva transición, las que no la llevan pasan con un `fade` de `CORTE_SUTIL` (xfade en
 * toda la cadena), que también se come su parte de la línea; sin ninguna, se pegan (concat). Los tramos de un mismo
 * bloque siempre se pegan. Un bloque al revés va del último tramo al primero: el export junta sus tramos y le da la
 * vuelta al bloque entero. De las animaciones de un clip partido, cada bloque lleva las suyas (`keyframesDeBloque`).
 * `fps`: los cuadros por segundo del export.
 */
export function programaDe(
  { eff, trans }: Pick<ResultadoPosiciones, 'eff' | 'trans'>,
  ajustes: Record<string, Partial<AjusteClip> | undefined>,
  fuente: (c: ClipRecorte) => string,
  fps = 30
): SegProg[] {
  const out: SegProg[] = []
  const hay = trans.some((t) => t > 0)
  eff.forEach((e, i) => {
    const sutil = hay && i < eff.length - 1 && !trans[i]
    const tr = sutil ? CORTE_SUTIL : (trans[i] ?? 0)
    const tipo = sutil ? 'fade' : e.transicion
    const src = fuente(e.c)
    const aj = ajustes[e.c.nombre]
    const suyo = (vecino?: { c: ClipRecorte }) => vecino?.c.nombre === e.c.nombre
    const keyframes = aj?.keyframes && keyframesDeBloque(aj.keyframes, !suyo(eff[i - 1]), !suyo(eff[i + 1]))
    const imagen = e.c.tipo === 'imagen'
    // Una foto no tiene reversa ni cuadro que congelar: siempre es la misma.
    const reversa = !imagen && e.reversa
    let enBloque = 0
    const segs = reversa ? [...e.segs].reverse() : e.segs
    segs.forEach(([a, b], j) => {
      const ultimo = j === e.segs.length - 1
      const d = e.congelarEn !== undefined ? e.d : (b - a) / e.vel
      const nueva = ultimo && tr > 0 && tipo in PARAMS_TRANSICION
      out.push({
        clipNombre: e.c.nombre,
        src,
        desde: a,
        fin: b,
        d,
        vel: e.vel,
        reversa,
        congelarEn: imagen ? undefined : e.congelarEn,
        ...(imagen ? { imagen: true as const } : {}),
        crop: aj?.crop,
        color: aj?.color,
        keyframes,
        enBloque,
        largo: e.d,
        tipo: ultimo && tr ? tipo : '',
        tr: ultimo ? tr : 0,
        ...(nueva ? { union: cuadrosTransicion(tr, fps) / fps } : {}),
        ...(nueva && e.transicionParams ? { params: e.transicionParams } : {})
      })
      enBloque += d
    })
  })
  return out
}

/** La transformación, el color y la opacidad de un tramo en su segundo `localOut`, como en el export: contados en su
 *  bloque, con las animaciones de salida en su final. */
export const transformDe = (seg: SegProg, localOut: number) =>
  interpolarTransform(seg.keyframes, (seg.enBloque ?? 0) + localOut, seg.color, seg.largo ?? seg.d)

/** El tamaño de una fuente en px. `entera`: FFmpeg la recorta en cualquier píxel, no solo en los pares (`esEntera`). */
export type MedidaFuente = { w: number; h: number; entera?: boolean }

/** Si el `crop` de FFmpeg no pasa a pares los píxeles de esta fuente: solo los pasa donde el color va a la mitad de tamaño
 *  (4:2:0), como en los videos, los JPG y los WebP. Un PNG lo lleva entero. Sale de la extensión, en su ruta o en su URL: un JPG
 *  4:4:4 o un WebP sin pérdida pasan por 4:2:0, y se apartan 1 px como mucho. */
export const esEntera = (src: string) => /\.png(&|$)/i.test(src)

/** Al entero más cercano, los medios al par (`lrint`, con lo que `crop` redondea). */
function lrint(n: number): number {
  const abajo = Math.floor(n)
  return n - abajo === 0.5 ? abajo + (abajo % 2) : Math.round(n)
}

/**
 * El recorte de un clip como lo hace el `crop` de `unir.py`, en partes de la fuente: con sus topes, y en los píxeles de
 * la fuente (`f`) que toma FFmpeg. Sin `f` (un proxy, o la fuente aún sin cargar), la fracción exacta. `undefined`: no recorta nada.
 */
export function recorteDelExport(crop: CropClip | undefined, f?: MedidaFuente): CropClip | undefined {
  if (!crop) return undefined
  const x = clamp(crop.x || 0, 0, 0.9)
  const y = clamp(crop.y || 0, 0, 0.9)
  const w = Math.max(0.1, Math.min(1 - x, crop.w || 1))
  const h = Math.max(0.1, Math.min(1 - y, crop.h || 1))
  if (x <= 0.005 && y <= 0.005 && w >= 0.995 && h >= 0.995) return undefined
  if (!f) return { x, y, w, h }
  const paso = f.entera ? 1 : 2
  const alPaso = (n: number) => n - (n % paso)
  /** Dónde empieza y cuánto mide en un eje de `lado` px: el grafo lleva las partes con 4 decimales. */
  const eje = (desde: number, parte: number, lado: number) => {
    const largo = alPaso(lrint(lado * Number(parte.toFixed(4))))
    return [alPaso(Math.min(lrint(lado * Number(desde.toFixed(4))), lado - largo)) / lado, largo / lado]
  }
  const [px, pw] = eje(x, w, f.w)
  const [py, ph] = eje(y, h, f.h)
  return { x: px, y: py, w: pw, h: ph }
}

/**
 * El pedazo `[x, y, ancho, alto]` de una imagen de `vw`×`vh` que llena un cuadro de `w`×`h`, como lo encuadra el export:
 * primero su recorte (`crop`), en los píxeles de su fuente si se ve ella (`f`), luego lo que cabe al centro del cuadro lleno.
 */
export function encuadre(
  vw: number,
  vh: number,
  w: number,
  h: number,
  crop?: CropClip,
  f?: MedidaFuente
): [number, number, number, number] {
  const c = recorteDelExport(crop, f) ?? { x: 0, y: 0, w: 1, h: 1 }
  const [cw, ch] = [c.w * vw, c.h * vh]
  const k = Math.max(w / cw, h / ch)
  return [c.x * vw + (cw - w / k) / 2, c.y * vh + (ch - h / k) / 2, w / k, h / k]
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
  style: Pick<CSSStyleDeclaration, 'opacity' | 'transform' | 'filter' | 'zIndex' | 'maskImage'>
}

/** Un cuadro de una transición nueva para pintarlo entero: sus números y, de cada lado, su video, su tramo y el segundo
 *  de ese tramo. */
export type UnionCompuesta<V extends Video = Video> = {
  cuadro: CuadroTransicion
  sale: { v: V; seg?: SegProg; t: number }
  entra: { v: V; seg?: SegProg; t: number }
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
  /** Cuándo empezó el tramo que suena y, en una transición, el que entra: el reloj de las fotos, los congelados y la
   *  reversa (que no avanzan con el video). */
  segT0: number
  entraT0: number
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
  /** El volumen del sonido propio de un clip en el segundo `localT` de su tramo `seg` (volumen, mudo, fundidos). */
  gananciaClip(seg: SegProg, localT: number): number
  /**
   * La capa de imagen de `v`: con `src`, una foto quieta que tapa a su video, con su misma imagen (opacidad,
   * transformación, recorte, color, orden); `null`, se apaga y se ve el video.
   */
  imagen?(v: V, src: string | null): void
  /** El tamaño del video exportado, en px. */
  tamano: { ancho: number; alto: number }
  /**
   * El lienzo de la unión, encima de los dos videos: pinta el cuadro entero de una transición nueva, o se quita (`null`).
   * Se llama después de `visual`, que le da a cada video el recorte que este lienzo pinta.
   */
  componer(u: UnionCompuesta<V> | null): void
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
    entraT0: ahora,
    prep: '',
    antes: 0,
    deuda: 0
  }
}

/**
 * La vista previa en pausa en el segundo `t` de salida (entre 0 y `dur`): `pintar` enseña su fotograma y `avisar` le da
 * el segundo al reloj del Editor, que pinta el cabezal y del que sale la próxima flecha. En pausa nadie más se lo da:
 * sin el aviso, cada flecha salía del mismo segundo y caía en el mismo cuadro. Sin `avisar` cuando la orden viene del
 * propio Editor (un tramo para la tijera, la marca de corte), que ya puso su reloj donde quería.
 */
export function verEnPausa(t: number, dur: number, pintar: (t: number) => void, avisar?: (t: number) => void) {
  const s = clamp(t, 0, dur)
  pintar(s)
  avisar?.(s)
}

/** El fundido con que `unir.py` acaba todo clip que no lleva el suyo. */
const FUNDIDO_FINAL = 0.06

/** Un sonido de la línea con un solo volumen: dónde suena, sus fundidos y lo que se cruza con los de al lado (`entra`,
 *  `sale`), en segundos de salida. */
export type PiezaSonido = {
  en: number
  d: number
  volumen: number
  fadeIn: number
  fadeOut: number
  entra: number
  sale: number
}

/**
 * La ganancia de una pieza en el segundo `t` de salida: su volumen, sus fundidos (`afade`) y el cruce de sus uniones
 * (`acrossfade`), en línea recta. Es la única cuenta de la vista previa: la siguen el sonido propio de un clip
 * (`gananciaPropia`), su voz generada, las pistas de la línea (`sonidoExtra`) y el sonido al revés (`sonido-reves.ts`).
 */
export function gananciaDe(p: PiezaSonido, t: number): number {
  const x = clamp(t - p.en, 0, p.d)
  const rampa = (va: number, dura: number) => (dura > 0.01 ? clamp(va / dura, 0, 1) : 1)
  return p.volumen * rampa(x, p.fadeIn) * rampa(p.d - x, p.fadeOut) * rampa(x, p.entra) * rampa(p.d - x, p.sale)
}

/**
 * El sonido de un bloque que empieza en `en` y dura `d`, como pieza de `unir.py`: los fundidos del clip son los del
 * bloque entero, también si tiene tramos quitados dentro, y sin el de salida acaba en `FUNDIDO_FINAL`.
 */
function piezaDeBloque(en: number, d: number, a: Partial<AjusteClip> | undefined): PiezaSonido {
  const tope = Math.max(d - 0.05, 0)
  const fadeOut = Math.min(a?.fadeOut ?? 0, tope)
  return {
    en,
    d,
    volumen: clamp(a?.volumen ?? 1, 0, 2),
    fadeIn: Math.min(a?.fadeIn ?? 0, tope),
    fadeOut: fadeOut > 0.01 ? fadeOut : FUNDIDO_FINAL,
    entra: 0,
    sale: 0
  }
}

/** El sonido del bloque `i` en el montaje, con lo que se cruza con los bloques de al lado. */
export function piezaEnMontaje(
  { eff, S }: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  i: number,
  a: Partial<AjusteClip> | undefined
): PiezaSonido {
  return {
    ...piezaDeBloque(S[i], eff[i].d, a),
    entra: i > 0 ? S[i - 1] + eff[i - 1].d - S[i] : 0,
    sale: i + 1 < S.length ? S[i] + eff[i].d - S[i + 1] : 0
  }
}

/** La ganancia del sonido propio de un clip en el segundo `localT` de su tramo `seg`: la de su bloque en ese segundo, y 0
 *  si calla (mudo, separado o congelado). El cruce de una unión lo pone `mezcla`. */
export function gananciaPropia(
  seg: Pick<SegProg, 'd' | 'enBloque' | 'largo'>,
  a: Partial<AjusteClip> | undefined,
  localT: number
): number {
  if (!a || a.silencio || a.audioSeparado || a.congelarEn !== undefined) return 0
  return gananciaDe(piezaDeBloque(0, seg.largo ?? seg.d, a), (seg.enBloque ?? 0) + localT)
}

/** Lo que la vista previa sabe de un audio de la línea (música, sonido, importado o audio separado de un clip). */
export type AudioExtra = {
  inicio: number
  fin: number
  en: number
  volumen?: number
  silencio?: boolean
  fadeIn?: number
  fadeOut?: number
  ducking?: number
  origenClip?: string
  velocidad?: number
  /** La pieza de la que es un tramo (la voz de un bloque con cortes dentro): manda su volumen y sus fundidos. */
  pieza?: PiezaSonido
  /** Los segundos de su fuente que callan (`mudosDe`). */
  mudos?: [number, number][]
  reversa?: boolean
}

/** Un audio que suena por fuera de los dos videos: una pista de la línea o un tramo de voz generada. */
export type AudioDeLinea = AudioExtra & { id: string; src: string }

/** ¿Suena el audio del `<video>` de este clip? No en una escena con voz generada: su audio es el del clip de antes de la
 *  voz, y la voz la dan los tramos de `audiosDeVoz`. */
export const suenaSuVideo = (c: Pick<ClipRecorte, 'voz'> | undefined) => !c?.voz

const r3 = (n: number) => Math.round(n * 1000) / 1000

/** De dónde sale el audio de un clip, para su onda y su sonido: en una escena con voz generada, el MP4 de su voz (lo que
 *  suena en la previa y en el export), no el del clip. */
export const fuenteDeAudio = (c: Pick<ClipRecorte, 'voz' | 'ruta'>) => c.voz ?? c.ruta

/**
 * Lo que queda de una pieza de audio sin los pedazos `mudos` de su fuente: lo que calla se corta en el MP4 de la voz, así
 * da igual dónde esté la pista.
 */
export function sinMudos(
  p: Pick<AudioExtra, 'inicio' | 'fin' | 'en' | 'velocidad' | 'reversa'>,
  mudos: [number, number][]
): { inicio: number; fin: number; en: number }[] {
  const { inicio, fin } = p
  const quedan: [number, number][] = []
  let desde = inicio
  for (const [a, b] of [...mudos].sort((x, y) => x[0] - y[0])) {
    if (b <= desde || a >= fin) continue
    if (a > desde + 0.01) quedan.push([desde, a])
    desde = Math.max(desde, b)
  }
  if (fin > desde + 0.01) quedan.push([desde, fin])
  return quedan.map(([a, b]) => ({ inicio: r3(a), fin: r3(b), en: r3(enLinea(p, a, b)) }))
}

/** Los segundos del MP4 de la voz de `clip` que callan: los de sus líneas sin regenerar. */
export const mudosDe = (clip: string, lineas: Pick<LineaDeVoz, 'clip' | 'sinRegenerar' | 'inicio' | 'fin'>[]) =>
  lineas.filter((l) => l.clip === clip && l.sinRegenerar).map((l): [number, number] => [l.inicio, l.fin])

/**
 * Lo que suena de cada escena con voz generada en la previa, como en el export (`unir.py` usa
 * `revision/esc-NN-voz.mp4` en vez del clip): un audio por tramo de su audio enlazado (`piezasDeAudio`), del MP4 de la
 * voz y con el volumen, los fundidos y los cruces de su bloque (`pieza`), sin ducking (`origenClip`: es voz). Donde una
 * línea sigue sin regenerar no suena nada (`mudos`): el MP4 aún lleva la de antes. Separada o muda, la escena no suena
 * por aquí (su pista separada ya es la voz, y la calla `audiosSinLineasMudas`); una copia del clip tampoco, como en
 * `unir.py`. La de un clip al revés suena al revés, por `sonido-reves.ts`.
 */
export function audiosDeVoz(
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  ajustes: Record<string, Partial<AjusteClip> | undefined>,
  clips: Pick<ClipRecorte, 'nombre' | 'voz'>[],
  lineas: Pick<LineaDeVoz, 'clip' | 'sinRegenerar' | 'inicio' | 'fin'>[]
): AudioDeLinea[] {
  const voz = new Map(clips.filter((c) => c.voz).map((c) => [c.nombre, c.voz as string]))
  return piezasDeAudio(pos, ajustes).flatMap((p) => {
    const src = voz.get(p.nombre)
    const a = ajustes[p.nombre]
    if (!src || pos.eff[p.i].reversa || a?.silencio || a?.audioSeparado || (a?.volumen ?? 1) <= 0.001) return []
    return [
      {
        id: `voz:${p.nombre}:${p.i}:${p.j}`,
        src,
        inicio: p.inicio,
        fin: p.fin,
        en: p.en,
        volumen: a?.volumen ?? 1,
        velocidad: p.velocidad,
        origenClip: p.nombre,
        pieza: piezaEnMontaje(pos, p.i, a),
        mudos: mudosDe(p.nombre, lineas)
      }
    ]
  })
}

/**
 * Las pistas separadas de la voz de una escena (su `src` es la `voz` del clip de `origenClip`), con lo que callan sus
 * líneas sin regenerar (`mudos`): la misma regla que el audio enlazado (`audiosDeVoz`), así separar no cambia lo que se
 * oye. Las demás pistas, tal cual.
 */
export function audiosSinLineasMudas(
  audios: AudioDeLinea[],
  clips: Pick<ClipRecorte, 'nombre' | 'voz'>[],
  lineas: Pick<LineaDeVoz, 'clip' | 'sinRegenerar' | 'inicio' | 'fin'>[]
): AudioDeLinea[] {
  const voz = new Map(clips.filter((c) => c.voz).map((c) => [c.nombre, c.voz as string]))
  return audios.map((a) => {
    const mudos = a.origenClip && voz.get(a.origenClip) === a.src ? mudosDe(a.origenClip, lineas) : []
    return mudos.length ? { ...a, mudos } : a
  })
}

/** Lo que se oye de la voz al recorrer la línea en el segundo `t`: el archivo y su segundo, como al reproducir
 *  (`sonidoExtra`), o `null` si ahí no suena voz. */
export function vozAlRecorrer(
  audios: (AudioExtra & { src: string })[],
  t: number,
  total: number
): { src: string; srcT: number } | null {
  for (const a of audios) {
    const s = sonidoExtra(a, t, { total })
    if (s && s.ganancia > 0.001) return { src: a.src, srcT: r3(s.srcT) }
  }
  return null
}

/**
 * Lo que suena de un audio de la línea en el segundo `t` de salida, como lo mezcla `unir.py` (la cadena de los extras):
 * su tramo `inicio`–`fin` de la fuente desde `en`, a su `velocidad` (un audio separado de un clip a 2× avanza al
 * doble y dura la mitad; con `reversa`, de `fin` a `inicio`); sin `fin`, hasta el final del video; los fundidos
 * lineales, nunca de más del 90 % del tramo (con `pieza`, los de ella); nada en sus `mudos`; y nada desde `total`, el
 * final del video (`amix duration=first`), aunque el audio siga más allá. `durArchivo` es lo que dura el archivo, si ya
 * se sabe. `vozActiva`: suena voz (`vozEn` sobre `rangosDeVoz`),
 * y el audio baja lo que diga `factorDucking`, la regla compartida con el export. Devuelve el segundo de la fuente y la ganancia, o `null` si calla.
 */
export function sonidoExtra(
  a: AudioExtra,
  t: number,
  o: { total: number; durArchivo?: number; vozActiva?: boolean }
): { srcT: number; ganancia: number } | null {
  const vol = clamp(a.volumen ?? 1, 0, 2)
  if (a.silencio || vol <= 0.001 || t >= o.total) return null
  const vel = velocidadDe(a)
  const resto = o.durArchivo && o.durArchivo > a.inicio ? (o.durArchivo - a.inicio) / vel : Number.POSITIVE_INFINITY
  const d = a.fin > a.inicio ? durPista(a) : Math.min(o.total - a.en, resto)
  if (!(d > 0) || t < a.en || t >= a.en + d) return null
  const srcT = a.reversa ? a.fin - (t - a.en) * vel : a.inicio + (t - a.en) * vel
  if (a.mudos?.some(([x, y]) => srcT >= x && srcT < y)) return null
  const [fadeIn, fadeOut] = [Math.min(a.fadeIn ?? 0, d * 0.9), Math.min(a.fadeOut ?? 0, d * 0.9)]
  const pieza = a.pieza ?? { en: a.en, d, volumen: vol, fadeIn, fadeOut, entra: 0, sale: 0 }
  return { srcT, ganancia: gananciaDe(pieza, t) * factorDucking(a, !!o.vozActiva) }
}

/** El primer segundo de la fuente que suena en un tramo (una foto no tiene más que uno). */
export const inicioDe = (s: SegProg) =>
  s.imagen ? 0 : s.congelarEn !== undefined ? s.congelarEn : s.reversa ? s.fin - 0.04 : s.desde

/** Si el tramo corre con el reloj de la pantalla, no con su video: un congelado, una reversa o una foto. */
const quieto = (s: SegProg) => s.congelarEn !== undefined || s.reversa || !!s.imagen

/** Cambia el archivo de `v` solo si es otro: volver a poner el mismo `src` lo descarga y lo decodifica de nuevo. */
export function cargar(v: Video, src: string): boolean {
  if (v.getAttribute('src') === src) return false
  v.src = src
  return true
}

/**
 * Pone en `v` lo que muestra el tramo `seg`: una foto va a su capa de imagen (`Entorno.imagen`), con el video quieto
 * debajo; un video, a `v`, y la capa se apaga. `true` si `v` cambió de archivo (hay que esperar sus datos).
 */
export function ponerFuente<V extends Video>(env: Entorno<V>, v: V, seg: SegProg): boolean {
  if (seg.imagen) {
    env.imagen?.(v, seg.src)
    v.pause()
    return false
  }
  env.imagen?.(v, null)
  return cargar(v, seg.src)
}

/** El segundo de la fuente que se ve en el segundo `localOut` de un tramo. */
export function segundoDe(s: SegProg, localOut: number): number {
  if (s.imagen) return 0
  if (s.congelarEn !== undefined) return Math.max(0, s.congelarEn)
  const t = s.reversa ? s.fin - localOut * s.vel : s.desde + localOut * s.vel
  return clamp(t, s.desde, s.fin - 0.04)
}

/** Lo que se ve la mezcla de la unión de salida de un tramo, en segundos. */
export const duraUnion = (s: SegProg) => s.union ?? s.tr

/**
 * Lo que cambia en un programa, para el monitor: `tramos`, lo que suena de cada clip, `uniones`, cómo se juntan,
 * `movimiento`, sus keyframes, y `sentido`, cuáles van al revés. Con los mismos tramos y otra unión (su tipo, su duración
 * o sus ajustes), otros keyframes (una animación) u otro sentido, el cabezal se queda y se repinta su cuadro.
 */
export const huellasDe = (p: SegProg[]) => ({
  tramos: p.map((s) => `${s.desde}-${s.fin}`).join('|'),
  uniones: p.map((s) => JSON.stringify([s.tipo, s.tr, s.union, s.params])).join('|'),
  movimiento: JSON.stringify(p.map((s) => s.keyframes ?? [])),
  sentido: p.map((s) => +s.reversa).join('')
})

/** Lo que se ve en un segundo de la salida: el tramo `i` en su segundo `local` y, dentro de una unión, el que entra (el
 *  siguiente) en el suyo y el avance `pr` de la mezcla. */
export type CuadroEn = { i: number; local: number; entra?: { local: number; pr: number } }

/**
 * Qué se ve en el segundo `t` de la salida, para la pausa, el recorrido y arrancar ahí: lo mismo que pinta `paso` al
 * llegar. `salidas`: dónde empieza cada tramo. En el fundido mínimo de un corte (`CORTE_SUTIL`), lo que entra.
 */
export function cuadroEn(p: SegProg[], salidas: number[], t: number): CuadroEn | null {
  let i = p.findIndex((s, j) => t < salidas[j] + s.d)
  if (i < 0) i = p.length - 1
  while (i + 1 < p.length && salidas[i + 1] <= t) i++
  if (i < 0) return null
  const local = clamp(t - salidas[i], 0, p[i].d)
  const sale = p[i - 1]
  if (!sale || sale.tr <= CORTE_SUTIL || local >= duraUnion(sale)) return { i, local }
  return {
    i: i - 1,
    local: clamp(t - salidas[i - 1], 0, sale.d),
    entra: { local, pr: local / duraUnion(sale) }
  }
}

/** El segundo del tramo (en tiempo de salida) que pone `v`; `t0`, cuándo empezó (el que suena, si no se dice). */
export const localOutDe = (e: EstadoMotor, seg: SegProg, v: Video, ahora: number, t0 = e.segT0) =>
  clamp(transcurrido(seg, v, ahora, t0), 0, seg.d)

/** Lo mismo sin el tope del tramo: cuánto se pasó de su final (o le faltó) en el cuadro en que se releva. */
function transcurrido(seg: SegProg, v: Video, ahora: number, t0: number): number {
  return quieto(seg) ? (ahora - t0) / 1000 : (v.currentTime - seg.desde) / seg.vel
}

/** Una reversa no la reproduce el navegador: se busca cada cuadro. */
function seguirReversa(seg: SegProg, v: Video, localOut: number) {
  if (!seg.reversa || seg.congelarEn !== undefined) return
  const t = segundoDe(seg, localOut)
  if (Math.abs(v.currentTime - t) <= 0.05) return
  try {
    v.currentTime = t
  } catch {}
}

/** Deja `v` listo para poner `seg`: su velocidad, su imagen y su volumen. */
export function reponer<V extends Video>(env: Entorno<V>, v: V, gain = 1, seg?: SegProg, localOut = 0) {
  v.playbackRate = seg && !quieto(seg) ? seg.vel : 1
  env.lienzo(v, null)
  v.style.maskImage = ''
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

/**
 * El video que acaba de salir, o el que no se usa: en pausa, transparente, sin transformación ni máscara, y callado.
 * Con él se va el lienzo de su unión.
 */
export function retirar<V extends Video>(env: Entorno<V>, v: V) {
  v.pause()
  env.lienzo(v, null)
  env.componer(null)
  v.style.opacity = '0'
  v.style.transform = ''
  v.style.maskImage = ''
  env.ganancia(v, 0)
}

/** Quién va delante en una unión, como xfade: lo que entra se desliza o se abre encima de lo que sale; en `circleclose`
 *  lo que sale se cierra encima de lo que entra. */
export function apilarUnion(tipo: string, sale: Video, entra: Video) {
  if (tipo === 'circleclose') apilar(sale, entra)
  else apilar(entra, sale)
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
  ponerFuente(env, nxt, ns)
  if (!ns.imagen) nxt.currentTime = inicioDe(ns)
}

/** Pone en `nxt` el tramo `ns`, que entra ahora: si `precargar` ya lo dejó listo, no se toca. */
export function entrar<V extends Video>(e: EstadoMotor, env: Entorno<V>, nxt: V, ns: SegProg) {
  if (e.prep !== `${e.i + 1}|${ns.src}|${inicioDe(ns)}`) {
    ponerFuente(env, nxt, ns)
    if (!ns.imagen) nxt.currentTime = inicioDe(ns)
  }
  e.prep = ''
  nxt.playbackRate = quieto(ns) ? 1 : ns.vel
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
 * La máscara del video de encima en `circleopen`, `circleclose` y `radial` (`mask-image`), como xfade (`vf_xfade.c`,
 * con `progress = 1 − pr`): lo de encima se ve con alfa `1 − smoothstep(t − t0)` en un borde de ancho 1. En los círculos,
 * `t` es la distancia al centro en medias diagonales (`hypot(x − W/2, y − H/2)/hypot(W/2, H/2)`, el radio
 * `farthest-corner`); en `circleopen` lo que entra, encima, tiene `t0 = 3·pr − 1,5`, y en `circleclose` lo que sale,
 * encima, `t0 = 1,5 − 3·pr`: un borde muy suave que cruza todo el cuadro. En `radial`, `t` es el ángulo desde arriba en
 * horario (el de `conic-gradient`; xfade mide `atan2(x − W/2, y − H/2)`, que es `π − t`) y lo que entra, encima, tiene
 * `t0 = π − 1 − (0,5 − pr)·2,5π`: un barrido en giro con un borde de un radián. La rampa va en `TRAMOS` paradas rectas
 * (se aparta menos de 1/255 de la curva) y solo las que caen en el cuadro. `''`: esa transición no lleva máscara.
 */
export function mascaraBorde(tipo: string, pr: number): string {
  const p = clamp(pr, 0, 1)
  const [forma, t0, max, escala, unidad] =
    tipo === 'circleopen'
      ? ['radial-gradient(circle farthest-corner at 50% 50%', 3 * p - 1.5, 1, 100, '%']
      : tipo === 'circleclose'
        ? ['radial-gradient(circle farthest-corner at 50% 50%', 1.5 - 3 * p, 1, 100, '%']
        : tipo === 'radial'
          ? [
              'conic-gradient(from 0deg at 50% 50%',
              Math.PI - 1 - (0.5 - p) * 2.5 * Math.PI,
              2 * Math.PI,
              180 / Math.PI,
              'deg'
            ]
          : ['', 0, 0, 0, '']
  if (!forma) return ''
  const alfa = (t: number) => 1 - suave(t0, t0 + 1, t)
  const ts = [0, max]
  for (let k = 0; k <= TRAMOS; k++) {
    const t = t0 + k / TRAMOS
    if (t > 0 && t < max) ts.push(t)
  }
  ts.sort((x, y) => x - y)
  // La máscara solo usa el alfa: cada parada es negro mezclado con transparente en esa parte.
  const parada = (t: number) =>
    `color-mix(in srgb, black ${(alfa(t) * 100).toFixed(2)}%, transparent) ${(t * escala).toFixed(3)}${unidad}`
  return `${forma}, ${ts.map(parada).join(', ')})`
}

/** En cuántos tramos rectos va la rampa de `mascaraBorde`. */
const TRAMOS = 16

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
  // Las nuevas se pintan enteras en el lienzo de la unión, con los números del export.
  const cuadro = cuadroTransicion(tipo, segA?.params, pr, env.tamano.ancho, env.tamano.alto)
  if (!cuadro) env.componer(null)
  if (cuadro) {
    // Los dos videos, debajo del lienzo, no se ven: nada que dibujar dos veces. Y el lienzo, después de su imagen: pinta
    // su recorte, y en la primera visita en pausa cada video aún llevaba el del tramo que enseñaba antes.
    visual(a, segA, tA, 0)
    visual(b, segB, tB, 0)
    env.componer({ cuadro, sale: { v: a, seg: segA, t: tA }, entra: { v: b, seg: segB, t: tB } })
    // En `slide*` los dos se corren juntos y enteros, pegados: lo que sale se va del todo mientras lo que entra llega.
  } else if (tipo === 'slideleft') {
    visual(a, segA, tA, 1, `translateX(${-pr * 100}%)`)
    visual(b, segB, tB, 1, `translateX(${(1 - pr) * 100}%)`)
  } else if (tipo === 'slideright') {
    visual(a, segA, tA, 1, `translateX(${pr * 100}%)`)
    visual(b, segB, tB, 1, `translateX(${-(1 - pr) * 100}%)`)
  } else if (tipo === 'slideup') {
    visual(a, segA, tA, 1, `translateY(${-pr * 100}%)`)
    visual(b, segB, tB, 1, `translateY(${(1 - pr) * 100}%)`)
  } else if (tipo === 'slidedown') {
    visual(a, segA, tA, 1, `translateY(${pr * 100}%)`)
    visual(b, segB, tB, 1, `translateY(${-(1 - pr) * 100}%)`)
  } else if (tipo === 'dissolve' || tipo === 'circleopen' || tipo === 'circleclose' || tipo === 'radial') {
    // Los dos enteros: el de encima deja ver el de debajo por su lienzo (`dissolve`: cada píxel exportado es entero de
    // uno o del otro) o por su máscara (`circle*`, `radial`: el borde suave, abajo).
    visual(a, segA, tA, 1)
    visual(b, segB, tB, 1)
  } else {
    // Los fundidos (y `pixelize`, que funde los dos en mosaico): `b` va encima, así que `b` pesa su opacidad y `a`,
    // debajo, la suya por lo que deja ver `b`; el resto es el fondo.
    const [wA, wB] = pesos(tipo, pr)
    visual(a, segA, tA, wB < 1 ? wA / (1 - wB) : 0)
    visual(b, segB, tB, wB)
  }
  // `circle*` y `radial`: el de encima, opaco, se ve por la máscara de su borde suave (`mascaraBorde`); el de debajo,
  // entero. Así el navegador pinta `mix` de xfade en cada píxel.
  const mascara = mascaraBorde(tipo, pr)
  a.style.maskImage = tipo === 'circleclose' ? mascara : ''
  b.style.maskImage = tipo === 'circleclose' ? '' : mascara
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
  const localCur = localOutDe(e, seg, cur, ahora)
  seguirReversa(seg, cur, localCur)
  // Medio cuadro de pantalla: cada unión cae en el cuadro más cercano a su hora, ni el anterior ni el siguiente.
  const medio = e.antes ? clamp((ahora - e.antes) / 2000, 0, 0.025) : 0
  e.antes = ahora
  if (!e.blend) {
    precargar(e, p, env)
    env.visual(cur, seg, localCur, 1)
    env.ganancia(cur, env.gananciaClip(seg, localCur))
    // El tramo acaba en su segundo `d` de salida (o al acabarse su video), y su unión empieza `tr` antes, como en
    // `unir.py`: si el relevo se adelanta, cada unión se come un trozo y la vista previa se adelanta al MP4.
    const restan = seg.d - localCur - medio - e.deuda
    const acabo = restan <= 0 || (!quieto(seg) && cur.ended)
    const ns = p[e.i + 1]
    const nxt = env[otro(e.cur)]
    if (ns && seg.tr > 0 && (acabo || restan <= seg.tr)) {
      pagar(e, transcurrido(seg, cur, ahora, e.segT0) - (seg.d - seg.tr))
      entrar(e, env, nxt, ns)
      reponer(env, nxt, 0, ns, 0)
      e.entraT0 = ahora
      if (!quieto(ns)) void nxt.play().catch(() => {})
      apilarUnion(seg.tipo, cur, nxt)
      e.blend = true
      e.t0 = ahora
      e.dur = duraUnion(seg) * 1000
      e.tipo = seg.tipo
      // Y este mismo cuadro ya es el primero de la mezcla (abajo), no uno con lo que entra encima y entero.
    } else if (acabo) {
      if (!ns) return 'fin'
      pagar(e, transcurrido(seg, cur, ahora, e.segT0) - seg.d)
      entrar(e, env, nxt, ns)
      reponer(env, nxt, env.gananciaClip(ns, 0), ns, 0)
      e.segT0 = ahora
      if (!quieto(ns)) void nxt.play().catch(() => {})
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
  const gCur = env.gananciaClip(seg, localCur)
  const localNxt = ns ? localOutDe(e, ns, nxt, ahora, e.entraT0) : 0
  if (ns) seguirReversa(ns, nxt, localNxt)
  const gNxt = ns ? env.gananciaClip(ns, localNxt) : 0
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
    e.segT0 = e.entraT0
    e.blend = false
  }
  return 'sigue'
}

/**
 * Empieza a reproducir en el segundo `desde` de la salida, a la hora `ahora`: pone su tramo en `a` y, si cae dentro de una
 * unión, el que entra en `b`, y la mezcla sigue desde ahí. `salidas`: dónde empieza cada tramo. `null` sin nada que ver.
 */
export function arrancar<V extends Video>(
  env: Entorno<V>,
  p: SegProg[],
  salidas: number[],
  desde: number,
  ahora: number
): EstadoMotor | null {
  const c = cuadroEn(p, salidas, desde)
  if (!c) return null
  const seg = p[c.i]
  const e = estadoInicial(c.i, ahora - c.local * 1000)
  const poner = (v: V, s: SegProg, local: number, gain: number) => {
    ponerFuente(env, v, s)
    if (!s.imagen) v.currentTime = segundoDe(s, local)
    reponer(env, v, gain, s, local)
    if (quieto(s)) v.pause()
    else void v.play().catch(() => {})
  }
  solo(env, env.a)
  poner(env.a, seg, c.local, env.gananciaClip(seg, c.local))
  if (!c.entra) return e
  const { local, pr } = c.entra
  poner(env.b, p[c.i + 1], local, 0)
  apilarUnion(seg.tipo, env.a, env.b)
  e.entraT0 = ahora - local * 1000
  e.blend = true
  e.dur = duraUnion(seg) * 1000
  e.t0 = ahora - pr * e.dur
  e.tipo = seg.tipo
  return e
}

/* ---------- Armar a mano (Spec 15.I) ---------- */

/** Lo que mide el servidor de un video importado (`MedioImportado`): su tamaño y sus cuadros por segundo. */
export type MedidaVideo = { ancho?: number; alto?: number; fps?: number }

/** Un cabezal a menos de esto de una unión entra en ella: no parte un clip para dejar un pedazo que no se ve. */
const EN_UNION = 0.05

/**
 * La fuente declarada de un video o una foto que entra en la pista principal, y lo que dura en ella (`hasta`): una foto,
 * lo mismo que «Pasar a video» (`SEGUNDOS_VIDEO.porDefecto`, por `hastaAlInsertar`); un video, su largo entero.
 * `usados`: los ids que ya hay, que la nueva no repite; `nombre`: el que se enseña, si no es el de su archivo (una foto
 * de «Mis imágenes»). `hasta` falta si un video no tiene largo (no entra).
 */
export function fuenteAlInsertar(
  m: { tipo: TipoFuente; src: string; duracion: number },
  usados: Iterable<string>,
  nombre?: string
): { fuente: FuenteDeclarada; hasta: number | undefined } {
  return {
    fuente: { id: idDeFuenteNueva(m.tipo, usados), ruta: m.src, tipo: m.tipo, ...(nombre ? { nombre } : {}) },
    hasta: hastaAlInsertar(m.tipo, m.tipo === 'video' ? m.duracion : undefined)
  }
}

/** Los ajustes de un clip como los guarda el Editor: todos los que trae del servidor, menos lo que no es un ajuste. Así
 *  abrir y guardar no pierde ninguno. */
export function ajusteDeClip(c: ClipRecorte): AjusteClip {
  const { nombre: _n, ruta: _r, duracion: _d, tipo: _t, mtime: _m, finAuto: _f, voz: _v, ...ajuste } = c
  return { ...ajusteBase(), ...ajuste }
}

/**
 * Inserta en el segundo `t` de la línea la pieza `pieza` (una fuente nueva de la pista principal, con lo que dura),
 * como «insertar en el cabezal» de un editor de video: el clip que está debajo se parte ahí y la pieza entra en medio;
 * lo que sigue se corre lo que ella dura. Su segunda mitad es una copia del clip (`fuente`) desde ese segundo de su
 * fuente, con lo que le quedaba (sus cortes, su transición de salida, su fundido y sus animaciones de salida; las de
 * inicio se quedan en la primera, y los keyframes sueltos, en las dos). En una unión, o a un pelo de
 * ella, no parte nada; después del final, va al final. Un congelado o una reversa no se parten: la pieza va detrás.
 * `clips` son las fuentes de la línea sin la pieza. Devuelve los ajustes y el orden nuevos.
 */
export function insertarEnLinea(
  clips: ClipRecorte[],
  ed: { ajustes: Record<string, AjusteClip>; orden: string[] },
  pieza: { id: string; hasta: number },
  t: number
): { ajustes: Record<string, AjusteClip>; orden: string[] } {
  const base = clips.filter((c) => c.nombre !== pieza.id)
  const pos = calcularPosiciones(base, ed.ajustes, ed.orden)
  const orden = clipsActivos(base, ed.ajustes, ed.orden).map((c) => c.nombre)
  const ajustes: Record<string, AjusteClip> = { ...ed.ajustes, [pieza.id]: { ...ajusteBase(), hasta: pieza.hasta } }
  const poner = (lugar: number, siguen: string[] = []) => ({
    ajustes,
    orden: [...orden.slice(0, lugar), pieza.id, ...siguen, ...orden.slice(lugar)]
  })
  const i = pos.eff.findIndex((e, j) => t < pos.S[j] + e.d - EN_UNION)
  if (i < 0) return poner(orden.length)
  const e = pos.eff[i]
  const nombre = e.c.nombre
  const lugar = orden.indexOf(nombre)
  const alEmpezar = t <= pos.S[i] + EN_UNION
  if (alEmpezar && e.primero) return poner(lugar)
  if (e.reversa || e.congelarEn !== undefined) return poner(lugar + 1)
  // El segundo de su fuente donde se parte: el del cabezal, o el de su corte si el cabezal cae en él.
  const s = Math.round((alEmpezar ? e.segs[0][0] : fuenteEn(e.segs, (t - pos.S[i]) * e.vel)) * 100) / 100
  const aj = ed.ajustes[nombre] ?? ajusteDeClip(e.c)
  const fuente = aj.fuente ?? nombre
  let k = 1
  while (ajustes[`${fuente}~p${k}`] || base.some((c) => c.nombre === `${fuente}~p${k}`)) k++
  const copia = `${fuente}~p${k}`
  const { transicionDur: _td, transicionParams: _tp, ...sinSalida } = aj
  const mitad = (primera: boolean) =>
    aj.keyframes ? { keyframes: keyframesDeBloque(aj.keyframes, primera, !primera) } : {}
  ajustes[nombre] = {
    ...sinSalida,
    ...mitad(true),
    hasta: s,
    cortes: (aj.cortes ?? []).filter((c) => c.t < s - 0.01),
    transicion: '',
    fadeOut: 0
  }
  // La segunda mitad: su audio ya suena en la pista separada (que no se corre), así que la copia va muda.
  ajustes[copia] = {
    ...aj,
    ...mitad(false),
    fuente,
    desde: s,
    cortes: (aj.cortes ?? []).filter((c) => c.t > s + 0.01),
    fadeIn: 0,
    audioSeparado: false,
    silencio: aj.silencio || aj.audioSeparado
  }
  return poner(lugar + 1, [copia])
}

/** Los cuadros por segundo del export (`FpsExport`) más cercanos a los de un video. */
const FPS_EXPORT: FpsExport[] = [24, 30, 60]

/**
 * El formato de un proyecto que se arma a mano al entrar su primer video: su forma (vertical, horizontal o cuadrado),
 * la resolución de su lado corto y sus cuadros por segundo, los del export más cercanos. Lo demás del export se queda.
 * `undefined` si no cambia: sin medida (una foto: manda el formato elegido al crear el proyecto) o si ya hay un video en
 * la línea (`clips`: las fuentes sin la nueva). Se puede cambiar después, en «Exportar».
 */
export function formatoAlInsertar(
  clips: Pick<ClipRecorte, 'tipo'>[],
  medida: MedidaVideo | undefined,
  actual: { formato?: FormatoVideo; exportar?: ExportPreset }
): { formato: FormatoVideo; exportar: ExportPreset } | undefined {
  const { ancho = 0, alto = 0, fps } = medida ?? {}
  if (!(ancho > 0 && alto > 0) || clips.some((c) => c.tipo !== 'imagen')) return undefined
  const forma = ancho / alto
  const formato: FormatoVideo = Math.abs(forma - 1) < 0.05 ? 'cuadrado' : forma > 1 ? 'horizontal' : 'vertical'
  const corto = Math.min(ancho, alto)
  const resolucion: ResolucionExport = corto <= 720 ? '720p' : corto <= 1080 ? '1080p' : corto <= 1440 ? '1440p' : '4k'
  const cuadros =
    fps && fps > 0
      ? FPS_EXPORT.reduce((mejor, f) => (Math.abs(f - fps) < Math.abs(mejor - fps) ? f : mejor))
      : undefined
  return { formato, exportar: { ...actual.exportar, resolucion, ...(cuadros ? { fps: cuadros } : {}) } }
}

/** Un video o una foto del proyecto, como lo lista la pestaña Proyecto del panel Medios: se vuelve a poner con «+». */
export type MedioDeProyecto = { tipo: TipoFuente; src: string; nombre: string; duracion: number }

/**
 * Los videos y fotos que el proyecto declara (`fuentes`), uno por archivo y en su orden: borrar su clip de la línea no
 * los quita (la fuente sigue declarada), así que de aquí se vuelven a poner. `clips`: las fuentes medidas de la línea,
 * de donde sale lo que dura un video (0 si no se sabe). Sin un `nombre` declarado, el del archivo sin su extensión.
 */
export function mediosDelProyecto(
  fuentes: FuenteDeclarada[] | undefined,
  clips: Pick<ClipRecorte, 'nombre' | 'duracion'>[]
): MedioDeProyecto[] {
  const out: MedioDeProyecto[] = []
  for (const f of fuentes ?? []) {
    if (out.some((m) => m.src === f.ruta)) continue
    const suyas = (fuentes ?? []).filter((g) => g.ruta === f.ruta)
    const largos = suyas.map((g) => clips.find((c) => c.nombre === g.id)?.duracion ?? 0)
    out.push({
      tipo: f.tipo,
      src: f.ruta,
      nombre: suyas.find((g) => g.nombre)?.nombre ?? f.ruta.slice(f.ruta.lastIndexOf('/') + 1).replace(/\.[^.]+$/, ''),
      duracion: f.tipo === 'video' ? Math.max(0, ...largos) : 0
    })
  }
  return out
}

/** Si no hay nada que exportar: ningún tramo en la pista principal, audio, texto ni imagen encima. */
export const lineaVacia = (prog: unknown[], audios: unknown[], textos: unknown[], imagenes: unknown[] = []) =>
  !prog.length && !audios.length && !textos.length && !imagenes.length

/** Un píxel negro. */
const NEGRO = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAAAAACwAAAAAAQABAAACAkQBADs='

/** Lo que dura el Editor: la pista principal (`total`) o, si no hay y sí imágenes encima, lo que dura el export. */
export const largoConImagenes = (total: number, doc: Parameters<typeof largoDelProyecto>[1]) =>
  doc.imagenes?.length ? largoDelProyecto(total, doc) : total

/**
 * El programa de un proyecto sin pista principal: un fondo negro de `largo` segundos, como el que arma `unir.py`, para
 * que haya un reloj con el que ver las imágenes encima (Spec 15.J2). Con algún tramo, el mismo programa.
 */
export const conFondo = (prog: SegProg[], largo: number): SegProg[] =>
  prog.length || largo <= 0
    ? prog
    : [
        {
          clipNombre: '',
          src: NEGRO,
          desde: 0,
          fin: largo,
          d: largo,
          vel: 1,
          reversa: false,
          tipo: '',
          tr: 0,
          imagen: true
        }
      ]

/** Lo que el inspector ofrece para un clip: una foto es siempre la misma y no suena, así que no tiene velocidad, reversa,
 *  congelado ni audio (volumen, fundidos, desfase, silenciar y separar). */
export function controlesDeClip(tipo: TipoFuente | undefined) {
  const video = tipo !== 'imagen'
  return { velocidad: video, reversa: video, congelar: video, audio: video, duplicar: true }
}

/** El nombre de un clip en la línea: una copia (duplicado, congelado o la segunda mitad de un corte) se llama como su
 *  fuente, no por su id (`video-1~p1`). Solo para enseñarlo: cambia con el idioma. */
export function nombreDeClip(nombre: string, ajustes: Record<string, Pick<AjusteClip, 'fuente'>>): string {
  const fuente = ajustes[nombre]?.fuente
  return fuente ? textos('linea').copia(fuente) : nombre
}

/** El nombre de un audio en la línea: el de un clip, enlazado o separado («Audio <clip>»), dice el que lleva su clip en la
 *  fila Video (`nombreDeClip`); los demás, el suyo. */
export function nombreDeAudio(
  a: { nombre: string; origenClip?: string },
  ajustes: Record<string, Pick<AjusteClip, 'fuente'>>
): string {
  const clip = a.origenClip
  return clip ? a.nombre.replace(clip, () => nombreDeClip(clip, ajustes)) : a.nombre
}
