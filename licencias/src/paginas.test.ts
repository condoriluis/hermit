import assert from 'node:assert/strict'
import test from 'node:test'
import type { Env } from './comun.ts'
import { avisoMac, gracias, pagina, renovacion } from './paginas.ts'

test('una página suelta no se guarda en caché ni manda el referer; con recargar, se recarga sola', async () => {
  const r = pagina('Esperando', '<p>Hola</p>', 5)
  assert.equal(r.headers.get('content-type'), 'text/html; charset=utf-8')
  assert.equal(r.headers.get('cache-control'), 'no-store')
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer')
  const html = await r.text()
  assert.ok(html.includes('<meta http-equiv="refresh" content="5">'))
  assert.ok(html.includes('<title>Esperando · Hermit</title>'))
  assert.ok(html.includes('<h1>Esperando</h1><p>Hola</p>'))
  assert.ok(!(await pagina('Listo', '').text()).includes('http-equiv'))
})

test('gracias sin suscripción dice que la clave llega por correo; renovar sin fila, que el enlace ya no sirve', async () => {
  // Un `?s=` que no tiene la forma de una fila no llega a la base.
  const env = {} as Env
  const listo = await (await gracias(env, new URL('https://licencias.prueba/gracias'))).text()
  assert.ok(listo.includes('<h1>¡Listo!</h1>'))
  assert.ok(listo.includes('<b>Tu clave también te llega a tu correo</b>'))
  const viejo = await (await renovacion(env, new URL('https://licencias.prueba/renovar?s=nada'))).text()
  assert.ok(viejo.includes('<h1>Este enlace ya no sirve</h1>'))
})

test('la de Mac deja elegir entre Apple Silicon e Intel, y dice cuál aún no va firmada', async () => {
  const u = (version: string, firmada: boolean) => ({ archivo: 'a.dmg', version, bytes: 1, publicado: '', firmada })
  const html = await avisoMac(u('0.8.0', true), u('0.8.0', false)).text()
  assert.ok(html.includes('href="/descargar?so=mac-arm64&amp;visto">Descargar Hermit 0.8.0 para Mac con Apple Silicon'))
  assert.ok(html.includes('href="/descargar?so=mac&amp;visto">Descargar Hermit 0.8.0 para Mac con Intel'))
  assert.ok(html.includes('La de Apple Silicon todavía no lleva la firma de Apple'))
  const firmadas = await avisoMac(undefined, u('0.8.0', true)).text()
  assert.ok(!firmadas.includes('Abrir de todos modos'))
  assert.ok(
    firmadas.includes('class="boton" href="/descargar?so=mac-arm64&amp;visto">Descargar Hermit 0.8.0 para Mac<')
  )
})
