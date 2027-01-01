import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Locator, Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import type { AgentEvent, Avance } from '../../shared/types.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * El chat sin ratón y sin verlo (Spec 20.I): cada control tiene nombre, todo se hace con el teclado, el foco no se pierde
 * cuando se va lo que lo tenía, un aviso dice cuándo empieza y acaba el agente (y nada lee el texto a trozos), y lo que se
 * lee contrasta con su fondo. El hilo entero, en Chromium y con un servidor de mentira, como `estudio-renders.test.ts`.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (x) => x && existsSync(x)
)
const skip = CHROME ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
const fuente = (f: string) => readFileSync(join(import.meta.dirname, f), 'utf8')

const PAGINA = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { SessionView } from './AppSesion'
import { eventos } from './eventos'
${[...fuente('main.tsx').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
const { card, session: abre } = window.caso
const MODELOS = [{ id: 'claude', label: 'Claude', efforts: ['low', 'high'], defaultEffort: 'high' }]
function Pagina() {
  const [session, setSession] = useState(abre)
  Object.assign(window, { cambiar: (c) => setSession((s) => ({ ...s, ...c })), eventos })
  return <SessionView id="uno" session={session} card={card} models={MODELOS} />
}
eventos.conexion(true)
eventos.abrir('uno', () => true)
createRoot(document.getElementById('root')).render(<Pagina />)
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
  css = r.outputFiles.find(hoja)?.text ?? ''
  js = r.outputFiles.find((f) => !hoja(f))?.text ?? ''
})
after(() => navegador?.close())

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)
const tool = (id: string, name: string, input: object, mas: object = {}): AgentEvent =>
  ({ t: 'tool', id, name, input, ...mas }) as AgentEvent
const hecho = (id: string, mas: object = {}): AgentEvent =>
  ({ t: 'tool_update', id, done: true, output: 'listo', ...mas }) as AgentEvent
/** Un hilo con todo lo que el chat sabe enseñar. */
const COMPLETO: AgentEvent[] = [
  { t: 'user', text: 'Haz el video', images: ['/d/data/attachments/1-a.png', '/d/data/attachments/2-b.png'], at: 1 },
  { t: 'turn_start', at: 2 },
  { t: 'thinking', id: 'p', delta: 'Lo voy a pensar.' },
  tool('t1', 'Bash', { command: 'ls' }),
  hecho('t1'),
  tool('t2', 'Read', { file_path: '/p/foto.png' }),
  hecho('t2', { error: true, output: 'no se pudo leer' }),
  tool('t3', 'Write', { file_path: '/p/portada.png' }),
  hecho('t3'),
  tool('s1', 'Agent', { description: 'Busca faros', prompt: 'Busca fotos de faros. '.repeat(40) }),
  { t: 'text', id: 'x', delta: 'Vi tres faros.', parent: 's1' },
  hecho('s1'),
  tool('s2', 'Agent', { description: 'Busca barcos', prompt: 'Busca barcos' }),
  hecho('s2'),
  {
    t: 'text',
    id: 'r',
    delta:
      'Mira `/home/ana/videos/faro.mp4` y ![el faro](/p/faro.png)\n\n```\nnpm run x\n```\n\n¿Lo exporto?\n<opciones>\nSí\nNo\n</opciones>'
  },
  { t: 'turn_end', at: 9, ok: true, ms: 7 } as AgentEvent
]

