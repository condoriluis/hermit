import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import { type Browser, chromium, type Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import type { Idioma } from '../../shared/idioma.ts'
import { zonaDe } from './portada-titulo.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * La vista previa de la portada tiene la forma de la portada, sin que el texto de debajo la ensanche: así el título y la
 * zona segura se ven donde quedarán. Es el diálogo de verdad en Chromium, con un servidor de mentira. Sin un Chromium en
 * la computadora, se salta.
 */

const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (ruta) => ruta && existsSync(ruta)
)
const skip = !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'
const VENTANAS = [
  [600, 400],
  [900, 600],
  [1280, 800]
]
const PESTANAS = ['actual', 'cuadro'] as const

const PAGINA = `
import { createRoot } from 'react-dom/client'
import { ponerIdioma } from '../../shared/idioma.ts'
import { usePortada } from './EditorPortada'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
const DONDE = { sesion: 's' }
const INFO = { existe: true, url: '/portada.svg', vertical: window.vertical }
function Portada() {
  const p = usePortada('s', DONDE, INFO, false)
  return <><button id="abrir" onClick={p.abrir}>.</button>{p.nodo}</>
}
ponerIdioma(window.idioma)
createRoot(document.getElementById('root')).render(<Portada />)
`

let navegador: Browser | undefined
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

async function abrir(vertical: boolean, idioma: Idioma): Promise<Page> {
  const p = await navegador!.newPage({ reducedMotion: 'reduce' })
  p.setDefaultTimeout(ESPERA)
  // tsx envuelve con `__name` las funciones con nombre, también las que se mandan a la página.
  await p.addInitScript('globalThis.__name = (f) => f')
  const [w, h] = vertical ? [1080, 1920] : [1280, 720]
  const ajustes = {
    ...{ version: 1, propuesto: 'El del agente', titulo: 'El del agente', t: 1, fuente: null, color: null },
    ...{ tamano: 100, posicion: 1, contorno: 0.05, sombra: 0.5, resaltar: '' }
  }
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><style>${css}</style><div id="root"></div><script>Object.assign(window, ${JSON.stringify({ vertical, idioma })})</script>`
      })
    if (pathname === '/api/recortes/portada/ajustes')
      return r.fulfill({
        json: { ajustes, guardados: true, duracion: 10, fps: 30, vertical, fuente: null, version: 'v1' }
      })
    if (pathname === '/portada.svg' || pathname === '/api/recortes/portada/cuadro')
      return r.fulfill({
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%"/></svg>`
      })
    return r.abort()
  })
  await p.goto('http://hermit.test/')
  await p.addScriptTag({ content: js })
  await p.locator('#abrir').click()
  return p
}

/** Va a la pestaña y espera a que la vista esté dibujada a su escala. */
async function verEn(p: Page, pestana: (typeof PESTANAS)[number], [width, height]: number[]) {
  await p.setViewportSize({ width, height })
  await p.getByRole('tab').nth(PESTANAS.indexOf(pestana)).click()
  if (pestana === 'actual') return void (await p.waitForSelector('.portada-vista > img'))
  await p.waitForFunction(() => {
    const caja = document.querySelector('.portada-iframes')
    const marco = caja?.querySelector<HTMLIFrameElement>('iframe.delante')
    if (!caja || !marco?.contentDocument?.getElementById('t')) return false
    return Math.abs(marco.getBoundingClientRect().width - caja.clientWidth) < 0.5
  })
}

for (const [vertical, proporcion] of [
  [true, 9 / 16],
  [false, 16 / 9]
] as const) {
  const forma = vertical ? 'vertical' : 'horizontal'

  test(`la vista de una portada ${forma} tiene su proporción en las dos pestañas y los dos idiomas`, {
    skip
  }, async () => {
    const malas: string[] = []
    for (const idioma of ['es-419', 'en'] as const) {
      const p = await abrir(vertical, idioma)
      for (const pestana of PESTANAS)
        for (const ventana of VENTANAS) {
          await verEn(p, pestana, ventana)
          const v = (await p.locator('.portada-vista').boundingBox())!
          if (Math.abs(v.width / v.height - proporcion) > 0.01)
            malas.push(`${(v.width / v.height).toFixed(3)} en ${ventana.join('×')}, ${pestana}, ${idioma}`)
        }
      await p.close()
    }
    assert.deepEqual(malas, [], `la proporción es ${proporcion.toFixed(4)}`)
  })

  test(`el título ${forma} se ve dentro de la zona segura, y la zona en su lugar`, { skip }, async () => {
    const p = await abrir(vertical, 'es-419')
    const [w, h] = vertical ? [1080, 1920] : [1280, 720]
    const zona = zonaDe(!vertical)
    for (const ventana of VENTANAS) {
      await verEn(p, 'cuadro', ventana)
      const m = await p.evaluate(() => {
        const vista = document.querySelector('.portada-iframes')!.getBoundingClientRect()
        const caja = document.querySelector('.portada-zona-caja')!.getBoundingClientRect()
        const marco = document.querySelector<HTMLIFrameElement>('.portada-iframes iframe.delante')!
        const escala = marco.getBoundingClientRect().width / marco.offsetWidth
        const t = marco.contentDocument!.getElementById('t')!.getBoundingClientRect()
        return {
          zona: { arriba: (caja.top - vista.top) / vista.height, abajo: (caja.bottom - vista.top) / vista.height },
          izquierda: (caja.left - vista.left) / vista.width,
          derecha: (caja.right - vista.left) / vista.width,
          // El título, en píxeles de la ventana, contra el recuadro que se dibuja encima.
          sobraArriba: vista.top + t.top * escala - caja.top,
          sobraAbajo: caja.bottom - (vista.top + t.bottom * escala)
        }
      })
      const donde = `en ${ventana.join('×')}: ${JSON.stringify(m)}`
      for (const [es, debe] of [
        [m.zona.arriba, zona.arriba / h],
        [m.zona.abajo, zona.abajo / h],
        [m.izquierda, zona.izquierda / w],
        [m.derecha, zona.derecha / w]
      ])
        assert.ok(Math.abs(es - debe) < 0.01, `la zona se movió ${donde}`)
      assert.ok(m.sobraArriba > -2 && m.sobraAbajo > -2, `el título se sale de la zona ${donde}`)
    }
    await p.close()
  })
}
