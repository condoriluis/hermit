import { useEffect, useState } from 'react'
import { filaDeVideo } from './fila-herramienta'
import { duration, lineaDeSubagente, modeloDeSubagente, type EstadoSubagente, type Subagente } from './items'
import { Icono } from './Iconos'
import { rico, useTextos } from './idioma'
import { Logo } from './Logos'
import { textos } from './textos/index'

/**
 * Los subagentes como en T3 Code: cada uno es una fila con su estado, lo último que hace y su tiempo, y los que el
 * agente lanza juntos van en un grupo. Abrir uno enseña lo suyo en el chat (`Timeline`) y su barra en el sitio del
 * compositor. `proveedor` es el del hilo: sus subagentes son del mismo.
 */

const PUNTO: Record<EstadoSubagente, string> = { running: 'running', completed: 'ok', failed: 'error', stopped: '' }

function Avatar({ proveedor, estado }: { proveedor: string; estado?: EstadoSubagente }) {
  return (
    <span className="sub-avatar">
      <Logo de={proveedor} chico />
      {estado && <span className={`dot ${PUNTO[estado]}`} />}
    </span>
  )
}

/** Lo que lleva o lo que tardó; mientras trabaja, cuenta solo. Sin `desde` (un hilo de antes) no se sabe. */
function Tiempo({ desde, hasta, vivo }: { desde?: number; hasta?: number; vivo: boolean }) {
  const [ahora, setAhora] = useState(Date.now)
  useEffect(() => {
    if (!vivo) return
    const t = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [vivo])
  const fin = vivo ? ahora : hasta
  return desde && fin ? <>{duration(fin - desde)}</> : null
}

export function FilaSubagente({
  s,
  proveedor,
  enVideo,
  onAbrir
}: {
  s: Subagente
  proveedor: string
  enVideo?: boolean
  onAbrir(id: string): void
}) {
  const estado = useTextos('chat').estados[s.estado]
  const linea = lineaDeSubagente(s, enVideo ? filaDeVideo : undefined)
  return (
    <button
      className={`sub-fila ${s.estado}`}
      data-sub={s.id}
      title={[modeloDeSubagente(s), estado].filter(Boolean).join(' · ')}
      onClick={() => onAbrir(s.id)}
    >
      <Avatar proveedor={proveedor} estado={s.estado} />
      <span className="sub-texto">
        <span className="sub-titulo">
          <b>{s.titulo}</b>
          {linea && s.estado !== 'completed' && <small>{estado}</small>}
        </span>
        <span className="sub-linea">{linea || estado}</span>
      </span>
      <span className="sub-tiempo">
        <Tiempo desde={s.desde} hasta={s.hasta} vivo={s.estado === 'running'} />
      </span>
      <Icono de="siguiente" className="sub-flecha" />
    </button>
  )
}

/** Cuántos van en cada estado: «1 trabajando · 2 listos». */
function resumen(subs: Subagente[]) {
  const { cuantos } = textos('chat')
  return (['running', 'completed', 'failed', 'stopped'] as const)
    .map((estado) => [subs.filter((s) => s.estado === estado).length, cuantos[estado]] as const)
    .filter(([n]) => n)
    .map(([n, decir]) => decir(n))
    .join(' · ')
}

/** Los que el agente lanzó juntos, plegados en una fila. Su tiempo va del primero que empezó al último que acabó. */
export function GrupoSubagentes({
  subs,
  proveedor,
  enVideo,
  abierto,
  onPlegar,
  onAbrir
}: {
  subs: Subagente[]
  proveedor: string
  enVideo?: boolean
  abierto: boolean
  onPlegar(abierto: boolean): void
  onAbrir(id: string): void
}) {
  const t = useTextos('chat')
  const vivo = subs.some((s) => s.estado === 'running')
  const fallo = subs.some((s) => s.estado === 'failed')
  const sabido = subs.every((s) => s.desde)
  const desde = sabido ? Math.min(...subs.map((s) => s.desde!)) : undefined
  const hasta = sabido && !vivo && subs.every((s) => s.hasta) ? Math.max(...subs.map((s) => s.hasta!)) : undefined
  return (
    <div className={`sub-grupo ${abierto || vivo ? 'activo' : ''}`}>
      <button className="sub-fila" aria-expanded={abierto} onClick={() => onPlegar(!abierto)}>
        <span className="sub-avatares">
          {subs.slice(0, 3).map((s) => (
            <Avatar key={s.id} proveedor={proveedor} />
          ))}
          {subs.length > 3 && <span className="sub-mas">+{subs.length - 3}</span>}
        </span>
        <span className="sub-texto">
          <span className="sub-titulo">
            <b>{t.subagentes(subs.length)}</b>
          </span>
          <span className={`sub-linea ${vivo ? 'vivo' : fallo ? 'bad' : ''}`}>{resumen(subs)}</span>
        </span>
        <span className="sub-tiempo">
          <Tiempo desde={desde} hasta={hasta} vivo={vivo} />
        </span>
        <Icono de="siguiente" className="sub-flecha plegable" />
      </button>
      {abierto && (
        <div className="sub-lista">
          {subs.map((s) => (
            <FilaSubagente key={s.id} s={s} proveedor={proveedor} enVideo={enVideo} onAbrir={onAbrir} />
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * En el sitio del compositor mientras se ve un subagente, como en T3 Code: su modelo, cómo va y la vuelta al hilo. No
 * se le escribe: trabaja por su cuenta y le contesta al agente.
 */
export function BarraSubagente({ s, proveedor, onVolver }: { s: Subagente; proveedor: string; onVolver(): void }) {
  const t = useTextos('chat')
  const vivo = s.estado === 'running'
  const acabo = s.estado === 'completed' && s.desde && s.hasta
  return (
    <div className="session-composer">
      <div className="sub-barra">
        <Avatar proveedor={proveedor} estado={s.estado} />
        {s.modelo && <b>{s.modelo.charAt(0).toUpperCase() + s.modelo.slice(1)}</b>}
        {s.esfuerzo && <span className="muted">{s.esfuerzo}</span>}
        <span className="sub-barra-estado">
          {rico(vivo && s.desde ? t.lleva : acabo ? t.tardo : '<estado/>', {
            // Solo el estado: con el reloj dentro, el lector lo leería cada segundo.
            estado: () => <span role="status">{t.estados[s.estado]}</span>,
            tiempo: () => <Tiempo desde={s.desde} hasta={s.hasta} vivo={vivo} />
          })}
        </span>
        <span className="sub-barra-suya">{t.porSuCuenta}</span>
        <button className="sub-volver" onClick={onVolver}>
          <Icono de="izquierda" />
          {t.volverAlHilo}
        </button>
      </div>
    </div>
  )
}
