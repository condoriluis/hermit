import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { type Idioma, ponerIdioma } from '../../shared/idioma.ts'
import { textos } from './textos/index.ts'
import { IMAGEN_MIN, LINEA_MIN } from './linea-tiempo-alto.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/**
 * El Editor de verdad (el monitor, el panel Medios y la línea de tiempo, con sus hojas) en Chromium, en cada tamaño de
 * ventana: la imagen conserva su mínimo, el inspector no tapa la barra y nada se mueve a mitad de un gesto. Sin servidor
 * ni videos: aquí solo se mide. Sin Chromium se salta, como `nuevo.test.ts`.
 */
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

/** El sitio del Editor en ventanas de 900×600, 1024×640, 1280×800, 1440×1080 y 2560×1080: sin la barra, la cabecera ni las fases. */
const TAMANOS = [
  [848, 477],
  [972, 517],
  [1040, 677],
  [1200, 957],
  [2320, 957]
] as const
/** El mínimo de la ventana con zoom al 150 %. */
const CON_ZOOM = [548, 277] as const

// El orden de las hojas es el de main.tsx: las de cada componente, antes que las comunes.
const PAGINA = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ponerIdioma } from '../../shared/idioma'
import { MonitorRecortes } from './RecortesClip'
import { PanelMedios } from './PanelMedios'
import { LineaDeTiempo } from './LineaDeTiempo'
import { crearReloj } from './Monitor'
import './Estudio.css'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((m) => m[0]).join('\n')}
ponerIdioma(window.caso.idioma ?? 'es-419')
const nada = () => {}
const { pistas, formato, estado = { estado: 'nada' } } = window.caso
const clip = (i) => ({ nombre: 'esc-0' + i, ruta: '/p/' + i + '.mp4', duracion: 4, mtime: 1, audio: true })
const datos = { proyecto: '/p', modo: 'clips', clips: [1, 2, 3].map(clip), estado, audios: [] }
const escenas = [0, 1, 2].map((i) => ({ id: 'e' + i, marca: '0' + (i + 1), nombre: 'esc', desde: i * 4, hasta: i * 4 + 4 }))
const audios = Array.from({ length: pistas }, (_, i) => ({ id: 'a' + i, nombre: 'Audio ' + i, src: 'a.wav', desde: i / 4, hasta: 6 + i / 4, volumen: 1, carril: i }))
const textos = [0, 1].map((i) => ({ id: 't' + i, tipo: 'texto', texto: 'Texto', desde: i, hasta: i + 3 }))
const reloj = crearReloj()
const motor = { reloj, modo: 'nada', playing: false, duracion: 0, silencio: false, setSilencio: nada, ir: nada, play: nada, pausa: nada, marcos: {}, elems: { current: new Map() } }
const editar = { onToggleSilencioPista: nada, onToggleBloquearAudio: nada, onToggleOcultarVideo: nada, onToggleBloquearVideo: nada, onAgregarTexto: nada, onSoltarMedio: nada, alLado: nada, onToggleSnap: nada, snap: true }
const vista = <div className="segmento">{['Editor', 'Exportado'].map((v) => <button key={v}>{v}</button>)}</div>
function Pagina() {
  return <section className="session estudio" data-chat="fuera" style={{ gridTemplateColumns: 'minmax(0, 1fr) 0px', height: '100%' }}>
    <MonitorRecortes donde={{ sesion: 's' }} datos={datos} ajustes={{}} orden={[]} audios={[]} textos={[]} subtitulos={[]} encima={{ imagenes: [] }}
      efectos={[]} formato={formato} estadoGuardado="guardado" onGuardarAhora={async () => true} onTiempo={nada} control={{ current: null }} visible motor={motor}
      vistaSelector={vista} inspector={<div className="rec-inspector-cuerpo">{'Un ajuste. '.repeat(200)}</div>}
      medios={<PanelMedios donde={{ sesion: 's' }} urlDe={(s) => s} fuentes={[]} />} />
    <LineaDeTiempo sessionId="s" duracion={12} gesto={false} reloj={reloj} playing={false} escenas={escenas} piezas={[]} pistas={[]} audios={audios} textos={textos}
      sinEscenas="" onIr={nada} onRango={nada} onEscena={nada} onPieza={nada} editar={editar} />
  </section>
}
createRoot(document.getElementById('root')).render(<Pagina />)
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

