// Dibuja cuatro instantes de cada escena de la prueba de autoría con su motor y los deja en `salida/autoria/` en una hoja
// por escena (arriba Remotion, abajo HyperFrames), con lo que diga el revisor de HyperFrames.
//   MOTORES_CHROME=<chrome sin ventana> node segundo-motor/autoria/ver.mjs
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundle } from '@remotion/bundler'
import { renderStill, selectComposition } from '@remotion/renderer'
import { armar, PUBLICA, SALIDA } from '../armar.mjs'
import { FUENTES } from '../datos.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const CLI = join(AQUI, '..', 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs')
const HOJAS = join(SALIDA, 'autoria')
const CUADROS = [18, 45, 75, 120]
const chrome = process.env.MOTORES_CHROME
const env = {
  ...process.env,
  HYPERFRAMES_BROWSER_PATH: chrome,
  DO_NOT_TRACK: '1',
  HYPERFRAMES_NO_UPDATE_CHECK: '1',
  HYPERFRAMES_SKIP_SKILLS: '1'
}
rmSync(HOJAS, { recursive: true, force: true })
armar()

const outDir = join(HOJAS, 'paquete')
mkdirSync(outDir, { recursive: true })
const serveUrl = await bundle({ entryPoint: join(AQUI, 'remotion.jsx'), publicDir: PUBLICA, outDir })
for (let n = 1; n <= 5; n++) {
  const base = { serveUrl, browserExecutable: chrome, logLevel: 'error', chromiumOptions: { gl: 'angle' } }
  const composition = await selectComposition({ ...base, id: `escena-${n}` })
  for (const frame of CUADROS)
    await renderStill({
      ...base,
      composition,
      frame,
      output: join(HOJAS, `${n}-r-${String(frame).padStart(3, '0')}.png`)
    })

  const carpeta = join(HOJAS, `escena-${n}`)
  mkdirSync(join(carpeta, 'assets'), { recursive: true })
  copyFileSync(join(AQUI, 'hyperframes', `${n}.html`), join(carpeta, 'index.html'))
  for (const f of Object.values(FUENTES)) copyFileSync(join(PUBLICA, f), join(carpeta, 'assets', f))
  const lint = spawnSync(process.execPath, [CLI, 'lint', carpeta], { env, encoding: 'utf8' })
  console.log(`Escena ${n}, lint (${lint.status}):\n${lint.stdout}${lint.stderr}`)
  const cuadros = join(carpeta, 'cuadros')
  const r = spawnSync(
    process.execPath,
    [CLI, 'render', carpeta, '--format', 'png-sequence', '--output', cuadros, '--workers', '1', '--quiet'],
    { env, encoding: 'utf8' }
  )
  if (r.status) {
    console.log(`Escena ${n}: ✗ ${r.stderr.slice(-800)}`)
    continue
  }
  const todos = readdirSync(cuadros)
    .filter((f) => f.endsWith('.png'))
    .sort()
  for (const c of CUADROS)
    copyFileSync(join(cuadros, todos[c]), join(HOJAS, `${n}-s-${String(c).padStart(3, '0')}.png`))
  rmSync(carpeta, { recursive: true, force: true })
  const entradas = readdirSync(HOJAS)
    .filter((f) => f.startsWith(`${n}-`))
    .sort()
    .flatMap((f) => ['-i', join(HOJAS, f)])
  const fila = (de) => [0, 1, 2, 3].map((i) => `[${de + i}:v]format=rgb24,scale=360:-1[s${de + i}]`).join(';')
  execFileSync('ffmpeg', [
    ...['-nostdin', '-v', 'error', '-y', ...entradas, '-filter_complex'],
    `${fila(0)};${fila(4)};[s0][s1][s2][s3]hstack=4[a];[s4][s5][s6][s7]hstack=4[b];[a][b]vstack`,
    ...['-frames:v', '1', join(HOJAS, `escena-${n}.png`)]
  ])
}
rmSync(outDir, { recursive: true, force: true })
