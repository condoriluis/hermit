import type { Resumen } from './eventos'
import { compact, duration } from './items'
import { textos } from './textos/index.ts'

/** Un dato del gasto de un hilo, para su cabecera: suelto si cabe, o en el menú de su botón (`GastoDelHilo.tsx`). */
export type DatoDelGasto = {
  id: 'tiempo' | 'costo' | 'flow' | 'leidos' | 'escritos'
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
  const t = textos('composer').gasto
  const datos: DatoDelGasto[] = []
  if (r.ms > 0) datos.push({ id: 'tiempo', nombre: t.tiempo, valor: duration(r.ms) })
  if (r.cost > 0 || r.sinCosto > 0)
    datos.push({
      id: 'costo',
      nombre: t.costo,
      valor: `${r.sinCosto ? '≥ ' : ''}$${r.cost.toFixed(2)}`,
      nota: r.sinCosto ? t.sinCosto(r.sinCosto) : undefined
    })
  if (r.flowCreditos > 0)
    datos.push({
      id: 'flow',
      nombre: 'Google Flow',
      valor: t.creditos(r.flowCreditos),
      suelto: t.creditosDeFlow(r.flowCreditos),
      nota: t.videosDeFlow(r.flowVideos)
    })
  if (r.read > 0)
    datos.push({ id: 'leidos', nombre: t.leidos, valor: compact(r.read), suelto: t.tokensLeidos(compact(r.read)) })
  if (r.out > 0)
    datos.push({ id: 'escritos', nombre: t.escritos, valor: compact(r.out), suelto: t.tokensEscritos(compact(r.out)) })
  const delBoton = datos.find((d) => d.id === 'costo') ?? datos[0]
  if (delBoton) delBoton.enBoton = true
  return datos
}
