// cuadros.cjs <proyecto> <hoja.png> <segundos, con comas | portada> — esos cuadros, en una hoja. Lo llama cuadros.py.
const fs = require('node:fs')
const { join, resolve } = require('node:path')
const { execFileSync } = require('node:child_process')

const [proyecto, hoja, segundos] = process.argv.slice(2)
const raiz = resolve(proyecto)
const suyo = (m) => require(require.resolve(m, { paths: [raiz] }))
const { bundle } = suyo('@remotion/bundler')
const { openBrowser, renderStill, selectComposition } = suyo('@remotion/renderer')
// El navegador de siempre es el de Remotion; con HERMIT_CHROME, ese (un «headless shell»).
const browserExecutable = process.env.HERMIT_CHROME || null

async function main() {
  process.chdir(raiz)
  const serveUrl = await bundle({ entryPoint: join(raiz, 'src', 'index.ts'), publicDir: join(raiz, 'public') })
  const casa = fs.mkdtempSync(join(raiz, 'work-'))
  const puppeteerInstance = await openBrowser('chrome', { logLevel: 'error', browserExecutable })
  const comun = { serveUrl, puppeteerInstance, browserExecutable, logLevel: 'error', timeoutInMilliseconds: 120000 }
  try {
    const portada = segundos === 'portada'
    const composition = await selectComposition({ ...comun, id: portada ? 'Portada' : 'Dentro' })
    const van = portada ? [0] : segundos.split(',').map(Number)
    const uno = async ([k, s]) => {
      const output = join(casa, `${String(k).padStart(3, '0')}.png`)
      const frame = Math.min(composition.durationInFrames - 1, Math.round(s * composition.fps))
      await renderStill({ ...comun, composition, frame, output, scale: 0.5 })
    }
    const cola = [...van.entries()]
    const obrero = async () => {
      while (cola.length) await uno(cola.shift())
    }
    await Promise.all([obrero(), obrero(), obrero(), obrero()])
    const columnas = composition.height > composition.width ? Math.min(6, van.length) : Math.min(3, van.length)
    const filtro = `tile=${columnas}x${Math.ceil(van.length / columnas)}:padding=8:color=magenta`
    execFileSync('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-i',
      join(casa, '%03d.png'),
      '-vf',
      filtro,
      '-frames:v',
      '1',
      hoja
    ])
  } finally {
    await puppeteerInstance.close({ silent: true })
    fs.rmSync(casa, { recursive: true, force: true })
    fs.rmSync(serveUrl, { recursive: true, force: true })
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
