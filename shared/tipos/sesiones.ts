import type { ContextoEstudio } from '../contexto-estudio.ts'
import type { Dicho } from '../errores.ts'
import type { IdiomaPieza } from '../idioma.ts'
import type { EleccionMusica } from '../voz.ts'

/**
 * Cuándo lee el agente un mensaje que le llega a mitad del turno. Lo dice cada adaptador (`Adaptador`, server/agent.ts):
 * `entre-pasos`, antes de su siguiente llamada al modelo; `al-acabar`, cuando cierre lo que hace; `enviado`, no se sabe.
 */
export type Entrega = 'entre-pasos' | 'al-acabar' | 'enviado'

/** Lo que pasa en una sesión, venga del proveedor que venga. La interfaz dibuja esta lista. */
export type AgentEvent =
  /**
   * `images` son las rutas de las imágenes adjuntas, en `data/attachments`. `text` es lo que escribió el usuario, tal
   * cual; `estudio`, lo que tenía delante al mandarlo desde el estudio, que el agente lee en un bloque aparte. `entrega`,
   * solo en uno mandado a mitad del turno. `cambios`, las líneas de lo que cambió en los selectores del hilo antes de
   * mandarlo.
   */
  | {
      t: 'user'
      text: string
      at: number
      images?: string[]
      estudio?: ContextoEstudio
      entrega?: Entrega
      cambios?: string[]
    }
  | { t: 'turn_start'; at: number }
  /** El agente leyó el primer mensaje que tenía en cola (`entrega: 'al-acabar'`), sin acabar el turno. */
  | { t: 'leido' }
  | { t: 'text'; id: string; delta: string; parent?: string }
  /** `at`: cuándo lo guardó el servidor. */
  | { t: 'thinking'; id: string; delta: string; parent?: string; at?: number }
  /** `at`: cuándo empezó, según el servidor. Los hilos de antes no lo guardaban. */
  | { t: 'tool'; id: string; name: string; input: unknown; parent?: string; at?: number }
  | { t: 'tool_update'; id: string; output?: string; delta?: string; done?: boolean; error?: boolean; largo?: number }
  /**
   * `caida`: no lo cerró el modelo, se cayó el proceso del agente o el servidor. `costUsd` y `tokens` son lo que gastó el
   * turno según el SDK, con los subagentes (con Codex, a precio de la API: server/precios.ts); faltan si no se
   * sabe (se cortó antes de que el SDK lo diera, es el primer turno tras retomar la sesión o el modelo no tiene precio).
   */
  /** `relevo`: la sesión del agente ya no sirve; el hilo sigue en otra con un resumen, sola (`sigue`) o con el siguiente mensaje. */
  /** Su `clave` y sus `datos` son los de `error` (`CLAVES_TURNO`, `shared/errores.ts`). */
  | (Dicho & {
      t: 'turn_end'
      at: number
      ok: boolean
      error?: string
      costUsd?: number
      tokens?: Tokens
      caida?: boolean
      relevo?: 'sigue' | 'espera'
      model?: string
    })
  | CambiosTurno
  /** `clave` y `datos` dicen `text` en otro idioma. */
  | (Dicho & { t: 'info'; text: string })
  /** El agente tarda en arrancar: `dura`, lo que se espera en ms, desde `desde`. `listo`: ya arrancó. El fin del turno también lo acaba. */
  | { t: 'arranque'; nombre: string; desde: number; dura: number; listo?: boolean }
  /** Cuánto ocupa la conversación en la ventana del modelo, en tokens. Reemplaza al anterior. */
  | { t: 'context'; used: number; max: number }
  /** Lo que sigue corriendo en segundo plano (subagentes, comandos), aunque el turno ya haya terminado. Reemplaza al anterior. */
  | { t: 'background'; tasks: string[] }
  /**
   * Un subagente empieza o termina. `id` es el de la herramienta `Agent` que lo lanzó, el `parent` de sus eventos. Si se
   * cae el proceso no llega el fin: el subagente se cortó con él.
   */
  | { t: 'subagent'; id: string; status: 'running' | 'completed' | 'failed' | 'stopped'; at: number }

/** Un archivo que cambió durante un turno: `ruta` desde la carpeta del hilo, siempre con `/`. */
export interface CambioArchivo {
  ruta: string
  que: 'creado' | 'cambiado' | 'borrado'
}

