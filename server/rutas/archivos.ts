/**
 * Los adjuntos (`data/attachments`): subir uno, copiar ahí una imagen de la galería y servirlos. Van en su sitio de la
 * tabla (`server/rutas/tabla.ts`).
 */
import { spawn } from 'node:child_process'
import { copyFileSync, createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { z } from 'zod'
import { nombreAdjunto } from '../agent.ts'
import { imagenPieza } from '../piezas.ts'
import { cuerpo as body, guardarCuerpo, json as send } from '../http.ts'
import type { Ruta } from '../rutas.ts'
import { TYPES } from '../servir.ts'
import type { Contexto } from './contexto.ts'

/** Un adjunto solo se enseña si es una imagen, un audio o un video; lo demás, un SVG incluido, se descarga. */
const SE_ENSENA = /^(image\/(?!svg)|audio\/|video\/)/

/** El audio en WAV, junto al original, con FFmpeg. `null` si no se pudo. */
function aWav(file: string): Promise<string | null> {
  const wav = `${file.slice(0, file.length - extname(file).length)}.wav`
  return new Promise((ok) => {
    const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vn', '-c:a', 'pcm_s16le', wav], {
      windowsHide: true
    })
    ffmpeg.on('error', () => ok(null))
    ffmpeg.on('exit', (codigo) => ok(codigo === 0 ? wav : null))
  })
}

/** El tope de un adjunto (decisión del dueño): un video largo cabe; lo que pasa se corta mientras llega, con 413. */
const MAX_ADJUNTO = 2 * 1024 ** 3

/** La imagen de la galería que se adjunta (`ElegirImagen.tsx`). */
const Pieza = z.object({ ruta: z.string().optional() })

/** Solo arma cierres: no toca el contexto hasta que llega una petición. */
export function rutasArchivos(c: Contexto): Ruta[] {
  return [
    // Una imagen de «Mis imágenes» como adjunto: se copia a `data/attachments` y vuelve con su `path`, igual que una
    // subida. Solo entra lo que la galería lista como imagen terminada; ninguna otra ruta del disco se acepta.
    {
      nombre: 'archivos.adjuntar-pieza',
      metodo: 'POST',
      ruta: '/api/piezas/adjuntar',
      manejador: async ({ req, res }) => {
        const { ruta } = await body(req, Pieza)
        const pieza = imagenPieza(c.cards(), c.sessions, ruta ?? '')
        if (!pieza) return send(res, 404, { error: 'Esa imagen ya no está.' })
        mkdirSync(c.ATTACHMENTS, { recursive: true })
        const file = join(
          c.ATTACHMENTS,
          `${Date.now()}-${nombreAdjunto(pieza.archivo.split(/[\\/]/).pop() ?? 'imagen.png')}`
        )
        copyFileSync(pieza.ruta, file)
        send(res, 200, { path: file, size: statSync(file).size })
        return true
      }
    },

    {
      nombre: 'archivos.subir',
      metodo: 'POST',
      ruta: '/api/upload',
      manejador: async ({ req, res, url }) => {
        mkdirSync(c.ATTACHMENTS, { recursive: true })
        const file = join(
          c.ATTACHMENTS,
          `${Date.now()}-${nombreAdjunto(basename(url.searchParams.get('name') ?? 'archivo'))}`
        )
        await guardarCuerpo(req, file, { max: MAX_ADJUNTO })
        // `wav`: la voz de una etapa que pide un WAV, como la grabó el celular (m4a, mp3…). Si FFmpeg no puede, va tal cual.
        const wav = url.searchParams.has('wav') && extname(file).toLowerCase() !== '.wav' ? await aWav(file) : null
        send(res, 200, { path: wav ?? file })
        return true
      }
    },

    // Los adjuntos, para dibujarlos en el composer y en el mensaje, y oír en el panel de etapas lo que se entregó. Solo
    // sirve lo de `data/attachments`. Con su tamaño: sin él, un audio no sabe cuánto dura.
    {
      nombre: 'archivos.adjunto',
      metodo: 'GET',
      ruta: /^\/api\/attachments\/([^/]+)$/,
      manejador: ({ res, p: a }) => {
        const file = join(c.ATTACHMENTS, basename(decodeURIComponent(a[0])))
        if (!existsSync(file)) return (send(res, 404, { error: 'No existe' }), true)
        const tipo = TYPES[extname(file).toLowerCase()] ?? ''
        res.writeHead(200, {
          'content-type': SE_ENSENA.test(tipo) ? tipo : 'application/octet-stream',
          'content-length': statSync(file).size,
          'cache-control': 'max-age=31536000, immutable'
        })
        createReadStream(file).pipe(res)
        return true
      }
    }
  ]
}
