import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const REPO = join(fileURLToPath(import.meta.url), '..', '..')
const leer = (...ruta: string[]) => readFileSync(join(REPO, ...ruta), 'utf8')

test('la licencia es la Apache 2.0 a secas, y todo lo que la nombra dice lo mismo', () => {
  const licencia = leer('LICENSE')
  assert.match(licencia.trimStart(), /^Apache License\s+Version 2\.0, January 2004/)
  assert.match(licencia, /END OF TERMS AND CONDITIONS/)
  assert.equal(JSON.parse(leer('package.json')).license, 'Apache-2.0')
  assert.equal(JSON.parse(leer('package-lock.json')).packages[''].license, 'Apache-2.0')
  for (const f of ['LICENSE', 'NOTICE', 'README.md', 'CONTRIBUTING.md'])
    assert.doesNotMatch(leer(f), /commons clause/i, f)
})

test('los instaladores de los tres sistemas llevan la licencia y los avisos', () => {
  const compilar = leer('scripts', 'compilar.mjs')
  const recursos = compilar.slice(compilar.indexOf('extraResources: ['), compilar.indexOf('win: { icon'))
  assert.match(recursos, /^\s*\.\.\.LICENCIAS,$/m)
  for (const f of ['LICENSE', 'NOTICE']) assert.match(compilar, new RegExp(`join\\(REPO, '${f}'\\)`))
})
