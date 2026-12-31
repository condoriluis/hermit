import type { Etapa, Fase } from './cards.ts'
import type { Dicho } from '../errores.ts'

/** Una pista de la biblioteca de música (`GET /api/musica`): `archivo` es su ruta absoluta, para que el agente la use. */
export interface PistaMusica {
  nombre: string
  titulo: string
  categoria?: string
  segundos?: number
  archivo?: string
}

/**
 * Una carpeta de video dentro del `cwd` de una card, para elegir a mano dónde trabaja un hilo. `hilo`: el título del que
 * la tiene, si se sabe.
 */
export interface CarpetaDeVideo {
  nombre: string
  hilo?: string
}

export type Archivo = { ruta: string; t: number }

/** Lo que devuelve `/api/sessions/<id>/etapas`: el avance del hilo para el estudio. Los archivos van del más viejo al más nuevo. */
export interface Avance {
  carpeta: string
  /** `hechaEn`: cuándo nació lo primero que la dio por hecha. */
  etapas: (Etapa & {
    hecha: boolean
    hechaEn?: number
    /** Cuánto tardó esa etapa, en segundos (de `tiemposDe`): su `hechaEn` menos el de la anterior. */
    dura?: number
    archivos: Archivo[]
  })[]
  /** Los archivos de la línea de tiempo del editor de escenas que ya existen; `cuadros` va por id de escena. */
  editor?: { guion?: Archivo; linea?: Archivo; cuadros: Record<string, Archivo> }
  /**
   * El monitor de la fase Video, el mismo para todos los estilos. `motor`: el motor en vivo de Hermit (`server/motor.ts`),
   * el video sin renderizar de cualquier proyecto de Remotion; `v` sube con cada versión y `armando` dice que viene otra;
   * `edicion`, cuando alguien que no es el Inspector cambia `public/edicion.json` (la página la relee sin recargarse).
   * `vivo`: la página en vivo que arma la propia skill (la de El Diff), para cuando el motor no puede (sin `node_modules`);
   * `t` es el de su entrada más nueva. Las dos hablan con el monitor por `postMessage` (`listo`, `tiempo`, `ir`, `play`,
   * `pausa`). `renders`: los videos renderizados de la fase Video, del más avanzado al primero.
   */
  monitor?: {
    motor?: Dicho & { url: string; v: number; armando: boolean; error?: string; edicion: number }
    vivo?: { url: string; t: number }
    renders: Render[]
  }
  /** Los videos terminados del hilo, los que se descargan. */
  finales?: VideoFinal[]
  /** El % del render en curso (0–100): lo escribe el script del estilo en `out/_render.progreso`; el monitor lo muestra llenando el borde del video. */
  progresoRender?: number
  /** La fuente que baja o transcribe (`fuente.py` de video-base): su fase y, al descargar, el % con MB, velocidad y ETA (en la carpeta de cada fuente, `_progreso.json`). */
  fuente?: { fase?: string; porcentaje?: number; detalle?: string }
}

/**
 * Cómo va el video de un hilo, para la barra lateral (`server/avances.ts`): la fase y la etapa en las que va (sin ellas,
 * terminó), cuántas etapas lleva (las saltadas cuentan) de cuántas, y si la que toca espera algo del usuario.
 */
export interface AvanceCorto {
  fase?: Fase
  etapa?: string
  hechas: number
  total: number
  espera?: boolean
}

/**
 * Un video terminado de un hilo. `nombre`: con el que se descarga y se copia, su carpeta de video y su archivo
 * (`t-rex-naciendo - video-vertical.mp4`). No depende del título del hilo: renombrarlo no duplica las copias.
 */
export type VideoFinal = Archivo & { nombre: string }

/** Un video renderizado. `viejo`: la entrada del video que cambió después de él, la más nueva; sin ella, está al día. `vertical`, su forma. */
export type Render = Archivo & { viejo?: Archivo; vertical?: boolean }
