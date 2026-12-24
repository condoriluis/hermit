import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { abrirCapa, devolverFoco } from './capas'

/**
 * El diálogo de Hermit, uno para todos: el velo, la caja que no se sale de la ventana, el foco dentro y de vuelta al
 * cerrar, y Escape o un clic fuera para cerrarlo (`capas.ts`). Con `pie`, el título y las acciones quedan fijos y lo del
 * medio se desplaza; sin él, el contenido trae su propia disposición y dice qué parte se desplaza (`clase`).
 *
 * El foco va al que tenga `autoFocus` o, si no hay, a la caja. Se pinta en `body`: dentro de otro bloque heredaría sus
 * estilos.
 */
export function Dialogo(props: {
  /** El título, y el nombre del diálogo para quien no ve. */
  titulo: string
  clase?: string
  pie?: ReactNode
  /** Entre el contenido y las acciones, siempre a la vista: un error, una barra de progreso. */
  aviso?: ReactNode
  /** Mientras trabaja no se cierra. */
  ocupado?: boolean
  /** Las teclas propias de lo que lleva dentro. Las de la app no corren con un diálogo abierto (`capas.ts`). */
  onTecla?(e: KeyboardEvent): void
  onCerrar(): void
  children: ReactNode
}) {
  const { titulo, pie, ocupado } = props
  const fondo = useRef<HTMLDivElement>(null)
  const caja = useRef<HTMLDivElement>(null)
  // Al pintar por primera vez el foco aún lo tiene quien lo abrió: `autoFocus` se lo quita antes de los efectos.
  const [quien] = useState(() =>
    document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null
  )
  // Un clic que empieza dentro (seleccionar un texto) y acaba en el velo no cierra.
  const desdeFuera = useRef(false)

  const cerrar = () => void (!ocupado && props.onCerrar())
  const ultimo = useRef(cerrar)
  useLayoutEffect(() => {
    ultimo.current = cerrar
  })

  useLayoutEffect(() => {
    if (!fondo.current) return
    const quitar = abrirCapa({ fondo: fondo.current, escape: () => ultimo.current() })
    if (!fondo.current.contains(document.activeElement)) caja.current?.focus()
    return () => {
      quitar()
      devolverFoco(quien)
    }
  }, [quien])

  // Al trabajar se apagan los botones, y con el suyo se perdería el foco: lo guarda la caja, y vuelve si sigue abierto.
  const antes = useRef<Element | null>(null)
  useLayoutEffect(() => {
    if (ocupado) {
      antes.current = document.activeElement
      caja.current?.focus()
    } else if (antes.current instanceof HTMLElement) {
      antes.current.focus()
      antes.current = null
    }
  }, [ocupado])

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: el velo; con el teclado se cierra con Escape (`capas.ts`)
    // biome-ignore lint/a11y/useKeyWithClickEvents: lo mismo
    <div
      ref={fondo}
      className="modal-backdrop"
      onPointerDown={(e) => {
        desdeFuera.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (desdeFuera.current && e.target === e.currentTarget) cerrar()
      }}
    >
      <div
        ref={caja}
        className={`modal ${props.clase ?? ''}`}
        role="dialog"
        aria-modal
        aria-label={titulo}
        tabIndex={-1}
        onKeyDown={props.onTecla}
      >
        {pie ? (
          <>
            <h2>{titulo}</h2>
            <div className="modal-body">{props.children}</div>
            {props.aviso}
            <div className="modal-actions">{pie}</div>
          </>
        ) : (
          props.children
        )}
      </div>
    </div>,
    document.body
  )
}
