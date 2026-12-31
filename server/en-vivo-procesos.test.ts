import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { latenciaBordeMs } from './en-vivo/procesos.ts'

const HLS = 'https://ejemplo.test/directo.m3u8'
const AHORA = Date.parse('2026-01-01T00:00:20.000Z')

afterEach(() => mock.restoreAll())

/** Un `fetch` de mentira que contesta siempre lo mismo: ninguna prueba sale a la red. */
const conFetch = (responder: () => Response) => mock.method(globalThis, 'fetch', async () => responder())

test('latenciaBordeMs: con EXT-X-PROGRAM-DATE-TIME, la edad del final del último segmento', async () => {
  mock.method(Date, 'now', () => AHORA)
  const pedido = conFetch(
    () =>
      new Response(
        [
          '#EXTM3U',
          '#EXT-X-TARGETDURATION:9',
          '#EXT-X-PROGRAM-DATE-TIME:2026-01-01T00:00:08.000Z',
          '#EXTINF:4.0,',
          'seg-1.ts',
          '#EXT-X-PROGRAM-DATE-TIME:2026-01-01T00:00:12.000Z',
          '#EXTINF:4.5,',
          'seg-2.ts'
        ].join('\n')
      )
  )
  const headers = { Referer: 'https://ejemplo.test/' }
  // El último segmento acaba en el segundo 16,5 y son las 20: 3,5 s de cola.
  assert.equal(await latenciaBordeMs(HLS, headers), 3500)
  const [url, opciones] = pedido.mock.calls[0].arguments as unknown as [string, RequestInit]
  assert.equal(url, HLS)
  assert.deepEqual(opciones.headers, headers)
})

test('latenciaBordeMs: sin hora de programa se estima con el target-duration', async () => {
  conFetch(() => new Response('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\nseg-1.ts\n'))
  assert.equal(await latenciaBordeMs(HLS), 6000)
})

test('latenciaBordeMs: si la petición falla, 0', async () => {
  const pedido = conFetch(() => new Response('#EXT-X-TARGETDURATION:6', { status: 403 }))
  assert.equal(await latenciaBordeMs(HLS), 0)
  pedido.mock.mockImplementation(async () => {
    throw new Error('sin red')
  })
  assert.equal(await latenciaBordeMs(HLS), 0)
  assert.equal(pedido.mock.callCount(), 2)
})

test('latenciaBordeMs: una URL que no es m3u8 da 0 sin pedir nada', async () => {
  const pedido = conFetch(() => new Response('#EXT-X-TARGETDURATION:6'))
  assert.equal(await latenciaBordeMs('https://ejemplo.test/directo.flv'), 0)
  assert.equal(await latenciaBordeMs(undefined), 0)
  assert.equal(pedido.mock.callCount(), 0)
})
