import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import { type Browser, chromium, type Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import { IDIOMAS, ponerIdioma } from '../../shared/idioma.ts'
import { textos } from './textos/index.ts'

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

const css = ['tokens.css', 'styles.css', 'Dialogos.css', 'Marco.css', 'Recortes.css']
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

/**
 * Falla si el ratón no llega a lo que nombra `selector`: lo prueba Playwright sin pulsar. Espera a que esté quieto, porque
 * medir una sola vez justo después de cambiar la ventana falló una vez en el CI, y si no llega dice qué lo impide.
 */
const alcanzar = (selector: string) => pagina.locator(selector).click({ trial: true, timeout: 10_000 })

const EXPORTAR = `<div class="modal-backdrop"><div class="modal rec-export-modal">
  <h2>Exportar</h2>
  <div class="rec-export-campos">${'<div class="rec-campo"><span>Campo</span><div class="rec-pills"><button class="rec-pill">Opción</button></div></div>'.repeat(10)}</div>
  <div class="modal-actions"><button class="ghost">Cancelar</button><button class="primary">Exportar MP4 ahora</button></div>
</div></div>`

test('«Exportar»: el título y los botones quedan a la vista, y se llega al último campo', { skip }, async () => {
  for (const [ancho, alto] of VENTANAS) {
    await dibujar(ancho, alto, EXPORTAR)
    // El último campo va al final: para llegar a él, Playwright desplaza los campos.
    for (const s of ['.modal h2', '.modal-actions .ghost', '.modal-actions .primary', '.rec-campo:last-child button'])
      await assert.doesNotReject(alcanzar(s), `${s} en ${ancho}×${alto}`)
  }
})

/** El diálogo de verdad, abierto sobre un proyecto, en el idioma de `window.idioma`. */
const DIALOGO = `
import { useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { ponerIdioma } from '../../shared/idioma'
import { ConExport, DialogoExport } from './ExportarClips'
ponerIdioma(window.idioma)
const datos = { proyecto: '/p', modo: 'clips', clips: [], estado: { estado: 'nada' }, audios: [] }
function Pagina() {
  const abrir = useRef(null)
  useEffect(() => abrir.current(), [])
  return <ConExport donde={{ sesion: 's' }} datos={datos} formato="vertical" estadoGuardado="guardado" onGuardarAhora={async () => true} abrir={abrir}>
    <DialogoExport />
  </ConExport>
}
createRoot(document.getElementById('root')).render(<Pagina />)
`

test('el diálogo «Exportar» de verdad: el título, el último campo y los dos botones, al alcance en cada idioma', {
  skip
}, async (contexto) => {
  contexto.after(() => ponerIdioma('es-419'))
  const { outputFiles } = await build({
    stdin: { contents: DIALOGO, resolveDir: import.meta.dirname, loader: 'tsx' },
    bundle: true,
    write: false,
    outdir: 'sin-escribir',
    jsx: 'automatic',
    logLevel: 'silent',
    external: ['*.ttf', '*.woff2', '*.svg', '*.png', '*.webp'],
    define: { 'import.meta.env': '{}' }
  })
  const js = outputFiles.find((f) => f.path.endsWith('.js'))!.text
  for (const idioma of IDIOMAS) {
    ponerIdioma(idioma)
    const t = textos('linea').exportar
    for (const [ancho, alto] of VENTANAS) {
      const donde = `${idioma} en ${ancho}×${alto}`
      await dibujar(ancho, alto, `<div id="root"></div><script>window.idioma = '${idioma}'</script>`)
      await pagina.addScriptTag({ content: js })
      assert.equal(await pagina.locator('.modal h2').innerText(), t.titulo, donde)
      assert.equal(await pagina.locator('.modal-actions .primary').innerText(), t.ahora('MP4'), donde)
      for (const s of [
        '.modal h2',
        '.modal-actions .ghost',
        '.modal-actions .primary',
        '.rec-campo:last-child button:last-child'
      ])
        await assert.doesNotReject(alcanzar(s), `${s} ${donde}`)
      // Nada se corta: cada texto cabe en su caja y el diálogo no se desplaza de lado.
      const cortados = await pagina
        .locator('.modal *')
        .evaluateAll((l) =>
          l
            .filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
            .map((e) => e.textContent)
        )
      assert.deepEqual(cortados, [], donde)
    }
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
