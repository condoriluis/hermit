import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { ESPERA } from '../web/src/navegador-de-prueba.ts'

/*
 * El color de los clips de un video (issue 672): el JPG que saca `cuadros_render.cjs` para el render tiene que verse como
 * el clip en el monitor en vivo, que es el navegador. Cada script del motor, de verdad, con clips hechos aquí por FFmpeg.
 */

const RAIZ = join(import.meta.dirname, '..')
const requerir = createRequire(import.meta.url)
const { chromium } = requerir('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const skip = ['ffmpeg', 'ffprobe'].every((p) => spawnSync(p, ['-version']).status === 0) ? false : 'sin FFmpeg'
const sinNavegador = skip || (existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)')

const ESTILOS = [
  'video-base',
  'publicidad',
  'video-crimen',
  'video-documental',
  'video-politica',
  'video-reddit',
  'video-top'
]
type Clip = { id: string; src: string; f0: number; f1: number; desde: number; encuadre?: object }
type Cuadros = (o: { serveUrl: string; raiz: string; op?: { frames?: string } }) => Promise<void>

/** De arriba abajo: rojo, verde, piel y gris. */
const COLORES = [
  [255, 0, 0],
  [0, 192, 0],
  [224, 172, 138],
  [128, 128, 128]
]
const ANCHO = 64

/** `matriz` y `completo`: cómo se guardó el color. `dice`: sus etiquetas; sin ellas, el que lo abre tiene que suponer. */
type Caso = { alto: number; matriz: 'bt709' | 'bt601'; completo?: boolean; dice?: string; vp9?: boolean }
const DE_709 = 'colorspace=bt709:color_primaries=bt709:color_trc=bt709'
const DE_601 = 'colorspace=smpte170m:color_primaries=smpte170m:color_trc=smpte170m'
// Lo que no dice su matriz está guardado con la que supone el navegador (medido en Chromium 159).
const CASOS: Record<string, Caso> = {
  'hd-709': { alto: 720, matriz: 'bt709', dice: DE_709 },
  'hd-sin-etiquetas': { alto: 720, matriz: 'bt709' },
  'hd-709-completo': { alto: 720, matriz: 'bt709', completo: true, dice: DE_709 },
  'hd-completo-sin-matriz': { alto: 720, matriz: 'bt601', completo: true },
  'hd-601': { alto: 720, matriz: 'bt601', dice: DE_601 },
  'sd-601': { alto: 480, matriz: 'bt601', dice: DE_601 },
  'sd-sin-etiquetas': { alto: 718, matriz: 'bt601' },
  'sd-601-completo': { alto: 480, matriz: 'bt601', completo: true, dice: DE_601 },
  'sd-709': { alto: 480, matriz: 'bt709', dice: DE_709 },
  // Un .webm del usuario va opaco, en JPG.
  'hd-vp9-sin-etiquetas': { alto: 720, matriz: 'bt601', vp9: true },
  'hd-vp9-709': { alto: 720, matriz: 'bt709', vp9: true, dice: DE_709 }
}
const archivo = (n: string) => `material/${n}.${CASOS[n]?.vp9 ? 'webm' : 'mp4'}`
/** Los que ya salían bien: no pueden cambiar ni un byte. */
const COMO_ANTES = ['hd-completo-sin-matriz', 'hd-601', 'sd-601', 'sd-sin-etiquetas', 'sd-601-completo']

const dir = mkdtempSync(join(tmpdir(), 'hermit-color-'))
after(() => rmSync(dir, { recursive: true, force: true }))
const ffmpeg = (args: string[], input?: Buffer) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { input })

