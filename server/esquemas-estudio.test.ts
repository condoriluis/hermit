/**
 * Los cuerpos JSON del estudio de imágenes (`/api/flow`), Ideas, la voz y el radar: el que manda cada cliente de hoy
 * (la web, los MCP y los scripts de las skills) llega a la ruta; uno de más de 1 MB es 413, un JSON mal escrito es 400
 * y una forma equivocada es 400 con el nombre del campo. Los errores se contestan como en `server/index.ts`.
 *
 * Nada aquí abre un navegador, un agente ni un proveedor de voz o de imágenes: los cuerpos que los arrancarían se
 * prueban por un camino que contesta antes (sin cuenta, sin canal, sin idea).
 *
 * Lo que vigila la carpeta temporal se cierra antes de borrarla: Windows no deja borrar una carpeta con un `fs.watch`
 * abierto. `watch` se espía para contar los que siguen abiertos (en Linux, uno con `recursive` abre otros por dentro, y
 * cada uno avisa su cierre en el tick siguiente). Lo mismo con las bases SQLite que se abren (el radar) y los relojes que
 * arranca el radar: al terminar, ninguna base sigue abierta ni queda un reloj sin parar.
 */
import assert from 'node:assert/strict'
import fs, { type FSWatcher, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Readable } from 'node:stream'
import { mock, test } from 'node:test'
import { setTimeout as esperar } from 'node:timers/promises'
import { flow } from './flow/index.ts'
import { responderError } from './http.ts'
import { ideas } from './ideas/index.ts'
import { radar } from './radar/index.ts'
import { Sessions } from './sessions.ts'
import { voz } from './voz/index.ts'

const app = mkdtempSync(join(tmpdir(), 'hermit-esquemas-estudio-'))
process.env.HERMIT_TRABAJO = join(app, 'trabajo')
test.after(() => rmSync(app, { recursive: true, force: true }))

/** Los `fs.watch` abiertos y sin cerrar. */
const vigilando = new Set<FSWatcher>()
const vigilar = fs.watch
mock.method(fs, 'watch', (...args: Parameters<typeof fs.watch>) => {
  const w = vigilar(...args)
  vigilando.add(w)
  w.once('close', () => vigilando.delete(w))
  return w
})
syncBuiltinESMExports()

/** Las bases SQLite abiertas en este archivo: `abrirBase` (`server/radar/base.ts`) arranca cada una con `exec`. */
const bases = new Set<DatabaseSync>()
const ejecutar = DatabaseSync.prototype.exec
mock.method(DatabaseSync.prototype, 'exec', function (this: DatabaseSync, sql: string) {
  bases.add(this)
  return ejecutar.call(this, sql)
})

/** Los relojes que arranca `crear` (`setTimeout` y `setInterval`) y cuántos de ellos siguen sin parar. */
function relojes<T>(crear: () => T) {
  const arrancados: unknown[] = []
  const parados = new Set<unknown>()
  /** Envuelve una función global y anota su resultado (el reloj) o su argumento (el reloj que para). */
  const espiar = (nombre: 'setTimeout' | 'setInterval' | 'clearTimeout' | 'clearInterval') => {
    const f = globalThis[nombre] as (...a: unknown[]) => unknown
    return mock.method(globalThis, nombre, ((...a: unknown[]) => {
      if (nombre.startsWith('clear')) parados.add(a[0])
      const r = f(...a)
      if (nombre.startsWith('set')) arrancados.push(r)
      return r
    }) as never)
  }
  const arrancar = [espiar('setTimeout'), espiar('setInterval')]
  const r = crear()
  for (const m of arrancar) m.mock.restore()
  espiar('clearTimeout')
  espiar('clearInterval')
  return { r, sinParar: () => arrancados.filter((t) => !parados.has(t)).length }
}

/** Lo que contesta una ruta: `api` atiende la petición, o su error se contesta como lo hace el servidor. */
type Api = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>

