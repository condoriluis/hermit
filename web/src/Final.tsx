import { useEffect, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { Card, SessionMeta, VideoFinal } from '../../shared/types'
import { api } from './api'
import { useTextos } from './idioma'
import { mandar } from './mandar'
import { SubtitulosEntrega } from './Subtitulos'
import { YoutubeBoton } from './Youtube'
import './Final.css'
import { urlSesion } from './archivos'

/**
 * Lo que se hace con un video terminado, arriba de la fase Entrega del estudio: bajarlo, verlo en su carpeta y pedirle
 * un cambio de un clic. Los cambios le llegan al agente como si los escribieras, y no se pueden pedir mientras trabaja.
 */

/** Lo que pide cada cambio de un clic: lo lee el agente, así que no cambia de idioma. Su botón, en `cambios`. `conVoz`: vale también cuando la voz es una grabación del usuario (El Diff). */
const CAMBIOS: { id: 'corto' | 'ritmo' | 'musica'; pide: string; conVoz?: boolean }[] = [
  {
    id: 'corto',
    pide: 'Hazlo más corto: quita lo que sobra y deja lo esencial, sin perder el gancho ni el cierre.'
  },
  {
    id: 'ritmo',
    pide: 'Dale más ritmo: cortes más rápidos, menos pausas y más movimiento, con la música y los efectos a tono.',
    conVoz: true
  },
  {
    id: 'musica',
    pide: 'Cambia la música por otra distinta que le vaya al video, y ajusta los efectos de sonido a ella.',
    conVoz: true
  }
]
/** No pisa la actual: el servidor pasa el hilo a una carpeta nueva y se lo dice al agente (`otraVersion` en etapas.ts). */
const VERSION = 'version'

/** El nombre de un video en su botón: `video-vertical.mp4` es «vertical». */
const etiqueta = (f: VideoFinal) => (f.ruta.split('/').pop() ?? f.ruta).replace(/\.mp4$/i, '').replace(/^video-/, '')

export function Final({
  session,
  card,
  carpeta,
  finales
}: {
  session: SessionMeta
  card: Card
  carpeta: string
  finales: VideoFinal[]
}) {
  const t = useTextos('estudio')
  /** El `id` del cambio pedido, o `VERSION`. */
  const [pedido, setPedido] = useState('')
  const [error, setError] = useState('')
  const trabaja = session.running || !!session.background?.length || !!session.pendiente
  // El pedido se queda marcado hasta que el agente se pone a trabajar en él.
  useEffect(() => {
    if (trabaja) setPedido('')
  }, [trabaja])
  // En El Diff la voz la graba el usuario: lo que cambiaría lo que se dice pediría grabarla otra vez.
  const narrado = !!card.editor
  const cambios = CAMBIOS.filter((c) => !narrado || c.conVoz)

  async function pedir(id: string, hacer: () => Promise<unknown>) {
    setPedido(id)
    setError('')
    try {
      await hacer()
    } catch (e) {
      setPedido('')
      setError(mensaje(e))
    }
  }
  const pedirCambio = (c: (typeof CAMBIOS)[number]) =>
    pedir(c.id, () =>
      mandar(
        session.id,
        { text: `${c.pide}${narrado ? ' La voz no se toca.' : ''} Cuando acabes, vuelve a renderizar el video final.` },
        'fuera'
      )
    )
  const src = (f: VideoFinal) => urlSesion(session.id, f.ruta, { t: Math.round(f.t), descarga: f.nombre })
  const abrir = (ruta: string) => api('/api/open', { path: ruta }).catch((e) => setError(e.message))
  if (!finales.length) return null

  return (
    <section className="final">
      <div className="final-titulo">{finales.length > 1 ? t.terminados : t.terminado}</div>
      <div className="final-fila">
        {finales.map((f, k) => (
          <a
            key={f.ruta}
            className={`final-boton ${k ? '' : 'principal'}`}
            href={src(f)}
            download={f.nombre}
            title={t.bajarComo(f.nombre)}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" />
            </svg>
            {finales.length > 1 ? t.descargarEste(etiqueta(f)) : t.descargar}
          </a>
        ))}
        {finales.map((f) => (
          <YoutubeBoton
            key={`youtube:${f.ruta}`}
            nombre={finales.length > 1 ? etiqueta(f) : undefined}
            disabled={trabaja}
            video={{ cardId: card.id, ruta: `${carpeta}/${f.ruta}`, titulo: session.title }}
          />
        ))}
        <button className="final-boton" title={carpeta} onClick={() => abrir(`${carpeta}/${finales[0].ruta}`)}>
          <CarpetaIcono />
          {t.verEnLaCarpeta}
        </button>
      </div>
      <SubtitulosEntrega key={session.id} sessionId={session.id} finales={finales} />
      <div className="final-cambios">
        <span className="muted small">{t.algunCambio}</span>
        {cambios.map((c) => (
          <button
            key={c.id}
            className={pedido === c.id ? 'on' : ''}
            disabled={trabaja || !!pedido}
            onClick={() => pedirCambio(c)}
          >
            {t.cambios[c.id]}
          </button>
        ))}
        {!narrado && (
          <button
            className={pedido === VERSION ? 'on' : ''}
            disabled={trabaja || !!pedido}
            title={t.otraVersionAyuda}
            onClick={() => pedir(VERSION, () => api(`/api/sessions/${session.id}/version`, {}))}
          >
            {t.otraVersion}
          </button>
        )}
        {trabaja && <span className="muted small">{t.agenteTrabajando}</span>}
      </div>
      {error && <span className="bad small">{error}</span>}
    </section>
  )
}

const CarpetaIcono = () => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </svg>
)
