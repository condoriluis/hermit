import assert from 'node:assert/strict'
import test, { afterEach, type TestContext } from 'node:test'
import type { VivoEstado, VivoSegmento } from '../../shared/types'
import { pedirCara, ponerTexto, seguirVivo, sinTexto } from './envivo.ts'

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

test('si lo que llega ya estaba, se queda la misma lista: tampoco se dibuja', () => {
  const antes = [seg(0), seg(1), seg(2)]
  assert.equal(ponerTexto(antes, { desde: 1, segmentos: [seg(1)] }), antes)
  assert.equal(ponerTexto(antes, { desde: 0, segmentos: [seg(0), seg(1), seg(2)] }), antes)
})

const frases = (desde: number, hasta: number, de = 'frase') =>
  Array.from({ length: hasta - desde }, (_, i) => seg(desde + i, `${de} ${desde + i}`))
const estado = (id: string, clips = 0) => ({ id, estado: 'en-vivo', voz: true, clips: Array(clips).fill({}) })
const live = (id: string, clips = 0) => estado(id, clips) as unknown as VivoEstado
const aviso = (desde: number, hasta = desde + 1, de?: string) => ({
  type: 'envivo-texto' as const,
  desde,
  segmentos: frases(desde, hasta, de)
})

/** Una página que sigue el live, con las lecturas del estado sin contestar hasta que el test quiera. */
function pagina(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const lecturas: { ok(r: Response): void; falla(e: Error): void }[] = []
  globalThis.fetch = ((url: string) => {
    assert.equal(url, '/api/en-vivo')
    return new Promise<Response>((ok, falla) => lecturas.push({ ok, falla }))
  }) as typeof fetch
  const p = {
    vivo: undefined as VivoEstado | null | undefined,
    texto: [] as VivoSegmento[],
    dibujos: 0,
    lecturas,
    async contestar(n: number, id: string | null, texto: VivoSegmento[] = []) {
      lecturas[n].ok(Response.json({ vivo: id && { ...estado(id), texto } }))
      await asentar()
    },
    async pasan(ms: number) {
      t.mock.timers.tick(ms)
      await asentar()
    }
  }
  const seguir = seguirVivo(
    (v) => (p.vivo = v),
    (texto) => {
      p.texto = texto
      p.dibujos++
    }
  )
  void seguir.leer()
  return Object.assign(p, { seguir })
}
const asentar = () => new Promise((ok) => setImmediate(ok))

test('un live con 600 frases abierto tarde sigue creciendo, sin volver a leer', async (t) => {
  const p = pagina(t)
  await p.contestar(0, 'a', frases(0, 600))
  p.seguir.texto(aviso(600))
  p.seguir.texto(aviso(601, 603))
  assert.deepEqual(p.texto, frases(0, 603))
  assert.equal(p.lecturas.length, 1)
  assert.equal(p.dibujos, 3)
  assert.equal(p.vivo && 'texto' in p.vivo, false)
})

test('diez avisos con un hueco leen el estado una vez, y no se pierde ni se repite ninguna frase', async (t) => {
  const p = pagina(t)
  await p.contestar(0, 'a', frases(0, 3))
  for (let i = 5; i < 15; i++) p.seguir.texto(aviso(i))
  assert.equal(p.lecturas.length, 2)
  // El servidor contestó cuando iba por la 8: las demás llegaron mientras se leía.
  await p.contestar(1, 'a', frases(0, 8))
  assert.deepEqual(p.texto, frases(0, 15))
  p.seguir.texto(aviso(15))
  assert.deepEqual(p.texto, frases(0, 16))
  assert.equal(p.lecturas.length, 2)
})

test('la frase que llega mientras se lee se ve ya; si lo leído la trae, no se repite ni se dibuja otra vez', async (t) => {
  const p = pagina(t)
  await p.contestar(0, 'a', frases(0, 3))
  void p.seguir.leer()
  p.seguir.texto(aviso(3))
  assert.deepEqual(p.texto, frases(0, 4))
  const antes = p.dibujos
  await p.contestar(1, 'a', frases(0, 4))
  assert.equal(p.dibujos, antes)
  // La respuesta también puede adelantarse a los avisos de lo que trae.
  void p.seguir.leer()
  await p.contestar(2, 'a', frases(0, 6))
  p.seguir.texto(aviso(4))
  p.seguir.texto(aviso(5))
  assert.deepEqual(p.texto, frases(0, 6))
  assert.equal(p.dibujos, antes + 1)
})

test('las frases que llegan antes de la primera respuesta no se pierden', async (t) => {
  const p = pagina(t)
  p.seguir.vivo(live('a'))
  p.seguir.texto(aviso(600))
  assert.equal(p.lecturas.length, 1, 'ya se está leyendo')
  await p.contestar(0, 'a', frases(0, 600))
  assert.deepEqual(p.texto, frases(0, 601))
})

test('al reconectar se lee otra vez, y la respuesta de la lectura anterior ya no cuenta', async (t) => {
  const p = pagina(t)
  void p.seguir.leer()
  await p.contestar(1, 'a', frases(0, 9))
  await p.contestar(0, 'a', frases(0, 4))
  assert.deepEqual(p.texto, frases(0, 9))
  // Una lectura vieja que falla tarde tampoco pide otra.
  void p.seguir.leer()
  void p.seguir.leer()
  await p.contestar(3, 'a', frases(0, 9))
  p.lecturas[2].falla(new TypeError('Failed to fetch'))
  await asentar()
  await p.pasan(60_000)
  assert.equal(p.lecturas.length, 4)
})

