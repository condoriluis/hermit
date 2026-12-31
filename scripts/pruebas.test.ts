import assert from 'node:assert/strict'
import test from 'node:test'
import { archivosDePrueba, repartir } from './pruebas.ts'

test('las partes del CI llevan entre todas cada archivo de `npm test`, una sola vez y sin partes vacías', () => {
  const todos = archivosDePrueba()
  assert.ok(todos.includes('scripts/pruebas.test.ts') && todos.includes('server/unir-montaje.test.ts'))
  for (const n of [1, 2, 3]) {
    const partes = repartir(todos, n)
    assert.equal(partes.length, n)
    assert.deepEqual(partes.flat().sort(), [...todos].sort())
    assert.ok(partes.every((p) => p.length > 0))
  }
})
