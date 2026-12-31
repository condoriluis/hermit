import assert from 'node:assert/strict'
import proceso, { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { equipoDeEstaComputadora, licencia } from './licencia.ts'

test('saber qué computadora es no detiene el arranque, y quien lo necesita espera a saberlo', async (t) => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-licencia-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const lanzar = t.mock.method(proceso, 'execFileSync')
  syncBuiltinESMExports()
  const l = licencia(app)
  assert.equal(lanzar.mock.callCount(), 0, 'preguntarle al sistema no va en este hilo')
  // Sin clave no hay credencial, y la respuesta llega cuando ya se sabe el equipo.
  assert.equal(await l.credencial(), undefined)
})

test('en Windows, el equipo sigue saliendo del MachineGuid: si cambia, ninguna licencia vale', {
  skip: process.platform !== 'win32'
}, async () => {
  const salida = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], {
    encoding: 'utf8',
    windowsHide: true
  })
  const guid = /MachineGuid\s+REG_SZ\s+(\S+)/.exec(salida)![1]
  assert.equal(
    await equipoDeEstaComputadora(),
    createHash('sha256').update(`hermit:${guid}`).digest('hex').slice(0, 32)
  )
})

/** La licencia de una carpeta de prueba, con un cobro de mentira: nada sale a internet. */
function conCobro(t: test.TestContext, contesta: () => Response | Promise<Response>, clave?: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-licencia-'))
  t.after(() => (ponerIdioma('es-419'), rmSync(app, { recursive: true, force: true })))
  if (clave) {
    mkdirSync(join(app, 'data'))
    writeFileSync(join(app, 'data', 'licencia.json'), JSON.stringify({ clave }))
  }
  const idiomas: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, o: { headers: Record<string, string> }) => {
    idiomas.push(o.headers['x-hermit-idioma'])
    return contesta()
  })
  const l = licencia(app)
  const pedir = async (metodo: string, ruta: string) => {
    let codigo = 0
    let cuerpo = ''
    const res = { writeHead: (c: number) => (codigo = c), end: (c: string) => (cuerpo = c) }
    const req = { method: metodo, headers: {} } as IncomingMessage
    await l.api(req, res as unknown as ServerResponse, new URL(ruta, 'http://x'))
    return { codigo, ...JSON.parse(cuerpo) }
  }
  return { idiomas, pedir }
}

test('al cobro se le dice el idioma, y su error pasa con su clave y sus datos', async (t) => {
  const suyo = { error: 'Too many attempts.', clave: 'licencias.intentos', datos: [3] }
  const { idiomas, pedir } = conCobro(t, () => Response.json(suyo, { status: 429 }), 'HERMIT-1')
  await pedir('GET', '/api/licencia?fresco')
  assert.ok(idiomas.length && idiomas.every((i) => i === 'es-419'))
  idiomas.length = 0
  ponerIdioma('en')
  assert.deepEqual(await pedir('POST', '/api/licencia/cancelar'), { codigo: 429, ...suyo })
  assert.deepEqual(idiomas, ['en'])
  // En el estado, `clave` sigue siendo la de la persona: la del error no la pisa.
  const estado = await pedir('GET', '/api/licencia?fresco')
  assert.equal(estado.clave, 'HERMIT-1')
  assert.equal(estado.error, 'Too many attempts.')
})

test('un cobro de antes, que contesta en español y sin clave, se lee igual', async (t) => {
  const { pedir } = conCobro(t, () => Response.json({ error: 'Esa clave no existe.' }, { status: 400 }), 'HERMIT-1')
  ponerIdioma('en')
  assert.deepEqual(await pedir('POST', '/api/licencia/cancelar'), { codigo: 400, error: 'Esa clave no existe.' })
})

test('sin conexión con el cobro se dice en el idioma de ahora, también lo que ya se había dicho', async (t) => {
  const { pedir } = conCobro(t, () => Promise.reject(new TypeError('fetch failed')), 'HERMIT-1')
  const es = 'No hay conexión con el cobro de Hermit. Revisa tu internet e intenta otra vez.'
  assert.equal((await pedir('GET', '/api/licencia?fresco')).error, es)
  ponerIdioma('en')
  const en = 'Couldn’t connect to Hermit’s billing service. Check your internet connection and try again.'
  assert.equal((await pedir('GET', '/api/licencia')).error, en)
  assert.deepEqual(await pedir('POST', '/api/licencia/cancelar'), {
    codigo: 502,
    error: en,
    clave: 'opciones.sinConexion'
  })
})
