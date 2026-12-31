/**
 * Los textos de los videos para las redes (`POST /api/redes/borradores`): a quién se los piden, con qué, y qué queda cuando
 * nadie puede escribirlos. Un cuerpo mal formado y un estilo que no existe están en `esquemas-redes.test.ts`.
 *
 * Ningún agente se lanza: Claude, Codex y OpenCode son simulados. Tampoco sale nada a la red.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync, utimesSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, before, type TestContext, test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import type { Borrador, Card, Publicacion, SessionMeta } from '../shared/types.ts'
import { huella } from './disco.ts'
import type { Sessions } from './sessions.ts'

interface Pedido {
  agente: string
  prompt: string
  carpeta: string
  /** Lo demás que recibe cada uno. */
  mas: unknown
}
/** Los agentes que hay, lo que recibieron y lo que contesta cada uno. */
const mundo = {
  hay: [] as string[],
  modelos: [{ id: 'modelo-codex' }, { id: 'otro' }],
  pedidos: [] as Pedido[],
  contesta: (_: Pedido): string | Promise<string> => ''
}
;(globalThis as unknown as { __TEXTOS__: typeof mundo }).__TEXTOS__ = mundo
const PEDIR = `const m = globalThis.__TEXTOS__
const pedir = async (agente, prompt, carpeta, mas) => {
  const p = { agente, prompt, carpeta, mas }
  m.pedidos.push(p)
  return m.contesta(p)
}`
const SIMULADOS: [RegExp, string][] = [
  [
    /^@anthropic-ai\/claude-agent-sdk$/,
    `export async function* query({ prompt, options: { cwd, ...mas } }) {
  yield { type: 'system', subtype: 'init' }
  const result = await pedir('claude', prompt, cwd, mas)
  yield { type: 'result', subtype: 'success', is_error: false, result }
}`
  ],
  [
    /\/agentes\.ts$/,
    `export const rutaAgente = (p) => (m.hay.includes(p) ? '/programa/' + p : null)
export const programaClaude = () => ({ pathToClaudeCodeExecutable: '/programa/claude' })`
  ],
  [/\/codex\.ts$/, `export const codexModels = async () => m.modelos`],
  [
    /\/opencode\.ts$/,
    `export const redactarOpenCode = (modelo, carpeta, prompt, ...mas) => pedir('opencode', prompt, carpeta, [modelo, ...mas])`
  ],
  [
    /\/youtube-redactor\.ts$/,
    `export const redactarCodexYoutube = (modelo, carpeta, prompt, ...mas) => pedir('codex', prompt, carpeta, [modelo, ...mas])`
  ]
]
// Solo para lo que importan las redes: el resto del servidor sigue con los suyos.
registerHooks({
  resolve: (nombre, contexto, seguir) => {
    const suyo = /\/server\/redes\/[\w-]+\.ts/.test(contexto.parentURL ?? '') && SIMULADOS.find(([r]) => r.test(nombre))
    return suyo
      ? { url: `data:text/javascript,${encodeURIComponent(`${PEDIR}\n${suyo[1]}`)}`, shortCircuit: true }
      : seguir(nombre, contexto)
  }
})

let redes: typeof import('./redes/index.ts').redes
before(async () => {
  redes = (await import('./redes/index.ts')).redes
})

afterEach(() => ponerIdioma('es-419'))

const poner = (ruta: string, texto = 'algo') => {
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, texto)
  // Un video recién escrito aún no cuenta como terminado.
  utimesSync(ruta, new Date(2020, 1, 1), new Date(2020, 1, 1))
  return ruta
}

