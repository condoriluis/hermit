/** Lo que comparten el servidor (`server/subtitulos.ts`) y la card «Subtítulos» (`web/src/Subtitulos.tsx`). */

import ANCHOS from '../skills/video-base/assets/fonts/anchos.json' with { type: 'json' }

export type EstiloSubtitulos = 'resaltada' | 'clasicos'

export interface OpcionesSubtitulos {
  estilo: EstiloSubtitulos
  tamano: 'chico' | 'mediano' | 'grande'
  posicion: 'arriba' | 'centro' | 'abajo'
}

/** Lo que se puede elegir, con su nombre en la interfaz. El primero de cada uno es el de por omisión. */
export const OPCIONES_SUBTITULOS = {
  estilo: [
    {
      value: 'resaltada',
      label: 'Palabra resaltada',
      detalle: 'Pocas palabras grandes; la que se dice, en el color de Hermit'
    },
    { value: 'clasicos', label: 'Clásicos', detalle: 'Una o dos líneas blancas, como en una película' }
  ],
  tamano: [
    { value: 'mediano', label: 'Mediano' },
    { value: 'chico', label: 'Chico' },
    { value: 'grande', label: 'Grande' }
  ],
  posicion: [
    { value: 'abajo', label: 'Abajo' },
    { value: 'centro', label: 'Al centro' },
    { value: 'arriba', label: 'Arriba' }
  ]
} as const satisfies {
  [K in keyof OpcionesSubtitulos]: readonly { value: OpcionesSubtitulos[K]; label: string; detalle?: string }[]
}

/** Un renglón de subtítulos: las palabras que se ven juntas, cada una con su tiempo en segundos. */
export interface Renglon {
  palabras: { text: string; start: number; end: number }[]
}

/** Cómo van los subtítulos de un video terminado (`GET /api/sessions/<id>/subtitulos?ruta=…`). */
export interface TrabajoSubtitulos {
  /** `nada`: aún no tiene. */
  estado: 'nada' | 'transcribiendo' | 'grabando' | 'listo' | 'error'
  /** Lo que está haciendo, o por qué falló. */
  aviso: string
  /** De 0 a 1, al grabar. */
  avance?: number
  opciones: OpcionesSubtitulos
  /** El video se rehízo después de ponerle subtítulos: los de ahora son del de antes. */
  desactualizado: boolean
  /** El video con subtítulos y el .srt, relativos a la carpeta del video, cuando están. */
  video?: string
  srt?: string
  /** La fecha del video con subtítulos: cambia con cada grabación, y con ella su dirección. */
  t: number
  renglones?: Renglon[]
}

/**
 * La tabla de medidas de los subtítulos y textos del Editor de clips (Spec 22.B1), en px de video y en `em`: la misma
 * en los tres sitios que los dibujan. La previa (`web/src/overlay-previa.ts`) la lee de aquí; el overlay de Remotion
 * (`skills/video-base/overlays/src/estado.mjs`) y el ASS de `unir.py` corren lejos de `shared/` y llevan su copia,
 * que `server/subtitulos-renderers.test.ts` compara con esta. Lo que pinta cada estilo (trazo, sombra, fondo) sale de
 * `estilos` y lo vuelve CSS `cssSub` de `overlays/src/estado.mjs`, el mismo para la previa y para Remotion.
 */
