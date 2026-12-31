import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, afterEach, before, test } from 'node:test'
import { colorDeEfecto, type EfectoEncima, mascaraDeEfecto, normalizarEfectos } from '../shared/efectos.ts'
import {
  ANIMACIONES_CLIP,
  type AjusteClip,
  ajustesDeGanancia,
  aplicarAnimacion,
  type CajaDeImagen,
  cajaDeImagen,
  CORTE_SUTIL,
  CURVAS_ANIM,
  type ClipRecorte,
  calcularPosiciones,
  clipsActivos,
  DURACION_POR_TRANSICION,
  duracionTransicion,
  durPista,
  factorDucking,
  type ImagenEncima,
  interpolarTransform,
  type KeyframeTransform,
  keyframesDeAnimacion,
  MIN_LINEA_SUB,
  normalizarImagenes,
  PARAMS_TRANSICION,
  PASO_GANANCIA,
  type PistaAudio,
  proyectarSubtitulos,
  rangosDeVoz,
  type SubtituloItem,
  subtitulosDeClips,
  TRANSICIONES,
  vozEn
} from '../shared/recortes.ts'
import { enlazarAudioEnEdicion, separarAudioEnEdicion } from '../shared/recortes-acciones.ts'
import {
  audiosDeVoz,
  cuadroEn as cuadroDeLaPrevia,
  gananciaPropia,
  programaDe,
  sonidoExtra
} from '../web/src/reproduccion-clips.ts'
import { type BloqueReves, bloquesReves } from '../web/src/sonido-reves.ts'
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
/** Otra app de prueba, con las tablas de las fuentes (`unirOyendo`): entran en la clave de reutilización, y la de los
 *  proyectos que la fijan se midió sin ellas. */
let unirConTablas = ''

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}

/**
 * Ningún export de aquí instala nada (#613): delante de los de verdad en el PATH van un `npm` y un `npx` que solo anotan
 * con qué los llamaron y desde dónde, y salen con error. Tras cada test se mira lo anotado (`afterEach`).
 */
let anotado = ''
function sinNpm(dir: string) {
  mkdirSync(dir)
  anotado = join(dir, 'llamadas.txt')
  writeFileSync(anotado, '')
  // La ruta va en el entorno: un `.cmd` no se lee en UTF-8 y la carpeta temporal puede llevar tildes.
  process.env.HERMIT_NPM_ANOTADO = anotado
  process.env.PATH = `${dir}${delimiter}${process.env.PATH}`
  for (const n of ['npm', 'npx']) {
    writeFileSync(join(dir, n), `#!/bin/sh\necho "${n} $* en $PWD" >> "$HERMIT_NPM_ANOTADO"\nexit 1\n`, { mode: 0o755 })
    writeFileSync(join(dir, `${n}.cmd`), `@echo ${n} %* en "%CD%">>"%HERMIT_NPM_ANOTADO%"\r\n@exit /b 1\r\n`)
    // Con `shell`, como los llama `render.mjs`: si aquí contestara el de verdad, la comprobación no valdría.
    spawnSync(`${n} --version`, { shell: true })
    assert.match(llamadasANpm(), new RegExp(`^${n} --version en `), `el ${n} de mentira no va delante del de verdad`)
  }
}

/** Lo anotado desde la última vez, que se vacía. */
function llamadasANpm(): string {
  const llamadas = readFileSync(anotado, 'utf8').trim()
  writeFileSync(anotado, '')
  return llamadas
}

afterEach(() => {
  if (anotado) assert.equal(llamadasANpm(), '', 'este test llamó a npm o a npx')
})

