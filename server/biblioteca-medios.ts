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
 *   pedirlas, se borran las copias que ya no usa ningún audio de `recortes.json`. Solo las del panel (su nombre lo dice):
 *   nunca los clips, lo que deja el agente ni lo que el usuario importa.
 * - **Importar** un audio de la computadora (`importarAudio`): el cuerpo crudo del POST, como «Añadir música», con el
 *   mismo tope y la misma comprobación (`subirPista`), a `audio/` del proyecto.
 */
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { copyFile, open, readdir, rename, unlink } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { nombreAdjunto } from './agent.ts'
import { duracion } from './medios.ts'
import { SKILLS } from './skills.ts'
import { subirPista } from './video-de-imagen.ts'

/** Las copias del panel en `audio/`: `medio-` y 16 cifras hexadecimales del contenido. */
const PATRON_COPIA = /^medio-[0-9a-f]{16}\.(mp3|wav|m4a|aac|ogg|flac)$/i
/** La carpeta del proyecto donde caen las copias y lo importado. */
const CARPETA_AUDIO = 'audio'
/** Las carpetas de las skills que guardan sonidos. */
const CARPETAS_SONIDO = new Set(['sfx', 'sonidos', 'banco'])
/** Los dos WAV sin licencia documentada (decisión 3 de la Spec 15): fuera, y con ellos cualquier copia suya. */
export const SIN_LICENCIA = [
  'video-stickman/plantilla/public/stickman/sonidos/musica.wav',
  'video-explicativo/plantilla/public/sfx/pop.wav'
]

export type Sonido = { id: string; nombre: string; grupo: string; ruta: string; segundos: number }

/** El grupo y el nombre de cada tipo de sonido, por cómo empieza su archivo. El orden de la lista es el de los grupos. */
const TIPOS: { grupo: string; nombres: Record<string, string> }[] = [
  {
    grupo: 'Golpes e impactos',
    nombres: {
      impact: 'Impacto',
      hit: 'Golpe seco',
      golpe: 'Golpe',
      subboom: 'Sub boom',
      explosion: 'Explosión',
      sub: 'Grave',
      subtone: 'Tono grave',
      boom_profundo: 'Boom profundo',
      impacto_madera: 'Impacto de madera'
    }
  },
  {
    grupo: 'Transiciones',
    nombres: {
      whoosh: 'Barrido',
      swish: 'Silbido',
      riser: 'Subida',
      sweepdown: 'Bajada',
      deslize: 'Deslizar',
      entra: 'Entrada',
      sale: 'Salida',
      whoosh_aire: 'Barrido de aire',
      whoosh_corto: 'Barrido corto',
      whoosh_rapido: 'Barrido rápido'
    }
  },
  {
    grupo: 'Clics e interfaz',
    nombres: {
      click: 'Clic',
      clicktrain: 'Ráfaga de clics',
      tick: 'Tic',
      bleep: 'Pitido',
      pop: 'Pop',
      ok: 'Confirmar',
      burbuja: 'Burbuja',
      mini: 'Toque',
      enchufe: 'Enchufe',
      obturador: 'Obturador',
      reloj: 'Reloj',
      click_suave: 'Clic suave',
      interruptor: 'Interruptor',
      pop_entrada: 'Pop de entrada',
      pop_gota: 'Gota',
      tick_cuenta: 'Tic de cuenta',
      ui_abrir: 'Abrir',
      ui_activar: 'Activar',
      ui_cerrar: 'Cerrar',
      ui_confirmar: 'Confirmar'
    }
  },
  { grupo: 'Glitch', nombres: { glitch: 'Glitch' } },
  {
    grupo: 'Cierres y logros',
    nombres: {
      outro: 'Cierre',
      cierre: 'Cierre suave',
      logro: 'Logro',
      campana: 'Campana',
      remate_exito: 'Éxito',
      remate_gong: 'Gong'
    }
  },
  {
    grupo: 'Objetos',
    nombres: {
      cristal: 'Cristal',
      papel: 'Papel',
      pagina: 'Página',
      brillo_cristal: 'Brillo de cristal',
      pagina_pasar: 'Pasar página'
    }
  }
]
const OTROS = 'Otros'

