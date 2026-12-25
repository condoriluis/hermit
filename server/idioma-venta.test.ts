/**
 * La app que se vende está siempre en español mientras no se elija el idioma (`SE_ELIGE`). Va en su archivo porque `VENTA`
 * se lee al cargar: se pone antes de importar nada que la use.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