before(() => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-unir-montaje-'))
  sinNpm(join(carpeta, 'sin-npm'))
  // La app de prueba: los scripts de video-base y el código de su capa (sin dependencias: no se dibuja).
  const base = join(carpeta, 'app', 'skills', 'video-base')
  cpSync(join(VIDEO_BASE, 'scripts'), join(base, 'scripts'), {
    recursive: true,
    filter: (f) => !f.includes('__pycache__')
  })
  for (const n of ['src', 'render.mjs', 'clave.mjs', 'package.json', 'remotion.config.ts'])
    cpSync(join(VIDEO_BASE, 'overlays', n), join(base, 'overlays', n), { recursive: true })
  // Una carpeta de Remotion vacía: `render.mjs` no lo instala, no puede dibujar y el export quema el ASS. La clave de la
  // capa es la misma que sin ella («sin instalar»).
  mkdirSync(join(base, 'overlays', 'node_modules', 'remotion'), { recursive: true })
  // Lo que dibujan los efectos encima del video (Spec 15.K1).
  cpSync(join(VIDEO_BASE, 'fx', 'src', 'mascaras.mjs'), join(base, 'fx', 'src', 'mascaras.mjs'))
  unir = join(base, 'scripts', 'unir.py')
  const conTablas = join(carpeta, 'app-con-tablas', 'skills', 'video-base')
  cpSync(base, conTablas, { recursive: true })
  // Los anchos y los ajustes de cada fuente, sin los TTF: el ASS mide con ellas, igual con Pillow que sin él.
  mkdirSync(join(conTablas, 'assets', 'fonts'), { recursive: true })
  for (const f of ['anchos.json', 'ajustes.json'])
    cpSync(join(VIDEO_BASE, 'assets', 'fonts', f), join(conTablas, 'assets', 'fonts', f))
  unirConTablas = join(conTablas, 'scripts', 'unir.py')
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/**
 * Un proyecto de `n` clips de `seg` segundos a `fps` cuadros, cada uno con su tono, y su `recortes.json`; lo exporta en
 * modo post y devuelve los cuadros del MP4 (su MD5, en orden) y lo que dura su audio. Con `gris`, los clips van sin
 * color: la cuenta de una transición se hace sobre la luma y no depende de cómo trate el color cada FFmpeg (#283).
 * `imagen` da otra fuente lavfi para la imagen del clip `i`.
 */
function exportar(
  nombre: string,
  n: number,
  seg: number,
  fps: number,
  clips: Record<string, object>,
  gris = false,
  imagen = (i: number) => `testsrc2=size=360x640:rate=${fps}:duration=${seg},hue=h=${i * 50}${gris ? ':s=0' : ''}`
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

test('un clip al revés no atrasa el sonido de lo que va detrás, sin transiciones: cada clip suena bajo su imagen', {
  skip: !hay
}, () => {
  // Seis clips de un segundo, a 300, 360… 600 Hz, unidos con cortes: dos seguidos al revés, uno en medio con su sonido
  // corrido y el último. El `concat` del audio ponía lo que seguía a cada uno casi un segundo tarde: el MP4 de 6 s
  // llevaba silencio en medio y casi 9 s de audio.
  const r = exportar('al-reves', 6, 1, 30, {
    'esc-01': { reversa: true },
    'esc-02': { reversa: true },
    'esc-04': { reversa: true, audioOffset: 0.1 },
    'esc-06': { reversa: true }
  })
  sinCongelar(r, 6)
  const pcm = spawnSync('ffmpeg', ['-v', 'error', '-i', r.mp4, '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], {
    maxBuffer: 1 << 24
  }).stdout
  // El tono de cada clip en la décima de su mitad, por sus cruces por cero.
  const tonos = Array.from({ length: 6 }, (_, k) => {
    const x = Array.from({ length: 4800 }, (_, i) => pcm.readInt16LE(((k + 0.5) * 48000 + i) * 2))
    return x.filter((v, i) => i > 0 && v < 0 !== x[i - 1] < 0).length * 5
  })
  tonos.forEach((hz, k) => {
    assert.ok(Math.abs(hz - (300 + k * 60)) <= 10, `el clip ${k + 1} suena a ${hz} Hz: ${tonos}`)
  })
  // Y los cuadros, uno cada treintavo de segundo.
  const tiempos = spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=pts_time', '-of', 'csv=p=0', r.mp4],
    { encoding: 'utf8' }
  )
    .stdout.trim()
    .split(/\s+/)
    .map(Number.parseFloat)
  assert.deepEqual(
    tiempos.map((t) => Math.round(t * 1000)),
    tiempos.map((_, k) => Math.round((k * 1000) / 30))
  )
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
 *
 * Las huellas del audio (`audio0`), aquí y en los demás grafos de este archivo, son las de #675, que cambió ese grafo a
 * propósito: en cada uno de estos proyectos se comprobó que el sonido es, byte a byte, el del grafo de antes.
 */
const GRAFOS_DE_ANTES = [
  'audio0:29728f729ffbfaa9',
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
const GRAFOS_CON_MUSICA = ['audio0:5d25acdce4b7dd02', 'tramo0:f951afbc4fd9ffe2']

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

/** Lo que pone el Editor para exportar el video de un estilo: su MP4 (aquí, el clip) como fuente, en modo `--post`. */
function enPost(proyecto: string): string[] {
  const fuentes = join(proyecto, 'fuentes.json')
  writeFileSync(fuentes, JSON.stringify([{ id: 'esc-01', ruta: join(proyecto, 'clips', 'esc-01.mp4') }]))
  return ['--post', '--fuentes', fuentes]
}

test('el video de un estilo (`--post`) editado sale a −14 LUFS y con su pico, y un audio solo tal cual', {
  skip: !hay
}, (t) => {
  // El MP4 del estilo queda mudo y suenan sus pistas: la voz, bajada a la mitad, y la música.
  const voz = { id: 'dec-voz', nombre: 'Voz', src: 'audio/voz.wav', inicio: 0, fin: 3, en: 0, volumen: 0.5 }
  const proyecto = proyectoConMusica(
    'post-nivel',
    [{ ...voz, origenClip: 'esc-01' }, musica({ id: 'dec-musica', en: 0, fin: 3 })],
    { 'voz.wav': 3, 'musica.wav': 3 },
    { hasta: 3, silencio: true, audioSeparado: true, volumen: 0 }
  )
  const post = (...extra: string[]) => unirEditor(proyecto, 'post', ...enPost(proyecto), ...extra)
  post()
  for (const ext of ['wav', 'm4a']) post('--solo-audio', ext)
  for (const ext of ['mp4', 'wav', 'm4a']) {
    const s = sonoridad(join(proyecto, 'out', `prueba-post.${ext}`))
    t.diagnostic(`${ext}: ${s.lufs} LUFS, ${s.pico} dBTP`)
    assert.ok(Math.abs(s.lufs + 14) <= 1, `${ext}: ${s.lufs} LUFS, y va a −14`)
    assert.ok(s.pico <= -1, `${ext}: el pico verdadero es ${s.pico} dBTP`)
  }
  post('--solo-audio', 'wav', '--audio-id', 'dec-voz')
  const sola = pico(join(proyecto, 'out', 'prueba-post-dec-voz.wav'), 0.5, 2.5)
  const fuente = pico(join(proyecto, 'audio', 'voz.wav'), 0.5, 2.5)
  assert.ok(Math.abs(sola - (fuente - 6.02)) < 0.5, `la voz sola, al 50 % y sin master: ${sola} dBFS`)
})

test('la música con los fundidos y el ducking de su envolvente suena igual en la previa y en el export', {
  skip: !hay
}, (t) => {
  // 6 s de música con voz hasta el 4: entra en 1 s, sale en 1,5 y baja 20 dB bajo la voz.
  const ganancia = Array.from({ length: 121 }, (_, i) => {
    const s = i * PASO_GANANCIA
    return Math.max(0, Math.min(1, s, (6 - s) / 1.5)) * (s <= 4 ? 0.1 : 1)
  })
  const ajustes = ajustesDeGanancia(ganancia, 6, [0, 4])
  assert.deepEqual(ajustes, { fadeIn: 1, fadeOut: 1.5, ducking: 0.9 })
  const { proyecto } = proyectoConEscenas('envolvente', [{ seg: 6, tono: 330 }], {
    'musica.wav': { seg: 6, tono: 770 },
    'voz.wav': { seg: 4, tono: 440 }
  })
  const pista = { inicio: 0, en: 0, silencio: false }
  const voz: PistaAudio = {
    ...{ ...pista, id: 'dec-voz', nombre: 'Voz', src: 'audio/voz.wav', fin: 4, volumen: 1, fadeIn: 0, fadeOut: 0 },
    origenClip: 'esc-01'
  }
  const cama: PistaAudio = {
    ...{ ...pista, id: 'dec-musica', nombre: 'Música', src: 'audio/musica.wav', fin: 6, volumen: 0.8 },
    ...ajustes!
  }
  const mudo = { hasta: 6, silencio: true, audioSeparado: true, volumen: 0 }
  guardarRecortes(proyecto, { 'esc-01': mudo }, [voz, cama])
  unirEditor(proyecto, 'envolvente', ...enPost(proyecto), '--solo-audio', 'wav', '--audio-id', 'dec-musica')
  const wav = join(proyecto, 'out', 'prueba-envolvente-dec-musica.wav')
  const fuente = pico(join(proyecto, 'audio', 'musica.wav'), 1, 2)
  const rangos = rangosDeVoz({ eff: [], S: [] }, {}, [voz, cama])
  for (const s of [0.3, 0.6, 2, 3.5, 4.3, 5, 5.5]) {
    const previa = sonidoExtra(cama, s, { total: 6, vozActiva: vozEn(s, rangos) })
    assert.ok(previa)
    const esperado = fuente + 20 * Math.log10(previa.ganancia)
    const medido = pico(wav, s - 0.01, s + 0.01)
    t.diagnostic(`${s} s: previa ${esperado.toFixed(1)} dBFS, export ${medido} dBFS`)
    assert.ok(Math.abs(medido - esperado) < 0.6, `en ${s} s la previa da ${esperado.toFixed(1)} y el export ${medido}`)
  }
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

test('el video de un estilo (`--post`) sin nada que suene se exporta callado', { skip: !hay }, () => {
  const mudo = { hasta: 3, silencio: true, audioSeparado: true, volumen: 0 }
  const proyecto = proyectoConMusica('post-mudo', [], {}, mudo)
  const r = unirEditor(proyecto, 'post-mudo', ...enPost(proyecto))
  assert.match(r.salida, /^Audio sin masterizar: .*silencio/m)
  const mp4 = join(proyecto, 'out', 'prueba-post-mudo.mp4')
  assert.ok(pico(mp4, 0, 3) < -80, `la pista va en silencio (${pico(mp4, 0, 3)} dBFS)`)
})

/** `seg` segundos con un golpe de ruido de 20 ms, muy fuerte, cada `cada`: a −14 LUFS su pico pasaría de −1 dBTP. */
function golpes(archivo: string, seg: number, cada: number, fondo = 0) {
  const ruido = `(${fondo}+0.9*lt(mod(t+${cada / 2},${cada}),0.02))*(2*random(1)-1)`
  ffmpeg('-f', 'lavfi', '-i', `aevalsrc='${ruido}':d=${seg}:s=48000`, archivo)
}

test('una mezcla que no puede llegar a −14 LUFS sale en lo más cercano, con su pico, y el registro lo dice', {
  skip: !hay
}, (t) => {
  for (const modo of ['clips', 'post']) {
    const nombre = `golpes-${modo}`
    const pista = { id: 'g', nombre: 'golpes', src: 'audio/golpes.wav', inicio: 0, fin: 3, en: 0, volumen: 1 }
    const proyecto = proyectoConMusica(nombre, [pista], {}, { hasta: 3, silencio: true })
    golpes(join(proyecto, 'audio', 'golpes.wav'), 3, 1)
    const extra = modo === 'post' ? enPost(proyecto) : []
    const { salida } = unirEditor(proyecto, nombre, ...extra)
    const mp4 = sonoridad(join(proyecto, 'out', `prueba-${nombre}.mp4`))
    // El AAC de esta mezcla subía el pico: el del MP4 se masteriza más bajo (#352), y el WAV, como siempre.
    assert.ok(mp4.pico <= -1, `el MP4 tiene el pico en ${mp4.pico} dBTP`)
    unirEditor(proyecto, nombre, ...extra, '--solo-audio', 'wav')
    const s = sonoridad(join(proyecto, 'out', `prueba-${nombre}.wav`))
    t.diagnostic(`${modo}: MP4 ${mp4.lufs} LUFS, ${mp4.pico} dBTP; WAV ${s.lufs} LUFS, ${s.pico} dBTP`)
    const dicho = /^Audio por debajo del nivel: No llegó a -14 LUFS .*: queda en (-[\d.]+)\./m.exec(salida)
    assert.ok(dicho, salida)
    assert.ok(Math.abs(Number(dicho[1]) - mp4.lufs) <= 1, `dice ${dicho[1]} LUFS y el MP4 está a ${mp4.lufs}`)
    assert.ok(s.lufs < -14.5 && s.pico <= -1, `${s.lufs} LUFS, pico ${s.pico} dBTP`)
  }
})

test('masterizar.mjs deja la vuelta más cercana a −14 LUFS, no la última, y sale con el código 4', {
  skip: !hay
}, (t) => {
  // Con un fondo muy bajo, subir de más lo mete en la cuenta y la última vuelta queda más lejos que las de antes.
  const dir = mkdtempSync(join(carpeta, 'cercana-'))
  const master = (nombre: string) =>
    spawnSync('node', [join(unir, '..', 'masterizar.mjs'), join(dir, nombre), join(dir, `master-${nombre}`)], {
      encoding: 'utf8'
    })
  golpes(join(dir, 'solos.wav'), 10, 5)
  golpes(join(dir, 'fondo.wav'), 10, 5, 0.0009)
  const niveles = ['solos.wav', 'fondo.wav'].map((nombre) => {
    const r = master(nombre)
    assert.equal(r.status, 4, r.stderr)
    const s = sonoridad(join(dir, `master-${nombre}`))
    t.diagnostic(`${nombre}: ${s.lufs} LUFS, ${s.pico} dBTP`)
    assert.ok(s.pico <= -1, `${nombre}: ${s.pico} dBTP`)
    return s.lufs
  })
  assert.ok(niveles[1] > niveles[0] - 1.5, `con fondo queda a ${niveles[1]} y sin él a ${niveles[0]}`)
  assert.deepEqual(readdirSync(dir).sort(), ['fondo.wav', 'master-fondo.wav', 'master-solos.wav', 'solos.wav'])
  // Un fallo de verdad sigue siendo el 1.
  assert.equal(master('no-existe.wav').status, 1)
})

test('si el master falla de verdad, el export se para', { skip: !hay }, () => {
  // Una app de prueba cuyo `masterizar.mjs` falla con el código de los errores.
  const base = join(carpeta, 'app-rota', 'video-base')
  cpSync(join(unir, '..', '..'), base, { recursive: true })
  writeFileSync(join(base, 'scripts', 'masterizar.mjs'), "console.error('se rompió'); process.exit(1)\n")
  const proyecto = proyectoConMusica('master-roto', [], {})
  const r = spawnSync(
    python,
    [
      ...['-B', '-X', 'utf8', join(base, 'scripts', 'unir.py'), 'master-roto', '--estilo', 'prueba', '--en', proyecto],
      ...['--resolucion', '720p', '--solo-audio', 'wav', ...enPost(proyecto)]
    ],
    { encoding: 'utf8', cwd: proyecto }
  )
  assert.notEqual(r.status, 0, r.stdout)
  assert.match(r.stderr, /se rompió/)
  assert.throws(() => readFileSync(join(proyecto, 'out', 'prueba-master-roto.wav')))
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

/** El tono (Hz, por sus cruces por cero) y el nivel (dBFS) de cada décima de un archivo. */
function decimas(archivo: string): { hz: number; db: number }[] {
  const { stdout } = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-i', archivo, '-ac', '1', '-ar', '48000', '-f', 's16le', '-'],
    { maxBuffer: 1 << 26 }
  )
  return Array.from({ length: Math.floor(stdout.length / 9600) }, (_, k) => {
    const x = Array.from({ length: 4800 }, (_, i) => stdout.readInt16LE((k * 4800 + i) * 2))
    const cruces = x.filter((v, i) => i > 0 && v < 0 !== x[i - 1] < 0).length
    return { hz: cruces * 5, db: 20 * Math.log10(Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length) / 32768) }
  })
}

test('separar el audio de un clip al revés deja el MP4 sonando igual: con cortes por dentro, velocidad y desfase', {
  skip: !hay
}, () => {
  // El tono de esc-02 sube con su segundo (300 Hz + 150 por segundo): dice qué parte de la fuente se oye.
  const { proyecto, clips } = proyectoConEscenas('reves-separado', [
    { seg: 1, tono: 250 },
    { seg: 6, tono: 660 }
  ])
  const sube = '0.3*sin(2*PI*(300*t+75*t*t))'
  const tmp = join(proyecto, 'sube.mp4')
  ffmpeg(
    ...['-i', join(proyecto, 'clips', 'esc-02.mp4'), '-f', 'lavfi', '-i', `aevalsrc=${sube}|${sube}:s=48000:d=6`],
    ...['-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', tmp]
  )
  cpSync(tmp, join(proyecto, 'clips', 'esc-02.mp4'))
  const mp4 = join(proyecto, 'out', 'prueba-reves-separado.mp4')
  const exporta = (ajustes: Record<string, Partial<AjusteClip>>, audios: object[]) => {
    guardarRecortes(proyecto, ajustes, audios)
    unirEditor(proyecto, 'reves-separado', '--formato', 'vertical')
    return decimas(mp4)
  }
  const casos: Partial<AjusteClip>[] = [
    { quita: [[2, 3]], fadeIn: 0.5, fadeOut: 0.4 },
    { velocidad: 2, quita: [[1, 2]], cortes: [{ t: 4 }] },
    { audioOffset: 0.5, velocidad: 0.5, hasta: 3 }
  ]
  for (const caso of casos) {
    const dice = JSON.stringify(caso)
    const ajustes = { 'esc-01': { hasta: 1 }, 'esc-02': { hasta: 6, reversa: true, ...caso } }
    const antes = exporta(ajustes, [])
    const enlazado = grafos(proyecto)
    const sep = separar(clips, ajustes, 'esc-02')
    assert.ok(sep.audios.length, dice)
    const despues = exporta(sep.ajustes, sep.audios)
    // `atempo` se queda con unas centésimas del final, y el largo puede caer a un lado u otro de la décima.
    assert.ok(Math.abs(despues.length - antes.length) <= 1, `${dice}: ${antes.length} y ${despues.length} décimas`)
    // Las décimas con el borde de un tramo o de un bloque no se comparan: cada pista abre su compuerta (`LIMPIAR`) en
    // unos 20 ms, y solo los clips acaban con un fundido de 0,06 s. Es igual al separar un clip hacia delante.
    const { eff, S } = calcularPosiciones(clips, ajustes)
    const bordes = [
      ...sep.audios.flatMap((a) => [a.en, a.en + durPista(a)]),
      ...eff.flatMap((e, i) => [S[i], S[i] + e.d])
    ]
    const difieren = antes.slice(0, despues.length).flatMap((a, k) => {
      const b = despues[k]
      if (bordes.some((t) => t > k / 10 - 0.03 && t < k / 10 + 0.13) || Math.max(a.db, b.db) < -50) return []
      return [{ k, hz: Math.abs(a.hz - b.hz), db: Math.abs(a.db - b.db) }]
    })
    const peor = (c: 'hz' | 'db') => Math.max(...difieren.map((d) => d[c]))
    if (process.env.VER)
      console.log(dice, `${difieren.length} décimas`, `${peor('hz')} Hz`, `${peor('db').toFixed(2)} dB`)
    assert.ok(difieren.length > 12, `${dice}: se comparan ${difieren.length} décimas`)
    assert.ok(peor('hz') <= 10 && peor('db') < 1, `${dice}: ${JSON.stringify(difieren)}`)
    // Enlazarlo otra vez arma lo de antes de separarlo.
    const en = enlazarAudioEnEdicion(sep, 'esc-02')
    exporta(en.ajustes, en.audios)
    assert.deepEqual(grafos(proyecto), enlazado, dice)
    // Una sola pista exporta su tramo al revés: su tono baja.
    guardarRecortes(proyecto, sep.ajustes, sep.audios)
    unirEditor(proyecto, 'reves-separado', '--solo-audio', 'wav', '--audio-id', 'sep-1')
    const sola = decimas(join(proyecto, 'out', 'prueba-reves-separado-sep-1.wav'))
    const [{ inicio, fin, velocidad = 1 }] = sep.audios
    assert.ok(Math.abs(sola.length - ((fin - inicio) / velocidad) * 10) <= 1, `${dice}: ${sola.length} décimas`)
    for (const k of [2, sola.length - 3]) {
      const espera = 300 + 150 * (fin - (k + 0.5) * 0.1 * velocidad)
      assert.ok(Math.abs(sola[k].hz - espera) < 25, `${dice}: décima ${k} a ${sola[k].hz} Hz, no a ${espera}`)
    }
  }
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

/* ---------- Los fundidos de un clip con cortes dentro: la previa suena como el MP4 (issue 346) ---------- */

/** La mezcla de cada montaje de la entrada con el grafo de audio de `unir.py`, en PCM mono. */
const MEZCLAR = `
import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import unir
d = Path(sys.argv[2])
def mezclar(n, c):
    m = unir.unir([d / x for x in c["clips"]], [[tuple(s) for s in p] for p in c["partes"]],
                  [(t, dur, {}) for t, dur in c["bordes"]] if c["bordes"] else None, 32, 32, audios=c["audios"],
                  audios_extra=[{**e, "ruta": d / e["src"]} for e in c["extras"]], piezas_meta=c["meta"],
                  limpiar_audio=False)
    entradas, grafo, salida = m.audio
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *entradas, "-filter_complex", grafo, "-map", salida,
                    "-ac", "1", "-ar", "48000", "-f", "s16le", str(d / f"mezcla{n}.pcm")], check=True)
pedidos = json.load(sys.stdin)
with ThreadPoolExecutor(4) as varios:
    list(varios.map(mezclar, range(len(pedidos)), pedidos))
`

/** El nivel de un PCM en los 20 ms alrededor del segundo `t`. */
function nivelEn(pcm: Int16Array, t: number): number {
  const [a, b] = [Math.round((t - 0.01) * 48000), Math.round((t + 0.01) * 48000)]
  let suma = 0
  for (let i = a; i < b; i++) suma += (pcm[i] ?? 0) ** 2
  return Math.sqrt(suma / (b - a))
}

test('los fundidos de un clip con cortes dentro suenan en la previa como en el MP4, cada 0,1 s', {
  skip: !hay
}, async (t) => {
  // esc-02 (un tono de 10 s) entre dos clips mudos: lo que se oye es solo suyo, y su nivel, su ganancia.
  const quita: [number, number][] = [
    [0.8, 1.6],
    [5, 6]
  ]
  const casos: Record<string, { suyo: Partial<AjusteClip>; antes?: Partial<AjusteClip> }> = {
    'sin cortes dentro': { suyo: { fadeIn: 1.5, fadeOut: 1.2 } },
    // El primer corte cae dentro del fundido de entrada, que dura más que el primer tramo.
    'con cortes, uno en el fundido': { suyo: { fadeIn: 1.5, fadeOut: 1.2, volumen: 0.8, quita } },
    'con cortes en los dos fundidos': { suyo: { fadeIn: 1, fadeOut: 2, quita: [...quita, [9, 9.4]] } },
    'a 2×': { suyo: { fadeIn: 1.5, fadeOut: 1.2, velocidad: 2, quita } },
    'a 0,5×': { suyo: { fadeIn: 2.5, fadeOut: 1.2, velocidad: 0.5, quita } },
    'fundidos más largos que el clip': { suyo: { fadeIn: 10, fadeOut: 10, hasta: 4, quita: [[0.8, 1.6]] } },
    // Partido (`cortes`): cada bloque es una pieza del export y lleva sus fundidos.
    'partido en dos bloques': { suyo: { fadeIn: 1, fadeOut: 1, quita, cortes: [{ t: 4, transicion: '' }] } },
    'al revés, a 2×': { suyo: { fadeIn: 1.5, fadeOut: 1.2, velocidad: 2, reversa: true, quita } },
    'entre dos transiciones': {
      antes: { transicion: 'fade', transicionDur: 0.8 },
      suyo: { fadeIn: 1.5, fadeOut: 1.2, quita, transicion: 'fade', transicionDur: 0.6 }
    }
  }
  const { proyecto, clips } = proyectoConEscenas('fundidos', [
    { seg: 2, tono: 440 },
    { seg: 10, tono: 440 },
    { seg: 2, tono: 440 }
  ])
  const conVoz = clips.map((c) => (c.nombre === 'esc-02' ? { ...c, voz: c.ruta } : c))
  type Previa = Record<string, (t: number) => number>
  const montajes: { caso: string; pos: ReturnType<typeof calcularPosiciones>; previas: Previa; pedido: object }[] = []
  for (const [caso, { antes, suyo }] of Object.entries(casos)) {
    const ajustes: Record<string, Partial<AjusteClip>> = {
      'esc-01': { hasta: 2, silencio: true, ...antes },
      'esc-02': { hasta: 10, ...suyo },
      'esc-03': { hasta: 2, silencio: true }
    }
    const pos = calcularPosiciones(clips, ajustes)
    const p = programaDe(pos, ajustes, (c) => c.ruta)
    const salidas = [0]
    for (let i = 1; i < p.length; i++) salidas.push(salidas[i - 1] + p[i - 1].d - p[i - 1].tr)
    const pedir = (de: typeof ajustes, extras: PistaAudio[]) => ({
      clips: pos.eff.map((e) => e.c.ruta),
      partes: pos.eff.map((e) => e.segs),
      bordes: pos.trans.some((x) => x > 0) ? pos.trans.slice(0, -1).map((x) => ['fade', x || CORTE_SUTIL]) : null,
      audios: pos.eff.map((e) => de[e.c.nombre]),
      meta: pos.eff.map((e) => ({ velocidad: e.vel, reversa: e.reversa })),
      extras
    })
    const suma = (audios: Parameters<typeof sonidoExtra>[0][]) => (s: number) =>
      audios.reduce((g, a) => g + (sonidoExtra(a, s, { total: pos.total })?.ganancia ?? 0), 0)
    const propio = (s: number) => {
      const c = cuadroDeLaPrevia(p, salidas, s)
      if (!c) return 0
      const de = (i: number, local: number) => gananciaPropia(p[i], ajustes[p[i].clipNombre], local)
      if (!c.entra) return de(c.i, c.local)
      return de(c.i, c.local) * (1 - c.entra.pr) + de(c.i + 1, c.entra.local) * c.entra.pr
    }
    /** Lo que va al revés suena por sus bloques. */
    const alReves = (bloques: BloqueReves[]) => (s: number) =>
      bloques.reduce((g, b) => g + (s >= b.en && s < b.en + b.d ? b.ganancia(s) : 0), 0)
    const sep = separar(clips, ajustes, 'esc-02')
    if (suyo.reversa) {
      const enlazado = alReves(bloquesReves(pos, ajustes))
      const separado = alReves(bloquesReves(pos, sep.ajustes, [], sep.audios))
      montajes.push(
        { caso, pos, previas: { propio: enlazado }, pedido: pedir(ajustes, []) },
        { caso, pos, previas: { separado }, pedido: pedir(sep.ajustes, sep.audios) }
      )
      continue
    }
    montajes.push(
      // Con voz generada, el export cambia el clip por el MP4 de su voz (aquí, el mismo tono): la mezcla es la misma.
      {
        caso,
        pos,
        previas: { propio, voz: suma(audiosDeVoz(pos, ajustes, conVoz, [])) },
        pedido: pedir(ajustes, [])
      },
      { caso, pos, previas: { separado: suma(sep.audios) }, pedido: pedir(sep.ajustes, sep.audios) }
    )
  }
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', MEZCLAR, join(unir, '..'), proyecto], {
    encoding: 'utf8',
    input: JSON.stringify(montajes.map((m) => m.pedido))
  })
  assert.equal(r.status, 0, r.stderr)
  const pcm = (n: number) => {
    const b = readFileSync(join(proyecto, `mezcla${n}.pcm`))
    return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~1)))
  }
  // El tono entero, a volumen 1: el segundo 3 del primer montaje (sin cortes, pasado el fundido) más lo que dura esc-01.
  const lleno = nivelEn(pcm(0), 5)
  for (const cual of ['propio', 'voz', 'separado'])
    await t.test(cual, (t) => {
      const mal: string[] = []
      for (const [n, { caso, pos, previas }] of montajes.entries()) {
        const previa = previas[cual]
        if (!previa) continue
        const mp4 = pcm(n)
        // A menos de 40 ms de una unión, `atempo` y el corte mismo mueven el nivel: se mira a los lados.
        const juntas = pos.eff.flatMap((e, i) => {
          let en = pos.S[i]
          const segs = e.reversa ? [...e.segs].reverse() : e.segs
          return [en, ...segs.map(([a, b]) => (en += (b - a) / e.vel))]
        })
        let peor = 0
        for (let s = 0.05; s < pos.total - 0.05; s += 0.1) {
          if (juntas.some((j) => Math.abs(j - s) < 0.04)) continue
          const [da, es] = [previa(s), nivelEn(mp4, s) / lleno]
          peor = Math.max(peor, Math.abs(da - es))
          if (Math.abs(da - es) > 0.04)
            mal.push(`${caso}, segundo ${s.toFixed(2)}: ${da.toFixed(2)} y en el MP4 ${es.toFixed(2)}`)
        }
        t.diagnostic(`${caso}: se aparta ${peor.toFixed(3)} como mucho`)
      }
      assert.deepEqual(mal, [])
    })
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
      ...[
        '-B',
        '-X',
        'utf8',
        '-c',
        codigo,
        join(unirConTablas, '..'),
        JSON.stringify(oye),
        nombre,
        '--estilo',
        'prueba'
      ],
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
  grafos: ['audio0:a6f2a7bf1041d0a3', 'tramo0:e763f42b58905966', 'tramo1:94bacf3c1d69d467'],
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
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unirConTablas, '..')], {
    encoding: 'utf8',
    cwd: fijo
  })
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

/* ---------- Las transiciones nuevas, cada unión armada aparte (Spec 22.D1) ---------- */

/**
 * Lo que daba `unir.py` antes de la Spec 22.D1 (en eb784e0) con las 12 transiciones de xfade, una en cada unión de 13
 * clips de 1 s, y con un proyecto sin ninguna: el mismo grafo de cada tramo y del audio. `VIEJAS` lleva `fade`,
 * `fadeblack` y `fadewhite` sin `transicionDur`, que duran 0,4 s como siempre. Si un cambio a propósito los mueve, se
 * vuelven a sacar del código de antes, nunca del nuevo.
 */
const DOCE: Record<string, object> = {
  'esc-01': { transicion: 'fade' },
  'esc-02': { transicion: 'fadeblack', transicionDur: 0.5 },
  'esc-03': { transicion: 'fadewhite', transicionDur: 0.5 },
  'esc-04': { transicion: 'dissolve' },
  'esc-05': { transicion: 'slideleft' },
  'esc-06': { transicion: 'slideright', transicionDur: 0.3 },
  'esc-07': { transicion: 'slideup' },
  'esc-08': { transicion: 'slidedown' },
  'esc-09': { transicion: 'circleopen' },
  'esc-10': { transicion: 'circleclose' },
  'esc-11': { transicion: 'pixelize' },
  'esc-12': { transicion: 'radial', transicionDur: 0.7 }
}
const GRAFOS_DOCE = [
  'audio0:14898f648852fa7c',
  'tramo0:57b14a123a6ebc5d',
  'tramo1:cd9b63cd68ade8b0',
  'tramo2:f00d8ce4801dab73',
  'tramo3:30662dd496cb0a0b',
  'tramo4:4be2b5db3045e2b9',
  'tramo5:080e92842c1d9e2d',
  'tramo6:d3b0aea52911c0e9',
  'tramo7:74357ad59b6bad57',
  'tramo8:3df77a8db988b74d',
  'tramo9:2895f588ee89513c',
  'tramo10:bb750c5ef7e3076e',
  'tramo11:7111419f8ba7964d'
]
const GRAFOS_SIN_TRANSICION = [
  'audio0:0e9096c6bb3e7388',
  'tramo0:a55e55c5049b9f05',
  'tramo1:7aeffd78bb72a499',
  'tramo2:0b52c93cf8da4881'
]
const VIEJAS: Record<string, object> = {
  'esc-01': { transicion: 'fadeblack' },
  'esc-02': { transicion: 'fadewhite' },
  'esc-03': { transicion: 'fade' }
}
const GRAFOS_VIEJAS = [
  'audio0:1686b6fa20b77462',
  'tramo0:1285fd85577191e7',
  'tramo1:f1a0106827b98622',
  'tramo2:fc80bd892923ea02',
  'tramo3:c685abb4ad013ad6'
]
const CLAVE_DOCE = '189dfadfc2d199acea209db39bcd7a14d05b1b15b7b883f948b827c64224a57b'

test('las 12 transiciones de xfade, también las que salen del menú, exportan con el grafo de antes', {
  skip: !hay
}, () => {
  const proyecto = join(carpeta, 'trabajo', 'doce')
  const r = exportar('doce', 13, 1, 30, DOCE)
  const largo = 13 - [0.4, 0.5, 0.5, 0.4, 0.4, 0.3, 0.4, 0.4, 0.4, 0.4, 0.4, 0.7].reduce((a, b) => a + b, 0)
  sinCongelar(r, largo)
  assert.deepEqual(grafos(proyecto), GRAFOS_DOCE)
})

test('un fadeblack, un fadewhite y un fade de antes sin su duración duran 0,4 s, con el grafo de antes', {
  skip: !hay
}, () => {
  const proyecto = join(carpeta, 'trabajo', 'viejas')
  sinCongelar(exportar('viejas', 4, 1, 30, VIEJAS), 4 - 3 * 0.4)
  assert.deepEqual(grafos(proyecto), GRAFOS_VIEJAS)
})

test('un Zoom sin su duración dura lo suyo, 0,4 s', { skip: !hay }, () => {
  sinCongelar(exportar('zoom-sin-dur', 2, 1, 30, { 'esc-01': { transicion: 'zoom' } }), 2 - 0.4)
})

test('un proyecto sin transiciones exporta con el grafo de antes', { skip: !hay }, () => {
  const proyecto = join(carpeta, 'trabajo', 'sin-transicion')
  exportar('sin-transicion', 3, 1, 30, { 'esc-02': { desde: 0.2 } })
  assert.deepEqual(grafos(proyecto), GRAFOS_SIN_TRANSICION)
})

test('la clave de reutilización de un proyecto con las 12 transiciones es la de antes', { skip: !hay }, () => {
  const proyecto = join(carpeta, 'trabajo', 'clave-doce')
  mkdirSync(proyecto, { recursive: true })
  writeFileSync(join(proyecto, 'esc-01.mp4'), 'clip uno')
  writeFileSync(join(proyecto, 'esc-02.mp4'), 'clip dos')
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips: DOCE }))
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
  assert.equal(r.stdout.trim(), CLAVE_DOCE)
})

