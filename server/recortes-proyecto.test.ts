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
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { SEGUNDOS_VIDEO } from '../shared/imagen-video.ts'
import { json, responderError } from './http.ts'
import { rutaPython } from './medios.ts'
import { fuentesDeProyecto, recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * El proyecto del Editor (issue 430), en lo que no cubrían los demás tests: qué archivos de la carpeta son sus videos,
 * qué dice `maestro.json`, dónde está ahora un audio guardado con otra ruta, qué se escribe solo con abrirlo, cuándo se
 * vuelve a medir y qué entra en la marca de lo guardado. Muchos MP4 son de mentira: ahí solo cuentan su nombre y su fecha.
 */

const APP = fileURLToPath(new URL('..', import.meta.url))
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(rutaPython(), ['--version']).error

/** Un `unir.py` de mentira: al editar un MP4 terminado deja en `--salida` su fuente con un byte de más. */
const UNIR = `import json, sys
if "--salida" in sys.argv:
    fuentes = json.load(open(sys.argv[sys.argv.index("--fuentes") + 1], encoding="utf-8"))
    with open(fuentes[0]["ruta"], "rb") as f, open(sys.argv[sys.argv.index("--salida") + 1], "wb") as sale:
        sale.write(f.read() + b"x")
`

let carpeta = ''
let base = ''
let api: ReturnType<typeof recortes>['api']
let cerrar = async () => {}

/** Escribe un archivo con su carpeta; lo que no es texto, como JSON. */
function escribir(dir: string, rel: string, contenido: unknown): string {
  const ruta = join(dir, rel)
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, typeof contenido === 'string' ? contenido : JSON.stringify(contenido))
  return ruta
}
const leer = (dir: string, rel: string) => JSON.parse(readFileSync(join(dir, rel), 'utf8'))
/** Le pone a un archivo una fecha fija, en segundos: una escritura que la conserva no se nota por la fecha. */
const fechar = (dir: string, rel: string, t: number) => utimesSync(join(dir, rel), t, t)
const barras = (ruta: string) => ruta.replaceAll('\\', '/')

/** Una carpeta de proyecto nueva dentro de la card, con estos archivos de mentira. */
function nuevo(nombre: string, ...archivos: string[]): string {
  const dir = join(carpeta, 'trabajo', nombre)
  mkdirSync(dir, { recursive: true })
  for (const f of archivos) escribir(dir, f, f)
  return dir
}
/** Lo mismo, con el clip de verdad (2 s) en `video`. */
function conVideo(nombre: string, video: string): string {
  const dir = nuevo(nombre)
  mkdirSync(dirname(join(dir, video)), { recursive: true })
  copyFileSync(join(carpeta, 'clip.mp4'), join(dir, video))
  return dir
}

async function pedir(ruta: string, cuerpo?: object) {
  const r = await fetch(`${base}${ruta}`, cuerpo && { method: 'POST', body: JSON.stringify(cuerpo) })
  return { status: r.status, data: await r.json() }
}
const abrir = async (proyecto: string, ruta = '') =>
  (await pedir(`/api/recortes${ruta}?proyecto=${encodeURIComponent(proyecto)}`)).data

/** Los nombres de las fuentes de un proyecto, con su modo delante. */
async function fuentes(dir: string) {
  const f = await fuentesDeProyecto(dir)
  return [f.modo, ...f.fuentes.map((x) => x.nombre)]
}

