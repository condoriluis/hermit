/**
 * El chat de una imagen del estudio (`/api/flow/estudio`): cuando un agente escribe el pedido («Prompt» con un modelo),
 * la imagen de partida y cada edición quedan como un hilo de solo lectura (`SessionMeta.imagenEstudio`), con lo que
 * pediste, el prompt que escribió el agente y el enlace para abrir cada versión en el editor. No se le escribe: se edita
 * desde el editor. Sin agente, no hay chat. Lo que escribe Hermit queda en el idioma de ese momento, como un mensaje; el
 * error del turno guarda además su `clave`.
 */
import type { Dicho } from '../../shared/errores.ts'
import { CARD_HISTORIAL_IMAGEN, rutaEditorImagen, type ImagenEstudio } from '../../shared/estilos-imagen.ts'
import type { AgentEvent, SessionMeta } from '../../shared/types.ts'
import { textos } from '../textos/index.ts'
import { tituloInicial } from '../titulos.ts'

type UsoPrompt = Pick<Extract<AgentEvent, { t: 'turn_end' }>, 'tokens' | 'costUsd' | 'model'>
/** Lo que usa de los hilos (`Sessions`), sin importarlos: su agente ya depende del estudio. */
type Hilos = {
  list(): SessionMeta[]
  create(input: { cardId: string; imagenEstudio: string; title: string; cwd: string; model: string }): SessionMeta
  registrarImagen(id: string, ...events: AgentEvent[]): void
}
export type PromptPreparado = { texto: string; uso?: UsoPrompt }

export function registroDeImagen(sessions: Hilos, cwd: string) {
  function turno(id: string, pedido: ImagenEstudio, at = Date.now()) {
    let uso: UsoPrompt | undefined
    sessions.registrarImagen(id, { t: 'user', text: pedido.prompt, at }, { t: 'turn_start', at })
    return {
      promptListo(preparado: PromptPreparado) {
        uso = preparado.uso
        const literal = preparado.texto
          .split(/\r?\n/)
          .map((linea) => `    ${linea}`)
          .join('\n')
        sessions.registrarImagen(id, {
          t: 'text',
          id: `prompt-${pedido.id}`,
          delta: `**${textos('retoque').elPrompt}**\n\n${literal}`
        })
      },
      /** Sin nada, salió bien. El fallo, su texto o lo de `errorDe`, que guarda también su `clave`. */
      terminar(fallo?: string | (Dicho & { error: string }), fin = Date.now()) {
        const { error, ...suyo } = typeof fallo === 'object' ? fallo : { error: fallo }
        if (!error)
          sessions.registrarImagen(id, {
            t: 'text',
            id: `imagen-${pedido.id}`,
            delta: pedido.origen
              ? textos('retoque').imagenEditada(rutaEditorImagen(pedido.id))
              : textos('retoque').imagenLista(rutaEditorImagen(pedido.id))
          })
        sessions.registrarImagen(id, { t: 'turn_end', at: fin, ok: !error, error, ...suyo, ...uso })
      }
    }
  }
  /** `base`: la imagen de partida de la edición (o la misma, si es nueva). Sin chat ni agente, nada. */
  return (base: ImagenEstudio, pedido: ImagenEstudio) => {
    let hilo = sessions.list().find((s) => s.imagenEstudio === base.id)
    const modelo = pedido.orquestador ?? base.orquestador
    if (!hilo && modelo)
      hilo = sessions.create({
        cardId: CARD_HISTORIAL_IMAGEN,
        imagenEstudio: base.id,
        title: tituloInicial(base.prompt, textos('retoque').tituloImagen),
        cwd,
        model: modelo
      })
    return hilo ? turno(hilo.id, pedido) : undefined
  }
}
