import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, afterEach, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { type Idioma, ponerIdioma } from '../../shared/idioma.ts'
import { categoriaPorNombre, nombreCategoria, ORDEN_CATEGORIAS, ordenCategoria } from '../../shared/tipos-musica.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * El panel Medios, la música y la portada en los dos idiomas: las categorías se ven traducidas y se guardan con su
 * palabra de siempre, y cambiar el idioma no pierde lo que se está escribiendo.
 */

afterEach(() => ponerIdioma('es-419'))

test('una categoría se enseña en el idioma de ahora, se guarda con su palabra y se ordena por lo que se ve', () => {
  assert.deepEqual(ORDEN_CATEGORIAS.map(nombreCategoria), ORDEN_CATEGORIAS, 'en español, su misma palabra')
  ponerIdioma('en')
  assert.deepEqual(ORDEN_CATEGORIAS.map(nombreCategoria), [
    'Energetic',
    'Background',
    'Neutral',
    'Cinematic',
    'General'
  ])
  for (const idioma of ['es-419', 'en', 'es-419-x-largo'] as const) {
    ponerIdioma(idioma)
    for (const c of ORDEN_CATEGORIAS) assert.equal(categoriaPorNombre(nombreCategoria(c)), c, `${c}, en ${idioma}`)
    for (const propia of ['Épica', 'toString', '']) {
      assert.equal(nombreCategoria(propia), propia)
      assert.equal(categoriaPorNombre(propia), propia)
    }
    assert.deepEqual(['Zen', 'General', 'Épica', 'De fondo', 'Drama', 'Enérgica'].sort(ordenCategoria), [
      'Enérgica',
      'De fondo',
      'General',
      'Drama',
      'Épica',
      'Zen'
    ])
  }
})

