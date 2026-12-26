// El material de los proyectos de prueba: escenas inventadas (un valle y una lámpara que no existen), trazadas en el Chrome
// de la máquina con `escenas.glsl`. Nada se descarga ni se pide a un servicio, y no sale ninguna persona.
//
//   node server/pruebas-propio/material.mjs <carpeta> [viaje|producto|<nombre>,…] [--prueba]
//
// `--prueba`: a la mitad de tamaño, con pocas muestras y el agua quieta. Sale en unos minutos y basta para mirar cuadros; los
// videos de la entrega se hacen con el de verdad.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { abrirChrome } from '../../skills/video-base/scripts/chrome.mjs'

/** Cada archivo: su escena, su tamaño, sus muestras por píxel y, si es un clip, sus segundos. `gira`: se guarda acostado con
 *  la marca de giro que pone un teléfono. `entre`: la cámara no se mueve y solo cambia la luz, así que se trazan esos dos
 *  momentos y se pasa de uno a otro. */
export const MATERIAL = {
  viaje: {
    'lago.jpg': { e: 1, w: 1600, h: 1200, n: 3 },
    'sendero.jpg': { e: 2, w: 1200, h: 1600, n: 3, gira: true },
    'pueblo.jpg': { e: 3, w: 1600, h: 1200, n: 3 },
    'barca.jpg': { e: 4, w: 1200, h: 1600, n: 3 },
    'noche.jpg': { e: 5, w: 1200, h: 1600, n: 3 },
    'atardecer.jpg': { e: 7, w: 1760, h: 990, n: 3 },
    'sopa.jpg': { e: 26, w: 1200, h: 1200, n: 40 },
    'mesa.jpg': { e: 27, w: 1440, h: 1080, n: 40 },
    'orilla.mp4': { e: 8, w: 640, h: 360, n: 1, s: 6, lento: true },
    'muelle.mp4': { e: 4, w: 360, h: 640, n: 1, s: 6, gira: true, lento: true }
  },
  producto: {
    'frente.jpg': { e: 21, w: 1080, h: 1440, n: 44 },
    'perilla.jpg': { e: 22, w: 1440, h: 1080, n: 44 },
    'mesita.jpg': { e: 23, w: 1440, h: 1080, n: 60 },
    'par.jpg': { e: 24, w: 1440, h: 1080, n: 44 },
    'rincon.jpg': { e: 25, w: 1080, h: 1440, n: 60 },
    'enciende.mp4': { e: 20, w: 1080, h: 1080, n: 44, s: 5, entre: [0, 4.9] }
  }
}

/** Los interiores se trazan con pocas muestras: esto les quita el grano que les queda. */
const LIMPIA = 'nlmeans=s=5:p=5:r=11,noise=alls=3:allf=u'
/** El agua se traza a 15 cuadros por segundo y chica, que tarda la octava parte; esto la lleva a 30 y al tamaño de un teléfono. */
const AGUA =
  'minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:vsbmc=1,scale=2*iw:2*ih:flags=lanczos,unsharp=5:5:0.6,noise=alls=3:allf=t+u'

const AQUI = import.meta.dirname
const [destino, cuales = 'viaje,producto', ...op] = process.argv.slice(2)
if (!destino) {
  console.error('Uso: node server/pruebas-propio/material.mjs <carpeta> [viaje|producto|<nombre>,…] [--prueba]')
  process.exit(1)
}
const prueba = op.includes('--prueba')
mkdirSync(destino, { recursive: true })
const fuente = readFileSync(join(AQUI, 'escenas.glsl'), 'utf8')
const pedidos = cuales
  .split(',')
  .flatMap((c) =>
    MATERIAL[c] ? Object.entries(MATERIAL[c]) : Object.values(MATERIAL).flatMap((m) => (m[c] ? [[c, m[c]]] : []))
  )

const PAGINA = `
window.prepara = (fuente, e, w, h) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false })
  const compila = (tipo, s) => { const x = g.createShader(tipo); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error('escena ' + e + ': ' + g.getShaderInfoLog(x)); return x }
  const p = g.createProgram()
  g.attachShader(p, compila(g.VERTEX_SHADER, '#version 300 es\\nvoid main(){vec2 v=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(v,0,1);}'))
  g.attachShader(p, compila(g.FRAGMENT_SHADER, fuente.replace('#version 300 es', '#version 300 es\\n#define E ' + e)))
  g.linkProgram(p); g.useProgram(p)
  const u = (n) => g.getUniformLocation(p, n)
  g.enable(g.SCISSOR_TEST)
  window.cuadro = (t, n) => {
    g.viewport(0, 0, w, h); g.uniform2f(u('R'), w, h); g.uniform1f(u('T'), t); g.uniform1i(u('MUESTRAS'), n)
    const L = 192
    for (let y = 0; y < h; y += L) for (let x = 0; x < w; x += L) { g.scissor(x, y, L, L); g.drawArrays(g.TRIANGLES, 0, 3); g.finish() }
    return c.toDataURL('image/png').split(',')[1]
  }
}`
const ffmpeg = (args) => {
  const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args], { encoding: 'utf8' })
  if (r.status) throw new Error(r.stderr)
}

