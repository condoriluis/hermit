import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { build } from 'esbuild'
import type { Browser } from 'playwright-core'
import type { ContextoEstudio } from '../../shared/contexto-estudio.ts'
import type * as Idiomas from '../../shared/idioma.ts'
import { chromiumDelSistema } from '../../server/chromium.ts'
import type * as Contexto from './contexto-estudio.ts'
import type * as Mandar from './mandar.ts'
import { componentes } from './react-de-prueba'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * Un mensaje, su referencia y lo editado no se pierden nunca (issue 499): ni con un 409, ni sin red, ni con dos clics, ni
 * al cambiar de hilo mientras se manda. Arriba, `mandar.ts` solo; abajo, un hilo del estudio de verdad en Chromium.
 */
const m = await componentes<typeof Contexto & typeof Mandar & Pick<typeof Idiomas, 'ponerIdioma'>>(
  `export { ponerIdioma } from '../../shared/idioma'
   export * from './contexto-estudio'
   export * from './mandar'`,
  /^\.\/Iconos$/
)

type Pedido = { url: string; cuerpo: Record<string, unknown> & { estudio?: ContextoEstudio } }
let pedidos: Pedido[] = []
let contestar: (p: Pedido) => Promise<Response> | Response = () => Response.json({ ok: true })
Object.assign(globalThis, {
  fetch: async (url: string, o: { body: string }) => {
    const p = { url, cuerpo: JSON.parse(o.body) }
    pedidos.push(p)
    return contestar(p)
  }
})
const ocupado = () => Response.json({ error: 'El hilo se está cambiando de agente.' }, { status: 409 })
const bien = () => Response.json({ ok: true })
const TRAMO: Contexto.Referencia = {
  nombre: 'Tramo 0:01 – 0:04',
  elegido: { tipo: 'tramo', desde: 1, hasta: 4, escenas: ['1'] }
}
const ESCENA: Contexto.Referencia = { nombre: 'Escena 2', elegido: { tipo: 'escena', n: 2, desde: 4, hasta: 8 } }
const CLIP: ContextoEstudio = {
  vista: 'editor',
  t: 12.4,
  elegido: { tipo: 'clip', clipId: 'esc-03', desde: 10, hasta: 15 }
}

/** Una promesa que se cumple a mano. */
function puerta<T>() {
  let abrir!: (v: T) => void
  const p = new Promise<T>((r) => (abrir = r))
  return { p, abrir }
}

let quitar: (() => void)[] = []
beforeEach(() => {
  for (const f of quitar.splice(0)) f()
  m.ponerReferencia('s')
  pedidos = []
  contestar = bien
})
const estudio = (parte: Contexto.ParteDelEstudio = { leer: () => CLIP }) => {
  const fuera = m.registrarParte('s', () => parte)
  quitar.push(fuera)
  return fuera
}
const textos = () => pedidos.map((p) => p.cuerpo.text)

for (const [caso, falla] of [
  ['un 409', ocupado],
  ['la red caída', () => Promise.reject(new TypeError('Failed to fetch'))]
] as const)
  test(`con ${caso} la referencia sigue, y reintentar la manda y la quita`, async () => {
    estudio()
    m.ponerReferencia('s', TRAMO)
    contestar = falla
    await assert.rejects(m.mandar('s', { text: 'hazlo más corto' }))
    assert.equal(m.referenciaDe('s'), TRAMO)
    contestar = bien
    await m.mandar('s', { text: 'hazlo más corto' })
    assert.equal(m.referenciaDe('s'), undefined)
    assert.deepEqual(
      pedidos.map((p) => p.cuerpo.estudio),
      Array(2).fill({ ...CLIP, elegido: TRAMO.elegido })
    )
  })

test('la referencia manda; sin ella, va lo elegido en el Editor', async () => {
  estudio()
  await m.mandar('s', { text: 'uno' })
  assert.deepEqual(pedidos[0].cuerpo.estudio, CLIP)
  m.ponerReferencia('s', ESCENA)
  await m.mandar('s', { text: 'dos' })
  assert.deepEqual(pedidos[1].cuerpo.estudio?.elegido, ESCENA.elegido)
})

