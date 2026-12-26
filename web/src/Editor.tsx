import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { mensaje } from '../../shared/errores.ts'
import type { AgentEvent } from '../../shared/types'
import { snapTiempo, type SnapshotEdicion } from '../../shared/editor-clips'
import { type EfectoEncima, MIN_EFECTO, NOMBRES_EFECTO_AGENTE } from '../../shared/efectos'
import { api, bajarArchivo, subirArchivo } from './api'
import { pideImagenes } from './biblioteca-imagenes'
import { type Edicion, type EntradaEdicion, type FraseEdicion, SIN_LEER, type SubEdicion, useEdicion } from './edicion'
import { deshaceElCampo, destinoCabezal } from './editor-teclas'
import { eventos, useDeEventos } from './eventos'
import { ElegirImagen } from './ElegirImagen'
import { Icono } from './Iconos'
import { rico, useTextos } from './idioma'
import { buildTimeline } from './items'
import { type AudioClip, type Clip, type Editar, LineaDeTiempo, type Pista, type TextoClip } from './LineaDeTiempo'
import { type ControlMonitor, MonitorRecortes } from './RecortesClip' // videos de clips: recorte manual
import {
  type Ajuste,
  nombreUnion,
  posiciones,
  type SnapshotConFuentes,
  TRANSICIONES,
  useRecortes
} from './recortes-datos'
import {
  ajusteBase,
  ANIMACIONES_CLIP,
  ANIMACIONES_TEXTO,
  animacionesQueChocan,
  audioAlInsertar,
  calcularPosiciones,
  CURVAS_ANIM,
  capaCambiada,
  duracionAnimacion,
  duracionTransicion,
  durPista,
  FUENTES_TEXTO,
  lineasDeVoz,
  normalizarAnim,
  noCabeLaFila,
  PARAMS_TRANSICION,
  piezasDeAudio,
  repartirCarrilesAudio,
  seTapan,
  topeDeFuente,
  velocidadDe,
  vocesDelElenco,
  type DirTransicion,
  type EstadoPistaAudio,
  type MedioImportado,
  type ParamsTransicion,
  type GrupoAnimacion,
  type KeyframeTransform,
  EXT_IMAGEN,
  type ImagenEncima,
  interpolarTransform,
  largoDeAnimacion,
  MIN_IMAGEN,
  RANGOS_IMAGEN,
  TOPE_IMAGENES,
  type PistaAudio,
  type PlantillaTexto,
  type TipoFuente,
  type AjusteColor,
  COLOR_CAJA_DEFECTO,
  COLOR_FONDO_PILL_DEFECTO,
  COLOR_TEXTO_DEFECTO,
  type EstiloSubtitulo,
  exportSrt,
  FILTROS_VISUALES,
  type FiltroVisual,
  fuenteEn,
  type OverlayTexto,
  type MaterialCambiado,
  archivoDelHueco,
  leFaltan,
  parseSrt,
  PLANTILLAS_SUB,
  repartirPalabras,
  type SubtituloItem,
  sumaQuita,
  trocearSubtitulos
} from '../../shared/recortes'
import {
  type CambioAnimacion,
  type CambioTransicion,
  conAnimacion,
  conTransicion,
  conDuracion,
  duracionMaxima,
  MIN_ANIMACION,
  moverBorde,
  cortarAudioEnEdicion,
  editarCapa,
  enlazarAudioEnEdicion,
  parchearAudioEnEdicion,
  quitarAudiosEnEdicion,
  type RefAudio,
  recortarAudioEnEdicion,
  restaurarCapa,
  cambiarMaterial,
  separarAudioEnEdicion
} from '../../shared/recortes-acciones'
import {
  cuadroVideo,
  entraEnFranjaBotones,
  estiloSub,
  type IdAnimacion,
  idEstiloSub,
  letraSubtitulos,
  MEDIDAS_SUB,
  type ParamsAnim,
  tamanoTextoNuevo
} from '../../shared/subtitulos'
import { FUENTES as FUENTES_GLOBAL, fuentePorId } from '../../shared/fuentes'
import { Picker } from './Composer'
import { clamp, mmss } from '../../shared/formato'
import { type Elemento, Monitor, type PiezaMotor, type PropsDeVideo, type Reloj, useMonitor } from './Monitor'
import {
  type Elegido,
  elegidoEnEditor,
  type EscenaDelContexto,
  escenaEn,
  escenasDeClips,
  etiquetar,
  nombreElegido,
  ponerEditor,
  ponerReferencia,
  seg,
  tecladoEnElChat,
  useParteDelEstudio,
  useReferencia
} from './contexto-estudio'
import { guardarEdicion } from './edicion'
import {
  ACEPTA_IMPORTAR,
  importarArchivo,
  type Medio,
  type MedioAudio,
  type MedioEncima,
  type MedioFuente,
  type MedioImagen,
  PanelMedios,
  vaEncima
} from './PanelMedios'
import { Segmento } from './Segmento'
import { emitir, escuchar } from './senales'
import { SelectorDeVideo } from './SelectorDeVideo'
import { CampoNumero, conGestos, useAgarre } from './CamposInspector'
import { InspectorEfecto, useEfectosEncima } from './EfectosEncima'
import { conCambioEfecto, moverEfecto } from './efectos-encima'
import { type ArchivoEncima, useArchivosEncima } from './ImagenesEncima'
import {
  cambiarImagen,
  conCambio,
  duplicarImagen,
  filasDeImagenes,
  type Medida,
  moverEnLinea,
  nombreDeImagen,
  ponerEncima
} from './imagenes-encima'
import { usePortada } from './EditorPortada'
import { fundidosDeTramo } from './onda-clip'
import { revisarOndas } from './ondas'
import { type InfoPortada, PortadaClip } from './PortadaClip'
import { InspectorVoz, useRegenerarVoz } from './PistaVoz'
import {
  ajusteDeClip,
  controlesDeClip,
  formatoAlInsertar,
  fuenteAlInsertar,
  fuenteDeAudio,
  insertarEnLinea,
  largoConImagenes,
  mediosDelProyecto,
  nombreDeAudio,
  nombreDeClip
} from './reproduccion-clips'
import { useTiras } from './TiraClip'
import { textos } from './textos'
import { toast } from './Toast'
import './Editor.css'
import { type Donde, nombreDeArchivo, params, urlPieza, urlSesion } from './archivos'

/**
 * La fase Video del estudio, la misma para todos los estilos: el monitor en vivo (`Monitor.tsx`) y la línea de tiempo
 * (`LineaDeTiempo.tsx`), que se ve también en las demás fases. Las escenas salen del motor en vivo (las secuencias de
 * Remotion) o, si la card trae `editor` (El Diff), de su guion, con la miniatura de cada una; las piezas (cada texto,
 * imagen o 3D y cuándo se ve), del sondeo del motor, que vale también para un video de una sola toma. Lo que el usuario elige —un
 * elemento del cuadro, una escena o un tramo— va al chat como referencia (`Referencia.tsx`): basta con decir qué cambiar.
 */

type Beat = { id: string; say: string; v: Record<string, any> }
type Palabra = { t: string; s: number; e: number }
type Linea = {
  duracion?: number
  parrafos?: { inicio: number }[]
  beats?: { id: string; inicio: number; fin: number; palabras?: Palabra[] }[]
}
/** `formato: "vertical"`: un short de 1080x1920. */
type Guion = { formato?: string; parrafos?: { id: string; beats: Beat[] }[] }
/** Una escena del guion puesta en el tiempo. */
type Toma = Beat & { parrafo: string; inicio: number; fin: number }

/** Mientras no hay línea de tiempo, la duración de cada escena sale de contar sus palabras. */
const PALABRAS_POR_SEGUNDO = 2.6

