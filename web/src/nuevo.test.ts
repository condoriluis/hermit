import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page, Route } from 'playwright-core'
import { conEncargo, type Encargo } from '../../shared/encargo.ts'
import type { Card } from '../../shared/types.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * «Nuevo chat» de verdad (`NewSession`, con sus hojas) en Chromium, en cada tamaño de ventana: la barra para escribir está
 * siempre y entera, y la ficha del estilo se abre desde su nombre. El servidor va simulado: aquí no contesta ninguno. Sin Chromium se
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
import { ponerIdioma } from '../../shared/idioma.ts'
import { NewSession } from './AppNuevo'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
const models = [{ id: 'claude-opus-5-5', label: 'Opus 5.5', efforts: ['low', 'high'], defaultEffort: 'high' }]
const larga = 'Qué hace este estilo, contado en más de una línea. '.repeat(5)
const video = Array.from({ length: 12 }, (_, i) => ({
  id: 'v' + i, title: 'Estilo ' + i, description: larga, skill: 'v' + i, produce: 'video', lote: true, musica: true,
  modelos: { principal: { model: 'claude-opus-5-5', effort: 'high' }, tareas: ['guion', 'imagen', 'montaje', 'revisor'].map((nombre) => ({ nombre, para: 'Lo suyo', model: 'opus', effort: 'high' })) }
}))
const todo = { ...video[0], id: 'todo', title: 'Con todo', skill: 'todo', clips: true, musicaPistas: true }
const cards = [...video, todo, { id: 'sin', title: 'Sin campos', description: 'Una línea.' }, { id: 'video-manual', title: 'A mano', description: 'Una línea.' },
  { id: 'dos', title: 'Dos idiomas', description: 'Una línea.', skill: 'dos', produce: 'imagen', idiomas: ['es-419', 'en'] },
  { id: 'una', title: 'Un idioma', description: 'Una línea.', skill: 'una', produce: 'imagen' },
  { ...video[0], id: 'palitos', title: 'Palitos', skill: 'palitos', formatos: ['vertical'], musicaDeSerie: true },
  { ...video[0], id: 'con-muestra', title: 'Con imagen', skill: 'con-muestra', muestra: 'estilos/uno.webp' }]
window.ponerIdioma = ponerIdioma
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