test('lo que se elige mientras viaja el mensaje es para el siguiente', async () => {
  estudio()
  m.ponerReferencia('s', TRAMO)
  const { p, abrir } = puerta<Response>()
  contestar = () => p
  const envio = m.mandar('s', { text: 'hola' })
  m.ponerReferencia('s', ESCENA)
  abrir(bien())
  await envio
  assert.deepEqual(pedidos[0].cuerpo.estudio?.elegido, TRAMO.elegido)
  assert.equal(m.referenciaDe('s'), ESCENA)
})

test('dos clics seguidos mandan uno; después se puede repetir', async () => {
  estudio()
  m.ponerReferencia('s', TRAMO)
  await Promise.all([m.mandar('s', { text: 'hola' }), m.mandar('s', { text: 'hola' })])
  assert.deepEqual(textos(), ['hola'])
  await m.mandar('s', { text: 'hola' })
  assert.deepEqual(textos(), ['hola', 'hola'])
})

test('dos mensajes distintos salen los dos y en su orden, aunque el primero falle', async () => {
  estudio()
  const { p, abrir } = puerta<Response>()
  contestar = (x) => (x.cuerpo.text === 'uno' ? p : bien())
  const uno = m.mandar('s', { text: 'uno' })
  const dos = m.mandar('s', { text: 'dos' })
  abrir(ocupado())
  await assert.rejects(uno)
  await dos
  assert.deepEqual(textos(), ['uno', 'dos'])
})

test('lo editado se guarda antes de mandar', async () => {
  const orden: string[] = []
  const { p, abrir } = puerta<boolean>()
  estudio({ leer: () => CLIP, guardar: () => (orden.push('guardar'), p) })
  contestar = () => (orden.push('mandar'), bien())
  const envio = m.mandar('s', { text: 'hola' })
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(orden, ['guardar'])
  abrir(true)
  await envio
  assert.deepEqual(orden, ['guardar', 'mandar'])
})

test('si no se pudo guardar, no se manda nada, se dice, y la referencia sigue', async () => {
  estudio({ leer: () => CLIP, guardar: async () => false })
  m.ponerReferencia('s', TRAMO)
  await assert.rejects(m.mandar('s', { text: 'hola' }), /No pude guardar lo que editaste/)
  assert.deepEqual(pedidos, [])
  assert.equal(m.referenciaDe('s'), TRAMO)
})

test('en inglés, lo que no se pudo guardar se dice en inglés, y al agente le llega lo mismo', async (t) => {
  t.after(() => m.ponerIdioma('es-419'))
  let guarda = true
  estudio({ leer: () => CLIP, guardar: async () => guarda })
  await m.mandar('s', { text: 'hola' })
  m.ponerIdioma('en')
  await m.mandar('s', { text: 'hola' })
  assert.equal(JSON.stringify(pedidos[1].cuerpo), JSON.stringify(pedidos[0].cuerpo))
  guarda = false
  await assert.rejects(m.mandar('s', { text: 'hola' }), /^Error: Couldn’t save your edits to the video/)
})

test('al cambiar de hilo mientras se guarda, sale con lo que se veía al pulsar y la referencia de ese hilo', async () => {
  const { p, abrir } = puerta<boolean>()
  const salir = estudio({ leer: () => CLIP, guardar: () => p })
  m.ponerReferencia('s', TRAMO)
  m.ponerReferencia('otro', ESCENA)
  const envio = m.mandar('s', { text: 'hola' })
  salir()
  abrir(true)
  await envio
  assert.equal(pedidos[0].url, '/api/sessions/s/send')
  assert.deepEqual(pedidos[0].cuerpo.estudio, { ...CLIP, elegido: TRAMO.elegido })
  assert.equal(m.referenciaDe('s'), undefined)
  assert.equal(m.referenciaDe('otro'), ESCENA)
  m.ponerReferencia('otro')
})

test('un botón que contesta al agente lleva la referencia y no la gasta; lo del video entero va sin ella', async () => {
  estudio()
  m.ponerReferencia('s', TRAMO)
  await m.mandar('s', { text: 'Sí' }, 'queda')
  assert.deepEqual(pedidos[0].cuerpo.estudio?.elegido, TRAMO.elegido)
  await m.mandar('s', { text: 'Exporta el video' }, 'fuera')
  assert.equal(pedidos[1].cuerpo.estudio?.elegido, undefined)
  assert.equal(pedidos[1].cuerpo.estudio?.t, 12.4)
  assert.equal(m.referenciaDe('s'), TRAMO)
})

