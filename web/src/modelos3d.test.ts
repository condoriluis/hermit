import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * «Modelos 3D» de verdad (con sus hojas) en Chromium y con el ratón: mientras se desplaza, solo calla la rejilla. El
 * servidor va simulado y contesta cuando la prueba quiere. Sin Chromium se salta, como `nuevo.test.ts`.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

// El orden de las hojas es el de main.tsx: las de cada componente, antes que las comunes.
const PAGINA = `
import { createRoot } from 'react-dom/client'
import { Modelos3D } from './Modelos3D'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
createRoot(document.getElementById('root')).render(<main className="main"><Modelos3D /></main>)
`
const modelos = Array.from({ length: 24 }, (_, i) => ({
  id: `m${i}`,
  nombre: `Modelo ${String(i).padStart(2, '0')}`,
  categoria: i % 2 ? 'Pares' : 'Nones',
  descripcion: 'Uno de prueba.',
  etiquetas: [],
  exporta: [],
  usa: [],
  giro: `/giro/${i}.webm`
}))
const BIBLIOTECA = { categorias: ['Nones', 'Pares'].map((nombre) => ({ nombre, para: 'De prueba.' })), modelos }

let navegador: Browser
let js = ''
let css = ''
before(async () => {
  if (skip) return
  const [r, b] = await Promise.all([
    build({
      stdin: { contents: PAGINA, resolveDir: import.meta.dirname, loader: 'tsx' },
      bundle: true,
      write: false,
      outdir: 'sin-escribir',
      jsx: 'automatic',
      logLevel: 'silent',
      external: ['*.ttf', '*.woff2', '*.svg', '*.png', '*.webp'],
      define: { 'import.meta.env': '{}' }
    }),
    chromium.launch({ executablePath: CHROME })
  ])
  navegador = b
  const hoja = (f: { path: string }) => f.path.endsWith('.css')
  css = r.outputFiles.find(hoja)!.text
  js = r.outputFiles.find((f) => !hoja(f))!.text
})
after(() => navegador?.close())

/** La página con sus carteles, que llegan después de montarse: primero se ve el esqueleto. */
async function abrir(): Promise<Page> {
  const contexto = await navegador.newContext({ viewport: { width: 848, height: 566 } })
  const p = await contexto.newPage()
  p.setDefaultTimeout(ESPERA)
  let contestar = () => {}
  const yaMontada = new Promise<void>((listo) => (contestar = listo))
  await p.route('**/*', async (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root, .main { height: 100%; }</style><div id="root"></div>`
      })
    if (pathname === '/api/modelos3d') {
      await yaMontada
      return r.fulfill({ json: BIBLIOTECA })
    }
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'sin servidor' } }) : r.abort()
  })
  await p.goto('http://hermit.test/')
  const fallo = new Promise<never>((_, mal) => p.once('pageerror', mal))
  fallo.catch(() => {})
  await p.addScriptTag({ content: js })
  await Promise.race([p.locator('.m3d-esqueleto').first().waitFor(), fallo])
  contestar()
  await Promise.race([p.locator(`[data-id="${modelos.at(-1)!.id}"]`).waitFor(), fallo])
  return p
}

/** Se desplaza de verdad y sigue avisando de scroll: la marca no caduca a mitad de la prueba, por lenta que vaya. */
async function desplazar(p: Page) {
  await p.evaluate(() => {
    const pagina = document.querySelector('.m3d')!
    pagina.scrollTop = 20
    const w = window as unknown as { sigue: number }
    w.sigue = window.setInterval(() => pagina.dispatchEvent(new Event('scroll')), 20)
  })
  await p.locator('.desplazando').waitFor()
}
async function parar(p: Page) {
  await p.evaluate(() => clearInterval((window as unknown as { sigue: number }).sigue))
  await p.locator('.desplazando').waitFor({ state: 'detached' })
}
/** Con el ratón y sin las esperas de `click()`, que lo repetiría hasta que la página parase. */
async function centro(p: Page, sel: string) {
  const { x, y, width, height } = (await p.locator(sel).first().boundingBox())!
  return [x + width / 2, y + height / 2] as const
}
const conRaton = (p: Page) => p.locator('.m3d-cartel:hover').count()
const marcada = (p: Page) => p.locator('.desplazando').count()

test('mientras la página se desplaza, las pestañas, el buscador y el orden responden al ratón', { skip }, async () => {
  const p = await abrir()
  await desplazar(p)

  await p.mouse.click(...(await centro(p, '.m3d-tipos [role="tab"]:nth-child(3)')))
  assert.equal(await marcada(p), 1, 'sigue marcada al hacer clic')
  assert.match((await p.locator('.m3d-tipos [aria-selected="true"]').textContent())!, /Pares/, 'cambia el tipo')

  await p.mouse.click(...(await centro(p, '.m3d-busca input')))
  assert.equal(await marcada(p), 1, 'sigue marcada al ir al buscador')
  assert.equal(await p.locator('.m3d-busca input:focus').count(), 1, 'el buscador toma el foco')

  await p.mouse.move(...(await centro(p, '.m3d-orden select')))
  assert.equal(await p.locator('.m3d-orden select:hover').count(), 1, 'el orden recibe el ratón')
  await p.context().close()
})

test('el cartel bajo el cursor no recibe el ratón ni arranca su giro hasta que la página para', { skip }, async () => {
  const p = await abrir()
  const quieto = async (cuando: string) => {
    await p.mouse.move(...(await centro(p, '.m3d-cartel')))
    assert.equal(await conRaton(p), 0, `${cuando}: el cartel no se entera`)
    // Más que lo que espera un cartel para cargar su giro (100 ms).
    await p.waitForTimeout(250)
    assert.equal(await p.locator('.m3d-giro').count(), 0, `${cuando}: no arranca su giro`)
    await p.mouse.move(0, 0)
  }
  await desplazar(p)
  await quieto('con la biblioteca que llegó después')

  // Una búsqueda sin resultados quita la rejilla, y borrarla pone otra: también calla, sin haber parado.
  await p.locator('.m3d-busca input').fill('zzzzzz')
  await p.locator('.m3d-rejilla').waitFor({ state: 'detached' })
  await p.locator('.m3d-busca input').fill('')
  await p.locator('.m3d-rejilla.desplazando').waitFor()
  await quieto('con la rejilla nueva')

  await parar(p)
  await p.mouse.move(...(await centro(p, '.m3d-cartel')))
  assert.equal(await conRaton(p), 1, 'ya quieta, el cartel responde')
  await p.locator('.m3d-giro').waitFor({ state: 'attached' })
  await p.context().close()
})
