/**
 * MCP `editor` (F6): permite a cualquier agente inspeccionar la línea de tiempo (`GET /timeline`, `GET /estado`)
 * y aplicar acciones idempotentes y auditadas (`POST /timeline/acciones`) sin editar `recortes.json` a ciegas.
 */
import { pedir, servirMcp } from '../mcp.mjs'

const HILO = process.env.HERMIT_HILO ?? ''

function queryDe(args) {
  const p = new URLSearchParams()
  const sesion = args?.sesion || (!args?.proyecto && !args?.ruta ? HILO : '')
  if (sesion) p.set('sesion', sesion)
  if (args?.ruta) p.set('ruta', args.ruta)
  if (args?.proyecto) p.set('proyecto', args.proyecto)
  const q = p.toString()
  if (!q) throw new Error('Indica `proyecto`, `sesion` o `ruta` del video.')
  return q
}

const HERRAMIENTAS = [
  {
    name: 'timeline_leer',
    description:
      'Lee el estado estructurado completo de la línea de tiempo del proyecto (`GET /timeline`): duración total, clips base, orden, bloques efectivos con tiempos en salida, audios, textos, subtítulos y preset de exportación.',
    inputSchema: {
      type: 'object',
      properties: {
        proyecto: {
          type: 'string',
          description: 'Carpeta del proyecto de video (con `clips/`). Opcional si se usa el hilo actual.'
        },
        sesion: { type: 'string', description: 'ID del hilo (por defecto el hilo actual si existe).' },
        ruta: { type: 'string', description: 'O ruta del MP4 generado.' }
      }
    }
  },
  {
    name: 'timeline_estado',
    description: 'Consulta el estado actual de renderizado (`GET /estado`) y las últimas líneas del log de `unir.py`.',
    inputSchema: {
      type: 'object',
      properties: {
        proyecto: { type: 'string' },
        sesion: { type: 'string' },
        ruta: { type: 'string' }
      }
    }
  },
  {
    name: 'timeline_acciones',
    description:
      'Ejecuta una o varias acciones idempotentes y auditadas (`POST /timeline/acciones`) sobre el editor de clips y refresca la UI en vivo. Tipos soportados: `split`, `trim`, `move`, `delete`, `duplicate`, `reorder`, `detachAudio`, `setVolume`, `setFade`, `setTransition`, `setSpeed`, `addText`, `setKeyframes`, `render`.',
    inputSchema: {
      type: 'object',
      properties: {
        proyecto: { type: 'string' },
        sesion: { type: 'string' },
        ruta: { type: 'string' },
        accion: {
          type: 'object',
          description:
            'Una acción individual (si no se envía `acciones`), con `tipo`, `idempotencyKey` opcional y sus parámetros.'
        },
        acciones: {
          type: 'array',
          items: { type: 'object' },
          description: 'Lista ordenada de acciones a aplicar en lote.'
        }
      }
    }
  }
]

const LLAMADAS = {
  async timeline_leer(args = {}) {
    const data = await pedir(`/timeline?${queryDe(args)}`)
    return JSON.stringify(data, null, 2)
  },
  async timeline_estado(args = {}) {
    const data = await pedir(`/estado?${queryDe(args)}`)
    return JSON.stringify(data, null, 2)
  },
  async timeline_acciones(args = {}) {
    const destino = {
      ...(args.sesion || (!args.proyecto && !args.ruta && HILO) ? { sesion: args.sesion || HILO } : {}),
      ...(args.ruta ? { ruta: args.ruta } : {}),
      ...(args.proyecto ? { proyecto: args.proyecto } : {})
    }
    if (!destino.sesion && !destino.ruta && !destino.proyecto) {
      throw new Error('Indica `proyecto`, `sesion` o `ruta` del video.')
    }
    const r = await pedir('/timeline/acciones', {
      ...destino,
      ...(args.accion ? { accion: args.accion } : {}),
      ...(Array.isArray(args.acciones) ? { acciones: args.acciones } : {})
    })
    return JSON.stringify(r, null, 2)
  }
}

servirMcp('editor', HERRAMIENTAS, LLAMADAS)
