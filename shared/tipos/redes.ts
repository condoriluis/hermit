import type { Dicho } from '../errores.ts'
import type { IdiomaPieza } from '../idioma.ts'

/** La tarjeta de un enlace pegado en el inicio (`server/enlaces.ts`). Sin título, se enseña solo el sitio, o nada. */
export interface Enlace {
  url: string
  sitio: string
  titulo?: string
  imagen?: string
  autor?: string
}

/** Las redes donde Hermit programa los videos verticales terminados (`server/redes/`). Cada una es un módulo. */
export type RedId = 'tiktok' | 'instagram' | 'facebook' | 'youtube'

/**
 * Una cuenta de una red que admite varias (hoy, TikTok: cada una con su sesión de navegador, su cola y su ritmo).
 * `id` es estable y va en cada `Publicacion.cuenta`; `nombre` es con quién está la sesión (`'@usuario'`, `null` si aún
 * no entra). `ritmo` es el suyo: si falta, vale el de la red (`datos.ritmo`).
 */
export interface Cuenta {
  id: string
  nombre: string | null
  ritmo?: Ritmo
  /** El ritmo de sus posts de texto (solo Facebook, que mezcla videos y posts): si falta, vale el de los videos. */
  ritmoPosts?: Ritmo
  /** Su foto de perfil, si la red la da (TikTok la trae de su passport). Es una URL que caduca: el sondeo la renueva. */
  foto?: string
}

/**
 * A dónde puede ir un video: una red conectada, y dentro de ella una cuenta si la red admite varias (TikTok). `cuenta`
 * es la `id` de `Red.cuentas`; sin ella, la red de una sola cuenta (Instagram). `nombre` es `'@usuario'`, para la interfaz.
 */
export interface DestinoRed {
  red: RedId
  cuenta?: string
  nombre?: string
}

/**
 * El ritmo de publicación: `porDia` videos cada `cadaDias` días (contados desde `inicio`, `'2026-10-27'`), el primero a
 * las `desde` (`'12:00'`) y cada uno `cadaMin` minutos después. Lo eliges en «Mis videos»; las cuentas, en `shared/ritmo.ts`.
 */
export interface Ritmo {
  porDia: number
  cadaDias: number
  inicio: string
  desde: string
  cadaMin: number
}

/** `GET /api/redes/ritmo` y `GET /api/youtube/ritmo`: el ritmo, y qué cambiaría «Pasar al ritmo nuevo». */
export interface EstadoRitmo {
  ritmo: Ritmo
  /** Con `?posts=1` (solo páginas de Facebook): este ritmo es el de los posts, no el de los videos. */
  posts?: boolean
  /** Hay una cuenta conectada: sin ella no hay nada que programar, y no se enseña. */
  conectada: boolean
  /** Las publicaciones que aún no salen y cambiarían de hora. */
  cambian: number
  /** Las que ya están en una red que no deja cambiar su hora (TikTok): se quedan como están. */
  fijas: number
}

/**
 * Una red en Opciones. `cuenta` es con quién está la sesión abierta, o `null` si falta conectarla. Con `token` se conecta
 * pegando un token de su API (Instagram); si no, iniciando sesión en la ventana de Edge.
 */
export interface Red {
  id: RedId
  nombre: string
  /** Con quién está la sesión de una red de una sola cuenta (Instagram). En las de varias, `cuentas`. */
  cuenta: string | null
  /** La foto de perfil de esa cuenta, si la red la da (Instagram). */
  foto?: string
  /** Las cuentas de una red que admite varias (TikTok), cada una con su sesión, su cola y su ritmo. */
  cuentas?: CuentaRed[]
  ritmo: Ritmo
  token: boolean
  /** Estaba conectada y la red cerró la sesión: lo de su cola espera a que se vuelva a conectar. */
  sinSesion?: boolean
  /** Conectándola en la app, fuiste a entrar con Google: eso va en una ventana de Edge, y la sesión pasa sola a la app. */
  enEdge?: boolean
  /** La página de la red para gestionar lo programado a mano (TikTok Studio), con su nombre para el botón. */
  pagina?: string
  /** Va por la nube (Instagram, Facebook) y aún no hay una: primero se monta en tu cuenta de Cloudflare. */
  sinNube?: boolean
  /** Falta la app de Meta para conectarla (Facebook): sus credenciales se ponen en la propia fila. */
  sinApp?: boolean
  /** Cuándo caduca su token (`Date.now()`), si la red lo dijo; y por qué falló la última renovación, si falló. */
  caduca?: number
  renovacion?: string
  renovacionDicho?: Dicho
}

/** Una cuenta de `Red.cuentas`: lo guardado más lo que se sabe ahora de su sesión. */
export interface CuentaRed extends Cuenta {
  /** Estaba conectada y la red cerró la sesión: lo de su cola espera a que se vuelva a conectar. */
  sinSesion?: boolean
  /** Se está entrando con ella en el navegador de la app (para mostrar su página). */
  iniciando?: boolean
  /** Entraste con Google en Edge para esta cuenta: eso va en una ventana de Edge, y la sesión pasa sola a la app. */
  enEdge?: boolean
}

/** Lo que cada estilo pide al publicar: los hashtags que van siempre (sin `#`). */
export interface RedesDelEstilo {
  tags: string[]
}

/**
 * El texto de un video antes de programarlo: lo escribe Claude (u OpenCode, sin Claude) y se puede cambiar. Si ninguno
 * pudo, va vacío para escribirlo a mano, y `aviso` dice por qué.
 */
export interface Borrador {
  ruta: string
  texto: string
  tags: string[]
  aviso?: string
  avisoDicho?: Dicho
  /** Los destinos a los que va (`DestinoRed` en llave: `'instagram'`, `'tiktok:c2'`); sin ella, a todos los conectados. */
  destinos?: string[]
}