type Caso = {
  pistas: number
  formato: 'vertical' | 'horizontal' | 'cuadrado'
  medios?: boolean
  estado?: object
  idioma?: Idioma
}
async function abrir([width, height]: readonly [number, number], caso: Caso): Promise<Page> {
  const contexto = await navegador.newContext({ viewport: { width, height } })
  const p = await contexto.newPage()
  p.setDefaultTimeout(ESPERA)
  // tsx envuelve con `__name` las funciones con nombre, también las que se mandan a la página.
  await p.addInitScript('globalThis.__name = (f) => f')
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><style>${css} html, body, #root { height: 100%; }</style><div id="root"></div><script>window.caso = ${JSON.stringify(caso)}</script>`
      })
    return pathname.startsWith('/api/') ? r.fulfill({ status: 404, json: { error: 'sin servidor' } }) : r.abort()
  })
  await p.goto('http://hermit.test/')
  const fallo = new Promise<never>((_, mal) => p.once('pageerror', mal))
  await p.addScriptTag({ content: js })
  await Promise.race([p.waitForSelector('.audio-clip'), fallo])
  const plegado = await p.locator('.medios.plegado').count()
  if (!!plegado === !!caso.medios) await p.locator('.medios-plegar').click()
  await asentado(p)
  return p
}
/** Hasta que la línea deja de cambiar de alto: sus medidas llegan por un `ResizeObserver`. */
const asentado = (p: Page) =>
  p.evaluate(async () => {
    const alto = () => document.querySelector<HTMLElement>('.linea')!.offsetHeight
    for (let antes = -1, iguales = 0; iguales < 5; ) {
      await new Promise(requestAnimationFrame)
      iguales = alto() === antes ? iguales + 1 : 0
      antes = alto()
    }
  })
const imagen = (p: Page) => p.evaluate(() => document.querySelector('.monitor-caja')!.clientHeight)
/** Lo que no se puede tocar: fuera de la ventana o con algo encima. */
const tapados = (p: Page, sel: string) =>
  p.evaluate((sel) => {
    const mal: string[] = []
    for (const e of document.querySelectorAll(sel)) {
      const { x, y, right, bottom, width, height } = e.getBoundingClientRect()
      if (!width) continue
      const c = document.elementFromPoint(x + width / 2, y + height / 2)
      if (x < 0 || y < 0 || right > innerWidth || bottom > innerHeight || !e.contains(c))
        mal.push(`${e.className || e.textContent} (${c?.className})`)
    }
    return mal
  }, sel)
const BARRA = '.transporte button, .rec-guardado, .linea-barra button'

for (const t of TAMANOS)
  test(`a ${t.join('×')} la imagen conserva su mínimo, con la barra entera a la vista`, { skip }, async () => {
    for (const caso of [
      { pistas: 1, formato: 'vertical' },
      { pistas: 12, formato: 'vertical' },
      { pistas: 12, formato: 'horizontal', medios: true },
      { pistas: 12, formato: 'cuadrado', medios: true }
    ] as const) {
      const p = await abrir(t, caso)
      const alto = await imagen(p)
      assert.ok(alto >= Math.max(IMAGEN_MIN, Math.floor(t[1] * 0.4)), `${alto} px con ${JSON.stringify(caso)}`)
      assert.deepEqual(await tapados(p, BARRA), [], JSON.stringify(caso))
      const [inspector, monitor] = await Promise.all(
        ['.rec-inspector', '.monitor-marco'].map(async (s) => (await p.locator(s).boundingBox())!)
      )
      assert.ok(inspector.x >= monitor.x + monitor.width - 1, 'el inspector va al lado del monitor')
      await p.context().close()
    }
  })

test('con zoom al 150 % en la ventana mínima, la barra y la línea siguen al alcance', { skip }, async () => {
  for (const medios of [false, true]) {
    const p = await abrir(CON_ZOOM, { pistas: 12, formato: 'vertical', medios })
    assert.deepEqual(await tapados(p, BARRA), [])
    assert.equal((await p.locator('.linea').boundingBox())!.height, LINEA_MIN)
    assert.ok((await imagen(p)) >= 70)
    await p.context().close()
  }
})

