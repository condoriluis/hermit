import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  faltaRembg: 'Removing the background needs Python and rembg: download them in Settings → Video tools.',
  recorteTardo: 'Removing the background took too long. Try again.',
  recorteFallo: 'Couldn’t remove the background.',
  recorteFalloPor: (detalle) => `Couldn’t remove the background: ${detalle}`,
  tituloImagen: 'Image',
  elPrompt: 'The prompt',
  imagenEditada: (enlace) => `Image edited. [Open this version in the editor](${enlace})`,
  imagenLista: (enlace) => `Image ready. [Open it in the editor](${enlace})`
}
