import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * El estante de «Nuevo chat» (`Carteles`, con sus hojas) en Chromium: qué se ve en cada cartel quieto, al pasar el ratón y
 * con el teclado. Los videos y las imágenes van simulados. Sin Chromium se salta, como `nuevo.test.ts`.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const PAGINA = `
import { createRoot } from 'react-dom/client'
import { Carteles } from './AppEstante'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
const larga = 'Qué hace este estilo, contado en más de una línea. '.repeat(6)
const estilo = (id, muestra) => ({ id, title: 'Estilo ' + id, description: 'Hace ' + id + '. ' + larga, skill: id, produce: 'video', icon: 'claqueta', muestra })
const cards = [
  estilo('sin-video', 'estilos/uno.webp'), estilo('con-video', 'estilos/dos.webp'), { ...estilo('creditos', 'estilos/tres.webp'), clips: true, title: 'Estilo creditos' },
  { ...estilo('largo', 'estilos/uno.webp'), title: 'Estilo largo que no cabe en una línea' },
  estilo('rota', 'estilos/no-esta.webp'), estilo('rota-con-video', 'estilos/tampoco.webp'),
  estilo('sin-muestra'), estilo('sin-muestra-con-video'), estilo('de-fuera', 'https://fuera.test/estilos/uno.webp')
]
const video = (id) => ({ tipo: 'video', video: '/api/previas/' + id + '.mp4', cuadro: '/api/previas/' + id + '.jpg' })
const previas = Object.fromEntries(['con-video', 'rota-con-video', 'sin-muestra-con-video'].map((id) => [id, video(id)]))
const nada = () => {}
createRoot(document.getElementById('root')).render(
  <main className="main"><button id="antes">Antes</button><div className="new-top"><section className="estante">
    <Carteles cards={cards} activa="" previas={previas} sessions={[]} acciones={{ elegir: nada, duplicar: nada, borrar: nada }} />
  </section></div></main>
)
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

const IMAGEN = readFileSync(join(import.meta.dirname, '..', 'public', 'estilos', 'video-top.webp'))

/** La página abierta y lo que ha pedido. El video nunca llega: aquí se mira cuándo se pide, y `suena` finge que ya se ve. */
async function abrir() {
  const p = await (await navegador.newContext({ viewport: { width: 900, height: 700 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  const pedidos: string[] = []
  await p.route('**/*', (r) => {
    const { host, pathname } = new URL(r.request().url())
    pedidos.push(host === 'hermit.test' ? pathname : `${host}${pathname}`)
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root, .main { height: 100%; }</style><div id="root"></div>`
      })
    if (/\/(uno|dos|tres)\.webp$/.test(pathname)) return r.fulfill({ contentType: 'image/webp', body: IMAGEN })
    // Como Vite con una ruta que no existe: contesta la página, no un 404.
    return pathname.endsWith('.webp') ? r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }) : r.abort()
  })
  await p.goto('http://hermit.test/')
  await p.addScriptTag({ content: js })
  await p.locator('.card').first().waitFor()
  return { p, pedidos }
}

const cartel = (p: Page, id: string) =>
  p.locator('.card', { has: p.locator('.card-title').getByText(`Estilo ${id}`, { exact: true }) })
const muestra = (p: Page, id: string) => cartel(p, id).locator('img.card-muestra')
const velo = (p: Page, id: string) => cartel(p, id).locator('.card-velo')
const suena = (p: Page, id: string) =>
  cartel(p, id)
    .locator('video')
    .evaluate((v) => v.dispatchEvent(new Event('playing')))
/** Lo opaco que acaba siendo, cuando termina su transición. */
const opaco = (p: Page, sel: ReturnType<Page['locator']>, valor: string) =>
  sel
    .elementHandle()
    .then((e) => p.waitForFunction(([e, v]) => getComputedStyle(e as Element).opacity === v, [e, valor]))
const videos = (pedidos: string[]) => pedidos.filter((r) => r.endsWith('.mp4'))

