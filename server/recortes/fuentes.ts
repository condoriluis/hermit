import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, posix, relative, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { normalizarEfectos } from '../../shared/efectos.ts'
import { SEGUNDOS_VIDEO } from '../../shared/imagen-video.ts'
import {
  ajusteBase,
  type FuenteDeclarada,
  nombraClip,
  normalizarAudios,
  normalizarFuentes,
  normalizarImagenes,
  normalizarOrden,
  normalizarTextos,
  type PistaAudio,
  type RecortesDoc,
  rutaDeFuente,
  sinExportPropio,
  subtitulosGuardados,
  type TipoFuente
} from '../../shared/recortes.ts'
import { esCopia } from '../biblioteca-medios.ts'
import { guardar } from '../disco.ts'
import { ErrorHttp } from '../http.ts'
import { duracionClip } from '../medios.ts'
import { leerJson } from './voz.ts'

/**
 * Lo que hay en la carpeta de un proyecto del Editor: sus escenas, sus MP4 terminados y la copia sin editar de cada uno
 * (`revision/maestro.json`), las fuentes que declara `recortes.json`, y dónde está ahora cada archivo si la carpeta se
 * movió o se copió. El documento que se abre con ellas está en `proyecto.ts`; el export, en `exportar.ts`; de qué
 * proyecto habla una petición, en `peticion.ts`. Este archivo nunca importa a ninguno de los tres.
 */

export type ModoProyecto = 'clips' | 'post'
/** Una fuente de la pista principal. `tipo` solo lo llevan las declaradas en `recortes.json` (Spec 15.H). */
type FuenteVideo = {
  nombre: string
  ruta: string
  duracion: number
  t: number
  tipo?: TipoFuente
  /** En un MP4 terminado, todo lo que lo nombra (`archivosDelVideo`). */
  archivos?: string[]
}
export type MaestroDoc = {
  modo: 'post'
  salida: string
  /** El MP4 que dejó el último export: su fecha y, si la carpeta se copia sin ella, su contenido (`esElExportado`). */
  exportadoMtime?: number
  exportado?: { bytes: number; sha256: string }
  /** La copia es el video sin sus textos, que son filas de `recortes.json` (los de «Clips», issue 371). */
  limpia?: true
  fuentes: { nombre: string; origen: string; maestro: string; origenMtime: number }[]
}

/** Una ruta con `/`, venga del sistema que venga. */
export const conBarras = (ruta: string) => ruta.replaceAll('\\', '/')

/**
 * Una ruta de un MP4 terminado o de una copia sin editar, partida en la carpeta del proyecto y su lugar dentro de ella;
 * nada si no es ninguno de los dos.
 */
function partirRuta(guardada: string): { carpeta: string; lugar: string } | undefined {
  const m = /^(?:(.*?)\/)?((?:out\/(?:redes\/)?|(?:editor\/[^/]+\/)?revision\/)[^/]+\.mp4)$/i.exec(conBarras(guardada))
  return m ? { carpeta: m[1] ?? '', lugar: m[2] } : undefined
}

/**
 * El archivo de `raiz` que nombra una ruta de `maestro.json` (issue 377), que siempre es del proyecto. Guarda la ruta
 * entera, y si la carpeta se mueve o se copia esa ruta es la de antes: vale su lugar dentro del proyecto, nunca lo de
 * delante. Así una copia no lee ni escribe en la carpeta de la que salió.
 */
function enEstaCarpeta(raiz: string, guardada: string): string | undefined {
  const partida = partirRuta(guardada)
  return partida && join(raiz, partida.lugar)
}

/** Las carpetas donde estuvo un proyecto y los audios que nombran una de ellas (`traerAudios`). */
const CARPETAS = join('revision', 'carpetas.json')

/**
 * Las carpetas donde estuvo el proyecto antes de moverse o copiarse (issue 378), con `/`. Solo las que él mismo dice, por
 * una ruta entera que seguro es suya: el MP4 de su último export (`exportar.clave`, `maestro.json`), el audio que se
 * separó de uno de sus clips, y las que ya se sabían (`CARPETAS`). Que dos archivos se llamen igual no dice nada.
 */
