import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { type EfectoEncima, normalizarEfectos } from '../../shared/efectos.ts'
import {
  type AjusteClip,
  ajusteBase,
  type ClipRecorte,
  duracionesDe,
  type EstadoPista,
  type EstadoPistaAudio,
  type EstiloSubtitulo,
  type ExportPreset,
  type FormatoVideo,
  type ImagenEncima,
  limpiarAjuste,
  normalizarAudioPistas,
  normalizarEstadoPista,
  normalizarEstiloSubtitulo,
  normalizarExport,
  normalizarFormato,
  normalizarFuentes,
  normalizarImagenes,
  normalizarOrden,
  normalizarRecortes,
  normalizarTextos,
  type OverlayTexto,
  type PistaAudio,
  type RecortesDoc,
  rutaDeFuente,
  serializarRecortes,
  type SubtituloItem,
  subtitulosGuardados
} from '../../shared/recortes.ts'
import { capasDe, declaracionPost, materialDe, pistasDeclaradas } from './declaracion.ts'
import { audiosDelDoc, conBarras, fuentesDeProyecto, type ModoProyecto, recortesCrudos } from './fuentes.ts'
import { finAutoDe, TRANSCRIPCIONES } from './voz.ts'
import { errorDe } from '../../shared/errores.ts'
import { falla } from '../http.ts'

/**
 * El documento que abre el Editor: los clips medidos con lo guardado encima (`clipsMedidos`), el `recortes.json` entero y
 * comprobado (`leerDocumento`), y la marca de lo guardado con que un guardado sabe si alguien escribió en medio
 * (`huellaGuardada`). Los archivos salen de `fuentes.ts`; el export está en `exportar.ts`, y guardar, en
 * `rutas-guardar.ts`. Este archivo nunca importa a ninguno de los dos.
 */

type Clip = ClipRecorte

