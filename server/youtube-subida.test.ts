import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join, resolve, sep } from 'node:path'
import { Readable } from 'node:stream'
import test, { afterEach, type TestContext } from 'node:test'
import { type IdiomaPieza, ponerIdioma } from '../shared/idioma.ts'
import type { Card, Model } from '../shared/types.ts'
import { huella } from './disco.ts'
import type { Sessions } from './sessions.ts'
import { enIdioma } from './textos/index.ts'
import { youtube } from './youtube.ts'
import { programarShort, programarYoutube } from './youtube-publicacion.ts'
import { anotarError, errorYoutube, sinError, subirYoutube, type SubidaYoutube } from './youtube-subida.ts'

afterEach(() => ponerIdioma('es-419'))

const URL_SUBIDA = 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=prueba'

function video(t: TestContext, total: number) {
  const base = resolve('data')
  mkdirSync(base, { recursive: true })
  const dir = mkdtempSync(join(base, 'prueba-youtube-'))
  const ruta = join(dir, 'video.mp4')
  writeFileSync(ruta, Buffer.alloc(total, 7))
  t.after(() => {
    assert.ok(dir.startsWith(base + sep))
    rmSync(dir, { recursive: true, force: true })
  })
  const subida: SubidaYoutube = {
    estado: 'subiendo',
    enviados: 0,
    total,
    datos: {
      titulo: 'Video largo',
      descripcion: 'Descripción',
      privacidad: 'private',
      infantil: false,
      sintetico: true
    }
  }
  return { ruta, subida }
}

test('sube un archivo grande por bloques y guarda la sesión antes de enviar el video', async (t) => {
  const total = 8 * 1024 * 1024 + 120
  const { ruta, subida } = video(t, total)
  const rangos: string[] = []
  let guardada = false
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const h = new Headers(init.headers)
    assert.equal(h.get('authorization'), 'Bearer prueba')
    if (init.method === 'POST') {
      const b = JSON.parse(String(init.body))
      assert.equal(b.status.privacyStatus, 'private')
      assert.equal(b.status.containsSyntheticMedia, true)
      assert.equal(h.get('x-upload-content-length'), String(total))
      return new Response(null, { status: 200, headers: { location: URL_SUBIDA } })
    }
    assert.equal(url, URL_SUBIDA)
    assert.ok(guardada)
    const rango = h.get('content-range')!
    rangos.push(rango)
    assert.equal((init.body as Uint8Array).length, Number(h.get('content-length')))
    return rangos.length === 1
      ? new Response(null, { status: 308, headers: { range: 'bytes=0-8388607' } })
      : Response.json({ id: 'video-subido' })
  })
  await subirYoutube(
    ruta,
    subida,
    async () => 'prueba',
    () => {
      if (subida.url) guardada = true
    }
  )
  assert.deepEqual(rangos, [`bytes 0-8388607/${total}`, `bytes 8388608-${total - 1}/${total}`])
  assert.equal(subida.estado, 'terminado')
  assert.equal(subida.id, 'video-subido')
  assert.equal(subida.enviados, total)
  assert.equal(subida.url, undefined)
})

test('si se pierde la respuesta final, comprueba el resultado sin crear otro video', async (t) => {
  const { ruta, subida } = video(t, 256)
  const metodos: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    metodos.push(init.method!)
    if (init.method === 'POST') return new Response(null, { headers: { location: URL_SUBIDA } })
    if (new Headers(init.headers).get('content-range') === 'bytes */256') return Response.json({ id: 'ya-subido' })
    throw new Error('Respuesta perdida')
  })
  await subirYoutube(
    ruta,
    subida,
    async () => 'prueba',
    () => {}
  )
  assert.deepEqual(metodos, ['POST', 'PUT', 'PUT'])
  assert.equal(subida.id, 'ya-subido')
})

test('al retomar una sesión usa los bytes confirmados por Google', async (t) => {
  const { ruta, subida } = video(t, 256)
  subida.url = URL_SUBIDA
  subida.enviados = 0
  const rangos: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.equal(init.method, 'PUT')
    rangos.push(new Headers(init.headers).get('content-range')!)
    return rangos.length === 1
      ? new Response(null, { status: 308, headers: { range: 'bytes=0-127' } })
      : Response.json({ id: 'retomado' })
  })
  await subirYoutube(
    ruta,
    subida,
    async () => 'prueba',
    () => {}
  )
  assert.deepEqual(rangos, ['bytes */256', 'bytes 128-255/256'])
  assert.equal(subida.estado, 'terminado')
})

