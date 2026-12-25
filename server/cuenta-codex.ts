import type { CuentaClaude, LimitesClaude } from '../shared/types.ts'
import { errorDe } from '../shared/errores.ts'
import { conLlave, llaveDe, llaveEnUso } from './acceso.ts'
import { asegurarAgente, rutaAgente } from './agentes.ts'
import { CodexRpc } from './codex-rpc.ts'
import { ventanasCodex, type LimitesCodexRpc } from './limites-codex.ts'
import { ahora, type Motivo, motivo } from './textos/agentes/decir.ts'
import { textos } from './textos/index.ts'

/** La cuenta se autoriza y renueva en Codex; Hermit solo ve su correo, plan y enlace de inicio de sesión. */
let rpc: CodexRpc | undefined
let login: { id: string; url: string } | undefined
let fallo: Motivo | undefined
let reloj: ReturnType<typeof setTimeout> | undefined
let lectura: Promise<CuentaClaude> | undefined
let limites: { leido: number; valor: Promise<LimitesClaude> } | undefined
let leyendoLimites = 0

export const conectandoCodex = () =>
  login ? textos('agentes').conectando('ChatGPT') : leyendoLimites ? textos('agentes').leyendoLimitesCodex : null

function cliente() {
  clearTimeout(reloj)
  if (!rpc) {
    const nuevo = new CodexRpc(
      (method, value) => {
        if (method !== 'account/login/completed') return
        const p = value as { loginId: string; success: boolean; error?: string }
        if (p.loginId !== login?.id) return
        login = undefined
        limites = undefined
        fallo = p.success ? undefined : p.error ? { error: p.error } : motivo('chatgptSinConectar')
        descansar()
      },
      (error) => {
        if (rpc !== nuevo) return
        rpc = undefined
        if (login) fallo = error ? errorDe(error) : motivo('chatgptSeCerro')
        login = undefined
      }
    )
    rpc = nuevo
  }
  return rpc
}

function descansar() {
  clearTimeout(reloj)
  if (!login && !leyendoLimites && !lectura) reloj = setTimeout(() => rpc?.close(), 60_000).unref()
}

export function cuentaCodex(): Promise<CuentaClaude> {
  if (llaveEnUso('codex')) return Promise.resolve(conLlave('codex'))
  // Sin el programa de Codex (aún no se bajó, `server/agentes.ts`) no hay sesión: mirarla no lo baja; conectarla, sí.
  if (!rutaAgente('codex')) return Promise.resolve({ conectada: false, llave: llaveDe('codex') })
  // Los avisos y Opciones pueden leer a la vez; comparten una lectura y un proceso.
  lectura ??= (async () => {
    const c = cliente()
    try {
      await c.ready
      const r = await c.request<{ account: { type: string; email?: string; planType?: string } | null }>(
        'account/read',
        { refreshToken: false }
      )
      return {
        conectada: r.account?.type === 'chatgpt',
        quien: r.account?.email,
        plan: r.account?.planType,
        conectando: login && { url: login.url },
        ...ahora(fallo),
        llave: llaveDe('codex')
      }
    } catch (error) {
      return { conectada: false, ...errorDe(error) }
    } finally {
      lectura = undefined
      descansar()
    }
  })()
  return lectura
}

export async function conectarCodex(): Promise<CuentaClaude> {
  await asegurarAgente('codex')
  const c = cliente()
  await c.ready
  if (login) return cuentaCodex()
  fallo = undefined
  limites = undefined
  const r = await c.request<{ loginId: string; authUrl: string }>('account/login/start', { type: 'chatgpt' })
  login = { id: r.loginId, url: r.authUrl }
  return cuentaCodex()
}

/** Lee las cuotas del plan sin abrir un turno ni gastar tokens. Las lecturas simultáneas comparten un minuto de caché. */
export function limitesCodex(): Promise<LimitesClaude> {
  // Con la llave no hay plan: se paga por uso.
  if (llaveEnUso('codex')) return Promise.resolve({ ventanas: [], llave: true })
  if (!limites || Date.now() - limites.leido > 60_000) {
    limites = {
      leido: Date.now(),
      valor: (async () => {
        leyendoLimites++
        try {
          const c = cliente()
          await c.ready
          return ventanasCodex(await c.request<LimitesCodexRpc>('account/rateLimits/read'))
        } finally {
          leyendoLimites--
          descansar()
        }
      })()
    }
  }
  return limites.valor
}