before(async () => {
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-proyecto-'))
  if (hay)
    execFileSync('ffmpeg', [
      ...['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=90x160:r=30:d=2'],
      ...['-f', 'lavfi', '-i', 'sine=duration=2', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'],
      join(carpeta, 'clip.mp4')
    ])
  escribir(carpeta, 'app/skills/video-base/scripts/unir.py', UNIR)
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'video-clips')
  assert.ok(card)
  const cards = [{ ...card, cwd: join(carpeta, 'trabajo') }]
  api = recortes(
    join(carpeta, 'app'),
    () => cards,
    {} as Sessions,
    () => false,
    () => '',
    undefined,
    { finalDe: () => undefined }
  ).api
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

/* ---------- Qué hay en la carpeta ---------- */

test('los MP4 terminados: los de `out/`, y si no hay, los de `out/redes/`; nunca los que están a medias', async () => {
  const dir = nuevo('terminados', 'out/_capa.mp4', 'out/borrador-1.mp4', 'out/Render-2.mp4', 'out/nota.txt')
  assert.deepEqual(await fuentes(dir), ['clips'])
  escribir(dir, 'out/redes/b.mp4', 'b')
  assert.deepEqual(await fuentes(dir), ['post', 'b'], 'el de redes se llama por su archivo aunque esté solo')
  escribir(dir, 'out/redes/a.mp4', 'a')
  escribir(dir, 'out/redes/_c.mp4', 'c')
  assert.deepEqual(await fuentes(dir), ['post', 'a', 'b'])
  assert.equal((await fuentesDeProyecto(dir)).salidaPost, join(dir, 'out', 'redes', 'a.mp4'))
  escribir(dir, 'out/final.MP4', 'f')
  assert.deepEqual(await fuentes(dir), ['post', 'video-01'], 'con uno en `out/`, los de redes no cuentan')
  escribir(dir, 'out/corto.mp4', 'c')
  assert.deepEqual(await fuentes(dir), ['post', 'corto', 'final'])
  const [uno] = (await fuentesDeProyecto(dir)).fuentes
  assert.deepEqual(uno, {
    nombre: 'corto',
    ruta: join(dir, 'out', 'corto.mp4'),
    duracion: 0,
    t: statSync(join(dir, 'out', 'corto.mp4')).mtimeMs,
    archivos: [barras(join(dir, 'out', 'corto.mp4'))]
  })
})

test('las escenas mandan sobre `out/`, en orden y solo las que se llaman como una', async () => {
  const dir = nuevo('escenas', 'out/final.mp4', 'clips/esc-02.mp4', 'clips/esc-01.mp4', 'clips/esc-01b.mp4')
  for (const f of ['clips/esc-03.mov', 'clips/toma.mp4']) escribir(dir, f, f)
  assert.deepEqual(await fuentes(dir), ['clips', 'esc-01', 'esc-02'])
  assert.equal((await fuentesDeProyecto(dir)).salidaPost, undefined)
})

test('las fuentes declaradas van detrás de las descubiertas, con lo que dura una imagen, y solo si están', async () => {
  const dir = nuevo('declaradas', 'out/final.mp4', 'imagenes/a.png', 'imagenes/b.png', 'videos/toma.mp4')
  mkdirSync(join(dir, 'videos', 'carpeta.mp4'))
  const doc = {
    version: 2,
    clips: { 'imagen-1': { hasta: 3.5 } },
    fuentes: [
      { id: 'imagen-1', ruta: 'imagenes/a.png', tipo: 'imagen' },
      { id: 'imagen-2', ruta: 'imagenes/b.png', tipo: 'imagen' },
      { id: 'video-1', ruta: 'videos/toma.mp4', tipo: 'video' },
      { id: 'video-2', ruta: 'videos/no-esta.mp4', tipo: 'video' },
      { id: 'video-3', ruta: 'videos/carpeta.mp4', tipo: 'video' },
      { id: 'video-01', ruta: 'videos/toma.mp4', tipo: 'video' }
    ]
  }
  assert.equal((await fuentesDeProyecto(dir)).declara, undefined)
  escribir(dir, 'recortes.json', doc)
  const f = await fuentesDeProyecto(dir)
  assert.equal(f.declara, true)
  assert.deepEqual(
    f.fuentes.map((x) => [x.nombre, x.tipo, x.duracion]),
    [
      ['video-01', undefined, 0],
      ['imagen-1', 'imagen', 3.5],
      ['imagen-2', 'imagen', SEGUNDOS_VIDEO.porDefecto],
      ['video-1', 'video', 0]
    ]
  )
})

test('un proyecto se abre con sus fuentes, con la clave vacía o con solo su copia sin editar', async () => {
  const dir = nuevo('se-abre', 'nota.txt')
  const estado = async () => (await pedir(`/api/recortes/estado?proyecto=${encodeURIComponent(dir)}`)).status
  assert.equal(await estado(), 404)
  escribir(dir, 'recortes.json', { version: 2, clips: {} })
  assert.equal(await estado(), 404)
  escribir(dir, 'recortes.json', { version: 2, clips: {}, fuentes: [] })
  assert.equal(await estado(), 200)
  rmSync(join(dir, 'recortes.json'))
  const fuente = { nombre: 'video-01', origen: 'out/final.mp4', maestro: 'revision/maestro-01.mp4', origenMtime: 1 }
  escribir(dir, 'revision/maestro.json', { modo: 'post', salida: 'out/final.mp4', fuentes: [fuente] })
  assert.equal(await estado(), 404, 'la copia que nombra tiene que estar')
  escribir(dir, 'revision/maestro-01.mp4', 'copia')
  assert.equal(await estado(), 200)
})

/* ---------- La copia sin editar ---------- */

test('`maestro.json` vale en esta carpeta venga de donde venga, y uno que no se entiende no cuenta', async () => {
  const dir = nuevo('maestro', 'out/final.mp4', 'revision/maestro-01.mp4')
  fechar(dir, 'out/final.mp4', 1000)
  const doc = (salida: string, mas: object = {}) => ({
    ...{ modo: 'post', salida, exportadoMtime: 1_000_000 },
    fuentes: [{ nombre: 'final', origen: salida, maestro: 'revision\\maestro-01.mp4', origenMtime: 1 }],
    ...mas
  })
  const que = async (contenido: unknown) => {
    escribir(dir, 'revision/maestro.json', contenido)
    const f = await fuentesDeProyecto(dir)
    assert.equal(f.salidaPost, join(dir, 'out', 'final.mp4'))
    return f.fuentes.map((x) => x.nombre).join()
  }
  // `final` es la copia sin editar; `video-01`, el MP4 de `out/`.
  for (const salida of ['C:\\Users\\ana\\nov\\out\\final.mp4', '/Users/ana/nov/out/final.mp4', 'out/final.mp4'])
    assert.equal(await que(doc(salida)), 'final', salida)
  assert.equal(await que(doc('/Users/ana/nov/otra/final.mp4')), 'video-01', 'no es un MP4 terminado')
  assert.equal(await que(doc('out/final.mp4', { modo: 'clips' })), 'video-01')
  assert.equal(await que(doc('out/final.mp4', { exportadoMtime: undefined })), 'video-01')
  assert.equal(await que(doc('out/final.mp4', { fuentes: [] })), 'video-01')
  assert.equal(await que('{'), 'video-01')
  assert.equal(await que(doc('out/final.mp4')), 'final')
  // La copia y el MP4 que salió de ella nombran el mismo video.
  assert.deepEqual(
    (await fuentesDeProyecto(dir)).fuentes[0].archivos,
    ['out/final.mp4', 'revision/maestro-01.mp4'].map((f) => barras(join(dir, f)))
  )
  // La fecha perdona 25 ms, y nada más.
  assert.equal(await que(doc('out/final.mp4', { exportadoMtime: 1_000_025 })), 'final')
  assert.equal(await que(doc('out/final.mp4', { exportadoMtime: 1_000_026 })), 'video-01')
  rmSync(join(dir, 'revision', 'maestro-01.mp4'))
  assert.equal(await que(doc('out/final.mp4')), 'video-01', 'sin la copia, el MP4')
})

test('el contenido de un MP4 se lee una vez, mientras no cambien su tamaño ni su fecha', async () => {
  const dir = nuevo('contenido', 'out/final.mp4', 'revision/maestro-01.mp4')
  const mp4 = escribir(dir, 'out/final.mp4', 'aaaa')
  fechar(dir, 'out/final.mp4', 1000)
  const sha256 = createHash('sha256').update(readFileSync(mp4)).digest('hex')
  const fuente = { nombre: 'final', origen: 'out/final.mp4', maestro: 'revision/maestro-01.mp4', origenMtime: 1 }
  const exportado = { bytes: 4, sha256 }
  escribir(dir, 'revision/maestro.json', {
    ...{ modo: 'post', salida: 'out/final.mp4', exportadoMtime: 5 },
    ...{ exportado, fuentes: [fuente] }
  })
  assert.deepEqual(await fuentes(dir), ['post', 'final'])
  escribir(dir, 'out/final.mp4', 'bbbb')
  fechar(dir, 'out/final.mp4', 1000)
  assert.deepEqual(await fuentes(dir), ['post', 'final'], 'con el mismo tamaño y fecha no se lee otra vez')
  fechar(dir, 'out/final.mp4', 1001)
  assert.deepEqual(await fuentes(dir), ['post', 'video-01'], 'con otra fecha, sí')
  escribir(dir, 'out/final.mp4', 'aaaa')
  fechar(dir, 'out/final.mp4', 1001.5)
  assert.deepEqual(await fuentes(dir), ['post', 'final'])
})

/* ---------- Dónde está ahora cada audio ---------- */

test('un audio con la ruta de una carpeta de antes pasa a su lugar en esta; el de otro sitio se queda', async () => {
  const dir = nuevo('rutas', 'clips/esc-01.mp4', 'audio/suya.wav', 'audio/medio-0123456789abcdef.wav')
  escribir(dir, 'revision/exportar.clave', { salida: 'C:\\Users\\Ana\\nov\\out\\final.mp4' })
  escribir(dir, 'revision/maestro.json', { salida: '/home/ana/nov/out/final.mp4' })
  // La carpeta de antes puede estar dentro de otra también de antes: vale la más larga. Una unidad sola no es ninguna.
  escribir(dir, 'revision/carpetas.json', { carpetas: ['/home/ana', '/home/ana/nov/copia', 7, 'D:', '/'] })
  const casos = {
    'audio/a.wav': 'audio/a.wav',
    'c:/users/ANA/nov/audio/a.wav': 'audio/a.wav',
    'C:\\Users\\Ana\\nov\\audio\\..\\musica\\b.wav': 'musica/b.wav',
    'C:/Users/Ana/nov/../fuera/a.wav': 'C:/Users/Ana/nov/../fuera/a.wav',
    '/home/ana/nov/audio/a.wav': 'audio/a.wav',
    '/home/ana/nov/copia/audio/a.wav': 'audio/a.wav',
    '/home/ana/novela/a.wav': 'novela/a.wav',
    '/HOME/ana/nov/audio/a.wav': '/HOME/ana/nov/audio/a.wav',
    'D:/audio/a.wav': 'D:/audio/a.wav',
    '/otro/audio/a.wav': '/otro/audio/a.wav',
    '/otro/audio/suya.wav': '/otro/audio/suya.wav',
    '/otro/audio/medio-0123456789abcdef.wav': 'audio/medio-0123456789abcdef.wav',
    '/otro/audio/medio-ffffffffffffffff.wav': '/otro/audio/medio-ffffffffffffffff.wav',
    [barras(join(dir, 'audio', 'a.wav'))]: 'audio/a.wav'
  }
  const audios = Object.keys(casos).map((src, i) => ({ id: `a-${i}`, nombre: 'Audio', src, inicio: 0, fin: 1, en: 0 }))
  escribir(dir, 'recortes.json', { version: 2, clips: {}, audios })
  const esperado = Object.values(casos)
  const srcs = (d: { audios: { src: string }[] }) => d.audios.map((a) => a.src)
  assert.deepEqual(srcs(await abrir(dir)), esperado, 'el GET')
  assert.deepEqual(srcs(await abrir(dir, '/timeline')), esperado, 'el agente')
  const r = await pedir('/api/recortes', { proyecto: dir, recortes: { version: 2, clips: {}, audios } })
  assert.deepEqual(srcs(r.data), esperado, 'lo que se guarda')
  assert.deepEqual(srcs(leer(dir, 'recortes.json')), esperado)
})

test('el audio separado de un clip también dice de qué carpeta viene; una música suelta, no', async () => {
  const dir = nuevo('separado', 'clips/esc-01.mp4', 'videos/toma.mp4', 'out/final.mp4')
  const audio = (id: string, src: string, origenClip?: string) => ({ id, src, origenClip, inicio: 0, fin: 1, en: 0 })
  const srcs = async (audios: object[], clips: object = {}) => {
    const declaradas = [{ id: 'video-1', ruta: 'videos/toma.mp4', tipo: 'video' }]
    escribir(dir, 'recortes.json', { version: 2, clips, fuentes: declaradas, audios })
    return (await abrir(dir)).audios.map((a: { src: string }) => a.src)
  }
  const musica = audio('m', '/antes/nov/audio/m.wav')
  assert.deepEqual(await srcs([musica, audio('s', '/antes/nov/clips/esc-01.mp4')]), [
    '/antes/nov/audio/m.wav',
    '/antes/nov/clips/esc-01.mp4'
  ])
  const lugares = ['audio/m.wav', 'clips/esc-01.mp4']
  assert.deepEqual(await srcs([musica, audio('s', '/antes/nov/clips/esc-01.mp4', 'esc-01')]), lugares)
  // El de un MP4 terminado, solo si está aquí y si la pista salió de un clip.
  const mp4 = '/antes/nov/out/final.mp4'
  assert.deepEqual(await srcs([musica, audio('s', mp4)]), ['/antes/nov/audio/m.wav', mp4])
  assert.deepEqual(await srcs([musica, audio('s', mp4, 'final')]), ['audio/m.wav', 'out/final.mp4'])
  const otro = '/antes/nov/out/no-esta.mp4'
  assert.deepEqual(await srcs([musica, audio('s', otro, 'no-esta')]), ['/antes/nov/audio/m.wav', otro])
  // El de una copia es el de su clip, y el de una fuente declarada, el de su archivo.
  const copia = { 'esc-01~2': { fuente: 'esc-01' } }
  assert.deepEqual(await srcs([musica, audio('s', '/antes/nov/clips/esc-01.mp4', 'esc-01~2')], copia), lugares)
  assert.deepEqual(await srcs([musica, audio('s', '/antes/nov/videos/toma.mp4', 'video-1')]), [
    'audio/m.wav',
    'videos/toma.mp4'
  ])
})

/* ---------- Lo que se escribe solo con abrir ---------- */

/** Un proyecto armado a mano que se guardó con su propio export en la línea (issue 344). */
function afectado(nombre: string): string {
  const dir = nuevo(nombre, 'out/final.mp4', 'imagenes/foto.png')
  escribir(dir, 'revision/transcripcion.txt', 'foto (0.0-2.0 s, de 2.0): (sin voz)\n')
  escribir(dir, 'recortes.json', {
    ...{ version: 2, clips: { 'imagen-1': { hasta: 2 }, 'video-01': { volumen: 0.4 } } },
    ...{ fuentes: [{ id: 'imagen-1', ruta: 'imagenes/foto.png', tipo: 'imagen' }], orden: ['video-01', 'imagen-1'] }
  })
  return dir
}

test('el export propio se quita al abrir, antes de la marca de lo guardado, y una sola vez', async () => {
  const dir = afectado('propio-get')
  const d = await abrir(dir)
  assert.deepEqual(leer(dir, 'recortes.json').orden, ['imagen-1'])
  assert.deepEqual(
    d.clips.map((c: { nombre: string }) => c.nombre),
    ['imagen-1']
  )
  fechar(dir, 'recortes.json', 1000)
  assert.equal((await abrir(dir)).huella, d.huella, 'la marca es ya la del archivo limpio')
  assert.equal(statSync(join(dir, 'recortes.json')).mtimeMs, 1_000_000, 'la segunda vez no se escribe')
  const guardar = { proyecto: dir, huella: d.huella, recortes: { version: 2, clips: { 'imagen-1': { hasta: 2 } } } }
  assert.equal((await pedir('/api/recortes', guardar)).status, 200, 'y el primer guardado no choca')
  // Lo quita cualquier petición que abre el proyecto, no solo el GET.
  const otro = afectado('propio-estado')
  await abrir(otro, '/estado')
  assert.deepEqual(Object.keys(leer(otro, 'recortes.json').clips), ['imagen-1'])
})

test('lo que se guarda mientras se mide para quitar el export propio no se pierde', { skip: !hay }, async () => {
  const dir = afectado('propio-carrera')
  const url = new URL(`http://localhost/api/recortes/estado?proyecto=${encodeURIComponent(dir)}`)
  const res = { writeHead: () => res, end: () => res } as unknown as ServerResponse
  const contestada = api({ method: 'GET', headers: {} } as IncomingMessage, res, url)
  // Ya leyó el documento y espera a ffprobe, que es otro programa: lo de aquí entra en medio.
  await new Promise((listo) => setImmediate(listo))
  const doc = leer(dir, 'recortes.json')
  assert.deepEqual(doc.orden, ['video-01', 'imagen-1'], 'todavía no se quitó')
  escribir(dir, 'recortes.json', { ...doc, formato: 'horizontal' })
  await contestada
  const { orden, formato } = leer(dir, 'recortes.json')
  assert.deepEqual([orden, formato], [['imagen-1'], 'horizontal'])
})

test('un proyecto que nunca tomó su export no se reescribe al abrirlo', async () => {
  const dir = afectado('propio-limpio')
  const doc = leer(dir, 'recortes.json')
  escribir(dir, 'recortes.json', { ...doc, orden: ['imagen-1'], clips: { 'imagen-1': { hasta: 2 } }, deOtraVersion: 1 })
  const antes = readFileSync(join(dir, 'recortes.json'), 'utf8')
  await abrir(dir)
  await abrir(dir, '/timeline')
  assert.equal(readFileSync(join(dir, 'recortes.json'), 'utf8'), antes)
  assert.ok(!existsSync(join(dir, 'revision', 'carpetas.json')), 'ni se apuntan carpetas de antes: eso es del export')
})

/* ---------- La medida guardada y la marca ---------- */

/** El `desde` del primer clip en el GET. */
const desde = async (dir: string) => (await abrir(dir)).clips[0].desde
/** Un `recortes.json` con ese `desde`, siempre con la misma fecha: por la fecha, parece que no cambió. */
function conDesde(dir: string, clip: string, d: number) {
  escribir(dir, 'recortes.json', { version: 2, clips: { [clip]: { desde: d } } })
  fechar(dir, 'recortes.json', 1000)
}

test('los clips se miden otra vez si cambia la fecha de uno o de lo que se lee con ellos', { skip: !hay }, async () => {
  const dir = conVideo('medida', 'clips/esc-01.mp4')
  const cambia = {
    'recortes.json': () => fechar(dir, 'recortes.json', 1001),
    'el clip': () => fechar(dir, 'clips/esc-01.mp4', 1002),
    'transcripcion.txt': () => escribir(dir, 'revision/transcripcion.txt', 'nada'),
    'transcripcion-clips.json': () => escribir(dir, 'revision/transcripcion-clips.json', {})
  }
  for (const [que, cambiar] of Object.entries(cambia)) {
    conDesde(dir, 'esc-01', 0.1)
    assert.equal(await desde(dir), 0.1)
    conDesde(dir, 'esc-01', 0.2)
    assert.equal(await desde(dir), 0.1, 'nada cambió de fecha: vale lo medido')
    cambiar()
    assert.equal(await desde(dir), 0.2, `cambió ${que}`)
    fechar(dir, 'recortes.json', 1002)
    await desde(dir)
  }
})

test('guardar, una acción del agente y un export olvidan lo medido, aunque la fecha no lo diga', {
  skip: !hay
}, async () => {
  const dir = conVideo('olvidar', 'clips/esc-01.mp4')
  conDesde(dir, 'esc-01', 0.1)
  assert.equal(await desde(dir), 0.1)
  await pedir('/api/recortes', { proyecto: dir, recortes: { version: 2, clips: { 'esc-01': { desde: 0.2 } } } })
  fechar(dir, 'recortes.json', 1000)
  assert.equal(await desde(dir), 0.2, 'guardar')
  conDesde(dir, 'esc-01', 0.3)
  assert.equal(await desde(dir), 0.2)
  const accion = { tipo: 'addText', texto: 'Hola', desde: 0, hasta: 1 }
  assert.equal((await pedir('/api/recortes/acciones', { proyecto: dir, accion })).status, 200)
  fechar(dir, 'recortes.json', 1000)
  assert.equal(await desde(dir), 0.3, 'una acción que cambia el documento')

  const post = conVideo('olvidar-export', 'out/final.mp4')
  const exportar = async () => {
    assert.equal((await pedir('/api/recortes/rearmar', { proyecto: post })).status, 200)
    let e = await abrir(post, '/estado')
    for (let i = 0; i < 600 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 25))
      e = await abrir(post, '/estado')
    }
    assert.equal(e.estado, 'listo', e.log)
  }
  conDesde(post, 'video-01', 0.1)
  await exportar()
  assert.equal(await desde(post), 0.1)
  conDesde(post, 'video-01', 0.2)
  assert.equal(await desde(post), 0.1)
  await exportar()
  assert.equal(await desde(post), 0.2, 'un export que sale bien')
})

