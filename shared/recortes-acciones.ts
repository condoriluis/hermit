/**
 * Acciones tipadas e idempotentes para controlar el editor de clips (F6: API HTTP y MCP `editor`).
 * Comparte exactamente las mismas reglas de normalización/serialización que la UI (`shared/recortes.ts`).
 */
import { clamp } from './formato.ts'
import {
  ANIMACIONES_CLIP,
  anclarSubtitulo,
  audioAlInsertar,
  ajusteBase,
  ajusteDe,
  animacionesQueChocan,
  aplicarAnimacion,
  archivoDelHueco,
  calcularPosiciones,
  clipsActivos,
  CURVAS_ANIM,
  duracionAlElegir,
  duracionesDe,
  duracionTransicion,
  EXT_IMAGEN,
  EXT_VIDEO,
  fuentesDelDoc,
  largoDeAnimacion,
  quitarAnimacion,
  retemporizarAnimacion,
  hastaAlInsertar,
  type ImagenEncima,
  idDeFuenteNueva,
  MIN_IMAGEN,
  normalizarFuentes,
  normalizarImagenes,
  normalizarKeyframesImagen,
  normalizarMaterial,
  RANGOS_IMAGEN,
  RANGOS_KEYFRAME,
  rutaDeFuente,
  TOPE_IMAGENES,
  topeDeFuente,
  editarLineaVoz,
  durPista,
  limpiarAjuste,
  limpiarAudio,
  normalizarAudios,
  normalizarEstiloSubtitulo,
  normalizarExport,
  normalizarFormato,
  normalizarOrden,
  normalizarParamsTransicion,
  normalizarRecortes,
  normalizarSoloAudio,
  normalizarSubtitulos,
  normalizarTextos,
  PARAMS_TRANSICION,
  partirSubtitulos,
  piezasDeAudio,
  serializarRecortes,
  TRANSICIONES,
  TRANSICIONES_MENU,
  velocidadDe,
  type AjusteClip,
  type AnimacionTexto,
  type ClipRecorte,
  type EstadoPista,
  type EstadoPistaAudio,
  type EstiloSubtitulo,
  type ExportPreset,
  type FormatoAudio,
  type FormatoVideo,
  type FuenteDeclarada,
  type GrupoAnimacion,
  type KeyframeTransform,
  type MaterialCambiado,
  type OverlayTexto,
  type ParamsTransicion,
  type PedidoAudio,
  type PistaAudio,
  type PlantillaTexto,
  type Quita,
  type RecortesDoc,
  type ResultadoPosiciones,
  type SubtituloItem,
  type VocesProyecto
} from './recortes.ts'
import {
  DURACION_EFECTO,
  type EfectoEncima,
  esTipoEfecto,
  FILA_MAX_EFECTO,
  MIN_EFECTO,
  normalizarEfectos,
  PARAMS_EFECTO,
  type ParamsEfecto,
  TIPOS_EFECTO,
  type TipoEfecto,
  TOPE_EFECTOS,
  valeParam
} from './efectos.ts'
import { SEGUNDOS_VIDEO } from './imagen-video.ts'
import type { ParamsAnim } from './subtitulos.ts'
import { es } from './textos/editor/es.ts'

export { fuentesDelDoc }

export type AccionTimeline =
  | {
      idempotencyKey?: string
      tipo: 'split'
      clipId: string
      /** Segundo de corte (en la fuente del clip por defecto, o de salida si `enSalida: true`). */
      t: number
      enSalida?: boolean
      transicion?: string
      transicionDur?: number
      /** Los ajustes de la transición que cambian; lo demás queda. */
      transicionParams?: ParamsTransicion
    }
  | {
      idempotencyKey?: string
      tipo: 'trim'
      clipId?: string
      /** Una imagen encima (Spec 15.J1): `desde` y `hasta` son sus bordes, en segundos de salida. */
      imagenId?: string
      /** Un efecto encima (Spec 15.K1): sus bordes, igual. */
      efectoId?: string
      desde?: number
      hasta?: number
      quitar?: [number, number]
    }
  | {
      idempotencyKey?: string
      tipo: 'move'
      clipId?: string
      indice?: number
      audioOffset?: number
      audioId?: string
      en?: number
      inicio?: number
      fin?: number
      textoId?: string
      /** Una imagen o un efecto encima: `desde` lo lleva a ese segundo, con lo que dura. */
      imagenId?: string
      efectoId?: string
      desde?: number
      hasta?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'delete'
      clipId?: string
      corteEn?: number
      audioId?: string
      textoId?: string
      imagenId?: string
      efectoId?: string
      ripple?: boolean
    }
  | {
      idempotencyKey?: string
      tipo: 'duplicate'
      clipId: string
      nuevoId?: string
      congelarEn?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'reorder'
      orden: string[]
    }
  | {
      idempotencyKey?: string
      tipo: 'detachAudio'
      clipId: string
      separar?: boolean
      audioId?: string
    }
  | {
      idempotencyKey?: string
      tipo: 'setVolume'
      clipId?: string
      audioId?: string
      volumen?: number
      silencio?: boolean
      ducking?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'setFade'
      clipId?: string
      audioId?: string
      fadeIn?: number
      fadeOut?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'setTransition'
      clipId: string
      transicion: string
      transicionDur?: number
      /** Los ajustes de la transición que cambian; lo demás queda. */
      transicionParams?: ParamsTransicion
      corteEn?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'setSpeed'
      clipId: string
      velocidad?: number
      reversa?: boolean
    }
  | {
      idempotencyKey?: string
      tipo: 'addText'
      id?: string
      texto: string
      desde: number
      hasta: number
      plantilla?: PlantillaTexto
      animacion?: AnimacionTexto
      /** Lo que cambia de la animación (Spec 22.C2), con el mismo normalizador que el Editor. */
      anim?: ParamsAnim
      x?: number
      y?: number
      escala?: number
      color?: string
      fondo?: string
    }
  | {
      idempotencyKey?: string
      tipo: 'setKeyframes'
      clipId?: string
      /** Una imagen encima: sus keyframes van en segundos desde que aparece, sin los de color. */
      imagenId?: string
      keyframes: KeyframeTransform[]
    }
  | {
      idempotencyKey?: string
      tipo: 'setAnimation'
      clipId: string
      animacion: GrupoAnimacion
      /** Lo que dura, en segundos: de 0,1 a lo que dura el bloque donde suena. Sin ella, la suya o la que ya tenía. */
      dur?: number
      /** Quita la animación en vez de ponerla. */
      quitar?: boolean
    }
  | {
      idempotencyKey?: string
      tipo: 'render'
      formato?: FormatoVideo
      exportar?: ExportPreset
      /** Solo el audio (Spec 15.L), en WAV o M4A: la mezcla entera o, con `audioId`, ese audio de la línea. */
      soloAudio?: FormatoAudio
      audioId?: string
    }
  | {
      idempotencyKey?: string
      tipo: 'setCover'
      /** Una imagen dentro de la carpeta del proyecto (relativa a ella o absoluta): pasa a ser la portada. */
      archivo: string
    }
  | {
      idempotencyKey?: string
      tipo: 'setVoiceLine'
      /** La escena con voz generada (`voces/<clip>.json`) y el número de su línea, desde 0. */
      clip: string
      indice: number
      texto?: string
      /** Un personaje del elenco (`voces/personajes.json`). */
      quien?: string
    }
  | {
      idempotencyKey?: string
      tipo: 'regenVoiceLine'
      clip: string
      indice: number
    }
  | {
      idempotencyKey?: string
      tipo: 'addMedia'
      /** Un video o una imagen de la pista principal (una fuente declarada, Spec 15.H), un audio, o una imagen encima
       *  del video (Spec 15.J1). */
      medio: 'video' | 'imagen' | 'audio' | 'imagenSuperpuesta'
      /** El archivo, dentro de la carpeta del proyecto: relativo a ella (el servidor pasa a relativa una absoluta). */
      ruta: string
      /** Video o imagen: su lugar en la pista principal (desde 0). Sin él ni `en`, al final. */
      indice?: number
      /** Video o imagen: entra en la unión que empieza en ese segundo o después. Audio o imagen encima: desde
       *  dónde suena o se ve (0 sin él). */
      en?: number
      /** Lo que dura: una imagen (también encima), `SEGUNDOS_VIDEO.porDefecto` sin ella; un video o un audio, su largo entero. */
      duracion?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'setSubtitles'
      /** La pista entera, en segundos de salida; cada línea se ancla al clip que tiene debajo. `[]`: sin subtítulos. */
      subtitulos: { texto: string; inicio: number; fin: number }[]
    }
  | {
      idempotencyKey?: string
      tipo: 'setSubtitleStyle'
      /** Lo que cambia del estilo; lo demás queda. */
      estilo: EstiloSubtitulo
    }
  | ({ idempotencyKey?: string; tipo: 'setImage'; imagenId: string } & AjusteImagen)
  | {
      idempotencyKey?: string
      tipo: 'addEffect'
      /** Qué efecto (Spec 15.K1): `tipo` ya es el de la acción. */
      efecto: TipoEfecto
      /** En segundos de salida: desde 0 y lo que dura por defecto (`DURACION_EFECTO`) si no se dicen. */
      desde?: number
      hasta?: number
      params?: ParamsEfecto
      fila?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'setEffect'
      efectoId: string
      /** Solo los ajustes que cambian; los demás quedan. */
      params?: ParamsEfecto
      fila?: number
    }

/** Lo que `setImage` cambia de una imagen encima; lo demás queda. `alto: null` le devuelve la proporción de su archivo. */
export type AjusteImagen = Partial<Record<Exclude<keyof typeof RANGOS_IMAGEN, 'alto'>, number>> & {
  alto?: number | null
}

export const TIPOS_ACCION = new Set<string>([
  'split',
  'trim',
  'move',
  'delete',
  'duplicate',
  'reorder',
  'detachAudio',
  'setVolume',
  'setFade',
  'setTransition',
  'setSpeed',
  'addText',
  'setKeyframes',
  'setAnimation',
  'render',
  'setCover',
  'setVoiceLine',
  'regenVoiceLine',
  'addMedia',
  'setSubtitles',
  'setSubtitleStyle',
  'setImage',
  'addEffect',
  'setEffect'
])

