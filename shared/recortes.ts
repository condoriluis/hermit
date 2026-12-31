/** Modelo compartido del editor de clips (frutinovela / cards con `clips`). Lo leen el servidor, la web y el agente. */

import { type EfectoEncima, normalizarEfectos } from './efectos.ts'
import { clamp, tiempoSrt } from './formato.ts'
import { SEGUNDOS_VIDEO } from './imagen-video.ts'
import {
  type IdAnimacion,
  IDS_VIEJOS,
  type IdEstiloSub,
  type IdViejoSub,
  MEDIDAS_SUB,
  type ParamsAnim
} from './subtitulos.ts'
import { es } from './textos/editor/es.ts'
import { textos } from './textos/index.ts'

/** Una pareja `[id, nombre]` cuyo nombre se lee al usarlo: el del idioma de ahora. */
const pareja = <T extends string>(id: T, nombre: () => string) =>
  Object.defineProperty([id, ''], 1, { get: nombre, enumerable: true }) as [T, string]

/** Hacia dónde se va lo que sale en Empuje y Latigazo; en Giro, el sentido («derecha»: el de las agujas del reloj). */
export type DirTransicion = 'izquierda' | 'derecha' | 'arriba' | 'abajo'
/** Los ajustes de una transición nueva (decisión 4 de la Spec 22.D), junto a `transicion`; solo lo que no es su valor
 *  por defecto (`PARAMS_TRANSICION`). `fuerza` va de 0 a 1. */
export type ParamsTransicion = { dir?: DirTransicion; curva?: NonNullable<ParamsAnim['curva']>; fuerza?: number }
export type CorteClip = { t: number; transicion?: string; transicionDur?: number; transicionParams?: ParamsTransicion }
export type Quita = [number, number]
export type FormatoVideo = 'vertical' | 'horizontal' | 'cuadrado'
export type CropClip = { x: number; y: number; w: number; h: number }
export type FiltroVisual = 'ninguno' | 'calido' | 'frio' | 'vivido' | 'cinematografico' | 'bn' | 'sepia' | 'vigneta'
export type AjusteColor = {
  brillo?: number
  contraste?: number
  saturacion?: number
  filtro?: FiltroVisual
  intensidad?: number
}
export type ResolucionExport = '720p' | '1080p' | '1440p' | '4k'
export type FpsExport = 24 | 30 | 60
export type BitrateExport = 'auto' | 'alta' | 'media' | 'ligera'
export type CodecExport = 'h264' | 'hevc'
export type AudioBitrateExport = '128k' | '192k' | '256k' | '320k'
export type ExportPreset = {
  resolucion?: ResolucionExport
  fps?: FpsExport
  bitrate?: BitrateExport
  /** Codec de video; sin definir = h264 (el más compatible). */
  codec?: CodecExport
  /** Bitrate del audio AAC; sin definir = 192k. */
  audioBitrate?: AudioBitrateExport
}
export type KeyframeTransform = {
  t: number
  escala?: number
  x?: number
  y?: number
  rotacion?: number
  opacidad?: number
  brillo?: number
  contraste?: number
  saturacion?: number
  intensidad?: number
  /** La curva del tramo que acaba en este keyframe (Spec 22.E1); sin ella, lineal. */
  curva?: CurvaAnim
  /** La animación de clip que lo puso (`ANIMACIONES_CLIP`): sus keyframes se cambian, estiran o quitan juntos. */
  grupo?: GrupoAnimacion
}

export type PalabraSub = {
  t: string
  s: number
  e: number
  /** Marcas del estilo que la declaró (karaoke del explicativo): negrita, caja de selección e ícono. */
  clave?: boolean
  caja?: boolean
  icono?: string | null
}
export type SubtituloItem = {
  id: string
  inicio: number
  fin: number
  texto: string
  palabras?: PalabraSub[]
  /** Fila en la línea de tiempo (0 = superior). */
  fila?: number
  /** Color del texto ya resuelto por la skill (el tema de la escena en que cae); sin él, el del estilo general. */
  color?: string
  /** Solo referencia: lo que la skill ya quemó en el video. Se ve en la línea, no se guarda ni se vuelve a dibujar. */
  ref?: boolean
  /** De una capa `ref` que el render del estilo vuelve a dibujar con lo cambiado (Spec 15.P): sus palabras y su tramo
   *  se editan, y se guardan en `public/edicion.json` (`capas`). */
  editable?: boolean
  /** La línea como la hizo el estilo, para marcar que cambió y restaurarla. */
  estilo?: { texto: string; inicio: number; fin: number }
  /** La caja de cada pieza (`cajasDePiezas`) y dónde la dibuja el estilo (`lugarDe`), para avisar si no cabe o se tapa. */
  cajas?: (Caja | null)[]
  lugar?: string
  /** Lo que el servidor midió al abrir: no cabe ni con la letra mínima (`noCabeLaFila`). */
  noCabe?: boolean
  /** Dónde está en su clip (Spec 15.E): con ella, la línea se mueve con el clip (`proyectarSubtitulos`). */
  ancla?: AnclaSub
}

/**
 * Una línea anclada a su clip: el bloque (`clip`, el id de la línea de tiempo, también el de una copia) y sus palabras en
 * segundos de la fuente. Lo que dice la línea en la salida (`inicio`, `fin`, `texto`, `palabras`) sale de aquí con el
 * montaje de ahora; sin ancla (los proyectos de antes, o lo que no cae sobre un clip), la línea va donde diga.
 */
export type AnclaSub = { clip: string; palabras: PalabraSub[] }

/**
 * Los 8 estilos de subtítulos del Editor (Spec 22.C1), con su nombre en la interfaz: lo que dibuja cada uno está en
 * `MEDIDAS_SUB.estilos`. Un proyecto de antes guarda el id de su plantilla vieja (`IDS_VIEJOS`) y abre con el estilo
 * que le toca.
 */
export type PlantillaSub = IdEstiloSub | IdViejoSub
export const PLANTILLAS_SUB: { id: IdEstiloSub; nombre: string }[] = [
  {
    id: 'nitido',
    get nombre() {
      return textos('editor').estilos.nitido
    }
  },
  {
    id: 'placa',
    get nombre() {
      return textos('editor').estilos.placa
    }
  },
  {
    id: 'susurro',
    get nombre() {
      return textos('editor').estilos.susurro
    }
  },
  {
    id: 'marcador',
    get nombre() {
      return textos('editor').estilos.marcador
    }
  },
  {
    id: 'halo',
    get nombre() {
      return textos('editor').estilos.halo
    }
  },
  {
    id: 'relieve',
    get nombre() {
      return textos('editor').estilos.relieve
    }
  },
  {
    id: 'bloque',
    get nombre() {
      return textos('editor').estilos.bloque
    }
  },
  {
    id: 'una-a-una',
    get nombre() {
      return textos('editor').estilos['una-a-una']
    }
  }
]
const PLANTILLAS_SUB_SET = new Set<string>([...PLANTILLAS_SUB.map((p) => p.id), ...Object.keys(IDS_VIEJOS)])
export type EstiloSubtitulo = {
  plantilla?: PlantillaSub
  tamano?: number
  color?: string
  acento?: string
  posicionY?: number
  /** El máximo de renglones (1-3): un subtítulo más largo se parte en páginas de renglones parejos. Sin él (los
   *  proyectos de antes), sin límite. */
  renglones?: number
  /** Tipografía de los subtítulos (id de `FUENTES_TEXTO`); sin definir = Inter. */
  fuente?: FuenteTexto
  /** Color de la caja de selección de la palabra marcada (`caja`), #rrggbb; sin él no se dibuja caja. */
  cajaColor?: string
  /** Los colores del karaoke palabra a palabra del estilo (la que suena, las dichas y las que faltan), #rrggbb;
   *  cuando la declaración los trae, el Editor ofrece sus tres selectores en vez del color y la caja sueltos. */
  colores?: { activa?: string; resto?: string; inactiva?: string }
  // Lo que se edita de cada estilo (Spec 22.C1), con el rango de `MEDIDAS_SUB.rangos`; sin el campo, el del estilo.
  /** En mayúsculas o como está escrito. */
  mayusculas?: boolean
  /** El espaciado de letras, en `em`. */
  espaciado?: number
  /** El trazo alrededor de la letra, en `em`, y su color. */
  trazo?: number
  trazoColor?: string
  /** La sombra dura: su opacidad (0-1) y lo que se desplaza abajo a la derecha, en `em`. */
  sombra?: number
  sombraDist?: number
  /** El fondo: su color, su opacidad (0-1) y su radio en `em`. Con opacidad en un estilo sin fondo, una placa por
   *  renglón. */
  fondoColor?: string
  fondoOpacidad?: number
  fondoRadio?: number
  /** La animación de cada subtítulo (Spec 22.C2) y lo que se cambió de ella; sin ella, la de su estilo. */
  animacion?: AnimacionTexto
  anim?: ParamsAnim
}

export type PlantillaTexto = 'titulo' | 'etiqueta' | 'pill' | 'minimal'
export type AnimacionTexto = IdAnimacion
/**
 * Las 6 animaciones de subtítulos y textos (Spec 22.C2), con su nombre en el Editor, y «Ninguna», la de apagado. Lo que
 * hace cada una está en `MEDIDAS_SUB.animaciones`; `fade`, `pop` y `slide` son los ids de antes.
 */
export const ANIMACIONES_TEXTO: { id: AnimacionTexto; nombre: string }[] = [
  {
    id: 'fade',
    get nombre() {
      return textos('editor').animacionesTexto.fade
    }
  },
  {
    id: 'pop',
    get nombre() {
      return textos('editor').animacionesTexto.pop
    }
  },
  {
    id: 'slide',
    get nombre() {
      return textos('editor').animacionesTexto.slide
    }
  },
  {
    id: 'zoom',
    get nombre() {
      return textos('editor').animacionesTexto.zoom
    }
  },
  {
    id: 'palabras',
    get nombre() {
      return textos('editor').animacionesTexto.palabras
    }
  },
  {
    id: 'maquina',
    get nombre() {
      return textos('editor').animacionesTexto.maquina
    }
  },
  {
    id: 'ninguna',
    get nombre() {
      return textos('editor').animacionesTexto.ninguna
    }
  }
]
const ANIMACIONES_SET = new Set<string>(ANIMACIONES_TEXTO.map((a) => a.id))
/** Las curvas de una animación, con su nombre en el Editor. */
export type CurvaAnim = NonNullable<ParamsAnim['curva']>
export const CURVAS_ANIM: { id: CurvaAnim; nombre: string }[] = [
  {
    id: 'suave',
    get nombre() {
      return textos('editor').curvas.suave
    }
  },
  {
    id: 'lineal',
    get nombre() {
      return textos('editor').curvas.lineal
    }
  },
  {
    id: 'pausada',
    get nombre() {
      return textos('editor').curvas.pausada
    }
  }
]
/**
 * El avance con curva (0-1) a un avance de tiempo `u`: `suave` frena al final, `pausada` arranca y frena. La misma cuenta
 * que `curvaAnim` de la capa y `curva_anim` de `unir.py`.
 */
export function curvaAnim(curva: CurvaAnim, u: number): number {
  const x = u <= 0 ? 0 : u >= 1 ? 1 : u
  if (curva === 'lineal') return x
  if (curva === 'pausada') {
    if (x < 0.5) return 4 * x * x * x
    const y = 2 - 2 * x
    return 1 - (y * y * y) / 2
  }
  const y = 1 - x
  return 1 - y * y * y
}
/** Fuentes de los textos overlay y subtítulos: las mismas que quema `unir.py` desde `video-base/assets/fonts`
 *  (el registro completo con su soporte por motor está en `shared/fuentes.ts`).
 *  texto-fijo: nombres propios. */
export const FUENTES_TEXTO = [
  { id: 'inter', nombre: 'Inter', familia: 'Inter ExtraBold' },
  { id: 'anton', nombre: 'Anton', familia: 'Anton' },
  { id: 'archivo', nombre: 'Archivo Black', familia: 'Archivo Black' },
  { id: 'bebas', nombre: 'Bebas Neue', familia: 'Bebas Neue' },
  { id: 'varela', nombre: 'Varela Round', familia: 'Varela Round' },
  { id: 'courier', nombre: 'Courier Prime', familia: 'Courier Prime' },
  { id: 'figtree', nombre: 'Figtree', familia: 'Figtree' },
  { id: 'jbmono', nombre: 'JetBrains Mono', familia: 'JetBrains Mono' },
  { id: 'marcador', nombre: 'Permanent Marker', familia: 'Permanent Marker' },
  { id: 'lilita', nombre: 'Lilita One', familia: 'Lilita One' },
  { id: 'silkscreen', nombre: 'Silkscreen', familia: 'Silkscreen' },
  { id: 'newsreader', nombre: 'Newsreader', familia: 'Newsreader' },
  { id: 'playfair', nombre: 'Playfair Display', familia: 'Playfair Display' },
  { id: 'arimo', nombre: 'Arimo', familia: 'Arimo' },
  { id: 'bodoni', nombre: 'Bodoni Moda', familia: 'Bodoni Moda' },
  { id: 'caveat', nombre: 'Caveat', familia: 'Caveat' },
  { id: 'archivo-var', nombre: 'Archivo', familia: 'Archivo' }
] as const
export type FuenteTexto = (typeof FUENTES_TEXTO)[number]['id']
const FUENTES_TEXTO_SET = new Set<string>(FUENTES_TEXTO.map((f) => f.id))
export function familiaFuenteTexto(id: string | undefined): string | undefined {
  return FUENTES_TEXTO.find((f) => f.id === id)?.familia
}
export type OverlayTexto = {
  id: string
  texto: string
  desde: number
  hasta: number
  plantilla?: PlantillaTexto
  x?: number
  y?: number
  escala?: number
  color?: string
  fondo?: string
  animacion?: AnimacionTexto
  /** Lo que se cambió de su animación (Spec 22.C2). Sin él, un `fade`, `pop` o `slide` de antes se anima como antes. */
  anim?: ParamsAnim
  /** Su letra en px de video, sin depender de los subtítulos. Sin él (los textos de antes), el 90 % de la de ellos. */
  tamano?: number
  /** Fila en la línea de tiempo (0 = superior). */
  fila?: number
  /** Tipografía del texto (id de `FUENTES_TEXTO`); sin definir = Inter. */
  fuente?: FuenteTexto
  /** Solo referencia: lo que la skill ya quemó en el video. Se ve en la línea, no se guarda ni se vuelve a quemar. */
  ref?: boolean
  /** De una fila declarada (`ref`): el tipo de su capa si no es `texto` (una tarjeta o un material). */
  capa?: 'tarjeta' | 'material'
  /** De una capa `ref` que el render del estilo vuelve a dibujar con lo cambiado (Spec 15.P): sus palabras y su tramo
   *  se editan, y se guardan en `public/edicion.json` (`capas`). */
  editable?: boolean
  /** Los textos de una tarjeta editable, uno por campo; `texto` es todos juntos. */
  textos?: string[]
  /** La capa como la hizo el estilo, para marcar que cambió y restaurarla. */
  estilo?: { texto: string; desde: number; hasta: number; textos?: string[] }
  /** La caja de cada pieza (`cajasDePiezas`) y dónde la dibuja el estilo (`lugarDe`), para avisar si no cabe o se tapa. */
  cajas?: (Caja | null)[]
  lugar?: string
  /** Lo que el servidor midió al abrir: no cabe ni con la letra mínima (`noCabeLaFila`). */
  noCabe?: boolean
  /** De un material (`ref`) que se puede cambiar por otro archivo (issue 662): el id de su hueco. Un clip que sale en
   *  varias tomas son varias filas con el mismo hueco: cambian juntas (`cambiarMaterial`). */
  hueco?: string
  /** Ese hueco es de una foto: un clip no vale. */
  soloFoto?: boolean
  /** El archivo de la persona que va en su lugar. Sin él, el del estilo. */
  material?: MaterialCambiado
  /** El archivo de `material` ya no está: el monitor enseña el del estilo y no se exporta hasta elegir otro. */
  falta?: boolean
  /** El nombre de un archivo de la persona que se quedó sin sitio: el agente cambió lo que había aquí. */
  sinSitio?: string
}

/**
 * El archivo que la persona puso en lugar de una foto o un clip del estilo (`public/edicion.json` → `material`, por el id
 * de su hueco): una copia en `public/tuyo/`, con lo que mide ya girada como se ve. `x` e `y` (0 a 1) dicen qué parte
 * queda dentro, y `zoom` (1 a 3) la acerca; siempre llena su sitio. `desde` es el segundo en que empieza un clip.
 * `unico`: el archivo del estilo salía una sola vez, así que el cambio lo sigue si el agente mueve su escena.
 */
export type MaterialCambiado = {
  src: string
  tipo: 'foto' | 'clip'
  nombre: string
  x: number
  y: number
  zoom: number
  desde?: number
  ancho?: number
  alto?: number
  dura?: number
  unico?: boolean
}
/** Un hueco como lo declara el director en `src/edicion.json` → `huecos`. */
export type HuecoDeclarado = { tipo?: unknown; ref?: unknown; fuente?: unknown }

/** Las copias que hace Hermit en `public/tuyo/`, por el contenido: las únicas que dibuja la plantilla. */
const FOTO_TUYA = /^tuyo\/medio-[0-9a-f]{16}\.(png|jpe?g|webp)$/
const CLIP_TUYO = /^tuyo\/medio-[0-9a-f]{16}\.(mp4|mov|webm)$/

/** Un material cambiado, con solo lo que vale. Es la regla de la plantilla (`plantilla/src/material.ts`). */
export function normalizarMaterial(v: unknown): MaterialCambiado | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const o = v as Record<string, unknown>
  const src = typeof o.src === 'string' ? o.src : ''
  const tipo =
    o.tipo === 'foto' && FOTO_TUYA.test(src) ? 'foto' : o.tipo === 'clip' && CLIP_TUYO.test(src) ? 'clip' : undefined
  if (!tipo) return undefined
  const entre = (k: string, min: number, max: number, si: number) =>
    typeof o[k] === 'number' && Number.isFinite(o[k]) ? clamp(Math.round((o[k] as number) * 1000) / 1000, min, max) : si
  const medida = (k: 'ancho' | 'alto' | 'dura') => (entre(k, 0, 86400, 0) > 0 ? { [k]: entre(k, 0, 86400, 0) } : {})
  return {
    src,
    tipo,
    nombre: (typeof o.nombre === 'string' && o.nombre.trim() ? o.nombre.trim() : src.slice(5)).slice(0, 120),
    x: entre('x', 0, 1, 0.5),
    y: entre('y', 0, 1, 0.5),
    zoom: entre('zoom', 1, 3, 1),
    ...(tipo === 'clip' ? { desde: entre('desde', 0, 86400, 0) } : {}),
    ...medida('ancho'),
    ...medida('alto'),
    ...(tipo === 'clip' ? medida('dura') : {}),
    ...(o.unico === true ? { unico: true } : {})
  }
}

/** De qué archivo del estilo es un hueco: lo que va antes del guion. Lo de después, de qué momento del video. */
export const archivoDelHueco = (id: string) => id.split('-')[0]

/**
 * El cambio de cada hueco de ahora, y con qué `clave` está guardado: la del hueco o, si su archivo sale una sola vez y
 * el cambio se hizo también así (`unico`), la que tenía antes de que el agente moviera su escena. Uno que no se sabe de
 * cuál es no se aplica a ninguno. Es la regla de la plantilla (`cambiosDe` de `plantilla/src/material.ts`).
 */
export function materialVigente(
  huecos: Record<string, HuecoDeclarado>,
  material: Record<string, unknown>
): Record<string, { clave: string; cambio: MaterialCambiado }> {
  const ids = Object.keys(huecos)
  const out: Record<string, { clave: string; cambio: MaterialCambiado }> = {}
  const delMismo = (lista: string[], id: string) => lista.filter((x) => archivoDelHueco(x) === archivoDelHueco(id))
  for (const id of ids) {
    let clave = Object.hasOwn(material, id) ? id : undefined
    if (!clave && delMismo(ids, id).length === 1) {
      const suyos = delMismo(Object.keys(material), id).filter((x) => normalizarMaterial(material[x])?.unico)
      if (suyos.length === 1) clave = suyos[0]
    }
    const cambio = clave ? normalizarMaterial(material[clave]) : undefined
    if (clave && cambio && !(cambio.tipo === 'clip' && huecos[id]?.tipo === 'foto')) out[id] = { clave, cambio }
  }
  return out
}

/** Los segundos que le faltan a un clip de la persona para llenar un hueco de `largo` segundos (0: alcanza). */
export const leFaltan = (m: MaterialCambiado, largo: number) =>
  m.tipo === 'clip' && m.dura ? Math.max(0, Math.round((largo - (m.dura - (m.desde ?? 0))) * 10) / 10) : 0

/**
 * Los tipos de capa que entiende el Editor en la declaración de un estilo (`src/edicion.json`, Spec 15.O): el contrato
 * está en `docs/agents/editor-declaracion.md`. Un `adorno` no es fila: no tiene texto ni archivo que mostrar.
 */
export const TIPOS_CAPA = ['texto', 'tarjeta', 'subtitulo', 'material', 'adorno'] as const
export type TipoCapa = (typeof TIPOS_CAPA)[number]
/**
 * Cada nombre de `pieza` que escribe algún estilo, con su tipo. Es la tabla del documento y la de
 * `skills/video-base/scripts/declaracion.py` (`server/declaracion.test.ts` comprueba que son la misma).
 * texto-fijo: son los ids de la declaración, no se enseñan.
 */
export const PIEZAS_DECLARADAS: Record<string, TipoCapa> = {
  texto: 'texto',
  textos: 'texto',
  puesto: 'texto',
  titular: 'texto',
  eslogan: 'texto',
  cta: 'texto',
  nombre: 'texto',
  sitio: 'texto',
  oferta: 'texto',
  marca: 'texto',
  tarjeta: 'tarjeta',
  subtitulo: 'subtitulo',
  subtitulos: 'subtitulo',
  material: 'material',
  fondo: 'material',
  logo: 'material',
  adorno: 'adorno',
  capa: 'adorno',
  flash: 'adorno',
  ghost: 'adorno',
  glow: 'adorno',
  velo: 'adorno',
  vignette: 'adorno',
  progreso: 'adorno',
  subrayado: 'adorno'
}
/** El tipo de capa de un nombre de pieza, o nada si no está en la tabla (esa capa no es fila). */
export function tipoDePieza(pieza: unknown): TipoCapa | undefined {
  return typeof pieza === 'string' && Object.hasOwn(PIEZAS_DECLARADAS, pieza) ? PIEZAS_DECLARADAS[pieza] : undefined
}

/**
 * Las capas que el Editor deja editar (Spec 15.P): sus palabras y su tramo. Una capa lo es si la declaración la marca
 * `editable` —su estilo lee lo cambiado al dibujarla— y es de uno de estos tipos. El adorno, nunca; de un material no se
 * edita el texto ni el tramo: se cambia su archivo, si declara un `hueco` (`MaterialCambiado`).
 */
export const TIPOS_EDITABLES: readonly TipoCapa[] = ['texto', 'tarjeta', 'subtitulo']

/**
 * Lo que el Editor cambió de una capa del estilo, en `public/edicion.json` → `capas[<id>]`: cuadros enteros, y la
 * `huella` de la versión del estilo sobre la que se hizo (`huellaDeCapa`).
 */
export type CambioDeCapa = { texto?: string; textos?: (string | null)[]; f0?: number; f1?: number; huella?: string }

const ENTIDADES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/**
 * Los textos visibles de una capa, en orden: cada tramo de texto entre etiquetas que no está vacío, con sus entidades
 * leídas y sus espacios juntos. Un título es una pieza; una línea de karaoke, una por palabra; una tarjeta, una por
 * texto. La plantilla de Publicidad tiene la misma (`plantilla/src/edicion.ts`), y `server/edicion-capas.test.ts`
 * comprueba que dicen lo mismo.
 */
export function piezasDeTexto(html: unknown): string[] {
  return piezasLeidas(html, (t) => t.replace(/\s+/g, ' ').trim())
}

