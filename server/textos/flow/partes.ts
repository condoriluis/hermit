import { type Idioma, idioma } from '../../../shared/idioma.ts'

/** Lo que comparten las frases de Google Flow en los dos idiomas. */

/** Una hora, como la lee la persona: «14:05». */
export const hora = (ms: number, i: Idioma = idioma()) =>
  new Date(ms).toLocaleTimeString(i, { hour: i === 'en' ? 'numeric' : '2-digit', minute: '2-digit' })

/**
 * Un error dentro de otro («Flow no preparó el pedido (…)»), como dato de la frase de fuera: su texto y, si es de Flow, su
 * clave y sus datos en JSON. Lo arma `dentro` (`server/flow/avisos.ts`).
 */
export type Dentro = readonly string[]

/** El error de dentro, con los textos de la frase de fuera. Sin clave (lo que dijo la página o el navegador), tal cual. */
export function decir(textos: object, [texto = '', clave = '', datos = '[]']: Dentro): string {
  const suya = clave.replace(/^flow\./, '')
  const frase = Object.hasOwn(textos, suya) ? (textos as Record<string, unknown>)[suya] : undefined
  return typeof frase === 'function' ? frase(...JSON.parse(datos)) : typeof frase === 'string' ? frase : texto
}

/** Solo su primer renglón: Playwright cuenta en los demás lo que intentó. */
export const renglon = (textos: object, error: Dentro) => decir(textos, error).split('\n')[0]
