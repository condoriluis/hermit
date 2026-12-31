import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import type { Browser, Page } from 'playwright-core'
import { ponerIdioma } from '../../shared/idioma.ts'
import type { AvanceCorto, SessionMeta } from '../../shared/types.ts'
import { vistaDeLote, vistaDeVideo } from './Barra.tsx'

/**
 * El marco (cabecera y barra lateral) medido en Chromium con las hojas de verdad, en cada tamaño de ventana. El HTML es el
 * de Cabecera.tsx y App.tsx, sin lo que no ocupa sitio. Sin Chromium se salta: aquí no se instala ni se baja nada.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const CSS = ['tokens.css', 'styles.css', 'Barra.css', 'Marco.css']
  .map((f) => readFileSync(join(import.meta.dirname, f), 'utf8'))
  .join('\n')
  .replace(/@font-face\s*\{[^}]*\}/g, '')

const boton = '<button class="topbar-btn"><svg class="ico"></svg></button>'
const cabecera = (mac: boolean, novedad: string) => `
  <header class="topbar${mac ? ' maca' : ''}">
    <div class="topbar-izq"><button class="topbar-brand"><img alt=""><span>Hermit</span></button>${boton.repeat(3)}</div>
    <label class="topbar-buscar"><svg class="ico"></svg><input placeholder="Buscar"><kbd>Ctrl K</kbd></label>
    <div class="topbar-der">${boton}${novedad}
      <button class="creditos-pill"><span class="flow-dot"></span><span>1240<span class="creditos-palabra"> créditos</span></span></button>
      ${boton.repeat(3)}
      ${mac ? '' : '<div class="ventana-ctrls"><button></button><button></button><button></button></div>'}
    </div>
  </header>`
const PILDORA = '<button class="topbar-update"><svg></svg>Nueva versión · 0.8.0-alpha.12</button>'
const BAJANDO =
  '<span class="muted small pie-nota">Sin internet: Hermit 0.8.0-alpha.12 sigue bajando cuando vuelva</span>'

const fila = '<button class="session-row"><span class="session-title">Un hilo</span></button>'
const barra = (buscando = false) => `
  <div class="cuerpo"><aside class="sidebar">
    <button class="new-chat primario">Nuevo chat</button><div class="nav-grupo">Crear</div>
    ${'<button class="new-chat">Mis videos</button>'.repeat(8)}
    <div class="avisos-redes"></div>
    <div class="sessions${buscando ? ' buscando' : ''}">${fila.repeat(60)}</div>
    <div class="estado-barra estado-pie"><div class="estado-izq">En línea</div></div>
  </aside><main class="main"></main></div>`

let navegador: Browser
let pagina: Page
before(async () => {
  if (skip) return
  navegador = await chromium.launch({ executablePath: CHROME })
  pagina = await navegador.newPage()
})
after(() => navegador?.close())

async function poner(cuerpo: string, width: number, height: number) {
  await pagina.setViewportSize({ width, height })
  await pagina.setContent(`<style>${CSS}</style><div id="root"><div class="app">${cuerpo}</div></div>`)
}
const caja = async (sel: string) => (await pagina.locator(sel).first().boundingBox())!

test('la cabecera no tapa ni saca nada de la ventana, con la píldora o bajando una versión, en Windows, Linux y Mac', {
  skip
}, async () => {
  for (const mac of [false, true])
    for (const novedad of ['', PILDORA, BAJANDO]) {
      await poner(cabecera(mac, novedad), 1280, 800)
      for (const width of [450, 500, 600, 720, 750, 899, 900, 960, 980, 1024, 1160, 1280, 1440, 2560]) {
        await pagina.setViewportSize({ width, height: 800 })
        const mal = await pagina.evaluate(() => {
          const piezas = [...document.querySelectorAll('.topbar-izq > *, .topbar-buscar, .topbar-der > *')]
            .map((e) => ({ clase: e.className, r: e.getBoundingClientRect() }))
            .filter((p) => p.r.width)
          return piezas.flatMap(({ clase, r }, i) => {
            const sigue = piezas[i + 1]
            return [
              ...(r.left < 0 || r.right > innerWidth ? [`${clase} se sale`] : []),
              ...(sigue && r.right > sigue.r.left + 0.5 ? [`${clase} pisa ${sigue.clase}`] : [])
            ]
          })
        })
        assert.deepEqual(mal, [], `a ${width}${mac ? ', en Mac' : ''}`)
      }
    }
})

test('por debajo de 900 px buscar es un icono que se vuelve caja al enfocarlo y mientras tenga texto', {
  skip
}, async () => {
  for (const width of [600, 899]) {
    await poner(cabecera(false, PILDORA), width, 600)
    assert.equal((await caja('.topbar-buscar')).width, 28)
    await pagina.locator('.topbar-buscar input').focus()
    assert.ok((await caja('.topbar-buscar input')).width > 60, `a ${width} no hay sitio para escribir`)
    await pagina.locator('.topbar-buscar input').fill('faro')
    await pagina.locator('.topbar-buscar input').blur()
    assert.ok((await caja('.topbar-buscar')).width > 100)
  }
})

test('en una ventana baja la navegación se va con los hilos; «Nuevo chat» y el estado se quedan', {
  skip
}, async () => {
  await poner(cabecera(false, '') + barra(), 1280, 600)
  await pagina.locator('.sidebar').evaluate((e) => e.scrollTo(0, 450))
  assert.ok((await caja('.new-chat:not(.primario)')).y < 0, 'la navegación sigue fija')
  const { y: arriba } = await caja('.new-chat.primario')
  const pie = await caja('.estado-pie')
  assert.ok(arriba >= 34 && arriba < 50, `«Nuevo chat» está en ${arriba}`)
  assert.ok(Math.abs(pie.y + pie.height - 600) < 1)

  await poner(cabecera(false, '') + barra(), 1280, 760)
  assert.equal(
    await pagina.locator('.sidebar').evaluate((e) => e.scrollHeight - e.clientHeight),
    0,
    'en una normal, no'
  )
})

test('en una ventana baja, lo encontrado al buscar sale a la vista', { skip }, async () => {
  await poner(cabecera(false, '') + barra(true), 1280, 600)
  assert.ok((await caja('.session-row')).y < 120)
})

test('el avance de un video y el de un lote, en cada idioma', () => {
  const hilo = (id: string) => ({ id, running: false }) as SessionMeta
  const va = { total: 5, hechas: 2, fase: 'video', etapa: 'Montaje' } as AvanceCorto
  const avances = { a: va, b: { ...va, espera: true } as AvanceCorto, c: { total: 5, hechas: 5 } as AvanceCorto }
  const ver = () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) => vistaDeVideo(hilo(id), avances[id as 'a']))
    const lote = vistaDeLote(['a', 'b', 'c'].map(hilo), avances)
    return [a?.title, b?.texto, c?.title, lote?.texto, lote?.title]
  }
  try {
    assert.deepEqual(ver(), [
      'Video: va en «Montaje» · 2 de 5 etapas',
      'Video · te espera',
      'Terminado: sus 5 etapas están hechas',
      '2/3 en Video',
      'Video: 2 · Terminados: 1 · uno te espera'
    ])
    ponerIdioma('en')
    assert.deepEqual(ver(), [
      'Video: working on “Montaje” · 2 of 5 stages',
      'Video · waiting for you',
      'Finished: all 5 stages are done',
      '2/3 in Video',
      'Video: 2 · Finished: 1 · one is waiting for you'
    ])
  } finally {
    ponerIdioma('es-419')
  }
})

test('la guía de novedades de esta versión está, y la inglesa solo si `Novedades.tsx` la ofrece', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'Novedades.tsx'), 'utf8')
  const version = /VERSION = '(.+)'/.exec(codigo)?.[1]
  const pagina = (fin: string) => existsSync(join(import.meta.dirname, '..', 'public', 'novedades', version + fin))
  assert.ok(pagina('.html'))
  assert.equal(pagina('.en.html'), /EN_INGLES: boolean = true/.test(codigo))
})
