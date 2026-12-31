import { useEffect, useState } from 'react'
import type { CalendarioYoutube } from '../../shared/youtube'
import { diasYoutube } from '../../shared/youtube-fechas'
import { api } from './api'
import { rico, useTextos } from './idioma'
import { Logo } from './Logos'
import { escuchar } from './senales'
import './Redes.css'
import './Youtube.css'
import { idioma } from '../../shared/idioma'

/**
 * El calendario de YouTube permanece al limpiar videos locales; los puntos verdes son fechas confirmadas en el canal:
 * rellenos los que ya salieron (YouTube los publica a su hora), con borde los que esperan.
 */
const corta = (dia: string, hoy: string) =>
  new Date(`${dia}T12:00`).toLocaleDateString(idioma(), {
    day: 'numeric',
    month: 'short',
    ...(dia.slice(0, 4) !== hoy.slice(0, 4) ? { year: 'numeric' } : {})
  })
/** Como en el calendario de las redes (`Redes.tsx`): «sáb 26». Solo el de otro mes lleva también su mes y su año. */
function diaSemana(dia: string, hoy: string) {
  const fecha = new Date(`${dia}T12:00`)
  if (dia.slice(0, 7) === hoy.slice(0, 7))
    return `${fecha.toLocaleDateString(idioma(), { weekday: 'short' })} ${fecha.getDate()}`
  return fecha.toLocaleDateString(idioma(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(dia.slice(0, 4) !== hoy.slice(0, 4) ? { year: 'numeric' } : {})
  })
}
export function CalendarioYoutube() {
  const t = useTextos('youtube')
  const [datos, setDatos] = useState<CalendarioYoutube | null>(null)
  const [ahora, setAhora] = useState(() => new Date())
  const [error, setError] = useState('')
  useEffect(() => {
    let vivo = true
    const leer = () =>
      api<CalendarioYoutube>('/api/youtube/calendario').then(
        (r) => {
          if (vivo) {
            setDatos(r)
            setAhora(new Date())
            setError('')
          }
        },
        (e) => {
          if (vivo) setError(e.message)
        }
      )
    void leer()
    const t = setInterval(leer, datos?.pendientes ? 5000 : 60_000)
    const dejarYoutube = escuchar('youtube', leer)
    const dejarVideos = escuchar('videos', leer)
    return () => {
      vivo = false
      clearInterval(t)
      dejarYoutube()
      dejarVideos()
    }
  }, [!!datos?.pendientes])
  if (!datos?.cuenta) return error ? <p className="bad small">{t.calendarioSinLeer(error)}</p> : null
  const c = diasYoutube(datos.publicaciones, ahora, datos.siguiente)
  const salio = (p: { cuando: string }) => Date.parse(p.cuando) <= ahora.getTime()
  const deHoy = c.dias.find((d) => d.dia === c.hoy)?.publicaciones ?? []
  const salieron = deHoy.filter(salio).length
  return (
    <div className="calendario-redes" aria-label={t.calendario}>
      <div className="calendario-red">
        <Logo de="youtube" chico />
        <div className="calendario-dias youtube-calendario-dias">
          {c.dias.map(({ dia, publicaciones }, i) => {
            const anterior = c.dias[i - 1]?.dia
            const seguido = anterior && new Date(`${anterior}T12:00`)
            if (seguido) seguido.setDate(seguido.getDate() + 1)
            const salto = seguido && seguido.toLocaleDateString('sv') !== dia
            const n = publicaciones.length
            const etiqueta = dia === c.hoy ? t.hoy : diaSemana(dia, c.hoy)
            const videos = publicaciones.map((p) =>
              t.videoDelDia(
                new Date(p.cuando).toLocaleTimeString(idioma(), { hour: '2-digit', minute: '2-digit' }),
                p.titulo,
                salio(p)
              )
            )
            const detalle = [`${corta(dia, c.hoy)}: ${t.videosDelDia(n)}`, ...videos].join('\n')
            return (
              <span className="youtube-calendario-fecha" key={dia}>
                {salto && (
                  <span className="muted" title={t.salto}>
                    …
                  </span>
                )}
                <span className={`calendario-dia${n ? ' lleno' : ''}`} title={detalle} aria-label={detalle}>
                  <span>{etiqueta}</span>
                  <span className="puntos">
                    {Array.from({ length: Math.min(n || 1, 5) }, (_, j) => (
                      <i className={publicaciones[j] && salio(publicaciones[j]) ? 'salio' : n ? 'si' : ''} key={j} />
                    ))}
                    {n > 5 && <span>+{n - 5}</span>}
                  </span>
                </span>
              </span>
            )
          })}
        </div>
        <span className="calendario-texto">
          <strong>YouTube</strong>: {deHoy.length > 0 && <>{t.salieronHoy(salieron, deHoy.length)} </>}
          {c.total
            ? rico(t.programadosHasta(c.total, corta(c.ultimo!, c.hoy)), { b: (x) => <strong>{x}</strong> })
            : t.sinProgramados}{' '}
          {rico(
            datos.siguiente
              ? t.siguiente(corta(c.siguiente, c.hoy), datos.siguiente.slice(11))
              : t.diaLibre(corta(c.siguiente, c.hoy)),
            { hueco: (x) => <strong className="hueco">{x}</strong> }
          )}
          {datos.pendientes > 0 && <> {t.porSubir(datos.pendientes)}</>}
        </span>
      </div>
      {error && <p className="bad small">{t.calendarioSinActualizar(error)}</p>}
    </div>
  )
}
