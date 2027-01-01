/**
 * Lo que el panel Medios del Editor (`web/src/PanelMedios.tsx`) pone en la línea de tiempo desde fuera del proyecto:
 *
 * - **Los sonidos** que traen las skills, en su sitio y de solo lectura (`catalogoSonidos`): cada WAV de una carpeta
 *   `sfx`, `sonidos` o `banco` de `HERMIT_SKILLS`, una vez por contenido (muchos son copias byte a byte entre estilos).
 *   Quedan fuera los que no tienen licencia (`SIN_LICENCIA`) y sus copias.
 * - **La copia al proyecto** (`copiarAlProyecto`): la música de `data/musica` y los sonidos se copian a `audio/` del
 *   proyecto al añadirlos, para que la vista previa, la onda y el export los lean de ahí y el proyecto no dependa de la
 *   biblioteca. El nombre sale del contenido (`medio-<hash>.ext`): añadir lo mismo dos veces reusa la copia, y solo se
 *   copia lo que se usa.
 * - **La limpieza** (`limpiarCopias`): al abrir el proyecto, cuando aún no hay historial de deshacer que pueda volver a
 *   pedirlas, se borran las copias que `recortes.json` ya no usa. Solo las del panel (su nombre lo dice):
 *   nunca los clips, lo que deja el agente ni lo que el usuario importa.
 * - **Importar** un audio de la computadora (`importarAudio`): el cuerpo crudo del POST, como «Añadir música», con el
 *   mismo tope y la misma comprobación (`subirPista`), a `audio/` del proyecto.
 * - **Armar a mano** (Spec 15.I): `importarMedio` también guarda videos en `videos/` y fotos en `imagenes/` (el mismo
 *   tope, y ffprobe dice si son de verdad y, de un video, su tamaño y sus cuadros por segundo), y una foto de «Mis
 *   imágenes» se copia por contenido a `imagenes/` (`copiarImagenAlProyecto`). La limpieza guarda la que nombra una
 *   fuente o una imagen encima (Spec 15.J1) de `recortes.json`, y las que mandó «Usar en video»
 *   (`server/recortes/enviadas.ts`).
 * - **Lo que va en lugar de una foto o un clip del estilo** (issue 662): `importarMaterial` y `copiarMaterial` lo dejan en
 *   `public/tuyo/`, donde lo lee la plantilla, con el nombre de su contenido y lo que mide ya girado. La limpieza lo borra
 *   si `public/edicion.json` ya no lo nombra y hace más de un día que se puso.
 */
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  utimesSync
} from 'node:fs'
import { copyFile, open, readdir, rename, rm, unlink } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { basename, extname, join, relative, sep } from 'node:path'
import { promisify } from 'node:util'
import { idioma, langDe } from '../shared/idioma.ts'
import type { MaterialCambiado, MedioImportado } from '../shared/recortes.ts'
import { nombreAdjunto } from './agent.ts'
import { falla, guardarCuerpo } from './http.ts'
import { duracion } from './medios.ts'
import { materialDe } from './recortes/declaracion.ts'
import { CARPETA_IMAGENES, leerEnviadas, PATRON_COPIA_IMAGEN } from './recortes/enviadas.ts'
import { SKILLS } from './skills.ts'
import type { es } from './textos/exportar/es.ts'
import { textos } from './textos/index.ts'
import { subirPista } from './video-de-imagen.ts'