export const MEDIDAS_SUB = {
  /** La letra por omisión: el 7,5 % del ancho en vertical, el 8,5 % del alto en horizontal y cuadrado. */
  letraAncho: 0.075,
  letraAlto: 0.085,
  /**
   * La letra se redondea a pasos de 2,5 px de video, con 10 px como mínimo: así se exportó siempre (el lienzo de
   * Remotion medía 0,4 del video), y un proyecto guardado sale del mismo tamaño.
   */
  paso: 2.5,
  letraMinima: 10,
  /** Los textos encima del video: el 90 % de la letra de los subtítulos, con 15 px como mínimo. */
  textos: 0.9,
  textosMinima: 15,
  /** El centro del subtítulo, en fracción del alto, y el margen de cada lado, en fracción del ancho. */
  posicionY: 0.76,
  margenX: 0.06,
  /** El alto de cada renglón, en `em`; el de los textos encima del video, aparte. */
  interlineado: 1.2,
  interlineadoTextos: 1.15,
  /** Lo que sube un texto con la animación `slide`, en px de video. */
  subirSlide: 45,
  /** La animación de un texto que no dice la suya: la misma en la previa, en Remotion y en el ASS. */
  animacion: 'pop',
  /** El ancho máximo de un texto con tamaño propio, en fracción del ancho (los viejos quedan como estaban). */
  textosAncho: 0.86,
  /** El máximo de renglones de los subtítulos nuevos (1-3); los proyectos sin `renglones` no tienen límite. */
  renglones: 2,
  /** La parte del ancho de la caja que llenan las letras: lo que el navegador redondea al dibujar cada una. */
  holguraRenglon: 0.98,
  /** Desde dónde, en fracción del alto, las apps verticales ponen sus botones y su texto: el Editor avisa. */
  franjaBotones: 0.84,
  /** El color del texto y el del trazo de todos los estilos (`--media-blanco` y `--media-bg` de tokens.css). */
  color: '#ffffff',
  trazoColor: '#000000',
  /**
   * Los 8 estilos (Spec 22.C1, auditoría 22.A «Los 8 estilos»): lo que cada uno dibuja si el proyecto no dice otra
   * cosa. Las medidas van en `em` de la letra; los colores son de `web/src/tokens.css`; la fuente es un id de
   * `FUENTES_TEXTO` y, en Inter, `peso` elige la cara estática (700, 800 o 900) que quema también el ASS. `sombra` es
   * la opacidad de una sombra dura negra desplazada `sombraDist` abajo a la derecha; `fondo` es la placa de cada
   * renglón (`renglon`), una banda difusa (`banda`) o una tarjeta para todos (`bloque`); `activa` dice cómo se marca la
   * palabra que suena: en color, en una píldora, con un halo, o sola en el centro (`sola`, `escala` veces más grande).
   * `animacion` es la de sus subtítulos si el proyecto no elige otra: Una a una entra con un fundido en cada palabra.
   */
  estilos: {
    nitido: {
      fuente: 'inter',
      peso: 800,
      mayusculas: true,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0.08,
      sombra: 0.6,
      sombraDist: 0.04,
      fondo: '',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0,
      fondoRadio: 0,
      activa: 'color',
      escala: 1,
      animacion: 'ninguna'
    },
    placa: {
      fuente: 'inter',
      peso: 800,
      mayusculas: true,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0,
      sombra: 0,
      sombraDist: 0,
      fondo: 'renglon',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0.92,
      fondoRadio: 0.18,
      activa: 'color',
      escala: 1,
      animacion: 'ninguna'
    },
    susurro: {
      fuente: 'inter',
      peso: 700,
      mayusculas: false,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0,
      sombra: 0.6,
      sombraDist: 0.03,
      fondo: 'banda',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0.35,
      fondoRadio: 0.3,
      activa: 'color',
      escala: 1,
      animacion: 'ninguna'
    },
    marcador: {
      fuente: 'inter',
      peso: 900,
      mayusculas: true,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0.08,
      sombra: 0.6,
      sombraDist: 0.04,
      fondo: '',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0,
      fondoRadio: 0,
      activa: 'pildora',
      escala: 1,
      animacion: 'ninguna'
    },
    halo: {
      fuente: 'inter',
      peso: 800,
      mayusculas: true,
      espaciado: 0,
      acento: '#2dd4bf',
      trazo: 0.04,
      sombra: 0,
      sombraDist: 0,
      fondo: '',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0,
      fondoRadio: 0,
      activa: 'halo',
      escala: 1,
      animacion: 'ninguna'
    },
    relieve: {
      fuente: 'lilita',
      peso: 400,
      mayusculas: true,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0.1,
      sombra: 1,
      sombraDist: 0.06,
      fondo: '',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0,
      fondoRadio: 0,
      activa: 'color',
      escala: 1,
      animacion: 'ninguna'
    },
    bloque: {
      fuente: 'figtree',
      peso: 700,
      mayusculas: false,
      espaciado: 0,
      acento: '#2dd4bf',
      trazo: 0,
      sombra: 0,
      sombraDist: 0,
      fondo: 'bloque',
      fondoColor: '#12161b',
      fondoOpacidad: 0.9,
      fondoRadio: 0.3,
      activa: 'color',
      escala: 1,
      animacion: 'ninguna'
    },
    'una-a-una': {
      fuente: 'anton',
      peso: 400,
      mayusculas: true,
      espaciado: 0,
      acento: '#fbbf24',
      trazo: 0.06,
      sombra: 0.6,
      sombraDist: 0.04,
      fondo: '',
      fondoColor: '#0b0e11',
      fondoOpacidad: 0,
      fondoRadio: 0,
      activa: 'sola',
      escala: 1.6,
      animacion: 'fade'
    }
  },
  /** El margen de cada fondo alrededor del texto (`x` a los lados, `y` arriba y abajo) y el borde difuso de la banda,
   *  en `em`. */
  fondos: { renglon: { x: 0.35, y: 0.12 }, banda: { x: 0.35, y: 0.12, difuso: 0.25 }, bloque: { x: 0.4, y: 0.2 } },
  /** La píldora de la palabra que suena: su margen a los lados (reservado en todas las palabras, para que la línea no
   *  se mueva), su radio en `em` y el color de su letra (`--bg`). */
  pildora: { x: 0.15, radio: 0.2, letra: '#0b0e11' },
  /** El halo de la palabra que suena: su radio en `em` y su opacidad. */
  halo: { radio: 0.25, opacidad: 0.7 },
  /**
   * Las 4 plantillas de los textos encima del video (#219), en px de video (no crecen con la letra, como siempre): la
   * cara estática de Inter (`peso`; otra fuente va en la suya), el espaciado de letras en `em`, la sombra difusa negra
   * (`sombraY` abajo, `sombraDifuso` de radio, como un `text-shadow`), el relleno de la caja a los lados y arriba y
   * abajo, su radio, su fondo y su borde. Los colores son de `web/src/tokens.css` (`--scrim`, `--shadow`,
   * `--shadow-fuerte` y `--line-fuerte`). La previa y Remotion las dibujan con `cssTexto` (`overlays/src/estado.mjs`) y
   * el ASS de `unir.py`, con libass, igual.
   */
  plantillasTexto: {
    titulo: {
      peso: 800,
      espaciado: -0.01,
      sombraY: 5,
      sombraDifuso: 20,
      sombraOpacidad: 0.6,
      rellenoX: 0,
      rellenoY: 0,
      radio: 0,
      fondoColor: '#050910',
      fondoOpacidad: 0,
      borde: 0,
      bordeColor: '#323c49'
    },
    etiqueta: {
      peso: 800,
      espaciado: 0,
      sombraY: 5,
      sombraDifuso: 20,
      sombraOpacidad: 0.6,
      rellenoX: 22.5,
      rellenoY: 7.5,
      radio: 10,
      fondoColor: '#050910',
      fondoOpacidad: 0.78,
      borde: 0,
      bordeColor: '#323c49'
    },
    pill: {
      peso: 800,
      espaciado: 0,
      sombraY: 5,
      sombraDifuso: 20,
      sombraOpacidad: 0.6,
      rellenoX: 30,
      rellenoY: 12.5,
      radio: 999,
      fondoColor: '#050910',
      fondoOpacidad: 0,
      borde: 2.5,
      bordeColor: '#323c49'
    },
    minimal: {
      peso: 700,
      espaciado: 0,
      sombraY: 2.5,
      sombraDifuso: 10,
      sombraOpacidad: 0.5,
      rellenoX: 0,
      rellenoY: 0,
      radio: 0,
      fondoColor: '#050910',
      fondoOpacidad: 0,
      borde: 0,
      bordeColor: '#323c49'
    }
  },
  /**
   * Las 6 animaciones de subtítulos y textos (Spec 22.C2, auditoría 22.A «Las 6 animaciones»), con lo que cada una
   * hace si el proyecto no dice otra cosa: `dur` es lo que dura la entrada y la salida, en s, y `curva`, cómo avanza.
   * Pop crece de `desde` a 1 + `rebote` hasta `pico` de su avance y se asienta en 1; Subir entra desde `recorrido` `em`
   * más abajo (`arriba`) o más arriba; Zoom suave, desde `escala`; Palabra a palabra sube cada palabra `recorrido` `em`
   * en `porPalabra` s; Máquina de escribir escribe `letras` por segundo, con `cursor` o sin él.
   */
  animaciones: {
    fade: { dur: 0.2, curva: 'suave' },
    pop: { dur: 0.18, curva: 'suave', rebote: 0.06, desde: 0.8, pico: 0.6 },
    slide: { dur: 0.22, curva: 'suave', direccion: 'arriba', recorrido: 0.5 },
    zoom: { dur: 0.25, curva: 'suave', escala: 1.15 },
    palabras: { dur: 0.2, curva: 'suave', porPalabra: 0.12, recorrido: 0.3 },
    maquina: { dur: 0.2, curva: 'lineal', letras: 25, cursor: false }
  },
  /** Cada curva se dibuja en este número de tramos rectos, los mismos en los tres renderers (el ASS anima en línea
   *  recta dentro de cada uno). */
  tramosAnim: 6,
  /** Las curvas y las direcciones que se pueden elegir. */
  curvas: ['suave', 'lineal', 'pausada'],
  direcciones: ['arriba', 'abajo'],
  /** Lo que se puede editar de cada animación, con su rango (s, `em`, veces o letras por segundo). */
  rangosAnim: {
    dur: [0.1, 0.6],
    rebote: [0, 0.15],
    recorrido: [0, 1.5],
    escala: [1.05, 1.3],
    porPalabra: [0.05, 0.5],
    letras: [15, 40]
  },
  /** Lo que se puede editar de cada estilo, con su rango (`em` las medidas, 0-1 las opacidades). */
  rangos: {
    trazo: [0, 0.15],
    sombra: [0, 1],
    sombraDist: [0, 0.15],
    fondoOpacidad: [0, 1],
    fondoRadio: [0, 0.5],
    espaciado: [-0.02, 0.1]
  }
} as const