test('la voz de una escena sale en cuanto está su MP4, sin medir otra vez', { skip: !hay }, async () => {
  const dir = conVideo('voz', 'clips/esc-01.mp4')
  const voz = async () => (await abrir(dir)).clips[0].voz
  escribir(dir, 'voces/esc-01.json', [{ quien: 'ana', texto: 'Hola' }])
  escribir(dir, 'revision/esc-01-voz.mp4', 'voz')
  assert.equal(await voz(), undefined, 'sin elenco no hay voz')
  escribir(dir, 'voces/personajes.json', { ana: 'es-MX-DaliaNeural' })
  assert.equal(await voz(), 'revision/esc-01-voz.mp4')
  rmSync(join(dir, 'revision', 'esc-01-voz.mp4'))
  assert.equal(await voz(), undefined)
  escribir(dir, 'revision/esc-01-voz.mp4', 'voz')
  rmSync(join(dir, 'voces', 'esc-01.json'))
  assert.equal(await voz(), undefined)
})

test('la marca de lo guardado es del contenido: la edición, lo declarado, las capas y las voces', async () => {
  const dir = nuevo('marca', 'clips/esc-01.mp4')
  const marca = async () => (await abrir(dir)).huella
  // Con otra cuenta, una página abierta al actualizar la app daría 409 sin que nadie cambiara nada.
  const cuenta = (...partes: string[]) => createHash('sha256').update(partes.join('')).digest('hex').slice(0, 16)
  const src = join('src', 'edicion.json')
  assert.equal(await marca(), cuenta('\0recortes.json\0', `\0${src}\0`, '{}'))
  escribir(dir, 'recortes.json', '{"version":2,"clips":{}}')
  escribir(dir, 'src/edicion.json', '{"fps":30}')
  escribir(dir, 'public/edicion.json', { capas: { 'txt-1': { texto: 'Hola' } }, escenas: [1] })
  escribir(dir, 'voces/personajes.json', '{"ana":"es-MX-DaliaNeural"}')
  escribir(dir, 'voces/esc-01.json', '[]')
  const llena = cuenta(
    ...['{"version":2,"clips":{}}', '\0recortes.json\0', '{"fps":30}', `\0${src}\0`, '{"txt-1":{"texto":"Hola"}}'],
    ...['[]', `\0${join('voces', 'esc-01.json')}\0`],
    ...['{"ana":"es-MX-DaliaNeural"}', `\0${join('voces', 'personajes.json')}\0`]
  )
  assert.equal(await marca(), llena)
  fechar(dir, 'recortes.json', 1000)
  escribir(dir, 'voces/nota.txt', 'nada')
  escribir(dir, 'public/edicion.json', { capas: { 'txt-1': { texto: 'Hola' } }, escenas: [2] })
  assert.equal(await marca(), llena, 'ni la fecha ni lo que el Editor no guarda')
  for (const [f, contenido] of [
    ['recortes.json', '{"version":2,"clips":{} }'],
    ['src/edicion.json', '{"fps":25}'],
    ['public/edicion.json', { capas: { 'txt-1': { texto: 'Adiós' } } }],
    ['voces/esc-01.json', '[ ]'],
    ['voces/esc-02.json', '[]']
  ] as const) {
    const antes = await marca()
    escribir(dir, f, contenido)
    assert.notEqual(await marca(), antes, f)
  }
})

