import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'

/**
 * «Nuevo chat» de verdad (`NewSession`, con sus hojas) en Chromium, en cada tamaño de ventana: el compositor está siempre
 * y entero, y solo la ficha del estilo se pliega. El servidor va simulado: aquí no contesta ninguno. Sin Chromium se
 * salta, como `marco.test.ts`.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

/** Los de la Spec 19 y el mínimo con zoom al 150 %. La cabecera de la app (34 px) y la barra se descuentan. */
const TAMANOS = [
  [900, 600],
  [1024, 640],
  [1280, 800],
  [1440, 1080],
  [2560, 1080],
  [600, 400]
] as const

// El orden de las hojas es el de main.tsx: las de cada componente, antes que las comunes.
const PAGINA = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { NewSession } from './AppNuevo'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
const models = [{ id: 'claude-opus-5-5', label: 'Opus 5.5', efforts: ['low', 'high'], defaultEffort: 'high' }]
const larga = 'Qué hace este estilo, contado en más de una línea. '.repeat(5)
const video = Array.from({ length: 12 }, (_, i) => ({
  id: 'v' + i, title: 'Estilo ' + i, description: larga, skill: 'v' + i, produce: 'video', lote: true, musica: true,
  modelos: { principal: { model: 'claude-opus-5-5', effort: 'high' }, tareas: ['guion', 'imagen', 'montaje', 'revisor'].map((nombre) => ({ nombre, para: 'Lo suyo', model: 'opus', effort: 'high' })) }
}))
const cards = [...video, { id: 'sin', title: 'Sin campos', description: 'Una línea.' }, { id: 'video-manual', title: 'A mano', description: 'Una línea.' }]
function Pagina() {
  const [card, setCard] = useState(cards[0])
  const [draft, setDraft] = useState()
  return <NewSession card={card} cards={cards} sessions={[]} models={models} draft={draft} onDraft={setDraft} onPick={setCard} onCreated={() => {}} />
}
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

const RESPUESTAS: Record<string, unknown> = {
  '/api/claude/cuenta': { conectada: true },
  '/api/requisitos': ['uno', 'dos', 'tres', 'cuatro'].map((id) => ({
    id,
    nombre: id,
    para: 'Lo usan los estilos de video.',
    listo: false,
    instalable: true
  })),
  '/api/previas': {},
  '/api/voz': {
    cuenta: null,
    conectando: false,
    navegador: 'Chrome',
    voces: [],
    enFila: 0,
    motores: { fish: { llave: null, voces: [] }, elevenlabs: { llave: null, voces: [] } }
  }
}