/** Las copias del panel en `audio/`: `medio-` y 16 cifras hexadecimales del contenido. */
const PATRON_COPIA = /^medio-[0-9a-f]{16}\.(mp3|wav|m4a|aac|ogg|flac)$/i
/** Las carpetas del proyecto donde caen las copias y lo importado, además de `CARPETA_IMAGENES`: los audios y los videos. */
const CARPETA_AUDIO = 'audio'
const CARPETA_VIDEOS = 'videos'
/** Lo que se importa a la pista principal (lo que el navegador reproduce y FFmpeg abre), por extensión. */
const EXT_VIDEO_IMPORTAR = new Set(['.mp4', '.mov', '.webm'])
const EXT_IMAGEN_IMPORTAR = new Set(['.png', '.jpg', '.jpeg', '.webp'])
/** Donde van los archivos de la persona que toman el lugar de uno del estilo: en `public/`, que es lo que lee la plantilla. */
const CARPETA_TUYO = join('public', 'tuyo')
/** Una copia de esa carpeta, o una que se quedó a medias de subir. */
const PATRON_TUYO = /^(medio-[0-9a-f]{16}\.\w+|_subiendo-.+)$/i
/** Lo que se guarda una copia que ya nadie nombra: otra ventana, con su deshacer, puede volver a pedirla. */
const UN_DIA = 24 * 3600_000
/** Los códecs que el navegador reproduce siempre. Los demás (el HEVC de un celular) se pasan a H.264 al importarlos. */
const CODECS_WEB = new Set(['h264', 'vp8', 'vp9', 'av1'])
/** El tope de lo importado: el mismo de una pista de música (`subirPista`). */
export const MAX_IMPORTAR = 100_000_000
/** Las carpetas de las skills que guardan sonidos. */
const CARPETAS_SONIDO = new Set(['sfx', 'sonidos', 'banco'])
/** Los dos WAV sin licencia documentada (decisión 3 de la Spec 15): fuera, y con ellos cualquier copia suya. */
export const SIN_LICENCIA = [
  'video-stickman/plantilla/public/stickman/sonidos/musica.wav',
  'video-explicativo/plantilla/public/sfx/pop.wav'
]

export type Sonido = { id: string; nombre: string; grupo: string; ruta: string; segundos: number }

type NombresSonido = (typeof es)['sonidos']
type GrupoSonido = keyof (typeof es)['gruposDeSonido']

/**
 * De qué grupo es cada tipo de sonido, por cómo empieza su archivo. El orden de la lista es el de los grupos. Cómo se
 * llaman, en los textos del área (`gruposDeSonido` y `sonidos`).
 */
const TIPOS: { grupo: GrupoSonido; raices: (keyof NombresSonido)[] }[] = [
  {
    grupo: 'golpes',
    raices: [
      'impact',
      'hit',
      'golpe',
      'subboom',
      'explosion',
      'sub',
      'subtone',
      'boom_profundo',
      'impacto_madera',
      'retumba',
      'tac',
      'trueno',
      'derrumbe'
    ]
  },
  {
    grupo: 'transiciones',
    raices: [
      'whoosh',
      'swish',
      'riser',
      'sweepdown',
      'deslize',
      'entra',
      'sale',
      'silba',
      'whoosh_aire',
      'whoosh_corto',
      'whoosh_rapido'
    ]
  },
  {
    grupo: 'clics',
    raices: [
      'click',
      'clicktrain',
      'tick',
      'bleep',
      'pop',
      'ok',
      'burbuja',
      'mini',
      'enchufe',
      'obturador',
      'reloj',
      'click_suave',
      'interruptor',
      'pop_entrada',
      'pop_gota',
      'tick_cuenta',
      'ui_abrir',
      'ui_activar',
      'ui_cerrar',
      'ui_confirmar'
    ]
  },
  { grupo: 'glitch', raices: ['glitch'] },
  { grupo: 'cierres', raices: ['outro', 'cierre', 'logro', 'campana', 'remate_exito', 'remate_gong'] },
  {
    grupo: 'objetos',
    raices: [
      'cristal',
      'papel',
      'pagina',
      'brillo_cristal',
      'pagina_pasar',
      'corte',
      'moneda',
      'latido',
      'crac',
      'cruje',
      'metal',
      'latigazo',
      'freno',
      'zumba',
      'gira',
      'desliza',
      'estira',
      'traqueteo',
      'timbre'
    ]
  },
  { grupo: 'ambientes', raices: ['viento', 'tormenta', 'hueco', 'ciudad', 'motor', 'temblor'] },
  { grupo: 'otros', raices: [] }
]

