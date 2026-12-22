import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { rutaPython } from './medios.ts'

/*
 * «Exportar MP4» sin cambios reutiliza el MP4 de la vez anterior (Spec 21.C): `unir.py` guarda en
 * `revision/exportar.clave` la clave de todo lo que lo define y, si la de ahora es la misma y el MP4 sigue ahí sin
 * tocar, no hace nada. Aquí corre el `unir.py` de verdad, copiado con su capa de subtítulos a una app de prueba, sobre
 * dos clips de un segundo en modo `--post` (sin Whisper ni master de audio), y se mira si el MP4 se reescribe. Sin
 * FFmpeg ni Python, se salta. Sin red: la capa no se dibuja (no hay textos), solo entra su clave.
 */

const VIDEO_BASE = join(import.meta.dirname, '..', 'skills', 'video-base')
const python = rutaPython()
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(python, ['--version']).error
let carpeta = ''
let proyecto = ''
let unir = ''
let overlays = ''

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}

/** Un clip vertical de un segundo con un tono; `tono` cambia lo que se ve y lo que suena. */
const clip = (nombre: string, tono: number) =>
  ffmpeg(
    ...['-f', 'lavfi', '-i', `testsrc2=size=360x640:rate=30:duration=1,hue=h=${tono}`],
    ...['-f', 'lavfi', '-i', `sine=f=${tono + 300}:d=1`],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
    join(proyecto, 'clips', `${nombre}.mp4`)
  )

const recortes = (doc: object) => writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify(doc, null, 1))
const salida = () => join(proyecto, 'out', 'prueba.mp4')

/** Exporta como el Editor en modo post (el preset va en `extra`) y dice si reutilizó el MP4. */
function exportar(...extra: string[]): { reutilizo: boolean; mtime: number; salida: string } {
  return exportarCon(process.env, ...extra)
}

function exportarCon(
  env: NodeJS.ProcessEnv,
  ...extra: string[]
): { reutilizo: boolean; mtime: number; salida: string } {
  const r = spawnSync(
    python,
    [
      ...['-B', '-X', 'utf8', unir, 'prueba', '--estilo', 'prueba', '--en', proyecto, '--formato', 'vertical'],
      ...['--resolucion', '720p', ...extra],
      ...['--post', '--fuentes', join(proyecto, 'fuentes.json'), '--salida', salida()]
    ],
    { encoding: 'utf8', env }
  )
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  return {
    reutilizo: r.stdout.includes('HERMIT_ETAPA: Sin cambios|'),
    mtime: statSync(salida()).mtimeMs,
    salida: r.stdout
  }
}

