import {
  Fragment,
  memo,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
  useEffect,
  useCallback,
  useMemo,
  type RefObject
} from 'react'
import { flushSync } from 'react-dom'
import { esDeEstudio } from '../../shared/etapas'
import {
  esDeVideo,
  FASES,
  type AgentEvent,
  type Avance,
  type Card,
  type Fase,
  type SessionMeta
} from '../../shared/types'
import { chatSinVer, vistoAlAbrir } from './chat-sin-ver'
import { abrirEnEditor, useParteDelEstudio } from './contexto-estudio'
import { Editor } from './Editor'
import { useEventos } from './eventos'
import { CarpetaDelHilo, EtapaCuerpo, useAvance, useEscribiendo, usePasos, type Pasos } from './Etapas'
import type { Lugar } from './fin-de-turno'
import { Final } from './Final'
import type { IrAlEstudio } from './FinDeTurno'
import { EntregaPieza } from './EntregaPieza'
import { anchoRecordado, CENTRO_MIN, CHAT_DEFECTO, CHAT_MAX, repartirEstudio } from './estudio-reparto'
import { Icono } from './Iconos'
import type { PropsDeVideo } from './Monitor'
import { abrirNavegador, PanelNavegador, useNavegadorAbierto } from './Navegador' // navegador de cada hilo
import { recordar } from './recordado'
import './Estudio.css'

/**
 * El estudio de video: el mismo marco para todo hilo de un estilo de video, sea cual sea su skill. Arriba las cinco
 * fases (`FASES`), siempre las mismas y en su orden; al centro la elegida, que por defecto es la del agente y va
 * cambiando con él; abajo, en todas las fases, la línea de tiempo; a la derecha, siempre, el chat.
 * Un estilo nuevo no toca nada de aquí: su card dice en qué fase va cada etapa, y el resto sale de sus archivos. La fase
 * Video es la misma para todos (`Editor.tsx`): el video en vivo, sin renderizar, que arma el motor de Hermit, y la línea de
 * tiempo debajo, con sus escenas. El navegador del hilo, si lo abres, va en el centro.
 * El centro y el chat se reparten el ancho en `estudio-reparto.ts`. Cuando no caben los dos, el chat se abre encima del
 * centro con el botón de la cabecera, y Escape lo cierra.
 */

// Vive en shared/etapas.ts, que también lo usa el servidor.
export { esDeEstudio }

/**
 * Una fase como se ve en la barra: sus etapas (por su índice) y cómo va el conjunto. `falta`: la primera sin hacer.
 * `abierta`: se puede ver. Una sin etapas está apagada, salvo la Entrega de un video terminado, que es donde se baja.
 */
type FaseVista = { id: Fase; nombre: string; etapas: number[]; estado: string; falta?: number; abierta: boolean }

function resumir(p: Pasos, deFase: Fase[], terminado: boolean): FaseVista[] {
  return FASES.map((f) => {
    const etapas = p.etapas.flatMap((_, i) => (deFase[i] === f.id ? [i] : []))
    const abierta = etapas.length > 0 || (f.id === 'entrega' && terminado)
    // Hecha si lo están todas (o se saltaron); si no, como va la primera que falta.
    const falta = etapas.find((i) => p.state(i) !== 'hecha' && p.state(i) !== 'saltada')
    return {
      id: f.id,
      nombre: f.nombre,
      etapas,
      estado: !abierta ? 'vacia' : falta === undefined ? 'hecha' : p.state(falta),
      falta,
      abierta
    }
  })
}

const SIN_EVENTOS: AgentEvent[] = []
/** Dibujarlo cuesta lo que toda su línea de tiempo, y el estudio cambia por cosas que no son suyas (medir el contexto). */
const EditorDelVideo = memo(Editor)

