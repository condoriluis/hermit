import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { celdas, type IndiceTira, type Tira } from '../../shared/tiras'
import { api } from './api'

/** Cada cuánto se vuelve a preguntar por las hojas que faltan. */
const ESPERA = 600

/**
 * El índice de miniaturas de cada fuente del proyecto (`GET /api/recortes/tiras?<consulta>`), por nombre. Pedirlo pone
 * en marcha las hojas que falten en el servidor; mientras haya `pendientes`, se vuelve a preguntar. `firma` resume las
 * fuentes (nombre y fecha de cada clip): si cambia se vuelve a pedir, y vacía (sin clips) no se pide nada.
 */
export function useTiras(consulta: string, firma: string): Record<string, IndiceTira> {
  const [indices, setIndices] = useState<Record<string, IndiceTira>>({})
  useEffect(() => {
    if (!firma) return
    let vivo = true
    let reloj: ReturnType<typeof setTimeout> | undefined
    let antes = ''
    const pedir = async () => {
      try {
        const r = await api<{ fuentes: Record<string, IndiceTira> }>(`/api/recortes/tiras?${consulta}`)
        if (!vivo) return
        // Solo si cambió algo: un índice nuevo vuelve a armar las tiras de toda la línea.
        const ahora = JSON.stringify(r.fuentes)
        if (ahora !== antes) {
          antes = ahora
          setIndices(r.fuentes)
        }
        if (Object.values(r.fuentes).some((f) => f.pendientes > 0)) reloj = setTimeout(pedir, ESPERA)
      } catch {
        // Sin tiras: los bloques se ven sin fotogramas, como antes de que estuvieran.
      }
    }
    void pedir()
    return () => {
      vivo = false
      clearTimeout(reloj)
    }
  }, [consulta, firma])
  return indices
}

/**
 * La tira de fotogramas de un bloque: celdas con la forma del video, cada una con el cuadro del índice que le toca
 * (`celdas`). Solo se dibujan las que caen entre `x0` y `x1`, lo visible del bloque en px.
 */
export const TiraClip = memo(function TiraClip(props: { tira: Tira; ancho: number; x0: number; x1: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [alto, setAlto] = useState(0)
  useLayoutEffect(() => setAlto(ref.current?.clientHeight ?? 0), [])
  return (
    <span ref={ref} className="clip-tira">
      {celdas(props.tira, props.ancho, alto, props.x0, props.x1).map((c) => (
        <span
          key={c.x}
          style={{
            // La última celda acaba donde su clip, con su cuadro del mismo tamaño.
            left: `min(${c.x}px, 100%)`,
            width: `min(${c.w}px, 100% - ${c.x}px)`,
            backgroundImage: `url(${props.tira.url(c.hoja)})`,
            backgroundSize: `${c.m * c.w}px 100%`,
            backgroundPosition: `-${c.k * c.w}px 0`
          }}
        />
      ))}
    </span>
  )
})