/** El id de cada uno de los 8 estilos de subtítulos. */
export type IdEstiloSub = keyof typeof MEDIDAS_SUB.estilos

/** El id de una de las 6 animaciones de subtítulos y textos, o `ninguna` (la de apagado). */
export type IdAnimacion = 'ninguna' | keyof typeof MEDIDAS_SUB.animaciones

/**
 * Lo que un proyecto cambia de su animación (Spec 22.C2), dentro de `MEDIDAS_SUB.rangosAnim`; sin un campo, el de la
 * tabla. Los tres renderers la resuelven igual: `animResuelta` de `overlays/src/estado.mjs` y `anim_resuelta` de
 * `unir.py`.
 */
export interface ParamsAnim {
  /** Lo que dura la entrada y la salida, en s. */
  dur?: number
  curva?: (typeof MEDIDAS_SUB.curvas)[number]
  /** Pop: lo que se pasa de 1 antes de asentarse. */
  rebote?: number
  /** Subir: hacia dónde va al entrar. */
  direccion?: (typeof MEDIDAS_SUB.direcciones)[number]
  /** Subir y Palabra a palabra: lo que recorre, en `em`. */
  recorrido?: number
  /** Zoom suave: la escala de partida. */
  escala?: number
  /** Palabra a palabra: lo que tarda cada palabra, en s. */
  porPalabra?: number
  /** Máquina de escribir: letras por segundo, y si lleva cursor. */
  letras?: number
  cursor?: boolean
}

