import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import {
  type AjusteClip,
  type ClipRecorte,
  calcularPosiciones,
  clipsActivos,
  factorDucking,
  MIN_LINEA_SUB,
  type PistaAudio,
  proyectarSubtitulos,
  rangosDeVoz,
  type SubtituloItem,
  subtitulosDeClips,
  vozEn
} from '../shared/recortes.ts'
import { enlazarAudioEnEdicion, separarAudioEnEdicion } from '../shared/recortes-acciones.ts'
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
): { cuadros: string[]; audio: number; mp4: string } {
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
 * instalar ni cargar nada. La voz TTS también es de mentira: una escena con `voces/esc-NN.json` suena con el
 * `revision/esc-NN-voz.mp4` que ya esté en el proyecto (hecho con FFmpeg), sin pedir ninguna voz. Devuelve lo que dijo
 * y la lista de lo transcrito.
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
    'import voz_tts',
    'def preparar(proyecto, clips, revision):',
    '    return {c.stem: {"mp4": revision / f"{c.stem}-voz.mp4", "segmentos": []} for c in clips',
    '            if (proyecto / "voces" / f"{c.stem}.json").exists() and (revision / f"{c.stem}-voz.mp4").exists()}',
    'voz_tts.preparar = preparar',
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

/**
 * El pico del audio del MP4 entre `desde` y `hasta` segundos, en dBFS (-Infinity si es silencio digital). Con `hz`,
 * solo el de esa frecuencia (un paso de banda estrecho): así se sabe qué tono suena.
 */
function pico(mp4: string, desde: number, hasta: number, hz?: number): number {
  const banda = hz ? `bandpass=f=${hz}:width_type=q:w=8,` : ''
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'info', '-ss', String(desde), '-to', String(hasta), '-i', mp4],
      ...['-vn', '-af', `${banda}volumedetect`, '-f', 'null', '-']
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

/* ---------- Solo el audio: la mezcla entera o un audio, en WAV o M4A (Spec 15.L) ---------- */

/**
 * Lo que daba `unir.py` antes de la Spec 15.L para el MP4 del proyecto de `proyectoConMusica` (un clip de 3 s y una
 * música que acaba antes que él): el mismo grafo de cada tramo y del audio. Si un cambio a propósito los mueve, se
 * vuelven a sacar del código de antes, nunca del nuevo.
 */
const GRAFOS_CON_MUSICA = ['audio0:96e417056f05c5ad', 'tramo0:f951afbc4fd9ffe2']

/** La sonoridad integrada (LUFS) y el pico verdadero (dBTP) de un archivo, como la mide `ebur128`. */
function sonoridad(archivo: string): { lufs: number; pico: number } {
  const r = spawnSync(
    'ffmpeg',
    ['-nostdin', '-hide_banner', '-i', archivo, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
    { encoding: 'utf8' }
  )
  const resumen = r.stderr.slice(r.stderr.lastIndexOf('Summary:'))
  const lufs = /I:\s+(-?[\d.]+) LUFS/.exec(resumen)
  const pico = /Peak:\s+(-?[\d.]+) dBFS/.exec(resumen)
  assert.ok(lufs && pico, r.stderr)
  return { lufs: Number(lufs[1]), pico: Number(pico[1]) }
}

/** Lo que dura un archivo de audio, según ffprobe. */
const largoDe = (archivo: string): number =>
  Number(
    spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', archivo], {
      encoding: 'utf8'
    }).stdout.trim()
  )

/**
 * Un proyecto con un clip de 3 s (su `hasta`, así Whisper no lo corta) y `audios` en `recortes.json`; los archivos de
 * audio son tonos en estéreo de `audio/`, uno por nombre, de los segundos que se pidan. En estéreo, como la música: la
 * mezcla lleva todo a estéreo, y un archivo mono pasaría con 3 dB menos en cada canal.
 */
function proyectoConMusica(
  nombre: string,
  audios: object[],
  tonos: Record<string, number>,
  clip: object = { hasta: 3 }
): string {
  const proyecto = join(carpeta, 'trabajo', nombre)
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  mkdirSync(join(proyecto, 'audio'), { recursive: true })
  clipDePrueba(join(proyecto, 'clips', 'esc-01.mp4'), 3)
  for (const [i, [archivo, seg]] of Object.entries(tonos).entries())
    ffmpeg('-f', 'lavfi', '-i', `sine=f=${550 + i * 110}:d=${seg}`, '-ac', '2', join(proyecto, 'audio', archivo))
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({ version: 2, clips: { 'esc-01': clip }, formato: 'vertical', audios })
  )
  return proyecto
}

/** La música como la pone el Editor (`AUDIO_INSERTADO`): al 35 %, ducking de 65 % y fundidos de 0,02 s. */
const musica = (extra: object) => ({
  id: 'mus-1',
  nombre: 'musica',
  src: 'audio/musica.wav',
  inicio: 0,
  en: 0.5,
  volumen: 0.35,
  fadeIn: 0.02,
  fadeOut: 0.02,
  ducking: 0.65,
  ...extra
})

test('el MP4 de un proyecto con música que acaba antes que el video es el de antes de la Spec 15.L', {
  skip: !hay
}, () => {
  const proyecto = proyectoConMusica('mp4-musica', [musica({ fin: 2 })], { 'musica.wav': 5 })
  unirEditor(proyecto, 'mp4-musica', '--formato', 'vertical')
  assert.deepEqual(grafos(proyecto), GRAFOS_CON_MUSICA)
})

test('la mezcla entera sale en WAV y en M4A: dura lo que la línea, a −14 LUFS y con el pico ≤ −1 dBTP', {
  skip: !hay
}, () => {
  // La música entra al segundo 1 y dura 5 s: pasa del final del video (3 s), que es donde acaba la mezcla.
  const proyecto = proyectoConMusica('mezcla', [musica({ en: 1, fin: 5 })], { 'musica.wav': 5 })
  for (const ext of ['wav', 'm4a']) {
    const r = unirEditor(proyecto, 'mezcla', '--formato', 'vertical', '--solo-audio', ext)
    // El mismo pedido otra vez, sin cambios, no se rehace.
    const otra = unirEditor(proyecto, 'mezcla', '--formato', 'vertical', '--solo-audio', ext)
    assert.match(otra.salida, /Nada cambió/)
    const archivo = join(proyecto, 'out', `prueba-mezcla.${ext}`)
    assert.match(r.salida, new RegExp(`Listo: .*prueba-mezcla\\.${ext}`))
    assert.ok(Math.abs(largoDe(archivo) - 3) < 0.05, `${ext}: dura ${largoDe(archivo)} s y la línea 3 s`)
    const s = sonoridad(archivo)
    assert.ok(Math.abs(s.lufs + 14) <= 1, `${ext}: ${s.lufs} LUFS, y el MP4 va a −14`)
    assert.ok(s.pico <= -1, `${ext}: el pico verdadero es ${s.pico} dBTP`)
  }
  // Sin grafo de video: la caché solo tiene el audio, y no se escribió ningún MP4.
  assert.ok(
    grafos(proyecto).every((g) => g.startsWith('audio')),
    grafos(proyecto).join(', ')
  )
  assert.throws(() => readFileSync(join(proyecto, 'out', 'prueba-mezcla.mp4')))
  // El formato es parte de la clave: tras el M4A, el WAV se vuelve a hacer y no se toma el de antes por bueno.
  assert.doesNotMatch(unirEditor(proyecto, 'mezcla', '--solo-audio', 'wav').salida, /Nada cambió/)
})

test('la mezcla en M4A es el audio mismo del MP4: el mismo grafo y los mismos paquetes', { skip: !hay }, () => {
  const proyecto = proyectoConMusica('igual', [musica({ fin: 2 })], { 'musica.wav': 5 })
  unirEditor(proyecto, 'igual', '--formato', 'vertical')
  const audioMp4 = grafos(proyecto).filter((g) => g.startsWith('audio'))
  unirEditor(proyecto, 'igual', '--formato', 'vertical', '--solo-audio', 'm4a')
  assert.deepEqual(
    grafos(proyecto).filter((g) => g.startsWith('audio')),
    audioMp4
  )
  const paquetes = (archivo: string) =>
    spawnSync('ffmpeg', ['-v', 'error', '-i', archivo, '-map', '0:a', '-c', 'copy', '-f', 'framemd5', '-'], {
      encoding: 'utf8'
    })
      .stdout.split('\n')
      .filter((l) => l && !l.startsWith('#'))
  const mp4 = paquetes(join(proyecto, 'out', 'prueba-igual.mp4'))
  assert.ok(mp4.length > 10)
  assert.deepEqual(paquetes(join(proyecto, 'out', 'prueba-igual.m4a')), mp4)
  // Exportar el audio no le quita al MP4 su registro: el siguiente MP4 sin cambios se reutiliza.
  assert.match(unirEditor(proyecto, 'igual', '--formato', 'vertical').salida, /Nada cambió/)
})