type EtapaVista = Avance['etapas'][number]
const etapa = (nombre: string, fase: EtapaVista['fase'], hecha: boolean): EtapaVista => ({
  nombre,
  fase,
  listo: `${nombre}.md`,
  hecha,
  archivos: fase === 'guion' ? [{ ruta: 'lamina.png', t: 1 }] : []
})
/** `editor`: el agente va por la fase Video, y el chat se abre encima del Editor. Si no, al lado del guion. */
async function abrir(caso: { editor?: boolean; events?: AgentEvent[]; trabaja?: boolean; ancho?: number } = {}) {
  const avance = {
    carpeta: '/p',
    etapas: [etapa('Guion', 'guion', !!caso.editor), etapa('Clips', 'video', false)],
    monitor: { renders: [] }
  }
  const clips = [1, 2, 3].map((i) => ({
    nombre: `esc-0${i}`,
    ruta: `/p/${i}.mp4`,
    duracion: 4,
    mtime: 1,
    audio: true
  }))
  const card = { id: 'c', title: 'Clips', description: '', cwd: '/p', produce: 'video', etapas: avance.etapas }
  const meta = { id: 'uno', cardId: 'c', title: 'Mi video', model: 'claude', cwd: '/p', createdAt: 1, updatedAt: 1 }
  const session = { ...meta, running: !!caso.trabaja, effort: 'high' }
  const mandados: string[] = []
  let paradas = 0
  const p = await (await navegador.newContext({ viewport: { width: caso.ancho ?? 1280, height: 800 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    const pide = (fin: string) => pathname.endsWith(fin)
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html lang="es"><meta charset="utf-8"><style>${css} html, body, #root { height: 100%; }</style><div id="root"></div><script>window.caso = ${JSON.stringify({ card, session })}</script>`
      })
    if (pide('/historial')) return r.fulfill({ json: { events: caso.events ?? COMPLETO } })
    if (pide('/etapas')) return r.fulfill({ json: avance })
    if (pide('/api/recortes'))
      return r.fulfill({
        json: { proyecto: '/p', modo: 'clips', clips, estado: { estado: 'listo' }, huella: 'h1' }
      })
    if (pide('/send')) mandados.push(r.request().postDataJSON().text)
    if (pide('/stop')) paradas++
    if (pide('/send') || pide('/stop')) return r.fulfill({ json: {} })
    if (/attachments|imagen$|archivo$|\.png$/.test(pathname)) return r.fulfill({ contentType: 'image/png', body: PNG })
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'no está' } }) : r.abort()
  })
  await p.addInitScript(() => {
    ;(globalThis as any).__name = (f: unknown) => f
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => void ((window as any).copiado = t) }
    })
  })
  await p.goto('http://hermit.test/')
  await p.addScriptTag({ content: js })
  await p.locator('.fase.vista').waitFor()
  const chat = p.locator('.estudio-chat')
  const campo = chat.locator('[role="textbox"]')
  await chat.locator('.user-msg').first().waitFor({ state: 'attached' })
  if (caso.editor) {
    await p.locator('.pista-escenas .clip').nth(2).waitFor()
    await p.locator('.estudio-toggle-chat[aria-expanded]').click()
  }
  await campo.waitFor()
  const llega = (...events: AgentEvent[]) =>
    p.evaluate((events) => {
      const { eventos } = window as any
      eventos.llegan('uno', { from: eventos.lista('uno').length, events })
    }, events)
  const cambiar = (c: object) => p.evaluate((c) => (window as any).cambiar(c), c)
  return { p, chat, campo, llega, cambiar, mandados, paradas: () => paradas }
}
const cerrar = (p: Page) => p.context().close()
/** Espera a que el foco esté ahí: se mueve al dibujar, no al pulsar. */
const conFoco = async (l: Locator) => {
  const e = await l.elementHandle()
  await l.page().waitForFunction((e) => e === document.activeElement, e)
}
/** Tab hasta llegar, sin tocar el ratón. Falla si se da la vuelta sin encontrarlo. */
async function tabHasta(l: Locator, tecla = 'Tab') {
  const e = await l.elementHandle()
  for (let i = 0; i < 200; i++) {
    if (await l.page().evaluate((e) => e === document.activeElement, e)) return
    await l.page().keyboard.press(tecla)
  }
  assert.fail(`no se llega con ${tecla} a ${l}`)
}

test('en los archivos del chat no quedan símbolos que hagan de icono', () => {
  // El «✓» de «Anthropic ✓» se lee dentro de un texto, y los «·» separan palabras.
  const simbolos = /[›‹▸▾▴◂↑↓←→↖↗■□●○◔✎⌕◍✦◈◉◷⊕×✕\u2716⋯]|›_/
  const mal: string[] = []
  for (const f of ['Timeline', 'FilaHerramienta', 'Subagentes', 'Images', 'Composer', 'MensajeUsuario', 'PasoActual'])
    fuente(`${f}.tsx`)
      .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
      .split('\n')
      .forEach((l, i) => simbolos.test(l.replace(/\/\/ .*/, '')) && mal.push(`${f}.tsx:${i + 1} ${l.trim()}`))
  assert.deepEqual(mal, [])
})

