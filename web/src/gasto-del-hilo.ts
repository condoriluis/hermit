import type { Resumen } from './eventos'
import { compact, duration } from './items'

/** Un dato del gasto de un hilo, para su cabecera: suelto si cabe, o en el menú de su botón (`GastoDelHilo.tsx`). */
export type DatoDelGasto = {
  nombre: string
  valor: string
  /** Cómo se lee suelto, sin el nombre al lado. */
  suelto?: string
  nota?: string
  /** El que se lee en el botón: el costo y, si no hay, el primero. */
  enBoton?: boolean
}

/** Lo que gastó un hilo: solo lo que tiene. */
export function gastoDelHilo(r: Resumen): DatoDelGasto[] {
  const datos: DatoDelGasto[] = []
  if (r.ms > 0) datos.push({ nombre: 'Tiempo de trabajo', valor: duration(r.ms) })
  if (r.cost > 0 || r.sinCosto > 0)
    datos.push({
      nombre: 'Costo',
      valor: `${r.sinCosto ? '≥ ' : ''}$${r.cost.toFixed(2)}`,
      nota: r.sinCosto
        ? `Sin contar ${r.sinCosto === 1 ? 'un turno' : `${r.sinCosto} turnos`} sin costo: se cortaron antes de saberlo, fueron el primero tras retomar el hilo o su modelo de Codex no tenía precio`
        : undefined
    })
  if (r.flowCreditos > 0)
    datos.push({
      nombre: 'Google Flow',
      valor: `${r.flowCreditos} créditos`,
      suelto: `${r.flowCreditos} créditos de Flow`,
      nota: `${r.flowVideos} ${r.flowVideos === 1 ? 'video' : 'videos'} de Google Flow en este chat`
    })
  if (r.read > 0)
    datos.push({ nombre: 'Tokens leídos', valor: compact(r.read), suelto: `${compact(r.read)} tokens leídos` })
  if (r.out > 0)
    datos.push({ nombre: 'Tokens escritos', valor: compact(r.out), suelto: `${compact(r.out)} tokens escritos` })
  const delBoton = datos.find((d) => d.nombre === 'Costo') ?? datos[0]
  if (delBoton) delBoton.enBoton = true
  return datos
}