/* ---------- El documento ---------- */

test('cada ajuste guardado de un clip sale en el GET, y sin ajuste salen los de siempre', { skip: !hay }, async () => {
  const dir = conVideo('ajustes', 'clips/esc-01.mp4')
  copyFileSync(join(carpeta, 'clip.mp4'), join(dir, 'clips', 'esc-02.mp4'))
  const ajuste = {
    ...{ desde: 0.2, hasta: 1.8, quita: [[0.5, 0.7]], transicion: 'zoom', transicionDur: 0.9 },
    ...{
      transicionParams: { fuerza: 0.8 },
      cortes: [{ t: 1, transicion: 'fade' }],
      velocidad: 1.5,
      reversa: true,
      congelarEn: 1.2
    },
    ...{ crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, color: { brillo: 0.1 }, keyframes: [{ t: 0.5, escala: 1.2 }] },
    ...{ volumen: 0.5, silencio: true, audioSeparado: true, audioOffset: 0.3, fadeIn: 0.1, fadeOut: 0.2 }
  }
  await pedir('/api/recortes', { proyecto: dir, recortes: { version: 2, clips: { 'esc-01': ajuste } } })
  const guardado = leer(dir, 'recortes.json').clips['esc-01']
  for (const k of Object.keys(ajuste)) assert.ok(k in guardado, `se guardó ${k}`)
  const [uno, dos] = (await abrir(dir)).clips
  for (const [k, v] of Object.entries(guardado)) assert.deepEqual(uno[k], v, k)
  const suyo = (f: string) => join(dir, 'clips', f)
  assert.deepEqual(dos, {
    ...{ nombre: 'esc-02', ruta: barras(suyo('esc-02.mp4')), src: 'clips/esc-02.mp4', duracion: 2 },
    mtime: Math.round(statSync(suyo('esc-02.mp4')).mtimeMs),
    ...{ desde: 0, hasta: 0, transicion: '', quita: [], cortes: [] },
    ...{ volumen: 1, silencio: false, audioSeparado: false, fadeIn: 0, fadeOut: 0 }
  })
})

