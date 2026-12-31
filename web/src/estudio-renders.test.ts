import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import type { AgentEvent, Avance } from '../../shared/types.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * El hilo de un video abierto, entero (el chat, el estudio, el Editor y su línea de tiempo), en Chromium y con un
 * servidor de mentira: lo que el agente escribe en el chat no dibuja el estudio ni el Editor, y nada de lo que se ve en
 * ellos se queda atrás. Se cuentan dibujos, nunca milisegundos. Sin Chromium se salta, como `paso-actual.test.ts`.
 *
 * Al final, el chat abierto encima del Editor (Spec 20.J): de quién es cada tecla, qué se recuerda y a qué se llega.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (x) => x && existsSync(x)
)
const skip = CHROME ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
/** Cuenta qué componentes se dibujan de verdad en cada pasada de React, como sus herramientas de desarrollo. */
const CONTADOR = `
globalThis.__name = (f) => f
window.dibujos = {}
const nombre = (f) => (f.type?.type ?? f.type)?.name
const mirar = (f, antes) => {
  if (nombre(f) && f.tag !== 3 && (!antes || f.flags & 1)) window.dibujos[nombre(f)] = (window.dibujos[nombre(f)] ?? 0) + 1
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
import { SessionView } from './AppSesion'
import { guardarPendiente, leerContexto } from './contexto-estudio'
import { eventos } from './eventos'
import { emitir } from './senales'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
const { card, session: abre } = window.caso
const MODELOS = []
function Pagina() {
  const [session, setSession] = useState(abre)
  const cambiar = (c) => setSession((s) => ({ ...s, ...c }))
  Object.assign(window, { cambiar, eventos, emitir, leerContexto, guardarPendiente })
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
      keepNames: true,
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

type EtapaVista = Avance['etapas'][number]
const etapa = (
  nombre: string,
  fase: EtapaVista['fase'],
  hecha: boolean,
  mas: Partial<EtapaVista> = {}
): EtapaVista => ({
  nombre,
  fase,
  listo: `${nombre}.md`,
  hecha,
  archivos: [],
  ...mas
})
/** Un video de clips, con el agente en la fase Video. */
const EN_VIDEO = [etapa('Guion', 'guion', true), etapa('Clips', 'video', false), etapa('Entrega', 'entrega', false)]
const HISTORIAL: AgentEvent[] = [
  { t: 'user', text: 'Haz el video', at: 1 },
  { t: 'turn_start', at: 2 },
  { t: 'text', id: 'a', delta: 'Empiezo.' }
]
const clip = (i: number) => ({ nombre: `esc-0${i}`, ruta: `/p/${i}.mp4`, duracion: 4, mtime: 1, audio: true })

type Caso = {
  avance: Partial<Avance>
  card?: object
  session?: object
  archivos?: Record<string, unknown>
  ancho?: number
  /** Lo que ya había en `localStorage`. */
  recordado?: Record<string, string>
}
async function abrir(caso: Caso) {
  const avance: Avance = { carpeta: '/p', etapas: EN_VIDEO, monitor: { renders: [] }, ...caso.avance }
  const datos = { proyecto: '/p', modo: 'clips', clips: [1, 2, 3].map(clip), estado: { estado: 'listo' }, huella: 'h1' }
  /** Lo que se mandó a guardar. */
  const guardados: { clips: Record<string, { quita: unknown }> }[] = []
  /** Lo que se le mandó al agente. */
  const mandados: { text: string; estudio?: { elegido?: { clipId?: string } } }[] = []
  const card = {
    id: 'c',
    title: 'Clips',
    description: '',
    cwd: '/p',
    produce: 'video',
    etapas: avance.etapas,
    ...caso.card
  }
  const meta = { id: 'uno', cardId: 'c', title: 'Mi video', model: 'claude', cwd: '/p', createdAt: 1, updatedAt: 1 }
  const session = { ...meta, running: true, ...caso.session }
  const p = await (await navegador.newContext({ viewport: { width: caso.ancho ?? 1500, height: 900 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  await p.route('**/*', (r) => {
    const url = new URL(r.request().url())
    const pide = (fin: string) => url.pathname.endsWith(fin)
    if (url.pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><style>${css} html, body, #root { height: 100%; }</style><div id="root"></div><script>window.caso = ${JSON.stringify({ card, session })}</script>`
      })
    if (pide('/historial')) return r.fulfill({ json: { events: HISTORIAL } })
    if (pide('/etapas')) return r.fulfill({ json: avance })
    if (pide('/api/recortes') && r.request().method() === 'POST') {
      guardados.push(r.request().postDataJSON().recortes)
      return r.fulfill({ json: { huella: `g${guardados.length}` } })
    }
    if (pide('/api/recortes') && !caso.card) return r.fulfill({ json: datos })
    if (pide('/send')) {
      mandados.push(r.request().postDataJSON())
      return r.fulfill({ json: {} })
    }
    const archivo = caso.archivos?.[url.searchParams.get('ruta') ?? '']
    if (archivo) return r.fulfill({ json: archivo })
    return url.pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'no está' } }) : r.abort()
  })
  await p.addInitScript(CONTADOR)
  await p.addInitScript((r) => {
    for (const [k, v] of Object.entries(r)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v)
  }, caso.recordado ?? {})
  await p.goto('http://hermit.test/')
  await p.addScriptTag({ content: js })
  await p.locator('.fase.vista').waitFor()
  await p.locator('.timeline', { hasText: 'Empiezo.' }).waitFor({ state: 'attached' })
  /** Lo que llega por el WebSocket. */
  const llega = (...events: AgentEvent[]) =>
    p.evaluate((events) => {
      const { eventos } = window as any
      eventos.llegan('uno', { from: eventos.lista('uno').length, events })
    }, events)
  /** El servidor avisa de que cambió la carpeta del hilo. */
  const cambiaLaCarpeta = (a: Partial<Avance>) => {
    Object.assign(avance, a)
    return p.evaluate(() => (window as any).emitir('etapas', 'uno'))
  }
  const contexto = () => p.evaluate(() => (window as any).leerContexto('uno'))
  return { p, llega, cambiaLaCarpeta, contexto, guardados, mandados, datos }
}

