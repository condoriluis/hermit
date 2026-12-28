import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import type { Investigacion, VideoYT } from '../shared/types.ts'
import { canalDe, casa, contexto, edge, red, ytdlp } from './pruebas-ideas.ts'

/**
 * Los Shorts de YouTube como una red más de un canal vertical de Ideas. Las respuestas son inventadas, con la forma que
 * da yt-dlp 2026.12.12: una lista de Shorts solo trae id, enlace, título, vistas abreviadas y portada.
 */
const { investigarVertical } = await import('./ideas/investigar-vertical.ts')
const { urlDeShorts } = await import('./ideas/shorts.ts')
const { resumir } = await import('./ideas/resumen.ts')
const { herramientasIdeas } = await import('./ideas/mcp.ts')
const { ideas } = await import('./ideas/index.ts')
const { origenes, redDeReferencia, sinInvestigar, TU_YOUTUBE, urlVertical, usuarioDe } = await import(
  '../shared/ideas.ts'
)

const UC = 'UCaaaaaaaaaaaaaaaaaaaaaa'
const TUYO = 'UCbbbbbbbbbbbbbbbbbbbbbb'
const NICHO = { formato: 'vertical' as const, semillas: ['crear videos con ia'] }
/** Las vistas de los Shorts de un canal, en miles: su mediana es 20 mil, y el último es un outlier de 10×. */
const MILES = [18, 19, 20, 20, 20, 20, 21, 22, 200]
const short = (id: string, vistas: number) => ({
  id,
  url: `https://www.youtube.com/shorts/${id}`,
  title: `Así creo mis videos ${id}`,
  view_count: vistas,
  thumbnails: []
})
const enIngles = (args: string[]) => args.includes('youtube:lang=en')
const pestana = (id: string, args: string[]) => ({
  id,
  channel_id: id,
  channel: `Canal ${id.slice(2, 5)}`,
  uploader_id: `@canal.${id.slice(2, 5)}`,
  channel_follower_count: 5000,
  entries: MILES.map((m, i) => short(`${id.slice(2, 5)}${i}`, enIngles(args) ? m * 1000 : m))
})
/** YouTube: la búsqueda trae dos Shorts del canal y un video largo; TikTok no contesta. */
function youtube(pedido: string, args: string[]): unknown {
  if (pedido.includes('/results?'))
    return {
      entries: [
        short('aaa8', enIngles(args) ? 200_000 : 200),
        short('aaa7', enIngles(args) ? 22_000 : 22),
        { id: 'largo', url: 'https://www.youtube.com/watch?v=largo', title: 'Un video largo', view_count: 9_000_000 }
      ]
    }
  if (pedido.includes('/shorts')) return pestana(pedido.includes('tuyo') ? TUYO : UC, args)
  if (pedido.includes('player_client')) return { subtitles: {}, automatic_captions: {} }
  if (pedido.includes('/watch?v='))
    return {
      title: 'Así creo mis videos',
      channel_id: UC,
      uploader_id: '@canal.aaa',
      upload_date: '20261201',
      duration: 42,
      view_count: 201_234,
      like_count: 9000,
      comment_count: 400,
      language: 'es-419'
    }
  return new Error('sin red')
}
const de = (inv: Investigacion, id: string) => inv.videos.find((v) => v.id === id)!

