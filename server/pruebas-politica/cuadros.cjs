// cuadros.cjs <proyecto> <hoja.png> <segundos, con comas> — esos cuadros de `Politica`, en una hoja. Lo llama cuadros.py.
const fs = require('node:fs')
const { join, resolve } = require('node:path')
const { execFileSync } = require('node:child_process')

const [proyecto, hoja, segundos] = process.argv.slice(2)
const raiz = resolve(proyecto)
const suyo = (m) => require(require.resolve(m, { paths: [raiz] }))
const { bundle } = suyo('@remotion/bundler')
const { openBrowser, renderStill, selectComposition } = suyo('@remotion/renderer')

async function main() {
  process.chdir(raiz)
  const serveUrl = await bundle({ entryPoint: join(raiz, 'src', 'index.ts'), publicDir: join(raiz, 'public') })
  const casa = fs.mkdtempSync(join(raiz, 'work-'))
  const navegador = await openBrowser('chrome', { logLevel: 'error' })
  try {
    const composition = await selectComposition({
      serveUrl,
      id: 'Politica',
      logLevel: 'error',
      puppeteerInstance: navegador
    })
    const van = segundos.split(',').map(Number)
    const archivos = []
    for (const [k, s] of van.entries()) {
      const output = join(casa, `${String(k).padStart(3, '0')}.png`)
      const frame = Math.min(composition.durationInFrames - 1, Math.round(s * composition.fps))
      await renderStill({
        composition,
        serveUrl,
        frame,
        output,
        scale: 0.5,
        logLevel: 'error',
        puppeteerInstance: navegador
      })
      archivos.push(output)
    }
    const columnas = composition.height > composition.width ? Math.min(8, van.length) : Math.min(3, van.length)
    const filas = Math.ceil(van.length / columnas)
    const filtro = `tile=${columnas}x${filas}:padding=8:color=magenta`
    const entra = join(casa, '%03d.png')
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', entra, '-vf', filtro, '-frames:v', '1', hoja])
  } finally {
    await navegador.close({ silent: true })
    fs.rmSync(casa, { recursive: true, force: true })
    fs.rmSync(serveUrl, { recursive: true, force: true })
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
