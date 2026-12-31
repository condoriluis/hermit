import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { NO_SE_BORRO, SE_ESCRIBE, seTocan } from './carpetas.ts'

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

test('por qué no se borra algo va en el idioma de ahora', (t) => {
  t.after(() => ponerIdioma('es-419'))
  const es = 'se está renderizando, exportando o subtitulando un video de su carpeta'
  assert.deepEqual([SE_ESCRIBE, NO_SE_BORRO], [es, `No se borró: ${es}. Espera a que termine.`])
  ponerIdioma('en')
  const en = 'a video in its folder is being rendered, exported, or captioned'
  assert.deepEqual([SE_ESCRIBE, NO_SE_BORRO], [en, `Not deleted: ${en}. Wait for it to finish.`])
  ponerIdioma('es-419')
  assert.equal(SE_ESCRIBE, es)
})