/**
 * Las mismas piezas de `piezasDeTexto`, con sus saltos de línea: los que dibuja el estilo (un `\n` en un texto con
 * `pre-line`, como la tarjeta del expediente) llegan así al campo del Editor, y vuelven igual al guardar. Los espacios
 * juntos son uno, y un salto con sus espacios alrededor, un salto. Son tantas como las de `piezasDeTexto` (la huella
 * sigue leyendo aquellas, en una línea: no cambia por un salto).
 */
export function piezasConSaltos(html: unknown): string[] {
  return piezasLeidas(html, textoConSaltos)
}

/** Un texto con sus saltos de línea, como lo guarda `capas`: los espacios juntos son uno, y un salto, uno. */
export const textoConSaltos = (t: string) =>
  t
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim()

function piezasLeidas(html: unknown, limpiar: (t: string) => string): string[] {
  if (typeof html !== 'string') return []
  return html
    .split(/<[^>]*>/)
    .map((t) =>
      t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (e, c: string) =>
        c[0] === '#'
          ? String.fromCodePoint(c[1] === 'x' || c[1] === 'X' ? Number.parseInt(c.slice(2), 16) : Number(c.slice(1)))
          : (ENTIDADES[c.toLowerCase()] ?? e)
      )
    )
    .filter((t) => t.trim())
    .map(limpiar)
}

/**
 * La caja de un texto editable, como la midió el director (`data-caja="<ancho> <tam> <em> <renglones>"`, issue 186): el
 * ancho en px, la letra del estilo en px, lo que ocupa cada carácter en em y los renglones que parte el estilo. Las cinco
 * plantillas con capas editables tienen la misma regla (`plantilla/src/edicion.ts`), y `server/capas-ajuste.test.ts`
 * comprueba que dicen lo mismo que esta.
 */
export type Caja = { ancho: number; tam: number; em: number; renglones: number }

/** La caja de un `data-caja`, o undefined si no está o está mal. */
export const leerCaja = (v: unknown): Caja | undefined => {
  if (typeof v !== 'string') return undefined
  const n = v.trim().split(/\s+/).map(Number)
  if (n.length !== 4 || !n.every((x) => Number.isFinite(x) && x > 0)) return undefined
  return { ancho: n[0], tam: n[1], em: n[2], renglones: Math.max(1, Math.floor(n[3])) }
}

/** La letra más chica que se usa, como parte de la del estilo: un 70 %, redondeado hacia arriba. */
const LETRA_MINIMA = 0.7
const minima = (caja: Caja) => Math.min(Math.floor(caja.tam), Math.ceil(caja.tam * LETRA_MINIMA))

/** Cuántos renglones ocupa `texto` con la letra `tam` en la caja (Infinity si algo no cabe en el ancho). */
function renglonesCon(texto: string, tam: number, caja: Caja): number {
  const max = caja.ancho / (caja.em * tam)
  let n = 0
  for (const linea of texto.split('\n')) {
    n++
    if (caja.renglones <= 1) {
      if ([...linea].length > max) return Number.POSITIVE_INFINITY
      continue
    }
    let va = 0
    for (const palabra of linea.split(' ').filter(Boolean)) {
      const l = [...palabra].length
      if (l > max) return Number.POSITIVE_INFINITY
      if (va && va + 1 + l > max) {
        n++
        va = l
      } else va += (va ? 1 : 0) + l
    }
  }
  return n
}

/** La letra con que `texto` cabe en su caja: la del estilo si cabe, la más grande con que cabe si no, y nunca menos de
 *  la mínima. Un salto escrito es un renglón como cualquiera. */
export function tamQueCabe(texto: string, caja: Caja): number {
  let tam = Math.floor(caja.tam)
  while (tam > minima(caja) && renglonesCon(texto, tam, caja) > caja.renglones) tam--
  return tam
}

/** Si `texto` cabe en su caja con la letra de `tamQueCabe`: si no, ni con la mínima. */
export const cabeEnSuCaja = (texto: string, caja: Caja): boolean =>
  renglonesCon(texto, tamQueCabe(texto, caja), caja) <= caja.renglones

const VACIAS = /^<(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)\b/i

/** La caja de cada pieza de texto (las de `piezasDeTexto`, en su orden): la del elemento con `data-caja` más cercano
 *  que la contiene, o null. */
export function cajasDePiezas(html: unknown): (Caja | null)[] {
  if (typeof html !== 'string') return []
  const pila: (Caja | null)[] = [null]
  const fuera: (Caja | null)[] = []
  for (const t of html.split(/(<[^>]*>)/)) {
    if (!t) continue
    if (!t.startsWith('<')) {
      if (t.replace(/&nbsp;/gi, ' ').trim()) fuera.push(pila[pila.length - 1])
    } else if (t.startsWith('</')) {
      if (pila.length > 1) pila.pop()
    } else if (!VACIAS.test(t) && !t.endsWith('/>') && !t.startsWith('<!'))
      pila.push(leerCaja(/\sdata-caja="([^"]*)"/.exec(t)?.[1]) ?? pila[pila.length - 1])
  }
  return fuera
}

/** Dónde dibuja el estilo una capa: la posición que declara su elemento de fuera (`top`, `bottom`, `left`, `right`,
 *  `transform`), en orden. Dos capas del mismo tipo con el mismo lugar se tapan si están a la vez (`seTapan`). */
export function lugarDe(html: unknown): string {
  if (typeof html !== 'string') return ''
  const estilo = /^\s*<[^>]*\sstyle="([^"]*)"/.exec(html)?.[1] ?? ''
  return estilo
    .split(';')
    .map((d) => d.trim().replace(/\s*:\s*/, ':'))
    .filter((d) => /^(top|bottom|left|right|transform):/.test(d))
    .sort()
    .join(';')
}

/**
 * Si una fila editable cambiada no cabe en su caja ni con la letra mínima: la misma regla con que la plantilla la dibuja
 * recortada (`data-no-cabe`). Solo cuenta lo que cambió (lo del estilo quedó como lo dejó el director). En una tarjeta,
 * cada texto con la caja de su pieza; en un título o una línea, todo con la primera caja de la capa. Una línea de
 * subtítulos va en un renglón: su salto es un espacio.
 */
export function noCabeLaFila(f: {
  texto: string
  textos?: string[]
  estilo?: { texto: string; textos?: string[] }
  cajas?: (Caja | null)[]
  subtitulo?: boolean
}): boolean {
  const cajas = f.cajas ?? []
  if (f.textos)
    return f.textos.some((t, k) => {
      const caja = cajas[k]
      const nuevo = textoConSaltos(t)
      return !!caja && !!nuevo && nuevo !== textoConSaltos(f.estilo?.textos?.[k] ?? '') && !cabeEnSuCaja(nuevo, caja)
    })
  const caja = cajas.find(Boolean)
  const limpiar = (t: string) => (f.subtitulo ? t.replace(/\s+/g, ' ').trim() : textoConSaltos(t))
  const nuevo = limpiar(f.texto)
  return !!caja && !!nuevo && nuevo !== limpiar(f.estilo?.texto ?? '') && !cabeEnSuCaja(nuevo, caja)
}

/**
 * Las capas del estilo que se tapan con otra: del mismo tipo del contrato (`texto`, `tarjeta`, `subtitulo`), con el
 * mismo lugar (`lugarDe`, que no esté vacío) y a la vez (sus tramos se pisan, no solo se tocan). Un subtítulo alargado
 * sobre el siguiente, o dos títulos en la misma escena.
 */
export function seTapan(
  filas: { id: string; tipo: string; lugar?: string; desde: number; hasta: number }[]
): Set<string> {
  const fuera = new Set<string>()
  for (const [i, a] of filas.entries())
    for (const b of filas.slice(i + 1))
      if (a.lugar && a.tipo === b.tipo && a.lugar === b.lugar && a.desde < b.hasta && b.desde < a.hasta) {
        fuera.add(a.id)
        fuera.add(b.id)
      }
  return fuera
}

const cuadro = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined)

/**
 * La huella de una versión de una capa del estilo: su pieza, sus textos visibles y sus cuadros, en 8 cifras
 * hexadecimales (FNV-1a de 32 bits). Un cambio guardado lleva la de la capa sobre la que se hizo y solo se aplica si la
 * capa con ese id sigue siendo esa: si el agente rehace la declaración en la misma carpeta, un `c24` que ya es otra
 * capa no recibe lo de la vieja. La plantilla de Publicidad tiene la misma (`plantilla/src/edicion.ts`), y
 * `server/edicion-capas.test.ts` comprueba que dan lo mismo.
 */
export function huellaDeCapa(pieza: unknown, html: unknown, f0: unknown, f1: unknown): string {
  const s = JSON.stringify([
    typeof pieza === 'string' ? pieza : '',
    piezasDeTexto(html),
    Math.round(Number(f0)) || 0,
    Math.round(Number(f1)) || 0
  ])
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * El cambio de una capa leído de `public/edicion.json`, con solo lo que tiene su tipo: un `texto` que no esté vacío,
 * unos `textos` (lo que no es texto queda `null`: ahí manda el del estilo) y cuadros enteros no negativos. Lo demás se
 * ignora; sin nada válido, `undefined`. La `huella` viaja con el cambio (sola no es uno). La plantilla lo lee con las
 * mismas reglas.
 */
export function cambioDeCapa(v: unknown): CambioDeCapa | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const o = v as Record<string, unknown>
  const c: CambioDeCapa = {}
  if (typeof o.texto === 'string' && o.texto.trim()) c.texto = o.texto.trim()
  if (Array.isArray(o.textos)) c.textos = o.textos.map((t) => (typeof t === 'string' ? t.trim() : null))
  const f0 = cuadro(o.f0)
  const f1 = cuadro(o.f1)
  if (f0 !== undefined) c.f0 = f0
  if (f1 !== undefined) c.f1 = f1
  if (!Object.keys(c).length) return undefined
  if (typeof o.huella === 'string' && o.huella) c.huella = o.huella
  return c
}

/** Si una fila editable ya no es como la hizo el estilo (sus palabras o su tramo): la marca «cambiada» del Editor. */
export function capaCambiada(f: OverlayTexto | SubtituloItem | undefined): boolean {
  if (f && 'hueco' in f && f.hueco) return !!f.material
  if (!f?.editable || !f.estilo) return false
  if ('inicio' in f) {
    const e = f.estilo as NonNullable<SubtituloItem['estilo']>
    return f.texto !== e.texto || f.inicio !== e.inicio || f.fin !== e.fin
  }
  const e = f.estilo as NonNullable<OverlayTexto['estilo']>
  // Una tarjeta se compara por sus textos: su `texto` es solo todos juntos.
  const palabras = e.textos ? JSON.stringify(f.textos ?? []) !== JSON.stringify(e.textos) : f.texto !== e.texto
  return palabras || f.desde !== e.desde || f.hasta !== e.hasta
}

/** Las filas propias que caben, y las de referencia (las de un estilo del motor son muchas: no les quitan sitio). */
const TOPE_TEXTOS = 40
const TOPE_SUBTITULOS = 200
const TOPE_REF = 400

export type AjusteClip = {
  desde: number
  hasta: number
  transicion: string
  /** Duración de la transición saliente (0.15..2.0 s; sin ella, la de su tipo: `duracionTransicion`). */
  transicionDur?: number
  transicionParams?: ParamsTransicion
  quita: Quita[]
  cortes: CorteClip[]
  /** Si este bloque es una copia/instancia virtual (duplicado o freeze), apunta al `esc-NN` original. */
  fuente?: string
  /** Velocidad de reproducción (0.25..4, default 1). */
  velocidad?: number
  /** Reproducir en reversa. */
  reversa?: boolean
  /** Si está definido, este clip congela el fotograma de ese segundo de su fuente. */
  congelarEn?: number
  /** Recorte espacial normalizado (0..1). */
  crop?: CropClip
  /** Ajustes visuales, color y filtro aplicado al clip. */
  color?: AjusteColor
  /** Keyframes de transformación y color/intensidad en segundos relativos al inicio del bloque en salida. */
  keyframes?: KeyframeTransform[]
  /** Volumen del audio original (1 = normal, 0 = silencio). */
  volumen: number
  /** Silencia el audio original del clip. */
  silencio: boolean
  /** Audio desprendido de la imagen (la pista de audio se edita aparte). */
  audioSeparado: boolean
  /** Desfase del audio del clip en segundos respecto al video (0 = sincronizado). */
  audioOffset?: number
  fadeIn: number
  fadeOut: number
}

export type PistaAudio = {
  id: string
  nombre: string
  /** Ruta del archivo de audio/video fuente (relativa al proyecto o absoluta). */
  src: string
  /** Segundo de inicio dentro de la fuente. */
  inicio: number
  /** Segundo de fin dentro de la fuente (0 = hasta el final). */
  fin: number
  /** Dónde entra en la línea de tiempo de salida. */
  en: number
  volumen: number
  silencio: boolean
  fadeIn: number
  fadeOut: number
  /** Atenuación automática (0..0.95) cuando suena voz en un clip (p. ej. 0.65 = baja 65%). */
  ducking?: number
  /** Si viene de separar el audio de un clip. */
  origenClip?: string
  /** Velocidad del tramo (0.25..4; sin ella, 1): la del clip del que se separó. Dura `(fin - inicio) / velocidad`. */
  velocidad?: number
  /** Suena al revés, de `fin` a `inicio`: la de un clip en reversa. Solo con `origenClip` y con su `fin`. */
  reversa?: boolean
  /** Fila de audio elegida a mano al arrastrarla entre pistas; sin ella se reparte sola por solape. */
  carril?: number
}

export type RecortesV1 = Record<
  string,
  Partial<{ desde: number; hasta: number; transicion: string; quita: unknown; cortes: unknown }>
>
export type EstadoPista = { oculta?: boolean; silenciada?: boolean; bloqueada?: boolean }
/** Estado de una fila de audio concreta (`voz` o su número): `mudos` son las piezas que la fila silenció al activarse. */
export type EstadoPistaAudio = EstadoPista & { mudos?: string[] }
/** Lo que es una fuente declarada de la pista principal (Spec 15.H). */
export type TipoFuente = 'video' | 'imagen'
/**
 * Una fuente declarada en `recortes.json` (`fuentes`): un video o una imagen del proyecto que va en la pista principal,
 * además de los que se descubren (`clips/esc-NN.mp4`, los MP4 del estilo). `ruta` es relativa a la carpeta del proyecto.
 * Sus ajustes van en `clips[id]`, como los de cualquier clip; el `hasta` de una imagen es lo que dura. `nombre`, si lo
 * trae, es el que se enseña (el de «Mis imágenes»: su copia se llama por su contenido); el export no lo lee.
 */
export type FuenteDeclarada = { id: string; ruta: string; tipo: TipoFuente; nombre?: string }
/**
 * Lo que contesta `POST /api/recortes/importar` (un archivo de la computadora, Spec 15.I): qué es, su nombre, dónde quedó
 * (`src`, relativo al proyecto: `audio/`, `videos/` o `imagenes/`) y lo que dura. Un video trae además su tamaño y sus
 * cuadros por segundo, de ffprobe: de ahí sale el formato de un proyecto que empieza vacío.
 */
export type MedioImportado = {
  medio: TipoFuente | 'audio'
  nombre: string
  src: string
  duracion: number
  ancho?: number
  alto?: number
  fps?: number
}

/** Una imagen que «Usar en video» dejó en el proyecto (`imagenes/`): la pestaña Imágenes de Medios la enseña. */
export type ImagenEnviada = { nombre: string; src: string }

/** Un video al que se le puede mandar una imagen: su hilo y, si su carpeta tiene varios, cuál es. */
export type VideoParaImagen = {
  sesion: string
  titulo: string
  /** El título de su card. */
  estilo: string
  video?: string
  /** El MP4 de ese video, relativo a la carpeta del hilo: con él se abre en el Editor. */
  archivo?: string
  /** Cuándo se usó por última vez, en ms. */
  t: number
  exportando: boolean
}
export type RecortesDoc = {
  version: 2
  clips: Record<string, Partial<AjusteClip>>
  /** Sin la clave, el proyecto es de antes y se arma como siempre; con ella (aunque vacía), sus fuentes declaradas. */
  fuentes?: FuenteDeclarada[]
  orden?: string[]
  audios?: PistaAudio[]
  textos?: OverlayTexto[]
  /** Las imágenes encima del video (Spec 15.J1), detrás de los textos y los subtítulos. */
  imagenes?: ImagenEncima[]
  /** Los efectos encima del video (Spec 15.K1), delante de las imágenes y detrás de los textos y los subtítulos. */
  efectos?: EfectoEncima[]
  subtitulos?: SubtituloItem[]
  subEstilo?: EstiloSubtitulo
  formato?: FormatoVideo
  exportar?: ExportPreset
  pistaVideo?: EstadoPista
  pistaAudio?: EstadoPista
  /** Estado por fila de audio: `voz` (la del sonido de los clips) o el número de la fila añadida. */
  audioPistas?: Record<string, EstadoPistaAudio>
}

/** La edición que se ve en el Editor de clips: lo que se guarda, se deshace y se junta con la de otro. */
export type SnapshotEdicion = {
  ajustes: Record<string, AjusteClip>
  orden: string[]
  audios: PistaAudio[]
  textos?: OverlayTexto[]
  /** Las imágenes encima del video (Spec 15.J1). */
  imagenes?: ImagenEncima[]
  /** Los efectos encima del video (Spec 15.K1). */
  efectos?: EfectoEncima[]
  subtitulos?: SubtituloItem[]
  subEstilo?: EstiloSubtitulo
  formato?: FormatoVideo
  exportar?: ExportPreset
  pistaVideo?: EstadoPista
  pistaAudio?: EstadoPista
  audioPistas?: Record<string, EstadoPistaAudio>
  /** La voz generada (`voces/*.json`, Spec 15.D): fuera de `recortes.json`, pero se deshace con lo demás. */
  voces?: VocesProyecto
}

export type ClipRecorte = {
  nombre: string
  ruta: string
  /** `ruta` dentro del proyecto, si está en él: la que se guarda al separar su audio, y vale si la carpeta se mueve. */
  src?: string
  /** Lo que dura su archivo; en una imagen, lo que dura en la línea (su `hasta`): no tiene tope (`topeDeFuente`). */
  duracion: number
  /** Si es una fuente declarada (`fuentes`), qué es. Los clips descubiertos no lo llevan. */
  tipo?: TipoFuente
  /** mtime del archivo en ms: cambia la URL del `<video>` (`&t=`) cuando el render lo reescribe. */
  mtime?: number
  /** En un MP4 terminado, las rutas que lo nombran (él y sus copias sin editar), con `/`: ver `videoQueNombra`. */
  archivos?: string[]
  desde: number
  hasta: number
  transicion: string
  transicionDur?: number
  transicionParams?: ParamsTransicion
  finAuto?: number
  quita: Quita[]
  cortes: CorteClip[]
  /** La voz generada de la escena (`revision/<nombre>-voz.mp4`, relativa al proyecto), si `unir.py` la usa: con
   *  `voces/<nombre>.json` y ya armada. Separar su audio da esa voz, no el audio del clip. */
  voz?: string
  fuente?: string
  velocidad?: number
  reversa?: boolean
  congelarEn?: number
  crop?: CropClip
  color?: AjusteColor
  keyframes?: KeyframeTransform[]
  volumen: number
  silencio: boolean
  audioSeparado: boolean
  audioOffset?: number
  fadeIn: number
  fadeOut: number
}

export type EstadoRearme = {
  estado: 'corriendo' | 'listo' | 'error' | 'interrumpido'
  inicio?: number
  fin?: number
  codigo?: number
  progreso?: number
  etapa?: string
  /** Lo que tardó cada paso de `unir.py`, en el orden en que acabaron (Spec 21). */
  etapas?: EtapaRearme[]
  /** Los segundos que faltan según la velocidad que midió `unir.py` (`HERMIT_RESTA`); no está hasta que la mide (21.E). */
  restan?: number
  /** Si lo paró «Cancelar» (va con «interrumpido»; Spec 21.E). */
  cancelado?: boolean
  /** El archivo que deja un export de solo el audio (Spec 15.L); sin él, el export es el MP4. */
  salidaAudio?: string
  /** Las escenas del último export que salió bien que no dicen lo de su guion (Spec 15.F); sin la clave, ninguna. */
  escenas?: EscenaDistinta[]
  /** Por qué falló, en una frase para la persona, si `unir.py` la dijo (`leerMotivo`, issue 338). */
  motivo?: string
}

/** Una escena que no dice lo de su guion (`dialogos/<clip>.txt`): lo que pide y lo que se oyó, vacío si nada. */
export type EscenaDistinta = { clip: string; guion: string; oido: string }

/** Una línea `HERMIT_GUION: {clip, guion, oido}` de la salida de `unir.py`, o null si es otra cosa. */
export function leerEscenaDistinta(linea: string): EscenaDistinta | null {
  const m = /^HERMIT_GUION:\s*(\{.*\})\s*$/.exec(linea.trim())
  if (!m) return null
  try {
    const { clip, guion, oido } = JSON.parse(m[1])
    return [clip, guion, oido].every((x) => typeof x === 'string') ? { clip, guion, oido } : null
  } catch {
    return null
  }
}

/** Una línea `HERMIT_MOTIVO: "…"` de `unir.py`: por qué no salió el export, en una línea corta; null si es otra cosa. */
export function leerMotivo(linea: string): string | null {
  const m = /^HERMIT_MOTIVO:\s*(".*")\s*$/.exec(linea.trim())
  if (!m) return null
  try {
    const texto = String(JSON.parse(m[1])).replace(/\s+/g, ' ').trim()
    return (texto.length > 160 ? `${texto.slice(0, 159).trimEnd()}…` : texto) || null
  } catch {
    return null
  }
}

/** Cómo se llama una escena para la persona: `esc-02` es «2»; otro nombre, tal cual. */
export const numeroDeEscena = (clip: string) => /^esc-0*(\d+)$/.exec(clip)?.[1] ?? clip

/** El aviso del Editor sobre esas escenas, en una frase que las nombra a todas. */
export function avisoDeEscenas(escenas: EscenaDistinta[]): string {
  return textos('editor').escenasDistintas(escenas.map((e) => numeroDeEscena(e.clip)))
}

/**
 * Un paso de `unir.py` ya terminado y sus segundos de reloj. `detalle`: el clip en «Whisper» (uno por clip), o con
 * qué se dibujaron los subtítulos («Remotion» o «ASS»).
 */
export type EtapaRearme = { nombre: string; seg: number; detalle?: string }

/**
 * Una línea de la salida de `unir.py`: su avance (`HERMIT_PROGRESO: <0..100>|<etapa>`), un paso ya terminado
 * (`HERMIT_ETAPA: <nombre>|<segundos>[|<detalle>]`) o nada, si es otra cosa (lo demás solo va al registro).
 */
export function leerLineaUnir(linea: string): { progreso: number; etapa: string } | { terminada: EtapaRearme } | null {
  const ln = linea.trim()
  const p = /^HERMIT_PROGRESO:\s*(\d{1,3})\|(.+)$/.exec(ln)
  if (p) return { progreso: Number(p[1]), etapa: p[2].trim() }
  const e = /^HERMIT_ETAPA:\s*([^|]+)\|(\d+(?:\.\d+)?)(?:\|(.+))?$/.exec(ln)
  if (!e) return null
  const detalle = e[3]?.trim()
  return { terminada: { nombre: e[1].trim(), seg: Number(e[2]), ...(detalle ? { detalle } : {}) } }
}

export const FILTROS_VISUALES: [FiltroVisual, string][] = [
  pareja('ninguno', () => textos('editor').filtros.ninguno),
  pareja('calido', () => textos('editor').filtros.calido),
  pareja('frio', () => textos('editor').filtros.frio),
  pareja('vivido', () => textos('editor').filtros.vivido),
  pareja('cinematografico', () => textos('editor').filtros.cinematografico),
  pareja('bn', () => textos('editor').filtros.bn),
  pareja('sepia', () => textos('editor').filtros.sepia),
  pareja('vigneta', () => textos('editor').filtros.vigneta)
]
export const FILTROS_SET = new Set<string>(FILTROS_VISUALES.map(([id]) => id))

