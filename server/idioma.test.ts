import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { afterEach, type TestContext } from 'node:test'
import { idioma, ponerIdioma } from '../shared/idioma.ts'
import type { ServerPush } from '../shared/types.ts'
import { responderError } from './http.ts'
import { arrancarIdioma, cambiarIdioma, decididoPorLaVentana, yaSeUsaba } from './idioma.ts'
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

/** Una carpeta de Hermit con esos archivos; el nombre que acaba en `/` es una carpeta vacía. */
function conDatos(t: TestContext, ...cosas: string[]) {
  const { raiz, leer } = app(t)
  for (const cosa of cosas) {
    mkdirSync(join(raiz, cosa.endsWith('/') ? cosa : dirname(cosa)), { recursive: true })
    if (!cosa.endsWith('/')) writeFileSync(join(raiz, cosa), '{}')
  }
  return { raiz, leer }
}

test('una carpeta nueva arranca en el idioma de la computadora: español con cualquier español, y si no, inglés', (t) => {
  for (const [sistema, espero] of [
    ['en-US', 'en'],
    ['en-GB', 'en'],
    ['fr', 'en'],
    ['pt-BR', 'en'],
    ['es', 'es-419'],
    ['es-ES', 'es-419'],
    ['es-MX', 'es-419'],
    ['es-419', 'es-419']
  ] as const)
    for (const cosas of [[], ['data/'], ['data/', 'trabajo/']]) {
      const { raiz, leer } = conDatos(t, ...cosas)
      arrancarIdioma(raiz, { sistema })
      assert.equal(idioma(), espero, `${sistema} con ${cosas.join(' ') || 'nada'}`)
      assert.deepEqual(leer(), { idioma: espero })
      // Al volver a abrir ya hay cosas, y no cambia solo.
      writeFileSync(join(raiz, 'data', 'agentes.json'), '{}')
      ponerIdioma('es-419')
      arrancarIdioma(raiz, { sistema: 'de-DE' })
      assert.equal(idioma(), espero)
    }
})

test('quien ya usaba Hermit sigue en español en una computadora en inglés, aunque no tenga ningún hilo', (t) => {
  for (const cosas of [
    ['data/sessions/uno.json'],
    ['data/agentes.json'],
    ['data/licencia.json'],
    ['data/opencode/auth.json'],
    ['data/redes/redes.json'],
    ['data/tus-cards.json'],
    ['data/sessions/'],
    ['data/algo-que-aun-no-existe'],
    // Cortado a medias al guardarse la primera vez.
    ['data/idioma.json.tmp'],
    ['trabajo/un-video/guion.md']
  ]) {
    const { raiz, leer } = conDatos(t, ...cosas)
    arrancarIdioma(raiz, { sistema: 'en-US' })
    assert.equal(idioma(), 'es-419', cosas[0])
    assert.deepEqual(leer(), { idioma: 'es-419' })
    // El idioma se puede cambiar, y se queda.
    cambiarIdioma(raiz, 'en')
    ponerIdioma('es-419')
    arrancarIdioma(raiz, { sistema: 'es-MX' })
    assert.equal(idioma(), 'en')
  }
})

test('un `idioma.json` roto o de otra versión no impide arrancar, y va en español', (t) => {
  for (const roto of ['', '{', 'null', '[]', '{"idioma":"klingon"}', '{"idioma":["en"]}']) {
    const { raiz, leer } = app(t, roto)
    // Tampoco vale lo que decidió la ventana antes de romperse.
    arrancarIdioma(raiz, { sistema: 'en-US', decidido: 'en' })
    assert.equal(idioma(), 'es-419', roto)
    assert.deepEqual(leer(), { idioma: 'es-419' })
    ponerIdioma('en')
  }
})

test('en duda, español: una carpeta de datos que no se puede leer', (t) => {
  const avisos = t.mock.method(console, 'error', () => {})
  const { raiz } = app(t)
  writeFileSync(join(raiz, 'data'), 'un archivo donde va la carpeta: ni se lee ni se escribe')
  ponerIdioma('en')
  arrancarIdioma(raiz, { sistema: 'en-US' })
  assert.equal(idioma(), 'es-419')

  // Hasta aquí, Windows intenta guardarlo y avisa (dice que `idioma.json` no está), y los demás ni lo intentan.
  avisos.mock.resetCalls()

  // Un `idioma.json` que está y no se deja leer no se pisa: puede decir el que se eligió.
  const ilegible = conDatos(t, 'data/idioma.json/').raiz
  ponerIdioma('en')
  arrancarIdioma(ilegible, { sistema: 'en-US' })
  assert.equal(idioma(), 'es-419')
  assert.equal(avisos.mock.callCount(), 0, 'ni se intenta')

  // Un enlace a un disco que no está: la carpeta parece faltar.
  const otra = app(t).raiz
  symlinkSync(join(otra, 'disco-que-no-esta'), join(otra, 'data'), 'junction')
  assert.equal(yaSeUsaba(otra), true)
})

test('si no se puede guardar, Hermit arranca igual, y el servidor se queda con lo que decidió la ventana', (t) => {
  const { raiz } = conDatos(t, 'data/idioma.json.tmp/')
  const avisos = t.mock.method(console, 'error', () => {})
  arrancarIdioma(raiz, { usada: false, sistema: 'en-US' })
  assert.equal(idioma(), 'en')
  assert.equal(avisos.mock.callCount(), 1)
  // Para el servidor, la carpeta ya no está vacía.
  ponerIdioma('es-419')
  arrancarIdioma(raiz, { sistema: 'en-US', decidido: 'en' })
  assert.equal(idioma(), 'en')
})

test('lo que decidió la ventana no pasa a lo que lanza el servidor ni le gana a lo que se elige después', (t) => {
  t.after(() => void delete process.env.HERMIT_IDIOMA)
  process.env.HERMIT_IDIOMA = 'en'
  assert.equal(decididoPorLaVentana(), 'en')
  assert.equal('HERMIT_IDIOMA' in process.env, false)
  assert.equal(decididoPorLaVentana(), undefined)
  process.env.HERMIT_IDIOMA = 'klingon'
  assert.equal(decididoPorLaVentana(), undefined)

  // «Reiniciar backend»: `start.mjs` vuelve a pasar lo de cuando se abrió Hermit.
  const { raiz } = app(t)
  arrancarIdioma(raiz, { decidido: 'en' })
  cambiarIdioma(raiz, 'es-419')
  arrancarIdioma(raiz, { decidido: 'en' })
  assert.equal(idioma(), 'es-419')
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
