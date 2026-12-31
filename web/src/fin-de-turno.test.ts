import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import { ponerIdioma } from '../../shared/idioma.ts'
import type { AgentEvent, CambioArchivo, CambiosTurno } from '../../shared/types.ts'
import { aDonde, resumirCambios, type Sitios } from './fin-de-turno.ts'
import { ESPERA } from './navegador-de-prueba.ts'

type Que = CambioArchivo['que']
const lista = (que: Que, ...rutas: string[]): CambioArchivo[] => rutas.map((ruta) => ({ ruta, que }))
const cambios = (l: CambioArchivo[], mas: Partial<CambiosTurno> = {}): CambiosTurno => ({
  t: 'cambios',
  turno: 1,
  lista: l,
  ...mas
})
const dicho = (que: Que, ...rutas: string[]) => {
  const r = resumirCambios(cambios(lista(que, ...rutas)))
  return (que === 'borrado' ? r.borrado : r.cambio).map((c) => c.texto).join(' · ')
}

test('cada grupo se dice como lo diría quien hace el video, en singular y en plural', () => {
  for (const [frase, ...rutas] of [
    ['la línea de tiempo', 'recortes.json'],
    ['el guion', 'guion.md', 'guion.json'],
    ['los textos y los tiempos', 'public/edicion.json', 'src/edicion.json'],
    ['la voz de esc-03', 'voces/esc-03.json'],
    ['la voz de esc-03 · la voz de esc-04', 'voces/esc-03.json', 'voces/esc-04.json'],
    ['la voz de 3 escenas', 'voces/esc-03.json', 'voces/esc-04.json', 'voces/esc-05.json'],
    ['la voz', 'voces/personajes.json'],
    ['la voz', 'fuentes/voz/rapida.wav', 'public/voz.wav'],
    ['los subtítulos', 'subtitulos/final/subtitulos.json', 'subtitulos/final/final.srt'],
    ['la portada', 'portada.png'],
    ['la portada', 'portada/1-uno.png', 'portada/2-dos.png'],
    ['1 imagen', 'public/img/logo.svg'],
    ['2 imágenes', 'fuentes/a.png', 'fuentes/b.JPG'],
    ['la imagen de esc-03', 'cuadros/esc-03.jpg'],
    ['3 imágenes', 'cuadros/esc-01.jpg', 'cuadros/esc-02.jpg', 'cuadros/esc-03.jpg'],
    ['el clip esc-03', 'clips/esc-03.mp4'],
    ['1 clip', 'videos/toma.mp4'],
    ['3 clips', 'clips/esc-01.mp4', 'clips/esc-02.mp4', 'clips/esc-03.mp4'],
    ['1 audio', 'audio/musica.mp3'],
    ['2 audios', 'audio/musica.mp3', 'audio/golpe.wav'],
    ['el video terminado', 'out/final.mp4'],
    ['2 videos terminados', 'out/redes/1-a.mp4', 'out/redes/2-b.mp4'],
    ['1 borrador del video', 'out/borrador.mp4'],
    ['2 borradores del video', 'out/borrador.mp4', 'out/_prueba.mp4']
  ])
    assert.equal(dicho('cambiado', ...rutas), frase, rutas.join(', '))
})

test('en inglés, con sus singulares y plurales', (t) => {
  t.after(() => ponerIdioma('es-419'))
  ponerIdioma('en')
  assert.equal(
    dicho('cambiado', 'recortes.json', 'voces/esc-03.json', 'a.png', 'out/final.mp4'),
    'the timeline · the voice for esc-03 · 1 image · the finished video'
  )
  assert.equal(dicho('creado', 'uno.ts', 'dos.ts', 'tres.ts'), '3 files')
  assert.equal(aDonde({ a: 'etapa', etapa: 1, nombre: 'Guion' }), 'Go to the “Guion” stage')
})

test('lo que nadie conoce va por su nombre, y si son muchos, contado', () => {
  assert.equal(dicho('creado', 'raro/cosa.xyz'), 'raro/cosa.xyz')
  assert.equal(dicho('creado', 'a/b/c/uno.ts', 'dos'), 'c/uno.ts · dos')
  assert.equal(dicho('creado', 'uno.ts', 'dos.ts', 'tres.ts'), '3 archivos')
  // Lo de otra carpeta no se confunde con una escena de este video, ni las notas de la voz con la voz.
  assert.equal(dicho('creado', 'viejo/voces/esc-03.json'), 'voces/esc-03.json')
  assert.equal(dicho('creado', 'fuentes/voz/notas.txt'), 'voz/notas.txt')
  assert.equal(dicho('creado', 'portada/ref-1.jpg'), '1 imagen')
})