function carpetasDeAntes(proyecto: string): string[] {
  const raiz = videoDeCarpeta(proyecto)?.padre ?? proyecto
  const carpetas: string[] = []
  const propia = (ruta: unknown) => {
    const partida = typeof ruta === 'string' && partirRuta(ruta)
    if (partida) carpetas.push(partida.carpeta)
  }
  for (const dir of new Set([proyecto, raiz])) {
    const leer = (f: string) => (leerJson(join(dir, f)) ?? {}) as Record<string, unknown>
    propia(leer(join('revision', 'exportar.clave')).salida)
    propia(leer(join('revision', 'maestro.json')).salida)
    const { carpetas: sabidas } = leer(CARPETAS)
    if (Array.isArray(sabidas)) carpetas.push(...sabidas.filter((c) => typeof c === 'string'))
  }
  const crudo = recortesCrudos(proyecto) as RecortesDoc | undefined
  const fuentes = normalizarFuentes(crudo) ?? []
  for (const { src, origenClip } of normalizarAudios(crudo)) {
    if (!origenClip) continue
    // El archivo de su clip: el de la escena, el de la fuente declarada (los de una copia son los del suyo) o, si no es
    // ninguna de las dos, uno de los MP4 terminados que hay aquí.
    const clip = crudo?.clips?.[origenClip]?.fuente ?? origenClip
    const suyo = /^esc-\d+$/i.test(clip) ? `clips/${clip}.mp4` : fuentes.find((f) => f.id === clip)?.ruta
    if (suyo) {
      const fin = `/${conBarras(join(relative(raiz, proyecto), suyo))}`
      if (conBarras(src).endsWith(fin)) carpetas.push(conBarras(src).slice(0, -fin.length))
    } else {
      const aqui = enEstaCarpeta(raiz, src)
      if (aqui && existsSync(aqui)) propia(src)
    }
  }
  // Una carpeta vacía o una unidad entera (`C:`) no es la de un proyecto. La más larga, antes: una puede estar en otra.
  return [...new Set(carpetas.map(normal))]
    .filter((c) => /^([a-z]:)?\/[^/]/i.test(c))
    .sort((a, b) => b.length - a.length)
}

/** Una ruta entera, de Windows, Mac o Linux: no se mira con `isAbsolute`, que solo conoce las de este sistema. */
const esEntera = (ruta: string) => /^([a-z]:)?[\\/]/i.test(ruta)

/** Una ruta con `/` y sin `.`, `..` ni barras de más: así se comparan dos. */
const normal = (ruta: string) => posix.normalize(conBarras(ruta))

/** El lugar de una ruta entera dentro de `carpeta`, las dos con `/`; en una de Windows dan igual las mayúsculas. */
function lugarEn(carpeta: string, ruta: string): string | undefined {
  const delante = ruta.slice(0, carpeta.length + 1)
  const igual = /^[a-z]:/i.test(carpeta)
    ? delante.toLowerCase() === `${carpeta}/`.toLowerCase()
    : delante === `${carpeta}/`
  return igual ? ruta.slice(carpeta.length + 1) : undefined
}

/**
 * Dónde está ahora el archivo que nombra el `src` guardado de una pista (issue 378): la única regla, la de la previa, la
 * onda, el export y lo que se guarda. Lo del proyecto, por su ruta dentro de él; también si se guardó con la ruta entera
 * de una carpeta donde estuvo (`carpetasDeAntes`), que no se lee. El MP4 de un video suelto está fuera de su carpeta: ese
 * va con su ruta entera de ahora. Una ruta entera de otro lugar, o de la que no se sabe, se queda como está.
 */
export function rutaDeAhora(proyecto: string, src: string, deAntes?: string[]): string {
  if (!esEntera(src)) return src
  const entera = normal(src)
  const raiz = videoDeCarpeta(proyecto)?.padre ?? proyecto
  let lugar = lugarEn(normal(raiz), entera)
  if (lugar === undefined)
    for (const carpeta of deAntes ?? carpetasDeAntes(proyecto)) lugar ??= lugarEn(carpeta, entera)
  if (lugar === undefined) {
    // Una copia de la biblioteca se llama por su contenido: la de aquí con ese nombre es ese audio.
    const copia = posix.join('audio', posix.basename(entera))
    return esCopia(basename(copia)) && entera.endsWith(`/${copia}`) && existsSync(join(proyecto, copia)) ? copia : src
  }
  const aqui = join(raiz, lugar)
  return rutaDeFuente(relative(proyecto, aqui)) ?? conBarras(aqui)
}

