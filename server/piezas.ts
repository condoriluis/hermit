import { existsSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { z } from 'zod'
import { familiaDe } from '../shared/elencos.ts'
import { errorDe, mensaje } from '../shared/errores.ts'
import {
  type Archivo,
  type ArticuloHecho,
  type Card,
  deTipo,
  type ImagenHecha,
  type MarcasDeRedes,
  type Pieza,
  type PiezasDeTodos,
  type PresentacionHecha,
  type Produce,
  type PublicacionHecha,
  type SessionMeta,
  type VideoHecho
} from '../shared/types.ts'
import {
  carpetaDeVideo,
  carpetasDe,
  esVertical,
  files,
  folderOf,
  one,
  seEscribe,
  suyaDe,
  terminados
} from './carpetas.ts'
import { aLaPapelera, huella } from './disco.ts'
import { cuerpo, falla, json, responderError } from './http.ts'
import {
  type Apartadero,
  deChats,
  limpiarNombre,
  type Nombres,
  PedidoNombre,
  PedidoToken
} from './papelera-imagenes.ts'
import { servir } from './servir.ts'
import type { Sessions } from './sessions.ts'
import { tamImagen } from './tamano-imagen.ts'
import {
  archivoDePista,
  CARPETA_MUSICA,
  imagenAVideo,
  imagenDe,
  MODOS_IMAGEN_VIDEO,
  pistasDeBiblioteca,
  ponerCategoria,
  previaMusica,
  previaPista,
  SEGUNDOS_VIDEO,
  segundosVideo,
  subirPista,
  videoListo
} from './video-de-imagen.ts'

/**
 * Las piezas terminadas de las cards (videos, artículos, imágenes, presentaciones y publicaciones), leídas de sus
 * carpetas, y las rutas de las galerías que las enseñan, las borran, las renombran y pasan una imagen a video.
 */

/** `POST /api/piezas/borrar`. */
const PedidoBorrar = z.object({ ruta: z.string().optional() })
/** `POST /api/piezas/nombre`: el nombre nuevo de una imagen de un chat. */
const PedidoNombreDeChat = PedidoNombre.extend({ ruta: z.string() })
/** `POST /api/musica/categoria`. */
const PedidoCategoria = z.object({ pista: z.string(), categoria: z.string() })
/** `POST /api/piezas/video`: «Pasar a video», con su música, su duración y su movimiento. */
const PedidoVideo = z.object({
  ruta: z.string().optional(),
  musica: z.boolean().optional(),
  pista: z.string().optional(),
  segundos: z.number().optional(),
  modo: z.number().optional(),
  volumen: z.number().optional()
})
/**
 * `GET /api/piezas`: las piezas terminadas de todas las cards, del más nuevo al más viejo, para las galerías («Mis
 * videos», «Mis imágenes», «Mis artículos»). El `tipo` de cada una sale del `produce` de su card. Van con las marcas de
 * redes de los videos (`marcas`, de `server/redes/`), sacadas de esa misma lista: el disco se recorre una vez, y `marcas`
 * solo ve los videos. Una pieza que sale en dos cards (una card duplicada mira las mismas carpetas) va una vez, con la
 * primera. `GET /api/piezas/archivo?ruta=…` sirve su archivo (el video, la portada de un artículo, una imagen), en
 * pequeño si se pide `&cuadro` (video), `&previa` (una foto con su proporción real) o `&mini` (imagen recortada).
 * `POST /api/piezas/borrar` manda una a la Papelera.
 * `GET /api/cards/<id>/videos`: los videos terminados de un estilo, con los de sus elencos, para la galería de su card. Devuelve si atendió la
 * petición.
 */
export async function piezasApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  sessions: Sessions,
  cards: Card[],
  marcas?: (videos: VideoHecho[]) => Promise<MarcasDeRedes | undefined>,
  cuadro?: (video: string) => Promise<string>,
  miniatura?: (imagen: string) => Promise<string>,
  previa?: (imagen: string) => Promise<string>,
  imagenes: { apartadas: Apartadero; nombres: Nombres } = deChats,
  /** Dónde escribe Hermit ahora mismo sin agente (`server/index.ts`): de ahí no se borra nada. */
  escribiendo: () => string[] = () => []
): Promise<boolean> {
  if (url.pathname === '/api/piezas' && req.method === 'GET') {
    const porRuta = new Map<string, Pieza>()
    for (const c of cards)
      for (const p of await porPartes(recorrerPiezas(c, sessions))) if (!porRuta.has(p.ruta)) porRuta.set(p.ruta, p)
    // Los nombres, al final: mientras se recorría el disco se pudo renombrar una.
    const nombres = imagenes.nombres.todos()
    const piezas = [...porRuta.values()]
      .map((p) => (p.tipo === 'imagen' && nombres[p.ruta] ? { ...p, titulo: nombres[p.ruta] } : p))
      .sort((a, b) => b.t - a.t)
    return json(res, 200, { piezas, redes: await marcas?.(deTipo(piezas, 'video')) } satisfies PiezasDeTodos)
  }
  // Sirve el archivo de una pieza, pero solo si está dentro de las carpetas de una card que produce: no se sirve
  // cualquier ruta del disco.
  if (url.pathname === '/api/piezas/archivo' && req.method === 'GET') {
    const file = resolve(url.searchParams.get('ruta') ?? '')
    if (!enPiezas(cards, file)) return responderError(res, falla(403, 'galerias', 'fueraDePiezas'))
    // `&cuadro`: el primer cuadro de un video, en pequeño, para su tarjeta (`server/miniaturas.ts`). Si FFmpeg falla, no
    // hay imagen y la tarjeta se ve al reproducirlo.
    // Estas piezas las reescribe el render (`out/*.mp4`, `edicion.json`…): `no-cache` las revalida por etag en cada
    // carga —304 si no cambiaron, el archivo nuevo si sí—; con `immutable` el navegador serviría el render viejo.
    const nocache = 'no-cache'
    if (url.searchParams.has('cuadro') && cuadro) return servir(req, res, await cuadro(file).catch(() => ''), nocache)
    // `&previa`: una imagen entera y con su proporción, en pequeño, para su tarjeta: las portadas de las galerías y las
    // fotos de los posts. Si FFmpeg falla, va la original.
    if (url.searchParams.has('previa') && previa) return servir(req, res, await previa(file).catch(() => file), nocache)
    // `&mini`: la portada de una publicación, recortada 4:3 y en WebP. Una foto de celular tarda segundos en bajar y
    // decodificar entera para un cuadro de 300 px; la miniatura se hace una vez y la tarjeta abre al instante.
    if (url.searchParams.has('mini') && miniatura)
      return servir(req, res, await miniatura(file).catch(() => file), nocache)
    return servir(req, res, file, nocache)
  }
  // El ✕ de una pieza terminada: su archivo va a la Papelera; lo demás de su carpeta se queda. No si un agente o
  // Hermit sin él trabajan en ella, ni, en un video, si espera en la cola de una red (fallaría sin archivo): ahí se
  // descarta antes. Una imagen no va directa: se aparta para «Deshacer» (`server/papelera-imagenes.ts`) y su video, si lo tiene, se queda en «Mis videos».
  if (url.pathname === '/api/piezas/borrar' && req.method === 'POST') {
    const { ruta = '' } = await cuerpo(req, PedidoBorrar)
    const pieza = cards.flatMap((c) => piezasDe(c, sessions)).find((p) => p.ruta === ruta)
    if (!pieza) return responderError(res, falla(404, 'galerias', 'piezaNoEsta'))
    // Lo único que se espera va antes de mirar quién trabaja: así nada empieza entre medias.
    const ps = pieza.tipo === 'video' ? ((await marcas?.([pieza]))?.publicaciones[ruta] ?? []) : []
    if (trabajaEnPieza(cards, sessions, ruta)) return responderError(res, falla(409, 'galerias', 'agenteTrabaja'))
    if (seEscribe(carpetaDeVideo(ruta), escribiendo())) return responderError(res, falla(409, 'galerias', 'noSeBorro'))
    if (pieza.tipo === 'imagen') {
      const raiz = cards.find((c) => c.id === pieza.cardId)?.cwd ?? dirname(ruta)
      try {
        const token = imagenes.apartadas.apartar(raiz, [ruta], () => imagenes.nombres.quitar(ruta))
        return json(res, 200, { ok: true, deshacer: token })
      } catch {
        return responderError(res, falla(409, 'galerias', 'imagenEnUso'))
      }
    }
    if (ps.some((p) => p.estado === 'cola' || p.estado === 'subiendo'))
      return responderError(res, falla(409, 'galerias', 'enCola'))
    if ((await aLaPapelera([ruta])).length) return responderError(res, falla(409, 'galerias', 'enUso'))
    // El contexto y la copia de la imagen de un video del estudio (`videosExtra`, p. ej. `data/imagenes/videos/<slug>/`)
    // se van con él: son suyos, no piezas aparte.
    const dir = dirname(ruta)
    const base = basename(ruta).replace(/-video\.mp4$/i, '')
    if (
      /\.mp4$/i.test(ruta) &&
      cards.some((c) => c.videosExtra && (dir === c.videosExtra || dir.startsWith(c.videosExtra + sep)))
    ) {
      const suyos = [join(dir, `${base}.txt`), join(dir, `${base}.jpg`)].filter((f) => existsSync(f))
      if (suyos.length) await aLaPapelera(suyos)
    }
    return json(res, 200, { ok: true })
  }
  // «Deshacer» de una imagen apartada: vuelve a su sitio, igual que estaba. 410 si ya se fue a la papelera.
  if (url.pathname === '/api/piezas/deshacer' && req.method === 'POST') {
    const { token } = await cuerpo(req, PedidoToken)
    try {
      if (!imagenes.apartadas.devolver(token)) return responderError(res, falla(410, 'galerias', 'yaEnPapelera'))
    } catch (err) {
      return json(res, 409, errorDe(err))
    }
    return json(res, 200, { ok: true })
  }
  // El aviso venció o la página se fue: lo apartado va ya a la papelera del sistema.
  if (url.pathname === '/api/piezas/soltar' && req.method === 'POST') {
    await imagenes.apartadas.soltar((await cuerpo(req, PedidoToken)).token)
    return json(res, 200, { ok: true })
  }
  // Renombrar una imagen de un chat: solo el nombre que se enseña (`data/imagenes-nombres.json`), nunca el archivo.
  if (url.pathname === '/api/piezas/nombre' && req.method === 'POST') {
    const d = await cuerpo(req, PedidoNombreDeChat)
    const nombre = limpiarNombre(d.nombre)
    if (typeof nombre !== 'string') return json(res, 400, nombre)
    if (!imagenPieza(cards, sessions, d.ruta)) return responderError(res, falla(404, 'galerias', 'imagenNoEsta'))
    imagenes.nombres.poner(d.ruta, nombre)
    return json(res, 200, { ok: true, nombre })
  }
  // La biblioteca de música de `data/musica/` para «Pasar a video»: la lista, y la previa de una pista recortada a
  // los segundos elegidos (lo que sonaría en el video).
  if (url.pathname === '/api/musica' && req.method === 'GET')
    return json(res, 200, { pistas: await pistasDeBiblioteca(), carpeta: CARPETA_MUSICA })
  if (url.pathname === '/api/musica/previa' && req.method === 'GET') {
    const wav = await previaPista(url.searchParams.get('pista') ?? '', Number(url.searchParams.get('seg') ?? '')).catch(
      () => undefined
    )
    if (!wav) return responderError(res, falla(404, 'galerias', 'pistaNoEsta'))
    return servir(req, res, wav, 'no-cache')
  }
  // El archivo entero de una pista, para la página «Música».
  if (url.pathname === '/api/musica/sonido' && req.method === 'GET') {
    const ruta = archivoDePista(url.searchParams.get('pista') ?? '')
    if (!ruta) return responderError(res, falla(404, 'galerias', 'pistaNoEsta'))
    return servir(req, res, ruta, 'no-cache')
  }
  // «Añadir música» en Opciones → Música: el archivo (cuerpo crudo, como `/api/upload`) cae en `data/musica/`.
  if (url.pathname === '/api/musica/subir' && req.method === 'POST') {
    const guardada = await subirPista(req, url.searchParams.get('name') ?? '')
    if (!guardada) return responderError(res, falla(400, 'exportar', 'pistaNoVale'))
    return json(res, 200, { ok: true, pista: guardada })
  }
  // La categoría de una pista en Opciones → Música (`data/musica/categorias.json`).
  if (url.pathname === '/api/musica/categoria' && req.method === 'POST') {
    const { pista, categoria } = await cuerpo(req, PedidoCategoria)
    if (!ponerCategoria(pista, categoria)) return responderError(res, falla(404, 'galerias', 'pistaNoEsta'))
    return json(res, 200, { ok: true })
  }
  // La música que sonaría en el video de esa imagen, para escucharla antes de «Pasar a video».
  if (url.pathname === '/api/piezas/musica' && req.method === 'GET') {
    const ruta = url.searchParams.get('ruta') ?? ''
    if (!imagenPieza(cards, sessions, ruta)) return responderError(res, falla(404, 'galerias', 'imagenNoEsta'))
    const seg = url.searchParams.get('seg')
    const wav = await previaMusica(ruta, seg === null ? undefined : Number(seg)).catch(() => undefined)
    if (!wav) return responderError(res, falla(404, 'galerias', 'sinMusica'))
    return servir(req, res, wav, 'no-cache')
  }
  // «Pasar a video» en «Mis imágenes»: la imagen se convierte en `<nombre>-video.mp4` (de 5 a 20 s, 6 por defecto,
  // acercamiento suave), que entra en «Mis videos» y se programa en las redes como cualquier video. Se rehace si ya
  // había uno. `musica: false` lo saca sin sonido; `segundos` elige la duración.
  if (url.pathname === '/api/piezas/video' && req.method === 'POST') {
    const { ruta = '', musica, pista, segundos, modo, volumen } = await cuerpo(req, PedidoVideo)
    if (!imagenPieza(cards, sessions, ruta)) return responderError(res, falla(404, 'galerias', 'imagenNoEsta'))
    if (
      segundos !== undefined &&
      (!Number.isFinite(segundos) || segundos < SEGUNDOS_VIDEO.min || segundos > SEGUNDOS_VIDEO.max)
    ) {
      return responderError(res, falla(400, 'galerias', 'duracion', SEGUNDOS_VIDEO.min, SEGUNDOS_VIDEO.max))
    }
    if (modo !== undefined && (!Number.isInteger(modo) || modo < 0 || modo >= MODOS_IMAGEN_VIDEO.length)) {
      return responderError(res, falla(400, 'galerias', 'movimientoNoExiste'))
    }
    if (volumen !== undefined && (!Number.isFinite(volumen) || volumen < 0 || volumen > 100)) {
      return responderError(res, falla(400, 'galerias', 'volumen'))
    }
    try {
      return json(res, 200, {
        ok: true,
        video: await imagenAVideo(ruta, undefined, {
          conMusica: musica !== false,
          pista,
          segundos: segundosVideo(segundos),
          modo,
          volumen
        })
      })
    } catch (err) {
      return responderError(res, falla(500, 'galerias', 'noPasoAVideo', mensaje(err)))
    }
  }
  const m = /^\/api\/cards\/([\w-]+)\/videos$/.exec(url.pathname)
  if (!m || req.method !== 'GET') return false
  const card = cards.find((c) => c.id === m[1])
  if (!card) return responderError(res, falla(404, 'galerias', 'noExiste'))
  const videos: VideoHecho[] = []
  for (const c of familiaDe(cards, card)) videos.push(...(await videosPorPartes(c, sessions)))
  return json(
    res,
    200,
    videos.sort((a, b) => b.t - a.t)
  )
}