test('van en su orden, y con 50 y más se dice cuántos faltan', () => {
  const r = resumirCambios(
    cambios(
      [
        ...lista('creado', ...Array.from({ length: 47 }, (_, i) => `fuentes/${i}.png`)),
        ...lista('cambiado', 'out/final.mp4', 'voces/esc-03.json', 'recortes.json')
      ],
      { mas: 12 }
    )
  )
  assert.deepEqual(
    r.cambio.map((c) => c.texto),
    ['la línea de tiempo', 'la voz de esc-03', '47 imágenes', 'el video terminado']
  )
  assert.equal(r.mas, 12)
  assert.equal(r.avisos, '')
})

test('lo borrado va aparte, y no dice que falta lo que solo cambió', () => {
  const solo = resumirCambios(cambios(lista('borrado', 'recortes.json', 'a.png', 'b.png')))
  assert.deepEqual(solo.cambio, [])
  assert.deepEqual(solo.borrado, [
    { texto: 'la línea de tiempo', lugar: undefined },
    { texto: '2 imágenes', lugar: undefined }
  ])
  assert.equal(dicho('borrado', 'out/final.mp4'), '1 video terminado')
  // Una toma, una de varias portadas o unos subtítulos no son la voz, la portada ni los subtítulos.
  assert.equal(dicho('borrado', 'fuentes/voz/f01.wav'), '1 audio')
  assert.equal(dicho('borrado', 'portada/3-tres.png'), '1 imagen')
  assert.equal(dicho('borrado', 'subtitulos/a/a.srt'), 'a/a.srt')
  const cambiada = resumirCambios(cambios([...lista('creado', 'portada.png'), ...lista('borrado', 'portada.jpg')]))
  assert.equal(cambiada.cambio[0].texto, 'la portada')
  assert.deepEqual(cambiada.borrado, [])
})

test('con otro hilo, Hermit o algo en marcha se dice, sin decir quién lo hizo', () => {
  const avisos = (mas: Partial<CambiosTurno>) => resumirCambios(cambios(lista('creado', 'a.md'), mas)).avisos
  assert.equal(avisos({ compartida: true }), 'También trabajaba otro hilo')
  assert.equal(avisos({ hermit: true }), 'Hermit pudo escribir a la vez')
  assert.equal(avisos({ fondo: true }), 'Algo sigue en marcha')
  assert.equal(
    avisos({ compartida: true, hermit: true, fondo: true }),
    'También trabajaba otro hilo · Hermit pudo escribir a la vez · algo sigue en marcha'
  )
})

const sitios: Sitios = {
  etapas: new Map([
    ['guion.md', { etapa: 1, nombre: 'Guion' }],
    ['fuentes/a.png', { etapa: 0, nombre: 'Material' }],
    ['fuentes/b.png', { etapa: 0, nombre: 'Material' }]
  ]),
  finales: new Set(['out/final.mp4']),
  escenas: ['esc-01', 'esc-02', 'esc-03']
}
const lugares = (rutas: string[], s: Sitios | undefined = sitios, escenas: string[] = []) =>
  resumirCambios(cambios(lista('cambiado', ...rutas)), escenas, s).cambio.map(({ lugar }) => lugar && aDonde(lugar))

test('cada cosa lleva a donde se ve, y sin sitio no lleva a ninguna parte', () => {
  assert.deepEqual(lugares(['recortes.json']), ['Abrir el Editor'])
  assert.deepEqual(lugares(['public/edicion.json']), ['Abrir el Editor'])
  assert.deepEqual(lugares(['voces/esc-03.json']), ['Ver esc-03 en el Editor'])
  assert.deepEqual(lugares(['clips/esc-01.mp4', 'clips/esc-02.mp4', 'clips/esc-03.mp4']), ['Abrir el Editor'])
  assert.deepEqual(lugares(['guion.md']), ['Ir a la etapa «Guion»'])
  assert.deepEqual(lugares(['fuentes/a.png', 'fuentes/b.png']), ['Ir a la etapa «Material»'])
  assert.deepEqual(lugares(['out/final.mp4']), ['Ir a la Entrega'])
  // Una escena que la línea de tiempo no tiene, un archivo que ninguna etapa enseña, un proyecto de otra carpeta.
  assert.deepEqual(lugares(['voces/esc-09.json']), [undefined])
  assert.deepEqual(lugares(['fuentes/a.png', 'fuentes/c.png']), [undefined])
  assert.deepEqual(lugares(['otro/recortes.json']), [undefined])
  assert.deepEqual(lugares(['out/otro.mp4']), [undefined])
  // Sin Editor, o fuera del estudio.
  const sinEditor = { ...sitios, escenas: undefined }
  assert.deepEqual(lugares(['recortes.json', 'voces/esc-03.json'], sinEditor), [undefined, undefined])
  const fuera = resumirCambios(cambios(lista('cambiado', 'recortes.json', 'guion.md', 'out/final.mp4')))
  assert.ok(fuera.cambio.every((c) => !c.lugar))
})