export type EstadoTimelineMutable = {
  clipsBase: ClipRecorte[]
  doc: RecortesDoc
  /** La voz generada del proyecto (`voces/*.json`), si tiene: la cambian `setVoiceLine` y `regenVoiceLine`. */
  voces?: VocesProyecto
  /** Lo que dura cada video y audio que nombra un `addMedia`, por su `ruta`: lo mide el servidor antes del lote. */
  largos?: Record<string, number>
}

/** Lo que pide un `render`: el MP4 con su formato y su preset, o solo su audio (`PedidoAudio`, Spec 15.L). */
export type PedidoRender = { formato?: FormatoVideo; exportar?: ExportPreset } & Partial<PedidoAudio>

export type ResultadoAccion = {
  doc: RecortesDoc
  cambiado: boolean
  detalle: string
  render?: PedidoRender
  /** `setCover`: la imagen que el servidor escala a la portada (no vive en `recortes.json`). */
  portada?: string
  /** `setVoiceLine`: la voz como queda (el servidor la escribe en `voces/`, fuera de `recortes.json`). */
  voces?: VocesProyecto
  /** `regenVoiceLine`: la línea que el servidor regenera (`voz_tts.py linea`). */
  regenerarVoz?: { clip: string; indice: number }
  /** `addMedia` y `addEffect`: el id de lo que añadió (la fuente, el audio, la imagen o el efecto encima), para las
   *  acciones que siguen. */
  id?: string
}

/** Las imágenes que pueden ser portada: las que FFmpeg abre y `PORTADA.md` usa. */
export const EXT_PORTADA = ['.png', '.jpg', '.jpeg', '.webp']

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN)
const round2 = (v: number) => Math.round(v * 100) / 100

function asegurarClip(
  id: string,
  ajustes: Record<string, AjusteClip>,
  basePorNombre: Map<string, ClipRecorte>
): { clipBase: ClipRecorte; ajuste: AjusteClip } {
  const real = basePorNombre.get(id)
  if (real) {
    return { clipBase: real, ajuste: { ...ajusteBase(), ...(ajustes[id] ?? {}) } }
  }
  const copia = ajustes[id]
  const orig = copia?.fuente ? basePorNombre.get(copia.fuente) : undefined
  if (!orig || !copia) {
    throw new Error(`No existe el clip «${id}».`)
  }
  return { clipBase: orig, ajuste: { ...ajusteBase(), ...copia } }
}

function guardarSnapshot(
  clipsBase: ClipRecorte[],
  ajustes: Record<string, AjusteClip>,
  orden: string[],
  audios: PistaAudio[],
  extras: {
    textos?: OverlayTexto[]
    imagenes?: ImagenEncima[]
    efectos?: EfectoEncima[]
    subtitulos?: SubtituloItem[]
    subEstilo?: EstiloSubtitulo
    formato?: FormatoVideo
    exportar?: ExportPreset
    pistaVideo?: EstadoPista
    pistaAudio?: EstadoPista
    audioPistas?: Record<string, EstadoPistaAudio>
    fuentes?: FuenteDeclarada[]
  }
): RecortesDoc {
  const nombres = new Set(clipsBase.map((c) => c.nombre))
  return serializarRecortes(ajustes, nombres, audios, orden, extras)
}

/** Lo que tiene un estado del Editor con filas de texto y de subtítulos (la foto del deshacer, un documento). */
export type ConCapas = { textos?: OverlayTexto[]; subtitulos?: SubtituloItem[] }
/** Un cambio a una capa editable del estilo: sus palabras (`textos`, una por texto de una tarjeta) y su tramo. */
export type EdicionDeCapa = { texto?: string; textos?: string[]; desde?: number; hasta?: number }

/** El tramo nuevo de una capa, o `undefined` si queda imposible (el fin antes del inicio o casi encima). */
function tramoNuevo(desde: number, hasta: number, c: EdicionDeCapa): [number, number] | undefined {
  const d = c.desde !== undefined && Number.isFinite(c.desde) ? round2(Math.max(0, c.desde)) : desde
  const h = c.hasta !== undefined && Number.isFinite(c.hasta) ? round2(c.hasta) : hasta
  return h - d >= 0.1 ? [d, h] : undefined
}

/**
 * Cambia una capa editable del estilo (Spec 15.P) como el Editor cambia un texto propio: sus palabras —el texto de un
 * título o de una línea de subtítulos, o cada texto de una tarjeta— y su tramo (mover es cambiar los dos bordes;
 * recortar, uno). Una capa que no es editable, o un tramo imposible, no cambia nada. Lo guarda el servidor en
 * `public/edicion.json` (`capas`), y el deshacer lo recorre como lo demás.
 */
export function editarCapa<T extends ConCapas>(p: T, id: string, c: EdicionDeCapa): T {
  const t = p.textos?.find((x) => x.id === id)
  if (t?.ref && t.editable) {
    const tramo = tramoNuevo(t.desde, t.hasta, c)
    if (!tramo) return p
    const textos = t.textos && c.textos ? t.textos.map((v, i) => c.textos?.[i] ?? v) : t.textos
    const texto = textos ? textos.join(' ').trim() : (c.texto ?? t.texto)
    const n: OverlayTexto = { ...t, texto, desde: tramo[0], hasta: tramo[1], ...(textos ? { textos } : {}) }
    return { ...p, textos: p.textos?.map((x) => (x.id === id ? n : x)) }
  }
  const s = p.subtitulos?.find((x) => x.id === id)
  if (s?.ref && s.editable) {
    const tramo = tramoNuevo(s.inicio, s.fin, c)
    if (!tramo) return p
    // Sin palabras sueltas: la línea se edita entera, como un título (el karaoke palabra a palabra es otra fase).
    const { palabras: _, ...linea } = s
    const n: SubtituloItem = { ...linea, texto: c.texto ?? s.texto, inicio: tramo[0], fin: tramo[1] }
    return { ...p, subtitulos: p.subtitulos?.map((x) => (x.id === id ? n : x)) }
  }
  return p
}

/**
 * Pone el archivo de la persona en un hueco del estilo (issue 662), cambia su encuadre o, sin `material`, lo quita y vuelve
 * el del estilo. Van todas las filas del hueco: un clip que sale en varias tomas es uno solo. `unico` dice si el archivo del
 * estilo sale una sola vez en el video. Un clip en un hueco de foto no cambia nada.
 */
export function cambiarMaterial<T extends ConCapas>(p: T, hueco: string, material?: MaterialCambiado): T {
  const suyas = p.textos?.filter((x) => x.ref && x.hueco === hueco) ?? []
  if (!suyas.length || (material?.tipo === 'clip' && suyas.some((x) => x.soloFoto))) return p
  const huecos = new Set(p.textos?.flatMap((x) => (x.hueco ? [x.hueco] : [])))
  const unico = [...huecos].filter((h) => archivoDelHueco(h) === archivoDelHueco(hueco)).length === 1
  const nuevo = normalizarMaterial(material && { ...material, unico })
  return {
    ...p,
    textos: p.textos?.map((x) => {
      if (!suyas.includes(x)) return x
      const { material: antes, falta, sinSitio: _, ...fila } = x
      if (!nuevo) return fila
      return { ...fila, material: nuevo, ...(falta && antes?.src === nuevo.src ? { falta } : {}) }
    })
  }
}

/** Devuelve una capa a la versión del estilo: al guardarla, su cambio sale de `capas`, o de `material` si es un archivo. */
export function restaurarCapa<T extends ConCapas>(p: T, id: string): T {
  const t = p.textos?.find((x) => x.id === id)
  if (t?.hueco) return t.material ? cambiarMaterial(p, t.hueco) : p
  if (t?.ref && t.editable && t.estilo) {
    const { textos, ...e } = t.estilo
    const n: OverlayTexto = { ...t, ...e, ...(textos ? { textos: [...textos] } : {}) }
    return { ...p, textos: p.textos?.map((x) => (x.id === id ? n : x)) }
  }
  const s = p.subtitulos?.find((x) => x.id === id)
  if (s?.ref && s.editable && s.estilo) {
    const { palabras: _, ...linea } = s
    const n: SubtituloItem = { ...linea, ...s.estilo }
    return { ...p, subtitulos: p.subtitulos?.map((x) => (x.id === id ? n : x)) }
  }
  return p
}

/**
 * Separa el audio enlazado del clip `nombre`: una pista por tramo que suena (`piezasDeAudio`: respeta `quita`, los
 * `cortes` y la velocidad), cada una en su segundo de salida y al revés si el clip va así, y el clip queda mudo.
 * Los fundidos son los del bloque: el de entrada va en su primera pista y el de salida en la última. Con el clip mudo, `unir.py` calla
 * también la voz de una escena TTS; la pista separada es esa voz (`src`, la `voz` del clip), así que no se dobla ni se
 * pierde. `pos` es `calcularPosiciones` del proyecto, el mismo que la línea de tiempo del Editor; `idDe(k)` nombra la
 * pista k-ésima. Lo usan `separarAudioEnEdicion` y, por ella, el Editor y la acción `detachAudio`.
 */
export function separarAudioDeClip(
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  nombre: string,
  src: string,
  ajuste: AjusteClip,
  idDe: (k: number) => string
): { pistas: PistaAudio[]; ajuste: AjusteClip } {
  const pistas = piezasDeAudio(pos, { [nombre]: ajuste })
    .filter((p) => p.nombre === nombre)
    .map(
      (p, k, todas): PistaAudio => ({
        id: idDe(k),
        nombre: `Audio ${nombre}`,
        src,
        inicio: p.inicio,
        fin: p.fin,
        en: Math.round(p.en * 1000) / 1000,
        volumen: ajuste.volumen ?? 1,
        silencio: !!ajuste.silencio,
        fadeIn: todas[k - 1]?.i === p.i ? 0 : (ajuste.fadeIn ?? 0),
        fadeOut: todas[k + 1]?.i === p.i ? 0 : (ajuste.fadeOut ?? 0),
        origenClip: nombre,
        ...(Math.abs(p.velocidad - 1) > 0.001 ? { velocidad: p.velocidad } : {}),
        ...(p.reversa ? { reversa: true } : {})
      })
    )
  return { pistas, ajuste: { ...ajuste, audioSeparado: true, silencio: true, volumen: 0 } }
}

