import { type ComponentProps, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Card } from '../../shared/types'
import { NewSession } from './AppNuevo'
import { borradores, useBorrador, useCampo, useOrdenBorradores } from './borradores'
import { Icon } from './Composer'
import { useTextos } from './idioma'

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
  const t = useTextos('marco')
  const d = useBorrador(id)
  if (!d) return null
  const titulo = d.text.trim().split('\n')[0] || t.imagen
  return (
    <div
      role="button"
      className={`session-row draft-row ${abierto ? 'active' : ''}`}
      title={plegada ? t.borradorDe(titulo) : undefined}
      onClick={() => abrir(id)}
    >
      <span className="session-icon">
        <Icon icon={cardOf(d.cardId)?.icon ?? '•'} />
      </span>
      <span className="session-title">{titulo}</span>
      {/* Mientras lo editas no es un borrador todavía: la etiqueta sale al irte a otro hilo. */}
      {!abierto && <span className="draft-tag">{t.borrador}</span>}
      <button
        type="button"
        className="draft-x"
        title={t.borrarBorrador}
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
  const t = useTextos('marco')
  const ids = useOrdenBorradores().filter((id) => id !== oculto)
  if (!ids.length) return null
  return (
    <>
      <div className="barra-seccion">{t.borradores}</div>
      {ids.map((id) => (
        <FilaBorrador key={id} id={id} abierto={id === abierto} {...acciones} />
      ))}
    </>
  )
}

/** El campo de `Composer.tsx`: en el inicio solo hay uno. */
const CAMPO = '.field[contenteditable]'

/**
 * El inicio con su borrador: `NewSession` lee el texto en vivo (los enlaces, el formato escrito). Si se siguió escribiendo en
 * otra ventana, al volver a esta el inicio se abre de nuevo con lo último: seguir desde lo viejo lo borraría.
 */
export function InicioConBorrador({
  id,
  ...props
}: Omit<ComponentProps<typeof NewSession>, 'draft' | 'onDraft'> & { id: string }) {
  const draft = useCampo(id)
  const [vez, setVez] = useState(0)
  const enfocar = useRef(false)
  useLayoutEffect(() => borradores.abrir(id), [id])
  useEffect(() => {
    const alVolver = () => {
      const enElCampo = !!document.activeElement?.matches(CAMPO)
      if (!borradores.traerAlCampo(id)) return
      enfocar.current = enElCampo
      setVez((n) => n + 1)
    }
    addEventListener('focus', alVolver)
    return () => removeEventListener('focus', alVolver)
  }, [id])
  // El campo es otro: si el cursor estaba en él, sigue en él, al final.
  useEffect(() => {
    const el = enfocar.current && document.querySelector<HTMLElement>(CAMPO)
    enfocar.current = false
    if (!el) return
    el.focus()
    getSelection()?.selectAllChildren(el)
    getSelection()?.collapseToEnd()
  })
  return <NewSession key={vez} {...props} draft={draft} onDraft={(d) => borradores.editar(id, d, props.card.id)} />
}