function hacerClip(nombre: string, { alto, matriz, completo, dice, vp9 }: Caso) {
  const franja = (c: number[]) => Buffer.alloc((ANCHO * alto * 3) / 4, Buffer.from(c))
  const rango = completo ? 'pc' : 'tv'
  ffmpeg(
    [
      ...['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${ANCHO}x${alto}`, '-r', '30', '-i', '-'],
      '-vf',
      `scale=out_color_matrix=${matriz}:out_range=${rango}:flags=accurate_rnd+full_chroma_int,format=yuv420p,` +
        `setparams=${dice ?? 'colorspace=unknown:color_primaries=unknown:color_trc=unknown'}:range=${rango}`,
      ...(vp9 ? ['-c:v', 'libvpx-vp9', '-b:v', '0'] : ['-c:v', 'libx264', '-preset', 'ultrafast']),
      ...['-crf', '6', join(dir, 'public', archivo(nombre))]
    ],
    Buffer.concat(Array.from({ length: 3 }, () => Buffer.concat(COLORES.map(franja))))
  )
}

before(() => {
  if (skip) return
  mkdirSync(join(dir, 'src'))
  mkdirSync(join(dir, 'public', 'material'), { recursive: true })
  for (const [nombre, caso] of Object.entries(CASOS)) hacerClip(nombre, caso)
  // Un recorte con transparencia, HD y etiquetado.
  ffmpeg([
    ...['-f', 'lavfi', '-i', 'color=red@0.5:s=64x720:r=30:d=0.1,format=rgba'],
    ...['-vf', `scale=out_color_matrix=bt709,format=yuva420p,setparams=${DE_709}`],
    ...['-c:v', 'libvpx-vp9', join(dir, 'public', 'material', 'recorte.webm')]
  ])
})

/** Los cuadros que saca el script de un estilo: la carpeta de cada clip. */
async function sacar(estilo: string, videos: Clip[], frames?: string): Promise<(id: string) => string> {
  writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify({ fps: 30, duracion: 3, clips: [], videos }))
  const serveUrl = mkdtempSync(join(dir, 'paquete-'))
  const cuadros: Cuadros = requerir(join(RAIZ, 'skills', estilo, 'scripts', 'cuadros_render.cjs'))
  await cuadros({ serveUrl, raiz: dir, op: { frames } })
  return (id) => join(serveUrl, 'public', '_cuadros', id)
}
const clip = (id: string, mas = {}): Clip => ({ id, src: archivo(id), f0: 0, f1: 3, desde: 0, ...mas })

