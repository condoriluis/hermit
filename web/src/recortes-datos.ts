import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { mensaje } from '../../shared/errores.ts'
import type { Clip } from './LineaDeTiempo'
import type { EfectoEncima } from '../../shared/efectos'
import { dos } from '../../shared/formato'
import { api, ErrorApi } from './api'
import { emitir, escuchar } from './senales'
import { ajusteDeClip, nombreDeClip } from './reproduccion-clips'
import { toast } from './Toast'
import {
  claveSnapshot,
  crearGuardado,
  editorClipsReducer,
  estadoInicialEditor,
  type EstadoGuardado,
  type HistorialEditor,
  type SeleccionEditor,
  type SnapshotEdicion
} from '../../shared/editor-clips'
import {
  calcularPosiciones,
  type ImagenEncima,
  normalizarImagenes,
  TRANSICIONES_MENU,
  TRANSICIONES_UI,
  type AjusteClip,
  type ClipRecorte,
  type EstadoPista,
  type EstadoRearme,
  type EstiloSubtitulo,
  type ExportPreset,
  type FormatoVideo,
  type FuenteDeclarada,
  type OverlayTexto,
  type PistaAudio,
  type EstadoPistaAudio,
  type LineaEnMp4,
  type SubtituloItem,
  subtitulosTrasEdicion,
  type VocesProyecto
} from '../../shared/recortes'
import { type Donde, params, urlPieza } from './archivos'
import { videoPedido } from './biblioteca-imagenes'
import { fuentesDelDoc } from '../../shared/recortes-acciones'
import { type EdicionConFuentes, juntarEdiciones } from '../../shared/recortes-juntar'
import { recordar } from './recordado'
import type { Tira } from '../../shared/tiras'

/**
 * Los datos del recorte de los videos de clips: lo que da `/api/recortes`, el estado del Editor con su historial por
 * video, su guardado (`useRecortes`) y los bloques en el tiempo de salida (`posiciones`). Sin nada que dibujar: la vista
 * previa es de `RecortesClip.tsx`, el export de `ExportarClips.tsx` y la píldora de `PildoraGuardado.tsx`.
 */

export type VideoDelProyecto = { nombre: string; ruta: string; t: number }
export type DatosRecortes = {
  proyecto: string
  /** La marca de lo guardado que se leyó: vuelve con el siguiente guardado (issue 361). */
  huella?: string
  modo?: 'clips' | 'post'
  clips: ClipRecorte[]
  copias?: Record<string, AjusteClip>
  estado: EstadoRearme
  orden?: string[]
  audios?: PistaAudio[]
  textos?: OverlayTexto[]
  /** Las imágenes encima del video (Spec 15.J). `falta`: su archivo ya no está. */
  imagenes?: (ImagenEncima & { falta?: boolean })[]
  subtitulos?: SubtituloItem[]
  /** Los efectos encima del video (Spec 15.K). */
  efectos?: EfectoEncima[]
  /** Los subtítulos son la pista automática (Spec 15.E): lo que se dice en cada clip, como lo quema el export, aún sin
   *  guardar. El primer guardado los hace de la persona, aunque los deje vacíos. */
  subtitulosAuto?: boolean
  /** Las escenas del montaje de la skill (`escenas[]` de `src/edicion.json`), en segundos: la línea las marca aunque
   *  el motor en vivo ya no las arme (un video terminado). */
  escenas?: { nombre: string; desde: number; hasta: number }[]
  subEstilo?: EstiloSubtitulo
  /** Los subtítulos los declara la skill con estilo propio (karaoke del explicativo): la previa los pinta fiel y el
   *  estilo genérico del inspector no aplica (el render no los vuelve a quemar). */
  subtitulosPropios?: boolean
  formato?: FormatoVideo
  exportar?: ExportPreset
  pistaVideo?: EstadoPista
  pistaAudio?: EstadoPista
  audioPistas?: Record<string, EstadoPistaAudio>
  /** La voz generada (Spec 15.D): el elenco y las líneas de cada escena con TTS (`voces/*.json`), y lo que suena en
   *  cada `revision/esc-NN-voz.mp4`. Solo en proyectos de clips con voz. */
  voces?: VocesProyecto
  vozEnMp4?: Record<string, LineaEnMp4[]>
  /** Una carpeta con varios MP4 terminados (issue 351): los que hay y cuál es este. Cada uno es su propio proyecto. */
  videos?: VideoDelProyecto[]
  video?: string
  /** Los videos y fotos que el proyecto declara en su pista principal (Spec 15.H), con la ruta relativa al proyecto.
   *  Con la clave (aunque vacía), el proyecto se arma a mano: abre aunque no tenga ningún clip (Spec 15.I). */
  fuentes?: FuenteDeclarada[]
}
export type Ajuste = AjusteClip
/** La foto del deshacer con las fuentes declaradas: añadir un video o una foto, y deshacerlo, las cambia con la línea. */
export type SnapshotConFuentes = EdicionConFuentes