/** Las pistas de audio de un documento del proyecto, cada una con su archivo de ahora (`rutaDeAhora`). */
export function audiosDelDoc(proyecto: string, crudo: unknown): PistaAudio[] {
  const audios = normalizarAudios(crudo)
  if (!audios.some((a) => esEntera(a.src))) return audios
  const deAntes = carpetasDeAntes(proyecto)
  return audios.map((a) => ({ ...a, src: rutaDeAhora(proyecto, a.src, deAntes) }))
}

/**
 * Los audios guardados con la ruta de una carpeta de antes, para `unir.py`: escribe dónde está cada uno ahora y devuelve
 * ese archivo (`--audios`); nada si no hay ninguno. Con ellos se apuntan esas carpetas, porque el export reescribe lo
 * que las dice (`exportar.clave`, `maestro.json`) y `recortes.json` no se toca.
 */
export function traerAudios(proyecto: string): string | undefined {
  const guardados = normalizarAudios(recortesCrudos(proyecto))
  const audios = Object.fromEntries(
    audiosDelDoc(proyecto, { audios: guardados }).flatMap(({ src }, i) =>
      resolve(proyecto, src) === resolve(proyecto, guardados[i].src) ? [] : [[guardados[i].src, src]]
    )
  )
  if (!Object.keys(audios).length) return undefined
  const ruta = join(proyecto, CARPETAS)
  guardar(ruta, JSON.stringify({ carpetas: carpetasDeAntes(proyecto), audios }, null, 1))
  return ruta
}

/** `revision/maestro.json`, con su `salida` y sus `origen` en esta carpeta. El archivo no se reescribe al leerlo. */
export function leerMaestro(proyecto: string): MaestroDoc | null {
  try {
    const raw = JSON.parse(readFileSync(join(proyecto, 'revision', 'maestro.json'), 'utf8')) as MaestroDoc
    if (raw?.modo !== 'post') return null
    // Un video suelto es siempre el MP4 de su carpeta, diga lo que diga una copia de ella: nunca otro.
    const suelto = videoDeCarpeta(proyecto)?.video.ruta
    const deAqui = (guardada: string) => {
      const ruta = suelto ?? enEstaCarpeta(proyecto, guardada)
      if (!ruta) throw new Error(`«${guardada}» no es un MP4 terminado`)
      return ruta
    }
    return {
      ...raw,
      salida: deAqui(raw.salida),
      fuentes: raw.fuentes.map((f) => ({ ...f, origen: deAqui(f.origen), maestro: conBarras(f.maestro) }))
    }
  } catch {}
  return null
}

/** El contenido de cada archivo ya leído, mientras no cambien su tamaño ni su fecha: se lee entero una sola vez. */
const contenidos = new Map<string, { firma: string; sha256: Promise<string> }>()
export function sha256De(ruta: string): Promise<string> {
  const { size, mtimeMs } = statSync(ruta)
  const firma = `${size}:${mtimeMs}`
  const leido = contenidos.get(ruta)
  if (leido?.firma === firma) return leido.sha256
  const hash = createHash('sha256')
  const sha256 = pipeline(createReadStream(ruta, { highWaterMark: 1 << 20 }), hash).then(() => hash.digest('hex'))
  contenidos.set(ruta, { firma, sha256 })
  sha256.catch(() => contenidos.delete(ruta))
  return sha256
}

/**
 * ¿Es `ruta` el MP4 que dejó el último export, y no uno que el estilo rehízo después? Lo dice su fecha. Una copia de la
 * carpeta puede no conservarla (`cp -r`, un ZIP, una memoria USB): entonces lo dice su contenido, que solo se lee si el
 * tamaño es el mismo. Tomar el export por un video nuevo editaría otra vez lo ya editado y pisaría la copia sin editar.
 */
