import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

/* ---------- Fuentes declaradas, imágenes en la pista principal y el proyecto vacío (Spec 15.H) ---------- */

/**
 * Lo que daba `unir.py` antes de la Spec 15.H (en f2412bd) para los proyectos de los dos tests de abajo: un proyecto sin
 * `fuentes` se exporta igual, con el mismo grafo (la huella de cada tramo y del audio en la caché) y la misma clave de
 * reutilización. Si un cambio a propósito los mueve, se vuelven a sacar del código de antes, nunca del nuevo.
 */
const GRAFOS_DE_ANTES = [
  'audio0:5b88f123f2a09dbc',
  'tramo0:8831aa37317de4de',
  'tramo1:318784c2189ee487',
  'tramo2:3b860e2b7390c5b8',
  'tramo3:7d45df8091eae866'
]
const CLAVE_DE_ANTES = '3d2821e57c14f1922b8826a5f304eb965f641f6c49648e812ca23f96abbf6300'

/**
 * `unir.py` sin `--post`, como lo lanza el Editor, con un Whisper de mentira: `hermit.transcribir` anota cada archivo
 * que le piden en `oidos.txt` del proyecto y contesta una palabra entre 0,2 y 0,5 s. Así se ve qué se transcribe sin
 * instalar ni cargar nada. Devuelve lo que dijo y la lista de lo transcrito.
 */
function unirEditor(proyecto: string, nombre: string, ...extra: string[]): { salida: string; oidos: string[] } {
  const oidos = join(proyecto, 'oidos.txt')
  const codigo = [
    'import sys',
    'from pathlib import Path',
    'scripts, oidos = sys.argv[1], Path(sys.argv[2])',
    'sys.argv = ["unir.py", *sys.argv[3:]]',
    'sys.path.insert(0, scripts)',
    'import hermit',
    'def transcribir(clip):',
    '    with oidos.open("a", encoding="utf-8") as f:',
    '        f.write(Path(clip).name + "\\n")',
    '    return {"segmentos": [{"start": 0.2, "end": 0.5, "text": "hola"}]}',
    'hermit.transcribir = transcribir',
    'hermit.python_hermit = lambda: Path(sys.executable)',
    'import unir',
    'unir.main()'
  ].join('\n')
  const r = spawnSync(
    python,
    [
      ...['-B', '-X', 'utf8', '-c', codigo, join(unir, '..'), oidos, nombre, '--estilo', 'prueba', '--en', proyecto],
      ...['--resolucion', '720p', '--sin-subtitulos', ...extra]
    ],
    { encoding: 'utf8', cwd: proyecto }
  )
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  let lista: string[] = []
  try {
    lista = readFileSync(oidos, 'utf8').split(/\r?\n/).filter(Boolean)
  } catch {}
  rmSync(oidos, { force: true })
  return { salida: r.stdout, oidos: lista }
}

/** Un clip de prueba: `seg` segundos de imagen que cambia en cada cuadro y un tono. */
const clipDePrueba = (ruta: string, seg: number, tono = 440) =>
  ffmpeg(
    ...['-f', 'lavfi', '-i', `testsrc2=size=360x640:rate=30:duration=${seg}`],
    ...['-f', 'lavfi', '-i', `sine=f=${tono}:d=${seg}`],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', ruta]
  )

/** Lo que mide ffprobe de un MP4: ancho, alto, cuadros y lo que dura su audio. */
function medir(mp4: string): { ancho: number; alto: number; cuadros: number; audio: number } {
  const pregunta = (args: string[]) =>
    spawnSync('ffprobe', ['-v', 'error', ...args, '-of', 'csv=p=0', mp4], { encoding: 'utf8' }).stdout.trim()
  const [ancho, alto, cuadros] = pregunta([
    ...['-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,nb_read_frames']
  ])
    .split(',')
    .map(Number)
  const audio = Number(pregunta(['-select_streams', 'a:0', '-show_entries', 'stream=duration']))
  return { ancho, alto, cuadros, audio }
}

