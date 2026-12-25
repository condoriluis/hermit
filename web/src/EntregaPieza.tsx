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
  principal?: boolean
}
/** Lo que se entrega de cada tipo: sus frases, y los cambios que se piden de un clic, están en `entrega` del diccionario. */
type Tipo = keyof ReturnType<typeof textos<'composer'>>['entrega']

/** Por extensión de archivo: qué botón le toca (las que no están, no se entregan). */
const BOTONES_PRESENTACION: Record<string, Boton> = {
  '.pptx': { baja: 'powerpoint', principal: true },
  '.pdf': { baja: 'pdf' }
}

const BOTONES_IMAGEN: Record<string, Boton> = {
  '.png': { baja: 'imagen' },
  '.jpg': { baja: 'imagen' },
  '.jpeg': { baja: 'imagen' },
  '.webp': { baja: 'imagen' }
}

/** Un artículo no se baja: se ve publicado, en su dirección (`publicado.json`). */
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
  archivos,
  entregada
}: {
  session: SessionMeta
  card: Card
  carpeta: string
  archivos: Archivo[]
  /** Su etapa Entrega está hecha. */
  entregada: boolean
}) {
  const t = useTextos('composer')
  const tipo = card.produce && card.produce in BOTONES ? (card.produce as Tipo) : 'presentacion'
  const botones = BOTONES[tipo]
  const suyo = t.entrega[tipo]
  const esArticulo = tipo === 'articulo'
  const [pedido, setPedido] = useState('')
  const [error, setError] = useState('')
  // La dirección pública del artículo, de su `publicado.json` (la API del blog de Opciones → Artículos + el slug). Lo
  // escribe el agente: solo se enlaza si es una dirección web.
  const [publicado, setPublicado] = useState<string>()
  const trabaja = session.running || !!session.background?.length || !!session.pendiente
  // Se vuelve a leer al publicarlo otra vez (cambia su vista previa) y al acabar el turno. Con la hora en la dirección:
  // el navegador guarda los archivos para siempre, y daría la de antes.
  const entregado = archivos.map((a) => `${a.ruta} ${a.t}`).join('\n')
  useEffect(() => {
    if (!esArticulo) return
    let vigente = true
    const poner = (url?: unknown) =>
      vigente && setPublicado(typeof url === 'string' && /^https?:\/\//i.test(url) ? url : undefined)
    api<{ url?: unknown }>(urlSesion(session.id, 'publicado.json', { t: Date.now() }))
      .then((p) => poner(p.url))
      .catch(() => poner())
    return () => {
      vigente = false
    }
  }, [esArticulo, session.id, entregado, trabaja])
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
  // Un artículo y una publicación pueden no traer nada que bajar: su caja sale al acabar la Entrega.
  const sale = esArticulo || tipo === 'publicacion' ? entregada : entregas.length > 0
  if (!sale) return null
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
          return (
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
          )
        })}
        {publicado && (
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
