import { memo, useMemo, useState } from 'react'
import type { CambiosTurno } from '../../shared/types'
import { useEscenasDelEditor } from './contexto-estudio'
import { aDonde, type Cosa, type Lugar, QUE_CAMBIO, resumirCambios, type Sitios } from './fin-de-turno'

/** Lo que el estudio enseña y cómo ir. Las escenas las dice el Editor (`contexto-estudio.ts`). */
export interface IrAlEstudio extends Omit<Sitios, 'escenas'> {
  ir(l: Lugar): void
}

/**
 * Lo que cambió en la carpeta durante un turno, debajo de su fin: en una frase (`fin-de-turno.ts`), con un botón en lo que
 * tiene sitio en el estudio, y la lista de archivos al pedirla. Solo se dibuja si llegó la lista: sin ella no cambió nada o
 * no se sabe. Fuera del estudio va sin botones.
 */
export const FinDeTurno = memo(function FinDeTurno({
  cambios,
  escenas,
  sessionId = '',
  estudio
}: {
  cambios: CambiosTurno
  escenas?: string[]
  sessionId?: string
  estudio?: IrAlEstudio
}) {
  const [abierta, setAbierta] = useState(false)
  const delEditor = useEscenasDelEditor(sessionId)
  const r = useMemo(
    () => resumirCambios(cambios, escenas, estudio && { ...estudio, escenas: delEditor }),
    [cambios, escenas, estudio, delEditor]
  )
  const n = cambios.lista.length + r.mas
  if (!cambios.lista.length) return null
  const mas = r.mas > 0 && `y ${r.mas} más`
  return (
    <section className="fin-turno" aria-label="Lo que cambió en la carpeta">
      {r.cambio.length > 0 && <Cosas titulo="Cambió en la carpeta" cosas={r.cambio} mas={mas} ir={estudio?.ir} />}
      {r.borrado.length > 0 && (
        <Cosas titulo="Se borró de la carpeta" cosas={r.borrado} mas={!r.cambio.length && mas} ir={estudio?.ir} />
      )}
      <div className="fin-pie">
        <span className="fin-avisos">{r.avisos}</span>
        <button className="link fin-ver" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
          {abierta ? 'Ocultar la lista' : n === 1 ? 'Ver el archivo' : `Ver los ${n} archivos`}
        </button>
      </div>
      {abierta && (
        <ul className="fin-lista">
          {cambios.lista.map((c) => (
            <li key={c.ruta}>
              <span>{QUE_CAMBIO[c.que]}</span>
              <span>{c.ruta}</span>
            </li>
          ))}
          {mas && <li>{mas}</li>}
        </ul>
      )}
    </section>
  )
})

function Cosas({
  titulo,
  cosas,
  mas,
  ir
}: {
  titulo: string
  cosas: Cosa[]
  mas: string | false
  ir?(l: Lugar): void
}) {
  return (
    <p className="fin-cosas">
      <span className="fin-titulo">{titulo}:</span>
      {cosas.map(({ texto, lugar }, i) => (
        <span key={i} className="fin-cosa">
          {lugar && ir ? (
            <button title={aDonde(lugar)} onClick={() => ir(lugar)}>
              {texto}
            </button>
          ) : (
            <span title={texto}>{texto}</span>
          )}
        </span>
      ))}
      {mas && <span className="fin-cosa">{mas}</span>}
    </p>
  )
}
