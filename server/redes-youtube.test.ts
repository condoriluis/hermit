import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import test, { afterEach, type TestContext } from 'node:test'
import { ErrorConClave } from '../shared/errores.ts'
import { ponerIdioma } from '../shared/idioma.ts'
import { fechaRitmo } from '../shared/ritmo.ts'
import type { LecturaYoutube } from './youtube.ts'
import type { Navegador } from './redes/modulo.ts'
import { SinSesion } from './redes/navegador.ts'
import { youtubeShorts } from './redes/youtube.ts'

afterEach(() => ponerIdioma('es-419'))

const nav: Navegador = async () => {
  throw new Error('YouTube no usa navegador')
}

function canal(programar = true): LecturaYoutube {
  return {
    canal: () => 'UC-canal',
    token: async () => 'token-prueba',
    cuenta: async () => ({ id: 'UC-canal', nombre: 'Canal Prueba', foto: 'https://i.ytimg.com/foto.jpg' }),
    programar: () => programar
  }
}

function preparar(t: TestContext, yt = canal()) {
  const base = resolve('data')
  const dir = mkdtempSync(join(base, 'prueba-redes-youtube-'))
  t.after(() => {
    assert.ok(dir.startsWith(base + sep))
    rmSync(dir, { recursive: true, force: true })
  })
  return { app: dir, yt }
}

/** Una publicación como la arma la cola: `cuando` en hora local (`'2026-10-12 16:00'`). */
function publicacion(ruta: string, ref = 'ref-1') {
  return {
    ruta,
    huella: 'huella',
    texto: 'La primera línea es el título\n\nEl texto completo del Short.',
    tags: ['IA', 'Shorts'],
    cuando: fechaRitmo(new Date(Date.now() + 86_400_000)),
    ref,
    reintento: false
  }
}
const isoDe = (local: string) => new Date(local.replace(' ', 'T')).toISOString()

let pub: ReturnType<typeof publicacion>

test('la cuenta es la del canal conectado, y avisa si falta autorizar la programación', async (t) => {
  const { app } = preparar(t)
  const s = await youtubeShorts(app, canal()).cuenta(nav)
  assert.equal(s.cuenta, 'Canal Prueba')
  assert.equal(s.foto, 'https://i.ytimg.com/foto.jpg')
  assert.equal(s.renovacion, undefined)
  const s2 = await youtubeShorts(app, canal(false)).cuenta(nav)
  assert.match(s2.renovacion ?? '', /Autorizar programación/)
})

test('sin permiso de programación no se sube nada', async (t) => {
  const { app } = preparar(t, canal(false))
  const m = youtubeShorts(app, canal(false))
  const video = join(app, 'short.mp4')
  writeFileSync(video, 'video')
  await assert.rejects(
    m.programar(nav, { ...publicacion(video), cuando: fechaRitmo(new Date(Date.now() + 86_400_000)) }),
    /Autorizar programación/
  )
})

test('un video que ya no está en el disco no se sube', async (t) => {
  const { app, yt } = preparar(t)
  const m = youtubeShorts(app, yt)
  await assert.rejects(
    m.programar(nav, {
      ...publicacion(join(app, 'ya-no-esta.mp4')),
      cuando: fechaRitmo(new Date(Date.now() + 86_400_000))
    }),
    /ya no está en el disco/
  )
})

test('sube, programa con publishAt y confirma; el estado sale de la API', async (t) => {
  const { app, yt } = preparar(t)
  const m = youtubeShorts(app, yt)
  const video = join(app, 'short.mp4')
  writeFileSync(video, 'contenido-del-video')
  pub = { ...publicacion(video), cuando: fechaRitmo(new Date(Date.now() + 86_400_000)) }
  const iso = isoDe(pub.cuando)
  let programado = false
  t.mock.method(globalThis, 'fetch', async (url: string | URL, init?: RequestInit) => {
    const u = String(url)
    if (u.includes('uploadType=resumable'))
      return new Response(null, {
        status: 200,
        headers: {
          location: 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=prueba&upload_protocol=resumable'
        }
      })
    if (u.includes('/upload/youtube/v3/videos')) return Response.json({ id: 'vid-1' })
    if (u.includes('part=status') && !init?.method)
      return Response.json({
        items: [
          {
            id: 'vid-1',
            status: { privacyStatus: programado ? 'public' : 'private', publishAt: programado ? iso : undefined }
          }
        ]
      })
    if (u.includes('videos?part=snippet,status')) {
      const j = JSON.parse(String(init?.body))
      assert.equal(j.snippet.title, 'La primera línea es el título')
      assert.equal(j.snippet.defaultLanguage, 'es')
      assert.equal(j.status.privacyStatus, 'private')
      assert.equal(j.status.publishAt, iso)
      assert.equal(j.status.containsSyntheticMedia, true)
      programado = true
      return Response.json(j)
    }
    return new Response('inesperado', { status: 500 })
  })
  await m.programar(nav, pub)
  // Los estados preguntan por lo programado: público = publicado.
  const estados = await m.estados!()
  assert.deepEqual(estados['ref-1'], { estado: 'publicado' })
  // Y ya subido no necesita el archivo: `tiene` lo dice.
  assert.equal(m.tiene!('ref-1'), true)
  assert.equal(m.tiene!('otra'), false)
})