export const DURACION_TRANSICION = 0.4 // la de `unir.py` (`TRANSICION_DUR`)
export const CORTE_SUTIL = 0.02 // la del borde sin transición cuando hay alguna (`CORTE_SUTIL`)
export const MIN_PEDAZO = 0.2 // mínimo sobreviviente tras cortes (`MIN_PEDAZO` en `unir.py`)
export const COLOR_TEXTO_DEFECTO = '#ffffff'
/** La caja de selección del karaoke del explicativo (su AZUL de tema), por omisión en el editor y en la previa. */
export const COLOR_CAJA_DEFECTO = '#2f80ed'
export const COLOR_FONDO_PILL_DEFECTO = '#0b0e11'

/** Las 5 de la Spec 22.D, que `unir.py` arma aparte en cada unión (`ventana_transicion`), con sus ajustes y lo que vale
 *  cada uno sin ellos: las direcciones que admite (la primera, la de por defecto), la curva y la fuerza. Es
 *  `PARAMS_TRANSICION` de `unir.py`; `server/unir-montaje.test.ts` compara los dos. */
export const PARAMS_TRANSICION: Record<
  string,
  { dirs?: DirTransicion[]; dir?: DirTransicion; curva: NonNullable<ParamsAnim['curva']>; fuerza?: number }
> = {
  empuje: { dirs: ['izquierda', 'derecha', 'arriba', 'abajo'], dir: 'izquierda', curva: 'suave' },
  zoom: { curva: 'suave', fuerza: 0.5 },
  desenfoque: { curva: 'suave', fuerza: 0.5 },
  giro: { dirs: ['derecha', 'izquierda'], dir: 'derecha', curva: 'suave', fuerza: 0.5 },
  latigazo: { dirs: ['izquierda', 'derecha', 'arriba', 'abajo'], dir: 'izquierda', curva: 'pausada', fuerza: 0.5 }
}

/** Todas las que exportan: las 12 de xfade (las 9 que salen del menú siguen valiendo, decisión 3) y las 5 nuevas. */
export const TRANSICIONES = new Set([
  'fade',
  'fadeblack',
  'fadewhite',
  'dissolve',
  'slideleft',
  'slideright',
  'slideup',
  'slidedown',
  'circleopen',
  'circleclose',
  'pixelize',
  'radial',
  ...Object.keys(PARAMS_TRANSICION)
])

/** Las 8 del menú (decisión 2 de la Spec 22.D), con su nombre en el Editor. */
export const TRANSICIONES_MENU: [string, string][] = [
  pareja('fade', () => textos('editor').transiciones.fade),
  pareja('fadeblack', () => textos('editor').transiciones.fadeblack),
  pareja('fadewhite', () => textos('editor').transiciones.fadewhite),
  pareja('empuje', () => textos('editor').transiciones.empuje),
  pareja('zoom', () => textos('editor').transiciones.zoom),
  pareja('desenfoque', () => textos('editor').transiciones.desenfoque),
  pareja('giro', () => textos('editor').transiciones.giro),
  pareja('latigazo', () => textos('editor').transiciones.latigazo)
]

/**
 * Lo que dura cada transición del menú al elegirla (decisión 5; `duracionAlElegir`). Sin `transicionDur`, solo las 5
 * nuevas toman la suya: las de antes duran `DURACION_TRANSICION`, para que un proyecto viejo exporte igual.
 */
export const DURACION_POR_TRANSICION: Record<string, number> = {
  fadewhite: 0.3,
  fade: 0.4,
  fadeblack: 0.6,
  empuje: 0.35,
  zoom: 0.4,
  desenfoque: 0.5,
  giro: 0.5,
  latigazo: 0.25
}

/**
 * Lo que dura la transición `tipo` sin `transicionDur` (`transicionDur` se guarda solo si es otra): la suya si es de las
 * 5 nuevas (`PARAMS_TRANSICION`), `DURACION_TRANSICION` si es de las de antes, como siempre.
 */
export const duracionTransicion = (tipo: string | undefined): number =>
  (tipo && tipo in PARAMS_TRANSICION && DURACION_POR_TRANSICION[tipo]) || DURACION_TRANSICION

/**
 * Lo que dura la transición `tipo` al elegirla (en el Inspector o con `setTransition`, 22.D3): la de su tipo, que se
 * escribe en el clip. Así un Fundido a negro elegido ahora guarda sus 0,6 s y uno viejo, sin ella, sigue en 0,4.
 */
export const duracionAlElegir = (tipo: string | undefined): number =>
  DURACION_POR_TRANSICION[tipo ?? ''] ?? DURACION_TRANSICION

/**
 * Los ajustes de la transición `tipo` como se guardan: solo los que admite y valen (una dirección de las suyas, una
 * curva de `CURVAS_ANIM`, la fuerza de 0 a 1 en centésimas) y no son los de por defecto. `undefined` si no queda nada o
 * si `tipo` no lleva ajustes (las de xfade).
 */
export function normalizarParamsTransicion(tipo: string | undefined, crudo: unknown): ParamsTransicion | undefined {
  const base = PARAMS_TRANSICION[tipo ?? '']
  if (!base || !crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return undefined
  const o = crudo as Record<string, unknown>
  const out: ParamsTransicion = {}
  if (base.dirs?.includes(o.dir as DirTransicion) && o.dir !== base.dir) out.dir = o.dir as DirTransicion
  if (CURVAS_ANIM.some((c) => c.id === o.curva) && o.curva !== base.curva)
    out.curva = o.curva as ParamsTransicion['curva']
  const f = num(o.fuerza)
  if (base.fuerza !== undefined && Number.isFinite(f)) {
    const fuerza = clamp(Math.round(f * 100) / 100, 0, 1)
    if (fuerza !== base.fuerza) out.fuerza = fuerza
  }
  return Object.keys(out).length ? out : undefined
}

/** La σ de un desenfoque de transición con toda su fuerza, en partes del lado corto del cuadro (`sigma_max` de
 *  `ventana_transicion`), y lo que gira Giro con toda la suya, en grados. */
export const SIGMA_TRANSICION = 0.04
const GIRO_TRANSICION = 180

/** Un lado de la unión (lo que sale o lo que entra) en un cuadro: su cuadro entero, ya con su recorte, su color y sus
 *  keyframes, movido `x`, `y` (en partes del ancho y del alto), con su escala y su ángulo (grados, en el sentido de las
 *  agujas) desde el centro, y desenfocado con `sigma` (en partes del lado corto). */
export type LadoTransicion = { x: number; y: number; escala: number; angulo: number; sigma: number }
/** Un cuadro de una transición nueva: los dos lados, lo que pesa lo que entra encima de lo que sale (0 a 1) y la σ del
 *  desenfoque de los dos juntos (Latigazo). */
export type CuadroTransicion = { sale: LadoTransicion; entra: LadoTransicion; peso: number; sigma: number }

/** Cuántos cuadros dura en el export una transición nueva de `dur` segundos (`funde` en `unir.py`). */
export const cuadrosTransicion = (dur: number, fps: number) =>
  Math.max(1, Math.round((Math.round(dur * 1000) * fps) / 1000))

/**
 * Cómo pinta el export la transición nueva `tipo` (con sus ajustes `crudo`) en el avance `u` (0 a 1), en un video de
 * `ancho`×`alto`: las cuentas de `ventana_transicion` de `unir.py`, que están en la cabecera de esa parte. La vista
 * previa pinta esto (`web/src/reproduccion-clips.ts`), y su test lo compara con el grafo del export. `undefined` en las
 * de xfade.
 */
export function cuadroTransicion(
  tipo: string,
  crudo: ParamsTransicion | undefined,
  u: number,
  ancho: number,
  alto: number
): CuadroTransicion | undefined {
  const base = PARAMS_TRANSICION[tipo]
  if (!base) return undefined
  const { dir, curva = 'suave', fuerza = 0 } = { ...base, ...normalizarParamsTransicion(tipo, crudo) }
  const e = curvaAnim(curva, u)
  const quieto: LadoTransicion = { x: 0, y: 0, escala: 1, angulo: 0, sigma: 0 }
  const sigma = SIGMA_TRANSICION * fuerza
  if (tipo === 'empuje' || tipo === 'latigazo') {
    // Los dos pegados se corren píxeles enteros del video hacia `dir`: lo que entra viene justo detrás.
    const eje = dir === 'izquierda' || dir === 'derecha' ? 'x' : 'y'
    const lado = eje === 'x' ? ancho : alto
    const hacia = dir === 'izquierda' || dir === 'arriba' ? -1 : 1
    const corre = Math.floor(e * lado + 0.5) / lado
    return {
      sale: { ...quieto, [eje]: hacia * corre },
      entra: { ...quieto, [eje]: hacia * (corre - 1) },
      peso: 1,
      sigma: tipo === 'latigazo' ? sigma * 4 * e * (1 - e) : 0
    }
  }
  if (tipo === 'desenfoque')
    return { sale: { ...quieto, sigma: sigma * e }, entra: { ...quieto, sigma: sigma * (1 - e) }, peso: u, sigma: 0 }
  if (tipo === 'zoom')
    return {
      sale: { ...quieto, escala: 1 + fuerza * e },
      entra: { ...quieto, escala: 1 + fuerza * (1 - e) },
      peso: u,
      sigma: 0
    }
  // Giro: cada uno con la escala justa para que no se vean esquinas negras.
  const theta = GIRO_TRANSICION * fuerza * (dir === 'derecha' ? 1 : -1)
  const largo = Math.max(ancho, alto) / Math.min(ancho, alto)
  const girado = (angulo: number): LadoTransicion => {
    const a = (angulo * Math.PI) / 180
    return { ...quieto, angulo, escala: Math.abs(Math.cos(a)) + largo * Math.abs(Math.sin(a)) }
  }
  return { sale: girado(theta * e), entra: girado(-theta * (1 - e)), peso: u, sigma: 0 }
}

/** El nombre de todas: el corte, las del menú y las 9 que salieron de él, que una unión de antes conserva. */
export const TRANSICIONES_UI: [string, string][] = [
  pareja('', () => textos('editor').transiciones.corte),
  ...TRANSICIONES_MENU,
  pareja('dissolve', () => textos('editor').transiciones.dissolve),
  pareja('slideleft', () => textos('editor').transiciones.slideleft),
  pareja('slideright', () => textos('editor').transiciones.slideright),
  pareja('slideup', () => textos('editor').transiciones.slideup),
  pareja('slidedown', () => textos('editor').transiciones.slidedown),
  pareja('circleopen', () => textos('editor').transiciones.circleopen),
  pareja('circleclose', () => textos('editor').transiciones.circleclose),
  pareja('pixelize', () => textos('editor').transiciones.pixelize),
  pareja('radial', () => textos('editor').transiciones.radial)
]

export function ajusteBase(): AjusteClip {
  return {
    desde: 0,
    hasta: 0,
    transicion: '',
    quita: [],
    cortes: [],
    volumen: 1,
    silencio: false,
    audioSeparado: false,
    fadeIn: 0,
    fadeOut: 0
  }
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN)

export function limpiarAjuste(v: unknown, duracion = Number.POSITIVE_INFINITY): AjusteClip | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const r = ajusteBase()
  const desde = num(o.desde)
  const hasta = num(o.hasta)
  if (Number.isFinite(desde) && desde > 0) r.desde = Math.min(desde, Math.max(0, duracion - 0.1))
  if (Number.isFinite(hasta) && hasta > 0) r.hasta = Math.min(hasta, duracion)
  if (typeof o.transicion === 'string' && TRANSICIONES.has(o.transicion)) r.transicion = o.transicion
  const trDur = num(o.transicionDur)
  if (Number.isFinite(trDur) && trDur >= 0.15 && Math.abs(trDur - duracionTransicion(r.transicion)) >= 0.01) {
    r.transicionDur = clamp(Math.round(trDur * 100) / 100, 0.15, 2)
  }
  const trParams = normalizarParamsTransicion(r.transicion, o.transicionParams)
  if (trParams) r.transicionParams = trParams
  if (Array.isArray(o.quita)) {
    r.quita = o.quita
      .map((q) => (Array.isArray(q) ? ([num(q[0]), num(q[1])] as Quita) : null))
      .filter((q): q is Quita => !!q && Number.isFinite(q[0]) && Number.isFinite(q[1]) && q[0] >= 0 && q[1] > q[0])
      .map(([a, b]) => [Math.max(0, a), Math.min(duracion, b)] as Quita)
      .filter(([a, b]) => b - a >= 0.05)
      .slice(0, 80)
  }
  if (Array.isArray(o.cortes)) {
    r.cortes = o.cortes
      .map((x): CorteClip | null => {
        if (!x || typeof x !== 'object') return null
        const k = x as Record<string, unknown>
        const t = num(k.t)
        if (!Number.isFinite(t) || t <= 0 || t >= duracion) return null
        const tr = typeof k.transicion === 'string' && TRANSICIONES.has(k.transicion) ? k.transicion : undefined
        const td = num(k.transicionDur)
        const trDur =
          Number.isFinite(td) && td >= 0.15 && Math.abs(td - duracionTransicion(tr)) >= 0.01
            ? clamp(Math.round(td * 100) / 100, 0.15, 2)
            : undefined
        const trParams = normalizarParamsTransicion(tr, k.transicionParams)
        return {
          t,
          ...(tr ? { transicion: tr } : {}),
          ...(trDur ? { transicionDur: trDur } : {}),
          ...(trParams ? { transicionParams: trParams } : {})
        }
      })
      .filter((x): x is CorteClip => !!x)
      .sort((a, b) => a.t - b.t)
      .slice(0, 60)
  }
  const volumen = num(o.volumen)
  if (Number.isFinite(volumen)) r.volumen = Math.min(2, Math.max(0, Math.round(volumen * 100) / 100))
  if (o.silencio === true) r.silencio = true
  if (o.audioSeparado === true) r.audioSeparado = true
  const audioOffset = num(o.audioOffset)
  if (Number.isFinite(audioOffset) && Math.abs(audioOffset) >= 0.01) {
    r.audioOffset = Math.min(600, Math.max(-600, Math.round(audioOffset * 100) / 100))
  }
  const fadeIn = num(o.fadeIn)
  const fadeOut = num(o.fadeOut)
  r.fadeIn = Number.isFinite(fadeIn) && fadeIn > 0 ? Math.min(10, Math.round(fadeIn * 100) / 100) : 0
  r.fadeOut = Number.isFinite(fadeOut) && fadeOut > 0 ? Math.min(10, Math.round(fadeOut * 100) / 100) : 0
  if (typeof o.fuente === 'string' && o.fuente.trim()) r.fuente = o.fuente.trim()
  const vel = num(o.velocidad)
  if (Number.isFinite(vel) && Math.abs(vel - 1) >= 0.01) {
    r.velocidad = Math.min(4, Math.max(0.25, Math.round(vel * 100) / 100))
  }
  if (o.reversa === true) r.reversa = true
  const cong = num(o.congelarEn)
  if (Number.isFinite(cong) && cong >= 0) {
    r.congelarEn = Math.min(duracion, Math.round(cong * 100) / 100)
  }
  if (o.crop && typeof o.crop === 'object' && !Array.isArray(o.crop)) {
    const cp = o.crop as Record<string, unknown>
    const cx = clamp(Number.isFinite(num(cp.x)) ? num(cp.x) : 0, 0, 0.9)
    const cy = clamp(Number.isFinite(num(cp.y)) ? num(cp.y) : 0, 0, 0.9)
    const cw = clamp(Number.isFinite(num(cp.w)) ? num(cp.w) : 1, 0.1, 1 - cx)
    const ch = clamp(Number.isFinite(num(cp.h)) ? num(cp.h) : 1, 0.1, 1 - cy)
    if (cx > 0.005 || cy > 0.005 || cw < 0.995 || ch < 0.995) {
      r.crop = {
        x: Math.round(cx * 1000) / 1000,
        y: Math.round(cy * 1000) / 1000,
        w: Math.round(cw * 1000) / 1000,
        h: Math.round(ch * 1000) / 1000
      }
    }
  }
  const col = normalizarColor(o.color)
  if (col) r.color = col
  if (Array.isArray(o.keyframes)) {
    const kfs = o.keyframes
      .map((item): KeyframeTransform | null => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null
        const k = item as Record<string, unknown>
        const t = num(k.t)
        if (!Number.isFinite(t) || t < 0) return null
        const outK: KeyframeTransform = { t: Math.round(t * 100) / 100 }
        const esc = num(k.escala)
        if (Number.isFinite(esc)) outK.escala = clamp(Math.round(esc * 100) / 100, 0.2, 3)
        const kx = num(k.x)
        if (Number.isFinite(kx)) outK.x = clamp(Math.round(kx * 1000) / 1000, -1, 1)
        const ky = num(k.y)
        if (Number.isFinite(ky)) outK.y = clamp(Math.round(ky * 1000) / 1000, -1, 1)
        const rot = num(k.rotacion)
        if (Number.isFinite(rot)) outK.rotacion = clamp(Math.round(rot * 10) / 10, -180, 180)
        const op = num(k.opacidad)
        if (Number.isFinite(op)) outK.opacidad = clamp(Math.round(op * 100) / 100, 0, 1)
        const br = num(k.brillo)
        if (Number.isFinite(br)) outK.brillo = clamp(Math.round(br * 100) / 100, -0.5, 0.5)
        const ct = num(k.contraste)
        if (Number.isFinite(ct)) outK.contraste = clamp(Math.round(ct * 100) / 100, 0.5, 2)
        const sat = num(k.saturacion)
        if (Number.isFinite(sat)) outK.saturacion = clamp(Math.round(sat * 100) / 100, 0, 2)
        const int = num(k.intensidad)
        if (Number.isFinite(int)) outK.intensidad = clamp(Math.round(int * 100) / 100, 0, 1)
        if (k.curva !== 'lineal' && CURVAS_ANIM.some((c) => c.id === k.curva)) outK.curva = k.curva as CurvaAnim
        if (typeof k.grupo === 'string' && GRUPOS_ANIMACION.has(k.grupo)) outK.grupo = k.grupo as GrupoAnimacion
        return outK
      })
      .filter((x): x is KeyframeTransform => !!x)
      .sort((a, b) => a.t - b.t)
      .slice(0, 40)
    if (kfs.length) r.keyframes = kfs
  }
  const vacio =
    r.desde === 0 &&
    r.hasta === 0 &&
    !r.transicion &&
    !r.transicionDur &&
    !r.quita.length &&
    !r.cortes.length &&
    !r.fuente &&
    !r.velocidad &&
    !r.reversa &&
    r.congelarEn === undefined &&
    !r.crop &&
    !r.color &&
    !r.keyframes?.length &&
    r.volumen === 1 &&
    !r.silencio &&
    !r.audioSeparado &&
    !r.audioOffset &&
    !r.fadeIn &&
    !r.fadeOut
  return vacio ? null : r
}

export function normalizarRecortes(
  crudo: unknown,
  nombres: Set<string>,
  duraciones: Record<string, number> = {}
): Record<string, AjusteClip> {
  const src =
    crudo &&
    typeof crudo === 'object' &&
    !Array.isArray(crudo) &&
    (crudo as any).version === 2 &&
    (crudo as any).clips &&
    typeof (crudo as any).clips === 'object'
      ? (crudo as any).clips
      : crudo
  const out: Record<string, AjusteClip> = {}
  if (!src || typeof src !== 'object' || Array.isArray(src)) return out
  for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
    const fuente =
      v && typeof v === 'object' && !Array.isArray(v) && typeof (v as any).fuente === 'string'
        ? (v as any).fuente.trim()
        : undefined
    const real = nombres.has(k) ? k : fuente && nombres.has(fuente) ? fuente : null
    if (!real) continue
    const limpio = limpiarAjuste(v, duraciones[real] ?? Number.POSITIVE_INFINITY)
    if (limpio) {
      if (!nombres.has(k) && fuente) limpio.fuente = fuente
      else delete limpio.fuente
      out[k] = limpio
    }
  }
  return out
}

export function limpiarAudio(v: unknown): PistaAudio | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const src = typeof o.src === 'string' ? o.src.trim() : ''
  if (!src) return null
  const inicio = Math.max(0, num(o.inicio) || 0)
  const fin = Math.max(0, num(o.fin) || 0)
  const en = Math.max(0, num(o.en) || 0)
  const volumen = Math.min(2, Math.max(0, Number.isFinite(num(o.volumen)) ? Math.round(num(o.volumen) * 100) / 100 : 1))
  const id = typeof o.id === 'string' && o.id ? o.id : `a-${Math.random().toString(36).slice(2, 8)}`
  const nombre = typeof o.nombre === 'string' && o.nombre ? o.nombre : 'Audio'
  const origenClip = typeof o.origenClip === 'string' && o.origenClip ? o.origenClip : undefined
  const fadeIn = Math.min(10, Math.max(0, num(o.fadeIn) || 0))
  const fadeOut = Math.min(10, Math.max(0, num(o.fadeOut) || 0))
  const duckRaw = num(o.ducking)
  const ducking =
    Number.isFinite(duckRaw) && duckRaw > 0 ? Math.min(0.95, Math.max(0, Math.round(duckRaw * 100) / 100)) : 0
  const velN = num(o.velocidad)
  const velocidad = Number.isFinite(velN) && Math.abs(velN - 1) > 0.001 ? clamp(velN, 0.25, 4) : undefined
  const carrilN = num(o.carril)
  const carril = Number.isInteger(carrilN) && carrilN >= 0 && carrilN <= 99 ? carrilN : undefined
  return {
    id,
    nombre,
    src,
    inicio,
    fin: fin > inicio ? fin : 0,
    en,
    volumen,
    silencio: o.silencio === true,
    fadeIn,
    fadeOut,
    ...(ducking > 0 ? { ducking } : {}),
    ...(origenClip ? { origenClip } : {}),
    ...(velocidad !== undefined ? { velocidad } : {}),
    ...(o.reversa === true && origenClip && fin > inicio ? { reversa: true } : {}),
    ...(carril !== undefined ? { carril } : {})
  }
}

/**
 * El video terminado que nombra la ruta absoluta de una pista, si nombra uno: la pista lee la `ruta` de ese video (su
 * original), no el archivo que nombra, que puede ser el MP4 que el export escribe (issue 362). `archivos` lo dice el
 * servidor (`archivosDelVideo`), y lo usan él, la previa y `unir.py`.
 */
export function videoQueNombra<C extends { archivos?: string[] }>(ruta: string, clips: C[]): C | undefined {
  const barras = ruta.replaceAll('\\', '/')
  return clips.find((c) => c.archivos?.includes(barras))
}

/** La velocidad de una pista (0.25..4; sin ella, 1). */
export function velocidadDe(a: { velocidad?: number }): number {
  return Number.isFinite(a.velocidad) ? clamp(a.velocidad as number, 0.25, 4) : 1
}

/** Lo que dura una pista en la línea: su tramo de fuente entre su velocidad (0 sin `fin`: sigue hasta el final). */
export function durPista(a: { inicio: number; fin: number; velocidad?: number }): number {
  return a.fin > a.inicio ? (a.fin - a.inicio) / velocidadDe(a) : 0
}

/** El segundo de la línea donde empieza a sonar el pedazo `a`–`b` de la fuente de una pieza; al revés, por su `b`. */
export function enLinea(
  p: { inicio: number; fin: number; en: number; velocidad?: number; reversa?: boolean },
  a: number,
  b: number
): number {
  return p.en + (p.reversa ? p.fin - b : a - p.inicio) / velocidadDe(p)
}

/** El tope de ducking de `unir.py` (y de `limpiarAudio`). */
export const DUCKING_MAX = 0.95
export type RangoVoz = [number, number]

/**
 * Dónde suena voz en el video, en segundos de salida: cada bloque cuyo clip suena enlazado (sin `silencio`, sin
 * `audioSeparado`, con volumen, sin congelar y que no sea una imagen, que calla) y cada audio separado de un clip que
 * suena. Es la regla del ducking de la previa y del export (`voz_rangos` de `unir.py`), con el borde mínimo de 0,05 s de
 * este. Con `silencio` (la pista de audio entera callada) no hay voz.
 */
