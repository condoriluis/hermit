import assert from 'node:assert/strict'
import test from 'node:test'
import type { Env } from './comun.ts'
import { apoya, CLAVE, EQUIPO, letras, licencia, suscribir } from './licencias.ts'

test('letras da letras y números que no se confunden, y una clave con ellas cumple CLAVE', () => {
  const l = letras(16)
  assert.match(l, /^[2-9A-HJ-NP-Z]{16}$/)
  assert.match(`HERMIT-${l.match(/.{4}/g)?.join('-')}`, CLAVE)
  assert.doesNotMatch('HERMIT-0000-1111-IIII-OOOO', CLAVE)
  assert.match('equipo-de-prueba', EQUIPO)
  assert.doesNotMatch('corto', EQUIPO)
})

test('apoya solo con clave y computadora válidas, y con un apoyo vigente en esa computadora', async () => {
  const consultas: unknown[][] = []
  const env = (fila: unknown) =>
    ({
      DB: {
        prepare: () => ({
          bind: (...valores: unknown[]) => {
            consultas.push(valores)
            return { first: async () => fila }
          }
        })
      }
    }) as unknown as Env
  const clave = 'HERMIT-AAAA-BBBB-CCCC-DDDD'
  const pedido = (h: Record<string, string>) => new Request('https://x/', { headers: h })
  const conTodo = pedido({ 'x-hermit-clave': clave.toLowerCase(), 'x-hermit-equipo': 'equipo-de-prueba' })
  assert.equal(await apoya(pedido({}), env({ estado: 'authorized', pagado_hasta: null })), false)
  assert.equal(
    await apoya(pedido({ 'x-hermit-clave': clave }), env({ estado: 'authorized', pagado_hasta: null })),
    false
  )
  assert.equal(consultas.length, 0)
  assert.equal(await apoya(conTodo, env({ estado: 'authorized', pagado_hasta: null })), true)
  assert.deepEqual(consultas[0], [clave, 'equipo-de-prueba'])
  assert.equal(await apoya(conTodo, env({ estado: 'cancelled', pagado_hasta: '2000-01-01T00:00:00Z' })), false)
  assert.equal(await apoya(conTodo, env(null)), false)
})

test('suscribir y licencia rechazan lo que falta antes de tocar la base o PayPal', async () => {
  // Sin base: si alguna llegara a consultarla, fallaría con otro error.
  const env = {} as Env
  await assert.rejects(suscribir(env, { email: 'no-es-correo' }, 'ip:prueba'), {
    status: 400,
    message: 'Escribe un correo válido.'
  })
  await assert.rejects(suscribir(env, { email: 'a@correo.prueba', plan: 'anual' }, 'ip:prueba'), {
    status: 400,
    message: 'Para suscribirte, acepta el cobro automático y los términos.'
  })
  await assert.rejects(
    suscribir(env, { email: 'a@correo.prueba', plan: 'gratis', equipo: 'equipo-de-prueba' }, 'ip:prueba'),
    { status: 400, message: 'Para unirte, acepta los términos.' }
  )
  await assert.rejects(licencia(env, { clave: 'HERMIT-AAAA-BBBB-CCCC-DDDD' }), {
    status: 400,
    message: 'Falta el identificador de esta computadora.'
  })
})
