import { useEffect, useMemo, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { HERRAMIENTA_FLOW, hechoDeFlow, MODELOS_IMAGEN } from '../../shared/flow'
import { api } from './api'
import { urlSesion } from './archivos'
import { Datos } from './DatosLegibles.tsx'
import {
  archivosProducidos,
  camposDe,
  camposDeSalida,
  camposDeVideo,
  datosEscritos,
  datosLeidos,
  deEscena,
  filaDeVideo,
  loQueEs,
  sinNombres,
  type Campo,
  type DeDatos,
  lineaDeError,
  textoDeSalida,
  type Producido
} from './fila-herramienta'
import { Icono, type NombreIcono } from './Iconos'
import { useIdioma, useTextos } from './idioma'
import { Ampliada } from './Images'
import { Recorte } from './Recorte'
import { compact, finDeRuta, toolSummary, type Item } from './items'

/** Las herramientas que de verdad llegan (14.959 llamadas en los hilos de Hermit). Las demás llevan el engranaje. */
const ICONOS: Record<string, NombreIcono> = {
  Bash: 'consola',
  PowerShell: 'consola',
  Read: 'documento',
  Write: 'lapiz',
  Edit: 'lapiz',
  Grep: 'buscar',
  WebSearch: 'globo',
  WebFetch: 'globo',
  Skill: 'destello',
  Agent: 'rombo',
  SendMessage: 'rombo',
  TaskStop: 'parar',
  Monitor: 'ojo',
  ScheduleWakeup: 'reloj',
  ToolSearch: 'mas'
}

/** Si algo ya se vio: no se pide nada hasta entonces. Una vez visto, visto queda. */
function useVisto<T extends Element>(mirar = true) {
  const ref = useRef<T>(null)
  const [visto, setVisto] = useState(false)
  useEffect(() => {
    if (!mirar || visto || !ref.current) return
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setVisto(true))
    io.observe(ref.current)
    return () => io.disconnect()
  }, [mirar, visto])
  return [ref, visto] as const
}

/**
 * Una herramienta en una fila: qué hizo y a qué. Sin abrirla se ve además en qué falló y lo que dejó en la carpeta del
 * proyecto (`carpeta`). Abierta, lo que se le pidió con etiquetas, su JSON tras «Ver todo» y lo que devolvió.
 */
export function Tool({
  item,
  nested,
  sessionId,
  carpeta = '',
  enVideo = false
}: {
  item: Extract<Item, { kind: 'tool' }>
  nested: string
  sessionId?: string
  carpeta?: string
  /** El hilo es de un video: sus archivos de datos se leen como en su etapa, nunca en crudo. */
  enVideo?: boolean
}) {
  const t = useTextos('chat')
  const { cargando } = useTextos('base')
  const [open, setOpen] = useState(false)
  // Una imagen que el agente lee (una captura, un recorte, una hoja de cuadros) se ve aquí: es lo que está mirando.
  const ruta = item.name === 'Read' && typeof item.input?.file_path === 'string' ? (item.input.file_path as string) : ''
  const imagen =
    sessionId && /\.(png|jpe?g|gif|webp)$/i.test(ruta)
      ? `/api/sessions/${sessionId}/imagen?ruta=${encodeURIComponent(ruta)}`
      : ''
  const flow = HERRAMIENTA_FLOW.test(item.name) && item.output ? hechoDeFlow(item.output) : null
  // Un pedido que tardó sale hecho en su `estado_flow`: esa fila dice qué clip fue, no el id con que se esperó.
  const { verb, detail, corto }: { verb: string; detail: string; corto?: string } = flow
    ? {
        verb: (MODELOS_IMAGEN.includes(flow.modelo) ? t.imagen : t.video)[0],
        detail: finDeRuta(flow.archivo),
        corto: ''
      }
    : toolSummary(item.name, item.input)
  const dicho = enVideo ? (flow ? deEscena(flow.archivo) : filaDeVideo(item.name, item.input).detail) : corto || detail
  // Lo que dice el punto de la fila a quien no ve su color. De una que acabó bien, nada.
  const estado = !item.done ? t.enMarcha : item.error ? t.fallo : undefined
  const state = !item.done ? 'running' : item.error ? 'error' : 'ok'
  // Las salidas largas no vienen con el hilo: se piden al abrir la fila. La de una que falló, al verla: dice en qué.
  const [pedida, setPedida] = useState<{ salida: string } | { error: string }>()
  const [fila, vista] = useVisto<HTMLDivElement>(state === 'error' && !item.output && !!item.largo)
  const falta = (open || vista) && !item.output && !!item.largo && !!sessionId && pedida === undefined
  useEffect(() => {
    if (!falta) return
    let vivo = true
    api<{ output: string }>(`/api/sessions/${sessionId}/salida?tool=${encodeURIComponent(item.id)}`).then(
      (r) => vivo && setPedida({ salida: r.output }),
      (e) => vivo && setPedida({ error: mensaje(e) })
    )
    return () => void (vivo = false)
  }, [falta, sessionId, item.id])
  const salida = item.output || (pedida && ('error' in pedida ? t.sinSalida(pedida.error) : pedida.salida))
  const fallo = useMemo(() => (state === 'error' && salida ? lineaDeError(salida) : ''), [state, salida])
  const leido = useMemo(
    () =>
      open && salida && !item.error ? datosLeidos(item.name, item.input, textoDeSalida(salida), enVideo) : undefined,
    [open, salida, item.error, item.name, item.input, enVideo]
  )
  // En un video, lo que contesta en JSON se dice con palabras, y «archivo escrito en…» ya lo dice la fila.
  const contesto = enVideo && open && salida && !item.error ? camposDeSalida(textoDeSalida(salida)) : undefined
  const sobra = enVideo && !item.error && /^(Write|Edit|MultiEdit)$/.test(item.name)
  const producidos = useMemo(() => archivosProducidos(item, carpeta), [item, carpeta])

  return (
    <div className={`tool ${state} ${nested}`} ref={fila}>
      <button className="tool-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="tool-icon">
          <Icono de={ICONOS[item.name] ?? 'ajustes'} />
        </span>
        <span className="tool-verb">{verb}</span>
        <span className="tool-detail" title={detail}>
          {dicho}
        </span>
        {flow && <FlowHecho h={flow} />}
        <span className={`dot ${state}`} {...(estado && { role: 'img', 'aria-label': estado })} />
      </button>
      {imagen && <Mirada src={imagen} nombre={enVideo ? loQueEs(ruta) : finDeRuta(ruta)} />}
      {fallo && (
        <div className="tool-fallo" title={enVideo ? fallo : undefined}>
          {enVideo ? sinNombres(fallo) : fallo}
        </div>
      )}
      {sessionId &&
        producidos.map((p) => (
          <Previa
            key={p.ruta}
            p={p}
            nombre={enVideo ? loQueEs(p.ruta) : p.ruta}
            sessionId={sessionId}
            sello={selloDe(item.id)}
          />
        ))}
      {open && (
        <div className="tool-body">
          <Pedido name={item.name} input={item.input} carpeta={carpeta} enVideo={enVideo} sessionId={sessionId} />
          {leido ? (
            <DelVideo d={leido} sessionId={sessionId} />
          ) : contesto ? (
            <Campos campos={contesto} />
          ) : sobra ? null : salida ? (
            <Output text={textoDeSalida(salida)} />
          ) : (
            falta && <pre className="tool-output">{cargando}</pre>
          )}
        </div>
      )}
    </div>
  )
}

