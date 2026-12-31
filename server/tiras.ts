import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat } from 'node:fs/promises'
import type { ServerResponse } from 'node:http'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { IndiceTira } from '../shared/tiras.ts'
import { falla, responderError } from './http.ts'
import { fila } from './medios.ts'

/**
 * Las miniaturas de la línea de tiempo, como en un editor profesional (Spec 14, fase B). Cada *fuente* (un clip de
 * `clips/`) tiene un índice: un cuadro pequeño cada `cada` segundos, de toda la fuente, en hojas JPEG de `POR_HOJA`
 * cuadros en fila. Se saca una vez, en segundo plano, y la tira de cada bloque la arma la web eligiendo cuadros del
 * índice (`web/src/TiraClip.tsx`): un recorte o un movimiento no vuelve a lanzar FFmpeg.
 *
 * El índice vive en `revision/tiras/<versión>/<hoja>.jpg` del proyecto. La versión sale de la ruta, el tamaño y la
 * fecha de la fuente (y de `ESQUEMA`): si el clip se rehace, cambia la versión y la URL, y las hojas pueden servirse con
 * caché larga (`immutable`). Las carpetas de versiones viejas y la caché anterior (`revision/filmstrip/`) se borran.
 */

/** Sube si cambia cómo se sacan las hojas: las de antes dejan de valer. */
const ESQUEMA = 1
/** Alto de cada cuadro, en píxeles: la pista mide unos 42 px, y así se ve nítido en pantallas del doble de densidad. */
export const ALTO = 80
/** Cuadros por hoja: una hoja es una imagen y una petición; con 60, un clip de hasta 30 s cabe en una. */
export const POR_HOJA = 60
/** Cuadros como máximo por fuente: una fuente larga reparte los suyos más espaciados. */
const MAX_CUADROS = 300
/** Desde este espacio entre cuadros solo se decodifican los cuadros clave: en una fuente larga cada cuadro está a
 *  segundos del anterior, y decodificarla entera tardaría minutos para quedarse con unos pocos. */
const SOLO_CLAVE = 2

/** La fuente como la da `fuentesDeProyecto`. */
type Fuente = { nombre: string; ruta: string; duracion: number }

type Plan = { v: string; dir: string; ruta: string; cada: number; n: number; soloClave: boolean }

/** Cada cuánto, en segundos, va un cuadro: medio segundo o más, para no pasar de `MAX_CUADROS`; en pasos de 0,5. */
export const cadaDe = (duracion: number) => Math.max(0.5, Math.ceil((duracion / MAX_CUADROS) * 2) / 2)

/** Cuántos cuadros tiene el índice: uno al principio de cada tramo de `cada` segundos. */
export const cuadrosDe = (duracion: number, cada: number) => Math.max(1, Math.ceil(duracion / cada - 1e-6))

/** Cuántos cuadros lleva la hoja `i`: `POR_HOJA`, menos la última. */
export const cuadrosDeHoja = (n: number, i: number) => Math.min(POR_HOJA, n - i * POR_HOJA)

/** El ancho y alto de un JPEG, de su cabecera (el marcador SOF); `undefined` si no lo encuentra. */
export function medidaJpeg(b: Buffer): { w: number; h: number } | undefined {
  let i = 2
  while (i + 9 < b.length && b[i] === 0xff) {
    const marca = b[i + 1]
    // SOF0 a SOF15, menos DHT (C4), JPG (C8) y DAC (CC), que no son cuadros.
    if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc)
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }
    i += 2 + b.readUInt16BE(i + 2)
  }
  return undefined
}

/** Los argumentos de FFmpeg para la hoja `i`: busca el cuadro clave antes de su inicio (`-ss` antes de `-i`), lee solo
 *  su tramo y deja un cuadro cada `cada` segundos, ya pequeño, todos en fila. */
