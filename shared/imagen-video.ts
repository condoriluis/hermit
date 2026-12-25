/**
 * El movimiento del video de una imagen (`server/video-de-imagen.ts`): el hash del nombre elige uno de ocho modos
 * (acercar, alejar, paneos laterales y verticales, una diagonal, un gran acercamiento y un «respiro» que late).
 * Vive aquí, compartido, para que la vista previa de «Pasar a video» anime exactamente lo mismo que sale en el mp4.
 */

import { textos } from './textos/index.ts'

export interface ModoImagenVideo {
  /** Zoom al primer cuadro y al último (1 = encuadre entero). Con `onda`, es el zoom medio del latido. */
  z0: number
  z1: number
  /** Paneo: fracción del espacio libre que recorre durante el clip (0 = quieto). */
  px: number
  py: number
  /** Si está, el zoom no va de z0 a z1: late `onda` veces (modo ambiente, sin paneo). */
  onda?: number
  /** Si está, el zoom late como un corazón (`latido` pulsos por clip, sin paneo): manda sobre `onda`. */
  latido?: number
}

/** Ocho movimientos: los de antes con paneo más marcado, más paneos cardinales, una diagonal y un respiro. */
export const MODOS_IMAGEN_VIDEO: ModoImagenVideo[] = [
  { z0: 1, z1: 1.14, px: 0.18, py: 0.12 }, // acercar suave con deriva
  { z0: 1.14, z1: 1, px: -0.15, py: -0.1 }, // alejar
  { z0: 1.13, z1: 1.13, px: 0.95, py: 0 }, // paneo hacia la derecha
  { z0: 1.13, z1: 1.13, px: -0.95, py: 0 }, // paneo hacia la izquierda
  { z0: 1.13, z1: 1.13, px: 0, py: 0.95 }, // paneo hacia abajo
  { z0: 1.04, z1: 1.2, px: 0.5, py: -0.42 }, // entrando en diagonal
  { z0: 1.1, z1: 1.1, px: 0, py: 0, onda: 2 }, // respiro: el zoom late dos veces
  { z0: 1, z1: 1.26, px: 0.3, py: 0.22 }, // gran acercamiento
  { z0: 1, z1: 1, px: 0, py: 0 }, // quieto: la foto fija, solo el acabado (color, grano, viñeta y fundidos)
  { z0: 1.09, z1: 1.09, px: 0, py: 0, latido: 2 } // latido: el zoom late como un corazón, dos veces
]

/** Hash estable de un nombre: elige el modo (y la semilla de la música en el servidor). */
export function hashNombre(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** El modo del video de una imagen, por el nombre de su archivo (el mismo que usa el servidor). */
export const movimientoDeImagen = (nombre: string): ModoImagenVideo =>
  MODOS_IMAGEN_VIDEO[hashNombre(nombre) % MODOS_IMAGEN_VIDEO.length]

const MOVIMIENTOS = [
  'acercarSuave',
  'alejar',
  'derecha',
  'izquierda',
  'abajo',
  'diagonal',
  'respiro',
  'granAcercamiento',
  'quieto',
  'latido'
] as const

/**
 * Cómo se llama cada movimiento en la interfaz (los zooms y paneos de las plantillas de videos cortos), en el orden de
 * `MODOS_IMAGEN_VIDEO`. Cada nombre se lee al usarlo: el del idioma de ahora.
 */
export const NOMBRES_MOVIMIENTO: readonly string[] = Object.defineProperties(
  [],
  Object.fromEntries(MOVIMIENTOS.map((id, i) => [i, { get: () => textos('editor').movimientos[id], enumerable: true }]))
)

/** El movimiento pedido si es válido (un índice de `MODOS_IMAGEN_VIDEO`); si no, el que elige el nombre. */
export const movimientoDeImagenON = (nombre: string, pedido?: number): ModoImagenVideo =>
  typeof pedido === 'number' && Number.isInteger(pedido) && MODOS_IMAGEN_VIDEO[pedido]
    ? MODOS_IMAGEN_VIDEO[pedido]
    : movimientoDeImagen(nombre)

/**
 * La duración del video de una imagen: de 5 a 20 s, 6 por defecto (la elige la interfaz; la música dura lo mismo). El
 * defecto es también lo que dura una foto al entrar en la pista principal del Editor (`hastaAlInsertar`, Spec 15.I).
 */
export const SEGUNDOS_VIDEO = { min: 5, max: 20, porDefecto: 6 } as const

/** La duración pedida, sujeta a los límites: lo que no sea un número sano cae al defecto. */
export const segundosVideo = (s?: number) =>
  typeof s === 'number' && Number.isFinite(s)
    ? Math.min(SEGUNDOS_VIDEO.max, Math.max(SEGUNDOS_VIDEO.min, Math.round(s)))
    : SEGUNDOS_VIDEO.porDefecto
