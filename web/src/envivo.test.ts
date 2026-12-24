import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import type { VivoSegmento } from '../../shared/types'
import { pedirCara, ponerTexto, sinTexto } from './envivo.ts'

const fetchReal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchReal
})

const seg = (i: number, text = `frase ${i}`): VivoSegmento => ({ start: i * 4, end: i * 4 + 4, text })

test('lo que llega se añade, o corrige lo último, sin tocar las frases de antes', () => {
  const antes = [seg(0), seg(1), seg(2)]
  assert.deepEqual(ponerTexto(antes, { desde: 3, segmentos: [seg(3)] }), [seg(0), seg(1), seg(2), seg(3)])
  const corregida = ponerTexto(antes, { desde: 1, segmentos: [seg(1, 'otra'), seg(2, 'más'), seg(3)] })
  assert.deepEqual(corregida, [seg(0), seg(1, 'otra'), seg(2, 'más'), seg(3)])
  assert.equal(corregida[0], antes[0])
  assert.deepEqual(ponerTexto(antes, { desde: 1, segmentos: [seg(1, 'otra')] }), [seg(0), seg(1, 'otra')])
})

test('con un hueco se queda la misma lista, que no se vuelve a dibujar', () => {
  const antes = [seg(0)]
  assert.equal(ponerTexto(antes, { desde: 5, segmentos: [seg(5)] }), antes)
})

test('sin frases, dice por qué según el estado del live', () => {
  const de = (estado: 'conectando' | 'en-vivo' | 'terminado' | 'error', voz: boolean, vozPendientes?: number) =>
    sinTexto({ estado, voz, vozPendientes })
  assert.deepEqual(sinTexto(null), { cargando: false, nota: 'La transcripción del directo aparece aquí.' })
  for (const espera of [de('conectando', false), de('en-vivo', true), de('en-vivo', true, 2)]) {
    assert.equal(espera.cargando, true)
    assert.match(espera.nota, /^La primera frase tarda/)
  }
  assert.match(de('en-vivo', true, 3).nota, /con 3 trozos de retraso/)
  assert.deepEqual(de('terminado', true), { cargando: false, nota: 'El live terminó sin frases transcritas.' })
  for (const mudo of [de('en-vivo', false), de('error', true)]) {
    assert.equal(mudo.cargando, false)
    assert.match(mudo.nota, /no trae voz/)
  }
})

test('la cara se pide de una en una: con un pedido en camino no sale otro', async () => {
  const urls: string[] = []
  let contestar = (_: Response) => {}
  globalThis.fetch = ((url: string) => {
    urls.push(url)
    return new Promise<Response>((ok) => (contestar = ok))
  }) as typeof fetch
  const primero = pedirCara('vertical')
  assert.equal(await pedirCara('horizontal'), undefined)
  assert.deepEqual(urls, ['/api/en-vivo/cara?formato=vertical'])
  contestar(Response.json({ x: 0.9, y: 0.2 }))
  assert.deepEqual(await primero, { x: 0.9, y: 0.2 })
  const segundo = pedirCara('horizontal')
  assert.equal(urls.length, 2, 'al contestar, vuelve a pedir')
  contestar(Response.json({ x: 0.3 }))
  assert.deepEqual(await segundo, { x: 0.3, y: 0.5 })
})

test('sin respuesta o con una mala, la cara no lanza ni reintenta, y el turno siguiente vuelve a pedir', async () => {
  let pedidos = 0
  for (const mala of [
    () => Promise.reject(new TypeError('Failed to fetch')),
    async () => Response.json({ error: 'x' }, { status: 500 }),
    async () => new Response('<html>'),
    async () => Response.json(null),
    async () => Response.json({})
  ]) {
    globalThis.fetch = (() => {
      pedidos++
      return mala()
    }) as typeof fetch
    assert.equal(await pedirCara('vertical'), undefined)
  }
  assert.equal(pedidos, 5)
})
