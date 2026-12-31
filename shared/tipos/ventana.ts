/**
 * La clave de la app que se vende (`server/licencia.ts`), en `GET /api/licencia`: una cuenta gratis o un apoyo. Sin
 * `clave`, nunca creó cuenta ni apoyó en esta computadora; con `enlace`, espera el pago.
 */
export interface Licencia {
  activa: boolean
  clave?: string
  email?: string
  /** `mensual` o `anual`: un apoyo; `gratis`: uno de los lugares gratis de por vida (de cuando Hermit se vendía); `cuenta`: una cuenta gratis. */
  plan?: 'mensual' | 'anual' | 'gratis' | 'cuenta'
  /** Lo que se cobra cada mes o cada año, en la moneda con que empezó el apoyo. */
  monto?: number
  /**
   * Los de PayPal, como los entiende Hermit: `pending` (sin pagar), `authorized`, `paused` o `cancelled`; `gratis`; o
   * `pagado`, un año pagado de una vez que no se renueva solo.
   */
  estado?: string
  /** Hasta cuándo está pagada (ISO): el próximo cobro o, cancelada o pagada de una vez, cuando se cierra. */
  pagadaHasta?: string
  /** El folio de su cancelación, si la canceló. */
  folio?: string
  /** De las primeras personas que apoyaron: fundadora para siempre, aunque cancele. */
  fundador?: boolean
  error?: string
}

/** La versión de esta app y, si la hay, la nueva y cómo va su descarga (electron/main.ts). */
export interface ActualizacionHermit {
  actual: string
  nueva?: string
  /** Lo que trae la nueva, en un renglón: se ve al pasar el cursor sobre «Actualizar». */
  novedad?: string
  /** De 0 a 1 mientras baja; 1, ya bajó: Hermit se cierra para ponerla, o espera (`espera`). */
  avance?: number
  /** Ya bajó y no corta nada: se pone sola al acabar lo que trabaja (`acabar`), o cuando lo digas (`ti`). */
  espera?: 'acabar' | 'ti'
  /** Bajando, se fue el internet: sigue sola cuando vuelva. */
  sinRed?: boolean
  error?: string
  /** En Mac sin firma de Apple: «Actualizar» abre su descarga en el navegador, y se instala encima. */
  aMano?: boolean
}

/** Lo que Hermit pregunta antes de cerrarse o de poner la versión nueva (`electron/cierre.ts`), ya con sus palabras. */
export interface PreguntaCierre {
  id: number
  titulo: string
  texto: string
  /** Lo que se cortaría, o lo que no se pudo guardar. */
  lista?: string[]
  si: string
  no: string
  /** La general lleva «No volver a mostrar». */
  casilla?: boolean
}

/** Lo que la interfaz contesta al cierre: ya enseña la pregunta, lo que se eligió, o lo que no pudo guardar. */
export type RespuestaCierre =
  { id: number; vista: true } | { id: number; si: boolean; sinAviso?: boolean } | { id: number; faltan: string[] }

/** Los controles de ventana del header (`electron/preload.ts` → `ventana:*` en main.ts). */
export interface PuenteVentana {
  minimizar(): void
  /** Maximiza o restaura, según esté. */
  alternar(): void
  cerrar(): void
  /** Si la ventana está maximizada ahora. */
  estado(): Promise<boolean>
  /** Avisa cuando cambia (maximizar, restaurar, doble clic en el borde…). Devuelve la función para dejar de oír. */
  oirEstado(cb: (maximizada: boolean) => void): () => void
  /**
   * El proceso principal pregunta (`electron/cierre.ts`) y la interfaz enseña su diálogo; con `null`, lo quita. Devuelve la
   * función para dejar de oír. No está en una ventana de antes.
   */
  oirCierre?(cb: (p: PreguntaCierre | null) => void): () => void
  /** Se va a cerrar: la interfaz guarda lo último y contesta con ese `id`. */
  oirGuardar?(cb: (id: number) => void): () => void
  /** Sin contestar a tiempo, el principal sigue con el diálogo del sistema. No está en una ventana de antes. */
  responderCierre?(r: RespuestaCierre): void
}

