import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { ponerIdioma } from '../../shared/idioma.ts'
import { subir, subirRuta, urlPieza, urlSesion } from './archivos.ts'

/*
 * Las expresiones que había antes de `archivos.ts` (Spec 3), tal cual, para comprobar que las URL salen idénticas.
 */
const rutas = [
  'a.png',
  'public/edicion.json',
  'carpeta con espacios/ñandú ü.mp4',
  'x/y?z=1&w=2#h',
  'C:\\data\\video 1.mp4',
  '«raro» %20 +.png',
  ''
]
const tiempos = [0, 1, 1.4, 1.5, 1722000000000.7, 1722000000123]
const nombres = ['mi video.mp4', 'a&b.mp4', 'ñ.mp4', '']

const antes = {
  // MisArticulos, MisImagenes, MisVideos, MisPresentaciones, MisPublicaciones, ElegirImagen
  pieza: (ruta: string, t: number) => `/api/piezas/archivo?ruta=${encodeURIComponent(ruta)}&t=${Math.round(t)}`,
  // MisPublicaciones (portada de la tarjeta)
  piezaPrevia: (ruta: string, t: number) =>
    `/api/piezas/archivo?ruta=${encodeURIComponent(ruta)}&previa&t=${Math.round(t)}`,
  // ClipsEnVivo, RecortesClip (`mtime`): `t` sin redondear
  piezaCruda: (ruta: string, t: number) => `/api/piezas/archivo?ruta=${encodeURIComponent(ruta)}&t=${t}`,
  // RecortesClip (audio extra): sin `t`
  piezaSinT: (ruta: string) => `/api/piezas/archivo?ruta=${encodeURIComponent(ruta)}`,
  // Editor, Monitor, Etapas, EntregaPieza
  sesion: (id: string, ruta: string, t: number) =>
    `/api/sessions/${id}/archivo?ruta=${encodeURIComponent(ruta)}&t=${Math.round(t)}`,
  // Editor (edicion.json), EntregaPieza (publicado.json): sin `t`
  sesionSinT: (id: string, ruta: string) => `/api/sessions/${id}/archivo?ruta=${encodeURIComponent(ruta)}`,
  // Final
  sesionDescarga: (id: string, ruta: string, t: number, nombre: string) =>
    `/api/sessions/${id}/archivo?ruta=${encodeURIComponent(ruta)}&t=${Math.round(t)}&descarga=${encodeURIComponent(nombre)}`,
  // Subtitulos: `t` sin redondear
  sesionDescargaCruda: (id: string, ruta: string, t: number, nombre: string) =>
    `/api/sessions/${id}/archivo?ruta=${encodeURIComponent(ruta)}&t=${t}&descarga=${encodeURIComponent(nombre)}`
}

test('urlPieza escribe lo mismo que cada forma de antes', () => {
  for (const r of rutas) {
    assert.equal(urlPieza(r), antes.piezaSinT(r))
    for (const t of tiempos) {
      assert.equal(urlPieza(r, { t: Math.round(t) }), antes.pieza(r, t))
      assert.equal(urlPieza(r, { previa: true, t: Math.round(t) }), antes.piezaPrevia(r, t))
      assert.equal(urlPieza(r, { t }), antes.piezaCruda(r, t))
    }
  }
})

test('urlSesion escribe lo mismo que cada forma de antes', () => {
  for (const id of ['abc123', 'a-b_c']) {
    for (const r of rutas) {
      assert.equal(urlSesion(id, r), antes.sesionSinT(id, r))
      for (const t of tiempos) {
        assert.equal(urlSesion(id, r, { t: Math.round(t) }), antes.sesion(id, r, t))
        for (const n of nombres) {
          assert.equal(urlSesion(id, r, { t: Math.round(t), descarga: n }), antes.sesionDescarga(id, r, t, n))
          assert.equal(urlSesion(id, r, { t, descarga: n }), antes.sesionDescargaCruda(id, r, t, n))
        }
      }
    }
  }
})

