/**
 * El HTML que hizo un agente no corre como Hermit (Spec 6.E, #425), en un Chromium de verdad y con las rutas de verdad
 * (`etapasApi` detrás de `puerta`): ni en su marco ni abierto solo lee o llama la API. Y lo que la vista en vivo necesita
 * (su script, letras, lienzos, videos por tramos, mensajes) sigue. Sin un Chrome o Edge en el sistema, se salta.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { type Browser, chromium, type Locator } from 'playwright-core'
import { direccionAparte } from '../shared/aparte.ts'
import type { Card } from '../shared/types.ts'
import { ESPERA } from '../web/src/navegador-de-prueba.ts'
import { chromiumDelSistema } from './chromium.ts'
import { etapasApi } from './etapas.ts'
import { json } from './http.ts'
import { modelos3d } from './modelos3d.ts'
import { peticionDeConfianza, puerta } from './origen.ts'
import type { Sessions } from './sessions.ts'

const CHROME = process.env.HERMIT_CHROME || chromiumDelSistema(true)
const HILO = 'abc123'
const ARCHIVO = `/api/sessions/${HILO}/archivo?ruta=`
const VIVO = `/api/sessions/${HILO}/vivo/vivo/index.html`
const RAIZ = mkdtempSync(join(tmpdir(), 'hermit-aislado-'))
test.after(() => rmSync(RAIZ, { recursive: true, force: true, maxRetries: 5 }))

/** Lo que intenta una página: la API en cada dirección de Hermit, su WebSocket y la ventana que la enmarca. */
const SONDA = `(async () => {
  const r = {}
  const prueba = async (nombre, f) => { try { r[nombre] = await f() } catch { r[nombre] = false } }
  for (const host of [location.host, 'localhost:' + location.port, '127.0.0.1:' + location.port]) {
    await prueba('leer ' + host, async () => (await fetch('http://' + host + '/api/secreto')).ok)
    await prueba('llamar ' + host, async () => (await fetch('http://' + host + '/api/secreto', { method: 'POST', mode: 'no-cors' })).ok)
    await prueba('ws ' + host, () => new Promise((ok) => { const w = new WebSocket('ws://' + host + '/ws'); w.onopen = () => ok(true); w.onerror = () => ok(false) }))
  }
  await prueba('ventana', () => parent !== window && !!parent.document.title)
  globalThis.sonda = r
  document.documentElement.dataset.sonda = 'si'
})()`

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==',
  'base64'
)

