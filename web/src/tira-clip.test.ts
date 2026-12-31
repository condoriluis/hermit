import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * Nada del Editor se sale de su sitio (issue 534), en Chromium, con el estudio entero dentro de `main` y un servidor de
 * mentira: la tira de cada clip acaba donde su clip, y lo que se enfoca o se trae a la vista no corre `main` ni la
 * página de lado. Sin Chromium se salta, como `estudio-renders.test.ts`.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (x) => x && existsSync(x)
)
const skip = CHROME ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
const RAIZ = join(import.meta.dirname, '..', '..')
const PAGINA = `
import { createRoot } from 'react-dom/client'
import { SessionView } from './AppSesion'
import { eventos } from './eventos'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
const { card, session } = window.caso
eventos.conexion(true)
eventos.abrir('uno', () => true)
createRoot(document.getElementById('root')).render(
  <div className="app"><header /><div className="cuerpo"><aside />
    <main className="main"><SessionView id="uno" session={session} card={card} models={[]} /></main>
  </div></div>
)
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

const etapa = (nombre: string, fase: string, hecha: boolean) => ({
  nombre,
  fase,
  listo: `${nombre}.md`,
  hecha,
  archivos: []
})
const ETAPAS = [etapa('Guion', 'guion', true), etapa('Clips', 'video', false), etapa('Entrega', 'entrega', false)]
const clip = (i: number, mas: object = {}) => ({
  nombre: `esc-0${i}`,
  ruta: `/p/${i}.mp4`,
  duracion: 4.3,
  mtime: 1,
  audio: true,
  transicion: '',
  ...mas
})
/** Uno entero, uno recortado con transición, uno acelerado, una foto y, el último, otro entero. */
const VARIOS = [
  clip(1),
  clip(2, { desde: 0.7, hasta: 3.13, transicion: 'fade' }),
  clip(3, { velocidad: 2 }),
  clip(4, { tipo: 'imagen', duracion: 3, hasta: 3, audio: false }),
  clip(5)
]
/** Una foto no tiene índice: va repetida a lo largo de su bloque. */
const CON_TIRA = VARIOS.filter((c) => !('tipo' in c))
/** El índice de una fuente vertical de 4,3 s: un cuadro cada medio segundo, en una hoja. */
const INDICE = { v: 'a', cada: 0.5, n: 9, porHoja: 60, ancho: 46, alto: 80, listas: [0], pendientes: 0 }

async function abrir([width, height]: readonly [number, number], clips: object[]): Promise<Page> {
  const p = await (await navegador.newContext({ viewport: { width, height } })).newPage()
  p.setDefaultTimeout(ESPERA)
  const card = { id: 'c', title: 'Clips', description: '', cwd: '/p', produce: 'video', etapas: ETAPAS }
  const session = { id: 'uno', cardId: 'c', title: 'Mi video', model: 'claude', cwd: '/p', createdAt: 1, updatedAt: 1 }
  // tsx envuelve con `__name` las funciones con nombre, también las que se mandan a la página.
  await p.addInitScript('globalThis.__name = (f) => f')
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    const pide = (fin: string) => pathname.endsWith(fin)
    if (pathname === '/web/src/')
      return r.fulfill({
        contentType: 'text/html',
        // Un clip entra creciendo: aquí se mide ya entero.
        body: `<!doctype html><meta charset="utf-8"><style>${css} .clip { animation: none; }</style><div id="root"></div><script>window.caso = ${JSON.stringify({ card, session })}</script>`
      })
    if (pide('/historial')) return r.fulfill({ json: { events: [] } })
    if (pide('/etapas')) return r.fulfill({ json: { carpeta: '/p', etapas: ETAPAS, monitor: { renders: [] } } })
    if (pide('/recortes/tiras'))
      return r.fulfill({ json: { fuentes: Object.fromEntries(CON_TIRA.map((c) => [c.nombre, INDICE])) } })
    if (pide('/api/recortes'))
      return r.fulfill({ json: { proyecto: '/p', modo: 'clips', clips, estado: { estado: 'listo' }, huella: 'h1' } })
    // Con la letra de la app: lo que mide un globo de ayuda depende de ella.
    if (/\.(ttf|woff2)$/.test(pathname) && existsSync(join(RAIZ, pathname)))
      return r.fulfill({ path: join(RAIZ, pathname) })
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'no está' } }) : r.abort()
  })
  await p.goto('http://hermit.test/web/src/')
  await p.addScriptTag({ content: js })
  await p.locator('.clip-tira > span').first().waitFor({ state: 'attached' })
  assert.ok(await p.evaluate(() => document.fonts.load('500 11px Inter').then((f) => f.length)), 'la letra no cargó')
  return p
}

/** Cuánto pasa cada tira del borde de su clip, y lo que se puede correr por dentro. */
const sobras = (p: Page) =>
  p.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.pista-escenas .clip')].flatMap((c) => {
      const tira = c.querySelector('.clip-tira') as Element
      const borde = c.getBoundingClientRect().right - c.clientLeft
      const fin = Math.max(...[tira, ...tira.children].map((x) => x.getBoundingClientRect().right))
      // Las medidas de la página van en 1/64 de píxel, y las celdas, en píxeles enteros.
      const mal = fin - borde > 0.1 || tira.scrollWidth > tira.clientWidth
      return mal ? [`${c.dataset.id}: ${(fin - borde).toFixed(2)} px`] : []
    })
  )

for (const [caso, clips] of [
  ['un solo clip', [clip(1)]],
  ['varios: recortado, con transición, acelerado y una foto', VARIOS]
] as const)
  test(`la tira no pasa del borde de su clip a ningún zoom: ${caso}`, { skip }, async () => {
    const p = await abrir([1280, 800], [...clips])
    if (clips.length > 1) {
      // La transición, la velocidad y la foto están de verdad en la línea.
      const hay = ['.clip-union[aria-label^="Transición Fundido"]', '.clip-badges', '.clip-foto'].map((sel) =>
        p.locator(sel).count()
      )
      assert.deepEqual(await Promise.all(hay), [1, 1, 1])
    }
    const acercar = p.getByRole('button', { name: 'Acercar', exact: true })
    const mal: string[] = []
    const vistos = new Set<string>()
    for (let zoom = 0; ; zoom++) {
      // A lo largo de toda la línea: solo se dibujan los clips a la vista.
      for (let x = 0; ; x += 900) {
        const fin = await p.evaluate(async (x) => {
          const linea = document.querySelector('.linea-scroll') as Element
          linea.scrollLeft = x
          // Dos cuadros: el aviso del desplazamiento y lo que React dibuja con él.
          for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame)
          return x >= linea.scrollWidth - linea.clientWidth
        }, x)
        for (const s of await sobras(p)) mal.push(`zoom ${zoom}, ${s}`)
        for (const id of await p.locator('.pista-escenas .clip .clip-texto b').allTextContents()) vistos.add(id)
        if (fin) break
      }
      if (await acercar.isDisabled()) break
      await acercar.click()
    }
    assert.equal(vistos.size, clips.length)
    assert.deepEqual(mal, [])
    await p.context().close()
  })

for (const t of [
  [900, 600],
  [1280, 800],
  [1920, 1080]
] as const)
  test(`a ${t.join('×')}, nada de lo que se enfoca o se trae a la vista corre el estudio de lado`, {
    skip
  }, async () => {
    const p = await abrir(t, VARIOS)
    /** Lo corrido de `main` y de la página, que vuelven a 0 para el siguiente. */
    const corrido = () =>
      p.evaluate(() =>
        [document.querySelector('.main') as Element, document.documentElement, document.body].flatMap((e) => {
          const x = e.scrollLeft
          e.scrollLeft = 0
          return x ? [`${e.className || e.tagName}: ${x}`] : []
        })
      )
    const mal: string[] = []
    // Con el teclado, por todos los botones, hasta dar la vuelta.
    const enfocados = await p.locator('.main :is(button, input, [tabindex="0"])').count()
    for (let i = 0; i < enfocados; i++) {
      await p.keyboard.press('Tab')
      for (const x of await corrido()) mal.push(`Tab ${i}: ${x}`)
    }
    // El último clip y su tira, puestos a la vista de todas las maneras.
    for (const sel of ['.clip', '.clip-tira', '.clip-tira > span:last-child'])
      for (const inline of ['nearest', 'start', 'center', 'end'] as const) {
        await p
          .locator(`.pista-escenas ${sel}`)
          .last()
          .evaluate((e, inline) => e.scrollIntoView({ inline }), inline)
        for (const x of await corrido()) mal.push(`${sel} a ${inline}: ${x}`)
      }
    assert.deepEqual(mal, [])
    await p.context().close()
  })

test('los globos de los botones del zoom caben enteros en el estudio', { skip }, async () => {
  const p = await abrir([900, 600], VARIOS)
  const fuera = await p.evaluate(() => {
    const main = document.querySelector('.main') as Element
    // Aunque `main` recorte, lo que sobresale se cuenta en su ancho.
    return main.scrollWidth - main.clientWidth
  })
  assert.equal(fuera, 0)
  await p.context().close()
})

/** Cada marca de unión, como se lee y si va encendida (`con`). */
const marcas = (p: Page) =>
  p
    .locator('.clip-union')
    .evaluateAll((l) => l.map((m) => `${m.getAttribute('aria-label')}${m.classList.contains('con') ? ' (con)' : ''}`))

test('la marca de una unión dice lo que se exporta: un corte se lee como corte', { skip }, async () => {
  const p = await abrir(
    [1280, 800],
    [
      clip(1, { transicion: undefined }), // nada guardado
      clip(2), // el corte, elegido
      clip(3, { transicion: 'fade' }),
      clip(4, { cortes: [{ t: 2, transicion: 'giro' }], transicion: 'zoom' }), // partido: una dentro y otra después
      clip(5, { hasta: 0.3 }) // tan corto que la de antes no cabe: `unir.py` la quita
    ]
  )
  const CORTE = 'Elegir transición'
  assert.deepEqual(await marcas(p), [CORTE, CORTE, 'Transición Fundido (con)', 'Transición Giro (con)', CORTE])
  // Se ven distintas, no solo se leen.
  const colores = await p.locator('.clip-union').evaluateAll((l) => l.map((m) => getComputedStyle(m).borderColor))
  assert.equal(colores[0], colores[1])
  assert.notEqual(colores[1], colores[2])
  // Al cambiarla en el inspector, que sigue llamando «Corte» al corte.
  await p.locator('.clip-union').first().click()
  const elegir = async (nombre: string) => {
    await p
      .getByRole('radiogroup', { name: 'Transición entre bloques' })
      .getByRole('radio', { name: nombre, exact: true })
      .click()
    await p.locator('.rec-trans-head-info b', { hasText: nombre }).waitFor()
    return (await marcas(p))[0]
  }
  assert.equal(await elegir('Empuje'), 'Transición Empuje (con)')
  assert.equal(await elegir('Corte'), CORTE)
  await p.context().close()
})
