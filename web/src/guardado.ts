import { mensaje } from '../../shared/errores.ts'
import {
  type AccionEditorClips,
  claveSnapshot,
  crearGuardado,
  editorClipsReducer,
  type EstadoEditorClips,
  estadoInicialEditor,
  type HistorialEditor,
  type SnapshotEdicion
} from '../../shared/editor-clips'
import { type AjusteClip, normalizarImagenes } from '../../shared/recortes'
import { type EdicionConFuentes, juntarEdiciones } from '../../shared/recortes-juntar'
import { api, avisarAlSalir, ErrorApi } from './api'
import { type Donde, params } from './archivos'
import { guardarEdiciones } from './edicion'
import { olvidar, recordado, recordar } from './recordado'
import type { DatosRecortes } from './recortes-datos'
import { ajusteDeClip } from './reproduccion-clips'
import { emitir, escuchar } from './senales'
import { toast } from './Toast'

/**
 * La edición de la línea de tiempo (`recortes.json`) de cada video abierto y cómo se guarda, fuera de React, como la
 * edición a mano (`edicion.ts`): al cerrarse el Editor, lo que falte se guarda desde aquí, siempre en su hilo y su video.
 * Lo que no se pudo guardar se dice, con el nombre del video, y se queda: se intenta otra vez al volver el servidor, y al
 * volver a abrirlo está como se dejó. Sin Editor ni nada pendiente, se olvida. Antes de cerrarse, la ventana de Hermit pide
 * acabar de guardar (`guardarAlCerrar`).
 */

/** Lo que se ve de una edición: cambia entero, para que el Editor se dibuje solo si cambió algo. */
export type VistaEdicion = {
  datos: DatosRecortes | null
  estado: EstadoEditorClips
  guardando: boolean
  error: string
  /** Guardados que no contestaron: pudieron escribirse o no. Si lo guardado resulta ser uno, no lo cambió otro. */
  dudosas: SnapshotEdicion[]
  /** Otro cambió este video (con su `huella`, si fue la edición) y falta leerlo: entra cuando no haya nada a medias. */
  aviso: { huella?: string } | null
}
export type CopiaLinea = {
  /** El hilo o la ruta que la abrió. */
  readonly clave: string
  /** De quién es. Con `proyecto`, su hilo ya trabaja en otra carpeta y se guarda por la suya. */
  donde: Donde & { proyecto?: string }
  v: VistaEdicion
  /** La marca de lo último que se leyó o se guardó: si el archivo ya no es ese, el guardado contesta 409. */
  huella?: string
  /** Las voces como están en `voces/`: guardar las escribe solo si cambiaron (fuera de `recortes.json`). */
  voces: string
  readonly cola: ReturnType<typeof crearGuardado>
  /** El Editor que la enseña. Sin él, está cerrada: ya no se edita, solo se acaba de guardar. */
  panel?: (v: VistaEdicion) => void
  /** El último guardado contestó 403 (ya no está su hilo o su carpeta) o 404 (ese video): otro intento no serviría. */
  sinSitio?: boolean
  /** El aviso de que no se pudo guardar, mientras se ve. */
  toast?: string
}

/** Las abiertas, y las cerradas a las que les falta guardar algo. */
const copias = new Set<CopiaLinea>()

/** Lo que se guarda de la edición. Las listas van siempre, aunque vacías: sin la clave, el servidor deja las de antes. */
export const recortesDe = (s: EdicionConFuentes, subtitulosAuto?: boolean) => ({
  version: 2,
  clips: s.ajustes,
  ...(s.orden.length ? { orden: s.orden } : {}),
  audios: s.audios,
  textos: s.textos ?? [],
  subtitulos: s.subtitulos ?? [],
  imagenes: s.imagenes ?? [],
  efectos: s.efectos ?? [],
  ...(subtitulosAuto ? { subtitulosAuto: true } : {}),
  ...(s.subEstilo ? { subEstilo: s.subEstilo } : {}),
  ...(s.formato ? { formato: s.formato } : {}),
  ...(s.exportar ? { exportar: s.exportar } : {}),
  ...(s.pistaVideo ? { pistaVideo: s.pistaVideo } : {}),
  ...(s.pistaAudio ? { pistaAudio: s.pistaAudio } : {}),
  ...(s.audioPistas ? { audioPistas: s.audioPistas } : {}),
  ...(s.fuentes ? { fuentes: s.fuentes } : {})
})

