import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import type { Idioma } from '../../shared/idioma.ts'
import type { OverlayTexto } from '../../shared/recortes.ts'
import { ESPERA } from './navegador-de-prueba.ts'
import { en } from './textos/editor/en.ts'
import { es } from './textos/editor/es.ts'
import { es as lineaEs } from './textos/linea/es.ts'

/**
 * El inspector de una foto o un clip del estilo (issue 662) en Chromium, con sus hojas y un servidor de mentira que
 * apunta lo que recibe. El cambio pasa por `cambiarMaterial`, como en el Editor. Sin Chromium se salta.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const PAGINA = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ponerIdioma } from '../../shared/idioma'
import { cambiarMaterial } from '../../shared/recortes-acciones'
import { MaterialDelEstilo } from './Editor'
import { LineaDeTiempo } from './LineaDeTiempo'
import { crearReloj } from './Monitor'
import { ToastContainer } from './Toast'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
ponerIdioma(window.caso.idioma)
function Pagina() {
  const [p, setP] = useState({ textos: [window.caso.fila] })
  window.fila = p.textos[0]
  return <div className="rec-inspector" style={{ width: window.caso.ancho ?? 280 }}>
    <MaterialDelEstilo donde={{ sesion: 's' }} fila={p.textos[0]} desde={1} hasta={4} enOtroMomento={!!window.caso.otro}
      cambiar={(m) => setP((q) => cambiarMaterial(q, 'aaaaaaaa-111111', m))} />
    <ToastContainer />
  </div>
}
const nada = () => {}
const Linea = () => <LineaDeTiempo sessionId="s" duracion={4} gesto={false} reloj={crearReloj()} playing={false} escenas={[]} piezas={[]} pistas={[]}
  audios={[]} textos={window.caso.linea} sinEscenas="" onIr={nada} onRango={nada} onEscena={nada} onPieza={nada} editar={{ alLado: nada }} />
createRoot(document.getElementById('root')).render(window.caso.linea ? <Linea /> : <Pagina />)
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

const FILA: OverlayTexto = {
  id: 'c1',
  ref: true,
  capa: 'material',
  texto: 'foto.jpg',
  desde: 1,
  hasta: 4,
  hueco: 'aaaaaaaa-111111'
}
const FOTO = { src: 'tuyo/medio-0123456789abcdef.jpg', tipo: 'foto', nombre: 'yo.jpg', ancho: 900, alto: 1600 } as const
const CLIP = {
  src: 'tuyo/medio-0123456789abcdef.mp4',
  tipo: 'clip',
  nombre: 'mar.mp4',
  ancho: 1080,
  alto: 1920,
  dura: 2
} as const
type Caso = {
  fila?: Partial<OverlayTexto>
  llega?: object
  estado?: number
  idioma?: Idioma
  otro?: boolean
  linea?: object[]
  ancho?: number
}
async function abrir(caso: Caso = {}) {
  const p = await (await navegador.newContext({ viewport: { width: 700, height: 700 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  const pedidas: { ruta: string; q: Record<string, string>; cuerpo: string }[] = []
  await p.addInitScript('globalThis.__name = (f) => f')
  await p.route('**/*', (r) => {
    const url = new URL(r.request().url())
    if (url.pathname === '/') {
      const c = JSON.stringify({ idioma: 'es-419', ...caso, fila: { ...FILA, ...caso.fila } })
      const body = `<!doctype html><meta charset="utf-8"><style>${css}</style><div id="root"></div><script>window.caso = ${c}</script>`
      return r.fulfill({ contentType: 'text/html', body })
    }
    if (url.pathname === '/api/piezas')
      return r.fulfill({ json: { piezas: [{ tipo: 'imagen', ruta: '/g/sol.png', titulo: 'Sol', t: 1 }] } })
    if (url.pathname.startsWith('/api/recortes/')) {
      const q = Object.fromEntries(url.searchParams)
      pedidas.push({ ruta: url.pathname, q, cuerpo: r.request().postData() ?? '' })
      return r.fulfill({ status: caso.estado ?? 200, json: caso.llega ?? { ok: true, material: FOTO } })
    }
    return r.abort()
  })
  await p.goto('http://hermit.test/')
  await p.addScriptTag({ content: js })
  await p.waitForSelector(caso.linea ? '.texto-clip' : '.rec-material')
  return { p, pedidas }
}
const material = (p: Page) =>
  p.evaluate(() => (window as unknown as { fila: { material?: Record<string, unknown> } }).fila.material)
const subir = (p: Page, name: string) =>
  p.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from('x') })

test('una foto de la computadora: se sube, llena su sitio, se encuadra y se restaura', { skip }, async () => {
  const { p, pedidas } = await abrir({ fila: { soloFoto: true }, otro: true })
  assert.match(await p.innerText('.rec-material'), /solo va una foto/)
  assert.match(await p.innerText('.rec-material'), /otro momento/)
  assert.doesNotMatch((await p.getAttribute('input[type=file]', 'accept')) ?? '', /mp4/)
  await subir(p, 'yo.jpg')
  await p.waitForSelector('.rec-capa-cambiada')
  assert.equal(pedidas[0].ruta, '/api/recortes/importar')
  assert.deepEqual(pedidas[0].q, { sesion: 's', nombre: 'yo.jpg', para: 'material' })
  assert.deepEqual(await material(p), { ...FOTO, x: 0.5, y: 0.5, zoom: 1, unico: true })
  // Una foto no empieza en ningún segundo.
  assert.equal(await p.getByLabel(es.materialDesde).count(), 0)
  await p.getByLabel(es.materialAcercar).fill('180')
  await p.getByLabel(es.materialY).fill('20')
  assert.deepEqual(await material(p), { ...FOTO, x: 0.5, y: 0.2, zoom: 1.8, unico: true })
  await p.getByRole('button', { name: es.materialRestaurar }).click()
  assert.equal(await material(p), undefined)
  await p.context().close()
})

