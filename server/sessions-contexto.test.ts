import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { setTimeout } from 'node:timers/promises'
import test, { type TestContext } from 'node:test'
import type { ContextoEstudio } from '../shared/contexto-estudio.ts'
import type { AgentEvent, Card, SessionMeta } from '../shared/types.ts'
import type { AgentOptions } from './agent.ts'
import type { Contexto } from './rutas/contexto.ts'
import type { Sessions } from './sessions.ts'

/**
 * Lo que recibe el agente de cada mensaje: el bloque del estudio (`shared/contexto-estudio.ts`) delante de lo que
 * escribió el usuario, que se guarda tal cual; y lo que no viene del estudio, igual que siempre. Los agentes son de
 * mentira: los programas de Cursor, Muse y Pi son scripts de este archivo, en una carpeta temporal.
 */

// Los programas de los agentes se buscan ahí (`PIEZAS`, en agentes.ts), que lo lee al cargarse.
const CASA = mkdtempSync(join(tmpdir(), 'hermit-contexto-'))
process.env.APPDATA = CASA
const { Sessions: Hilos } = await import('./sessions.ts')
const { rutasSesionesAcciones } = await import('./rutas/sesiones.ts')
const { despachar } = await import('./rutas.ts')
const { instrucciones } = await import('./instrucciones.ts')
const { rutaAgente, versionFija } = await import('./agentes.ts')
const { SKILLS } = await import('./skills.ts')
// Sin bloquear: los programas de mentira se están cerrando, y Windows no deja borrar su carpeta hasta que acaban.
test.after(() => rm(CASA, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

const ESTUDIO: ContextoEstudio = {
  fase: 'video',
  etapa: 'Clips',
  vista: 'editor',
  t: 12.4,
  total: 48.2,
  escena: { n: 3, clipId: 'esc-03', nombre: 'esc-03', desde: 10, hasta: 15 },
  elegido: {
    tipo: 'clip',
    clipId: 'esc-03',
    archivo: 'clips/esc-03.mp4',
    desde: 10,
    hasta: 15,
    fuenteDesde: 0.8,
    fuenteHasta: 5.8
  }
}
const bloque = (carpeta: string) => `<estudio>
Estudio: lo que el usuario tiene delante al mandar esto. Lo escribe Hermit, no el usuario.
Carpeta: ${carpeta}
Vista: fase Video · etapa «Clips» · Editor
Segundo: 0:12.40 (12.40 s de 48.20 s)
Escena aquí: 3 «esc-03» · clipId=esc-03 · 10.00–15.00 s
Elegido: clip · clipId=esc-03 · archivo=clips/esc-03.mp4 · 10.00–15.00 s · fuente 0.80–5.80 s
</estudio>`
const soloCarpeta = (carpeta: string) => `<estudio>
Estudio: dónde trabaja este hilo. Lo escribe Hermit, no el usuario.
Carpeta: ${carpeta}
</estudio>`

const nada = () => {}
const fin = (extra: object = {}): AgentEvent => ({ t: 'turn_end', at: Date.now(), ok: true, ...extra }) as AgentEvent

/** Un hilo con un agente de mentira que apunta lo que le llega. */
function preparar(t: TestContext, meta: Partial<SessionMeta> = {}) {
  const dir = mkdtempSync(join(CASA, 'hilos-'))
  const enviados: string[] = []
  let opciones!: AgentOptions
  const abrir = () => {
    const s = new Hilos(dir, nada, nada, nada, nada, (opts) => {
      opciones = opts
      return {
        send: (text) => void enviados.push(text),
        steer: (text) => void enviados.push(`(a mitad) ${text}`),
        compact: () => void enviados.push('(compacta)'),
        async interrupt() {},
        close: nada
      }
    })
    s.esVideo = () => true
    t.after(() => s.closeAll())
    return s
  }
  const sessions = abrir()
  const { id } = sessions.create({
    cardId: 'novela',
    title: 'El mango',
    model: 'codex:x',
    cwd: dir,
    carpeta: 'el-mango',
    ...meta
  })
  return {
    dir,
    id,
    sessions,
    abrir,
    enviados,
    carpeta: join(dir, 'el-mango'),
    emitir: (e: AgentEvent) => opciones.onEvent(e),
    caer: () => opciones.onExit!({ error: 'se cayó', turno: true }),
    mensajes: () =>
      readFileSync(join(dir, `${id}.jsonl`), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l) as AgentEvent)
        .filter((e) => e.t === 'user')
  }
}

test('el segundo mensaje lleva el bloque delante, y el evento guarda solo lo que escribió el usuario', (t) => {
  const h = preparar(t)
  h.sessions.send(h.id, 'Haz el video')
  h.emitir(fin())
  h.sessions.steer(h.id, 'Hazla más corta', [], { estudio: ESTUDIO })
  assert.deepEqual(h.enviados, ['Haz el video', `${bloque(h.carpeta)}\n\nHazla más corta`])
  const [, evento] = h.mensajes()
  assert.ok(evento.t === 'user')
  assert.equal(evento.text, 'Hazla más corta')
  assert.deepEqual(evento.estudio, ESTUDIO)
  assert.ok(!JSON.stringify(evento).includes(JSON.stringify(h.dir).slice(1, -1)))
})

test('a mitad del turno, igual, con sus imágenes una vez', (t) => {
  const h = preparar(t)
  h.sessions.send(h.id, 'Haz el video')
  h.sessions.steer(h.id, 'Como esta', ['/a.png'], { estudio: ESTUDIO })
  assert.equal(h.enviados[1], `(a mitad) ${bloque(h.carpeta)}\n\nComo esta\n\nImagen adjunta: /a.png`)
})

test('un mensaje sin estudio sale como siempre', (t) => {
  const h = preparar(t)
  h.sessions.send(h.id, 'Hola\n\nCarpeta: x', undefined, ['/a.png', '/b.png'])
  h.sessions.steer(h.id, 'otra')
  h.emitir(fin())
  h.sessions.steer(h.id, '')
  assert.deepEqual(h.enviados, [
    'Hola\n\nCarpeta: x\n\nImagen adjunta: /a.png\nImagen adjunta: /b.png',
    '(a mitad) otra',
    ''
  ])
  assert.ok(h.mensajes().every((e) => !('estudio' in e)))
})

test('la ruta del archivo elegido no guarda la carpeta', (t) => {
  const h = preparar(t)
  const elegido = { tipo: 'clip', clipId: 'a', archivo: join(h.carpeta, 'clips', 'a.mp4'), desde: 0, hasta: 1 } as const
  h.sessions.send(h.id, 'Córtalo', undefined, [], { estudio: { elegido } })
  assert.match(h.enviados[0], / · archivo=clips\/a\.mp4 · /)
  assert.ok(!JSON.stringify(h.mensajes()).includes('hermit-contexto-'))
})

test('cambiar la carpeta se nota en el siguiente mensaje', (t) => {
  const h = preparar(t)
  h.sessions.setCarpeta(h.id, 'otra')
  h.sessions.send(h.id, 'Sigue aquí', undefined, [], { estudio: ESTUDIO })
  assert.equal(h.enviados[0], `${bloque(join(h.dir, 'otra'))}\n\nSigue aquí`)
})

test('escribirle a un video que esperaba: su encargo sale igual y lo tuyo lleva el bloque', (t) => {
  const h = preparar(t)
  h.sessions.meta(h.id)!.pendiente = { text: 'Haz el video' }
  h.sessions.steer(h.id, 'Más corto', [], { estudio: ESTUDIO })
  assert.deepEqual(h.enviados, ['Haz el video', `(a mitad) ${bloque(h.carpeta)}\n\nMás corto`])
})

test('la skill de Hermit que pide el usuario sigue siendo lo primero, y el bloque va detrás', (t) => {
  const h = preparar(t)
  h.sessions.send(h.id, '/video-explicativo hazla más corta', undefined, [], { estudio: ESTUDIO })
  h.sessions.steer(h.id, '/casa/ana/foto.png es la buena', [], { estudio: ESTUDIO })
  assert.deepEqual(h.enviados, [
    `/video-explicativo hazla más corta\n\n${bloque(h.carpeta)}`,
    `(a mitad) ${bloque(h.carpeta)}\n\n/casa/ana/foto.png es la buena`
  ])
})

test('los demás comandos van sin bloque, que lo leerían como sus instrucciones', (t) => {
  const h = preparar(t)
  h.sessions.send(h.id, '/clear', undefined, [], { estudio: ESTUDIO })
  h.sessions.steer(h.id, '/compact conserva el guion', [], { estudio: ESTUDIO })
  h.emitir(fin())
  h.sessions.steer(h.id, ' /compact ', [], { estudio: ESTUDIO })
  assert.deepEqual(h.enviados, ['/clear', '(a mitad) /compact conserva el guion', '(compacta)'])
})

test('un mensaje que Hermit escribe por el usuario, como «Haz otra versión», lleva solo la carpeta', (t) => {
  const h = preparar(t)
  h.sessions.steer(h.id, 'Haz otra versión', [], { deHermit: true })
  h.sessions.steer(h.id, 'Y otra', [], { deHermit: true })
  assert.deepEqual(h.enviados, [
    `${soloCarpeta(h.carpeta)}\n\nHaz otra versión`,
    `(a mitad) ${soloCarpeta(h.carpeta)}\n\nY otra`
  ])
})

test('tras un relevo: la ruta completa, el mensaje una vez, y de los viejos solo sobre qué eran', (t) => {
  const h = preparar(t)
  h.sessions.send(h.id, 'Haz el video')
  h.emitir({ t: 'text', id: '1', delta: 'Listo' })
  h.emitir(fin())
  h.sessions.steer(h.id, 'Quita esto', [], { estudio: ESTUDIO })
  h.emitir(fin({ ok: false, relevo: 'espera' }))
  h.sessions.steer(h.id, 'Hazla más corta', [], { estudio: ESTUDIO })
  const texto = h.enviados[2]
  assert.equal(texto.split('Hazla más corta').length, 2)
  assert.equal(texto.match(/<estudio>/g)?.length, 1)
  assert.ok(texto.includes(`Usuario: Quita esto\n(sobre: clip esc-03)\n\nCarpeta del trabajo: ${h.carpeta}\n`), texto)
  assert.ok(texto.endsWith(`</historial>\n\n${bloque(h.carpeta)}\n\nHazla más corta`), texto)
})

test('un relevo que sigue solo lleva la carpeta, y el mensaje que lo desbordó en el resumen', async (t) => {
  const h = preparar(t)
  h.sessions.send(h.id, 'Hazla más corta', undefined, [], { estudio: ESTUDIO })
  h.emitir(fin({ ok: false, caida: true, relevo: 'sigue' }))
  await setTimeout(10)
  assert.match(h.enviados[1], /Usuario: Hazla más corta\n\(sobre: clip esc-03\)/)
  assert.ok(
    h.enviados[1].endsWith(
      `</historial>\n\n${soloCarpeta(h.carpeta)}\n\nSigue con lo que estabas haciendo, sin preguntar si no hace falta.`
    )
  )
})

test('lo que escribe Hermit lleva la carpeta solo en un video', async (t) => {
  const h = preparar(t)
  h.sessions.esVideo = () => false
  h.sessions.send(h.id, 'Hola')
  h.emitir(fin({ ok: false, caida: true, relevo: 'sigue' }))
  await setTimeout(10)
  assert.match(h.enviados[1], /<\/historial>\n\nSigue con lo que/)
})

test('lo que el agente no leyó se vuelve a mandar con su bloque, cada mensaje con el suyo', async (t) => {
  const h = preparar(t)
  h.sessions.send(h.id, 'Haz el video')
  h.emitir({ t: 'text', id: '1', delta: 'Voy' })
  h.sessions.steer(h.id, 'Hazla más corta', [], { estudio: ESTUDIO })
  h.sessions.steer(h.id, 'Y sin música')
  // Hermit se cierra a mitad del turno y se vuelve a abrir.
  h.sessions.closeAll()
  const otra = h.abrir()
  await setTimeout(10)
  assert.equal(
    h.enviados.at(-1),
    `(Hermit se cerró antes de que leyeras estos mensajes. Te los vuelvo a mandar.)\n\n${bloque(h.carpeta)}\n\nHazla más corta\n\nY sin música`
  )
  assert.equal(otra.meta(h.id)?.pendiente, undefined)
})

test('si se cae el agente, lo no leído vuelve igual que antes cuando no era del estudio', async (t) => {
  const h = preparar(t)
  h.sessions.send(h.id, 'Hazla más corta')
  h.emitir(fin({ ok: false, caida: true }))
  h.caer()
  await setTimeout(10)
  assert.equal(
    h.enviados[1],
    '(Hermit se cerró antes de que leyeras este mensaje. Te lo vuelvo a mandar.)\n\nHazla más corta'
  )
})

test('un mensaje que esperaba guardado por una versión de antes sale igual', (t) => {
  const h = preparar(t)
  h.sessions.meta(h.id)!.pendiente = { text: 'Te lo vuelvo a mandar.\n\nHola', images: ['/a.png'] }
  h.sessions.empezarYa(h.id)
  assert.deepEqual(h.enviados, ['Te lo vuelvo a mandar.\n\nHola\n\nImagen adjunta: /a.png'])
})

test('un contexto dañado en el historial no detiene el mensaje', async (t) => {
  const h = preparar(t)
  h.sessions.send(h.id, 'Hola')
  h.sessions.closeAll()
  const danado = { t: 'user', text: 'Hazla más corta', at: 1, estudio: { elegido: { tipo: 'clip' } } }
  writeFileSync(join(h.dir, `${h.id}.jsonl`), `${JSON.stringify(danado)}\n`)
  h.abrir()
  await setTimeout(10)
  assert.match(h.enviados.at(-1)!, /vuelvo a mandar\.\)\n\nHazla más corta$/)
})

