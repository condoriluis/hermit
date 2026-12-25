/**
 * En la app que se vende también se elige el idioma. Va en su archivo porque `VENTA` se lee al cargar: se pone antes de
 * importar nada que la use.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test, { type TestContext } from 'node:test'
import type { Contexto } from './rutas/contexto.ts'

;(globalThis as { __VENTA__?: boolean }).__VENTA__ = true

function carpeta(t: TestContext) {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-idioma-venta-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  return raiz
}

test('la que se vende deja elegir español o inglés, no el alargado, y lo elegido sigue al volver a abrir', async (t) => {
  const { VENTA } = await import('../shared/venta.ts')
  const { idioma, ponerIdioma } = await import('../shared/idioma.ts')
  const { IDIOMAS_A_ELEGIR } = await import('../shared/idiomas-a-elegir.ts')
  const { arrancarIdioma } = await import('./idioma.ts')
  const { despachar } = await import('./rutas.ts')
  const { responderError } = await import('./http.ts')
  const { rutasSistemaOpciones } = await import('./rutas/sistema.ts')
  assert.equal(VENTA, true)
  assert.deepEqual(IDIOMAS_A_ELEGIR, ['es-419', 'en'])

  const raiz = carpeta(t)
  t.after(() => ponerIdioma('es-419'))
  const tabla = rutasSistemaOpciones({ APP: raiz, broadcast: () => {} } as unknown as Contexto)
  const servidor = createServer((req, res) => {
    despachar(tabla, req, res, new URL(req.url!, 'http://x')).catch((e) => responderError(res, e))
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  t.after(() => servidor.close())
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/idioma`
  const cambiar = (nuevo: string) => fetch(url, { method: 'POST', body: JSON.stringify({ idioma: nuevo }) })

  arrancarIdioma(raiz, { sistema: 'es-MX' })
  assert.deepEqual(await (await fetch(url)).json(), { idioma: 'es-419' })
  const r = await cambiar('en')
  assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), { idioma: 'en' })
  assert.equal((await cambiar('es-419-x-largo')).status, 400)

  ponerIdioma('es-419')
  arrancarIdioma(raiz, { sistema: 'es-MX' })
  assert.equal(idioma(), 'en')

  // Uno guardado en Hermit dev, con los datos copiados a la que se vende.
  writeFileSync(join(raiz, 'data', 'idioma.json'), '{"idioma":"es-419-x-largo"}')
  arrancarIdioma(raiz, { sistema: 'en-US' })
  assert.equal(idioma(), 'es-419')
  assert.deepEqual(JSON.parse(readFileSync(join(raiz, 'data', 'idioma.json'), 'utf8')), { idioma: 'es-419' })
})

test('y un hilo nuevo lleva el idioma de su pieza solo si la card hace más de uno', async (t) => {
  const { despachar } = await import('./rutas.ts')
  const { rutasSesionesCrear } = await import('./rutas/sesiones.ts')
  const cwd = carpeta(t)
  const base = { title: 'Una', description: '', cwd }
  const cards = [
    { ...base, id: 'dos', idiomas: ['es-419', 'en'] },
    { ...base, id: 'sola' }
  ]
  const creados: { idioma?: string }[] = []
  const mandados: string[] = []
  const c = {
    cards: () => cards,
    sessions: {
      create: (m: object) => {
        creados.push(m)
        return { id: 'h', ...m }
      },
      send: (_: string, texto: string) => mandados.push(texto)
    }
  } as unknown as Contexto
  const crear = async (cardId: string, idioma?: string) => {
    const cuerpo = Buffer.from(JSON.stringify({ cardId, model: 'codex:x', text: 'Hola', idioma }))
    const req = Object.assign(Readable.from([cuerpo]), { method: 'POST', headers: {} }) as unknown as IncomingMessage
    const res = { writeHead: () => res, end: () => res } as unknown as ServerResponse
    await despachar(rutasSesionesCrear(c), req, res, new URL('/api/sessions', 'http://localhost'))
  }
  await crear('dos', 'en')
  await crear('sola', 'en')
  await crear('sola')
  assert.deepEqual(mandados, ['Hola\n\nIdioma: inglés (en)', 'Hola', 'Hola'])
  assert.deepEqual(
    creados.map((m) => m.idioma),
    ['en', undefined, undefined]
  )
})
