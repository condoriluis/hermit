import { plural, type Textos } from '../diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  lectura: {
    sesion: 'no Google session',
    navegador: 'the browser failed',
    flow: 'Flow didn’t show the credits'
  },
  cupoDeVids: 'Vids quota, no credits',
  creditos: (n) => `${n} ${plural(n, 'credit', 'credits')}`
}
