import { type Dato, type Dicho, ErrorConClave, mensaje } from '../../shared/errores.ts'
import { alCambiarIdioma } from '../../shared/idioma.ts'
import type { Clave, Datos } from '../../shared/textos/diccionarios.ts'
import { es } from '../textos/flow/es.ts'
import type { Dentro } from '../textos/flow/partes.ts'
import { enIdioma, textos } from '../textos/index.ts'

/**
 * Las frases de Google Flow. Un pedido que no sale lo cuentan dos lectores: el agente que lo pidió, siempre en español, y
 * la persona (una imagen del estudio, las cuentas en Opciones), en el idioma de la app. Por eso los errores de esta carpeta
 * llevan su texto en español, que es también el que miran los patrones de `shared/flow.ts`, con su `clave` y sus `datos`; a
 * la persona se le dicen con `paraLaPersona`.
 */

export { hora } from '../textos/flow/partes.ts'

/** Lo que dicen igual la fila de Google Flow y el estudio de Imágenes (`estudio.ts` y sus rutas), en el idioma de ahora. */
export let SIN_CUENTA = ''
export let SIN_DERECHOS = ''
const leer = () => {
  const t = textos('flow')
  SIN_CUENTA = t.sinCuenta
  SIN_DERECHOS = t.sinDerechos
}
leer()
alCambiarIdioma(leer)

/** Lo dicho en español, con lo que hace falta para decirlo en otro idioma. */
export type Frase = Dicho & { texto: string }

/** La frase `clave` de `server/textos/flow/`, en español. */
export function frase<C extends Clave<typeof es>>(clave: C, ...datos: Datos<(typeof es)[C]>): Frase {
  const suya = es[clave] as string | ((...d: Dato[]) => string)
  return {
    texto: typeof suya === 'function' ? suya(...datos) : suya,
    clave: `flow.${clave}`,
    ...(datos.length ? { datos } : {})
  }
}

/** Un error de Flow: `throw fallo('sinCosto')`. Con otra clase (`SinEmpezar`, `Rechazado`), `new SinEmpezar(frase(…))`. */
export function fallo<C extends Clave<typeof es>>(clave: C, ...datos: Datos<(typeof es)[C]>): ErrorConClave {
  const { texto, ...suyo } = frase(clave, ...datos)
  return new ErrorConClave(texto, suyo)
}

/** Lo atrapado, como frase: su primer renglón y, si la trae, su clave. */
export function fraseDe(e: unknown): Frase {
  const { clave, datos } = e instanceof ErrorConClave ? e : {}
  return { texto: mensaje(e).split('\n')[0], ...(clave ? { clave } : {}), ...(datos ? { datos } : {}) }
}

/** Lo atrapado, para ir dentro de otra frase. */
export function dentro(e: unknown): Dentro {
  const { clave, datos = [] } = e instanceof ErrorConClave ? e : {}
  return clave ? [mensaje(e), clave, JSON.stringify(datos)] : [mensaje(e)]
}

/** La frase en el idioma de ahora, en un renglón. Lo guardado antes, sin clave, sale como estaba. */
export const paraLaPersona = (texto: string, dicho?: Dicho) => enIdioma(texto, dicho).split('\n')[0]
