import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { servidorVuelta } from './redes/facebook.ts'

/** Vuelve de Facebook con `params` al servidor de un solo uso: su respuesta y lo que Hermit recibe. */
async function volver(params: Record<string, string>) {
  let vuelta: string | Error | undefined
  const server = servidorVuelta('estado-bueno', (v) => (vuelta = v))
  await new Promise<void>((listo) => server.listen(0, '127.0.0.1', listo))
  try {
    const { port } = server.address() as AddressInfo
    const res = await fetch(`http://127.0.0.1:${port}/?${new URLSearchParams(params)}`)
    return { res, html: await res.text(), vuelta, escuchando: server.listening }
  } finally {
    server.close()
  }
}

const pagina = (titulo: string, detalle: string) =>
  `<!doctype html><meta charset="utf-8"><title>${titulo}</title><body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>${titulo}</h2><p>${detalle}</p><p>Ya puedes cerrar esta pestaña.</p></div></body>`

for (const campo of ['error_description', 'error'])
  test(`el ${campo} con etiquetas sale escrito en la página, y Hermit lo recibe tal cual`, async () => {
    const malo = '<img src=x onerror="alert(1)"> & </p><script>alert(2)</script>'
    const { html, vuelta } = await volver({ state: 'estado-bueno', [campo]: malo })
    assert.equal(
      html,
      pagina(
        'No se pudo conectar',
        '&lt;img src=x onerror="alert(1)"&gt; &amp; &lt;/p&gt;&lt;script&gt;alert(2)&lt;/script&gt;'
      )
    )
    assert.ok(vuelta instanceof Error)
    assert.equal(vuelta.message, `Facebook: ${malo}`)
  })

test('la página no deja correr scripts ni adivinar su tipo, en cada respuesta', async () => {
  for (const params of [
    {},
    { state: 'estado-bueno' },
    { state: 'estado-bueno', error: 'x' },
    { state: 'estado-bueno', code: 'c' }
  ]) {
    const { headers } = (await volver(params as Record<string, string>)).res
    assert.equal(headers.get('content-type'), 'text/html; charset=utf-8')
    assert.equal(headers.get('x-content-type-options'), 'nosniff')
    assert.equal(
      headers.get('content-security-policy'),
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    )
  }
})

test('las otras respuestas siguen igual: state que no es, sin código y listo; tras una, el servidor se cierra', async () => {
  const mal = await volver({ state: 'otro', code: 'c', error: 'x' })
  assert.equal(mal.res.status, 200)
  assert.equal(mal.html, pagina('Inicio no válido', 'Vuelve a intentarlo desde Hermit.'))
  assert.ok(mal.vuelta instanceof Error)
  assert.equal(mal.vuelta.message, 'El inicio de sesión no es válido: vuelve a intentarlo desde Hermit.')

  const sinCodigo = await volver({ state: 'estado-bueno' })
  assert.equal(sinCodigo.html, pagina('No se pudo conectar', 'Vuelve a intentarlo desde Hermit.'))
  assert.ok(sinCodigo.vuelta instanceof Error)
  assert.equal(sinCodigo.vuelta.message, 'Facebook no devolvió el código.')

  const listo = await volver({ state: 'estado-bueno', code: 'el-codigo' })
  assert.equal(listo.html, pagina('Listo', 'Hermit ya tiene tus páginas de Facebook.'))
  assert.equal(listo.vuelta, 'el-codigo')
  assert.equal(listo.escuchando, false)
})
