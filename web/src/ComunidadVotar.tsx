import { type CSSProperties, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { RoadmapComunidad } from '../../shared/types'
import { api } from './api'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import './Comunidad.css'

/** Qué sigue en el roadmap de myhermit.vercel.app: un voto por persona, que se puede cambiar. */
export function Votar({ roadmap, onVoto }: { roadmap: RoadmapComunidad; onVoto(r: RoadmapComunidad): void }) {
  const t = useTextos('comunidad')
  const [enviando, setEnviando] = useState('')
  const [error, setError] = useState('')
  const mas = Math.max(1, ...roadmap.metas.map((m) => m.votos))

  async function votar(meta: string) {
    if (enviando || meta === roadmap.mio) return
    setEnviando(meta)
    setError('')
    try {
      onVoto(await api<RoadmapComunidad>('/api/comunidad/roadmap', { meta }))
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setEnviando('')
    }
  }

  return (
    <div className="com-votar">
      <h3>{t.votaQueSigue}</h3>
      <p>{t.unVoto}</p>
      <ul>
        {roadmap.metas.map((m) =>
          m.hecha ? (
            <li key={m.id}>
              <div className="com-votar-hecha">
                <span className="com-votar-fila">
                  <span>
                    <Icono de="palomita" /> {m.titulo}
                  </span>
                  <em>{t.metaLista}</em>
                </span>
              </div>
            </li>
          ) : (
            <li key={m.id}>
              <button
                className={m.id === roadmap.mio ? 'on' : ''}
                disabled={!!enviando}
                aria-pressed={m.id === roadmap.mio}
                onClick={() => void votar(m.id)}
              >
                <span className="com-votar-fila">
                  <span>{m.titulo}</span>
                  <b>{m.votos}</b>
                </span>
                <span className="com-votar-barra" style={{ '--parte': `${(m.votos / mas) * 100}%` } as CSSProperties} />
              </button>
            </li>
          )
        )}
      </ul>
      {error && <p className="bad small">{error}</p>}
    </div>
  )
}
