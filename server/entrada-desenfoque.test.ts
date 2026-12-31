import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import type { Browser, Page } from 'playwright-core'
import { ESPERA } from '../web/src/navegador-de-prueba.ts'
import { chromiumDelSistema } from './chromium.ts'
import {
  type Cuadro,
  dibujar,
  EJEMPLO,
  EMPIEZA,
  ESTILOS,
  type Estilo,
  empaquetar,
  type Formato,
  TAMANOS
} from './pruebas-entrada.ts'

/*
 * La entrada «Desenfoque» de una escena (issue 775): con `filter: blur()` sobre el cuadro, sus bordes se mezclaban con lo
 * de fuera y salía una línea oscura en los cuatro lados. Con una capa de `backdrop-filter` encima (issue 783), Chromium
 * reflejaba la imagen en cuanto el cuadro se enseñaba reducido, como en la previa del Editor. Aquí se dibuja un cuadro de la
 * entrada de cada estilo, en los dos formatos, entero y reducido, y se compara con el mismo cuadro nítido. No se instala ni se
 * descarga nada.
 */

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (r) => r && existsSync(r)
)
const FORMATOS = Object.keys(TAMANOS) as Formato[]
/** Entero, como en el render, y a la escala en que el Player lo enseña en una ventana mediana. */
const ESCALAS = [1, 0.4]

let navegador: Browser
before(async () => {
  if (CHROME) navegador = await chromium.launch({ executablePath: CHROME })
})
after(() => navegador?.close())

/** Lo que cambia de un cuadro a otro, de 0 a 255: en el píxel de cada borde (la media del lado que más cambia) y en el
 *  centro, todo lo que queda a más de un 8 % del borde (el píxel que más cambia). `gris`: cuánto del gris #7a7a7a pone el explicativo sobre el cuadro borroso. */
const comparar = (page: Page, a: Buffer, b: Buffer, gris: number) =>
  page.evaluate(
    async ([a, b, gris]) => {
      const leer = async (png: string) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d') as OffscreenCanvasRenderingContext2D
        c.drawImage(img, 0, 0)
        return c.getImageData(0, 0, img.width, img.height)
      }
      const [A, B] = [await leer(a), await leer(b)]
      const cambio = (x: number, y: number) => {
        const i = (y * A.width + x) * 4
        return Math.max(...[i, i + 1, i + 2].map((k) => Math.abs(A.data[k] - (B.data[k] * (1 - gris) + 0x7a * gris))))
      }
      const { width: w, height: h } = A
      const media = (n: number, f: (k: number) => number) => {
        let suma = 0
        for (let k = 0; k < n; k++) suma += f(k)
        return suma / n
      }
      const lados = [
        media(w, (x) => cambio(x, 0)),
        media(w, (x) => cambio(x, h - 1)),
        media(h, (y) => cambio(0, y)),
        media(h, (y) => cambio(w - 1, y))
      ]
      let centro = 0
      for (let y = Math.round(h * 0.08); y < h * 0.92; y++)
        for (let x = Math.round(w * 0.08); x < w * 0.92; x++) centro = Math.max(centro, cambio(x, y))
      return { borde: Math.round(Math.max(...lados)), centro: Math.round(centro) }
    },
    [a.toString('base64'), b.toString('base64'), gris] as const
  )

/** Lo que un borde liso puede cambiar al desenfocarse, porque la viñeta y la barra de avance de un estilo se reparten un
 *  poco: medido, hasta 8 niveles. La línea que venía de fuera daba 71 o más. */
const LINEA = 30
/** Lo que el centro puede cambiar entre dos dibujos del mismo desenfoque. Cada Chrome redondea a su manera `filter` y
 *  `backdrop-filter`: medido, 1 nivel en Linux y hasta 5 en una Mac con Apple Silicon. Un desenfoque una séptima parte más
 *  corto o más largo (12 o 16 px en vez de 14) ya cambia 10 o más, y el del último cuadro de la entrada, 80 o más. */
const REDONDEO = 7

