import assert from 'node:assert/strict'
import test from 'node:test'
import type { Env } from './comun.ts'
import { servir } from './descargas.ts'

/** Un R2 de mentira con un archivo de 10 bytes: da el pedazo que se le pide. */
const env = {
  DESCARGAS: {
    get: async (_archivo: string, op?: { range?: { offset: number; length: number } }) => {
      const datos = new TextEncoder().encode('0123456789')
      const r = op?.range
      return { body: r ? datos.slice(r.offset, r.offset + r.length) : datos, httpEtag: '"e"' }
    }
  }
} as unknown as Env

test('servir da el archivo entero, el pedazo de Range con 206, o solo las cabeceras con HEAD', async () => {
  const entero = await servir(new Request('https://x/'), env, 'a.exe', 10, { 'cache-control': 'no-store' })
  assert.equal(entero.status, 200)
  assert.equal(entero.headers.get('content-length'), '10')
  assert.equal(entero.headers.get('cache-control'), 'no-store')
  assert.equal(entero.headers.get('etag'), '"e"')
  assert.equal(await entero.text(), '0123456789')

  const pedazo = await servir(new Request('https://x/', { headers: { range: 'bytes=2-4' } }), env, 'a.exe', 10, {})
  assert.equal(pedazo.status, 206)
  assert.equal(pedazo.headers.get('content-range'), 'bytes 2-4/10')
  assert.equal(pedazo.headers.get('content-length'), '3')
  assert.equal(await pedazo.text(), '234')

  const cabeza = await servir(new Request('https://x/', { method: 'HEAD' }), env, 'a.exe', 10, {})
  assert.equal(cabeza.status, 200)
  assert.equal(cabeza.headers.get('accept-ranges'), 'bytes')
  assert.equal(cabeza.body, null)
})
