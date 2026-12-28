import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import type { Browser } from 'playwright-core'
import { cardEnPantalla } from '../../server/cards.ts'
import { readCards } from '../../server/skills.ts'
import type { Canal, EstadoNichos, MedidaNicho, NichoMedido } from '../../shared/types.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * «Buscar un nicho» en la app entera y en Chromium, con el servidor simulado y nichos inventados: de las preguntas al
 * canal. No nace ningún hilo ni sale nada a la red. Sin Chromium se salta.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
const APP = join(import.meta.dirname, '..', '..')
const CARDS = readCards(join(APP, 'cards.json'), APP).map(cardEnPantalla)

const FAROS: Canal = {
  ...{ id: 'faros', nombre: 'Faros', formato: 'vertical', publico: 'Gente', meta: 'Ganar por vistas' },
  ...{ semillas: ['faros'], vecinos: [], referencias: [], creado: 1 }
}
const VACIO: EstadoNichos = {
  ...{ respuestas: null, nichos: null, trabajo: null, lecturas: 0, minutos: [0, 0] },
  ...{ api: false, ytdlp: true, meta: false, otrasRedes: false }
}
const RESPUESTAS = { gusta: 'barcos', camara: '', idioma: '', formato: '', tiempo: '' } as const
const MEDIDA: MedidaNicho = {
  ...{ red: 'youtube', resultados: 24, mediana: 31_000, cuentas: 6, medidos: 54, superan: 5, cuentasQueSuperan: 5 },
  ...{ chicas: 2, conFecha: 5, recientes: 4, espanol: 20, medianaEspanol: 21_000, otros: 12, medianaOtros: 38_000 },
  ...{ sinIdioma: 3, conIdioma: 20, enEspanol: 18, pocaMuestra: false }
}
const nicho = (id: string, nombre: string, x: Partial<NichoMedido> = {}): NichoMedido => ({
  ...{
    id,
    nombre,
    publico: 'Curiosos',
    porque: 'Te gustan los barcos.',
    semillas: ['a b'],
    otroIdioma: [],
    vecinos: []
  },
  ...{ estilos: ['video-top'], medidas: [MEDIDA], faltan: 0, pocaMuestra: false, ejemplos: [], hasta: 1.79e12 },
  ...{ aFavor: ['Lo lograron varias cuentas.'], enContra: ['Ya hay mucho en español.'] },
  ...x
})
const SIN_MEDIR = { medidas: [], faltan: 3, hasta: undefined, aFavor: [], enContra: [] }
const PROPUESTOS: EstadoNichos = {
  ...VACIO,
  ...{ respuestas: RESPUESTAS, lecturas: 40, minutos: [2, 4] },
  nichos: [nicho('n1', 'Naufragios', SIN_MEDIR), nicho('n2', 'Mapas', SIN_MEDIR)]
}
const MEDIDOS: EstadoNichos = {
  ...VACIO,
  respuestas: RESPUESTAS,
  nichos: [
    nicho('n1', 'Naufragios'),
    nicho('n2', 'Mapas', { estilos: [], pocaMuestra: true, medidas: [{ ...MEDIDA, pocaMuestra: true }] })
  ]
}

let navegador: Browser
let js = ''
let css = ''
before(async () => {
  if (skip) return
  const [r, b] = await Promise.all([
    build({
      stdin: {
        contents: `
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { empezarIdioma } from './idioma'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
empezarIdioma(document.documentElement)
createRoot(document.getElementById('root')).render(<App />)`,
        resolveDir: import.meta.dirname,
        loader: 'tsx'
      },
      bundle: true,
      write: false,
      outdir: 'sin-escribir',
      format: 'esm',
      jsx: 'automatic',
      logLevel: 'silent',
      external: ['*.ttf', '*.woff2', '*.svg', '*.png', '*.webp'],
      define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' }
    }),
    chromium.launch({ executablePath: CHROME })
  ])
  navegador = b
  const hoja = (f: { path: string }) => f.path.endsWith('.css')
  css = r.outputFiles.find(hoja)!.text
  js = r.outputFiles.find((f) => !hoja(f))!.text
})
after(() => navegador?.close())

