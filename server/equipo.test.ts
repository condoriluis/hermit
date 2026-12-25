import assert from 'node:assert/strict'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { rutas } from './almacenamiento.ts'
import { equipo, nombreProcesador } from './equipo.ts'

test('Tu equipo: el procesador sin marcas registradas ni frecuencia', () => {
  assert.equal(nombreProcesador('Intel(R) Core(TM) i5-4590 CPU @ 3.30GHz'), 'Intel Core i5-4590')
  assert.equal(nombreProcesador('Intel(R) Core(TM) 5 210H'), 'Intel Core 5 210H')
  assert.equal(nombreProcesador('AMD Ryzen 5 3600 6-Core Processor             '), 'AMD Ryzen 5 3600')
  assert.equal(nombreProcesador('Apple M1'), 'Apple M1')
})

test('Tu equipo: sin el Python de Hermit no mide, y dice por qué en el idioma de ahora', async (t) => {
  const suyas = rutas()
  const { pythonHermit } = suyas
  suyas.pythonHermit = join(import.meta.dirname, 'no-esta')
  t.after(() => (ponerIdioma('es-419'), (suyas.pythonHermit = pythonHermit)))
  const { api } = equipo({ app: import.meta.dirname, ocupado: () => null })
  const medir = async () => {
    let codigo = 0
    let cuerpo = ''
    const res = { writeHead: (c: number) => (codigo = c), end: (c: string) => (cuerpo = c) }
    await api({ method: 'POST' } as IncomingMessage, res as unknown as ServerResponse, '/api/equipo/medir')
    return { codigo, ...JSON.parse(cuerpo) }
  }
  const clave = 'opciones.faltaPythonHermit'
  assert.deepEqual(await medir(), {
    codigo: 409,
    error: 'Antes hay que descargar el Python de Hermit (Herramientas de video).',
    clave
  })
  ponerIdioma('en')
  assert.deepEqual(await medir(), {
    codigo: 409,
    error: 'First you need to download Hermit’s Python (Video tools).',
    clave
  })
})