/** 60 trozos de texto, cada uno pintado antes del siguiente, como llegan. Da lo que se dibujó. */
async function escribe(p: Page): Promise<Record<string, number>> {
  await p.evaluate(async () => {
    const w = window as any
    w.dibujos = {}
    for (let i = 1; i <= 60; i++) {
      const events = [{ t: 'text', id: 'z', delta: `trozo${i} ` }]
      w.eventos.llegan('uno', { from: w.eventos.lista('uno').length, events })
      await new Promise(requestAnimationFrame)
    }
  })
  // Llegaron al chat: que lo demás no se dibuje no es porque no pasó nada.
  await p.locator('.timeline', { hasText: 'trozo60' }).waitFor({ state: 'attached' })
  return p.evaluate(() => (window as any).dibujos)
}
/** El estudio, el Editor y la línea de tiempo: cuántas veces se dibujó cada uno. */
const delEstudio = (d: Record<string, number>) => [d.Estudio ?? 0, d.Editor ?? 0, d.LineaDeTiempo ?? 0]
const dibujos = (p: Page) => p.evaluate(() => (window as any).dibujos as Record<string, number>)
const aCero = (p: Page) =>
  p.evaluate(() => {
    const w = window as any
    w.dibujos = {}
  })
/**
 * La página, quieta: sin nada por bajar y con la línea de tiempo ya medida. Al cargar los clips se entra al Editor, que le
 * quita su columna al chat, y la línea se dibuja otra vez al saber su ancho nuevo: en una máquina cargada, después de que
 * la red calle. `conChat`: donde el chat sigue al lado.
 */
