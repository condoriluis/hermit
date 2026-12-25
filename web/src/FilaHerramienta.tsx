import { useEffect, useMemo, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { HERRAMIENTA_FLOW, hechoDeFlow, MODELOS_IMAGEN } from '../../shared/flow'
import { api } from './api'
import { urlSesion } from './archivos'
import { archivosProducidos, camposDe, lineaDeError, textoDeSalida, type Producido } from './fila-herramienta'
import { Icono, type NombreIcono } from './Iconos'
import { Ampliada } from './Images'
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

/** Lo que dice el punto de la fila a quien no ve su color. De una que acabó bien, nada. */
const ESTADO: Record<string, string | undefined> = { running: 'En marcha', error: 'Falló' }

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
  carpeta = ''
}: {
  item: Extract<Item, { kind: 'tool' }>
  nested: string
  sessionId?: string
  carpeta?: string
}) {
  const [open, setOpen] = useState(false)
  // Una imagen que el agente lee (una captura, un recorte, una hoja de cuadros) se ve aquí: es lo que está mirando.
  const ruta = item.name === 'Read' && typeof item.input?.file_path === 'string' ? (item.input.file_path as string) : ''
  const imagen =
    sessionId && /\.(png|jpe?g|gif|webp)$/i.test(ruta)
      ? `/api/sessions/${sessionId}/imagen?ruta=${encodeURIComponent(ruta)}`
      : ''
  const flow = HERRAMIENTA_FLOW.test(item.name) && item.output ? hechoDeFlow(item.output) : null
  // Un pedido que tardó sale hecho en su `estado_flow`: esa fila dice qué clip fue, no el id con que se esperó.
  const { verb, detail, corto } = flow
    ? { verb: MODELOS_IMAGEN.includes(flow.modelo) ? 'Imagen' : 'Video', detail: finDeRuta(flow.archivo), corto: '' }
    : toolSummary(item.name, item.input)
  const state = !item.done ? 'running' : item.error ? 'error' : 'ok'
  // Las salidas largas no vienen con el hilo: se piden al abrir la fila. La de una que falló, al verla: dice en qué.
  const [pedida, setPedida] = useState<string>()
  const [fila, vista] = useVisto<HTMLDivElement>(state === 'error' && !item.output && !!item.largo)
  const falta = (open || vista) && !item.output && !!item.largo && !!sessionId && pedida === undefined
  useEffect(() => {
    if (!falta) return
    let vivo = true
    api<{ output: string }>(`/api/sessions/${sessionId}/salida?tool=${encodeURIComponent(item.id)}`).then(
      (r) => vivo && setPedida(r.output),
      (e) => vivo && setPedida(`No se pudo leer la salida: ${mensaje(e)}`)
    )
    return () => void (vivo = false)
  }, [falta, sessionId, item.id])
  const salida = item.output || pedida
  const fallo = useMemo(() => (state === 'error' && salida ? lineaDeError(salida) : ''), [state, salida])
  const producidos = useMemo(() => archivosProducidos(item, carpeta), [item, carpeta])

  return (
    <div className={`tool ${state} ${nested}`} ref={fila}>
      <button className="tool-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="tool-icon">
          <Icono de={ICONOS[item.name] ?? 'ajustes'} />
        </span>
        <span className="tool-verb">{verb}</span>
        <span className="tool-detail" title={detail}>
          {corto || detail}
        </span>
        {flow && <FlowHecho h={flow} />}
        <span className={`dot ${state}`} {...(ESTADO[state] && { role: 'img', 'aria-label': ESTADO[state] })} />
      </button>
      {imagen && <Mirada src={imagen} nombre={finDeRuta(ruta)} />}
      {fallo && <div className="tool-fallo">{fallo}</div>}
      {sessionId && producidos.map((p) => <Previa key={p.ruta} p={p} sessionId={sessionId} t={sello(item.id)} />)}
      {open && (
        <div className="tool-body">
          <Pedido name={item.name} input={item.input} carpeta={carpeta} />
          {salida ? <Output text={textoDeSalida(salida)} /> : falta && <pre className="tool-output">Cargando…</pre>}
        </div>
      )}
    </div>
  )
}

/** Lo que se le pidió a la herramienta: sus campos con etiqueta y, tras «Ver todo», tal como se mandó. */
function Pedido({ name, input, carpeta }: { name: string; input: unknown; carpeta: string }) {
  const [todo, setTodo] = useState(false)
  const campos = useMemo(() => camposDe(name, input, carpeta), [name, input, carpeta])
  if (typeof input === 'string') return input ? <pre className="tool-input">{input}</pre> : null
  if (!input || !Object.keys(input).length) return null
  return (
    <>
      {campos.length > 0 && (
        <dl className="tool-campos">
          {campos.map((c, i) => (
            <div key={i}>
              <dt>{c.etiqueta}</dt>
              <dd>{c.valor}</dd>
            </div>
          ))}
        </dl>
      )}
      <button className="link small tool-todo" aria-expanded={todo} onClick={() => setTodo(!todo)}>
        {todo ? 'Ver menos' : 'Ver todo'}
      </button>
      {todo && <pre className="tool-input">{JSON.stringify(input, null, 2)}</pre>}
    </>
  )
}

