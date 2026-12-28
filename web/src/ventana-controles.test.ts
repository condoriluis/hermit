/**
 * Los controles de ventana de la cabecera (`Cabecera.tsx`), en Chromium y con un puente que copia cada argumento, como el
 * de Electron: uno que no se puede copiar, como el evento del clic, lanza y el botón no hace nada. Sin Chromium se
 * salta, como `nuevo.test.ts`.
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { build } from 'esbuild'
import { ESPERA } from './navegador-de-prueba.ts'

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const PAGINA = `
import { createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Cabecera } from './Cabecera'
const nada = () => {}
let max = false
let oir = nada
window.llamadas = []
const puente = (nombre, hacer = nada) => (...args) => {
  structuredClone(args)
  window.llamadas.push([nombre, args.length])
  return hacer(...args)
}
window.hermit = {
  actualizacion: async () => ({}),
  ventana: {
    minimizar: puente('minimizar'),
    alternar: puente('alternar', () => oir((max = !max))),
    cerrar: puente('cerrar'),
    estado: async () => max,
    oirEstado: (cb) => ((oir = cb), nada)
  }
}
createRoot(document.getElementById('root')).render(
  <Cabecera plegar={nada} onNuevo={nada} onOpciones={nada} busca="" setBusca={nada} campoBusca={createRef()} />
)
`

test('minimizar, maximizar, restaurar y cerrar llaman a la ventana sin argumentos', { skip }, async (t) => {
  const { outputFiles } = await build({
    stdin: { contents: PAGINA, resolveDir: import.meta.dirname, loader: 'tsx' },
    bundle: true,
    write: false,
    outdir: 'sin-escribir',
    jsx: 'automatic',
    logLevel: 'silent',
    external: ['*.ttf', '*.woff2', '*.svg', '*.png', '*.webp'],
    define: { 'import.meta.env': '{}' }
  })
  const navegador = await chromium.launch({ executablePath: CHROME })
  t.after(() => navegador.close())
  // En Mac estos controles no salen: la página se cree en Windows en cualquier sistema.
  const p = await navegador.newPage({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })
  p.setDefaultTimeout(ESPERA)
  await p.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'Win32' }))
  const errores: string[] = []
  p.on('pageerror', (e) => errores.push(e.message))
  await p.route('**/*', (r) =>
    new URL(r.request().url()).pathname === '/'
      ? r.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="root"></div>' })
      : r.fulfill({ status: 404, json: { error: 'sin servidor' } })
  )
  await p.goto('http://hermit.test/')
  await p.addScriptTag({ content: outputFiles.find((f) => f.path.endsWith('.js'))!.text })

  const boton = p.locator('.ventana-ctrls button')
  const nombres = () => boton.evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')))
  await boton.first().waitFor()
  assert.deepEqual(await nombres(), ['Minimizar', 'Maximizar', 'Cerrar'])
  await boton.nth(0).click()
  await boton.nth(1).click()
  assert.deepEqual(errores, [])
  assert.deepEqual(await nombres(), ['Minimizar', 'Restaurar', 'Cerrar'])
  await boton.nth(1).click()
  assert.deepEqual(await nombres(), ['Minimizar', 'Maximizar', 'Cerrar'])
  await boton.nth(2).click()
  assert.deepEqual(errores, [])
  assert.deepEqual(await p.evaluate(() => (window as unknown as { llamadas: unknown }).llamadas), [
    ['minimizar', 0],
    ['alternar', 0],
    ['alternar', 0],
    ['cerrar', 0]
  ])
})
