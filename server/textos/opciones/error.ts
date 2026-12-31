import { ErrorConClave } from '../../../shared/errores.ts'
import type { Clave, Datos } from '../../../shared/textos/diccionarios.ts'
import { dicho } from '../index.ts'
import type { es } from './es.ts'

/**
 * Un error de Opciones, con su clave y sin estado HTTP: la ruta que lo atrapa pone el suyo. En vez de `falla`
 * (`server/http.ts`), que lleva zod a donde no hace falta: la ventana de Electron (`server/chromium.ts`) y la pasada del
 * radar (`server/radar/rastrear.ts`).
 */
export function error<C extends Clave<typeof es>>(clave: C, ...datos: Datos<(typeof es)[C]>): ErrorConClave {
  const { texto, ...suyo } = dicho('opciones', clave, ...datos)
  return new ErrorConClave(texto, suyo)
}