/**
 * Lo que cambió en la carpeta del hilo durante un turno (`server/cambios-turno.ts`), sin decir quién lo hizo. Llega
 * detrás del `turn_end` de `turno` (su `at`). Es un evento aparte, y no un campo de `turn_end`, para que el fin del turno
 * no espere al disco: el último evento de un hilo puede ser este, y cómo acabó lo dice siempre el `turn_end`. Al agente no
 * se le manda. Sin él, no cambió nada o no se pudo saber: los hilos de antes, una carpeta enorme, un turno que cortó el
 * cierre de Hermit u otro turno que empezó enseguida. Al deshacer o rehacer el turno llega otra vez, igual salvo
 * `deshacer`: de los de un `turno`, vale el último.
 */
export interface CambiosTurno {
  t: 'cambios'
  turno: number
  lista: CambioArchivo[]
  /** Cuántos más cambiaron y no están en `lista`. */
  mas?: number
  /** Otro hilo trabajó en la misma carpeta durante el turno. */
  compartida?: boolean
  /**
   * Hermit escribió en ella durante el turno (un render, un export) o pudo hacerlo: cambió algo que también guarda el
   * Editor, como `recortes.json`.
   */
  hermit?: boolean
  /** El hilo dejó algo trabajando en segundo plano: la carpeta puede seguir cambiando. */
  fondo?: boolean
  /**
   * Lo que se podía hacer con el turno al mandar esto (`POST /api/sessions/:id/deshacer-turno`), o por qué no se puede,
   * para enseñarlo. Falta en los hilos de antes, y si el turno dejó la edición como estaba: no hay nada que deshacer. La
   * ruta lo vuelve a mirar: desde entonces pudo cambiar algo.
   */
  deshacer?: { accion: 'deshacer' | 'rehacer' } | (Dicho & { motivo: string })
}

export interface Tokens {
  input: number
  output: number
  cacheRead: number
}

export interface SessionMeta {
  id: string
  cardId: string
  title: string
  model: string
  effort?: string
  cwd: string
  createdAt: number
  updatedAt: number
  /** El id del hilo en su proveedor, para retomarlo tras reiniciar. */
  providerSessionId?: string
  /**
   * Codex: el hilo empezó con la llave de API, no con la cuenta de ChatGPT, y sigue con ella (`server/acceso.ts`). Codex le
   * reenvía al modelo su razonamiento, cifrado para lo que lo hizo.
   */
  conLlave?: boolean
  running: boolean
  /** Fuera de la lista de la barra lateral, sin borrarse. */
  archived?: boolean
  /** La carpeta de «Proyectos» donde va en la barra lateral, por su nombre. Sin ella, va por fecha. */
  proyecto?: string
  /** El chat de una imagen del estudio (`server/flow/hilo-imagen.ts`), por su imagen de partida: no se le escribe. */
  imagenEstudio?: string
  /** Las carpetas que un hilo generó dentro de `cwd` (las de sus videos): las que un borrado tiene que mirar. */
  carpetasGeneradas?: string[]
  /** Las tareas en segundo plano que siguen vivas, por su descripción. */
  background?: string[]
  /** Si es un video de un lote: cuál es, de cuántos, y la carpeta que le tocó dentro de `cwd`. */
  lote?: Lote
  /**
   * Panel de etapas: la carpeta de un hilo suelto dentro de `cwd`. La de un video nuevo la nombra Hermit al crearlo, y la
   * skill la lee en la línea `Carpeta:` del primer mensaje; la de un video que sigue, la elige el usuario. La de un video
   * de un lote va en `lote`. Si el usuario la cambia desde el panel, manda sobre las dos. Los hilos de antes de que Hermit
   * la nombrara no tienen.
   */
  carpeta?: string
  /** Cuántas caídas seguidas se retomaron solas (ver `retomar` en sessions.ts). Vuelve a cero cuando un turno acaba bien. */
  retomas?: number
  /** Si su último turno acabó bien: `false` si falló o se cortó. Falta si aún no acabó ninguno. Lo mira el archivado automático. */
  acaboBien?: boolean
  /** La sesión del agente se cambió por otra: la siguiente que se abra empieza con el resumen del hilo (`relevar` en sessions.ts). */
  resumir?: boolean
  /** El idioma de lo que crea el hilo, el de la línea `Idioma:` de su primer mensaje. Sin él, el de siempre: español. */
  idioma?: IdiomaPieza
  /**
   * Lo que el usuario eligió en los selectores (`shared/encargo.ts`). Los hilos de antes no lo tienen: se lee de su primer
   * mensaje.
   */
  encargo?: Encargo
  /**
   * La sesión del agente perdió el encargo (la resumió, o es otra) y hay que decírselo otra vez con el siguiente mensaje:
   * `pendiente`; o ya se mandó y aún no se sabe si lo leyó: `mandado`. Sin él, lo sabe.
   */
  repetirEncargo?: 'pendiente' | 'mandado'
  /**
   * Lo elegido que el agente conoce, si el usuario cambió algo en el hilo y aún no se sabe que lo haya leído: lo que va de
   * ahí a `encargo` se le dice con el siguiente mensaje.
   */
  encargoDicho?: Encargo
  /** En qué idioma se le pidió al agente contestar por última vez, no el de la pieza. Sin él, español. */
  idiomaRespuesta?: 'en'
  /**
   * La skill que invoca el primer mensaje. Mientras el agente no haya respondido (sin `providerSessionId`), cada turno la
   * vuelve a pedir: un hilo que se cayó antes de la primera respuesta no la olvida al retomarse.
   */
  skill?: string
  /** El mensaje que espera a que haya sitio en la máquina: el primero de un video del lote, o lo que retoma un hilo. */
  pendiente?: Pendiente
}

