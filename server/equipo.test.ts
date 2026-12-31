import assert from 'node:assert/strict'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { rutas } from './almacenamiento.ts'
import type { Card } from '../shared/types.ts'
import { equipo, etapasEnIdioma, nombreProcesador } from './equipo.ts'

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

test('Tu equipo: lo que tarda cada etapa sale con los nombres de ahora, sin lo que ya no existe, y lo guardado no cambia', (t) => {
  t.after(() => ponerIdioma('es-419'))
  const m = (seg: number) => ({ seg, n: 1, fecha: '2026-12-20' })
  const guardado = {
    docu: {
      nombre: 'Documental de antes',
      etapas: { 'Una que ya no está': m(30), 'Sonido y voz': m(90), Guion: m(60) }
    },
    vieja: { nombre: 'Con etapas de antes', etapas: { 'Una que ya no está': m(20) } },
    quitado: { nombre: 'Un estilo quitado', etapas: { Guion: m(10) } }
  }
  const antes = structuredClone(guardado)
  const cards = [
    {
      id: 'docu',
      title: 'Documental',
      etapas: [{ nombre: 'Guion' }, { nombre: 'Sonido y voz' }, { nombre: 'Aún sin medir' }],
      en: { title: 'Documentary', etapas: { Guion: { nombre: 'Script' }, 'Sonido y voz': { nombre: 'Audio' } } }
    },
    { id: 'vieja', title: 'Vieja', etapas: [{ nombre: 'Guion' }], en: { title: 'Old' } }
  ] as unknown as Card[]
  const es = etapasEnIdioma(guardado, cards)
  assert.deepEqual(es, { docu: { nombre: 'Documental', etapas: { Guion: m(60), 'Sonido y voz': m(90) } } })
  assert.deepEqual(Object.keys(es?.docu.etapas ?? {}), ['Guion', 'Sonido y voz'], 'en el orden de su card')
  ponerIdioma('en')
  assert.deepEqual(etapasEnIdioma(guardado, cards), {
    docu: { nombre: 'Documentary', etapas: { Script: m(60), Audio: m(90) } }
  })
  assert.deepEqual(guardado, antes)
  // Dos etapas con el mismo nombre en inglés siguen siendo dos.
  Object.assign(cards[0].en?.etapas?.['Sonido y voz'] ?? {}, { nombre: 'Script' })
  assert.deepEqual(Object.keys(etapasEnIdioma(guardado, cards)?.docu.etapas ?? {}), ['Script', 'Sonido y voz'])
  assert.equal(etapasEnIdioma(undefined, cards), undefined)
})