test('una acción del agente guarda el documento entero: lo que no toca sigue igual', { skip: !hay }, async () => {
  const dir = conVideo('entero', 'clips/esc-01.mp4')
  escribir(dir, 'imagenes/foto.png', 'foto')
  const doc = {
    ...{ version: 2, clips: { 'esc-01': { desde: 0.5 }, 'esc-01~2': { fuente: 'esc-01', hasta: 1 } } },
    ...{ orden: ['esc-01~2', 'esc-01'], formato: 'horizontal', exportar: { resolucion: '720p', fps: 24 } },
    fuentes: [{ id: 'imagen-1', ruta: 'imagenes/foto.png', tipo: 'imagen' }],
    imagenes: [{ id: 'img-1', src: 'imagenes/foto.png', desde: 0, hasta: 1, x: 0.5, y: 0.5, ancho: 0.5 }],
    efectos: [{ id: 'ef-1', tipo: 'vineta', desde: 0, hasta: 1 }],
    subEstilo: { tamano: 60 },
    ...{ pistaVideo: { bloqueada: true }, pistaAudio: { oculta: true }, audioPistas: { 0: { silenciada: true } } }
  }
  await pedir('/api/recortes', { proyecto: dir, recortes: doc })
  const antes = leer(dir, 'recortes.json')
  for (const k of Object.keys(doc)) assert.ok(k in antes, `se guardó ${k}`)
  assert.ok(!('subtitulos' in antes))
  const accion = { tipo: 'addText', texto: 'Hola', desde: 0, hasta: 1 }
  assert.equal((await pedir('/api/recortes/acciones', { proyecto: dir, accion })).status, 200)
  const { textos, ...resto } = leer(dir, 'recortes.json')
  assert.equal(textos.length, 1)
  assert.deepEqual(resto, antes, 'sin la clave de los subtítulos, sigue sin ella')
})

