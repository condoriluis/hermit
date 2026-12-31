import assert from 'node:assert/strict'
import test from 'node:test'
import { type Env, Rechazo } from './comun.ts'
import { enlacePaypal, paypal, webhookPaypal } from './paypal.ts'

test('una llamada a PayPal pide el acceso una vez, va al sandbox en prueba y un error sale como Rechazo', async (t) => {
  const llamadas: { url: string; init?: RequestInit }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    llamadas.push({ url: String(url), init })
    if (String(url).endsWith('/v1/oauth2/token')) return Response.json({ access_token: 'acceso', expires_in: 3600 })
    if (String(url).endsWith('/mal')) return Response.json({ name: 'MAL', message: 'No vale' }, { status: 422 })
    return Response.json({ id: 'P-1' })
  })
  t.mock.method(console, 'error', () => {})
  const env = { PAYPAL_MODO: 'prueba', PAYPAL_CLIENT_ID: 'id', PAYPAL_SECRET: 'secreto' } as Env

  assert.deepEqual(await paypal(env, 'GET', '/v1/algo'), { id: 'P-1' })
  assert.deepEqual(await paypal(env, 'POST', '/v1/otro', { a: 1 }), { id: 'P-1' })
  await assert.rejects(paypal(env, 'POST', '/mal', {}), (e) => e instanceof Rechazo && e.status === 422)

  assert.deepEqual(
    llamadas.map((l) => l.url),
    [
      'https://api-m.sandbox.paypal.com/v1/oauth2/token',
      'https://api-m.sandbox.paypal.com/v1/algo',
      'https://api-m.sandbox.paypal.com/v1/otro',
      'https://api-m.sandbox.paypal.com/mal'
    ]
  )
  const cabeceras = llamadas[2]?.init?.headers as Record<string, string>
  assert.equal(cabeceras.authorization, 'Bearer acceso')
  assert.equal(llamadas[2]?.init?.body, '{"a":1}')
})

test('el enlace adonde va el cliente sale de los links de PayPal; sin él, un 502', () => {
  const links = [
    { rel: 'self', href: 'https://paypal.prueba/self' },
    { rel: 'approve', href: 'https://paypal.prueba/aprobar' }
  ]
  assert.equal(enlacePaypal(links, 'approve'), 'https://paypal.prueba/aprobar')
  assert.throws(
    () => enlacePaypal(links, 'payer-action'),
    (e) => e instanceof Rechazo && e.status === 502 && e.message === 'PayPal no dio el enlace payer-action'
  )
})

test('un aviso de PayPal sin la firma que PayPal confirma se rechaza con 401, sin leer nada', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  const ctx = { waitUntil() {} } as unknown as ExecutionContext
  const aviso = new Request('https://licencias.prueba/webhook/paypal', { method: 'POST', body: '{}' })
  const r = await webhookPaypal(aviso, { PAYPAL_MODO: 'prueba' } as Env, ctx)
  assert.equal(r.status, 401)
  assert.equal(await r.text(), 'Firma inválida')
  assert.equal(fetch.mock.callCount(), 0)
})
