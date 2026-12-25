import { useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { ICONO_ELEGIDO, ponerReferencia, useEtiqueta, useReferencia } from './contexto-estudio'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import { mandar } from './mandar'
import './Referencia.css'

/**
 * La etiqueta de lo elegido, encima del campo del chat, como en un editor: un elemento del cuadro (clic en el monitor),
 * una escena (clic en la línea de tiempo), un tramo (Shift+arrastrar) o, si no hay ninguno, lo elegido en el Editor. El
 * agente recibe eso mismo con el mensaje (`mandar.ts`), sin que el usuario lo explique. `bloqueo`: por qué el hilo no
 * acepta mensajes ahora, y las sugerencias tampoco.
 */
export function ReferenciaVideo({ sessionId, bloqueo }: { sessionId: string; bloqueo?: string }) {
  const t = useTextos('composer')
  const { quitar } = useTextos('base')
  const r = useReferencia(sessionId)
  const delEditor = useEtiqueta(sessionId)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const tipo = r?.elegido.tipo ?? delEditor?.tipo
  const nombre = r?.nombre ?? delEditor?.nombre
  const caja = useRef<HTMLDivElement>(null)
  if (!tipo) return null
  // Lo que se pulsa aquí desaparece o se apaga, y con ello su foco: pasa al campo, para seguir escribiendo.
  const alCampo = () =>
    caja.current?.closest('.session-composer')?.querySelector<HTMLElement>('[role="textbox"]')?.focus()
  const pedir = async (texto: string) => {
    alCampo()
    setError('')
    setEnviando(true)
    try {
      await mandar(sessionId, { text: texto })
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setEnviando(false)
    }
  }
  return (
    <div ref={caja} className="referencia">
      <div className="referencia-fila">
        <span className="referencia-chip" title={nombre}>
          <Icono de={ICONO_ELEGIDO[tipo]} />
          <span className="referencia-nombre">{nombre}</span>
          <button
            type="button"
            title={quitar}
            aria-label={t.quitarElegido}
            onClick={() => {
              alCampo()
              if (r) ponerReferencia(sessionId)
              else delEditor?.quitar()
            }}
          >
            <Icono de="cerrar" />
          </button>
        </span>
        <span className="muted small">{t.escribeQueCambiar}</span>
      </div>
      {r && (
        <div className="referencia-fila">
          {/* Lo que más se pide de lo elegido: un clic lo manda ya. */}
          {Object.entries(t.sugerencias[r.elegido.tipo]).map(([id, s]) => (
            <button
              type="button"
              key={id}
              className="referencia-sugerencia"
              disabled={enviando || !!bloqueo}
              title={bloqueo}
              onClick={() => pedir(s)}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      {error && <span className="bad small">{error}</span>}
    </div>
  )
}
