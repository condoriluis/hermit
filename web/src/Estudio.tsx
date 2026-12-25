import {
  Fragment,
  memo,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
  useEffect,
  useCallback,
  useId,
  useMemo,
  type RefObject
} from 'react'
import { flushSync } from 'react-dom'
import { esDeEstudio, rotuloDe } from '../../shared/etapas'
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
import { abrirEnEditor, darTeclado, tecladoEnElChat, useParteDelEstudio } from './contexto-estudio'
import { Editor } from './Editor'
import { useEventos } from './eventos'
import { CarpetaDelHilo, EtapaCuerpo, useAvance, useEscribiendo, usePasos, type Pasos } from './Etapas'
import type { Lugar } from './fin-de-turno'
import { Final } from './Final'
import type { IrAlEstudio } from './FinDeTurno'
import { EntregaPieza } from './EntregaPieza'
import {
  anchoConTecla,
  anchoRecordado,
  CENTRO_MIN,
  CHAT_DEFECTO,
  CHAT_MAX,
  chatRecordado,
  CLAVE_CHAT,
  type LadoChat,
  limitesDelChat,
  modoDelChat,
  repartirEstudio
} from './estudio-reparto'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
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
 * centro con el botón de la cabecera, y Escape lo cierra. En la vista Editor se abre siempre así, aunque quepan: el Editor
 * no cambia de ancho. Ahí se puede pasar al otro lado o estrechar, para llegar a lo que tapa, y recuerda aparte si quedó
 * abierto. Con el teclado en el chat, ninguna tecla es del Editor (`tecladoEnElChat`).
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

