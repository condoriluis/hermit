import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import { type Browser, chromium, type Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import { IDIOMAS, type Idioma, ponerIdioma } from '../../shared/idioma.ts'
import { textos as textosCompartidos } from '../../shared/textos/index.ts'
import { ESPERA } from './navegador-de-prueba.ts'
import { textos } from './textos/index.ts'

/**
 * Lo que no se puede perder en una ventana pequeña: los botones de «Exportar» y los de la ventana. Se mide en un Chromium
 * de verdad, con las hojas de la app sobre las mismas clases que ponen sus componentes y los textos de cada idioma: el
 * inglés no mide lo mismo. No descarga nada: sin un Chromium en la computadora, se salta.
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

const css = [
  'tokens.css',
  'styles.css',
  'Dialogos.css',
  'Marco.css',
  'Hilo.css',
  'Estudio.css',
  'Recortes.css',
  'Piezas.css',
  'Opciones.css',
  'RadarOpciones.css'
]
  .map((hoja) => readFileSync(join(import.meta.dirname, hoja), 'utf8'))
  .join('\n')

let navegador: Browser | undefined
let pagina: Page
before(async () => {
  if (skip) return
  navegador = await chromium.launch({ executablePath: CHROME })
  pagina = await navegador.newPage()
})
after(() => {
  ponerIdioma('es-419')
  return navegador?.close()
})

/** Corre `caso` con el diccionario de cada idioma. */
async function enCadaIdioma(caso: (idioma: Idioma) => Promise<void>) {
  for (const idioma of IDIOMAS) {
    ponerIdioma(idioma)
    await caso(idioma)
  }
}

/** Dibuja `html` en una ventana de ese tamaño, con las hojas de la app. */
async function dibujar(ancho: number, alto: number, html: string) {
  await pagina.setViewportSize({ width: ancho, height: alto })
  await pagina.setContent(`<style>${css}</style>${html}`)
}

/**
 * Falla si el ratón no llega a lo que nombra `selector`: lo prueba Playwright sin pulsar. Espera a que esté quieto, porque
 * medir una sola vez justo después de cambiar la ventana falló una vez en el CI, y si no llega dice qué lo impide.
 */
const alcanzar = (selector: string) => pagina.locator(selector).click({ trial: true, timeout: ESPERA })

const exportar = () => {
  const { exportar: t } = textos('linea')
  return `<div class="modal-backdrop"><div class="modal rec-export-modal">
  <h2>${t.titulo}</h2>
  <div class="rec-export-campos">${`<div class="rec-campo"><span>${t.formatoAudio}</span><div class="rec-pills"><button class="rec-pill">MP4</button></div></div>`.repeat(10)}</div>
  <div class="modal-actions"><button class="ghost">${textos('base').cancelar}</button><button class="primary">${t.ahora('MP4')}</button></div>
</div></div>`
}

test('«Exportar»: el título y los botones quedan a la vista, y se llega al último campo', { skip }, () =>
  enCadaIdioma(async (idioma) => {
    for (const [ancho, alto] of VENTANAS) {
      await dibujar(ancho, alto, exportar())
      // El último campo va al final: para llegar a él, Playwright desplaza los campos.
      for (const s of ['.modal h2', '.modal-actions .ghost', '.modal-actions .primary', '.rec-campo:last-child button'])
        await assert.doesNotReject(alcanzar(s), `${s} ${idioma} en ${ancho}×${alto}`)
    }
  })
)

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
  <div class="topbar-der">${version ? `<button class="topbar-update">${textos('marco').actualizar.nuevaVersion('0.9.0')}</button>` : ''}
    <button class="topbar-btn">O</button>
    ${mac ? '' : '<div class="ventana-ctrls"><button>_</button><button>□</button><button class="ventana-cerrar">×</button></div>'}
  </div>
</header>`

test('la cabecera: los botones de la ventana quedan en el borde a cualquier ancho', { skip }, () =>
  enCadaIdioma(async (idioma) => {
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
            `${idioma}: a ${hueco} px del borde con ${ancho} px${mac ? ', en Mac' : ''}${version ? ', con versión nueva' : ''}`
          )
        }
  })
)

test('la cuenta de un botón de la cabecera no toca el de al lado', { skip }, async () => {
  for (const [ancho, alto] of VENTANAS)
    for (const cuenta of ['3', '42', '99+']) {
      const boton = `<button class="topbar-btn"><svg class="ico"></svg><span class="topbar-cuenta">${cuenta}</span></button>`
      await dibujar(
        ancho,
        alto,
        `<header class="topbar"><div class="topbar-izq"></div><label class="topbar-buscar"><input></label><div class="topbar-der">
          ${boton}<div class="topbar-campana">${boton}</div><button class="topbar-btn"><svg class="ico"></svg></button></div></header>`
      )
      const huecos = await pagina.locator('.topbar-cuenta').evaluateAll((cuentas) => {
        const botones = [...document.querySelectorAll('.topbar-btn')]
        return cuentas.map((c) => {
          const siguiente = botones[botones.indexOf(c.parentElement!) + 1]
          return siguiente.getBoundingClientRect().left - c.getBoundingClientRect().right
        })
      })
      // Los 2 px del cerco que la separa de lo de debajo.
      for (const hueco of huecos) assert.ok(hueco >= 2, `«${cuenta}» queda a ${hueco} px en ${ancho}×${alto}`)
    }
})

/** Lo que ocupa el texto de `selector`, renglón a renglón, y la caja de `dentro`. */
const cajas = (selector: string, dentro: string) =>
  pagina.locator(selector).evaluate((el, dentro) => {
    const texto = document.createRange()
    texto.selectNodeContents(el)
    const caja = el.closest(dentro)!.getBoundingClientRect()
    const { left, top, right, bottom } = texto.getBoundingClientRect()
    return {
      renglones: texto.getClientRects().length,
      sobra: Math.max(caja.left - left, caja.top - top, right - caja.right, bottom - caja.bottom)
    }
  }, dentro)

test('el monitor vacío dice lo suyo entero, aunque el cuadro sea diminuto', { skip }, () =>
  enCadaIdioma(async (idioma) => {
    const t = textos('estudio')
    // Lo que le queda a 600×400 (61 px de alto), y a 900×600.
    for (const [ancho, alto] of [
      [516, 61],
      [448, 240]
    ])
      for (const forma of [16 / 9, 9 / 16])
        for (const texto of [t.aunSinVideo, t.preparando]) {
          await dibujar(
            900,
            600,
            `<div style="display:flex;width:${ancho}px;height:${alto}px"><div class="monitor-caja"><div class="monitor" style="--ratio:${forma}">
              <div class="monitor-vacio muted"><span>${texto}</span></div></div></div></div>`
          )
          const { sobra } = await cajas('.monitor-vacio span', '.monitor-caja')
          const visible = await pagina
            .locator('.monitor')
            .evaluate((m) => getComputedStyle(m).overflow === 'visible' || m.scrollHeight <= m.clientHeight)
          assert.ok(sobra <= 0 && visible, `${idioma}: «${texto}» se corta en ${ancho}×${alto}, a ${forma.toFixed(2)}`)
        }
  })
)

test('el inspector de una transición: el nombre, los segundos y «Probar» caben en su caja', { skip }, () =>
  enCadaIdioma(async (idioma) => {
    const t = textos('editor')
    const nombres = Object.values(textosCompartidos('editor').transiciones)
    // Los anchos de la caja a 600×400 y a 900×600.
    for (const ancho of [161, 222])
      for (const nombre of nombres) {
        await dibujar(
          900,
          600,
          `<div class="rec-inspector-cuerpo" style="width:${ancho + 28}px"><div class="rec-trans-head" style="width:${ancho}px">
            <span class="entrada-previa trans-previa trans-previa-grande"></span>
            <div class="rec-trans-head-info"><b>${nombre}</b><span class="muted small">0.60 s</span></div>
            <button class="ghost small">${t.probar}</button></div></div>`
        )
        const donde = `${idioma}: «${nombre}» en ${ancho} px`
        for (const s of ['b', '.muted', 'button'])
          assert.ok((await cajas(`.rec-trans-head ${s}`, '.rec-trans-head')).sobra <= 0, `${s} se sale, ${donde}`)
        const { renglones } = await cajas('.rec-trans-head .muted', '.rec-trans-head')
        assert.equal(renglones, 1, `los segundos se parten, ${donde}`)
      }
  })
)

test('Opciones: la etiqueta de lo gratis no se parte y la cuenta de Flow se corta con puntos', { skip }, () =>
  enCadaIdioma(async (idioma) => {
    const { codex, opencode, otros } = textos('agentes')
    const gratis = [codex.gratis, opencode.gratis, ...Object.values(otros).map((c) => 'gratis' in c && c.gratis)]
    for (const texto of gratis.filter(Boolean))
      for (const ancho of [209, 242, 386]) {
        await dibujar(
          900,
          600,
          `<div class="fila-nombre" style="width:${ancho}px"><strong>Antigravity · Google<span class="gratis">${texto}</span></strong></div>`
        )
        const { renglones } = await cajas('.gratis', '.fila-nombre')
        assert.equal(renglones, 1, `${idioma}: «${texto}» se parte en ${ancho} px`)
      }
    const cuenta = `una.cuenta.larga@example.com ${textos('flow').prioritaria}`
    await dibujar(
      900,
      600,
      `<div class="opcion-fila"><div class="picker acciones"><button class="picker-trigger"><span class="estado">${cuenta}</span></button></div></div>`
    )
    // Los puntos solo salen si el texto va suelto en su caja: dentro de un `flex` se corta a media letra.
    const estado = await pagina.locator('.estado').evaluate((e) => {
      const { display, textOverflow } = getComputedStyle(e)
      return { corta: e.scrollWidth > e.clientWidth, display, textOverflow }
    })
    assert.deepEqual(estado, { corta: true, display: 'block', textOverflow: 'ellipsis' }, idioma)
  })
)

test('los campos: una pista que no cabe se corta con puntos, no a media letra', { skip }, () =>
  enCadaIdioma(async (idioma) => {
    for (const html of [
      `<form class="fila opcion-fila radar-campo" style="width:300px"><input placeholder="${textos('opciones').radar.campo}"></form>`,
      `<label class="biblioteca-buscar" style="width:180px"><input placeholder="${textos('imagenes').buscarPor}"></label>`
    ]) {
      await dibujar(900, 600, html)
      const campo = pagina.locator('input')
      assert.equal(await campo.evaluate((e) => getComputedStyle(e).textOverflow), 'ellipsis', `${idioma}: ${html}`)
      // Al escribir se ve hasta la última letra.
      await campo.fill('x')
      assert.equal(await campo.evaluate((e) => getComputedStyle(e).textOverflow), 'clip', `${idioma}: ${html}`)
    }
  })
)
