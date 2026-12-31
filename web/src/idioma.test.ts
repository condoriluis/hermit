import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { WebSocketServer } from 'ws'
import { falla, json, responderError } from '../../server/http.ts'
import { conIdioma } from '../../server/idioma.ts'
import type { Contexto } from '../../server/rutas/contexto.ts'
import { rutasSistemaOpciones } from '../../server/rutas/sistema.ts'
import { despachar } from '../../server/rutas.ts'
import { textos } from '../../server/textos/index.ts'
import { idioma, ponerIdioma } from '../../shared/idioma.ts'
import type { Espacio, ServerPush } from '../../shared/types.ts'
import { rico } from './idioma.tsx'
import { ESPERA } from './navegador-de-prueba.ts'

test('`rico` pone cada marca, también dentro de otra, y lo que no es suyo sale como texto', () => {
  const html = (texto: string) =>
    renderToStaticMarkup(
      createElement(
        'p',
        null,
        rico(texto, {
          b: (x) => createElement('b', null, x),
          i: (x) => createElement('i', null, x),
          nombre: () => '<script>'
        })
      )
    )
  assert.equal(html('Pulsa <b>Reintentar</b>.'), '<p>Pulsa <b>Reintentar</b>.</p>')
  assert.equal(html('<b>Uno <i>dos</i></b> y <b>tres</b>'), '<p><b>Uno <i>dos</i></b> y <b>tres</b></p>')
  assert.equal(html('Se borró <nombre/>.'), '<p>Se borró &lt;script&gt;.</p>')
  assert.equal(html('<u>otra</u> <toString/> 3 < 4'), '<p>&lt;u&gt;otra&lt;/u&gt; &lt;toString/&gt; 3 &lt; 4</p>')
  assert.equal(rico('Sin marcas', {}), 'Sin marcas')
})

/*
 * La app entera en Chromium, con dos ventanas: el idioma, su ruta y «Espacio en disco» los contesta el código del
 * servidor; lo demás, un estado vacío. Sin Chromium se salta, como `marco.test.ts`.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const datos = mkdtempSync(join(tmpdir(), 'hermit-idioma-web-'))
let navegador: Browser
let servidor: Server
let origen = ''
before(async () => {
  if (skip) return
  const [armada, abierto] = await Promise.all([
    build({
      entryPoints: [join(import.meta.dirname, 'main.tsx')],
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
  navegador = abierto
  const archivo = (fin: string) => armada.outputFiles.find((f) => f.path.endsWith(fin))!.text
  const pagina = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8')
    .replace(/<script[^>]*src="[^"]*main\.tsx"[^>]*><\/script>/, '<script type="module" src="/app.js"></script>')
    .replace('</head>', '<link rel="stylesheet" href="/app.css"></head>')

  const ventanas = new WebSocketServer({ noServer: true })
  const tabla = rutasSistemaOpciones({
    APP: datos,
    broadcast: (m: ServerPush) => {
      for (const v of ventanas.clients) v.send(JSON.stringify(m))
    }
  } as unknown as Contexto)
  const espacio = (): Espacio => ({
    libre: 50e9,
    total: 100e9,
    grupos: (['renders', 'caches', 'fuentes', 'python', 'adjuntos', 'sueltos'] as const).map((id) => ({
      id,
      ...textos('espacio').grupos[id],
      seguro: id === 'renders' || id === 'caches',
      bytes: 3e9,
      cuantos: 3
    }))
  })
  const contestar: Record<string, () => unknown> = {
    'GET /api/state': () => ({
      cards: [],
      models: [],
      sessions: [],
      app: '/hermit',
      version: '1.0.0',
      avances: {},
      creador: false,
      idioma: idioma()
    }),
    'GET /api/trabajo': () => ({ ruta: '/videos', porDefecto: true }),
    'POST /api/espacio': () => {
      throw falla(409, 'espacio', 'ocupado')
    },
    'GET /api/espacio': espacio,
    'GET /api/equipo': () => EQUIPO,
    'GET /api/requisitos': () => []
  }
  servidor = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://x')
    try {
      if (url.pathname === '/app.js') return res.setHeader('content-type', 'text/javascript').end(archivo('.js'))
      if (url.pathname === '/app.css') return res.setHeader('content-type', 'text/css').end(archivo('.css'))
      if (!url.pathname.startsWith('/api/'))
        return res.setHeader('content-type', 'text/html; charset=utf-8').end(conIdioma(pagina))
      const suya = contestar[`${req.method} ${url.pathname}`]
      if (suya) return json(res, 200, suya())
      if (url.pathname !== '/api/idioma' || !(await despachar(tabla, req, res, url))) json(res, 404, { error: 'no' })
    } catch (e) {
      responderError(res, e)
    }
  })
  servidor.on('upgrade', (req, socket, cabeza) =>
    ventanas.handleUpgrade(req, socket, cabeza, (v) => ventanas.emit('connection', v, req))
  )
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  origen = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
})
after(async () => {
  ponerIdioma('es-419')
  await navegador?.close()
  servidor?.closeAllConnections()
  servidor?.close()
  rmSync(datos, { recursive: true, force: true })
})

/** Lo que contesta el servidor de una computadora con dos estilos ya medidos. */
const EQUIPO = {
  procesador: 'Intel Core i5-4590',
  hilos: 4,
  memoria: 16 * 2 ** 30,
  motor: 'parakeet',
  nvidia: false,
  voz: { motor: 'parakeet', veces: 0.2, carga: 0, fecha: '2026-12-30' },
  aLaVez: 1,
  midiendo: false,
  etapas: {
    uno: { nombre: 'Un estilo', etapas: { Guion: { seg: 240, n: 1, fecha: '' }, Voz: { seg: 40, n: 1, fecha: '' } } },
    dos: { nombre: 'Otro estilo', etapas: { Video: { seg: 7800, n: 1, fecha: '' } } }
  }
}