/** Vuelve a enlazar el audio de un clip, como «Enlazar audio» de la interfaz: suena otra vez con su volumen; si separarlo
 *  lo dejó en 0, con el de sus pistas (`volumen`), y si no, al 100 %. */
export function enlazarAudioDeClip(ajuste: AjusteClip, volumen?: number): AjusteClip {
  const vol = ajuste.volumen > 0.001 ? ajuste.volumen : volumen !== undefined && volumen > 0.001 ? volumen : 1
  return { ...ajuste, audioSeparado: false, silencio: false, volumen: vol }
}

/** Lo que cambian separar y enlazar audio: las pistas, los ajustes por clip y el orden de los clips. */
export type EdicionAudio = { ajustes: Record<string, AjusteClip>; audios: PistaAudio[]; orden?: string[] }
type ResultadoAudio = { audios: PistaAudio[]; ajustes: Record<string, AjusteClip> }

/**
 * Separar el audio de `nombre` en una edición entera: el único camino, el del Editor (botón «Separar audio», cortar o
 * quitar un lado del audio, arrastrar su volumen o sus fundidos) y el de la acción `detachAudio`. Las posiciones salen
 * de `calcularPosiciones` sobre `clips` (los del disco; una copia o freeze suena con el archivo de su `fuente`). En una
 * escena con voz generada (`voz`), lo separado es esa voz; en una copia no, como en `unir.py`, que solo la pone en la
 * escena misma. Si su audio ya tiene pistas separadas o no suena en la línea, devuelve `audios` y `ajustes` sin tocar
 * (los mismos objetos).
 */
export function separarAudioEnEdicion(
  clips: ClipRecorte[],
  ed: EdicionAudio,
  nombre: string,
  idDe: (k: number) => string
): ResultadoAudio {
  const igual = { audios: ed.audios, ajustes: ed.ajustes }
  if (ed.audios.some((a) => a.origenClip === nombre)) return igual
  const propio = clips.find((c) => c.nombre === nombre)
  const clip = propio ?? clips.find((c) => c.nombre === ed.ajustes[nombre]?.fuente)
  if (!clip) return igual
  const pos = calcularPosiciones(clips, ed.ajustes, ed.orden)
  const src = propio?.voz ?? clip.src ?? clip.ruta
  const sep = separarAudioDeClip(pos, nombre, src, ajusteDe(ed.ajustes, nombre), idDe)
  if (!sep.pistas.length) return igual
  return { audios: [...ed.audios, ...sep.pistas], ajustes: { ...ed.ajustes, [nombre]: sep.ajuste } }
}

/** Volver a enlazar el audio de `nombre` en una edición entera: quita todas sus pistas separadas y el clip suena como
 *  antes de separarlo (con el volumen de sus pistas si separarlo lo dejó en 0). */
export function enlazarAudioEnEdicion(ed: EdicionAudio, nombre: string): ResultadoAudio {
  const propia = ed.audios.find((a) => a.origenClip === nombre && !a.silencio)
  return {
    audios: ed.audios.filter((a) => a.origenClip !== nombre),
    ajustes: { ...ed.ajustes, [nombre]: enlazarAudioDeClip(ajusteDe(ed.ajustes, nombre), propia?.volumen) }
  }
}

/** La pieza de audio que toca un gesto del Editor: una pista separada (`id`), o el tramo enlazado del clip
 *  `origenClip` que empieza en el segundo `en` de la línea (el de `piezasDeAudio`). */
export type RefAudio = { id: string } | { origenClip: string; en: number }

/** Separa el audio del clip si `ref` es un tramo enlazado (`separarAudioEnEdicion`) y da la pista que quedó en su
 *  lugar (`i`, o -1 si no está). */
function piezaEnEdicion(
  clips: ClipRecorte[],
  ed: EdicionAudio,
  ref: RefAudio,
  idDe: (k: number) => string
): ResultadoAudio & { i: number } {
  if ('id' in ref) return { audios: ed.audios, ajustes: ed.ajustes, i: ed.audios.findIndex((a) => a.id === ref.id) }
  const r = separarAudioEnEdicion(clips, ed, ref.origenClip, idDe)
  const i = r.audios.findIndex((a) => a.origenClip === ref.origenClip && Math.abs(a.en - ref.en) < 0.051)
  return { ...r, i }
}

/** Lo que suena de una pista antes y después del segundo `t` de la línea. A velocidad `v`, un segundo de línea son `v` de
 *  fuente; al revés, lo de antes es el final de su tramo. */
function partirPista(a: PistaAudio, t: number): [PistaAudio, PistaAudio] {
  const van = (t - a.en) * velocidadDe(a)
  const corte = Math.round((a.reversa ? a.fin - van : a.inicio + van) * 1000) / 1000
  return a.reversa
    ? [
        { ...a, inicio: corte },
        { ...a, fin: corte, en: t }
      ]
    : [
        { ...a, fin: corte },
        { ...a, inicio: corte, en: t }
      ]
}

/** Lo que suena de una pista: su tramo de fuente, dónde entra, a qué velocidad y en qué sentido. */
type TramoPista = Pick<PistaAudio, 'inicio' | 'fin' | 'en' | 'velocidad' | 'reversa'>

/** Lo que puede llegar a durar una pista sin mover su principio: al revés, hasta el segundo 0 de su fuente; si no, hasta
 *  el final del archivo (`largo`). */
export function duracionMaxima(a: TramoPista, largo: number): number {
  return (a.reversa ? a.fin : largo - a.inicio) / velocidadDe(a)
}

/** Lo que cambia en una pista para que dure `d` segundos en la línea sin mover su principio. */
export function conDuracion(a: TramoPista, d: number): Partial<PistaAudio> {
  const fuente = d * velocidadDe(a)
  return a.reversa ? { inicio: Math.max(0, round2(a.fin - fuente)) } : { fin: round2(a.inicio + fuente) }
}

/** Lo que cambia en una pista al arrastrar `dt` segundos de línea el borde por el que empieza a sonar (`ini`) o el otro.
 *  No pasa de su archivo (`largo`) ni deja menos de 0,2 s de fuente. */
export function moverBorde(a: TramoPista, lado: 'ini' | 'fin', dt: number, largo: number): Partial<PistaAudio> {
  const vel = velocidadDe(a)
  const dura = durPista(a)
  if (lado === 'fin') return conDuracion(a, clamp(dura + dt, 0.2 / vel, duracionMaxima(a, largo)))
  const antes = (a.reversa ? largo - a.fin : a.inicio) / vel
  const d = clamp(dt, Math.max(-antes, -a.en), Math.max(0, dura - 0.2 / vel))
  const en = round2(a.en + d)
  return a.reversa ? { fin: round2(a.fin - d * vel), en } : { inicio: round2(a.inicio + d * vel), en }
}

/**
 * «Cortar» el audio en el segundo `t` de la línea: separa el del clip si aún iba enlazado y parte la pieza en dos; la
 * derecha se llama `idDerecha`. Fuera de la pieza (o a menos de 0,05 s de un borde) no parte nada, pero lo separado se
 * queda separado.
 */
export function cortarAudioEnEdicion(
  clips: ClipRecorte[],
  ed: EdicionAudio,
  ref: RefAudio,
  tLinea: number,
  idDe: (k: number) => string,
  idDerecha: string
): ResultadoAudio {
  const { audios, ajustes, i } = piezaEnEdicion(clips, ed, ref, idDe)
  const t = Math.round(tLinea * 1000) / 1000
  const a = audios[i]
  const d = a ? Math.max(0.2, durPista(a) || 0.2) : 0
  if (!a || t <= a.en + 0.05 || t >= a.en + d - 0.05) return { audios, ajustes }
  const [izq, der] = partirPista(a, t)
  return { audios: audios.flatMap((x, j) => (j === i ? [izq, { ...der, id: idDerecha }] : [x])), ajustes }
}

/** «Quitar» el audio a un lado del segundo `t`: separa el del clip si aún iba enlazado y recorta la pieza por `lado`
 *  (`izq` quita lo de antes de `t`, `der` lo de después), con su velocidad. */
export function recortarAudioEnEdicion(
  clips: ClipRecorte[],
  ed: EdicionAudio,
  ref: RefAudio,
  tLinea: number,
  lado: 'izq' | 'der',
  idDe: (k: number) => string
): ResultadoAudio {
  const { audios, ajustes, i } = piezaEnEdicion(clips, ed, ref, idDe)
  const t = Math.round(tLinea * 1000) / 1000
  const a = audios[i]
  const d = a ? Math.max(0.2, durPista(a) || 0.2) : 0
  if (!a || t <= a.en + 0.02 || t >= a.en + d - 0.02) return { audios, ajustes }
  const [antes, despues] = partirPista(a, t)
  const next = lado === 'izq' ? despues : antes
  return { audios: audios.map((x, j) => (j === i ? next : x)), ajustes }
}

/** Cambiar una pieza (volumen o fundidos arrastrados en la línea): si iba enlazada, se separa el audio del clip y el
 *  cambio cae solo en el tramo tocado. */
export function parchearAudioEnEdicion(
  clips: ClipRecorte[],
  ed: EdicionAudio,
  ref: RefAudio,
  idDe: (k: number) => string,
  patch: (a: PistaAudio) => PistaAudio
): ResultadoAudio {
  const { audios, ajustes, i } = piezaEnEdicion(clips, ed, ref, idDe)
  if (i < 0) return { audios, ajustes }
  return { audios: audios.map((x, j) => (j === i ? patch(x) : x)), ajustes }
}

/**
 * Borrar pistas de audio. Una separada de un clip se va sola: el clip sigue mudo, porque si volviera a sonar se oiría
 * doble con sus otras pistas (o volvería lo que se quiso borrar). Si era la última de su clip, el clip ya no está
 * separado de nada: queda enlazado y mudo (`silencio`), con su volumen de antes, y «Activar audio» lo vuelve a oír.
 */