for (const [caso, hay] of [
  ['sin navegador en el equipo', false],
  ['con un navegador que no abre', true]
] as const)
  test(`sin TikTok ni Instagram, ${caso}: la investigación se hace con los Shorts y dice qué falta`, async () => {
    Object.assign(edge, { hay, abiertos: 0 })
    ytdlp.pedidos.length = 0
    ytdlp.contesta = youtube
    const c = contexto()
    const inv = await investigarVertical(canalDe(NICHO), null, c).finally(() => (edge.hay = false))
    assert.equal(edge.abiertos > 0, hay)
    assert.deepEqual(
      inv.terminos.map((t) => [t.termino, t.red, t.largos, t.cortado]),
      [['crear videos con ia', 'youtube', 2, undefined]]
    )
    const [cuenta] = inv.canales
    assert.equal(cuenta.red, 'youtube')
    assert.equal(cuenta.usuario, 'canal.aaa')
    assert.equal(cuenta.mediana, 20_000)
    assert.ok(inv.hecha)
    assert.ok(!de(inv, 'largo'), 'un video largo no entra')
    assert.ok(!ytdlp.pedidos.some((p) => /\/videos( |$)/.test(p)), 'no se leen los videos largos del canal')
    const pasos = c.pasos.join('\n')
    assert.match(pasos, /Sin el token de Meta, Instagram no se investiga/)
    assert.match(pasos, /No pude buscar «crear videos con ia» en TikTok/)
    const r = JSON.parse(JSON.stringify(resumir(inv, canalDe(NICHO)))) as { muestra: { sinBuscar: object } }
    assert.deepEqual(r.muestra.sinBuscar, { tiktok: NICHO.semillas, instagram: NICHO.semillas })
  })

test('un Short se mide contra los Shorts de su canal, y lo que YouTube no da falta: no es cero', async () => {
  ytdlp.contesta = youtube
  const inv = await investigarVertical(canalDe(NICHO), null, contexto())
  const mejor = de(inv, 'aaa8')
  assert.equal(mejor.vistas, 201_234)
  assert.equal(mejor.x, 201_234 / 20_000)
  assert.equal(mejor.fecha, '2026-12-01')
  assert.equal(mejor.comentarios, 400)
  assert.ok(!('guardados' in mejor) && !('compartidos' in mejor))
  const texto = JSON.stringify(resumir(inv, canalDe(NICHO)))
  const fila = JSON.stringify(resumir(inv, canalDe(NICHO))).match(/"[^"]*aaa8[^"]*"/)?.[0] ?? ''
  assert.match(texto, /aaa8/)
  assert.doesNotMatch(fila, /guard\/mil|comp\/mil/)
})

test('con la llave de la API, los datos salen de ella; si falla, la vuelta sigue sin ella', async () => {
  ytdlp.contesta = youtube
  red.contesta = (url) => {
    if (!url.includes('googleapis.com/youtube/v3/videos')) return null
    const ids = new URL(url).searchParams.get('id')!.split(',')
    return Response.json({
      items: ids.map((id) => ({
        id,
        snippet: { title: 'De la API', channelId: UC, channelTitle: 'Canal aaa', publishedAt: '2026-11-01T00:00:00Z' },
        statistics: { viewCount: id === 'aaa8' ? '200500' : '20100' },
        contentDetails: { duration: 'PT1M12S' }
      }))
    })
  }
  const inv = await investigarVertical(canalDe(NICHO), null, contexto('llave-inventada'))
  assert.equal(de(inv, 'aaa0').segundos, 72)
  assert.equal(de(inv, 'aaa8').vistas, 200_500)
  assert.ok(!('likes' in de(inv, 'aaa8')))
  red.contesta = (url) => (url.includes('googleapis') ? Response.json({ error: {} }, { status: 403 }) : null)
  const c = contexto('llave-inventada')
  const sin = await investigarVertical(canalDe(NICHO), null, c)
  red.contesta = () => null
  assert.equal(sin.canales[0].mediana, 20_000)
  assert.equal(c.pasos.filter((p) => p.includes('La API de YouTube falló')).length, 1)
})

