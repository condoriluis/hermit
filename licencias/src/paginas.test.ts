import assert from 'node:assert/strict'
import test from 'node:test'
import type { Env } from './comun.ts'
import { avisoMac, gracias, pagina, renovacion } from './paginas.ts'
import { DICCIONARIOS, idiomaDelNavegador } from './textos.ts'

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

test('en inglés, las mismas páginas: su idioma, sus enlaces y qué botón va primero', async () => {
  const u = (firmada: boolean) => ({ archivo: 'a.dmg', version: '0.8.0', bytes: 1, publicado: '', firmada })
  const html = await avisoMac(u(true), u(false), 'en').text()
  assert.ok(html.includes('<html lang="en">'))
  assert.ok(
    html.includes('class="boton" href="/descargar?so=mac-arm64&amp;visto">Download Hermit 0.8.0 for Mac with Apple')
  )
  assert.ok(
    html.includes('class="boton otro" href="/descargar?so=mac&amp;visto">Download Hermit 0.8.0 for Mac with Intel')
  )
  assert.ok(html.includes('The Apple silicon version isn’t signed by Apple yet'))
  const listo = await (await gracias({} as Env, new URL('https://licencias.prueba/gracias'), 'en')).text()
  assert.ok(listo.includes('<h1>All set!</h1>'))
  assert.ok((await pagina('Hola', '').text()).includes('<html lang="es">'))
})

test('el idioma del navegador: el que prefiera de los dos, inglés si no pide ninguno y español si no dice nada', () => {
  const de = (cabecera?: string) =>
    idiomaDelNavegador(new Request('https://x/', { headers: cabecera ? { 'accept-language': cabecera } : {} }))
  assert.equal(de(), 'es-419')
  assert.equal(de('*'), 'es-419')
  assert.equal(de('es-MX,es;q=0.9,en;q=0.8'), 'es-419')
  assert.equal(de('en-US,en;q=0.9,es;q=0.8'), 'en')
  assert.equal(de('en;q=0.5, es'), 'es-419')
  assert.equal(de('ca,es;q=0.9,en;q=0.8'), 'es-419')
  assert.equal(de('fr-FR,fr;q=0.9'), 'en')
  // «est» es estonio y «es;q=0», que no lo quiere.
  assert.equal(de('est'), 'en')
  assert.equal(de('es;q=0,en;q=0.1'), 'en')
})

test('cada texto lleva las mismas etiquetas, enlaces y datos en los dos idiomas', () => {
  const comparar = (es: object, en: object, sitio: string) => {
    assert.deepEqual(Object.keys(en), Object.keys(es), sitio)
    for (const [k, suyo] of Object.entries(es)) {
      const otro = (en as Record<string, unknown>)[k]
      const donde = `${sitio}.${k}`
      if (typeof suyo === 'object') comparar(suyo, otro as object, donde)
      else {
        const decir = (f: unknown) => (typeof f === 'function' ? f('DATO1', 'DATO2') : String(f))
        const marcas = (x: string) => (x.match(/<[^>]+>|https?:\/\/[^\s)<"]+|DATO\d/g) ?? []).sort()
        assert.deepEqual(marcas(decir(otro)), marcas(decir(suyo)), donde)
      }
    }
  }
  comparar(DICCIONARIOS.es, DICCIONARIOS.en, 'textos')
})
