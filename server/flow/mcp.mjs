/**
 * El MCP `flow`: las herramientas con que un agente pide a Hermit una imagen o un video de Google Flow, que los genera con
 * las cuentas del usuario (`index.ts`). Solo habla con la API del servidor (`HERMIT_URL`): la sesión de Google no pasa por
 * aquí. Es JavaScript sin paquetes, como el de la voz, para que el Node de Hermit lo corra igual en el repo y en la app
 * compilada (`scripts/compilar.mjs` lo copia tal cual). Habla MCP por stdio, un JSON por renglón.
 *
 * Cada herramienta espera como mucho 40 s: Codex corta una herramienta a los 60. Si no acabó, dice el id para seguir
 * esperando con `estado_flow`.
 */
import { pedir, servirMcp } from '../mcp.mjs'

const HILO = process.env.HERMIT_HILO
const ESPERA = 40
const PROMPT = { type: 'string', description: 'Lo que se genera, dicho con detalle' }
/** Para generar algo distinto de lo elegido en los selectores (`Sessions.encargoDe`). */
const PEDIDO_EN_EL_CHAT = {
  type: 'boolean',
  description:
    'Solo si el usuario te pidió en el chat cambiar lo que eligió para este hilo: con `true` se genera con lo que pides. Nunca por tu cuenta'
}