async function quieto(p: Page, conChat = false) {
  await p.waitForLoadState('networkidle')
  await p.waitForFunction((conChat) => {
    const columnas = document.querySelector<HTMLElement>('.estudio')!.style.gridTemplateColumns
    const linea = document.querySelector<HTMLElement>('.linea-scroll')!
    const pistas = linea.querySelector<HTMLElement>('.linea-pistas')!
    // El ancho que puso la línea al dibujarse, no el que ocupa: su `min-width` la estira antes de que lo sepa.
    return columnas.endsWith(' 0px') !== conChat && Number.parseFloat(pistas.style.width) === linea.clientWidth
  }, conChat)
}

for (const [vista, renders] of [
  ['Editor', []],
  ['Exportado', [{ ruta: 'out/video.mp4', t: 1 }]]
] as const)
  test(`60 trozos de texto en la vista ${vista}: el chat se dibuja, y el estudio y el Editor no`, {
    skip
  }, async () => {
    const { p } = await abrir({ avance: { monitor: { renders: [...renders] } } })
    if (vista === 'Editor') await p.locator('.pista-escenas .clip').nth(2).waitFor()
    else await p.locator('.segmento .on', { hasText: vista }).waitFor()
    await quieto(p, vista !== 'Editor')
    const d = await escribe(p)
    assert.ok(d.Timeline >= 60, `el chat se dibujó ${d.Timeline} veces`)
    assert.deepEqual(delEstudio(d), [0, 0, 0])
    await p.context().close()
  })

test('lo que cambia en el hilo sin tocar el video no dibuja el Editor', { skip }, async () => {
  const { p, llega } = await abrir({ avance: {} })
  await p.locator('.pista-escenas .clip').nth(2).waitFor()
  await quieto(p)
  await aCero(p)
  await llega({ t: 'context', used: 5000, max: 10_000 })
  await p.evaluate(() => (window as any).cambiar({ title: 'Otro nombre' }))
  await p.getByText('Otro nombre').waitFor()
  const [estudio, ...resto] = delEstudio(await dibujos(p))
  assert.ok(estudio > 0)
  assert.deepEqual(resto, [0, 0])
  await p.context().close()
})

test('la etapa sigue al agente: en la barra, en el paso del chat y al acabar el turno', { skip }, async () => {
  const { p, llega, cambiaLaCarpeta, contexto } = await abrir({
    avance: { etapas: [etapa('Guion', 'guion', false), EN_VIDEO[1], EN_VIDEO[2]] }
  })
  await p.locator('.paso-actual', { hasText: 'Etapa 1 de 3' }).waitFor()
  assert.equal((await contexto()).fase, 'guion')
  assert.deepEqual(delEstudio(await escribe(p)), [0, 0, 0])
  await llega({ t: 'tool', id: 'w', name: 'Write', input: { file_path: '/p/guion.md' } })
  await cambiaLaCarpeta({ etapas: EN_VIDEO })
  await p.locator('.fase.vista', { hasText: 'Video' }).waitFor()
  await p.locator('.paso-actual', { hasText: 'Etapa 2 de 3' }).waitFor({ state: 'attached' })
  const { fase, etapa: cual } = await contexto()
  assert.deepEqual([fase, cual], ['video', 'Clips'])
  const barra = () => p.locator('.fase.vista').getAttribute('title')
  assert.match((await barra()) ?? '', /Clips: en curso/)
  await llega({ t: 'turn_end', at: 9, ok: true })
  await p.evaluate(() => (window as any).cambiar({ running: false }))
  await p.locator('.fase.en-pausa').waitFor()
  assert.match((await barra()) ?? '', /Clips: en pausa/)
  await p.context().close()
})