/**
 * Los ids de las plantillas de antes de Spec 22.C1 y el estilo con que abren hoy (auditoría 22.A, «Propuesta»): un
 * proyecto guardado conserva su id y se dibuja con el estilo nuevo. `unir.py` lleva la misma tabla (`IDS_VIEJOS`), que
 * `server/subtitulos.test.ts` compara con esta.
 */
export const IDS_VIEJOS = {
  clasico: 'nitido',
  impacto: 'nitido',
  caja: 'placa',
  minimal: 'susurro',
  karaoke: 'marcador',
  neon: 'halo',
  tiktok: 'bloque',
  contorno: 'relieve'
} as const satisfies Record<string, IdEstiloSub>
export type IdViejoSub = keyof typeof IDS_VIEJOS

/** Lo que un proyecto puede decir de sus subtítulos para dibujarlos (los campos de `EstiloSubtitulo`). */
export interface PedidoEstiloSub {
  plantilla?: string
  fuente?: string
  color?: string
  acento?: string
  mayusculas?: boolean
  espaciado?: number
  trazo?: number
  trazoColor?: string
  sombra?: number
  sombraDist?: number
  fondoColor?: string
  fondoOpacidad?: number
  fondoRadio?: number
}

/** Un estilo ya resuelto: el del estilo con lo que el proyecto cambió encima. Lo mismo dibujan los tres renderers. */
export interface EstiloSub {
  id: IdEstiloSub
  fuente: string
  peso: number
  mayusculas: boolean
  espaciado: number
  color: string
  acento: string
  trazo: number
  trazoColor: string
  sombra: number
  sombraDist: number
  fondo: '' | 'renglon' | 'banda' | 'bloque'
  fondoColor: string
  fondoOpacidad: number
  fondoRadio: number
  activa: 'color' | 'pildora' | 'halo' | 'sola'
  escala: number
}

/** El estilo de un id: el mismo si es de los 8, el que le toca si es de antes, y Nítido si no se conoce. */
export function idEstiloSub(plantilla?: string): IdEstiloSub {
  if (plantilla && Object.hasOwn(MEDIDAS_SUB.estilos, plantilla)) return plantilla as IdEstiloSub
  if (plantilla && Object.hasOwn(IDS_VIEJOS, plantilla)) return IDS_VIEJOS[plantilla as IdViejoSub]
  return 'nitido'
}

/**
 * El estilo que se dibuja: el de `plantilla` con lo que el proyecto cambió encima (los campos que no dice quedan los
 * del estilo, así que un proyecto sin ellos no cambia). Un fondo con opacidad en un estilo que no lo tiene es una
 * placa por renglón. `unir.py` resuelve igual (`estilo_sub`) y se lo pasa a Remotion.
 */
