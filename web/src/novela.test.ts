import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { conEncargo, type Encargo } from '../../shared/encargo.ts'
import { ponerIdioma } from '../../shared/idioma.ts'
import { cardEnPantalla } from '../../server/cards.ts'
import { readCards } from '../../server/skills.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * «Novela» en la app entera, con las cards de `cards.json` y en Chromium: una sola card en el inicio, en «Hacer con» y en
 * «Mis videos», con lo de las dos de antes; el elenco que se elige, lo que recuerda y lo que manda. El servidor va
 * simulado: no nace ningún hilo ni sale nada a la red. Sin Chromium se salta.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const APP = join(import.meta.dirname, '..', '..')
const enPantalla = (idioma: 'es-419' | 'en') => {
  ponerIdioma(idioma)
  try {
    return readCards(join(APP, 'cards.json'), APP).map(cardEnPantalla)
  } finally {
    ponerIdioma('es-419')
  }
}
const CARDS = { 'es-419': enPantalla('es-419'), en: enPantalla('en') }
const AHORA = Date.now()
const hilo = (id: string, cardId: string) => ({
  id,
  cardId,
  title: `Hilo ${id}`,
  model: 'claude-opus-5-5',
  cwd: `/trabajo/${cardId}`,
  createdAt: AHORA,
  updatedAt: AHORA,
  running: false
})
const SESIONES = [
  hilo('h1', 'frutinovela'),
  hilo('h2', 'devnovela'),
  hilo('h3', 'novela-clips'),
  hilo('h4', 'video-top')
]
const video = (cardId: string, nombre: string) => ({
  tipo: 'video',
  cardId,
  ruta: `/trabajo/${cardId}/${nombre}/out/${cardId}-${nombre}.mp4`,
  src: `/nada/${nombre}.mp4`,
  archivo: `${cardId}-${nombre}.mp4`,
  titulo: nombre,
  t: AHORA,
  vertical: true
})
const IDEA = {
  ...{ id: 'i1', tema: 'Bodas', titulo: 'La boda del mango', titulos: [], miniatura: '', evidencia: [], ejecucion: '' },
  ...{ gancho: { promesa: '', prueba: '', plan: '', persona: '' }, porque: '', riesgo: '', piso: 1, techo: 2 },
  estilo: 'frutinovela'
}
const CANAL = {
  canal: { id: 'c1', nombre: 'Canal', semillas: [], vecinos: [], referencias: [] },
  ...{ carpeta: '/x', investigacion: null, trabajo: null, ideas: { ideas: [IDEA] }, anteriores: [], elegidas: {} },
  ...{ esquemas: {}, api: false, ytdlp: false }
}

// La app o, con `?ideas`, solo las propuestas de un canal. Las hojas, en el orden de main.tsx.
const PAGINA = `
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Propuestas } from './IdeasPropuestas'
import { empezarIdioma } from './idioma'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
empezarIdioma(document.documentElement)
const nada = () => {}
createRoot(document.getElementById('root')).render(
  location.search === '?ideas'
    ? <Propuestas d={window.canal} cards={window.cards} corriendo={false} investigando={false} onHilo={nada} onCambio={nada}
        onBorrador={(cardId) => { window.borrador = cardId }} />
    : <App />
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
      format: 'esm',
      jsx: 'automatic',
      logLevel: 'silent',
      external: ['*.ttf', '*.woff2', '*.svg', '*.png', '*.webp'],
      define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' }
    }),
    chromium.launch({ executablePath: CHROME })
  ])
  navegador = b
  const hoja = (f: { path: string }) => f.path.endsWith('.css')
  css = r.outputFiles.find(hoja)!.text
  js = r.outputFiles.find((f) => !hoja(f))!.text
})
after(() => navegador?.close())

type Guardado = Record<string, string>
interface Pedido {
  cardId: string
  text: string
  encargo: Encargo
}
/**
 * La app en `hash`, con lo que ya había en su `localStorage`. `pedidos`: los hilos que se mandaron crear. El servidor no
 * contesta `/api/state`, que trae las cards, hasta que se cumple `estado`.
 */
async function abrir(
  hash = '',
  guardado: Guardado = {},
  idioma: 'es-419' | 'en' = 'es-419',
  busqueda = '',
  estado: Promise<void> = Promise.resolve()
) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 } })
  const p = await contexto.newPage()
  p.setDefaultTimeout(ESPERA)
  const pedidos: Pedido[] = []
  const inicial = { bienvenida: '1', grupoEstilos: '""', idioma, ...guardado }
  await p.addInitScript(
    `for (const [k, v] of Object.entries(${JSON.stringify(inicial)})) if (localStorage.getItem(k) === null) localStorage.setItem(k, v)
     window.cards = ${JSON.stringify(CARDS[idioma])}; window.canal = ${JSON.stringify(CANAL)}`
  )
  await p.routeWebSocket('**/ws', () => {})
  const models = [{ id: 'claude-opus-5-5', label: 'Opus 5.5', efforts: ['low', 'high'], defaultEffort: 'high' }]
  const RESPUESTAS: Record<string, unknown> = {
    '/api/state': { cards: CARDS[idioma], sessions: SESIONES, models, app: '/x', version: '0', avances: {}, idioma },
    '/api/claude/cuenta': { conectada: true },
    '/api/requisitos': [],
    '/api/previas': {},
    '/api/piezas': {
      piezas: [video('frutinovela', 'el-mango'), video('devnovela', 'el-deploy'), video('video-top', 'top')]
    }
  }
  await p.route('**/*', async (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/api/state') await estado
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root { height: 100%; }</style><div id="root"></div>`
      })
    if (pathname === '/api/sessions' && r.request().method() === 'POST') {
      pedidos.push(r.request().postDataJSON())
      return r.fulfill({ status: 400, json: { error: 'solo se mira lo que pide' } })
    }
    if (pathname in RESPUESTAS) return r.fulfill({ json: RESPUESTAS[pathname] })
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'no' } }) : r.abort()
  })
  await p.goto(`http://hermit.test/${busqueda}${hash}`)
  await p.addScriptTag({ type: 'module', content: js })
  return { p, pedidos }
}