test('un audio solo: su recorte, su volumen y sus fundidos, al nivel de su fuente (sin master)', { skip: !hay }, () => {
  // El tono va de 1 a 3 s de su archivo y entra al 0,5; el otro, al 50 %. El clip suena debajo, pero no sale.
  const uno = { id: 'tono-1', nombre: 'tono', src: 'audio/tono.wav', inicio: 1, fin: 3, en: 0.5, volumen: 1 }
  const audios = [
    { ...uno, fadeIn: 0.3, fadeOut: 0.3 },
    { ...uno, id: 'tono-2', src: 'audio/otro.wav', volumen: 0.5 },
    musica({ fin: 2 })
  ]
  const proyecto = proyectoConMusica('pieza', audios, { 'tono.wav': 6, 'otro.wav': 6, 'musica.wav': 5 })
  const fuente = pico(join(proyecto, 'audio', 'tono.wav'), 1.5, 2.5)
  unirEditor(proyecto, 'pieza', '--formato', 'vertical', '--solo-audio', 'wav', '--audio-id', 'tono-1')
  const wav = join(proyecto, 'out', 'prueba-pieza-tono-1.wav')
  assert.ok(Math.abs(largoDe(wav) - 2) < 0.02, `dura ${largoDe(wav)} s: su recorte, de 1 a 3 s`)
  const medio = pico(wav, 0.5, 1.5)
  assert.ok(Math.abs(medio - fuente) < 0.3, `suena a ${medio} dBFS y su fuente a ${fuente}: sin master`)
  assert.ok(pico(wav, 0, 0.05) < medio - 6, 'empieza con su fundido de entrada')
  assert.ok(pico(wav, 1.95, 2) < medio - 6, 'acaba con su fundido de salida')
  const sonoro = sonoridad(wav).lufs
  assert.ok(Math.abs(sonoro + 14) > 2, `no se lleva a −14 LUFS (${sonoro})`)
  // Al 50 %: 6 dB por debajo de su fuente. Y en M4A, del mismo largo.
  unirEditor(proyecto, 'pieza', '--formato', 'vertical', '--solo-audio', 'm4a', '--audio-id', 'tono-2')
  const m4a = join(proyecto, 'out', 'prueba-pieza-tono-2.m4a')
  assert.ok(Math.abs(largoDe(m4a) - 2) < 0.05, `dura ${largoDe(m4a)} s`)
  const mitad = pico(m4a, 0.5, 1.5)
  assert.ok(Math.abs(mitad - (fuente - 6.02)) < 0.5, `al 50 % suena a ${mitad} dBFS: 6 dB bajo ${fuente}`)
})

test('una línea de tiempo sin pista principal exporta su audio hasta el final del último', { skip: !hay }, () => {
  const proyecto = join(carpeta, 'trabajo', 'solo-audios')
  mkdirSync(join(proyecto, 'audio'), { recursive: true })
  ffmpeg('-f', 'lavfi', '-i', 'sine=f=330:d=2', join(proyecto, 'audio', 'a.wav'))
  ffmpeg('-f', 'lavfi', '-i', 'sine=f=440:d=3', join(proyecto, 'audio', 'b.wav'))
  const audios = [
    { id: 'a', nombre: 'a', src: 'audio/a.wav', inicio: 0, fin: 0, en: 0.5, volumen: 1 },
    { id: 'b', nombre: 'b', src: 'audio/b.wav', inicio: 0, fin: 0, en: 1, volumen: 1 }
  ]
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({ version: 2, clips: {}, fuentes: [], subtitulos: [], formato: 'vertical', audios })
  )
  unirEditor(proyecto, 'solo-audios', '--solo-audio', 'wav')
  const wav = join(proyecto, 'out', 'prueba-solo-audios.wav')
  assert.ok(Math.abs(largoDe(wav) - 4) < 0.05, `dura ${largoDe(wav)} s: el segundo acaba a los 4 s`)
  assert.ok(pico(wav, 3.2, 3.8) > -30, 'suena hasta el final')
})

test('la clave de reutilización cambia con el formato y con el audio elegido', { skip: !hay }, () => {
  // Los mismos archivos fijos que la clave de antes de la Spec 15.H: sin pedir audio, la clave es esa.
  const proyecto = join(carpeta, 'trabajo', 'clave-audio')
  mkdirSync(proyecto, { recursive: true })
  writeFileSync(join(proyecto, 'esc-01.mp4'), 'clip uno')
  writeFileSync(join(proyecto, 'esc-02.mp4'), 'clip dos')
  writeFileSync(join(proyecto, 'musica.wav'), 'musica')
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({ version: 2, clips: { 'esc-01': { hasta: 1 } }, audios: [{ src: 'musica.wav' }] })
  )
  const codigo = [
    'import json, sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'clips = [Path("esc-01.mp4"), Path("esc-02.mp4")]',
    'nada = Path.cwd() / "no-existe"',
    'pedidos = [[], ["--solo-audio", "wav"], ["--solo-audio", "m4a"], ["--solo-audio", "wav", "--audio-id", "a"],',
    '           ["--solo-audio", "wav", "--audio-id", "b"], ["--solo-audio", "m4a", "--audio-id", "a"]]',
    'print(json.dumps([unir.clave_exportar(["v", "--estilo", "prueba", *p], Path("."), clips, "libx264", nada, nada,',
    '                                      nada) for p in pedidos]))'
  ].join('\n')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..')], { encoding: 'utf8', cwd: proyecto })
  assert.equal(r.status, 0, r.stderr)
  const claves = JSON.parse(r.stdout) as string[]
  // La del MP4 es la de siempre; cada formato y cada audio, la suya.
  assert.equal(claves[0], CLAVE_DE_ANTES)
  assert.equal(new Set(claves).size, claves.length)
})

test('la música que pasa del final del video se apaga con él, sin cortarse de golpe', { skip: !hay }, () => {
  // El clip, mudo; la música entra al segundo 0,5 y dura 5 s: el video acaba a los 3.
  const proyecto = proyectoConMusica(
    'al-final',
    [musica({ fin: 5, volumen: 1, ducking: 0 })],
    { 'musica.wav': 5 },
    { hasta: 3, silencio: true }
  )
  unirEditor(proyecto, 'al-final', '--formato', 'vertical', '--solo-audio', 'wav')
  const wav = join(proyecto, 'out', 'prueba-al-final.wav')
  const lleno = pico(wav, 1, 1.4)
  assert.ok(pico(wav, 2.9, 2.98) < lleno - 12, 'en la última décima ya casi no suena')
  assert.ok(pico(wav, 2.2, 2.4) < lleno - 1, 'el fundido empieza antes del final')
})

/* ---------- Un proyecto donde no suena nada (issue 338) ---------- */

/** Un proyecto de fotos de 1 s, sin clips, con `extra` en su `recortes.json`. */
function proyectoDeFotos(nombre: string, fotos: number, extra: object = {}): string {
  const proyecto = join(carpeta, 'trabajo', nombre)
  mkdirSync(join(proyecto, 'medios'), { recursive: true })
  mkdirSync(join(proyecto, 'audio'), { recursive: true })
  const ids = Array.from({ length: fotos }, (_, i) => `foto-${i + 1}`)
  for (const [i, id] of ids.entries())
    ffmpeg(
      '-f',
      'lavfi',
      '-i',
      `color=c=${i ? 'blue' : 'red'}:s=64x96`,
      '-frames:v',
      '1',
      join(proyecto, 'medios', `${id}.png`)
    )
  ajustarFotos(proyecto, ids, extra)
  return proyecto
}

const ajustarFotos = (proyecto: string, ids: string[], extra: object) =>
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({
      version: 2,
      clips: Object.fromEntries(ids.map((id) => [id, { hasta: 1 }])),
      fuentes: ids.map((id) => ({ id, ruta: `medios/${id}.png`, tipo: 'imagen' })),
      orden: ids,
      subtitulos: [],
      formato: 'vertical',
      ...extra
    })
  )

/** Un tono en estéreo de `seg` segundos con su pico a `db` dBFS. */
const tonoA = (ruta: string, seg: number, db: number) => {
  const onda = `${(10 ** (db / 20)).toFixed(6)}*sin(2*PI*1000*t)`
  ffmpeg(...['-f', 'lavfi', '-i', `aevalsrc=${onda}|${onda}:s=48000:d=${seg}`], ...['-c:a', 'pcm_s24le', ruta])
}

