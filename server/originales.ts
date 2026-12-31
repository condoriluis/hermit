import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { dos } from '../shared/formato.ts'
import type { CambioSkill } from '../shared/types.ts'

/**
 * Las skills tal como las trae esta versión de Hermit y lo que el usuario les cambió: lo que su agente editó cuando le
 * pidió «guarda este cambio». La app que se vende las trae en `resources/skills` (Electron se lo dice al servidor en
 * `HERMIT_SKILLS_ORIGINALES`). La card enseña «Con tus cambios» y vuelve a la original. Antes de pisar algo cambiado, se
 * guarda una copia en `data/skills-tuyas/<fecha> <motivo>/`, al volver a la original y al estrenar una versión
 * (`prepararSkills`, electron/main.ts).
 * Solo cuentan los archivos que trae la original: lo que la skill guarda de tus videos (huellas, banco, modelos 3D) es
 * aparte y no se toca, y tampoco lo que la skill regenera sola al usarse (`REGAMEN`).
 */

/** Carpetas que la skill vuelve a armar en cada uso, por skill: lo que hay dentro no es un cambio tuyo. El visor 3D de
 *  modelos-3d se genera entero en `modelos.py visor` (esbuild, un trozo con hash por modelo), así que sus archivos
 *  cambian y se borran solos cada vez que se reconstruye con tus modelos. */
const REGAMEN: Record<string, string> = { 'modelos-3d': 'visor/' }

/** Lo que instalan los scripts de una skill dentro de su carpeta, que no es de ella. */
const BASURA = new Set(['__pycache__', 'node_modules', '.git', '.cache'])

/**
 * De a cuántos archivos se miran al estrenar una versión. Son unos 1.500, y Windows revisa cada uno recién instalado al
 * abrirlo: de uno en uno y sin soltar el hilo, la ventana de Hermit se quedaba medio minuto en «no responde».
 */
const A_LA_VEZ = 8

/** `hacer` con cada cosa, de `A_LA_VEZ` en `A_LA_VEZ`, sin detener la ventana ni el servidor. En el orden de `cosas`. */
async function cadaUna<T, R>(cosas: T[], hacer: (cosa: T) => Promise<R>): Promise<R[]> {
  const r: R[] = new Array(cosas.length)
  let i = 0
  const seguir = async () => {
    while (i < cosas.length) {
      const n = i++
      r[n] = await hacer(cosas[n])
    }
  }
  await Promise.all(Array.from({ length: A_LA_VEZ }, seguir))
  return r
}

/** Lo que resume un archivo, sin contar los finales de línea: un agente en Windows puede guardarlo con CRLF sin cambiarlo. */
function resumir(datos: Buffer) {
  return createHash('sha256')
    .update(datos.toString('latin1').replaceAll('\r\n', '\n'), 'latin1')
    .digest('hex')
    .slice(0, 16)
}

/** Las huellas ya sacadas, con el tamaño y la fecha que tenía cada archivo: lo que no cambió no se vuelve a leer. */
const sabidas = new Map<string, { firma: string; huella: string }>()

/** La huella de un archivo, sin detener el servidor. Ver una card la pide de todos los de su skill. `undefined` si no está. */
async function huellaDe(file: string): Promise<string | undefined> {
  const s = await stat(file).catch(() => undefined)
  if (!s?.isFile()) return
  const firma = `${s.size}:${s.mtimeMs}`
  const sabida = sabidas.get(file)
  if (sabida?.firma === firma) return sabida.huella
  const nueva = resumir(await readFile(file))
  sabidas.set(file, { firma, huella: nueva })
  return nueva
}

/** Los archivos de una carpeta, con su ruta relativa y `/`. */
async function archivos(dir: string): Promise<string[]> {
  return deLaCarpeta(dir, await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []))
}

function deLaCarpeta(dir: string, entradas: Dirent[]) {
  return entradas
    .filter((f) => f.isFile())
    .map((f) => relative(dir, join(f.parentPath, f.name)).replaceAll('\\', '/'))
    .filter((r) => !r.split('/').some((p) => BASURA.has(p)))
}

/** Las huellas de todas las skills de una carpeta, por `<skill>/<archivo>`. */
export async function huellas(raiz: string): Promise<Record<string, string>> {
  const deCada = await cadaUna(await archivos(raiz), async (r) => [r, await huellaDe(join(raiz, r))] as const)
  return Object.fromEntries(deCada.filter((d): d is readonly [string, string] => d[1] !== undefined))
}

/**
 * Al estrenar una versión, lo que cambiaste en las skills de `actual` y que las de `nuevas` pisarían: lo que no es como lo
 * trajo la versión de antes (`antes`); viniendo de una sin esa lista, todo lo que se pisaría con otra cosa. Se copia a
 * `destino/<skill>/<archivo>`. Si algo no se puede leer o copiar, falla. Devuelve lo que hay que poner (`ponerNuevas`):
 * lo que falta o ya no es igual.
 */