/** Un POST con ese cuerpo (un objeto se manda como JSON; un texto, tal cual). Devuelve el estado y lo contestado. */
async function post(api: Api, ruta: string, cuerpo: unknown) {
  const texto = typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)
  const req = Object.assign(Readable.from([Buffer.from(texto)]), { method: 'POST', url: ruta, headers: {} })
  const r = { status: 0, texto: '' }
  const res = {
    writeHead(status: number) {
      r.status = status
      return res
    },
    end(texto = '') {
      r.texto = texto
      return res
    }
  } as unknown as ServerResponse
  try {
    assert.equal(await api(req as unknown as IncomingMessage, res), true, `${ruta} no contestó`)
  } catch (error) {
    responderError(res, error)
  }
  return { status: r.status, datos: r.texto ? JSON.parse(r.texto) : undefined }
}

/** Un cuerpo de más de 1 MB, con forma de objeto. */
const GRANDE = JSON.stringify({ relleno: 'a'.repeat(1024 * 1024) })

/** Toda ruta corta con 413 un cuerpo grande y con 400 un JSON mal escrito. */
async function topes(api: Api, rutas: string[]) {
  for (const ruta of rutas) {
    assert.equal((await post(api, ruta, GRANDE)).status, 413, `${ruta} con más de 1 MB`)
    const malo = await post(api, ruta, '{"a":')
    assert.equal(malo.status, 400, `${ruta} con JSON mal escrito`)
    assert.equal(malo.datos.error, 'JSON inválido', ruta)
  }
}

/** Una forma equivocada: 400 y el error empieza por el campo. */
async function malaForma(api: Api, ruta: string, cuerpo: object, campo: string) {
  const r = await post(api, ruta, cuerpo)
  assert.equal(r.status, 400, `${ruta} con ${JSON.stringify(cuerpo)}`)
  assert.ok(r.datos.error.startsWith(`${campo}: `), `${ruta}: «${r.datos.error}» no nombra ${campo}`)
}

/** Una respuesta de la propia ruta: su estado y, si se da, su error (no uno del esquema). */
async function contesta(api: Api, ruta: string, cuerpo: object, status: number, error?: RegExp) {
  const r = await post(api, ruta, cuerpo)
  assert.equal(r.status, status, `${ruta} con ${JSON.stringify(cuerpo)}: ${r.datos?.error}`)
  if (error) assert.match(r.datos.error, error)
  return r.datos
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2WQAAAAASUVORK5CYII=',
  'base64'
)
const sinNavegador = async () => {
  throw new Error('La prueba no abre Google Flow')
}

