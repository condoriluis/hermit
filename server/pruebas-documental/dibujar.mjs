// Dibuja los pedidos de una lista (personas y escenas) en Chrome sin pantalla y los deja en imagen o en video.
//
//   node server/pruebas-documental/dibujar.mjs <pedidos.json>
//
// Cada pedido: { que: "persona" | "escena", w, h, salida, … } (ver `taller.html`). `salida`: .png o .jpg (un cuadro), .mp4
// (`fps`) o .webm con transparencia. Pide lo que ya pide Hermit: Node, FFmpeg y Chrome (o Edge). No instala ni baja nada.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buscarChrome } from '../../skills/video-base/scripts/chrome.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const pedidos = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const TIPOS = {
  '.js': 'text/javascript',
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg'
}
let ff = null,
  listo,
  mal
const fin = new Promise((a, b) => {
  listo = a
  mal = b
})

function abrir(k) {
  const p = pedidos[k],
    e = extname(p.salida)
  mkdirSync(dirname(p.salida), { recursive: true })
  const al =
    e === '.webm'
      ? [
          '-c:v',
          'libvpx-vp9',
          '-pix_fmt',
          'yuva420p',
          '-b:v',
          '0',
          '-crf',
          '24',
          '-row-mt',
          '1',
          '-deadline',
          'good',
          '-cpu-used',
          '5',
          '-auto-alt-ref',
          '0',
          '-g',
          '30'
        ]
      : e === '.mp4'
        ? [
            '-c:v',
            'libx264',
            '-crf',
            '15',
            '-preset',
            'veryfast',
            '-pix_fmt',
            'yuv420p',
            '-g',
            '30',
            '-color_range',
            'tv',
            '-colorspace',
            'bt709',
            '-color_primaries',
            'bt709',
            '-color_trc',
            'bt709'
          ]
        : ['-frames:v', '1', ...(e === '.jpg' ? ['-q:v', '2'] : [])]
  // `sin_premul`: el recorte, como lo deja matte.py (el color ya multiplicado por el alfa).
  const vf = ['vflip', ...(p.filtro ? [p.filtro] : [])].join(',')
  ff = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      `${p.w}x${p.h}`,
      '-r',
      String(p.fps || 30),
      '-i',
      '-',
      '-vf',
      vf,
      ...al,
      p.salida
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] }
  )
  ff.k = k
}

const srv = createServer((q, r) => {
  const [ruta, que] = q.url.split('?')
  if (q.method === 'GET') {
    if (ruta === '/pedidos') return r.end(JSON.stringify(pedidos))
    if (ruta.startsWith('/disco/')) {
      r.setHeader('content-type', TIPOS[extname(ruta)] || 'application/octet-stream')
      return r.end(readFileSync(decodeURIComponent(ruta.slice(7))))
    }
    try {
      const b = readFileSync(join(AQUI, ruta.replace(/[^\w.-]/g, '')))
      r.setHeader('content-type', TIPOS[extname(ruta)] || 'text/plain')
      return r.end(b)
    } catch {
      r.statusCode = 404
      return r.end()
    }
  }
  const trozos = []
  q.on('data', (d) => trozos.push(d))
  q.on('end', () => {
    if (ruta === '/cuadro') {
      if (!ff || ff.k !== +que) abrir(+que)
      ff.stdin.write(Buffer.concat(trozos), () => r.end())
    } else if (ruta === '/hecho') {
      const f = ff
      ff = null
      f.on('close', (c) => {
        if (c) mal(new Error(`ffmpeg: ${pedidos[+que].salida}`))
        r.end()
      })
      f.stdin.end()
    } else if (ruta === '/dice') {
      console.error(Buffer.concat(trozos).toString())
      r.end()
    } else if (ruta === '/fin') {
      r.end()
      que ? mal(new Error('el dibujo falló (arriba, por qué)')) : listo()
    }
  })
})
await new Promise((a) => srv.listen(0, '127.0.0.1', a))
const chrome = buscarChrome()
if (!chrome) {
  console.error('dibujar: no encontré Chrome ni Edge. Pon su ruta en CHROME.')
  process.exit(1)
}
const perfil = mkdtempSync(join(tmpdir(), 'taller-'))
const proc = spawn(
  chrome,
  [
    '--headless',
    '--no-sandbox',
    '--no-first-run',
    '--mute-audio',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-swiftshader',
    '--use-angle=' + (process.platform === 'linux' ? 'swiftshader' : 'default'),
    '--disable-gpu-watchdog',
    `--user-data-dir=${perfil}`,
    '--remote-debugging-port=0',
    `http://127.0.0.1:${srv.address().port}/taller.html`
  ],
  { stdio: 'ignore' }
)
let falla = null
await fin.catch((e) => {
  falla = e
})
proc.kill('SIGKILL')
srv.close()
srv.closeAllConnections()
await new Promise((a) => setTimeout(a, 300))
try {
  rmSync(perfil, { recursive: true, force: true })
} catch {}
if (falla) {
  console.error(String(falla.message))
  process.exit(1)
}
