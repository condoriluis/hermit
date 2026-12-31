/**
 * La comunidad en los dos idiomas: qué se le manda al Worker, qué se hace con sus errores y qué aconseja la ayuda para
 * escribir cuando Codex no puede. El Worker es uno de mentira en esta computadora, y ningún agente arranca: Codex es la
 * función de `CODEX`. Lo de la pantalla va en Chromium con el código de verdad de `web/` y de `server/comunidad.ts`; sin
 * Chromium se salta, como `web/src/marco.test.ts`.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer, type RequestListener, type Server } from 'node:http'
import { createRequire, registerHooks } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, afterEach, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page } from 'playwright-core'
import { type Dicho, ErrorConClave } from '../shared/errores.ts'
import { type Idioma, ponerIdioma } from '../shared/idioma.ts'
import type { Autor, ComentarioComunidad, FeedComunidad, PublicacionComunidad } from '../shared/types.ts'
import { ESPERA } from '../web/src/navegador-de-prueba.ts'
import { responderError } from './http.ts'

const CODEX = { falla: new Error('sin preparar') as Error, pedidos: [] as unknown[][] }
;(globalThis as unknown as { __CODEX__: typeof CODEX }).__CODEX__ = CODEX
const REDACTOR = `data:text/javascript,${encodeURIComponent(
  'export const redactarCodexYoutube = async (...a) => { globalThis.__CODEX__.pedidos.push(a); throw globalThis.__CODEX__.falla }'
)}`
registerHooks({
  resolve: (nombre, contexto, seguir) =>
    /(^|\/)youtube-redactor\.ts$/.test(nombre) ? { url: REDACTOR, shortCircuit: true } : seguir(nombre, contexto)
})

/** Lo que recibe el Worker, y lo que contesta a cada ruta; a lo demás, `{ ok: true }`. */
const recibido: { ruta: string; cuerpo: unknown }[] = []
/** El idioma que dice cada petición al Worker, también las que solo leen: `GET /comunidad en`. */
const idiomas: string[] = []
const contesta: Record<string, { status: number; cuerpo: string }> = {}
const abiertos: Server[] = []
const escuchar = async (f: RequestListener) => {
  const s = createServer(f)
  abiertos.push(s)
  await new Promise<void>((listo) => s.listen(0, '127.0.0.1', listo))
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`
}

const app = mkdtempSync(join(tmpdir(), 'hermit-comunidad-'))
const PAGINA = new Map<string, { tipo: string; texto: string }>()
let base = ''
let redactar: typeof import('./redactar.ts').redactar
before(async () => {
  // Antes de cargar el módulo: así habla con el Worker de mentira.
  process.env.HERMIT_COBRO = await escuchar(async (req, res) => {
    let cuerpo = ''
    for await (const trozo of req) cuerpo += trozo
    const ruta = new URL(req.url!, 'http://x').pathname
    idiomas.push(`${req.method} ${ruta} ${req.headers['x-hermit-idioma']}`)
    if (req.method === 'POST') recibido.push({ ruta, cuerpo: JSON.parse(cuerpo) })
    const r = contesta[ruta] ?? { status: 200, cuerpo: '{"ok":true}' }
    res.writeHead(r.status, { 'content-type': 'application/json' }).end(r.cuerpo)
  })
  redactar = (await import('./redactar.ts')).redactar
  const c = (await import('./comunidad.ts')).comunidad(app, {
    credencial: () => ({ llave: 'de-prueba' }),
    sessions: { meta: () => ({ model: 'codex:gpt', cwd: app }), get: () => undefined } as never,
    video: () => undefined,
    cuadro: async () => '',
    avisar: () => {}
  })
  base = await escuchar(async (req, res) => {
    const url = new URL(req.url!, 'http://x')
    const suyo = PAGINA.get(url.pathname)
    if (suyo) return res.setHeader('content-type', suyo.tipo).end(suyo.texto)
    try {
      if (!(await c.api(req, res, url))) res.writeHead(404).end('{}')
    } catch (e) {
      responderError(res, e)
    }
  })
})
afterEach(() => {
  ponerIdioma('es-419')
  recibido.length = 0
  idiomas.length = 0
})
after(() => {
  for (const s of abiertos) {
    s.closeAllConnections()
    s.close()
  }
  rmSync(app, { recursive: true, force: true })
})

const post = async (ruta: string, cuerpo: object) => {
  const r = await fetch(`${base}${ruta}`, { method: 'POST', body: JSON.stringify(cuerpo) })
  return { status: r.status, ...((await r.json()) as Dicho & { error?: string }) }
}

const ingles = (clave: string) =>
  new ErrorConClave('Codex reached the limit. Connect something else.', { clave, datos: ['Codex'] })
const viejo = (texto: string) => new Error(texto)
/** Cómo falla Codex, y la clave de lo que se le aconseja a la persona: en la comunidad y en lo demás. */
const FALLOS: [Error, string, string][] = [
  [ingles('youtube.limiteSemanal'), 'comunidad.limiteAyuda', 'comunidad.limite'],
  [ingles('youtube.limiteUso'), 'comunidad.limiteAyuda', 'comunidad.limite'],
  [ingles('youtube.conectaCodex'), 'comunidad.conecta', 'comunidad.conecta'],
  [ingles('youtube.conectaAgente'), 'comunidad.conecta', 'comunidad.conecta'],
  [ingles('youtube.otra'), 'comunidad.noPudo', 'comunidad.noPudo'],
  [viejo('Codex alcanzó el límite de uso de tu plan.'), 'comunidad.limiteAyuda', 'comunidad.limite'],
  [viejo('Conecta Codex en Opciones → Agentes.'), 'comunidad.conecta', 'comunidad.conecta'],
  [viejo('Se rompió.'), 'comunidad.noPudo', 'comunidad.noPudo']
]
const CONSEJOS: Record<string, [es: string, en: RegExp]> = {
  'comunidad.limiteAyuda': [
    'Llegaste al límite de tu plan de ChatGPT. Escríbela tú, o pide ayuda cuando se reinicie.',
    /^You’ve reached your ChatGPT plan’s limit\..*ask for help/
  ],
  'comunidad.limite': [
    'Llegaste al límite de tu plan de ChatGPT. Escríbelo tú, o vuelve a intentarlo cuando se reinicie.',
    /^You’ve reached your ChatGPT plan’s limit\..*try again/
  ],
  'comunidad.conecta': ['Conecta tu cuenta de ChatGPT en Opciones → Agentes → Codex.', /^Connect your ChatGPT account/],
  'comunidad.noPudo': ['ChatGPT no pudo responder. Intenta otra vez.', /^ChatGPT couldn’t respond\./]
}

test('el límite y la cuenta de Codex se reconocen por su clave, y sin ella por sus palabras', async () => {
  for (const [error, enComunidad, enLoDemas] of FALLOS) {
    CODEX.falla = error
    ponerIdioma('es-419')
    const es = await post('/api/comunidad/redactar', { texto: 'hola', origen: { hilo: 'h1' } })
    assert.deepEqual(es, { status: 502, error: CONSEJOS[enComunidad][0], clave: enComunidad, datos: ['ChatGPT'] })
    await assert.rejects(redactar('codex:gpt', app, '', '', {}), { message: CONSEJOS[enLoDemas][0], clave: enLoDemas })

    ponerIdioma('en')
    const en = await post('/api/comunidad/redactar', { texto: 'hola', origen: { hilo: 'h1' } })
    assert.equal(en.clave, enComunidad)
    assert.match(en.error!, CONSEJOS[enComunidad][1])
    await assert.rejects(redactar('codex:gpt', app, '', '', {}), { message: CONSEJOS[enLoDemas][1], clave: enLoDemas })
  }
})

/** La huella de lo que se le pide al agente en español: no cambia ni una letra. */
const AYUDA_DE_SIEMPRE = '9f869999b2a1bb94aead5ed1ba14262d08b67f68db9f8fb7e1f10f18a1cb69a8'
test('la ayuda para escribir pide el idioma de la app; en español, lo mismo que siempre', async () => {
  CODEX.falla = new Error('Se rompió.')
  const pedida = async (i: Idioma) => {
    ponerIdioma(i)
    CODEX.pedidos.length = 0
    await post('/api/comunidad/redactar', { texto: 'hola', origen: { hilo: 'h1' } })
    return String(CODEX.pedidos[0][7])
  }
  const es = await pedida('es-419')
  assert.equal(createHash('sha256').update(es).digest('hex'), AYUDA_DE_SIEMPRE)
  const en = await pedida('en')
  assert.ok(!en.includes('Español latino'), 'no pide español')
  assert.match(en, /en inglés/)
  assert.equal(en.split('\n').slice(0, -1).join('\n'), es.split('\n').slice(0, -1).join('\n'), 'solo cambia el idioma')
})

test('un error del Worker sale en el idioma de la app con su clave, y como llega sin ella', async () => {
  const frase = 'Ya publicaste 10 veces hoy. Mañana sigues.'
  const casos: [object, string][] = [
    [
      { error: frase, clave: 'comunidad.topePublicaciones', datos: [10] },
      'You’ve already posted 10 times today. You can post again tomorrow.'
    ],
    [{ error: frase }, frase],
    [{ error: frase, clave: 'comunidad.unaDeMañana', datos: [10] }, frase],
    [{ error: frase, clave: 'comunidad.topePublicaciones' }, frase]
  ]
  // La primera se reenvía tal cual; la segunda la lee antes esta computadora.
  for (const ruta of ['/api/comunidad/publicar', '/api/mejoras'])
    for (const [cuerpo, en] of casos) {
      contesta['/comunidad/publicar'] = { status: 429, cuerpo: JSON.stringify(cuerpo) }
      ponerIdioma('es-419')
      assert.deepEqual(await post(ruta, { texto: 'hola' }), { status: 429, ...cuerpo, error: frase }, ruta)
      ponerIdioma('en')
      assert.deepEqual(await post(ruta, { texto: 'hola' }), { status: 429, ...cuerpo, error: en }, ruta)
    }
  delete contesta['/comunidad/publicar']
})

test('cada petición al Worker dice el idioma de la app, y el español alargado va como español', async () => {
  for (const [i, dice] of [
    ['es-419', 'es-419'],
    ['en', 'en'],
    ['es-419-x-largo', 'es-419']
  ] as const) {
    idiomas.length = 0
    ponerIdioma(i)
    await (await fetch(`${base}/api/comunidad`)).text()
    await post('/api/comunidad/c/c1/reportar', { motivo: 'Otro' })
    await (await fetch(`${base}/api/comunidad/archivo?tipo=image/png`, { method: 'POST', body: 'x' })).text()
    await post('/api/mejoras', { texto: 'hola' })
    assert.deepEqual(idiomas, [
      `GET /comunidad ${dice}`,
      `POST /comunidad/c/c1/reportar ${dice}`,
      `PUT /comunidad/archivo ${dice}`,
      `POST /comunidad/publicar ${dice}`
    ])
  }
})

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

const ana: Autor = { id: 'ana', nombre: 'Ana', creador: false }
const publicacion: PublicacionComunidad = {
  id: 'p1',
  categoria: 'mejoras',
  titulo: 'Exportar más rápido',
  texto: 'Que tarde menos.',
  adjuntos: [],
  autor: ana,
  creada: '2026-12-20T10:00:00.000Z',
  actividad: '2026-12-20T10:00:00.000Z',
  likes: 1,
  megusta: false,
  comentarios: 1,
  comentaron: [ana],
  fijada: false
}
const comentario: ComentarioComunidad = {
  id: 'c1',
  autor: ana,
  texto: 'Yo también.',
  creada: '2026-12-20T11:00:00.000Z',
  likes: 0,
  megusta: false
}
const feed: FeedComunidad = {
  publicaciones: [publicacion],
  mas: false,
  miembros: 1,
  activos: 1,
  avisos: 0,
  yo: { id: 'yo', nombre: 'Luz', creador: false, publicaciones: 1, comentarios: 1 },
  roadmap: { metas: [] }
}

let navegador: Browser | undefined
after(() => navegador?.close())
/** La pantalla de la comunidad, sola; `ponerIdioma` queda en la página para cambiarlo con ella abierta. */
async function pantalla(): Promise<Page> {
  if (!navegador) {
    contesta['/comunidad'] = { status: 200, cuerpo: JSON.stringify(feed) }
    contesta['/comunidad/p/p1'] = {
      status: 200,
      cuerpo: JSON.stringify({ publicacion, comentarios: [comentario] })
    }
    const armada = await build({
      stdin: {
        contents: `import { createRoot } from 'react-dom/client'
          import { ponerIdioma } from '../../shared/idioma.ts'
          import { Comunidad } from './Comunidad'
          window.ponerIdioma = ponerIdioma
          createRoot(document.querySelector('main')).render(<Comunidad />)`,
        loader: 'tsx',
        resolveDir: join(import.meta.dirname, '..', 'web', 'src')
      },
      bundle: true,
      write: false,
      outdir: 'sin-escribir',
      jsx: 'automatic',
      logLevel: 'silent',
      external: ['*.ttf', '*.woff2', '*.svg', '*.png', '*.webp'],
      define: { 'import.meta.env': '{}' }
    })
    const js = armada.outputFiles.find((f) => f.path.endsWith('.js'))!.text
    PAGINA.set('/app.js', { tipo: 'text/javascript; charset=utf-8', texto: js })
    PAGINA.set('/', {
      tipo: 'text/html; charset=utf-8',
      texto: '<!doctype html><main></main><script type="module" src="/app.js"></script>'
    })
    navegador = await chromium.launch({ executablePath: CHROME })
  }
  const p = await (await navegador.newContext({ viewport: { width: 900, height: 600 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  await p.goto(base)
  return p
}
const cambiar = (p: Page, i: Idioma) =>
  p.evaluate((i) => (window as unknown as { ponerIdioma(i: string): void }).ponerIdioma(i), i)

test('reportar una publicación y un comentario manda lo mismo en los dos idiomas', { skip }, async () => {
  const TEXTOS = {
    'es-419': {
      publicacion: 'Reportar la publicación',
      comentario: 'Reportar el comentario',
      spam: 'Es spam o publicidad',
      ajeno: 'No tiene que ver con Hermit',
      otro: 'Otro',
      reportar: 'Reportar',
      listo: 'Listo'
    },
    en: {
      publicacion: 'Report post',
      comentario: 'Report comment',
      spam: 'It’s spam or advertising',
      ajeno: 'It has nothing to do with Hermit',
      otro: 'Other',
      reportar: 'Report',
      listo: 'Done'
    }
  }
  for (const [i, t] of Object.entries(TEXTOS)) {
    recibido.length = 0
    const p = await pantalla()
    await cambiar(p, i as Idioma)
    await p.getByRole('button', { name: publicacion.titulo }).first().click()
    const reportar = async (que: 'publicacion' | 'comentario', motivo: 'spam' | 'ajeno' | 'otro', detalle: string) => {
      if (que === 'comentario') await p.locator('.com-comentario').hover()
      await p.getByRole('button', { name: t[que], exact: true }).click()
      await p.getByRole('radio', { name: t[motivo], exact: true }).click()
      await p.locator('.com-detalle').fill(detalle)
      await p.getByRole('button', { name: t.reportar, exact: true }).click()
      await p.getByRole('button', { name: t.listo, exact: true }).click()
    }
    await reportar('comentario', 'spam', '')
    await reportar('comentario', 'ajeno', 'Vende otra cosa')
    await reportar('publicacion', 'otro', 'Es una copia')
    assert.deepEqual(
      recibido,
      [
        { ruta: '/comunidad/c/c1/reportar', cuerpo: { motivo: 'Es spam o publicidad' } },
        { ruta: '/comunidad/c/c1/reportar', cuerpo: { motivo: 'No tiene que ver con Hermit: Vende otra cosa' } },
        { ruta: '/comunidad/p/p1/reportar', cuerpo: { motivo: 'Es una copia' } }
      ],
      i
    )
    await p.context().close()
  }
})

test('cambiar el idioma con algo a medio escribir no lo pierde, ni toca lo que escribieron otros', {
  skip
}, async () => {
  contesta['/comunidad/publicar'] = { status: 200, cuerpo: JSON.stringify({ ...publicacion, id: 'p2' }) }
  const p = await pantalla()
  await p.getByRole('button', { name: 'Escribe algo' }).click()
  await p.getByPlaceholder('Título').fill('Mi título')
  await p.locator('.com-elegir select').selectOption('ayuda')
  const texto = p.locator('.esc textarea')
  await texto.fill('A medias')
  await cambiar(p, 'en')
  await p.getByRole('button', { name: 'Post', exact: true }).waitFor()
  assert.equal(await p.getByPlaceholder('Title').inputValue(), 'Mi título')
  assert.equal(await texto.inputValue(), 'A medias')
  assert.equal(await texto.evaluate((el) => el === document.activeElement), true, 'con su foco')
  assert.equal(await p.locator('.com-elegir select').inputValue(), 'ayuda')
  await p.getByText('Exportar más rápido').waitFor()
  await p.getByRole('button', { name: 'Post', exact: true }).click()
  await p.locator('.com-escribe').waitFor()
  assert.deepEqual(recibido, [
    {
      ruta: '/comunidad/publicar',
      cuerpo: { categoria: 'ayuda', titulo: 'Mi título', texto: 'A medias', adjuntos: [] }
    }
  ])
  await p.context().close()
})
