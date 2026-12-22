import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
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
