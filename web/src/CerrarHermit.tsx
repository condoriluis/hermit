import { useEffect, useState } from 'react'
import type { PreguntaCierre } from '../../shared/types'
import { Dialogo } from './Dialogo'
import { guardarAlCerrar } from './guardado'
import { useTextos } from './idioma'

/**
 * El cierre de Hermit, del lado de la página. El proceso principal (`electron/cierre.ts`) decide qué se pregunta y con qué
 * palabras; aquí se enseña y se contesta. Si la página no dice que ya la enseña, sale el diálogo del sistema. En un
 * navegador no hay puente: no se abre nunca.
 */
const ventana = typeof window === 'undefined' ? undefined : window.hermit?.ventana

// Fuera del componente: se guarda también en una pantalla que no lo lleve.
ventana?.oirGuardar?.(async (id) => {
  // Lo escrito en un campo cuenta al salir de él.
  const campo = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
  campo?.blur()
  const faltan = await guardarAlCerrar()
  // No se cierra todavía: el foco vuelve a donde estaba.
  if (faltan.length) campo?.focus()
  ventana.responderCierre?.({ id, faltan })
})

export function CerrarHermit() {
  const t = useTextos('marco')
  const [pregunta, setPregunta] = useState<PreguntaCierre | null>(null)
  const [sinAviso, setSinAviso] = useState(false)
  const id = pregunta?.id

  useEffect(() => ventana?.oirCierre?.(setPregunta), [])

  // Cada pregunta empieza sin marcar.
  useEffect(() => setSinAviso(false), [id])

  // Ya se ve. Si la vuelven a mandar (otro clic en la X), se contesta otra vez.
  useEffect(() => {
    if (pregunta) ventana?.responderCierre?.({ id: pregunta.id, vista: true })
  }, [pregunta])

  if (!pregunta) return null
  const responder = (si: boolean) => {
    setPregunta(null)
    ventana?.responderCierre?.({ id: pregunta.id, si, sinAviso: si && sinAviso })
  }
  return (
    <Dialogo
      titulo={pregunta.titulo}
      onCerrar={() => responder(false)}
      pie={
        <>
          <button className="ghost" onClick={() => responder(false)} autoFocus>
            {pregunta.no}
          </button>
          <button className={pregunta.casilla ? 'primary' : 'primary danger'} onClick={() => responder(true)}>
            {pregunta.si}
          </button>
        </>
      }
    >
      <p>{pregunta.texto}</p>
      {pregunta.lista && (
        <ul>
          {pregunta.lista.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      {pregunta.casilla && (
        <label className="modal-check">
          <input type="checkbox" checked={sinAviso} onChange={(e) => setSinAviso(e.target.checked)} />
          {t.noVolverAMostrar}
        </label>
      )}
    </Dialogo>
  )
}
