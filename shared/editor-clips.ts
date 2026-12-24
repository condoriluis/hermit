/**
 * Estado puro, historial (undo/redo) y snap magnético para el editor de clips (F1).
 * Sin dependencias de React ni DOM: lo comparten la UI y los tests unitarios.
 */
import type { EfectoEncima } from './efectos.ts'
import type {
  AjusteClip,
  EstadoPista,
  EstadoPistaAudio,
  EstiloSubtitulo,
  ExportPreset,
  FormatoVideo,
  ImagenEncima,
  OverlayTexto,
  ClipRecorte,
  PistaAudio,
  SubtituloItem,
  VocesProyecto
} from './recortes.ts'
import { juntarEdiciones } from './recortes-juntar.ts'

export type SnapshotEdicion = {
  ajustes: Record<string, AjusteClip>
  orden: string[]
  audios: PistaAudio[]
  textos?: OverlayTexto[]
  /** Las imágenes encima del video (Spec 15.J1). */
  imagenes?: ImagenEncima[]
  /** Los efectos encima del video (Spec 15.K1). */
  efectos?: EfectoEncima[]
  subtitulos?: SubtituloItem[]
  subEstilo?: EstiloSubtitulo
  formato?: FormatoVideo
  exportar?: ExportPreset
  pistaVideo?: EstadoPista
  pistaAudio?: EstadoPista
  audioPistas?: Record<string, EstadoPistaAudio>
  /** La voz generada (`voces/*.json`, Spec 15.D): fuera de `recortes.json`, pero se deshace con lo demás. */
  voces?: VocesProyecto
}

export type SeleccionEditor =
  | { tipo: 'clip'; id: string; extra?: string[] }
  | { tipo: 'union'; index: number }
  | { tipo: 'audio'; id: string; extra?: string[] }
  | { tipo: 'texto'; id: string }
  | { tipo: 'imagen'; id: string }
  | { tipo: 'efecto'; id: string }
  | { tipo: 'sub'; id: string }
  | { tipo: 'voz'; clip: string; indice: number }
  | null

export type EstadoGuardado = 'guardado' | 'pendiente' | 'guardando' | 'error'

export type EstadoEditorClips = {
  proyecto: string
  present: SnapshotEdicion
  savedKey: string
  /** Lo último guardado: contra eso se junta lo que guardó otro (issue 361). */
  saved: SnapshotEdicion
  undo: SnapshotEdicion[]
  redo: SnapshotEdicion[]
  dragBase: SnapshotEdicion | null
  /** La racha del último paso de `undo`, con lo que estaba elegido: el cambio que llega con la misma entra en él. Sin
   *  ella, ese paso está cerrado. */
  racha?: string
  /** La racha del próximo `MUTAR` (`RACHA`). */
  rachaQueLlega?: string
  seleccion: SeleccionEditor
  marca: number | undefined
  /** Sobre qué pista cayó la marca de corte: el video o el audio (cada una corta lo suyo). */
  marcaPista?: 'video' | 'audio'
  snap: boolean
}

export type HistorialEditor = Pick<EstadoEditorClips, 'undo' | 'redo'>

export type AccionEditorClips =
  /** `historial`: lo que se podía deshacer y rehacer, si se vuelve a un video que ya estaba abierto. */
  | { type: 'INIT'; proyecto: string; snapshot: SnapshotEdicion; snap?: boolean; historial?: HistorialEditor }
  | { type: 'MUTAR'; fn: (prev: SnapshotEdicion) => SnapshotEdicion }
  | { type: 'ARRASTRE_INICIO' }
  | { type: 'ARRASTRE_MOVER'; fn: (prev: SnapshotEdicion) => SnapshotEdicion }
  | { type: 'ARRASTRE_FIN' }
  /**
   * El próximo `MUTAR` es de esta racha: lo que se escribe seguido en un campo es un solo paso de deshacer. No deja nada
   * abierto, así que el guardado automático no espera. Sin `racha`, el próximo no es de ninguna.
   */
  | { type: 'RACHA'; racha?: string }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'SELECCIONAR'; seleccion: SeleccionEditor }
  | { type: 'MARCAR'; t?: number; clipId?: string; pista?: 'video' | 'audio' }
  | { type: 'TOGGLE_SNAP'; valor?: boolean }
  | { type: 'MARCAR_GUARDADO'; snapshot?: SnapshotEdicion }
  /** Lo que guardó otro (el agente, otra ventana) entra en lo que se ve y en el historial: `juntarEdiciones`. */
  | { type: 'JUNTAR'; suya: SnapshotEdicion; clips: ClipRecorte[]; conAnclas: boolean }