/** `rutas`: lo que contesta un servicio en vez de lo de siempre, cuando quiera. `guardado`: lo que ya recordaba la página. */
interface Aparte {
  rutas?: Record<string, (r: Route) => unknown>
  guardado?: Record<string, unknown>
}
async function abrir(
  [width, height]: readonly [number, number],
  cuenta = true,
  venta = false,
  { rutas = {}, guardado = {} }: Aparte = {}
): Promise<Page> {
  const contexto = await navegador.newContext({ viewport: { width: width - 52, height: height - 34 } })
  const p = await contexto.newPage()
  p.setDefaultTimeout(ESPERA)
  if (venta) await p.addInitScript('window.__VENTA__ = true') // la app que se vende (`shared/venta.ts`)
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root, .main { height: 100%; }</style><div id="root"></div>`
      })
    if (rutas[pathname]) return void rutas[pathname](r)
    if (pathname === '/api/claude/cuenta') return r.fulfill({ json: { conectada: cuenta } })
    if (pathname.endsWith('/series')) return r.fulfill({ json: [{ id: 's', nombre: 'Una serie', archivo: 's.md' }] })
    if (pathname.endsWith('/marcas')) return r.fulfill({ json: { base: 'Canal', otras: ['Otra'] } })
    if (pathname in RESPUESTAS) return r.fulfill({ json: RESPUESTAS[pathname] })
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'sin servidor' } }) : r.abort()
  })
  await p.addInitScript((g) => {
    for (const [k, v] of Object.entries(g)) localStorage.setItem(k, JSON.stringify(v))
  }, guardado)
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

test('mientras el estante se desplaza, un clic en un grupo lo cambia y las cards no reciben el ratón', {
  skip
}, async () => {
  const p = await abrir([900, 600])
  // Se desplaza de verdad y sigue avisando de scroll: la marca no caduca a mitad de la prueba, por lenta que vaya.
  await p.evaluate(() => {
    const estante = document.querySelector('.new-top')!
    estante.scrollTop = 20
    const w = window as unknown as { sigue: number }
    w.sigue = window.setInterval(() => estante.dispatchEvent(new Event('scroll')), 20)
  })
  await p.locator('.desplazando').waitFor()
  const centro = async (sel: string, hasText: string) => {
    const { x, y, width, height } = (await p.locator(sel, { hasText }).first().boundingBox())!
    return [x + width / 2, y + height / 2] as const
  }
  const conRaton = () => p.locator('.card:hover').count()

  await p.mouse.move(...(await centro('.card', 'Estilo 0')))
  assert.equal(await conRaton(), 0, 'la card bajo el cursor no se entera')

  // Con el ratón y sin las esperas de `click()`, que lo repetiría hasta que el estante parase.
  await p.mouse.click(...(await centro('.estante-filtro', 'Herramientas')))
  assert.equal(await p.locator('.desplazando').count(), 1, 'sigue marcado al hacer clic')
  assert.equal(await p.locator('.estante-filtro.on', { hasText: 'Herramientas' }).count(), 1, 'cambia el grupo')

  await p.evaluate(() => clearInterval((window as unknown as { sigue: number }).sigue))
  await p.locator('.desplazando').waitFor({ state: 'detached' })
  await p.mouse.move(...(await centro('.card', 'A mano')))
  assert.equal(await conRaton(), 1, 'ya quieto, la card responde')
  await p.context().close()
})

test('elegir un estilo con su imagen abre la página de sus videos, aunque aún no tenga ninguno', { skip }, async () => {
  const p = await abrir([1280, 800], true, false, {
    rutas: { '/api/cards/con-muestra/videos': (r) => r.fulfill({ json: [] }) }
  })
  await elegir(p, 'Con imagen')
  await p.locator('.estilo .estilo-vacio').waitFor()
  await p.context().close()
})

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
    await p.waitForSelector('.requisitos-aviso')
    assert.deepEqual(await p.locator('.composer').boundingBox(), antes, 'con sus avisos, en el mismo sitio')
    await p.locator('.estilo-elegido').click()
    await p.locator('.estilo-ficha').waitFor()
    assert.deepEqual(await p.locator('.composer').boundingBox(), antes, 'con la ficha abierta, en el mismo sitio')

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

test('la ficha se abre desde el nombre del estilo, y Escape, tocar fuera u otro estilo la cierran', {
  skip
}, async () => {
  const p = await abrir([1280, 800])
  const nombre = p.locator('.estilo-elegido')
  const ficha = p.locator('.estilo-ficha')
  assert.equal(await ficha.count(), 0, 'empieza cerrada')
  await p.locator(CAMPO).click()
  await p.keyboard.type('Los faros')

  await nombre.click()
  assert.equal(await nombre.getAttribute('aria-expanded'), 'true')
  assert.match((await ficha.textContent()) ?? '', /Qué hace este estilo/)
  await p.keyboard.press('Escape')
  assert.equal(await ficha.count(), 0, 'Escape')
  assert.equal(await nombre.evaluate((e) => e === document.activeElement), true, 'el foco vuelve a su nombre')

  await nombre.click()
  await p.locator('.new-session-head h1').click()
  assert.equal(await ficha.count(), 0, 'al tocar fuera')

  await nombre.click()
  await elegir(p, 'Estilo 3')
  assert.equal(await ficha.count(), 0, 'al elegir otro')
  assert.match((await nombre.textContent()) ?? '', /Estilo 3/)
  assert.equal(await p.locator(CAMPO).textContent(), 'Los faros')
  await p.context().close()
})

for (const t of TAMANOS)
  test(`a ${t.join('×')} la barra en reposo es una línea, y al final de la página no tapa ningún estilo`, {
    skip
  }, async () => {
    const p = await abrir(t, true, false, { rutas: { '/api/requisitos': (r) => r.fulfill({ json: [] }) } })
    const { height } = (await p.locator('.composer').boundingBox())!
    assert.ok(height <= 56, `mide ${height} px`)
    const { ultima, barra } = await p.evaluate(() => {
      document.querySelector('.new-top')!.scrollTo(0, 1e6)
      return {
        ultima: [...document.querySelectorAll('.card')].at(-1)!.getBoundingClientRect().bottom,
        barra: document.querySelector('.composer')!.getBoundingClientRect().top
      }
    })
    assert.ok(ultima <= barra, `la última card acaba en ${ultima} y la barra empieza en ${barra}`)
    await p.context().close()
  })

test('de lo que falta por descargar sale un aviso, y cada cosa, al abrir la ficha', { skip }, async () => {
  const p = await abrir([1280, 800])
  const cosas = p.locator('.requisitos-aviso > .item:not(:first-child)')
  await p.locator('.requisitos-aviso .primary').waitFor()
  assert.equal(await cosas.first().isVisible(), false)
  await p.locator('.estilo-elegido').click()
  assert.equal(await cosas.first().isVisible(), true)
  await p.context().close()
})

for (const t of [
  [600, 400],
  [853, 533],
  [900, 600]
] as const)
  test(`a ${t.join('×')} las opciones salen sin quitar de la vista el campo ni Enviar`, {
    skip
  }, async () => {
    const p = await abrir(t)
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

test('sin cuenta se dice, con la ficha cerrada, y no se puede mandar', { skip }, async () => {
  const p = await abrir([900, 600], false)
  assert.equal(await p.locator('.estilo-elegido').getAttribute('aria-expanded'), 'false')
  await p.waitForSelector('.cuenta-aviso')
  await p.locator(CAMPO).click()
  await p.keyboard.type('Hola')
  assert.equal(await p.locator('.composer .send').isDisabled(), true)
  await p.context().close()
})

test('a 600×400, el aviso de conectar la cuenta se lee entero encima del compositor, en cada idioma', {
  skip
}, async () => {
  const p = await abrir([600, 400], false)
  for (const idioma of ['es-419', 'en']) {
    await enIdioma(p, idioma)
    const aviso = p.locator('.cuenta-aviso')
    await aviso.waitFor()
    // Lo que se ve de él: lo que no recorta la ficha, que hace scroll por dentro.
    const { falta, tapa } = await aviso.evaluate((e) => {
      const a = e.getBoundingClientRect()
      const f = e.closest('.new-ficha')!.getBoundingClientRect()
      const c = document.querySelector('.composer')!.getBoundingClientRect()
      return { falta: Math.max(f.top - a.top, a.bottom - f.bottom), tapa: a.bottom - c.top }
    })
    assert.ok(falta < 1, `${idioma}: le faltan ${falta} px`)
    assert.ok(tapa <= 0, `${idioma}: el compositor le tapa ${tapa} px`)
    for (const boton of await aviso.locator('button').all()) await boton.click({ trial: true })
    await aLaVista(p, CAMPO, `con el aviso, en ${idioma}`)
    await aLaVista(p, '.composer .send', `con el aviso, en ${idioma}`)
  }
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

/** Cambia el idioma con la página abierta, como el aviso del servidor. */
const enIdioma = (p: Page, idioma: string) =>
  p.evaluate((i) => (window as unknown as { ponerIdioma(i: string): void }).ponerIdioma(i), idioma)

/** Elige la última opción de un menú del compositor: así no hace falta saber cómo se llama en cada idioma. */
async function ultima(p: Page, menu: number) {
  await p.locator('.composer-extra .picker > .picker-trigger').nth(menu).click()
  await p.locator('.picker-menu .picker-option').last().press('Enter')
}

/** El primer mensaje que el servidor escribe con lo que mandó la página: lo escrito y, como datos, lo elegido. */
function escrito({ text, encargo }: { text: string; encargo: unknown }, clips = true): string {
  assert.equal(text, 'Los faros', 'las líneas las pone el servidor')
  const card = { produce: 'video', musica: true, ...(clips && { clips, musicaPistas: true }) } as Card
  return conEncargo(card, encargo, text).texto
}

/** Lo que sale hacia el agente al mandar el primer mensaje de «Con todo», con la app en ese idioma. */
async function primerMensaje(idioma: string) {
  const p = await abrir([1280, 800])
  await enIdioma(p, idioma)
  const titulo = await p.locator('.new-session-head h1').textContent()
  const envio = new Promise<string>((listo) => {
    void p.route('**/api/sessions', (r) => {
      listo(escrito(r.request().postDataJSON()))
      return r.fulfill({ json: { id: 'nuevo' } })
    })
  })
  await elegir(p, 'Con todo')
  await p.locator(CAMPO).click()
  await p.keyboard.type('Los faros')
  await p.waitForSelector('.formato-picker')
  // La serie, la marca, el formato y la duración: los cuatro primeros menús.
  for (const menu of [0, 1, 2, 3]) await ultima(p, menu)
  const etiquetas = await p.locator('.composer-extra .picker > .picker-trigger').allTextContents()
  await p.locator('.composer .send').click()
  const texto = await envio
  await p.context().close()
  return { titulo, etiquetas: etiquetas.slice(1, 4), texto }
}

test('con la app en inglés, el primer mensaje le lleva al agente los mismos renglones', { skip }, async () => {
  const [es, en] = [await primerMensaje('es-419'), await primerMensaje('en')]
  assert.deepEqual([es.titulo, en.titulo], ['Nuevo chat', 'New chat'])
  assert.deepEqual(es.etiquetas, ['Marca: Otra', 'Horizontal', 'Duración: 3 min'])
  assert.deepEqual(en.etiquetas, ['Brand: Otra', 'Horizontal', 'Length: 3 min'])
  for (const renglon of [
    'Serie: Una serie (s.md; cómo se usa, en video-base/SERIES.md)',
    'Marca: Otra',
    'Formato: horizontal',
    'Duración: 3 min (reparte los clips de 8 s y recorta al final; video-base/DURACION.md)',
    'Voz: la manda el usuario; no la generes (video-base/VOZ.md).'
  ])
    assert.ok(es.texto.split('\n').includes(renglon), `falta «${renglon}» en:\n${es.texto}`)
  assert.equal(en.texto, es.texto)
})

/** Elige «Para monetizar» en el menú de duración con la app en ese idioma, y devuelve lo que se ve y lo que se manda. */
async function paraMonetizar(idioma: string, estilo: string, opcion: RegExp) {
  const p = await abrir([1280, 800])
  await enIdioma(p, idioma)
  const envio = new Promise<string>((listo) => {
    void p.route('**/api/sessions', (r) => {
      listo(escrito(r.request().postDataJSON(), estilo === 'Con todo'))
      return r.fulfill({ json: { id: 'nuevo' } })
    })
  })
  await elegir(p, estilo)
  await p.locator(CAMPO).click()
  await p.keyboard.type('Los faros')
  const menu = p.locator('.composer-extra .picker > .picker-trigger').filter({ hasText: /^(Duración|Length): / })
  await menu.click()
  const opciones = await p.locator('.picker-menu .picker-option').allTextContents()
  await p.locator('.picker-menu .picker-option').filter({ hasText: opcion }).press('Enter')
  const etiqueta = await menu.textContent()
  const guardada = await p.evaluate(() => JSON.stringify(Object.values({ ...localStorage })))
  await p.locator('.composer .send').click()
  const linea = (await envio).split('\n').filter((l) => l.startsWith('Duración:'))
  await p.context().close()
  return { opciones, etiqueta, guardada: guardada.includes('65 a 90 s'), linea }
}

test('«Para monetizar» manda la misma línea `Duración:` en los dos idiomas, y con clips dice cuántos son', {
  skip
}, async () => {
  const linea = ['Duración: 65 a 90 s (la duración total del video; cómo la usa tu estilo, en video-base/DURACION.md)']
  const es = await paraMonetizar('es-419', 'Estilo 0', /monetizar/)
  assert.deepEqual(es, {
    opciones: [
      'La que pida el mensaje',
      ...['10 segundos', '15 segundos', '30 segundos', '45 segundos', '1 minuto'],
      'Para monetizar (65 a 90 s)',
      ...['2 minutos', '3 minutos']
    ],
    etiqueta: 'Duración: 65 a 90 s',
    guardada: true,
    linea
  })
  const en = await paraMonetizar('en', 'Estilo 0', /monetize/)
  assert.equal(en.opciones[6], 'To monetize (65 to 90 s)')
  assert.equal(en.etiqueta, 'Length: 65 to 90 s')
  assert.deepEqual([en.guardada, en.linea], [true, linea])

  const conClips = [
    'Duración: 65 a 90 s (de 9 a 12 clips: reparte los clips de 8 s y recorta al final; video-base/DURACION.md)'
  ]
  const esClips = await paraMonetizar('es-419', 'Con todo', /monetizar/)
  assert.deepEqual([esClips.opciones[6], esClips.linea], ['Para monetizar (65 a 90 s)9 a 12 clips', conClips])
  const enClips = await paraMonetizar('en', 'Con todo', /monetize/)
  assert.deepEqual([enClips.opciones[6], enClips.linea], ['To monetize (65 to 90 s)9 to 12 clips', conClips])
})

test('cambiar de idioma con un borrador escrito deja el borrador, el estilo, lo elegido y lo adjunto', {
  skip
}, async () => {
  const p = await abrir([1280, 800])
  await p.route('**/api/upload**', (r) => r.fulfill({ json: { path: '/adjuntos/foto.png' } }))
  await elegir(p, 'Estilo 3')
  await p.locator(CAMPO).click()
  await p.keyboard.type('Los faros de la costa')
  await p.waitForSelector('.formato-picker')
  await p.evaluate((campo) => {
    const dt = new DataTransfer()
    dt.items.add(new File([new Uint8Array([1])], 'foto.png', { type: 'image/png' }))
    const pegar = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
    document.querySelector(campo)!.dispatchEvent(pegar)
  }, CAMPO)
  await p.waitForSelector('.composer .thumb')
  await p.locator('.formato-picker .picker-trigger').click()
  await p.locator('.picker-menu .picker-option').last().press('Enter')
  await p.locator(CAMPO).click()
  const estado = () =>
    p.evaluate((campo) => {
      const c = document.querySelector(campo)
      return {
        texto: c?.textContent,
        foco: document.activeElement === c,
        estilo: document.querySelector('.estilo-elegido-nombre')?.textContent,
        adjuntos: [...document.querySelectorAll('.composer .thumb img')].map((i) => i.getAttribute('src')),
        formato: document.querySelector('.formato-trigger .formato-ico')?.className
      }
    }, CAMPO)
  const antes = await estado()
  assert.match(antes.texto ?? '', /^Los faros de la costa/)
  assert.equal(antes.estilo, 'Estilo 3')
  assert.equal(antes.adjuntos.length, 1)
  assert.equal(antes.formato, 'formato-ico horizontal')
  for (const [idioma, titulo] of [
    ['en', 'New chat'],
    ['es-419', 'Nuevo chat']
  ]) {
    await enIdioma(p, idioma)
    await p.getByRole('heading', { name: titulo }).waitFor()
    assert.deepEqual(await estado(), antes, idioma)
  }
  await p.context().close()
})

/** Lo que se manda al crear un hilo con esa card de imágenes. Con `cual`, eligiendo antes esa opción del menú de idioma. */
async function pedido(p: Page, titulo: string, cual?: number) {
  const envio = new Promise<{ text: string; idioma?: string; encargo?: object }>((listo) => {
    void p.route('**/api/sessions', (r) => {
      listo(r.request().postDataJSON())
      return r.fulfill({ json: { id: 'nuevo' } })
    })
  })
  await p
    .locator('.estante-filtro')
    .filter({ hasText: /Imágenes|Images/ })
    .click()
  await elegir(p, titulo)
  await p.locator(CAMPO).click()
  await p.keyboard.type('Los faros')
  await p.waitForSelector('.formato-picker')
  const menu = p.locator('.idioma-picker .picker-trigger')
  const etiqueta = (await menu.count()) ? await menu.textContent() : undefined
  if (cual !== undefined) {
    await menu.click()
    await p.locator('.picker-menu .picker-option').nth(cual).press('Enter')
  }
  await aLaVista(p, CAMPO, titulo)
  await aLaVista(p, '.composer .send', titulo)
  await p.locator('.composer .send').click()
  return { etiqueta, ...(await envio) }
}

for (const t of [
  [600, 400],
  [900, 600],
  [1280, 800]
] as const)
  test(`a ${t.join('×')} el idioma de lo que se crea empieza en el de la app, se elige y se recuerda`, {
    skip
  }, async () => {
    const p = await abrir(t)
    await enIdioma(p, 'en')
    const solo = await pedido(p, 'Dos idiomas')
    assert.deepEqual([solo.etiqueta, solo.idioma], ['Language: English', 'en'])
    const elegido = await pedido(p, 'Dos idiomas', 0)
    assert.equal(elegido.idioma, 'es-419')
    assert.doesNotMatch(elegido.text, /Idioma:/, 'la línea la pone el servidor')
    const otra = await pedido(p, 'Dos idiomas')
    assert.deepEqual([otra.etiqueta, otra.idioma], ['Language: Spanish', 'es-419'], 'lo último que se eligió')
    await p.context().close()
  })

test('lo elegido viaja como datos, y el mensaje, solo con lo que se escribió', { skip }, async () => {
  const p = await abrir([1280, 800])
  const { text, encargo } = await pedido(p, 'Dos idiomas')
  assert.equal(text, 'Los faros')
  assert.deepEqual(conEncargo({ produce: 'imagen' } as Card, encargo, text), {
    texto: 'Los faros\n\nFormato: 9:16',
    encargo: { formato: '9:16' }
  })
  await p.context().close()
})

test('una card solo en español no tiene menú, y con la app en inglés lo dice su ficha', { skip }, async () => {
  const p = await abrir([1280, 800])
  const ficha = p.locator('.new-ficha')
  const es = await pedido(p, 'Un idioma')
  assert.deepEqual([es.etiqueta, 'idioma' in es], [undefined, false])
  assert.doesNotMatch((await ficha.textContent()) ?? '', /Solo en español/)
  await enIdioma(p, 'en')
  assert.match((await ficha.textContent()) ?? '', /Spanish only for now/)
  const en = await pedido(p, 'Un idioma')
  assert.deepEqual([en.etiqueta, 'idioma' in en], [undefined, false])
  await pedido(p, 'Dos idiomas')
  assert.doesNotMatch((await ficha.textContent()) ?? '', /Spanish only/)
  await p.context().close()
})

test('en la app que se vende también se elige, y lo que solo va en español lo dice', { skip }, async () => {
  const p = await abrir([1280, 800], true, true)
  await enIdioma(p, 'en')
  const dos = await pedido(p, 'Dos idiomas')
  assert.deepEqual([dos.etiqueta, dos.idioma], ['Language: English', 'en'])
  const uno = await pedido(p, 'Un idioma')
  assert.deepEqual([uno.etiqueta, 'idioma' in uno], [undefined, false])
  assert.match((await p.locator('.new-ficha').textContent()) ?? '', /Spanish only for now/)
  await p.context().close()
})

/** Un servicio que no contesta hasta que se le dice con qué. */
function parado() {
  const esperan: Route[] = []
  let dicho: object | undefined
  return {
    ruta: (r: Route) => (dicho ? r.fulfill({ json: dicho }) : void esperan.push(r)),
    contestar: (json: object) => {
      dicho = json
      return Promise.all(esperan.splice(0).map((r) => r.fulfill({ json })))
    }
  }
}
const SIN_VOZ = RESPUESTAS['/api/voz'] as { motores: object }
const CON_FISH = {
  ...SIN_VOZ,
  motores: {
    ...SIN_VOZ.motores,
    fish: { llave: 'abcd', voces: [{ id: 'mia', nombre: 'Mi voz', descripcion: 'Tu voz', propia: true }] }
  }
}
const CON_GOOGLE = { ...SIN_VOZ, cuenta: 'yo@a.test' }
const PISTA = { nombre: 'lofi.mp3', titulo: 'Lofi', archivo: '/m/lofi.mp3', segundos: 60 }

/** «Con todo» con algo ya elegido en su card, un texto escrito y Enviar pulsado. `pedidos`: lo que llegó a salir. */
async function mandarCon(rutas: Aparte['rutas'], guardado: Record<string, unknown>) {
  const p = await abrir([1280, 800], true, false, { rutas, guardado })
  const pedidos: { text: string; encargo: Encargo }[] = []
  await p.route('**/api/sessions', (r) => {
    pedidos.push(r.request().postDataJSON())
    return r.fulfill({ json: { id: 'nuevo' } })
  })
  await elegir(p, 'Con todo')
  await p.locator(CAMPO).click()
  await p.keyboard.type('Los faros')
  await p.locator('.composer .send').click()
  const salio = async (n = 1) => {
    const fin = Date.now() + ESPERA
    while (pedidos.length < n) {
      if (Date.now() > fin) assert.fail('no salió')
      await p.waitForTimeout(10)
    }
    return pedidos[n - 1].encargo
  }
  return { p, pedidos, salio }
}

const ESPERAS: [que: string, ruta: string, guardado: object, contesta: object, sale: Encargo][] = [
  ['la voz', '/api/voz', { voz: 'fish:mia' }, CON_FISH, { voz: { id: 'fish:mia', nombre: 'Mi voz' } }],
  [
    'la pista',
    '/api/musica',
    { musica: 'lofi.mp3' },
    { pistas: [PISTA], carpeta: '/m' },
    { musica: { tipo: 'pista', pista: PISTA } }
  ],
  [
    'las imágenes con ChatGPT',
    '/api/codex/cuenta',
    { 'imagenes-card': 'chatgpt' },
    { conectada: true },
    { imagenes: 'chatgpt' }
  ],
  ['las imágenes con Gemini', '/api/voz', { 'imagenes-card': 'gemini' }, CON_GOOGLE, { imagenes: 'gemini' }]
]
const deTodo = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { todo: v }]))

for (const [que, ruta, guardado, contesta, sale] of ESPERAS)
  test(`mandar antes de que conteste su servicio espera y no pierde ${que}`, { skip }, async () => {
    const s = parado()
    const { p, pedidos, salio } = await mandarCon({ [ruta]: s.ruta }, deTodo(guardado))
    await p.locator('.composer .send[aria-busy="true"]').waitFor()
    assert.equal(await p.locator('.composer .send').getAttribute('aria-label'), 'Comprobando lo que elegiste…')
    assert.equal(pedidos.length, 0)
    await s.contestar(contesta)
    const encargo = await salio()
    for (const [k, v] of Object.entries(sale)) assert.deepEqual(encargo[k as keyof Encargo], v)
    await p.context().close()
  })

test('si los servicios no contestan, a los pocos segundos sale lo elegido tal cual', { skip }, async () => {
  const mudo = () => {}
  const { p, salio } = await mandarCon(
    { '/api/voz': mudo, '/api/flow': mudo, '/api/musica': mudo, '/api/codex/cuenta': mudo },
    deTodo({ voz: 'Fola', musica: 'lofi.mp3', 'imagenes-card': 'Nano Banana Pro' })
  )
  const { voz, musica, imagenes } = await salio()
  assert.equal(voz?.id, 'Fola')
  assert.deepEqual(musica, { tipo: 'pista', pista: { nombre: 'lofi.mp3', titulo: 'lofi.mp3' } })
  assert.equal(imagenes, 'Nano Banana Pro')
  await p.context().close()
})

test('lo que no se puede usar se dice a su lado, no se cambia solo ni se manda, y lo decide el usuario', {
  skip
}, async () => {
  const json = (x: object) => (r: Route) => r.fulfill({ json: x })
  const { p, pedidos, salio } = await mandarCon(
    {
      '/api/flow': json({ cuentas: [] }),
      '/api/musica': json({ pistas: [PISTA], carpeta: '/m' }),
      '/api/codex/cuenta': json({ conectada: true })
    },
    deTodo({ voz: 'fish:mia', musica: 'borrada.mp3', 'imagenes-card': 'gemini', clips: 'Veo 2' })
  )
  await p.locator('.composer [role="alert"]').waitFor()
  assert.deepEqual(await p.locator('.encargo-aviso').allTextContents(), [
    'Sin llave de Fish Audio: ponla en Opciones o elige otra voz',
    'Esa pista ya no está en la biblioteca: elige otra',
    'Sin cuenta de Google: conéctala o elige otra opción',
    'Ese modelo ya no está: elige otro'
  ])
  const menus = await p.locator('.composer-extra .picker > .picker-trigger').allTextContents()
  for (const m of ['Voz: mia · Fish Audio', 'Música: borrada.mp3', 'Imágenes: Gemini', 'Clips: Veo 2'])
    assert.ok(menus.includes(m), `${m} en ${menus}`)
  assert.equal(pedidos.length, 0)
  assert.equal(await p.locator(CAMPO).textContent(), 'Los faros', 'lo escrito sigue ahí')

  const cambiar = async (menu: RegExp, opcion: RegExp) => {
    await p.locator('.composer-extra .picker > .picker-trigger').filter({ hasText: menu }).click()
    await p.locator('.picker-option, .voz-panel [role="option"]').filter({ hasText: opcion }).first().press('Enter')
  }
  await cambiar(/^Música/, /^Sin música/)
  await cambiar(/^Imágenes/, /^Lo que tenga conectado/)
  await cambiar(/^Clips/, /^Los del estilo/)
  assert.equal(await p.locator('.encargo-aviso').count(), 1)
  await cambiar(/^Voz/, /mando yo/)
  await p.locator('.encargo-aviso').waitFor({ state: 'detached' })
  await p.locator('.composer .send').click()
  const { voz, musica, imagenes } = await salio()
  assert.equal(voz?.id, '')
  assert.deepEqual([musica, imagenes], [{ tipo: 'ninguna' }, 'chatgpt'])
  await p.context().close()
})

test('las imágenes se recuerdan por card, y la que no eligió sigue con la de antes', { skip }, async () => {
  const p = await abrir([1280, 800], true, false, {
    rutas: {
      '/api/voz': (r) => r.fulfill({ json: CON_GOOGLE }),
      '/api/codex/cuenta': (r) => r.fulfill({ json: { conectada: true } })
    },
    guardado: { imagenes: 'gemini' }
  })
  const menu = p.locator('.composer-extra .picker > .picker-trigger').filter({ hasText: /^Imágenes/ })
  await elegir(p, 'Estilo 1')
  await p.locator(CAMPO).click()
  assert.equal(await menu.textContent(), 'Imágenes: Gemini')
  await menu.click()
  await p.locator('.picker-option').filter({ hasText: 'ChatGPT' }).press('Enter')
  assert.equal(await menu.textContent(), 'Imágenes: ChatGPT')
  await elegir(p, 'Estilo 2')
  await p.locator(CAMPO).click()
  assert.equal(await menu.textContent(), 'Imágenes: Gemini')
  await elegir(p, 'Estilo 1')
  await p.locator(CAMPO).click()
  assert.equal(await menu.textContent(), 'Imágenes: ChatGPT')
  await p.context().close()
})

/** «Palitos» (solo vertical, con música de serie) y ese texto puesto. `mandar`: pulsa Enviar y da lo que salió. */
async function conPalitos(texto: string, guardado: Record<string, unknown> = {}) {
  const p = await abrir([1280, 800], true, false, { guardado })
  const pedidos: { text: string; encargo: Encargo }[] = []
  await p.route('**/api/sessions', (r) => {
    pedidos.push(r.request().postDataJSON())
    return r.fulfill({ json: { id: 'nuevo' } })
  })
  await elegir(p, 'Palitos')
  await p.locator(CAMPO).click()
  await p.evaluate((x) => document.execCommand('insertText', false, x), texto)
  const musica = p.locator('.composer-extra .picker > .picker-trigger').filter({ hasText: /^Música/ })
  await musica.waitFor()
  const mandar = async () => {
    await p.locator('.composer .send').click()
    const fin = Date.now() + ESPERA
    while (!pedidos.length) {
      if (Date.now() > fin) assert.fail('no salió')
      await p.waitForTimeout(10)
    }
    return pedidos[0]
  }
  return { p, pedidos, musica, mandar }
}
const PALITOS = { produce: 'video', musica: true, formatos: ['vertical'] } as Card

test('con un solo formato no se pregunta, y lo elegido en otra card no cuenta', { skip }, async () => {
  const { p, mandar } = await conPalitos('Los faros', { formato: { v0: 'horizontal' }, musica: { v0: '' } })
  assert.equal(await p.locator('.formato-picker').count(), 0)
  assert.equal(await p.locator('.encargo-aviso').count(), 0)
  const { text, encargo } = await mandar()
  assert.equal(encargo.formato, 'vertical')
  assert.match(conEncargo(PALITOS, encargo, text).texto, /^Los faros\n\nFormato: vertical$/m)
  await p.context().close()
})

test('una card con música de serie empieza en «Automática», y «Sin música» solo si se elige', { skip }, async () => {
  const { p, musica } = await conPalitos('Los faros')
  assert.equal(await musica.textContent(), 'Música: Automática')
  await elegir(p, 'Estilo 0')
  await p.locator(CAMPO).click()
  assert.equal(await musica.textContent(), 'Música: Sin música', 'las demás, como siempre')
  await p.context().close()

  const auto = await conPalitos('Los faros')
  assert.deepEqual((await auto.mandar()).encargo.musica, { tipo: 'auto' })
  await auto.p.context().close()

  const sin = await conPalitos('Los faros')
  await sin.musica.click()
  await sin.p.locator('.picker-option').filter({ hasText: 'Sin música' }).press('Enter')
  const { text, encargo } = await sin.mandar()
  assert.match(conEncargo(PALITOS, encargo, text).texto, /^Música: ninguna — el video va sin música de fondo\.$/m)
  await sin.p.context().close()
})

test('un formato escrito que la card no hace se dice, y con un clic sale en el suyo sin tocar el texto', {
  skip
}, async () => {
  const { p, pedidos, mandar } = await conPalitos('Los faros\n\nFormato: horizontal')
  const aviso = p.locator('.encargo-aviso')
  assert.equal(await aviso.textContent(), 'Este estilo no hace horizontal: solo vertical. Hacerlo en vertical')
  const escrito = await p.locator(CAMPO).textContent()
  await p.locator('.composer .send').click()
  await p.locator('.composer [role="alert"]').waitFor()
  assert.equal(pedidos.length, 0)
  await aviso.getByRole('button').click()
  await aviso.waitFor({ state: 'detached' })
  assert.equal(await p.locator(CAMPO).textContent(), escrito)
  const { text, encargo } = await mandar()
  const sale = conEncargo(PALITOS, encargo, text)
  assert.match(sale.texto, /^Los faros\n+Formato: horizontal\n\nFormato: vertical \(este estilo no hace horizontal\)$/m)
  assert.equal(sale.encargo?.formato, 'vertical')
  await p.context().close()
})

test('el que se eligió para esta card y ya no se ofrece se dice, y aceptar el suyo se recuerda', { skip }, async () => {
  const { p, mandar } = await conPalitos('Los faros', { formato: { palitos: 'horizontal' } })
  await enIdioma(p, 'en')
  const aviso = p.locator('.encargo-aviso')
  assert.equal(await aviso.textContent(), 'This style can’t do horizontal: only vertical. Make it vertical')
  await aviso.getByRole('button').click()
  await aviso.waitFor({ state: 'detached' })
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.formato)), { palitos: 'vertical' })
  assert.equal((await mandar()).encargo.formato, 'vertical')
  await p.context().close()
})
