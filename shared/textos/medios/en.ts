import type { Textos } from '../diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  categorias: {
    Enérgica: 'Energetic',
    'De fondo': 'Background',
    Neutra: 'Neutral',
    Cinemática: 'Cinematic',
    General: 'General'
  }
}
