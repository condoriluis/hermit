import type { MarcasDeRedes } from './redes.ts'

/** Un video terminado de un estilo. Con `sessionId`, el hilo que lo hizo; sin él, es de una carpeta de fuera. */
export interface VideoHecho {
  src: string
  titulo: string
  archivo: string
  /** La ruta completa del archivo, que es como lo conocen las redes. */
  ruta: string
  t: number
  sessionId?: string
  /** El estilo (la card) del que es. */
  cardId: string
  /** Si es vertical (TikTok, Instagram) u horizontal (YouTube); sin él, no se pudo leer. */
  vertical?: boolean
  /** La portada del episodio (`portada.png`/`.jpg`), si la tiene: la miniatura de YouTube en horizontal, el primer
   *  cuadro en vertical. La tarjeta la usa de poster antes que el primer cuadro del video. */
  portada?: string
  /** Un clic lo reproduce en grande, aunque tenga hilo: los videos de una imagen (`<nombre>-video.mp4`) no los armó
   *  el hilo de su carpeta —el de la imagen—, así que abrirlo no enseñaría este video. */
  preview?: boolean
  /** Es el video armado de clips (`clips/esc-*.mp4`): se puede recortar y unir a mano desde «Mis videos». */
  recortable?: boolean
}

/**
 * Un artículo terminado de una card que escribe artículos. `archivo` es lo que abre su hilo en el monitor (el artículo);
 * `portada`, la imagen de su tarjeta, si la tiene.
 */
export interface ArticuloHecho {
  titulo: string
  archivo: string
  ruta: string
  t: number
  sessionId?: string
  cardId: string
  portada?: string
  /** Si ya se envió al blog (`publicado.json`): su estado (DRAFT/PUBLISHED) y su URL pública si la hay. */
  publicado?: { estado?: string; url?: string }
}

/**
 * Una imagen terminada de una card que genera imágenes. `archivo` es su nombre dentro de la carpeta del hilo, que es lo
 * que abre su hilo en el monitor; `ruta`, la ruta completa, que es como la conocen las galerías.
 */
export interface ImagenHecha {
  titulo: string
  archivo: string
  ruta: string
  t: number
  sessionId?: string
  cardId: string
  /** Su tamaño real en píxeles, medido en el servidor: la tarjeta se dibuja con su proporción desde el primer cuadro. */
  ancho?: number
  alto?: number
  /** El prompt con que la generó su skill (del `lista.json` de su carpeta), para la ficha de «Mis imágenes». */
  prompt?: string
  /** Su video para las redes (`<nombre>-video.mp4`, junto a ella), si ya se pasó: aparece en «Mis videos». */
  video?: string
}

/**
 * Una presentación terminada de una card que las hace. `archivo` es lo que abre su hilo en el monitor (el guion en
 * Markdown); `portada`, la imagen de su tarjeta; `pptx` y `pdf`, los archivos exportados que se pueden abrir.
 */
export interface PresentacionHecha {
  titulo: string
  archivo: string
  ruta: string
  t: number
  sessionId?: string
  cardId: string
  portada?: string
  pptx?: string
  pdf?: string
}

/**
 * Una pieza terminada: lo que enseña la galería, sea del tipo que sea. El `tipo` sale del `produce` de su card y es lo
 * que elige cómo se dibuja su tarjeta.
 */
/**
 * Una publicación de Facebook terminada de una card que las programa (texto, foto o enlace, sin video). `archivo` es lo
 * que abre su hilo en el monitor (el texto de la publicación); `portada`, su imagen; `ref`, el nombre que le dio la
 * nube al programarla, para seguir su estado real en «Mis publicaciones».
 */
