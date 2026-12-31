import type { Card } from './types.ts'

/**
 * Una card con varios elencos (`elencos` de `Card`): la principal, que sale en el inicio, y las de sus elencos, que no.
 * La card de un elenco sigue siendo una card entera, con su id, su carpeta, sus personajes y sus videos: un hilo o un
 * proyecto suyo, de antes o de ahora, se abre y se publica con ella. Lo que enseña una lista de estilos pasa por aquí;
 * nadie pregunta por el id de una card.
 */

type ConElencos = Pick<Card, 'id' | 'elencos'>

/** La card que representa a esa en las listas: la que la nombra en sus `elencos` o, si ninguna, ella misma. */
export const principalDe = <C extends ConElencos>(cards: readonly C[], id?: string): C | undefined =>
  id ? (cards.find((c) => c.elencos?.some((e) => e.card === id)) ?? cards.find((c) => c.id === id)) : undefined

/** Las cards que se eligen: sin las de los elencos de otra. */
export const deInicio = <C extends ConElencos>(cards: readonly C[]): C[] =>
  cards.filter((c) => principalDe(cards, c.id)?.id === c.id)

/** Una card principal con las de sus elencos. Otra cualquiera va sola. */
export const familiaDe = <C extends ConElencos>(cards: readonly C[], card: C): C[] => [
  card,
  ...cards.filter((c) => c.id !== card.id && principalDe(cards, c.id)?.id === card.id)
]

/** Si dos ids son de la misma card o de sus elencos. Uno que no es de ninguna solo es igual a sí mismo. */
export function mismaFamilia(cards: readonly ConElencos[], a: string, b: string): boolean {
  const una = principalDe(cards, a)
  return a === b || (!!una && una.id === principalDe(cards, b)?.id)
}

/** El elenco de una card de elenco; nada si no lo es. */
export const elencoDe = (cards: readonly ConElencos[], id?: string): string | undefined =>
  id ? principalDe(cards, id)?.elencos?.find((e) => e.card === id)?.id : undefined

/** La card con que nace un hilo de ese elenco: la suya o, sin elegirlo o si no tiene, la principal. */
export function cardDelElenco<C extends ConElencos>(cards: readonly C[], card: C, elenco?: string): C {
  const suya = card.elencos?.find((e) => e.id === elenco)?.card
  return familiaDe(cards, card).find((c) => c.id === suya) ?? card
}

/** La línea del primer mensaje: el elenco y su archivo, desde la carpeta de las skills. La lee la skill: no se traduce. */
export const lineaElenco = (card: Pick<Card, 'skill' | 'elencos'>, elenco?: string): string | undefined =>
  card.elencos?.some((e) => e.id === elenco) ? `Elenco: ${elenco} (${card.skill}/elencos/${elenco}.md)` : undefined

/** El elenco que ya dice el mensaje (uno copiado de otro hilo): manda sobre el elegido. */
export const elencoEscrito = (card: Pick<Card, 'elencos'>, texto = ''): string | undefined => {
  const id = /^Elenco: ([\w-]+)/m.exec(texto)?.[1]
  return card.elencos?.find((e) => e.id === id)?.id
}
