import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { rutaPython } from './medios.ts'

/*
 * Ctrl+C en la corrida de un estilo (#847): enseñaba la traza de Python, dejaba un Chrome corriendo y unos 8 MB en
 * `out/tmp`. Ahora dice un renglón, sale con 130, cierra lo que lanzó y borra los temporales (`cancelar.py`).
 */

const SCRIPTS = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts')
const python = rutaPython()
const hay = !spawnSync(python, ['--version']).error
let carpeta = ''

before(() => {
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-cancelar-'))
})
after(() => rmSync(carpeta, { recursive: true, force: true }))

/** Un proyecto a medio render, y el script que lo hacía: toma el candado, dice «listo» y sigue con `codigo`. */
function aMedias(nombre: string, codigo: string) {
  const raiz = join(carpeta, nombre)
  mkdirSync(join(raiz, 'out', 'tmp', 'puppeteer_dev_chrome_profile-x'), { recursive: true })
  mkdirSync(join(raiz, 'out', 'partes'))
  for (const f of [
    'tmp/puppeteer_dev_chrome_profile-x/cache',
    '_mi-video.mp4',
    '_viejo-1-final.mp4',
    'final.mp4',
    'partes/001.mp4',
    'partes/_render-7.mp4'
  ])
    writeFileSync(join(raiz, 'out', f), 'x')
  const script = join(raiz, 'hacer.py')
  const lineas = [
    'import signal, subprocess, sys, time',
    'from pathlib import Path',
    `sys.path.insert(0, ${JSON.stringify(SCRIPTS)})`,
    'import hermit, candado',
    'from momentos import Reloj',
    'raiz = Path(__file__).parent',
    'reloj = Reloj(raiz)',
    'candado.tomar(raiz)',
    'try:',
    ...codigo.split('\n').map((l) => `    ${l}`),
    'finally:',
    '    candado.soltar(raiz)'
  ]
  writeFileSync(script, lineas.join('\n'))
  return { raiz, script }
}

/** Lo que tiene que quedar: lo hecho, y nada a medias. */
function limpio(raiz: string) {
  assert.deepEqual(readdirSync(join(raiz, 'out')).sort(), ['_viejo-1-final.mp4', 'final.mp4', 'partes'])
  assert.deepEqual(readdirSync(join(raiz, 'out', 'partes')), ['001.mp4'], 'la próxima corrida sigue desde ahí')
}
const UN_RENGLON = /^✗ Cancelado\.[^\n]*\r?\n$/

test('Ctrl+C: un renglón, salida distinta de cero y el proyecto sin restos', { skip: !hay }, () => {
  const { raiz, script } = aMedias('solo', 'signal.raise_signal(signal.SIGINT)\ntime.sleep(20)')
  const r = spawnSync(python, ['-B', '-X', 'utf8', script], { encoding: 'utf8' })
  assert.match(r.stderr, UN_RENGLON)
  assert.equal(r.status, 130)
  limpio(raiz)
})

test('Ctrl+C: no toca los temporales de otro render que sigue en ese proyecto', { skip: !hay }, () => {
  const { raiz, script } = aMedias(
    'de-otro',
    `candado._lock(raiz).write_text('{"pid": ${process.pid}, "ts": 0}')\nsignal.raise_signal(signal.SIGINT)\ntime.sleep(20)`
  )
  const r = spawnSync(python, ['-B', '-X', 'utf8', script], { encoding: 'utf8' })
  assert.match(r.stderr, UN_RENGLON)
  assert.ok(existsSync(join(raiz, 'out', 'tmp', 'puppeteer_dev_chrome_profile-x', 'cache')))
})

const vive = (pid: number) => {
  try {
    process.kill(pid, 0)
    // Uno que acabó y nadie recogió sigue en la lista.
    return !/^Z/.test(spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim())
  } catch {
    return false
  }
}

// Como el render: un Node que lanza un Chrome en su propio grupo y tarda en cerrarlo más de lo que Python lo esperaba.
const RENDER = `
const { spawn } = require('node:child_process'), fs = require('node:fs')
const chrome = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' })
fs.writeFileSync('pids', chrome.pid + ' ' + process.pid)
process.on('SIGINT', () => setTimeout(() => { process.kill(-chrome.pid, 'SIGKILL'); process.exit(130) }, 900))
setInterval(() => {}, 1000)`
// Uno que no hace caso.
const TERCO = `
require('node:fs').writeFileSync('pids', String(process.pid))
process.on('SIGINT', () => {})
setInterval(() => {}, 1000)`

for (const [como, js, aTodos] of [
  ['el de la terminal, que les llega a todos', RENDER, true],
  ['uno que solo le llega a Python', RENDER, false],
  ['con uno que no hace caso', TERCO, true]
] as const)
  test(`Ctrl+C no deja nada corriendo: ${como}`, { skip: !hay || process.platform === 'win32' }, async () => {
    const { raiz, script } = aMedias(
      como.replaceAll(' ', '-'),
      `import cancelar\ncancelar.AVISADOS = 3.0\nsubprocess.run(["node", "-e", ${JSON.stringify(js)}], cwd=raiz, check=True)`
    )
    const p = spawn(python, ['-B', '-X', 'utf8', script], { detached: true })
    let dicho = ''
    p.stderr.on('data', (d) => {
      dicho += d
    })
    const sale = new Promise<number | null>((listo) => p.on('close', listo))
    const hasta = Date.now() + 20_000
    const pids = () => (existsSync(join(raiz, 'pids')) ? readFileSync(join(raiz, 'pids'), 'utf8') : '')
    while (!pids() && Date.now() < hasta) await new Promise((r) => setTimeout(r, 50))
    await new Promise((r) => setTimeout(r, 200))
    process.kill(aTodos ? -(p.pid ?? 0) : (p.pid ?? 0), 'SIGINT')
    assert.equal(await sale, 130)
    assert.match(dicho, UN_RENGLON)
    const lanzados = pids().split(' ').map(Number)
    assert.ok(lanzados[0])
    assert.deepEqual(lanzados.filter(vive), [])
    limpio(raiz)
  })
