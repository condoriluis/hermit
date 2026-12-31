import { memo, type ReactNode, useEffect, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { AvanceCorto, Card, SessionMeta } from '../../shared/types'
import { enIdioma } from '../../server/textos/index.ts'
import { api } from './api'
import { BorrarChats } from './BorrarChats'
import { threadRef } from './etiquetas'
import { Icon } from './Composer'
import { TituloDeFila, vistaDeVideo, type Vista } from './Barra'
import { Renombrar } from './Renombrar'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import { aProyecto, ElegirProyecto } from './Proyectos'

export type AccionesFila = {
  clic(s: SessionMeta, e: React.MouseEvent): void
  doble(s: SessionMeta, e: React.MouseEvent): void
  menu(s: SessionMeta, e: React.MouseEvent): void
  renombrado(): void
}

/**
 * Un hilo en la barra lateral. Memorizada: lo que cambia en la app (escribir en el compositor, que otro hilo avance) no
 * vuelve a dibujar las otras doscientas. `marcada`: si se está seleccionando, si este va marcado.
 */
export const FilaHilo = memo(function FilaHilo({
  s,
  icono,
  activa,
  marcada,
  plegada,
  avance,
  terminada,
  renombrando,
  acciones
}: {
  s: SessionMeta
  icono: string
  activa: boolean
  marcada?: boolean
  plegada: boolean
  avance?: AvanceCorto
  terminada: boolean
  renombrando: boolean
  acciones: AccionesFila
}) {
  const t = useTextos('marco')
  if (renombrando)
    return (
      <div className="session-row renombrando">
        <span className="session-icon">
          <Icon icon={icono} />
        </span>
        <Renombrar session={s} onListo={acciones.renombrado} />
      </div>
    )
  const vista = vistaDeVideo(s, avance)
  return (
    <button
      className={`session-row ${activa ? 'active' : ''} ${s.archived ? 'archived' : ''} ${marcada ? 'selected' : ''}`}
      title={plegada ? [s.title, vista?.title].filter(Boolean).join('\n') : undefined}
      onClick={(e) => acciones.clic(s, e)}
      onDoubleClick={(e) => acciones.doble(s, e)}
      onContextMenu={(e) => {
        e.preventDefault()
        acciones.menu(s, e)
      }}
    >
      {marcada !== undefined && <span className="check">{marcada ? '✓' : ''}</span>}
      <span className="session-icon">
        <Icon icon={icono} />
      </span>
      <TituloDeFila titulo={s.title} vista={vista} />
      {s.pendiente && <span className="draft-tag">{s.lote?.pausa ? t.enPausa : t.enEspera}</span>}
      {(s.running || !!s.background?.length) && (
        <span className="dot running" title={s.running ? t.trabajando : t.segundoPlano(s.background!.join(', '))} />
      )}
      {terminada && <span className="dot unread" title={t.sinAbrir} />}
      {/* El menú del hilo también con un clic: renombrar, archivar, eliminar… (el clic derecho lo abre igual). */}
      <span
        className="fila-menu"
        role="button"
        title={t.opcionesHilo}
        aria-label={t.opcionesDe(s.title)}
        onClick={(e) => {
          e.stopPropagation()
          acciones.menu(s, e)
        }}
      >
        <Icono de="tres" />
      </span>
    </button>
  )
})

/**
 * El clic derecho sobre un hilo. «Copiar referencia» copia la ruta de su historial: pegada en otro hilo, el agente la
 * lee y tiene el contexto, trabaje donde trabaje. «Renombrar» lo renombra en su fila, como el doble clic.
 */
export function SessionMenu({
  session,
  x,
  y,
  app,
  proyectos,
  onClose,
  onSelect,
  onDeleted,
  onRename
}: {
  session: SessionMeta
  x: number
  y: number
  app: string
  proyectos: string[]
  onClose(): void
  onSelect(): void
  onDeleted(id: string): void
  onRename(): void
}) {
  const { menu: t } = useTextos('marco')
  const base = useTextos('base')
  const [error, setError] = useState('')
  const [borrar, setBorrar] = useState(false)
  // «Mover a un proyecto»: el menú cambia a la lista de carpetas.
  const [aCarpeta, setACarpeta] = useState(false)
  const busy = session.running || !!session.background?.length

  useEffect(() => {
    if (borrar) return // el Escape es del modal
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    addEventListener('blur', onClose)
    return () => {
      removeEventListener('keydown', onKey)
      removeEventListener('blur', onClose)
    }
  }, [onClose, borrar])

  async function run(action: () => Promise<unknown>) {
    try {
      await action()
      onClose()
    } catch (e) {
      setError(mensaje(e))
    }
  }

  // Eliminar pregunta con el mismo modal que eliminar varios; el menú se va mientras tanto.
  if (borrar)
    return (
      <BorrarChats
        hilos={[session]}
        ocupados={session.running || session.background?.length ? 1 : 0}
        onClose={onClose}
        onDeleted={(ids) => {
          onDeleted(ids[0])
          onClose()
        }}
      />
    )

  return (
    <div className="menu-backdrop" onClick={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())}>
      <div
        className="menu"
        style={{
          left: Math.min(x, innerWidth - 230),
          top: Math.max(8, Math.min(y, innerHeight - (aCarpeta ? 110 + 34 * proyectos.length : 240)))
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {aCarpeta ? (
          <ElegirProyecto
            proyectos={proyectos}
            actual={session.proyecto}
            onElegir={(p) => run(() => aProyecto([session.id], p))}
          />
        ) : (
          <>
            <button
              title={t.copiarAyuda}
              onClick={() => run(() => navigator.clipboard.writeText(threadRef(session.title, session.id, app)))}
            >
              {t.copiarReferencia}
            </button>
            <button title={t.renombrarAyuda} onClick={() => run(async () => onRename())}>
              {t.renombrar}
            </button>
            <button title={t.proyectoAyuda} onClick={() => setACarpeta(true)}>
              {session.proyecto ? t.otroProyecto : t.unProyecto}
            </button>
            <button title={t.seleccionarAyuda} onClick={() => run(async () => onSelect())}>
              {t.seleccionar}
            </button>
            <button
              onClick={() => run(() => api(`/api/sessions/${session.id}/archive`, { archived: !session.archived }))}
            >
              {session.archived ? t.desarchivar : t.archivar}
            </button>
            <button
              className="danger"
              disabled={busy}
              title={busy ? t.ocupado : undefined}
              onClick={() => setBorrar(true)}
            >
              {base.eliminar}
            </button>
          </>
        )}
        {error && <div className="bad small menu-error">{error}</div>}
      </div>
    </div>
  )
}

/**
 * La barra de los hilos seleccionados: copiar sus referencias, archivarlos o eliminarlos de una vez. Archivar los desarchiva si ya lo estaban
 * todos. Los que siguen trabajando no se eliminan.
 */
export function SelectBar({
  picked,
  y,
  app,
  proyectos,
  onClose,
  onDeleted
}: {
  picked: SessionMeta[]
  y: number
  app: string
  proyectos: string[]
  onClose(): void
  onDeleted(ids: string[]): void
}) {
  const { seleccion: t, menu } = useTextos('marco')
  const base = useTextos('base')
  const [asking, setAsking] = useState(false)
  const [aCarpeta, setACarpeta] = useState(false)
  // Si todos van en la misma carpeta, se ofrece sacarlos de ella.
  const mismo = new Set(picked.map((s) => s.proyecto)).size === 1 ? picked[0]?.proyecto : undefined
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const allArchived = picked.length > 0 && picked.every((s) => s.archived)
  const free = picked.filter((s) => !s.running && !s.background?.length)
  const busy = picked.length - free.length

  useEffect(() => {
    if (asking) return // el Escape es del modal
    // Con la lista de carpetas abierta, Escape solo la cierra.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (aCarpeta ? setACarpeta(false) : onClose())
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [asking, aCarpeta, onClose])

  async function aCarpetaDe(proyecto: string) {
    try {
      await aProyecto(
        picked.map((s) => s.id),
        proyecto
      )
      onClose()
    } catch (e) {
      setError(mensaje(e))
    }
  }

  async function archive() {
    try {
      await Promise.all(picked.map((s) => api(`/api/sessions/${s.id}/archive`, { archived: !allArchived })))
      onClose()
    } catch (e) {
      setError(mensaje(e))
    }
  }

  // Copia y deja la selección abierta, por si luego quiere archivarlos.
  async function copyRefs() {
    try {
      await navigator.clipboard.writeText(picked.map((s) => threadRef(s.title, s.id, app)).join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch (e) {
      setError(mensaje(e))
    }
  }

  return (
    // Sin pasar de la línea de la cabecera ni del borde de abajo de la ventana.
    <div className="select-bar" style={{ top: Math.min(Math.max(y, 80), innerHeight - 32) }}>
      {error && <span className="bad small select-error">{error}</span>}
      <div className="select-pill">
        <span className="select-count" title={t.cuenta}>
          {picked.length}
        </span>
        <button disabled={!picked.length} title={t.copiarAyuda} onClick={copyRefs}>
          {copied ? t.copiado : t.copiarReferencias}
        </button>
        <button disabled={!picked.length} onClick={archive}>
          {allArchived ? menu.desarchivar : menu.archivar}
        </button>
        <button
          disabled={!picked.length}
          aria-expanded={aCarpeta}
          title={t.proyectoAyuda}
          onClick={() => setACarpeta(!aCarpeta)}
        >
          {t.aProyecto}
        </button>
        <button className="danger" disabled={!free.length} onClick={() => setAsking(true)}>
          {base.eliminar}
        </button>
        <button className="select-close" title={t.dejar} onClick={onClose}>
          ✕
        </button>
      </div>
      {aCarpeta && (
        <div className="menu select-proyecto">
          <ElegirProyecto proyectos={proyectos} actual={mismo} onElegir={aCarpetaDe} />
        </div>
      )}
      {asking && (
        <BorrarChats
          hilos={free}
          ocupados={busy}
          onClose={() => setAsking(false)}
          onDeleted={(ids) => {
            onDeleted(ids)
            onClose()
          }}
        />
      )}
    </div>
  )
}

/**
 * Un botón que le pide algo al servidor. Si falla, lo dice a su lado: antes el clic no hacía nada, y lo típico era que
 * el servidor aún no conociera la ruta («pulsa Reiniciar backend»).
 */
export function Pedir({ ruta, title, children }: { ruta: string; title?: string; children: ReactNode }) {
  const [error, setError] = useState('')
  return (
    <>
      <button
        className="ghost small"
        title={title}
        onClick={() => (setError(''), api(ruta, {}).catch((e) => setError(mensaje(e))))}
      >
        {children}
      </button>
      {error && <span className="bad small">{error}</span>}
    </>
  )
}

/**
 * Los videos de un lote en la barra lateral: una fila con la card y cuántos van, que se abre en los hilos de cada uno.
 * Si el lote está en pausa, «Seguir» lo reanuda sin abrirlo.
 */
export function LoteFila({
  videos,
  card,
  abierto,
  onToggle,
  fila,
  vista
}: {
  videos: SessionMeta[]
  card?: Card
  abierto: boolean
  onToggle(): void
  fila(s: SessionMeta): ReactNode
  vista?: Vista
}) {
  const { lote: t, enPausa } = useTextos('marco')
  const trabajan = videos.filter((s) => s.running || !!s.background?.length).length
  const esperan = videos.filter((s) => s.pendiente).length
  const listos = videos.length - trabajan - esperan
  const pausa = videos.find((s) => s.lote?.pausa)?.lote
  const nombre = t.nombre(videos.length, card?.title ?? '')
  return (
    <div className="lote">
      {/* Un doble clic lo abre o lo cierra una vez, no dos. */}
      <button
        className={`session-row lote-row ${abierto ? 'abierto' : ''}`}
        onClick={(e) => e.detail < 2 && onToggle()}
        title={t.ayuda(nombre, listos, trabajan, esperan)}
      >
        <span className="session-icon">
          <Icon icon={card?.icon ?? '•'} />
        </span>
        <TituloDeFila titulo={nombre} vista={vista} />
        {trabajan > 0 && <span className="dot running" />}
        {/* Cuántos son; mientras falten, cuántos van. */}
        <span className="lote-cuenta">{listos < videos.length ? `${listos}/${videos.length}` : videos.length}</span>
      </button>
      {pausa && (
        <div className="lote-pausa small" title={pausa.pausa && enIdioma(pausa.pausa, pausa.pausaDicho)}>
          <span className="bad">{enPausa}</span>
          <Pedir ruta={`/api/lotes/${pausa.id}/seguir`}>{t.seguir}</Pedir>
        </div>
      )}
      {abierto && <div className="lote-videos">{videos.map(fila)}</div>}
    </div>
  )
}