test('buscar un hilo por lo que se dijo no encuentra lo que solo estaba delante', (t) => {
  const h = preparar(t)
  const estudio: ContextoEstudio = { etapa: 'la-fresa' }
  h.sessions.send(h.id, 'Hola', undefined, [], { estudio })
  assert.equal(h.sessions.buscaEnHistorial('la-fresa'), undefined)
  h.sessions.steer(h.id, 'mira la-fresa', [], { estudio })
  assert.equal(h.sessions.buscaEnHistorial('la-fresa'), h.id)
})

/** Manda ese cuerpo a `/send` y contesta su estado. */
async function pedir(sessions: Sessions, id: string, cuerpo: object): Promise<number> {
  const c = { sessions, cards: () => [] as Card[] } as unknown as Contexto
  const datos = Buffer.from(JSON.stringify(cuerpo))
  const req = Object.assign(Readable.from([datos]), {
    method: 'POST',
    headers: { 'content-length': String(datos.length) }
  }) as unknown as IncomingMessage
  let estado = 0
  const res = {
    writeHead: (s: number) => {
      estado = s
      return res
    },
    end: () => res
  } as unknown as ServerResponse
  await despachar(rutasSesionesAcciones(c), req, res, new URL(`http://localhost/api/sessions/${id}/send`))
  return estado
}

