import { lstatSync, readdirSync, statSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { primeraLinea } from '../../shared/errores.ts'
import { esDeVideo, type Card, type VideoHecho } from '../../shared/types.ts'
import { folderOf } from '../carpetas.ts'
import { videosPorPartes } from '../piezas.ts'
import type { Sessions } from '../sessions.ts'

/**
 * El espacio que se libera de los videos que ya salieron: borra de su carpeta lo que se rehace solo, nunca el video
 * final. `index.ts` dice qué salió ya (`yaSalio`) y cuándo limpiar: al programar y pasado el arranque.
 */

/** Lo que espera la limpieza de lo que ya salió: lee un trozo de cada video, y al abrir Hermit estorba a las galerías. */
const TRAS_ARRANCAR = 60000

/** Lo que pone `index.ts`. */
interface Redes<D> {
  /** Si `redes.json` no se pudo leer: entonces no se borra nada. */
  roto: () => boolean
  sessions: Sessions
  /** Dónde escribe Hermit ahora mismo sin agente: carpetas de video, o el archivo en el que trabaja. */
  escribiendo: () => string[]
  cards: () => Card[]
  destinos: () => D[]
  nombreDestino: (d: D) => string
  /** Los videos terminados de un estilo que pueden ir a las redes. */
  verticalesDe: (card: Card) => Promise<VideoHecho[]>
  /** El video ya está en todos los destinos a los que puede ir, y en ninguno espera, sube o falló. */
  yaSalio: (ruta: string) => boolean
}

export function limpiezaDeVideos<D>({
  roto,
  sessions,
  escribiendo,
  cards,
  destinos,
  nombreDestino,
  verticalesDe,
  yaSalio
}: Redes<D>) {
  /**
   * Libera espacio en las carpetas de video que ya salieron: cuando todos los videos verticales de una carpeta (de primer
   * nivel dentro del `cwd` de su estilo) están programados o publicados en todas las redes conectadas, borra de ella lo
   * que se rehace solo (`regenerables`). Nunca con un agente trabajando en ese estilo. Corre al programar y pasado el
   * arranque (`TRAS_ARRANCAR`), una vuelta detrás de otra.
   */
  let limpieza = Promise.resolve()
  function limpiar(card: Card) {
    limpieza = limpieza
      .then(() => liberar(card))
      .catch((e) => console.error('redes: no pude liberar espacio:', primeraLinea(e)))
  }
  const mismaRuta = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase()
  /** Si Hermit escribe sin agente en esa carpeta, dentro de ella o en una que la contiene. */
  const seEscribe = (carpeta: string) => {
    const suya = resolve(carpeta).toLowerCase()
    return escribiendo().some((r) => {
      const otra = resolve(r).toLowerCase()
      return otra === suya || otra.startsWith(suya + sep) || suya.startsWith(otra + sep)
    })
  }
  /** Un agente o Hermit trabajan en ese estilo, sea en el video que sea. */
  const trabajaEn = (card: Card) =>
    seEscribe(card.cwd) ||
    sessions
      .list()
      .some((s) => (s.cardId === card.id || mismaRuta(s.cwd, card.cwd)) && (s.running || !!s.background?.length))
  /**
   * Un hilo de un estilo de video trabaja (o dejó algo en marcha) en la carpeta de ese archivo. Los de una card que no
   * produce videos («Nuevo estilo», «Artículo para Blogi») no cuentan: su carpeta no es la de ningún video.
   */
  function agenteEn(ruta: string) {
    const estilos = new Set(
      cards()
        .filter(esDeVideo)
        .map((c) => c.id)
    )
    return sessions.list().some((s) => {
      const rel = relative(resolve(folderOf(s)), ruta)
      return estilos.has(s.cardId) && (s.running || !!s.background?.length) && !rel.startsWith('..') && !isAbsolute(rel)
    })
  }
  /** Por qué no se puede mover ese video, si algo trabaja en su carpeta: la de antes de su `out/`. */
  function enUso(ruta: string): string | undefined {
    if (agenteEn(ruta)) return 'un agente trabaja en su carpeta'
    if (seEscribe(ruta.split(/[\\/]out[\\/]/)[0]))
      return 'se está renderizando, exportando o subtitulando un video de su carpeta'
  }
  async function liberar(card: Card) {
    const ds = destinos()
    if (roto() || !ds.length || !esDeVideo(card) || trabajaEn(card)) return
    // Deja leídos los videos sin detener el servidor; la lista que vale se saca después, de una vez.
    await videosPorPartes(card, sessions)
    const cwd = resolve(card.cwd)
    const carpetas = new Map<string, string[]>()
    for (const v of await verticalesDe(card)) {
      const rel = relative(cwd, v.ruta)
      if (rel.startsWith('..') || isAbsolute(rel) || !rel.includes(sep)) continue
      const carpeta = join(cwd, rel.split(sep)[0])
      carpetas.set(carpeta, [...(carpetas.get(carpeta) ?? []), v.ruta])
    }
    for (const [carpeta, videos] of carpetas) {
      if (!videos.every(yaSalio)) continue
      let bytes = 0
      const borradas: string[] = []
      for (const dir of regenerables(carpeta)) {
        const n = peso(dir)
        // Con un enlace dentro no se toca: podría llevar a algo que no se rehace. Y si algo empezó a trabajar, se para.
        if (n === null) continue
        if (trabajaEn(card)) return
        await rm(dir, { recursive: true, force: true })
        bytes += n
        borradas.push(relative(carpeta, dir).replaceAll('\\', '/'))
      }
      if (borradas.length)
        console.log(
          `redes: liberé ${legible(bytes)} en ${carpeta} (${borradas.join(', ')}): ya salió en ${ds.map(nombreDestino).join(' y ')}.`
        )
    }
  }

  // Lo que ya estaba programado de antes, con lo que haya en ese momento. Si Hermit se cierra antes, le toca al siguiente.
  function limpiarTrasArrancar() {
    setTimeout(() => cards().forEach(limpiar), TRAS_ARRANCAR).unref()
  }

  return { limpiar, enUso, limpiarTrasArrancar }
}

/**
 * Lo que se rehace solo en una carpeta de video, y nada más: `out/partes` y `out/redes/partes` (los tramos del episodio
 * y de los cortes de El Diff, que `final.py` y `redes.py` vuelven a hacer si faltan) y cada `_bundle_rev` dentro de
 * `out` (el bundle de las revisiones de los episodios de antes). Ni la carpeta ni su `out` pueden ser un enlace, y
 * dentro no se sigue ninguno.
 */
function regenerables(carpeta: string): string[] {
  const out = join(carpeta, 'out')
  const hallados: string[] = []
  const mirar = (dir: string) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      // Un enlace (en Windows, también una junction) no cuenta como carpeta: ni se mira dentro ni se borra.
      if (!d.isDirectory()) continue
      const ruta = join(dir, d.name)
      if (d.name === '_bundle_rev' || (d.name === 'partes' && (dir === out || dir === join(out, 'redes'))))
        hallados.push(ruta)
      else if (d.name !== 'node_modules') mirar(ruta)
    }
  }
  try {
    if (lstatSync(carpeta).isDirectory() && lstatSync(out).isDirectory()) mirar(out)
  } catch {
    return []
  }
  return hallados
}

/** Lo que pesan los archivos de una carpeta, o `null` si dentro hay un enlace. */
function peso(dir: string): number | null {
  let n = 0
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.isSymbolicLink()) return null
    const p = d.isDirectory() ? peso(join(dir, d.name)) : statSync(join(dir, d.name)).size
    if (p === null) return null
    n += p
  }
  return n
}

/** `1288490188` → `1,2 GB`. */
const legible = (bytes: number) =>
  bytes >= 2 ** 30 ? `${(bytes / 2 ** 30).toFixed(1).replace('.', ',')} GB` : `${Math.round(bytes / 2 ** 20)} MB`