/** Abre todo lo plegado del chat, para mirar cada control. */
async function desplegar(p: Page) {
  for (const s of ['.pasos-cabeza', '.sub-grupo > .sub-fila', '.tool-row', '.thinking-row']) {
    const n = await p.locator(s).count()
    for (let i = 0; i < n; i++) {
      const b = p.locator(s).nth(i)
      if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click()
    }
  }
}

test('cada control del chat tiene nombre, aunque el globo de ayuda se lleve su título', { skip }, async () => {
  const { p, campo, llega, cambiar } = await abrir()
  await desplegar(p)
  const sinNombre = async () => {
    await p.evaluate(() => {
      // Lo mismo que hace `Tooltip.tsx` al pasar por encima.
      for (const e of document.querySelectorAll('.estudio-chat [title]')) e.removeAttribute('title')
    })
    const cdp = await p.context().newCDPSession(p)
    const { nodes } = await cdp.send('Accessibility.getFullAXTree')
    const mal: string[] = []
    for (const n of nodes) {
      if (n.ignored || !n.backendDOMNodeId || n.name?.value) continue
      if (
        !/^(button|link|textbox|separator|log|listbox|option|dialog|img|image|Audio|Video)$/i.test(n.role?.value ?? '')
      )
        continue
      const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: n.backendDOMNodeId })
      const { result } = await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId,
        functionDeclaration:
          'function () { return this.closest?.(".estudio-chat, .estudio-separador-resizer") ? this.outerHTML.slice(0, 90) : "" }',
        returnByValue: true
      })
      if (result.value) mal.push(`${n.role?.value}: ${result.value}`)
    }
    return mal
  }
  assert.deepEqual(await sinNombre(), [])
  // Y con el agente trabajando y algo escrito: los botones de enviar y de parar.
  await llega({ t: 'turn_start', at: 20 })
  await cambiar({ running: true })
  await campo.click()
  await p.keyboard.type('otra cosa')
  assert.deepEqual(await sinNombre(), [])
  const chat = p.locator('.estudio-chat')
  for (const nombre of ['Enviar', 'Detener', 'Adjuntar archivos', 'Adjuntar de Mis imágenes'])
    assert.equal(await chat.getByRole('button', { name: nombre, exact: true }).count(), 1, nombre)
  assert.equal(await chat.getByRole('textbox', { name: 'Mensaje para el agente' }).count(), 1)
  // El modelo y el esfuerzo dicen qué son y cuál está elegido.
  assert.equal(await chat.getByRole('button', { name: 'Modelo: Claude' }).count(), 1)
  assert.equal(await chat.getByRole('button', { name: 'Esfuerzo: high' }).count(), 1)
  // Una fila que falló lo dice con palabras, no solo con el color de su punto.
  assert.equal(await chat.getByRole('button', { name: /una imagen.*Falló/ }).count(), 1)
  await cerrar(p)
})

test('con el teclado: escribir, mandar y parar, sin perder el foco', { skip }, async () => {
  const { p, chat, campo, llega, cambiar, mandados, paradas } = await abrir()
  await p.locator('.estudio-toggle-chat[aria-expanded]').focus()
  await tabHasta(campo)
  await p.keyboard.type('hazlo mas corto')
  // Con el botón, y no con Enter: al mandar se apaga, y el foco vuelve al campo.
  await tabHasta(chat.getByRole('button', { name: 'Enviar', exact: true }))
  await p.keyboard.press('Space')
  await conFoco(campo)
  await p.waitForFunction(() => !document.querySelector('.estudio-chat [role="textbox"]')!.textContent)
  assert.deepEqual(mandados, ['hazlo mas corto'])
  await llega({ t: 'user', text: 'hazlo mas corto', at: 20 }, { t: 'turn_start', at: 21 })
  await cambiar({ running: true })
  await tabHasta(chat.getByRole('button', { name: 'Detener', exact: true }))
  // Se espera desde antes de apretar: la respuesta puede llegar enseguida.
  await Promise.all([p.waitForResponse((r) => r.url().endsWith('/stop')), p.keyboard.press('Enter')])
  assert.equal(paradas(), 1)
  await llega({ t: 'turn_end', at: 22, ok: false, error: 'lo detuviste' })
  await cambiar({ running: false })
  await conFoco(campo)
  await cerrar(p)
})

