import assert from 'node:assert/strict'
import { test } from 'node:test'
import { altoElegido, altoMinimo, leerAlto, limitesLinea, MONITOR_MIN } from './linea-tiempo-alto.ts'

test('el alto mínimo: la barra, las filas fijas y una fila más', () => {
  // Regla 22, Texto 30, Video 88 (fijas) y dos filas de audio de 44: entra solo la primera.
  assert.equal(altoMinimo([22, 30, 88, 44, 44], 3), 29 + 22 + 30 + 88 + 44 + 8)
  // Sin filas debajo de las fijas, el mínimo es todo lo que hay.
  assert.equal(altoMinimo([22, 88], 2), 29 + 22 + 88 + 8)
})

test('los límites: el monitor conserva su mínimo y la línea el suyo', () => {
  assert.deepEqual(limitesLinea({ espacio: 600, minimo: 221 }), { min: 221, max: 600 - MONITOR_MIN })
  // Una ventana tan baja que no caben los dos: la línea no baja de su mínimo.
  assert.deepEqual(limitesLinea({ espacio: 400, minimo: 221 }), { min: 221, max: 221 })
  // Sin medir aún el espacio, sin tope.
  assert.equal(limitesLinea({ espacio: 0, minimo: 221 }).max, Number.POSITIVE_INFINITY)
})

test('el alto elegido con el divisor queda entre los límites', () => {
  const l = { min: 221, max: 300 }
  assert.equal(altoElegido(250.4, l), 250)
  assert.equal(altoElegido(900, l), 300)
  assert.equal(altoElegido(10, l), 221)
})

test('el alto recordado: un número razonable o automático', () => {
  assert.equal(leerAlto(JSON.stringify({ alto: 320 })), 320)
  assert.equal(leerAlto(JSON.stringify({ alto: null })), null)
  assert.equal(leerAlto(null), null)
  assert.equal(leerAlto('roto{'), null)
  assert.equal(leerAlto(JSON.stringify({ alto: 'alto' })), null)
  assert.equal(leerAlto(JSON.stringify({ alto: -5 })), null)
  assert.equal(leerAlto(JSON.stringify({ alto: Number.MAX_VALUE })), null)
})