/** El grupo y el tipo de un archivo de sonido: `impact_1.wav` → `golpes`, `impact`. Uno sin tipo se llama como él. */
function tipoDe(archivo: string): { grupo: GrupoSonido; tipo?: keyof NombresSonido; nombre: string } {
  const raiz = basename(archivo, extname(archivo))
    .toLowerCase()
    .replace(/[_-]?\d+$/, '')
  for (const { grupo, raices } of TIPOS) {
    const tipo = raices.find((r) => r === raiz)
    if (tipo) return { grupo, tipo, nombre: raiz }
  }
  const n = raiz.replace(/[_-]+/g, ' ').trim()
  return { grupo: 'otros', nombre: n ? n[0].toUpperCase() + n.slice(1) : archivo }
}

/** El hash del contenido de un archivo (sha256, sin cargarlo entero en memoria). */
function hashDe(ruta: string): Promise<string> {
  return new Promise((ok, mal) => {
    const h = createHash('sha256')
    createReadStream(ruta)
      .on('data', (t) => h.update(t))
      .on('end', () => ok(h.digest('hex')))
      .on('error', mal)
  })
}

/** Los segundos de un WAV leídos de su cabecera (`fmt ` y `data`); `0` si no es un WAV PCM legible. */
async function segundosWav(ruta: string): Promise<number> {
  const f = await open(ruta, 'r')
  try {
    const cab = Buffer.alloc(4096)
    const { bytesRead } = await f.read(cab, 0, cab.length, 0)
    if (bytesRead < 12 || cab.toString('ascii', 0, 4) !== 'RIFF' || cab.toString('ascii', 8, 12) !== 'WAVE') return 0
    let porSegundo = 0
    for (let i = 12; i + 8 <= bytesRead; ) {
      const id = cab.toString('ascii', i, i + 4)
      const largo = cab.readUInt32LE(i + 4)
      if (id === 'fmt ' && i + 16 <= bytesRead) porSegundo = cab.readUInt32LE(i + 16)
      if (id === 'data') return porSegundo > 0 ? largo / porSegundo : 0
      i += 8 + largo + (largo % 2)
    }
    return 0
  } finally {
    await f.close()
  }
}

/** Los WAV de las carpetas de sonido bajo `raiz`, sin entrar en `node_modules` ni carpetas ocultas. */
async function wavsDe(raiz: string): Promise<string[]> {
  const salida: string[] = []
  const recorrer = async (dir: string, enSonidos: boolean) => {
    let entradas: import('node:fs').Dirent[] = []
    try {
      entradas = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entradas) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const ruta = join(dir, e.name)
      if (e.isDirectory()) await recorrer(ruta, enSonidos || CARPETAS_SONIDO.has(e.name.toLowerCase()))
      else if (enSonidos && e.isFile() && extname(e.name).toLowerCase() === '.wav') salida.push(ruta)
    }
  }
  await recorrer(raiz, false)
  return salida.sort()
}

/** Los sonidos de una carpeta de skills, sin decir aún cómo se llaman: eso cambia con el idioma. */
type SonidoLeido = ReturnType<typeof tipoDe> & Pick<Sonido, 'id' | 'ruta' | 'segundos'>
const catalogos = new Map<string, Promise<SonidoLeido[]>>()

/**
 * Los sonidos de las skills, uno por contenido, agrupados y en orden de grupo y nombre. De cada contenido queda el
 * archivo de ruta más corta (el de `video-base` antes que sus copias). Se lee una vez por carpeta de skills, y se nombra
 * y ordena en el idioma de la app cada vez.
 */
export async function catalogoSonidos(raiz = SKILLS): Promise<Sonido[]> {
  let c = catalogos.get(raiz)
  if (!c) {
    c = armarCatalogo(raiz)
    catalogos.set(raiz, c)
    c.catch(() => catalogos.delete(raiz))
  }
  return nombrar(await c)
}

async function armarCatalogo(raiz: string): Promise<SonidoLeido[]> {
  const rutas = await wavsDe(raiz)
  const hashes = await Promise.all(rutas.map(async (r) => ({ ruta: r, hash: await hashDe(r) })))
  const fuera = new Set(
    hashes.filter((h) => SIN_LICENCIA.includes(relative(raiz, h.ruta).split(sep).join('/'))).map((h) => h.hash)
  )
  const porHash = new Map<string, string>()
  for (const { ruta, hash } of hashes) {
    if (fuera.has(hash)) continue
    const ya = porHash.get(hash)
    if (!ya || ruta.length < ya.length || (ruta.length === ya.length && ruta < ya)) porHash.set(hash, ruta)
  }
  return Promise.all(
    [...porHash].map(async ([hash, ruta]) => ({
      id: hash.slice(0, 16),
      ...tipoDe(ruta),
      ruta,
      segundos: Math.round((await segundosWav(ruta).catch(() => 0)) * 100) / 100
    }))
  )
}