before(() => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-unir-cache-'))
  // La app de prueba: los scripts de video-base y el código de su capa (sin dependencias: no se dibuja).
  const base = join(carpeta, 'app', 'skills', 'video-base')
  cpSync(join(VIDEO_BASE, 'scripts'), join(base, 'scripts'), {
    recursive: true,
    filter: (f) => !f.includes('__pycache__')
  })
  overlays = join(base, 'overlays')
  for (const n of ['src', 'render.mjs', 'clave.mjs', 'package.json', 'remotion.config.ts'])
    cpSync(join(VIDEO_BASE, 'overlays', n), join(overlays, n), { recursive: true })
  unir = join(base, 'scripts', 'unir.py')
  proyecto = join(carpeta, 'trabajo', 'proyecto')
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  clip('esc-01', 0)
  clip('esc-02', 120)
  writeFileSync(
    join(proyecto, 'fuentes.json'),
    JSON.stringify(['esc-01', 'esc-02'].map((id) => ({ id, ruta: join(proyecto, 'clips', `${id}.mp4`) })))
  )
  recortes({ version: 2, clips: {}, formato: 'vertical' })
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

test('sin cambios se reutiliza el MP4; cada cambio lo rehace y luego se reutiliza el nuevo', { skip: !hay }, () => {
  let antes = exportar()
  assert.equal(antes.reutilizo, false, 'el primero se exporta')

  const cambiaYSeReutiliza = (que: string, cambio: () => void, ...extra: string[]) => {
    cambio()
    const despues = exportar(...extra)
    assert.equal(despues.reutilizo, false, `${que}: se exporta de nuevo`)
    assert.notEqual(despues.mtime, antes.mtime, `${que}: el MP4 se reescribe`)
    const otra = exportar(...extra)
    assert.equal(otra.reutilizo, true, `${que}: la vez siguiente, sin cambios, se reutiliza`)
    assert.equal(otra.mtime, despues.mtime, `${que}: y no se toca`)
    antes = despues
  }

  const igual = exportar()
  assert.equal(igual.reutilizo, true, 'sin cambios se reutiliza')
  assert.equal(igual.mtime, antes.mtime, 'sin cambios el MP4 no se toca')

  cambiaYSeReutiliza('un recorte', () =>
    recortes({ version: 2, clips: { 'esc-01': { desde: 0.3 } }, formato: 'vertical' })
  )
  cambiaYSeReutiliza('un clip', () => clip('esc-02', 240))
  cambiaYSeReutiliza('un campo del preset', () => {}, '--fps', '24')
  cambiaYSeReutiliza(
    'el código de la capa de subtítulos',
    () => appendFileSync(join(overlays, 'src', 'Video.tsx'), '\n// otro cuadro\n'),
    '--fps',
    '24'
  )
  cambiaYSeReutiliza(
    'el estilo de los subtítulos',
    () =>
      recortes({
        version: 2,
        clips: { 'esc-01': { desde: 0.3 } },
        formato: 'vertical',
        subEstilo: { color: '#7FDBFF' }
      }),
    '--fps',
    '24'
  )
})

test('--sin-cache exporta de nuevo aunque nada cambió', { skip: !hay }, () => {
  const antes = exportar('--fps', '24')
  const limpio = exportar('--fps', '24', '--sin-cache')
  assert.equal(limpio.reutilizo, false)
  assert.notEqual(limpio.mtime, antes.mtime)
  assert.equal(exportar('--fps', '24').reutilizo, true, 'y deja su clave para la vez siguiente')
})

test('si el encoder de hardware medido no abre aquí, se codifica por software', { skip: !hay }, () => {
  // Un `equipo.json` (junto a los modelos, en APPDATA) con un encoder que este sistema no tiene: VideoToolbox fuera
  // de Mac, Media Foundation en Mac. Cambia la clave (otro encoder) y el export sale igual, con libx264.
  const appdata = join(carpeta, 'appdata')
  mkdirSync(join(appdata, 'youtube'), { recursive: true })
  const ajeno = process.platform === 'darwin' ? 'h264_mf' : 'h264_videotoolbox'
  writeFileSync(join(appdata, 'youtube', 'equipo.json'), JSON.stringify({ encode: { nombre: ajeno } }))
  const r = exportarCon({ ...process.env, APPDATA: appdata }, '--fps', '24')
  assert.equal(r.reutilizo, false, 'otro encoder es otra clave')
  assert.match(r.salida, new RegExp(`El encoder ${ajeno} no abre`))
  const codec = spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', salida()],
    { encoding: 'utf8' }
  )
  assert.equal(codec.stdout.trim(), 'h264')
})

test('cambiar solo la portada rehace el MP4', { skip: !hay }, () => {
  // `portada.png` va de primer cuadro (`portada.mjs`, al final de `unir.py`): ponerla o cambiarla es otro MP4.
  const portada = join(proyecto, 'portada.png')
  const pintar = (color: string) =>
    ffmpeg('-f', 'lavfi', '-i', `color=c=${color}:s=720x1280`, '-frames:v', '1', portada)
  let antes = exportar('--fps', '24')
  for (const color of ['red', 'blue']) {
    pintar(color)
    const despues = exportar('--fps', '24')
    assert.equal(despues.reutilizo, false, `portada ${color}: se exporta de nuevo`)
    assert.notEqual(despues.mtime, antes.mtime)
    assert.equal(exportar('--fps', '24').reutilizo, true, `portada ${color}: luego se reutiliza`)
    antes = despues
  }
  rmSync(portada)
  assert.equal(exportar('--fps', '24').reutilizo, false, 'quitarla también')
})

