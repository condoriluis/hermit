/**
 * El sonido de un clip al revés para la vista previa: el navegador no reproduce hacia atrás, y un clip entero
 * decodificado ocupa unos 23 MB por minuto. Aquí FFmpeg da un bloque de pocos segundos ya al revés y a su velocidad, con
 * los filtros de `unir.py` (`areverse`, luego `atempo`); `web/src/sonido-reves.ts` pide los que van a sonar y los empalma.
 *
 *   GET /api/recortes/reves?<proyecto>&src=<archivo>&desde=&hasta=&velocidad=  → WAV de los segundos `desde`–`hasta` de
 *                                          la fuente (`server/recortes.ts` comprueba que el archivo es del proyecto)
 *
 * Dos FFmpeg a la vez en todo el servidor, y nada queda en el disco. Si el navegador se va (paró o recorre la línea), el
 * suyo se para; el que espera su turno no llega a empezar.
 */
import { spawn } from 'node:child_process'
import type { ServerResponse } from 'node:http'
import { errorDe } from '../shared/errores.ts'
import { falla, json, responderError } from './http.ts'
import { fila, tieneAudio } from './medios.ts'

/** Lo más que dura un bloque, en segundos de salida: los de la vista previa son de 5. */
export const MAX_BLOQUE = 6
/** Un bloque sale en décimas de segundo; con un disco dormido o la máquina llena, hasta aquí se le espera. */
const TOPE = 20_000

const turnos = fila(2)

export type PedidoReves = { desde: number; hasta: number; velocidad: number }

/** El bloque que pide la dirección, o qué tiene mal. */
export function leerPedido(q: URLSearchParams): PedidoReves | ReturnType<typeof errorDe> {
  const num = (k: string) => Number(q.get(k) || Number.NaN)
  const [desde, hasta] = [num('desde'), num('hasta')]
  const velocidad = q.has('velocidad') ? num('velocidad') : 1
  if (!(desde >= 0) || !(hasta > desde) || !Number.isFinite(hasta)) return errorDe(falla(400, 'exportar', 'sinTramo'))
  if (!(velocidad >= 0.25 && velocidad <= 4)) return errorDe(falla(400, 'exportar', 'velocidadFuera'))
  if ((hasta - desde) / velocidad > MAX_BLOQUE) return errorDe(falla(400, 'exportar', 'bloqueLargo', MAX_BLOQUE))
  return { desde, hasta, velocidad }
}

/** `atempo` va de 0,5 a 2: fuera de ahí, dos seguidos (`_atempo_chain` de `unir.py`). */
function tempo(velocidad: number): string[] {
  if (Math.abs(velocidad - 1) <= 0.01) return []
  const medio = velocidad > 2 ? 2 : velocidad < 0.5 ? 0.5 : 1
  return [...(medio === 1 ? [] : [`atempo=${medio}`]), `atempo=${(velocidad / medio).toFixed(4)}`]
}

/** Lo que FFmpeg recibe para sacar el bloque por su salida. */
export function argsReves(ruta: string, { desde, hasta, velocidad }: PedidoReves): string[] {
  // Busca un poco antes y corta con `atrim`: el primer paquete de AAC tras una búsqueda no sale entero.
  const antes = Math.min(desde, 0.5)
  const largo = (hasta - desde).toFixed(3)
  const filtros = [
    `atrim=start=${antes.toFixed(3)}:duration=${largo}`,
    'asetpts=PTS-STARTPTS',
    // Si el archivo acaba antes, silencio hasta el final del bloque: al revés, va delante.
    `apad=whole_dur=${largo}`,
    'areverse',
    ...tempo(velocidad)
  ]
  // Con los canales de la fuente: pasar un mono a estéreo aquí lo bajaría 3 dB frente a los clips hacia delante.
  return [
    ...['-v', 'error', '-nostdin', '-ss', (desde - antes).toFixed(3), '-t', (hasta - desde + antes).toFixed(3)],
    ...['-i', ruta, '-map', '0:a:0', '-af', filtros.join(',')],
    ...['-ar', '48000', '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1']
  ]
}

/** El bloque en WAV, o `null` si FFmpeg no pudo. Se para si `res` se cierra. */
function sacar(ruta: string, pedido: PedidoReves, res: ServerResponse): Promise<Buffer | null> {
  return new Promise((listo) => {
    const proc = spawn('ffmpeg', argsReves(ruta, pedido), {
      windowsHide: true,
      timeout: TOPE,
      stdio: ['ignore', 'pipe', 'ignore']
    })
    const parar = () => proc.kill()
    res.once('close', parar)
    const trozos: Buffer[] = []
    proc.stdout.on('data', (t: Buffer) => trozos.push(t))
    const acabar = (wav: Buffer | null) => {
      res.off('close', parar)
      listo(wav)
    }
    proc.on('error', () => acabar(null))
    proc.on('close', (codigo) => acabar(codigo === 0 && trozos.length ? Buffer.concat(trozos) : null))
  })
}

/** Contesta el bloque de `ruta` que piden los parámetros. */
export async function servirReves(res: ServerResponse, ruta: string, q: URLSearchParams): Promise<true> {
  const pedido = leerPedido(q)
  if ('error' in pedido) return json(res, 400, pedido)
  if (!(await tieneAudio(ruta).catch(() => false)))
    return responderError(res, falla(404, 'exportar', 'archivoSinSonido'))
  const wav = await turnos(async () => (res.closed ? null : sacar(ruta, pedido, res)))
  // El navegador se fue: no hay a quién contestar.
  if (res.closed) return true
  if (!wav) return responderError(res, falla(500, 'exportar', 'sonidoIlegible'))
  res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'cache-control': 'no-store' })
  res.end(wav)
  return true
}
