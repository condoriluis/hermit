import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import type { ServerPush, VivoSegmento } from '../shared/types.ts'
import { ponerTexto } from '../web/src/envivo.ts'

/**
 * Un live simulado de punta a punta: el Python de Hermit, ffmpeg y ffprobe son programas de Node que no salen a la red.
 * Cada WAV lleva escrito cuántas frases «se dicen» en él. En Windows un `.js` no se puede correr como `.exe`.
 */
test('un live con 600 frases abierto tarde sigue creciendo', {
  skip: process.platform === 'win32',
  timeout: 40_000
}, async (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-en-vivo-'))
  const bin = join(raiz, 'bin')
  process.env.APPDATA = raiz
  process.env.LOCALAPPDATA = raiz
  process.env.PATH = bin + delimiter + process.env.PATH
  const { rutas } = await import('./almacenamiento.ts')
  const python = join(rutas().pythonHermit, 'x-hermit', 'python', 'bin')
  assert.ok(python.startsWith(raiz), 'el Python simulado no toca el de esta computadora')
  for (const dir of [bin, python, join(raiz, 'skills', 'video-base', 'scripts')]) mkdirSync(dir, { recursive: true })
  const programa = (ruta: string, codigo: string) => {
    writeFileSync(ruta, `#!${process.execPath}\n${codigo}`)
    chmodSync(ruta, 0o755)
  }
  const info = {
    id: 'x',
    title: 'Prueba',
    is_live: true,
    formats: [
      { url: 'http://127.0.0.1:9/x.m3u8', protocol: 'm3u8_native', vcodec: 'avc1', acodec: 'mp4a', height: 720 }
    ]
  }
  programa(
    join(python, 'python3'),
    `if (process.argv.includes('yt_dlp')) console.log(${JSON.stringify(JSON.stringify(info))})
else require('node:readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const n = Number(require('node:fs').readFileSync(JSON.parse(l).wav, 'utf8'))
  const segmentos = Array.from({ length: n }, (_, i) => ({ start: i, end: i + 1, text: 'frase ' + i }))
  console.log(JSON.stringify({ ok: true, segmentos }))
})`
  )
  programa(join(bin, 'ffmpeg'), 'setInterval(() => {}, 1000)')
  programa(join(bin, 'ffprobe'), `console.log('{"format":{"duration":"20","start_time":"0"}}')`)
  writeFileSync(join(raiz, 'skills', 'video-base', 'scripts', 'en_vivo.py'), '')

  const { enVivo } = await import('./en-vivo.ts')
  const { carpetaTrabajo } = await import('./trabajo.ts')
  const pushes: Extract<ServerPush, { type: 'envivo-texto' }>[] = []
  let llego = () => {}
  const vivo = enVivo(raiz, (p) => {
    if (p.type === 'envivo-texto') pushes.push(p)
    llego()
  })
  t.after(() => {
    vivo.cerrar()
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5 })
  })
  const pedir = async (method: string, body?: unknown) => {
    const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { method, headers: {} })
    let salida = ''
    const res = { writeHead: () => res, end: (s: string) => (salida = s) }
    await vivo.api(req as unknown as IncomingMessage, res as unknown as ServerResponse, '/api/en-vivo')
    return JSON.parse(salida)
  }
  const conectado = await pedir('POST', { url: 'http://127.0.0.1:9/directo' })
  assert.ok(conectado.id, JSON.stringify(conectado))
  const clips = join(carpetaTrabajo(raiz), 'video-clips')
  const voz = join(clips, readdirSync(clips)[0], 'voz')
  /** Un trozo de voz ya cerrado por ffmpeg, y el aviso con sus frases. */
  const decir = async (wav: string, frases: number) => {
    const cuantos = pushes.length
    writeFileSync(join(voz, wav), String(frases))
    utimesSync(join(voz, wav), 1, 1)
    while (pushes.length === cuantos) await new Promise<void>((ok) => (llego = ok))
    return pushes[cuantos]
  }

  await decir('voz-00000.wav', 600)
  // Aquí se abre la página: lee el estado, y luego le llega la frase siguiente.
  const texto = (await pedir('GET')).vivo.texto as VivoSegmento[]
  const nueva = await decir('voz-00001.wav', 1)
  assert.equal(nueva.desde, 600)
  assert.equal(ponerTexto(texto, nueva).length, 601)
})
