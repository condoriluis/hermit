import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import type { Card, Encargo, SessionMeta } from '../shared/types.ts'
import { wavDePcm } from '../shared/voz.ts'
import { responderError } from './http.ts'
import { pythonDelSistema } from './medios.ts'
import { Sessions } from './sessions.ts'
import { voz } from './voz/index.ts'

// El MCP de la voz (`voz/mcp.mjs`) contra un servidor de Hermit de mentira: lo que el agente ve al pedir una voz.
test('el MCP de la voz pide la voz, espera su turno y dice dónde quedó', async (t) => {
  const pedidos: string[] = []
  const hermit = createServer(async (req, res) => {
    let cuerpo = ''
    for await (const p of req) cuerpo += p
    pedidos.push(`${req.method} ${req.url} ${cuerpo}`)
    res.setHeader('content-type', 'application/json')
    if (req.url === '/api/voz')
      return res.end(
        JSON.stringify({
          cuenta: 'yo@gmail.com',
          conectando: false,
          enFila: 0,
          voces: [
            { nombre: 'Fola', descripcion: 'Clear and friendly · Medium pitch', grupo: 'Call Center' },
            { nombre: 'Riko', descripcion: 'Confident and clear · Deep pitch', grupo: 'Storyteller' }
          ],
          motores: {
            fish: {
              llave: 'uolY',
              voces: [{ id: 'f1', nombre: 'Pez', descripcion: 'male, young, narration', propia: false, usos: 10 }]
            },
            elevenlabs: {
              llave: 'wxyz',
              voces: [{ id: 'e1', nombre: 'Eleven', descripcion: 'female, young, american', propia: false }]
            }
          }
        })
      )
    if (req.url === '/api/voz/generar')
      return res.end(JSON.stringify({ id: 'abc', estado: 'en-fila', voz: 'Fola', palabras: 3 }))
    if (req.url?.startsWith('/api/voz/trabajos/abc'))
      return res.end(
        JSON.stringify({
          id: 'abc',
          estado: 'lista',
          voz: 'Fola',
          palabras: 3,
          archivo: 'C:\\v\\fuentes\\voz\\narracion.wav',
          segundos: 1.5
        })
      )
    res.statusCode = 404
    res.end('{}')
  })
  await new Promise<void>((r) => hermit.listen(0, '127.0.0.1', r))
  t.after(() => hermit.close())
  const mcp = spawn(process.execPath, [join(import.meta.dirname, 'voz', 'mcp.mjs')], {
    env: { ...process.env, HERMIT_URL: `http://127.0.0.1:${(hermit.address() as AddressInfo).port}` }
  })
  t.after(() => mcp.kill())
  const respuestas = createInterface({ input: mcp.stdout })[Symbol.asyncIterator]()
  let n = 0
  const llamar = async (method: string, params?: unknown) => {
    mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params })}\n`)
    return JSON.parse(String((await respuestas.next()).value))
  }

  assert.equal((await llamar('initialize', { protocolVersion: '2025-06-18' })).result.serverInfo.name, 'voz')
  mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)
  assert.deepEqual(
    (await llamar('tools/list')).result.tools.map((h: { name: string }) => h.name),
    ['voces', 'generar_voz', 'estado_voz']
  )
  const voces = (await llamar('tools/call', { name: 'voces', arguments: { buscar: 'deep' } })).result.content[0].text
  assert.match(voces, /yo@gmail\.com/)
  assert.match(voces, /Storyteller: Riko/)
  assert.doesNotMatch(voces, /Fola/)
  const todas = (await llamar('tools/call', { name: 'voces', arguments: {} })).result.content[0].text
  assert.match(todas, /fish:f1/)
  assert.match(todas, /elevenlabs:e1/)
  const soloFish = (await llamar('tools/call', { name: 'voces', arguments: { buscar: 'fish' } })).result.content[0].text
  assert.match(soloFish, /fish:f1/)
  assert.doesNotMatch(soloFish, /elevenlabs:e1|Fola|Riko/)
  const hecha = (
    await llamar('tools/call', {
      name: 'generar_voz',
      arguments: { voz: 'Fola', texto: 'Hola a todos', salida: 'C:\\v\\fuentes\\voz\\narracion.wav' }
    })
  ).result
  assert.equal(hecha.isError, undefined)
  assert.match(hecha.content[0].text, /^Lista: C:\\v\\fuentes\\voz\\narracion\.wav \(1\.5 s/)
  assert.ok(pedidos.some((p) => p.startsWith('GET /api/voz/trabajos/abc?esperar=40')))
})

/**
 * Con qué voz genera `generar_voz`, de punta a punta: el MCP de verdad contra las rutas de verdad, con lo elegido en el hilo
 * (`Sessions.encargoDe`). Fish Audio es de mentira: `alServicio` guarda la voz de cada pedido que le llega.
 */
async function conHilo(t: test.TestContext, encargoDe: (hilo: string) => Encargo | undefined) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-voz-encargo-'))
  const alServicio: string[] = []
  const deVerdad = globalThis.fetch
  const llave = process.env.FISH_API_KEY
  process.env.FISH_API_KEY = 'de-mentira'
  globalThis.fetch = async (a, opciones) => {
    const destino = String(a)
    if (destino.startsWith('http://127.0.0.1:')) return deVerdad(a, opciones)
    if (!destino.endsWith('/v1/tts')) throw new Error(`Sin red en la prueba: ${destino}`)
    alServicio.push(JSON.parse(String(opciones?.body)).reference_id)
    return new Response(wavDePcm([new Uint8Array(4800)], 24000))
  }
  const v = voz(app, encargoDe)
  const hermit = createServer((req, res) => {
    v.api(req, res, req.url!.split('?')[0]).catch((e) => responderError(res, e))
  })
  await new Promise<void>((r) => hermit.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${(hermit.address() as AddressInfo).port}`
  const procesos: ReturnType<typeof spawn>[] = []
  t.after(() => {
    for (const p of procesos) p.kill()
    hermit.close()
    globalThis.fetch = deVerdad
    if (llave === undefined) delete process.env.FISH_API_KEY
    else process.env.FISH_API_KEY = llave
    rmSync(app, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })
  let n = 0
  const abrirMcp = (hilo?: string) => {
    const { HERMIT_HILO: _, ...env } = process.env
    const mcp = spawn(process.execPath, [join(import.meta.dirname, 'voz', 'mcp.mjs')], {
      env: { ...env, HERMIT_URL: url, ...(hilo ? { HERMIT_HILO: hilo } : {}) },
      stdio: ['pipe', 'pipe', 'inherit']
    })
    procesos.push(mcp)
    const respuestas = createInterface({ input: mcp.stdout })[Symbol.asyncIterator]()
    /** Lo que contesta `generar_voz` y las voces que le llegaron al servicio con esa llamada. */
    return async (pide: object) => {
      const params = {
        name: 'generar_voz',
        arguments: { texto: 'Hola', salida: join(app, `${++n}.wav`), ...pide }
      }
      const antes = alServicio.length
      mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method: 'tools/call', params })}\n`)
      const { result } = JSON.parse(String((await respuestas.next()).value))
      return { texto: result.content[0].text as string, mal: !!result.isError, llego: alServicio.slice(antes) }
    }
  }
  return { app, url, alServicio, abrirMcp }
}

const SOLO = /No se generó ni se gastó nada\. Solo si el usuario pidió este cambio en el chat/
const SI = { pedidoEnElChat: true }

test('generar_voz sale con la voz elegida: omitida o igual genera; otra, solo si el usuario la pidió en el chat', async (t) => {
  const elegido: Encargo = { voz: { id: 'fish:abc', nombre: 'Mi voz' } }
  const pedir = (await conHilo(t, (hilo) => (hilo === 'h1' ? elegido : undefined))).abrirMcp('h1')
  for (const pide of [{}, { voz: 'fish:abc' }, { voz: ' fish:abc ' }, SI]) {
    const r = await pedir(pide)
    assert.match(r.texto, /^Lista: /)
    assert.deepEqual(r.llego, ['abc'])
  }
  for (const otra of ['fish:otra', 'Fola', 'elevenlabs:abc', 'Mi voz']) {
    const r = await pedir({ voz: otra })
    assert.ok(r.mal)
    assert.match(r.texto, /^El usuario eligió la voz «Mi voz» \(fish:abc\) para este hilo: repite sin `voz`/)
    assert.match(r.texto, SOLO)
    assert.deepEqual(r.llego, [])
  }
  const cambio = await pedir({ voz: 'fish:otra', ...SI })
  assert.match(cambio.texto, /^Lista: /)
  assert.deepEqual(cambio.llego, ['otra'])
})

test('una voz de AI Studio es la misma con otras mayúsculas', async (t) => {
  const pedir = (await conHilo(t, () => ({ voz: { id: 'Fola' } }))).abrirMcp('h1')
  // Sin cuenta de Google, pasar la regla acaba en el aviso de la cuenta.
  assert.match((await pedir({ voz: 'fola' })).texto, /No hay cuenta de Google/)
  assert.match((await pedir({})).texto, /No hay cuenta de Google/)
  assert.match((await pedir({ voz: 'Riko' })).texto, /eligió la voz Fola para este hilo/)
})

test('si el usuario dijo que manda él la voz, generar_voz no la hace', async (t) => {
  const pedir = (await conHilo(t, () => ({ voz: { id: '' } }))).abrirMcp('h1')
  for (const pide of [{}, { voz: 'fish:otra' }]) {
    const r = await pedir(pide)
    assert.ok(r.mal)
    assert.match(r.texto, /^El usuario eligió mandar él la voz: no la generes, pídesela/)
    assert.match(r.texto, SOLO)
    assert.deepEqual(r.llego, [])
  }
  assert.deepEqual((await pedir({ voz: 'fish:otra', ...SI })).llego, ['otra'])
  assert.match((await pedir(SI)).texto, /^Pide el texto .*, la voz /)
})

test('sin voz elegida, o sin hilo, generar_voz va como siempre', async (t) => {
  const preguntados: string[] = []
  const h = await conHilo(t, (hilo) => (preguntados.push(hilo), hilo === 'h1' ? { imagenes: 'gemini' } : undefined))
  for (const pedir of [h.abrirMcp('h1'), h.abrirMcp('borrado')]) {
    assert.deepEqual((await pedir({ voz: 'fish:una' })).llego, ['una'])
    assert.deepEqual((await pedir({ voz: 'fish:dos' })).llego, ['dos'])
    assert.match((await pedir({})).texto, /^Pide el texto .*, la voz /)
  }
  assert.deepEqual([...new Set(preguntados)], ['h1', 'borrado'])
  preguntados.length = 0
  assert.deepEqual((await h.abrirMcp()({ voz: 'fish:una' })).llego, ['una'])
  assert.deepEqual(preguntados, [])
})

test('los scripts de los estilos y del Editor no miran la voz elegida: cada personaje sale con la suya', async (t) => {
  const h = await conHilo(t, () => {
    throw new Error('no debería mirar ningún hilo')
  })
  const base = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts')
  const codigo = [
    'import sys',
    'from pathlib import Path',
    `sys.path.insert(0, ${JSON.stringify(base)})`,
    'import voz_tts',
    'voz_tts.time.sleep = lambda s: None',
    'for v in ("fish:ana", "fish:beto"):',
    `    voz_tts._wav_de("Hola", v, Path(${JSON.stringify(h.app)}) / f"{v[5:]}.wav")`
  ].join('\n')
  // Lo corre un agente, así que el entorno puede traer su hilo: tampoco cuenta.
  const p = spawn(pythonDelSistema(), ['-B', '-X', 'utf8', '-c', codigo], {
    env: { ...process.env, HERMIT_URL: h.url, HERMIT_HILO: 'h1' },
    stdio: ['ignore', 'ignore', 'pipe']
  })
  let mal = ''
  p.stderr.on('data', (d) => (mal += d))
  assert.equal(await new Promise((r) => p.on('close', r)), 0, mal)
  assert.deepEqual(h.alServicio, ['ana', 'beto'])
})

test('la voz de un hilo: solo si su card la ofrece, y vacía solo si la manda el usuario', () => {
  const nada = () => {}
  const dir = mkdtempSync(join(tmpdir(), 'hermit-voz-hilos-'))
  const agente = () => ({ send: nada, steer: nada, compact: nada, async interrupt() {}, close: nada })
  const sesiones = new Sessions(dir, nada, nada, nada, nada, agente)
  try {
    let card = { id: 'v', produce: 'video' } as unknown as Card
    sesiones.cardDe = () => card
    const { id } = sesiones.create({
      cardId: 'v',
      title: 'x',
      model: 'codex:x',
      cwd: dir,
      encargo: { voz: { id: '' } }
    })
    const suya = () => sesiones.encargoDe(id)?.voz
    assert.deepEqual(suya(), { id: '' })
    // El estilo hace la suya: vacía es no haber elegido.
    card = { ...card, voz: { propia: 'Voz automática' } }
    assert.equal(suya(), undefined)
    const meta = sesiones.meta(id) as SessionMeta
    meta.encargo = { voz: { id: 'fish:abc' } }
    assert.deepEqual(suya(), { id: 'fish:abc' })
    // Una novela: cada personaje tiene su voz, y no hay una elegida.
    card = { ...card, voz: false }
    assert.equal(suya(), undefined)
  } finally {
    sesiones.closeAll()
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
})

test('la voz que se cambia en el hilo vale desde el siguiente pedido, sin mandar ningún mensaje, y la de antes ya no', async (t) => {
  const nada = () => {}
  const dir = mkdtempSync(join(tmpdir(), 'hermit-voz-cambio-'))
  const enviados: string[] = []
  const recibe = (texto: string) => void enviados.push(texto)
  const agente = () => ({ send: recibe, steer: recibe, compact: nada, async interrupt() {}, close: nada })
  const sesiones = new Sessions(dir, nada, nada, nada, nada, agente)
  t.after(() => {
    sesiones.closeAll()
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })
  sesiones.cardDe = () => ({ id: 'v', produce: 'video' }) as unknown as Card
  const { id } = sesiones.create({
    cardId: 'v',
    title: 'x',
    model: 'codex:x',
    cwd: dir,
    encargo: { voz: { id: 'fish:abc' }, imagenes: 'gemini' }
  })
  sesiones.send(id, 'Un faro')
  const pedir = (await conHilo(t, (hilo) => sesiones.encargoDe(hilo))).abrirMcp(id)
  assert.deepEqual((await pedir({ voz: 'fish:abc' })).llego, ['abc'])

  sesiones.cambiarEncargo(id, { voz: { id: 'fish:nueva', nombre: 'La nueva' } })
  assert.deepEqual(sesiones.encargoDe(id), { voz: { id: 'fish:nueva', nombre: 'La nueva' }, imagenes: 'gemini' })
  const vieja = await pedir({ voz: 'fish:abc' })
  assert.match(vieja.texto, /^El usuario eligió la voz «La nueva» \(fish:nueva\) para este hilo/)
  assert.deepEqual(vieja.llego, [])
  for (const pide of [{}, { voz: 'fish:nueva' }]) assert.deepEqual((await pedir(pide)).llego, ['nueva'])
  assert.equal(enviados.length, 1, 'el agente no recibió nada por el cambio')
})
