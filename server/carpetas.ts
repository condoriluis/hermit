import {
  closeSync,
  fstatSync,
  globSync,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
  type Stats,
  statSync
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { alCambiarIdioma } from '../shared/idioma.ts'
import type { Archivo, Card, SessionMeta } from '../shared/types.ts'
import { largo } from './disco.ts'
import { porVersion } from './tamano-imagen.ts'
import { textos } from './textos/index.ts'

/**
 * Las carpetas donde trabajan los hilos: cuál es la de cada uno, las de una card, y qué hay en ellas (los archivos de un
 * glob que ya cuentan, los videos terminados y su forma). Lo comparten el avance (`server/etapas.ts`) y las galerías
 * (`server/piezas.ts`), que así no se importan uno al otro.
 */

/** Una ruta, para compararla con otra: con `/` y en minúsculas. */
export const normal = (ruta: string) => ruta.replaceAll('\\', '/').toLowerCase().replace(/\/$/, '')

/** Si dos carpetas son la misma, escritas con `/` o con `\`, o en mayúsculas o minúsculas. */
export const mismaCwd = (a: string, b: string) => normal(a) === normal(b)

/** La carpeta de un hilo: la que le nombró Hermit al crearlo o eligió el usuario, o la de su lote. */
export const suyaDe = (s: SessionMeta) => s.carpeta ?? s.lote?.carpeta

/**
 * La carpeta de un hilo dentro de `cwd` (`''` si es el propio `cwd`). La card trabaja en `cwd`, pero cada video va en su
 * carpeta: la nombra Hermit al crear el hilo (la de un lote va en `lote`), o la elige el usuario. Un hilo de antes de que
 * se nombrara no tiene, y los de Ideas trabajan en la carpeta de su canal.
 */
export const carpetaDe = (meta: SessionMeta) => suyaDe(meta) ?? ''

/** Dónde deja sus archivos el hilo: su carpeta dentro de `cwd`, o `cwd`. */
export function folderOf(meta: SessionMeta): string {
  const carpeta = carpetaDe(meta)
  return carpeta ? join(meta.cwd, carpeta) : meta.cwd
}

/**
 * La ruta de verdad, sin enlaces ni nombres cortos de Windows. De lo que aún no existe (el proyecto de una exportación que
 * empieza), la de la carpeta más cercana que sí, y el resto como está escrito.
 */
function deVerdad(ruta: string): string {
  try {
    return largo(ruta)
  } catch {
    const arriba = dirname(ruta)
    return arriba === ruta ? ruta : join(deVerdad(arriba), basename(ruta))
  }
}

/** Si dos rutas son la misma o una está dentro de la otra, también si a una se llega por un enlace. */
export function seTocan(a: string, b: string): boolean {
  const juntas = (x: string, y: string) => {
    const [p, q] = [`${normal(resolve(x))}/`, `${normal(resolve(y))}/`]
    return p.startsWith(q) || q.startsWith(p)
  }
  return juntas(a, b) || juntas(deVerdad(resolve(a)), deVerdad(resolve(b)))
}

/**
 * Si Hermit escribe sin agente en esa carpeta, dentro de ella o en una que la contiene. `escribiendo` es la lista de
 * `server/index.ts` (renders, exports del Editor y subtítulos): todo lo que borra archivos de los videos pregunta aquí.
 */
export const seEscribe = (carpeta: string, escribiendo: string[]) => escribiendo.some((r) => seTocan(r, carpeta))

/** Por qué no se borra algo de una carpeta donde `seEscribe`. Quien lo importa lee siempre el del idioma de ahora. */
export let SE_ESCRIBE = textos('galerias').seEscribe
/** Lo mismo, entero, para la respuesta de lo que se pidió borrar. Con su clave: `falla(409, 'galerias', 'noSeBorro')`. */
export let NO_SE_BORRO = textos('galerias').noSeBorro
alCambiarIdioma(() => {
  SE_ESCRIBE = textos('galerias').seEscribe
  NO_SE_BORRO = textos('galerias').noSeBorro
})

/** La carpeta del video al que pertenece un archivo terminado: la de antes de su `out/` o, sin él, donde está. */
export const carpetaDeVideo = (ruta: string) => /^(.+)[\\/]out[\\/]/.exec(ruta)?.[1] ?? dirname(ruta)

/** Un MP4 que cambió hace menos de esto se sigue escribiendo (un render, una copia): aún no está terminado. */
const FRESCO = 5000
/** Cuándo deja de estar fresco el primer MP4 que se dejó fuera, para volver a avisar entonces (`etapasApi`). */
export let frescoHasta = Infinity
/** Se va a mirar otra vez: ninguno se ha dejado fuera todavía. */
export const olvidarFresco = () => {
  frescoHasta = Infinity
}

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

/**
 * Si el patrón es el nombre de un archivo (`portada.png`, `out/final.mp4`) y no un glob: sin comodines, llaves, corchetes ni
 * paréntesis. Con `\`, `:`, `.`, `..` o un tramo vacío tampoco lo es: eso lo entiende el glob de cada sistema.
 */
const esFijo = (pattern: string) =>
  /^[^*?[\]{}()\\:]+$/.test(pattern) && pattern.split('/').every((p) => p && p !== '.' && p !== '..')

/**
 * Las rutas que coinciden con el patrón. Un nombre fijo se mira directo, que es lo que haría el glob después de armarse:
 * las galerías preguntan por cientos de portadas. El sistema decide, como en el glob, si las mayúsculas cuentan.
 */
function coincidencias(folder: string, pattern: string): string[] {
  if (!esFijo(pattern)) return globSync(pattern, { cwd: folder })
  try {
    return lstatSync(join(folder, pattern), { throwIfNoEntry: false }) ? [pattern] : []
  } catch {
    return []
  }
}

/** Lo que coincide con el patrón y ya cuenta, con su `stat`. */
export function listos(folder: string, pattern: string): { ruta: string; st: Stats }[] {
  const ahora = Date.now()
  return coincidencias(folder, pattern).flatMap((ruta) => {
    const st = statSync(join(folder, ruta), { throwIfNoEntry: false })
    return st && cuenta(st, ruta, ahora) ? [{ ruta: ruta.replaceAll('\\', '/'), st }] : []
  })
}

export function files(folder: string, pattern: string): Archivo[] {
  return listos(folder, pattern)
    .map(({ ruta, st }) => ({ ruta, t: st.mtimeMs }))
    .sort((a, b) => a.t - b.t)
}

/** El último archivo que coincide con el glob, si hay alguno. */
export const one = (folder: string, pattern?: string) => (pattern ? files(folder, pattern).at(-1) : undefined)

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
 * ni llamar a ffprobe. `undefined` si no se pudo leer. Se lee una vez por versión del archivo.
 */
export const esVertical = porVersion(leerForma)

function leerForma(file: string): boolean | undefined {
  const fd = openSync(file, 'r')
  try {
    // El `moov` va al principio o al final, según quién escribió el MP4.
    const moov = [...cajas(fd, 0, fstatSync(fd).size, true)].find((c) => c.tipo === 'moov')
    if (!moov) return undefined
    const medidas = Buffer.alloc(8)
    for (const trak of cajas(fd, moov.ini, moov.fin)) {
      if (trak.tipo !== 'trak') continue
      const tkhd = [...cajas(fd, trak.ini, trak.fin)].find((c) => c.tipo === 'tkhd')
      if (!tkhd || tkhd.fin - tkhd.ini < 8) continue
      // El ancho y el alto (16.16) son lo último del `tkhd`; una pista de audio los tiene en cero.
      if (readSync(fd, medidas, 0, 8, tkhd.fin - 8) < 8) continue
      const ancho = medidas.readUInt32BE(0)
      const alto = medidas.readUInt32BE(4)
      if (ancho && alto) return alto > ancho
    }
  } catch {
  } finally {
    closeSync(fd)
  }
  return undefined
}

/** Las cajas que se miran de un tramo: un MP4 trae unas pocas, y uno dañado podría fingir millones. */
const MAX_CAJAS = 1000

/**
 * Las cajas de un tramo de un MP4: su tipo y dónde está su contenido. Solo se leen sus cabeceras, así que el largo que
 * diga una caja dañada no reserva memoria. `arriba`: las del archivo, que pueden medir más de 4 GiB o llegar al final.
 */
function* cajas(fd: number, ini: number, fin: number, arriba = false) {
  const cab = Buffer.alloc(16)
  for (let pos = ini, n = 0; pos + 8 <= fin && n < MAX_CAJAS; n++) {
    if (readSync(fd, cab, 0, 16, pos) < 8) return
    let largo = cab.readUInt32BE(0)
    let salto = 8
    if (arriba && largo === 1) {
      largo = Number(cab.readBigUInt64BE(8))
      salto = 16
    } else if (arriba && largo === 0) largo = fin - pos
    if (largo < salto || (!arriba && pos + largo > fin)) return
    yield { tipo: cab.toString('latin1', 4, 8), ini: pos + salto, fin: pos + largo }
    pos += largo
  }
}

/** Los videos terminados de una carpeta: los de la etapa «Video», si está hecha. Los que empiezan por `_` son a medias. */
export function terminados(card: Card, folder: string): Archivo[] {
  return (card.etapas ?? [])
    .filter((e) => e.nombre === 'Video' && e.muestra && listos(folder, e.listo).length)
    .flatMap((e) => files(folder, e.muestra!))
    .filter((a) => a.ruta.endsWith('.mp4') && !basename(a.ruta).startsWith('_'))
}
