import type { Dato, Dicho } from '../errores.ts'
import { type Idioma, idioma } from '../idioma.ts'

/**
 * Lo que comparten los diccionarios de `web/src/textos/`, `server/textos/`, `shared/textos/` y `electron/textos.ts`: su
 * forma y cómo se leen. Los tipos son la comprobación: un texto que falta en inglés, uno de más o un valor de otro tipo no
 * pasan `npm run typecheck`. La guía, con ejemplos: `docs/agents/idiomas.md`.
 */

/** La forma que el inglés copia del español: `export const en: Textos<typeof es> = { … }`. */
export type Textos<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends (...datos: infer D) => string
      ? (...datos: D) => string
      : Textos<T[K]>
}

/** `1 video`, `3 videos`. Vale para los dos idiomas: en los dos solo el uno va en singular. */
export const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios)

/** Lo que va delante de un punto y puede traer el suyo: «2:05 p. m.», un motivo. Así la frase no acaba en dos. */
export const sinPunto = (texto: string) => texto.replace(/\.$/, '')

/** Los textos de cada área en los dos idiomas. */
type Areas = Record<string, { es: object; en: object }>
/** Las claves de un área que son un texto suelto o una frase con datos, sin contar las que agrupan otras. */
export type Clave<T> = { [K in keyof T]: T[K] extends string | ((...d: never[]) => string) ? K : never }[keyof T] &
  string
/** Lo que pide esa frase. Solo cabe lo que se puede guardar en JSON y volver a leer. */
export type Datos<F> = F extends (...datos: infer D extends Dato[]) => string ? D : []

/** Un texto un 35 % más largo, con el relleno partido en palabras para que se doble como un texto de verdad. */
const alargado = (texto: string) =>
  /\p{L}/u.test(texto) ? `${texto} ${'~'.repeat(Math.ceil(texto.length * 0.35)).replace(/~{6}(?=~)/g, '$& ')}` : texto

function alargar(x: unknown): unknown {
  if (typeof x === 'string') return alargado(x)
  if (typeof x === 'function') return (...datos: unknown[]) => alargado(x(...datos))
  if (Array.isArray(x)) return x.map(alargar)
  return Object.fromEntries(Object.entries(x as object).map(([k, v]) => [k, alargar(v)]))
}

/** Arma la lectura de unas áreas. La llama una vez cada `textos/index.ts`. */
export function diccionarios<A extends Areas>(areas: A) {
  const largos = new Map<keyof A, object>()

  /** Los textos de un área en el idioma de ahora. Se lee al usarlo: guardado en una constante, se queda en el de antes. */
  function textos<N extends keyof A>(area: N): Textos<A[N]['es']> {
    const i: Idioma = idioma()
    const { es, en } = areas[area]
    let suyos = i === 'en' ? en : es
    if (i === 'es-419-x-largo') {
      if (!largos.has(area)) largos.set(area, alargar(es) as object)
      suyos = largos.get(area)!
    }
    return suyos as Textos<A[N]['es']>
  }

  /** La frase de `clave` con sus datos; `undefined` si ya no existe o si pide otros. */
  function frase(area: string, clave: string, datos: readonly Dato[]): string | undefined {
    const es = Object.hasOwn(areas, area) ? (areas[area].es as Record<string, unknown>) : {}
    const pide = Object.hasOwn(es, clave) ? es[clave] : undefined
    if (pide === undefined || datos.length !== (typeof pide === 'function' ? pide.length : 0)) return undefined
    const f = (textos(area) as Record<string, unknown>)[clave]
    return typeof f === 'function' ? f(...datos) : typeof f === 'string' ? f : undefined
  }

  /**
   * Una frase para guardar o mandar: cómo se dice ahora y con qué se vuelve a decir en otro idioma. Para el paso de un
   * trabajo o un aviso del hilo; un error es `falla` (`server/http.ts`).
   */
  function dicho<N extends keyof A & string, C extends Clave<A[N]['es']>>(
    area: N,
    clave: C,
    ...datos: Datos<A[N]['es'][C]>
  ): Dicho & { texto: string } {
    const texto = frase(area, clave, datos) ?? ''
    return { texto, clave: `${area}.${clave}`, ...(datos.length ? { datos } : {}) }
  }

  /**
   * Lo guardado, en el idioma de ahora. Se queda como se guardó lo de antes, sin `clave`, y lo de otra versión de Hermit,
   * que puede no tener ya esa frase o darle otros datos.
   */
  function enIdioma(texto: string, { clave, datos }: Dicho = {}): string {
    const [area, suya] = clave?.split('.') ?? []
    if (!suya) return texto
    try {
      return frase(area, suya, datos ?? []) || texto
    } catch {
      return texto
    }
  }

  return { textos, dicho, enIdioma }
}
