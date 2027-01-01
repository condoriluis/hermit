import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser } from 'playwright-core'
import { chromiumDelSistema } from '../../server/chromium.ts'
import { ponerIdioma } from '../../shared/idioma.ts'
import type { AgentEvent } from '../../shared/types.ts'
import {
  archivosProducidos,
  camposDe,
  camposDeSalida,
  camposDeVideo,
  datosEscritos,
  datosLeidos,
  dentroDe,
  filaDeVideo,
  lineaDeError,
  loQueEs,
  sinNombres
} from './fila-herramienta.ts'
import { toolSummary } from './items.ts'
import { ESPERA } from './navegador-de-prueba.ts'

const P = '/home/ana/videos/marte'
const hecho = (name: string, input: unknown, output = '', mas: object = {}) => ({
  name,
  input,
  output,
  done: true,
  error: false,
  ...mas
})
const rutas = (...a: Parameters<typeof hecho>) => archivosProducidos(hecho(...a), P).map((p) => p.ruta)
/** Lo de un MCP como lo guarda Codex. */
const deCodex = (text: string) => JSON.stringify({ content: [{ type: 'text', text }] })

test('archivosProducidos: lo que escribe el agente, con la forma de cada uno', () => {
  assert.deepEqual(archivosProducidos(hecho('Write', { file_path: `${P}/img/a.png`, content: '…' }), P), [
    { ruta: 'img/a.png', tipo: 'imagen' }
  ])
  assert.deepEqual(
    rutas('Edit', { changes: [{ path: `${P}/b.webp`, kind: { type: 'add' } }, { path: `${P}/c.md` }] }),
    ['b.webp']
  )
  assert.deepEqual(rutas('Write', { file_path: `${P}/guion.md` }), [])
})

test('archivosProducidos: lo que deja Flow o la voz, y lo de otro MCP', () => {
  const lista = `Lista: ${P}/clips/esc 03.mp4 (Veo 3.1 - Lite, 10 créditos gastados, pedido x1).`
  for (const salida of [lista, deCodex(lista)])
    assert.deepEqual(archivosProducidos(hecho('mcp__flow__estado_flow', { id: 'x1' }, salida), P), [
      { ruta: 'clips/esc 03.mp4', tipo: 'video' }
    ])
  assert.deepEqual(
    archivosProducidos(
      hecho(
        'mcp__voz__generar_voz',
        { salida: `${P}/voz.wav` },
        `Lista: ${P}/voz.wav (31 s de voz, Fola, 80 palabras).`
      ),
      P
    ),
    [{ ruta: 'voz.wav', tipo: 'audio' }]
  )
  // Pedido, pero aún no está.
  assert.deepEqual(rutas('mcp__flow__generar_video', { salida: `${P}/esc-03.mp4` }, 'Sigue generándose (Veo).'), [])
  assert.deepEqual(rutas('mcp__dibujo__export', { output_path: 'out/a.jpg' }, `Saved ${P}/out/a.jpg and out/b.mp3.`), [
    'out/a.jpg',
    'out/b.mp3'
  ])
})

test('archivosProducidos: nada de fuera del proyecto, de lo que solo mira, ni de lo que falló o no acabó', () => {
  const guarda = (texto: string) => rutas('mcp__dibujo__export', {}, texto)
  for (const fuera of [
    '/etc/a.png',
    `${P}/../otro/a.png`,
    `${P}-2/a.png`,
    'https://x.test/img/a.png',
    '~/a.png',
    'C:\\otra\\a.png',
    'file:///tmp/a.png'
  ]) {
    assert.deepEqual(guarda(`Saved to ${fuera}`), [], fuera)
    assert.deepEqual(rutas('Write', { file_path: fuera }), [], fuera)
  }
  assert.deepEqual(rutas('mcp__editor__timeline_leer', {}, `{"fuente":"${P}/clips/a.mp4"}`), [])
  assert.deepEqual(rutas('mcp__disco__list_files', {}, `${P}/a.png`), [])
  assert.deepEqual(rutas('Bash', { command: 'ls' }, `${P}/a.png`), [])
  assert.deepEqual(rutas('Write', { file_path: `${P}/a.png` }, '', { error: true }), [])
  assert.deepEqual(rutas('Write', { file_path: `${P}/a.png` }, '', { done: false }), [])
  assert.deepEqual(archivosProducidos(hecho('Write', { file_path: 'a.png' }), ''), [])
})