/**
 * Cómo se listan las piezas terminadas de una card, según lo que produzca (`produce`). Añadir un tipo es añadir su línea;
 * un `produce` que todavía no tiene lista no aporta piezas.
 */
const LISTAS: Partial<Record<Produce, (card: Card, sessions: Sessions) => Generator<void, Pieza[]>>> = {
  *video(card, sessions) {
    return (yield* recorrerVideos(card, sessions)).map((v) => ({ ...v, tipo: 'video' }))
  },
  *articulo(card, sessions) {
    return (yield* recorrerArticulos(card, sessions)).map((a) => ({ ...a, tipo: 'articulo' }))
  },
  *imagen(card, sessions) {
    return [
      ...(yield* recorrerImagenes(card, sessions)).map((i) => ({ ...i, tipo: 'imagen' as const })),
      // Sus videos para las redes (`<nombre>-video.mp4`): piezas de video, para «Mis videos» y sus marcas.
      ...(yield* recorrerVideos(card, sessions)).map((v) => ({ ...v, tipo: 'video' as const }))
    ]
  },
  *presentacion(card, sessions) {
    return (yield* recorrerPresentaciones(card, sessions)).map((p) => ({ ...p, tipo: 'presentacion' }))
  },
  *publicacion(card, sessions) {
    return (yield* recorrerPublicaciones(card, sessions)).map((p) => ({ ...p, tipo: 'publicacion' }))
  }
}

