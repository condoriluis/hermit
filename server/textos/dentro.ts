import { ErrorConClave, mensaje } from '../../shared/errores.ts'

/**
 * Un error dentro de otra frase («Flow no preparó el pedido (…)», «No se pudo compactar: …»), como dato de la de fuera: su
 * texto y, si la trae, su clave y sus datos en JSON. Así lo guardado en un idioma se lee entero en el otro.
 */
export type Dentro = readonly string[]

/** Lo atrapado, para ir dentro de otra frase. */
export function dentro(e: unknown): Dentro {
  const { clave, datos = [] } = e instanceof ErrorConClave ? e : {}
  return clave ? [mensaje(e), clave, JSON.stringify(datos)] : [mensaje(e)]
}

/**
 * El error de dentro, con los diccionarios de cada área en el idioma de la frase de fuera. Tal cual, si no trae una clave
 * de esas áreas (lo que dijo un programa o una página) o si es el texto solo, como se guardaba antes.
 */
export function decirDentro(areas: Record<string, object>, error: Dentro | string): string {
  if (typeof error === 'string') return error
  const [texto = '', clave = '', datos = '[]'] = error
  const [area, suya] = clave.split('.')
  const textos = Object.hasOwn(areas, area) ? (areas[area] as Record<string, unknown>) : {}
  const frase = Object.hasOwn(textos, suya ?? '') ? textos[suya] : undefined
  return typeof frase === 'function' ? frase(...JSON.parse(datos)) : typeof frase === 'string' ? frase : texto
}
