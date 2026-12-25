import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { huellaDeCapa, type VocesProyecto } from '../shared/recortes.ts'
import type { ServerPush } from '../shared/types.ts'
import { json, responderError } from './http.ts'
import { rutaPython } from './medios.ts'
import { guardarCapasDelEstilo, leerDeclaracion, leerVoces, recortes, vocesAGuardar, wavDeLinea } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Lo de la declaración y de la voz generada que no cubrían los demás tests del Editor (issue 421): los topes de cada
 * pista, el texto y el archivo de una capa de solo lectura, los ids propios, lo que queda en `public/edicion.json`, lo
 * mal formado de `voces/` y de las transcripciones, la huella de cada clip y su caché, y qué archivos escribe la voz.
 */

const APP = fileURLToPath(new URL('..', import.meta.url))
const hay = !spawnSync('ffmpeg', ['-version']).error && !spawnSync('ffprobe', ['-version']).error

let carpeta = ''
let base = ''
let cerrar = async () => {}
const avisos: ServerPush[] = []

/** Escribe un archivo con su carpeta; lo que no es texto, como JSON. */
function escribir(dir: string, rel: string, contenido: unknown): string {
  const ruta = join(dir, rel)
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, typeof contenido === 'string' ? contenido : JSON.stringify(contenido))
  return ruta
}

const leer = (dir: string, rel: string) => JSON.parse(readFileSync(join(dir, rel), 'utf8'))

/** Una carpeta de proyecto nueva dentro de la card. */
function nuevo(card: string, nombre: string): string {
  const dir = join(carpeta, 'trabajo', card, nombre)
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Un proyecto de clips con `n` copias del clip de 2 s. */
function deClips(nombre: string, n: number): string {
  const dir = nuevo('frutinovela', nombre)
  mkdirSync(join(dir, 'clips'))
  for (let i = 1; i <= n; i++) copyFileSync(join(carpeta, 'clip.mp4'), join(dir, 'clips', `esc-0${i}.mp4`))
  return dir
}

/** Un proyecto `post`: su MP4 terminado y su declaración. */
function dePost(nombre: string, declaracion: unknown): string {
  const dir = nuevo('video-explicativo', nombre)
  mkdirSync(join(dir, 'out'))
  copyFileSync(join(carpeta, 'clip.mp4'), join(dir, 'out', 'video-explicativo-prueba.mp4'))
  escribir(dir, 'src/edicion.json', declaracion)
  return dir
}

async function pedir(ruta: string, cuerpo?: object) {
  const r = await fetch(`${base}${ruta}`, cuerpo && { method: 'POST', body: JSON.stringify(cuerpo) })
  return { status: r.status, data: await r.json() }
}
const abrir = async (proyecto: string) => (await pedir(`/api/recortes?proyecto=${encodeURIComponent(proyecto)}`)).data
const sha = (ruta: string) => createHash('sha256').update(readFileSync(ruta)).digest('hex')

before(async () => {
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-declaracion-voz-'))
  if (!hay) return
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=90x160:r=30:d=2'],
    ...['-f', 'lavfi', '-i', 'sine=duration=2', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'],
    join(carpeta, 'clip.mp4')
  ])
  const cards = readCards(join(APP, 'cards.json'), APP)
    .filter((c) => ['frutinovela', 'video-explicativo'].includes(c.id))
    .map((c) => ({ ...c, cwd: join(carpeta, 'trabajo', c.id) }))
  assert.equal(cards.length, 2)
  const { api } = recortes(
    APP,
    () => cards,
    {} as Sessions,
    () => false,
    () => '',
    (m) => avisos.push(m)
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) json(res, 404, { error: 'No existe' })
    } catch (e) {
      if (!res.headersSent) responderError(res, e)
    }
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  cerrar = () =>
    new Promise((listo) => {
      servidor.close(() => listo())
      servidor.closeAllConnections()
    })
})

after(async () => {
  await cerrar()
  rmSync(carpeta, { recursive: true, force: true })
})

/* ---------- La declaración ---------- */

