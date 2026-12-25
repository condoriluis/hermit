import type { Dicho } from '../errores.ts'

/** Un modelo del catálogo de Claude Code o Codex. Los ids de Codex llevan `codex:`. */
export interface Model {
  id: string
  label: string
  efforts: string[]
  defaultEffort?: string
  /** Los de OpenCode y Pi que no son gratis: lo que cuestan, en dólares por millón de tokens. OpenCode lo cobra del saldo de la cuenta. */
  precio?: string
}

/** `GET /api/claude/version` (y la de Codex y OpenCode): la versión que trae Hermit. `null` si no está instalado. */
export interface VersionClaude {
  instalada: string | null
}

/**
 * `GET /api/agentes/al-dia`: los agentes ya bajados que tienen versión nueva (`de` → `a`), mientras se ponen al día, en
 * cuál va (`actualizando`), y lo que falló la última vez. Lo enseña «Actualizar los agentes», arriba del hilo nuevo.
 */
export interface AgentesAlDia extends Dicho {
  nuevos: { id: string; nombre: string; de: string; a: string; pesa: string }[]
  actualizando?: string
  error?: string
}

/**
 * `GET /api/agentes`: si el programa de un agente ya se bajó (`server/agentes.ts`). Se baja la primera vez que alguien
 * lo elige; `pesa` lo dice antes.
 */
export interface EstadoAgente extends Dicho {
  nombre: string
  instalado: boolean
  instalando: boolean
  error?: string
  pesa: string
}

/**
 * `GET /api/claude/cuenta`: con qué cuenta trabaja Claude Code en esta computadora. `conectando` es el inicio de sesión en
 * curso, con el enlace de respaldo por si el navegador no se abrió; `error`, por qué falló el último.
 */
export interface CuentaClaude extends Dicho {
  conectada: boolean
  /** El correo de la cuenta, o de dónde sale la llave de API. */
  quien?: string
  /** `pro`, `max`… */
  plan?: string
  /** `codigo`: el que OpenCode pide confirmar en su página al autorizar. `arranque`: el agente aún arranca (`Arranque.tsx`). */
  conectando?: { url?: string; codigo?: string; arranque?: { desde: number; dura: number } }
  error?: string
  /** La llave de API guardada, si la hay (`server/acceso.ts`); `activa`, si se paga con ella en vez de con la cuenta. */
  llave?: LlaveAgente
  /** OpenCode recuerda cada cuenta que se conectó, y trabaja con la activa: así se cambia de una a otra. */
  cuentas?: { id: string; quien: string; activa: boolean }[]
  /** Dónde se ven el saldo y el uso de la cuenta, en su página (OpenCode). */
  uso?: string
  /**
   * Pi: las llaves de API guardadas en Hermit (de Claude, ChatGPT, DeepSeek) que puede usar, y si se las da. Sin dárselas no
   * las ve (`server/acceso.ts`).
   */
  llavesHermit?: { usar: boolean; de: string[] }
}

export interface LlaveAgente {
  final: string
  activa: boolean
}

/**
 * `GET /api/claude/limites` y `/api/codex/limites`: cuánto va de cada límite del plan (sesión, semana, por modelo).
 * Sin ventanas si el proveedor no informa límites de plan (por ejemplo, con una llave de API).
 */
export interface LimitesClaude {
  /** `uso`, de 0 a 100; `reinicia`, la fecha ISO en que vuelve a cero. */
  ventanas: { nombre: string; uso: number; reinicia?: string }[]
  /** Se paga con la llave de API (`server/acceso.ts`): no hay plan ni límites que enseñar. */
  llave?: boolean
}
