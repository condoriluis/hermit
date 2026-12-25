import type { LimitesClaude } from '../shared/types.ts'
import { textos } from './textos/index.ts'

/** La respuesta oficial de account/rateLimits/read. Las ventanas no tienen posiciones fijas por duración. */
type Ventana = { usedPercent: number; windowDurationMins?: number | null; resetsAt?: number | null }
type Limite = {
  limitId?: string | null
  limitName?: string | null
  primary?: Ventana | null
  secondary?: Ventana | null
}
export type LimitesCodexRpc = { rateLimits?: Limite | null; rateLimitsByLimitId?: Record<string, Limite> | null }

/** El nombre de una ventana por lo que dura; sin saberlo, por su posición. */
function nombreDe(mins: number | null | undefined, posicion: number): string {
  const t = textos('agentes')
  if (typeof mins !== 'number' || mins <= 0) return posicion === 0 ? t.sesion : t.semana
  if (mins >= 43200) return t.mes
  if (mins >= 10080) return t.semana
  if (mins === 300) return t.sesion5Horas
  return mins >= 60 ? t.sesionHoras(mins / 60) : t.sesionMinutos(mins)
}

/** Convierte todas las cuotas que devuelve Codex al formato que ya usa Hermit para Claude. */
export function ventanasCodex(respuesta: LimitesCodexRpc): LimitesClaude {
  const grupos =
    respuesta.rateLimitsByLimitId && Object.keys(respuesta.rateLimitsByLimitId).length
      ? Object.entries(respuesta.rateLimitsByLimitId)
      : respuesta.rateLimits
        ? [[respuesta.rateLimits.limitId ?? 'codex', respuesta.rateLimits] as const]
        : []
  const ventanas: LimitesClaude['ventanas'] = []
  for (const [id, limite] of grupos) {
    for (const [posicion, v] of [limite.primary, limite.secondary].entries()) {
      if (!v || !Number.isFinite(v.usedPercent)) continue
      const mins = v.windowDurationMins
      const fecha = typeof v.resetsAt === 'number' && v.resetsAt > 0 ? new Date(v.resetsAt * 1000) : undefined
      ventanas.push({
        // Se lee cada vez: la lectura vale un minuto, y en medio puede cambiar el idioma.
        get nombre() {
          const nombre = nombreDe(mins, posicion)
          return id === 'codex' ? nombre : `${nombre} · ${limite.limitName || id}`
        },
        uso: Math.max(0, Math.min(100, v.usedPercent)),
        reinicia: fecha && Number.isFinite(fecha.getTime()) ? fecha.toISOString() : undefined
      })
    }
  }
  return { ventanas }
}
