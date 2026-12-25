import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, afterEach, before, type TestContext } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import { BALDOSA, baldosasEnVista, MAX_PICOS, oirOnda, ondaDe, revisarOndas } from './ondas.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * La onda de un audio del Editor (issue 545). Primero, lo que se guarda en la página, sin navegador. Después, el estudio
 * entero en Chromium con un servidor de mentira: la onda de un audio largo se ve a cualquier zoom, no se vuelve a pedir
 * y, si el archivo se reemplaza, se ve la nueva. Sin Chromium esa parte se salta, como `tira-clip.test.ts`.
 */
const fetchReal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchReal
})

/** Un servidor que contesta cuando se le dice: `contestar` atiende la petición más antigua. */
function servidor() {
  const pedidas: string[] = []
  const esperan: ((r: Response | Error) => void)[] = []
  globalThis.fetch = ((url: string) => {
    pedidas.push(url)
    return new Promise((ok, mal) => esperan.push((r) => (r instanceof Error ? mal(r) : ok(r))))
  }) as typeof fetch
  const contestar = async (r: Response | Error) => {
    esperan.shift()?.(r)
    await new Promise(setImmediate)
  }
  return { pedidas, contestar }
}
const onda = (...picos: number[]) => new Response(JSON.stringify({ porSegundo: 50, picos }))
const nada = () => {}
const turno = () => new Promise(setImmediate)

test('una onda se pide una vez, la comparten todos y al volver a verse ya está', async () => {
  const { pedidas, contestar } = servidor()
  let avisos = 0
  const dejar = [0, 1, 2].map(() => oirOnda('/una', () => avisos++))
  assert.equal(ondaDe('/una'), undefined)
  await contestar(onda(7))
  assert.equal(avisos, 3)
  assert.deepEqual(ondaDe('/una')?.picos, [7])
  for (const d of dejar) d()
  oirOnda('/una', nada)()
  assert.deepEqual(pedidas, ['/una'])
})

test('al revisar se piden solo las que se ven, y la de antes se queda hasta que llega la nueva', async () => {
  const { pedidas, contestar } = servidor()
  const dejar = oirOnda('/vista', nada)
  await contestar(onda(1))
  oirOnda('/fuera', nada)()
  await contestar(onda(2))
  pedidas.length = 0
  revisarOndas()
  revisarOndas()
  await turno()
  assert.deepEqual(pedidas, ['/vista'], 'dos avisos seguidos, una petición')
  assert.deepEqual(ondaDe('/vista')?.picos, [1])
  await contestar(onda(3))
  assert.deepEqual(ondaDe('/vista')?.picos, [3])
  oirOnda('/fuera', nada)()
  assert.deepEqual(pedidas, ['/vista', '/fuera'], 'la otra, al volver a verse')
  await contestar(onda(4))
  dejar()
})

test('si se revisa con una en camino, se pide otra vez al llegar: nunca dos a la vez', async () => {
  const { pedidas, contestar } = servidor()
  const dejar = oirOnda('/camino', nada)
  revisarOndas()
  await turno()
  assert.equal(pedidas.length, 1)
  await contestar(onda(1))
  assert.equal(pedidas.length, 2)
  await contestar(onda(2))
  assert.deepEqual(ondaDe('/camino')?.picos, [2])
  assert.equal(pedidas.length, 2)
  dejar()
})

test('al cerrarse el Editor no se pide nada, y al abrirlo otra vez, todo', async () => {
  const { pedidas, contestar } = servidor()
  const dejar = oirOnda('/cerrar', nada)
  await contestar(onda(1))
  revisarOndas()
  dejar()
  await turno()
  assert.equal(pedidas.length, 1)
  oirOnda('/cerrar', nada)()
  assert.equal(pedidas.length, 2)
  await contestar(onda(1))
})

test('un fallo se vuelve a intentar al volver a verse; solo si el archivo ya no está se quita la de antes', async () => {
  const { pedidas, contestar } = servidor()
  const dejar = oirOnda('/falla', nada)
  await contestar(onda(1))
  revisarOndas()
  await turno()
  await contestar(new TypeError('Failed to fetch'))
  assert.deepEqual(ondaDe('/falla')?.picos, [1])
  const otra = oirOnda('/falla', nada)
  await contestar(new Response('{}', { status: 404 }))
  assert.equal(ondaDe('/falla'), undefined)
  assert.equal(pedidas.length, 3, 'no insiste solo')
  dejar()
  otra()
})