/** El centro de cada franja, como lo lee un navegador: un JPG es siempre BT.601 de borde a borde. */
function franjas(imagen: string): number[][] {
  const b = ffmpeg(['-i', imagen, '-vf', 'scale=1:4:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
  return COLORES.map((_, k) => [...b.subarray(k * 3, k * 3 + 3)])
}
const lejos = (a: number[][], b: number[][], canales = 3) =>
  Math.max(...a.flatMap((c, i) => c.slice(0, canales).map((x, j) => Math.abs(x - b[i][j]))))

for (const estilo of ESTILOS) {
  test(`${estilo}: cada clip sale en el render con su color`, { skip }, async () => {
    const suyos = Object.keys(CASOS).filter((n) => !CASOS[n].vp9)
    const de = await sacar(estilo, [...suyos.map((n) => clip(n)), clip('recorte', { src: 'material/recorte.webm' })])
    const mal = suyos
      .map((n) => [n, franjas(join(de(n), '00000.jpg'))] as const)
      .filter(([, f]) => lejos(f, COLORES) > 3)
    assert.deepEqual(mal, [])

    // Lo que ya estaba bien, y lo que lleva transparencia, igual que siempre: con el comando de antes.
    const antes = join(de('recorte'), '..', 'antes')
    for (const n of [...COMO_ANTES, 'recorte']) {
      const png = n === 'recorte'
      const ext = png ? 'png' : 'jpg'
      mkdirSync(join(antes, n), { recursive: true })
      ffmpeg([
        ...(png ? ['-c:v', 'libvpx-vp9'] : []),
        ...['-ss', '0.0000', '-i', join(dir, 'public', png ? 'material/recorte.webm' : archivo(n))],
        ...['-vf', 'setpts=(PTS-STARTPTS)/1,fps=30', '-frames:v', '3', '-threads', '2'],
        ...(png ? [] : ['-q:v', '3']),
        ...['-start_number', '0', join(antes, n, `%05d.${ext}`)]
      ])
      const cuadros = readdirSync(de(n)).sort()
      assert.deepEqual(cuadros, [`00000.${ext}`, `00001.${ext}`, `00002.${ext}`], n)
      for (const c of cuadros)
        assert.ok(readFileSync(join(de(n), c)).equals(readFileSync(join(antes, n, c))), `${n} ${c}`)
    }
  })
}

for (const estilo of ['video-base', 'publicidad', 'video-reddit']) {
  test(`${estilo}: un clip que puso el usuario sigue la misma regla`, { skip }, async () => {
    const de = await sacar(
      estilo,
      Object.keys(CASOS).map((n) => clip(n, { encuadre: { objectFit: 'cover' } }))
    )
    const mal = Object.keys(CASOS)
      .map((n) => [n, franjas(join(de(n), '00000.jpg'))] as const)
      .filter(([, f]) => lejos(f, COLORES) > 3)
    assert.deepEqual(mal, [])
    // Y su último cuadro, cuando empieza justo donde se acaba.
    const fin = await sacar(estilo, [clip('hd-sin-etiquetas', { desde: 90, encuadre: {} })])
    assert.ok(lejos(franjas(join(fin('hd-sin-etiquetas'), '00000.jpg')), COLORES) <= 3)
  })
}

test('un clip HD que se acabó en una parte anterior del video deja su último cuadro con su color', {
  skip
}, async () => {
  const de = await sacar('video-base', [clip('hd-sin-etiquetas', { f1: 120 })], '60-62')
  assert.ok(lejos(franjas(join(de('hd-sin-etiquetas'), '00060.jpg')), COLORES) <= 3)
})

test('lo que enseña el navegador de cada clip es lo que sale en su cuadro', { skip: sinNavegador }, async (t) => {
  const nombres = Object.keys(CASOS)
  const de = await sacar(
    'video-base',
    nombres.map((n) => clip(n, { encuadre: {} }))
  )
  const servidor = createServer((req, res) => {
    const [, que, n] = (req.url ?? '').split('/')
    if (!CASOS[n]) return void res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>')
    const ruta = que === 'clip' ? join(dir, 'public', archivo(n)) : join(de(n), '00000.jpg')
    const tipo = que === 'cuadro' ? 'image/jpeg' : CASOS[n].vp9 ? 'video/webm' : 'video/mp4'
    res.writeHead(200, { 'content-type': tipo }).end(readFileSync(ruta))
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  const navegador = await chromium.launch({ executablePath: CHROME })
  try {
    const p = await navegador.newPage()
    p.setDefaultTimeout(ESPERA)
    // tsx envuelve con `__name` las funciones con nombre, también las que se mandan a la página.
    await p.addInitScript('globalThis.__name = (f) => f')
    await p.goto(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/`)
    if (!(await p.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028"'))))
      return t.skip('este Chromium no trae H.264')
    const visto = await p.evaluate(async (nombres) => {
      const leer = (que: HTMLVideoElement | HTMLImageElement) => {
        const lienzo = Object.assign(document.createElement('canvas'), { width: 64, height: 64 })
        const x = lienzo.getContext('2d') as CanvasRenderingContext2D
        x.drawImage(que, 0, 0, 64, 64)
        return [8, 24, 40, 56].map((y) => [...x.getImageData(32, y, 1, 1).data.slice(0, 3)])
      }
      const r: Record<string, { clip: number[][]; cuadro: number[][] }> = {}
      for (const n of nombres) {
        const v = Object.assign(document.createElement('video'), { muted: true, src: `/clip/${n}` })
        await new Promise((listo, falla) => {
          // Con `loadeddata` el cuadro a veces aún no está y se lee en negro.
          v.requestVideoFrameCallback(listo)
          v.onerror = () => falla(new Error(`no abre ${n}`))
        })
        const i = Object.assign(new Image(), { src: `/cuadro/${n}` })
        await i.decode()
        r[n] = { clip: leer(v), cuadro: leer(i) }
      }
      return r
    }, nombres)
    // Solo rojo y verde: sin tarjeta de video, Chromium dibuja el azul de un clip BT.709 hasta 11 corrido (con ella, no).
    // Con la matriz que no es, el rojo o el verde se van más de 20.
    const mal = Object.entries(visto).filter(([, { clip, cuadro }]) => lejos(clip, cuadro, 2) > 3)
    assert.deepEqual(mal, [])
  } finally {
    await navegador.close()
    servidor.close()
  }
})