/** La edición que hay en lo que dio el servidor. */
function edicionDe(d: DatosRecortes): EdicionConFuentes {
  const ajustes: Record<string, AjusteClip> = Object.fromEntries(d.clips.map((c) => [c.nombre, ajusteDeClip(c)]))
  return {
    ajustes: { ...ajustes, ...d.copias },
    orden: d.orden ?? [],
    audios: d.audios ?? [],
    textos: d.textos ?? [],
    subtitulos: d.subtitulos ?? [],
    // Sin su `falta`, que dice el servidor y no se guarda.
    imagenes: normalizarImagenes(d.imagenes ?? []),
    efectos: d.efectos ?? [],
    ...(d.subEstilo ? { subEstilo: d.subEstilo } : {}),
    ...(d.formato ? { formato: d.formato } : {}),
    ...(d.exportar ? { exportar: d.exportar } : {}),
    ...(d.pistaVideo ? { pistaVideo: d.pistaVideo } : {}),
    ...(d.pistaAudio ? { pistaAudio: d.pistaAudio } : {}),
    ...(d.audioPistas ? { audioPistas: d.audioPistas } : {}),
    ...(d.voces ? { voces: d.voces } : {}),
    ...(d.fuentes ? { fuentes: d.fuentes } : {})
  }
}

const vocesDe = (s: { voces?: unknown }) => JSON.stringify(s.voces ?? null)
/** El proyecto como lo ve la persona: el nombre de su carpeta, o del video. */
const nombreDe = (c: CopiaLinea) => c.v.datos?.proyecto.split(/[\\/]/).pop() ?? ''

export function cambiar(c: CopiaLinea, cambio: Partial<VistaEdicion>) {
  c.v = { ...c.v, ...cambio }
  c.panel?.(c.v)
}
function aplicar(c: CopiaLinea, accion: AccionEditorClips) {
  const estado = editorClipsReducer(c.v.estado, accion)
  if (estado !== c.v.estado) cambiar(c, { estado })
}
/** Lo que hace la persona. Lo que llega con el Editor ya cerrado (el final de un gesto) no cuenta. */
export function editar(c: CopiaLinea, accion: AccionEditorClips) {
  if (c.panel) aplicar(c, accion)
}

/** Una edición por leer. */
export const nuevaCopia = (clave: string, donde: Donde, snap: boolean): CopiaLinea => ({
  clave,
  donde,
  v: { datos: null, estado: estadoInicialEditor(snap), guardando: false, error: '', dudosas: [], aviso: null },
  voces: 'null',
  cola: crearGuardado()
})

/** La de un video recién leído. `historial`: lo que se podía deshacer en él, si sigue como se dejó. */
export function copiaDe(
  clave: string,
  donde: Donde,
  d: DatosRecortes,
  snap: boolean,
  historial?: HistorialEditor & { present: SnapshotEdicion }
): CopiaLinea {
  const c = nuevaCopia(clave, { ...donde, video: d.video }, snap)
  const snapshot = edicionDe(d)
  // El agente pudo editarlo mientras.
  const vale = historial && claveSnapshot(historial.present) === claveSnapshot(snapshot)
  c.huella = d.huella
  c.voces = vocesDe(d)
  aplicar(c, { type: 'INIT', proyecto: d.proyecto, snapshot, ...(vale ? { historial } : {}) })
  cambiar(c, { datos: d })
  return c
}

/**
 * Lo que guardó otro se junta con lo que se ve, sin quitar lo que la persona aún no ha guardado ni lo que puede deshacer.
 * Lo que cambiaron los dos se queda como lo tiene ella, y se le dice.
 */
export function juntar(c: CopiaLinea, d: DatosRecortes) {
  const suya = edicionDe(d)
  const sinVoces = (s: SnapshotEdicion) => claveSnapshot({ ...s, voces: undefined })
  const mia = c.v.dudosas.length ? c.v.dudosas.find((s) => sinVoces(s) === sinVoces(suya)) : undefined
  // No es de otro: es un guardado de aquí que no llegó a contestar. Lo que se haya deshecho desde entonces, sigue deshecho.
  if (mia)
    aplicar(c, {
      type: 'MARCAR_GUARDADO',
      snapshot: { ...suya, voces: vocesDe(mia) === vocesDe(suya) ? suya.voces : c.v.estado.saved.voces }
    })
  c.huella = d.huella
  c.voces = vocesDe(d)
  const { saved, present, undo, redo } = c.v.estado
  const opciones = { clips: d.clips, conAnclas: d.modo === 'clips' }
  const { clips, choques } = juntarEdiciones(saved, [present, ...undo, ...redo], suya, opciones)
  const estado = editorClipsReducer(c.v.estado, { type: 'JUNTAR', suya, ...opciones })
  cambiar(c, { datos: { ...d, clips }, estado, dudosas: [], aviso: null })
  if (choques.length)
    toast.info(`Esto también cambió${c.panel ? '' : ` en «${nombreDe(c)}»`} mientras editabas`, {
      descripcion: `Se queda lo tuyo: ${choques.slice(0, 3).join(', ')}${choques.length > 3 ? ` y ${choques.length - 3} más` : ''}.`,
      duracion: 8000
    })
}