test('el estudio de imágenes y Flow: los cuerpos de sus clientes pasan; lo grande, lo mal escrito y lo mal formado no', async () => {
  const sinCuenta = flow(app, { cuenta: () => null, enEdge: sinNavegador, abrirEnEdge: async () => {} })
  const api: Api = (req, res) => sinCuenta.api(req, res, req.url ?? '')
  const estudio = join(app, 'data', 'imagenes')
  const origen = '1795276800000-abc123abc123'
  mkdirSync(estudio, { recursive: true })
  writeFileSync(join(estudio, `${origen}.jpg.huella`), 'terminada')

  // `web/src/EstudioImagenes.tsx`: pedir una imagen, editarla con marcas y ajustes, pasarla a video y subir una propia.
  const pedido = { prompt: 'Un árbol', estilo: 'anime', modelo: 'Nano Banana 2.1', formato: '1:1' }
  await contesta(api, '/api/flow/estudio', pedido, 409, /cuenta/i)
  const marca = { x: 10, y: 10, ancho: 20, alto: 15 }
  const contorno = [
    { x: 10, y: 10 },
    { x: 30, y: 13 },
    { x: 16, y: 25 }
  ]
  const edicion = {
    ...pedido,
    marcas: [marca, { ...marca, herramienta: 'conservar', contorno }],
    ajustesEdicion: ['luz'],
    origen
  }
  await contesta(api, '/api/flow/estudio', edicion, 409, /derechos/)
  const video = { id: origen, musica: true, segundos: 6, volumen: 50, modo: 0 }
  await contesta(api, '/api/flow/estudio/video', video, 404, /ya no está/)
  await contesta(api, '/api/flow/estudio/video', { id: origen, musica: false, pista: 'calma', segundos: 6 }, 404)
  const adjuntos = join(app, 'data', 'attachments')
  mkdirSync(adjuntos, { recursive: true })
  writeFileSync(join(adjuntos, 'foto.png'), PNG)
  const subida = await contesta(api, '/api/flow/estudio/subir', { ruta: join(adjuntos, 'foto.png') }, 200)
  assert.equal(subida.prompt, 'Imagen subida')

  // `web/src/Flow.tsx` y `web/src/LimitesContexto.tsx`: las opciones, las cuentas y los saldos.
  for (const ajuste of [
    { derechos: true },
    { derechos: false },
    { despertar: true },
    { despertar: 'yo@gmail.com' },
    { prioritaria: 'yo@gmail.com' },
    { prioritaria: '' },
    { aportar: false }
  ])
    await contesta(api, '/api/flow/ajustes', ajuste, 200)
  await contesta(api, '/api/flow/abrir', { correo: 'yo@gmail.com' }, 409, /cuenta/i)
  await contesta(api, '/api/flow/saldos', { faltan: true }, 200)
  await contesta(api, '/api/flow/cuentas/quitar', { correo: 'yo@gmail.com' }, 200)

  // `skills/video-base/scripts/portada_ia.py` y el MCP `flow` (`server/flow/mcp.mjs`): generar una imagen.
  const portada = {
    tipo: 'imagen',
    modelo: 'Nano Banana 2.1',
    formato: '9:16',
    prompt: 'Una portada',
    referencias: [],
    salida: join(app, 'portada.jpg')
  }
  await contesta(api, '/api/flow/generar', portada, 409, /cuenta/i)
  const gemini = { prompt: 'Un gato', salida: join(app, 'gato.jpg'), motor: 'gemini', escena: 'esc-01', tipo: 'imagen' }
  await contesta(api, '/api/flow/generar', gemini, 409, /cuenta/i)

  // El MCP `flow` pide un video con el hilo, y `web/src/Flow.tsx` contesta el permiso.
  const conCuenta = flow(app, { cuenta: () => 'yo@gmail.com', enEdge: sinNavegador, abrirEnEdge: async () => {} })
  const apiCuenta: Api = (req, res) => conCuenta.api(req, res, req.url ?? '')
  const clip = {
    prompt: 'Un perezoso',
    salida: join(app, 'clip.mp4'),
    formato: '9:16',
    tope: 24,
    tipo: 'video',
    hilo: 'h1'
  }
  const trabajo = await contesta(apiCuenta, '/api/flow/generar', clip, 200)
  assert.equal(trabajo.permiso, 'pendiente')
  await contesta(apiCuenta, `/api/flow/permisos/${trabajo.id}`, { permitir: false }, 200)

  await malaForma(api, '/api/flow/estudio', { ...pedido, prompt: 5 }, 'prompt')
  await malaForma(api, '/api/flow/estudio', { ...edicion, marcas: [{ ...marca, x: 'diez' }] }, 'marcas.0.x')
  await malaForma(api, '/api/flow/estudio/video', { ...video, segundos: '6' }, 'segundos')
  await malaForma(api, '/api/flow/estudio/subir', { ruta: 5 }, 'ruta')
  await malaForma(api, '/api/flow/ajustes', { aportar: 'sí' }, 'aportar')
  await malaForma(api, '/api/flow/abrir', { correo: 1 }, 'correo')
  await malaForma(api, '/api/flow/saldos', { faltan: 'sí' }, 'faltan')
  await malaForma(api, '/api/flow/cuentas/quitar', { correo: [] }, 'correo')
  await malaForma(api, '/api/flow/generar', { ...portada, referencias: 'a.png' }, 'referencias')
  await malaForma(api, '/api/flow/permisos/x1', { permitir: 'no' }, 'permitir')

  await topes(api, [
    '/api/flow/estudio',
    '/api/flow/estudio/video',
    '/api/flow/estudio/subir',
    '/api/flow/ajustes',
    '/api/flow/abrir',
    '/api/flow/saldos',
    '/api/flow/cuentas/quitar',
    '/api/flow/generar',
    '/api/flow/permisos/x1'
  ])
})

