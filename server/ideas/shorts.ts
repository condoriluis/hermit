import { idiomaDe, usuarioDe } from '../../shared/ideas.ts'
import type { Hallado } from './tiktok.ts'
import { correr, correrLista, urlDeCanal } from './youtube.ts'

/**
 * Los Shorts de YouTube para un canal vertical, sin cuenta: la búsqueda y la pestaña Shorts de un canal, con el mismo
 * yt-dlp de los videos largos (`youtube.ts`). De un canal solo se lee esa pestaña: un Short se mide contra los Shorts
 * de su canal, nunca contra sus videos largos.
 *
 * YouTube no da guardados ni compartidos: esos campos quedan sin poner. Las listas solo dan el título, las vistas
 * redondeadas («12 mil», que lee bien `correrLista`) y la portada; la fecha, la duración, los likes y los comentarios
 * salen de la API, si hay llave (`datosDeShorts`), o de la página de cada Short (`leerShort`), que es más lento.
 */

/** El filtro «Tipo: Shorts» del buscador de YouTube. */
const SOLO_SHORTS = 'EgIQCQ=='
const RESULTADOS = 30

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
/** `es` de `es-419`: el idioma como lo llevan los demás videos. */
const lengua = (x: unknown) => (typeof x === 'string' && x ? x.split('-')[0].toLowerCase() : undefined)

/** Dónde se ve una búsqueda de Shorts. */
const urlDeBusqueda = (termino: string, filtro?: string) =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(termino)}${filtro ? `&sp=${encodeURIComponent(filtro)}` : ''}`

/** La pestaña Shorts de un canal: de `@canal`, de su enlace (con o sin `https://`) o de su id `UC…`. */
export function urlDeShorts(ref: string): string | null {
  const r = ref.trim()
  const url = urlDeCanal(/^(www\.|m\.)?youtube\.com\//i.test(r) ? `https://${r}` : r)
  return url && url.replace(/\/videos$/, '/shorts')
}

/** Un Short de una lista, o `null` si no es un Short o no dice sus vistas. `suyo`: el canal, si la lista es la suya. */
function deLista(e: any, suyo?: { id: string; canal: string; nombre: string }): Hallado | null {
  const vistas = num(e?.view_count)
  if (!e?.id || vistas === undefined || !/\/shorts\//.test(e.url ?? '')) return null
  const nombre: string = suyo?.nombre ?? e.channel ?? ''
  const canal: string = suyo?.canal ?? e.uploader_id ?? nombre
  const titulo: string = e.title ?? ''
  const portada = ((e.thumbnails ?? []) as any[]).filter((t) => t?.url).at(-1)?.url
  return {
    video: {
      id: String(e.id),
      red: 'youtube',
      canal,
      // La búsqueda no siempre dice el canal: se queda vacío hasta leerlo (`leerShort`, o la API).
      canalId: suyo?.id ?? e.channel_id ?? '',
      url: `https://www.youtube.com/shorts/${e.id}`,
      titulo,
      idioma: idiomaDe(titulo),
      vistas,
      segundos: num(e.duration)
    },
    autor: { usuario: canal, nombre },
    portada: portada ?? `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`
  }
}
const shortsDe = (d: any, suyo?: Parameters<typeof deLista>[1]) => [
  ...new Map(
    ((d?.entries ?? []) as any[]).flatMap((e) => {
      const h = deLista(e, suyo)
      return h ? [[h.video.id, h] as const] : []
    })
  ).values()
]

/**
 * Los primeros Shorts de una frase en el buscador de YouTube, en su orden. Con su filtro de Shorts; si no trae ninguno,
 * sin filtro, de donde se quedan solo los que son Shorts.
 */
export async function buscarShorts(termino: string, signal: AbortSignal): Promise<Hallado[]> {
  const buscar = async (url: string) =>
    shortsDe(await correrLista(['--flat-playlist', '--playlist-end', String(RESULTADOS), url], signal))
  const filtrados = await buscar(urlDeBusqueda(termino, SOLO_SHORTS))
  return filtrados.length ? filtrados : buscar(urlDeBusqueda(`${termino} #shorts`))
}

export interface CuentaShorts {
  id: string
  nombre: string
  /** Su `@usuario` sin `@`, si el canal lo tiene. */
  usuario?: string
  seguidores?: number
  videos: Hallado[]
}

/** Los últimos 30 Shorts de un canal, por su pestaña Shorts. Si no la tiene, yt-dlp lo dice y falla. */
export async function cuentaShorts(ref: string, signal: AbortSignal): Promise<CuentaShorts> {
  const url = urlDeShorts(ref)
  if (!url) throw new Error('Falta el canal de YouTube.')
  const d = await correrLista(['--flat-playlist', '--playlist-end', '30', url], signal)
  const id: string | undefined = d?.channel_id ?? d?.id
  if (!id) throw new Error(`yt-dlp no devolvió el canal ${ref}.`)
  const nombre: string = d.channel ?? d.uploader ?? String(d.title ?? id).replace(/ - Shorts$/, '')
  const usuario = typeof d.uploader_id === 'string' ? usuarioDe(d.uploader_id) : undefined
  const canal = usuario ? `@${usuario}` : nombre
  return {
    id,
    nombre,
    usuario,
    seguidores: num(d.channel_follower_count),
    videos: shortsDe(d, { id, canal, nombre })
  }
}

/** Lo que las listas no dicen de un Short. Los campos que YouTube no da faltan. */
export interface DatosShort {
  titulo?: string
  canalId?: string
  canal?: string
  fecha?: string
  segundos?: number
  vistas?: number
  likes?: number
  comentarios?: number
  idioma?: string
}

/** `PT1M12S` → 72. */
function duracion(iso?: string) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? '')
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : undefined
}
const sinHuecos = <T extends object>(x: T) =>
  Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)) as T

