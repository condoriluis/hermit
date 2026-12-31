import { memo, useEffect, useState } from 'react'
import { useTextos } from './idioma'
import { duration } from './items'

/**
 * Qué hace el agente ahora, en una línea al final del chat: «Recortando esc-03 · 8 s · Etapa 3 de 6», y lo que lleva el
 * turno. Lo dice `pasoActual` (`paso-actual.ts`). Aquí vive el reloj: cada segundo se dibuja esta línea y nada más del
 * chat, y como recibe textos y no objetos, tampoco se dibuja con cada trozo que escribe el agente.
 */
export const PasoActual = memo(function PasoActual({
  hace,
  que,
  desde,
  subagente,
  turno,
  etapa
}: {
  hace: string
  que: string
  /** Cuándo empezó el paso. Sin él (un hilo de antes), no se dice cuánto lleva. */
  desde?: number
  subagente?: string
  /** Cuándo empezó el turno. */
  turno: number
  /** «Etapa 3 de 6», en un hilo de video. */
  etapa?: string
}) {
  const t = useTextos('chat')
  const [ahora, setAhora] = useState(Date.now)
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(reloj)
  }, [])
  // El reloj va a un segundo: un paso que acaba de empezar puede ser más nuevo que su última vuelta.
  const lleva = (inicio: number) => duration(Math.max(0, ahora - inicio))
  return (
    <div className="working paso-actual">
      <span className="spinner" />
      <div className={`paso-textos ${etapa ? 'con-etapa' : ''}`}>
        <div className="paso-grupo">
          <span className="paso-que" title={[subagente, hace, que].filter(Boolean).join(' · ')}>
            {subagente && (
              <>
                <span className="paso-de">{subagente}</span>
                {' · '}
              </>
            )}
            <b>{hace}</b>
            {que && ` ${que}`}
          </span>
          {desde !== undefined && <span className="paso-dato">{lleva(desde)}</span>}
        </div>
        <div className="paso-grupo paso-turno">
          {etapa && <span className="paso-dato">{etapa}</span>}
          <span className="paso-dato" title={t.enTotalAyuda}>
            {t.enTotal(lleva(turno))}
          </span>
        </div>
      </div>
    </div>
  )
})
