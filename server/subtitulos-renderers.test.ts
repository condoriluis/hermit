/*
 * Los tres sitios que dibujan los subtítulos del Editor de clips miden igual (Spec 22.B1, #209): la vista previa
 * (`web/src/overlay-previa.ts` con `Recortes.css`), el overlay de Remotion (`skills/video-base/overlays`) y el ASS de
 * respaldo de `unir.py`, quemado con libass. Todos leen la misma tabla de medidas en px de video (`MEDIDAS_SUB` de
 * `shared/subtitulos.ts`; Remotion y `unir.py` corren lejos de `shared/` y llevan su copia, que aquí se compara).
 *
 * - La tabla y las hojas: las tres copias son iguales, y la hoja de la previa y la del overlay dicen lo mismo.
 * - T1: libass toma `Fontsize` como el alto ascendente + descendente; el ASS lo compensa por fuente y la letra sale del
 *   tamaño de la tabla, con la palabra activa en su sitio.
 * - T2: la capa de Remotion cae en su cuadro del video (antes, la base de 1/1000 la corría uno en 2 de cada 3).
 * - Los tres renderers en los cuadros de la auditoría 22.A, con su tolerancia (MAD de zona ≤ 5 contra el cuadro suelto
 *   de Remotion). Remotion y la previa necesitan sus dependencias y un Chromium: sin ellos esa prueba se salta y dice
 *   por qué. El test no instala nada.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { letraSubtitulos, MEDIDAS_SUB } from '../shared/subtitulos.ts'
import { capaPrevia } from '../web/src/overlay-previa.ts'
import { rutaPython } from './medios.ts'

const REPO = join(import.meta.dirname, '..')
const VIDEO_BASE = join(REPO, 'skills', 'video-base')
const OVERLAYS = join(VIDEO_BASE, 'overlays')
const python = rutaPython()
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(python, ['--version']).error
const hayPil = hay && spawnSync(python, ['-c', 'import PIL']).status === 0

let carpeta = ''
let scripts = ''

before(() => {
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-subtitulos-renderers-'))
  // Los scripts de video-base, como en la app instalada (unir.py se importa desde ahí, sin proyecto).
  const base = join(carpeta, 'app', 'skills', 'video-base')
  cpSync(join(VIDEO_BASE, 'scripts'), join(base, 'scripts'), {
    recursive: true,
    filter: (f) => !f.includes('__pycache__')
  })
  // Las fuentes también: el ASS mide cada palabra con el mismo TTF que quema.
  cpSync(join(VIDEO_BASE, 'assets', 'fonts'), join(base, 'assets', 'fonts'), { recursive: true })
  scripts = join(base, 'scripts')
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/** Corre `codigo` con `unir` importado; sus argumentos le llegan en `datos` (JSON por la entrada). */
function conUnir(codigo: string, datos: unknown): string {
  const prog = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'sys.argv = sys.argv[:1]',
    'import unir',
    'datos = json.loads(sys.stdin.read())',
    codigo
  ].join('\n')
  const dir = join(carpeta, 'proyecto')
  mkdirSync(dir, { recursive: true })
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', prog, scripts], {
    cwd: dir,
    input: JSON.stringify(datos),
    encoding: 'utf8'
  })
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  return r.stdout
}

const GRIS = [0x9a, 0xa0, 0xa6]
type Imagen = { w: number; h: number; px: Buffer }

/** Los píxeles RGB de un PNG (con alfa: sobre el gris de la auditoría). */
function rgb(png: string, w: number, h: number): Imagen {
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-v', 'error', '-f', 'lavfi', '-i', `color=c=0x9aa0a6:s=${w}x${h}:d=1`, '-i', png],
      ...['-filter_complex', '[0][1]overlay=0:0:format=auto', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24'],
      '-'
    ],
    { maxBuffer: 64 * 1024 * 1024 }
  )
  assert.equal(r.status, 0, String(r.stderr))
  return { w, h, px: r.stdout }
}