const pendiente = ({ estado, guardando, dudosas }: VistaEdicion) =>
  guardando || dudosas.length > 0 || claveSnapshot(estado.present) !== estado.savedKey

const pedidoLinea = (c: CopiaLinea, s: SnapshotEdicion) => ({
  ...c.donde,
  huella: c.huella,
  recortes: recortesDe(s, c.v.datos?.subtitulosAuto)
})

async function escribir(c: CopiaLinea, snapshot: SnapshotEdicion): Promise<boolean | 'juntada'> {
  // Tras juntar puede no quedar nada: lo de aquí ya estaba guardado.
  if (!pendiente(c.v)) return true
  /** La marca de cada guardado, para el siguiente. */
  const apuntar = (huella: string | undefined, saved: SnapshotEdicion) => {
    c.huella = huella
    aplicar(c, { type: 'MARCAR_GUARDADO', snapshot: saved })
  }
  c.sinSitio = false
  cambiar(c, { guardando: true, error: '' })
  try {
    const r = await api<{ edicion?: boolean; huella?: string }>('/api/recortes', pedidoLinea(c, snapshot))
    // Lo cambiado en las capas del estilo fue a `public/edicion.json` (`capas`): los paneles que guardan su copia de la
    // edición (la entrada de escena, el estilo de los subtítulos) la releen, y no la pisan con una vieja.
    if (r?.edicion && c.donde.sesion) emitir('edicion', c.donde.sesion)
    // La voz va a `voces/*.json`, aparte: solo si cambió (una edición, o deshacerla).
    const conVoz = !!snapshot.voces && vocesDe(snapshot) !== c.voces
    apuntar(r.huella, conVoz ? { ...snapshot, voces: c.v.estado.saved.voces } : snapshot)
    if (conVoz) {
      const pedido = { ...c.donde, huella: r.huella, voces: snapshot.voces }
      const v = await api<{ huella?: string }>('/api/recortes/voz', pedido)
      c.voces = vocesDe(snapshot)
      apuntar(v.huella, snapshot)
    }
    cambiar(c, { dudosas: [] })
    olvidar(A_MEDIAS + c.clave)
    return true
  } catch (e) {
    try {
      if (!(e instanceof ErrorApi) || e.status !== 409 || !e.datos?.huella) throw e
      const d = await api<DatosRecortes>(`/api/recortes?${params(c.donde)}`)
      const proyecto = c.v.datos?.proyecto
      if (d.proyecto === proyecto) juntar(c, d)
      // El hilo cambió de carpeta: lo de aquí no se junta con otro video, va al suyo.
      else if (!c.donde.proyecto) c.donde = { proyecto, video: c.donde.video }
      else throw e
      return 'juntada'
    } catch (otro) {
      c.sinSitio = otro instanceof ErrorApi && (otro.status === 403 || otro.status === 404)
      const { dudosas } = c.v
      const duda = !(e instanceof ErrorApi) && dudosas.at(-1) !== snapshot
      cambiar(c, { error: mensaje(otro), ...(duda ? { dudosas: [...dudosas, snapshot] } : {}) })
      return false
    }
  } finally {
    cambiar(c, { guardando: false })
  }
}

/** Guarda lo que se ve. Si otro guardó antes, lee lo suyo, lo junta con lo de aquí y guarda las dos cosas. */
export const guardarLinea = (c: CopiaLinea): Promise<boolean> =>
  c.v.datos
    ? c.cola.todo(
        () => c.v.estado.present,
        (s) => escribir(c, s)
      )
    : Promise.resolve(false)

/** Hay algo sin guardar, o guardándose. */
export const faltaGuardar = (c: CopiaLinea) => !!c.v.datos && pendiente(c.v)

function quitarAviso(c: CopiaLinea) {
  if (c.toast) toast.quitar(c.toast)
  c.toast = undefined
}

/** Guarda lo de una cerrada, y la olvida. Si no se puede, lo dice una vez y la conserva, salvo que ya no haya dónde. */
async function acabar(c: CopiaLinea) {
  const bien = await guardarLinea(c)
  // Se volvió a abrir: lo dice su píldora.
  if (c.panel) return
  if (bien) {
    copias.delete(c)
    if (c.toast) toast.success(`Ya se guardó lo último de «${nombreDe(c)}»`)
    quitarAviso(c)
  } else if (c.sinSitio) {
    // Dos que esperaban al mismo guardado: lo dice una.
    if (!copias.delete(c)) return
    quitarAviso(c)
    toast.error(`Se perdió lo último de «${nombreDe(c)}»`, {
      descripcion: 'Su hilo, su carpeta o ese video ya no existe, y no hay dónde guardarlo.',
      duracion: 0
    })
  } else
    c.toast ??= toast.error(`No se guardó lo último de «${nombreDe(c)}»`, {
      descripcion: `${c.v.error} No se ha perdido: se intentará al reconectar o cuando vuelvas a abrirlo.`,
      duracion: 0
    })
}

