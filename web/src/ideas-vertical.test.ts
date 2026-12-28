import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { conEncargo, type Encargo } from '../../shared/encargo.ts'
import { cardEnPantalla } from '../../server/cards.ts'
import { readCards } from '../../server/skills.ts'
import type { Canal } from '../../shared/types.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * Ideas en la app entera y en Chromium: los dos tipos de canal a la vista, la meta de un clic y lo que «Hacer con…» deja
 * puesto en el borrador. El servidor va simulado, con datos inventados: no nace ningún hilo ni sale nada a la red. Sin
 * Chromium se salta.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const APP = join(import.meta.dirname, '..', '..')
const CARDS = readCards(join(APP, 'cards.json'), APP).map(cardEnPantalla)
const IDEA = {
  ...{
    id: 'i1',
    tema: 'Faros',
    titulo: 'El faro que nadie apaga',
    titulos: [],
    miniatura: 'Un faro',
    evidencia: ['v1']
  },
  ...{ ejecucion: 'De 65 a 90 s', gancho: { promesa: 'a', prueba: 'b', plan: 'c', persona: 'd' }, porque: 'Se guarda' },
  ...{ riesgo: 'Poca muestra', piso: 400, techo: 20000, estilo: 'video-top', red: 'tiktok' }
}
const canal = (id: string, nombre: string, meta: string, vertical = true): Canal => ({
  ...{ id, nombre, publico: 'Gente curiosa', meta, semillas: ['faros'], vecinos: ['mar'], referencias: [], creado: 1 },
  ...(vertical && { formato: 'vertical' as const })
})
const LARGO = canal('largo', 'Canal largo', 'Vender un curso', false)
const GANA = {
  ...IDEA,
  ...{ duracion: '65 a 90 s', aporta: 'Mis dibujos', repeticion: 'Poco: cada faro es otro', caduca: false },
  serie: ['El faro ciego', 'El faro hundido', 'El faro doble']
}
const VISTAS = canal('vistas', 'Curiosidades', 'Ganar por vistas')
// Uno con su canal de YouTube, su piso ahí y una idea para Shorts, con una búsqueda en cada red.
const SHORTS = {
  ...canal('shorts', 'Faros cortos', 'Ganar por vistas'),
  ...{ youtube: 'youtube.com/@misfaros', referencias: ['youtube.com/@otros', '@enTikTok'] }
}
const enRed = (red: string, id: string) => ({ termino: 'faros', red, largos: 1, mediana: 9, ids: [id], visto: 1 })
const INVESTIGADO = {
  terminos: [enRed('tiktok', 't1'), enRed('youtube', 'y1')],
  canales: [
    {
      ...{ id: 'UC1', nombre: 'Mis faros', url: 'https://www.youtube.com/channel/UC1/shorts', red: 'youtube' },
      ...{ mediana: 1200, videos: 20, de: 'tu youtube', visto: 1 }
    }
  ],
  videos: [
    {
      ...{ id: 't1', titulo: 'El de TikTok', canal: '@a', canalId: 'a', vistas: 9000 },
      red: 'tiktok',
      de: ['faros'],
      visto: 1
    },
    {
      ...{ id: 'y1', titulo: 'El Short', canal: 'B', canalId: 'b', vistas: 9000 },
      red: 'youtube',
      de: ['faros'],
      visto: 1
    }
  ],
  hecha: 1
}
const VENDE = canal('vende', 'La tienda', 'Vender un curso')
const VIDEO = { id: 'v1', titulo: 'Un faro', canal: '@faros', canalId: 'k', vistas: 50000, de: ['faros'], visto: 1 }