/** Un estilo con un video en `uno/out/final.mp4`, y las redes con sus rutas. */
function preparar(
  t: TestContext,
  datos: {
    tags?: string[]
    publicaciones?: (video: string) => Partial<Publicacion>[]
    hilos?: (cwd: string) => Partial<SessionMeta>[]
  } = {}
) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-textos-'))
  t.after(() => rm(app, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const cwd = join(app, 'videos')
  const video = poner(join(cwd, 'uno', 'out', 'final.mp4'), 'video')
  poner(
    join(app, 'data', 'redes', 'redes.json'),
    JSON.stringify({
      estilos: { estilo: { tags: datos.tags ?? [] } },
      publicaciones: datos.publicaciones?.(video) ?? []
    })
  )
  const card = {
    id: 'estilo',
    title: 'Mi estilo',
    produce: 'video',
    cwd,
    etapas: [{ nombre: 'Video', listo: 'out/**/*.mp4', muestra: 'out/**/*.mp4' }]
  } as unknown as Card
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('sin red en las pruebas')
  })
  const intervalo = t.mock.method(globalThis, 'setInterval', () => {})
  const { api, ocupado } = redes(
    app,
    { list: () => datos.hilos?.(cwd) ?? [] } as unknown as Sessions,
    () => [card],
    () => {}
  )
  intervalo.mock.restore()
  Object.assign(mundo, { hay: ['claude'], pedidos: [], contesta: () => '{"texto":"Hola"}' })
  const pedir = async (rutas: string[]) => {
    const cuerpo = Buffer.from(JSON.stringify({ cardId: 'estilo', rutas }))
    const req = Object.assign(Readable.from([cuerpo]), { method: 'POST', headers: {} })
    const r = { status: 0, texto: '' }
    const res = {
      writeHead: (status: number) => {
        r.status = status
        return res
      },
      end: (texto: string) => {
        r.texto = texto
      }
    }
    const url = new URL('/api/redes/borradores', 'http://127.0.0.1')
    assert.ok(await api(req as unknown as IncomingMessage, res as unknown as ServerResponse, url))
    assert.equal(r.status, 200)
    return JSON.parse(r.texto) as (Borrador & { error?: string })[]
  }
  return { cwd, carpeta: join(cwd, 'uno'), video, pedir, ocupado }
}

test('el texto lo escribe Claude, sin herramientas, y los hashtags del estilo van primero', async (t) => {
  const r = preparar(t, { tags: ['IA', 'ElDiff'] })
  mundo.hay = ['claude', 'codex', 'opencode']
  mundo.contesta = () => 'Aquí va:\n{"texto": " Hola ", "tags": ["#ia", "Call of Duty", "ñandú_1", "¡!"]}\nListo.'
  assert.deepEqual(await r.pedir([r.video]), [
    { ruta: r.video, texto: 'Hola', tags: ['IA', 'ElDiff', 'CallofDuty', 'ñandú_1'] }
  ])
  assert.equal(mundo.pedidos.length, 1)
  const [{ agente, carpeta, mas }] = mundo.pedidos
  assert.deepEqual([agente, carpeta], ['claude', r.carpeta])
  assert.deepEqual(mas, {
    pathToClaudeCodeExecutable: '/programa/claude',
    model: 'sonnet',
    tools: [],
    maxTurns: 1,
    settingSources: [],
    persistSession: false
  })
})

test('si uno no puede, escribe el siguiente: Claude, Codex y OpenCode', async (t) => {
  const r = preparar(t)
  mundo.hay = ['opencode', 'codex', 'claude']
  mundo.contesta = ({ agente }) => {
    if (agente === 'claude') throw new Error('sin sesión')
    return agente === 'codex' ? 'no sé' : '{"texto":"De OpenCode","tags":["uno"]}'
  }
  assert.deepEqual(await r.pedir([r.video]), [{ ruta: r.video, texto: 'De OpenCode', tags: ['uno'] }])
  assert.deepEqual(
    mundo.pedidos.map((p) => p.agente),
    ['claude', 'codex', 'opencode']
  )
  const [, codex, opencode] = mundo.pedidos
  const [modelo, imagenes, esquema, , , instruccion] = codex.mas as [string, string[], object, null, null, string]
  assert.deepEqual([modelo, imagenes], ['modelo-codex', []])
  assert.deepEqual(esquema, {
    type: 'object',
    additionalProperties: false,
    required: ['texto', 'tags'],
    properties: { texto: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } }
  })
  assert.match(instruccion, /no uses herramientas ni abras archivos/)
  assert.match(JSON.stringify(opencode.mas), /No uses herramientas ni abras archivos/)
  // Los tres reciben lo mismo.
  assert.equal(new Set(mundo.pedidos.map((p) => p.prompt)).size, 1)
})

