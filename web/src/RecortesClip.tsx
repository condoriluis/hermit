import { Fragment, type ReactNode, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { mensaje } from '../../shared/errores.ts'
import type { Clip } from './LineaDeTiempo'
import type { EfectoEncima } from '../../shared/efectos'
import { CapaEfectos } from './EfectosEncima'
import { medidaDeLienzo } from './efectos-encima'
import { CapaImagenes, MandosImagen, type PropsEncima } from './ImagenesEncima'
import { Icono } from './Iconos'
import { clamp, dos, mmss } from '../../shared/formato'
import { crearReloj, type MonitorDeVideo, type Reloj, useTiempo } from './Monitor'
import { moverBarra } from './barra-progreso'
import { api, bajarArchivo, ErrorApi } from './api'
import { guardarEdicion, rechazoVisto, useEstadoEdicion } from './edicion'
import { emitir, escuchar } from './senales'
import {
  ajusteDeClip,
  apilarUnion,
  arrancar,
  conFondo,
  cuadroEn,
  type EstadoMotor,
  encuadre,
  esEntera,
  estadoInicial,
  gananciaPropia,
  type Entorno,
  huellasDe,
  largoConImagenes,
  type Lienzo,
  localOutDe,
  MascaraDisolver,
  type MedidaFuente,
  lineaVacia,
  mezcla,
  paso,
  ponerFuente,
  type AudioDeLinea,
  audiosDeVoz,
  audiosSinLineasMudas,
  nombreDeClip,
  programaDe,
  recorteDelExport,
  reponer,
  type SegProg,
  segundoDe,
  solo,
  sonidoExtra,
  suenaSuVideo,
  transformDe,
  type UnionCompuesta,
  verEnPausa,
  vozAlRecorrer
} from './reproduccion-clips'
import { type BloqueReves, bloquesReves, ReproductorReves } from './sonido-reves'
import { toast } from './Toast'
import './Recortes.css'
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
  avisoDeEscenas,
  calcularPosiciones,
  COLOR_CAJA_DEFECTO,
  COLOR_FONDO_PILL_DEFECTO,
  COLOR_TEXTO_DEFECTO,
  exportSrt,
  FILTROS_VISUALES,
  gananciaAlFinal,
  type ImagenEncima,
  normalizarImagenes,
  fuenteEn,
  interpolarTransform,
  type LadoTransicion,
  lineasDeVoz,
  numeroDeEscena,
  parseSrt,
  PLANTILLAS_SUB,
  rangosDeVoz,
  repartirPalabras,
  segmentarSubtitulos,
  SIGMA_TRANSICION,
  sumaQuita,
  TRANSICIONES_MENU,
  TRANSICIONES_UI,
  trocearSubtitulos,
  velocidadDe,
  videoQueNombra,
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
import { type Donde, params, urlPieza } from './archivos'
import { videoPedido } from './biblioteca-imagenes'
import { fuentesDelDoc } from '../../shared/recortes-acciones'
import { type EdicionConFuentes, juntarEdiciones } from '../../shared/recortes-juntar'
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
import { recordar } from './recordado'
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

export type VideoDelProyecto = { nombre: string; ruta: string; t: number }
export type DatosRecortes = {
  proyecto: string
  /** La marca de lo guardado que se leyó: vuelve con el siguiente guardado (issue 361). */
  huella?: string
  modo?: 'clips' | 'post'
  clips: ClipRecorte[]
  copias?: Record<string, AjusteClip>
  estado: Estado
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
  if (!monitor?.clientWidth || !monitor.clientHeight) return null
  const marco = { ancho: monitor.clientWidth, alto: monitor.clientHeight }
  const { ancho: w, alto: h } = medidaDeLienzo(marco, { ancho: W, alto: H }, window.devicePixelRatio || 1)
  return { w, h }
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

/** Lo guardado de la línea de tiempo (`recortes.json`) y de quién es. La edición a mano la lleva `edicion.ts`. */
type GuardadoLinea = {
  donde: Donde
  estadoGuardado: EstadoGuardado
  errorGuardado?: string
  onGuardarAhora: () => Promise<boolean>
}

/** Guarda ya lo que falte de las dos: la línea de tiempo y la edición a mano. `false` si algo no quedó guardado. */
async function guardarTodo({ donde, estadoGuardado, onGuardarAhora }: GuardadoLinea): Promise<boolean> {
  const linea = estadoGuardado === 'guardado' || (await onGuardarAhora())
  return (await guardarEdicion(donde.sesion)) && linea
}

/** De peor a mejor. */
const ESTADOS: EstadoGuardado[] = ['error', 'pendiente', 'guardando', 'guardado']

/** La píldora del autoguardado: lo peor de la línea de tiempo y la edición a mano. Esta la oye ella, sin el monitor. */
function PildoraGuardado(linea: GuardadoLinea) {
  const edicion = useEstadoEdicion(linea.donde.sesion)
  const estado = ESTADOS.find((e) => e === linea.estadoGuardado || e === edicion.estado)
  const motivo = linea.errorGuardado || edicion.fallo
  // Un cambio que el servidor no aceptó ya se quitó: no hay qué reintentar, solo el motivo, hasta que se vea.
  if (estado !== 'error' && edicion.rechazo)
    return (
      <button
        type="button"
        className="rec-guardado error"
        title={edicion.rechazo}
        onClick={() => {
          toast.error('Un cambio no se guardó', { descripcion: edicion.rechazo, duracion: 8000 })
          rechazoVisto(linea.donde.sesion)
        }}
      >
        <Icono de="alerta" />
        <span className="rec-guardado-txt">No se guardó · Ver</span>
      </button>
    )
  return estado === 'error' ? (
    <button
      type="button"
      className="rec-guardado error"
      title={motivo || 'Error al autoguardar · clic para reintentar'}
      onClick={() => void guardarTodo(linea)}
    >
      <Icono de="alerta" />
      <span className="rec-guardado-txt">Error · Reintentar</span>
    </button>
  ) : (
    <span
      className={`rec-guardado ${estado}`}
      title={
        estado === 'guardando'
          ? 'Guardando recortes.json automáticamente…'
          : estado === 'pendiente'
            ? 'Cambios pendientes de autoguardado (clic para guardar ya)'
            : 'Todos los cambios guardados en recortes.json'
      }
      role={estado === 'pendiente' ? 'button' : undefined}
      onClick={estado === 'pendiente' ? () => void guardarTodo(linea) : undefined}
      style={estado === 'pendiente' ? { cursor: 'pointer' } : undefined}
    >
      {estado === 'guardando' && <span className="btn-spinner" aria-hidden="true" />}
      {estado === 'guardado' && <Icono de="palomita" />}
      {estado === 'pendiente' && <Icono de="lapiz" />}
      <span className="rec-guardado-txt">
        {estado === 'guardando' ? 'Guardando…' : estado === 'pendiente' ? 'Sin guardar' : 'Guardado'}
      </span>
    </span>
  )
}

/**
 * Lo que se ve en el segundo de `reloj`: es lo único que se vuelve a dibujar cuando cambia. Con `useTiempo`, y no con
 * estado como la línea fantasma: el segundo ya cambia una vez por cuadro, y así las capas salen en el mismo que el video.
 */
function AlTiempo({ reloj, children }: { reloj: Reloj; children: (t: number) => ReactNode }) {
  return children(useTiempo(reloj))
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
  /** Las imágenes encima del video y cómo se cambian (Spec 15.J2). */
  encima: PropsEncima
  efectos: EfectoEncima[]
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
  /** El segundo de la vista previa de clips, fuera del estado: sonando, el monitor no se vuelve a dibujar. */
  const [pos] = useState(crearReloj)
  const va = useRef<HTMLVideoElement>(null)
  const vb = useRef<HTMLVideoElement>(null)
  /** El lienzo de cada video, para lo que xfade pinta píxel a píxel (`dissolve`, `pixelize`): ver `pintarLienzo`. */
  const la = useRef<HTMLCanvasElement>(null)
  const lb = useRef<HTMLCanvasElement>(null)
  /** La capa de imagen de cada video: una foto de la pista principal se ve aquí, con la imagen que el motor le da a su
   *  video (que se queda quieto y escondido debajo). Ver `ponerFoto` y `espejo`. */
  const ia = useRef<HTMLImageElement>(null)
  const ib = useRef<HTMLImageElement>(null)
  /** El lienzo de la unión, para las transiciones que `unir.py` arma aparte: ver `pintarUnion`. */
  const lu = useRef<HTMLCanvasElement>(null)
  /** La máscara de `dissolve` del tamaño del lienzo, armada antes de la primera unión, el mosaico de `pixelize`, y los
   *  cuadros de cada lado de una unión y de los dos juntos (`pintarUnion`). */
  const lienzos = useRef({
    mascara: null as MascaraDisolver | null,
    mosaico: null as HTMLCanvasElement | null,
    lados: [] as HTMLCanvasElement[]
  })
  /** El tramo que enseña cada video: los lienzos pintan su recorte (`crop`). */
  const recortes = useRef(new WeakMap<HTMLMediaElement, SegProg>())
  /** El tamaño del video exportado (`unir.py`): la rejilla de los píxeles de xfade. */
  const tamExport = useRef({ w: 1080, h: 1920 })
  /** Dónde va la reproducción (`reproduccion-clips.ts`). */
  const eng = useRef<EstadoMotor>(estadoInicial())
  const raf = useRef(0)
  const barra = useRef<HTMLDivElement>(null)
  /** El segundo al que va cada video del cuadro en pausa (si aún carga su archivo, va al último pedido) y qué cuadro se
   *  pidió el último: el de una unión se pinta cuando sus dos videos llegan, si nadie pidió otro. */
  const destino = useRef(new WeakMap<HTMLVideoElement, number>())
  const pedido = useRef(0)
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
  // Lo que va al revés (un clip, su voz o su pista separada) suena aparte (`sonido-reves.ts`).
  const { audiosPrevia, bloquesAlReves } = useMemo((): {
    audiosPrevia: AudioDeLinea[]
    bloquesAlReves: BloqueReves[]
  } => {
    const p = calcularPosiciones(datos.clips, ajustes, props.orden)
    const lineas = lineasDeVoz(p, ajustes, props.voces, datos.vozEnMp4, props.audios)
    const audios = audiosSinLineasMudas(props.audios ?? [], datos.clips, lineas)
    const bloquesAlReves = bloquesReves(p, ajustes, lineas, audios)
    const haciaDelante = audios.filter((a) => !a.reversa)
    if (!props.voces) return { audiosPrevia: haciaDelante, bloquesAlReves }
    const enlazada = audiosDeVoz(p, ajustes, datos.clips, lineas)
    return { audiosPrevia: [...haciaDelante, ...enlazada], bloquesAlReves }
  }, [datos.clips, datos.vozEnMp4, ajustes, props.orden, props.voces, props.audios])
  const audiosRef = useRef<AudioDeLinea[]>([])
  audiosRef.current = audiosPrevia
  const bloquesRevesRef = useRef<BloqueReves[]>([])
  bloquesRevesRef.current = props.audioSilenciadoGlobal ? [] : bloquesAlReves
  const reves = useRef<ReproductorReves>(null)
  const dondeRef = useRef(props.donde)
  dondeRef.current = props.donde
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
  // vista Motor, conducida por el mismo reloj y el mismo postMessage. `relojV`/`reproduciendo`/`durV` son su estado;
  // en el resto de proyectos (clips) la previa es el montaje de videos de siempre.
  const mo = props.motor
  const enVivo = !!mo && !!mo.motor && datos.modo === 'post' && mo.modo === 'vivo' && !!mo.url
  const relojV = enVivo ? mo.reloj : pos
  const reproduciendo = enVivo ? !!mo?.playing : sonando
  // Sonando, las imágenes y los efectos van a cada cuadro con el cabezal; `pos` cambia en uno de cada tres.
  const relojCapas = reproduciendo && mo ? mo.reloj : relojV
  const silencioPrevio = useRef<boolean | null>(null)

  function rutaAbs(src: string): string {
    if (/^[a-zA-Z]:[\\/]|^\//.test(src)) return src
    return `${datos.proyecto.replace(/[\\/]+$/, '')}/${src.replace(/^[\\/]+/, '')}`
  }

  /** De dónde suena una pista: el archivo que lee el export (`videoQueNombra`), con su fecha si es el de un video. */
  function urlDeAudio(src: string): string {
    const ruta = rutaAbs(src)
    const video = videoQueNombra(ruta, clipsRef.current)
    return video ? urlPieza(video.ruta, { t: video.mtime ?? 0 }) : urlPieza(ruta)
  }

  /** El `AudioContext` del monitor, en marcha; `null` donde no lo hay. */
  function contexto(): AudioContext | null {
    const AC =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    const ctx = (audioCtxRef.current ??= new AC())
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    return ctx
  }

  /** El sonido de los clips al revés, si hay alguno (o lo había: tiene que callar) y dónde sonar. */
  function conReves(hacer: (r: ReproductorReves, ctx: AudioContext, bloques: BloqueReves[]) => void) {
    const bloques = bloquesRevesRef.current
    const ctx = bloques.length || reves.current ? contexto() : null
    if (!ctx) return
    reves.current ??= new ReproductorReves(async (b, signal) => {
      const q = new URLSearchParams({
        src: b.src,
        desde: String(b.desde),
        hasta: String(b.hasta),
        velocidad: String(b.velocidad)
      })
      return bajarArchivo(`/api/recortes/reves?${params(dondeRef.current)}&${q}`, 'buffer', { signal })
    })
    hacer(reves.current, ctx, bloques)
  }

  function setMediaGain(media: HTMLMediaElement, gain: number) {
    const g = clamp(gain, 0, 2)
    try {
      const ctx = contexto()
      if (ctx) {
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

  function gananciaClipEn(seg: SegProg, localT: number): number {
    if (silencioGlobalRef.current) return 0
    // Una escena con voz generada suena por su MP4 de voz (`audiosDeVoz`), no por su video.
    if (!suenaSuVideo(clipsRef.current.find((c) => c.nombre === seg.clipNombre))) return 0
    return gananciaPropia(seg, ajustesRef.current[seg.clipNombre], localT)
  }

  /** Todo lo que suena por fuera de los dos videos. */
  function pararExtras() {
    reves.current?.parar()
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
      const url = urlDeAudio(a.src)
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
  const pista = useMemo<SegProg[]>(
    () =>
      programaDe(
        posiciones(datos.clips, ajustes, undefined, props.orden),
        ajustes,
        (c) => proxies[c.ruta] ?? urlPieza(c.ruta, { t: c.mtime ?? 0 }),
        props.exportar?.fps
      ),
    [datos.clips, ajustes, props.orden, proxies, props.exportar?.fps]
  )
  // Con imágenes y sin pista principal, el fondo negro que arma el export da el reloj para verlas.
  const { imagenes } = props.encima
  const { audios, textos, subtitulos } = props
  const largoSinPista = largoConImagenes(0, { audios, textos, subtitulos, imagenes })
  const prog = useMemo(() => conFondo(pista, largoSinPista), [pista, largoSinPista])
  const progRef = useRef(prog)
  progRef.current = prog
  // Con la línea vacía (el proyecto que se arma a mano, recién creado) no hay nada que exportar.
  const vacia = lineaVacia(prog, props.audios ?? [], props.textos ?? [], imagenes)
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
  const salidasRef = useRef(salidas)
  salidasRef.current = salidas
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
    v: HTMLVideoElement,
    seg: SegProg | undefined,
    localOut: number,
    multOpacidad = 1,
    extraTransform = ''
  ) {
    if (!seg || ocultoRef.current) {
      v.style.opacity = '0'
      v.style.transform = extraTransform
      v.style.filter = ''
      return
    }
    const tf = transformDe(seg, localOut)
    verRecorte(v, seg)
    v.style.filter = filtroCss(tf, seg.color?.filtro)
    const trKf = `translate(${(tf.x * 100).toFixed(2)}%, ${(tf.y * 100).toFixed(2)}%) scale(${tf.escala.toFixed(3)}) rotate(${tf.rotacion.toFixed(1)}deg)`
    // La transición va por fuera de los keyframes, como en el export: mueve el cuadro ya transformado.
    v.style.transform = extraTransform ? `${extraTransform} ${trKf}` : trKf
    v.style.opacity = String(clamp(tf.opacidad * multOpacidad, 0, 1))
  }

  /** Lo que mide la fuente del tramo `seg`, si `v` ya la enseña. Con un proxy, nada: redondear en sus píxeles se aparta más
   *  que la fracción exacta, que se queda a menos de 2 px de la fuente (en el proxy, casi siempre menos de uno). */
  function medidaDe(v: HTMLVideoElement, seg: SegProg): MedidaFuente | undefined {
    const m = seg.imagen ? fotoDe(v) : v
    if (!m || m.getAttribute('src') !== seg.src || seg.src.includes('/api/recortes/proxy?')) return undefined
    const [w, h] = m instanceof HTMLVideoElement ? [m.videoWidth, m.videoHeight] : [m.naturalWidth, m.naturalHeight]
    return w && h ? { w, h, entera: !!seg.imagen && esEntera(seg.src) } : undefined
  }

  /** El recorte del clip, como en el export: el pedazo de la fuente que llena el cuadro (`object-fit: cover` sobre él),
   *  en los píxeles que toma FFmpeg. */
  function verRecorte(v: HTMLVideoElement, seg: SegProg) {
    recortes.current.set(v, seg)
    const c = recorteDelExport(seg.crop, medidaDe(v, seg))
    const pct = (n: number) => `${(Math.max(0, n) * 100).toFixed(4)}%`
    const caja = c ? `inset(${pct(c.y)} ${pct(1 - c.x - c.w)} ${pct(1 - c.y - c.h)} ${pct(c.x)})` : ''
    v.style.setProperty('object-view-box', caja)
  }

  /** El color de un clip en un cuadro (sus valores y su filtro) como `filter` de CSS, también el de un lienzo. */
  function filtroCss(tf: ReturnType<typeof transformDe>, fx: string | undefined): string {
    const filtrosCss: string[] = []
    if (Math.abs(tf.brillo) >= 0.005) filtrosCss.push(`brightness(${(1 + tf.brillo).toFixed(3)})`)
    if (Math.abs(tf.contraste - 1) >= 0.005) filtrosCss.push(`contrast(${tf.contraste.toFixed(3)})`)
    if (Math.abs(tf.saturacion - 1) >= 0.005) filtrosCss.push(`saturate(${tf.saturacion.toFixed(3)})`)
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
    return filtrosCss.join(' ')
  }

  /** Lo que se ve de `v` (su foto o su video) y su pedazo que llena un cuadro de `w`×`h`; `null` sin datos aún. */
  function imagenDe(v: HTMLVideoElement, w: number, h: number) {
    const foto = fotoDe(v)
    const [vw, vh] = foto ? [foto.naturalWidth, foto.naturalHeight] : [v.videoWidth, v.videoHeight]
    if (!vw || !vh) return null
    const fuente: CanvasImageSource = foto ?? v
    const seg = recortes.current.get(v)
    return { fuente, pedazo: encuadre(vw, vh, w, h, seg?.crop, seg && medidaDe(v, seg)) }
  }

  /**
   * Lo que xfade pinta píxel a píxel y con opacidades no sale: el video se ve por su lienzo, que toma la imagen que le
   * dio `aplicarVisual` (opacidad, transformación, encuadre, color y orden), mientras el video sigue sonando detrás,
   * transparente. En `pixelize`, su mosaico: cada cuadro con el color de su centro, como xfade (se reduce sin suavizar
   * y se vuelve a agrandar). En `dissolve`, lo que entra solo en los píxeles que ya pasaron (`MascaraDisolver`).
   */
  function pintarLienzo(v: HTMLVideoElement, efecto: Lienzo | null) {
    const c = v === va.current ? la.current : lb.current
    if (!c) return
    if (!efecto) {
      if (!c.hidden) c.hidden = true
      return
    }
    for (const k of ['opacity', 'transform', 'filter', 'zIndex'] as const) c.style[k] = v.style[k]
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
    const im = imagenDe(v, w, h)
    if (!im) return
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
      mc.drawImage(im.fuente, ...im.pedazo, 0, 0, w, h)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(m, 0, 0, nx, ny, 0, 0, nx * lado, ny * lado)
    } else {
      const ms = mascaraDe(lienzos.current, w, h, tamExport.current.w, tamExport.current.h)
      ms.hasta(efecto.disolver)
      ctx.putImageData(new ImageData(ms.alfa, w, h), 0, 0)
      ctx.globalCompositeOperation = 'source-in'
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(im.fuente, ...im.pedazo, 0, 0, w, h)
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  /** El lienzo de la unión, del tamaño del monitor y listo para pintar; `null` si no se ve el video. */
  function lienzoUnion() {
    const c = lu.current
    const tam = ocultoRef.current ? null : tamLienzo(refMonitor.current, tamExport.current.w, tamExport.current.h)
    if (!c || !tam) return null
    if (c.width !== tam.w || c.height !== tam.h) {
      c.width = tam.w
      c.height = tam.h
    }
    return c.getContext('2d')
  }

  /**
   * Deja lo que se ve ahora en el lienzo de la unión, encima de los dos videos, mientras cargan los de otra: `mezcla` lo
   * cambia por ella (o lo quita) cuando ya están los dos. Sin esto, al cambiar de archivo se veía el negro o un solo lado.
   * Dice si quedó puesto.
   */
  function retener() {
    const c = lu.current
    const [a, b] = [va.current, vb.current]
    if (!c || !a || !b || !refMonitor.current) return false
    // Si ya se ve una unión en él, ese es el cuadro.
    if (!c.hidden) return true
    // Una máscara (`circle*`, `radial`) no se puede copiar: ahí se espera como antes.
    if (a.style.maskImage || b.style.maskImage) return false
    const ctx = lienzoUnion()
    if (!ctx) return false
    const { width: w, height: h } = c
    ctx.fillStyle = getComputedStyle(refMonitor.current).backgroundColor
    ctx.fillRect(0, 0, w, h)
    const z = (v: HTMLVideoElement) => Number(v.style.zIndex) || 0
    for (const v of z(a) > z(b) ? [b, a] : [a, b]) {
      const l = v === a ? la.current : lb.current
      // Con su lienzo a la vista (`dissolve`, `pixelize`), el video va transparente: la imagen es la de él.
      const capa = l && !l.hidden ? l : v
      const im = capa === v ? imagenDe(v, w, h) : null
      if (capa === v && !im) continue
      // La transformación, en px de pantalla y desde el centro del monitor.
      const m = new DOMMatrix(getComputedStyle(capa).transform)
      const k = w / refMonitor.current.clientWidth
      ctx.save()
      ctx.translate(w / 2 + m.e * k, h / 2 + m.f * k)
      ctx.transform(m.a, m.b, m.c, m.d, 0, 0)
      ctx.translate(-w / 2, -h / 2)
      ctx.globalAlpha = Number(capa.style.opacity || 1)
      ctx.filter = capa.style.filter || 'none'
      if (im) ctx.drawImage(im.fuente, ...im.pedazo, 0, 0, w, h)
      else ctx.drawImage(capa, 0, 0, w, h)
      ctx.restore()
    }
    c.hidden = false
    return true
  }

  /**
   * El cuadro entero de una transición nueva, como lo arma `ventana_transicion` de `unir.py`: cada lado, su cuadro ya
   * hecho (su encuadre, su color y sus keyframes, sobre negro) en un lienzo aparte; luego los dos, movidos, desenfocados
   * y fundidos con los números del export (`cuadroTransicion`). Los lienzos de los lados llevan alrededor un margen que
   * repite el borde del cuadro: ahí el desenfoque lee lo mismo que `gblur`, no transparente.
   */
  function pintarUnion(u: UnionCompuesta<HTMLVideoElement> | null) {
    const c = lu.current
    if (!c) return
    const ctx = u && lienzoUnion()
    if (!u || !ctx) {
      if (!c.hidden) c.hidden = true
      return
    }
    const { width: w, height: h } = c
    const lado = Math.min(w, h)
    const m = Math.ceil(3 * SIGMA_TRANSICION * lado)
    /** Un lienzo de trabajo del cuadro con su margen, en negro y con el origen en la esquina del cuadro. */
    const hoja = (n: number) => {
      lienzos.current.lados[n] ??= document.createElement('canvas')
      const l = lienzos.current.lados[n]
      if (l.width !== w + 2 * m || l.height !== h + 2 * m) {
        l.width = w + 2 * m
        l.height = h + 2 * m
      }
      const g = l.getContext('2d') as CanvasRenderingContext2D
      g.setTransform(1, 0, 0, 1, m, m)
      g.globalAlpha = 1
      g.filter = 'none'
      g.fillStyle = 'black'
      g.fillRect(-m, -m, w + 2 * m, h + 2 * m)
      return { l, g }
    }
    /** El borde del cuadro, repetido por todo el margen. */
    const repetirBorde = ({ l, g }: ReturnType<typeof hoja>) => {
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.globalAlpha = 1
      g.filter = 'none'
      g.imageSmoothingEnabled = false
      g.drawImage(l, m, m, 1, h, 0, m, m, h)
      g.drawImage(l, m + w - 1, m, 1, h, m + w, m, m, h)
      g.drawImage(l, 0, m, w + 2 * m, 1, 0, 0, w + 2 * m, m)
      g.drawImage(l, 0, m + h - 1, w + 2 * m, 1, 0, m + h, w + 2 * m, m)
      g.imageSmoothingEnabled = true
    }
    /** `translate() scale() rotate()` desde el centro del cuadro, como en CSS y en `perspectiva_fija`. */
    const mover = (g: CanvasRenderingContext2D, x: number, y: number, escala: number, grados: number) => {
      g.translate(w / 2 + x, h / 2 + y)
      g.scale(escala, escala)
      g.rotate((grados * Math.PI) / 180)
      g.translate(-w / 2, -h / 2)
    }
    const cuadro = (n: number, { v, seg, t }: UnionCompuesta<HTMLVideoElement>['sale']) => {
      const p = hoja(n)
      const im = seg && imagenDe(v, w, h)
      if (!im) return p
      const tf = transformDe(seg, t)
      mover(p.g, tf.x * w, tf.y * h, tf.escala, tf.rotacion)
      p.g.globalAlpha = clamp(tf.opacidad, 0, 1)
      p.g.filter = filtroCss(tf, seg.color?.filtro) || 'none'
      p.g.drawImage(im.fuente, ...im.pedazo, 0, 0, w, h)
      return p
    }
    const poner = (g: CanvasRenderingContext2D, p: ReturnType<typeof hoja>, l: LadoTransicion, peso: number) => {
      if (l.sigma > 0) repetirBorde(p)
      g.save()
      mover(g, Math.round(l.x * w), Math.round(l.y * h), l.escala, l.angulo)
      g.globalAlpha = peso
      if (l.sigma > 0) {
        g.filter = `blur(${l.sigma * lado}px)`
        g.drawImage(p.l, -m, -m)
      } else g.drawImage(p.l, m, m, w, h, 0, 0, w, h)
      g.restore()
    }
    const { sale, entra, peso, sigma } = u.cuadro
    // Latigazo desenfoca los dos ya juntos: se arman en su propia hoja.
    const junto = sigma > 0 ? hoja(2) : null
    const g = junto?.g ?? ctx
    poner(g, cuadro(0, u.sale), sale, 1)
    poner(g, cuadro(1, u.entra), entra, peso)
    if (junto) poner(ctx, junto, { x: 0, y: 0, escala: 1, angulo: 0, sigma }, 1)
    c.hidden = false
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

  /** La foto se ve como el motor deja a su video: opacidad, transformación, encuadre, color, orden y máscara. */
  function espejo() {
    for (const [v, f] of [
      [va.current, ia.current],
      [vb.current, ib.current]
    ] as const) {
      if (!v || !f || f.hidden) continue
      for (const k of ['opacity', 'transform', 'filter', 'zIndex', 'maskImage'] as const) f.style[k] = v.style[k]
      f.style.setProperty('object-view-box', v.style.getPropertyValue('object-view-box'))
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
      imagen: ponerFoto,
      tamano: { ancho: tamExport.current.w, alto: tamExport.current.h },
      componer: pintarUnion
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

  /** Pone en `v`, en pausa, el segundo `local` del tramo `seg`. Si hay que cambiar de archivo, busca al tener sus datos.
   *  `listo` avisa cuando el cuadro ya está. */
  function colocar(
    env: Entorno<HTMLVideoElement>,
    v: HTMLVideoElement,
    seg: SegProg,
    local: number,
    listo?: () => void
  ) {
    const cambia = ponerFuente(env, v, seg)
    // Con la fuente ya cargada, su recorte va en sus píxeles.
    const encuadrar = () => {
      if (recortes.current.get(v) !== seg) return
      verRecorte(v, seg)
      espejo()
    }
    if (seg.imagen) {
      const f = fotoDe(v)
      const ya = () => {
        encuadrar()
        listo?.()
      }
      if (!f || f.complete) return ya()
      return void f.decode().then(ya, ya)
    }
    destino.current.set(v, segundoDe(seg, local))
    const ir = () => {
      encuadrar()
      const t = destino.current.get(v) ?? 0
      v.pause()
      if (!v.seeking && Math.abs(v.currentTime - t) < 0.001) return listo?.()
      // Al terminar de buscar, el cuadro se pinta en el siguiente repintado de la página: ahí ya se ve.
      if (listo) v.addEventListener('seeked', () => requestAnimationFrame(() => listo()), { once: true })
      v.currentTime = t
    }
    if (cambia || v.readyState < HTMLMediaElement.HAVE_METADATA) {
      v.onloadedmetadata = () => {
        v.onloadedmetadata = null
        ir()
      }
    } else ir()
  }

  /**
   * El fotograma del segundo `t` de salida, en pausa (`cuadroEn`, lo mismo que se ve al sonar). Un tramo solo va en un
   * video y el otro se oculta; dentro de una unión van los dos y su mezcla se pinta cuando ya están (si hay que cargarlos,
   * hasta entonces se queda el cuadro de antes: `retener`). `listo` avisa cuando el cuadro ya está.
   */
  function mostrar(t: number, listo?: () => void) {
    const p = progRef.current
    // Las del programa de ahora: un recorrido que ya buscaba sigue con ellas si la unión cambió entre tanto.
    const c = cuadroEn(p, salidasRef.current, t)
    const env = motor()
    const vez = ++pedido.current
    if (!c || !env) {
      if (env) solo(env, env.a)
      return listo?.()
    }
    const seg = p[c.i]
    // El video que ya tiene el archivo del tramo no lo carga otra vez.
    const tiene = (v: HTMLVideoElement) => v.getAttribute('src') === seg.src
    const v = !tiene(env.a) && tiene(env.b) ? env.b : env.a
    eng.current.prep = ''
    if (!c.entra) {
      solo(env, v)
      reponer(env, v, 1, seg, c.local)
      colocar(env, v, seg, c.local, listo)
      espejo()
      return
    }
    const entra = v === env.a ? env.b : env.a
    const sigue = p[c.i + 1]
    const { local, pr } = c.entra
    // Si uno de los dos aún no tiene su archivo, se sigue viendo lo de ahora hasta que estén.
    const cargado = (w: HTMLVideoElement, s: SegProg) =>
      !s.imagen === !fotoDe(w) && (fotoDe(w) ?? w).getAttribute('src') === s.src
    const retenido = (!cargado(v, seg) || !cargado(entra, sigue)) && retener()
    let faltan = 2
    const ya = () => {
      if (--faltan) return
      if (vez === pedido.current) {
        apilarUnion(seg.tipo, v, entra)
        mezcla(env, v, entra, pr, seg.tipo, 0, 0, seg, sigue, c.local, local)
        // Sin lienzo propio, la unión son los dos videos, y al que era transparente el navegador lo enseña un cuadro
        // después: el de antes los tapa hasta que ese cuadro ya se dibujó.
        const l = lu.current
        if (retenido && l?.hidden) {
          l.hidden = false
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              if (vez === pedido.current) l.hidden = true
            })
          )
        }
        espejo()
      }
      listo?.()
    }
    colocar(env, v, seg, c.local, ya)
    colocar(env, entra, sigue, local, ya)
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
        pos.set(s)
        moverBarra(barra.current, s, total)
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
    const url = urlDeAudio(s.src)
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
    pedirCuadro(t)
  }
  /** El fotograma de `t`, en pausa, cuando el que se busca ahora termine. */
  function pedirCuadro(t: number) {
    const s = scrub.current
    s.t = clamp(t, 0, total)
    moverBarra(barra.current, s.t, total)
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
        pos.set(t)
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
    conReves((r, ctx, bloques) => r.seguir(ctx, bloques, t))
    moverBarra(barra.current, t, total)
    onTiempo.current?.(t)
    // El reloj se repinta unas veces por segundo, no a cada cuadro.
    if (cuadros.current++ % 3 === 0) pos.set(t)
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
    pos.set(t)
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
    const env = motor()
    if (!env) return
    // El cuadro en pausa que aún cargaba ya no hace falta: al llegar pararía el video.
    pedido.current++
    env.a.onloadedmetadata = env.b.onloadedmetadata = null
    const e = arrancar(env, p, salidas, desde, performance.now())
    if (!e) return
    eng.current = e
    espejo()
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
      toggle: () => (reproduciendo ? parar() : empezar(termino ? 0 : relojV.get())),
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
    pos.set(total)
    moverBarra(barra.current, total, total)
  }

  /** Un clic en la barra de progreso: ir a ese segundo de salida, en pausa. */
  function irAlProgreso(e: React.MouseEvent<HTMLDivElement>) {
    const elx = e.currentTarget.getBoundingClientRect()
    const f = clamp((e.clientX - elx.left) / elx.width, 0, 1)
    verFrame(f * durV)
  }

  // Si cambian los ajustes, la vista previa se para: lo que sonaba ya no es lo que se ve. Si solo cambió una unión,
  // un keyframe o el sentido, se queda en su segundo (o en el final, si el video quedó más corto) y repinta su cuadro.
  const { tramos, uniones, movimiento, sentido } = useMemo(() => huellasDe(prog), [prog])
  const tramosVistos = useRef<string>(undefined)
  useEffect(() => {
    const mismosTramos = tramosVistos.current === tramos
    tramosVistos.current = tramos
    // Sonando, el segundo del cabezal: `pos` cambia solo unas veces por segundo.
    const t = (sonando && mo ? mo.reloj : pos).get()
    if (!mismosTramos || sonando || enVivo) parar()
    if (!mismosTramos || enVivo) {
      pos.set(0)
      moverBarra(barra.current, 0, total)
      return
    }
    if (t > total) onTiempo.current?.(total)
    pedirCuadro(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tramos, uniones, movimiento, sentido])
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current)
      pararExtras()
      reves.current?.soltar()
      void audioCtxRef.current?.close().catch(() => {})
    },
    []
  )

  // En pausa ya se pide el sonido al revés que sigue al cabezal (a los 150 ms de quedarse quieto): al reproducir, suena
  // desde el primer instante.
  useEffect(() => {
    if (sonando || enVivo) return
    let id: ReturnType<typeof setTimeout> | undefined
    const pedir = () => {
      clearTimeout(id)
      id = setTimeout(() => conReves((r, ctx, bloques) => r.preparar(ctx, bloques, termino ? 0 : pos.get())), 150)
    }
    pedir()
    const dejar = pos.oir(pedir)
    return () => {
      dejar()
      clearTimeout(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termino, sonando, enVivo, bloquesAlReves])
  // Una voz regenerada deja otro sonido en el mismo archivo.
  useEffect(() => () => reves.current?.soltar(), [datos.vozEnMp4])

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
    if (!enVivo) return
    const mover = () => moverBarra(barra.current, relojV.get(), durV)
    mover()
    return relojV.oir(mover)
  }, [enVivo, relojV, durV])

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

  // Fin del video en vivo: la composición avisa `playing:false` al llegar al final. En pausa, el cabezal lo quita o lo pone.
  useEffect(() => {
    if (!enVivo) return
    if (mo?.playing) return setTermino(false)
    const mirar = () => setTermino(durV > 0 && relojV.get() >= durV - 0.15)
    mirar()
    return relojV.oir(mirar)
  }, [enVivo, mo?.playing, relojV, durV])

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
    recordar(CLAVE_FORMATO_AUDIO, f)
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
    return escuchar('recortes', (det) => {
      if (det.proyecto !== datos.proyecto || det.evento !== 'render' || !det.estado) return
      const llegado = det.estado as Estado
      setEstado((antes) => siguienteEstado(antes, llegado))
      if (det.estado.estado === 'corriendo') sondear()
      else if (det.estado.estado === 'listo') emitir('videos')
    })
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
          if (e.estado === 'listo') emitir('videos')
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
      if (!(await guardarTodo(props))) return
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
  const marco = { ancho: tamMonitor.w, alto: tamMonitor.h }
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
                onClick={reproduciendo ? parar : () => empezar(termino ? 0 : relojV.get())}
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
                          sandbox="allow-scripts allow-same-origin"
                          title="Video en vivo"
                          className={f === mo.marcos.actual ? undefined : 'monitor-nuevo'}
                        />
                      )
                  )
                ) : (
                  <>
                    <video ref={va} className="monitor-clip" playsInline preload="auto" />
                    <img ref={ia} className="monitor-foto" alt="" hidden />
                    <canvas ref={la} className="monitor-lienzo" hidden />
                    <video ref={vb} className="monitor-clip" playsInline preload="auto" style={{ opacity: 0 }} />
                    <img ref={ib} className="monitor-foto" alt="" hidden />
                    <canvas ref={lb} className="monitor-lienzo" hidden />
                    <canvas ref={lu} className="monitor-lienzo monitor-union" hidden />
                  </>
                )}
                {!props.videoOculto && tamMonitor.w > 0 && (
                  <>
                    <AlTiempo reloj={relojCapas}>
                      {(t) => <CapaImagenes {...props.encima} marco={marco} t={t} />}
                    </AlTiempo>
                    <AlTiempo reloj={relojCapas}>
                      {(t) => (
                        <CapaEfectos
                          efectos={props.efectos}
                          marco={marco}
                          video={{ ancho: anchoVideo, alto: altoVideo }}
                          fps={props.exportar?.fps ?? 30}
                          t={t}
                        />
                      )}
                    </AlTiempo>
                  </>
                )}
                {!props.videoOculto && (
                  <AlTiempo reloj={relojV}>
                    {(posV) => {
                      const segAct = prog.find((s, i) => posV >= salidas[i] && posV <= salidas[i] + s.d)
                      const localAct = segAct ? Math.max(0, posV - salidas[prog.indexOf(segAct)]) : 0
                      const tfAct = segAct ? transformDe(segAct, localAct) : null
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
                    }}
                  </AlTiempo>
                )}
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
              {!reproduciendo && !props.videoOculto && estado.estado !== 'corriendo' && tamMonitor.w > 0 && (
                <AlTiempo reloj={relojV}>
                  {(t) => (
                    <MandosImagen
                      {...props.encima}
                      marco={marco}
                      video={{ ancho: anchoVideo, alto: altoVideo }}
                      t={t}
                    />
                  )}
                </AlTiempo>
              )}
            </div>
          </div>
          {distintas.length > 0 && <AvisoGuion key={estado.fin} escenas={distintas} altoMonitor={tamMonitor.h} />}
          <div className="transporte">
            <button
              className="transporte-play"
              disabled={!prog.length}
              title="Reproducir o pausar (clic en el video)"
              onClick={reproduciendo ? parar : () => empezar(termino ? 0 : relojV.get())}
            >
              <Icono de={reproduciendo ? 'pausa' : 'play'} />
            </button>
            <div className="rec-progreso" title="Ir a este segundo" onClick={irAlProgreso}>
              <div ref={barra} />
            </div>
            <span className="transporte-reloj mono small">
              <AlTiempo reloj={relojV}>{(t) => mmss(t, true)}</AlTiempo>
              <span className="rec-reloj-total"> / {mmss(durV, true)}</span>
            </span>
            {props.vistaSelector}
            <span className="spacer" />
            {(estadoTxt || error || log) && (
              <span
                className={`small ${estado.estado === 'error' || error ? 'bad' : 'muted'} rec-estado`}
                title={error || estado.motivo || estado.salidaAudio || estadoTxt || log}
              >
                {corriendo && (
                  <span className="rec-rearmar-prog" aria-hidden="true">
                    <span style={{ width: `${pctProg}%` }} />
                  </span>
                )}
                {!corriendo && (estado.estado === 'error' || estado.estado === 'interrumpido' || error) && (
                  <Icono de="alerta" />
                )}
                <span className="rec-estado-txt">
                  {error || (corriendo ? `${pctProg} % · ${estadoTxt}` : estadoTxt)}
                </span>
              </span>
            )}
            {restaTxt && (
              <span className="small muted mono rec-resta" title="Según la velocidad medida hasta ahora">
                {restaTxt}
              </span>
            )}
            <PildoraGuardado
              donde={props.donde}
              estadoGuardado={props.estadoGuardado}
              errorGuardado={props.errorGuardado}
              onGuardarAhora={props.onGuardarAhora}
            />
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
              disabled={!!ocupado || corriendo || vacia}
              title={
                corriendo
                  ? [estadoTxt, restaTxt].filter(Boolean).join(' · ')
                  : vacia
                    ? 'La línea de tiempo está vacía: añade un video, una foto o música'
                    : 'Elegir formato, calidad y exportar el video o solo su audio'
              }
              onClick={() => abrirExport()}
            >
              {ocupado === 'rearmar' && <span className="btn-spinner" aria-hidden="true" />}
              {corriendo ? (
                <span>
                  <span className="rec-accion-txt">Exportando </span>
                  {pctProg}%
                </span>
              ) : (
                'Exportar'
              )}
            </button>
            {/* «Cancelar», el último: al irse no corre otro botón bajo el puntero (y su tooltip no tapa el reloj). */}
            {corriendo && (
              <button
                type="button"
                className="ghost small rec-cancelar"
                aria-label="Cancelar el export"
                disabled={cancelando}
                title="Parar el export: lo exportado antes queda como estaba"
                onClick={() => void cancelarExport()}
              >
                {cancelando && <span className="btn-spinner" aria-hidden="true" />}
                <Icono de="cerrar" />
                <span className="rec-cancelar-txt">Cancelar</span>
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
            <div className="modal-actions">
              <button type="button" className="ghost" disabled={corriendo} onClick={() => setExportAbierto(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="primary"
                disabled={!!ocupado || corriendo}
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