test('cambiar solo una línea de voz TTS rehace el MP4', { skip: !hay }, () => {
  // Fuera de `--post`: las escenas con `voces/esc-NN.json` suenan con su voz TTS (`voz_tts.py`). Los WAV se dejan
  // hechos donde los busca (`revision/voz`, nombrados por voz y texto), así no se pide nada a la API de voz, y como
  // todas las escenas tienen voz tampoco corre Whisper. Sin subtítulos: la capa no se dibuja.
  const voz = join(carpeta, 'trabajo', 'voz')
  mkdirSync(join(voz, 'clips'), { recursive: true })
  mkdirSync(join(voz, 'voces'), { recursive: true })
  mkdirSync(join(voz, 'revision', 'voz'), { recursive: true })
  cpSync(join(proyecto, 'clips', 'esc-01.mp4'), join(voz, 'clips', 'esc-01.mp4'))
  writeFileSync(join(voz, 'voces', 'personajes.json'), JSON.stringify({ Ana: 'Kore' }))
  writeFileSync(join(voz, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, formato: 'vertical' }))
  const linea = (texto: string, tono: number) => {
    const donde = spawnSync(
      python,
      [
        '-B',
        '-c',
        'import sys; from pathlib import Path; sys.path.insert(0, sys.argv[1]); from voz_tts import _wav_para;' +
          ' print(_wav_para(Path(sys.argv[2]), "esc-01", "Kore", sys.argv[3]))',
        join(unir, '..'),
        join(voz, 'revision', 'voz'),
        texto
      ],
      { encoding: 'utf8' }
    )
    assert.equal(donde.status, 0, donde.stderr)
    ffmpeg('-f', 'lavfi', '-i', `sine=f=${tono}:d=0.4`, donde.stdout.trim())
    writeFileSync(join(voz, 'voces', 'esc-01.json'), JSON.stringify([{ quien: 'Ana', texto }]))
  }
  const exportarVoz = () => {
    const r = spawnSync(
      python,
      [
        ...['-B', '-X', 'utf8', unir, 'voz', '--estilo', 'prueba', '--en', voz, '--formato', 'vertical'],
        ...['--resolucion', '720p', '--sin-subtitulos', '--salida', join(voz, 'out', 'voz.mp4')]
      ],
      { encoding: 'utf8', env: { ...process.env, HERMIT_URL: 'http://127.0.0.1:9' } }
    )
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
    return { reutilizo: r.stdout.includes('HERMIT_ETAPA: Sin cambios|'), voz: r.stdout.includes('voz TTS') }
  }
  linea('Hola', 440)
  const primero = exportarVoz()
  assert.equal(primero.reutilizo, false)
  assert.equal(primero.voz, true, 'la escena suena con su voz TTS')
  assert.equal(exportarVoz().reutilizo, true, 'sin cambios se reutiliza')
  linea('Adiós', 660)
  assert.equal(exportarVoz().reutilizo, false, 'otra línea: se exporta de nuevo')
  assert.equal(exportarVoz().reutilizo, true, 'y luego se reutiliza')
})

/*
 * El export por tramos (Spec 21.D): cada tramo del video (una pieza, desde que acaba su fundido de entrada hasta que
 * acaba el de salida) se codifica solo y se guarda en `revision/cache/` con la clave de lo que lo define; el audio, igual.
 * Un cambio rehace solo los tramos que toca, y el MP4 es siempre el de un export limpio (`--sin-cache`), byte a byte.
 */