export function argsHoja(p: Pick<Plan, 'ruta' | 'cada' | 'n' | 'soloClave'>, i: number, salida: string) {
  const m = cuadrosDeHoja(p.n, i)
  const desde = i * POR_HOJA * p.cada
  return [
    '-nostdin',
    '-y',
    '-v',
    'error',
    // Una fuente larga: solo los cuadros clave, y la búsqueda se queda en el clave sin decodificar hasta el segundo.
    ...(p.soloClave ? ['-skip_frame', 'nokey', '-noaccurate_seek'] : []),
    // El filtro de bloques no se nota en un cuadro de 80 px y es buena parte de decodificar H.264 y HEVC.
    '-skip_loop_filter',
    'all',
    '-ss',
    desde.toFixed(3),
    '-t',
    (m * p.cada).toFixed(3),
    '-i',
    p.ruta,
    '-an',
    '-sn',
    '-dn',
    '-vf',
    // `fps` deja un cuadro por tramo; `scale` lo deja de ALTO con la forma del video (ancho par, como pide el JPEG);
    // `tpad` repite el último si el video acaba antes, y la hoja sale siempre llena.
    `fps=2/${Math.round(p.cada * 2)},scale=-2:${ALTO},tpad=stop_mode=clone:stop=${m},tile=${m}x1`,
    '-frames:v',
    '1',
    '-q:v',
    '5',
    '-update',
    '1',
    salida
  ]
}

const execFileP = promisify(execFile)
/** Todo el trabajo de miniaturas de todos los proyectos pasa por aquí: dos FFmpeg a la vez ya llenan los núcleos, y
 *  más lanzados de golpe detienen el servidor (`npm run medir-editor`). */
const cola = fila(2)

/** Por carpeta de versión: las hojas hechas, las que fallaron, las que esperan o corren en la cola y el ancho de cada
 *  cuadro (0 mientras no se sabe). */
type Estado = { listas: Set<number>; fallos: Set<number>; enCola: Set<number>; ancho: number }
const estados = new Map<string, Estado>()

const carpetaDe = (proyecto: string) => join(proyecto, 'revision', 'tiras')

/** El ancho de cada cuadro de la hoja `i`, de su cabecera; 0 si no se puede leer. */
async function anchoDeHoja(plan: Plan, i: number): Promise<number> {
  const b = await readFile(join(plan.dir, `${i}.jpg`)).catch(() => undefined)
  const medida = b && medidaJpeg(b)
  return medida ? medida.w / cuadrosDeHoja(plan.n, i) : 0
}

/** Lo que ya hay en el disco de una versión: se lee una vez, luego se lleva en memoria. */
async function estadoDe(plan: Plan): Promise<Estado> {
  const ya = estados.get(plan.dir)
  if (ya) return ya
  const archivos = await readdir(plan.dir).catch(() => [] as string[])
  const listas = archivos.filter((f) => /^\d+\.jpg$/.test(f)).map((f) => Number.parseInt(f, 10))
  const ancho = listas.length ? await anchoDeHoja(plan, Math.min(...listas)) : 0
  // Otra petición pudo leerla mientras tanto: vale la primera.
  if (!estados.has(plan.dir))
    estados.set(plan.dir, { listas: new Set(listas), fallos: new Set(), enCola: new Set(), ancho })
  return estados.get(plan.dir) as Estado
}

/** La versión y el plan del índice de una fuente; `undefined` si no se puede leer o no se sabe cuánto dura. */
async function planDe(proyecto: string, f: Fuente): Promise<Plan | undefined> {
  if (!(f.duracion > 0)) return undefined
  const st = await stat(f.ruta).catch(() => undefined)
  if (!st?.isFile()) return undefined
  const v = createHash('sha1').update(`${ESQUEMA}\n${f.ruta}\n${st.size}\n${st.mtimeMs}`).digest('hex').slice(0, 12)
  const cada = cadaDe(f.duracion)
  return {
    v,
    dir: join(carpetaDe(proyecto), v),
    ruta: f.ruta,
    cada,
    n: cuadrosDe(f.duracion, cada),
    soloClave: cada >= SOLO_CLAVE
  }
}

