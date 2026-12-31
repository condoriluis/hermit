import { existsSync } from 'node:fs'
import { extname } from 'node:path'

/** La etapa que espera algo del usuario y todavía no lo tiene: qué pide, con qué glob y si es su voz. */
export interface Espera {
  etapa: string
  archivo: string
  voz: boolean
}

/** Un vídeo que el usuario puede entregar para una etapa que pide `cam_raw.*`: el agente lo renombra. */
const VIDEO = /\.(mp4|mov|m4v|mkv|webm|avi)$/i

/**
 * Si el mensaje ya trae el archivo que la etapa espera: una ruta absoluta que existe (el compositor y la zona de entrega
 * la mandan entre comillas) y con la extensión que pide su glob. Para `cam_raw.*`, vale cualquier vídeo, venga con el
 * nombre que venga: el agente lo copia al nombre de la etapa.
 */
export function traeArchivo(texto: string, espera: Espera): boolean {
  const ext = extname(espera.archivo).toLowerCase()
  const video = espera.archivo.endsWith('.*')
  const ruta = /["']((?:[A-Za-z]:[\\/]|\/)[^"'\n]+?)["']|((?:[A-Za-z]:[\\/]|\/)[^\s"'<>]+)/g
  for (const m of texto.matchAll(ruta)) {
    const archivo = m[1] ?? m[2]
    if (!existsSync(archivo)) continue
    if (video ? VIDEO.test(archivo) : ext ? archivo.toLowerCase().endsWith(ext) : true) return true
  }
  return false
}