/** Las piezas terminadas de una card, sea del tipo que sea. Una card sin `produce` es una herramienta: no enseña nada. */
export const piezasDe = (card: Card, sessions: Sessions): Pieza[] => deUnaVez(recorrerPiezas(card, sessions))

/** El recorrido de `piezasDe`, con las paradas del de su tipo. */
function* recorrerPiezas(card: Card, sessions: Sessions): Generator<void, Pieza[]> {
  const lista = card.produce && LISTAS[card.produce]
  return lista ? yield* lista(card, sessions) : []
}

/**
 * La imagen terminada con esa ruta, si sigue en la galería: lo único del disco que se puede adjuntar a un hilo desde
 * «Mis imágenes» (`POST /api/piezas/adjuntar`). Al ser pieza, su carpeta ya pasó el mismo candado que `/archivo`.
 * Si se renombró, lleva su nombre nuevo, como en la galería.
 */
export function imagenPieza(
  cards: Card[],
  sessions: Sessions,
  ruta: string,
  nombres: Nombres = deChats.nombres
): ImagenHecha | undefined {
  const p = cards.flatMap((c) => piezasDe(c, sessions)).find((x) => x.tipo === 'imagen' && x.ruta === ruta)
  return p?.tipo === 'imagen' ? { ...p, titulo: nombres.de(ruta) || p.titulo } : undefined
}