test('las escenas del montaje solo se dicen si la línea de tiempo cambió', () => {
  const textos = (rutas: string[], escenas: string[]) =>
    resumirCambios(cambios(lista('cambiado', ...rutas)), escenas, sitios).cambio.map((c) => c.texto)
  assert.deepEqual(textos(['recortes.json'], ['esc-02', 'final']), ['la línea de tiempo', 'la escena esc-02'])
  assert.deepEqual(textos(['recortes.json'], ['esc-01', 'esc-02', 'esc-03']), ['la línea de tiempo', '3 escenas'])
  assert.deepEqual(textos(['guion.md'], ['esc-02']), ['el guion'])
  assert.deepEqual(lugares(['recortes.json'], sitios, ['esc-02', 'esc-08']), [
    'Abrir el Editor',
    'Ver esc-02 en el Editor',
    undefined
  ])
})

/* ————— En Chromium: la tarjeta en el chat ————— */

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (x) => x && existsSync(x)
)
const skip = CHROME ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
/** Cuenta qué componentes se dibujan de verdad en cada pasada de React, como en `paso-actual.test.ts`. */
const CONTADOR = `
window.dibujos = {}
const mirar = (f, antes) => {
  if (typeof f.type === 'function' && f.tag !== 3 && (!antes || f.flags & 1)) {
    const n = f.type.name || '?'
    window.dibujos[n] = (window.dibujos[n] ?? 0) + 1
  }
  if (antes && f.child === antes.child) return
  for (let h = f.child; h; h = h.sibling) if (h !== h.alternate) mirar(h, antes ? h.alternate : null)
}
window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
  supportsFiber: true, checkDCE() {}, inject: () => 1, onCommitFiberUnmount() {},
  onCommitFiberRoot: (_, raiz) => mirar(raiz.current, raiz.current.alternate)
}`
const PAGINA = `
import { createRoot } from 'react-dom/client'
import { Timeline } from './Timeline'
import { eventos } from './eventos'
import { ponerEditor } from './contexto-estudio'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
const FONDO = []
const idas = []
const estudio = {
  etapas: new Map([['guion.md', { etapa: 1, nombre: 'Guion' }]]),
  finales: new Set(['out/final.mp4']),
  ir: (l) => idas.push(l)
}
Object.assign(window, { eventos, idas, ponerEditor })
eventos.conexion(true)
eventos.abrir('uno', () => true)
createRoot(document.getElementById('root')).render(
  <Timeline running={location.hash.includes('corre')} background={FONDO} sessionId="uno"
    estudio={location.hash.includes('suelto') ? undefined : estudio} />
)
`
let navegador: Browser
let js = ''
let css = ''
before(async () => {
  if (skip) return
  const [r, b] = await Promise.all([
    build({
      stdin: { contents: PAGINA, resolveDir: import.meta.dirname, loader: 'tsx' },
      bundle: true,
      write: false,
      outdir: 'sin-escribir',
      jsx: 'automatic',
      keepNames: true,
      logLevel: 'silent',
      external: ['*.ttf', '*.woff2', '*.svg', '*.png', '*.webp'],
      define: { 'import.meta.env': '{}' }
    }),
    chromium.launch({ executablePath: CHROME })
  ])
  navegador = b
  const hoja = (f: { path: string }) => f.path.endsWith('.css')
  css = r.outputFiles.find(hoja)!.text
  js = r.outputFiles.find((f) => !hoja(f))!.text
})
after(() => navegador?.close())