/** Ideas con ese estado de la búsqueda. `pedidos`: lo que se mandó al servidor, sin `/api/ideas/`. */
async function abrir(estado: EstadoNichos, { canales = [FAROS], abierto = '_nichos', ancho = 1100 } = {}) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 800 } })
  const p = await contexto.newPage()
  p.setDefaultTimeout(ESPERA)
  const pedidos: [string, Record<string, unknown>][] = []
  const servidor = { estado }
  await p.addInitScript(
    `for (const [k, v] of Object.entries({ bienvenida: '1', grupoEstilos: '""', idioma: 'es-419' })) localStorage.setItem(k, v)`
  )
  await p.routeWebSocket('**/ws', () => {})
  const models = [{ id: 'uno', label: 'Uno', efforts: ['low', 'high'], defaultEffort: 'high' }]
  const RESPUESTAS_API: Record<string, unknown> = {
    '/api/state': { cards: CARDS, sessions: [], models, app: '/x', version: '0', avances: {}, idioma: 'es-419' },
    '/api/claude/cuenta': { conectada: true },
    '/api/requisitos': [],
    '/api/previas': {},
    '/api/ideas': { canales, trabajando: [] },
    '/api/ideas/_nichos/tiktok': { abierto: false, cuenta: null, instagram: null }
  }
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root { height: 100%; }</style><div id="root"></div>`
      })
    if (r.request().method() === 'POST') {
      pedidos.push([pathname.replace('/api/ideas/', ''), r.request().postDataJSON()])
      return r.fulfill({ json: pathname.endsWith('/elegir') ? FAROS : { ok: true } })
    }
    if (pathname === '/api/ideas/_nichos') return r.fulfill({ json: servidor.estado })
    if (pathname in RESPUESTAS_API) return r.fulfill({ json: RESPUESTAS_API[pathname] })
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'no' } }) : r.abort()
  })
  await p.goto(`http://hermit.test/#/ideas/${abierto}`)
  await p.addScriptTag({ type: 'module', content: js })
  await p.locator('.ideas-canales').waitFor()
  return { p, pedidos, servidor }
}

test('sin ningún canal, la página invita a buscar un nicho, y «Me da igual» basta para empezar', { skip }, async () => {
  const { p, pedidos } = await abrir(VACIO, { canales: [], abierto: '' })
  await p.locator('.entrevista-invita').getByRole('button', { name: 'Buscar un nicho' }).click()
  // Solo con el teclado: una pregunta contestada y el resto como venía.
  const voz = p.getByRole('radio', { name: 'Solo mi voz' })
  await voz.focus()
  await p.keyboard.press('Enter')
  assert.equal(await voz.getAttribute('aria-checked'), 'true')
  assert.equal(await p.getByRole('radio', { name: 'Me da igual', checked: true }).count(), 3)
  await p.getByRole('button', { name: 'Proponer nichos' }).click()
  await p.waitForFunction(() => localStorage.getItem('nichos-respuestas') === null)
  assert.deepEqual(pedidos, [
    [
      '_nichos/proponer',
      {
        respuestas: { gusta: '', camara: 'voz', idioma: '', formato: '', tiempo: '' },
        ...{ model: 'uno', effort: 'high' }
      }
    ]
  ])
  await p.context().close()
})

test('lo contestado a medias sigue ahí al volver', { skip }, async () => {
  const { p } = await abrir(VACIO)
  await p.getByLabel('¿Qué te gusta, o de qué sabes?').fill('relojes')
  await p.getByRole('button', { name: 'Faros' }).click()
  await p.locator('.nicho-buscar').click()
  assert.equal(await p.getByLabel('¿Qué te gusta, o de qué sabes?').inputValue(), 'relojes')
  await p.context().close()
})

