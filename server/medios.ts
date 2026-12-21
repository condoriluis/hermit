import { type ExecFileOptions, execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { rutaPythonHermit } from './requisitos.ts'

/**
 * Lo que el servidor le pregunta a un archivo de video o audio (con ffprobe) y el Python con que corren los scripts.
 * Una función por pregunta: la que termina en `Sync` bloquea y nunca lanza (sin ffprobe, o si el archivo no se lee,
 * contesta como si no hubiera nada); la otra es una promesa que se rechaza si ffprobe falla, y cada llamador decide qué
 * hace entonces. La salida de ffprobe se lee con las funciones `leer…`, puras y con tests en `medios.test.ts`.
 */

/** Ancho y alto en píxeles; `NaN` (o `undefined`) si ffprobe no dio el número. */
export type Tamano = { w: number; h: number }
/** Para las llamadas que no pueden esperar para siempre ni abrir una consola en Windows. */
export type OpcionesSonda = Pick<ExecFileOptions, 'timeout' | 'windowsHide'>

const execFileP = promisify(execFile)

const DURACION = ['-show_entries', 'format=duration', '-of', 'csv=p=0']
const TAMANO = ['-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0']
const AUDIO = ['-select_streams', 'a:0', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0']

async function sonda(args: string[], ruta: string, opciones?: OpcionesSonda): Promise<string> {
  const { stdout } = await execFileP('ffprobe', ['-v', 'error', ...args, ruta], opciones)
  return String(stdout)
}

/** Sin ffprobe o con un archivo que no se lee, devuelve `''`. */
function sondaSync(args: string[], ruta: string): string {
  return spawnSync('ffprobe', ['-v', 'error', ...args, ruta], { encoding: 'utf8' }).stdout ?? ''
}

/* ---------- Lo que dice ffprobe ---------- */

/** La duración en segundos de `format=duration` en CSV; `NaN` si no es un número (`N/A`) y `0` si vino vacía. */
export const leerDuracion = (salida: string) => Number(salida.trim())

/** La primera duración positiva de `stream=duration:format=duration` (la del stream va antes); `0` si no hay. */
export function leerDuracionDelVideo(salida: string): number {
  const nums = salida
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
  return nums[0] ?? 0
}

/** `1080,1920` → `{ w: 1080, h: 1920 }`. */
export function leerTamano(salida: string): Tamano {
  const [w, h] = salida.trim().split(',').map(Number)
  return { w, h }
}

/** Si en la salida de `stream=codec_type` hay una pista de audio. */
export const leerAudio = (salida: string) => salida.includes('audio')

/** Duración e inicio del JSON de `format=duration,start_time`; `0` lo que falte o no se entienda. */
export function leerDuracionEInicio(salida: string): { dur: number; inicio: number } {
  try {
    const f = JSON.parse(salida).format ?? {}
    return { dur: Number(f.duration) || 0, inicio: Number(f.start_time) || 0 }
  } catch {
    return { dur: 0, inicio: 0 }
  }
}

/** Tamaño del primer stream de video y duración, del JSON de `stream=width,height:format=duration`. Lanza si no es JSON. */
export function leerTamanoYDuracion(salida: string): Partial<Tamano> & { duracion: number } {
  const j = JSON.parse(salida) as { streams?: { width: number; height: number }[]; format?: { duration?: string } }
  const stream = j.streams?.[0]
  return { w: stream?.width, h: stream?.height, duracion: Number(j.format?.duration) || 0 }
}

/* ---------- Las preguntas ---------- */

/** La duración del archivo, en segundos (`leerDuracion`). */
export const duracion = async (ruta: string, opciones?: OpcionesSonda) =>
  leerDuracion(await sonda(DURACION, ruta, opciones))

export const duracionSync = (ruta: string) => leerDuracion(sondaSync(DURACION, ruta))

/** La duración del primer stream de video, o la del archivo si el stream no la trae; `0` si no se sabe. */
export const duracionDelVideoSync = (ruta: string) =>
  leerDuracionDelVideo(
    sondaSync(
      ['-select_streams', 'v:0', '-show_entries', 'stream=duration:format=duration', '-of', 'default=nw=1:nk=1'],
      ruta
    )
  )

/** El tamaño del primer stream de video. */
export const tamanoDelVideo = async (ruta: string, opciones?: OpcionesSonda) =>
  leerTamano(await sonda(TAMANO, ruta, opciones))

export const tamanoDelVideoSync = (ruta: string) => leerTamano(sondaSync(TAMANO, ruta))

/** El tamaño del primer stream de video y la duración del archivo, en una sola llamada. */
export const tamanoYDuracion = async (ruta: string, opciones?: OpcionesSonda) =>
  leerTamanoYDuracion(
    await sonda(
      ['-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json'],
      ruta,
      opciones
    )
  )

/** Si el archivo tiene al menos una pista de audio. */
export const tieneAudio = async (ruta: string, opciones?: OpcionesSonda) =>
  leerAudio(await sonda(AUDIO, ruta, opciones))

export const tieneAudioSync = (ruta: string) => leerAudio(sondaSync(AUDIO, ruta))

/** Duración e inicio (`start_time`) del archivo: un trozo de un directo no empieza en 0. */
export const duracionEInicioSync = (ruta: string) =>
  leerDuracionEInicio(sondaSync(['-show_entries', 'format=duration,start_time', '-of', 'json'], ruta))

/* ---------- Python ---------- */

/** El Python del sistema cuando Hermit no instaló el suyo: en Windows se llama `python`; en Mac y Linux, `python3`. */
export const pythonDelSistema = (plataforma: NodeJS.Platform = process.platform) =>
  plataforma === 'win32' ? 'python' : 'python3'

/** El Python con que corren los scripts de las skills: el de Hermit (`rutaPythonHermit`) o, si no hay, el del sistema. */
export const rutaPython = () => rutaPythonHermit() ?? pythonDelSistema()