test('cada pista declarada cabe en el video, con su volumen en rango y su archivo donde lo dice', () => {
  const dir = nuevo('sueltos', 'pistas')
  for (const a of ['voz', 'musica', 'golpe']) escribir(dir, `public/audio/${a}.wav`, 'wav')
  const fuera = escribir(carpeta, 'fuera/propio.wav', 'wav').replaceAll('\\', '/')
  const sfx = [
    { src: ' audio\\golpe.wav ', desde: 30, hasta: 900, volumen: 9 },
    { src: 'audio/golpe.wav', desde: -5, hasta: 'x', volumen: 'x' },
    { src: fuera, desde: 60, hasta: 20, volumen: -1 },
    { src: 'audio/no-esta.wav' },
    null
  ]
  const doc = { fps: 'x', duracion: 300, sonido: { voz: { src: 'audio/voz.wav' }, sfx } }
  escribir(dir, 'src/edicion.json', doc)
  const pistas = () => leerDeclaracion(dir)?.audios.map((a) => [a.id, a.src, a.en, a.fin, a.volumen])
  assert.deepEqual(pistas(), [
    ['dec-voz', 'public/audio/voz.wav', 0, 10, 1],
    ['dec-sfx-0', 'public/audio/golpe.wav', 1, 9, 2],
    ['dec-sfx-1', 'public/audio/golpe.wav', 0, 10, 1],
    ['dec-sfx-2', fuera, 2, 8, 0]
  ])
  // Sin el largo del video, una pista sin final dura 4 s, y una con final, lo que dice.
  escribir(dir, 'src/edicion.json', { ...doc, duracion: undefined })
  assert.deepEqual(
    pistas()?.map((p) => p[3]),
    [4, 29, 4, 4]
  )
  // Sin decir de qué clip es, la voz no ocupa el lugar de ninguno.
  assert.equal(leerDeclaracion(dir)?.audios[0].origenClip, undefined)
})

test('una capa de solo lectura sale con su texto plano, y un material con el nombre de su archivo', () => {
  const dir = nuevo('sueltos', 'capas')
  const capa = (id: string, pieza: string, html: unknown, mas = {}) => ({ id, pieza, html, f0: 0, f1: 30, ...mas })
  escribir(dir, 'src/edicion.json', {
    fps: 30,
    duracion: 300,
    clips: [
      capa('a', 'texto', '<p>Caf&#233;&nbsp;&amp;\n <b>t&eacute;</b> &lt;3 &quot;ya&quot; &apos;s&iacute;&apos;</p>'),
      capa('b', 'material', '<div><img class="x" src=\' img/foto uno.png \'></div>'),
      capa('c', 'material', '<video><source src="medios/toma.mp4"></video>'),
      capa('d', 'subtitulo', '<i>una</i><i>l&#237;nea</i>'),
      capa('e', 'texto', 7),
      null
    ],
    videos: [
      capa('f', 'material', '<img src="otra.png">', { src: ' C:\\videos\\toma dos.mp4 ' }),
      capa('', 'texto', 'x')
    ]
  })
  const d = leerDeclaracion(dir)
  assert.deepEqual(
    d?.textos.map((t) => [t.id, t.texto]),
    [
      ['a', 'Café & t&eacute; <3 "ya" \'s&iacute;\''],
      ['b', 'foto uno.png'],
      ['c', 'toma.mp4'],
      ['f', 'toma dos.mp4'],
      // Sin id propio lleva el de su lugar entre todas las capas; la que no trae HTML no tiene texto y no es fila.
      ['dec-capa-7', 'x']
    ]
  )
  assert.deepEqual(
    d?.subtitulos.map((s) => [s.id, s.texto, s.inicio, s.fin]),
    [['d', 'una línea', 0, 1]]
  )
})

