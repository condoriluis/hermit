import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

type Maquina = { nucleos: number; libre: number; total: number; sistema: string }
const { cuantasPestanas, cuantosNavegadores } = createRequire(import.meta.url)(
  '../skills/video-base/scripts/equipo.cjs'
) as {
  cuantasPestanas: (pide: string | undefined, o: Maquina) => number
  cuantosNavegadores: (o: {
    software: boolean
    nucleos: number
    libre: number
    total: number
    sistema: string
  }) => number
}
const GB = 1024 ** 3
const con = (software: boolean, nucleos: number, libre: number, total: number, sistema = 'linux') =>
  cuantosNavegadores({ software, nucleos, libre: libre * GB, total: total * GB, sistema })

test('una escena en 3D usa los navegadores que aguanta la computadora, sin dejarla trabada', () => {
  assert.equal(con(true, 4, 12, 16), 3, 'queda un núcleo libre')
  assert.equal(con(true, 16, 24, 32), 8, 'nunca más de ocho')
  assert.equal(con(true, 8, 5, 16, 'win32'), 2, 'los que caben en la memoria libre')
  assert.equal(con(true, 2, 1, 4), 1, 'siempre uno')
  assert.equal(con(false, 16, 24, 32, 'win32'), 2, 'con tarjeta de video bastan dos')
  assert.equal(con(true, 8, 0.5, 24, 'darwin'), 4, 'en Mac la memoria libre engaña')
})

test('el cómic abre las pestañas que caben en la memoria libre, y con memoria de sobra, las de siempre', () => {
  const pestanas = (pide: string | undefined, nucleos: number, libre: number, total: number, sistema = 'win32') =>
    cuantasPestanas(pide, { nucleos, libre: libre * GB, total: total * GB, sistema })
  // Donde se midió: 12 núcleos, unos 9 GB libres. Con las siete de siempre quedaban 0,01 GB (#847).
  const abre = pestanas('66%', 12, 9.1, 16)
  assert.ok(abre > 1 && (9.1 * abre) / 7 <= 9.1 - 2, `${abre} pestañas no dejan 2 GB`)
  assert.equal(pestanas('66%', 12, 12, 16), 7, 'con memoria no va más lento')
  assert.equal(pestanas('66%', 12, 24, 32), 7)
  assert.equal(pestanas('66%', 12, 1, 8), 1, 'siempre una')
  assert.equal(pestanas('66%', 12, 0.5, 24, 'darwin'), 4, 'en Mac la memoria libre engaña')
  assert.equal(pestanas('3', 12, 24, 32), 3)
  assert.equal(pestanas(undefined, 12, 24, 32), 6, 'sin pedirlas, las de Remotion')
})