/*
 * Los componentes de verdad en Chromium, con un servidor de mentira que apunta lo que recibe. Sin Chromium se salta, como
 * `editor-ventana.test.ts`.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const PISTAS = [
  { nombre: 'a.mp3', titulo: 'Amanecer', categoria: 'De fondo', segundos: 61 },
  { nombre: 'b.mp3', titulo: 'Bruma', categoria: 'Épica' },
  { nombre: 'c.mp3', titulo: 'Cima', categoria: 'Enérgica' },
  { nombre: 'd.mp3', titulo: 'Duna', categoria: 'Background' }
]
const AJUSTES = {
  ajustes: {
    ...{ version: 1, propuesto: 'El del agente', titulo: 'El del agente', t: 1, fuente: null, color: null },
    ...{ tamano: 100, posicion: 0.5, contorno: 0.05, sombra: 0.5, resaltar: '' }
  },
  ...{ guardados: true, duracion: 10, fps: 30, vertical: true, fuente: null, version: 'v1' }
}

const PAGINA = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ponerIdioma } from '../../shared/idioma.ts'
import { Musica } from './Musica'
import { SelectorMusica } from './MusicaSelector'
import { PanelMedios } from './PanelMedios'
import { usePortada } from './EditorPortada'
import { PortadaClip } from './PortadaClip'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
const nada = () => {}
const DONDE = { sesion: 's' }
const INFO = { existe: false, vertical: true }
window.ponerIdioma = ponerIdioma
window.elegidas = []
function Selector() {
  const [valor, setValor] = useState('auto')
  return <SelectorMusica card={{ musica: true, musicaPistas: true }} pistas={window.pistas} valor={valor}
    onCambio={(v) => { window.elegidas.push(v); setValor(v) }} />
}
function Portada() {
  const p = usePortada('s', DONDE, INFO, false)
  return <>{p.info && <PortadaClip portada={p.info} onAbrir={p.abrir} />}{p.nodo}</>
}
const VISTAS = {
  opciones: () => <Musica />,
  selector: () => <Selector />,
  panel: () => <PanelMedios donde={DONDE} urlDe={(s) => s} fuentes={[]} onAudio={(m) => window.elegidas.push(m.id)} onTexto={(p) => window.elegidas.push(p)}
    onTransicion={nada} onEfecto={nada} unionElegida={false} />,
  portada: () => <Portada />
}
const Vista = VISTAS[window.vista]
createRoot(document.getElementById('root')).render(<Vista />)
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

type Abierta = { p: Page; pedidas: { ruta: string; cuerpo?: unknown }[]; poner(i: Idioma): Promise<void> }
async function abrir(vista: 'opciones' | 'selector' | 'panel' | 'portada', idioma: Idioma): Promise<Abierta> {
  const p = await (await navegador.newContext({ viewport: { width: 900, height: 600 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  const pedidas: Abierta['pedidas'] = []
  // tsx envuelve con `__name` las funciones con nombre, también las que se mandan a la página.
  await p.addInitScript('globalThis.__name = (f) => f')
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><style>${css}</style><div id="root"></div><script>Object.assign(window, ${JSON.stringify({ vista, pistas: PISTAS })})</script>`
      })
    if (!pathname.startsWith('/api/')) return r.abort()
    pedidas.push({ ruta: pathname, cuerpo: r.request().postDataJSON() ?? undefined })
    if (pathname === '/api/musica') return r.fulfill({ json: { pistas: PISTAS } })
    if (pathname === '/api/recortes/portada/ajustes') return r.fulfill({ json: AJUSTES })
    if (pathname === '/api/recortes/sonidos') return r.fulfill({ json: { sonidos: [] } })
    if (pathname === '/api/musica/categoria') return r.fulfill({ json: { ok: true } })
    return r.fulfill({ status: 404, json: { error: 'sin servidor' } })
  })
  await p.goto('http://hermit.test/')
  const fallo = new Promise<never>((_, mal) => p.once('pageerror', mal))
  fallo.catch(() => {})
  await p.addScriptTag({ content: js })
  const poner = (i: Idioma) =>
    p.evaluate((i) => (window as unknown as { ponerIdioma(i: string): void }).ponerIdioma(i), i)
  await poner(idioma)
  await Promise.race([p.waitForSelector('#root > *'), fallo])
  return { p, pedidas, poner }
}
const elegidas = (p: Page) => p.evaluate(() => (window as unknown as { elegidas: string[] }).elegidas)

test('Opciones → Música en inglés: la categoría se ve en inglés y se guarda con su palabra', { skip }, async () => {
  const { p, pedidas, poner } = await abrir('opciones', 'en')
  await p.getByText('Music library', { exact: true }).waitFor()
  const titulos = p.locator('.musica-cat')
  // El título de la página sale antes de que lleguen las pistas.
  await titulos.first().waitFor()
  assert.deepEqual(await titulos.allTextContents(), ['Energetic', 'Background', 'Background', 'Épica'])
  const de = (titulo: string) => p.locator('.musica-item', { hasText: titulo }).locator('.musica-categoria')
  assert.equal(await de('Amanecer').inputValue(), 'Background')
  assert.deepEqual(
    await p.locator('#musica-categorias option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value)),
    ['Energetic', 'Background', 'Background', 'Épica']
  )

  const mandadas = () => pedidas.filter((x) => x.ruta === '/api/musica/categoria').map((x) => x.cuerpo)
  // Pasar por una sin cambiarla no manda nada, tampoco por la propia que se llama como otra traducida.
  for (const titulo of ['Amanecer', 'Duna']) {
    await de(titulo).focus()
    await p.keyboard.press('Enter')
  }
  assert.deepEqual(mandadas(), [])
  await de('Bruma').fill('Background')
  // Se espera a lo que se comprueba, desde antes de Enter; su respuesta sale cuando el pedido ya está apuntado.
  const guardada = p.waitForResponse('**/api/musica/categoria')
  await p.keyboard.press('Enter')
  await guardada
  assert.deepEqual(mandadas(), [{ pista: 'b.mp3', categoria: 'De fondo' }])

  // Lo que se ve se busca como se ve.
  await p.getByRole('textbox', { name: 'Search for a track' }).fill('energetic')
  assert.deepEqual(await titulos.allTextContents(), ['Energetic'])
  await p.getByRole('button', { name: 'Clear search' }).click()

  // Con una a medio escribir, el idioma cambia lo demás y esa se queda.
  await de('Cima').fill('Mi nue')
  await poner('es-419')
  await p.getByText('Biblioteca de música', { exact: true }).waitFor()
  assert.equal(await de('Cima').inputValue(), 'Mi nue')
  assert.equal(await de('Amanecer').inputValue(), 'De fondo')
  assert.equal(mandadas().length, 1)
  assert.ok(await de('Cima').evaluate((e) => e === document.activeElement))
})