/** El pico del audio del MP4 entre `desde` y `hasta` segundos, en dBFS (-Infinity si es silencio digital). */
function pico(mp4: string, desde: number, hasta: number): number {
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'info', '-ss', String(desde), '-to', String(hasta), '-i', mp4],
      ...['-vn', '-af', 'volumedetect', '-f', 'null', '-']
    ],
    { encoding: 'utf8' }
  )
  const m = /max_volume:\s*(-?[\d.]+|-inf) dB/.exec(r.stderr)
  assert.ok(m, r.stderr)
  return m[1] === '-inf' ? Number.NEGATIVE_INFINITY : Number(m[1])
}

/** Las huellas de los grafos de la caché de un export (`revision/cache/indice.json`): la de cada tramo y la del audio. */
function grafos(proyecto: string): string[] {
  const indice = JSON.parse(readFileSync(join(proyecto, 'revision', 'cache', 'indice.json'), 'utf8')) as Record<
    string,
    { tipo: string; lugar: number; partes: { grafo: string } }
  >
  return Object.values(indice)
    .sort((a, b) => a.tipo.localeCompare(b.tipo) || a.lugar - b.lugar)
    .map((d) => `${d.tipo}${d.lugar}:${d.partes.grafo}`)
}

test('un proyecto sin `fuentes` arma el mismo grafo y transcribe lo mismo que antes de la Spec 15.H', {
  skip: !hay
}, () => {
  // Tres clips de 3 s. Whisper (de mentira) oye hasta 0,5 s en todos, así que el corte automático los deja en 2 s. El
  // segundo tiene su `hasta`, pero su copia no y se corta donde él: los tres se transcriben, como siempre.
  const proyecto = join(carpeta, 'trabajo', 'viejo')
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  for (const i of [1, 2, 3]) clipDePrueba(join(proyecto, 'clips', `esc-0${i}.mp4`), 3, 300 + i * 60)
  const recortes = {
    version: 2,
    clips: {
      'esc-02': { hasta: 2.5, transicion: 'dissolve' },
      'esc-02~dup1': { fuente: 'esc-02' },
      'esc-03': { desde: 0.3 }
    },
    orden: ['esc-01', 'esc-02', 'esc-02~dup1', 'esc-03'],
    formato: 'vertical'
  }
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify(recortes))
  const r = unirEditor(proyecto, 'viejo', '--formato', 'vertical')
  assert.deepEqual(r.oidos.sort(), ['esc-01.mp4', 'esc-02.mp4', 'esc-03.mp4'])
  // Las huellas del grafo de cada tramo y del audio, las de `unir.py` antes de la Spec 15.H (f2412bd).
  assert.deepEqual(grafos(proyecto), GRAFOS_DE_ANTES)
})

test('la clave de reutilización de un proyecto sin `fuentes` es la de antes de la Spec 15.H', { skip: !hay }, () => {
  // Con archivos fijos (no clips de FFmpeg, que cambian de bytes con su versión) y sin el código de la capa ni de los
  // scripts, para que la clave dependa solo del proyecto.
  // Los archivos en la carpeta del proyecto, sin subcarpetas: su nombre se escribe igual en todos los sistemas.
  const proyecto = join(carpeta, 'trabajo', 'clave-vieja')
  mkdirSync(proyecto, { recursive: true })
  writeFileSync(join(proyecto, 'esc-01.mp4'), 'clip uno')
  writeFileSync(join(proyecto, 'esc-02.mp4'), 'clip dos')
  writeFileSync(join(proyecto, 'musica.wav'), 'musica')
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({ version: 2, clips: { 'esc-01': { hasta: 1 } }, audios: [{ src: 'musica.wav' }] })
  )
  const codigo = [
    'import sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'clips = [Path("esc-01.mp4"), Path("esc-02.mp4")]',
    'nada = Path.cwd() / "no-existe"',
    'print(unir.clave_exportar(["v", "--estilo", "prueba"], Path("."), clips, "libx264", nada, nada, nada))'
  ].join('\n')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..')], { encoding: 'utf8', cwd: proyecto })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), CLAVE_DE_ANTES)
})