test('dentroDe: con las barras y las mayúsculas de Windows, y las rutas relativas', () => {
  assert.equal(dentroDe('c:\\Videos\\Marte\\out\\a.png', 'C:\\videos\\marte'), 'out/a.png')
  assert.equal(dentroDe(`${P}/OUT/a.png`, `${P}/`), 'OUT/a.png')
  assert.equal(dentroDe('/home/ana/videos/MARTE/a.png', P), undefined)
  assert.equal(dentroDe('./out/a.png', P), 'out/a.png')
  assert.equal(dentroDe('marte/out/a.png', P), 'out/a.png')
  assert.deepEqual(
    archivosProducidos(hecho('mcp__x__save', {}, '{"file":"C:\\\\v\\\\mi video\\\\a.png"}'), 'C:\\v\\mi video'),
    [{ ruta: 'a.png', tipo: 'imagen' }]
  )
})

test('lineaDeError: la última línea que dice en qué falló', () => {
  const casos: [string, string][] = [
    ['<tool_use_error>File does not exist.</tool_use_error>', 'File does not exist.'],
    ['Exit code 1\nleyendo…\nfaltan los clips esc-03\n\n', 'faltan los clips esc-03'],
    [
      "Exit code 1\nnode:fs:10\n    throw e\n    ^\n\nError: ENOENT: no such file, open 'x'\n    at open (node:fs:10:3)\n    at main (/p/a.mjs:2:1) {\n  errno: -2,\n  code: 'ENOENT'\n}\n\nNode.js v22.1.0\n",
      "Error: ENOENT: no such file, open 'x'"
    ],
    [
      'Traceback (most recent call last):\n  File "a.py", line 3, in <module>\nValueError: sin voz\n',
      'ValueError: sin voz'
    ],
    [deCodex('No salió: sin créditos'), 'No salió: sin créditos'],
    ['\u001b[31mfalló el render\u001b[0m\r\n', 'falló el render'],
    ['Exit code 2', 'Exit code 2'],
    ['', '']
  ]
  for (const [salida, linea] of casos) assert.equal(lineaDeError(salida), linea)
  const larga = lineaDeError('x'.repeat(500))
  assert.equal(larga.length, 160)
  assert.ok(larga.endsWith('…'))
})

test('en inglés: los campos con su etiqueta, y lo que dejó una herramienta desconocida se sigue viendo', (t) => {
  t.after(() => ponerIdioma('es-419'))
  ponerIdioma('en')
  assert.deepEqual(camposDe('generar_voz', { texto: 'hola', salida: `${P}/voz.wav`, repetir: true }), [
    { etiqueta: 'Text', valor: 'hola' },
    { etiqueta: 'Saves it to', valor: `${P}/voz.wav` }
  ])
  assert.deepEqual(camposDe('mcp__x__hacer', { cosa: true }), [{ etiqueta: 'Cosa', valor: 'Yes' }])
  assert.deepEqual(rutas('mcp__otro__make_image', { output: `${P}/a.png` }), ['a.png'])
})