/** `curva_anim` de unir.py (y `curvaAnim` de la capa): el avance con la curva `nombre` al avance de tiempo `u`. */
function curva(nombre: string, u: number): number {
  const x = Math.min(1, Math.max(0, u))
  if (nombre === 'lineal') return x
  if (nombre === 'pausada') return x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2
  return 1 - (1 - x) ** 3
}

/** La luma `img` desenfocada con el `gblur` de FFmpeg a una σ fija: la referencia de la σ de cada cuadro. */
function desenfocar(img: Uint8Array, sigma: number): Uint8Array {
  if (sigma <= 0) return img
  // En yuv420p, como en el export: un `gray` sin rango dicho, FFmpeg 8 lo puede pasar a rango completo.
  const yuv = new Uint8Array((ANCHO * ALTO * 3) / 2).fill(128)
  yuv.set(img)
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${ANCHO}x${ALTO}`, '-i', '-'],
      ...['-vf', `gblur=sigma=${sigma.toFixed(4)}`, '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-']
    ],
    { input: yuv, maxBuffer: 64 * 1024 * 1024 }
  )
  assert.equal(r.status, 0, r.stderr?.toString())
  return new Uint8Array(r.stdout).slice(0, ANCHO * ALTO)
}

/** Lo que sale y lo que entra pegados y corridos `s` píxeles hacia `dir` (Empuje y Latigazo). */
function empujado(a: Uint8Array, b: Uint8Array, dir: string, s: number): Uint8Array {
  const sale = new Uint8Array(ANCHO * ALTO)
  for (let j = 0; j < ALTO; j++)
    for (let i = 0; i < ANCHO; i++) {
      let v: number
      if (dir === 'izquierda') v = i + s < ANCHO ? a[j * ANCHO + i + s] : b[j * ANCHO + i + s - ANCHO]
      else if (dir === 'derecha') v = i - s >= 0 ? a[j * ANCHO + i - s] : b[j * ANCHO + i - s + ANCHO]
      else if (dir === 'arriba') v = j + s < ALTO ? a[(j + s) * ANCHO + i] : b[(j + s - ALTO) * ANCHO + i]
      else v = j - s >= 0 ? a[(j - s) * ANCHO + i] : b[(j - s + ALTO) * ANCHO + i]
      sale[j * ANCHO + i] = v
    }
  return sale
}

/** El `fade` de xfade: lo que entra pesa `u` (truncado, como FFmpeg en 8 bits). */
function fundido(a: Uint8Array, b: Uint8Array, u: number): Uint8Array {
  return a.map((v, k) => Math.floor(v * (1 - u) + b[k] * u))
}

type ParamsPrueba = { dir?: string; curva?: string; fuerza?: number }

/**
 * El cuadro k de los F de la transición `tipo`, hecho a mano con las cuentas de `ventana_transicion` (unir.py) desde
 * `a` (lo que sale) y `b` (lo que entra) en ese cuadro.
 */
function transicionEsperada(
  tipo: string,
  p: Required<ParamsPrueba>,
  k: number,
  F: number,
  a: Uint8Array,
  b: Uint8Array,
  kSigma = k,
  u = k / F,
  kMovimiento = k
) {
  const e = curva(p.curva, kMovimiento / F)
  const eSigma = curva(p.curva, kSigma / F)
  const sigma = 0.04 * p.fuerza * Math.min(ANCHO, ALTO)
  if (tipo === 'empuje' || tipo === 'latigazo') {
    const lado = p.dir === 'izquierda' || p.dir === 'derecha' ? ANCHO : ALTO
    const corrido = empujado(a, b, p.dir, Math.floor(e * lado + 0.5))
    return tipo === 'empuje' ? corrido : desenfocar(corrido, sigma * 4 * eSigma * (1 - eSigma))
  }
  if (tipo === 'desenfoque') return fundido(desenfocar(a, sigma * eSigma), desenfocar(b, sigma * (1 - eSigma)), u)
  if (tipo === 'zoom') {
    const z = 1 + p.fuerza
    return fundido(afin(a, { ...BASE, escala: 1 + (z - 1) * e }), afin(b, { ...BASE, escala: z - (z - 1) * e }), u)
  }
  const theta = 180 * p.fuerza * (p.dir === 'derecha' ? 1 : -1)
  const largo = Math.max(ANCHO, ALTO) / Math.min(ANCHO, ALTO)
  const cubre = (g: number) => Math.abs(Math.cos((g * Math.PI) / 180)) + largo * Math.abs(Math.sin((g * Math.PI) / 180))
  const ga = theta * e
  const gb = -theta * (1 - e)
  return fundido(
    afin(a, { ...BASE, rotacion: ga, escala: cubre(ga) }),
    afin(b, { ...BASE, rotacion: gb, escala: cubre(gb) }),
    u
  )
}

const POR_DEFECTO: Record<string, Required<ParamsPrueba>> = {
  empuje: { dir: 'izquierda', curva: 'suave', fuerza: 0 },
  zoom: { dir: '', curva: 'suave', fuerza: 0.5 },
  desenfoque: { dir: '', curva: 'suave', fuerza: 0.5 },
  giro: { dir: 'derecha', curva: 'suave', fuerza: 0.5 },
  latigazo: { dir: 'izquierda', curva: 'pausada', fuerza: 0.5 }
}
const DURA: Record<string, number> = { empuje: 0.35, zoom: 0.4, desenfoque: 0.5, giro: 0.5, latigazo: 0.25 }

let corte = ''
/** Los dos clips de 1 s de las pruebas, unidos sin transición: los cuadros 0-29 son el primero y 30-59 el segundo. */
function deCorte(): string {
  if (!corte) corte = exportar('tr-corte', 2, 1, 30, {}, true).mp4
  return corte
}

/**
 * Lo que dice un cuadro que no cuadra: su MAD contra la cuenta con lo de un cuadro antes o después (el movimiento o la
 * σ, el peso del fundido, lo que sale y lo que entra), y contra lo que sale y lo que entra solos. Así se ve qué parte
 * de la cuenta hace distinto un FFmpeg.
 */
function aQueSeParece(tipo: string, p: Required<ParamsPrueba>, k: number, F: number, k0: number, sale: Uint8Array) {
  const a = (n: number) => luma(deCorte(), Math.max(0, Math.min(29, k0 + n)))
  const b = (n: number) => luma(deCorte(), 30 + Math.max(0, n))
  const prueba: [string, () => Uint8Array][] = [
    ['movimiento k-1', () => transicionEsperada(tipo, p, k, F, a(k), b(k), k - 1, k / F, k - 1)],
    ['movimiento k+1', () => transicionEsperada(tipo, p, k, F, a(k), b(k), k + 1, k / F, k + 1)],
    ['peso (k-1)/F', () => transicionEsperada(tipo, p, k, F, a(k), b(k), k, (k - 1) / F)],
    ['peso (k+1)/F', () => transicionEsperada(tipo, p, k, F, a(k), b(k), k, (k + 1) / F)],
    ['sale k-1', () => transicionEsperada(tipo, p, k, F, a(k - 1), b(k))],
    ['sale k+1', () => transicionEsperada(tipo, p, k, F, a(k + 1), b(k))],
    ['entra k-1', () => transicionEsperada(tipo, p, k, F, a(k), b(k - 1))],
    ['entra k+1', () => transicionEsperada(tipo, p, k, F, a(k), b(k + 1))],
    ['solo lo que sale', () => transicionEsperada(tipo, p, k, F, a(k), b(k), k, 0)],
    ['solo lo que entra', () => transicionEsperada(tipo, p, k, F, a(k), b(k), k, 1)]
  ]
  const cuenta = transicionEsperada(tipo, p, k, F, a(k), b(k))
  for (const d of [-0.02, 0.02]) {
    const q = { ...p, fuerza: p.fuerza + d }
    prueba.push([`fuerza ${q.fuerza.toFixed(2)}`, () => transicionEsperada(tipo, q, k, F, a(k), b(k))])
  }
  // Lo que se aparta en promedio (con signo) dice si cambió el nivel; la rejilla de 4×4, dónde se aparta.
  let sesgo = 0
  for (let n = 0; n < sale.length; n++) sesgo += sale[n] - cuenta[n]
  const rejilla: string[] = []
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++)
      rejilla.push(mad(sale, cuenta, { x: (x * ANCHO) / 4, y: (y * ALTO) / 4, w: ANCHO / 4, h: ALTO / 4 }).toFixed(1))
  return [
    ...prueba.map(([n, f]) => `${n}: ${mad(sale, f()).toFixed(2)}`),
    `sesgo: ${(sesgo / sale.length).toFixed(2)}`,
    `rejilla: ${rejilla.join(' ')}`
  ].join(', ')
}

/**
 * Exporta los dos clips con la transición `tipo` (y sus ajustes `params`) y compara los cuadros `ks` de la transición
 * con la cuenta a mano sobre los mismos cuadros del export sin transición. Da la MAD de cada uno. En los cuadros
 * `vecinos`, además, la σ del anterior y la del siguiente se parecen menos: solo donde la σ cambia lo bastante de un
 * cuadro al otro como para verse por encima de la compresión.
 */
function comoLaCuenta(nombre: string, tipo: string, params: ParamsPrueba = {}, ks?: number[], vecinos: number[] = []) {
  const r = exportar(
    nombre,
    2,
    1,
    30,
    { 'esc-01': { transicion: tipo, ...(Object.keys(params).length ? { transicionParams: params } : {}) } },
    true
  )
  // La de la salida empieza `k0` cuadros después del primero y dura `F`: la línea de tiempo dura 2 s menos la unión.
  const F = Math.floor(DURA[tipo] * 30 + 0.5)
  const k0 = Math.floor((1 - DURA[tipo]) * 30 + 0.5)
  assert.equal(r.cuadros.length, k0 + 30, `${r.cuadros.length} cuadros; con ${DURA[tipo]} s de ${tipo}: ${k0 + 30}`)
  const p = { ...POR_DEFECTO[tipo], ...params } as Required<ParamsPrueba>
  return (ks ?? [1, Math.floor(F / 2), F - 1]).map((k) => {
    // Lo que sale es el cuadro k0 + k del primer clip (el último se repite si se acaba); lo que entra, el k del segundo.
    const a = luma(deCorte(), Math.min(29, k0 + k))
    const b = luma(deCorte(), 30 + k)
    const sale = luma(r.mp4, k0 + k)
    const d = mad(sale, transicionEsperada(tipo, p, k, F, a, b))
    assert.ok(
      d <= 2,
      `${tipo} ${JSON.stringify(params)}, cuadro ${k} de ${F}: MAD ${d.toFixed(2)} (máximo 2)${d > 2 ? `; ${aQueSeParece(tipo, p, k, F, k0, sale)}` : ''}`
    )
    // La σ es la de su cuadro, no la del anterior ni la del siguiente: cada cuadro lleva la suya.
    for (const otro of vecinos.includes(k) ? [k - 1, k + 1] : []) {
      const dv = mad(sale, transicionEsperada(tipo, p, k, F, a, b, otro))
      assert.ok(
        dv > d,
        `${tipo}, cuadro ${k}: la σ del cuadro ${otro} se parece más (${dv.toFixed(2)} ≤ ${d.toFixed(2)})`
      )
    }
    return d
  })
}

test('Empuje corre los dos clips pegados, con su curva, en las 4 direcciones', { skip: !hay }, () => {
  comoLaCuenta('tr-empuje', 'empuje')
  comoLaCuenta('tr-empuje-derecha', 'empuje', { dir: 'derecha', curva: 'lineal' })
  comoLaCuenta('tr-empuje-arriba', 'empuje', { dir: 'arriba' })
  comoLaCuenta('tr-empuje-abajo', 'empuje', { dir: 'abajo', curva: 'pausada' })
  // Los ajustes entran en la clave del tramo de la unión (su grafo); el audio y el tramo de después no cambian.
  const [audio, union, despues] = grafos(join(carpeta, 'trabajo', 'tr-empuje'))
  const arriba = grafos(join(carpeta, 'trabajo', 'tr-empuje-arriba'))
  assert.equal(arriba[0], audio)
  assert.notEqual(arriba[1], union)
  assert.equal(arriba[2], despues)
})

test('Zoom acerca lo que sale y aleja lo que entra mientras se funden', { skip: !hay }, () => {
  comoLaCuenta('tr-zoom', 'zoom')
  comoLaCuenta('tr-zoom-fuerte', 'zoom', { fuerza: 0.9, curva: 'lineal' })
})

test('Giro gira los dos sin esquinas negras, hacia los dos lados', { skip: !hay }, () => {
  comoLaCuenta('tr-giro', 'giro')
  comoLaCuenta('tr-giro-izquierda', 'giro', { dir: 'izquierda', fuerza: 0.25 })
})

test('Desenfoque lleva la σ de cada cuadro', { skip: !hay }, () => {
  comoLaCuenta('tr-desenfoque', 'desenfoque', {}, [1, 4, 7, 10, 13], [1, 4, 7])
  comoLaCuenta('tr-desenfoque-suave', 'desenfoque', { fuerza: 0.2, curva: 'pausada' })
})

test('Latigazo es un Empuje rápido con el mismo desenfoque en todas direcciones', { skip: !hay }, () => {
  comoLaCuenta('tr-latigazo', 'latigazo', {}, [2, 3, 4, 5, 6], [2, 3, 4, 5, 6])
  comoLaCuenta('tr-latigazo-arriba', 'latigazo', { dir: 'arriba', fuerza: 1 })
})

test('una pieza corta entre dos transiciones nuevas, o entre una nueva y una de xfade, no congela el montaje', {
  skip: !hay
}, () => {
  // El clip de en medio dura 0,5 s y cada unión 0,3: su tramo lleva las dos uniones, y lo que sale de la primera sigue
  // en la segunda (y en un xfade, que pide la base de tiempo de 1/fps).
  for (const [nombre, primera, segunda] of [
    ['tr-corto', 'empuje', 'zoom'],
    ['tr-corto-xfade', 'giro', 'fade'],
    ['tr-corto-xfade2', 'dissolve', 'latigazo']
  ]) {
    const r = exportar(nombre, 3, 1, 30, {
      'esc-01': { transicion: primera, transicionDur: 0.3 },
      'esc-02': { hasta: 0.5, transicion: segunda, transicionDur: 0.3 }
    })
    sinCongelar(r, 2.5 - 0.6)
  }
})

test('lo que vale cada transición sin sus ajustes es lo mismo en unir.py y en el modelo', { skip: !hay }, () => {
  const codigo = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'print(json.dumps({"params": unir.PARAMS_TRANSICION, "dur": unir.DURACION_POR_TRANSICION,',
    '    "ids": sorted(unir.TRANSICIONES), "curvas": list(unir.CURVAS),',
    '    "sin_dur": {t: unir.dur_transicion(t, None) for t in sorted(unir.TRANSICIONES)}}))'
  ].join('\n')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..')], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  const py = JSON.parse(r.stdout)
  assert.deepEqual(py.params, PARAMS_TRANSICION)
  assert.deepEqual(py.dur, DURACION_POR_TRANSICION)
  assert.deepEqual(py.ids, [...TRANSICIONES].sort())
  // Sin `transicionDur`, lo mismo que el modelo: 0,4 s las 12 de antes, la suya las 5 nuevas.
  assert.deepEqual(py.sin_dur, Object.fromEntries([...TRANSICIONES].sort().map((t) => [t, duracionTransicion(t)])))
  assert.equal(py.sin_dur.fadeblack, 0.4)
  assert.deepEqual(
    py.curvas,
    CURVAS_ANIM.map((c) => c.id)
  )
})

/* ---------- Curvas de los keyframes y animaciones de clip (Spec 22.E1) ---------- */

/** Lo que da `_kf_expr` de unir.py (tras `anclar_keyframes` si hay `largo`) para cada caso: la expresión de FFmpeg. */
function expresiones(casos: { kfs: KeyframeTransform[]; campo: string; def: number; largo?: number }[]): string[] {
  const codigo = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'casos = json.loads(sys.argv[2])',
    'def kfs(c):',
    '    return unir.anclar_keyframes(c["kfs"], c["largo"]) if c.get("largo") is not None else c["kfs"]',
    'print(json.dumps([unir._kf_expr(kfs(c), c["campo"], c["def"]) for c in casos]))'
  ].join('\n')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..'), JSON.stringify(casos)], {
    encoding: 'utf8'
  })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

/** Lo que vale una expresión de FFmpeg en `t` = 0, 1/20, 2/20… hasta `hasta` s: la evalúa el propio FFmpeg. */
function evaluar(expr: string, hasta: number): number[] {
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', `aevalsrc=exprs='${expr}':s=20:d=${hasta}`],
      ...['-f', 'f64le', '-c:a', 'pcm_f64le', '-']
    ],
    { maxBuffer: 1024 * 1024 }
  )
  assert.equal(r.status, 0, r.stderr?.toString())
  const b = Buffer.from(r.stdout)
  return Array.from({ length: b.length / 8 }, (_, i) => b.readDoubleLE(i * 8))
}

/** Compara, en cada muestra, lo que da el modelo (`interpolarTransform`) con lo que da el export (`_kf_expr`). */
function mismaCuenta(casos: { kfs: KeyframeTransform[]; campo: string; def: number; largo?: number }[]): number {
  let peor = 0
  for (const [i, expr] of expresiones(casos).entries()) {
    const c = casos[i]
    const valores = evaluar(expr, 3)
    assert.equal(valores.length, 60)
    for (const [k, v] of valores.entries()) {
      const tf = interpolarTransform(c.kfs, k / 20, undefined, c.largo) as unknown as Record<string, number>
      const d = Math.abs(tf[c.campo] - v)
      peor = Math.max(peor, d)
      assert.ok(
        d < 1e-3,
        `${c.campo} en t = ${k / 20} de ${JSON.stringify(c.kfs)}: el modelo da ${tf[c.campo]}, unir.py ${v}`
      )
    }
  }
  return peor
}

test('cada curva vale lo mismo en el modelo y en unir.py, en cada tiempo de muestra', { skip: !hay }, () => {
  const casos = [undefined, 'lineal', 'suave', 'pausada'].flatMap((curva) =>
    (
      [
        ['escala', 1, 1.6, 0.8],
        ['x', 0, 0.25, -0.1],
        ['opacidad', 1, 0.2, 1]
      ] as const
    ).map(([campo, a, b, c]) => ({
      kfs: [
        { t: 0.2, [campo]: a },
        { t: 1.2, [campo]: b, ...(curva ? { curva: curva as 'suave' } : {}) },
        { t: 1.7, [campo]: c, curva: 'pausada' as const }
      ],
      campo,
      def: campo === 'escala' || campo === 'opacidad' ? 1 : 0
    }))
  )
  mismaCuenta(casos)
})

test('las animaciones valen lo mismo en el modelo y en unir.py, también Desvanecer tras recortar', {
  skip: !hay
}, () => {
  const def: Record<string, number> = { escala: 1, x: 0, y: 0, opacidad: 1, rotacion: 0 }
  const casos: { kfs: KeyframeTransform[]; campo: string; def: number; largo?: number }[] = []
  // Todas juntas sobre un clip de 2,5 s con un keyframe suelto de giro: cada campo con lo suyo.
  let kfs: KeyframeTransform[] = [{ t: 1, rotacion: 30 }]
  for (const a of ['golpe', 'temblor', 'aparecer', 'desvanecer'] as const) kfs = aplicarAnimacion(kfs, a, 2.5)
  for (const campo of Object.keys(def)) casos.push({ kfs, campo, def: def[campo], largo: 2.5 })
  for (const a of ['acercar', 'alejar'] as const)
    casos.push({ kfs: keyframesDeAnimacion(a, 2.5), campo: 'escala', def: 1, largo: 2.5 })
  // El mismo clip recortado a 1,8 s y alargado a 2,9 s: el fundido acaba en su nuevo final.
  for (const largo of [1.8, 2.9])
    for (const campo of ['opacidad', 'rotacion']) casos.push({ kfs, campo, def: def[campo], largo })
  // En 0,3 s no caben: cada una se encoge a lo que queda, igual en los dos (22.E2).
  for (const campo of ['escala', 'x', 'y', 'opacidad']) casos.push({ kfs, campo, def: def[campo], largo: 0.3 })
  mismaCuenta(casos)
  // Sin Desvanecer y con sitio de sobra, `anclar_keyframes` no mueve nada.
  const codigo = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'kfs = [{"t": 0, "opacidad": 1}, {"t": 2, "opacidad": 0, "grupo": "aparecer"}]',
    'print(json.dumps([unir.anclar_keyframes(kfs, 2) is kfs, list(unir.GRUPOS_SALIDA)]))'
  ].join('\n')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..')], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout), [true, ANIMACIONES_CLIP.filter((a) => a.salida).map((a) => a.id)])
})

/**
 * Keyframes sueltos, como los escribe el Inspector, con todo lo que mueven (escala, posición, giro, opacidad, color e
 * intensidad de un filtro). Lo que daba `unir.py` con ellos antes de la Spec 22.E1 (en f893b0d): la huella del grafo de
 * su imagen, los grafos de la caché y la clave de reutilización. Si un cambio a propósito los mueve, se vuelven a sacar
 * del código de antes, nunca del nuevo.
 */
const KF_SUELTOS: KeyframeTransform[] = [
  { t: 0, escala: 1, x: 0, y: 0, rotacion: 0, opacidad: 1, brillo: 0, intensidad: 0.2 },
  { t: 0.5, escala: 1.3, x: 0.1, y: -0.05, rotacion: 15, opacidad: 0.6, brillo: 0.1, intensidad: 0.8 },
  { t: 1, escala: 0.9, opacidad: 1 }
]
const SUELTOS = { keyframes: KF_SUELTOS, color: { filtro: 'calido' } }
const IMAGEN_SUELTOS = 'fa909a060904c69cdf116d8b54df517002ec14d451e1a06bb35e9e8ca7c760e6'
const GRAFOS_SUELTOS = ['audio0:58a77c01779d3e5c', 'tramo0:30856c62fcd82619', 'tramo1:7b71dc9fe1a007d0']
const CLAVE_SUELTOS = '2b77bbad1f43af94b6387a317a821d05c5d1317208879d9e57bcfcd42fbd09ee'

/** La clave de reutilización de un proyecto con dos archivos fijos y estos `clips` en su `recortes.json`. */
function claveDe(nombre: string, clips: Record<string, object>): string {
  const proyecto = join(carpeta, 'trabajo', nombre)
  mkdirSync(proyecto, { recursive: true })
  writeFileSync(join(proyecto, 'esc-01.mp4'), 'clip uno')
  writeFileSync(join(proyecto, 'esc-02.mp4'), 'clip dos')
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips }))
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
  return r.stdout.trim()
}

test('keyframes sin `curva` ni `grupo` arman el grafo de antes y dan la clave de antes', { skip: !hay }, () => {
  const dir = join(carpeta, 'grafo-sueltos')
  mkdirSync(dir, { recursive: true })
  ffmpeg(
    ...['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=1', '-f', 'lavfi', '-i', 'sine=d=1'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
    join(dir, 'clip.mp4')
  )
  const codigo = [
    'import json, sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'meta = json.loads(sys.argv[3])',
    'm = unir.unir([Path(sys.argv[2])], [[(0.0, 1.0)]], None, 720, 1280, piezas_meta=[meta], limpiar_audio=False)',
    'print(";".join(m.video[0]))'
  ].join('\n')
  const r = spawnSync(
    python,
    ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..'), join(dir, 'clip.mp4'), JSON.stringify(SUELTOS)],
    { encoding: 'utf8', cwd: dir }
  )
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  assert.equal(createHash('sha256').update(r.stdout.trim()).digest('hex'), IMAGEN_SUELTOS, r.stdout)
  exportar('kf-sueltos', 2, 1, 30, { 'esc-01': SUELTOS })
  assert.deepEqual(grafos(join(carpeta, 'trabajo', 'kf-sueltos')), GRAFOS_SUELTOS)
  assert.equal(claveDe('clave-sueltos', { 'esc-01': SUELTOS }), CLAVE_SUELTOS)
  // Con una curva o un grupo, la clave cambia: el proyecto que usa lo nuevo se vuelve a exportar.
  const conCurva = { ...SUELTOS, keyframes: KF_SUELTOS.map((k, i) => (i === 1 ? { ...k, curva: 'suave' } : k)) }
  assert.notEqual(claveDe('clave-curva', { 'esc-01': conCurva }), CLAVE_SUELTOS)
  const conGrupo = { ...SUELTOS, keyframes: [...KF_SUELTOS, ...keyframesDeAnimacion('desvanecer', 1)] }
  assert.notEqual(claveDe('clave-grupo', { 'esc-01': conGrupo }), CLAVE_SUELTOS)
})

const quietos: Record<string, string> = {}
/**
 * Exporta un clip de 1 s sin color (`ajuste`: su recorte, si lo hay) con `kfs` y compara los cuadros `ns` con la cuenta
 * del modelo: `interpolarTransform` en su tiempo, con el largo del clip, dibujada como la vista previa sobre el mismo
 * clip exportado sin keyframes. Da la MAD de cada cuadro.
 */
function comoElModelo(nombre: string, kfs: KeyframeTransform[], ns: number[], largo = 1, ajuste: object = {}) {
  const clave = JSON.stringify(ajuste)
  quietos[clave] ??= exportar(`anim-quieto-${Object.keys(quietos).length}`, 1, 1, 30, { 'esc-01': ajuste }, true).mp4
  const con = exportar(nombre, 1, 1, 30, { 'esc-01': { ...ajuste, keyframes: kfs } }, true)
  assert.equal(con.cuadros.length, Math.round(largo * 30))
  return ns.map((n) => {
    const tf = interpolarTransform(kfs, n / 30, undefined, largo)
    const d = mad(luma(con.mp4, n), afin(luma(quietos[clave], n), tf))
    assert.ok(d <= 2, `${nombre}, cuadro ${n}: MAD ${d.toFixed(2)} contra el modelo (máximo 2)`)
    return d
  })
}

test('Acercar exporta la escala del modelo, con su curva', { skip: !hay }, () => {
  comoElModelo('anim-acercar', keyframesDeAnimacion('acercar', 1), [0, 6, 15, 24, 29])
})

test('Temblor exporta la posición del modelo, cuadro a cuadro', { skip: !hay }, () => {
  comoElModelo('anim-temblor', keyframesDeAnimacion('temblor', 1), [1, 2, 4, 6, 9, 12, 14, 20])
})

test('Aparecer exporta la opacidad y la escala del modelo', { skip: !hay }, () => {
  comoElModelo('anim-aparecer', keyframesDeAnimacion('aparecer', 1), [0, 3, 6, 10, 15])
})

test('Desvanecer acaba en el final del clip recortado', { skip: !hay }, () => {
  // Puesto en el clip de 1 s y luego recortado a 0,8 s: el fundido va de 0,2 a 0,8 s.
  const kfs = keyframesDeAnimacion('desvanecer', 1)
  comoElModelo('anim-desvanecer', kfs, [5, 10, 15, 20, 23], 0.8, { hasta: 0.8 })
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
    const r = exportar(
      nombre,
      1,
      1,
      30,
      {},
      false,
      () => `smptebars=size=${ANCHO}x${ALTO}:rate=30:duration=1${etiqueta}`
    )
    const clip = join(carpeta, 'trabajo', nombre, 'clips', 'esc-01.mp4')
    const a = croma(clip, 15)
    const b = croma(r.mp4, 15)
    let suma = 0
    for (let i = 0; i < a.length; i++) suma += Math.abs(a[i] - b[i])
    const d = suma / a.length
    assert.ok(d <= 1, `la croma del export se aleja ${d.toFixed(2)} niveles de la del clip (máximo 1)`)
  })

/*
 * Donde se cruzan las fases (Spec 22 con la 15.E, la 15.I y #285): una foto entre dos transiciones nuevas y con su
 * animación, las líneas ancladas tras una transición con su propia duración, y el color de una unión que se arma aparte.
 */

/** Un proyecto con `esc-01`, la foto `imagen-1` (de `foto`, una fuente lavfi) y `esc-02`, de 1 s cada uno, exportado
 *  como lo lanza el Editor. */
function conFoto(nombre: string, clips: Record<string, object>, foto = `testsrc2=size=${ANCHO}x${ALTO}`, ext = 'png') {
  const { proyecto } = proyectoConEscenas(nombre, [
    { seg: 1, tono: 330 },
    { seg: 1, tono: 660 }
  ])
  mkdirSync(join(proyecto, 'imagenes'), { recursive: true })
  ffmpeg('-f', 'lavfi', '-i', foto, '-frames:v', '1', join(proyecto, 'imagenes', `foto.${ext}`))
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({
      version: 2,
      clips: Object.fromEntries(['esc-01', 'imagen-1', 'esc-02'].map((id) => [id, { hasta: 1, ...clips[id] }])),
      fuentes: [{ id: 'imagen-1', ruta: `imagenes/foto.${ext}`, tipo: 'imagen' }],
      orden: ['esc-01', 'imagen-1', 'esc-02'],
      formato: 'vertical'
    })
  )
  unirEditor(proyecto, nombre, '--formato', 'vertical')
  return join(proyecto, 'out', `prueba-${nombre}.mp4`)
}

test('una foto entre dos transiciones nuevas: dura lo suyo y cada unión es la de la cuenta', { skip: !hay }, () => {
  const corte = conFoto('foto-corte', {})
  assert.equal(medir(corte).cuadros, 90)
  const mp4 = conFoto('foto-uniones', { 'esc-01': { transicion: 'empuje' }, 'imagen-1': { transicion: 'zoom' } })
  const m = medir(mp4)
  // 3 s menos 0,35 de Empuje y 0,4 de Zoom, el largo de cada una sin `transicionDur`.
  assert.ok(Math.abs(m.cuadros - 2.25 * 30) <= 1, `${m.cuadros} cuadros; la línea dura 2,25 s`)
  assert.ok(Math.abs(m.audio - 2.25) < 0.05, `el audio dura ${m.audio} s`)
  const foto = luma(corte, 45)
  const cerca = (n: number, cuenta: Uint8Array, que: string) => {
    const d = mad(luma(mp4, n), cuenta)
    assert.ok(d <= 2, `${que}: MAD ${d.toFixed(2)} (máximo 2)`)
  }
  // Empuje: del cuadro 20 (0,65 s) en adelante, 11 cuadros. Entre las dos uniones, la foto quieta.
  for (const k of [1, 5, 9])
    cerca(20 + k, transicionEsperada('empuje', POR_DEFECTO.empuje, k, 11, luma(corte, 20 + k), foto), `empuje ${k}`)
  cerca(34, foto, 'la foto')
  // Zoom: del cuadro 38 (1,25 s) en adelante, 12 cuadros; sale la foto y entra `esc-02`.
  for (const k of [1, 6, 11])
    cerca(38 + k, transicionEsperada('zoom', POR_DEFECTO.zoom, k, 12, foto, luma(corte, 60 + k)), `zoom ${k}`)
})

test('una foto con su animación de clip se mueve como el modelo', { skip: !hay }, () => {
  const foto = luma(join(carpeta, 'trabajo', 'foto-corte', 'out', 'prueba-foto-corte.mp4'), 45)
  const kfs = [...keyframesDeAnimacion('acercar', 1), ...keyframesDeAnimacion('desvanecer', 1)]
  const mp4 = conFoto('foto-animada', { 'imagen-1': { keyframes: kfs } })
  assert.equal(medir(mp4).cuadros, 90)
  for (const n of [0, 10, 20, 25]) {
    const d = mad(luma(mp4, 30 + n), afin(foto, interpolarTransform(kfs, n / 30, undefined, 1)))
    assert.ok(d <= 2, `cuadro ${n}: MAD ${d.toFixed(2)} contra el modelo (máximo 2)`)
  }
})

for (const ext of ['png', 'jpg'])
  test(`una foto ${ext} sale con sus colores, en BT.709 como el resto del video`, { skip: !hay }, () => {
    // Verde: el color que más cambia entre BT.601 (Y 145, U 54, V 34) y BT.709 (Y 173, U 42, V 26).
    const mp4 = conFoto(`foto-color-${ext}`, {}, 'color=c=0x00ff00:s=360x640', ext)
    const y = media(luma(mp4, 45), { x: 0, y: 0, w: ANCHO, h: ALTO })
    const uv = croma(mp4, 45)
    const [u, v] = [uv.subarray(0, uv.length / 2), uv.subarray(uv.length / 2)].map(
      (p) => p.reduce((a, b) => a + b, 0) / p.length
    )
    const cerca = (a: number, b: number) => Math.abs(a - b) <= 2
    // El MP4 no cambia de parámetros en la foto: la croma de cada cuadro está donde la de los clips.
    const lugares = spawnSync(
      'ffprobe',
      [
        ...['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=chroma_location'],
        ...['-of', 'default=nw=1:nk=1', mp4]
      ],
      { encoding: 'utf8' }
    )
    assert.deepEqual([...new Set(lugares.stdout.split(/\r?\n/).filter(Boolean))], ['left'])
    assert.ok(cerca(y, 173) && cerca(u, 42) && cerca(v, 26), `Y ${y.toFixed(1)}, U ${u.toFixed(1)}, V ${v.toFixed(1)}`)
  })

test('las líneas ancladas van con su clip tras una transición nueva, con su duración o con otra', {
  skip: !hay
}, () => {
  const { proyecto, clips } = proyectoConEscenas('ancladas-transicion', [
    { seg: 3, tono: 330 },
    { seg: 3, tono: 660 }
  ])
  const oye = {
    'esc-01': [{ start: 0.4, end: 1.6, text: 'uno dos tres' }],
    'esc-02': [{ start: 0.8, end: 2, text: 'hola mundo' }]
  }
  const sinUnion: Record<string, Partial<AjusteClip>> = { 'esc-01': { hasta: 3 }, 'esc-02': { hasta: 3 } }
  const anclados = subtitulosDeClips(calcularPosiciones(clips, sinUnion as Record<string, AjusteClip>), oye)
  for (const [union, dur] of [
    [{ transicion: 'giro' }, 0.5],
    [{ transicion: 'latigazo' }, 0.25],
    [{ transicion: 'desenfoque', transicionDur: 0.9 }, 0.9]
  ] as const) {
    const ajustes: Record<string, Partial<AjusteClip>> = { ...sinUnion, 'esc-01': { hasta: 3, ...union } }
    const linea = proyectarSubtitulos(anclados, calcularPosiciones(clips, ajustes as Record<string, AjusteClip>))
    assert.deepEqual(
      linea.map((s) => [s.texto, s.inicio]),
      [
        ['uno dos tres', 0.4],
        ['hola mundo', Math.round((3 - dur + 0.8) * 100) / 100]
      ]
    )
    // Las guardadas dicen dónde estaban sin la transición; el export las pone donde el Editor.
    writeFileSync(
      join(proyecto, 'recortes.json'),
      JSON.stringify({ version: 2, clips: ajustes, formato: 'vertical', subtitulos: anclados })
    )
    unirOyendo(proyecto, 'ancladas-transicion', {})
    assert.deepEqual(
      subtitulosDelExport(proyecto),
      linea.map((s) => ({ texto: s.texto, inicio: s.inicio, fin: s.fin, palabras: s.palabras }))
    )
  }
})

for (const [tipo, params] of [
  ['zoom', { fuerza: 0 }],
  ['desenfoque', { fuerza: 0 }],
  ['giro', { fuerza: 0 }]
] as const)
  test(`una unión con ${tipo} no corre los colores y su tramo sale en BT.709`, { skip: !hay }, () => {
    // Las mismas barras a los dos lados y sin fuerza: cada cuadro de la unión es el del clip. Uno va etiquetado y otro no.
    const nombre = `color-union-${tipo}`
    const etiqueta = ',setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709'
    const r = exportar(
      nombre,
      2,
      1,
      30,
      { 'esc-01': { transicion: tipo, transicionParams: params } },
      false,
      (i) => `smptebars=size=${ANCHO}x${ALTO}:rate=30:duration=1${i ? etiqueta : ''}`
    )
    const clip = croma(join(carpeta, 'trabajo', nombre, 'clips', 'esc-01.mp4'), 15)
    const k0 = Math.floor((1 - DURA[tipo]) * 30 + 0.5)
    for (const n of [k0 + 1, k0 + 6, k0 + 11]) {
      const b = croma(r.mp4, n)
      const d = clip.reduce((suma, v, i) => suma + Math.abs(v - b[i]), 0) / clip.length
      assert.ok(d <= 1, `cuadro ${n}: la croma se aleja ${d.toFixed(2)} niveles de la del clip (máximo 1)`)
    }
    const color = spawnSync(
      'ffprobe',
      [
        ...['-v', 'error', '-select_streams', 'v:0', '-show_entries'],
        ...['stream=color_space,color_transfer,color_primaries', '-of', 'csv=p=0', r.mp4]
      ],
      { encoding: 'utf8' }
    )
    assert.equal(color.stdout.trim(), 'bt709,bt709,bt709')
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

/*
 * Las imágenes encima del video (Spec 15.J1). Cada caso va en su trozo de un proyecto sin pista principal (fondo negro)
 * con imágenes blancas de un solo color: sus bordes se miden en los cuadros del MP4, a cada lado de donde los pone
 * `cajaDeImagen`, y con ellos sus cuatro esquinas. Así se ve que el export dibuja con los números del modelo.
 */

/** Lanza `unir.py` como el Editor, sin subtítulos. `estado` es lo que devolvió; `salida`, lo que dijo. */
function unirConImagenes(proyecto: string, resolucion = '720p', extra: string[] = [], env: NodeJS.ProcessEnv = {}) {
  const r = spawnSync(
    python,
    [
      ...['-B', '-X', 'utf8', unir, 'v', '--estilo', 'prueba', '--en', proyecto, '--resolucion', resolucion],
      ...['--sin-subtitulos', ...extra]
    ],
    { encoding: 'utf8', cwd: proyecto, env: { ...process.env, ...env } }
  )
  return { estado: r.status, salida: `${r.stdout}\n${r.stderr}`, mp4: join(proyecto, 'out', 'prueba-v.mp4') }
}

/** Un proyecto vertical con `doc`, un tono de 1 s y, en `imagenes/`, los archivos que da FFmpeg de cada fuente lavfi. */
function proyectoConImagenes(nombre: string, doc: object, archivos: Record<string, string>): string {
  const proyecto = join(carpeta, 'trabajo', nombre)
  mkdirSync(join(proyecto, 'imagenes'), { recursive: true })
  for (const [f, fuente] of Object.entries(archivos))
    ffmpeg('-f', 'lavfi', '-i', fuente, '-frames:v', '1', '-update', '1', join(proyecto, 'imagenes', f))
  ffmpeg('-f', 'lavfi', '-i', 'sine=f=330:d=1', join(proyecto, 'tono.wav'))
  const audios = [{ id: 'tono', nombre: 'tono', src: 'tono.wav', inicio: 0, fin: 1, en: 0, volumen: 1 }]
  const base = { version: 2, clips: {}, fuentes: [], subtitulos: [], formato: 'vertical', audios }
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ ...base, ...doc }))
  return proyecto
}

type Cuadro = { ancho: number; alto: number; y: Uint8Array }

/** La luma de los cuadros `ns` (desde 0) de un MP4, en una sola pasada. */
function lumas(mp4: string, ns: number[]): Map<number, Cuadro> {
  const { ancho, alto } = medir(mp4)
  const orden = [...new Set(ns)].sort((a, b) => a - b)
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'error', '-i', mp4, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray'],
      ...['-vf', `select=${orden.map((n) => `eq(n\\,${n})`).join('+')},extractplanes=y`, '-']
    ],
    { maxBuffer: 512 * 1024 * 1024 }
  )
  assert.equal(r.status, 0, r.stderr?.toString())
  assert.equal(r.stdout.length, orden.length * ancho * alto)
  return new Map(
    orden.map((n, k) => [
      n,
      { ancho, alto, y: new Uint8Array(r.stdout.subarray(k * ancho * alto, (k + 1) * ancho * alto)) }
    ])
  )
}

type Punto = [number, number]
/** La luma en un punto, mezclada de sus cuatro vecinos; los píxeles se cuentan en su centro. */
function lumaEn(c: Cuadro, [x, y]: Punto): number {
  const u = x - 0.5
  const v = y - 0.5
  const [i, j] = [Math.floor(u), Math.floor(v)]
  const px = (a: number, b: number) => (a < 0 || b < 0 || a >= c.ancho || b >= c.alto ? NEGRO : c.y[b * c.ancho + a])
  const fila = (b: number) => px(i, b) * (1 - (u - i)) + px(i + 1, b) * (u - i)
  return fila(j) * (1 - (v - j)) + fila(j + 1) * (v - j)
}

/** Las cuatro esquinas de una caja, en el orden de las agujas del reloj. */
function esquinasDe(c: CajaDeImagen): Punto[] {
  const a = (c.rotacion * Math.PI) / 180
  return (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1]
    ] as Punto[]
  ).map(([i, j]) => {
    const [px, py] = [(i * c.ancho) / 2, (j * c.alto) / 2]
    return [c.x + px * Math.cos(a) - py * Math.sin(a), c.y + px * Math.sin(a) + py * Math.cos(a)]
  })
}

/**
 * Las esquinas de la imagen blanca que se ve en el cuadro, buscadas a 6 px de donde las espera el modelo: en dos puntos
 * de cada lado se mide dónde acaba lo blanco a lo largo de su perpendicular, y cada esquina es el cruce de dos lados.
 */
function esquinasMedidas(c: Cuadro, esperadas: Punto[], blanco: number): Punto[] {
  const LEJOS = 6
  const PASO = 0.1
  const lados = esperadas.map((p, k) => {
    const q = esperadas[(k + 1) % 4]
    const largo = Math.hypot(q[0] - p[0], q[1] - p[1])
    const fuera: Punto = [(q[1] - p[1]) / largo, -(q[0] - p[0]) / largo]
    return [0.25, 0.75].map((f): Punto => {
      const m: Punto = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]
      let dentro = 0
      for (let s = -LEJOS + PASO / 2; s < LEJOS; s += PASO)
        dentro += ((lumaEn(c, [m[0] + fuera[0] * s, m[1] + fuera[1] * s]) - NEGRO) / (blanco - NEGRO)) * PASO
      return [m[0] + fuera[0] * (dentro - LEJOS), m[1] + fuera[1] * (dentro - LEJOS)]
    })
  })
  return lados.map(([c1, d1], k) => {
    const [a1, b1] = lados[(k + 3) % 4]
    const [dx, dy, ex, ey] = [b1[0] - a1[0], b1[1] - a1[1], d1[0] - c1[0], d1[1] - c1[1]]
    const u = ((c1[0] - a1[0]) * ey - (c1[1] - a1[1]) * ex) / (dx * ey - dy * ex)
    return [a1[0] + dx * u, a1[1] + dy * u]
  })
}

/** Compara el cuadro `n` con `cajaDeImagen`: la opacidad (en su centro) y sus cuatro esquinas, a 1 px como mucho. */
function comoLaCaja(c: Cuadro, im: ImagenEncima, n: number, archivo: { ancho: number; alto: number }): number {
  const caja = cajaDeImagen(im, n / 30, c, archivo)
  assert.ok(caja, `${im.id}: en el cuadro ${n} se ve`)
  const blanco = lumaEn(c, [caja.x, caja.y])
  const esperado = NEGRO + 219 * caja.opacidad
  assert.ok(Math.abs(blanco - esperado) <= 2.5, `${im.id}, cuadro ${n}: luma ${blanco}, se espera ${esperado}`)
  const esperadas = esquinasDe(caja)
  const lejos = esquinasMedidas(c, esperadas, blanco).map((p, k) =>
    Math.hypot(p[0] - esperadas[k][0], p[1] - esperadas[k][1])
  )
  const peor = Math.max(...lejos)
  assert.ok(peor <= 1, `${im.id}, cuadro ${n}: una esquina a ${peor.toFixed(2)} px (${lejos.map((d) => d.toFixed(2))})`)
  return peor
}

/** Cada imagen del test de la cuenta, con los cuadros que se miran. La foto es de 300×200; `alta.png`, de 200×260. */
const DE_LA_CUENTA: [Partial<ImagenEncima> & { x: number; y: number; ancho: number }, number[]][] = [
  [{ x: 0.313, y: 0.271, ancho: 0.4 }, [0, 7, 14]],
  [{ x: 0.52, y: 0.61, ancho: 0.35, rotacion: 33.3 }, [0, 14]],
  [{ x: 0.5, y: 0.5, ancho: 0.61, alto: 0.123, rotacion: -20 }, [0, 14]],
  ...(['lineal', 'suave', 'pausada'] as const).map((curva): (typeof DE_LA_CUENTA)[number] => [
    {
      x: 0.4,
      y: 0.4,
      ancho: 0.3,
      rotacion: 10,
      keyframes: [
        { t: 0, x: -0.1, y: -0.05, escala: 0.7, rotacion: -30 },
        { t: 0.4, x: 0.15, y: 0.2, escala: 1.4, rotacion: 60, ...(curva === 'lineal' ? {} : { curva }) }
      ]
    },
    [0, 3, 5, 8, 11, 14]
  ]),
  [{ x: 0.5, y: 0.45, ancho: 0.5, opacidad: 0.8, fadeIn: 0.2, fadeOut: 0.25 }, [2, 4, 7, 10, 12]]
]

test('una imagen encima va en el MP4 donde dice `cajaDeImagen`: quieta, girada, estirada, con cada curva y en sus fundidos', {
  skip: !hay
}, (t) => {
  const imagenes = DE_LA_CUENTA.flatMap(([im], k) =>
    ['foto.png', 'alta.png'].slice(0, k ? 1 : 2).map((f, i) => ({
      ...im,
      id: `img-${k}-${f[0]}`,
      src: `imagenes/${f}`,
      desde: k ? (k + 1) / 2 : i / 2,
      hasta: k ? (k + 2) / 2 : (i + 1) / 2
    }))
  )
  assert.deepEqual(normalizarImagenes(imagenes), imagenes, 'el modelo las guarda tal cual')
  // En RGB desde el principio: en un Mac con Apple Silicon, FFmpeg pasa el blanco de YUV a RGB algo más oscuro.
  const archivos = { 'foto.png': 'color=white:s=300x200,format=rgba', 'alta.png': 'color=white:s=200x260,format=rgb24' }
  const proyecto = proyectoConImagenes('imagenes-cuenta', { imagenes }, archivos)
  // En 720p y en 1080p, en el mismo sitio del cuadro.
  for (const resolucion of ['720p', '1080p']) {
    const r = unirConImagenes(proyecto, resolucion)
    assert.equal(r.estado, 0, r.salida)
    assert.equal(medir(r.mp4).cuadros, 30 * imagenes[imagenes.length - 1].hasta, 'dura hasta la última imagen')
    const casos = imagenes.flatMap((im) => {
      const ns = DE_LA_CUENTA[Number(im.id.split('-')[1])][1]
      return ns.map((n) => ({ im, n: n + im.desde * 30 }))
    })
    const cuadros = lumas(
      r.mp4,
      casos.map((c) => c.n)
    )
    let peor = 0
    for (const { im, n } of casos) {
      const archivo = im.src.endsWith('foto.png') ? { ancho: 300, alto: 200 } : { ancho: 200, alto: 260 }
      peor = Math.max(peor, comoLaCaja(cuadros.get(n) as Cuadro, im, n, archivo))
    }
    t.diagnostic(`${resolucion}: la esquina que más se aleja, a ${peor.toFixed(2)} px`)
  }
})

test('muchos keyframes no caben en la línea de comandos: el grafo va en un archivo y sale igual', {
  skip: !hay
}, () => {
  // 40 keyframes con todos sus campos en dos imágenes: más de 200.000 caracteres (Windows admite 32.767).
  const keyframes = Array.from({ length: 40 }, (_, i) => ({
    t: i / 20,
    x: Math.round(150 * Math.sin(i / 6)) / 1000,
    y: Math.round(200 * Math.cos(i / 9)) / 1000,
    escala: 0.8 + (i % 7) / 10,
    rotacion: i * 4,
    opacidad: 1 - (i % 3) / 10,
    curva: 'suave' as const
  }))
  const base = { src: 'imagenes/foto.png', hasta: 2, x: 0.5, y: 0.5, ancho: 0.3, keyframes }
  const [detras, delante] = normalizarImagenes([
    { ...base, id: 'detras', desde: 0, opacidad: 0.01 },
    { ...base, id: 'delante', desde: 0 }
  ])
  const proyecto = proyectoConImagenes(
    'imagenes-largo',
    { imagenes: [detras, delante] },
    { 'foto.png': 'color=white:s=300x200,format=rgb24' }
  )
  const r = unirConImagenes(proyecto)
  assert.equal(r.estado, 0, r.salida)
  const ns = [0, 9, 31, 59]
  const cuadros = lumas(r.mp4, ns)
  for (const n of ns) comoLaCaja(cuadros.get(n) as Cuadro, delante, n, { ancho: 300, alto: 200 })
  const restos = readdirSync(join(proyecto, 'revision', 'cache')).filter((f) => f.endsWith('.grafo'))
  assert.deepEqual(restos, [])
})

/** El color RGB medio de un cuadrado de 8×8 px en el cuadro `n`, con su centro en `[x, y]` (en partes del cuadro). */
function colorEn(mp4: string, n: number, [x, y]: Punto): number[] {
  const { ancho, alto } = medir(mp4)
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'error', '-i', mp4, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-vf'],
      `select=eq(n\\,${n}),crop=8:8:${Math.round(x * ancho) - 4}:${Math.round(y * alto) - 4}:exact=1,scale=1:1:in_color_matrix=bt709:flags=area`,
      '-'
    ],
    { encoding: 'buffer' }
  )
  assert.equal(r.status, 0, r.stderr?.toString())
  return [...r.stdout]
}

const parecido = (a: number[], b: number[], que: string) =>
  assert.ok(
    a.every((v, k) => Math.abs(v - b[k]) <= 8),
    `${que}: ${a} y se espera ${b}`
  )

/** Un JPG con la orientación EXIF `giro` (la 6: la cámara estaba de lado, se ve girado 90° a la derecha). */
function conExif(ruta: string, giro: number) {
  const jpg = readFileSync(ruta)
  const tiff = Buffer.from([
    0x4d,
    0x4d,
    0,
    42,
    0,
    0,
    0,
    8,
    0,
    1,
    0x01,
    0x12,
    0,
    3,
    0,
    0,
    0,
    1,
    0,
    giro,
    0,
    0,
    0,
    0,
    0,
    0
  ])
  const datos = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const largo = Buffer.alloc(2)
  largo.writeUInt16BE(datos.length + 2)
  writeFileSync(ruta, Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xe1]), largo, datos, jpg.subarray(2)]))
}

test('un PNG y un WebP conservan su transparencia, la foto del móvil sale derecha y la fila de abajo va delante', {
  skip: !hay
}, () => {
  const medioRojo = 'color=red:s=100x100,format=rgba,colorchannelmixer=aa=0.5'
  const base = { desde: 0, hasta: 1 }
  const proyecto = proyectoConImagenes(
    'imagenes-color',
    {
      imagenes: [
        { ...base, id: 'delante', src: 'imagenes/verde.png', x: 0.3, y: 0.7, ancho: 0.2, fila: 2 },
        { ...base, id: 'fondo', src: 'imagenes/azul.png', x: 0.5, y: 0.7, ancho: 0.8 },
        { ...base, id: 'png', src: 'imagenes/medio.png', x: 0.7, y: 0.7, ancho: 0.2, fila: 1 },
        { ...base, id: 'webp', src: 'imagenes/medio.webp', x: 0.25, y: 0.2, ancho: 0.2 },
        { ...base, id: 'movil', src: 'imagenes/movil.jpg', x: 0.7, y: 0.25, ancho: 0.3 }
      ]
    },
    {
      'verde.png': 'color=0x00ff00:s=100x100',
      'azul.png': 'color=blue:s=100x100',
      'medio.png': medioRojo,
      'medio.webp': medioRojo,
      // Rojo a la izquierda y azul a la derecha, en el archivo; girada, el rojo queda arriba.
      'movil.jpg': 'color=blue:s=300x200,drawbox=w=150:h=200:color=red:t=fill'
    }
  )
  conExif(join(proyecto, 'imagenes', 'movil.jpg'), 6)
  const r = unirConImagenes(proyecto)
  assert.equal(r.estado, 0, r.salida)
  const color = (p: Punto) => colorEn(r.mp4, 10, p)
  parecido(color([0.3, 0.7]), [0, 255, 0], 'la fila 2, delante de la 0 aunque va antes en la lista')
  parecido(color([0.7, 0.7]), [128, 0, 127], 'el PNG a medias deja ver lo de detrás')
  parecido(color([0.25, 0.2]), [128, 0, 0], 'el WebP a medias, sobre negro')
  // Girada mide 200×300: a 0,3 del ancho (216 px), 324 de alto, 0,25 del alto del cuadro.
  parecido(color([0.7, 0.15]), [255, 0, 0], 'el lado que la cámara dejó a la izquierda, arriba')
  parecido(color([0.7, 0.35]), [0, 0, 255], 'y el otro, abajo')
  parecido(color([0.7, 0.39]), [0, 0, 0], 'debajo de la foto, el fondo')
})

test('una imagen que pasa por dos clips y su transición se ve en sus cuadros justos, y solo rehace los tramos que toca', {
  skip: !hay
}, () => {
  const proyecto = proyectoConImagenes('imagenes-tramos', {}, { 'roja.png': 'color=red:s=64x64' })
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  for (const n of [1, 2, 3]) clipDePrueba(join(proyecto, 'clips', `t${n}.mp4`), 1)
  const doc = {
    version: 2,
    clips: { t1: { hasta: 1, transicion: 'empuje', transicionDur: 0.4 }, t2: { hasta: 1 }, t3: { hasta: 1 } },
    fuentes: [1, 2, 3].map((n) => ({ id: `t${n}`, ruta: `clips/t${n}.mp4`, tipo: 'video' })),
    orden: ['t1', 't2', 't3'],
    subtitulos: [],
    formato: 'vertical'
  }
  const guardar = (d: object) => writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify(d))
  const exporta = () => {
    const r = unirConImagenes(proyecto)
    assert.equal(r.estado, 0, r.salida)
    return r
  }
  guardar(doc)
  const { cuadros } = medir(exporta().mp4)
  const sin = grafos(proyecto)
  // Una lista vacía es como ninguna.
  guardar({ ...doc, imagenes: [] })
  exporta()
  assert.deepEqual(grafos(proyecto), sin)

  // De 0,5 a 1,2 s: del cuadro 15 al 35, también en el Empuje (del 18 al 29).
  const imagen = { id: 'roja', src: 'imagenes/roja.png', desde: 0.5, hasta: 1.2, x: 0.5, y: 0.5, ancho: 1, alto: 1 }
  guardar({ ...doc, imagenes: [imagen] })
  const r = exporta()
  const con = grafos(proyecto)
  assert.deepEqual(
    con.map((g, k) => g === sin[k]),
    [true, false, false, true],
    'el audio y el último clip, los de antes'
  )
  assert.equal(medir(r.mp4).cuadros, cuadros, 'la imagen no alarga el video')
  const rojo = (n: number) => colorEn(r.mp4, n, [0.5, 0.5])
  for (const n of [15, 18, 24, 29, 30, 35]) parecido(rojo(n), [255, 0, 0], `el cuadro ${n}, tapado`)
  for (const n of [14, 36]) assert.ok(Math.abs(rojo(n)[0] - 255) + rojo(n)[1] + rojo(n)[2] > 60, `el cuadro ${n}, no`)

  // Otra imagen en el mismo archivo: el export no reutiliza el MP4 de antes.
  assert.match(exporta().salida, /Nada cambió desde el último export/)
  ffmpeg('-f', 'lavfi', '-i', 'color=blue:s=64x64', '-frames:v', '1', join(proyecto, 'imagenes', 'roja.png'))
  parecido(colorEn(exporta().mp4, 24, [0.5, 0.5]), [0, 0, 255], 'la imagen nueva')
})

test('sin su archivo, o con uno roto, el export para y nombra la imagen; el de solo el audio no la necesita', {
  skip: !hay
}, () => {
  const imagen = { id: 'img-1', desde: 0, hasta: 1, x: 0.5, y: 0.5, ancho: 0.5 }
  const proyecto = proyectoConImagenes(
    'imagenes-rotas',
    { imagenes: [{ ...imagen, nombre: 'Mi logo', src: 'imagenes/no-esta.png' }] },
    {}
  )
  const falta = unirConImagenes(proyecto)
  assert.notEqual(falta.estado, 0)
  assert.match(falta.salida, /«Mi logo» no se encuentra: falta imagenes\/no-esta\.png/)
  const audio = unirConImagenes(proyecto, '720p', ['--solo-audio', 'wav'])
  assert.equal(audio.estado, 0, audio.salida)

  writeFileSync(join(proyecto, 'imagenes', 'rota.png'), 'esto no es un PNG')
  const doc = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
  const con = (src: string) => {
    writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ ...doc, imagenes: [{ ...imagen, src }] }))
    return unirConImagenes(proyecto)
  }
  const rota = con('imagenes/rota.png')
  assert.notEqual(rota.estado, 0)
  assert.match(rota.salida, /«img-1» no se puede abrir: imagenes\/rota\.png/)
  const fuera = con('../fuera.png')
  assert.notEqual(fuera.estado, 0)
  assert.match(fuera.salida, /«img-1» está fuera del proyecto/)
})

/*
 * Los efectos encima del video (Spec 15.K1): el MP4, píxel a píxel, contra `mascaraDeEfecto`, la función de la vista
 * previa, sobre un color liso.
 */

/** Un proyecto sin pista principal, liso de `color` durante `hasta` segundos (una imagen que tapa el cuadro). */
const proyectoLiso = (nombre: string, color: string, hasta: number, doc: object) =>
  proyectoConImagenes(
    nombre,
    {
      imagenes: [{ id: 'liso', src: 'imagenes/liso.png', desde: 0, hasta, x: 0.5, y: 0.5, ancho: 1, alto: 1 }],
      ...doc
    },
    { 'liso.png': `color=${color}:s=64x64,format=rgb24` }
  )

/** La luma BT.709 de un color `#rrggbb`. */
const lumaDe = (color: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16))
  return NEGRO + (219 / 255) * (0.2126 * r + 0.7152 * g + 0.0722 * b)
}

