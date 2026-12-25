import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  type ClipRecorte,
  type LineaEnMp4,
  proyectarSubtitulos,
  type ResultadoPosiciones,
  type SegmentoVoz,
  segmentosDeVoz,
  subtitulosDeClips,
  type SubtituloItem,
  vocesDelElenco,
  type VocesProyecto
} from '../../shared/recortes.ts'
import { guardar } from '../disco.ts'
import { duracionAudio } from '../medios.ts'
import { errorDe } from '../../shared/errores.ts'
import { falla } from '../http.ts'

/**
 * Lo que se dice en los clips de un proyecto: la voz generada (`voces/` y lo que suena en cada
 * `revision/<nombre>-voz.mp4`), lo que oyó `unir.py` en los demás (`revision/transcripcion-clips.json`), y la pista de
 * subtítulos y el corte automático que salen de ahí. Regenerar una línea está en `regenerar.ts`, y las rutas,
 * en `rutas-voz.ts`. Este archivo nunca importa a ninguno de los dos.
 */

type Clip = ClipRecorte

/* ---------- La voz generada (Spec 15.D) ---------- */

/** Lee un JSON; `undefined` si no está o no se entiende. */
export function leerJson(ruta: string): unknown {
  try {
    return JSON.parse(readFileSync(ruta, 'utf8'))
  } catch {
    return undefined
  }
}

/**
 * La voz del proyecto como la lee `voz_tts.py`: el elenco de `voces/personajes.json` y las líneas de `voces/<nombre>.json`
 * de cada escena de `nombres` que lo tenga. `undefined` sin elenco o sin ninguna escena con voz.
 */
export function leerVoces(proyecto: string, nombres: string[]): VocesProyecto | undefined {
  const crudo = leerJson(join(proyecto, 'voces', 'personajes.json'))
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return undefined
  const personajes = Object.fromEntries(
    Object.entries(crudo).filter((e): e is [string, string] => typeof e[1] === 'string')
  )
  const escenas: VocesProyecto['escenas'] = {}
  for (const nombre of nombres) {
    const lineas = leerJson(join(proyecto, 'voces', `${nombre}.json`))
    if (!Array.isArray(lineas) || !lineas.length) continue
    escenas[nombre] = lineas.map((l) => ({
      quien: typeof l?.quien === 'string' ? l.quien : '',
      texto: typeof l?.texto === 'string' ? l.texto : ''
    }))
  }
  return Object.keys(escenas).length ? { personajes, escenas } : undefined
}

/* ---------- La pista de subtítulos (Spec 15.E) ---------- */

/** Lo que guardan `unir.py` y «Auto» de cada clip, relativo al proyecto (`TRANSCRIPCIONES` de `unir.py`). */
export const TRANSCRIPCIONES = join('revision', 'transcripcion-clips.json')
type Transcripcion = { huella?: unknown; segmentos?: unknown; fin?: unknown }

function transcripcionesGuardadas(proyecto: string): Record<string, Transcripcion | undefined> {
  const d = leerJson(join(proyecto, TRANSCRIPCIONES))
  return d && typeof d === 'object' ? (d as Record<string, Transcripcion | undefined>) : {}
}

/** Las huellas de los clips chicos ya leídos, por su ruta, con el tamaño y la fecha de cuando se leyeron. */
const huellasDeClips = new Map<string, { clave: string; huella: string }>()

/** La huella de un clip como la apunta `unir.py` (`_huella`): su SHA-256 si pesa menos de 1 MiB, si no tamaño y fecha. */
function huellaDeClip(ruta: string): string {
  const st = statSync(ruta, { bigint: true, throwIfNoEntry: false })
  if (!st?.isFile()) return '-'
  const clave = `${st.size}:${st.mtimeNs}`
  if (st.size >= BigInt(1 << 20)) return clave
  const guardada = huellasDeClips.get(ruta)
  if (guardada?.clave === clave) return guardada.huella
  const huella = createHash('sha256').update(readFileSync(ruta)).digest('hex')
  huellasDeClips.set(ruta, { clave, huella })
  return huella
}

/**
 * El corte automático de un clip (su `finAuto`), como lo guardó el último export: exacto, en
 * `revision/transcripcion-clips.json`, si es del clip de ahora (su huella). Un proyecto exportado antes de la Spec 15.F
 * no lo tiene ahí: se lee de `revision/transcripcion.txt` (`…, recorte 0.0-6.2): …`), con un decimal, si el clip no se
 * regeneró después. Devuelve quien lo busca, por clip.
 */