test('Enter apretado en el campo manda una vez, no cada repetición', { skip }, async () => {
  const { p, campo, mandados } = await abrir()
  await campo.focus()
  await p.keyboard.type('hola')
  const enter = (repeat: boolean) =>
    campo.evaluate(
      (e, repeat) =>
        e.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, repeat, bubbles: true, cancelable: true })
        ),
      repeat
    )
  // `false`: la tecla es del chat, y no baja de línea.
  assert.equal(await enter(true), false)
  await p.keyboard.type('x')
  await enter(false)
  await p.waitForFunction(() => !document.querySelector('.estudio-chat [role="textbox"]')!.textContent)
  // Si el repetido hubiera mandado, habría salido antes un «hola».
  assert.deepEqual(mandados, ['holax'])
  await cerrar(p)
})

test('con el teclado: copiar, editar, recuperar, responder y abrir una fila', { skip }, async () => {
  const { p, chat, campo, mandados } = await abrir()
  await campo.focus()
  await p.keyboard.type('lo que escribia')
  await tabHasta(chat.locator('.user-msg').getByRole('button', { name: 'Editar' }), 'Shift+Tab')
  await p.keyboard.press('Shift+Tab')
  await p.keyboard.press('Enter')
  await p.waitForFunction(() => (window as any).copiado === 'Haz el video')
  await p.keyboard.press('Tab')
  await p.keyboard.press('Enter')
  await conFoco(campo)
  assert.equal(await campo.innerText(), 'Haz el video')
  await tabHasta(chat.getByRole('button', { name: 'Recuperarlo' }), 'Shift+Tab')
  await p.keyboard.press('Enter')
  await conFoco(campo)
  assert.equal(await campo.innerText(), 'lo que escribia')
  // Una fila de herramienta, dentro del trabajo plegado.
  await tabHasta(chat.locator('.pasos-cabeza'), 'Shift+Tab')
  await p.keyboard.press('Enter')
  const fila = chat.locator('.tool-row').first()
  await tabHasta(fila)
  assert.equal(await fila.getAttribute('aria-expanded'), 'false')
  await p.keyboard.press('Enter')
  await chat.locator('.tool-body').waitFor()
  assert.equal(await fila.getAttribute('aria-expanded'), 'true')
  // Al responder se apagan los botones: el foco se queda en la conversación.
  await tabHasta(chat.locator('.respuestas button').first())
  await p.keyboard.press('Enter')
  await conFoco(chat.getByRole('log'))
  assert.deepEqual(mandados, ['Sí'])
  await cerrar(p)
})

