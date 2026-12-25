/**
 * Los adjuntos (`data/attachments`): subir uno, copiar ahí una imagen de la galería y servirlos. Van en su sitio de la
 * tabla (`server/rutas/tabla.ts`).
 */
import { spawn } from 'node:child_process'
import { closeSync, copyFileSync, createReadStream, existsSync, mkdirSync, openSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { z } from 'zod'
import { nombreAdjunto } from '../agent.ts'
import { imagenPieza } from '../piezas.ts'
import { cuerpo as body, falla, guardarCuerpo, json as send } from '../http.ts'
import type { Ruta } from '../rutas.ts'
import { TYPES } from '../servir.ts'
import type { Contexto } from './contexto.ts'

/** Un adjunto solo se enseña si es una imagen, un audio o un video; lo demás, un SVG incluido, se descarga. */
const SE_ENSENA = /^(image\/(?!svg)|audio\/|video\/)/

/**
 * Aparta en `carpeta` un archivo vacío con el nombre `<hora>-<nombre>`, y devuelve su ruta. Lo crea solo si no existe: si
 * otro adjunto ya lo tiene, prueba con el milisegundo siguiente, y así dos nunca se escriben encima.
 */
function apartar(carpeta: string, nombre: string, hora = Date.now()): string {
  for (; ; hora++) {
    const file = join(carpeta, `${hora}-${nombre}`)
    try {
      closeSync(openSync(file, 'wx'))
      return file
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
}

/** El audio en WAV, junto al original y con su misma hora si está libre, con FFmpeg. `null` si no se pudo. */
async function aWav(file: string): Promise<string | null> {
  const [hora, nombre] = basename(file, extname(file)).split(/-(.*)/s)
  const wav = apartar(dirname(file), `${nombre}.wav`, Number(hora))
  const hecho = await new Promise<boolean>((ok) => {
    const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vn', '-c:a', 'pcm_s16le', wav], {
      windowsHide: true
    })
    ffmpeg.on('error', () => ok(false))
    ffmpeg.on('exit', (codigo) => ok(codigo === 0))
  })
  if (hecho) return wav
  rmSync(wav, { force: true })
  return null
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
        if (!pieza) throw falla(404, 'estudio', 'sinImagen')
        mkdirSync(c.ATTACHMENTS, { recursive: true })
        const file = apartar(c.ATTACHMENTS, nombreAdjunto(pieza.archivo.split(/[\\/]/).pop() ?? 'imagen.png'))
        try {
          copyFileSync(pieza.ruta, file)
        } catch (e) {
          rmSync(file, { force: true })
          throw e
        }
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
        const file = apartar(c.ATTACHMENTS, nombreAdjunto(basename(url.searchParams.get('name') ?? 'archivo')))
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
        if (!existsSync(file)) throw falla(404, 'estudio', 'sinAdjunto')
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