export function quitarAudiosEnEdicion(ed: EdicionAudio, ids: string[]): ResultadoAudio {
  const fuera = new Set(ids)
  const quitadas = ed.audios.filter((a) => fuera.has(a.id))
  if (!quitadas.length) return { audios: ed.audios, ajustes: ed.ajustes }
  const audios = ed.audios.filter((a) => !fuera.has(a.id))
  let ajustes = ed.ajustes
  for (const nombre of new Set(quitadas.map((a) => a.origenClip).filter((x): x is string => !!x))) {
    if (audios.some((a) => a.origenClip === nombre)) continue
    const aj = ajusteDe(ed.ajustes, nombre)
    const vol = quitadas.find((a) => a.origenClip === nombre)?.volumen ?? 1
    const volumen = aj.volumen > 0.001 ? aj.volumen : vol > 0.001 ? vol : 1
    ajustes = { ...ajustes, [nombre]: { ...aj, audioSeparado: false, silencio: true, volumen } }
  }
  return { audios, ajustes }
}

/** Lo que se pide de una transición además de su tipo: lo que dura, o los ajustes suyos que cambian. */
export type CambioTransicion = { dur?: number; params?: ParamsTransicion }

/**
 * El clip con la transición `tipo` («» es «Corte») en su unión con el siguiente o, con `corte`, en ese corte suyo: lo
 * que escriben el Inspector, el panel Medios y el agente (Spec 22.D3). Un tipo nuevo toma lo que dura al elegirlo
 * (`duracionAlElegir`) y suelta los ajustes del de antes; el que ya tenía conserva los dos. `cambio` pone otra duración
 * o parte de los ajustes. Queda como se guarda, sin lo que ya vale por defecto; si nada cambia, es el mismo objeto.
 */
export function conTransicion(
  ajuste: AjusteClip,
  corte: number | undefined,
  tipo: string,
  cambio: CambioTransicion = {}
): AjusteClip {
  const union = corte === undefined ? ajuste : ajuste.cortes[corte]
  if (!union) return ajuste
  const mismo = (union.transicion ?? '') === tipo
  const pedida = cambio.dur ?? (mismo ? union.transicionDur : duracionAlElegir(tipo))
  const dur = pedida === undefined ? undefined : Math.min(2, Math.max(0.15, round2(pedida)))
  const transicionDur = tipo && dur !== duracionTransicion(tipo) ? dur : undefined
  const transicionParams = normalizarParamsTransicion(tipo, {
    ...(mismo ? union.transicionParams : {}),
    ...cambio.params
  })
  if (
    mismo &&
    transicionDur === union.transicionDur &&
    JSON.stringify(transicionParams) === JSON.stringify(union.transicionParams)
  )
    return ajuste
  if (corte === undefined) return { ...ajuste, transicion: tipo, transicionDur, transicionParams }
  const nuevo = { ...ajuste.cortes[corte], transicion: tipo || undefined, transicionDur, transicionParams }
  return { ...ajuste, cortes: ajuste.cortes.map((c, i) => (i === corte ? nuevo : c)) }
}

/** La transición que pide el agente para `conTransicion`; si algo no vale, un error que dice qué vale. */
function transicionPedida(
  tipo: string,
  { transicionDur, transicionParams }: { transicionDur?: unknown; transicionParams?: unknown }
): CambioTransicion {
  if (tipo !== '' && !TRANSICIONES.has(tipo))
    throw new Error(`Transición no válida: «${tipo}». Valen ${TRANSICIONES_MENU.map(([id]) => id).join(', ')}.`)
  const dur = num(transicionDur)
  const pedida = Number.isFinite(dur) ? { dur } : {}
  if (transicionParams === undefined) return pedida
  if (!transicionParams || typeof transicionParams !== 'object' || Array.isArray(transicionParams))
    throw new Error('`transicionParams` es un objeto: {dir?, curva?, fuerza?}.')
  const base = PARAMS_TRANSICION[tipo]
  const vale: Record<string, string[] | undefined> = {
    dir: base?.dirs,
    curva: base && CURVAS_ANIM.map((c) => c.id),
    fuerza: base?.fuerza === undefined ? undefined : ['un número de 0 a 1']
  }
  const lleva = Object.keys(vale).filter((k) => vale[k])
  for (const [k, v] of Object.entries(transicionParams)) {
    if (!base) throw new Error(`${tipo ? `La transición «${tipo}»` : 'Un corte'} no lleva ajustes.`)
    if (!lleva.includes(k)) throw new Error(`«${tipo}» no lleva el ajuste \`${k}\`; lleva ${lleva.join(', ')}.`)
    const bien = k === 'fuerza' ? num(v) >= 0 && num(v) <= 1 : vale[k]?.includes(v as string)
    if (!bien) throw new Error(`\`${k}\` no vale en «${tipo}»: ${JSON.stringify(v)}. Vale ${vale[k]?.join(', ')}.`)
  }
  return { ...pedida, params: transicionParams }
}

/** El tramo nuevo de una imagen o un efecto encima, en segundos de salida: lo que no se pide queda; uno imposible se
 *  niega, con el nombre de lo que es (`que`). */
function tramoEncima(
  antes: { desde: number; hasta: number },
  pedido: { desde?: number; hasta?: number },
  que = 'La imagen',
  minimo = MIN_IMAGEN
) {
  const { desde = antes.desde, hasta = antes.hasta } = pedido
  if (pedido.desde === undefined && pedido.hasta === undefined) throw new Error('Falta `desde` o `hasta`, en segundos.')
  if (!(num(desde) >= 0) || !(num(hasta) - desde >= minimo - 1e-6))
    throw new Error(`${que} no puede ir de ${desde} a ${hasta} s: empieza en 0 o después y dura al menos ${minimo} s.`)
  return { desde, hasta }
}

/** Lo que `setImage` cambia, comprobado: un campo que no es de una imagen o un valor fuera de su rango se niega. */
function ajusteDeImagen(accion: object): Partial<ImagenEncima> {
  const { tipo: _t, imagenId: _i, idempotencyKey: _k, ...pedido } = accion as Record<string, unknown>
  const campos = Object.keys(RANGOS_IMAGEN)
  if (!Object.keys(pedido).length) throw new Error(`\`setImage\` cambia ${campos.join(', ')}: falta alguno.`)
  for (const [k, v] of Object.entries(pedido)) {
    const rango = campos.includes(k) ? RANGOS_IMAGEN[k as keyof typeof RANGOS_IMAGEN] : undefined
    if (!rango) throw new Error(`\`setImage\` no cambia \`${k}\`: cambia ${campos.join(', ')}.`)
    if (k === 'alto' && v === null) continue
    if (!(num(v) >= rango[0] && num(v) <= rango[1]))
      throw new Error(
        `\`${k}\` no vale ${JSON.stringify(v)}: va de ${rango[0]} a ${rango[1]}${k === 'alto' ? ', o null para la proporción del archivo' : ''}.`
      )
  }
  return pedido
}

/** Lo que se pide de un efecto encima además de su tramo, comprobado: un ajuste que no es suyo o un valor que no vale se
 *  niega con lo que sí vale. */
function ajustesDeEfecto(tipo: TipoEfecto, { params, fila }: { params?: unknown; fila?: unknown }) {
  const suyos = PARAMS_EFECTO[tipo]
  if (params !== undefined && (!params || typeof params !== 'object' || Array.isArray(params)))
    throw new Error(`\`params\` son los ajustes de «${tipo}»: {${Object.keys(suyos).join(', ')}}.`)
  for (const [k, v] of Object.entries((params ?? {}) as Record<string, unknown>)) {
    const param = Object.hasOwn(suyos, k) ? suyos[k as keyof ParamsEfecto] : undefined
    if (!param) throw new Error(`«${tipo}» no lleva \`${k}\`: lleva ${Object.keys(suyos).join(', ')}.`)
    if (valeParam(param, v)) continue
    const vale = param.rango
      ? `va de ${param.rango[0]} a ${param.rango[1]}`
      : typeof param.defecto === 'boolean'
        ? 'vale true o false'
        : 'es un color #rrggbb'
    throw new Error(`\`${k}\` de «${tipo}» no vale ${JSON.stringify(v)}: ${vale}.`)
  }
  if (fila !== undefined && !(Number.isInteger(fila) && num(fila) >= 0 && num(fila) <= FILA_MAX_EFECTO))
    throw new Error(`\`fila\` no vale ${JSON.stringify(fila)}: es un número entero de 0 a ${FILA_MAX_EFECTO}.`)
  return { ...(params ? { params: params as ParamsEfecto } : {}), ...(fila === undefined ? {} : { fila: num(fila) }) }
}

/** Los keyframes de una imagen encima, comprobados: uno sin su segundo, con un campo que no lleva o con un valor fuera de
 *  su rango se niega. */
function keyframesDeImagen(pedidos: unknown): KeyframeTransform[] {
  const campos = ['t', ...Object.keys(RANGOS_KEYFRAME), 'curva', 'grupo']
  if (!Array.isArray(pedidos)) throw new Error(`Falta \`keyframes\`: una lista de {${campos.join(', ')}}.`)
  const curvas = CURVAS_ANIM.map((c) => c.id as string)
  const grupos = ANIMACIONES_CLIP.map((a) => a.id as string)
  for (const k of pedidos as (Record<string, unknown> | null)[]) {
    if (!(num(k?.t) >= 0)) throw new Error('Cada keyframe necesita `t`: segundos desde que aparece la imagen.')
    for (const [c, v] of Object.entries(k ?? {})) {
      if (!campos.includes(c))
        throw new Error(`Un keyframe de una imagen no lleva \`${c}\`: lleva ${campos.join(', ')}.`)
      const rango = c in RANGOS_KEYFRAME ? RANGOS_KEYFRAME[c as keyof typeof RANGOS_KEYFRAME] : undefined
      if (rango && !(num(v) >= rango[0] && num(v) <= rango[1]))
        throw new Error(`\`${c}\` de un keyframe no vale ${JSON.stringify(v)}: va de ${rango[0]} a ${rango[1]}.`)
      const vale = c === 'curva' ? curvas : c === 'grupo' ? grupos : undefined
      if (vale && !vale.includes(v as string))
        throw new Error(`\`${c}\` de un keyframe no vale ${JSON.stringify(v)}: vale ${vale.join(', ')}.`)
    }
  }
  return normalizarKeyframesImagen(pedidos)
}

/** Lo que se pide de una animación de clip además de cuál: lo que dura, o quitarla. */
export type CambioAnimacion = { dur?: number; quitar?: boolean }

/** Lo menos que dura una animación de clip elegida en el Editor o por el agente, en segundos. */
export const MIN_ANIMACION = 0.1