export function estiloSub(pedido: PedidoEstiloSub = {}): EstiloSub {
  const id = idEstiloSub(pedido.plantilla)
  const base = MEDIDAS_SUB.estilos[id]
  const propia = !!pedido.fuente && pedido.fuente !== base.fuente
  const fondoOpacidad = pedido.fondoOpacidad ?? base.fondoOpacidad
  return {
    id,
    fuente: pedido.fuente ?? base.fuente,
    // Inter, en la cara de su peso; otra fuente elegida, en la suya (con Inter, la ExtraBold).
    peso: !propia ? base.peso : pedido.fuente === 'inter' ? 800 : 400,
    mayusculas: pedido.mayusculas ?? base.mayusculas,
    espaciado: pedido.espaciado ?? base.espaciado,
    color: pedido.color ?? MEDIDAS_SUB.color,
    acento: pedido.acento ?? base.acento,
    trazo: pedido.trazo ?? base.trazo,
    trazoColor: pedido.trazoColor ?? MEDIDAS_SUB.trazoColor,
    sombra: pedido.sombra ?? base.sombra,
    sombraDist: pedido.sombraDist ?? (base.sombraDist || MEDIDAS_SUB.estilos.nitido.sombraDist),
    fondo: base.fondo || (fondoOpacidad > 0 ? 'renglon' : ''),
    fondoColor: pedido.fondoColor ?? base.fondoColor,
    fondoOpacidad,
    fondoRadio: pedido.fondoRadio ?? (base.fondoRadio || MEDIDAS_SUB.estilos.placa.fondoRadio),
    activa: base.activa,
    escala: base.escala
  }
}

/** La letra de video de `tamano` px (o la de omisión del cuadro), redondeada como la dibujan los tres. */
function aPaso(px: number, minima: number): number {
  return Math.max(minima / MEDIDAS_SUB.paso, Math.round(px / MEDIDAS_SUB.paso)) * MEDIDAS_SUB.paso
}

/** La letra pedida antes de redondear: `tamano`, o la de omisión del cuadro. */
export function letraPedida(video: { ancho: number; alto: number }, tamano?: number): number {
  if (tamano) return tamano
  return video.alto > video.ancho
    ? Math.round(video.ancho * MEDIDAS_SUB.letraAncho)
    : Math.round(video.alto * MEDIDAS_SUB.letraAlto)
}

/** La letra de los subtítulos en px de video. */
export function letraSubtitulos(video: { ancho: number; alto: number }, tamano?: number): number {
  return aPaso(letraPedida(video, tamano), MEDIDAS_SUB.letraMinima)
}

/** La letra con que se dibujan los subtítulos de un estilo: la de la tabla, por su `escala` (Una a una, más grande). */
export function letraEstilo(
  video: { ancho: number; alto: number },
  tamano: number | undefined,
  estilo: { escala: number }
): number {
  return estilo.escala === 1
    ? letraSubtitulos(video, tamano)
    : aPaso(letraPedida(video, tamano) * estilo.escala, MEDIDAS_SUB.letraMinima)
}

/** La letra de los textos encima del video en px de video. */
export function letraTextos(video: { ancho: number; alto: number }, tamano?: number): number {
  return aPaso(letraPedida(video, tamano) * MEDIDAS_SUB.textos, MEDIDAS_SUB.textosMinima)
}

/**
 * La letra de un texto encima del video en px de video. Con `tamano` propio (los textos nuevos) no depende de los
 * subtítulos; sin él (los de antes) sigue al 90 % de la letra de los subtítulos, como se exportó siempre.
 */
export function letraTexto(
  video: { ancho: number; alto: number },
  texto: { tamano?: number },
  tamanoSub?: number
): number {
  return texto.tamano ? aPaso(texto.tamano, MEDIDAS_SUB.textosMinima) : letraTextos(video, tamanoSub)
}

/** El tamaño propio de un texto nuevo: el mismo que tenía un texto con la letra de omisión. */
export function tamanoTextoNuevo(video: { ancho: number; alto: number }): number {
  return letraTextos(video)
}

/** El cuadro del video que exporta `unir.py` para un formato y una resolución (lo que mide la capa de overlays). */
export function cuadroVideo(formato?: string, resolucion?: string): { ancho: number; alto: number } {
  const lado = resolucion === '720p' ? 720 : resolucion === '1440p' ? 1440 : 1080
  const largo = Math.round((lado * 16) / 9 / 2) * 2
  if (formato === 'horizontal') return { ancho: largo, alto: lado }
  if (formato === 'cuadrado') return { ancho: lado, alto: lado }
  return { ancho: lado, alto: largo }
}

// --- Páginas y renglones (Spec 22.B2, T7) ------------------------------------------------------------------------
// Con un máximo de renglones, un subtítulo largo se parte en páginas que se suceden en el tiempo, y cada página en
// renglones parejos, dibujados con un salto explícito y sin que el navegador parta otro. Se mide con los avances reales
// de cada fuente (`assets/fonts/anchos.json` de video-base, que hace `scripts/anchos_fuentes.py` de los mismos TTF que
// dibujan los tres), no con la fuente cargada: la previa, Remotion y el ASS dibujan las mismas páginas con los mismos
// renglones. `unir.py` lleva la misma cuenta (`paginar_subtitulos`) con la misma tabla, y `server/subtitulos.test.ts`
// compara las dos. Ningún renglón pasa del ancho de la caja: una palabra más larga que el renglón se parte.

