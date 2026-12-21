import { execFile } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import {
  hashNombre,
  movimientoDeImagenON,
  MODOS_IMAGEN_VIDEO,
  SEGUNDOS_VIDEO,
  segundosVideo,
  type ModoImagenVideo
} from '../shared/imagen-video.ts'
import { CATEGORIA_GENERAL } from '../shared/tipos-musica.ts'

export { MODOS_IMAGEN_VIDEO, SEGUNDOS_VIDEO, segundosVideo }
import { carpetaSkill } from './skills.ts'
import { BANDERAS, rutaPythonHermit } from './requisitos.ts'
import { guardar } from './disco.ts'
import { nombreAdjunto } from './agent.ts'

const execFileP = promisify(execFile)

/**
 * El video de una imagen para las redes: `<nombre>-video.mp4`, junto a ella en su carpeta. Es un video de 5 a 20 s
 * (6 por defecto) con un movimiento suave (acercamiento o alejamiento con paneo leve, con easing — no el zoom
 * lineal de antes), del mismo
 * tamaño que la imagen (como máximo 1080×1920, nunca lo corta) y con una cama de música sintetizada debajo
 * (`musica.py` de video-base, una semilla distinta por imagen; si no se puede generar, el video sale sin sonido).
 * Entra en la misma cola que los videos —TikTok y los Reels de Instagram no publican fotos— y en «Mis videos» se
 * programa igual. La imagen sigue siendo la pieza; el mp4 es solo su versión para publicar.
 */

/** La ruta del video de una imagen: `<carpeta>/<nombre>-video.mp4`. */
export const videoDe = (rutaImagen: string) =>
  join(dirname(rutaImagen), `${basename(rutaImagen, extname(rutaImagen))}-video.mp4`)

/** La imagen de un video derivado: `foto-video.mp4` → `foto.png` (o .jpg/.jpeg/.webp), si está en su misma carpeta. */
export function imagenDe(video: string): string | undefined {
  const m = /^(.*)-video\.mp4$/i.exec(basename(video))
  if (!m) return undefined
  const dir = dirname(video)
  for (const ext of ['.png', '.jpg', '.jpeg', '.webp']) {
    const candidata = join(dir, m[1] + ext)
    if (existsSync(candidata)) return candidata
  }
  return undefined
}

/**
 * El video de la imagen, si existe y no quedó viejo: si la imagen es más nueva que el mp4 (se regeneró), el video es de
 * la versión anterior y no cuenta — hay que volver a pasarlo.
 */
export function videoListo(rutaImagen: string): string | undefined {
  const video = videoDe(rutaImagen)
  try {
    return statSync(video).mtimeMs >= statSync(rutaImagen).mtimeMs ? video : undefined
  } catch {
    return undefined
  }
}

/** El tamaño del video, leído del stream de vídeo (como `vertical` en redes). `undefined` si no se pudo. */
async function tamano(ruta: string): Promise<{ w: number; h: number } | undefined> {
  try {
    const { stdout } = await execFileP('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-of',
      'csv=p=0',
      ruta
    ])
    const [w, h] = stdout.trim().split(',').map(Number)
    return w > 0 && h > 0 ? { w, h } : undefined
  } catch {
    return undefined
  }
}

const par = (n: number) => Math.max(2, Math.round(n / 2) * 2)

/* ---------- El movimiento: de 5 a 20 s a 30 fps con easing y variedad por imagen ---------- */

const FPS = 30

/** El filtro de movimiento y acabado: escala al doble (para que el zoom no muestre bordes), zoompan con easing y
 *  paneo (o latido en el modo «respiro»), luego el acabado de edición —ligero contraste y saturación, enfoque,
 *  grano, viñeta y un fundido de salida como el de la música—. */