/** Si el archivo está dentro de las carpetas de una card que produce piezas (o de sus `videosExtra`): lo único que se
 *  sirve y se borra. */
export function enPiezas(cards: Card[], file: string): boolean {
  return cards.some(
    (c) =>
      !!c.produce && [...carpetasDe(c), ...(c.videosExtra ? [c.videosExtra] : [])].some((f) => file.startsWith(f + sep))
  )
}

/** Si un agente trabaja en la carpeta del archivo: hasta que termine, no se borra. */
export function trabajaEnPieza(cards: Card[], sessions: Sessions, ruta: string): boolean {
  const productoras = new Set(cards.filter((c) => c.produce).map((c) => c.id))
  return sessions.list().some((s) => {
    const rel = relative(resolve(folderOf(s)), ruta)
    return (
      productoras.has(s.cardId) && (s.running || !!s.background?.length) && !rel.startsWith('..') && !isAbsolute(rel)
    )
  })
}

/** Los videos terminados de un estilo, del más nuevo al más viejo. También los usan las redes (`server/redes/`). */
export const videosDe = (card: Card, sessions: Sessions): VideoHecho[] => deUnaVez(recorrerVideos(card, sessions))

/** Un recorrido entero, sin parar. */
function deUnaVez<T>(pasos: Generator<void, T>): T {
  for (;;) {
    const paso = pasos.next()
    if (paso.done) return paso.value
  }
}