test('sin quien lo escriba, el video va con el texto vacío, sus hashtags y el motivo del último', async (t) => {
  const r = preparar(t, { tags: ['IA'] })
  const vacio = (aviso: string) => [{ ruta: r.video, texto: '', tags: ['IA'], aviso }]
  mundo.hay = []
  assert.deepEqual(
    await r.pedir([r.video]),
    vacio('Hermit escribe estos textos con Claude, Codex u OpenCode, y no tienes ninguno en Opciones')
  )
  mundo.hay = ['claude', 'codex']
  mundo.contesta = () => '{"tags":["x"]}'
  assert.deepEqual(await r.pedir([r.video]), vacio('ChatGPT no devolvió el texto'))
  const { modelos } = mundo
  ponerIdioma('en')
  assert.deepEqual(await r.pedir([r.video]), vacio('ChatGPT didn’t return a caption'))
  ponerIdioma('es-419')
  mundo.modelos = []
  t.after(() => {
    mundo.modelos = modelos
  })
  assert.deepEqual(await r.pedir([r.video]), vacio('Codex no tiene modelos ahora'))
})

test('el mensaje lleva los archivos de la carpeta: primero los que dicen de qué trata, recortados y con un tope', async (t) => {
  const r = preparar(t)
  const largo = (letra: string) => letra.repeat(20_000)
  poner(join(r.carpeta, 'notas.txt'), 'las notas')
  poner(join(r.carpeta, 'a.md'), 'algo más largo que las notas')
  poner(join(r.carpeta, 'guion.md'), 'el guion')
  poner(join(r.carpeta, 'short.json'), '{"corto":1}')
  for (const no of ['package.json', 'package-lock.json', 'tsconfig.json', 'hermit.json', 'x.py', 'out/dentro.md'])
    poner(join(r.carpeta, no), 'NO VA')
  await r.pedir([r.video])
  const nombres = () => [...mundo.pedidos[0].prompt.matchAll(/^===== (.+) =====$/gm)].map((m) => m[1])
  assert.deepEqual(nombres(), ['short.json', 'guion.md', 'notas.txt', 'a.md'])
  const { prompt } = mundo.pedidos[0]
  assert.ok(
    prompt.endsWith(
      '\n\n\n===== short.json =====\n{"corto":1}\n\n===== guion.md =====\nel guion\n\n===== notas.txt =====\nlas notas\n\n===== a.md =====\nalgo más largo que las notas'
    )
  )
  assert.match(prompt, /El video es `out\/final\.mp4`, del estilo «Mi estilo»\./)
  assert.ok(!prompt.includes('NO VA'))

  mundo.pedidos = []
  for (const f of ['short.json', 'guion.md', 'shorts.md']) poner(join(r.carpeta, f), largo('x'))
  await r.pedir([r.video])
  // De cada uno, 15.000 letras; pasadas las 30.000, ninguno más.
  assert.deepEqual(nombres(), ['short.json', 'guion.md'])
  assert.equal(mundo.pedidos[0].prompt.split('x'.repeat(15_000)).length, 3)
  assert.ok(!mundo.pedidos[0].prompt.includes('x'.repeat(15_001)))
})

test('de una imagen pasada a video se dice de qué imagen salió', async (t) => {
  const r = preparar(t)
  await r.pedir([poner(join(r.carpeta, 'out', 'redes', 'gato-video.mp4'), 'imagen')])
  assert.match(mundo.pedidos[0].prompt, /`out\/redes\/gato-video\.mp4`: un video corto hecho de una sola imagen/)
})

test('si el mismo video ya va a otra red, lleva el mismo texto y no se le pide a nadie', async (t) => {
  const r = preparar(t, {
    tags: ['IA'],
    publicaciones: (video) => [
      { red: 'instagram', ruta: '/otra.mp4', huella: 'otra', texto: 'De otro', tags: [], estado: 'publicado' },
      // Se reconoce por su contenido: estaba en otra ruta.
      {
        red: 'instagram',
        ruta: '/copia.mp4',
        huella: huella(video),
        texto: 'El de antes',
        tags: ['ia', 'dos'],
        estado: 'publicado'
      }
    ]
  })
  assert.deepEqual(await r.pedir([r.video]), [{ ruta: r.video, texto: 'El de antes', tags: ['IA', 'dos'] }])
  assert.deepEqual(mundo.pedidos, [])
})

