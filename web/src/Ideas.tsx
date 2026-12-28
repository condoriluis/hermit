import { useEffect, useMemo, useRef, useState } from 'react'
import { alPerfil, esVertical, NICHOS } from '../../shared/ideas'
import type { Canal, CanalCompleto, Card, Model, SessionMeta } from '../../shared/types'
import { api } from './api'
import type { Choice } from './Composer'
import { Confirm } from './Confirm'
import { Icono } from './Iconos'
import { Logo } from './Logos'
import { CanalForm, Pasos, Perfil, TusVideos } from './IdeasCanal'
import { Investigacion } from './IdeasInvestigacion'
import { Nichos } from './IdeasNichos'
import { Propuestas } from './IdeasPropuestas'
import { escuchar, type Senales } from './senales'
import './Ideas.css'

/**
 * La sección Ideas (`server/ideas/`): un canal, la investigación de su nicho en vivo y las ideas que propone el agente con su
 * evidencia. Todo lo que pasa se ve aquí: cada paso de la investigación, lo que el agente va escribiendo y en qué hilo.
 */

/** El modelo para los hilos de la sección: el último que elegiste, o el primero del catálogo. */
function eleccion(models: Model[]): Choice | undefined {
  try {
    const c = JSON.parse(localStorage.getItem('choice') ?? 'null') as Choice | null
    if (c && models.some((m) => m.id === c.model)) return { model: c.model, effort: c.effort }
  } catch {}
  const m = models[0]
  return m && { model: m.id, effort: m.defaultEffort }
}

/** Los dos tipos de canal, siempre a la vista: cada uno con sus canales y su «+». */
const FORMATOS = [
  { vertical: true, nombre: 'TikTok, Reels y Shorts', logos: ['tiktok', 'instagram', 'youtube'] },
  { vertical: false, nombre: 'YouTube, videos largos', logos: ['youtube'] }
]