export function rangosDeVoz(
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  ajustes: Record<string, Partial<AjusteClip> | undefined>,
  audios: Pick<PistaAudio, 'inicio' | 'fin' | 'en' | 'volumen' | 'silencio' | 'origenClip' | 'velocidad'>[],
  o: { silencio?: boolean } = {}
): RangoVoz[] {
  if (o.silencio) return []
  const rangos: RangoVoz[] = []
  pos.eff.forEach((e, i) => {
    const a = ajustes[e.c.nombre]
    if (a?.silencio || a?.audioSeparado || (a?.volumen ?? 1) <= 0.001 || e.congelarEn !== undefined) return
    if (e.c.tipo === 'imagen') return
    rangos.push([pos.S[i], pos.S[i] + e.d])
  })
  for (const a of audios) {
    if (!a.origenClip || a.silencio || (a.volumen ?? 1) <= 0.001) continue
    rangos.push([a.en, a.en + durPista(a)])
  }
  return rangos.filter(([a, b]) => b > a + 0.05)
}

/** ¿Suena voz en el segundo `t`? (`between(t, a, b)` de `unir.py`, con los dos bordes dentro). */
export function vozEn(t: number, rangos: RangoVoz[]): boolean {
  return rangos.some(([a, b]) => t >= a && t <= b)
}

/**
 * Lo que multiplica el ducking al volumen de un audio: `1 - ducking` (hasta `DUCKING_MAX`) mientras suena voz, y 1 si
 * no. La voz (un audio separado de un clip, `origenClip`) nunca baja, ni bajo su propio tramo; un sonido entra con
 * ducking 0 y suena tal cual. Es la regla de la previa (`sonidoExtra`) y la del export: `factor_ducking` de `unir.py`
 * es su port, y `server/unir-montaje.test.ts` compara las dos con las mismas entradas.
 */
export function factorDucking(a: { ducking?: number; origenClip?: string }, vozSuena: boolean): number {
  const d = clamp(a.ducking ?? 0, 0, DUCKING_MAX)
  if (a.origenClip || d <= 0.01 || !vozSuena) return 1
  return Math.round((1 - d) * 1e6) / 1e6
}

/** Cada cuánto trae una ganancia la envolvente de la música que declara un estilo (`ganancia_musica` de `pistas.py`). */
export const PASO_GANANCIA = 0.05

/** Lo que recupera por segundo la música de un estilo al callar la voz, en dB: la cola de 0,8 s de `ganancia_musica`. */
const SUELTA_DB = 9.95

/** El fundido más largo que admite una pista (`limpiarAudio`, `cargar_audios` de `unir.py`). */
const FUNDIDO_MAX = 10

/**
 * La envolvente que un estilo declara para su música (`ganancia`: de 0 a 1, una cada `PASO_GANANCIA` desde que entra)
 * como los fundidos y el ducking de su pista (15.N): así se edita como cualquier otra, sin guardar una curva. `dura`: lo
 * que suena la música; `voz`, dónde suena la voz, en segundos desde que la música entra (sin ella, toda la música).
 *
 * Son los tres valores que menos se apartan de la envolvente en dB. El ducking del Editor es uno solo mientras suena la
 * pista de voz y el del estilo sigue sus palabras: queda en la mediana. En sus silencios el estilo suelta la música, así
 * que una muestra puede ser también de la música entera, y tras la voz sube poco a poco (`SUELTA_DB`). Los fundidos se
 * buscan de 0,1 en 0,1 s. Una envolvente rota, callada o más corta que la música da `null`: la pista queda como sin ella.
 */
export function ajustesDeGanancia(
  ganancia: unknown,
  dura: number,
  voz: RangoVoz = [0, dura]
): Pick<PistaAudio, 'fadeIn' | 'fadeOut' | 'ducking'> | null {
  if (!Array.isArray(ganancia) || !(dura > 0) || (ganancia.length - 1) * PASO_GANANCIA < dura - PASO_GANANCIA)
    return null
  if (!ganancia.every((g) => typeof g === 'number' && g >= 0 && g <= 1)) return null
  const db = (g: number) => 20 * Math.log10(g)
  const muestras = (ganancia as number[])
    .map((g, i) => ({ t: i * PASO_GANANCIA, db: db(g) }))
    .filter((m) => m.db > Number.NEGATIVE_INFINITY && m.t < dura)
    .map((m) => ({
      ...m,
      resta: dura - m.t,
      trasVoz: m.t < voz[0] ? Number.POSITIVE_INFINITY : Math.max(0, m.t - voz[1])
    }))
  if (!muestras.length) return null
  /** Lo que baja un fundido de `f` segundos a `x` segundos de su punta callada. */
  const fundido = (x: number, f: number) => (x < f ? db(x / f) : 0)
  let fadeIn = 0
  let fadeOut = 0
  let baja = 0
  const bajo = (m: (typeof muestras)[number]) => m.db - fundido(m.t, fadeIn) - fundido(m.resta, fadeOut)
  const medirBaja = () => {
    const bajoLaVoz = muestras.filter((m) => m.trasVoz === 0).map(bajo)
    baja = bajoLaVoz.length ? Math.min(0, bajoLaVoz.sort((a, b) => a - b)[bajoLaVoz.length >> 1]) : 0
  }
  /** El fundido que deja las muestras de su punta (`x`: a cuánto están de ella) más cerca de la música entera o bajada. */
  const mejor = (x: 't' | 'resta', otro: (m: (typeof muestras)[number]) => number) => {
    const punta = muestras
      .filter((m) => m[x] < FUNDIDO_MAX)
      .map((m) => ({ x: m[x], db: m.db - otro(m), trasVoz: m.trasVoz }))
    let [elegido, menor] = [0, Number.POSITIVE_INFINITY]
    for (let k = 0; k <= 10 * Math.min(FUNDIDO_MAX, dura * 0.9); k++) {
      const error = punta.reduce((suma, m) => {
        const queda = m.db - fundido(m.x, k / 10)
        return suma + Math.min(Math.abs(queda), Math.abs(queda - Math.min(0, baja + SUELTA_DB * m.trasVoz)))
      }, 0)
      if (error < menor - 1e-9) [elegido, menor] = [k / 10, error]
    }
    return elegido
  }
  // Los fundidos se miden sabiendo cuánto baja la voz, y al revés: a la tercera vuelta ya no se mueven.
  medirBaja()
  for (let vuelta = 0; vuelta < 3; vuelta++) {
    fadeIn = mejor('t', (m) => fundido(m.resta, fadeOut))
    fadeOut = mejor('resta', (m) => fundido(m.t, fadeIn))
    medirBaja()
  }
  const ducking = Math.min(DUCKING_MAX, Math.round((1 - 10 ** (baja / 20)) * 100) / 100)
  return { fadeIn, fadeOut, ...(ducking > 0.01 ? { ducking } : {}) }
}

/** Un tramo del audio enlazado de un clip: de su bloque `i`, el `j`-ésimo en sonar, en su segundo de salida `en` y a su
 *  velocidad; con `reversa`, de `fin` a `inicio`. */
export type PiezaAudio = {
  nombre: string
  i: number
  j: number
  inicio: number
  fin: number
  en: number
  velocidad: number
  reversa?: boolean
}

/**
 * Los tramos del audio enlazado de cada clip, como suenan en la línea: uno por tramo de cada bloque (respeta `quita` y
 * `cortes`), cada uno en su segundo de salida y con la duración que le da su velocidad. Un fotograma congelado no
 * suena. Al revés, como `unir.py`, el bloque entero se da la vuelta: su último tramo suena primero, de su final a su
 * principio. Con `audioOffset` (de `ajustes`), como `unir.py`: el tramo [a, b] del video suena [a - off, b - off] de la
 * fuente, dentro del archivo; lo que cae fuera es silencio, así que el tramo empieza más tarde (o acaba antes). Lo
 * dibuja el Editor como audio enlazado y lo da `separarAudioDeClip` al separar: son los mismos.
 */
export function piezasDeAudio(
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  ajustes: Record<string, Partial<AjusteClip> | undefined> = {}
): PiezaAudio[] {
  const out: PiezaAudio[] = []
  const r3 = (n: number) => Math.round(n * 1000) / 1000
  pos.eff.forEach((e, i) => {
    if (e.congelarEn !== undefined) return
    const corrido = ajustes[e.c.nombre]?.audioOffset ?? 0
    const alReves = e.reversa ? { reversa: true } : {}
    let off = 0
    const segs = e.reversa ? [...e.segs].reverse() : e.segs
    segs.forEach(([a, b], j) => {
      const tramo = { inicio: a - corrido, fin: b - corrido, en: pos.S[i] + off, velocidad: e.vel, ...alReves }
      const inicio = clamp(tramo.inicio, 0, e.c.duracion)
      const fin = clamp(tramo.fin, 0, e.c.duracion)
      if (fin - inicio >= 0.05) {
        const en = Math.max(0, enLinea(tramo, inicio, fin))
        out.push({ nombre: e.c.nombre, i, j, ...tramo, inicio: r3(inicio), fin: r3(fin), en: r3(en) })
      }
      off += (b - a) / e.vel
    })
  })
  return out
}

/* ---------- La voz generada (TTS, `skills/video-base/scripts/voz_tts.py`) ---------- */

/** Lo que tarda en empezar a hablar tras empezar el clip, y el silencio entre dos líneas: `INICIO` y `ENTRE_LINEAS`
 *  de `voz_tts.py` (`recortes.test.ts` y `server/voz-linea.test.ts` lo comprueban). */
export const VOZ_INICIO = 0.3
export const VOZ_ENTRE_LINEAS = 0.35

/** Una línea de `voces/esc-NN.json`: quién la dice y su texto. */
export type LineaVoz = { quien: string; texto: string }
/** La voz del proyecto: el elenco (`voces/personajes.json`, personaje → voz) y las líneas de cada escena con TTS. */
export type VocesProyecto = { personajes: Record<string, string>; escenas: Record<string, LineaVoz[]> }
/**
 * Lo que suena en `revision/esc-NN-voz.mp4`, línea por línea (`revision/esc-NN-voz.json`, lo escribe `voz_tts.py`): la
 * voz y el texto de cada una y lo que dura su WAV. `voz` y `texto` en `null`: en ese lugar no suena nada.
 */
export type LineaEnMp4 = { voz: string | null; texto: string | null; dur: number }

const r3 = (n: number) => Math.round(n * 1000) / 1000

/** Dónde suena cada línea en la fuente del clip, como `tiempos()` de `voz_tts.py`: la primera en `VOZ_INICIO`, cada
 *  una tras la anterior y `VOZ_ENTRE_LINEAS`, y ninguna pasa de `total`, lo que dura el clip. */
export function tiemposDeVoz(duraciones: number[], total: number): [number, number][] {
  let t = VOZ_INICIO
  return duraciones.map((dur) => {
    const tramo: [number, number] = [r3(t), r3(Math.min(t + dur, total))]
    t += dur + VOZ_ENTRE_LINEAS
    return tramo
  })
}

/** ¿El MP4 de la voz ya lleva esta línea, con su voz y su texto de ahora? Si no, está «sin regenerar». */
export function lineaVigente(linea: LineaVoz, personajes: Record<string, string>, enMp4?: LineaEnMp4): boolean {
  return !!enMp4?.voz && enMp4.voz === personajes[linea.quien] && enMp4.texto === linea.texto.trim()
}

/** Una línea de voz en la línea de tiempo: su lugar en la fuente del clip y, en segundos de salida, lo que se oye de
 *  ella (un tramo por pedazo del clip que la deja sonar). */
export type LineaDeVoz = {
  clip: string
  indice: number
  quien: string
  texto: string
  voz?: string
  inicio: number
  fin: number
  sinRegenerar: boolean
  tramos: { en: number; fin: number }[]
}

/**
 * Las líneas de cada escena con voz generada, en su tiempo de salida. En la fuente, la regla de `voz_tts.py`
 * (`tiemposDeVoz`) con lo que dura cada WAV que suena en el MP4 (`enMp4`); una línea sin regenerar ocupa el lugar de lo
 * que suena ahí ahora. En la salida, los mismos tramos que el audio enlazado (`piezasDeAudio`: recortes, `quita`,
 * velocidad, orden y `audioOffset`): una línea se mueve con su clip. Con el audio separado (`audioSeparado`), los
 * tramos son los de sus pistas separadas (`audios` con su `origenClip`), dondequiera que se hayan movido. Una copia del
 * clip no lleva la voz, como en `unir.py`.
 */
export function lineasDeVoz(
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  ajustes: Record<string, Partial<AjusteClip> | undefined>,
  voces: VocesProyecto | undefined,
  enMp4: Record<string, LineaEnMp4[]> = {},
  audios: Pick<PistaAudio, 'origenClip' | 'inicio' | 'fin' | 'en' | 'velocidad' | 'reversa'>[] = []
): LineaDeVoz[] {
  if (!voces) return []
  const piezas = piezasDeAudio(pos, ajustes)
  const out: LineaDeVoz[] = []
  const vistos = new Set<string>()
  for (const e of pos.eff) {
    const nombre = e.c.nombre
    const lineas = voces.escenas[nombre]
    if (e.c.fuente || !lineas?.length || vistos.has(nombre)) continue
    vistos.add(nombre)
    const mp4 = enMp4[nombre] ?? []
    const fuente = tiemposDeVoz(
      lineas.map((_, i) => mp4[i]?.dur ?? 0),
      e.c.duracion
    )
    const suyas = ajustes[nombre]?.audioSeparado
      ? audios
          .filter((a) => a.origenClip === nombre)
          .map((a) => ({ ...a, fin: a.fin > a.inicio ? a.fin : e.c.duracion }))
      : piezas.filter((p) => p.nombre === nombre)
    lineas.forEach((l, indice) => {
      const [inicio, fin] = fuente[indice]
      const tramos: LineaDeVoz['tramos'] = []
      for (const p of suyas) {
        const a = Math.max(inicio, p.inicio)
        const b = Math.min(fin, p.fin)
        if (b - a < 0.01) continue
        const en = enLinea(p, a, b)
        tramos.push({ en: r3(en), fin: r3(en + (b - a) / velocidadDe(p)) })
      }
      out.push({
        clip: nombre,
        indice,
        quien: l.quien,
        texto: l.texto,
        ...(voces.personajes[l.quien] ? { voz: voces.personajes[l.quien] } : {}),
        inicio,
        fin,
        sinRegenerar: !lineaVigente(l, voces.personajes, mp4[indice]),
        tramos
      })
    })
  }
  return out
}

/** Las voces que se pueden elegir para un personaje: las del elenco y las que ya suenan en algún MP4 de la voz (así,
 *  darle a uno la voz de otro se puede deshacer aunque la suya ya no la use nadie). Ordenadas, sin repetir. */
export function vocesDelElenco(voces: VocesProyecto, enMp4: Record<string, LineaEnMp4[]> = {}): string[] {
  const todas = [
    ...Object.values(voces.personajes),
    ...Object.values(enMp4).flatMap((ls) => ls.map((l) => l.voz ?? ''))
  ]
  return [...new Set(todas.filter(Boolean))].sort()
}

/**
 * Cambia una línea de voz con las reglas de la interfaz y del agente (`setVoiceLine`): su `texto` (sin los espacios de
 * los bordes, nunca vacío), quién la dice (un personaje del elenco) o la `voz` de ese personaje (una de `conocidas`,
 * por defecto las del elenco, `vocesDelElenco`: cambia en todas sus líneas, de todas las escenas). No añade líneas,
 * personajes ni voces nuevas. Sin cambios, devuelve el mismo objeto. Lo que no se puede lo dice con `frases`: las del
 * agente, en español, si no se pasan las del idioma de la persona (`textos('editor').lineaVoz`).
 */
export function editarLineaVoz(
  voces: VocesProyecto,
  clip: string,
  indice: number,
  cambio: { texto?: string; quien?: string; voz?: string },
  conocidas: string[] = vocesDelElenco(voces),
  frases: typeof es.lineaVoz = es.lineaVoz
): VocesProyecto {
  const lineas = voces.escenas[clip]
  if (!lineas) throw new Error(frases.sinVoz(clip))
  const linea = Number.isInteger(indice) ? lineas[indice] : undefined
  if (!linea) throw new Error(frases.sinLinea(clip, indice, lineas.length))
  let nueva = linea
  if (cambio.texto !== undefined) {
    const texto = typeof cambio.texto === 'string' ? cambio.texto.trim() : ''
    if (!texto) throw new Error(frases.vacia)
    if (texto !== linea.texto) nueva = { ...nueva, texto }
  }
  if (cambio.quien !== undefined && cambio.quien !== linea.quien) {
    if (!(cambio.quien in voces.personajes))
      throw new Error(frases.sinPersonaje(cambio.quien, Object.keys(voces.personajes).join(', ')))
    nueva = { ...nueva, quien: cambio.quien }
  }
  let personajes = voces.personajes
  if (cambio.voz !== undefined && cambio.voz !== personajes[nueva.quien]) {
    if (!conocidas.includes(cambio.voz)) throw new Error(frases.vozAjena(cambio.voz))
    personajes = { ...personajes, [nueva.quien]: cambio.voz }
  }
  if (nueva === linea && personajes === voces.personajes) return voces
  return {
    personajes,
    escenas:
      nueva === linea ? voces.escenas : { ...voces.escenas, [clip]: lineas.map((l, i) => (i === indice ? nueva : l)) }
  }
}

export function normalizarAudios(crudo: unknown): PistaAudio[] {
  const arr: unknown[] = Array.isArray(crudo)
    ? crudo
    : crudo && typeof crudo === 'object' && Array.isArray((crudo as any).audios)
      ? (crudo as any).audios
      : []
  return arr
    .map(limpiarAudio)
    .filter((x): x is PistaAudio => !!x)
    .slice(0, 40)
}

/** Normaliza el orden explícito de clips v2 descartando duplicados o nombres desconocidos. */
export function normalizarOrden(crudo: unknown, nombres?: Set<string>): string[] {
  const arr: unknown[] = Array.isArray(crudo)
    ? crudo
    : crudo && typeof crudo === 'object' && Array.isArray((crudo as any).orden)
      ? (crudo as any).orden
      : []
  const vistos = new Set<string>()
  const out: string[] = []
  for (const item of arr) {
    if (typeof item !== 'string') continue
    const nombre = item.trim()
    if (!nombre || vistos.has(nombre)) continue
    if (nombres && !nombres.has(nombre)) continue
    vistos.add(nombre)
    out.push(nombre)
  }
  return out
}

export function normalizarFormato(crudo: unknown): FormatoVideo | undefined {
  const f = crudo && typeof crudo === 'object' && !Array.isArray(crudo) ? (crudo as any).formato : crudo
  return f === 'vertical' || f === 'horizontal' || f === 'cuadrado' ? f : undefined
}

export function normalizarColor(crudo: unknown): AjusteColor | undefined {
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return undefined
  const o = crudo as Record<string, unknown>
  const out: AjusteColor = {}
  const br = num(o.brillo)
  if (Number.isFinite(br) && Math.abs(br) >= 0.005) out.brillo = clamp(Math.round(br * 100) / 100, -0.5, 0.5)
  const ct = num(o.contraste)
  if (Number.isFinite(ct) && Math.abs(ct - 1) >= 0.005) out.contraste = clamp(Math.round(ct * 100) / 100, 0.5, 2)
  const sat = num(o.saturacion)
  if (Number.isFinite(sat) && Math.abs(sat - 1) >= 0.005) out.saturacion = clamp(Math.round(sat * 100) / 100, 0, 2)
  if (typeof o.filtro === 'string' && FILTROS_SET.has(o.filtro) && o.filtro !== 'ninguno') {
    out.filtro = o.filtro as FiltroVisual
    const inten = num(o.intensidad)
    out.intensidad = Number.isFinite(inten) ? clamp(Math.round(inten * 100) / 100, 0, 1) : 0.7
  } else {
    const inten = num(o.intensidad)
    if (Number.isFinite(inten) && inten >= 0 && inten < 0.995 && out.filtro)
      out.intensidad = clamp(Math.round(inten * 100) / 100, 0, 1)
  }
  return Object.keys(out).length ? out : undefined
}

export function normalizarExport(crudo: unknown): ExportPreset | undefined {
  const src =
    crudo && typeof crudo === 'object' && !Array.isArray(crudo) && 'exportar' in (crudo as any)
      ? (crudo as any).exportar
      : crudo
  if (!src || typeof src !== 'object' || Array.isArray(src)) return undefined
  const o = src as Record<string, unknown>
  const out: ExportPreset = {}
  if (o.resolucion === '720p' || o.resolucion === '1080p' || o.resolucion === '1440p' || o.resolucion === '4k')
    out.resolucion = o.resolucion
  const fps = num(o.fps)
  if (fps === 24 || fps === 30 || fps === 60) out.fps = fps
  if (o.bitrate === 'auto' || o.bitrate === 'alta' || o.bitrate === 'media' || o.bitrate === 'ligera')
    out.bitrate = o.bitrate
  if (o.codec === 'h264' || o.codec === 'hevc') out.codec = o.codec
  if (o.audioBitrate === '128k' || o.audioBitrate === '192k' || o.audioBitrate === '256k' || o.audioBitrate === '320k')
    out.audioBitrate = o.audioBitrate
  return Object.keys(out).length ? out : undefined
}

export function normalizarEstadoPista(v: unknown): EstadoPista | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const o = v as Record<string, unknown>
  const out: EstadoPista = {}
  if (o.oculta === true) out.oculta = true
  if (o.silenciada === true) out.silenciada = true
  if (o.bloqueada === true) out.bloqueada = true
  return out.oculta || out.silenciada || out.bloqueada ? out : undefined
}

export function normalizarAudioPistas(v: unknown): Record<string, EstadoPistaAudio> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const out: Record<string, EstadoPistaAudio> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    const p = normalizarEstadoPista(val)
    const o = val as Record<string, unknown>
    const mudos = Array.isArray(o?.mudos) ? o.mudos.filter((x): x is string => typeof x === 'string') : []
    if (p || mudos.length) out[k] = { ...p, ...(mudos.length ? { mudos } : {}) }
  }
  return Object.keys(out).length ? out : undefined
}

/** Reparte los clips de audio en filas como en los editores de video: el sonido de los clips comparte la fila `voz`; los
 *  añadidos con `carril` fijo se agrupan por él y los sueltos caen en la primera fila donde no pisan a otro. */
export function repartirCarrilesAudio<
  T extends { id: string; origenClip?: string; carril?: number; desde: number; hasta: number }