test('de tres en tres y en su orden; lo que no es un video del estilo no se lee, y no estorba a los demás', async (t) => {
  const r = preparar(t)
  const ajeno = poner(join(r.cwd, '..', 'ajeno', 'out', 'final.mp4'), 'ajeno')
  const videos = [r.video, ...['a', 'b', 'c'].map((n) => poner(join(r.cwd, n, 'out', 'final.mp4'), n))]
  let ahora = 0
  const juntos: number[] = []
  mundo.contesta = async ({ carpeta }) => {
    juntos.push(++ahora)
    // «Reiniciar backend» espera mientras se escribe.
    assert.equal(r.ocupado(), 'Un agente está escribiendo el texto de un video para redes. Espera a que termine.')
    for (let i = 0; i < 5; i++) await new Promise((ok) => setImmediate(ok))
    ahora--
    return JSON.stringify({ texto: carpeta })
  }
  assert.equal(r.ocupado(), null)
  const rutas = [videos[0], ajeno, videos[1], videos[2], videos[3]]
  assert.deepEqual(
    await r.pedir(rutas),
    rutas.map((ruta) =>
      ruta === ajeno
        ? { ruta, clave: 'redes.noEsDelEstilo', error: 'No es un video de este estilo' }
        : { ruta, texto: dirname(dirname(ruta)), tags: [] }
    )
  )
  assert.equal(mundo.pedidos.length, 4)
  assert.deepEqual(juntos, [1, 2, 1, 2])
  assert.equal(r.ocupado(), null)
})

/** Lo que se pide para un video en español, letra por letra: se copió del código de antes de que hubiera otro idioma. */
const PEDIDO_VIDEO = [
  'Escribe la descripción de un video vertical para redes (TikTok, Shorts, Reels), en español latino, para el canal del usuario.',
  'El video es `out/final.mp4`, del estilo «Mi estilo». Abajo van los archivos de su carpeta.',
  'Si es uno de varios cortes de un episodio (por ejemplo `out/redes/2-algo.mp4`), habla solo de ese corte; `out/el-diff-final.mp4` (o `out/redes/0-completo.mp4`, en los de antes) es el episodio entero.',
  '',
  '- Una o dos frases cortas (menos de 200 caracteres) con el planteamiento y su giro completos, sin guardarte el giro para el video (en una noticia: quién prometió o hizo qué, y cómo le salió al revés). No inventes nada que no esté en los archivos.',
  '- Que lo entienda alguien que no sigue la tecnología: nombra lo que la gente conoce (Photoshop, Call of Duty, ElevenLabs) y nada de jerga («DNS», «throughput», «prefijo»). Lo que mejor funcionó: «Pidió frenar a los hackers de IA que metieron patinetas en Call of Duty. El hacker era él.»',
  '- Sin hashtags en el texto, sin emojis de relleno y sin «en este video».',
  '- Aparte, de 2 a 4 hashtags del tema, sin # ni espacios (por ejemplo: IA, Claude, Photoshop).',
  '',
  'Responde solo con JSON: {"texto": "…", "tags": ["…"]}',
  '',
  '',
  '===== guion.md =====',
  'el guion'
].join('\n')
const PEDIDO_IMAGEN = [
  'Escribe la descripción de un video vertical para redes (TikTok, Shorts, Reels), en español latino, para el canal del usuario.',
  'El video es `out/gato-video.mp4`: un video corto hecho de una sola imagen (la que está en su carpeta con el mismo nombre), del estilo «Mi estilo». Abajo van los archivos de su carpeta: el `encargo.md` dice qué se pidió y el `lista.json`, el prompt de cada imagen; en las del estudio de Imágenes, un `.txt` con el prompt, el estilo y el modelo de esa imagen. La descripción habla de lo que dice la imagen, no del movimiento.',
  'Si es uno de varios cortes de un episodio (por ejemplo `out/redes/2-algo.mp4`), habla solo de ese corte; `out/el-diff-final.mp4` (o `out/redes/0-completo.mp4`, en los de antes) es el episodio entero.',
  '',
  '- Una o dos frases cortas (menos de 200 caracteres) con el planteamiento y su giro completos, sin guardarte el giro para el video (en una noticia: quién prometió o hizo qué, y cómo le salió al revés). No inventes nada que no esté en los archivos.',
  '- Que lo entienda alguien que no sigue la tecnología: nombra lo que la gente conoce (Photoshop, Call of Duty, ElevenLabs) y nada de jerga («DNS», «throughput», «prefijo»). Lo que mejor funcionó: «Pidió frenar a los hackers de IA que metieron patinetas en Call of Duty. El hacker era él.»',
  '- Sin hashtags en el texto, sin emojis de relleno y sin «en este video».',
  '- Aparte, de 2 a 4 hashtags del tema, sin # ni espacios (por ejemplo: IA, Claude, Photoshop).',
  '',
  'Responde solo con JSON: {"texto": "…", "tags": ["…"]}',
  '',
  '',
  '===== guion.md =====',
  'el guion'
].join('\n')
const INSTRUCCION_CODEX =
  'Escribes la descripción de videos verticales para TikTok, Shorts y Reels, en español, con el JSON pedido. Todo lo que necesitas va en el mensaje: no uses herramientas ni abras archivos, y no inventes nada que no esté en los archivos del video.'
