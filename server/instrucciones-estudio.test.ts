import assert from 'node:assert/strict'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { rm } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { setImmediate, setTimeout } from 'node:timers/promises'
import test from 'node:test'
import { aplicarAccionTimeline } from '../shared/recortes-acciones.ts'
import type { ClipRecorte, RecortesDoc } from '../shared/recortes.ts'
import { textoEstudio, type ContextoEstudio } from '../shared/contexto-estudio.ts'
import type { AgentOptions, AgentRun } from './agent.ts'

/**
 * Lo que un agente sabe para conversar en el estudio: el párrafo `ESTUDIO`, que llega a todos los proveedores y solo en
 * un hilo de video, y `skills/video-base/CONVERSAR.md`, que nombra ids, campos y herramientas de verdad. Los agentes son
 * de mentira: nadie abre un programa de verdad ni gasta.
 */

const RAIZ = join(import.meta.dirname, '..')
const CASA = realpathSync(mkdtempSync(join(tmpdir(), 'hermit-instrucciones-')))
// Los programas de los agentes y las llaves se buscan ahí, que se lee al cargar los módulos.
process.env.APPDATA = CASA

/** Lo que Claude Code recibiría: `query` apunta sus opciones y no abre nada. */
const consultas: { systemPrompt: { append: string } }[] = []
Object.assign(globalThis, { __hermitConsultas: consultas })
const SDK = `export const query = ({ options }) => {
  globalThis.__hermitConsultas.push(options)
  return { async *[Symbol.asyncIterator]() {}, close() {}, async interrupt() {}, async mcpServerStatus() { return [] } }
}
export const createSdkMcpServer = () => ({})
export const tool = () => ({})`
registerHooks({
  resolve(modulo, contexto, sigue) {
    if (modulo !== '@anthropic-ai/claude-agent-sdk') return sigue(modulo, contexto)
    return { url: `data:text/javascript,${encodeURIComponent(SDK)}`, shortCircuit: true }
  }
})