test('el archivo que esperaba una etapa se ve recibido en cuanto llega su mensaje', { skip }, async () => {
  const { p, llega } = await abrir({
    avance: { etapas: [etapa('Voz', 'sonido', false, { listo: 'voz.wav', espera: 'Graba tu voz.' }), EN_VIDEO[1]] },
    session: { running: false }
  })
  await p.getByText('Falta un archivo').waitFor()
  await p.locator('.fase.espera').waitFor()
  assert.deepEqual(delEstudio(await escribe(p)), [0, 0, 0])
  // Sin que la carpeta cambie: lo dice el mensaje.
  await llega({ t: 'user', text: 'Aquí está lo de «Voz»: "/home/ana/mi-voz.wav"', at: 5 })
  await p.locator('.recibido-nombre', { hasText: 'mi-voz.wav' }).waitFor()
  await p.locator('.fase.recibido').waitFor()
  assert.equal(await p.getByText('Falta un archivo').count(), 0)
  await p.context().close()
})

test('lo que el agente escribe en un archivo se ve crecer en su etapa, y si falla se quita', { skip }, async () => {
  const { p, llega } = await abrir({
    avance: { etapas: [etapa('Guion', 'guion', false, { muestra: 'guion.md' }), EN_VIDEO[1]] }
  })
  const escrito = (text: string) =>
    p.evaluate((text) => (window as any).eventos.escrito('uno', { id: 'w', path: '/p/guion.md', text, at: 5 }), text)
  await llega({ t: 'tool', id: 'w', name: 'Write', input: {} })
  await quieto(p, true)
  await aCero(p)
  for (const text of ['Había una', 'Había una vez', 'Había una vez un T-Rex']) {
    await escrito(text)
    await p.locator('.etapa-texto').getByText(text, { exact: true }).waitFor()
  }
  assert.deepEqual(delEstudio(await dibujos(p)), [0, 0, 0])
  await llega({ t: 'tool_update', id: 'w', done: true, error: true, output: 'no se pudo' })
  await p.getByText('Aún no hay nada que ver.').waitFor()
  await p.context().close()
})

test('el clip elegido, el segundo y lo editado llegan al chat al día mientras el agente escribe', {
  skip
}, async () => {
  const { p, contexto, guardados } = await abrir({ avance: {} })
  const clips = p.locator('.pista-escenas .clip')
  await clips.nth(2).waitFor()
  await quieto(p)
  for (const i of [1, 2]) {
    await clips.nth(i).click()
    await p.locator('.pista-escenas .clip.elegida').nth(0).waitFor()
    assert.deepEqual(delEstudio(await escribe(p)), [0, 0, 0])
    const c = await contexto()
    assert.deepEqual([c.vista, c.elegido?.tipo, c.elegido?.clipId], ['editor', 'clip', `esc-0${i + 1}`])
    await p.locator('.referencia', { hasText: `Clip esc-0${i + 1}` }).waitFor({ state: 'attached' })
  }
  assert.equal((await contexto()).total, 12)
  const regla = p.locator('.regla')
  await regla.click({ position: { x: ((await regla.boundingBox())?.width ?? 0) / 2, y: 4 } })
  await escribe(p)
  const { t, escena } = await contexto()
  assert.ok(t > 5 && t < 7, `el cabezal va en ${t}`)
  assert.equal(escena.clipId, 'esc-02')
  await p.keyboard.press('Delete')
  await p.locator('.rec-guardado:not(.guardado)').waitFor()
  await escribe(p)
  const c = await contexto()
  assert.equal(c.elegido, undefined)
  assert.equal(c.total, 8)
  // Lo que hace un mensaje al salir: guarda lo último.
  assert.equal(await p.evaluate(() => (window as any).guardarPendiente('uno')), true)
  await p.locator('.rec-guardado.guardado').waitFor()
  assert.ok(guardados.length)
  assert.deepEqual(guardados.at(-1)?.clips['esc-03'].quita, [[0, 4]])
  await p.context().close()
})

test('con el chat escondido, su botón dice que el agente escribió, y nada más se dibuja', { skip }, async () => {
  const { p } = await abrir({ avance: {} })
  await p.locator('.pista-escenas .clip').nth(2).waitFor()
  await quieto(p)
  const boton = p.locator('.estudio-toggle-chat')
  assert.equal(await boton.getAttribute('aria-label'), 'Chat del hilo')
  assert.deepEqual(delEstudio(await escribe(p)), [0, 0, 0])
  assert.equal(await boton.getAttribute('aria-label'), 'Chat del hilo: el agente escribió algo nuevo')
  await p.context().close()
})