test('un clip corto lo dice, y se elige dónde empieza', { skip }, async () => {
  const { p } = await abrir({ llega: { ok: true, material: CLIP } })
  await subir(p, 'mar.mp4')
  // Su sitio dura 3 s, y él 2.
  assert.equal(await p.innerText('.rec-aviso'), es.materialCorto('1'))
  const desde = p.getByLabel(es.materialDesde)
  await desde.fill('0,5')
  await desde.press('Enter')
  assert.equal((await material(p))?.desde, 0.5)
  assert.equal(await p.innerText('.rec-aviso'), es.materialCorto('1,5'))
  await p.context().close()
})

test('un clip no entra donde va una foto, y lo que rechaza el servidor se dice', { skip }, async () => {
  for (const [caso, dice] of [
    [{ fila: { soloFoto: true }, llega: { ok: true, material: CLIP } }, es.materialSoloFoto],
    [{ estado: 400, llega: { error: 'No es una foto' } }, 'No es una foto']
  ] as const) {
    const { p } = await abrir(caso)
    await subir(p, 'x.mp4')
    assert.equal(await p.innerText('.hermit-toast-desc'), dice)
    assert.equal(await material(p), undefined)
    await p.context().close()
  }
})

test('una de Mis imágenes se copia al proyecto', { skip }, async () => {
  const { p, pedidas } = await abrir()
  await p.getByRole('button', { name: es.materialMisImagenes }).click()
  assert.match(await p.innerText('.elegir-img'), new RegExp(es.materialElegirAyuda))
  await p.locator('button.elegir-img-tile').click()
  await p.waitForSelector('.rec-capa-cambiada')
  assert.equal(await p.locator('.elegir-img').count(), 0)
  assert.equal(pedidas[0].ruta, '/api/recortes/medio')
  assert.deepEqual(JSON.parse(pedidas[0].cuerpo), { sesion: 's', origen: 'imagen-material', id: '/g/sol.png' })
  await p.context().close()
})

test('si falta el archivo, o el agente cambió lo que había, se dice, en los dos idiomas', { skip }, async () => {
  for (const [idioma, t] of [
    ['es-419', es],
    ['en', en]
  ] as const) {
    const falta = await abrir({ idioma, fila: { material: { ...FOTO, x: 0.5, y: 0.5, zoom: 1 }, falta: true } })
    assert.equal(await falta.p.innerText('.rec-aviso'), t.materialFalta('yo.jpg'))
    const suelto = await abrir({ idioma, fila: { sinSitio: 'yo.jpg' }, ancho: 200 })
    assert.equal(await suelto.p.innerText('.rec-aviso'), t.materialSinSitio('yo.jpg'))
    await Promise.all([falta.p.context().close(), suelto.p.context().close()])
  }
})

test('en un inspector angosto nada se sale ni se pisa, en los dos idiomas', { skip }, async () => {
  for (const idioma of ['es-419', 'en'] as const) {
    const { p } = await abrir({ idioma, ancho: 188, fila: { material: { ...CLIP, x: 0.5, y: 0.5, zoom: 1 } } })
    const medidas = await p.evaluate(() => {
      const caja = document.querySelector('.rec-material')
      const texto = document.createRange()
      texto.selectNodeContents(document.querySelector('.rec-capa-cambiada > span') as Element)
      const boton = document.querySelector('.rec-capa-cambiada > button')?.getBoundingClientRect() as DOMRect
      const pisa = [...texto.getClientRects()].some(
        (r) => r.right > boton.left && r.left < boton.right && r.bottom > boton.top && r.top < boton.bottom
      )
      return { sobra: caja ? caja.scrollWidth - caja.clientWidth : -1, pisa }
    })
    assert.deepEqual(medidas, { sobra: 0, pisa: false }, idioma)
    await p.context().close()
  }
})

test('en la línea de tiempo, lo que se cambia lo dice; lo que aún no, sigue como antes', { skip }, async () => {
  const fila = { tipo: 'texto', capa: 'material', texto: 'a.jpg', desde: 0, hasta: 3, fija: true }
  const linea = [
    { ...fila, id: 'a', seCambia: true },
    { ...fila, id: 'b', seCambia: true, cambiada: true, aviso: es.faltaSuArchivo },
    { ...fila, id: 'c' }
  ]
  const { p } = await abrir({ linea })
  const dice = await p.locator('.texto-clip').evaluateAll((t) => t.map((x) => x.getAttribute('title')))
  assert.deepEqual(dice, [
    lineaEs.capaSeCambia('a.jpg'),
    `${lineaEs.capaSeCambia('a.jpg')} · ${es.faltaSuArchivo}`,
    lineaEs.capaFija('a.jpg')
  ])
  await p.context().close()
})