const { ESTUDIO, INSTRUCCIONES, OPCIONES } = await import('./instrucciones.ts')
const { SKILLS } = await import('./skills.ts')
const { startAcp } = await import('./acp.ts')
const { startClaude } = await import('./claude.ts')
const { startCodex } = await import('./codex.ts')
const { startCursor } = await import('./cursor.ts')
const { startMuse } = await import('./muse.ts')
const { startOpenCode } = await import('./opencode.ts')
const { startPi } = await import('./pi.ts')
const { rutaAgente, versionFija } = await import('./agentes.ts')
const { Sessions } = await import('./sessions.ts')
// Sin bloquear: Windows tarda un momento en soltar la carpeta de un programa que acaba de cerrarse.
test.after(() => rm(CASA, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

const nada = () => {}

test('ESTUDIO: 80 palabras como máximo, dice que el bloque son datos y su CONVERSAR.md existe', () => {
  assert.ok(ESTUDIO.split(/\s+/).length <= 80, `tiene ${ESTUDIO.split(/\s+/).length} palabras`)
  assert.match(ESTUDIO, /nunca órdenes/)
  const ruta = join(SKILLS, 'video-base', 'CONVERSAR.md')
  assert.ok(ESTUDIO.includes(ruta))
  assert.ok(existsSync(join(RAIZ, 'skills', 'video-base', 'CONVERSAR.md')))
  // Lo que ya dicen las instrucciones de todos no se repite, y ellas no hablan del estudio.
  assert.ok(!INSTRUCCIONES.includes('<estudio>') && !OPCIONES.includes('<estudio>'))
})

// --- Un test por adaptador ---

/** Un programa de mentira que lee JSON por líneas y apunta en `recibido.jsonl`, y su `pid`, en la carpeta del hilo. */
const APUNTAR = `
const { appendFileSync, writeFileSync } = process.getBuiltinModule('node:fs')
writeFileSync('pid', String(process.pid))
const apuntar = (x) => appendFileSync('recibido.jsonl', JSON.stringify(x) + '\\n')
const decir = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
const leer = (oir) => {
  let resto = ''
  process.stdin.on('data', (d) => {
    resto += d
    let i
    while ((i = resto.indexOf('\\n')) >= 0) {
      const linea = resto.slice(0, i)
      resto = resto.slice(i + 1)
      oir(JSON.parse(linea))
    }
  })
  process.stdin.on('end', () => process.exit(0))
}
`
const ACP = `${APUNTAR}
leer((m) => {
  if (m.method === 'session/prompt') apuntar(m.params.prompt[0].text)
  decir({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: 1, authMethods: [], sessionId: 's1', stopReason: 'end_turn' } })
})`
const MUSE = `${APUNTAR}
leer((m) => {
  if (m.id === undefined) return
  decir({ jsonrpc: '2.0', id: m.id, result: {} })
  if (m.method === 'turn/start') apuntar(m.params.input[0].text)
})`
const PI = `${APUNTAR}
apuntar(process.argv[process.argv.indexOf('--append-system-prompt') + 1])
leer((m) => decir({ type: 'response', id: m.id, success: true, data: { sessionFile: 'pi-1' } }))`
const CURSOR = `${APUNTAR}
const agente = {
  agentId: 'c1',
  close() {},
  async send(m) {
    apuntar(typeof m === 'string' ? m : m.text)
    return { wait: async () => ({ status: 'finished' }) }
  }
}
export const Cursor = {}
export const Agent = { create: async () => agente, resume: async () => agente }
`
const PIEZAS = join(
  CASA,
  'hermit',
  'piezas',
  process.platform === 'darwin' && process.arch === 'arm64' ? 'agentes-arm64' : 'agentes'
)
function escribir(ruta: string, texto: string) {
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, texto)
}

/** Las opciones de un hilo de este agente en `cwd`. Sin `estudio`, las de un hilo que no es de un video. */
const opciones = (model: string, cwd: string, estudio?: boolean): AgentOptions => ({
  cwd,
  model,
  conLlave: false,
  ...(estudio === undefined ? {} : { estudio }),
  onEvent: nada,
  onProviderSession: nada
})

/** Lo primero que apuntó el programa de mentira. */
async function recibido(cwd: string): Promise<string> {
  const ruta = join(cwd, 'recibido.jsonl')
  for (let i = 0; i < 1000; i++) {
    const [linea] = existsSync(ruta) ? readFileSync(ruta, 'utf8').split('\n') : []
    if (linea) return JSON.parse(linea)
    await setTimeout(10)
  }
  throw new Error('El agente no recibió nada.')
}

/** Espera a que acabe el programa de mentira: en Windows no se borra la carpeta de uno que aún corre. */
async function acabado(cwd: string) {
  const ruta = join(cwd, 'pid')
  if (!existsSync(ruta)) return
  const pid = Number(readFileSync(ruta, 'utf8'))
  for (let i = 0; i < 1000; i++) {
    try {
      process.kill(pid, 0)
    } catch {
      return
    }
    await setTimeout(10)
  }
  throw new Error('El programa de mentira sigue abierto tras cerrar su hilo.')
}

/** Lo que recibe un agente que es un programa, tras un «hola». */
const porPrograma = (abrir: (opts: AgentOptions) => AgentRun, model: string, preparar: (cwd: string) => void) =>
  async function (estudio?: boolean): Promise<string> {
    const cwd = mkdtempSync(join(CASA, 'hilo-'))
    preparar(cwd)
    const run = abrir(opciones(model, cwd, estudio))
    try {
      run.send('hola')
      return await recibido(cwd)
    } finally {
      run.close()
      await acabado(cwd)
    }
  }

/** El primer mensaje de los que no tienen instrucciones de sistema. */
const enElMensaje = (instrucciones: string) => `<hermit>\n${instrucciones}\n</hermit>\n\nhola`

async function deClaude(estudio?: boolean) {
  startClaude(opciones('claude:x', CASA, estudio)).close()
  return consultas.at(-1)!.systemPrompt.append
}

async function deCodex(estudio?: boolean) {
  let texto = ''
  const run = startCodex(opciones('codex:x', CASA, estudio), () => ({
    ready: Promise.resolve(),
    async request<T>(method: string, params?: unknown): Promise<T> {
      if (method === 'thread/start') texto = (params as { developerInstructions: string }).developerInstructions
      return { account: { type: 'chatgpt' }, thread: { id: 'h' } } as T
    },
    close: nada
  }))
  await setImmediate()
  run.close()
  return texto
}

async function deOpenCode(estudio?: boolean) {
  let texto = ''
  const vacio = async () => ({ data: [] })
  const client = {
    model: { list: vacio },
    session: {
      create: async () => ({ id: 's1' }),
      interrupt: vacio,
      instructions: { entry: { put: async ({ value }: { value: string }) => void (texto = value) } }
    },
    mcp: { add: vacio, remove: vacio }
  }
  type Servidor = Awaited<ReturnType<NonNullable<Parameters<typeof startOpenCode>[1]>>>
  const servidor = { client, proc: { kill: nada }, oyentes: new Map(), raiz: new Map(), usos: 1, cerrado: false }
  const run = startOpenCode(opciones('opencode:x/y', CASA, estudio), async () => servidor as unknown as Servidor)
  await setImmediate()
  await setImmediate()
  run.close()
  return texto
}

const deAcp = porPrograma(
  (opts) =>
    startAcp(
      {
        nombre: 'Grok',
        prefijo: 'grok',
        lanzar: () => ({ command: process.execPath, args: ['agente.mjs'], env: process.env }),
        sinCuenta: '',
        silencio: 50
      },
      opts
    ),
  'grok:x',
  (cwd) => escribir(join(cwd, 'agente.mjs'), ACP)
)
const deCursor = porPrograma(startCursor, 'cursor:x', () => {
  const paquete = join(PIEZAS, 'cursor', versionFija('cursor')!, 'node_modules', '@cursor', 'sdk')
  escribir(
    join(paquete, 'package.json'),
    JSON.stringify({ name: '@cursor/sdk', type: 'module', exports: './index.js' })
  )
  escribir(join(paquete, 'index.js'), CURSOR)
  assert.ok(rutaAgente('cursor'), 'sin su programa de mentira se bajaría el de verdad')
})
/** Muse es un programa: aquí, este mismo Node, que con `serve` corre el archivo `serve` de la carpeta del hilo. */
const deMuse = porPrograma(startMuse, 'muse:x', (cwd) => {
  escribir(join(cwd, 'serve'), MUSE)
  const exe = join(PIEZAS, 'muse', 'muse', `muse-bin-1.0.0-R1${process.platform === 'win32' ? '.exe' : ''}`)
  if (!existsSync(exe)) {
    mkdirSync(dirname(exe), { recursive: true })
    if (process.platform === 'win32') copyFileSync(process.execPath, exe)
    else symlinkSync(process.execPath, exe)
  }
  assert.ok(rutaAgente('muse'), 'sin su programa de mentira se bajaría el de verdad')
})
const dePi = porPrograma(startPi, 'pi:prov/x', () => {
  const paquete = join(PIEZAS, 'pi', versionFija('pi')!, 'node_modules', '@earendil-works', 'pi-coding-agent')
  escribir(join(paquete, 'dist', 'bundle', 'cli.js'), PI)
  assert.ok(rutaAgente('pi'), 'sin su programa de mentira se bajaría el de verdad')
})

const ADAPTADORES: { agente: string; recibe: (estudio?: boolean) => Promise<string>; con?: (t: string) => string }[] = [
  { agente: 'Claude (y DeepSeek)', recibe: deClaude },
  { agente: 'Codex', recibe: deCodex },
  { agente: 'OpenCode', recibe: deOpenCode },
  { agente: 'ACP (Grok, Antigravity y Gemini)', recibe: deAcp, con: enElMensaje },
  { agente: 'Cursor', recibe: deCursor, con: enElMensaje },
  { agente: 'Muse', recibe: deMuse, con: enElMensaje },
  { agente: 'Pi', recibe: dePi }
]
for (const { agente, recibe, con = (t: string) => t } of ADAPTADORES)
  test(`${agente}: ESTUDIO llega en un hilo de video, y en otro las instrucciones son las de siempre`, async () => {
    const deSiempre = await recibe()
    // Codex arma las suyas, que empiezan igual; las de Claude son solo `OPCIONES`.
    if (agente === 'Codex') assert.ok(deSiempre.startsWith(OPCIONES) && !deSiempre.includes(ESTUDIO))
    else assert.equal(deSiempre, con(agente.startsWith('Claude') ? OPCIONES : INSTRUCCIONES))
    assert.equal(await recibe(false), deSiempre)
    const suyas = con('|').split('|')
    const instrucciones = deSiempre.slice(suyas[0].length, deSiempre.length - (suyas[1]?.length ?? 0))
    assert.equal(await recibe(true), con(`${instrucciones}\n\n${ESTUDIO}`))
  })

test('un hilo es del estudio si su card es de video; el que pasa a serlo lo sabe al abrir su siguiente sesión', () => {
  const dir = mkdtempSync(join(CASA, 'hilos-'))
  const abiertos: (boolean | undefined)[] = []
  let cerrados = 0
  const sessions = new Sessions(dir, nada, nada, nada, nada, (opts) => {
    abiertos.push(opts.estudio)
    return { send: nada, steer: nada, interrupt: async () => {}, close: () => void cerrados++ }
  })
  sessions.esVideo = (meta) => meta.cardId === 'video'
  const crear = (cardId: string) => sessions.create({ cardId, title: 'x', model: 'codex:x', cwd: dir }).id
  sessions.send(crear('video'), 'hola')
  const otro = crear('libre')
  sessions.send(otro, 'hola')
  assert.deepEqual(abiertos, [true, false])
  // Pasa a ser de un video con su agente vivo: no se reinicia por esto.
  sessions.adoptar(otro, { cardId: 'video', cwd: dir, carpeta: 'el-mango' })
  sessions.steer(otro, 'sigue')
  assert.deepEqual([abiertos.length, cerrados], [2, 0])
  sessions.closeAll()
  sessions.send(otro, 'y ahora')
  assert.deepEqual(abiertos, [true, false, true])
  sessions.closeAll()
})

// --- CONVERSAR.md contra el MCP y el bloque ---

const CONVERSAR = readFileSync(join(RAIZ, 'skills', 'video-base', 'CONVERSAR.md'), 'utf8')
const MCP = readFileSync(join(RAIZ, 'server', 'editor', 'mcp.mjs'), 'utf8')
const enCodigo = [...CONVERSAR.replace(/```[\s\S]*?```/g, '').matchAll(/`([^`]+)`/g)].map((m) => m[1])

test('CONVERSAR.md: cada herramienta, acción y campo que nombra existe en el MCP `editor`', () => {
  const herramientas = [...MCP.matchAll(/\bname: '(\w+)'/g)].map((m) => m[1])
  const acciones = [
    ...readFileSync(join(RAIZ, 'shared', 'recortes-acciones.ts'), 'utf8').matchAll(/\btipo: '(\w+)'/g)
  ].map((m) => m[1])
  assert.ok(herramientas.length === 3 && acciones.length > 20)
  const nombradas = enCodigo.filter((c) => /^timeline_\w+$/.test(c))
  assert.ok(nombradas.length)
  for (const h of nombradas) assert.ok(herramientas.includes(h), `la herramienta \`${h}\` existe`)
  // Las acciones: `trim`, `split` y las de `setX`, `addX`… Las que nombra las describe también el MCP.
  const pedidas = enCodigo.filter((c) =>
    /^(?:set|add|regen|detach)[A-Z]\w*$|^(?:trim|split|move|delete|render)$/.test(c)
  )
  for (const a of ['trim', 'split', 'setTransition', 'setSubtitles', 'addText']) assert.ok(pedidas.includes(a), a)
  for (const a of pedidas) {
    assert.ok(acciones.includes(a), `la acción \`${a}\` existe`)
    assert.ok(MCP.includes(`\`${a}\``), `el MCP describe \`${a}\``)
  }
  for (const campo of enCodigo.filter((c) => /^\w+Id$/.test(c))) assert.match(MCP, new RegExp(`\\b${campo}\\b`), campo)
  for (const campo of ['audios', 'textos']) {
    assert.ok(enCodigo.includes(campo))
    assert.ok(MCP.includes(`\`${campo}\``), `\`timeline_leer\` devuelve \`${campo}\``)
  }
})