/** Lo que se trabaja seguido, en ms, antes de dejar que el servidor atienda lo demás. */
const SEGUIDO = 10

/**
 * El mismo recorrido, sin detener el servidor: en cada parada, si ya trabajó `SEGUIDO`, deja pasar lo demás. Entre una y
 * otra puede cambiar un hilo o irse un archivo: cada paso mira el disco en su momento, y lo que ya no está no sale.
 */
async function porPartes<T>(pasos: Generator<void, T>): Promise<T> {
  for (;;) {
    await new Promise((sigue) => setImmediate(sigue))
    const desde = performance.now()
    do {
      const paso = pasos.next()
      if (paso.done) return paso.value
    } while (performance.now() - desde < SEGUIDO)
  }
}

/**
 * Los mismos videos, sin detener el servidor: la primera vez se lee un trozo de cada uno para su huella, y con cientos
 * eso es más de un segundo. Lo que queda leído lo aprovecha `videosDe`.
 */
export const videosPorPartes = (card: Card, sessions: Sessions): Promise<VideoHecho[]> =>
  porPartes(recorrerVideos(card, sessions))

/** El recorrido de `videosDe`, con una parada por carpeta y por video. */
function* recorrerVideos(card: Card, sessions: Sessions): Generator<void, VideoHecho[]> {
  // La carpeta de cada hilo sale de su meta. Si dos hilos tienen la misma (uno siguió el episodio de otro), sus videos
  // son del que la hizo, el primero.
  const hilos = new Map<string, SessionMeta>()
  for (const meta of sessions.list().filter((s) => s.cardId === card.id && suyaDe(s))) {
    const folder = resolve(folderOf(meta))
    if ((hilos.get(folder)?.createdAt ?? Infinity) > meta.createdAt) hilos.set(folder, meta)
  }
  // El mismo video copiado en dos carpetas (un episodio rehecho con otro modelo) sale una vez: se reconoce por su
  // contenido, como en las redes. Por el tamaño no: dos videos distintos pueden pesar lo mismo, y uno no salía.
  const vistos = new Set<string>()
  const videos: VideoHecho[] = []
  for (const folder of carpetasDe(card)) {
    yield
    const hilo = hilos.get(folder)
    // Los videos de clips (`clips/esc-*.mp4`) se recortan a mano desde «Mis videos» (`/api/recortes`).
    const recortable = !!card.clips && existsSync(join(folder, 'clips'))
    for (const a of terminados(card, folder)) {
      yield
      const file = join(folder, a.ruta)
      const h = huella(file)
      if (!h || vistos.has(h)) continue
      vistos.add(h)
      // La portada de un proyecto de varios videos (los clips de `out/redes/`): `portada/<nombre del mp4>` antes
      // que la compartida de la raíz, como manda PORTADA.md para piezas múltiples.
      const stem = basename(a.ruta).replace(/\.[^.]+$/, '')
      const portada =
        one(folder, `portada/${stem}.png`) ??
        one(folder, `portada/${stem}.jpg`) ??
        one(folder, 'portada.png') ??
        one(folder, 'portada.jpg')
      videos.push({
        src: `/api/piezas/archivo?ruta=${encodeURIComponent(file)}&t=${Math.round(a.t)}`,
        titulo: hilo?.title ?? basename(folder),
        archivo: a.ruta,
        ruta: file,
        t: a.t,
        sessionId: hilo?.id,
        cardId: card.id,
        vertical: esVertical(file),
        portada: portada ? join(folder, portada.ruta) : undefined,
        recortable
      })
    }
  }
  // Las imágenes pasadas a video para las redes (`<nombre>-video.mp4`, `server/video-de-imagen.ts`): se publican y se
  // programan como videos, con su imagen de portada. Si la imagen se regeneró después, el video es de la versión vieja
  // y no cuenta hasta volver a pasarlo; si ya no está, el video queda como pieza propia.
  if (card.produce === 'imagen') {
    // Las de las carpetas de sus hilos, y las de `videosExtra` (las imágenes del estudio de Imágenes, en
    // `data/imagenes/videos/<slug>/`: ahí el `**/` baja a la carpeta de cada una).
    const donde = [
      ...carpetasDe(card).map((dir) => ({ dir, patron: '*-video.mp4' })),
      ...(card.videosExtra ? [{ dir: card.videosExtra, patron: '**/*-video.mp4' }] : [])
    ]
    for (const { dir: folder, patron } of donde) {
      yield
      const hilo = hilos.get(folder)
      for (const a of files(folder, patron)) {
        yield
        const file = join(folder, a.ruta)
        const imagen = imagenDe(file)
        if (imagen && (statSync(imagen, { throwIfNoEntry: false })?.mtimeMs ?? 0) > a.t) continue
        const h = huella(file)
        if (!h || vistos.has(h)) continue
        vistos.add(h)
        videos.push({
          src: `/api/piezas/archivo?ruta=${encodeURIComponent(file)}&t=${Math.round(a.t)}`,
          titulo: hilo?.title ?? basename(file, extname(file)).replace(/-video$/i, ''),
          archivo: a.ruta,
          ruta: file,
          t: a.t,
          sessionId: hilo?.id,
          cardId: card.id,
          vertical: esVertical(file),
          portada: imagen ?? undefined,
          // Su hilo es el de la imagen, no el de un video: un clic lo enseña en grande.
          preview: true
        })
      }
    }
  }
  return videos.sort((a, b) => b.t - a.t)
}