async function abrir(events: AgentEvent[], { ancho = 380, como = '' } = {}): Promise<Page> {
  const p = await (await navegador.newContext({ viewport: { width: ancho, height: 600 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root { height: 100%; } #root { display: flex; flex-direction: column; }</style><div id="root"></div>`
      })
    return pathname.endsWith('/historial') ? r.fulfill({ json: { events } }) : r.abort()
  })
  await p.addInitScript(CONTADOR)
  await p.goto(`http://hermit.test/#${como}`)
  await p.addScriptTag({ content: js })
  await p.locator('.turn-end').first().waitFor()
  return p
}
const llega = (p: Page, from: number, ...events: AgentEvent[]) =>
  p.evaluate(([from, events]) => (window as any).eventos.llegan('uno', { from, events }), [from, events] as const)

const texto = (id: string, delta: string): AgentEvent => ({ t: 'text', id, delta })
const turno = (n: number, parrafos = 1): AgentEvent[] => [
  { t: 'user', text: `Pedido ${n}`, at: n * 10_000 },
  { t: 'turn_start', at: n * 10_000 },
  texto(`r${n}`, Array.from({ length: parrafos }, (_, i) => `Párrafo ${i} del turno ${n}.`).join('\n\n')),
  { t: 'turn_end', at: n * 10_000 + 5000, ok: true, costUsd: 0.42 }
]
const deTurno = (n: number, l: CambioArchivo[], mas: Partial<CambiosTurno> = {}): AgentEvent =>
  cambios(l, { turno: n * 10_000 + 5000, ...mas })

test('sin lista no hay tarjeta; con ella, el tiempo y el costo siguen encima', { skip }, async () => {
  const p = await abrir(turno(1))
  assert.equal(await p.locator('.fin-turno').count(), 0)
  await llega(p, 4, deTurno(1, lista('cambiado', 'guion.md', 'a.png', 'b.png')))
  const tarjeta = p.locator('.fin-turno')
  assert.match(await tarjeta.innerText(), /^Cambió en la carpeta:\s*el guion\s*2 imágenes\s*Ver los 3 archivos$/)
  assert.equal(await p.locator('.turn-end').innerText(), 'Turno terminado · 5 s · $0.42')
  const [fin, suya] = [await p.locator('.turn-end').boundingBox(), await tarjeta.boundingBox()]
  assert.ok(fin!.y + fin!.height <= suya!.y + 0.5)
  await p.context().close()
})