test('la voz declarada ocupa el lugar del clip solo si el video es uno', { skip: !hay }, async () => {
  const dir = dePost('una-voz', { fps: 30, duracion: 60, sonido: { voz: { src: 'voz.wav' } } })
  escribir(dir, 'public/voz.wav', 'wav')
  const d = await abrir(dir)
  assert.equal(d.modo, 'post')
  assert.equal(d.audios[0].origenClip, d.clips[0].nombre)
  assert.deepEqual([d.clips[0].silencio, d.clips[0].audioSeparado, d.clips[0].volumen], [true, true, 0])
  // Con un clip ya ajustado, las pistas entran y él sigue como lo dejó la persona.
  const clips = { [d.clips[0].nombre]: { desde: 0.5, hasta: 0 } }
  escribir(dir, 'recortes.json', { version: 2, clips })
  const ajustado = await abrir(dir)
  assert.equal(ajustado.audios.length, 1)
  assert.deepEqual([ajustado.clips[0].silencio, ajustado.clips[0].volumen], [false, 1])
  // Si la persona quitó todas las pistas, no vuelven.
  escribir(dir, 'recortes.json', { version: 2, clips, audios: [] })
  assert.deepEqual((await abrir(dir)).audios, [])
  // Con otro video al lado, la voz no es de ninguno de los dos.
  escribir(dir, 'recortes.json', {
    version: 2,
    clips: {},
    fuentes: [{ id: 'media-01', ruta: 'otro.mp4', tipo: 'video', duracion: 2 }]
  })
  copyFileSync(join(carpeta, 'clip.mp4'), join(dir, 'otro.mp4'))
  const dos = await abrir(dir)
  assert.equal(dos.clips.length, 2)
  assert.equal(dos.audios[0].origenClip, undefined)
})

test('un texto nuevo sin id salta los de las capas y los propios', { skip: !hay }, async () => {
  const capa = (id: string) => ({ id, pieza: 'texto', html: 'del estilo', f0: 0, f1: 30 })
  const dir = dePost('ids', { fps: 30, duracion: 60, clips: [capa('txt-1'), capa('txt-2')] })
  const texto = { tipo: 'addText', texto: 'mío', desde: 0, hasta: 1 }
  const r = await pedir('/api/recortes/acciones', { proyecto: dir, acciones: [texto, texto] })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.deepEqual(
    leer(dir, 'recortes.json').textos.map((t: { id: string }) => t.id),
    ['txt-3', 'txt-4']
  )
  const mal = await pedir('/api/recortes/acciones', { proyecto: dir, accion: { ...texto, id: ' txt-2 ' } })
  assert.equal(mal.status, 400)
  assert.equal(mal.data.error, '«txt-2» es una capa del estilo: es de solo lectura. Usa otro id para un texto propio.')
})

