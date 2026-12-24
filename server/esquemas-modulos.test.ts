/**
 * Los cuerpos JSON de los módulos pequeños (comunidad, licencia, artículos, clips en vivo, modelos 3D y espacio en disco)
 * se leen con esquema y tope: lo que manda cada cliente de hoy pasa; lo demasiado grande es 413, un JSON mal escrito es
 * 400 y una forma equivocada es 400 con el nombre del campo.
 *
 * Todo va por HTTP, contra un servidor que contesta los errores como `server/index.ts`. El Worker de la comunidad y el
 * cobro es uno de mentira, local: nunca se habla con el de verdad. Ninguna ruta llega a lanzar un agente: el hilo de
 * «Ayúdame a decirlo» lo corta antes `sessions.get`.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { SessionMeta } from '../shared/types.ts'
import { MAX_JSON, responderError } from './http.ts'

type Manejador = (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<boolean>

/** Un servidor local que atiende con `manejador` y contesta sus errores como `server/index.ts`. */
async function servir(manejador: Manejador): Promise<string> {
  const server: Server = createServer(async (req, res) => {
    try {
      if (!(await manejador(req, res, new URL(req.url ?? '/', 'http://local')))) res.writeHead(404).end('{}')
    } catch (error) {
      responderError(res, error)
    }
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  after(() => new Promise((ok) => server.close(ok)))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

/** El Worker de mentira: contesta lo justo a cada ruta y apunta lo que le llega. */
const alWorker: { ruta: string; cuerpo: string }[] = []
const worker = await servir(async (req, res, url) => {
  let cuerpo = ''
  for await (const trozo of req) cuerpo += trozo
  alWorker.push({ ruta: url.pathname, cuerpo })
  const respuestas: Record<string, unknown> = {
    '/licencia': { datos: '{}', firma: 'sin-firma' },
    '/suscribir': {},
    '/comunidad/publicar': { id: 'p1', adjuntos: [] }
  }
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify(respuestas[url.pathname] ?? { ok: true }))
  return true
})

// Antes de cargar los módulos: el cobro y la comunidad hablan con el Worker de mentira, y el espacio en disco mira una
// carpeta vacía en vez de las cachés de esta computadora.
const app = mkdtempSync(join(tmpdir(), 'hermit-esquemas-'))
after(() => rmSync(app, { recursive: true, force: true }))
process.env.HERMIT_COBRO = worker
process.env.LOCALAPPDATA = join(app, 'local')
const { licencia } = await import('./licencia.ts')
const { comunidad } = await import('./comunidad.ts')
const { articulos } = await import('./articulos.ts')
const { enVivo } = await import('./en-vivo.ts')
const { modelos3dAcciones } = await import('./modelos3d-acciones.ts')
const { espacio } = await import('./espacio.ts')

/** Sesiones de mentira: abrir un hilo se apunta; leer uno (lo primero que hace «Ayúdame a decirlo») corta. */
const SIN_AGENTE = 'el agente no debía arrancar'
const sesiones = {
  list: () => [],
  meta: () => undefined,
  get: () => {
    throw new Error(SIN_AGENTE)
  },
  create: (i: object) => ({ id: 'h1', ...i, createdAt: 0, updatedAt: 0, running: false }) as SessionMeta,
  send: () => {}
}

const l = licencia(app)
const c = comunidad(app, {
  credencial: () => ({ llave: 'prueba' }),
  sessions: sesiones as never,
  video: () => undefined,
  cuadro: async () => '',
  avisar: () => {}
})
const blog = articulos(app)
const vivo = enVivo(app, () => {})
const adjuntos = join(app, 'data', 'attachments')
mkdirSync(adjuntos, { recursive: true })
const acciones3d = modelos3dAcciones({
  sessions: sesiones,
  skillRef: (name) => ({ name, path: '/skills/modelos-3d/SKILL.md' }),
  modelo: (p) => ({ model: p.model ?? 'claude-x', effort: p.effort }),
  adjuntos,
  biblioteca: join(app, 'skills', 'modelos-3d'),
  trabajo: join(app, 'trabajo', 'modelos-3d'),
  python: () => 'python',
  ejecutar: async () => ({ codigo: 1, salida: 'no debía correr' })
})
const disco = espacio({
  app,
  sessions: sesiones as never,
  cards: () => [],
  ocupado: () => null,
  escribiendo: () => [],
  python: async () => null
})

const base = await servir(async (req, res, url) => {
  for (const api of [l.api, c.api, acciones3d.api]) if (await api(req, res, url)) return true
  for (const api of [blog.api, vivo.api, disco.api]) if (await api(req, res, url.pathname)) return true
  return false
})

const post = async (ruta: string, cuerpo: string) => {
  const r = await fetch(`${base}${ruta}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: cuerpo
  })
  const { error } = (await r.json()) as { error?: string }
  return { status: r.status, error: error ?? '' }
}

interface Caso {
  ruta: string
  /** El cuerpo que manda hoy su cliente (`web/src/…`). */
  cliente: object
  /** Lo que la ruta contesta a ese cuerpo aquí, sin red ni agentes. */
  status: number
  /** Si se da, el error que la ruta misma da a ese cuerpo: prueba que el esquema lo dejó pasar. */
  error?: RegExp
  /** Una forma equivocada y el campo que debe nombrar el 400. */
  malo: object | unknown[]
  campo: string
}

const CASOS: Caso[] = [
  // web/src/Licencia.tsx
  { ruta: '/api/licencia/clave', cliente: { clave: 'ABCD-1234' }, status: 200, malo: { clave: 5 }, campo: 'clave' },
  { ruta: '/api/licencia/unirse', cliente: { email: 'a@b.co' }, status: 200, malo: { email: 5 }, campo: 'email' },
  // web/src/Comunidad.tsx y Escribir.tsx: un video que ya no está es 404.
  { ruta: '/api/comunidad/video', cliente: { ruta: '/no/esta.mp4' }, status: 404, malo: { ruta: 5 }, campo: 'ruta' },
  // web/src/Escribir.tsx: pasa el esquema y llega a leer el hilo, donde corta la prueba (502, sin agente).
  {
    ruta: '/api/comunidad/redactar',
    cliente: { texto: 'Que se pueda deshacer', origen: { hilo: 'h1', titulo: 'Un hilo', cita: 'esto' } },
    status: 502,
    error: new RegExp(SIN_AGENTE),
    malo: { texto: 5, origen: { hilo: 'h1' } },
    campo: 'texto'
  },
  // web/src/PedirMejora.tsx
  {
    ruta: '/api/mejoras',
    cliente: {
      texto: 'Más atajos',
      adjuntos: [{ tipo: 'imagen', llave: 'k', url: 'https://x/k.png' }],
      origen: { hilo: 'h1', titulo: 'Un hilo' }
    },
    status: 200,
    malo: { texto: 5 },
    campo: 'texto'
  },
  // Lo demás pasa al Worker tal cual: web/src/Comunidad.tsx, ComunidadAbierta.tsx, ComunidadPerfil.tsx…
  {
    ruta: '/api/comunidad/publicar',
    cliente: { categoria: 'general', titulo: 'Hola', texto: 'Mi primer video', adjuntos: [] },
    status: 200,
    malo: ['no', 'es', 'objeto'],
    campo: 'cuerpo'
  },
  // web/src/Articulos.tsx
  {
    ruta: '/api/articulos/config',
    cliente: {
      apiUrl: 'https://blog.example',
      apiKey: 'llave',
      endpoint: '/api/articles',
      method: 'POST',
      headers: { 'X-Cuenta': '1' },
      respuesta: { id: 'data.id' },
      estados: { borrador: 'DRAFT' },
      categoryId: 3,
      status: 'DRAFT',
      cloudinary: { cloudName: 'n', apiKey: 'k', apiSecret: 's', folder: 'articulos' }
    },
    status: 200,
    malo: { apiUrl: 5 },
    campo: 'apiUrl'
  },
  {
    ruta: '/api/articulos/probar',
    cliente: { apiUrl: worker, apiKey: 'llave', headers: { 'X-Cuenta': '1' } },
    status: 200,
    malo: { apiKey: 5 },
    campo: 'apiKey'
  },
  // web/src/ClipsEnVivo.tsx: sin un live, la ruta misma contesta 400 con su texto.
  {
    ruta: '/api/en-vivo',
    cliente: { url: 'sin-esquema' },
    status: 400,
    error: /Pega la URL/,
    malo: { url: 5 },
    campo: 'url'
  },
  {
    ruta: '/api/en-vivo/clip',
    cliente: { segundos: 30, formato: 'vertical', subtitulos: 'minimal', acento: '#ff0000', reencuadre: 'auto' },
    status: 400,
    error: /No hay un live/,
    malo: { segundos: '30' },
    campo: 'segundos'
  },
  // web/src/Modelos3DAcciones.tsx
  {
    ruta: '/api/modelos3d/nuevo',
    cliente: { descripcion: 'Una caja fuerte', model: 'claude-y', effort: 'low' },
    status: 200,
    malo: { descripcion: 5 },
    campo: 'descripcion'
  },
  // web/src/Espacio.tsx: sin grupos, nada que borrar.
  { ruta: '/api/espacio', cliente: { grupos: [] }, status: 200, malo: { grupos: ['otro'] }, campo: 'grupos.0' }
]

for (const caso of CASOS) {
  test(`${caso.ruta}: el cuerpo de su cliente pasa`, async () => {
    const r = await post(caso.ruta, JSON.stringify(caso.cliente))
    assert.equal(r.status, caso.status, r.error)
    if (caso.error) assert.match(r.error, caso.error)
  })

  test(`${caso.ruta}: una forma equivocada es 400 y nombra el campo`, async () => {
    const r = await post(caso.ruta, JSON.stringify(caso.malo))
    assert.equal(r.status, 400, r.error)
    assert.ok(r.error.startsWith(`${caso.campo}: `), r.error)
  })

  test(`${caso.ruta}: un JSON mal escrito es 400`, async () => {
    const r = await post(caso.ruta, '{"a":')
    assert.equal(r.status, 400)
    assert.equal(r.error, 'JSON inválido')
  })

  test(`${caso.ruta}: más de 1 MB es 413`, async () => {
    // La forma equivocada, con relleno: si la ruta no mirara el tope, tampoco haría nada de verdad.
    const relleno = 'a'.repeat(MAX_JSON)
    const grande = Array.isArray(caso.malo) ? [...caso.malo, relleno] : { ...caso.malo, relleno }
    const r = await post(caso.ruta, JSON.stringify(grande))
    assert.equal(r.status, 413, r.error)
  })
}

test('lo que pasa al Worker llega como lo mandó el cliente', async () => {
  const cliente = { categoria: 'general', titulo: 'Hola', texto: 'ñandú', adjuntos: [] }
  alWorker.length = 0
  assert.equal((await post('/api/comunidad/publicar', JSON.stringify(cliente))).status, 200)
  assert.deepEqual(alWorker, [{ ruta: '/comunidad/publicar', cuerpo: JSON.stringify(cliente) }])
})