function filtroVideo(w: number, h: number, modo: ModoImagenVideo, segundos: number): string {
  const cuadros = segundos * FPS
  /** `on` del zoompan va de 0 a cuadros-1; T la lleva a 0→1 para el easing. */
  const T = `on/${cuadros - 1}`
  /** Smoothstep: el movimiento arranca y frena suave, no a velocidad constante como el zoom lineal de antes. */
  const SUAVE = `(${T})*(${T})*(3-2*(${T}))`
  // Con `latido` el zoom late como un corazón (seno al cubo: golpe seco y reposo); con `onda` late suave; si no, va de z0 a z1 con easing. El paneo usa el mismo progreso suave.
  const z = modo.latido
    ? `(1.09+0.06*sin(2*PI*${T}*${modo.latido})*sin(2*PI*${T}*${modo.latido})*sin(2*PI*${T}*${modo.latido}))`
    : modo.onda
      ? `(1.10+0.035*sin(2*PI*${T}*${modo.onda}))`
      : `(${modo.z0}+(${modo.z1}-${modo.z0})*${SUAVE})`
  // x/y son la esquina del recuadro dentro de la imagen: centrado más el paneo, que crece con el espacio libre.
  const libreX = `(iw-iw/(${z}))`
  const libreY = `(ih-ih/(${z}))`
  const x = `${libreX}/2+${libreX}*${modo.px}*(${SUAVE}-0.5)`
  const y = `${libreY}/2+${libreY}*${modo.py}*(${SUAVE}-0.5)`
  return [
    `scale=${w * 2}:${h * 2}`,
    `zoompan=z='${z}':x='${x}':y='${y}':d=${cuadros}:s=${w}x${h}:fps=${FPS}`,
    'eq=contrast=1.07:saturation=1.08:gamma=1.01',
    'unsharp=5:5:0.35',
    'noise=alls=6:allf=t',
    'vignette',
    // Sin fundido de entrada: el primer cuadro es la portada que TikTok y Reels enseñan, y con el fundido salía negro.
    `fade=t=out:st=${segundos - 0.5}:d=0.5`,
    'format=yuv420p'
  ].join(',')
}

/* ---------- La música: una cama sintetizada de 6 s, de uno de los diez humores de `cama.py` ---------- */

// Los Python que pueden correr la música sintetizada: el propio de Hermit (python-build-standalone, en cualquier SO)
// y luego los del sistema — `python3` en Mac/Linux, `python`/`py` en Windows. El que no exista simplemente falla y sigue.
const PYTHONES = ['python', 'python3', 'py']
/** Los humores de `cama.py` (`--humor`): la lista de músicas posibles de una imagen a video. */
const HUMORES = [
  'epic',
  'chill',
  'dark',
  'pop',
  'corporativo',
  'tropical',
  'cinematic',
  'suspenso',
  'edm',
  'ambient'
] as const
type Humor = (typeof HUMORES)[number]
/** El último humor asignado: el siguiente al azar no lo repite (dos videos seguidos no suenan igual). */
let ultimoHumor: Humor | undefined
/** El humor que se escuchó en la vista previa de cada imagen: al pasarla a video suena esa misma, no otra al azar. */
const humoresDe = new Map<string, Humor>()

/**
 * El humor de una música: el pedido (una vista previa o una elección) si es válido; si no, uno al azar que no
 * repita el anterior. Cada llamada nueva deja `ultimoHumor` en el elegido.
 */
function elegirHumor(pedida?: string): Humor {
  if (pedida && (HUMORES as readonly string[]).includes(pedida)) {
    ultimoHumor = pedida as Humor
    return ultimoHumor
  }
  let h: Humor
  do {
    h = HUMORES[Math.floor(Math.random() * HUMORES.length)]
  } while (h === ultimoHumor)
  ultimoHumor = h
  return h
}

/** Genera `segundos` de música sintetizada en `salida`: primero la cama de clip (`cama.py`, una pieza que suena
 *  sola, con el humor que elige la semilla) y, si no se puede, la cama genérica de `musica.py`. `undefined` si
 *  ninguna de las dos corrió (sin Python o sin numpy/scipy: el video sale sin música). */