test('la línea marca la escena que nombra la herramienta del agente, y al acabar el turno la suelta', {
  skip
}, async () => {
  const beats = ['b01', 'b02', 'b03'].map((id) => ({ id, say: 'Una frase de prueba', v: { tipo: 'titulo' } }))
  const { p, llega } = await abrir({
    avance: { editor: { guion: { ruta: 'guion.json', t: 1 }, cuadros: {} } },
    card: { editor: { guion: 'guion.json' } },
    archivos: { 'guion.json': { parrafos: [{ id: 'p1', beats }] } }
  })
  await p.locator('.pista-escenas .clip').nth(2).waitFor()
  const marcada = p.locator('.pista-escenas .clip.agente')
  for (const id of ['b02', 'b03']) {
    await llega({ t: 'tool', id: `h-${id}`, name: 'Bash', input: { command: `python cuadro.py ${id}` } })
    await p.locator(`.pista-escenas .clip.agente[data-id="${id}"]`).waitFor()
    assert.equal(await marcada.count(), 1)
  }
  await quieto(p, true)
  await aCero(p)
  // Lo que esa herramienta va contestando no cambia la escena.
  await llega({ t: 'tool_update', id: 'h-b03', delta: 'cuadro 1' }, { t: 'tool_update', id: 'h-b03', done: true })
  assert.deepEqual(delEstudio(await escribe(p)), [0, 0, 0])
  await p.evaluate(() => (window as any).cambiar({ running: false }))
  await marcada.waitFor({ state: 'detached' })
  await p.context().close()
})

/** El Editor con sus tres clips, y lo que se mira de él y del chat. */
async function enElEditor(caso: Partial<Caso> = {}) {
  const v = await abrir({ avance: {}, ...caso })
  const { p } = v
  const clips = p.locator('.pista-escenas .clip')
  await clips.nth(2).waitFor()
  await quieto(p)
  const boton = p.locator('.estudio-toggle-chat[aria-expanded]')
  const chat = p.locator('.estudio-chat')
  const campo = chat.locator('[role="textbox"]')
  const abrirChat = async () => {
    await boton.click()
    await campo.waitFor()
  }
  const elegir = async (i: number) => {
    await clips.nth(i).click({ position: { x: 12, y: 12 } })
    await p.locator('.pista-escenas .clip.elegida').waitFor()
    // La vista previa va al clip un momento después del clic (`props.ver`, en `RecortesClip.tsx`). Cada uno dura 4 s.
    await p.waitForFunction((desde) => {
      const [minutos, segundos] = document.querySelector('.transporte-reloj')!.textContent!.split('/')[0].split(':')
      const t = Number(minutos) * 60 + Number(segundos)
      return t > desde && t < desde + 4
    }, i * 4)
  }
  /** El reloj de la vista previa, si está en pausa, cuántos clips hay, si la línea se pega y cuánto mide el Editor. */
  const editor = () =>
    p.evaluate(() => {
      // Lo que ocupa, sin la animación con que entra: a mitad de ella, `getBoundingClientRect` da menos.
      const caja = document.querySelector<HTMLElement>('.estudio-video-clips')!
      return {
        reloj: document.querySelector('.transporte-reloj')!.textContent,
        enPausa: !!document.querySelector('.monitor-play'),
        clips: document.querySelectorAll('.pista-escenas .clip').length,
        iman: localStorage.getItem('linea-snap'),
        ancho: caja.offsetWidth,
        alto: caja.offsetHeight
      }
    })
  return { ...v, clips, boton, chat, campo, abrirChat, elegir, editor }
}
const TECLAS_DEL_EDITOR = [
  'Delete',
  'Backspace',
  'Space',
  's',
  'ArrowRight',
  'Shift+ArrowRight',
  'ArrowLeft',
  'Control+z',
  'Control+y',
  'Control+b',
  'Control+d'
]

