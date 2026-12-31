import assert from 'node:assert/strict'
import test from 'node:test'
import type { Env } from './comun.ts'
import { base64Mime, base64Url, correo, cuerpoCorreo, fecha, importe } from './correo.ts'

const env = { ORIGEN: 'https://origen.prueba', CORREO_RESPUESTA: 'soporte@correo.prueba' } as Env

test('el cuerpo del correo escapa el texto, enlaza las direcciones y lleva el pie', () => {
  const { texto, html } = cuerpoCorreo(env, ['Hola <b>', 'Bájala en https://origen.prueba/descargar hoy'])
  assert.ok(texto.startsWith('Hola <b>\n\nBájala en https://origen.prueba/descargar hoy\n\n\n\n'))
  assert.ok(texto.endsWith(' · soporte@correo.prueba'))
  assert.ok(html.includes('<p style="margin:0 0 16px">Hola &lt;b&gt;</p>'))
  assert.ok(
    html.includes(
      '<a href="https://origen.prueba/descargar" style="color:#0d9488">https://origen.prueba/descargar</a> hoy'
    )
  )
  assert.ok(html.includes('src="https://origen.prueba/correo-logo.png"'))
})

test('un enlace del correo no se lleva la puntuación que lo sigue', () => {
  const { html } = cuerpoCorreo(env, [
    'Bájala (Mac: https://origen.prueba/descargar?so=mac; Linux: https://origen.prueba/descargar?so=linux).',
    'Renueva: https://origen.prueba/renovar?s=1-a. Tu clave es la misma.'
  ])
  assert.deepEqual(
    [...html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>(.)/g)].map((m) => m.slice(1)),
    [
      ['https://origen.prueba/descargar?so=mac', ';'],
      ['https://origen.prueba/descargar?so=linux', ')'],
      ['https://origen.prueba/renovar?s=1-a', '.']
    ].map(([enlace, sigue]) => [enlace, enlace, sigue])
  )
})

test('base64url para la Gmail API y base64 de MIME envuelto a 76 columnas', () => {
  const texto = 'Tu clave de Hermit: ¿llegó? >>> ~~~'
  assert.equal(base64Url(texto), Buffer.from(texto).toString('base64url'))
  const largo = 'x'.repeat(100)
  const mime = base64Mime(largo)
  const lineas = mime.split('\r\n')
  assert.equal(lineas.pop(), '')
  assert.ok(lineas.every((l) => l.length <= 76))
  assert.equal(Buffer.from(lineas.join(''), 'base64').toString(), largo)
})

test('sin Resend ni Gmail no se manda nada; con Resend, sale por su API', async (t) => {
  t.mock.method(console, 'log', () => {})
  assert.equal(await correo(env, 'a@correo.prueba', 'Asunto', ['Hola:']), false)

  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{}'))
  const conResend = { ...env, RESEND_API_KEY: 'llave', CORREO_DE: 'Hermit <avisos@correo.prueba>' } as Env
  assert.equal(await correo(conResend, 'a@correo.prueba', 'Asunto', ['Hola:']), true)
  const [url, init] = fetch.mock.calls[0].arguments as [string, RequestInit]
  assert.equal(url, 'https://api.resend.com/emails')
  const enviado = JSON.parse(String(init.body))
  assert.deepEqual(enviado.to, ['a@correo.prueba'])
  assert.equal(enviado.subject, 'Asunto')
  assert.equal(enviado.reply_to, 'soporte@correo.prueba')
})

test('las fechas de los correos, en español y en la hora de La Paz', () => {
  assert.equal(fecha('2026-11-21T12:00:00Z'), '21 de noviembre de 2026')
  assert.equal(fecha('2026-11-22T02:00:00Z'), '21 de noviembre de 2026')
})

test('en inglés, la fecha, el importe y el pie de quién vende', () => {
  assert.equal(fecha('2026-11-22T02:00:00Z', 'en'), 'November 21, 2026')
  assert.equal(importe({ monto: 1250.5, moneda: 'USD', idioma: 'en' }), '1,250.5 USD')
  const pie = (idioma?: string) => cuerpoCorreo(env, ['Hola:'], idioma).texto.split('\n\n').at(-1)
  assert.equal(
    pie(),
    'Hermit, de luchodev · Quién vende, su domicilio y su contacto: https://myhermit.vercel.app/terminos · soporte@correo.prueba'
  )
  assert.ok(pie('en')?.startsWith('Hermit, by luchodev · '))
  assert.ok(pie('en')?.endsWith(': https://myhermit.vercel.app/terminos · soporte@correo.prueba'))
})