/** Un audio de la línea que suena entero, tal cual, desde el principio. */
const sonido = (src: string, extra: object = {}) => ({
  id: 'son-1',
  nombre: 'son',
  src,
  inicio: 0,
  fin: 0,
  en: 0,
  volumen: 1,
  ...extra
})

const callado = (mp4: string, largo: number) => {
  const m = medir(mp4)
  assert.ok(Math.abs(m.audio - largo) < 0.05, `lleva su pista de audio: dura ${m.audio} s y el video ${largo} s`)
  assert.ok(pico(mp4, 0, largo) < -80, `la pista va en silencio (${pico(mp4, 0, largo)} dBFS)`)
}

test('una foto sola se exporta, con su pista de audio en silencio, y con una canción después se masteriza', {
  skip: !hay
}, () => {
  const proyecto = proyectoDeFotos('una-foto', 1)
  const r = unirEditor(proyecto, 'una-foto')
  const mp4 = join(proyecto, 'out', 'prueba-una-foto.mp4')
  callado(mp4, 1)
  assert.match(r.salida, /^Audio sin masterizar: .*silencio/m)
  assert.doesNotMatch(r.salida, /LUFS/)
  // Sin cambios, el MP4 en silencio se reutiliza como cualquiera.
  assert.match(unirEditor(proyecto, 'una-foto').salida, /Nada cambió/)
  // Con una canción, el audio en silencio de la caché ya no vale: se hace y se masteriza.
  tonoA(join(proyecto, 'audio', 'cancion.wav'), 1, -30)
  ajustarFotos(proyecto, ['foto-1'], { audios: [sonido('audio/cancion.wav')] })
  const con = unirEditor(proyecto, 'una-foto')
  assert.match(con.salida, /Audio: se hace/)
  assert.ok(Math.abs(sonoridad(mp4).lufs + 14) <= 1, `${sonoridad(mp4).lufs} LUFS`)
  // Y al quitarla, vuelve a callar.
  ajustarFotos(proyecto, ['foto-1'], {})
  unirEditor(proyecto, 'una-foto')
  callado(mp4, 1)
})

test('dos fotos con una transición se exportan en silencio', { skip: !hay }, () => {
  const proyecto = proyectoDeFotos('dos-fotos', 2, {
    clips: { 'foto-1': { hasta: 1, transicion: 'fade', transicionDur: 0.4 }, 'foto-2': { hasta: 1 } }
  })
  unirEditor(proyecto, 'dos-fotos')
  const mp4 = join(proyecto, 'out', 'prueba-dos-fotos.mp4')
  callado(mp4, medir(mp4).cuadros / 30)
  assert.ok(medir(mp4).cuadros < 60, 'la transición se come parte de la unión')
})

test('un clip con su fila en silencio se exporta callado', { skip: !hay }, () => {
  const proyecto = proyectoConMusica('fila-muda', [musica({ fin: 2 })], { 'musica.wav': 5 })
  const ajustes = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ ...ajustes, pistaAudio: { silenciada: true } }))
  unirEditor(proyecto, 'fila-muda', '--formato', 'vertical')
  callado(join(proyecto, 'out', 'prueba-fila-muda.mp4'), 3)
})

test('un sonido muy bajo, a −60 dBFS, se masteriza como siempre', { skip: !hay }, () => {
  const proyecto = proyectoDeFotos('bajito', 1, { audios: [sonido('audio/bajo.wav')] })
  tonoA(join(proyecto, 'audio', 'bajo.wav'), 1, -60)
  unirEditor(proyecto, 'bajito')
  const { lufs } = sonoridad(join(proyecto, 'out', 'prueba-bajito.mp4'))
  assert.ok(Math.abs(lufs + 14) <= 1, `sale a ${lufs} LUFS`)
})

test('un golpe tan corto que no se puede medir sale como suena', { skip: !hay }, () => {
  // Menos de 0,4 s en total: el medidor no da ninguna cifra, pero se oye.
  const proyecto = proyectoDeFotos('golpe', 1, {
    clips: { 'foto-1': { hasta: 0.3 } },
    audios: [sonido('audio/golpe.wav')]
  })
  tonoA(join(proyecto, 'audio', 'golpe.wav'), 0.2, -12)
  unirEditor(proyecto, 'golpe')
  const sale = pico(join(proyecto, 'out', 'prueba-golpe.mp4'), 0, 0.3)
  assert.ok(Math.abs(sale + 12) < 1.5, `el golpe sale a ${sale} dBFS y su fuente a −12`)
})

test('exportar solo el audio de un proyecto en silencio dice que no hay nada que oír', { skip: !hay }, () => {
  const mudo = sonido('audio/mudo.wav', { silencio: true })
  const proyecto = proyectoDeFotos('audio-mudo', 1, { audios: [mudo] })
  tonoA(join(proyecto, 'audio', 'mudo.wav'), 1, -12)
  // El MP4 primero: deja en la caché su audio en silencio, que el M4A no puede dar por bueno.
  unirEditor(proyecto, 'audio-mudo')
  for (const pedido of [['wav'], ['m4a'], ['m4a'], ['wav', '--audio-id', 'son-1']]) {
    const r = correrOyendo(proyecto, 'audio-mudo', {}, { editor: true, extra: ['--solo-audio', ...pedido] })
    assert.notEqual(r.status, 0, `${pedido}: ${r.stdout}`)
    // El motivo, para el Editor (`leerMotivo`) y para quien lo corre a mano.
    const motivo = JSON.parse(/^HERMIT_MOTIVO: (.+)$/m.exec(r.stdout)?.[1] ?? '""')
    assert.match(motivo, pedido.length > 1 ? /^Ese audio no suena/ : /^No suena nada/)
    assert.ok(r.stderr.includes(motivo), r.stderr)
    assert.doesNotMatch(r.stdout + r.stderr, /LUFS|Traceback/)
    const out = join(proyecto, 'out')
    assert.deepEqual(
      readdirSync(out).filter((f) => /\.(wav|m4a)$/.test(f)),
      [],
      'no deja un archivo que no suena'
    )
  }
})

test('masterizar.mjs a mano no masteriza el silencio y dice por qué', { skip: !hay }, () => {
  const dir = mkdtempSync(join(carpeta, 'master-'))
  const correr = (nombre: string) =>
    spawnSync('node', [join(unir, '..', 'masterizar.mjs'), join(dir, nombre), join(dir, `master-${nombre}`)], {
      encoding: 'utf8'
    })
  ffmpeg('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '1', join(dir, 'silencio.wav'))
  const mudo = correr('silencio.wav')
  assert.equal(mudo.status, 3)
  assert.match(mudo.stderr, /La entrada está en silencio/)
  assert.doesNotMatch(mudo.stderr, /No llegó/)
  // El WAV sale igual, en el formato del master: `video-clips` sigue con él si un corte no suena.
  assert.ok(Math.abs(largoDe(join(dir, 'master-silencio.wav')) - 1) < 0.01)
  tonoA(join(dir, 'golpe.wav'), 0.2, -12)
  const golpe = correr('golpe.wav')
  assert.equal(golpe.status, 3)
  assert.match(golpe.stderr, /no se puede medir/)
  tonoA(join(dir, 'bajo.wav'), 1, -60)
  assert.equal(correr('bajo.wav').status, 0)
})

/* ---------- El audio separado de un clip: por tramo, con su velocidad, la voz TTS y un ducking (Spec 15.C) ---------- */

/** Un clip como lo ve el Editor, para separar su audio con el mismo código que la interfaz y la acción del agente. */
const clipDelEditor = (nombre: string, duracion: number, voz?: string): ClipRecorte => ({
  nombre,
  ruta: `clips/${nombre}.mp4`,
  duracion,
  desde: 0,
  hasta: 0,
  transicion: '',
  quita: [],
  cortes: [],
  volumen: 1,
  silencio: false,
  audioSeparado: false,
  fadeIn: 0,
  fadeOut: 0,
  ...(voz ? { voz } : {})
})

type Escena = { seg: number; tono: number; nivel?: number }

/**
 * Un proyecto con una escena por elemento de `escenas` (`esc-01`, `esc-02`…: `seg` segundos de imagen y un tono de
 * `tono` Hz, a `nivel` de su volumen) y los tonos de `audio/` que se pidan; devuelve su carpeta y los clips del Editor.
 * Todo en estéreo, como en `proyectoConMusica`: un archivo mono pasaría con 3 dB menos en cada canal. `recortes.json`
 * lo escribe `guardarRecortes`.
 */
function proyectoConEscenas(
  nombre: string,
  escenas: Escena[],
  tonos: Record<string, Escena> = {}
): { proyecto: string; clips: ClipRecorte[] } {
  const proyecto = join(carpeta, 'trabajo', nombre)
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  mkdirSync(join(proyecto, 'audio'), { recursive: true })
  const tono = ({ seg, tono, nivel = 1 }: Escena) => `sine=f=${tono}:d=${seg},volume=${nivel}`
  const clips = escenas.map((e, i) => {
    const id = `esc-${String(i + 1).padStart(2, '0')}`
    ffmpeg(
      ...['-f', 'lavfi', '-i', `testsrc2=size=360x640:rate=30:duration=${e.seg}`, '-f', 'lavfi', '-i', tono(e)],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', '-shortest'],
      join(proyecto, 'clips', `${id}.mp4`)
    )
    return clipDelEditor(id, e.seg)
  })
  for (const [archivo, e] of Object.entries(tonos))
    ffmpeg('-f', 'lavfi', '-i', tono(e), '-ac', '2', join(proyecto, 'audio', archivo))
  return { proyecto, clips }
}

const guardarRecortes = (proyecto: string, ajustes: Record<string, Partial<AjusteClip>>, audios: object[]) =>
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({ version: 2, clips: ajustes, formato: 'vertical', audios })
  )