test('las capas cambiadas se guardan con lo demás de la edición, y solo si algo cambió', () => {
  const dir = nuevo('sueltos', 'edicion')
  const capa = { id: 't', pieza: 'texto', html: '<b>Hola</b>', f0: 0, f1: 30, editable: true }
  const fila = (texto: string, mas = {}) => [{ id: 't', texto, desde: 0, hasta: 1, ref: true, ...mas }]
  // Sin declaración, o sin ninguna capa editable, no se escribe nada.
  assert.equal(guardarCapasDelEstilo(dir, fila('Otro'), []), false)
  escribir(dir, 'src/edicion.json', { fps: 30, duracion: 60, clips: [{ ...capa, editable: 'sí' }] })
  assert.equal(guardarCapasDelEstilo(dir, fila('Otro'), []), false)
  escribir(dir, 'src/edicion.json', { fps: 30, duracion: 60, clips: [capa] })
  assert.equal(guardarCapasDelEstilo(dir, fila('Hola'), []), false)
  assert.equal(guardarCapasDelEstilo(dir, fila('Otro', { ref: undefined }), []), false)
  assert.equal(existsSync(join(dir, 'public')), false)
  // Una edición rota o que no es un objeto cuenta como vacía.
  const huella = huellaDeCapa(capa.pieza, capa.html, capa.f0, capa.f1)
  for (const mala of ['{', '[1]', '"x"']) {
    escribir(dir, 'public/edicion.json', mala)
    assert.equal(leerDeclaracion(dir)?.textos[0].texto, 'Hola')
    assert.equal(guardarCapasDelEstilo(dir, fila('Otro'), []), true)
    assert.deepEqual(leer(dir, 'public/edicion.json'), { capas: { t: { texto: 'Otro', huella } } })
  }
  assert.equal(guardarCapasDelEstilo(dir, fila('Otro'), []), false)
  // Lo demás se queda; la fila que no llega conserva su cambio, y el de una capa que ya no está sale.
  escribir(dir, 'public/edicion.json', { escenas: { uno: 1 }, capas: { t: { texto: 'Otro', huella }, z: { f0: 3 } } })
  assert.equal(guardarCapasDelEstilo(dir, [], []), true)
  assert.deepEqual(leer(dir, 'public/edicion.json'), { escenas: { uno: 1 }, capas: { t: { texto: 'Otro', huella } } })
  assert.equal(guardarCapasDelEstilo(dir, fila('Hola', { desde: 0.5, hasta: 1.5 }), []), true)
  assert.deepEqual(leer(dir, 'public/edicion.json').capas, { t: { f0: 15, f1: 45, huella } })
  // Volver a lo del estilo quita la clave entera.
  assert.equal(guardarCapasDelEstilo(dir, fila('Hola'), []), true)
  assert.equal(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8'), '{\n  "escenas": {\n    "uno": 1\n  }\n}\n')
})

/* ---------- La voz generada ---------- */

test('la voz se lee aunque algo de `voces/` esté mal, y sin elenco o sin líneas no hay voz', () => {
  const dir = nuevo('sueltos', 'voces')
  escribir(dir, 'voces/esc-01.json', [{ quien: 'Ana', texto: 'Hola.' }, { quien: 3 }, null])
  assert.equal(leerVoces(dir, ['esc-01']), undefined)
  for (const malo of ['{', '["voz-a"]', 'null']) {
    escribir(dir, 'voces/personajes.json', malo)
    assert.equal(leerVoces(dir, ['esc-01']), undefined, malo)
  }
  escribir(dir, 'voces/personajes.json', { Ana: 'voz-a', Beto: 5 })
  escribir(dir, 'voces/esc-02.json', [])
  escribir(dir, 'voces/esc-03.json', { quien: 'Ana', texto: 'suelta' })
  const vacia = { quien: '', texto: '' }
  assert.deepEqual(leerVoces(dir, ['esc-01', 'esc-02', 'esc-03', 'esc-04']), {
    personajes: { Ana: 'voz-a' },
    escenas: { 'esc-01': [{ quien: 'Ana', texto: 'Hola.' }, vacia, vacia] }
  })
  assert.equal(leerVoces(dir, ['esc-02', 'esc-03']), undefined)
})

test('lo que se guarda de la voz se comprueba entero, y cada error dice cuál es', () => {
  const actual: VocesProyecto = {
    personajes: { Ana: 'voz-a', Beto: 'voz-b' },
    escenas: { 'esc-01': [{ quien: 'Ana', texto: 'Hola.' }], 'esc-02': [{ quien: 'Beto', texto: 'Ya.' }] }
  }
  // La escena que no llega se queda como está; el texto va sin los espacios de los bordes.
  const pedido = { personajes: actual.personajes, escenas: { 'esc-01': [{ quien: 'Beto', texto: ' Sí. ' }] } }
  assert.deepEqual(vocesAGuardar(actual, pedido), {
    ...actual,
    escenas: { ...actual.escenas, 'esc-01': [{ quien: 'Beto', texto: 'Sí.' }] }
  })
  // Una voz que ya no está en el elenco pero suena en el MP4 también vale.
  const vieja = { ...actual, personajes: { Ana: 'voz-vieja', Beto: 'voz-b' } }
  const enMp4 = { 'esc-01': [{ voz: 'voz-vieja', texto: 'Hola.', dur: 1 }] }
  assert.deepEqual(vocesAGuardar(actual, vieja, enMp4), vieja)
  const con = (escenas: object) => ({ personajes: actual.personajes, escenas })
  for (const [malo, error] of [
    [undefined, 'Faltan las voces.'],
    [{ personajes: {} }, 'Faltan las voces.'],
    [vieja, 'La voz de «Ana» tiene que ser una del elenco.'],
    [{ ...actual, personajes: { Ana: 'voz-a' } }, 'La voz de «Beto» tiene que ser una del elenco.'],
    [{ ...actual, personajes: { ...actual.personajes, Eva: 'voz-a' } }, 'Desde el Editor no se añaden personajes.'],
    [con({ 'esc-01': [] }), '«esc-01» tiene que seguir con 1 líneas.'],
    [con({ 'esc-01': 'x' }), '«esc-01» tiene que seguir con 1 líneas.'],
    [con({ 'esc-01': [{ quien: 'Eva', texto: 'x' }] }), '«Eva» no está en el elenco.'],
    [con({ 'esc-01': [{ quien: 'Ana', texto: ' ' }] }), 'El texto de una línea no puede quedar vacío.'],
    [con({ 'esc-09': [{ quien: 'Ana', texto: 'x' }] }), 'Esa escena no tiene voz generada.']
  ] as const)
    assert.equal((vocesAGuardar(actual, malo) as { error: string }).error, error)
})

test('el nombre del WAV de una línea es el de `voz_tts.py`, con tildes y comillas', (t) => {
  const python = rutaPython()
  if (spawnSync(python, ['--version']).error) return t.skip('sin Python')
  const texto = '¿Qué dijo "Ñandú"?\n😀 \\ fin'
  const codigo =
    'import sys, json; from pathlib import Path; sys.path.insert(0, sys.argv[1]); from voz_tts import _wav_para; ' +
    'print(_wav_para(Path("."), "esc-01", "voz-é", json.loads(sys.argv[2])).name)'
  const scripts = join(APP, 'skills', 'video-base', 'scripts')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, scripts, JSON.stringify(texto)], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(wavDeLinea('esc-01', 'voz-é', texto), r.stdout.trim())
})