test('el chat se abre encima del Editor sin cambiarle el ancho, y recuerda su propia elección', { skip }, async () => {
  const v = await enElEditor()
  const { p, boton, chat, campo } = v
  assert.equal(await chat.isVisible(), false, 'empieza cerrado')
  const antes = await v.editor()
  await v.abrirChat()
  assert.equal(await campo.evaluate((e) => e === document.activeElement), true, 'se abre para escribir')
  const { ancho, alto } = await v.editor()
  assert.deepEqual([ancho, alto], [antes.ancho, antes.alto])
  // En otra fase el chat va como siempre, y al volver sigue abierto.
  await p.locator('.fase', { hasText: 'Guion' }).click()
  await p.locator('.estudio[data-chat="al-lado"]').waitFor()
  await p.locator('.fase', { hasText: 'Video' }).click()
  await p.locator('.estudio[data-chat="encima"]').waitFor()
  await p.reload()
  await p.addScriptTag({ content: js })
  await p.locator('.estudio[data-chat="encima"]').waitFor()
  await boton.click()
  await chat.waitFor({ state: 'hidden' })
  await p.locator('.fase', { hasText: 'Guion' }).click()
  await p.locator('.estudio[data-chat="al-lado"]').waitFor()
  await p.locator('.fase', { hasText: 'Video' }).click()
  await chat.waitFor({ state: 'hidden' })
  await p.context().close()
})

test('el chat cerrado en las demás vistas no cambia por abrirlo en el Editor, ni al revés', { skip }, async () => {
  const v = await enElEditor({ recordado: { 'hermit-estudio-chat-colapsado': 'true' } })
  const { p, boton, chat } = v
  await v.abrirChat()
  await p.locator('.fase', { hasText: 'Guion' }).click()
  await chat.waitFor({ state: 'hidden' })
  await boton.click()
  await chat.waitFor()
  await boton.click()
  await p.locator('.fase', { hasText: 'Video' }).click()
  await p.locator('.estudio[data-chat="encima"]').waitFor()
  await p.context().close()
})

test('con el foco en el chat, ninguna tecla es del Editor: ni en el campo ni en un botón suyo', { skip }, async () => {
  const v = await enElEditor()
  const { p, campo, chat } = v
  await v.elegir(1)
  await v.abrirChat()
  await p.keyboard.type('hazlo mas cortos')
  const antes = await v.editor()
  await p.keyboard.press('Backspace')
  await p.keyboard.press('Space')
  assert.equal((await campo.innerText()).replaceAll('\u00a0', ' '), 'hazlo mas corto ')
  for (const t of TECLAS_DEL_EDITOR) await p.keyboard.press(t)
  assert.deepEqual(await v.editor(), antes)
  await chat.locator('button[title="Adjuntar archivos"]').focus()
  for (const t of TECLAS_DEL_EDITOR.filter((t) => t !== 'Space')) await p.keyboard.press(t)
  assert.deepEqual(await v.editor(), antes)
  // El chat tocado en un sitio sin nada que enfocar.
  await chat.locator('.timeline').click({ position: { x: 5, y: 5 } })
  for (const t of TECLAS_DEL_EDITOR) await p.keyboard.press(t)
  assert.deepEqual(await v.editor(), antes)
  assert.equal(v.guardados.length, 0)
  await p.context().close()
})

