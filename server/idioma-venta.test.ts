/**
 * La app que se vende está siempre en español mientras no se elija el idioma (`SE_ELIGE`). Va en su archivo porque `VENTA`
 * se lee al cargar: se pone antes de importar nada que la use.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import type { Contexto } from './rutas/contexto.ts'

test('en la app que se vende, cambiar el idioma es una ruta que no existe, y arranca en español', async (t) => {
  ;(globalThis as { __VENTA__?: boolean }).__VENTA__ = true
  const { idioma } = await import('../shared/idioma.ts')
  const { IDIOMAS_A_ELEGIR } = await import('../shared/idiomas-a-elegir.ts')
  const { arrancarIdioma } = await import('./idioma.ts')
  const { encontrar } = await import('./rutas.ts')
  const { rutasSistemaOpciones } = await import('./rutas/sistema.ts')
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-idioma-venta-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))

  arrancarIdioma(raiz, false, 'en-US')
  assert.equal(idioma(), 'es-419')
  assert.ok(!existsSync(join(raiz, 'data')), 'no guarda nada')
  assert.deepEqual(IDIOMAS_A_ELEGIR, [])
  const tabla = rutasSistemaOpciones({ APP: raiz } as Contexto)
  assert.equal(encontrar(tabla, 'POST', '/api/idioma'), undefined)
  assert.equal(encontrar(tabla, 'GET', '/api/opciones')?.nombre, 'sistema.opciones')
})

test('y un hilo nuevo no lleva el idioma de la pieza, aunque se pida', async (t) => {
  ;(globalThis as { __VENTA__?: boolean }).__VENTA__ = true
  const { despachar } = await import('./rutas.ts')
  const { rutasSesionesCrear } = await import('./rutas/sesiones.ts')
  const cwd = mkdtempSync(join(tmpdir(), 'hermit-idioma-venta-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const card = { id: 'dos', title: 'Dos', description: '', cwd, idiomas: ['es-419', 'en'] }
  const creados: object[] = []
  const mandados: string[] = []
  const c = {
    cards: () => [card],
    sessions: {
      create: (m: object) => {
        creados.push(m)
        return { id: 'h', ...m }
      },
      send: (_: string, texto: string) => mandados.push(texto)
    }
  } as unknown as Contexto
  const cuerpo = Buffer.from(JSON.stringify({ cardId: 'dos', model: 'codex:x', text: 'Hola', idioma: 'en' }))
  const req = Object.assign(Readable.from([cuerpo]), { method: 'POST', headers: {} }) as unknown as IncomingMessage
  const res = { writeHead: () => res, end: () => res } as unknown as ServerResponse
  await despachar(rutasSesionesCrear(c), req, res, new URL('/api/sessions', 'http://localhost'))
  assert.deepEqual(mandados, ['Hola'])
  assert.equal(creados.length, 1)
  assert.ok(!('idioma' in creados[0]))
})
