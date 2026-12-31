import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  jsonInvalido: 'Invalid JSON',
  cuerpo: 'body',
  demasiadoGrande: (limite) => `That’s too large: the limit is ${limite}.`,
  soloSuVentana: 'Hermit only responds to its own window.',
  direccionIlegible: 'This address can’t be read.',
  agenteTrabajando: 'An agent is working. Wait for it to finish.',
  renderizando: 'A video is rendering. Wait for it to finish.',
  exportando: 'A video is being exported in the Editor. Wait for it to finish or cancel it.'
}