test('quieto, un cartel con muestra enseña su imagen, con o sin video propio, y no pide ningún video', {
  skip
}, async () => {
  const { p, pedidos } = await abrir()
  for (const [id, src] of [
    ['sin-video', '/estilos/uno.webp'],
    ['con-video', '/estilos/dos.webp']
  ]) {
    const img = muestra(p, id)
    assert.deepEqual(
      await img.evaluate((e) => ['src', 'alt', 'loading', 'width', 'height'].map((a) => e.getAttribute(a))),
      [src, '', 'lazy', '896', '1200']
    )
    await img.evaluate((e: HTMLImageElement) => e.decode())
  }
  await opaco(p, velo(p, 'sin-video'), '0')
  await opaco(p, cartel(p, 'con-video').locator('video'), '0')
  assert.deepEqual(videos(pedidos), [])
  assert.equal(pedidos.includes('/api/previas/con-video.jpg'), false, 'el cuadro del video no se ve: no se pide')
  await p.context().close()
})

test('con el ratón, el video propio se ve encima de la muestra y al salir vuelve ella', { skip }, async () => {
  const { p, pedidos } = await abrir()
  const video = cartel(p, 'con-video').locator('video')
  await cartel(p, 'con-video').hover()
  await opaco(p, video, '0') // pedido, pero sin nada que enseñar todavía: sigue la imagen, no un hueco
  await suena(p, 'con-video')
  await opaco(p, video, '1')
  assert.deepEqual([...new Set(videos(pedidos))], ['/api/previas/con-video.mp4'])
  await p.mouse.move(1, 1)
  await opaco(p, video, '0')
  assert.equal(await video.evaluate((v: HTMLVideoElement) => v.paused), true)
  await suena(p, 'con-video') // un aviso que llega tarde, ya fuera
  await opaco(p, video, '0')
  await p.context().close()
})

test('con el teclado, igual: el foco enseña el video o lo que hace el estilo, y al irse vuelve la muestra', {
  skip
}, async () => {
  const { p, pedidos } = await abrir()
  await p.locator('.estante .card').first().waitFor()
  await p.locator('#antes').focus()
  await p.keyboard.press('Tab')
  assert.equal(await cartel(p, 'sin-video').evaluate((e) => e === document.activeElement), true)
  await opaco(p, velo(p, 'sin-video'), '1')
  assert.deepEqual(videos(pedidos), [])
  await p.keyboard.press('Tab')
  await opaco(p, velo(p, 'sin-video'), '0')
  await suena(p, 'con-video')
  const video = cartel(p, 'con-video').locator('video')
  await opaco(p, video, '1')
  assert.deepEqual([...new Set(videos(pedidos))], ['/api/previas/con-video.mp4'])
  await p.keyboard.press('Tab')
  await opaco(p, video, '0')
  assert.equal(await video.evaluate((v: HTMLVideoElement) => v.paused), true)
  await p.context().close()
})

test('sin video propio, lo que hace el estilo sale sobre la muestra, sin pisar el título ni repetirse en un globo', {
  skip
}, async () => {
  const { p } = await abrir()
  for (const id of ['sin-video', 'creditos', 'largo que no cabe en una línea']) {
    await cartel(p, id).hover()
    await opaco(p, velo(p, id), '1')
    const caja = (sel: string) => cartel(p, id).locator(sel).boundingBox()
    const [card, desc, titulo, acciones] = (await Promise.all(
      [':scope', '.card-desc', '.card-title', '.card-actions'].map((s) =>
        s === ':scope' ? cartel(p, id).boundingBox() : caja(s)
      )
    )) as { x: number; y: number; width: number; height: number }[]
    assert.ok(desc.y >= acciones.y + acciones.height, `${id}: la descripción pisa las acciones`)
    assert.ok(desc.y + desc.height <= titulo.y, `${id}: la descripción pisa el título`)
    assert.ok(desc.x >= card.x && desc.x + desc.width <= card.x + card.width)
    if (id === 'creditos') {
      const cinta = (await caja('.card-cinta'))!
      assert.ok(acciones.x + acciones.width <= cinta.x, 'las acciones tapan la cinta')
    }
    assert.equal(await cartel(p, id).getAttribute('title'), null)
  }
  assert.match((await cartel(p, 'con-video').getAttribute('title')) ?? '', /^Hace con-video/)
  await p.context().close()
})

