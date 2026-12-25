import { useEffect, useState } from 'react'
import { api } from './api'
import { VENTA } from '../../shared/venta'
import { Icono, esIcono } from './Iconos'
import { useTextos } from './idioma'
import './Marco.css'

/** Un hilo que terminó o te espera sin que lo miraras, para la campana de la cabecera. */
export interface Terminado {
  id: string
  titulo: string
  tarjeta?: string
  icono?: string
  error: boolean
  espera: boolean
}

/**
 * La campana de la cabecera: lo que terminó o te espera sin que lo miraras, y los avisos de la comunidad sin leer.
 * Su botón lleva la misma pinta que los demás de la cabecera (`topbar-btn`/`topbar-cuenta`).
 */
export function CampanaAvisos({
  terminadas,
  avisosComunidad,
  alAbrir,
  alComunidad
}: {
  /** Los hilos que terminaron o esperan sin verse, del más nuevo al más viejo. */
  terminadas: Terminado[]
  /** Los avisos de la comunidad sin leer. */
  avisosComunidad: number
  alAbrir(id: string): void
  alComunidad(): void
}) {
  const t = useTextos('marco')
  const [notif, setNotif] = useState(false)

  useEffect(() => {
    if (!notif) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setNotif(false)
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [notif])

  const total = terminadas.length + avisosComunidad
  const mostradas = terminadas.slice(0, 8)

  return (
    <div className="topbar-campana">
      <button
        className={`topbar-btn${notif ? ' on' : ''}`}
        title={total ? t.sinVer(total) : t.notificaciones}
        aria-label={t.notificaciones}
        onClick={() => setNotif(!notif)}
      >
        <Icono de="campana" />
        {total > 0 && <span className="topbar-cuenta">{total > 99 ? '99+' : total}</span>}
      </button>
      {notif && (
        <>
          <div className="menu-backdrop" onClick={() => setNotif(false)} />
          <div className="notif-panel" role="dialog" aria-label={t.notificaciones}>
            {!total ? (
              <p className="notif-vacio">{t.alDia}</p>
            ) : (
              <>
                {mostradas.map((h) => (
                  <button
                    key={h.id}
                    className="notif-item"
                    onClick={() => {
                      setNotif(false)
                      alAbrir(h.id)
                    }}
                  >
                    <span className="notif-icono">
                      <Icono de={h.icono && esIcono(h.icono) ? h.icono : 'hilo'} />
                    </span>
                    <span className="notif-texto">
                      <span className="notif-titulo">{h.titulo}</span>
                      <span className={`notif-detalle${h.error ? ' mal' : ''}`}>
                        {h.error ? t.conError : h.espera ? t.teEspera : t.termino}
                        {h.tarjeta ? ` · ${h.tarjeta}` : ''}
                      </span>
                    </span>
                  </button>
                ))}
                {terminadas.length > mostradas.length && (
                  <p className="notif-mas">{t.masEnLaBarra(terminadas.length - mostradas.length)}</p>
                )}
                {avisosComunidad > 0 && (
                  <button
                    className="notif-item"
                    onClick={() => {
                      setNotif(false)
                      alComunidad()
                    }}
                  >
                    <span className="notif-icono">
                      <Icono de="personas" />
                    </span>
                    <span className="notif-texto">
                      <span className="notif-titulo">{t.comunidad}</span>
                      <span className="notif-detalle">{t.avisosSinLeer(avisosComunidad)}</span>
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/**
 * El estado, fijo abajo de la barra lateral: si el backend responde y el botón que aplica sus cambios (en la app que
 * se vende no hay nada que reiniciar: llega con una versión nueva).
 */
export function BarraEstado({
  connected,
  fallo,
  trabajando,
  nombres
}: {
  connected: boolean
  /** Por qué no se pudo leer el estado la última vez (vacío si va bien). */
  fallo: string
  trabajando: number
  /** Los títulos de los hilos que trabajan, para el tooltip. */
  nombres: string[]
}) {
  const t = useTextos('marco')
  const [error, setError] = useState('')

  return (
    <div className="estado-barra estado-pie">
      <div className="estado-izq">
        <span className={`dot ${connected ? 'ok' : 'bad'}`} />
        <span className="estado-texto">{connected ? t.enLinea : t.reconectando}</span>
        {trabajando > 0 && (
          <span className="estado-tareas" title={nombres.join('\n')}>
            {t.trabajan(trabajando)}
          </span>
        )}
        {!VENTA && (
          <button
            className="estado-btn"
            disabled={trabajando > 0 || !connected}
            title={trabajando ? t.reiniciarOcupado : t.reiniciarAyuda}
            onClick={() => api('/api/restart', {}).catch((e) => setError(e.message))}
          >
            {t.reiniciar}
          </button>
        )}
        {(error || fallo) && (
          <span className="bad estado-error" title={error || fallo}>
            {error || fallo}
          </span>
        )}
      </div>
    </div>
  )
}