const prueba = (
  nombre: string,
  e: Estilo,
  hacer: (dibuja: (c?: Cuadro) => Promise<Buffer>, page: Page, escala: number) => unknown
) => {
  for (const formato of FORMATOS)
    for (const escala of ESCALAS)
      test(`${nombre} (${formato}${escala === 1 ? '' : `, a escala ${escala}`})`, {
        skip: !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'
      }, async () => {
        const js = await empaquetar(e, formato)
        const page = await navegador.newPage()
        page.setDefaultTimeout(ESPERA)
        // tsx le pone nombre a cada función con un ayudante suyo, que en la página no existe.
        await page.addInitScript('globalThis.__name = (f) => f')
        try {
          await hacer((c) => dibujar(page, js, e, formato, { ...c, escala }), page, escala)
        } finally {
          await page.close()
        }
      })
}

for (const e of ESTILOS) {
  const explicativo = e.archivo.startsWith('video-explicativo')
  const gris = explicativo ? 0.25 : 0
  const px = e.nombre === 'Tema' ? 24 : e.archivo.includes('stickman') ? 8 : 14

  prueba(`${e.archivo.replace('/plantilla/src/', ': ')}: la entrada de una escena`, e, async (dibuja, page, escala) => {
    const nitido = await dibuja()
    const borroso = await dibuja({ entrada: 'desenfoque' })
    const { borde, centro } = await comparar(page, borroso, nitido, gris)
    assert.ok(borde <= LINEA, `«Desenfoque» deja una línea de ${borde} niveles en el borde`)
    assert.ok(centro > 40, 'el centro no salió borroso')

    const igual = await comparar(page, borroso, await dibuja({ filtro: px }), gris)
    assert.ok(igual.centro <= REDONDEO, `el centro cambia ${igual.centro} niveles`)
    // Cuánto dura y qué va encima no dependen del tamaño, y a 0,4 el último cuadro casi no se distingue del nítido.
    if (escala < 1) return
    const [ultimo, ya] = [EMPIEZA + 7, EMPIEZA + 8]
    const va = await comparar(
      page,
      await dibuja({ cuadro: ultimo, entrada: 'desenfoque' }),
      await dibuja({ cuadro: ultimo }),
      0
    )
    assert.ok(va.centro > 10, 'acaba antes de sus 8 cuadros')
    const pasada = await comparar(
      page,
      await dibuja({ cuadro: ya, entrada: 'desenfoque' }),
      await dibuja({ cuadro: ya }),
      0
    )
    assert.ok(pasada.centro <= REDONDEO, 'dura más de 8 cuadros')

    // Las tres entradas son una capa: tiene que ir por encima de las del estilo, que llevan su z-index.
    const destello = await dibuja({ cuadro: EMPIEZA + 2, entrada: 'destello' })
    const { centro: luz } = await comparar(page, destello, await dibuja({ cuadro: EMPIEZA + 2 }), 0)
    assert.ok(luz > 100, '«Destello» queda tapado')
  })
}

const con3D = (nombre: string) => ESTILOS.find((e) => e.archivo.startsWith(nombre)) as Estilo
for (const [nombre, e, c, px, gris] of [
  ['video-explicativo: el cambio de capítulo', con3D('video-explicativo'), { capitulo: 1 }, 14, 0.25],
  ['video-explicativo: el barrido de la cámara', con3D('video-explicativo'), { barrido: 60 }, 6, 0],
  ['video-stickman: el barrido de la cámara', con3D('video-stickman'), { barrido: 50 / 30 }, 7, 0],
  ['video-stickman/ejemplo: el barrido de la cámara', EJEMPLO, { barrido: 50 / 30 }, 7, 0]
] as [string, Estilo, Cuadro, number, number][])
  prueba(`${nombre} tampoco trae nada de fuera`, e, async (dibuja, page) => {
    const borroso = await dibuja(c)
    const { borde, centro } = await comparar(page, borroso, await dibuja(), gris)
    assert.ok(borde <= LINEA, `una línea de ${borde} niveles en el borde`)
    assert.ok(centro > 40, 'el centro no salió borroso')
    const igual = await comparar(page, borroso, await dibuja({ filtro: px }), gris)
    assert.ok(igual.centro <= REDONDEO, `el centro cambia ${igual.centro} niveles`)
  })