test('mandar con el botón, o quitar la etiqueta, no le deja las teclas al Editor', { skip }, async () => {
  const v = await enElEditor()
  const { p, campo, chat, mandados } = v
  await v.elegir(1)
  await v.abrirChat()
  await p.keyboard.type('hazlo mas corto')
  await chat.locator('button.send:not(.stop)').click()
  await p.waitForFunction(() => !document.querySelector('.estudio-chat [role="textbox"]')!.textContent)
  assert.equal(mandados[0].text, 'hazlo mas corto')
  assert.equal(mandados[0].estudio?.elegido?.clipId, 'esc-02')
  await chat.locator('.referencia', { hasText: 'Clip esc-02' }).waitFor()
  for (const t of TECLAS_DEL_EDITOR) await p.keyboard.press(t)
  assert.equal(await v.clips.count(), 3)
  assert.equal((await v.contexto()).elegido?.clipId, 'esc-02')
  assert.equal(await p.locator('.monitor-play').count(), 1, 'sigue en pausa')
  await chat.getByLabel('Quitar lo elegido').click()
  await chat.locator('.referencia').waitFor({ state: 'detached' })
  assert.equal(await campo.evaluate((e) => e === document.activeElement), true)
  await p.context().close()
})

test('un clic en un clip con el chat abierto lo elige, cambia la etiqueta y devuelve las teclas al Editor', {
  skip
}, async () => {
  const v = await enElEditor()
  const { p, chat, clips } = v
  await v.elegir(0)
  await v.abrirChat()
  await chat.locator('.referencia', { hasText: 'Clip esc-01' }).waitFor()
  await v.elegir(1)
  await chat.locator('.referencia', { hasText: 'Clip esc-02' }).waitFor()
  assert.equal(await chat.isVisible(), true)
  // El Escape del Editor (soltar un arrastre) no cierra el chat.
  await p.keyboard.press('Escape')
  assert.equal(await chat.isVisible(), true)
  await p.keyboard.press('Delete')
  await clips.nth(2).waitFor({ state: 'detached' })
  assert.equal(await chat.isVisible(), true)
  await p.context().close()
})

test('la etiqueta dice lo último que se eligió: un clip después de un tramo lo quita', { skip }, async () => {
  const v = await enElEditor()
  const { p, chat } = v
  await v.elegir(0)
  await v.abrirChat()
  const regla = (await p.locator('.regla').boundingBox())!
  await p.keyboard.down('Shift')
  await p.mouse.move(regla.x + 40, regla.y + 5)
  await p.mouse.down()
  await p.mouse.move(regla.x + 160, regla.y + 5, { steps: 4 })
  await p.mouse.up()
  await p.keyboard.up('Shift')
  await chat.locator('.referencia', { hasText: 'Tramo' }).waitFor()
  await v.elegir(0)
  await chat.locator('.referencia', { hasText: 'Clip esc-01' }).waitFor()
  await p.context().close()
})

test('Escape en el chat lo cierra sin parar al agente, y las teclas vuelven al Editor', { skip }, async () => {
  const v = await enElEditor()
  const { p, chat, clips } = v
  let paradas = 0
  p.on('request', (r) => void (r.url().endsWith('/stop') && paradas++))
  await v.elegir(1)
  for (const cerrar of [() => p.keyboard.press('Escape'), () => v.boton.click()]) {
    await v.abrirChat()
    await cerrar()
    await chat.waitFor({ state: 'hidden' })
    assert.equal(await p.evaluate(() => document.activeElement === document.body), true)
  }
  await p.keyboard.press('Space')
  await p.locator('.monitor-play').waitFor({ state: 'detached' })
  await p.keyboard.press('Space')
  await p.keyboard.press('Delete')
  await clips.nth(2).waitFor({ state: 'detached' })
  assert.equal(paradas, 0)
  await p.context().close()
})

test('si se entra al Editor mientras escribes, el chat sigue abierto y con el foco', { skip }, async () => {
  const etapas = [etapa('Guion', 'guion', false), EN_VIDEO[1], EN_VIDEO[2]]
  const { p, cambiaLaCarpeta } = await abrir({ avance: { etapas } })
  const campo = p.locator('.estudio-chat [role="textbox"]')
  await campo.click()
  await p.keyboard.type('una idea')
  await cambiaLaCarpeta({ etapas: EN_VIDEO })
  await p.locator('.estudio[data-chat="encima"]').waitFor()
  await p.keyboard.type(' mas')
  assert.equal(await campo.innerText(), 'una idea mas')
  assert.equal(await p.evaluate(() => localStorage.getItem('hermit-estudio-chat-editor')), null)
  await p.context().close()
})

