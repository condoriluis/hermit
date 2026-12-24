/**
 * Las subidas tienen tope, contado mientras llega el cuerpo: los adjuntos (2 GB, a disco), la grabación para clonar una
 * voz (25 MB), la foto de una publicación de las redes (8 MB) y la imagen de la comunidad (10 MB, el tope del Worker).
 * Lo que cabe llega como hoy; lo que pasa, con `content-length` o por trozos sin él, es 413 con su mensaje, el cliente
 * lo lee en vez de un corte de la conexión, y no queda nada escrito.
 *
 * Todo va por HTTP de verdad, contra un servidor local que contesta los errores como `server/index.ts`. Nada sale a
 * internet: `fetch` es de mentira (la comunidad recibe la imagen y el proveedor de voz falla).
 * El tope de 2 GB se prueba con su `content-length`, sin mandar 2 GB.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, mock, test } from 'node:test'
import type { Card } from '../shared/types.ts'
import { responderError } from './http.ts'
import { despachar, type Ruta } from './rutas.ts'
import type { Contexto } from './rutas/contexto.ts'
import type { Sessions } from './sessions.ts'

const MB = 1024 * 1024

const app = mkdtempSync(join(tmpdir(), 'hermit-esquemas-subidas-'))
after(() => rmSync(app, { recursive: true, force: true }))
const adjuntos = join(app, 'data', 'attachments')

// Antes de cargar los módulos: la comunidad habla con un Worker que no existe, y las vueltas de la cola de redes no
// corren.
process.env.HERMIT_COBRO = 'http://cobro.invalid'
process.env.HERMIT_TRABAJO = join(app, 'trabajo')
mock.timers.enable({ apis: ['setInterval'] })

/** Lo que llega a `fetch`: solo la comunidad contesta; lo demás falla como sin red. */
const pedidos: { url: string; bytes: number }[] = []
mock.method(globalThis, 'fetch', async (url: string, init: RequestInit = {}) => {
  pedidos.push({ url: String(url), bytes: init.body instanceof Uint8Array ? init.body.length : 0 })
  if (String(url) === 'http://cobro.invalid/comunidad/archivo')
    return Response.json({ llave: 'k1.png', url: 'http://cobro.invalid/comunidad/archivo/k1.png' })
  throw new Error('sin red en las pruebas')
})

const { rutasArchivos } = await import('./rutas/archivos.ts')
const { voz } = await import('./voz/index.ts')
const { redes } = await import('./redes/index.ts')
const { comunidad } = await import('./comunidad.ts')

const v = voz(app)
const card = { id: 'estilo-prueba', title: 'Estilo de prueba', cwd: app } as Card
const r = redes(
  app,
  { list: () => [] } as unknown as Sessions,
  () => [card],
  () => {}
)
const c = comunidad(app, {
  credencial: () => ({ llave: 'prueba' }),
  sessions: {} as Sessions,
  video: () => undefined,
  cuadro: async () => '',
  avisar: () => {}
})
const tabla: Ruta[] = [
  ...rutasArchivos({ ATTACHMENTS: adjuntos } as Contexto),
  { nombre: 'voz', delega: (req, res, url) => v.api(req, res, url.pathname) },
  { nombre: 'redes', delega: r.api },
  { nombre: 'comunidad', delega: c.api }
]

/** El servidor local: la tabla de arriba, con los errores contestados como en `server/index.ts`. */
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://local')
  try {
    if (!(await despachar(tabla, req, res, url))) res.writeHead(404).end('{}')
  } catch (error) {
    responderError(res, error)
  }
})
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
// Las subidas que anuncian más de lo que mandan dejan su conexión abierta: se cierran todas.
after(() => new Promise((ok) => server.close(ok).closeAllConnections()))
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

/**
 * Un POST por HTTP de verdad, con el cuerpo en `trozos`. Sin `content-length` en `cabeceras` va por trozos (chunked).
 * Si el servidor corta la conexión en vez de contestar, o no contesta, esto falla. Cada pedido abre su conexión: uno que
 * anuncia más de lo que manda deja la suya a medias.
 */
function subir(ruta: string, trozos: Buffer[], cabeceras: Record<string, string> = {}) {
  return new Promise<{ status: number; datos: { error?: string; [k: string]: unknown } }>((ok, mal) => {
    const pedido = request(`${base}${ruta}`, { method: 'POST', headers: cabeceras, agent: false }, async (res) => {
      let texto = ''
      for await (const trozo of res) texto += trozo
      ok({ status: res.statusCode ?? 0, datos: JSON.parse(texto) })
    })
    pedido.on('error', mal)
    // Un servidor que espera el resto de lo anunciado nunca contesta: se corta para que el test falle y no se cuelgue.
    pedido.setTimeout(20_000, () => pedido.destroy(new Error(`${ruta} no contestó`)))
    for (const trozo of trozos) pedido.write(trozo)
    pedido.end()
  })
}

