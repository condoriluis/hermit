import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Investigacion } from '../shared/types.ts'
import { canalDe, contexto, ytdlp } from './pruebas-ideas.ts'

/**
 * Las vistas de los videos largos de Ideas: YouTube abrevia algunas («12 mil»), y yt-dlp solo entiende la abreviatura
 * en inglés. Las respuestas son inventadas, con la forma que da yt-dlp 2026.12.12 a cada diseño de la página.
 */
const { investigar } = await import('./ideas/investigar.ts')
const { resumir } = await import('./ideas/resumen.ts')
const { malLeidas, sinInvestigar } = await import('../shared/ideas.ts')

const enIngles = (args: string[]) => args.includes('youtube:lang=en')
/**
 * Un canal de diez videos largos. `abreviadas`: el diseño nuevo, sin `description` y con «N mil» leído como N en
 * español.
 */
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
  for (const v of bien.videos) v.x = v.vistas / 12_345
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

test('sin conexión no se pierde nada: queda como estaba, con su aviso, y la siguiente lo intenta otra vez', async () => {
  const antes = deAntes()
  const suyos = (inv: Investigacion) => inv.videos.filter((v) => v.canalId === 'UCmal')
  for (const falla of [
    () => new Error('Unable to connect'),
    // La lista en español llega, y la inglesa no.
    (_p: string, args: string[]) => (enIngles(args) ? new Error('Unable to connect') : canal('UCmal', MILES, args)),
    () => new Error('HTTP Error 429: Too Many Requests')
  ]) {
    ytdlp.contesta = falla
    const c = contexto()
    const inv = await investigar(canalDe({ semillas: ['crear videos'] }), deAntes(), c)
    assert.deepEqual(
      suyos(inv).map((v) => v.vistas),
      suyos(antes).map((v) => v.vistas)
    )
    assert.equal(inv.canales.find((x) => x.id === 'UCmal')!.mediana, 12)
    assert.deepEqual([...malLeidas(inv).canales], ['UCmal'])
    assert.ok(c.pasos.some((p) => /1 canal sigue con las vistas mal leídas/.test(p)))
    const r = resumir(inv, canalDe({ semillas: ['crear videos'] })) as { muestra: { malLeidos?: string[] } }
    assert.deepEqual(r.muestra.malLeidos, ['UCmal', 'crear videos'])
  }
})

test('un canal pequeño de verdad se relee una sola vez y conserva su mediana', async () => {
  const pequeno = deAntes()
  const vistas = [100, 110, 120, 120, 120, 120, 130, 140, 150, 900]
  const suyos = pequeno.videos.filter((v) => v.canalId === 'UCmal')
  for (const [i, v] of suyos.entries()) Object.assign(v, { vistas: vistas[i], x: vistas[i] / 120 })
  pequeno.canales.find((c) => c.id === 'UCmal')!.mediana = 120
  pequeno.canales = pequeno.canales.filter((c) => c.id === 'UCmal')
  pequeno.videos = suyos
  ytdlp.contesta = (p) =>
    p.includes('ytsearch')
      ? { entries: [] }
      : {
          channel_id: 'UCmal',
          channel: 'Pequeño',
          entries: vistas.map((v, i) => ({ id: `UCmal-${i}`, title: `Título ${i}`, duration: 600, view_count: v }))
        }
  const perfil = canalDe({ semillas: ['crear videos'] })
  ytdlp.pedidos.length = 0
  const una = await investigar(perfil, pequeno, contexto())
  assert.ok(ytdlp.pedidos.some((p) => p.includes('channel/UCmal')))
  assert.equal(una.canales[0].mediana, 120)
  assert.equal(una.videos.find((v) => v.id === 'UCmal-9')!.x, 7.5)
  assert.equal(malLeidas(una).canales.size, 0)
  ytdlp.pedidos.length = 0
  const dos = await investigar(perfil, una, contexto())
  assert.ok(!ytdlp.pedidos.some((p) => p.includes('channel/UCmal')), 'la segunda vuelta no lo lee otra vez')
  assert.equal(dos.canales[0].mediana, 120)
})

test('una lista mezclada se casa por id: «12 mil», «1,2 M» y 345, y la que falta en inglés queda sin vistas', async () => {
  const es = { a: 12, b: 1_200_000, c: 345, d: 7 }
  // En inglés llega en otro orden, con otros títulos y sin la «d».
  const en = { c: 345, b: 1_200_000, a: 12_000 }
  ytdlp.contesta = (_p, args) => ({
    channel_id: 'UCmezcla',
    channel: 'Mezcla',
    entries: Object.entries(enIngles(args) ? en : es).map(([id, view_count]) => ({
      id,
      title: enIngles(args) ? 'Translated' : `Título ${id}`,
      duration: 600,
      view_count
    }))
  })
  const inv = await investigar(perfil, null, contexto())
  assert.deepEqual(Object.fromEntries(inv.videos.map((v) => [v.id, v.vistas])), { a: 12_000, b: 1_200_000, c: 345 })
  assert.equal(inv.canales[0].mediana, 12_000)
  assert.ok(inv.videos.every((v) => v.titulo === `Título ${v.id}`))
})

test('el video mal leído que ya no sale en su canal se queda sin vistas, no con las malas', async () => {
  ytdlp.contesta = (p, args) => {
    const d = canal('UCmal', MILES, args)
    return p.includes('ytsearch') ? { entries: [] } : { ...d, entries: d.entries.slice(1) }
  }
  const inv = await investigar(canalDe({ semillas: ['crear videos'] }), deAntes(), contexto())
  const v = inv.videos.find((v) => v.id === 'UCmal-0')!
  assert.equal(v.vistas, 0)
  assert.equal(v.x, undefined)
})
