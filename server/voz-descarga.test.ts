import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { type Browser, chromium, type Page } from 'playwright-core'
import { botonDeBajar, controlesALaVista } from './voz/descarga.ts'

/*
 * El botón con que AI Studio baja la voz ya hecha: la página lo cambia sin avisar, y con un solo nombre fijo la voz salía
 * y Hermit decía que no había audio.
 */

const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
let navegador: Browser
let page: Page

before(async () => {
  if (skip) return
  navegador = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  page = await navegador.newPage()
})
after(() => navegador?.close())

/** Las formas de escribir el mismo botón. La que se busca lleva `id="este"`. */
const FORMAS: Record<string, string> = {
  'con su nombre de siempre': '<button id="este" aria-label="Download">x</button>',
  'con otro nombre que lo incluye': '<button id="este" aria-label="Download audio">x</button>',
  'solo con el icono, escondido a los lectores de pantalla':
    '<button id="este" aria-label="Save"><span aria-hidden="true">download</span></button>',
  'con la ayuda en vez del nombre': '<button id="este" mattooltip="Download">x</button>',
  'como enlace': '<a id="este" href="#" title="Download">x</a>',
  'con uno igual escondido antes': '<button hidden aria-label="Download">x</button><button id="este">Download</button>',
  'dentro de un marco de la página': '<iframe srcdoc="<button id=este aria-label=Download>x</button>"></iframe>'
}

for (const [forma, html] of Object.entries(FORMAS))
  test(`el botón de bajar la voz se encuentra ${forma}`, { skip }, async () => {
    await page.setContent(`<button>play_arrow</button>${html}<button aria-label="More options">more_vert</button>`)
    assert.equal(await (await botonDeBajar(page, 5000))?.getAttribute('id'), 'este')
  })

test('si nada en la página dice «download», no se pulsa otro botón', { skip }, async () => {
  await page.setContent('<button>play_arrow</button><button aria-label="Upload">upload</button><p>download</p>')
  assert.equal(await botonDeBajar(page, 0), null)
})

test('los controles que se apuntan al fallar van sin el correo de la cuenta', { skip }, async () => {
  await page.setContent(
    '<button aria-label="Get it"><i>save_alt</i></button><button hidden>oculto</button><a aria-label="Google Account: ana@ejemplo.com">A</a>'
  )
  assert.equal(await controlesALaVista(page), 'button | Get it |  |  | save_alt')
})

test('la voz lo busca así y apunta los controles si falla', () => {
  const fuente = readFileSync(join(import.meta.dirname, 'voz', 'index.ts'), 'utf8')
  assert.match(fuente, /await botonDeBajar\(p\.page, 120_000\)/)
  assert.match(fuente, /'error\.txt'\), await controlesALaVista\(p\.page\)/)
})
