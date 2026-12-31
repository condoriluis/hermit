import { useEffect, useState } from 'react'
import type { Card, CambiosCard } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { rico, useTextos } from './idioma'

/**
 * «Con tus cambios (N)», bajo la card elegida: lo que tú o tu agente cambiaron en su skill (y en video-base, que lee), que
 * es por lo que tus videos pueden salir distintos de los de Hermit. Se quita archivo por archivo o se vuelve a la original
 * entera; lo que se pisa queda antes en una copia (`server/originales.ts`). Solo en la app que se vende: en el repo no
 * hay original con qué comparar y no sale. Se vuelve a mirar cuando avanza un hilo de la card, que pudo cambiarla.
 */
export function TusCambios({ card, clave }: { card: Card; clave: string }) {
  const { cambios: t } = useTextos('marco')
  const base = useTextos('base')
  const [estado, setEstado] = useState<CambiosCard | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [fallo, setFallo] = useState('')
  // Tras volver a la original, dónde quedó tu versión, por si te arrepientes.
  const [copia, setCopia] = useState('')
  useEffect(() => setCopia(''), [card.id])
  useEffect(() => {
    if (!card.skill) return setEstado(null)
    let vivo = true
    api<CambiosCard | null>(`/api/cards/${card.id}/cambios`).then(
      (e) => vivo && setEstado(e),
      () => vivo && setEstado(null)
    )
    return () => {
      vivo = false
    }
  }, [card.id, clave])

  const abrir = (ruta: string) => void api('/api/open', { path: ruta })
  async function quitar(uno?: { skill: string; archivo: string }) {
    const e = await api<CambiosCard | null>(`/api/cards/${card.id}/original`, uno ?? {})
    setEstado(e)
    if (!e?.cambios.length) {
      setAbierto(false)
      setCopia(e?.copia ?? '')
    }
  }

  const cambios = estado?.cambios ?? []
  if (!cambios.length) {
    return copia ? (
      <p className="tus-cambios-listo">
        {rico(t.original, { ver: (x) => <button onClick={() => abrir(copia)}>{x}</button> })}
      </p>
    ) : null
  }
  return (
    <>
      <button className="tus-cambios" onClick={() => setAbierto(true)} title={t.conAyuda}>
        {t.con(cambios.length)}
      </button>
      {abierto && (
        <Confirm
          title={t.titulo(card.title)}
          action={t.volver}
          onClose={() => setAbierto(false)}
          onConfirm={() => quitar()}
        >
          <p>{t.ayuda}</p>
          <ul className="tus-cambios-lista">
            {cambios.map((c) => (
              <li key={`${c.skill}/${c.archivo}`}>
                <code>
                  {c.skill}/{c.archivo}
                </code>
                {c.borrado && <span> {t.loQuitaste}</span>}
                <button
                  onClick={() => (setFallo(''), quitar(c).catch((e: Error) => setFallo(e.message)))}
                  title={t.quitarAyuda}
                >
                  {base.quitar}
                </button>
              </li>
            ))}
          </ul>
          {fallo && <p className="bad small">{t.noSeQuito(fallo)}</p>}
          {estado?.copia && (
            <button className="tus-cambios-copia" onClick={() => abrir(estado.copia!)}>
              {t.verCopia}
            </button>
          )}
        </Confirm>
      )}
    </>
  )
}
