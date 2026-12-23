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
 * modo post y devuelve los cuadros del MP4 (su MD5, en orden) y lo que dura su audio.
 */
function exportar(
  nombre: string,
  n: number,
  seg: number,
  fps: number,
  clips: Record<string, object>
): { cuadros: string[]; audio: number } {
  const proyecto = join(carpeta, 'trabajo', nombre)
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  const ids = Array.from({ length: n }, (_, i) => `esc-${String(i + 1).padStart(2, '0')}`)
  for (const [i, id] of ids.entries())
    ffmpeg(
      ...['-f', 'lavfi', '-i', `testsrc2=size=360x640:rate=${fps}:duration=${seg},hue=h=${i * 50}`],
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
    audio: Number(audio.stdout.trim())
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
