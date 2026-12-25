import { useState } from 'react'
import { encender, encendido, notificar, sonar, usePermiso } from './avisos'
import { Interruptor } from './OpcionesBase'
import { Icono } from './Iconos'
import { rico, useTextos } from './idioma'

/**
 * Los avisos de cuando un hilo termina o te necesita mientras miras otra cosa (`avisos.ts`). En la ventana de Hermit ya
 * tienen permiso; en Edge, encenderlas se lo pide, y si lo niega se dice dónde dárselo.
 */
export function Avisos() {
  const t = useTextos('opciones').avisos
  const [permiso, setPermiso] = usePermiso()
  const [quiere, setQuiere] = useState(() => encendido('notificaciones'))
  const [sonido, setSonido] = useState(() => encendido('sonido'))
  // Lo que se enseña debajo: cómo darle el permiso, tras intentarlo sin él; qué mirar en Windows, tras la de prueba.
  const [ayuda, setAyuda] = useState<'permiso' | 'windows' | null>(null)
  const activas = quiere && permiso === 'granted'

  // Encenderlas manda una de prueba, como encender el sonido lo hace sonar: así no hacen falta botones para probar.
  async function cambiar(si: boolean) {
    encender('notificaciones', si)
    setQuiere(si)
    setAyuda(null)
    if (!si || permiso === 'sin-api') return
    const p = permiso === 'default' ? await Notification.requestPermission() : permiso
    setPermiso(p)
    if (p !== 'granted') return setAyuda('permiso')
    void notificar({ titulo: t.prueba, cuerpo: t.pruebaCuerpo, ids: [] })
    setAyuda('windows')
  }

  return (
    <div className="item">
      <div className="fila">
        <span className="logo" aria-hidden>
          <Icono de="campana" />
        </span>
        <div className="fila-nombre">
          <strong>{t.titulo}</strong>
          <span>{t.detalle}</span>
        </div>
        {permiso === 'denied' && <span className="estado falta">{t.bloqueadas}</span>}
        <Interruptor on={activas} disabled={permiso === 'sin-api'} onCambiar={cambiar} etiqueta={t.notificacion} />
        <Interruptor
          on={sonido}
          onCambiar={(si) => (encender('sonido', si), setSonido(si), si && sonar())}
          etiqueta={t.sonido}
        />
      </div>
      {ayuda === 'permiso' && (
        <p className="small fila-extra">
          {rico(t.permiso, {
            mono: (x) => <span className="mono">{x}</span>,
            sitio: () => <span className="mono">{location.origin}</span>
          })}
        </p>
      )}
      {ayuda === 'windows' && (
        <p className="muted small fila-extra">{t.noSalio(window.hermit ? 'Hermit' : 'Microsoft Edge')}</p>
      )}
    </div>
  )
}