/** Una fuente de la tabla: sus avances y sus ajustes, `[izquierda, derechas, ajuste]` (el JSON no tipa la tupla). */
type TablaFuente = { otro: number; anchos: (number | null)[]; ajustes: (string | number)[][] }
const TABLA = ANCHOS as { caracteres: string; fuentes: Record<string, TablaFuente> }
const INDICE = new Map(Array.from(TABLA.caracteres).map((c, i) => [c, i]))
const AJUSTES = new Map<string, Map<string, number>>()

/** El ajuste de cada par de letras de `fuente` que lo tiene (`"AV"` → `em`), de la tabla de anchos. */
function ajustesDe(fuente: string): Map<string, number> {
  let pares = AJUSTES.get(fuente)
  if (!pares) {
    pares = new Map()
    for (const [a, derechas, v] of TABLA.fuentes[fuente].ajustes)
      for (const b of Array.from(String(derechas))) pares.set(`${a}${b}`, Number(v))
    AJUSTES.set(fuente, pares)
  }
  return pares
}

/** El texto como lo dibuja el estilo: en mayúsculas o como está. */
export function enCaja(texto: string, estilo: { mayusculas: boolean }): string {
  return estilo.mayusculas ? texto.toUpperCase() : texto
}

/**
 * La clave de la tabla de anchos de la fuente con que se dibujan los subtítulos. Inter va por la cara estática de su
 * peso (700, 800 o 900), la misma que dibujan los tres renderers.
 */
export function fuenteDeAnchos(estilo: { fuente: string; peso: number }): string {
  if (estilo.fuente !== 'inter' && TABLA.fuentes[estilo.fuente]) return estilo.fuente
  return estilo.peso <= 700 ? 'inter-700' : estilo.peso >= 900 ? 'inter-900' : 'inter-800'
}

/**
 * El ancho de un texto en `em` con los avances de `fuente`, más el espaciado de letras del estilo. Con `ajuste`, también
 * el ajuste entre pares de letras (kerning), el que suman el navegador y libass: lo que mide el ASS sin Pillow (#219).
 * Las páginas miden solo con los avances, que no se quedan cortos.
 */
export function anchoEm(texto: string, espaciado: number, fuente: string, ajuste = false): number {
  const f = TABLA.fuentes[fuente]
  const letras = Array.from(texto)
  let w = 0
  for (const c of letras) {
    const i = INDICE.get(c)
    w += (i === undefined ? null : f.anchos[i]) ?? f.otro
    w += espaciado
  }
  if (ajuste) {
    const pares = ajustesDe(fuente)
    let suma = 0
    for (let k = 1; k < letras.length; k++) suma += pares.get(letras[k - 1] + letras[k]) ?? 0
    w += suma
  }
  return w
}

/** Una pieza que se dibuja: una palabra o, si no cabía en un renglón, un trozo de ella (`pegada` al anterior). */
export interface Ficha {
  t: string
  /** La palabra de la página a la que pertenece (su tiempo), si el subtítulo los tiene. */
  p?: number
  pegada?: true
}

/** El ancho de las fichas `[desde, hasta)` en un renglón: sin espacio antes de una pegada. */
function anchoRenglon(anchos: number[], seps: number[], desde: number, hasta: number): number {
  let w = 0
  for (let i = desde; i < hasta; i++) w = i > desde ? w + seps[i] + anchos[i] : anchos[i]
  return w
}

/** Los renglones que hace el corte voraz: cuántas fichas lleva cada uno. */
export function renglonesVoraces(anchos: number[], seps: number[], util: number): number[] {
  const out: number[] = []
  let n = 0
  let w = 0
  for (let i = 0; i < anchos.length; i++) {
    if (n > 0 && w + seps[i] + anchos[i] > util) {
      out.push(n)
      n = 1
      w = anchos[i]
    } else {
      w = n > 0 ? w + seps[i] + anchos[i] : anchos[i]
      n++
    }
  }
  if (n > 0) out.push(n)
  return out
}

/** `k` renglones parejos: el corte que deja el renglón más largo lo más corto posible (el primero que lo logra). */
export function renglonesParejos(anchos: number[], seps: number[], k: number): number[] {
  const n = anchos.length
  if (k <= 1 || n <= 1) return n ? [n] : []
  let mejor: number[] = [n]
  let mejorW = Number.POSITIVE_INFINITY
  const probar = (desde: number, quedan: number, cortes: number[], maxW: number): void => {
    if (maxW >= mejorW) return
    if (quedan === 1) {
      const w = Math.max(maxW, anchoRenglon(anchos, seps, desde, n))
      if (w < mejorW) {
        mejorW = w
        mejor = [...cortes, n - desde]
      }
      return
    }
    for (let hasta = desde + 1; hasta <= n - (quedan - 1); hasta++) {
      probar(hasta, quedan - 1, [...cortes, hasta - desde], Math.max(maxW, anchoRenglon(anchos, seps, desde, hasta)))
    }
  }
  probar(0, Math.min(k, n), [], 0)
  return mejor
}