test('exportando, o con un error largo, «Exportar» y «Cancelar» siguen a la vista y la imagen conserva su mínimo', {
  skip
}, async () => {
  for (const t of [TAMANOS[0], TAMANOS[2]])
    for (const estado of [
      { estado: 'corriendo', progreso: 43, etapa: 'Renderizando la escena 5 de 8' },
      { estado: 'error', motivo: 'No se pudo leer clips/esc-05.mp4: el archivo está dañado o incompleto. '.repeat(3) }
    ])
      for (const medios of [false, true]) {
        const p = await abrir(t, { pistas: 12, formato: 'vertical', medios, estado })
        const que = `${t.join('×')} ${estado.estado} ${medios ? 'con' : 'sin'} Medios`
        assert.deepEqual(await tapados(p, '.transporte button'), [], que)
        assert.equal(await p.locator('.rec-cancelar').count(), estado.estado === 'corriendo' ? 1 : 0)
        assert.ok((await imagen(p)) >= IMAGEN_MIN, que)
        await p.context().close()
      }
})

test('en una línea baja se llega a todas las filas: solo la regla se queda fija', { skip }, async () => {
  const p = await abrir(TAMANOS[0], { pistas: 12, formato: 'vertical' })
  await p.evaluate(() => {
    document.querySelector('.linea-scroll')!.scrollTop = 300
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
  const [vista, regla, video, nombres] = await p.evaluate(() =>
    ['.linea-scroll', '.regla', '.pista-escenas', '.linea-nombres'].map((s) => {
      const e = document.querySelector(s)!
      return { ...e.getBoundingClientRect().toJSON(), scroll: e.scrollTop }
    })
  )
  assert.equal(regla.top, vista.top)
  assert.ok(video.bottom <= regla.bottom, 'Video se fue con las demás')
  assert.equal(nombres.scroll, 300)
  await p.context().close()
})

test('al llegar con el teclado a un botón de otra fila, se ve y sus pistas van con él', { skip }, async () => {
  for (const t of [TAMANOS[0], TAMANOS[2]]) {
    const p = await abrir(t, { pistas: 12, formato: 'vertical' })
    await p.locator('.fila-texto button').focus()
    for (let i = 0; i < 26; i++) {
      await p.keyboard.press('Tab')
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      const r = await p.evaluate(() => {
        const e = document.activeElement as HTMLElement
        const b = e.getBoundingClientRect()
        return {
          dentro: !!e.closest('.linea-nombres'),
          visible: e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)),
          desfase:
            document.querySelector('.linea-nombres')!.scrollTop - document.querySelector('.linea-scroll')!.scrollTop
        }
      })
      if (r.dentro) assert.deepEqual(r, { dentro: true, visible: true, desfase: 0 }, `Tab ${i + 1} a ${t.join('×')}`)
    }
    await p.context().close()
  }
})

test('la imagen no cambia de alto a mitad de un gesto: ni con una fila nueva ni con una pista más alta', {
  skip
}, async () => {
  const p = await abrir(TAMANOS[2], { pistas: 1, formato: 'vertical', medios: true })
  await p.locator('.medios-pestanas button', { hasText: 'Efectos' }).click()
  const alto = await imagen(p)
  const linea = (await p.locator('.linea-scroll').boundingBox())!
  await p.locator('.medios-efecto').first().hover()
  await p.mouse.down()
  // El navegador tarda un par de movimientos en dar el arrastre por empezado.
  const efecto = (await p.locator('.medios-efecto').first().boundingBox())!
  await p.mouse.move(efecto.x + 30, efecto.y + 30, { steps: 3 })
  await p.mouse.move(linea.x + 100, linea.y + 60, { steps: 8 })
  await p.mouse.move(linea.x + 104, linea.y + 62, { steps: 3 })
  await p.waitForSelector('.pista-efectos')
  await asentado(p)
  assert.equal(await imagen(p), alto, 'con la fila de efectos bajo el puntero')
  await p.mouse.move(linea.x + 100, linea.y - 80, { steps: 3 })
  await p.mouse.up()
  await asentado(p)

  await p.locator('.linea-pista-alto').hover()
  const borde = (await p.locator('.linea-pista-alto').boundingBox())!
  await p.mouse.down()
  await p.mouse.move(borde.x + 40, borde.y + 40, { steps: 6 })
  await asentado(p)
  assert.equal(await imagen(p), alto, 'con la pista a medio estirar')
  await p.mouse.up()
  await asentado(p)
  assert.ok((await imagen(p)) < alto, 'al soltar, la línea toma lo que mide')
  await p.context().close()
})