async function abrir([width, height]: readonly [number, number], cuenta = true): Promise<Page> {
  const contexto = await navegador.newContext({ viewport: { width: width - 52, height: height - 34 } })
  const p = await contexto.newPage()
  p.setDefaultTimeout(5000)
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root, .main { height: 100%; }</style><div id="root"></div>`
      })
    if (pathname === '/api/claude/cuenta') return r.fulfill({ json: { conectada: cuenta } })
    if (pathname.endsWith('/series')) return r.fulfill({ json: [{ id: 's', nombre: 'Una serie', archivo: 's.md' }] })
    if (pathname in RESPUESTAS) return r.fulfill({ json: RESPUESTAS[pathname] })
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'sin servidor' } }) : r.abort()
  })
  await p.goto('http://hermit.test/')
  const fallo = new Promise<never>((_, mal) => p.once('pageerror', mal))
  await p.addScriptTag({ content: js })
  await Promise.race([p.waitForSelector('.card'), fallo])
  return p
}

const CAMPO = '.composer [role="textbox"]'
/** Dentro de la ventana y con nada encima: se puede tocar. */
async function aLaVista(p: Page, sel: string, donde: string) {
  const r = await p.evaluate((sel) => {
    const e = document.querySelector(sel)
    if (!e) return 'no está'
    const { x, y, right, bottom, width, height } = e.getBoundingClientRect()
    if (x < 0 || y < 0 || right > innerWidth || bottom > innerHeight)
      return `se sale: ${y} a ${bottom} de ${innerHeight}`
    const encima = document.elementFromPoint(x + width / 2, y + height / 2)
    return e.contains(encima) || encima?.closest('.editor')?.contains(e) ? '' : `lo tapa ${encima?.className}`
  }, sel)
  assert.equal(r, '', `${sel} ${r} (${donde})`)
}
/** Con el teclado: mientras el estante se desplaza, sus cards no responden al ratón (`useDesplazando`). */
const elegir = (p: Page, titulo: string) => p.locator('.card', { hasText: titulo }).first().press('Enter')
const grupo = (p: Page, titulo: string) => p.locator('.estante-filtro', { hasText: titulo }).click()

for (const t of TAMANOS) {
  const donde = t.join('×')

  test(`a ${donde} el compositor está desde el principio, y elegir un estilo no lo mueve ni borra lo escrito`, {
    skip
  }, async () => {
    const p = await abrir(t)
    await aLaVista(p, CAMPO, 'al abrir')
    await aLaVista(p, '.composer .send', 'al abrir')
    const antes = await p.locator('.composer').boundingBox()
    await elegir(p, 'Estilo 0')
    assert.equal(await p.locator('.new-antes-cabeza').getAttribute('aria-expanded'), 'true')
    await p.waitForSelector('.requisitos-aviso')
    assert.deepEqual(await p.locator('.composer').boundingBox(), antes, 'con la ficha llena, en el mismo sitio')

    await p.locator(CAMPO).click()
    await p.keyboard.type('Los faros de la costa')
    await p.waitForSelector('.composer-extra.visible .picker')
    await aLaVista(p, CAMPO, 'con sus opciones')
    await aLaVista(p, '.composer .send', 'con sus opciones')

    await grupo(p, 'Herramientas')
    await elegir(p, 'A mano')
    await p.getByRole('button', { name: 'Cancelar' }).click()
    await elegir(p, 'Sin campos')
    assert.equal(await p.locator(CAMPO).textContent(), 'Los faros de la costa')
    await aLaVista(p, '.composer .send', 'en un estilo sin campos')
    await p.context().close()
  })
}

test('plegar la ficha guarda su texto, y deja el compositor con sus opciones y lo escrito', { skip }, async () => {
  const p = await abrir([1280, 800])
  await p.locator(CAMPO).click()
  await p.keyboard.type('Los faros: https://a.test https://b.test')
  await p.waitForSelector('.formato-picker')
  await p.locator('.new-antes-cabeza').click()
  assert.equal(await p.locator('.new-ficha').isVisible(), false)
  assert.equal(await p.locator('.formato-picker').isVisible(), true)
  assert.equal(await p.locator(CAMPO).textContent(), 'Los faros: https://a.test https://b.test')
  await aLaVista(p, '.composer .send', 'plegada')
  await p.context().close()
})

for (const t of [
  [600, 400],
  [853, 533],
  [900, 600]
] as const)
  for (const ficha of ['plegada', 'abierta'])
    test(`a ${t.join('×')}, con la ficha ${ficha}, las opciones salen sin quitar de la vista el campo ni Enviar`, {
      skip
    }, async () => {
      const p = await abrir(t)
      if (ficha === 'abierta') await elegir(p, 'Estilo 0')
      const enviar = await p.locator('.composer .send').boundingBox()
      await p.locator(CAMPO).click()
      const opciones = p.locator('.composer-extra .picker > .picker-trigger')
      await opciones.first().waitFor()
      assert.deepEqual(await p.locator('.composer .send').boundingBox(), enviar, 'Enviar no se mueve')
      await p.evaluate(() =>
        document.execCommand('insertText', false, `https://a.test https://b.test${'\nuna línea'.repeat(60)}`)
      )
      await p.locator('.segmento[aria-label="Lote"]').waitFor()
      await aLaVista(p, CAMPO, 'con un texto largo')
      await aLaVista(p, '.composer .send', 'con un texto largo')
      assert.ok((await opciones.count()) >= 5)
      for (const o of await opciones.all()) await o.click({ trial: true })
      await aLaVista(p, CAMPO, 'tras recorrer las opciones')
      await aLaVista(p, '.composer .send', 'tras recorrer las opciones')
      await p.context().close()
    })