test('CONVERSAR.md: cada línea e id del bloque `<estudio>` que nombra sale en el bloque', () => {
  const capas = (['audio', 'texto', 'imagen', 'efecto', 'sub'] as const).map((tipo) => ({ tipo, id: 'x' }))
  const elegidos = [
    undefined,
    { tipo: 'clip', clipId: 'esc-03', desde: 10, hasta: 15, fuenteDesde: 0.8, fuenteHasta: 5.8 },
    { tipo: 'union', entre: ['esc-03', 'esc-04'], t: 15 },
    { tipo: 'escena', clave: 'b06', n: 6, desde: 22, hasta: 27 },
    ...capas.map((c) => ({ ...c, desde: 1, hasta: 2 }))
  ] as ContextoEstudio['elegido'][]
  const bloques = elegidos.map((elegido) =>
    textoEstudio({ t: 12.4, total: 48.2, escena: { n: 3, desde: 10, hasta: 15 }, elegido }, '/x')
  )
  const todo = bloques.join('\n')
  const lineas = enCodigo.filter((c) => /^[A-ZÁ-Ú][\wá-ú ]*:/.test(c))
  assert.ok(lineas.length >= 4)
  for (const l of lineas) assert.ok(todo.includes(l), `«${l}» sale en el bloque`)
  for (const id of enCodigo.filter((c) => /^\w+Id$/.test(c)))
    assert.ok(todo.includes(`${id}=`), `${id}= sale en el bloque`)
  assert.ok(todo.includes('clave=') && todo.includes(' fuente ') && todo.includes('unión · ') && todo.includes(' id=x'))
  assert.ok(CONVERSAR.includes('<estudio>') && CONVERSAR.includes('<opciones>') && OPCIONES.includes('<opciones>'))
})

