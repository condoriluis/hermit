import type { Item } from './items'
import { textos } from './textos/index'

/**
 * «Ir al final»: cuándo el chat está al final y cuántos mensajes llegaron desde que se subió a leer. Sin React ni página,
 * probado en `ir-al-final.test.ts`; lo usa `Timeline.tsx`.
 */

/** A menos de esto del final, el chat sigue pegado abajo mientras el agente escribe. */
const MARGEN = 80

export const alFinal = (el: Pick<Element, 'scrollHeight' | 'scrollTop' | 'clientHeight'>) =>
  el.scrollHeight - el.scrollTop - el.clientHeight < MARGEN

/** Desde dónde se subió a leer: el último mensaje que había, y la primera fila que se veía, que no se quita mientras. */
export type Arriba = { visto?: string; desde: number }

/** Los tuyos y los del agente, no sus pasos ni lo que piensa. Lo de un subagente solo cuenta con él abierto. */
const esMensaje = (i: Item, enSubagente: boolean) =>
  i.kind === 'user' || (i.kind === 'text' && (enSubagente || !i.parent) && !!i.text.trim())

export const ultimoVisto = (lista: Item[], enSubagente = false) => lista.findLast((i) => esMensaje(i, enSubagente))?.key

/** Los mensajes que hay detrás del último que se vio. Uno que solo creció no cuenta. */
export function cuantosNuevos(lista: Item[], visto: string | undefined, enSubagente = false): number {
  const donde = visto === undefined ? -1 : lista.findLastIndex((i) => i.key === visto)
  // El historial se volvió a pedir y ya no está: no se sabe, y no se inventa.
  if (visto !== undefined && donde < 0) return 0
  return lista.slice(donde + 1).filter((i) => esMensaje(i, enSubagente)).length
}

export const textoIrAlFinal = (n: number) => (n ? textos('chat').irAlFinalNuevos(n) : textos('chat').irAlFinal)