test('se sueltan las que hace más que no se ven; las que se ven, nunca', async () => {
  const { contestar } = servidor()
  const larga = () => new Response(JSON.stringify({ porSegundo: 50, picos: new Array(MAX_PICOS / 4).fill(9) }))
  const dejar = oirOnda('/larga-0', nada)
  await contestar(larga())
  for (let i = 1; i <= 4; i++) {
    oirOnda(`/larga-${i}`, nada)()
    await contestar(larga())
  }
  const estan = [0, 1, 2, 3, 4].filter((i) => ondaDe(`/larga-${i}`))
  assert.deepEqual(estan, [0, 2, 3, 4])
  dejar()
})

test('los lienzos que tocan lo visible, sin pasar de los que hay', () => {
  assert.deepEqual(baldosasEnVista(100, -500, 900), [0, 0])
  assert.deepEqual(baldosasEnVista(BALDOSA, 0, Number.POSITIVE_INFINITY), [0, 0])
  assert.deepEqual(baldosasEnVista(BALDOSA * 10 + 1, 0, Number.POSITIVE_INFINITY), [0, 10])
  assert.deepEqual(baldosasEnVista(BALDOSA * 10, BALDOSA * 3 - 1, BALDOSA * 4), [2, 4])
  // Cada lienzo empieza en un píxel de pantalla entero.
  for (const dpr of [1 / 3, 0.5, 2 / 3, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3])
    assert.ok(Math.abs(BALDOSA * dpr - Math.round(BALDOSA * dpr)) < 1e-9, `a ${dpr}`)
})

/* ---------- En el Editor de verdad ---------- */

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (x) => x && existsSync(x)
)
const skip = CHROME ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
const PAGINA = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { SessionView } from './AppSesion'
import { eventos } from './eventos'
import { emitir } from './senales'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
const { card, session } = window.caso
eventos.conexion(true)
eventos.abrir('uno', () => true)
window.emitir = emitir
function Pagina() {
  const [running, setRunning] = useState(false)
  window.trabaja = setRunning
  return <div className="app"><header /><div className="cuerpo"><aside />
    <main className="main"><SessionView id="uno" session={{ ...session, running }} card={card} models={[]} /></main>
  </div></div>
}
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

/** Un audio de seis minutos y medio, con la onda pareja a `nivel` (de 0 a 255). */
const SEGUNDOS = 390
const ETAPAS = [{ nombre: 'Clips', fase: 'video', listo: 'Clips.md', hecha: false, archivos: [] }]

/** El Editor abierto con ese audio, y las ondas que pidió. `disco.nivel` es el archivo de ahora. */
async function abrir(t: TestContext, deviceScaleFactor: number) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor })
  t.after(() => contexto.close())
  const p = await contexto.newPage()
  p.setDefaultTimeout(ESPERA)
  const disco = { nivel: 200 }
  const pedidas: string[] = []
  const card = { id: 'c', title: 'Clips', description: '', cwd: '/p', produce: 'video', etapas: ETAPAS }
  const session = { id: 'uno', cardId: 'c', title: 'Mi video', model: 'claude', cwd: '/p', createdAt: 1, updatedAt: 1 }
  const audio = { id: 'm', nombre: 'Música', src: 'audio/m.mp3', inicio: 0, fin: SEGUNDOS, en: 0, volumen: 1 }
  const clip = { nombre: 'esc-01', ruta: '/p/1.mp4', duracion: 6, mtime: 1, audio: true, transicion: '' }
  await p.addInitScript('globalThis.__name = (f) => f')
  await p.route('**/*', (r) => {
    const url = new URL(r.request().url())
    const pide = (fin: string) => url.pathname.endsWith(fin)
    if (url.pathname === '/web/src/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><style>${css}</style><div id="root"></div><script>window.caso = ${JSON.stringify({ card, session })}</script>`
      })
    if (pide('/historial')) return r.fulfill({ json: { events: [] } })
    if (pide('/etapas')) return r.fulfill({ json: { carpeta: '/p', etapas: ETAPAS, monitor: { renders: [] } } })
    if (pide('/recortes/onda')) {
      const src = url.searchParams.get('src') ?? ''
      pedidas.push(src)
      return r.fulfill({ json: { porSegundo: 50, picos: new Array(SEGUNDOS * 50).fill(disco.nivel) } })
    }
    if (pide('/api/recortes'))
      return r.fulfill({
        json: {
          proyecto: '/p',
          modo: 'clips',
          clips: [clip],
          audios: [audio],
          estado: { estado: 'listo' },
          huella: 'h'
        }
      })
    return url.pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'no está' } }) : r.abort()
  })
  await p.goto('http://hermit.test/web/src/')
  await p.addScriptTag({ content: js })
  await p.locator('.audio-clip[data-id="m"] canvas').first().waitFor({ state: 'attached' })
  await quieto(p)
  return { p, disco, pedidas }
}
const quieto = (p: Page) =>
  p.evaluate(async () => {
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
  })