export function finAutoDe(proyecto: string): (c: { nombre: string; ruta: string; t: number }) => number | undefined {
  const exactos = transcripcionesGuardadas(proyecto)
  const fin = new Map<string, number>()
  let del = 0
  try {
    const f = join(proyecto, 'revision', 'transcripcion.txt')
    del = statSync(f).mtimeMs
    for (const linea of readFileSync(f, 'utf8').split('\n')) {
      const m = /^(esc-\d+)\b.*?recorte [\d.]+-([\d.]+)/.exec(linea)
      if (m) fin.set(m[1], Number(m[2]))
    }
  } catch {}
  return (c) => {
    const e = exactos[c.nombre]
    if (typeof e?.fin === 'number') return e.huella === huellaDeClip(resolve(proyecto, c.ruta)) ? e.fin : undefined
    return c.t <= del ? fin.get(c.nombre) : undefined
  }
}

/**
 * Lo que se dice en cada clip, en segundos de su fuente, como lo usa el export para la pista de subtítulos: en una
 * escena con voz generada, su guion (`segmentosDeVoz`); en las demás, lo que oyó Whisper (`unir.py` o «Auto», en
 * `revision/transcripcion-clips.json`) si es del clip de ahora (su huella). `faltan`: los clips que hay que oír.
 */
export async function transcripcionesDe(
  proyecto: string,
  clips: Clip[],
  voces: VocesProyecto | undefined
): Promise<{ trans: Record<string, SegmentoVoz[]>; faltan: Clip[] }> {
  const oido = transcripcionesGuardadas(proyecto)
  const enMp4 = voces ? await vozEnMp4(proyecto, voces) : {}
  const trans: Record<string, SegmentoVoz[]> = {}
  const faltan: Clip[] = []
  for (const c of clips) {
    if (c.tipo === 'imagen') continue
    const lineas = c.voz ? voces?.escenas[c.nombre] : undefined
    if (lineas?.length) {
      trans[c.nombre] = segmentosDeVoz(lineas, enMp4[c.nombre] ?? [], c.duracion)
      continue
    }
    const e = oido[c.nombre]
    if (e && Array.isArray(e.segmentos) && e.huella === huellaDeClip(resolve(proyecto, c.ruta)))
      trans[c.nombre] = e.segmentos.flatMap((x): SegmentoVoz[] => {
        const start = Number(x?.start)
        const end = Number(x?.end)
        const text = typeof x?.text === 'string' ? x.text : ''
        return Number.isFinite(start) && end > start && text.trim() ? [{ start, end, text }] : []
      })
    else faltan.push(c)
  }
  return { trans, faltan }
}

/**
 * Los subtítulos que ve el Editor, los que quema el export: los guardados, cada uno anclado en su clip
 * (`proyectarSubtitulos`); sin la clave en `recortes.json`, en un proyecto de clips, la pista automática
 * (`subtitulosDeClips`), y `auto` lo dice.
 */
export async function subtitulosDeLaLinea(
  proyecto: string,
  modo: 'clips' | 'post',
  clips: Clip[],
  guardados: SubtituloItem[] | undefined,
  pos: ResultadoPosiciones
): Promise<{ subtitulos: SubtituloItem[]; auto: boolean }> {
  if (guardados) return { subtitulos: proyectarSubtitulos(guardados, pos), auto: false }
  if (modo !== 'clips') return { subtitulos: [], auto: false }
  const voces = leerVoces(
    proyecto,
    clips.map((c) => c.nombre)
  )
  const subtitulos = subtitulosDeClips(pos, (await transcripcionesDe(proyecto, clips, voces)).trans)
  return { subtitulos, auto: subtitulos.length > 0 }
}

/** El nombre del WAV de una línea en `revision/voz/`: la huella de `_wav_para` de `voz_tts.py` (sha1 del JSON de
 *  `[voz, texto]` como lo escribe Python, con «, » entre los dos). */
export const wavDeLinea = (nombre: string, voz: string, texto: string) =>
  `${nombre}-${createHash('sha1')
    .update(`[${JSON.stringify(voz)}, ${JSON.stringify(texto)}]`)
    .digest('hex')
    .slice(0, 12)}.wav`

/**
 * Lo que suena en `revision/<nombre>-voz.mp4`, línea por línea: lo que dejó `voz_tts.py` en `revision/<nombre>-voz.json`.
 * Un MP4 armado antes de ese archivo suena los WAV de las líneas tal como están, mientras estén todos (se miden); desde
 * la primera que falta no se sabe. Sin MP4, nada suena.
 */