/** Los sonidos con el nombre de su grupo y el suyo en el idioma de la app, en orden. */
function nombrar(leidos: SonidoLeido[]): Sonido[] {
  const t = textos('exportar')
  const grupos = TIPOS.map((x) => t.gruposDeSonido[x.grupo])
  const sonidos = leidos.map(({ grupo, tipo, nombre, ...s }) => ({
    ...s,
    nombre: tipo ? t.sonidos[tipo] : nombre,
    grupo: t.gruposDeSonido[grupo]
  }))
  sonidos.sort(
    (a, b) =>
      grupos.indexOf(a.grupo) - grupos.indexOf(b.grupo) ||
      a.nombre.localeCompare(b.nombre, langDe(idioma())) ||
      a.segundos - b.segundos ||
      a.ruta.localeCompare(b.ruta)
  )
  // Los nombres repetidos se numeran: «Impacto 1», «Impacto 2».
  const veces = new Map<string, number>()
  for (const s of sonidos) veces.set(s.nombre, (veces.get(s.nombre) ?? 0) + 1)
  const vistos = new Map<string, number>()
  return sonidos.map((s) => {
    if ((veces.get(s.nombre) ?? 0) < 2) return s
    const n = (vistos.get(s.nombre) ?? 0) + 1
    vistos.set(s.nombre, n)
    return { ...s, nombre: `${s.nombre} ${n}` }
  })
}

/** La ruta de un sonido del catálogo por su `id`; `undefined` si no está. */
export async function archivoDeSonido(id: string, raiz = SKILLS): Promise<string | undefined> {
  return (await catalogoSonidos(raiz)).find((s) => s.id === id)?.ruta
}

/** Un audio del proyecto como lo usa el Editor: `src` relativo a la carpeta del proyecto. */
export type AudioProyecto = { nombre: string; src: string; duracion: number }

/** Si `nombre` (un archivo de `audio/`) es una copia del panel. */
export const esCopia = (nombre: string) => PATRON_COPIA.test(nombre)

/**
 * Copia `origen` a `audio/` del proyecto con el nombre de su contenido, o reusa la copia si ya está. `nombre` es el
 * que se muestra en la línea de tiempo. Escribe a un temporal y lo renombra: nunca queda una copia a medias.
 */
export async function copiarAlProyecto(proyecto: string, origen: string, nombre: string): Promise<AudioProyecto> {
  const archivo = await copiaPorContenido(proyecto, CARPETA_AUDIO, origen, PATRON_COPIA, 'formatoDeAudio')
  const destino = join(proyecto, CARPETA_AUDIO, archivo)
  const segundos = extname(archivo) === '.wav' ? await segundosWav(destino).catch(() => 0) : 0
  return {
    nombre,
    src: `${CARPETA_AUDIO}/${archivo}`,
    duracion: segundos || Math.max(0, (await duracion(destino).catch(() => 0)) || 0)
  }
}

/**
 * Copia una foto de «Mis imágenes» a `imagenes/` del proyecto, como la música: con el nombre de su contenido, una sola
 * vez aunque se añada dos. Así la fuente que la usa es del proyecto y el export no depende de la galería.
 * `ext`: la extensión de la copia, si la de `origen` no dice lo que es.
 */
export async function copiarImagenAlProyecto(
  proyecto: string,
  origen: string,
  nombre: string,
  ext = extname(origen)
): Promise<{ nombre: string; src: string }> {
  const archivo = await copiaPorContenido(
    proyecto,
    CARPETA_IMAGENES,
    origen,
    PATRON_COPIA_IMAGEN,
    'formatoDeImagen',
    ext
  )
  return { nombre, src: `${CARPETA_IMAGENES}/${archivo}` }
}

