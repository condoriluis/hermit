import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { PIEZAS_DECLARADAS } from '../shared/recortes.ts'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * «Documental» declara su voz, su cama y sus subtítulos por separado (S-DOC-1, issue 189). El director de verdad
 * (`components/director.py`, el paso de la edición de `hacer.py`) arma un proyecto sintético, sin render, sin voz ni
 * imágenes generadas, y el GET del Editor tiene que dar: la voz y la cama en dos pistas, cada línea de subtítulos con
 * su texto y sus tiempos, y las capas con nombre (textos y material) como filas. Un proyecto de antes se abre igual, la
 * declaración tiene un solo escritor (`declaracion.escribir`) y el monitor en vivo toca la cama.
 */

const APP = join(import.meta.dirname, '..')
const SKILL = join(APP, 'skills', 'video-documental')

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const conNumpy = spawnSync(rutaPython(), ['-I', '-c', 'import numpy']).status === 0
const falta = !hayFfmpeg ? 'sin FFmpeg' : !conNumpy ? 'sin Python con numpy' : false

const correr = (prog: string, args: string[], cwd?: string) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, { cwd }, (e, stdout, stderr) =>
      e ? falla(new Error(`${e.message}\n${stderr}`)) : listo(stdout)
    )
  )

/*
 * El director lee los efectos con `soundfile` y el tratamiento de imágenes importa `cv2`. Si el Python de la prueba no
 * los trae (la nube y el CI no instalan nada), van estos en su lugar: un `soundfile` que lee los WAV de 16 bits de los
 * efectos con `wave`, y un `cv2` vacío (solo lo usa la entrada `glitch`, que la prueba no pide). Lo demás es lo de
 * verdad.
 */
const SUPLENTES = {
  'soundfile.py': [
    'import wave',
    'import numpy as np',
    '',
    '',
    "def read(ruta, dtype='float32', always_2d=False):",
    '    with wave.open(str(ruta)) as w:',
    '        n, sr = w.getnchannels(), w.getframerate()',
    '        assert w.getsampwidth() == 2, ruta',
    "        x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float32) / 32768",
    '    x = x.reshape(-1, n)',
    '    return (x if always_2d or n > 1 else x[:, 0]), sr',
    ''
  ].join('\n'),
  'cv2.py': ''
}

/** La grabación: once palabras en cuatro segundos y medio (lo que deja la transcripción en `work/tx/words.json`). */
const PALABRAS = [
  ['Hola,', 0.1, 0.5],
  ['esto', 0.7, 0.95],
  ['es', 1.0, 1.1],
  ['el', 1.15, 1.25],
  ['mundo', 1.3, 1.7],
  ['entero.', 1.75, 2.2],
  ['Nada', 2.5, 2.9],
  ['más', 3.0, 3.3],
  ['dice', 3.5, 3.8],
  ['la', 3.85, 3.95],
  ['cita.', 4.0, 4.4]
].map(([w, s, e]) => ({ w, s, e }))

/** Lo único que escribe el agente: qué se ve en cada palabra. */
const MOMENTOS = {
  titulo: 'Prueba',
  material: { foto: { foto: 'https://ejemplo.invalid/a.jpg' } },
  momentos: [
    { palabra: 'Hola', ve: 'cara' },
    { palabra: 'esto', ve: 'foto', grande: { texto: 'mundo', tipo: 'clave' } },
    { palabra: 'Nada', ve: 'negro' },
    { palabra: 'dice', ve: 'maquina', texto: 'Una cita\nreal' }
  ]
}

/** Lo que dejó `material.py` de cada cosa (`work/material.json`): aquí, una foto ya tratada. */
const HECHO = { foto: { tipo: 'foto', lleno: 'assets/m/a.jpg', luz: 0.3 } }

/**
 * Un proyecto de «Documental» con lo que dejan `nuevo.py`, `material.py` y la cama (`bed-mix.py`): la voz en
 * `public/assets/media/vo.wav`, la premezcla y la cama sola en `work/`, una foto y los tokens. Con `cama: false`, sin
 * canción (sin premezcla).
 */