test('un `recortes.json` roto se abre como uno sin nada guardado', { skip: !hay }, async () => {
  const dir = conVideo('roto', 'clips/esc-01.mp4')
  const vacio = await abrir(dir, '/timeline')
  escribir(dir, 'recortes.json', '{"version":2,')
  assert.deepEqual(await abrir(dir, '/timeline'), vacio)
  assert.equal((await abrir(dir)).clips[0].desde, 0)
  assert.equal(readFileSync(join(dir, 'recortes.json'), 'utf8'), '{"version":2,', 'y no se toca')
})

test('las tiras son de los videos: una imagen declarada no tiene', { skip: !hay }, async () => {
  const dir = conVideo('tiras', 'clips/esc-01.mp4')
  escribir(dir, 'imagenes/foto.png', 'foto')
  const foto = { id: 'imagen-1', ruta: 'imagenes/foto.png', tipo: 'imagen' }
  escribir(dir, 'recortes.json', { version: 2, clips: {}, fuentes: [foto] })
  const { fuentes } = await abrir(dir, '/tiras')
  assert.match(JSON.stringify(fuentes), /esc-01/)
  assert.doesNotMatch(JSON.stringify(fuentes), /imagen-1|foto/)
})

/* ---------- Varios MP4 en una carpeta ---------- */

test('lo editado con un solo MP4 pasa al que estaba al guardar; si estaban los dos, no se adivina', {
  skip: !hay
}, async () => {
  const caso = async (nombre: string, tDos: number) => {
    const dir = conVideo(nombre, 'out/uno.mp4')
    copyFileSync(join(carpeta, 'clip.mp4'), join(dir, 'out', 'dos.mp4'))
    fechar(dir, 'out/uno.mp4', 1000)
    escribir(dir, 'recortes.json', { version: 2, clips: { 'video-01': { desde: 0.5 } } })
    fechar(dir, 'recortes.json', 2000)
    fechar(dir, 'out/dos.mp4', tDos)
    const d = await abrir(dir)
    assert.deepEqual([d.video, d.videos.length, d.proyecto], ['dos', 2, join(dir, 'editor', 'dos')])
    return ['uno', 'dos'].map((v) => leer(dir, join('editor', v, 'recortes.json')).clips[v]?.desde)
  }
  assert.deepEqual(await caso('reparto-uno', 3000), [0.5, undefined])
  assert.deepEqual(await caso('reparto-nadie', 1500), [undefined, undefined])
})
