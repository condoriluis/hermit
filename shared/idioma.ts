import { VENTA } from './venta.ts'

/**
 * En qué idioma está la app: español latino o inglés. Es uno por proceso: el servidor lo guarda en `data/idioma.json`
 * (`server/idioma.ts`) y se lo dice a cada ventana, y cada lado lo lee al escribir un texto, una fecha o una cifra
 * (`textos`, `toLocale…`, `Intl`), nunca al cargar el archivo. Cómo se añade un texto: `docs/agents/idiomas.md`.
 */

/**
 * El tercero es el español alargado: cada texto, un 35 % más largo. Solo sirve para programar: enseña lo que se corta y
 * los textos que nadie pasó al diccionario, que salen normales. Para `Intl` es español latino, porque lo que va detrás de
 * `-x-` no cuenta.
 */
export const IDIOMAS = ['es-419', 'en', 'es-419-x-largo'] as const
export type Idioma = (typeof IDIOMAS)[number]

/** Si la opción se enseña. En la app que se vende espera a que todo esté en inglés (13.W, #12): hasta ahí, español. */
export const SE_ELIGE = !VENTA

/**
 * @deprecated Fijo en español: lo de ahora es `idioma()`, leído al escribir. Queda hasta que lo deje la última pantalla.
 */
export const IDIOMA = 'es-419'

let actual: Idioma = 'es-419'
const oyentes = new Set<() => void>()

/** El idioma de ahora. En una pantalla, `useIdioma()` o `useTextos()` (`web/src/idioma.tsx`), que la vuelven a dibujar. */
export const idioma = (): Idioma => actual

/** Cambia el de este proceso y avisa. No lo guarda: eso es `cambiarIdioma` (`server/idioma.ts`). */
export function ponerIdioma(nuevo: Idioma) {
  if (nuevo === actual) return
  actual = nuevo
  for (const f of [...oyentes]) f()
}

/** Avisa cuando cambia. Devuelve cómo dejar de oírlo. */
export function alCambiarIdioma(f: () => void): () => void {
  oyentes.add(f)
  return () => void oyentes.delete(f)
}

export const esIdioma = (x: unknown): x is Idioma => IDIOMAS.includes(x as Idioma)

/** El `lang` de la página. El español sigue siendo `es`, como siempre. */
export const langDe = (i: Idioma) => (i === 'es-419' ? 'es' : i)
/** Y al revés: con qué idioma llegó la página. */
export const idiomaDeLang = (lang: string): Idioma => (esIdioma(lang) ? lang : 'es-419')

/**
 * Con cuál empieza: el guardado; si no hay, español para quien ya tenía hilos (una actualización no le cambia el idioma a
 * nadie) y el de la computadora para quien empieza: cualquier español da español, y lo demás, inglés.
 */
export function idiomaInicial(o: { guardado?: unknown; hayHilos: boolean; sistema: string }): Idioma {
  if (esIdioma(o.guardado)) return o.guardado
  return o.hayHilos || /^es(?![a-z])/i.test(o.sistema) ? 'es-419' : 'en'
}