>(audios: T[]): { key: number | 'voz'; items: T[] }[] {
  const esVoz = (a: T) => !!a.origenClip && a.carril == null
  const voz = audios.filter(esVoz)
  const resto = audios.filter((a) => !esVoz(a))
  const Vs = [...new Set(resto.filter((a) => a.carril != null).map((a) => a.carril!))].sort((x, y) => x - y)
  const grupos: { key: number; items: T[]; ocup: [number, number][] }[] = Vs.map((v) => ({
    key: v,
    items: [],
    ocup: []
  }))
  for (const a of resto) {
    if (a.carril == null) continue
    const g = grupos[Vs.indexOf(a.carril)]
    g.items.push(a)
    g.ocup.push([a.desde, a.hasta])
  }
  let libre = (Vs[Vs.length - 1] ?? -1) + 1
  const cabe = (g: (typeof grupos)[number], ini: number, fin: number) =>
    g.ocup.every(([a, b]) => ini >= b - 0.001 || fin <= a + 0.001)
  const autos = resto
    .filter((a) => a.carril == null)
    .map((a) => ({ a, ini: a.desde, fin: a.hasta }))
    .sort((x, y) => x.ini - y.ini || x.fin - y.fin)
  for (const s of autos) {
    let g = grupos.find((x) => cabe(x, s.ini, s.fin))
    if (!g) {
      g = { key: libre++, items: [], ocup: [] }
      grupos.push(g)
    }
    g.items.push(s.a)
    g.ocup.push([s.ini, s.fin])
  }
  return [
    ...(voz.length ? [{ key: 'voz' as const, items: voz }] : []),
    ...grupos.filter((g) => g.items.length).map(({ key, items }) => ({ key, items }))
  ]
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

const textosDe = (v: unknown) =>
  Array.isArray(v) ? v.slice(0, 20).map((t) => (typeof t === 'string' ? t.slice(0, 200) : '')) : undefined
/** La caja y el lugar de una fila editable, como los manda el servidor (issue 186). */
function cajaYLugar(o: Record<string, unknown>): { cajas?: (Caja | null)[]; lugar?: string; noCabe?: boolean } {
  const cajas = Array.isArray(o.cajas)
    ? o.cajas.slice(0, 20).map((c) => {
        const v = c && typeof c === 'object' ? (c as Record<string, unknown>) : undefined
        return v ? (leerCaja(`${v.ancho} ${v.tam} ${v.em} ${v.renglones}`) ?? null) : null
      })
    : undefined
  return {
    ...(cajas?.some(Boolean) ? { cajas } : {}),
    ...(typeof o.lugar === 'string' ? { lugar: o.lugar.slice(0, 200) } : {}),
    ...(o.noCabe === true ? { noCabe: true } : {})
  }
}
const seg2 = (v: unknown) => (Number.isFinite(num(v)) ? Math.round(Math.max(0, num(v)) * 100) / 100 : 0)

/** Lo de una capa editable (Spec 15.P) en una fila `ref`: su marca, sus textos (tarjeta) y la versión del estilo. */
function editableDe(
  o: Record<string, unknown>
): Pick<OverlayTexto, 'editable' | 'textos' | 'estilo' | 'cajas' | 'lugar' | 'noCabe'> {
  if (o.editable !== true) return {}
  const textos = textosDe(o.textos)
  const e = o.estilo && typeof o.estilo === 'object' ? (o.estilo as Record<string, unknown>) : undefined
  const textosEstilo = textosDe(e?.textos)
  return {
    editable: true,
    ...cajaYLugar(o),
    ...(textos ? { textos } : {}),
    ...(e && typeof e.texto === 'string'
      ? {
          estilo: {
            texto: e.texto.slice(0, 200),
            desde: seg2(e.desde),
            hasta: seg2(e.hasta),
            ...(textosEstilo ? { textos: textosEstilo } : {})
          }
        }
      : {})
  }
}

/** Lo de un material que se puede cambiar (issue 662) en una fila `ref`: su hueco y el archivo que va en su lugar. */
function materialDe(o: Record<string, unknown>): Partial<OverlayTexto> {
  if (o.capa !== 'material' || typeof o.hueco !== 'string' || !o.hueco) return {}
  const material = normalizarMaterial(o.material)
  return {
    hueco: o.hueco,
    ...(o.soloFoto === true ? { soloFoto: true } : {}),
    ...(material ? { material } : {}),
    ...(material && o.falta === true ? { falta: true } : {}),
    ...(typeof o.sinSitio === 'string' && o.sinSitio ? { sinSitio: o.sinSitio.slice(0, 120) } : {})
  }
}

/** Lo de una línea de subtítulos editable (Spec 15.P): su marca y la versión del estilo. */
function lineaEditable(
  o: Record<string, unknown>
): Pick<SubtituloItem, 'editable' | 'estilo' | 'cajas' | 'lugar' | 'noCabe'> {
  const v = o.estilo
  const e = v && typeof v === 'object' ? (v as Record<string, unknown>) : undefined
  return {
    editable: true,
    ...cajaYLugar(o),
    ...(e && typeof e.texto === 'string'
      ? { estilo: { texto: e.texto.trim().slice(0, 300), inicio: seg2(e.inicio), fin: seg2(e.fin) } }
      : {})
  }
}

/** Si `v` es el id de una animación (de las 6, o `ninguna`). */
export function esAnimacion(v: unknown): v is AnimacionTexto {
  return typeof v === 'string' && ANIMACIONES_SET.has(v)
}

/**
 * Lo que un texto o los subtítulos cambian de su animación (Spec 22.C2): cada medida dentro de su rango de
 * `MEDIDAS_SUB.rangosAnim` (a centésimas, o letras enteras por segundo), la curva y la dirección de su lista y el
 * cursor sí o no. Lo que no es de su tipo se descarta; sin nada que valga, `undefined`.
 */
export function normalizarAnim(crudo: unknown): ParamsAnim | undefined {
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return undefined
  const o = crudo as Record<string, unknown>
  const out: ParamsAnim = {}
  for (const k of Object.keys(MEDIDAS_SUB.rangosAnim) as (keyof typeof MEDIDAS_SUB.rangosAnim)[]) {
    const n = num(o[k])
    if (!Number.isFinite(n)) continue
    const [min, max] = MEDIDAS_SUB.rangosAnim[k]
    out[k] = clamp(k === 'letras' ? Math.round(n) : Math.round(n * 100) / 100, min, max)
  }
  if (CURVAS_ANIM.some((c) => c.id === o.curva)) out.curva = o.curva as ParamsAnim['curva']
  if ((MEDIDAS_SUB.direcciones as readonly unknown[]).includes(o.direccion))
    out.direccion = o.direccion as ParamsAnim['direccion']
  if (typeof o.cursor === 'boolean') out.cursor = o.cursor
  return Object.keys(out).length ? out : undefined
}

export function normalizarTextos(crudo: unknown): OverlayTexto[] {
  const arr: unknown[] = Array.isArray(crudo)
    ? crudo
    : crudo && typeof crudo === 'object' && Array.isArray((crudo as any).textos)
      ? (crudo as any).textos
      : []
  const out: OverlayTexto[] = []
  let propios = 0
  let refs = 0
  for (const v of arr) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue
    const o = v as Record<string, unknown>
    if (o.ref === true ? refs >= TOPE_REF : propios >= TOPE_TEXTOS) continue
    const texto = typeof o.texto === 'string' ? o.texto.slice(0, 200) : ''
    if (!texto.trim()) continue
    const desde = Math.max(0, Number.isFinite(num(o.desde)) ? num(o.desde) : 0)
    const hastaRaw = Number.isFinite(num(o.hasta)) ? num(o.hasta) : desde + 2
    const hasta = Math.max(desde + 0.2, hastaRaw)
    const id = typeof o.id === 'string' && o.id ? o.id : `txt-${Math.random().toString(36).slice(2, 8)}`
    const plantilla =
      o.plantilla === 'titulo' || o.plantilla === 'etiqueta' || o.plantilla === 'pill' || o.plantilla === 'minimal'
        ? o.plantilla
        : 'titulo'
    const animacion = esAnimacion(o.animacion) ? o.animacion : MEDIDAS_SUB.animacion
    const anim = normalizarAnim(o.anim)
    const x = Number.isFinite(num(o.x)) ? clamp(Math.round(num(o.x) * 1000) / 1000, 0.05, 0.95) : 0.5
    const y = Number.isFinite(num(o.y)) ? clamp(Math.round(num(o.y) * 1000) / 1000, 0.08, 0.92) : 0.22
    const escala = Number.isFinite(num(o.escala)) ? clamp(Math.round(num(o.escala) * 100) / 100, 0.5, 2.5) : 1
    const color = typeof o.color === 'string' && HEX_COLOR.test(o.color) ? o.color : '#ffffff'
    const fondo = typeof o.fondo === 'string' && HEX_COLOR.test(o.fondo) ? o.fondo : undefined
    const filaRaw = num(o.fila)
    const fila = Number.isFinite(filaRaw) ? clamp(Math.round(filaRaw), 0, 23) : undefined
    const fuente =
      typeof o.fuente === 'string' && FUENTES_TEXTO_SET.has(o.fuente) ? (o.fuente as FuenteTexto) : undefined
    const tamano = num(o.tamano)
    out.push({
      id,
      texto,
      desde: Math.round(desde * 100) / 100,
      hasta: Math.round(hasta * 100) / 100,
      plantilla,
      animacion,
      ...(anim ? { anim } : {}),
      x,
      y,
      escala,
      color,
      ...(fondo ? { fondo } : {}),
      ...(Number.isFinite(tamano) ? { tamano: clamp(Math.round(tamano * 2) / 2, 20, 200) } : {}),
      ...(fila !== undefined ? { fila } : {}),
      ...(fuente ? { fuente } : {}),
      ...(o.ref === true ? { ref: true } : {}),
      ...(o.ref === true && (o.capa === 'tarjeta' || o.capa === 'material') ? { capa: o.capa } : {}),
      ...(o.ref === true ? { ...editableDe(o), ...materialDe(o) } : {})
    })
    if (o.ref === true) refs++
    else propios++
  }
  return out
}

/**
 * Los subtítulos guardados en un `recortes.json` (o en lo que manda el Editor), o `undefined` si no traen la clave:
 * sin ella, el export los saca de la transcripción; `[]` es «sin subtítulos» (`unir.py`).
 */
export function subtitulosGuardados(doc: unknown): SubtituloItem[] | undefined {
  return doc && typeof doc === 'object' && Array.isArray((doc as any).subtitulos)
    ? normalizarSubtitulos(doc)
    : undefined
}

/**
 * Los subtítulos que se guardan al reemplazar `previos` (los del archivo) por `nuevos`. Una lista vacía solo apaga los
 * automáticos (`[]`) si había clave o si el Editor mostraba la pista automática (`auto`): es quitar los que había. Sin
 * clave antes ni pista, vacía no cambia nada, y así guardar sin tocar los subtítulos (el Editor siempre manda la lista)
 * no los apaga. Sin `nuevos`, queda lo que había.
 */
export function subtitulosAGuardar(
  nuevos: SubtituloItem[] | undefined,
  previos: SubtituloItem[] | undefined,
  /** El Editor mostraba la pista automática (`subtitulosAuto` del GET, Spec 15.E): lo que mande, aunque sea `[]`, es
   *  lo que la persona dejó de ella. */
  auto = false
): SubtituloItem[] | undefined {
  if (!nuevos) return previos
  return nuevos.length || previos || auto ? nuevos : undefined
}

export function normalizarSubtitulos(crudo: unknown): SubtituloItem[] {
  const arr: unknown[] = Array.isArray(crudo)
    ? crudo
    : crudo && typeof crudo === 'object' && Array.isArray((crudo as any).subtitulos)
      ? (crudo as any).subtitulos
      : []
  const out: SubtituloItem[] = []
  let propios = 0
  let refs = 0
  for (const v of arr) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue
    const o = v as Record<string, unknown>
    if (o.ref === true ? refs >= TOPE_REF : propios >= TOPE_SUBTITULOS) continue
    const texto = typeof o.texto === 'string' ? o.texto.trim().slice(0, 300) : ''
    if (!texto) continue
    const inicio = Math.max(0, Number.isFinite(num(o.inicio)) ? num(o.inicio) : 0)
    const fin = Math.max(inicio + MIN_LINEA_SUB, Number.isFinite(num(o.fin)) ? num(o.fin) : inicio + 1.5)
    const id = typeof o.id === 'string' && o.id ? o.id : `sub-${out.length + 1}`
    const color = typeof o.color === 'string' && HEX_COLOR.test(o.color) ? o.color : undefined
    let palabras: PalabraSub[] | undefined
    if (Array.isArray(o.palabras)) {
      const ws = o.palabras
        .map((w): PalabraSub | null => {
          if (!w || typeof w !== 'object') return null
          const kw = w as Record<string, unknown>
          const t = typeof kw.t === 'string' ? kw.t.trim() : ''
          const s = num(kw.s)
          const e = num(kw.e)
          if (!t || !Number.isFinite(s) || !Number.isFinite(e) || e <= s) return null
          const icono =
            typeof kw.icono === 'string' && kw.icono ? kw.icono.slice(0, 200) : kw.icono === null ? null : undefined
          return {
            t,
            s: Math.round(s * 100) / 100,
            e: Math.round(e * 100) / 100,
            ...(kw.clave === true ? { clave: true } : {}),
            ...(kw.caja === true ? { caja: true } : {}),
            ...(icono !== undefined ? { icono } : {})
          }
        })
        .filter((x): x is PalabraSub => !!x)
      if (ws.length) palabras = ws
    }
    const filaRaw = num(o.fila)
    const fila = Number.isFinite(filaRaw) ? clamp(Math.round(filaRaw), 0, 23) : undefined
    out.push({
      id,
      inicio: Math.round(inicio * 100) / 100,
      fin: Math.round(fin * 100) / 100,
      texto,
      ...(palabras ? { palabras } : {}),
      ...(fila !== undefined ? { fila } : {}),
      ...(color ? { color } : {}),
      ...(o.ref === true ? { ref: true } : {}),
      ...(o.ref === true && o.editable === true ? lineaEditable(o) : {}),
      ...(o.ref !== true && anclaDe(o.ancla) ? { ancla: anclaDe(o.ancla) } : {})
    })
    if (o.ref === true) refs++
    else propios++
  }
  return out.sort((a, b) => a.inicio - b.inicio)
}

/** El ancla guardada de una línea, limpia: su clip y las palabras con texto y tramo, en milésimas. */
function anclaDe(v: unknown): AnclaSub | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const o = v as Record<string, unknown>
  if (typeof o.clip !== 'string' || !o.clip || !Array.isArray(o.palabras)) return undefined
  const palabras = o.palabras.flatMap((w): PalabraSub[] => {
    if (!w || typeof w !== 'object') return []
    const k = w as Record<string, unknown>
    const t = typeof k.t === 'string' ? k.t.trim() : ''
    const s = num(k.s)
    const e = num(k.e)
    return t && s >= 0 && e > s ? [{ t, s: r3(s), e: r3(e) }] : []
  })
  return palabras.length ? { clip: o.clip.slice(0, 200), palabras: palabras.slice(0, 300) } : undefined
}

export function normalizarEstiloSubtitulo(crudo: unknown): EstiloSubtitulo | undefined {
  const v =
    crudo && typeof crudo === 'object' && !Array.isArray(crudo) && 'subEstilo' in (crudo as any)
      ? (crudo as any).subEstilo
      : crudo
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const o = v as Record<string, unknown>
  const out: EstiloSubtitulo = {}
  if (typeof o.plantilla === 'string' && PLANTILLAS_SUB_SET.has(o.plantilla))
    out.plantilla = o.plantilla as PlantillaSub
  const tam = num(o.tamano)
  if (Number.isFinite(tam)) out.tamano = clamp(Math.round(tam), 32, 120)
  if (typeof o.color === 'string' && HEX_COLOR.test(o.color)) out.color = o.color
  if (typeof o.acento === 'string' && HEX_COLOR.test(o.acento)) out.acento = o.acento
  if (typeof o.cajaColor === 'string' && HEX_COLOR.test(o.cajaColor)) out.cajaColor = o.cajaColor
  const posY = num(o.posicionY)
  if (Number.isFinite(posY)) out.posicionY = clamp(Math.round(posY * 100) / 100, 0.1, 0.92)
  const renglones = num(o.renglones)
  if (Number.isFinite(renglones)) out.renglones = clamp(Math.round(renglones), 1, 3)
  if (typeof o.fuente === 'string' && FUENTES_TEXTO_SET.has(o.fuente)) out.fuente = o.fuente as FuenteTexto
  if (typeof o.mayusculas === 'boolean') out.mayusculas = o.mayusculas
  // Las medidas de cada estilo, dentro de su rango y a centésimas (las opacidades) o milésimas de `em`.
  const medida = (k: keyof typeof MEDIDAS_SUB.rangos, decimales: number) => {
    const n = num(o[k])
    if (!Number.isFinite(n)) return
    const [min, max] = MEDIDAS_SUB.rangos[k]
    out[k] = clamp(Math.round(n * 10 ** decimales) / 10 ** decimales, min, max)
  }
  medida('espaciado', 3)
  medida('trazo', 3)
  medida('sombra', 2)
  medida('sombraDist', 3)
  medida('fondoOpacidad', 2)
  medida('fondoRadio', 3)
  for (const k of ['trazoColor', 'fondoColor'] as const) {
    const c = o[k]
    if (typeof c === 'string' && HEX_COLOR.test(c)) out[k] = c
  }
  if (esAnimacion(o.animacion)) out.animacion = o.animacion
  const anim = normalizarAnim(o.anim)
  if (anim) out.anim = anim
  const colores = o.colores
  if (colores && typeof colores === 'object' && !Array.isArray(colores)) {
    const c = colores as Record<string, unknown>
    const estado = (k: 'activa' | 'resto' | 'inactiva') =>
      typeof c[k] === 'string' && HEX_COLOR.test(c[k]) ? { [k]: c[k] } : {}
    const cols = { ...estado('activa'), ...estado('resto'), ...estado('inactiva') }
    if (Object.keys(cols).length) out.colores = cols as NonNullable<EstiloSubtitulo['colores']>
  }
  return Object.keys(out).length ? out : undefined
}

const leeSrtTiempo = (txt: string): number => {
  const m = /(\d+):(\d{2}):(\d{2})[,.](\d{1,3})/.exec(txt.trim())
  if (!m) return Number.NaN
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000
}

/** Reparte el tiempo de un subtítulo proporcionalmente entre sus palabras para edición palabra por palabra. */
export function repartirPalabras(texto: string, inicio: number, fin: number): PalabraSub[] {
  const parts = texto.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return []
  const dur = Math.max(0.1, fin - inicio)
  const totalChars = Math.max(
    1,
    parts.reduce((acc, p) => acc + p.length, 0)
  )
  let t = inicio
  return parts.map((p, idx) => {
    const share = idx === parts.length - 1 ? fin - t : (dur * p.length) / totalChars
    const s = Math.round(t * 100) / 100
    const e = Math.round((t + share) * 100) / 100
    t += share
    return { t: p, s, e: Math.max(s + 0.05, e) }
  })
}

/**
 * Divide segmentos largos de transcripción (Whisper) en bloques cortos de hasta `maxPalabras` (3 por defecto, igual que
 * `unir.py`), repartiendo el tiempo proporcionalmente al largo de cada grupo y generando sus palabras.
 */
export function segmentarSubtitulos(
  segs: { start: number; end: number; text: string }[],
  maxPalabras = 3
): SubtituloItem[] {
  const out: SubtituloItem[] = []
  const maxW = Math.max(1, Math.min(8, Math.round(maxPalabras)))
  for (const s of segs) {
    if (!s || typeof s.text !== 'string' || !Number.isFinite(s.start) || !Number.isFinite(s.end) || s.end <= s.start)
      continue
    const palabras = s.text.trim().split(/\s+/).filter(Boolean)
    if (!palabras.length) continue
    const grupos: string[][] = []
    for (let i = 0; i < palabras.length; i += maxW) grupos.push(palabras.slice(i, i + maxW))
    const totalChars = Math.max(
      1,
      grupos.reduce((acc, g) => acc + g.join(' ').length, 0)
    )
    let t = Math.max(0, s.start)
    const span = Math.max(0.1, s.end - t)
    grupos.forEach((g, idx) => {
      const txt = g.join(' ')
      const share =
        idx === grupos.length - 1 ? Math.max(0.1, s.end - t) : Math.max(0.1, (span * txt.length) / totalChars)
      const ini = Math.round(t * 100) / 100
      const fin = Math.round(Math.max(ini + 0.1, t + share) * 100) / 100
      t = fin
      out.push({ id: `tr-${out.length + 1}`, inicio: ini, fin, texto: txt, palabras: repartirPalabras(txt, ini, fin) })
    })
    if (out.length >= 200) break
  }
  return out.slice(0, 200)
}

/** Agrupa una lista existente de subtítulos en bloques cortos de hasta `maxPalabras`. */
export function trocearSubtitulos(subs: SubtituloItem[], maxPalabras = 3): SubtituloItem[] {
  return segmentarSubtitulos(
    subs.map((s) => ({ start: s.inicio, end: s.fin, text: s.texto })),
    maxPalabras
  )
}

export function parseSrt(srt: string): SubtituloItem[] {
  const bloques = srt
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\n{2,}/)
  const out: SubtituloItem[] = []
  for (const blk of bloques) {
    const lines = blk
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length < 2) continue
    const ti = lines.findIndex((l) => l.includes('-->'))
    if (ti < 0) continue
    const [rawA, rawB] = lines[ti].split('-->')
    const inicio = leeSrtTiempo(rawA ?? '')
    const fin = leeSrtTiempo(rawB ?? '')
    const texto = lines
      .slice(ti + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim()
    if (!Number.isFinite(inicio) || !Number.isFinite(fin) || fin <= inicio || !texto) continue
    const iR = Math.round(inicio * 100) / 100
    const fR = Math.round(fin * 100) / 100
    out.push({ id: `srt-${out.length + 1}`, inicio: iR, fin: fR, texto, palabras: repartirPalabras(texto, iR, fR) })
  }
  return out
}

export function exportSrt(items: SubtituloItem[]): string {
  return [...items]
    .sort((a, b) => a.inicio - b.inicio)
    .map((s, idx) => `${idx + 1}\n${tiempoSrt(s.inicio)} --> ${tiempoSrt(s.fin)}\n${s.texto.trim()}\n`)
    .join('\n')
}

/** Expande los clips reales del disco con copias/freeze virtuales registradas en `ajustes` o `orden`, y aplica el orden. */
export function clipsActivos(
  clips: ClipRecorte[],
  ajustes: Record<string, Partial<AjusteClip> | undefined>,
  orden?: string[]
): ClipRecorte[] {
  const basePorNombre = new Map(clips.map((c) => [c.nombre, c]))
  const extras: ClipRecorte[] = []
  for (const [id, aj] of Object.entries(ajustes)) {
    if (!aj || basePorNombre.has(id)) continue
    const fuente = aj.fuente
    const origen = fuente ? basePorNombre.get(fuente) : undefined
    if (!origen) continue
    extras.push({
      ...origen,
      nombre: id,
      fuente,
      desde: aj.desde ?? 0,
      hasta: aj.hasta ?? (aj.congelarEn !== undefined ? 2 : 0),
      transicion: aj.transicion ?? '',
      quita: aj.quita ?? [],
      cortes: aj.cortes ?? [],
      finAuto: aj.congelarEn !== undefined ? undefined : origen.finAuto,
      volumen: aj.volumen ?? 1,
      silencio: !!aj.silencio,
      audioSeparado: !!aj.audioSeparado,
      fadeIn: aj.fadeIn ?? 0,
      fadeOut: aj.fadeOut ?? 0
    })
  }
  return ordenarClips([...clips, ...extras], orden)
}

/** Reordena los clips según `orden`, conservando al final cualquier clip no listado en su orden original. */
export function ordenarClips<T extends { nombre: string }>(clips: T[], orden?: string[]): T[] {
  if (!orden?.length) return clips
  const porNombre = new Map(clips.map((c) => [c.nombre, c]))
  const usados = new Set<string>()
  const out: T[] = []
  for (const nombre of orden) {
    const clip = porNombre.get(nombre)
    if (!clip || usados.has(nombre)) continue
    usados.add(nombre)
    out.push(clip)
  }
  for (const clip of clips) {
    if (!usados.has(clip.nombre)) out.push(clip)
  }
  return out
}

