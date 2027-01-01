import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  sinHilo: 'Not found',
  imagenAjena: 'That image isn’t from where this thread works',
  sinCarpetaDeVideo: 'This thread doesn’t have a video folder',
  sinEsaCarpeta: (carpeta, donde) => `There’s no folder “${carpeta}” in ${donde}`,
  sinCarpetaPropia: 'This thread doesn’t have its own video folder',
  agenteSigue: 'The agent is still working on this video. Wait for it to finish.',
  edicionMala: 'That change to the video can’t be saved: something is missing or has an invalid value.',
  sinRenderizar: 'This video can’t be rendered from here',
  yaRenderiza: 'A render is already in progress.',
  renderAlDia: 'The video is already rendered with the latest changes. Edit something to render it again.',
  renderNoArranco: (porQue) => `Couldn’t start the render: ${porQue}`,
  renderFallo: (codigo) => `The render exited with code ${codigo}`,
  fueraDeLaCarpeta: 'Outside the folder',
  sinImagen: 'That image is no longer there.',
  sinAdjunto: 'Not found',
  sinCard: 'That card doesn’t exist',
  cardDeHermit: 'Hermit’s own cards can’t be duplicated or deleted.',
  estiloTrabajando: 'A thread using this style is working. Wait for it to finish.',
  skillAbierta: (carpeta, porQue) =>
    `Couldn’t remove its skill: something has a file open in ${carpeta}. Close it and try again. (${porQue})`,
  copia: (titulo) => `${titulo} (copy)`
}