/** `recortes.json` del proyecto, crudo; {} si no hay o está roto (un archivo roto no tira el editor). */
function leerRecortes(
  proyecto: string,
  nombres: Set<string>,
  duraciones: Record<string, number>
): Record<string, AjusteClip> {
  try {
    return normalizarRecortes(JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8')), nombres, duraciones)
  } catch {
    return {}
  }
}

/** Las fechas de los clips y de lo que el GET devuelve: si ninguna cambió, se reusa la medición. */
const huellaDe = (proyecto: string, clips: { t: number }[]): string =>
  [
    ...clips.map((c) => c.t),
    ...['recortes.json', join('revision', 'transcripcion.txt'), TRANSCRIPCIONES].map(
      (f) => statSync(join(proyecto, f), { throwIfNoEntry: false })?.mtimeMs
    )
  ].join()

/**
 * La marca de lo guardado de un proyecto (issue 361): todo lo que el Editor lee y vuelve a escribir. El GET la da, el
 * guardado la devuelve, y si ya no es la misma, alguien escribió en medio. Es del contenido y no de la fecha: también ve
 * lo que se cambió a mano en la carpeta, y escribir lo mismo no es un cambio.
 */
export function huellaGuardada(proyecto: string): string {
  const h = createHash('sha256')
  const archivo = (f: string) => {
    try {
      h.update(readFileSync(join(proyecto, f)))
    } catch {}
    h.update(`\0${f}\0`)
  }
  archivo('recortes.json')
  // Las capas del estilo: lo declarado, y lo cambiado encima (`guardarCapasDelEstilo`).
  archivo(join('src', 'edicion.json'))
  h.update(JSON.stringify(capasDe(proyecto)))
  const material = materialDe(proyecto)
  if (Object.keys(material).length) h.update(JSON.stringify(material))
  try {
    for (const f of readdirSync(join(proyecto, 'voces')).sort()) if (f.endsWith('.json')) archivo(join('voces', f))
  } catch {}
  return h.digest('hex').slice(0, 16)
}

/**
 * Lo que contesta un guardado hecho sobre algo que ya no es lo guardado, sin escribir nada: el Editor lo lee otra vez y
 * junta las dos ediciones (`juntarEdiciones`). Sin `huella` (una página de antes, un script) se guarda como siempre. Se
 * mira justo antes de escribir, sin esperas en medio.
 */
export const cambioEnMedio = (proyecto: string, huella: string | undefined) => {
  const ahora = huella === undefined ? huella : huellaGuardada(proyecto)
  return ahora === huella ? undefined : { ...errorDe(falla(409, 'exportar', 'edicionCambio')), huella: ahora }
}

/** El GET medido hace un momento sigue valiendo: los clips no cambiaron ni los ajustes. */
const medidas = new Map<string, { huella: string; modo: ModoProyecto; clips: Clip[] }>()

/** Lo guardado cambió, o el export dejó otro MP4: la próxima lectura mide otra vez. */
export const olvidarMedidas = (proyecto: string) => {
  medidas.delete(proyecto)
}

/**
 * La voz generada de cada escena, como la usa `unir.py`: con `voces/personajes.json` y `voces/<nombre>.json`,
 * `voz_tts.py` deja `revision/<nombre>-voz.mp4` (la misma imagen, con la voz). Solo cuando ya existe: antes del primer
 * armado no hay voz que separar. Va fuera de la caché de `medidas`: armar la crea sin tocar los clips.
 */
function conVoz(proyecto: string, modo: ModoProyecto, clips: Clip[]): Clip[] {
  if (modo !== 'clips' || !existsSync(join(proyecto, 'voces', 'personajes.json'))) return clips
  return clips.map((c) => {
    const voz = `revision/${c.nombre}-voz.mp4`
    return existsSync(join(proyecto, 'voces', `${c.nombre}.json`)) && existsSync(join(proyecto, voz))
      ? { ...c, voz }
      : c
  })
}

export async function clipsMedidos(proyecto: string): Promise<{ modo: ModoProyecto; clips: Clip[] }> {
  const info = await fuentesDeProyecto(proyecto)
  const crudos = info.fuentes
  const h = huellaDe(proyecto, crudos)
  const guardada = medidas.get(proyecto)
  if (guardada && guardada.huella === h && guardada.modo === info.modo)
    return { modo: guardada.modo, clips: conVoz(proyecto, guardada.modo, guardada.clips) }
  const nombres = new Set(crudos.map((c) => c.nombre))
  const guardados = leerRecortes(proyecto, nombres, duracionesDe(crudos))
  const finAutoPor = info.modo === 'clips' ? finAutoDe(proyecto) : undefined
  const clips: Clip[] = crudos.map((c) => {
    const { t, ...resto } = c
    const r = guardados[c.nombre] ?? ajusteBase()
    return {
      ...resto,
      mtime: Math.round(t),
      ruta: conBarras(resto.ruta),
      src: rutaDeFuente(relative(proyecto, resto.ruta)),
      desde: r.desde,
      hasta: r.hasta,
      transicion: r.transicion,
      ...(r.transicionDur ? { transicionDur: r.transicionDur } : {}),
      ...(r.transicionParams ? { transicionParams: r.transicionParams } : {}),
      finAuto: finAutoPor?.(c),
      quita: r.quita,
      cortes: r.cortes,
      ...(r.velocidad ? { velocidad: r.velocidad } : {}),
      ...(r.reversa ? { reversa: true } : {}),
      ...(r.congelarEn !== undefined ? { congelarEn: r.congelarEn } : {}),
      ...(r.crop ? { crop: r.crop } : {}),
      ...(r.color ? { color: r.color } : {}),
      ...(r.keyframes?.length ? { keyframes: r.keyframes } : {}),
      volumen: r.volumen,
      silencio: r.silencio,
      audioSeparado: r.audioSeparado,
      ...(r.audioOffset ? { audioOffset: r.audioOffset } : {}),
      fadeIn: r.fadeIn,
      fadeOut: r.fadeOut
    }
  })
  medidas.set(proyecto, { huella: h, modo: info.modo, clips })
  return { modo: info.modo, clips: conVoz(proyecto, info.modo, clips) }
}

export async function leerDocumento(
  proyecto: string,
  guardado: unknown = recortesCrudos(proyecto)
): Promise<{ modo: ModoProyecto; clipsBase: Clip[]; doc: RecortesDoc }> {
  const { modo, clips } = await clipsMedidos(proyecto)
  const nombres = new Set(clips.map((c) => c.nombre))
  const duraciones = duracionesDe(clips)
  let audios: PistaAudio[] = []
  let orden: string[] = []
  let ajustes: Record<string, AjusteClip> = {}
  let textos: OverlayTexto[] = []
  let imagenes: ImagenEncima[] = []
  let efectos: EfectoEncima[] = []
  // Sin la clave en el archivo sigue sin ella: las acciones del agente guardan este documento.
  let subtitulos: SubtituloItem[] | undefined
  let subEstilo: EstiloSubtitulo | undefined
  let formato: FormatoVideo | undefined
  let exportar: ExportPreset | undefined
  let pistaVideo: EstadoPista | undefined
  let pistaAudio: EstadoPista | undefined
  let audioPistas: Record<string, EstadoPistaAudio> | undefined
  let fuentes: RecortesDoc['fuentes']
  try {
    const crudo = guardado as { [clave: string]: unknown } | undefined
    fuentes = normalizarFuentes(crudo)
    audios = audiosDelDoc(proyecto, crudo)
    ajustes = normalizarRecortes(crudo, nombres, duraciones)
    orden = normalizarOrden(crudo, new Set([...nombres, ...Object.keys(ajustes)]))
    textos = normalizarTextos(crudo)
    imagenes = normalizarImagenes(crudo)
    efectos = normalizarEfectos(crudo)
    subtitulos = subtitulosGuardados(crudo)
    subEstilo = normalizarEstiloSubtitulo(crudo)
    formato = normalizarFormato(crudo)
    exportar = normalizarExport(crudo)
    pistaVideo = normalizarEstadoPista(crudo?.pistaVideo)
    pistaAudio = normalizarEstadoPista(crudo?.pistaAudio)
    audioPistas = normalizarAudioPistas(crudo?.audioPistas)
  } catch {}
  // Las pistas que el Editor muestra de la declaración: el agente las ve y las cambia igual, y la primera acción que
  // guarda las deja en `recortes.json` con sus clips mudos, como el primer guardado del Editor.
  const declaradas =
    modo === 'post' ? pistasDeclaradas(declaracionPost(proyecto, clips), guardado, clips, ajustes) : null
  if (declaradas) {
    audios = declaradas.audios
    for (const c of declaradas.mudos) {
      const ajuste = limpiarAjuste(c, c.duracion)
      if (ajuste) ajustes[c.nombre] = ajuste
    }
  }
  const doc: RecortesDoc = serializarRecortes(ajustes, nombres, audios, orden, {
    textos,
    imagenes,
    efectos,
    subtitulos,
    subEstilo,
    formato,
    exportar,
    pistaVideo,
    pistaAudio,
    audioPistas,
    fuentes
  })
  return { modo, clipsBase: declaradas?.clips ?? clips, doc }
}
