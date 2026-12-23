import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { rutaPython } from './medios.ts'

/*
 * El montaje de `unir.py` no se congela (#126). Con una transición elegida, los bordes sin ella pasan con un fundido de
 * 20 ms (`CORTE_SUTIL`), menos de un cuadro, y xfade solapa al menos uno: en cada borde la imagen se quedaba un poco
 * más atrás del audio, hasta que el punto donde empieza un fundido caía después del último cuadro de lo unido. Ese
 * fundido no empezaba nunca y FFmpeg (6.1 a 8.0) seguía con el clip siguiente desde el tiempo 0: todo lo que venía
 * detrás se perdía. Encima, la capa de subtítulos dura 0,2 s más que el video y `overlay` repetía el último cuadro del
 * video bajo ella hasta que acababa. Aquí corre el `unir.py` de verdad, en modo `--post`, sobre clips cortos de imagen
 * que cambia en cada cuadro, y se mira que el MP4 tenga los cuadros que dice su línea de tiempo y que ninguno se
 * repita; y la composición con una capa más larga que el video.
 */

const VIDEO_BASE = join(import.meta.dirname, '..', 'skills', 'video-base')
const python = rutaPython()
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(python, ['--version']).error
let carpeta = ''
let unir = ''

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}

before(() => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-unir-montaje-'))
  // La app de prueba: los scripts de video-base y el código de su capa (sin dependencias: no se dibuja).
  const base = join(carpeta, 'app', 'skills', 'video-base')
  cpSync(join(VIDEO_BASE, 'scripts'), join(base, 'scripts'), {
    recursive: true,
    filter: (f) => !f.includes('__pycache__')
  })
  for (const n of ['src', 'render.mjs', 'clave.mjs', 'package.json', 'remotion.config.ts'])
    cpSync(join(VIDEO_BASE, 'overlays', n), join(base, 'overlays', n), { recursive: true })
  unir = join(base, 'scripts', 'unir.py')
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/**
 * Un proyecto de `n` clips de `seg` segundos a `fps` cuadros, cada uno con su tono, y su `recortes.json`; lo exporta en
 * modo post y devuelve los cuadros del MP4 (su MD5, en orden) y lo que dura su audio. `imagen` da la fuente lavfi de
 * la imagen del clip `i`.
 */
function exportar(
  nombre: string,
  n: number,
  seg: number,
  fps: number,
  clips: Record<string, object>,
  imagen = (i: number) => `testsrc2=size=360x640:rate=${fps}:duration=${seg},hue=h=${i * 50}`
): { cuadros: string[]; audio: number; mp4: string } {
  const proyecto = join(carpeta, 'trabajo', nombre)
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  const ids = Array.from({ length: n }, (_, i) => `esc-${String(i + 1).padStart(2, '0')}`)
  for (const [i, id] of ids.entries())
    ffmpeg(
      ...['-f', 'lavfi', '-i', imagen(i)],
      ...['-f', 'lavfi', '-i', `sine=f=${300 + i * 60}:d=${seg}`],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
      join(proyecto, 'clips', `${id}.mp4`)
    )
  writeFileSync(
    join(proyecto, 'fuentes.json'),
    JSON.stringify(ids.map((id) => ({ id, ruta: join(proyecto, 'clips', `${id}.mp4`) })))
  )
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips, formato: 'vertical' }))
  const mp4 = join(proyecto, 'out', `${nombre}.mp4`)
  const r = spawnSync(
    python,
    [
      ...['-B', '-X', 'utf8', unir, nombre, '--estilo', 'prueba', '--en', proyecto, '--formato', 'vertical'],
      ...['--resolucion', '720p', '--post', '--fuentes', join(proyecto, 'fuentes.json'), '--salida', mp4]
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  const md5 = spawnSync('ffmpeg', ['-v', 'error', '-i', mp4, '-map', '0:v', '-f', 'framemd5', '-'], {
    encoding: 'utf8'
  })
  const audio = spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0', mp4],
    { encoding: 'utf8' }
  )
  return {
    cuadros: md5.stdout
      .split('\n')
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => l.split(',').at(-1)?.trim() ?? ''),
    audio: Number(audio.stdout.trim()),
    mp4
  }
}