export async function respaldarPisados(
  antes: Record<string, string>,
  nuevas: string,
  actual: string,
  destino: string
): Promise<string[]> {
  const faltan = await cadaUna(await archivos(nuevas), async (r) => {
    const h = await huellaDe(join(actual, r))
    if (h === undefined) return [r]
    if (h === (await huellaDe(join(nuevas, r)))) return []
    if (h !== antes[r]) await copiar(join(actual, r), join(destino, r))
    return [r]
  })
  return faltan.flat()
}

/**
 * Pone en `actual` los archivos `cuales` de `nuevas`. De la misma lectura sale la huella de cada uno, que `huellas` pide
 * después: en Windows lo que cuesta es abrir el archivo.
 */
export async function ponerNuevas(cuales: string[], nuevas: string, actual: string) {
  await cadaUna(cuales, async (r) => {
    const [de, a] = [join(nuevas, r), join(actual, r)]
    const s = await stat(de)
    const datos = await readFile(de)
    sabidas.set(de, { firma: `${s.size}:${s.mtimeMs}`, huella: resumir(datos) })
    await mkdir(dirname(a), { recursive: true })
    await writeFile(a, datos, { mode: s.mode })
  })
}

async function copiar(de: string, a: string) {
  await mkdir(dirname(a), { recursive: true })
  await copyFile(de, a)
}

/** Lo de la skill `original` que ya no es igual en `actual` o que ya no está. */
export async function cambiosDe(original: string, actual: string, skill: string): Promise<CambioSkill[]> {
  const regen = REGAMEN[skill]
  const entradas = await readdir(original, { recursive: true, withFileTypes: true }).catch(() => [])
  const cambios = await Promise.all(
    deLaCarpeta(original, entradas)
      .filter((a) => !regen || !a.startsWith(regen))
      .map(async (archivo): Promise<CambioSkill[]> => {
        const [tuya, suya] = await Promise.all([huellaDe(join(actual, archivo)), huellaDe(join(original, archivo))])
        if (tuya === undefined) return [{ skill, archivo, borrado: true }]
        return tuya === suya ? [] : [{ skill, archivo }]
      })
  )
  return cambios.flat()
}

/** El nombre de la carpeta de una copia: la fecha, que ordena, y por qué se hizo. */
export function nombreCopia(motivo: string, ahora = new Date()) {
  return `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())} ${dos(ahora.getHours())}.${dos(ahora.getMinutes())} ${motivo}`
}

/** Copia lo cambiado de cada skill (`carpeta(skill)`) a `destino/<skill>/<archivo>`. Lo borrado no tiene qué copiar. */
export function respaldar(cambios: CambioSkill[], carpeta: (skill: string) => string, destino: string) {
  for (const c of cambios) {
    if (c.borrado) continue
    const a = join(destino, c.skill, c.archivo)
    mkdirSync(dirname(a), { recursive: true })
    copyFileSync(join(carpeta(c.skill), c.archivo), a)
  }
}

/**
 * Al estrenar una versión: lo que traía la de antes (`antes`, sus huellas por `<skill>/<archivo>`) y la nueva (`nuevas`) ya
 * no trae se va de `actual`, si sigue como llegó, y con él las carpetas que quedan vacías. Lo que el usuario cambió se
 * queda: ya es suyo. Uno que no se puede borrar (en uso) se queda, sin parar lo demás. Devuelve lo que quitó.
 */
export async function quitarViejos(antes: Record<string, string>, nuevas: string, actual: string): Promise<string[]> {
  const siguen = new Set(await archivos(nuevas))
  const seVan = Object.entries(antes).filter(([r]) => !siguen.has(r))
  const quitados = await cadaUna(seVan, async ([r, h]) => {
    const f = join(actual, r)
    try {
      if ((await huellaDe(f)) !== h) return []
      await rm(f)
    } catch {
      return []
    }
    // La carpeta que quedó vacía también se va, hasta la de la skill.
    for (let d = dirname(f); relative(actual, d).includes('/') || relative(actual, d).includes('\\'); d = dirname(d)) {
      try {
        // Con algo dentro no se deja quitar, y ahí se para.
        await rmdir(d)
      } catch {
        break
      }
    }
    return [r]
  })
  return quitados.flat()
}

/** Vuelve a poner en `actual` esos archivos de la `original`. Lo demás de la carpeta se queda. */
export function restaurar(original: string, actual: string, cuales: string[]) {
  for (const archivo of cuales) {
    const de = join(original, archivo)
    if (!existsSync(de) || !statSync(de).isFile()) continue
    mkdirSync(dirname(join(actual, archivo)), { recursive: true })
    copyFileSync(de, join(actual, archivo))
  }
}