const HERRAMIENTAS = [
  {
    name: 'generar_imagen',
    description:
      'Genera UNA imagen y deja el JPEG en `salida`. Sin `modelo` ni `motor`, sale con lo que el usuario eligió para este hilo; si pides otra cosa, no genera y te lo dice. Si no eligió, va en Google Flow con las cuentas de Google del usuario (1024×1024 en 1:1, 768×1376 en 9:16); con `motor: "gemini"`, en gemini.google.com con esas mismas cuentas — más rápido y sin créditos, y la `formato` va dicha en el prompt. Con `referencias`, edita esas fotos o sigue su estilo: el mismo personaje, la misma escena. Las imágenes no gastan créditos. Si necesitas varias del mismo sujeto (poses, variantes, un set), pide una hoja de contacto con varios paneles en una sola imagen y divídela en local: cada llamada cuenta para el límite de ritmo. Tarda de 20 a 90 s, más con referencias; si no acaba en 40 s, devuelve un id para esperarla con estado_flow. Si nada cambió desde el último archivo de esa ruta, sale al momento.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: PROMPT,
        formato: {
          type: 'string',
          enum: ['9:16', '16:9', '1:1', '4:3', '3:4'],
          description: 'La proporción; sin ella, 9:16'
        },
        modelo: {
          type: 'string',
          enum: ['Nano Banana 2.1', 'Nano Banana 3', 'Nano Banana Pro', 'Nano Banana 2 Lite'],
          description: 'Solo en Flow; sin él, el que el usuario eligió para este hilo o Nano Banana 2.1'
        },
        motor: {
          type: 'string',
          enum: ['flow', 'gemini'],
          description:
            'Con qué se genera: `flow` (Nano Banana, el de siempre) o `gemini` (gemini.google.com, más rápido y gratis). Sin él, el que el usuario eligió para este hilo o flow'
        },
        referencias: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Las rutas absolutas de las imágenes de referencia (.png, .jpg o .webp). El usuario confirma en Opciones que tiene sus derechos'
        },
        cuenta: {
          type: 'string',
          description:
            'Opcional: el correo de la cuenta de Google a usar (por ejemplo cuenta@gmail.com). Si no se pasa, reparte automáticamente o usa la prioritaria.'
        },
        escena: {
          type: 'string',
          description:
            'El id de la escena o pieza que esto representa (p. ej. esc-03): los rechazos de Flow por contenido se cuentan por escena, así que dos archivos de la misma escena comparten sus intentos'
        },
        salida: { type: 'string', description: 'La ruta absoluta del .jpg que deja' },
        pedidoEnElChat: PEDIDO_EN_EL_CHAT
      },
      required: ['prompt', 'salida']
    }
  },
  {
    name: 'generar_video',
    description:
      'Genera UN video de 8 s con audio (y las voces que diga el prompt) en Google Flow, con las cuentas de Google del usuario, y deja el MP4 en `salida` (Veo, 720p; Omni, la `resolucion` elegida). Sin `modelo` ni `resolucion`, sale con lo que el usuario eligió para este hilo; si pides otra cosa, no genera y te lo dice. GASTA los créditos del usuario: Omni 1.2 Flash 24 en 720p (8 en 360p), Lite 10. Lee el costo antes de generar y, si pasa de `tope`, no genera. Con modelo "Google Vids · Omni" lo hace en Google Vids, con las mismas cuentas: no gasta créditos de Flow sino el cupo de video de Vids de cada cuenta (aparte; Google no dice cuánto queda), sale en 720p, dura `segundos` (3 a 15) y toma hasta 3 `referencias` PNG o JPEG, que en el prompt son «Imagen 1», «Imagen 2» e «Imagen 3»; no acepta primerCuadro. El primer clip de un hilo, o el que pasa un permiso vencido, se queda esperando a que el usuario autorice el gasto en Hermit: pídeselo y sigue con estado_flow. Con `primerCuadro`, el video empieza en esa imagen (y acaba en `ultimoCuadro`, si lo pasas): así salen iguales los personajes y el lugar. En Google Vids la imagen va en `referencias` y el prompt dice que el video empieza en «Imagen 1». Con `referencias`, sigue a esos personajes sin partir de una imagen. Las dos cosas a la vez, no. Con `cuenta`, puedes dirigir el clip a una cuenta específica con créditos (por ejemplo cuenta@gmail.com). Tarda cerca de un minuto; si no acaba en 40 s, devuelve un id para esperarlo con estado_flow. Si una cuenta se quedó sin créditos, pasa sola a otra, y si ninguna puede ahora, el pedido queda esperando y Hermit lo reintenta solo. Si Flow rechaza el mismo clip tres veces por su contenido (derechos, política de Google), Hermit lo deja y no lo vuelve a pedir ni con otro archivo: cámbialo de verdad, luego una versión 100 % original, y si cae la tercera, deja la escena fuera y sigue con las demás. Pasa `escena` con su número para que los rechazos se cuenten por escena. Si nada cambió desde el último archivo de esa ruta, sale al momento y sin gastar.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: PROMPT,
        formato: {
          type: 'string',
          enum: ['9:16', '16:9'],
          description: 'La proporción; sin ella, 9:16. La del primer cuadro tiene que ser la misma'
        },
        modelo: {
          type: 'string',
          enum: ['Veo 3.1 - Lite', 'Omni 1.2 Flash', 'Google Vids · Omni'],
          description: 'Sin él, el que el usuario eligió para este hilo o Veo 3.1 - Lite'
        },
        resolucion: {
          type: 'string',
          enum: ['720p', '360p'],
          description:
            'Solo en Omni de Flow; sin ella, la que el usuario eligió para este hilo o 720p. En Veo no se usa'
        },
        segundos: {
          type: 'number',
          minimum: 3,
          maximum: 15,
          description: 'Solo con Google Vids: lo que dura, de 3 a 15; sin él, 8. Los de Flow duran 8'
        },
        primerCuadro: {
          type: 'string',
          description: 'La ruta absoluta de la imagen (.png, .jpg o .webp) donde empieza el video'
        },
        ultimoCuadro: {
          type: 'string',
          description: 'La ruta absoluta de la imagen donde acaba; solo con primerCuadro'
        },
        referencias: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Las rutas absolutas de hasta 3 imágenes de los personajes u objetos que salen; sin primerCuadro. En Google Vids, solo .png o .jpg y en el prompt son «Imagen 1», «Imagen 2» e «Imagen 3»'
        },
        cuenta: {
          type: 'string',
          description:
            'Opcional: el correo de la cuenta de Google a usar (por ejemplo cuenta@gmail.com). Si no se pasa, reparte automáticamente o usa la prioritaria.'
        },
        escena: {
          type: 'string',
          description:
            'El id de la escena o pieza que esto representa (p. ej. esc-03): los rechazos de Flow por contenido se cuentan por escena, así que dos archivos de la misma escena comparten sus intentos'
        },
        salida: { type: 'string', description: 'La ruta absoluta del .mp4 que deja' },
        tope: {
          type: 'number',
          description: 'Lo más que puede costar, en créditos; sin él, 24. Súbelo solo si el usuario lo pidió.'
        },
        pedidoEnElChat: PEDIDO_EN_EL_CHAT
      },
      required: ['prompt', 'salida']
    }
  },
  {
    name: 'estado_flow',
    description:
      'Con `id`, espera hasta 40 s a lo que pediste con generar_imagen o generar_video y dice si ya está (y dónde) o por qué falló. Sin `id`, dice cuántos créditos le quedan a cada cuenta de Google del usuario y cuántos videos van hoy: úsalo antes de pedir varios clips, para saber si alcanzan.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'El id que dio la herramienta; sin él, los créditos de las cuentas' }
      }
    }
  }
]

