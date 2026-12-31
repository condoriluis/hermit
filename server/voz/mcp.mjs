/**
 * El MCP `voz`: las herramientas con que un agente (Claude, Codex u OpenCode) pide la voz de un video a Hermit, que la
 * genera en Google AI Studio con la cuenta del usuario o por la API de Fish Audio/ElevenLabs (`index.ts`, `apis.ts`).
 * Solo habla con la API del servidor (`HERMIT_URL`): las sesiones y llaves no pasan por aquí. Es JavaScript sin
 * paquetes, para que el Node de Hermit lo corra igual en el repo y en la app compilada (`scripts/compilar.mjs` lo
 * copia tal cual). Habla MCP por stdio, un JSON por renglón.
 *
 * Cada herramienta espera como mucho 40 s a que acabe la voz: Codex corta una herramienta a los 60. Si no acabó, dice
 * el id para seguir esperando con `estado_voz`.
 */
import { pedir, servirMcp } from '../mcp.mjs'

const HILO = process.env.HERMIT_HILO
const ESPERA = 40
/** Para generar algo distinto de lo elegido en los selectores (`Sessions.encargoDe`). */
const PEDIDO_EN_EL_CHAT = {
  type: 'boolean',
  description:
    'Solo si el usuario te pidió en el chat cambiar lo que eligió para este hilo: con `true` se genera con lo que pides. Nunca por tu cuenta'
}

const NOMBRES = { fish: 'Fish Audio', elevenlabs: 'ElevenLabs' }

const HERRAMIENTAS = [
  {
    name: 'voces',
    description:
      'Las voces con que Hermit puede generar la narración: las de Google AI Studio (cuenta del usuario) y las de Fish Audio y ElevenLabs (sus llaves en Opciones → Voz). AI Studio se agrupa por uso; las otras van con su id `fish:<id>` o `elevenlabs:<id>`, que es lo que va en `generar_voz`.',
    inputSchema: {
      type: 'object',
      properties: {
        buscar: {
          type: 'string',
          description:
            'Solo las que tengan esto en su nombre, cómo suenan, su grupo o su motor («deep», «Podcast», «fish»)'
        }
      }
    }
  },
  {
    name: 'generar_voz',
    description:
      'Genera la narración y deja el WAV en `salida`, con la voz que el usuario eligió para este hilo o, si no eligió, con la que pidas —una de AI Studio (cuenta de Google) o `fish:<id>`/`elevenlabs:<id>`—. Si pides otra que la elegida, no genera y te lo dice. Pasa el texto tal como se narra, o `archivo`: un guion en Markdown se narra sin títulos ni encabezados. Las etiquetas de AI Studio, como <laugh> o <short pause>, van dentro del texto; en Fish Audio y ElevenLabs, entre corchetes al principio de la frase, como [laughs]. Una frase tarda unos 5 s y 6 minutos de guion unos 100 s; si no acaba en 40 s, devuelve un id para esperarla con estado_voz. Si el texto y la voz no cambiaron desde el último WAV de esa ruta, sale al momento.',
    inputSchema: {
      type: 'object',
      properties: {
        voz: {
          type: 'string',
          description:
            'La voz: el nombre de AI Studio (`Fola`) o `fish:<id>` / `elevenlabs:<id>` (los da `voces`). Sin ella, la que el usuario eligió para este hilo'
        },
        texto: { type: 'string', description: 'Lo que se narra' },
        archivo: { type: 'string', description: 'O la ruta absoluta de un .md o .txt con lo que se narra' },
        salida: {
          type: 'string',
          description: 'La ruta absoluta del .wav que deja, como <carpeta del video>/fuentes/voz/narracion.wav'
        },
        pedidoEnElChat: PEDIDO_EN_EL_CHAT
      },
      required: ['salida']
    }
  },
  {
    name: 'estado_voz',
    description: 'Espera hasta 40 s a una voz que pediste con generar_voz y dice si ya está (y dónde) o por qué falló.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'El id que dio generar_voz' } },
      required: ['id']
    }
  }
]

function contar(t) {
  if (t.estado === 'lista') return `Lista: ${t.archivo} (${t.segundos} s de voz, ${t.voz}, ${t.palabras} palabras).`
  if (t.estado === 'error') throw new Error(`La voz no salió: ${t.error}`)
  return `Sigue ${t.estado === 'en-fila' ? 'esperando su turno' : 'generándose'} (${t.palabras} palabras, voz ${t.voz}). Llama a estado_voz con id "${t.id}" para esperarla; mientras, sigue con lo que no necesita la voz.`
}

const LLAMADAS = {
  async voces({ buscar } = {}) {
    // Con el hilo, las que hablan el idioma de su video.
    const e = await pedir(HILO ? `/api/voz?hilo=${encodeURIComponent(HILO)}` : '/api/voz')
    const b = buscar?.toLowerCase()
    const lineas = []
    const deStudio = (e.voces ?? []).filter(
      (v) => !b || `${v.nombre} ${v.descripcion} ${v.grupo}`.toLowerCase().includes(b)
    )
    if (e.cuenta) {
      const grupos = Map.groupBy(deStudio, (v) => v.grupo)
      lineas.push(
        `Cuenta: ${e.cuenta}. ${deStudio.length} voces de AI Studio${b ? ` con «${buscar}»` : ''}:`,
        ...[...grupos].map(([g, vs]) => `${g}: ${vs.map((v) => `${v.nombre} (${v.descripcion})`).join('; ')}`)
      )
    }
    for (const m of ['fish', 'elevenlabs']) {
      const p = e.motores?.[m]
      if (!p?.llave) continue
      const voces = (p.voces ?? []).filter(
        (v) =>
          !b ||
          `${v.nombre} ${v.descripcion} ${NOMBRES[m]} ${m}:${v.id} ${v.propia ? 'tuya mia clonada' : ''}`
            .toLowerCase()
            .includes(b)
      )
      if (!voces.length) continue
      lineas.push(
        `${NOMBRES[m]} · llave …${p.llave}${p.error ? ` · ${p.error}` : ''} · ${voces.length} voces${b ? ` con «${buscar}»` : ''}:`
      )
      for (const v of voces)
        lineas.push(
          `- ${v.nombre} (${m}:${v.id}) — ${v.descripcion}${v.propia ? ' · tuya' : ''}${v.usos ? ` · ${v.usos} usos` : ''}${v.bloqueo ? ` · ${v.bloqueo}` : ''}`
        )
    }
    if (!lineas.length)
      return 'No hay cuenta de Google ni llaves de Fish Audio/ElevenLabs conectadas: que el usuario las ponga en Opciones → Voz. Mientras, pídele la voz.'
    return lineas.join('\n')
  },
  async generar_voz({ voz, texto, archivo, salida, pedidoEnElChat }) {
    const datos = { voz, texto, archivo, salida, pedidoEnElChat, ...(HILO ? { hilo: HILO } : {}) }
    const t = await pedir('/api/voz/generar', datos)
    return contar(
      t.estado === 'lista' || t.estado === 'error' ? t : await pedir(`/api/voz/trabajos/${t.id}?esperar=${ESPERA}`)
    )
  },
  async estado_voz({ id }) {
    return contar(await pedir(`/api/voz/trabajos/${encodeURIComponent(id)}?esperar=${ESPERA}`))
  }
}

servirMcp('voz', HERRAMIENTAS, LLAMADAS)