/** `total` bytes en trozos de 1 MB (el último, lo que falte). */
function trozosDe(total: number): Buffer[] {
  const trozos: Buffer[] = []
  for (let falta = total; falta > 0; falta -= MB) trozos.push(Buffer.alloc(Math.min(MB, falta), 1))
  return trozos
}

/** Lo que pasa del tope es 413 con `mensaje`: anunciado en `content-length` y por trozos sin él. */
async function pasaDelTope(ruta: string, max: number, mensaje: string, cabeceras: Record<string, string> = {}) {
  // Anuncia uno de más y manda un byte: el servidor contesta sin esperar el resto.
  const anunciado = await subir(ruta, [Buffer.alloc(1)], { ...cabeceras, 'content-length': String(max + 1) })
  assert.equal(anunciado.status, 413, `${ruta} con content-length`)
  assert.equal(anunciado.datos.error, mensaje)
  const porTrozos = await subir(ruta, trozosDe(max + 1), cabeceras)
  assert.equal(porTrozos.status, 413, `${ruta} por trozos`)
  assert.equal(porTrozos.datos.error, mensaje)
}

test('un adjunto se escribe como hoy, y uno de más de 2 GB es 413 sin dejar archivo', async () => {
  const hola = await subir('/api/upload?name=nota.txt', [Buffer.from('ho'), Buffer.from('la')])
  assert.equal(hola.status, 200)
  assert.equal(readFileSync(String(hola.datos.path), 'utf8'), 'hola')
  const antes = readdirSync(adjuntos)

  const grande = await subir('/api/upload?name=enorme.mp4', [Buffer.alloc(16)], {
    'content-length': String(2 * 1024 ** 3 + 1)
  })
  assert.equal(grande.status, 413)
  assert.equal(grande.datos.error, 'Es demasiado grande: el límite es de 2 GB.')
  assert.deepEqual(readdirSync(adjuntos), antes, 'no queda nada del adjunto rechazado')
})

test('la grabación de la voz: hasta 25 MB llega al proveedor; más es 413 con el mensaje de hoy', async () => {
  const ruta = '/api/voz/fish/clonar?nombre=Mi%20voz&archivo=voz.wav'
  const audio = { 'content-type': 'audio/wav' }
  pedidos.length = 0
  const cabe = await subir(ruta, trozosDe(25e6), audio)
  assert.equal(cabe.status, 400)
  assert.equal(cabe.datos.error, 'sin red en las pruebas', 'la grabación pasó y se mandó al proveedor')
  assert.equal(pedidos.length, 1)
  assert.equal((await subir(ruta, [Buffer.alloc(10)], audio)).datos.error, 'Elige una grabación de tu voz.')

  pedidos.length = 0
  await pasaDelTope(ruta, 25e6, 'La grabación pesa más de 25 MB: con un minuto basta.', audio)
  assert.equal(pedidos.length, 0, 'lo grande no llega al proveedor')
})

test('la foto de una publicación: hasta 8 MB queda en el disco; más es 413 con el mensaje de hoy', async () => {
  const ruta = '/api/redes/facebook/fotos'
  const imagen = { 'content-type': 'image/jpeg' }
  // Sube al programar: aquí da igual que haya nube o no.
  pedidos.length = 0
  const cabe = await subir(ruta, trozosDe(8 * MB), imagen)
  assert.equal(cabe.status, 200)
  const fotos = join(app, 'data', 'redes', 'fotos')
  assert.deepEqual(readdirSync(fotos), [`${cabe.datos.ref}.jpg`])
  assert.equal(readFileSync(join(fotos, `${cabe.datos.ref}.jpg`)).length, 8 * MB)
  assert.equal((await subir(ruta, [], imagen)).datos.error, 'No llegó la imagen')
  assert.equal((await subir(ruta, [Buffer.alloc(4)], { 'content-type': 'text/plain' })).datos.error, 'Solo imágenes')

  await pasaDelTope(ruta, 8 * MB, 'La imagen pasa de 8 MB: Facebook no la acepta.', imagen)
  assert.equal(readdirSync(fotos).length, 1, 'la rechazada no se guarda')
  assert.equal(pedidos.length, 0, 'ninguna va a la nube')
})

test('la imagen de la comunidad: hasta 10 MB sube al Worker; más es 413 con su mensaje', async () => {
  const ruta = '/api/comunidad/archivo?tipo=image%2Fpng'
  pedidos.length = 0
  const cabe = await subir(ruta, trozosDe(10 * MB))
  assert.equal(cabe.status, 200)
  assert.deepEqual(cabe.datos, { llave: 'k1.png', url: 'http://cobro.invalid/comunidad/archivo/k1.png' })
  assert.deepEqual(pedidos, [{ url: 'http://cobro.invalid/comunidad/archivo', bytes: 10 * MB }])

  pedidos.length = 0
  await pasaDelTope(ruta, 10 * MB, 'La imagen pesa más de 10 MB.')
  assert.equal(pedidos.length, 0, 'lo grande no llega al Worker')
})