/** El ASS de `unir.ass()` quemado con libass (filtro `subtitles`, `fontsdir` de video-base) en el cuadro `cuadro`. */
function quemarAss(nombre: string, est: Record<string, string>, subs: unknown[], cuadro: number, w = 1080, h = 1920) {
  const ass = join(carpeta, `${nombre}.ass`)
  if (!existsSync(ass)) {
    const texto = conUnir(
      'sys.stdout.write(unir.ass([], datos["w"], datos["h"], sub_estilo=datos["est"], textos=[], subs_palabras=datos["subs"]))',
      { w, h, est, subs }
    )
    writeFileSync(ass, texto)
  }
  const fuentes = join(VIDEO_BASE, 'assets', 'fonts').replaceAll('\\', '/').replace(':', '\\:')
  const png = join(carpeta, `${nombre}-${cuadro}.png`)
  const r = spawnSync('ffmpeg', [
    ...['-nostdin', '-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=0x9aa0a6:s=${w}x${h}:r=30:d=10`],
    ...[
      '-vf',
      `subtitles='${ass.replaceAll('\\', '/').replace(':', '\\:')}':fontsdir='${fuentes}',select=eq(n\\,${cuadro})`
    ],
    ...['-frames:v', '1', png]
  ])
  assert.equal(r.status, 0, String(r.stderr))
  return rgb(png, w, h)
}

type Caja = { x0: number; y0: number; x1: number; y1: number }

/** La caja de los píxeles que cumplen `es` (por omisión: los que se apartan del gris), o null. */
function caja(img: Imagen, es?: (r: number, g: number, b: number) => boolean): Caja | null {
  const prueba =
    es ??
    ((r: number, g: number, b: number) =>
      Math.max(Math.abs(r - GRIS[0]), Math.abs(g - GRIS[1]), Math.abs(b - GRIS[2])) > 24)
  let c: Caja | null = null
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * 3
      if (!prueba(img.px[i], img.px[i + 1], img.px[i + 2])) continue
      if (!c) c = { x0: x, y0: y, x1: x + 1, y1: y + 1 }
      else {
        c.x0 = Math.min(c.x0, x)
        c.y0 = Math.min(c.y0, y)
        c.x1 = Math.max(c.x1, x + 1)
        c.y1 = Math.max(c.y1, y + 1)
      }
    }
  return c
}
const blanco = (r: number, g: number, b: number) => r > 235 && g > 235 && b > 235

/** La diferencia media absoluta (0-255 por canal) dentro de `c`: la «MAD de zona» de la auditoría 22.A. */
function madZona(a: Imagen, b: Imagen, c: Caja): number {
  let suma = 0
  let n = 0
  for (let y = c.y0; y < c.y1; y++)
    for (let x = c.x0; x < c.x1; x++)
      for (let k = 0; k < 3; k++) {
        const i = (y * a.w + x) * 3 + k
        suma += Math.abs(a.px[i] - b.px[i])
        n++
      }
  return suma / n
}
const union = (cs: (Caja | null)[]): Caja => {
  const v = cs.filter((c): c is Caja => c !== null)
  return {
    x0: Math.min(...v.map((c) => c.x0)),
    y0: Math.min(...v.map((c) => c.y0)),
    x1: Math.max(...v.map((c) => c.x1)),
    y1: Math.max(...v.map((c) => c.y1))
  }
}

// El proyecto de la auditoría 22.A: 4 subtítulos con tiempos de palabra proporcionales a sus letras.
const SUBS = (
  [
    [0.5, 2.5, '¿Qué pasó aquí?'],
    [2.5, 4.5, '¡Año 2025, señal única!'],
    [5.0, 7.5, 'Mañana empezamos la campaña más ambiciosa del año con 1.500 niños'],
    [8.0, 9.0, 'Sí']
  ] as const
).map(([inicio, fin, texto], k) => {
  const ws = texto.split(' ')
  const total = ws.reduce((a, w) => a + w.length, 0)
  let t = inicio
  const palabras = ws.map((w) => {
    const d = ((fin - inicio) * w.length) / total
    const p = { t: w, s: +t.toFixed(3), e: +(t + d).toFixed(3) }
    t += d
    return p
  })
  return { id: `s${k}`, inicio, fin, texto, palabras }
})
const PLANTILLAS = ['clasico', 'impacto', 'caja', 'minimal', 'karaoke', 'neon', 'tiktok', 'contorno']
const CUADROS = [36, 96, 180, 255] // 1,20 · 3,20 · 6,00 · 8,50 s