/** Donde se escribe. */
const CAMPO = '[role="textbox"], input, textarea'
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
  const t = useTextos('estudio')
  // Aquí no se leen los eventos (`useEventos`, `useEscritos`): cambian con cada trozo que escribe el agente, y dibujarían
  // también el Editor entero. Los lee quien los pinta: el botón del chat y la fase con lo que se escribe.
  const { avance, error } = useAvance(session.id)
  const trabaja = session.running || !!session.background?.length
  const p = usePasos(session.id, avance, trabaja)
  // Mientras la etapa actual espera tu voz o tu grabación y el hilo está quieto, el compositor no deja abrir un turno:
  // la etapa es la salida. Con el agente trabajando sí se puede escribir (le llega en mitad del turno, como en el servidor).
  const enEspera = !trabaja && p.current >= 0 && p.espera(p.current) ? p.etapas[p.current] : undefined
  const bloqueo =
    enEspera && (/\.wav$/i.test(enEspera.listo) ? t.faltaVoz : t.falta)(rotuloDe(enEspera), enEspera.listo)
  // Todas las etapas de un estilo de video dicen su fase.
  const deFase = p.etapas.map((e) => e.fase ?? 'idea')
  // Los videos terminados: con ellos, la fase Entrega deja bajarlos, guardarlos en otra carpeta y pedir un cambio.
  const finales = avance?.finales ?? []
  // Los archivos de la entrega de una pieza que no es video (una presentación, una imagen): lo que se puede bajar. Y si su
  // etapa está hecha: un texto que se ve ahí ya existe desde antes.
  const entrega =
    card.produce === 'presentacion' ||
    card.produce === 'imagen' ||
    card.produce === 'articulo' ||
    card.produce === 'publicacion'
      ? p.etapas.filter((e) => e.fase === 'entrega').flatMap((e) => e.archivos)
      : []
  const entregada = p.etapas.some((e) => e.fase === 'entrega' && e.hecha)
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
  // Las lee el agente: van por su id, que no cambia de idioma.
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
  // La vista Editor lo avisa por `onEditor`: mientras se edita a mano, el chat se abre encima.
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
  // Lo que se eligió en cada modo, a mano aunque el almacén esté lleno o cerrado.
  const [elegidoChat] = useState(() =>
    chatRecordado((clave) => {
      try {
        return localStorage.getItem(clave)
      } catch {
        return null
      }
    })
  )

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

  // Al cambiar de modo (la ventana se encoge, se entra al Editor o se sale), el chat queda como se eligió en el nuevo:
  // encima del centro, cerrado. Si estás escribiendo en él, se queda abierto, sin contar como elegido. Se decide al
  // dibujar y no después, para no pintarlo ni un momento del modo anterior: se perdería el foco.
  const cajaChat = useRef<HTMLDivElement>(null)
  const botonChat = useRef<HTMLButtonElement>(null)
  const modo = modoDelChat(reparto.encima, editorAbierto && !!props?.visible)
  const [modoVisto, setModoVisto] = useState(modo)
  const [abierto, setAbierto] = useState(elegidoChat[modo])
  if (modo !== modoVisto) {
    const foco = document.activeElement
    const escribes =
      cajaChat.current?.contains(foco) && ((modo === 'encima' && modoVisto === 'lado') || !!foco?.matches(CAMPO))
    setModoVisto(modo)
    setAbierto(elegidoChat[modo] || (abierto && !!escribes))
  }
  const enEditor = modo === 'editor'
  const [lado, setLado] = useState<LadoChat>(elegidoChat.ladoEditor)

  const idChat = useId()
  const ponerAncho = (nuevo: number) => {
    setChatAncho(nuevo)
    recordar('hermit-estudio-chat-ancho', String(nuevo))
  }
  const limites = limitesDelChat(espacio)
  /** Con el foco en el separador, ninguna tecla es del Editor ni del video: solo salen Escape, que cierra el chat, y los atajos de la app. */
  const moverSeparador = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Escape') return
    e.stopPropagation()
    const nuevo = anchoConTecla(e, reparto.chat, espacio, enEditor ? lado : 'derecha')
    if (nuevo === undefined) return
    e.preventDefault()
    ponerAncho(nuevo)
  }

  const arrastrando = useRef(false)
  const inicioX = useRef(0)
  const inicioAncho = useRef(0)

  const empezarArrastre = (e: React.PointerEvent) => {
    e.preventDefault()
    arrastrando.current = true
    inicioX.current = e.clientX
    inicioAncho.current = reparto.chat
    const sentido = enEditor && lado === 'izquierda' ? -1 : 1
    document.body.classList.add('arrastrando-panel')

    const mover = (ev: PointerEvent) => {
      if (!arrastrando.current) return
      const delta = (inicioX.current - ev.clientX) * sentido
      ponerAncho(repartirEstudio(espacio, inicioAncho.current + delta).chat)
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

  const encima = modo !== 'lado' && abierto
  const columnasGrid = modo === 'lado' && abierto ? `minmax(0, 1fr) ${reparto.chat}px` : 'minmax(0, 1fr) 0px'

  // Al abrirlo encima, el foco entra al chat; al cerrarlo, vuelve al botón. En el Editor, a sus teclas: el botón lo suelta,
  // y Tab sigue desde él.
  const enfocarChat = () => {
    cajaChat.current?.querySelector<HTMLElement>('[role="textbox"]')?.focus()
    // Sin campo a la vista (el chat de un subagente), el foco va a la conversación.
    if (!cajaChat.current?.contains(document.activeElement))
      cajaChat.current?.querySelector<HTMLElement>('[role="log"]')?.focus()
  }
  const alternarChat = () => {
    const abre = !abierto
    if (modo === 'lado') recordar(CLAVE_CHAT.lado, String(!abre))
    if (modo === 'editor') recordar(CLAVE_CHAT.editor, abre ? 'abierto' : 'cerrado')
    if (modo !== 'encima') elegidoChat[modo] = abre
    if (modo === 'lado') return setAbierto(abre)
    flushSync(() => setAbierto(abre))
    if (!abre) {
      botonChat.current?.focus()
      if (modo === 'editor') botonChat.current?.blur()
      return
    }
    enfocarChat()
  }
  const cambiarLado = () => {
    const otro = lado === 'izquierda' ? 'derecha' : 'izquierda'
    setLado(otro)
    recordar(CLAVE_CHAT.ladoEditor, otro)
    // Quien escribía sigue escribiendo.
    enfocarChat()
  }
  // De quién es el teclado: lo último que se tocó o recibió el foco. El chat lo dice en su caja, después que esto.
  const tocar = (e: React.PointerEvent) => {
    const en = e.target as Element
    if (cajaChat.current?.contains(en) || en.closest('.estudio-separador-resizer')) return
    darTeclado(session.id, false)
    // La línea de tiempo se queda el clic y el foco no se mueve: Supr borraría letras del chat y no el clip recién elegido.
    const foco = document.activeElement
    if (enEditor && foco instanceof HTMLElement && cajaChat.current?.contains(foco)) foco.blur()
  }
  // Cerrado o al irse del hilo, el teclado ya no es del chat.
  useLayoutEffect(() => {
    if (!abierto) darTeclado(session.id, false)
    return () => darTeclado(session.id, false)
  }, [abierto, session.id])

  // Lo que cambió en un turno (`FinDeTurno.tsx`) lleva a donde se ve. Encima del centro, el chat lo taparía: se cierra.
  // Abierto en el Editor se queda: ahí se ve detrás.
  const irA = useRef((_: Lugar) => {})
  irA.current = (l) => {
    if (encima && !enEditor) alternarChat()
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
          e.fase === 'video' ? [] : e.archivos.map((a) => [a.ruta, { etapa, nombre: rotuloDe(e) }] as const)
        )
      ),
      finales: new Set(avance?.finales?.map((f) => f.ruta)),
      ir: (l) => irA.current(l)
    }),
    [avance]
  )

  // Escape lo cierra si el foco está en él, en su botón o en ninguna parte; en el Editor, solo si lo último que se tocó es
  // el chat: si no, es el Escape del Editor (suelta un arrastre, cierra un menú). Con un menú, una imagen ampliada o un
  // diálogo abiertos, el Escape es de ellos: se mira en captura, antes de que se cierren.
  useEffect(() => {
    if (!encima) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return
      const foco = document.activeElement
      const suelto = enEditor ? tecladoEnElChat(session.id) : !foco || foco === document.body
      const suyo = suelto || foco === botonChat.current || cajaChat.current?.contains(foco)
      if (!suyo || document.querySelector('.picker-menu, .lightbox, .modal-backdrop, [role="dialog"]')) return
      e.preventDefault()
      e.stopPropagation()
      alternarChat()
    }
    addEventListener('keydown', tecla, true)
    return () => removeEventListener('keydown', tecla, true)
  }, [encima, enEditor])

  return (
    <div
      ref={estudio}
      className={`session estudio ${esVideo ? '' : 'sin-linea'}`}
      // En un atributo y no en la clase: `video-flotando` la pone el monitor a mano, y React la borraría al reescribirla.
      data-chat={encima ? 'encima' : abierto ? 'al-lado' : modo === 'lado' ? 'fuera' : 'encima-cerrado'}
      data-lado={enEditor ? lado : undefined}
      style={{ gridTemplateColumns: columnasGrid }}
      onPointerDownCapture={tocar}
      onFocusCapture={() => darTeclado(session.id, false)}
    >
      {head(
        <>
          {avance && <CarpetaDelHilo sessionId={session.id} carpeta={avance.carpeta} />}
          {enEditor && abierto && (
            <button
              type="button"
              className="estudio-toggle-chat"
              data-hacia={lado === 'izquierda' ? 'derecha' : 'izquierda'}
              title={lado === 'izquierda' ? t.chatALaDerechaAyuda : t.chatALaIzquierdaAyuda}
              aria-label={lado === 'izquierda' ? t.chatALaDerecha : t.chatALaIzquierda}
              onClick={cambiarLado}
            >
              <Icono de="flecha" />
            </button>
          )}
          <BotonDelChat
            sessionId={session.id}
            boton={botonChat}
            fuera={!abierto}
            encima={encima}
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
        ancho={espacio - (modo === 'lado' && abierto ? reparto.chat : 0)}
        error={error}
        onElegir={elegir}
      />
      {navegador ? (
        <PanelNavegador hilo={session.id} trabajando={trabaja} />
      ) : !avance ? (
        <div className="estudio-centro estudio-cargando muted">{error ? '' : t.leyendo}</div>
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
                    <EntregaPieza
                      session={session}
                      card={card}
                      carpeta={avance.carpeta}
                      archivos={entrega}
                      entregada={entregada}
                    />
                  ) : (
                    <Final session={session} card={card} carpeta={avance.carpeta} finales={finales} />
                  ))}
              </>
            }
          />
        )
      )}
      {esVideo && (!props ? <div className="linea" /> : <EditorDelVideo {...props} />)}
      {abierto && modo !== 'encima' && (
        <div
          className="estudio-separador-resizer"
          role="separator"
          tabIndex={0}
          aria-label={t.anchoDelChat}
          aria-orientation="vertical"
          aria-controls={idChat}
          aria-valuenow={reparto.chat}
          aria-valuemin={limites.min}
          aria-valuemax={limites.max}
          aria-valuetext={t.pixeles(reparto.chat)}
          style={enEditor ? { [lado === 'izquierda' ? 'left' : 'right']: reparto.chat - 4 } : undefined}
          onPointerDown={empezarArrastre}
          onFocusCapture={() => darTeclado(session.id, true)}
          onKeyDown={moverSeparador}
          title={t.anchoDelChatAyuda}
        />
      )}
      {/* La página del navegador va encima de la interfaz: el velo la esconde mientras el chat la tapa (`tapado`). */}
      {encima && navegador && (
        <button
          type="button"
          className="estudio-velo"
          tabIndex={-1}
          aria-label={t.ocultarChat}
          onClick={alternarChat}
        />
      )}
      <div
        ref={cajaChat}
        id={idChat}
        className="estudio-chat"
        tabIndex={-1}
        style={modo === 'lado' ? { display: abierto ? undefined : 'none' } : { width: reparto.chat }}
        onPointerDownCapture={() => darTeclado(session.id, true)}
        onFocusCapture={() => darTeclado(session.id, true)}
      >
        {chat(bloqueo, p.current >= 0 ? t.etapaDe(p.current + 1, p.etapas.length) : undefined, alEstudio)}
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
  medido,
  onAlternar
}: {
  sessionId: string
  boton: RefObject<HTMLButtonElement | null>
  /** El chat no se ve. */
  fuera: boolean
  /** Se ve encima del centro. */
  encima: boolean
  /** Ya se sabe el ancho del estudio, y con él si el chat se ve. */
  medido: boolean
  onAlternar(): void
}) {
  const t = useTextos('estudio')
  const events = useEventos(sessionId) ?? SIN_EVENTOS
  const visto = useRef<number>(undefined)
  const sinVer = fuera ? chatSinVer(events, visto.current ?? vistoAlAbrir(events)) : null
  useEffect(() => {
    if (!medido || !events.length) return
    if (!fuera) visto.current = events.length
    else visto.current ??= vistoAlAbrir(events)
  }, [events, fuera, medido])
  return (
    <button
      ref={boton}
      className={`estudio-toggle-chat ${fuera ? 'on' : ''}`}
      aria-label={sinVer === 'pregunta' ? t.chatPregunta : sinVer === 'mensaje' ? t.chatMensaje : t.chat}
      aria-expanded={!fuera}
      title={
        fuera
          ? sinVer === 'pregunta'
            ? t.mostrarChatPregunta
            : sinVer === 'mensaje'
              ? t.mostrarChatMensaje
              : t.mostrarChat
          : encima
            ? t.ocultarChatEscape
            : t.ocultarChatCompleta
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
  const t = useTextos('estudio')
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
    <nav ref={barra} className="estudio-fases" aria-label={t.fases}>
      {visibles.map((f, k) => {
        const empezada = f.estado !== 'pendiente' || f.etapas.some((i) => p.etapas[i].hecha)
        const va = f.falta !== undefined && empezada ? rotuloDe(p.etapas[f.falta]) : undefined
        const suya = f.id === delAgente && f.id !== vista
        const title = f.etapas.length
          ? f.etapas.map((i) => `${rotuloDe(p.etapas[i])}: ${t.estados[p.state(i)]}`).join('\n') +
            (suya ? `\n\n${t.aquiTrabaja}` : '')
          : f.abierta
            ? t.faseTerminada
            : t.faseVacia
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
  const t = useTextos('estudio')
  const pct = typeof f.porcentaje === 'number' ? Math.max(0, Math.min(100, f.porcentaje)) : undefined
  return (
    <div className="fuente-progreso">
      <div className="fuente-progreso-fila">
        <span className="spinner" />
        <span className="fuente-progreso-txt">
          {f.fase === 'transcribiendo' ? t.transcribiendo : t.descargando}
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