async function ventana(seccion: string): Promise<Page> {
  const p = await (await navegador.newContext({ viewport: { width: 900, height: 600 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  await p.addInitScript(() => localStorage.setItem('bienvenida', '1'))
  const fallo = new Promise<never>((_, mal) => p.once('pageerror', mal))
  fallo.catch(() => {})
  await p.goto(`${origen}/#/opciones/${seccion}`)
  await Promise.race([p.waitForSelector('.opciones-seccion, .opciones .grupo'), fallo])
  return p
}

test('con Opciones abierta, la sección sigue a la dirección: un enlace, atrás, adelante y el menú', {
  skip
}, async () => {
  const p = await ventana('voz')
  const abierta = (seccion: string) => p.locator('.opciones-nav-item.on', { hasText: seccion }).waitFor()
  const ir = (seccion: string) => p.evaluate((s) => void (location.hash = `#/opciones/${s}`), seccion)
  await abierta('Voz')
  await ir('flow')
  await abierta('Google Flow')
  await p.goBack()
  await abierta('Voz')
  await p.goForward()
  await abierta('Google Flow')
  // Después de elegir otra en el menú, el mismo enlace vuelve a llevar a la suya.
  await p.locator('.opciones-nav-item', { hasText: 'Radar' }).click()
  await abierta('Radar')
  await ir('flow')
  await abierta('Google Flow')
  await ir('no-existe')
  await abierta('Redes')
  await p.context().close()
})

test('cambiar el idioma en una ventana cambia las dos, sin recargar ni perder lo escrito', { skip }, async () => {
  const una = await ventana('equipo')
  const otra = await ventana('idioma')
  assert.equal(await una.getAttribute('html', 'lang'), 'es')
  await una.getByRole('button', { name: 'Cambiar carpeta' }).click()
  const campo = una.locator('form input.input')
  await campo.fill('D:\\Mis videos')
  const antes = await una.evaluate(() => {
    const c = document.querySelector<HTMLInputElement>('form input.input')!
    c.setSelectionRange(3, 6)
    let caja: Element | null = c
    while (caja && caja.scrollHeight <= caja.clientHeight + 1) caja = caja.parentElement
    caja!.scrollTop = 40
    Object.assign(window, { campo: c, caja })
    return caja!.scrollTop
  })
  assert.equal(antes, 40, 'la página de la prueba se desplaza')

  await otra.locator('.picker button').first().click()
  await otra.getByText('English', { exact: true }).click()

  for (const p of [una, otra]) await p.waitForFunction(() => document.documentElement.lang === 'en')
  await otra.getByText('Hermit’s language').waitFor()
  await una.getByRole('heading', { name: 'Disk space' }).waitFor()
  await una.getByText('Render chunks').waitFor() // lo que escribe el servidor también
  assert.deepEqual(
    await una.evaluate(() => {
      const { campo, caja } = window as unknown as { campo: HTMLInputElement; caja: Element }
      return [document.activeElement === campo, campo.value, campo.selectionStart, campo.selectionEnd, caja.scrollTop]
    }),
    [true, 'D:\\Mis videos', 3, 6, 40],
    'el mismo campo, con su foco, su texto, su selección y su sitio'
  )

  await una.getByRole('button', { name: 'Free up 6.0 GB' }).click()
  await una.getByText('Space is already being freed up. Wait for it to finish.').waitFor()

  // Una ventana nueva, o recargada, ya llega en inglés.
  await una.reload()
  assert.equal(await una.getAttribute('html', 'lang'), 'en')
  await una.getByRole('heading', { name: 'Disk space' }).waitFor()
})

test('Tu equipo: lo que hace todo video sin nombres técnicos, y aparte cada estilo con el tiempo de sus etapas', {
  skip
}, async () => {
  // El test de antes la deja en inglés.
  await fetch(`${origen}/api/idioma`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idioma: 'es-419' })
  })
  const p = await ventana('equipo')
  await p.locator('.estilo-tiempos').first().waitFor()
  const grupos = await p.locator('.grupo').allInnerTexts()
  assert.match(grupos[0], /Esta computadora\s+Intel Core i5-4590 · 16 GB de memoria/)
  assert.match(grupos[0], /10 minutos de voz tardan unos 2 min\. Lo hace el procesador\./)
  assert.doesNotMatch(grupos[0], /Parakeet|Whisper|hilos|Un estilo/)
  const tiempos = await p
    .locator('.estilo-tiempos')
    .evaluateAll((estilos) =>
      estilos.map((e) => [
        e.querySelector('strong')?.textContent,
        ...[...e.querySelectorAll('dl > div')].map((x) => [...x.children].map((y) => y.textContent).join(': '))
      ])
    )
  assert.deepEqual(tiempos, [
    ['Un estilo', 'Guion: 4 min', 'Voz: 40 s'],
    ['Otro estilo', 'Video: 2 h 10 min']
  ])
  await p.context().close()
})