const MAX_HISTORIAL = 60

export const VACIO_SNAPSHOT: SnapshotEdicion = { ajustes: {}, orden: [], audios: [] }

export function claveSnapshot(s: SnapshotEdicion): string {
  const keys = Object.keys(s.ajustes).sort()
  const ajustesOrdenados: Record<string, AjusteClip> = {}
  for (const k of keys) ajustesOrdenados[k] = s.ajustes[k]
  return JSON.stringify({
    ajustes: ajustesOrdenados,
    orden: s.orden,
    audios: s.audios,
    ...(s.textos?.length ? { textos: s.textos } : {}),
    ...(s.imagenes?.length ? { imagenes: s.imagenes } : {}),
    ...(s.efectos?.length ? { efectos: s.efectos } : {}),
    ...(s.subtitulos?.length ? { subtitulos: s.subtitulos } : {}),
    ...(s.subEstilo ? { subEstilo: s.subEstilo } : {}),
    ...(s.formato ? { formato: s.formato } : {}),
    ...(s.exportar ? { exportar: s.exportar } : {}),
    ...(s.pistaVideo ? { pistaVideo: s.pistaVideo } : {}),
    ...(s.pistaAudio ? { pistaAudio: s.pistaAudio } : {}),
    ...(s.audioPistas ? { audioPistas: s.audioPistas } : {}),
    ...(s.voces ? { voces: s.voces } : {})
  })
}

export function estadoInicialEditor(snap = true): EstadoEditorClips {
  const savedKey = claveSnapshot(VACIO_SNAPSHOT)
  return {
    proyecto: '',
    present: VACIO_SNAPSHOT,
    savedKey,
    saved: VACIO_SNAPSHOT,
    undo: [],
    redo: [],
    dragBase: null,
    seleccion: null,
    marca: undefined,
    marcaPista: undefined,
    snap
  }
}

function empujarUndo(undo: SnapshotEdicion[], item: SnapshotEdicion): SnapshotEdicion[] {
  const next = [...undo, item]
  return next.length > MAX_HISTORIAL ? next.slice(next.length - MAX_HISTORIAL) : next
}