/**
 * Copia `origen` a `carpeta` del proyecto con el nombre de su contenido (`medio-<hash>.ext`), o reusa la copia si ya
 * está, y devuelve ese nombre. Escribe a un temporal y lo renombra: nunca queda una copia a medias.
 */
async function copiaPorContenido(
  proyecto: string,
  carpeta: string,
  origen: string,
  patron: RegExp,
  noAdmitido: 'formatoDeAudio' | 'formatoDeImagen',
  ext = extname(origen)
): Promise<string> {
  const archivo = `medio-${(await hashDe(origen)).slice(0, 16)}${ext.toLowerCase()}`
  if (!patron.test(archivo)) throw falla(400, 'exportar', noAdmitido)
  const dir = join(proyecto, carpeta)
  mkdirSync(dir, { recursive: true })
  const destino = join(dir, archivo)
  if (!existsSync(destino)) {
    const temporal = `${destino}.${randomUUID()}.tmp`
    try {
      await copyFile(origen, temporal)
      await rename(temporal, destino)
    } catch (e) {
      await unlink(temporal).catch(() => {})
      throw e
    }
  }
  return archivo
}

/** El nombre de archivo de una ruta guardada, venga del sistema que venga, como lo compara la limpieza. */
const nombreDe = (ruta: string) => ruta.slice(Math.max(ruta.lastIndexOf('/'), ruta.lastIndexOf('\\')) + 1).toLowerCase()

/**
 * Los archivos que nombra `recortes.json` del proyecto, por su nombre: cada audio (con el que se le enseña a la persona),
 * cada fuente declarada y cada imagen encima del video (sin él). Una copia se llama por su contenido, así que su nombre
 * basta, diga la ruta lo que diga: si la carpeta se movió, lo guardado puede nombrarla donde estaba (issue 378).
 * `undefined` si el archivo existe y no se lee (entonces no se sabe qué se usa).
 */
function archivosEnUso(proyecto: string): Map<string, string> | undefined {
  try {
    const crudo = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
    const usados = new Map<string, string>()
    const usa = (ruta: unknown, nombre: unknown) => {
      if (typeof ruta !== 'string' || !ruta) return
      const archivo = nombreDe(ruta)
      if (!usados.has(archivo)) usados.set(archivo, typeof nombre === 'string' ? nombre : '')
    }
    for (const a of Array.isArray(crudo?.audios) ? crudo.audios : []) usa(a?.src, a?.nombre)
    for (const f of Array.isArray(crudo?.fuentes) ? crudo.fuentes : []) usa(f?.ruta, '')
    for (const im of Array.isArray(crudo?.imagenes) ? crudo.imagenes : []) usa(im?.src, '')
    return usados
  } catch (e) {
    // Sin `recortes.json` nada usa las copias; uno que no se lee no dice nada y no se borra nada.
    return (e as NodeJS.ErrnoException)?.code === 'ENOENT' ? new Map() : undefined
  }
}

/**
 * La lista de la pestaña Proyecto: las copias del panel salen con el nombre de su audio en la línea, y las que ya nadie
 * usa no salen (se borran al abrir el proyecto). Lo demás, tal cual.
 */
export function conNombresDeCopias<T extends { nombre: string; src: string }>(proyecto: string, audios: T[]): T[] {
  const usados = archivosEnUso(proyecto) ?? new Map<string, string>()
  return audios.flatMap((a) => {
    if (!esCopia(basename(a.src))) return [a]
    const nombre = usados.get(nombreDe(a.src))
    return nombre === undefined ? [] : [{ ...a, nombre: nombre || a.nombre }]
  })
}

/**
 * Borra las copias del panel que `recortes.json` no usa, menos las que mandó «Usar en video». Solo se llama al abrir el proyecto (no hay
 * historial de deshacer que pueda volver a pedirlas). Devuelve los archivos borrados.
 */
export async function limpiarCopias(proyecto: string): Promise<string[]> {
  return [...limpiarTuyo(proyecto), ...(await limpiarDelPanel(proyecto))]
}

