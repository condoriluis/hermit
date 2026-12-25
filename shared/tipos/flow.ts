import type { Dicho } from '../errores.ts'

/**
 * `GET /api/flow`: la cuenta de Google con que Hermit genera en Google Flow (la de la voz), cuántos pedidos esperan y si
 * deja que Google use lo generado («Ayudar a mejorar Flow», apagado salvo que lo enciendas). `derechos`: si confirmó que
 * tiene los derechos de lo que manda de referencia; sin eso, Flow solo recibe texto.
 */
/**
 * `GET /api/flow`. `cuentas`: las de Google con que genera, primero la de la voz; `agregando`, si hay una ventana abierta
 * para entrar con otra. `error`: por qué no se pudo agregar la última. `uso`: los videos hechos hoy y este mes, entre
 * todas. `quedan`: los créditos de todas, con lo que se sabe de cada una (a las ya reiniciadas se les cuenta su piso, ver
 * `CuentaEnFlow.queda`). `porLeer`: cuántas hay que leer (nunca leídas o ya reiniciadas). `leyendo`: si se está leyendo el
 * saldo de las cuentas (`POST /api/flow/saldos`).
 */
export interface EstadoFlow extends Dicho {
  cuentas: CuentaEnFlow[]
  uso: { hoy: GastoFlow; mes: GastoFlow }
  quedan: number
  porLeer: number
  leyendo: boolean
  agregando: boolean
  /** Donde se entra con Google: Edge, o Chrome en Mac. */
  navegador: string
  enFila: number
  /** Los videos que esperan que el usuario autorice el gasto de sus créditos. */
  pendientes: TrabajoFlow[]
  aportar: boolean
  derechos: boolean
  prioritaria?: string
  error?: string
}

/**
 * Una cuenta de Google en Flow. `descansa`: hasta cuándo no genera (ms), por qué (`Motivo` de `shared/flow.ts`) y lo que
 * dijo Flow en el último intento (`dicho`), para poder enseñar el motivo en vez de afirmarlo a ciegas.
 * `saldo`: lo que le quedaba al leerlo, sin él si aún no se leyó. `hoy`: sus videos de hoy. `queda`: lo que se le cuenta
 * ahora (`saldoVigente`, `server/flow/index.ts`); con `piso`, su número ya venció y ese es el mínimo probado hasta que
 * llegue su relectura. Es lo que suma `EstadoFlow.quedan`. `errorLeer`: por qué falló la última lectura de su saldo,
 * si la hubo: el motivo (`FalloLectura` de `shared/flow.ts`), cuántas seguidas, lo que dijo el error (`dicho`), cuándo
 * fue (`ultimo`) y cuándo se reintenta (`proximo`).
 */
export interface CuentaEnFlow {
  correo: string
  deLaVoz: boolean
  generando: boolean
  descansa?: {
    hasta: number
    motivo: 'creditos' | 'frenada' | 'sesion' | 'navegador' | 'limite'
    veces?: number
    dicho?: string
  }
  /** Solo para Google Vids: su cupo va aparte del de Flow, y su descanso también (`descansosVids` del servidor). */
  descansaVids?: { hasta: number; motivo: 'creditos' | 'frenada' | 'sesion' }
  saldo?: SaldoFlow
  queda?: { creditos: number; piso: boolean }
  hoy: GastoFlow
  errorLeer?: {
    motivo: 'sesion' | 'navegador' | 'flow'
    veces: number
    ultimo: number
    proximo: number
    dicho?: string
  }
}

/**
 * Los créditos que le quedaban a una cuenta en Flow, cuándo se leyeron y, si se renuevan cada día, cuándo (todo en ms).
 * `maximo`: lo más que se le ha leído, para dibujar cuánto le queda (Flow no dice de cuánto).
 */
export interface SaldoFlow {
  creditos: number
  renueva?: number
  /** En una cuenta de pago, cuándo vuelven los de su plan; los 50 de cada día le llegan aparte (`Saldo`). */
  delMes?: number
  leido: number
  maximo?: number
}

/** Lo que se hizo con las cuentas de Google: videos y créditos de Flow, e imágenes por motor. */
export interface GastoFlow {
  videos: number
  creditos: number
  /** Las imágenes hechas en Flow (no gastan créditos, pero cada una cuenta para el ritmo). */
  imagenes?: number
  /** Las imágenes hechas en Gemini web (`motor: 'gemini'`), aparte de las de Flow. */
  gemini?: number
}

/**
 * Un pedido a Flow (`POST /api/flow/generar`). `archivo`: lo generado ya en su sitio; `creditos`, lo que gastó. `error`:
 * por qué no salió, dicho para el agente.
 *
 * `esperando` no es un fallo: ninguna cuenta puede ahora (sin créditos, frenada o sin sesión) y el pedido se queda en la
 * fila de Hermit, que vuelve a probarlo solo a las `espera` (ms) sin que el agente tenga que reintentarlo. `aviso` dice
 * por qué ninguna puede.
 *
 * `bloqueado` sí es un fallo terminal: Flow rechazó esa escena por su contenido (derechos, política) dos veces, así que
 * Hermit no la vuelve a pedir —ni con otro prompt— y el agente la da por perdida y sigue con las demás. `aviso` lo explica.
 * `clave` y `datos` son los de `error`; los de `aviso`, en `avisoDicho`.
 */
export interface TrabajoFlow extends Dicho {
  id: string
  estado: 'en-fila' | 'generando' | 'lista' | 'error' | 'esperando' | 'bloqueado'
  tipo: 'imagen' | 'video'
  modelo: string
  /** Solo en imágenes pedidas con `motor: 'gemini'`: se generó en gemini.google.com, no en Flow. */
  motor?: 'gemini'
  /** Solo en Omni: la resolución elegida. Veo va siempre en 720p. */
  resolucion?: string
  /** Solo en Google Vids: lo que dura el clip, de 3 a 15 s. Los de Flow duran 8. */
  segundos?: number
  /** La cuenta de Google con que se genera o se generó. */
  cuenta?: string
  archivo?: string
  creditos?: number
  /** En un video ya hecho: lo que les queda a las cuentas con su saldo al día (`EstadoFlow.quedan`). */
  quedan?: number
  error?: string
  /** Con `esperando`: cuándo (ms) Hermit vuelve a probarlo solo. */
  espera?: number
  /** Con `esperando` o `bloqueado`: qué pasa, dicho para el agente. */
  aviso?: string
  avisoDicho?: Dicho
  /** El hilo que lo pidió: el permiso para gastar se da por hilo. */
  hilo?: string
  /** Un video que aún no se genera porque espera que el usuario autorice el gasto. */
  permiso?: 'pendiente'
}