test('una referencia puede ser un canal de YouTube, como enlace, y tu canal mide tu piso', async () => {
  assert.equal(redDeReferencia('https://www.youtube.com/@Canal.Uno'), 'youtube')
  assert.equal(redDeReferencia('youtube.com/@canal'), 'youtube')
  assert.equal(redDeReferencia('@canal'), 'tiktok')
  assert.equal(redDeReferencia('instagram.com/canal'), 'instagram')
  assert.equal(usuarioDe('https://www.youtube.com/@Canal.Uno/shorts'), 'canal.uno')
  assert.equal(urlDeShorts('youtube.com/@uno'), 'https://youtube.com/@uno/shorts')
  assert.equal(urlDeShorts('@uno'), 'https://www.youtube.com/@uno/shorts')
  assert.equal(urlDeShorts(UC), `https://www.youtube.com/channel/${UC}/shorts`)
  assert.equal(urlVertical({ id: 'aaa8', canal: '@x', red: 'youtube' }), 'https://www.youtube.com/shorts/aaa8')

  const perfil = canalDe({ formato: 'vertical', youtube: '@tuyo', referencias: ['youtube.com/@uno'] })
  assert.ok(origenes(perfil).has(TU_YOUTUBE))
  assert.deepEqual(sinInvestigar(null, perfil), ['youtube.com/@uno', TU_YOUTUBE])
  ytdlp.contesta = youtube
  const inv = await investigarVertical(perfil, null, contexto())
  const porId = new Map(inv.canales.map((c) => [c.id, c]))
  assert.equal(porId.get(TUYO)!.propio, true)
  assert.equal(porId.get(TUYO)!.mediana, 20_000)
  assert.equal(porId.get(UC)!.de, 'youtube.com/@uno')
  assert.deepEqual(sinInvestigar(inv, perfil), [])
})

/** Una investigación de antes de los Shorts, recién hecha en TikTok. */
function deAntes(): Investigacion {
  const visto = Date.now()
  const videos: VideoYT[] = MILES.map((m, i) => ({
    id: `tt${i}`,
    titulo: 'Así creo mis videos con ia',
    canal: '@alguien',
    canalId: 'alguien',
    red: 'tiktok',
    vistas: m * 1000,
    guardados: 100,
    compartidos: 10,
    x: m / 20,
    de: NICHO.semillas,
    visto,
    sinVoz: true,
    transcrito: visto
  }))
  return {
    terminos: [
      { termino: NICHO.semillas[0], red: 'tiktok', largos: 9, mediana: 20_000, ids: ['tt8'], visto },
      { termino: NICHO.semillas[0], red: 'instagram', largos: 0, mediana: 0, ids: [], visto }
    ],
    canales: [
      {
        id: 'alguien',
        nombre: 'Alguien',
        url: 'https://www.tiktok.com/@alguien',
        usuario: 'alguien',
        red: 'tiktok',
        mediana: 20_000,
        videos: 9,
        de: NICHO.semillas[0],
        visto
      }
    ],
    videos,
    hecha: visto
  }
}

