import { Icono } from './Iconos'
import { useTextos } from './idioma'
import { guardarEdicion, rechazoVisto, useEstadoEdicion } from './edicion'
import { toast } from './Toast'
import type { EstadoGuardado } from '../../shared/editor-clips'
import type { Donde } from './archivos'

/** Lo guardado de la línea de tiempo (`recortes.json`) y de quién es. La edición a mano la lleva `edicion.ts`. */
type GuardadoLinea = {
  donde: Donde
  estadoGuardado: EstadoGuardado
  errorGuardado?: string
  onGuardarAhora: () => Promise<boolean>
}

/** Guarda ya lo que falte de las dos: la línea de tiempo y la edición a mano. `false` si algo no quedó guardado. */
export async function guardarTodo({ donde, estadoGuardado, onGuardarAhora }: GuardadoLinea): Promise<boolean> {
  const linea = estadoGuardado === 'guardado' || (await onGuardarAhora())
  return (await guardarEdicion(donde.sesion)) && linea
}

/** De peor a mejor. */
const ESTADOS: EstadoGuardado[] = ['error', 'pendiente', 'guardando', 'guardado']

/** La píldora del autoguardado: lo peor de la línea de tiempo y la edición a mano. Esta la oye ella, sin el monitor. */
export function PildoraGuardado(linea: GuardadoLinea) {
  const t = useTextos('linea').guardado
  const base = useTextos('base')
  const edicion = useEstadoEdicion(linea.donde.sesion)
  const estado = ESTADOS.find((e) => e === linea.estadoGuardado || e === edicion.estado)
  const motivo = linea.errorGuardado || edicion.fallo
  // Un cambio que el servidor no aceptó ya se quitó: no hay qué reintentar, solo el motivo, hasta que se vea.
  if (estado !== 'error' && edicion.rechazo)
    return (
      <button
        type="button"
        className="rec-guardado error"
        title={edicion.rechazo}
        onClick={() => {
          toast.error(t.unCambioNo, { descripcion: edicion.rechazo, duracion: 8000 })
          rechazoVisto(linea.donde.sesion)
        }}
      >
        <Icono de="alerta" />
        <span className="rec-guardado-txt">{t.noSeGuardo}</span>
      </button>
    )
  return estado === 'error' ? (
    <button
      type="button"
      className="rec-guardado error"
      title={motivo || t.errorAyuda}
      onClick={() => void guardarTodo(linea)}
    >
      <Icono de="alerta" />
      <span className="rec-guardado-txt">{t.error}</span>
    </button>
  ) : (
    <span
      className={`rec-guardado ${estado}`}
      title={estado === 'guardando' ? t.guardandoAyuda : estado === 'pendiente' ? t.pendienteAyuda : t.listoAyuda}
      role={estado === 'pendiente' ? 'button' : undefined}
      onClick={estado === 'pendiente' ? () => void guardarTodo(linea) : undefined}
      style={estado === 'pendiente' ? { cursor: 'pointer' } : undefined}
    >
      {estado === 'guardando' && <span className="btn-spinner" aria-hidden="true" />}
      {estado === 'guardado' && <Icono de="palomita" />}
      {estado === 'pendiente' && <Icono de="lapiz" />}
      <span className="rec-guardado-txt">
        {estado === 'guardando' ? base.guardando : estado === 'pendiente' ? t.pendiente : t.listo}
      </span>
    </span>
  )
}