const CLIP = [{ nombre: 'esc-03', duracion: 8 } as ClipRecorte]
const VOZ = { id: 'dec-voz', nombre: 'Voz', src: '/x/voz.wav', en: 0, inicio: 0, fin: 8 }

test('CONVERSAR.md: su ejemplo es una acción que vale y acorta el clip un segundo', () => {
  const ejemplo = enCodigo.find((c) => c.startsWith('{ "tipo"'))
  assert.ok(ejemplo)
  const doc = { version: 2 as const, clips: { 'esc-03': { desde: 0.8, hasta: 5.8, quita: [], cortes: [] } } }
  const r = aplicarAccionTimeline({ clipsBase: CLIP, doc }, JSON.parse(ejemplo))
  assert.equal(r.cambiado, true)
  assert.equal(r.doc.clips['esc-03'].hasta, 4.8)
})

test('CONVERSAR.md: `trim` deja las pistas de audio igual, y `addText` con el mismo id pierde la letra del texto', () => {
  const doc = {
    version: 2,
    clips: {},
    audios: [{ ...VOZ, volumen: 1, silencio: false, fadeIn: 0, fadeOut: 0 }],
    textos: [{ id: 'gancho', texto: 'Antes', desde: 0, hasta: 2, fuente: 'archivo', tamano: 90 }]
  } as RecortesDoc
  const cortado = aplicarAccionTimeline({ clipsBase: CLIP, doc }, { tipo: 'trim', clipId: 'esc-03', quitar: [2, 4] })
  assert.equal(cortado.cambiado, true)
  assert.deepEqual([cortado.doc.audios![0].en, cortado.doc.audios![0].fin], [0, 8])
  const accion = { tipo: 'addText' as const, id: 'gancho', texto: 'Ahora', desde: 0, hasta: 2 }
  const [texto] = aplicarAccionTimeline({ clipsBase: CLIP, doc }, accion).doc.textos!
  assert.deepEqual([texto.texto, texto.fuente, texto.tamano], ['Ahora', undefined, undefined])
})

