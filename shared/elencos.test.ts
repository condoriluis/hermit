import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  cardDelElenco,
  deInicio,
  elencoDe,
  elencoEscrito,
  familiaDe,
  lineaElenco,
  mismaFamilia,
  principalDe
} from './elencos.ts'
import type { Card } from './types.ts'

/** Una principal con tres elencos (uno sin card) entre otras dos, y sus cards en cualquier orden. */
const CARDS = [
  { id: 'antes', skill: 'antes' },
  { id: 'a', skill: 'a' },
  {
    id: 'madre',
    skill: 'madre',
    elencos: [
      { id: 'uno', nombre: 'Uno', card: 'a' },
      { id: 'dos', nombre: 'Dos', card: 'b' },
      { id: 'tres', nombre: 'Tres' },
      { id: 'roto', nombre: 'Roto', card: 'no-existe' }
    ]
  },
  { id: 'b', skill: 'b' },
  { id: 'sola', skill: 'sola' }
] as Card[]
const madre = CARDS[2]
const ids = (cards: Card[]) => cards.map((c) => c.id)

test('en las listas sale la principal, en su sitio, y no las de sus elencos', () => {
  assert.deepEqual(ids(deInicio(CARDS)), ['antes', 'madre', 'sola'])
  assert.deepEqual(
    CARDS.map((c) => principalDe(CARDS, c.id)?.id),
    ['antes', 'madre', 'madre', 'madre', 'sola']
  )
  assert.equal(principalDe(CARDS, 'otra'), undefined)
  assert.equal(principalDe(CARDS), undefined)
  // Una copia o una lista sin la principal (`cards.json` de otra versión) no esconde nada.
  assert.deepEqual(ids(deInicio(CARDS.filter((c) => c !== madre))), ['antes', 'a', 'b', 'sola'])
})

test('la familia es la principal con las de sus elencos, y cualquier otra va sola', () => {
  assert.deepEqual(ids(familiaDe(CARDS, madre)), ['madre', 'a', 'b'])
  assert.deepEqual(ids(familiaDe(CARDS, CARDS[1])), ['a'])
  assert.ok(mismaFamilia(CARDS, 'a', 'b') && mismaFamilia(CARDS, 'madre', 'a'))
  assert.ok(!mismaFamilia(CARDS, 'a', 'sola') && !mismaFamilia(CARDS, 'x', 'y') && mismaFamilia(CARDS, 'x', 'x'))
})

test('el hilo nace con la card del elenco; sin elegirlo, sin card o con una que no está, con la principal', () => {
  const con = (elenco?: string) => cardDelElenco(CARDS, madre, elenco).id
  assert.deepEqual(
    ['uno', 'dos', 'tres', 'roto', 'otro', undefined].map((e) => con(e)),
    ['a', 'b', ...Array(4).fill('madre')]
  )
  assert.equal(cardDelElenco(CARDS, CARDS[4], 'uno').id, 'sola')
  assert.deepEqual(
    ['a', 'b', 'madre', undefined].map((id) => elencoDe(CARDS, id)),
    ['uno', 'dos', undefined, undefined]
  )
})

test('la línea del mensaje se escribe y se vuelve a leer, y solo vale un elenco de esa card', () => {
  assert.equal(lineaElenco(madre, 'uno'), 'Elenco: uno (madre/elencos/uno.md)')
  assert.equal(lineaElenco(madre), undefined)
  assert.equal(lineaElenco(madre, 'otro'), undefined)
  assert.equal(lineaElenco(CARDS[4], 'uno'), undefined)
  assert.equal(elencoEscrito(madre, `Una boda\n\n${lineaElenco(madre, 'tres')}`), 'tres')
  for (const texto of [undefined, 'Elenco: otro (x)', 'Mi elenco: uno', 'El Elenco: uno'])
    assert.equal(elencoEscrito(madre, texto), undefined, String(texto))
  assert.equal(elencoEscrito(CARDS[4], 'Elenco: uno'), undefined)
})
