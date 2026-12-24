import { Icono } from './Iconos'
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
          toast.error('Un cambio no se guardó', { descripcion: edicion.rechazo, duracion: 8000 })
          rechazoVisto(linea.donde.sesion)
        }}
      >
        <Icono de="alerta" />
        <span className="rec-guardado-txt">No se guardó · Ver</span>
      </button>
    )
  return estado === 'error' ? (
    <button
      type="button"
      className="rec-guardado error"
      title={motivo || 'Error al autoguardar · clic para reintentar'}
      onClick={() => void guardarTodo(linea)}
    >
      <Icono de="alerta" />
      <span className="rec-guardado-txt">Error · Reintentar</span>
    </button>
  ) : (
    <span
      className={`rec-guardado ${estado}`}
      title={
        estado === 'guardando'
          ? 'Guardando recortes.json automáticamente…'
          : estado === 'pendiente'
            ? 'Cambios pendientes de autoguardado (clic para guardar ya)'
            : 'Todos los cambios guardados en recortes.json'
      }
      role={estado === 'pendiente' ? 'button' : undefined}
      onClick={estado === 'pendiente' ? () => void guardarTodo(linea) : undefined}
      style={estado === 'pendiente' ? { cursor: 'pointer' } : undefined}
    >
      {estado === 'guardando' && <span className="btn-spinner" aria-hidden="true" />}
      {estado === 'guardado' && <Icono de="palomita" />}
      {estado === 'pendiente' && <Icono de="lapiz" />}
      <span className="rec-guardado-txt">
        {estado === 'guardando' ? 'Guardando…' : estado === 'pendiente' ? 'Sin guardar' : 'Guardado'}
      </span>
    </span>
  )
}
