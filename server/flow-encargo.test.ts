/**
 * Con qué generan `generar_imagen` y `generar_video`: con lo que el usuario eligió para el hilo (`Sessions.encargoDe`), de
 * punta a punta (el MCP de verdad contra las rutas de verdad). Google es de mentira: `alServicio` cuenta cuántas veces se
 * abre su página, que es lo primero que hace un pedido que se genera.
 */
import assert from 'node:assert/strict'
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { after, before, beforeEach, test } from 'node:test'
import type { Card, Encargo } from '../shared/types.ts'
import { flow } from './flow/index.ts'
import { responderError } from './http.ts'
import { mcpHermit } from './instrucciones.ts'
import { pythonDelSistema } from './medios.ts'
import { Sessions } from './sessions.ts'

const nada = () => {}
const raiz = mkdtempSync(join(tmpdir(), 'hermit-flow-encargo-'))
let url = ''
let f: ReturnType<typeof flow>
let alServicio = 0
let casos = 0
/** Lo elegido en el hilo `h1`, y por qué hilos se preguntó. */
let elegido: Encargo | undefined
let preguntados: string[] = []
/** Lo que contestó `/api/flow/generar`. */
let generado: { status: number; cuerpo: any } | undefined

const hermit = createServer(async (req, res) => {
  const [ruta] = req.url!.split('?')
  // Sin `?esperar`: un clip que espera el permiso tendría aquí al MCP 40 s.
  req.url = ruta
  const end = res.end.bind(res)
  if (ruta === '/api/flow/generar')
    res.end = ((x: string) => {
      generado = { status: res.statusCode, cuerpo: JSON.parse(x) }
      return end(x)
    }) as typeof res.end
  await f.api(req, res, ruta).catch((e) => responderError(res, e))
})

function abrirMcp(hilo?: string) {
  const { HERMIT_HILO: _, ...env } = process.env
  const proceso: ChildProcess = spawn(process.execPath, [join(import.meta.dirname, 'flow', 'mcp.mjs')], {
    env: { ...env, HERMIT_URL: url, ...(hilo ? { HERMIT_HILO: hilo } : {}) },
    stdio: ['pipe', 'pipe', 'inherit']
  })
  const lineas = createInterface({ input: proceso.stdout! })[Symbol.asyncIterator]()
  let n = 0
  return {
    proceso,
    async llamar(name: string, args: object): Promise<{ texto: string; mal: boolean }> {
      const pedido = { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }
      proceso.stdin!.write(`${JSON.stringify(pedido)}\n`)
      const { result } = JSON.parse(String((await lineas.next()).value))
      return { texto: result.content[0].text, mal: !!result.isError }
    }
  }
}
let delHilo: ReturnType<typeof abrirMcp>
let sinHilo: ReturnType<typeof abrirMcp>