/**
 * Con la llave de la API: los datos exactos de muchos Shorts, de 50 en 50 (1 unidad cada 50). El que falta ya no
 * está.
 */
export async function datosDeShorts(
  ids: string[],
  llave: string,
  signal: AbortSignal
): Promise<Map<string, DatosShort>> {
  const datos = new Map<string, DatosShort>()
  for (let i = 0; i < ids.length; i += 50) {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&maxResults=50&id=${ids.slice(i, i + 50).join(',')}&key=${encodeURIComponent(llave)}`,
      { signal }
    )
    const json = (await res.json().catch(() => null)) as { items?: any[]; error?: { message?: string } } | null
    if (!res.ok)
      throw new Error(
        `La API de YouTube respondió ${res.status}${json?.error?.message ? `: ${json.error.message}` : ''}`
      )
    const n = (s?: string) => (s === undefined ? undefined : Number(s))
    for (const it of json?.items ?? [])
      datos.set(
        it.id,
        sinHuecos({
          titulo: it.snippet?.title,
          canalId: it.snippet?.channelId,
          canal: it.snippet?.channelTitle,
          fecha: it.snippet?.publishedAt?.slice(0, 10),
          segundos: duracion(it.contentDetails?.duration),
          vistas: n(it.statistics?.viewCount),
          likes: n(it.statistics?.likeCount),
          comentarios: n(it.statistics?.commentCount),
          idioma: lengua(it.snippet?.defaultAudioLanguage)
        })
      )
  }
  return datos
}

/** Sin llave: lo mismo de un solo Short, leyendo su página. */
export async function leerShort(id: string, signal: AbortSignal): Promise<DatosShort> {
  const d = await correr(
    ['--skip-download', '--no-playlist', '--ignore-no-formats-error', `https://www.youtube.com/watch?v=${id}`],
    signal
  )
  const f: string | undefined = d.upload_date
  return sinHuecos({
    titulo: d.title ?? undefined,
    canalId: d.channel_id ?? undefined,
    canal: d.uploader_id ?? d.channel ?? undefined,
    fecha: f?.length === 8 ? `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6)}` : undefined,
    segundos: num(d.duration),
    vistas: num(d.view_count),
    likes: num(d.like_count),
    comentarios: num(d.comment_count),
    idioma: lengua(d.language)
  })
}