/** Los cuadros que pide la línea de tiempo (los clips menos lo que se comen las uniones), sin uno repetido. */
function sinCongelar({ cuadros, audio }: { cuadros: string[]; audio: number }, largo: number) {
  assert.ok(
    Math.abs(cuadros.length - largo * 30) <= 1,
    `${cuadros.length} cuadros; la línea de tiempo dura ${largo.toFixed(3)} s: ${(largo * 30).toFixed(1)} a 30 fps`
  )
  assert.ok(Math.abs(audio - largo) < 0.05, `el audio dura ${audio} s y la línea de tiempo ${largo.toFixed(3)} s`)
  const repetidos = cuadros.filter((c, i) => i > 0 && c === cuadros[i - 1]).length
  assert.equal(repetidos, 0, `${repetidos} cuadros repiten el anterior: el montaje se congeló`)
}

test('los bordes sin transición no congelan el montaje (clips de cuadros enteros)', { skip: !hay }, () => {
  // Cuatro clips de un segundo (30 cuadros) y un fundido de 0,3 s en el último borde. Los otros dos bordes pasan con el
  // fundido de 20 ms: el segundo empezaba en el cuadro 59, uno después del último de lo unido (el 58), y el video
  // acababa ahí.
  const r = exportar('enteros', 4, 1, 30, { 'esc-03': { transicion: 'fade', transicionDur: 0.3 } })
  sinCongelar(r, 4 - 0.02 - 0.02 - 0.3)
})

test('clips a 24 cuadros con recortes en cualquier milésima tampoco se congelan', { skip: !hay }, () => {
  // Muchos clips generados van a 24: al llevarlos a 30, los cuadros de un pedazo no salen de su duración a ojo.
  const clips = {
    'esc-01': { desde: 0.137 },
    'esc-02': { desde: 0.071, hasta: 1.433 },
    'esc-03': { desde: 0.29, transicion: 'dissolve', transicionDur: 0.35 },
    'esc-04': { hasta: 1.218 },
    'esc-05': { desde: 0.4 }
  }
  const r = exportar('veinticuatro', 5, 1.5, 24, clips)
  const largo = 1.5 - 0.137 + (1.433 - 0.071) + (1.5 - 0.29) + 1.218 + (1.5 - 0.4) - 3 * 0.02 - 0.35
  sinCongelar(r, largo)
})

test('la capa de subtítulos, más larga que el video, no alarga el video con su último cuadro', { skip: !hay }, () => {
  // `hacer_video` con un clip de 2 s y una capa transparente de 2,2 s, como la de Remotion (`largo + 0.2`): el tramo
  // acaba con el clip.
  const dir = join(carpeta, 'capa')
  mkdirSync(dir, { recursive: true })
  const capa = join(dir, 'capa.mov')
  ffmpeg('-f', 'lavfi', '-i', 'color=c=black@0.0:s=180x320:r=30:d=2.2,format=argb', '-c:v', 'qtrle', capa)
  ffmpeg(
    ...['-f', 'lavfi', '-i', 'testsrc2=size=180x320:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=d=2'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'clip.mp4')]
  )
  const codigo = [
    'import shutil, sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'd = Path(sys.argv[2])',
    'm = unir.unir([d / "clip.mp4"], [[(0.0, 2.0)]], None, 180, 320, piezas_meta=[{}], limpiar_audio=False)',
    'codificar = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-r", "30"]',
    'archivos, _, _ = unir.hacer_video(m, d / "capa.mov", [], codificar, unir.Cache(d / "cache", True), d, 1)',
    'shutil.copyfile(archivos[0], d / "video.mp4")'
  ].join('\n')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..'), dir], { encoding: 'utf8', cwd: dir })
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  const md5 = spawnSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'video.mp4'), '-f', 'framemd5', '-'], {
    encoding: 'utf8'
  })
  const cuadros = md5.stdout
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split(',').at(-1)?.trim() ?? '')
  assert.equal(cuadros.length, 60, `${cuadros.length} cuadros; el video dura 2 s: 60`)
  assert.equal(cuadros.filter((c, i) => i > 0 && c === cuadros[i - 1]).length, 0, 'ningún cuadro repite el anterior')
})

/*
 * Los keyframes de transformación (#262). Con dos o más, `_kf_expr` daba un `if(…)` con comas que entraba sin comillas
 * en `colorchannelmixer=aa=` y partía el grafo: todo el export fallaba. La escala animada cambiaba el tamaño del cuadro
 * a media cadena (la imagen salía torcida) y `rotate` medía su lienzo con el ancho en px como si fuera el ángulo (las
 * esquinas se cortaban). El MP4 debe dar lo que dibuja la vista previa: `translate(x%, y%) scale() rotate()` desde el
 * centro del cuadro, con negro alrededor y la opacidad sobre negro. Aquí se arma esa referencia a mano, píxel a píxel,
 * sobre el mismo clip exportado sin keyframes, y se compara la luma del cuadro exportado (MAD en 0-255).
 */