test('una sesión guardada fuera de Google no recibe el token', async (t) => {
  const { ruta, subida } = video(t, 256)
  subida.url = 'https://otro.example/subida'
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('No debe llamarse')
  })
  await assert.rejects(
    subirYoutube(
      ruta,
      subida,
      async () => 'prueba',
      () => {}
    ),
    /sesión.*no es válida/
  )
  assert.equal(fetch.mock.callCount(), 0)
})

test('un archivo cambiado durante la apertura de la sesión no se envía', async (t) => {
  const { ruta, subida } = video(t, 256)
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    writeFileSync(ruta, Buffer.alloc(128))
    return new Response(null, { headers: { location: URL_SUBIDA } })
  })
  await assert.rejects(
    subirYoutube(
      ruta,
      subida,
      async () => 'prueba',
      () => {}
    ),
    /video cambió/
  )
  assert.equal(fetch.mock.callCount(), 1)
})

test('lo que se sube es lo mismo con la app en español y en inglés', async (t) => {
  const { ruta, subida } = video(t, 256)
  const pedidos: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    pedidos.push([url, init.method, init.headers, init.method === 'POST' ? init.body : null])
    return init.method === 'POST'
      ? new Response(null, { headers: { location: URL_SUBIDA } })
      : Response.json({ id: 'subido' })
  })
  const token = async () => 'prueba'
  await subirYoutube(ruta, { ...subida }, token, () => {})
  const enEspañol = pedidos.splice(0)
  ponerIdioma('en')
  await subirYoutube(ruta, { ...subida }, token, () => {})
  assert.deepEqual(pedidos, enEspañol)
  const { snippet } = JSON.parse((pedidos[0] as string[])[3])
  assert.deepEqual(snippet, {
    title: 'Video largo',
    description: 'Descripción',
    categoryId: '28',
    defaultLanguage: 'es',
    defaultAudioLanguage: 'es'
  })
})

test('una subida que falló en español se lee en inglés, y la de antes de los idiomas, como se guardó', async (t) => {
  const { ruta, subida } = video(t, 256)
  let status = 403
  let error: object = {}
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error }, { status }))
  const fallar = async () => {
    await subirYoutube(
      ruta,
      subida,
      async () => 'prueba',
      () => {}
    ).then(
      () => assert.fail('tenía que fallar'),
      (e) => anotarError(subida, e)
    )
    // Como sale del disco.
    return JSON.parse(JSON.stringify(subida)) as SubidaYoutube
  }
  const negada = await fallar()
  assert.match(negada.error ?? '', /^YouTube no permitió la subida\. Revisa los permisos/)
  status = 400
  error = { errors: [{ reason: 'invalidTitle' }] }
  const conMotivo = await fallar()
  assert.equal(conMotivo.error, 'YouTube respondió 400 (invalidTitle).')
  assert.equal(conMotivo.datos.titulo, 'Video largo', 'los datos de la publicación siguen ahí')

  ponerIdioma('en')
  assert.match(enIdioma(negada.error!, negada.errorDicho), /^YouTube didn’t allow the upload\. Check/)
  assert.equal(enIdioma(conMotivo.error!, conMotivo.errorDicho), 'YouTube responded 400 (invalidTitle).')
  assert.equal(enIdioma('YouTube respondió 500.', undefined), 'YouTube respondió 500.')

  // Un fallo sin clave (de la red) no se queda con la del anterior.
  anotarError(subida, new Error('fetch failed'))
  assert.deepEqual([subida.error, subida.errorDicho], ['fetch failed', undefined])
  sinError(subida)
  assert.equal('error' in subida, false)
})

