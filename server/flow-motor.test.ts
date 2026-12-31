import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { flow } from './flow/index.ts'

interface Respuesta {
  status: number
  cuerpo: any
}

function respuesta() {
  const r = {
    status: 0,
    cuerpo: undefined as any,
    writeHead(status: number) {
      r.status = status
    },
    end(cuerpo: string) {
      r.cuerpo = JSON.parse(cuerpo)
    }
  }
  return r as unknown as ServerResponse & Respuesta
}

async function pedir(f: ReturnType<typeof flow>, ruta: string, datos: unknown) {
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(datos))]), {
    method: 'POST',
    url: ruta,
    headers: {}
  }) as unknown as IncomingMessage
  const res = respuesta()
  assert.equal(await f.api(req, res, ruta), true)
  return res
}

/** Sin cuentas: lo que llega a generar no se va a Google, y el fallo de cuenta es la señal de que el motor pasó. */
function sinCuentas(app: string) {
  return flow(app, { cuenta: () => '', enEdge: async <T>() => undefined as T, abrirEnEdge: async () => {} })
}

test('`motor: "flow"` es el Flow de siempre, no un error', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const f = sinCuentas(app)
  const r = await pedir(f, '/api/flow/generar', {
    tipo: 'imagen',
    motor: 'flow',
    prompt: 'un perezoso',
    salida: join(app, 'x.jpg')
  })
  assert.equal(r.status, 409)
  assert.match(r.cuerpo.error, /cuenta de Google/)
})

test('`motor: "gemini"` en una imagen pasa la validación y va a Gemini', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const f = sinCuentas(app)
  const r = await pedir(f, '/api/flow/generar', {
    tipo: 'imagen',
    motor: 'gemini',
    prompt: 'un perezoso',
    salida: join(app, 'x.jpg')
  })
  assert.equal(r.status, 409)
  assert.match(r.cuerpo.error, /cuenta de Google/)
})

test('`motor: "gemini"` en un video se rechaza con el motivo correcto', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const f = sinCuentas(app)
  const r = await pedir(f, '/api/flow/generar', {
    tipo: 'video',
    motor: 'gemini',
    prompt: 'un perezoso',
    salida: join(app, 'x.mp4')
  })
  assert.equal(r.status, 400)
  assert.equal(r.cuerpo.error, 'El motor `gemini` es solo para imágenes.')
})

test('un motor que no existe se rechaza diciendo cuáles hay', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const f = sinCuentas(app)
  const r = await pedir(f, '/api/flow/generar', {
    tipo: 'imagen',
    motor: 'otro',
    prompt: 'un perezoso',
    salida: join(app, 'x.jpg')
  })
  assert.equal(r.status, 400)
  assert.equal(r.cuerpo.error, 'El motor es `flow` o `gemini`.')
})

test('`motor: "flow"` en un video sigue siendo Flow', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const f = sinCuentas(app)
  const r = await pedir(f, '/api/flow/generar', {
    tipo: 'video',
    motor: 'flow',
    prompt: 'un perezoso',
    salida: join(app, 'x.mp4')
  })
  assert.equal(r.status, 409)
  assert.match(r.cuerpo.error, /cuenta de Google/)
})