/** Un proyecto de `n` clips de un segundo, cada uno con su imagen y su tono, en `trabajo/<nombre>`. */
function proyectoDe(nombre: string, n: number): string {
  const dir = join(carpeta, 'trabajo', nombre)
  mkdirSync(join(dir, 'clips'), { recursive: true })
  const ids = Array.from({ length: n }, (_, i) => `esc-${String(i + 1).padStart(2, '0')}`)
  for (const [i, id] of ids.entries())
    ffmpeg(
      ...['-f', 'lavfi', '-i', `testsrc2=size=360x640:rate=30:duration=1,hue=h=${i * 70}`],
      ...['-f', 'lavfi', '-i', `sine=f=${300 + i * 80}:d=1`],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
      join(dir, 'clips', `${id}.mp4`)
    )
  writeFileSync(
    join(dir, 'fuentes.json'),
    JSON.stringify(ids.map((id) => ({ id, ruta: join(dir, 'clips', `${id}.mp4`) })))
  )
  return dir
}

type Tramos = { hechos: number[]; motivos: string[]; audio?: string; total: number; mp4: string; cache: string[] }

/**
 * Exporta el proyecto con este `recortes.json` (en modo post, sin capa) y dice qué tramos se hicieron (contados desde 1),
 * cuántos hay, el MD5 del MP4 y lo que queda en la caché. Sin la clave del export entero (21.C), para que cuente la de
 * cada tramo.
 */
