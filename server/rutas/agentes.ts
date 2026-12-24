/**
 * Las rutas de los agentes: la cuenta de cada uno (Claude, Codex, OpenCode y los de `server/proveedores.ts`), pagar con
 * la cuenta o con una llave, sus límites y su programa (bajarlo, su versión, ponerlo al día). Van en tres tramos, cada uno
 * en su sitio de la tabla (`server/rutas/tabla.ts`): entre ellos quedan rutas de Opciones y de requisitos, y el orden no
 * cambia. Lo que cambia la cuenta vuelve a pedir los modelos (`c.pedirModelos()`, `server/catalogo-modelos.ts`).
 */
import { z } from 'zod'
import { mensaje } from '../../shared/errores.ts'
import { PROVEEDORES, type Proveedor } from '../../shared/providers.ts'
import { cambiarAcceso } from '../acceso.ts'
import { actualizarAgentes, agentesAlDia, asegurarAgente, estadoAgentes } from '../agentes.ts'
import { conectarCodex, cuentaCodex, limitesCodex } from '../cuenta-codex.ts'
import {
  cancelarOpenCode,
  conectarOpenCode,
  cuentaOpenCode,
  limitesOpenCode,
  quitarCuentaOpenCode,
  usarCuentaOpenCode
} from '../cuenta-opencode.ts'
import { conectarClaude, cuentaClaude, limitesClaude } from '../cuenta.ts'
import { cuerpo as body, json as send } from '../http.ts'
import { OTROS, sinLimites } from '../proveedores.ts'
import type { Peticion, Ruta } from '../rutas.ts'
import { type Agente, version } from '../version.ts'
import type { Contexto } from './contexto.ts'

/** La cuenta de OpenCode que se usa o se quita (`OpcionesCuentas.tsx`). */
export const CuerpoCuentaOpenCode = z.object({ id: z.string() })

/** Si un agente usa las llaves de Hermit (`OpcionesCuentas.tsx`). */
export const CuerpoLlaves = z.object({ usar: z.boolean().optional() })

/** La cuenta de Codex, de OpenCode y de los demás agentes. Solo arma cierres: no toca el contexto hasta una petición. */
export function rutasAgentesCuentas(c: Contexto): Ruta[] {
  return [
    {
      nombre: 'agentes.codex-cuenta',
      metodo: 'GET',
      ruta: '/api/codex/cuenta',
      manejador: async ({ res }) => {
        send(res, 200, await cuentaCodex())
        return true
      }
    },
    {
      nombre: 'agentes.codex-conectar',
      metodo: 'POST',
      ruta: '/api/codex/conectar',
      manejador: async ({ res }) => {
        send(res, 200, await conectarCodex())
        c.pedirModelos()
        return true
      }
    },

    // La cuenta de OpenCode (`server/cuenta-opencode.ts`): mirarla, conectar otra, dejar de esperar al navegador, usar
    // otra de las conectadas o quitarla. Sus modelos dependen de la cuenta: cada cambio los vuelve a pedir.
    {
      nombre: 'agentes.opencode-cuenta',
      metodo: 'GET',
      ruta: /^\/api\/opencode\/(cuenta)$/,
      manejador: cuentaDeOpenCode
    },
    {
      nombre: 'agentes.opencode',
      metodo: 'POST',
      ruta: /^\/api\/opencode\/(conectar|cancelar|usar|quitar)$/,
      manejador: cuentaDeOpenCode
    },

    // La cuenta de los demás agentes (`server/proveedores.ts`): mirarla (`?fresco` vuelve a mirar), conectarla, dejar de
    // esperarla, quitarla o darle las llaves de Hermit (`{usar}`). Sus modelos dependen de la cuenta: cada cambio los vuelve a pedir.
    {
      nombre: 'agentes.otro-cuenta',
      metodo: 'GET',
      ruta: /^\/api\/(\w+)\/(cuenta)$/,
      si: (p) => !!OTROS[p[0] as Proveedor],
      manejador: cuentaDeOtro
    },
    {
      nombre: 'agentes.otro',
      metodo: 'POST',
      ruta: /^\/api\/(\w+)\/(conectar|cancelar|salir|llaves)$/,
      si: (p) => !!OTROS[p[0] as Proveedor],
      manejador: cuentaDeOtro
    }
  ]

  /** `/api/opencode/:accion`: `cuenta` con GET, las demás con POST (las dos entradas de arriba). */
  async function cuentaDeOpenCode({ req, res, p: oc }: Peticion) {
    const id = oc[0] === 'usar' || oc[0] === 'quitar' ? (await body(req, CuerpoCuentaOpenCode)).id : ''
    try {
      const { cambio, ...cuenta } = await {
        cuenta: cuentaOpenCode,
        conectar: conectarOpenCode,
        cancelar: cancelarOpenCode,
        usar: () => usarCuentaOpenCode(id),
        quitar: () => quitarCuentaOpenCode(id)
      }[oc[0] as 'cuenta']()
      send(res, 200, cuenta)
      if (cambio || id) c.pedirModelos()
    } catch (error) {
      send(res, 400, { error: mensaje(error) })
    }
    return true
  }

  /** `/api/:otro/:accion`, con `:otro` en `OTROS`: `cuenta` con GET, las demás con POST (las dos entradas de arriba). */
  async function cuentaDeOtro({ req, res, url, p: otro }: Peticion) {
    const o = OTROS[otro[0] as Proveedor]!
    const usar = otro[1] === 'llaves' && !!(await body(req, CuerpoLlaves)).usar
    try {
      const llaves = o.llaves
      const hacer = {
        cuenta: () => o.cuenta(url.searchParams.has('fresco')),
        conectar: o.conectar,
        cancelar: o.cancelar,
        salir: o.salir,
        llaves: llaves && (() => llaves(usar))
      }[otro[1] as 'cuenta']
      if (!hacer) throw new Error('Este agente no admite eso.')
      send(res, 200, await hacer())
      if (otro[1] !== 'cuenta' || url.searchParams.has('fresco')) c.pedirModelos()
    } catch (error) {
      send(res, 400, { error: mensaje(error) })
    }
    return true
  }
}