test('el 401 lleva la clave con la que las redes saben que la sesión se cayó, en cualquier idioma', async () => {
  const caida = () => errorYoutube(new Response('{}', { status: 401 })) as Promise<Error & { clave?: string }>
  const es = await caida()
  assert.equal(es.message, 'La autorización de YouTube caducó. Vuelve a conectar el canal en Opciones.')
  assert.equal(es.clave, 'youtube.autorizacionCaducada')
  ponerIdioma('en')
  const en = await caida()
  assert.equal(en.clave, 'youtube.autorizacionCaducada')
  assert.notEqual(en.message, es.message)
})

/** Lo que recibe YouTube de un video en español, letra por letra: se copió del código de antes de que hubiera otro idioma. */
const SUBIR_ES =
  '{"snippet":{"title":"Video largo","description":"Descripción","categoryId":"28","defaultLanguage":"es","defaultAudioLanguage":"es"},"status":{"privacyStatus":"private","selfDeclaredMadeForKids":false,"containsSyntheticMedia":true}}'
const PROGRAMAR_ES =
  '{"id":"subido","snippet":{"title":"Video largo","description":"Descripción","categoryId":"28","defaultLanguage":"es","defaultAudioLanguage":"es"},"status":{"privacyStatus":"private","publishAt":"2030-01-02T18:00:00.000Z","selfDeclaredMadeForKids":false,"containsSyntheticMedia":true}}'

/** Sube un video y lo programa, como largo y como Short, con YouTube simulado: devuelve los cuerpos que recibió. */
async function cuerpos(t: TestContext, idioma?: IdiomaPieza) {
  const { ruta, subida } = video(t, 256)
  if (idioma) subida.datos.idioma = idioma
  const escritos: string[] = []
  t.mock.method(Date, 'now', () => Date.parse('2030-01-01T00:00:00.000Z'))
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit = {}) => {
    if (url.includes('/upload/') && init.method === 'PUT') return Response.json({ id: 'subido' })
    if (!init.method) return Response.json({ items: [{ status: { privacyStatus: 'private' } }] })
    escritos.push(String(init.body))
    if (init.method === 'POST') return new Response(null, { headers: { location: URL_SUBIDA } })
    return Response.json(JSON.parse(String(init.body)))
  })
  const token = async () => 'prueba'
  const guardar = () => {}
  await subirYoutube(ruta, subida, token, guardar)
  Object.assign(subida.datos, { cuando: '2030-01-02T18:00:00.000Z', miniatura: ruta })
  // Como si se retomara al otro día, leído del disco.
  const otroDia = (): SubidaYoutube => ({ ...JSON.parse(JSON.stringify(subida)), miniaturaPuesta: true })
  await programarYoutube(otroDia(), token, guardar)
  await programarShort(otroDia(), token, guardar)
  return escritos
}

test('un video en español, o sin idioma, se sube y se programa con lo de siempre letra por letra', async (t) => {
  for (const app of ['es-419', 'en'] as const) {
    ponerIdioma(app)
    for (const idioma of [undefined, 'es-419'] as const)
      assert.deepEqual(await cuerpos(t, idioma), [SUBIR_ES, PROGRAMAR_ES, PROGRAMAR_ES])
  }
})

test('un video en inglés se sube y se actualiza diciendo que está en inglés, esté la app en el que esté', async (t) => {
  const enIngles = (s: string) => s.replaceAll('Language":"es"', 'Language":"en"')
  for (const app of ['es-419', 'en'] as const) {
    ponerIdioma(app)
    const [subir, ...actualizar] = await cuerpos(t, 'en')
    const { snippet } = JSON.parse(subir)
    assert.deepEqual([snippet.defaultLanguage, snippet.defaultAudioLanguage], ['en', 'en'])
    assert.equal(subir, enIngles(SUBIR_ES))
    assert.deepEqual(actualizar, [enIngles(PROGRAMAR_ES), enIngles(PROGRAMAR_ES)])
  }
})