/** El título de un artículo, el de su `articulo.json`; `undefined` si no está o no se pudo leer. */
function tituloDeArticulo(file: string): string | undefined {
  try {
    const { title } = JSON.parse(readFileSync(file, 'utf8')) as { title?: string }
    return title?.trim() || undefined
  } catch {
    return undefined
  }
}

/**
 * Los artículos terminados de una card que escribe artículos, del más nuevo al más viejo. Cada pieza es su carpeta (ahí
 * viven el artículo, su portada y lo publicado): `archivo` es el artículo, que es lo que su hilo abre en el monitor, y
 * `portada`, su imagen. Sirve para las tres galerías y para el borrado, que manda la carpeta entera a la Papelera.
 */
export const articulosDe = (card: Card, sessions: Sessions): ArticuloHecho[] =>
  deUnaVez(recorrerArticulos(card, sessions))

/** El recorrido de `articulosDe`, con una parada por carpeta. */
function* recorrerArticulos(card: Card, sessions: Sessions): Generator<void, ArticuloHecho[]> {
  // La carpeta de cada hilo sale de su meta, igual que en `videosDe`.
  const hilos = new Map<string, SessionMeta>()
  for (const meta of sessions.list().filter((s) => s.cardId === card.id && suyaDe(s))) {
    const folder = resolve(folderOf(meta))
    if ((hilos.get(folder)?.createdAt ?? Infinity) > meta.createdAt) hilos.set(folder, meta)
  }
  const articulos: ArticuloHecho[] = []
  for (const folder of carpetasDe(card)) {
    yield
    // El `articulo.md` es el que se lee en el monitor; el `articulo.json`, el que trae el título. Cualquiera de los dos
    // da el artículo por terminado.
    const json = one(folder, 'articulo.json')
    const articulo = one(folder, 'articulo.md') ?? json
    if (!articulo) continue
    const portada = one(folder, 'portada.png')
    const registro = one(folder, 'publicado.json')
    articulos.push({
      titulo: (json && tituloDeArticulo(join(folder, json.ruta))) ?? basename(folder),
      archivo: articulo.ruta,
      ruta: folder,
      t: articulo.t,
      sessionId: hilos.get(folder)?.id,
      cardId: card.id,
      portada: portada ? join(folder, portada.ruta) : undefined,
      publicado: registro ? publicadoDe(join(folder, registro.ruta)) : undefined
    })
  }
  return articulos.sort((a, b) => b.t - a.t)
}

/** Lo que `publicar.mjs` deja en `publicado.json` tras enviar el artículo: estado y URL, si los trae. */
function publicadoDe(file: string): { estado?: string; url?: string } | undefined {
  try {
    const { estado, status, url } = JSON.parse(readFileSync(file, 'utf8')) as {
      estado?: string
      status?: string
      url?: string
    }
    // `estado` es la intención (DRAFT/PUBLISHED); en los `publicado.json` viejos solo está `status`, que con la
    // config clásica vale lo mismo.
    const e = estado ?? status
    return {
      estado: e === 'PUBLISHED' || e === 'DRAFT' ? e : undefined,
      url: typeof url === 'string' && url.startsWith('http') ? url : undefined
    }
  } catch {
    // El archivo existe: el artículo se envió aunque no se pueda leer el detalle.
    return {}
  }
}

