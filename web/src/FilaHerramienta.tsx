import { useEffect, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { HERRAMIENTA_FLOW, hechoDeFlow, MODELOS_IMAGEN } from '../../shared/flow'
import { api } from './api'
import { compact, finDeRuta, toolSummary, type Item } from './items'

/** Las herramientas que de verdad llegan (14.959 llamadas en los hilos de Hermit). Las demás llevan el engranaje. */
const ICONS: Record<string, string> = {
  Bash: '›_',
  PowerShell: '›_',
  Read: '◔',
  Write: '✎',
  Edit: '✎',
  Grep: '⌕',
  WebSearch: '◍',
  WebFetch: '◍',
  Skill: '✦',
  Agent: '◈',
  SendMessage: '◈',
  TaskStop: '■',
  Monitor: '◉',
  ScheduleWakeup: '◷',
  ToolSearch: '⊕'
}

export function Tool({
  item,
  nested,
  sessionId
}: {
  item: Extract<Item, { kind: 'tool' }>
  nested: string
  sessionId?: string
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
  const { verb, detail } = flow
    ? { verb: MODELOS_IMAGEN.includes(flow.modelo) ? 'Imagen' : 'Video', detail: finDeRuta(flow.archivo) }
    : toolSummary(item.name, item.input)
  const state = !item.done ? 'running' : item.error ? 'error' : 'ok'
  // Las salidas largas no vienen con el hilo: se piden al abrir la fila.
  const [pedida, setPedida] = useState<string>()
  const falta = open && !item.output && !!item.largo && !!sessionId && pedida === undefined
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

  return (
    <div className={`tool ${state} ${nested}`}>
      <button className="tool-row" onClick={() => setOpen(!open)}>
        <span className="tool-icon">{ICONS[item.name] ?? '⚙'}</span>
        <span className="tool-verb">{verb}</span>
        <span className="tool-detail">{detail}</span>
        {flow && <FlowHecho h={flow} />}
        <span className={`dot ${state}`} />
      </button>
      {imagen && <Mirada src={imagen} />}
      {open && (
        <div className="tool-body">
          <pre className="tool-input">
            {typeof item.input === 'string' ? item.input : JSON.stringify(item.input, null, 2)}
          </pre>
          {salida ? <Output text={salida} /> : falta && <pre className="tool-output">Cargando…</pre>}
        </div>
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
function Mirada({ src }: { src: string }) {
  const [grande, setGrande] = useState(false)
  const [falla, setFalla] = useState(false)
  useEffect(() => {
    if (!grande) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setGrande(false)
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [grande])
  if (falla) return null
  return (
    <>
      <button className="tool-mirada" title="Ampliar" onClick={() => setGrande(true)}>
        <img src={src} alt="" loading="lazy" onError={() => setFalla(true)} />
      </button>
      {grande && (
        <div className="lightbox" onClick={() => setGrande(false)}>
          <img src={src} alt="" />
        </div>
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