test('un lector de pantalla lee el título y lo que hace una sola vez, y la imagen no cuenta', { skip }, async () => {
  const { p } = await abrir()
  const cdp = await p.context().newCDPSession(p)
  for (const id of ['sin-video', 'con-video', 'creditos']) {
    const { root } = await cdp.send('DOM.getDocument')
    await cartel(p, id).evaluate((e) => e.setAttribute('data-este', ''))
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-este]' })
    const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
    await cartel(p, id).evaluate((e) => e.removeAttribute('data-este'))
    const [nombre, descripcion] = [nodes[0].name?.value as string, nodes[0].description?.value as string]
    assert.equal(nombre, `Estilo ${id}`)
    assert.equal(descripcion.split(`Hace ${id}.`).length, 2, descripcion)
    assert.equal(/créditos/i.test(descripcion), id === 'creditos')
  }
  await p.context().close()
})

test('sin muestra, o si su imagen no carga o no es de Hermit, el cartel queda como sin ella', { skip }, async () => {
  const { p, pedidos } = await abrir()
  for (const id of ['rota', 'sin-muestra', 'de-fuera']) {
    await cartel(p, id).scrollIntoViewIfNeeded()
    await cartel(p, id).locator('.card-fondo .card-desc').waitFor()
    assert.equal(await muestra(p, id).count(), 0, id)
    assert.equal(await cartel(p, id).locator('.card-icon').isVisible(), true, id)
  }
  for (const id of ['rota-con-video', 'sin-muestra-con-video']) {
    await cartel(p, id).scrollIntoViewIfNeeded()
    await cartel(p, id).locator(`video[poster="/api/previas/${id}.jpg"]`).waitFor()
    assert.equal(await muestra(p, id).count(), 0, id)
  }
  assert.deepEqual(
    pedidos.filter((r) => r.startsWith('fuera.test')),
    []
  )
  await p.context().close()
})

test('la muestra que tarda no mueve nada: el cartel mide lo mismo antes y después', { skip }, async () => {
  const { p } = await abrir()
  const antes = await cartel(p, 'rota').boundingBox()
  const con = await cartel(p, 'sin-video').boundingBox()
  await muestra(p, 'sin-video').evaluate((e: HTMLImageElement) => e.decode())
  assert.deepEqual(await cartel(p, 'sin-video').boundingBox(), con)
  assert.equal(antes?.width, con?.width)
  assert.equal(antes?.height, con?.height)
  assert.ok(Math.abs(con!.width / con!.height - 3 / 4) < 0.01)
  await p.context().close()
})

test('un título largo toma dos líneas hacia arriba, entero, sin mover su cartel ni los demás', { skip }, async () => {
  const { p } = await abrir()
  const largo = cartel(p, 'largo que no cabe en una línea')
  const titulo = largo.locator('.card-title')
  assert.ok(await titulo.evaluate((e) => e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth))
  const [uno, dos, corto] = [(await largo.boundingBox())!, (await titulo.boundingBox())!, cartel(p, 'sin-video')]
  assert.ok(dos.height > (await corto.locator('.card-title').boundingBox())!.height * 1.8)
  assert.equal(uno.height, (await corto.boundingBox())!.height)
  const pie = async (c: typeof largo) => {
    const [a, b] = [(await c.boundingBox())!, (await c.locator('.card-uso').boundingBox())!]
    return Math.round(a.y + a.height - b.y - b.height)
  }
  assert.equal(await pie(largo), await pie(corto), 'el uso queda a la misma altura')
  await p.context().close()
})