test('guardar la voz escribe solo el archivo que cambió y avisa una vez; sin cambios, nada', {
  skip: !hay
}, async () => {
  const dir = deClips('guardar-voz', 2)
  escribir(dir, 'voces/personajes.json', { Ana: 'voz-a' })
  for (const e of ['esc-01', 'esc-02']) escribir(dir, `voces/${e}.json`, [{ quien: 'Ana', texto: 'Hola.' }])
  const { voces } = await abrir(dir)
  const archivos = ['personajes', 'esc-01', 'esc-02'].map((f) => join(dir, 'voces', `${f}.json`))
  const antes = archivos.map((f) => readFileSync(f, 'utf8'))
  avisos.length = 0
  assert.equal((await pedir('/api/recortes/voz', { proyecto: dir, voces })).status, 200)
  assert.deepEqual(
    archivos.map((f) => readFileSync(f, 'utf8')),
    antes
  )
  assert.deepEqual(avisos, [])
  const nuevas = { ...voces, escenas: { ...voces.escenas, 'esc-02': [{ quien: 'Ana', texto: 'Adiós.' }] } }
  const r = await pedir('/api/recortes/voz', { proyecto: dir, voces: nuevas })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  const escrito = '[\n  {\n    "quien": "Ana",\n    "texto": "Adiós."\n  }\n]\n'
  assert.deepEqual(
    archivos.map((f) => readFileSync(f, 'utf8')),
    [antes[0], antes[1], escrito]
  )
  assert.deepEqual(avisos, [{ type: 'recortes', proyecto: dir, evento: 'timeline', huella: r.data.huella }])
})

test('lo que suena en el MP4 de la voz: nada sin el MP4, y lo mal formado no rompe', { skip: !hay }, async () => {
  const dir = deClips('en-mp4', 1)
  escribir(dir, 'voces/personajes.json', { Ana: 'voz-a' })
  escribir(dir, 'voces/esc-01.json', [
    { quien: 'Ana', texto: ' Hola. ' },
    { quien: 'Nadie', texto: 'x' }
  ])
  const suena = async () => (await abrir(dir)).vozEnMp4['esc-01']
  escribir(dir, 'revision/esc-01-voz.json', { lineas: [{ voz: 1, dur: -2 }, null, { texto: 'a', dur: '3' }] })
  assert.deepEqual(await suena(), [])
  copyFileSync(join(carpeta, 'clip.mp4'), join(dir, 'revision', 'esc-01-voz.mp4'))
  assert.deepEqual(await suena(), [
    { voz: null, texto: null, dur: 0 },
    { voz: null, texto: null, dur: 0 },
    { voz: null, texto: 'a', dur: 0 }
  ])
  // Sin esa lista, los WAV: uno que no se puede medir dura 0, y la línea de quien no está en el elenco corta ahí.
  rmSync(join(dir, 'revision', 'esc-01-voz.json'))
  escribir(dir, `revision/voz/${wavDeLinea('esc-01', 'voz-a', 'Hola.')}`, 'no es un audio')
  assert.deepEqual(await suena(), [{ voz: 'voz-a', texto: 'Hola.', dur: 0 }])
})

