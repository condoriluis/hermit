import { execFile } from 'node:child_process'
import { type Dicho, ErrorConClave, mensaje } from '../../shared/errores.ts'
import { randomUUID } from 'node:crypto'
import { closeSync, fstatSync, openAsBlob, openSync, readSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { falla } from '../http.ts'
import { leer } from '../opciones.ts'
import { enIdioma } from '../textos/index.ts'

/**
 * El cliente del Worker de la nube de Hermit, compartido por las redes que publican desde ahí (Instagram, Facebook):
 * los videos suben a R2 y el Worker los suelta a su hora aunque esta computadora esté apagada.
 */

/**
 * Dónde está el Worker y el secreto que comparte con él, en las variables del usuario de Windows como las llaves. Los
 * escribes tú (la nube del dueño) o los deja `montarNube` al montarla en tu cuenta de Cloudflare.
 */
export const NUBE = 'HERMIT_NUBE'
export const SECRETO = 'HERMIT_NUBE_SECRETO'
/** ¿Ya hay una nube donde esperan los videos? Sin ella, las redes de la nube no se pueden conectar. */
export const hayNube = () => !!leer(NUBE)
/** El Worker no recibe más de 100 MB de una vez: el video va en partes de este tamaño. */
const PARTE = 50 * 1024 * 1024

const execFileP = promisify(execFile)

/** La respuesta cruda del Worker (para lo que no es JSON, como la imagen de un post). */
export async function nubeRespuesta(ruta: string, init: RequestInit = {}): Promise<Response> {
  const url = leer(NUBE)
  if (!url) throw falla(500, 'redes', 'faltaNube')
  return fetch(`${url}${ruta}`, {
    ...init,
    headers: { authorization: `Bearer ${leer(SECRETO)}`, ...(init.headers as Record<string, string> | undefined) }
  }).catch((e) => {
    throw falla(500, 'redes', 'nubeSinLlegar', mensaje(e))
  })
}

/**
 * La respuesta en JSON. El Worker no sabe el idioma: manda su error en español y, desde la versión que las tiene, su `clave`
 * y sus `datos`, con los que se dice en el de ahora. Con una nube de antes, o una clave que esta app no conoce, queda el suyo.
 */
export async function nube<T = unknown>(ruta: string, init: RequestInit = {}): Promise<T> {
  const res = await nubeRespuesta(ruta, init)
  if (init.method === 'HEAD') {
    if (!res.ok) throw falla(500, 'redes', 'nubeRespondio', res.status)
    return null as T
  }
  const json = (await res.json().catch(() => ({}))) as Dicho & { error?: string }
  // Recién montada, Cloudflare responde su página de «aún no hay nada» hasta que estrena la dirección.
  if (res.status === 404 && !json.error) throw falla(500, 'redes', 'nubeEstrenando')
  if (!res.ok)
    throw json.error
      ? new ErrorConClave(enIdioma(json.error, json), json)
      : falla(500, 'redes', 'nubeRespondio', res.status)
  return json as T
}

/** Sube el video a la nube por partes, con el `moov` al principio como lo pide Instagram. */
export async function subir(ref: string, ruta: string) {
  const archivo = await moovAlPrincipio(ruta)
  try {
    const video = await openAsBlob(archivo)
    const { subida } = await nube<{ subida: string }>(`/videos/${ref}`, { method: 'POST' })
    const partes: unknown[] = []
    for (let n = 1, desde = 0; desde < video.size; n++, desde += PARTE)
      partes.push(
        await nube(`/videos/${ref}?subida=${encodeURIComponent(subida)}&parte=${n}`, {
          method: 'PUT',
          body: video.slice(desde, desde + PARTE)
        })
      )
    await nube(`/videos/${ref}?subida=${encodeURIComponent(subida)}`, {
      method: 'POST',
      body: JSON.stringify({ partes })
    })
  } finally {
    if (archivo !== ruta) rmSync(archivo, { force: true })
  }
}

/**
 * Instagram pide el índice del MP4 (`moov`) antes de los datos. Si va al final, se sube una copia que lo mueve, sin
 * recodificar. Cada subida hace la suya, con un nombre que no se repite: Instagram y Facebook suben el mismo video a la
 * vez. La copia hecha la borra `subir`; si FFmpeg falla, la que dejó a medias se borra aquí.
 */
async function moovAlPrincipio(ruta: string) {
  const c = cajas(ruta)
  if (!c.includes('moov') || c.indexOf('moov') < c.indexOf('mdat')) return ruta
  const copia = join(tmpdir(), `hermit-instagram-${randomUUID()}.mp4`)
  try {
    await execFileP('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-i',
      ruta,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      copia
    ])
  } catch (e) {
    rmSync(copia, { force: true })
    throw e
  }
  return copia
}

/** Las cajas de primer nivel del MP4, en orden: `ftyp`, `moov`, `mdat`… */
function cajas(ruta: string) {
  const fd = openSync(ruta, 'r')
  const total = fstatSync(fd).size
  const b = Buffer.alloc(16)
  const tipos: string[] = []
  try {
    for (let pos = 0; pos + 8 <= total && tipos.length < 20; ) {
      readSync(fd, b, 0, 16, pos)
      let n = b.readUInt32BE(0)
      if (n === 1) n = Number(b.readBigUInt64BE(8))
      if (n === 0) n = total - pos
      if (n < 8) break
      tipos.push(b.toString('latin1', 4, 8))
      pos += n
    }
  } finally {
    closeSync(fd)
  }
  return tipos
}
