import { open, stat } from 'node:fs/promises'
import { type Dicho, errorDe } from '../shared/errores.ts'
import { type IdiomaPieza, langDe } from '../shared/idioma.ts'
import type { DatosYoutube, EstadoSubidaYoutube } from '../shared/youtube.ts'
import { falla } from './http.ts'

/**
 * Subida reanudable de YouTube: lee solo 8 MiB cada vez y guarda la sesión antes de mandar el archivo. Al reintentar,
 * pregunta cuántos bytes recibió Google (o si ya terminó), para no repetir videos cuando se pierde la última respuesta.
 * La URL de la sesión se queda en el servidor; la interfaz recibe solo el avance y el enlace del video terminado.
 */
export interface SubidaYoutube extends EstadoSubidaYoutube {
  url?: string
  /** Con qué se dice `error` en otro idioma. Va aparte porque aquí `datos` son los de la publicación. */
  errorDicho?: Dicho
  datos: DatosSubida
  ruta?: string
  cardId?: string
  huella?: string
  miniaturaPuesta?: boolean
}

/**
 * Lo que se publica, con el idioma de la pieza. Se decide una vez, al crear la subida, y se guarda con ella: al actualizarla
 * va el mismo aunque su hilo ya no esté. Sin él (lo de antes), español.
 */
export type DatosSubida = DatosYoutube & { idioma?: IdiomaPieza }

const BLOQUE = 8 * 1024 * 1024

/** Anota en la subida por qué falló, con lo que hace falta para decirlo en el idioma que tenga la app al leerlo. */
export function anotarError(subida: SubidaYoutube, e: unknown) {
  const { error, ...suyo } = errorDe(e)
  subida.error = error
  if (suyo.clave) subida.errorDicho = suyo
  else delete subida.errorDicho
}

export function sinError(subida: SubidaYoutube) {
  delete subida.error
  delete subida.errorDicho
}

/**
 * Título, descripción e idioma, el de la pieza: sin decirlo, YouTube marcó en inglés el audio de videos en español. Al
 * actualizar, lo que no se manda se borra, así que subir y programar usan esta misma forma.
 */
export const snippetYoutube = (d: DatosSubida) => ({
  title: d.titulo,
  description: d.descripcion,
  categoryId: '28',
  defaultLanguage: langDe(d.idioma ?? 'es-419'),
  defaultAudioLanguage: langDe(d.idioma ?? 'es-419')
})