/** Separa el audio de `nombre` como «Separar audio» del Editor (`separarAudioEnEdicion`): sus pistas se llaman sep-N. */
function separar(clips: ClipRecorte[], ajustes: Record<string, Partial<AjusteClip>>, nombre: string) {
  return separarAudioEnEdicion(clips, { ajustes: ajustes as Record<string, AjusteClip>, audios: [] }, nombre, (k) => {
    return `sep-${k + 1}`
  })
}

test('un clip a 2× separado suena en su segundo y lo que dura cada tramo, y sus tramos de origen callan', {
  skip: !hay
}, () => {
  // esc-01 (3 s) y esc-03 (2 s), mudos. esc-02 (4 s) va a 2× y sin su segundo 1-2 (`quita`): dos tramos, de 0,5 s
  // (en 3) y 1 s (en 3,5). Separado, el segundo tramo se mueve bajo esc-03 (al segundo 5).
  const { proyecto, clips } = proyectoConEscenas('separado-2x', [
    { seg: 3, tono: 330 },
    { seg: 4, tono: 660 },
    { seg: 2, tono: 990 }
  ])
  const ajustes: Record<string, Partial<AjusteClip>> = {
    'esc-01': { hasta: 3, silencio: true },
    'esc-02': { hasta: 4, velocidad: 2, quita: [[1, 2]] },
    'esc-03': { hasta: 2, silencio: true }
  }
  const sep = separar(clips, ajustes, 'esc-02')
  assert.deepEqual(
    sep.audios.map((a) => [a.id, a.inicio, a.fin, a.en, a.velocidad]),
    [
      ['sep-1', 0, 1, 3, 2],
      ['sep-2', 2, 4, 3.5, 2]
    ]
  )
  const audios = sep.audios.map((a) => (a.id === 'sep-2' ? { ...a, en: 5 } : a))
  guardarRecortes(proyecto, sep.ajustes, audios)
  // Cada tramo, solo: a 2× dura la mitad de su fuente.
  for (const [id, largo] of [
    ['sep-1', 0.5],
    ['sep-2', 1]
  ] as const) {
    unirEditor(proyecto, 'separado-2x', '--solo-audio', 'wav', '--audio-id', id)
    const wav = join(proyecto, 'out', `prueba-separado-2x-${id}.wav`)
    assert.ok(Math.abs(largoDe(wav) - largo) < 0.03, `${id} dura ${largoDe(wav)} s y a 2× son ${largo}`)
  }
  // La mezcla: suena cada tramo en su sitio y lo que dura; el clip, en su lugar, calla.
  unirEditor(proyecto, 'separado-2x', '--solo-audio', 'wav')
  const wav = join(proyecto, 'out', 'prueba-separado-2x.wav')
  assert.ok(Math.abs(largoDe(wav) - 6.5) < 0.05, `la mezcla dura ${largoDe(wav)} s y la línea 6,5`)
  assert.ok(pico(wav, 0.2, 2.8) < -60, 'esc-01 va mudo')
  assert.ok(pico(wav, 3.1, 3.4) > -30, 'el primer tramo suena en 3–3,5')
  assert.ok(pico(wav, 3.6, 4.9) < -60, 'el primer tramo acaba en 3,5 y el segundo ya no suena en su sitio de origen')
  assert.ok(pico(wav, 5.1, 5.9) > -30, 'el segundo tramo suena donde se movió, 5–6')
  assert.ok(pico(wav, 6.1, 6.4) < -60, 'y acaba en 6: a 2×, un segundo')
})

test('una escena TTS separada da su voz generada, la escena calla y enlazarla exporta como antes', {
  skip: !hay
}, () => {
  // esc-01 es TTS: su clip suena a 200 Hz y su voz (`revision/esc-01-voz.mp4`, hecha con FFmpeg) a 1000. esc-02, mudo.
  const { proyecto, clips } = proyectoConEscenas('separado-tts', [
    { seg: 3, tono: 200 },
    { seg: 3, tono: 660 }
  ])
  mkdirSync(join(proyecto, 'voces'), { recursive: true })
  mkdirSync(join(proyecto, 'revision'), { recursive: true })
  writeFileSync(join(proyecto, 'voces', 'personajes.json'), JSON.stringify({ Ana: 'voz-de-prueba' }))
  writeFileSync(join(proyecto, 'voces', 'esc-01.json'), JSON.stringify([{ quien: 'Ana', texto: 'Hola.' }]))
  ffmpeg(
    ...['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=f=1000:d=3'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
    join(proyecto, 'revision', 'esc-01-voz.mp4')
  )
  clips[0] = { ...clips[0], voz: 'revision/esc-01-voz.mp4' }
  const ajustes: Record<string, Partial<AjusteClip>> = {
    'esc-01': { hasta: 3 },
    'esc-02': { hasta: 3, silencio: true }
  }
  // Sin separar: la escena suena con su voz. Sus grafos son los de «enlazar» de abajo.
  guardarRecortes(proyecto, ajustes, [])
  unirEditor(proyecto, 'separado-tts', '--formato', 'vertical')
  const enlazada = grafos(proyecto)
  const sep = separar(clips, ajustes, 'esc-01')
  assert.deepEqual(
    sep.audios.map((a) => [a.src, a.inicio, a.fin, a.en]),
    [['revision/esc-01-voz.mp4', 0, 3, 0]]
  )
  // La voz separada se mueve bajo esc-02: en 0–3 no suena nada, en 3–6 la voz (1000 Hz) y no el clip (200).
  const movida = sep.audios.map((a) => ({ ...a, en: 3 }))
  const comprobar = (caso: string) => {
    unirEditor(proyecto, 'separado-tts', '--solo-audio', 'wav')
    const wav = join(proyecto, 'out', 'prueba-separado-tts.wav')
    assert.ok(pico(wav, 0.2, 2.8) < -60, `${caso}: la escena separada calla`)
    const voz = pico(wav, 3.2, 5.8, 1000)
    assert.ok(voz > -30, `${caso}: suena la voz generada (${voz} dBFS a 1000 Hz)`)
    assert.ok(pico(wav, 3.2, 5.8, 200) < voz - 20, `${caso}: no el audio del clip`)
  }
  // Como la deja el Editor (el clip mudo y a 0)…
  guardarRecortes(proyecto, sep.ajustes, movida)
  comprobar('separada')
  // …y con «Activar audio» en el clip separado: la previa no lo oye (`audioSeparado`), y el export tampoco.
  guardarRecortes(
    proyecto,
    { ...sep.ajustes, 'esc-01': { ...sep.ajustes['esc-01'], silencio: false, volumen: 1 } },
    movida
  )
  comprobar('separada y con su audio activado')
  // Enlazarla otra vez: los mismos grafos que antes de separarla.
  const en = enlazarAudioEnEdicion({ ajustes: sep.ajustes, audios: movida }, 'esc-01')
  assert.deepEqual(en.audios, [])
  guardarRecortes(proyecto, en.ajustes, en.audios)
  unirEditor(proyecto, 'separado-tts', '--formato', 'vertical')
  assert.deepEqual(grafos(proyecto), enlazada)
})

test('la regla de ducking de la previa es la del export: `factor_ducking` de unir.py es `factorDucking`', {
  skip: !hay
}, () => {
  const casos = [
    [{}, true],
    [{ ducking: 0.65 }, true],
    [{ ducking: 0.65 }, false],
    [{ ducking: 0.01 }, true],
    [{ ducking: 0.011 }, true],
    [{ ducking: 2 }, true],
    [{ ducking: -1 }, true],
    [{ ducking: 0.65, origenClip: 'esc-01' }, true],
    [{ ducking: 0, origenClip: 'esc-01' }, false]
  ] as const
  const codigo = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'print(json.dumps([unir.factor_ducking(a, s) for a, s in json.loads(sys.argv[2])]))'
  ].join('\n')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..'), JSON.stringify(casos)], {
    encoding: 'utf8'
  })
  assert.equal(r.status, 0, r.stderr)
  const export_ = JSON.parse(r.stdout) as number[]
  casos.forEach(([a, suena], i) => {
    assert.ok(Math.abs(export_[i] - factorDucking(a, suena)) < 1e-6, `${JSON.stringify(a)}, voz ${suena}`)
  })
})

