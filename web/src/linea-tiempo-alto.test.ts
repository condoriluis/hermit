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
  IMAGEN_MIN,
  LINEA_MIN,
  leerAlto,
  leerAltosPistas,
  limitesLinea,
  MARCO_MONITOR,
  pasoEnBorde
} from './linea-tiempo-alto.ts'

test('el alto mínimo: la barra, las filas fijas y una fila más', () => {
  // Regla 22, Texto 30, Video 88 (fijas) y dos filas de audio de 44: entra solo la primera.
  assert.equal(altoMinimo([22, 30, 88, 44, 44], 3), 29 + 22 + 30 + 88 + 44 + 8)
  // Sin filas debajo de las fijas, el mínimo es todo lo que hay.
  assert.equal(altoMinimo([22, 88], 2), 29 + 22 + 88 + 8)
})

/** Lo que mide la imagen con la línea en su tope. */
const imagenCon = (espacio: number, marco: number, minimo = 233) =>
  espacio - marco - limitesLinea({ espacio, marco, minimo }).max

test('la imagen, sin su barra, conserva 240 px o el 40 % del alto libre, lo que sea más', () => {
  // Los altos libres medidos en la app a 900×600, 1024×640, 1280×800, 1440×1080 y 853×533, con la barra en una y dos líneas.
  for (const espacio of [477, 517, 677, 957, 410])
    for (const marco of [58, MARCO_MONITOR, 111]) {
      const imagen = imagenCon(espacio, marco)
      const pide = Math.max(IMAGEN_MIN, espacio * 0.4)
      const cabe = espacio - marco - pide >= LINEA_MIN
      assert.ok(
        cabe ? imagen >= pide && imagen < pide + 1 : imagen === espacio - marco - LINEA_MIN,
        `${espacio}: ${imagen}`
      )
    }
  assert.equal(imagenCon(477, 58), IMAGEN_MIN)
  assert.ok(imagenCon(957, 74) >= 382)
})

test('si no caben los dos, la línea se queda en su barra, la regla y un trozo de fila, sin saltos al cambiar la ventana', () => {
  assert.equal(limitesLinea({ espacio: 277, marco: 58, minimo: 233 }).max, LINEA_MIN)
  let antes = limitesLinea({ espacio: 200, marco: 74, minimo: 233 }).max
  for (let espacio = 201; espacio < 1400; espacio++) {
    const { max } = limitesLinea({ espacio, marco: 74, minimo: 233 })
    assert.ok(max >= antes && max - antes <= 1, `a ${espacio} pasa de ${antes} a ${max}`)
    antes = max
  }
})

test('con sitio, la línea no baja de sus filas fijas y una más; sin él, solo la regla se queda fija', () => {
  assert.deepEqual(limitesLinea({ espacio: 677, marco: 74, minimo: 233 }), { min: 233, max: 332, sueltas: false })
  assert.deepEqual(limitesLinea({ espacio: 477, marco: 58, minimo: 233 }), { min: LINEA_MIN, max: 179, sueltas: true })
  // Sin medir aún el espacio, sin tope.
  assert.deepEqual(limitesLinea({ espacio: 0, marco: 74, minimo: 221 }), {
    min: 221,
    max: Number.POSITIVE_INFINITY,
    sueltas: false
  })
})

test('mover el divisor no suelta ni fija las filas: lo decide la ventana, no el alto elegido', () => {
  for (const espacio of [477, 577, 578, 580, 677]) {
    const l = limitesLinea({ espacio, marco: 74, minimo: 233 })
    // Todo lo que deja elegir enseña las filas fijas y una más, o va con ellas sueltas.
    for (let y = 0; y < 900; y += 7) assert.ok(l.sueltas || altoElegido(y, l) >= 233)
  }
})

test('el alto elegido con el divisor queda entre los límites', () => {
  const l = { min: 221, max: 300, sueltas: false }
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
