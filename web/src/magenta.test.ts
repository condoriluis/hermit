import assert from 'node:assert/strict'
import { test } from 'node:test'
import { quitarMagenta, rodea } from './magenta.ts'

/** El fondo como lo deja un JPEG, un rojo, un morado de dibujo y la mitad de rojo con la mitad de fondo. */
const COLORES: Record<string, number[]> = {
  '.': [250, 4, 247, 255],
  r: [200, 30, 20, 255],
  m: [120, 40, 150, 255],
  '/': [228, 15, 138, 255],
  ' ': [0, 0, 0, 0]
}
/** Un dibujo de letras: cada una, un punto. */
const dibujo = (...filas: string[]) =>
  [
    new Uint8ClampedArray(filas.flatMap((f) => [...f].flatMap((c) => COLORES[c]))),
    filas[0].length,
    filas.length
  ] as const

test('rodea: el fondo magenta se reconoce aunque el dibujo toque el borde, y lo que llena el cuadro no es un recorte', () => {
  assert.equal(rodea(...dibujo('....', '.rr.', '.rr.', '.rr.')), 'magenta')
  assert.equal(rodea(...dibujo('    ', ' rr ', ' rr ')), 'nada')
  assert.equal(rodea(...dibujo('rrrr', 'r..r', 'rrrr')), 'dibujo')
  assert.equal(rodea(...dibujo('mmmm', 'mmmm', 'mmmm')), 'dibujo', 'un cielo morado es del dibujo')
  assert.equal(rodea(...dibujo('.')), 'magenta')
})

test('quitarMagenta: el fondo queda transparente, el filo sin halo, y los colores de dentro, igual', () => {
  const [d, ancho, alto] = dibujo('..........', './rrrrrrrm', '..........')
  quitarMagenta(d, ancho, alto)
  const punto = (x: number, y: number) => [...d.slice((y * ancho + x) * 4, (y * ancho + x) * 4 + 4)]
  assert.equal(punto(0, 0)[3], 0)
  assert.equal(punto(9, 2)[3], 0)
  assert.deepEqual(punto(4, 1), COLORES.r)
  const [r, g, b, a] = punto(1, 1)
  assert.ok(a > 100 && a < 160, `el filo queda a medias: ${a}`)
  assert.ok(Math.min(r, b) - g < 5, `sin magenta: ${[r, g, b]}`)
  // Lejos del fondo, un morado es del dibujo.
  const [lejos, w, h] = dibujo('.rrrrrmm')
  quitarMagenta(lejos, w, h)
  assert.deepEqual([...lejos.slice(-4)], COLORES.m)
})