test('una investigación guardada antes sigue, y la vuelta siguiente le suma solo los Shorts', async () => {
  ytdlp.pedidos.length = 0
  ytdlp.contesta = youtube
  const antes = deAntes()
  const inv = await investigarVertical(canalDe(NICHO), antes, contexto())
  assert.deepEqual(inv.terminos.map((t) => t.red).sort(), ['instagram', 'tiktok', 'youtube'])
  assert.deepEqual(de(inv, 'tt8'), de(antes, 'tt8'))
  assert.equal(inv.canales.find((c) => c.id === 'alguien')!.visto, antes.canales[0].visto)
  assert.ok(!ytdlp.pedidos.some((p) => p.includes('tiktok.com/@alguien ')), 'la cuenta reciente no se lee otra vez')
  // Los Shorts, sin guardados, no bajan la mediana de guardados de los demás.
  const guardados = (i: Investigacion) =>
    JSON.stringify(resumir(i, canalDe(NICHO))).match(/"guardadosPorMil[^,}]*/g)?.[0]
  assert.equal(guardados(inv), guardados(antes))
})

test('si YouTube tampoco contesta, la investigación falla y lo dice', async () => {
  ytdlp.contesta = () => new Error('sin red')
  const c = contexto()
  await assert.rejects(investigarVertical(canalDe(NICHO), null, c))
  for (const donde of ['TikTok', 'YouTube'])
    assert.match(c.pasos.join('\n'), new RegExp(`No pude buscar «crear videos con ia» en ${donde}`))
})

test('el gancho dicho de un Short son sus primeros 3 segundos, de sus subtítulos', async () => {
  ytdlp.contesta = (pedido, args) => {
    if (pedido.includes('player_client'))
      return { language: 'es', automatic_captions: { 'es-orig': [{ ext: 'vtt' }] }, subtitles: {} }
    if (pedido.includes('--load-info-json')) {
      const info = args[args.indexOf('--load-info-json') + 1]
      const clave = args[args.indexOf('--sub-langs') + 1]
      const vtt = `WEBVTT\n\n00:00:00.000 --> 00:00:02.500\nDeja de grabar así.\n\n00:00:10.000 --> 00:00:14.000\nEsto ya no es el gancho.\n`
      writeFileSync(join(info, '..', `${basename(info, '.info.json')}.${clave}.vtt`), vtt)
      return {}
    }
    return youtube(pedido, args)
  }
  const c = contexto()
  const inv = await investigarVertical(canalDe(NICHO), null, c)
  assert.equal(de(inv, 'aaa8').gancho, 'Deja de grabar así.')
  assert.ok(existsSync(join(c.carpeta, 'transcripciones', 'aaa8.json')))
})

test('el perfil guarda tu canal de YouTube, y solo en uno vertical', async () => {
  const s = ideas(casa, { list: () => [] } as never, () => {})
  const guardar = async (c: object) => {
    const cuerpo = Object.assign(Readable.from([Buffer.from(JSON.stringify(c))]), { method: 'POST', headers: {} })
    let dicho = ''
    const res = { writeHead: () => res, setHeader: () => {}, end: (t: string) => void (dicho = String(t)) }
    await s.api(cuerpo as never, res as never, new URL('http://x/api/ideas/canales'))
    return JSON.parse(dicho) as { id: string; youtube?: string }
  }
  try {
    const v = await guardar({ nombre: 'Vertical', formato: 'vertical', youtube: ' @tuyo ' })
    assert.equal(v.youtube, '@tuyo')
    const enDisco = JSON.parse(readFileSync(join(casa, 'trabajo', 'ideas', v.id, 'canal.json'), 'utf8'))
    assert.equal(enDisco.youtube, '@tuyo')
    assert.equal((await guardar({ nombre: 'Largo', youtube: '@tuyo' })).youtube, undefined)
  } finally {
    s.cerrar()
  }
})

test('el agente busca Shorts y lee un canal, sin guardados inventados', async () => {
  ytdlp.contesta = youtube
  const cwd = join(casa, 'trabajo', 'ideas', 'agente')
  mkdirSync(cwd, { recursive: true })
  writeFileSync(join(cwd, 'canal.json'), JSON.stringify(canalDe(NICHO)))
  const mcp = herramientasIdeas(cwd).ideas.instance as unknown as {
    _registeredTools: Record<string, { handler: (a: object, e: object) => Promise<{ content: { text: string }[] }> }>
  }
  const usar = async (n: string, a: object) => (await mcp._registeredTools[n].handler(a, {})).content[0].text
  const buscado = await usar('buscar_shorts', { termino: 'crear videos con ia' })
  assert.match(buscado, /2 Shorts · mediana/)
  assert.match(buscado, /aaa8/)
  assert.doesNotMatch(buscado, /guard|comp\/mil|undefined|NaN/)
  const cuenta = await usar('cuenta_youtube', { canal: '@uno' })
  assert.match(cuenta, /@canal\.aaa/)
  assert.match(cuenta, /10(\.0)?×/)
})