test('la lista entera se abre al pedirla', { skip }, async () => {
  const p = await abrir([
    ...turno(1),
    deTurno(1, [...lista('creado', 'a.png'), ...lista('cambiado', 'guion.md'), ...lista('borrado', 'viejo.png')], {
      mas: 4
    })
  ])
  assert.match(await p.locator('.fin-turno').innerText(), /Se borró de la carpeta:\s*1 imagen/)
  assert.equal(await p.locator('.fin-lista').count(), 0)
  await p.getByRole('button', { name: 'Ver los 7 archivos' }).click()
  assert.deepEqual(
    (await p.locator('.fin-lista li').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')),
    ['Creado a.png', 'Cambiado guion.md', 'Borrado viejo.png', 'y 4 más']
  )
  await p.getByRole('button', { name: 'Ocultar la lista' }).click()
  assert.equal(await p.locator('.fin-lista').count(), 0)
  await p.context().close()
})

test('los botones llevan a su sitio, y se van si el Editor se cierra o el hilo no está en el estudio', {
  skip
}, async () => {
  const l = deTurno(1, lista('cambiado', 'recortes.json', 'voces/esc-03.json', 'guion.md', 'out/final.mp4', 'x.ts'))
  const p = await abrir([...turno(1), l])
  const botones = () => p.locator('.fin-cosa button').allInnerTexts()
  assert.deepEqual(await botones(), ['el guion', 'el video terminado'])
  await p.evaluate(() => {
    const w = window as any
    w.quitar = w.ponerEditor('uno', { escenas: ['esc-03'], abrir() {} })
    // El Editor de otro hilo no cuenta.
    w.ponerEditor('dos', { escenas: ['esc-09'], abrir() {} })
  })
  await p.getByRole('button', { name: 'la voz de esc-03' }).waitFor()
  assert.deepEqual(await botones(), ['la línea de tiempo', 'el guion', 'la voz de esc-03', 'el video terminado'])
  for (const b of await p.locator('.fin-cosa button').all()) await b.click()
  assert.deepEqual(await p.evaluate(() => (window as any).idas), [
    { a: 'editor' },
    { a: 'etapa', etapa: 1, nombre: 'Guion' },
    { a: 'escena', escena: 'esc-03' },
    { a: 'entrega' }
  ])
  await p.evaluate(() => (window as any).quitar())
  await p.getByRole('button', { name: 'la voz de esc-03' }).waitFor({ state: 'detached' })
  assert.deepEqual(await botones(), ['el guion', 'el video terminado'])
  await p.context().close()

  const suelto = await abrir([...turno(1), l], { como: 'suelto' })
  assert.match(await suelto.locator('.fin-turno').innerText(), /la línea de tiempo/)
  assert.equal(await suelto.locator('.fin-cosa button').count(), 0)
  await suelto.context().close()
})

test('un trozo de texto no dibuja ninguna tarjeta, y una lista repetida cambia la suya', { skip }, async () => {
  const antes = [
    ...turno(1),
    deTurno(1, lista('cambiado', 'guion.md')),
    ...turno(2),
    deTurno(2, lista('creado', 'a.png'))
  ]
  const p = await abrir([...antes, { t: 'turn_start', at: 30_000 }, texto('z', 'Voy')], { como: 'corre' })
  assert.equal(await p.locator('.fin-turno').count(), 2)
  let n = antes.length + 2
  await p.evaluate(() => void ((window as any).dibujos = {}))
  await llega(p, n++, texto('z', ' despacio'))
  await p.getByText('Voy despacio').waitFor()
  const d = await p.evaluate(() => (window as any).dibujos as Record<string, number>)
  assert.equal(d.Row, 1)
  assert.equal(d.FinDeTurno, undefined)
  await llega(p, n++, deTurno(1, lista('cambiado', 'recortes.json')))
  await p.getByText('la línea de tiempo').waitFor()
  assert.equal(await p.locator('.fin-turno').count(), 2)
  assert.doesNotMatch(await p.locator('.fin-turno').first().innerText(), /guion/)
  await p.context().close()
})

test('una lista que llega tarde no mueve lo que lees', { skip }, async () => {
  const antes = [...turno(1), ...turno(2, 60)]
  const p = await abrir(antes)
  const leido = p.getByText('Párrafo 30 del turno 2.')
  // Hasta que el chat sepa que subiste: lo dice su evento, no el movimiento.
  await p.locator('.timeline').evaluate(async (el) => {
    const parrafo = [...el.querySelectorAll('p')].find((x) => x.textContent === 'Párrafo 30 del turno 2.')!
    const movido = new Promise((listo) => el.addEventListener('scroll', listo, { once: true }))
    parrafo.scrollIntoView({ block: 'center' })
    await movido
  })
  const y = (await leido.boundingBox())!.y
  // Una encima de lo que lees y otra debajo.
  await llega(p, antes.length, deTurno(1, lista('creado', 'a.png')), deTurno(2, lista('creado', 'b.png')))
  await p.locator('.fin-turno').nth(1).waitFor({ state: 'attached' })
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  assert.ok(Math.abs((await leido.boundingBox())!.y - y) < 1, 'el párrafo se movió')
  await p.context().close()
})

test('en el chat más angosto del estudio nada se sale, con 1, 3 o 50 archivos y un nombre larguísimo', {
  skip
}, async () => {
  for (const l of [
    lista('creado', `${'nombre-larguisimo-'.repeat(12)}.xyz`),
    lista('cambiado', 'recortes.json', 'cuadros/esc-01.jpg', 'voces/esc-03.json'),
    [
      ...lista('cambiado', 'recortes.json', 'guion.md', 'portada.png', 'out/final.mp4', 'public/edicion.json'),
      ...lista('creado', ...Array.from({ length: 40 }, (_, i) => `fuentes/${i}.png`)),
      ...lista('borrado', ...Array.from({ length: 5 }, (_, i) => `audio/${i}.wav`))
    ]
  ]) {
    const p = await abrir([...turno(1), deTurno(1, l, { mas: 3, compartida: true, hermit: true, fondo: true })], {
      ancho: 320
    })
    await p.locator('.fin-ver').click()
    const m = await p.locator('.fin-turno').evaluate((el) => {
      const c = el.getBoundingClientRect()
      return {
        sobra: el.scrollWidth - el.clientWidth,
        fuera: [...el.querySelectorAll('.fin-cosa, .fin-ver, .fin-lista')].filter(
          (x) => x.getBoundingClientRect().right > c.right + 0.5
        ).length
      }
    })
    assert.deepEqual(m, { sobra: 0, fuera: 0 }, `${l.length} archivos`)
    await p.context().close()
  }
})
