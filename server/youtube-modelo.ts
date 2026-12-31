import type { Model } from '../shared/types.ts'
import { falla } from './http.ts'

/** Las recomendaciones usan exclusivamente el modelo elegido en la revisión, validado contra el catálogo de Hermit. */
export function modeloYoutube(
  pedido: { model?: unknown; effort?: unknown },
  modelos: Model[]
): { model: string; effort?: string } {
  if (typeof pedido.model !== 'string' || !pedido.model) throw falla(400, 'youtube', 'faltaModelo')
  const modelo = modelos.find((m) => m.id === pedido.model)
  if (!modelo) throw falla(400, 'youtube', 'modeloDesconocido')
  if (pedido.effort !== undefined && (typeof pedido.effort !== 'string' || !modelo.efforts.includes(pedido.effort)))
    throw falla(400, 'youtube', 'esfuerzoInvalido')
  return { model: modelo.id, effort: typeof pedido.effort === 'string' ? pedido.effort : modelo.defaultEffort }
}