export async function esElExportado(maestro: MaestroDoc | null, ruta: string): Promise<boolean> {
  const st = statSync(ruta, { throwIfNoEntry: false })
  if (!st || !maestro?.exportadoMtime) return false
  if (Math.abs(st.mtimeMs - maestro.exportadoMtime) <= 25) return true
  const { exportado } = maestro
  return exportado?.bytes === st.size && exportado.sha256 === (await sha256De(ruta))
}

/** Un MP4 terminado del proyecto, con la fecha de su archivo. */
export type VideoTerminado = { nombre: string; ruta: string; t: number }

function mp4DeOut(proyecto: string): VideoTerminado[] {
  const suyo = videoDeCarpeta(proyecto)
  if (suyo) return [suyo.video]
  const esValido = (f: string) => /\.mp4$/i.test(f) && !/^(_|borrador|render-)/i.test(f)
  const out = join(proyecto, 'out')
  if (existsSync(out)) {
    try {
      const top = readdirSync(out).filter(esValido).sort()
      if (top.length) {
        return top.map((f) => {
          const ruta = join(out, f)
          return { nombre: top.length === 1 ? 'video-01' : basename(f, extname(f)), ruta, t: statSync(ruta).mtimeMs }
        })
      }
      const redes = join(out, 'redes')
      if (existsSync(redes)) {
        const sub = readdirSync(redes).filter(esValido).sort()
        if (sub.length) {
          return sub.map((f) => {
            const ruta = join(redes, f)
            return { nombre: basename(f, extname(f)), ruta, t: statSync(ruta).mtimeMs }
          })
        }
      }
    } catch {}
  }
  return []
}

/*
 * Una carpeta con varios MP4 terminados (los de «Clips», issue 351): cada uno es su propio proyecto del Editor, en
 * `editor/<nombre del MP4>/`. Ahí van su `recortes.json`, su `revision/` y sus medios, y desde ahí todo lo demás de este
 * archivo trabaja como con cualquier proyecto de un solo MP4: `mp4DeOut` de esa carpeta es solo el suyo.
 */

/** La carpeta del Editor de un video de `padre`. `nombre` sale siempre de `videosSueltos`, nunca de una petición. */
export const carpetaDelVideo = (padre: string, nombre: string) => join(padre, 'editor', nombre)

/** Los MP4 terminados de una carpeta por el nombre de su archivo (`mp4DeOut` llama `video-01` al que está solo). */
const terminadosPorNombre = (proyecto: string): VideoTerminado[] =>
  mp4DeOut(proyecto).map((v) => ({ ...v, nombre: basename(v.ruta, extname(v.ruta)) }))

/** Si `proyecto` es la carpeta del Editor de un video, de quién es; nada si no lo es o si su MP4 ya no está. */
export function videoDeCarpeta(proyecto: string): { padre: string; video: VideoTerminado } | undefined {
  const editor = dirname(proyecto)
  if (basename(editor) !== 'editor') return undefined
  const padre = dirname(editor)
  const video = terminadosPorNombre(padre).find((v) => v.nombre === basename(proyecto))
  return video && { padre, video }
}

/**
 * Todo lo que nombra al mismo MP4 terminado que `ruta`: él, en `out/`, y sus copias sin editar, la del proyecto y, en un
 * video suelto, la de cuando su carpeta era un solo proyecto. El audio que se separó de él guarda uno de esos nombres, y
 * lee siempre el video que se edita (issue 362): el MP4 de `out/` es el que escribe el export, y una copia es la de
 * antes si el estilo rehízo el video. Una pista de cuando la carpeta estaba en otro lugar llega aquí ya con su ruta de
 * ahora (`rutaDeAhora`). De aquí salen lo que lee el export (`post-fuentes.json`), la previa y la onda.
 */
export function archivosDelVideo(proyecto: string, ruta: string): string[] {
  const raiz = videoDeCarpeta(proyecto)?.padre ?? proyecto
  const copias = [...new Set([proyecto, raiz])].flatMap((dir) =>
    (leerMaestro(dir)?.fuentes ?? []).map((f) => ({ copia: resolve(dir, f.maestro), original: resolve(f.origen) }))
  )
  const original = copias.find((c) => c.copia === resolve(ruta))?.original ?? resolve(ruta)
  const suyos = [original, ...copias.filter((c) => c.original === original).map((c) => c.copia)]
  return [...new Set(suyos.map(conBarras))]
}