/** La luma del liso en un cuadro sin efectos. No sale igual en todos los FFmpeg: con el 8, `premultiply` (la cadena de
 *  las imágenes encima) le quita una unidad, también sin ningún efecto, y eso no es del efecto. */
function lumaDelFondo(c: Cuadro): number {
  const luma = c.y.reduce((s, x) => s + x, 0) / c.y.length
  assert.ok(Math.abs(luma - lumaDe(LISO)) < 4, `el fondo: ${luma}`)
  return luma
}

/** Lo que se aleja un cuadro del efecto `ef` en su cuadro `n` de salida, sobre un `fondo` de esa luma: la media y el 0,1 %
 *  peor. */
function lejosDelEfecto(
  c: Cuadro,
  fondo: number,
  ef: EfectoEncima,
  n: number,
  fps = 30
): { media: number; peor: number } {
  const mascara = mascaraDeEfecto(ef.tipo, ef.params, n / fps - ef.desde, ef.hasta - ef.desde, c.ancho, c.alto)
  const color = lumaDe(colorDeEfecto(ef.tipo, ef.params))
  const cuantos = new Array<number>(256).fill(0)
  let suma = 0
  for (let i = 0; i < mascara.length; i++) {
    const d = Math.abs(c.y[i] - (fondo + ((color - fondo) * mascara[i]) / 255))
    suma += d
    cuantos[Math.round(d)]++
  }
  let peor = 255
  for (let quedan = mascara.length / 1000; quedan >= cuantos[peor]; peor--) quedan -= cuantos[peor]
  return { media: suma / mascara.length, peor }
}