function porTramos(dir: string, clips: Record<string, object>, ...extra: string[]): Tramos {
  writeFileSync(join(dir, 'recortes.json'), JSON.stringify({ version: 2, clips, formato: 'vertical' }))
  rmSync(join(dir, 'revision', 'exportar.clave'), { force: true })
  const mp4 = join(dir, 'out', 'video.mp4')
  const r = spawnSync(
    python,
    [
      ...['-B', '-X', 'utf8', unir, 'video', '--estilo', 'prueba', '--en', dir, '--formato', 'vertical'],
      ...['--resolucion', '720p', '--post', '--fuentes', join(dir, 'fuentes.json'), '--salida', mp4, ...extra]
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  const total = /\|\d+ de (\d+) tramos/.exec(r.stdout)
  assert.ok(total, `sin la etapa de los tramos:\n${r.stdout}`)
  return {
    hechos: [...r.stdout.matchAll(/^Tramo (\d+) de \d+/gm)].map((m) => Number(m[1])),
    // Por qué se hizo cada uno: qué partes de la clave cambiaron desde el tramo de ese lugar (sin rutas).
    motivos: [...r.stdout.matchAll(/^Tramo \d+ de \d+ \(cuadros \d+-\d+\): se hace; (.+)$/gm)].map((m) => m[1]),
    audio: /^Audio: se hace; (.+)$/m.exec(r.stdout)?.[1],
    total: Number(total[1]),
    mp4: createHash('md5').update(readFileSync(mp4)).digest('hex'),
    cache: readdirSync(join(dir, 'revision', 'cache')).sort()
  }
}

/** El MP4 de un export limpio de lo mismo: el que debe dar el export con caché. */
const limpio = (dir: string, clips: Record<string, object>) => porTramos(dir, clips, '--sin-cache').mp4

test('cambiar una pieza rehace solo su tramo', { skip: !hay }, () => {
  const dir = proyectoDe('una-pieza', 4)
  const antes = porTramos(dir, {})
  assert.deepEqual(antes.hechos, [1, 2, 3, 4], 'el primero hace todos')
  assert.deepEqual(antes.motivos, ['nuevo', 'nuevo', 'nuevo', 'nuevo'])
  assert.deepEqual(porTramos(dir, {}).hechos, [], 'sin cambios no rehace ninguno')
  // El color de la segunda: sin transiciones, solo su tramo.
  const color = { 'esc-02': { color: { brillo: 0.2 } } }
  const despues = porTramos(dir, color)
  assert.deepEqual(despues.hechos, [2])
  // Dice qué parte de la clave cambió, y solo eso: si un tramo se rehace sin razón, se ve cuál.
  assert.deepEqual(despues.motivos, ['cambió: grafo'])
  assert.equal(despues.audio, undefined, 'el audio no cambió')
  assert.equal(despues.mp4, limpio(dir, color), 'el MP4 es el de un export limpio')
  // Un recorte de la segunda corre las de después, que no cambian: tampoco se rehacen.
  const recorte = { 'esc-02': { desde: 0.4 } }
  const recortado = porTramos(dir, recorte)
  assert.deepEqual(recortado.hechos, [2])
  assert.deepEqual(recortado.motivos, ['cambió: grafo, cuadros'])
  assert.equal(recortado.audio, 'cambió: grafo')
  assert.equal(porTramos(dir, recorte).mp4, limpio(dir, recorte))
})

test('cambiar una transición rehace los tramos de sus dos lados', { skip: !hay }, () => {
  const dir = proyectoDe('transicion', 4)
  const con = (dur: number) => ({ 'esc-02': { transicion: 'fade', transicionDur: dur } })
  assert.equal(porTramos(dir, con(0.3)).hechos.length, 4)
  // Más larga: el fundido entre la 2 y la 3 cambia, y con él el final de la 2 y el principio de la 3. La 1 no, y la 4
  // solo se corre: se reutilizan.
  const despues = porTramos(dir, con(0.5))
  assert.deepEqual(despues.hechos, [2, 3])
  assert.equal(despues.mp4, limpio(dir, con(0.5)))
  // Otro tipo, misma duración: solo el tramo del fundido (la 2 acaba en él).
  const tipo = { 'esc-02': { transicion: 'dissolve', transicionDur: 0.5 } }
  assert.deepEqual(porTramos(dir, tipo).hechos, [2])
  assert.equal(porTramos(dir, tipo).mp4, limpio(dir, tipo))
})

test('la caché solo guarda lo del último export', { skip: !hay }, () => {
  const dir = proyectoDe('limpia', 3)
  const primero = porTramos(dir, {})
  const otro = porTramos(dir, { 'esc-03': { color: { contraste: 1.3 } } })
  // Tres tramos, el audio y el índice; lo que oyó Whisper no está en modo post.
  const archivos = otro.cache.filter((f) => f !== 'indice.json')
  assert.equal(archivos.filter((f) => f.endsWith('.mp4')).length, 3, otro.cache.join(', '))
  assert.equal(archivos.filter((f) => f.endsWith('.m4a')).length, 1, otro.cache.join(', '))
  assert.equal(archivos.length, 4, `nada más: ${otro.cache.join(', ')}`)
  const viejo = primero.cache.find((f) => !otro.cache.includes(f))
  assert.ok(viejo, 'el tramo de antes del cambio')
  assert.ok(!otro.cache.includes(viejo), 'se borró')
  // `--sin-cache` la rehace entera y deja lo mismo.
  const sin = porTramos(dir, { 'esc-03': { color: { contraste: 1.3 } } }, '--sin-cache')
  assert.deepEqual(sin.hechos, [1, 2, 3])
  assert.deepEqual(sin.cache, otro.cache)
  assert.equal(sin.mp4, otro.mp4)
})

test('un tramo dañado o que falta en la caché se rehace', { skip: !hay }, () => {
  const dir = proyectoDe('danado', 3)
  const bien = porTramos(dir, {})
  const cache = join(dir, 'revision', 'cache')
  const tramos = bien.cache.filter((f) => f.endsWith('.mp4'))
  // Un byte cambiado en medio, sin cambiar el tamaño.
  const danado = join(cache, tramos[0])
  const datos = readFileSync(danado)
  datos[Math.floor(datos.length / 2)] ^= 0xff
  writeFileSync(danado, datos)
  const tras = porTramos(dir, {})
  assert.equal(tras.hechos.length, 1, 'se rehace el dañado')
  assert.deepEqual(tras.motivos, ['el de la caché estaba dañado o faltaba'])
  assert.equal(tras.mp4, bien.mp4, 'y el MP4 es el de antes')
  // Uno que falta, y el audio.
  rmSync(join(cache, tramos[1]))
  rmSync(join(cache, bien.cache.find((f) => f.endsWith('.m4a')) ?? ''))
  const falta = porTramos(dir, {})
  assert.equal(falta.hechos.length, 1)
  assert.equal(falta.mp4, bien.mp4)
  // Sin índice no se puede saber si un archivo está entero: se rehace todo.
  writeFileSync(join(cache, 'indice.json'), '{no es json')
  const sinIndice = porTramos(dir, {})
  assert.deepEqual(sinIndice.hechos, [1, 2, 3])
  assert.equal(sinIndice.mp4, bien.mp4)
})

test('un cambio solo de la capa rehace los tramos que toca y nada más', { skip: !hay }, () => {
  // Tres clips sin transiciones y una capa de subtítulos de 3,2 s (QuickTime Animation con alfa, como la de Remotion) con
  // un recuadro de 0,2 a 0,6 s. Cambiarle el color al recuadro toca solo el primer tramo: los otros dos se reutilizan, y
  // el video es el mismo que hecho de cero. Llama a `hacer_video` de `unir.py` directamente: la capa de verdad la dibuja
  // Remotion, que aquí no está.
  const dir = proyectoDe('capa', 3)
  // `geq` y no `drawbox`, que en ARGB pinta el color pero deja el alfa en 0 (el recuadro no se vería). Fuera del recuadro,
  // todo en 0: como en la de Remotion, lo transparente no lleva color.
  const recuadro = 'between(X,100,600)*between(Y,900,1050)*between(T,0.2,0.6)'
  const capa = (rojo: number, azul: number) =>
    ffmpeg(
      ...['-y', '-f', 'lavfi', '-i', 'color=c=black:s=720x1280:r=30:d=3.2,format=rgba'],
      ...['-vf', `geq=r='${rojo}*${recuadro}':g=0:b='${azul}*${recuadro}':a='204*${recuadro}'`],
      ...['-c:v', 'qtrle', '-pix_fmt', 'argb', join(dir, 'capa.mov')]
    )
  const codigo = [
    'import json, sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'from hermit import encoder_software',
    'd = Path(sys.argv[2])',
    'clips = sorted((d / "clips").glob("esc-*.mp4"))',
    'm = unir.unir(clips, [[(0.0, 1.0)]] * 3, None, 720, 1280, piezas_meta=[{}] * 3, limpiar_audio=False)',
    'cache = unir.Cache(d / sys.argv[3], sys.argv[4] == "1")',
    '_, codificar = unir.reparto(encoder_software(), 30)',
    'archivos, hechos, total = unir.hacer_video(m, d / "capa.mov", [], codificar, cache, d, 2)',
    'cache.escribir_indice()',
    'print(json.dumps({"hechos": hechos, "total": total, "tramos": [unir._sha256(a) for a in archivos]}))'
  ].join('\n')
  const video = (cache: string, sinCache = false) => {
    const r = spawnSync(
      python,
      ['-B', '-X', 'utf8', '-c', codigo, join(unir, '..'), dir, cache, sinCache ? '1' : '0'],
      { encoding: 'utf8', cwd: dir }
    )
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
    const datos = JSON.parse(r.stdout.trim().split('\n').at(-1) ?? '{}') as { hechos: number; tramos: string[] }
    const motivos = [...r.stdout.matchAll(/^Tramo (\d+) de \d+ .*: se hace; (.+)$/gm)].map((m) => `${m[1]}: ${m[2]}`)
    return { ...datos, motivos }
  }
  capa(255, 0)
  const antes = video('cache')
  assert.equal(antes.hechos, 3)
  assert.equal(video('cache').hechos, 0, 'la misma capa: nada')
  capa(0, 255)
  const despues = video('cache')
  assert.equal(despues.hechos, 1, 'otro color en el primer segundo: solo el primer tramo')
  assert.deepEqual(despues.motivos, ['1: cambió: capa'])
  assert.notEqual(despues.tramos[0], antes.tramos[0])
  assert.deepEqual(despues.tramos.slice(1), antes.tramos.slice(1))
  assert.deepEqual(video('otra', true).tramos, despues.tramos, 'lo mismo que de cero')
})
