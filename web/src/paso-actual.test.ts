import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import type { AgentEvent } from '../../shared/types.ts'
import { buildTimeline } from './items.ts'
import { pasoActual } from './paso-actual.ts'
import { ESPERA } from './navegador-de-prueba.ts'

const USER: AgentEvent = { t: 'user', text: 'Haz el video', at: 1 }
const TURNO: AgentEvent = { t: 'turn_start', at: 1000 }
const tool = (id: string, name: string, input: unknown, mas: { parent?: string; at?: number } = {}): AgentEvent => ({
  t: 'tool',
  id,
  name,
  input,
  ...mas
})
const fin = (id: string, mas: object = {}): AgentEvent => ({ t: 'tool_update', id, done: true, output: 'ok', ...mas })
const texto = (delta: string, parent?: string): AgentEvent => ({ t: 'text', id: `t${parent ?? ''}`, delta, parent })
const paso = (...events: AgentEvent[]) => pasoActual(buildTimeline([USER, TURNO, ...events]))
const recorte = { accion: { tipo: 'trim', clipId: 'esc-03', hasta: 7.6 } }

test('el paso actual es la herramienta abierta, con su hora si se sabe', () => {
  assert.deepEqual(paso(tool('a', 'mcp__editor__timeline_acciones', recorte, { at: 5000 })), {
    hace: 'Recortando',
    que: 'esc-03',
    desde: 5000
  })
  assert.deepEqual(paso(tool('a', 'Read', { file_path: 'C:\\Users\\ana\\video\\guion.md' })), {
    hace: 'Leyendo',
    que: 'video/guion.md'
  })
})

test('con dos a la vez, la última que sigue abierta', () => {
  const dos = [tool('a', 'Read', { file_path: '/p/a.md' }), tool('b', 'Grep', { pattern: 'esc-01' })]
  assert.equal(paso(...dos).hace, 'Buscando')
  assert.equal(paso(...dos, fin('b')).hace, 'Leyendo')
  assert.equal(paso(...dos, fin('b'), fin('a')).hace, 'Pensando')
})

test('sin herramienta abierta, piensa o escribe; una que falló ya no es el paso', () => {
  assert.deepEqual(paso(), { hace: 'Pensando', que: '' })
  assert.equal(paso({ t: 'thinking', id: 'p', delta: 'hmm' }).hace, 'Pensando')
  assert.equal(paso(texto('Voy')).hace, 'Escribiendo')
  assert.equal(paso(texto('Voy'), tool('a', 'Bash', { command: 'ls' }), fin('a', { error: true })).hace, 'Pensando')
  assert.equal(paso(tool('a', 'Bash', { command: 'ls' }), { t: 'tool_update', id: 'a', error: true }).hace, 'Pensando')
  // Lo del turno de antes no cuenta, tampoco lo que quedó escrito.
  assert.equal(paso(texto('Listo'), { t: 'turn_end', at: 2, ok: true }).hace, 'Pensando')
  assert.equal(paso({ t: 'arranque', nombre: 'Antigravity', desde: 1, dura: 60_000 }).hace, 'Arrancando')
})

const agente = (id: string, description: string, parent?: string) =>
  tool(id, 'Agent', { description, prompt: 'p' }, { parent })

test('dentro de un subagente que el agente espera, lo suyo y de quién es', () => {
  const lanza = agente('s', 'Guionista')
  assert.deepEqual(paso(lanza), { hace: 'Esperando al subagente', que: 'Guionista' })
  assert.deepEqual(paso(lanza, tool('h', 'Write', { file_path: '/p/v/guion.md' }, { parent: 's', at: 9 })), {
    hace: 'Escribiendo',
    que: 'v/guion.md',
    desde: 9,
    subagente: 'Guionista'
  })
  // Uno lanzado por otro.
  const nieto = [lanza, agente('n', 'Fuentes', 's'), tool('h', 'WebSearch', { query: 'marte' }, { parent: 'n' })]
  assert.deepEqual(paso(...nieto), { hace: 'Buscando en la web', que: 'marte', subagente: 'Fuentes' })
  // Un mensaje tuyo a mitad no cambia lo que hace.
  assert.equal(paso(...nieto, { t: 'user', text: 'y rápido', at: 3 }).subagente, 'Fuentes')
})

test('lo de un subagente que va por su cuenta no es el paso del agente', () => {
  const fondo = [
    agente('s', 'Guionista'),
    { t: 'subagent', id: 's', status: 'running', at: 2 } as AgentEvent,
    fin('s'),
    tool('h', 'Bash', { command: 'ls' }, { parent: 's' })
  ]
  assert.deepEqual(paso(...fondo), { hace: 'Pensando', que: '' })
  assert.equal(paso(...fondo, texto('Mientras, sigo')).hace, 'Escribiendo')
  // Codex deja abierta la fila del suyo y sigue hablando.
  assert.equal(paso(agente('s', 'escenas'), texto('Mientras, sigo')).hace, 'Escribiendo')
  assert.equal(
    paso(agente('s', 'escenas'), texto('Espero'), tool('w', 'Agent', { tool: 'wait', prompt: null })).hace,
    'Esperando a sus subagentes'
  )
})