test('el idioma sale del hilo de la pieza, se guarda al subirla y no cambia si el hilo se borra', async (t) => {
  const base = resolve('data')
  mkdirSync(base, { recursive: true })
  const app = mkdtempSync(join(base, 'prueba-youtube-hilo-'))
  const cwd = join(app, 'videos')
  t.after(() => rmSync(app, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const viejo = new Date(Date.now() - 60_000)
  const hacer = (nombre: string) => {
    const dir = join(cwd, nombre)
    mkdirSync(dir, { recursive: true })
    const ruta = join(dir, 'video.mp4')
    const filtro = `color=c=${nombre}:s=320x180:d=1`
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', filtro, '-pix_fmt', 'yuv420p', ruta], {
      windowsHide: true
    })
    utimesSync(ruta, viejo, viejo)
    writeFileSync(join(dir, 'guion.md'), 'Una prueba de montar videos. '.repeat(8))
    writeFileSync(join(dir, 'portada.png'), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]))
    return ruta
  }
  const [ingles, espanol, antiguo] = ['red', 'blue', 'green'].map(hacer)
  const etapas = [{ nombre: 'Video', listo: 'video.mp4', muestra: 'video.mp4' }]
  const card = { id: 'estilo', title: 'Estilo', description: '', cwd, produce: 'video', etapas } as Card
  let hilos = [
    { id: 'h1', cardId: 'estilo', cwd, carpeta: 'red', idioma: 'en', createdAt: 1, updatedAt: 1 },
    { id: 'h2', cardId: 'estilo', cwd, carpeta: 'blue', createdAt: 1, updatedAt: 1 },
    { id: 'h3', cardId: 'estilo', cwd, carpeta: 'green', idioma: 'en', createdAt: 1, updatedAt: 1 }
  ]
  // Lo que ya esperaba en la cola antes de que se guardara el idioma sale en español, como salía.
  const total = statSync(antiguo).size
  const datos = { titulo: 'Antiguo', descripcion: '', privacidad: 'private', infantil: false, sintetico: false }
  const enCola = { estado: 'cola', enviados: 0, total, ruta: antiguo, cardId: 'estilo', huella: huella(antiguo), datos }
  mkdirSync(join(app, 'data'))
  writeFileSync(
    join(app, 'data', 'youtube.json'),
    JSON.stringify({ cuenta: { id: 'canal', nombre: 'Canal' }, subidas: { [`canal:${huella(antiguo)}`]: enCola } })
  )
  const enviados: { metodo: string; titulo: string; idiomas: string[] }[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit = {}) => {
    const url = String(input)
    if (url.includes('oauth2')) return Response.json({ access_token: 'prueba', expires_in: 3600 })
    if (url.includes('/thumbnails/set')) return Response.json({})
    if (init.method === 'PUT' && url.includes('/upload/')) return Response.json({ id: 'subido' })
    if (!init.method) return Response.json({ items: [{ status: { privacyStatus: 'private' } }] })
    const cuerpo = JSON.parse(String(init.body))
    const { title, defaultLanguage, defaultAudioLanguage } = cuerpo.snippet
    enviados.push({ metodo: init.method, titulo: title, idiomas: [defaultLanguage, defaultAudioLanguage] })
    if (init.method === 'POST') return new Response(null, { headers: { location: URL_SUBIDA } })
    return Response.json(cuerpo)
  })
  const scope = 'https://www.googleapis.com/auth/youtube.force-ssl'
  const servicio = youtube(
    app,
    { list: () => hilos, historial: async () => null } as unknown as Sessions,
    () => [card],
    'http://127.0.0.1/retorno',
    { leer: (n) => (n === 'YOUTUBE_SCOPES' ? scope : 'prueba'), escribir: () => {} },
    () => [{ id: 'modelo', efforts: [] } as unknown as Model]
  )
  const pedir = async (ruta: string, cuerpo: object) => {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(cuerpo))]), { method: 'POST', headers: {} })
    const r = { status: 0, texto: '' }
    const res = {
      writeHead: (status: number) => {
        r.status = status
        return res
      },
      end: (texto: string) => {
        r.texto = texto
      }
    }
    const url = new URL(`/api/youtube${ruta}`, 'http://127.0.0.1')
    assert.ok(await servicio.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, url))
    assert.ok(r.status < 300, r.texto)
  }
  const reposo = async () => {
    const plazo = Date.now() + 15_000
    while (servicio.ocupado() && Date.now() < plazo) await new Promise((ok) => setTimeout(ok, 10))
    assert.equal(servicio.ocupado(), null)
  }
  const en = ['en', 'en']
  const es = ['es', 'es']

  await new Promise((ok) => setTimeout(ok, 20))
  await reposo()
  assert.deepEqual(enviados.splice(0), [{ metodo: 'POST', titulo: 'Antiguo', idiomas: es }])

  const suyo = (ruta: string, titulo: string) => ({ ...datos, cardId: 'estilo', ruta, titulo })
  for (const [ruta, titulo] of [
    [ingles, 'Red'],
    [espanol, 'Azul']
  ]) {
    await pedir('/subida', suyo(ruta, titulo))
    await reposo()
  }
  assert.deepEqual(enviados.splice(0), [
    { metodo: 'POST', titulo: 'Red', idiomas: en },
    { metodo: 'POST', titulo: 'Azul', idiomas: es }
  ])

  // Se borran los hilos, y luego se programa lo que ya está arriba: lo que no se manda se borra en YouTube.
  hilos = []
  const dias = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString()
  const portada = (ruta: string) => join(ruta, '..', 'portada.png')
  const revisado = (ruta: string, titulo: string, n: number) => ({
    ...suyo(ruta, titulo),
    huella: huella(ruta),
    miniatura: portada(ruta),
    huellaMiniatura: createHash('sha256')
      .update(readFileSync(portada(ruta)))
      .digest('hex'),
    revisado: true,
    cuando: dias(n)
  })
  await pedir('/programar', { borradores: [revisado(ingles, 'Red', 1), revisado(espanol, 'Azul', 2)] })
  await reposo()
  assert.deepEqual(enviados.splice(0), [
    { metodo: 'PUT', titulo: 'Red', idiomas: en },
    { metodo: 'PUT', titulo: 'Azul', idiomas: es }
  ])
})