test('con el teclado: ir al final, ver lo anterior y abrir un subagente y volver a su fila', { skip }, async () => {
  const largo = Array.from({ length: 80 }, (_, i): AgentEvent[] => [
    { t: 'user', text: `Mensaje ${i}`, at: 100 + i * 3 },
    { t: 'turn_start', at: 101 + i * 3 },
    { t: 'text', id: `m${i}`, delta: `Respuesta ${i}` },
    { t: 'turn_end', at: 102 + i * 3, ok: true } as AgentEvent
  ]).flat()
  const { p, chat, campo } = await abrir({ events: [...largo.slice(0, 200), ...COMPLETO] })
  const log = chat.getByRole('log')
  await campo.focus()
  await tabHasta(chat.locator('.pasos-cabeza').last(), 'Shift+Tab')
  await p.keyboard.press('Enter')
  const grupo = chat.locator('.sub-grupo > .sub-fila')
  await tabHasta(grupo)
  await p.keyboard.press('Enter')
  const barcos = chat.locator('.sub-lista .sub-fila').nth(1)
  await tabHasta(barcos)
  await p.keyboard.press('Enter')
  await conFoco(log)
  await tabHasta(chat.getByRole('button', { name: 'Volver al hilo' }))
  await p.keyboard.press('Enter')
  await conFoco(barcos)
  // Se sube a leer con el teclado: el botón para volver al final sale, y al usarlo se va sin llevarse el foco.
  await tabHasta(log, 'Shift+Tab')
  await p.keyboard.press('Home')
  const final = chat.getByRole('button', { name: /^Ir al final/ })
  await final.waitFor()
  await p.waitForFunction(() => document.querySelector('.timeline')!.scrollTop === 0)
  const antes = chat.getByRole('button', { name: 'Ver mensajes anteriores' })
  while (await antes.count()) {
    await antes.focus()
    const n = await chat.locator('.user-msg').count()
    await p.keyboard.press('Enter')
    await p.waitForFunction((n) => document.querySelectorAll('.estudio-chat .user-msg').length > n, n)
  }
  await conFoco(log)
  await final.focus()
  await p.keyboard.press('Enter')
  await final.waitFor({ state: 'detached' })
  await conFoco(log)
  await cerrar(p)
})

test('si se pliega la fila que tenía el foco, el foco se queda en la conversación', { skip }, async () => {
  const { p, chat, llega, cambiar } = await abrir({
    trabaja: true,
    events: [
      { t: 'user', text: 'Haz el video', at: 1 },
      { t: 'turn_start', at: 2 },
      { t: 'text', id: 'a', delta: 'Empiezo.' },
      tool('t1', 'Bash', { command: 'ls' }),
      hecho('t1'),
      { t: 'text', id: 'b', delta: 'Sigo.' },
      tool('t2', 'Bash', { command: 'pwd' }),
      hecho('t2')
    ]
  })
  const cabeza = chat.locator('.pasos-cabeza').last()
  await chat.locator('[role="textbox"]').focus()
  await tabHasta(cabeza, 'Shift+Tab')
  await llega({ t: 'text', id: 'c', delta: 'Listo.' }, { t: 'turn_end', at: 9, ok: true })
  await cambiar({ running: false })
  await conFoco(chat.getByRole('log'))
  await cerrar(p)
})

test('una imagen se amplía con el teclado; Escape la cierra, y ni cierra el chat ni para al agente', {
  skip
}, async () => {
  const { p, chat, campo, llega, cambiar, paradas } = await abrir({ editor: true })
  await llega({ t: 'turn_start', at: 20 })
  await cambiar({ running: true })
  await desplegar(p)
  await campo.focus()
  const clips = await p.locator('.pista-escenas .clip').count()
  for (const quien of [
    chat.locator('.user-msg .thumb button').nth(1),
    chat.locator('.md img').first(),
    chat.locator('.tool-previa-medio').first(),
    chat.locator('.tool-mirada').first()
  ]) {
    await quien.waitFor()
    await quien.focus()
    await p.keyboard.press('Enter')
    const dialogo = p.getByRole('dialog', { name: 'Imagen ampliada' })
    await dialogo.locator('img').waitFor()
    assert.ok(await dialogo.evaluate((d) => d.contains(document.activeElement)), 'el foco entra')
    await p.keyboard.press('Delete')
    await p.keyboard.press('Escape')
    await dialogo.waitFor({ state: 'detached' })
    await conFoco(quien)
    assert.equal(await chat.isVisible(), true)
  }
  assert.equal(paradas(), 0)
  assert.equal(await p.getByText('Esc otra vez para parar').count(), 0)
  assert.equal(await p.locator('.pista-escenas .clip').count(), clips)
  await cerrar(p)
})

test('la imagen de una etapa se cierra con Escape y devuelve el foco', { skip }, async () => {
  const { p } = await abrir()
  const imagen = p.locator('.etapa-img')
  await imagen.focus()
  await p.keyboard.press('Enter')
  const dialogo = p.getByRole('dialog', { name: 'Imagen ampliada' })
  await dialogo.waitFor()
  await p.keyboard.press('Escape')
  await dialogo.waitFor({ state: 'detached' })
  await conFoco(imagen)
  // Con el ratón, como siempre: el clic en la imagen no la cierra; fuera de ella, sí.
  await imagen.click()
  await dialogo.locator('img').click()
  assert.equal(await dialogo.count(), 1)
  await p.mouse.click(20, 400)
  await dialogo.waitFor({ state: 'detached' })
  await cerrar(p)
})