test('el compositor en inglés: los grupos se ven en inglés y elegir manda el mismo archivo', { skip }, async () => {
  const { p, poner } = await abrir('selector', 'en')
  const boton = p.getByRole('button', { name: 'Background music' })
  assert.equal(await boton.innerText(), 'Music: Automatic')
  await boton.click()
  await p.getByText('Energetic', { exact: true }).waitFor()
  await p.getByText('Amanecer').click()
  assert.deepEqual(await elegidas(p), ['a.mp3'])
  await poner('es-419')
  await p.getByText('Música: Amanecer').waitFor()
})

test('el panel Medios en inglés: las pestañas, y poner algo manda el mismo id', { skip }, async () => {
  const { p, pedidas, poner } = await abrir('panel', 'en')
  if (await p.locator('.medios.plegado').count()) await p.getByRole('button', { name: 'Open the media panel' }).click()
  assert.deepEqual(await p.locator('.medios-pestanas > button:not(.medios-plegar)').allInnerTexts(), [
    'Project',
    'Images',
    'Music',
    'Sounds',
    'Text',
    'Transitions',
    'Effects'
  ])
  await p.getByRole('button', { name: 'Music', exact: true }).click()
  if (await p.locator('.medios.plegado').count()) await p.getByRole('button', { name: 'Music', exact: true }).click()
  await p.getByRole('button', { name: 'Add “Amanecer” at the playhead' }).click()
  await p.getByRole('button', { name: 'Text', exact: true }).click()
  await p.getByRole('button', { name: 'Add a “Label” text at the playhead' }).click()
  assert.deepEqual(await elegidas(p), ['a.mp3', 'etiqueta'])

  // Los sonidos llegan con sus nombres del servidor: con otro idioma se piden otra vez.
  await p.getByRole('button', { name: 'Sounds', exact: true }).click()
  await p.getByText('There are no sounds.').waitFor()
  const pedidos = () => pedidas.filter((x) => x.ruta === '/api/recortes/sonidos').length
  assert.equal(pedidos(), 1)
  // El aviso se traduce antes de que salga el pedido: se espera a los dos.
  const otraVez = p.waitForResponse('**/api/recortes/sonidos')
  await poner('es-419')
  await otraVez
  await p.getByText('No hay sonidos.').waitFor()
  assert.equal(pedidos(), 2)
})

test('cambiar el idioma con una portada a medias no pierde nada', { skip }, async () => {
  const { p, pedidas, poner } = await abrir('portada', 'es-419')
  await p.getByRole('button', { name: 'Añadir portada' }).click()
  await p.getByRole('tab', { name: 'Cuadro del video' }).click()
  const titulo = p.locator('#portada-texto')
  await titulo.fill('Mi título a medias')
  await p.getByRole('button', { name: 'título', exact: true }).click()
  await p.locator('#portada-sombra').fill('0.25')
  await titulo.evaluate((e: HTMLInputElement) => {
    e.focus()
    e.setSelectionRange(3, 9)
  })
  const antes = pedidas.filter((x) => x.ruta === '/api/recortes/portada/ajustes').length

  await poner('en')
  await p.getByRole('heading', { name: 'Cover' }).waitFor()
  assert.equal(await p.locator('label[for="portada-texto"]').innerText(), 'Title')
  assert.equal(await p.getByRole('tab', { name: 'Video frame' }).getAttribute('aria-selected'), 'true')
  assert.deepEqual(
    await titulo.evaluate((e: HTMLInputElement) => [
      e.value,
      e.selectionStart,
      e.selectionEnd,
      e === document.activeElement
    ]),
    ['Mi título a medias', 3, 9, true]
  )
  assert.equal(await p.locator('#portada-sombra').inputValue(), '0.25')
  assert.equal(await p.locator('.portada-palabras .on').innerText(), 'título')
  assert.equal(
    pedidas.filter((x) => x.ruta === '/api/recortes/portada/ajustes').length,
    antes,
    'los ajustes no se vuelven a leer: pisarían lo escrito'
  )
})