/**
 * Los videos que se editan cada uno por su lado: los de una carpeta con varios MP4 terminados. Uno que se quedó solo
 * sigue así si ya tiene lo suyo en `editor/`. Vacío en los demás proyectos (un MP4, escenas, armado a mano).
 */
export function videosSueltos(proyecto: string): VideoTerminado[] {
  const videos = terminadosPorNombre(proyecto)
  if (!videos.length || escenasDe(proyecto).length || armadoAMano(proyecto)) return []
  const conLoSuyo = (nombre: string) =>
    ['recortes.json', 'revision'].some((f) => existsSync(join(carpetaDelVideo(proyecto, nombre), f)))
  return videos.length > 1 || conLoSuyo(videos[0].nombre) ? videos : []
}

/**
 * Cuál de los `videos` era el que estaba solo cuando se editó: el `origen` de su copia sin editar o, si no se exportó,
 * el único que ya estaba al guardar. Sin saberlo seguro, ninguno.
 */
export function nombreDelSolo(padre: string, videos: VideoTerminado[], origen: string | undefined): string | undefined {
  if (origen) return videos.find((v) => resolve(v.ruta) === resolve(origen))?.nombre
  const guardado = statSync(join(padre, 'recortes.json'), { throwIfNoEntry: false })?.mtimeMs ?? 0
  const estaban = videos.filter((v) => v.t <= guardado)
  return estaban.length === 1 ? estaban[0].nombre : undefined
}

/** Las escenas de `clips/` (`esc-NN.mp4`), en orden. */
export function escenasDe(proyecto: string): string[] {
  const dir = join(proyecto, 'clips')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => /^esc-\d+\.mp4$/i.test(f))
    .sort()
}

/** `recortes.json` del proyecto, crudo; `undefined` si no hay o está roto. */
export function recortesCrudos(proyecto: string): unknown {
  try {
    return JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
  } catch {
    return undefined
  }
}

/**
 * Las fuentes que declara `recortes.json` (Spec 15.H), con su archivo y medidas: un video, lo que dura; una imagen, su
 * `hasta` (o los segundos de «Pasar a video»). Las que ya no están en el disco no entran. `undefined` si el documento
 * no tiene la clave: un proyecto de antes, que se abre como siempre.
 */
async function declaradasDe(proyecto: string, descubiertas: Set<string>): Promise<FuenteVideo[] | undefined> {
  const crudo = recortesCrudos(proyecto)
  const fuentes = normalizarFuentes(crudo)
  if (!fuentes) return undefined
  const medidas = await Promise.all(
    fuentes
      .filter((f) => !descubiertas.has(f.id))
      .map(async (f): Promise<FuenteVideo | undefined> => {
        const ruta = join(proyecto, f.ruta)
        const st = statSync(ruta, { throwIfNoEntry: false })
        if (!st?.isFile()) return undefined
        const hasta = Number((crudo as { clips?: Record<string, { hasta?: unknown }> })?.clips?.[f.id]?.hasta) || 0
        const duracion = f.tipo === 'imagen' ? hasta || SEGUNDOS_VIDEO.porDefecto : await duracionClip(ruta)
        return { nombre: f.id, ruta, duracion, t: st.mtimeMs, tipo: f.tipo }
      })
  )
  return medidas.filter((f): f is FuenteVideo => !!f)
}

/** `recortes.json` de un proyecto que declara sus fuentes, con sus listas comprobadas; `undefined` si no las declara. */
function documentoDeclarado(proyecto: string): (RecortesDoc & { fuentes: FuenteDeclarada[] }) | undefined {
  const crudo = recortesCrudos(proyecto) as RecortesDoc | undefined
  const fuentes = normalizarFuentes(crudo)
  if (!crudo || !fuentes) return undefined
  const subtitulos = subtitulosGuardados(crudo)
  return {
    ...crudo,
    clips: crudo.clips ?? {},
    fuentes,
    ...(crudo.orden ? { orden: normalizarOrden(crudo) } : {}),
    ...(crudo.audios ? { audios: audiosDelDoc(proyecto, crudo) } : {}),
    ...(crudo.textos ? { textos: normalizarTextos(crudo) } : {}),
    ...(crudo.imagenes ? { imagenes: normalizarImagenes(crudo) } : {}),
    ...(crudo.efectos ? { efectos: normalizarEfectos(crudo) } : {}),
    ...(subtitulos ? { subtitulos } : {})
  }
}

