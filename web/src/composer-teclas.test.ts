import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before, type TestContext } from 'node:test'
import { build } from 'esbuild'
import { type Browser, chromium, type Page } from 'playwright-core'
import { startAcp } from '../../server/acp.ts'
import type { Adaptador, AgentOptions, AgentRun } from '../../server/agent.ts'
import { ponerIdioma } from '../../shared/idioma.ts'
import { chromiumDelSistema } from '../../server/chromium.ts'
import { Sessions } from '../../server/sessions.ts'
import type { AgentEvent, Entrega, SessionMeta } from '../../shared/types.ts'
import { type Campo, marcas, queHace, sinCarpeta, type Tecla, TEXTO_MARCA, ultimoMensaje } from './composer-teclas.ts'
import { buildTimeline } from './items.ts'

const tecla = (key: string, mas: Partial<Tecla> = {}): Tecla => ({
  key,
  keyCode: 0,
  isComposing: false,
  repeat: false,
  shiftKey: false,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...mas
})
const campo = (mas: Partial<Campo> = {}): Campo => ({
  vacio: false,
  trabaja: true,
  encima: false,
  avisado: false,
  ...mas
})

test('Enter manda, Mayús+Enter baja de línea y a mitad de una composición no hace nada', () => {
  assert.equal(queHace(tecla('Enter'), campo()), 'mandar')
  assert.equal(queHace(tecla('Enter', { shiftKey: true }), campo()), 'nada')
  assert.equal(queHace(tecla('Enter', { isComposing: true }), campo()), 'igual')
  // Safari: la composición ya acabó, y la tecla llega con el código 229.
  assert.equal(queHace(tecla('Enter', { keyCode: 229 }), campo()), 'igual')
})

test('Escape avisa y el segundo para; apretado, con otra cosa abierta o sin nada que parar, no', () => {
  assert.equal(queHace(tecla('Escape'), campo()), 'avisar')
  assert.equal(queHace(tecla('Escape'), campo({ avisado: true })), 'parar')
  for (const avisado of [false, true]) {
    assert.equal(queHace(tecla('Escape', { repeat: true }), campo({ avisado })), 'igual')
    assert.equal(queHace(tecla('Escape', { isComposing: true }), campo({ avisado })), 'igual')
    assert.equal(queHace(tecla('Escape', { ctrlKey: true }), campo({ avisado })), 'nada')
    assert.equal(queHace(tecla('Escape'), campo({ avisado, encima: true })), 'nada')
    assert.equal(queHace(tecla('Escape'), campo({ avisado, trabaja: false })), 'nada')
  }
  assert.equal(queHace(tecla('a'), campo({ avisado: true })), 'nada')
})

test('↑ trae el último mensaje solo con el campo vacío', () => {
  assert.equal(queHace(tecla('ArrowUp'), campo({ vacio: true })), 'traer')
  assert.equal(queHace(tecla('ArrowUp'), campo()), 'nada')
  assert.equal(queHace(tecla('ArrowUp', { shiftKey: true }), campo({ vacio: true })), 'nada')
})

const de = (text: string, mas: object = {}): AgentEvent => ({ t: 'user', text, at: 1, ...mas })

test('el último mensaje vuelve con sus imágenes y sin lo que había delante entonces', () => {
  assert.equal(ultimoMensaje(undefined), undefined)
  assert.equal(ultimoMensaje([{ t: 'turn_start', at: 1 }]), undefined)
  const estudio = { vista: 'video' }
  assert.deepEqual(ultimoMensaje([de('uno'), de('dos', { images: ['/a.png'], estudio }), { t: 'info', text: 'x' }]), {
    text: 'dos',
    images: ['/a.png']
  })
})