test('la lista de lo que cambió en la carpeta va en el fin de su turno, y no toca ni las demás filas ni el paso', () => {
  const cambios: AgentEvent = { t: 'cambios', turno: 2, lista: [{ ruta: 'clips/esc-01.mp4', que: 'creado' }] }
  const antes: AgentEvent[] = [USER, TURNO, tool('a', 'Read', { file_path: '/p/v/a.md' }), fin('a')]
  const acaba: AgentEvent = { t: 'turn_end', at: 2, ok: true }
  const sin = buildTimeline([...antes, acaba])
  const con = buildTimeline([...antes, acaba, cambios])
  assert.deepEqual(con.slice(0, -1), sin.slice(0, -1))
  assert.deepEqual(con.at(-1), { ...sin.at(-1), cambios, escenas: [] })
  // Llega tarde, con el turno siguiente ya en marcha.
  const sigue = [acaba, USER, TURNO, tool('b', 'Grep', { pattern: 'x' })]
  assert.equal(paso(...antes.slice(2), ...sigue, cambios).hace, 'Buscando')
})

test('un comando se dice sin enseñarlo: lo que el agente dice que hace, o el archivo que corre', () => {
  const con = (input: object) => paso(tool('a', 'Bash', input))
  assert.equal(con({ command: 'python x/unir.py --todo', description: 'Une los clips' }).que, 'Une los clips')
  assert.equal(con({ command: 'python "C:\\skills\\video-base\\scripts\\unir.py" --todo' }).que, 'unir.py')
  assert.deepEqual(con({ command: 'ls -la | grep x' }), { hace: 'Ejecutando un comando', que: '' })
  // Los agentes que hablan ACP repiten el comando como descripción.
  assert.equal(con({ command: 'ls -la', description: 'ls -la' }).que, '')
})