async function musica(segundos: number, salida: string, semilla: number, humor?: Humor): Promise<string | undefined> {
  const base = carpetaSkill('video-base')
  const scripts = base && join(base, 'scripts')
  if (!scripts || !existsSync(scripts)) return undefined
  for (const [script, extra] of [
    [join(scripts, 'cama.py'), ['--semilla', String(semilla), ...(humor ? ['--humor', humor] : [])]],
    [join(scripts, 'musica.py'), ['--semilla', String(semilla)]]
  ] as const) {
    if (!existsSync(script)) continue
    const pythons = [...new Set([rutaPythonHermit(), ...PYTHONES].filter((p): p is string => !!p))]
    for (const py of pythons) {
      try {
        await execFileP(py, [...BANDERAS, script, String(segundos), salida, ...extra], { timeout: 90_000 })
        return existsSync(salida) ? salida : undefined
      } catch {
        // Sin ese Python (o sin numpy/scipy): se prueba el siguiente; si ninguno sirve, el video sale sin música.
      }
    }
  }
  return undefined
}

/* ---------- La biblioteca de música: `data/musica/*.mp3` — pistas reales sin copyright, las que elijas ---------- */

/** La raíz de la app (como en `server/index.ts`): la biblioteca vive en `data/musica/`, que cada quien puede llenar. */
const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..')
/** La carpeta de la biblioteca: el compositor la manda en la línea `Música:` para que el agente encuentre las pistas. */
export const CARPETA_MUSICA = join(APP, 'data', 'musica')
const EXTES_PISTA = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.aac', '.flac'])
/** El nombre de una pista como se ve en la lista: `epic-strings` → «Epic strings». */
const tituloPista = (nombre: string) => {
  const t = basename(nombre, extname(nombre)).replace(/[-_]+/g, ' ').trim()
  return t ? t[0].toUpperCase() + t.slice(1) : nombre
}

/* ---------- Las categorías: `data/musica/categorias.json` — {archivo: categoría}, lo que no esté va a «General» ---------- */

const ARCHIVO_CATEGORIAS = join(CARPETA_MUSICA, 'categorias.json')

function leerCategorias(): Record<string, string> {
  try {
    const mapa: unknown = JSON.parse(readFileSync(ARCHIVO_CATEGORIAS, 'utf8'))
    return mapa && typeof mapa === 'object' && !Array.isArray(mapa) ? (mapa as Record<string, string>) : {}
  } catch {
    return {}
  }
}

/** La categoría de una pista (las que no tienen asignada, «General»). */
export function categoriaDe(nombre: string): string {
  const c = leerCategorias()[basename(nombre)]?.trim()
  return c || CATEGORIA_GENERAL
}

/**
 * Cambia la categoría de una pista de la biblioteca. `categoria` vacía o «General» la deja sin asignar (vuelve a
 * «General»); cualquier otra se guarda tal cual (máx. 40 letras, sin saltos de línea). Devuelve `false` si la pista
 * no está en la biblioteca.
 */
export function ponerCategoria(nombre: string, categoria: string): boolean {
  const archivo = basename(nombre)
  if (!listaPistas().some((p) => p.nombre === archivo)) return false
  const limpia = categoria.trim().slice(0, 40)
  const mapa = leerCategorias()
  if (!limpia || limpia === CATEGORIA_GENERAL) delete mapa[archivo]
  else mapa[archivo] = limpia
  mkdirSync(CARPETA_MUSICA, { recursive: true })
  guardar(ARCHIVO_CATEGORIAS, JSON.stringify(mapa, null, 2))
  return true
}