test('una ruta de la respuesta se abre con el teclado', { skip }, async () => {
  const { p, chat, campo } = await abrir()
  await campo.focus()
  await tabHasta(chat.getByRole('button', { name: 'Abrir /home/ana/videos/faro.mp4' }), 'Shift+Tab')
  const pide = p.waitForRequest((r) => r.url().endsWith('/api/open'))
  await p.keyboard.press('Enter')
  assert.deepEqual((await pide).postDataJSON(), { path: '/home/ana/videos/faro.mp4' })
  await cerrar(p)
})

test('el separador se mueve con el teclado hasta sus límites, al lado y en los dos lados del Editor', {
  skip
}, async () => {
  for (const editor of [false, true]) {
    const { p, chat } = await abrir({ editor, ancho: 1100 })
    const separador = p.getByRole('separator', { name: 'Ancho del chat' })
    const valor = async (n: string) => Number(await separador.getAttribute(n))
    const ancho = async () => Math.round((await chat.boundingBox())!.width)
    const editorAntes = await p.locator('.estudio > .linea').boundingBox()
    for (const lado of editor ? ['derecha', 'izquierda'] : ['derecha']) {
      if (lado === 'izquierda') await p.getByLabel('Pasar el chat a la izquierda').click()
      await chat.locator('[role="textbox"]').focus()
      await tabHasta(separador, 'Shift+Tab')
      const [min, max] = [await valor('aria-valuemin'), await valor('aria-valuemax')]
      assert.deepEqual([min, max], [320, 620])
      const [ensancha, estrecha] = lado === 'derecha' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft']
      await p.keyboard.press('Home')
      assert.deepEqual([await ancho(), await valor('aria-valuenow')], [min, min])
      await p.keyboard.press(estrecha)
      assert.equal(await ancho(), min, 'no baja de su mínimo')
      await p.keyboard.press(ensancha)
      const paso = (await ancho()) - min
      await p.keyboard.press(`Shift+${ensancha}`)
      assert.ok(paso > 0 && (await ancho()) - min - paso > paso, 'con Mayús, un paso más grande')
      await p.keyboard.press('End')
      assert.deepEqual([await ancho(), await valor('aria-valuenow')], [max, max])
      await p.keyboard.press(`Shift+${ensancha}`)
      assert.equal(await ancho(), max, 'no pasa de su máximo')
      assert.equal(await p.evaluate(() => localStorage.getItem('hermit-estudio-chat-ancho')), String(max))
      if (!editor) continue
      // Con el foco en él, ninguna tecla es del Editor.
      const reloj = await p.locator('.transporte-reloj').textContent()
      for (const t of ['Delete', 'Backspace', 'Space', 's', 'Control+b', 'Control+d']) await p.keyboard.press(t)
      assert.equal(await p.locator('.pista-escenas .clip').count(), 3)
      assert.equal(await p.locator('.monitor-play').count(), 1, 'sigue en pausa')
      assert.equal(await p.locator('.transporte-reloj').textContent(), reloj)
      assert.deepEqual(await p.locator('.estudio > .linea').boundingBox(), editorAntes)
    }
    await cerrar(p)
  }
})

test('arrastrar el separador no le quita el foco a quien escribe', { skip }, async () => {
  const { p, chat, campo } = await abrir()
  await campo.focus()
  const antes = (await chat.boundingBox())!.width
  const b = (await p.locator('.estudio-separador-resizer').boundingBox())!
  await p.mouse.move(b.x + 4, b.y + 200)
  await p.mouse.down()
  await p.mouse.move(b.x - 60, b.y + 200, { steps: 3 })
  await p.mouse.up()
  assert.ok((await chat.boundingBox())!.width > antes)
  await conFoco(campo)
  await cerrar(p)
})

