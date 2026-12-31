import assert from 'node:assert/strict'
import test from 'node:test'
import { direccionAparte, nombreAparte } from './aparte.ts'

const nombre = (id: string) => nombreAparte(`/api/sessions/${id}/motor`) ?? ''

test('cada hilo tiene su dirección, válida, y dos hilos nunca comparten una', () => {
  assert.equal(nombre('mjk2x9ab1c2d'), 'mjk2x9ab1c2d')
  assert.equal(nombreAparte('/api/modelos3d/visor/index.html'), 'visor')
  const ids = ['abc', 'Abc', 'ABC', 'a_b', 'a-b', '-ab', 'ab-', 'visor', 'h-616263', 'xn--a', '616263', 'a'.repeat(63)]
  ids.push('a'.repeat(64), `${'a'.repeat(64)}B`)
  const nombres = ids.map(nombre)
  assert.equal(new Set([...nombres, 'visor']).size, ids.length + 1)
  for (const [i, n] of nombres.entries()) {
    for (const parte of n.split('.')) assert.match(parte, /^(?!-)[a-z0-9-]{1,63}(?<!-)$/, ids[i])
    // El navegador no la cambia: el servidor recibe el mismo nombre que se armó.
    assert.equal(new URL(direccionAparte(`/api/sessions/${ids[i]}/motor`, 4848)).host, `${n}.localhost:4848`)
  }
})

test('lo que no es código aparte no tiene dirección propia', () => {
  for (const ruta of [
    '/',
    '/ws',
    '/api/state',
    '/api/sessions/abc/archivo',
    '/api/sessions/abc/motorista',
    '/x/api/sessions/abc/motor'
  ])
    assert.equal(nombreAparte(ruta), undefined, ruta)
})
