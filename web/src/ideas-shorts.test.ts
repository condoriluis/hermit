import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Canal, Investigacion, RedVertical } from '../../shared/types.ts'
import { redesDe } from './IdeasBase.tsx'
import { Busquedas, Canales, MalLeidas, SinBuscar } from './IdeasInvestigacion.tsx'

/**
 * Los Shorts en la página de un canal vertical de Ideas, con datos inventados: su logo, su enlace y lo que falta por
 * buscar.
 */
const canal: Canal = {
  id: 'uno',
  nombre: 'Uno',
  formato: 'vertical',
  publico: '',
  meta: '',
  semillas: ['crear videos'],
  vecinos: [],
  referencias: [],
  creado: 0
}
const busqueda = (red: RedVertical) => ({ termino: 'crear videos', red, largos: 9, mediana: 20_000, ids: [], visto: 1 })
const cuenta = (id: string, usuario?: string) => ({
  id,
  nombre: 'Canal Uno',
  url: `https://www.youtube.com/channel/${id}/shorts`,
  usuario,
  red: 'youtube' as const,
  mediana: 20_000,
  videos: 9,
  de: 'crear videos',
  visto: 1
})
const inv = (...redes: RedVertical[]): Investigacion => ({
  terminos: redes.map(busqueda),
  canales: [cuenta('UC1', 'uno'), cuenta('UC2')],
  videos: [],
  hecha: 1
})
const dibujar = (e: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(e)

test('las búsquedas de Shorts van en su fila, con el enlace a YouTube', () => {
  const html = dibujar(
    createElement(Busquedas, { inv: inv('youtube', 'tiktok', 'instagram'), vertical: true, onFiltro: () => {} })
  )
  assert.match(html, /9 Shorts/)
  assert.match(html, /youtube\.com\/results\?search_query=crear%20videos/)
  assert.ok(html.indexOf('buscar en TikTok') < html.indexOf('buscar en Instagram'))
  assert.ok(html.indexOf('buscar en Instagram') < html.indexOf('buscar en YouTube Shorts'))
})

test('un canal de YouTube enlaza a sus Shorts, tenga o no @usuario', () => {
  const html = dibujar(createElement(Canales, { inv: inv('youtube'), vertical: true }))
  assert.match(html, /href="https:\/\/www\.youtube\.com\/channel\/UC1\/shorts"[^>]*>@uno</)
  assert.match(html, /href="https:\/\/www\.youtube\.com\/channel\/UC2\/shorts"[^>]*>Canal Uno</)
})

test('la página dice qué redes faltan por buscar y cómo conectarlas', () => {
  const con = (i: Investigacion, meta: boolean) => dibujar(createElement(SinBuscar, { canal, inv: i, meta }))
  const soloShorts = con(inv('youtube'), false)
  assert.match(soloShorts, /Aún sin buscar en TikTok: inicia sesión/)
  assert.match(soloShorts, /Aún sin buscar en Instagram: pon el token de Meta/)
  assert.doesNotMatch(soloShorts, /YouTube Shorts/)
  assert.match(con(inv('tiktok', 'instagram'), true), /Aún sin buscar en YouTube Shorts: no necesita cuenta/)
  assert.equal(con(inv('tiktok', 'instagram', 'youtube'), true), '')
})

test('un canal de videos largos avisa de las vistas mal leídas, y deja de avisar cuando se leen bien', () => {
  const largo = (completas?: boolean): Investigacion => ({
    terminos: [],
    canales: [{ id: 'UC1', nombre: 'Uno', url: '', mediana: 12, videos: 9, de: 'x', visto: 1, completas }],
    videos: [{ id: 'a', titulo: '', canal: 'Uno', canalId: 'UC1', vistas: 12, segundos: 600, de: ['x'], visto: 1 }]
  })
  assert.match(dibujar(createElement(MalLeidas, { inv: largo() })), /Las vistas de 1 canal pueden estar mal/)
  assert.equal(dibujar(createElement(MalLeidas, { inv: largo(true) })), '')
})

test('una idea dice en qué redes publicarla', () => {
  assert.equal(redesDe('youtube'), 'YouTube Shorts')
  assert.equal(redesDe('todas'), 'TikTok, Instagram y YouTube Shorts')
  assert.equal(redesDe('ambas'), 'TikTok e Instagram')
  assert.equal(redesDe(), 'TikTok e Instagram')
})
