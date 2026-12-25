import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'

/**
 * Dónde guarda Hermit lo que descarga: FFmpeg, el Python de las skills (y sus paquetes), los agentes, el Python de
 * transcripción y sus modelos. Por defecto se queda donde siempre estuvo (dos carpetas heredadas: `hermit` y `youtube`);
 * si `almacenamiento.json` nombra otra carpeta, todo va junto dentro de ella:
 *
 *     <carpeta>/piezas        FFmpeg, Python de las skills y agentes
 *     <carpeta>/python-hermit  el Python de transcripción
 *     <carpeta>/modelos       los modelos de transcripción y de vectores
 *
 * Ese archivo vive siempre en `%APPDATA%/hermit/`. Hermit solo lo lee: nada lo escribe hoy.
 *
 * Este módulo entra al bundle CJS de la ventana (main.ts → google.ts → chromium.ts → aquí), que no tiene `import.meta`.
 */

const WINDOWS = process.platform === 'win32'
/** En Mac y Linux lo pone scripts/start.mjs; sin él, la misma carpeta que elige él. */
const APPDATA =
  process.env.APPDATA ??
  (process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support')
    : process.env.XDG_CONFIG_HOME || join(homedir(), '.config'))
const CONFIG = join(APPDATA, 'hermit', 'almacenamiento.json')

export interface Rutas {
  /** `null` es la carpeta de siempre, que separa `hermit` de `youtube`. */
  raiz: string | null
  piezas: string
  pythonHermit: string
  modelos: string
}

/** La carpeta de siempre, tal como la buscaban las versiones anteriores. */
const DEFECTO: Rutas = {
  raiz: null,
  piezas: join(APPDATA, 'hermit', 'piezas'),
  pythonHermit: join(APPDATA, 'youtube', 'piezas', 'python'),
  modelos: join(APPDATA, 'youtube', 'modelos')
}

export const rutasDe = (raiz: string | null): Rutas => {
  if (!raiz) return DEFECTO
  const r = resolve(raiz)
  return { raiz: r, piezas: join(r, 'piezas'), pythonHermit: join(r, 'python-hermit'), modelos: join(r, 'modelos') }
}

function leerRaiz(): string | null {
  try {
    const j = JSON.parse(readFileSync(CONFIG, 'utf8')) as { raiz?: unknown }
    return typeof j.raiz === 'string' && j.raiz.trim() ? resolve(j.raiz) : null
  } catch {
    return null
  }
}

const actual = rutasDe(leerRaiz())

/** Dónde está cada cosa. */
export const rutas = () => actual

const clave = (p: string) => (WINDOWS ? resolve(p).toLowerCase() : resolve(p))
const igual = (a: string, b: string) => clave(a) === clave(b)

/** Los que usan lo descargado (`start.mjs`, los agentes, FFmpeg) lo ven sin reiniciar. */
let puestos: string[] = []
export function aplicarEntorno() {
  const r = actual
  const nuevos = [
    join(r.piezas, 'bin'),
    ...(WINDOWS ? [join(r.piezas, 'python', 'python'), join(r.piezas, 'python', 'python', 'Scripts')] : [])
  ]
  const resto = (process.env.PATH ?? '')
    .split(delimiter)
    .filter((p) => p && !puestos.some((x) => igual(x, p)) && !nuevos.some((x) => igual(x, p)))
  puestos = nuevos
  process.env.PATH = [...nuevos, ...resto].join(delimiter)
  if (r.raiz) process.env.HERMIT_DATOS = r.raiz
  else delete process.env.HERMIT_DATOS
}

aplicarEntorno()