const Campos = ({ campos }: { campos: Campo[] }) =>
  campos.length > 0 && (
    <dl className="tool-campos">
      {campos.map((c, i) => (
        <div key={i}>
          <dt>{c.etiqueta}</dt>
          <dd title={c.titulo}>{c.valor}</dd>
        </div>
      ))}
    </dl>
  )

const SIN_VECINOS = {}
/** Un archivo de datos del video, como se lee en su etapa. */
const DelVideo = ({ d, sessionId = '' }: { d: DeDatos; sessionId?: string }) => (
  <div className="tool-datos">
    <Datos text={d.text} ruta={d.ruta} sessionId={sessionId} vecinos={SIN_VECINOS} />
  </div>
)

/**
 * Lo que se le pidió a la herramienta: sus campos con etiqueta y, tras «Ver todo», tal como se mandó; un archivo de datos
 * del video, como se lee en su etapa.
 */
function Pedido({
  name,
  input,
  carpeta,
  enVideo,
  sessionId
}: {
  name: string
  input: unknown
  carpeta: string
  enVideo: boolean
  sessionId?: string
}) {
  const t = useTextos('chat')
  const idioma = useIdioma()
  const [todo, setTodo] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `camposDe` lee el idioma
  const campos = useMemo(
    () => (enVideo ? camposDeVideo(name, input) : camposDe(name, input, carpeta)),
    [name, input, carpeta, enVideo, idioma]
  )
  // En un video no hay JSON detrás: «Ver todo» está si hay algo más que leer.
  const enteros = enVideo ? camposDeVideo(name, input, true) : []
  const datos = useMemo(() => datosEscritos(name, input, enVideo), [name, input, enVideo])
  if (typeof input === 'string') return input && !enVideo ? <pre className="tool-input">{input}</pre> : null
  if (!input || !Object.keys(input).length) return null
  return (
    <>
      <Campos campos={todo && enVideo ? enteros : campos} />
      {(!enVideo || datos.length > 0 || JSON.stringify(enteros) !== JSON.stringify(campos)) && (
        <button className="link small tool-todo" aria-expanded={todo} onClick={() => setTodo(!todo)}>
          {todo ? t.verMenos : t.verTodo}
        </button>
      )}
      {todo && datos.map((d, n) => <DelVideo key={n} d={d} sessionId={sessionId} />)}
      {todo && !enVideo && !datos.length && <pre className="tool-input">{JSON.stringify(input, null, 2)}</pre>}
    </>
  )
}