/** Las copias de `public/tuyo/` que `public/edicion.json` ya no nombra. Las que no se aplican a nada (el agente cambió esa
 *  foto) siguen nombradas, así que se quedan. Una edición que no se lee no dice nada: no se borra nada. */
function limpiarTuyo(proyecto: string): string[] {
  const dir = join(proyecto, CARPETA_TUYO)
  if (!existsSync(dir)) return []
  const edicion = join(proyecto, 'public', 'edicion.json')
  try {
    if (existsSync(edicion)) JSON.parse(readFileSync(edicion, 'utf8'))
  } catch {
    return []
  }
  const usadas = new Set(
    Object.values(materialDe(proyecto)).map((m) => nombreDe(String((m as { src?: unknown } | null)?.src ?? '')))
  )
  return readdirSync(dir).filter((f) => {
    const ruta = join(dir, f)
    try {
      if (!PATRON_TUYO.test(f) || usadas.has(f.toLowerCase()) || Date.now() - statSync(ruta).mtimeMs < UN_DIA)
        return false
      unlinkSync(ruta)
      return true
    } catch {
      return false
    }
  })
}

async function limpiarDelPanel(proyecto: string): Promise<string[]> {
  const carpetas = [
    { dir: join(proyecto, CARPETA_AUDIO), patron: PATRON_COPIA },
    { dir: join(proyecto, CARPETA_IMAGENES), patron: PATRON_COPIA_IMAGEN }
  ].filter((c) => existsSync(c.dir))
  if (!carpetas.length) return []
  const usadas = archivosEnUso(proyecto)
  if (!usadas) return []
  const borradas: string[] = []
  for (const { dir, patron } of carpetas)
    for (const f of readdirSync(dir)) {
      if (!patron.test(f) || usadas.has(nombreDe(f))) continue
      // Se mira y se borra sin soltar el hilo: una que se manda mientras tanto no se queda apuntada y sin copia.
      if (Object.hasOwn(leerEnviadas(proyecto), f)) continue
      try {
        unlinkSync(join(dir, f))
        borradas.push(f)
      } catch {}
    }
  return borradas
}

/**
 * Guarda en `audio/` del proyecto un audio que sube el usuario (cuerpo crudo), con el tope y la comprobación de la
 * biblioteca de música. Un nombre que pareciera una copia del panel se cambia, para que la limpieza nunca lo toque.
 */
export async function importarAudio(
  req: IncomingMessage,
  proyecto: string,
  nombre: string
): Promise<AudioProyecto | undefined> {
  const limpio = basename(nombre.trim())
  const seguro = esCopia(nombreAdjunto(limpio)) ? `importado-${limpio}` : limpio
  const dir = join(proyecto, CARPETA_AUDIO)
  const guardado = await subirPista(req, seguro, dir)
  if (!guardado) return undefined
  const abs = join(dir, guardado)
  return {
    nombre: basename(guardado, extname(guardado)),
    src: `${CARPETA_AUDIO}/${guardado}`,
    duracion: Math.max(0, (await duracion(abs).catch(() => 0)) || 0)
  }
}

/**
 * Guarda en el proyecto lo que el usuario importa de la computadora (el cuerpo crudo del POST): un audio, como
 * `importarAudio`; un video a `videos/` y una foto a `imagenes/`, que la interfaz pone en la pista principal como fuentes
 * declaradas. El nombre se limpia como el de un adjunto, sin carpetas (nada cae fuera de su carpeta) y sin pisar a otro;
 * uno que pareciera una copia del panel se cambia, para que la limpieza nunca lo toque. Lo que no es de verdad lo que
 * dice su extensión (ffprobe), pasa del tope o no se importa, no queda en disco: `undefined`.
 */