export function serializarRecortes(
  ajustes: Record<string, AjusteClip>,
  nombres?: Set<string>,
  audios: PistaAudio[] = [],
  orden?: string[],
  meta?: {
    formato?: FormatoVideo
    exportar?: ExportPreset
    pistaVideo?: EstadoPista
    pistaAudio?: EstadoPista
    audioPistas?: Record<string, EstadoPistaAudio>
    textos?: OverlayTexto[]
    imagenes?: ImagenEncima[]
    efectos?: EfectoEncima[]
    subtitulos?: SubtituloItem[]
    subEstilo?: EstiloSubtitulo
    /** Las fuentes declaradas: sin ellas, el documento no lleva la clave (un proyecto de antes queda igual). */
    fuentes?: FuenteDeclarada[]
  }
): RecortesDoc {
  const clips: Record<string, AjusteClip> = {}
  const permitidos = new Set(nombres ?? [])
  for (const [k, v] of Object.entries(ajustes)) {
    const esReal = !nombres || nombres.has(k)
    const esCopia = !esReal && !!v?.fuente && (!nombres || nombres.has(v.fuente))
    if (!esReal && !esCopia) continue
    const durMax = Number.POSITIVE_INFINITY
    const limpio = limpiarAjuste(v, durMax)
    if (limpio) {
      if (esCopia && v.fuente) limpio.fuente = v.fuente
      clips[k] = limpio
      permitidos.add(k)
    }
  }
  const aud = audios.map(limpiarAudio).filter((x): x is PistaAudio => !!x)
  const ord = orden?.length ? normalizarOrden(orden, nombres ? permitidos : undefined) : []
  const pv = normalizarEstadoPista(meta?.pistaVideo)
  const pa = normalizarEstadoPista(meta?.pistaAudio)
  const aps = normalizarAudioPistas(meta?.audioPistas)
  const txts = meta?.textos?.length ? normalizarTextos(meta.textos) : []
  const imgs = normalizarImagenes(meta?.imagenes)
  const efs = normalizarEfectos(meta?.efectos)
  const subs = meta?.subtitulos?.length ? normalizarSubtitulos(meta.subtitulos) : []
  const subEst = normalizarEstiloSubtitulo(meta?.subEstilo)
  const exp = normalizarExport(meta?.exportar)
  return {
    version: 2,
    clips,
    ...(meta?.fuentes !== undefined ? { fuentes: normalizarFuentes(meta.fuentes) ?? [] } : {}),
    ...(ord.length ? { orden: ord } : {}),
    ...(aud.length ? { audios: aud } : {}),
    ...(txts.length ? { textos: txts } : {}),
    ...(imgs.length ? { imagenes: imgs } : {}),
    ...(efs.length ? { efectos: efs } : {}),
    // `subtitulos` se conserva aunque venga vacío si el campo existía en la entrada: [] explícito = «sin
    // subtítulos» (el export no los regenera); la clave ausente = auto desde la transcripción.
    ...(meta?.subtitulos !== undefined ? { subtitulos: subs } : {}),
    ...(subEst ? { subEstilo: subEst } : {}),
    ...(meta?.formato ? { formato: meta.formato } : {}),
    ...(exp ? { exportar: exp } : {}),
    ...(pv ? { pistaVideo: pv } : {}),
    ...(pa ? { pistaAudio: pa } : {}),
    ...(aps ? { audioPistas: aps } : {})
  }
}

/* ---------- Fuentes declaradas (Spec 15.H) ---------- */

/** Las imágenes y los videos que pueden ser fuentes declaradas: los que FFmpeg abre (`IMAGENES` de `unir.py`). */
export const EXT_IMAGEN = ['.png', '.jpg', '.jpeg', '.webp']
export const EXT_VIDEO = ['.mp4', '.mov', '.m4v', '.webm', '.mkv']
const TOPE_FUENTES = 200
/** El id de una escena: la voz TTS de `unir.py` va por el nombre del archivo, y una fuente con ese id la confundiría. */
const ID_ESCENA = /^esc-\d+$/i
/** Un id de fuente: sin `#` (los bloques de un clip partido) ni `~` (sus copias), que la línea de tiempo usa. */
const ID_FUENTE = /^[\w-]{1,60}$/

const extension = (ruta: string) => {
  const nombre = ruta.slice(ruta.lastIndexOf('/') + 1)
  const punto = nombre.lastIndexOf('.')
  return punto > 0 ? nombre.slice(punto).toLowerCase() : ''
}

/**
 * La ruta de una fuente como se guarda: relativa a la carpeta del proyecto, con `/`, sin `./` delante. `undefined` si no
 * lo es: absoluta, de otra unidad o de la red, una dirección, o que sube de carpeta (`..`). Pasar a relativa una ruta
 * absoluta que está dentro del proyecto lo hace el servidor, que sabe dónde está.
 */
export function rutaDeFuente(ruta: unknown): string | undefined {
  if (typeof ruta !== 'string') return undefined
  const r = ruta.trim().replaceAll('\\', '/')
  // biome-ignore lint/suspicious/noControlCharactersInRegex: una ruta con caracteres de control no es una ruta
  if (!r || /[\x00-\x1f]/.test(r) || r.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(r)) return undefined
  const partes = r.split('/').filter((p) => p && p !== '.')
  if (!partes.length || partes.includes('..')) return undefined
  return partes.join('/')
}

/** Las fuentes declaradas de un documento (o una lista): válidas y sin repetir id. `undefined` si no tiene la clave. */
export function normalizarFuentes(crudo: unknown): FuenteDeclarada[] | undefined {
  const lista = Array.isArray(crudo)
    ? crudo
    : crudo && typeof crudo === 'object' && Array.isArray((crudo as { fuentes?: unknown }).fuentes)
      ? (crudo as { fuentes: unknown[] }).fuentes
      : undefined
  if (!lista) return undefined
  const out: FuenteDeclarada[] = []
  for (const f of lista) {
    if (!f || typeof f !== 'object' || out.length >= TOPE_FUENTES) continue
    const { id, ruta, tipo, nombre } = f as Record<string, unknown>
    const limpia = rutaDeFuente(ruta)
    if (typeof id !== 'string' || !ID_FUENTE.test(id) || ID_ESCENA.test(id) || out.some((x) => x.id === id)) continue
    if (!limpia || (tipo !== 'video' && tipo !== 'imagen')) continue
    if (!(tipo === 'imagen' ? EXT_IMAGEN : EXT_VIDEO).includes(extension(limpia))) continue
    const visible = typeof nombre === 'string' ? nombre.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
    out.push({ id, ruta: limpia, tipo, ...(visible ? { nombre: visible } : {}) })
  }
  return out
}

/**
 * Las fuentes de la pista principal: las descubiertas y, detrás, las declaradas cuyo id no es ya de una descubierta.
 * `crear` da la de cada declarada, o nada si no se puede usar (su archivo no está). Sin declaradas, las descubiertas.
 */
export function conFuentesDeclaradas<T extends { nombre: string }>(
  descubiertas: T[],
  fuentes: FuenteDeclarada[] | undefined,
  crear: (f: FuenteDeclarada) => T | undefined
): T[] {
  if (!fuentes?.length) return descubiertas
  const nombres = new Set(descubiertas.map((c) => c.nombre))
  const nuevas = fuentes.filter((f) => !nombres.has(f.id)).map(crear)
  return [...descubiertas, ...nuevas.filter((c): c is T => !!c)]
}

/**
 * Las fuentes de la pista principal de un documento: las que da el servidor (`clipsBase`, ya con las declaradas que
 * tenía el proyecto) y las declaradas que un `addMedia` del mismo lote añadió después. Una imagen dura su `hasta`; un
 * video, lo que el servidor midió (`largos`). Así el servidor mide con esto la línea de tiempo tras el lote.
 */
export function fuentesDelDoc(
  clipsBase: ClipRecorte[],
  doc: Pick<RecortesDoc, 'fuentes'> & { clips: ConSubtitulos['ajustes']; version?: 2 },
  largos: Record<string, number> = {}
): ClipRecorte[] {
  // Una declarada que ya no está en `fuentes` (la borró una acción del mismo lote) sale de la base.
  const declaradas = new Set((doc.fuentes ?? []).map((f) => f.id))
  const base = clipsBase.filter((c) => !c.tipo || declaradas.has(c.nombre))
  return conFuentesDeclaradas(base, doc.fuentes, (f) => {
    const hasta = Number(doc.clips[f.id]?.hasta) || 0
    const duracion = f.tipo === 'imagen' ? hasta : (largos[f.ruta] ?? hasta)
    return duracion > 0 ? { ...ajusteBase(), nombre: f.id, ruta: f.ruta, duracion, tipo: f.tipo, hasta } : undefined
  })
}

/**
 * Cómo entra un audio de música o del proyecto en la línea: al 35 %, con ducking del 65 % y fundidos cortos de 0,02 s
 * para que el corte no chasquee. Lo usan el panel Medios del Editor y `addMedia`, por `audioAlInsertar`.
 */
export const AUDIO_INSERTADO = { volumen: 0.35, ducking: 0.65, fundido: 0.02 } as const

/**
 * Un audio recién puesto en la línea (Spec 15.L, decisión 9): entra entero, sin cortarlo al largo del video —lo que pase
 * del final no suena y se apaga con él (`gananciaAlFinal`)—, desde `en`, con los fundidos cortos de `AUDIO_INSERTADO`.
 * La música y lo del proyecto bajan bajo la voz; un `sonido` suena tal cual, sin ducking. `duracion`: lo que dura el
 * archivo; `carril`, la fila donde se soltó.
 */
export function audioAlInsertar(a: {
  id: string
  nombre: string
  src: string
  duracion: number
  en: number
  sonido?: boolean
  carril?: number
}): PistaAudio {
  return {
    id: a.id,
    nombre: a.nombre,
    src: a.src,
    inicio: 0,
    fin: Math.round(a.duracion * 100) / 100,
    en: Math.max(0, Math.round(a.en * 100) / 100),
    volumen: a.sonido ? 1 : AUDIO_INSERTADO.volumen,
    silencio: false,
    fadeIn: AUDIO_INSERTADO.fundido,
    fadeOut: AUDIO_INSERTADO.fundido,
    ducking: a.sonido ? 0 : AUDIO_INSERTADO.ducking,
    ...(a.carril !== undefined ? { carril: a.carril } : {})
  }
}

/**
 * Lo que tarda en apagarse un audio que sigue más allá del final del video: acaba con él (decisión 9), en vez de
 * cortarse de golpe. Es `FUNDIDO_AL_FINAL` de `unir.py`.
 */
export const FUNDIDO_AL_FINAL = 1.5

/**
 * La ganancia del fundido al final en el segundo `t` de salida (1 si no se apaga): un audio con `fin` que pasa de
 * `total`, el final del video, baja en línea recta hasta 0 en `total`, en `FUNDIDO_AL_FINAL` o en el 90 % de lo que
 * suena si entra más tarde. Es el `afade` que `unir.py` pone en esos audios.
 */
export function gananciaAlFinal(
  a: { inicio: number; fin: number; en: number; velocidad?: number },
  t: number,
  total: number
): number {
  if (!(a.fin > a.inicio) || a.en + durPista(a) <= total + 0.01 || total - a.en <= 0.05) return 1
  const f = Math.min(FUNDIDO_AL_FINAL, (total - a.en) * 0.9)
  return clamp((total - t) / f, 0, 1)
}

/** El export de solo el audio (Spec 15.L): WAV o M4A (AAC). MP3, cuando se haya probado en los tres sistemas. */
export type FormatoAudio = 'wav' | 'm4a'
/** El pedido de solo el audio: la mezcla entera, o un audio de la línea (`audioId`). */
export type PedidoAudio = { soloAudio: FormatoAudio; audioId?: string }

/** `{soloAudio, audioId}` de una petición, o `undefined` si no pide solo el audio (o lo pide mal). */
export function normalizarSoloAudio(v: unknown): PedidoAudio | undefined {
  if (!v || typeof v !== 'object') return undefined
  const { soloAudio, audioId } = v as { soloAudio?: unknown; audioId?: unknown }
  if (soloAudio !== 'wav' && soloAudio !== 'm4a') return undefined
  const id = typeof audioId === 'string' ? audioId.trim() : ''
  return id ? { soloAudio, audioId: id } : { soloAudio }
}

/** Lo que el pedido le pasa a `unir.py`. */
export const argsSoloAudio = (p: PedidoAudio | undefined): string[] =>
  p ? ['--solo-audio', p.soloAudio, ...(p.audioId ? ['--audio-id', p.audioId] : [])] : []

/** Dónde deja `unir.py` el audio: junto al MP4 del export, con su nombre, el id del audio si es uno, y su formato. */
export const salidaDeAudio = (mp4: string, p: PedidoAudio): string =>
  `${mp4.replace(/\.mp4$/i, '')}${p.audioId ? `-${p.audioId}` : ''}.${p.soloAudio}`

/** Un id para una fuente nueva (`imagen-1`, `video-2`…): nunca de escena ni uno de `usados`. */
export function idDeFuenteNueva(tipo: TipoFuente, usados: Iterable<string>): string {
  const ya = new Set(usados)
  let i = 1
  while (ya.has(`${tipo}-${i}`)) i++
  return `${tipo}-${i}`
}

/**
 * El `hasta` de una fuente al entrar en la pista principal. Una imagen dura `duracion` o, sin ella, lo mismo que «Pasar
 * a video» (`SEGUNDOS_VIDEO.porDefecto`, decisión 4 del dueño). Un video, su largo entero (`largo`) o `duracion` si es
 * menos: así el corte automático de `unir.py` nunca lo toca. Sin largo, un video no entra (`undefined`).
 */
export function hastaAlInsertar(tipo: TipoFuente, largo: number | undefined, duracion?: number): number | undefined {
  const pedido = typeof duracion === 'number' && Number.isFinite(duracion) && duracion >= MIN_PEDAZO ? duracion : 0
  if (tipo === 'imagen') return Math.round((pedido || SEGUNDOS_VIDEO.porDefecto) * 100) / 100
  if (!largo || !Number.isFinite(largo) || largo < MIN_PEDAZO) return undefined
  return Math.round(Math.min(pedido || largo, largo) * 100) / 100
}

/** Hasta dónde llega la fuente de un clip: su duración; una imagen no tiene tope (su largo es su `hasta`). */
export const topeDeFuente = (c: { duracion: number; tipo?: TipoFuente }): number =>
  c.tipo === 'imagen' ? Number.POSITIVE_INFINITY : c.duracion

/** El tope de cada fuente por su nombre: lo que `normalizarRecortes` y `limpiarAjuste` no dejan pasar. */
export const duracionesDe = (clips: { nombre: string; duracion: number; tipo?: TipoFuente }[]) =>
  Object.fromEntries(clips.map((c) => [c.nombre, topeDeFuente(c)]))

export function ajusteDe(ajustes: Record<string, Partial<AjusteClip> | undefined>, nombre: string): AjusteClip {
  return { ...ajusteBase(), ...(ajustes[nombre] ?? {}) }
}

/** Tramos sobrevivientes de un clip en segundos de fuente tras `desde`/`hasta` y `quita`, como `unir.py`. */
export function tramosDe(
  c: Pick<ClipRecorte, 'duracion' | 'finAuto' | 'quita' | 'tipo'>,
  a: Partial<Pick<AjusteClip, 'desde' | 'hasta' | 'quita'>>
): Quita[] {
  const tope = topeDeFuente(c)
  const desde = clamp(a.desde || 0, 0, Math.max(0, tope - 0.5))
  const deseado = (a.hasta ?? 0) > 0 ? (a.hasta as number) : (c.finAuto ?? c.duracion)
  const fin = clamp(deseado, desde + 0.3, tope)
  let segs: Quita[] = fin - desde >= MIN_PEDAZO ? [[desde, fin]] : []
  for (const [qa, qb] of [...(a.quita ?? c.quita ?? [])].sort((x, y) => x[0] - y[0])) {
    segs = segs.flatMap(([s, e]): Quita[] => {
      if (qb <= s || qa >= e) return [[s, e]]
      const out: Quita[] = []
      if (qa > s) out.push([s, Math.min(qa, e)])
      if (qb < e) out.push([Math.max(qb, s), e])
      return out
    })
  }
  return segs.filter(([s, e]) => e - s >= MIN_PEDAZO)
}

/** Segundo de la fuente del clip que corresponde a `off` segundos acumulados dentro de `segs`. */
export function fuenteEn(segs: Quita[], off: number): number {
  let acc = 0
  for (const [a, b] of segs) {
    if (off < acc + (b - a)) return a + (off - acc)
    acc += b - a
  }
  return segs.length ? segs[segs.length - 1][1] : 0
}

/** Une y ordena rangos de `quita` eliminando traslapes contiguos. */
export function sumaQuita(actual: Quita[] | undefined, nuevos: Quita[]): Quita[] {
  const out: Quita[] = []
  for (const [a, b] of [...(actual ?? []), ...nuevos].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1]
    if (last && a <= last[1] + 0.001) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}

export type BloqueClip = {
  segs: Quita[]
  transicion: string
  transicionDur?: number
  transicionParams?: ParamsTransicion
  corteA?: number
  corteD?: number
}

/** Bloques efectivos de un clip tras dividir `tramosDe` por sus `cortes`. */
export function bloquesDe(
  c: Pick<ClipRecorte, 'duracion' | 'finAuto' | 'quita' | 'cortes' | 'tipo'>,
  a: Partial<
    Pick<AjusteClip, 'desde' | 'hasta' | 'quita' | 'cortes' | 'transicion' | 'transicionDur' | 'transicionParams'>
  >
): BloqueClip[] {
  const segs = tramosDe(c, a)
  const cortes = (a.cortes ?? c.cortes ?? [])
    .map((k, i) => ({
      t: k.t,
      transicion: k.transicion ?? '',
      transicionDur: k.transicionDur,
      transicionParams: k.transicionParams,
      i
    }))
    .filter((k) => Number.isFinite(k.t) && k.t > 0.001 && k.t < topeDeFuente(c) - 0.001)
    .sort((x, y) => x.t - y.t)
  const at: { a: number; b: number; corte?: (typeof cortes)[number] }[] = []
  for (const [s, e] of segs) {
    const pts = cortes.filter((k) => k.t > s + 0.001 && k.t < e - 0.001)
    let prev = s
    for (const p of pts) {
      if (p.t - prev >= MIN_PEDAZO) at.push({ a: prev, b: p.t, corte: p })
      prev = p.t
    }
    if (e - prev >= MIN_PEDAZO) at.push({ a: prev, b: e })
  }
  const bloques: BloqueClip[] = []
  let nuevo = true
  for (const x of at) {
    if (nuevo) {
      bloques.push({ segs: [], transicion: '' })
      nuevo = false
    }
    const b = bloques[bloques.length - 1]
    b.segs.push([x.a, x.b])
    if (x.corte) {
      b.corteD = x.corte.i
      nuevo = true
    }
  }
  bloques.forEach((b, k) => {
    if (k > 0) b.corteA = bloques[k - 1].corteD
    const co = b.corteD !== undefined ? cortes.find((x) => x.i === b.corteD) : undefined
    b.transicion = k === bloques.length - 1 ? (a.transicion ?? '') : (co?.transicion ?? '')
    b.transicionDur = k === bloques.length - 1 ? a.transicionDur : co?.transicionDur
    const params = k === bloques.length - 1 ? a.transicionParams : co?.transicionParams
    if (params) b.transicionParams = params
  })
  return bloques
}

export type BloquePosicion = {
  c: ClipRecorte
  idx: number
  segs: Quita[]
  d: number
  vel: number
  reversa: boolean
  congelarEn?: number
  transicion: string
  transicionDur: number
  transicionParams?: ParamsTransicion
  id: string
  primero: boolean
  ultimo: boolean
  corteA?: number
  corteD?: number
}

export type ResultadoPosiciones = {
  eff: BloquePosicion[]
  trans: number[]
  S: number[]
  total: number
}

/** Calcula los bloques efectivos, sus inicios `S` en tiempo de salida y la duración `total`, igual que `unir.py`. */
export function calcularPosiciones(
  clips: ClipRecorte[],
  ajustes: Record<string, Partial<AjusteClip> | undefined>,
  orden?: string[]
): ResultadoPosiciones {
  const ordenados = clipsActivos(clips, ajustes, orden)
  const eff: BloquePosicion[] = ordenados
    .flatMap((c, idx): BloquePosicion[] => {
      const a = ajustes[c.nombre] ?? ajusteBase()
      const vel = Number.isFinite(a.velocidad) ? clamp(a.velocidad as number, 0.25, 4) : 1
      const reversa = !!a.reversa
      const congelarEn = a.congelarEn
      if (congelarEn !== undefined) {
        const hastaFreeze = (a.hasta ?? 0) > 0 ? (a.hasta as number) : 2
        const d = clamp(hastaFreeze - (a.desde || 0), MIN_PEDAZO, 30)
        return [
          {
            c,
            idx,
            segs: [[0, d] as Quita],
            d,
            vel: 1,
            reversa: false,
            congelarEn,
            transicion: a.transicion ?? '',
            transicionDur: a.transicionDur ?? duracionTransicion(a.transicion),
            ...(a.transicionParams ? { transicionParams: a.transicionParams } : {}),
            id: c.nombre,
            primero: true,
            ultimo: true
          }
        ]
      }
      const bs = bloquesDe(c, a)
      return bs.map(
        (b, k): BloquePosicion => ({
          c,
          idx,
          segs: b.segs,
          d: b.segs.reduce((t, [s, e]) => t + (e - s) / vel, 0),
          vel,
          reversa,
          transicion: b.transicion,
          transicionDur: b.transicionDur ?? duracionTransicion(b.transicion),
          ...(b.transicionParams ? { transicionParams: b.transicionParams } : {}),
          id: bs.length === 1 ? c.nombre : `${c.nombre}#${k}`,
          primero: k === 0,
          ultimo: k === bs.length - 1,
          corteA: b.corteA,
          corteD: b.corteD
        })
      )
    })
    .filter((e) => e.d >= MIN_PEDAZO)
  const trans = eff.map((e, i) => {
    if (i >= eff.length - 1 || !e.transicion) return 0
    const tope = Math.min(e.d, eff[i + 1].d) - 0.2
    return tope >= 0.15 ? Math.min(clamp(e.transicionDur || duracionTransicion(e.transicion), 0.15, 2), tope) : 0
  })
  const hay = trans.some((t) => t > 0)
  const S: number[] = eff.length ? [0] : []
  let acc = eff[0]?.d ?? 0
  for (let i = 1; i < eff.length; i++) {
    const t = trans[i - 1] || (hay ? CORTE_SUTIL : 0)
    S.push(acc - t)
    acc = acc - t + eff[i].d
  }
  return { eff, trans, S, total: acc }
}

/* ---------- El propio export de un proyecto armado a mano (issue 344) ---------- */

/** Los clips de `propios` y sus copias, como los nombran los ajustes, el orden, los audios y los subtítulos. */
function conSusCopias(doc: Pick<RecortesDoc, 'clips'>, propios: Set<string>): Set<string> {
  const copias = Object.entries(doc.clips ?? {}).filter(([, a]) => a?.fuente && propios.has(a.fuente))
  return new Set([...propios, ...copias.map(([id]) => id)])
}

/** ¿Guardó el documento algo de los clips `propios`? */
export function nombraClip(doc: RecortesDoc, propios: Set<string>): boolean {
  const fuera = conSusCopias(doc, propios)
  return (
    Object.keys(doc.clips ?? {}).some((id) => fuera.has(id)) ||
    !!doc.orden?.some((id) => fuera.has(id)) ||
    !!doc.audios?.some((a) => a.origenClip && fuera.has(a.origenClip)) ||
    !!doc.subtitulos?.some((s) => s.ancla && fuera.has(s.ancla.clip))
  )
}

/**
 * El documento de un proyecto armado a mano que se guardó con su propio export en la línea, sin él: se van su clip, sus
 * copias y el audio que se le separó. Lo demás de la persona se queda sobre lo que se veía: encima de una fuente, va con
 * ella; encima del export, en el segundo del montaje que ese cuadro es (el MP4 es el montaje). Un subtítulo anclado al
 * export queda suelto en ese segundo, salvo que otra línea ya lo ocupe («Auto» oyó lo mismo en los dos). `clips`: los
 * de la línea de entonces, con los `propios`.
 */