test('con el chat abierto encima, lo que escribe el agente tampoco dibuja el Editor', { skip }, async () => {
  const v = await enElEditor()
  await v.abrirChat()
  await v.p.waitForLoadState('networkidle')
  assert.deepEqual(delEstudio(await escribe(v.p)), [0, 0, 0])
  await v.p.context().close()
})

test('lo que cambia el agente en la línea se ve detrás, con el chat abierto y lo escrito en su sitio', {
  skip
}, async () => {
  const v = await enElEditor()
  const { p, campo, datos, clips } = v
  await v.elegir(1)
  await v.abrirChat()
  await p.keyboard.type('y ahora')
  Object.assign(datos, { huella: 'h2', clips: datos.clips.slice(0, 2) })
  await p.evaluate(() => (window as any).emitir('recortes', { proyecto: '/p', evento: 'timeline', huella: 'h2' }))
  await clips.nth(2).waitFor({ state: 'detached' })
  await p.keyboard.type(' otro')
  assert.equal(await campo.innerText(), 'y ahora otro')
  await p.context().close()
})

test('lo que cambió en el turno lleva a su escena sin cerrar el chat abierto en el Editor', { skip }, async () => {
  const v = await enElEditor()
  const { p, llega, chat } = v
  await v.abrirChat()
  await llega(
    { t: 'turn_end', at: 9, ok: true },
    { t: 'cambios', turno: 9, lista: [{ ruta: 'clips/esc-03.mp4', que: 'cambiado' }] }
  )
  await chat.locator('.fin-cosa button').click()
  await p.waitForFunction(() => document.querySelector('.transporte-reloj')!.textContent!.startsWith('0:08'))
  assert.equal(await chat.isVisible(), true)
  await p.context().close()
})

for (const ancho of [900, 1024, 1280, 1440, 1920])
  test(`a ${ancho} px se llega a todo el Editor con el chat abierto, pasándolo de lado`, { skip }, async () => {
    const v = await enElEditor({ ancho })
    const { p, chat } = v
    await v.abrirChat()
    const alcanza = (l: ReturnType<Page['locator']>) => l.click({ trial: true })
    const enSuBorde = async (s: string, derecha: boolean) => {
      const b = (await p.locator(s).first().boundingBox())!
      const x = derecha ? b.x + b.width - 6 : b.x + 6
      return p.evaluate(
        ([x, y, s]) => !!document.elementFromPoint(x as number, y as number)?.closest(s as string),
        [x, b.y + 30, s]
      )
    }
    // A la derecha: los Medios y el principio de la línea. Las fases, siempre.
    await alcanza(p.locator('.fase').last())
    assert.ok(await enSuBorde('.medios', false))
    assert.ok(await enSuBorde('.estudio > .linea', false))
    await p.getByLabel('Pasar el chat a la izquierda').click()
    assert.equal(await v.campo.evaluate((e) => e === document.activeElement), true, 'se sigue escribiendo')
    assert.ok(await enSuBorde('.estudio > .linea', true), 'el final de la línea')
    assert.ok(await enSuBorde('.rec-inspector', true), 'el Inspector')
    await alcanza(p.locator('.transporte .primary', { hasText: 'Exportar' }))
    await alcanza(p.locator('.fase').first())
    // Se estrecha desde el borde que da al Editor, y nunca se sale.
    const asa = (await p.locator('.estudio-separador-resizer').boundingBox())!
    await p.mouse.move(asa.x + 4, asa.y + 60)
    await p.mouse.down()
    await p.mouse.move(asa.x - 300, asa.y + 60, { steps: 3 })
    await p.mouse.up()
    assert.equal((await chat.boundingBox())!.width, 320)
    await p.context().close()
  })