/** Lo último de un video que se quedó a medias al cerrar la página, por su clave: al volver a abrirlo se dice. */
const A_MEDIAS = 'recortes-a-medias:'

/**
 * La página se cierra o se recarga: lo pendiente va en un solo pedido, sin esperar lo que conteste, y la `huella` evita
 * que pise lo de otro. Cuando no se puede confiar en que se escriba, se apunta para decirlo al volver.
 */
function alSalir() {
  for (const c of copias) {
    if (!faltaGuardar(c)) continue
    const { estado, guardando, dudosas, error, aviso } = c.v
    const { present, saved, savedKey } = estado
    const conVoz = !!present.voces && vocesDe(present) !== c.voces
    const linea = guardando || dudosas.length > 0 || claveSnapshot({ ...present, voces: saved.voces }) !== savedKey
    const cabe = linea
      ? avisarAlSalir('/api/recortes', pedidoLinea(c, present))
      : avisarAlSalir('/api/recortes/voz', { ...c.donde, huella: c.huella, voces: present.voces })
    // La línea y la voz son dos pedidos, y el segundo necesita la huella que conteste el primero.
    if (!cabe || (linea && conVoz) || guardando || dudosas.length || error || aviso) recordar(A_MEDIAS + c.clave, '1')
  }
}

/** Cuánto se espera a guardar antes de cerrar Hermit: menos que `LIMITES.guardar` de `electron/cierre.ts`. */
export const TOPE_GUARDAR = 3000

/**
 * Hermit se va a cerrar (`electron/cierre.ts`): acaba de guardar todo lo que se edita, y dice qué no se pudo, como lo ve la
 * persona. Lo que el servidor no conteste a tiempo cuenta como sin guardar. Los borradores no esperan a nadie: se guardan
 * con cada tecla (`borradores.ts`).
 */
export async function guardarAlCerrar(tope = TOPE_GUARDAR): Promise<string[]> {
  // Un gesto a medias acaba donde iba, como al cerrar el Editor.
  for (const c of copias) aplicar(c, { type: 'ARRASTRE_FIN' })
  const lineas = [...copias].filter(faltaGuardar)
  // Si el equipo se apaga antes de acabar, al volver se dice.
  for (const c of lineas) recordar(A_MEDIAS + c.clave, '1')
  let aMano = false
  let reloj: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    Promise.all([
      ...lineas.map(guardarLinea),
      guardarEdiciones().then((bien) => {
        aMano = bien
      })
    ]),
    new Promise((ok) => {
      reloj = setTimeout(ok, tope)
    })
  ])
  clearTimeout(reloj)
  // Al cerrarse la página, `alSalir` lo vuelve a apuntar si hace falta.
  for (const c of lineas) olvidar(A_MEDIAS + c.clave)
  return [
    ...lineas.filter(faltaGuardar).map((c) => `Lo último de «${nombreDe(c)}»`),
    ...(aMano ? [] : ['Lo último que cambiaste a mano en los subtítulos o las escenas'])
  ]
}

let oyendo = false
/** Enseña una edición en un Editor. */
export function abrirCopia(c: CopiaLinea, panel: (v: VistaEdicion) => void) {
  if (!oyendo) {
    oyendo = true
    addEventListener('pagehide', alSalir)
    // Sin hilo, el servidor acaba de volver.
    escuchar('etapas', (hilo) => {
      if (hilo === undefined) for (const x of copias) if (!x.panel) void acabar(x)
    })
  }
  c.panel = panel
  copias.add(c)
  quitarAviso(c)
  panel(c.v)
  if (!c.v.datos || recordado(A_MEDIAS + c.clave) === null) return
  olvidar(A_MEDIAS + c.clave)
  toast.info(`Puede que falte lo último de «${nombreDe(c)}»`, {
    descripcion: 'Hermit se cerró antes de saber si se había guardado. Revísalo.',
    duracion: 0
  })
}

/** El Editor la deja de enseñar: un gesto a medias acaba donde iba, y lo que falte se guarda ya. */
export function cerrarCopia(c: CopiaLinea) {
  aplicar(c, { type: 'ARRASTRE_FIN' })
  c.panel = undefined
  if (faltaGuardar(c)) void acabar(c)
  else copias.delete(c)
}

/** Antes de leer lo de un hilo: acaba de guardar lo que se cerró en él. Si no puede, da eso, para seguir donde se dejó. */
export async function recuperar(clave: string): Promise<CopiaLinea | undefined> {
  for (const c of copias) {
    if (c.clave !== clave || c.panel) continue
    await acabar(c)
    if (copias.has(c) && !c.panel) return c
  }
}