const LISO = '#5a8c78'
/** Cada efecto, con los cuadros que se miran: al empezar, por la mitad y al acabar; el que late, también en su segunda
 *  vuelta. Uno empieza entre dos cuadros. */
const EFECTOS_DE_LA_CUENTA: [EfectoEncima, number[]][] = [
  [{ id: 'vineta', tipo: 'vineta', desde: 0, hasta: 0.5, params: { intensidad: 1 } }, [0, 7, 14]],
  [{ id: 'cine', tipo: 'cine', desde: 0.51, hasta: 1.5, params: { alto: 0.2, color: '#102040' } }, [16, 18, 22, 44]],
  [{ id: 'estelas', tipo: 'estelas', desde: 1.5, hasta: 1.8, params: { intensidad: 0.6 } }, [46, 49, 52]],
  [{ id: 'barrido', tipo: 'barrido', desde: 1.81, hasta: 2.14, params: { color: '#ffd23f' } }, [58, 60, 61]],
  [
    { id: 'late', tipo: 'vineta', desde: 2.2, hasta: 5.6, params: { intensidad: 0.9, respira: true } },
    [66, 88, 133, 160]
  ]
]

for (const formato of ['vertical', 'horizontal'])
  for (const resolucion of ['720p', '1080p'])
    test(`cada efecto sale en el MP4 como dice \`mascaraDeEfecto\`, en ${formato} a ${resolucion}`, {
      skip: !hay
    }, (t) => {
      const efectos = EFECTOS_DE_LA_CUENTA.map(([ef]) => ef)
      assert.deepEqual(normalizarEfectos(efectos), efectos, 'el modelo los guarda tal cual')
      const proyecto = proyectoLiso(`efectos-${formato}-${resolucion}`, LISO, 5.8, { efectos, formato })
      const r = unirConImagenes(proyecto, resolucion)
      assert.equal(r.estado, 0, r.salida)
      assert.equal(medir(r.mp4).cuadros, 174)
      const cuadros = lumas(r.mp4, [...EFECTOS_DE_LA_CUENTA.flatMap(([, ns]) => ns), 171])
      const fondo = lumaDelFondo(cuadros.get(171) as Cuadro)
      for (const [ef, ns] of EFECTOS_DE_LA_CUENTA)
        for (const n of ns) {
          const c = cuadros.get(n) as Cuadro
          const { media, peor } = lejosDelEfecto(c, fondo, ef, n)
          t.diagnostic(`${ef.id}, cuadro ${n}: ${media.toFixed(2)} de media, ${peor} el 0,1 % peor`)
          assert.ok(media <= 0.8 && peor <= 7, `${ef.id}, cuadro ${n}: ${media} de media, ${peor} el 0,1 % peor`)
          // Lo que se mueve es ese cuadro y no el de al lado (a media entrada o a medio cruzar, donde más cambia).
          if (![18, 49, 60].includes(n)) continue
          for (const otro of [n - 1, n + 1].map((k) => lejosDelEfecto(c, fondo, ef, k)))
            assert.ok(
              otro.media > 2 * media || otro.peor > 2 * peor,
              `${ef.id}: el cuadro ${n} se parece al de al lado`
            )
        }
    })