/**
 * El sello de la URL de un archivo (`&t=`). El servidor los deja guardar para siempre y la herramienta no dice su fecha:
 * con uno por herramienta, la que rehace un archivo no enseña el de antes.
 */
const selloDe = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)

/**
 * Una imagen, un video o un audio que dejó la herramienta, en pequeño. No se pide hasta que se ve, y su sitio ya mide lo
 * mismo: al llegar no mueve el chat. Un video enseña su primer cuadro y se reproduce al ampliarlo. Si el archivo ya no
 * está, queda su ruta.
 */
function Previa({
  p,
  nombre,
  sessionId,
  sello
}: {
  p: Producido
  /** Cómo se llama: su ruta o, en un video, lo que es. */
  nombre: string
  sessionId: string
  sello: number
}) {
  const t = useTextos('chat')
  const [caja, visto] = useVisto<HTMLDivElement>()
  const [falla, setFalla] = useState(false)
  const [grande, setGrande] = useState(false)
  const src = urlSesion(sessionId, p.ruta, { t: sello })
  const alFallar = () => setFalla(true)
  return (
    <div className="tool-previa" ref={caja}>
      {!falla &&
        (p.tipo === 'audio' ? (
          <audio aria-label={nombre} controls preload="metadata" src={visto ? src : undefined} onError={alFallar} />
        ) : (
          <button
            className="tool-previa-medio"
            title={p.tipo === 'video' ? t.verVideo : t.ampliar}
            aria-label={p.tipo === 'video' ? t.verVideoDe(nombre) : t.ampliarA(nombre)}
            onClick={() => setGrande(true)}
          >
            {visto &&
              (p.tipo === 'video' ? (
                <video muted playsInline preload="metadata" src={src} onError={alFallar} />
              ) : (
                <Recorte src={src} alt="" decoding="async" onError={alFallar} />
              ))}
          </button>
        ))}
      <span className="tool-previa-ruta" title={p.ruta}>
        {nombre}
      </span>
      {grande && !falla && (
        <Ampliada titulo={p.tipo === 'video' ? t.videoAmpliado : undefined} onCerrar={() => setGrande(false)}>
          {p.tipo === 'video' ? (
            // Con `tabIndex`, Tab llega a sus controles desde el botón de cerrar (`capas.ts`).
            <video
              tabIndex={0}
              aria-label={nombre}
              controls
              playsInline
              src={src}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <Recorte src={src} alt="" />
          )}
        </Ampliada>
      )}
    </div>
  )
}

/**
 * Lo que gastó un pedido de Flow ya hecho y con qué cuenta (`hechoDeFlow`). Lo que les quedó a todas va en su título: el
 * chat es angosto, y el nombre del clip es lo que más importa de la fila.
 */
function FlowHecho({ h }: { h: NonNullable<ReturnType<typeof hechoDeFlow>> }) {
  const t = useTextos('chat')
  if (MODELOS_IMAGEN.includes(h.modelo)) return <span className="tool-flow gris">{t.gratis}</span>
  if (!h.creditos)
    return (
      <span className="tool-flow gris" title={t.sinGastarAyuda}>
        {t.sinGastar}
      </span>
    )
  const cuenta = h.cuenta?.replace(/@gmail\.com$/, '')
  const hecho = h.cuenta ? t.conCuenta(h.modelo, h.cuenta) : h.modelo
  const titulo = h.quedan === undefined ? hecho : t.lesQuedaron(hecho, h.quedan)
  return (
    <span className="tool-flow" title={titulo}>
      {t.creditos(h.creditos)}
      {cuenta ? ` · ${cuenta}` : ''}
    </span>
  )
}

/** La imagen que miró el agente, entera y en pequeño; clic la amplía. Si el servidor aún no la sirve, no se ve nada. */
function Mirada({ src, nombre }: { src: string; nombre: string }) {
  const t = useTextos('chat')
  const [grande, setGrande] = useState(false)
  const [falla, setFalla] = useState(false)
  if (falla) return null
  return (
    <>
      <button className="tool-mirada" title={t.ampliar} aria-label={t.ampliarA(nombre)} onClick={() => setGrande(true)}>
        <Recorte src={src} alt="" loading="lazy" onError={() => setFalla(true)} />
      </button>
      {grande && (
        <Ampliada onCerrar={() => setGrande(false)}>
          <Recorte src={src} alt="" />
        </Ampliada>
      )}
    </>
  )
}

function Output({ text }: { text: string }) {
  const t = useTextos('chat')
  const [all, setAll] = useState(false)
  const LIMIT = 6000
  const shown = all || text.length <= LIMIT ? text : text.slice(0, LIMIT)
  return (
    <>
      <pre className="tool-output">{shown}</pre>
      {shown.length < text.length && (
        <button className="link small" onClick={() => setAll(true)}>
          {t.verTodoLargo(compact(text.length))}
        </button>
      )}
    </>
  )
}
