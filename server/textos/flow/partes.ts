import { type Idioma, idioma } from '../../../shared/idioma.ts'
import { type Dentro, decirDentro } from '../dentro.ts'

export type { Dentro }

/** Lo que comparten las frases de Google Flow en los dos idiomas. */

/** Una hora, como la lee la persona: «14:05». */
export const hora = (ms: number, i: Idioma = idioma()) =>
  new Date(ms).toLocaleTimeString(i, { hour: i === 'en' ? 'numeric' : '2-digit', minute: '2-digit' })

/** El error de dentro, con los textos de la frase de fuera. Sin clave (lo que dijo la página o el navegador), tal cual. */
export const decir = (textos: object, error: Dentro): string => decirDentro({ flow: textos }, error)

/** Solo su primer renglón: Playwright cuenta en los demás lo que intentó. */
export const renglon = (textos: object, error: Dentro) => decir(textos, error).split('\n')[0]