export async function importarMedio(
  req: IncomingMessage,
  proyecto: string,
  nombre: string
): Promise<MedioImportado | undefined> {
  const limpio = nombre.trim().split(/[\\/]/).pop() ?? ''
  const ext = extname(limpio).toLowerCase()
  const medio = EXT_VIDEO_IMPORTAR.has(ext) ? 'video' : EXT_IMAGEN_IMPORTAR.has(ext) ? 'imagen' : undefined
  if (!medio) {
    const audio = await importarAudio(req, proyecto, limpio)
    if (!audio) req.resume()
    return audio && { medio: 'audio', ...audio }
  }
  const dir = join(proyecto, medio === 'video' ? CARPETA_VIDEOS : CARPETA_IMAGENES)
  const adjunto = nombreAdjunto(limpio)
  const archivo = PATRON_COPIA_IMAGEN.test(adjunto) ? `importado-${adjunto}` : adjunto
  const base = basename(archivo, extname(archivo))
  mkdirSync(dir, { recursive: true })
  let destino = join(dir, base + ext)
  for (let n = 2; existsSync(destino); n++) destino = join(dir, `${base}-${n}${ext}`)
  try {
    await guardarCuerpo(req, destino, { max: MAX_IMPORTAR })
  } catch {
    return undefined
  }
  const medida = await medirImagen(destino)
  if (!medida || (medio === 'video' && !(medida.duracion > 0))) {
    await rm(destino, { force: true })
    return undefined
  }
  const guardado = basename(destino)
  const comun = {
    nombre: basename(guardado, ext),
    src: `${medio === 'video' ? CARPETA_VIDEOS : CARPETA_IMAGENES}/${guardado}`
  }
  if (medio === 'imagen') return { medio, ...comun, duracion: 0 }
  return { medio, ...comun, duracion: medida.duracion, ancho: medida.ancho, alto: medida.alto, fps: medida.fps }
}

/** Lo que contesta importar una foto o un clip para un hueco del estilo: lo suyo de `MaterialCambiado`. */
export type MaterialImportado = Pick<MaterialCambiado, 'src' | 'tipo' | 'nombre' | 'ancho' | 'alto' | 'dura'>

/**
 * Guarda en `public/tuyo/` la foto o el clip que sube la persona (cuerpo crudo) para ponerlo en lugar de uno del estilo.
 * Se comprueba como lo que importa `importarMedio`; lo que no vale no queda en disco: `undefined`.
 */
export async function importarMaterial(
  req: IncomingMessage,
  proyecto: string,
  nombre: string
): Promise<MaterialImportado | undefined> {
  const limpio = nombre.trim().split(/[\\/]/).pop() ?? ''
  const ext = extname(limpio).toLowerCase()
  if (!EXT_VIDEO_IMPORTAR.has(ext) && !EXT_IMAGEN_IMPORTAR.has(ext)) {
    req.resume()
    return undefined
  }
  const dir = join(proyecto, CARPETA_TUYO)
  mkdirSync(dir, { recursive: true })
  const subido = join(dir, `_subiendo-${randomUUID()}${ext}`)
  try {
    await guardarCuerpo(req, subido, { max: MAX_IMPORTAR })
    return await materialDesde(proyecto, subido, limpio)
  } catch {
    return undefined
  } finally {
    await rm(subido, { force: true })
  }
}

/** Copia una foto de «Mis imágenes» a `public/tuyo/`, para lo mismo. */
export async function copiarMaterial(
  proyecto: string,
  origen: string,
  nombre: string
): Promise<MaterialImportado | undefined> {
  return materialDesde(proyecto, origen, nombre)
}

/** Deja `origen` en `public/tuyo/` con el nombre de su contenido, una sola vez, y lo mide. */
async function materialDesde(proyecto: string, origen: string, nombre: string): Promise<MaterialImportado | undefined> {
  const ext = extname(origen).toLowerCase()
  const clip = EXT_VIDEO_IMPORTAR.has(ext)
  if (!clip && !EXT_IMAGEN_IMPORTAR.has(ext)) return undefined
  const medida = await medirImagen(origen)
  if (!medida || (clip && !(medida.duracion > 0))) return undefined
  const pasar = clip && !(CODECS_WEB.has(medida.codec ?? '') && medida.ochoBits)
  const archivo = `medio-${(await hashDe(origen)).slice(0, 16)}${pasar ? '.mp4' : ext}`
  const dir = join(proyecto, CARPETA_TUYO)
  const destino = join(dir, archivo)
  if (existsSync(destino)) {
    // Vuelve a contar desde hoy: la limpieza no se la lleva mientras se deshace y se rehace.
    const ahora = new Date()
    utimesSync(destino, ahora, ahora)
  } else {
    mkdirSync(dir, { recursive: true })
    const temporal = join(dir, `_subiendo-${randomUUID()}${extname(archivo)}`)
    try {
      if (pasar) await pasarAH264(origen, temporal)
      else await copyFile(origen, temporal)
      await rename(temporal, destino)
    } finally {
      await rm(temporal, { force: true })
    }
  }
  return {
    src: `tuyo/${archivo}`,
    tipo: clip ? 'clip' : 'foto',
    nombre: nombre.trim().slice(0, 120) || archivo,
    ancho: medida.ancho,
    alto: medida.alto,
    ...(clip ? { dura: Math.round(medida.duracion * 1000) / 1000 } : {})
  }
}

