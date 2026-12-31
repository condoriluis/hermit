import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import type { AgentEvent } from '../../shared/types.ts'
import { alFinal, cuantosNuevos, textoIrAlFinal, ultimoVisto } from './ir-al-final.ts'
import { buildTimeline } from './items.ts'
import { ESPERA } from './navegador-de-prueba.ts'

const de = (text: string, mas: object = {}): AgentEvent => ({ t: 'user', text, at: 1, ...mas })
const texto = (id: string, delta: string, parent?: string): AgentEvent => ({ t: 'text', id, delta, parent })
const paso = (id: string): AgentEvent => ({ t: 'tool', id, name: 'Bash', input: { command: 'ls' } })
const empieza: AgentEvent = { t: 'turn_start', at: 1 }
const acaba: AgentEvent = { t: 'turn_end', at: 2, ok: true }

test('el chat está al final a menos de 80 px', () => {
  const a = (scrollTop: number) => alFinal({ scrollHeight: 1000, clientHeight: 400, scrollTop })
  assert.deepEqual([a(600), a(521), a(520), a(0)], [true, true, false, false])
})

test('cuenta mensajes, no trozos ni pasos, y los de un subagente solo con él abierto', () => {
  const antes = [de('haz'), empieza, texto('a', 'Voy')]
  const visto = ultimoVisto(buildTimeline(antes))
  const n = (...mas: AgentEvent[]) => cuantosNuevos(buildTimeline([...antes, ...mas]), visto)
  assert.equal(n(), 0)
  assert.equal(n(texto('a', ' ya'), texto('a', ' mismo')), 0)
  assert.equal(n(paso('p'), { t: 'thinking', id: 'q', delta: 'mmm' }, texto('b', '\n')), 0)
  assert.equal(n(texto('b', 'Uno'), texto('b', ' más'), paso('p'), texto('c', 'Dos'), acaba, de('y ahora')), 3)
  assert.equal(n(texto('s', 'De un subagente', 'sub')), 0)
  const suya = buildTimeline([texto('s', 'uno', 'x'), texto('r', 'dos', 'x')])
  assert.equal(cuantosNuevos(suya, 'text:s', true), 1)
  // Sin ningún mensaje al subir, todos son nuevos; si el que se vio ya no está, no se inventa.
  assert.equal(cuantosNuevos(buildTimeline(antes), undefined), 2)
  assert.equal(cuantosNuevos(buildTimeline(antes), 'text:otro'), 0)
})

test('lo que dice el botón', () => {
  assert.deepEqual([0, 1, 2].map(textoIrAlFinal), ['Ir al final', 'Ir al final · 1 nuevo', 'Ir al final · 2 nuevos'])
})

