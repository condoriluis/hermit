import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, type TestContext, test } from 'node:test'
import { setTimeout as esperar } from 'node:timers/promises'
import { COSTO_VIDEO } from '../shared/flow.ts'
import { ponerIdioma } from '../shared/idioma.ts'
import { en as enWeb } from '../web/src/textos/flow/en.ts'
import { es as esWeb } from '../web/src/textos/flow/es.ts'
import { dentro, type Frase, frase, hora } from './flow/avisos.ts'
import { flow } from './flow/index.ts'
import { PasaTope, SinEmpezar } from './flow/pagina.ts'
import { enIdioma } from './textos/index.ts'

afterEach(() => ponerIdioma('es-419'))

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
  assert.equal(await f.api(req, res, ruta), true)
  return res
}

test('Flow no genera un video sin permiso y el rechazo no gasta', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const f = flow(app, {
    cuenta: () => 'yo@gmail.com',
    enEdge: async () => {
      throw new Error('no debería abrir Edge sin permiso')
    },
    abrirEnEdge: async () => {}
  })
  const salida = join(app, 'clip.mp4')
  const creado = await pedir(f, 'POST', '/api/flow/generar', {
    tipo: 'video',
    prompt: 'un perezoso',
    salida,
    hilo: 'h1'
  })
  assert.equal(creado.status, 200)
  assert.equal(creado.cuerpo.estado, 'en-fila')
  assert.equal(creado.cuerpo.permiso, 'pendiente')
  assert.equal(creado.cuerpo.hilo, 'h1')
  const estado = await pedir(f, 'GET', '/api/flow')
  assert.equal(estado.cuerpo.pendientes.length, 1)
  assert.equal(estado.cuerpo.pendientes[0].id, creado.cuerpo.id)
  assert.equal(estado.cuerpo.enFila, 0)
  const rechazo = await pedir(f, 'POST', `/api/flow/permisos/${creado.cuerpo.id}`, { permitir: false })
  assert.equal(rechazo.status, 200)
  assert.equal(rechazo.cuerpo.pendientes.length, 0)
  const trabajo = await pedir(f, 'GET', `/api/flow/trabajos/${creado.cuerpo.id}`)
  assert.equal(trabajo.cuerpo.estado, 'error')
  assert.match(trabajo.cuerpo.error, /no autorizó/)
})

test('El permiso de todos los clips del hilo deja pasar el siguiente sin preguntar', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const f = flow(app, {
    cuenta: () => 'yo@gmail.com',
    enEdge: async () => {
      throw new Error('sin navegador en la prueba')
    },
    abrirEnEdge: async () => {}
  })
  const uno = await pedir(f, 'POST', '/api/flow/generar', {
    tipo: 'video',
    prompt: 'uno',
    salida: join(app, 'uno.mp4'),
    hilo: 'h2'
  })
  assert.equal(uno.cuerpo.permiso, 'pendiente')
  const permiso = await pedir(f, 'POST', `/api/flow/permisos/${uno.cuerpo.id}`, { permitir: true, todos: true })
  assert.equal(permiso.status, 200)
  assert.equal(permiso.cuerpo.pendientes.length, 0)
  const dos = await pedir(f, 'POST', '/api/flow/generar', {
    tipo: 'video',
    prompt: 'dos',
    salida: join(app, 'dos.mp4'),
    hilo: 'h2'
  })
  assert.notEqual(dos.cuerpo.permiso, 'pendiente')
  assert.equal((await pedir(f, 'GET', '/api/flow')).cuerpo.pendientes.length, 0)
})

test('un video que pasa del tope lo lee el agente en español y se puede decir en inglés con los mismos créditos', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const f = flow(app, {
    cuenta: () => 'yo@gmail.com',
    enEdge: async () => {
      throw new Error('no debería abrir Edge')
    },
    abrirEnEdge: async () => {}
  })
  ponerIdioma('en')
  const { cuerpo } = await pedir(f, 'POST', '/api/flow/generar', {
    tipo: 'video',
    prompt: 'un perezoso',
    modelo: 'Omni 1.2 Flash',
    salida: join(app, 'clip.mp4'),
    tope: 10
  })
  assert.equal(cuerpo.estado, 'error')
  assert.match(cuerpo.error, /^Omni 1\.2 Flash 720p cuesta 24 créditos y el tope es 10: no se pidió nada\./)
  assert.equal(cuerpo.clave, 'flow.modeloPasaTope')
  assert.match(enIdioma(cuerpo.error, cuerpo), /^Omni 1\.2 Flash 720p costs 24 credits and the limit is 10,/)
})