/** Una ruta absoluta (de Linux, de Mac o de Windows). */
const esAbsoluta = (r: string) => /^([a-zA-Z]:)?[\\/]/.test(r)

/** Las transiciones que el Inspector ofrece: el corte y las del menú. Las que salieron de él conservan su nombre. */
export const TRANSICIONES: [string, string][] = [['', 'Corte'], ...TRANSICIONES_MENU]
const NOMBRE = new Map(TRANSICIONES_UI)

const fmt = (n: number) => `${n.toFixed(1)} s`

/** El video que se veía la última vez en cada proyecto con varios, mientras la app está abierta. */
const ultimoVideo = new Map<string, string>()
type HistorialDeVideo = HistorialEditor & { present: SnapshotEdicion }

const SIN_IMAGENES: ImagenEncima[] = []
const SIN_EFECTOS: EfectoEncima[] = []

/** Lo que se guarda de la edición. Las listas van siempre, aunque vacías: sin la clave, el servidor deja las de antes. */
export const recortesDe = (s: SnapshotConFuentes, subtitulosAuto?: boolean) => ({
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

const leerSnapInicial = () => {
  try {
    return localStorage.getItem('linea-snap') !== '0'
  } catch {
    return true
  }
}

/**
 * Los datos de recorte y el estado completo del editor de clips (`useReducer` unificado con historial undo/redo,
 * selección clara, snap y autoguardado con respaldo inmediato para Rearmar). En un proyecto con varios videos abre
 * `preferido` (o el último que se vio) y `elegirVideo` cambia a otro: cada uno con lo suyo, sin perder nada.
 */
export function useRecortes(base: Donde, recargarClave = 0, preferido?: string) {
  const [datos, setDatos] = useState<DatosRecortes | null>(null)
  const [listo, setListo] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [state, dispatch] = useReducer(editorClipsReducer, undefined, () => estadoInicialEditor(leerSnapInicial()))
  const presentRef = useRef(state.present)
  presentRef.current = state.present
  const stateRef = useRef(state)
  stateRef.current = state
  const dragBaseRef = useRef(state.dragBase)
  dragBaseRef.current = state.dragBase
  const guardadoRef = useRef(crearGuardado())
  const clave = params(base)
  /** Las voces como están en `voces/`: guardar las escribe solo si cambiaron (fuera de `recortes.json`). */
  const vocesGuardadasRef = useRef('null')
  const dirtyRef = useRef(false)
  const yaDistinta = useRef<string>(undefined)
  /** La marca de lo último que se leyó o se guardó de este video: si el archivo ya no es ese, el guardado contesta 409. */
  const huellaRef = useRef<string | undefined>(undefined)
  /** Otro cambió este video (con su `huella`, si fue la edición) y falta leerlo: entra cuando no haya nada a medias. */
  const [aviso, setAviso] = useState<{ huella?: string } | null>(null)
  /** Lo que se podía deshacer en cada video del proyecto que ya se dejó de ver (por su `proyecto`). */
  const historiales = useRef(new Map<string, HistorialDeVideo>())
  /** Lo que dura cada video importado en esta sesión (su ruta en el proyecto): la línea lo mide antes de releer. */
  const [largos, setLargos] = useState<Record<string, number>>({})
  const fuentes = (state.present as SnapshotConFuentes).fuentes
  /**
   * Los datos con las fuentes de la línea de ahora: las que dio el servidor que siguen declaradas y las declaradas
   * después (`fuentesDelDoc`, como las mide una acción del agente), con su ruta absoluta para la vista previa.
   */
  const vista = useMemo(() => {
    if (!datos || !fuentes) return datos
    const clips = fuentesDelDoc(datos.clips, { version: 2, clips: state.present.ajustes, fuentes }, largos).map((c) =>
      c.tipo && !esAbsoluta(c.ruta) ? { ...c, ruta: `${datos.proyecto}/${c.ruta}` } : c
    )
    return { ...datos, clips, fuentes }
  }, [datos, fuentes, state.present.ajustes, largos])
  const datosRef = useRef(vista)
  datosRef.current = vista
  const video = datos?.video
  // Todo lo que se pide va al video de los datos que se ven, no a otro que se haya elegido después.
  const donde = useMemo<Donde>(() => ({ ...base, video }), [clave, video]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Tras una edición, los subtítulos van con sus clips (Spec 15.E): recortar, quitar, mover o acelerar un clip mueve
   *  sus líneas, y la línea que la persona cambia se ancla donde quedó (`subtitulosTrasEdicion`). */
  const conPista = useCallback(
    (fn: (prev: SnapshotEdicion) => SnapshotEdicion) =>
      (prev: SnapshotEdicion): SnapshotEdicion => {
        const next = fn(prev)
        const clips = datosRef.current?.clips
        if (next === prev || !clips || datosRef.current?.modo === 'post') return next
        // En un arrastre, desde donde empezó: una línea que se queda sin palabras a medio arrastre vuelve si el clip
        // vuelve a crecer.
        const base = dragBaseRef.current
        const desde = base && next.subtitulos === prev.subtitulos ? base : prev
        const subtitulos = subtitulosTrasEdicion(
          desde,
          desde === prev ? next : { ...next, subtitulos: base?.subtitulos },
          clips
        )
        return subtitulos === next.subtitulos ? next : { ...next, subtitulos }
      },
    []
  )

  const aplicarDatos = useCallback((d: DatosRecortes, esRefresco = false, historial?: HistorialDeVideo) => {
    const ajustes: Record<string, Ajuste> = Object.fromEntries(d.clips.map((c) => [c.nombre, ajusteDeClip(c)]))
    if (d.copias) {
      for (const [k, v] of Object.entries(d.copias)) ajustes[k] = v
    }
    const snapshot: SnapshotEdicion = {
      ajustes,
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
    } as SnapshotConFuentes
    huellaRef.current = d.huella
    vocesGuardadasRef.current = JSON.stringify(d.voces ?? null)
    // Lo que guardó otro se junta con lo que se ve, sin quitar lo que la persona aún no ha guardado ni lo que puede
    // deshacer. Lo que cambiaron los dos se queda como lo tiene ella, y se le dice.
    if (esRefresco) {
      setAviso(null)
      const { saved, present, undo, redo } = stateRef.current
      const opciones = { clips: d.clips, conAnclas: d.modo === 'clips' }
      const { clips, choques } = juntarEdiciones(saved, [present, ...undo, ...redo], snapshot, opciones)
      setDatos({ ...d, clips })
      dispatch({ type: 'JUNTAR', suya: snapshot, ...opciones })
      if (choques.length)
        toast.info('Esto también cambió mientras editabas', {
          descripcion: `Se queda lo tuyo: ${choques.slice(0, 3).join(', ')}${choques.length > 3 ? ` y ${choques.length - 3} más` : ''}.`,
          duracion: 8000
        })
      return
    }
    setDatos(d)
    // Lo que se podía deshacer vale si el video sigue como se dejó (el agente pudo editarlo mientras).
    const vale = historial && claveSnapshot(historial.present) === claveSnapshot(snapshot)
    dispatch({ type: 'INIT', proyecto: d.proyecto, snapshot, ...(vale ? { historial } : {}) })
  }, [])

  useEffect(() => {
    let vivo = true
    setListo(false)
    setDatos(null)
    setSaveError('')
    setAviso(null)
    guardadoRef.current = crearGuardado()
    historiales.current.clear()
    dispatch({ type: 'INIT', proyecto: '', snapshot: { ajustes: {}, orden: [], audios: [] } })
    // La primera lectura del proyecto lleva `abrir`: el servidor borra entonces las copias del panel Medios que ya no
    // usa nadie (aún no hay historial de deshacer que pueda volver a pedirlas). `videoPedido`: el de «Usar en video».
    const elegido = videoPedido() ?? ultimoVideo.get(clave) ?? preferido
    const leer = (video?: string) => api<DatosRecortes>(`/api/recortes?${params({ ...base, video, abrir: '1' })}`)
    leer(elegido)
      // El que se veía la última vez ya no está: se abre el primero.
      .catch((e) => {
        if (!elegido) throw e
        ultimoVideo.delete(clave)
        return leer()
      })
      .then((d) => {
        if (!vivo) return
        aplicarDatos(d)
        setListo(true)
      })
      .catch(() => vivo && setListo(true))
    return () => {
      vivo = false
    }
  }, [clave, aplicarDatos]) // eslint-disable-line react-hooks/exhaustive-deps

  // Un render nuevo del mismo proyecto: se lee otra vez, como lo que cambia otro.
  const renderVisto = useRef({ clave, recargarClave })
  useEffect(() => {
    const visto = renderVisto.current
    renderVisto.current = { clave, recargarClave }
    if (visto.clave === clave && visto.recargarClave !== recargarClave) setAviso({})
  }, [clave, recargarClave])

  // Comparar escribe la edición entera. En un arrastre abierto basta con el primer cambio: al soltar se compara otra vez,
  // y también si entre tanto acaba un guardado (`yaDistinta`: lo guardado contra lo que ya se vio distinta).
  const dirty =
    !!datos &&
    ((!!state.dragBase && yaDistinta.current === state.savedKey) || claveSnapshot(state.present) !== state.savedKey)
  dirtyRef.current = dirty
  yaDistinta.current = dirty ? state.savedKey : undefined

  useEffect(() => {
    if (!datos?.proyecto) return
    const proy = datos.proyecto
    return escuchar('recortes', (d) => {
      if (d.proyecto !== proy || d.evento !== 'timeline') return
      // Uno sin huella (cambió otra cosa: un render, una voz) no lo tapa el del propio guardado.
      setAviso((antes) => ({ huella: antes && !antes.huella ? undefined : d.huella }))
    })
  }, [datos?.proyecto])

  // Lo que cambió otro se lee con todo guardado y nada a medias. Si la persona edita antes de que llegue, esa lectura no
  // vale: su guardado lo encontrará (409), o se lee después.
  const arrastrando = !!state.dragBase
  const proyectoVisto = datos?.proyecto
  useEffect(() => {
    if (!aviso || !proyectoVisto || dirty || saving || arrastrando) return
    // Es lo que guardó este mismo Editor.
    if (aviso.huella && aviso.huella === huellaRef.current) return setAviso(null)
    let vivo = true
    api<DatosRecortes>(`/api/recortes?${params(donde)}`)
      .then((d) => vivo && d.proyecto === proyectoVisto && aplicarDatos(d, true))
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [aviso, proyectoVisto, donde, dirty, saving, arrastrando, aplicarDatos])

  /** Guarda lo que se ve. Si otro guardó antes, lee lo suyo, lo junta con lo de aquí y guarda las dos cosas. */
  const guardarAhora = useCallback(async (): Promise<boolean> => {
    if (!datos) return false
    const esEste = () => datosRef.current?.proyecto === datos.proyecto
    /** La marca de cada guardado, para el siguiente. */
    const apuntar = (huella: string | undefined, saved: SnapshotEdicion) => {
      if (!esEste()) return
      huellaRef.current = huella
      dispatch({ type: 'MARCAR_GUARDADO', snapshot: saved })
    }
    const guardar = async (snapshot: SnapshotConFuentes): Promise<boolean | 'juntada'> => {
      setSaving(true)
      setSaveError('')
      try {
        const r = await api<{ edicion?: boolean; huella?: string }>('/api/recortes', {
          ...donde,
          huella: huellaRef.current,
          recortes: recortesDe(snapshot, datosRef.current?.subtitulosAuto)
        })
        // Lo cambiado en las capas del estilo fue a `public/edicion.json` (`capas`): los paneles que guardan su copia de
        // la edición (la entrada de escena, el estilo de los subtítulos) la releen, y no la pisan con una vieja.
        const { sesion } = donde
        if (r?.edicion && sesion) emitir('edicion', sesion)
        // La voz va a `voces/*.json`, aparte: solo si cambió (una edición, o deshacerla).
        const voces = JSON.stringify(snapshot.voces ?? null)
        const conVoz = !!snapshot.voces && voces !== vocesGuardadasRef.current
        apuntar(r.huella, conVoz ? { ...snapshot, voces: stateRef.current.saved.voces } : snapshot)
        if (conVoz) {
          const v = await api<{ huella?: string }>('/api/recortes/voz', {
            ...donde,
            huella: r.huella,
            voces: snapshot.voces
          })
          vocesGuardadasRef.current = voces
          apuntar(v.huella, snapshot)
        }
        return true
      } catch (e) {
        try {
          if (!(e instanceof ErrorApi) || e.status !== 409 || !e.datos?.huella) throw e
          const d = await api<DatosRecortes>(`/api/recortes?${params(donde)}`)
          if (!esEste()) return false
          // Al momento: lo que se guarda ahora es lo que se ve ya juntado.
          flushSync(() => aplicarDatos(d, true))
          return 'juntada'
        } catch (otro) {
          setSaveError(mensaje(otro))
          return false
        }
      } finally {
        setSaving(false)
      }
    }
    return guardadoRef.current.todo(() => (esEste() ? presentRef.current : null), guardar)
  }, [datos, clave]) // eslint-disable-line react-hooks/exhaustive-deps

  const guardarRef = useRef(guardarAhora)
  guardarRef.current = guardarAhora

  useEffect(() => {
    if (!datos || !dirty || state.dragBase || saving) return
    const id = setTimeout(() => {
      void guardarAhora()
    }, 750)
    return () => clearTimeout(id)
  }, [datos, dirty, state.dragBase, saving, state.present, guardarAhora])

  const estadoGuardado: EstadoGuardado = saving ? 'guardando' : saveError ? 'error' : dirty ? 'pendiente' : 'guardado'

  /**
   * Cambia a otro video del proyecto. Lee el suyo, guarda lo pendiente del que se ve y solo entonces pasa: si no se pudo
   * guardar, se queda donde estaba, con su aviso. Al volver a uno, se puede seguir deshaciendo lo que se hizo en él.
   */
  const elegirVideo = useCallback(
    async (nombre: string): Promise<boolean> => {
      const antes = datosRef.current
      if (!antes?.videos || nombre === antes.video) return !!antes?.videos
      const suyo = `${antes.proyecto.slice(0, -(antes.video ?? '').length)}${nombre}`
      // Con historial, sus medios se quedan aunque ahora no se usen: deshacer puede volver a pedirlos.
      const abrir = historiales.current.has(suyo) ? undefined : '1'
      const d = await api<DatosRecortes>(`/api/recortes?${params({ ...base, video: nombre, abrir })}`)
      if ((dirtyRef.current || guardadoRef.current.ocupado()) && !(await guardarRef.current())) return false
      if (datosRef.current?.proyecto !== antes.proyecto) return false
      const { present, undo, redo } = stateRef.current
      historiales.current.set(antes.proyecto, { present, undo, redo })
      ultimoVideo.set(clave, nombre)
      setAviso(null)
      aplicarDatos(d, false, historiales.current.get(d.proyecto))
      return true
    },
    [clave, aplicarDatos] // eslint-disable-line react-hooks/exhaustive-deps
  )

  // Lo que llega tarde (unos subtítulos, un archivo que se importaba) es del video que lo pidió: si ya se ve otro, no
  // entra en él.
  const proyecto = datos?.proyecto
  const mutar = useCallback(
    (fn: (prev: SnapshotEdicion) => SnapshotEdicion) => {
      if (datosRef.current?.proyecto === proyecto) dispatch({ type: 'MUTAR', fn: conPista(fn) })
    },
    [conPista, proyecto]
  )
  const setAjustes = useCallback(
    (fnOrVal: Record<string, Ajuste> | ((m: Record<string, Ajuste>) => Record<string, Ajuste>)) =>
      mutar((p) => ({ ...p, ajustes: typeof fnOrVal === 'function' ? fnOrVal(p.ajustes) : fnOrVal })),
    [mutar]
  )
  const setAudios = useCallback(
    (next: PistaAudio[] | ((a: PistaAudio[]) => PistaAudio[])) =>
      mutar((p) => ({ ...p, audios: typeof next === 'function' ? next(p.audios) : next })),
    [mutar]
  )
  const arrastreInicio = useCallback(() => dispatch({ type: 'ARRASTRE_INICIO' }), [])
  const arrastreMover = useCallback(
    (fn: (prev: SnapshotEdicion) => SnapshotEdicion) => dispatch({ type: 'ARRASTRE_MOVER', fn: conPista(fn) }),
    [conPista]
  )
  const arrastreFin = useCallback(() => dispatch({ type: 'ARRASTRE_FIN' }), [])
  /** Los cambios que llegan con la misma `racha` (lo que se escribe seguido en un campo) son un paso de deshacer. */
  const seguirRacha = useCallback((racha?: string) => dispatch({ type: 'RACHA', racha }), [])
  const undo = useCallback(() => dispatch({ type: 'UNDO' }), [])
  const redo = useCallback(() => dispatch({ type: 'REDO' }), [])
  const seleccionar = useCallback((seleccion: SeleccionEditor) => dispatch({ type: 'SELECCIONAR', seleccion }), [])
  const marcar = useCallback(
    (t?: number, clipId?: string, pista?: 'video' | 'audio') => dispatch({ type: 'MARCAR', t, clipId, pista }),
    []
  )
  const toggleSnap = useCallback(() => {
    dispatch({ type: 'TOGGLE_SNAP' })
  }, [])

  useEffect(() => {
    recordar('linea-snap', state.snap ? '1' : '0')
  }, [state.snap])

  /** Apunta lo que dura un video recién importado, para medir la línea antes de que el servidor lo relea. */
  const apuntarLargo = useCallback(
    (ruta: string, segundos: number) => setLargos((l) => (l[ruta] === segundos ? l : { ...l, [ruta]: segundos })),
    []
  )

  return {
    datos: vista,
    donde,
    elegirVideo,
    fuentes,
    apuntarLargo,
    // Las escenas del montaje (de la declaración): la línea las marca aunque el motor en vivo ya no corra.
    escenas: datos?.escenas,
    listo,
    ajustes: state.present.ajustes,
    orden: state.present.orden,
    audios: state.present.audios,
    textos: state.present.textos ?? [],
    subtitulos: state.present.subtitulos ?? [],
    imagenes: state.present.imagenes ?? SIN_IMAGENES,
    efectos: state.present.efectos ?? SIN_EFECTOS,
    subEstilo: state.present.subEstilo,
    formato: state.present.formato,
    exportar: state.present.exportar,
    pistaVideo: state.present.pistaVideo,
    pistaAudio: state.present.pistaAudio,
    audioPistas: state.present.audioPistas,
    voces: state.present.voces,
    seleccion: state.seleccion,
    marca: state.marca,
    marcaPista: state.marcaPista,
    snap: state.snap,
    canUndo: state.undo.length > 0 && !state.dragBase,
    canRedo: state.redo.length > 0 && !state.dragBase,
    arrastrando,
    dirty,
    estadoGuardado,
    errorGuardado: saveError,
    guardarAhora,
    mutar,
    setAjustes,
    setAudios,
    arrastreInicio,
    arrastreMover,
    arrastreFin,
    seguirRacha,
    undo,
    redo,
    seleccionar,
    marcar,
    toggleSnap
  }
}

/**
 * Los bloques en el tiempo de salida, como los pone `unir.py`: delega la matemática pura a `calcularPosiciones`
 * en `shared/recortes.ts` y arma las etiquetas/miniaturas de UI para `LineaDeTiempo`.
 */
export function posiciones(
  clips: ClipRecorte[],
  ajustes: Record<string, Ajuste>,
  tira?: (fuente: string) => Pick<Tira, 'indice' | 'url'> | undefined,
  orden?: string[]
) {
  const { eff, trans, S, total } = calcularPosiciones(clips, ajustes, orden)
  const escenas: Clip[] = eff.map((e, i) => {
    const a = ajustes[e.c.nombre]
    // Una copia de un clip usa las miniaturas de su fuente.
    const fuente = tira?.(e.c.fuente ?? e.c.nombre)
    const badges = [
      e.vel !== 1 ? `${e.vel}×` : '',
      e.reversa ? '⇄' : '',
      e.congelarEn !== undefined ? '▣' : '',
      a?.keyframes?.length ? '◆' : ''
    ]
      .filter(Boolean)
      .join(' ')
    return {
      id: e.id,
      marca: dos(i + 1),
      nombre: nombreDeClip(e.c.nombre, ajustes),
      desde: S[i],
      hasta: S[i] + e.d,
      title: `${e.c.nombre} · ${e.c.tipo === 'imagen' ? '' : `${fmt(e.c.duracion)} de clip, `}${fmt(e.d)} en el video\n${e.segs.length > 1 ? `${e.segs.length} tramos\n` : ''}\nClic: marca de corte · Supr: quitar el bloque · ⋮ de la unión: su transición`,
      ...(fuente ? { tira: { ...fuente, segs: e.segs, reversa: e.reversa, congelarEn: e.congelarEn } } : {}),
      ...(badges ? { badge: badges } : {}),
      // Una foto se ve en su bloque, repetida a lo largo, como la tira de un video (Spec 15.I).
      ...(e.c.tipo === 'imagen' ? { foto: urlPieza(e.c.ruta, { t: e.c.mtime ?? 0 }) } : {}),
      // Su audio: enlazado (va con él) o separado (sus pistas se editan solas). Congelado no suena, ni una foto.
      ...(e.congelarEn === undefined && e.c.tipo !== 'imagen'
        ? { audio: { clip: e.c.nombre, estado: a?.audioSeparado ? ('separado' as const) : ('enlazado' as const) } }
        : {})
    }
  })
  return { escenas, eff, trans, S, total }
}

/** El nombre de la transición de la unión tras el clip `i` (su bloque es el i-ésimo de `escenas`). */
export const nombreUnion = (transicion: string | undefined) =>
  transicion ? (NOMBRE.get(transicion) ?? transicion) : 'Corte'