/**
 * El sello de la URL de un archivo (`&t=`). El servidor los deja guardar para siempre y la herramienta no dice su fecha:
 * con uno por herramienta, la que rehace un archivo no enseña el de antes.
 */
const sello = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)

/**
 * Una imagen, un video o un audio que dejó la herramienta, en pequeño. No se pide hasta que se ve, y su sitio ya mide lo
 * mismo: al llegar no mueve el chat. Un video enseña su primer cuadro y se reproduce al ampliarlo. Si el archivo ya no
 * está, queda su ruta.
 */
function Previa({ p, sessionId, t }: { p: Producido; sessionId: string; t: number }) {
  const [caja, visto] = useVisto<HTMLDivElement>()
  const [falla, setFalla] = useState(false)
  const [grande, setGrande] = useState(false)
  const src = urlSesion(sessionId, p.ruta, { t })
  const alFallar = () => setFalla(true)
  return (
    <div className="tool-previa" ref={caja}>
      {!falla &&
        (p.tipo === 'audio' ? (
          <audio aria-label={p.ruta} controls preload="metadata" src={visto ? src : undefined} onError={alFallar} />
        ) : (
          <button
            className="tool-previa-medio"
            title={p.tipo === 'video' ? 'Ver el video' : 'Ampliar'}
            aria-label={`${p.tipo === 'video' ? 'Ver el video' : 'Ampliar'} ${p.ruta}`}
            onClick={() => setGrande(true)}
          >
            {visto &&
              (p.tipo === 'video' ? (
                <video muted playsInline preload="metadata" src={src} onError={alFallar} />
              ) : (
                <img src={src} alt="" decoding="async" onError={alFallar} />
              ))}
          </button>
        ))}
      <span className="tool-previa-ruta" title={p.ruta}>
        {p.ruta}
      </span>
      {grande && !falla && (
        <Ampliada titulo={p.tipo === 'video' ? 'Video ampliado' : undefined} onCerrar={() => setGrande(false)}>
          {p.tipo === 'video' ? (
            // Con `tabIndex`, Tab llega a sus controles desde el botón de cerrar (`capas.ts`).
            <video
              tabIndex={0}
              aria-label={p.ruta}
              controls
              playsInline
              src={src}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <img src={src} alt="" />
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
  if (MODELOS_IMAGEN.includes(h.modelo)) return <span className="tool-flow gris">gratis</span>
  if (!h.creditos)
    return (
      <span className="tool-flow gris" title="No cambió nada desde la última vez: no se volvió a pedir">
        sin gastar
      </span>
    )
  const cuenta = h.cuenta?.replace(/@gmail\.com$/, '')
  const titulo = `${h.modelo}${h.cuenta ? `, con ${h.cuenta}` : ''}${h.quedan === undefined ? '' : `. Les quedaron ${h.quedan} créditos a tus cuentas`}`
  return (
    <span className="tool-flow" title={titulo}>
      {h.creditos} créditos{cuenta ? ` · ${cuenta}` : ''}
    </span>
  )
}

/** La imagen que miró el agente, entera y en pequeño; clic la amplía. Si el servidor aún no la sirve, no se ve nada. */
function Mirada({ src, nombre }: { src: string; nombre: string }) {
  const [grande, setGrande] = useState(false)
  const [falla, setFalla] = useState(false)
  if (falla) return null
  return (
    <>
      <button className="tool-mirada" title="Ampliar" aria-label={`Ampliar ${nombre}`} onClick={() => setGrande(true)}>
        <img src={src} alt="" loading="lazy" onError={() => setFalla(true)} />
      </button>
      {grande && (
        <Ampliada onCerrar={() => setGrande(false)}>
          <img src={src} alt="" />
        </Ampliada>
      )}
    </>
  )
}

function Output({ text }: { text: string }) {
  const [all, setAll] = useState(false)
  const LIMIT = 6000
  const shown = all || text.length <= LIMIT ? text : text.slice(0, LIMIT)
  return (
    <>
      <pre className="tool-output">{shown}</pre>
      {shown.length < text.length && (
        <button className="link small" onClick={() => setAll(true)}>
          Ver todo ({compact(text.length)} caracteres)
        </button>
      )}
    </>
  )
}