test('los efectos van delante de las imágenes, en su orden y con su color, y solo entre sus segundos', {
  skip: !hay
}, () => {
  const efectos: EfectoEncima[] = [
    { id: 'delante', tipo: 'cine', desde: 0, hasta: 1.2, params: { alto: 0.1, color: '#00a000' }, fila: 1 },
    { id: 'detras', tipo: 'cine', desde: 0, hasta: 1, params: { alto: 0.3, color: '#a00000' } },
    { id: 'fuera', tipo: 'cine', desde: 4, hasta: 9, params: { alto: 0.5 } }
  ]
  const proyecto = proyectoLiso('efectos-orden', '#0000a0', 1.5, { efectos })
  const r = unirConImagenes(proyecto)
  assert.equal(r.estado, 0, r.salida)
  assert.equal(medir(r.mp4).cuadros, 45, 'uno que pasa del final no alarga el video')
  const color = (n: number, y: number) => colorEn(r.mp4, n, [0.5, y])
  for (const y of [0.05, 0.95]) parecido(color(25, y), [0, 160, 0], 'el de la fila de abajo')
  for (const y of [0.2, 0.8]) parecido(color(25, y), [160, 0, 0], 'el de detrás')
  parecido(color(25, 0.5), [0, 0, 160], 'el video')
  parecido(color(33, 0.2), [0, 0, 160], 'el de detrás ya acabó')
  parecido(color(33, 0.05), [0, 160, 0], 'el de delante sigue')
  parecido(color(40, 0.05), [0, 0, 160], 'y ya ninguno')
  // El export de solo el audio no los dibuja.
  const audio = unirConImagenes(proyecto, '720p', ['--solo-audio', 'wav'])
  assert.equal(audio.estado, 0, audio.salida)
  assert.match(r.salida, /HERMIT_ETAPA: Efectos/)
  assert.doesNotMatch(audio.salida, /HERMIT_ETAPA: Efectos/)
})