test('la guía de la línea se abre entera dentro de la ventana, con su botón de cerrar', { skip }, async () => {
  for (const t of [TAMANOS[0], CON_ZOOM])
    for (const [idioma, boton] of [
      ['es-419', 'Guía y atajos de la línea de tiempo'],
      ['en', 'Timeline guide and shortcuts'],
      ['es-419-x-largo', /^Guía y atajos de la línea de tiempo/]
    ] as const) {
      const p = await abrir(t, { pistas: 12, formato: 'vertical', idioma })
      await p.getByRole('button', { name: boton }).click()
      const que = `${t.join('×')} ${idioma}`
      assert.deepEqual(await tapados(p, '.linea-info, .linea-info-cerrar'), [], que)
      const ancho = await p.locator('.linea-info').evaluate((e) => [e.scrollWidth, e.clientWidth])
      assert.ok(ancho[0] <= ancho[1], `${que}: ${ancho}`)
      await p.context().close()
    }
})

/** Dónde queda lo que mide la línea: cada fila, cada pieza y la columna de los nombres. */
const medidas = (p: Page) =>
  p.evaluate(() =>
    ['.linea', '.linea-nombres', '.linea-nombres > *', '.escena', '.audio-clip', '.capa', '.regla'].map((s) =>
      [...document.querySelectorAll(s)].map((e) => {
        const { x, y, width, height } = e.getBoundingClientRect()
        return [x, y, width, height].map(Math.round)
      })
    )
  )

test('en inglés la línea mide lo mismo, y con textos un 35 % más largos no se corta ningún botón', {
  skip
}, async (contexto) => {
  contexto.after(() => ponerIdioma('es-419'))
  for (const t of [CON_ZOOM, TAMANOS[0], TAMANOS[2]])
    for (const estado of [undefined, { estado: 'corriendo', progreso: 43, etapa: 'Renderizando la escena 5 de 8' }]) {
      let es: Awaited<ReturnType<typeof medidas>> | undefined
      for (const idioma of ['es-419', 'en', 'es-419-x-largo'] as const) {
        const p = await abrir(t, { pistas: 12, formato: 'vertical', idioma, estado })
        const que = `${t.join('×')} ${idioma} ${estado ? 'exportando' : ''}`
        ponerIdioma(idioma)
        assert.equal(await p.locator('.linea-titulo').textContent(), textos('linea').titulo)
        const m = await medidas(p)
        es ??= m
        // Con los textos alargados, los botones del monitor pueden pasar a otra fila y la línea cede alto: lo ancho, igual.
        const mide = (x: typeof m) => (idioma === 'es-419-x-largo' ? x.map((l) => l.map(([x, , w]) => [x, w])) : x)
        assert.deepEqual(mide(m), mide(es), que)
        assert.deepEqual(await tapados(p, '.transporte button, .linea-barra button'), [], que)
        // En la columna de los nombres, cada botón cabe; el nombre solo se corta con los textos alargados.
        const [fuera, cortados] = await p.evaluate(() => {
          const borde = document.querySelector('.linea-nombres')!.getBoundingClientRect().right
          const todos = (s: string) => [...document.querySelectorAll(s)]
          return [
            todos('.linea-nombres button').filter((b) => b.getBoundingClientRect().right > borde),
            todos('.linea-nombre-pista > span').filter((n) => n.scrollWidth > n.clientWidth)
          ].map((l) => l.map((e) => e.getAttribute('aria-label') ?? e.textContent))
        })
        assert.deepEqual(fuera, [], que)
        if (idioma !== 'es-419-x-largo') assert.deepEqual(cortados, [], que)
        await p.context().close()
      }
    }
})

test('la etapa del export se dice en el idioma de la app si trae su clave; sin ella, como se guardó', {
  skip
}, async () => {
  for (const [estado, dice] of [
    [{ etapa: 'JSON inválido', clave: 'base.jsonInvalido' }, '43% · Invalid JSON'],
    [{ etapa: 'Renderizando la escena 5 de 8' }, '43% · Renderizando la escena 5 de 8']
  ] as const) {
    const caso = { estado: 'corriendo', progreso: 43, ...estado }
    const p = await abrir(TAMANOS[2], { pistas: 1, formato: 'vertical', idioma: 'en', estado: caso })
    assert.equal(await p.locator('.rec-estado-txt').textContent(), dice)
    await p.context().close()
  }
})