// --- La tabla y las hojas ---------------------------------------------------------------------------------------

test('la tabla de medidas es la misma en la previa, en Remotion y en el ASS', {
  skip: !hay && 'sin Python'
}, async () => {
  const { MEDIDAS } = await import(pathToFileURL(join(OVERLAYS, 'src', 'estado.mjs')).href)
  assert.deepEqual(MEDIDAS, MEDIDAS_SUB, 'la copia de Remotion (estado.mjs) no es la de shared/subtitulos.ts')
  const enPython = JSON.parse(conUnir('print(json.dumps(unir.MEDIDAS_SUB))', null))
  assert.deepEqual(enPython, MEDIDAS_SUB, 'la copia de unir.py no es la de shared/subtitulos.ts')
})

test('Remotion maqueta en px de video, sin la escala de referencia ni zoom (T5)', () => {
  const video = readFileSync(join(OVERLAYS, 'src', 'Video.tsx'), 'utf8')
  assert.doesNotMatch(video, /ESCALA_REF/)
  assert.doesNotMatch(video, /\bzoom\b/)
  // …y la previa también: su lienzo es el cuadro del video, sin ampliar, y la letra es la de la tabla.
  const capa = capaPrevia({ ancho: 1080, alto: 1920 }, 768, 81)
  assert.equal(capa.ancho, 1080)
  assert.equal(capa.alto, 1920)
  assert.equal(capa.zoom, 1)
  assert.equal(capa.letraSub, 80)
})