export function Estudio({
  session,
  card,
  head,
  chat
}: {
  session: SessionMeta
  card: Card
  head(extra?: ReactNode): ReactNode
  chat(bloqueo?: string, etapa?: string, estudio?: IrAlEstudio): ReactNode
}) {
  // Aquí no se leen los eventos (`useEventos`, `useEscritos`): cambian con cada trozo que escribe el agente, y dibujarían
  // también el Editor entero. Los lee quien los pinta: el botón del chat y la fase con lo que se escribe.
  const { avance, error } = useAvance(session.id)
  const trabaja = session.running || !!session.background?.length
  const p = usePasos(session.id, avance, trabaja)
  // Mientras la etapa actual espera tu voz o tu grabación y el hilo está quieto, el compositor no deja abrir un turno:
  // la etapa es la salida. Con el agente trabajando sí se puede escribir (le llega en mitad del turno, como en el servidor).
  const enEspera = !trabaja && p.current >= 0 && p.espera(p.current) ? p.etapas[p.current] : undefined
  const bloqueo = enEspera
    ? `Falta «${enEspera.nombre}» (${enEspera.listo}): entrégalo en su etapa${/\.wav$/i.test(enEspera.listo) ? ' o pide que lo genere' : ''}; el agente no sigue sin eso.`
    : undefined
  // Todas las etapas de un estilo de video dicen su fase.
  const deFase = p.etapas.map((e) => e.fase ?? 'idea')
  // Los videos terminados: con ellos, la fase Entrega deja bajarlos, guardarlos en otra carpeta y pedir un cambio.
  const finales = avance?.finales ?? []
  // Los archivos de la entrega de una pieza que no es video (una presentación, una imagen): lo que se puede bajar.
  const entrega =
    card.produce === 'presentacion' ||
    card.produce === 'imagen' ||
    card.produce === 'articulo' ||
    card.produce === 'publicacion'
      ? p.etapas.filter((e) => e.fase === 'entrega').flatMap((e) => e.archivos)
      : []
  const fases = resumir(p, deFase, finales.length > 0)
  const deVideo = useMemo(() => p.etapas.flatMap((e, i) => (e.fase === 'video' ? [i] : [])), [p])

  // La fase que se ve: la del agente, y cambia con él. Si eliges otra, se queda en esa hasta que vuelves a la suya (o
  // él llega a la que elegiste). Terminado, el video; un hilo sin video, su última fase.
  const delAgente = p.current >= 0 ? deFase[p.current] : undefined
  const porDefecto = delAgente ?? (deVideo.length ? 'video' : (fases.findLast((f) => f.etapas.length)?.id ?? 'idea'))
  const [elegida, setElegida] = useState<Fase | null>(null)
  useEffect(() => {
    if (elegida === porDefecto) setElegida(null)
  }, [porDefecto])
  const vista = elegida && fases.find((f) => f.id === elegida)?.abierta ? elegida : porDefecto
  // El navegador del hilo va en el centro, en lugar de la fase. Elegir una fase lo esconde.
  const navegador = useNavegadorAbierto(session.id)
  // La etapa a la que llevó una tarjeta del chat: su fase baja hasta ella.
  const [hacia, setHacia] = useState<{ etapa: number }>()
  const elegir = (f: Fase) => {
    abrirNavegador(session.id, false)
    setHacia(undefined)
    setElegida(f === porDefecto ? null : f)
  }

  // Con un mensaje va la fase que se ve y la etapa que le falta, o la única que tiene. Con el navegador delante, ninguna.
  useParteDelEstudio(session.id, {
    leer() {
      if (navegador) return {}
      const { etapas, falta } = fases.find((f) => f.id === vista)!
      const i = falta ?? (etapas.length === 1 ? etapas[0] : undefined)
      return { fase: vista, etapa: i === undefined ? undefined : p.etapas[i].nombre }
    }
  })

  // La misma función mientras no cambie nada de lo que usa, como todo lo que recibe el Editor: solo así vale su `memo`.
  const onVer = useCallback(() => elegir('video'), [session.id, porDefecto])

  // La línea de tiempo (monitor, escenas, audio) es cosa de los videos: una imagen, un artículo o una presentación no
  // tienen video en vivo, así que su fila inferior no existe (`sin-linea` en el grid).
  const esVideo = esDeVideo(card)
  // La vista Editor lo avisa por `onEditor`: mientras se edita a mano el chat se esconde solo (sin tocar la
  // preferencia guardada) y vuelve al salir de la vista Editor.
  const [editorAbierto, setEditorAbierto] = useState(false)
  const props: PropsDeVideo | undefined =
    esVideo && avance
      ? {
          sessionId: session.id,
          card,
          avance,
          p,
          deVideo,
          visible: vista === 'video' && !navegador,
          trabaja: trabaja || !!session.pendiente,
          onVer,
          onEditor: setEditorAbierto
        }
      : undefined

  // Ancho y colapsado del panel de chat (como en VS Code)
  const [chatAncho, setChatAncho] = useState(() => {
    try {
      return anchoRecordado(localStorage.getItem('hermit-estudio-chat-ancho'))
    } catch {
      return CHAT_DEFECTO
    }
  })
  const [chatColapsado, setChatColapsado] = useState(() => {
    try {
      return localStorage.getItem('hermit-estudio-chat-colapsado') === 'true'
    } catch {
      return false
    }
  })

  // El ancho del estudio, medido antes de pintar. Pasado lo que piden los dos a la vez ya no cambia nada: se topa ahí
  // para no redibujar el estudio en cada paso de una ventana ancha.
  const estudio = useRef<HTMLDivElement>(null)
  const [medido, setEspacio] = useState(0)
  const espacio = medido || CENTRO_MIN + CHAT_MAX
  useLayoutEffect(() => {
    const el = estudio.current
    if (!el) return
    const medir = () => el.clientWidth && setEspacio(Math.min(el.clientWidth, CENTRO_MIN + CHAT_MAX))
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const reparto = repartirEstudio(espacio, chatAncho)

  // Encima del centro, el chat empieza cerrado (sin tocar la preferencia guardada, que es la de cuando caben los dos). Si
  // la ventana se encoge mientras escribes en él, se queda abierto.
  const cajaChat = useRef<HTMLDivElement>(null)
  const botonChat = useRef<HTMLButtonElement>(null)
  const [abiertoEncima, setAbiertoEncima] = useState(false)
  useLayoutEffect(() => {
    setAbiertoEncima(reparto.encima && !!cajaChat.current?.contains(document.activeElement))
  }, [reparto.encima])

  const arrastrando = useRef(false)
  const inicioX = useRef(0)
  const inicioAncho = useRef(0)

  const empezarArrastre = (e: React.PointerEvent) => {
    e.preventDefault()
    arrastrando.current = true
    inicioX.current = e.clientX
    inicioAncho.current = reparto.chat
    document.body.classList.add('arrastrando-panel')

    const mover = (ev: PointerEvent) => {
      if (!arrastrando.current) return
      const delta = inicioX.current - ev.clientX
      const nuevo = repartirEstudio(espacio, inicioAncho.current + delta).chat
      setChatAncho(nuevo)
      recordar('hermit-estudio-chat-ancho', String(nuevo))
    }

    const soltar = () => {
      arrastrando.current = false
      document.body.classList.remove('arrastrando-panel')
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      window.removeEventListener('pointercancel', soltar)
    }

    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
    window.addEventListener('pointercancel', soltar)
  }

  const toggleColapsar = useCallback(() => {
    setChatColapsado((c) => {
      const sig = !c
      recordar('hermit-estudio-chat-colapsado', String(sig))
      return sig
    })
  }, [])

  // En la vista Editor el chat se esconde solo (sin tocar la preferencia guardada) y vuelve al salir de la vista.
  const editorOculta = editorAbierto && !!props?.visible
  const chatFuera = editorOculta || (reparto.encima ? !abiertoEncima : chatColapsado)
  const encima = reparto.encima && !chatFuera
  const columnasGrid = chatFuera || encima ? 'minmax(0, 1fr) 0px' : `minmax(0, 1fr) ${reparto.chat}px`

  // Al abrirlo encima, el foco entra al chat; al cerrarlo, vuelve al botón.
  const alternarChat = () => {
    if (!reparto.encima) return toggleColapsar()
    flushSync(() => setAbiertoEncima(!abiertoEncima))
    if (abiertoEncima) botonChat.current?.focus()
    else (cajaChat.current?.querySelector<HTMLElement>('[role="textbox"]') ?? cajaChat.current)?.focus()
  }
  // Lo que cambió en un turno (`FinDeTurno.tsx`) lleva a donde se ve. Encima del centro, el chat lo taparía: se cierra.
  const irA = useRef((_: Lugar) => {})
  irA.current = (l) => {
    if (encima) alternarChat()
    if (l.a === 'etapa') {
      elegir(deFase[l.etapa])
      setHacia({ etapa: l.etapa })
    } else if (l.a === 'entrega') elegir('entrega')
    else {
      elegir('video')
      abrirEnEditor(session.id, l.a === 'escena' ? l.escena : undefined)
    }
  }
  // Solo cambia con el avance: con cada trozo del agente es el mismo, y ninguna tarjeta se vuelve a dibujar.
  const alEstudio = useMemo<IrAlEstudio>(
    () => ({
      // La fase Video no enseña los archivos de sus etapas, sino el video.
      etapas: new Map(
        (avance?.etapas ?? []).flatMap((e, etapa) =>
          e.fase === 'video' ? [] : e.archivos.map((a) => [a.ruta, { etapa, nombre: e.nombre }] as const)
        )
      ),
      finales: new Set(avance?.finales?.map((f) => f.ruta)),
      ir: (l) => irA.current(l)
    }),
    [avance]
  )

  // Escape lo cierra si el foco está en él, en su botón o en ninguna parte. Con un menú, una imagen ampliada o un diálogo
  // abiertos, el Escape es de ellos: se mira en captura, antes de que se cierren.
  useEffect(() => {
    if (!encima) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return
      const foco = document.activeElement
      const suyo = !foco || foco === document.body || foco === botonChat.current || cajaChat.current?.contains(foco)
      if (!suyo || document.querySelector('.picker-menu, .lightbox, .modal-backdrop, [role="dialog"]')) return
      e.preventDefault()
      e.stopPropagation()
      setAbiertoEncima(false)
      botonChat.current?.focus()
    }
    addEventListener('keydown', tecla, true)
    return () => removeEventListener('keydown', tecla, true)
  }, [encima])

  return (
    <div
      ref={estudio}
      className={`session estudio ${esVideo ? '' : 'sin-linea'}`}
      // En un atributo y no en la clase: `video-flotando` la pone el monitor a mano, y React la borraría al reescribirla.
      data-chat={encima ? 'encima' : !chatFuera ? 'al-lado' : reparto.encima ? 'encima-cerrado' : 'fuera'}
      style={{ gridTemplateColumns: columnasGrid }}
    >
      {head(
        <>
          {avance && <CarpetaDelHilo sessionId={session.id} carpeta={avance.carpeta} />}
          <BotonDelChat
            sessionId={session.id}
            boton={botonChat}
            fuera={chatFuera}
            encima={encima}
            enEditor={editorOculta}
            medido={!!medido}
            onAlternar={alternarChat}
          />
        </>
      )}
      <BarraDeFases
        fases={fases}
        p={p}
        vista={navegador ? null : vista}
        delAgente={delAgente}
        ancho={espacio - (chatFuera || encima ? 0 : reparto.chat)}
        error={error}
        onElegir={elegir}
      />
      {navegador ? (
        <PanelNavegador hilo={session.id} trabajando={trabaja} />
      ) : !avance ? (
        <div className="estudio-centro estudio-cargando muted">{error ? '' : 'Leyendo el avance…'}</div>
      ) : (
        vista !== 'video' && (
          <FaseCentro
            key={vista}
            sessionId={session.id}
            p={p}
            carpeta={avance.carpeta}
            fase={fases.find((f) => f.id === vista)!}
            siguiendo={!elegida}
            hacia={hacia}
            arriba={
              <>
                {avance.fuente && <ProgresoFuente f={avance.fuente} />}
                {vista === 'entrega' &&
                  (card.produce === 'presentacion' ||
                  card.produce === 'imagen' ||
                  card.produce === 'articulo' ||
                  card.produce === 'publicacion' ? (
                    <EntregaPieza session={session} card={card} carpeta={avance.carpeta} archivos={entrega} />
                  ) : (
                    <Final session={session} card={card} carpeta={avance.carpeta} finales={finales} />
                  ))}
              </>
            }
          />
        )
      )}
      {esVideo && (!props ? <div className="linea" /> : <EditorDelVideo {...props} />)}
      {!chatFuera && !encima && (
        <div
          className="estudio-separador-resizer"
          onPointerDown={empezarArrastre}
          title="Arrastra para cambiar el ancho del chat"
        />
      )}
      {/* La página del navegador va encima de la interfaz: el velo la esconde mientras el chat la tapa (`tapado`). */}
      {encima && navegador && (
        <button type="button" className="estudio-velo" tabIndex={-1} aria-label="Ocultar chat" onClick={alternarChat} />
      )}
      <div
        ref={cajaChat}
        className="estudio-chat"
        tabIndex={-1}
        style={reparto.encima ? { width: reparto.chat } : { display: chatFuera ? 'none' : undefined }}
      >
        {chat(bloqueo, p.current >= 0 ? `Etapa ${p.current + 1} de ${p.etapas.length}` : undefined, alEstudio)}
      </div>
    </div>
  )
}

/** El botón que abre y cierra el chat. Cerrado, dice si el agente escribió o preguntó algo; al abrirlo, ya está visto. */
function BotonDelChat({
  sessionId,
  boton,
  fuera,
  encima,
  enEditor,
  medido,
  onAlternar
}: {
  sessionId: string
  boton: RefObject<HTMLButtonElement | null>
  /** El chat no se ve. */
  fuera: boolean
  /** Se ve encima del centro. */
  encima: boolean
  /** Lo esconde la vista Editor. */
  enEditor: boolean
  /** Ya se sabe el ancho del estudio, y con él si el chat se ve. */
  medido: boolean
  onAlternar(): void
}) {
  const events = useEventos(sessionId) ?? SIN_EVENTOS
  const visto = useRef<number>(undefined)
  const sinVer = fuera ? chatSinVer(events, visto.current ?? vistoAlAbrir(events)) : null
  useEffect(() => {
    if (!medido || !events.length) return
    if (!fuera) visto.current = events.length
    else visto.current ??= vistoAlAbrir(events)
  }, [events, fuera, medido])
  const aviso =
    sinVer === 'pregunta'
      ? 'el agente espera tu respuesta'
      : sinVer === 'mensaje'
        ? 'el agente escribió algo nuevo'
        : ''
  return (
    <button
      ref={boton}
      className={`estudio-toggle-chat ${fuera ? 'on' : ''}`}
      disabled={enEditor}
      aria-label={aviso ? `Chat del hilo: ${aviso}` : 'Chat del hilo'}
      aria-expanded={!fuera}
      title={
        enEditor
          ? 'El chat se oculta solo en el editor'
          : fuera
            ? `Mostrar chat${aviso && `: ${aviso}`}`
            : encima
              ? 'Ocultar chat (Escape)'
              : 'Ocultar chat para pantalla completa'
      }
      onClick={onAlternar}
    >
      <Icono de="panelDerecho" />
      {sinVer && <span className="dot unread" />}
    </button>
  )
}

/**
 * Las cinco fases, siempre todas y en su orden. El punto de cada una dice cómo va; mientras no termina, al lado sale en
 * qué etapa va; al pasar el ratón, cómo va cada una de sus etapas. La del agente lleva un borde cuando miras otra.
 */
function BarraDeFases({
  fases,
  p,
  vista,
  delAgente,
  ancho,
  error,
  onElegir
}: {
  fases: FaseVista[]
  p: Pasos
  vista: Fase | null
  delAgente?: Fase
  /** El de la barra: al cambiar, la fase elegida se vuelve a traer a la vista. */
  ancho: number
  error: string
  onElegir(f: Fase): void
}) {
  const visibles = fases.filter((f) => f.abierta)
  // Si no caben todas la barra se desplaza: la que se ve queda siempre dentro, con aire para el borde que se desvanece.
  const barra = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = barra.current
    const boton = el?.querySelector<HTMLElement>('.fase.vista')
    if (!el || !boton) return
    const a = el.getBoundingClientRect()
    const b = boton.getBoundingClientRect()
    if (b.left < a.left + 32) el.scrollLeft += b.left - a.left - 32
    else if (b.right > a.right - 32) el.scrollLeft += b.right - a.right + 32
  }, [vista, ancho])
  return (
    <nav ref={barra} className="estudio-fases" aria-label="Fases del video">
      {visibles.map((f, k) => {
        const empezada = f.estado !== 'pendiente' || f.etapas.some((i) => p.etapas[i].hecha)
        const va = f.falta !== undefined && empezada ? p.etapas[f.falta].nombre : undefined
        const suya = f.id === delAgente && f.id !== vista
        const title = f.etapas.length
          ? f.etapas.map((i) => `${p.etapas[i].nombre}: ${p.state(i)}`).join('\n') +
            (suya ? '\n\nAquí trabaja el agente: púlsala para seguirlo.' : '')
          : f.abierta
            ? 'El video terminado: descárgalo, guárdalo en otra carpeta o pide un cambio.'
            : 'Este estilo no tiene etapas en esta fase.'
        return (
          <Fragment key={f.id}>
            {k > 0 && <span className="fase-sep" aria-hidden="true" />}
            <button
              className={`fase ${f.estado.replace(' ', '-')} ${f.id === vista ? 'vista' : ''} ${suya ? 'agente' : ''}`}
              disabled={!f.abierta}
              aria-current={f.id === vista ? 'step' : undefined}
              title={title}
              onClick={() => onElegir(f.id)}
            >
              <span className="fase-punto" />
              {f.nombre}
              {va && va.toLowerCase() !== f.nombre.toLowerCase() && <span className="muted">· {va}</span>}
            </button>
          </Fragment>
        )
      })}
      {error && (
        <span className="bad small estudio-error" title={error}>
          {error}
        </span>
      )}
    </nav>
  )
}

