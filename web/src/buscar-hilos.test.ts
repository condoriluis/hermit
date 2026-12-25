import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { after, afterEach, before, beforeEach, test } from 'node:test'
import { build } from 'esbuild'
import { type Browser, chromium, type Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import { dicho } from '../../server/textos/index.ts'

/**
 * Buscar hilos (Spec 17.E): la app entera, con React de verdad, en Chromium. Lo escrito se ve antes de que cambie la lista,
 * y mientras cambia las filas hacen lo que se ve. Sin milisegundos: se mira qué hay en la página en cada paso. El servidor
 * es simulado y no sale nada a la red; sin un Chromium en la computadora, se salta.
 */
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (ruta) => ruta && existsSync(ruta)
)
const skip = !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'

const AHORA = Date.now()
/** Del más nuevo al más viejo; los pares dicen «faro». Los tres últimos están archivados. */
const HILOS = Array.from({ length: 60 }, (_, i) => ({
  id: `h${i}`,
  cardId: 'prueba',
  title: `${i % 2 ? 'Volcán' : 'Faro'} ${i}`,
  model: 'x',
  cwd: '/x',
  createdAt: AHORA - i * 1000,
  updatedAt: AHORA - i * 1000,
  running: false,
  archived: i >= 57
}))
const ESTADO = { cards: [], sessions: HILOS, models: [], app: '/x', version: '0', avances: {}, creador: false }
const VISTOS = HILOS.filter((s) => !s.archived).map((s) => s.title)

let navegador: Browser | undefined
let pagina: Page
let app = ''
before(async () => {
  if (skip) return
  const salida = await build({
    entryPoints: [join(import.meta.dirname, 'main.tsx')],
    bundle: true,
    write: false,
    outdir: 'nada',
    format: 'esm',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.woff2': 'empty', '.css': 'empty' },
    logLevel: 'silent'
  })
  app = salida.outputFiles.find((f) => f.path.endsWith('.js'))!.text
  navegador = await chromium.launch({ executablePath: CHROME })
})
after(() => navegador?.close())

beforeEach(async () => {
  if (skip) return
  pagina = await navegador!.newPage({ viewport: { width: 1280, height: 800 } })
  // tsx envuelve con `__name` las funciones con nombre, también las que se mandan a la página.
  await pagina.addInitScript(`
    globalThis.__name = (f) => f
    localStorage.setItem('bienvenida', '1')
  `)
  await pagina.routeWebSocket('**/ws', () => {})
  await pagina.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="root"></div>' })
    if (pathname === '/api/state') return r.fulfill({ json: ESTADO })
    return r.fulfill({ status: 404, json: { error: 'no' } })
  })
  await pagina.goto('http://hermit.test/')
  await pagina.addScriptTag({ type: 'module', content: app })
  await pagina.waitForFunction((n) => document.querySelectorAll('.sessions .session-row').length === n, VISTOS.length)
  // Lo que usan las pruebas dentro de la página.
  await pagina.evaluate(() => {
    const g = globalThis as unknown as Record<string, unknown>
    const campo = document.querySelector<HTMLInputElement>('.topbar-buscar input')!
    g.escribir = (texto: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(campo, texto)
      campo.dispatchEvent(new InputEvent('input', { bubbles: true }))
    }
    g.titulos = () => [...document.querySelectorAll('.sessions .session-title')].map((e) => e.textContent)
    g.clic = (titulo: string, teclas: MouseEventInit) =>
      [...document.querySelectorAll<HTMLElement>('.sessions .session-row')]
        .find((f) => f.querySelector('.session-title')?.textContent === titulo)!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, ...teclas }))
  })
})
afterEach(() => pagina?.close())

declare const escribir: (texto: string) => void
declare const titulos: () => string[]
declare const clic: (titulo: string, teclas: MouseEventInit) => void
const lista = () => pagina.evaluate(() => titulos())

test('la letra se ve antes de que cambie la lista, y al buscar y al vaciar salen todos los hilos', {
  skip
}, async () => {
  assert.deepEqual(await lista(), VISTOS)
  const alEscribir = (texto: string) =>
    pagina.evaluate(async (texto) => {
      escribir(texto)
      // React contesta a una tecla en cuanto acaba su evento; lo diferido va en otra tarea.
      await Promise.resolve()
      const campo = document.querySelector<HTMLInputElement>('.topbar-buscar input')!
      return { campo: campo.value, x: !!document.querySelector('.buscar-x'), filas: titulos() }
    }, texto)

  assert.deepEqual(await alEscribir('faro'), { campo: 'faro', x: true, filas: VISTOS })
  await pagina.waitForSelector('.sessions.buscando')
  const faros = HILOS.filter((s) => s.title.startsWith('Faro')).map((s) => s.title)
  assert.deepEqual(await lista(), faros, 'también los archivados')
  assert.equal(await pagina.locator('.sessions .barra-seccion').textContent(), `${faros.length} hilos`)

  assert.deepEqual(await alEscribir(''), { campo: '', x: false, filas: faros })
  await pagina.waitForSelector('.sessions:not(.buscando)')
  assert.deepEqual(await lista(), VISTOS)

  await alEscribir('nada así')
  await pagina.waitForSelector('.barra-vacio')
  assert.equal(await pagina.locator('.barra-vacio').textContent(), 'Ningún hilo dice «nada así».')
})

