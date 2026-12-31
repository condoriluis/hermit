import { useEffect, useState } from 'react'
import { mmss } from '../../shared/formato'

/**
 * El segundo bajo el puntero en la línea de tiempo, fuera del estado de React como el `Reloj` del monitor: cambia en cada
 * movimiento del ratón y solo lo leen la línea fantasma y la guía del snap, que se pintan por su cuenta sin renderizar
 * `LineaDeTiempo`. (El fantasma de un audio que se arrastra a otra fila es otra cosa: lo dibuja su pista.)
 */
export type Puntero = {
  /** Dónde va la línea fantasma; `null`, el puntero no está en la línea de tiempo. */
  t(): number | null
  /** El punto al que se pegó, si se pegó a uno. */
  snap(): number | null
  poner(t: number | null, snap: number | null): void
  oir(f: () => void): () => void
}
export function crearPuntero(): Puntero {
  let t: number | null = null
  let snap: number | null = null
  const oyentes = new Set<() => void>()
  return {
    t: () => t,
    snap: () => snap,
    poner(nuevo, nuevoSnap) {
      if (nuevo === t && nuevoSnap === snap) return
      t = nuevo
      snap = nuevoSnap
      for (const f of oyentes) f()
    },
    oir(f) {
      oyentes.add(f)
      return () => void oyentes.delete(f)
    }
  }
}

/**
 * Un valor del puntero, al día. Con estado y no con `useSyncExternalStore` (`useTiempo`), que pinta en cada aviso: en una
 * computadora lenta llegan varios movimientos por cuadro, y así React los junta en uno. Pintarlos todos la bajaba de 10 a
 * 6 cuadros por segundo.
 */
function usePuntero(puntero: Puntero, de: 't' | 'snap') {
  const [v, setV] = useState(puntero[de])
  useEffect(() => {
    const mirar = () => setV(puntero[de]())
    mirar()
    return puntero.oir(mirar)
  }, [puntero, de])
  return v
}

/** La línea fina que sigue al puntero, con su segundo. */
export function LineaFantasma({ puntero, porSeg }: { puntero: Puntero; porSeg: number }) {
  const t = usePuntero(puntero, 't')
  if (t === null) return null
  return (
    <div className="linea-fantasma" style={{ left: t * porSeg }}>
      <span className="mono">{mmss(t, true)}</span>
    </div>
  )
}

/** La guía del snap: la de lo que se recorta o se arrastra (`gesto`) manda sobre la del puntero. */
export function GuiaSnap({ puntero, porSeg, gesto }: { puntero: Puntero; porSeg: number; gesto?: number | null }) {
  const delPuntero = usePuntero(puntero, 'snap')
  const t = gesto ?? delPuntero
  if (t === null) return null
  return <div className="linea-snap" style={{ left: t * porSeg }} />
}
