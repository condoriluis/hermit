import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Investigacion, VideoYT } from '../shared/types.ts'
import { canalDe, contexto, ytdlp } from './pruebas-ideas.ts'

/** Qué Shorts se transcriben en una vuelta: cada uno son llamadas a YouTube, que frena a quien pide de más. Datos inventados. */
const { transcribirVideos } = await import('./ideas/transcribir.ts')
const { resumir } = await import('./ideas/resumen.ts')
const { TU_YOUTUBE } = await import('../shared/ideas.ts')

/** 10 canales de 30 Shorts: los `mejores` primeros de cada uno son outliers, y el último canal es el del usuario. */
const shorts = (mejores: number): VideoYT[] =>
  Array.from({ length: 300 }, (_, n) => {
    const canal = Math.floor(n / 30)
    const x = n % 30 < mejores ? 5 : 1
    return {
      id: `s${n}`,
      titulo: `Short ${n}`,
      canal: `@canal${canal}`,
      canalId: `UC${canal}`,
      red: 'youtube',
      vistas: x * 20_000,
      x,
      de: [canal === 9 ? TU_YOUTUBE : 'crear videos'],
      visto: 1
    }
  })
/** Los videos que se le pidieron a YouTube, en orden. Ninguno tiene subtítulos: basta una llamada por video. */
async function pedidos(videos: VideoYT[], buscados: string[] = []) {
  ytdlp.pedidos.length = 0
  ytdlp.contesta = () => ({ subtitles: {}, automatic_captions: {} })
  const c = contexto()
  await transcribirVideos(c.carpeta, videos, { ...c, guardar: () => {} }, new Map(), new Set(buscados))
  return { ids: ytdlp.pedidos.map((p) => /watch\?v=(\w+)/.exec(p)?.[1]), pasos: c.pasos.join('\n') }
}

test('de 300 Shorts se transcriben los outliers, los primeros de una búsqueda y los tuyos', async () => {
  const { ids, pasos } = await pedidos(shorts(2), ['s10', 's11', 's0'])
  // 20 outliers, 2 más de la búsqueda y los 28 tuyos que no son outliers.
  assert.equal(ids.length, 50)
  assert.ok(
    ids.slice(0, 20).every((id) => Number(id!.slice(1)) % 30 < 2),
    'los outliers van primero'
  )
  assert.deepEqual(ids.slice(20, 22), ['s10', 's11'])
  assert.match(pasos, /Transcribo 50 videos/)
  assert.match(pasos, /250 Shorts se quedan sin transcribir: no son outliers/)
  assert.doesNotMatch(pasos, /próxima vuelta/)
})

test('nunca más de 150 Shorts en una vuelta, con los outliers primero', async () => {
  const { ids, pasos } = await pedidos(shorts(14), ['s20'])
  assert.equal(ids.length, 150)
  assert.equal(ids.filter((id) => Number(id!.slice(1)) % 30 < 14).length, 140)
  assert.equal(ids[140], 's20')
  assert.match(pasos, /7 Shorts más esperan a la próxima vuelta/)
})

test('los videos largos no tienen ese tope', async () => {
  const largos = shorts(0).map(({ red, ...v }) => ({ ...v, segundos: 600 }))
  assert.equal((await pedidos(largos)).ids.length, 300)
})

test('un Short sin transcribir no cuenta como «sin voz»', async () => {
  const videos = shorts(2)
  await pedidos(videos)
  assert.ok(videos.every((v) => v.sinVoz === undefined && v.transcrito === undefined))
  const inv: Investigacion = {
    terminos: [{ termino: 'crear videos', red: 'youtube', largos: 30, mediana: 20_000, ids: [], visto: 1 }],
    canales: [],
    videos,
    hecha: 1
  }
  const r = resumir(inv, canalDe({ formato: 'vertical', semillas: ['crear videos'], youtube: '@tuyo' })) as {
    muestra: { sinVoz: number; transcritos: number }
  }
  assert.equal(r.muestra.sinVoz, 0)
  assert.equal(r.muestra.transcritos, 0)
  assert.doesNotMatch(JSON.stringify(r).replace(/"criterios":\{.*?\},"muestra"/, ''), /· sin voz/)
})

test('al que no tiene subtítulos no se le piden otra vez en 7 días, y no le quita el sitio a los que esperan', async (t) => {
  // 180 outliers: 150 entran en la primera vuelta y 30 esperan.
  const videos = shorts(18)
    .filter((v) => v.x === 5)
    .map((v) => ({ ...v, de: ['crear videos'] }))
  const una = await pedidos(videos)
  assert.equal(una.ids.length, 150)
  assert.equal(videos.filter((v) => v.sinSubtitulos).length, 150)
  assert.ok(videos.every((v) => v.sinVoz === undefined && v.transcrito === undefined))
  const dos = await pedidos(videos)
  assert.equal(dos.ids.length, 30)
  assert.ok(dos.ids.every((id) => !una.ids.includes(id)))
  assert.match(dos.pasos, /150 de YouTube no tenían subtítulos: se piden otra vez a los 7 días/)
  assert.equal((await pedidos(videos)).ids.length, 0)
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 7 * 864e5 + 1000 })
  assert.equal((await pedidos(videos)).ids.length, 150)
})

test('lo que falló por la red o porque YouTube frenó no se marca: se pide en la vuelta siguiente', async () => {
  for (const m of ['Unable to connect', 'HTTP Error 429: Too Many Requests', 'Video unavailable']) {
    const videos = shorts(1).slice(0, 1)
    ytdlp.contesta = () => new Error(m)
    const c = contexto()
    await transcribirVideos(c.carpeta, videos, { ...c, guardar: () => {} })
    assert.equal(videos[0].sinSubtitulos, undefined, m)
    assert.equal((await pedidos(videos)).ids.length, 1, m)
  }
})

test('si la pista existe y su archivo no llega, tampoco se marca', async () => {
  const videos = shorts(1).slice(0, 1)
  ytdlp.contesta = () => ({ language: 'es', automatic_captions: { 'es-orig': [{ ext: 'vtt' }] }, subtitles: {} })
  const c = contexto()
  await transcribirVideos(c.carpeta, videos, { ...c, guardar: () => {} })
  assert.equal(videos[0].sinSubtitulos, undefined)
})