test('camposDe: lo que se le pidió, con etiquetas', () => {
  const campos = (name: string, input: unknown) => camposDe(name, input).map((c) => `${c.etiqueta}: ${c.valor}`)
  assert.deepEqual(campos('Bash', { command: 'ls', description: 'Mira la carpeta', timeout: 5 }), [
    'Comando: ls',
    'Para qué: Mira la carpeta'
  ])
  // Los adaptadores repiten la ruta en `file_path`.
  assert.deepEqual(campos('Read', { path: '/p/a.md', file_path: '/p/a.md', limit: 20 }), [
    'Dónde: /p/a.md',
    'Líneas: 20'
  ])
  assert.deepEqual(
    campos('mcp__editor__timeline_acciones', {
      proyecto: 'marte',
      acciones: [
        { tipo: 'trim', clipId: 'esc-03', hasta: 7.6, idempotencyKey: 'k' },
        { tipo: 'addText', texto: 'Hola', desde: 0, hasta: 2 }
      ]
    }),
    ['Recorta: esc-03 · hasta 7.6', 'Pone un texto: Hola · desde 0 · hasta 2']
  )
  assert.deepEqual(campos('TodoWrite', { todos: [{ content: 'Voz', status: 'in_progress' }] }), ['En curso: Voz'])
  assert.deepEqual(campos('Edit', { changes: [{ path: 'a.md', kind: { type: 'add' }, diff: 'x' }] }), ['Crea: a.md'])
  assert.deepEqual(campos('mcp__github__create_issue', { issueTitle: 'Falla', labels: ['a', 'b'], raro: { x: 1 } }), [
    'Issue title: Falla',
    'Labels: a\nb'
  ])
  assert.equal(camposDe('Write', { content: 'x'.repeat(9000) })[0].valor.length, 401)
  // Una ruta de la carpeta del hilo, desde ella; la de fuera, entera.
  const enCarpeta = (file_path: string, carpeta: string) => camposDe('Read', { file_path }, carpeta)[0].valor
  assert.equal(enCarpeta('/home/ana/marte/clips/a.mp4', '/home/ana/marte'), 'clips/a.mp4')
  assert.equal(enCarpeta('C:\\ana\\marte\\guion.md', 'C:\\ana\\marte'), 'guion.md')
  assert.equal(enCarpeta('/home/ana/otra/a.md', '/home/ana/marte'), '/home/ana/otra/a.md')
  for (const input of [undefined, null, 'texto', 3, [], {}]) assert.deepEqual(camposDe('Bash', input), [])
})

/* ————— En Chromium: la fila, y lo que se pide al servidor ————— */

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (x) => x && existsSync(x)
)
const skip = CHROME ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
const PAGINA = `
import { createRoot } from 'react-dom/client'
import { Timeline } from './Timeline'
import { eventos } from './eventos'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
eventos.conexion(true)
eventos.abrir('uno', () => false)
createRoot(document.getElementById('root')).render(<Timeline running={false} background={[]} sessionId="uno" carpeta="${P}" estudio={location.search ? { ir() {} } : undefined} />)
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

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)
/** Un hilo acabado. `/archivo` solo tiene `foto.png`; `/salida` da la salida entera de una herramienta. */
async function abrir(events: AgentEvent[], salida = '', enVideo = false) {
  const p = await (await navegador.newContext({ viewport: { width: 420, height: 600 } })).newPage()
  p.setDefaultTimeout(ESPERA)
  const pedidos: string[] = []
  await p.route('**/*', (r) => {
    const { pathname, searchParams } = new URL(r.request().url())
    if (pathname === '/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root { height: 100%; } #root { display: flex; flex-direction: column; }</style><div id="root"></div>`
      })
    if (pathname.endsWith('/historial')) return r.fulfill({ json: { events } })
    if (!pathname.startsWith('/api/')) return r.abort()
    const ruta = searchParams.get('ruta') ?? searchParams.get('tool') ?? ''
    pedidos.push(`${pathname.split('/').at(-1)} ${ruta}`)
    if (pathname.endsWith('/salida')) return r.fulfill({ json: { output: salida } })
    return ruta === 'foto.png'
      ? r.fulfill({ contentType: 'image/png', body: PNG })
      : r.fulfill({ status: 404, json: {} })
  })
  await p.goto(`http://hermit.test/${enVideo ? '?video' : ''}`)
  await p.addScriptTag({ content: js })
  await p.locator('.pasos-cabeza').last().waitFor()
  return { p, pedidos, desplegar: () => p.locator('.pasos-cabeza').last().click() }
}
const tool = (id: string, name: string, input: unknown): AgentEvent => ({ t: 'tool', id, name, input })
const fin = (id: string, mas: object = {}): AgentEvent => ({ t: 'tool_update', id, done: true, output: 'ok', ...mas })
const turno = (...events: AgentEvent[]): AgentEvent[] => [
  { t: 'user', text: 'Haz el video', at: 1 },
  { t: 'turn_start', at: 1 },
  ...events,
  { t: 'text', id: 'r', delta: 'Listo.' },
  { t: 'turn_end', at: 2, ok: true }
]