/** El chat de Hermit lee de vuelta lo de «Lista» (`hechoDeFlow` en shared/flow.ts): si cambia, cambia allá también. */
function contar(t) {
  if (t.estado === 'lista')
    return `Lista: ${t.archivo} (${t.modelo}, ${t.creditos} créditos gastados${t.cuenta ? `, con ${t.cuenta}` : ''}, pedido ${t.id}).${t.quedan === undefined ? '' : ` Les quedan ${t.quedan} créditos a las cuentas.`}`
  // Flow rechazó esta escena por su contenido las veces que toca: es de lo que se le pide, no de la cuenta, y Hermit
  // no la vuelve a pedir ni con otro prompt ni con otro archivo. El agente tampoco: sigue con las demás escenas.
  if (t.estado === 'bloqueado') throw new Error(`No salió y no se reintenta: ${t.aviso}`)
  if (t.estado === 'error') throw new Error(`No salió: ${t.error}`)
  // Ninguna cuenta puede ahora y Hermit vuelve a probarlo solo: no es un fallo, y el agente no debe reintentarlo.
  if (t.estado === 'esperando')
    return `${t.aviso} Hermit lo reintentará solo a las ${hora(t.espera)}: no lo pidas otra vez. Dile al usuario cuántos clips faltan y que puede esperar o agregar cuentas en Opciones → Google Flow. (espera ${t.espera})`
  if (t.permiso === 'pendiente')
    return `Flow espera tu permiso en Hermit para gastar créditos (${t.modelo}). Pídeselo al usuario; cuando lo autorice, llama a estado_flow con id "${t.id}" para esperar el clip. (espera ${Date.now() + 15_000})`
  return `Sigue ${t.estado === 'en-fila' ? 'esperando su turno' : 'generándose'} (${t.modelo}). Llama a estado_flow con id "${t.id}" para esperarlo; mientras, sigue con lo que no lo necesita. (espera ${Date.now() + 15_000})`
}

const hora = (ms) => new Date(ms).toLocaleTimeString('es-419', { hour: '2-digit', minute: '2-digit' })

/** Los créditos de cada cuenta, de lo último que se leyó en su Flow. */
function saldos(e) {
  if (!e.cuentas.length) return 'No hay cuentas de Google en Flow: el usuario las conecta en Opciones → Google Flow.'
  const ahora = Date.now()
  const renglones = e.cuentas.map((c) => {
    const s = c.saldo
    const cuanto = !s
      ? 'aún no se sabe cuánto le queda'
      : s.renueva && s.renueva <= ahora
        ? `ya se le renovaron los créditos (a las ${hora(s.renueva)})`
        : `${s.creditos} créditos${s.renueva ? `, se renuevan a las ${hora(s.renueva)}` : ''}`
    const descansa = `${c.descansa ? `; no genera videos hasta las ${hora(c.descansa.hasta)}` : ''}${c.descansaVids ? `; en Google Vids, no hasta el ${new Date(c.descansaVids.hasta).toLocaleDateString('es-419', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}`
    const nImg = (c.hoy.imagenes ?? 0) + (c.hoy.gemini ?? 0)
    const suImg = nImg
      ? `${nImg} ${nImg === 1 ? 'imagen' : 'imágenes'}${c.hoy.gemini ? ` (${c.hoy.gemini} en Gemini)` : ''}`
      : ''
    const suHoy = [c.hoy.videos ? `${c.hoy.videos} ${c.hoy.videos === 1 ? 'video' : 'videos'}` : '', suImg]
      .filter(Boolean)
      .join(' y ')
    return `- ${c.correo}: ${cuanto}${descansa}.${suHoy ? ` Hoy, ${suHoy}.` : ''}`
  })
  const nHoy = (e.uso.hoy.imagenes ?? 0) + (e.uso.hoy.gemini ?? 0)
  const nMes = (e.uso.mes.imagenes ?? 0) + (e.uso.mes.gemini ?? 0)
  return `${renglones.join('\n')}\nEntre las que se saben, quedan ${e.quedan} créditos. Hoy van ${e.uso.hoy.videos} videos (${e.uso.hoy.creditos} créditos)${nHoy ? ` y ${nHoy} imágenes` : ''}; este mes, ${e.uso.mes.videos} (${e.uso.mes.creditos})${nMes ? ` y ${nMes} imágenes` : ''}.`
}

async function generar(tipo, datos) {
  const t = await pedir('/api/flow/generar', { ...datos, tipo, ...(HILO ? { hilo: HILO } : {}) })
  // `bloqueado` ya es definitivo (no hay nada en fila que esperar): no se pregunta más por él.
  const hecho = t.estado === 'lista' || t.estado === 'error' || t.estado === 'bloqueado'
  return contar(hecho ? t : await pedir(`/api/flow/trabajos/${t.id}?esperar=${ESPERA}`))
}

const LLAMADAS = {
  generar_imagen: (datos) => generar('imagen', datos),
  generar_video: (datos) => generar('video', datos),
  async estado_flow({ id }) {
    if (!id) return saldos(await pedir('/api/flow'))
    return contar(await pedir(`/api/flow/trabajos/${encodeURIComponent(id)}?esperar=${ESPERA}`))
  }
}

servirMcp('flow', HERRAMIENTAS, LLAMADAS)
