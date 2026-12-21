import { useCallback, useEffect, useState } from 'react'
import type { PanelDictado } from '../../shared/types'
import { api } from './api'
import './Opciones.css'

/**
 * Opciones → Dictado (solo el creador): cuánto se usa Deepgram (`/api/admin/dictado`, que lee el cobro:
 * `licencias/src/dictado.ts`). Arriba, lo dictado hoy y en 30 días, cuántos y el saldo que queda; debajo, cada llave
 * con lo que cuenta Deepgram (lo que cobra), quién dicta y cada día. Se vuelve a leer cada vez que se ve.
 */
let enMemoria: PanelDictado | undefined

const CREADOR = 'creador'

const minutos = (s: number) => (s >= 3600 ? `${(s / 3600).toFixed(1)} h` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`)
const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString('es'))
const usd = (n: number) => `$${n.toFixed(2)}`
const diaCorto = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'short' })
const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short' })

export function DictadoAdmin({ activa }: { activa: boolean }) {
  const [p, setP] = useState(enMemoria)
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)
  const cargar = useCallback(() => {
    setCargando(true)
    api<PanelDictado>('/api/admin/dictado')
      .then(
        (x) => ((enMemoria = x), setP(x), setError('')),
        (e: Error) => setError(e.message)
      )
      .finally(() => setCargando(false))
  }, [])
  useEffect(() => void (activa && cargar()), [activa, cargar])

  if (!p) return error ? <p className="bad small">{error}</p> : <p className="muted small">Leyendo el dictado…</p>
  const hoy = p.dias.find((d) => d.dia === p.hoy)
  const total = p.dias.reduce((t, d) => t + d.segundos, 0)
  const leidas = p.llaves.filter((l) => l.saldo !== null)
  const enUso = p.llaves.find((l) => !l.agotada)
  const cifras: [string, string, string?][] = [
    ['Hoy', minutos(hoy?.segundos ?? 0), `${num(hoy?.personas ?? 0)} ${hoy?.personas === 1 ? 'persona' : 'personas'}, hora UTC`],
    ['30 días', minutos(total), 'Lo que anota Hermit'],
    ['Quién dicta', num(p.personas.length), 'Las personas que dictaron en 30 días'],
    ['Dictando ahora', num(p.enCurso)],
    ['Saldo en Deepgram', leidas.length ? usd(leidas.reduce((t, l) => t + l.saldo!, 0)) : '—', 'De todas las llaves que dejan leerlo']
  ]
  return (
    <div className="dictado-admin">
      {error && <p className="bad small">{error} Lo de abajo es de la última vez que se leyó.</p>}
      <div className="dictado-cifras">
        {cifras.map(([t, v, n]) => (
          <div key={t} className="dictado-cifra" title={n}>
            <span>{t}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <p className="muted small">
        Del {diaCorto(p.desde)} a hoy (UTC). Cada quien dicta hasta {num(p.tope)} minutos al día; tú, sin tope. Hermit cuenta cada dictado de que se abre a que se cierra; Deepgram, el audio
        que le llega, también el que se mande con la llave fuera de Hermit.
        {cargando && ' Leyendo lo nuevo…'}
      </p>

      <h3>Llaves</h3>
      {p.llaves.length ? (
        <table className="dictado-tabla">
          <thead>
            <tr>
              <th>Llave</th>
              <th>Saldo</th>
              <th>Según Deepgram, 30 días</th>
              <th>Peticiones</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {p.llaves.map((l) => (
              <tr key={l.nombre}>
                <td>
                  …{l.fin} <span className="muted mono small">{l.nombre}</span>
                </td>
                <td>{l.saldo === null ? <NoSeLeyo /> : usd(l.saldo)}</td>
                <td>{l.segundos === null ? <NoSeLeyo /> : minutos(l.segundos)}</td>
                <td>{num(l.peticiones)}</td>
                <td>{l.agotada ? <span className="bad small">Agotada desde {fechaCorta(l.agotada)}</span> : l === enUso ? <span className="ok small">Se usa ahora</span> : <span className="muted small">De reserva</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted small">
          Falta la llave de Deepgram en el cobro. Ponla con <span className="mono">npm run licencias -- secret put DEEPGRAM_API_KEY</span> (las siguientes, en{' '}
          <span className="mono">DEEPGRAM_API_KEY_2</span>, <span className="mono">_3</span>…).
        </p>
      )}

      <h3>Quién dicta</h3>
      {p.personas.length ? (
        <table className="dictado-tabla">
          <thead>
            <tr>
              <th>Usuario</th>
              <th>Hoy</th>
              <th>30 días</th>
              <th>Días</th>
              <th>El último</th>
            </tr>
          </thead>
          <tbody>
            {p.personas.map((x) => (
              <tr key={x.externo}>
                <td title={x.externo}>{x.externo === CREADOR ? 'Tú (creador)' : (x.email ?? x.externo)}</td>
                <td>{x.externo !== CREADOR && x.hoy >= p.tope * 60 ? <span className="bad small" title="Ya no puede dictar hoy">{minutos(x.hoy)} · tope</span> : minutos(x.hoy)}</td>
                <td>{minutos(x.segundos)}</td>
                <td>{num(x.dias)}</td>
                <td>{x.ultimo === p.hoy ? 'Hoy' : diaCorto(x.ultimo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted small">Nadie ha dictado en estos 30 días.</p>
      )}

      {p.dias.length > 0 && (
        <>
          <h3>Cada día</h3>
          <table className="dictado-tabla">
            <thead>
              <tr>
                <th>Día</th>
                <th>Dictado</th>
                <th>Personas</th>
              </tr>
            </thead>
            <tbody>
              {p.dias.map((d) => (
                <tr key={d.dia}>
                  <td>{d.dia === p.hoy ? 'Hoy' : diaCorto(d.dia)}</td>
                  <td>{minutos(d.segundos)}</td>
                  <td>{num(d.personas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

/** Deepgram no dejó leerlo: una llave con rol Member dicta, pero no deja ver su saldo ni su uso. */
function NoSeLeyo() {
  return (
    <span className="muted small" title="La llave necesita rol Admin u Owner en Deepgram, o Deepgram no contestó a tiempo">
      No se pudo leer
    </span>
  )
}
