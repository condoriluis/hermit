import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import type { Browser, Page } from 'playwright-core'
import { ESPERA } from '../web/src/navegador-de-prueba.ts'
import { chromiumDelSistema } from './chromium.ts'
import { edicionDePrueba, type Suelto } from './datos-animados/proyecto.ts'
import { dibujar, type Estilo, empaquetar, type Formato, TAMANOS } from './pruebas-entrada.ts'

/*
 * El cambio de una gráfica a otra en «Datos animados» (issue 797): en `vivo`, un barrido azul tapaba el cuadro entero más de
 * medio segundo con el subtítulo negro encima. Aquí se dibujan los cuadros de los cambios, en los tres aspectos y los dos
 * formatos, y se mide lo que se ve: el contraste de cada palabra con lo que tiene detrás y cuánto tapa el cambio.
 */

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (r) => r && existsSync(r)
)
let navegador: Browser
before(async () => {
  if (CHROME) navegador = await chromium.launch({ executablePath: CHROME })
})
after(() => navegador?.close())

/** Lo mínimo para leer un texto con cualquier vista (WCAG AA). */
const CONTRASTE = 4.5
/** Lo más que puede tapar lo que cruza el cuadro, de todo él. */
const TAPA = 0.2

/** El peor contraste de cada palabra del subtítulo con los píxeles que tiene detrás, y cuánto del cuadro es de `color`. */
async function medir(page: Page, color: string) {
  const palabras = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.da-karaoke .w')]
      .filter((w) => w.offsetParent)
      .map((w) => {
        const { x, y, width, height } = w.getBoundingClientRect()
        const suyo = getComputedStyle(w).color
        w.style.color = 'transparent'
        return { texto: w.textContent ?? '', caja: [x, y, width, height].map(Math.round), color: suyo }
      })
  )
  const png = (await page.screenshot({ animations: 'disabled' })).toString('base64')
  return page.evaluate(
    async ([png, palabras, color]) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d') as OffscreenCanvasRenderingContext2D
      c.drawImage(img, 0, 0)
      const luz = (rgb: ArrayLike<number>) => {
        const [r, g, b] = [0, 1, 2].map((i) => {
          const v = rgb[i] / 255
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const contraste = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      const dichas = palabras.map((p) => {
        const suya = luz((p.color.match(/\d+/g) ?? []).map(Number))
        const { data } = c.getImageData(p.caja[0], p.caja[1], p.caja[2], p.caja[3])
        let peor = 21
        for (let i = 0; i < data.length; i += 4) peor = Math.min(peor, contraste(suya, luz(data.subarray(i, i + 3))))
        return { texto: p.texto, peor }
      })
      const busca = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16))
      const { data } = c.getImageData(0, 0, img.width, img.height)
      let suyos = 0
      for (let i = 0; i < data.length; i += 4) if (busca.every((v, k) => Math.abs(data[i + k] - v) < 6)) suyos++
      return { dichas, tapa: suyos / (img.width * img.height) }
    },
    [png, palabras, color] as const
  )
}

const ASPECTOS = { vivo: '#1b2fd6', noche: '#e8731c', papel: '#8a1f5c' }

for (const formato of Object.keys(TAMANOS) as Formato[])
  for (const [aspecto, color] of Object.entries(ASPECTOS))
    test(`${aspecto} ${formato}: en cada cambio el subtítulo se lee y el cuadro no se tapa`, {
      skip: !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'
    }, async () => {
      const ed: Suelto = edicionDePrueba('frutas', formato, `doc["aspecto"] = "${aspecto}"`)
      // Sin un hueco entre dos frases: en todos los cuadros del cambio hay un subtítulo que leer.
      const lineas = ed.clips.filter((c: Suelto) => c.pieza === 'subtitulo')
      for (const [i, c] of lineas.entries()) c.f1 = lineas[i + 1]?.f0 ?? ed.duracion
      const e: Estilo = { archivo: 'datos-animados/plantilla/src/Datos.tsx', nombre: 'Datos', datos: () => ed }
      const js = await empaquetar(e, formato)
      const page = await navegador.newPage()
      page.setDefaultTimeout(ESPERA)
      await page.addInitScript('globalThis.__name = (f) => f')
      try {
        const cambios = ed.graficos.map((g: Suelto) => g.f0).filter((f: number) => f > 0)
        assert.ok(cambios.length >= 3)
        let leidas = 0
        for (const f0 of aspecto === 'vivo' ? cambios : cambios.slice(0, 1))
          for (const d of [-8, -4, -1, 0, 2, 5, 8, 12]) {
            await dibujar(page, js, e, formato, { cuadro: f0 + d })
            const { dichas, tapa } = await medir(page, color)
            leidas += dichas.length
            for (const p of dichas)
              assert.ok(p.peor >= CONTRASTE, `«${p.texto}» a ${p.peor.toFixed(1)}:1 en ${f0} + ${d}`)
            assert.ok(tapa < TAPA, `el ${Math.round(tapa * 100)} % del cuadro, tapado en ${f0} + ${d}`)
          }
        assert.ok(leidas > 8, 'hay palabras que medir')
      } finally {
        await page.close()
      }
    })
