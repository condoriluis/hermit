import assert from 'node:assert/strict'
import test from 'node:test'
import { peticionDeConfianza } from './origen.ts'

test('Google puede volver a OAuth como navegación; las otras peticiones externas siguen rechazadas', () => {
  const req = {
    method: 'GET',
    url: '/api/youtube/oauth?state=prueba&code=prueba',
    headers: {
      host: '127.0.0.1:4848',
      'sec-fetch-site': 'cross-site',
      'sec-fetch-mode': 'navigate',
      'sec-fetch-dest': 'document'
    }
  }
  assert.equal(peticionDeConfianza(req, 4848), true)
  for (const url of ['/api/state', '/api/youtube/conectar', '/api/youtube/subida', '/ws', '/api/youtube/oauth/otra'])
    assert.equal(peticionDeConfianza({ ...req, url }, 4848), false)
  assert.equal(peticionDeConfianza({ ...req, method: 'POST' }, 4848), false)
  assert.equal(peticionDeConfianza({ ...req, headers: { ...req.headers, 'sec-fetch-mode': 'cors' } }, 4848), false)
  assert.equal(peticionDeConfianza({ ...req, headers: { ...req.headers, 'sec-fetch-dest': 'iframe' } }, 4848), false)
  assert.equal(peticionDeConfianza({ ...req, headers: { ...req.headers, host: 'otro.example:4848' } }, 4848), false)
  assert.equal(
    peticionDeConfianza({ ...req, headers: { ...req.headers, origin: 'https://otro.example' } }, 4848),
    false
  )
})

test('la vista en vivo y el visor 3D van en su dirección: solo leen lo suyo, y solo los enmarca Hermit', () => {
  const con = (url: string, host: string, headers: Record<string, string | undefined> = {}, method = 'GET') =>
    peticionDeConfianza({ method, url, headers: { host, ...headers } }, 4848)
  const marco = {
    'sec-fetch-site': 'cross-site',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-dest': 'iframe',
    referer: 'http://localhost:4848/'
  }
  const suya = 'abc123.localhost:4848'
  const motor = '/api/sessions/abc123/motor?v=2'
  // Hermit la abre, en cualquiera de sus dos direcciones, y ella pide lo que tiene al lado.
  assert.equal(con(motor, suya, marco), true)
  assert.equal(con(motor, suya, { ...marco, referer: 'http://127.0.0.1:4848/' }), true)
  assert.equal(con('/api/sessions/abc123/vivo/out/index.html?t=3', suya, marco), true)
  assert.equal(con('/api/modelos3d/visor/index.html?id=x', 'visor.localhost:4848', marco), true)
  assert.equal(con('/api/sessions/abc123/vivo/public/voz.wav', suya, { 'sec-fetch-site': 'same-origin' }), true)
  // Otra página no la enmarca ni le pide nada, ni como documento.
  for (const headers of [
    { ...marco, referer: 'https://otro.example/' },
    { ...marco, referer: 'http://localhost:4848.otro.example/' },
    { ...marco, referer: undefined },
    { ...marco, 'sec-fetch-dest': 'document' },
    { 'sec-fetch-site': 'same-site', 'sec-fetch-dest': 'script' }
  ])
    assert.equal(con(motor, suya, headers), false)
  // Desde su dirección no se pide lo de otro hilo, ni la API, ni el WebSocket, ni se escribe.
  for (const url of [
    '/',
    '/ws',
    '/api/state',
    '/api/sessions/abc123/archivo?ruta=x',
    '/api/sessions/otro99/motor',
    '/api/sessions/abc123/motorista',
    '/api/sessions/abc123/vivo/../../../state',
    '/api/sessions/abc123/vivo/%2e%2e/%2e%2e/%2e%2e/state',
    '/api/modelos3d/visor/index.html'
  ])
    assert.equal(con(url, suya, { 'sec-fetch-site': 'same-origin', origin: `http://${suya}` }), false, url)
  assert.equal(con(motor, suya, { 'sec-fetch-site': 'same-origin' }, 'HEAD'), true)
  for (const metodo of ['POST', 'PUT', 'DELETE', 'OPTIONS'])
    assert.equal(con(motor, suya, { 'sec-fetch-site': 'same-origin' }, metodo), false, metodo)
  for (const host of [
    'abc123.localhost:9999',
    'abc123.localhost',
    'abc123.localhost.otro.example:4848',
    'abc123.otro:4848'
  ])
    assert.equal(con(motor, host, marco), false, host)
  // Y a la dirección de Hermit no le llega nada desde ella.
  for (const sitio of ['same-site', 'cross-site'])
    for (const host of ['localhost:4848', '127.0.0.1:4848']) {
      assert.equal(con('/api/state', host, { 'sec-fetch-site': sitio, origin: `http://${suya}` }), false)
      assert.equal(con(motor, host, { ...marco, 'sec-fetch-site': sitio }), false)
    }
  assert.equal(con('/ws', 'localhost:4848', { origin: `http://${suya}` }), false)
})

test('la ventana de Hermit, los scripts locales y el WebSocket mantienen sus permisos', () => {
  assert.equal(
    peticionDeConfianza(
      {
        method: 'POST',
        url: '/api/youtube/subida',
        headers: { host: 'localhost:4848', origin: 'http://localhost:4848', 'sec-fetch-site': 'same-origin' }
      },
      4848
    ),
    true
  )
  assert.equal(
    peticionDeConfianza({ method: 'GET', url: '/api/state', headers: { host: '127.0.0.1:4848' } }, 4848),
    true
  )
  assert.equal(
    peticionDeConfianza(
      { method: 'GET', url: '/ws', headers: { host: 'localhost:4848', origin: 'http://localhost:4848' } },
      4848
    ),
    true
  )
})