/** Los avisos que dice el lector: lo que se añade a una zona viva que no está apagada. */
const oirAvisos = (p: Page) =>
  p.evaluate(() => {
    const w = window as any
    w.dichos = []
    new MutationObserver((ms) => {
      for (const m of ms) {
        const e = m.target instanceof Element ? m.target : m.target.parentElement
        const zona = e?.closest('[aria-live], [role="status"], [role="alert"], [role="log"]')
        const viva = zona?.getAttribute('aria-live') ?? (zona ? 'polite' : 'off')
        if (viva === 'off' || (m.type === 'childList' && !m.addedNodes.length)) continue
        w.dichos.push(zona!.textContent)
      }
    }).observe(document.body, { childList: true, characterData: true, subtree: true })
  })
const dichos = (p: Page) => p.evaluate(() => (window as any).dichos as string[])

test('una respuesta escrita a trozos da dos avisos: cuando empieza y cuando acaba', { skip }, async () => {
  const { p, chat, llega, cambiar } = await abrir()
  await oirAvisos(p)
  await llega({ t: 'user', text: 'Otra', at: 20 }, { t: 'turn_start', at: 21 })
  await cambiar({ running: true })
  await p.waitForFunction(() => (window as any).dichos.length === 1)
  await p.evaluate(async () => {
    const { eventos } = window as any
    for (let i = 1; i <= 60; i++) {
      eventos.llegan('uno', {
        from: eventos.lista('uno').length,
        events: [{ t: 'text', id: 'z', delta: `trozo${i} ` }]
      })
      await new Promise(requestAnimationFrame)
    }
  })
  await chat.locator('.md', { hasText: 'trozo60' }).waitFor()
  await llega({ t: 'turn_end', at: 22, ok: true })
  await cambiar({ running: false })
  await p.waitForFunction(() => (window as any).dichos.length > 1)
  assert.deepEqual(await dichos(p), ['El agente empezó a trabajar.', 'El agente terminó.'])
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollHeight - innerHeight),
    0,
    'el aviso no alarga la página'
  )
  await cerrar(p)
})

test('el aviso dice si falló, si lo detuviste o si pregunta algo, también con el chat cerrado', { skip }, async () => {
  const { p, chat, llega } = await abrir()
  await p.locator('.estudio-toggle-chat[aria-expanded]').click()
  await chat.waitFor({ state: 'hidden' })
  await oirAvisos(p)
  const turno = async (at: number, fin: object, texto = 'Ya.') => {
    const n = (await dichos(p)).length
    await llega({ t: 'turn_start', at })
    await p.waitForFunction((n) => (window as any).dichos.length === n + 1, n)
    await llega({ t: 'text', id: `q${at}`, delta: texto }, { t: 'turn_end', at: at + 1, ...fin } as AgentEvent)
    await p.waitForFunction((n) => (window as any).dichos.length === n + 2, n)
    return (await dichos(p)).at(-1)
  }
  assert.equal(
    await turno(30, { ok: true }, '¿Lo exporto?\n<opciones>\nSí\nNo\n</opciones>'),
    'El agente terminó y espera tu respuesta.'
  )
  assert.equal(await turno(40, { ok: false, error: 'lo detuviste' }), 'Detuviste al agente.')
  assert.equal(await turno(50, { ok: false, caida: true }), 'El agente no pudo terminar: Se cortó a mitad del trabajo.')
  // Contestar no lo repite, y abrir un hilo no cuenta lo de antes.
  const n = (await dichos(p)).length
  await llega({ t: 'user', text: 'Sí', at: 60 })
  await chat.locator('.user-msg', { hasText: 'Sí' }).waitFor({ state: 'attached' })
  assert.equal((await dichos(p)).length, n)
  await cerrar(p)
  const otro = await abrir()
  assert.equal(await otro.p.getByText('El agente terminó').count(), 0)
  await cerrar(otro.p)
})

