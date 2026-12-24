import type { ComponentProps } from 'react'
import type { Card } from '../../shared/types'
import { NewSession } from './AppNuevo'
import { borradores, useBorrador, useOrdenBorradores } from './borradores'
import { Icon } from './Composer'

/**
 * Lo que pinta los borradores (`borradores.ts`): su lista en la barra lateral y el inicio con el suyo. Cada parte oye solo
 * lo que enseña, y `App` no se dibuja con cada tecla.
 */

type AccionesBorrador = {
  cardOf(id: string): Card | undefined
  plegada: boolean
  abrir(id: string): void
  borrar(id: string): void
}

function FilaBorrador({
  id,
  abierto,
  cardOf,
  plegada,
  abrir,
  borrar
}: AccionesBorrador & { id: string; abierto: boolean }) {
  const d = useBorrador(id)
  if (!d) return null
  const titulo = d.text.trim().split('\n')[0] || 'Imagen'
  return (
    <div
      role="button"
      className={`session-row draft-row ${abierto ? 'active' : ''}`}
      title={plegada ? `Borrador: ${titulo}` : undefined}
      onClick={() => abrir(id)}
    >
      <span className="session-icon">
        <Icon icon={cardOf(d.cardId)?.icon ?? '•'} />
      </span>
      <span className="session-title">{titulo}</span>
      {/* Mientras lo editas no es un borrador todavía: la etiqueta sale al irte a otro hilo. */}
      {!abierto && <span className="draft-tag">Borrador</span>}
      <button
        type="button"
        className="draft-x"
        title="Borrar el borrador"
        onClick={(e) => (e.stopPropagation(), borrar(id))}
      >
        ✕
      </button>
    </div>
  )
}

/** Los borradores en la barra lateral. `oculto` es el hilo nuevo que se está escribiendo: sale al dejarlo a medias. */
export function ListaBorradores({
  abierto,
  oculto,
  ...acciones
}: AccionesBorrador & { abierto: string | null; oculto: string | null }) {
  const ids = useOrdenBorradores().filter((id) => id !== oculto)
  if (!ids.length) return null
  return (
    <>
      <div className="barra-seccion">Borradores</div>
      {ids.map((id) => (
        <FilaBorrador key={id} id={id} abierto={id === abierto} {...acciones} />
      ))}
    </>
  )
}

/** El inicio con su borrador: `NewSession` lee el texto en vivo (los enlaces, el formato escrito). */
export function InicioConBorrador({
  id,
  ...props
}: Omit<ComponentProps<typeof NewSession>, 'draft' | 'onDraft'> & { id: string }) {
  const draft = useBorrador(id)
  return <NewSession {...props} draft={draft} onDraft={(d) => borradores.editar(id, d, props.card.id)} />
}
