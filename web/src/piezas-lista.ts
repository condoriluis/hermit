import type { PiezasDeTodos } from '../../shared/types'
import { api } from './api'
import { escuchar } from './senales'

/**
 * La última lista de piezas terminadas (`GET /api/piezas`), fuera de las galerías: al volver a una se ve en el acto
 * mientras llega la nueva. Es una sola para todas, la misma por muchas visitas que haya, y cada lista nueva ocupa el sitio
 * de la anterior. Quien la dibuja es `usePiezas` (`Piezas.tsx`).
 *
 * Los pedidos van numerados: una respuesta que llega tarde no quita la de un pedido posterior.
 */

export interface EstadoLista {
  lista: PiezasDeTodos | null
  /** El número del pedido que trajo `lista`; 0, ninguno. */
  n: number
  /**
   * El primer pedido que ya sabe lo último que se cambió desde aquí. Con `n` menor, la lista puede traer algo que se acaba
   * de borrar: la galería abierta la conserva, pero al abrir otra se espera a la nueva.
   */
  minima: number
  /** Por qué falló el último pedido; vacío si no falló. */
  error: string
}

/** Cuánto se espera antes de volver a pedirla: lo que llega junto (una acción y su aviso) se pide una sola vez. */
const JUNTOS = 300

let estado: EstadoLista = { lista: null, n: 0, minima: 0, error: '' }
let pedidos = 0
let espera: ReturnType<typeof setTimeout> | undefined
/** Lo borrado desde aquí, con el primer pedido que ya no lo trae. */
const borradas = new Map<string, number>()
const oyentes = new Set<() => void>()
let atendiendo = false

function poner(cambio: Partial<EstadoLista>) {
  estado = { ...estado, ...cambio }
  for (const f of oyentes) f()
}

const sinBorradas = (l: PiezasDeTodos): PiezasDeTodos =>
  borradas.size ? { ...l, piezas: l.piezas.filter((p) => !borradas.has(p.ruta)) } : l

export const estadoLista = () => estado

/** Avisa de cada cambio. Al irse la última galería solo sigue en marcha lo que hace falta para saber qué se borró. */
export function oirLista(f: () => void): () => void {
  oyentes.add(f)
  if (!atendiendo) {
    // Para siempre: un borrado puede acabar cuando ya se salió de la galería.
    atendiendo = true
    escuchar('videos', (d) => cambioPropio(d?.borrada))
  }
  return () => {
    oyentes.delete(f)
    if (oyentes.size) return
    if (estado.n >= estado.minima) clearTimeout(espera)
    estado = { ...estado, error: '' }
  }
}

/** Pide la lista ahora. */
export function pedirLista() {
  clearTimeout(espera)
  const n = ++pedidos
  api<PiezasDeTodos>('/api/piezas').then(
    (r) => {
      if (n < estado.n) return
      for (const [ruta, desde] of borradas) if (n >= desde) borradas.delete(ruta)
      // Si el último pedido ya falló, uno anterior que llega después no quita el aviso.
      poner({ lista: sinBorradas(r), n, ...(n === pedidos ? { error: '' } : {}) })
    },
    // Con otro pedido en camino, lo que se dice es lo de ese; sin nadie mirando, nada.
    (e: Error) => n === pedidos && oyentes.size > 0 && poner({ error: e.message })
  )
}

/** La vuelve a pedir en un momento, junto con lo que llegue mientras tanto. */
export function pedirListaLuego() {
  clearTimeout(espera)
  espera = setTimeout(pedirLista, JUNTOS)
}

/** Algo cambió desde la página: la lista que hay ya no vale para abrir otra galería. La `borrada` sale en el acto. */
export function cambioPropio(borrada?: string) {
  const siguiente = pedidos + 1
  if (borrada) {
    borradas.set(borrada, siguiente)
    if (estado.lista) poner({ lista: sinBorradas(estado.lista) })
  } else poner({ minima: siguiente })
  pedirListaLuego()
}