/** Lo que la ventana de Hermit (electron/preload.ts) le da a la interfaz como `window.hermit`. En un navegador no está. */
export interface PuenteHermit {
  actualizacion(): Promise<ActualizacionHermit>
  /**
   * Baja la versión nueva y la pone: Hermit se cierra y se vuelve a abrir. Si ya está lista y espera, la pone ahora
   * (antes dice qué se cortaría).
   */
  actualizar(): Promise<ActualizacionHermit>
  /** La ventana al frente (al pulsar un aviso). */
  traer(): void
  /** Si Hermit está anclada a la barra de tareas; `null` donde no se puede ofrecer (fuera de la app instalada en Windows). */
  anclada(): Promise<boolean | null>
  /** Pide a Windows anclarla, que pregunta en su ventana. `windows`: Windows no dejó pedirlo. */
  anclar(): Promise<'anclada' | 'no' | 'windows'>
  /** Los controles de ventana del header. No está en una ventana de antes de que existiera. */
  ventana?: PuenteVentana
  /** El navegador integrado de cada hilo. No está en una ventana de antes de que existiera. */
  navegador?: PuenteNavegador
}

/**
 * La página del navegador integrado donde Hermit publica en TikTok (`server/redes/navegador.ts`), como si fuera otro
 * hilo. Tiene su propio perfil: la sesión de las redes no la tienen los agentes.
 */
export const NAVEGADOR_REDES = 'redes'

/**
 * La página del navegador integrado donde Hermit genera las voces en Google AI Studio (`server/voz/`), con la sesión de
 * Google del usuario en su propio perfil: tampoco la tienen los agentes.
 */
export const NAVEGADOR_VOZ = 'voz'

/**
 * La página del navegador integrado de la sección Clips → En vivo: el enlace del directo la abre para ver la
 * emisión en la propia app (investigar el chat, el canal…) sin salir de Hermit. Va con el perfil del usuario.
 */
export const NAVEGADOR_CLIPS = 'clips-live'

/**
 * La página de un hilo en el navegador integrado (electron/navegador.ts). `url` vacía: aún no abrió nada. `agente`: el
 * agente la está usando. `error`: por qué no abrió la última dirección. `zoom`: el de la página, 1 sin zoom. `icono`: el
 * de su sitio. Una pestaña más de un hilo es otra página, con `hilo` como `<hilo>~<n>` (`web/src/Navegador.tsx`).
 */
export interface EstadoNavegador {
  hilo: string
  url: string
  titulo: string
  cargando: boolean
  atras: boolean
  adelante: boolean
  agente: boolean
  zoom: number
  icono?: string
  /** Estás entrando con Google en este navegador (Edge o Chrome): Google no deja hacerlo dentro de la app. */
  google?: string
  error?: string
}

/** El tamaño fijo de una página, en sus píxeles: se dibuja encogido si no cabe en su caja. */
export interface PantallaNavegador {
  ancho: number
  alto: number
}

export type AccionNavegador =
  | 'atras'
  | 'adelante'
  | 'recargar'
  /** El mismo botón de recargar con Mayús: se salta lo que quedó en caché. */
  | 'recargarSinCache'
  | 'parar'
  | 'fuera'
  | 'acercar'
  | 'alejar'
  | 'zoomNormal'
  | 'cerrar'

export interface PuenteNavegador {
  /**
   * Pone la página del hilo en `caja` (en píxeles de la interfaz), encima de todo; sin hilo, la esconde. Con `pantalla`,
   * la página mide eso y se encoge a la caja; sin ella, mide lo que la caja.
   */
  ver(
    hilo: string | null,
    caja?: { x: number; y: number; width: number; height: number },
    pantalla?: PantallaNavegador | null
  ): void
  ir(hilo: string, url: string): void
  hacer(hilo: string, accion: AccionNavegador): void
  /** Cada cambio de cualquier página. Devuelve con qué dejar de oír. */
  oir(cb: (e: EstadoNavegador) => void): () => void
  /** Una página pide abrir una dirección en otra pestaña. Devuelve con qué dejar de oír. No está en una ventana de antes. */
  oirPestana?(cb: (hilo: string, url: string) => void): () => void
  estados(): Promise<EstadoNavegador[]>
}
