import { useEffect, useState, type ReactNode } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { createPortal } from 'react-dom'

/**
 * Un modal que pide confirmación. Escape o un clic fuera lo cierran; Enter pulsa el botón que tiene el foco, que al abrir
 * es el de la acción (con `enfocarCancelar`, el de cancelar: para lo que se abre con una tecla). Si `onConfirm` falla, el error se queda a la vista y el modal sigue abierto. Se pinta en `body`:
 * dentro de otro bloque heredaría sus estilos (en `.pie`, los botones salían grises). `otraAccion` es un segundo botón de
 * acción (eliminar el chat y además sus archivos); mientras una trabaja, no se cierra.
 */
export function Confirm(props: {
  title: string
  /** `grande`: para lo que se ve mejor con más ancho (la vista previa de «Pasar a video»). */
  grande?: boolean
  /** Mientras trabaja, el texto del botón de acción («Renderizando…»); sin él, queda el de `action`. */
  ocupado?: string
  children: ReactNode
  action: string
  danger?: boolean
  enfocarCancelar?: boolean
  /** Una segunda salida, entre «Cancelar» y la acción («Ponerlo en cola» en `AvisoVideos.tsx`). */
  otra?: { texto: string; title?: string; onClick(): void }
  otraAccion?: { etiqueta: string; ejecutar(): Promise<unknown> }
  onConfirm(): Promise<unknown>
  onClose(): void
}) {
  const [cual, setCual] = useState<'main' | 'otra' | null>(null)
  const busy = cual !== null
  const [error, setError] = useState('')

  const otraAccion = props.otraAccion

  async function confirm(clave: 'main' | 'otra', ejecutar: () => Promise<unknown>) {
    if (busy) return
    setCual(clave)
    setError('')
    try {
      await ejecutar()
      props.onClose()
    } catch (e) {
      setError(mensaje(e))
      setCual(null)
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) props.onClose()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  return createPortal(
    <div className="modal-backdrop" onClick={() => !busy && props.onClose()}>
      <div
        className={`modal${props.grande ? ' grande' : ''}`}
        role="dialog"
        aria-modal
        aria-label={props.title}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>{props.title}</h2>
        <div className="modal-body">{props.children}</div>
        {busy && <div className="modal-progreso" />}
        {error && <p className="bad small">{error}</p>}
        <div className="modal-actions">
          <button className="ghost" disabled={busy} onClick={props.onClose} autoFocus={props.enfocarCancelar}>
            Cancelar
          </button>
          {props.otra && (
            <button className="ghost" title={props.otra.title} disabled={busy} onClick={props.otra.onClick}>
              {props.otra.texto}
            </button>
          )}
          <button
            className={props.danger ? 'primary danger' : 'primary'}
            disabled={busy}
            onClick={() => void confirm('main', props.onConfirm)}
            autoFocus={!props.enfocarCancelar}
          >
            {cual === 'main' && <span className="btn-spinner" aria-hidden="true" />}
            {cual === 'main' && props.ocupado ? props.ocupado : props.action}
          </button>
          {otraAccion && (
            <button
              className="primary danger"
              disabled={busy}
              onClick={() => void confirm('otra', otraAccion.ejecutar)}
            >
              {cual === 'otra' && <span className="btn-spinner" aria-hidden="true" />}
              {otraAccion.etiqueta}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
