import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { afterEach, type TestContext } from 'node:test'
import { idioma, ponerIdioma } from '../shared/idioma.ts'
import type { ServerPush } from '../shared/types.ts'
import { responderError } from './http.ts'
import { arrancarIdioma } from './idioma.ts'
import type { Contexto } from './rutas/contexto.ts'
import { rutasSistemaOpciones } from './rutas/sistema.ts'
import { despachar } from './rutas.ts'

afterEach(() => ponerIdioma('es-419'))

function app(t: TestContext, guardado?: string) {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-idioma-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  const archivo = join(raiz, 'data', 'idioma.json')
  if (guardado !== undefined) {
    mkdirSync(join(raiz, 'data'))
    writeFileSync(archivo, guardado)
  }
  return { raiz, leer: () => JSON.parse(readFileSync(archivo, 'utf8')) }
}

test('una instalación con hilos arranca en español; una nueva, en el idioma del sistema, y se guarda', (t) => {
  for (const [hayHilos, sistema, espero] of [
    [true, 'en-US', 'es-419'],
    [false, 'es-MX', 'es-419'],
    [false, 'en-GB', 'en'],
    [false, 'fr', 'en']
  ] as const) {
    const { raiz, leer } = app(t)
    arrancarIdioma(raiz, hayHilos, sistema)
    assert.equal(idioma(), espero, `${sistema}, ${hayHilos ? 'con' : 'sin'} hilos`)
    assert.deepEqual(leer(), { idioma: espero })
    // Al volver a abrir ya hay hilos, y no cambia solo.
    ponerIdioma('es-419')
    arrancarIdioma(raiz, true, 'de-DE')
    assert.equal(idioma(), espero)
  }
})

test('un `idioma.json` roto o de otra versión no impide arrancar', (t) => {
  for (const roto of ['', '{', 'null', '{"idioma":"klingon"}']) {
    const { raiz, leer } = app(t, roto)
    arrancarIdioma(raiz, false, 'en-US')
    assert.equal(idioma(), 'en', roto)
    assert.deepEqual(leer(), { idioma: 'en' })
  }
})

test('si no se puede guardar, Hermit arranca igual, en el idioma que toca, y lo guarda la próxima vez', (t) => {
  const { raiz, leer } = app(t)
  const data = join(raiz, 'data')
  writeFileSync(data, 'un archivo donde va la carpeta: ahí no se puede escribir')
  const avisos = t.mock.method(console, 'error', () => {})
  arrancarIdioma(raiz, false, 'en-US')
  assert.equal(idioma(), 'en')
  assert.equal(avisos.mock.callCount(), 1)
  rmSync(data)
  arrancarIdioma(raiz, false, 'en-US')
  assert.deepEqual(leer(), { idioma: 'en' })
})

test('/api/idioma dice el de ahora; al cambiarlo lo guarda y avisa a todas las ventanas', async (t) => {
  const { raiz, leer } = app(t)
  const avisos: ServerPush[] = []
  const tabla = rutasSistemaOpciones({ APP: raiz, broadcast: (m: ServerPush) => avisos.push(m) } as unknown as Contexto)
  const servidor = createServer((req, res) => {
    despachar(tabla, req, res, new URL(req.url!, 'http://x')).catch((e) => responderError(res, e))
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  t.after(() => servidor.close())
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/idioma`
  const cambiar = (cuerpo: unknown) => fetch(url, { method: 'POST', body: JSON.stringify(cuerpo) })

  assert.deepEqual(await (await fetch(url)).json(), { idioma: 'es-419' })
  assert.deepEqual(await (await cambiar({ idioma: 'en' })).json(), { idioma: 'en' })
  assert.deepEqual(leer(), { idioma: 'en' })
  assert.deepEqual(avisos, [{ type: 'idioma', idioma: 'en' }])

  assert.equal((await cambiar({ idioma: 'klingon' })).status, 400)
  assert.equal(idioma(), 'en')
  assert.equal(avisos.length, 1)

  // Sin poder guardarlo falla, y nadie se queda en un idioma que se perdería al reiniciar.
  rmSync(join(raiz, 'data'), { recursive: true })
  writeFileSync(join(raiz, 'data'), '')
  assert.equal((await cambiar({ idioma: 'es-419' })).status, 500)
  assert.equal(idioma(), 'en')
  assert.equal(avisos.length, 1)
})