test('si el live se cerró sin conexión, al reconectar la página queda vacía', async (t) => {
  const p = pagina(t)
  await p.contestar(0, 'a', frases(0, 4))
  void p.seguir.leer()
  await p.contestar(1, null)
  assert.equal(p.vivo, null)
  assert.deepEqual(p.texto, [])
})

test('si el live se cierra y se abre otro mientras se lee, no se mezclan', async (t) => {
  const p = pagina(t)
  await p.contestar(0, 'a', frases(0, 4))
  void p.seguir.leer()
  p.seguir.texto(aviso(4))
  p.seguir.vivo(null)
  p.seguir.vivo(live('b'))
  p.seguir.texto(aviso(0, 2, 'otra'))
  await p.contestar(1, 'a', frases(0, 5))
  assert.equal(p.vivo?.id, 'b')
  assert.deepEqual(p.texto, frases(0, 2, 'otra'))
  await p.pasan(60_000)
  assert.equal(p.lecturas.length, 2, 'lo de «b» llegó entero por los avisos')
})

test('otro live que se abrió sin conexión reemplaza al de antes, con lo que llegó mientras se leía', async (t) => {
  const p = pagina(t)
  await p.contestar(0, 'a', frases(0, 4))
  void p.seguir.leer()
  p.seguir.vivo(live('b'))
  assert.deepEqual(p.texto, [])
  p.seguir.texto(aviso(7, 8, 'otra'))
  await p.contestar(1, 'b', frases(0, 7, 'otra'))
  assert.deepEqual(p.texto, frases(0, 8, 'otra'))
  // Y sin aviso del estado: solo lo dice la lectura.
  void p.seguir.leer()
  p.seguir.texto(aviso(2, 3, 'nueva'))
  await p.contestar(2, 'c', frases(0, 2, 'nueva'))
  assert.equal(p.vivo?.id, 'c')
  assert.deepEqual(p.texto, frases(0, 3, 'nueva'))
})

test('si los avisos dicen un live y la lectura otro, vale el de los avisos y se lee más tarde', async (t) => {
  const p = pagina(t)
  p.seguir.vivo(live('b'))
  p.seguir.texto(aviso(3, 4, 'otra'))
  await p.contestar(0, 'a', frases(0, 9))
  assert.equal(p.vivo?.id, 'b')
  assert.deepEqual(p.texto, [])
  await p.pasan(5000)
  await p.contestar(1, 'b', frases(0, 4, 'otra'))
  assert.deepEqual(p.texto, frases(0, 4, 'otra'))
})

test('el estado que llegó por un aviso mientras se leía es más nuevo que el leído', async (t) => {
  const p = pagina(t)
  p.seguir.vivo(live('a', 2))
  await p.contestar(0, 'a', frases(0, 1))
  assert.equal(p.vivo?.clips.length, 2)
  assert.deepEqual(p.texto, frases(0, 1))
})

test('conectar un live no borra las frases que ya trajo el WebSocket', async (t) => {
  const p = pagina(t)
  await p.contestar(0, null)
  p.seguir.vivo(live('a'))
  p.seguir.texto(aviso(0))
  p.seguir.vivo(live('a')) // la respuesta de `POST /api/en-vivo`
  assert.deepEqual(p.texto, frases(0, 1))
})

test('si la lectura falla, se repite a los 5 s aunque sigan llegando avisos con hueco', async (t) => {
  const p = pagina(t)
  await p.contestar(0, 'a', frases(0, 3))
  p.seguir.texto(aviso(5))
  for (const falla of [
    () => p.lecturas[1].falla(new TypeError('Failed to fetch')),
    () => p.lecturas[2].ok(Response.json({ error: 'x' }, { status: 500 })),
    () => p.lecturas[3].ok(new Response('<html>'))
  ]) {
    const antes = p.lecturas.length
    falla()
    await asentar()
    for (let i = 6; i < 16; i++) p.seguir.texto(aviso(i))
    await p.pasan(4999)
    assert.equal(p.lecturas.length, antes)
    await p.pasan(1)
    assert.equal(p.lecturas.length, antes + 1)
  }
  await p.contestar(4, 'a', frases(0, 16))
  assert.deepEqual(p.texto, frases(0, 16))
  await p.pasan(60_000)
  assert.equal(p.lecturas.length, 5)
})

test('un hueco que la lectura no llena se vuelve a leer más tarde, no en bucle', async (t) => {
  const p = pagina(t)
  await p.contestar(0, 'a', frases(0, 3))
  p.seguir.texto(aviso(5))
  p.seguir.texto(aviso(8))
  await p.contestar(1, 'a', frases(0, 6))
  assert.deepEqual(p.texto, frases(0, 6))
  assert.equal(p.lecturas.length, 2)
  await p.pasan(5000)
  await p.contestar(2, 'a', frases(0, 9))
  assert.deepEqual(p.texto, frases(0, 9))
})

test('al salir de la página no se lee más ni se dibuja lo que conteste tarde', async (t) => {
  const p = pagina(t)
  p.seguir.dejar()
  await p.contestar(0, 'a', frases(0, 3))
  assert.equal(p.dibujos, 0)
  void p.seguir.leer()
  p.lecturas[1].falla(new TypeError('Failed to fetch'))
  await asentar()
  p.seguir.dejar()
  await p.pasan(60_000)
  assert.equal(p.lecturas.length, 2)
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