const CAMPO = '.composer [role="textbox"]'
const elenco = (p: Page) => p.locator('.elenco-picker > .picker-trigger')
async function elegir(p: Page, nombre: string) {
  await elenco(p).click()
  await p.locator('.picker-option', { hasText: nombre }).click()
}
/** Escribe y envía; lo que pidió, cuando llega al servidor. */
async function enviar(p: Page, pedidos: Pedido[], texto: string) {
  const antes = pedidos.length
  await p.locator(CAMPO).click()
  await p.keyboard.type(texto)
  const llega = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/sessions')
  await p.locator('.composer .send').click()
  await llega
  assert.equal(pedidos.length, antes + 1)
  return pedidos.at(-1)!
}

const TITULOS = { 'es-419': 'Novela', en: 'Soap opera' } as const
for (const idioma of ['es-419', 'en'] as const)
  test(`el inicio enseña una sola card de novela, con los hilos de todas (${idioma})`, { skip }, async () => {
    const { p } = await abrir('', {}, idioma)
    await p.locator('.estante-filtro', { hasText: 'Video' }).first().click()
    const titulos = await p.locator('.card .card-title').allTextContents()
    assert.equal(titulos.filter((t) => t === TITULOS[idioma]).length, 1)
    assert.ok(!titulos.some((t) => /frutinovela|devnovela/i.test(t)), titulos.join(', '))
    const uso = p.locator('.card', { has: p.getByText(TITULOS[idioma], { exact: true }) }).locator('.card-uso')
    assert.match((await uso.textContent())!, /^3 /)
    await p.context().close()
  })

test('la primera vez pregunta la skill; después recuerda el elenco, y el hilo nace con su card', { skip }, async () => {
  const { p, pedidos } = await abrir('#/new/novela-clips')
  await p.locator(CAMPO).click()
  assert.equal(await elenco(p).textContent(), 'Elenco: que me pregunte')
  const sin = await enviar(p, pedidos, 'Una boda')
  assert.equal(sin.cardId, 'novela-clips')
  assert.equal(sin.encargo.elenco, undefined)

  await elegir(p, 'Frutas')
  const frutas = await enviar(p, pedidos, ' con mango')
  assert.equal(frutas.cardId, 'frutinovela')
  assert.equal(frutas.encargo.elenco, 'frutas')

  await elegir(p, 'Mis personajes')
  const propio = await enviar(p, pedidos, ' otra')
  assert.equal(propio.cardId, 'novela-clips')
  assert.equal(propio.encargo.elenco, 'propio')

  await elegir(p, 'Herramientas')
  await p.reload()
  await p.addScriptTag({ type: 'module', content: js })
  await p.locator(CAMPO).click()
  assert.equal(await elenco(p).textContent(), 'Elenco: Herramientas de programación')
  await p.context().close()
})