/** Las páginas `[desde, hasta)` de fichas con `max` renglones como mucho, de largo parejo. */
export function paginas(anchos: number[], seps: number[], util: number, max: number): [number, number][] {
  const n = anchos.length
  if (!n) return []
  const total = renglonesVoraces(anchos, seps, util).length
  if (total <= max) return [[0, n]]
  const objetivo = Math.ceil(total / max)
  const out: [number, number][] = []
  let desde = 0
  while (desde < n) {
    const quedan = Math.max(1, objetivo - out.length)
    if (quedan === 1 && renglonesVoraces(anchos.slice(desde), seps.slice(desde), util).length <= max) {
      out.push([desde, n])
      break
    }
    const meta = anchoRenglon(anchos, seps, desde, n) / quedan
    let hasta = desde + 1
    let w = anchos[desde]
    while (hasta < n) {
      const mas = seps[hasta] + anchos[hasta]
      if (w + mas / 2 > meta) break
      if (renglonesVoraces(anchos.slice(desde, hasta + 1), seps.slice(desde, hasta + 1), util).length > max) break
      w += mas
      hasta++
    }
    out.push([desde, hasta])
    desde = hasta
  }
  return out
}

/** Las fichas de unas palabras: cada una entera, o en trozos de letras si es más ancha que el renglón. */
function fichasDe(
  palabras: string[],
  medir: (t: string) => number,
  util: number
): { fichas: { t: string; i: number; pegada: boolean }[]; anchos: number[] } {
  const fichas: { t: string; i: number; pegada: boolean }[] = []
  const anchos: number[] = []
  palabras.forEach((palabra, i) => {
    const w = medir(palabra)
    if (w <= util) {
      fichas.push({ t: palabra, i, pegada: false })
      anchos.push(w)
      return
    }
    let trozo = ''
    for (const c of Array.from(palabra)) {
      if (trozo && medir(trozo + c) > util) {
        fichas.push({ t: trozo, i, pegada: fichas.length > 0 && fichas[fichas.length - 1].i === i })
        anchos.push(medir(trozo))
        trozo = ''
      }
      trozo += c
    }
    fichas.push({ t: trozo, i, pegada: fichas.length > 0 && fichas[fichas.length - 1].i === i })
    anchos.push(medir(trozo))
  })
  return { fichas, anchos }
}

/** Un subtítulo como lo guarda el Editor (lo que importa para partirlo). */
export interface SubParaPaginar {
  id: string
  inicio: number
  fin: number
  texto: string
  palabras?: { t: string; s: number; e: number }[]
}

/** Una página: un subtítulo más, con sus fichas y cuántas lleva cada renglón. */
export type Pagina<S extends SubParaPaginar> = S & { fichas: Ficha[]; lineas: number[] }

/** El ancho útil de un renglón en `em`, la tabla de la fuente y la separación entre palabras. */
function medidasDe(
  video: { ancho: number; alto: number },
  estilo: { tamano?: number } & PedidoEstiloSub
): { util: number; espacio: number; medir: (t: string) => number } {
  const e = estiloSub(estilo)
  const letra = letraEstilo(video, estilo.tamano, e)
  // El margen del fondo a los dos lados de cada renglón, y el de la píldora a los dos lados de cada palabra.
  const fondo = e.fondo ? 2 * MEDIDAS_SUB.fondos[e.fondo].x : 0
  const palabra = e.activa === 'pildora' ? 2 * MEDIDAS_SUB.pildora.x : 0
  const caja = video.ancho * (1 - 2 * MEDIDAS_SUB.margenX) * MEDIDAS_SUB.holguraRenglon
  const util = caja / letra - fondo
  const fuente = fuenteDeAnchos(e)
  return {
    util,
    espacio: anchoEm(' ', e.espaciado, fuente),
    medir: (t) => anchoEm(enCaja(t, e), e.espaciado, fuente) + palabra
  }
}

/**
 * Los subtítulos partidos en páginas de `estilo.renglones` renglones como mucho, cada una con sus fichas y sus
 * renglones parejos. Sin `renglones` (los proyectos de antes) vuelven tal cual, sin límite y con el corte del navegador.
 */