export interface PublicacionHecha {
  titulo: string
  texto: string
  archivo: string
  ruta: string
  t: number
  sessionId?: string
  cardId: string
  portada?: string
  /** El `ref` de la cola de la nube (`fb/posts/`): con él se sabe si ya salió, falló o sigue esperando. */
  ref?: string
  /** La página de Facebook a la que va (su id), por si hace falta mostrarla. */
  pagina?: string
  /** Cuándo sale (`Date.now()`), si ya se programó. */
  cuando?: number
}

export type Pieza =
  | ({ tipo: 'video' } & VideoHecho)
  | ({ tipo: 'articulo' } & ArticuloHecho)
  | ({ tipo: 'imagen' } & ImagenHecha)
  | ({ tipo: 'presentacion' } & PresentacionHecha)
  | ({ tipo: 'publicacion' } & PublicacionHecha)

/** El tipo de una pieza: lo que elige su tarjeta y la galería donde sale. */
export type TipoPieza = Pieza['tipo']

/**
 * `GET /api/piezas`, para las galerías («Mis videos», «Mis imágenes», «Mis artículos»): las piezas terminadas de todas
 * las cards, del más nuevo al más viejo, con las marcas de redes de los videos. Sin `redes` si no hay redes, o si su
 * archivo está dañado.
 */
export interface PiezasDeTodos {
  piezas: Pieza[]
  redes?: MarcasDeRedes
}

/** De las piezas, las de un tipo: lo que enseña cada galería («Mis videos», «Mis imágenes», «Mis artículos»). */
export const deTipo = <T extends TipoPieza>(piezas: Pieza[], tipo: T): Extract<Pieza, { tipo: T }>[] =>
  piezas.filter((p): p is Extract<Pieza, { tipo: T }> => p.tipo === tipo)

/**
 * La previa de la card de un estilo: un clip mudo de pocos segundos de su último video y su primer cuadro, o la última
 * imagen o portada de una card que genera imágenes o artículos.
 */
export type Previa = { tipo: 'video'; video: string; cuadro: string } | { tipo: 'imagen'; imagen: string }

/**
 * Dónde publica la card «Artículos» (`server/articulos.ts`, `data/articulos.json`): la API del blog del usuario y, si la
 * tiene, su Cloudinary para la portada. Cada quien pone la suya en Opciones → Artículos; los scripts de la skill la leen.
 */
export interface ArticulosConfig {
  /** La dirección de la API del blog (la de Blogi o una compatible), sin diagonal final. */
  apiUrl?: string
  /** La llave que la API pide, en el header `authHeader` (por defecto `x-api-key`). */
  apiKey?: string
  /** Cómo se llama el header de la llave: `x-api-key`, `Authorization`, `X-API-Key`… Por defecto `x-api-key`. */
  authHeader?: string
  /** Headers extra que la API pida además del de la llave, como objeto JSON: `{"X-Cuenta":"123"}`. */
  headers?: Record<string, string>
  /** La ruta donde la API recibe el artículo. Por defecto `/api/articles`. */
  endpoint?: string
  /** El verbo HTTP del envío: POST (por defecto), PUT o PATCH. */
  method?: 'POST' | 'PUT' | 'PATCH'
  /** La plantilla JSON del cuerpo con marcadores `{{campo}}`; vacía = el formato clásico. */
  plantilla?: string
  /** Dónde leer la respuesta de la API, rutas con puntos (`data.id`); vacías = `success`, `id`, `slug`. */
  respuesta?: { ok?: string; id?: string; slug?: string }
  /** Los valores que la API espera para borrador y publicado (marcador `{{estado}}`). */
  estados?: { borrador?: string; publicado?: string }
  /** Cloudinary, para subir la portada; sin ella el artículo sale sin imagen alojada. */
  cloudinary?: { cloudName?: string; apiKey?: string; apiSecret?: string; folder?: string }
  /** La categoría que llevan los artículos por defecto: número o slug, según la API. */
  categoryId?: number | string
  /** `DRAFT` (borrador) o `PUBLISHED` (en vivo), si el usuario no dice otra cosa. */
  status?: 'DRAFT' | 'PUBLISHED'
}