test('antes de medir dice cuánto tarda, y se puede quitar uno y poner el tuyo', { skip }, async () => {
  const { p, pedidos } = await abrir(PROPUESTOS)
  await p.getByText('entre 2 y 4 minutos').waitFor()
  assert.equal(await p.getByRole('button', { name: 'Elegir este nicho' }).count(), 0)
  await p.getByRole('button', { name: 'Quitar Mapas' }).click()
  await p.getByLabel('De qué serían los videos').fill('Relojes')
  await p.getByLabel(/Cómo lo buscaría la gente/).fill('reparar un reloj, relojes viejos')
  await p.getByRole('button', { name: 'Añadir' }).click()
  await p.waitForFunction(() => !(document.querySelector('.nicho-tuyo input') as HTMLInputElement).value)
  await p.getByRole('button', { name: 'Medir los nichos' }).click()
  await p.waitForFunction(() => !(document.querySelector('.ideas-bloque .primary') as HTMLButtonElement).disabled)
  assert.deepEqual(pedidos, [
    ['_nichos/quitar', { nichoId: 'n2' }],
    ['_nichos/sumar', { nombre: 'Relojes', semillas: ['reparar un reloj', ' relojes viejos'] }],
    ['_nichos/medir', {}]
  ])
  await p.context().close()
})

test('la comparación enseña cada cifra con su muestra, y elegir uno abre su canal', { skip }, async () => {
  const { p, pedidos } = await abrir(MEDIDOS)
  const uno = p.getByRole('article', { name: 'Naufragios' })
  const texto = await uno.innerText()
  for (const t of ['31 mil', 'De 24 resultados', 'De 54 videos', 'De 6 cuentas', '3 sin saber', 'A favor', 'En contra'])
    assert.ok(texto.includes(t), t)
  assert.match(texto, /Medido el/)
  assert.match(texto, /Hermit puede hacerlo con/)
  await p.getByText(/Ordenados por/).waitFor()
  const poco = await p.getByRole('article', { name: 'Mapas' }).innerText()
  assert.match(poco, /Poca muestra/)
  assert.match(poco, /Ningún estilo de Hermit/)
  await uno.getByRole('button', { name: 'Elegir este nicho' }).click()
  await p.waitForFunction(() => location.hash.endsWith('/ideas/faros'))
  assert.deepEqual(pedidos, [['_nichos/elegir', { nichoId: 'n1' }]])
  await p.context().close()
})

test('buscar otros pregunta antes de quitar unas cifras', { skip }, async () => {
  const { p, pedidos } = await abrir(MEDIDOS)
  await p.getByRole('button', { name: 'Buscar otros' }).click()
  assert.equal(await p.getByLabel('¿Qué te gusta, o de qué sabes?').inputValue(), 'barcos')
  await p.getByRole('button', { name: 'Proponer nichos' }).click()
  const dialogo = p.getByRole('dialog')
  await dialogo.getByText(/Se quitan los nichos de ahora/).waitFor()
  assert.equal(pedidos.length, 0)
  await dialogo.getByRole('button', { name: 'Buscar otros' }).click()
  await dialogo.waitFor({ state: 'detached' })
  assert.equal(pedidos[0][0], '_nichos/proponer')
  await p.context().close()
})

test('mientras mide se puede detener; detenido, se sigue', { skip }, async () => {
  const trabajo = {
    canalId: '_nichos',
    estado: 'trabajando' as const,
    empezo: Date.now(),
    pasos: [],
    hecho: 1,
    total: 9
  }
  const { p, pedidos, servidor } = await abrir({
    ...MEDIDOS,
    lecturas: 20,
    trabajo: { ...trabajo, fase: 'Mapas · Buscando «mapas»' }
  })
  await p.getByText('Mapas · Buscando «mapas»').waitFor()
  servidor.estado = { ...servidor.estado, trabajo: { ...trabajo, estado: 'detenido', fase: '', termino: Date.now() } }
  await p.getByRole('button', { name: 'Detener' }).click()
  await p.getByRole('button', { name: 'Medir lo que falta' }).waitFor()
  assert.deepEqual(pedidos, [['_nichos/detener', {}]])
  await p.context().close()
})

for (const ancho of [600, 420])
  test(`a ${ancho} px nada se sale de la página`, { skip }, async () => {
    for (const estado of [VACIO, PROPUESTOS, MEDIDOS]) {
      const { p } = await abrir(estado, { ancho })
      await p.locator('.ideas-bloque').first().waitFor()
      const fuera = await p.evaluate(() => {
        const caja = document.querySelector('.ideas')!.getBoundingClientRect()
        return [...document.querySelectorAll('.ideas *')].filter(
          (e) => e.getBoundingClientRect().right > caja.right + 1
        ).length
      })
      assert.equal(fuera, 0)
      await p.context().close()
    }
  })