async function proyecto(trabajo: string, { cama = true } = {}) {
  const dir = join(trabajo, 'documental-caso')
  for (const d of ['public/assets/media', 'public/assets/m', 'public/assets/ev1', 'work/tx', 'src', 'out', 'shim'])
    mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'public/assets/ev1/tokens.css'), readFileSync(join(SKILL, 'assets', 'tokens.css')))
  writeFileSync(join(dir, 'work/tx/words.json'), JSON.stringify(PALABRAS))
  for (const [n, t] of Object.entries(SUPLENTES)) writeFileSync(join(dir, 'shim', n), t)
  const tono = (f: number, salida: string) =>
    correr('ffmpeg', [
      ...['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${f}:duration=6`],
      ...['-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', join(dir, salida)]
    ])
  await tono(220, 'public/assets/media/vo.wav')
  if (cama) {
    await tono(330, 'work/premix.wav')
    await tono(440, 'work/premix_bed.wav')
  }
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=64x36', '-frames:v', '1'],
    join(dir, 'public/assets/m/a.jpg')
  ])
  return dir
}

/**
 * El paso de la edición de `hacer.py`, de verdad y sin render: `director.plan` y `director.armar` desde la carpeta del
 * proyecto. Cuenta las veces que se escribe la declaración (`declaracion.escribir`) y lo que dejó cada una.
 */
async function armar(dir: string) {
  const programa = [
    'import json, os, sys',
    'skill, dir = sys.argv[1], sys.argv[2]',
    'os.chdir(dir)',
    'for m in ("soundfile", "cv2"):',
    '    try:',
    '        __import__(m)',
    '    except ImportError:',
    '        sys.path.append(os.path.join(dir, "shim"))',
    'sys.path.insert(0, os.path.join(skill, "components"))',
    'sys.path.insert(0, os.path.join(skill, "..", "video-base", "scripts"))',
    'import declaracion',
    'escritos = []',
    'escribir = declaracion.escribir',
    'def contado(ruta, doc):',
    '    escribir(ruta, doc)',
    '    escritos.append([ruta, json.dumps(doc, ensure_ascii=False, sort_keys=True)])',
    'declaracion.escribir = contado',
    'import director',
    'm = json.loads(sys.argv[3]); hecho = json.loads(sys.argv[4])',
    'words = director.despegar(json.load(open("work/tx/words.json", encoding="utf-8")))',
    'p = director.plan(m, words)',
    'director.armar(m, words, hecho, p)',
    'print(json.dumps(escritos))',
    ''
  ].join('\n')
  const escritos = JSON.parse(
    await correr(rutaPython(), [
      ...['-I', '-B', '-X', 'utf8', '-c', programa, SKILL, dir],
      ...[JSON.stringify(MOMENTOS), JSON.stringify(HECHO)]
    ])
  ) as [string, string][]
  return { escritos, doc: JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')) as Doc }
}

type Capa = { id: string; f0: number; f1: number; html?: string; src?: string; pieza: string }
type Pista = { src: string; desde: number; hasta: number; volumen: number }
type Palabra = { t: string; s: number; e: number }
type Linea = { id: string; inicio: number; fin: number; texto: string; palabras: Palabra[] }
type Doc = {
  clips: Capa[]
  videos: Capa[]
  subtitulos?: Linea[]
  sonido?: { voz?: Pista; musica?: Pista; sfx?: Pista[] }
  [k: string]: unknown
}

/** La API del Editor sobre `trabajo`, con la card de «Documental» y una app de prueba (sin `final.py`: no dibuja). */
async function apiDeDocumental(trabajo: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-doc-'))
  mkdirSync(join(app, 'skills', 'video-base', 'scripts'), { recursive: true })
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'video-documental')
  assert.ok(card, 'video-documental')
  const { api } = apiRecortes(
    app,
    () => [{ ...card, cwd: trabajo }],
    {} as Sessions,
    () => false,
    () => '',
    undefined,
    { finalDe: () => undefined }
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
    } catch (e) {
      if (!res.headersSent) responder(res, 500, { error: String(e) })
    }
  })
  const base = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  return {
    get: async (dir: string) => (await fetch(`${base}/api/recortes?proyecto=${encodeURIComponent(dir)}`)).json(),
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

/** El MP4 terminado en `out/`, como lo deja `terminar.py`: el Editor lo abre en modo `post`. */
const mp4 = (dir: string) =>
  correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=64x36:r=30:d=5.5'],
    ...['-f', 'lavfi', '-i', 'sine=duration=5.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac'],
    ...['-shortest', join(dir, 'out', 'final.mp4')]
  ])