test('el ducking del export da la ganancia de la previa: sin bajar la voz ni los sonidos', { skip: !hay }, (t) => {
  // esc-01 (3 s) suena enlazado: es voz en 0–3. esc-02 (4 s) va a 2× y separado, y su voz lleva ducking (puesto a mano):
  // es voz en 3–5 y no baja. esc-03 es un congelado de 1 s (5–6): no suena, no es voz. esc-04 (3 s), mudo: 6–9.
  // La música (al 50 %, ducking 65 %) baja bajo la voz; el sonido (ducking 0) nunca.
  const { proyecto, clips } = proyectoConEscenas(
    'ducking',
    [
      { seg: 3, tono: 330 },
      { seg: 4, tono: 440 },
      { seg: 3, tono: 550 },
      { seg: 3, tono: 660 }
    ],
    { 'musica.wav': { seg: 10, tono: 770 }, 'golpe.wav': { seg: 9, tono: 880 } }
  )
  const ajustes: Record<string, Partial<AjusteClip>> = {
    'esc-01': { hasta: 3 },
    'esc-02': { hasta: 4, velocidad: 2 },
    'esc-03': { congelarEn: 0.5, hasta: 1 },
    'esc-04': { hasta: 3, silencio: true }
  }
  const sep = separar(clips, ajustes, 'esc-02')
  const voz = { ...sep.audios[0], ducking: 0.65 }
  const musica: PistaAudio = {
    ...{ id: 'musica', nombre: 'musica', src: 'audio/musica.wav', inicio: 0, fin: 9, en: 0, volumen: 0.5 },
    ...{ silencio: false, fadeIn: 0, fadeOut: 0, ducking: 0.65 }
  }
  const golpe: PistaAudio = {
    ...{ id: 'golpe', nombre: 'golpe', src: 'audio/golpe.wav', inicio: 0, fin: 8, en: 0.5, volumen: 1 },
    ...{ silencio: false, fadeIn: 0, fadeOut: 0, ducking: 0 }
  }
  const audios = [voz, musica, golpe]
  guardarRecortes(proyecto, sep.ajustes, audios)
  // La previa: dónde suena voz y lo que multiplica a cada audio.
  const rangos = rangosDeVoz(calcularPosiciones(clips, sep.ajustes), sep.ajustes, audios)
  assert.deepEqual(rangos, [
    [0, 3],
    [3, 5]
  ])
  const ventanas: [number, number][] = [
    [0.7, 2.8],
    [3.2, 4.8],
    [5.2, 5.8],
    [6.2, 8.3]
  ]
  // El export: cada audio solo (`--audio-id`, sin master), en esas ventanas de la línea, frente a su fuente.
  const fuente = { voz: pico(join(proyecto, 'clips', 'esc-02.mp4'), 0.5, 3.5), musica: 0, golpe: 0 }
  fuente.musica = pico(join(proyecto, 'audio', 'musica.wav'), 1, 2)
  fuente.golpe = pico(join(proyecto, 'audio', 'golpe.wav'), 1, 2)
  for (const a of audios) {
    unirEditor(proyecto, 'ducking', '--solo-audio', 'wav', '--audio-id', a.id)
    const wav = join(proyecto, 'out', `prueba-ducking-${a.id}.wav`)
    const fin = a.en + (a.fin - a.inicio) / (a.velocidad ?? 1)
    for (const [x, y] of ventanas) {
      if (x < a.en || y > fin) continue
      const previa = (a.volumen ?? 1) * factorDucking(a, vozEn((x + y) / 2, rangos))
      const esperado = fuente[a.id === 'sep-1' ? 'voz' : (a.id as 'musica' | 'golpe')] + 20 * Math.log10(previa)
      const medido = pico(wav, x - a.en, y - a.en)
      t.diagnostic(`${a.id} ${x}–${y} s: previa ×${previa} (${esperado.toFixed(2)} dBFS), export ${medido} dBFS`)
      assert.ok(
        Math.abs(medido - esperado) < (a.id === 'sep-1' ? 1.5 : 0.5),
        `${a.id} en ${x}–${y} s: el export suena a ${medido} dBFS y la previa a ${esperado.toFixed(2)}`
      )
    }
  }
})

test('el audio separado de un clip se limpia de ruido como el del clip, y la música no', { skip: !hay }, () => {
  // Un clip con un tono bajo (−40 dBFS), por debajo de la compuerta de `LIMPIAR`, y una música con el mismo tono.
  const { proyecto, clips } = proyectoConEscenas('limpio', [{ seg: 3, tono: 440, nivel: 0.08 }], {
    'bajo.wav': { seg: 3, tono: 440, nivel: 0.08 }
  })
  const ajustes: Record<string, Partial<AjusteClip>> = { 'esc-01': { hasta: 3 } }
  const sep = separar(clips, ajustes, 'esc-01')
  const musica = { id: 'bajo', nombre: 'bajo', src: 'audio/bajo.wav', inicio: 0, fin: 3, en: 0, volumen: 1 }
  guardarRecortes(proyecto, sep.ajustes, [...sep.audios, musica])
  const fuente = pico(join(proyecto, 'clips', 'esc-01.mp4'), 0.5, 2.5)
  unirEditor(proyecto, 'limpio', '--solo-audio', 'wav', '--audio-id', 'sep-1')
  const limpio = pico(join(proyecto, 'out', 'prueba-limpio-sep-1.wav'), 0.5, 2.5)
  assert.ok(limpio < fuente - 12, `la compuerta lo baja: ${limpio} dBFS, y su fuente ${fuente}`)
  unirEditor(proyecto, 'limpio', '--solo-audio', 'wav', '--audio-id', 'bajo')
  const tal = pico(join(proyecto, 'out', 'prueba-limpio-bajo.wav'), 0.5, 2.5)
  assert.ok(Math.abs(tal - pico(join(proyecto, 'audio', 'bajo.wav'), 0.5, 2.5)) < 0.5, `la música, tal cual (${tal})`)
})

/* ---------- La pista de subtítulos es lo que quema el export (Spec 15.E) ---------- */

/**
 * `unir.py` como lo lanza el Editor, sin `--sin-subtitulos`: Whisper es de mentira y oye en cada clip lo que diga `oye`
 * (por nombre de archivo, en segundos del clip). La capa de Remotion no se dibuja (no hay sus dependencias): el export
 * quema el ASS de respaldo, con las fuentes del sistema. Con `sinPil`, un `PIL` que no se deja importar va primero en `PYTHONPATH`.
 */
function unirOyendo(proyecto: string, nombre: string, oye: Record<string, object[]>, sinPil = false) {
  const r = correrOyendo(proyecto, nombre, oye, { sinPil })
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
}