export async function subirYoutube(
  ruta: string,
  subida: SubidaYoutube,
  token: () => Promise<string>,
  guardar: () => void
) {
  const original = await stat(ruta)
  if (original.size !== subida.total) throw falla(500, 'youtube', 'tamanoCambio')
  if (subida.url && !sesionGoogle(subida.url)) throw falla(500, 'youtube', 'sesionInvalida')
  const pedir = async (url: string, init: RequestInit) =>
    fetch(url, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${await token()}` },
      signal: AbortSignal.timeout(120_000)
    })
  const terminar = async (res: Response) => {
    const json = (await res.json()) as { id?: string }
    if (!json.id) throw falla(500, 'youtube', 'sinEnlace')
    subida.id = json.id
    subida.enviados = subida.total
    subida.estado = 'terminado'
    sinError(subida)
    delete subida.url
    guardar()
  }
  const avance = (res: Response) => {
    const rango = res.headers.get('range')
    if (rango && !/^bytes=0-\d+$/.test(rango)) throw falla(500, 'youtube', 'avanceIlegible')
    const enviados = rango ? Number(rango.split('-')[1]) + 1 : 0
    if (enviados > subida.total) throw falla(500, 'youtube', 'tamanoDistinto')
    subida.enviados = enviados
    guardar()
  }
  const comprobar = async () => {
    const res = await pedir(subida.url!, {
      method: 'PUT',
      headers: { 'content-length': '0', 'content-range': `bytes */${subida.total}` }
    })
    if (res.ok) await terminar(res)
    else if (res.status === 308) avance(res)
    else if (res.status === 404 || res.status === 410) {
      delete subida.url
      subida.enviados = 0
      guardar()
      throw falla(500, 'youtube', 'sesionVencida')
    } else throw await errorYoutube(res)
  }

  if (subida.url) {
    await comprobar()
    if (subida.estado === 'terminado') return
  } else {
    const d = subida.datos
    const res = await pedir(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json; charset=UTF-8',
          'x-upload-content-length': String(subida.total),
          'x-upload-content-type': 'video/mp4'
        },
        body: JSON.stringify({
          snippet: snippetYoutube(d),
          status: {
            privacyStatus: d.cuando ? 'private' : d.privacidad,
            selfDeclaredMadeForKids: d.infantil,
            containsSyntheticMedia: d.sintetico
          }
        })
      }
    )
    if (!res.ok) throw await errorYoutube(res)
    const url = res.headers.get('location')
    // La sesión lleva la autorización: nunca se envía a otro dominio ni se expone en un error.
    if (!url || !sesionGoogle(url)) throw falla(500, 'youtube', 'sinSesion')
    subida.url = url
    subida.enviados = 0
    guardar()
  }
  if (!sesionGoogle(subida.url!)) throw falla(500, 'youtube', 'sesionInvalida')
  const archivo = await open(ruta, 'r')
  try {
    let fallos = 0
    while (subida.enviados < subida.total) {
      const actual = await archivo.stat()
      if (actual.size !== original.size || actual.mtimeMs !== original.mtimeMs)
        throw falla(500, 'youtube', 'cambioSubiendo')
      const desde = subida.enviados
      const bytes = Buffer.alloc(Math.min(BLOQUE, subida.total - desde))
      const { bytesRead } = await archivo.read(bytes, 0, bytes.length, desde)
      if (bytesRead !== bytes.length) throw falla(500, 'youtube', 'cambioSubiendo')
      let res: Response
      try {
        res = await pedir(subida.url!, {
          method: 'PUT',
          headers: {
            'content-type': 'video/mp4',
            'content-length': String(bytes.length),
            'content-range': `bytes ${desde}-${desde + bytes.length - 1}/${subida.total}`
          },
          body: new Uint8Array(bytes)
        })
      } catch {
        if (++fallos > 3) throw falla(500, 'youtube', 'corteAlSubir')
        await comprobar()
        if (subida.estado === 'terminado') return
        continue
      }
      if (res.ok) return await terminar(res)
      if (res.status === 308) {
        avance(res)
        if (subida.enviados <= desde) throw falla(500, 'youtube', 'bloqueSinConfirmar')
        fallos = 0
      } else if (res.status === 429 || res.status >= 500) {
        if (++fallos > 3) throw await errorYoutube(res)
        await new Promise((r) => setTimeout(r, fallos * 1000))
        await comprobar()
        if (subida.estado === 'terminado') return
      } else throw await errorYoutube(res)
    }
    await comprobar()
    if (subida.estado !== 'terminado') throw falla(500, 'youtube', 'videoSinConfirmar')
  } finally {
    await archivo.close()
  }
}

function sesionGoogle(url: string) {
  try {
    const u = new URL(url)
    return (
      u.protocol === 'https:' &&
      u.hostname === 'www.googleapis.com' &&
      u.pathname === '/upload/youtube/v3/videos' &&
      !u.username &&
      !u.password
    )
  } catch {
    return false
  }
}

/** Traduce fallos sin incluir URLs de sesión ni credenciales. */
export async function errorYoutube(res: Response): Promise<Error> {
  const json = (await res.json().catch(() => null)) as { error?: { errors?: { reason?: string }[] } } | null
  const motivo = json?.error?.errors?.[0]?.reason
  if (res.status === 401) return falla(500, 'youtube', 'autorizacionCaducada')
  if (motivo === 'quotaExceeded' || motivo === 'uploadLimitExceeded') return falla(500, 'youtube', 'limiteSubidas')
  if (motivo === 'youtubeSignupRequired') return falla(500, 'youtube', 'googleSinCanal')
  if (res.status === 403) return falla(500, 'youtube', 'subidaNegada')
  return falla(500, 'youtube', 'respondio', res.status, motivo && /^[a-zA-Z]+$/.test(motivo) ? motivo : '')
}