/* ————— En Chromium: qué se dibuja ————— */

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (x) => x && existsSync(x)
)
const skip = CHROME ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
/** Cuenta qué componentes se dibujan de verdad en cada pasada de React, como sus herramientas de desarrollo. */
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
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Timeline } from './Timeline'
import { eventos } from './eventos'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
const FONDO = []
function Pagina() {
  const [etapa, setEtapa] = useState('Etapa 3 de 6')
  const [n, setN] = useState(0)
  Object.assign(window, { setEtapa, otraVez: () => flushSync(() => setN(n + 1)), eventos })
  return <Timeline running background={FONDO} sessionId="uno" etapa={etapa} />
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

const AHORA = 1_790_000_000_000
async function abrir(events: AgentEvent[], ancho = 420): Promise<Page> {
  const p = await (await navegador.newContext({ viewport: { width: ancho, height: 600 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root { height: 100%; } #root { display: flex; flex-direction: column; }</style><div id="root"></div>`
      })
    return pathname.endsWith('/historial') ? r.fulfill({ json: { events } }) : r.abort()
  })
  await p.clock.install({ time: AHORA })
  await p.clock.pauseAt(AHORA + 1000)
  await p.addInitScript(CONTADOR)
  await p.goto('http://hermit.test/')
  await p.addScriptTag({ content: js })
  await p.locator('.paso-actual').waitFor()
  return p
}
/** Lo que se dibuja al hacer algo, cuando la página ya dice `espera`. */
async function dibujos(p: Page, hacer: () => Promise<unknown>, espera: string) {
  await p.evaluate(() => void ((window as any).dibujos = {}))
  await hacer()
  await p.locator('.timeline', { hasText: espera }).waitFor()
  return p.evaluate(() => (window as any).dibujos as Record<string, number>)
}

const largo: AgentEvent[] = [{ t: 'user', text: 'Haz el video', at: AHORA }]
largo.push({ t: 'turn_start', at: AHORA - 60_000 })
for (let i = 0; i < 30; i++)
  largo.push(
    texto(`Nota ${i}.`),
    tool(`h${i}`, 'Bash', { command: `echo ${i}`, description: `Paso ${i}` }),
    fin(`h${i}`)
  )
for (const [i, e] of largo.entries()) if (e.t === 'text') e.id = `nota${i}`

test('el reloj avanza cada segundo y solo dibuja su línea', { skip }, async () => {
  const p = await abrir([...largo, tool('x', 'mcp__editor__timeline_acciones', recorte, { at: AHORA - 7000 })])
  const linea = p.locator('.paso-actual')
  assert.equal(await linea.innerText(), 'Recortando esc-03\n8 s\nEtapa 3 de 6\n1 min 1 s en total')
  for (const [s, total] of [
    [9, '1 min 2 s'],
    [10, '1 min 3 s']
  ]) {
    const d = await dibujos(p, () => p.clock.runFor(1000), `${total} en total`)
    assert.deepEqual(d, { PasoActual: 1 })
    assert.match(await linea.innerText(), new RegExp(`^Recortando esc-03\n${s} s\n`))
  }
  await p.context().close()
})

test('lo que escribe el agente no dibuja la línea ni las filas hechas; otro dibujo del estudio, nada', {
  skip
}, async () => {
  const p = await abrir([...largo, { t: 'text', id: 'z', delta: 'Voy' }])
  const llega = (delta: string, from: number) =>
    p.evaluate(
      ([delta, from]) => (window as any).eventos.llegan('uno', { from, events: [{ t: 'text', id: 'z', delta }] }),
      [delta, from] as const
    )
  const n = largo.length + 1
  // Con una de las hechas a la vista: que no se dibuje no es porque no está.
  await p.locator('.pasos-cabeza').last().click()
  await p.locator('.tool').waitFor()
  const d = await dibujos(p, () => llega(' despacio', n), 'Voy despacio')
  assert.equal(d.Row, 1)
  assert.equal(d.PasoActual, undefined)
  assert.equal(d.Tool, undefined)
  // El estudio se vuelve a dibujar porque cambió su carpeta, y la etapa sigue siendo la misma.
  const otra = await p.evaluate(() => {
    const w = window as any
    w.dibujos = {}
    w.otraVez()
    return w.dibujos
  })
  assert.deepEqual(otra, { Pagina: 1 })
  const cambia = await dibujos(p, () => p.evaluate(() => (window as any).setEtapa('Etapa 4 de 6')), 'Etapa 4 de 6')
  assert.equal(cambia.PasoActual, 1)
  assert.equal(cambia.Row, undefined)
  assert.equal(cambia.Tool, undefined)
  await p.context().close()
})

test('en el chat del estudio se lee el paso entero, y la etapa y el total van debajo', { skip }, async () => {
  const p = await abrir([...largo, agente('s', 'Guionista de la segunda parte del video')], 380)
  await p.evaluate(() => document.fonts.ready)
  const mide = () =>
    p.evaluate(() => {
      const que = document.querySelector('.paso-que')!
      const [arriba, abajo] = [...document.querySelectorAll('.paso-grupo')].map((e) => e.getBoundingClientRect())
      return {
        cortado: que.scrollWidth > que.clientWidth,
        debajo: abajo.top >= arriba.bottom - 1,
        alto: document.querySelector('.paso-actual')!.getBoundingClientRect().height,
        verbo: document.querySelector('.paso-que b')!.getBoundingClientRect().right <= que.getBoundingClientRect().right
      }
    })
  const llega = (from: number, ...events: AgentEvent[]) =>
    p.evaluate(([from, events]) => (window as any).eventos.llegan('uno', { from, events }), [from, events] as const)
  const n = largo.length + 1
  // Dentro de un subagente con un nombre largo, lo que se corta es su nombre: lo que hace se ve.
  await llega(n, tool('h', 'Write', { file_path: '/p/cuadros/guion-de-la-escena-tres.md' }, { parent: 's' }))
  await p.getByText('Escribiendo').waitFor()
  const dentro = await mide()
  assert.equal(dentro.verbo, true)
  await llega(n + 1, fin('h'), fin('s'), tool('x', 'mcp__editor__timeline_acciones', recorte, { at: AHORA - 599_000 }))
  await p.getByText('Recortando').waitFor()
  assert.deepEqual(await mide(), { cortado: false, debajo: true, alto: dentro.alto, verbo: true })
  await p.context().close()
})

test('no se sale del chat: en uno ancho cabe en una línea, y en uno angosto, en dos', { skip }, async () => {
  const input = {
    command: 'x',
    description: `Une los clips del video con su voz, su música y sus subtítulos ${'y más '.repeat(20)}`
  }
  for (const [ancho, tope] of [
    [900, 26],
    [380, 44]
  ]) {
    const p = await abrir([...largo, tool('x', 'Bash', input, { at: AHORA - 599_000 })], ancho)
    const m = await p.locator('.paso-actual').evaluate((el) => ({
      alto: el.getBoundingClientRect().height,
      sobra: el.scrollWidth - el.clientWidth,
      giro: getComputedStyle(el.querySelector('.spinner')!).animationTimingFunction
    }))
    assert.ok(m.alto < tope, `con ${ancho} px mide ${m.alto} px de alto`)
    assert.ok(m.sobra <= 0, `con ${ancho} px se sale ${m.sobra} px`)
    assert.match(m.giro, /^steps\(/)
    await p.context().close()
  }
})