test('el error se lee sin abrir la fila, y nunca como HTML', { skip }, async () => {
  const malo = '<img src=x onerror="window.colado=1"><b>falló</b>'
  const { p, desplegar } = await abrir(
    turno(tool('a', 'Bash', { command: 'x' }), fin('a', { error: true, output: malo }))
  )
  await desplegar()
  assert.equal(await p.locator('.tool-fallo').innerText(), malo)
  assert.equal(await p.locator('.tool-fallo *').count(), 0)
  await p.locator('.tool-row').click()
  assert.equal(await p.locator('.tool-campos').innerText(), 'Comando\nx')
  assert.equal(await p.locator('.tool-input').count(), 0)
  await p.locator('.tool-todo').click()
  assert.equal(JSON.parse(await p.locator('.tool-input').innerText()).command, 'x')
  assert.equal(await p.locator('.tool-output').innerText(), malo)
  assert.equal(await p.evaluate(() => (window as any).colado), undefined)
  await p.context().close()
})

test('la salida larga de una que falló se pide al verla; la de una que salió bien, solo al abrirla', {
  skip
}, async () => {
  const largo = { output: undefined, largo: 9000 }
  const { p, pedidos, desplegar } = await abrir(
    turno(
      tool('bien', 'Bash', { command: 'a' }),
      fin('bien', largo),
      tool('mal', 'Bash', { command: 'b' }),
      fin('mal', { ...largo, error: true })
    ),
    `${'x\n'.repeat(4000)}faltan los clips`
  )
  assert.deepEqual(pedidos, [])
  await desplegar()
  await p.locator('.tool-fallo', { hasText: 'faltan los clips' }).waitFor()
  assert.deepEqual(pedidos, ['salida mal'])
  await p.locator('.tool-row').first().click()
  await p.locator('.tool-output').waitFor()
  assert.deepEqual(pedidos, ['salida mal', 'salida bien'])
  await p.context().close()
})

test('un archivo que ya no está deja su ruta, sin reproductor roto; uno que está se ve y se amplía', {
  skip
}, async () => {
  const { p, desplegar } = await abrir(
    turno(
      ...['foto.png', 'no.png', 'no.mp4', 'no.wav'].flatMap((f) => [
        tool(f, 'Write', { file_path: `${P}/${f}` }),
        fin(f)
      ])
    )
  )
  await desplegar()
  // Cada uno se pide al verse: se baja hasta el último.
  for (const f of ['no.png', 'no.mp4', 'no.wav']) {
    const caja = p.locator('.tool-previa', { hasText: f })
    await caja.scrollIntoViewIfNeeded()
    await caja.locator('img, video, audio, button').first().waitFor({ state: 'detached' })
    assert.equal(await caja.innerText(), f)
  }
  await p.locator('.tool-previa img').click()
  await p.locator('.lightbox img').waitFor()
  await p.keyboard.press('Escape')
  await p.locator('.lightbox').waitFor({ state: 'detached' })
  await p.context().close()
})

