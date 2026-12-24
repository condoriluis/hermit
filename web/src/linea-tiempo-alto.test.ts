import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ALTO_PISTA_DEFECTO,
  ALTO_PISTA_MAX,
  ALTO_PISTA_MIN,
  altoDePista,
  altoElegido,
  altoMinimo,
  conAltoDePista,
  leerAlto,
  leerAltosPistas,
  limitesLinea,
  MONITOR_MIN,
  pasoEnBorde
} from './linea-tiempo-alto.ts'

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

test('arrastrando junto a un borde, las pistas se desplazan un paso', () => {
  // La vista de las pistas va de 400 a 700 px; las filas fijas ocupan sus primeros 140.
  const vista = { arriba: 400, abajo: 700, fijo: 140 }
  assert.equal(pasoEnBorde(690, vista), 10)
  assert.equal(pasoEnBorde(673, vista), 10)
  assert.equal(pasoEnBorde(672, vista), 0)
  // Justo bajo las filas fijas, hacia arriba; sobre ellas (soltar en una unión), nada.
  assert.equal(pasoEnBorde(545, vista), -10)
  assert.equal(pasoEnBorde(530, vista), 0)
  assert.equal(pasoEnBorde(600, vista), 0)
})

test('el alto de cada pista de audio: el suyo, o el de por defecto', () => {
  // Hoy cada fila mide 44 px: ese es el mínimo; por defecto es algo más alta, para leer la onda de un vistazo.
  assert.equal(ALTO_PISTA_MIN, 44)
  assert.ok(ALTO_PISTA_DEFECTO > ALTO_PISTA_MIN && ALTO_PISTA_DEFECTO < ALTO_PISTA_MAX)
  assert.equal(altoDePista({}, 'voz'), ALTO_PISTA_DEFECTO)
  assert.equal(altoDePista({ voz: 90 }, 'voz'), 90)
  assert.equal(altoDePista({ voz: 90 }, '1'), ALTO_PISTA_DEFECTO)
})

test('arrastrar el borde de una pista la deja entre el mínimo y el máximo, en px enteros', () => {
  assert.deepEqual(conAltoDePista({}, 'voz', 80.6), { voz: 81 })
  assert.deepEqual(conAltoDePista({ voz: 81 }, '2', 10), { voz: 81, 2: ALTO_PISTA_MIN })
  assert.deepEqual(conAltoDePista({}, '1', 900), { 1: ALTO_PISTA_MAX })
  // Doble clic: vuelve a la de por defecto y deja de recordarse.
  assert.deepEqual(conAltoDePista({ voz: 81, 2: 60 }, 'voz', null), { 2: 60 })
  // No cambia el objeto de antes.
  const antes = { voz: 81 }
  conAltoDePista(antes, 'voz', 100)
  assert.deepEqual(antes, { voz: 81 })
})

test('los altos recordados: solo números razonables, cada uno entre los límites', () => {
  assert.deepEqual(leerAltosPistas(JSON.stringify({ voz: 90, 1: 120 })), { voz: 90, 1: 120 })
  assert.deepEqual(leerAltosPistas(JSON.stringify({ voz: 9000, 1: 3 })), { voz: ALTO_PISTA_MAX, 1: ALTO_PISTA_MIN })
  assert.deepEqual(leerAltosPistas(JSON.stringify({ voz: 'alto', 1: null, 2: -5, 3: 70 })), { 3: 70 })
  assert.deepEqual(leerAltosPistas(JSON.stringify([90])), {})
  assert.deepEqual(leerAltosPistas('roto{'), {})
  assert.deepEqual(leerAltosPistas(null), {})
})

test('con las pistas a su alto por defecto, o al máximo, el monitor de una ventana de 1100×700 conserva su mínimo', () => {
  // A 1100×700, el monitor y la línea tienen 577 px (medido en la app: la ventana menos la cabecera y las fases).
  const espacio = 577
  for (const pista of [ALTO_PISTA_DEFECTO, ALTO_PISTA_MAX]) {
    const minimo = altoMinimo([22, 30, 88, pista, pista, pista], 3)
    assert.ok(minimo <= espacio - MONITOR_MIN, `pista de ${pista} px: la línea pide ${minimo}`)
  }
})
