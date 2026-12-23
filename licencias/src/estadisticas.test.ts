import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { dispDe, refDe, soDe } from './estadisticas.ts'
import type { Env } from './comun.ts'
import worker from './index.ts'

test('reconoce el sistema y el tipo de aparato por el User-Agent', () => {
  assert.equal(soDe('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130'), 'Windows')
  assert.equal(soDe('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605'), 'Mac')
  assert.equal(soDe('Mozilla/5.0 (X11; Linux x86_64) Firefox/131'), 'Linux')
  assert.equal(soDe('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'iOS')
  assert.equal(soDe('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), 'Android')
  assert.equal(soDe('curl/8.0'), 'Otro')
  assert.equal(dispDe('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'móvil')
  assert.equal(dispDe('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), 'móvil')
  assert.equal(dispDe('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'escritorio')
})

test('de dónde se vino: el host del referer, con nombre para los conocidos', () => {
  assert.equal(refDe(null), null)
  assert.equal(refDe(''), null)
  assert.equal(refDe('no-es-una-url'), null)
  assert.equal(refDe('http://localhost:3100/'), null)
  assert.equal(refDe('https://myhermit.vercel.app/'), 'myhermit.vercel.app')
  assert.equal(refDe('https://myhermit.vercel.app/terminos'), 'myhermit.vercel.app')
  assert.equal(refDe('https://myhermit-n5dehujqr-mis-sistemas2.vercel.app/'), 'myhermit.vercel.app')
  assert.equal(refDe('https://www.google.com/search?q=hermit'), 'Google')
  assert.equal(refDe('https://google.com.mx/search?q=x'), 'Google')
  assert.equal(refDe('https://www.tiktok.com/@alguien/video/1'), 'TikTok')
  assert.equal(refDe('https://m.youtube.com/watch?v=1'), 'YouTube')
  assert.equal(refDe('https://t.me/canal'), 'Telegram')
  assert.equal(refDe('https://blog.ejemplo.com/post/1'), 'blog.ejemplo.com')
  // El host se recorta: nada de la ruta ni de parámetros.
  assert.equal(
    refDe(`https://sitio-muy-largo-${'x'.repeat(80)}.com/ruta?secreto=1`),
    `sitio-muy-largo-${'x'.repeat(80)}.com`.slice(0, 60)
  )
})

test('la migración de visitas crea su tabla y acepta una fila de cada tipo', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../migrations/0013_visitas.sql', import.meta.url), 'utf8'))
  db.prepare(
    "INSERT INTO visitas (ts, sesion, tipo, ruta, ref, pais, ciudad, so, disp) VALUES (?, ?, 'pagina', ?, ?, ?, ?, ?, ?)"
  ).run('2026-11-21T12:00:00.000Z', 'abc123', '/', 'Google', 'BO', 'La Paz', null, 'escritorio')
  db.prepare(
    "INSERT INTO visitas (ts, sesion, tipo, ruta, ref, pais, ciudad, so, disp) VALUES (?, ?, 'descarga', NULL, NULL, 'CO', 'Bogotá', 'windows', 'escritorio')"
  ).run('2026-11-21T12:05:00.000Z', 'abc123')
  const filas = db
    .prepare('SELECT tipo, so, pais FROM visitas ORDER BY id')
    .all()
    .map((f) => ({ ...f }))
  assert.deepEqual(filas, [
    { tipo: 'pagina', so: null, pais: 'BO' },
    { tipo: 'descarga', so: 'windows', pais: 'CO' }
  ])
})

/** Una llave de prueba, nunca la de verdad. */
const LLAVE = 'llave-de-prueba-6c'

/** D1 sobre SQLite en memoria, con la tabla `visitas` y una visita: lo justo para `/estadisticas/datos`. */
function entorno(): Env {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../migrations/0013_visitas.sql', import.meta.url), 'utf8'))
  db.prepare(
    "INSERT INTO visitas (ts, sesion, tipo, ruta, ref, pais, ciudad, so, disp) VALUES (?, 'abc', 'pagina', '/', NULL, 'BO', 'La Paz', 'Windows', 'escritorio')"
  ).run(new Date().toISOString())
  const DB = {
    prepare: (sql: string) => ({
      bind: (...binds: (string | number)[]) => ({
        all: async () => ({ results: db.prepare(sql).all(...binds) })
      })
    })
  }
  return { DB, PUBLICAR: LLAVE } as unknown as Env
}

const pedir = (ruta: string, cabeceras: Record<string, string> = {}) =>
  worker.fetch(new Request(`https://licencias.prueba${ruta}`, { headers: cabeceras }), entorno(), {
    waitUntil() {}
  } as unknown as ExecutionContext)

test('los datos del panel piden la llave por la cabecera: sin ella, con otra o por la URL, 401', async () => {
  assert.equal((await pedir('/estadisticas/datos')).status, 401)
  assert.equal((await pedir('/estadisticas/datos', { authorization: 'Bearer otra-llave' })).status, 401)
  assert.equal((await pedir('/estadisticas/datos', { authorization: LLAVE })).status, 401)
  assert.equal((await pedir(`/estadisticas/datos?llave=${LLAVE}`)).status, 401)
})

test('con la llave en la cabecera, los datos del panel en JSON', async () => {
  const r = await pedir('/estadisticas/datos', { authorization: `Bearer ${LLAVE}` })
  assert.equal(r.status, 200)
  assert.match(r.headers.get('content-type') ?? '', /application\/json/)
  const d = (await r.json()) as { total: number; paises: { clave: string }[] }
  assert.equal(d.total, 1)
  assert.equal(d.paises[0]?.clave, 'BO')
})

test('el panel es una página sin datos ni llave, que manda la llave por la cabecera', async () => {
  const r = await pedir(`/panel?llave=${LLAVE}`)
  assert.equal(r.status, 200)
  assert.match(r.headers.get('content-type') ?? '', /text\/html/)
  const html = await r.text()
  assert.ok(!html.includes(LLAVE), 'la página no lleva la llave')
  assert.ok(!html.includes('La Paz'), 'la página no lleva datos')
  // La llave sale del fragmento (que no llega al servidor) o del campo, y viaja en la cabecera.
  assert.match(html, /location\.hash/)
  assert.match(html, /sessionStorage/)
  assert.match(html, /authorization:\s*'Bearer '\s*\+/)
  assert.ok(!html.includes('?llave='), 'nada de la llave en la URL de los datos')
})

test('el panel escapa lo que dice quien visita antes de dibujarlo', async () => {
  const html = await (await pedir('/panel')).text()
  const def = /const esc=([^\n]*?);\n/.exec(html)?.[1]
  assert.ok(def, 'el panel define esc()')
  const esc = new Function(`return ${def}`)() as (s: unknown) => string
  assert.equal(esc('/<img src=x onerror="alert(1)">'), '/&lt;img src=x onerror=&quot;alert(1)&quot;&gt;')
  assert.equal(esc(`Bogot\u00e1 & 'Cali'`), 'Bogot\u00e1 &amp; &#39;Cali&#39;')
  assert.equal(esc('x'.repeat(100)).length, 80)
})
