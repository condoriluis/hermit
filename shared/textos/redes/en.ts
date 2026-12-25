import type { Textos } from '../diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  porDiaMal: (min, max) => `Videos per day: enter a number from ${min} to ${max}.`,
  cadaDiasMal: (min, max) => `Days between posts: enter a number from ${min} to ${max}.`,
  cadaMinMal: (min, max) => `Minutes between videos: enter a number from ${min} to ${max}.`,
  horaPrimero: 'Choose a time for the first one.',
  medianoche: 'The last one would go out after midnight. Start earlier, or leave fewer minutes between them.',
  resumen: (porDia, cadaDias, primera, ultima) => {
    const cuando = cadaDias === 1 ? 'a day' : `every ${cadaDias} days`
    return porDia === 1 ? `1 ${cuando}, at ${primera}` : `${porDia} ${cuando}, from ${primera} to ${ultima}`
  }
}
