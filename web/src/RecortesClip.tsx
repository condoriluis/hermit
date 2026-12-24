import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { Clip } from './LineaDeTiempo'
import { Icono } from './Iconos'
import { clamp, dos, mmss } from '../../shared/formato'
import type { MonitorDeVideo } from './Monitor'
import { api } from './api'
import {
  type EstadoMotor,
  estadoInicial,
  type Entorno,
  type Lienzo,
  localOutDe,
  MascaraDisolver,
  lineaVacia,
  paso,
  ponerFuente,
  audiosDeVoz,
  audiosSinLineasMudas,
  nombreDeClip,
  programaDe,
  reponer,
  type SegProg,
  solo,
  sonidoExtra,
  suenaSuVideo,
  verEnPausa,
  vozAlRecorrer
} from './reproduccion-clips'
import { toast } from './Toast'
import './Recortes.css'
import {
  claveSnapshot,
  editorClipsReducer,
  estadoInicialEditor,
  type EstadoGuardado,
  type SeleccionEditor,
  type SnapshotEdicion
} from '../../shared/editor-clips'
import {
  avisoDeEscenas,
  calcularPosiciones,
  COLOR_CAJA_DEFECTO,
  COLOR_FONDO_PILL_DEFECTO,
  COLOR_TEXTO_DEFECTO,
  exportSrt,
  FILTROS_VISUALES,
  gananciaAlFinal,
  fuenteEn,
  interpolarTransform,
  lineasDeVoz,
  numeroDeEscena,
  parseSrt,
  PLANTILLAS_SUB,
  rangosDeVoz,
  repartirPalabras,
  segmentarSubtitulos,
  sumaQuita,
  TRANSICIONES_UI,
  trocearSubtitulos,
  velocidadDe,
  vozEn,
  type AjusteClip,
  type AjusteColor,
  type ClipRecorte,
  type CorteClip,
  type CropClip,
  type EscenaDistinta,
  type EstadoPista,
  type EstadoRearme,
  type EstiloSubtitulo,
  type ExportPreset,
  type FiltroVisual,
  type FormatoAudio,
  type FormatoVideo,
  type FuenteDeclarada,
  type KeyframeTransform,
  type OverlayTexto,
  type PistaAudio,
  type EstadoPistaAudio,
  type LineaEnMp4,
  type SubtituloItem,
  subtitulosTrasEdicion,
  type VocesProyecto
} from '../../shared/recortes'
import { urlPieza } from './archivos'
import { fuentesDelDoc } from '../../shared/recortes-acciones'
import {
  activasDe,
  animSubDe,
  capaPrevia,
  capaAnimada,
  cssSubPrevia,
  cssTextoPrevia,
  ESTILO_CURSOR,
  ESTILO_OCULTO,
  estadoSubAnim,
  estiloPiezaTexto,
  estadoTexto,
  partesPieza,
  piezasSub,
  piezasTexto
} from './overlay-previa'
import {
  cuadroVideo,
  estiloSub,
  letraPedida,
  letraTexto,
  MEDIDAS_SUB,
  paginarSubtitulos
} from '../../shared/subtitulos'
import type { Tira } from '../../shared/tiras'

/**
 * El recorte manual de los videos de clips (frutinovela y los estilos con `clips`), en la pestaña Video del hilo:
 * la `LineaDeTiempo` de siempre muestra cada `esc-NN.mp4` como bloque en el tiempo de salida —arrastrando sus bordes
 * se quita el ruido del inicio (`desde`) o del final (`hasta`)— y cada unión lleva su transición. La vista previa
 * reproduce la unión en vivo (dos videos y un fundido, en el navegador); «Rearmar» corre `unir.py`, que lo deja en
 * `out/` con subtítulos, TTS y portada rehechos. Los ajustes viven en `recortes.json` del proyecto.
 */

export type {
  AjusteColor,
  CorteClip,
  ClipRecorte,
  CropClip,
  EstadoGuardado,
  EstiloSubtitulo,
  ExportPreset,
  FiltroVisual,
  FormatoVideo,
  KeyframeTransform,
  OverlayTexto,
  SeleccionEditor,
  SnapshotEdicion,
  SubtituloItem
}
export {
  COLOR_CAJA_DEFECTO,
  COLOR_FONDO_PILL_DEFECTO,
  COLOR_TEXTO_DEFECTO,
  exportSrt,
  FILTROS_VISUALES,
  fuenteEn,
  interpolarTransform,
  parseSrt,
  PLANTILLAS_SUB,
  repartirPalabras,
  segmentarSubtitulos,
  sumaQuita,
  trocearSubtitulos
}
type Estado = EstadoRearme

/** El estado que llega, sin que el avance del mismo export vuelva atrás (un sondeo viejo que llega tarde, por ejemplo). */
function siguienteEstado(antes: Estado, ahora: Estado): Estado {
  if (antes.estado !== 'corriendo' || ahora.estado !== 'corriendo' || antes.inicio !== ahora.inicio) return ahora
  return { ...ahora, progreso: Math.max(antes.progreso ?? 0, ahora.progreso ?? 0) }
}

/**
 * Las escenas del video exportado que no dicen lo de su guion (Spec 15.F): una línea que las nombra, entre el monitor y
 * el transporte. Abierta, lo que pide el guion y lo que se oye van encima del monitor, sin quitarle sitio y sin pasar de
 * su alto (`altoMonitor`), para comparar con lo que se ve y poder reproducir. Un botón y no `<details>`: con el foco en
 * él, Espacio lo abre en vez de reproducir.
 */
