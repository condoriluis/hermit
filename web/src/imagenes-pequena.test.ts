import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { type Browser, chromium, type Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * Imágenes en una ventana pequeña: «Deshacer» queda a mano encima del visor y de los diálogos sin tapar sus botones, y
 * el prompt no se encoge a nada en el visor. Se mide como en `ventana-pequena.test.ts`: en un Chromium de verdad, con las
 * hojas de la app sobre las clases que ponen los componentes. Sin un Chromium en la computadora, se salta.
 */

const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (ruta) => ruta && existsSync(ruta)
)
const skip = !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'
/** Los tamaños de la issue 490; el primero, lo que queda de 900×600 con zoom al 150 %. */
const VENTANAS = [
  [600, 400],
  [900, 600],
  [1024, 640],
  [1280, 800],
  [1440, 1080],
  [2560, 1080]
]
const css = ['tokens', 'styles', 'Dialogos', 'UsarEnVideo', 'VisorImagen', 'AvisoDeshacer']
  .map((hoja) => readFileSync(join(import.meta.dirname, `${hoja}.css`), 'utf8'))
  .join('\n')

let navegador: Browser | undefined
let pagina: Page
before(async () => {
  if (skip) return
  navegador = await chromium.launch({ executablePath: CHROME })
  pagina = await navegador.newPage({ reducedMotion: 'reduce' })
})
after(() => navegador?.close())

async function dibujar(ancho: number, alto: number, html: string) {
  await pagina.setViewportSize({ width: ancho, height: alto })
  await pagina.setContent(`<style>${css}</style>${html}`)
}
/** Falla si el ratón no llega a lo que nombra `selector`: lo prueba Playwright sin pulsar. */
const alcanzar = (selector: string) => pagina.locator(selector).click({ trial: true, timeout: ESPERA })

const AVISO = `<div id="root"><fieldset class="aviso-deshacer"><span class="aviso-deshacer-texto">Imagen borrada</span>
  <button class="aviso-deshacer-boton">Deshacer <kbd>Ctrl Z</kbd></button><button class="aviso-deshacer-cerrar">×</button></fieldset></div>`
const LARGO = 'Una calle de Lima al amanecer con neblina y un perro dormido junto a la reja azul. '.repeat(30)
const VISOR = `<div class="visor-imagen"><div class="visor-escena"></div><aside class="visor-panel">
  <div class="visor-panel-cabecera"><span class="visor-panel-rotulo">Prompt</span><button class="visor-cerrar">×</button></div>
  <h2 class="visor-titulo">${LARGO}</h2>
  <dl class="visor-datos">${'<div><dt>Modelo</dt><dd>Uno</dd></div>'.repeat(6)}</dl>
  <div class="visor-acciones">${'<button class="visor-accion">Descargar</button>'.repeat(7)}</div></aside></div>`
const USAR = `<div class="modal-backdrop"><div class="modal usar-video"><h2>Usar en video</h2>
  <div class="usar-video-lista">${'<label><input type="radio" name="v"><span>Un video</span></label>'.repeat(12)}</div>
  <div class="modal-actions"><button class="ghost">Cancelar</button><button class="primary">Abrir en el editor</button></div></div></div>`

test('«Deshacer» se alcanza con el visor o un diálogo abiertos, y no tapa los botones del diálogo', {
  skip
}, async () => {
  for (const [ancho, alto] of VENTANAS)
    for (const [nombre, encima] of [
      ['visor', VISOR],
      ['usar en video', USAR],
      ['los dos', VISOR + USAR]
    ]) {
      await dibujar(ancho, alto, AVISO + encima)
      const botones = ['.aviso-deshacer-boton', '.aviso-deshacer-cerrar']
      if (encima.includes('usar-video')) botones.push('.modal .ghost', '.modal .primary')
      else botones.push('.visor-accion:last-child')
      for (const s of botones) await assert.doesNotReject(alcanzar(s), `${s} con ${nombre} en ${ancho}×${alto}`)
    }
})

test('el prompt largo se lee en el visor a cualquier alto: al menos cuatro líneas', { skip }, async () => {
  for (const [ancho, alto] of VENTANAS) {
    await dibujar(ancho, alto, VISOR)
    const mide = await pagina.locator('.visor-titulo').evaluate((el) => el.clientHeight)
    assert.ok(mide >= 84, `${mide} px en ${ancho}×${alto}`)
  }
})