/** Las pistas de la biblioteca, por nombre de archivo (sin la extensión del formato). `[]` si la carpeta no existe. */
export function listaPistas(): { nombre: string; titulo: string }[] {
  try {
    return readdirSync(CARPETA_MUSICA, { withFileTypes: true })
      .filter((d) => d.isFile() && EXTES_PISTA.has(extname(d.name).toLowerCase()))
      .map((d) => ({ nombre: d.name, titulo: tituloPista(d.name) }))
      .sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'))
  } catch {
    return []
  }
}

/** La ruta de una pista por su nombre (con o sin extensión), solo si está en la biblioteca (nada de rutas de fuera). */
export function archivoDePista(nombre: string): string | undefined {
  const n = basename(nombre)
  if (!/^[\w .()-]+$/.test(n)) return undefined
  const ext = extname(n).toLowerCase()
  const base = ext ? n.slice(0, -ext.length) : n
  if (ext && !EXTES_PISTA.has(ext)) return undefined
  for (const e of ext ? [ext] : [...EXTES_PISTA]) {
    const ruta = join(CARPETA_MUSICA, base + e)
    if (existsSync(ruta)) return ruta
  }
  return undefined
}

/** La duración de cada pista (segundos), medida una vez con ffprobe y recordada. */
const duraciones = new Map<string, number>()
async function duracionDe(ruta: string): Promise<number | undefined> {
  const ya = duraciones.get(ruta)
  if (ya !== undefined) return ya
  try {
    const { stdout } = await execFileP('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      ruta
    ])
    const d = Number(stdout.trim())
    if (d > 0) {
      duraciones.set(ruta, d)
      return d
    }
  } catch {
    // Sin medida no pasa nada: la pista se lista igual.
  }
  return undefined
}

/** Las pistas de la biblioteca con su duración, categoría y ruta (`archivo`), para Opciones → Música y el compositor. */
export async function pistasDeBiblioteca(): Promise<
  { nombre: string; titulo: string; categoria: string; segundos?: number; archivo?: string }[]
> {
  return Promise.all(
    listaPistas().map(async (p) => {
      const ruta = archivoDePista(p.nombre)
      return {
        ...p,
        categoria: categoriaDe(p.nombre),
        segundos: ruta ? await duracionDe(ruta) : undefined,
        archivo: ruta
      }
    })
  )
}

/** El tope de una pista subida: 100 MB (un mp3 de canción ronda los 10–30). */
const MAX_PISTA = 100_000_000

/**
 * Guarda en `data/musica/` una pista que sube el usuario (el cuerpo crudo del POST). El nombre se limpia como los
 * adjuntos y, si ya hay uno igual, se le pone `-2`, `-3`… Antes de aceptarla se comprueba que el archivo sea audio de
 * verdad (ffprobe: tiene que tener una pista de sonido) y que no pase de 100 MB; si no, no queda nada en disco.
 * Devuelve el nombre guardado; `undefined` si la extensión no es de audio, el contenido no suena o la escritura falló.
 */
export async function subirPista(req: IncomingMessage, nombre: string): Promise<string | undefined> {
  const ext = extname(nombre).toLowerCase()
  if (!EXTES_PISTA.has(ext)) return undefined
  if (Number(req.headers['content-length'] ?? 0) > MAX_PISTA) {
    req.resume()
    return undefined
  }
  const limpio = nombreAdjunto(basename(nombre)) || `pista${ext}`
  const base = basename(limpio, extname(limpio))
  const extension = extname(limpio).toLowerCase() || ext
  mkdirSync(CARPETA_MUSICA, { recursive: true })
  let destino = join(CARPETA_MUSICA, base + extension)
  for (let n = 2; existsSync(destino); n++) destino = join(CARPETA_MUSICA, `${base}-${n}${extension}`)
  try {
    // El tamaño se cuenta al vuelo: el `content-length` puede faltar o mentir (un chunked no lo trae).
    let bytes = 0
    await new Promise<void>((ok, fail) => {
      req.on('data', (trozo: Buffer) => {
        bytes += trozo.length
        if (bytes > MAX_PISTA) {
          req.destroy()
          fail(new Error('pista demasiado grande'))
        }
      })
      req.pipe(createWriteStream(destino)).on('finish', ok).on('error', fail)
    })
    // Que sea audio de verdad: un ejecutable o texto renombrado a .mp3 no tiene pista de sonido.
    const { stdout } = await execFileP('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'a:0',
      '-show_entries',
      'stream=codec_type',
      '-of',
      'csv=p=0',
      destino
    ])
    if (!stdout.includes('audio')) throw new Error('no es audio')
    return basename(destino)
  } catch {
    try {
      unlinkSync(destino)
    } catch {}
    return undefined
  }
}