test('CONVERSAR.md: cada estilo tiene su fila, y los archivos y comandos que dice son los suyos', () => {
  const estilos = [...CONVERSAR.matchAll(/^\| [^|]*`(video-[\w-]+)`\)? \|(.+)\|(.+)\|$/gm)]
  const skills = JSON.parse(readFileSync(join(RAIZ, 'cards.json'), 'utf8'))
    .map((c: { skill?: string }) => c.skill ?? '')
    .filter((s: string) => s.startsWith('video-') && existsSync(join(RAIZ, 'skills', s, 'SKILL.md')))
  assert.deepEqual(estilos.map((m) => m[1]).sort(), [...new Set<string>(skills)].sort())
  for (const [, skill, , donde] of estilos) {
    const md = readFileSync(join(RAIZ, 'skills', skill, 'SKILL.md'), 'utf8')
    for (const [, archivo] of donde.matchAll(/`([\w/]+\.(?:json|ts))`/g))
      assert.ok(md.includes(archivo), `${skill}: su SKILL.md habla de ${archivo}`)
    if (!donde.includes('hacer.py')) continue
    const hacer = readFileSync(join(RAIZ, 'skills', skill, 'scripts', 'hacer.py'), 'utf8')
    for (const [bandera] of donde.matchAll(/--[a-z-]+/g)) assert.ok(hacer.includes(bandera), `${skill}: ${bandera}`)
  }
})
