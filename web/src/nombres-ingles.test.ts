import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * El menú de modelos y la barra de un agente que arranca, de verdad en Chromium: cada tarea se llama como en el idioma de
 * la app, y el porcentaje no se parte en dos renglones. Sin Chromium se salta: aquí no se instala ni se baja nada.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const CSS = ['tokens.css', 'styles.css', 'Hilo.css']
  .map((f) => readFileSync(join(import.meta.dirname, f), 'utf8'))
  .join('\n')
  .replace(/@font-face\s*\{[^}]*\}/g, '')

const PAGINA = `
import { createRoot } from 'react-dom/client'
import { ponerIdioma } from '../../shared/idioma.ts'
import { Arranque } from './Arranque'
import { Modelos } from './Modelos'
window.ponerIdioma = ponerIdioma
const tarea = { model: 'sonnet', effort: 'medium', para: '' }
createRoot(document.querySelector('main')).render(
  <>
    <Modelos
      models={[]}
      tareas={[{ ...tarea, nombre: 'captura', rotulo: 'capture' }, { ...tarea, nombre: 'mía' }]}
      onAvanzado={() => {}}
    />
    <div style={{ width: 210 }}>
      <Arranque texto="Arrancando Antigravity por primera vez" desde={Date.now() - 33500} dura={100000} />
    </div>
  </>
)`

let navegador: Browser
let pagina: Page
before(async () => {
  if (skip) return
  const armada = await build({
    stdin: { contents: PAGINA, loader: 'tsx', resolveDir: import.meta.dirname },
    bundle: true,
    write: false,
    outdir: 'sin-escribir',
    jsx: 'automatic',
    logLevel: 'silent',
    external: ['*.ttf', '*.woff2', '*.svg', '*.png', '*.webp'],
    define: { 'import.meta.env': '{}' }
  })
  navegador = await chromium.launch({ executablePath: CHROME })
  pagina = await navegador.newPage({ viewport: { width: 600, height: 400 } })
  pagina.setDefaultTimeout(ESPERA)
  await pagina.setContent(`<style>${CSS}</style><main></main>`)
  await pagina.addScriptTag({ content: armada.outputFiles.find((f) => f.path.endsWith('.js'))!.text })
})
after(() => navegador?.close())

const cambiar = (i: string) =>
  pagina.evaluate((i) => (window as unknown as { ponerIdioma(i: string): void }).ponerIdioma(i), i)

test('el menú de modelos dice cada tarea con su rótulo, y con su nombre si no lo tiene', { skip }, async () => {
  await pagina.click('.picker-trigger')
  const nombres = await pagina.$$eval('.modelos-tarea', (t) => t.map((x) => x.firstChild!.textContent))
  assert.deepEqual(nombres.slice(1), ['Capture', 'Mía'])
})

test('el porcentaje de un agente que arranca va en un renglón, en el idioma de la app', { skip }, async () => {
  const leer = () =>
    pagina.$eval('.arranque-texto b', (b) => {
      const r = document.createRange()
      r.selectNodeContents(b)
      return { texto: b.textContent, renglones: new Set([...r.getClientRects()].map((x) => x.top)).size }
    })
  const es = await leer()
  assert.match(es.texto!, /^\d+ %$/)
  assert.equal(es.renglones, 1)
  await cambiar('en')
  const en = await leer()
  assert.match(en.texto!, /^\d+%$/)
  assert.equal(en.renglones, 1)
})