test('el primer mensaje vuelve sin la línea de la carpeta que le puso Hermit, y nada más', () => {
  const hilo = { cwd: '/trabajo/clips', carpeta: 'mango' }
  const linea = '\n\nCarpeta: /trabajo/clips/mango'
  assert.equal(sinCarpeta(`Hazlo\n\nFormato: vertical${linea}`, hilo), 'Hazlo\n\nFormato: vertical')
  assert.equal(sinCarpeta('Carpeta: /trabajo/clips/mango', hilo), '')
  const windows = { cwd: 'C:\\t\\clips', carpeta: 'mango' }
  assert.equal(sinCarpeta('Hazlo\n\nCarpeta: C:\\t\\clips\\mango', windows), 'Hazlo')
  // El hilo cambió luego de carpeta, o es de los que guardaban solo el nombre.
  assert.equal(sinCarpeta(`Hazlo${linea}`, { ...hilo, carpeta: 'otra' }), 'Hazlo')
  assert.equal(sinCarpeta('Hazlo\n\nCarpeta: mango', hilo), 'Hazlo')
  const lote = { cwd: '/trabajo/clips', lote: { carpeta: 'l-1' } as SessionMeta['lote'] }
  const deLote = 'Enlace: https://x.test\n\nLote: video 1 de 3. Carpeta: /trabajo/clips/l-1'
  assert.equal(sinCarpeta(deLote, lote), 'Enlace: https://x.test')
  // Lo que escribió el usuario se queda: otra carpeta, a mitad del texto, o en un hilo sin carpeta propia.
  for (const [t, h] of [
    ['Usa esto\n\nCarpeta: /fotos/mango', { ...hilo, carpeta: 'otra' }],
    ['Carpeta: /trabajo/clips/mango\n\nhazlo', hilo],
    [`Hazlo${linea}`, { cwd: '/trabajo/clips' }]
  ] as const)
    assert.equal(sinCarpeta(t, h), t)
})

test('solo se limpia el primero del hilo', () => {
  const limpiar = (t: string) => t.toUpperCase()
  assert.equal(ultimoMensaje([empieza, de('uno')], limpiar)?.text, 'UNO')
  assert.equal(ultimoMensaje([de('uno'), de('dos')], limpiar)?.text, 'dos')
})

const texto = (id: string, parent?: string): AgentEvent => ({ t: 'text', id, delta: 'x', parent })
const paso = (id: string, parent?: string): AgentEvent => ({ t: 'tool', id, name: 'Bash', input: {}, parent })
const hecho = (id: string): AgentEvent => ({ t: 'tool_update', id, done: true })
const empieza: AgentEvent = { t: 'turn_start', at: 1 }
const acaba: AgentEvent = { t: 'turn_end', at: 2, ok: true }
const quedan = (...events: AgentEvent[]) => [...marcas(events)].map(([k, v]) => `${k} ${v}`)

test('la marca de «entre pasos» se va cuando el agente sigue tras acabar un paso, o con el turno', () => {
  const antes = [de('haz'), empieza, paso('a'), de('otro', { entrega: 'entre-pasos' })]
  assert.deepEqual(quedan(...antes), ['u3 entre-pasos'])
  assert.deepEqual(quedan(...antes, hecho('a')), ['u3 entre-pasos'])
  assert.deepEqual(quedan(...antes, hecho('a'), texto('t')), [])
  assert.deepEqual(quedan(...antes, hecho('a'), paso('b')), [])
  assert.deepEqual(quedan(...antes, acaba), [])
  // Lo que ya estaba escribiendo no cuenta, ni un paso que acaba con otro en marcha, ni lo de un subagente.
  assert.deepEqual(quedan(...antes, texto('t')), ['u3 entre-pasos'])
  assert.deepEqual(quedan(...antes, paso('b'), hecho('a'), texto('t')), ['u3 entre-pasos'])
  assert.deepEqual(quedan(...antes, hecho('a'), texto('s', 'sub'), paso('c', 'sub')), ['u3 entre-pasos'])
})

