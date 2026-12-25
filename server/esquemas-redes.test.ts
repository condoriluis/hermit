/**
 * Los cuerpos de las redes (`server/redes/`) y del canal de YouTube (`server/youtube.ts`), por sus rutas: lo que manda
 * cada cliente de hoy pasa y llega a la respuesta de siempre; lo demasiado grande es 413; un JSON mal escrito, 400; y
 * otra forma, 400 con el nombre del campo.
 *
 * Nada sale a la red: `fetch` falla siempre, así que lo que iría a la nube, a Cloudflare o a Google contesta con su
 * error de siempre. Los datos viven en una carpeta temporal, nunca en la cola de verdad, y ninguna prueba abre un
 * navegador (de `conectar` y `abrir` solo se prueba lo que se rechaza antes de abrirlo).
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { mock, test, type TestContext } from 'node:test'
import type { Card } from '../shared/types.ts'
import { MAX_JSON, responderError } from './http.ts'
import { redes } from './redes/index.ts'
import type { Sessions } from './sessions.ts'
import { youtube } from './youtube.ts'

// Las vueltas de la cola de redes (cada 3 min) no corren, y nada llega a internet.
mock.timers.enable({ apis: ['setInterval'] })
mock.method(globalThis, 'fetch', async () => {
  throw new Error('sin red en las pruebas')
})

type Api = (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<boolean>

/** Pide `ruta` con el cuerpo tal cual y contesta como `server/index.ts`: lo que la ruta lanza va a `responderError`. */
async function pedir(api: Api, ruta: string, cuerpo?: string | Buffer, metodo = 'POST') {
  const req = Object.assign(Readable.from(cuerpo === undefined ? [] : [Buffer.from(cuerpo)]), {
    method: metodo,
    url: ruta,
    headers: {}
  }) as unknown as IncomingMessage
  const r = { status: 0, texto: '' }
  const res = {
    writeHead: (status: number) => {
      r.status = status
      return res
    },
    end: (texto: string) => {
      r.texto = texto
      return res
    }
  } as unknown as ServerResponse
  try {
    assert.ok(await api(req, res, new URL(ruta, 'http://127.0.0.1')), `nadie atendió ${ruta}`)
  } catch (error) {
    responderError(res, error)
  }
  return { status: r.status, datos: JSON.parse(r.texto) }
}

const enviar = (api: Api, ruta: string, cuerpo: unknown) => pedir(api, ruta, JSON.stringify(cuerpo))

/** Más que el tope: espacios, que serían un JSON válido si cupieran. */
const grande = (max = MAX_JSON) => Buffer.alloc(max + 1, 0x20)