const ir = async (p: Page, parte: number) => {
  await p.locator('.linea-scroll').evaluate((el, parte) => {
    el.scrollLeft = parte * (el.scrollWidth - el.clientWidth)
  }, parte)
  await quieto(p)
}
async function acercarDelTodo(p: Page, alPaso: () => Promise<void> = async () => {}) {
  const acercar = p.getByRole('button', { name: 'Acercar', exact: true })
  while (!(await acercar.isDisabled())) {
    await acercar.click()
    await quieto(p)
    await alPaso()
  }
}

/**
 * Qué parte de la caja de la onda larga está pintada de verdad, en la captura de lo que se ve: con la onda pareja a 200,
 * unos dos tercios de sus columnas. Se mira el brillo: la franja blanca de un lienzo que no se pudo dibujar da casi 1.
 */
async function pintado(p: Page): Promise<number> {
  const linea = await p.locator('.linea-scroll').boundingBox()
  const audio = await p.locator('.audio-clip[data-id="m"]').boundingBox()
  assert.ok(linea && audio)
  const x = Math.max(linea.x, audio.x) + 300
  // Bajo la franja del nombre y sin la línea del volumen, que va a media altura.
  const clip = { x, y: audio.y + audio.height * 0.65, width: 400, height: audio.height * 0.25 }
  const png = (await p.screenshot({ clip })).toString('base64')
  return p.evaluate(async (png) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
    const g = new OffscreenCanvas(img.width, img.height).getContext('2d') as OffscreenCanvasRenderingContext2D
    g.drawImage(img, 0, 0)
    const { data } = g.getImageData(0, 0, img.width, img.height)
    let si = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] > 110) si++
    return si / (data.length / 4)
  }, png)
}

for (const densidad of [1, 2])
  test(`un audio de 6 minutos y medio se ve a todo zoom, a densidad ${densidad}`, { skip }, async (t) => {
    const { p, pedidas } = await abrir(t, densidad)
    const anchos = async () => {
      const mayor = await p.evaluate(() => Math.max(...[...document.querySelectorAll('canvas')].map((c) => c.width)))
      assert.ok(mayor <= BALDOSA * densidad, `un lienzo de ${mayor} px`)
      const n = await p.locator('.audio-clip[data-id="m"] canvas').count()
      assert.ok(n >= 1 && n <= 4, `${n} lienzos`)
    }
    await anchos()
    await acercarDelTodo(p, anchos)
    for (const parte of [0, 0.5, 1]) {
      await ir(p, parte)
      const partePintada = await pintado(p)
      assert.ok(partePintada > 0.4 && partePintada < 0.9, `en ${parte}: ${partePintada}`)
    }
    // El audio enlazado del clip queda fuera de la vista y vuelve: tampoco se pide otra vez.
    await ir(p, 0)
    await p.getByRole('button', { name: 'Ver el video entero' }).click()
    await quieto(p)
    assert.deepEqual([...pedidas].sort(), ['/p/1.mp4', 'audio/m.mp3'])
  })

test('al reemplazar un audio se ve la onda nueva: tras un turno, al deshacer, si cambió el proyecto o al volver a la ventana', {
  skip
}, async (t) => {
  const { p, disco, pedidas } = await abrir(t, 1)
  const avisos: [string, () => Promise<unknown>][] = [
    [
      'acaba un turno del agente',
      async () => {
        await p.evaluate('trabaja(true)')
        await quieto(p)
        disco.nivel = 20
        await p.evaluate('trabaja(false)')
      }
    ],
    ['se deshace un turno', () => p.evaluate(`emitir('edicion', 'uno')`)],
    [
      'otro cambió el proyecto',
      () => p.evaluate(`emitir('recortes', { type: 'recortes', proyecto: '/p', evento: 'timeline' })`)
    ],
    ['vuelve a la ventana', () => p.evaluate(`dispatchEvent(new Event('focus'))`)]
  ]
  for (const [que, avisar] of avisos) {
    const nivel = disco.nivel === 200 ? 20 : 200
    // El del turno cambia el archivo a mitad: antes y después de avisar no se ve lo mismo.
    if (que !== avisos[0][0]) disco.nivel = nivel
    pedidas.length = 0
    await avisar()
    await p.waitForTimeout(300)
    await quieto(p)
    assert.ok(pedidas.includes('audio/m.mp3'), `${que}: no la pidió`)
    const parte = await pintado(p)
    assert.ok(nivel === 200 ? parte > 0.4 : parte < 0.1, `${que}: ${parte}`)
  }
})
