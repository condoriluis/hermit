import { useCallback, useEffect, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { EXT_PORTADA } from '../../shared/recortes-acciones'
import { api } from './api'
import { Icono } from './Iconos'
import type { InfoPortada } from './PortadaClip'
import { toast } from './Toast'
import './EditorPortada.css'

/**
 * El diálogo de la portada del Editor (Spec 15.B.1, `skills/video-base/PORTADA.md`): la vista grande a su proporción
 * (9:16 o 16:9) con la zona segura del perfil, «Importar imagen» (el servidor la escala y recorta a 1080×1920 o
 * 1280×720 y manda la de antes a la Papelera) y «Pedir al agente que la rehaga», que le escribe al hilo como
 * `EntregaPieza.tsx`. Tras importar, un aviso abajo ofrece «Deshacer». `usePortada` lo junta todo: el Editor pone su
 * `info` en la pista de video (`PortadaClip.tsx`) y su `nodo` en la página.
 */

/** Cuánto se queda el aviso con «Deshacer». */
const AVISO_MS = 8000

/** La zona que se ve en la cuadrícula del perfil, en fracciones del cuadro (`PORTADA.md`). */
const ZONA_VERTICAL = { x: 120 / 1080, y: 300 / 1920, w: 740 / 1080, h: 1050 / 1920 }
/** En la miniatura: nada en el 5 % de cada borde, ni abajo a la derecha, donde YouTube pone la duración. */
const ZONA_HORIZONTAL = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 }

/** El pedido al agente: una portada nueva, hecha como dice `PORTADA.md`. */
const pedidoAlAgente = (vertical: boolean) =>
  vertical
    ? 'Rehaz la portada del video siguiendo skills/video-base/PORTADA.md: un título nuevo de 2 a 5 palabras del gancho, dentro de la zona segura del perfil, y mírala en chico antes de entregarla. Déjala en el mismo archivo de la portada, para que el export la pegue como primer cuadro.'
    : 'Rehaz la miniatura de YouTube del video siguiendo skills/video-base/PORTADA.md (la horizontal, de 1280×720): un título nuevo de 2 a 5 palabras del gancho a un lado y el protagonista al otro, y mírala en chico antes de entregarla. Déjala en el mismo archivo de la miniatura.'

export function usePortada(sesion: string, inicial: InfoPortada | undefined, trabaja: boolean) {
  const [info, setInfo] = useState<InfoPortada | undefined>(inicial)
  const [abierta, setAbierta] = useState(false)
  const [deshacer, setDeshacer] = useState(false)
  // Lo que trae el GET manda cuando cambia (el agente la rehízo, se cambió de hilo).
  const clave = inicial ? `${inicial.existe}|${inicial.url}|${inicial.vertical}` : ''
  const [vista, setVista] = useState(clave)
  if (vista !== clave) {
    setVista(clave)
    setInfo(inicial)
  }
  useEffect(() => {
    if (!deshacer) return
    const t = setTimeout(() => setDeshacer(false), AVISO_MS)
    return () => clearTimeout(t)
  }, [deshacer])

  const importar = useCallback(
    async (archivo: File) => {
      const q = new URLSearchParams({ sesion, nombre: archivo.name })
      const r = await fetch(`/api/recortes/portada?${q}`, { method: 'POST', body: archivo })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error ?? `El servidor respondió ${r.status}`)
      setInfo(d.portada)
      setDeshacer(true)
    },
    [sesion]
  )

  const volver = async () => {
    setDeshacer(false)
    try {
      const d = await api<{ portada: InfoPortada }>('/api/recortes/portada/deshacer', { sesion })
      setInfo(d.portada)
      toast.success(d.portada.existe ? 'Volvió la portada de antes' : 'Quitaste la portada nueva')
    } catch (e) {
      toast.error('No pude deshacer el cambio', { descripcion: mensaje(e) })
    }
  }

  const nodo = (
    <>
      {abierta && info && (
        <DialogoPortada
          sesion={sesion}
          info={info}
          trabaja={trabaja}
          onImportar={importar}
          onCerrar={() => setAbierta(false)}
        />
      )}
      {deshacer && (
        <div className="portada-aviso" role="status">
          <Icono de="palomita" />
          <span>{info?.vertical === false ? 'Miniatura cambiada' : 'Portada cambiada'}</span>
          <button type="button" onClick={volver}>
            <Icono de="deshacer" />
            Deshacer
          </button>
          <button
            type="button"
            className="portada-aviso-cerrar"
            aria-label="Cerrar aviso"
            onClick={() => setDeshacer(false)}
          >
            <Icono de="cerrar" />
          </button>
        </div>
      )}
    </>
  )
  return { info, abrir: () => setAbierta(true), nodo }
}