test('el panel de voces se abre entero dentro de la ventana, y Escape lo cierra', { skip }, async () => {
  const t = [600, 400] as const
  const p = await abrir(t)
  await p.locator(CAMPO).click()
  const voz = p.locator('.elegir-voz > .picker-trigger')
  await voz.click()
  const m = (await p.locator('.voz-panel').boundingBox())!
  assert.ok(m.x >= 0 && m.y >= 0 && m.x + m.width <= t[0] - 52 && m.y + m.height <= t[1] - 34, JSON.stringify(m))
  assert.equal(
    await p
      .locator('.voz-panel input')
      .first()
      .evaluate((e) => e === document.activeElement),
    true
  )
  await p.keyboard.press('Escape')
  assert.equal(await p.locator('.voz-panel').isVisible(), false)
  await voz.click()
  assert.equal(await p.locator('.voz-panel').isVisible(), true, 'se vuelve a abrir')
  await p.context().close()
})

for (const t of TAMANOS)
  test(`a ${t.join('×')} el menú de modelos se abre dentro de la ventana, con «Avanzado» y sus filas al alcance`, {
    skip
  }, async () => {
    const p = await abrir(t)
    await elegir(p, 'Estilo 0')
    await p.locator(CAMPO).click()
    await p.keyboard.type('Los faros')
    await p.waitForSelector('.composer-extra.visible .picker')
    await p.locator('.modelos > .picker-trigger').click()
    await aLaVista(p, '.modelos-menu .segmento button:last-child', 'optimizado')
    await p.getByRole('radio', { name: 'Avanzado' }).click()
    assert.equal(await p.getByRole('radio', { name: 'Avanzado' }).getAttribute('aria-checked'), 'true')
    const m = (await p.locator('.modelos-menu').boundingBox())!
    assert.ok(m.x >= 0 && m.y >= 0 && m.x + m.width <= t[0] - 52 && m.y + m.height <= t[1] - 34, JSON.stringify(m))
    // Una lista abierta desde dentro no lo cierra, y Escape cierra solo la lista.
    const ultimo = p.locator('.modelos-fila').last().locator('.picker-trigger')
    await ultimo.click()
    await p.keyboard.press('Escape')
    assert.equal(await p.locator('.modelos-lista').count(), 0)
    assert.equal(await p.locator('.modelos-menu').isVisible(), true)
    await p.keyboard.press('Escape')
    assert.equal(await p.locator('.modelos-menu').count(), 0)
    await p.context().close()
  })

test('sin cuenta, también con la ficha plegada se dice y no se puede mandar', { skip }, async () => {
  const p = await abrir([900, 600], false)
  assert.equal(await p.locator('.new-antes-cabeza').getAttribute('aria-expanded'), 'false', 'baja: arranca plegada')
  await p.waitForSelector('.cuenta-aviso')
  await p.locator(CAMPO).click()
  await p.keyboard.type('Hola')
  assert.equal(await p.locator('.composer .send').isDisabled(), true)
  await p.context().close()
})

test('un texto largo hace scroll dentro del campo y no echa el botón de mandar', { skip }, async () => {
  const p = await abrir([900, 600])
  await elegir(p, 'Estilo 0')
  await p.locator(CAMPO).click()
  await p.evaluate(() => document.execCommand('insertText', false, 'una línea\n'.repeat(60)))
  await aLaVista(p, '.composer .send', 'con un texto largo')
  await p.context().close()
})

test('en una ventana ancha la página llega a 1920 px', { skip }, async () => {
  const p = await abrir([2560, 1080])
  assert.equal((await p.locator('.estante').boundingBox())?.width, 1920)
  await p.context().close()
})
