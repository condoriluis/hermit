import { spawn } from 'node:child_process'
import { duracionEInicio } from '../medios.ts'
import { BANDERAS, rutaPythonHermit } from '../requisitos.ts'
import { matarArbol } from '../rpc-lineas.ts'
import { explicarFalloLive } from './enlaces.ts'
import { candidatosMuxados, type FormatoStream, type StreamElegido } from './streams.ts'

/** Duración e inicio de un trozo del buffer o de un clip; ceros si ffprobe no lo lee (aún a medio escribir). */
export const medirTrozo = (ruta: string) => duracionEInicio(ruta).catch(() => ({ dur: 0, inicio: 0 }))

/** FFmpeg sin detener el servidor: su código de salida y lo que dijo por stderr (`''` si ni arrancó). */
export function correrFfmpeg(args: string[]): Promise<{ status: number | null; stderr: string }> {
  return new Promise((listo) => {
    const p = spawn('ffmpeg', args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    p.stderr.on('data', (d) => (stderr += d))
    p.on('error', () => listo({ status: null, stderr: '' }))
    p.on('close', (status) => listo({ status, stderr }))
  })
}

/**
 * La edad del contenido más nuevo del directo, en ms, leída del manifiesto HLS: con `EXT-X-PROGRAM-DATE-TIME`
 * es exacta (hora del último segmento + su duración); sin ella se estima con el target-duration, que es lo
 * que tarda como mucho en publicarse el segmento completo más reciente. 0 si no se puede saber: en ese caso
 * no se compensa nada y el audio queda como estaba.
 */
export async function latenciaBordeMs(url: string | undefined, headers?: Record<string, string>): Promise<number> {
  if (!url || !/m3u8/i.test(url)) return 0
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) })
    if (!res.ok) return 0
    const texto = await res.text()
    let target = 0
    let pdt = 0
    let dur = 0
    const segmentos: { pdt: number; dur: number }[] = []
    for (const l of texto.split('\n')) {
      const t = l.trim()
      if (t.startsWith('#EXT-X-TARGETDURATION:')) target = Number(t.slice(22)) || 0
      else if (t.startsWith('#EXT-X-PROGRAM-DATE-TIME:')) pdt = Date.parse(t.slice(25)) || 0
      else if (t.startsWith('#EXTINF:')) dur = Number(t.slice(8).split(',')[0]) || 0
      else if (t && !t.startsWith('#')) {
        if (pdt) segmentos.push({ pdt, dur })
        pdt = 0
        dur = 0
      }
    }
    const ultimo = segmentos.at(-1)
    if (ultimo) {
      const edad = Date.now() - (ultimo.pdt + ultimo.dur * 1000)
      if (edad > 400 && edad < 60_000) return Math.round(edad)
    }
    // Sin hora de programa: el último segmento completo terminó hace ~un target-duration como mucho.
    if (target > 0 && target < 30) return Math.round(target * 1000)
    return 0
  } catch {
    return 0
  }
}

/**
 * ¿La entrada trae pista de audio? yt-dlp a veces no la declara (el FLV muxado de TikTok dice `acodec: null`
 * y sí la trae): se le pregunta a ffprobe, que lee los primeros paquetes del live. Si ffprobe no está o el
 * live no suelta datos a tiempo, cuenta como que no hay: nunca se empeora lo que ya funcionaba.
 */
function tienePistaAudio(url: string, headers?: Record<string, string>): Promise<boolean> {
  return new Promise((ok) => {
    const args = ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0']
    if (headers && Object.keys(headers).length) {
      args.push(
        '-headers',
        Object.entries(headers)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\r\n')
      )
    }
    args.push(url)
    const p = spawn('ffprobe', args, { windowsHide: true })
    let salida = ''
    let listo = false
    const cerrar = (si: boolean) => {
      if (listo) return
      listo = true
      clearTimeout(reloj)
      matarArbol(p, true)
      ok(si)
    }
    const reloj = setTimeout(() => cerrar(false), 12_000)
    p.stdout.on('data', (d) => {
      salida += d
      if (/audio/.test(salida)) cerrar(true)
    })
    p.on('error', () => cerrar(false))
    p.on('close', () => cerrar(/audio/.test(salida)))
  })
}

/** La primera entrada candidata que de verdad traiga audio, comprobado con ffprobe (yt-dlp miente a veces). */
export async function muxadoConAudio(
  info: { formats?: FormatoStream[] },
  e: StreamElegido
): Promise<FormatoStream | undefined> {
  const probadas = new Set<string>()
  for (const f of candidatosMuxados(info.formats, e).slice(0, 3)) {
    if (probadas.has(f.url!)) continue
    probadas.add(f.url!)
    if (await tienePistaAudio(f.url!, f.http_headers)) return f
  }
  return undefined
}

/** yt-dlp como módulo del Python de Hermit (como en fuente.py), con un cliente de reserva si YouTube frena. */
export function ytdlpInfo(url: string, args: string[] = []): Promise<{ info?: any; error?: string }> {
  return new Promise((ok) => {
    const py = rutaPythonHermit()
    if (!py) return ok({ error: 'No está el Python de Hermit: instálalo en Opciones → Herramientas.' })
    const p = spawn(
      py,
      [...BANDERAS, '-m', 'yt_dlp', '-j', '--no-warnings', '--socket-timeout', '30', ...args, url],
      { windowsHide: true }
    )
    let salida = ''
    let fallo = ''
    const reloj = setTimeout(() => {
      matarArbol(p, true)
      ok({ error: 'El directo tardó demasiado en responder: puede que esté caído o saturado. Inténtalo de nuevo.' })
    }, 60_000)
    p.stdout.on('data', (d) => (salida += d))
    p.stderr.on('data', (d) => (fallo += d))
    p.on('error', (e) => (clearTimeout(reloj), ok({ error: e.message })))
    p.on('close', (c) => {
      clearTimeout(reloj)
      if (c !== 0) return ok({ error: explicarFalloLive(fallo || salida) })
      try {
        ok({ info: JSON.parse(salida) })
      } catch {
        ok({ error: 'El directo no devolvió su información: inténtalo de nuevo.' })
      }
    })
  })
}