test('con la búsqueda a medio dibujar, Mayús marca el tramo que se ve', { skip }, async () => {
  await pagina.evaluate(() => clic('Volcán 1', { ctrlKey: true }))
  await pagina.waitForSelector('.select-count')
  const aMedias = await pagina.evaluate(async () => {
    // Con un reloj que corre, React suelta el hilo cada pocas piezas y las filas tardan muchas vueltas en estar.
    const reloj = performance.now.bind(performance)
    let salto = 0
    performance.now = () => reloj() + salto++
    // App ya se calculó con la búsqueda nueva cuando le quita las tildes.
    const normalize = String.prototype.normalize
    const calculada = new Promise<void>((listo) => {
      String.prototype.normalize = function (forma) {
        if (String(this) === 'volcan') listo()
        return normalize.call(this, forma)
      }
    })
    escribir('volcan')
    await calculada
    String.prototype.normalize = normalize
    // En otra tarea, como un clic de verdad: React ya soltó el hilo.
    await new Promise<void>((listo) => {
      const c = new MessageChannel()
      c.port1.onmessage = () => listo()
      c.port2.postMessage(0)
    })
    const filas = titulos().length
    clic('Faro 4', { shiftKey: true })
    return filas
  })
  assert.equal(aMedias, VISTOS.length, 'la lista ya había cambiado: la prueba no mira lo que dice')
  await pagina.waitForSelector('.sessions.buscando')
  assert.equal(await pagina.locator('.select-count').textContent(), '4')
})

test('la barra plegada se asoma a la vez que sale lo encontrado', { skip }, async () => {
  await pagina.keyboard.press('Control+b')
  await pagina.waitForSelector('.app.plegada')
  const plegada = await pagina.evaluate(
    () =>
      new Promise((r) => {
        const sale = new MutationObserver(() => {
          if (document.querySelector('.sessions.buscando')) r(!!document.querySelector('.app.plegada'))
        })
        sale.observe(document.body, { subtree: true, childList: true, attributes: true })
        escribir('faro')
      })
  )
  assert.equal(plegada, false)
})

test('la pausa de un lote, guardada en español, se lee en inglés en el hilo y en la barra; la de antes, como se guardó', {
  skip
}, async () => {
  const { texto, ...suyo } = dicho('base', 'demasiadoGrande', '2 GB')
  assert.equal(texto, 'Es demasiado grande: el límite es de 2 GB.')
  const enPausa = (id: string, lote: object) =>
    [1, 2].map((n) => ({ ...HILOS[0], id: id + n, pendiente: true, lote: { id, n, de: 2, carpeta: '/x', ...lote } }))
  const sessions = [
    ...enPausa('nuevo', { pausa: texto, pausaDicho: suyo }),
    ...enPausa('viejo', { pausa: 'Uno acabó con error' })
  ]
  await pagina.route('**/api/state', (r) => r.fulfill({ json: { ...ESTADO, sessions } }))
  await pagina.route('http://hermit.test/', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><div id="root"></div>' })
  )
  for (const [hilo, motivo] of [
    ['nuevo1', 'That’s too large: the limit is 2 GB.'],
    ['viejo1', 'Uno acabó con error']
  ]) {
    await pagina.goto('about:blank')
    await pagina.goto(`http://hermit.test/#/s/${hilo}`)
    await pagina.addScriptTag({ type: 'module', content: app })
    const enElHilo = pagina.locator('.queued-text')
    await enElHilo.waitFor()
    assert.equal(await enElHilo.textContent(), motivo)
    assert.equal(await enElHilo.getAttribute('title'), motivo)
    const enLaBarra = await pagina
      .locator('.lote-pausa')
      .evaluateAll((filas) => filas.map((f) => f.getAttribute('title')))
    assert.deepEqual(enLaBarra.sort(), ['That’s too large: the limit is 2 GB.', 'Uno acabó con error'])
  }
})