test('fuera del estudio sale el mensaje solo, como antes', async () => {
  await m.mandar('s', { text: 'hola', images: ['a.png'] })
  assert.deepEqual(pedidos, [{ url: '/api/sessions/s/send', cuerpo: { text: 'hola', images: ['a.png'] } }])
})

test('quien oye los envíos de un hilo se entera cuando el mensaje ya salió, y no si falla', async () => {
  let n = 0
  const dejar = m.oirEnvios('s', () => n++)
  quitar.push(dejar)
  await m.mandar('otro', { text: 'hola' })
  contestar = ocupado
  await assert.rejects(m.mandar('s', { text: 'hola' }))
  assert.equal(n, 0)
  contestar = bien
  await m.mandar('s', { text: 'hola' })
  assert.equal(n, 1)
  dejar()
  await m.mandar('s', { text: 'hola' })
  assert.equal(n, 1)
})

test('en la web nadie más llama a /send', () => {
  const quienes = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .filter((f) =>
      /\/send\b(?!-)/.test(readFileSync(join(import.meta.dirname, f), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, ''))
    )
  assert.deepEqual(quienes, ['mandar.ts'])
})

/* ————— En Chromium, con el hilo de verdad (`SessionView`) ————— */

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (x) => x && existsSync(x)
)
const skip = CHROME ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
const PAGINA = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { SessionView } from './AppSesion'
import { ToastContainer } from './Toast'
import { eventos } from './eventos'
import { ponerReferencia, referenciaDe, registrarParte } from './contexto-estudio'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
const models = [{ id: 'claude-opus-5-5', label: 'Opus 5.5', efforts: ['low', 'high'], defaultEffort: 'high' }]
const card = { id: 'v', title: 'Un estilo', description: 'x', skill: 'v', produce: 'video', etapas: [{ nombre: 'Guion', listo: 'guion.md', fase: 'guion' }, { nombre: 'Montaje', listo: 'out/*.mp4', fase: 'video' }] }
const hilo = (id) => ({ id, cardId: 'v', title: 'Hilo ' + id, model: 'claude-opus-5-5', effort: 'high', cwd: '/p', createdAt: 1, updatedAt: 1, running: false, ...window.extra })
window.extra = JSON.parse(decodeURIComponent(location.hash.slice(1)) || '{}')
Object.assign(window, { eventos, ponerReferencia, referenciaDe, registrarParte })
function Pagina() {
  const [id, setId] = useState('uno')
  window.irA = setId
  return <><SessionView id={id} session={hilo(id)} card={card} models={models} /><ToastContainer /></>
}
eventos.conexion(true)
eventos.abrir('uno', () => false)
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