/** Los nombres con que los MP4 de `out/` entran en la línea, los de ahora y los de su última copia sin editar, menos los
 *  que ya son de una fuente declarada. */
function nombresDeOut(proyecto: string, fuentes: FuenteDeclarada[]): Set<string> {
  const nombres = [...mp4DeOut(proyecto), ...(leerMaestro(proyecto)?.fuentes ?? [])].map((f) => f.nombre)
  return new Set(nombres.filter((n) => !fuentes.some((f) => f.id === n)))
}

/**
 * ¿Se armó el proyecto en el Editor, solo con sus fuentes declaradas? Entonces lo que hay en `out/` es su propio export y
 * no una fuente (issue 344). Lo dice `revision/transcripcion.txt`, la nota que `unir.py` deja de cada montaje, aunque el
 * export se cancele o sea solo el audio, y nunca al editar un MP4 terminado (`--post`). No lo es una novela terminada
 * cuyos `clips/` ya no están (sus notas nombran escenas que no son videos soltados aquí), ni el proyecto donde alguien
 * borró sus fuentes y se quedó con el clip de su export: sin él no le quedaría nada.
 */
export function armadoAMano(proyecto: string): boolean {
  const doc = documentoDeclarado(proyecto)
  if (!doc) return false
  let notas = ''
  try {
    notas = readFileSync(join(proyecto, 'revision', 'transcripcion.txt'), 'utf8')
  } catch {
    return false
  }
  const suya = (escena: string) =>
    doc.fuentes.some((f) => basename(f.ruta, extname(f.ruta)) === escena) ||
    existsSync(join(proyecto, 'videos', `${escena}.mp4`))
  if ([...notas.matchAll(/^(esc-\d+) [[(]/gm)].some((m) => !suya(m[1]))) return false
  return doc.fuentes.length > 0 || !nombraClip(doc, nombresDeOut(proyecto, doc.fuentes))
}

/**
 * Un proyecto armado a mano que se guardó con su propio export en la línea, antes de la issue 344: lo quita de
 * `recortes.json`, que también lee `unir.py`, sin perder lo de la persona (`sinExportPropio`). Una sola vez: después ya
 * no lo nombra nada.
 */
export async function quitarExportPropio(proyecto: string): Promise<void> {
  const afectado = () => {
    const doc = documentoDeclarado(proyecto)
    const propios = nombresDeOut(proyecto, doc?.fuentes ?? [])
    return doc && nombraClip(doc, propios) && armadoAMano(proyecto) ? { doc, propios } : undefined
  }
  if (!afectado()) return
  const suyos = (await terminadosDe(proyecto))?.fuentes ?? []
  const declaradas = (await declaradasDe(proyecto, new Set())) ?? []
  const clips = [...suyos, ...declaradas].map((f) => ({ ...ajusteBase(), ...f }))
  // Se vuelve a leer: medir espera, y mientras se pudo guardar otra cosa.
  const a = afectado()
  if (a) guardar(join(proyecto, 'recortes.json'), JSON.stringify(sinExportPropio(a.doc, clips, a.propios), null, 1))
}

/**
 * Fuentes editables de un proyecto: `clips/esc-*.mp4` (Frutinovela) o los MP4 finales de `out/` (todos los demás
 * estilos, menos lo armado a mano) y, detrás, las que declara `recortes.json` (Spec 15.H). `declara`: el documento
 * tiene la clave `fuentes`, aunque esté vacía (el proyecto vacío).
 */
export async function fuentesDeProyecto(proyecto: string): Promise<{
  modo: ModoProyecto
  fuentes: FuenteVideo[]
  salidaPost?: string
  declara?: boolean
}> {
  const info = await descubiertasDe(proyecto)
  const declaradas = await declaradasDe(proyecto, new Set(info.fuentes.map((f) => f.nombre)))
  return declaradas ? { ...info, fuentes: [...info.fuentes, ...declaradas], declara: true } : info
}

/** Las fuentes que se descubren en la carpeta del proyecto, sin las declaradas. */
async function descubiertasDe(proyecto: string): Promise<{
  modo: ModoProyecto
  fuentes: FuenteVideo[]
  salidaPost?: string
}> {
  const escs = escenasDe(proyecto)
  if (escs.length) {
    return {
      modo: 'clips',
      fuentes: await Promise.all(
        escs.map(async (f) => {
          const ruta = join(proyecto, 'clips', f)
          return { nombre: basename(f, '.mp4'), ruta, duracion: await duracionClip(ruta), t: statSync(ruta).mtimeMs }
        })
      )
    }
  }
  const terminados = armadoAMano(proyecto) ? undefined : await terminadosDe(proyecto)
  return terminados ?? { modo: 'clips', fuentes: [] }
}

/**
 * El video terminado que se edita encima: su copia sin editar o los MP4 de `out/`. Nada si no hay. Es `post`, con los
 * textos en la imagen, salvo si la copia no los lleva (`limpia`): entonces son filas del Editor, como las de un proyecto
 * de clips, y la fuente es siempre la copia, tenga el MP4 la fecha que tenga. Sin ella no se abre: las filas irían sobre
 * el MP4 que ya las lleva.
 */
async function terminadosDe(
  proyecto: string
): Promise<{ modo: ModoProyecto; fuentes: FuenteVideo[]; salidaPost: string } | undefined> {
  const info = await terminadosSinMedir(proyecto)
  if (!info) return undefined
  const fuentes = await Promise.all(info.fuentes.map(async (f) => ({ ...f, duracion: await duracionClip(f.ruta) })))
  return { ...info, fuentes }
}

/** Lo de `terminadosDe` sin lo que dura cada uno: no lanza ningún programa. */
export async function terminadosSinMedir(
  proyecto: string
): Promise<{ modo: ModoProyecto; fuentes: Omit<FuenteVideo, 'duracion'>[]; salidaPost: string } | undefined> {
  const outMp4 = mp4DeOut(proyecto)
  const maestro = leerMaestro(proyecto)
  const estanCopias = !!maestro?.fuentes.every((f) => existsSync(join(proyecto, f.maestro)))
  if (maestro?.limpia && outMp4.length && !estanCopias)
    throw new ErrorHttp(
      409,
      'Falta la copia de este clip sin sus textos, y sobre el MP4 terminado saldrían dos veces. Pídele al agente que lo vuelva a hacer.'
    )
  if (maestro?.exportadoMtime && maestro.fuentes.length && estanCopias) {
    if (maestro.limpia ? existsSync(maestro.salida) : await esElExportado(maestro, maestro.salida)) {
      return {
        modo: maestro.limpia ? 'clips' : 'post',
        salidaPost: maestro.salida,
        fuentes: maestro.fuentes.map((f) => {
          const ruta = join(proyecto, f.maestro)
          return { nombre: f.nombre, ruta, t: statSync(ruta).mtimeMs, archivos: archivosDelVideo(proyecto, ruta) }
        })
      }
    }
  }

  if (!outMp4.length) return undefined
  return {
    modo: 'post',
    salidaPost: outMp4[0].ruta,
    fuentes: outMp4.map((o) => ({ ...o, archivos: archivosDelVideo(proyecto, o.ruta) }))
  }
}

/** Los videos de la pista principal de un proyecto, los que tienen cuadros que sacar: sin las imágenes declaradas. */
export async function clipsDe(proyecto: string): Promise<FuenteVideo[]> {
  return (await fuentesDeProyecto(proyecto)).fuentes.filter((f) => f.tipo !== 'imagen')
}

export function tieneFuentesProyecto(proyecto: string): boolean {
  // Un proyecto que declara sus fuentes se abre aunque no tenga ninguna (el proyecto vacío, Spec 15.H).
  if (normalizarFuentes(recortesCrudos(proyecto))) return true
  if (escenasDe(proyecto).length) return true
  if (mp4DeOut(proyecto).length > 0) return true
  return !!leerMaestro(proyecto)?.fuentes.some((f) => existsSync(join(proyecto, f.maestro)))
}
