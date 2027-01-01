import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const { cuantosNavegadores } = createRequire(import.meta.url)('../skills/video-base/scripts/equipo.cjs') as {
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