/** Lo mismo, sin exigir que acabe bien. `editor`: con lo que le pone el servidor cuando el export sale del Editor. */
function correrOyendo(
  proyecto: string,
  nombre: string,
  oye: Record<string, object[]>,
  { sinPil = false, editor = false, extra = [] as string[] } = {}
) {
  // Las tablas de las fuentes (anchos y ajustes de cada una), sin los TTF: el ASS mide con ellas, igual con Pillow que
  // sin él.
  const fuentes = join(unir, '..', '..', 'assets', 'fonts')
  mkdirSync(fuentes, { recursive: true })
  for (const f of ['anchos.json', 'ajustes.json']) cpSync(join(VIDEO_BASE, 'assets', 'fonts', f), join(fuentes, f))
  const codigo = [
    'import json, sys',
    'from pathlib import Path',
    'scripts, oye = sys.argv[1], json.loads(sys.argv[2])',
    'sys.argv = ["unir.py", *sys.argv[3:]]',
    'sys.path.insert(0, scripts)',
    'import hermit',
    'hermit.transcribir = lambda clip: {"segmentos": oye.get(Path(clip).name, [])}',
    'hermit.python_hermit = lambda: Path(sys.executable)',
    'import voz_tts',
    'voz_tts.preparar = lambda proyecto, clips, revision: {}',
    'import unir',
    'unir.main()'
  ].join('\n')
  const env: NodeJS.ProcessEnv = { ...process.env, HERMIT_RENDER: editor ? 'editor' : '' }
  if (sinPil) {
    const pil = join(proyecto, '..', `${nombre}-sin-pil`)
    mkdirSync(join(pil, 'PIL'), { recursive: true })
    writeFileSync(join(pil, 'PIL', '__init__.py'), 'raise ImportError("sin Pillow")\n')
    env.PYTHONPATH = [pil, env.PYTHONPATH].filter(Boolean).join(process.platform === 'win32' ? ';' : ':')
  }
  const r = spawnSync(
    python,
    [
      ...['-B', '-X', 'utf8', '-c', codigo, join(unir, '..'), JSON.stringify(oye), nombre, '--estilo', 'prueba'],
      ...['--en', proyecto, '--resolucion', '720p', '--formato', 'vertical', ...extra]
    ],
    { encoding: 'utf8', cwd: proyecto, env }
  )
  if (sinPil) assert.equal(spawnSync(python, ['-c', 'import PIL'], { env }).status === 0, false, 'Pillow sigue a mano')
  return r
}

/** Los subtítulos que el export le dio a la capa (`revision/overlays.json`): texto, tramo y palabras. */
const subtitulosDelExport = (proyecto: string) =>
  (JSON.parse(readFileSync(join(proyecto, 'revision', 'overlays.json'), 'utf8')).subtitulos as SubtituloItem[]).map(
    (s) => ({ texto: s.texto, inicio: s.inicio, fin: s.fin, palabras: s.palabras })
  )

const sha = (archivo: string) => createHash('sha256').update(readFileSync(archivo)).digest('hex')

/** El cuadro del MP4 en el segundo `t`, como su MD5. */
const cuadroEn = (mp4: string, t: number) =>
  spawnSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-f', 'md5', '-'], {
    encoding: 'utf8'
  }).stdout.trim()

test('un video recién hecho: la pista del Editor es lo que quema el export, de lo que se oyó en cada clip', {
  skip: !hay
}, () => {
  // esc-01 se corta en 2,5 s y esc-02 empieza en 0,5: «hola» (0,2–0,73 de su clip) queda fuera, «mundo» no.
  const { proyecto, clips } = proyectoConEscenas('recien-hecho', [
    { seg: 3, tono: 330 },
    { seg: 3, tono: 660 }
  ])
  const ajustes: Record<string, Partial<AjusteClip>> = { 'esc-01': { hasta: 2.5 }, 'esc-02': { desde: 0.5, hasta: 3 } }
  guardarRecortes(proyecto, ajustes, [])
  const oye = {
    'esc-01.mp4': [{ start: 0.4, end: 1.6, text: 'uno dos tres cuatro' }],
    'esc-02.mp4': [{ start: 0.2, end: 1.4, text: 'hola mundo' }]
  }
  unirOyendo(proyecto, 'recien-hecho', oye)
  // Lo que oyó en cada clip queda en su segundo de fuente, con la huella del clip: lo lee el servidor.
  const oido = JSON.parse(readFileSync(join(proyecto, 'revision', 'transcripcion-clips.json'), 'utf8'))
  assert.deepEqual(Object.keys(oido).sort(), ['esc-01', 'esc-02'])
  assert.deepEqual(oido['esc-02'].segmentos, oye['esc-02.mp4'])
  assert.equal(oido['esc-01'].huella, sha(join(proyecto, 'clips', 'esc-01.mp4')))
  // La pista del Editor, de lo mismo y con la misma regla, es lo que dibuja la capa del export.
  const pos = calcularPosiciones(clips, ajustes as Record<string, AjusteClip>)
  const pista = subtitulosDeClips(pos, {
    'esc-01': oido['esc-01'].segmentos,
    'esc-02': oido['esc-02'].segmentos
  }).map((s) => ({ texto: s.texto, inicio: s.inicio, fin: s.fin, palabras: s.palabras }))
  assert.deepEqual(
    pista.map((s) => s.texto),
    ['uno dos tres', 'cuatro', 'mundo']
  )
  assert.deepEqual(subtitulosDelExport(proyecto), pista)
})

test('una línea editada es lo que quema el MP4, en el segundo de su clip y sin Pillow', { skip: !hay }, () => {
  // La línea va anclada a esc-02 (0,5–1,5 de su clip) y guardada en otro segundo: esc-01 dura 1,5, así que sale en 2–3.
  const { proyecto } = proyectoConEscenas('linea-editada', [
    { seg: 3, tono: 330 },
    { seg: 3, tono: 660 }
  ])
  const doc = (subtitulos: object[]) =>
    writeFileSync(
      join(proyecto, 'recortes.json'),
      JSON.stringify({
        version: 2,
        clips: { 'esc-01': { hasta: 1.5 }, 'esc-02': { hasta: 3 } },
        formato: 'vertical',
        subtitulos
      })
    )
  const linea = {
    id: 'sub-1',
    texto: 'HOLA',
    inicio: 7,
    fin: 8,
    palabras: [{ t: 'HOLA', s: 7, e: 8 }],
    ancla: { clip: 'esc-02', palabras: [{ t: 'HOLA', s: 0.5, e: 1.5 }] }
  }
  const mp4 = join(proyecto, 'out', 'prueba-linea-editada.mp4')
  doc([])
  unirOyendo(proyecto, 'linea-editada', {}, true)
  const sinLinea = [1, 2.5].map((t) => cuadroEn(mp4, t))
  doc([linea])
  unirOyendo(proyecto, 'linea-editada', {}, true)
  assert.deepEqual(
    subtitulosDelExport(proyecto).map((s) => [s.texto, s.inicio, s.fin]),
    [['HOLA', 2, 3]]
  )
  const ass = readFileSync(join(proyecto, 'revision', 'subtitulos.ass'), 'utf8')
  assert.match(ass, /^Dialogue: .*,0:00:02\.00,0:00:03\.00,.*HOLA/m)
  // Quemada: el cuadro de 2,5 s cambia; el de 1 s, fuera de la línea, es el mismo.
  assert.equal(cuadroEn(mp4, 1), sinLinea[0])
  assert.notEqual(cuadroEn(mp4, 2.5), sinLinea[1])
})

/**
 * Lo que daba `unir.py` antes de la Spec 15.E (en 100404b) para un proyecto con subtítulos ya editados, sin ancla: la
 * capa (`overlays.json`), el ASS, los grafos y la clave de reutilización. Si un cambio a propósito los mueve, se vuelven
 * a sacar del código de antes, nunca del nuevo.
 */
const EDITADOS_DE_ANTES = {
  overlays: 'cc585dfcc120383ef377d9bc7faf29ad263e78b042fe82d97156781ee7d5d95a',
  // Medido con el `unir.py` de `spec/15-editable` tras la Spec 22, sin la 15.E, igual que la clave: la Spec 22 cambió la línea del estilo
  // `Overlay` de los textos (sin sombra ni márgenes); las líneas de los subtítulos son las de antes.
  ass: '5cb5cb1825d692b9b1843ece4516afeffd82feb38e0a09767db44fa289e6640e',
  grafos: ['audio0:38b7de53a97e3818', 'tramo0:e763f42b58905966', 'tramo1:94bacf3c1d69d467'],
  // La clave lleva las huellas de `assets/fonts`, donde la Spec 22 añadió `ajustes.json`: cambia con ella, no con la 15.E.
  clave: 'b6cc97a68c44f9bc8fb561545e9ac5b31c1def92920c980d811408b24e96d527'
}
const SUBTITULOS_EDITADOS = {
  subtitulos: [
    { id: 'sub-1', texto: 'hola mundo', inicio: 0.5, fin: 1.5 },
    {
      id: 'sub-2',
      texto: 'adiós',
      inicio: 2,
      fin: 2.8,
      palabras: [{ t: 'adiós', s: 2, e: 2.8 }]
    }
  ],
  subEstilo: { plantilla: 'placa', renglones: 2 }
}

