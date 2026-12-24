import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  truncateSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { after, test } from 'node:test'
import type { VideoParaImagen } from '../shared/recortes.ts'
import type { Card, ServerPush, SessionMeta } from '../shared/types.ts'
import { limpiarCopias } from './biblioteca-medios.ts'
import { responderError } from './http.ts'
import { recortes } from './recortes.ts'
import { apuntarEnviada, imagenesEnviadas, leerEnviadas, quitarEnviada } from './recortes/enviadas.ts'
import type { Sessions } from './sessions.ts'

/*
 * «Usar en video» (Spec 23.7): una imagen de la biblioteca, del estudio o de un chat, copiada a un video del Editor. Lo
 * que se manda se apunta aparte y la limpieza lo respeta; la imagen de la biblioteca nunca cambia.
 */

const hayFfmpeg = spawnSync('ffprobe', ['-version']).status === 0 && spawnSync('ffmpeg', ['-version']).status === 0
const carpetas: string[] = []
after(() => {
  for (const c of carpetas) rmSync(c, { recursive: true, force: true })
})
function temporal(): string {
  const c = mkdtempSync(join(tmpdir(), 'hermit-enviadas-'))
  carpetas.push(c)
  return c
}

const A = 'medio-00000000000000aa.png'
const B = 'medio-00000000000000bb.jpg'

/** Un proyecto con estas copias en `imagenes/` y un `recortes.json` vacío. */
function conCopias(...copias: string[]): string {
  const proyecto = temporal()
  mkdirSync(join(proyecto, 'imagenes'))
  for (const c of copias) writeFileSync(join(proyecto, 'imagenes', c), c)
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, fuentes: [] }))
  return proyecto
}

/** Una imagen de verdad, hecha aquí. */
function dibujar(ruta: string, color: string) {
  const r = spawnSync('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=48x32`, '-frames:v', '1'],
    ...['-update', '1', ruta]
  ])
  assert.equal(r.status, 0, String(r.stderr))
}

test('la limpieza al abrir deja las mandadas que nadie usa; quitadas, se borran', async () => {
  const proyecto = conCopias(A, B)
  assert.equal(apuntarEnviada(proyecto, A, 'Gato'), true)
  assert.deepEqual(await limpiarCopias(proyecto), [B])
  assert.deepEqual(imagenesEnviadas(proyecto), [{ nombre: 'Gato', src: `imagenes/${A}` }])

  assert.equal(quitarEnviada(proyecto, `imagenes/${A}`), true)
  assert.deepEqual(imagenesEnviadas(proyecto), [])
  assert.ok(existsSync(join(proyecto, 'imagenes', A)), 'quitarla no borra su copia: la línea o el deshacer la usan')
  assert.deepEqual(await limpiarCopias(proyecto), [A])
  assert.equal(quitarEnviada(proyecto, `imagenes/${A}`), false)
})

test('quitada pero en la línea de tiempo: su copia se queda', async () => {
  const proyecto = conCopias(A)
  apuntarEnviada(proyecto, A, 'Gato')
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({ version: 2, clips: {}, fuentes: [{ id: 'x', ruta: `imagenes/${A}`, tipo: 'imagen' }] })
  )
  quitarEnviada(proyecto, `imagenes/${A}`)
  assert.deepEqual(await limpiarCopias(proyecto), [])
})

test('con la lista dañada no se borra ninguna copia, se siguen viendo y mandar otra la arregla', async () => {
  for (const roto of ['{"medio-', '[]', 'null', '']) {
    const proyecto = conCopias(A, B)
    writeFileSync(join(proyecto, 'imagenes', 'enviadas.json'), roto)
    assert.deepEqual(await limpiarCopias(proyecto), [], roto)
    assert.equal(imagenesEnviadas(proyecto).length, 2, roto)
    apuntarEnviada(proyecto, A, 'Gato')
    const lista = JSON.parse(readFileSync(join(proyecto, 'imagenes', 'enviadas.json'), 'utf8'))
    assert.deepEqual(Object.keys(lista).sort(), [A, B])
    assert.equal(lista[A].nombre, 'Gato')
  }
})

