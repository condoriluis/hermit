import assert from 'node:assert/strict'
import test from 'node:test'
import type { Env } from './comun.ts'
import { atender, PUBLICAS } from './rutas.ts'

/** Sin base ni llaves: lo que se prueba aquí responde antes de tocarlas. */
const env = {} as Env
const ctx = { waitUntil() {} } as unknown as ExecutionContext
const pedir = (ruta: string, init?: RequestInit) => {
  const req = new Request(`https://licencias.prueba${ruta}`, init)
  return atender(req, env, ctx, new URL(req.url))
}

test('una ruta que no existe da 404, y un cuerpo que no es JSON, 400 con su mensaje', async () => {
  const nada = await pedir('/nada')
  assert.equal(nada.status, 404)
  assert.deepEqual(await nada.json(), { error: 'No existe' })
  const roto = await pedir('/suscribir', { method: 'POST', body: 'no es json' })
  assert.equal(roto.status, 400)
  assert.deepEqual(await roto.json(), { error: 'Petición inválida.' })
})

test('solo lo que llama la página desde el navegador es público', () => {
  for (const ruta of ['/precio', '/version', '/suscribir', '/suscripcion', '/paypal', '/creditos', '/mide'])
    assert.ok(PUBLICAS.has(ruta), ruta)
  for (const ruta of ['/licencia', '/cancelar', '/webhook/paypal', '/admin/apoyo', '/panel'])
    assert.ok(!PUBLICAS.has(ruta), ruta)
})