test('la de «en cola» se va cuando su agente la saca, de una en una, y no antes', () => {
  const cola = { entrega: 'al-acabar' }
  const antes = [de('haz'), empieza, paso('a'), de('uno', cola), de('dos', cola), hecho('a'), texto('t')]
  assert.deepEqual(quedan(...antes), ['u3 al-acabar', 'u4 al-acabar'])
  assert.deepEqual(quedan(...antes, { t: 'leido' }), ['u4 al-acabar'])
  assert.deepEqual(quedan(...antes, { t: 'leido' }, { t: 'leido' }), [])
  assert.deepEqual(quedan(...antes, acaba), [])
  assert.deepEqual(quedan(de('uno', { entrega: 'enviado' }), hecho('a'), texto('t')), ['u0 enviado'])
})

test('un mensaje de antes, o el que abre un turno, no lleva marca', () => {
  assert.deepEqual(quedan(de('haz'), empieza, paso('a'), de('otro')), [])
})

test('un adaptador sin su valor no compila', () => {
  const run: AgentRun = { send() {}, steer() {}, async interrupt() {}, close() {} }
  // @ts-expect-error falta `entrega`; lo comprueba `npm run typecheck`
  const sin: Adaptador = run
  assert.equal(sin.entrega, undefined)
})

/** Un hilo con un agente de mentira que entrega así. */
function hilo(t: TestContext, entrega?: Entrega) {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-marcas-'))
  const nada = () => {}
  const events: AgentEvent[] = []
  let opts!: AgentOptions
  const s = new Sessions(
    dir,
    (_, __, e) => events.push(...e),
    nada,
    nada,
    nada,
    (o) => ((opts = o), { send: nada, steer: nada, async interrupt() {}, close: nada, entrega })
  )
  // Windows no suelta la carpeta hasta que el agente acaba de salir.
  t.after(() => (s.closeAll(), rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })))
  const { id } = s.create({ cardId: 'x', title: 'x', model: 'codex:x', cwd: dir })
  const suyas = () => events.flatMap((e) => (e.t === 'user' ? [e.entrega] : []))
  return { s, id, suyas, acaba: () => opts.onEvent({ t: 'turn_end', at: Date.now(), ok: true }) }
}

test('el servidor apunta lo que dice el agente, solo en lo que llega a mitad del turno', (t) => {
  for (const entrega of Object.keys(TEXTO_MARCA) as Entrega[]) {
    const h = hilo(t, entrega)
    h.s.steer(h.id, 'abre')
    h.s.steer(h.id, 'a mitad')
    h.s.steer(h.id, '/algo de Claude')
    h.acaba()
    h.s.steer(h.id, 'abre otro')
    assert.deepEqual(h.suyas(), [undefined, entrega, entrega === 'al-acabar' ? entrega : 'enviado', undefined])
  }
  const h = hilo(t)
  h.s.steer(h.id, 'abre')
  h.s.steer(h.id, 'a mitad')
  assert.deepEqual(h.suyas(), [undefined, undefined])
})

/** Un agente ACP de mentira: contesta cada mensaje con un texto y acaba. */
const ACP = `
let resto = ''
const decir = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n')
process.stdin.on('data', (d) => {
  resto += d
  let i
  while ((i = resto.indexOf('\\n')) >= 0) {
    const m = JSON.parse(resto.slice(0, i))
    resto = resto.slice(i + 1)
    if (m.id === undefined) continue
    if (m.method === 'session/prompt') decir({ method: 'session/update', params: { sessionId: 's1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'contesto' } } } })
    decir({ id: m.id, result: m.method === 'session/new' ? { sessionId: 's1' } : { stopReason: 'end_turn' } })
  }
})
`