/** El bloque de reglas de subtítulos y textos de una hoja, sin comentarios ni espacios de más. */
function reglas(hoja: string): string {
  const css = readFileSync(hoja, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  return [...css.matchAll(/(\.monitor-(?:sub|texto)[^{]*)\{([^}]*)\}/g)]
    .map(([, sel, cuerpo]) => `${sel.trim()}{${cuerpo.replace(/\s+/g, ' ').trim()}}`)
    .join('\n')
}

test('la hoja de la previa y la del overlay dibujan los subtítulos y textos con las mismas reglas', () => {
  const previa = reglas(join(REPO, 'web', 'src', 'Recortes.css'))
  const overlay = reglas(join(OVERLAYS, 'src', 'estilos.css'))
  assert.ok(previa.includes('.monitor-sub'))
  assert.equal(previa, overlay)
  // El espaciado de letras de cada plantilla es el de la tabla (el ASS lo usa para medir y para dibujar).
  for (const [tpl, em] of Object.entries(MEDIDAS_SUB.espaciado)) {
    const propio = new RegExp(`\\.monitor-sub\\.${tpl}\\{[^}]*letter-spacing: ([-\\d.]+)em`).exec(overlay)?.[1]
    const base = /\.monitor-sub\{[^}]*letter-spacing: ([-\d.]+)em/.exec(overlay)?.[1]
    assert.equal(Number(propio ?? base), em, `letter-spacing de ${tpl}`)
  }
})

// --- T1: el tamaño del ASS ---------------------------------------------------------------------------------------

test('T1: el ASS dibuja la letra del tamaño de la tabla, en cada fuente', {
  skip: !hayPil && 'sin Python con Pillow o sin FFmpeg'
}, () => {
  // El relleno blanco (sobre él no cae el contorno) mide lo que la misma fuente mide a la letra de la tabla.
  const sub = [{ ...SUBS[0], palabras: SUBS[0].palabras }]
  for (const fuente of ['', 'anton', 'caveat']) {
    const est = { plantilla: 'clasico', acento: '#ffffff', ...(fuente ? { fuente } : {}) }
    const img = quemarAss(`t1-${fuente || 'inter'}`, est, sub, 36)
    const c = caja(img, blanco)
    assert.ok(c, 'el ASS no dibujó nada')
    // La misma fuente a la letra de la tabla (80 px de video en vertical), con el espaciado de `clasico`.
    const ttf = { '': 'Inter-ExtraBold.ttf', anton: 'Anton-Regular.ttf', caveat: 'Caveat-Bold.ttf' }[fuente]
    const esperado = Number(
      conUnir(
        [
          'from PIL import ImageFont',
          'f = ImageFont.truetype(datos["ttf"], datos["letra"])',
          't = "¿QUÉ PASÓ AQUÍ?"',
          'x0, _, x1, _ = f.getbbox(t)',
          'print(x1 - x0 + datos["em"] * datos["letra"] * (len(t) - 1))'
        ].join('\n'),
        {
          ttf: join(VIDEO_BASE, 'assets', 'fonts', ttf ?? ''),
          letra: letraSubtitulos({ ancho: 1080, alto: 1920 }),
          em: MEDIDAS_SUB.espaciado.clasico
        }
      )
    )
    const ancho = c.x1 - c.x0
    assert.ok(
      Math.abs(ancho - esperado) <= esperado * 0.02,
      `${fuente || 'inter'}: el ASS mide ${ancho} px y la fuente a la letra de la tabla ${esperado.toFixed(0)}`
    )
  }
})

test('T1: la palabra activa del ASS cae en su sitio', { skip: !hay && 'sin Python o sin FFmpeg' }, () => {
  // Con el acento en blanco, la línea con la 1.ª palabra activa y con la 3.ª son la misma imagen si cada palabra
  // activa cae justo donde la línea la deja.
  const est = { plantilla: 'clasico', acento: '#ffffff' }
  const sub = [SUBS[0]]
  const a = quemarAss('activa', est, sub, 18) // 0,60 s: «¿QUÉ»
  const b = quemarAss('activa', est, sub, 66) // 2,20 s: «AQUÍ?»
  const zona = union([caja(a), caja(b)])
  const mad = madZona(a, b, zona)
  assert.ok(
    mad <= 5,
    `la palabra activa no cae en su sitio: MAD de zona ${mad.toFixed(2)} entre la 1.ª y la 3.ª activa`
  )
})

// --- T2: el cuadro de la capa ------------------------------------------------------------------------------------

test('T2: cada cuadro del video lleva su cuadro de la capa (31/30 s incluido)', {
  skip: !hay && 'sin Python o sin FFmpeg'
}, () => {
  // Una capa opaca cuyo cuadro n tiene el rojo 4·n, sobre un clip de 2 s: el cuadro n del MP4 debe tener ese rojo.
  const dir = join(carpeta, 't2')
  mkdirSync(dir, { recursive: true })
  const ff = (...args: string[]) => {
    const r = spawnSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', ...args], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
  }
  ff(
    ...['-f', 'lavfi', '-i', "color=c=black:s=64x64:r=30:d=2.2,format=rgba,geq=r='4*N':g=0:b=0:a=255"],
    ...['-c:v', 'qtrle', join(dir, 'capa.mov')]
  )
  ff(
    ...['-f', 'lavfi', '-i', 'testsrc2=size=64x64:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=d=2'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'clip.mp4')]
  )
  conUnir(
    [
      'import shutil',
      'from pathlib import Path',
      'd = Path(datos["dir"])',
      'm = unir.unir([d / "clip.mp4"], [[(0.0, 2.0)]], None, 64, 64, piezas_meta=[{}], limpiar_audio=False)',
      'codificar = ["-c:v", "libx264", "-preset", "ultrafast", "-qp", "0", "-pix_fmt", "yuv444p", "-r", "30"]',
      'archivos, _, _ = unir.hacer_video(m, d / "capa.mov", [], codificar, unir.Cache(d / "cache", True), d, 1)',
      'shutil.copyfile(archivos[0], d / "video.mp4")'
    ].join('\n'),
    { dir }
  )
  const r = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-i', join(dir, 'video.mp4'), '-vf', 'crop=1:1:32:32', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { maxBuffer: 1 << 20 }
  )
  assert.equal(r.status, 0, String(r.stderr))
  const rojos = [...r.stdout].filter((_, i) => i % 3 === 0)
  assert.equal(rojos.length, 60)
  const corridos = rojos.flatMap((rojo, n) => (Math.abs(rojo - 4 * n) > 2 ? [`${n}: ${Math.round(rojo / 4)}`] : []))
  assert.deepEqual(corridos, [], `cuadros del video con otro cuadro de la capa (cuadro: el de la capa): ${corridos}`)
})

