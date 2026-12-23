/**
 * Las rutas del sistema: el estado de la app, la carpeta de trabajo, el dictado, Opciones y sus llaves, los requisitos,
 * abrir un archivo y reiniciar. Van en seis tramos, cada uno en su sitio de la tabla (`server/rutas/tabla.ts`): entre
 * ellos quedan los enrutadores de los módulos, las de los agentes (`server/rutas/agentes.ts`), las cards, los hilos y
 * los adjuntos, y el orden no cambia.
 */
import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'
import { mensaje } from '../../shared/errores.ts'
import { proveedorDe } from '../../shared/providers.ts'
import { rutaAgente } from '../agentes.ts'
import { llaveDelCreador } from '../comunidad.ts'
import { dictado, dictadoAdmin } from '../dictado.ts'
import { cuerpo as body, json as send } from '../http.ts'
import { guardarMeta, guardarYoutube, opciones } from '../opciones.ts'
import { esCreador } from '../permisos.ts'
import { instalar, requisitos } from '../requisitos.ts'
import type { Ruta } from '../rutas.ts'
import { abrirCarpetaTrabajo, cambiarTrabajo, estadoTrabajo } from '../trabajo.ts'
import type { Contexto } from './tabla.ts'

/** El estado de la app, que la interfaz pide al abrir: cards, hilos, modelos, versión y avance. */
export function rutasSistemaEstado(c: Contexto): Ruta[] {
  return [
    {
      nombre: 'sistema.estado',
      metodo: 'GET',
      ruta: '/api/state',
      manejador: ({ res }) => {
        if (
          !c.cargandoModelos &&
          (['claude', 'codex', 'opencode'] as const).some(
            (p) => rutaAgente(p) && !c.modelos.some((m) => proveedorDe(m.id) === p)
          )
        )
          c.pedirModelos()
        send(res, 200, {
          cards: c.cardsVisibles(),
          sessions: c.sessions.list(),
          models: c.modelos,
          app: c.APP,
          version: c.VERSION,
          avances: c.avance?.todos() ?? {},
          creador: esCreador()
        })
        return true
      }
    }
  ]
}

/** La carpeta de trabajo nueva (`Espacio.tsx`); `null`, la de siempre. */
export const CuerpoTrabajo = z.object({ ruta: z.string().nullish() })

/** La carpeta de trabajo: verla, cambiarla y abrirla. */
export function rutasSistemaTrabajo(c: Contexto): Ruta[] {
  return [
    {
      nombre: 'sistema.trabajo',
      metodo: 'GET',
      ruta: '/api/trabajo',
      manejador: ({ res }) => {
        send(res, 200, estadoTrabajo(c.APP))
        return true
      }
    },
    {
      nombre: 'sistema.cambiar-trabajo',
      metodo: 'POST',
      ruta: '/api/trabajo',
      manejador: async ({ req, res }) => {
        const { ruta } = await body(req, CuerpoTrabajo)
        try {
          const estado = cambiarTrabajo(c.APP, ruta ?? null)
          // El cwd de cada card sale de `carpetaTrabajo`: sin esto, seguiría apuntando a la carpeta vieja.
          c.olvidarCards()
          send(res, 200, estado)
        } catch (e) {
          send(res, 400, { error: mensaje(e) })
        }
        return true
      }
    },
    {
      nombre: 'sistema.abrir-trabajo',
      metodo: 'POST',
      ruta: '/api/trabajo/abrir',
      manejador: ({ res }) => {
        abrirCarpetaTrabajo(c.APP)
        send(res, 200, { ok: true })
        return true
      }
    }
  ]
}

/** El dictado y Opciones. */
export function rutasSistemaOpciones(c: Contexto): Ruta[] {
  return [
    // El dictado (`server/dictado.ts`): si puedes dictar, y para el creador, Opciones → Dictado (`/api/admin/dictado`).
    {
      nombre: 'sistema.dictado',
      metodo: '*',
      ruta: '/api/dictado',
      manejador: ({ req, res }) => dictado(c.credencialDictado, req, res)
    },
    {
      nombre: 'sistema.dictado-admin',
      metodo: '*',
      ruta: '/api/admin/dictado',
      manejador: ({ req, res }) => dictadoAdmin(llaveDelCreador(), req, res)
    },

    {
      nombre: 'sistema.opciones',
      metodo: 'GET',
      ruta: '/api/opciones',
      manejador: ({ res }) => {
        send(res, 200, opciones())
        return true
      }
    }
  ]
}

