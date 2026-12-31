import assert from 'node:assert/strict'
import test from 'node:test'
import { cuerpo, delCreador, type Env, iguales, json, Rechazo } from './comun.ts'

test('json responde con su estado, en JSON y con las cabeceras de más', async () => {
  const r = json({ ok: true }, 201, { 'cache-control': 'no-store' })
  assert.equal(r.status, 201)
  assert.equal(r.headers.get('content-type'), 'application/json; charset=utf-8')
  assert.equal(r.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await r.json(), { ok: true })
})

test('iguales compara textos enteros, también de largo distinto', () => {
  assert.equal(iguales('Bearer abc', 'Bearer abc'), true)
  assert.equal(iguales('Bearer abc', 'Bearer abd'), false)
  assert.equal(iguales('Bearer ab', 'Bearer abc'), false)
  assert.equal(iguales('', ''), true)
})

test('un cuerpo que no es un objeto JSON se rechaza con 400', async () => {
  const pedido = (texto: string) => new Request('https://x/', { method: 'POST', body: texto })
  assert.deepEqual(await cuerpo(pedido('{"a":1}')), { a: 1 })
  for (const malo of ['no es json', '3', 'null']) {
    await assert.rejects(cuerpo(pedido(malo)), (e) => e instanceof Rechazo && e.status === 400)
  }
})

test('solo la llave de publicar, en Authorization, es del creador', () => {
  const env = { PUBLICAR: 'secreta' } as Env
  const con = (cabecera?: string) => new Request('https://x/', { headers: cabecera ? { authorization: cabecera } : {} })
  assert.equal(delCreador(con('Bearer secreta'), env), true)
  assert.equal(delCreador(con('Bearer otra'), env), false)
  assert.equal(delCreador(con(), env), false)
  // Sin llave configurada, nadie lo es.
  assert.equal(delCreador(con('Bearer '), {} as Env), false)
})