/** Un clip que el navegador no siempre reproduce, en uno que sí: el monitor lo enseña y el export lo dibuja. Va sin sonido. */
async function pasarAH264(origen: string, destino: string): Promise<void> {
  await execFileP(
    'ffmpeg',
    [
      ...['-v', 'error', '-y', '-i', origen, '-map', '0:v:0', '-an'],
      ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p'],
      ...['-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2', '-movflags', '+faststart', destino]
    ],
    { timeout: 900_000, windowsHide: true }
  )
}

const execFileP = promisify(execFile)

/** `25/1` o `30000/1001` en cuadros por segundo, con dos decimales; `undefined` si no es una fracción sana. */
const cuadrosPorSegundo = (fraccion: unknown): number | undefined => {
  const [n, d] = String(fraccion ?? '')
    .split('/')
    .map(Number)
  const fps = d ? n / d : n
  return Number.isFinite(fps) && fps > 0 && fps < 1000 ? Math.round(fps * 100) / 100 : undefined
}

/**
 * La imagen del archivo según ffprobe: el tamaño con que se ve (un clip o una foto de celular se guarda de lado, con su
 * giro aparte), los cuadros por segundo de su primera pista de video, y lo que dura. Una foto también es una pista de
 * video para ffprobe (un cuadro). `undefined` si no tiene imagen: no es video ni foto.
 */
export async function medirImagen(ruta: string): Promise<
  | {
      ancho: number
      alto: number
      fps?: number
      duracion: number
      codec?: string
      /** El color es de 8 bits, 4:2:0: el que reproduce cualquier navegador. */
      ochoBits: boolean
    }
  | undefined
> {
  try {
    const { stdout } = await execFileP(
      'ffprobe',
      [
        // El giro de una foto (EXIF) solo sale al leer su cuadro; el de un clip, en su pista: se lee uno solo.
        ...['-v', 'error', '-select_streams', 'v:0', '-read_intervals', '%+#1'],
        ...[
          '-show_entries',
          'stream=codec_name,pix_fmt,width,height,avg_frame_rate,r_frame_rate:stream_side_data=rotation:frame_side_data=rotation:format=duration'
        ],
        ...['-of', 'json', ruta]
      ],
      { timeout: 20_000, windowsHide: true }
    )
    type Giros = { side_data_list?: { rotation?: number }[] }
    const j = JSON.parse(String(stdout)) as {
      streams?: ({
        codec_name?: string
        pix_fmt?: string
        width?: number
        height?: number
        avg_frame_rate?: string
        r_frame_rate?: string
      } & Giros)[]
      frames?: Giros[]
      format?: { duration?: string }
    }
    const v = j.streams?.[0]
    if (!v?.width || !v.height) return undefined
    const giro = [v, j.frames?.[0]].flatMap((x) => x?.side_data_list ?? []).find((d) => d.rotation !== undefined)
    const deLado = Math.abs(Number(giro?.rotation ?? 0)) % 180 === 90
    return {
      ancho: deLado ? v.height : v.width,
      alto: deLado ? v.width : v.height,
      fps: cuadrosPorSegundo(v.avg_frame_rate) ?? cuadrosPorSegundo(v.r_frame_rate),
      duracion: Math.max(0, Number(j.format?.duration) || 0),
      codec: v.codec_name,
      ochoBits: /^yuvj?420p$/.test(v.pix_fmt ?? '')
    }
  } catch {
    return undefined
  }
}