test('`/send` recibe el estudio, y uno con otra forma se descarta sin perder el mensaje', async (t) => {
  const h = preparar(t)
  assert.equal(await pedir(h.sessions, h.id, { text: 'uno', estudio: ESTUDIO, masDeDos: true }), 200)
  assert.equal(await pedir(h.sessions, h.id, { text: 'dos', estudio: { elegido: { tipo: 'clip' } } }), 200)
  assert.equal(await pedir(h.sessions, h.id, { text: 'tres', estudio: 'x' }), 200)
  assert.equal(await pedir(h.sessions, h.id, { text: 'cuatro' }), 200)
  assert.deepEqual(h.enviados, [`${bloque(h.carpeta)}\n\nuno`, '(a mitad) dos', '(a mitad) tres', '(a mitad) cuatro'])
})

// --- Los adaptadores que ponían otra vez las rutas de las imágenes, con su programa de mentira ---

/** Apunta en `recibido.jsonl`, en la carpeta del hilo, y lee su entrada línea a línea. */
const APUNTAR = `
const { appendFileSync } = process.getBuiltinModule('node:fs')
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
/** Cada mensaje abre un turno que acaba enseguida, salvo el que diga «sigue». */
const MUSE = `${APUNTAR}
leer((m) => {
  if (m.id === undefined) return
  decir({ jsonrpc: '2.0', id: m.id, result: {} })
  if (m.method !== 'turn/start' && m.method !== 'turn/steer') return
  apuntar({ texto: m.params.input[0].text, visto: m.params.displayText, imagenes: m.params.input.length - 1 })
  if (m.method === 'turn/start' && !/\\nsigue$/.test(m.params.input[0].text))
    decir({ jsonrpc: '2.0', method: 'turn/completed', params: { sessionId: m.params.sessionId, turnId: m.params.commandId, terminal: 'completed' } })
})`
const PI = `${APUNTAR}
leer((m) => {
  decir({ type: 'response', id: m.id, success: true, data: { sessionFile: 'pi-1' } })
  if (m.type !== 'prompt') return
  apuntar({ texto: m.message, imagenes: m.images.length })
  if (!/\\nsigue$/.test(m.message)) setTimeout(() => decir({ type: 'agent_settled' }), 5)
})`
const CURSOR = `${APUNTAR}
const agente = {
  agentId: 'c1',
  close() {},
  async send(m) {
    const texto = typeof m === 'string' ? m : m.text
    apuntar({ texto, imagenes: m.images?.length ?? 0 })
    return {
      wait: () => (/\\nsigue$/.test(texto) ? new Promise(() => {}) : Promise.resolve({ status: 'finished' })),
      steer: async (texto) => (apuntar({ texto, imagenes: 0 }), 'steered')
    }
  }
}
export const Cursor = {}
export const Agent = { create: async () => agente, resume: async () => agente }
`

function escribir(ruta: string, texto: string) {
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, texto)
}

const PIEZAS = join(
  CASA,
  'hermit',
  'piezas',
  process.platform === 'darwin' && process.arch === 'arm64' ? 'agentes-arm64' : 'agentes'
)

/** Muse es un programa: aquí, este mismo Node, que con `serve` corre el archivo `serve` de la carpeta del hilo. */
function instalarMuse(cwd: string) {
  escribir(join(cwd, 'serve'), MUSE)
  const exe = join(PIEZAS, 'muse', 'muse', `muse-bin-1.0.0-R1${process.platform === 'win32' ? '.exe' : ''}`)
  if (existsSync(exe)) return
  mkdirSync(dirname(exe), { recursive: true })
  if (process.platform === 'win32') copyFileSync(process.execPath, exe)
  else symlinkSync(process.execPath, exe)
}
function instalarPi() {
  const paquete = join(PIEZAS, 'pi', versionFija('pi')!, 'node_modules', '@earendil-works', 'pi-coding-agent')
  escribir(join(paquete, 'dist', 'bundle', 'cli.js'), PI)
}
function instalarCursor() {
  const paquete = join(PIEZAS, 'cursor', versionFija('cursor')!, 'node_modules', '@cursor', 'sdk')
  escribir(
    join(paquete, 'package.json'),
    JSON.stringify({ name: '@cursor/sdk', type: 'module', exports: './index.js' })
  )
  escribir(join(paquete, 'index.js'), CURSOR)
}

interface Recibido {
  texto: string
  imagenes: number
  visto?: string
}

const PRIMERO = `<hermit>\n${instrucciones()}\n</hermit>\n\n`
const DE_SKILL = `Usa la skill prueba de Hermit, la de ${join(SKILLS, 'prueba', 'SKILL.md')} (no otra copia con ese nombre).\n\n`
const AGENTES = [
  { agente: 'cursor', instalar: instalarCursor, primero: PRIMERO, aMitad: 0 },
  { agente: 'muse', instalar: instalarMuse, primero: PRIMERO, aMitad: 1 },
  // Pi lleva las instrucciones aparte (`--append-system-prompt`).
  { agente: 'pi', instalar: instalarPi, primero: '', aMitad: 1 }
] as const

for (const { agente, instalar, primero, aMitad } of AGENTES)
  test(`${agente}: lo que no es del estudio llega igual, cada imagen se nombra una vez y el bloque va en el texto`, async (t) => {
    const dir = mkdtempSync(join(CASA, `${agente}-`))
    instalar(dir)
    assert.ok(rutaAgente(agente), 'sin su programa de mentira se bajaría el de verdad')
    const skill = join(dir, 'SKILL.md')
    writeFileSync(skill, '')
    const foto = join(dir, 'foto.png')
    writeFileSync(foto, 'x')
    const sessions = new Hilos(join(dir, 'hilos'), nada, nada, nada, nada)
    t.after(() => sessions.closeAll())
    const { id } = sessions.create({
      cardId: 'x',
      title: 'x',
      model: `${agente}:prov/x`,
      cwd: dir,
      carpeta: 'el-mango'
    })
    const recibido = async (n: number): Promise<Recibido> => {
      for (let i = 0; i < 1000; i++) {
        const lineas = existsSync(join(dir, 'recibido.jsonl'))
          ? readFileSync(join(dir, 'recibido.jsonl'), 'utf8').split('\n').filter(Boolean)
          : []
        if (lineas.length >= n) return JSON.parse(lineas[n - 1])
        await setTimeout(10)
      }
      const error = sessions.get(id)?.events.find((e) => e.t === 'turn_end')
      throw new Error(`${agente} no recibió ${n} mensajes: ${JSON.stringify(error)}`)
    }
    const libre = async () => {
      while (sessions.meta(id)?.running) await setTimeout(5)
    }
    const comparar = (r: Recibido, texto: string, imagenes: number) =>
      assert.deepEqual({ texto: r.texto, imagenes: r.imagenes }, { texto, imagenes })

    sessions.send(id, 'hola', { name: 'prueba', path: skill })
    comparar(await recibido(1), `${primero}${DE_SKILL.replace(join(SKILLS, 'prueba', 'SKILL.md'), () => skill)}hola`, 0)
    await libre()
    sessions.send(id, 'mira', undefined, [foto])
    comparar(await recibido(2), `mira\n\nImagen adjunta: ${foto}`, 1)
    await libre()
    sessions.send(id, 'sigue', undefined, [], { estudio: ESTUDIO })
    const tercero = await recibido(3)
    comparar(tercero, `${bloque(join(dir, 'el-mango'))}\n\nsigue`, 0)
    sessions.steer(id, 'y esta', [foto], { estudio: ESTUDIO })
    comparar(await recibido(4), `${bloque(join(dir, 'el-mango'))}\n\ny esta\n\nImagen adjunta: ${foto}`, aMitad)
    // Muse enseña los mensajes por su lado: los del usuario, tal cual.
    if (agente !== 'muse') return
    const vistos = await Promise.all([recibido(1), recibido(2), tercero])
    assert.deepEqual(
      vistos.map((r) => r.visto),
      ['hola', 'mira', 'sigue']
    )
  })
