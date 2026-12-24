import { spawn } from 'node:child_process'
import { mensaje } from '../shared/errores.ts'
import {
  closeSync,
  createReadStream,
  existsSync,
  fstatSync,
  globSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  readSync,
  type Stats,
  statSync,
  watch
} from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, dirname, extname, isAbsolute, join, matchesGlob, relative, resolve, sep } from 'node:path'
import { enCurso, tiemposDe } from '../shared/etapas.ts'
import { FUENTES } from '../shared/fuentes.ts'
import {
  deTipo,
  type Archivo,
  type ArticuloHecho,
  type Avance,
  type AvanceCorto,
  type Card,
  type CarpetaDeVideo,
  type ImagenHecha,
  type MarcasDeRedes,
  type Pieza,
  type PiezasDeTodos,
  type PresentacionHecha,
  type Produce,
  type PublicacionHecha,
  type Render,
  type ServerPush,
  type SessionMeta,
  type VideoFinal,
  type VideoHecho
} from '../shared/types.ts'
import { z } from 'zod'
import { cuerpo, json } from './http.ts'
import { IMAGE_TYPES } from './agent.ts'
import { aLaPapelera, guardar, huella } from './disco.ts'
import {
  type Apartadero,
  deChats,
  limpiarNombre,
  type Nombres,
  PedidoNombre,
  PedidoToken
} from './papelera-imagenes.ts'
import { edicionEscrita, motorDe, servirMotor, servirOnda } from './motor.ts'
import { carpetaSkill, SKILLS } from './skills.ts'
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
  PISTA_NO_VALE,
  subirPista,
  videoListo
} from './video-de-imagen.ts'
import type { Sessions } from './sessions.ts'
import { anotar } from './telemetria.ts'
import { rutaPython } from './medios.ts'

/**
 * El avance de una sesión para el estudio de video, leído de los archivos que deja el agente, no de lo que dice. Las etapas
 * las declara la card en `cards.json`. Quitarlo es borrar este archivo y `web/src/Etapas.*`, y las líneas marcadas
 * «panel de etapas».
 */

const TYPES: Record<string, string> = {
  ...IMAGE_TYPES,
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  // La vista en vivo del editor es una página con su script, que carga además lo que tenga al lado.
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
}

/** Para avisar a la interfaz por el WebSocket (`broadcast` de server/index.ts). */
type Avisar = (msg: ServerPush) => void

/** Una ruta, para compararla con otra: con `/` y en minúsculas. */
const normal = (ruta: string) => ruta.replaceAll('\\', '/').toLowerCase().replace(/\/$/, '')

/** Si dos carpetas son la misma, escritas con `/` o con `\`, o en mayúsculas o minúsculas. */
export const mismaCwd = (a: string, b: string) => normal(a) === normal(b)

type Dir = { name: string; t: number }

/** Las subcarpetas de `cwd` (sin las ocultas ni `node_modules`), por su nombre en minúsculas, con cuándo cambiaron. */
function subcarpetas(cwd: string): Map<string, Dir> {
  const dirs = new Map<string, Dir>()
  try {
    for (const d of readdirSync(cwd, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith('.') || d.name === 'node_modules') continue
      dirs.set(d.name.toLowerCase(), {
        name: d.name,
        t: statSync(join(cwd, d.name), { throwIfNoEntry: false })?.mtimeMs ?? 0
      })
    }
  } catch {}
  return dirs
}

/**
 * El nombre de una subcarpeta de `cwd` que existe, como está en el disco, o nada. Es la que elige el usuario para un hilo:
 * un nombre solo, sin separadores ni `..`, así que no sale de `cwd`.
 */
export function carpetaValida(cwd: string, nombre: string): string | undefined {
  return subcarpetas(cwd).get(nombre.toLowerCase())?.name
}

/** La carpeta de un hilo: la que le nombró Hermit al crearlo o eligió el usuario, o la de su lote. */
const suyaDe = (s: SessionMeta) => s.carpeta ?? s.lote?.carpeta

/**
 * Las carpetas de video de `cwd`, de la que cambió hace menos a la más vieja, con el título del hilo que la tiene (el que
 * se movió hace menos), si lo hay.
 */
function carpetasDeVideo(cwd: string, sessions: Sessions): CarpetaDeVideo[] {
  const hilos = sessions.list().filter((s) => mismaCwd(s.cwd, cwd))
  return [...subcarpetas(cwd).values()]
    .sort((a, b) => b.t - a.t)
    .map((d) => ({ nombre: d.name, hilo: hilos.find((s) => suyaDe(s)?.toLowerCase() === d.name.toLowerCase())?.title }))
}

/**
 * La carpeta de un hilo dentro de `cwd` (`''` si es el propio `cwd`). La card trabaja en `cwd`, pero cada video va en su
 * carpeta: la nombra Hermit al crear el hilo (la de un lote va en `lote`), o la elige el usuario. Un hilo de antes de que
 * se nombrara no tiene, y los de Ideas trabajan en la carpeta de su canal.
 */
const carpetaDe = (meta: SessionMeta) => suyaDe(meta) ?? ''

/** Dónde deja sus archivos el hilo: su carpeta dentro de `cwd`, o `cwd`. */
export function folderOf(meta: SessionMeta): string {
  const carpeta = carpetaDe(meta)
  return carpeta ? join(meta.cwd, carpeta) : meta.cwd
}

/** Un MP4 que cambió hace menos de esto se sigue escribiendo (un render, una copia): aún no está terminado. */
const FRESCO = 5000
/** Cuándo deja de estar fresco el primer MP4 que se dejó fuera, para volver a avisar entonces (`etapasApi`). */
let frescoHasta = Infinity

/**
 * Si un archivo ya cuenta, para el panel y para los videos terminados. Uno vacío no: un `guion.md` recién creado aún no
 * es un guion. Un MP4 que se sigue escribiendo tampoco. Las carpetas sí.
 */
function cuenta(st: Stats, ruta: string, ahora: number): boolean {
  if (!st.isFile()) return true
  if (!st.size) return false
  if (!/\.mp4$/i.test(ruta) || ahora - st.mtimeMs >= FRESCO) return true
  frescoHasta = Math.min(frescoHasta, st.mtimeMs + FRESCO)
  return false
}

/** Lo que coincide con el glob y ya cuenta, con su `stat`. */
function listos(folder: string, pattern: string): { ruta: string; st: Stats }[] {
  const ahora = Date.now()
  return globSync(pattern, { cwd: folder }).flatMap((ruta) => {
    const st = statSync(join(folder, ruta), { throwIfNoEntry: false })
    return st && cuenta(st, ruta, ahora) ? [{ ruta: ruta.replaceAll('\\', '/'), st }] : []
  })
}

function files(folder: string, pattern: string): Archivo[] {
  return listos(folder, pattern)
    .map(({ ruta, st }) => ({ ruta, t: st.mtimeMs }))
    .sort((a, b) => a.t - b.t)
}

/** El último archivo que coincide con el glob, si hay alguno. */
const one = (folder: string, pattern?: string) => (pattern ? files(folder, pattern).at(-1) : undefined)

