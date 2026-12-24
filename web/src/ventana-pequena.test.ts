import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { type Browser, chromium, type Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'

/**
 * Lo que no se puede perder en una ventana pequeña: los botones de «Exportar» y los de la ventana. Se mide en un Chromium
 * de verdad, con las hojas de la app sobre las mismas clases que ponen `RecortesClip.tsx` y `Cabecera.tsx`. No descarga
 * nada: sin un Chromium en la computadora, se salta.
 */

const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (ruta) => ruta && existsSync(ruta)
)
const skip = !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'
/** Las ventanas de la issue 432; las tres primeras, lo que queda de otras con zoom al 150 %. */
const VENTANAS = [
  [600, 400],
  [853, 533],
  [960, 720],
  [900, 600],
  [1024, 640],
  [1280, 660],
  [1280, 800],
  [1440, 1080]
]

const css = ['tokens.css', 'styles.css', 'Marco.css', 'Recortes.css']
  .map((hoja) => readFileSync(join(import.meta.dirname, hoja), 'utf8'))
  .join('\n')

let navegador: Browser | undefined
let pagina: Page
before(async () => {
  if (skip) return
  navegador = await chromium.launch({ executablePath: CHROME })
  pagina = await navegador.newPage()
})
after(() => navegador?.close())

/** Dibuja `html` en una ventana de ese tamaño, con las hojas de la app. */
async function dibujar(ancho: number, alto: number, html: string) {
  await pagina.setViewportSize({ width: ancho, height: alto })
  await pagina.setContent(`<style>${css}</style>${html}`)
}

/** Si el centro de lo que nombra `selector` está en la ventana y no lo tapa ni lo recorta nada. */
const alcanzable = (selector: string) =>
  pagina.locator(selector).evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
  })

const EXPORTAR = `<div class="modal-backdrop"><div class="modal rec-export-modal">
  <h2>Exportar</h2>
  <div class="rec-export-campos">${'<div class="rec-campo"><span>Campo</span><div class="rec-pills"><button class="rec-pill">Opción</button></div></div>'.repeat(10)}</div>
  <div class="modal-actions"><button class="ghost">Cancelar</button><button class="primary">Exportar MP4 ahora</button></div>
</div></div>`

test('«Exportar»: el título y los botones quedan a la vista, y se llega al último campo', { skip }, async () => {
  for (const [ancho, alto] of VENTANAS) {
    const ventana = `${ancho}×${alto}`
    await dibujar(ancho, alto, EXPORTAR)
    for (const s of ['.modal h2', '.modal-actions .ghost', '.modal-actions .primary'])
      assert.ok(await alcanzable(s), `${s} en ${ventana}`)
    await pagina.locator('.rec-export-campos').evaluate((el) => el.scrollTo(0, el.scrollHeight))
    assert.ok(await alcanzable('.rec-campo:last-child button'), `el último campo en ${ventana}`)
  }
})

const cabecera = (mac: boolean, version: boolean) => `<header class="topbar${mac ? ' maca' : ''}">
  <div class="topbar-izq"><button class="topbar-brand">Hermit</button></div>
  <label class="topbar-buscar"><input></label>
  <div class="topbar-der">${version ? '<button class="topbar-update">Nueva versión · 0.9.0</button>' : ''}
    <button class="topbar-btn">O</button>
    ${mac ? '' : '<div class="ventana-ctrls"><button>_</button><button>□</button><button class="ventana-cerrar">×</button></div>'}
  </div>
</header>`

test('la cabecera: los botones de la ventana quedan en el borde a cualquier ancho', { skip }, async () => {
  for (const [ancho, alto] of VENTANAS)
    for (const mac of [false, true])
      for (const version of [false, true]) {
        await dibujar(ancho, alto, cabecera(mac, version))
        const hueco = await pagina
          .locator('.topbar-der > :last-child')
          .evaluate(
            (el) => (el.closest('.topbar')?.getBoundingClientRect().right ?? 0) - el.getBoundingClientRect().right
          )
        // Los 6 px de relleno de `.topbar`.
        assert.ok(
          Math.abs(hueco - 6) < 1,
          `a ${hueco} px del borde con ${ancho} px${mac ? ', en Mac' : ''}${version ? ', con versión nueva' : ''}`
        )
      }
})