/** Pagar con la cuenta o con una llave (`OpcionesCuentas.tsx`). Sin `llave`, la guardada; `null`, quitarla. */
export const CuerpoAcceso = z.object({ api: z.boolean(), llave: z.string().nullish() })

/** La cuenta de Claude, pagar con la cuenta o con una llave, y los límites de cada plan. */
export function rutasAgentesAcceso(c: Contexto): Ruta[] {
  return [
    // `?fresco` (Opciones) vuelve a mirar; sin él vale lo último que se vio bien.
    {
      nombre: 'agentes.claude-cuenta',
      metodo: 'GET',
      ruta: '/api/claude/cuenta',
      manejador: async ({ res, url }) => {
        send(res, 200, await cuentaClaude(c.APP, url.searchParams.has('fresco')))
        return true
      }
    },

    {
      nombre: 'agentes.claude-conectar',
      metodo: 'POST',
      ruta: '/api/claude/conectar',
      manejador: async ({ res }) => {
        send(res, 200, await conectarClaude(c.APP))
        return true
      }
    },

    // Pagar con la cuenta o con una llave de API (`server/acceso.ts`). Devuelve la cuenta como queda.
    {
      nombre: 'agentes.acceso',
      metodo: 'POST',
      ruta: /^\/api\/(claude|codex|deepseek|gemini)\/acceso$/,
      manejador: async ({ req, res, p: acceso }) => {
        const { api, llave } = await body(req, CuerpoAcceso)
        const p = acceso[0] as Proveedor
        try {
          await cambiarAcceso(p, api, llave)
          const soloLlave = p === 'deepseek' || p === 'gemini'
          send(
            res,
            200,
            await (p === 'codex' ? cuentaCodex() : soloLlave ? OTROS[p]!.cuenta() : cuentaClaude(c.APP, true))
          )
          if (soloLlave) c.pedirModelos()
        } catch (error) {
          send(res, 400, { error: mensaje(error) })
        }
        return true
      }
    },

    // Opciones y hover del contexto: cuotas reales de cada plan, como mucho una consulta por minuto.
    {
      nombre: 'agentes.limites',
      metodo: 'GET',
      ruta: /^\/api\/(\w+)\/limites$/,
      si: (p) => PROVEEDORES.includes(p[0] as Proveedor),
      manejador: async ({ res, p: lim }) => {
        try {
          send(
            res,
            200,
            await (lim[0] === 'codex'
              ? limitesCodex()
              : lim[0] === 'opencode'
                ? limitesOpenCode()
                : lim[0] === 'claude'
                  ? limitesClaude()
                  : sinLimites())
          )
        } catch (error) {
          send(res, 500, { error: mensaje(error) })
        }
        return true
      }
    }
  ]
}

/** El programa de cada agente: su estado, bajarlo, su versión y ponerlo al día. No usa el contexto. */
export function rutasAgentesProgramas(): Ruta[] {
  return [
    // El programa de cada agente, que se baja al elegirlo (`server/agentes.ts`). Al acabar, su catálogo de modelos.
    {
      nombre: 'agentes.estado',
      metodo: 'GET',
      ruta: '/api/agentes',
      manejador: ({ res }) => (send(res, 200, estadoAgentes()), true)
    },
    {
      nombre: 'agentes.descargar',
      metodo: 'POST',
      ruta: /^\/api\/(\w+)\/descargar$/,
      si: (p) => PROVEEDORES.includes(p[0] as Proveedor),
      manejador: ({ res, p: baja }) => {
        void asegurarAgente(baja[0] as Proveedor).catch(() => {})
        return (send(res, 200, estadoAgentes()), true)
      }
    },

    {
      nombre: 'agentes.version',
      metodo: 'GET',
      ruta: /^\/api\/(\w+)\/version$/,
      si: (p) => PROVEEDORES.includes(p[0] as Proveedor),
      manejador: ({ res, p: ver }) => (send(res, 200, version(ver[0] as Agente)), true)
    },
    // «Actualizar los agentes», arriba del hilo nuevo: Claude Code, Codex y OpenCode en su versión más nueva.
    {
      nombre: 'agentes.al-dia',
      metodo: 'GET',
      ruta: '/api/agentes/al-dia',
      manejador: async ({ res }) => (send(res, 200, await agentesAlDia()), true)
    },
    {
      nombre: 'agentes.actualizar',
      metodo: 'POST',
      ruta: '/api/agentes/actualizar',
      manejador: async ({ res }) => (send(res, 200, await actualizarAgentes()), true)
    }
  ]
}
