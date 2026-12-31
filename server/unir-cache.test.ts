import assert from 'node:assert/strict'
import { type SpawnSyncReturns, spawnSync } from 'node:child_process'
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
import { delimiter, join } from 'node:path'
import { after, before, test } from 'node:test'
import { pathToFileURL } from 'node:url'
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
  // `drawbox` con `replace`, que también escribe el alfa. Fuera del recuadro, todo en 0: como en la de Remotion, lo
  // transparente no lleva color. Son los mismos cuadros que daba `geq`, que hace la cuenta píxel a píxel y tardaba 25 veces más.
  const capa = (rojo: number, azul: number) => {
    const color = `0x${[rojo, 0, azul].map((c) => c.toString(16).padStart(2, '0')).join('')}`
    ffmpeg(
      ...['-y', '-f', 'lavfi', '-i', 'color=c=black@0:s=720x1280:r=30:d=3.2,format=rgba'],
      ...['-vf', `drawbox=x=100:y=900:w=501:h=151:t=fill:replace=1:c=${color}@0.8:enable='between(t,0.2,0.6)'`],
      ...['-c:v', 'qtrle', '-pix_fmt', 'argb', join(dir, 'capa.mov')]
    )
  }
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

/*
 * El encoder de hardware en todo el export (Spec 21.E). Aquí no hay GPU: un «FFmpeg de hardware» de mentira corre
 * `unir.py` con `subprocess.Popen` envuelto, apunta los argumentos de cada programa que lanza y, donde va un encoder de
 * hardware, codifica con libx264 en su lugar. Así se ven los argumentos de verdad de cada codificación sin una GPU.
 *
 * Cada programa se apunta en su propio archivo (`<pid>-<n>.json` en la carpeta `HERMIT_REGISTRO`), no en uno que todos
 * alarguen: el export lanza desde varios hilos a la vez, y en Windows añadir al mismo archivo es ir al final y escribir,
 * en dos pasos, así que dos hilos escribían en el mismo sitio y uno se perdía (#279).
 */

const DRIVER = [
  'import itertools, json, os, runpy, subprocess, sys',
  'REGISTRO = os.environ["HERMIT_REGISTRO"]',
  '# El n-ésimo tramo por hardware falla (0: ninguno), como una GPU que se queda sin sesiones a mitad.',
  'FALLA = int(os.environ.get("HERMIT_FALLA_EN", "0"))',
  'PROPIAS = {"-rc", "-cq", "-preset", "-global_quality", "-q:v", "-rate_control", "-quality"}',
  'HARDWARE = ("_nvenc", "_qsv", "_videotoolbox", "_mf")',
  'tramos = [0]',
  '# Un número por programa: `next` de un `count` no lo reparte dos veces aunque lo pidan dos hilos a la vez.',
  'numeros = itertools.count()',
  'Original = subprocess.Popen',
  'class Popen(Original):',
  '    def __init__(self, args, *a, **k):',
  '        if isinstance(args, (list, tuple)):',
  '            args = [str(x) for x in args]',
  '            nombre = f"{os.getpid()}-{next(numeros):06d}.json"',
  '            with open(os.path.join(REGISTRO, nombre), "x", encoding="utf-8") as f:',
  '                f.write(json.dumps(args))',
  '            if os.path.basename(args[0]).startswith("ffmpeg") and "-c:v" in args:',
  '                i = args.index("-c:v")',
  '                enc = args[i + 1]',
  '                if enc.endswith(HARDWARE):',
  '                    if "pipe:0" in args:',
  '                        tramos[0] += 1',
  '                    if "pipe:0" in args and tramos[0] == FALLA:',
  '                        args = [*args[:i], "-c:v", "no-existe", *args[i + 2:]]',
  '                    else:',
  '                        resto, j, limpio = args[i + 2:], 0, []',
  '                        while j < len(resto):',
  '                            if resto[j] in PROPIAS:',
  '                                j += 2',
  '                                continue',
  '                            limpio.append(resto[j])',
  '                            j += 1',
  '                        sw = "libx265" if enc.startswith("hevc") else "libx264"',
  '                        args = [*args[:i], "-c:v", sw, "-preset", "ultrafast", *limpio]',
  '        super().__init__(args, *a, **k)',
  'subprocess.Popen = Popen',
  'sys.argv = sys.argv[1:]',
  'runpy.run_path(sys.argv[0], run_name="__main__")',
  ''
].join('\n')

