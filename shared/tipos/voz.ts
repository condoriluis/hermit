import type { Dicho } from '../errores.ts'

/** `/api/admin/dictado`, solo del creador: lo que se ha dictado con las llaves de Deepgram del cobro. */
export interface PanelDictado {
  /** El tope de cada quien al día, en minutos (el creador no tiene). */
  tope: number
  /** El primer día del periodo y hoy (`YYYY-MM-DD`). */
  desde: string
  hoy: string
  /** Los dictados abiertos ahora mismo. */
  enCurso: number
  /** Cada llave: su saldo en dólares, desde cuándo está agotada y lo que Deepgram cuenta en el periodo; `null` si no se pudo leer. */
  llaves: {
    nombre: string
    fin: string
    saldo: number | null
    agotada: string | null
    segundos: number | null
    peticiones: number | null
  }[]
  /** Los días con algo dictado, del más nuevo al más viejo. */
  dias: { dia: string; segundos: number; personas: number }[]
  /** Quien dictó, de quien más a quien menos; el creador es `creador`, sin correo. */
  personas: { externo: string; email: string | null; segundos: number; hoy: number; dias: number; ultimo: string }[]
}

/** Una voz de AI Studio: su nombre allí (`Fola`), cómo suena y el grupo en que la pone la página (`Podcast`). */
export interface VozStudio {
  nombre: string
  descripcion: string
  grupo: string
  /** Un MP3 o WAV público con cómo suena, si AI Studio lo da: el menú lo oye sin gastar la cuota. */
  muestra?: string
  /** Como la filtra AI Studio (Feminine, Masculine). */
  genero?: 'mujer' | 'hombre'
}

/**
 * `GET /api/voz`: la cuenta de Google con que Hermit genera las voces (`null`: sin conectar), si está esperando a que
 * entres en Edge, las voces que ofrece la página y cuántas esperan su turno. `error`: lo último que falló al conectar.
 * `motores`: los proveedores que van con una llave de API (`server/voz/apis.ts`).
 */
export interface EstadoVoz extends Dicho {
  cuenta: string | null
  conectando: boolean
  /** Donde se entra con Google: Edge, o Chrome en Mac. */
  navegador: string
  voces: VozStudio[]
  enFila: number
  error?: string
  motores: Record<ProveedorVoz, EstadoProveedorVoz>
  /** Si son las voces para una pieza en inglés. */
  idioma?: 'en'
}

/** Los proveedores de voz con llave de API, además de AI Studio. */
export type ProveedorVoz = 'fish' | 'elevenlabs'

/**
 * Una voz de Fish Audio o ElevenLabs. `id`: el suyo allí (en Hermit va como `fish:<id>`, `shared/voz.ts`). `propia`: una
 * que clonaste o creaste tú; las demás son de su biblioteca.
 */
export interface VozApi {
  id: string
  nombre: string
  descripcion: string
  propia: boolean
  /** Un MP3 público con cómo suena (el `preview_url` de ElevenLabs, la muestra de Fish Audio): se oye sin gastar nada. */
  muestra?: string
  /** Cuántas veces la han usado en su biblioteca (Fish Audio), para ordenar las de todos. */
  usos?: number
  /** Por qué tu plan no deja generar con ella (su muestra sí se oye): las de la biblioteca de ElevenLabs en el gratis. */
  bloqueo?: string
}

/**
 * El plan de tu cuenta en un proveedor (por ahora ElevenLabs, `/v1/user/subscription`): si es el gratis, si deja clonar
 * y cuántas letras del mes llevas de cuántas.
 */
export interface PlanVoz {
  gratis: boolean
  nombre: string
  clonar: boolean
  letras?: { usadas: number; limite: number }
}

/** Un proveedor con llave: los cuatro últimos de la llave (`null`: sin poner) y sus voces. `error`: lo último que falló. */
export interface EstadoProveedorVoz extends Dicho {
  llave: string | null
  voces: VozApi[]
  plan?: PlanVoz
  error?: string
}

/**
 * Una voz pedida (`POST /api/voz/generar`). `archivo`: el WAV ya en su sitio; `segundos`, lo que dura. `error`: por qué
 * no salió, dicho para el agente.
 */
export interface TrabajoVoz extends Dicho {
  id: string
  estado: 'en-fila' | 'generando' | 'lista' | 'error'
  voz: string
  palabras: number
  archivo?: string
  segundos?: number
  error?: string
}
