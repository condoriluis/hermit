import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import test from 'node:test'
import { buscarReferenciasYoutube } from './youtube-referencias.ts'

test('compara largos con otros videos maduros de su canal, sin filtros de veinte minutos ni CTR inventado', async (t) => {
  const base = resolve('data')
  mkdirSync(base, { recursive: true })
  const dir = mkdtempSync(join(base, 'prueba-youtube-referencias-'))
  // Sin tu carpeta de trabajo real: las referencias guardadas de Ideas no deben colarse en la prueba.
  process.env.HERMIT_TRABAJO = join(dir, 'trabajo')
  t.after(() => {
    delete process.env.HERMIT_TRABAJO
    assert.ok(dir.startsWith(base + sep))
    rmSync(dir, { recursive: true, force: true })
  })
  const video = (id: string, vistas: number, duration = 'PT6M', publishedAt = '2025-01-01T00:00:00Z') => ({
    id,
    snippet: { title: 'Editor con Claude', channelTitle: 'Canal de prueba', channelId: 'canal', publishedAt },
    statistics: { viewCount: String(vistas) },
    contentDetails: { duration }
  })
  const objetivo = video('referencia1', 1000)
  const muestra = [
    objetivo,
    ...Array.from({ length: 8 }, (_, i) => video(`video00000${i}`, 100)),
    video('corto000001', 999999, 'PT30S'),
    video('nuevo000001', 999999, 'PT6M', new Date().toISOString())
  ]
  let busquedas = 0
  const resultado = await buscarReferenciasYoutube(
    dir,
    ['Claude editor', 'Claude video', 'Consulta ignorada'],
    async (recurso, params) => {
      if (recurso === 'search') {
        busquedas++
        assert.equal(params.videoDuration, undefined)
        return { items: [{ id: { videoId: objetivo.id } }] }
      }
      if (recurso === 'channels')
        return { items: [{ id: 'canal', contentDetails: { relatedPlaylists: { uploads: 'subidas' } } }] }
      if (recurso === 'playlistItems') {
        assert.equal(params.playlistId, 'subidas')
        return { items: muestra.map((v) => ({ contentDetails: { videoId: v.id } })) }
      }
      return { items: params.id === objetivo.id ? [objetivo] : muestra }
    }
  )
  assert.equal(busquedas, 2)
  assert.equal(resultado.referencias.length, 1)
  assert.equal(resultado.referencias[0].muestra, 8)
  assert.equal(resultado.referencias[0].x, 10)
  assert.ok(resultado.limites.some((l) => l.texto.includes('CTR')))
})

test('no asigna múltiplos con muestras pequeñas y explica búsquedas fallidas', async (t) => {
  process.env.HERMIT_TRABAJO = join(resolve('data', 'sin-investigacion-prueba'), 'trabajo')
  t.after(() => delete process.env.HERMIT_TRABAJO)
  let testBusqueda = 0
  const resultado = await buscarReferenciasYoutube(
    resolve('data/sin-investigacion-prueba'),
    ['Claude', 'Otra consulta'],
    async (recurso) => {
      if (recurso === 'search') {
        if (!testBusqueda++) return { items: [{ id: { videoId: 'referencia1' } }] }
        throw new Error('Cuota')
      }
      if (recurso === 'videos')
        return {
          items: [
            {
              id: 'referencia1',
              snippet: { title: 'Claude', channelId: 'canal', channelTitle: 'Canal', publishedAt: '2025-01-01' },
              statistics: { viewCount: '1000' },
              contentDetails: { duration: 'PT6M' }
            }
          ]
        }
      if (recurso === 'channels')
        return { items: [{ id: 'canal', contentDetails: { relatedPlaylists: { uploads: 'subidas' } } }] }
      return { items: [{ contentDetails: { videoId: 'referencia1' } }] }
    }
  )
  assert.equal(resultado.referencias[0].x, undefined)
  assert.equal(resultado.referencias[0].muestra, 0)
  assert.ok(resultado.limites.some((l) => l.texto.includes('Otra consulta')))
})

test('los comparables se buscan en el idioma de la pieza; sin él, en español', async () => {
  for (const [idioma, relevanceLanguage] of [
    [undefined, 'es'],
    ['es-419', 'es'],
    ['en', 'en']
  ] as const) {
    const busquedas: unknown[] = []
    const api = async (recurso: string, params: Record<string, string>) => {
      if (recurso === 'search') busquedas.push(params)
      return {}
    }
    await assert.rejects(buscarReferenciasYoutube(resolve('data/sin-investigacion-prueba'), ['editor'], api, idioma))
    const siempre = { part: 'snippet', type: 'video', q: 'editor', maxResults: '12', order: 'relevance' }
    assert.deepEqual(busquedas, [{ ...siempre, relevanceLanguage }])
  }
})
