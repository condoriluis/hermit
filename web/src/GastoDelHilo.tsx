import { useEffect, useRef, useState } from 'react'
import type { Resumen } from './eventos'
import { gastoDelHilo } from './gasto-del-hilo'
import { useTextos } from './idioma'
import { useMenuFlotante } from './menu-flotante'

/**
 * El tiempo, el costo y los tokens del hilo, en su cabecera. Si caben van sueltos; si no, en un botón con el costo que
 * abre los demás, y el sitio es para el título. Cuál de los dos se ve lo decide el ancho de la cabecera (Hilo.css).
 */
export function GastoDelHilo({ totals }: { totals: Resumen }) {
  const t = useTextos('composer').gasto
  const [abierto, setAbierto] = useState(false)
  const boton = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLSpanElement>(null)
  const { estilo, abajo } = useMenuFlotante({
    abierto,
    ancla: boton,
    menu,
    cerrar: () => setAbierto(false),
    ancho: 240,
    abajo: true,
    derecha: true
  })
  // Si la cabecera se ensancha, el botón deja de estar: su menú no se queda abierto, suelto.
  useEffect(() => {
    if (!abierto || !boton.current) return
    const mide = new ResizeObserver(() => !boton.current?.offsetWidth && setAbierto(false))
    mide.observe(boton.current)
    return () => mide.disconnect()
  }, [abierto])
  const datos = gastoDelHilo(totals)
  const delBoton = datos.find((d) => d.enBoton)
  if (!delBoton) return null
  return (
    <>
      {datos.map((d) => (
        <span key={d.id} className="muted small gasto-suelto" title={d.nota}>
          {d.suelto ?? d.valor}
        </span>
      ))}
      <span className={`picker gasto-junto${abierto ? ' open' : ''}`}>
        <button
          type="button"
          ref={boton}
          className="picker-trigger"
          aria-expanded={abierto}
          aria-label={t.boton(delBoton.nombre, delBoton.valor)}
          onClick={() => setAbierto(!abierto)}
        >
          {delBoton.valor}
        </button>
        {abierto && (
          <span
            ref={menu}
            popover="manual"
            className={`picker-menu picker-flotante gasto-menu${abajo ? ' down' : ''}`}
            style={estilo}
            role="dialog"
            aria-label={t.todo}
          >
            {datos.map((d) => (
              <span key={d.id} className="gasto-dato">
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