test('un proyecto con subtítulos ya editados exporta como antes de la Spec 15.E', { skip: !hay }, () => {
  const { proyecto } = proyectoConEscenas('editados', [
    { seg: 2, tono: 330 },
    { seg: 2, tono: 660 }
  ])
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({
      version: 2,
      clips: { 'esc-01': { hasta: 2 }, 'esc-02': { hasta: 2, transicion: 'dissolve' } },
      formato: 'vertical',
      ...SUBTITULOS_EDITADOS
    })
  )
  unirOyendo(proyecto, 'editados', {})
  assert.equal(sha(join(proyecto, 'revision', 'overlays.json')), EDITADOS_DE_ANTES.overlays)
  assert.equal(sha(join(proyecto, 'revision', 'subtitulos.ass')), EDITADOS_DE_ANTES.ass)
  assert.deepEqual(grafos(proyecto), EDITADOS_DE_ANTES.grafos)
  // La clave, con archivos fijos y sin el código de los scripts ni de la capa, como la de la Spec 15.H.
  const fijo = join(carpeta, 'trabajo', 'editados-clave')
  mkdirSync(fijo, { recursive: true })
  writeFileSync(join(fijo, 'esc-01.mp4'), 'clip uno')
  writeFileSync(join(fijo, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, ...SUBTITULOS_EDITADOS }))
  const codigo = [
    'import sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'nada = Path.cwd() / "no-existe"',
    'print(unir.clave_exportar(["v", "--estilo", "prueba"], Path("."), [Path("esc-01.mp4")], "libx264", nada, nada, nada))'
  ].join('\n')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..')], { encoding: 'utf8', cwd: fijo })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), EDITADOS_DE_ANTES.clave)
})

test('tras un recorte, unir.py tampoco deja trozos ni líneas que se pisen, con el mismo mínimo', { skip: !hay }, () => {
  const clips = [clipDelEditor('esc-01', 4), clipDelEditor('esc-02', 6)]
  const base = { volumen: 1, silencio: false, audioSeparado: false, fadeIn: 0, fadeOut: 0, transicion: '' }
  const ajustes = {
    'esc-01': { ...base, desde: 1, hasta: 4, quita: [], cortes: [] },
    'esc-02': { ...base, desde: 0, hasta: 6, quita: [], cortes: [] }
  } as Record<string, AjusteClip>
  const antes = calcularPosiciones(clips, {})
  const pos = calcularPosiciones(clips, ajustes)
  const oido = {
    'esc-01': [{ start: 0.4, end: 3.6, text: 'Hoy vamos a ver cómo queda la pista de subtítulos' }],
    'esc-02': [{ start: 0.5, end: 2.5, text: 'Cada línea va con su clip' }]
  }
  const anclados = subtitulosDeClips(antes, oido)
  const bloques = pos.eff.map((e, i) => ({
    clip: e.c.nombre,
    segs: e.segs,
    S: pos.S[i],
    vel: e.vel,
    normal: e.congelarEn === undefined && !e.reversa
  }))
  const codigo = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'print(json.dumps([unir.MIN_LINEA_SUB, unir.proyectar_subtitulos(json.loads(sys.argv[3]), json.loads(sys.argv[2]))]))'
  ].join('\n')
  const r = spawnSync(
    python,
    ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..'), JSON.stringify(bloques), JSON.stringify(anclados)],
    { encoding: 'utf8', cwd: carpeta }
  )
  assert.equal(r.status, 0, r.stderr)
  const [minimo, py] = JSON.parse(r.stdout) as [number, SubtituloItem[]]
  // Las dos copias del mínimo dicen lo mismo.
  assert.equal(minimo, MIN_LINEA_SUB)
  assert.deepEqual(py, proyectarSubtitulos(anclados, pos))
  assert.equal(py[0].texto, 'a ver cómo queda')
  for (let i = 0; i + 1 < py.length; i++) assert.ok(py[i].fin <= py[i + 1].inicio, `${py[i].texto} pisa la siguiente`)
})

test('la regla de la pista es la del export: `subtitulos_de_clips` y `proyectar_subtitulos` de unir.py', {
  skip: !hay
}, () => {
  // Un montaje con de todo: un corte con transición, un pedazo quitado, un clip a 2×, su copia y uno en reversa.
  const clips = [clipDelEditor('esc-01', 8), clipDelEditor('esc-02', 6), clipDelEditor('esc-03', 4)]
  const base = { volumen: 1, silencio: false, audioSeparado: false, fadeIn: 0, fadeOut: 0, transicion: '' }
  const ajustes = {
    'esc-01': { ...base, desde: 0.3, hasta: 7, quita: [[5, 6]], cortes: [{ t: 3, transicion: 'dissolve' }] },
    'esc-02': { ...base, desde: 0, hasta: 6, quita: [], cortes: [], velocidad: 2 },
    'esc-02~dup1': { ...base, fuente: 'esc-02', desde: 1, hasta: 5, quita: [], cortes: [] },
    'esc-03': { ...base, desde: 0, hasta: 4, quita: [], cortes: [], reversa: true }
  } as Record<string, AjusteClip>
  const pos = calcularPosiciones(clips, ajustes, ['esc-01', 'esc-02', 'esc-02~dup1', 'esc-03'])
  const oido = {
    'esc-01': [
      { start: 0.2, end: 2.9, text: 'esto se dice antes del corte' },
      { start: 4.6, end: 6.4, text: 'y esto cruza lo quitado' }
    ],
    'esc-02': [{ start: 0.5, end: 4.5, text: 'a doble velocidad todo dura la mitad' }],
    'esc-03': [{ start: 0, end: 3, text: 'al revés no' }]
  }
  // El mismo montaje para unir.py: cada bloque con su clip, sus tramos, su segundo de salida y su velocidad.
  const bloques = pos.eff.map((e, i) => ({
    clip: e.c.nombre,
    segs: e.segs,
    S: pos.S[i],
    vel: e.vel,
    normal: e.congelarEn === undefined && !e.reversa
  }))
  const porBloque = Object.fromEntries(pos.eff.map((e) => [e.c.nombre, oido[(e.c.fuente ?? e.c.nombre) as 'esc-01']]))
  const editadas = [
    { id: 'vieja', texto: 'sin ancla', inicio: 1, fin: 2 },
    { id: 'mia', texto: 'mía', inicio: 0, fin: 1, ancla: { clip: 'esc-02', palabras: [{ t: 'mía', s: 2, e: 3 }] } }
  ]
  const codigo = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'bloques, oido, editadas = json.loads(sys.argv[2]), json.loads(sys.argv[3]), json.loads(sys.argv[4])',
    'print(json.dumps([unir.subtitulos_de_clips(bloques, oido), unir.proyectar_subtitulos(editadas, bloques)]))'
  ].join('\n')
  const r = spawnSync(
    python,
    [
      '-B',
      '-X',
      'utf8',
      '-c',
      codigo,
      join(unir, '..'),
      ...[bloques, porBloque, editadas].map((x) => JSON.stringify(x))
    ],
    { encoding: 'utf8', cwd: carpeta }
  )
  assert.equal(r.status, 0, r.stderr)
  const [auto, proyectadas] = JSON.parse(r.stdout) as SubtituloItem[][]
  const ts = subtitulosDeClips(pos, oido)
  assert.ok(ts.length >= 5, `${ts.length} líneas`)
  assert.equal(
    ts.some((s) => s.texto.includes('revés')),
    false
  )
  assert.deepEqual(auto, ts)
  assert.deepEqual(proyectadas, proyectarSubtitulos(editadas, pos))
})