export interface Pendiente {
  text: string
  images?: string[]
  /** Los mensajes que el agente no llegó a leer, que van detrás de `text`, cada uno con lo que el usuario tenía delante. */
  mensajes?: { text: string; estudio?: ContextoEstudio }[]
  /** `text` lo escribe Hermit, no el usuario. */
  deHermit?: boolean
}

export interface Lote {
  id: string
  n: number
  de: number
  carpeta: string
  /** Por qué el lote dejó de lanzar videos (uno acabó con error). Solo lo llevan los que esperan. */
  pausa?: string
  pausaDicho?: Dicho
}

/** Lo que enseña la pantalla de Opciones. De una llave solo viaja el final, para reconocerla. */
export interface Opciones {
  /** La de la API de YouTube (Data API v3), opcional: la sección Ideas saca con ella fechas y comentarios. */
  youtube: { final: string } | null
  /**
   * Un token de Meta (inicio de sesión con Facebook), opcional: Ideas lee con él los Reels de otras cuentas y los tuyos
   * (`server/ideas/instagram.ts`). `caduca`, si Meta lo dice. No es el token de la nube, que publica.
   */
  meta: { final: string; caduca?: number } | null
}

/**
 * Un archivo que el agente está escribiendo (`Write`, o un heredoc en `Bash`), tal como va saliendo del modelo. No se guarda: solo viaja por el
 * WebSocket para que el estudio lo enseñe mientras se escribe. `id` es el de la herramienta; `at`, el último trozo.
 */
export interface FileDraft {
  id: string
  path: string
  text: string
  at: number
}

/**
 * Lo que el usuario eligió en los selectores del compositor (`shared/encargo.ts`). Todo es opcional: falta lo que no se
 * eligió y lo que la card no ofrece.
 */
export interface Encargo {
  serie?: { nombre: string; archivo: string }
  marca?: string
  /** El id del elenco (`elencos` de la card principal). */
  elenco?: string
  /** `vertical`, `horizontal` o una proporción (`1:1`). Escrito en el mensaje, tal como se escribió (`cuadrada`). */
  formato?: string
  /** `30 s`, `2 min` o `65 a 90 s`. */
  duracion?: string
  /** `id`: el de `motorDe` (`Fola`, `fish:<id>`). Vacío: no se eligió ninguna; la manda el usuario o la hace el estilo. */
  voz?: { id: string; nombre?: string }
  musica?: EleccionMusica
  /** `chatgpt`, `gemini` o un modelo de Flow (`MODELOS_IMAGEN`). */
  imagenes?: string
  /** Una de `OPCIONES_CLIPS`. */
  clips?: string
  subagentes?: { nombre: string; model: string; effort: string }[]
}
