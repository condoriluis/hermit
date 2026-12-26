import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Investigacion } from '../shared/types.ts'
import { canalDe, contexto, ytdlp } from './pruebas-ideas.ts'

/**
 * Las vistas de los videos largos de Ideas: YouTube abrevia algunas («12 mil»), y yt-dlp solo entiende la abreviatura en
 * inglés. Las respuestas son inventadas, con la forma que da yt-dlp 2026.12.12 a cada diseño de la página.
 */
const { investigar } = await import('./ideas/investigar.ts')
const { malLeidas, sinInvestigar } = await import('../shared/ideas.ts')

const enIngles = (args: string[]) => args.includes('youtube:lang=en')
/** Un canal de diez videos largos. `abreviadas`: el diseño nuevo, sin `description` y con «N mil» leído como N en español. */
function canal(id: string, miles: number[], args: string[], abreviadas = true) {
  return {
    channel_id: id,
    channel: `Canal ${id}`,
    entries: miles.map((m, i) => ({
      id: `${id}-${i}`,
      title: `Título ${i}`,
      duration: 600,
      ...(abreviadas ? {} : { description: null }),
      view_count: !abreviadas ? m * 1000 + 345 : enIngles(args) ? m * 1000 : m
    }))
  }
}
const MILES = [10, 11, 12, 12, 12, 12, 13, 14, 15, 90]
const perfil = canalDe({ referencias: ['@uno'] })

test('«12 mil» son 12 mil vistas: la lista abreviada se lee también en inglés', async () => {
  ytdlp.pedidos.length = 0
  ytdlp.contesta = (_p, args) => canal('UCuno', MILES, args)
  const inv = await investigar(perfil, null, contexto())
  assert.equal(inv.canales[0].mediana, 12_000)
  const mejor = inv.videos.find((v) => v.id === 'UCuno-9')!
  assert.equal(mejor.vistas, 90_000)
  assert.equal(mejor.x, 7.5)
  assert.equal(mejor.titulo, 'Título 9')
  assert.equal(ytdlp.pedidos.filter((p) => p.includes('/videos')).length, 2)
})

test('con las vistas enteras no se pide nada de más', async () => {
  ytdlp.pedidos.length = 0
  ytdlp.contesta = (_p, args) => {
    const d = canal('UCuno', MILES, args, false)
    d.entries[0].view_count = 345
    return d
  }
  const inv = await investigar(perfil, null, contexto())
  assert.equal(inv.videos.find((v) => v.id === 'UCuno-0')!.vistas, 345)
  assert.equal(ytdlp.pedidos.filter((p) => p.includes('/videos')).length, 1)
})

/** Una investigación de antes, recién hecha: `UCmal` con «12 mil» leído como 12, y `UCbien` con sus cifras exactas. */
function deAntes(): Investigacion {
  const visto = Date.now()
  const uno = (id: string, vistas: number[], de: string) => ({
    canal: { id, nombre: id, url: `https://www.youtube.com/channel/${id}`, mediana: 12, videos: 10, de, visto },
    videos: vistas.map((v, i) => ({
      id: `${id}-${i}`,
      titulo: `Título ${i}`,
      canal: id,
      canalId: id,
      vistas: v,
      segundos: 600,
      x: v / 12,
      de: [de],
      visto
    }))
  })
  const mal = uno('UCmal', MILES, 'crear videos')
  const bien = uno('UCbien', [345, ...MILES.slice(1).map((m) => m * 1000 + 345)], 'crear videos')
  bien.canal.mediana = 12_345
  return {
    terminos: [{ termino: 'crear videos', largos: 10, mediana: 12, ids: ['UCmal-1', 'UCmal-2'], visto }],
    canales: [mal.canal, bien.canal],
    videos: [...mal.videos, ...bien.videos],
    hecha: visto
  }
}

test('lo mal leído de una investigación guardada se reconoce, y lo bueno se queda', () => {
  const mal = malLeidas(deAntes())
  assert.deepEqual([...mal.canales], ['UCmal'])
  assert.deepEqual([...mal.terminos], ['crear videos'])
  assert.deepEqual(sinInvestigar(deAntes(), canalDe({ semillas: ['crear videos'] })), ['crear videos'])
})

test('la vuelta siguiente mide otra vez lo mal leído, sin mezclarlo ni repetir lo bueno', async () => {
  ytdlp.pedidos.length = 0
  ytdlp.contesta = (p, args) => (p.includes('ytsearch') ? { entries: [] } : canal('UCmal', MILES, args))
  const c = contexto()
  const inv = await investigar(canalDe({ semillas: ['crear videos'] }), deAntes(), c)
  const canales = new Map(inv.canales.map((x) => [x.id, x]))
  assert.equal(canales.get('UCmal')!.mediana, 12_000)
  assert.equal(canales.get('UCbien')!.mediana, 12_345)
  assert.equal(inv.videos.find((v) => v.id === 'UCmal-9')!.x, 7.5)
  assert.ok(!ytdlp.pedidos.some((p) => p.includes('channel/UCbien')), 'lo bueno y reciente no se lee otra vez')
  assert.ok(c.pasos.some((p) => /Leo otra vez 1 canal/.test(p)))
  assert.equal(malLeidas(inv).canales.size, 0)
})

test('un canal mal leído que ya no se puede leer queda sin medir', async () => {
  ytdlp.contesta = (p) => (p.includes('ytsearch') ? { entries: [] } : new Error('This channel does not exist'))
  const inv = await investigar(canalDe({ semillas: ['crear videos'] }), deAntes(), contexto())
  assert.ok(inv.videos.filter((v) => v.canalId === 'UCmal').every((v) => v.x === undefined))
})