async function enMp4De(proyecto: string, nombre: string, voces: VocesProyecto): Promise<LineaEnMp4[]> {
  const revision = join(proyecto, 'revision')
  if (!existsSync(join(revision, `${nombre}-voz.mp4`))) return []
  const m = leerJson(join(revision, `${nombre}-voz.json`)) as { lineas?: unknown } | undefined
  if (Array.isArray(m?.lineas))
    return m.lineas.map((l) => ({
      voz: typeof l?.voz === 'string' ? l.voz : null,
      texto: typeof l?.texto === 'string' ? l.texto : null,
      dur: Number.isFinite(l?.dur) ? Math.max(0, Number(l.dur)) : 0
    }))
  const out: LineaEnMp4[] = []
  for (const l of voces.escenas[nombre] ?? []) {
    const voz = voces.personajes[l.quien]
    const texto = l.texto.trim()
    const wav = voz ? join(revision, 'voz', wavDeLinea(nombre, voz, texto)) : ''
    if (!wav || !existsSync(wav)) break
    out.push({ voz, texto, dur: await duracionAudio(wav) })
  }
  return out
}

/** Lo que suena en el MP4 de la voz de cada escena con líneas. */
export async function vozEnMp4(
  proyecto: string,
  voces: VocesProyecto | undefined
): Promise<Record<string, LineaEnMp4[]>> {
  const out: Record<string, LineaEnMp4[]> = {}
  if (!voces) return out
  for (const nombre of Object.keys(voces.escenas)) out[nombre] = await enMp4De(proyecto, nombre, voces)
  return out
}

/**
 * Lo que el Editor pide guardar en `voces/`, contra lo que hay: las mismas escenas y el mismo número de líneas, cada
 * una de un personaje del elenco y con texto, y el mismo elenco con voces que ya conoce (`vocesDelElenco`, con las que
 * suenan en los MP4 de la voz: `enMp4`). Añadir o quitar líneas o
 * personajes no se hace desde aquí. Devuelve lo que se escribe, o el error.
 */
export function vocesAGuardar(
  actual: VocesProyecto,
  pedido: unknown,
  enMp4: Record<string, LineaEnMp4[]> = {}
): VocesProyecto | ReturnType<typeof errorDe> {
  const p = pedido as Partial<VocesProyecto> | undefined
  if (!p || typeof p.personajes !== 'object' || typeof p.escenas !== 'object')
    return errorDe(falla(400, 'exportar', 'faltanVoces'))
  const nombres = Object.keys(actual.personajes)
  const voces = new Set(vocesDelElenco(actual, enMp4))
  const personajes: Record<string, string> = {}
  for (const n of nombres) {
    const v = (p.personajes as Record<string, unknown>)[n]
    if (typeof v !== 'string' || !voces.has(v)) return errorDe(falla(400, 'exportar', 'vozFueraDelElenco', n))
    personajes[n] = v
  }
  if (Object.keys(p.personajes).some((n) => !(n in actual.personajes)))
    return errorDe(falla(400, 'exportar', 'sinPersonajesNuevos'))
  const escenas: VocesProyecto['escenas'] = {}
  for (const [nombre, lineas] of Object.entries(actual.escenas)) {
    const pedidas = (p.escenas as Record<string, unknown>)[nombre] ?? lineas
    if (!Array.isArray(pedidas) || pedidas.length !== lineas.length)
      return errorDe(falla(400, 'exportar', 'mismasLineas', nombre, lineas.length))
    escenas[nombre] = []
    for (const l of pedidas) {
      const quien = typeof l?.quien === 'string' ? l.quien : ''
      const texto = typeof l?.texto === 'string' ? l.texto.trim() : ''
      if (!(quien in actual.personajes)) return errorDe(falla(400, 'exportar', 'noEstaEnElElenco', quien))
      if (!texto) return errorDe(falla(400, 'exportar', 'lineaVacia'))
      escenas[nombre].push({ quien, texto })
    }
  }
  if (Object.keys(p.escenas).some((n) => !(n in actual.escenas)))
    return errorDe(falla(400, 'exportar', 'esaEscenaSinVoz'))
  return { personajes, escenas }
}

/** Escribe en `voces/` lo que cambió (`guardar`, temporal y reemplazo). Dice si escribió algo. */
export function escribirVoces(proyecto: string, antes: VocesProyecto, nuevas: VocesProyecto): boolean {
  const texto = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
  let cambio = false
  if (JSON.stringify(antes.personajes) !== JSON.stringify(nuevas.personajes)) {
    guardar(join(proyecto, 'voces', 'personajes.json'), texto(nuevas.personajes))
    cambio = true
  }
  for (const [nombre, lineas] of Object.entries(nuevas.escenas)) {
    if (JSON.stringify(antes.escenas[nombre]) === JSON.stringify(lineas)) continue
    guardar(join(proyecto, 'voces', `${nombre}.json`), texto(lineas))
    cambio = true
  }
  return cambio
}