/**
 * El clip con la animación `animacion` puesta, con otra duración o sin ella: lo que escriben el Inspector y el agente
 * (Spec 22.E2). `largo` es lo que dura el bloque donde suena (`largoDeAnimacion`). Al ponerla salen las que chocan con
 * ella (`animacionesQueChocan`); la que ya está solo cambia si se pide otra duración. Si nada cambia, es el mismo objeto.
 */
export function conAnimacion(
  ajuste: AjusteClip,
  animacion: GrupoAnimacion,
  largo: number,
  { dur, quitar }: CambioAnimacion = {}
): AjusteClip {
  const kfs = ajuste.keyframes ?? []
  const puesta = kfs.some((k) => k.grupo === animacion)
  const cabe = dur === undefined ? undefined : Math.min(largo, Math.max(MIN_ANIMACION, dur))
  let nuevos = kfs
  if (quitar) nuevos = quitarAnimacion(kfs, animacion)
  else if (!puesta)
    nuevos = aplicarAnimacion(animacionesQueChocan(animacion).reduce(quitarAnimacion, kfs), animacion, largo, cabe)
  else if (cabe !== undefined) nuevos = retemporizarAnimacion(kfs, animacion, cabe, largo)
  if (JSON.stringify(nuevos) === JSON.stringify(kfs)) return ajuste
  return { ...ajuste, keyframes: nuevos.length ? nuevos : undefined }
}

/** Lo que pide el agente para `conAnimacion`; si algo no vale, un error que dice qué vale. */
function animacionPedida(
  { clipId, animacion, dur, quitar }: { clipId: string; animacion?: unknown; dur?: unknown; quitar?: unknown },
  eff: ResultadoPosiciones['eff']
): { id: GrupoAnimacion; largo: number; cambio: CambioAnimacion } {
  const id = ANIMACIONES_CLIP.find((a) => a.id === animacion)?.id
  if (!id)
    throw new Error(`Animación no válida: «${animacion}». Valen ${ANIMACIONES_CLIP.map((a) => a.id).join(', ')}.`)
  if (quitar !== undefined && typeof quitar !== 'boolean')
    throw new Error('`quitar` es `true` (quita la animación) o no va.')
  if (quitar) return { id, largo: 0, cambio: { quitar } }
  const largo = largoDeAnimacion(eff, clipId, id)
  if (largo === undefined) throw new Error(`El clip «${clipId}» no se ve en la línea de tiempo.`)
  const max = round2(largo)
  if (dur !== undefined && !(num(dur) >= MIN_ANIMACION && num(dur) <= max))
    throw new Error(
      `\`dur\` no vale en «${id}»: ${JSON.stringify(dur)}. Va de ${`${MIN_ANIMACION} a ${max}`.replace(/\./g, ',')} s, lo que dura el clip donde suena.`
    )
  return { id, largo, cambio: dur === undefined ? {} : { dur: num(dur) } }
}

