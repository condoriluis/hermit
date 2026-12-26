/*
 * Unos cuadros sueltos de un caso, sin renderizar el video (el proyecto, ya creado con nuevo.py y poner.py):
 *
 *     node server/pruebas-crimen/cuadros.cjs <proyecto> <vertical|horizontal> <segundos: 1.2,4,…> <carpeta de salida> [escala]
 *
 * Corre `hacer.py` hasta la edición, con todo lo de verdad (voz, momentos, música), y le pide a Remotion esos cuadros.
 */
const { spawnSync } = require('node:child_process')
const { mkdirSync } = require('node:fs')
const { createRequire } = require('node:module')
const { join, resolve } = require('node:path')

const SKILLS = join(__dirname, '..', '..', 'skills')
const [proyecto, formato, segundos, salida, escala = '1'] = process.argv.slice(2)
if (!salida) throw new Error('Faltan datos: <proyecto> <formato> <segundos> <carpeta de salida> [escala]')
const [raiz, fuera] = [resolve(proyecto), resolve(salida)]

const EDITA = `
import sys
from pathlib import Path
sys.stdout.reconfigure(encoding="utf-8")
sys.path.append(sys.argv[1])
import caso
def hasta_aqui(*a, **k):
    raise SystemExit(0)
caso.dibujar = hasta_aqui
caso.hacer(Path(sys.argv[2]), False, sys.argv[3])
`
const python = process.platform === 'win32' ? 'python' : 'python3'
const orden = ['-I', '-B', '-X', 'utf8', '-c', EDITA, join(SKILLS, 'video-crimen', 'components'), raiz, formato]
if (spawnSync(python, orden, { stdio: 'inherit' }).status) process.exit(1)

async function dibujar() {
  process.chdir(raiz)
  const { empaquetar } = require(join(SKILLS, 'video-base', 'scripts', 'remotion.cjs'))
  const { openBrowser, renderStill, selectComposition } = createRequire(join(raiz, 'package.json'))(
    '@remotion/renderer'
  )
  const { serveUrl, soltar } = await empaquetar(raiz)
  const comun = { chromiumOptions: { gl: 'angle' }, logLevel: 'error' }
  const nav = await openBrowser('chrome', { ...comun, browserExecutable: process.env.HERMIT_CHROME || undefined })
  const base = { ...comun, serveUrl, puppeteerInstance: nav }
  const composition = await selectComposition({ ...base, id: 'Crimen' })
  mkdirSync(fuera, { recursive: true })
  for (const s of segundos.split(',').map(Number)) {
    const frame = Math.min(composition.durationInFrames - 1, Math.round(s * composition.fps))
    const output = join(fuera, `${formato}-${s.toFixed(1).padStart(5, '0')}.png`)
    await renderStill({ ...base, composition, frame, output, scale: Number(escala) })
    console.log(output)
  }
  await nav.close({ silent: true })
  await soltar?.()
  process.exit(0)
}
dibujar().catch((e) => {
  console.error(e)
  process.exit(1)
})