/* ————— En Chromium, el chat de verdad ————— */

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (x) => x && existsSync(x)
)
const skip = CHROME ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
/** Cuenta qué componentes se dibujan de verdad en cada pasada de React, como en `paso-actual.test.ts`. */
const CONTADOR = `
window.dibujos = {}
const mirar = (f, antes) => {
  if (typeof f.type === 'function' && f.tag !== 3 && (!antes || f.flags & 1)) {
    const n = f.type.name || '?'
    window.dibujos[n] = (window.dibujos[n] ?? 0) + 1
  }
  if (antes && f.child === antes.child) return
  for (let h = f.child; h; h = h.sibling) if (h !== h.alternate) mirar(h, antes ? h.alternate : null)
}
window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
  supportsFiber: true, checkDCE() {}, inject: () => 1, onCommitFiberUnmount() {},
  onCommitFiberRoot: (_, raiz) => mirar(raiz.current, raiz.current.alternate)
}`
const PAGINA = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ToastContainer } from './Toast'
import { Timeline } from './Timeline'
import { eventos } from './eventos'
import { mandar } from './mandar'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
const FONDO = []
const acciones = { editar() {}, reenviar: async () => {} }
const leer = location.hash.includes('leer')
Object.assign(window, { eventos, mandar })
eventos.conexion(true)
eventos.abrir('uno', () => true)
function Pagina() {
  const [sub, setSub] = useState(null)
  return <><Timeline running background={FONDO} sessionId="uno" acciones={leer ? undefined : acciones}
    subagente={sub ?? undefined} onSubagente={setSub} /><ToastContainer /></>
}
createRoot(document.getElementById('root')).render(<Pagina />)
`
const LETRA = join(import.meta.dirname, '../../skills/video-base/assets/fonts/variable/inter-latin.woff2')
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
      keepNames: true,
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

async function abrir(events: AgentEvent[], { ancho = 420, como = '' } = {}): Promise<Page> {
  const p = await (await navegador.newContext({ viewport: { width: ancho, height: 600 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root { height: 100%; } #root { display: flex; flex-direction: column; }</style><div id="root"></div>`
      })
    if (pathname.endsWith('/send')) return r.fulfill({ json: { ok: true } })
    if (pathname.endsWith('/historial')) return r.fulfill({ json: { events } })
    // La letra de la app, no la de cada computadora: lo que cabe depende de ella.
    return pathname.endsWith('/inter-latin.woff2') ? r.fulfill({ path: LETRA }) : r.abort()
  })
  // tsx envuelve con `__name` las funciones con nombre, también las que se mandan a la página.
  await p.addInitScript('globalThis.__name = (f) => f')
  await p.addInitScript(CONTADOR)
  // Un portapapeles de mentira: el de verdad pide permiso y es de toda la computadora.
  await p.addInitScript(() => {
    const w = window as any
    w.copiado = []
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => (w.sinPermiso ? Promise.reject(new Error('no')) : w.copiado.push(t)) }
    })
  })
  await p.goto(`http://hermit.test/#${como}`)
  const letra = await p.evaluate(() => document.fonts.load('400 14px Inter', 'Añadir').then((f) => f.length))
  assert.ok(letra, 'la letra de la app no cargó')
  await p.addScriptTag({ content: js })
  await p.locator('.user-msg').first().waitFor()
  return p
}
const llega = (p: Page, from: number, ...events: AgentEvent[]) =>
  p.evaluate(([from, events]) => (window as any).eventos.llegan('uno', { from, events }), [from, events] as const)
/** Dos cuadros: el desplazamiento avisa en el siguiente. */
const pintado = (p: Page) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const subir = async (p: Page, top: number) => {
  await p.locator('.timeline').evaluate((el, top) => (el.scrollTop = top), top)
  await boton(p).waitFor()
}
const boton = (p: Page) => p.locator('.ir-al-final button')
/** Cuánto falta para el final, y dónde está en la ventana una fila. */
const falta = (p: Page) =>
  p.locator('.timeline').evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight))
const altura = (p: Page, t: string) => p.getByText(t, { exact: true }).evaluate((e) => e.getBoundingClientRect().top)

const turnos = (n: number): AgentEvent[] =>
  Array.from({ length: n }, (_, i): AgentEvent[] => [
    de(`Pedido ${i}`),
    empieza,
    texto(`r${i}`, `Respuesta ${i}`),
    acaba
  ]).flat()

test('con la vista arriba, 50 trozos no la mueven ni dibujan lo de arriba; el botón cuenta y se va al final', {
  skip
}, async () => {
  const antes = [...turnos(12), de('El último'), empieza, texto('z', 'Voy')]
  const p = await abrir(antes)
  assert.equal(await falta(p), 0)
  assert.equal(await boton(p).count(), 0)
  await subir(p, 200)
  assert.equal(await boton(p).innerText(), 'Ir al final')
  const donde = await altura(p, 'Pedido 5')
  await p.evaluate(() => void ((window as any).dibujos = {}))
  for (let i = 0; i < 50; i++) await llega(p, antes.length + i, texto('z', `\n\nTrozo ${i}`))
  await p.getByText('Trozo 49', { exact: true }).waitFor()
  const d = await p.evaluate(() => (window as any).dibujos as Record<string, number>)
  assert.equal(d.Row, d.Timeline, 'cada trozo dibuja solo la fila que crece')
  assert.equal(d.AccionesMensaje, undefined)
  assert.equal(await altura(p, 'Pedido 5'), donde)
  assert.equal(await boton(p).innerText(), 'Ir al final')

  await llega(
    p,
    antes.length + 50,
    paso('a'),
    texto('y', 'Otro mensaje'),
    texto('y', ' que crece'),
    texto('x', 'Y otro')
  )
  await p.getByText('Ir al final · 2 nuevos').waitFor()
  assert.equal(await altura(p, 'Pedido 5'), donde)
  await boton(p).click()
  await boton(p).waitFor({ state: 'detached' })
  assert.equal(await falta(p), 0)
  // De vuelta al final, sigue pegado abajo.
  await llega(p, antes.length + 54, texto('x', '\n\nuna línea más'.repeat(20)))
  await pintado(p)
  assert.equal(await falta(p), 0)
  await p.context().close()
})

