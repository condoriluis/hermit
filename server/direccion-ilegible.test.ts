import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { get, type RequestListener, type Server, createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { estaticos } from './estaticos.ts'
import { direccionDe } from './origen.ts'
import { servidorVuelta } from './redes/facebook.ts'

/** Lo que contesta el servidor a cada ruta, tal cual se escribe: `fetch` no deja pedir `//`. */
async function pedir(t: TestContext, server: Server, rutas: string[]) {
  await new Promise<void>((listo) => server.listen(0, '127.0.0.1', listo))
  t.after(() => server.close())
  const { port } = server.address() as AddressInfo
  const respuestas: string[] = []
  for (const path of rutas)
    respuestas.push(
      await new Promise((listo, fallo) =>
        get({ host: '127.0.0.1', port, path, agent: false, signal: AbortSignal.timeout(3000) }, async (res) => {
          let texto = ''
          for await (const trozo of res) texto += trozo
          listo(`${res.statusCode} ${texto}`)
        }).on('error', fallo)
      )
    )
  return respuestas
}

test('una dirección que no se puede leer no es ninguna, y las demás se leen como siempre', () => {
  for (const url of ['//', '///', 'http://', '//[']) assert.equal(direccionDe({ url }), null, url)
  assert.equal(direccionDe({ url: undefined })?.pathname, '/')
  assert.equal(
    direccionDe({ url: '/api/state?a=1' }, 'http://localhost:4848')?.href,
    'http://localhost:4848/api/state?a=1'
  )
})

test('la interfaz ya armada contesta a una ruta ilegible, y sigue sirviendo', async (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-estaticos-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  writeFileSync(join(raiz, 'index.html'), 'inicio')
  writeFileSync(join(raiz, 'uno.js'), 'uno')
  const servir: RequestListener = estaticos(raiz)
  assert.deepEqual(await pedir(t, createServer(servir), ['//', '/%', '/%E0%A4', '/uno.js', '/otra']), [
    '200 inicio',
    '200 inicio',
    '200 inicio',
    '200 uno',
    '200 inicio'
  ])
})

test('una dirección ilegible no cierra el servidor que espera a Facebook, que recibe después su vuelta', async (t) => {
  let vuelta: string | Error | undefined
  const server = servidorVuelta('estado', (v) => (vuelta = v))
  const [mala, buena] = await pedir(t, server, ['//', '/?state=estado&code=el-codigo'])
  assert.equal(mala, '400 ')
  assert.match(buena, /^200 .*Listo/s)
  assert.equal(vuelta, 'el-codigo')
})
