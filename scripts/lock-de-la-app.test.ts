/** La app que se vende lleva las versiones del package-lock.json del repo. Sin red y sin instalar nada. */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { distintosDelLock, type Lock, lockDeLaApp } from './lock-de-la-app.ts'

const APP = { name: 'hermit', version: '1.0.0', type: 'module' }

const LOCK: Lock = {
  lockfileVersion: 3,
  packages: {
    '': { dependencies: { a: '^1.0.0', otro: '^1.0.0' }, devDependencies: { ventana: '^1.0.0' } },
    'node_modules/a': {
      version: '1.0.0',
      integrity: 'sha512-a',
      dependencies: { b: '^1.0.0' },
      optionalDependencies: { programa: '1.0.0', 'de-otro-sistema': '1.0.0' },
      peerDependencies: { par: '^1.0.0', suelto: '^1.0.0' },
      peerDependenciesMeta: { suelto: { optional: true } }
    },
    'node_modules/a/node_modules/b': { version: '1.5.0', dependencies: { c: '^1.0.0' } },
    'node_modules/b': { version: '2.0.0' },
    'node_modules/c': { version: '1.2.3', dependencies: { b: '^2.0.0', a: '^1.0.0' } },
    'node_modules/par': { version: '1.1.0', peer: true },
    'node_modules/suelto': { version: '1.0.0', optional: true },
    'node_modules/programa': { version: '1.0.0', optional: true, os: ['linux'], dependencies: { pieza: '1.0.0' } },
    'node_modules/pieza': { version: '1.0.0', dev: true },
    'node_modules/otro': { version: '1.0.0', dependencies: { pieza: '1.0.0' } },
    'node_modules/ventana': { version: '3.0.0', dev: true }
  }
}

test('lleva lo que piden los paquetes elegidos, en su versión y su carpeta, y nada más', () => {
  const { paquete, lock } = lockDeLaApp(LOCK, ['a'], APP)
  assert.deepEqual(paquete, { ...APP, dependencies: { a: '1.0.0' } })
  assert.deepEqual(lock.packages[''], { name: 'hermit', version: '1.0.0', dependencies: { a: '1.0.0' } })
  assert.deepEqual(
    Object.entries(lock.packages)
      .slice(1)
      .map(([ruta, e]) => [ruta, e.version]),
    [
      ['node_modules/a', '1.0.0'],
      ['node_modules/a/node_modules/b', '1.5.0'],
      ['node_modules/b', '2.0.0'],
      ['node_modules/c', '1.2.3'],
      ['node_modules/par', '1.1.0'],
      ['node_modules/pieza', '1.0.0'],
      ['node_modules/programa', '1.0.0']
    ]
  )
  assert.deepEqual(lock.packages['node_modules/a'], LOCK.packages['node_modules/a'])
})

test('marca como opcional solo lo que nadie más necesita, sin fiarse de las marcas del repo', () => {
  const opcionales = (paquetes: string[]) => {
    const { packages } = lockDeLaApp(LOCK, paquetes, APP).lock
    return Object.keys(packages).filter((ruta) => packages[ruta].optional)
  }
  assert.deepEqual(opcionales(['a']), ['node_modules/pieza', 'node_modules/programa'])
  assert.deepEqual(opcionales(['a', 'otro']), ['node_modules/programa'])
  assert.deepEqual(opcionales(['otro', 'a']), ['node_modules/programa'])
  assert.deepEqual(lockDeLaApp(LOCK, ['ventana'], APP).lock.packages['node_modules/ventana'], { version: '3.0.0' })
})

test('si falta un paquete en el lock, lo dice y no sigue', () => {
  const { 'node_modules/c': _, ...packages } = LOCK.packages
  assert.throws(() => lockDeLaApp({ ...LOCK, packages }, ['a'], APP), /Falta c, que pide b, en package-lock\.json/)
  assert.throws(() => lockDeLaApp(LOCK, ['nuevo'], APP), /Falta nuevo en package-lock\.json/)
})

test('con el package-lock.json del repo, cada paquete es el mismo que allí', () => {
  const repo: Lock = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package-lock.json'), 'utf8'))
  const { packages } = lockDeLaApp(repo, ['@playwright/mcp', '@anthropic-ai/claude-agent-sdk', 'koffi'], APP).lock
  assert.ok(packages['node_modules/@modelcontextprotocol/sdk'], 'lleva lo que pide el SDK de Claude')
  assert.ok(packages['node_modules/@anthropic-ai/claude-agent-sdk-linux-x64'].optional, 'su programa es opcional')
  for (const [ruta, e] of Object.entries(packages).slice(1)) {
    assert.equal(e.version, repo.packages[ruta].version, ruta)
    assert.equal(e.integrity, repo.packages[ruta].integrity, ruta)
    assert.ok(e.integrity, `${ruta}: sin integrity, npm no lo comprueba`)
  }
})

test('encuentra lo instalado con otra versión, también dentro de otro paquete', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-lock-'))
  const instalar = (ruta: string, version: string) => {
    mkdirSync(join(raiz, ruta), { recursive: true })
    writeFileSync(join(raiz, ruta, 'package.json'), JSON.stringify({ version }))
  }
  const lock: Lock = {
    lockfileVersion: 3,
    packages: {
      'node_modules/@x/a': { version: '1.0.0' },
      'node_modules/@x/a/node_modules/b': { version: '3.1.1' }
    }
  }
  try {
    assert.deepEqual(distintosDelLock(raiz, lock), [])
    instalar('node_modules/@x/a', '1.0.0')
    instalar('node_modules/@x/a/node_modules/b', '3.1.1')
    mkdirSync(join(raiz, 'node_modules', '.bin'))
    assert.deepEqual(distintosDelLock(raiz, lock), [])
    instalar('node_modules/@x/a/node_modules/b', '3.1.2')
    instalar('node_modules/c', '1.0.0')
    assert.deepEqual(distintosDelLock(raiz, lock), [
      'node_modules/@x/a/node_modules/b: 3.1.2 (en package-lock.json, 3.1.1)',
      'node_modules/c: 1.0.0 (en package-lock.json, no está)'
    ])
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
})