/** La última pista al azar: el siguiente no repite (dos videos seguidos no suenan igual). */
let ultimaPista = -1
/** Una pista al azar de la biblioteca, distinta de la anterior; `undefined` si no hay ninguna. */
function pistaAleatoria(): { nombre: string; ruta: string } | undefined {
  const pistas = listaPistas()
  if (!pistas.length) return undefined
  let i = Math.floor(Math.random() * pistas.length)
  if (pistas.length > 1 && i === ultimaPista) i = (i + 1) % pistas.length
  ultimaPista = i
  const ruta = archivoDePista(pistas[i].nombre)
  return ruta ? { nombre: pistas[i].nombre, ruta } : undefined
}

/**
 * `segundos` de una pista de la biblioteca en `salida` (wav): la pista en bucle si es más corta, cortada justo a la
 * duración. Las subidas/bajadas de volumen las pone el mezclador del video, como con la música sintetizada.
 */
async function wavDePista(segundos: number, salida: string, ruta: string): Promise<string | undefined> {
  try {
    await execFileP('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-stream_loop',
      '-1',
      '-i',
      ruta,
      '-t',
      String(segundos),
      '-vn',
      '-ac',
      '2',
      '-ar',
      '44100',
      salida
    ])
    return existsSync(salida) ? salida : undefined
  } catch {
    return undefined
  }
}

/**
 * Pasa una imagen a video (de 5 a 20 s —6 por defecto—, 30 fps, movimiento con easing —acercar, alejar o paneo en
 * diagonal según el nombre—, grano y viñeta, y música debajo que dura lo mismo: la pista elegida o una al azar de
 * `data/musica/`, o la sintetizada si no hay biblioteca; `conMusica: false` la quita). Sin `salida`, queda en
 * `<nombre>-video.mp4` junto a la imagen; con ella, en esa ruta (así las del estudio de Imágenes caen en su propia
 * carpeta de videos). Si ya hay uno se rehace: es lo que se pide al pulsarlo. Devuelve la ruta del mp4.
 */
