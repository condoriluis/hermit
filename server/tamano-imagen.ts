/**
 * El tamaño de una imagen sin abrirla entera: lee la cabecera (PNG IHDR, JPEG SOF, WebP VP8/VP8L/VP8X, GIF) y
 * devuelve su ancho y alto. `undefined` si no se pudo leer o el formato no se reconoce. Las galerías lo usan para
 * dibujar la tarjeta con su proporción real desde el primer cuadro, sin el salto que da medirla al cargar.
 * Cada versión de un archivo se lee una vez.
 */
import { closeSync, fstatSync, openSync, readSync, statSync } from 'node:fs'

/** Cuántos archivos recuerda cada `porVersion`. Pasado el tope se olvida el que lleva más tiempo, y se vuelve a leer. */
const MAX_RECORDADOS = 20_000
/** Un archivo que cambió hace menos de esto puede cambiar otra vez sin mover su fecha (exFAT la guarda de 2 en 2 s). */
const RECIENTE = 2000

/**
 * Lo que se lee de un archivo, leído una vez por versión: su ruta, su tamaño y su fecha. De cada ruta solo se recuerda la
 * última, y nada de lo que no se dejó leer (lo que lanza `leer`) ni de lo que acaba de cambiar.
 */
export function porVersion<T>(leer: (ruta: string) => T, max = MAX_RECORDADOS): (ruta: string) => T | undefined {
  const recordados = new Map<string, { size: number; t: number; valor: T }>()
  return (ruta) => {
    try {
      // La fecha, antes de leer: si cambia a la vez, lo leído queda con la de antes y no vale para la siguiente.
      const { size, mtimeMs: t } = statSync(ruta)
      const ya = recordados.get(ruta)
      if (ya?.size === size && ya.t === t) return ya.valor
      recordados.delete(ruta)
      const valor = leer(ruta)
      if (Date.now() - t >= RECIENTE) recordados.set(ruta, { size, t, valor })
      // Un `Map` va por orden de llegada: el primero es el más viejo.
      const [viejo] = recordados.size > max ? recordados.keys() : []
      if (viejo !== undefined) recordados.delete(viejo)
      return valor
    } catch {
      recordados.delete(ruta)
      return undefined
    }
  }
}

/** Lo que se lee del principio, de menos a más: el tamaño casi siempre está al inicio; en una foto, detrás de su EXIF. */
const TROZOS = [4, 64, 512].map((k) => k * 1024)

export const tamImagen = porVersion(leerTamano)

function leerTamano(ruta: string): { ancho: number; alto: number } | undefined {
  const fd = openSync(ruta, 'r')
  try {
    const { size } = fstatSync(fd)
    for (const trozo of TROZOS) {
      const b = Buffer.alloc(Math.min(size, trozo))
      readSync(fd, b, 0, b.length, 0)
      const tam = medir(b)
      if (tam || size <= trozo) return tam
    }
    return undefined
  } finally {
    closeSync(fd)
  }
}

function medir(b: Buffer): { ancho: number; alto: number } | undefined {
  // PNG: firma 8 bytes y luego la cabecera IHDR con ancho y alto de 4 bytes cada uno.
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) {
    return { ancho: b.readUInt32BE(16), alto: b.readUInt32BE(20) }
  }
  // GIF: «GIF8», ancho y alto de 2 bytes en little-endian.
  if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') {
    return { ancho: b.readUInt16LE(6), alto: b.readUInt16LE(8) }
  }
  // WebP: «RIFF» + tamaño + «WEBP» + formato.
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const f = b.toString('ascii', 12, 16)
    if (f === 'VP8 ') return { ancho: b.readUInt16LE(26) & 0x3fff, alto: b.readUInt16LE(28) & 0x3fff }
    if (f === 'VP8L') {
      const x = b.readUInt32LE(21)
      return { ancho: (x & 0x3fff) + 1, alto: ((x >> 14) & 0x3fff) + 1 }
    }
    if (f === 'VP8X') return { ancho: (b.readUIntLE(24, 3) & 0xffffff) + 1, alto: (b.readUIntLE(27, 3) & 0xffffff) + 1 }
  }
  // JPEG: SOI y luego segmentos hasta el SOF, que lleva alto y ancho.
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return undefined
      const marca = b[i + 1]
      // SOF0-SOF15 menos DHT, JPG y DAC: ahí están alto y ancho.
      if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc) {
        return { alto: b.readUInt16BE(i + 5), ancho: b.readUInt16BE(i + 7) }
      }
      i += 2 + b.readUInt16BE(i + 2)
    }
  }
  return undefined
}
