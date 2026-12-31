import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import type { Browser } from 'playwright-core'
import { ESPERA } from '../web/src/navegador-de-prueba.ts'
import { chromiumDelSistema } from './chromium.ts'

/*
 * Los subtítulos de «Stickman» (issue 798), medidos en lo que se ve y no en los colores de la ficha: cada aspecto escribe tres
 * palabras con su letra, su grosor y su borde, y alrededor de cada letra tiene que quedar un anillo que la separe de lo que
 * haya detrás. El peor fondo es el de su mismo color: sin anillo, ahí la palabra desaparece.
 */

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (r) => r && existsSync(r)
)
const PLANTILLA = join(import.meta.dirname, '..', 'skills', 'video-stickman', 'plantilla')
type Letra = Record<'fuente' | 'borde' | 'activa' | 'resto' | 'inactiva' | 'sombra', string> &
  Record<'tam' | 'gordo' | 'ancho', number> & { mayusculas: boolean }

let navegador: Browser
before(async () => {
  // Sin tarjeta gráfica: solo se miden colores, y en la Mac Intel del CI, que no tiene una de verdad, Chrome a veces no
  // podía hacer la foto (#821).
  if (CHROME) navegador = await chromium.launch({ executablePath: CHROME, args: ['--disable-gpu'] })
})
after(() => navegador?.close())

/** `aspectos.ts` y las medidas del cuadro de la plantilla, y el archivo de cada letra. */
async function plantilla() {
  const r = await build({
    stdin: {
      contents: `export { ASPECTOS } from './aspectos'; export { VERTICAL } from './cuadro'`,
      resolveDir: join(PLANTILLA, 'src'),
      loader: 'ts'
    },
    bundle: true,
    write: false,
    format: 'cjs',
    logLevel: 'silent',
    plugins: [
      {
        name: 'sin-ficha',
        setup(b) {
          b.onResolve({ filter: /^\.\/ficha$/ }, () => ({ path: 'ficha', namespace: 'falso' }))
          b.onLoad({ filter: /.*/, namespace: 'falso' }, () => ({ contents: 'export const FICHA = {}' }))
        }
      }
    ]
  })
  const m = { exports: {} as { ASPECTOS: Record<string, { subtitulos: Letra }>; VERTICAL: { lado: number } } }
  new Function('module', 'exports', r.outputFiles[0].text)(m, m.exports)
  const fuentes = readFileSync(join(PLANTILLA, 'src', 'fuentes.ts'), 'utf8')
  const archivo = (id: string) => {
    const familia = fuentes.match(new RegExp(`^  "?${id}"?: "([^"]+)"`, 'm'))?.[1]
    const ttf = fuentes.match(new RegExp(`\\["${familia}", "([^"]+)"\\]`))?.[1] as string
    return readFileSync(join(PLANTILLA, 'public', 'fonts', ttf)).toString('base64')
  }
  return { ...m.exports, archivo }
}

test('cada palabra se separa de cualquier fondo, también la que aún no se dice, y tres caben en un renglón', {
  skip: !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'
}, async () => {
  const { ASPECTOS, VERTICAL, archivo } = await plantilla()
  const page = await navegador.newPage({ viewport: { width: 1080, height: 300 } })
  page.setDefaultTimeout(ESPERA)
  // tsx le pone nombre a cada función con un ayudante suyo, que en la página no existe.
  await page.addInitScript('globalThis.__name = (f) => f')
  await page.goto('about:blank')
  try {
    for (const [nombre, { subtitulos: s }] of Object.entries(ASPECTOS)) {
      // A fracciones de píxel, como caen al centrar un renglón: ahí un trazo fino se reparte entre dos píxeles y se ven los huecos.
      const foto = async (color: string, fondo: string, sombra: string) => {
        await page.setContent(`<style>@font-face{font-family:q;src:url(data:font/ttf;base64,${archivo(s.fuente)})}
body{margin:0;background:${fondo}}span{position:absolute;left:70.25px;top:70.75px;white-space:nowrap;font:${s.tam}px/1.08 q;color:${color};
text-transform:${s.mayusculas ? 'uppercase' : 'none'};-webkit-text-stroke:${s.gordo}px currentColor;text-shadow:${sombra}}</style><span>el perro mira</span>`)
        await page.evaluate(() => document.fonts.load('20px q').then(() => document.fonts.ready))
        return (await page.screenshot()).toString('base64')
      }
      const silueta = await foto('#ffffff', '#000000', 'none')
      const mide = await page.evaluate(() => document.querySelector('span')?.getBoundingClientRect().width ?? 0)
      assert.ok(mide <= 1080 - VERTICAL.lado * 2, `${nombre}: tres palabras miden ${Math.round(mide)} px`)
      for (const color of [s.inactiva, s.resto, s.activa])
        for (const fondo of [color, '#ffffff', '#fbf4e2', '#000000']) {
          const peor = await page.evaluate(
            async ([silueta, vista, color]) => {
              const leer = async (png: string) => {
                const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
                const c = new OffscreenCanvas(img.width, img.height).getContext(
                  '2d'
                ) as OffscreenCanvasRenderingContext2D
                c.drawImage(img, 0, 0)
                return c.getImageData(0, 0, img.width, img.height)
              }
              const [M, V] = [await leer(silueta), await leer(vista)]
              const { width: w, height: h } = M
              const luz = (r: number, g: number, b: number) =>
                [r, g, b]
                  .map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
                  .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0)
              const suya = luz(
                ...([1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)) as [number, number, number])
              )
              // El anillo: lo que queda de 2 a 7 px de una letra.
              const cerca = new Uint8Array(w * h)
              for (let y = 8; y < h - 8; y++)
                for (let x = 8; x < w - 8; x++) {
                  if (M.data[(y * w + x) * 4] < 8) continue
                  for (let dy = -7; dy <= 7; dy++)
                    for (let dx = -7; dx <= 7; dx++) {
                      const d = Math.hypot(dx, dy)
                      if (d <= 7) cerca[(y + dy) * w + x + dx] |= d < 2 ? 2 : 1
                    }
                }
              let peor = 99
              for (let i = 0; i < w * h; i++) {
                if (cerca[i] !== 1) continue
                const otra = luz(V.data[i * 4], V.data[i * 4 + 1], V.data[i * 4 + 2])
                peor = Math.min(peor, (Math.max(suya, otra) + 0.05) / (Math.min(suya, otra) + 0.05))
              }
              return peor
            },
            [silueta, await foto(color, fondo, s.sombra), color] as const
          )
          assert.ok(peor >= 4.5, `${nombre}, ${color} sobre ${fondo}: ${peor.toFixed(1)}:1`)
        }
    }
  } finally {
    await page.close()
  }
})