test('la voz: los cuerpos de sus clientes pasan; lo grande, lo mal escrito y lo mal formado no', async () => {
  const v = voz(app)
  const api: Api = (req, res) => v.api(req, res, req.url ?? '')
  const guion = join(app, 'guion.md')
  writeFileSync(guion, '# Título\n\nHola, esto es una prueba.\n')
  const salida = join(app, 'narracion.wav')

  // `skills/video-explicativo/scripts/voz.py` y `video-el-diff` (con `archivo`), `reel-collage` y `voz_tts.py` (con
  // `texto`) y el MCP `voz`: sin cuenta de Google, AI Studio contesta 409 sin generar nada.
  await contesta(api, '/api/voz/generar', { voz: 'Fola', archivo: guion, salida }, 409, /AI Studio/)
  await contesta(api, '/api/voz/generar', { texto: 'Hola', voz: 'Fola', salida }, 409, /AI Studio/)
  // `web/src/ElegirVoz.tsx`: oír una voz y calentar sus muestras.
  await contesta(api, '/api/voz/probar', { voz: 'Fola', texto: 'Hola' }, 409, /no está conectada/)
  const muestras = await contesta(api, '/api/voz/muestras', { urls: ['https://ejemplo.invalid/a.mp3'] }, 200)
  assert.equal(muestras.pendientes, 0)
  // `web/src/Voz.tsx`: elegir una voz de la biblioteca y quitar una tuya.
  const elegida = {
    id: 'abc',
    nombre: 'Ana',
    descripcion: 'Cálida',
    propia: false,
    muestra: 'https://x/a.mp3',
    usos: 3
  }
  await contesta(api, '/api/voz/fish/elegir', { voz: elegida }, 200)
  await contesta(api, '/api/voz/fish/quitar', { id: 'tuya-123' }, 200)

  await malaForma(api, '/api/voz/generar', { voz: 'Fola', texto: 3, salida }, 'texto')
  await malaForma(api, '/api/voz/probar', { voz: 1, texto: 'Hola' }, 'voz')
  await malaForma(api, '/api/voz/muestras', { urls: 'https://x/a.mp3' }, 'urls')
  await malaForma(api, '/api/voz/fish/elegir', { voz: { ...elegida, id: 1 } }, 'voz.id')
  await malaForma(api, '/api/voz/elevenlabs/quitar', { id: 5 }, 'id')
  await malaForma(api, '/api/voz/fish/llave', { llave: 5 }, 'llave')

  await topes(api, [
    '/api/voz/generar',
    '/api/voz/probar',
    '/api/voz/muestras',
    '/api/voz/fish/elegir',
    '/api/voz/fish/quitar',
    '/api/voz/fish/llave'
  ])
})

test('Ideas: los cuerpos de sus clientes pasan; lo grande, lo mal escrito y lo mal formado no', async () => {
  const agente = () => ({ send() {}, steer() {}, compact() {}, async interrupt() {}, close() {} })
  const nada = () => {}
  const sesiones = new Sessions(join(app, 'hilos'), nada, nada, nada, nada, agente)
  let avisos = 0
  const i = ideas(app, sesiones, () => avisos++)
  assert.ok(vigilando.size > 0, 'Ideas vigila su carpeta')
  const api: Api = (req, res) => i.api(req, res, new URL(req.url ?? '', 'http://x'))
  const elegir = { model: 'claude-sonnet', effort: 'high' }

  // `web/src/IdeasCanal.tsx`: un canal nuevo; `web/src/IdeasPropuestas.tsx`: el canal entero con una semilla más.
  const canal = await contesta(
    api,
    '/api/ideas/canales',
    { semillas: [], vecinos: [], referencias: [], nombre: 'Mi canal' },
    200
  )
  await contesta(api, '/api/ideas/canales', { ...canal, semillas: [...canal.semillas, 'recetas'] }, 200)
  const base = `/api/ideas/${canal.id}`

  // `web/src/Ideas.tsx`: la entrevista de un canal que no existe contesta antes de abrir un hilo.
  const entrevista = { canalId: 'no-existe', campo: 'publico', ...elegir }
  await contesta(api, '/api/ideas/entrevista', entrevista, 400, /No existe ese canal/)
  // `web/src/IdeasPropuestas.tsx` y `web/src/IdeasCanal.tsx`: sin investigación, sin YouTube ni ideas, la ruta contesta
  // su propio error, sin abrir un hilo.
  await contesta(api, `${base}/proponer`, { ...elegir, nota: 'Más cortos' }, 400, /Primero investiga/)
  await contesta(api, `${base}/diagnosticar`, elegir, 400, /Conecta este canal/)
  await contesta(api, `${base}/preparar`, { ideaId: 'i1', ...elegir }, 400, /No encuentro esa idea/)
  await contesta(api, `${base}/recuperar`, { vuelta: 'v1', ideaId: 'i1' }, 400, /No encuentro esa idea/)
  await contesta(api, `${base}/elegir`, { ideaId: 'i1', estado: 'elegida', cardId: 'grabar' }, 200)
  await contesta(api, `${base}/elegir`, { ideaId: 'i1', estado: 'descartada' }, 200)
  await contesta(api, `${base}/elegir`, { ideaId: 'i1', estado: null }, 200)

  await malaForma(api, '/api/ideas/canales', { nombre: 5 }, 'nombre')
  await malaForma(api, '/api/ideas/entrevista', { ...entrevista, model: 5 }, 'model')
  await malaForma(api, `${base}/navegador`, { red: 5 }, 'red')
  await malaForma(api, `${base}/proponer`, { ...elegir, nota: 5 }, 'nota')
  await malaForma(api, `${base}/diagnosticar`, { effort: 'high' }, 'model')
  await malaForma(api, `${base}/preparar`, { ...elegir, ideaId: 1 }, 'ideaId')
  await malaForma(api, `${base}/recuperar`, { vuelta: 1, ideaId: 'i1' }, 'vuelta')
  await malaForma(api, `${base}/elegir`, { ideaId: 'i1', estado: 'quizás' }, 'estado')

  await topes(api, [
    '/api/ideas/canales',
    '/api/ideas/entrevista',
    `${base}/navegador`,
    `${base}/proponer`,
    `${base}/diagnosticar`,
    `${base}/preparar`,
    `${base}/recuperar`,
    `${base}/elegir`
  ])

  // Cerrada, Ideas no deja nada abierto en la carpeta: ni el `watch` ni los avisos que esperaban sus 300 ms.
  i.cerrar()
  const antes = avisos
  await esperar(400)
  assert.equal(vigilando.size, 0, 'Ideas cerró su watch')
  assert.equal(avisos, antes, 'ningún aviso después de cerrar')
})

