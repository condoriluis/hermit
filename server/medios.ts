import { type ExecFileOptions, execFile } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { promisify } from 'node:util'
import { rutaPythonHermit } from './requisitos.ts'

/**
 * Lo que el servidor le pregunta a un archivo de video o audio (con ffprobe) y el Python con que corren los scripts.
 * Una función por pregunta, siempre una promesa: ffprobe corre aparte y el servidor sigue atendiendo mientras tanto
 * (Spec 14). Se rechaza si ffprobe falla, y cada llamador decide qué hace entonces. La salida de ffprobe se lee con las
 * funciones `leer…`, puras y con tests en `medios.test.ts`.
 *
 * Lo contestado se guarda por pregunta, ruta, tamaño y fecha del archivo, para todas las rutas del servidor: el mismo
 * clip no se vuelve a abrir mientras no cambie, y dos peticiones que llegan juntas esperan la misma respuesta. Un fallo
 * no se guarda.
 */

/** Ancho y alto en píxeles; `NaN` (o `undefined`) si ffprobe no dio el número. */
export type Tamano = { w: number; h: number }
/** Para las llamadas que no pueden esperar para siempre ni abrir una consola en Windows. */
export type OpcionesSonda = Pick<ExecFileOptions, 'timeout' | 'windowsHide'>

const execFileP = promisify(execFile)

const DURACION = ['-show_entries', 'format=duration', '-of', 'csv=p=0']
const TAMANO = ['-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0']
const AUDIO = ['-select_streams', 'a:0', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0']

/**
 * Para lanzar programas de `n` en `n`: los demás esperan su turno. Lanzar uno detiene al servidor unos milisegundos (más
 * en Windows, `docs/agents/rendimiento.md`), y veinte de golpe lo detienen veinte veces seguidas.
 */
export function fila(n: number) {
  let activos = 0
  const esperan: (() => void)[] = []
  return async <T>(hacer: () => Promise<T>): Promise<T> => {
    // El que termina le pasa su lugar al siguiente.
    if (activos >= n) await new Promise<void>((pasa) => esperan.push(pasa))
    else activos++
    try {
      return await hacer()
    } finally {
      const siguiente = esperan.shift()
      if (siguiente) siguiente()
      else activos--
    }
  }
}

/** ffprobe lee la cabecera y sale: de cuatro en cuatro, los 20 clips de un proyecto se miden en unos 300 ms. */
const ffprobes = fila(4)

/** Respuestas que se guardan: de sobra para los clips y audios de los proyectos abiertos. */
const GUARDADAS = 2000
const guardadas = new Map<string, Promise<string>>()

async function sonda(args: string[], ruta: string, opciones?: OpcionesSonda): Promise<string> {
  const st = await stat(ruta).catch(() => undefined)
  const clave = st?.isFile() ? [...args, ruta, st.size, st.mtimeMs].join('\n') : undefined
  const ya = clave && guardadas.get(clave)
  if (ya) {
    // La más usada pasa al final: lo que sale primero es lo que lleva más tiempo sin pedirse.
    guardadas.delete(clave)
    guardadas.set(clave, ya)
    return ya
  }
  const respuesta = ffprobes(() => execFileP('ffprobe', ['-v', 'error', ...args, ruta], opciones)).then(({ stdout }) =>
    String(stdout)
  )
  if (clave) {
    guardadas.set(clave, respuesta)
    respuesta.catch(() => guardadas.delete(clave))
    for (const vieja of guardadas.keys()) {
      if (guardadas.size <= GUARDADAS) break
      guardadas.delete(vieja)
    }
  }
  return respuesta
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

/** La duración del primer stream de video, o la del archivo si el stream no la trae; `0` si no se sabe. */
export const duracionDelVideo = async (ruta: string, opciones?: OpcionesSonda) =>
  leerDuracionDelVideo(
    await sonda(
      ['-select_streams', 'v:0', '-show_entries', 'stream=duration:format=duration', '-of', 'default=nw=1:nk=1'],
      ruta,
      opciones
    )
  )

/** La duración de un audio; `0` si ffprobe no la sabe. */
export async function duracionAudio(ruta: string): Promise<number> {
  return Math.max(0, (await duracion(ruta).catch(() => 0)) || 0)
}

/** La duración de un clip; `0` si ffprobe no la sabe. */
export const duracionClip = (ruta: string) => duracionDelVideo(ruta).catch(() => 0)

/** El tamaño del primer stream de video. */
export const tamanoDelVideo = async (ruta: string, opciones?: OpcionesSonda) =>
  leerTamano(await sonda(TAMANO, ruta, opciones))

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

/** Duración e inicio (`start_time`) del archivo: un trozo de un directo no empieza en 0. */
export const duracionEInicio = async (ruta: string, opciones?: OpcionesSonda) =>
  leerDuracionEInicio(await sonda(['-show_entries', 'format=duration,start_time', '-of', 'json'], ruta, opciones))

/* ---------- Python ---------- */

/** El Python del sistema cuando Hermit no instaló el suyo: en Windows se llama `python`; en Mac y Linux, `python3`. */
export const pythonDelSistema = (plataforma: NodeJS.Platform = process.platform) =>
  plataforma === 'win32' ? 'python' : 'python3'

/** El Python con que corren los scripts de las skills: el de Hermit (`rutaPythonHermit`) o, si no hay, el del sistema. */
export const rutaPython = () => rutaPythonHermit() ?? pythonDelSistema()