before(async () => {
  await new Promise<void>((r) => hermit.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${(hermit.address() as AddressInfo).port}`
  delHilo = abrirMcp('h1')
  sinHilo = abrirMcp()
})
after(() => {
  delHilo.proceso.kill()
  sinHilo.proceso.kill()
  hermit.close()
  rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

/** Un Flow recién abierto: sin su espacio entre pedidos ni el descanso de la cuenta del caso anterior. */
function nuevo(encargoDe = (hilo: string) => (preguntados.push(hilo), hilo === 'h1' ? elegido : undefined)) {
  const app = join(raiz, String(++casos))
  mkdirSync(app)
  alServicio = 0
  preguntados = []
  generado = undefined
  const google = {
    cuenta: () => 'yo@gmail.com',
    enEdge: async () => {
      alServicio++
      throw new Error('Google de mentira')
    },
    abrirEnEdge: async () => {}
  }
  f = flow(app, google, undefined, undefined, encargoDe)
  return app
}
beforeEach(() => {
  elegido = undefined
})

const SOLO = /No se generó ni se gastó nada\. Solo si el usuario pidió este cambio en el chat/

/** Una llamada del agente. `sale`: con qué se genera; `no`: el aviso, sin que nada llegue al servicio ni quede en fila. */
async function caso(
  herramienta: 'generar_imagen' | 'generar_video',
  pide: object,
  espera: { sale: { modelo: string; resolucion?: string; motor?: string } } | { no: RegExp },
  mcp = delHilo
) {
  const app = nuevo()
  const video = herramienta === 'generar_video'
  const r = await mcp.llamar(herramienta, { prompt: 'x', salida: join(app, video ? 'x.mp4' : 'x.jpg'), ...pide })
  const que = `${JSON.stringify(elegido)} + ${JSON.stringify(pide)}: ${r.texto}`
  if ('no' in espera) {
    assert.equal(generado?.status, 409, que)
    assert.ok(r.mal, que)
    assert.match(r.texto, espera.no)
    assert.match(r.texto, SOLO)
    assert.equal(alServicio, 0, que)
    const estado = await (await fetch(`${url}/api/flow`)).json()
    assert.equal(estado.enFila, 0, que)
    assert.deepEqual(estado.pendientes, [], que)
    return
  }
  assert.equal(generado?.status, 200, que)
  const { modelo, resolucion, motor } = generado.cuerpo
  assert.deepEqual({ modelo, resolucion, motor }, { resolucion: undefined, motor: undefined, ...espera.sale }, que)
  if (!video) return assert.equal(alServicio, 1, que)
  // Un clip espera el permiso de siempre; con él, llega al servicio.
  assert.equal(generado.cuerpo.permiso, 'pendiente')
  const permiso = { method: 'POST', body: JSON.stringify({ permitir: true }) }
  await fetch(`${url}/api/flow/permisos/${generado.cuerpo.id}`, permiso)
  assert.equal(alServicio, 1, que)
}

const GEMINI = { modelo: 'Gemini', motor: 'gemini' }
const PRO = 'Nano Banana Pro'
const SI = { pedidoEnElChat: true }

test('generar_imagen sin `modelo` ni `motor` sale con lo que el usuario eligió', async () => {
  elegido = { imagenes: PRO }
  await caso('generar_imagen', {}, { sale: { modelo: PRO } })
  await caso('generar_imagen', { motor: 'flow' }, { sale: { modelo: PRO } })
  elegido = { imagenes: 'gemini' }
  await caso('generar_imagen', {}, { sale: GEMINI })
})

test('generar_imagen con lo mismo que eligió el usuario sale igual', async () => {
  elegido = { imagenes: PRO }
  await caso('generar_imagen', { modelo: PRO }, { sale: { modelo: PRO } })
  elegido = { imagenes: 'gemini' }
  await caso('generar_imagen', { motor: 'gemini' }, { sale: GEMINI })
})

test('generar_imagen con otra cosa no genera ni gasta, y dice qué eligió el usuario', async () => {
  elegido = { imagenes: PRO }
  await caso('generar_imagen', { modelo: 'Nano Banana 3' }, { no: /eligió Nano Banana Pro, de Google Flow,/ })
  await caso('generar_imagen', { motor: 'gemini' }, { no: /eligió Nano Banana Pro/ })
  await caso('generar_imagen', { motor: 'gemini', modelo: PRO }, { no: /eligió Nano Banana Pro/ })
  elegido = { imagenes: 'gemini' }
  await caso('generar_imagen', { modelo: PRO }, { no: /eligió Gemini para las imágenes/ })
  await caso('generar_imagen', { motor: 'flow' }, { no: /eligió Gemini/ })
  elegido = { imagenes: 'chatgpt' }
  await caso('generar_imagen', {}, { no: /eligió ChatGPT .* hazla con Codex/ })
  await caso('generar_imagen', { modelo: PRO }, { no: /eligió ChatGPT/ })
})

test('generar_imagen con otra cosa que el usuario pidió en el chat sale con ella', async () => {
  elegido = { imagenes: PRO }
  await caso('generar_imagen', { modelo: 'Nano Banana 3', ...SI }, { sale: { modelo: 'Nano Banana 3' } })
  await caso('generar_imagen', { motor: 'gemini', ...SI }, { sale: GEMINI })
  await caso('generar_imagen', SI, { sale: { modelo: PRO } })
  elegido = { imagenes: 'gemini' }
  await caso('generar_imagen', { modelo: PRO, ...SI }, { sale: { modelo: PRO } })
  await caso('generar_imagen', { motor: 'flow', ...SI }, { sale: { modelo: 'Nano Banana 2.1' } })
  elegido = { imagenes: 'chatgpt' }
  await caso('generar_imagen', SI, { sale: { modelo: 'Nano Banana 2.1' } })
})

test('la proporción nunca se rechaza: una portada o una textura llevan la suya', async () => {
  elegido = { formato: 'vertical', imagenes: PRO }
  await caso('generar_imagen', { formato: '1:1' }, { sale: { modelo: PRO } })
  await caso('generar_imagen', { formato: '16:9', modelo: PRO }, { sale: { modelo: PRO } })
})

const OMNI = 'Omni 1.2 Flash'
const VEO = 'Veo 3.1 - Lite'

test('generar_video: lo que falta sale de lo elegido, y lo igual pasa', async () => {
  elegido = { clips: 'Omni 1.2 Flash · 360p' }
  const suyo = { modelo: OMNI, resolucion: '360p' }
  await caso('generar_video', {}, { sale: suyo })
  await caso('generar_video', { modelo: OMNI }, { sale: suyo })
  await caso('generar_video', suyo, { sale: suyo })
  elegido = { clips: 'Google Vids · Omni' }
  await caso('generar_video', { segundos: 5 }, { sale: { modelo: 'Google Vids · Omni' } })
  // Veo no tiene resolución: ponerla no es pedir otra cosa.
  elegido = { clips: VEO }
  await caso('generar_video', { resolucion: '720p' }, { sale: { modelo: VEO } })
})

test('generar_video con otro modelo u otra resolución no genera ni pide permiso', async () => {
  elegido = { clips: 'Omni 1.2 Flash · 360p' }
  await caso('generar_video', { modelo: VEO }, { no: /eligió Omni 1\.2 Flash · 360p para los clips/ })
  await caso('generar_video', { resolucion: '720p' }, { no: /360p/ })
  elegido = { clips: VEO }
  await caso('generar_video', { modelo: OMNI, resolucion: '720p' }, { no: /eligió Veo 3\.1 - Lite/ })
})

test('generar_video con lo que el usuario pidió en el chat sale con ello', async () => {
  elegido = { clips: 'Omni 1.2 Flash · 360p' }
  await caso('generar_video', { modelo: VEO, ...SI }, { sale: { modelo: VEO } })
  await caso('generar_video', { resolucion: '720p', ...SI }, { sale: { modelo: OMNI, resolucion: '720p' } })
  elegido = { clips: VEO }
  await caso('generar_video', { modelo: OMNI, ...SI }, { sale: { modelo: OMNI, resolucion: '720p' } })
})

test('sin nada elegido, o sin hilo, todo sale como siempre', async () => {
  const deSiempre = async (mcp: typeof delHilo) => {
    await caso('generar_imagen', {}, { sale: { modelo: 'Nano Banana 2.1' } }, mcp)
    await caso('generar_imagen', { modelo: PRO }, { sale: { modelo: PRO } }, mcp)
    await caso('generar_imagen', { motor: 'gemini' }, { sale: GEMINI }, mcp)
    await caso('generar_video', {}, { sale: { modelo: VEO } }, mcp)
    await caso('generar_video', { modelo: OMNI }, { sale: { modelo: OMNI, resolucion: '720p' } }, mcp)
  }
  await deSiempre(delHilo)
  elegido = { formato: 'vertical' }
  await deSiempre(delHilo)
  elegido = { imagenes: 'chatgpt', clips: 'Omni 1.2 Flash · 360p' }
  await deSiempre(sinHilo)
  assert.deepEqual(preguntados, [])
})

test('portada_ia.py y el estudio de Imágenes no miran lo elegido en ningún hilo', async () => {
  elegido = { imagenes: 'chatgpt' }
  const app = nuevo()
  const script = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts', 'portada_ia.py')
  const args = [script, PRO, join(app, 'x.png'), '--titulo', 'Un faro', '--estilo', 'plano', '--que', 'un faro']
  // Lo corre un agente, así que el entorno puede traer su hilo: tampoco cuenta.
  const p = spawn(pythonDelSistema(), ['-B', '-X', 'utf8', ...args], {
    env: { ...process.env, HERMIT_URL: url, HERMIT_HILO: 'h1' },
    stdio: 'ignore'
  })
  const cerrado = new Promise((r) => p.on('close', r))
  for (let i = 0; i < 500 && !generado && p.exitCode === null; i++) await new Promise((s) => setTimeout(s, 20))
  // Ya pidió su imagen: con un Google de mentira no va a llegar.
  p.kill()
  await cerrado
  assert.equal(generado?.cuerpo.modelo, PRO)
  assert.equal(alServicio, 1)

  nuevo()
  const pedido = { prompt: 'un gato', estilo: 'libre', modelo: PRO, formato: '1:1' }
  const r = await fetch(`${url}/api/flow/estudio`, { method: 'POST', body: JSON.stringify(pedido) })
  assert.equal(r.status, 200, await r.text())
  for (let i = 0; i < 100 && !alServicio; i++) await new Promise((s) => setTimeout(s, 20))
  assert.equal(alServicio, 1)
  assert.deepEqual(preguntados, [])
})

test('lo elegido se lee del hilo en cada pedido: el de antes, de su primer mensaje; y si cambia, vale lo nuevo', async (t) => {
  const dir = join(raiz, 'hilos')
  mkdirSync(dir)
  const linea = `Imágenes: genéralas en Google Flow con ${PRO}, no con ChatGPT (cómo, en video-base/FLOW.md).`
  const meta = { id: 'h1', cardId: 'novela', title: 'x', model: 'codex:x', cwd: raiz, createdAt: 1, updatedAt: 1 }
  writeFileSync(join(dir, 'h1.json'), JSON.stringify(meta))
  writeFileSync(join(dir, 'h1.jsonl'), `${JSON.stringify({ t: 'user', text: `Un faro\n\n${linea}` })}\n`)
  const agente = () => ({ send: nada, steer: nada, compact: nada, async interrupt() {}, close: nada })
  const sesiones = new Sessions(dir, nada, nada, nada, nada, agente)
  t.after(() => sesiones.closeAll())
  sesiones.cardDe = () => ({ id: 'novela', produce: 'video', voz: false, clips: true }) as unknown as Card
  const pedir = async (pide: object) => {
    const app = nuevo((hilo) => sesiones.encargoDe(hilo))
    await delHilo.llamar('generar_imagen', { prompt: 'x', salida: join(app, 'x.jpg'), ...pide })
    return generado!
  }
  assert.equal((await pedir({})).cuerpo.modelo, PRO)
  assert.equal((await pedir({ motor: 'gemini' })).status, 409)
  sesiones.meta('h1')!.encargo = { imagenes: 'gemini' }
  assert.equal((await pedir({})).cuerpo.modelo, 'Gemini')
  assert.equal((await pedir({ modelo: PRO })).status, 409)
  // Un modelo que ya no está no es una elección que se pueda cumplir.
  sesiones.meta('h1')!.encargo = { imagenes: 'Nano Banana 1' }
  assert.equal((await pedir({})).cuerpo.modelo, 'Nano Banana 2.1')
  assert.equal(sesiones.encargoDe('otro'), undefined)
})

test('los MCP de voz y de Flow saben de qué hilo son', () => {
  const antes = process.env.HERMIT_URL
  process.env.HERMIT_URL = url
  try {
    for (const s of ['voz', 'flow']) {
      assert.equal(mcpHermit(false, 'h9')[s].env?.HERMIT_HILO, 'h9', s)
      assert.equal(mcpHermit()[s].env?.HERMIT_HILO, undefined, s)
    }
  } finally {
    if (antes === undefined) delete process.env.HERMIT_URL
    else process.env.HERMIT_URL = antes
  }
})
