/**
 * La fila de lo elegido en un hilo abierto (`Encargo.tsx`), en Chromium y con los hilos de verdad del servidor detrás
 * (`Sessions`): lo que se cambia en la página se guarda y le llega al agente una vez. El agente va simulado: no arranca
 * ninguno. Sin Chromium se salta, como `nuevo.test.ts`.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import type { AgentOptions } from '../../server/agent.ts'
import { Sessions } from '../../server/sessions.ts'
import { type Encargo, lineasDelEncargo } from '../../shared/encargo.ts'
import type { Card, SessionMeta } from '../../shared/types.ts'
import { ESPERA } from './navegador-de-prueba.ts'

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const CARD = {
  id: 'novela',
  title: 'Un estilo',
  description: 'x',
  skill: 'novela',
  produce: 'video',
  musica: true,
  musicaPistas: true,
  elencos: [{ id: 'frutas', nombre: 'Frutas' }],
  etapas: [{ nombre: 'Montaje', listo: 'out/*.mp4', fase: 'video' }]
} as unknown as Card
const PAGINA = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ponerIdioma } from '../../shared/idioma.ts'
import { SessionView } from './AppSesion'
import { eventos } from './eventos'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
const models = [{ id: 'codex:gpt-prueba', label: 'GPT', efforts: ['low', 'high'], defaultEffort: 'high' }]
window.ponerIdioma = ponerIdioma
function Pagina() {
  const [s, setS] = useState(window.hilo)
  window.poner = setS
  return <SessionView id={s.id} session={s} card={window.card} models={models} />
}
eventos.conexion(true)
eventos.abrir(window.hilo.id, () => false)
createRoot(document.getElementById('root')).render(<main className="main"><Pagina /></main>)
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

const ENCARGO: Encargo = {
  marca: 'Faros',
  elenco: 'frutas',
  formato: 'vertical',
  duracion: '30 s',
  voz: { id: 'fish:mia', nombre: 'Mi voz' },
  musica: { tipo: 'pista', pista: { nombre: 'lofi.mp3', titulo: 'Lofi', archivo: '/m/lofi.mp3' } },
  imagenes: 'gemini'
}
const SERVICIOS: Record<string, object> = {
  '/api/voz': {
    cuenta: 'yo@a.test',
    conectando: false,
    navegador: 'Chrome',
    voces: [],
    enFila: 0,
    motores: {
      fish: { llave: 'abcd', voces: [{ id: 'mia', nombre: 'Mi voz', descripcion: 'Tu voz', propia: true }] },
      elevenlabs: { llave: null, voces: [] }
    }
  },
  '/api/flow': { cuentas: [], derechos: true },
  '/api/musica': { pistas: [{ nombre: 'lofi.mp3', titulo: 'Lofi', segundos: 60 }], carpeta: '/m' },
  '/api/codex/cuenta': { conectada: true }
}

interface Hilo {
  encargo?: Encargo
  card?: Partial<Card>
  texto?: string
  servicios?: Record<string, object>
  /** El video ya está hecho. */
  terminado?: boolean
}
/** Un hilo con su primer turno acabado, abierto en la página. */
async function abrir(t: test.TestContext, [width, height]: readonly [number, number], h: Hilo = {}) {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-fila-'))
  const card = { ...CARD, cwd: raiz, ...h.card }
  const enviados: string[] = []
  let agente: AgentOptions | undefined
  let p: Page | undefined
  const nada = () => {}
  const mostrar = (m: SessionMeta) =>
    void p?.evaluate((m) => (window as unknown as { poner?(m: object): void }).poner?.(m), m).catch(nada)
  const sessions = new Sessions(join(raiz, 'hilos'), nada, mostrar, nada, nada, (opts) => {
    agente = opts
    const recibe = (texto: string) => void enviados.push(texto)
    return { send: recibe, steer: recibe, compact: nada, async interrupt() {}, close: nada }
  })
  sessions.cardDe = () => card
  const meta = sessions.create({
    cardId: card.id,
    title: 'Un faro',
    model: 'codex:gpt-prueba',
    effort: 'high',
    cwd: raiz,
    encargo: h.encargo
  })
  sessions.send(meta.id, h.texto ?? 'Un faro')
  const contesta = () => {
    agente!.onEvent({ t: 'text', id: 'x', delta: 'Listo' })
    agente!.onEvent({ t: 'turn_end', at: 2, ok: true })
  }
  contesta()

  const contexto = await navegador.newContext({ viewport: { width, height } })
  t.after(async () => {
    await contexto.close()
    sessions.closeAll()
    await setTimeout(20)
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })
  p = await contexto.newPage()
  p.setDefaultTimeout(ESPERA)
  const cambios: object[] = []
  const pedidas: string[] = []
  await p.addInitScript((x) => Object.assign(window, x), { hilo: sessions.meta(meta.id)!, card } as object)
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    pedidas.push(pathname)
    const cuerpo = () => r.request().postDataJSON()
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root, .main { height: 100%; }</style><div id="root"></div>`
      })
    if (pathname.endsWith('/encargo')) {
      cambios.push(cuerpo().encargo)
      sessions.cambiarEncargo(meta.id, cuerpo().encargo)
      return r.fulfill({ json: { ok: true } })
    }
    if (pathname.endsWith('/send')) {
      sessions.steer(meta.id, cuerpo().text)
      return r.fulfill({ json: { ok: true } })
    }
    if (pathname.endsWith('/historial') || pathname === `/api/sessions/${meta.id}`)
      return r.fulfill({ json: sessions.get(meta.id) })
    if (pathname.endsWith('/etapas'))
      return r.fulfill({
        json: {
          carpeta: raiz,
          etapas: [],
          finales: h.terminado ? [{ nombre: 'faro', src: '/faro.mp4', ruta: '/faro.mp4' }] : []
        }
      })
    const servicio = { ...SERVICIOS, ...h.servicios }[pathname]
    if (servicio) return r.fulfill({ json: servicio })
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'sin servidor' } }) : r.abort()
  })
  await p.goto('http://hermit.test/')
  const fallo = new Promise<never>((_, mal) => p.once('pageerror', mal))
  await p.addScriptTag({ content: js })
  await Promise.race([p.waitForSelector(CAMPO, { state: 'attached' }), fallo])
  return { p, sessions, id: meta.id, enviados, cambios, pedidas, contesta }
}
const CAMPO = '.composer [role="textbox"]'
const LINEA = '.encargo-linea'
const menu = (p: Page, de: RegExp) => p.locator('.encargo-opciones .picker > .picker-trigger').filter({ hasText: de })
async function mandar(p: Page, texto: string, enviados: string[]) {
  const antes = enviados.length
  await p.locator(CAMPO).click()
  await p.keyboard.type(texto)
  await p.keyboard.press('Enter')
  const fin = Date.now() + ESPERA
  while (enviados.length === antes) {
    if (Date.now() > fin) assert.fail(`no llegó: ${texto}`)
    await setTimeout(10)
  }
  return enviados[antes]
}

test('el hilo enseña lo elegido, y un cambio llega al servidor y al agente una sola vez', { skip }, async (t) => {
  const h = await abrir(t, [1280, 800], { encargo: ENCARGO, terminado: true })
  const { p } = h
  assert.equal(
    await p.locator(LINEA).textContent(),
    'Marca: Faros · Elenco: Frutas · Vertical · 30 s · Voz: Mi voz · Música: Lofi · Imágenes: Gemini'
  )
  assert.ok(!h.pedidas.includes('/api/musica'), 'cerrada no pregunta a los servicios')
  // Con el teclado: se abre, y cada menú también.
  await p.locator(LINEA).press('Enter')
  assert.equal(await p.locator(LINEA).getAttribute('aria-expanded'), 'true')
  assert.deepEqual(await p.locator('.encargo-fijo').allTextContents(), ['Marca: Faros', 'Elenco: Frutas'])
  await menu(p, /^Vertical/).press('Enter')
  await p.locator('.picker-option').filter({ hasText: 'Horizontal' }).press('Enter')
  await p.locator('.encargo-nota .warn').waitFor()
  assert.equal(
    await p.locator('.encargo-nota').textContent(),
    'El agente lo sabrá con tu próximo mensaje. El video ya está terminado: con este cambio hay que rehacerlo.'
  )
  assert.deepEqual(h.cambios, [{ formato: 'horizontal' }])
  assert.equal(h.sessions.meta(h.id)?.encargo?.formato, 'horizontal')
  assert.equal(h.enviados.length, 1, 'no abre ningún turno')

  const primero = await mandar(p, 'Más corto', h.enviados)
  assert.match(primero, /acaba de cambiar[^:]*:\n\nFormato: horizontal\n\n/)
  assert.ok(primero.endsWith('</hermit>\n\nMás corto'))
  h.contesta()
  await p.locator('.encargo-nota').waitFor({ state: 'detached' })
  assert.equal(await mandar(p, 'Otra', h.enviados), 'Otra')
  assert.equal(h.cambios.length, 1)
})

test('la voz, la música y las imágenes se cambian con su nombre y su archivo', { skip }, async (t) => {
  const h = await abrir(t, [1280, 800], {
    encargo: { ...ENCARGO, voz: { id: '' }, musica: { tipo: 'auto' } }
  })
  const { p } = h
  await p.locator(LINEA).click()
  await menu(p, /^Música/).click()
  await p.locator('.picker-option').filter({ hasText: 'Lofi' }).press('Enter')
  await menu(p, /^Música: Lofi/).waitFor()
  await menu(p, /^Imágenes/).click()
  await p.locator('.picker-option').filter({ hasText: 'ChatGPT' }).press('Enter')
  await menu(p, /^Imágenes: ChatGPT/).waitFor()
  await menu(p, /^Voz/).click()
  await p.locator('.voz-panel [role="option"]').filter({ hasText: 'Mi voz' }).first().click()
  await menu(p, /^Voz: Mi voz · Fish Audio/).waitFor()
  assert.equal(await p.locator('.encargo-nota').textContent(), 'El agente lo sabrá con tu próximo mensaje.')
  const texto = await mandar(p, 'Sigue', h.enviados)
  assert.match(texto, /^Voz: genérala tú con Fish Audio, voz «Mi voz»/m)
  assert.match(texto, /^Música: de fondo con la pista «Lofi»/m)
  assert.match(texto, /^Imágenes: con ChatGPT/m)
  assert.doesNotMatch(texto, /^Formato:/m, 'solo lo que cambió')
})

test('lo que ya no se puede usar se dice al abrirla, y sigue elegido', { skip }, async (t) => {
  const voz = SERVICIOS['/api/voz'] as { motores: object }
  const { p, sessions, id } = await abrir(t, [1280, 800], {
    encargo: ENCARGO,
    servicios: {
      '/api/voz': { ...voz, cuenta: null, motores: { ...voz.motores, fish: { llave: null, voces: [] } } },
      '/api/musica': { pistas: [], carpeta: '/m' }
    }
  })
  await p.locator(LINEA).click()
  await p.locator('.encargo-aviso').nth(2).waitFor()
  assert.deepEqual(await p.locator('.encargo-aviso').allTextContents(), [
    'Sin llave de Fish Audio: ponla en Opciones o elige otra voz',
    'Esa pista ya no está en la biblioteca: elige otra',
    'Sin cuenta de Google: conéctala o elige otra opción'
  ])
  for (const m of [/^Voz: Mi voz · Fish Audio/, /^Música: Lofi/, /^Imágenes: Gemini/]) await menu(p, m).waitFor()
  assert.deepEqual(sessions.meta(id)?.encargo, ENCARGO)
})

test('un hilo con un formato que su card no hace lo dice sin frenar nada, y aceptarlo no pide rehacer el video', {
  skip
}, async (t) => {
  const card = { formatos: ['vertical'], musicaPistas: undefined, musicaDeSerie: true } as Partial<Card>
  const h = await abrir(t, [1280, 800], { encargo: { formato: 'horizontal' }, card, terminado: true })
  const { p } = h
  assert.equal(await mandar(p, 'Sigue', h.enviados), 'Sigue', 'se puede mandar igual')
  h.contesta()
  await p.locator(LINEA).click()
  const aviso = p.locator('.encargo-aviso')
  assert.equal(await aviso.textContent(), 'Este estilo no hace horizontal: solo vertical. Hacerlo en vertical')
  assert.equal(await p.locator('.encargo-opciones .formato-picker').count(), 0)
  await menu(p, /^Música: Automática/).waitFor() // sin elegir, la que lleva de serie
  await aviso.getByRole('button').click()
  await aviso.waitFor({ state: 'detached' })
  assert.equal(await p.locator('.encargo-nota').textContent(), 'El agente lo sabrá con tu próximo mensaje.')
  assert.match(await mandar(p, 'Más corto', h.enviados), /^Formato: vertical$/m)
})

test('un hilo de antes lo enseña desde su primer mensaje, y uno sin nada elegido no tiene fila', {
  skip
}, async (t) => {
  const texto = ['Un faro', ...lineasDelEncargo(CARD, { formato: 'horizontal', duracion: '1 min' })].join('\n\n')
  const viejo = await abrir(t, [1280, 800], { texto })
  assert.equal(await viejo.p.locator(LINEA).textContent(), 'Horizontal · 1 min')
  const sin = await abrir(t, [1280, 800])
  assert.equal(await sin.p.locator('.encargo').count(), 0)
})

for (const etapas of [CARD.etapas, undefined])
  test(`a 600×400 ${etapas ? 'en el estudio' : 'en un chat'}, abierta y en los dos idiomas, no echa el campo ni Enviar`, {
    skip
  }, async (t) => {
    const { p } = await abrir(t, [548, 366], { encargo: ENCARGO, card: { etapas } })
    // En una ventana así, el chat del estudio se abre con el botón de la cabecera.
    if (!(await p.locator(CAMPO).isVisible())) await p.locator('.estudio-toggle-chat').click()
    await p.locator(LINEA).click()
    await p.locator(CAMPO).click()
    await p.keyboard.type('Hola')
    for (const idioma of ['es-419', 'en']) {
      await p.evaluate((i) => (window as unknown as { ponerIdioma(i: string): void }).ponerIdioma(i), idioma)
      for (const sel of [LINEA, CAMPO, '.composer .send']) {
        const caja = (await p.locator(sel).first().boundingBox())!
        assert.ok(
          caja.x >= 0 && caja.y >= 0 && caja.x + caja.width <= 548 && caja.y + caja.height <= 366,
          `${sel}, ${idioma}: ${JSON.stringify(caja)}`
        )
        await p.locator(sel).first().click({ trial: true })
      }
      for (const m of await p.locator('.encargo-opciones .picker > .picker-trigger').all())
        await m.click({ trial: true })
    }
  })
