import { Fragment, type ReactNode, useSyncExternalStore } from 'react'
import { alCambiarIdioma, idioma, idiomaDeLang, langDe, ponerIdioma } from '../../shared/idioma.ts'
import { textos } from './textos/index.ts'

/**
 * El idioma en las pantallas. Un componente lee sus textos con `useTextos('<area>')` y se vuelve a dibujar cuando la app
 * cambia de idioma, sin recargar: lo escrito, el foco y lo abierto se quedan. Guía: `docs/agents/idiomas.md`.
 */

/**
 * Antes del primer dibujo (`main.tsx`): toma el idioma con que el servidor mandó la página, y desde ahí la página dice
 * siempre el de ahora.
 */
export function empezarIdioma(pagina: { lang: string }) {
  ponerIdioma(idiomaDeLang(pagina.lang))
  return alCambiarIdioma(() => {
    pagina.lang = langDe(idioma())
  })
}

/** El idioma de ahora. Va en las dependencias de lo que se pide al servidor con texto dentro. */
export const useIdioma = () => useSyncExternalStore(alCambiarIdioma, idioma, idioma)

/** Los textos de un área (`web/src/textos/<area>/`): `const t = useTextos('espacio')` y `t.titulo`. */
export function useTextos<A extends Parameters<typeof textos>[0]>(area: A) {
  useIdioma()
  return textos(area)
}

/**
 * Un texto con marcas, en elementos: `rico(t.ayuda, { b: (x) => <b>{x}</b> })` con «Pulsa <b>Reintentar</b>.» Una marca
 * sin nada dentro va `<nombre/>`, y así se pone lo que escribió la persona. No es HTML: lo que no está en `marcas` sale
 * tal cual, como texto.
 */
export function rico(texto: string, marcas: Record<string, (dentro: ReactNode) => ReactNode>): ReactNode {
  const partes: ReactNode[] = []
  let desde = 0
  for (const m of texto.matchAll(/<(\w+)(?:\/>|>(.*?)<\/\1>)/gs)) {
    const marca = Object.hasOwn(marcas, m[1]) && marcas[m[1]]
    if (!marca) continue
    partes.push(texto.slice(desde, m.index))
    partes.push(<Fragment key={m.index}>{marca(m[2] && rico(m[2], marcas))}</Fragment>)
    desde = m.index + m[0].length
  }
  return partes.length ? [...partes, texto.slice(desde)] : texto
}
