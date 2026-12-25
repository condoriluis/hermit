import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { seTocan } from './carpetas.ts'

test('dos carpetas se tocan si una contiene a la otra', (t) => {
  const r = mkdtempSync(join(tmpdir(), 'hermit-tocan-'))
  t.after(() => rmSync(r, { recursive: true, force: true }))
  assert.equal(seTocan(join(r, 'a'), join(r, 'a')), true)
  assert.equal(seTocan(join(r, 'a'), join(r, 'a', 'b')), true)
  assert.equal(seTocan(join(r, 'a', 'b'), join(r, 'a')), true)
  assert.equal(seTocan(join(r, 'a'), join(r, 'a-2')), false)
  // Windows y Mac no distinguen mayúsculas. En Linux se toma igual por la misma: de dos dudas, la que no borra nada.
  assert.equal(seTocan(join(r, 'A'), join(r, 'a')), true)
  // Por un enlace se llega a la misma.
  mkdirSync(join(r, 'real'))
  symlinkSync(join(r, 'real'), join(r, 'enlace'), 'junction')
  assert.equal(seTocan(join(r, 'enlace'), join(r, 'real')), true)
})