/** Un APPDATA cuyo `equipo.json` dice que este encoder de hardware ganó la medida (`encoder_medido` de `hermit.py`). */
function equipoCon(nombre: string): string {
  const appdata = join(carpeta, `appdata-${nombre}`)
  mkdirSync(join(appdata, 'youtube'), { recursive: true })
  writeFileSync(join(appdata, 'youtube', 'equipo.json'), JSON.stringify({ encode: { nombre } }))
  return appdata
}

/**
 * Corre `args` (un script de Python y los suyos) con el FFmpeg de mentira, con lo que apunta en `dir`, y devuelve lo que
 * dio y los argumentos de cada programa que lanzó.
 */
function conDriver(
  dir: string,
  args: string[],
  env: Record<string, string> = {}
): { r: SpawnSyncReturns<string>; llamadas: string[][] } {
  const driver = join(carpeta, 'hardware.py')
  writeFileSync(driver, DRIVER)
  const registro = join(dir, 'llamadas')
  rmSync(registro, { recursive: true, force: true })
  mkdirSync(registro)
  const r = spawnSync(python, ['-B', '-X', 'utf8', driver, ...args], {
    encoding: 'utf8',
    env: { ...process.env, HERMIT_REGISTRO: registro, ...env }
  })
  // En el orden en que se lanzaron: el nombre lleva el número de cada uno, con ceros delante.
  const llamadas = readdirSync(registro)
    .sort()
    .map((n) => JSON.parse(readFileSync(join(registro, n), 'utf8')) as string[])
  return { r, llamadas }
}

// El export lanza programas desde varios hilos a la vez (el audio va junto a los tramos del video). En Windows, varios
// que añaden al mismo archivo a la vez pueden pisarse y perder una línea (#279): el FFmpeg de mentira no pierde ninguna.
test('el FFmpeg de mentira apunta cada programa aunque 20 hilos los lancen a la vez', { skip: !hay }, () => {
  const dir = join(carpeta, 'hilos')
  mkdirSync(dir, { recursive: true })
  const script = join(dir, 'hilos.py')
  writeFileSync(
    script,
    [
      'import subprocess, threading',
      'def lanzar(h):',
      '    for i in range(50):',
      '        try:',
      '            subprocess.Popen(["no-existe-279", str(h), str(i)])',
      '        except OSError:',
      '            pass',
      'hilos = [threading.Thread(target=lanzar, args=(h,)) for h in range(20)]',
      'for h in hilos:',
      '    h.start()',
      'for h in hilos:',
      '    h.join()',
      ''
    ].join('\n')
  )
  const { r, llamadas } = conDriver(dir, [script])
  assert.equal(r.status, 0, r.stderr)
  const vistas = new Set(llamadas.map((a) => a.slice(1).join(' ')))
  assert.equal(vistas.size, 20 * 50, `${20 * 50 - vistas.size} programas sin apuntar`)
})

type ConHardware = { stdout: string; llamadas: string[][]; mp4: string; hechos: number[]; motivos: string[] }

/** Exporta `dir` en modo post con el FFmpeg de hardware de mentira y el encoder `nombre` en `equipo.json`. */
function conHardware(
  dir: string,
  clips: Record<string, object>,
  nombre: string,
  falla = 0,
  ...extra: string[]
): ConHardware {
  writeFileSync(join(dir, 'recortes.json'), JSON.stringify({ version: 2, clips, formato: 'vertical' }))
  rmSync(join(dir, 'revision', 'exportar.clave'), { force: true })
  const mp4 = join(dir, 'out', 'video.mp4')
  const { r, llamadas } = conDriver(
    dir,
    [
      ...[unir, 'video', '--estilo', 'prueba', '--en', dir, '--formato', 'vertical'],
      ...['--resolucion', '720p', '--post', '--fuentes', join(dir, 'fuentes.json'), '--salida', mp4, ...extra]
    ],
    { APPDATA: equipoCon(nombre), HERMIT_FALLA_EN: String(falla) }
  )
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  return {
    stdout: r.stdout,
    llamadas,
    mp4: createHash('md5').update(readFileSync(mp4)).digest('hex'),
    hechos: [...r.stdout.matchAll(/^Tramo (\d+) de \d+/gm)].map((m) => Number(m[1])),
    motivos: [...r.stdout.matchAll(/^Tramo \d+ de \d+ \(cuadros \d+-\d+\): se hace; (.+)$/gm)].map((m) => m[1])
  }
}