/** El título de una presentación, el de su `presentacion.json`; `undefined` si no está o no se pudo leer. */
function tituloDePresentacion(file: string): string | undefined {
  try {
    const { titulo, title } = JSON.parse(readFileSync(file, 'utf8')) as { titulo?: string; title?: string }
    return (titulo ?? title)?.trim() || undefined
  } catch {
    return undefined
  }
}

/**
 * Las presentaciones terminadas de una card que las hace, de la más nueva a la más vieja. Cada pieza es su carpeta
 * (ahí viven el guion, las imágenes, el `presentacion.json` y los exportados): `archivo` es el guion en Markdown, que
 * es lo que su hilo abre en el monitor; `pptx` y `pdf`, los archivos exportados. Sirve para «Mis presentaciones» y
 * para el borrado, que manda la carpeta entera a la Papelera.
 */
export const presentacionesDe = (card: Card, sessions: Sessions): PresentacionHecha[] =>
  deUnaVez(recorrerPresentaciones(card, sessions))

/** El recorrido de `presentacionesDe`, con una parada por carpeta. */
function* recorrerPresentaciones(card: Card, sessions: Sessions): Generator<void, PresentacionHecha[]> {
  // La carpeta de cada hilo sale de su meta, igual que en `videosDe` y `articulosDe`.
  const hilos = new Map<string, SessionMeta>()
  for (const meta of sessions.list().filter((s) => s.cardId === card.id && suyaDe(s))) {
    const folder = resolve(folderOf(meta))
    if ((hilos.get(folder)?.createdAt ?? Infinity) > meta.createdAt) hilos.set(folder, meta)
  }
  const presentaciones: PresentacionHecha[] = []
  for (const folder of carpetasDe(card)) {
    yield
    // La pieza existe cuando el agente ya escribió el contenido (`presentacion.json` o el guion) o exportó el archivo.
    const datos = one(folder, 'presentacion.json')
    const guion = one(folder, 'diapositivas.md')
    const pptx = one(folder, 'presentacion.pptx')
    const pdf = one(folder, 'presentacion.pdf')
    if (!datos && !guion && !pptx && !pdf) continue
    const articulo = guion ?? datos
    if (!articulo) continue
    const portada = one(folder, 'portada.png')
    presentaciones.push({
      titulo: (datos && tituloDePresentacion(join(folder, datos.ruta))) ?? hilos.get(folder)?.title ?? basename(folder),
      archivo: articulo.ruta,
      ruta: folder,
      t: (pptx ?? pdf ?? articulo).t,
      sessionId: hilos.get(folder)?.id,
      cardId: card.id,
      portada: portada ? join(folder, portada.ruta) : undefined,
      pptx: pptx ? join(folder, pptx.ruta) : undefined,
      pdf: pdf ? join(folder, pdf.ruta) : undefined
    })
  }
  return presentaciones.sort((a, b) => b.t - a.t)
}

/**
 * Las publicaciones de Facebook terminadas de una card que las programa, de la más nueva a la más vieja. Cada pieza es
 * su carpeta (ahí viven el texto, su imagen y lo programado): `archivo` es el `publicacion.md`, que es lo que su hilo
 * abre en el monitor, y `portada`, su imagen. Del `publicacion.json` salen el `ref` de la cola de la nube, la página
 * y la hora: «Mis publicaciones» sigue su estado real con ellos.
 */
export const publicacionesDe = (card: Card, sessions: Sessions): PublicacionHecha[] =>
  deUnaVez(recorrerPublicaciones(card, sessions))