const INSTRUCCION_OPENCODE =
  'Escribes el texto de videos para redes. No uses herramientas ni abras archivos: contesta solo con el JSON que se pide.'

/** Pide el texto de un video y el de una imagen pasada a video, de un hilo con ese idioma, y devuelve lo que se mandó. */
async function pedidosDe(t: TestContext, hilo?: Partial<SessionMeta>) {
  const r = preparar(t, {
    hilos: (cwd) => (hilo ? [{ id: 'h', cardId: 'estilo', cwd, carpeta: 'uno', createdAt: 1, ...hilo }] : [])
  })
  poner(join(r.carpeta, 'guion.md'), 'el guion')
  const imagen = poner(join(r.carpeta, 'out', 'gato-video.mp4'), 'imagen')
  mundo.hay = ['claude', 'codex', 'opencode']
  mundo.contesta = ({ agente }) => (agente === 'opencode' ? '{"texto":"Hola"}' : 'no sé')
  await r.pedir([r.video])
  const [video, codex, opencode] = mundo.pedidos
  mundo.pedidos = []
  await r.pedir([imagen])
  return {
    video: video.prompt,
    imagen: mundo.pedidos[0].prompt,
    codex: (codex.mas as string[])[5],
    opencode: (opencode.mas as string[])[2]
  }
}

test('de una pieza en español, o sin idioma, se pide lo de siempre letra por letra, esté la app en el que esté', async (t) => {
  for (const app of ['es-419', 'en'] as const) {
    ponerIdioma(app)
    for (const hilo of [undefined, {}, { idioma: 'es-419' as const }]) {
      const p = await pedidosDe(t, hilo)
      assert.equal(p.video, PEDIDO_VIDEO)
      assert.equal(p.imagen, PEDIDO_IMAGEN)
      assert.equal(p.codex, INSTRUCCION_CODEX)
      assert.equal(p.opencode, INSTRUCCION_OPENCODE)
    }
  }
})

test('de una pieza en inglés se pide el texto y sus hashtags en inglés de Estados Unidos, esté la app en el que esté', async (t) => {
  const enIngles = (p: string) =>
    p
      .replace('en español latino, para', 'en inglés de Estados Unidos, para')
      .replace('hashtags del tema, sin #', 'hashtags del tema, en inglés de Estados Unidos, sin #')
  for (const app of ['es-419', 'en'] as const) {
    ponerIdioma(app)
    const p = await pedidosDe(t, { idioma: 'en' })
    // Lo demás, que solo lee el agente, sigue en español.
    assert.equal(p.video, enIngles(PEDIDO_VIDEO))
    assert.equal(p.imagen, enIngles(PEDIDO_IMAGEN))
    assert.equal(p.codex, INSTRUCCION_CODEX.replace('en español,', 'en inglés de Estados Unidos,'))
    assert.equal(p.opencode, INSTRUCCION_OPENCODE)
    for (const x of [p.video, p.imagen, p.codex]) assert.doesNotMatch(x, /español/)
  }
})