test('lo que Hermit guarda en cola se marca, y se lee de uno en uno y en su orden sin acabar el turno', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-cola-'))
  writeFileSync(join(dir, 'agente.mjs'), ACP)
  const events: AgentEvent[] = []
  const pasos: string[][] = []
  const nada = () => {}
  let acabo!: () => void
  const fin = new Promise<void>((ok) => (acabo = ok))
  const s = new Sessions(
    dir,
    (_, __, nuevos) => {
      for (const e of nuevos) {
        events.push(e)
        // Con el agente ya en su turno, los dos esperan.
        if (e.t === 'text' && !pasos.length) {
          s.steer(id, 'uno')
          s.steer(id, '/dos')
        }
        if (e.t === 'text' || e.t === 'turn_end') pasos.push([...marcas(events)].map(([k]) => textoDe(k)))
        if (e.t === 'turn_end') acabo()
      }
    },
    nada,
    nada,
    nada,
    (o) =>
      startAcp(
        {
          nombre: 'Grok',
          prefijo: 'grok',
          lanzar: () => ({ command: process.execPath, args: [join(dir, 'agente.mjs')], env: { ...process.env } }),
          sinCuenta: 'Conecta tu cuenta.'
        },
        o
      )
  )
  const textoDe = (k: string) => {
    const e = events[Number(k.slice(1))]
    return e.t === 'user' ? `${e.text}: ${e.entrega}` : ''
  }
  // Windows no suelta la carpeta hasta que el agente acaba de salir.
  t.after(() => (s.closeAll(), rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })))
  const { id } = s.create({ cardId: 'x', title: 'x', model: 'grok:x', cwd: dir })
  s.send(id, 'abre')
  await fin
  assert.deepEqual(pasos, [['uno: al-acabar', '/dos: al-acabar'], ['/dos: al-acabar'], [], []])
  assert.equal(events.filter((e) => e.t === 'turn_end').length, 1)
  // El chat no pinta el aviso, y el último evento sigue siendo otro.
  const sin = events.filter((e) => e.t !== 'leido')
  assert.equal(sin.length, events.length - 2)
  assert.equal(events.at(-1)?.t, 'turn_end')
  const filas = (l: AgentEvent[]) => buildTimeline(l).map((i) => i.kind)
  assert.deepEqual(filas(events), filas(sin))
})

test('la marca de un mensaje sigue el idioma de la app', (t) => {
  t.after(() => ponerIdioma('es-419'))
  const antes = { ...TEXTO_MARCA }
  assert.equal(antes['entre-pasos'], 'Lo leerá entre pasos')
  ponerIdioma('en')
  assert.deepEqual(
    { ...TEXTO_MARCA },
    {
      'entre-pasos': 'The agent will read it between steps',
      'al-acabar': 'Queued: the agent will read it when this turn ends',
      enviado: 'Sent'
    }
  )
})

/* El compositor de verdad en un Chromium. No descarga nada: sin uno en la computadora, se salta. */
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (ruta) => ruta && existsSync(ruta)
)
const skip = !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'

const PAGINA = `
import { createElement as h, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Composer } from './Composer'
import { abrirCapa } from './capas'
import { ultimoMensaje } from './composer-teclas'
import { ponerIdioma } from '../../shared/idioma'
window.idioma = (i) => flushSync(() => ponerIdioma(i))
window.enviados = []
window.paradas = 0
window.eventos = []
let pon
function Chat() {
  const [p, poner] = useState({ running: false })
  pon = (n) => flushSync(() => poner((a) => ({ ...a, ...n })))
  return h('div', { 'data-chat': p.encima ? 'encima' : 'al-lado' }, h(Composer, {
    models: [{ id: 'codex:x', label: 'X', efforts: ['bajo', 'alto'], defaultEffort: 'bajo' }],
    initial: { model: 'codex:x', effort: 'bajo' },
    context: { used: 10, max: 100 },
    placeholder: 'Escribe',
    running: p.running,
    onUltimo: () => ultimoMensaje(window.eventos),
    onStop: () => void window.paradas++,
    onSend: async (text, _c, images) => void window.enviados.push({ text, images })
  }))
}
window.pon = (n) => pon(n)
window.dialogo = () => {
  const fondo = document.createElement('div')
  fondo.innerHTML = '<div role="dialog"><button>x</button></div>'
  document.body.append(fondo)
  const quitar = abrirCapa({ fondo, escape: () => (quitar(), fondo.remove()) })
}
createRoot(document.getElementById('root')).render(h(Chat))
`