export function editorClipsReducer(state: EstadoEditorClips, action: AccionEditorClips): EstadoEditorClips {
  switch (action.type) {
    case 'INIT': {
      return {
        proyecto: action.proyecto,
        present: action.snapshot,
        savedKey: claveSnapshot(action.snapshot),
        saved: action.snapshot,
        undo: action.historial?.undo ?? [],
        redo: action.historial?.redo ?? [],
        dragBase: null,
        racha: undefined,
        rachaQueLlega: undefined,
        seleccion: null,
        marca: undefined,
        marcaPista: undefined,
        snap: action.snap ?? state.snap
      }
    }
    case 'MUTAR': {
      const { rachaQueLlega, ...resto } = state
      // Con otra cosa elegida es otra, aunque el campo de la página sea el mismo.
      const racha = rachaQueLlega && `${rachaQueLlega} ${JSON.stringify(state.seleccion)}`
      const next = action.fn(state.present)
      const clave = claveSnapshot(next)
      if (next === state.present || clave === claveSnapshot(state.present)) return racha ? resto : state
      // Con un arrastre abierto, el paso entra al soltar (`ARRASTRE_FIN`).
      if (state.dragBase) return { ...resto, present: next }
      if (racha && racha === state.racha) {
        // Lo escrito volvió a ser lo de antes: ese paso ya no desharía nada.
        const nada = clave === claveSnapshot(state.undo[state.undo.length - 1])
        return { ...resto, present: next, ...(nada ? { undo: state.undo.slice(0, -1), racha: undefined } : {}) }
      }
      return {
        ...resto,
        present: next,
        undo: empujarUndo(state.undo, state.present),
        redo: [],
        racha
      }
    }
    case 'ARRASTRE_INICIO': {
      return state.dragBase ? state : { ...state, dragBase: state.present }
    }
    case 'ARRASTRE_MOVER': {
      const next = action.fn(state.present)
      if (next === state.present) return state
      return { ...state, present: next }
    }
    case 'ARRASTRE_FIN': {
      if (!state.dragBase) return state
      const cambio = claveSnapshot(state.dragBase) !== claveSnapshot(state.present)
      return {
        ...state,
        dragBase: null,
        undo: cambio ? empujarUndo(state.undo, state.dragBase) : state.undo,
        redo: cambio ? [] : state.redo,
        racha: cambio ? undefined : state.racha
      }
    }
    case 'RACHA': {
      return action.racha === state.rachaQueLlega ? state : { ...state, rachaQueLlega: action.racha }
    }
    case 'UNDO': {
      if (!state.undo.length || state.dragBase) return state
      const anterior = state.undo[state.undo.length - 1]
      return {
        ...state,
        present: anterior,
        undo: state.undo.slice(0, -1),
        redo: [...state.redo, state.present],
        racha: undefined
      }
    }
    case 'REDO': {
      if (!state.redo.length || state.dragBase) return state
      const siguiente = state.redo[state.redo.length - 1]
      return {
        ...state,
        present: siguiente,
        undo: empujarUndo(state.undo, state.present),
        redo: state.redo.slice(0, -1),
        racha: undefined
      }
    }
    case 'SELECCIONAR': {
      return { ...state, seleccion: action.seleccion }
    }
    case 'MARCAR': {
      if (action.t === undefined) return { ...state, marca: undefined, marcaPista: undefined }
      return {
        ...state,
        marca: action.t,
        marcaPista: action.pista ?? (action.clipId ? 'video' : state.marcaPista),
        seleccion: action.clipId
          ? { tipo: 'clip', id: action.clipId }
          : state.seleccion?.tipo === 'union'
            ? null
            : state.seleccion
      }
    }
    case 'TOGGLE_SNAP': {
      return { ...state, snap: action.valor ?? !state.snap }
    }
    case 'MARCAR_GUARDADO': {
      const snap = action.snapshot ?? state.present
      return { ...state, savedKey: claveSnapshot(snap), saved: snap }
    }
    case 'JUNTAR': {
      const { suya, clips, conAnclas } = action
      if (claveSnapshot(suya) === state.savedKey) return state
      const { present, undo, redo, dragBase } = state
      const mias = [present, ...undo, ...redo, ...(dragBase ? [dragBase] : [])]
      const { juntas } = juntarEdiciones(state.saved, mias, suya, { clips, conAnclas })
      const pasos = juntas.slice(1)
      // Un paso sobre algo que luego cambió el otro ya no deshace nada: se quita, y Ctrl+Z nunca se queda sin efecto.
      const queCambian = (lista: SnapshotEdicion[]) => {
        const claves = [...lista, juntas[0]].map(claveSnapshot)
        return lista.filter((_, i) => claves[i] !== claves[i + 1])
      }
      return {
        ...state,
        present: juntas[0],
        savedKey: claveSnapshot(suya),
        saved: suya,
        undo: queCambian(pasos.slice(0, undo.length)),
        redo: queCambian(pasos.slice(undo.length, undo.length + redo.length)),
        dragBase: dragBase ? pasos[pasos.length - 1] : null,
        // Su paso pudo quitarse: lo que se siga escribiendo es otro.
        racha: undefined
      }
    }
  }
}