test('con líneas demasiado cortas y con cortes sin guardar, unir.py da la misma pista que el Editor (#321)', {
  skip: !hay
}, () => {
  // mulberry32: siempre los mismos casos.
  let semilla = 321
  const azar = () => {
    semilla = (semilla + 0x6d2b79f5) | 0
    let x = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  const cent = (n: number) => Math.round(n * 100) / 100
  const base = { volumen: 1, silencio: false, audioSeparado: false, fadeIn: 0, fadeOut: 0, transicion: '', quita: [] }
  const clips = [clipDelEditor('esc-01', 12), clipDelEditor('esc-02', 4)]
  const casos = [0.5, 1, 2, 4].flatMap((velocidad) =>
    Array.from({ length: 60 }, (_, vuelta) => {
      const oido: { start: number; end: number; text: string }[] = []
      for (let t = azar(), n = 0; t < 11; ) {
        const fin = cent(Math.min(12, t + 0.1 + azar() * 2.4))
        const cuantas = 1 + Math.floor(azar() * 5)
        oido.push({ start: cent(t), end: fin, text: Array.from({ length: cuantas }, () => `p${++n}`).join(' ') })
        t = fin + (azar() < 0.5 ? 0 : azar() * 0.8)
      }
      // Uno de cada tres cortes, con transición: los bloques se solapan.
      const corte = { t: cent(1 + azar() * 10), ...(vuelta % 3 ? {} : { transicion: 'dissolve' }) }
      const pos = calcularPosiciones(clips, {
        'esc-01': { ...base, desde: 0, hasta: 12, velocidad, cortes: [corte] },
        'esc-02': { ...base, desde: 0, hasta: 4, cortes: [] }
      } as Record<string, AjusteClip>)
      const trans = { 'esc-01': oido, 'esc-02': [{ start: 0, end: 1, text: 'final' }] }
      const bloques = pos.eff.map((e, i) => ({
        clip: e.c.nombre,
        segs: e.segs,
        S: pos.S[i],
        vel: e.vel,
        normal: e.congelarEn === undefined && !e.reversa
      }))
      // La guardada es la del montaje sin el corte, a la velocidad normal: cambia todo lo que puede cambiar.
      const guardada = subtitulosDeClips(calcularPosiciones(clips, {}), trans)
      return { pos, bloques, trans, guardada }
    })
  )
  const entrada = join(carpeta, 'paridad-321.json')
  writeFileSync(
    entrada,
    JSON.stringify(casos.map(({ bloques, trans, guardada }) => ({ bloques, trans, guardada }))),
    'utf8'
  )
  const codigo = [
    'import json, sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'casos = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))',
    'print(json.dumps([[unir.subtitulos_de_clips(c["bloques"], c["trans"]),',
    '                   unir.proyectar_subtitulos(c["guardada"], c["bloques"])] for c in casos]))'
  ].join('\n')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..'), entrada], {
    encoding: 'utf8',
    cwd: carpeta,
    maxBuffer: 64 * 1024 * 1024
  })
  assert.equal(r.status, 0, r.stderr)
  const py = JSON.parse(r.stdout) as [SubtituloItem[], SubtituloItem[]][]
  casos.forEach(({ pos, trans, guardada }, i) => {
    assert.deepEqual(py[i][0], subtitulosDeClips(pos, trans), `la automática, caso ${i}`)
    assert.deepEqual(py[i][1], proyectarSubtitulos(guardada, pos), `la guardada, caso ${i}`)
    // Y no falta ni se repite nada de lo que se oye (en una transición, dos líneas pueden sonar a la vez).
    const palabras = (textos: string[]) => textos.join(' ').split(' ').sort()
    const dicho = palabras([...trans['esc-01'], ...trans['esc-02']].map((s) => s.text))
    assert.deepEqual(palabras(py[i][0].map((s) => s.texto)), dicho, `las palabras, caso ${i}`)
  })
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

/* ---------- La puerta del guion y el corte automático (Spec 15.F) ---------- */

/** Las escenas que `unir.py` dice que no coinciden con su guion, como las lee el servidor. */
const distintas = (salida: string): object[] =>
  [...salida.matchAll(/^HERMIT_GUION: (.+)$/gm)].map((m) => JSON.parse(m[1]))

test('la puerta del guion para a mano y en el Editor solo avisa, también si se reutiliza el MP4', {
  skip: !hay
}, () => {
  const { proyecto } = proyectoConEscenas('guion', [
    { seg: 3, tono: 330 },
    { seg: 3, tono: 660 }
  ])
  const ajustes = (clips: Record<string, object>) =>
    writeFileSync(
      join(proyecto, 'recortes.json'),
      JSON.stringify({ version: 2, clips, formato: 'vertical', subtitulos: [] })
    )
  const dialogo = (id: string, texto: string) => writeFileSync(join(proyecto, 'dialogos', `${id}.txt`), texto)
  mkdirSync(join(proyecto, 'dialogos'))
  ajustes({})
  dialogo('esc-01', 'uno dos tres')
  dialogo('esc-02', 'mañana iré al «río»')
  const oye = {
    'esc-01.mp4': [{ start: 0.2, end: 1, text: 'uno dos tres' }],
    'esc-02.mp4': [{ start: 0.2, end: 1, text: 'ayer comí pan' }]
  }
  const mp4 = join(proyecto, 'out', 'prueba-guion.mp4')
  const correr = (editor: boolean) => correrOyendo(proyecto, 'guion', oye, { editor })
  const aMano = () => {
    const r = correr(false)
    assert.notEqual(r.status, 0, r.stdout)
    assert.match(r.stdout, /Escenas que no dicen lo del guion/)
    assert.match(r.stderr, /--forzar/)
  }
  aMano()
  assert.equal(existsSync(mp4), false, 'a mano no deja el MP4')

  const aviso = [{ clip: 'esc-02', guion: 'mañana iré al «río»', oido: 'ayer comí pan' }]
  const primero = correr(true)
  assert.equal(primero.status, 0, `${primero.stdout}\n${primero.stderr}`)
  assert.ok(existsSync(mp4))
  assert.deepEqual(distintas(primero.stdout), aviso)
  // Sin cambios se reutiliza el MP4, que sigue teniendo esa escena: el aviso también.
  const igual = correr(true)
  assert.match(igual.stdout, /Nada cambió/)
  assert.deepEqual(distintas(igual.stdout), aviso)
  // Lo que exportó el Editor no le abre la puerta a quien lo corre a mano.
  aMano()

  // La escena sale entera del video: ya no hay de qué avisar.
  ajustes({ 'esc-02': { quita: [[0, 3]] } })
  const sinEscena = correr(true)
  assert.equal(sinEscena.status, 0, `${sinEscena.stdout}\n${sinEscena.stderr}`)
  assert.deepEqual(distintas(sinEscena.stdout), [])
  // Vuelve, y su guion ya dice lo mismo que el clip. A mano se reutiliza, como siempre.
  ajustes({})
  dialogo('esc-02', 'Ayer comí pan.')
  const limpio = correr(true)
  assert.equal(limpio.status, 0, `${limpio.stdout}\n${limpio.stderr}`)
  assert.deepEqual(distintas(limpio.stdout), [])
  assert.match(correr(false).stdout, /Nada cambió/)
})

test('el corte automático se guarda sin redondear, y es lo que dura en la línea y en el MP4', { skip: !hay }, () => {
  const { proyecto, clips } = proyectoConEscenas(
    'fin-exacto',
    Array.from({ length: 3 }, (_, i) => ({ seg: 4, tono: 300 + i * 60 }))
  )
  // La copia lleva su propio `hasta`, que no es el corte automático de esc-01.
  const ajustes: Record<string, Partial<AjusteClip>> = { 'esc-01~dup1': { fuente: 'esc-01', hasta: 1 } }
  guardarRecortes(proyecto, ajustes, [])
  // 1,92 + 0,35 = 2,27 s: el cuadro 68, 2,2667 s. Con un decimal eran 2,3: un cuadro de más por clip.
  const oye = Object.fromEntries(clips.map((c) => [`${c.nombre}.mp4`, [{ start: 0.2, end: 1.92, text: 'hola' }]]))
  unirOyendo(proyecto, 'fin-exacto', oye)
  const guardado = JSON.parse(readFileSync(join(proyecto, 'revision', 'transcripcion-clips.json'), 'utf8'))
  assert.deepEqual(
    clips.map((c) => guardado[c.nombre].fin),
    clips.map(() => 68 / 30)
  )
  const medidos = clips.map((c) => ({ ...c, finAuto: guardado[c.nombre].fin as number }))
  const linea = calcularPosiciones(clipsActivos(medidos, ajustes), ajustes as Record<string, AjusteClip>).total
  const { cuadros } = medir(join(proyecto, 'out', 'prueba-fin-exacto.mp4'))
  assert.equal(cuadros, 3 * 68 + 30)
  assert.ok(Math.abs(linea - cuadros / 30) < 1e-6, `la línea dura ${linea} s y el MP4 ${cuadros / 30}`)
})

test('una escena con voz generada también guarda su corte, sin decir que se transcribió', { skip: !hay }, () => {
  const { proyecto } = proyectoConEscenas('fin-tts', [{ seg: 3, tono: 330 }])
  guardarRecortes(proyecto, {}, [])
  mkdirSync(join(proyecto, 'voces'))
  mkdirSync(join(proyecto, 'revision'))
  writeFileSync(join(proyecto, 'voces', 'esc-01.json'), '[]')
  cpSync(join(proyecto, 'clips', 'esc-01.mp4'), join(proyecto, 'revision', 'esc-01-voz.mp4'))
  assert.deepEqual(unirEditor(proyecto, 'fin-tts').oidos, [])
  const guardado = JSON.parse(readFileSync(join(proyecto, 'revision', 'transcripcion-clips.json'), 'utf8'))
  assert.deepEqual(guardado, { 'esc-01': { huella: sha(join(proyecto, 'clips', 'esc-01.mp4')), fin: 3 } })
})
