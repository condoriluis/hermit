import { useEffect, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { useTextos } from './idioma'
import './Comunidad.css'

/** Cada motivo y lo que se le manda al creador, igual en los dos idiomas. De `otro`, lo que escribas. */
const MOTIVOS = {
  // texto-fijo: lo lee el creador
  spam: 'Es spam o publicidad',
  ofensivo: 'Es ofensivo o agresivo',
  ajeno: 'No tiene que ver con Hermit',
  otro: ''
}
type Motivo = keyof typeof MOTIVOS

/** Reportar una publicación o un comentario: por qué, y le llega al creador. Con 3 reportes deja de verse hasta que lo revise. */
export function Reportar({
  que,
  onListo,
  onCerrar
}: {
  que: 'publicacion' | 'comentario'
  onListo(motivo: string): Promise<void>
  onCerrar(): void
}) {
  const t = useTextos('comunidad')
  const base = useTextos('base')
  const [motivo, setMotivo] = useState<Motivo | ''>('')
  const [detalle, setDetalle] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [listo, setListo] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopImmediatePropagation(), onCerrar())
    addEventListener('keydown', tecla, true)
    return () => removeEventListener('keydown', tecla, true)
  })
  const falta = !motivo || (motivo === 'otro' && !detalle.trim())

  async function mandar() {
    if (falta || ocupado) return
    setOcupado(true)
    setError('')
    try {
      await onListo(
        motivo === 'otro' ? detalle.trim() : `${MOTIVOS[motivo]}${detalle.trim() ? `: ${detalle.trim()}` : ''}`
      )
      setListo(true)
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="com-velo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className="com-caja" role="dialog" aria-modal="true" aria-labelledby="com-reportar-titulo">
        {listo ? (
          <>
            <h2 id="com-reportar-titulo">{t.gracias}</h2>
            <p>{t.loRevisara}</p>
            <div className="com-caja-pie">
              <button className="esc-listo" autoFocus onClick={onCerrar}>
                {t.listo}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="com-reportar-titulo">{t.reportarEsta[que]}</h2>
            <p>{t.queTiene}</p>
            <div className="com-motivos" role="radiogroup">
              {(Object.keys(MOTIVOS) as Motivo[]).map((m) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={motivo === m}
                  className={motivo === m ? 'on' : ''}
                  onClick={() => setMotivo(m)}
                >
                  <span className="com-motivo-marca" />
                  {t.motivos[m]}
                </button>
              ))}
            </div>
            <textarea
              className="com-perfil-nombre com-detalle"
              rows={2}
              maxLength={250}
              value={detalle}
              placeholder={motivo === 'otro' ? t.cuentanos : t.algoMas}
              onChange={(e) => setDetalle(e.target.value)}
            />
            {error && <p className="bad small">{error}</p>}
            <div className="com-caja-pie">
              <button className="esc-cancelar" onClick={onCerrar}>
                {base.cancelar}
              </button>
              <button className="esc-listo" disabled={falta || ocupado} onClick={() => void mandar()}>
                {t.reportar}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