const chrome = await abrirChrome({
  ancho: 64,
  alto: 64,
  gpu: 'si-hay',
  extra: process.getuid?.() === 0 ? ['--no-sandbox'] : []
})
try {
  await chrome.evaluar(PAGINA)
  for (const [nombre, m] of pedidos) {
    const salida = join(destino, nombre)
    if (existsSync(salida)) continue
    const t0 = Date.now()
    const [w, h] = [m.w, m.h].map((x) => (prueba ? Math.round(x / 4) * 2 : x))
    const n = prueba ? Math.max(1, Math.floor(m.n / 3)) : m.n
    await chrome.evaluar(`prepara(${JSON.stringify(fuente)}, ${m.e}, ${w}, ${h})`)
    // Un teléfono guarda la foto acostada y anota cuánto girarla (EXIF 6: un cuarto a la derecha).
    if (!m.s) {
      const png = join(destino, `_${nombre}.png`)
      writeFileSync(png, Buffer.from(await chrome.evaluar(`cuadro(0, ${n})`), 'base64'))
      if (m.gira) {
        const python = process.platform === 'win32' ? 'python' : 'python3'
        const r = spawnSync(
          python,
          [
            '-I',
            '-c',
            'import sys\nfrom PIL import Image\nx = Image.Exif(); x[0x112] = 6\nImage.open(sys.argv[1]).convert("RGB").transpose(Image.Transpose.ROTATE_90).save(sys.argv[2], quality=93, exif=x)',
            png,
            salida
          ],
          { encoding: 'utf8' }
        )
        if (r.status) throw new Error(r.stderr)
      } else ffmpeg(['-i', png, ...(m.e >= 20 ? ['-vf', LIMPIA] : []), '-q:v', '2', salida])
      rmSync(png)
    } else if (m.entre) {
      const [a, b] = await Promise.all(
        m.entre.map(async (t, i) => {
          const f = join(destino, `_${nombre}-${i}.png`)
          writeFileSync(`${f}.png`, Buffer.from(await chrome.evaluar(`cuadro(${t}, ${n})`), 'base64'))
          ffmpeg(['-i', `${f}.png`, '-vf', LIMPIA.split(',')[0], f])
          return f
        })
      )
      // La luz sube en medio segundo, con el titubeo de un foco.
      const luz = `clip((T-1.5)/.5,0,1)*(1-.35*between(T,1.62,1.7))`
      const vf = `[0]format=gbrp[a];[1]format=gbrp[b];[a][b]blend=all_expr='A+(B-A)*${luz}',noise=alls=3:allf=t+u,format=yuv420p[v]`
      const foto = (f) => ['-loop', '1', '-framerate', '30', '-t', String(m.s), '-i', f]
      ffmpeg([
        ...foto(a),
        ...foto(b),
        '-f',
        'lavfi',
        '-i',
        SONIDO(nombre, m.s),
        '-filter_complex',
        vf,
        '-map',
        '[v]',
        '-map',
        '2:a',
        '-t',
        String(m.s),
        '-c:v',
        'libx264',
        '-crf',
        '17',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        salida
      ])
      for (const f of [a, b].flatMap((x) => [x, `${x}.png`])) rmSync(f)
    } else {
      const fps = m.lento ? 15 : 30
      const crudo = join(destino, `_${nombre}`)
      const p = spawn(
        'ffmpeg',
        [
          '-nostdin',
          '-v',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-framerate',
          String(fps),
          '-c:v',
          'png',
          '-i',
          '-',
          '-f',
          'lavfi',
          '-i',
          SONIDO(nombre, m.s),
          '-t',
          String(m.s),
          '-vf',
          (prueba ? `fps=30,tpad=stop_mode=clone:stop_duration=${m.s}` : AGUA) + (m.gira ? ',transpose=2' : ''),
          '-c:v',
          'libx264',
          '-crf',
          '17',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '160k',
          crudo
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] }
      )
      const fin = new Promise((listo, mal) => p.on('close', (c) => (c ? mal(new Error('ffmpeg')) : listo())))
      for (let k = 0; k < (prueba ? 1 : m.s * fps); k++)
        p.stdin.write(Buffer.from(await chrome.evaluar(`cuadro(${k / fps}, ${n})`), 'base64'))
      p.stdin.end()
      await fin
      ffmpeg([
        ...(m.gira ? ['-display_rotation', '-90'] : []),
        '-i',
        crudo,
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        salida
      ])
      rmSync(crudo)
    }
    console.log(`${nombre}: ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  }
} finally {
  await chrome.cerrar()
}

/** Lo que se oye en cada clip: el agua contra la orilla o contra el muelle, o el clic de una perilla. */
function SONIDO(nombre, s) {
  if (nombre === 'enciende.mp4') return `anoisesrc=d=${s}:c=pink:a=.004:r=48000`
  const cada = nombre === 'muelle.mp4' ? 1.7 : 2.9
  return `anoisesrc=d=${s}:c=pink:a=.5:r=48000,bandpass=f=${nombre === 'muelle.mp4' ? 700 : 1100}:width_type=h:w=1400,volume='0.25+0.75*pow(abs(sin(PI*t/${cada})),3)':eval=frame`
}