/** El servidor con las rutas de un hilo, una API que anota quién llegó, y una ventana que enmarca lo que se le diga. */
async function hermit(t: test.TestContext) {
  for (const d of ['vivo', 'public']) mkdirSync(join(RAIZ, d), { recursive: true })
  writeFileSync(
    join(RAIZ, 'vista.html'),
    `<!doctype html><title>Vista</title><h1>Hola</h1><a href="/otra" target="_blank" rel="noopener">Abrir</a><script>${SONDA}</script>`
  )
  writeFileSync(
    join(RAIZ, 'dibujo.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>${SONDA.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</script></svg>`
  )
  writeFileSync(join(RAIZ, 'vivo', 'index.html'), '<!doctype html><title>Vivo</title><script src="vivo.js"></script>')
  writeFileSync(join(RAIZ, 'public', 'datos.json'), '{"hola":1}')
  writeFileSync(join(RAIZ, 'public', 'foto.png'), PNG)
  writeFileSync(
    join(RAIZ, 'vivo', 'vivo.js'),
    `${SONDA}
    addEventListener('message', (e) => parent.postMessage({ eco: e.data, de: e.origin }, e.origin))
    ;(async () => {
      const foto = new Image()
      foto.src = '../public/foto.png'
      await foto.decode()
      const lienzo = document.createElement('canvas').getContext('2d')
      lienzo.drawImage(foto, 0, 0)
      const tramo = await fetch('../public/datos.json', { headers: { range: 'bytes=0-3' } })
      localStorage.setItem('suyo', '1')
      globalThis.suyo = {
        datos: await (await fetch('../public/datos.json')).json(),
        tramo: [tramo.status, await tramo.text()],
        pixel: lienzo.getImageData(0, 0, 1, 1).data.length
      }
    })()`
  )
  const meta = { id: HILO, cardId: 'prueba', cwd: RAIZ }
  const sessions = { meta: (id: string) => (id === HILO ? meta : undefined), list: () => [meta] } as unknown as Sessions
  const llegaron: string[] = []
  const visor = modelos3d(join(import.meta.dirname, '..', 'skills', 'modelos-3d'))
  t.after(() => visor.cerrar())
  const puerto = () => (servidor.address() as AddressInfo).port
  const servidor = createServer(async (req, res) => {
    if (!puerta(req, res, puerto())) return json(res, 403, {})
    const url = new URL(req.url ?? '/', 'http://x')
    if (url.pathname === '/api/secreto') {
      llegaron.push(`${req.method} ${url.pathname}`)
      return json(res, 200, { secreto: 1 })
    }
    if (
      await etapasApi(
        req,
        res,
        url,
        sessions,
        [] as Card[],
        () => {},
        async (f) => f
      )
    )
      return
    if (await visor.api(req, res, url)) return
    res.setHeader('content-type', 'text/html')
    const marco = url.searchParams.get('marco')
    res.end(`<!doctype html><title>Hermit</title>${marco ? `<iframe src="${marco}"></iframe>` : ''}`)
  })
  servidor.on('upgrade', (req, socket) => {
    if (peticionDeConfianza(req, puerto())) llegaron.push('ws')
    socket.destroy()
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  t.after(() => {
    servidor.closeAllConnections()
    servidor.close()
  })
  const base = `http://localhost:${puerto()}`
  /** Un GET con su `Host`, para mirar las cabeceras sin depender de cómo resuelve el sistema. */
  const cabeceras = (url: string, pide: Record<string, string> = {}) =>
    new Promise<{ estado?: number; csp?: string; nosniff?: string; tipo?: string }>((ok, mal) => {
      const { host, pathname, search } = new URL(url)
      request({ host: '127.0.0.1', port: puerto(), path: pathname + search, headers: { host, ...pide } }, (r) => {
        r.resume()
        ok({
          estado: r.statusCode,
          csp: r.headers['content-security-policy'] as string | undefined,
          nosniff: r.headers['x-content-type-options'] as string | undefined,
          tipo: r.headers['content-type']
        })
      })
        .on('error', mal)
        .end()
    })
  return { base, llegaron, cabeceras, aparte: (ruta: string) => direccionAparte(ruta, puerto()) }
}

/**
 * Espera a que el ratón llegue a un enlace que está en un marco con `sandbox`. Ese marco va en otro proceso: aunque ya
 * cargó, hasta que la ventana lo pinta el navegador le da el ratón a la ventana, y un clic ahí se pierde sin aviso. Se
 * mueve el ratón hasta que el enlace lo nota (`:hover`, que no necesita scripts); desde ahí, un solo clic le llega.
 */
async function ratonDentro(enlace: Locator) {
  const tope = Date.now() + ESPERA
  do {
    assert.ok(Date.now() < tope, 'el ratón no llega al marco: la ventana no lo pintó')
    await enlace.hover()
  } while (!(await enlace.evaluate((e) => e.matches(':hover'))))
}

test('el HTML y los SVG salen con su CSP y todo con nosniff, según la dirección', async (t) => {
  const { base, cabeceras, aparte } = await hermit(t)
  const visto = 'sandbox allow-popups allow-popups-to-escape-sandbox'
  for (const ruta of [`${ARCHIVO}vista.html`, `${ARCHIVO}dibujo.svg`, VIVO, `/api/sessions/${HILO}/motor`]) {
    const { estado, csp, nosniff } = await cabeceras(base + ruta)
    assert.deepEqual({ estado, csp, nosniff }, { estado: 200, csp: visto, nosniff: 'nosniff' }, ruta)
  }
  // Con sus scripts y su origen, solo en su dirección propia; ahí no se sirve nada más, ni lo de otro hilo.
  for (const ruta of [VIVO, `/api/sessions/${HILO}/motor`])
    assert.equal((await cabeceras(aparte(ruta))).csp, 'sandbox allow-scripts allow-same-origin', ruta)
  const propia = new URL(aparte(VIVO)).origin
  for (const ruta of ['/', '/api/secreto', `${ARCHIVO}vista.html`, '/api/sessions/otro99/vivo/vivo/index.html'])
    assert.equal((await cabeceras(propia + ruta)).estado, 403, ruta)
  // Lo que no corre código no lleva CSP, y va con su tipo.
  const foto = await cabeceras(`${base}${ARCHIVO}public/foto.png`)
  assert.deepEqual(foto, { estado: 200, csp: undefined, nosniff: 'nosniff', tipo: 'image/png' })
})

test('una página de un agente no llega a la API, en su marco ni abierta sola', {
  skip: !CHROME && 'sin Chrome ni Edge (HERMIT_CHROME)',
  timeout: 60_000
}, async (t) => {
  const { base, llegaron, aparte } = await hermit(t)
  const navegador: Browser = await chromium.launch({ executablePath: CHROME })
  t.after(() => navegador.close())

  await t.test(
    'la vista previa y un SVG se ven, sin correr sus scripts, y sus enlaces abren otra pestaña',
    async () => {
      for (const archivo of ['vista.html', 'dibujo.svg']) {
        const ruta = ARCHIVO + archivo
        const pagina = await navegador.newPage()
        const bloqueado = () => pagina.waitForEvent('console', (m) => /Blocked script execution/.test(m.text()))
        await Promise.all([bloqueado(), pagina.goto(base + ruta)])
        assert.equal(await pagina.locator('[data-sonda]').count(), 0, `${archivo} abierto solo`)
        await Promise.all([bloqueado(), pagina.goto(`${base}/?marco=${encodeURIComponent(ruta)}`)])
        const marco = pagina.frameLocator('iframe')
        assert.equal(await marco.locator('[data-sonda]').count(), 0, `${archivo} en su marco`)
        if (archivo === 'vista.html') {
          const enlace = marco.getByText('Abrir')
          await ratonDentro(enlace)
          const [otra] = await Promise.all([
            pagina.waitForEvent('popup', { timeout: 10_000 }).catch(() => null),
            enlace.click()
          ])
          assert.ok(otra, 'el enlace de la vista previa recibió el clic y no abrió otra pestaña')
          await otra.waitForURL(`${base}/otra`)
        }
        await pagina.close()
      }
      assert.deepEqual(llegaron, [])
    }
  )

  await t.test('la vista en vivo corre en su dirección con lo suyo, y nada más', async () => {
    const pagina = await navegador.newPage()
    for (const [donde, url] of [
      ['en su marco', `${base}/?marco=${encodeURIComponent(aparte(VIVO))}`],
      ['sola', aparte(VIVO)]
    ]) {
      await pagina.goto(url)
      const marco = pagina.frames().find((f) => f.url() === aparte(VIVO))
      assert.ok(marco, donde)
      await marco.waitForFunction('globalThis.sonda && globalThis.suyo')
      const intentos = (await marco.evaluate('globalThis.sonda')) as Record<string, boolean>
      assert.equal(Object.keys(intentos).length, 10)
      assert.deepEqual(
        Object.entries(intentos).filter(([, pudo]) => pudo),
        [],
        donde
      )
      assert.deepEqual(await marco.evaluate('globalThis.suyo'), {
        datos: { hola: 1 },
        tramo: [206, '{"ho'],
        pixel: 4
      })
    }
    // Hermit y su marco se hablan, cada uno con la dirección del otro.
    await pagina.goto(`${base}/?marco=${encodeURIComponent(aparte(VIVO))}`)
    const eco = await pagina.evaluate(
      (origen) =>
        new Promise((ok) => {
          addEventListener('message', (e) => ok([e.origin === origen, e.data]))
          document.querySelector('iframe')?.contentWindow?.postMessage('ir', origen)
        }),
      new URL(aparte(VIVO)).origin
    )
    assert.deepEqual(eco, [true, { eco: 'ir', de: base }])
    assert.deepEqual(llegaron, [])
  })

  await t.test('el visor 3D carga en su marco: su página, su código y sus avisos', async () => {
    const pagina = await navegador.newPage()
    await pagina.addInitScript(
      'addEventListener("message", (e) => (globalThis.avisos ??= []).push([e.origin, e.data]))'
    )
    const url = aparte('/api/modelos3d/visor/index.html')
    const [r] = await Promise.all([
      pagina.waitForResponse(url),
      pagina.goto(`${base}/?marco=${encodeURIComponent(url)}`)
    ])
    assert.equal(r.status(), 200)
    await pagina.waitForFunction('globalThis.avisos?.some(([, d]) => d?.visor3d && d.que === "hola")')
    const origenes = (await pagina.evaluate('globalThis.avisos.map(([o]) => o)')) as string[]
    assert.deepEqual([...new Set(origenes)], [new URL(url).origin])
  })
})