let navegador: Browser
let js = ''
let css = ''
before(async () => {
  if (skip) return
  const [r, b] = await Promise.all([
    build({
      stdin: {
        contents: `
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { empezarIdioma } from './idioma'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
empezarIdioma(document.documentElement)
createRoot(document.getElementById('root')).render(<App />)`,
        resolveDir: import.meta.dirname,
        loader: 'tsx'
      },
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

interface Pedido {
  cardId: string
  text: string
  encargo: Encargo
}
/** Ideas con esos canales. `guardados`: los canales que se mandaron guardar; `pedidos`, los hilos que se mandaron crear. */
async function abrir(
  canales: Canal[],
  { abierto = '', tamano = [1280, 800], recordado = {} as Record<string, string>, crea = false, cards = CARDS } = {}
) {
  const contexto = await navegador.newContext({ viewport: { width: tamano[0], height: tamano[1] } })
  const p = await contexto.newPage()
  p.setDefaultTimeout(ESPERA)
  const pedidos: Pedido[] = []
  const guardados: Record<string, unknown>[] = []
  const inicial = { bienvenida: '1', grupoEstilos: '""', idioma: 'es-419', ...recordado }
  await p.addInitScript(
    `for (const [k, v] of Object.entries(${JSON.stringify(inicial)})) if (localStorage.getItem(k) === null) localStorage.setItem(k, v)`
  )
  await p.routeWebSocket('**/ws', () => {})
  const models = [{ id: 'claude-opus-5-5', label: 'Opus 5.5', efforts: ['low', 'high'], defaultEffort: 'high' }]
  const RESPUESTAS: Record<string, unknown> = {
    '/api/state': { cards, sessions: [], models, app: '/x', version: '0', avances: {}, idioma: 'es-419' },
    '/api/claude/cuenta': { conectada: true },
    '/api/requisitos': [],
    '/api/previas': {},
    '/api/ideas': { canales, trabajando: [] }
  }
  for (const c of canales)
    RESPUESTAS[`/api/ideas/${c.id}`] = {
      ...{
        canal: c,
        carpeta: '/x',
        trabajo: null,
        ideas: {
          ideas: [
            c === SHORTS
              ? { ...GANA, red: 'youtube', termino: 'faros' }
              : c === VISTAS
                ? GANA
                : c === LARGO
                  ? { ...IDEA, estilo: 'video-stickman' }
                  : IDEA
          ]
        },
        anteriores: [],
        elegidas: {},
        esquemas: {}
      },
      ...{
        investigacion: c === SHORTS ? INVESTIGADO : { terminos: [], canales: [], videos: [VIDEO], hecha: 1 },
        api: false,
        ytdlp: true,
        meta: true
      }
    }
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root { height: 100%; }</style><div id="root"></div>`
      })
    if (r.request().method() === 'POST') {
      const cuerpo = r.request().postDataJSON()
      if (pathname.endsWith('/elegir')) return r.fulfill({ json: {} })
      if (pathname === '/api/ideas/canales') {
        guardados.push(cuerpo)
        return r.fulfill({ status: 400, json: { error: 'solo se mira lo que guarda' } })
      }
      if (pathname === '/api/sessions') pedidos.push(cuerpo)
      if (pathname === '/api/sessions' && crea) return r.fulfill({ json: { id: 'h1' } })
      return r.fulfill({ status: 400, json: { error: 'solo se mira lo que pide' } })
    }
    if (pathname in RESPUESTAS) return r.fulfill({ json: RESPUESTAS[pathname] })
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'no' } }) : r.abort()
  })
  await p.goto(`http://hermit.test/#/ideas/${abierto}`)
  await p.addScriptTag({ type: 'module', content: js })
  await p.locator('.ideas-canales').waitFor()
  return { p, pedidos, guardados }
}
const grupo = (p: Page, nombre: RegExp) => p.getByRole('group', { name: nombre })
const VERTICALES = /TikTok, Reels y Shorts/
const LARGOS = /YouTube, videos largos/

for (const tamano of [
  [1280, 800],
  [600, 400]
])
  test(`los dos tipos de canal están a la vista con su logo, también con uno de YouTube (${tamano.join('×')})`, {
    skip
  }, async () => {
    const { p, guardados } = await abrir([LARGO], { abierto: 'largo', tamano })
    for (const [nombre, logos] of [
      [VERTICALES, ['tiktok', 'instagram', 'youtube']],
      [LARGOS, ['youtube']]
    ] as const) {
      const g = grupo(p, nombre)
      for (const l of logos) assert.ok(await g.locator(`.logo-${l}`).first().isVisible(), `${nombre}: ${l}`)
      const caja = (await g.getByRole('button', { name: '+ Canal' }).boundingBox())!
      assert.ok(caja.x + caja.width <= tamano[0] && caja.y + caja.height <= tamano[1], `${nombre}: se ve sin bajar`)
    }
    assert.match((await p.locator('.ideas-head p').textContent())!, /video largo/)

    // El «+» de un tipo abre el formulario de ese tipo, y el texto de arriba ya habla de él.
    await grupo(p, VERTICALES).getByRole('button', { name: '+ Canal' }).click()
    await p.getByText('Tu TikTok', { exact: true }).waitFor()
    assert.match((await p.locator('.ideas-head p').textContent())!, /TikTok, Instagram y YouTube Shorts/)
    await p.getByPlaceholder('luchodev · IA').fill('Nuevo')
    await p.getByRole('button', { name: 'Ganar por vistas' }).click()
    await p.getByRole('button', { name: 'Crear el canal' }).click()
    await p.getByText('solo se mira lo que guarda').waitFor()
    assert.equal(guardados[0].formato, 'vertical')
    assert.equal(guardados[0].meta, 'Ganar por vistas')
    assert.ok(await p.evaluate(() => document.querySelector('.ideas')!.scrollWidth <= innerWidth), 'nada se corta')
    await p.context().close()
  })

test('el canal de YouTube de uno vertical se escribe, se guarda y enseña su piso en Shorts', { skip }, async () => {
  const { p, guardados } = await abrir([SHORTS, LARGO], { abierto: 'shorts' })
  const perfil = p.locator('.perfil')
  await perfil.getByText('youtube.com/@misfaros').waitFor()
  assert.match((await perfil.locator('dl').textContent())!, /Tu piso en YouTube Shorts.*1\.2 mil/)
  await perfil.getByRole('button', { name: 'Editar' }).click()
  const campo = p.getByLabel('Tu canal de YouTube (Shorts)')
  assert.equal(await campo.inputValue(), 'youtube.com/@misfaros')
  // Cada referencia lleva el logo de su red.
  for (const [ref, red] of [
    ['youtube.com/@otros', 'youtube'],
    ['@enTikTok', 'tiktok']
  ])
    assert.equal(await p.locator('.fichas .tag', { hasText: ref }).locator(`.logo-${red}`).count(), 1, ref)
  await campo.fill('@nuevo')
  await p.getByRole('button', { name: 'Guardar' }).click()
  await p.getByText('solo se mira lo que guarda').waitFor()
  assert.equal(guardados[0].youtube, '@nuevo')
  await grupo(p, LARGOS).getByRole('button', { name: '+ Canal' }).click()
  await p.getByLabel('Tu canal en YouTube').waitFor()
  assert.equal(await campo.count(), 0, 'en uno largo no sale')
  await p.context().close()
})

test('«Ver en el feed» de una idea para Shorts la pone entre los Shorts de esa búsqueda', { skip }, async () => {
  const { p } = await abrir([SHORTS], { abierto: 'shorts' })
  await p.getByRole('button', { name: 'Ver en el feed' }).click()
  const feed = p.locator('.modal.feed')
  await feed.waitFor()
  assert.match((await feed.textContent())!, /lo que YouTube Shorts enseña hoy/)
  assert.equal(await feed.getByText('El Short').count(), 1)
  assert.equal(await feed.getByText('El de TikTok').count(), 0)
  await p.context().close()
})

test('en una ventana estrecha la idea se lee entera: su estimado baja de línea, no se sale', { skip }, async () => {
  const { p } = await abrir([VISTAS], { abierto: 'vistas', tamano: [420, 800] })
  const idea = (await p.locator('.idea').first().boundingBox())!
  const rango = (await p.locator('.idea-rango').first().boundingBox())!
  assert.ok(rango.x + rango.width <= idea.x + idea.width, 'el estimado cabe en la idea')
  const caja = (await p.locator('.idea-caja').first().boundingBox())!
  assert.ok(caja.width > idea.width * 0.8, 'la evidencia usa todo el ancho')
  await p.context().close()
})

test('en una ventana estrecha, la nota para el agente cabe y el piso se lee como una frase', { skip }, async () => {
  const { p } = await abrir([SHORTS], { abierto: 'shorts', tamano: [420, 800] })
  const nota = (await p.getByPlaceholder(/Algo que el agente deba tener/).boundingBox())!
  assert.ok(nota.width > 200, `la nota mide ${nota.width}`)
  // Suelta en el flex, cada parte de la frase es una caja aparte y el número se queda solo en su línea.
  const partes = p.locator('.perfil dd', { hasText: 'saca hoy' })
  assert.equal(await partes.evaluate((e) => e.childNodes.length), 1)
  await p.context().close()
})

test('en el formulario, cada campo queda separado del texto de ayuda del anterior', { skip }, async () => {
  const { p } = await abrir([LARGO], { abierto: 'largo' })
  await grupo(p, VERTICALES).getByRole('button', { name: '+ Canal' }).click()
  await p.getByText('Tu TikTok', { exact: true }).waitFor()
  const cajas = await p.locator('.canal-form > .campo').evaluateAll((es) =>
    es.map((e) => {
      const { top, bottom } = e.getBoundingClientRect()
      return { top, bottom }
    })
  )
  assert.ok(cajas.length > 5)
  cajas
    .slice(1)
    .forEach((c, i) => assert.ok(c.top - cajas[i].bottom >= 12, `campo ${i + 1}: ${c.top - cajas[i].bottom}`))
  await p.context().close()
})

test('sin ningún canal, los dos tipos se ven al abrir la página en una ventana pequeña', { skip }, async () => {
  const { p } = await abrir([], { tamano: [600, 400] })
  await p.getByText('Empieza por tu canal').waitFor()
  for (const nombre of [VERTICALES, LARGOS]) {
    const caja = (await grupo(p, nombre).getByRole('button', { name: '+ Canal' }).boundingBox())!
    assert.ok(caja.y > 34 && caja.y + caja.height <= 400, `${nombre}: ${JSON.stringify(caja)}`)
  }
  await p.context().close()
})

test('la meta: un clic pone cada una, y lo escrito a mano se guarda tal cual', { skip }, async () => {
  const { p, guardados } = await abrir([])
  const meta = p.getByRole('textbox', { name: /Para qué es el canal/ })
  const opcion = (name: string) => p.getByRole('button', { name, exact: true })
  await p.getByPlaceholder('luchodev · IA').fill('Nuevo')
  await opcion('Vender algo').click()
  assert.equal(await meta.inputValue(), 'Vender algo')
  assert.equal(await opcion('Vender algo').getAttribute('aria-pressed'), 'true')
  // Quien ya dijo qué vende no lo pierde al volver a pulsar.
  await meta.fill('Vender mi curso de dibujo')
  await opcion('Vender algo').click()
  assert.equal(await meta.inputValue(), 'Vender mi curso de dibujo')
  // Ni al probar la otra meta: vuelve con «Vender algo».
  await opcion('Ganar por vistas').click()
  assert.equal(await meta.inputValue(), 'Ganar por vistas')
  await opcion('Vender algo').click()
  assert.equal(await meta.inputValue(), 'Vender mi curso de dibujo')
  await meta.fill('Que me conozcan en mi ciudad')
  assert.equal(await opcion('Vender algo').getAttribute('aria-pressed'), 'false')
  await p.getByRole('button', { name: 'Crear el canal' }).click()
  await p.getByText('solo se mira lo que guarda').waitFor()
  assert.equal(guardados[0].meta, 'Que me conozcan en mi ciudad')
  await p.context().close()
})

const duracion = (p: Page) => p.getByRole('button', { name: /^Duración/ })
/** Abre el borrador con «Hacer con…». */
async function hacerCon(p: Page) {
  await p.getByRole('button', { name: 'Top curiosidades' }).click()
  await p.locator('.composer [role="textbox"]').click()
  await duracion(p).waitFor()
}
/** Lo que recibe el servidor al mandarlo, y el mensaje que le escribe al agente. */
async function enviar(p: Page, pedidos: Pedido[]) {
  const llega = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/sessions')
  await p.locator('.composer .send').click()
  await llega
  const card = CARDS.find((c) => c.id === pedidos[0].cardId)!
  return conEncargo(card, pedidos[0].encargo, pedidos[0].text)
}
// Lo que la card recordaba de un video de antes.
const recordado = { duracion: '{"video-top":"30 s"}', formato: '{"video-top":"horizontal"}' }
const loRecordado = (p: Page) =>
  p.evaluate(() => ({ duracion: localStorage.getItem('duracion')!, formato: localStorage.getItem('formato')! }))

test('«Hacer con…» deja la idea, el formato y la duración puestos solo en su borrador', { skip }, async () => {
  const { p, pedidos } = await abrir([VISTAS], { abierto: 'vistas', recordado })
  for (const t of ['65 a 90 s', 'se sigue buscando', 'Mis dibujos', 'Poco: cada faro es otro', 'El faro hundido'])
    assert.ok((await p.locator('.idea').textContent())!.includes(t), t)
  await hacerCon(p)
  assert.match((await duracion(p).textContent())!, /65 a 90 s/)
  const h = await enviar(p, pedidos)
  assert.match(h.texto, /^Idea: vistas\/i1$/m)
  assert.deepEqual(h.texto.match(/^Formato: .*$/gm), ['Formato: vertical'])
  assert.equal(h.texto.match(/^Duración: 65 a 90 s \(/gm)?.length, 1)
  assert.equal(h.texto.match(/^Duración: /gm)?.length, 1, 'una sola línea')
  assert.equal(h.encargo?.formato, 'vertical')
  assert.equal(h.encargo?.duracion, '65 a 90 s')
  assert.deepEqual(await loRecordado(p), recordado, 'la card recuerda lo suyo')
  await p.context().close()
})

test('la duración que se cambia a mano manda sobre la de la idea, también al volver al borrador', {
  skip
}, async () => {
  const { p, pedidos } = await abrir([VISTAS], { abierto: 'vistas', recordado })
  await hacerCon(p)
  await duracion(p).click()
  await p.locator('.picker-option', { hasText: '45' }).click()
  const borrador = await p.evaluate(() => location.hash)
  await p.evaluate(() => (location.hash = '#/ideas/vistas'))
  await p.locator('.idea').waitFor()
  await p.evaluate((h) => (location.hash = h), borrador)
  await duracion(p).waitFor()
  const h = await enviar(p, pedidos)
  assert.equal(h.encargo?.duracion, '45 s')
  assert.deepEqual(h.texto.match(/^Duración: \d+ \w+/gm), ['Duración: 45 s'], 'sin la de la idea')
  assert.equal(JSON.parse((await loRecordado(p)).duracion)['video-top'], '45 s')
  await p.context().close()
})

test('quitar la duración de la idea también manda: al agente no le llega ninguna línea', { skip }, async () => {
  const { p, pedidos } = await abrir([VISTAS], { abierto: 'vistas', recordado })
  await hacerCon(p)
  await duracion(p).click()
  await p.locator('.picker-option').first().click()
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('duracion')!)['video-top'] === '')
  const borrador = await p.evaluate(() => location.hash)
  await p.evaluate(() => (location.hash = '#/ideas/vistas'))
  await p.locator('.idea').waitFor()
  await p.evaluate((h) => (location.hash = h), borrador)
  await duracion(p).waitFor()
  assert.doesNotMatch((await duracion(p).textContent())!, /\d/)
  const h = await enviar(p, pedidos)
  assert.doesNotMatch(h.texto, /^Duración:/m)
  assert.equal(h.encargo?.duracion, undefined)
  await p.context().close()
})

test('lo elegido a mano para una idea se olvida al mandarla, y no quedan las de borradores que ya no están', {
  skip
}, async () => {
  const viejas = { ...recordado, 'duracion-idea': '{"video-top otro/i9":"10 s"}' }
  const { p, pedidos } = await abrir([VISTAS], { abierto: 'vistas', recordado: viejas, crea: true })
  const guardadas = () => p.evaluate(() => JSON.parse(localStorage.getItem('duracion-idea')!))
  await hacerCon(p)
  await duracion(p).click()
  await p.locator('.picker-option', { hasText: '45' }).click()
  await p.waitForFunction(() => localStorage.getItem('duracion-idea')!.includes('45 s'))
  assert.deepEqual(await guardadas(), { 'video-top vistas/i1': '45 s' })
  await enviar(p, pedidos)
  await p.waitForFunction(() => location.hash.startsWith('#/s'))
  assert.deepEqual(await guardadas(), {})
  await p.context().close()
})

test('una idea en una card sin duración: su línea no llega al agente', { skip }, async () => {
  const { p, pedidos } = await abrir([VISTAS], { abierto: 'vistas', recordado })
  await hacerCon(p)
  // El mismo borrador, pasado a la card de imágenes.
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('drafts')!)
    for (const x of Object.values<{ cardId: string }>(d)) x.cardId = 'imagenes'
    localStorage.setItem('drafts', JSON.stringify(d))
  })
  await p.reload()
  await p.addScriptTag({ type: 'module', content: js })
  await p.locator('.composer [role="textbox"]').click()
  assert.equal(await duracion(p).count(), 0)
  const h = await enviar(p, pedidos)
  assert.equal(pedidos[0].cardId, 'imagenes')
  assert.doesNotMatch(h.texto, /^Duración:/m)
  await p.context().close()
})

test('los canales de antes, con su meta escrita a mano, se abren igual y marcan solo lo que dicen', {
  skip
}, async () => {
  for (const [meta, vende] of [
    ['vender mi curso', true],
    ['que me conozcan', false],
    ['Vendernos bien en ferias', false],
    ['', false]
  ] as const) {
    const { p, guardados } = await abrir([canal('viejo', 'De antes', meta)], { abierto: 'viejo' })
    if (meta) await p.locator('.perfil').getByText(meta, { exact: true }).waitFor()
    await p.locator('.perfil').getByRole('button', { name: 'Editar' }).click()
    assert.equal(await p.getByRole('textbox', { name: /Para qué es el canal/ }).inputValue(), meta)
    const marcado = (name: string) => p.getByRole('button', { name, exact: true }).getAttribute('aria-pressed')
    assert.equal(await marcado('Ganar por vistas'), 'false', meta)
    assert.equal(await marcado('Vender algo'), String(vende), meta)
    await p.getByRole('button', { name: 'Guardar' }).click()
    await p.getByText('solo se mira lo que guarda').waitFor()
    assert.equal(guardados[0].meta, meta, 'se guarda tal cual')
    await p.context().close()
  }
})

test('una idea sin duración, como las guardadas y las de vender, usa la de la card', { skip }, async () => {
  const { p, pedidos } = await abrir([VENDE], { abierto: 'vende', recordado })
  await hacerCon(p)
  const h = await enviar(p, pedidos)
  assert.equal(h.encargo?.duracion, '30 s')
  assert.equal(h.encargo?.formato, 'vertical')
  await p.context().close()
})

test('«Hacer con…» no ofrece un estilo que no hace el formato de la idea, aunque ella lo diga', { skip }, async () => {
  // Hoy ningún estilo de video hace solo vertical: aquí lo es Stickman, el que dice la idea.
  const soloVertical = (c: (typeof CARDS)[number]) =>
    c.id === 'video-stickman' ? { ...c, formatos: ['vertical' as const] } : c
  const { p } = await abrir([LARGO, VISTAS], { abierto: 'largo', cards: CARDS.map(soloVertical) })
  const botones = async () => {
    await p.locator('.idea-acciones').waitFor()
    return (await p.locator('.btn-card').allTextContents()).map((t) => t.trim())
  }
  const largo = await botones()
  assert.ok(largo.includes('Top curiosidades') && !largo.includes('Stickman dibujado'), largo.join())
  await grupo(p, VERTICALES).getByRole('button', { name: 'Curiosidades' }).click()
  await p.getByText('Mis dibujos').waitFor()
  assert.ok((await botones()).includes('Stickman dibujado'))
  await p.context().close()
})

test('los textos de la página no nombran a un agente: el trabajo lo hace el que se elija', { skip }, async () => {
  const { p } = await abrir([VISTAS, LARGO], { abierto: 'vistas' })
  await p.locator('.idea').waitFor()
  for (const parte of ['.ideas-head', '.perfil', '.idea']) {
    const html = await p
      .locator(parte)
      .first()
      .evaluate((e) => e.outerHTML)
    assert.doesNotMatch(html, /Claude/, parte)
  }
  for (const f of ['Ideas.tsx', 'IdeasCanal.tsx', 'IdeasPropuestas.tsx'])
    assert.doesNotMatch(readFileSync(join(import.meta.dirname, f), 'utf8'), /Claude/, f)
  await p.context().close()
})
