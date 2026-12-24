import { useEffect, useState } from 'react'
import { Dialogo } from './Dialogo'

/**
 * El diálogo de cierre de Hermit: el proceso principal lo pide al pulsar la X del header o la del sistema
 * (`ventana:preguntar`, en `electron/main.ts`). Responde por `ventana:responder`; si la página no contesta en 4 s,
 * el principal enseña el suyo. En un navegador no hay puente: no se abre nunca.
 */
export function CerrarHermit() {
  const [pregunta, setPregunta] = useState(false)
  const [sinAviso, setSinAviso] = useState(false)

  const responder = (si: boolean) => {
    if (!pregunta) return
    setPregunta(false)
    window.hermit?.ventana?.responderCierre?.(si, si && sinAviso)
  }

  useEffect(
    () =>
      window.hermit?.ventana?.oirCierre?.(() => {
        setSinAviso(false)
        setPregunta(true)
      }),
    []
  )

  if (!pregunta) return null
  return (
    <Dialogo
      titulo="¿Cerrar Hermit?"
      onCerrar={() => responder(false)}
      pie={
        <>
          <button className="ghost" onClick={() => responder(false)} autoFocus>
            Cancelar
          </button>
          <button className="primary" onClick={() => responder(true)}>
            Cerrar Hermit
          </button>
        </>
      }
    >
      <p>
        Se cierra por completo, sin quedarse de fondo: se detiene todo lo que esté haciendo, también los videos a
        medias.
      </p>
      <label className="modal-check">
        <input type="checkbox" checked={sinAviso} onChange={(e) => setSinAviso(e.target.checked)} />
        No volver a mostrar
      </label>
    </Dialogo>
  )
}