test('una apuntada sin su copia no se enseña, y un nombre que no es de una copia no cuenta', () => {
  const proyecto = conCopias(A)
  writeFileSync(join(proyecto, 'secreto.png'), 'x')
  writeFileSync(
    join(proyecto, 'imagenes', 'enviadas.json'),
    JSON.stringify({
      [A]: { nombre: 'Gato', t: 1 },
      [B]: { nombre: 'Perro', t: 2 },
      '../secreto.png': { nombre: 'No' }
    })
  )
  assert.deepEqual(
    imagenesEnviadas(proyecto).map((i) => i.nombre),
    ['Gato']
  )
  assert.deepEqual(Object.keys(leerEnviadas(proyecto)).sort(), [A, B])
})

type Respuesta = {
  error?: string
  yaEstaba?: boolean
  proyecto?: string
  imagen?: { nombre: string; src: string }
  imagenes?: { nombre: string; src: string }[]
  videos?: VideoParaImagen[]
}

/** La API con unos videos, un chat de imágenes y un estudio en `app/data/imagenes`. */
async function api(t: { after(fn: () => Promise<void>): void }) {
  const raiz = temporal()
  const app = join(raiz, 'app')
  const estudio = join(app, 'data', 'imagenes')
  const videos = join(raiz, 'videos')
  const chat = join(raiz, 'imagenes', 'tanda')
  for (const d of [estudio, videos, chat]) mkdirSync(d, { recursive: true })
  const cards = [
    {
      id: 'manual',
      title: 'Video manual',
      produce: 'video',
      cwd: videos,
      etapas: [{ nombre: 'Video', fase: 'video' }]
    },
    { id: 'imagenes', title: 'Imágenes', produce: 'imagen', cwd: join(raiz, 'imagenes') }
  ] as unknown as Card[]
  const hilos: SessionMeta[] = []
  const avisos: ServerPush[] = []
  const sessions = { list: () => hilos, meta: (id: string) => hilos.find((h) => h.id === id) } as unknown as Sessions
  const editor = recortes(
    app,
    () => cards,
    sessions,
    () => false,
    () => '',
    (m) => avisos.push(m)
  )
  const servidor = createServer((req, res) => {
    editor.api(req, res, new URL(req.url ?? '/', 'http://localhost')).then(
      (atendida) => atendida || res.writeHead(404).end('{}'),
      (e) => responderError(res, e)
    )
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  t.after(async () => {
    servidor.closeAllConnections()
    await new Promise((listo) => servidor.close(listo))
  })
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/recortes/enviadas`
  const pedir = async (ruta: string, datos?: object) => {
    const r = await fetch(base + ruta, datos ? { method: 'POST', body: JSON.stringify(datos) } : undefined)
    return { status: r.status, datos: (await r.json()) as Respuesta }
  }
  /** Un hilo con su carpeta; `documento: null`, una carpeta sin nada que el Editor abra. */
  const hilo = (id: string, updatedAt: number, documento: object | null = { version: 2, clips: {}, fuentes: [] }) => {
    const carpeta = join(videos, id)
    mkdirSync(carpeta, { recursive: true })
    if (documento) {
      writeFileSync(join(carpeta, 'recortes.json'), JSON.stringify(documento))
      utimesSync(join(carpeta, 'recortes.json'), 1, 1)
    }
    hilos.push({ id, cardId: 'manual', title: `Hilo ${id}`, cwd: videos, carpeta: id, updatedAt } as SessionMeta)
    return carpeta
  }
  /** Una imagen del estudio, como las guarda `server/flow`: un PNG también se llama `.jpg`. */
  const deEstudio = (n: number, color: string, datos: object = { prompt: 'Un gato azul' }) => {
    const id = `${1700000000000 + n}-${String(n).padStart(12, '0')}`
    dibujar(join(estudio, 'tmp.png'), color)
    writeFileSync(join(estudio, `${id}.jpg`), readFileSync(join(estudio, 'tmp.png')))
    writeFileSync(join(estudio, `${id}.jpg.huella`), 'huella')
    writeFileSync(join(estudio, `${id}.json`), JSON.stringify(datos))
    return { id, ruta: join(estudio, `${id}.jpg`) }
  }
  return { raiz, estudio, videos, chat, hilos, avisos, pedir, hilo, deEstudio }
}

test('mandar una del estudio y una de un chat: se copian una vez, la original no cambia y el video no la necesita', {
  skip: !hayFfmpeg
}, async (t) => {
  const { chat, avisos, pedir, hilo, deEstudio } = await api(t)
  const proyecto = hilo('uno', 1)
  const antesLinea = readFileSync(join(proyecto, 'recortes.json'))
  const gato = deEstudio(1, 'blue')
  const original = readFileSync(gato.ruta)
  const fecha = statSync(gato.ruta).mtimeMs

  const r = await pedir('', { sesion: 'uno', origen: 'estudio', id: gato.id })
  assert.equal(r.status, 200, String(r.datos.error))
  assert.equal(r.datos.yaEstaba, false)
  assert.equal(r.datos.imagen?.nombre, 'Un gato azul')
  assert.match(r.datos.imagen?.src ?? '', /^imagenes\/medio-[0-9a-f]{16}\.png$/, 'la extensión dice lo que es')
  const copia = join(proyecto, r.datos.imagen?.src ?? '')
  assert.deepEqual(readFileSync(copia), original)
  assert.equal(avisos.length, 1)

  const otra = await pedir('', { sesion: 'uno', origen: 'estudio', id: gato.id })
  assert.equal(otra.datos.yaEstaba, true)
  assert.equal(otra.datos.imagen?.src, r.datos.imagen?.src)

  dibujar(join(chat, 'perro.png'), 'red')
  assert.equal((await pedir('', { sesion: 'uno', origen: 'chat', id: join(chat, 'perro.png') })).status, 200)
  const lista = await pedir('?sesion=uno')
  assert.equal(lista.datos.proyecto, proyecto)
  assert.deepEqual(lista.datos.imagenes?.map((i) => i.nombre).sort(), ['Un gato azul', 'perro'])
  assert.equal(readdirSync(join(proyecto, 'imagenes')).length, 3, 'dos copias y la lista, sin temporales')

  assert.deepEqual(readFileSync(gato.ruta), original)
  assert.equal(statSync(gato.ruta).mtimeMs, fecha)
  assert.deepEqual(readFileSync(join(proyecto, 'recortes.json')), antesLinea, 'nada entra en la línea de tiempo')
  // Borrada de la biblioteca, la del video sigue.
  rmSync(gato.ruta)
  assert.deepEqual(await limpiarCopias(proyecto), [])
  assert.deepEqual(readFileSync(copia), original)

  assert.equal((await pedir('/quitar', { sesion: 'uno', src: r.datos.imagen?.src })).status, 200)
  assert.equal((await pedir('?sesion=uno')).datos.imagenes?.length, 1)
  assert.equal((await pedir('/quitar', { sesion: 'uno', src: r.datos.imagen?.src })).status, 404)
})

test('una dañada, borrada o enorme, o un video que ya no está: un mensaje claro y nada a medias', {
  skip: !hayFfmpeg
}, async (t) => {
  const { chat, avisos, pedir, hilo, deEstudio } = await api(t)
  const proyecto = hilo('uno', 1)
  const mala = deEstudio(1, 'blue')
  writeFileSync(mala.ruta, 'esto no es una imagen')
  const enorme = deEstudio(2, 'red')
  truncateSync(enorme.ruta, 100_000_001)
  const borrada = deEstudio(3, 'green')
  rmSync(borrada.ruta)
  const buena = deEstudio(4, 'yellow')
  const manda = (id: string, sesion = 'uno', origen = 'estudio') => pedir('', { sesion, origen, id })

  const casos: [Awaited<ReturnType<typeof manda>>, number, RegExp][] = [
    [await manda(mala.id), 400, /dañada/],
    [await manda(enorme.id), 413, /100 MB/],
    [await manda(borrada.id), 404, /ya no está/],
    [await manda(join(chat, 'no-hay.png'), 'uno', 'chat'), 404, /ya no está/],
    [await manda(buena.id, 'otro'), 404, /video ya no está/]
  ]
  for (const [r, status, texto] of casos) {
    assert.equal(r.status, status, String(r.datos.error))
    assert.match(r.datos.error ?? '', texto)
  }
  assert.equal(existsSync(join(proyecto, 'imagenes')), false)
  assert.equal(avisos.length, 0)
  assert.equal(statSync(enorme.ruta).size, 100_000_001)
})

test('las rutas no leen ni tocan nada fuera de la biblioteca y de los videos', { skip: !hayFfmpeg }, async (t) => {
  const { raiz, estudio, pedir, hilo, deEstudio } = await api(t)
  const proyecto = hilo('uno', 1)
  const buena = deEstudio(1, 'blue')
  const suelta = join(raiz, 'suelta.png')
  dibujar(suelta, 'red')
  // Sin su `.huella`, el estudio tampoco la enseña.
  writeFileSync(join(estudio, '1700000000009-aaaaaaaaaaaa.jpg'), readFileSync(suelta))
  const fuera = join(raiz, 'fuera')
  mkdirSync(fuera)
  writeFileSync(join(fuera, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, fuentes: [] }))

  for (const id of ['../../../suelta', `../imagenes/${buena.id}`, '1700000000009-aaaaaaaaaaaa', ''])
    assert.equal((await pedir('', { sesion: 'uno', origen: 'estudio', id })).status, 404, id)
  for (const id of [suelta, buena.ruta, join(proyecto, 'recortes.json')])
    assert.equal((await pedir('', { sesion: 'uno', origen: 'chat', id })).status, 404, id)
  assert.equal((await pedir('', { proyecto: fuera, origen: 'estudio', id: buena.id })).status, 404)
  assert.equal((await pedir('', { sesion: 'uno', video: '../fuera', origen: 'estudio', id: buena.id })).status, 404)
  assert.equal((await pedir(`?proyecto=${encodeURIComponent(fuera)}`)).status, 404)
  assert.equal((await pedir('/quitar', { proyecto: fuera, src: `imagenes/${A}` })).status, 404)
  assert.equal((await pedir('/quitar', { sesion: 'uno', src: '../recortes.json' })).status, 404)
  for (const mal of [
    { sesion: 'uno' },
    { sesion: 'uno', origen: 'otro', id: 'x' },
    { sesion: 1, origen: 'chat', id: 'x' }
  ])
    assert.equal((await pedir('', mal)).status, 400, JSON.stringify(mal))
  assert.equal((await pedir('/quitar', { sesion: 'uno' })).status, 400)
  assert.deepEqual(readdirSync(fuera), ['recortes.json'])
  assert.ok(existsSync(join(proyecto, 'recortes.json')))
})

test('los videos: los que se abren en el Editor, del más reciente, uno por MP4 si la carpeta tiene varios', async (t) => {
  const { videos, hilos, pedir, hilo } = await api(t)
  assert.deepEqual((await pedir('/videos')).datos.videos, [])
  hilo('viejo', 1000)
  hilo('nuevo', 9000)
  hilo('sin-nada', 9500, null)
  hilos.push({ ...hilos[1], id: 'mismo', title: 'Otro hilo', updatedAt: 8000 })
  hilos.push({ ...hilos[0], id: 'imagen', cardId: 'imagenes', updatedAt: 9900 })
  hilo('varios', 5000, null)
  mkdirSync(join(videos, 'varios', 'out'))
  for (const [i, n] of ['a', 'b'].entries()) {
    writeFileSync(join(videos, 'varios', 'out', `${n}.mp4`), n)
    utimesSync(join(videos, 'varios', 'out', `${n}.mp4`), 2 + i, 2 + i)
  }
  const lista = (await pedir('/videos')).datos.videos ?? []
  assert.deepEqual(
    lista.map((v) => [v.sesion, v.titulo, v.estilo, v.video, v.archivo, v.t, v.exportando]),
    [
      ['nuevo', 'Hilo nuevo', 'Video manual', undefined, undefined, 9000, false],
      ['varios', 'Hilo varios', 'Video manual', 'b', 'out/b.mp4', 3000, false],
      ['varios', 'Hilo varios', 'Video manual', 'a', 'out/a.mp4', 2000, false],
      ['viejo', 'Hilo viejo', 'Video manual', undefined, undefined, 1000, false]
    ]
  )
  // Cada uno de la carpeta con varios guarda las suyas aparte.
  assert.equal((await pedir('?sesion=varios&video=a')).datos.proyecto, join(videos, 'varios', 'editor', 'a'))
  assert.equal(basename((await pedir('?sesion=varios&video=b')).datos.proyecto ?? ''), 'b')
})