/**
 * El guardado de un proyecto, sin que nada se quede atrás: uno a la vez, y otro más mientras lo que se ve no sea lo
 * último que se guardó. Quien pide guardar con uno ya en camino espera también a lo editado mientras tanto. `guardar`
 * contesta `'juntada'` si otro guardó antes: no escribió nada, juntó las dos ediciones, y se guarda la que se ve ahora.
 */
export function crearGuardado() {
  let enCamino: Promise<boolean | 'juntada'> | null = null
  let ultima = ''
  return {
    ocupado: () => !!enCamino,
    /** `ver`: la edición de ahora, o `null` si ya se ve otro proyecto. Da `false` si no quedó todo guardado. */
    async todo(
      ver: () => SnapshotEdicion | null,
      guardar: (s: SnapshotEdicion) => Promise<boolean | 'juntada'>
    ): Promise<boolean> {
      for (;;) {
        const edicion = ver()
        if (!edicion) return false
        enCamino ??= guardar(edicion)
          .then((bien) => {
            if (bien === true) ultima = claveSnapshot(edicion)
            return bien
          })
          .finally(() => {
            enCamino = null
          })
        const bien = await enCamino
        if (!bien) return false
        if (bien === 'juntada') continue
        const ahora = ver()
        if (!ahora || claveSnapshot(ahora) === ultima) return true
      }
    }
  }
}

export type ResultadoSnap = {
  t: number
  snapped: boolean
  tipo?: 'marca' | 'rejilla'
}

/**
 * Ajusta un tiempo `t` al punto magnético más cercano (playhead, bordes de clips/audios) o a segundos/frames
 * cuando `activo` está encendido. Si el salto excede el umbral visual (~7 px), respeta `t` sin modificarlo.
 */
export function snapTiempo(
  t: number,
  opts: { activo: boolean; puntos: number[]; porSeg: number; fps?: number; max?: number; umbral?: number }
): ResultadoSnap {
  const clamped = opts.max !== undefined ? Math.min(Math.max(0, t), opts.max) : Math.max(0, t)
  if (!opts.activo || opts.porSeg <= 0) return { t: clamped, snapped: false }

  const umbral = opts.umbral ?? Math.min(0.35, Math.max(0.03, 7 / opts.porSeg))
  let mejor = clamped
  let mejorDist = umbral
  let encontroMarca = false

  for (const p of opts.puntos) {
    if (!Number.isFinite(p)) continue
    const d = Math.abs(clamped - p)
    if (d <= mejorDist) {
      mejorDist = d
      mejor = p
      encontroMarca = true
    }
  }
  if (encontroMarca) {
    const final = opts.max !== undefined ? Math.min(Math.max(0, mejor), opts.max) : Math.max(0, mejor)
    return { t: final, snapped: true, tipo: 'marca' }
  }

  // Rejilla adaptativa según el zoom: frames a zoom alto, medios segundos/segundos en vista amplia.
  const fps = opts.fps ?? 30
  const pasoRejilla = opts.porSeg >= 140 ? 1 / fps : opts.porSeg >= 45 ? 0.5 : 1
  const rejilla = Math.round(clamped / pasoRejilla) * pasoRejilla
  const distRejilla = Math.abs(clamped - rejilla)
  if (distRejilla <= Math.min(umbral * 0.75, pasoRejilla * 0.35)) {
    const final = opts.max !== undefined ? Math.min(Math.max(0, rejilla), opts.max) : Math.max(0, rejilla)
    return { t: Math.round(final * 1000) / 1000, snapped: true, tipo: 'rejilla' }
  }

  return { t: clamped, snapped: false }
}
