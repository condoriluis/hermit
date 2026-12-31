import { createReadStream, statSync, type Stats } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, extname } from 'node:path'
import { IMAGE_TYPES } from './agent.ts'
import { falla, responderError } from './http.ts'
import { cspAjena } from './origen.ts'

/** El tipo de cada archivo que se manda, por su extensión. */
export const TYPES: Record<string, string> = {
  ...IMAGE_TYPES,
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  // La vista en vivo del editor es una página con su script, que carga además lo que tenga al lado.
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
}

/**
 * Manda un archivo del disco. Los videos se piden por tramos para poder adelantarlos. Va con su fecha y su huella (tamaño
 * y fecha al milisegundo, como nginx): con `no-cache`, el navegador pregunta cada vez si cambió y, si no, se le contesta
 * 304 sin volver a mandarlo. La vista en vivo carga así cientos de MB de `public/` sin bajarlos en cada recarga. Con
 * `descarga`, el navegador lo guarda con ese nombre en vez de abrirlo. El HTML y los SVG, que los hace un agente o vienen
 * de fuera, van aislados (`cspAjena`).
 */
export function servir(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  cache = 'max-age=31536000, immutable',
  descarga?: string
): true {
  let st: Stats
  try {
    st = statSync(file)
  } catch {
    return responderError(res, falla(404, 'galerias', 'noExiste'))
  }
  const { size } = st
  const etag = `"${size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`
  const fecha = st.mtime.toUTCString()
  // La ruta lleva `?t=<mtime>`: si el archivo cambia, cambia la URL. La de la vista en vivo no: esa pregunta.
  const tipo = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream'
  const validar = { etag, 'last-modified': fecha, 'cache-control': cache, ...cspAjena(tipo, req.headers.host) }
  const tiene = req.headers['if-none-match']
  if (
    tiene
      ? tiene.split(/\s*,\s*/).some((e) => e === '*' || e.replace(/^W\//, '') === etag)
      : req.headers['if-modified-since'] === fecha
  ) {
    res.writeHead(304, validar)
    res.end()
    return true
  }
  const head: Record<string, string> = {
    'content-type': tipo,
    'accept-ranges': 'bytes',
    ...validar
  }
  if (descarga) {
    // Un nombre de archivo, sin rutas ni lo que Windows no deja; las tildes van aparte, que la cabecera es ASCII.
    const nombre = basename(descarga.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-')) || basename(file)
    head['content-disposition'] =
      `attachment; filename="${nombre.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(nombre)}`
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
  // Un tramo de lo que el navegador ya tiene a medias (`If-Range`) solo vale si el archivo no cambió; si cambió, va entero.
  const otro = req.headers['if-range'] && req.headers['if-range'] !== etag && req.headers['if-range'] !== fecha
  if (!range || (!range[1] && !range[2]) || otro) {
    res.writeHead(200, { ...head, 'content-length': size })
    createReadStream(file).pipe(res)
    return true
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
  if (start > end) {
    res.writeHead(416, { 'content-range': `bytes */${size}` })
    res.end()
    return true
  }
  res.writeHead(206, { ...head, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${size}` })
  createReadStream(file, { start, end }).pipe(res)
  return true
}