export function sinExportPropio(doc: RecortesDoc, clips: ClipRecorte[], propios: Set<string>): RecortesDoc {
  const fuera = conSusCopias(doc, propios)
  const ajustes = Object.fromEntries(Object.entries(doc.clips ?? {}).filter(([id]) => !fuera.has(id)))
  const orden = doc.orden?.filter((id) => !fuera.has(id))
  const antes = calcularPosiciones(clips, doc.clips ?? {}, doc.orden)
  const ahora = calcularPosiciones(
    clips.filter((c) => !propios.has(c.nombre)),
    ajustes,
    orden
  )
  const lugar = (t: number): number => {
    if (t >= antes.total) return t
    const i = antes.S.findLastIndex((s) => s <= t)
    const e = antes.eff[i]
    if (!e) return t
    if (fuera.has(e.c.nombre)) return r3(fuenteEn(e.segs, (t - antes.S[i]) * e.vel))
    return r3(ahora.S[ahora.eff.findIndex((x) => x.id === e.id)] + t - antes.S[i])
  }
  const enSuLugar = <T extends { desde: number; hasta: number }>(x: T): T => {
    const desde = lugar(x.desde)
    return { ...x, desde, hasta: r3(x.hasta + desde - x.desde) }
  }
  const lineas = (doc.subtitulos ?? []).map((s): SubtituloItem => {
    if (!s.ancla) {
      const d = lugar(s.inicio) - s.inicio
      const palabras = s.palabras?.map((w) => ({ ...w, s: r3(w.s + d), e: r3(w.e + d) }))
      return { ...s, inicio: r3(s.inicio + d), fin: r3(s.fin + d), ...(palabras ? { palabras } : {}) }
    }
    if (!fuera.has(s.ancla.clip)) return s
    const { ancla, ...suelto } = s
    const { palabras } = ancla
    return palabras.length
      ? { ...suelto, inicio: palabras[0].s, fin: palabras[palabras.length - 1].e, palabras }
      : suelto
  })
  const ocupadas = proyectarSubtitulos(
    lineas.filter((_, i) => !fuera.has(doc.subtitulos?.[i].ancla?.clip ?? '')),
    ahora
  )
  return {
    ...doc,
    clips: ajustes,
    ...(orden ? { orden } : {}),
    ...(doc.audios
      ? {
          audios: doc.audios
            .filter((a) => !a.origenClip || !fuera.has(a.origenClip))
            .map((a) => ({ ...a, en: lugar(a.en) }))
        }
      : {}),
    ...(doc.textos ? { textos: doc.textos.map(enSuLugar) } : {}),
    ...(doc.imagenes ? { imagenes: doc.imagenes.map(enSuLugar) } : {}),
    ...(doc.efectos ? { efectos: doc.efectos.map(enSuLugar) } : {}),
    ...(doc.subtitulos
      ? {
          subtitulos: lineas.filter(
            (s, i) =>
              !fuera.has(doc.subtitulos?.[i].ancla?.clip ?? '') ||
              !ocupadas.some((o) => o.inicio < s.fin && s.inicio < o.fin)
          )
        }
      : {})
  }
}

/* ---------- La edición de una carpeta, repartida entre sus videos (issue 351) ---------- */

/** El documento con el clip `de` llamado `a` en todo lo que lo nombra: ajustes, copias, orden, audios y subtítulos. */
export function renombrarClip(doc: RecortesDoc, de: string, a: string): RecortesDoc {
  const otro = (id: string) => (id === de ? a : id)
  return {
    ...doc,
    clips: Object.fromEntries(
      Object.entries(doc.clips).map(([id, x]) => [otro(id), x?.fuente === de ? { ...x, fuente: a } : x])
    ),
    ...(doc.orden ? { orden: doc.orden.map(otro) } : {}),
    ...(doc.audios ? { audios: doc.audios.map((x) => (x.origenClip === de ? { ...x, origenClip: a } : x)) } : {}),
    ...(doc.subtitulos
      ? {
          subtitulos: doc.subtitulos.map((s) => (s.ancla?.clip === de ? { ...s, ancla: { ...s.ancla, clip: a } } : s))
        }
      : {})
  }
}

/**
 * De una línea con varios videos terminados, la edición de uno solo (`nombre`), en sus propios segundos: sus ajustes,
 * sus copias, su audio separado y sus subtítulos, y los textos, imágenes, efectos, audios y subtítulos sueltos que
 * empiezan encima de él. Una fuente declarada (un video o una foto que añadió la persona) va con el video que tiene delante, o
 * con el primero si abre la línea. Un video que estaba quitado de la línea empieza limpio: vacío no se podría ver. El
 * formato, el export y el estilo de los subtítulos son los de todos. `clips`: los de la línea entera.
 */
export function soloDelClip(doc: RecortesDoc, clips: ClipRecorte[], nombre: string): RecortesDoc {
  const antes = calcularPosiciones(clips, doc.clips, doc.orden)
  const declaradas = new Set(doc.fuentes?.map((f) => f.id))
  const fuenteDe = (id: string) => doc.clips[id]?.fuente ?? id
  const enLinea = antes.eff.map((e) => fuenteDe(e.c.nombre))
  /** El video dueño de cada fuente de la línea. */
  const duenos = new Map<string, string>()
  for (const [i, f] of enLinea.entries()) {
    if (duenos.has(f)) continue
    const suyo = declaradas.has(f)
      ? (enLinea.slice(0, i).findLast((x) => !declaradas.has(x)) ?? enLinea.find((x) => !declaradas.has(x)))
      : f
    if (suyo !== undefined) duenos.set(f, suyo)
  }
  const esSuyo = (id: string) => duenos.get(fuenteDe(id)) === nombre
  const ajustes = Object.fromEntries(Object.entries(doc.clips).filter(([id]) => esSuyo(id)))
  const orden = doc.orden?.filter(esSuyo)
  const fuentes = doc.fuentes?.filter((f) => esSuyo(f.id))
  const ahora = calcularPosiciones(
    clips.filter((c) => esSuyo(c.nombre)),
    ajustes,
    orden
  )
  /** El segundo `t` de la línea entera en la de este video, o nada si ahí se ve otro. Pasado el final, el último. */
  const lugar = (t: number): number | undefined => {
    const i = Math.max(
      0,
      antes.S.findLastIndex((s) => s <= t)
    )
    const e = antes.eff[i]
    if (!e || !esSuyo(e.c.nombre)) return undefined
    return r3(ahora.S[ahora.eff.findIndex((x) => x.id === e.id)] + t - antes.S[i])
  }
  const enSuLugar = <T extends { desde: number; hasta: number }>(x: T): T[] => {
    const desde = lugar(x.desde)
    return desde === undefined ? [] : [{ ...x, desde, hasta: r3(x.hasta + desde - x.desde) }]
  }
  const { fuentes: _todas, ...resto } = doc
  return {
    ...resto,
    clips: ajustes,
    ...(fuentes?.length ? { fuentes } : {}),
    ...(orden ? { orden } : {}),
    ...(doc.audios
      ? {
          audios: doc.audios.flatMap((a) => {
            // El audio separado de un video es suyo aunque se haya movido encima de otro: ahí, empieza con él.
            const en = lugar(a.en) ?? (a.origenClip && esSuyo(a.origenClip) ? 0 : undefined)
            return en === undefined || (a.origenClip && !esSuyo(a.origenClip)) ? [] : [{ ...a, en }]
          })
        }
      : {}),
    ...(doc.textos ? { textos: doc.textos.flatMap(enSuLugar) } : {}),
    ...(doc.imagenes ? { imagenes: doc.imagenes.flatMap(enSuLugar) } : {}),
    ...(doc.efectos ? { efectos: doc.efectos.flatMap(enSuLugar) } : {}),
    ...(doc.subtitulos
      ? {
          subtitulos: doc.subtitulos.flatMap((s): SubtituloItem[] => {
            // Uno anclado va donde caen sus palabras, y sus segundos se vuelven a sacar de ahí.
            if (s.ancla) return esSuyo(s.ancla.clip) ? [s] : []
            const inicio = lugar(s.inicio)
            if (inicio === undefined) return []
            const d = inicio - s.inicio
            const palabras = s.palabras?.map((w) => ({ ...w, s: r3(w.s + d), e: r3(w.e + d) }))
            return [{ ...s, inicio, fin: r3(s.fin + d), ...(palabras ? { palabras } : {}) }]
          })
        }
      : {})
  }
}

/* ---------- Animaciones de clip (Spec 22.E1) ---------- */

export type GrupoAnimacion = 'acercar' | 'alejar' | 'golpe' | 'temblor' | 'aparecer' | 'desvanecer'
/**
 * Las animaciones de clip, con su nombre en el Editor y su duración por defecto en segundos. Cada una son keyframes
 * marcados con su `grupo` (`keyframesDeAnimacion`). Las de `salida` acaban en el final del clip y se quedan ahí cuando
 * se recorta (`anclarKeyframes`); las demás empiezan en su inicio. En un clip partido, `keyframesDeBloque`.
 */
export const ANIMACIONES_CLIP: { id: GrupoAnimacion; nombre: string; dur: number; salida?: true }[] = [
  {
    id: 'acercar',
    dur: 2,
    get nombre() {
      return textos('editor').animacionesClip.acercar
    }
  },
  {
    id: 'alejar',
    dur: 2,
    get nombre() {
      return textos('editor').animacionesClip.alejar
    }
  },
  {
    id: 'golpe',
    dur: 0.4,
    get nombre() {
      return textos('editor').animacionesClip.golpe
    }
  },
  {
    id: 'temblor',
    dur: 0.5,
    get nombre() {
      return textos('editor').animacionesClip.temblor
    }
  },
  {
    id: 'aparecer',
    dur: 0.5,
    get nombre() {
      return textos('editor').animacionesClip.aparecer
    }
  },
  {
    id: 'desvanecer',
    dur: 0.6,
    salida: true,
    get nombre() {
      return textos('editor').animacionesClip.desvanecer
    }
  }
]
const GRUPOS_ANIMACION = new Set<string>(ANIMACIONES_CLIP.map((a) => a.id))
const GRUPOS_SALIDA = new Set<string>(ANIMACIONES_CLIP.filter((a) => a.salida).map((a) => a.id))
/** Lo que se aparta el cuadro en cada paso de Temblor (en partes del cuadro): siempre el mismo, sin azar. */
const PASOS_TEMBLOR: [number, number][] = [
  [0, 0],
  [0.02, -0.012],
  [-0.016, 0.01],
  [0.012, 0.014],
  [-0.008, -0.01],
  [0.004, 0.006],
  [0, 0]
]
const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * Las que no se ven juntas con `grupo`. Acercar, Alejar, Golpe y Aparecer mueven el tamaño, y el tamaño sigue los
 * keyframes de todas en orden: Golpe, Aparecer y Acercar parten y acaban donde la otra sigue, así que se suman; Alejar
 * empieza agrandado, y con otra de ellas pierde su recorrido (salta al tamaño normal y ya no se aleja).
 */
export function animacionesQueChocan(grupo: GrupoAnimacion): GrupoAnimacion[] {
  const conAlejar: GrupoAnimacion[] = ['acercar', 'golpe', 'aparecer']
  if (grupo === 'alejar') return conAlejar
  return conAlejar.includes(grupo) ? ['alejar'] : []
}

/**
 * Los keyframes de la animación `grupo` en un clip de `largo` segundos, con su duración (la de `ANIMACIONES_CLIP` si no
 * se da, nunca más que el clip). Ya van redondeados como los guarda `limpiarAjuste`.
 */
export function keyframesDeAnimacion(grupo: GrupoAnimacion, largo: number, dur?: number): KeyframeTransform[] {
  const def = ANIMACIONES_CLIP.find((a) => a.id === grupo)?.dur ?? 0.5
  const d = r2(Math.max(0.01, Math.min(dur ?? def, largo)))
  const k = (t: number, campos: Omit<KeyframeTransform, 't' | 'grupo'>): KeyframeTransform => ({
    t: r2(t),
    ...campos,
    grupo
  })
  switch (grupo) {
    case 'acercar':
    case 'alejar': {
      const [a, b] = grupo === 'acercar' ? [1, 1.15] : [1.15, 1]
      return [k(0, { escala: a }), k(d, { escala: b, curva: 'pausada' })]
    }
    case 'golpe':
      return [k(0, { escala: 1 }), k(d * 0.3, { escala: 1.12, curva: 'suave' }), k(d, { escala: 1, curva: 'pausada' })]
    case 'temblor':
      return PASOS_TEMBLOR.map(([x, y], i) =>
        k((d * i) / (PASOS_TEMBLOR.length - 1), { x, y, ...(i ? { curva: 'suave' as const } : {}) })
      )
    case 'aparecer':
      return [k(0, { escala: 0.92, opacidad: 0 }), k(d, { escala: 1, opacidad: 1, curva: 'suave' })]
    case 'desvanecer':
      return [k(largo - d, { opacidad: 1 }), k(largo, { opacidad: 0, curva: 'pausada' })]
  }
}

/** Quita los keyframes de la animación `grupo`; los demás quedan igual. */
export function quitarAnimacion(kfs: KeyframeTransform[], grupo: GrupoAnimacion): KeyframeTransform[] {
  return kfs.filter((k) => k.grupo !== grupo)
}

/** Pone la animación `grupo` en un clip de `largo` segundos: cambia los keyframes que ya tenía de ese grupo. */
export function aplicarAnimacion(
  kfs: KeyframeTransform[],
  grupo: GrupoAnimacion,
  largo: number,
  dur?: number
): KeyframeTransform[] {
  return [...quitarAnimacion(kfs, grupo), ...keyframesDeAnimacion(grupo, largo, dur)].sort((a, b) => a.t - b.t)
}

/**
 * Estira o encoge los keyframes de `grupo` a `dur` segundos: desde su primer keyframe, o desde el último si es de salida
 * (con `largo`, desde el final del clip, que es donde suena). No pasa del inicio del clip ni, si se da `largo`, de su
 * final. Los de una animación tal como se eligió toman los tiempos exactos de esa duración: estirarla muchas veces no
 * suma redondeos.
 */
export function retemporizarAnimacion(
  kfs: KeyframeTransform[],
  grupo: GrupoAnimacion,
  dur: number,
  largo = Number.POSITIVE_INFINITY
): KeyframeTransform[] {
  const ts = kfs.filter((k) => k.grupo === grupo).map((k) => k.t)
  if (!ts.length) return kfs
  const t0 = Math.min(...ts)
  const t1 = Math.max(...ts)
  if (t1 - t0 <= 0) return kfs
  const salida = GRUPOS_SALIDA.has(grupo)
  const fin = Number.isFinite(largo) ? largo : t1
  const d = Math.max(0.01, Math.min(dur, salida ? fin : largo - t0))
  const f = d / (t1 - t0)
  const molde = keyframesDeAnimacion(grupo, salida ? fin : t0 + d, d)
  const suyos = kfs.filter((k) => k.grupo === grupo)
  const intacta =
    suyos.length === molde.length &&
    (salida || t0 === 0) &&
    molde.every((m, i) => JSON.stringify({ ...suyos[i], ...m, t: 0 }) === JSON.stringify({ ...suyos[i], t: 0 }))
  const tiempo = (k: KeyframeTransform) =>
    intacta ? molde[suyos.indexOf(k)].t : r2(salida ? fin - (t1 - k.t) * f : t0 + (k.t - t0) * f)
  return kfs.map((k) => (k.grupo !== grupo ? k : { ...k, t: tiempo(k) })).sort((a, b) => a.t - b.t)
}

/** El largo del bloque de `clip` donde suena la animación `grupo`: el primero o, si es de salida, el último. `eff`: los
 *  de `calcularPosiciones`; `undefined` si el clip no se ve en la línea. */
export function largoDeAnimacion(eff: BloquePosicion[], clip: string, grupo: GrupoAnimacion): number | undefined {
  const suyos = eff.filter((e) => e.c.nombre === clip)
  return suyos.at(GRUPOS_SALIDA.has(grupo) ? -1 : 0)?.d
}

/** Lo que dura la animación `grupo` en un bloque de `largo` segundos: lo guardado o, si no cabe, el bloque entero.
 *  `undefined` si el clip no la tiene. */
export function duracionAnimacion(
  kfs: KeyframeTransform[] | undefined,
  grupo: GrupoAnimacion,
  largo: number
): number | undefined {
  const ts = (kfs ?? []).filter((k) => k.grupo === grupo).map((k) => k.t)
  return ts.length ? r2(Math.min(Math.max(...ts) - Math.min(...ts), largo)) : undefined
}

/**
 * Los keyframes que suenan en un bloque de su clip: las animaciones de inicio, solo en el primero; las de salida, solo en
 * el último; los sueltos, en todos. Es `keyframes_de_bloque` de `unir.py`.
 */
export function keyframesDeBloque(kfs: KeyframeTransform[], primero: boolean, ultimo: boolean): KeyframeTransform[] {
  return kfs.filter((k) => !k.grupo || (GRUPOS_SALIDA.has(k.grupo) ? ultimo : primero))
}

/**
 * Los keyframes tal como suenan en un bloque de `largo` segundos: cada animación de salida corrida para que su último
 * keyframe caiga en el final del bloque, así sigue ahí si el clip se recorta, y la que dura más que el bloque, encogida
 * a él (en milésimas, como `anclar_keyframes` de `unir.py`). Los sueltos quedan donde están. Si nada se mueve, la misma
 * lista.
 */
export function anclarKeyframes(kfs: KeyframeTransform[], largo: number): KeyframeTransform[] {
  const tramos = new Map<GrupoAnimacion, [number, number]>()
  for (const { grupo, t } of kfs) {
    if (!grupo) continue
    const [a, b] = tramos.get(grupo) ?? [t, t]
    tramos.set(grupo, [Math.min(a, t), Math.max(b, t)])
  }
  for (const [g, [, b]] of tramos) if (!GRUPOS_SALIDA.has(g) && b <= largo) tramos.delete(g)
  if (!tramos.size) return kfs
  return kfs
    .map((k) => {
      const tramo = k.grupo && tramos.get(k.grupo)
      if (!tramo) return k
      const [a, b] = tramo
      const t = GRUPOS_SALIDA.has(k.grupo as string)
        ? largo - (b - k.t) * Math.min(1, largo / Math.max(b - a, 0.001))
        : (k.t * largo) / b
      return { ...k, t: Math.round(t * 1000) / 1000 }
    })
    .sort((a, b) => a.t - b.t)
}

/**
 * Transformación, color e intensidad en el segundo `t` de un bloque. Cada tramo entre dos keyframes va con la curva del
 * keyframe en que acaba (lineal si no tiene). Un keyframe suelto sin un campo vale lo de por defecto en él, como
 * siempre; uno de una animación solo cuenta en los campos que lleva, para que las animaciones se sumen sin pisarse.
 * Con `largo`, el del bloque, las animaciones caben en él y las de salida acaban en su final (`anclarKeyframes`).
 */
export function interpolarTransform(
  keyframes: KeyframeTransform[] | undefined,
  t: number,
  colorBase?: AjusteColor,
  largo?: number
): Required<Omit<KeyframeTransform, 't' | 'curva' | 'grupo'>> {
  const base = {
    escala: 1,
    x: 0,
    y: 0,
    rotacion: 0,
    opacidad: 1,
    brillo: colorBase?.brillo ?? 0,
    contraste: colorBase?.contraste ?? 1,
    saturacion: colorBase?.saturacion ?? 1,
    intensidad: colorBase?.intensidad ?? (colorBase?.filtro && colorBase.filtro !== 'ninguno' ? 0.7 : 0)
  }
  if (!keyframes?.length) return base
  const sorted = [...(largo === undefined ? keyframes : anclarKeyframes(keyframes, largo))].sort((a, b) => a.t - b.t)
  const campo = (f: keyof typeof base): number => {
    const ks = sorted.filter((k) => !k.grupo || k[f] !== undefined)
    const val = (k: KeyframeTransform) => k[f] ?? base[f]
    if (!ks.length) return base[f]
    if (t < ks[0].t) return val(ks[0])
    // El último keyframe que ya pasó: con dos en el mismo segundo, cuenta el de después, como en `_kf_expr`.
    let idx = 0
    while (idx < ks.length - 1 && ks[idx + 1].t <= t) idx++
    if (idx === ks.length - 1) return val(ks[idx])
    const a = ks[idx]
    const b = ks[idx + 1]
    const p = clamp((t - a.t) / Math.max(0.0001, b.t - a.t), 0, 1)
    return val(a) + (val(b) - val(a)) * (b.curva ? curvaAnim(b.curva, p) : p)
  }
  return {
    escala: campo('escala'),
    x: campo('x'),
    y: campo('y'),
    rotacion: campo('rotacion'),
    opacidad: campo('opacidad'),
    brillo: campo('brillo'),
    contraste: campo('contraste'),
    saturacion: campo('saturacion'),
    intensidad: campo('intensidad')
  }
}

/* ---------- Imágenes encima del video (Spec 15.J1) ---------- */

/**
 * Una imagen encima del video, detrás de los textos y los subtítulos. Tapa también las transiciones: se ve en segundos
 * de salida. `unir.py` la dibuja con la cuenta de `cajaDeImagen`.
 */
export type ImagenEncima = {
  id: string
  /** Su archivo, relativo a la carpeta del proyecto (`rutaDeFuente`). */
  src: string
  desde: number
  hasta: number
  /** Su centro, en partes del cuadro. */
  x: number
  y: number
  /** En partes del ancho del cuadro. */
  ancho: number
  /** En partes del alto del cuadro, solo si se estiró; sin él, la proporción del archivo. */
  alto?: number
  /** En grados, a la derecha. */
  rotacion?: number
  opacidad?: number
  fadeIn?: number
  fadeOut?: number
  /** Los de los clips, en segundos desde `desde` y encima de lo de arriba: `x` e `y` se suman (en partes del cuadro), la
   *  escala y la opacidad multiplican y la rotación se suma. Sin los campos de color. */
  keyframes?: KeyframeTransform[]
  /** Su fila: la 0 es la de arriba. Una fila de más abajo va delante; en la misma, la que viene después en la lista. */
  fila?: number
  nombre?: string
}

/** Lo que vale cada campo de una imagen encima, de menos a más: los comparten el Editor, el agente y `unir.py`. */
export const RANGOS_IMAGEN = {
  x: [-1, 2],
  y: [-1, 2],
  ancho: [0.01, 4],
  alto: [0.01, 4],
  rotacion: [-180, 180],
  opacidad: [0, 1],
  fadeIn: [0, 10],
  fadeOut: [0, 10],
  fila: [0, 23]
} as const satisfies Partial<Record<keyof ImagenEncima, readonly [number, number]>>
/** Lo que vale cada campo de un keyframe de posición (los topes de `limpiarAjuste`). */
export const RANGOS_KEYFRAME = {
  x: [-1, 1],
  y: [-1, 1],
  escala: [0.2, 3],
  rotacion: [-180, 180],
  opacidad: [0, 1]
} as const satisfies Partial<Record<keyof KeyframeTransform, readonly [number, number]>>
/** Lo menos que se ve una imagen encima, en segundos, y cuántas caben. */
export const MIN_IMAGEN = 0.1
export const TOPE_IMAGENES = 40
/** El ancho de una imagen encima que no lo dice: medio cuadro. */
export const ANCHO_IMAGEN = 0.5
/** Con cuántos decimales se guarda cada campo: la posición y el tamaño, sin saltos de un píxel ni en 4K. */
const DECIMALES_IMAGEN = { x: 4, y: 4, ancho: 4, alto: 4, rotacion: 1, opacidad: 2, fadeIn: 2, fadeOut: 2, fila: 0 }

/** Los keyframes que puede llevar una imagen encima: los de un clip, sin sus campos de color. */
export function normalizarKeyframesImagen(crudo: unknown): KeyframeTransform[] {
  return (limpiarAjuste({ keyframes: crudo })?.keyframes ?? []).map(
    ({ brillo: _b, contraste: _c, saturacion: _s, intensidad: _i, ...k }) => k
  )
}

/**
 * Las imágenes encima de un documento (o de una lista): con archivo dentro del proyecto, cada campo en su rango
 * (`RANGOS_IMAGEN`) y sin repetir id. Lo que vale lo de por defecto no se guarda.
 */
export function normalizarImagenes(crudo: unknown): ImagenEncima[] {
  const doc = crudo as { imagenes?: unknown } | undefined | null
  const lista = Array.isArray(crudo) ? crudo : Array.isArray(doc?.imagenes) ? doc.imagenes : []
  const out: ImagenEncima[] = []
  for (const v of lista) {
    if (!v || typeof v !== 'object' || out.length >= TOPE_IMAGENES) continue
    const o = v as Record<string, unknown>
    const src = rutaDeFuente(o.src)
    if (!src || !EXT_IMAGEN.includes(extension(src))) continue
    if (typeof o.id !== 'string' || !ID_FUENTE.test(o.id) || out.some((x) => x.id === o.id)) continue
    const campo = (k: keyof typeof RANGOS_IMAGEN): number | undefined => {
      const n = num(o[k])
      const m = 10 ** DECIMALES_IMAGEN[k]
      const [min, max] = RANGOS_IMAGEN[k]
      return Number.isFinite(n) ? clamp(Math.round(n * m) / m, min, max) : undefined
    }
    /** El campo si lo lleva y no vale `defecto`. */
    const opcional = (k: 'alto' | 'rotacion' | 'opacidad' | 'fadeIn' | 'fadeOut' | 'fila', defecto?: number) => {
      const n = campo(k)
      return n === undefined || n === defecto ? {} : { [k]: n }
    }
    const desde = r2(Math.max(0, num(o.desde) || 0))
    const hasta = Number.isFinite(num(o.hasta)) ? num(o.hasta) : desde + SEGUNDOS_VIDEO.porDefecto
    const keyframes = normalizarKeyframesImagen(o.keyframes)
    const nombre = typeof o.nombre === 'string' ? o.nombre.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
    out.push({
      id: o.id,
      src,
      desde,
      hasta: r2(Math.max(desde + MIN_IMAGEN, hasta)),
      x: campo('x') ?? 0.5,
      y: campo('y') ?? 0.5,
      ancho: campo('ancho') ?? ANCHO_IMAGEN,
      ...opcional('alto'),
      ...opcional('rotacion', 0),
      ...opcional('opacidad', 1),
      ...opcional('fadeIn', 0),
      ...opcional('fadeOut', 0),
      ...(keyframes.length ? { keyframes } : {}),
      ...opcional('fila', 0),
      ...(nombre ? { nombre } : {})
    })
  }
  return out
}

