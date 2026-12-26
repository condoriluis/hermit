// cuadros.cjs <proyecto> <salida.png> <segundos, con comas> — esos cuadros de `Publicidad`, en una hoja (uno solo, entero). El
// segundo `portada` es la composición `Portada`. Lo llama cuadros.py.
const fs = require('node:fs')
const { join, resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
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
  const base = join(__dirname, '..', '..', 'skills', 'video-base', 'scripts', 'chrome.mjs')
  const browserExecutable = (await import(pathToFileURL(base).href)).buscarChrome()
  const navegador = await openBrowser('chrome', { logLevel: 'error', browserExecutable })
  const de = (id) =>
    selectComposition({ serveUrl, id, logLevel: 'error', puppeteerInstance: navegador, browserExecutable })
  try {
    const van = segundos.split(',')
    const archivos = van.map((_, k) => join(casa, `${String(k).padStart(3, '0')}.png`))
    let forma
    const uno = async (k) => {
      const composition = await de(van[k] === 'portada' ? 'Portada' : 'Publicidad')
      forma ??= composition
      const frame =
        van[k] === 'portada'
          ? 0
          : Math.min(composition.durationInFrames - 1, Math.round(Number(van[k]) * composition.fps))
      await renderStill({
        composition,
        serveUrl,
        frame,
        output: archivos[k],
        scale: van.length > 1 ? 0.5 : 1,
        logLevel: 'error',
        puppeteerInstance: navegador,
        browserExecutable
      })
    }
    // De tres en tres: más ahogan la compu.
    let sigue = 0
    await Promise.all(
      [0, 1, 2].map(async () => {
        while (sigue < van.length) await uno(sigue++)
      })
    )
    if (van.length === 1) return fs.copyFileSync(archivos[0], hoja)
    const columnas = Math.min(forma.height > forma.width ? 7 : 3, van.length)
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
    await navegador.close({ silent: true })
    fs.rmSync(casa, { recursive: true, force: true })
    fs.rmSync(serveUrl, { recursive: true, force: true })
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
