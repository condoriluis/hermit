import { useEffect, useRef, useState } from 'react'
import type { Resumen } from './eventos'
import { gastoDelHilo } from './gasto-del-hilo'

/**
 * El tiempo, el costo y los tokens del hilo, en su cabecera. Si caben van sueltos; si no, en un botón con el costo que
 * abre los demás, y el sitio es para el título. Cuál de los dos se ve lo decide el ancho de la cabecera (Hilo.css).
 */
export function GastoDelHilo({ totals }: { totals: Resumen }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLSpanElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: Event) => !caja.current?.contains(e.target as Node) && setAbierto(false)
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setAbierto(false)
      boton.current?.focus()
    }
    // Si la cabecera se ensancha, el botón deja de estar: su menú no se queda abierto a escondidas.
    const mide = new ResizeObserver(() => !boton.current?.offsetWidth && setAbierto(false))
    if (boton.current) mide.observe(boton.current)
    addEventListener('pointerdown', fuera)
    addEventListener('focusin', fuera)
    addEventListener('keydown', escape)
    return () => {
      mide.disconnect()
      removeEventListener('pointerdown', fuera)
      removeEventListener('focusin', fuera)
      removeEventListener('keydown', escape)
    }
  }, [abierto])
  const datos = gastoDelHilo(totals)
  const delBoton = datos.find((d) => d.enBoton)
  if (!delBoton) return null
  return (
    <>
      {datos.map((d) => (
        <span key={d.nombre} className="muted small gasto-suelto" title={d.nota}>
          {d.suelto ?? d.valor}
        </span>
      ))}
      <span ref={caja} className={`picker gasto-junto${abierto ? ' open' : ''}`}>
        <button
          type="button"
          ref={boton}
          className="picker-trigger"
          aria-expanded={abierto}
          aria-label={`Tiempo, costo y tokens. ${delBoton.nombre}: ${delBoton.valor}`}
          onClick={() => setAbierto(!abierto)}
        >
          {delBoton.valor}
        </button>
        {abierto && (
          <span className="picker-menu down gasto-menu" role="dialog" aria-label="Tiempo, costo y tokens">
            {datos.map((d) => (
              <span key={d.nombre} className="gasto-dato">
                <span className="muted">{d.nombre}</span>
                <span>{d.valor}</span>
                {d.nota && <span className="context-nota">{d.nota}</span>}
              </span>
            ))}
          </span>
        )}
      </span>
    </>
  )
}