let navegador: Browser | undefined
let pagina: Page
before(async () => {
  if (skip) return
  const js = await build({
    stdin: { contents: PAGINA, resolveDir: import.meta.dirname, loader: 'tsx' },
    bundle: true,
    write: false,
    format: 'iife',
    jsx: 'automatic',
    loader: { '.css': 'empty' },
    define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent'
  })
  const css = ['tokens.css', 'styles.css', 'Hilo.css'].map((f) => readFileSync(join(import.meta.dirname, f), 'utf8'))
  navegador = await chromium.launch({ executablePath: CHROME })
  pagina = await navegador.newPage({ viewport: { width: 900, height: 600 } })
  await pagina.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/app.js') return r.fulfill({ contentType: 'text/javascript', body: js.outputFiles[0].text })
    if (pathname !== '/') return r.fulfill({ status: 404, json: {} })
    return r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta charset="utf-8"><style>${css.join('\n')}</style><div id="root"></div><script src="/app.js"></script>`
    })
  })
})
after(() => navegador?.close())

type Ventana = {
  enviados: { text: string; images: string[] }[]
  paradas: number
  eventos: AgentEvent[]
  pon(n: { running?: boolean; encima?: boolean }): void
  dialogo(): void
  idioma(i: string): void
}
const abrir = async (p: { running?: boolean; encima?: boolean } = {}, eventos: AgentEvent[] = []) => {
  await pagina.goto('http://hermit.test/')
  await pagina.locator('.field').click()
  await pagina.evaluate(
    ([p, e]) => {
      const w = window as unknown as Ventana
      w.eventos = e
      w.pon(p)
    },
    [p, eventos] as const
  )
}
const ver = () =>
  pagina.evaluate(() => {
    const w = window as unknown as Ventana
    return { paradas: w.paradas, enviados: w.enviados, aviso: document.querySelector('[role="status"]')?.textContent }
  })
const campoDe = () => pagina.locator('.field')
const AVISO = 'Esc otra vez para parar'

test('en la página: Enter con una composición a medias no manda ni borra', { skip }, async () => {
  await abrir()
  await pagina.keyboard.type('hola')
  for (const mas of [{ isComposing: true }, { keyCode: 229 }])
    await campoDe().evaluate(
      (el, mas) =>
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...mas })),
      mas
    )
  assert.deepEqual((await ver()).enviados, [])
  assert.equal(await campoDe().innerText(), 'hola')
  await pagina.keyboard.press('Shift+Enter')
  assert.deepEqual((await ver()).enviados, [])
  await pagina.keyboard.press('Enter')
  assert.deepEqual((await ver()).enviados, [{ text: 'hola', images: [] }])
})

test('en la página: Escape dos veces para, y otra tecla, salir del campo o el fin del turno lo olvidan', {
  skip
}, async () => {
  await abrir({ running: true })
  await pagina.keyboard.press('Escape')
  assert.deepEqual(await ver(), { paradas: 0, enviados: [], aviso: AVISO })
  await pagina.keyboard.press('Escape')
  assert.deepEqual(await ver(), { paradas: 1, enviados: [], aviso: undefined })

  const olvidan: [string, () => Promise<unknown>][] = [
    ['otra tecla', () => pagina.keyboard.press('a')],
    ['salir del campo', () => campoDe().evaluate((el) => (el.blur(), el.focus()))],
    [
      'el fin del turno',
      () =>
        pagina.evaluate(() => {
          const w = window as unknown as Ventana
          w.pon({ running: false })
          w.pon({ running: true })
        })
    ]
  ]
  for (const [que, hacer] of olvidan) {
    await pagina.keyboard.press('Escape')
    assert.equal((await ver()).aviso, AVISO, que)
    await hacer()
    await pagina.waitForFunction(() => !document.querySelector('[role="status"]'))
    await pagina.keyboard.press('Escape')
    assert.equal((await ver()).paradas, 1, que)
    await pagina.keyboard.press('a')
  }
})

test('en la página: con un menú o un diálogo abiertos, con el chat encima o sin nada en marcha, Escape no para', {
  skip
}, async () => {
  // Un menú: el primero solo lo cierra, y el foco va a su botón.
  await abrir({ running: true })
  await pagina.locator('.uso > button').click()
  await campoDe().evaluate((el) => el.focus())
  await pagina.keyboard.press('Escape')
  assert.equal(await pagina.locator('.picker-menu').count(), 0)
  assert.deepEqual(await ver(), { paradas: 0, enviados: [], aviso: undefined })

  // Un diálogo con una pulsación ya dada: cerrarlo no es la segunda.
  await campoDe().click()
  await pagina.keyboard.press('Escape')
  await pagina.evaluate(() => (window as unknown as Ventana).dialogo())
  await pagina.keyboard.press('Escape')
  assert.equal(await pagina.locator('[role="dialog"]').count(), 0)
  assert.equal((await ver()).paradas, 0)

  for (const como of [{ running: true, encima: true }, { running: false }]) {
    await abrir(como)
    await pagina.keyboard.press('Escape')
    await pagina.keyboard.press('Escape')
    assert.deepEqual(await ver(), { paradas: 0, enviados: [], aviso: undefined }, JSON.stringify(como))
  }

  // Desde fuera del campo (el Editor) no llega.
  await abrir({ running: true })
  await campoDe().evaluate((el) => el.blur())
  await pagina.keyboard.press('Escape')
  await pagina.keyboard.press('Escape')
  assert.deepEqual(await ver(), { paradas: 0, enviados: [], aviso: undefined })
})

test('en la página: ↑ trae el último mensaje entero y sale igual, como uno nuevo', { skip }, async () => {
  const text = [
    '/video-corto mira https://hermit.test/a?b=1 y "/h/data/attachments/17-guion final.pdf", por favor',
    '> una cita',
    '> de dos líneas',
    '',
    'y Hilo de Hermit «Marte» (id abc1), su historial está en /h/data/sessions/abc1.jsonl, que sigue'
  ].join('\n')
  const eventos = [de('viejo'), de(text, { images: ['/h/data/attachments/1-a.png'] }), acaba]
  await abrir({}, eventos)
  await pagina.keyboard.press('ArrowUp')
  assert.equal(await pagina.locator('.composer .thumb').count(), 1)
  assert.equal(await pagina.locator('.field .chip').count(), 5)
  await pagina.keyboard.press('Enter')
  assert.deepEqual((await ver()).enviados, [{ text, images: ['/h/data/attachments/1-a.png'] }])
  assert.equal(await campoDe().innerText(), '')
  assert.equal(await pagina.locator('.composer .thumb').count(), 0)
})

test('en la página: ↑ con algo escrito mueve el cursor; vacío y sin mensajes, nada', { skip }, async () => {
  await abrir({}, [de('viejo')])
  await pagina.keyboard.type('uno')
  await pagina.keyboard.press('Shift+Enter')
  await pagina.keyboard.type('dos')
  await pagina.keyboard.press('ArrowUp')
  await pagina.keyboard.type('X')
  assert.equal(await campoDe().innerText(), 'unoX\ndos')
  // Vaciado a mano sigue contando como vacío.
  await pagina.keyboard.press('ControlOrMeta+a')
  await pagina.keyboard.press('Delete')
  await pagina.keyboard.press('ArrowUp')
  assert.equal(await campoDe().innerText(), 'viejo')

  await abrir()
  await pagina.keyboard.press('ArrowUp')
  assert.equal(await campoDe().innerText(), '')
})

test('en la página: cambiar de idioma con algo escrito no toca el texto, el foco ni lo que sale', {
  skip
}, async () => {
  const text = '/video-corto mira https://hermit.test/a?b=1 y "/h/data/attachments/17-guion.pdf"'
  await abrir({}, [de(text, { images: ['/h/data/attachments/1-a.png'] })])
  await pagina.keyboard.press('ArrowUp')
  await pagina.keyboard.press('End')
  // El adjunto ya deja un espacio detrás.
  await pagina.keyboard.type('uno')
  const escrito = await campoDe().innerText()
  const titulo = () => pagina.locator('.field .chip').first().getAttribute('title')
  assert.equal(await titulo(), 'Skill: /video-corto')
  await pagina.evaluate(() => (window as unknown as Ventana).idioma('en'))
  assert.equal(await campoDe().getAttribute('aria-label'), 'Message to the agent')
  assert.equal(await campoDe().innerText(), escrito)
  // El cursor sigue donde estaba.
  await pagina.keyboard.type(' dos')
  assert.equal(await campoDe().innerText(), `${escrito} dos`)
  assert.equal(await pagina.locator('.composer .thumb').count(), 1)
  await pagina.keyboard.press('Enter')
  assert.deepEqual((await ver()).enviados, [{ text: `${text} uno dos`, images: ['/h/data/attachments/1-a.png'] }])
})

test('en la página: cambiar de idioma a mitad de un dictado no lo corta ni pierde lo dicho', { skip }, async () => {
  const dictado = '**/api/dictado'
  await pagina.route(dictado, (r) => r.fulfill({ json: { disponible: true } }))
  try {
    await abrir()
    await campoDe().pressSequentially('Antes')
    // Micrófono, grabador y servidor de mentira.
    await pagina.evaluate(`
      const stream = new AudioContext().createMediaStreamDestination().stream
      Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => stream } })
      window.MediaRecorder = class {
        static isTypeSupported = () => true
        state = 'inactive'
        start() { this.state = 'recording' }
        stop() { this.state = 'inactive' }
      }
      window.WebSocket = class {
        static OPEN = 1
        readyState = 1
        constructor() { window.dice = (d) => this.onmessage({ data: JSON.stringify(d) }) }
        send() {}
        close() { this.readyState = 3 }
      }
    `)
    await pagina.locator('.dictado-boton').click()
    await pagina.waitForFunction(() => 'dice' in window)
    const dice = (d: object) => pagina.evaluate((d) => (window as unknown as { dice(d: object): void }).dice(d), d)
    await dice({ tipo: 'listo' })
    await dice({ tipo: 'texto', texto: 'hola mun', final: false })
    await pagina.locator('.dictado', { hasText: 'Escuchando' }).waitFor()
    await pagina.evaluate(() => (window as unknown as Ventana).idioma('en'))
    await pagina.locator('.dictado', { hasText: 'Listening' }).waitFor()
    assert.equal(await campoDe().innerText(), 'Antes hola mun')
    await dice({ tipo: 'texto', texto: 'hola mundo.', final: true })
    await dice({ tipo: 'texto', texto: 'Y más.', final: true })
    await dice({ tipo: 'fin' })
    await pagina.locator('.dictado-boton.quieto').waitFor()
    assert.equal(await campoDe().innerText(), 'Antes hola mundo. Y más.')
  } finally {
    await pagina.unroute(dictado)
  }
})

// El último: el reloj simulado se queda en la página. Va parado antes de la tecla: si sigue corriendo, lo que tarde una
// computadora lenta entre un paso y otro se suma a `runFor`. La hora de margen es para que `pauseAt` no quede en el pasado.
test('en la página: el aviso se olvida solo al rato', { skip }, async () => {
  await pagina.clock.install({ time: 0 })
  await pagina.clock.pauseAt(3_600_000)
  await abrir({ running: true })
  await pagina.keyboard.press('Escape')
  await pagina.clock.runFor(2900)
  assert.equal((await ver()).aviso, AVISO)
  await pagina.clock.runFor(200)
  assert.equal((await ver()).aviso, undefined)
  await pagina.keyboard.press('Escape')
  assert.equal((await ver()).paradas, 0)
})