/** El grupo y el nombre base de un archivo de sonido: `impact_1.wav` → «Golpes e impactos», «Impacto». */
function tipoDe(archivo: string): { grupo: string; nombre: string } {
  const raiz = basename(archivo, extname(archivo))
    .toLowerCase()
    .replace(/[_-]?\d+$/, '')
  for (const t of TIPOS) if (t.nombres[raiz]) return { grupo: t.grupo, nombre: t.nombres[raiz] }
  const n = raiz.replace(/[_-]+/g, ' ').trim()
  return { grupo: OTROS, nombre: n ? n[0].toUpperCase() + n.slice(1) : archivo }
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

const catalogos = new Map<string, Promise<Sonido[]>>()

/**
 * Los sonidos de las skills, uno por contenido, agrupados y en orden de grupo y nombre. De cada contenido queda el
 * archivo de ruta más corta (el de `video-base` antes que sus copias). Se arma una vez por carpeta de skills.
 */
export function catalogoSonidos(raiz = SKILLS): Promise<Sonido[]> {
  let c = catalogos.get(raiz)
  if (!c) {
    c = armarCatalogo(raiz)
    catalogos.set(raiz, c)
    c.catch(() => catalogos.delete(raiz))
  }
  return c
}

async function armarCatalogo(raiz: string): Promise<Sonido[]> {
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
  const sonidos = await Promise.all(
    [...porHash].map(async ([hash, ruta]) => ({
      id: hash.slice(0, 16),
      ...tipoDe(ruta),
      ruta,
      segundos: Math.round((await segundosWav(ruta).catch(() => 0)) * 100) / 100
    }))
  )
  const pesoGrupo = (g: string) => {
    const i = TIPOS.findIndex((t) => t.grupo === g)
    return i < 0 ? TIPOS.length : i
  }
  sonidos.sort(
    (a, b) =>
      pesoGrupo(a.grupo) - pesoGrupo(b.grupo) ||
      a.nombre.localeCompare(b.nombre, 'es') ||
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
  const ext = extname(origen).toLowerCase()
  const archivo = `medio-${(await hashDe(origen)).slice(0, 16)}${ext}`
  if (!esCopia(archivo)) throw new Error('Formato de audio no admitido.')
  const dir = join(proyecto, CARPETA_AUDIO)
  mkdirSync(dir, { recursive: true })
  const destino = join(dir, archivo)
  if (!existsSync(destino)) {
    const temporal = `${destino}.${process.pid}.${Date.now()}.tmp`
    try {
      await copyFile(origen, temporal)
      await rename(temporal, destino)
    } catch (e) {
      await unlink(temporal).catch(() => {})
      throw e
    }
  }
  const segundos = ext === '.wav' ? await segundosWav(destino).catch(() => 0) : 0
  return {
    nombre,
    src: `${CARPETA_AUDIO}/${archivo}`,
    duracion: segundos || Math.max(0, (await duracion(destino).catch(() => 0)) || 0)
  }
}

/**
 * Los audios que guarda `recortes.json` del proyecto: su ruta absoluta y su nombre. `undefined` si el archivo existe y
 * no se lee (entonces no se sabe qué se usa).
 */
function audiosGuardados(proyecto: string): Map<string, string> | undefined {
  try {
    const crudo = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
    const usados = new Map<string, string>()
    for (const a of Array.isArray(crudo?.audios) ? crudo.audios : []) {
      if (typeof a?.src !== 'string' || !a.src) continue
      const ruta = resolve(isAbsolute(a.src) ? a.src : join(proyecto, a.src))
      if (!usados.has(ruta)) usados.set(ruta, typeof a.nombre === 'string' ? a.nombre : '')
    }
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
  const usados = audiosGuardados(proyecto) ?? new Map<string, string>()
  return audios.flatMap((a) => {
    if (!esCopia(basename(a.src))) return [a]
    const nombre = usados.get(resolve(isAbsolute(a.src) ? a.src : join(proyecto, a.src)))
    return nombre === undefined ? [] : [{ ...a, nombre: nombre || a.nombre }]
  })
}

/**
 * Borra las copias del panel que ningún audio de `recortes.json` usa. Solo se llama al abrir el proyecto (no hay
 * historial de deshacer que pueda volver a pedirlas). Devuelve los archivos borrados.
 */
export async function limpiarCopias(proyecto: string): Promise<string[]> {
  const dir = join(proyecto, CARPETA_AUDIO)
  if (!existsSync(dir)) return []
  const usadas = audiosGuardados(proyecto)
  if (!usadas) return []
  const borradas: string[] = []
  for (const f of readdirSync(dir)) {
    if (!esCopia(f)) continue
    const ruta = join(dir, f)
    if (usadas.has(resolve(ruta))) continue
    try {
      await unlink(ruta)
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