test('en un hilo largo, lo primero que se ve no se quita mientras se lee', { skip }, async () => {
  const antes = [...turnos(40), de('El último'), empieza]
  const p = await abrir(antes)
  const primera = await p.locator('.user-msg .bubble').first().innerText()
  await subir(p, 0)
  const donde = await altura(p, primera)
  for (let i = 0; i < 6; i++) await llega(p, antes.length + i, texto(`n${i}`, `Nuevo ${i}`))
  await p.getByText('Ir al final · 6 nuevos').waitFor()
  await pintado(p)
  assert.equal(await altura(p, primera), donde)
  // Bajar a mano también lo quita, sin saltos.
  await p.locator('.timeline').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await boton(p).waitFor({ state: 'detached' })
  assert.equal(await falta(p), 0)
  await p.context().close()
})

test('mandar un mensaje lleva al final; que llegue uno de otra ventana, no', { skip }, async () => {
  const antes = [...turnos(12), empieza]
  const p = await abrir(antes)
  await subir(p, 100)
  await llega(p, antes.length, de('De otra ventana'))
  await p.getByText('Ir al final · 1 nuevo').waitFor()
  await p.evaluate(() => (window as any).mandar('uno', { text: 'hola' }))
  await boton(p).waitFor({ state: 'detached' })
  await llega(p, antes.length + 1, de('hola'))
  await pintado(p)
  assert.equal(await falta(p), 0)
  await p.context().close()
})

test('con el teclado, el botón baja y el foco se queda en el chat', { skip }, async () => {
  const p = await abrir(turnos(12))
  await subir(p, 0)
  await boton(p).focus()
  await p.keyboard.press('Enter')
  await boton(p).waitFor({ state: 'detached' })
  assert.equal(await p.evaluate(() => document.activeElement?.className), 'timeline')
  await p.context().close()
})

test('al volver de un subagente, la vista y los nuevos siguen donde estaban', { skip }, async () => {
  const lanza: AgentEvent = {
    t: 'tool',
    id: 'sub',
    name: 'Agent',
    input: { description: 'Guionista', prompt: 'Escribe' }
  }
  const antes = [...turnos(12), de('haz'), empieza, lanza]
  const p = await abrir(antes)
  await subir(p, 0)
  await llega(p, antes.length, texto('n', 'Nuevo'))
  await p.getByText('Ir al final · 1 nuevo').waitFor()
  // Sin el ratón: Playwright bajaría el chat para pulsarla.
  await p.locator('.sub-fila').evaluate((e: HTMLElement) => e.click())
  await p.locator('.sub-barra').waitFor()
  assert.equal(await boton(p).count(), 0)
  await p.locator('.sub-volver').click()
  await p.getByText('Ir al final · 1 nuevo').waitFor()
  assert.equal(await p.locator('.timeline').evaluate((el) => el.scrollTop), 0)
  await p.context().close()
})

const nombres = (p: Page, donde: string) =>
  p.locator(`${donde} button`).evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')))
const se = (p: Page, donde: string) => p.locator(donde).evaluate((e) => getComputedStyle(e).opacity === '1')