const ANCHO = 720
const ALTO = 1280
// El negro de la luma en yuv420p de rango limitado.
const NEGRO = 16

/** La luma del cuadro `n` (desde 0) de un MP4 de `ANCHO`×`ALTO`, tal como la guarda el archivo. */
function luma(mp4: string, n: number): Uint8Array {
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'error', '-i', mp4, '-vf', `select=eq(n\\,${n}),extractplanes=y`],
      ...['-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']
    ],
    { maxBuffer: 64 * 1024 * 1024 }
  )
  assert.equal(r.status, 0, r.stderr?.toString())
  const y = new Uint8Array(r.stdout)
  assert.equal(y.length, ANCHO * ALTO, `el cuadro ${n} no tiene ${ANCHO}×${ALTO}`)
  return y
}

interface Transformacion {
  escala: number
  x: number
  y: number
  rotacion: number
  opacidad: number
}

/**
 * Lo que dibuja la vista previa (`RecortesClip.tsx`): el cuadro con `translate(x%, y%) scale(s) rotate(r)` desde su
 * centro, sobre negro, con su opacidad. Cada píxel de la salida busca el suyo en `fuente` con la transformación al revés
 * y lo mezcla de sus cuatro vecinos; fuera del cuadro es negro.
 */
function afin(fuente: Uint8Array, tf: Transformacion): Uint8Array {
  const sale = new Uint8Array(ANCHO * ALTO)
  const a = (tf.rotacion * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const cx = ANCHO / 2 + tf.x * ANCHO
  const cy = ALTO / 2 + tf.y * ALTO
  const px = (i: number, j: number) => (i < 0 || j < 0 || i >= ANCHO || j >= ALTO ? NEGRO : fuente[j * ANCHO + i])
  for (let j = 0; j < ALTO; j++)
    for (let i = 0; i < ANCHO; i++) {
      const dx = (i + 0.5 - cx) / tf.escala
      const dy = (j + 0.5 - cy) / tf.escala
      const u = cos * dx + sin * dy + ANCHO / 2 - 0.5
      const v = -sin * dx + cos * dy + ALTO / 2 - 0.5
      const u0 = Math.floor(u)
      const v0 = Math.floor(v)
      const fu = u - u0
      const fv = v - v0
      const m =
        (px(u0, v0) * (1 - fu) + px(u0 + 1, v0) * fu) * (1 - fv) +
        (px(u0, v0 + 1) * (1 - fu) + px(u0 + 1, v0 + 1) * fu) * fv
      sale[j * ANCHO + i] = Math.round(NEGRO + (m - NEGRO) * tf.opacidad)
    }
  return sale
}

/** La diferencia media absoluta de dos lumas, en el rectángulo dado (todo el cuadro si no). */
function mad(a: Uint8Array, b: Uint8Array, caja = { x: 0, y: 0, w: ANCHO, h: ALTO }): number {
  let suma = 0
  for (let j = caja.y; j < caja.y + caja.h; j++)
    for (let i = caja.x; i < caja.x + caja.w; i++) suma += Math.abs(a[j * ANCHO + i] - b[j * ANCHO + i])
  return suma / (caja.w * caja.h)
}

/** La parte de un rectángulo que no es negra (con algo de margen para el ruido de la compresión). */
function lleno(a: Uint8Array, caja: { x: number; y: number; w: number; h: number }): number {
  let n = 0
  for (let j = caja.y; j < caja.y + caja.h; j++)
    for (let i = caja.x; i < caja.x + caja.w; i++) n += a[j * ANCHO + i] > NEGRO + 6 ? 1 : 0
  return n / (caja.w * caja.h)
}

/** La media de la luma en un rectángulo. */
function media(a: Uint8Array, caja: { x: number; y: number; w: number; h: number }): number {
  let suma = 0
  for (let j = caja.y; j < caja.y + caja.h; j++) for (let i = caja.x; i < caja.x + caja.w; i++) suma += a[j * ANCHO + i]
  return suma / (caja.w * caja.h)
}

const BASE: Transformacion = { escala: 1, x: 0, y: 0, rotacion: 0, opacidad: 1 }

/**
 * Exporta un clip de 1 s con `keyframes` en t = 0 y t = 1 (como los escribe el Inspector: todos los campos en cada uno)
 * y, si no lo hay ya, el mismo clip sin keyframes. Devuelve los dos MP4.
 */
function exportarConKeyframes(nombre: string, desde: Partial<Transformacion>, hasta: Partial<Transformacion>) {
  const keyframes = [
    { t: 0, ...BASE, ...desde },
    { t: 1, ...BASE, ...hasta }
  ]
  const con = exportar(nombre, 1, 1, 30, { 'esc-01': { keyframes } })
  const sin = exportar(`${nombre}-quieto`, 1, 1, 30, {})
  return { con: con.mp4, sin: sin.mp4, cuadros: con.cuadros.length }
}

/** La transformación del cuadro `n` (a 30 fps) entre `desde` (t = 0) y `hasta` (t = 1), como `interpolarTransform`. */
function enCuadro(n: number, desde: Partial<Transformacion>, hasta: Partial<Transformacion>): Transformacion {
  const p = Math.min(1, n / 30)
  const a = { ...BASE, ...desde }
  const b = { ...BASE, ...hasta }
  const mezcla = (k: keyof Transformacion) => a[k] + (b[k] - a[k]) * p
  return {
    escala: mezcla('escala'),
    x: mezcla('x'),
    y: mezcla('y'),
    rotacion: mezcla('rotacion'),
    opacidad: mezcla('opacidad')
  }
}

/** Compara los cuadros `ns` del export con keyframes con la referencia de la vista previa; da sus MAD. */
function comoLaVistaPrevia(
  r: { con: string; sin: string },
  ns: number[],
  desde: Partial<Transformacion>,
  hasta: Partial<Transformacion>
) {
  return ns.map((n) => {
    const esperado = afin(luma(r.sin, n), enCuadro(n, desde, hasta))
    const d = mad(luma(r.con, n), esperado)
    assert.ok(d <= 2, `cuadro ${n}: MAD ${d.toFixed(2)} contra la vista previa (máximo 2)`)
    return d
  })
}

test('dos keyframes que mueven x exportan, y el clip se mueve', { skip: !hay }, () => {
  const desde = { x: 0 }
  const hasta = { x: 0.25 }
  const r = exportarConKeyframes('kf-x', desde, hasta)
  assert.equal(r.cuadros, 30)
  comoLaVistaPrevia(r, [0, 15, 29], desde, hasta)
  const quieto = luma(r.sin, 29)
  const movido = mad(luma(r.con, 29), quieto)
  assert.ok(movido > 10, `el cuadro 29 se parece demasiado al clip sin mover (MAD ${movido.toFixed(2)})`)
})

test('la escala de 1 a 0,6 da la geometría de la vista previa', { skip: !hay }, () => {
  const desde = { escala: 1 }
  const hasta = { escala: 0.6 }
  comoLaVistaPrevia(exportarConKeyframes('kf-escala', desde, hasta), [0, 15, 29], desde, hasta)
})

test('un giro de 45° deja las cuatro esquinas dentro del cuadro', { skip: !hay }, () => {
  // De 0° a 90° en un segundo a escala 0,4: el cuadro 15 (t = 0,5) va a 45°. Sus cuatro esquinas caen dentro.
  const desde = { escala: 0.4, rotacion: 0 }
  const hasta = { escala: 0.4, rotacion: 90 }
  const r = exportarConKeyframes('kf-giro', desde, hasta)
  comoLaVistaPrevia(r, [15], desde, hasta)
  const sale = luma(r.con, 15)
  const esperado = afin(luma(r.sin, 15), enCuadro(15, desde, hasta))
  const a = Math.PI / 4
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ]) {
    // Un cuadradito de 3×3 a 10 px de la esquina por la diagonal, dentro (tiene imagen) y fuera (es negro), en el
    // export y en la referencia. Con el lienzo mal medido de `rotate`, las esquinas se cortaban.
    const ex = (sx * ANCHO * 0.4) / 2
    const ey = (sy * ALTO * 0.4) / 2
    const qx = ANCHO / 2 + Math.cos(a) * ex - Math.sin(a) * ey
    const qy = ALTO / 2 + Math.sin(a) * ex + Math.cos(a) * ey
    const largo = Math.hypot(qx - ANCHO / 2, qy - ALTO / 2)
    const punto = (d: number) => ({
      x: Math.round(qx + ((qx - ANCHO / 2) / largo) * d) - 1,
      y: Math.round(qy + ((qy - ALTO / 2) / largo) * d) - 1,
      w: 3,
      h: 3
    })
    const dentro = punto(-10)
    const fuera = punto(10)
    assert.ok(
      fuera.x > 0 && fuera.y > 0 && fuera.x < ANCHO - 3 && fuera.y < ALTO - 3,
      'la esquina cae fuera del cuadro'
    )
    for (const [nombre, img] of [
      ['el export', sale],
      ['la referencia', esperado]
    ] as const) {
      assert.ok(
        lleno(img, dentro) >= 0.75,
        `en ${nombre}, la esquina (${sx}, ${sy}) no tiene imagen en (${dentro.x}, ${dentro.y})`
      )
      assert.ok(lleno(img, fuera) <= 0.25, `en ${nombre}, más allá de la esquina (${sx}, ${sy}) no es negro`)
    }
  }
})