test('un hilo de 5.000 eventos no baja ningún video hasta que se ve', { skip }, async () => {
  const events: AgentEvent[] = []
  for (let i = 0; events.length < 5000; i++) {
    const salida = `${P}/clips/esc-${i}.mp4`
    events.push(
      tool(`f${i}`, 'mcp__flow__generar_video', { prompt: 'x', salida }),
      fin(`f${i}`, { output: `Lista: ${salida} (Veo 3.1 - Lite, 10 créditos gastados, pedido p${i}).` })
    )
  }
  const { p, pedidos, desplegar } = await abrir(turno(...events))
  assert.deepEqual(pedidos, [])
  await desplegar()
  // Se pide el que se ve, y el último solo al llegar a él. (Aquí no están: se queda su ruta.)
  const sinMedio = (caja: ReturnType<typeof p.locator>) => caja.locator('button').waitFor({ state: 'detached' })
  await sinMedio(p.locator('.tool-previa').first())
  const ultimo = p.locator('.tool-previa').last()
  assert.equal(await ultimo.locator('button').count(), 1)
  await ultimo.scrollIntoViewIfNeeded()
  await sinMedio(ultimo)
  // Los que caben en la ventana, arriba y abajo del todo.
  assert.ok(new Set(pedidos).size < 60, `pidió ${new Set(pedidos).size} de 2.500`)
  assert.equal(await p.locator('video[autoplay]').count(), 0)
  await p.context().close()
})

test('un archivo de datos no sale crudo en la fila: se dice cuál es, no lo que lleva', () => {
  const campos = camposDe('Write', { file_path: '/p/momentos.json', content: '{\n  "formato": "vertical"' }, '/p')
  assert.ok(campos.length)
  assert.doesNotMatch(JSON.stringify(campos.map((c) => c.valor)), /formato/)
  assert.match(JSON.stringify(camposDe('Write', { content: '[Nota] Hola' })), /Hola/)
})

const CRUDO =
  '{\n  "formato": "vertical",\n  "momentos": [{ "palabra": "En 1919", "foto": "a.jpg", "lugar": "Montevideo" }]\n}'

test('un archivo de datos del video se reconoce al escribirlo, retocarlo y leerlo', () => {
  const ruta = '/p/momentos.json'
  const escrito = [{ ruta, text: CRUDO }]
  assert.deepEqual(datosEscritos('Write', { file_path: ruta, content: CRUDO }), escrito)
  const command = `cat > ${ruta} <<'EOF'\n${CRUDO}\nEOF\npython3 hacer.py`
  assert.deepEqual(datosEscritos('Bash', { command }), escrito)
  const retoque = { file_path: ruta, old_string: '"a": 1', new_string: '"a": 2' }
  assert.deepEqual(datosEscritos('Edit', retoque), [{ ruta, text: '' }])
  const numerado = CRUDO.split('\n')
    .map((l, n) => `${String(n + 1).padStart(6)}\t${l}`)
    .join('\n')
  assert.deepEqual(datosLeidos('Read', { file_path: ruta }, numerado), { ruta, text: CRUDO })
  assert.deepEqual(datosLeidos('Read', { file_path: ruta, offset: 2 }, numerado), { ruta, text: '' })
  assert.deepEqual(datosLeidos('Bash', { command: `cat ${ruta}` }, CRUDO), { ruta, text: CRUDO })
  assert.equal(datosLeidos('Bash', { command: `python3 hacer.py ${ruta}` }, '✓ bien: 25 escenas'), undefined)
  const hallado = `${ruta}:3:  "palabra": "En 1919"`
  assert.deepEqual(datosLeidos('Grep', { pattern: 'palabra', path: '/p' }, hallado), { ruta, text: '' })
  assert.deepEqual(datosLeidos('Bash', { command: 'python3 ver.py' }, CRUDO, true), { ruta: '', text: CRUDO })
  assert.equal(datosLeidos('Bash', { command: 'python3 ver.py' }, CRUDO), undefined)
  // Fuera de un video, un `.json` que no es de una etapa se ve como siempre; en un video, ninguno en crudo.
  assert.deepEqual(datosEscritos('Write', { file_path: '/p/package.json', content: '{}' }), [])
  assert.equal(datosEscritos('Write', { file_path: '/p/ajustes.json', content: '{}' }, true).length, 1)
  for (const [nombre, input] of [
    ['Bash', { command }],
    ['Edit', retoque]
  ] as const) {
    const dicho = [...camposDe(nombre, input).map((c) => c.valor), toolSummary(nombre, input).detail].join('\n')
    assert.doesNotMatch(dicho, /"palabra"|"a":/)
  }
})