function carpeta(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-esquemas-redes-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const sesiones = { list: () => [] } as unknown as Sessions

/** Un módulo de redes nuevo, con sus datos en una carpeta temporal y un estilo (`estilo-prueba`). */
function redesDePrueba(t: TestContext): Api {
  const app = carpeta(t)
  const card = { id: 'estilo-prueba', title: 'Estilo de prueba', cwd: app } as Card
  return redes(
    app,
    sesiones,
    () => [card],
    () => {}
  ).api
}

/** Cada ruta de las redes que lee un cuerpo, con un cuerpo de otra forma y el campo que debe nombrar el error. */
const RUTAS_REDES: [string, unknown, RegExp][] = [
  ['/api/redes/nube', { token: 5 }, /^token: /],
  ['/api/redes/facebook/app', { id: 1, secreto: 's' }, /^id: /],
  ['/api/redes/facebook/posts', { tipo: 3 }, /^tipo: /],
  ['/api/redes/facebook/borradores', { texto: 1 }, /^texto: /],
  ['/api/redes/facebook/borradores/b1', { definitivo: 'si' }, /^definitivo: /],
  ['/api/redes/facebook/papelera/b1', { accion: 'tirar' }, /^accion: /],
  ['/api/redes/facebook/programar', { paginas: 'p1' }, /^paginas: /],
  ['/api/redes/facebook/comentarios/sondear', { fresco: 'si' }, /^fresco: /],
  ['/api/redes/facebook/comentarios/responder', { comentario: '1_2', mensaje: 5 }, /^mensaje: /],
  ['/api/redes/facebook/comentarios/ocultar', { comentario: '1_2', oculto: 'si' }, /^oculto: /],
  ['/api/redes/facebook/comentarios/borrar', { comentario: 12 }, /^comentario: /],
  ['/api/redes/cuentas', { red: 'otra' }, /^red: /],
  ['/api/redes/instagram/token', { token: 5 }, /^token: /],
  ['/api/redes/tiktok/conectar', { cuenta: 5 }, /^cuenta: /],
  ['/api/redes/tiktok/soltar', { cuenta: 5 }, /^cuenta: /],
  ['/api/redes/tiktok/abrir', { cuenta: 5 }, /^cuenta: /],
  ['/api/redes/estilos/estilo-prueba', { tags: 'IA' }, /^tags: /],
  ['/api/redes/ritmo', { porDia: '3' }, /^porDia: /],
  ['/api/redes/reacomodar', { d: 1 }, /^d: /],
  ['/api/redes/borradores', { cardId: 'estilo-prueba', rutas: 'a.mp4' }, /^rutas: /],
  ['/api/redes/programar', { cardId: 'estilo-prueba', borradores: [{ ruta: 'a.mp4' }] }, /^borradores\.0\.texto: /],
  ['/api/redes/eliminar', { rutas: [1] }, /^rutas\.0: /],
  ['/api/redes/reintentar', { red: 'tiktok', ruta: 1 }, /^ruta: /],
  ['/api/redes/quitar', { red: 'myspace', ruta: 'a.mp4' }, /^red: /],
  ['/api/redes/deshacer', { red: 'tiktok' }, /^ruta: /]
]

test('redes: lo demasiado grande es 413, un JSON mal escrito 400, y otra forma 400 con el campo', async (t) => {
  const api = redesDePrueba(t)
  for (const [ruta, malo, campo] of RUTAS_REDES) {
    const enorme = await pedir(api, ruta, grande())
    assert.equal(enorme.status, 413, `${ruta}: ${enorme.datos.error}`)
    const roto = await pedir(api, ruta, '{"a":')
    assert.deepEqual([roto.status, roto.datos.error], [400, 'JSON inválido'], ruta)
    const forma = await enviar(api, ruta, malo)
    assert.equal(forma.status, 400, ruta)
    assert.match(forma.datos.error, campo, ruta)
  }
})

test('redes: la nube y la app de Meta reciben lo que manda Opciones', async (t) => {
  const api = redesDePrueba(t)
  // Montar la nube va a Cloudflare: sin red, contesta su error de siempre.
  const nube = await enviar(api, '/api/redes/nube', { token: 'token-de-prueba' })
  assert.equal(nube.status, 400)
  assert.match(nube.datos.error, /Cloudflare/)
  // Vacíos, para no escribir las variables de verdad: la ruta los lee y contesta lo suyo.
  assert.deepEqual(await enviar(api, '/api/redes/facebook/app', { id: '', secreto: '' }), {
    status: 400,
    datos: { error: 'Faltan el App ID o el App Secret.' }
  })
})

test('redes: los posts, borradores y comentarios de Facebook pasan como los mandan sus clientes', async (t) => {
  const api = redesDePrueba(t)
  // Programar un post va a la nube: sin red, 502.
  const cuando = new Date(Date.now() + 86_400_000).toISOString()
  const post = { tipo: 'foto', texto: 'Hola', foto: 'ref-foto', cuando, pagina: '123' }
  assert.equal((await enviar(api, '/api/redes/facebook/posts', post)).status, 502)

  // El de la skill «Publicación para Facebook» (`lista.mjs`), con `link` y `foto` nulos.
  const lista = { hilo: 'hilo-1', titulo: 'Publicación', texto: 'Un post', link: null, foto: null }
  const creado = await enviar(api, '/api/redes/facebook/borradores', lista)
  assert.equal(creado.status, 200)
  const id: string = creado.datos.borrador.id
  assert.equal(creado.datos.borrador.hilo, 'hilo-1')
  // Eliminarlo (`{}`), restaurarlo de la papelera y consumirlo (`{ definitivo: true }`), como «Mis publicaciones».
  assert.equal((await enviar(api, `/api/redes/facebook/borradores/${id}`, {})).status, 200)
  assert.equal((await enviar(api, `/api/redes/facebook/papelera/${id}`, { accion: 'restaurar' })).status, 200)
  assert.equal((await enviar(api, `/api/redes/facebook/borradores/${id}`, { definitivo: true })).status, 200)
  assert.deepEqual(await enviar(api, `/api/redes/facebook/papelera/${id}`, { accion: 'borrar' }), {
    status: 404,
    datos: { error: 'Ese borrador ya no está en la papelera.' }
  })

  // «Programar» en «Mis publicaciones», sin páginas conectadas.
  const programar = { texto: 'Hola', foto: 'ref-foto', paginas: ['123'], porPagina: { 123: 'Hola, página' } }
  assert.deepEqual(await enviar(api, '/api/redes/facebook/programar', programar), {
    status: 400,
    datos: { error: 'Elige al menos una página de Facebook' }
  })

  // Lo que va a la nube contesta 502 sin red.
  for (const [ruta, cuerpo] of [
    ['sondear', {}],
    ['sondear', { pagina: '123' }],
    ['sondear', { pagina: '123', fresco: true }],
    ['responder', { comentario: '123_456', mensaje: 'Gracias' }],
    ['ocultar', { comentario: '123_456', oculto: true }],
    ['borrar', { comentario: '123_456' }]
  ] as const)
    assert.equal((await enviar(api, `/api/redes/facebook/comentarios/${ruta}`, cuerpo)).status, 502, ruta)
})

test('redes: las cuentas, el token y la sesión pasan como los manda Opciones', async (t) => {
  const api = redesDePrueba(t)
  const cuenta = await enviar(api, '/api/redes/cuentas', { red: 'tiktok' })
  assert.deepEqual(cuenta, { status: 200, datos: { cuenta: { id: 'c1', nombre: null } } })
  // El token de Instagram va a la nube: sin red, su error de siempre. `null` es «Quitar».
  for (const token of ['token-de-prueba', null]) {
    const r = await enviar(api, '/api/redes/instagram/token', { token })
    assert.equal(r.status, 400)
    assert.match(r.datos.error, /nube/)
  }
  // «Ya entré»: con la cuenta, o sin ella (`{ cuenta: undefined }` llega como `{}`).
  for (const cuerpo of [{ cuenta: 'c1' }, {}])
    assert.deepEqual(await enviar(api, '/api/redes/tiktok/soltar', cuerpo), { status: 200, datos: { ok: true } })
})

test('redes: el estilo, el ritmo y la cola pasan como los mandan «Mis videos» y el CLI', async (t) => {
  const api = redesDePrueba(t)
  assert.deepEqual(await enviar(api, '/api/redes/estilos/estilo-prueba', { tags: ['IA', 'Claude'] }), {
    status: 200,
    datos: { tags: ['IA', 'Claude'] }
  })

  const ritmo = { porDia: 2, cadaDias: 1, inicio: '2026-12-23', desde: '12:00', cadaMin: 60 }
  const guardado = await enviar(api, '/api/redes/ritmo', ritmo)
  assert.equal(guardado.status, 200)
  assert.deepEqual(guardado.datos.ritmo, ritmo)
  const otro = { status: 404, datos: { error: 'Ese destino no existe.', clave: 'redes.destinoNoExiste' } }
  assert.deepEqual(await enviar(api, '/api/redes/ritmo', { ...ritmo, d: 'facebook:9', posts: true }), otro)
  assert.equal((await enviar(api, '/api/redes/reacomodar', {})).datos.movidas, 0)
  assert.deepEqual(await enviar(api, '/api/redes/reacomodar', { d: 'tiktok:c9' }), otro)

  const sinEstilo = { status: 404, datos: { error: 'No existe ese estilo', clave: 'redes.estiloNoExiste' } }
  assert.deepEqual(await enviar(api, '/api/redes/borradores', { cardId: 'otro', rutas: ['/v/a.mp4'] }), sinEstilo)
  const borrador = { ruta: '/v/a.mp4', texto: 'Un texto', tags: ['IA'], destinos: ['tiktok:principal'] }
  assert.deepEqual(await enviar(api, '/api/redes/programar', { cardId: 'otro', borradores: [borrador] }), sinEstilo)

  // «Eliminar los que ya se programaron»: un video que no es de ningún estilo se queda.
  assert.deepEqual(await enviar(api, '/api/redes/eliminar', { rutas: ['/v/a.mp4'] }), {
    status: 200,
    datos: { borrados: 0, quedan: 1 }
  })

  // La fila de un video (`Redes.tsx`) y `npm run redes -- quitar instagram <ref>` (`scripts/redes.ts`).
  const fila = { ruta: '/v/a.mp4', red: 'tiktok', cuenta: 'c1', ref: 'r1' }
  const cli = { red: 'instagram', ref: 'r1', ruta: '' }
  for (const cuerpo of [fila, cli]) {
    for (const orden of ['reintentar', 'quitar'])
      assert.deepEqual(await enviar(api, `/api/redes/${orden}`, cuerpo), {
        status: 404,
        datos: { error: 'Ese video no está en la cola ni falló', clave: 'redes.noEnCola' }
      })
    assert.deepEqual(await enviar(api, '/api/redes/deshacer', cuerpo), {
      status: 404,
      datos: { error: 'Ese video no está descartado', clave: 'redes.noDescartado' }
    })
  }
})

/** Credenciales en memoria: nada toca las variables del usuario. */
function credenciales(conectado: boolean) {
  const valores = new Map<string, string>(
    conectado
      ? [
          ['YOUTUBE_REFRESH_TOKEN', 'refresh-de-prueba'],
          ['YOUTUBE_SCOPES', 'https://www.googleapis.com/auth/youtube.force-ssl']
        ]
      : []
  )
  return {
    valores,
    leer: (nombre: string) => valores.get(nombre) ?? '',
    escribir: (nombre: string, valor: string | null) =>
      void (valor ? valores.set(nombre, valor) : valores.delete(nombre))
  }
}

/** El módulo de YouTube con sus datos en una carpeta temporal. `conectado`: con un canal que puede programar. */
function youtubeDePrueba(t: TestContext, conectado = false) {
  const app = carpeta(t)
  if (conectado) {
    mkdirSync(join(app, 'data'), { recursive: true })
    const datos = { cuenta: { id: 'UC-prueba', nombre: 'Canal', foto: 'f.jpg' }, subidas: {}, borradores: {} }
    writeFileSync(join(app, 'data', 'youtube.json'), JSON.stringify(datos))
  }
  const c = credenciales(conectado)
  const yt = youtube(
    app,
    sesiones,
    () => [],
    'http://127.0.0.1:4848/api/youtube/oauth',
    c,
    () => [],
    async () => []
  )
  return { api: yt.api, valores: c.valores }
}

const NO_ES_VIDEO = {
  status: 400,
  datos: { error: 'Este archivo no es un video terminado de Hermit.', clave: 'youtube.noEsVideo' }
}
/** Un borrador como lo guarda «Programar en YouTube» (`YoutubeProgramar.tsx`). */
const BORRADOR_YT = {
  cardId: 'estilo',
  ruta: '/v/largo.mp4',
  huella: 'a'.repeat(64),
  titulo: 'Un título',
  descripcion: 'Una descripción',
  privacidad: 'private',
  infantil: false,
  sintetico: false,
  cuando: new Date(Date.now() + 86_400_000).toISOString(),
  miniatura: '/v/mini.png',
  huellaMiniatura: 'b'.repeat(64),
  revisado: true
}

/** Las rutas de YouTube que leen un cuerpo, con otra forma y el campo, y su tope. */
const RUTAS_YOUTUBE: [string, unknown, RegExp, number?][] = [
  ['/api/youtube/ritmo', { desde: 12 }, /^desde: /],
  ['/api/youtube/eliminar', { videos: [{ cardId: 'x', ruta: 'r', huella: 5 }] }, /^videos\.0\.huella: /],
  ['/api/youtube/recomendar', { cardId: 'x', ruta: 'r', tipo: 'otro' }, /^tipo: /],
  ['/api/youtube/elegir-miniatura', { cardId: 'x', ruta: 'r', imagen: 5 }, /^imagen: /],
  ['/api/youtube/borradores', { borradores: [] }, /^borradores: /, 6 * 1024 * 1024],
  ['/api/youtube/programar', { borradores: 'x' }, /^borradores: /, 6 * 1024 * 1024],
  ['/api/youtube/quitar', { cardId: 5, ruta: 'r' }, /^cardId: /],
  ['/api/youtube/cliente', [1], /^cuerpo: /],
  ['/api/youtube/subida', { cardId: 5 }, /^cardId: /]
]

test('youtube: lo demasiado grande es 413, un JSON mal escrito 400, y otra forma 400 con el campo', async (t) => {
  const { api } = youtubeDePrueba(t, true)
  for (const [ruta, malo, campo, max] of RUTAS_YOUTUBE) {
    const enorme = await pedir(api, ruta, grande(max))
    assert.equal(enorme.status, 413, `${ruta}: ${enorme.datos.error}`)
    const roto = await pedir(api, ruta, '{"a":')
    assert.deepEqual([roto.status, roto.datos.error], [400, 'JSON inválido'], ruta)
    const forma = await enviar(api, ruta, malo)
    assert.equal(forma.status, 400, ruta)
    assert.match(forma.datos.error, campo, ruta)
  }
})

test('youtube: un lote de borradores de más de 1 MB cabe', async (t) => {
  const { api } = youtubeDePrueba(t, true)
  // 200 publicaciones con 5000 bytes de descripción cada una: pasa el tope común y llega a la ruta.
  const lote = Array.from({ length: 200 }, () => ({ ...BORRADOR_YT, descripcion: 'd'.repeat(5000) }))
  for (const ruta of ['/api/youtube/borradores', '/api/youtube/programar'])
    assert.deepEqual(await enviar(api, ruta, { borradores: lote }), NO_ES_VIDEO, ruta)
})

test('youtube: cada ruta recibe lo que manda su pantalla y contesta lo de siempre', async (t) => {
  const { api } = youtubeDePrueba(t, true)
  const ritmo = { porDia: 1, cadaDias: 2, inicio: '2026-12-23', desde: '18:00', cadaMin: 60 }
  const guardado = await enviar(api, '/api/youtube/ritmo', ritmo)
  assert.equal(guardado.status, 200)
  assert.deepEqual(guardado.datos.ritmo, ritmo)

  const video = { cardId: 'estilo', ruta: '/v/largo.mp4' }
  const casos: [string, unknown][] = [
    ['/api/youtube/eliminar', { videos: [{ ...video, huella: 'a'.repeat(64) }] }],
    ['/api/youtube/recomendar', { ...video, tipo: 'descripcion', model: 'modelo', effort: 'high', titulo: 'T' }],
    ['/api/youtube/recomendar', { ...video, tipo: 'titulo', model: 'modelo', tema: 'IA' }],
    ['/api/youtube/elegir-miniatura', { ...video, imagen: '/v/mini.png' }],
    ['/api/youtube/borradores', { borradores: [BORRADOR_YT] }],
    ['/api/youtube/programar', { borradores: [BORRADOR_YT] }],
    ['/api/youtube/quitar', video]
  ]
  for (const [ruta, cuerpo] of casos) assert.deepEqual(await enviar(api, ruta, cuerpo), NO_ES_VIDEO, ruta)

  const subida = { ...video, titulo: 'T', descripcion: 'D', privacidad: 'private', infantil: false, sintetico: false }
  assert.deepEqual(await enviar(api, '/api/youtube/subida', subida), {
    status: 404,
    datos: { error: 'Este archivo no es un video terminado de Hermit.', clave: 'youtube.noEsVideo' }
  })
})

test('youtube: el JSON de credenciales se recibe entero', async (t) => {
  const { api, valores } = youtubeDePrueba(t)
  const cliente = {
    installed: {
      client_id: '123-abc.apps.googleusercontent.com',
      client_secret: 'secreto-de-prueba',
      redirect_uris: ['http://localhost']
    }
  }
  assert.equal((await enviar(api, '/api/youtube/cliente', { cliente })).status, 200)
  assert.equal(valores.get('YOUTUBE_CLIENT_ID'), '123-abc.apps.googleusercontent.com')
  assert.equal(valores.get('YOUTUBE_CLIENT_SECRET'), 'secreto-de-prueba')
})
