import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { mensaje } from '../shared/errores.ts'
import type { PistaAudio } from '../shared/recortes.ts'
import { json } from './http.ts'
import { recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Las pistas declaradas, vistas por el agente (issue 202). Un estilo en modo `post` declara su voz, su música y sus
 * efectos en `src/edicion.json`, y el GET del Editor los muestra como `dec-voz`, `dec-musica` y `dec-sfx-<n>`. El MCP
 * `editor` lee la línea (`/api/recortes/timeline`) y la cambia (`/api/recortes/acciones`) por otras rutas: deben ver
 * las mismas pistas antes de que el Editor guarde, y una acción sobre una de ellas debe guardarlas en `recortes.json`
 * igual que lo haría el Editor. Un proyecto con pistas ya guardadas y uno de clips no cambian. Sin FFmpeg se salta.
 */

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const execFileP = promisify(execFile)
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error

let carpeta = ''
let trabajo = ''
let base = ''
let cerrar = async () => {}
/** Un MP4 de 2 s con imagen y sonido, hecho una vez y copiado a cada proyecto. */
let mp4 = ''

const ffmpeg = (args: string[]) =>
  execFileP('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { windowsHide: true })

before(async () => {
  if (!hayFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-mcp-pistas-'))
  trabajo = join(carpeta, 'trabajo')
  mp4 = join(carpeta, 'video.mp4')
  await ffmpeg([
    ...['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30:duration=2'],
    ...['-f', 'lavfi', '-i', 'sine=frequency=220:duration=2'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
    mp4
  ])
  const todas = readCards(join(APP, 'cards.json'), APP)
  const cards = ['video-explicativo', 'frutinovela'].map((id) => {
    const card = todas.find((c) => c.id === id)
    if (!card) throw new Error(`cards.json no tiene la card ${id}`)
    return { ...card, cwd: join(trabajo, id) }
  })
  const { api } = recortes(
    APP,
    () => cards,
    {} as Sessions,
    () => false,
    () => ''
  )
  const servidor = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (!(await api(req, res, url))) json(res, 404, { error: 'No existe' })
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: mensaje(e) })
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
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/** La declaración de un estilo `post`: voz, música y un efecto, cada uno con su WAV en `public/`. */
const DECLARACION = {
  fps: 30,
  duracion: 60,
  sonido: {
    voz: { src: 'audio/voz.wav' },
    musica: { src: 'audio/musica.wav', volumen: 0.4 },
    sfx: [{ src: 'audio/golpe.wav', desde: 15, hasta: 30 }]
  }
}

/** Un proyecto `post` de Video explicativo: su MP4 en `out/`, su declaración y, si se pide, su `recortes.json`. */
function proyectoPost(nombre: string, recortesJson?: unknown): string {
  const dir = join(trabajo, 'video-explicativo', nombre)
  mkdirSync(join(dir, 'out'), { recursive: true })
  mkdirSync(join(dir, 'src'), { recursive: true })
  mkdirSync(join(dir, 'public', 'audio'), { recursive: true })
  cpSync(mp4, join(dir, 'out', 'video-explicativo-prueba.mp4'))
  for (const a of ['voz', 'musica', 'golpe']) writeFileSync(join(dir, 'public', 'audio', `${a}.wav`), 'wav')
  writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify(DECLARACION))
  if (recortesJson !== undefined) writeFileSync(join(dir, 'recortes.json'), JSON.stringify(recortesJson))
  return dir
}

/** Lo que leen los tests de cada respuesta: el GET del Editor, la línea del MCP o el error de una acción. */
type Respuesta = { modo?: string; audios: PistaAudio[]; clips: { nombre: string }[]; error?: string }

async function pedir(ruta: string, cuerpo?: unknown): Promise<{ status: number; data: Respuesta }> {
  const r = await fetch(`${base}${ruta}`, {
    ...(cuerpo !== undefined
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }
      : {})
  })
  return { status: r.status, data: await r.json() }
}

const editorGet = (proyecto: string) => pedir(`/api/recortes?proyecto=${encodeURIComponent(proyecto)}`)
/** Lo que pide `timeline_leer` del MCP `editor`. */
const timelineLeer = (proyecto: string) => pedir(`/api/recortes/timeline?proyecto=${encodeURIComponent(proyecto)}`)
/** Lo que manda `timeline_acciones` del MCP `editor`. */
const timelineAcciones = (proyecto: string, accion: unknown) => pedir('/api/recortes/acciones', { proyecto, accion })
const guardado = (proyecto: string) => JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))

const opciones = { skip: !hayFfmpeg && 'sin FFmpeg' }

test('timeline_leer ve las pistas declaradas antes de que el Editor guarde, las mismas del GET', opciones, async () => {
  const proyecto = proyectoPost('sin-guardar')
  const editor = await editorGet(proyecto)
  assert.equal(editor.status, 200, JSON.stringify(editor.data))
  assert.equal(editor.data.modo, 'post')
  assert.deepEqual(
    editor.data.audios.map((a) => a.id),
    ['dec-voz', 'dec-musica', 'dec-sfx-0']
  )
  const linea = await timelineLeer(proyecto)
  assert.equal(linea.status, 200, JSON.stringify(linea.data))
  assert.deepEqual(linea.data.audios, editor.data.audios)
  // Leer no escribe nada.
  assert.equal(existsSync(join(proyecto, 'recortes.json')), false)
})