/** Saca la hoja `i` en la cola: a un archivo temporal y luego a su nombre, así nunca se sirve una a medias. */
function encolar(plan: Plan, estado: Estado, i: number) {
  estado.enCola.add(i)
  void cola(async () => {
    // Si mientras esperaba se borró su versión (el clip cambió), ya no hace falta.
    if (estados.get(plan.dir) !== estado) return
    const final = join(plan.dir, `${i}.jpg`)
    const temporal = join(plan.dir, `${i}.hoja.jpg`)
    await mkdir(plan.dir, { recursive: true })
    await execFileP('ffmpeg', argsHoja(plan, i, temporal), { windowsHide: true, timeout: 120_000 })
    await rename(temporal, final)
    estado.ancho ||= await anchoDeHoja(plan, i)
    estado.listas.add(i)
  })
    .catch(() => {
      estado.fallos.add(i)
      rm(join(plan.dir, `${i}.hoja.jpg`), { force: true }).catch(() => {})
    })
    .finally(() => estado.enCola.delete(i))
}

/** Lo que se borró una vez por proyecto: la caché de tiras de antes de las miniaturas. */
const migrados = new Set<string>()

/** Borra las versiones que ya no son de ninguna fuente del proyecto y, la primera vez, la caché de tiras vieja. */
async function limpiar(proyecto: string, vigentes: Set<string>) {
  if (!migrados.has(proyecto)) {
    migrados.add(proyecto)
    await rm(join(proyecto, 'revision', 'filmstrip'), { recursive: true, force: true }).catch(() => {})
  }
  const carpeta = carpetaDe(proyecto)
  const hay = await readdir(carpeta).catch(() => [] as string[])
  for (const v of hay) {
    if (vigentes.has(v)) continue
    estados.delete(join(carpeta, v))
    await rm(join(carpeta, v), { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * El índice de cada fuente del proyecto, por nombre. Pone en la cola las hojas que faltan —la primera de cada fuente
 * antes que las segundas, para que todos los clips enseñen algo pronto— y contesta sin esperarlas: la web vuelve a
 * preguntar mientras haya `pendientes`.
 */
export async function indicesDe(proyecto: string, fuentes: Fuente[]): Promise<Record<string, IndiceTira>> {
  const planes = await Promise.all(fuentes.map((f) => planDe(proyecto, f)))
  await limpiar(proyecto, new Set(planes.flatMap((p) => (p ? [p.v] : []))))
  const faltan: { plan: Plan; estado: Estado; i: number }[] = []
  const indices: Record<string, IndiceTira> = {}
  for (const [k, plan] of planes.entries()) {
    if (!plan) continue
    const estado = await estadoDe(plan)
    const hojas = Math.ceil(plan.n / POR_HOJA)
    for (let i = 0; i < hojas; i++) {
      if (!estado.listas.has(i) && !estado.fallos.has(i) && !estado.enCola.has(i)) faltan.push({ plan, estado, i })
    }
    indices[fuentes[k].nombre] = {
      v: plan.v,
      cada: plan.cada,
      n: plan.n,
      porHoja: POR_HOJA,
      ancho: estado.ancho,
      alto: ALTO,
      listas: [...estado.listas].sort((a, b) => a - b),
      // Las que acaban de entrar en la cola también faltan; las que fallaron no se reintentan hasta que la fuente
      // cambie o se reinicie Hermit. El ancho sale de la primera hoja hecha (FFmpeg guarda la forma del video).
      pendientes: hojas - estado.listas.size - estado.fallos.size
    }
  }
  for (const { plan, estado, i } of faltan.sort((a, b) => a.i - b.i)) encolar(plan, estado, i)
  return indices
}

/** Una hoja ya hecha. Su URL lleva la versión, así que no cambia nunca: el navegador no la vuelve a pedir. */
export async function servirHoja(res: ServerResponse, proyecto: string, v: string, hoja: string): Promise<void> {
  if (!/^[0-9a-f]{12}$/.test(v) || !/^\d{1,4}$/.test(hoja))
    return void responderError(res, falla(400, 'exportar', 'sinHoja'))
  const archivo = join(carpetaDe(proyecto), v, `${Number(hoja)}.jpg`)
  const st = await stat(archivo).catch(() => undefined)
  if (!st?.isFile()) return void responderError(res, falla(404, 'exportar', 'hojaPendiente'))
  res.writeHead(200, {
    'content-type': 'image/jpeg',
    'content-length': st.size,
    'cache-control': 'private, max-age=31536000, immutable'
  })
  createReadStream(archivo).pipe(res)
}
