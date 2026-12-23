/** Lo que comparten el servidor (`server/subtitulos.ts`) y la card «Subtítulos» (`web/src/Subtitulos.tsx`). */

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
 * que `server/subtitulos-renderers.test.ts` compara con esta. Lo que pinta cada plantilla (trazo, sombra, caja) va en
 * px de video en `Recortes.css` y en `overlays/src/estilos.css`, con las mismas reglas.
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
  /** El alto de cada renglón, en `em`. */
  interlineado: 1.2,
  /** Lo que sube un texto con la animación `slide`, en px de video. */
  subirSlide: 45,
  /** El espaciado de letras de cada plantilla, en `em` (`letter-spacing`). */
  espaciado: {
    clasico: 0.01,
    impacto: 0.01,
    caja: 0.01,
    minimal: 0.01,
    karaoke: 0.02,
    neon: 0.01,
    tiktok: 0.005,
    contorno: 0.015
  }
} as const

/** La letra de video de `tamano` px (o la de omisión del cuadro), redondeada como la dibujan los tres. */
function aPaso(px: number, minima: number): number {
  return Math.max(minima / MEDIDAS_SUB.paso, Math.round(px / MEDIDAS_SUB.paso)) * MEDIDAS_SUB.paso
}

/** La letra pedida antes de redondear: `tamano`, o la de omisión del cuadro. */
function letraPedida(video: { ancho: number; alto: number }, tamano?: number): number {
  if (tamano) return tamano
  return video.alto > video.ancho
    ? Math.round(video.ancho * MEDIDAS_SUB.letraAncho)
    : Math.round(video.alto * MEDIDAS_SUB.letraAlto)
}

/** La letra de los subtítulos en px de video. */
export function letraSubtitulos(video: { ancho: number; alto: number }, tamano?: number): number {
  return aPaso(letraPedida(video, tamano), MEDIDAS_SUB.letraMinima)
}

/** La letra de los textos encima del video en px de video. */
export function letraTextos(video: { ancho: number; alto: number }, tamano?: number): number {
  return aPaso(letraPedida(video, tamano) * MEDIDAS_SUB.textos, MEDIDAS_SUB.textosMinima)
}
