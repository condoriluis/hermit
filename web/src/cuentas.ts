import { api } from './api'
import type { CuentaClaude as Cuenta } from '../../shared/types'

/**
 * Las cuentas de los agentes (`/api/<proveedor>/cuenta`), una lectura compartida por toda la app: mirarlas lanza el
 * programa de cada agente y tarda segundos, y antes cada componente las pedía por su cuenta — abrir la app lanzaba
 * hasta diez procesos para lo mismo. Se guarda un minuto; `ponerCuenta` deja lo último que devolvió una acción
 * (conectar, cambiar, quitar). Mientras haya un inicio de sesión en curso (`conectando`) no se guarda: hay que ver en
 * cuanto termina. `fresco` (Opciones) la vuelve a mirar sin esperar al minuto.
 */
const UN_MINUTO = 60_000

type Entrada = { valor: Cuenta | null; cuando: number; vuelo?: Promise<Cuenta | null>; vueloFresco?: boolean }
const cuentas = new Map<string, Entrada>()

/** La cuenta de un agente (`claude`, `codex`, `opencode` o uno de los demás). */
export function leerCuenta(proveedor: string, fresco = false): Promise<Cuenta | null> {
  const e = cuentas.get(proveedor)
  // Un vuelo en curso se comparte; el fresco solo se junta con otro fresco (el normal podría traer la copia vieja).
  if (e?.vuelo && (!fresco || e.vueloFresco)) return e.vuelo
  if (!fresco && e && Date.now() - e.cuando < UN_MINUTO && !e.valor?.conectando) return Promise.resolve(e.valor)
  const entrada: Entrada = { valor: e?.valor ?? null, cuando: e?.cuando ?? 0, vueloFresco: fresco }
  const vuelo = api<Cuenta>(`/api/${proveedor}/cuenta${fresco ? '?fresco' : ''}`).then(
    (v) => {
      entrada.valor = v
      entrada.cuando = Date.now()
      entrada.vuelo = undefined
      if (cuentas.get(proveedor) === entrada) cuentas.set(proveedor, entrada)
      return v
    },
    (err) => {
      entrada.vuelo = undefined
      entrada.cuando = 0 // que el próximo la vuelva a intentar, no sirva lo viejo
      if (cuentas.get(proveedor) === entrada) cuentas.set(proveedor, entrada)
      throw err
    }
  )
  entrada.vuelo = vuelo
  cuentas.set(proveedor, entrada)
  return vuelo
}

/** Lo que devolvió una acción sobre la cuenta (conectar, usar, quitar…): queda como la última vista. */
export function ponerCuenta(proveedor: string, cuenta: Cuenta | null) {
  cuentas.set(proveedor, { valor: cuenta, cuando: Date.now() })
}