/** Lo que `unir.py` deja por software a propósito, con su razón (`SOFTWARE_A_PROPOSITO`). */
function softwareAProposito(): Record<string, string> {
  const r = spawnSync(
    python,
    [
      '-B',
      '-c',
      'import json, sys; sys.path.insert(0, sys.argv[1]); import unir; print(json.dumps(unir.SOFTWARE_A_PROPOSITO))',
      join(unir, '..')
    ],
    { encoding: 'utf8', cwd: carpeta }
  )
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

/** Si una llamada a FFmpeg solo hace audio: sin `-c:v`, todo lo que entra es WAV o lo que sale es WAV. */
function soloAudio(args: string[]): boolean {
  const entradas = args.flatMap((a, i) => (args[i - 1] === '-i' ? [a] : []))
  return entradas.every((e) => /\.wav$/i.test(e)) || /\.wav$/i.test(args.at(-1) ?? '') || args.includes('-vn')
}

test('cada codificación del export usa encoder_video o lleva su razón para ir por software', {
  skip: !hay
}, () => {
  const razones = softwareAProposito()
  for (const [donde, razon] of Object.entries(razones))
    assert.ok(razon.trim().length > 20, `${donde}: sin una razón escrita`)
  // En el código: cada encoder escrito a mano en los scripts del export está en la lista, con su razón.
  const scripts = join(VIDEO_BASE, 'scripts')
  const archivos = {
    'unir.py': join(scripts, 'unir.py'),
    'subtitulos.py': join(scripts, 'subtitulos.py'),
    'portada.mjs': join(scripts, 'portada.mjs'),
    'overlays/render.mjs': join(VIDEO_BASE, 'overlays', 'render.mjs')
  }
  for (const [nombre, ruta] of Object.entries(archivos))
    for (const m of readFileSync(ruta, 'utf8').matchAll(/["'](?:-c:v|-vcodec|-codec:v)["'],\s*["']([\w-]+)["']/g))
      assert.ok(razones[`${nombre}: ${m[1]}`], `${nombre} codifica con ${m[1]} a mano y no dice por qué`)
  // En lo que corre: con un encoder de hardware medido, cada FFmpeg del export usa ese, copia o va en la lista.
  const dir = proyectoDe('auditoria', 3)
  ffmpeg('-f', 'lavfi', '-i', 'color=c=red:s=720x1280', '-frames:v', '1', join(dir, 'portada.png'))
  const r = conHardware(dir, { 'esc-02': { transicion: 'fade' } }, 'h264_nvenc')
  const ffmpegs = r.llamadas.filter((a) => /ffmpeg(\.exe)?$/.test(a[0]) && !a.includes('-version'))
  assert.ok(ffmpegs.length > 0)
  const codificaciones = new Map<string, number>()
  for (const args of ffmpegs) {
    const codecs = args.flatMap((a, i) => (['-c:v', '-vcodec', '-codec:v'].includes(args[i - 1] ?? '') ? [a] : []))
    if (!codecs.length && args[args.indexOf('-c') + 1] === 'copy') codecs.push('copy')
    if (!codecs.length) {
      assert.ok(soloAudio(args), `codifica video sin decir con qué (el de por defecto es software): ${args.join(' ')}`)
      continue
    }
    for (const c of codecs) {
      codificaciones.set(c, (codificaciones.get(c) ?? 0) + 1)
      assert.ok(
        c === 'h264_nvenc' || c === 'copy' || razones[`unir.py: ${c}`],
        `${c} por software sin razón: ${args.join(' ')}`
      )
    }
  }
  // Los tres tramos y la portada, con el encoder de hardware (más la prueba de que abre).
  assert.ok((codificaciones.get('h264_nvenc') ?? 0) >= 5, JSON.stringify([...codificaciones]))
  // La portada no hace que el video se codifique dos veces: va como un tramo más, sin `portada.mjs`.
  const nodes = r.llamadas.filter((a) => /node(\.exe)?$/.test(a[0]))
  assert.ok(!nodes.some((a) => a.some((x) => x.endsWith('portada.mjs'))), 'no se llama a portada.mjs')
  const sonda = (archivo: string) =>
    JSON.parse(
      spawnSync(
        'ffprobe',
        [
          ...['-v', 'error', '-select_streams', 'v:0', '-count_packets'],
          ...['-show_entries', 'stream=nb_read_packets:format_tags=comment', '-of', 'json', archivo]
        ],
        { encoding: 'utf8' }
      ).stdout
    ) as { streams: { nb_read_packets: string }[]; format: { tags?: { comment?: string } } }
  const conHw = sonda(join(dir, 'out', 'video.mp4'))
  assert.equal(conHw.format.tags?.comment, 'hermit-portada', 'lleva la marca de la portada')
  // Los mismos cuadros que por software, donde la pone `portada.mjs`: el video y la portada delante.
  porTramos(dir, { 'esc-02': { transicion: 'fade' } })
  const sinHw = sonda(join(dir, 'out', 'video.mp4'))
  assert.equal(sinHw.format.tags?.comment, 'hermit-portada')
  assert.equal(conHw.streams[0].nb_read_packets, sinHw.streams[0].nb_read_packets)
})

test('otro encoder cambia la clave de cada tramo, y nunca se juntan tramos de dos encoders', { skip: !hay }, () => {
  const dir = proyectoDe('encoders', 3)
  const software = porTramos(dir, {})
  assert.deepEqual(software.hechos, [1, 2, 3])
  // Con un encoder de hardware medido, cada tramo es otro: su clave lleva el encoder con sus argumentos.
  const nvenc = conHardware(dir, {}, 'h264_nvenc')
  assert.deepEqual(nvenc.hechos, [1, 2, 3])
  for (const m of nvenc.motivos) assert.match(m, /codificar/)
  // Otro color en el segundo clip, por software: los tres tramos de software otra vez en la caché.
  const color = { 'esc-02': { color: { brillo: 0.2 } } }
  const otro = porTramos(dir, color)
  // Lo mismo con el de hardware, que falla a mitad (en el segundo tramo que hace): lo hecho con hardware no se junta
  // con lo de software; el video entero va por software y sale el mismo MP4 que por software.
  const mitad = conHardware(dir, color, 'h264_nvenc', 2)
  assert.match(mitad.stdout, /El encoder h264_nvenc falló a mitad del video/)
  assert.equal(mitad.mp4, otro.mp4)
  const cache = join(dir, 'revision', 'cache')
  const indice = JSON.parse(readFileSync(join(cache, 'indice.json'), 'utf8')) as Record<
    string,
    { tipo?: string; partes?: Record<string, string> }
  >
  const codificar = new Set(
    Object.values(indice)
      .filter((d) => d.tipo === 'tramo')
      .map((d) => d.partes?.codificar)
  )
  assert.equal(codificar.size, 1, 'todos los tramos que quedan, del mismo encoder')
  // Y si aun así la caché diera tramos de dos encoders, no se juntan.
  const guarda = spawnSync(
    python,
    [
      '-B',
      '-c',
      [
        'import json, sys',
        'from pathlib import Path',
        'sys.path.insert(0, sys.argv[1])',
        'import unir',
        'c = unir.Cache(Path(sys.argv[2]), False)',
        'nombres = [n for n, d in c.indice.items() if d.get("tipo") == "tramo"]',
        'c.indice[nombres[0]]["partes"]["codificar"] = "otro"',
        'unir.un_encoder(c, [c.ruta(n) for n in nombres])'
      ].join('\n'),
      join(unir, '..'),
      cache
    ],
    { encoding: 'utf8', cwd: dir }
  )
  assert.notEqual(guarda.status, 0)
  assert.match(guarda.stderr, /dos encoders/)
})

test('los argumentos de cada encoder de hardware son los que acepta su FFmpeg', { skip: !hay }, (t) => {
  const r = spawnSync(
    python,
    [
      '-B',
      '-c',
      [
        'import json, sys',
        'sys.path.insert(0, sys.argv[1])',
        'import hermit',
        'out = []',
        'for nombre in hermit._ENCODERS:',
        '    hermit.encoder_medido = lambda n=nombre: n',
        '    for codec in ("h264", "hevc"):',
        '        for tasa in (None, ("12M", "15M", "24M"), ("3M", "4M", "6M")):',
        '            out.append({"medido": nombre, "codec": codec, "tasa": tasa,',
        '                        "args": hermit.encoder_video(18, codec, tasa)})',
        'print(json.dumps(out))'
      ].join('\n'),
      join(unir, '..')
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
  const casos = JSON.parse(r.stdout) as { medido: string; codec: string; tasa: string[] | null; args: string[] }[]
  assert.equal(casos.length, 4 * 2 * 3)
  const compilados = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout
  // Opciones de cualquier encoder de FFmpeg (no las lista `-h encoder=`).
  const GENERICAS = new Set(['b:v', 'maxrate', 'bufsize', 'pix_fmt', 'tag:v', 'global_quality', 'q:v'])
  for (const caso of casos) {
    const [, enc, ...resto] = caso.args
    assert.equal(caso.args[0], '-c:v')
    assert.ok(!enc.startsWith('lib'), `${caso.medido} ${caso.codec}: un encoder de hardware, no ${enc}`)
    assert.equal(enc.startsWith('hevc'), caso.codec === 'hevc', `${caso.medido} ${caso.codec}: ${enc}`)
    // Por tasa, la del preset; por calidad, sin tasa.
    if (caso.tasa)
      assert.deepEqual(resto.slice(resto.indexOf('-b:v'), resto.indexOf('-b:v') + 6), [
        '-b:v',
        caso.tasa[0],
        '-maxrate',
        caso.tasa[1],
        '-bufsize',
        caso.tasa[2]
      ])
    // Por calidad, ninguna tasa la topa: NVENC trae 2M por defecto, así que lleva `-b:v 0` para que mande `-cq`; Quick
    // Sync (ICQ), VideoToolbox (`-q:v`) y Media Foundation (`quality`) no usan tasa si no se les da.
    else if (enc.endsWith('_nvenc'))
      assert.equal(resto[resto.indexOf('-b:v') + 1], '0', `${enc} por calidad lleva -b:v 0 junto a -cq`)
    else assert.ok(!resto.some((x) => ['-b:v', '-maxrate', '-bufsize'].includes(x)), `${enc} por calidad no lleva tasa`)
    if (!new RegExp(`^ V\\S* ${enc} `, 'm').test(compilados)) {
      t.diagnostic(`${enc} no está en este FFmpeg: solo se revisa la forma de sus argumentos`)
      continue
    }
    const ayuda = spawnSync('ffmpeg', ['-hide_banner', '-h', `encoder=${enc}`], { encoding: 'utf8' }).stdout
    type Opcion = { min?: number; max?: number; valores: Set<string> }
    const opciones = new Map<string, Opcion>()
    let actual: Opcion | undefined
    for (const linea of ayuda.split('\n')) {
      const o = /^ {2}-(\S+)\s+<\w+>.*?(?:\(from (\S+) to (\S+)\))?/.exec(linea)
      if (o) {
        const num = (x?: string) => (x === undefined || !/^-?[\d.]+$/.test(x) ? undefined : Number(x))
        actual = { min: num(o[2]), max: num(o[3]), valores: new Set() }
        opciones.set(o[1], actual)
        continue
      }
      const v = /^ {5}(\S+)\s+/.exec(linea)
      if (v && actual) actual.valores.add(v[1])
    }
    const formatos = (/Supported pixel formats: (.+)/.exec(ayuda)?.[1] ?? '').trim().split(/\s+/)
    for (let i = 0; i < resto.length; i += 2) {
      const nombre = resto[i].slice(1)
      const valor = resto[i + 1]
      if (nombre === 'pix_fmt') assert.ok(formatos.includes(valor), `${enc} no acepta -pix_fmt ${valor} (${formatos})`)
      if (GENERICAS.has(nombre)) continue
      const op = opciones.get(nombre)
      assert.ok(op, `${enc} no tiene la opción -${nombre}`)
      if (op.valores.size && !/^-?[\d.]+$/.test(valor))
        assert.ok(op.valores.has(valor), `${enc} -${nombre} ${valor}: no es uno de ${[...op.valores]}`)
      else if (op.min !== undefined && op.max !== undefined)
        assert.ok(Number(valor) >= op.min && Number(valor) <= op.max, `${enc} -${nombre} ${valor} fuera de rango`)
    }
  }
})

/** El códec, su etiqueta, los cuadros y la marca de portada de un MP4, y si se decodifica sin errores. */
function videoDe(archivo: string) {
  const r = spawnSync(
    'ffprobe',
    [
      ...['-v', 'error', '-select_streams', 'v:0', '-count_packets'],
      ...['-show_entries', 'stream=codec_name,codec_tag_string,nb_read_packets:format_tags=comment', '-of', 'json'],
      archivo
    ],
    { encoding: 'utf8' }
  )
  const j = JSON.parse(r.stdout) as {
    streams: { codec_name: string; codec_tag_string: string; nb_read_packets: string }[]
    format: { tags?: { comment?: string } }
  }
  const errores = spawnSync('ffmpeg', ['-v', 'error', '-i', archivo, '-f', 'null', '-'], { encoding: 'utf8' }).stderr
  return {
    codec: j.streams[0].codec_name,
    etiqueta: j.streams[0].codec_tag_string,
    cuadros: Number(j.streams[0].nb_read_packets),
    marca: j.format.tags?.comment,
    errores: errores.trim()
  }
}

/** La huella de cada imagen del video, ya decodificada: iguales si nadie lo volvió a comprimir. */
function imagenesDe(archivo: string) {
  const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', archivo, '-map', '0:v', '-f', 'framemd5', '-'], {
    encoding: 'utf8'
  })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split(',').at(-1)?.trim())
}

test('con HEVC («Liviano») o una tasa, la portada no cambia el códec ni los ajustes del video', { skip: !hay }, () => {
  const portada = join(proyecto, 'portada.png')
  ffmpeg('-f', 'lavfi', '-i', 'color=c=orange:s=720x1280', '-frames:v', '1', portada)
  try {
    // El export de unir.py en HEVC por software, con portada: sigue en HEVC (hvc1) y la portada es un cuadro más.
    exportar('--codec', 'hevc', '--sin-cache')
    const hevc = videoDe(salida())
    const sinPortada = (() => {
      rmSync(portada)
      exportar('--codec', 'hevc', '--sin-cache')
      return videoDe(salida())
    })()
    assert.equal(hevc.codec, 'hevc', 'la portada no pasa el video a H.264')
    assert.equal(hevc.etiqueta, 'hvc1')
    assert.equal(hevc.cuadros, sinPortada.cuadros + 1, 'la portada es un cuadro delante')
    assert.equal(hevc.marca, 'hermit-portada')
    assert.equal(hevc.errores, '')
    // Con una tasa: el video no se recodifica entero por calidad (lo de `portada.mjs` con libx264 de crf 16).
    ffmpeg('-f', 'lavfi', '-i', 'color=c=orange:s=720x1280', '-frames:v', '1', portada)
    const conTasa = exportar('--bitrate', 'media', '--sin-cache')
    assert.ok(!conTasa.salida.includes('HERMIT_ETAPA: Portada|'), 'con una tasa no se llama a portada.mjs')
    assert.equal(videoDe(salida()).marca, 'hermit-portada')

    // `portada.mjs` solo, sobre un video HEVC de libx265: tampoco lo pasa a H.264.
    const suelto = join(carpeta, 'suelto-hevc.mp4')
    const ponerSobre = (codec: 'libx264' | 'libx265', ...ajustes: string[]) => {
      ffmpeg(
        ...['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=1', '-f', 'lavfi', '-i', 'sine=f=440:d=1'],
        ...['-c:v', codec, '-preset', 'medium', '-pix_fmt', 'yuv420p', ...ajustes],
        ...['-c:a', 'aac', '-shortest', suelto]
      )
      const antes = { ...videoDe(suelto), imagenes: imagenesDe(suelto) }
      const r = spawnSync('node', [join(unir, '..', 'portada.mjs'), suelto, portada], { encoding: 'utf8' })
      assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
      const despues = { ...videoDe(suelto), imagenes: imagenesDe(suelto) }
      assert.equal(despues.cuadros, antes.cuadros + 1)
      assert.equal(despues.errores, '')
      return { r, antes, despues }
    }
    // x265 escribe en las cabeceras con cuántos hilos trabajó, y eso cambia de una compu a otra: con otros hilos se pega
    // igual, y las imágenes del video quedan idénticas.
    const hevcPorCrf = ['-crf', '22', '-tag:v', 'hvc1', '-x265-params']
    for (const hilos of ['', ':frame-threads=1', ':frame-threads=3', ':pools=1']) {
      const { r, antes, despues } = ponerSobre('libx265', ...hevcPorCrf, `log-level=error${hilos}`)
      assert.equal(despues.codec, 'hevc', `portada.mjs pasó el video HEVC a ${despues.codec}: ${r.stdout}`)
      assert.match(r.stdout, /sin recodificar el vídeo/, `x265 con «${hilos}», sin recodificarlo: ${r.stderr}`)
      assert.equal(r.stderr, '')
      assert.equal(despues.etiqueta, 'hvc1')
      assert.deepEqual(despues.imagenes.slice(1), antes.imagenes, 'las imágenes del video no cambian')
    }
    const h264 = ponerSobre('libx264', '-crf', '20')
    assert.match(h264.r.stdout, /sin recodificar el vídeo/, h264.r.stderr)
    assert.deepEqual(h264.despues.imagenes.slice(1), h264.antes.imagenes)
    // Cuando sí lo recodifica, dice por qué en una línea. Sin wpp cambia la PPS, que el decodificador sí lee: no se pega.
    const sinWpp = ponerSobre('libx265', ...hevcPorCrf, 'log-level=error:no-wpp=1')
    assert.match(sinWpp.r.stdout, /, recodificando el vídeo/)
    assert.equal(sinWpp.r.stderr, 'Recodifico el vídeo entero: ningún preset de libx265 da las cabeceras del vídeo.\n')
    // Y este se hizo por tasa: no lleva su crf.
    const porTasa = ponerSobre('libx265', '-b:v', '500k', '-tag:v', 'hvc1', '-x265-params', 'log-level=error')
    assert.match(porTasa.r.stdout, /, recodificando el vídeo/)
    assert.match(porTasa.r.stderr, /^Recodifico el vídeo entero: el vídeo no dice con qué crf se hizo[^\n]*\n$/)
    assert.equal(porTasa.despues.codec, 'hevc')
  } finally {
    rmSync(portada, { force: true })
  }
})

/**
 * El entorno con un FFmpeg que pone siempre la basura que x265 pone a veces. x265 solo sabe el retraso de sus cuadros B al
 * recibir el tercero; con un cuadro, resta al dts lo que hubiera en esa memoria (en un Mac con chip Apple, 1 de cada 1.000
 * veces). Aquí, detrás de cada libx265 de un solo cuadro va esa basura (la que salió en el Mac) y, después, lo que el
 * script pida hacer con los tiempos. Si el cuadro no queda en el tiempo 0, se niega con el código 176, como FFmpeg 9.1: los
 * anteriores lo guardan mal o adivinan otro tiempo, y el fallo no se vería.
 */
function conDtsBasura(): NodeJS.ProcessEnv {
  const falso = mkdtempSync(join(carpeta, 'x265-basura-'))
  writeFileSync(
    join(falso, 'ffmpeg'),
    [
      `#!${process.execPath}`,
      "const { spawnSync } = require('node:child_process')",
      'const args = process.argv.slice(2)',
      "const uno = args[args.indexOf('-frames:v') + 1] === '1' && args.includes('libx265')",
      "const basura = 'setts=pts=PTS:dts=PTS-10924747392024576'",
      "const bsf = args.indexOf('-bsf:v')",
      "if (uno && bsf >= 0) args[bsf + 1] = basura + ',' + args[bsf + 1]",
      "else if (uno) args.splice(-1, 0, '-bsf:v', basura)",
      `const env = { ...process.env, PATH: ${JSON.stringify(process.env.PATH)} }`,
      'if (uno) {',
      "  const r = spawnSync('ffmpeg', [...args.slice(0, -1), '-f', 'framecrc', '-'], { encoding: 'utf8', env })",
      "  const [, dts, pts] = r.stdout.trim().split('\\n').at(-1).split(',').map(Number)",
      "  if (pts !== 0 || dts !== 0) (console.error('pts/dts pair unsupported'), process.exit(176))",
      '}',
      "process.exit(spawnSync('ffmpeg', args, { stdio: 'inherit', env }).status ?? 1)"
    ].join('\n'),
    { mode: 0o755 }
  )
  return { ...process.env, PATH: `${falso}${delimiter}${process.env.PATH}` }
}
const sinShebang = process.platform === 'win32' && 'el FFmpeg que pone la basura es un script con shebang'

/** Los cuadros del video van uno tras otro desde el primero, a 30 por segundo: ninguno salta en el tiempo. */
function assertSeguidos(archivo: string, cuantos: number) {
  const r = spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', archivo],
    { encoding: 'utf8' }
  )
  const cuadros = r.stdout
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((t) => Math.round(Number(t) * 30))
    .sort((x, y) => x - y)
  assert.deepEqual(
    cuadros,
    Array.from({ length: cuantos }, (_, i) => i)
  )
}

test('la portada en HEVC no depende del dts que x265 deja sin iniciar cuando codifica un solo cuadro', {
  skip: !hay || sinShebang
}, () => {
  const imagen = join(carpeta, 'portada-hevc.png')
  const video = join(carpeta, 'portada-hevc.mp4')
  ffmpeg('-f', 'lavfi', '-i', 'color=c=orange:s=720x1280', '-frames:v', '1', imagen)
  ffmpeg(
    ...['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=1', '-c:v', 'libx265', '-crf', '22'],
    ...['-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', '-x265-params', 'log-level=error', video]
  )
  const antes = imagenesDe(video)
  const r = spawnSync(process.execPath, [join(VIDEO_BASE, 'scripts', 'portada.mjs'), video, imagen], {
    encoding: 'utf8',
    env: conDtsBasura()
  })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /sin recodificar el vídeo/, r.stderr)
  assert.deepEqual(imagenesDe(video).slice(1), antes)
  assertSeguidos(video, antes.length + 1)
})

test('el export en HEVC con portada tampoco depende de ese dts', { skip: !hay || sinShebang }, () => {
  const portada = join(proyecto, 'portada.png')
  exportar('--codec', 'hevc', '--sin-cache')
  const sinPortada = videoDe(salida())
  ffmpeg('-f', 'lavfi', '-i', 'color=c=orange:s=720x1280', '-frames:v', '1', portada)
  try {
    exportarCon(conDtsBasura(), '--codec', 'hevc', '--sin-cache')
    const conPortada = videoDe(salida())
    assert.equal(conPortada.codec, 'hevc')
    assert.equal(conPortada.errores, '')
    assert.equal(conPortada.cuadros, sinPortada.cuadros + 1)
    assertSeguidos(salida(), conPortada.cuadros)
  } finally {
    rmSync(portada, { force: true })
  }
})

test('ffmpeg.mjs dice con qué señal o código murió FFmpeg, aunque no escriba ningún error', {
  skip: process.platform === 'win32' && 'el FFmpeg de mentira es un script de sh'
}, () => {
  const falso = mkdtempSync(join(carpeta, 'ffmpeg-falso-'))
  const base = pathToFileURL(join(VIDEO_BASE, 'scripts', 'ffmpeg.mjs')).href
  const errorCon = (guion: string) => {
    writeFileSync(join(falso, 'ffmpeg'), `#!/bin/sh\n${guion}\n`, { mode: 0o755 })
    const codigo = `import { ffmpeg } from ${JSON.stringify(base)}; try { ffmpeg([]) } catch (e) { console.log(e.message) }`
    return spawnSync(process.execPath, ['--input-type=module', '-e', codigo], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${falso}${delimiter}${process.env.PATH}` }
    }).stdout.trim()
  }
  assert.equal(errorCon('kill -SEGV $$'), 'FFmpeg falló (señal SIGSEGV):\nno escribió ningún error')
  assert.equal(errorCon('echo roto >&2; exit 3'), 'FFmpeg falló (código 3):\nroto')
})

test('equipo.cjs codifica con los mismos argumentos que hermit.py (la medida y portada.mjs, como el export)', {
  skip: !hay
}, () => {
  const scripts = join(VIDEO_BASE, 'scripts')
  const version = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).stdout.split('\n')[0].trim()
  const nombres = ['libx264', 'h264_nvenc', 'h264_qsv', 'h264_videotoolbox', 'h264_mf']
  for (const nombre of nombres)
    for (const calidad of [16, 18]) {
      // equipo.cjs, con ese encoder ya medido con este FFmpeg (así no mide nada).
      const appdata = mkdtempSync(join(carpeta, 'equipo-'))
      mkdirSync(join(appdata, 'youtube'))
      writeFileSync(join(appdata, 'youtube', 'equipo.json'), JSON.stringify({ encode: { nombre, ffmpeg: version } }))
      const js = spawnSync(
        'node',
        [
          '-e',
          `require(${JSON.stringify(join(scripts, 'equipo.cjs'))}).encoderArgs(${calidad}).then((a) => console.log(JSON.stringify(a)))`
        ],
        { encoding: 'utf8', env: { ...process.env, APPDATA: appdata } }
      )
      assert.equal(js.status, 0, js.stderr)
      const py = spawnSync(
        python,
        [
          '-B',
          '-c',
          [
            'import json, sys',
            'sys.path.insert(0, sys.argv[1])',
            'import hermit',
            'hermit.encoder_medido = lambda: sys.argv[2]',
            'print(json.dumps(hermit.encoder_video(int(sys.argv[3]))))'
          ].join('\n'),
          scripts,
          nombre === 'libx264' ? '' : nombre,
          String(calidad)
        ],
        { encoding: 'utf8' }
      )
      assert.equal(py.status, 0, py.stderr)
      assert.deepEqual(JSON.parse(js.stdout), JSON.parse(py.stdout), `${nombre} a calidad ${calidad}`)
    }
})