test('quitar borra el video del canal y olvida la subida', async (t) => {
  const { app, yt } = preparar(t)
  const m = youtubeShorts(app, yt)
  const video = join(app, 'short.mp4')
  writeFileSync(video, 'contenido')
  pub = { ...publicacion(video, 'ref-2'), cuando: fechaRitmo(new Date(Date.now() + 86_400_000)) }
  let borrado = ''
  t.mock.method(globalThis, 'fetch', async (url: string | URL, init?: RequestInit) => {
    const u = String(url)
    if (u.includes('uploadType=resumable'))
      return new Response(null, {
        status: 200,
        headers: {
          location: 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=x&upload_protocol=resumable'
        }
      })
    if (u.includes('/upload/youtube/v3/videos')) return Response.json({ id: 'vid-2' })
    if (u.includes('part=status') && !init?.method)
      return Response.json({ items: [{ status: { privacyStatus: 'private' } }] })
    if (u.includes('videos?part=snippet,status')) return Response.json(JSON.parse(String(init?.body)))
    if (init?.method === 'DELETE') {
      borrado = u
      return new Response(null, { status: 204 })
    }
    return new Response('inesperado', { status: 500 })
  })
  await m.programar(nav, pub)
  await m.quitar!('ref-2')
  assert.ok(borrado.includes('vid-2'))
  assert.equal(m.tiene!('ref-2'), false)
})

test('la sesión caducada se reconoce por su clave en cualquier idioma y, sin ella, por sus palabras', async (t) => {
  const { app, yt } = preparar(t)
  const video = join(app, 'short.mp4')
  writeFileSync(video, 'video')
  const con = (error: Error) => {
    t.mock.method(globalThis, 'fetch', async () => {
      throw error
    })
    return youtubeShorts(app, yt).programar(nav, publicacion(video))
  }
  ponerIdioma('en')
  const suya = (e: unknown) => {
    assert.ok(e instanceof SinSesion)
    assert.equal(e.clave, 'redes.youtubeSinSesion')
    assert.match(e.message, /^You were signed out of YouTube\./)
    return true
  }
  for (const clave of ['autorizacionCaducada', 'permisoRetirado', 'sinAutorizar'])
    await assert.rejects(con(new ErrorConClave('Sign in again', { clave: `youtube.${clave}` })), suya)
  for (const texto of ['La autorización de YouTube caducó.', 'Falta autorizar el canal.', 'Se retiró el permiso.'])
    await assert.rejects(con(new Error(texto)), suya)
  await assert.rejects(con(new ErrorConClave('Otra cosa', { clave: 'youtube.otra' })), (e) => !(e instanceof SinSesion))
})

test('lo que YouTube no publicó dice por qué en el idioma de ahora, y con su clave', async (t) => {
  const { app, yt } = preparar(t)
  const subida = (id: string) => ({ id, estado: 'programado', enviados: 1, total: 1, datos: {} })
  mkdirSync(join(app, 'data', 'redes'), { recursive: true })
  writeFileSync(
    join(app, 'data', 'redes', 'youtube.json'),
    JSON.stringify({ subidas: { tarde: subida('v1'), sinFecha: subida('v2'), borrado: subida('v3') } })
  )
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      items: [
        { id: 'v1', status: { privacyStatus: 'private', publishAt: '2020-01-01T00:00:00Z' } },
        { id: 'v2', status: { privacyStatus: 'private' } }
      ]
    })
  )
  const m = youtubeShorts(app, yt)
  assert.deepEqual(await m.estados!(), {
    tarde: {
      estado: 'error',
      error: 'YouTube no lo publicó a su hora. Revísalo en YouTube Studio.',
      clave: 'redes.youtubeNoSalio'
    },
    sinFecha: {
      estado: 'error',
      error: 'El video quedó privado sin fecha de publicación. Revísalo en YouTube Studio.',
      clave: 'redes.youtubeSinFecha'
    },
    borrado: {
      estado: 'error',
      error: 'El video ya no está en YouTube. ¿Lo borraste en Studio?',
      clave: 'redes.youtubeBorrado'
    }
  })
})