/* ---------- Las transcripciones ---------- */

test('lo oído vale con la huella del clip, que se lee una vez por tamaño y fecha', { skip: !hay }, async () => {
  const dir = deClips('huellas', 3)
  const clip = (n: number) => join(dir, 'clips', `esc-0${n}.mp4`)
  const fecha = new Date(1_700_000_000_000)
  utimesSync(clip(1), fecha, fecha)
  // Desde 1 MiB, la huella es el tamaño y la fecha: aquí, el clip con relleno detrás, que FFmpeg no lee.
  writeFileSync(clip(2), Buffer.concat([readFileSync(clip(2)), Buffer.alloc(1 << 20)]))
  const grande = statSync(clip(2), { bigint: true })
  const oido = (texto: string, huella: string) => ({ huella, segmentos: [{ start: 0, end: 1, text: texto }] })
  escribir(dir, 'revision/transcripcion-clips.json', {
    'esc-01': oido('uno', sha(clip(1))),
    'esc-02': oido('dos', `${grande.size}:${grande.mtimeNs}`),
    'esc-03': {
      huella: sha(clip(3)),
      segmentos: [
        null,
        { start: 'x', end: 1, text: 'a' },
        { start: 1, end: 1, text: 'b' },
        { start: 0, end: 1, text: ' ' },
        { start: 0, end: 1, text: 5 },
        { start: '0.5', end: 1.5, text: 'tres' }
      ]
    }
  })
  const textos = async () => (await abrir(dir)).subtitulos.map((s: { texto: string }) => s.texto)
  assert.deepEqual(await textos(), ['uno', 'dos', 'tres'])
  // Otro contenido con el mismo tamaño y la misma fecha: no se vuelve a leer. Con otra fecha, sí.
  const bytes = readFileSync(clip(1))
  bytes[bytes.length - 1] ^= 1
  writeFileSync(clip(1), bytes)
  utimesSync(clip(1), fecha, fecha)
  assert.deepEqual(await textos(), ['uno', 'dos', 'tres'])
  utimesSync(clip(1), fecha, new Date(1_700_000_001_000))
  assert.deepEqual(await textos(), ['dos', 'tres'])
  // Un archivo que no es un objeto cuenta como si no hubiera nada oído.
  escribir(dir, 'revision/transcripcion-clips.json', '7')
  assert.deepEqual(await textos(), [])
})

test('el corte de `transcripcion.txt` no vale para un clip regenerado después', { skip: !hay }, async () => {
  const dir = deClips('corte', 2)
  const nota = escribir(
    dir,
    'revision/transcripcion.txt',
    'esc-01 (0.0-1.2 s, de 2.0, recorte 0.0-1.5): hola\nesc-02 (0.0-1.2 s, de 2.0, recorte 0.0-1.6): hola\n'
  )
  const cortes = async () => (await abrir(dir)).clips.map((c: { finAuto?: number }) => c.finAuto)
  assert.deepEqual(await cortes(), [1.5, 1.6])
  const despues = new Date(statSync(nota).mtimeMs + 5000)
  utimesSync(join(dir, 'clips', 'esc-02.mp4'), despues, despues)
  assert.deepEqual(await cortes(), [1.5, undefined])
})

test('una escena con guion y sin su MP4 de voz usa lo que se oyó en el clip', { skip: !hay }, async () => {
  const dir = deClips('sin-armar', 1)
  escribir(dir, 'voces/personajes.json', { Ana: 'voz-a' })
  escribir(dir, 'voces/esc-01.json', [{ quien: 'Ana', texto: 'El guion.' }])
  escribir(dir, 'revision/transcripcion-clips.json', {
    'esc-01': { huella: sha(join(dir, 'clips', 'esc-01.mp4')), segmentos: [{ start: 0, end: 1, text: 'lo oído' }] }
  })
  assert.equal((await abrir(dir)).subtitulos[0].texto, 'lo oído')
  copyFileSync(join(carpeta, 'clip.mp4'), join(dir, 'revision', 'esc-01-voz.mp4'))
  escribir(dir, 'revision/esc-01-voz.json', { lineas: [{ voz: 'voz-a', texto: 'El guion.', dur: 1 }] })
  assert.equal((await abrir(dir)).subtitulos[0].texto, 'El guion.')
})
