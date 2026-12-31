import { useEffect, useRef, useState } from 'react'
import type { AvisoComunidad } from '../../shared/types'
import { api } from './api'
import { Cara, fechaLarga, hace, Icono } from './ComunidadBase'
import { rico, useTextos } from './idioma'
import { emitir } from './senales'
import { textos } from './textos/index.ts'
import './Comunidad.css'

/** La campana: tus avisos, del más nuevo al más viejo. Al abrirla se marcan leídos; tocar uno abre su publicación. */
export function Avisos({
  sinLeer,
  onAbrir,
  onLeidos
}: {
  sinLeer: number
  onAbrir(id: string): void
  onLeidos(): void
}) {
  const t = useTextos('comunidad')
  const [abierta, setAbierta] = useState(false)
  const [lista, setLista] = useState<AvisoComunidad[] | null>(null)
  const [error, setError] = useState('')
  const caja = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierta) return
    let vivo = true
    api<{ avisos: AvisoComunidad[]; sinLeer: number }>('/api/comunidad/avisos').then(
      (r) => {
        if (!vivo) return
        setLista(r.avisos)
        if (r.sinLeer)
          void api('/api/comunidad/avisos/leidos', {}).then(
            () => (onLeidos(), emitir('comunidad-avisos')),
            () => {}
          )
      },
      (e: Error) => vivo && setError(e.message)
    )
    const fuera = (e: MouseEvent) => !caja.current?.contains(e.target as Node) && setAbierta(false)
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setAbierta(false)
    addEventListener('mousedown', fuera)
    addEventListener('keydown', tecla)
    return () => {
      vivo = false
      removeEventListener('mousedown', fuera)
      removeEventListener('keydown', tecla)
    }
  }, [abierta])

  return (
    <div className="com-avisos" ref={caja}>
      <button className={`com-campana${abierta ? ' on' : ''}`} title={t.avisos} onClick={() => setAbierta(!abierta)}>
        <Icono de="campana" />
        {sinLeer > 0 && <span className="com-campana-cuenta">{sinLeer > 99 ? '99+' : sinLeer}</span>}
      </button>
      {abierta && (
        <div className="com-avisos-panel" role="dialog" aria-label={t.avisos}>
          <div className="com-avisos-titulo">{t.avisos}</div>
          {error && <p className="com-avisos-nada">{error}</p>}
          {lista === null && !error && <p className="com-avisos-nada">{textos('base').cargando}</p>}
          {lista?.length === 0 && <p className="com-avisos-nada">{t.sinAvisos}</p>}
          {!!lista?.length && (
            <div className="com-avisos-lista">
              {lista.map((a) => (
                <button
                  key={a.id}
                  className={a.leido ? '' : 'nuevo'}
                  onClick={() => (setAbierta(false), onAbrir(a.publicacion))}
                >
                  <Cara autor={a.de} />
                  <span className="com-aviso-texto">
                    <span>{fraseDe(a)}</span>
                    <time dateTime={a.creado} title={fechaLarga(a.creado)}>
                      {hace(a.creado)}
                    </time>
                  </span>
                  {!a.leido && <span className="com-aviso-punto" />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Lo que dice cada aviso. */
function fraseDe(a: AvisoComunidad) {
  const t = textos('comunidad')
  const quien = <strong>{a.de.nombre || t.alguien}</strong>
  const sobre = <em>{t.cita(a.sobre)}</em>
  if (a.tipo === 'reporte')
    return (
      <>
        {/* texto-fijo: los reportes solo le llegan al creador */}
        {quien} reportó {a.comentario ? 'un comentario en ' : ''}
        {sobre}: {a.texto}
      </>
    )
  const cual = a.tipo === 'estado' ? (a.texto === 'hecha' ? 'hecha' : 'haciendo') : a.tipo
  // Un tipo que esta versión no conoce se dice como un anuncio.
  return rico(t.aviso[cual] ?? t.aviso.anuncio, { quien: () => quien, sobre: () => sobre })
}