/** Aplica una acción validada e idempotente sobre el documento `RecortesDoc`. */
export function aplicarAccionTimeline(estado: EstadoTimelineMutable, accion: AccionTimeline): ResultadoAccion {
  if (!accion || typeof accion !== 'object' || !TIPOS_ACCION.has((accion as any).tipo)) {
    throw new Error(`Acción desconocida: ${String((accion as any)?.tipo ?? '')}`)
  }

  const largos = estado.largos ?? {}
  // Una copia: `addMedia` le añade la fuente nueva.
  const clipsBase = [...fuentesDelDoc(estado.clipsBase, estado.doc, largos)]
  const basePorNombre = new Map(clipsBase.map((c) => [c.nombre, c]))
  const nombresBase = new Set(clipsBase.map((c) => c.nombre))
  const duraciones = duracionesDe(clipsBase)

  const ajustes = normalizarRecortes(estado.doc, nombresBase, duraciones)
  const activosIniciales = clipsActivos(clipsBase, ajustes, estado.doc.orden)
  let orden = normalizarOrden(
    estado.doc.orden?.length ? estado.doc.orden : activosIniciales.map((c) => c.nombre),
    new Set(activosIniciales.map((c) => c.nombre))
  )
  let audios = normalizarAudios(estado.doc)
  let textos = [...(estado.doc.textos ?? [])]
  let imagenes = normalizarImagenes(estado.doc)
  let efectos = normalizarEfectos(estado.doc)
  let formato = estado.doc.formato
  let exportar = estado.doc.exportar
  let fuentes = normalizarFuentes(estado.doc)
  let subtitulos = estado.doc.subtitulos
  let subEstilo = estado.doc.subEstilo

  const emitir = (cambiado: boolean, detalle: string, render?: ResultadoAccion['render']): ResultadoAccion => ({
    doc: guardarSnapshot(clipsBase, ajustes, orden, audios, {
      textos,
      imagenes,
      efectos,
      subtitulos,
      subEstilo,
      formato,
      exportar,
      pistaVideo: estado.doc.pistaVideo,
      pistaAudio: estado.doc.pistaAudio,
      audioPistas: estado.doc.audioPistas,
      fuentes
    }),
    cambiado,
    detalle,
    ...(render ? { render } : {})
  })
  /** Cambia la imagen encima `id` y dice si cambió algo. */
  const cambiarImagen = (id: string, cambio: (im: ImagenEncima) => ImagenEncima, detalle: string) => {
    const antes = imagenes.find((im) => im.id === id)
    if (!antes) throw new Error(`No existe la imagen encima «${id}».`)
    const [nueva] = normalizarImagenes([cambio(antes)])
    imagenes = imagenes.map((im) => (im === antes ? nueva : im))
    return emitir(JSON.stringify(nueva) !== JSON.stringify(antes), detalle)
  }
  /** Cambia el efecto encima `id` y dice si cambió algo. */
  const cambiarEfecto = (id: string, cambio: (ef: EfectoEncima) => EfectoEncima, detalle: string) => {
    const antes = efectos.find((ef) => ef.id === id)
    if (!antes) throw new Error(`No existe el efecto «${id}».`)
    const [nuevo] = normalizarEfectos([cambio(antes)])
    efectos = efectos.map((ef) => (ef === antes ? nuevo : ef))
    return emitir(JSON.stringify(nuevo) !== JSON.stringify(antes), detalle)
  }

  switch (accion.tipo) {
    case 'split': {
      const { clipBase, ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const tVal = num(accion.t)
      if (!Number.isFinite(tVal) || tVal <= 0.05) throw new Error('`t` inválido para split.')
      const desde = ajuste.desde || 0
      const hasta = ajuste.hasta > 0 ? ajuste.hasta : (clipBase.finAuto ?? clipBase.duracion)
      const tFuente = round2(accion.enSalida ? desde + tVal * (ajuste.velocidad ?? 1) : tVal)
      if (tFuente <= desde + 0.1 || tFuente >= Math.min(topeDeFuente(clipBase), hasta) - 0.1) {
        throw new Error(
          `El punto de corte ${tFuente} s queda fuera del rango útil (${desde.toFixed(2)}..${hasta.toFixed(2)} s).`
        )
      }
      // Un corte que ya está conserva su transición si no se pide otra.
      const previo = ajuste.cortes.find((c) => Math.abs(c.t - tFuente) < 0.05)
      const tr = accion.transicion ?? previo?.transicion ?? ''
      const pedida = transicionPedida(tr, accion)
      const partido = previo
        ? ajuste
        : { ...ajuste, cortes: [...ajuste.cortes, { t: tFuente }].sort((x, y) => x.t - y.t) }
      const t = previo?.t ?? tFuente
      const nuevo = conTransicion(
        partido,
        partido.cortes.findIndex((c) => c.t === t),
        tr,
        pedida
      )
      if (nuevo === ajuste) return emitir(false, `Corte ya presente en ${accion.clipId} @ ${t}s`)
      const posAntes = calcularPosiciones(clipsBase, ajustes, orden)
      ajustes[accion.clipId] = nuevo
      if (!previo && subtitulos) {
        const pos = calcularPosiciones(clipsBase, ajustes, orden)
        subtitulos = partirSubtitulos(subtitulos, { clip: accion.clipId, t: tFuente }, posAntes, pos)
      }
      return emitir(true, `Corte en ${accion.clipId} @ ${tFuente}s`)
    }

    case 'trim': {
      if (accion.imagenId)
        return cambiarImagen(
          accion.imagenId,
          (im) => ({ ...im, ...tramoEncima(im, accion) }),
          `Recorte en ${accion.imagenId}`
        )
      if (accion.efectoId)
        return cambiarEfecto(
          accion.efectoId,
          (ef) => ({ ...ef, ...tramoEncima(ef, accion, 'El efecto', MIN_EFECTO) }),
          `Recorte en ${accion.efectoId}`
        )
      if (!accion.clipId) throw new Error('`trim` requiere `clipId`, `imagenId` o `efectoId`.')
      const { clipBase, ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      // Una imagen no tiene tope: recortarla o alargarla solo cambia su `hasta`.
      const tope = topeDeFuente(clipBase)
      let cambio = false
      if (accion.desde !== undefined) {
        const d = round2(Math.max(0, Math.min(tope - 0.2, num(accion.desde))))
        if (!Number.isFinite(d)) throw new Error('`desde` inválido.')
        if (Math.abs((ajuste.desde ?? 0) - d) >= 0.01) {
          ajuste.desde = d
          cambio = true
        }
      }
      if (accion.hasta !== undefined) {
        const h = round2(Math.max(0, Math.min(tope, num(accion.hasta))))
        if (!Number.isFinite(h)) throw new Error('`hasta` inválido.')
        if (Math.abs((ajuste.hasta ?? 0) - h) >= 0.01) {
          ajuste.hasta = h
          cambio = true
        }
      }
      if (Array.isArray(accion.quitar) && accion.quitar.length === 2) {
        const a = round2(Math.max(0, num(accion.quitar[0])))
        const b = round2(Math.min(tope, num(accion.quitar[1])))
        if (!Number.isFinite(a) || !Number.isFinite(b) || b - a < 0.1) throw new Error('Rango `quitar` inválido.')
        const ya = ajuste.quita.some(([qa, qb]) => Math.abs(qa - a) < 0.05 && Math.abs(qb - b) < 0.05)
        if (!ya) {
          ajuste.quita = [...ajuste.quita, [a, b] as Quita].sort((x, y) => x[0] - y[0])
          cambio = true
        }
      }
      if (cambio) ajustes[accion.clipId] = ajuste
      return emitir(cambio, `Recorte en ${accion.clipId}`)
    }

    case 'move': {
      if (accion.audioId) {
        const idx = audios.findIndex((a) => a.id === accion.audioId)
        if (idx < 0) throw new Error(`No existe pista de audio «${accion.audioId}».`)
        const prev = audios[idx]
        const next: PistaAudio = {
          ...prev,
          ...(accion.en !== undefined ? { en: Math.max(0, round2(num(accion.en))) } : {}),
          ...(accion.inicio !== undefined ? { inicio: Math.max(0, round2(num(accion.inicio))) } : {}),
          ...(accion.fin !== undefined ? { fin: Math.max(0, round2(num(accion.fin))) } : {})
        }
        const limpio = limpiarAudio(next)
        if (!limpio) throw new Error('Posición de audio inválida.')
        if (prev.reversa && !limpio.reversa)
          throw new Error(
            'Esa pista suena al revés, de `fin` a `inicio`: su `fin` tiene que ser mayor que su `inicio`.'
          )
        const igual = limpio.en === prev.en && limpio.inicio === prev.inicio && limpio.fin === prev.fin
        audios[idx] = limpio
        return emitir(!igual, `Movido audio ${accion.audioId} a ${limpio.en}s`)
      }
      if (accion.textoId) {
        const idx = textos.findIndex((t) => t.id === accion.textoId)
        if (idx < 0) throw new Error(`No existe overlay de texto «${accion.textoId}».`)
        const prev = textos[idx]
        const desde = accion.desde !== undefined ? Math.max(0, round2(num(accion.desde))) : prev.desde
        const hasta =
          accion.hasta !== undefined
            ? Math.max(desde + 0.1, round2(num(accion.hasta)))
            : Math.max(desde + 0.1, prev.hasta)
        const igual = desde === prev.desde && hasta === prev.hasta
        textos[idx] = { ...prev, desde, hasta }
        return emitir(!igual, `Movido texto ${accion.textoId} (${desde}..${hasta}s)`)
      }
      if (accion.imagenId) {
        const { imagenId, desde } = accion
        if (accion.hasta !== undefined)
          throw new Error('`move` lleva la imagen con lo que dura: para cambiar su `hasta`, `trim`.')
        if (desde === undefined) throw new Error('`move` de una imagen necesita `desde`: su segundo nuevo.')
        return cambiarImagen(
          imagenId,
          (im) => ({ ...im, ...tramoEncima(im, { desde, hasta: num(desde) + im.hasta - im.desde }) }),
          `Movida imagen ${imagenId} a ${desde}s`
        )
      }
      if (accion.efectoId) {
        const { efectoId, desde } = accion
        if (accion.hasta !== undefined)
          throw new Error('`move` lleva el efecto con lo que dura: para cambiar su `hasta`, `trim`.')
        if (desde === undefined) throw new Error('`move` de un efecto necesita `desde`: su segundo nuevo.')
        return cambiarEfecto(
          efectoId,
          (ef) => ({
            ...ef,
            ...tramoEncima(ef, { desde, hasta: num(desde) + ef.hasta - ef.desde }, 'El efecto', MIN_EFECTO)
          }),
          `Movido efecto ${efectoId} a ${desde}s`
        )
      }
      if (accion.clipId) {
        const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
        let cambio = false
        if (accion.indice !== undefined && Number.isInteger(accion.indice)) {
          const curIdx = orden.indexOf(accion.clipId)
          if (curIdx >= 0) {
            const target = Math.max(0, Math.min(orden.length - 1, accion.indice))
            if (target !== curIdx) {
              orden = [...orden]
              const [el] = orden.splice(curIdx, 1)
              orden.splice(target, 0, el)
              cambio = true
            }
          }
        }
        if (accion.audioOffset !== undefined) {
          const rawOff = num(accion.audioOffset)
          const off = Number.isFinite(rawOff) ? Math.min(600, Math.max(-600, round2(rawOff))) : 0
          if (Math.abs((ajuste.audioOffset ?? 0) - off) >= 0.01) {
            ajuste.audioOffset = off === 0 ? undefined : off
            ajustes[accion.clipId] = ajuste
            cambio = true
          }
        }
        return emitir(cambio, `Movido clip ${accion.clipId}`)
      }
      throw new Error('`move` requiere `clipId`, `audioId`, `textoId`, `imagenId` o `efectoId`.')
    }

    case 'delete': {
      if (accion.audioId) {
        const antes = audios.length
        audios = audios.filter((a) => a.id !== accion.audioId)
        return emitir(audios.length !== antes, `Eliminado audio ${accion.audioId}`)
      }
      if (accion.textoId) {
        const antes = textos.length
        textos = textos.filter((t) => t.id !== accion.textoId)
        return emitir(textos.length !== antes, `Eliminado texto ${accion.textoId}`)
      }
      if (accion.imagenId) {
        const antes = imagenes.length
        imagenes = imagenes.filter((im) => im.id !== accion.imagenId)
        return emitir(imagenes.length !== antes, `Eliminada imagen ${accion.imagenId}`)
      }
      if (accion.efectoId) {
        const antes = efectos.length
        efectos = efectos.filter((ef) => ef.id !== accion.efectoId)
        return emitir(efectos.length !== antes, `Eliminado efecto ${accion.efectoId}`)
      }
      if (accion.clipId) {
        const { clipBase, ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
        if (accion.corteEn !== undefined) {
          const ct = num(accion.corteEn)
          const antes = ajuste.cortes.length
          ajuste.cortes = ajuste.cortes.filter((c) => Math.abs(c.t - ct) >= 0.05)
          if (ajuste.cortes.length !== antes) {
            ajustes[accion.clipId] = ajuste
            return emitir(true, `Eliminado corte en ${accion.clipId}`)
          }
          return emitir(false, `Sin corte en ${ct}s`)
        }
        if (!nombresBase.has(accion.clipId)) {
          delete ajustes[accion.clipId]
          orden = orden.filter((n) => n !== accion.clipId)
          return emitir(true, `Eliminada copia ${accion.clipId}`)
        }
        // Una fuente declarada sale entera, con sus copias, aunque sea la última: un proyecto puede quedar vacío.
        if (fuentes?.some((f) => f.id === accion.clipId)) {
          const fuera = new Set([
            accion.clipId,
            ...Object.keys(ajustes).filter((k) => ajustes[k].fuente === accion.clipId)
          ])
          fuentes = fuentes.filter((f) => f.id !== accion.clipId)
          for (const k of fuera) delete ajustes[k]
          orden = orden.filter((n) => !fuera.has(n))
          return emitir(true, `Eliminada la fuente ${accion.clipId}`)
        }
        // Para clip base: quitarlo de `orden` explícitamente si está en >1 clips o vaciar tramo si ripple=false.
        if (orden.length <= 1) throw new Error('No se puede eliminar el único clip del proyecto.')
        if (!orden.includes(accion.clipId)) return emitir(false, `Clip ${accion.clipId} ya eliminado del orden`)
        orden = orden.filter((n) => n !== accion.clipId)
        // Marca rango mínimo si hiciera falta o confía en orden: unir/posiciones omiten si quita cubre todo!
        ajuste.quita = [[0, clipBase.duracion]]
        ajustes[accion.clipId] = ajuste
        return emitir(true, `Eliminado clip ${accion.clipId}${accion.ripple === false ? '' : ' (ripple)'}`)
      }
      throw new Error('`delete` requiere `clipId`, `audioId` o `textoId`.')
    }

    case 'duplicate': {
      const { clipBase, ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const fuente = nombresBase.has(accion.clipId) ? accion.clipId : (ajuste.fuente ?? accion.clipId)
      const pref = accion.congelarEn !== undefined ? 'fz' : 'dup'
      const nuevoId =
        accion.nuevoId?.trim() ||
        (() => {
          let i = 1
          while (ajustes[`${fuente}~${pref}${i}`] || nombresBase.has(`${fuente}~${pref}${i}`)) i++
          return `${fuente}~${pref}${i}`
        })()
      if (ajustes[nuevoId]) {
        return emitir(false, `Copia ${nuevoId} ya existe`)
      }
      const copia = limpiarAjuste(
        {
          ...ajuste,
          fuente,
          ...(accion.congelarEn !== undefined
            ? {
                congelarEn: Math.max(0, Math.min(topeDeFuente(clipBase), round2(num(accion.congelarEn)))),
                desde: 0,
                hasta: 2.5,
                quita: [],
                cortes: []
              }
            : {})
        },
        topeDeFuente(clipBase)
      )
      if (!copia) throw new Error('No se pudo crear la copia.')
      copia.fuente = fuente
      ajustes[nuevoId] = copia
      const posOrig = orden.indexOf(accion.clipId)
      if (posOrig >= 0) orden.splice(posOrig + 1, 0, nuevoId)
      else orden.push(nuevoId)
      return emitir(true, `Duplicado ${accion.clipId} -> ${nuevoId}`)
    }

    case 'reorder': {
      if (!Array.isArray(accion.orden) || !accion.orden.length) throw new Error('`orden` no puede estar vacío.')
      const permitidos = new Set([...nombresBase, ...Object.keys(ajustes)])
      const nuevo = normalizarOrden(accion.orden, permitidos)
      for (const n of orden) {
        if (!nuevo.includes(n) && permitidos.has(n)) nuevo.push(n)
      }
      const igual = nuevo.length === orden.length && nuevo.every((v, i) => v === orden[i])
      orden = nuevo
      return emitir(!igual, `Orden actualizado (${orden.length} clips)`)
    }

    case 'detachAudio': {
      const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const aid = accion.audioId || `sep-${accion.clipId}`
      const propias = (a: PistaAudio) => a.origenClip === accion.clipId || a.id === aid || a.id.startsWith(`${aid}-`)
      if (accion.separar !== false) {
        if (audios.some(propias)) return emitir(false, `El audio de ${accion.clipId} ya está separado`)
        const sep = separarAudioEnEdicion(clipsBase, { ajustes, audios, orden }, accion.clipId, (k) =>
          k ? `${aid}-${k + 1}` : aid
        )
        if (sep.audios === audios) return emitir(false, `${accion.clipId} no suena en la línea de tiempo`)
        const tramos = sep.audios.length - audios.length
        audios = sep.audios
        ajustes[accion.clipId] = sep.ajustes[accion.clipId]
        return emitir(true, `Audio separado en ${accion.clipId} (${tramos} tramos)`)
      }
      const antes = audios.length
      const en = enlazarAudioEnEdicion({ ajustes, audios, orden }, accion.clipId)
      // Además de las de su `origenClip`, las que nombra `audioId`.
      audios = en.audios.filter((a) => !propias(a))
      const enlazado = en.ajustes[accion.clipId]
      const cambio =
        audios.length !== antes ||
        ajuste.audioSeparado ||
        ajuste.silencio !== enlazado.silencio ||
        ajuste.volumen !== enlazado.volumen
      ajustes[accion.clipId] = enlazado
      return emitir(cambio, `Audio enlazado en ${accion.clipId}`)
    }

    case 'setVolume': {
      if (accion.audioId) {
        const idx = audios.findIndex((a) => a.id === accion.audioId)
        if (idx < 0) throw new Error(`No existe pista de audio «${accion.audioId}».`)
        const prev = audios[idx]
        const next: PistaAudio = {
          ...prev,
          ...(accion.volumen !== undefined ? { volumen: Math.min(2, Math.max(0, round2(num(accion.volumen)))) } : {}),
          ...(accion.silencio !== undefined ? { silencio: !!accion.silencio } : {}),
          ...(accion.ducking !== undefined ? { ducking: Math.min(0.95, Math.max(0, round2(num(accion.ducking)))) } : {})
        }
        const limpio = limpiarAudio(next)
        if (!limpio) throw new Error('Volumen inválido.')
        const igual =
          limpio.volumen === prev.volumen && limpio.silencio === prev.silencio && limpio.ducking === prev.ducking
        audios[idx] = limpio
        return emitir(!igual, `Volumen de ${accion.audioId}: ${Math.round(limpio.volumen * 100)}%`)
      }
      if (accion.clipId) {
        const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
        const v = accion.volumen !== undefined ? Math.min(2, Math.max(0, round2(num(accion.volumen)))) : ajuste.volumen
        const s = accion.silencio !== undefined ? !!accion.silencio : v <= 0.001
        const igual = Math.abs(v - ajuste.volumen) < 0.005 && s === ajuste.silencio
        ajuste.volumen = v
        ajuste.silencio = s
        ajustes[accion.clipId] = ajuste
        return emitir(!igual, `Volumen de ${accion.clipId}: ${s ? 'silencio' : `${Math.round(v * 100)}%`}`)
      }
      throw new Error('`setVolume` requiere `clipId` o `audioId`.')
    }

    case 'setFade': {
      if (accion.audioId) {
        const idx = audios.findIndex((a) => a.id === accion.audioId)
        if (idx < 0) throw new Error(`No existe pista de audio «${accion.audioId}».`)
        const prev = audios[idx]
        const next: PistaAudio = {
          ...prev,
          ...(accion.fadeIn !== undefined ? { fadeIn: Math.min(10, Math.max(0, round2(num(accion.fadeIn)))) } : {}),
          ...(accion.fadeOut !== undefined ? { fadeOut: Math.min(10, Math.max(0, round2(num(accion.fadeOut)))) } : {})
        }
        const igual = next.fadeIn === prev.fadeIn && next.fadeOut === prev.fadeOut
        audios[idx] = next
        return emitir(!igual, `Fades en ${accion.audioId}: in=${next.fadeIn}s out=${next.fadeOut}s`)
      }
      if (accion.clipId) {
        const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
        const fi = accion.fadeIn !== undefined ? Math.min(10, Math.max(0, round2(num(accion.fadeIn)))) : ajuste.fadeIn
        const fo =
          accion.fadeOut !== undefined ? Math.min(10, Math.max(0, round2(num(accion.fadeOut)))) : ajuste.fadeOut
        const igual = fi === ajuste.fadeIn && fo === ajuste.fadeOut
        ajuste.fadeIn = fi
        ajuste.fadeOut = fo
        ajustes[accion.clipId] = ajuste
        return emitir(!igual, `Fades en ${accion.clipId}: in=${fi}s out=${fo}s`)
      }
      throw new Error('`setFade` requiere `clipId` o `audioId`.')
    }

    case 'setTransition': {
      const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const tr = accion.transicion
      const pedida = transicionPedida(tr, accion)
      let corte: number | undefined
      if (accion.corteEn !== undefined) {
        const ct = num(accion.corteEn)
        corte = ajuste.cortes.findIndex((x) => Math.abs(x.t - ct) < 0.05)
        if (corte < 0) throw new Error(`No hay corte en ${ct}s dentro de ${accion.clipId}.`)
      }
      const nuevo = conTransicion(ajuste, corte, tr, pedida)
      ajustes[accion.clipId] = nuevo
      const donde = corte === undefined ? `en ${accion.clipId}` : `en corte ${accion.clipId}@${ajuste.cortes[corte].t}s`
      return emitir(nuevo !== ajuste, `Transición ${donde}: ${tr || 'corte'}`)
    }

    case 'setSpeed': {
      const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      let cambio = false
      if (accion.velocidad !== undefined) {
        const v = Math.min(4, Math.max(0.25, round2(num(accion.velocidad))))
        if (!Number.isFinite(v)) throw new Error('`velocidad` inválida (0.25..4).')
        if (Math.abs((ajuste.velocidad ?? 1) - v) >= 0.01) {
          ajuste.velocidad = v === 1 ? undefined : v
          cambio = true
        }
      }
      if (accion.reversa !== undefined && !!ajuste.reversa !== !!accion.reversa) {
        ajuste.reversa = !!accion.reversa || undefined
        cambio = true
      }
      ajustes[accion.clipId] = ajuste
      return emitir(
        cambio,
        `Velocidad en ${accion.clipId}: ${ajuste.velocidad ?? 1}x${ajuste.reversa ? ' (reversa)' : ''}`
      )
    }

    case 'addText': {
      const id = accion.id?.trim() || `txt-${textos.length + 1}`
      const cand = normalizarTextos([
        {
          id,
          texto: accion.texto,
          desde: accion.desde,
          hasta: accion.hasta,
          plantilla: accion.plantilla,
          animacion: accion.animacion,
          anim: accion.anim,
          x: accion.x,
          y: accion.y,
          escala: accion.escala,
          color: accion.color,
          fondo: accion.fondo
        }
      ])[0]
      if (!cand) throw new Error('Overlay de texto inválido.')
      const idx = textos.findIndex((t) => t.id === cand.id)
      if (idx >= 0) {
        const igual = JSON.stringify(textos[idx]) === JSON.stringify(cand)
        textos[idx] = cand
        return emitir(!igual, `Texto actualizado ${cand.id}`)
      }
      textos.push(cand)
      return emitir(true, `Texto añadido ${cand.id}`)
    }

    case 'setSubtitles': {
      if (!Array.isArray(accion.subtitulos))
        throw new Error('Falta `subtitulos`: la lista de líneas ({texto, inicio, fin}).')
      const pos = calcularPosiciones(clipsBase, ajustes, orden)
      const lineas = accion.subtitulos.map((l, i) => {
        const texto = typeof l?.texto === 'string' ? l.texto.trim() : ''
        if (!texto) throw new Error(`La línea ${i + 1} no tiene \`texto\`.`)
        const inicio = num(l.inicio)
        const fin = num(l.fin)
        if (!Number.isFinite(inicio) || !Number.isFinite(fin) || inicio < 0 || fin <= inicio)
          throw new Error(`La línea ${i + 1} necesita \`inicio\` y \`fin\` en segundos, con \`fin\` después.`)
        return { inicio: round2(inicio), fin: round2(fin), texto }
      })
      const nuevas = normalizarSubtitulos(
        lineas.sort((a, b) => a.inicio - b.inicio).map((l, i) => anclarSubtitulo({ id: `sub-${i + 1}`, ...l }, pos))
      )
      const igual = JSON.stringify(subtitulos) === JSON.stringify(nuevas)
      subtitulos = nuevas
      return emitir(!igual, nuevas.length ? `Subtítulos: ${nuevas.length} líneas` : 'Sin subtítulos')
    }

    case 'setSubtitleStyle': {
      const pedido = accion.estilo && typeof accion.estilo === 'object' ? accion.estilo : undefined
      if (!pedido) throw new Error('Falta `estilo`.')
      const limpio = normalizarEstiloSubtitulo(pedido) ?? {}
      const fuera = Object.keys(pedido).filter((k) => !(k in limpio))
      if (fuera.length) throw new Error(`Valor no válido en el estilo de subtítulos: ${fuera.join(', ')}.`)
      const nuevo = normalizarEstiloSubtitulo({ ...subEstilo, ...limpio })
      const igual = JSON.stringify(subEstilo ?? {}) === JSON.stringify(nuevo ?? {})
      subEstilo = nuevo
      return emitir(!igual, `Estilo de subtítulos: ${Object.keys(limpio).join(', ')}`)
    }

    case 'setKeyframes': {
      if (accion.imagenId) {
        const keyframes = keyframesDeImagen(accion.keyframes)
        return cambiarImagen(
          accion.imagenId,
          (im) => ({ ...im, keyframes }),
          `Keyframes en ${accion.imagenId} (${keyframes.length})`
        )
      }
      if (!accion.clipId) throw new Error('`setKeyframes` requiere `clipId` o `imagenId`.')
      const { clipBase, ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const temp = limpiarAjuste({ ...ajuste, keyframes: accion.keyframes }, topeDeFuente(clipBase))
      const nextKfs = temp?.keyframes ?? []
      const igual = JSON.stringify(ajuste.keyframes ?? []) === JSON.stringify(nextKfs)
      ajuste.keyframes = nextKfs.length ? nextKfs : undefined
      ajustes[accion.clipId] = ajuste
      return emitir(!igual, `Keyframes en ${accion.clipId} (${nextKfs.length})`)
    }

    case 'setAnimation': {
      const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const { eff } = calcularPosiciones(clipsBase, ajustes, orden)
      const { id, largo, cambio } = animacionPedida(accion, eff)
      const nuevo = conAnimacion(ajuste, id, largo, cambio)
      ajustes[accion.clipId] = nuevo
      const tiene = (a: AjusteClip, g: GrupoAnimacion) => !!a.keyframes?.some((k) => k.grupo === g)
      const salen = ANIMACIONES_CLIP.filter((a) => a.id !== id && tiene(ajuste, a.id) && !tiene(nuevo, a.id))
      return emitir(
        nuevo !== ajuste,
        `Animación en ${accion.clipId}: ${id}${cambio.quitar ? ' quitada' : ''}${salen.length ? ` (sale ${salen.map((a) => es.animacionesClip[a.id]).join(', ')}, que choca con ella)` : ''}`
      )
    }

    case 'render': {
      const fmt = accion.formato !== undefined ? normalizarFormato(accion.formato) : undefined
      const exp = accion.exportar !== undefined ? normalizarExport(accion.exportar) : undefined
      let cambio = false
      if (fmt && fmt !== formato) {
        formato = fmt
        cambio = true
      }
      if (exp && JSON.stringify(exp) !== JSON.stringify(exportar)) {
        exportar = exp
        cambio = true
      }
      if (accion.soloAudio === undefined && accion.audioId === undefined)
        return emitir(cambio, `Render solicitado (${formato ?? 'actual'})`, { formato, exportar })
      // Solo el audio: la mezcla entera o un audio que esté en la línea.
      const pedido = normalizarSoloAudio(accion)
      if (!pedido) {
        if (accion.soloAudio === undefined)
          throw new Error('`render` con `audioId` necesita `soloAudio`: «wav» o «m4a».')
        throw new Error('`render` {soloAudio} es «wav» o «m4a».')
      }
      if (pedido.audioId && !audios.some((a) => a.id === pedido.audioId))
        throw new Error(`No hay un audio «${pedido.audioId}» en la línea de tiempo.`)
      return emitir(
        cambio,
        `Audio solicitado (${pedido.soloAudio}${pedido.audioId ? `, ${pedido.audioId}` : ', la mezcla entera'})`,
        { formato, exportar, ...pedido }
      )
    }

    case 'addMedia': {
      const ruta = rutaDeFuente(accion.ruta)
      if (!ruta) throw new Error('`addMedia` requiere `ruta`: un archivo dentro de la carpeta del proyecto.')
      const largo = largos[ruta]
      const nombre = ruta.slice(ruta.lastIndexOf('/') + 1)
      if (accion.medio === 'audio') {
        if (!(largo > 0)) throw new Error(`No sé cuánto dura «${ruta}»: ¿es un audio del proyecto?`)
        const d = num(accion.duracion) > 0 ? Math.min(num(accion.duracion), largo) : largo
        let i = 1
        while (audios.some((a) => a.id === `mus-${i}`)) i++
        const pista = limpiarAudio(
          audioAlInsertar({
            id: `mus-${i}`,
            nombre: nombre.replace(/\.[^.]+$/, ''),
            src: ruta,
            duracion: d,
            en: num(accion.en) || 0
          })
        )
        if (!pista) throw new Error('Audio inválido.')
        audios = [...audios, pista]
        return { ...emitir(true, `Audio añadido ${pista.id} (${pista.en} s)`), id: pista.id }
      }
      if (accion.medio === 'imagenSuperpuesta') {
        if (imagenes.length >= TOPE_IMAGENES) throw new Error(`Caben ${TOPE_IMAGENES} imágenes encima del video.`)
        let i = 1
        while (imagenes.some((im) => im.id === `img-${i}`)) i++
        const id = `img-${i}`
        const desde = accion.en ?? 0
        const tramo = tramoEncima(
          { desde: 0, hasta: 0 },
          { desde, hasta: num(desde) + (accion.duracion ?? SEGUNDOS_VIDEO.porDefecto) }
        )
        const [im] = normalizarImagenes([{ id, src: ruta, ...tramo, nombre: nombre.replace(/\.[^.]+$/, '') }])
        if (!im) throw new Error(`«${nombre}» no es una imagen (${EXT_IMAGEN.join(', ')}).`)
        imagenes = [...imagenes, im]
        return { ...emitir(true, `Imagen encima añadida ${id} (${im.desde}..${im.hasta} s)`), id }
      }
      if (accion.medio !== 'video' && accion.medio !== 'imagen')
        throw new Error('`addMedia` requiere `medio`: «video», «imagen», «audio» o «imagenSuperpuesta».')
      const medio = accion.medio
      const [fuente] = normalizarFuentes([{ id: 'nueva', ruta, tipo: medio }]) ?? []
      if (!fuente)
        throw new Error(
          `«${nombre}» no es ${medio === 'imagen' ? 'una imagen' : 'un video'} (${(medio === 'imagen' ? EXT_IMAGEN : EXT_VIDEO).join(', ')}).`
        )
      const hasta = hastaAlInsertar(medio, largo, accion.duracion)
      if (!hasta) throw new Error(`No sé cuánto dura «${ruta}»: ¿es un video del proyecto?`)
      const id = idDeFuenteNueva(medio, [...nombresBase, ...Object.keys(ajustes), ...orden])
      fuentes = [...(fuentes ?? []), { ...fuente, id }]
      const nueva: ClipRecorte = {
        ...ajusteBase(),
        nombre: id,
        ruta,
        duracion: medio === 'imagen' ? hasta : largo,
        tipo: medio,
        hasta
      }
      clipsBase.push(nueva)
      basePorNombre.set(id, nueva)
      nombresBase.add(id)
      ajustes[id] = { ...ajusteBase(), hasta }
      // Su lugar: el índice pedido, o la unión que empieza en `en` (o la primera después), o el final.
      let lugar = orden.length
      if (accion.indice !== undefined && Number.isInteger(accion.indice))
        lugar = Math.max(0, Math.min(orden.length, accion.indice))
      else if (Number.isFinite(num(accion.en))) {
        const pos = calcularPosiciones(clipsBase, ajustes, orden)
        const k = orden.findIndex((n) => {
          const b = pos.eff.findIndex((e) => e.c.nombre === n)
          return b >= 0 && pos.S[b] >= num(accion.en) - 0.01
        })
        if (k >= 0) lugar = k
      }
      orden = [...orden.slice(0, lugar), id, ...orden.slice(lugar)]
      return { ...emitir(true, `${medio === 'imagen' ? 'Imagen' : 'Video'} añadido ${id} (${hasta} s)`), id }
    }

    case 'setImage': {
      const cambio = ajusteDeImagen(accion)
      return cambiarImagen(
        accion.imagenId,
        (im) => ({ ...im, ...cambio }),
        `Imagen ${accion.imagenId}: ${Object.keys(cambio).join(', ')}`
      )
    }

    case 'addEffect': {
      if (efectos.length >= TOPE_EFECTOS) throw new Error(`Caben ${TOPE_EFECTOS} efectos encima del video.`)
      const { efecto, desde = 0 } = accion
      if (!esTipoEfecto(efecto))
        throw new Error(`No hay un efecto «${efecto}»: \`efecto\` es ${TIPOS_EFECTO.join(', ')}.`)
      let i = 1
      while (efectos.some((ef) => ef.id === `ef-${i}`)) i++
      const id = `ef-${i}`
      const hasta = accion.hasta ?? num(desde) + DURACION_EFECTO[efecto]
      const tramo = tramoEncima({ desde: 0, hasta: 0 }, { desde, hasta }, 'El efecto', MIN_EFECTO)
      const [ef] = normalizarEfectos([{ id, tipo: efecto, ...tramo, ...ajustesDeEfecto(efecto, accion) }])
      efectos = [...efectos, ef]
      return { ...emitir(true, `Efecto añadido ${id}: ${efecto} (${ef.desde}..${ef.hasta} s)`), id }
    }

    case 'setEffect': {
      const { efectoId, params, fila } = accion
      if (params === undefined && fila === undefined)
        throw new Error('`setEffect` cambia `params` o `fila`: falta alguno. Para su tramo, `move` y `trim`.')
      return cambiarEfecto(
        efectoId,
        (ef) => {
          const cambio = ajustesDeEfecto(ef.tipo, accion)
          return { ...ef, ...cambio, params: { ...ef.params, ...cambio.params } }
        },
        `Efecto ${efectoId}: ${[...Object.keys(params ?? {}), ...(fila === undefined ? [] : ['fila'])].join(', ')}`
      )
    }

    case 'setCover': {
      const archivo = typeof accion.archivo === 'string' ? accion.archivo.trim() : ''
      const ext = archivo.slice(archivo.lastIndexOf('.')).toLowerCase()
      if (!archivo || /^[a-z][a-z0-9+.-]*:\/\//i.test(archivo) || !EXT_PORTADA.includes(ext))
        throw new Error('`setCover` requiere `archivo`: una imagen del proyecto (.png, .jpg o .webp).')
      // La portada es un archivo aparte: el documento queda tal cual.
      return { doc: estado.doc, cambiado: false, detalle: `Portada desde ${archivo}`, portada: archivo }
    }

    case 'setVoiceLine':
    case 'regenVoiceLine': {
      // La voz vive en `voces/`, no en `recortes.json`: el documento queda tal cual. Las reglas son las del Editor.
      if (!estado.voces) throw new Error('Este video no tiene voz generada (`voces/personajes.json`).')
      const indice = num(accion.indice)
      if (accion.tipo === 'regenVoiceLine') {
        // Sin cambio: comprueba que la línea existe.
        editarLineaVoz(estado.voces, accion.clip, indice, {})
        return {
          doc: estado.doc,
          cambiado: false,
          detalle: `Regenerar la línea ${indice} de ${accion.clip}`,
          regenerarVoz: { clip: accion.clip, indice }
        }
      }
      if (accion.texto === undefined && accion.quien === undefined)
        throw new Error('`setVoiceLine` requiere `texto` o `quien`.')
      const voces = editarLineaVoz(estado.voces, accion.clip, indice, { texto: accion.texto, quien: accion.quien })
      const cambiado = voces !== estado.voces
      return {
        doc: estado.doc,
        cambiado,
        detalle: cambiado
          ? `Línea ${indice} de ${accion.clip} cambiada`
          : `La línea ${indice} de ${accion.clip} ya era así`,
        voces
      }
    }
  }
}