export async function imagenAVideo(
  rutaImagen: string,
  salida = videoDe(rutaImagen),
  opciones?: { conMusica?: boolean; humor?: string; pista?: string; segundos?: number; modo?: number; volumen?: number }
): Promise<string> {
  const medida = (await tamano(rutaImagen)) ?? { w: 1024, h: 1024 }
  // Que quepa en 1080×1920 sin cortar el encuadre; nunca más de 2× (una imagen chica no se estira de más).
  const escala = Math.min(1080 / medida.w, 1920 / medida.h, 2)
  const w = par(medida.w * escala)
  const h = par(medida.h * escala)
  const segundos = segundosVideo(opciones?.segundos)

  const nombre = basename(rutaImagen)
  const semilla = hashNombre(nombre)
  const modo = movimientoDeImagenON(nombre, opciones?.modo)
  const wavTmp = join(tmpdir(), `hermit-musica-${process.pid}-${semilla}.wav`)
  const args = ['-nostdin', '-v', 'error', '-y', '-i', rutaImagen]

  // El volumen (0–100, 100 por defecto) baja el objetivo de la normalización: 50 ≈ −20 LUFS en vez de −14.
  const volumen =
    typeof opciones?.volumen === 'number' && Number.isFinite(opciones.volumen)
      ? Math.min(100, Math.max(0, opciones.volumen))
      : 100

  let conMusica = false
  let wav: string | undefined
  if (opciones?.conMusica !== false && volumen > 0) {
    // La música: la pista elegida o una al azar de `data/musica/`; si no hay biblioteca (o falla), la sintetizada.
    const pista = (opciones?.pista && archivoDePista(opciones.pista)) || pistaAleatoria()?.ruta
    if (pista) wav = await wavDePista(segundos, wavTmp, pista)
    if (!wav) {
      const humor = elegirHumor(opciones?.humor ?? humoresDe.get(rutaImagen))
      wav = await musica(segundos, wavTmp, semilla, humor)
    }
  }
  if (wav) {
    conMusica = true
    args.push('-i', wav)
    args.push(
      '-filter_complex',
      `[0:v]${filtroVideo(w, h, modo, segundos)}[v];` +
        `[1:a]afade=t=in:st=0:d=0.4,afade=t=out:st=${segundos - 0.5}:d=0.5,loudnorm=I=${(-14 + (volumen >= 100 ? 0 : 20 * Math.log10(volumen / 100))).toFixed(1)}:TP=-1.5:LRA=11[a]`,
      '-map',
      '[v]',
      '-map',
      '[a]'
    )
  } else {
    args.push('-vf', filtroVideo(w, h, modo, segundos), '-an')
  }

  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20')
  if (conMusica) args.push('-c:a', 'aac', '-b:a', '128k')
  args.push('-movflags', '+faststart', conMusica ? '-shortest' : '', salida)
  try {
    await execFileP(
      'ffmpeg',
      args.filter((a) => a !== '')
    )
  } finally {
    try {
      unlinkSync(wavTmp)
    } catch {
      // El wav puede no existir si la música no se generó.
    }
  }
  return salida
}

/**
 * La pista de la biblioteca recortada (o en bucle) a `segundos`, para escucharla en el diálogo antes de elegirla:
 * es exactamente el tramo que sonaría en el video. `undefined` si la pista no existe o ffmpeg falló.
 */
export async function previaPista(nombre: string, segundos: number): Promise<string | undefined> {
  const ruta = archivoDePista(nombre)
  if (!ruta) return undefined
  const salida = join(
    tmpdir(),
    `hermit-musica-previa-pista-${basename(nombre, extname(nombre))}-${segundosVideo(segundos)}.wav`
  )
  return existsSync(salida) ? salida : ((await wavDePista(segundosVideo(segundos), salida, ruta)) ?? undefined)
}

/** Las que ya se probaron y no dieron música (sin Python o sin numpy): no se vuelve a intentar en cada vista previa. */
const musicaFallo = new Set<string>()

/**
 * La música que sonaría en el video de esa imagen, para escucharla antes de pasarlo: el mismo wav (misma semilla
 * y duración), guardado en el temporal por imagen. `undefined` si no se pudo generar.
 */
export async function previaMusica(rutaImagen: string, segundos?: number): Promise<string | undefined> {
  segundos = segundosVideo(segundos)
  const semilla = hashNombre(basename(rutaImagen))
  // El humor queda guardado para esa imagen: si luego se pasa a video, suena esta misma, no otra al azar.
  const humor = elegirHumor(humoresDe.get(rutaImagen))
  humoresDe.set(rutaImagen, humor)
  const clave = `${semilla}-${humor}-${segundos}`
  if (musicaFallo.has(clave)) return undefined
  const salida = join(tmpdir(), `hermit-musica-previa-${clave}.wav`)
  if (!existsSync(salida)) {
    const wav = await musica(segundos, salida, semilla, humor)
    if (!wav) {
      musicaFallo.add(clave)
      return undefined
    }
  }
  return salida
}