/** Lo que ya había: un enlace a una de antes, un borrador suyo y la última que se usó. */
const DE_ANTES: [string, string, Guardado, string][] = [
  ['un enlace a la de antes', '#/new/frutinovela', {}, 'Frutas'],
  ['la última card que se usó', '', { card: 'devnovela' }, 'Herramientas de programación'],
  [
    'un borrador',
    '#/d/b1',
    { drafts: JSON.stringify({ b1: { text: 'La piña', html: 'La piña', images: [], cardId: 'frutinovela', at: 1 } }) },
    'Frutas'
  ]
]
for (const [que, hash, guardado, nombre] of DE_ANTES)
  test(`${que} abre «Novela» con su elenco puesto, y se puede cambiar`, { skip }, async () => {
    const { p, pedidos } = await abrir(hash, guardado)
    await p.locator('.new-ficha, .card.active').first().waitFor()
    await p.locator(CAMPO).click()
    assert.equal(await elenco(p).textContent(), `Elenco: ${nombre}`)
    if (que === 'un borrador') assert.equal(await p.locator(CAMPO).textContent(), 'La piña')
    await elegir(p, 'Que me pregunte')
    await p.locator('.elenco-picker', { hasText: 'que me pregunte' }).waitFor()
    assert.equal((await enviar(p, pedidos, ' sigue')).cardId, 'novela-clips')
    await p.context().close()
  })

test('la línea que ya trae el mensaje manda sobre lo elegido y no se repite', { skip }, async () => {
  const texto = 'Otra parte\n\nElenco: frutas (novela-clips/elencos/frutas.md)'
  const b1 = { text: texto, html: texto.replaceAll('\n', '<br>'), images: [], cardId: 'novela-clips', at: 1 }
  const { p, pedidos } = await abrir('#/d/b1', {
    drafts: JSON.stringify({ b1 }),
    elenco: JSON.stringify({ 'novela-clips': 'herramientas' })
  })
  await p.locator(CAMPO).click()
  assert.equal(await elenco(p).textContent(), 'Elenco: Frutas')
  assert.equal(await elenco(p).isDisabled(), true)
  await p.keyboard.press('Control+Home')
  const { cardId, text, encargo } = await enviar(p, pedidos, 'Ya. ')
  assert.equal(cardId, 'frutinovela')
  const novela = CARDS['es-419'].find((c) => c.id === 'novela-clips')!
  assert.equal(conEncargo(novela, encargo, text).texto.match(/^Elenco:/gm)?.length, 1)
  await p.context().close()
})

test('una card sin elencos no enseña el selector', { skip }, async () => {
  const { p } = await abrir('#/new/video-top')
  await p.locator(CAMPO).click()
  await p.locator('.formato-picker').first().waitFor()
  assert.equal(await elenco(p).count(), 0)
  await p.context().close()
})

test('«Hacer con» de Ideas ofrece «Novela», sugerida si la idea nombra una de antes', { skip }, async () => {
  const { p } = await abrir('', {}, 'es-419', '?ideas')
  await p.locator('.idea-acciones').waitFor()
  const botones = (await p.locator('.btn-card').allTextContents()).map((t) => t.trim())
  assert.ok(!botones.some((t) => /frutinovela|devnovela/i.test(t)), botones.join(', '))
  assert.equal(botones[0], 'Novela', 'la sugerida va primero')
  assert.deepEqual(
    (await p.locator('.btn-card.sugerido').allTextContents()).map((t) => t.trim()),
    ['Novela']
  )
  await p.context().close()
})

test('«Mis videos» junta los de las dos de antes en «Novela», también desde un enlace viejo', { skip }, async () => {
  const { p } = await abrir('#/mis-videos/frutinovela')
  await p.getByText('el-mango').first().waitFor()
  assert.ok(await p.getByText('el-deploy').first().isVisible())
  assert.equal(await p.getByText('top', { exact: true }).count(), 0, 'solo los de «Novela»')
  const opciones = (await p.locator('main button').allTextContents()).join('|')
  assert.match(opciones, /Novela/)
  assert.doesNotMatch(opciones, /Frutinovela|Devnovela/)
  await p.context().close()
})

test('«Mis videos» no enseña solo los de una de antes si la lista llega antes que las cards', { skip }, async () => {
  let contestar = () => {}
  const { p } = await abrir('#/mis-videos/frutinovela', {}, 'es-419', '', new Promise((ok) => (contestar = ok)))
  // La página pide la lista otra vez al recibir las cards: aquí basta con la primera, ya dibujada.
  await p.locator('.galeria').getByText('3 videos terminados').waitFor()
  assert.equal(await p.locator('.pieza-card').count(), 0, 'sin las cards no se sabe de qué estilo es cada video')
  contestar()
  await p.locator('.pieza-card').first().waitFor()
  assert.equal(await p.locator('.pieza-card').count(), 2)
  await p.context().close()
})