/**
 * Una fase que no es Video: sus etapas en orden, una tras otra, en una columna cómoda de leer. Cada una con su título, su
 * estado y todo lo que dejó o espera. Mientras se sigue al agente, baja a la etapa en la que trabaja. `arriba` va antes
 * que todas: en la Entrega, lo que se hace con el video terminado. `hacia`: la etapa que se pidió ver desde el chat.
 */
function FaseCentro({
  sessionId,
  p,
  carpeta,
  fase,
  siguiendo,
  hacia,
  arriba
}: {
  sessionId: string
  p: Pasos
  carpeta: string
  fase: FaseVista
  siguiendo: boolean
  hacia?: { etapa: number }
  arriba?: ReactNode
}) {
  const caja = useRef<HTMLDivElement>(null)
  const bloques = useRef<Record<number, HTMLElement | null>>({})
  const enCurso = fase.etapas.includes(p.current) ? p.current : -1
  const writing = useEscribiendo(sessionId, p.etapas, carpeta)
  useLayoutEffect(() => {
    const el = caja.current
    const bloque = bloques.current[enCurso]
    if (!siguiendo || !el || !bloque || fase.etapas[0] === enCurso) return
    el.scrollTo({ top: bloque.offsetTop - 16, behavior: el.scrollTop ? 'smooth' : 'instant' })
  }, [enCurso])
  useLayoutEffect(() => {
    const bloque = hacia && bloques.current[hacia.etapa]
    if (bloque) caja.current?.scrollTo({ top: bloque.offsetTop - 16 })
  }, [hacia])
  return (
    <div className="estudio-centro estudio-fase" ref={caja}>
      <div className="estudio-columna">
        {/* La entrega (el card de «Descargar…» y los cambios) se compacta según este ancho (`Final.css`). */}
        <div className="estudio-arriba">{arriba}</div>
        {fase.etapas.map((i) => (
          <section key={p.etapas[i].nombre} ref={(el) => void (bloques.current[i] = el)} className="estudio-etapa">
            <EtapaCuerpo sessionId={sessionId} p={p} i={i} writing={writing[i]} />
          </section>
        ))}
      </div>
    </div>
  )
}

/** La fuente que baja o transcribe (`fuente.py` de video-base): su % en vivo encima de las etapas, como el render en el monitor. */
function ProgresoFuente({ f }: { f: NonNullable<Avance['fuente']> }) {
  const pct = typeof f.porcentaje === 'number' ? Math.max(0, Math.min(100, f.porcentaje)) : undefined
  return (
    <div className="fuente-progreso">
      <div className="fuente-progreso-fila">
        <span className="spinner" />
        <span className="fuente-progreso-txt">
          {f.fase === 'transcribiendo' ? 'Transcribiendo el video' : 'Descargando el video'}
          {pct !== undefined && ` · ${Math.round(pct)}%`}
        </span>
        {f.detalle && <span className="muted small fuente-progreso-detalle">{f.detalle}</span>}
      </div>
      {pct !== undefined && (
        <div className="fuente-progreso-barra">
          <i style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  )
}