export function Editor(props: PropsDeVideo) {
  const { sessionId, card, avance, p } = props
  const tx = useTextos('editor')
  const archivo = useCallback((ruta: string, t = 0) => urlSesion(sessionId, ruta, { t: Math.round(t) }), [sessionId])
  const pub = useCallback((ruta: string) => archivo(`public/${ruta}`), [archivo])
  const files = avance.editor ?? { cuadros: {} }
  const guion = useJson<Guion>(files.guion && archivo(files.guion.ruta, files.guion.t))
  const linea = useJson<Linea>(files.linea && archivo(files.linea.ruta, files.linea.t))
  const tomas = useMemo(() => ponerEnLinea(guion, linea), [guion, linea])

  const ref = useReferencia(sessionId)
  const al = useRef({ elegido: (_e: Elemento | null) => {}, tecla: (_c: string, _s: boolean) => {} })
  const m = useMonitor(props, { elegido: (e) => al.current.elegido(e), tecla: (c, s) => al.current.tecla(c, s) })

  // Las escenas: las del guion si el estilo lo tiene (con su miniatura), y si no, las que dice el motor. La `escena`
  // es su id cuando la plantilla lo da (edicion.json, V8): permite editar su entrada.
  const clips: Clip[] = useMemo(
    () =>
      tomas.length
        ? tomas.map((b) => {
            const cuadro = files.cuadros[b.id]
            return {
              id: b.id,
              marca: b.id,
              nombre: b.v?.tipo ?? '',
              desde: b.inicio,
              hasta: b.fin,
              title: `${b.id} · ${b.v?.tipo ?? ''}\n${b.say}\n\n${tx.clicPedir}`,
              cuadro: cuadro ? (
                <img src={archivo(cuadro.ruta, cuadro.t)} alt="" loading="lazy" />
              ) : (
                <Cuadro v={b.v} pub={pub} />
              )
            }
          })
        : m.escenas.map((e, i) => ({
            id: e.escena ?? `${i}:${e.desde}`,
            marca: String(i + 1),
            nombre: e.nombre || tx.escenaN(i + 1),
            escena: e.escena,
            desde: e.desde,
            hasta: e.hasta
          })),
    [tomas, m.escenas, files.cuadros, archivo, pub, tx]
  )

  // Las piezas, con su nombre: su texto, o el componente que las dibuja. Una capa que dura casi todo el video (el mundo,
  // los subtítulos) se llama por su componente: su texto cambia a cada rato.
  const piezas: (Clip & PiezaMotor)[] = useMemo(
    () =>
      m.piezas.map((x) => {
        const nombre = nombreDePieza(x, m.duracion)
        return {
          ...x,
          id: `${x.clave}@${x.desde}`,
          marca: '',
          nombre,
          title: `${nombre}\n${x.componentes.join(' › ')}\n${mmss(x.desde, true)} – ${mmss(x.hasta, true)}\n\n${tx.clicPedir}`
        }
      }),
    [m.piezas, m.duracion, tx]
  )
  const piezasRef = useRef(piezas)
  piezasRef.current = piezas
  const duracion = m.duracion || linea?.duracion || clips.at(-1)?.hasta || 0

  // Los videos de cualquier estilo: clips de escena (`clips/esc-*.mp4`) o el MP4 generado en `out/` (`modo: 'post'`).
  // En una carpeta con varios MP4 (issue 351), el Editor abre el que se ve en «Exportado», y los dos van siempre juntos.
  const rec = useRecortes(
    { sesion: sessionId },
    m.render?.t ?? 0,
    m.renders.length > 1 && m.render ? nombreDeArchivo(m.render.ruta) : undefined
  )
  // Un audio se pudo reemplazar en su misma ruta: lo cambió otro y el proyecto se leyó otra vez (`estado` es nuevo en cada
  // lectura), acabó un turno del agente, se deshizo uno o la persona vuelve de otra ventana. También al cerrar el Editor:
  // mientras no está, nadie avisa.
  useEffect(() => revisarOndas, [props.trabaja, rec.datos?.estado])
  useEffect(() => {
    const dejar = escuchar('edicion', revisarOndas)
    addEventListener('focus', revisarOndas)
    return () => {
      dejar()
      removeEventListener('focus', revisarOndas)
    }
  }, [])
  // La portada del video (Spec 15.B.1): su miniatura va en la pista de video y su diálogo, encima de todo.
  const portada = usePortada(
    sessionId,
    rec.donde,
    (rec.datos as { portada?: InfoPortada } | null)?.portada,
    props.trabaja,
    rec.formato,
    async () => rec.dirty && (await rec.guardarAhora())
  )
  const selClip = rec.seleccion?.tipo === 'clip' ? rec.seleccion.id : undefined
  const selExtra = rec.seleccion?.tipo === 'clip' ? (rec.seleccion.extra ?? []) : []
  const selUnion = rec.seleccion?.tipo === 'union' ? rec.seleccion.index : undefined
  const audioSel = rec.seleccion?.tipo === 'audio' ? rec.seleccion.id : undefined
  const selExtraAudio = rec.seleccion?.tipo === 'audio' ? (rec.seleccion.extra ?? []) : []
  const audioSelIds = Array.from(new Set([audioSel, ...selExtraAudio].filter((x): x is string => !!x)))
  const textoSel = rec.seleccion?.tipo === 'texto' ? rec.seleccion.id : undefined
  const subSel = rec.seleccion?.tipo === 'sub' ? rec.seleccion.id : undefined
  const imagenSel = rec.seleccion?.tipo === 'imagen' ? rec.seleccion.id : undefined
  // Lo elegido es una capa del estilo (`ref`) que el Editor no puede guardar: ni Supr ni Ctrl+D la tocan. Los subtítulos
  // con editor propio (V8) sí se borran y duplican, por su panel.
  const selSoloLectura =
    (!!textoSel && !!rec.textos?.find((x) => x.id === textoSel)?.ref) ||
    (!!subSel && !rec.datos?.subtitulosPropios && !!rec.subtitulos?.find((x) => x.id === subSel)?.ref)
  const marca = rec.marca
  const marcaPista = rec.marcaPista
  const setMarca = (t?: number) => rec.marcar(t)
  const [snapGuia, setSnapGuia] = useState<number | null>(null)
  const [subPalabraIdx, setSubPalabraIdx] = useState<number>(0)
  const [subsAbierto, setSubsAbierto] = useState(false)
  const [generandoSubs, setGenerandoSubs] = useState(false)
  const [errorSubs, setErrorSubs] = useState('')
  const arrastreAudioRef = useRef<{
    id: string
    inicio: number
    fin: number
    en: number
    durFuente: number
    puntosSnap: number[]
  } | null>(null)
  const arrastreTextoRef = useRef<{ id: string; desde: number; hasta: number; puntosSnap: number[] } | null>(null)
  /** Los bordes de la pieza que se arrastra por el cuerpo, para que el snap no los use de imán contra sí misma, y las
   *  imágenes y los efectos como estaban al empezar: pasar una por encima de otra no las cambia de fila. */
  const arrastreCuerpoRef = useRef<{
    edges: [number, number]
    imagenes?: ImagenEncima[]
    efectos?: EfectoEncima[]
  } | null>(null)
  // El segundo que la vista previa de recorte debe mostrar (un clic en la línea o el inicio del tramo marcado).
  const [ver, setVer] = useState(0)
  // Vista activa cuando hay clips/MP4 editables: por defecto el MP4 exportado (el video que generó el agente);
  // la vista Editor y el motor quedan a un clic. `null` = automático, lo que el usuario elija manda.
  const [vistaClipsElegida, setVistaClips] = useState<'editor' | 'motor' | 'exportado' | null>(null)
  // El MP4 se reescribe varias veces al generar (render, música, portada) y el servidor lo suelta de `renders` mientras
  // está fresco: sin memoria, la vista automática abría y cerraba la vista Editor en cada pasada.
  const renderVisto = useRef(false)
  if (m.render) renderVisto.current = true
  const vistaClips = vistaClipsElegida ?? (renderVisto.current ? 'exportado' : 'editor')
  const [recSonando, setRecSonando] = useState(false)
  const recCtl = useRef<ControlMonitor | null>(null)
  useEffect(() => {
    setVistaClips(pideImagenes() ? 'editor' : null)
    renderVisto.current = false
  }, [sessionId])
  useEffect(() => {
    setSnapGuia(null)
    setSubsAbierto(false)
    setErrorSubs('')
    setVer(0)
  }, [rec.datos?.proyecto])

  // La vista se refleja en el monitor: «Exportado» muestra el MP4 y «Motor» la vista en vivo (en «Editor»
  // el monitor es la vista previa de recorte, que no usa el modo del monitor normal).
  useEffect(() => {
    if (vistaClips === 'exportado') m.elegirModo('render')
    else if (vistaClips === 'motor') m.elegirModo('vivo')
    // En los estilos de motor (post) la composición en vivo ya está dentro del editor: hay que dejarla en modo vivo.
    else if (rec.datos?.modo === 'post') m.elegirModo('vivo')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vistaClips, rec.datos?.modo])

  // El MP4 que enseña el monitor es el del video que se edita.
  const renderDelVideo = rec.datos?.videos && m.renders.find((v) => nombreDeArchivo(v.ruta) === rec.datos?.video)?.ruta
  useEffect(() => {
    if (!renderDelVideo || renderDelVideo === m.render?.ruta) return
    const { modo } = m
    m.elegirRender(renderDelVideo)
    if (modo !== 'render') m.elegirModo('vivo')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderDelVideo])
  async function elegirVideo(nombre: string) {
    try {
      if (!(await rec.elegirVideo(nombre))) toast.error(tx.noCambieVideo)
    } catch (e) {
      toast.error(tx.noAbri(nombre), { descripcion: mensaje(e) })
    }
  }

  // Lo que dura cada archivo de audio del proyecto (por su ruta absoluta): el tope de «Duración» y del borde derecho.
  const [durArchivos, setDurArchivos] = useState<Record<string, number>>({})
  const rutaAudio = (src: string) => {
    const r = src.replaceAll('\\', '/')
    return /^([a-zA-Z]:)?\//.test(r)
      ? r
      : `${(rec.datos?.proyecto ?? '').replaceAll('\\', '/').replace(/\/+$/, '')}/${r}`
  }
  const durArchivo = (src: string): number | undefined => durArchivos[rutaAudio(src)]
  useEffect(() => {
    if (!rec.datos?.proyecto) return
    let vivo = true
    api<{ audios: { src: string; duracion: number }[] }>(`/api/recortes/audios?${params(rec.donde)}`)
      .then((r) => {
        if (!vivo) return
        const m2: Record<string, number> = {}
        for (const a of r.audios ?? []) if (a.duracion > 0) m2[rutaAudio(a.src)] = a.duracion
        setDurArchivos((d) => ({ ...d, ...m2 }))
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [rec.datos?.proyecto, rec.donde])

  /**
   * Pone un audio del panel Medios en la línea: en `en` (el cabezal si no se dice) y en la fila `carril` si se soltó en
   * una. La música y los sonidos se copian antes al proyecto (una copia por contenido). Entra como dice
   * `audioAlInsertar` (shared/recortes.ts): entero, sin cortarlo al largo del video —lo que pase del final se apaga con
   * él, como en el export—, con los fundidos cortos y el ducking de `AUDIO_INSERTADO`; un sonido suena tal cual.
   */
  async function agregarAudio(medio: MedioAudio, en?: number, carril?: number) {
    let item = { nombre: medio.nombre, src: '', duracion: medio.duracion }
    if (medio.origen === 'proyecto') item.src = medio.src
    else {
      try {
        const r = await api<{ audio: { nombre: string; src: string; duracion: number } }>('/api/recortes/medio', {
          ...rec.donde,
          origen: medio.origen,
          id: medio.id
        })
        item = r.audio
      } catch (e) {
        toast.error(tx.noAnadiAudio, { descripcion: mensaje(e) })
        return
      }
    }
    const dur = item.duracion > 0.05 ? item.duracion : Math.max(3, duracionMostrada || 10)
    setDurArchivos((d) => (item.duracion > 0 ? { ...d, [rutaAudio(item.src)]: item.duracion } : d))
    const sonido = medio.origen === 'sonido'
    const nueva = audioAlInsertar({
      id: `${sonido ? 'sfx' : 'mus'}-${Date.now().toString(36)}`,
      nombre: item.nombre,
      src: item.src,
      duracion: dur,
      en: en ?? m.reloj.get(),
      sonido,
      carril
    })
    rec.mutar((p) => ({ ...p, audios: [...p.audios, nueva] }))
    rec.seleccionar({ tipo: 'audio', id: nueva.id })
  }

  // Armar a mano (Spec 15.I): lo de `rec` al momento, para insertar varias piezas seguidas (cada una espera su subida).
  const recRef = useRef(rec)
  recRef.current = rec
  /**
   * Pone un video o una foto del proyecto en la pista principal, en `t` (el cabezal si no se dice): la declara como
   * fuente, parte el clip de debajo y entra ahí (`insertarEnLinea`), como lo haría `addMedia` del agente pero en el
   * cabezal. Una foto dura los 6 s de «Pasar a video»; el primer video da el formato del proyecto (`formatoAlInsertar`).
   * El cabezal pasa al final de la pieza: la siguiente entra detrás. Devuelve ese segundo. `nombre`: el que se enseña y
   * se guarda con su fuente (una foto de «Mis imágenes»); sin él, el que ya tenga otra fuente del mismo archivo.
   */
  function insertarPieza(
    pieza: Pick<MedioImportado, 'src' | 'duracion' | 'ancho' | 'alto' | 'fps'> & { tipo: TipoFuente },
    t?: number,
    nombre?: string
  ) {
    const r = recRef.current
    if (!r.datos) return t
    const clips = r.datos.clips
    const usados = [
      ...clips.map((c) => c.nombre),
      ...Object.keys(r.ajustes),
      ...r.orden,
      ...(r.fuentes ?? []).map((f) => f.id)
    ]
    const guardado = r.fuentes?.find((f) => f.ruta === pieza.src && f.nombre)?.nombre
    const { fuente, hasta } = fuenteAlInsertar(pieza, usados, nombre ?? guardado)
    if (!hasta) {
      toast.error(tx.noAnadiVideo, { descripcion: tx.sinDuracion })
      return t
    }
    if (pieza.tipo === 'video') r.apuntarLargo(pieza.src, pieza.duracion)
    const en = t ?? m.reloj.get()
    r.mutar((p) => {
      const linea = insertarEnLinea(clips, p, { id: fuente.id, hasta }, en)
      const formato = formatoAlInsertar(clips, pieza.tipo === 'video' ? pieza : undefined, p)
      return { ...p, ...linea, fuentes: [...((p as SnapshotConFuentes).fuentes ?? []), fuente], ...formato }
    })
    r.seleccionar({ tipo: 'clip', id: fuente.id })
    // Dónde empezó: el inicio de su bloque (en una unión, ahí mismo). El cabezal va a su final.
    const fin = Math.round((Math.min(en, duracionMostrada || en) + hasta) * 100) / 100
    m.reloj.set(fin)
    setVer(fin)
    return fin
  }

  /** Los videos y fotos que el proyecto declara, para la pestaña Proyecto: de ahí se vuelven a poner. */
  const fuentesListadas = useMemo(
    () =>
      mediosDelProyecto(rec.fuentes, rec.datos?.clips ?? []).map(({ tipo, ...m }) => ({
        ...m,
        medio: tipo,
        url: urlPieza(rutaAudio(m.src))
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rec.fuentes, rec.datos?.clips]
  )
  const ponerFuente = (m: MedioFuente, t?: number) =>
    insertarPieza({ tipo: m.medio, src: m.src, duracion: m.duracion }, t, m.nombre)

  /** Copia al proyecto (por contenido) una foto de «Mis imágenes». Si no se puede, avisa. */
  async function copiarImagen(medio: MedioImagen) {
    try {
      const r = await api<{ imagen: { nombre: string; src: string } }>('/api/recortes/medio', {
        ...rec.donde,
        origen: 'imagen',
        id: medio.ruta
      })
      return r.imagen
    } catch (e) {
      toast.error(tx.noAnadiImagen, { descripcion: mensaje(e) })
    }
  }

  /** Una foto de «Mis imágenes», en la pista principal. */
  async function agregarImagen(medio: MedioImagen, t?: number) {
    const imagen = await copiarImagen(medio)
    if (imagen) insertarPieza({ tipo: 'imagen', src: imagen.src, duracion: 0 }, t, imagen.nombre)
  }

  // Las imágenes encima del video (Spec 15.J2): `imagenes-encima.ts` y `ImagenesEncima.tsx`.
  const urlEncima = useCallback(
    (src: string) => urlPieza(rutaAudio(src)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rec.datos?.proyecto]
  )
  const faltanEncima = useMemo(
    () => new Set((rec.datos?.imagenes ?? []).filter((im) => im.falta).map((im) => im.src)),
    [rec.datos?.imagenes]
  )
  const archivoEncima = useArchivosEncima(rec.imagenes, faltanEncima, urlEncima)

  /** Elige una imagen encima. El cabezal solo se mueve si desde donde está no se ve. */
  function elegirImagen({ id, desde, hasta }: Pick<ImagenEncima, 'id' | 'desde' | 'hasta'>) {
    rec.seleccionar({ tipo: 'imagen', id })
    const t = m.reloj.get()
    if (t < desde || t >= hasta) irA(desde, { recorriendo: false })
  }

  /** Lo que cambia la imagen `id`, en un paso de deshacer o, con `arrastrando`, dentro del arrastre en curso. */
  const cambiarEncima = (id: string, cambio: Partial<ImagenEncima>, arrastrando = false) =>
    (arrastrando ? rec.arrastreMover : rec.mutar)((p) => ({
      ...p,
      imagenes: cambiarImagen(p.imagenes ?? [], id, (im) => conCambio(im, cambio))
    }))

  const avisarTope = () => void toast.error(tx.noCabenImagenes, { descripcion: tx.hastaEncima(TOPE_IMAGENES) })

  /** Pone un archivo del proyecto encima del video en `t` (el cabezal si no se dice) y lo elige. */
  function encimar(archivo: { src: string; nombre: string }, t?: number) {
    const puesta = ponerEncima(recRef.current.imagenes, archivo, t ?? m.reloj.get())
    if (!puesta) return avisarTope()
    rec.mutar((p) => ({ ...p, imagenes: puesta.lista }))
    elegirImagen(puesta.pieza)
  }

  async function agregarEncima(medio: MedioEncima, t?: number) {
    const archivo = medio.tipo === 'imagen' ? await copiarImagen(medio) : medio
    if (archivo) encimar({ src: archivo.src, nombre: archivo.nombre }, t)
  }

  /** Lo importado de la computadora: un video o una foto a la pista principal, un audio a las de audio. */
  function ponerImportado(mi: MedioImportado, t?: number, carril?: number): number | undefined {
    if (mi.medio !== 'audio') return insertarPieza({ ...mi, tipo: mi.medio }, t)
    void agregarAudio(
      { tipo: 'audio', origen: 'proyecto', nombre: mi.nombre, src: mi.src, duracion: mi.duracion },
      t,
      carril
    )
    return t
  }

  /** Archivos de la computadora soltados en la línea (o elegidos con «Importar»): se suben uno tras otro y entran en `t`. */
  const [importando, setImportando] = useState(false)
  const entradaArchivos = useRef<HTMLInputElement>(null)
  async function soltarArchivos(archivos: File[], t?: number, encima = false) {
    setImportando(true)
    let en = t
    for (const archivo of archivos) {
      try {
        const mi = await importarArchivo(rec.donde, archivo)
        if (encima && mi.medio === 'imagen') encimar(mi, t)
        else en = ponerImportado(mi, en)
      } catch (e) {
        toast.error(tx.noImporte(archivo.name), { descripcion: mensaje(e) })
      }
    }
    setImportando(false)
  }

  // Elegir una imagen de la computadora: para ponerla encima del video o en lugar del archivo de otra.
  const entradaImagen = useRef<HTMLInputElement>(null)
  const alElegirImagen = useRef<(archivos: File[]) => void>(() => {})
  function pedirImagen(alElegir: (archivos: File[]) => void) {
    alElegirImagen.current = alElegir
    entradaImagen.current?.click()
  }
  async function reemplazarImagen(id: string, archivo: File) {
    setImportando(true)
    try {
      const { src, nombre } = await importarArchivo(rec.donde, archivo)
      cambiarEncima(id, { src, nombre })
    } catch (e) {
      toast.error(tx.noImporte(archivo.name), { descripcion: mensaje(e) })
    }
    setImportando(false)
  }

  /** Lo que se suelta en la línea de tiempo desde el panel Medios. */
  function soltarMedio(medio: Medio, t: number, donde: { carril?: number | 'voz'; union?: number; encima?: boolean }) {
    if (donde.encima && vaEncima(medio)) void agregarEncima(medio, t)
    else if (medio.tipo === 'audio')
      void agregarAudio(medio, t, typeof donde.carril === 'number' ? donde.carril : undefined)
    else if (medio.tipo === 'imagen') void agregarImagen(medio, t)
    else if (medio.tipo === 'fuente') ponerFuente(medio, t)
    else if (medio.tipo === 'texto') agregarTexto(medio.plantilla, t)
    else if (medio.tipo === 'efecto') efectos.poner(medio.efecto, t)
    else if (donde.union !== undefined) ponerTransicion(medio.valor, donde.union)
  }

  // Las miniaturas de cada fuente (`TiraClip.tsx`): se piden de nuevo si cambia un clip (su nombre o su fecha).
  // Un video recién puesto (Spec 15.I) solo existe para el servidor cuando se guarda su fuente: al guardarla, las tiras
  // se vuelven a pedir y la suya empieza a armarse (y llega sola, como las demás).
  const fuentesGuardadas = useRef('')
  if (rec.estadoGuardado === 'guardado') fuentesGuardadas.current = (rec.fuentes ?? []).map((f) => f.id).join(',')
  const indicesTira = useTiras(
    params(rec.donde),
    rec.datos
      ? `${rec.datos.clips.map((c) => `${c.nombre}:${c.mtime ?? 0}`).join('|')}#${fuentesGuardadas.current}`
      : ''
  )
  const recPos = useMemo(
    () =>
      rec.datos
        ? posiciones(
            rec.datos.clips,
            rec.ajustes,
            (fuente) => {
              const indice = indicesTira[fuente]
              return indice?.listas.length
                ? {
                    indice,
                    url: (hoja) =>
                      `/api/recortes/tiras/hoja?${params({ ...rec.donde, v: indice.v, hoja: String(hoja) })}`
                  }
                : undefined
            },
            rec.orden
          )
        : null,
    [rec.datos, rec.ajustes, rec.orden, rec.donde, indicesTira]
  )
  // La voz generada (Spec 15.D): cada línea en su segundo de salida, la elegida y «Regenerar» (guarda antes lo pendiente).
  const lineasVoz = useMemo(
    () => (recPos && rec.voces ? lineasDeVoz(recPos, rec.ajustes, rec.voces, rec.datos?.vozEnMp4, rec.audios) : []),
    [recPos, rec.ajustes, rec.voces, rec.datos?.vozEnMp4, rec.audios]
  )
  const vozSel = rec.seleccion?.tipo === 'voz' ? rec.seleccion : undefined
  const regenVoz = useRegenerarVoz(sessionId, async () => rec.dirty && (await rec.guardarAhora()))
  // Un proyecto que declara sus fuentes se arma a mano: abre el Editor aunque esté vacío (Spec 15.I).
  const tieneEditorClips = !!rec.datos?.clips.length || rec.datos?.fuentes !== undefined
  const proyectoVacio =
    rec.datos?.fuentes !== undefined &&
    !rec.datos.clips.length &&
    !rec.audios.length &&
    !rec.textos.length &&
    !rec.imagenes.length
  const enVistaEditor = tieneEditorClips && vistaClips === 'editor'

  // El estudio lo sabe para abrir el chat encima mientras se edita a mano, sin quitarle ancho al Editor.
  useEffect(() => {
    props.onEditor?.(enVistaEditor)
    return () => props.onEditor?.(false)
  }, [enVistaEditor, props.onEditor])
  // Las piezas del video (el sondeo de la vista en vivo, que monta y recorre otro video entero) solo las muestra la línea
  // de tiempo del motor: en el editor de clips no se sacan.
  const verPiezas = m.verPiezas
  useEffect(() => verPiezas(rec.listo && !enVistaEditor), [rec.listo, enVistaEditor, verPiezas])
  // Las escenas que declaró la skill (`rec.escenas`, de `src/edicion.json`): mandan cuando el motor en vivo ya no las
  // arma, para que un video terminado siga marcando sus escenas. En el editor de clips manda la línea de los clips.
  const escenasMontaje = useMemo(
    () =>
      (rec.escenas ?? []).map((e, i) => ({
        id: `montaje-${i}`,
        marca: String(i + 1),
        nombre: e.nombre,
        desde: e.desde,
        hasta: e.hasta
      })),
    [rec.escenas]
  )
  const escenasMostradas = enVistaEditor && recPos ? recPos.escenas : escenasMontaje.length ? escenasMontaje : clips
  const largoEditor = enVistaEditor ? largoConImagenes(recPos?.total ?? 0, rec) : 0
  const duracionMostrada = largoEditor || duracion
  // Los efectos encima del video (Spec 15.K2): `efectos-encima.ts` y `EfectosEncima.tsx`.
  const efectos = useEfectosEncima(rec, {
    ahora: () => m.reloj.get(),
    largo: largoEditor,
    irA: (t) => irA(t, { recorriendo: false })
  })
  const efectoSel = efectos.elegido?.id
  const arrastreRec = useRef<{
    id: string
    lado: 'ini' | 'fin'
    desde: number
    hasta: number
    finAuto: number
    dur: number
    finTimeline0: number
    seamTimeline0: number
    puntosSnap: number[]
    corte?: { i: number; t0: number }
  } | null>(null)

  function ponAjustes(fn: (m: Record<string, Ajuste>) => Record<string, Ajuste>) {
    rec.setAjustes(fn)
  }

  /**
   * El imán de un borde que está en el segundo `en` de la línea y se arrastra `dt` segundos: lo que se mueve de verdad y
   * dónde va su guía. Solo lleva a donde el borde llega, entre sus `topes`: más allá no pega ni hay guía. Sin haberse
   * movido (un clic en el borde), se queda como estaba.
   */
  function imanDeBorde(
    en: number,
    dt: number,
    topes: number[],
    puntos: number[],
    opt?: { porSeg: number; sinSnap: boolean }
  ): { dt: number; guia: number | null } {
    const alcanza = (t: number) => t > Math.min(...topes) - 0.005 && t < Math.max(...topes) + 0.005
    if (rec.snap && !opt?.sinSnap && dt && alcanza(en + dt)) {
      const s = snapTiempo(en + dt, { activo: true, puntos: puntos.filter(alcanza), porSeg: opt?.porSeg ?? 40 })
      if (s.snapped && alcanza(s.t)) return { dt: s.t - en, guia: s.t }
    }
    return { dt, guia: null }
  }

  /** Arrastre de un borde de bloque: `dt` en segundos de la línea (1:1 con los del clip). El borde exterior mueve
   *  `desde`/`hasta`; el interior, el punto de corte que separa dos bloques del mismo clip. */
  function bordeRecorte(
    id: string,
    lado: 'ini' | 'fin',
    dt: number,
    fase: 'inicio' | 'mover' | 'fin',
    opt?: { porSeg: number; sinSnap: boolean }
  ) {
    if (!rec.datos || !recPos) return
    const idxEff = recPos.eff.findIndex((x) => x.id === id)
    const e = idxEff >= 0 ? recPos.eff[idxEff] : undefined
    if (!e) return
    const c = e.c
    const aj = rec.ajustes[c.nombre] ?? ajusteDeClip(c)
    if (fase === 'inicio') {
      const interior = lado === 'ini' ? !e.primero : !e.ultimo
      const iCorte = lado === 'ini' ? e.corteA : e.corteD
      const iniTimeline0 = recPos.S[idxEff] ?? 0
      const finTimeline0 = iniTimeline0 + e.d
      const seamTimeline0 = lado === 'ini' ? iniTimeline0 : finTimeline0
      const puntosSnap: number[] = [m.reloj.get()]
      recPos.eff.forEach((b, j) => {
        const s = recPos.S[j]
        if (Math.abs(s - seamTimeline0) > 0.01) puntosSnap.push(s)
        if (Math.abs(s + b.d - seamTimeline0) > 0.01) puntosSnap.push(s + b.d)
      })
      rec.audios.forEach((a) => {
        puntosSnap.push(a.en, a.en + (durPista(a) || 0.2))
      })
      arrastreRec.current = {
        id,
        lado,
        desde: aj.desde,
        hasta: aj.hasta,
        finAuto: c.finAuto ?? c.duracion,
        dur: topeDeFuente(c),
        finTimeline0,
        seamTimeline0,
        puntosSnap,
        corte: interior && iCorte !== undefined ? { i: iCorte, t0: (aj.cortes ?? [])[iCorte]?.t ?? 0 } : undefined
      }
      rec.arrastreInicio()
      setSnapGuia(null)
      return
    }
    const ini = arrastreRec.current
    if (!ini || ini.id !== id) return
    // Lo que el borde mueve de su clip, en segundos de su archivo: de dónde parte (`v0`) y entre qué topes va. Un cuadro
    // congelado no gasta archivo: es lo que dura, y su inicio no se recorta.
    const cortes = ini.corte ? [...(rec.ajustes[c.nombre]?.cortes ?? aj.cortes ?? [])] : []
    const fin0 = ini.hasta > 0 ? ini.hasta : ini.finAuto
    let v0: number, lo: number, hi: number
    if (ini.corte) {
      // El punto de corte se mueve dentro del tramo que lo contiene, sin pisar a sus vecinos (0,3 s de margen).
      const j = ini.corte.i
      const izq = recPos.eff.findIndex((x) => x.c === c && x.corteD === j)
      const der = izq >= 0 ? recPos.eff[izq + 1] : undefined
      const x0 = izq >= 0 ? (recPos.eff[izq].segs.at(-1)?.[0] ?? 0) : 0
      const y1 = der && der.c === c ? (der.segs[0]?.[1] ?? c.duracion) : c.duracion
      v0 = ini.corte.t0
      lo = Math.max(x0, cortes[j - 1]?.t ?? 0) + 0.3
      hi = Math.min(y1, cortes[j + 1]?.t ?? y1) - 0.3
    } else if (aj.congelarEn !== undefined) {
      v0 = (ini.hasta > 0 ? ini.hasta : 2) - (ini.desde || 0)
      ;[lo, hi] = lado === 'fin' ? [0.2, 30] : [v0, v0]
    } else if (lado === 'ini') [v0, lo, hi] = [ini.desde, 0, Math.max(0, fin0 - 0.5)]
    else [v0, lo, hi] = [fin0, ini.desde + 0.5, ini.dur]

    // En la línea se mueve el borde agarrado o, al recortar el inicio, el final del bloque (su principio no se mueve). El
    // imán solo lleva a donde el borde llega: el tope es el del clip, no lo que dura el video (issue 482).
    const [enLinea0, signo] = ini.corte || lado === 'fin' ? [ini.seamTimeline0, 1] : [ini.finTimeline0, -1]
    const topes = [lo, hi].map((v) => enLinea0 + (signo * (v - v0)) / e.vel)
    const iman = imanDeBorde(enLinea0, signo * dt, topes, ini.puntosSnap, opt)
    let guia = iman.guia
    const v = Math.round(clamp(v0 + signo * iman.dt * e.vel, lo, hi) * 100) / 100
    let next = { ...aj }
    if (ini.corte) {
      const j = ini.corte.i
      if (cortes[j]) cortes[j] = { ...cortes[j], t: v }
      next = { ...aj, cortes }
    } else if (lado === 'fin') next.hasta = v
    else if (aj.congelarEn === undefined) next.desde = v
    if (guia !== null) {
      // La guía, solo si el borde quedó ahí: dentro de un tramo quitado, por ejemplo, no se mueve.
      const queda = calcularPosiciones(rec.datos.clips, { ...rec.ajustes, [c.nombre]: next }, rec.orden)
      const k = queda.eff.findIndex((x) => x.id === id)
      const borde = k < 0 ? Number.NaN : queda.S[k] + (ini.corte && lado === 'ini' ? 0 : queda.eff[k].d)
      if (!(Math.abs(borde - guia) < 0.03)) guia = null
    }
    setSnapGuia(fase === 'mover' ? guia : null)
    rec.arrastreMover((p) => ({ ...p, ajustes: { ...p.ajustes, [c.nombre]: next } }))
    if (fase === 'fin') {
      arrastreRec.current = null
      setSnapGuia(null)
      rec.arrastreFin()
    }
  }

  /** El clic en la línea (modo edición): marca el punto de corte en la pista donde cayó (video o audio, cada una
   *  corta lo suyo) y deja elegido el bloque sobre el que cae; el clic fuera suelta la marca. */
  function marcar(t?: number, pista?: 'video' | 'audio') {
    if (t === undefined) {
      rec.marcar(undefined)
      return
    }
    if (pista === 'audio') {
      rec.marcar(t, undefined, 'audio')
      const a = audiosMostrados.find((x) => t >= x.desde && t < x.hasta)
      rec.seleccionar(a?.esSeparado ? { tipo: 'audio', id: a.id } : null)
      return
    }
    const i = recPos?.eff.findIndex((e, j) => t >= recPos.S[j] && t < recPos.S[j] + e.d)
    rec.marcar(t, i !== undefined && i >= 0 ? recPos!.eff[i].id : undefined, 'video')
  }

  /** El audio que suena en el segundo `t` de la línea: el separado de verdad o el que aún va enlazado al clip. */
  function audioBajoMarca(t: number) {
    return audiosMostrados.find((a) => t >= a.desde && t < a.hasta)
  }

  /** El audio que corta la tijera en `t`: el seleccionado si cubre la marca; si no, el que suena ahí. */
  function audioParaCorte(t: number) {
    const sel = audioSel ? audiosMostrados.find((a) => a.id === audioSel) : undefined
    if (sel && t >= sel.desde - 0.001 && t < sel.hasta + 0.001) return sel
    return audioBajoMarca(t)
  }

  /** Los ids de las pistas que deja separar el audio de `nombre`: `aud-<clip>-<sello>-<k>`. */
  const idsSeparar =
    (nombre: string, sello = Date.now().toString(36)) =>
    (k: number) =>
      `aud-${nombre}-${sello}-${k}`

  /** La pieza de audio de la línea para los caminos compartidos de `recortes-acciones`: la pista separada por su id, o
   *  el tramo enlazado de su clip por el segundo en que empieza. */
  function refDe(a: AudioClip): RefAudio | undefined {
    if (a.esSeparado) return { id: a.id }
    return a.origenClip ? { origenClip: a.origenClip, en: a.desde } : undefined
  }

  /** «Cortar» en la fila de audio: parte la pista que suena en la marca —separándola antes si aún va enlazada
   *  al clip— sin tocar el video, como la tijera sobre el audio. */
  function dividirAudioEnMarca(tCorte: number) {
    if (!rec.datos || !recPos) return
    const aMost = audioParaCorte(tCorte)
    const ref = aMost && refDe(aMost)
    if (!aMost || !ref || audioPistaBloqueada(aMost)) return
    const clips = rec.datos.clips
    const der = `aud-${aMost.origenClip ?? 'x'}-${Date.now().toString(36)}-b`
    rec.mutar((p) => {
      const r = cortarAudioEnEdicion(clips, p, ref, tCorte, idsSeparar(aMost.origenClip ?? 'x'), der)
      return r.audios === p.audios ? p : { ...p, ...r }
    })
    setMarca(undefined)
  }

  /** «Quitar» en la fila de audio: recorta la pista que suena en la marca por el lado pedido, sin tocar el video. */
  function ladoAudioEnMarca(t: number, lado: 'izq' | 'der') {
    if (!rec.datos || !recPos) return
    const aMost = audioParaCorte(t)
    const ref = aMost && refDe(aMost)
    if (!aMost || !ref || audioPistaBloqueada(aMost)) return
    const clips = rec.datos.clips
    rec.mutar((p) => {
      const r = recortarAudioEnEdicion(clips, p, ref, t, lado, idsSeparar(aMost.origenClip ?? 'x'))
      return r.audios === p.audios ? p : { ...p, ...r }
    })
    setMarca(undefined)
  }

  /** Supr con la marca en la fila de audio: quita la pista que suena ahí (la enlazada queda muda, como al
   *  borrarla tras separarla). */
  function borrarAudioEnMarca() {
    if (marca === undefined) return
    const aMost = audioParaCorte(marca)
    if (!aMost) {
      setMarca(undefined)
      return
    }
    if (audioPistaBloqueada(aMost)) {
      setMarca(undefined)
      return
    }
    if (aMost.esSeparado) {
      rec.mutar((p) => ({ ...p, ...quitarAudiosEnEdicion(p, [aMost.id]) }))
    } else if (aMost.origenClip) {
      const id = aMost.origenClip
      const clip = rec.datos?.clips.find((c) => c.nombre === id)
      rec.mutar((p) => {
        const aj = p.ajustes[id] ?? (clip ? ajusteDeClip(clip) : ajusteBase())
        return { ...p, ajustes: { ...p.ajustes, [id]: { ...aj, silencio: true } } }
      })
    }
    rec.seleccionar(null)
    setMarca(undefined)
  }

  /** «Cortar»: parte el bloque en dos en la marca (o en el cabezal si no hay marca) —no quita nada. */
  function dividirEnMarca() {
    const tCorte = marca ?? m.reloj.get()
    if (!recPos || !rec.datos) return
    if (marcaPista === 'audio') {
      dividirAudioEnMarca(tCorte)
      return
    }
    if (audioSel) {
      const a = rec.audios.find((x) => x.id === audioSel)
      const aClip = a ? audiosMostrados.find((x) => x.id === a.id) : undefined
      if (a && !(aClip && audioPistaBloqueada(aClip))) {
        const der = `aud-${a.origenClip ?? 'x'}-${Date.now().toString(36)}`
        const r = cortarAudioEnEdicion(
          rec.datos.clips,
          { ajustes: rec.ajustes, audios: rec.audios },
          { id: a.id },
          tCorte,
          idsSeparar('x'),
          der
        )
        if (r.audios.some((x) => x.id === der)) {
          rec.setAudios(r.audios)
          rec.seleccionar({ tipo: 'audio', id: der })
        }
        return
      }
    }
    const i = recPos.eff.findIndex((e, j) => tCorte >= recPos.S[j] && tCorte < recPos.S[j] + e.d)
    if (i < 0) return
    const e = recPos.eff[i]
    const s = Math.round(fuenteEn(e.segs, tCorte - recPos.S[i]) * 100) / 100
    if (!e.segs.some(([a, b]) => s > a + 0.05 && s < b - 0.05)) return // en un pedazo ya cortado no parte
    ponAjustes((m2) => {
      const aj = m2[e.c.nombre] ?? ajusteDeClip(e.c)
      const cortes = [...(aj.cortes ?? [])]
      if (cortes.some((k) => Math.abs(k.t - s) < 0.1)) return m2
      cortes.push({ t: s })
      cortes.sort((x, y) => x.t - y.t)
      return { ...m2, [e.c.nombre]: { ...aj, cortes } }
    })
  }

  /** «Quitar» a un lado de la marca (o del cabezal): elimina desde el inicio del bloque hasta ella, o de ella hasta su fin. */
  function ladoDeMarca(lado: 'izq' | 'der') {
    const t = marca ?? m.reloj.get()
    if (!recPos) return
    if (marcaPista === 'audio') {
      ladoAudioEnMarca(t, lado)
      return
    }
    if (audioSel) {
      const a = rec.audios.find((x) => x.id === audioSel)
      const aClip = a ? audiosMostrados.find((x) => x.id === a.id) : undefined
      if (a && !(aClip && audioPistaBloqueada(aClip))) {
        if (!rec.datos) return
        const r = recortarAudioEnEdicion(
          rec.datos.clips,
          { ajustes: rec.ajustes, audios: rec.audios },
          { id: a.id },
          t,
          lado,
          idsSeparar('x')
        )
        if (r.audios === rec.audios) return
        rec.setAudios(r.audios)
        setMarca(undefined)
        return
      }
    }
    const i = recPos.eff.findIndex((e, j) => t >= recPos.S[j] && t < recPos.S[j] + e.d)
    if (i < 0) return
    const e = recPos.eff[i]
    const s = Math.round(fuenteEn(e.segs, t - recPos.S[i]) * 100) / 100
    const ini = e.segs[0]?.[0] ?? 0
    const fin = e.segs[e.segs.length - 1]?.[1] ?? 0
    const rango = lado === 'izq' ? ([ini, s] as [number, number]) : ([s, fin] as [number, number])
    if (rango[1] - rango[0] < 0.02) return
    ponAjustes((m2) => {
      const aj = m2[e.c.nombre] ?? ajusteDeClip(e.c)
      return { ...m2, [e.c.nombre]: { ...aj, quita: sumaQuita(aj.quita, [rango]) } }
    })
    setMarca(undefined)
  }

  /** Supr: quita el bloque, audio, texto o subtítulo elegido. */
  function borrarSel() {
    if (!rec.datos || !recPos) return
    // Las capas del estilo son de solo lectura (Spec 15.O): Supr no las quita, que al guardar volverían.
    if (selSoloLectura) return
    if (efectoSel) return efectos.quitar()
    if (imagenSel) {
      rec.mutar((p) => ({ ...p, imagenes: (p.imagenes ?? []).filter((x) => x.id !== imagenSel) }))
      rec.seleccionar(null)
      return
    }
    if (textoSel) {
      rec.mutar((p) => ({ ...p, textos: (p.textos ?? []).filter((x) => x.id !== textoSel) }))
      rec.seleccionar(null)
      return
    }
    if (subSel) {
      // Con subtítulos propios el contenido vive en `edicion.json`: lo borra el panel de subtítulos, que sí lo conoce.
      if (rec.datos?.subtitulosPropios) {
        emitir('sub-eliminar', subSel)
      } else {
        rec.mutar((p) => ({ ...p, subtitulos: (p.subtitulos ?? []).filter((x) => x.id !== subSel) }))
      }
      rec.seleccionar(null)
      return
    }
    if (marcaPista === 'audio' && marca !== undefined) {
      borrarAudioEnMarca()
      return
    }
    if (audioSel && rec.audios.some((a) => a.id === audioSel)) {
      // Lo separado es independiente: borrarlo no devuelve el sonido al clip (`quitarAudiosEnEdicion`).
      rec.mutar((p) => ({ ...p, ...quitarAudiosEnEdicion(p, audioSelIds) }))
      rec.seleccionar(null)
      return
    }
    const objetivosIds = Array.from(new Set([selClip, ...selExtra].filter((x): x is string => !!x)))
    let bloquesBorrar = objetivosIds
      .map((id) => recPos.eff.find((x) => x.id === id))
      .filter((x): x is NonNullable<typeof x> => !!x)
    if (!bloquesBorrar.length && marca !== undefined) {
      const mBlk = recPos.eff.find((x, j) => marca >= recPos.S[j] && marca < recPos.S[j] + x.d)
      if (mBlk) bloquesBorrar = [mBlk]
    }
    if (!bloquesBorrar.length) return
    rec.mutar((p) => {
      const ajustes = { ...p.ajustes }
      let orden = [...(p.orden.length ? p.orden : rec.datos!.clips.map((c) => c.nombre))]
      for (const blk of bloquesBorrar) {
        const nom = blk.c.nombre
        const aj = ajustes[nom] ?? ajusteDeClip(blk.c)
        if (aj.fuente) {
          delete ajustes[nom]
          orden = orden.filter((x) => x !== nom)
        } else {
          ajustes[nom] = { ...aj, quita: sumaQuita(aj.quita, blk.segs) }
        }
      }
      return { ...p, ajustes, orden }
    })
    rec.seleccionar(null)
    setMarca(undefined)
  }

  function ordenActual(): string[] {
    if (!rec.datos) return []
    const base = rec.orden.length ? [...rec.orden] : rec.datos.clips.map((c) => c.nombre)
    for (const c of rec.datos.clips) {
      if (!base.includes(c.nombre)) base.push(c.nombre)
    }
    for (const [k, v] of Object.entries(rec.ajustes)) {
      if (v?.fuente && !base.includes(k)) base.push(k)
    }
    return base
  }

  function reordenarClip(idBloque: string, destinoIndex: number) {
    if (!recPos || !rec.datos) return
    const blk = recPos.eff.find((x) => x.id === idBloque)
    if (!blk) return
    const nom = blk.c.nombre
    const ord = ordenActual()
    const destBlk = recPos.eff[Math.min(Math.max(0, destinoIndex), recPos.eff.length - 1)]
    const destNom = destinoIndex >= recPos.eff.length ? null : destBlk?.c.nombre
    if (destNom === nom) return
    const sin = ord.filter((x) => x !== nom)
    const idxDest = destNom ? sin.indexOf(destNom) : sin.length
    const posInsert = idxDest < 0 ? sin.length : idxDest
    sin.splice(posInsert, 0, nom)
    rec.mutar((p) => ({ ...p, orden: sin }))
  }

  function duplicarClipSel() {
    if (!rec.datos || !recPos) return
    const baseIds = Array.from(new Set([selClip, ...selExtra].filter((x): x is string => !!x)))
    const clipsUnicos = Array.from(
      new Set(baseIds.map((id) => recPos.eff.find((x) => x.id === id)?.c.nombre ?? id.split('#')[0]))
    )
    if (!clipsUnicos.length) return
    let ultimoNuevo = ''
    rec.mutar((p) => {
      const ajustes = { ...p.ajustes }
      const orden = ordenActual()
      clipsUnicos.forEach((nom, idx) => {
        const clip = rec.datos?.clips.find((c) => c.nombre === nom)
        const ajOrig = p.ajustes[nom] ?? (clip ? ajusteDeClip(clip) : ajusteBase())
        const fuente = ajOrig.fuente ?? nom
        const copiaId = `${fuente}~c${Date.now().toString(36).slice(-3)}${idx}`
        ajustes[copiaId] = { ...ajOrig, fuente, audioSeparado: false }
        const at = orden.indexOf(nom)
        if (at >= 0) orden.splice(at + 1, 0, copiaId)
        else orden.push(copiaId)
        ultimoNuevo = copiaId
      })
      return { ...p, ajustes, orden }
    })
    if (ultimoNuevo) rec.seleccionar({ tipo: 'clip', id: ultimoNuevo })
  }

  /** Ctrl+D con un audio elegido: la copia cae justo después del original, para rellenar con la misma pista. */
  function duplicarAudioSel() {
    const a = audioSel ? rec.audios.find((x) => x.id === audioSel) : undefined
    if (!a) return
    const aClip = audiosMostrados.find((x) => x.id === a.id)
    if (aClip && audioPistaBloqueada(aClip)) return
    const dur = Math.max(0.2, durPista(a) || 0.2)
    const copia: PistaAudio = {
      ...a,
      id: `aud-dup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      en: a.en + dur
    }
    rec.setAudios([...rec.audios, copia])
    rec.seleccionar({ tipo: 'audio', id: copia.id })
  }

  /** Ctrl+D con un texto o subtítulo elegido: la copia cae justo después del original, con todo su estilo, lista para cambiarle el texto. */
  function duplicarTextoSel() {
    if (selSoloLectura) return
    if (textoSel) {
      const t = (rec.textos ?? []).find((x) => x.id === textoSel)
      if (!t) return
      const dur = Math.max(0.2, t.hasta > t.desde ? t.hasta - t.desde : 0.2)
      const copia: OverlayTexto = {
        ...t,
        id: `txt-dup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        desde: Math.round((t.desde + dur) * 100) / 100,
        hasta: Math.round((t.hasta + dur) * 100) / 100
      }
      rec.mutar((p) => ({ ...p, textos: [...(p.textos ?? []), copia] }))
      rec.seleccionar({ tipo: 'texto', id: copia.id })
      return
    }
    if (subSel) {
      // Con subtítulos propios la copia la hace el panel de subtítulos sobre `edicion.json`.
      if (rec.datos?.subtitulosPropios) {
        emitir('sub-duplicar', subSel)
        return
      }
      const s = (rec.subtitulos ?? []).find((x) => x.id === subSel)
      if (!s) return
      const dur = Math.max(0.2, s.fin > s.inicio ? s.fin - s.inicio : 0.2)
      const copia: SubtituloItem = {
        ...s,
        id: `sub-dup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        inicio: Math.round((s.inicio + dur) * 100) / 100,
        fin: Math.round((s.fin + dur) * 100) / 100,
        ...(s.palabras
          ? {
              palabras: s.palabras.map((w) => ({
                ...w,
                s: Math.round((w.s + dur) * 100) / 100,
                e: Math.round((w.e + dur) * 100) / 100
              }))
            }
          : {})
      }
      rec.mutar((p) => ({ ...p, subtitulos: [...(p.subtitulos ?? []), copia] }))
      rec.seleccionar({ tipo: 'sub', id: copia.id })
    }
  }

  /** Ctrl+D con una imagen encima elegida: la copia cae justo después, con todo lo suyo. */
  function duplicarImagenSel() {
    if (!rec.imagenes.some((im) => im.id === imagenSel)) return
    const copia = duplicarImagen(rec.imagenes, imagenSel as string)
    if (!copia) return avisarTope()
    rec.mutar((p) => ({ ...p, imagenes: copia.lista }))
    rec.seleccionar({ tipo: 'imagen', id: copia.pieza.id })
  }

  function congelarEnCabezal() {
    if (!rec.datos || !recPos) return
    const tObj = marca ?? m.reloj.get()
    const i = recPos.eff.findIndex((e, j) => tObj >= recPos.S[j] && tObj < recPos.S[j] + e.d)
    const blk = i >= 0 ? recPos.eff[i] : selClip ? recPos.eff.find((x) => x.id === selClip) : undefined
    if (!blk) return
    const idxEff = recPos.eff.indexOf(blk)
    const tFuente =
      blk.congelarEn !== undefined
        ? blk.congelarEn
        : Math.round(fuenteEn(blk.segs, Math.max(0, tObj - (recPos.S[idxEff] ?? 0)) * blk.vel) * 100) / 100
    const ajOrig = rec.ajustes[blk.c.nombre]
    const fuente = ajOrig?.fuente ?? blk.c.nombre
    const freezeId = `${fuente}~fz${Date.now().toString(36).slice(-3)}`
    rec.mutar((p) => {
      const orden = ordenActual()
      const at = orden.indexOf(blk.c.nombre)
      if (at >= 0) orden.splice(at + 1, 0, freezeId)
      else orden.push(freezeId)
      return {
        ...p,
        orden,
        ajustes: {
          ...p.ajustes,
          [freezeId]: { ...ajusteBase(), fuente, congelarEn: tFuente, desde: 0, hasta: 2 }
        }
      }
    })
    rec.seleccionar({ tipo: 'clip', id: freezeId })
  }

  function toggleMultiClip(id: string) {
    if (rec.seleccion?.tipo !== 'clip') {
      rec.seleccionar({ tipo: 'clip', id })
      return
    }
    const base = rec.seleccion.id
    if (base === id) return
    const extra = new Set(rec.seleccion.extra ?? [])
    if (extra.has(id)) extra.delete(id)
    else extra.add(id)
    rec.seleccionar({ tipo: 'clip', id: base, ...(extra.size ? { extra: [...extra] } : {}) })
  }

  /** Quita el corte `j` del clip `nombre`: sus dos bloques vuelven a ser uno (el «Juntar» del panel de unión). */
  function quitarCorte(nombre: string, j: number) {
    ponAjustes((m2) => {
      const aj = m2[nombre]
      if (!aj?.cortes || !aj.cortes[j]) return m2
      return { ...m2, [nombre]: { ...aj, cortes: aj.cortes.filter((_, k) => k !== j) } }
    })
    rec.seleccionar(null)
  }

  /** La unión tras el bloque `i`: si es interior de un clip (entre sus dos mitades) guarda su corte. */
  function infoUnion(i: number) {
    const eL = recPos?.eff[i]
    const eR = recPos?.eff[i + 1]
    if (!eL || !eR) return null
    const interna = eL.c === eR.c
    return { interna, j: eR.corteA ?? eL.corteD, nombre: eL.c.nombre }
  }

  /** Los ajustes con la transición `v` en la unión `i`: dentro de un clip va en su corte; entre dos clips, en el de la
   *  izquierda. `cambio`: otra duración o parte de sus ajustes (`conTransicion`). */
  function transicionEnUnion(m2: Record<string, Ajuste>, i: number, v: string, cambio?: CambioTransicion) {
    const ui = infoUnion(i)
    const eL = recPos?.eff[i]
    if (!ui || !eL || (ui.interna && ui.j === undefined)) return m2
    const antes = m2[ui.nombre] ?? ajusteDeClip(eL.c)
    const nuevo = conTransicion(antes, ui.interna ? ui.j : undefined, v, cambio)
    return nuevo === antes ? m2 : { ...m2, [ui.nombre]: nuevo }
  }

  /** Pone una transición del panel Medios en la unión `i`, o en todas (un solo paso de deshacer). */
  function ponerTransicion(v: string, i: number | 'todas') {
    const n = (recPos?.eff.length ?? 0) - 1
    if (n < 1) return
    const uniones = i === 'todas' ? Array.from({ length: n }, (_, k) => k) : [i]
    ponAjustes((m2) => uniones.reduce((acc, k) => transicionEnUnion(acc, k, v), m2))
  }

  // Los atajos de la edición de clips: Ctrl+Z / Ctrl+Y (undo/redo), Ctrl+B (dividir), S (snap), Supr (quitar).
  useEffect(() => {
    if (!enVistaEditor) return
    const h = (e: KeyboardEvent) => {
      if (tecladoEnElChat(sessionId)) return
      const el = e.target as HTMLElement | null
      const k = e.key.toLowerCase()
      const deshacer = (e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')
      if (
        el &&
        (deshacer
          ? deshaceElCampo(el)
          : el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
      )
        return
      if ((e.ctrlKey || e.metaKey) && k === 'z') {
        e.preventDefault()
        e.shiftKey ? rec.redo() : rec.undo()
        return
      }
      if ((e.ctrlKey || e.metaKey) && k === 'y') {
        e.preventDefault()
        rec.redo()
        return
      }
      if ((e.ctrlKey || e.metaKey) && k === 'b') {
        e.preventDefault()
        if (!rec.pistaVideo?.bloqueada) dividirEnMarca()
        return
      }
      if ((e.ctrlKey || e.metaKey) && k === 'd') {
        e.preventDefault()
        if (efectoSel) efectos.duplicar()
        else if (imagenSel) duplicarImagenSel()
        else if (textoSel || subSel) duplicarTextoSel()
        else if (audioSel && rec.audios.some((a) => a.id === audioSel)) duplicarAudioSel()
        else if (!rec.pistaVideo?.bloqueada) duplicarClipSel()
        return
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && k === 's') {
        e.preventDefault()
        rec.toggleSnap()
        return
      }
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        (e.key === 'Delete' || e.key === 'Supr' || e.key === 'Backspace') &&
        (marca !== undefined || selClip || audioSel || textoSel || subSel || imagenSel || efectoSel)
      ) {
        e.preventDefault()
        borrarSel()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const audiosMostrados = useMemo<AudioClip[]>(() => {
    if (!rec.datos?.clips.length) return []
    // El audio enlazado de cada clip: los mismos tramos que daría separarlo (`piezasDeAudio`), a su velocidad. Su onda
    // es la de lo que suena: en una escena con voz generada, el MP4 de su voz (`fuenteDeAudio`), como separada.
    const base = recPos
      ? piezasDeAudio(recPos, rec.ajustes)
          // Una foto de la pista principal no suena: no lleva fila de audio (Spec 15.I).
          .filter((pz) => recPos.eff[pz.i].c.tipo !== 'imagen' && !rec.audios.some((a) => a.origenClip === pz.nombre))
          .map((pz): AudioClip => {
            const e = recPos.eff[pz.i]
            const aj = rec.ajustes[pz.nombre]
            return {
              id: `clipaud:${pz.nombre}:${pz.i}:${pz.j}`,
              nombre: nombreDeClip(pz.nombre, rec.ajustes),
              src: fuenteDeAudio(e.c),
              desde: pz.en,
              hasta: pz.en + (pz.fin - pz.inicio) / pz.velocidad,
              inicioFuente: pz.inicio,
              finFuente: pz.fin,
              duracionFuente: e.c.duracion,
              ...(pz.velocidad !== 1 ? { velocidad: pz.velocidad } : {}),
              reversa: pz.reversa,
              volumen: aj?.volumen ?? 1,
              silencio: !!aj?.silencio,
              ...fundidosDeTramo(recPos, pz, aj),
              origenClip: pz.nombre,
              bloque: e.id,
              esSeparado: false
            }
          })
      : []
    const detached = rec.audios.map(
      (a): AudioClip => ({
        id: a.id,
        nombre: nombreDeAudio(a, rec.ajustes),
        src: a.src,
        desde: a.en,
        hasta: a.en + Math.max(0.2, durPista(a) || 0.2),
        inicioFuente: a.inicio,
        finFuente: a.fin,
        ...(a.velocidad ? { velocidad: a.velocidad } : {}),
        reversa: a.reversa,
        volumen: a.volumen,
        silencio: a.silencio,
        fadeIn: a.fadeIn,
        fadeOut: a.fadeOut,
        ducking: a.ducking,
        origenClip: a.origenClip,
        carril: a.carril,
        esSeparado: true
      })
    )
    return [...base, ...detached]
  }, [rec.datos, recPos, rec.audios, rec.ajustes])

  /** Las filas de audio como las pinta la línea (voz + añadidas por solape/carril elegido). */
  const carrilesAudioCalc = useMemo(() => repartirCarrilesAudio(audiosMostrados), [audiosMostrados])

  /** La fila (`voz` o número) donde cae una pieza de audio, para su silencio/candado propios. */
  function carrilDeAudio(a: AudioClip): string {
    return String(carrilesAudioCalc.find((c) => c.items.some((x) => x.id === a.id))?.key ?? '')
  }

  /** La fila de este audio está bloqueada (o toda la pista de audio, la marca vieja `pistaAudio`). */
  function audioPistaBloqueada(a: AudioClip): boolean {
    if (rec.pistaAudio?.bloqueada) return true
    return !!rec.audioPistas?.[carrilDeAudio(a)]?.bloqueada
  }

  const snapPuntos = useMemo(() => {
    if (!recPos) return [m.reloj.get()]
    const pts = [m.reloj.get()]
    recPos.eff.forEach((b, j) => {
      const s = recPos.S[j]
      pts.push(s, s + b.d)
    })
    rec.audios.forEach((a) => {
      pts.push(a.en, a.en + (durPista(a) || 0.2))
    })
    for (const x of [...rec.imagenes, ...rec.efectos]) pts.push(x.desde, x.hasta)
    return pts
  }, [recPos, rec.audios, rec.imagenes, rec.efectos, m.reloj])

  const clipNombreSel = selClip
    ? (recPos?.eff.find((x) => x.id === selClip)?.c.nombre ?? selClip.split('#')[0])
    : undefined
  /** Lo que se puede cambiar del clip elegido: una foto no tiene audio que separar ni que subir. */
  const controlesSel = controlesDeClip(
    rec.datos?.clips.find((c) => c.nombre === (rec.ajustes[clipNombreSel ?? '']?.fuente ?? clipNombreSel))?.tipo
  )
  const audioSeparadoSel = audioSel ? rec.audios.find((a) => a.id === audioSel) : undefined
  const audiosMultiSel =
    audioSelIds.length > 1
      ? audioSelIds.map((id) => rec.audios.find((a) => a.id === id)).filter((x): x is NonNullable<typeof x> => !!x)
      : []
  /** El audio enlazado de los clips elegidos: se ve elegido con ellos, porque va con ellos. */
  const bloquesSel = new Set([selClip, ...selExtra].filter((x): x is string => !!x))
  const audiosEnlazadosSel = bloquesSel.size
    ? audiosMostrados.filter((a) => !a.esSeparado && a.bloque && bloquesSel.has(a.bloque)).map((a) => a.id)
    : []
  const pistaAudioSilenciada = useMemo(
    () => audiosMostrados.length > 0 && audiosMostrados.every((a) => a.silencio || (a.volumen ?? 1) <= 0.001),
    [audiosMostrados]
  )

  /** «Separar audio» / «Enlazar audio» del clip o de la pista elegida. Enlazar quita todas las pistas separadas del
   *  clip, no solo la elegida: si quedara alguna, sonaría doble con el clip. */
  function separarOEnlazarAudio() {
    const nombre = audioSeparadoSel?.origenClip ?? clipNombreSel
    if (nombre) alternarAudioDe(nombre)
  }

  /** «Separar audio» / «Enlazar audio» del clip `nombre` (barra, inspector o el menú del clic derecho). Al separar
   *  queda elegida su primera pista, que ya se edita sola; al enlazar, el clip, que lleva su audio consigo. */
  function alternarAudioDe(nombre: string) {
    if (!rec.datos) return
    if (rec.audios.some((a) => a.origenClip === nombre)) {
      rec.mutar((p) => ({ ...p, ...enlazarAudioEnEdicion(p, nombre) }))
      rec.seleccionar({ tipo: 'clip', id: recPos?.eff.find((e) => e.c.nombre === nombre)?.id ?? nombre })
      return
    }
    if (!recPos?.eff.some((e) => e.c.nombre === nombre)) return
    const clips = rec.datos.clips
    const idDe = idsSeparar(nombre)
    rec.mutar((p) => {
      const r = separarAudioEnEdicion(clips, p, nombre, idDe)
      return r.audios === p.audios ? p : { ...p, ...r }
    })
    rec.seleccionar({ tipo: 'audio', id: idDe(0) })
  }

  /** El parche de audio sobre la pieza `a`: si es pista separada, por id; si aún va enlazada al clip, primero se
   *  separa el audio del clip (un PistaAudio por tramo) y el parche cae solo en la pieza que se tocó — así cada
   *  pedazo queda independiente. */
  function parcheAudio(p: SnapshotEdicion, a: AudioClip, patch: (x: PistaAudio) => PistaAudio): SnapshotEdicion {
    const ref = refDe(a)
    if (!ref || !rec.datos) return p
    // Un arrastre separa una sola vez: en los pasos siguientes el tramo ya es la pista de su clip en ese segundo.
    return { ...p, ...parchearAudioEnEdicion(rec.datos.clips, p, ref, idsSeparar(a.origenClip ?? 'x'), patch) }
  }

  function audioVolumenDirecto(a: AudioClip, volumen: number, fase: 'inicio' | 'mover' | 'fin') {
    if (audioPistaBloqueada(a)) return
    if (fase === 'inicio') {
      rec.arrastreInicio()
      return
    }
    const silencio = volumen <= 0.001
    rec.arrastreMover((p) => parcheAudio(p, a, (x) => ({ ...x, volumen, silencio })))
    if (fase === 'fin') rec.arrastreFin()
  }

  function audioFadeDirecto(a: AudioClip, lado: 'ini' | 'fin', segs: number, fase: 'inicio' | 'mover' | 'fin') {
    if (audioPistaBloqueada(a)) return
    if (fase === 'inicio') {
      rec.arrastreInicio()
      return
    }
    const campo = lado === 'ini' ? 'fadeIn' : 'fadeOut'
    rec.arrastreMover((p) => parcheAudio(p, a, (x) => ({ ...x, [campo]: segs })))
    if (fase === 'fin') rec.arrastreFin()
  }

  function audioMoverDirecto(
    a: AudioClip,
    nuevoDesde: number,
    fase: 'inicio' | 'mover' | 'fin',
    opt?: { porSeg: number; sinSnap: boolean }
  ) {
    if (!a.esSeparado || audioPistaBloqueada(a)) return
    if (fase === 'inicio') {
      arrastreCuerpoRef.current = { edges: [a.desde, a.hasta] }
      rec.arrastreInicio()
      return
    }
    const durPieza = Math.max(0.2, a.hasta - a.desde)
    let enUse = Math.max(0, nuevoDesde)
    if (rec.snap && !opt?.sinSnap) {
      const propios = arrastreCuerpoRef.current?.edges ?? [a.desde, a.hasta]
      const base = snapPuntos.filter((pt) => Math.abs(pt - propios[0]) > 0.011 && Math.abs(pt - propios[1]) > 0.011)
      // Imán por los dos bordes: además de pegar el inicio, el final de la pieza pega con los bordes ajenos.
      const puntos = [...base, ...base.map((p) => p - durPieza)]
      const s = snapTiempo(enUse, {
        activo: true,
        puntos,
        porSeg: opt?.porSeg ?? 40,
        umbral: Math.min(0.3, 12 / (opt?.porSeg ?? 40))
      })
      enUse = s.t
      setSnapGuia(s.snapped && fase === 'mover' ? s.t : null)
    } else {
      setSnapGuia(null)
    }
    enUse = Math.round(enUse * 100) / 100
    rec.arrastreMover((p) => {
      if (arrastreCuerpoRef.current) arrastreCuerpoRef.current.edges = [enUse, enUse + durPieza]
      return {
        ...p,
        audios: p.audios.map((x) => (x.id === a.id ? { ...x, en: enUse } : x))
      }
    })
    if (fase === 'fin') {
      arrastreCuerpoRef.current = null
      setSnapGuia(null)
      rec.arrastreFin()
    }
  }

  /** Soltar un audio sobre otra fila: le fija su `carril`; `'voz'` lo devuelve a la fila del audio de los clips. */
  function audioCarrilDirecto(a: AudioClip, carril: number | 'voz') {
    const item = rec.audios.find((x) => x.id === a.id)
    if (!item || audioPistaBloqueada(a)) return
    if (carril === 'voz' && !item.origenClip) return // la música y los efectos no van a la fila de la voz
    // La fila destino también manda: no se puede meter una pieza en una fila bloqueada.
    if (rec.audioPistas?.[String(carril)]?.bloqueada) return
    const destino = carril === 'voz' ? 'voz' : String(carril)
    const silenciada = !!rec.audioPistas?.[destino]?.silenciada
    rec.mutar((p) => {
      const audioPistas = silenciada ? { ...(p.audioPistas ?? {}) } : p.audioPistas
      const prev = audioPistas?.[destino]
      if (silenciada && prev) {
        const mudos = [...new Set([...(prev.mudos ?? []), a.id])]
        audioPistas![destino] = { ...prev, mudos }
      }
      return {
        ...p,
        ...(audioPistas ? { audioPistas } : {}),
        audios: p.audios.map((x) =>
          x.id === a.id
            ? { ...x, carril: carril === 'voz' ? undefined : carril, ...(silenciada ? { silencio: true } : {}) }
            : x
        )
      }
    })
  }

  function audioBordeDirecto(
    a: AudioClip,
    lado: 'ini' | 'fin',
    dt: number,
    fase: 'inicio' | 'mover' | 'fin',
    opt?: { porSeg: number; sinSnap: boolean }
  ) {
    if (!a.esSeparado || audioPistaBloqueada(a)) return
    const item = rec.audios.find((x) => x.id === a.id)
    if (!item) return
    // `dt` es de la línea; a velocidad `vel`, cada segundo de línea son `vel` de fuente.
    const vel = velocidadDe(item)
    if (fase === 'inicio') {
      const durAct = durPista(item) || 10
      const puntos = snapPuntos.filter((pt) => Math.abs(pt - (lado === 'ini' ? item.en : item.en + durAct)) > 0.01)
      arrastreAudioRef.current = {
        id: item.id,
        inicio: item.inicio,
        fin: item.fin > item.inicio ? item.fin : item.inicio + durAct * vel,
        en: item.en,
        // El borde derecho llega hasta el final del archivo, si se sabe cuánto dura.
        durFuente: Math.max(item.fin, item.inicio + durAct * vel, durArchivo(item.src) ?? 600),
        puntosSnap: puntos
      }
      rec.arrastreInicio()
      return
    }
    const ini = arrastreAudioRef.current
    if (!ini || ini.id !== a.id) return
    const recorte = (d: number) => moverBorde({ ...item, ...ini }, lado, d, ini.durFuente)
    // Dónde queda en la línea el borde agarrado; sus topes, los de `moverBorde`, son donde queda si se lleva muy lejos.
    const queda = (d: number) => {
      const x = { ...item, ...ini, ...recorte(d) }
      return lado === 'ini' ? x.en : x.en + Math.max(0.2, durPista(x))
    }
    const topes = [queda(Number.NEGATIVE_INFINITY), queda(Number.POSITIVE_INFINITY)]
    const iman = imanDeBorde(queda(0), dt, topes, ini.puntosSnap, opt)
    setSnapGuia(fase === 'mover' ? iman.guia : null)
    const cambio = recorte(iman.dt)
    rec.arrastreMover((p) => ({
      ...p,
      audios: p.audios.map((x) => (x.id === item.id ? { ...x, ...cambio } : x))
    }))
    if (fase === 'fin') {
      arrastreAudioRef.current = null
      setSnapGuia(null)
      rec.arrastreFin()
    }
  }

  /** Silencia/activa una fila de audio concreta (`voz` o número), con el parlante de cada pista.
   *  Al silenciar se anotan en `mudos` solo las piezas que la fila apagó, para no revivir las mudas a mano. */
  function toggleSilencioAudio(carril: number | 'voz') {
    if (!rec.datos) return
    const clave = String(carril)
    const lane = carrilesAudioCalc.find((c) => String(c.key) === clave)
    if (!lane?.items.length) return
    const est = rec.audioPistas?.[clave]
    const silenciada = !!est?.silenciada || lane.items.every((a) => a.silencio || (a.volumen ?? 1) <= 0.001)
    rec.mutar((p) => {
      const audioPistas = { ...(p.audioPistas ?? {}) }
      const prev = audioPistas[clave]
      const limpiar = (e: EstadoPistaAudio) => {
        const n: EstadoPistaAudio = { ...e }
        delete n.silenciada
        delete n.mudos
        if (!n.oculta && !n.bloqueada) delete audioPistas[clave]
        else audioPistas[clave] = n
      }
      if (silenciada) {
        const mudos = new Set(prev?.mudos ?? [])
        const ajustes = { ...p.ajustes }
        const audios = p.audios.map((x) => {
          const it = lane.items.find((l) => l.id === x.id && l.esSeparado)
          if (!it || !mudos.has(it.id)) return x
          return { ...x, silencio: false, volumen: x.volumen > 0.001 ? x.volumen : 1 }
        })
        for (const it of lane.items) {
          if (it.esSeparado || !mudos.has(it.id) || !it.origenClip) continue
          const aj = ajustes[it.origenClip]
          if (aj) ajustes[it.origenClip] = { ...aj, silencio: false, volumen: aj.volumen > 0.001 ? aj.volumen : 1 }
        }
        if (prev) limpiar(prev)
        return { ...p, audioPistas: Object.keys(audioPistas).length ? audioPistas : undefined, ajustes, audios }
      }
      const mudos: string[] = []
      const ajustes = { ...p.ajustes }
      const audios = p.audios.map((x) => {
        const it = lane.items.find((l) => l.id === x.id && l.esSeparado)
        if (!it || x.silencio || (x.volumen ?? 1) <= 0.001) return x
        mudos.push(it.id)
        return { ...x, silencio: true }
      })
      for (const it of lane.items) {
        if (it.esSeparado || !it.origenClip) continue
        const aj = ajustes[it.origenClip]
        if (!aj || aj.silencio || (aj.volumen ?? 1) <= 0.001) continue
        if (!mudos.includes(it.id)) mudos.push(it.id)
        ajustes[it.origenClip] = { ...aj, silencio: true }
      }
      audioPistas[clave] = { ...prev, silenciada: true, mudos }
      return { ...p, audioPistas, ajustes, audios }
    })
  }

  /** Bloquea/desbloquea una fila de audio (`voz` o número): con el candado nadie la mueve, la corta ni la duplica. */
  function toggleBloquearAudio(carril: number | 'voz') {
    rec.mutar((p) => {
      const clave = String(carril)
      const audioPistas = { ...(p.audioPistas ?? {}) }
      const prev = audioPistas[clave]
      const n: EstadoPistaAudio = { ...prev }
      if (n.bloqueada) delete n.bloqueada
      else n.bloqueada = true
      if (!n.oculta && !n.silenciada && !n.bloqueada && !n.mudos?.length) delete audioPistas[clave]
      else audioPistas[clave] = n
      return { ...p, audioPistas: Object.keys(audioPistas).length ? audioPistas : undefined }
    })
  }

  // Los avisos de las capas del estilo que se editan (issue 186): un texto que no cabe ni con la letra mínima (la
  // plantilla lo recorta), y dos del mismo tipo en el mismo lugar a la vez. Se miden al escribir, con la regla del
  // servidor y la plantilla (`shared/recortes.ts`).
  const avisosDeCapas = useMemo(() => {
    const filas = [
      ...(rec.textos ?? [])
        .filter((t) => t.ref && t.editable)
        .map((t) => ({
          id: t.id,
          tipo: t.capa ?? 'texto',
          lugar: t.lugar,
          desde: t.desde,
          hasta: t.hasta,
          noCabe: noCabeLaFila(t)
        })),
      ...(rec.subtitulos ?? [])
        .filter((s) => s.ref && s.editable)
        .map((s) => ({
          id: s.id,
          tipo: 'subtitulo',
          lugar: s.lugar,
          desde: s.inicio,
          hasta: s.fin,
          noCabe: noCabeLaFila({ ...s, subtitulo: true })
        }))
    ]
    const tapan = seTapan(filas)
    const avisos = new Map<string, string[]>()
    for (const f of filas) {
      const a = [...(f.noCabe ? [tx.avisoNoCabe] : []), ...(tapan.has(f.id) ? [tx.avisoSeTapa] : [])]
      if (a.length) avisos.set(f.id, a)
    }
    return avisos
  }, [rec.textos, rec.subtitulos, tx])

  const textosMostrados = useMemo<TextoClip[]>(() => {
    if (!rec.datos?.clips.length) return []
    const txs: TextoClip[] = (rec.textos ?? []).map((t) => ({
      id: t.id,
      tipo: 'texto',
      texto: t.material?.nombre ?? t.texto,
      desde: t.desde,
      hasta: t.hasta,
      ...(t.fila !== undefined ? { fila: t.fila } : {}),
      ...(t.ref && !t.editable ? { fija: true } : {}),
      ...(t.capa ? { capa: t.capa } : {}),
      ...(t.ref && t.editable ? { delEstilo: true, cambiada: capaCambiada(t) } : {}),
      // Una foto o un clip del estilo (issue 662): se cambia en el inspector, pero su tramo no se mueve aquí.
      ...(t.hueco ? { seCambia: true, cambiada: !!t.material } : {}),
      ...(t.falta || t.sinSitio ? { aviso: t.falta ? tx.faltaSuArchivo : tx.materialSinSitio(t.sinSitio ?? '') } : {}),
      ...(avisosDeCapas.has(t.id) ? { aviso: avisosDeCapas.get(t.id)?.join(' · ') } : {})
    }))
    const sbs: TextoClip[] = (rec.subtitulos ?? []).map((s) => ({
      id: s.id,
      tipo: 'sub',
      texto: s.texto,
      desde: s.inicio,
      hasta: s.fin,
      ...(s.fila !== undefined ? { fila: s.fila } : {}),
      ...(s.ref && !s.editable ? { fija: true } : {}),
      ...(s.ref && s.editable ? { delEstilo: true, cambiada: capaCambiada(s) } : {}),
      ...(avisosDeCapas.has(s.id) ? { aviso: avisosDeCapas.get(s.id)?.join(' · ') } : {})
    }))
    return [...txs, ...sbs]
  }, [rec.datos, rec.textos, rec.subtitulos, avisosDeCapas, tx])

  const imagenesMostradas = useMemo<TextoClip[]>(() => {
    const filas = filasDeImagenes(rec.imagenes)
    return rec.imagenes.map((im, i) => ({
      id: im.id,
      tipo: 'imagen',
      texto: nombreDeImagen(im),
      desde: im.desde,
      hasta: im.hasta,
      fila: filas[i],
      ...(archivoEncima(im.src) === 'falta' ? { aviso: tx.faltaSuArchivo } : { foto: urlEncima(im.src) })
    }))
  }, [rec.imagenes, archivoEncima, urlEncima, tx])

  function agregarTexto(plantilla: PlantillaTexto = 'titulo', en?: number) {
    if (!rec.datos) return
    const desde = Math.max(0, Math.round((en ?? marca ?? m.reloj.get()) * 100) / 100)
    const hasta =
      Math.round(Math.min(Math.max(desde + 2.5, desde + 0.5), Math.max(desde + 2.5, duracionMostrada || 30)) * 100) /
      100
    const nuevo = {
      id: `txt-${Date.now().toString(36)}`,
      texto: tx.nuevoTitulo,
      desde,
      hasta,
      plantilla,
      animacion: MEDIDAS_SUB.animacion,
      // Con sus parámetros: la animación de 22.C2, con entrada y salida (sin ellos sería la de antes).
      anim: { dur: MEDIDAS_SUB.animaciones[MEDIDAS_SUB.animacion].dur },
      x: 0.5,
      y: 0.22,
      escala: 1,
      // Su propia letra (la de omisión del cuadro): ya no cambia con el tamaño de los subtítulos.
      tamano: tamanoTextoNuevo(cuadroVideo(rec.formato, rec.exportar?.resolucion)),
      color: COLOR_TEXTO_DEFECTO,
      ...(plantilla === 'pill' ? { fondo: COLOR_FONDO_PILL_DEFECTO } : {})
    }
    rec.mutar((p) => ({ ...p, textos: [...(p.textos ?? []), nuevo] }))
    rec.seleccionar({ tipo: 'texto', id: nuevo.id })
  }

  function textoMoverDirecto(
    tc: TextoClip,
    nuevoDesde: number,
    fase: 'inicio' | 'mover' | 'fin',
    opt?: { porSeg: number; sinSnap: boolean; fila?: number }
  ) {
    if (fase === 'inicio') {
      arrastreCuerpoRef.current = { edges: [tc.desde, tc.hasta], imagenes: rec.imagenes, efectos: rec.efectos }
      rec.arrastreInicio()
      return
    }
    const dur = Math.max(MINIMO[tc.tipo], tc.hasta - tc.desde)
    let desdeUse = Math.max(0, nuevoDesde)
    if (rec.snap && !opt?.sinSnap) {
      const propios = arrastreCuerpoRef.current?.edges ?? [tc.desde, tc.hasta]
      const base = snapPuntos.filter((pt) => Math.abs(pt - propios[0]) > 0.011 && Math.abs(pt - propios[1]) > 0.011)
      const puntos = [...base, ...base.map((p) => p - dur)]
      const s = snapTiempo(desdeUse, {
        activo: true,
        puntos,
        porSeg: opt?.porSeg ?? 40,
        umbral: Math.min(0.3, 12 / (opt?.porSeg ?? 40))
      })
      desdeUse = s.t
      setSnapGuia(s.snapped && fase === 'mover' ? s.t : null)
    } else setSnapGuia(null)
    const dR = Math.round(desdeUse * 100) / 100
    const fila = Number.isFinite(opt?.fila) ? Math.max(0, Math.min(23, Math.round(opt!.fila as number))) : undefined
    const { imagenes = [], efectos: deAntes = [] } = arrastreCuerpoRef.current ?? {}
    rec.arrastreMover((p) => {
      if (tc.tipo === 'efecto') return { ...p, efectos: moverEfecto(deAntes, tc.id, dR, fila ?? tc.fila ?? 0) }
      if (tc.tipo === 'imagen') return { ...p, imagenes: moverEnLinea(imagenes, tc.id, dR, fila ?? tc.fila ?? 0) }
      if (arrastreCuerpoRef.current) arrastreCuerpoRef.current.edges = [dR, dR + dur]
      // Una capa del estilo se mueve por su camino (`editarCapa`): sin cambiar de fila, que no se guarda.
      if (tc.delEstilo) return editarCapa(p, tc.id, { desde: dR, hasta: Math.round((dR + dur) * 100) / 100 })
      if (tc.tipo === 'texto') {
        return {
          ...p,
          textos: (p.textos ?? []).map((x) =>
            x.id === tc.id
              ? { ...x, desde: dR, hasta: Math.round((dR + dur) * 100) / 100, ...(fila !== undefined ? { fila } : {}) }
              : x
          )
        }
      }
      return {
        ...p,
        subtitulos: (p.subtitulos ?? []).map((x) => {
          if (x.id !== tc.id) return x
          const delta = dR - x.inicio
          return {
            ...x,
            inicio: dR,
            fin: Math.round((dR + dur) * 100) / 100,
            ...(x.palabras
              ? {
                  palabras: x.palabras.map((w) => ({
                    ...w,
                    s: Math.round((w.s + delta) * 100) / 100,
                    e: Math.round((w.e + delta) * 100) / 100
                  }))
                }
              : {}),
            ...(fila !== undefined ? { fila } : {})
          }
        })
      }
    })
    if (fase === 'fin') {
      arrastreCuerpoRef.current = null
      setSnapGuia(null)
      rec.arrastreFin()
    }
  }

  function textoBordeDirecto(
    tc: TextoClip,
    lado: 'ini' | 'fin',
    dt: number,
    fase: 'inicio' | 'mover' | 'fin',
    opt?: { porSeg: number; sinSnap: boolean }
  ) {
    if (fase === 'inicio') {
      arrastreTextoRef.current = {
        id: tc.id,
        desde: tc.desde,
        hasta: tc.hasta,
        puntosSnap: snapPuntos.filter((pt) => Math.abs(pt - (lado === 'ini' ? tc.desde : tc.hasta)) > 0.01)
      }
      rec.arrastreInicio()
      return
    }
    const ini = arrastreTextoRef.current
    if (!ini || ini.id !== tc.id) return
    // El inicio va del segundo 0 a su mínimo antes del final; el final crece sin tope, también el de una imagen encima.
    const min = MINIMO[tc.tipo]
    const [lo, hi] = lado === 'ini' ? [0, ini.hasta - min] : [ini.desde + min, Number.POSITIVE_INFINITY]
    const iman = imanDeBorde(ini[lado === 'ini' ? 'desde' : 'hasta'], dt, [lo, hi], ini.puntosSnap, opt)
    setSnapGuia(fase === 'mover' ? iman.guia : null)
    const v = Math.round(clamp(ini[lado === 'ini' ? 'desde' : 'hasta'] + iman.dt, lo, hi) * 100) / 100
    const [nIni, nFin] = lado === 'ini' ? [v, ini.hasta] : [ini.desde, v]
    if (tc.tipo === 'imagen') cambiarEncima(tc.id, { desde: nIni, hasta: nFin }, true)
    else if (tc.tipo === 'efecto')
      efectos.cambiar(tc.id, (ef) => conCambioEfecto(ef, { desde: nIni, hasta: nFin }), true)
    else
      rec.arrastreMover((p) => {
        if (tc.delEstilo) return editarCapa(p, tc.id, { desde: nIni, hasta: nFin })
        if (tc.tipo === 'texto') {
          return {
            ...p,
            textos: (p.textos ?? []).map((x) => (x.id === tc.id ? { ...x, desde: nIni, hasta: nFin } : x))
          }
        }
        return {
          ...p,
          subtitulos: (p.subtitulos ?? []).map((x) =>
            x.id === tc.id ? { ...x, inicio: nIni, fin: nFin, palabras: repartirPalabras(x.texto, nIni, nFin) } : x
          )
        }
      })
    if (fase === 'fin') {
      arrastreTextoRef.current = null
      setSnapGuia(null)
      rec.arrastreFin()
    }
  }

  function descargarSrt() {
    const srt = exportSrt(rec.subtitulos ?? [])
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'subtitulos.srt'
    a.click()
    URL.revokeObjectURL(url)
  }

  async function importarArchivoSrt(file: File | undefined) {
    if (!file) return
    const txt = await file.text()
    const items = parseSrt(txt)
    if (!items.length) return
    rec.mutar((p) => ({ ...p, subtitulos: [...soloDelEstilo(p.subtitulos), ...items] }))
    rec.seleccionar({ tipo: 'sub', id: items[0].id })
    setSubsAbierto(false)
  }

  /**
   * El estilo de los subtítulos al poner los primeros del proyecto: con el máximo de renglones de la tabla. Un proyecto
   * que ya tenía subtítulos sin `renglones` (los de antes) sigue sin límite, como se exportó siempre.
   */
  function estiloDeLosPrimeros(p: { subtitulos?: { ref?: boolean }[]; subEstilo?: EstiloSubtitulo }) {
    if (p.subEstilo?.renglones || (p.subtitulos ?? []).some((s) => !s.ref)) return p.subEstilo
    return { ...p.subEstilo, renglones: MEDIDAS_SUB.renglones }
  }

  /** «Auto-subtítulos». Desde el panel Medios (`avisar`), el error sale en un aviso: su inspector puede no estar abierto. */
  async function generarAutoSubtitulos(avisar = false) {
    setGenerandoSubs(true)
    setErrorSubs('')
    try {
      // El servidor pone las líneas sobre el montaje guardado (Spec 15.E): lo que falte por guardar va antes.
      if (rec.dirty && !(await rec.guardarAhora())) throw new Error(tx.noGuardeAntes)
      const r = await api<{ ok: boolean; idioma?: string; subtitulos: SubtituloItem[] }>('/api/recortes/subtitulos', {
        ...rec.donde
      })
      if (r.subtitulos?.length) {
        rec.mutar((p) => ({
          ...p,
          subEstilo: estiloDeLosPrimeros(p),
          subtitulos: [...soloDelEstilo(p.subtitulos), ...r.subtitulos]
        }))
        rec.seleccionar({ tipo: 'sub', id: r.subtitulos[0].id })
        setSubsAbierto(false)
      }
    } catch (e) {
      setErrorSubs(mensaje(e))
      if (avisar) toast.error(tx.noGenereSubtitulos, { descripcion: mensaje(e) })
    } finally {
      setGenerandoSubs(false)
    }
  }

  const editar: Editar | undefined = rec.datos
    ? {
        onBorde: bordeRecorte,
        onUnion: (i) => {
          // `i` es la unión en el tiempo de salida (tras los bloques que el corte dejó fuera): la ⋮ abre/cierra su panel.
          rec.seleccionar(selUnion === i ? null : { tipo: 'union', index: i })
          rec.marcar(undefined)
        },
        // La que se exporta: ni un corte ni una que no cabe entre sus dos bloques lo son.
        union: (i) => (recPos?.trans[i] ? nombreUnion(recPos.eff[i].transicion) : ''),
        onMarca: marcar,
        marca,
        marcaPista,
        dividir: dividirEnMarca,
        puedeDividir: !!recPos?.eff.length,
        alLado: ladoDeMarca,
        onSepararAudio: separarOEnlazarAudio,
        onAlternarAudio: alternarAudioDe,
        puedeSepararAudio: !!((clipNombreSel && controlesSel.audio) || audioSeparadoSel?.origenClip),
        audioYaSeparado: !!(
          audioSeparadoSel?.origenClip ||
          (clipNombreSel && rec.audios.some((a) => a.origenClip === clipNombreSel))
        ),
        onEliminar: borrarSel,
        puedeEliminar: !!(marca !== undefined || selClip || audioSel || textoSel || subSel || imagenSel || efectoSel),
        onDuplicar: () => {
          if (efectoSel) efectos.duplicar()
          else if (imagenSel) duplicarImagenSel()
          else if (textoSel || subSel) duplicarTextoSel()
          else if (audioSel && rec.audios.some((a) => a.id === audioSel)) duplicarAudioSel()
          else duplicarClipSel()
        },
        puedeDuplicar:
          !!textoSel ||
          !!subSel ||
          !!imagenSel ||
          !!efectoSel ||
          (!!clipNombreSel && !rec.pistaVideo?.bloqueada) ||
          (!!(audioSel && rec.audios.some((a) => a.id === audioSel)) && !rec.pistaAudio?.bloqueada),
        onCongelar: congelarEnCabezal,
        puedeCongelar: !!recPos?.eff.length,
        onReordenar: reordenarClip,
        seleccionExtra: selExtra,
        onToggleMulti: toggleMultiClip,
        videoOculto: !!rec.pistaVideo?.oculta,
        videoBloqueado: !!rec.pistaVideo?.bloqueada,
        onToggleOcultarVideo: () =>
          rec.mutar((p) => ({ ...p, pistaVideo: { ...p.pistaVideo, oculta: !p.pistaVideo?.oculta } })),
        onToggleBloquearVideo: () =>
          rec.mutar((p) => ({ ...p, pistaVideo: { ...p.pistaVideo, bloqueada: !p.pistaVideo?.bloqueada } })),
        pistaAudioSilenciada: !!rec.pistaAudio?.silenciada || pistaAudioSilenciada,
        audioBloqueado: !!rec.pistaAudio?.bloqueada,
        onToggleSilencioPista: toggleSilencioAudio,
        onToggleBloquearAudio: toggleBloquearAudio,
        onAgregarTexto: () => agregarTexto(),
        onSoltarMedio: soltarMedio,
        onSoltarArchivos: (archivos, t, encima) => void soltarArchivos(archivos, t, encima),
        onAbrirSubtitulos: () => {
          setSubsAbierto((v) => !v)
          if (!subSel && rec.subtitulos.length) rec.seleccionar({ tipo: 'sub', id: rec.subtitulos[0].id })
          else if (subSel) rec.seleccionar(null)
        },
        onTextoMover: textoMoverDirecto,
        onTextoBorde: textoBordeDirecto,
        onAudioVolumen: audioVolumenDirecto,
        onAudioFade: audioFadeDirecto,
        onAudioMover: audioMoverDirecto,
        onAudioCarril: audioCarrilDirecto,
        onAudioBorde: audioBordeDirecto,
        undo: rec.undo,
        redo: rec.redo,
        canUndo: rec.canUndo,
        canRedo: rec.canRedo,
        snap: rec.snap,
        onToggleSnap: rec.toggleSnap,
        snapPuntos,
        snapGuia
      }
    : undefined

  // Lo que suena, como archivo de la carpeta: la onda de la línea de tiempo y el sonido al recorrerla.
  const base = `/api/sessions/${sessionId}/vivo/`
  const pistas: Pista[] = useMemo(
    () =>
      m.audios
        .filter((a) => a.src.startsWith(base))
        .map(({ src, ...a }) => ({ ...a, ruta: decodeURIComponent(src.slice(base.length)) })),
    [m.audios, base]
  )
  const sonar = useSonido(sessionId, pistas, m.silencio)

  // Recorrer arrastrando: el cabezal va con el ratón y el video, a cada cuadro de pantalla, al último segundo pedido.
  const pendiente = useRef<number | null>(null)
  function irA(pedido: number, o: { recorriendo: boolean; fin?: boolean }) {
    const destino = destinoCabezal(
      pedido,
      enVistaEditor ? { total: duracionMostrada, motorEnVivo: rec.datos?.modo === 'post' } : undefined
    )
    const t = destino.t
    if (!m.visible) props.onVer()
    if (rec.datos && m.rango) m.setRango(undefined) // en clips, un clic nuevo suelta el tramo marcado para la tijera
    // En clips, la vista previa muestra el fotograma del segundo pedido: al hacer clic o al soltar el arrastre, y
    // mientras se arrastra, cada uno que le dé tiempo de buscar (`recorrer`).
    if (rec.datos && (!o.recorriendo || o.fin)) setVer(t)
    if (o.recorriendo && !o.fin) {
      if (m.playing) m.pausa()
      if (rec.datos) recCtl.current?.recorrer(t)
      sonar(t)
    }
    m.reloj.set(t)
    if (!destino.monitor) return
    if (pendiente.current === null)
      requestAnimationFrame(() => {
        if (pendiente.current !== null) m.ir(pendiente.current)
        pendiente.current = null
      })
    pendiente.current = t
  }

  // Lo elegido: una escena, un elemento del cuadro o un tramo. Elegir uno quita los otros.
  const [elegida, setElegida] = useState<string>()
  const [pieza, setPieza] = useState<string>()
  useEffect(() => {
    if (ref?.elegido.tipo !== 'escena') setElegida(undefined)
    if (ref?.elegido.tipo !== 'elemento') {
      m.soltar()
      setPieza(undefined)
    }
    if (ref?.elegido.tipo !== 'tramo') m.setRango(undefined)
  }, [ref])

  /** Una escena como la lee el agente: su número, la clave con que la nombran los archivos del estilo y su tramo. */
  function comoEscena(c: Clip, i: number): EscenaDelContexto {
    const n = i + 1
    const clave = c.escena ?? (tomas.some((b) => b.id === c.id) ? c.id : undefined)
    // Sin nombre propio lleva el de su número, en el idioma de ahora: ese no se manda.
    const nombre = c.nombre && ![tx.escenaN(n), `Escena ${n}`].includes(c.nombre) ? { nombre: c.nombre } : {}
    return { n, ...(clave ? { clave } : {}), ...nombre, desde: seg(c.desde), hasta: seg(c.hasta) }
  }
  const escenasDelContexto = () =>
    enVistaEditor && recPos ? escenasDeClips(recPos.eff, recPos.escenas) : escenasMostradas.map(comoEscena)

  // Lo elegido en el Editor cuenta como «esto», también al salir de su vista: su etiqueta en el chat lo dice y lo quita.
  const delEditor = (): Elegido | undefined =>
    elegidoEnEditor(rec.seleccion, {
      bloques: recPos ?? undefined,
      audios: audiosMostrados,
      capas: [...textosMostrados, ...imagenesMostradas, ...efectos.mostrados],
      voz: lineasVoz,
      subtitulosPropios: rec.datos?.subtitulosPropios
    })
  /** Al agente, un efecto se le nombra siempre igual, no en el idioma de la pantalla. */
  const paraElAgente = (e?: Elegido): Elegido | undefined => {
    const efecto = e?.tipo === 'efecto' ? rec.efectos.find((ef) => ef.id === e.id) : undefined
    return e?.tipo === 'efecto' && efecto ? { ...e, texto: NOMBRES_EFECTO_AGENTE[efecto.tipo] } : e
  }
  // Al mandar un mensaje, y solo entonces, se lee lo que hay delante (`mandar.ts`).
  useParteDelEstudio(sessionId, {
    leer() {
      const t = m.reloj.get()
      const hay = duracionMostrada > 0
      const deVideo = m.modo === 'render' ? 'exportado' : m.modo === 'vivo' ? 'video' : undefined
      return {
        // «Motor» y «En vivo» son el video sin exportar: `video`. En otra fase no se ve ninguno.
        vista: m.visible ? (enVistaEditor ? 'editor' : deVideo) : undefined,
        ...(hay ? { t: seg(t), total: seg(duracionMostrada), escena: escenaEn(escenasDelContexto(), t) } : {}),
        elegido: paraElAgente(delEditor())
      }
    },
    // La edición primero: también escribe las capas del estilo en la edición a mano.
    guardar: async () => (!rec.dirty || (await rec.guardarAhora())) && (await guardarEdicion(sessionId))
  })
  // Manda lo último que se eligió: un clip elegido después quita el tramo o el elemento de antes, y la etiqueta lo dice.
  useEffect(() => {
    if (enVistaEditor && rec.seleccion) ponerReferencia(sessionId)
  }, [rec.seleccion])
  const elegidoAhora = delEditor()
  const tipoElegido = elegidoAhora?.tipo
  const nombreDeElegido = elegidoAhora && nombreElegido(elegidoAhora)
  useEffect(() => {
    if (!tipoElegido || !nombreDeElegido) return etiquetar(sessionId)
    etiquetar(sessionId, {
      tipo: tipoElegido,
      nombre: nombreDeElegido,
      quitar: () => recRef.current.seleccionar(null)
    })
  }, [sessionId, tipoElegido, nombreDeElegido])
  useEffect(() => () => etiquetar(sessionId), [sessionId])

  // Lo que cambió en un turno se abre desde el chat (`FinDeTurno.tsx`): la vista Editor y, si se dice, una escena.
  const abrir = useRef((_?: string) => {})
  abrir.current = (escena) => {
    m.pausa()
    // El cabezal se mueve con la vista ya puesta: fuera de ella, los segundos son los de otro video.
    flushSync(() => setVistaClips('editor'))
    const i = escena === undefined ? -1 : (recPos?.eff.findIndex((e) => e.c.nombre === escena) ?? -1)
    if (i >= 0) irAhora.current(recPos!.S[i], { recorriendo: false })
  }
  const irAhora = useRef(irA)
  irAhora.current = irA
  const escenasAbribles = tieneEditorClips ? (recPos?.eff ?? []).map((e) => e.c.nombre).join('\n') : undefined
  useEffect(() => {
    if (escenasAbribles === undefined) return
    const escenas = [...new Set(escenasAbribles.split('\n').filter(Boolean))]
    return ponerEditor(sessionId, { escenas, abrir: (escena) => abrir.current(escena) })
  }, [sessionId, escenasAbribles])

  // El nombre de una referencia se lee al dibujarla: si cambia el idioma, cambia con él.
  function elegirEscena(c: Clip) {
    setElegida(c.id)
    const sinNombre = c.nombre === tx.escenaN(c.marca)
    ponerReferencia(sessionId, {
      get nombre() {
        const suya = textos('editor').escenaN(c.marca)
        return `${suya} · ${sinNombre ? suya : c.nombre}`
      },
      elegido: {
        tipo: 'escena',
        ...comoEscena(
          c,
          escenasMostradas.findIndex((x) => x.id === c.id)
        )
      }
    })
  }

  function elegirPieza(x: Clip & PiezaMotor) {
    setPieza(x.id)
    ponerReferencia(sessionId, {
      get nombre() {
        return `${nombreDePieza(x, m.duracion)} · ${mmss(x.desde)} – ${mmss(x.hasta)}`
      },
      elegido: {
        tipo: 'elemento',
        ...deQueEs(x),
        t: seg(x.desde),
        desde: seg(x.desde),
        hasta: seg(x.hasta)
      }
    })
  }

  al.current.elegido = (e) => {
    if (!e) return void (ref?.elegido.tipo === 'elemento' && ponerReferencia(sessionId))
    // Su pieza en la línea de tiempo: la que lo contiene o va dentro de él (los componentes de uno acaban en los del
    // otro) y se ve en ese segundo, o la más cercana.
    const dentro = (a: string, b: string) => a === b || a.endsWith(` › ${b}`)
    const suyas = e.clave ? piezasRef.current.filter((x) => dentro(e.clave!, x.clave) || dentro(x.clave, e.clave!)) : []
    const cerca = (x: Clip) => (e.t < x.desde ? x.desde - e.t : e.t > x.hasta ? e.t - x.hasta : 0)
    const suya = suyas.sort((a, b) => cerca(a) - cerca(b))[0]
    const queEs = deQueEs(e)
    ponerReferencia(sessionId, {
      get nombre() {
        const { tipos, elemento } = textos('editor')
        const que = e.texto || (tipos[e.tipo as keyof typeof tipos] ?? elemento)
        return `${[e.componentes[0], que].filter(Boolean).join(' · ')} · ${mmss(e.t, true)}`
      },
      elegido: {
        tipo: 'elemento',
        ...queEs,
        lugar: lugar(e.caja),
        t: seg(e.t),
        ...(suya && cerca(suya) < 1 ? { desde: seg(suya.desde), hasta: seg(suya.hasta) } : {})
      }
    })
    setPieza(suya && cerca(suya) < 1 ? suya.id : undefined)
  }

  function rango(r: [number, number] | undefined, fin?: boolean) {
    m.setRango(r)
    if (!r) return void (ref?.elegido.tipo === 'tramo' && ponerReferencia(sessionId))
    if (!fin) return
    const dentro = escenasDelContexto().filter((e) => e.hasta > r[0] && e.desde < r[1])
    ponerReferencia(sessionId, {
      get nombre() {
        return textos('editor').tramo(mmss(r[0], true), mmss(r[1], true))
      },
      elegido: {
        tipo: 'tramo',
        desde: seg(r[0]),
        hasta: seg(r[1]),
        escenas: dentro.map((e) => e.clave ?? String(e.n))
      }
    })
  }

  // Saltar de escena: a la anterior (o al principio de la que suena) y a la siguiente.
  const antes = escenasMostradas.length
    ? () => m.ir(escenasMostradas.findLast((c) => c.desde < m.reloj.get() - 0.25)?.desde ?? 0)
    : undefined
  const despues = escenasMostradas.length
    ? () =>
        (({ desde }) => m.ir(desde))(
          escenasMostradas.find((c) => c.desde > m.reloj.get() + 0.01) ?? { desde: m.reloj.get() }
        )
    : undefined

  // Las teclas, aquí y con el foco en el video: espacio, un cuadro con las flechas (un segundo con Shift), y Escape suelta.
  al.current.tecla = (code, shift) => {
    const paso = shift ? 1 : 1 / (m.info?.fps || 30)
    // En la vista Editor los atajos los lleva la vista previa en vivo.
    if (enVistaEditor && recCtl.current) {
      if (code === 'Space') recCtl.current.toggle()
      else if (code === 'ArrowLeft') recCtl.current.ir(m.reloj.get() - paso)
      else if (code === 'ArrowRight') recCtl.current.ir(m.reloj.get() + paso)
      else if (code === 'Escape') ponerReferencia(sessionId)
      return
    }
    if (code === 'Space') m.toggle()
    else if (code === 'ArrowLeft') m.ir(m.reloj.get() - paso)
    else if (code === 'ArrowRight') m.ir(m.reloj.get() + paso)
    else if (code === 'Escape') ponerReferencia(sessionId)
  }
  useEffect(() => {
    if (!m.visible) return
    const onKey = (e: KeyboardEvent) => {
      if (enVistaEditor && tecladoEnElChat(sessionId)) return
      const t = e.target as HTMLElement
      if (
        !['Space', 'ArrowLeft', 'ArrowRight', 'Escape'].includes(e.code) ||
        t.isContentEditable ||
        t.closest('input, textarea, select')
      )
        return
      if (e.code === 'Space' && t.closest('button')) return
      if (e.code === 'Escape' && !ref) return
      e.preventDefault()
      al.current.tecla(e.code, e.shiftKey)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [m.visible, !!ref, enVistaEditor, sessionId])

  // La pieza de subtítulos elegida en la línea de tiempo: solo ese estilo la tiene (video-explicativo), y el panel de
  // edición (`EdicionSubtitulos`) aparece con ella. Y la escena del motor con id (también de ese estilo): el panel de
  // su entrada (`EdicionEscena`).
  const piezaActual = piezas.find((x) => x.id === pieza)
  const esSubtitulos = piezaActual?.componentes.includes('Subtitulos') ?? false
  const escenaEdicion = elegida ? clips.find((c) => c.id === elegida)?.escena : undefined

  // Donde trabaja el agente (El Diff): se marca su escena, sin mover el cabezal.
  const foco = useFoco(sessionId, guion, tomas, !!card.editor)
  const sinEscenas =
    m.motor?.armando && !m.info ? tx.preparandoVivo : m.info && m.modo === 'vivo' ? tx.sinMarcas : tx.escenasPronto

  // «Exportado», en una carpeta con varios MP4: elegir otro allí cambia también el que se edita, y mientras el de este se
  // reescribe no se enseña el de otro en su lugar.
  const deOtro = !renderDelVideo && rec.datos?.videos?.some((v) => v.nombre === nombreDeArchivo(m.render?.ruta ?? ''))
  const exportado: typeof m = {
    ...m,
    ...(deOtro ? { render: undefined, modo: m.url ? ('vivo' as const) : ('nada' as const) } : {}),
    elegirRender(ruta) {
      const nombre = nombreDeArchivo(ruta)
      if (rec.datos?.videos?.some((v) => v.nombre === nombre)) void elegirVideo(nombre)
      else m.elegirRender(ruta)
    }
  }

  const opcionesVista = [
    { id: 'editor' as const, texto: tx.editor, title: tx.editorAyuda },
    // En los estilos de motor (post) la composición en vivo ya vive dentro del editor: la vista Motor sería la misma.
    ...(m.url && !(rec.datos?.modo === 'post' && m.motor)
      ? [
          {
            id: 'motor' as const,
            texto: m.motor ? tx.motor : tx.enVivo,
            title: m.motor ? tx.motorAyuda : tx.enVivoAyuda
          }
        ]
      : []),
    ...(m.render || renderVisto.current
      ? [
          {
            id: 'exportado' as const,
            texto: tx.exportado,
            title: exportado.render ? tx.exportadoAyuda(exportado.render.ruta) : tx.exportadoPronto
          }
        ]
      : [])
  ]
  const selectorVistaClips =
    tieneEditorClips && opcionesVista.length > 1 ? (
      <Segmento
        label={tx.queSeVe}
        valor={vistaClips}
        opciones={opcionesVista}
        onCambio={(v) => {
          m.pausa()
          setVer(m.reloj.get())
          setVistaClips(v)
          if (v === 'motor') m.elegirModo('vivo')
          else if (v === 'exportado') m.elegirModo('render')
        }}
      />
    ) : undefined

  /** Los videos de la carpeta, si tiene varios. Mientras algo de este se está preparando, no se cambia a otro. */
  const selectorDeVideo = rec.datos?.videos && rec.datos.videos.length > 1 && (
    <SelectorDeVideo
      videos={rec.datos.videos}
      actual={rec.datos.video}
      ocupado={generandoSubs || importando}
      onElegir={elegirVideo}
    />
  )

  const inspectorMotor = (
    <>
      <div className="rec-inspector-head">
        <span className="rec-inspector-tipo">
          {esSubtitulos ? tx.subtitulos : escenaEdicion ? tx.escena : tx.inspector}
        </span>
        <span className="rec-inspector-nombre" title={escenaEdicion ?? card.title}>
          {escenaEdicion ?? card.title}
        </span>
      </div>
      {escenaEdicion && <EdicionEscena sessionId={sessionId} escena={escenaEdicion} />}
      {esSubtitulos && <EdicionSubtitulos sessionId={sessionId} estilo={rec.subEstilo} />}
    </>
  )

  return (
    <>
      {enVistaEditor && portada.nodo}
      {/* La vista Editor, igual para los 13 estilos: monitor al centro, inspector a la derecha y timeline multipista abajo. */}
      {enVistaEditor ? (
        <MonitorRecortes
          key={rec.datos!.proyecto}
          donde={rec.donde}
          datos={rec.datos!}
          ajustes={rec.ajustes}
          orden={rec.orden}
          audios={rec.audios}
          textos={rec.textos}
          subtitulos={rec.subtitulos}
          encima={{
            imagenes: rec.imagenes,
            archivoDe: archivoEncima,
            url: urlEncima,
            elegida: imagenSel,
            iman: rec.snap,
            onElegir: (id) => rec.seleccionar(id ? { tipo: 'imagen', id } : null),
            onAgarrar: rec.arrastreInicio,
            onCambiar: (im) =>
              rec.arrastreMover((p) => ({ ...p, imagenes: cambiarImagen(p.imagenes ?? [], im.id, () => im) })),
            onSoltar: rec.arrastreFin
          }}
          efectos={rec.efectos}
          subEstilo={rec.subEstilo}
          formato={rec.formato}
          exportar={rec.exportar}
          onCambiarFormato={(formato) => rec.mutar((p) => ({ ...p, formato }))}
          onCambiarExport={(exportar) => rec.mutar((p) => ({ ...p, exportar }))}
          videoOculto={!!rec.pistaVideo?.oculta}
          audioSilenciadoGlobal={!!rec.pistaAudio?.silenciada}
          estadoGuardado={rec.estadoGuardado}
          errorGuardado={rec.errorGuardado}
          onGuardarAhora={rec.guardarAhora}
          onRearmeFin={(est, salidaAudio, motivo) => {
            if (est === 'listo' && salidaAudio) {
              toast.success(tx.audioExportado, { descripcion: salidaAudio, duracion: 6000 })
            } else if (est === 'listo') {
              toast.success(tx.mp4Exportado, { descripcion: tx.mp4ExportadoDetalle })
              setVistaClips('exportado')
            } else if (est === 'error') {
              toast.error(tx.exportFallo, {
                descripcion: motivo ?? tx.exportFalloDetalle
              })
            }
          }}
          ver={m.rango?.[0] ?? marca ?? ver}
          onTiempo={(t) => m.reloj.set(t)}
          onSonando={setRecSonando}
          control={recCtl}
          visible={m.visible}
          motor={m}
          vistaSelector={
            <>
              {selectorDeVideo}
              {selectorVistaClips}
            </>
          }
          medios={
            <PanelMedios
              donde={rec.donde}
              urlDe={urlEncima}
              onAudio={(medio) => void agregarAudio(medio)}
              onTexto={(p) => agregarTexto(p)}
              onSubtitulosAuto={() => void generarAutoSubtitulos(true)}
              generandoSubs={generandoSubs}
              onTransicion={(v, todas) => {
                if (todas) ponerTransicion(v, 'todas')
                else if (selUnion !== undefined) ponerTransicion(v, selUnion)
              }}
              unionElegida={selUnion !== undefined}
              onEfecto={(tipo) => efectos.poner(tipo)}
              onImagen={(medio) => void agregarImagen(medio)}
              onEncima={(medio) => void agregarEncima(medio)}
              onImportarEncima={() => pedirImagen((archivos) => void soltarArchivos(archivos, m.reloj.get(), true))}
              importando={importando}
              onImportado={(mi) => void ponerImportado(mi)}
              abrirProyecto={enVistaEditor && proyectoVacio}
              fuentes={fuentesListadas}
              onFuente={(medio) => ponerFuente(medio)}
            />
          }
          voces={rec.voces}
          inspector={conGestos(rec, () => {
            const lineaVoz = vozSel && lineasVoz.find((l) => l.clip === vozSel.clip && l.indice === vozSel.indice)
            if (lineaVoz && rec.voces) {
              return (
                <InspectorVoz
                  linea={lineaVoz}
                  voces={rec.voces}
                  conocidas={vocesDelElenco(rec.voces, rec.datos?.vozEnMp4)}
                  onCambiar={(voces) => rec.mutar((p) => ({ ...p, voces }))}
                  regen={regenVoz}
                  onRegenerar={() => void regenVoz.regenerar(lineaVoz.clip, lineaVoz.indice)}
                  exportando={rec.datos?.estado?.estado === 'corriendo'}
                />
              )
            }
            if (selUnion !== undefined && recPos?.eff[selUnion] && recPos.eff[selUnion + 1]) {
              const ui = infoUnion(selUnion)!
              const eL = recPos.eff[selUnion]
              const eR = recPos.eff[selUnion + 1]
              const cortes = rec.ajustes[ui.nombre]?.cortes ?? []
              const union = !ui.interna ? rec.ajustes[ui.nombre] : ui.j !== undefined ? cortes[ui.j] : undefined
              const val = union?.transicion ?? ''
              const durVal = union?.transicionDur ?? duracionTransicion(val)
              const previa = !val ? 'corte' : TRANSICIONES.some(([v]) => v === val) ? val : 'otra'
              const setUnion = (v: string) => ponAjustes((m2) => transicionEnUnion(m2, selUnion, v))
              const puntoCorte = recPos.S[selUnion + 1] ?? 0
              const probarTransicion = () => {
                const desde = Math.max(0, puntoCorte - Math.max(0.8, val ? durVal : 0.35))
                irA(desde, { recorriendo: false, fin: true })
                requestAnimationFrame(() => {
                  if (!recSonando) recCtl.current?.toggle()
                })
              }
              return (
                <>
                  <div className="rec-inspector-head">
                    <span className="rec-inspector-tipo">{tx.transicion}</span>
                    <span
                      className="rec-inspector-nombre"
                      title={ui.interna ? ui.nombre : `${eL.c.nombre} → ${eR.c.nombre}`}
                    >
                      {ui.interna ? ui.nombre : `${eL.c.nombre} → ${eR.c.nombre}`}
                    </span>
                  </div>
                  <div className="rec-inspector-cuerpo">
                    <div className="rec-trans-head">
                      <span
                        className={`entrada-previa trans-previa trans-previa-grande previa-trans-${previa}`}
                        aria-hidden="true"
                      />
                      <div className="rec-trans-head-info">
                        <b>{nombreUnion(val)}</b>
                        <span className="muted small">{val ? `${conComa(durVal)} s` : tx.sinTransicion}</span>
                      </div>
                      <button type="button" className="ghost small" onClick={probarTransicion} title={tx.probarAyuda}>
                        {tx.probar}
                      </button>
                    </div>
                    <div className="rec-trans-previas" role="radiogroup" aria-label={tx.transicionEntre}>
                      {TRANSICIONES.map(([v, n]) => (
                        <button
                          key={v || 'corte'}
                          type="button"
                          role="radio"
                          aria-checked={val === v}
                          className={`entrada-opcion ${val === v ? 'activa' : ''}`}
                          onClick={() => setUnion(v)}
                        >
                          <span
                            className={`entrada-previa trans-previa previa-trans-${v || 'corte'}`}
                            aria-hidden="true"
                          />
                          <span>{n}</span>
                        </button>
                      ))}
                    </div>
                    {val && (
                      <AjustesTransicion
                        tipo={val}
                        dur={durVal}
                        params={union?.transicionParams}
                        cambiar={(cambio, arrastrando) => {
                          const con = (m2: Record<string, Ajuste>) => transicionEnUnion(m2, selUnion, val, cambio)
                          if (arrastrando) rec.arrastreMover((p) => ({ ...p, ajustes: con(p.ajustes) }))
                          else ponAjustes(con)
                        }}
                        alAgarrar={rec.arrastreInicio}
                        alSoltar={rec.arrastreFin}
                      />
                    )}
                    {ui.interna && ui.j !== undefined && (
                      <div className="rec-acciones-col">
                        <button type="button" className="ghost small" onClick={() => quitarCorte(ui.nombre, ui.j!)}>
                          {tx.juntarMitades}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )
            }

            const imagenObj = imagenSel ? rec.imagenes.find((x) => x.id === imagenSel) : undefined
            if (imagenObj) {
              const { id } = imagenObj
              return (
                <InspectorImagen
                  key={id}
                  imagen={imagenObj}
                  archivo={archivoEncima(imagenObj.src)}
                  marco={cuadroVideo(rec.formato, rec.exportar?.resolucion)}
                  t={m.reloj.get()}
                  cambiar={(cambio, arrastrando) => cambiarEncima(id, cambio, arrastrando)}
                  alAgarrar={rec.arrastreInicio}
                  alSoltar={rec.arrastreFin}
                  onIr={(t) => irA(t, { recorriendo: false })}
                  importando={importando}
                  onOtroArchivo={() => pedirImagen(([archivo]) => void reemplazarImagen(id, archivo))}
                  onEliminar={borrarSel}
                />
              )
            }

            if (efectos.elegido) {
              const { id } = efectos.elegido
              return (
                <InspectorEfecto
                  key={id}
                  efecto={efectos.elegido}
                  cambiar={(cambio, arrastrando) => efectos.cambiar(id, cambio, arrastrando)}
                  alAgarrar={rec.arrastreInicio}
                  alSoltar={rec.arrastreFin}
                  onEliminar={borrarSel}
                />
              )
            }

            const textoObj = textoSel ? rec.textos.find((x) => x.id === textoSel) : undefined
            if (textoObj?.ref) {
              const id = textoObj.id
              const hueco = textoObj.hueco
              if (hueco) {
                const suyas = rec.textos.filter((x) => x.hueco === hueco)
                return (
                  <MaterialDelEstilo
                    key={hueco}
                    donde={rec.donde}
                    fila={textoObj}
                    desde={Math.min(...suyas.map((x) => x.desde))}
                    hasta={Math.max(...suyas.map((x) => x.hasta))}
                    enOtroMomento={rec.textos.some(
                      (x) => x.hueco && x.hueco !== hueco && archivoDelHueco(x.hueco) === archivoDelHueco(hueco)
                    )}
                    cambiar={(m) => rec.mutar((p) => cambiarMaterial(p, hueco, m))}
                  />
                )
              }
              return (
                // Una por capa: al elegir otra, sus campos nacen de nuevo y el deshacer del navegador no pasa de una a otra.
                <CapaDelEstilo
                  key={textoObj.id}
                  capa={textoObj.capa}
                  texto={textoObj.texto}
                  desde={textoObj.desde}
                  hasta={textoObj.hasta}
                  avisos={avisosDeCapas.get(textoObj.id)}
                  editar={
                    textoObj.editable
                      ? {
                          textos: textoObj.textos,
                          cambiada: capaCambiada(textoObj),
                          cambiar: (c) => rec.mutar((p) => editarCapa(p, id, c)),
                          restaurar: () => rec.mutar((p) => restaurarCapa(p, id))
                        }
                      : undefined
                  }
                />
              )
            }
            if (textoObj) {
              const setT = (patch: Partial<typeof textoObj>) =>
                rec.mutar((p) => ({
                  ...p,
                  textos: (p.textos ?? []).map((x) => (x.id === textoObj.id ? { ...x, ...patch } : x))
                }))
              return (
                <>
                  <div className="rec-inspector-head">
                    <span className="rec-inspector-tipo">{tx.texto}</span>
                    <span className="rec-inspector-nombre" title={textoObj.texto}>
                      {textoObj.texto || tx.titulo}
                    </span>
                  </div>
                  {/* Uno por texto: al elegir otro, sus campos nacen de nuevo y el deshacer del navegador no pasa de uno a otro. */}
                  <div className="rec-inspector-cuerpo" key={textoObj.id}>
                    <label className="rec-campo">
                      <span className="muted">{tx.contenido}</span>
                      <textarea
                        className="rec-input-txt"
                        rows={2}
                        value={textoObj.texto}
                        onChange={(e) => setT({ texto: e.target.value })}
                      />
                    </label>
                    <div className="rec-campo">
                      <span className="muted">{tx.plantilla}</span>
                      <div className="rec-pills">
                        {(['titulo', 'etiqueta', 'pill', 'minimal'] as const).map((pl) => (
                          <button
                            key={pl}
                            type="button"
                            className={`rec-pill${(textoObj.plantilla ?? 'titulo') === pl ? ' activa' : ''}`}
                            onClick={() =>
                              setT({
                                plantilla: pl,
                                ...(pl === 'pill' && !textoObj.fondo ? { fondo: COLOR_FONDO_PILL_DEFECTO } : {})
                              })
                            }
                          >
                            {tx.plantillas[pl]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <ControlesAnimacion
                      animacion={textoObj.animacion ?? MEDIDAS_SUB.animacion}
                      anim={textoObj.anim}
                      poner={(animacion, anim) => setT({ animacion, anim })}
                    />
                    <div className="rec-campo">
                      <span className="muted">{tx.fuente}</span>
                      <Picker
                        abajo
                        nombre={tx.fuenteTexto}
                        titulo={tx.tipografiaTexto}
                        // texto-fijo: nombre propio
                        label={FUENTES_TEXTO.find((f) => f.id === (textoObj.fuente ?? 'inter'))?.nombre ?? 'Inter'}
                        value={textoObj.fuente ?? 'inter'}
                        groups={[
                          {
                            label: tx.tipografia,
                            options: FUENTES_TEXTO.map((f) => ({
                              value: f.id,
                              label: (
                                <span style={f.id === 'inter' ? undefined : { fontFamily: `'${f.familia}'` }}>
                                  {f.nombre}
                                </span>
                              )
                            }))
                          }
                        ]}
                        onChange={(v) => setT({ fuente: (v === 'inter' ? undefined : v) as typeof textoObj.fuente })}
                      />
                    </div>
                    <div className="rec-grid-2">
                      <label className="rec-campo">
                        <span className="muted">{tx.inicioS}</span>
                        <input
                          type="number"
                          min={0}
                          step={0.1}
                          value={textoObj.desde}
                          onChange={(e) => {
                            const d = Math.max(0, Number(e.target.value) || 0)
                            setT({ desde: d, hasta: Math.max(d + 0.2, textoObj.hasta) })
                          }}
                        />
                      </label>
                      <label className="rec-campo">
                        <span className="muted">{tx.finS}</span>
                        <input
                          type="number"
                          min={textoObj.desde + 0.2}
                          step={0.1}
                          value={textoObj.hasta}
                          onChange={(e) => setT({ hasta: Math.max(textoObj.desde + 0.2, Number(e.target.value) || 0) })}
                        />
                      </label>
                    </div>
                    <div className="rec-grid-2">
                      <label className="rec-campo">
                        <span className="muted">{tx.xPor(Math.round((textoObj.x ?? 0.5) * 100))}</span>
                        <input
                          type="range"
                          min={10}
                          max={90}
                          value={Math.round((textoObj.x ?? 0.5) * 100)}
                          onChange={(e) => setT({ x: Number(e.target.value) / 100 })}
                        />
                      </label>
                      <label className="rec-campo">
                        <span className="muted">{tx.yPor(Math.round((textoObj.y ?? 0.22) * 100))}</span>
                        <input
                          type="range"
                          min={10}
                          max={90}
                          value={Math.round((textoObj.y ?? 0.22) * 100)}
                          onChange={(e) => setT({ y: Number(e.target.value) / 100 })}
                        />
                      </label>
                    </div>
                    <div className="rec-grid-2">
                      <label className="rec-campo">
                        <span className="muted">{tx.escalaPor(Math.round((textoObj.escala ?? 1) * 100))}</span>
                        <input
                          type="range"
                          min={50}
                          max={220}
                          step={5}
                          value={Math.round((textoObj.escala ?? 1) * 100)}
                          onChange={(e) => setT({ escala: Number(e.target.value) / 100 })}
                        />
                      </label>
                      <label className="rec-campo">
                        <span className="muted">{tx.color}</span>
                        <input
                          type="color"
                          value={textoObj.color ?? COLOR_TEXTO_DEFECTO}
                          onChange={(e) => setT({ color: e.target.value })}
                        />
                      </label>
                    </div>
                    <div className="rec-acciones-col">
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => {
                          rec.mutar((p) => ({ ...p, textos: (p.textos ?? []).filter((x) => x.id !== textoObj.id) }))
                          rec.seleccionar(null)
                        }}
                      >
                        {tx.eliminarTexto}
                      </button>
                    </div>
                  </div>
                </>
              )
            }

            const subObj = subSel ? rec.subtitulos.find((s) => s.id === subSel) : undefined
            // Un subtítulo del estilo sin editor propio (V8): se ve, pero sus campos no guardarían nada.
            if (subObj?.ref && !rec.datos?.subtitulosPropios) {
              const id = subObj.id
              return (
                <CapaDelEstilo
                  key={subObj.id}
                  capa="subtitulo"
                  texto={subObj.texto}
                  desde={subObj.inicio}
                  hasta={subObj.fin}
                  avisos={avisosDeCapas.get(subObj.id)}
                  editar={
                    subObj.editable
                      ? {
                          unRenglon: true,
                          cambiada: capaCambiada(subObj),
                          cambiar: (c) => rec.mutar((p) => editarCapa(p, id, c)),
                          restaurar: () => rec.mutar((p) => restaurarCapa(p, id))
                        }
                      : undefined
                  }
                />
              )
            }
            if (subObj || subsAbierto) {
              const est = rec.subEstilo ?? {}
              const setEst = (patch: Partial<typeof est>) =>
                rec.mutar((p) => ({ ...p, subEstilo: { ...p.subEstilo, ...patch } }))
              const cuadro = cuadroVideo(rec.formato, rec.exportar?.resolucion)
              const letraSub = letraSubtitulos(cuadro, est.tamano)
              // El estilo resuelto: lo que cada control muestra mientras el proyecto no diga otra cosa.
              const e = estiloSub(est)
              const base = MEDIDAS_SUB.estilos[e.id]
              const rango = (k: keyof typeof MEDIDAS_SUB.rangos) => MEDIDAS_SUB.rangos[k]
              const enFranja = entraEnFranjaBotones(
                rec.subtitulos.filter((s) => !s.ref),
                cuadro,
                est
              )
              const setSub = (idSub: string, patch: Partial<NonNullable<typeof subObj>>) =>
                rec.mutar((p) => ({
                  ...p,
                  subtitulos: (p.subtitulos ?? []).map((x) => (x.id === idSub ? { ...x, ...patch } : x))
                }))
              const palabras = subObj
                ? (subObj.palabras ?? repartirPalabras(subObj.texto, subObj.inicio, subObj.fin))
                : []
              const pAct = palabras[Math.min(subPalabraIdx, Math.max(0, palabras.length - 1))]
              // Los subtítulos con estilo propio (los declara la skill con sus marcas, como el karaoke del
              // explicativo): el estilo se edita por el canal V8 (`public/edicion.json`, que el render sí aplica) y
              // el contenido —texto y tiempos por palabra— también, como `subtitulos.frases` del mismo archivo.
              if (rec.datos?.subtitulosPropios) {
                return (
                  <>
                    <div className="rec-inspector-head">
                      <span className="rec-inspector-tipo">{tx.subtitulos}</span>
                      <span className="rec-inspector-nombre">{tx.lineas(rec.subtitulos.length)}</span>
                    </div>
                    <EdicionSubtitulos sessionId={sessionId} estilo={est} />
                    <SubtitulosPropiosEditor
                      sessionId={sessionId}
                      donde={rec.donde}
                      items={rec.subtitulos}
                      selId={subSel}
                      palabraIdx={subPalabraIdx}
                      setPalabraIdx={setSubPalabraIdx}
                      seleccionar={(s) => rec.seleccionar(s)}
                      irA={irA}
                      ahora={() => m.reloj.get()}
                    />
                  </>
                )
              }
              return (
                <>
                  <div className="rec-inspector-head">
                    <span className="rec-inspector-tipo">{tx.subtitulos}</span>
                    <span className="rec-inspector-nombre">{tx.lineas(rec.subtitulos.length)}</span>
                  </div>
                  <div className="rec-inspector-cuerpo">
                    <div className="rec-campo">
                      <span className="muted">{tx.estilo}</span>
                      <div className="rec-pills">
                        {PLANTILLAS_SUB.map((pl) => (
                          <button
                            key={pl.id}
                            type="button"
                            className={`rec-pill${idEstiloSub(est.plantilla) === pl.id ? ' activa' : ''}`}
                            // Elegir un estilo es tomar su aspecto: lo que se había cambiado del anterior se suelta.
                            onClick={() =>
                              setEst({
                                plantilla: pl.id,
                                fuente: undefined,
                                acento: undefined,
                                mayusculas: undefined,
                                espaciado: undefined,
                                trazo: undefined,
                                trazoColor: undefined,
                                sombra: undefined,
                                sombraDist: undefined,
                                fondoColor: undefined,
                                fondoOpacidad: undefined,
                                fondoRadio: undefined
                              })
                            }
                          >
                            {pl.nombre}
                          </button>
                        ))}
                      </div>
                    </div>
                    <ControlesAnimacion
                      animacion={est.animacion ?? base.animacion}
                      anim={est.anim}
                      poner={(animacion, anim) => setEst({ animacion, anim })}
                    />
                    <div className="rec-campo">
                      <span className="muted">{tx.fuente}</span>
                      <Picker
                        abajo
                        nombre={tx.fuenteSubtitulos}
                        titulo={tx.tipografiaSubtitulos}
                        // texto-fijo: nombre propio
                        label={FUENTES_TEXTO.find((f) => f.id === e.fuente)?.nombre ?? 'Inter'}
                        value={e.fuente}
                        groups={[
                          {
                            label: tx.tipografia,
                            options: FUENTES_TEXTO.map((f) => ({
                              value: f.id,
                              label: (
                                <span style={f.id === 'inter' ? undefined : { fontFamily: `'${f.familia}'` }}>
                                  {f.nombre}
                                </span>
                              )
                            }))
                          }
                        ]}
                        onChange={(v) => setEst({ fuente: (v === base.fuente ? undefined : v) as typeof est.fuente })}
                      />
                    </div>
                    <div className="rec-grid-2">
                      <label className="rec-campo">
                        {/* La letra que sale en el MP4 (en px de video, a pasos de 2,5): la de omisión del cuadro
                            mientras no se elija otra. */}
                        <span className="muted">{tx.tamanoLetra(letraSub)}</span>
                        <input
                          type="range"
                          min={40}
                          max={120}
                          step={MEDIDAS_SUB.paso}
                          value={letraSub}
                          onChange={(e) => setEst({ tamano: Number(e.target.value) })}
                        />
                      </label>
                      <label className="rec-campo">
                        <span className="muted">{tx.alturaPor(Math.round((est.posicionY ?? 0.76) * 100))}</span>
                        <input
                          type="range"
                          min={15}
                          max={90}
                          value={Math.round((est.posicionY ?? 0.76) * 100)}
                          onChange={(e) => setEst({ posicionY: Number(e.target.value) / 100 })}
                        />
                      </label>
                    </div>
                    {enFranja && <span className="warn small">{tx.enFranja}</span>}
                    <div className="rec-campo">
                      <span className="muted">{tx.renglonesMax}</span>
                      <div className="rec-pills">
                        {([1, 2, 3, undefined] as const).map((n) => (
                          <button
                            key={n ?? 'sin'}
                            type="button"
                            className={`rec-pill${est.renglones === n ? ' activa' : ''}`}
                            onClick={() => setEst({ renglones: n })}
                          >
                            {n ?? tx.sinLimite}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="rec-grid-2">
                      <label className="rec-campo">
                        <span className="muted">{tx.color}</span>
                        <input type="color" value={e.color} onChange={(ev) => setEst({ color: ev.target.value })} />
                      </label>
                      <label className="rec-campo">
                        <span className="muted">{tx.palabraActiva}</span>
                        <input type="color" value={e.acento} onChange={(ev) => setEst({ acento: ev.target.value })} />
                      </label>
                    </div>
                    {/* Lo que cada estilo trae y se puede cambiar (Spec 22.C1), en `em` de la letra: el MP4 sale igual
                        a cualquier tamaño. */}
                    <div className="rec-grid-2">
                      <label className="rec-campo">
                        <span className="muted">{tx.trazoPor(Math.round(e.trazo * 100))}</span>
                        <input
                          type="range"
                          min={rango('trazo')[0]}
                          max={rango('trazo')[1]}
                          step={0.005}
                          value={e.trazo}
                          onChange={(ev) => setEst({ trazo: Number(ev.target.value) })}
                        />
                      </label>
                      <label className="rec-campo">
                        <span className="muted">{tx.colorTrazo}</span>
                        <input
                          type="color"
                          value={e.trazoColor}
                          onChange={(ev) => setEst({ trazoColor: ev.target.value })}
                        />
                      </label>
                    </div>
                    <div className="rec-grid-2">
                      <label className="rec-campo">
                        <span className="muted">{tx.sombraPor(Math.round(e.sombra * 100))}</span>
                        <input
                          type="range"
                          min={rango('sombra')[0]}
                          max={rango('sombra')[1]}
                          step={0.05}
                          value={e.sombra}
                          onChange={(ev) => setEst({ sombra: Number(ev.target.value) })}
                        />
                      </label>
                      <label className="rec-campo">
                        <span className="muted">{tx.distanciaPor(Math.round(e.sombraDist * 100))}</span>
                        <input
                          type="range"
                          min={rango('sombraDist')[0]}
                          max={rango('sombraDist')[1]}
                          step={0.005}
                          value={e.sombraDist}
                          onChange={(ev) => setEst({ sombraDist: Number(ev.target.value) })}
                        />
                      </label>
                    </div>
                    <div className="rec-grid-2">
                      <label className="rec-campo">
                        <span className="muted">{tx.fondoPor(Math.round(e.fondoOpacidad * 100))}</span>
                        <input
                          type="range"
                          min={rango('fondoOpacidad')[0]}
                          max={rango('fondoOpacidad')[1]}
                          step={0.05}
                          value={e.fondoOpacidad}
                          onChange={(ev) => setEst({ fondoOpacidad: Number(ev.target.value) })}
                        />
                      </label>
                      <label className="rec-campo">
                        <span className="muted">{tx.colorFondo}</span>
                        <input
                          type="color"
                          value={e.fondoColor}
                          onChange={(ev) => setEst({ fondoColor: ev.target.value })}
                        />
                      </label>
                    </div>
                    <div className="rec-grid-2">
                      <label className="rec-campo">
                        <span className="muted">{tx.esquinasPor(Math.round(e.fondoRadio * 100))}</span>
                        <input
                          type="range"
                          min={rango('fondoRadio')[0]}
                          max={rango('fondoRadio')[1]}
                          step={0.01}
                          value={e.fondoRadio}
                          onChange={(ev) => setEst({ fondoRadio: Number(ev.target.value) })}
                        />
                      </label>
                      <label className="rec-campo">
                        <span className="muted">{tx.espaciadoPor(Math.round(e.espaciado * 1000) / 10)}</span>
                        <input
                          type="range"
                          min={rango('espaciado')[0]}
                          max={rango('espaciado')[1]}
                          step={0.005}
                          value={e.espaciado}
                          onChange={(ev) => setEst({ espaciado: Number(ev.target.value) })}
                        />
                      </label>
                    </div>
                    <div className="rec-campo">
                      <span className="muted">{tx.letras}</span>
                      <div className="rec-pills">
                        {([true, false] as const).map((mayus) => (
                          <button
                            key={String(mayus)}
                            type="button"
                            className={`rec-pill${e.mayusculas === mayus ? ' activa' : ''}`}
                            onClick={() => setEst({ mayusculas: mayus === base.mayusculas ? undefined : mayus })}
                          >
                            {mayus ? tx.mayusculas : tx.comoSeEscribio}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="rec-pills">
                      <button
                        type="button"
                        className="rec-pill activa"
                        disabled={generandoSubs}
                        onClick={() => {
                          void generarAutoSubtitulos()
                        }}
                      >
                        {generandoSubs ? (
                          <>
                            <span className="btn-spinner" /> {tx.transcribiendo}
                          </>
                        ) : (
                          tx.autoSubtitulos
                        )}
                      </button>
                      <button
                        type="button"
                        className="rec-pill"
                        onClick={() => {
                          const ini = Math.round(m.reloj.get() * 100) / 100
                          const fin = Math.round((ini + 1.8) * 100) / 100
                          const ns = {
                            id: `sub-${Date.now().toString(36)}`,
                            inicio: ini,
                            fin,
                            texto: tx.nuevoSubtitulo,
                            palabras: repartirPalabras(tx.nuevoSubtitulo, ini, fin)
                          }
                          rec.mutar((p) => ({
                            ...p,
                            subEstilo: estiloDeLosPrimeros(p),
                            subtitulos: [...(p.subtitulos ?? []), ns].sort((a, b) => a.inicio - b.inicio)
                          }))
                          rec.seleccionar({ tipo: 'sub', id: ns.id })
                        }}
                      >
                        {tx.anadirLinea}
                      </button>
                      {rec.subtitulos.length > 0 && (
                        <button
                          type="button"
                          className="rec-pill"
                          onClick={() => {
                            // Solo los propios: los del estilo ya van quemados en el video y no se rearman.
                            const next = trocearSubtitulos(
                              rec.subtitulos.filter((x) => !x.ref),
                              3
                            )
                            if (!next.length) return
                            rec.mutar((p) => ({ ...p, subtitulos: [...soloDelEstilo(p.subtitulos), ...next] }))
                            rec.seleccionar({ tipo: 'sub', id: next[0].id })
                          }}
                        >
                          {tx.agrupar}
                        </button>
                      )}
                      <label className="rec-pill" style={{ cursor: 'pointer' }}>
                        <input
                          type="file"
                          accept=".srt,text/plain"
                          hidden
                          onChange={(e) => {
                            void importarArchivoSrt(e.target.files?.[0])
                            e.target.value = ''
                          }}
                        />
                        {tx.importarSrt}
                      </label>
                      {rec.subtitulos.length > 0 && (
                        <button type="button" className="rec-pill" onClick={descargarSrt}>
                          {tx.exportarSrt}
                        </button>
                      )}
                    </div>
                    {errorSubs && <span className="bad small">{errorSubs}</span>}

                    {subObj ? (
                      // Una por línea, como los textos: el deshacer del navegador no pasa de una a otra.
                      <div className="rec-seccion" key={subObj.id}>
                        <label className="rec-campo">
                          <span className="muted">{tx.textoLinea}</span>
                          <textarea
                            className="rec-input-txt"
                            rows={2}
                            value={subObj.texto}
                            onChange={(e) =>
                              setSub(subObj.id, {
                                texto: e.target.value,
                                palabras: repartirPalabras(e.target.value, subObj.inicio, subObj.fin)
                              })
                            }
                          />
                        </label>
                        <div className="rec-grid-2">
                          <label className="rec-campo">
                            <span className="muted">{tx.inicioS}</span>
                            <input
                              type="number"
                              min={0}
                              step={0.05}
                              value={subObj.inicio}
                              onChange={(e) => {
                                const ini = Math.max(0, Number(e.target.value) || 0)
                                setSub(subObj.id, { inicio: ini, fin: Math.max(ini + 0.1, subObj.fin) })
                              }}
                            />
                          </label>
                          <label className="rec-campo">
                            <span className="muted">{tx.finS}</span>
                            <input
                              type="number"
                              min={subObj.inicio + 0.1}
                              step={0.05}
                              value={subObj.fin}
                              onChange={(e) =>
                                setSub(subObj.id, { fin: Math.max(subObj.inicio + 0.1, Number(e.target.value) || 0) })
                              }
                            />
                          </label>
                        </div>
                        <div className="rec-campo">
                          <span className="rec-campo-fila">
                            <span className="muted">{tx.palabraPorPalabra}</span>
                            <button
                              type="button"
                              className="ghost small"
                              onClick={() =>
                                setSub(subObj.id, {
                                  palabras: repartirPalabras(subObj.texto, subObj.inicio, subObj.fin)
                                })
                              }
                            >
                              {tx.autoRepartir}
                            </button>
                          </span>
                          <div className="rec-sub-palabras">
                            {palabras.map((w, idx) => (
                              <button
                                key={`${w.t}-${idx}`}
                                type="button"
                                className={`rec-palabra-chip${idx === Math.min(subPalabraIdx, palabras.length - 1) ? ' activa' : ''}`}
                                onClick={() => {
                                  setSubPalabraIdx(idx)
                                  irA(w.s, { recorriendo: false })
                                }}
                              >
                                {w.t}
                              </button>
                            ))}
                          </div>
                        </div>
                        {pAct && (
                          <div className="rec-grid-2">
                            <label className="rec-campo">
                              <span className="muted">{tx.palabra}</span>
                              <input
                                type="text"
                                className="rec-input-txt"
                                value={pAct.t}
                                onChange={(e) => {
                                  const nextW = palabras.map((w, i) =>
                                    i === Math.min(subPalabraIdx, palabras.length - 1) ? { ...w, t: e.target.value } : w
                                  )
                                  setSub(subObj.id, { palabras: nextW, texto: nextW.map((x) => x.t).join(' ') })
                                }}
                              />
                            </label>
                            <label className="rec-campo">
                              <span className="muted">{tx.tiempo(pAct.s.toFixed(2), pAct.e.toFixed(2))}</span>
                              <div className="rec-grid-2">
                                <input
                                  type="number"
                                  step={0.05}
                                  value={pAct.s}
                                  onChange={(e) => {
                                    const s = Math.max(0, Number(e.target.value) || 0)
                                    const nextW = palabras.map((w, i) =>
                                      i === Math.min(subPalabraIdx, palabras.length - 1)
                                        ? { ...w, s, e: Math.max(s + 0.05, w.e) }
                                        : w
                                    )
                                    setSub(subObj.id, { palabras: nextW })
                                  }}
                                />
                                <input
                                  type="number"
                                  step={0.05}
                                  value={pAct.e}
                                  onChange={(e) => {
                                    const ev = Math.max(pAct.s + 0.05, Number(e.target.value) || 0)
                                    const nextW = palabras.map((w, i) =>
                                      i === Math.min(subPalabraIdx, palabras.length - 1) ? { ...w, e: ev } : w
                                    )
                                    setSub(subObj.id, { palabras: nextW })
                                  }}
                                />
                              </div>
                            </label>
                          </div>
                        )}
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => {
                            rec.mutar((p) => ({
                              ...p,
                              subtitulos: (p.subtitulos ?? []).filter((x) => x.id !== subObj.id)
                            }))
                            rec.seleccionar(null)
                          }}
                        >
                          {tx.eliminarLinea}
                        </button>
                      </div>
                    ) : (
                      <div className="rec-sub-lista">
                        {rec.subtitulos.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className="rec-sub-item"
                            onClick={() => {
                              rec.seleccionar({ tipo: 'sub', id: s.id })
                              irA(s.inicio, { recorriendo: false })
                            }}
                          >
                            <span className="mono muted">
                              {mmss(s.inicio, true)} – {mmss(s.fin, true)}
                            </span>
                            <span>{s.texto}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )
            }

            if (audiosMultiSel.length > 1) {
              const setTodos = (patch: Partial<(typeof audiosMultiSel)[number]>) =>
                rec.setAudios(rec.audios.map((x) => (audioSelIds.includes(x.id) ? { ...x, ...patch } : x)))
              const todosMudados = audiosMultiSel.every((a) => a.silencio || (a.volumen ?? 1) <= 0.001)
              const volBase = audiosMultiSel[0]?.silencio ? 0 : (audiosMultiSel[0]?.volumen ?? 1)
              return (
                <>
                  <div className="rec-inspector-head">
                    <span className="rec-inspector-tipo">{tx.audio}</span>
                    <span className="rec-inspector-nombre">{tx.seleccionados(audiosMultiSel.length)}</span>
                  </div>
                  <div className="rec-inspector-cuerpo">
                    <label className="rec-campo">
                      <span className="rec-campo-fila">
                        <span className="muted">{tx.volumen}</span>
                        <b>{Math.round(volBase * 100)}%</b>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        step={5}
                        value={Math.round(volBase * 100)}
                        onChange={(e) => {
                          const v = Number(e.target.value) / 100
                          setTodos({ volumen: v, silencio: v <= 0.001 })
                        }}
                      />
                    </label>
                    <div className="rec-acciones-col">
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => setTodos({ silencio: !todosMudados, volumen: todosMudados ? 1 : 0 })}
                      >
                        {todosMudados ? tx.activarAudio : tx.silenciar}
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => {
                          rec.mutar((p) => ({ ...p, ...quitarAudiosEnEdicion(p, audioSelIds) }))
                          rec.seleccionar(null)
                        }}
                      >
                        {tx.quitarDePista}
                      </button>
                    </div>
                  </div>
                </>
              )
            }

            if (audioSeparadoSel) {
              const audio = audioSeparadoSel
              const nombreAudio = nombreDeAudio(audio, rec.ajustes)
              const setA = (patch: Partial<typeof audio>) =>
                rec.setAudios(rec.audios.map((x) => (x.id === audio.id ? { ...x, ...patch } : x)))
              return (
                <>
                  <div className="rec-inspector-head">
                    <span className="rec-inspector-tipo">{tx.audio}</span>
                    <span className="rec-inspector-nombre" title={nombreAudio}>
                      {nombreAudio}
                    </span>
                  </div>
                  <div className="rec-inspector-cuerpo">
                    {audio.origenClip && (
                      <span className="muted small">
                        {velocidadDe(audio) !== 1
                          ? tx.separadoDeVelocidad(nombreDeClip(audio.origenClip, rec.ajustes), velocidadDe(audio))
                          : tx.separadoDe(nombreDeClip(audio.origenClip, rec.ajustes))}
                      </span>
                    )}
                    <label className="rec-campo">
                      <span className="rec-campo-fila">
                        <span className="muted">{tx.volumen}</span>
                        <b>{audio.silencio ? '0%' : `${Math.round((audio.volumen ?? 1) * 100)}%`}</b>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        step={5}
                        value={Math.round((audio.silencio ? 0 : (audio.volumen ?? 1)) * 100)}
                        onChange={(e) => {
                          const v = Number(e.target.value) / 100
                          setA({ volumen: v, silencio: v <= 0.001 })
                        }}
                      />
                    </label>
                    <div className="rec-grid-2">
                      <label className="rec-campo">
                        <span className="muted">{tx.fadeIn}</span>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.01}
                          value={audio.fadeIn ?? 0}
                          onChange={(e) => setA({ fadeIn: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })}
                        />
                      </label>
                      <label className="rec-campo">
                        <span className="muted">{tx.fadeOut}</span>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.01}
                          value={audio.fadeOut ?? 0}
                          onChange={(e) => setA({ fadeOut: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })}
                        />
                      </label>
                    </div>
                    <CampoDuracion
                      segundos={durPista(audio)}
                      max={(() => {
                        const d = durArchivo(audio.src)
                        return d ? Math.max(0.2, duracionMaxima(audio, d)) : undefined
                      })()}
                      onCambio={(d) => setA(conDuracion(audio, d))}
                    />
                    <label className="rec-campo">
                      <span className="rec-campo-fila">
                        <span className="muted">{tx.entradaEnLinea}</span>
                        <b>{audio.en.toFixed(1)} s</b>
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={audio.en}
                        onChange={(e) =>
                          setA({ en: Math.max(0, Math.round((Number(e.target.value) || 0) * 100) / 100) })
                        }
                      />
                    </label>
                    {!audio.origenClip && (
                      <label className="rec-campo">
                        <span className="rec-campo-fila">
                          <span className="muted">{tx.ducking}</span>
                          <b>{Math.round((audio.ducking ?? 0) * 100)}%</b>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={95}
                          step={5}
                          value={Math.round((audio.ducking ?? 0) * 100)}
                          onChange={(e) => setA({ ducking: Math.round((Number(e.target.value) / 100) * 100) / 100 })}
                        />
                      </label>
                    )}
                    <div className="rec-acciones-col">
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() =>
                          setA({
                            silencio: !audio.silencio,
                            volumen: !audio.silencio ? 0 : audio.volumen > 0.001 ? audio.volumen : 1
                          })
                        }
                      >
                        {audio.silencio || (audio.volumen ?? 1) <= 0.001 ? tx.activarAudio : tx.silenciar}
                      </button>
                      {audio.origenClip && (
                        <button type="button" className="ghost small" onClick={separarOEnlazarAudio}>
                          {tx.enlazarAlClip}
                        </button>
                      )}
                      <button type="button" className="ghost small" onClick={duplicarAudioSel}>
                        {tx.duplicar}
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        title={tx.exportarAudioAyuda}
                        onClick={() => recCtl.current?.exportarAudio({ id: audio.id, nombre: nombreAudio })}
                      >
                        {tx.exportarAudio}
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => {
                          rec.mutar((p) => ({ ...p, ...quitarAudiosEnEdicion(p, [audio.id]) }))
                          rec.seleccionar(null)
                        }}
                      >
                        {tx.quitarDePista}
                      </button>
                    </div>
                  </div>
                </>
              )
            }

            if (clipNombreSel) {
              const clipSel = rec.datos?.clips.find((c) => c.nombre === clipNombreSel)
              const ajSel = rec.ajustes[clipNombreSel] ?? (clipSel ? ajusteDeClip(clipSel) : ajusteBase())
              const clipDatos = rec.datos?.clips.find((c) => c.nombre === (ajSel.fuente ?? clipNombreSel))
              // Una foto es siempre la misma y no suena: sin velocidad, reversa, congelado ni audio (Spec 15.I).
              const controles = controlesSel
              const bloqueSel = recPos?.eff.find((x) => x.c.nombre === clipNombreSel)
              const idxBloque = bloqueSel ? recPos!.eff.indexOf(bloqueSel) : -1
              const salidaIni = idxBloque >= 0 ? (recPos!.S[idxBloque] ?? 0) : 0
              const localEnClip = bloqueSel
                ? Math.round(clamp(m.reloj.get() - salidaIni, 0, bloqueSel.d) * 100) / 100
                : 0
              const separado = rec.audios.some((a) => a.origenClip === clipNombreSel)
              const setClipAj = (patch: Partial<Ajuste>) =>
                ponAjustes((m2) => ({
                  ...m2,
                  [clipNombreSel]: { ...(m2[clipNombreSel] ?? ajSel), ...patch }
                }))
              const animar = (id: GrupoAnimacion, cambio: CambioAnimacion, arrastrando = false) => {
                const largo = largoDeAnimacion(recPos?.eff ?? [], clipNombreSel, id)
                if (largo === undefined) return
                const con = (m2: Record<string, Ajuste>) => {
                  const antes = m2[clipNombreSel] ?? ajSel
                  const nuevo = conAnimacion(antes, id, largo, cambio)
                  return nuevo === antes ? m2 : { ...m2, [clipNombreSel]: nuevo }
                }
                if (arrastrando) rec.arrastreMover((p) => ({ ...p, ajustes: con(p.ajustes) }))
                else ponAjustes(con)
              }
              // Solo los sueltos: los de una animación se cambian y se quitan juntos, en «Animación».
              const kfs = (ajSel.keyframes ?? []).filter((k) => !k.grupo).sort((a, b) => a.t - b.t)
              const ponKfs = (sueltos: KeyframeTransform[]) => {
                const deAnimacion = (ajSel.keyframes ?? []).filter((k) => k.grupo)
                setClipAj({ keyframes: [...deAnimacion, ...sueltos].sort((a, b) => a.t - b.t) })
              }
              const fmtAct = rec.formato ?? 'vertical'
              const cropAct = ajSel.crop ?? { x: 0, y: 0, w: 1, h: 1 }
              return (
                <>
                  <div className="rec-inspector-head">
                    <span className="rec-inspector-tipo">
                      {ajSel.congelarEn !== undefined ? tx.congelado : ajSel.fuente ? tx.copia : tx.clip}
                    </span>
                    <span className="rec-inspector-nombre" title={nombreDeClip(clipNombreSel, rec.ajustes)}>
                      {selExtra.length > 0
                        ? tx.seleccionados(selExtra.length + 1)
                        : nombreDeClip(clipNombreSel, rec.ajustes)}
                    </span>
                  </div>
                  <div className="rec-inspector-cuerpo">
                    <div className="rec-campo">
                      <span className="rec-campo-fila">
                        <span className="muted">{tx.formatoSalida}</span>
                        <b>{fmtAct === 'vertical' ? '9:16' : fmtAct === 'horizontal' ? '16:9' : '1:1'}</b>
                      </span>
                      <div className="rec-pills iguales">
                        {(
                          [
                            ['vertical', '9:16'],
                            ['horizontal', '16:9'],
                            ['cuadrado', '1:1']
                          ] as const
                        ).map(([val, lbl]) => (
                          <button
                            key={val}
                            type="button"
                            className={`rec-pill${fmtAct === val ? ' activa' : ''}`}
                            onClick={() => rec.mutar((p) => ({ ...p, formato: val }))}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    {ajSel.congelarEn === undefined && (
                      <div className="rec-seccion">
                        {controles.velocidad && (
                          <label className="rec-campo">
                            <span className="rec-campo-fila">
                              <span className="muted">{tx.velocidad}</span>
                              <b>{(ajSel.velocidad ?? 1).toFixed(2).replace(/\.00$/, '')}×</b>
                            </span>
                            <div className="rec-pills">
                              {[0.5, 1, 1.5, 2].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  className={`rec-pill${Math.abs((ajSel.velocidad ?? 1) - v) < 0.02 ? ' activa' : ''}`}
                                  onClick={() => setClipAj({ velocidad: v })}
                                >
                                  {v}×
                                </button>
                              ))}
                            </div>
                            <input
                              type="range"
                              min={0.25}
                              max={4}
                              step={0.05}
                              value={ajSel.velocidad ?? 1}
                              onChange={(e) => setClipAj({ velocidad: Number(e.target.value) })}
                            />
                          </label>
                        )}
                        <div className="rec-pills">
                          {controles.reversa && (
                            <button
                              type="button"
                              className={`rec-pill${ajSel.reversa ? ' activa' : ''}`}
                              onClick={() => setClipAj({ reversa: !ajSel.reversa })}
                            >
                              <Icono de="reversa" /> {tx.reversa}
                            </button>
                          )}
                          <button type="button" className="rec-pill" onClick={duplicarClipSel}>
                            <Icono de="duplicar" /> {tx.duplicar}
                          </button>
                          {controles.congelar && (
                            <button type="button" className="rec-pill" onClick={congelarEnCabezal}>
                              <Icono de="congelar" /> {tx.congelar}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="rec-seccion">
                      <span className="rec-campo-fila">
                        <span className="muted">{tx.reencuadre}</span>
                        <b>{Math.round(cropAct.w * 100)}%</b>
                      </span>
                      <div className="rec-pills">
                        <button
                          type="button"
                          className={`rec-pill${!ajSel.crop ? ' activa' : ''}`}
                          onClick={() => setClipAj({ crop: undefined })}
                        >
                          {tx.original}
                        </button>
                        <button
                          type="button"
                          className={`rec-pill${Math.abs(cropAct.w - 0.85) < 0.02 ? ' activa' : ''}`}
                          onClick={() => setClipAj({ crop: { x: 0.075, y: 0.075, w: 0.85, h: 0.85 } })}
                        >
                          {tx.zoom115}
                        </button>
                        <button
                          type="button"
                          className={`rec-pill${Math.abs(cropAct.w - 0.72) < 0.02 ? ' activa' : ''}`}
                          onClick={() => setClipAj({ crop: { x: 0.14, y: 0.14, w: 0.72, h: 0.72 } })}
                        >
                          {tx.primerPlano}
                        </button>
                      </div>
                      {ajSel.crop && (
                        <div className="rec-grid-2">
                          <label className="rec-campo">
                            <span className="muted">{tx.posX}</span>
                            <input
                              type="range"
                              min={0}
                              max={Math.round((1 - cropAct.w) * 100)}
                              step={1}
                              value={Math.round(cropAct.x * 100)}
                              onChange={(e) => setClipAj({ crop: { ...cropAct, x: Number(e.target.value) / 100 } })}
                            />
                          </label>
                          <label className="rec-campo">
                            <span className="muted">{tx.posY}</span>
                            <input
                              type="range"
                              min={0}
                              max={Math.round((1 - cropAct.h) * 100)}
                              step={1}
                              value={Math.round(cropAct.y * 100)}
                              onChange={(e) => setClipAj({ crop: { ...cropAct, y: Number(e.target.value) / 100 } })}
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    <div className="rec-seccion">
                      <div className="rec-campo-fila">
                        <span className="muted">{tx.colorYFiltros}</span>
                        {ajSel.color && (
                          <button type="button" className="ghost small" onClick={() => setClipAj({ color: undefined })}>
                            {tx.restablecer}
                          </button>
                        )}
                      </div>
                      {(() => {
                        const colAct: AjusteColor = ajSel.color ?? {}
                        const filtroAct: FiltroVisual = colAct.filtro ?? 'ninguno'
                        const setColor = (patch: Partial<AjusteColor>) => {
                          const next: AjusteColor = { ...colAct, ...patch }
                          if (next.filtro === 'ninguno') {
                            delete next.filtro
                            delete next.intensidad
                          }
                          setClipAj({ color: Object.keys(next).length ? next : undefined })
                        }
                        return (
                          <>
                            <div className="rec-pills">
                              {FILTROS_VISUALES.map(([id, lbl]) => (
                                <button
                                  key={id}
                                  type="button"
                                  className={`rec-pill${filtroAct === id ? ' activa' : ''}`}
                                  onClick={() =>
                                    setColor(
                                      id === 'ninguno'
                                        ? { filtro: 'ninguno' }
                                        : { filtro: id, intensidad: colAct.intensidad ?? 0.7 }
                                    )
                                  }
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                            {filtroAct === 'vigneta' && <span className="muted small">{tx.soloEsteClip}</span>}
                            {filtroAct !== 'ninguno' && (
                              <label className="rec-campo">
                                <span className="rec-campo-fila">
                                  <span className="muted">{tx.intensidad}</span>
                                  <b>{Math.round((colAct.intensidad ?? 0.7) * 100)}%</b>
                                </span>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={5}
                                  value={Math.round((colAct.intensidad ?? 0.7) * 100)}
                                  onChange={(e) => setColor({ intensidad: Number(e.target.value) / 100 })}
                                />
                              </label>
                            )}
                            <label className="rec-campo">
                              <span className="rec-campo-fila">
                                <span className="muted">{tx.brillo}</span>
                                <b>{Math.round((colAct.brillo ?? 0) * 100)}%</b>
                              </span>
                              <input
                                type="range"
                                min={-50}
                                max={50}
                                step={2}
                                value={Math.round((colAct.brillo ?? 0) * 100)}
                                onChange={(e) => setColor({ brillo: Number(e.target.value) / 100 })}
                              />
                            </label>
                            <div className="rec-grid-2">
                              <label className="rec-campo">
                                <span className="muted">
                                  {tx.contrasteDice(Math.round((colAct.contraste ?? 1) * 100))}
                                </span>
                                <input
                                  type="range"
                                  min={50}
                                  max={200}
                                  step={5}
                                  value={Math.round((colAct.contraste ?? 1) * 100)}
                                  onChange={(e) => setColor({ contraste: Number(e.target.value) / 100 })}
                                />
                              </label>
                              <label className="rec-campo">
                                <span className="muted">{tx.satDice(Math.round((colAct.saturacion ?? 1) * 100))}</span>
                                <input
                                  type="range"
                                  min={0}
                                  max={200}
                                  step={5}
                                  value={Math.round((colAct.saturacion ?? 1) * 100)}
                                  onChange={(e) => setColor({ saturacion: Number(e.target.value) / 100 })}
                                />
                              </label>
                            </div>
                          </>
                        )
                      })()}
                    </div>

                    {bloqueSel && (
                      <AnimacionesDeClip
                        key={clipNombreSel}
                        keyframes={ajSel.keyframes}
                        largoDe={(id) => largoDeAnimacion(recPos?.eff ?? [], clipNombreSel, id) ?? 0}
                        cambiar={animar}
                        alAgarrar={rec.arrastreInicio}
                        alSoltar={rec.arrastreFin}
                      />
                    )}

                    <ControlesKeyframes
                      key={`kf-${clipNombreSel}`}
                      keyframes={kfs}
                      ahora={localEnClip}
                      nuevo={(k) => {
                        const col0 = ajSel.color ?? {}
                        return {
                          t: localEnClip,
                          escala: k?.escala ?? 1,
                          x: k?.x ?? 0,
                          y: k?.y ?? 0,
                          rotacion: k?.rotacion ?? 0,
                          opacidad: k?.opacidad ?? 1,
                          brillo: k?.brillo ?? col0.brillo ?? 0,
                          contraste: k?.contraste ?? col0.contraste ?? 1,
                          saturacion: k?.saturacion ?? col0.saturacion ?? 1,
                          intensidad:
                            k?.intensidad ?? col0.intensidad ?? (col0.filtro && col0.filtro !== 'ninguno' ? 0.7 : 0)
                        }
                      }}
                      poner={ponKfs}
                      onIr={(t) => irA(salidaIni + t, { recorriendo: false })}
                      color={(kfAct, upKf) => (
                        <>
                          <div className="rec-grid-2">
                            <label className="rec-campo">
                              <span className="muted">
                                {tx.brilloPor(Math.round((kfAct.brillo ?? ajSel.color?.brillo ?? 0) * 100))}
                              </span>
                              <input
                                type="range"
                                min={-50}
                                max={50}
                                step={2}
                                value={Math.round((kfAct.brillo ?? ajSel.color?.brillo ?? 0) * 100)}
                                onChange={(e) => upKf({ brillo: Number(e.target.value) / 100 })}
                              />
                            </label>
                            <label className="rec-campo">
                              <span className="muted">
                                {tx.contrPor(Math.round((kfAct.contraste ?? ajSel.color?.contraste ?? 1) * 100))}
                              </span>
                              <input
                                type="range"
                                min={50}
                                max={200}
                                step={5}
                                value={Math.round((kfAct.contraste ?? ajSel.color?.contraste ?? 1) * 100)}
                                onChange={(e) => upKf({ contraste: Number(e.target.value) / 100 })}
                              />
                            </label>
                          </div>
                          <div className="rec-grid-2">
                            <label className="rec-campo">
                              <span className="muted">
                                {tx.satPor(Math.round((kfAct.saturacion ?? ajSel.color?.saturacion ?? 1) * 100))}
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={200}
                                step={5}
                                value={Math.round((kfAct.saturacion ?? ajSel.color?.saturacion ?? 1) * 100)}
                                onChange={(e) => upKf({ saturacion: Number(e.target.value) / 100 })}
                              />
                            </label>
                            {ajSel.color?.filtro && ajSel.color.filtro !== 'ninguno' && (
                              <label className="rec-campo">
                                <span className="muted">
                                  {tx.intenPor(Math.round((kfAct.intensidad ?? ajSel.color?.intensidad ?? 0.7) * 100))}
                                </span>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={5}
                                  value={Math.round((kfAct.intensidad ?? ajSel.color?.intensidad ?? 0.7) * 100)}
                                  onChange={(e) => upKf({ intensidad: Number(e.target.value) / 100 })}
                                />
                              </label>
                            )}
                          </div>
                        </>
                      )}
                    />

                    {controles.audio && ajSel.congelarEn === undefined && (
                      <div className="rec-seccion">
                        <label className="rec-campo">
                          <span className="rec-campo-fila">
                            <span className="muted">{tx.volumen}</span>
                            <b>{ajSel.silencio ? '0%' : `${Math.round((ajSel.volumen ?? 1) * 100)}%`}</b>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={200}
                            step={5}
                            disabled={separado}
                            value={Math.round((ajSel.silencio ? 0 : (ajSel.volumen ?? 1)) * 100)}
                            onChange={(e) => {
                              const v = Number(e.target.value) / 100
                              setClipAj({ volumen: v, silencio: v <= 0.001 })
                            }}
                          />
                        </label>
                        <div className="rec-grid-2">
                          <label className="rec-campo">
                            <span className="muted">{tx.fadeIn}</span>
                            <input
                              type="number"
                              min={0}
                              max={10}
                              step={0.1}
                              disabled={separado}
                              value={ajSel.fadeIn ?? 0}
                              onChange={(e) =>
                                setClipAj({ fadeIn: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })
                              }
                            />
                          </label>
                          <label className="rec-campo">
                            <span className="muted">{tx.fadeOut}</span>
                            <input
                              type="number"
                              min={0}
                              max={10}
                              step={0.1}
                              disabled={separado}
                              value={ajSel.fadeOut ?? 0}
                              onChange={(e) =>
                                setClipAj({ fadeOut: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })
                              }
                            />
                          </label>
                        </div>
                        <label className="rec-campo">
                          <span className="rec-campo-fila">
                            <span className="muted">{tx.desfaseAudio}</span>
                            <b>{(ajSel.audioOffset ?? 0).toFixed(2)} s</b>
                          </span>
                          <input
                            type="range"
                            min={-2}
                            max={2}
                            step={0.05}
                            disabled={separado}
                            value={ajSel.audioOffset ?? 0}
                            onChange={(e) => setClipAj({ audioOffset: Math.round(Number(e.target.value) * 100) / 100 })}
                          />
                        </label>
                        <div className="rec-acciones-col">
                          {!separado && (
                            <button
                              type="button"
                              className="ghost small"
                              onClick={() => {
                                const silencio = !ajSel.silencio
                                setClipAj({
                                  silencio,
                                  volumen: silencio ? 0 : ajSel.volumen > 0.001 ? ajSel.volumen : 1
                                })
                              }}
                            >
                              {ajSel.silencio || (ajSel.volumen ?? 1) <= 0.001 ? tx.activarAudio : tx.silenciar}
                            </button>
                          )}
                          <button type="button" className="ghost small" onClick={separarOEnlazarAudio}>
                            {separado ? tx.enlazarAudio : tx.separarAudio}
                          </button>
                        </div>
                      </div>
                    )}
                    {bloqueSel && (
                      <span className="muted small">
                        {/* Una foto no tiene un largo propio del que usar una parte. */}
                        {clipDatos && clipDatos.tipo !== 'imagen'
                          ? tx.enVideoDe(bloqueSel.d.toFixed(1), clipDatos.duracion.toFixed(1))
                          : tx.enVideo(bloqueSel.d.toFixed(1))}
                      </span>
                    )}
                  </div>
                </>
              )
            }

            const fmtGlobal = rec.formato ?? 'vertical'
            return (
              <>
                <div className="rec-inspector-head">
                  <span className="rec-inspector-tipo">{tx.inspector}</span>
                  <span className="rec-inspector-nombre">{tx.clips(rec.datos?.clips.length ?? 0)}</span>
                </div>
                <div className="rec-inspector-vacio">
                  <div className="rec-campo">
                    <span className="rec-campo-fila">
                      <span className="muted">{tx.formatoSalida}</span>
                      <b>{fmtGlobal === 'vertical' ? '9:16' : fmtGlobal === 'horizontal' ? '16:9' : '1:1'}</b>
                    </span>
                    <div className="rec-pills iguales">
                      {(
                        [
                          ['vertical', '9:16'],
                          ['horizontal', '16:9'],
                          ['cuadrado', '1:1']
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          className={`rec-pill${fmtGlobal === val ? ' activa' : ''}`}
                          onClick={() => rec.mutar((p) => ({ ...p, formato: val }))}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <span>{rico(tx.vacioElegir, { b: (x) => <b>{x}</b> })}</span>
                  <span>{rico(tx.vacioArrastrar, { b: (x) => <b>{x}</b> })}</span>
                </div>
              </>
            )
          })}
        />
      ) : (
        <Monitor
          m={exportado}
          escena={<EscenaEnCurso reloj={m.reloj} clips={escenasMostradas} />}
          antes={antes}
          despues={despues}
          vertical={guion?.formato === 'vertical'}
          label={tx.videoDe(card.title)}
          inspector={vistaClips !== 'exportado' && (escenaEdicion || esSubtitulos) ? inspectorMotor : undefined}
          ocultarSelector={!!selectorVistaClips}
        >
          {selectorVistaClips}
        </Monitor>
      )}
      <LineaDeTiempo
        sessionId={sessionId}
        duracion={duracionMostrada}
        gesto={rec.arrastrando}
        reloj={m.reloj}
        playing={enVistaEditor ? recSonando : m.playing}
        escenas={escenasMostradas}
        piezas={enVistaEditor ? [] : piezas}
        audios={enVistaEditor ? audiosMostrados : []}
        textos={enVistaEditor ? textosMostrados : []}
        imagenes={enVistaEditor ? imagenesMostradas : []}
        efectos={enVistaEditor ? efectos.mostrados : []}
        textoElegido={textoSel ?? subSel ?? imagenSel ?? efectoSel}
        onTexto={(tc) => {
          if (tc.tipo === 'imagen') return elegirImagen(tc)
          if (tc.tipo === 'efecto') return efectos.elegir(tc)
          rec.seleccionar({ tipo: tc.tipo, id: tc.id })
          irA(tc.desde, { recorriendo: false })
        }}
        pistas={enVistaEditor ? [] : pistas}
        rango={m.rango}
        elegida={enVistaEditor ? selClip : elegida}
        pieza={pieza}
        audioElegido={audioSel}
        audioExtras={enVistaEditor ? [...selExtraAudio, ...audiosEnlazadosSel] : selExtraAudio}
        audioPistas={rec.audioPistas}
        agente={p.working ? foco : undefined}
        sinEscenas={enVistaEditor ? tx.clipsDelVideo : sinEscenas}
        onIr={irA}
        onRango={rango}
        onEscena={(c) => (enVistaEditor ? rec.seleccionar({ tipo: 'clip', id: c.id }) : elegirEscena(c))}
        onPieza={(c) => {
          if (enVistaEditor) return
          elegirPieza(c as Clip & PiezaMotor)
        }}
        onAudio={(a, multi) => {
          if (rec.audios.some((x) => x.id === a.id)) {
            // Ctrl+clic sobre una pieza con la selección ya en audio: la agrega o la quita.
            if (multi && rec.seleccion?.tipo === 'audio') {
              const todos = new Set([rec.seleccion.id, ...(rec.seleccion.extra ?? [])])
              if (todos.has(a.id)) todos.delete(a.id)
              else todos.add(a.id)
              const [base, ...rest] = [...todos]
              rec.seleccionar(base ? { tipo: 'audio', id: base, ...(rest.length ? { extra: rest } : {}) } : null)
            } else {
              rec.seleccionar({ tipo: 'audio', id: a.id })
            }
          } else if (a.origenClip) {
            // Enlazado: el clic elige el clip, que lleva su audio consigo (se mueve, recorta y borra con él).
            rec.seleccionar({ tipo: 'clip', id: a.bloque ?? a.origenClip })
          }
        }}
        editar={enVistaEditor ? editar : undefined}
        vacia={
          enVistaEditor && proyectoVacio
            ? { onImportar: () => entradaArchivos.current?.click(), importando }
            : undefined
        }
        portada={
          enVistaEditor && portada.info ? <PortadaClip portada={portada.info} onAbrir={portada.abrir} /> : undefined
        }
        voz={
          enVistaEditor && lineasVoz.length
            ? {
                lineas: lineasVoz,
                elegida: vozSel,
                onElegir: (l) => rec.seleccionar({ tipo: 'voz', clip: l.clip, indice: l.indice })
              }
            : undefined
        }
        ondaSrc={enVistaEditor ? (src) => `/api/recortes/onda?${params({ ...rec.donde, src })}` : undefined}
      />
      <input
        ref={entradaArchivos}
        type="file"
        multiple
        accept={ACEPTA_IMPORTAR}
        hidden
        aria-label={tx.importarAyuda}
        onChange={(e) => {
          const f = [...(e.currentTarget.files ?? [])]
          e.currentTarget.value = ''
          if (f.length) void soltarArchivos(f)
        }}
      />
      <input
        ref={entradaImagen}
        type="file"
        accept={EXT_IMAGEN.join(',')}
        hidden
        aria-label={tx.elegirImagenAyuda}
        onChange={(e) => {
          const f = [...(e.currentTarget.files ?? [])]
          e.currentTarget.value = ''
          if (f.length) alElegirImagen.current(f)
        }}
      />
    </>
  )
}

/** Lo menos que dura una pieza de la línea al recortarla, en segundos. */
const MINIMO: Record<TextoClip['tipo'], number> = { texto: 0.2, sub: 0.2, imagen: MIN_IMAGEN, efecto: MIN_EFECTO }

// texto-fijo: lo lee el agente
const TIPOS: Record<string, string> = {
  texto: 'texto',
  imagen: 'imagen',
  video: 'video',
  '3d': '3D',
  dibujo: 'dibujo',
  forma: 'forma'
}
/** El nombre de una pieza. La que dura casi todo el video (el mundo, los subtítulos) se llama por su componente. */
function nombreDePieza(x: PiezaMotor & { desde: number; hasta: number }, duracion: number) {
  const { piezas, pieza } = textos('editor')
  const capa = !!duracion && x.hasta - x.desde >= duracion * 0.9
  const suyo = capa ? x.componentes[0] : x.texto || x.componentes[0]
  return suyo || (piezas[x.tipo as keyof typeof piezas] ?? pieza)
}

/**
 * Qué es algo elegido en el cuadro o en sus piezas, para el agente. Los componentes, del de fuera al de dentro, y solo los
 * cuatro de más adentro, que son los que lo dibujan.
 */
const deQueEs = (x: { tipo: string; texto: string; componentes: string[] }) => ({
  que: TIPOS[x.tipo] ?? 'elemento',
  ...(x.texto ? { texto: x.texto } : {}),
  ...(x.componentes.length ? { componentes: x.componentes.slice(0, 4).reverse().join(' › ') } : {})
})

/** Los subtítulos que declaró el estilo (`ref`): se quedan cuando se reemplazan los propios (un .srt, los automáticos). */
function soloDelEstilo(subs: SubtituloItem[] | undefined): SubtituloItem[] {
  return (subs ?? []).filter((x) => x.ref)
}

/**
 * El inspector de una capa que declaró el estilo (Spec 15.O): qué es, qué dice y cuándo sale, sin campos. Guardar no la
 * escribe (el render ya la quemó en el video), así que no se ofrece nada que se perdería; editarla es la 15.P.
 */
/**
 * El inspector de una capa que declaró el estilo. De solo lectura (Spec 15.O) salvo con `editar`: una capa que el render
 * del estilo vuelve a dibujar con lo cambiado (Spec 15.P), cuyas palabras se editan aquí —un campo por texto en una
 * tarjeta— y cuyo tramo se mueve y recorta en la línea de tiempo. Si ya no es la del estilo, lo dice y la restaura.
 * Cada campo trae los renglones del texto, y un salto que se escribe es un renglón más (issue 186); en una línea de
 * subtítulos, que va en uno, es un espacio. Sus `avisos` (no cabe, se tapa con otra) van arriba.
 */
function CapaDelEstilo({
  capa = 'texto',
  texto,
  desde,
  hasta,
  avisos,
  editar
}: {
  capa?: 'texto' | 'tarjeta' | 'material' | 'subtitulo'
  texto: string
  desde: number
  hasta: number
  avisos?: string[]
  editar?: {
    textos?: string[]
    /** Una línea de subtítulos va en un renglón: un salto que se escribe ahí es un espacio. */
    unRenglon?: boolean
    cambiada: boolean
    cambiar: (c: { texto?: string; textos?: string[] }) => void
    restaurar: () => void
  }
}) {
  const tx = useTextos('editor')
  const suyos = editar?.textos
  return (
    <>
      <div className="rec-inspector-head">
        <span className="rec-inspector-tipo">{tx.capas[capa]}</span>
        <span className="rec-inspector-nombre" title={texto}>
          {texto}
        </span>
      </div>
      <div className="rec-inspector-cuerpo">
        {avisos?.map((a) => (
          <p key={a} className="rec-aviso">
            <Icono de="alerta" />
            <span>{a}</span>
          </p>
        ))}
        {!editar ? (
          <p className="rec-solo-lectura">
            <Icono de="candado" />
            <span>{tx.soloLectura}</span>
          </p>
        ) : editar.cambiada ? (
          <div className="rec-capa-cambiada">
            <Icono de="lapiz" />
            <span>{tx.cambiada}</span>
            <button type="button" className="ghost small" onClick={editar.restaurar}>
              <Icono de="deshacer" />
              {tx.restaurar}
            </button>
          </div>
        ) : (
          <p className="rec-solo-lectura">
            <Icono de="lapiz" />
            <span>{tx.delEstilo}</span>
          </p>
        )}
        {editar && suyos ? (
          suyos.map((t, i) => (
            // Los textos de una tarjeta no tienen id: su lugar en la tarjeta es lo que los nombra.
            // biome-ignore lint/suspicious/noArrayIndexKey: el orden de los textos de una tarjeta es fijo
            <label key={i} className="rec-campo">
              <span className="muted">{tx.textoN(i + 1)}</span>
              <textarea
                className="rec-input-txt"
                rows={2}
                value={t}
                onChange={(e) => editar.cambiar({ textos: suyos.map((x, k) => (k === i ? e.target.value : x)) })}
              />
            </label>
          ))
        ) : editar ? (
          <label className="rec-campo">
            <span className="muted">{tx.contenido}</span>
            <textarea
              className="rec-input-txt"
              rows={2}
              value={texto}
              onChange={(e) =>
                editar.cambiar({ texto: editar.unRenglon ? e.target.value.replace(/\n/g, ' ') : e.target.value })
              }
            />
          </label>
        ) : (
          <div className="rec-campo">
            <span className="muted">{capa === 'material' ? tx.archivo : tx.contenido}</span>
            <p className="rec-capa-texto">{texto}</p>
          </div>
        )}
        <div className="rec-campo">
          <span className="muted">{tx.aparece}</span>
          <span className="mono">
            {mmss(desde, true)} – {mmss(hasta, true)}
          </span>
          {editar && <span className="muted small">{tx.mueveEnLinea}</span>}
        </div>
      </div>
    </>
  )
}

/** Lo que contesta el servidor con un archivo ya en el proyecto: el cambio, sin encuadre todavía. */
type MaterialSubido = { material: Pick<MaterialCambiado, 'src' | 'tipo' | 'nombre' | 'ancho' | 'alto' | 'dura'> }
/** Lo que se puede poner en lugar de una foto o de un clip del estilo, y su tope (el de `importarArchivo`). */
const ACEPTA_FOTO = '.png,.jpg,.jpeg,.webp'
const ACEPTA_CLIP = `${ACEPTA_FOTO},.mp4,.mov,.webm`
const MAX_MATERIAL = 100_000_000

/**
 * El inspector de una foto o un clip del estilo que se puede cambiar (issue 662): se pone otro, de la computadora o de
 * «Mis imágenes», y se encuadra. Su sitio, su tramo y su movimiento siguen siendo los del estilo; lo dibuja su plantilla.
 */
export function MaterialDelEstilo({
  donde,
  fila,
  desde,
  hasta,
  enOtroMomento,
  cambiar
}: {
  donde: Donde
  fila: Pick<OverlayTexto, 'texto' | 'soloFoto' | 'material' | 'falta' | 'sinSitio'>
  /** El tramo de todas las tomas de su hueco. */
  desde: number
  hasta: number
  /** El mismo archivo del estilo sale también en otro momento, que no cambia con este. */
  enOtroMomento: boolean
  cambiar(m?: MaterialCambiado): void
}) {
  const tx = useTextos('editor')
  const entrada = useRef<HTMLInputElement>(null)
  const [eligiendo, setEligiendo] = useState(false)
  const [subiendo, setSubiendo] = useState(false)
  const { material: m, soloFoto, falta, sinSitio } = fila
  const nombre = m?.nombre ?? fila.texto
  const faltan = m && !falta ? leFaltan(m, hasta - desde) : 0

  const poner = ({ material }: MaterialSubido) => {
    if (soloFoto && material.tipo === 'clip') throw new Error(tx.materialSoloFoto)
    cambiar({ ...material, x: 0.5, y: 0.5, zoom: 1, ...(material.tipo === 'clip' ? { desde: 0 } : {}) })
  }
  async function deLaComputadora(archivo: File) {
    setSubiendo(true)
    try {
      if (archivo.size > MAX_MATERIAL) throw new Error(tx.materialPesaMucho)
      const q = params({ ...donde, nombre: archivo.name, para: 'material' })
      const r = await subirArchivo<MaterialSubido & { error?: string }>(`/api/recortes/importar?${q}`, archivo)
      if (!r.ok || !r.datos?.material) throw new Error(r.datos?.error ?? textos('base').respondio(r.status))
      poner({ material: r.datos.material })
    } catch (e) {
      toast.error(tx.noImporte(archivo.name), { descripcion: mensaje(e) })
    }
    setSubiendo(false)
  }

  const deslizador = (campo: 'x' | 'y' | 'zoom', dice: string, valor: number, min: number, max: number) =>
    m && (
      <label className="rec-campo">
        <span className="rec-campo-fila">
          <span className="muted">{dice}</span>
          <b>{valor}%</b>
        </span>
        <input
          type="range"
          min={min}
          max={max}
          value={valor}
          onChange={(e) => cambiar({ ...m, [campo]: Number(e.target.value) / 100 })}
        />
      </label>
    )

  return (
    <>
      <div className="rec-inspector-head">
        <span className="rec-inspector-tipo">{tx.capas.material}</span>
        <span className="rec-inspector-nombre" title={nombre}>
          {nombre}
        </span>
      </div>
      <div className="rec-inspector-cuerpo rec-material">
        {[
          falta && tx.materialFalta(nombre),
          !m && sinSitio && tx.materialSinSitio(sinSitio),
          faltan > 0 && tx.materialCorto(String(faltan).replace('.', tx.decimal))
        ].map(
          (a) =>
            a && (
              <p key={a} className="rec-aviso" role="alert">
                <Icono de="alerta" />
                <span>{a}</span>
              </p>
            )
        )}
        {m ? (
          <div className="rec-capa-cambiada">
            <Icono de="lapiz" />
            <span>{tx.materialCambiado}</span>
            <button type="button" className="ghost small" onClick={() => cambiar()}>
              <Icono de="deshacer" />
              {tx.materialRestaurar}
            </button>
          </div>
        ) : (
          <p className="rec-solo-lectura">
            <Icono de="lapiz" />
            <span>{soloFoto ? tx.materialDeFoto : tx.materialDeClip}</span>
          </p>
        )}
        <div className="rec-material-elegir">
          <button type="button" className="ghost small" disabled={subiendo} onClick={() => entrada.current?.click()}>
            <Icono de="importar" />
            {subiendo ? tx.importando : tx.materialComputadora}
          </button>
          <button type="button" className="ghost small" disabled={subiendo} onClick={() => setEligiendo(true)}>
            <Icono de="imagen" />
            {tx.materialMisImagenes}
          </button>
          <input
            ref={entrada}
            type="file"
            hidden
            accept={soloFoto ? ACEPTA_FOTO : ACEPTA_CLIP}
            onChange={(e) => {
              const archivo = e.target.files?.[0]
              // Vacío: elegir el mismo archivo otra vez también cuenta.
              e.target.value = ''
              if (archivo) void deLaComputadora(archivo)
            }}
          />
        </div>
        {m && deslizador('zoom', tx.materialAcercar, Math.round(m.zoom * 100), 100, 300)}
        <div className="rec-grid-2">
          {m && deslizador('x', tx.materialX, Math.round(m.x * 100), 0, 100)}
          {m && deslizador('y', tx.materialY, Math.round(m.y * 100), 0, 100)}
        </div>
        {m?.tipo === 'clip' && (
          <CampoNumero
            nombre={tx.materialDesde}
            valor={m.desde ?? 0}
            rango={[0, Math.max(0, (m.dura ?? Number.POSITIVE_INFINITY) - 0.1)]}
            paso={0.1}
            onCambio={(desde) => cambiar({ ...m, desde })}
          />
        )}
        <div className="rec-campo">
          <span className="muted">{tx.aparece}</span>
          <span className="mono">
            {mmss(desde, true)} – {mmss(hasta, true)}
          </span>
          {enOtroMomento && <span className="muted small">{tx.materialOtroMomento}</span>}
        </div>
      </div>
      {eligiendo && (
        <ElegirImagen
          ayuda={tx.materialElegirAyuda}
          onCerrar={() => setEligiendo(false)}
          onElegir={async (ruta) => {
            // texto-fijo: es la clave del pedido, no se enseña
            const medio = { ...donde, origen: 'imagen-material', id: ruta }
            poner(await api<MaterialSubido>('/api/recortes/medio', medio))
            setEligiendo(false)
          }}
        />
      )}
    </>
  )
}

/** Dónde está una caja dentro del cuadro, dicho en palabras para el agente. */
function lugar({ x, y, w, h }: Elemento['caja']) {
  if (w > 0.85 && h > 0.85) return 'ocupa todo el cuadro'
  const cx = x + w / 2
  const cy = y + h / 2
  const v = cy < 0.33 ? 'arriba' : cy > 0.66 ? 'abajo' : ''
  const l = cx < 0.33 ? 'a la izquierda' : cx > 0.66 ? 'a la derecha' : ''
  return v && l ? `${v} ${l}` : v || l || 'al centro'
}

/** La escena que suena, junto al reloj: solo se vuelve a pintar cuando cambia de escena. */
function EscenaEnCurso({ reloj: r, clips }: { reloj: Reloj; clips: Clip[] }) {
  const tx = useTextos('editor')
  const i = useSyncExternalStore(r.oir, () => clips.findLastIndex((c) => c.desde <= r.get() + 0.001))
  const c = clips[i]
  return c ? (
    <>
      {tx.escenaN(c.marca)} · <span className="muted">{c.nombre}</span>
    </>
  ) : null
}

/**
 * El sonido al recorrer la línea de tiempo: un pedacito de la voz (o de lo que suene) en cada sitio por el que pasa el
 * ratón, como al arrastrar en un editor. Sin sonido (el botón del transporte), nada.
 */
function useSonido(sessionId: string, pistas: Pista[], silencio: boolean) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const ultimo = useRef(0)
  const parar = useRef<ReturnType<typeof setTimeout>>(undefined)
  const datos = useRef({ pistas, silencio })
  datos.current = { pistas, silencio }
  // La voz primero: es lo que se busca al recorrer.
  return useCallback(
    (t: number) => {
      const { pistas, silencio } = datos.current
      const p = [...pistas]
        .sort((a, b) => Number(/voz|narr|voice/i.test(b.ruta)) - Number(/voz|narr|voice/i.test(a.ruta)))
        .find((x) => t >= x.desde && t < x.hasta)
      const ahora = performance.now()
      if (!p || silencio || ahora - ultimo.current < 70) return
      ultimo.current = ahora
      const a = (audio.current ??= new Audio())
      if (a.dataset.ruta !== p.ruta) {
        a.src = `/api/sessions/${sessionId}/vivo/${p.ruta.split('/').map(encodeURIComponent).join('/')}`
        a.dataset.ruta = p.ruta
      }
      a.currentTime = t - p.desde + p.recorte
      a.play().catch(() => {})
      clearTimeout(parar.current)
      parar.current = setTimeout(() => a.pause(), 120)
    },
    [sessionId]
  )
}

const ultimaHerramienta = (events: AgentEvent[]) => buildTimeline(events).findLast((i) => i.kind === 'tool')

/**
 * La escena en la que trabaja el agente: la que acaba de cambiar en el guion (al volver a correrlo, una tanda nueva o un
 * arreglo), o la que nombra su última herramienta (`b21`, su cuadro de revisión, o una imagen que solo usa ella). Gana
 * la que pasó después.
 */
function useFoco(sessionId: string, guion: Guion | undefined, clips: Toma[], conGuion: boolean): string | undefined {
  const [foco, setFoco] = useState<string>()
  const antes = useRef<Map<string, string> | undefined>(undefined)
  useEffect(() => {
    if (!guion) return
    const ahora = new Map(
      (guion.parrafos ?? []).flatMap((p) => p.beats ?? []).map((b) => [b.id, JSON.stringify([b.say, b.v])])
    )
    const cambio = antes.current && [...ahora].find(([id, s]) => antes.current!.get(id) !== s)?.[0]
    if (cambio) setFoco(cambio)
    antes.current = ahora
  }, [guion])

  // Solo cambia con otra herramienta, no con lo que esa va contestando. Sin guion no hay escenas que nombrar.
  const ultima = useDeEventos(sessionId, (events) => (conGuion ? ultimaHerramienta(events)?.key : undefined))
  const textos = useMemo(() => clips.map((c) => [c.id, JSON.stringify(c.v)] as const), [clips])
  useEffect(() => {
    const h = ultima && ultimaHerramienta(eventos.lista(sessionId) ?? [])
    if (!h) return
    const dicho = JSON.stringify(h.input ?? '')
    const ids = new Set(textos.map(([id]) => id))
    const nombrado = [...dicho.matchAll(/\b(b\d{2,3})\b/g)].map((m) => m[1]).find((id) => ids.has(id))
    // Una imagen de public/ que solo usa una escena: la está preparando.
    const imagen = /[\w.-]+\.(png|jpe?g|webp|mp4)/i.exec(String(h.input?.file_path ?? ''))?.[0]
    const usan = imagen ? textos.filter(([, v]) => v.includes(imagen)) : []
    const id = nombrado ?? (usan.length === 1 ? usan[0][0] : undefined)
    if (id) setFoco(id)
  }, [ultima])
  return foco
}

/**
 * La miniatura de una escena que aún no tiene su cuadro renderizado: su primer cuadro, dibujado aquí en 16:9 para los
 * tipos más comunes. Un clip es solo una marca: en la línea caben decenas de escenas, y cada video abre su conexión.
 */
function Cuadro({ v, pub }: { v: Record<string, any>; pub: (ruta: string) => string }) {
  const clip = (
    <span className="cuadro-clip">
      <Icono de="video" />
    </span>
  )
  let body: ReactNode
  if (v?.tipo === 'captura' && v.clip) body = clip
  else if (v?.tipo === 'captura' && v.img) body = <Recorte v={v} pub={pub} />
  else if (v?.tipo === 'titular')
    body = (
      <div className={`cuadro-titular ${v.color ?? ''}`}>
        {v.emoji && <img src={pub(v.emoji)} alt="" />}
        <span>{v.texto}</span>
      </div>
    )
  else if (v?.tipo === 'meme' && v.img)
    body = (
      <div className="cuadro-meme">
        <img src={pub(v.img)} alt="" loading="lazy" />
        {(v.etiquetas ?? []).map((e: any, i: number) => (
          <span key={i} style={{ left: `${e.x * 100}%`, top: `${e.y * 100}%` }}>
            {e.texto}
          </span>
        ))}
      </div>
    )
  else if (v?.tipo === 'tarjetas')
    body = (
      <div className="cuadro-tarjetas">
        <span>{v.titulo}</span>
        <div>
          {(v.items ?? []).map((it: any, i: number) => (
            <div key={i}>
              {it.img && it.w ? (
                <Recorte v={{ img: it.img, w: it.w, h: it.h, vista: it.recorte }} pub={pub} />
              ) : it.clip || it.video ? (
                clip
              ) : null}
            </div>
          ))}
        </div>
      </div>
    )
  else if (v?.tipo === 'logo')
    body = (
      <div className="cuadro-titular crema">
        {/* texto-fijo: nombre propio */}
        <span>{v.final ? textos('editor').cierre : `El Diff\n${v.fecha ?? ''}`}</span>
      </div>
    )
  else
    body = (
      <div className="cuadro-titular">
        <span className="muted">{v?.tipo ?? '?'}</span>
      </div>
    )
  return <div className="cuadro">{body}</div>
}

type Rect = [number, number, number, number]

/**
 * Una captura recortada a su `vista`, con sus marcas. La vista cabe en el 16:9 sin deformarse: lo que sobra queda en
 * negro, como en el video.
 */
function Recorte({ v, pub }: { v: Record<string, any>; pub: (ruta: string) => string }) {
  const W: number = v.w || 1920
  const H: number = v.h || 1080
  const [x, y, w, h]: Rect = v.vista ?? [0, 0, W, H]
  const ratio = w / h
  const box =
    ratio >= 16 / 9
      ? { width: '100%', height: `${(16 / 9 / ratio) * 100}%` }
      : { height: '100%', width: `${(ratio / (16 / 9)) * 100}%` }
  const at = (r: Rect) => ({
    left: `${(r[0] / W) * 100}%`,
    top: `${(r[1] / H) * 100}%`,
    width: `${(r[2] / W) * 100}%`,
    height: `${(r[3] / H) * 100}%`
  })
  return (
    <div className="recorte" style={box}>
      <div
        className="recorte-imagen"
        style={{
          left: `${(-x / w) * 100}%`,
          top: `${(-y / h) * 100}%`,
          width: `${(W / w) * 100}%`,
          height: `${(H / h) * 100}%`
        }}
      >
        <img src={pub(v.img)} alt="" loading="lazy" />
        {(v.marcas ?? []).map(
          (m: any, i: number) =>
            m.r && <span key={i} className={m.tipo === 'marcador' ? 'marca' : 'caja'} style={at(m.r)} />
        )}
      </div>
    </div>
  )
}

/** Las entradas de escena editables, con la clase de su vista previa (`.entrada-previa` en Editor.css). */
const ENTRADAS: (EntradaEdicion | '')[] = ['', 'desenfoque', 'destello', 'fundido']

/** El panel que no pudo leer la edición: sus controles enseñarían lo de omisión como si fuera lo guardado. */
const EdicionSinLeer = () => (
  <div className="rec-inspector-cuerpo">
    <span className="bad small">
      {SIN_LEER} {useTextos('editor').reabrir}
    </span>
  </div>
)

/** El panel de la pieza Subtitulos: tamaño, color, fuente y corrimiento. Cuando el estilo declara `colores` del
 *  karaoke (los tres estados palabra a palabra, como el stickman), se editan esos en vez del color y la caja. */
/** Un número con `d` decimales y la coma (o el punto) de cada idioma, para las etiquetas. */
const conComa = (n: number, d = 2) => n.toFixed(d).replace('.', textos('editor').decimal)

/**
 * Los controles de la animación de un texto o de los subtítulos (Spec 22.C2): cuál, cuánto dura su entrada (y su
 * salida), su curva y lo propio de cada una. Lo que no se cambió sale de `MEDIDAS_SUB.animaciones`; al elegir otra, solo
 * se guarda su duración (los demás parámetros vuelven a los suyos).
 */
function ControlesAnimacion({
  animacion,
  anim,
  poner
}: {
  animacion: IdAnimacion
  anim?: ParamsAnim
  poner: (animacion: IdAnimacion, anim: ParamsAnim | undefined) => void
}) {
  const tx = useTextos('editor')
  const def: Partial<Record<keyof ParamsAnim, unknown>> | undefined =
    animacion === 'ninguna' ? undefined : MEDIDAS_SUB.animaciones[animacion]
  const valor = (k: keyof ParamsAnim) => anim?.[k] ?? def?.[k]
  const num = (k: keyof ParamsAnim) => Number(valor(k))
  const cambiar = (patch: ParamsAnim) => poner(animacion, normalizarAnim({ dur: num('dur'), ...anim, ...patch }))
  const r = MEDIDAS_SUB.rangosAnim
  const deslizador = (k: keyof typeof r, etiqueta: string, paso: number) => (
    <label className="rec-campo">
      <span className="muted">{etiqueta}</span>
      <input
        type="range"
        min={r[k][0]}
        max={r[k][1]}
        step={paso}
        value={num(k)}
        onChange={(ev) => cambiar({ [k]: Number(ev.target.value) })}
      />
    </label>
  )
  const pills = <T extends string | boolean>(
    etiqueta: string,
    opciones: { id: T; nombre: string }[],
    actual: unknown,
    elegir: (id: T) => void
  ) => (
    <div className="rec-campo">
      <span className="muted">{etiqueta}</span>
      <div className="rec-pills">
        {opciones.map((o) => (
          <button
            key={String(o.id)}
            type="button"
            className={`rec-pill${actual === o.id ? ' activa' : ''}`}
            onClick={() => elegir(o.id)}
          >
            {o.nombre}
          </button>
        ))}
      </div>
    </div>
  )
  return (
    <>
      {pills(tx.animacion, ANIMACIONES_TEXTO, animacion, (id) =>
        poner(id, id === 'ninguna' ? undefined : { dur: MEDIDAS_SUB.animaciones[id].dur })
      )}
      {animacion !== 'ninguna' && (
        <>
          <div className="rec-grid-2">
            {deslizador('dur', tx.duracionPor(conComa(num('dur'))), 0.01)}
            {animacion === 'pop' && deslizador('rebote', tx.rebotePor(Math.round(num('rebote') * 100)), 0.01)}
            {animacion === 'zoom' && deslizador('escala', tx.escalaInicial(Math.round(num('escala') * 100)), 0.01)}
            {animacion === 'maquina' && deslizador('letras', tx.letrasPorSegundo(num('letras')), 1)}
            {(animacion === 'slide' || animacion === 'palabras') &&
              deslizador('recorrido', tx.recorrido(conComa(num('recorrido'))), 0.05)}
            {animacion === 'palabras' && deslizador('porPalabra', tx.entrePalabras(conComa(num('porPalabra'))), 0.01)}
          </div>
          {pills(tx.curva, CURVAS_ANIM, valor('curva'), (curva) => cambiar({ curva }))}
          {animacion === 'slide' &&
            pills(
              tx.direccion,
              [
                { id: 'arriba' as const, nombre: tx.haciaArriba },
                { id: 'abajo' as const, nombre: tx.haciaAbajo }
              ],
              valor('direccion'),
              (direccion) => cambiar({ direccion })
            )}
          {animacion === 'maquina' &&
            pills(
              tx.cursor,
              [
                { id: true, nombre: tx.conCursor },
                { id: false, nombre: tx.sinCursor }
              ],
              valor('cursor'),
              (cursor) => cambiar({ cursor })
            )}
        </>
      )}
    </>
  )
}

const PASO_ANIMACION = 0.05

/**
 * «Animación» en el Inspector de un clip (Spec 22.E2): las de `ANIMACIONES_CLIP`, que se ponen y se quitan con un clic, y
 * lo que dura cada una puesta, hasta el largo del bloque donde suena (`largoDe`). Si alguna choca con otra, lo dice.
 */
function AnimacionesDeClip({
  keyframes,
  largoDe,
  cambiar,
  alAgarrar,
  alSoltar
}: {
  keyframes?: KeyframeTransform[]
  largoDe: (id: GrupoAnimacion) => number
  cambiar: (id: GrupoAnimacion, cambio: CambioAnimacion, arrastrando?: boolean) => void
  alAgarrar: () => void
  alSoltar: () => void
}) {
  const { arrastrando, agarrar } = useAgarre(alAgarrar, alSoltar)
  const tx = useTextos('editor')
  const todas = ANIMACIONES_CLIP.map((a) => ({ ...a, puesta: duracionAnimacion(keyframes, a.id, largoDe(a.id)) }))
  const nombre = (id: GrupoAnimacion) => ANIMACIONES_CLIP.find((a) => a.id === id)?.nombre ?? id
  const choca = todas.filter((a) => a.puesta !== undefined && animacionesQueChocan(a.id).length)
  return (
    <div className="rec-seccion">
      <span className="muted">{tx.animacion}</span>
      {/* biome-ignore lint/a11y/useSemanticElements: la rejilla se ve como los demás campos del Inspector */}
      <div className="anim-opciones" role="group" aria-label={tx.animacionClip}>
        {todas.map(({ id, nombre: n, puesta }) => (
          <button
            key={id}
            type="button"
            aria-pressed={puesta !== undefined}
            className={`entrada-opcion ${puesta !== undefined ? 'activa' : ''}`}
            onClick={() => cambiar(id, { quitar: puesta !== undefined })}
          >
            <span className={`entrada-previa anim-previa previa-anim-${id}`} aria-hidden="true" />
            <span>{n}</span>
          </button>
        ))}
      </div>
      {choca.map(({ id, nombre: n }) => (
        <span key={id} className="muted small">
          {tx.noSeSuma(n, animacionesQueChocan(id).map(nombre))}
        </span>
      ))}
      {todas.map(({ id, nombre: n, puesta }) => {
        if (puesta === undefined) return null
        // El último paso pasa del largo del bloque y `conAnimacion` lo deja en él: así se llega justo al final.
        const pasos = Math.ceil((largoDe(id) - MIN_ANIMACION) / PASO_ANIMACION - 1e-6)
        return (
          <label key={id} className="rec-campo">
            <span className="rec-campo-fila">
              <span className="muted">{tx.duracionDe(n)}</span>
              <b>{conComa(puesta)} s</b>
            </span>
            <input
              type="range"
              min={MIN_ANIMACION}
              max={Number((MIN_ANIMACION + pasos * PASO_ANIMACION).toFixed(2))}
              step={PASO_ANIMACION}
              value={puesta}
              aria-label={tx.duracionDe(n)}
              aria-valuetext={`${conComa(puesta)} s`}
              onPointerDown={agarrar}
              onChange={(e) => cambiar(id, { dur: Number(e.target.value) }, arrastrando.current)}
            />
          </label>
        )
      })}
    </div>
  )
}

/**
 * Los controles de la transición de una unión (Spec 22.D3): lo que dura y solo los ajustes que su tipo lleva
 * (`PARAMS_TRANSICION`). Arrastrar un deslizador es un solo paso de deshacer; con el teclado, uno por tecla.
 */
function AjustesTransicion({
  tipo,
  dur,
  params,
  cambiar,
  alAgarrar,
  alSoltar
}: {
  tipo: string
  dur: number
  params?: ParamsTransicion
  cambiar: (cambio: CambioTransicion, arrastrando: boolean) => void
  alAgarrar: () => void
  alSoltar: () => void
}) {
  const { arrastrando, agarrar } = useAgarre(alAgarrar, alSoltar)
  const tx = useTextos('editor')
  const base = PARAMS_TRANSICION[tipo]
  const deslizador = (
    nombre: string,
    dice: string,
    valor: number,
    [min, max, step]: [number, number, number],
    cambio: (v: number) => CambioTransicion
  ) => (
    <label className="rec-campo">
      <span className="rec-campo-fila">
        <span className="muted">{nombre}</span>
        <b>{dice}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={valor}
        aria-label={nombre}
        aria-valuetext={dice}
        onPointerDown={agarrar}
        onChange={(e) => cambiar(cambio(Number(e.target.value)), arrastrando.current)}
      />
    </label>
  )
  const pastillas = <T extends string>(
    nombre: string,
    opciones: { id: T; nombre: string }[],
    actual: T,
    cambio: (id: T) => ParamsTransicion
  ) => (
    // biome-ignore lint/a11y/useSemanticElements: el grupo de pastillas se ve como los demás campos del Inspector
    <div className="rec-campo" role="group" aria-label={nombre}>
      <span className="muted">{nombre}</span>
      <div className="rec-pills">
        {opciones.map((o) => (
          <button
            key={o.id}
            type="button"
            className={`rec-pill${actual === o.id ? ' activa' : ''}`}
            aria-pressed={actual === o.id}
            onClick={() => cambiar({ params: cambio(o.id) }, false)}
          >
            {o.nombre}
          </button>
        ))}
      </div>
    </div>
  )
  /** Las direcciones con su nombre; en Giro son su sentido. */
  const nombreDir = (id: DirTransicion) =>
    tipo === 'giro' && id === 'derecha'
      ? tx.horario
      : tipo === 'giro' && id === 'izquierda'
        ? tx.antihorario
        : tx.direcciones[id]
  const fuerza = params?.fuerza ?? base?.fuerza
  return (
    <>
      {deslizador(tx.duracion, `${conComa(dur)} s`, dur, [0.15, 2, 0.05], (v) => ({ dur: v }))}
      {base?.dirs &&
        pastillas(
          tipo === 'giro' ? tx.sentido : tx.direccion,
          base.dirs.map((id) => ({ id, nombre: nombreDir(id) })),
          params?.dir ?? base.dirs[0],
          (dir) => ({ dir })
        )}
      {base && pastillas(tx.curva, CURVAS_ANIM, params?.curva ?? base.curva, (curva) => ({ curva }))}
      {fuerza !== undefined &&
        deslizador(tx.fuerza, tx.fuerzaDice(Math.round(fuerza * 100)), fuerza, [0, 1, 0.05], (v) => ({
          params: { fuerza: v }
        }))}
    </>
  )
}

function EdicionSubtitulos({ sessionId, estilo }: { sessionId: string; estilo?: EstiloSubtitulo }) {
  const tx = useTextos('editor')
  const { ed, error, cambiar } = useEdicion(sessionId)
  if (ed === null) return <EdicionSinLeer />
  if (!ed) return null
  const sub = ed.subtitulos ?? {}
  const tam = sub.tamano ?? estilo?.tamano ?? 74
  const karaoke = !!estilo?.colores
  const num = (v: number | undefined) => v ?? 0
  // El color por omisión es el del tema (el texto del video); el selector lo muestra para no confundir.
  const colorOmision = getComputedStyle(document.documentElement).getPropertyValue('--text').trim()
  const pon = (cambio: SubEdicion | ((s: SubEdicion) => SubEdicion)) =>
    cambiar((e) => {
      const subtitulos = { ...e.subtitulos, ...(typeof cambio === 'function' ? cambio(e.subtitulos ?? {}) : cambio) }
      for (const k of Object.keys(subtitulos) as (keyof SubEdicion)[])
        if (subtitulos[k] === undefined) delete subtitulos[k]
      return { ...e, subtitulos: Object.keys(subtitulos).length ? subtitulos : undefined }
    })
  // Los tres estados del karaoke: la palabra que suena, las del grupo ya dichas y las que faltan.
  const colorKaraoke = (k: 'activa' | 'resto' | 'inactiva', nombre: string) => {
    const valor = sub.colores?.[k] ?? estilo?.colores?.[k]
    return (
      <label className="rec-campo" key={k}>
        <span className="rec-campo-fila">
          <span className="muted">{nombre}</span>
        </span>
        <div className="rec-campo-fila">
          <input
            type="color"
            value={valor ?? colorOmision}
            onChange={(e) => {
              const color = e.target.value
              pon((s) => ({ colores: { ...s.colores, [k]: color } }))
            }}
          />
          {sub.colores?.[k] && (
            <button
              type="button"
              className="ghost small"
              onClick={() =>
                pon((s) => {
                  const colores = { ...s.colores }
                  delete colores[k]
                  return { colores: Object.keys(colores).length ? colores : undefined }
                })
              }
            >
              {tx.restablecer}
            </button>
          )}
        </div>
      </label>
    )
  }
  return (
    <div className="rec-inspector-cuerpo">
      <label className="rec-campo">
        <span className="rec-campo-fila">
          <span className="muted">{tx.tamano}</span>
          <b>{tam}</b>
        </span>
        <input
          type="range"
          min={40}
          max={120}
          step={2}
          value={tam}
          onChange={(e) => pon({ tamano: +e.target.value })}
        />
      </label>
      {karaoke ? (
        <>
          {colorKaraoke('activa', tx.palabraSuena)}
          {colorKaraoke('resto', tx.palabrasDichas)}
          {colorKaraoke('inactiva', tx.palabrasPorDecir)}
        </>
      ) : (
        <>
          <label className="rec-campo">
            <span className="rec-campo-fila">
              <span className="muted">{tx.color}</span>
            </span>
            <div className="rec-campo-fila">
              <input type="color" value={sub.color ?? colorOmision} onChange={(e) => pon({ color: e.target.value })} />
              {sub.color && (
                <button type="button" className="ghost small" onClick={() => pon({ color: undefined })}>
                  {tx.restablecer}
                </button>
              )}
            </div>
          </label>
          <label className="rec-campo">
            <span className="rec-campo-fila">
              <span className="muted">{tx.cajaPalabra}</span>
            </span>
            <div className="rec-campo-fila">
              <input
                type="color"
                value={sub.cajaColor ?? COLOR_CAJA_DEFECTO}
                onChange={(e) => pon({ cajaColor: e.target.value })}
              />
              {sub.cajaColor && (
                <button type="button" className="ghost small" onClick={() => pon({ cajaColor: undefined })}>
                  {tx.restablecer}
                </button>
              )}
            </div>
          </label>
        </>
      )}
      <div className="rec-campo">
        <span className="muted">{tx.fuente}</span>
        <Picker
          abajo
          nombre={tx.fuenteSubtitulos}
          titulo={tx.tipografiaSubtitulos}
          label={fuentePorId(sub.fuente)?.nombre ?? tx.delVideo}
          value={sub.fuente ?? ''}
          groups={[
            {
              label: tx.tipografia,
              options: [
                { value: '', label: tx.delVideo },
                ...FUENTES_GLOBAL.filter((f) => f.familia).map((f) => ({
                  value: f.id,
                  label: <span style={{ fontFamily: `'${f.familia}'` }}>{f.nombre}</span>
                }))
              ]
            }
          ]}
          onChange={(v) => pon({ fuente: v || undefined })}
        />
      </div>
      <label className="rec-campo">
        <span className="rec-campo-fila">
          <span className="muted">{tx.posicionX}</span>
          <b>{num(sub.desplazaX)}</b>
        </span>
        <input
          type="range"
          min={-300}
          max={300}
          step={10}
          value={num(sub.desplazaX)}
          onChange={(e) => pon({ desplazaX: +e.target.value || undefined })}
        />
      </label>
      <label className="rec-campo">
        <span className="rec-campo-fila">
          <span className="muted">{tx.posicionY}</span>
          <b>{num(sub.desplazaY)}</b>
        </span>
        <input
          type="range"
          min={-300}
          max={300}
          step={10}
          value={num(sub.desplazaY)}
          onChange={(e) => pon({ desplazaY: +e.target.value || undefined })}
        />
      </label>
      {error && <span className="bad small">{error}</span>}
    </div>
  )
}

/**
 * El contenido de los subtítulos de un estilo con karaoke propio (los que la plantilla dibuja dentro del video,
 * como el explicativo): mismas líneas, palabras y tiempos que el editor genérico, pero se guarda en
 * `public/edicion.json` (`subtitulos.frases`) —el canal V8 que el render lee en vivo— en vez de `recortes.json`.
 * Las `items` son las líneas efectivas que devuelve el servidor (la declaración o el override ya guardado).
 */
function SubtitulosPropiosEditor({
  sessionId,
  donde,
  items,
  selId,
  palabraIdx,
  setPalabraIdx,
  seleccionar,
  irA,
  ahora
}: {
  sessionId: string
  donde: Donde
  items: SubtituloItem[]
  selId: string | undefined
  palabraIdx: number
  setPalabraIdx: (n: number) => void
  seleccionar: (s: { tipo: 'sub'; id: string } | null) => void
  irA: (s: number, o: { recorriendo: boolean; fin?: boolean }) => void
  ahora: () => number
}) {
  const tx = useTextos('editor')
  const { ed, error, cambiar } = useEdicion(sessionId)
  const [errorSubs, setErrorSubs] = useState('')
  const [generandoSubs, setGenerandoSubs] = useState(false)

  // Las frases que se editan: las guardadas en `edicion.json`; si aún no se tocaron, las de la declaración
  // (`items`, una por frase, con sus palabras y tiempos medidos por la voz).
  const derivar = (): FraseEdicion[] =>
    items.map((it) => ({
      palabras: (it.palabras ?? repartirPalabras(it.texto, it.inicio, it.fin)).map((w) => ({
        t: w.t,
        s: w.s,
        e: w.e,
        ...(w.clave ? { clave: true } : {}),
        ...(w.caja ? { caja: true } : {}),
        ...(w.icono != null ? { icono: w.icono } : {})
      }))
    }))
  const frasesDe = (e: Edicion): FraseEdicion[] => (e.subtitulos?.frases?.length ? e.subtitulos.frases : derivar())
  const frases = frasesDe(ed ?? {})
  // Las líneas se identifican por su lugar (`sub-N`, 1-based, igual en la declaración y en las frases del servidor):
  // el índice sale del id, así sigue siendo el correcto aunque la lista aún no se haya refrescado tras guardar.
  const idxDe = (id: string | undefined) => {
    if (!id) return -1
    const m = /^sub-(\d+)$/.exec(id)
    if (m) return Math.min(Number(m[1]) - 1, frases.length - 1)
    return items.findIndex((s) => s.id === id)
  }
  const idx = idxDe(selId)
  const frase = idx >= 0 ? frases[idx] : undefined
  const palabras = frase?.palabras ?? []
  const pAct = palabras[Math.min(palabraIdx, Math.max(0, palabras.length - 1))]
  const ini = palabras.length ? palabras[0].s : 0
  const fin = palabras.length ? palabras[palabras.length - 1].e : 0

  const cambiarFrases = (fn: (frases: FraseEdicion[]) => FraseEdicion[]) =>
    cambiar((e) => {
      const next = fn(frasesDe(e))
      const subtitulos = { ...e.subtitulos, frases: next.length ? next : undefined }
      if (subtitulos.frases === undefined) delete subtitulos.frases
      return { ...e, subtitulos: Object.keys(subtitulos).length ? subtitulos : undefined }
    })
  const ponerFrases = (next: FraseEdicion[]) => cambiarFrases(() => next)
  /**
   * Cambia una sola línea por otras (`con`), también si las demás cambiaron desde que se vio: se busca por lo que decía,
   * y si no, por su lugar mientras haya las mismas líneas. Si ya no está, `con` recibe `undefined` y nada se pisa.
   */
  const cambiarLinea = (i: number, con: (actual?: FraseEdicion) => FraseEdicion[]) => {
    const vista = JSON.stringify(frases[i])
    cambiarFrases((lista) => {
      let j = JSON.stringify(lista[i]) === vista ? i : lista.findIndex((x) => JSON.stringify(x) === vista)
      if (j < 0 && lista.length === frases.length) j = i
      return j < 0 ? lista.toSpliced(i, 0, ...con()) : lista.toSpliced(j, 1, ...con(lista[j]))
    })
  }
  const parchear = (i: number, fr: FraseEdicion) => cambiarLinea(i, () => [fr])
  const textoDe = (fr: FraseEdicion) => fr.palabras.map((p) => p.t).join(' ')

  // Borrar y duplicar desde el teclado (Supr / Ctrl+D) llegan por evento: el padre no conoce `edicion.json`.
  useEffect(() => {
    const eliminar = (id: string) => {
      const i = idxDe(id)
      if (i < 0) return
      cambiarLinea(i, () => [])
      seleccionar(null)
    }
    const duplicar = (id: string) => {
      const i = idxDe(id)
      const fr = i >= 0 ? frases[i] : undefined
      if (!fr) return
      const dur = Math.max(0.2, fin - ini || 0.2)
      const copia: FraseEdicion = {
        palabras: fr.palabras.map((p) => ({
          ...p,
          s: Math.round((p.s + dur) * 100) / 100,
          e: Math.round((p.e + dur) * 100) / 100
        }))
      }
      cambiarLinea(i, (actual) => (actual ? [actual, copia] : [copia]))
      // La copia se selecciona por su lugar: las líneas del servidor se numeran por orden (`sub-N`, 1-based).
      seleccionar({ tipo: 'sub', id: `sub-${i + 2}` })
    }
    const dejarEliminar = escuchar('sub-eliminar', eliminar)
    const dejarDuplicar = escuchar('sub-duplicar', duplicar)
    return () => {
      dejarEliminar()
      dejarDuplicar()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ed, items, sessionId])

  const descargarSrt = () => {
    const srt = exportSrt(items)
    const url = URL.createObjectURL(new Blob([srt], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'subtitulos.srt'
    a.click()
    URL.revokeObjectURL(url)
  }
  const importarSrt = async (file: File | undefined) => {
    if (!file) return
    const parsed = parseSrt(await file.text())
    if (!parsed.length) return
    ponerFrases(
      parsed.map((it) => ({
        palabras: (it.palabras ?? repartirPalabras(it.texto, it.inicio, it.fin)).map((w) => ({
          t: w.t,
          s: w.s,
          e: w.e,
          ...(w.clave ? { clave: true } : {}),
          ...(w.caja ? { caja: true } : {}),
          ...(w.icono != null ? { icono: w.icono } : {})
        }))
      }))
    )
    // Las líneas que vuelven del servidor se numeran `sub-N`: la primera queda seleccionada al refrescar.
    seleccionar({ tipo: 'sub', id: 'sub-1' })
  }
  const autoSubs = async () => {
    setGenerandoSubs(true)
    setErrorSubs('')
    try {
      const r = await api<{ ok: boolean; subtitulos: SubtituloItem[] }>('/api/recortes/subtitulos', {
        ...donde
      })
      if (r.subtitulos?.length) {
        ponerFrases(
          r.subtitulos.map((it) => ({
            palabras: (it.palabras ?? repartirPalabras(it.texto, it.inicio, it.fin)).map((w) => ({
              t: w.t,
              s: w.s,
              e: w.e
            }))
          }))
        )
        seleccionar({ tipo: 'sub', id: 'sub-1' })
      }
    } catch (e) {
      setErrorSubs(mensaje(e))
    } finally {
      setGenerandoSubs(false)
    }
  }

  return (
    <div className="rec-inspector-cuerpo">
      <div className="rec-pills">
        <button type="button" className="rec-pill activa" disabled={generandoSubs} onClick={() => void autoSubs()}>
          {generandoSubs ? (
            <>
              <span className="btn-spinner" /> {tx.transcribiendo}
            </>
          ) : (
            tx.autoSubtitulos
          )}
        </button>
        <button
          type="button"
          className="rec-pill"
          onClick={() => {
            const ini = Math.round(ahora() * 100) / 100
            const fin2 = Math.round((ini + 1.8) * 100) / 100
            const nueva: FraseEdicion = {
              palabras: repartirPalabras(tx.nuevoSubtitulo, ini, fin2).map((w) => ({ t: w.t, s: w.s, e: w.e }))
            }
            cambiarFrases((lista) => [...lista, nueva])
          }}
        >
          {tx.anadirLinea}
        </button>
        {items.length > 0 && (
          <button
            type="button"
            className="rec-pill"
            onClick={() => {
              const next = trocearSubtitulos(items, 3)
              if (!next.length) return
              ponerFrases(
                next.map((it) => ({
                  palabras: (it.palabras ?? repartirPalabras(it.texto, it.inicio, it.fin)).map((w) => ({
                    t: w.t,
                    s: w.s,
                    e: w.e,
                    ...(w.clave ? { clave: true } : {}),
                    ...(w.caja ? { caja: true } : {}),
                    ...(w.icono != null ? { icono: w.icono } : {})
                  }))
                }))
              )
            }}
          >
            {tx.agrupar}
          </button>
        )}
        <label className="rec-pill" style={{ cursor: 'pointer' }}>
          <input
            type="file"
            accept=".srt,text/plain"
            hidden
            onChange={(e) => {
              void importarSrt(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          {tx.importarSrt}
        </label>
        {items.length > 0 && (
          <button type="button" className="rec-pill" onClick={descargarSrt}>
            {tx.exportarSrt}
          </button>
        )}
      </div>
      {(errorSubs || error) && <span className="bad small">{errorSubs || error}</span>}

      {frase ? (
        // Una por línea, como los textos: el deshacer del navegador no pasa de una a otra.
        <div className="rec-seccion" key={idx}>
          <label className="rec-campo">
            <span className="muted">{tx.textoLinea}</span>
            <textarea
              className="rec-input-txt"
              rows={2}
              value={textoDe(frase)}
              onChange={(e) => {
                const ws = repartirPalabras(e.target.value, ini, fin).map((w) => ({ t: w.t, s: w.s, e: w.e }))
                parchear(idx, { palabras: ws })
              }}
            />
          </label>
          <div className="rec-grid-2">
            <label className="rec-campo">
              <span className="muted">{tx.inicioS}</span>
              <input
                type="number"
                min={0}
                step={0.05}
                value={Math.round(ini * 100) / 100}
                onChange={(e) => {
                  const nIni = Math.max(0, Number(e.target.value) || 0)
                  const d = nIni - ini
                  parchear(idx, {
                    palabras: frase.palabras.map((p) => ({
                      ...p,
                      s: Math.round((p.s + d) * 100) / 100,
                      e: Math.round((p.e + d) * 100) / 100
                    }))
                  })
                }}
              />
            </label>
            <label className="rec-campo">
              <span className="muted">{tx.finS}</span>
              <input
                type="number"
                min={ini + 0.1}
                step={0.05}
                value={Math.round(fin * 100) / 100}
                onChange={(e) => {
                  const nFin = Math.max(ini + 0.1, Number(e.target.value) || 0)
                  const ult = frase.palabras.length - 1
                  const ws = frase.palabras.map((p, i) => (i === ult ? { ...p, e: Math.max(p.s + 0.05, nFin) } : p))
                  parchear(idx, { palabras: ws })
                }}
              />
            </label>
          </div>
          <div className="rec-campo">
            <span className="rec-campo-fila">
              <span className="muted">{tx.palabraPorPalabra}</span>
              <button
                type="button"
                className="ghost small"
                onClick={() =>
                  parchear(idx, {
                    palabras: repartirPalabras(textoDe(frase), ini, fin).map((w) => ({ t: w.t, s: w.s, e: w.e }))
                  })
                }
              >
                {tx.autoRepartir}
              </button>
            </span>
            <div className="rec-sub-palabras">
              {palabras.map((w, i) => (
                <button
                  key={`${w.t}-${i}`}
                  type="button"
                  className={`rec-palabra-chip${i === Math.min(palabraIdx, palabras.length - 1) ? ' activa' : ''}`}
                  onClick={() => {
                    setPalabraIdx(i)
                    irA(w.s, { recorriendo: false })
                  }}
                >
                  {w.t}
                </button>
              ))}
            </div>
          </div>
          {pAct && (
            <div className="rec-grid-2">
              <label className="rec-campo">
                <span className="muted">{tx.palabra}</span>
                <input
                  type="text"
                  className="rec-input-txt"
                  value={pAct.t}
                  onChange={(e) => {
                    const i = Math.min(palabraIdx, palabras.length - 1)
                    parchear(idx, {
                      palabras: palabras.map((w, k) => (k === i ? { ...w, t: e.target.value } : w))
                    })
                  }}
                />
              </label>
              <label className="rec-campo">
                <span className="muted">{tx.tiempo(pAct.s.toFixed(2), pAct.e.toFixed(2))}</span>
                <div className="rec-grid-2">
                  <input
                    type="number"
                    step={0.05}
                    value={pAct.s}
                    onChange={(e) => {
                      const i = Math.min(palabraIdx, palabras.length - 1)
                      const s = Math.max(0, Number(e.target.value) || 0)
                      parchear(idx, {
                        palabras: palabras.map((w, k) => (k === i ? { ...w, s, e: Math.max(s + 0.05, w.e) } : w))
                      })
                    }}
                  />
                  <input
                    type="number"
                    step={0.05}
                    value={pAct.e}
                    onChange={(e) => {
                      const i = Math.min(palabraIdx, palabras.length - 1)
                      const ev = Math.max(pAct.s + 0.05, Number(e.target.value) || 0)
                      parchear(idx, { palabras: palabras.map((w, k) => (k === i ? { ...w, e: ev } : w)) })
                    }}
                  />
                </div>
              </label>
            </div>
          )}
          <button
            type="button"
            className="ghost small"
            onClick={() => {
              cambiarLinea(idx, () => [])
              seleccionar(null)
            }}
          >
            {tx.eliminarLinea}
          </button>
        </div>
      ) : (
        <div className="rec-sub-lista">
          {items.map((s) => (
            <button
              key={s.id}
              type="button"
              className="rec-sub-item"
              onClick={() => {
                seleccionar({ tipo: 'sub', id: s.id })
                irA(s.inicio, { recorriendo: false })
              }}
            >
              <span className="mono muted">
                {mmss(s.inicio, true)} – {mmss(s.fin, true)}
              </span>
              <span>{s.texto}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** El panel de una escena del motor: cómo se entra a ella (corte, desenfoque, destello o fundido). */
function EdicionEscena({ sessionId, escena }: { sessionId: string; escena: string }) {
  const tx = useTextos('editor')
  const { ed, error, cambiar } = useEdicion(sessionId)
  if (ed === null) return <EdicionSinLeer />
  if (!ed) return null
  const entrada = ed.escenas?.[escena]?.entrada ?? ''
  const elegir = (v: EntradaEdicion | '') =>
    cambiar((x) => {
      const escenas = { ...x.escenas }
      if (v) escenas[escena] = { entrada: v }
      else delete escenas[escena]
      return { ...x, escenas: Object.keys(escenas).length ? escenas : undefined }
    })
  return (
    <div className="rec-inspector-cuerpo">
      <span className="muted small">{tx.entradaEscena}</span>
      <div className="rec-inspector-trans" role="radiogroup" aria-label={tx.comoSeEntra(escena)}>
        {ENTRADAS.map((v) => (
          <button
            key={v || 'corte'}
            type="button"
            role="radio"
            aria-checked={entrada === v}
            className={`entrada-opcion ${entrada === v ? 'activa' : ''}`}
            onClick={() => elegir(v)}
          >
            <span className={`entrada-previa previa-${v || 'corte'}`} aria-hidden="true" />
            <span>{tx.entradas[v || 'corte']}</span>
          </button>
        ))}
      </div>
      {error && <span className="bad small">{error}</span>}
    </div>
  )
}

/** Las escenas del guion con sus tiempos. Si a alguna le falta su tiempo (aún no hay línea, o es de un guion anterior), se estiman todas. */
function ponerEnLinea(guion?: Guion, linea?: Linea): Toma[] {
  const beats = (guion?.parrafos ?? []).flatMap((p) => (p.beats ?? []).map((b) => ({ ...b, parrafo: p.id })))
  const tiempos = new Map((linea?.beats ?? []).map((b) => [b.id, b]))
  const reales = beats.length > 0 && beats.every((b) => tiempos.has(b.id))
  let t = 0
  return beats.map((b) => {
    const real = reales ? tiempos.get(b.id)! : undefined
    const inicio = real?.inicio ?? t
    const fin = real?.fin ?? inicio + Math.max(1.5, String(b.say ?? '').split(/\s+/).length / PALABRAS_POR_SEGUNDO)
    t = fin
    return { ...b, inicio, fin }
  })
}

/** Un JSON de la carpeta de la sesión. La URL lleva la hora del archivo: si cambia, se vuelve a leer, y mientras llega se queda el anterior. */
function useJson<T>(url?: string): T | undefined {
  const [data, setData] = useState<T>()
  useEffect(() => {
    if (!url) return setData(undefined)
    let alive = true
    bajarArchivo<T>(url, 'json')
      .then((d) => alive && setData(d))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [url])
  return data
}

/**
 * «Keyframes» en el Inspector de un clip o de una imagen encima: uno nuevo en el cabezal (`ahora`, desde que empieza la
 * pieza), los que hay y los valores del elegido. `color`: los ajustes de color del elegido, que solo lleva un clip.
 */
function ControlesKeyframes({
  keyframes: kfs,
  ahora,
  nuevo,
  poner,
  onIr,
  color
}: {
  /** Los sueltos, en orden. */
  keyframes: KeyframeTransform[]
  ahora: number
  /** El que se añade en `ahora`, con `elegido` a la vista. */
  nuevo: (elegido?: KeyframeTransform) => KeyframeTransform
  poner: (kfs: KeyframeTransform[]) => void
  onIr: (t: number) => void
  color?: (elegido: KeyframeTransform, cambiar: (cambio: Partial<KeyframeTransform>) => void) => ReactNode
}) {
  const tx = useTextos('editor')
  const [tElegido, setTElegido] = useState<number | null>(null)
  const es = (k: KeyframeTransform, t: number) => Math.abs(k.t - t) < 0.02
  const kfAct = tElegido === null ? kfs[0] : kfs.find((k) => es(k, tElegido))
  const upKf = (cambio: Partial<KeyframeTransform>) =>
    kfAct && poner(kfs.map((k) => (es(k, kfAct.t) ? { ...k, ...cambio } : k)))
  return (
    <div className="rec-seccion">
      <div className="rec-campo-fila">
        <span className="muted">{tx.keyframes}</span>
        <button
          type="button"
          className="ghost small"
          onClick={() => {
            const existe = kfs.find((k) => Math.abs(k.t - ahora) < 0.05)
            if (!existe) poner([...kfs, nuevo(kfAct)])
            setTElegido(existe?.t ?? ahora)
          }}
        >
          {tx.masEn(ahora.toFixed(1))}
        </button>
      </div>
      {kfs.length > 0 && (
        <div className="rec-kf-lista">
          {kfs.map((k) => (
            <button
              key={k.t}
              type="button"
              className={`rec-kf-chip${kfAct && es(k, kfAct.t) ? ' activa' : ''}`}
              onClick={() => {
                setTElegido(k.t)
                onIr(k.t)
              }}
            >
              ◆ {k.t.toFixed(1)}s
            </button>
          ))}
        </div>
      )}
      {kfAct && (
        <>
          <label className="rec-campo">
            <span className="rec-campo-fila">
              <span className="muted">{tx.escala}</span>
              <b>{Math.round((kfAct.escala ?? 1) * 100)}%</b>
            </span>
            <input
              type="range"
              min={20}
              max={250}
              step={5}
              value={Math.round((kfAct.escala ?? 1) * 100)}
              onChange={(e) => upKf({ escala: Number(e.target.value) / 100 })}
            />
          </label>
          <div className="rec-grid-2">
            <label className="rec-campo">
              <span className="muted">{tx.xPor(Math.round((kfAct.x ?? 0) * 100))}</span>
              <input
                type="range"
                min={-50}
                max={50}
                step={2}
                value={Math.round((kfAct.x ?? 0) * 100)}
                onChange={(e) => upKf({ x: Number(e.target.value) / 100 })}
              />
            </label>
            <label className="rec-campo">
              <span className="muted">{tx.yPor(Math.round((kfAct.y ?? 0) * 100))}</span>
              <input
                type="range"
                min={-50}
                max={50}
                step={2}
                value={Math.round((kfAct.y ?? 0) * 100)}
                onChange={(e) => upKf({ y: Number(e.target.value) / 100 })}
              />
            </label>
          </div>
          <div className="rec-grid-2">
            <label className="rec-campo">
              <span className="muted">{tx.rot(Math.round(kfAct.rotacion ?? 0))}</span>
              <input
                type="range"
                min={-45}
                max={45}
                step={1}
                value={Math.round(kfAct.rotacion ?? 0)}
                onChange={(e) => upKf({ rotacion: Number(e.target.value) })}
              />
            </label>
            <label className="rec-campo">
              <span className="muted">{tx.opacPor(Math.round((kfAct.opacidad ?? 1) * 100))}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round((kfAct.opacidad ?? 1) * 100)}
                onChange={(e) => upKf({ opacidad: Number(e.target.value) / 100 })}
              />
            </label>
          </div>
          {color?.(kfAct, upKf)}
          <button
            type="button"
            className="ghost small"
            onClick={() => {
              poner(kfs.filter((k) => !es(k, kfAct.t)))
              setTElegido(null)
            }}
          >
            {tx.quitarKeyframe}
          </button>
        </>
      )}
    </div>
  )
}

/** El Inspector de una imagen encima del video (Spec 15.J2). `marco`: el cuadro del video; `t`: el segundo del cabezal. */
function InspectorImagen({
  imagen: im,
  archivo,
  marco,
  t,
  cambiar,
  alAgarrar,
  alSoltar,
  onIr,
  importando,
  onOtroArchivo,
  onEliminar
}: {
  imagen: ImagenEncima
  archivo?: ArchivoEncima
  marco: Medida
  t: number
  cambiar(cambio: Partial<ImagenEncima>, arrastrando?: boolean): void
  alAgarrar(): void
  alSoltar(): void
  onIr(t: number): void
  importando: boolean
  onOtroArchivo(): void
  onEliminar(): void
}) {
  const { arrastrando, agarrar } = useAgarre(alAgarrar, alSoltar)
  const tx = useTextos('editor')
  const falta = archivo === 'falta'
  // Sin alto propio, el del archivo con ese ancho.
  const alto =
    im.alto ?? (archivo && !falta ? (im.ancho * marco.ancho * archivo.alto) / archivo.ancho / marco.alto : undefined)
  const largo = im.hasta - im.desde
  const ahora = Math.round(clamp(t - im.desde, 0, largo) * 100) / 100
  const porciento = (k: 'x' | 'y' | 'ancho' | 'alto', nombre: string, valor: number) => (
    <CampoNumero
      nombre={nombre}
      valor={valor * 100}
      rango={[RANGOS_IMAGEN[k][0] * 100, RANGOS_IMAGEN[k][1] * 100]}
      paso={1}
      onCambio={(n) => cambiar({ [k]: n / 100 })}
    />
  )
  const opacidad = Math.round((im.opacidad ?? 1) * 100)
  return (
    <>
      <div className="rec-inspector-head">
        <span className="rec-inspector-tipo">{tx.imagen}</span>
        <span className="rec-inspector-nombre" title={nombreDeImagen(im)}>
          {nombreDeImagen(im)}
        </span>
      </div>
      <div className="rec-inspector-cuerpo">
        {falta && (
          <div className="rec-imagen-falta" role="alert">
            <Icono de="alerta" />
            <span>{tx.faltaArchivo(im.src.slice(im.src.lastIndexOf('/') + 1))}</span>
          </div>
        )}
        <div className="rec-grid-2">
          {porciento('x', tx.imagenX, im.x)}
          {porciento('y', tx.imagenY, im.y)}
        </div>
        <div className="rec-grid-2">
          {porciento('ancho', tx.imagenAncho, im.ancho)}
          {alto !== undefined && porciento('alto', tx.imagenAlto, alto)}
        </div>
        {im.alto !== undefined && (
          <button type="button" className="ghost small" onClick={() => cambiar({ alto: undefined })}>
            {tx.proporcionOriginal}
          </button>
        )}
        <CampoNumero
          nombre={tx.rotacion}
          valor={im.rotacion ?? 0}
          rango={RANGOS_IMAGEN.rotacion}
          paso={1}
          onCambio={(rotacion) => cambiar({ rotacion })}
        />
        <label className="rec-campo">
          <span className="rec-campo-fila">
            <span className="muted">{tx.opacidad}</span>
            <b>{opacidad}%</b>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={opacidad}
            onPointerDown={agarrar}
            onChange={(e) => cambiar({ opacidad: Number(e.target.value) / 100 }, arrastrando.current)}
          />
        </label>
        <div className="rec-grid-2">
          <CampoNumero
            nombre={tx.inicioS}
            valor={im.desde}
            rango={[0, Number.POSITIVE_INFINITY]}
            paso={0.1}
            onCambio={(desde) => cambiar({ desde, hasta: desde + largo })}
          />
          <CampoNumero
            nombre={tx.duracionS}
            valor={largo}
            rango={[MIN_IMAGEN, Number.POSITIVE_INFINITY]}
            paso={0.1}
            onCambio={(d) => cambiar({ hasta: im.desde + d })}
          />
        </div>
        <div className="rec-grid-2">
          <CampoNumero
            nombre={tx.entradaGradual}
            valor={im.fadeIn ?? 0}
            rango={RANGOS_IMAGEN.fadeIn}
            paso={0.1}
            onCambio={(fadeIn) => cambiar({ fadeIn })}
          />
          <CampoNumero
            nombre={tx.salidaGradual}
            valor={im.fadeOut ?? 0}
            rango={RANGOS_IMAGEN.fadeOut}
            paso={0.1}
            onCambio={(fadeOut) => cambiar({ fadeOut })}
          />
        </div>
        <ControlesKeyframes
          keyframes={im.keyframes ?? []}
          ahora={ahora}
          nuevo={() => {
            const { x, y, escala, rotacion, opacidad } = interpolarTransform(im.keyframes, ahora)
            return { t: ahora, x, y, escala, rotacion, opacidad }
          }}
          poner={(keyframes) => cambiar({ keyframes })}
          onIr={(s) => onIr(im.desde + s)}
        />
        <div className="rec-acciones-col">
          <button type="button" className="ghost small" disabled={importando} onClick={onOtroArchivo}>
            {importando ? tx.importando : tx.otraImagen}
          </button>
          <button type="button" className="ghost small" onClick={onEliminar}>
            {tx.eliminarImagen}
          </button>
        </div>
      </div>
    </>
  )
}

/** «1:05», «1:05.5», «65» o «65,5» → segundos; `undefined` si no se entiende. */
function leerDuracion(texto: string): number | undefined {
  const t = texto.trim().replace(',', '.')
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(t)
  if (!m) return undefined
  const s = (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2])
  return Number.isFinite(s) ? s : undefined
}

/**
 * «Duración» de un audio: se escribe (1:00, 45, 12.5) y se aplica con Enter o al salir; Escape lo deja como estaba. No
 * pasa del final del archivo (`max`) ni baja de 0,2 s, el mínimo de la línea.
 */
function CampoDuracion(props: { segundos: number; max?: number; onCambio(s: number): void }) {
  const [texto, setTexto] = useState<string | null>(null)
  const tx = useTextos('editor')
  const actual = mmss(props.segundos, true)
  const aplicar = () => {
    const s = texto === null ? undefined : leerDuracion(texto)
    setTexto(null)
    if (s === undefined) return
    const d = Math.round(clamp(s, 0.2, props.max ?? Number.POSITIVE_INFINITY) * 100) / 100
    if (Math.abs(d - props.segundos) > 0.005) props.onCambio(d)
  }
  return (
    <label className="rec-campo">
      <span className="rec-campo-fila">
        <span className="muted">{tx.duracion}</span>
        {props.max !== undefined && <span className="muted small">{tx.maximo(mmss(props.max, true))}</span>}
      </span>
      <input
        type="text"
        inputMode="decimal"
        className="rec-input-txt mono"
        aria-label={tx.duracionAudio}
        title={tx.duracionAyuda}
        value={texto ?? actual}
        onChange={(e) => setTexto(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={aplicar}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setTexto(null)
            requestAnimationFrame(() => (e.target as HTMLInputElement).blur())
          }
        }}
      />
    </label>
  )
}