test('la opacidad de 1 a 0 funde a negro', { skip: !hay }, () => {
  const desde = { opacidad: 1 }
  const hasta = { opacidad: 0 }
  const r = exportarConKeyframes('kf-opacidad', desde, hasta)
  comoLaVistaPrevia(r, [0, 15, 29], desde, hasta)
  const todo = { x: 0, y: 0, w: ANCHO, h: ALTO }
  const brillo = [0, 15, 29].map((n) => media(luma(r.con, n), todo))
  assert.ok(brillo[0] > brillo[1] && brillo[1] > brillo[2], `no funde: ${brillo.map((b) => b.toFixed(1)).join(', ')}`)
})

test('un clip sin keyframes arma el mismo grafo que antes', { skip: !hay }, () => {
  // El grafo de su imagen tal como lo armaba `unir.py` antes de #262, con un clip de 1 s a 30 fps llevado a 720×1280.
  const dir = join(carpeta, 'grafo')
  mkdirSync(dir, { recursive: true })
  ffmpeg(
    ...['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=1', '-f', 'lavfi', '-i', 'sine=d=1'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
    join(dir, 'clip.mp4')
  )
  const codigo = [
    'import sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'm = unir.unir([Path(sys.argv[2])], [[(0.0, 1.0)]], None, 720, 1280, piezas_meta=[{}], limpiar_audio=False)',
    'print(";".join(m.video[0]))'
  ].join('\n')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..'), join(dir, 'clip.mp4')], {
    encoding: 'utf8',
    cwd: dir
  })
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  assert.equal(
    r.stdout.trim(),
    [
      '[@E@:v]fps=30,trim=start=0.000000:end=1.000000,setpts=PTS-STARTPTS[sv0_0]',
      '[sv0_0]null[cv_raw0]',
      '[cv_raw0]null[cv0]',
      '[cv0]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,fps=30[v_pre0]',
      '[v_pre0]null[v_base0]',
      '[v_base0]format=yuv420p[v0]'
    ].join(';')
  )
})