function DialogoPortada(props: {
  sesion: string
  info: InfoPortada
  trabaja: boolean
  onImportar(archivo: File): Promise<void>
  onCerrar(): void
}) {
  const { info, trabaja } = props
  const caja = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const [zona, setZona] = useState(true)
  const [ocupado, setOcupado] = useState<'' | 'importando' | 'pidiendo'>('')
  const [pedido, setPedido] = useState(false)
  const [error, setError] = useState('')
  const nombre = info.vertical ? 'Portada' : 'Miniatura de YouTube'
  const z = info.vertical ? ZONA_VERTICAL : ZONA_HORIZONTAL

  // El foco entra al diálogo y, al cerrarlo, vuelve a donde estaba (la portada de la pista).
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    caja.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
    return () => antes?.focus?.()
  }, [])

  // Esc cierra; Tab no sale del diálogo. Las teclas no llegan a los atajos del Editor.
  const teclas = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') return props.onCerrar()
    if (e.key !== 'Tab' || !caja.current) return
    const focos = [...caja.current.querySelectorAll<HTMLElement>('button:not(:disabled)')]
    const i = focos.indexOf(document.activeElement as HTMLElement)
    const siguiente = e.shiftKey ? (i <= 0 ? focos.length - 1 : i - 1) : i === focos.length - 1 ? 0 : i + 1
    e.preventDefault()
    focos[siguiente]?.focus()
  }

  async function importar(archivo: File | undefined) {
    if (!archivo) return
    setOcupado('importando')
    setError('')
    try {
      await props.onImportar(archivo)
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado('')
      if (entrada.current) entrada.current.value = ''
    }
  }

  async function pedir() {
    setOcupado('pidiendo')
    setError('')
    try {
      await api(`/api/sessions/${props.sesion}/send`, { text: pedidoAlAgente(info.vertical) })
      setPedido(true)
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado('')
    }
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: el fondo solo cierra con el puntero; con teclado, Esc
    <div
      className="modal-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && props.onCerrar()}
      onKeyDown={teclas}
    >
      <div
        ref={caja}
        className="modal portada-dialogo"
        role="dialog"
        aria-modal="true"
        aria-labelledby="portada-titulo"
      >
        <div className="portada-cabeza">
          <h2 id="portada-titulo">{nombre}</h2>
          <button type="button" className="portada-cerrar" aria-label="Cerrar" onClick={props.onCerrar}>
            <Icono de="cerrar" />
          </button>
        </div>
        <div className={`portada-cuerpo${info.vertical ? '' : ' horizontal'}`}>
          <div className={`portada-vista${info.vertical ? '' : ' horizontal'}`}>
            {info.existe && info.url ? (
              <img src={info.url} alt={`${nombre} actual`} />
            ) : (
              <div className="portada-vista-vacia">
                <Icono de="imagen" />
                <span>Este video aún no tiene {info.vertical ? 'portada' : 'miniatura'}</span>
              </div>
            )}
            {zona && (
              <div className="portada-zona" aria-hidden="true">
                <div
                  className="portada-zona-caja"
                  style={{
                    left: `${z.x * 100}%`,
                    top: `${z.y * 100}%`,
                    width: `${z.w * 100}%`,
                    height: `${z.h * 100}%`
                  }}
                />
                {!info.vertical && <div className="portada-zona-duracion" />}
              </div>
            )}
          </div>
          <div className="portada-lado">
            <p className="portada-dato">
              {info.vertical
                ? '1080 × 1920. Es el primer cuadro del video y lo que se ve en el perfil.'
                : '1280 × 720. Es la miniatura de YouTube: no entra en el video.'}
            </p>
            <button
              type="button"
              className={`portada-interruptor${zona ? ' activo' : ''}`}
              aria-pressed={zona}
              onClick={() => setZona(!zona)}
            >
              <Icono de={zona ? 'ojo' : 'ojoOff'} />
              Zona segura
            </button>
            <p className="portada-nota">
              {info.vertical
                ? 'Lo que se lee en la cuadrícula del perfil: el título y el protagonista van dentro del recuadro.'
                : 'El título y el protagonista, dentro del recuadro y lejos de la esquina de la duración.'}
            </p>
            <div className="portada-acciones">
              <button type="button" className="primary" disabled={!!ocupado} onClick={() => entrada.current?.click()}>
                <Icono de="importar" />
                {ocupado === 'importando' ? 'Importando…' : 'Importar imagen'}
              </button>
              <input
                ref={entrada}
                type="file"
                hidden
                accept={EXT_PORTADA.join(',')}
                onChange={(e) => void importar(e.target.files?.[0])}
              />
              <button type="button" disabled={trabaja || pedido || !!ocupado} onClick={pedir}>
                <Icono de="recargar" />
                {pedido ? 'Pedida al agente' : 'Pedir al agente que la rehaga'}
              </button>
              {trabaja && !pedido && (
                <p className="portada-nota">El agente está trabajando: cuando termine, puedes pedírsela.</p>
              )}
              {pedido && <p className="portada-nota">El agente la está rehaciendo; aquí la verás al terminar.</p>}
            </div>
            {error && (
              <p className="bad small" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