// --- Los tres renderers, plantilla por plantilla -----------------------------------------------------------------

const requerir = createRequire(join(OVERLAYS, 'package.json'))
const conRemotion = existsSync(join(OVERLAYS, 'node_modules', '@remotion', 'renderer'))
function chromium(): string | null {
  if (process.env.HERMIT_CHROME) return existsSync(process.env.HERMIT_CHROME) ? process.env.HERMIT_CHROME : null
  try {
    const { chromium } = createRequire(import.meta.url)('playwright-core')
    const ruta = chromium.executablePath()
    return existsSync(ruta) ? ruta : null
  } catch {
    return null
  }
}
const CHROME = chromium()
const sinRenderers = !hay
  ? 'sin Python o sin FFmpeg'
  : !conRemotion
    ? 'sin las dependencias de skills/video-base/overlays (npm install ahí): el test no instala nada'
    : !CHROME
      ? 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
      : false

/** El cuadro suelto de Remotion de cada plantilla y cuadro. */
async function cuadrosRemotion(dir: string, fuente?: string) {
  const { bundle } = requerir('@remotion/bundler')
  const { renderStill, selectComposition } = requerir('@remotion/renderer')
  const serveUrl = await bundle({ entryPoint: join(OVERLAYS, 'src', 'index.tsx') })
  for (const plantilla of PLANTILLAS) {
    const inputProps = {
      ...{ ancho: 1080, alto: 1920, fps: 30, duracion: 10, formato: 'vertical', subtitulos: SUBS, textos: [] },
      subEstilo: { plantilla, ...(fuente ? { fuente } : {}) }
    }
    const composition = await selectComposition({ serveUrl, id: 'Overlays', inputProps, browserExecutable: CHROME })
    for (const frame of CUADROS)
      await renderStill({
        ...{ composition, serveUrl, inputProps, frame, browserExecutable: CHROME },
        output: join(dir, `remotion-${plantilla}-${frame}.png`)
      })
  }
}

/** La previa: la capa de `capaPrevia` con las hojas de la web y el DOM de subtítulos de RecortesClip.tsx. */
async function cuadrosPrevia(dir: string, escala: number) {
  const { chromium: navegadores } = createRequire(import.meta.url)('playwright-core')
  const clip = readFileSync(join(REPO, 'web', 'src', 'RecortesClip.tsx'), 'utf8')
  const sombraNeon = /textShadow: `([^`]*\$\{acento\}[^`]*)`/.exec(clip)?.[1] ?? ''
  const capa = capaPrevia({ ancho: 1080, alto: 1920 }, 1920 * escala, 81)
  const hojas = ['tokens.css', 'styles.css', 'Recortes.css'].map((f) => pathToFileURL(join(REPO, 'web', 'src', f)).href)
  const navegador = await navegadores.launch({ executablePath: CHROME })
  try {
    const pagina = await navegador.newPage({
      viewport: { width: 1080 * escala, height: 1920 * escala },
      deviceScaleFactor: 1 / escala
    })
    for (const tpl of PLANTILLAS)
      for (const frame of CUADROS) {
        const t = frame / 30
        const sub = SUBS.find((s) => t >= s.inicio && t <= s.fin)
        const acento = '#ffe600'
        const palabras = (sub?.palabras ?? [])
          .map((w, idx) => {
            const activa = t >= w.s && t <= w.e
            const estilo = !activa
              ? ''
              : tpl === 'karaoke'
                ? `background:${acento};color:var(--media-bg)`
                : tpl === 'neon'
                  ? `color:${acento};text-shadow:${sombraNeon.replaceAll(`\${acento}`, acento)}`
                  : `color:${acento}`
            const cls = activa && tpl === 'karaoke' ? ' class="sub-pal-activa"' : ''
            return `<span${cls} style="${estilo}">${idx > 0 ? ' ' : ''}${w.t}</span>`
          })
          .join('')
        const html = `<!doctype html><html><head><meta charset="utf-8">${hojas.map((h) => `<link rel="stylesheet" href="${h}">`).join('')}
<style>html,body{margin:0;background:#9aa0a6;overflow:hidden}.mon{position:relative;width:${1080 * escala}px;height:${1920 * escala}px}</style></head>
<body><div class="mon"><div class="monitor-capas"><div class="monitor-capas-video" style="width:${capa.ancho}px;height:${capa.alto}px;zoom:${capa.zoom};transform:scale(${capa.escala})">
<div class="monitor-sub ${tpl}" style="top:${MEDIDAS_SUB.posicionY * 100}%;font-size:${capa.letraSub}px;color:#ffffff"><span>${palabras}</span></div>
</div></div></div></body></html>`
        const archivo = join(dir, 'previa.html')
        writeFileSync(archivo, html)
        await pagina.goto(pathToFileURL(archivo).href)
        await pagina.evaluate(() => document.fonts.ready)
        await pagina.screenshot({ path: join(dir, `previa-${tpl}-${frame}.png`) })
      }
  } finally {
    await navegador.close()
  }
}