/** Dónde deja sus videos un estilo: cada carpeta dentro de `cwd`. */
export function carpetasDe(card: Card): string[] {
  try {
    return readdirSync(card.cwd, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules')
      .map((d) => resolve(card.cwd, d.name))
  } catch {
    return []
  }
}

/**
 * Si un MP4 es vertical (más alto que ancho), leído de su cabecera (el `tkhd` de su pista de video), sin abrirlo entero
 * ni llamar a ffprobe. `undefined` si no se pudo leer. Se guarda por archivo y fecha.
 */
export function esVertical(file: string, t: number): boolean | undefined {
  const clave = `${file}|${t}`
  if (!formas.has(clave)) formas.set(clave, leerForma(file))
  return formas.get(clave)
}
const formas = new Map<string, boolean | undefined>()

function leerForma(file: string): boolean | undefined {
  let fd: number
  try {
    fd = openSync(file, 'r')
  } catch {
    return undefined
  }
  try {
    const size = fstatSync(fd).size
    const cab = Buffer.alloc(16)
    // Las cajas de arriba, hasta el `moov` (al principio o al final, según quién escribió el MP4).
    for (let pos = 0; pos + 8 <= size; ) {
      readSync(fd, cab, 0, 16, pos)
      let largo = cab.readUInt32BE(0)
      let salto = 8
      if (largo === 1) (largo = Number(cab.readBigUInt64BE(8))), (salto = 16)
      else if (largo === 0) largo = size - pos
      if (largo < salto) return undefined
      if (cab.toString('latin1', 4, 8) === 'moov') {
        const moov = Buffer.alloc(largo - salto)
        readSync(fd, moov, 0, moov.length, pos + salto)
        for (const [tipo, trak] of cajas(moov)) {
          if (tipo !== 'trak') continue
          const tkhd = [...cajas(trak)].find(([t]) => t === 'tkhd')?.[1]
          if (!tkhd || tkhd.length < 8) continue
          // El ancho y el alto (16.16) son lo último del `tkhd`; una pista de audio los tiene en cero.
          const ancho = tkhd.readUInt32BE(tkhd.length - 8)
          const alto = tkhd.readUInt32BE(tkhd.length - 4)
          if (ancho && alto) return alto > ancho
        }
        return undefined
      }
      pos += largo
    }
  } catch {
  } finally {
    closeSync(fd)
  }
  return undefined
}

/** Las cajas de un trozo de MP4: su tipo y su contenido. */
function* cajas(b: Buffer): Generator<[string, Buffer]> {
  for (let p = 0; p + 8 <= b.length; ) {
    const largo = b.readUInt32BE(p)
    if (largo < 8 || p + largo > b.length) return
    yield [b.toString('latin1', p + 4, p + 8), b.subarray(p + 8, p + largo)]
    p += largo
  }
}

/** Los videos terminados de una carpeta: los de la etapa «Video», si está hecha. Los que empiezan por `_` son a medias. */
export function terminados(card: Card, folder: string): Archivo[] {
  return (card.etapas ?? [])
    .filter((e) => e.nombre === 'Video' && e.muestra && listos(folder, e.listo).length)
    .flatMap((e) => files(folder, e.muestra!))
    .filter((a) => a.ruta.endsWith('.mp4') && !basename(a.ruta).startsWith('_'))
}

/**
 * Los videos terminados de un hilo: los de `terminados`, primero el de la etapa que va antes. Cada uno con el nombre con
 * que se descarga y se copia: su carpeta de video y su archivo (si dos se llaman igual, su ruta entera), o solo el
 * archivo si ya se llama como la carpeta (`reel-cielo.mp4`).
 */
export function finalesDe(meta: SessionMeta, card: Card, folder = folderOf(meta)): VideoFinal[] {
  const archivos = terminados(card, folder)
  const delante = carpetaDe(meta) || basename(folder)
  return archivos.map((a) => {
    const solo = basename(a.ruta)
    const nombre = archivos.some((b) => b !== a && basename(b.ruta) === solo) ? a.ruta.replaceAll('/', '-') : solo
    return {
      ...a,
      nombre: nombre.replace(/\.\w+$/, '').toLowerCase() === delante.toLowerCase() ? nombre : `${delante} - ${nombre}`
    }
  })
}

/**
 * «Haz otra versión» sin pisar la actual: el hilo pasa a una carpeta nueva junto a la suya (`reel-cielo-v2`, `-v3`…),
 * y el agente hace ahí la otra. La de antes se queda como está, con su video, en la galería del estilo y en su copia.
 */
function otraVersion(meta: SessionMeta, sessions: Sessions): { antes: string; nueva: string } {
  const antes = carpetaDe(meta)
  // `-v2` se quita solo si es una versión de verdad: la carpeta sin él existe. `gpt-v5` es un tema, no una versión.
  const sin = antes.replace(/-v\d+$/i, '')
  const base = sin !== antes && existsSync(join(meta.cwd, sin)) ? sin : antes
  const usadas = new Set([
    ...subcarpetas(meta.cwd).keys(),
    ...sessions.list().flatMap((s) => (mismaCwd(s.cwd, meta.cwd) ? [(suyaDe(s) ?? '').toLowerCase()] : []))
  ])
  let k = 2
  while (usadas.has(`${base}-v${k}`.toLowerCase())) k++
  const nueva = `${base}-v${k}`
  mkdirSync(join(meta.cwd, nueva), { recursive: true })
  sessions.setCarpeta(meta.id, nueva)
  return { antes, nueva }
}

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
/** `POST /api/sessions/<id>/carpeta`. */
const PedidoCarpeta = z.object({ carpeta: z.string().optional() })

/**
 * `GET /api/piezas`: las piezas terminadas de todas las cards, del más nuevo al más viejo, para las galerías («Mis
 * videos», «Mis imágenes», «Mis artículos»). El `tipo` de cada una sale del `produce` de su card. Van con las marcas de
 * redes de los videos (`marcas`, de `server/redes/`), sacadas de esa misma lista: el disco se recorre una vez, y `marcas`
 * solo ve los videos. Una pieza que sale en dos cards (una card duplicada mira las mismas carpetas) va una vez, con la
 * primera. `GET /api/piezas/archivo?ruta=…` sirve su archivo (el video, la portada de un artículo, una imagen), en
 * pequeño si se pide `&cuadro` (video), `&previa` (una foto con su proporción real) o `&mini` (imagen recortada).
 * `POST /api/piezas/borrar` manda una a la Papelera.
 * `GET /api/cards/<id>/videos`: los videos terminados de un estilo, para la galería de su card. Devuelve si atendió la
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
  imagenes: { apartadas: Apartadero; nombres: Nombres } = deChats
): Promise<boolean> {
  if (url.pathname === '/api/piezas' && req.method === 'GET') {
    const porRuta = new Map<string, Pieza>()
    const nombres = imagenes.nombres.todos()
    for (const c of cards)
      for (const p of piezasDe(c, sessions))
        if (!porRuta.has(p.ruta))
          porRuta.set(p.ruta, p.tipo === 'imagen' && nombres[p.ruta] ? { ...p, titulo: nombres[p.ruta] } : p)
    const piezas = [...porRuta.values()].sort((a, b) => b.t - a.t)
    return json(res, 200, { piezas, redes: await marcas?.(deTipo(piezas, 'video')) } satisfies PiezasDeTodos)
  }
  // Sirve el archivo de una pieza, pero solo si está dentro de las carpetas de una card que produce: no se sirve
  // cualquier ruta del disco.
  if (url.pathname === '/api/piezas/archivo' && req.method === 'GET') {
    const file = resolve(url.searchParams.get('ruta') ?? '')
    if (!enPiezas(cards, file)) return json(res, 403, { error: 'Fuera de las carpetas de tus piezas' })
    // `&cuadro`: el primer cuadro de un video, en pequeño, para su tarjeta (`server/miniaturas.ts`). Si FFmpeg falla, no
    // hay imagen y la tarjeta se ve al reproducirlo.
    // Estas piezas las reescribe el render (`out/*.mp4`, `edicion.json`…): `no-cache` las revalida por etag en cada
    // carga —304 si no cambiaron, el archivo nuevo si sí—; con `immutable` el navegador serviría el render viejo.
    const nocache = 'no-cache'
    if (url.searchParams.has('cuadro') && cuadro) return servir(req, res, await cuadro(file).catch(() => ''), nocache)
    // `&previa`: una foto con su proporción real, escalada a 400 px de alto, para la previa de un post de Facebook. La
    // tarjeta enseña el post como se verá en el feed, no un recorte 4:3.
    if (url.searchParams.has('previa') && previa) return servir(req, res, await previa(file).catch(() => file), nocache)
    // `&mini`: la portada de una publicación, recortada 4:3 y en WebP. Una foto de celular tarda segundos en bajar y
    // decodificar entera para un cuadro de 300 px; la miniatura se hace una vez y la tarjeta abre al instante.
    if (url.searchParams.has('mini') && miniatura)
      return servir(req, res, await miniatura(file).catch(() => file), nocache)
    return servir(req, res, file, nocache)
  }
  // El ✕ de una pieza terminada: su archivo va a la Papelera; lo demás de su carpeta se queda. No si un agente trabaja en
  // ella, ni, en un video, si espera en la cola de una red (fallaría sin archivo): ahí se descarta antes. Una imagen no va
  // directa: se aparta para «Deshacer» (`server/papelera-imagenes.ts`) y su video, si lo tiene, se queda en «Mis videos».
  if (url.pathname === '/api/piezas/borrar' && req.method === 'POST') {
    const { ruta = '' } = await cuerpo(req, PedidoBorrar)
    const pieza = cards.flatMap((c) => piezasDe(c, sessions)).find((p) => p.ruta === ruta)
    if (!pieza) return json(res, 404, { error: 'Esa pieza ya no está.' })
    if (trabajaEnPieza(cards, sessions, ruta))
      return json(res, 409, { error: 'Un agente trabaja en su carpeta. Espera a que termine.' })
    if (pieza.tipo === 'imagen') {
      const raiz = cards.find((c) => c.id === pieza.cardId)?.cwd ?? dirname(ruta)
      try {
        const token = imagenes.apartadas.apartar(raiz, [ruta], () => imagenes.nombres.quitar(ruta))
        return json(res, 200, { ok: true, deshacer: token })
      } catch {
        return json(res, 409, { error: 'No pude moverla: puede que otro programa la tenga abierta.' })
      }
    }
    const ps = pieza.tipo === 'video' ? ((await marcas?.([pieza]))?.publicaciones[ruta] ?? []) : []
    if (ps.some((p) => p.estado === 'cola' || p.estado === 'subiendo'))
      return json(res, 409, {
        error: 'Está en la cola de una red: descártalo ahí (✕ en su insignia) antes de borrarlo.'
      })
    if ((await aLaPapelera([ruta])).length)
      return json(res, 409, {
        error: 'Windows no lo dejó mover a la Papelera: puede que otro programa lo tenga abierto.'
      })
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
      if (!imagenes.apartadas.devolver(token)) return json(res, 410, { error: 'Ya está en la papelera de tu sistema.' })
    } catch (err) {
      return json(res, 409, { error: mensaje(err) })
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
    if (!imagenPieza(cards, sessions, d.ruta)) return json(res, 404, { error: 'Esa imagen ya no está.' })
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
    if (!wav) return json(res, 404, { error: 'Esa pista no está.' })
    return servir(req, res, wav, 'no-cache')
  }
  // El archivo entero de una pista, para la página «Música».
  if (url.pathname === '/api/musica/sonido' && req.method === 'GET') {
    const ruta = archivoDePista(url.searchParams.get('pista') ?? '')
    if (!ruta) return json(res, 404, { error: 'Esa pista no está.' })
    return servir(req, res, ruta, 'no-cache')
  }
  // «Añadir música» en Opciones → Música: el archivo (cuerpo crudo, como `/api/upload`) cae en `data/musica/`.
  if (url.pathname === '/api/musica/subir' && req.method === 'POST') {
    const guardada = await subirPista(req, url.searchParams.get('name') ?? '')
    if (!guardada) return json(res, 400, { error: PISTA_NO_VALE })
    return json(res, 200, { ok: true, pista: guardada })
  }
  // La categoría de una pista en Opciones → Música (`data/musica/categorias.json`).
  if (url.pathname === '/api/musica/categoria' && req.method === 'POST') {
    const { pista, categoria } = await cuerpo(req, PedidoCategoria)
    if (!ponerCategoria(pista, categoria)) return json(res, 404, { error: 'Esa pista no está.' })
    return json(res, 200, { ok: true })
  }
  // La música que sonaría en el video de esa imagen, para escucharla antes de «Pasar a video».
  if (url.pathname === '/api/piezas/musica' && req.method === 'GET') {
    const ruta = url.searchParams.get('ruta') ?? ''
    if (!imagenPieza(cards, sessions, ruta)) return json(res, 404, { error: 'Esa imagen ya no está.' })
    const seg = url.searchParams.get('seg')
    const wav = await previaMusica(ruta, seg === null ? undefined : Number(seg)).catch(() => undefined)
    if (!wav) return json(res, 404, { error: 'No pude generar la música.' })
    return servir(req, res, wav, 'no-cache')
  }
  // «Pasar a video» en «Mis imágenes»: la imagen se convierte en `<nombre>-video.mp4` (de 5 a 20 s, 6 por defecto,
  // acercamiento suave), que entra en «Mis videos» y se programa en las redes como cualquier video. Se rehace si ya
  // había uno. `musica: false` lo saca sin sonido; `segundos` elige la duración.
  if (url.pathname === '/api/piezas/video' && req.method === 'POST') {
    const { ruta = '', musica, pista, segundos, modo, volumen } = await cuerpo(req, PedidoVideo)
    if (!imagenPieza(cards, sessions, ruta)) return json(res, 404, { error: 'Esa imagen ya no está.' })
    if (
      segundos !== undefined &&
      (!Number.isFinite(segundos) || segundos < SEGUNDOS_VIDEO.min || segundos > SEGUNDOS_VIDEO.max)
    ) {
      return json(res, 400, { error: `La duración va de ${SEGUNDOS_VIDEO.min} a ${SEGUNDOS_VIDEO.max} segundos.` })
    }
    if (modo !== undefined && (!Number.isInteger(modo) || modo < 0 || modo >= MODOS_IMAGEN_VIDEO.length)) {
      return json(res, 400, { error: 'Ese movimiento no existe.' })
    }
    if (volumen !== undefined && (!Number.isFinite(volumen) || volumen < 0 || volumen > 100)) {
      return json(res, 400, { error: 'El volumen va de 0 a 100.' })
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
      return json(res, 500, {
        error: `No pude pasar la imagen a video: ${mensaje(err)}`
      })
    }
  }
  const m = /^\/api\/cards\/([\w-]+)\/videos$/.exec(url.pathname)
  if (!m || req.method !== 'GET') return false
  const card = cards.find((c) => c.id === m[1])
  if (!card) return json(res, 404, { error: 'No existe' })
  return json(res, 200, videosDe(card, sessions))
}

/**
 * Cómo se listan las piezas terminadas de una card, según lo que produzca (`produce`). Añadir un tipo es añadir su línea;
 * un `produce` que todavía no tiene lista no aporta piezas.
 */
const LISTAS: Partial<Record<Produce, (card: Card, sessions: Sessions) => Pieza[]>> = {
  video: (card, sessions) => videosDe(card, sessions).map((v) => ({ ...v, tipo: 'video' })),
  articulo: (card, sessions) => articulosDe(card, sessions).map((a) => ({ ...a, tipo: 'articulo' })),
  imagen: (card, sessions) => [
    ...imagenesDe(card, sessions).map((i) => ({ ...i, tipo: 'imagen' as const })),
    // Sus videos para las redes (`<nombre>-video.mp4`): piezas de video, para «Mis videos» y sus marcas.
    ...videosDe(card, sessions).map((v) => ({ ...v, tipo: 'video' as const }))
  ],
  presentacion: (card, sessions) => presentacionesDe(card, sessions).map((p) => ({ ...p, tipo: 'presentacion' })),
  publicacion: (card, sessions) => publicacionesDe(card, sessions).map((p) => ({ ...p, tipo: 'publicacion' }))
}

/** Las piezas terminadas de una card, sea del tipo que sea. Una card sin `produce` es una herramienta: no enseña nada. */
export function piezasDe(card: Card, sessions: Sessions): Pieza[] {
  return (card.produce && LISTAS[card.produce]?.(card, sessions)) || []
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
export function videosDe(card: Card, sessions: Sessions): VideoHecho[] {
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
    const hilo = hilos.get(folder)
    // Los videos de clips (`clips/esc-*.mp4`) se recortan a mano desde «Mis videos» (`/api/recortes`).
    const recortable = !!card.clips && existsSync(join(folder, 'clips'))
    for (const a of terminados(card, folder)) {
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
        vertical: esVertical(file, a.t),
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
      const hilo = hilos.get(folder)
      for (const a of files(folder, patron)) {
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
          vertical: esVertical(file, a.t),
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
export function articulosDe(card: Card, sessions: Sessions): ArticuloHecho[] {
  // La carpeta de cada hilo sale de su meta, igual que en `videosDe`.
  const hilos = new Map<string, SessionMeta>()
  for (const meta of sessions.list().filter((s) => s.cardId === card.id && suyaDe(s))) {
    const folder = resolve(folderOf(meta))
    if ((hilos.get(folder)?.createdAt ?? Infinity) > meta.createdAt) hilos.set(folder, meta)
  }
  const articulos: ArticuloHecho[] = []
  for (const folder of carpetasDe(card)) {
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
export function presentacionesDe(card: Card, sessions: Sessions): PresentacionHecha[] {
  // La carpeta de cada hilo sale de su meta, igual que en `videosDe` y `articulosDe`.
  const hilos = new Map<string, SessionMeta>()
  for (const meta of sessions.list().filter((s) => s.cardId === card.id && suyaDe(s))) {
    const folder = resolve(folderOf(meta))
    if ((hilos.get(folder)?.createdAt ?? Infinity) > meta.createdAt) hilos.set(folder, meta)
  }
  const presentaciones: PresentacionHecha[] = []
  for (const folder of carpetasDe(card)) {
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
export function publicacionesDe(card: Card, sessions: Sessions): PublicacionHecha[] {
  // La carpeta de cada hilo sale de su meta, igual que en `videosDe` y `articulosDe`.
  const hilos = new Map<string, SessionMeta>()
  for (const meta of sessions.list().filter((s) => s.cardId === card.id && suyaDe(s))) {
    const folder = resolve(folderOf(meta))
    if ((hilos.get(folder)?.createdAt ?? Infinity) > meta.createdAt) hilos.set(folder, meta)
  }
  const publicaciones: PublicacionHecha[] = []
  for (const folder of carpetasDe(card)) {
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
export function imagenesDe(card: Card, sessions: Sessions): ImagenHecha[] {
  // La carpeta de cada hilo sale de su meta, igual que en `videosDe` y `articulosDe`.
  const hilos = new Map<string, SessionMeta>()
  for (const meta of sessions.list().filter((s) => s.cardId === card.id && suyaDe(s))) {
    const folder = resolve(folderOf(meta))
    if ((hilos.get(folder)?.createdAt ?? Infinity) > meta.createdAt) hilos.set(folder, meta)
  }
  const imagenes: ImagenHecha[] = []
  for (const folder of carpetasDe(card)) {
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
      const ruta = join(folder, a.ruta)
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

/**
 * Los globs de lo que enseña el panel de una card, también las entradas del final (cambiarlas lo deja viejo). Lo demás
 * (los trozos de un render, `node_modules`) no le importa.
 */
function globsDe(card: Card): string[] {
  const ed = card.editor
  return [
    ...(card.etapas ?? []).flatMap((e) => [e.listo, e.muestra]),
    ...(ed ? [ed.guion, ed.linea, ed.video, ed.cuadros?.replace('{id}', '*'), ed.vivo?.replace(/[^/]*$/, '*')] : []),
    ...(ed?.entradas ?? []).filter((g) => !g.startsWith('!'))
  ].filter((g): g is string => !!g)
}

/** Lo que nunca es entrada de un render: dependencias, cachés y lo que sale de él. Un glob ancho no entra ahí. */
const NO_ENTRADAS = ['**/node_modules', '**/.git', '**/__pycache__', 'out']

/**
 * La entrada más nueva del video `final`, si cambió después de él: el final quedó viejo. Las `entradas` son globs de la
 * carpeta del hilo; las que empiezan por `!` se quitan.
 */
function cambioTras(folder: string, entradas: string[], final: Archivo): Archivo | undefined {
  const exclude = [...NO_ENTRADAS, ...entradas.filter((g) => g.startsWith('!')).map((g) => g.slice(1))]
  let nueva: Archivo | undefined
  for (const ruta of globSync(
    entradas.filter((g) => !g.startsWith('!')),
    { cwd: folder, exclude }
  )) {
    const st = statSync(join(folder, ruta), { throwIfNoEntry: false })
    if (st?.isFile() && st.mtimeMs > (nueva?.t ?? final.t)) nueva = { ruta: ruta.replaceAll('\\', '/'), t: st.mtimeMs }
  }
  return nueva
}

/**
 * El monitor de la fase Video, el mismo para todos los estilos: el motor en vivo (`server/motor.ts`), la vista en vivo de
 * la skill si la trae y los renders, cada uno con la entrada que cambió después de él. Con `editor` (El Diff), su página en
 * vivo y su video final, con las `entradas` de la card; sin él, solo sus renders (`rendersDe`). `avisar` relee el avance
 * de quien mira la carpeta cuando el motor tiene otra versión.
 */
function monitorDe(
  sessionId: string,
  card: Card,
  folder: string,
  etapas: Avance['etapas'],
  avisar: () => void
): Avance['monitor'] {
  const ed = card.editor
  const estado = motorDe(
    folder,
    avisar,
    (ed?.entradas ?? []).filter((g) => g.startsWith('!')).map((g) => g.slice(1))
  )
  const motor = estado && { url: `/api/sessions/${sessionId}/motor`, ...estado }
  if (!ed) return { motor, renders: rendersDe(etapas, folder) }
  // La vista en vivo cambia cuando se vuelve a armar: su `t` es el del archivo más nuevo de su carpeta. Antes de que haya
  // escenas, la de la plantilla está vacía (salía negro): no se enseña.
  const vivo = one(folder, ed.guion) && one(folder, ed.vivo)
  if (vivo && ed.vivo) vivo.t = Math.max(vivo.t, one(folder, `${ed.vivo.replace(/[^/]*$/, '')}*`)?.t ?? 0)
  const video = one(folder, ed.video)
  // Después del final, los demás videos de la fase (los cortes, o la otra forma de un episodio de antes).
  const otros = rendersDe(etapas, folder).filter((a) => a.ruta !== video?.ruta)
  return {
    motor,
    vivo: vivo
      ? { url: `/api/sessions/${sessionId}/vivo/${vivo.ruta.split('/').map(encodeURIComponent).join('/')}`, t: vivo.t }
      : undefined,
    // El final quedó viejo si cambió una de sus entradas después del render; sin `entradas`, el guion.
    renders: [
      ...(video
        ? [
            {
              ...video,
              viejo: cambioTras(folder, ed.entradas ?? [ed.guion], video),
              vertical: esVertical(join(folder, video.ruta), video.t)
            }
          ]
        : []),
      ...otros
    ]
  }
}

/**
 * Los renders de un estilo sin editor: los videos de la fase Video, del de la etapa más avanzada al de la primera (y en
 * cada una, del más nuevo al más viejo).
 */
function rendersDe(etapas: Avance['etapas'], folder: string): Render[] {
  return etapas
    .filter((e) => e.fase === 'video')
    .reverse()
    .flatMap((e) =>
      e.archivos.filter((a) => /\.(mp4|webm)$/i.test(a.ruta) && !basename(a.ruta).startsWith('_')).reverse()
    )
    .map((a) => ({ ...a, vertical: a.ruta.endsWith('.mp4') ? esVertical(join(folder, a.ruta), a.t) : undefined }))
}

/**
 * Barra lateral: cómo va el video de un hilo (`server/avances.ts`), con lo mismo que lee el estudio (sus etapas y cuáles
 * están hechas), sin listar lo que enseña cada una. `fresco`: cuándo deja de escribirse un MP4 que aún no contó, para
 * volver a mirar entonces.
 */
export function avanceCorto(meta: SessionMeta, card: Card): { avance: AvanceCorto; fresco?: number } {
  const folder = folderOf(meta)
  frescoHasta = Infinity
  const etapas = (card.etapas ?? []).map((e) => ({ ...e, hecha: listos(folder, e.listo).length > 0 }))
  const { current, saltada } = enCurso(etapas)
  const va = etapas[current]
  const avance: AvanceCorto = {
    // Como en el estudio, una etapa sin fase va en Idea.
    fase: va && (va.fase ?? 'idea'),
    etapa: va?.nombre,
    espera: va?.espera ? true : undefined,
    hechas: etapas.filter((e, i) => e.hecha || saltada(i)).length,
    total: etapas.length
  }
  return { avance, fresco: frescoHasta < Infinity ? frescoHasta : undefined }
}

/**
 * Lo que le falta al video de un hilo para estar terminado, los nombres de sus etapas, con lo mismo que lee el estudio.
 * Nada si ya está o si lo que sigue lo tiene que dar el usuario (una etapa con `espera`, como su voz). Para que Hermit le
 * pida al agente que siga si cerró su turno a medias (`Sessions`).
 */
export function queFalta(meta: SessionMeta, card: Card): string[] {
  const folder = folderOf(meta)
  const etapas = (card.etapas ?? []).map((e) => ({ ...e, hecha: listos(folder, e.listo).length > 0 }))
  const { current, saltada } = enCurso(etapas)
  if (current < 0 || etapas[current].espera) return []
  return etapas.filter((e, i) => i >= current && !e.hecha && !saltada(i)).map((e) => e.nombre)
}

/** La etapa que espera algo del usuario y todavía no lo tiene: qué pide, con qué glob y si es su voz. */
export interface Espera {
  etapa: string
  archivo: string
  voz: boolean
}

/**
 * La etapa actual, si espera un archivo del usuario y aún no está. Nada si no espera, si ya lo tiene o si una etapa
 * posterior la saltó. Es lo que impide abrir un turno nuevo y gastar el agente sin lo que hace falta.
 */
export function esperaDe(meta: SessionMeta, card: Card): Espera | undefined {
  const folder = folderOf(meta)
  const etapas = (card.etapas ?? []).map((e) => ({ ...e, hecha: listos(folder, e.listo).length > 0 }))
  const { current } = enCurso(etapas)
  const e = etapas[current]
  if (current < 0 || !e?.espera || e.hecha) return undefined
  // Un MP4 recién copiado aún no cuenta para `listos` (se está escribiendo), pero para la espera ya está entregado.
  if (globSync(e.listo, { cwd: folder }).some((ruta) => existsSync(join(folder, ruta)))) return undefined
  return { etapa: e.nombre, archivo: e.listo, voz: /\.wav$/i.test(e.listo) }
}

/** Un vídeo que el usuario puede entregar para una etapa que pide `cam_raw.*`: el agente lo renombra. */
const VIDEO = /\.(mp4|mov|m4v|mkv|webm|avi)$/i

/**
 * Si el mensaje ya trae el archivo que la etapa espera: una ruta absoluta que existe (el compositor y la zona de entrega
 * la mandan entre comillas) y con la extensión que pide su glob. Para `cam_raw.*`, vale cualquier vídeo, venga con el
 * nombre que venga: el agente lo copia al nombre de la etapa.
 */
export function traeArchivo(texto: string, espera: Espera): boolean {
  const ext = extname(espera.archivo).toLowerCase()
  const video = espera.archivo.endsWith('.*')
  const ruta = /["']((?:[A-Za-z]:[\\/]|\/)[^"'\n]+?)["']|((?:[A-Za-z]:[\\/]|\/)[^\s"'<>]+)/g
  for (const m of texto.matchAll(ruta)) {
    const archivo = m[1] ?? m[2]
    if (!existsSync(archivo)) continue
    if (video ? VIDEO.test(archivo) : ext ? archivo.toLowerCase().endsWith(ext) : true) return true
  }
  return false
}

/** Los `cwd` que se vigilan, con los globs de su card. */
const vigiladas = new Map<string, { globs: string[]; usada: number; cerrar(): void }>()

/** Deja de vigilar las carpetas que ya no se ven ni tienen agentes trabajando. Se reabren al mirar sus etapas. */
export function cerrarVigilantesOciosos(activos: string[]) {
  const usadas = new Set(activos.map(normal))
  for (const [ruta, v] of vigiladas) {
    if (usadas.has(ruta)) v.usada = Date.now()
    else if (Date.now() - v.usada >= 5 * 60_000) v.cerrar()
  }
}

/**
 * Avisa a la interfaz cuando cambia la carpeta de un hilo (`{ type: 'etapas' }`), para que relea su avance solo entonces
 * y no cada dos segundos. Vigila el `cwd` de una card desde que alguien mira uno de sus hilos. Los cambios se juntan: se
 * avisa 300 ms después del último y, mientras no paran (un render), como mucho cada 2 s.
 */
function vigilar(cwd: string, card: Card, sessions: Sessions, avisar: Avisar) {
  const clave = normal(cwd)
  const ya = vigiladas.get(clave)
  if (ya) {
    ya.globs = globsDe(card)
    ya.usada = Date.now()
    return
  }
  const vigilada = { globs: globsDe(card), usada: Date.now(), cerrar }
  // La primera parte de cada ruta que cambió, que es la carpeta del hilo; `*` si no se sabe cuál.
  let partes = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let desde = 0
  const repartir = () => {
    timer = undefined
    const cambiadas = partes
    partes = new Set()
    for (const s of sessions.list()) {
      if (!mismaCwd(s.cwd, cwd)) continue
      const suya = carpetaDe(s).toLowerCase()
      // Sin carpeta propia (trabaja en `cwd`), cualquier cambio puede ser suyo.
      if (!suya || cambiadas.has(suya) || cambiadas.has('*')) avisar({ type: 'etapas', sessionId: s.id })
    }
  }
  let w: ReturnType<typeof watch>
  try {
    w = watch(cwd, { recursive: true }, (_evento, nombre) => {
      const ruta = nombre?.replaceAll('\\', '/')
      if (ruta && /(^|\/)(node_modules|\.git)(\/|$)/.test(ruta)) return
      const [primera, ...resto] = ruta?.split('/') ?? ['*']
      // Una carpeta que nace, se borra o cambia de nombre puede ser la de un hilo; dentro de ella, solo lo que enseña el
      // panel, visto desde la carpeta del hilo o desde `cwd`.
      if (ruta && resto.length && !vigilada.globs.some((g) => matchesGlob(resto.join('/'), g) || matchesGlob(ruta, g)))
        return
      partes.add(primera.toLowerCase())
      const ahora = Date.now()
      if (!timer) desde = ahora
      else if (ahora - desde < 2000) clearTimeout(timer)
      else return
      timer = setTimeout(repartir, 300)
    })
  } catch {
    return // Aún no existe: se vuelve a intentar cuando alguien mire otra vez.
  }
  function cerrar() {
    clearTimeout(timer)
    w.close()
    if (vigiladas.get(clave) === vigilada) vigiladas.delete(clave)
  }
  w.on('error', cerrar)
  vigiladas.set(clave, vigilada)
}

const reavisos = new Map<string, ReturnType<typeof setTimeout>>()

/** Vuelve a avisar del hilo a la hora `cuando`, aunque su carpeta no cambie. */
function reavisar(sessionId: string, cuando: number, avisar: Avisar) {
  clearTimeout(reavisos.get(sessionId))
  const timer = setTimeout(
    () => {
      reavisos.delete(sessionId)
      avisar({ type: 'etapas', sessionId })
    },
    cuando - Date.now() + 200
  )
  reavisos.set(sessionId, timer)
}

/** Lo que `edicion.json` puede traer hoy (V8: subtítulos y la entrada de cada escena); lo que no se reconoce se descarta. */
type Edicion = {
  subtitulos?: {
    tamano?: number
    color?: string
    fuente?: string
    desplazaX?: number
    desplazaY?: number
    cajaColor?: string
    colores?: { activa?: string; resto?: string; inactiva?: string }
    frases?: {
      palabras: { t: string; s: number; e: number; clave?: boolean; caja?: boolean; icono?: string | null }[]
    }[]
  }
  escenas?: Record<string, { entrada?: 'desenfoque' | 'destello' | 'fundido' }>
}
const ENTRADAS = ['desenfoque', 'destello', 'fundido']
const FUENTES_IDS = new Set(FUENTES.map((f) => f.id))

function edicionValida(v: unknown): Edicion | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const e = v as Record<string, unknown>
  const ed: Edicion = {}

  const s = e.subtitulos
  if (s !== undefined) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return null
    const sub = s as Record<string, unknown>
    const out: NonNullable<Edicion['subtitulos']> = {}
    const num = (k: 'tamano' | 'desplazaX' | 'desplazaY', min: number, max: number) => {
      const n = sub[k]
      if (n === undefined) return true
      if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) return false
      out[k] = n
      return true
    }
    if (sub.color !== undefined) {
      if (typeof sub.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(sub.color)) return null
      out.color = sub.color
    }
    if (sub.fuente !== undefined) {
      // «mono» era el id viejo de la monoespaciada antes del registro global: se acepta y se traduce.
      const fuente = sub.fuente === 'mono' ? 'jbmono' : sub.fuente
      if (typeof fuente !== 'string' || !FUENTES_IDS.has(fuente)) return null
      out.fuente = fuente
    }
    if (sub.cajaColor !== undefined) {
      if (typeof sub.cajaColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(sub.cajaColor)) return null
      out.cajaColor = sub.cajaColor
    }
    if (sub.colores !== undefined) {
      // Los tres estados del karaoke (activa / resto / inactiva) que pinta el estilo de motor (p. ej. stickman):
      // cada uno es un #rrggbb; el que no viene, el estilo lo resuelve con el suyo.
      if (!sub.colores || typeof sub.colores !== 'object' || Array.isArray(sub.colores)) return null
      const c = sub.colores as Record<string, unknown>
      const cols: { activa?: string; resto?: string; inactiva?: string } = {}
      for (const k of ['activa', 'resto', 'inactiva'] as const) {
        const v = c[k]
        if (v === undefined) continue
        if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) return null
        cols[k] = v
      }
      if (Object.keys(cols).length) out.colores = cols
    }
    if (sub.frases !== undefined) {
      if (!Array.isArray(sub.frases) || sub.frases.length > 500) return null
      const frases = sub.frases.map((fr) => {
        const palabras = (fr as { palabras?: unknown })?.palabras
        if (!Array.isArray(palabras) || !palabras.length || palabras.length > 60) return null
        return {
          palabras: palabras.map((w) => {
            const p = w as Record<string, unknown>
            if (typeof p.t !== 'string' || p.t.length > 200) return null
            if (
              typeof p.s !== 'number' ||
              typeof p.e !== 'number' ||
              !Number.isFinite(p.s) ||
              !Number.isFinite(p.e) ||
              p.s < 0 ||
              p.e <= p.s
            )
              return null
            return {
              t: p.t,
              s: p.s,
              e: p.e,
              ...(p.clave ? { clave: true } : {}),
              ...(p.caja ? { caja: true } : {}),
              ...(p.icono !== undefined && p.icono !== null ? { icono: String(p.icono).slice(0, 200) } : {})
            }
          })
        }
      })
      if (frases.some((fr) => !fr || fr.palabras.some((p) => !p))) return null
      out.frases = frases as NonNullable<typeof out.frases>
    }
    if (!num('tamano', 20, 200) || !num('desplazaX', -600, 600) || !num('desplazaY', -600, 600)) return null
    ed.subtitulos = out
  }

  const esc = e.escenas
  if (esc !== undefined) {
    if (!esc || typeof esc !== 'object' || Array.isArray(esc)) return null
    const escenas: NonNullable<Edicion['escenas']> = {}
    for (const [id, valor] of Object.entries(esc).slice(0, 300)) {
      if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return null
      const entrada = (valor as Record<string, unknown>).entrada
      if (entrada !== undefined && !ENTRADAS.includes(String(entrada))) return null
      if (entrada !== undefined) escenas[id] = { entrada: entrada as 'desenfoque' | 'destello' | 'fundido' }
    }
    ed.escenas = escenas
  }

  return ed
}

/**
 * La edición a mano, como la manda el Editor: su copia entera de `public/edicion.json`. El esquema solo pide la forma;
 * lo de dentro lo comprueba `edicionValida`, que guarda lo que conoce y deja fuera lo demás. El tope da para los 500
 * renglones de 60 palabras que acepta, con las capas que la copia trae.
 */
const PedidoEdicion = z.looseObject({
  subtitulos: z.record(z.string(), z.unknown()).optional(),
  escenas: z.record(z.string(), z.unknown()).optional()
})
const MAX_EDICION = 16 * 1024 * 1024

/** Un render final pedido desde el editor (`final.py` de la skill): corre en segundo plano y se sigue por GET. */
type RenderVivo = { inicio: number; fin?: number; codigo?: number; error?: string; progreso?: number; cola: string[] }
const rendersVivos = new Map<string, RenderVivo>()

/** El `final.py` de la skill de la card (render + música + comprobación + portada), si la trae: con él se renderiza sin agente. */
export function finalDe(card: Card | undefined): string | undefined {
  const dir = card?.skill ? carpetaSkill(card.skill) : undefined
  const final = dir && join(dir, 'scripts', 'final.py')
  return final && existsSync(final) ? final : undefined
}

/** Lo que no es entrada del render final: salidas, cachés y archivos de trabajo. `src/`, `public/` y `edicion.json` sí cuentan. */
const NO_RENDER = [
  '**/node_modules',
  '**/.git',
  '**/__pycache__',
  'out',
  'revision',
  'portada',
  'trabajo',
  // Lo que el Editor guarda de cada video de una carpeta con varios (`videosSueltos` de `server/recortes.ts`).
  'editor/*/{recortes.json,revision,portada,audio,imagenes,videos,out}',
  '**/.*',
  '*.log'
]

/**
 * Cómo está el render final respecto a las entradas del proyecto: `sinVideo` si aún no hay MP4 en `out/`; si lo hay,
 * `entrada` es el archivo más nuevo posterior a él (lo que el render no tiene); sin `entrada`, está al día. Pedir otro
 * render con el MP4 al día sería gastar minutos en un archivo idéntico.
 */
function renderEstado(folder: string): { sinVideo: boolean; entrada?: string } {
  const ultimo = files(join(folder, 'out'), '*.{mp4,webm}').at(-1)
  if (!ultimo) return { sinVideo: true }
  let entrada: string | undefined
  let t = ultimo.t
  for (const ruta of globSync('**/*', { cwd: folder, exclude: NO_RENDER })) {
    const st = statSync(join(folder, ruta), { throwIfNoEntry: false })
    if (st?.isFile() && st.mtimeMs > t) {
      t = st.mtimeMs
      entrada = ruta.replaceAll('\\', '/')
    }
  }
  return { sinVideo: false, entrada }
}

/**
 * `GET /api/sessions/<id>/etapas`, `GET /api/sessions/<id>/archivo?ruta=…`, `GET /api/sessions/<id>/vivo/<ruta>`,
 * `GET /api/sessions/<id>/motor` (y `/motor/motor.js`), `GET /api/sessions/<id>/onda?ruta=…`,
 * `GET`/`POST /api/sessions/<id>/carpeta`, `POST /api/sessions/<id>/version`, `POST /api/sessions/<id>/edicion` y
 * `GET`/`POST /api/sessions/<id>/renderizar`.
 * Devuelve si atendió la petición. `avisar` manda `{ type: 'etapas' }` cuando cambia la carpeta de un hilo que alguien
 * mira. Una imagen pedida con `&mini` sale en pequeño (`miniatura`, de `server/miniaturas.ts`); un archivo pedido con
 * `&descarga=<nombre>`, se descarga con ese nombre.
 */
export async function etapasApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  sessions: Sessions,
  cards: Card[],
  avisar: Avisar,
  miniatura: (file: string) => Promise<string>
): Promise<boolean> {
  const m =
    /^\/api\/sessions\/([\w-]+)\/(etapas|archivo|carpeta|vivo|motor|onda|imagen|version|edicion|renderizar)(?:\/(.+))?$/.exec(
      url.pathname
    )
  const metodos =
    m?.[2] === 'carpeta' || m?.[2] === 'renderizar'
      ? ['GET', 'POST']
      : m?.[2] === 'version' || m?.[2] === 'edicion'
        ? ['POST']
        : ['GET']
  // `vivo` va siempre con su ruta; `motor`, con o sin ella (la página o su script); las demás, sin.
  const ruta = m?.[2] === 'vivo' ? !!m[3] : m?.[2] === 'motor' || !m?.[3]
  if (!m || !ruta || !metodos.includes(req.method ?? '')) return false
  const meta = sessions.meta(m[1])
  if (!meta) return json(res, 404, { error: 'No existe' })
  const card = cards.find((c) => c.id === meta.cardId)
  // Lo que el agente está mirando: una imagen que leyó, para enseñarla en el chat. Puede estar fuera de la carpeta del
  // hilo (una de otro video de su card), pero no fuera de donde trabaja su card. Sin caché: una hoja se rehace en el sitio.
  if (m[2] === 'imagen') {
    const file = resolve(url.searchParams.get('ruta') ?? '')
    const dentro = file.toLowerCase().startsWith(resolve(meta.cwd).toLowerCase() + sep)
    if (!dentro || !IMAGE_TYPES[extname(file).toLowerCase()])
      return json(res, 403, { error: 'No es una imagen de donde trabaja este hilo' })
    return servir(req, res, file, 'no-cache')
  }

  // Sin etapas («Nuevo estilo»), el hilo no tiene una carpeta suya.
  const folder = card?.etapas?.length ? folderOf(meta) : meta.cwd
  /** Relee el avance de todos los hilos que miran esta carpeta: más de uno puede seguir el mismo video. */
  const avisarCarpeta = (f: string) => {
    for (const s of sessions.list()) if (mismaCwd(folderOf(s), f)) avisar({ type: 'etapas', sessionId: s.id })
  }

  if (m[2] === 'etapas') {
    if (card) vigilar(meta.cwd, card, sessions, avisar)
    frescoHasta = Infinity
    const ed = card?.editor
    let editor: Avance['editor']
    if (ed) {
      // `revision/{id}_95.jpg`: el id de cada escena sale del nombre del archivo.
      const [pre, post] = (ed.cuadros ?? '').split('{id}')
      const cuadros: Record<string, Archivo> = {}
      if (ed.cuadros)
        for (const a of files(folder, `${pre}*${post}`))
          cuadros[a.ruta.slice(pre.length, a.ruta.length - post.length)] = a
      editor = { guion: one(folder, ed.guion), linea: one(folder, ed.linea), cuadros }
    }
    const etapas: Avance['etapas'] = (card?.etapas ?? []).map((e) => {
      // El nacimiento y no la última edición: rehacer un archivo no mueve la etapa en el tiempo.
      const born = listos(folder, e.listo).map(({ st }) => st.birthtimeMs)
      return {
        ...e,
        hecha: born.length > 0,
        hechaEn: born.length ? Math.min(...born) : undefined,
        archivos: e.muestra ? files(folder, e.muestra) : []
      }
    })
    // Cuánto tardó cada etapa (de la anterior a la suya): lo ve el estudio y lo acumula `telemetria.ts` en equipo.json.
    tiemposDe(etapas, meta.createdAt).forEach((t, i) => {
      if (t !== undefined) etapas[i].dura = t
    })
    const conEtapas = card?.etapas?.length ? card : undefined
    const finales = conEtapas ? finalesDe(meta, conEtapas, folder) : undefined
    // Episodio terminado: una muestra más para «Tu equipo» (una por estado del episodio, ver telemetria.ts).
    if (conEtapas && finales?.length) anotar(conEtapas, meta, folder, etapas)
    // El % del render en curso: lo escribe el script del estilo en out/_render.progreso (terminar.py de
    // video-propio). Mientras esté fresco y no llegue a 100, se re-avisa para que el monitor lo vea llenarse.
    let progresoRender: number | undefined
    try {
      const st = statSync(join(folder, 'out', '_render.progreso'), { throwIfNoEntry: false })
      if (st?.isFile() && Date.now() - st.mtimeMs < 30 * 60_000) {
        const n = parseInt(readFileSync(join(folder, 'out', '_render.progreso'), 'utf8'), 10)
        if (n >= 0 && n <= 100) progresoRender = n
      }
    } catch {}
    if (progresoRender !== undefined && progresoRender < 100) reavisar(meta.id, Date.now() + 1500, avisar)
    // La fuente de un clip que baja o transcribe (`fuente.py` de video-base): el `_progreso.json` más reciente de sus
    // `fuentes/`, mientras esté fresco. Se re-avisa cada 2 s para que el % se vea llenarse.
    let fuente: Avance['fuente']
    try {
      const pf = globSync('fuentes/*/_progreso.json', { cwd: folder })
        .map((r) => ({ r, st: statSync(join(folder, r), { throwIfNoEntry: false }) }))
        .filter((x) => x.st?.isFile() && Date.now() - x.st.mtimeMs < 30 * 60_000)
        .sort((a, b) => (b.st?.mtimeMs ?? 0) - (a.st?.mtimeMs ?? 0))[0]
      if (pf) fuente = JSON.parse(readFileSync(join(folder, pf.r), 'utf8'))
    } catch {}
    if (fuente) reavisar(meta.id, Date.now() + 2000, avisar)
    const avance: Avance = {
      carpeta: folder,
      etapas,
      editor,
      progresoRender,
      fuente,
      monitor: conEtapas && monitorDe(meta.id, conEtapas, folder, etapas, () => avisarCarpeta(folder)),
      finales
    }
    // Un MP4 que se seguía escribiendo no contó. Cuando acabe no cambia nada más en la carpeta: se avisa entonces.
    if (frescoHasta < Infinity) reavisar(meta.id, frescoHasta, avisar)
    return json(res, 200, avance)
  }

  // La carpeta del hilo, y cambiarla por otra que ya existe en `cwd`: un hilo que sigue el video de otro, uno que trabajó
  // en otra, o uno de antes de que Hermit nombrara la suya.
  if (m[2] === 'carpeta') {
    if (!card?.etapas?.length) return json(res, 400, { error: 'Este hilo no tiene carpeta de video' })
    if (req.method === 'GET')
      return json(res, 200, { actual: carpetaDe(meta), carpetas: carpetasDeVideo(meta.cwd, sessions) })
    const { carpeta: pide = '' } = await cuerpo(req, PedidoCarpeta)
    const carpeta = carpetaValida(meta.cwd, pide)
    if (!carpeta) return json(res, 400, { error: `No hay una carpeta «${pide}» en ${meta.cwd}` })
    sessions.setCarpeta(meta.id, carpeta)
    avisar({ type: 'etapas', sessionId: meta.id })
    return json(res, 200, { actual: carpeta })
  }

  if (m[2] === 'version') {
    if (!card?.etapas?.length || !carpetaDe(meta))
      return json(res, 400, { error: 'Este hilo no tiene una carpeta de video propia' })
    if (meta.running || meta.background?.length || meta.pendiente)
      return json(res, 409, { error: 'El agente sigue con este video: espera a que termine.' })
    const bloqueo = sessions.bloqueoEspera(meta.id, '')
    if (bloqueo) return json(res, 409, { error: bloqueo })
    const { antes, nueva } = otraVersion(meta, sessions)
    sessions.steer(
      meta.id,
      `Haz otra versión de este video, distinta de la actual: el mismo tema, formato y duración, con otro enfoque (otra idea visual, otro ritmo, otra música). ` +
        `No toques la actual, que se queda en la carpeta «${antes}»: trabaja desde ahora en la carpeta «${nueva}», que ya está creada junto a ella, y copia de «${antes}» solo lo que quieras reutilizar. ` +
        `Deja en «${nueva}» todos los archivos de la nueva versión, con los nombres de siempre, como en un video nuevo.`
    )
    avisar({ type: 'etapas', sessionId: meta.id })
    return json(res, 200, { carpeta: nueva })
  }

  // La edición a mano del video (`edicion.json`, V8): lo que el usuario cambia en el editor y no es del agente. Va en
  // `public/`: el motor la relee sin recompilar y, si no existe (videos de antes), todo queda por omisión. El agente la
  // lee como cualquier archivo de la carpeta.
  if (m[2] === 'edicion') {
    if (!card?.etapas?.length || !carpetaDe(meta))
      return json(res, 400, { error: 'Este hilo no tiene una carpeta de video propia' })
    const edicion = edicionValida(await cuerpo(req, PedidoEdicion, { max: MAX_EDICION }))
    if (!edicion) return json(res, 400, { error: 'edicion.json no tiene la forma esperada' })
    const destino = join(folder, 'public', 'edicion.json')
    mkdirSync(join(folder, 'public'), { recursive: true })
    // Lo cambiado en las capas del estilo (`capas`, Spec 15.P) lo escribe solo el guardado del Editor
    // (`guardarCapasDelEstilo` de `server/recortes.ts`): aquí se queda el del disco, llegue lo que llegue.
    let capas: unknown
    try {
      capas = JSON.parse(readFileSync(destino, 'utf8'))?.capas
    } catch {}
    const texto = `${JSON.stringify(capas === undefined ? edicion : { ...edicion, capas }, null, 2)}\n`
    // La vista previa ya la tiene: el Inspector se la mandó al monitor al cambiarla. El motor no la hace releer.
    edicionEscrita(folder, texto)
    guardar(destino, texto)
    // Las frases de subtítulos editadas a mano viven aquí (`subtitulos.frases`): el GET de recortes las fusiona con
    // la declaración, así que se reavisa para que la línea de tiempo y el inspector muestren el contenido nuevo ya.
    avisar({ type: 'recortes', proyecto: folder, evento: 'timeline' })
    return json(res, 200, { ok: true })
  }

  // El render final sin agente (`final.py` de la skill): con la edición a mano ya guardada en `public/`, el MP4 sale con
  // ella. Solo si la card tiene carpeta propia y su skill trae ese script; un render a la vez por hilo y nunca con el
  // agente trabajando (los dos escribirían el mismo `out/`).
  if (m[2] === 'renderizar') {
    const final = finalDe(card)
    if (!card?.etapas?.length || !carpetaDe(meta) || !final)
      return json(res, 400, { error: 'Este video no se puede renderizar desde aquí' })
    if (req.method === 'GET') {
      const r = rendersVivos.get(meta.id)
      const corriendo = !!r && r.fin === undefined
      // El barrido de entradas no hace falta mientras corre (y es lo caro): se mira al terminar.
      const estado = corriendo ? { sinVideo: false } : renderEstado(folder)
      return json(res, 200, {
        disponible: true,
        corriendo,
        desde: r?.inicio,
        fin: r?.fin,
        codigo: r?.codigo,
        error: r?.error,
        progreso: r?.progreso,
        al_dia: !estado.sinVideo && !estado.entrada,
        sin_video: estado.sinVideo,
        entrada: estado.entrada
      })
    }
    if (meta.running || meta.background?.length || meta.pendiente)
      return json(res, 409, { error: 'El agente sigue con este video: espera a que termine.' })
    const previo = rendersVivos.get(meta.id)
    if (previo && previo.fin === undefined) return json(res, 409, { error: 'Ya hay un render en curso.' })
    const estado = renderEstado(folder)
    if (!estado.sinVideo && !estado.entrada)
      return json(res, 409, { error: 'El video ya está renderizado con lo último: edita algo para que cambie.' })
    const r: RenderVivo = { inicio: Date.now(), cola: [] }
    rendersVivos.set(meta.id, r)
    const hijo = spawn(rutaPython(), ['-B', '-X', 'utf8', final], {
      cwd: folder,
      env: { ...process.env, HERMIT_SKILLS: SKILLS }
    })
    const oir = (d: Buffer) => {
      for (const l of d.toString('utf8').split('\n')) {
        const t = l.trim()
        if (!t) continue
        // `render.cjs` dice el avance del render («30 % (faltan 1 min)»): se muestra en el botón.
        const pct = /^(\d{1,3}) %/.exec(t)
        if (pct) r.progreso = Math.min(100, +pct[1])
        r.cola.push(t)
        if (r.cola.length > 40) r.cola.shift()
      }
    }
    hijo.stdout?.on('data', oir)
    hijo.stderr?.on('data', oir)
    hijo.on('error', (e) => {
      r.fin = Date.now()
      r.codigo = 1
      r.error = `No se pudo lanzar el render: ${e.message}`
    })
    hijo.on('close', (codigo) => {
      r.fin = Date.now()
      r.codigo = codigo ?? 1
      if (codigo) r.error = r.cola.slice(-3).join(' · ') || `El render salió con código ${codigo}`
      // El MP4 nuevo lo ve la vigilancia de la carpeta; si falló, el estado queda para quien pregunte.
      avisarCarpeta(folder)
    })
    return json(res, 202, { ok: true })
  }

  // El motor en vivo: su página lee lo de `public/` por la ruta de la vista en vivo.
  if (m[2] === 'motor') return servirMotor(res, folder, m[3], `/api/sessions/${meta.id}/vivo`)

  // Solo sirve lo que está dentro de la carpeta de la sesión. La vista en vivo va por ruta y no por `?ruta=`: su página
  // pide su script y los archivos de `public/` con rutas relativas, que no llevan `?t=`, así que no se guardan.
  const vivo = m[2] === 'vivo'
  const file = resolve(folder, vivo ? decodeURIComponent(m[3]) : (url.searchParams.get('ruta') ?? ''))
  if (!file.startsWith(resolve(folder) + sep)) return json(res, 403, { error: 'Fuera de la carpeta' })
  if (m[2] === 'onda') return servirOnda(res, file)
  if (url.searchParams.has('mini') && IMAGE_TYPES[extname(file).toLowerCase()]) {
    // Los `_` son temporales de descarga en curso (el nombre final llega al terminar): su miniatura fallaría
    // con datos a medias; se sirve la imagen tal cual y cuando ya está completa se miniaturiza sola.
    const mini = basename(file).startsWith('_')
      ? file
      : await miniatura(file).catch((e) => {
          if (existsSync(file)) console.error(`La miniatura de ${file} falló: ${mensaje(e)}`)
          return file
        })
    return servir(req, res, mini)
  }
  return servir(req, res, file, vivo ? 'no-cache' : undefined, url.searchParams.get('descarga') ?? undefined)
}

/**
 * Manda un archivo del disco. Los videos se piden por tramos para poder adelantarlos. Va con su fecha y su huella (tamaño
 * y fecha al milisegundo, como nginx): con `no-cache`, el navegador pregunta cada vez si cambió y, si no, se le contesta
 * 304 sin volver a mandarlo. La vista en vivo carga así cientos de MB de `public/` sin bajarlos en cada recarga. Con
 * `descarga`, el navegador lo guarda con ese nombre en vez de abrirlo.
 */
export function servir(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  cache = 'max-age=31536000, immutable',
  descarga?: string
): true {
  let st: Stats
  try {
    st = statSync(file)
  } catch {
    return json(res, 404, { error: 'No existe' })
  }
  const { size } = st
  const etag = `"${size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`
  const fecha = st.mtime.toUTCString()
  // La ruta lleva `?t=<mtime>`: si el archivo cambia, cambia la URL. La de la vista en vivo no: esa pregunta.
  const validar = { etag, 'last-modified': fecha, 'cache-control': cache }
  const tiene = req.headers['if-none-match']
  if (
    tiene
      ? tiene.split(/\s*,\s*/).some((e) => e === '*' || e.replace(/^W\//, '') === etag)
      : req.headers['if-modified-since'] === fecha
  ) {
    res.writeHead(304, validar)
    res.end()
    return true
  }
  const head: Record<string, string> = {
    'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'accept-ranges': 'bytes',
    ...validar
  }
  if (descarga) {
    // Un nombre de archivo, sin rutas ni lo que Windows no deja; las tildes van aparte, que la cabecera es ASCII.
    const nombre = basename(descarga.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-')) || basename(file)
    head['content-disposition'] =
      `attachment; filename="${nombre.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(nombre)}`
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
  // Un tramo de lo que el navegador ya tiene a medias (`If-Range`) solo vale si el archivo no cambió; si cambió, va entero.
  const otro = req.headers['if-range'] && req.headers['if-range'] !== etag && req.headers['if-range'] !== fecha
  if (!range || (!range[1] && !range[2]) || otro) {
    res.writeHead(200, { ...head, 'content-length': size })
    createReadStream(file).pipe(res)
    return true
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
  if (start > end) {
    res.writeHead(416, { 'content-range': `bytes */${size}` })
    res.end()
    return true
  }
  res.writeHead(206, { ...head, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}` })
  createReadStream(file, { start, end }).pipe(res)
  return true
}