test('la recomendación de una pieza se encola con el idioma de su hilo', async (t) => {
  const base = resolve('data')
  mkdirSync(base, { recursive: true })
  const app = mkdtempSync(join(base, 'prueba-youtube-recomendar-'))
  const cwd = join(app, 'videos')
  mkdirSync(join(cwd, 'uno'), { recursive: true })
  const ruta = join(cwd, 'uno', 'video.mp4')
  // No es un video de verdad: el análisis se para al medirlo, antes de llamar a ningún agente.
  writeFileSync(ruta, 'no es un video')
  utimesSync(ruta, new Date(2020, 1, 1), new Date(2020, 1, 1))
  writeFileSync(join(cwd, 'uno', 'guion.md'), 'Una prueba de montar videos. '.repeat(8))
  const etapas = [{ nombre: 'Video', listo: 'video.mp4', muestra: 'video.mp4' }]
  const card = { id: 'estilo', title: 'Estilo', description: '', cwd, produce: 'video', etapas } as Card
  const hilo = { id: 'h', cardId: 'estilo', cwd, carpeta: 'uno', idioma: 'en', createdAt: 1, updatedAt: 1 }
  const servicio = youtube(
    app,
    { list: () => [hilo], historial: async () => null } as unknown as Sessions,
    () => [card],
    'http://127.0.0.1/retorno',
    { leer: () => '', escribir: () => {} },
    () => [{ id: 'modelo', efforts: [] } as unknown as Model]
  )
  t.after(async () => {
    const plazo = Date.now() + 15_000
    while (servicio.ocupado() && Date.now() < plazo) await new Promise((ok) => setTimeout(ok, 10))
    rmSync(app, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  })
  const cuerpo = Buffer.from(JSON.stringify({ cardId: 'estilo', ruta, tipo: 'titulo', model: 'modelo' }))
  const req = Object.assign(Readable.from([cuerpo]), { method: 'POST', headers: {} })
  let pendiente: { idioma?: string } | undefined
  const res = {
    writeHead: () => res,
    // Lo que quedó guardado al encolarla.
    end: () => {
      const guardado = JSON.parse(readFileSync(join(app, 'data', 'youtube', 'recomendaciones.json'), 'utf8'))
      pendiente = guardado[huella(ruta)].pendiente
    }
  }
  const url = new URL('/api/youtube/recomendar', 'http://127.0.0.1')
  await servicio.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, url)
  assert.equal(pendiente?.idioma, 'en')
})