/*
 * El color del export (#283). Cada tramo pasa por Ut Video entre los dos FFmpeg de `hacer_tramo`; Ut Video guarda la
 * matriz BT.601 si nadie le dice otra, y el que codifica pide BT.709. FFmpeg 6.1 solo cambia la etiqueta; desde el 8
 * negocia el color y convierte de BT.601 a BT.709 de verdad: los colores saturados se corrían unos niveles de croma.
 * Aquí se exportan barras de color al mismo tamaño de la salida (la escala no toca nada) y se compara la croma de un
 * cuadro con la del clip. Con 6.1 la diferencia media es la de la compresión (0,02 niveles); con la conversión, 3,4.
 */

/** Los planos U y V del cuadro `n` (desde 0) de un MP4 de `ANCHO`×`ALTO` en yuv420p, tal como los guarda el archivo. */
function croma(mp4: string, n: number): Uint8Array {
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'error', '-i', mp4, '-vf', `select=eq(n\\,${n})`],
      ...['-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-']
    ],
    { maxBuffer: 64 * 1024 * 1024 }
  )
  assert.equal(r.status, 0, r.stderr?.toString())
  assert.equal(r.stdout.length, (ANCHO * ALTO * 3) / 2, `el cuadro ${n} no tiene ${ANCHO}×${ALTO}`)
  return new Uint8Array(r.stdout).subarray(ANCHO * ALTO)
}

for (const [caso, etiqueta] of [
  ['sin etiqueta de color', ''],
  ['etiquetado BT.709', ',setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709']
] as const)
  test(`el export no corre los colores de un clip ${caso}`, { skip: !hay }, () => {
    const nombre = `color-${etiqueta ? 'bt709' : 'sin'}`
    const r = exportar(nombre, 1, 1, 30, {}, () => `smptebars=size=${ANCHO}x${ALTO}:rate=30:duration=1${etiqueta}`)
    const clip = join(carpeta, 'trabajo', nombre, 'clips', 'esc-01.mp4')
    const a = croma(clip, 15)
    const b = croma(r.mp4, 15)
    let suma = 0
    for (let i = 0; i < a.length; i++) suma += Math.abs(a[i] - b[i])
    const d = suma / a.length
    assert.ok(d <= 1, `la croma del export se aleja ${d.toFixed(2)} niveles de la del clip (máximo 1)`)
  })