/** Tres clips lisos de 1 s, el primero con un fundido de 0,4 s hacia el segundo: 2,6 s, en tres tramos que se unen en 1 y
 *  1,6 s. El segundo va recortado. */
function proyectoConFundido(nombre: string) {
  const proyecto = proyectoConImagenes(nombre, {}, {})
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  const liso = `color=${LISO}:s=360x640:r=30:d=1,scale=out_color_matrix=bt709,format=yuv420p`
  for (const n of [1, 2, 3])
    ffmpeg(
      ...['-f', 'lavfi', '-i', liso, '-f', 'lavfi', '-i', `sine=f=${300 * n}:d=1`, '-c:v', 'libx264'],
      ...['-preset', 'ultrafast', '-c:a', 'aac', '-shortest', join(proyecto, 'clips', `t${n}.mp4`)]
    )
  const doc = {
    version: 2,
    clips: {
      t1: { hasta: 1, transicion: 'fade', transicionDur: 0.4 },
      t2: { hasta: 1, crop: { x: 0.2, y: 0.1, w: 0.5, h: 0.5 } },
      t3: { hasta: 1 }
    },
    fuentes: [1, 2, 3].map((n) => ({ id: `t${n}`, ruta: `clips/t${n}.mp4`, tipo: 'video' })),
    orden: ['t1', 't2', 't3'],
    subtitulos: [],
    formato: 'vertical'
  }
  return {
    proyecto,
    guardar: (d: object) => writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ ...doc, ...d }))
  }
}