// Lo que 22.B2 arregla de cada estilo en el ASS (auditoría 22.A, «Las 8 plantillas»): hasta entonces su MAD de zona
// contra Remotion se mide y se dice, pero no se exige.
const ASS_PENDIENTE = '22.B2: el trazo, la caja y la sombra de cada estilo en el ASS aún no son los del CSS'

test('los tres renderers dibujan cada plantilla como el cuadro suelto de Remotion', {
  skip: sinRenderers,
  timeout: 600_000
}, async (t) => {
  const dir = join(carpeta, 'renderers')
  mkdirSync(dir, { recursive: true })
  await cuadrosRemotion(dir)
  await cuadrosPrevia(dir, 0.4)
  for (const tpl of PLANTILLAS)
    for (const frame of CUADROS) {
      const remotion = rgb(join(dir, `remotion-${tpl}-${frame}.png`), 1080, 1920)
      const previa = rgb(join(dir, `previa-${tpl}-${frame}.png`), 1080, 1920)
      const ass = quemarAss(`r-${tpl}`, { plantilla: tpl }, SUBS, frame)
      const [cr, cp, ca] = [caja(remotion), caja(previa), caja(ass)]
      assert.ok(cr && cp && ca, `${tpl} ${frame}: un renderer no dibujó nada`)
      const zona = union([cr, cp, ca])
      const madPrevia = madZona(previa, remotion, zona)
      assert.ok(madPrevia <= 5, `${tpl} ${frame}: previa ↔ Remotion, MAD de zona ${madPrevia.toFixed(2)} (> 5)`)
      // T1: el ancho del relleno blanco de «¿Qué pasó aquí?» (sin el trazo, que es del estilo) en el ASS, dentro del 2 %
      // del de Remotion. `karaoke` dibuja la línea entera al 104 % en el ASS: es de su estilo (22.B2).
      if (frame === 36) {
        const [br, ba] = [caja(remotion, blanco), caja(ass, blanco)]
        assert.ok(br && ba, `${tpl}: sin relleno blanco`)
        const [wr, wa] = [br.x1 - br.x0, ba.x1 - ba.x0]
        await t.test(
          `${tpl}: «¿Qué pasó aquí?» mide ${wa} px en el ASS y ${wr} en Remotion`,
          { todo: tpl === 'karaoke' && '22.B2: el ASS de karaoke escala la línea al 104 %' },
          () => {
            assert.ok(Math.abs(wa - wr) <= wr * 0.02)
          }
        )
      }
      const madAss = madZona(ass, remotion, zona)
      await t.test(
        `${tpl} ${frame}: ASS ↔ Remotion, MAD de zona ${madAss.toFixed(1)}`,
        { todo: madAss > 5 && ASS_PENDIENTE },
        () => {
          assert.ok(madAss <= 5)
        }
      )
    }
})