function AvisoGuion({ escenas, altoMonitor }: { escenas: EscenaDistinta[]; altoMonitor: number }) {
  const [abierto, setAbierto] = useState(false)
  const linea = useRef<HTMLButtonElement>(null)
  // En la ventana y no en la línea: al hacer clic en el texto de la lista, el foco se va de aquí.
  useEffect(() => {
    if (!abierto) return
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setAbierto(false)
      linea.current?.focus()
    }
    window.addEventListener('keydown', alTeclear, true)
    return () => window.removeEventListener('keydown', alTeclear, true)
  }, [abierto])
  return (
    <div className="rec-guion small">
      <button
        ref={linea}
        type="button"
        className="rec-guion-linea"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        <Icono de="alerta" />
        <span>{avisoDeEscenas(escenas)}</span>
        <span className="muted">{abierto ? 'Ocultar' : 'Ver'}</span>
      </button>
      {abierto && (
        <section
          className="rec-guion-lista"
          aria-label="Lo que pide el guion y lo que se oye"
          style={{ maxHeight: Math.min(altoMonitor, Math.max(altoMonitor * 0.6, 160)) }}
        >
          <p className="muted">
            El video se exportó igual. Míralo: si te gusta como quedó, no tienes que hacer nada; si no, pide que repitan
            esas escenas.
          </p>
          <ul>
            {escenas.map((e) => (
              <li key={e.clip}>
                <b>Escena {numeroDeEscena(e.clip)}</b>
                <span>El guion pide: «{e.guion}»</span>
                <span>{e.oido ? `Se oye: «${e.oido}»` : 'No se oye a nadie hablar'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

export type DatosRecortes = {
  proyecto: string
  modo?: 'clips' | 'post'
  clips: ClipRecorte[]
  copias?: Record<string, AjusteClip>
  estado: Estado
  orden?: string[]
  audios?: PistaAudio[]
  textos?: OverlayTexto[]
  subtitulos?: SubtituloItem[]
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
  /** Por qué este proyecto no se exporta (`exportNegado` de `shared/recortes-acciones.ts`, issue 165): una carpeta con
   *  varios MP4 terminados. Se abre y se edita, pero «Exportar MP4» queda apagado con este mensaje. */
  exportNegado?: string
  /** Los videos y fotos que el proyecto declara en su pista principal (Spec 15.H), con la ruta relativa al proyecto.
   *  Con la clave (aunque vacía), el proyecto se arma a mano: abre aunque no tenga ningún clip (Spec 15.I). */
  fuentes?: FuenteDeclarada[]
}
export type Ajuste = AjusteClip
/** La foto del deshacer con las fuentes declaradas: añadir un video o una foto, y deshacerlo, las cambia con la línea. */
export type SnapshotConFuentes = SnapshotEdicion & { fuentes?: FuenteDeclarada[] }

/** Una ruta absoluta (de Linux, de Mac o de Windows). */
const esAbsoluta = (r: string) => /^([a-zA-Z]:)?[\\/]/.test(r)

/** Las transiciones que el editor ofrece (las más usadas de xfade de ffmpeg); `unir.py` acepta más si se escriben a mano. */
export const TRANSICIONES = TRANSICIONES_UI
const NOMBRE = new Map(TRANSICIONES)

const fmt = (n: number) => `${n.toFixed(1)} s`

/** Cómo se nombra el proyecto en la API: por el hilo (`sesion`) o por el video terminado (`ruta`, desde «Mis videos»). */
export type Donde = { sesion?: string; ruta?: string }
const params = (d: Donde) =>
  new URLSearchParams(Object.entries(d).filter((e): e is [string, string] => !!e[1])).toString()

const leerSnapInicial = () => {
  try {
    return localStorage.getItem('linea-snap') !== '0'
  } catch {
    return true
  }
}

/**
 * Los datos de recorte y el estado completo del editor de clips (`useReducer` unificado con historial undo/redo,
 * selección clara, snap y autoguardado con respaldo inmediato para Rearmar).
 */
export function useRecortes(donde: Donde, recargarClave = 0) {
  const [datos, setDatos] = useState<DatosRecortes | null>(null)
  const [listo, setListo] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [state, dispatch] = useReducer(editorClipsReducer, undefined, () => estadoInicialEditor(leerSnapInicial()))
  const presentRef = useRef(state.present)
  presentRef.current = state.present
  const dragBaseRef = useRef(state.dragBase)
  dragBaseRef.current = state.dragBase
  const savingRef = useRef(saving)
  savingRef.current = saving
  const inFlightRef = useRef<Promise<boolean> | null>(null)
  const clave = params(donde)
  const ultimaClaveRef = useRef('')
  /** Las voces como están en `voces/`: guardar las escribe solo si cambiaron (fuera de `recortes.json`). */
  const vocesGuardadasRef = useRef('null')
  const dirtyRef = useRef(false)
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

  const aplicarDatos = useCallback((d: DatosRecortes, esRefresco = false) => {
    const ajustes: Record<string, Ajuste> = Object.fromEntries(
      d.clips.map((c) => [
        c.nombre,
        {
          desde: c.desde,
          hasta: c.hasta,
          transicion: c.transicion,
          ...(c.transicionDur ? { transicionDur: c.transicionDur } : {}),
          quita: c.quita ?? [],
          cortes: c.cortes ?? [],
          ...(c.velocidad ? { velocidad: c.velocidad } : {}),
          ...(c.reversa ? { reversa: true } : {}),
          ...(c.congelarEn !== undefined ? { congelarEn: c.congelarEn } : {}),
          ...(c.crop ? { crop: c.crop } : {}),
          ...(c.color ? { color: c.color } : {}),
          ...(c.keyframes?.length ? { keyframes: c.keyframes } : {}),
          volumen: c.volumen ?? 1,
          silencio: !!c.silencio,
          audioSeparado: !!c.audioSeparado,
          ...(c.audioOffset ? { audioOffset: c.audioOffset } : {}),
          fadeIn: c.fadeIn ?? 0,
          fadeOut: c.fadeOut ?? 0
        }
      ])
    )
    if (d.copias) {
      for (const [k, v] of Object.entries(d.copias)) ajustes[k] = v
    }
    const snapshot: SnapshotEdicion = {
      ajustes,
      orden: d.orden ?? [],
      audios: d.audios ?? [],
      textos: d.textos ?? [],
      subtitulos: d.subtitulos ?? [],
      ...(d.subEstilo ? { subEstilo: d.subEstilo } : {}),
      ...(d.formato ? { formato: d.formato } : {}),
      ...(d.exportar ? { exportar: d.exportar } : {}),
      ...(d.pistaVideo ? { pistaVideo: d.pistaVideo } : {}),
      ...(d.pistaAudio ? { pistaAudio: d.pistaAudio } : {}),
      ...(d.audioPistas ? { audioPistas: d.audioPistas } : {}),
      ...(d.voces ? { voces: d.voces } : {}),
      ...(d.fuentes ? { fuentes: d.fuentes } : {})
    } as SnapshotConFuentes
    setDatos(d)
    if (!esRefresco || !dirtyRef.current) vocesGuardadasRef.current = JSON.stringify(d.voces ?? null)
    if (esRefresco && claveSnapshot(snapshot) === claveSnapshot(presentRef.current)) return
    dispatch({ type: 'INIT', proyecto: d.proyecto, snapshot })
  }, [])

  useEffect(() => {
    let vivo = true
    const cambioSesion = ultimaClaveRef.current !== clave
    ultimaClaveRef.current = clave
    if (cambioSesion) {
      setListo(false)
      setDatos(null)
      setSaveError('')
      inFlightRef.current = null
      dispatch({ type: 'INIT', proyecto: '', snapshot: { ajustes: {}, orden: [], audios: [] } })
    }
    // La primera lectura del proyecto lleva `abrir`: el servidor borra entonces las copias del panel Medios que ya no
    // usa nadie (aún no hay historial de deshacer que pueda volver a pedirlas).
    api<DatosRecortes>(`/api/recortes?${clave}${cambioSesion ? '&abrir=1' : ''}`)
      .then((d) => {
        if (!vivo) return
        aplicarDatos(d, !cambioSesion)
        setListo(true)
      })
      .catch(() => vivo && setListo(true))
    return () => {
      vivo = false
    }
  }, [clave, recargarClave, aplicarDatos])

  const dirty = !!datos && claveSnapshot(state.present) !== state.savedKey
  dirtyRef.current = dirty

  useEffect(() => {
    if (!datos?.proyecto) return
    const proy = datos.proyecto
    const onPush = (ev: Event) => {
      const d = (ev as CustomEvent<{ proyecto?: string; evento?: string }>).detail
      if (!d || d.proyecto !== proy || d.evento !== 'timeline') return
      if (dragBaseRef.current || savingRef.current || inFlightRef.current || dirtyRef.current) return
      void api<DatosRecortes>(`/api/recortes?${clave}`)
        .then((remoto) => {
          if (!dragBaseRef.current && !savingRef.current && !dirtyRef.current) aplicarDatos(remoto, true)
        })
        .catch(() => {})
    }
    addEventListener('hermit-recortes', onPush)
    return () => removeEventListener('hermit-recortes', onPush)
  }, [datos?.proyecto, clave, aplicarDatos])

  const guardarAhora = useCallback(async (): Promise<boolean> => {
    if (!datos) return false
    if (inFlightRef.current) return inFlightRef.current
    const snapshot: SnapshotConFuentes = presentRef.current
    const p = (async () => {
      setSaving(true)
      setSaveError('')
      try {
        const r = await api<{ edicion?: boolean }>('/api/recortes', {
          ...donde,
          recortes: {
            version: 2,
            clips: snapshot.ajustes,
            ...(snapshot.orden.length ? { orden: snapshot.orden } : {}),
            audios: snapshot.audios,
            textos: snapshot.textos ?? [],
            subtitulos: snapshot.subtitulos ?? [],
            ...(datos.subtitulosAuto ? { subtitulosAuto: true } : {}),
            ...(snapshot.subEstilo ? { subEstilo: snapshot.subEstilo } : {}),
            ...(snapshot.formato ? { formato: snapshot.formato } : {}),
            ...(snapshot.exportar ? { exportar: snapshot.exportar } : {}),
            ...(snapshot.pistaVideo ? { pistaVideo: snapshot.pistaVideo } : {}),
            ...(snapshot.pistaAudio ? { pistaAudio: snapshot.pistaAudio } : {}),
            ...(snapshot.audioPistas ? { audioPistas: snapshot.audioPistas } : {}),
            ...(snapshot.fuentes ? { fuentes: snapshot.fuentes } : {})
          }
        })
        // Lo cambiado en las capas del estilo fue a `public/edicion.json` (`capas`): los paneles que guardan su copia de
        // la edición (la entrada de escena, el estilo de los subtítulos) la releen, y no la pisan con una vieja.
        const { sesion } = donde
        if (r?.edicion && sesion) dispatchEvent(new CustomEvent('hermit-edicion', { detail: sesion }))
        // La voz va a `voces/*.json`, aparte: solo si cambió (una edición, o deshacerla).
        const voces = JSON.stringify(snapshot.voces ?? null)
        if (snapshot.voces && voces !== vocesGuardadasRef.current) {
          await api('/api/recortes/voz', { ...donde, voces: snapshot.voces })
          vocesGuardadasRef.current = voces
        }
        dispatch({ type: 'MARCAR_GUARDADO', snapshot })
        return true
      } catch (e) {
        setSaveError(mensaje(e))
        return false
      } finally {
        setSaving(false)
        inFlightRef.current = null
      }
    })()
    inFlightRef.current = p
    const ok = await p
    if (ok && claveSnapshot(presentRef.current) !== claveSnapshot(snapshot)) {
      return guardarAhora()
    }
    return ok
  }, [datos, clave]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!datos || !dirty || state.dragBase || saving) return
    const id = setTimeout(() => {
      void guardarAhora()
    }, 750)
    return () => clearTimeout(id)
  }, [datos, dirty, state.dragBase, saving, state.present, guardarAhora])

  const estadoGuardado: EstadoGuardado = saving ? 'guardando' : saveError ? 'error' : dirty ? 'pendiente' : 'guardado'

  const mutar = useCallback(
    (fn: (prev: SnapshotEdicion) => SnapshotEdicion) => dispatch({ type: 'MUTAR', fn: conPista(fn) }),
    [conPista]
  )
  const setAjustes = useCallback(
    (fnOrVal: Record<string, Ajuste> | ((m: Record<string, Ajuste>) => Record<string, Ajuste>)) =>
      dispatch({
        type: 'MUTAR',
        fn: conPista((p) => ({ ...p, ajustes: typeof fnOrVal === 'function' ? fnOrVal(p.ajustes) : fnOrVal }))
      }),
    [conPista]
  )
  const setAudios = useCallback(
    (next: PistaAudio[] | ((a: PistaAudio[]) => PistaAudio[])) =>
      dispatch({
        type: 'MUTAR',
        fn: conPista((p) => ({ ...p, audios: typeof next === 'function' ? next(p.audios) : next }))
      }),
    [conPista]
  )
  const arrastreInicio = useCallback(() => dispatch({ type: 'ARRASTRE_INICIO' }), [])
  const arrastreMover = useCallback(
    (fn: (prev: SnapshotEdicion) => SnapshotEdicion) => dispatch({ type: 'ARRASTRE_MOVER', fn: conPista(fn) }),
    [conPista]
  )
  const arrastreFin = useCallback(() => dispatch({ type: 'ARRASTRE_FIN' }), [])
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
    try {
      localStorage.setItem('linea-snap', state.snap ? '1' : '0')
    } catch {
      // sin localStorage disponible
    }
  }, [state.snap])

  /** Apunta lo que dura un video recién importado, para medir la línea antes de que el servidor lo relea. */
  const apuntarLargo = useCallback(
    (ruta: string, segundos: number) => setLargos((l) => (l[ruta] === segundos ? l : { ...l, [ruta]: segundos })),
    []
  )

  return {
    datos: vista,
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
      title: `${e.c.nombre} · ${fmt(e.c.duracion)} de clip, ${fmt(e.d)} en el video\n${e.segs.length > 1 ? `${e.segs.length} tramos\n` : ''}\nClic: marca de corte · Supr: quitar el bloque · ⋮ de la unión: su transición`,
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

/** Lo que el editor le pide a la vista previa: los atajos y el cabezal de la línea de tiempo. */
export type ControlMonitor = {
  toggle(): void
  /** Ir a un segundo: si suena, sigue sonando desde ahí; en pausa, enseña su fotograma. */
  ir(t: number): void
  /** El fotograma del segundo mientras se arrastra el cabezal: de los pedidos mientras busca, solo vale el último. */
  recorrer(t: number): void
  /** Abre «Exportar» con solo ese audio de la línea (Spec 15.L): «Exportar este audio» del inspector. */
  exportarAudio(audio: { id: string; nombre: string }): void
}

/** El formato del último export de solo el audio, recordado en este equipo. */
const CLAVE_FORMATO_AUDIO = 'hermit-export-audio'
function formatoAudioGuardado(): FormatoAudio {
  try {
    return localStorage.getItem(CLAVE_FORMATO_AUDIO) === 'm4a' ? 'm4a' : 'wav'
  } catch {
    return 'wav'
  }
}

/**
 * Los proxies de las fuentes (`server/proxies.ts`): ruta de la fuente → URL de su copia ligera, que busca un cuadro en
 * milisegundos. Mientras falten se vuelve a preguntar cada 2 s; una fuente sin proxy se ve tal cual. Solo para la vista
 * previa: el export usa siempre las fuentes.
 */
function useProxies(donde: Donde, activo: boolean, fuentes: string): Record<string, string> {
  const [proxies, setProxies] = useState<Record<string, string>>({})
  const q = params(donde)
  useEffect(() => {
    if (!activo || !fuentes) return
    let vivo = true
    let espera: ReturnType<typeof setTimeout> | undefined
    const pedir = () =>
      api<{ proxies: Record<string, string>; faltan: number }>(`/api/recortes/proxies?${q}`).then(
        (d) => {
          if (!vivo) return
          setProxies((antes) => (JSON.stringify(antes) === JSON.stringify(d.proxies) ? antes : d.proxies))
          if (d.faltan > 0) espera = setTimeout(pedir, 2000)
        },
        () => {} // Sin proxies, la vista previa sigue con las fuentes.
      )
    void pedir()
    return () => {
      vivo = false
      clearTimeout(espera)
    }
  }, [activo, q, fuentes])
  return proxies
}

/** El tamaño de los lienzos del monitor: el suyo en px de pantalla, sin pasar del video exportado `W`×`H` (más no se vería). */
function tamLienzo(monitor: HTMLElement | null, W: number, H: number) {
  const r = window.devicePixelRatio || 1
  if (!monitor?.clientWidth || !monitor.clientHeight) return null
  return { w: Math.min(W, Math.round(monitor.clientWidth * r)), h: Math.min(H, Math.round(monitor.clientHeight * r)) }
}

/** La máscara de `dissolve` de un lienzo de `w`×`h`: armarla tarda (decenas de ms), así que se guarda en `l` y se rehace
 *  solo si cambia el tamaño. */
function mascaraDe(l: { mascara: MascaraDisolver | null }, w: number, h: number, W: number, H: number) {
  let m = l.mascara
  if (!m || m.w !== w || m.h !== h || m.W !== W || m.H !== H) {
    m = new MascaraDisolver(w, h, W, H)
    l.mascara = m
  }
  return m
}

/** El monitor de recorte: ocupa el lugar del video en la pestaña Video y muestra el montaje en vivo —los clips
 *  seguidos con sus cortes (`quita`, `desde`/`hasta`) y sus transiciones viéndose—, con su transporte y las acciones
 *  (Guardar y Rearmar). `ver` es el segundo de salida que pide ver el usuario (un clic en la línea o el inicio del
 *  tramo marcado con Shift): la vista previa se queda en pausa sobre ese fotograma. `onTiempo` avisa de cada segundo
 *  mientras suena, para que el cabezal de la línea lo siga. */
export function MonitorRecortes(props: {
  donde: Donde
  datos: DatosRecortes
  ajustes: Record<string, Ajuste>
  orden?: string[]
  audios?: PistaAudio[]
  textos?: OverlayTexto[]
  subtitulos?: SubtituloItem[]
  subEstilo?: EstiloSubtitulo
  formato?: FormatoVideo
  exportar?: ExportPreset
  onCambiarFormato?: (f: FormatoVideo) => void
  onCambiarExport?: (e: ExportPreset) => void
  videoOculto?: boolean
  audioSilenciadoGlobal?: boolean
  estadoGuardado: EstadoGuardado
  errorGuardado?: string
  onGuardarAhora: () => Promise<boolean>
  ver?: number
  onTiempo?: (t: number) => void
  /** Suena o no: el cabezal de la línea se mueve solo mientras suena. */
  onSonando?: (s: boolean) => void
  /** Los atajos del editor (espacio, flechas) y el cabezal: reproducir/pausar, ir a un segundo y recorrer. */
  control?: React.MutableRefObject<ControlMonitor | null>
  /** Si la pestaña Video está a la vista (como `m.visible` del monitor de siempre). */
  visible?: boolean
  /** El monitor del estudio (`useMonitor`): en proyectos `post` (estilos de motor) la vista previa es la composición
   *  en vivo — los cambios de `edicion.json` se ven al instante, igual que en la vista Motor. */
  motor?: MonitorDeVideo
  /** Selector opcional en el transporte para alternar entre el montaje en vivo y el MP4 ya exportado. */
  vistaSelector?: ReactNode
  /** Aviso cuando el rearme termina (listo, error o interrumpido): para notificar y saltar a «Exportado». Con
   *  `salidaAudio`, lo exportado fue solo el audio, en ese archivo. */
  onRearmeFin?: (estado: 'listo' | 'error' | 'interrumpido', salidaAudio?: string, motivo?: string) => void
  /** Inspector lateral contextual (propiedades de Clip, Audio o Unión). */
  inspector?: ReactNode
  /** El panel Medios (`PanelMedios.tsx`), a la izquierda del monitor. */
  medios?: ReactNode
  /** La voz generada como está en la edición: sus escenas suenan con el MP4 de su voz, y una línea sin regenerar calla. */
  voces?: VocesProyecto
}) {
  const { datos, ajustes } = props
  const [sonando, setSonando] = useState(false)
  const [termino, setTermino] = useState(false)
  const [pos, setPos] = useState(0)
  const va = useRef<HTMLVideoElement>(null)
  const vb = useRef<HTMLVideoElement>(null)
  /** El lienzo de cada video, para lo que xfade pinta píxel a píxel (`dissolve`, `pixelize`): ver `pintarLienzo`. */
  const la = useRef<HTMLCanvasElement>(null)
  const lb = useRef<HTMLCanvasElement>(null)
  /** La capa de imagen de cada video: una foto de la pista principal se ve aquí, con la imagen que el motor le da a su
   *  video (que se queda quieto y escondido debajo). Ver `ponerFoto` y `espejo`. */
  const ia = useRef<HTMLImageElement>(null)
  const ib = useRef<HTMLImageElement>(null)
  /** La máscara de `dissolve` del tamaño del lienzo, armada antes de la primera unión, y el mosaico de `pixelize`. */
  const lienzos = useRef({ mascara: null as MascaraDisolver | null, mosaico: null as HTMLCanvasElement | null })
  /** El tamaño del video exportado (`unir.py`): la rejilla de los píxeles de xfade. */
  const tamExport = useRef({ w: 1080, h: 1920 })
  /** Dónde va la reproducción (`reproduccion-clips.ts`). */
  const eng = useRef<EstadoMotor>(estadoInicial())
  const raf = useRef(0)
  const barra = useRef<HTMLDivElement>(null)
  /** El segundo al que va el video del cuadro en pausa: si aún carga su archivo, va al último pedido. */
  const destino = useRef(0)
  /** El recorrido del cabezal: el último segundo pedido (`t`), si hay una búsqueda en curso y cuál es (`vez`), y
   *  cuándo se repintó el reloj (`pintado`). */
  const scrub = useRef({ t: null as number | null, buscando: false, vez: 0, pintado: 0 })
  const audioCtxRef = useRef<AudioContext | null>(null)
  const gainMapRef = useRef<WeakMap<HTMLMediaElement, GainNode>>(new WeakMap())
  const extraPoolRef = useRef<Map<string, HTMLAudioElement>>(new Map())
  const refRender = useRef<HTMLDivElement>(null)
  const [tamRender, setTamRender] = useState({ w: 0, h: 0 })
  // Alto real del marco en px de pantalla: la previa dibuja subtítulos y textos a escala de video (como el MP4),
  // no con tamaños fijos de pantalla — así lo que se ve es lo que sale en el export.
  const refMonitor = useRef<HTMLDivElement>(null)
  const [tamMonitor, setTamMonitor] = useState({ w: 0, h: 0 })
  const ajustesRef = useRef(ajustes)
  ajustesRef.current = ajustes
  const clipsRef = useRef(datos.clips)
  clipsRef.current = datos.clips
  // Las escenas con voz generada suenan con el MP4 de su voz, por tramos, como el export (`audiosDeVoz`); separada,
  // su pista calla lo mismo (`audiosSinLineasMudas`): las líneas sin regenerar no suenan.
  const audiosPrevia = useMemo((): PistaAudio[] => {
    const audios = props.audios ?? []
    if (!props.voces) return audios
    const p = calcularPosiciones(datos.clips, ajustes, props.orden)
    const lineas = lineasDeVoz(p, ajustes, props.voces, datos.vozEnMp4, audios)
    const enlazada = audiosDeVoz(p, ajustes, datos.clips, lineas).map(
      (a): PistaAudio => ({ nombre: 'Voz', silencio: false, fadeIn: 0, fadeOut: 0, volumen: 1, ...a })
    )
    return [...audiosSinLineasMudas(audios, datos.clips, lineas), ...enlazada]
  }, [datos.clips, datos.vozEnMp4, ajustes, props.orden, props.voces, props.audios])
  const audiosRef = useRef<PistaAudio[]>([])
  audiosRef.current = audiosPrevia
  // Al recorrer suena la voz generada que sonaría ahí al reproducir, enlazada o separada; lo demás, como antes, calla.
  const vozRecorrerRef = useRef<{
    audio: HTMLAudioElement | null
    ultimo: number
    parar?: ReturnType<typeof setTimeout>
  }>({
    audio: null,
    ultimo: 0
  })
  const ocultoRef = useRef(!!props.videoOculto)
  ocultoRef.current = !!props.videoOculto
  const silencioGlobalRef = useRef(!!props.audioSilenciadoGlobal)
  silencioGlobalRef.current = !!props.audioSilenciadoGlobal
  // Estilos de motor (proyectos `post`): el monitor es la composición de Remotion en vivo — la misma página que la
  // vista Motor, conducida por el mismo reloj y el mismo postMessage. `posV`/`reproduciendo`/`durV` son su estado;
  // en el resto de proyectos (clips) la previa es el montaje de videos de siempre.
  const mo = props.motor
  const enVivo = !!mo && !!mo.motor && datos.modo === 'post' && mo.modo === 'vivo' && !!mo.url
  const posReloj = useSyncExternalStore(mo?.reloj.oir ?? (() => () => {}), () => mo?.reloj.get() ?? 0)
  const posV = enVivo ? posReloj : pos
  const reproduciendo = enVivo ? !!mo?.playing : sonando
  const silencioPrevio = useRef<boolean | null>(null)

  function rutaAbs(src: string): string {
    if (/^[a-zA-Z]:[\\/]|^\//.test(src)) return src
    return `${datos.proyecto.replace(/[\\/]+$/, '')}/${src.replace(/^[\\/]+/, '')}`
  }

  function setMediaGain(media: HTMLMediaElement, gain: number) {
    const g = clamp(gain, 0, 2)
    try {
      const AC =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AC) {
        const ctx = (audioCtxRef.current ??= new AC())
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
        let node = gainMapRef.current.get(media)
        if (!node) {
          const srcNode = ctx.createMediaElementSource(media)
          node = ctx.createGain()
          srcNode.connect(node).connect(ctx.destination)
          gainMapRef.current.set(media, node)
        }
        media.volume = 1
        media.muted = false
        node.gain.value = g
        return
      }
    } catch {
      // Fallback directo si AudioContext no está disponible
    }
    media.muted = g <= 0.001
    media.volume = clamp(g, 0, 1)
  }

  function gananciaClipEn(clipNombre: string, localT: number, dur: number): number {
    if (silencioGlobalRef.current) return 0
    const aj = ajustesRef.current[clipNombre]
    if (!aj || aj.silencio || aj.audioSeparado || aj.congelarEn !== undefined) return 0
    // Una escena con voz generada suena por su MP4 de voz (`audiosDeVoz`), no por su video.
    if (!suenaSuVideo(clipsRef.current.find((c) => c.nombre === clipNombre))) return 0
    const base = clamp(aj.volumen ?? 1, 0, 2)
    if (base <= 0.001) return 0
    const fIn = (aj.fadeIn ?? 0) > 0.01 ? clamp(localT / aj.fadeIn, 0, 1) : 1
    const fOut = (aj.fadeOut ?? 0) > 0.01 ? clamp((dur - localT) / aj.fadeOut, 0, 1) : 1
    return base * fIn * fOut
  }

  function pararExtras() {
    for (const elA of extraPoolRef.current.values()) {
      if (!elA.paused) elA.pause()
    }
  }

  function sincronizarExtras(t: number) {
    const lista = audiosRef.current
    const activos = new Set(lista.map((a) => a.id))
    for (const [id, elA] of extraPoolRef.current.entries()) {
      if (!activos.has(id)) {
        elA.pause()
        extraPoolRef.current.delete(id)
      }
    }
    if (silencioGlobalRef.current) {
      pararExtras()
      return
    }
    // Dónde suena voz: la misma regla que el export (`rangosDeVoz`), no la ganancia de este cuadro.
    const vozActiva = vozEn(t, rangosVozRef.current)

    for (const a of lista) {
      let elA = extraPoolRef.current.get(a.id)
      const url = urlPieza(rutaAbs(a.src))
      if (!elA) {
        elA = new Audio()
        elA.preload = 'auto'
        elA.src = url
        extraPoolRef.current.set(a.id, elA)
      } else if (elA.dataset.src !== url) {
        elA.src = url
      }
      elA.dataset.src = url
      // Lo mismo que mezcla `unir.py` (`sonidoExtra`): su tramo, sus fundidos y nada desde el final del video.
      const suena = sonidoExtra(a, t, {
        total: totalRef.current,
        durArchivo: Number.isFinite(elA.duration) && elA.duration > 0 ? elA.duration : undefined,
        vozActiva
      })
      if (suena) {
        // Un audio separado de un clip a 2× suena a 2× (`preservesPitch` del navegador, como `atempo`).
        const vel = velocidadDe(a)
        if (elA.playbackRate !== vel) elA.playbackRate = vel
        if (elA.paused || Math.abs(elA.currentTime - suena.srcT) > 0.22 * vel) {
          try {
            elA.currentTime = suena.srcT
          } catch {}
          void elA.play().catch(() => {})
        }
        // Lo que pasa del final del video se apaga con él, como en el export (`gananciaAlFinal`).
        setMediaGain(elA, suena.ganancia * gananciaAlFinal(a, t, totalRef.current))
      } else if (!elA.paused) {
        elA.pause()
      }
    }
  }

  const proxies = useProxies(props.donde, !enVivo, datos.clips.map((c) => `${c.ruta}|${c.mtime ?? 0}`).join('\n'))
  /** El programa de la vista previa: cada tramo que queda de cada clip, con velocidad, crop, color, keyframes y transición. */
  const prog = useMemo<SegProg[]>(
    () =>
      programaDe(
        posiciones(datos.clips, ajustes, undefined, props.orden),
        ajustes,
        (c) => proxies[c.ruta] ?? urlPieza(c.ruta, { t: c.mtime ?? 0 })
      ),
    [datos.clips, ajustes, props.orden, proxies]
  )
  const progRef = useRef(prog)
  progRef.current = prog
  // Con la línea vacía (el proyecto que se arma a mano, recién creado) no hay nada que exportar.
  const vacia = lineaVacia(prog, props.audios ?? [], props.textos ?? [])
  // Dónde suena voz en el video, para el ducking de la música (`rangosDeVoz`, la regla del export).
  const rangosVoz = useMemo(
    () =>
      rangosDeVoz(calcularPosiciones(datos.clips, ajustes, props.orden), ajustes, props.audios ?? [], {
        silencio: !!props.audioSilenciadoGlobal
      }),
    [datos.clips, ajustes, props.orden, props.audios, props.audioSilenciadoGlobal]
  )
  const rangosVozRef = useRef(rangosVoz)
  rangosVozRef.current = rangosVoz
  const total = useMemo(() => prog.reduce((s, p) => s + p.d - p.tr, 0), [prog])
  const totalRef = useRef(total)
  totalRef.current = total
  // La posición de salida de cada clip (con el solape de las transiciones), para la barra.
  const salidas = useMemo(() => {
    const S = [0]
    for (let i = 1; i < prog.length; i++) S.push(S[i - 1] + prog[i - 1].d - prog[i - 1].tr)
    return S
  }, [prog])
  const durV = enVivo ? mo?.duracion || total : total
  // El audio del iframe es el audio del clip (la mezcla de la composición es lo que el MP4 lleva quemado): solo
  // suena cuando algún clip lo trae; si no, el sonido lo dan las pistas —voz, música, efectos— como en el export.
  const hayAudioClip = useMemo(
    () =>
      !props.audioSilenciadoGlobal &&
      prog.some((s) => {
        const aj = ajustes[s.clipNombre]
        return !aj?.silencio && !aj?.audioSeparado && (aj?.volumen ?? 1) > 0.001 && aj?.congelarEn === undefined
      }),
    [prog, ajustes, props.audioSilenciadoGlobal]
  )

  const el = (k: 'a' | 'b') => (k === 'a' ? va : vb).current
  const onTiempo = useRef(props.onTiempo)
  onTiempo.current = props.onTiempo

  function aplicarVisual(
    v: HTMLMediaElement,
    seg: SegProg | undefined,
    localOut: number,
    multOpacidad = 1,
    extraTransform = ''
  ) {
    if (!seg || ocultoRef.current) {
      v.style.opacity = '0'
      v.style.transform = extraTransform
      v.style.clipPath = ''
      v.style.filter = ''
      return
    }
    const tf = interpolarTransform(seg.keyframes, localOut, seg.color)
    const c = seg.crop
    if (c) {
      const top = (c.y * 100).toFixed(2)
      const right = Math.max(0, (1 - c.x - c.w) * 100).toFixed(2)
      const bottom = Math.max(0, (1 - c.y - c.h) * 100).toFixed(2)
      const left = (c.x * 100).toFixed(2)
      v.style.clipPath = `inset(${top}% ${right}% ${bottom}% ${left}%)`
    } else {
      v.style.clipPath = ''
    }
    const filtrosCss: string[] = []
    if (Math.abs(tf.brillo) >= 0.005) filtrosCss.push(`brightness(${(1 + tf.brillo).toFixed(3)})`)
    if (Math.abs(tf.contraste - 1) >= 0.005) filtrosCss.push(`contrast(${tf.contraste.toFixed(3)})`)
    if (Math.abs(tf.saturacion - 1) >= 0.005) filtrosCss.push(`saturate(${tf.saturacion.toFixed(3)})`)
    const fx = seg.color?.filtro
    const k = clamp(tf.intensidad, 0, 1)
    if (fx && fx !== 'ninguno' && k > 0.005) {
      if (fx === 'calido') filtrosCss.push(`sepia(${(0.28 * k).toFixed(3)}) saturate(${(1 + 0.18 * k).toFixed(3)})`)
      else if (fx === 'frio')
        filtrosCss.push(`hue-rotate(${(-14 * k).toFixed(1)}deg) saturate(${(1 + 0.1 * k).toFixed(3)})`)
      else if (fx === 'vivido')
        filtrosCss.push(`saturate(${(1 + 0.55 * k).toFixed(3)}) contrast(${(1 + 0.15 * k).toFixed(3)})`)
      else if (fx === 'cinematografico')
        filtrosCss.push(
          `contrast(${(1 + 0.18 * k).toFixed(3)}) saturate(${Math.max(0.1, 1 - 0.12 * k).toFixed(3)}) sepia(${(0.14 * k).toFixed(3)})`
        )
      else if (fx === 'bn') filtrosCss.push(`grayscale(${k.toFixed(3)})`)
      else if (fx === 'sepia') filtrosCss.push(`sepia(${k.toFixed(3)})`)
    }
    v.style.filter = filtrosCss.join(' ')
    const trKf = `translate(${(tf.x * 100).toFixed(2)}%, ${(tf.y * 100).toFixed(2)}%) scale(${tf.escala.toFixed(3)}) rotate(${tf.rotacion.toFixed(1)}deg)`
    v.style.transform = extraTransform ? `${extraTransform} ${trKf}` : trKf
    v.style.opacity = String(clamp(tf.opacidad * multOpacidad, 0, 1))
  }

  /**
   * Lo que xfade pinta píxel a píxel y con opacidades no sale: el video se ve por su lienzo, que toma la imagen que le
   * dio `aplicarVisual` (opacidad, transformación, recorte, color y orden), mientras el video sigue sonando detrás,
   * transparente. En `pixelize`, su mosaico: cada cuadro con el color de su centro, como xfade (se reduce sin suavizar
   * y se vuelve a agrandar). En `dissolve`, lo que entra solo en los píxeles que ya pasaron (`MascaraDisolver`).
   */
  function pintarLienzo(v: HTMLVideoElement, efecto: Lienzo | null) {
    const c = v === va.current ? la.current : lb.current
    if (!c) return
    const foto = fotoDe(v)
    if (!efecto) {
      if (!c.hidden) c.hidden = true
      return
    }
    for (const k of ['opacity', 'transform', 'clipPath', 'filter', 'zIndex'] as const) c.style[k] = v.style[k]
    v.style.opacity = '0'
    if (c.hidden) {
      const tam = tamLienzo(refMonitor.current, tamExport.current.w, tamExport.current.h)
      if (tam && (c.width !== tam.w || c.height !== tam.h)) {
        c.width = tam.w
        c.height = tam.h
      }
      c.hidden = false
    }
    const ctx = c.getContext('2d')
    if (!ctx) return
    const { width: w, height: h } = c
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, w, h)
    // Una foto se pinta como la recorta el export (que llene el cuadro); un video, como lo pone `object-fit: contain`.
    const fuente: CanvasImageSource = foto ?? v
    const [vw, vh] = foto ? [foto.naturalWidth, foto.naturalHeight] : [v.videoWidth, v.videoHeight]
    if (!vw || !vh) return
    const k = foto ? Math.max(w / vw, h / vh) : Math.min(w / vw, h / vh)
    const [dw, dh] = [vw * k, vh * k]
    const [dx, dy] = [(w - dw) / 2, (h - dh) / 2]
    if ('bloque' in efecto) {
      const lado = efecto.bloque * Math.min(w, h)
      const [nx, ny] = [Math.ceil(w / lado), Math.ceil(h / lado)]
      lienzos.current.mosaico ??= document.createElement('canvas')
      const m = lienzos.current.mosaico
      if (m.width !== nx || m.height !== ny) {
        m.width = nx
        m.height = ny
      }
      const mc = m.getContext('2d')
      if (!mc) return
      mc.setTransform(1, 0, 0, 1, 0, 0)
      mc.clearRect(0, 0, nx, ny)
      // Sin suavizar, cada píxel del mosaico toma el del video en el centro de su cuadro.
      mc.imageSmoothingEnabled = false
      mc.setTransform(1 / lado, 0, 0, 1 / lado, 0, 0)
      mc.drawImage(fuente, dx, dy, dw, dh)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(m, 0, 0, nx, ny, 0, 0, nx * lado, ny * lado)
    } else {
      const ms = mascaraDe(lienzos.current, w, h, tamExport.current.w, tamExport.current.h)
      ms.hasta(efecto.disolver)
      ctx.putImageData(new ImageData(ms.alfa, w, h), 0, 0)
      ctx.globalCompositeOperation = 'source-in'
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(fuente, dx, dy, dw, dh)
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  /** La capa de imagen de `v` si enseña una foto; `null` si se ve el video. */
  function fotoDe(v: HTMLMediaElement): HTMLImageElement | null {
    const f = v === va.current ? ia.current : v === vb.current ? ib.current : null
    return f && !f.hidden ? f : null
  }

  /** Pone una foto en la capa de imagen de `v` (y esconde el video), o la quita (`null`). */
  function ponerFoto(v: HTMLVideoElement, src: string | null) {
    const f = v === va.current ? ia.current : vb.current === v ? ib.current : null
    if (!f) return
    if (src) {
      if (f.getAttribute('src') !== src) f.src = src
      f.hidden = false
      v.style.visibility = 'hidden'
    } else {
      f.hidden = true
      v.style.visibility = ''
    }
  }

  /** La foto se ve como el motor deja a su video: opacidad, transformación, recorte, color, orden y máscara. */
  function espejo() {
    for (const [v, f] of [
      [va.current, ia.current],
      [vb.current, ib.current]
    ] as const) {
      if (!v || !f || f.hidden) continue
      for (const k of ['opacity', 'transform', 'clipPath', 'filter', 'zIndex', 'maskImage'] as const)
        f.style[k] = v.style[k]
    }
  }

  /** Lo que el motor (`reproduccion-clips.ts`) necesita de este monitor: los dos videos, su imagen y su sonido. */
  function motor(): Entorno<HTMLVideoElement> | null {
    const a = va.current
    const b = vb.current
    if (!a || !b) return null
    const fondo = (blanco: boolean) => refMonitor.current?.classList.toggle('fundido-blanco', blanco)
    return {
      a,
      b,
      visual: aplicarVisual,
      ganancia: setMediaGain,
      gananciaClip: gananciaClipEn,
      fondo,
      lienzo: pintarLienzo,
      imagen: ponerFoto
    }
  }

  function posicion(): number {
    const p = progRef.current
    const e = eng.current
    const v = el(e.cur)
    const seg = p[e.i]
    if (!v || !seg) return 0
    return salidas[e.i] + localOutDe(e, seg, v, performance.now())
  }

  /** El segundo de la fuente del clip que suena al segundo `t` de salida (el programa aplanado de los tramos). */
  function fuenteDeSalida(t: number): { src: string; t: number; seg: SegProg; localOut: number } | null {
    const p = progRef.current
    let i = p.findIndex((_, j) => t < salidas[j] + p[j].d)
    if (i < 0) i = p.length - 1
    while (i + 1 < p.length && salidas[i + 1] <= t) i++ // en el solape de una transición gana el clip que entra
    const seg = p[i]
    if (!seg) return null
    const localOut = clamp(t - salidas[i], 0, seg.d)
    if (seg.imagen) return { src: seg.src, t: 0, seg, localOut }
    if (seg.congelarEn !== undefined) {
      return { src: seg.src, t: Math.max(0, seg.congelarEn), seg, localOut }
    }
    const srcT = seg.reversa
      ? clamp(seg.fin - localOut * seg.vel, seg.desde, seg.fin - 0.04)
      : clamp(seg.desde + localOut * seg.vel, seg.desde, seg.fin - 0.04)
    return { src: seg.src, t: srcT, seg, localOut }
  }

  /**
   * El fotograma del segundo `t` de salida, en pausa, en el video de arriba (el otro se oculta). Si hay que cambiar de
   * archivo, busca al tener sus datos. `listo` avisa cuando el cuadro ya está.
   */
  function mostrar(t: number, listo?: () => void) {
    const f = fuenteDeSalida(t)
    const env = motor()
    if (env) solo(env, env.a)
    espejo()
    if (!f || !env) return listo?.()
    const v = env.a
    eng.current.prep = ''
    reponer(env, v, 1, f.seg, f.localOut)
    // Una foto ya está: no hay cuadro que buscar.
    if (f.seg.imagen) {
      ponerFuente(env, v, f.seg)
      espejo()
      return listo?.()
    }
    destino.current = f.t
    const ir = () => {
      v.pause()
      if (!v.seeking && Math.abs(v.currentTime - destino.current) < 0.001) return listo?.()
      // Al terminar de buscar, el cuadro se pinta en el siguiente repintado de la página: ahí ya se ve.
      if (listo) v.addEventListener('seeked', () => requestAnimationFrame(() => listo()), { once: true })
      v.currentTime = destino.current
    }
    if (ponerFuente(env, v, f.seg) || v.readyState < HTMLMediaElement.HAVE_METADATA) {
      v.onloadedmetadata = () => {
        v.onloadedmetadata = null
        ir()
      }
    } else ir()
  }

  /**
   * La vista previa en pausa sobre el fotograma de `t`: las flechas, la barra de progreso, el tramo marcado para la
   * tijera o un clic en la línea. Le da el segundo al reloj del Editor (`onTiempo`), salvo cuando la orden es del
   * Editor (`props.ver`), que ya tiene el suyo: devolvérselo movería el cabezal al inicio del tramo o a la marca.
   */
  function verFrame(t: number, avisar = true) {
    verEnPausa(
      t,
      durV,
      (s) => {
        if (enVivo && mo) {
          pararExtras()
          mo.pausa()
          mo.ir(s)
          return
        }
        parar()
        setPos(s)
        if (barra.current && total > 0) barra.current.style.width = `${(s / total) * 100}%`
        mostrar(s)
      },
      avisar ? onTiempo.current : undefined
    )
  }

  /**
   * Arrastrando el cabezal: el fotograma de cada segundo pedido, sin esperar a soltar. Mientras el video busca, los
   * pedidos se pisan y al terminar va al último: el ratón pide más rápido de lo que se decodifica, y buscar cada uno
   * dejaría la imagen atrás. El proxy busca en milisegundos; con la fuente, se ven menos cuadros pero nunca viejos.
   */
  function sonarVozAl(t: number) {
    const r = vozRecorrerRef.current
    const ahora = performance.now()
    if (silencioGlobalRef.current || ahora - r.ultimo < 70) return
    const voces = new Set(clipsRef.current.flatMap((c) => (c.voz ? [c.voz] : [])))
    const s = vozAlRecorrer(
      audiosRef.current.filter((a) => voces.has(a.src)),
      t,
      totalRef.current
    )
    if (!s) return
    r.ultimo = ahora
    if (!r.audio) r.audio = new Audio()
    const a = r.audio
    const url = urlPieza(rutaAbs(s.src))
    if (a.dataset.src !== url) {
      a.src = url
      a.dataset.src = url
    }
    a.currentTime = s.srcT
    void a.play().catch(() => {})
    clearTimeout(r.parar)
    r.parar = setTimeout(() => a.pause(), 120)
  }
  function recorrer(t: number) {
    if (enVivo) return // La composición en vivo ya sigue al cabezal (`m.ir`).
    if (sonando) parar()
    sonarVozAl(t)
    const s = scrub.current
    s.t = clamp(t, 0, total)
    if (barra.current && total > 0) barra.current.style.width = `${(s.t / total) * 100}%`
    if (!s.buscando) siguienteCuadro()
  }
  function siguienteCuadro() {
    const s = scrub.current
    const t = s.t
    s.t = null
    s.buscando = t !== null
    if (t === null) return
    const vez = ++s.vez
    // Llega una vez: al terminar de buscar o al vencer el tope, lo que pase antes.
    const hecho = () => {
      if (s.vez !== vez) return
      s.vez++
      clearTimeout(tope)
      // El reloj y los textos del monitor, unas veces por segundo y con el último cuadro (como al reproducir).
      const ahora = performance.now()
      if (s.t === null || ahora - s.pintado > 50) {
        s.pintado = ahora
        setPos(t)
      }
      siguienteCuadro()
    }
    // Si el video no avisa (un archivo que no carga), el recorrido sigue igual.
    const tope = setTimeout(hecho, 400)
    mostrar(t, hecho)
  }

  function cuadro() {
    const p = progRef.current
    const e = eng.current
    const env = motor()
    if (!env || !p.length) return
    const ahora = performance.now()
    const fin = paso(e, p, env, ahora) === 'fin'
    espejo()
    if (fin) {
      terminar()
      return
    }
    const t = posicion()
    sincronizarExtras(t)
    if (barra.current && total > 0) barra.current.style.width = `${(t / total) * 100}%`
    onTiempo.current?.(t)
    // El reloj se repinta unas veces por segundo, no a cada cuadro.
    if (cuadros.current++ % 3 === 0) setPos(t)
    raf.current = requestAnimationFrame(cuadro)
  }
  const cuadros = useRef(0)

  function parar() {
    if (enVivo && mo) {
      mo.pausa()
      pararExtras()
      return
    }
    const t = posicion()
    cancelAnimationFrame(raf.current)
    va.current?.pause()
    vb.current?.pause()
    pararExtras()
    setSonando(false)
    setPos(t)
  }

  /** Reproduce el montaje desde `desde` (0 al empezar, el segundo pedido al resumir o saltar). */
  function empezar(desde = 0) {
    if (enVivo && mo) {
      setTermino(false)
      mo.ir(clamp(desde, 0, durV))
      mo.play()
      return
    }
    parar()
    const p = progRef.current
    if (!p.length) return
    let i = p.findIndex((_, j) => desde < salidas[j] + p[j].d)
    if (i < 0) i = p.length - 1
    const seg = p[i]
    const localOut = clamp(Math.max(0, desde - salidas[i]), 0, seg.d)
    const ahora = performance.now()
    eng.current = estadoInicial(i, ahora - localOut * 1000)
    const env = motor()
    if (!env || !seg) return
    const a = env.a
    solo(env, a)
    ponerFuente(env, a, seg)
    const quieto = seg.imagen || seg.congelarEn !== undefined || seg.reversa
    a.playbackRate = quieto ? 1 : seg.vel
    if (!seg.imagen)
      a.currentTime =
        seg.congelarEn !== undefined
          ? seg.congelarEn
          : seg.reversa
            ? clamp(seg.fin - localOut * seg.vel, seg.desde, seg.fin - 0.04)
            : clamp(seg.desde + localOut * seg.vel, seg.desde, seg.fin - 0.04)
    const gIni = gananciaClipEn(seg.clipNombre, localOut, seg.d)
    reponer(env, a, gIni, seg, localOut)
    espejo()
    if (!quieto) void a.play().catch(() => {})
    else a.pause()
    sincronizarExtras(desde)
    setTermino(false)
    setSonando(true)
    raf.current = requestAnimationFrame(cuadro)
  }

  /** Los atajos: espacio reproduce o pausa; las flechas van a un segundo (en pausa, su fotograma). */
  useEffect(() => {
    const c = props.control
    if (!c) return
    c.current = {
      toggle: () => (reproduciendo ? parar() : empezar(termino ? 0 : posV)),
      ir: (t) => {
        if (!reproduciendo) return verFrame(t)
        // Sonando, `cuadro` le da el segundo al reloj en el próximo repintado: dos flechas en el mismo saldrían del mismo.
        const s = clamp(t, 0, durV)
        empezar(s)
        onTiempo.current?.(s)
      },
      recorrer,
      exportarAudio: (audio) => abrirExport(audio)
    }
    return () => {
      c.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  })
  useEffect(() => {
    props.onSonando?.(reproduciendo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reproduciendo])

  function terminar() {
    parar()
    setTermino(true)
    setPos(total)
    if (barra.current) barra.current.style.width = '100%'
  }

  /** Un clic en la barra de progreso: ir a ese segundo de salida, en pausa. */
  function irAlProgreso(e: React.MouseEvent<HTMLDivElement>) {
    const elx = e.currentTarget.getBoundingClientRect()
    const f = clamp((e.clientX - elx.left) / elx.width, 0, 1)
    verFrame(f * durV)
  }

  // Si cambian los ajustes, la vista previa se para: lo que sonaba ya no es lo que se ve.
  const clave = prog.map((p) => `${p.desde}-${p.fin}-${p.tipo}-${p.tr}`).join('|')
  useEffect(() => {
    parar()
    setPos(0)
    if (barra.current) barra.current.style.width = '0%'
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave])
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current)
      pararExtras()
      void audioCtxRef.current?.close().catch(() => {})
    },
    []
  )

  // Al salir de la pestaña Video el monitor se oculta: la reproducción se pausa (como el monitor de siempre).
  useEffect(() => {
    if (props.visible === false && reproduciendo) parar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.visible])

  // Con el tramo marcado para la tijera (o un clic nuevo en la línea), la vista previa se queda en su fotograma.
  useEffect(() => {
    if (props.ver === undefined) return
    const id = setTimeout(() => verFrame(props.ver!, false), 120)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.ver])

  // En vivo: el segundo lo reporta la composición (ya cae en `m.reloj`, el mismo de la línea de tiempo); la barra
  // de progreso y las pistas de audio extra siguen ese reloj.
  useEffect(() => {
    if (!enVivo || !barra.current || durV <= 0) return
    barra.current.style.width = `${clamp(posV / durV, 0, 1) * 100}%`
  }, [enVivo, posV, durV])

  useEffect(() => {
    if (!enVivo || !mo?.playing) return
    let rafV = 0
    const paso = () => {
      sincronizarExtras(mo.reloj.get())
      rafV = requestAnimationFrame(paso)
    }
    rafV = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(rafV)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enVivo, mo?.playing])

  useEffect(() => {
    if (enVivo && !mo?.playing) pararExtras()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enVivo, mo?.playing])

  // El sonido del iframe es el audio del clip: solo suena cuando el clip lo trae. Si no, lo dan las pistas —voz,
  // música, efectos— igual que en el export, y el iframe calla para no duplicar la mezcla de la composición.
  useEffect(() => {
    const motor = props.motor
    if (!motor) return
    if (enVivo) {
      if (silencioPrevio.current === null) silencioPrevio.current = motor.silencio
      motor.setSilencio(!hayAudioClip)
    } else if (silencioPrevio.current !== null) {
      motor.setSilencio(silencioPrevio.current)
      silencioPrevio.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enVivo, hayAudioClip])

  // Fin del video en vivo: la composición avisa `playing:false` al llegar al final.
  useEffect(() => {
    if (enVivo) setTermino(!mo?.playing && durV > 0 && posV >= durV - 0.15)
  }, [enVivo, mo?.playing, posV, durV])

  // -------------------------------------------------------------------------------------------------------------
  // Las acciones: autoguardado desde `useRecortes` y Rearmar (`unir.py`).
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState<'rearmar' | null>(null)
  const [cancelando, setCancelando] = useState(false)
  const [exportAbierto, setExportAbierto] = useState(false)
  // Lo que exporta el diálogo: el MP4 o solo el audio, en WAV o M4A; la mezcla entera o un audio (Spec 15.L).
  const [soloAudio, setSoloAudio] = useState(false)
  const [formatoAudio, setFormatoAudio] = useState<FormatoAudio>(formatoAudioGuardado)
  const [audioElegido, setAudioElegido] = useState<{ id: string; nombre: string } | null>(null)
  const elegirFormatoAudio = (f: FormatoAudio) => {
    setFormatoAudio(f)
    try {
      localStorage.setItem(CLAVE_FORMATO_AUDIO, f)
    } catch {}
  }
  const abrirExport = (audio: { id: string; nombre: string } | null = null) => {
    setAudioElegido(audio)
    if (audio) setSoloAudio(true)
    setExportAbierto(true)
  }
  const [estado, setEstado] = useState<Estado>(datos.estado)
  const [log, setLog] = useState('')
  const sondeo = useRef<ReturnType<typeof setInterval> | null>(null)
  const corriendo = estado.estado === 'corriendo'

  // Un rearme que ya venía corriendo (o que se lanzó antes de abrir el monitor o por acción del agente) se sigue en vivo.
  useEffect(() => {
    setEstado(datos.estado)
    if (datos.estado.estado === 'corriendo') sondear()
    const onRenderPush = (ev: Event) => {
      const det = (ev as CustomEvent<{ proyecto?: string; evento?: string; estado?: Estado }>).detail
      if (!det || det.proyecto !== datos.proyecto || det.evento !== 'render' || !det.estado) return
      const llegado = det.estado
      setEstado((antes) => siguienteEstado(antes, llegado))
      if (det.estado.estado === 'corriendo') sondear()
      else if (det.estado.estado === 'listo') dispatchEvent(new Event('hermit-videos'))
    }
    addEventListener('hermit-recortes', onRenderPush)
    return () => removeEventListener('hermit-recortes', onRenderPush)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos.proyecto])
  useEffect(
    () => () => {
      if (sondeo.current) clearInterval(sondeo.current)
    },
    []
  )
  // Tamaño del marco para el SVG del barrido de exportación (borde horario).
  useEffect(() => {
    const el = refRender.current
    if (!el || !corriendo) return
    const medir = () => {
      const r = el.getBoundingClientRect()
      setTamRender((t) =>
        Math.abs(t.w - r.width) > 1 || Math.abs(t.h - r.height) > 1 ? { w: r.width, h: r.height } : t
      )
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [corriendo])
  useEffect(() => {
    const el = refMonitor.current
    if (!el) return
    // El tamaño de maquetación de dentro del borde (el de `.monitor-capas`), con decimales: la capa de subtítulos y
    // textos se escala a él (`capaPrevia`). El ResizeObserver lo da al observar y en cada cambio.
    const ro = new ResizeObserver(([e]) => {
      const { width: w, height: h } = e.contentRect
      setTamMonitor((t) => (t.w === w && t.h === h ? t : { w, h }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  function sondear() {
    if (sondeo.current) return
    sondeo.current = setInterval(async () => {
      try {
        const e = await api<Estado & { log?: string }>(`/api/recortes/estado?${params(props.donde)}`)
        setEstado((antes) => siguienteEstado(antes, e))
        if (e.log) setLog(e.log)
        if (e.estado !== 'corriendo') {
          if (sondeo.current) clearInterval(sondeo.current)
          sondeo.current = null
          if (e.estado === 'listo') dispatchEvent(new Event('hermit-videos'))
          props.onRearmeFin?.(e.estado, e.salidaAudio, e.motivo)
          // Al acabar, el Editor pasa a «Exportado», donde el aviso del transporte no se ve.
          if (e.estado === 'listo' && e.escenas?.length)
            toast.info(avisoDeEscenas(e.escenas), {
              descripcion: 'Mira el video exportado. En la vista Editor ves qué se oye en cada una.',
              duracion: 9000
            })
        }
      } catch {
        // Un fallo de red no corta el sondeo: el siguiente intento lo retoma.
      }
    }, 850)
  }

  async function rearmar() {
    if (corriendo || ocupado) return
    setExportAbierto(false)
    setOcupado('rearmar')
    setError('')
    try {
      // Lo que se re-arma es lo guardado: si queda algún cambio pendiente, se vacía el autoguardado antes.
      if (props.estadoGuardado !== 'guardado' && !(await props.onGuardarAhora())) return
      const audio = soloAudio ? { soloAudio: formatoAudio, ...(audioElegido ? { audioId: audioElegido.id } : {}) } : {}
      await api('/api/recortes/rearmar', { ...props.donde, formato: props.formato, exportar: props.exportar, ...audio })
      // Si el servidor ya avisó de cómo va, eso manda: no se vuelve a «Analizando clips».
      setEstado((antes) =>
        antes.estado === 'corriendo' ? antes : { estado: 'corriendo', progreso: 2, etapa: 'Analizando clips' }
      )
      sondear()
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado(null)
    }
  }

  /** Para el export en curso: el servidor para todos sus programas y el MP4 de antes queda como estaba. */
  async function cancelarExport() {
    if (!corriendo || cancelando) return
    setCancelando(true)
    setError('')
    try {
      await api('/api/recortes/cancelar', { ...props.donde })
      sondear()
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setCancelando(false)
    }
  }

  const pctProg = clamp(estado.progreso ?? 0, 0, 100)
  // Lo que falta, solo si `unir.py` ya lo midió: sin datos no se inventa.
  const restaTxt = corriendo && estado.restan !== undefined ? `quedan ${mmss(estado.restan)}` : ''
  // Subtítulos y textos se maquetan en el lienzo del overlay de Remotion (`capaPrevia`) y una sola escala lo lleva al
  // monitor: la previa es el MP4 en chico a cualquier tamaño de ventana.
  const { ancho: anchoVideo, alto: altoVideo } = cuadroVideo(props.formato, props.exportar?.resolucion)
  tamExport.current = { w: anchoVideo, h: altoVideo }
  // La máscara de `dissolve` se arma en un rato libre, no en el primer cuadro de la unión.
  const hayDisolver = prog.some((s) => s.tipo === 'dissolve')
  useEffect(() => {
    if (!hayDisolver || !tamMonitor.w || !tamMonitor.h) return
    const id = requestIdleCallback(() => {
      const tam = tamLienzo(refMonitor.current, anchoVideo, altoVideo)
      if (tam) mascaraDe(lienzos.current, tam.w, tam.h, anchoVideo, altoVideo)
    })
    return () => cancelIdleCallback(id)
  }, [hayDisolver, tamMonitor.w, tamMonitor.h, anchoVideo, altoVideo])
  const letraVideo = letraPedida({ ancho: anchoVideo, alto: altoVideo }, props.subEstilo?.tamano)
  // Con máximo de renglones, los subtítulos largos se parten en páginas con sus renglones: la misma cuenta que hace
  // unir.py para Remotion y el ASS (`paginarSubtitulos`). Sin él (los proyectos de antes), tal cual.
  const paginasSub = useMemo(
    () =>
      paginarSubtitulos(
        (props.subtitulos ?? []).filter((s) => !s.ref),
        { ancho: anchoVideo, alto: altoVideo },
        props.subEstilo ?? {}
      ),
    [props.subtitulos, props.subEstilo, anchoVideo, altoVideo]
  )
  // El estilo de los subtítulos resuelto (el de su plantilla con lo que el proyecto cambió) y su CSS: el de Remotion.
  const estiloSubs = useMemo(() => estiloSub(props.subEstilo ?? {}), [props.subEstilo])
  const capa = capaPrevia(
    { ancho: anchoVideo, alto: altoVideo },
    tamMonitor.h > 0 ? tamMonitor.h : altoVideo * 0.22,
    letraVideo,
    estiloSubs.escala
  )
  const animSubs = useMemo(() => animSubDe(props.subEstilo, estiloSubs), [props.subEstilo, estiloSubs])
  const cssSubs = useMemo(
    () => cssSubPrevia(estiloSubs, capa.letraSub, !!animSubs),
    [estiloSubs, capa.letraSub, animSubs]
  )
  // Del último export que salió bien (Spec 15.F): mientras corre otro, no se sabe si sigue siendo cierto.
  const distintas = corriendo ? [] : (estado.escenas ?? [])
  const estadoTxt =
    estado.estado === 'corriendo'
      ? estado.etapa || 'Rearmando…'
      : estado.estado === 'error'
        ? (estado.motivo ?? `El rearme falló${estado.codigo !== undefined ? ` (${estado.codigo})` : ''}`)
        : estado.estado === 'interrumpido'
          ? estado.cancelado
            ? `Exportación cancelada: ${estado.salidaAudio ? 'el audio' : 'el MP4'} de antes sigue igual`
            : 'Rearme a medias: relánzalo'
          : estado.salidaAudio
            ? `Audio listo · ${estado.salidaAudio.split(/[\\/]/).pop()}`
            : ''

  return (
    <section
      className="estudio-centro estudio-video estudio-video-clips"
      style={props.visible === false ? { display: 'none' } : undefined}
      aria-label="El video de los clips"
    >
      {props.medios}
      {/* El monitor y el inspector: en una ventana estrecha se apilan; el panel Medios sigue a la izquierda. */}
      <div className="rec-centro">
        <div className="monitor-marco">
          <div className="escenario">
            <div className="monitor-caja">
              {/* Los clips respetan el formato elegido (9:16, 16:9 o 1:1). */}
              <div
                ref={refMonitor}
                className="monitor"
                style={
                  {
                    '--ratio': props.formato === 'horizontal' ? '1.7778' : props.formato === 'cuadrado' ? '1' : '0.5625'
                  } as React.CSSProperties
                }
                onClick={reproduciendo ? parar : () => empezar(termino ? 0 : posV)}
              >
                {enVivo && mo ? (
                  !props.videoOculto &&
                  mo.montado &&
                  [mo.marcos.actual, mo.marcos.nuevo].map(
                    (f) =>
                      f && (
                        <iframe
                          key={f.n}
                          ref={(el) => void (el ? mo.elems.current.set(f.n, el) : mo.elems.current.delete(f.n))}
                          src={f.url}
                          allow="autoplay"
                          title="Video en vivo"
                          className={f === mo.marcos.actual ? undefined : 'monitor-nuevo'}
                        />
                      )
                  )
                ) : (
                  <>
                    <video ref={va} playsInline preload="auto" />
                    <img ref={ia} className="monitor-foto" alt="" hidden />
                    <canvas ref={la} className="monitor-lienzo" hidden />
                    <video ref={vb} playsInline preload="auto" style={{ opacity: 0 }} />
                    <img ref={ib} className="monitor-foto" alt="" hidden />
                    <canvas ref={lb} className="monitor-lienzo" hidden />
                  </>
                )}
                {!props.videoOculto &&
                  (() => {
                    const segAct = prog.find((s, i) => posV >= salidas[i] && posV <= salidas[i] + s.d)
                    const localAct = segAct ? Math.max(0, posV - salidas[prog.indexOf(segAct)]) : 0
                    const tfAct = segAct ? interpolarTransform(segAct.keyframes, localAct, segAct.color) : null
                    const vignetaInt = segAct?.color?.filtro === 'vigneta' ? clamp(tfAct?.intensidad ?? 0, 0, 1) : 0
                    return (
                      <div className="monitor-capas" aria-hidden="true">
                        {vignetaInt > 0.01 && <div className="monitor-vigneta" style={{ opacity: vignetaInt }} />}
                        <div
                          className="monitor-capas-video"
                          style={{
                            width: capa.ancho,
                            height: capa.alto,
                            zoom: capa.zoom,
                            transform: `scale(${capa.escala})`
                          }}
                        >
                          {(props.textos ?? [])
                            .filter((ov) => !ov.ref && posV >= ov.desde && posV <= ov.hasta)
                            .map((ov) => {
                              // La animación del texto en este cuadro: la misma cuenta que Remotion (`estadoTexto`).
                              const anim = estadoTexto(ov, posV) ?? { op: 1, extraT: '' }
                              const trozos = anim.an ? piezasTexto(ov) : null
                              return (
                                <div
                                  key={ov.id}
                                  className="monitor-texto"
                                  style={{
                                    left: `${(ov.x ?? 0.5) * 100}%`,
                                    top: `${(ov.y ?? 0.22) * 100}%`,
                                    transform: `translate(-50%, -50%) scale(${ov.escala ?? 1})${anim.extraT}`,
                                    // Su plantilla (issue 219), la de Remotion y del ASS. Con tamaño propio, su letra y hasta
                                    // el `textosAncho` del cuadro (sin el 50 % que dejaba `left`); los textos de antes,
                                    // como siempre.
                                    ...cssTextoPrevia(
                                      ov,
                                      ov.tamano
                                        ? letraTexto({ ancho: anchoVideo, alto: altoVideo }, ov)
                                        : capa.letraTexto,
                                      anim.op
                                    ),
                                    ...(ov.tamano
                                      ? { width: 'max-content', maxWidth: `${MEDIDAS_SUB.textosAncho * 100}%` }
                                      : {})
                                  }}
                                >
                                  {/* Palabra a palabra y Máquina de escribir van por palabra, como en Remotion. */}
                                  {trozos
                                    ? [
                                        ...trozos.piezas.map((p, idx) => {
                                          const { estilo, partes } = partesPieza(p, anim.an)
                                          return (
                                            <Fragment key={idx}>
                                              {p.antes}
                                              <span style={estiloPiezaTexto(ov, estilo, anim.op)}>
                                                {partes.map((pa, j) => (
                                                  <span
                                                    key={j}
                                                    style={
                                                      pa.cursor ? ESTILO_CURSOR : pa.oculta ? ESTILO_OCULTO : undefined
                                                    }
                                                  >
                                                    {pa.t}
                                                  </span>
                                                ))}
                                              </span>
                                            </Fragment>
                                          )
                                        }),
                                        trozos.fin
                                      ]
                                    : ov.texto}
                                </div>
                              )
                            })}
                          {(() => {
                            // Los subtítulos de referencia (`ref`, los que la skill ya quemó en el MP4, como los textos)
                            // no se dibujan: saldrían dobles sobre los del video.
                            const sub = paginasSub.find((s) => posV >= s.inicio && posV <= s.fin)
                            if (!sub) return null
                            const piezas = piezasSub(sub, activasDe(sub, posV, estiloSubs), estiloSubs)
                            // La animación de este cuadro: la misma cuenta que Remotion (`estadoSubAnim`).
                            const an = estadoSubAnim(sub, posV, estiloSubs, animSubs)
                            return (
                              <div
                                className="monitor-sub"
                                style={{
                                  top: `${(props.subEstilo?.posicionY ?? MEDIDAS_SUB.posicionY) * 100}%`,
                                  ...cssSubs.caja,
                                  ...('lineas' in sub ? { whiteSpace: 'nowrap' as const } : {}),
                                  ...(an ? { transform: `translateY(-50%)${an.t}` } : {})
                                }}
                              >
                                {/* Cada capa con las mismas piezas, cada una con lo que va antes, fuera de ella: un
                                    salto de renglón de la página, o un espacio. */}
                                {cssSubs.capas.map((c, k) => (
                                  <div key={k} style={capaAnimada(c, an)}>
                                    <span style={c.texto}>
                                      {piezas.map((p, idx) => {
                                        const { estilo, partes } = partesPieza(p, an ?? undefined)
                                        return (
                                          <Fragment key={`${sub.id}-${idx}`}>
                                            {p.antes === '\n' ? <br /> : p.antes}
                                            <span style={{ ...c.palabra(p.activa), ...estilo }}>
                                              {partes.length === 1 && !partes[0].oculta
                                                ? partes[0].t
                                                : partes.map((pa, j) => (
                                                    <span
                                                      key={j}
                                                      style={
                                                        pa.cursor
                                                          ? ESTILO_CURSOR
                                                          : pa.oculta
                                                            ? ESTILO_OCULTO
                                                            : undefined
                                                      }
                                                    >
                                                      {pa.t}
                                                    </span>
                                                  ))}
                                            </span>
                                          </Fragment>
                                        )
                                      })}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )
                          })()}
                        </div>
                      </div>
                    )
                  })()}
                {enVivo && mo?.motor?.armando && (
                  <span className="monitor-aviso">
                    <span className="spinner" /> Actualizando
                  </span>
                )}
                {props.videoOculto && <div className="monitor-vacio">Pista de video oculta</div>}
                {!reproduciendo && !termino && !props.videoOculto && prog.length > 0 && (
                  <span className="monitor-play">
                    <Icono de="play" />
                  </span>
                )}
                {termino && <div className="monitor-vacio">Fin del video · «Exportar MP4» genera el archivo final</div>}
                {estado.estado === 'corriendo' && (
                  <div className="monitor-render" ref={refRender} aria-hidden="true">
                    {/* Velo: el preview se apaga mientras renderiza y no acepta clics. */}
                    <div className="monitor-render-vello" />
                    {tamRender.w > 8 &&
                      tamRender.h > 8 &&
                      (() => {
                        // Borde horario: el % recorre el perímetro del marco en sentido horario desde la
                        // esquina superior izquierda, con cabeza brillante; el resto queda en un borde tenue. Va pegado
                        // al filo del monitor (m = 3): más adentro se veía un hueco entre el marco y el recorrido.
                        const m = 3
                        const w = tamRender.w - m * 2
                        const h = tamRender.h - m * 2
                        const per = 2 * (w + h)
                        const cabeza = (pctProg / 100) * per
                        return (
                          <svg className="monitor-render-svg" width={tamRender.w} height={tamRender.h}>
                            <rect className="monitor-render-borde-fondo" x={m} y={m} width={w} height={h} rx="5" />
                            <rect
                              className="monitor-render-borde-lleno"
                              x={m}
                              y={m}
                              width={w}
                              height={h}
                              rx="5"
                              strokeDasharray={`${Math.max(cabeza, 0.01)} ${per}`}
                            />
                            <rect
                              className="monitor-render-cabeza"
                              x={m}
                              y={m}
                              width={w}
                              height={h}
                              rx="5"
                              strokeDasharray={`1.6 ${per - 1.6}`}
                              strokeDashoffset={-cabeza}
                            />
                          </svg>
                        )
                      })()}
                    <span className="monitor-render-pct mono">{pctProg}%</span>
                  </div>
                )}
              </div>
            </div>
          </div>
          {distintas.length > 0 && <AvisoGuion key={estado.fin} escenas={distintas} altoMonitor={tamMonitor.h} />}
          <div className="transporte">
            <button
              className="transporte-play"
              disabled={!prog.length}
              title="Reproducir o pausar (clic en el video)"
              onClick={reproduciendo ? parar : () => empezar(termino ? 0 : posV)}
            >
              <Icono de={reproduciendo ? 'pausa' : 'play'} />
            </button>
            <div className="rec-progreso" title="Ir a este segundo" onClick={irAlProgreso}>
              <div ref={barra} />
            </div>
            <span className="transporte-reloj mono small">
              {mmss(posV, true)}
              <span className="rec-reloj-total"> / {mmss(durV, true)}</span>
            </span>
            {props.vistaSelector}
            <span className="spacer" />
            {datos.exportNegado && !(estadoTxt || error) && (
              <span className="small rec-estado rec-negado" title={datos.exportNegado}>
                {datos.exportNegado}
              </span>
            )}
            {(estadoTxt || error || log) && (
              <span
                className={`small ${estado.estado === 'error' || error ? 'bad' : 'muted'} rec-estado`}
                title={log || error}
              >
                {corriendo && (
                  <span className="rec-rearmar-prog" aria-hidden="true">
                    <span style={{ width: `${pctProg}%` }} />
                  </span>
                )}
                <span className="rec-estado-txt" title={error || estado.motivo || estado.salidaAudio || estadoTxt}>
                  {error || (corriendo ? `${pctProg} % · ${estadoTxt}` : estadoTxt)}
                </span>
              </span>
            )}
            {restaTxt && (
              <span className="small muted mono rec-resta" title="Según la velocidad medida hasta ahora">
                {restaTxt}
              </span>
            )}
            {props.estadoGuardado === 'error' ? (
              <button
                type="button"
                className="rec-guardado error"
                title={props.errorGuardado || 'Error al autoguardar · clic para reintentar'}
                onClick={() => void props.onGuardarAhora()}
              >
                Error · Reintentar
              </button>
            ) : (
              <span
                className={`rec-guardado ${props.estadoGuardado}`}
                title={
                  props.estadoGuardado === 'guardando'
                    ? 'Guardando recortes.json automáticamente…'
                    : props.estadoGuardado === 'pendiente'
                      ? 'Cambios pendientes de autoguardado (clic para guardar ya)'
                      : 'Todos los cambios guardados en recortes.json'
                }
                role={props.estadoGuardado === 'pendiente' ? 'button' : undefined}
                onClick={props.estadoGuardado === 'pendiente' ? () => void props.onGuardarAhora() : undefined}
                style={props.estadoGuardado === 'pendiente' ? { cursor: 'pointer' } : undefined}
              >
                {props.estadoGuardado === 'guardando' && <span className="btn-spinner" aria-hidden="true" />}
                {props.estadoGuardado === 'guardado' && <Icono de="palomita" />}
                <span className="rec-guardado-txt">
                  {props.estadoGuardado === 'guardando'
                    ? 'Guardando…'
                    : props.estadoGuardado === 'pendiente'
                      ? 'Sin guardar'
                      : 'Guardado'}
                </span>
              </span>
            )}
            <div className="rec-export-wrap">
              <button
                type="button"
                className={`ghost small${exportAbierto ? ' activa' : ''}`}
                title="Ajustar preset de exportación (formato, resolución, fps, bitrate, codec, audio)"
                onClick={() => setExportAbierto((v) => !v)}
              >
                {props.exportar?.resolucion === '4k' ? '4K' : (props.exportar?.resolucion ?? '1080p')} ·{' '}
                {props.exportar?.fps ?? 30}fps{props.exportar?.codec === 'hevc' ? ' · HEVC' : ''}
              </button>
            </div>
            <button
              className="primary small rec-accion"
              disabled={!!ocupado || corriendo || !!datos.exportNegado || vacia}
              title={
                datos.exportNegado ??
                (vacia
                  ? 'La línea de tiempo está vacía: añade un video, una foto o música'
                  : 'Elegir formato, calidad y exportar el video o solo su audio')
              }
              onClick={() => abrirExport()}
            >
              {ocupado === 'rearmar' && <span className="btn-spinner" aria-hidden="true" />}
              {corriendo ? `Exportando ${pctProg}%` : 'Exportar'}
            </button>
            {/* «Cancelar», el último: al irse no corre otro botón bajo el puntero (y su tooltip no tapa el reloj). */}
            {corriendo && (
              <button
                type="button"
                className="ghost small rec-cancelar"
                disabled={cancelando}
                title="Parar el export: lo exportado antes queda como estaba"
                onClick={() => void cancelarExport()}
              >
                {cancelando && <span className="btn-spinner" aria-hidden="true" />}
                Cancelar
              </button>
            )}
          </div>
        </div>
        {props.inspector && (
          <aside className="rec-inspector" aria-label="Inspector de propiedades">
            {props.inspector}
          </aside>
        )}
      </div>
      {exportAbierto && (
        <div className="modal-backdrop" onClick={() => !corriendo && setExportAbierto(false)}>
          <div
            className="modal rec-export-modal"
            role="dialog"
            aria-modal="true"
            aria-label={audioElegido ? 'Exportar audio' : 'Exportar'}
            onClick={(e) => e.stopPropagation()}
          >
            <h2>{audioElegido ? 'Exportar audio' : 'Exportar'}</h2>
            <div className="rec-export-campos">
              {audioElegido ? (
                <p className="small muted">
                  «{audioElegido.nombre}» solo, como suena en la línea: su recorte, su volumen y sus fundidos, sin
                  cambiar su nivel.
                </p>
              ) : (
                <div className="rec-campo">
                  <span className="muted">Qué exportar</span>
                  <div className="rec-pills">
                    <button
                      type="button"
                      className={`rec-pill${soloAudio ? '' : ' activa'}`}
                      onClick={() => setSoloAudio(false)}
                      title="El video con su audio, en MP4"
                    >
                      Video MP4
                    </button>
                    <button
                      type="button"
                      className={`rec-pill${soloAudio ? ' activa' : ''}`}
                      onClick={() => setSoloAudio(true)}
                      title="Solo la mezcla de audio, sin video"
                    >
                      Solo audio
                    </button>
                  </div>
                </div>
              )}
              {soloAudio ? (
                <>
                  <div className="rec-campo">
                    <span className="muted">Formato</span>
                    <div className="rec-pills">
                      {(
                        [
                          ['wav', 'WAV · sin pérdida', 'Sin comprimir: para seguir editándolo'],
                          ['m4a', 'M4A · ligero', 'AAC, el audio del MP4: para enviarlo o publicarlo']
                        ] as const
                      ).map(([f, l, t]) => (
                        <button
                          key={f}
                          type="button"
                          className={`rec-pill${formatoAudio === f ? ' activa' : ''}`}
                          onClick={() => elegirFormatoAudio(f)}
                          title={t}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                  {!audioElegido && (
                    <p className="small muted">La mezcla entera, a −14 LUFS como el MP4, en la carpeta del video.</p>
                  )}
                </>
              ) : (
                <>
                  <div className="rec-campo">
                    <span className="muted">Forma del video</span>
                    <div className="rec-pills rec-pills-formato">
                      {[
                        { v: 'vertical' as const, nombre: 'Vertical', uso: 'TikTok · Reels · Shorts', w: 9, h: 16 },
                        { v: 'horizontal' as const, nombre: 'Horizontal', uso: 'YouTube', w: 16, h: 9 },
                        { v: 'cuadrado' as const, nombre: 'Cuadrado', uso: 'Posts', w: 1, h: 1 }
                      ].map((f) => (
                        <button
                          key={f.v}
                          type="button"
                          className={`rec-pill rec-pill-formato${(props.formato ?? 'vertical') === f.v ? ' activa' : ''}`}
                          onClick={() => props.onCambiarFormato?.(f.v)}
                        >
                          <span className="rec-forma" style={{ aspectRatio: `${f.w} / ${f.h}` }} aria-hidden="true" />
                          <span className="rec-forma-txt">
                            <b>{f.nombre}</b>
                            <i>{f.uso}</i>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="rec-campo">
                    <span className="muted">Calidad</span>
                    <div className="rec-pills">
                      {(
                        [
                          ['720p', '720p · ligera'],
                          ['1080p', '1080p · nítida'],
                          ['1440p', '1440p · muy nítida'],
                          ['4k', '4K · máxima']
                        ] as const
                      ).map(([r, l]) => (
                        <button
                          key={r}
                          type="button"
                          className={`rec-pill${(props.exportar?.resolucion ?? '1080p') === r ? ' activa' : ''}`}
                          onClick={() => props.onCambiarExport?.({ ...props.exportar, resolucion: r })}
                          title={
                            r === '720p'
                              ? 'Para WhatsApp y archivos ligeros'
                              : r === '1440p'
                                ? 'Entre Full HD y 4K'
                                : r === '4k'
                                  ? 'El doble de 1080p: archivos grandes'
                                  : 'El estándar para TikTok, Reels y YouTube'
                          }
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="rec-campo">
                    <span className="muted">Suavidad</span>
                    <div className="rec-pills">
                      {([24, 30, 60] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          className={`rec-pill${(props.exportar?.fps ?? 30) === f ? ' activa' : ''}`}
                          onClick={() => props.onCambiarExport?.({ ...props.exportar, fps: f })}
                          title="Fotogramas por segundo: más número = movimiento más suave"
                        >
                          {f} fps
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="rec-campo">
                    <span className="muted">Peso del archivo</span>
                    <div className="rec-pills">
                      {(
                        [
                          ['auto', 'Automático'],
                          ['alta', 'Alta'],
                          ['media', 'Media'],
                          ['ligera', 'Baja']
                        ] as const
                      ).map(([b, l]) => (
                        <button
                          key={b}
                          type="button"
                          className={`rec-pill${(props.exportar?.bitrate ?? 'auto') === b ? ' activa' : ''}`}
                          onClick={() => props.onCambiarExport?.({ ...props.exportar, bitrate: b })}
                          title={
                            b === 'auto'
                              ? 'Hermit elige la mejor calidad para tu video'
                              : b === 'alta'
                                ? 'Máxima calidad: archivo más pesado'
                                : b === 'media'
                                  ? 'Equilibrio entre calidad y peso'
                                  : 'Archivo pequeño: algo menos de nitidez'
                          }
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="rec-campo">
                    <span className="muted">Compatibilidad</span>
                    <div className="rec-pills">
                      {(
                        [
                          ['h264', 'Universal'],
                          ['hevc', 'Liviano']
                        ] as const
                      ).map(([c, l]) => (
                        <button
                          key={c}
                          type="button"
                          className={`rec-pill${(props.exportar?.codec ?? 'h264') === c ? ' activa' : ''}`}
                          onClick={() => props.onCambiarExport?.({ ...props.exportar, codec: c })}
                          title={
                            c === 'hevc'
                              ? 'HEVC (H.265): ~40% menos peso, ideal para archivar o enviar'
                              : 'H.264: se abre en cualquier teléfono, TV o editor'
                          }
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              {(!soloAudio || formatoAudio === 'm4a') && (
                <div className="rec-campo">
                  <span className="muted">Calidad de audio</span>
                  <div className="rec-pills">
                    {(
                      [
                        ['128k', 'Estándar'],
                        ['192k', 'Buena'],
                        ['256k', 'Alta'],
                        ['320k', 'Máxima']
                      ] as const
                    ).map(([a, l]) => (
                      <button
                        key={a}
                        type="button"
                        className={`rec-pill${(props.exportar?.audioBitrate ?? '192k') === a ? ' activa' : ''}`}
                        onClick={() => props.onCambiarExport?.({ ...props.exportar, audioBitrate: a })}
                        title={`${a} de bitrate: más número = audio más fiel`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {datos.exportNegado && <p className="small warn">{datos.exportNegado}</p>}
            <div className="modal-actions">
              <button type="button" className="ghost" disabled={corriendo} onClick={() => setExportAbierto(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="primary"
                disabled={!!ocupado || corriendo || !!datos.exportNegado}
                title={datos.exportNegado}
                onClick={() => {
                  setExportAbierto(false)
                  void rearmar()
                }}
              >
                {ocupado === 'rearmar' && <span className="btn-spinner" aria-hidden="true" />}
                {soloAudio ? `Exportar ${formatoAudio.toUpperCase()} ahora` : 'Exportar MP4 ahora'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