type Respuesta = { status?: number; json: object } | 'cortar'
/** Un hilo abierto. Cada `/send` espera a que la prueba lo conteste. */
async function abrir(events: object[] = [], extra: object = {}, etapas?: object) {
  const p = await (await navegador.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  const envios: { url: string; cuerpo: Pedido['cuerpo']; contestar(r?: Respuesta): Promise<void> }[] = []
  await p.route('**/*', async (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root, .main { height: 100%; }</style><div id="root"></div>`
      })
    if (pathname.endsWith('/send'))
      return void envios.push({
        url: pathname,
        cuerpo: r.request().postDataJSON(),
        contestar: (x = { json: { ok: true } }) => (x === 'cortar' ? r.abort() : r.fulfill(x))
      })
    if (pathname.endsWith('/historial')) return r.fulfill({ json: { events } })
    if (/^\/api\/sessions\/\w+$/.test(pathname)) return r.fulfill({ json: { meta: {}, events } })
    if (etapas && pathname.endsWith('/etapas')) return r.fulfill({ json: etapas })
    if (pathname.startsWith('/api/upload')) return r.fulfill({ json: { path: '/subidas/foto.png' } })
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'sin servidor' } }) : r.abort()
  })
  await p.goto(`http://hermit.test/#${encodeURIComponent(JSON.stringify(extra))}`)
  const fallo = new Promise<never>((_, mal) => p.once('pageerror', mal))
  await p.addScriptTag({ content: js })
  await Promise.race([p.waitForSelector(CAMPO), fallo])
  return {
    p,
    envios,
    async enviado(n: number) {
      await assertPronto(() => envios.length >= n, `el envío ${n}`)
      return envios[n - 1]
    },
    campo: () => p.locator(CAMPO).innerText(),
    referencia: () => p.locator('.referencia-nombre').allInnerTexts(),
    poner: (r: object, id = 'uno') => p.evaluate(([id, r]) => (window as any).ponerReferencia(id, r), [id, r] as const),
    irA: (id: string) => p.evaluate((id) => (window as any).irA(id), id)
  }
}
const CAMPO = '.composer [role="textbox"]'
async function assertPronto(f: () => boolean | Promise<boolean>, que: string) {
  const fin = Date.now() + ESPERA
  while (!(await f())) {
    if (Date.now() > fin) assert.fail(`no llegó: ${que}`)
    await new Promise((r) => setTimeout(r, 10))
  }
}

for (const [caso, r] of [
  ['un 409', { status: 409, json: { error: 'El hilo se está cambiando de agente.' } }],
  ['la red caída', 'cortar']
] as [string, Respuesta][])
  test(`en el hilo, con ${caso} el texto y la referencia siguen; al reintentar salen y se van`, { skip }, async () => {
    const h = await abrir()
    await h.poner(TRAMO)
    await h.p.locator(CAMPO).fill('hazlo más corto')
    await h.p.keyboard.press('Enter')
    await (await h.enviado(1)).contestar(r)
    await h.p.locator('.composer .bad').waitFor()
    assert.equal(await h.campo(), 'hazlo más corto')
    assert.deepEqual(await h.referencia(), ['Tramo 0:01 – 0:04'])
    await h.p.locator(CAMPO).press('Enter')
    const dos = await h.enviado(2)
    assert.equal(dos.cuerpo.text, 'hazlo más corto')
    assert.deepEqual(dos.cuerpo.estudio?.elegido, TRAMO.elegido)
    await dos.contestar()
    await assertPronto(async () => !(await h.campo()).trim() && !(await h.referencia()).length, 'campo vacío')
    await h.p.context().close()
  })

test('lo que se escribe mientras viaja se queda, con el cursor donde estaba', { skip }, async () => {
  const h = await abrir()
  await h.p.locator(CAMPO).click()
  await h.p.keyboard.type('primero')
  await h.p.keyboard.press('Enter')
  const uno = await h.enviado(1)
  await h.p.keyboard.type(' segundo')
  await uno.contestar()
  await assertPronto(async () => (await h.campo()).trim() === 'segundo', 'solo lo nuevo')
  await h.p.keyboard.type('!')
  assert.equal((await h.campo()).trim(), 'segundo!')
  await h.p.keyboard.press('Enter')
  const dos = await h.enviado(2)
  assert.equal(dos.cuerpo.text, 'segundo!')
  await dos.contestar()
  await h.p.context().close()
})

test('si lo mandado se retoca mientras viaja, no se borra nada', { skip }, async () => {
  const h = await abrir()
  await h.p.locator(CAMPO).click()
  await h.p.keyboard.type('primero')
  await h.p.keyboard.press('Enter')
  const uno = await h.enviado(1)
  await h.p.keyboard.press('Home')
  await h.p.keyboard.type('Lo ')
  await uno.contestar()
  await h.p.waitForFunction(() => !(document.querySelector('.composer .send') as HTMLButtonElement).disabled)
  assert.equal(await h.campo(), 'Lo primero')
  await h.p.context().close()
})

test('al cambiar de hilo mientras viaja, el borrador del otro no se toca y el que salió no vuelve', {
  skip
}, async () => {
  const h = await abrir()
  await h.irA('dos')
  await h.p.getByText('Hilo dos').first().waitFor()
  await h.p.locator(CAMPO).fill('borrador del dos')
  await h.irA('uno')
  await assertPronto(async () => (await h.campo()).trim() === '', 'el campo del uno')
  await h.p.locator(CAMPO).fill('mensaje del uno')
  await h.p.keyboard.press('Enter')
  const uno = await h.enviado(1)
  assert.equal(uno.url, '/api/sessions/uno/send')
  await h.irA('dos')
  await assertPronto(async () => (await h.campo()) === 'borrador del dos', 'el borrador del dos')
  const contestado = h.p.waitForResponse('**/uno/send')
  await uno.contestar()
  await (await contestado).finished()
  assert.equal(await h.campo(), 'borrador del dos')
  await h.irA('uno')
  await assertPronto(async () => (await h.campo()).trim() === '', 'el campo del uno, vacío')
  await h.p.context().close()
})

test('si falla con el hilo ya cambiado, se avisa y al volver está todo', { skip }, async () => {
  const h = await abrir()
  await h.poner(TRAMO)
  await h.p.locator(CAMPO).fill('mensaje del uno')
  await h.p.keyboard.press('Enter')
  const uno = await h.enviado(1)
  await h.irA('dos')
  await h.p.getByText('Hilo dos').first().waitFor()
  await uno.contestar({ status: 409, json: { error: 'El hilo está ocupado.' } })
  await h.p.getByText('No salió tu mensaje: «mensaje del uno»').waitFor()
  await h.irA('uno')
  await assertPronto(async () => (await h.campo()) === 'mensaje del uno', 'el texto')
  assert.deepEqual(await h.referencia(), ['Tramo 0:01 – 0:04'])
  await h.p.context().close()
})

test('las sugerencias: dos clics mandan una, y su referencia vuelve si falla', { skip }, async () => {
  const h = await abrir()
  await h.poner(TRAMO)
  await h.p.evaluate(() => {
    const b = document.querySelector('.referencia-sugerencia') as HTMLButtonElement
    b.click()
    b.click()
  })
  const uno = await h.enviado(1)
  assert.equal(uno.cuerpo.text, 'Quita este tramo')
  await uno.contestar({ status: 409, json: { error: 'El hilo está ocupado.' } })
  await h.p.locator('.referencia .bad').waitFor()
  assert.equal(h.envios.length, 1)
  assert.deepEqual(await h.referencia(), ['Tramo 0:01 – 0:04'])
  await h.p.context().close()
})

test('lo que se adjunta mientras viaja se queda para el siguiente', { skip }, async () => {
  const h = await abrir()
  await h.p.locator(CAMPO).click()
  await h.p.keyboard.type('primero')
  await h.p.keyboard.press('Enter')
  const uno = await h.enviado(1)
  await h.p.locator('.composer input[type="file"]').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgo=', 'base64')
  })
  await h.p.locator('.composer .chip').waitFor()
  await uno.contestar()
  await assertPronto(async () => !(await h.campo()).includes('primero'), 'sin lo mandado')
  assert.equal(await h.p.locator('.composer .chip').count(), 1)
  await h.p.locator(CAMPO).press('Enter')
  const dos = await h.enviado(2)
  assert.deepEqual(dos.cuerpo.images, ['/subidas/foto.png'])
  assert.equal(`${dos.cuerpo.text}`.includes('primero'), false)
  await dos.contestar()
  await assertPronto(async () => !(await h.p.locator('.composer .chip').count()), 'sin el adjunto')
  await h.p.context().close()
})

test('el globo dice de qué hablaba; el de un mensaje de antes se ve como siempre', { skip }, async () => {
  const h = await abrir([
    { t: 'user', at: 1, text: 'hazlo más corto', estudio: CLIP },
    { t: 'user', at: 2, text: 'Sobre el video: la escena 3' }
  ])
  await h.p.getByText('Sobre el video: la escena 3').waitFor()
  assert.deepEqual(await h.p.locator('.user-de-que').allInnerTexts(), ['Clip esc-03 · 0:10'])
  await h.p.context().close()
})

/* ————— Copiar, editar y mandar otra vez (20.H2) ————— */

const FOTO = '/h/data/attachments/1-a.png'
const VIEJOS = [
  { t: 'user', at: 1, text: 'el primero\n\nCarpeta: /p/mango', images: [FOTO], estudio: CLIP },
  { t: 'turn_start', at: 1 },
  { t: 'text', id: 'a', delta: 'Hecho' },
  { t: 'turn_end', at: 2, ok: true },
  { t: 'user', at: 3, text: 'el segundo' },
  { t: 'turn_end', at: 4, ok: true }
]
const CON_CARPETA = { carpeta: 'mango' }
type Hilo = Awaited<ReturnType<typeof abrir>>
const pulsar = async (h: Hilo, n: number, nombre: string) => {
  const suyo = h.p.locator('.user-msg').nth(n)
  await suyo.hover()
  await suyo.getByRole('button', { name: nombre, exact: true }).click()
}
const fotos = (h: Hilo) => h.p.locator('.composer .thumb').count()
const guardado = (h: Hilo) => h.p.evaluate(() => JSON.parse(localStorage.getItem('respuesta:uno') ?? 'null'))

test('editar con el campo vacío lo pone como estaba, sin la carpeta, y sale como uno nuevo', { skip }, async () => {
  const h = await abrir(VIEJOS, CON_CARPETA)
  await pulsar(h, 0, 'Editar')
  assert.equal(await h.campo(), 'el primero')
  assert.equal(await fotos(h), 1)
  assert.equal(await h.p.locator('.composer-aparte').count(), 0)
  // El foco está en el campo, al final.
  await h.p.keyboard.type(' y más')
  await h.p.keyboard.press('Enter')
  const uno = await h.enviado(1)
  assert.equal(uno.cuerpo.text, 'el primero y más')
  assert.deepEqual(uno.cuerpo.images, [FOTO])
  await uno.contestar()
  await assertPronto(async () => !(await h.campo()).trim() && !(await fotos(h)), 'campo vacío')
  await h.p.context().close()
})

test('editar con algo escrito lo deja aparte: se recupera, también tras mandar o cambiar de hilo', {
  skip
}, async () => {
  const h = await abrir(VIEJOS, CON_CARPETA)
  await h.p.locator(CAMPO).fill('a medias')
  await pulsar(h, 1, 'Editar')
  assert.equal(await h.campo(), 'el segundo')
  const aparte = h.p.locator('.composer-aparte')
  assert.match(await aparte.innerText(), /^Lo que escribías: a medias\s*Recuperarlo$/)
  // Editar otro sin tocar este no lo apila.
  await pulsar(h, 0, 'Editar')
  assert.equal(await h.campo(), 'el primero')
  assert.match(await aparte.innerText(), /a medias/)
  // Se manda el editado: el campo queda vacío, no con lo de antes, y un Enter de más no lo manda.
  await h.p.keyboard.press('Enter')
  await (await h.enviado(1)).contestar()
  await assertPronto(async () => !(await h.campo()).trim(), 'campo vacío')
  await h.p.keyboard.press('Enter')
  assert.equal(h.envios.length, 1)
  assert.equal((await guardado(h)).text, 'a medias')
  // Cambiar de hilo y volver: está en el campo.
  await h.irA('dos')
  await h.p.getByText('Hilo dos').first().waitFor()
  await h.irA('uno')
  await assertPronto(async () => (await h.campo()) === 'a medias', 'lo de antes')
  assert.equal(await aparte.count(), 0)
  await h.p.context().close()
})

test('recuperar no pierde lo que se cambió del mensaje: queda aparte en su lugar', { skip }, async () => {
  const h = await abrir(VIEJOS, CON_CARPETA)
  await h.p.locator(CAMPO).fill('a medias')
  await pulsar(h, 0, 'Editar')
  await h.p.keyboard.type(' retocado')
  const recuperar = h.p.getByRole('button', { name: 'Recuperarlo' })
  await recuperar.click()
  assert.equal(await h.campo(), 'a medias')
  assert.equal(await fotos(h), 0)
  assert.match(await h.p.locator('.composer-aparte').innerText(), /el primero retocado/)
  await recuperar.click()
  assert.equal(await h.campo(), 'el primero retocado')
  assert.equal(await fotos(h), 1)
  // Y se guarda todo: también al recargar.
  const d = await guardado(h)
  assert.deepEqual([d.text, d.aparte.text], ['el primero retocado', 'a medias'])
  await h.p.context().close()
})

test('editar mientras lo escrito viaja espera, y no guarda algo ya mandado', { skip }, async () => {
  const h = await abrir(VIEJOS)
  await h.p.locator(CAMPO).fill('nuevo')
  await h.p.keyboard.press('Enter')
  const uno = await h.enviado(1)
  await pulsar(h, 1, 'Editar')
  await h.p.getByText('Lo que escribiste se está mandando.').waitFor()
  assert.equal(await h.campo(), 'nuevo')
  await uno.contestar()
  await assertPronto(async () => !(await h.campo()).trim(), 'campo vacío')
  assert.equal(await h.p.locator('.composer-aparte').count(), 0)
  await h.p.context().close()
})

test('si se cambia de hilo mientras viaja el editado, al volver está lo que quedó aparte', { skip }, async () => {
  const h = await abrir(VIEJOS)
  await h.p.locator(CAMPO).fill('a medias')
  await pulsar(h, 1, 'Editar')
  await h.p.keyboard.press('Enter')
  const uno = await h.enviado(1)
  await h.irA('dos')
  await h.p.getByText('Hilo dos').first().waitFor()
  await uno.contestar()
  await assertPronto(async () => (await guardado(h))?.text === 'a medias', 'lo de antes, guardado')
  await h.irA('uno')
  await assertPronto(async () => (await h.campo()) === 'a medias', 'lo de antes')
  await h.p.context().close()
})

for (const running of [false, true])
  test(`mandar otra vez, con el agente ${running ? 'trabajando' : 'quieto'}: una vez, con sus imágenes y lo de ahora`, {
    skip
  }, async () => {
    const h = await abrir(VIEJOS, { ...CON_CARPETA, running })
    await h.p.locator(CAMPO).fill('a medias')
    await h.poner(TRAMO)
    const suyo = h.p.locator('.user-msg').first()
    await suyo.hover()
    await suyo.getByRole('button', { name: 'Mandar otra vez' }).dblclick()
    const uno = await h.enviado(1)
    assert.equal(uno.cuerpo.text, 'el primero')
    assert.deepEqual(uno.cuerpo.images, [FOTO])
    assert.deepEqual(uno.cuerpo.estudio?.elegido, TRAMO.elegido)
    await uno.contestar()
    const nuevo = { t: 'user', at: 9, text: 'el primero', images: [FOTO], ...(running && { entrega: 'entre-pasos' }) }
    await h.p.evaluate(([from, e]) => (window as any).eventos.llegan('uno', { from, events: [e] }), [
      VIEJOS.length,
      nuevo
    ] as const)
    await assertPronto(async () => (await h.p.locator('.user-msg').count()) === 3, 'el mensaje nuevo')
    assert.deepEqual(await h.p.locator('.user-marca').allInnerTexts(), running ? ['Lo leerá entre pasos'] : [])
    // Lo que se escribía y su referencia siguen, y el doble clic mandó uno.
    assert.equal(await h.campo(), 'a medias')
    assert.deepEqual(await h.referencia(), ['Tramo 0:01 – 0:04'])
    assert.equal(h.envios.length, 1)
    await h.p.context().close()
  })

test('si mandar otra vez falla, se dice en su mensaje y se puede repetir', { skip }, async () => {
  const h = await abrir(VIEJOS)
  await pulsar(h, 1, 'Mandar otra vez')
  await (await h.enviado(1)).contestar({ status: 409, json: { error: 'El hilo está ocupado.' } })
  await h.p.locator('.user-msg [role="alert"]', { hasText: 'El hilo está ocupado.' }).waitFor()
  await pulsar(h, 1, 'Mandar otra vez')
  await (await h.enviado(2)).contestar()
  await h.p.locator('.user-msg [role="alert"]').waitFor({ state: 'detached' })
  await h.p.context().close()
})

test('↑ también trae el primero sin la carpeta', { skip }, async () => {
  const h = await abrir(VIEJOS.slice(0, 4), CON_CARPETA)
  await h.p.locator(CAMPO).press('ArrowUp')
  assert.equal(await h.campo(), 'el primero')
  await h.p.context().close()
})

test('un video del lote que espera su turno, o una etapa que espera un archivo: solo copiar', { skip }, async () => {
  const etapas = {
    etapas: [
      { nombre: 'Voz', listo: 'voz.wav', fase: 'guion', hecha: false, espera: true, archivos: [] },
      { nombre: 'Montaje', listo: 'out/*.mp4', fase: 'video', hecha: false, archivos: [] }
    ],
    carpeta: 'mango',
    finales: []
  }
  for (const [extra, avance] of [[{ pendiente: true }], [CON_CARPETA, etapas]] as const) {
    const h = await abrir(VIEJOS, extra, avance)
    if (avance) await h.p.getByText('Falta un archivo').waitFor()
    const nombres = await h.p
      .locator('.msg-acciones button')
      .evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')))
    assert.deepEqual(nombres, ['Copiar', 'Copiar'])
    await h.p.context().close()
  }
})