/** La llave nueva (`Opciones.tsx`); `null`, quitarla. */
export const CuerpoLlave = z.object({ llave: z.string().nullish() })

/** Las llaves de Opciones (YouTube y Meta). No lee nada del `Contexto`. */
export function rutasSistemaLlaves(): Ruta[] {
  return [
    // `meta` es un token, no una llave, pero llega igual: `{ llave }`.
    {
      nombre: 'sistema.opciones-llave',
      metodo: 'POST',
      ruta: /^\/api\/opciones\/(youtube|meta)$/,
      manejador: async ({ req, res, p: op }) => {
        const { llave } = await body(req, CuerpoLlave)
        try {
          send(
            res,
            200,
            await { youtube: guardarYoutube, meta: guardarMeta }[op[0] as 'youtube' | 'meta'](llave?.trim() || null)
          )
        } catch (error) {
          send(res, 400, { error: mensaje(error) })
        }
        return true
      }
    }
  ]
}

/** Qué instalar (`OpcionesRequisitos.tsx`). */
export const CuerpoInstalar = z.object({ ids: z.array(z.string()).optional(), skill: z.string().optional() })

/** Los requisitos: qué falta e instalarlo. */
export function rutasSistemaRequisitos(c: Contexto): Ruta[] {
  return [
    {
      nombre: 'sistema.requisitos',
      metodo: 'GET',
      ruta: '/api/requisitos',
      manejador: async ({ res, url }) => {
        send(
          res,
          200,
          await requisitos(c.APP, url.searchParams.has('fresco'), url.searchParams.get('skill') ?? undefined)
        )
        return true
      }
    },

    // Sin `ids`, todo lo que falta; con `skill`, de lo que pide esa skill.
    {
      nombre: 'sistema.instalar-requisitos',
      metodo: 'POST',
      ruta: '/api/requisitos/instalar',
      manejador: async ({ req, res }) => {
        const { ids, skill } = await body(req, CuerpoInstalar)
        send(res, 200, await instalar(c.APP, ids, skill))
        return true
      }
    }
  ]
}

/** El archivo que se abre o se señala (`Final.tsx`, `EntregaPieza.tsx`, `TusCambios.tsx`, `Timeline.tsx`). */
export const CuerpoAbrir = z.object({ path: z.string(), abrir: z.boolean().optional() })

/** Abrir un archivo con el sistema y reiniciar el servidor. Van al final de la tabla. */
export function rutasSistemaAbrirReiniciar(c: Contexto): Ruta[] {
  return [
    {
      nombre: 'sistema.abrir',
      metodo: 'POST',
      ruta: '/api/open',
      manejador: async ({ req, res }) => {
        const { path: target, abrir } = await body(req, CuerpoAbrir)
        // El frontend une con `/`, que en Linux y Mac es el separador; en Windows el Explorador y `start` piden `\`.
        const p = process.platform === 'win32' ? target.replaceAll('/', '\\') : target
        // `abrir` lo abre con su app (el navegador, para un `.html`); si no, solo se señala en su carpeta: el Explorador
        // y el Finder saben; en Linux se abre la carpeta que lo tiene.
        const [programa, args] = abrir
          ? process.platform === 'win32'
            ? ['cmd.exe', ['/c', 'start', '""', `"${p}"`]]
            : process.platform === 'darwin'
              ? ['open', [p]]
              : ['xdg-open', [p]]
          : process.platform === 'win32'
            ? ['explorer.exe', [`/select,${p}`]]
            : process.platform === 'darwin'
              ? ['open', ['-R', p]]
              : ['xdg-open', [existsSync(p) && statSync(p).isDirectory() ? p : dirname(p)]]
        spawn(programa, args, { detached: true, stdio: 'ignore' })
          .on('error', () => {})
          .unref()
        send(res, 200, { ok: true })
        return true
      }
    },

    {
      nombre: 'sistema.reiniciar',
      metodo: 'POST',
      ruta: '/api/restart',
      manejador: ({ res }) => {
        if (c.ocupado()) return (send(res, 409, { error: c.ocupado() }), true)
        send(res, 200, { ok: true })
        setTimeout(c.reiniciar, 100)
        return true
      }
    }
  ]
}