for (const fps of [24, 30, 60])
  test(`un efecto que empieza o acaba dentro de una transición sigue igual en cada unión de tramos, a ${fps} fps`, {
    skip: !hay
  }, (t) => {
    // Las estelas acaban y las barras empiezan dentro del fundido (0,6-1 s). Las barras cruzan la unión de 1 s, y el
    // barrido, la de 1,6 s.
    const efectos: EfectoEncima[] = [
      { id: 'estelas', tipo: 'estelas', desde: 0.35, hasta: 0.78 },
      { id: 'cine', tipo: 'cine', desde: 0.81, hasta: 1.4, params: { alto: 0.3 } },
      { id: 'barrido', tipo: 'barrido', desde: 1.41, hasta: 1.8 }
    ]
    const { proyecto, guardar } = proyectoConFundido(`efectos-transicion-${fps}`)
    guardar({ efectos })
    const r = unirConImagenes(proyecto, '720p', ['--fps', String(fps)])
    assert.equal(r.estado, 0, r.salida)
    assert.ok(Math.abs(medir(r.mp4).cuadros - 2.6 * fps) <= 1)
    // Cada cuadro de 0,35 a 1,8 s, y uno sin efectos para saber cómo deja el fondo el clip en el MP4.
    const ns = Array.from({ length: Math.floor(1.45 * fps) }, (_, k) => Math.ceil(0.35 * fps) + k)
    const cuadros = lumas(r.mp4, [...ns, Math.round(2.2 * fps)])
    const fondo = lumaDelFondo(cuadros.get(Math.round(2.2 * fps)) as Cuadro)
    let lejos = { media: 0, peor: 0 }
    for (const n of ns) {
      const ef = efectos.find((e) => n / fps >= e.desde - 1e-4 && n / fps < e.hasta - 1e-4)
      // Entre dos efectos, el video solo.
      const c = cuadros.get(n) as Cuadro
      const d = ef ? lejosDelEfecto(c, fondo, ef, n, fps) : { media: Math.abs(c.y[0] - fondo), peor: 0 }
      assert.ok(d.media <= 1.5 && d.peor <= 7, `cuadro ${n}: ${d.media} de media, ${d.peor} el 0,1 % peor`)
      lejos = { media: Math.max(lejos.media, d.media), peor: Math.max(lejos.peor, d.peor) }
    }
    t.diagnostic(`${ns.length} cuadros: ${lejos.media.toFixed(2)} de media y ${lejos.peor} el 0,1 % peor, como mucho`)
  })

test('un efecto solo rehace los tramos que toca, y sus máscaras no quedan ni en el proyecto ni en la carpeta temporal', {
  skip: !hay
}, () => {
  const { proyecto, guardar } = proyectoConFundido('efectos-tramos')
  const temporal = join(carpeta, 'temporal')
  mkdirSync(temporal)
  const exporta = (...extra: string[]) => {
    const r = unirConImagenes(proyecto, '720p', extra, { TMPDIR: temporal, TEMP: temporal, TMP: temporal })
    assert.deepEqual(
      readdirSync(temporal).filter((f) => f.startsWith('hermit-efectos-')),
      [],
      'la carpeta de las máscaras se borra'
    )
    const suyos = readdirSync(proyecto, { recursive: true, encoding: 'utf8' })
    assert.deepEqual(
      suyos.filter((f) => f.endsWith('.mkv')),
      [],
      'ninguna máscara en el proyecto'
    )
    return r
  }
  const bien = () => {
    const r = exporta()
    assert.equal(r.estado, 0, r.salida)
    return r.salida
  }
  const hechos = (salida: string) => [...salida.matchAll(/^Tramo (\d) de \d.*: se hace/gm)].map((x) => Number(x[1]))
  guardar({})
  assert.deepEqual(hechos(bien()), [1, 2, 3])
  const sin = grafos(proyecto)
  // Una lista vacía es como ninguna.
  guardar({ efectos: [] })
  assert.deepEqual(hechos(bien()), [])
  assert.deepEqual(grafos(proyecto), sin)

  // El barrido cruza la unión de 1 s: toca los dos primeros tramos.
  const barrido: EfectoEncima = { id: 'b', tipo: 'barrido', desde: 0.7, hasta: 1.3 }
  guardar({ efectos: [barrido] })
  const con = bien()
  assert.deepEqual(hechos(con), [1, 2])
  assert.match(con, /HERMIT_ETAPA: Efectos/)
  assert.match(bien(), /Nada cambió desde el último export/)
  // Con otro cambio, los tramos con el efecto se reutilizan sin volver a dibujar su máscara.
  guardar({ efectos: [barrido, { id: 'c', tipo: 'cine', desde: 2, hasta: 2.5 }] })
  assert.deepEqual(hechos(bien()), [3])
  guardar({ efectos: [barrido] })
  const reusa = bien()
  assert.deepEqual(hechos(reusa), [3])
  assert.doesNotMatch(reusa, /HERMIT_ETAPA: Efectos/)
  guardar({ efectos: [{ ...barrido, params: { color: '#ff0000' } }] })
  assert.deepEqual(hechos(bien()), [1, 2])

  // Un export que falla con las máscaras ya dibujadas (con una tasa, la portada es un tramo más) también las borra, y el MP4 de antes sigue.
  const antes = sha(join(proyecto, 'out', 'prueba-v.mp4'))
  writeFileSync(join(proyecto, 'portada.png'), 'no es una imagen')
  guardar({ efectos: [{ ...barrido, params: { color: '#00ff00' } }] })
  const roto = exporta('--bitrate', 'alta')
  assert.notEqual(roto.estado, 0, roto.salida)
  assert.match(roto.salida, /HERMIT_ETAPA: Efectos/)
  assert.equal(sha(join(proyecto, 'out', 'prueba-v.mp4')), antes)
})
