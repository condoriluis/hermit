/**
 * Las rutas del sistema: el estado de la app, la carpeta de trabajo, el dictado, Opciones y sus llaves, los requisitos,
 * señalar un archivo en su carpeta y reiniciar. Van en seis tramos, cada uno en su sitio de la tabla
 * (`server/rutas/tabla.ts`): entre ellos quedan los enrutadores de los módulos, las de los agentes
 * (`server/rutas/agentes.ts`), las cards, los hilos y los adjuntos, y el orden no cambia.
 */
import { z } from 'zod'
import { errorDe } from '../../shared/errores.ts'
import { idioma } from '../../shared/idioma.ts'
import { IDIOMAS_A_ELEGIR } from '../../shared/idiomas-a-elegir.ts'
import { proveedorDe } from '../../shared/providers.ts'
import { SE_ELIGE } from '../../shared/venta.ts'
import { raicesAbrir, revelar } from '../abrir.ts'
import { rutaAgente } from '../agentes.ts'
import { llaveDelCreador } from '../comunidad.ts'
import { dictado, dictadoAdmin } from '../dictado.ts'
import { cuerpo as body, json as send } from '../http.ts'
import { cambiarIdioma } from '../idioma.ts'
import { guardarMeta, guardarYoutube, opciones } from '../opciones.ts'
import { esCreador } from '../permisos.ts'
import { instalar, requisitos } from '../requisitos.ts'
import type { Ruta } from '../rutas.ts'
import { abrirCarpetaTrabajo, cambiarTrabajo, estadoTrabajo } from '../trabajo.ts'
import type { Contexto } from './contexto.ts'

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
          creador: esCreador(),
          idioma: idioma()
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
          send(res, 400, errorDe(e))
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

/** El idioma nuevo (`OpcionesIdioma.tsx`). */
export const CuerpoIdioma = z.object({ idioma: z.enum(IDIOMAS_A_ELEGIR) })

/** El dictado, Opciones y el idioma. */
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
    },
    {
      nombre: 'sistema.idioma',
      metodo: 'GET',
      ruta: '/api/idioma',
      manejador: ({ res }) => {
        send(res, 200, { idioma: idioma() })
        return true
      }
    },
    // Guardado antes de avisar: lo que cada ventana vuelve a pedir ya sale en el nuevo.
    {
      nombre: 'sistema.cambiar-idioma',
      metodo: 'POST',
      ruta: '/api/idioma',
      // Donde no se elige, no existe.
      si: () => SE_ELIGE,
      manejador: async ({ req, res }) => {
        const { idioma } = await body(req, CuerpoIdioma)
        cambiarIdioma(c.APP, idioma)
        c.broadcast({ type: 'idioma', idioma })
        send(res, 200, { idioma })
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
          send(res, 400, errorDe(error))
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

/** Lo que se señala (`Final.tsx`, `EntregaPieza.tsx`, `TusCambios.tsx`, `Timeline.tsx`): solo la ruta. */
export const CuerpoAbrir = z.object({ path: z.string() })

/** De un motivo de `ocupado`, lo que trabaja: «Espera a que termine» va en el botón. */
export const soloQue = (motivo: string) => /^.+?[.…](?=\s|$)/.exec(motivo)?.[0] ?? motivo

/** Señalar un archivo en su carpeta, reiniciar el servidor y cerrarlo. Van al final de la tabla. */
export function rutasSistemaAbrirReiniciar(c: Contexto): Ruta[] {
  return [
    {
      nombre: 'sistema.abrir',
      metodo: 'POST',
      ruta: '/api/open',
      manejador: async ({ req, res }) => {
        // Solo señala, y solo dentro de las carpetas de Hermit (`server/abrir.ts`).
        const { path } = await body(req, CuerpoAbrir)
        const r = revelar(path, raicesAbrir(c))
        send(res, r.status, r.body)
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
    },

    // Antes de cerrar Hermit o de poner una versión nueva: qué se cortaría.
    {
      nombre: 'sistema.ocupado',
      metodo: 'GET',
      ruta: '/api/ocupado',
      manejador: ({ res }) => {
        send(res, 200, { trabajos: c.trabajos().map(soloQue) })
        return true
      }
    },

    // La ventana de Hermit se cierra, y ya se preguntó: aquí no se mira si algo trabaja.
    {
      nombre: 'sistema.cerrar',
      metodo: 'POST',
      ruta: '/api/cerrar',
      manejador: ({ res }) => {
        res.once('finish', c.esperarCorte)
        c.cerrar()
        send(res, 200, { ok: true })
        return true
      }
    }
  ]
}