type Audio = { id: string; nombre: string; src: string; carril: number; origenClip?: string }
type Fila = { id: string; capa?: string; texto: string; desde: number; hasta: number; editable?: boolean }
type Sub = { id: string; texto: string; inicio: number; fin: number; palabras?: Palabra[]; editable?: boolean }

test('el director de «Documental» declara la voz y la cama aparte, los subtítulos medidos y las capas con nombre', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-doc-'))
  try {
    const dir = await proyecto(trabajo)
    const { escritos, doc } = await armar(dir)
    // Un solo escritor y una sola escritura: lo que escribió `declaracion.escribir` es el archivo entero, sin restos.
    assert.equal(escritos.length, 1)
    assert.equal(escritos[0][0], 'src/edicion.json')
    assert.deepEqual(JSON.parse(escritos[0][1]), doc)
    assert.deepEqual(
      readdirSync(join(dir, 'src')).filter((n) => n.endsWith('.tmp')),
      []
    )
    // La voz es la grabación y la cama su propia pista, cada una con su archivo en `public/sonido/`.
    assert.match(doc.sonido?.voz?.src ?? '', /^sonido\/voz-[0-9a-f]{10}\.wav$/)
    assert.match(doc.sonido?.musica?.src ?? '', /^sonido\/musica-[0-9a-f]{10}\.wav$/)
    assert.notEqual(
      readFileSync(join(dir, 'public', doc.sonido?.voz?.src ?? '')).toString('base64'),
      readFileSync(join(dir, 'public', doc.sonido?.musica?.src ?? '')).toString('base64')
    )
    assert.deepEqual(
      [doc.sonido?.musica?.desde, doc.sonido?.musica?.volumen],
      [0, 1],
      'la cama ya trae su nivel y sus cortes'
    )
    assert.ok((doc.sonido?.sfx ?? []).length > 0)
    // Cada capa tiene un nombre del contrato.
    const piezas = new Set([...doc.clips, ...doc.videos].map((c) => c.pieza))
    for (const p of piezas) assert.ok(Object.hasOwn(PIEZAS_DECLARADAS, p), `pieza «${p}» fuera del contrato`)
    for (const p of ['texto', 'subtitulo', 'material', 'adorno']) assert.ok(piezas.has(p), p)
    // La palabra grande es un texto; la cita tecleada no (cada letra va en su pieza: su fila diría «U n a…»), y la
    // foto y la cámara son material.
    const textos = doc.clips.filter((c) => c.pieza === 'texto').map((c) => c.html ?? '')
    assert.ok(textos.some((h) => />mundo</.test(h)))
    assert.ok(doc.clips.some((c) => c.pieza === 'adorno' && (c.html ?? '').includes('ev1-cursor')))
    assert.ok(doc.clips.some((c) => c.pieza === 'material' && /src="assets\/m\/a\.jpg"/.test(c.html ?? '')))
    assert.ok(doc.videos.some((v) => v.pieza === 'material' && v.src === 'assets/media/cam_raw.mp4'))
    // Un material sin archivo (el fondo negro) no es material.
    assert.ok(
      doc.clips.filter((c) => c.pieza === 'material').every((c) => /<(img|video)\b[^>]*\bsrc=/.test(c.html ?? ''))
    )
    // Los subtítulos, palabra a palabra, con el texto y los tiempos que el director dibuja: callan cuando sale la
    // palabra grande («mundo»), y la cita tecleada no lleva. Cada línea es la de su capa de subtítulo (su id y su texto).
    assert.deepEqual(
      doc.subtitulos?.map((l) => l.texto),
      ['Hola,', 'esto es el', 'Nada más']
    )
    const capas = doc.clips.filter((c) => c.pieza === 'subtitulo')
    assert.deepEqual(
      doc.subtitulos?.map((l) => [l.id, l.texto]),
      capas.map((c) => [
        c.id,
        (c.html ?? '')
          .replace(/<[^>]*>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      ])
    )
    for (const [i, l] of (doc.subtitulos ?? []).entries()) assert.equal(Math.round(l.inicio * 30), capas[i].f0)
    const hola = doc.subtitulos?.[0]
    assert.deepEqual(hola?.palabras, [{ t: 'Hola,', s: 0.1, e: 0.5 }])
    for (const l of doc.subtitulos ?? []) {
      assert.equal(l.inicio, l.palabras[0].s)
      assert.equal(l.fin, l.palabras.at(-1)?.e)
      for (const w of l.palabras) assert.ok(w.e > w.s, `${w.t}: ${w.s}–${w.e}`)
    }
    // Sin estilo propio declarado: hasta S-DOC-2 la plantilla no lee los subtítulos cambiados.
    assert.equal(doc.estiloSubtitulos, undefined)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('«Documental» en el Editor: dos pistas de audio, la palabra grande y los subtítulos editables, el material no', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-doc-'))
  const api = await apiDeDocumental(trabajo)
  try {
    const dir = await proyecto(trabajo)
    const { doc } = await armar(dir)
    await mp4(dir)
    const d = await api.get(dir)
    assert.equal(d.modo, 'post')
    const audios = d.audios as Audio[]
    const voz = audios.find((a) => a.id === 'dec-voz')
    const musica = audios.find((a) => a.id === 'dec-musica')
    assert.deepEqual([voz?.nombre, voz?.carril, voz?.origenClip], ['Voz', 0, 'video-01'])
    assert.deepEqual([musica?.nombre, musica?.carril, musica?.origenClip], ['Música', 1, undefined])
    assert.equal(voz?.src, `public/${doc.sonido?.voz?.src}`)
    assert.equal(musica?.src, `public/${doc.sonido?.musica?.src}`)
    // Las líneas de subtítulos, con su texto y el tramo de su capa (S-DOC-2: el que se ve y se edita); editables.
    const subs = d.subtitulos as Sub[]
    const seg = (f: number) => Math.round((f / 30) * 100) / 100
    assert.deepEqual(
      subs.map((s) => [s.texto, s.inicio, s.fin]),
      (doc.subtitulos ?? []).map((l) => {
        const c = doc.clips.find((x) => x.id === l.id)
        return [l.texto, seg(c?.f0 ?? -1), seg(c?.f1 ?? -1)]
      })
    )
    assert.ok(subs.every((s) => s.editable))
    // La palabra grande como fila editable; el material, de solo lectura.
    const filas = d.textos as Fila[]
    assert.ok(filas.some((t) => (t.capa ?? 'texto') === 'texto' && t.texto === 'mundo'))
    assert.ok(filas.some((t) => t.capa === 'material' && t.texto === 'a.jpg'))
    assert.ok(filas.some((t) => t.capa === 'material' && t.texto === 'cam_raw.mp4'))
    for (const t of filas) assert.equal(!!t.editable, (t.capa ?? 'texto') === 'texto', `${t.id} ${t.texto}`)
  } finally {
    await api.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('sin canción, «Documental» declara solo la voz (la grabación), sin cama vieja', { skip: falta }, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-doc-'))
  try {
    const dir = await proyecto(trabajo, { cama: false })
    // Una cama de un armado anterior con canción no se cuela sin su premezcla.
    writeFileSync(join(dir, 'work', 'premix_bed.wav'), readFileSync(join(dir, 'public/assets/media/vo.wav')))
    const { doc } = await armar(dir)
    assert.match(doc.sonido?.voz?.src ?? '', /^sonido\/voz-/)
    assert.equal(doc.sonido?.musica, undefined)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('un proyecto de «Documental» de antes se abre igual: una sola pista de voz y cama, sin textos ni subtítulos', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-doc-'))
  const api = await apiDeDocumental(trabajo)
  try {
    const dir = join(trabajo, 'documental-viejo')
    mkdirSync(join(dir, 'src'), { recursive: true })
    mkdirSync(join(dir, 'public', 'sonido'), { recursive: true })
    mkdirSync(join(dir, 'out'), { recursive: true })
    writeFileSync(join(dir, 'public', 'sonido', 'voz-0123456789.wav'), 'wav')
    writeFileSync(join(dir, 'public', 'sonido', 'ev1kit-click_3-abcdef0123.wav'), 'wav')
    // Como la escribía el director de antes: cada capa con el nombre de su dispositivo y la premezcla como «voz».
    const capa = (id: string, f0: number, f1: number, html: string, pieza: string) => ({
      id,
      f0,
      f1,
      z: 1,
      cls: '',
      style: '',
      html,
      pieza
    })
    const viejo = {
      titulo: 'Viejo',
      fps: 30,
      ancho: 1920,
      alto: 1080,
      duracion: 165,
      css: '',
      clips: [
        capa('c1', 0, 60, '<div class="ev1-cap">Hola</div>', 'captions'),
        capa('c2', 30, 90, '<img src="assets/m/a.jpg">', 'still'),
        capa('c3', 40, 90, '<div class="ev1-key">mundo</div>', 'keyword'),
        capa('c4', 90, 120, '<div></div>', 'negro')
      ],
      videos: [
        {
          id: 'br1',
          f0: 0,
          f1: 30,
          z: 1,
          cls: '',
          style: '',
          src: 'assets/media/cam_raw.mp4',
          desde: 0,
          pieza: 'broll'
        }
      ],
      pre: '',
      js: '',
      escenas: [{ nombre: 'Hola', f0: 0, f1: 30 }],
      audio: 'sonido.wav?v=1',
      sonido: {
        voz: { src: 'sonido/voz-0123456789.wav', desde: 0, hasta: 165, volumen: 1 },
        sfx: [{ src: 'sonido/ev1kit-click_3-abcdef0123.wav', desde: 29, hasta: 33, volumen: 0.357 }]
      }
    }
    writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify(viejo))
    await mp4(dir)
    const d = await api.get(dir)
    assert.deepEqual(
      (d.audios as Audio[]).map((a) => [a.id, a.nombre, a.carril]),
      [
        ['dec-voz', 'Voz', 0],
        ['dec-sfx-0', 'Efecto', 2]
      ]
    )
    assert.deepEqual(d.textos, [])
    assert.deepEqual(d.subtitulos, [])
    assert.deepEqual(
      d.escenas.map((e: { nombre: string }) => e.nombre),
      ['Hola']
    )
    assert.ok(!existsSync(join(dir, 'public', 'edicion.json')))
  } finally {
    await api.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('el monitor en vivo de «Documental» toca la cama aparte, y el render sigue mudo con su mezcla', () => {
  const tsx = readFileSync(join(SKILL, 'plantilla', 'src', 'Documental.tsx'), 'utf8')
  assert.match(tsx, /musica\?: \{ src: string; desde: number; hasta: number; volumen: number \}/)
  assert.match(tsx, /\{S\.musica && \(/)
  assert.match(tsx, /<Audio src=\{ruta\(S\.musica\.src\)\} name="Música" volume=\{S\.musica\.volumen\} \/>/)
  assert.match(tsx, /<Audio src=\{ruta\(S\.voz\.src\)\} name="Voz" volume=\{S\.voz\.volumen\} \/>/)
  // El video final no usa estas pistas: se renderiza mudo y lleva `public/sonido.wav`, la mezcla del director.
  const terminar = readFileSync(join(SKILL, 'scripts', 'terminar.py'), 'utf8')
  assert.match(terminar, /"--muted"/)
  assert.match(terminar, /sonido = v \/ "public" \/ "sonido\.wav"/)
})

test('`Comp.write` del documental deja la declaración con `declaracion.escribir`, sin escritura propia', () => {
  const devices = readFileSync(join(SKILL, 'components', 'ev1_devices.py'), 'utf8')
  const write = devices.slice(devices.indexOf('    def write('), devices.indexOf('    def write_cues('))
  assert.match(write, /declaracion\.escribir\(path, doc\)/)
  assert.doesNotMatch(write, /\.tmp|os\.replace|open\(path/)
})