test('una imagen de 2 s junto a un clip: dura lo suyo, suena en silencio y no se transcribe', { skip: !hay }, () => {
  const proyecto = join(carpeta, 'trabajo', 'con-imagen')
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  mkdirSync(join(proyecto, 'medios'), { recursive: true })
  clipDePrueba(join(proyecto, 'clips', 'esc-01.mp4'), 1)
  const foto = join(proyecto, 'medios', 'foto.png')
  ffmpeg('-f', 'lavfi', '-i', 'color=c=red:s=64x96', '-frames:v', '1', foto)
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({
      version: 2,
      clips: { 'imagen-1': { hasta: 2 } },
      fuentes: [{ id: 'imagen-1', ruta: 'medios/foto.png', tipo: 'imagen' }],
      orden: ['esc-01', 'imagen-1'],
      formato: 'vertical'
    })
  )
  const r = unirEditor(proyecto, 'imagen', '--formato', 'vertical')
  // Whisper solo oye el clip: la imagen no tiene nada que oír.
  assert.deepEqual(r.oidos, ['esc-01.mp4'])
  const mp4 = join(proyecto, 'out', 'prueba-imagen.mp4')
  const m = medir(mp4)
  assert.equal(m.cuadros, 90, `${m.cuadros} cuadros: el clip (1 s) y la imagen (2 s) son 90 a 30 fps`)
  assert.ok(Math.abs(m.audio - 3) < 0.05, `el audio dura ${m.audio} s y el video 3 s`)
  assert.ok(pico(mp4, 0.1, 0.9) > -30, 'el clip suena')
  assert.ok(pico(mp4, 1.1, 2.9) < -60, 'bajo la imagen, silencio')
  const clave = (): string => JSON.parse(readFileSync(join(proyecto, 'revision', 'exportar.clave'), 'utf8')).clave
  const antes = clave()
  // Otra imagen en el mismo archivo es otro video: no se reutiliza el de antes.
  ffmpeg('-f', 'lavfi', '-i', 'color=c=blue:s=64x96', '-frames:v', '1', foto)
  const otra = unirEditor(proyecto, 'imagen', '--formato', 'vertical')
  assert.doesNotMatch(otra.salida, /Nada cambió/)
  assert.notEqual(clave(), antes)
})

test('un proyecto vacío con un audio: video negro del largo del audio, en el formato elegido', { skip: !hay }, () => {
  const proyecto = join(carpeta, 'trabajo', 'vacio')
  mkdirSync(join(proyecto, 'audio'), { recursive: true })
  ffmpeg('-f', 'lavfi', '-i', 'sine=f=330:d=2', join(proyecto, 'audio', 'musica.wav'))
  const audio = { id: 'aud-1', nombre: 'musica', src: 'audio/musica.wav', inicio: 0, fin: 0, en: 0.5, volumen: 1 }
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({ version: 2, clips: {}, fuentes: [], subtitulos: [], formato: 'horizontal', audios: [audio] })
  )
  const r = unirEditor(proyecto, 'vacio', '--formato', 'horizontal')
  assert.deepEqual(r.oidos, [])
  const mp4 = join(proyecto, 'out', 'prueba-vacio.mp4')
  const m = medir(mp4)
  assert.deepEqual([m.ancho, m.alto], [1280, 720])
  assert.equal(m.cuadros, 75, `${m.cuadros} cuadros: el audio entra a los 0,5 s y dura 2, así que 2,5 s son 75`)
  assert.ok(Math.abs(m.audio - 2.5) < 0.05, `el audio dura ${m.audio} s`)
  assert.ok(pico(mp4, 0.6, 2.4) > -30, 'suena el audio')
  // Negro: el cuadro del medio, reducido a un píxel gris, no pasa del negro de video (16).
  const px = spawnSync(
    'ffmpeg',
    [
      ...['-v', 'error', '-ss', '1.2', '-i', mp4, '-frames:v', '1', '-vf', 'scale=1:1'],
      ...['-pix_fmt', 'gray', '-f', 'rawvideo', '-']
    ],
    { encoding: 'buffer' }
  ).stdout
  assert.equal(px.length, 1)
  assert.ok(px[0] <= 20, `el fondo es negro (${px[0]})`)
})
