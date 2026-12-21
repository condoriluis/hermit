import assert from 'node:assert/strict'
import test from 'node:test'
import { celdas, type IndiceTira, segundoDeFuente, type Tira } from './tiras.ts'

/** Una fuente de 40 s con un cuadro cada 0,5 s (80 cuadros: hojas de 60 y de 20), vertical de 46×80. */
const indice: IndiceTira = {
  v: 'abc',
  cada: 0.5,
  n: 80,
  porHoja: 60,
  ancho: 46,
  alto: 80,
  listas: [0, 1],
  pendientes: 0
}
const tira = (t: Partial<Tira> = {}): Tira => ({ indice, url: (h) => `/hoja/${h}`, segs: [[0, 40]], ...t })

test('segundoDeFuente recorre los tramos, al revés o congelado', () => {
  const t = { segs: [[2, 4] as [number, number], [10, 12] as [number, number]] }
  assert.equal(segundoDeFuente(t, 0), 2)
  assert.equal(segundoDeFuente(t, 0.25), 3)
  assert.equal(segundoDeFuente(t, 0.75), 11)
  assert.equal(segundoDeFuente(t, 1), 12)
  assert.equal(segundoDeFuente({ ...t, reversa: true }, 0), 12)
  assert.equal(segundoDeFuente({ ...t, congelarEn: 7 }, 0.9), 7)
})

test('celdas: una por cada ancho de cuadro, con el cuadro del segundo de su centro', () => {
  // Bloque de 0 a 40 s en 920 px y celdas de 40 px de alto (23 px de ancho): 40 celdas, una por segundo.
  const cs = celdas(tira(), 920, 40, 0, 920)
  assert.equal(cs.length, 40)
  assert.deepEqual(cs[0], { x: 0, w: 23, hoja: 0, k: 1, m: 60 })
  // La celda 35 (35,5 s): cuadro 71, el 11 de la segunda hoja, que tiene 20.
  assert.deepEqual(cs[35], { x: 805, w: 23, hoja: 1, k: 11, m: 20 })
  // Solo lo visible.
  assert.deepEqual(
    celdas(tira(), 920, 40, 100, 200).map((c) => c.x),
    [92, 115, 138, 161, 184]
  )
})

test('celdas: recortar solo elige otros cuadros, y las hojas que faltan no salen', () => {
  const recortado = celdas(tira({ segs: [[30, 40]] }), 230, 40, 0, 230)
  assert.equal(recortado.length, 10)
  assert.ok(recortado.every((c) => c.hoja === 1))
  const sinSegunda = celdas(tira({ indice: { ...indice, listas: [0] } }), 920, 40, 0, 920)
  assert.ok(sinSegunda.length > 0 && sinSegunda.every((c) => c.hoja === 0))
  assert.deepEqual(celdas(tira({ indice: { ...indice, ancho: 0, listas: [] } }), 920, 40, 0, 920), [])
})
