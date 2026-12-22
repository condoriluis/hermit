import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BANDA_FUERTE,
  BANDA_NORMAL,
  BANDA_PICO,
  altoDePico,
  bandaDeNivel,
  cajaDeOnda,
  dbfsDePico,
  FRANJA_NOMBRE,
  MARGEN_ONDA,
  UMBRAL_FUERTE_DBFS,
  UMBRAL_PICO_DBFS
} from './onda-color.ts'

// Un pico de la onda va de 0 a 255 y es la raíz de la amplitud (`picosFFmpeg` en `server/motor.ts`).
const picoDe = (dbfs: number) => Math.round(Math.sqrt(10 ** (dbfs / 20)) * 255)

test('los umbrales son los de un medidor de picos: −12 y −3 dBFS', () => {
  assert.equal(UMBRAL_FUERTE_DBFS, -12)
  assert.equal(UMBRAL_PICO_DBFS, -3)
})

test('el pico se lee en dBFS: 255 es 0 dBFS y el volumen lo sube o lo baja', () => {
  assert.equal(dbfsDePico(255, 1), 0)
  assert.ok(Math.abs(dbfsDePico(255, 0.5) - -6.02) < 0.01)
  assert.ok(Math.abs(dbfsDePico(255, 2) - 6.02) < 0.01)
  assert.ok(Math.abs(dbfsDePico(picoDe(-20), 1) - -20) < 0.2)
  assert.equal(dbfsDePico(0, 1), Number.NEGATIVE_INFINITY)
  assert.equal(dbfsDePico(255, 0), Number.NEGATIVE_INFINITY)
})

test('cada nivel cae en su banda: normal, fuerte y pico', () => {
  assert.equal(bandaDeNivel(picoDe(-30), 1), BANDA_NORMAL)
  assert.equal(bandaDeNivel(picoDe(-13), 1), BANDA_NORMAL)
  assert.equal(bandaDeNivel(picoDe(-11), 1), BANDA_FUERTE)
  assert.equal(bandaDeNivel(picoDe(-4), 1), BANDA_FUERTE)
  assert.equal(bandaDeNivel(picoDe(-2), 1), BANDA_PICO)
  assert.equal(bandaDeNivel(255, 1), BANDA_PICO)
  assert.equal(bandaDeNivel(0, 1), BANDA_NORMAL)
})

test('la banda se mide después del volumen y los fundidos', () => {
  // −6 dBFS es fuerte; al 45 % baja de −12 y vuelve a normal; al 200 % pasa de 0 dBFS y es pico.
  const p = picoDe(-6)
  assert.equal(bandaDeNivel(p, 1), BANDA_FUERTE)
  assert.equal(bandaDeNivel(p, 0.45), BANDA_NORMAL)
  assert.equal(bandaDeNivel(p, 2), BANDA_PICO)
  // Mudo: nada se pinta de rojo.
  assert.equal(bandaDeNivel(255, 0), BANDA_NORMAL)
})

test('la caja de la onda es el alto del audio menos la franja del nombre y un margen', () => {
  // Un audio de la línea de tiempo mide 34 px por dentro: la onda va bajo el nombre, hasta casi el borde de abajo.
  assert.deepEqual(cajaDeOnda(34), { y: FRANJA_NOMBRE + MARGEN_ONDA, alto: 34 - FRANJA_NOMBRE - 2 * MARGEN_ONDA })
  // Sigue el alto del audio.
  assert.deepEqual(cajaDeOnda(80), { y: FRANJA_NOMBRE + MARGEN_ONDA, alto: 80 - FRANJA_NOMBRE - 2 * MARGEN_ONDA })
  // Sin franja (la fila de mezcla), todo el alto menos el margen.
  assert.deepEqual(cajaDeOnda(21, 0), { y: MARGEN_ONDA, alto: 21 - 2 * MARGEN_ONDA })
  // Si bajo el nombre no queda sitio para leer la onda, ocupa todo el alto.
  assert.deepEqual(cajaDeOnda(20), { y: MARGEN_ONDA, alto: 20 - 2 * MARGEN_ONDA })
  assert.deepEqual(cajaDeOnda(0), { y: 0, alto: 0 })
})

test('0 dBFS llega al borde de la caja, en la misma escala raíz del servidor', () => {
  assert.equal(altoDePico(255, 1, 19), 19)
  // Por encima de 0 dBFS (volumen al 200 %) no se sale de la caja.
  assert.equal(altoDePico(255, 2, 19), 19)
  // −6 dBFS: la raíz de la amplitud, 0,707 del alto; al 50 % de volumen, lo mismo que ese nivel.
  assert.ok(Math.abs(altoDePico(picoDe(-6), 1, 100) - 70.7) < 0.5)
  assert.ok(Math.abs(altoDePico(255, 0.5, 100) - 70.7) < 0.1)
  // Lo callado sigue a la vista: −30 dBFS es casi un quinto del alto, no una raya.
  assert.ok(Math.abs(altoDePico(picoDe(-30), 1, 100) - 17.8) < 0.5)
  // Silencio o mudo: la raya mínima de 1 px.
  assert.equal(altoDePico(0, 1, 19), 1)
  assert.equal(altoDePico(255, 0, 19), 1)
})

test('la banda sale del nivel, no del alto dibujado', () => {
  // Con la caja más alta o más baja, el mismo nivel cae en la misma banda.
  const p = picoDe(-6)
  for (const alto of [8, 19, 120]) assert.ok(altoDePico(p, 1, alto) <= alto)
  assert.equal(bandaDeNivel(p, 1), BANDA_FUERTE)
  assert.equal(bandaDeNivel(255, 0.5), BANDA_FUERTE)
})