test('t = 0 se escribe (RecortesClip pone «&t=0» sin mtime)', () => {
  assert.equal(urlPieza('a.mp4', { t: 0 }), '/api/piezas/archivo?ruta=a.mp4&t=0')
})

const fetchReal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchReal
})

function simular(respuesta: Response | Error) {
  const llamadas: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    llamadas.push({ url, init })
    if (respuesta instanceof Error) throw respuesta
    return respuesta
  }) as typeof fetch
  return llamadas
}
const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status })
const archivo = new File(['x'], 'mi foto.png')

test('subir pide /api/upload con el nombre codificado, POST y el archivo', async () => {
  const llamadas = simular(json({ path: '/data/a.png' }))
  const r = await subir(archivo, 'mi foto&2.png')
  assert.deepEqual(r, { ok: true, status: 200, path: '/data/a.png', error: undefined })
  assert.equal(llamadas[0]?.url, `/api/upload?name=${encodeURIComponent('mi foto&2.png')}`)
  assert.equal(llamadas[0]?.init?.method, 'POST')
  assert.equal(llamadas[0]?.init?.body, archivo)
})

test('subir con wav añade «&wav» al final, como Etapas', async () => {
  const llamadas = simular(json({ path: 'p' }))
  await subir(archivo, 'voz.mp3', { wav: true })
  assert.equal(llamadas[0]?.url, `/api/upload?name=${encodeURIComponent('voz.mp3')}&wav`)
})

test('subir devuelve el error del servidor y no lanza por una respuesta mala', async () => {
  simular(json({ error: 'muy grande' }, 413))
  assert.deepEqual(await subir(archivo, 'a.png'), { ok: false, status: 413, path: undefined, error: 'muy grande' })
})

test('subir con una respuesta que no es JSON da sin path ni error', async () => {
  simular(new Response('<html>', { status: 502 }))
  assert.deepEqual(await subir(archivo, 'a.png'), { ok: false, status: 502, path: undefined, error: undefined })
})

test('subir da path y error solo si son texto: un ok sin ruta llega sin path', async () => {
  simular(json({ path: 5, error: { x: 1 } }))
  assert.deepEqual(await subir(archivo, 'a.png'), { ok: true, status: 200, path: undefined, error: undefined })
  simular(json({}))
  assert.deepEqual(await subir(archivo, 'a.png'), { ok: true, status: 200, path: undefined, error: undefined })
  simular(json(null))
  assert.deepEqual(await subir(archivo, 'a.png'), { ok: true, status: 200, path: undefined, error: undefined })
})

test('subir deja pasar el fallo de red', async () => {
  simular(new TypeError('Failed to fetch'))
  await assert.rejects(subir(archivo, 'a.png'), /Failed to fetch/)
})

test('subirRuta devuelve la ruta', async () => {
  simular(json({ path: '/data/a.png' }))
  assert.equal(await subirRuta(archivo, 'a.png'), '/data/a.png')
})

test('subirRuta lanza con el texto de antes: el del servidor, o su estado', async () => {
  simular(json({ error: 'muy grande' }, 413))
  await assert.rejects(subirRuta(archivo, 'a.png'), { message: 'No se pudo subir «a.png»: muy grande' })
  simular(new Response('x', { status: 500 }))
  await assert.rejects(subirRuta(archivo, 'a.png'), { message: 'No se pudo subir «a.png»: el servidor respondió 500' })
})

test('subirRuta lanza si el servidor dice ok pero no manda ruta', async () => {
  simular(json({}))
  await assert.rejects(subirRuta(archivo, 'a.png'), { message: 'No se pudo subir «a.png»: el servidor respondió 200' })
  simular(json({ path: 5 }))
  await assert.rejects(subirRuta(archivo, 'a.png'), /No se pudo subir/)
})

test('subirRuta lo dice en el idioma de ahora', async () => {
  ponerIdioma('en')
  try {
    simular(new Response('x', { status: 500 }))
    await assert.rejects(subirRuta(archivo, 'a.png'), {
      message: 'Couldn’t upload “a.png”: the server responded with 500'
    })
  } finally {
    ponerIdioma('es-419')
  }
})
