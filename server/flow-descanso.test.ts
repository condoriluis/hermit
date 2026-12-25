import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { dentro, frase } from './flow/avisos.ts'
import { NoArranco, SinEmpezar } from './flow/pagina.ts'
import { flow } from './flow/index.ts'
import { guardar } from './disco.ts'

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

async function pedir(f: ReturnType<typeof flow>, metodo: string, ruta: string, datos?: unknown) {
  const req = Object.assign(Readable.from(datos === undefined ? [] : [Buffer.from(JSON.stringify(datos))]), {
    method: metodo,
    url: ruta,
    headers: {}
  }) as unknown as IncomingMessage
  const res = respuesta()
  assert.equal(await f.api(req, res, ruta.split('?')[0]), true)
  return res
}

/** Pide una imagen que siempre falla con `error`, espera a que la cuenta descansa y dice el motivo que quedó. */
async function motivoTrasFallo(app: string, error: Error) {
  const f = flow(app, {
    cuenta: () => 'yo@gmail.com',
    enEdge: async () => {
      throw error
    },
    abrirEnEdge: async () => {}
  })
  const creado = await pedir(f, 'POST', '/api/flow/generar', {
    tipo: 'imagen',
    prompt: 'un perezoso',
    salida: join(app, 'x.jpg')
  })
  const trabajo = await pedir(f, 'GET', `/api/flow/trabajos/${creado.cuerpo.id}?esperar=45`)
  assert.equal(trabajo.cuerpo.estado, 'esperando')
  const estado = await pedir(f, 'GET', '/api/flow')
  return estado.cuerpo.cuentas[0]?.descansa?.motivo as string
}

test('un fallo antes de enviar el pedido no es una frenada: la cuenta descansa como navegador', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  // Como «Flow no tomó la referencia»: la página falló, no hay evidencia de que Google frene la cuenta.
  const motivo = await motivoTrasFallo(
    app,
    new SinEmpezar('Flow no preparó el pedido (Flow no tomó la referencia ref-1.jpg).')
  )
  assert.equal(motivo, 'navegador')
})

test('el pedido que llegó a Flow y no arrancó sí es una frenada', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const motivo = await motivoTrasFallo(app, new NoArranco('Flow no empezó a generar.'))
  assert.equal(motivo, 'frenada')
})

test('el aviso de freno de la propia Flow sigue siendo frenada', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const motivo = await motivoTrasFallo(app, new SinEmpezar('Flow la frenó por actividad inusual'))
  assert.equal(motivo, 'frenada')
})

test('lo que dijo Flow de una cuenta se guarda con su clave y se enseña en el idioma de ahora', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  t.after(() => ponerIdioma('es-419'))
  const f = flow(app, {
    cuenta: () => 'yo@gmail.com',
    enEdge: async () => {
      throw new SinEmpezar(frase('noPreparo', dentro(new Error('locator.click: Timeout')), ': Too bad'))
    },
    abrirEnEdge: async () => {}
  })
  ponerIdioma('en')
  const pedido = { tipo: 'imagen', prompt: 'un perezoso', salida: join(app, 'x.jpg') }
  const { cuerpo } = await pedir(f, 'POST', '/api/flow/generar', pedido)
  // Al agente, en español, también la hora.
  const { aviso } = (await pedir(f, 'GET', `/api/flow/trabajos/${cuerpo.id}?esperar=5`)).cuerpo
  assert.match(aviso, /^yo@gmail\.com: Flow no preparó el pedido \(locator\.click: Timeout\): Too bad\. Ninguna cuenta/)
  assert.match(aviso, /desde las \d\d:\d\d [ap]\.\s?m\.\. No se gastó nada\.$/)
  const dicho = async () => (await pedir(f, 'GET', '/api/flow')).cuerpo.cuentas[0].descansa.dicho
  assert.equal(await dicho(), 'Flow didn’t set up the request (locator.click: Timeout): Too bad.')
  ponerIdioma('es-419')
  assert.equal(await dicho(), 'Flow no preparó el pedido (locator.click: Timeout): Too bad.')
})

test('un descanso guardado antes, sin clave, se enseña como se guardó', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  t.after(() => ponerIdioma('es-419'))
  mkdirSync(join(app, 'data', 'flow'), { recursive: true })
  const descansa = { hasta: Date.now() + 60_000, motivo: 'navegador', dicho: 'Flow no envió el prompt (x).' }
  guardar(
    join(app, 'data', 'flow', 'ajustes.json'),
    JSON.stringify({ descansos: { 'yo@gmail.com': descansa }, erroresLeer: { 'yo@gmail.com': { motivo: 'flow' } } })
  )
  const f = flow(app, { cuenta: () => 'yo@gmail.com', enEdge: async () => assert.fail(), abrirEnEdge: async () => {} })
  ponerIdioma('en')
  assert.deepEqual((await pedir(f, 'GET', '/api/flow')).cuerpo.cuentas[0].descansa, descansa)
})
