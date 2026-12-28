import assert from 'node:assert/strict'
import test from 'node:test'

// Temporal (#788): falla a propósito, solo en Linux, para ver en rojo su check. Se quita en el commit siguiente.
test('falla a propósito en Linux', () => {
  assert.notEqual(process.platform, 'linux')
})