export function paginarSubtitulos<S extends SubParaPaginar>(
  subs: S[],
  video: { ancho: number; alto: number },
  estilo: { renglones?: number; tamano?: number } & PedidoEstiloSub
): (S | Pagina<S>)[] {
  const max = estilo.renglones
  if (!max) return subs
  const { util, espacio, medir } = medidasDe(video, estilo)
  return subs.flatMap((sub) => {
    const conPalabras = !!sub.palabras?.length
    const palabras = conPalabras
      ? (sub.palabras ?? []).map((p) => p.t)
      : sub.texto.split(/\s+/).filter((p) => p.length > 0)
    if (!palabras.length) return [sub]
    const { fichas, anchos } = fichasDe(palabras, medir, util)
    const seps = fichas.map((f) => (f.pegada ? 0 : espacio))
    const pags = paginas(anchos, seps, util, max)
    const letras = fichas.map((f) => Array.from(f.t).length)
    const totalLetras = letras.reduce((a, b) => a + b, 0) || 1
    // Sin tiempos por palabra, cada página dura lo que sus letras; una palabra partida, lo que sus letras en ella.
    const inicioDe = (k: number): number => {
      if (conPalabras) {
        const w = (sub.palabras ?? [])[fichas[k].i]
        let antes = 0
        let total = 0
        for (let j = 0; j < fichas.length; j++) {
          if (fichas[j].i !== fichas[k].i) continue
          if (j < k) antes += letras[j]
          total += letras[j]
        }
        return antes ? w.s + ((w.e - w.s) * antes) / total : w.s
      }
      let antes = 0
      for (let j = 0; j < k; j++) antes += letras[j]
      return sub.inicio + ((sub.fin - sub.inicio) * antes) / totalLetras
    }
    return pags.map(([desde, hasta], k): Pagina<S> => {
      const inicio = k === 0 ? sub.inicio : Math.min(sub.fin, Math.max(sub.inicio, inicioDe(desde)))
      const fin = k === pags.length - 1 ? sub.fin : Math.min(sub.fin, Math.max(sub.inicio, inicioDe(hasta)))
      const trozo = fichas.slice(desde, hasta)
      const primera = trozo[0].i
      const lineas = renglonesParejos(
        anchos.slice(desde, hasta),
        seps.slice(desde, hasta),
        renglonesVoraces(anchos.slice(desde, hasta), seps.slice(desde, hasta), util).length
      )
      const texto = trozo.map((f, j) => (j > 0 && !f.pegada ? ' ' : '') + f.t).join('')
      return {
        ...sub,
        id: k === 0 ? sub.id : `${sub.id}-${k + 1}`,
        inicio,
        fin,
        texto,
        ...(conPalabras ? { palabras: (sub.palabras ?? []).slice(primera, trozo[trozo.length - 1].i + 1) } : {}),
        fichas: trozo.map((f, j) => ({
          t: f.t,
          ...(conPalabras ? { p: f.i - primera } : {}),
          ...(f.pegada && j > 0 ? { pegada: true as const } : {})
        })),
        lineas
      }
    })
  })
}

/** El ancho de cada renglón de una página en `em`, con la misma cuenta (para comprobar que ninguno se pasa). */
export function anchosDeRenglones(
  pagina: { fichas: Ficha[]; lineas: number[] },
  video: { ancho: number; alto: number },
  estilo: { tamano?: number } & PedidoEstiloSub
): { anchos: number[]; util: number } {
  const { util, espacio, medir } = medidasDe(video, estilo)
  const anchos: number[] = []
  let k = 0
  for (const n of pagina.lineas) {
    const fs = pagina.fichas.slice(k, k + n)
    anchos.push(
      anchoRenglon(
        fs.map((f) => medir(f.t)),
        fs.map((f, j) => (j > 0 && f.pegada ? 0 : espacio)),
        0,
        fs.length
      )
    )
    k += n
  }
  return { anchos, util }
}

/** Cuántos renglones ocupa un subtítulo con la cuenta de la tabla (con límite, los de su página más larga). */
export function renglonesDe(
  sub: SubParaPaginar,
  video: { ancho: number; alto: number },
  estilo: { renglones?: number; tamano?: number } & PedidoEstiloSub
): number {
  const conLimite = paginarSubtitulos([sub], video, { ...estilo, renglones: estilo.renglones ?? 99 })
  return Math.max(1, ...conLimite.map((p) => ('lineas' in p ? p.lineas.length : 1)))
}

/**
 * Si la caja de los subtítulos baja hasta la franja de botones de las apps verticales (`franjaBotones`): el borde de
 * abajo del subtítulo más alto, centrado en `posicionY`. Solo en vertical.
 */
export function entraEnFranjaBotones(
  subs: SubParaPaginar[],
  video: { ancho: number; alto: number },
  estilo: { renglones?: number; tamano?: number; posicionY?: number } & PedidoEstiloSub
): boolean {
  if (video.alto <= video.ancho || !subs.length) return false
  const n = Math.max(...subs.map((s) => renglonesDe(s, video, estilo)))
  const letra = letraEstilo(video, estilo.tamano, estiloSub(estilo))
  const abajo = (estilo.posicionY ?? MEDIDAS_SUB.posicionY) * video.alto + (n * letra * MEDIDAS_SUB.interlineado) / 2
  return abajo > MEDIDAS_SUB.franjaBotones * video.alto
}
