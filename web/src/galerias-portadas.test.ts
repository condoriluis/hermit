import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser } from 'playwright-core'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * Las portadas de «Mis videos», «Mis artículos» y «Mis presentaciones» en Chromium, con los componentes y las hojas de
 * verdad y el servidor simulado: la tarjeta pide la portada en pequeño y solo al acercarse a la vista; en grande va la
 * original. Sin Chromium se salta, como `nuevo.test.ts`.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const PAGINA = `
import { createRoot } from 'react-dom/client'
import { MisVideos } from './MisVideos'
import { MisArticulos } from './MisArticulos'
import { MisPresentaciones } from './MisPresentaciones'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
const Pagina = { MisVideos, MisArticulos, MisPresentaciones }[window.pagina]
createRoot(document.getElementById('root')).render(<Pagina cards={[]} sessions={[]} onEstilo={() => {}} />)
`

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

const CUANTAS = 60
const PORTADA = '<svg xmlns="http://www.w3.org/2000/svg" width="1138" height="640"/>'
const piezas = (tipo: string) =>
  Array.from({ length: CUANTAS }, (_, i) => ({
    ...{ tipo, titulo: `Pieza ${i}`, archivo: 'a.md', ruta: `/p/${i}`, t: 1000.4, cardId: 'c', vertical: true },
    ...{ src: `/video/${i}`, portada: `/p/${i}/portada.png` }
  }))

/** Abre una galería y apunta las portadas que pide, enteras (`grandes`) y en pequeño (`chicas`). */
async function abrir(pagina: string, tipo: string) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 } })
  const p = await contexto.newPage()
  p.setDefaultTimeout(ESPERA)
  const chicas: number[] = []
  const grandes: number[] = []
  await p.addInitScript('globalThis.__name = (f) => f')
  await p.route('**/*', (r) => {
    const { pathname, searchParams } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><style>${css} html, body, #root { height: 100%; }</style><div id="root"></div><script>window.pagina = '${pagina}'</script>`
      })
    if (pathname === '/api/piezas') return r.fulfill({ json: { piezas: piezas(tipo) } })
    if (pathname === '/api/piezas/archivo') {
      ;(searchParams.has('previa') ? chicas : grandes).push(Number(searchParams.get('ruta')?.split('/')[2]))
      return r.fulfill({ contentType: 'image/svg+xml', body: PORTADA })
    }
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'sin servidor' } }) : r.abort()
  })
  await p.goto('http://hermit.test/')
  const fallo = new Promise<never>((_, mal) => p.once('pageerror', mal))
  await p.addScriptTag({ content: js })
  await Promise.race([p.waitForSelector('.pieza-card'), fallo])
  const cargada = (i: number) =>
    p.waitForFunction((i) => document.querySelectorAll<HTMLImageElement>('.pieza-card img')[i]?.naturalWidth, i)
  await cargada(0)
  return { p, chicas, grandes, cargada }
}

for (const [pagina, tipo] of [
  ['MisVideos', 'video'],
  ['MisArticulos', 'articulo'],
  ['MisPresentaciones', 'presentacion']
]) {
  test(`${pagina}: las tarjetas piden la portada en pequeño y solo al acercarse, nunca la original`, {
    skip
  }, async () => {
    const { p, chicas, grandes, cargada } = await abrir(pagina, tipo)
    const imagenes = p.locator('.pieza-card img')
    const atributos = await imagenes.evaluateAll((l) =>
      l.map((i) => [i.getAttribute('loading'), new URL((i as HTMLImageElement).src).search])
    )
    for (const [i, [carga, busca]] of atributos.entries())
      assert.deepEqual([carga, busca], ['lazy', `?ruta=${encodeURIComponent(`/p/${i}/portada.png`)}&previa&t=1000`])
    // Hasta el final: la última tarjeta también llega.
    while ((await imagenes.count()) < CUANTAS) {
      const antes = await imagenes.count()
      await imagenes.last().scrollIntoViewIfNeeded()
      await p.waitForFunction((n) => document.querySelectorAll('.pieza-card img').length > n, antes)
    }
    await imagenes.last().scrollIntoViewIfNeeded()
    await cargada(CUANTAS - 1)
    assert.ok(chicas.includes(CUANTAS - 1))
    assert.deepEqual(grandes, [])
    await p.context().close()
  })

  if (tipo !== 'video')
    test(`${pagina}: en grande se ve la portada original`, { skip }, async () => {
      const { p, grandes } = await abrir(pagina, tipo)
      await p.locator('.pieza-card [title^="Verl"]').first().click()
      const grande = p.locator('.lightbox img')
      assert.equal(
        await grande.getAttribute('src'),
        `/api/piezas/archivo?ruta=${encodeURIComponent('/p/0/portada.png')}&t=1000`
      )
      await p.waitForFunction(() => document.querySelector<HTMLImageElement>('.lightbox img')?.naturalWidth)
      assert.deepEqual(grandes, [0])
      await p.context().close()
    })
}