test('el radar: los cuerpos de sus clientes pasan; lo grande, lo mal escrito y lo mal formado no', async () => {
  const { r, sinParar } = relojes(() => radar(app))
  assert.ok(sinParar() > 0, 'el radar arranca sus relojes')
  const api: Api = (req, res) => r.api(req, res, new URL(req.url ?? '', 'http://x'))

  // `skills/video-el-diff/scripts/buscar.mjs`: buscar en lo leído.
  const buscar = await contesta(api, '/api/radar/buscar', { consultas: ['modelos'], n: 5, textos: true }, 200)
  assert.equal(buscar.resultados.length, 1)
  // `web/src/RadarOpciones.tsx`: probar una fuente y pedir propuestas; vacías, la ruta contesta sin salir a la red.
  await contesta(api, '/api/radar/fuentes/probar', { texto: '' }, 400, /Escribe la dirección/)
  await contesta(api, '/api/radar/proponer', { tema: ' ' }, 400, /Escribe un tema/)

  await malaForma(api, '/api/radar/fuentes', { fuentes: 'todas' }, 'fuentes')
  await malaForma(api, '/api/radar/fuentes', {}, 'fuentes')
  await malaForma(
    api,
    '/api/radar/fuentes',
    { fuentes: [{ tipo: 'rss', nombre: 1, url: 'https://a.b' }] },
    'fuentes.0.nombre'
  )
  await malaForma(api, '/api/radar/fuentes/probar', { texto: 1 }, 'texto')
  await malaForma(api, '/api/radar/proponer', { tema: [] }, 'tema')
  await malaForma(api, '/api/radar/buscar', { consultas: 'modelos' }, 'consultas')

  await topes(api, ['/api/radar/fuentes', '/api/radar/fuentes/probar', '/api/radar/proponer', '/api/radar/buscar'])

  // Cerrado, el radar no deja nada abierto en la carpeta: ni `radar.db` (con su -wal y su -shm) ni sus relojes.
  assert.ok(bases.size > 0, 'buscar abrió la base del radar')
  r.cerrar()
  assert.deepEqual(
    [...bases].filter((b) => b.isOpen),
    [],
    'ninguna base sigue abierta'
  )
  assert.equal(sinParar(), 0, 'el radar paró sus relojes')
})