test('en el chat, «Ver todo» de un archivo de datos cuenta sus escenas, y lo leído también', { skip }, async () => {
  const ruta = `${P}/momentos.json`
  const { p, desplegar } = await abrir(
    turno(
      tool('w', 'Write', { file_path: ruta, content: CRUDO }),
      fin('w'),
      tool('r', 'Read', { file_path: ruta }),
      fin('r', { output: CRUDO })
    )
  )
  await desplegar()
  for (const fila of await p.locator('.tool-row').all()) await fila.click()
  await p.locator('.tool-todo').first().click()
  assert.equal(await p.locator('.tool-datos .legible-numero').count(), 2)
  await p.addStyleTag({ content: '* { content-visibility: visible !important; }' })
  const visto = await p.locator('body').innerText()
  assert.match(visto, /Montevideo/)
  assert.doesNotMatch(visto, /[{}]|"palabra"/)
  await p.context().close()
})

test('en un video, un archivo se dice por lo que es', () => {
  const casos: [string, string][] = [
    [`${P}/momentos.json`, 'Escenas'],
    ['C:\\Users\\ana\\mi video\\guion.md', 'Guion'],
    [`${P}/datos.json`, 'Datos'],
    [`${P}/marca.json`, 'un archivo de datos'],
    [`${P}/mapa.png`, 'una imagen'],
    [`${P}/clips/esc-03.mp4`, 'un video · escena 3'],
    [`${P}/hacer.py`, 'un programa'],
    ['/h/skills/historia-real/SKILL.md', 'las instrucciones del estilo'],
    [`${P}/LICENSE`, 'un archivo']
  ]
  for (const [ruta, que] of casos) assert.equal(loQueEs(ruta), que, ruta)
  assert.equal(
    sinNombres('Valida momentos.json y «voces/esc-01.json» con Node.js, de https://x.com/a/b.png. Listo.'),
    'Valida Escenas y «un archivo de datos» con Node.js, de https://x.com/a/b.png. Listo.'
  )
})

test('la fila de una herramienta en un video no nombra archivos ni comandos', () => {
  const fila = (name: string, input: unknown) => {
    const { verb, detail } = filaDeVideo(name, input)
    return [verb, detail].filter(Boolean).join(' · ')
  }
  assert.equal(fila('Read', { file_path: `${P}/mi video/momentos.json` }), 'Lee · Escenas')
  assert.equal(fila('Write', { file_path: `${P}/guion.md` }), 'Escribe · Guion')
  const changes = ['momentos.json', 'escenas.json', 'foto.png'].map((path) => ({ path, kind: 'update' }))
  assert.equal(fila('Edit', { changes }), 'Edita · Escenas, una imagen')
  assert.equal(
    fila('Bash', { command: 'python3 hacer.py', description: 'Arma momentos.json' }),
    'Comando · Arma Escenas'
  )
  assert.equal(fila('Bash', { command: 'python3 /s/hacer.py x' }), 'Comando · un programa')
  assert.equal(fila('Bash', { command: 'ls -la' }), 'Comando')
  assert.equal(fila('Grep', { pattern: '"palabra"', path: `${P}/momentos.json` }), 'Busca · Escenas')
  assert.equal(fila('mcp__flow__generar_imagen', { salida: `${P}/img/esc-02.jpg` }), 'Imagen · escena 2')
  ponerIdioma('en')
  assert.equal(filaDeVideo('Read', { file_path: 'x.json' }).detail, 'a data file')
  ponerIdioma('es-419')
})

