import type { Dicho } from '../errores.ts'

/**
 * `GET /api/requisitos`: algo que las skills necesitan fuera de Hermit (FFmpeg, Python…). `detalle` es la versión que se
 * encontró o lo que falta; `aMano`, cómo conseguirlo cuando Hermit no lo puede instalar.
 */
export interface Requisito extends Dicho {
  id: string
  nombre: string
  para: string
  listo: boolean
  /** Lo que se encontró (la versión) o lo que falta; mientras se instala, en qué va («Bajando torch (3,4 GB)»). */
  detalle?: string
  detalleDicho?: Dicho
  instalable: boolean
  aMano?: string
  /** Sin ella todo funciona, peor (la cuenta de ChatGPT): no cuenta como algo que falta. */
  opcional?: boolean
  estado?: 'esperando' | 'instalando'
  error?: string
}

/** `GET /api/modelos3d`: la biblioteca 3D, con sus tipos en el orden en que se enseñan (`para`: qué agrupa). */
export interface Biblioteca3D {
  categorias: { nombre: string; para: string }[]
  modelos: Modelo3D[]
}

/**
 * Un modelo de la biblioteca 3D (`skills/modelos-3d/modelos/<id>/modelo.json`). `resumen`, para qué sirve en pocas
 * palabras; `hace`, lo que puede hacer en un video; `exporta`, los componentes que da; `usa`, otros modelos que necesita;
 * `origen`, el video del que salió; `vista`, la URL de su foto (fondo transparente) y `giro`, la de su video con la
 * cámara que se mece.
 */
export interface Modelo3D {
  id: string
  nombre: string
  resumen?: string
  categoria?: string
  descripcion: string
  hace?: string[]
  etiquetas: string[]
  exporta: string[]
  usa: string[]
  origen?: string
  creado?: string
  actualizado?: string
  vista?: string
  giro?: string
  /** La vuelta entera de la cámara (`vuelta.webm`), si ya se sacó: se recorre arrastrando sobre la ficha. */
  vuelta?: string
  /** Su visor 3D (`visor/`, `modelos.py visor`), si ya está armado con él: la ficha lo gira de verdad. */
  visor?: string
}

/** Opciones → Espacio en disco: dónde van los nuevos videos y sesiones (`server/trabajo.ts`). */
export interface EstadoTrabajo {
  /** La carpeta efectiva donde trabajan los hilos. */
  ruta: string
  /** Si es la de por defecto (sin elegir). */
  porDefecto: boolean
}

/** Lo que se puede borrar sin perder nada tuyo, en Opciones → Espacio en disco (`server/espacio.ts`). */
export type IdEspacio =
  | 'temporales'
  | 'renders'
  | 'modulos'
  | 'caches'
  | 'perfiles'
  | 'fuentes'
  | 'python'
  | 'adjuntos'
  | 'agentes'
  | 'sueltos'

export interface GrupoEspacio {
  id: IdEspacio
  nombre: string
  /** Qué es y qué pasa si se borra, en una frase. */
  detalle: string
  bytes: number
  cuantos: number
  /** Si Hermit lo borra solo (cada 6 horas) y entra en «Liberar»: lo demás se borra uno por uno, con su botón. */
  seguro: boolean
}

export interface Espacio {
  /** Bytes libres y totales del disco donde vive la carpeta de trabajo y videos. */
  libre: number
  total: number
  grupos: GrupoEspacio[]
  /** Lo que se acaba de borrar, al liberar. */
  liberado?: number
  /** Por qué se deja una carpeta de video como está, si Hermit escribe en ella. */
  motivo?: string
  /** La unidad o raíz del disco medido (ej. D:\ o C:\). */
  disco?: string
}

/**
 * Con qué se transcribe la voz (`python/procesos/parakeet.py`): Whisper en una NVIDIA, o Parakeet en el procesador, con el
 * alineador de torch (`parakeet`) o sin torch (`parakeet-solo`, en los Mac con Intel).
 */
export type MotorVoz = 'whisper' | 'parakeet' | 'parakeet-solo'

/** Opciones → Tu equipo (`server/equipo.ts`): qué tiene esta computadora y cuánto tarda cada cosa en ella. */
export interface Equipo extends Dicho {
  procesador: string
  hilos: number
  /** Bytes. */
  memoria: number
  /** La tarjeta de video, si se supo cuál. */
  tarjeta?: string
  /** Con qué transcribe hoy la voz; null si aún no está el Python de Hermit. */
  motor: MotorVoz | null
  /** Si su Python de Hermit es el de CUDA: Whisper va en la tarjeta (si no, en el procesador, hasta bajar Parakeet). */
  nvidia: boolean
  /** Lo medido de la voz: segundos de trabajo por segundo de voz (`veces`) y de cargar el motor (`carga`). */
  voz?: { motor: MotorVoz; veces: number; carga: number; fecha: string }
  /** Lo medido del render final, a tamaño completo: cuadros por segundo. */
  render?: { cuadros: number; fecha: string }
  /** El encoder con que se exporta el video aquí: el de hardware si ganó la medida, o `libx264`. */
  encode?: { nombre: string; ms?: number; x264?: number; fecha?: string }
  /** Con qué dibuja el 3D el Chrome del render; `software`, sin la tarjeta (muy lento). */
  tresD?: { nombre: string; software: boolean }
  /** Cuántos videos de un lote trabajan a la vez. */
  aLaVez: number
  /**
   * Lo último que vio el vigilante de recursos (`server/recursos.ts`): en qué zona está la memoria y
   * cuánto pesan los agentes. `critico` = no arrancan videos nuevos hasta que baje; nada se interrumpe.
   */
  recursos?: {
    nivel: 'ok' | 'aviso' | 'critico'
    libreMb: number
    agentesMb: number
    fecha: string
  }
  /**
   * Lo medido por etapa de cada estilo de video (`server/telemetria.ts`): la media de segundos que tardó cada etapa en
   * los videos ya terminados aquí, por id de card. Sale de los `hechaEn` del panel de etapas, sin instrumentar nada.
   */
  etapas?: Record<string, { nombre: string; etapas: Record<string, { seg: number; n: number; fecha: string }> }>
  /**
   * Si hay algo que la haría más rápida: Parakeet en una sin NVIDIA que aún transcribe con Whisper. Lo ofrece el aviso
   * del hilo nuevo; `estado`, `paso` y `error`, mientras se baja y si falló.
   */
  mejora?: Dicho & { estado?: 'instalando' | 'esperando'; paso?: string; pasoDicho?: Dicho; error?: string }
  /**
   * Lo que mide cuándo se dice cada palabra en inglés: si ya está y sus bytes. Se baja solo con el primer video en inglés;
   * mientras ninguna card haga videos en inglés, no viene.
   */
  ingles?: { listo: boolean; bytes: number }
  midiendo: boolean
  /** Por qué no se pudo medir la última vez. */
  error?: string
}