/** Las imágenes o los efectos encima en el orden en que se dibujan, de atrás hacia delante: por fila (la de más abajo, delante) y, en
 *  la misma, como están en la lista. */
export const enOrdenDeDibujo = <T extends { fila?: number }>(encima: T[]): T[] =>
  [...encima].sort((a, b) => (a.fila ?? 0) - (b.fila ?? 0))

/** Dónde se dibuja una imagen encima en un momento, en píxeles del cuadro. */
export type CajaDeImagen = {
  /** Su centro. */
  x: number
  y: number
  ancho: number
  alto: number
  /** En grados, a la derecha, desde su centro. */
  rotacion: number
  opacidad: number
}

/**
 * Dónde y cómo se ve una imagen encima en el segundo `t` de la salida, o `undefined` si no se ve (antes de `desde`, o
 * desde `hasta`). `marco` es el cuadro y `archivo`, la imagen como se ve (una foto girada por su EXIF, ya girada). Los
 * fundidos son lineales y multiplican a la opacidad. Es la cuenta de `unir.py`: la vista previa dibuja con ella.
 */
export function cajaDeImagen(
  im: ImagenEncima,
  t: number,
  marco: { ancho: number; alto: number },
  archivo: { ancho: number; alto: number }
): CajaDeImagen | undefined {
  // Un cuadro cae en su borde aunque su tiempo (n / fps) no sea exacto.
  const dur = im.hasta - im.desde
  const s = t - im.desde
  if (s < -1e-6 || s >= dur - 1e-6) return undefined
  const k = interpolarTransform(im.keyframes, s, undefined, dur)
  const fundido = (fade: number | undefined, pasado: number) => (fade ? clamp(pasado / Math.min(fade, dur), 0, 1) : 1)
  const ancho = im.ancho * marco.ancho
  const alto = im.alto === undefined ? (ancho * archivo.alto) / archivo.ancho : im.alto * marco.alto
  return {
    x: (im.x + k.x) * marco.ancho,
    y: (im.y + k.y) * marco.alto,
    ancho: ancho * k.escala,
    alto: alto * k.escala,
    rotacion: (im.rotacion ?? 0) + k.rotacion,
    opacidad: (im.opacidad ?? 1) * k.opacidad * fundido(im.fadeIn, s) * fundido(im.fadeOut, dur - s)
  }
}

/**
 * Lo que dura el proyecto: su pista principal (`total`, el de `calcularPosiciones`) o, sin ella, hasta el final de lo
 * último que suena o se ve, como `fin_de_lo_demas` de `unir.py`. Un audio sin `fin` no cuenta: su largo lo sabe el export.
 */
export function largoDelProyecto(
  total: number,
  doc: Pick<RecortesDoc, 'audios' | 'textos' | 'imagenes' | 'subtitulos'>
): number {
  if (total > 0) return total
  return Math.max(
    0,
    ...(doc.audios ?? []).filter((a) => a.fin > a.inicio).map((a) => a.en + durPista(a)),
    ...[...(doc.textos ?? []), ...(doc.imagenes ?? [])].map((x) => x.hasta),
    ...(doc.subtitulos ?? []).map((s) => s.fin)
  )
}

/* ---------- La pista de subtítulos: una fuente, anclada al clip (Spec 15.E) ---------- */

/** Lo que se dice en un clip, en segundos de su fuente: un segmento de lo que oyó Whisper o una línea del guion. */
export type SegmentoVoz = { start: number; end: number; text: string }

/** Lo menos que dura una línea de subtítulos en pantalla, en segundos: menos, parpadea. `MIN_LINEA_SUB` de `unir.py`
 *  dice lo mismo (lo fija un test de `server/unir-montaje.test.ts`). */
export const MIN_LINEA_SUB = 0.1

/** El tramo de salida de la palabra `w` (en segundos de la fuente de `clip`) y si se oye entera, o nada si su mitad cae
 *  en lo recortado, en un congelado o en reversa. La que cruza un corte se oye entera entre los dos pedazos y se ve en
 *  el de su mitad (#321). Es `_en_salida` de `unir.py`. */
function palabraEnSalida(
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  clip: string,
  w: PalabraSub
): [number, number, boolean] | undefined {
  const medio = (w.s + w.e) / 2
  let tramo: [number, number] | undefined
  let oido = 0
  for (let i = 0; i < pos.eff.length; i++) {
    const e = pos.eff[i]
    if (e.c.nombre !== clip || e.congelarEn !== undefined || e.reversa) continue
    let off = 0
    for (const [a, b] of e.segs) {
      oido += Math.max(0, Math.min(w.e, b) - Math.max(w.s, a))
      if (!tramo && medio >= a && medio < b) {
        const s = r2(pos.S[i] + (off + Math.max(w.s, a) - a) / e.vel)
        tramo = [s, r2(Math.max(s + 0.01, pos.S[i] + (off + Math.min(w.e, b) - a) / e.vel))]
      }
      off += b - a
    }
  }
  return tramo && [...tramo, oido >= w.e - w.s - 0.002 - 1e-9]
}

/** La línea anclada donde caen sus palabras, sin las que quedan fuera; nada si no le queda ninguna entera. */
function lineaEnSalida(s: SubtituloItem, pos: Pick<ResultadoPosiciones, 'eff' | 'S'>): SubtituloItem | undefined {
  if (!s.ancla) return undefined
  const quedan: PalabraSub[] = []
  const vistas: PalabraSub[] = []
  let enteras = 0
  for (const w of s.ancla.palabras) {
    const en = palabraEnSalida(pos, s.ancla.clip, w)
    if (!en) continue
    quedan.push(w)
    vistas.push({ t: w.t, s: en[0], e: en[1] })
    if (en[2]) enteras++
  }
  if (!enteras) return undefined
  return {
    ...s,
    inicio: vistas[0].s,
    fin: vistas[vistas.length - 1].e,
    texto: vistas.map((w) => w.t).join(' '),
    palabras: vistas,
    ancla: { clip: s.ancla.clip, palabras: quedan }
  }
}

/** ¿Dura lo bastante para verse? */
const seVe = (l: SubtituloItem) => l.fin - l.inicio >= MIN_LINEA_SUB - 1e-9

/** La línea corta `l` con el mínimo, si le cabe en su clip entre la de antes y la siguiente: crece hacia delante y, si
 *  no hay sitio, hacia atrás. Es `_alargar` de `unir.py`. */
function alargar(
  l: SubtituloItem,
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  previa?: SubtituloItem,
  sig?: SubtituloItem
): SubtituloItem | undefined {
  let desde = Number.POSITIVE_INFINITY
  let hasta = 0
  pos.eff.forEach((e, i) => {
    if (e.c.nombre !== l.ancla?.clip || e.congelarEn !== undefined || e.reversa) return
    desde = Math.min(desde, r2(pos.S[i]))
    hasta = Math.max(hasta, r2(pos.S[i] + e.segs.reduce((t, [a, b]) => t + b - a, 0) / e.vel))
  })
  if (sig) hasta = Math.min(hasta, sig.inicio)
  if (previa) desde = Math.max(desde, previa.fin)
  let { inicio } = l
  let fin = Math.min(hasta, r2(inicio + MIN_LINEA_SUB))
  if (fin - inicio < MIN_LINEA_SUB - 1e-9) {
    fin = hasta
    inicio = Math.floor((hasta - MIN_LINEA_SUB) * 100 + 1e-6) / 100
    if (inicio < desde - 1e-9) return undefined
  }
  return { ...l, inicio, fin, palabras: repartidas(l.ancla?.palabras ?? [], inicio, fin) }
}

/** Dos líneas seguidas del mismo clip en una, con el id y lo demás de `de`. */
const juntarLineas = (a: SubtituloItem, b: SubtituloItem, de: SubtituloItem): SubtituloItem => ({
  ...de,
  inicio: a.inicio,
  fin: b.fin,
  texto: `${a.texto} ${b.texto}`,
  palabras: [...(a.palabras ?? []), ...(b.palabras ?? [])],
  ancla: { clip: de.ancla?.clip ?? '', palabras: [...(a.ancla?.palabras ?? []), ...(b.ancla?.palabras ?? [])] }
})

/**
 * Las líneas en el montaje de ahora: cada una anclada va donde caen sus palabras (recortar, quitar, mover o acelerar su
 * clip la mueve con ellas), y pierde las que quedan fuera. Si no le queda ninguna palabra entera, se va: un trozo no se
 * estira. Ninguna línea pasa del inicio de la siguiente. La que así dura menos que `MIN_LINEA_SUB` va con la vecina de
 * su clip que tiene al lado (a menos de ese mínimo), y si está suelta se alarga hasta él (`alargar`) (#321). Solo se va
 * la que no tiene vecina ni sitio: la apretada entre líneas de otros clips o sin ancla. Las que no tienen ancla, donde
 * dicen. Sin ninguna anclada, la misma lista. Es `proyectar_subtitulos` de `unir.py`, la misma regla en el export.
 */
export function proyectarSubtitulos(
  subs: SubtituloItem[],
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>
): SubtituloItem[] {
  if (!subs.some((s) => s.ancla)) return subs
  const out = subs.flatMap((s) => (s.ancla ? (lineaEnSalida(s, pos) ?? []) : s))
  out.sort((a, b) => a.inicio - b.inicio)
  // De atrás adelante: cada línea acaba, como mucho, donde empieza la siguiente que se queda (`out[i + 1]`).
  const lineas: SubtituloItem[] = []
  for (let i = out.length - 1; i >= 0; i--) {
    let l = out[i]
    const sig = lineas[0]
    if (sig && !l.ref && l.fin > sig.inicio) {
      const fin = sig.inicio
      const palabras = l.palabras?.filter((w) => w.s < fin).map((w) => (w.e > fin ? { ...w, e: fin } : w))
      l = { ...l, fin, ...(palabras ? { palabras } : {}) }
    }
    if (l.ancla && !seVe(l)) {
      const [corta, otra, clip] = [out[i], out[i + 1], l.ancla.clip]
      // La de antes de su clip: en una transición puede haber en medio una del otro.
      let j = i - 1
      while (j >= 0 && out[j].ancla?.clip !== clip) j--
      const alPrevio = j >= 0 ? corta.inicio - out[j].fin : Number.POSITIVE_INFINITY
      const aLaOtra = otra?.ancla?.clip === clip ? otra.inicio - corta.fin : Number.POSITIVE_INFINITY
      const larga = Math.min(alPrevio, aLaOtra) < MIN_LINEA_SUB ? undefined : alargar(l, pos, out[i - 1], sig)
      if (!larga) {
        if (alPrevio < MIN_LINEA_SUB && alPrevio <= aLaOtra) {
          out[j] = juntarLineas(out[j], corta, out[j])
          out.splice(i, 1)
        } else if (aLaOtra < MIN_LINEA_SUB) {
          // La junta se mira de nuevo, en el lugar de las dos.
          out.splice(i, 2, juntarLineas(corta, otra, otra))
          lineas.shift()
          i++
        } else out.splice(i, 1)
        continue
      }
      l = larga
    }
    lineas.unshift(l)
  }
  return lineas
}

/**
 * La pista de un video sin subtítulos guardados: lo que se dice en cada clip (`transcripciones`, por clip de la fuente,
 * en sus segundos) en líneas de tres palabras como mucho (`segmentarSubtitulos`), ancladas y en su segundo de salida.
 * Una copia dice lo de su clip; uno congelado o en reversa no lleva. Es lo que quema el export
 * (`subtitulos_de_clips` de `unir.py`).
 */
export function subtitulosDeClips(
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  transcripciones: Record<string, SegmentoVoz[] | undefined>
): SubtituloItem[] {
  const lineas: SubtituloItem[] = []
  const vistos = new Set<string>()
  for (const e of pos.eff) {
    const clip = e.c.nombre
    if (vistos.has(clip) || e.congelarEn !== undefined || e.reversa) continue
    vistos.add(clip)
    segmentarSubtitulos(transcripciones[e.c.fuente ?? clip] ?? [], 3).forEach((s, k) => {
      const palabras = s.palabras ?? []
      lineas.push({
        id: `auto-${clip}-${k + 1}`,
        inicio: s.inicio,
        fin: s.fin,
        texto: s.texto,
        palabras,
        ancla: { clip, palabras }
      })
    })
  }
  return proyectarSubtitulos(lineas, pos)
}

/** Las líneas de una escena con voz generada, como sus subtítulos: el guion, donde suena cada línea en el clip
 *  (`tiemposDeVoz`, con lo que dura cada WAV del MP4), como los segmentos que da `voz_tts.py` al export. */
export function segmentosDeVoz(lineas: LineaVoz[], enMp4: LineaEnMp4[], duracion: number): SegmentoVoz[] {
  return tiemposDeVoz(
    lineas.map((_, i) => enMp4[i]?.dur ?? 0),
    duracion
  ).flatMap(([start, end], i) => {
    const text = lineas[i].texto.trim()
    return end > start && text ? [{ start, end, text }] : []
  })
}

/** Las palabras de una línea en la salida: las suyas si dicen su texto, o el texto repartido en su tramo. */
function palabrasDe(s: SubtituloItem): PalabraSub[] {
  const texto = s.texto.split(/\s+/).filter(Boolean).join(' ')
  return s.palabras?.length && s.palabras.map((w) => w.t).join(' ') === texto
    ? s.palabras
    : repartirPalabras(s.texto, s.inicio, s.fin)
}

/**
 * Ancla una línea (en segundos de salida) al clip que tiene debajo en `pos`: el que se ve en su mitad (en una
 * transición, el que entra). Cada palabra va al segundo de la fuente que suena en su mitad, con su largo a la velocidad
 * del clip. Sobre nada, un congelado o un clip en reversa, queda sin ancla, donde está.
 */
export function anclarSubtitulo(s: SubtituloItem, pos: Pick<ResultadoPosiciones, 'eff' | 'S'>): SubtituloItem {
  if (s.ref) return s
  const { ancla: _vieja, ...sin } = s
  const enBloque = (t: number, clip?: string) => {
    let j = -1
    pos.eff.forEach((e, k) => {
      if ((clip === undefined || e.c.nombre === clip) && e.congelarEn === undefined && !e.reversa)
        if (pos.S[k] <= t && t < pos.S[k] + e.d) j = k
    })
    return j
  }
  const i = enBloque((s.inicio + s.fin) / 2)
  if (i < 0) return sin
  const clip = pos.eff[i].c.nombre
  const palabras = palabrasDe(s).map((w): PalabraSub => {
    const medio = (w.s + w.e) / 2
    const j = enBloque(medio, clip)
    const e = pos.eff[j >= 0 ? j : i]
    const fuente = fuenteEn(e.segs, (medio - pos.S[j >= 0 ? j : i]) * e.vel)
    return { t: w.t, s: r3(Math.max(0, fuente - (medio - w.s) * e.vel)), e: r3(fuente + (w.e - medio) * e.vel) }
  })
  return { ...sin, ancla: { clip, palabras } }
}

/** El montaje que decide dónde cae cada línea: los bloques, sus tramos, su segundo de salida y su velocidad. */
const firmaDeMontaje = (pos: ResultadoPosiciones) =>
  JSON.stringify(pos.eff.map((e, i) => [e.c.nombre, e.segs, pos.S[i], e.vel, e.reversa, e.congelarEn ?? null]))

/** ¿Dice la línea lo que da su ancla en este montaje? Si no, la persona la cambió y su ancla ya no vale. */
function anclaVigente(s: SubtituloItem, pos: ResultadoPosiciones): boolean {
  if (!s.ancla) return false
  const [p] = proyectarSubtitulos([s], pos)
  const cerca = (a: number, b: number) => Math.abs(a - b) < 0.011
  const ps = p?.palabras ?? []
  const ss = s.palabras ?? []
  return (
    !!p &&
    p.texto === s.texto &&
    cerca(p.inicio, s.inicio) &&
    cerca(p.fin, s.fin) &&
    ps.length === ss.length &&
    ps.every((w, k) => cerca(w.s, ss[k].s) && cerca(w.e, ss[k].e))
  )
}

/** Un clip que se parte en el segundo `t` de su fuente: con `copia`, lo que sigue es ese otro clip (una inserción); sin
 *  ella, es un corte y sigue siendo él. */
export type Particion = { clip: string; t: number; copia?: string }

/** Las palabras repartidas por igual entre `s` y `e`. */
const repartidas = (ws: PalabraSub[], s: number, e: number) =>
  ws.map((w, k) => ({ ...w, s: r3(s + ((e - s) * k) / ws.length), e: r3(s + ((e - s) * (k + 1)) / ws.length) }))

/**
 * Las líneas ancladas tras partir su clip (`posAntes` → `pos`): cada palabra se queda en la mitad donde suena su mitad,
 * y la que cruza el corte acaba o empieza en él. En una inserción, la línea con palabras a los dos lados se hace dos.
 * Si lo que toca a un lado no se vería (menos de `MIN_LINEA_SUB`, o un pedazo que el montaje descarta), va con las del
 * otro. Las líneas de otros clips, las que no se veían y las que no tienen ancla, tal cual.
 */
export function partirSubtitulos(
  subs: SubtituloItem[],
  { clip, t, copia }: Particion,
  posAntes: ResultadoPosiciones,
  pos: ResultadoPosiciones
): SubtituloItem[] {
  const ids = new Set(subs.map((s) => s.id))
  const vel = posAntes.eff.find((e) => e.c.nombre === clip)?.vel ?? 1
  // Lo menos que dura una línea, en segundos de la fuente (con un pelo más: la salida se redondea a centésimas).
  const min = (MIN_LINEA_SUB + 0.01) * vel
  return subs.flatMap((s) => {
    const vista = s.ancla?.clip === clip ? lineaEnSalida(s, posAntes) : undefined
    if (!vista?.ancla) return [s]
    const ws = vista.ancla.palabras
    const con = (nombre: string, palabras: PalabraSub[]): SubtituloItem => ({ ...s, ancla: { clip: nombre, palabras } })
    /** ¿Se ven todas sus palabras en el montaje nuevo, sin alargarla? */
    const cabe = (l: SubtituloItem) => {
      const en = lineaEnSalida(l, pos)
      return !!en && seVe(en) && en.ancla?.palabras.length === l.ancla?.palabras.length
    }
    // La de una sola palabra que cruza el corte sí se reparte: si luego se quita el otro lado, sigue en el suyo.
    const cruza = ws.every((w) => w.s < t - 0.001 && w.e > t + 0.001)
    if (!copia && !cruza && cabe(con(clip, ws))) return [s]
    const der = copia ?? clip
    const antes = ws.filter((w) => (w.s + w.e) / 2 < t).map((w) => ({ ...w, e: Math.min(w.e, t) }))
    const despues = ws.filter((w) => (w.s + w.e) / 2 >= t).map((w) => ({ ...w, s: Math.max(w.s, t) }))
    const partes = copia
      ? [con(clip, antes), con(der, despues)].filter((l) => l.ancla?.palabras.length)
      : [con(clip, [...antes, ...despues])]
    // La que el corte no toca y se sigue viendo solo cambia de clip.
    const intacta =
      (ws[0].s >= t || ws[ws.length - 1].e <= t) &&
      ws.every((w) => palabraEnSalida(pos, partes[0].ancla?.clip ?? clip, w))
    if (intacta || partes.every(cabe)) {
      if (partes.length < 2) return partes
      let k = 2
      while (ids.has(`${s.id}~${k}`)) k++
      ids.add(`${s.id}~${k}`)
      return [partes[0], { ...partes[1], id: `${s.id}~${k}` }]
    }
    // Un lado no da para verse: sus palabras comparten el tramo de la vecina del otro, o el mínimo junto al corte.
    const juntas: SubtituloItem[] = []
    const [primera, ...siguen] = despues
    const ultima = antes.at(-1)
    if (primera) juntas.push(con(der, [...repartidas([...antes, primera], t, primera.e), ...siguen]))
    if (ultima) juntas.push(con(clip, [...antes.slice(0, -1), ...repartidas([ultima, ...despues], ultima.s, t)]))
    juntas.push(con(clip, repartidas(ws, t - min, t)), con(der, repartidas(ws, t, t + min)))
    return [juntas.find(cabe) ?? s]
  })
}

/** Los clips que una edición partió: una copia nueva que empieza donde ahora acaba su clip, y los cortes nuevos. */
function particiones(antes: ConSubtitulos, despues: ConSubtitulos): Particion[] {
  const out: Particion[] = []
  for (const [id, aj] of Object.entries(despues.ajustes)) {
    const previo = antes.ajustes[id]
    if (!aj || aj === previo) continue
    if (!previo && aj.fuente) {
      const t = aj.desde ?? 0
      const partido = Object.entries(despues.ajustes).find(
        ([n, o]) => n !== id && (o?.fuente ?? n) === aj.fuente && o?.hasta === t && antes.ajustes[n]?.hasta !== t
      )
      if (partido) out.push({ clip: partido[0], t, copia: id })
      continue
    }
    for (const { t } of aj.cortes ?? []) if (!previo?.cortes?.some((c) => c.t === t)) out.push({ clip: id, t })
  }
  return out
}

type ConSubtitulos = {
  ajustes: Record<string, Partial<AjusteClip> | undefined>
  orden?: string[]
  subtitulos?: SubtituloItem[]
  /** Las declaradas de cada lado: una recién puesta todavía no está en los `clips` del Editor. */
  fuentes?: FuenteDeclarada[]
}

/**
 * Los subtítulos tras una edición del Editor (de `antes` a `despues`). Una línea que la persona cambió se ancla donde
 * quedó. Si cambió el montaje (recortar, quitar, mover, la velocidad…), las líneas van con sus clips; una de antes, sin
 * ancla, se ancla primero donde estaba. Si un clip se partió, cada palabra sigue a su mitad (`partirSubtitulos`). Si
 * nada de eso cambió, la misma lista.
 */
export function subtitulosTrasEdicion(
  antes: ConSubtitulos,
  despues: ConSubtitulos,
  clips: ClipRecorte[]
): SubtituloItem[] | undefined {
  const lineas = despues.subtitulos
  const otroMontaje = despues.ajustes !== antes.ajustes || despues.orden !== antes.orden
  if (!lineas?.length || (lineas === antes.subtitulos && !otroMontaje)) return lineas
  const posDe = ({ ajustes, orden, fuentes }: ConSubtitulos) =>
    calcularPosiciones(fuentes ? fuentesDelDoc(clips, { clips: ajustes, fuentes }) : clips, ajustes, orden)
  const pos = posDe(despues)
  let subs = lineas
  if (lineas !== antes.subtitulos) {
    const previas = new Set(antes.subtitulos ?? [])
    subs = subs.map((s) => (previas.has(s) || s.ref || anclaVigente(s, pos) ? s : anclarSubtitulo(s, pos)))
  }
  if (otroMontaje) {
    const posAntes = posDe(antes)
    if (firmaDeMontaje(posAntes) !== firmaDeMontaje(pos)) {
      subs = subs.map((s) => (s.ancla || s.ref ? s : anclarSubtitulo(s, posAntes)))
      for (const p of particiones(antes, despues)) subs = partirSubtitulos(subs, p, posAntes, pos)
      subs = proyectarSubtitulos(subs, pos)
    }
  }
  return subs.length === lineas.length && subs.every((s, k) => s === lineas[k]) ? lineas : subs
}
