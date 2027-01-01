import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import type { Browser } from 'playwright-core'
import { ESCENARIOS } from '../skills/por-dentro/plantilla/src/escenarios.ts'
import { ESPERA } from '../web/src/navegador-de-prueba.ts'
import { chromiumDelSistema } from './chromium.ts'
import { rutaPython } from './medios.ts'
import { dibujar, type Estilo, empaquetar, type Formato, TAMANOS } from './pruebas-entrada.ts'

/*
 * El color de `portada.json` (issue 781): con él cambia el Editor el título de la portada, así que es el que la portada
 * dibuja. Aquí se dibuja la `Portada.tsx` de «Mapas animados» y la de «Por dentro» en cada aspecto y formato, y se compara
 * con lo que anota su `hacer.py`. No se instala ni se descarga nada.
 */

const SKILLS = join(import.meta.dirname, '..', 'skills')
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (r) => r && existsSync(r)
)

let navegador: Browser
before(async () => {
  if (CHROME) navegador = await chromium.launch({ executablePath: CHROME })
})
after(() => navegador?.close())

/** Lo que la portada lee de la edición, con el `tokens.css` de verdad. */
const edicion = (skill: string, aspecto: string, escenario?: string) => {
  const letrero = { tam: 90, renglones: ['Un título'] }
  return {
    ...{ titulo: 'Un título', fps: 30, ancho: 1080, alto: 1920, duracion: 90, aspecto, escenario, idioma: 'es-419' },
    css: readFileSync(join(SKILLS, skill, 'assets', 'tokens.css'), 'utf8'),
    ...{ clips: [], videos: [], escenas: [], audio: null, dentro: {} },
    mapa: { camara: [], relojes: [], escenas: [], velos: [] },
    portada: { f: 0, cam: [0, 0, 1, 0], v: letrero, h: letrero }
  }
}
type Edicion = ReturnType<typeof edicion>

const anotado = (skill: string, e: Edicion): string =>
  JSON.parse(
    execFileSync(
      rutaPython(),
      [
        ...['-I', '-B', '-X', 'utf8', '-c'],
        'import json, sys\nsys.path.insert(0, sys.argv[1])\nimport hacer\nprint(json.dumps(hacer.letrero(json.loads(sys.argv[2]))))',
        ...[join(SKILLS, skill, 'scripts'), JSON.stringify(e)]
      ],
      { encoding: 'utf8' }
    )
  ).color

const CASOS: [skill: string, marco: string, lienzo: RegExp, aspecto: string, escenario?: string][] = [
  ...['atlas', 'noche', 'cartel'].map(
    (a) => ['mapas-animados', 'ma', /^\.\/(mapa|escena|pinta|suelo)$/, a] as (typeof CASOS)[number]
  ),
  // En «Por dentro», un escenario claro pone las letras en tinta: se miran todos con la foto de estudio, que es donde cambia,
  // y uno oscuro y uno claro con los otros dos.
  ...[
    ...Object.keys(ESCENARIOS).map((e) => ['estudio', e]),
    ...['lamina', 'cristal'].flatMap((a) => ['taller', 'clinica'].map((e) => [a, e]))
  ].map(
    ([a, e]) =>
      [
        'por-dentro',
        'pd',
        /^\.\/((camara|estudio|objeto|plan|gigante\/placas)\.ts|gigante\/Mundo)$/,
        a,
        e
      ] as (typeof CASOS)[number]
  )
]

for (const [skill, marco, lienzo, aspecto, escenario] of CASOS)
  test(`${skill}: la ficha de la portada lleva el color que se dibuja (${[aspecto, escenario].filter(Boolean).join(', ')})`, {
    skip: !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'
  }, async () => {
    const datos = edicion(skill, aspecto, escenario)
    const estilo: Estilo = {
      archivo: `${skill}/plantilla/src/Portada.tsx`,
      nombre: 'Portada',
      datos: () => datos,
      lienzo
    }
    const page = await navegador.newPage()
    page.setDefaultTimeout(ESPERA)
    await page.addInitScript('globalThis.__name = (f) => f')
    try {
      const color = anotado(skill, datos)
      for (const formato of Object.keys(TAMANOS) as Formato[]) {
        await dibujar(page, await empaquetar(estilo, formato), estilo, formato)
        const dibujado = await page.evaluate((marco) => {
          const renglon = document.querySelector(`.${marco}-portada > div > div`)
          if (renglon?.textContent !== 'Un título') throw new Error('la portada no dibujó su título')
          const [r, g, b] = getComputedStyle(renglon).color.match(/\d+/g) ?? []
          return `#${[r, g, b].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`
        }, marco)
        assert.equal(color, dibujado, `${formato}: la ficha dice ${color} y se dibuja ${dibujado}`)
      }
    } finally {
      await page.close()
    }
  })