test('los textos del chat se leen a 4,5:1 y sus iconos y el foco se ven a 3:1', { skip }, async () => {
  const { p, chat, campo, llega, cambiar } = await abrir()
  await desplegar(p)
  await llega({ t: 'turn_end', at: 12, ok: false, error: 'raro' })
  const medir = () =>
    p.evaluate(() => {
      const lienzo = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
      const pinta = (color: string, alfa: number) => {
        lienzo.globalAlpha = alfa
        lienzo.fillStyle = color
        lienzo.fillRect(0, 0, 1, 1)
      }
      const luz = () => {
        const [r, g, b] = [...lienzo.getImageData(0, 0, 1, 1).data].map((n) => {
          const c = n / 255
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const contraste = (e: Element, color: string) => {
        const padres: Element[] = []
        for (let x: Element | null = e; x; x = x.parentElement) padres.unshift(x)
        let alfa = 1
        for (const x of padres) {
          const s = getComputedStyle(x)
          alfa *= Number(s.opacity)
          pinta(s.backgroundColor, alfa)
        }
        const fondo = luz()
        pinta(color, alfa)
        const encima = luz()
        return (Math.max(fondo, encima) + 0.05) / (Math.min(fondo, encima) + 0.05)
      }
      // Los iconos son de trazo; las marcas de los agentes, rellenas, con su color en cada trazo.
      const tinta = (s: Element) => {
        const { stroke, fill } = getComputedStyle(s.querySelector('path') ?? s)
        return stroke === 'none' ? fill : stroke
      }
      const mal = new Set<string>()
      const raiz = document.querySelector('.estudio-chat')!
      const anotar = (que: string, e: Element, n: number, minimo: number) => {
        if (n < minimo) mal.add(`${que} ${e.closest('[class]')!.getAttribute('class')}: ${n.toFixed(2)}`)
      }
      // Lo apagado no cuenta, ni lo que solo se ve al pasar el ratón (se mide en `alcance.test.ts`).
      const fuera = (e: Element) =>
        !!e.closest(':disabled, .msg-acciones, .msg-copiar, .solo-lector, .logo') || !e.getClientRects().length
      const textos = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT)
      for (let t = textos.nextNode(); t; t = textos.nextNode()) {
        const e = t.parentElement!
        if (t.textContent!.trim() && !fuera(e)) anotar('texto', e, contraste(e, getComputedStyle(e).color), 4.5)
      }
      for (const s of raiz.querySelectorAll('svg'))
        if (!fuera(s)) anotar('icono', s.parentElement!, contraste(s, tinta(s)), 3)
      return [...mal]
    })
  assert.deepEqual(await medir(), [])
  await llega({ t: 'turn_start', at: 20 })
  await cambiar({ running: true })
  await campo.focus()
  await p.keyboard.type('algo')
  assert.deepEqual(await medir(), [])
  await p.addStyleTag({ content: '* { transition: none !important }' })
  // El foco: un contorno de la paleta en cada parada del chat y en el separador.
  const sinFoco = new Set<string>()
  await tabHasta(chat.getByRole('log'), 'Shift+Tab')
  await p.keyboard.press('Shift+Tab')
  for (let i = 0; i < 60; i++) {
    const visto = await p.evaluate(() => {
      const e = document.activeElement!
      if (!e.closest('.estudio-chat, .estudio-separador-resizer')) return 'fin'
      // El del campo lo lleva su caja.
      const s = getComputedStyle(e.matches('.field') ? e.closest('.composer')! : e)
      const color = e.matches('.field') ? s.borderColor : s.outlineStyle === 'none' ? 'transparent' : s.outlineColor
      const lienzo = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!
      const luz = (...capas: string[]) => {
        for (const c of capas) (lienzo.fillStyle = c), lienzo.fillRect(0, 0, 1, 1)
        const [r, g, b] = [...lienzo.getImageData(0, 0, 1, 1).data].map((n) => {
          const c = n / 255
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const panel = getComputedStyle(document.querySelector('.estudio-chat')!).backgroundColor
      const [a, b] = [luz(panel), luz(panel, color)]
      const n = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      return n < 3 ? `${e.getAttribute('class') ?? e.tagName}: ${n.toFixed(2)}` : ''
    })
    if (visto === 'fin') break
    if (visto) sinFoco.add(visto)
    await p.keyboard.press('Tab')
  }
  assert.deepEqual([...sinFoco], [])
  await cerrar(p)
})
