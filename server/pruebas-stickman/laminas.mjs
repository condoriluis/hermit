/**
 * Las láminas del perro y el gato, o las de la gente, en los aspectos que se pidan:
 *
 *   node server/pruebas-stickman/laminas.mjs <proyecto> [cuento,tinta,acuarela] [0-15] [Animales|Personajes]
 *
 * <proyecto> es uno recién creado con `nuevo.py` (trae su `node_modules`); quedan en <proyecto>/out/laminas/<aspecto>-NN.png.
 * Donde no hay tarjeta de video ni el navegador de Remotion: NAVEGADOR=<ejecutable de Chrome> y GL=swangle.
 */
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const [, , donde, cuales = 'cuento,tinta,acuarela', cuadros = '0-15', cual = 'Animales'] = process.argv
if (!donde)
  throw new Error('Falta el proyecto: node server/pruebas-stickman/laminas.mjs <proyecto> [aspectos] [cuadros]')
const dir = path.resolve(donde)
const req = createRequire(path.join(dir, 'package.json'))
const { bundle } = req('@remotion/bundler')
const { openBrowser, renderStill, selectComposition } = req('@remotion/renderer')
const browserExecutable = process.env.NAVEGADOR || null
const chromiumOptions = { gl: process.env.GL || 'angle' }
const lista = cuadros.split(',').flatMap((x) => {
  const [a, b = a] = x.split('-').map(Number)
  return Array.from({ length: b - a + 1 }, (_, i) => a + i)
})

// el aspecto sale de la ficha: se escribe para empaquetar y se deja como estaba
const ficha = path.join(dir, 'src', 'ficha.ts')
const antes = fs.readFileSync(ficha, 'utf8')
const [cabecera, resto] = antes.split('FICHA: Ficha = {\n')
const sitios = []
try {
  for (const aspecto of cuales.split(',')) {
    fs.writeFileSync(
      ficha,
      `${cabecera}FICHA: Ficha = {\n  aspecto: "${aspecto}",\n${resto.replace(/^ {2}aspecto: .*\n/m, '')}`
    )
    sitios.push([
      aspecto,
      await bundle({ entryPoint: path.join(dir, 'src', 'index.ts'), publicDir: path.join(dir, 'public') })
    ])
  }
} finally {
  fs.writeFileSync(ficha, antes)
}

const salida = path.join(dir, 'out', 'laminas')
fs.mkdirSync(salida, { recursive: true })
const puppeteerInstance = await openBrowser('chrome', { browserExecutable, chromiumOptions })
const comun = { browserExecutable, chromiumOptions, puppeteerInstance }
const faltan = []
for (const [aspecto, serveUrl] of sitios) {
  const composition = await selectComposition({ ...comun, serveUrl, id: cual })
  for (const frame of lista)
    faltan.push({
      serveUrl,
      composition,
      frame,
      output: path.join(salida, `${aspecto}-${String(frame).padStart(2, '0')}.png`)
    })
}
// de dos en dos: con más pestañas a la vez, sin tarjeta de video, se pasan del tiempo
const saca = async () => {
  for (let x = faltan.shift(); x; x = faltan.shift()) {
    await renderStill({ ...comun, ...x, timeoutInMilliseconds: 110_000 })
    console.log(x.output)
  }
}
await Promise.all([saca(), saca()])
await puppeteerInstance.close({ silent: true })