export function Ideas(props: {
  canalId?: string
  cards: Card[]
  models: Model[]
  sessions: SessionMeta[]
  onCanal(id: string | undefined): void
  onHilo(id: string): void
  onBorrador(cardId: string, texto: string): void
}) {
  const [canales, setCanales] = useState<Canal[] | null>(null)
  const [trabajando, setTrabajando] = useState<string[]>([])
  // El tipo del canal que se está creando.
  const [nuevo, setNuevo] = useState<(typeof FORMATOS)[number] | null>(null)
  const [error, setError] = useState('')

  const leerLista = () =>
    api<{ canales: Canal[]; trabajando: string[] }>('/api/ideas').then(
      (r) => (setCanales(r.canales), setTrabajando(r.trabajando)),
      (e) => setError(e.message)
    )
  useEffect(() => void leerLista(), [])

  // Qué canal está investigando, para el punto de la pestaña aunque estés en otro. Un archivo que cambia (la entrevista
  // le pone nombre al canal) vuelve a leer la lista.
  useEffect(() => {
    const on = ({ trabajo: t }: Senales['ideas']) => {
      if (t)
        setTrabajando((ids) =>
          t.estado === 'trabajando' ? [...new Set([...ids, t.canalId])] : ids.filter((i) => i !== t.canalId)
        )
      else leerLista()
    }
    return escuchar('ideas', on)
  }, [])

  /** La entrevista: el agente pregunta en un hilo lo que no sabes poner, y lo va guardando en el canal. */
  async function entrevistar(canalId: string, campo?: string) {
    const elegido = eleccion(props.models)
    if (!elegido) return setError('No hay ningún modelo disponible: conecta un agente en Opciones.')
    setError('')
    try {
      const r = await api<{ canalId: string; sesion: SessionMeta }>('/api/ideas/entrevista', {
        canalId,
        campo,
        ...elegido
      })
      setNuevo(null)
      leerLista()
      props.onCanal(r.canalId)
      props.onHilo(r.sesion.id)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const actual = canales?.find((c) => c.id === props.canalId) ?? (props.canalId ? undefined : canales?.[0])
  const buscando = !nuevo && props.canalId === NICHOS
  const creando = !buscando && (!!nuevo || canales?.length === 0)
  const vertical = creando ? !!nuevo?.vertical : esVertical(actual)

  return (
    <div className="ideas">
      {/* La página scrollea a todo lo ancho (la barra en el borde); el contenido va centrado con tope. */}
      <div className="ideas-dentro">
        <header className="galeria-head ideas-head">
          <div>
            <h1>Ideas</h1>
            {buscando ? (
              <p className="muted">
                Para cuando no sabes de qué hacer videos: contesta unas preguntas, compara varios nichos con cifras
                reales de las redes y convierte uno en tu canal.
              </p>
            ) : vertical ? (
              <p className="muted">
                Qué video vertical hacer para TikTok, Instagram y YouTube Shorts, con evidencia: qué temas pide tu
                público, cómo abrir el video y con qué estilo de Hermit hacerlo, con el riesgo dicho claro.
              </p>
            ) : (
              <p className="muted">
                Qué video largo hacer para YouTube, con evidencia: qué temas pide tu público, con qué título y
                miniatura, y cómo abrirlo, con el riesgo dicho claro.
              </p>
            )}
          </div>
        </header>
        {canales && (
          <nav className="ideas-canales">
            {FORMATOS.map((f) => (
              <div key={f.nombre} role="group" aria-label={f.nombre} className="ideas-formato">
                <span className="ideas-formato-nombre">
                  {f.logos.map((l) => (
                    <Logo key={l} de={l} chico />
                  ))}
                  {f.nombre}
                </span>
                {canales
                  .filter((c) => esVertical(c) === f.vertical)
                  .map((c) => (
                    <button
                      key={c.id}
                      className={`ideas-canal ${!creando && actual?.id === c.id ? 'on' : ''}`}
                      onClick={() => {
                        setNuevo(null)
                        props.onCanal(c.id)
                      }}
                    >
                      {c.nombre}
                      {trabajando.includes(c.id) && <span className="dot running" title="Investigando" />}
                    </button>
                  ))}
                <button
                  className={`ideas-canal mas ${creando && vertical === f.vertical ? 'on' : ''}`}
                  onClick={() => setNuevo(f)}
                >
                  + Canal
                </button>
              </div>
            ))}
            <button
              className={`ideas-canal nicho-buscar ${buscando ? 'on' : ''}`}
              aria-current={buscando ? 'page' : undefined}
              onClick={() => (setNuevo(null), props.onCanal(NICHOS))}
            >
              <Icono de="buscar" /> Buscar un nicho
              {trabajando.includes(NICHOS) && <span className="dot running" title="Midiendo" />}
            </button>
          </nav>
        )}
        {error && <p className="bad small">{error}</p>}
        {canales && creando && (
          <div className="entrevista-invita">
            <div>
              <strong>¿No sabes de qué hacer videos?</strong>
              <span className="muted small">
                Contesta cinco preguntas y compara varios nichos medidos en las redes. El que elijas se vuelve tu canal.
              </span>
            </div>
            <button className="btn-card sugerido" onClick={() => (setNuevo(null), props.onCanal(NICHOS))}>
              <Icono de="buscar" /> Buscar un nicho
            </button>
          </div>
        )}
        {canales && buscando ? (
          <Nichos
            cards={props.cards}
            sessions={props.sessions}
            elegir={eleccion(props.models)}
            onCanal={props.onCanal}
            onHilo={props.onHilo}
            onCambio={leerLista}
          />
        ) : canales && creando ? (
          <CanalForm
            vertical={vertical}
            primero={!canales.length}
            canales={canales}
            onCancel={canales.length ? () => setNuevo(null) : undefined}
            onGuardado={(c) => {
              setNuevo(null)
              leerLista()
              props.onCanal(c.id)
            }}
            onEntrevista={entrevistar}
          />
        ) : actual ? (
          <CanalVista
            key={actual.id}
            id={actual.id}
            {...props}
            onCambio={leerLista}
            onBorrado={() => (leerLista(), props.onCanal(undefined))}
            onEntrevista={entrevistar}
          />
        ) : (
          canales && <p className="muted">No existe ese canal.</p>
        )}
      </div>
    </div>
  )
}

function CanalVista(props: {
  id: string
  cards: Card[]
  models: Model[]
  sessions: SessionMeta[]
  onHilo(id: string): void
  onBorrador(cardId: string, texto: string): void
  onCambio(): void
  onBorrado(): void
  onEntrevista(canalId: string, campo?: string): Promise<void>
}) {
  const { id } = props
  const [d, setD] = useState<CanalCompleto | null>(null)
  const [editando, setEditando] = useState(false)
  const [borrar, setBorrar] = useState(false)
  const [error, setError] = useState('')
  // La búsqueda que se está mirando: una ficha del perfil o una fila de Búsquedas filtra los outliers a lo que trajo.
  const [filtro, setFiltro] = useState<string | null>(null)

  const leer = () => api<CanalCompleto>(`/api/ideas/${id}`).then(setD, (e) => setError(e.message))
  useEffect(() => void leer(), [id])

  // En vivo: cada paso de la investigación llega por el WebSocket; las tablas se vuelven a leer cada pocos segundos
  // mientras crecen. Lo que escribe el agente avisa al cambiar un archivo.
  const ultima = useRef(0)
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    const on = (p: Senales['ideas']) => {
      if (p.canalId !== id) return
      if (!p.trabajo) return void leer()
      setD((x) => x && { ...x, trabajo: p.trabajo! })
      const falta = 3000 - (Date.now() - ultima.current)
      clearTimeout(espera.current)
      espera.current = setTimeout(
        () => ((ultima.current = Date.now()), leer()),
        p.trabajo.estado === 'trabajando' ? Math.max(0, falta) : 0
      )
    }
    const dejar = escuchar('ideas', on)
    return () => (dejar(), clearTimeout(espera.current))
  }, [id])

  // El hilo que propone: al terminar su turno se vuelve a leer todo.
  const hiloVivo = props.sessions.find((s) => s.id === d?.hilo?.id)
  const corriendo = !!hiloVivo && (hiloVivo.running || !!hiloVivo.background?.length)
  useEffect(() => {
    if (d?.hilo) leer()
  }, [corriendo])

  // La entrevista: el agente pregunta y espera tu respuesta en su hilo; lo que contestas aparece en el perfil.
  const entrevistaViva = props.sessions.find((s) => s.id === d?.entrevista?.id)
  const preguntando = !!entrevistaViva && (entrevistaViva.running || !!entrevistaViva.background?.length)

  // Lo que se cuenta y se enseña es lo que trajo el perfil de hoy. La evidencia de una idea se busca en toda la
  // investigación: el agente pudo citar algo de antes.
  const vista = useMemo(() => (d?.investigacion ? alPerfil(d.investigacion, d.canal) : null), [d])

  if (!d) return error ? <p className="bad small">{error}</p> : <p className="muted">Cargando…</p>
  const t = d.trabajo
  const investigando = t?.estado === 'trabajando'
  const elegir = eleccion(props.models)
  const c = d.canal
  const completo = !!c.publico && !!c.meta && c.semillas.length >= 5 && c.vecinos.length > 0

  return (
    <>
      {d.entrevista && (
        <div className={`entrevista-barra ${preguntando ? 'trabajando' : completo ? 'lista' : 'espera'}`}>
          {preguntando ? <span className="spinner" /> : <Icono de="hilo" />}
          <span>
            <strong>Entrevista del canal</strong> ·{' '}
            {preguntando
              ? `El agente está pensando la siguiente pregunta o probando frases en ${esVertical(c) ? 'las redes' : 'YouTube'}…`
              : completo
                ? 'El perfil ya está completo: puedes investigar.'
                : 'El agente espera tu respuesta en su hilo.'}
          </span>
          <span className="spacer" />
          <button className="ghost small" onClick={() => props.onHilo(d.entrevista!.id)}>
            {completo && !preguntando ? 'Ver la entrevista →' : 'Contestar →'}
          </button>
        </div>
      )}
      {editando ? (
        <CanalForm
          canal={d.canal}
          onCancel={() => setEditando(false)}
          onGuardado={() => (setEditando(false), leer(), props.onCambio())}
          onEntrevista={(canalId, campo) => (setEditando(false), props.onEntrevista(canalId, campo))}
        />
      ) : (
        <Perfil
          d={d}
          vista={vista}
          filtro={filtro}
          onFiltro={setFiltro}
          onEditar={() => setEditando(true)}
          onBorrar={() => setBorrar(true)}
          onPreguntar={(campo) => props.onEntrevista(id, campo)}
        />
      )}
      {d.rendimiento !== undefined && (
        <TusVideos d={d} elegir={elegir} sessions={props.sessions} onHilo={props.onHilo} onCambio={leer} />
      )}
      <Pasos d={d} corriendo={corriendo} />
      <Investigacion d={d} vista={vista} onCambio={leer} filtro={filtro} onFiltro={setFiltro} />
      {d.investigacion?.videos.length ? (
        <Propuestas
          d={d}
          corriendo={corriendo}
          investigando={investigando}
          elegir={elegir}
          cards={props.cards}
          onHilo={props.onHilo}
          onBorrador={props.onBorrador}
          onCambio={leer}
        />
      ) : null}
      {borrar && (
        <Confirm
          title={`¿Borrar «${d.canal.nombre}»?`}
          action="Borrar"
          danger
          onClose={() => setBorrar(false)}
          onConfirm={() => api(`/api/ideas/${id}/borrar`, {}).then(props.onBorrado)}
        >
          Se borra su carpeta, con la investigación y las ideas. Sus hilos se quedan en la barra lateral.
        </Confirm>
      )}
    </>
  )
}