test('en un video, lo que se pidió y lo que contestó se leen en una lista, sin lo que no tiene nombre', () => {
  const largo = 'Un puente de noche. '.repeat(40).trim()
  const pedido = { prompt: largo, formato: '9:16', salida: `${P}/img/esc-02.jpg`, seed: 7, opciones: { x: 1 } }
  const campos = camposDeVideo('mcp__flow__generar_imagen', pedido)
  assert.deepEqual(
    campos.map((c) => c.etiqueta),
    ['Pedido', 'Formato', 'Lo deja en']
  )
  assert.ok(campos[0].valor.endsWith('…'))
  assert.deepEqual(campos[2], { etiqueta: 'Lo deja en', valor: 'una imagen · escena 2', titulo: pedido.salida })
  assert.equal(camposDeVideo('mcp__flow__generar_imagen', pedido, true)[0].valor, largo)
  const fields = [{ name: 'Correo', type: 'textbox', ref: 'e3', value: 'a@b.c' }]
  assert.deepEqual(camposDeVideo('mcp__navegador__browser_fill_form', { fields }, true), [
    { etiqueta: 'Rellena', valor: 'Correo: a@b.c' }
  ])
  assert.deepEqual(camposDeVideo('mcp__otro__cosa', { ref: 'x', raro: 2 }, true), [])
  assert.deepEqual(camposDeSalida('{"id":"f1","modelo":"nano","x":{"y":1}}'), [{ etiqueta: 'Modelo', valor: 'nano' }])
  assert.deepEqual(camposDeSalida('[{"raro":1}]'), [])
  assert.equal(camposDeSalida('Listo: 3 voces'), undefined)
})

test('en el chat de un video no hay JSON, comandos ni nombres de archivo; en otro hilo, todo sigue igual', {
  skip
}, async () => {
  const pasos = turno(
    tool('w', 'Write', { file_path: `${P}/momentos.json`, content: CRUDO }),
    fin('w', { output: `File created at: ${P}/momentos.json` }),
    tool('c', 'Read', { file_path: `${P}/src/Escena.tsx` }),
    fin('c', { output: '1\tconst a = { b: 1 }' }),
    tool('b', 'Bash', { command: 'python3 hacer.py', description: 'Arma momentos.json' }),
    fin('b', { output: 'listo' }),
    tool('v', 'mcp__voz__voces', { buscar: 'grave', ref: 'z9' }),
    fin('v', { output: '{"id":"z9","voz":"Ana"}' })
  )
  const ver = async (enVideo: boolean) => {
    const { p, desplegar } = await abrir(pasos, '', enVideo)
    await desplegar()
    for (const fila of await p.locator('.tool-row').all()) await fila.click()
    for (const boton of await p.locator('.tool-todo').all()) await boton.click()
    // Lo que queda fuera de la vista no se dibuja (`content-visibility`), y `innerText` no lo da.
    await p.addStyleTag({ content: '* { content-visibility: visible !important; }' })
    const dicho = {
      texto: await p.locator('body').innerText(),
      json: await p.locator('.tool-input').count(),
      titulo: await p.locator('.tool-detail').first().getAttribute('title')
    }
    await p.context().close()
    return dicho
  }
  const video = await ver(true)
  assert.doesNotMatch(video.texto, /[{}]|momentos\.json|\.tsx|\.py|z9/)
  assert.match(video.texto, /Arma Escenas/)
  assert.match(video.texto, /Montevideo/)
  assert.match(video.texto, /Voz\s+Ana/)
  assert.deepEqual([video.json, video.titulo], [0, `${P}/momentos.json`])
  const otro = await ver(false)
  assert.match(otro.texto, /momentos\.json[\s\S]*python3 hacer\.py[\s\S]*"ref": "z9"/)
})