/** Cómo acaba una imagen del estudio si la cuenta falla con `error`: el pedido leído con la app en inglés y en español. */
async function imagenQueFalla(t: TestContext, error: Error) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const f = flow(app, {
    cuenta: () => 'yo@gmail.com',
    enEdge: async () => {
      throw error
    },
    abrirEnEdge: async () => {}
  })
  ponerIdioma('en')
  await pedir(f, 'POST', '/api/flow/estudio', {
    prompt: 'un perezoso',
    estilo: 'libre',
    modelo: 'Nano Banana 2.1',
    formato: '1:1'
  })
  const leer = async () => (await pedir(f, 'GET', '/api/flow/estudio')).cuerpo.pedidos[0]
  let enIngles = await leer()
  for (let i = 0; i < 100 && !enIngles?.error; i++) {
    await esperar(50)
    enIngles = await leer()
  }
  ponerIdioma('es-419')
  const enEspanol = await leer()
  ponerIdioma('en')
  return { enIngles, enEspanol, cuenta: (await pedir(f, 'GET', '/api/flow')).cuerpo.cuentas[0] }
}

/** El pedido lleva la clave y los datos del trabajo de Flow, y su error se dice en el idioma con que se lee. */
function diceLoDeFlow({ enIngles, enEspanol }: Awaited<ReturnType<typeof imagenQueFalla>>, suya: Frase) {
  for (const pedido of [enIngles, enEspanol]) {
    assert.equal(pedido.clave, suya.clave)
    assert.deepEqual(pedido.datos, suya.datos)
  }
  assert.equal(enIngles.error, enIdioma(suya.texto, suya))
  assert.notEqual(enIngles.error, suya.texto)
  assert.equal(enEspanol.error, suya.texto)
}

test('una imagen que pasa del tope se dice en inglés con los mismos créditos y no descansa la cuenta', async (t) => {
  const caro = new PasaTope(frase('noPreparo', dentro(new PasaTope(frase('cuestaMas', 12, 0))), ''))
  const pedido = await imagenQueFalla(t, caro)
  diceLoDeFlow(pedido, frase('pasaTope', dentro(caro)))
  assert.match(pedido.enEspanol.error, /12 créditos y el tope es 0/)
  assert.match(
    pedido.enIngles.error,
    /^Flow didn’t set up the request \(It costs 12 credits and the limit is 0\. Nothing/
  )
  assert.equal(pedido.cuenta.descansa, undefined)
})

test('una imagen que Google frena guarda en sus datos el momento en que se puede volver a pedir', async (t) => {
  const pedido = await imagenQueFalla(t, new SinEmpezar('unusual activity'))
  const { hasta } = pedido.cuenta.descansa
  diceLoDeFlow(pedido, frase('frenada', hasta))
  assert.equal(pedido.enIngles.clave, 'flow.frenada')
  assert.deepEqual(pedido.enIngles.datos, [hasta])
  assert.ok(pedido.enIngles.error.includes(hora(hasta, 'en')))
})

test('con la app en inglés, lo que está mal en un pedido se le sigue diciendo al agente en español', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-flow-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const f = flow(app, { cuenta: () => null, enEdge: async () => assert.fail(), abrirEnEdge: async () => {} })
  ponerIdioma('en')
  const pedido = { tipo: 'imagen', prompt: 'un perezoso', salida: join(app, 'x.jpg') }
  const agente = await pedir(f, 'POST', '/api/flow/generar', pedido)
  assert.equal(agente.status, 409)
  assert.match(agente.cuerpo.error, /^No hay cuenta de Google conectada/)
  // Lo que pide la persona desde Opciones, en el suyo.
  const persona = await pedir(f, 'POST', '/api/flow/abrir', {})
  assert.equal(persona.status, 409)
  assert.equal(persona.cuerpo.clave, 'flow.sinCuenta')
  assert.match(persona.cuerpo.error, /^No Google account is connected/)
})

test('el aviso del permiso dice el mismo costo en los dos idiomas', () => {
  const cifras = (texto: string) => texto.match(/\d+/g)
  for (const creditos of Object.values(COSTO_VIDEO)) {
    assert.deepEqual(cifras(enWeb.permisoTexto(creditos)), cifras(esWeb.permisoTexto(creditos)))
    assert.ok(enWeb.permisoTexto(creditos).includes(`${creditos} credits`))
  }
  assert.deepEqual(cifras(enWeb.permisoTodos(200)), cifras(esWeb.permisoTodos(200)))
})
