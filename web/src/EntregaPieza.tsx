import { useEffect, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { Archivo, Card, SessionMeta } from '../../shared/types'
import { api } from './api'
import { useTextos } from './idioma'
import { mandar } from './mandar'
import './Final.css'
import type { textos } from './textos/index.ts'
import { urlSesion } from './archivos'

/**
 * La entrega de una pieza que no es video (una presentación, una imagen): lo que se hace con ella terminada, arriba de
 * su fase Entrega del estudio — bajarla, verla en su carpeta y pedirle un cambio de un clic, igual que con un video
 * (`Final.tsx`). Los cambios le llegan al agente como si los escribieras, y no se pueden pedir mientras trabaja.
 */

interface Boton {
  baja: keyof ReturnType<typeof textos<'composer'>>['descargar']
  descarga: boolean
  principal?: boolean
}
/** Lo que se entrega de cada tipo: sus frases, y los cambios que se piden de un clic, están en `entrega` del diccionario. */
type Tipo = keyof ReturnType<typeof textos<'composer'>>['entrega']

/** Por extensión de archivo: qué botón le toca (las que no están, no se entregan). */
const BOTONES_PRESENTACION: Record<string, Boton> = {
  '.pptx': { baja: 'powerpoint', descarga: true, principal: true },
  '.pdf': { baja: 'pdf', descarga: true }
}

const BOTONES_IMAGEN: Record<string, Boton> = {
  '.png': { baja: 'imagen', descarga: true },
  '.jpg': { baja: 'imagen', descarga: true },
  '.jpeg': { baja: 'imagen', descarga: true },
  '.webp': { baja: 'imagen', descarga: true }
}

const BOTONES: Record<Tipo, Record<string, Boton>> = {
  presentacion: BOTONES_PRESENTACION,
  imagen: BOTONES_IMAGEN,
  articulo: {},
  publicacion: BOTONES_IMAGEN
}

/** No pisa la actual: el servidor pasa el hilo a una carpeta nueva y se lo dice al agente (`otraVersion` en etapas.ts). */
const VERSION = 'version'

const ext = (ruta: string) => ruta.slice(ruta.lastIndexOf('.')).toLowerCase()

export function EntregaPieza({
  session,
  card,
  carpeta,
  archivos
}: {
  session: SessionMeta
  card: Card
  carpeta: string
  archivos: Archivo[]
}) {
  const t = useTextos('composer')
  const tipo = card.produce && card.produce in BOTONES ? (card.produce as Tipo) : 'presentacion'
  const botones = BOTONES[tipo]
  const suyo = t.entrega[tipo]
  const [pedido, setPedido] = useState('')
  const [error, setError] = useState('')
  // La dirección pública del artículo, de su `publicado.json` (la API del blog de Opciones → Artículos + el slug).
  const [publicado, setPublicado] = useState<string>()
  const trabaja = session.running || !!session.background?.length || !!session.pendiente
  useEffect(() => {
    if (card.produce !== 'articulo') return
    api<{ url?: string }>(urlSesion(session.id, 'publicado.json'))
      .then((p) => setPublicado(p.url))
      .catch(() => {})
  }, [card.produce, session.id])
  // El pedido se queda marcado hasta que el agente se pone a trabajar en él.
  useEffect(() => {
    if (trabaja) setPedido('')
  }, [trabaja])

  async function pedir(cual: string, hacer: () => Promise<unknown>) {
    setPedido(cual)
    setError('')
    try {
      await hacer()
    } catch (e) {
      setPedido('')
      setError(mensaje(e))
    }
  }
  const pedirCambio = (id: string, pide: string) =>
    pedir(id, () => mandar(session.id, { text: `${pide} ${suyo.cierre}` }, 'fuera'))
  const src = (a: Archivo) => urlSesion(session.id, a.ruta, { t: Math.round(a.t) })
  const descargar = (a: Archivo) => `${src(a)}&descarga=${encodeURIComponent(a.ruta.split('/').pop() ?? a.ruta)}`
  const abrir = (ruta: string) => api('/api/open', { path: ruta }).catch((e) => setError(e.message))

  // Los archivos que se entregan: los que tienen botón, el principal (si lo hay) primero y luego por nombre.
  const entregas = archivos
    .filter((a) => botones[ext(a.ruta)])
    .sort(
      (a, b) =>
        Number(!!botones[ext(b.ruta)].principal) - Number(!!botones[ext(a.ruta)].principal) ||
        a.ruta.localeCompare(b.ruta)
    )
  if (!entregas.length) return null
  // Con una sola imagen (o un solo formato), esa es la principal.
  const principal = entregas.findIndex((a) => botones[ext(a.ruta)].principal)

  return (
    <section className="final">
      <div className="final-titulo">{suyo.titulo(entregas.length)}</div>
      <div className="final-fila">
        {entregas.map((a, i) => {
          const b = botones[ext(a.ruta)]
          const nombre = a.ruta.split('/').pop() ?? a.ruta
          const esPrincipal = b.principal || (principal === -1 && i === 0)
          return b.descarga ? (
            <a
              key={a.ruta}
              className={`final-boton ${esPrincipal ? 'principal' : ''}`}
              href={descargar(a)}
              download={nombre}
              title={t.bajarloComo(nombre)}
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
              {t.descargar[b.baja]}
            </a>
          ) : null
        })}
        {card.produce === 'articulo' && publicado && (
          <a
            className="final-boton principal"
            href={publicado}
            target="_blank"
            rel="noreferrer"
            title={t.abrirArticulo}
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
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3" />
            </svg>
            {t.verEnProduccion}
          </a>
        )}
        <button className="final-boton" title={carpeta} onClick={() => abrir(carpeta)}>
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
          {t.verEnCarpeta}
        </button>
      </div>
      <div className="final-cambios">
        <span className="muted small">{t.algunCambio}</span>
        {Object.entries(suyo.cambios).map(([id, { texto, pide }]) => (
          <button
            key={id}
            className={pedido === id ? 'on' : ''}
            disabled={trabaja || !!pedido}
            onClick={() => pedirCambio(id, pide)}
          >
            {texto}
          </button>
        ))}
        <button
          className={pedido === VERSION ? 'on' : ''}
          disabled={trabaja || !!pedido}
          title={t.otraVersionAyuda}
          onClick={() => pedir(VERSION, () => api(`/api/sessions/${session.id}/version`, {}))}
        >
          {t.otraVersion}
        </button>
        {trabaja && <span className="muted small">{t.agenteTrabajando}</span>}
      </div>
      {error && <span className="bad small">{error}</span>}
    </section>
  )
}