/**
 * Un video en una red: en `cola` espera su turno; `programado` sale solo a la hora `cuando` (`'2026-10-12 16:00'`), y
 * `publicado` es que la red dijo que ya salió. `descartado` es que lo quitaste (de la cola, o tras fallar): «Programar los
 * que faltan» no lo vuelve a poner hasta que lo deshagas. `ref` es el nombre que le da Hermit antes del primer intento (en
 * Instagram, el del video en la nube de Hermit), para reintentarlo sin subirlo otra vez. `huella` identifica el contenido
 * del video (ver `huella()` en `server/disco.ts`). `captura` es lo que se veía en la página de la red cuando falló
 * (`data/redes/fallos/<captura>`).
 */
export interface Publicacion extends Borrador, Dicho {
  red: RedId
  /** La cuenta de la red a la que va (las `id` de `Red.cuentas`); sin ella, la única o la de antes. */
  cuenta?: string
  cardId?: string
  huella: string
  cuando?: string
  ref?: string
  /** Solo en YouTube: el idioma de la pieza al programarla, que se queda aunque su hilo se borre. Sin él, español. */
  idioma?: IdiomaPieza
  estado: 'cola' | 'subiendo' | 'programado' | 'publicado' | 'error' | 'descartado'
  /** Por qué falló; su `clave` y sus `datos`, al lado. */
  error?: string
  captura?: string
  t: number
}

/**
 * Las marcas de redes de unos videos: las rutas de los verticales y, por ruta, lo que ya se hizo con cada uno en cada red
 * (un video copiado en otra carpeta cuenta como el mismo). `redes` son las que tienen la sesión abierta. `otraVersion`:
 * los que se volvieron a exportar después de programar la versión de antes, que sigue en la red. `programados`: los que ya
 * están en todas las redes conectadas, cuyo archivo ya no hace falta. `calendario`: cómo va cada red conectada, día a día.
 */
export interface MarcasDeRedes {
  verticales: string[]
  /** Los videos cuadrados (1:1): solo pueden ir a Facebook, donde su feed los lucra; en TikTok e Instagram se verían con bandas. */
  cuadradas?: string[]
  publicaciones: Record<string, Publicacion[]>
  redes: RedId[]
  /** Los destinos a los que se puede programar: cada red conectada, y cada cuenta de las que admiten varias. */
  destinos: DestinoRed[]
  otraVersion: string[]
  programados: string[]
  calendario: CalendarioRed[]
  /** Hermit sube algo ahora por el navegador de las redes (TikTok): Mis videos lo enseña mientras tanto. */
  enNavegador?: boolean
  /** El hilo de esa página (`'redes'` la principal, `'redes:<cuenta>'` otra cuenta de TikTok). */
  hiloNavegador?: string
}

/**
 * Un post de Facebook escrito por el agente (la card «Publicación para Facebook») y aún no programado: espera en
 * «Mis publicaciones» como borrador, como un video espera en «Mis videos». `hilo` es la carpeta del hilo que lo
 * escribió: el agente lo actualiza al iterar (mismo `hilo` = mismo borrador).
 */
export interface BorradorFB {
  id: string
  hilo?: string
  titulo: string
  texto: string
  link?: string
  /** El `ref` de la imagen en la nube (`fb/fotos/`), si la hay. */
  foto?: string
  /** Cuándo se escribió (ms), para ordenar del más nuevo al más viejo. */
  creado: number
  /** Cuándo se eliminó a la papelera (ms), si está ahí. */
  eliminado?: number
}

/**
 * El calendario de una red, de hoy al último día con algo: los videos de cada día (`dia`, `'2026-10-12'`), cada uno con
 * su hora y cómo va, de los `porDia` del ritmo, y el primer hueco libre (`siguiente`, `'2026-10-16 16:00'`), donde va el
 * siguiente que programes.
 */
export interface CalendarioRed {
  red: RedId
  /** La cuenta de la red (las `id` de `Red.cuentas`); sin ella, la red de una sola cuenta. */
  cuenta?: string
  /** Cómo se llama esa cuenta (`'@usuario'`), para distinguirla en la interfaz. */
  nombre?: string
  /** Facebook mezcla videos y posts, cada uno con su ritmo: esta entrada es la de los posts, no la de los videos. */
  posts?: boolean
  porDia: number
  dias: { dia: string; videos: { cuando: string; estado: Publicacion['estado'] }[] }[]
  siguiente: string
}

/** `GET /api/redes/estilos/<id>`: sus ajustes y las marcas de redes de sus videos. */
export interface RedesEstilo extends MarcasDeRedes {
  ajustes: RedesDelEstilo
}

/**
 * Lo que pide atención en redes, para el aviso de la barra lateral: lo que falló, por estilo, las redes que perdieron la
 * sesión, y si `redes.json` está dañado. `sinVideo`: lo que falló o se reintenta en una red que guarda el video
 * (Instagram) y ya no está en el disco; no sale en la galería, así que se ve en Opciones → Redes.
 */
export interface AvisoRedes {
  fallos: { cardId: string; titulo: string; n: number }[]
  sinVideo: Publicacion[]
  sinSesion: DestinoRed[]
  roto?: string
}

/**
 * Cómo quedó lo que mandaste a programar, cuando ya no trabaja ninguna cola, por video: `bien`, ya en todas sus redes;
 * `fallaron`, en alguna; `esperan`, siguen en la cola (fuera del calendario de su red, o con su sesión cerrada).
 */
export interface TandaRedes {
  bien: number
  fallaron: number
  esperan: number
  redes: RedId[]
}