test('los botones salen al pasar el ratón y con el teclado, sin mover ni tapar el texto', { skip }, async () => {
  for (const ancho of [320, 900]) {
    const p = await abrir([de('Hola'), empieza, texto('a', 'Una respuesta '.repeat(40)), acaba], { ancho })
    await p.mouse.move(1, 1)
    // Dentro del chat, no de la ventana: si el texto no cabe, Playwright lo desplaza para poner el ratón encima.
    const cajas = () =>
      p.evaluate(() => {
        const chat = document.querySelector('.timeline')!
        return [...document.querySelectorAll('.bubble, .assistant')].map((e) => {
          const { x, y, width, height } = e.getBoundingClientRect()
          return [x, y + chat.scrollTop, width, height]
        })
      })
    const antes = await cajas()
    for (const [mensaje, suyos] of [
      ['.user-msg', '.msg-acciones'],
      ['.assistant', '.msg-copiar']
    ]) {
      assert.equal(await se(p, suyos), false, `${suyos} quieto`)
      await p.locator(mensaje).hover()
      assert.equal(await se(p, suyos), true, `${suyos} con el ratón`)
      await p.mouse.move(1, 1)
      await p.locator(`${suyos} button`).first().focus()
      await p.keyboard.press('Shift+Tab')
      await p.keyboard.press('Tab')
      assert.equal(await se(p, suyos), true, `${suyos} con el teclado`)
      await p.evaluate(() => (document.activeElement as HTMLElement).blur())
    }
    assert.deepEqual(await cajas(), antes)
    assert.deepEqual(await nombres(p, '.msg-acciones'), ['Copiar', 'Editar', 'Mandar otra vez'])
    assert.deepEqual(await nombres(p, '.msg-copiar'), ['Copiar'])
    const tapa = await p.evaluate(() => {
      const letras = (sel: string) => {
        const r = document.createRange()
        r.selectNodeContents(document.querySelector(sel)!)
        return [...r.getClientRects()]
      }
      const cruza = (a: DOMRect, b: DOMRect) =>
        a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
      const tuyo = document.querySelector('.msg-acciones')!.getBoundingClientRect()
      const dibujo = document.querySelector('.msg-copiar .ico')!.getBoundingClientRect()
      const chat = document.querySelector('.timeline')!
      const texto = document.createRange()
      texto.selectNodeContents(document.querySelector('.bubble')!.lastChild!)
      return {
        tuyo: [...texto.getClientRects()].some((r) => cruza(r, tuyo)),
        suyo: letras('.md').some((r) => cruza(r, dibujo)),
        deLado: chat.scrollWidth > chat.clientWidth
      }
    })
    assert.deepEqual(tapa, { tuyo: false, suyo: false, deLado: false }, `con ${ancho} px`)
    await p.context().close()
  }
})

test('copiar da el texto como se escribió y lo dice; si el portapapeles falla, también', { skip }, async () => {
  const md = '**Listo**: mira `a.ts`\n\n- uno'
  const p = await abrir([
    de('Mira <b> y\n> una cita', { images: ['/a.png'] }),
    empieza,
    texto('a', `${md}\n\n¿Sigo?\n<opciones>\nSí\nNo\n</opciones>`)
  ])
  const copiar = async (mensaje: string) => {
    await p.locator(mensaje).hover()
    await p.locator(`${mensaje} button[aria-label="Copiar"]`).click()
  }
  await copiar('.user-msg')
  await p.locator('.user-msg [role="status"]', { hasText: 'Copiado' }).waitFor()
  assert.equal(await p.locator('.user-msg [aria-label="Copiar"]').getAttribute('title'), 'Copiado')
  await copiar('.assistant')
  await p.locator('.assistant [role="status"]', { hasText: 'Copiado' }).waitFor()
  assert.deepEqual(await p.evaluate(() => (window as any).copiado), [
    'Mira <b> y\n> una cita',
    `${md}\n\n¿Sigo?\n\n- Sí\n- No`
  ])
  await p.evaluate(() => void ((window as any).sinPermiso = true))
  await p.locator('.user-msg [role="status"]', { hasText: 'Copiado' }).waitFor({ state: 'detached' })
  await copiar('.user-msg')
  await p.getByText('No se pudo copiar').waitFor()
  assert.equal(await p.locator('.user-msg [role="status"]').innerText(), '')
  await p.context().close()
})

test('un hilo que no se puede contestar solo se copia', { skip }, async () => {
  const p = await abrir([de('Hola'), de('', { images: ['/a.png'] }), empieza, texto('a', 'Dime')], { como: 'leer' })
  assert.deepEqual(await nombres(p, '.msg-acciones'), ['Copiar'])
  assert.deepEqual(await nombres(p, '.msg-copiar'), ['Copiar'])
  await p.context().close()
})