/** El recorrido de `publicacionesDe`, con una parada por carpeta. */
function* recorrerPublicaciones(card: Card, sessions: Sessions): Generator<void, PublicacionHecha[]> {
  // La carpeta de cada hilo sale de su meta, igual que en `videosDe` y `articulosDe`.
  const hilos = new Map<string, SessionMeta>()
  for (const meta of sessions.list().filter((s) => s.cardId === card.id && suyaDe(s))) {
    const folder = resolve(folderOf(meta))
    if ((hilos.get(folder)?.createdAt ?? Infinity) > meta.createdAt) hilos.set(folder, meta)
  }
  const publicaciones: PublicacionHecha[] = []
  for (const folder of carpetasDe(card)) {
    yield
    // El `publicacion.md` es el texto que abre el monitor; el `publicacion.json`, sus datos (texto, página, hora, ref).
    const json = one(folder, 'publicacion.json')
    const publicacion = one(folder, 'publicacion.md') ?? json
    if (!publicacion) continue
    let meta: { titulo?: string; texto?: string; ref?: string; pagina?: string; cuando?: string | number } = {}
    if (json) {
      try {
        meta = JSON.parse(readFileSync(join(folder, json.ruta), 'utf8'))
      } catch {
        // Sin json legible la pieza va con lo que hay: título de la carpeta y sin datos de la cola.
      }
    }
    // Solo crea pieza si está programada (tiene ref en la cola de la nube). Los borradores solo se ven en Mis publicaciones vía el endpoint de borradores.
    if (!meta.ref) continue
    const cuando = typeof meta.cuando === 'number' ? meta.cuando : Date.parse(meta.cuando ?? '')
    const portada = one(folder, 'portada.png')
    publicaciones.push({
      titulo: meta.titulo?.trim() || hilos.get(folder)?.title || basename(folder),
      texto: meta.texto?.trim() || '',
      archivo: publicacion.ruta,
      ruta: folder,
      t: publicacion.t,
      sessionId: hilos.get(folder)?.id,
      cardId: card.id,
      portada: portada ? join(folder, portada.ruta) : undefined,
      ref: meta.ref,
      ...(meta.pagina ? { pagina: meta.pagina } : {}),
      ...(Number.isFinite(cuando) ? { cuando } : {})
    })
  }
  return publicaciones.sort((a, b) => b.t - a.t)
}

/** Los archivos que son una imagen terminada: PNG, JPEG o WebP. Las que empiezan por `_` son a medias, como los videos. */
const ES_IMAGEN = /\.(png|jpe?g|webp)$/i

/**
 * Las imágenes terminadas de una card que genera imágenes, de la más nueva a la más vieja. Cada pieza es una imagen (su
 * archivo), no su carpeta: el ✕ manda solo esa imagen a la Papelera y lo demás de su carpeta se queda. Sirve para «Mis
 * imágenes», la previa de su card y el borrado.
 */
export const imagenesDe = (card: Card, sessions: Sessions): ImagenHecha[] => deUnaVez(recorrerImagenes(card, sessions))

/** El recorrido de `imagenesDe`, con una parada por carpeta y por imagen. */
function* recorrerImagenes(card: Card, sessions: Sessions): Generator<void, ImagenHecha[]> {
  // La carpeta de cada hilo sale de su meta, igual que en `videosDe` y `articulosDe`.
  const hilos = new Map<string, SessionMeta>()
  for (const meta of sessions.list().filter((s) => s.cardId === card.id && suyaDe(s))) {
    const folder = resolve(folderOf(meta))
    if ((hilos.get(folder)?.createdAt ?? Infinity) > meta.createdAt) hilos.set(folder, meta)
  }
  const imagenes: ImagenHecha[] = []
  for (const folder of carpetasDe(card)) {
    yield
    // El `lista.json` del cierre de la skill `imagenes` trae el prompt de cada imagen: es lo que enseña su ficha.
    const prompts = new Map<string, string>()
    try {
      const lista = JSON.parse(readFileSync(join(folder, 'lista.json'), 'utf8').replace(/^\uFEFF/, '')) as {
        imagenes?: { archivo?: string; prompt?: string }[]
      }
      for (const i of lista.imagenes ?? []) if (i.archivo && i.prompt) prompts.set(basename(i.archivo), i.prompt)
    } catch {
      // Sin lista.json no hay prompts que enseñar.
    }
    for (const a of files(folder, '*')) {
      if (!ES_IMAGEN.test(a.ruta) || basename(a.ruta).startsWith('_')) continue
      yield
      const ruta = join(folder, a.ruta)
      // Se pudo borrar en la pausa.
      if (!existsSync(ruta)) continue
      const tam = tamImagen(ruta)
      imagenes.push({
        titulo: hilos.get(folder)?.title ?? basename(a.ruta, extname(a.ruta)),
        archivo: a.ruta,
        ruta,
        t: a.t,
        sessionId: hilos.get(folder)?.id,
        cardId: card.id,
        ancho: tam?.ancho,
        alto: tam?.alto,
        prompt: prompts.get(basename(a.ruta)),
        video: videoListo(ruta)
      })
    }
  }
  return imagenes.sort((a, b) => b.t - a.t)
}

/** El video terminado más nuevo de un estilo, sin mirar sus hilos: es el que enseña su card (`server/previas.ts`). */
export function ultimoVideo(card: Card): Archivo | undefined {
  let ultimo: Archivo | undefined
  for (const folder of carpetasDe(card))
    for (const a of terminados(card, folder))
      if (!ultimo || a.t > ultimo.t) ultimo = { ruta: join(folder, a.ruta), t: a.t }
  return ultimo
}
