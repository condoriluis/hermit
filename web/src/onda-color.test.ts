import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BANDA_FUERTE,
  BANDA_NORMAL,
  BANDA_PICO,
  bandaDeNivel,
  dbfsDePico,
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