test('setVolume sobre dec-musica responde 200 y guarda las pistas como el Editor', opciones, async () => {
  const proyecto = proyectoPost('accion')
  const r = await timelineAcciones(proyecto, { tipo: 'setVolume', audioId: 'dec-musica', volumen: 0.8 })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  const doc = guardado(proyecto)
  const musica = doc.audios.find((a: PistaAudio) => a.id === 'dec-musica')
  assert.equal(musica?.volumen, 0.8)
  assert.deepEqual(
    doc.audios.map((a: PistaAudio) => a.id),
    ['dec-voz', 'dec-musica', 'dec-sfx-0']
  )

  // El mismo cambio hecho en el Editor: guarda lo que le dio el GET, con la música al 0,8.
  const gemelo = proyectoPost('editor')
  const editor = (await editorGet(gemelo)).data
  const clips = Object.fromEntries(editor.clips.map((c) => [c.nombre, c]))
  const audios = editor.audios.map((a) => (a.id === 'dec-musica' ? { ...a, volumen: 0.8 } : a))
  const g = await pedir('/api/recortes', { proyecto: gemelo, recortes: { version: 2, clips, audios } })
  assert.equal(g.status, 200, JSON.stringify(g.data))
  const delEditor = guardado(gemelo)
  assert.deepEqual(doc.audios, delEditor.audios)
  // El MP4 ya trae ese audio quemado: el clip queda mudo, igual que al guardar desde el Editor.
  assert.deepEqual(doc.clips, delEditor.clips)
  assert.deepEqual(doc.clips['video-01'] && [doc.clips['video-01'].silencio, doc.clips['video-01'].volumen], [true, 0])

  // Y el Editor lo vuelve a abrir igual: las pistas guardadas, con la música al 0,8.
  const despues = (await editorGet(proyecto)).data
  assert.deepEqual(despues.audios, doc.audios)
  assert.deepEqual((await timelineLeer(proyecto)).data.audios, doc.audios)
})

test('un proyecto con pistas ya guardadas no cambia', opciones, async () => {
  const propia = {
    id: 'a-mia',
    nombre: 'Mía',
    src: 'public/audio/musica.wav',
    inicio: 0,
    fin: 1,
    en: 0,
    volumen: 1,
    silencio: false,
    fadeIn: 0,
    fadeOut: 0
  }
  const proyecto = proyectoPost('guardado', { version: 2, clips: {}, audios: [propia] })
  const antes = readFileSync(join(proyecto, 'recortes.json'), 'utf8')
  const linea = await timelineLeer(proyecto)
  assert.equal(linea.status, 200, JSON.stringify(linea.data))
  assert.deepEqual(
    linea.data.audios.map((a) => a.id),
    ['a-mia']
  )
  const r = await timelineAcciones(proyecto, { tipo: 'setVolume', audioId: 'dec-musica', volumen: 0.8 })
  assert.equal(r.status, 400)
  assert.match(r.data.error ?? '', /No existe pista de audio/)
  assert.equal(readFileSync(join(proyecto, 'recortes.json'), 'utf8'), antes)
})

test('la música abre con los fundidos de su envolvente hasta que la persona los cambia', opciones, async () => {
  // 2 s de música: entra en 0,5 s, sale en 0,4 y baja a la mitad bajo la voz, que dura lo mismo.
  const ganancia = Array.from({ length: 41 }, (_, i) => {
    const t = i * 0.05
    return Math.max(0, 0.5 * Math.min(1, t / 0.5, (2 - t) / 0.4))
  })
  const proyecto = proyectoPost('envolvente')
  const { voz, musica } = DECLARACION.sonido
  writeFileSync(
    join(proyecto, 'src', 'edicion.json'),
    JSON.stringify({ ...DECLARACION, sonido: { voz, musica: { ...musica, ganancia } } })
  )
  const deLaMusica = async () => {
    const m = (await editorGet(proyecto)).data.audios.find((a) => a.id === 'dec-musica')
    return [m?.fadeIn, m?.fadeOut, m?.ducking]
  }
  assert.deepEqual(await deLaMusica(), [0.5, 0.4, 0.5])
  // La persona le quita el fundido de entrada y el ducking: al volver, lo suyo manda sobre la declaración.
  const editor = (await editorGet(proyecto)).data
  const clips = Object.fromEntries(editor.clips.map((c) => [c.nombre, c]))
  const audios = editor.audios.map((a) => (a.id === 'dec-musica' ? { ...a, fadeIn: 0, ducking: 0 } : a))
  const g = await pedir('/api/recortes', { proyecto, recortes: { version: 2, clips, audios } })
  assert.equal(g.status, 200, JSON.stringify(g.data))
  assert.deepEqual(await deLaMusica(), [0, 0.4, undefined])
})

test('un proyecto de clips no toma las pistas de una declaración', opciones, async () => {
  const proyecto = join(trabajo, 'frutinovela', 'clips')
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  mkdirSync(join(proyecto, 'src'), { recursive: true })
  mkdirSync(join(proyecto, 'public', 'audio'), { recursive: true })
  cpSync(mp4, join(proyecto, 'clips', 'esc-01.mp4'))
  writeFileSync(join(proyecto, 'public', 'audio', 'musica.wav'), 'wav')
  writeFileSync(
    join(proyecto, 'src', 'edicion.json'),
    JSON.stringify({ ...DECLARACION, sonido: { musica: DECLARACION.sonido.musica } })
  )
  const linea = await timelineLeer(proyecto)
  assert.equal(linea.status, 200, JSON.stringify(linea.data))
  assert.deepEqual(linea.data.audios, [])
  assert.deepEqual((await editorGet(proyecto)).data.audios, [])
  const r = await timelineAcciones(proyecto, { tipo: 'setVolume', audioId: 'dec-musica', volumen: 0.8 })
  assert.equal(r.status, 400)
  assert.equal(existsSync(join(proyecto, 'recortes.json')), false)
})
