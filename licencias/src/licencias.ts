/**
 * La clave de Hermit: su forma (`CLAVE`, `EQUIPO`, `letras`), hasta cuándo abre (`vigencia`), quién es fundadora para
 * siempre (`esFundador`) y si quien pregunta apoya hoy (`apoya`). El resto del cobro sigue en `index.ts`.
 */
import { DIA, type Env, type Fila } from './comun.ts'

/** Sin internet, Hermit sigue abierta hasta una semana desde la última respuesta. */
const SIN_CONEXION = 7 * DIA
/** 32 letras y números sin los que se confunden (0, 1, I, O). */
const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const CLAVE = /^HERMIT(-[2-9A-HJ-NP-Z]{4}){4}$/
export const EQUIPO = /^[\w-]{8,64}$/
/**
 * Si una fila de `licencias` hace fundadora a su correo, para siempre: un apoyo de los primeros que se llegó a pagar, o
 * un lugar gratis de por vida que sigue en pie. `t` es el nombre de la tabla en la consulta.
 */
export function esFundador(t: string) {
  return `((${t}.fundador = 1 AND ${t}.autorizada IS NOT NULL) OR (${t}.plan = 'gratis' AND ${t}.estado = 'gratis'))`
}
/**
 * Si quien pregunta apoya hoy: la app manda su clave y su computadora (`x-hermit-clave`, `x-hermit-equipo`), y la clave
 * es de un apoyo vigente (mensual, anual o un lugar gratis de por vida), en esa computadora.
 */
export async function apoya(req: Request, env: Env): Promise<boolean> {
  const clave = (req.headers.get('x-hermit-clave') ?? '').replace(/\s+/g, '').toUpperCase()
  const equipo = req.headers.get('x-hermit-equipo') ?? ''
  if (!CLAVE.test(clave) || !EQUIPO.test(equipo)) return false
  const f = await env.DB.prepare(
    "SELECT l.estado, l.pagado_hasta FROM licencias l JOIN equipos e ON e.clave = l.clave WHERE l.clave = ? AND e.equipo = ? AND l.plan IN ('mensual', 'anual', 'gratis')"
  )
    .bind(clave, equipo)
    .first<Pick<Fila, 'estado' | 'pagado_hasta'>>()
  return !!f && vigencia(f, Date.now()).activa
}

/**
 * Si abre Hermit y hasta cuándo, sin volver a preguntar. Autorizada, abre mientras PayPal la mantenga así
 * (reintentan los cobros que fallan y la cancela si no puede); cancelada, en pausa o pagada de una vez, hasta el fin de
 * lo pagado. Un lugar gratis abre siempre.
 */
export function vigencia(f: Pick<Fila, 'estado' | 'pagado_hasta'>, ahora: number): { activa: boolean; hasta: number } {
  const pagado = f.pagado_hasta ? Date.parse(f.pagado_hasta) : 0
  if (f.estado === 'authorized' || f.estado === 'gratis') return { activa: true, hasta: ahora + SIN_CONEXION }
  if (pagado > ahora) return { activa: true, hasta: Math.min(pagado, ahora + SIN_CONEXION) }
  return { activa: false, hasta: ahora }
}

/** `n` letras y números al azar de `ALFABETO` (5 bits cada uno). */
export function letras(n: number): string {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ALFABETO[b % 32]).join('')
}
