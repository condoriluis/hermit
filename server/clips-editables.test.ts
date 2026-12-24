import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { after, before, test, type TestContext } from 'node:test'
import { subtitulosTrasEdicion } from '../shared/recortes.ts'
import { json as responder, responderError } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * El gancho y los subtítulos de «Clips» son filas del Editor (issue 371). Corre de verdad `hacer.py` de video-clips, la
 * API del Editor y `unir.py`, sobre un video sintético. Lo único dado es lo que oiría el Whisper, y que la capa de
 * textos no se dibuja con Remotion (pediría instalarla): `unir.py` quema su ASS de respaldo.
 */

const APP = join(import.meta.dirname, '..')
const SCRIPTS = join(APP, 'skills', 'video-base', 'scripts')
const HACER = join(APP, 'skills', 'video-clips', 'scripts', 'hacer.py')
const python = rutaPython()
const hay = !['ffmpeg', 'ffprobe'].some((p) => spawnSync(p, ['-version']).error) && !spawnSync(python, ['-V']).error
const skip = !hay

const correr = (prog: string, args: string[], cwd?: string) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, { cwd, maxBuffer: 1 << 26 }, (e, stdout, stderr) =>
      e ? falla(new Error(`${e.message}\n${stdout}\n${stderr}`)) : listo(stdout)
    )
  )
const leer = (ruta: string) => JSON.parse(readFileSync(ruta, 'utf8'))
const huella = (ruta: string) => createHash('sha256').update(readFileSync(ruta)).digest('hex')

/** Lo que «oye» el Whisper en cada corte (por su número): el 3 no tiene voz. */
const OIDO = { '01': [{ start: 0.3, end: 1.8, text: 'Nadie esperaba esto, amigos' }] }

/** `hacer.py` de verdad. */
const hacer = (dir: string, ...args: string[]) => hacerOyendo(OIDO, dir, ...args)
const hacerOyendo = (oido: object, dir: string, ...args: string[]) =>
  correr(python, [
    ...['-I', '-B', '-X', 'utf8', '-c'],
    [
      'import json, runpy, sys',
      'programa, scripts, oido = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])',
      'sys.path.insert(0, scripts)',
      'import hermit',
      'hermit.transcribir = lambda v: {"segmentos": oido.get(v.parent.name[-2:], [])}',
      'sys.argv = [programa, *sys.argv[4:]]',
      'runpy.run_path(programa, run_name="__main__")'
    ].join('\n'),
    ...[HACER, SCRIPTS, JSON.stringify(oido), '--en', dir, ...args]
  ])

const CORTES = [
  { desde: 0, hasta: 3, nombre: 'uno', gancho: 'El gancho de uno', subtitulos: 'top', acento: 'verde' },
  { desde: 3, hasta: 5, nombre: 'dos', subtitulos: 'ninguno' },
  { desde: 5, hasta: 7, nombre: 'tres', gancho: 'Sin voz', subtitulos: 'archivo' }
]
const escribirCortes = (dir: string, cortes: object[], formato = 'vertical') =>
  writeFileSync(join(dir, 'cortes.json'), JSON.stringify({ fuente: 'video.mp4', formato, cortes }))

/** Un cuadro (el segundo `t`) reducido a 27x48 en RGB; `franja` se queda con una parte del alto antes de reducir. */
async function cuadro(video: string, t: number, franja: [number, number] = [0, 1]) {
  const [a, b] = franja
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'error', '-ss', String(t), '-i', video, '-frames:v', '1'],
      ...['-vf', `crop=iw:ih*${b - a}:0:ih*${a},scale=54:48`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
    ],
    { maxBuffer: 1 << 24 }
  )
  assert.equal(r.status, 0, String(r.stderr))
  return r.stdout
}
/** El tono de cada segundo de un archivo, a las centenas (0: silencio), por los cruces por cero de su mitad central. */
function tonosDe(archivo: string) {
  const RATE = 16000
  const r = spawnSync(
    'ffmpeg',
    ['-nostdin', '-v', 'error', '-i', archivo, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'],
    { maxBuffer: 1 << 26 }
  )
  assert.equal(r.status, 0, String(r.stderr))
  const pcm = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 1)
  return Array.from({ length: Math.round(pcm.length / RATE) }, (_, s) => {
    const medio = pcm.subarray((s + 0.25) * RATE, (s + 0.75) * RATE)
    if (Math.max(...medio) < 300) return 0
    let cruces = 0
    for (let i = 1; i < medio.length; i++) if (medio[i - 1] < 0 !== medio[i] < 0) cruces++
    return Math.round(cruces / 100) * 100
  })
}
/** La mayor diferencia de un píxel entre dos cuadros. */
const distancia = (a: Buffer, b: Buffer) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0)
/** Por cuadro, dónde está el acento verde y dónde la letra blanca en la mitad de abajo: de qué parte del ancho a cuál. */
function karaoke(video: string) {
  const [W, H] = [480, 200]
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-v', 'error', '-i', video, '-an', '-vf', `crop=iw:ih/2:0:ih/2,scale=${W}:${H}`],
      ...['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
    ],
    { maxBuffer: 1 << 28 }
  )
  assert.equal(r.status, 0, String(r.stderr))
  const donde = (c: Buffer, es: (r: number, g: number, b: number) => boolean) => {
    const xs: number[] = []
    for (let i = 0; i < c.length; i += 3) if (es(c[i], c[i + 1], c[i + 2])) xs.push((i / 3) % W)
    return xs.length < 8 ? null : [xs.reduce((a, b) => Math.min(a, b)) / W, xs.reduce((a, b) => Math.max(a, b)) / W]
  }
  return Array.from({ length: r.stdout.length / (W * H * 3) }, (_, k) => {
    const c = r.stdout.subarray(k * W * H * 3, (k + 1) * W * H * 3)
    return {
      acento: donde(c, (r, g) => g - r > 90),
      tinta: donde(c, (r, g, b) => Math.min(r, g, b) > 215)
    }
  })
}
const esPortada = (c: Buffer) => c[0] > 200 && c[1] < 60 && c[2] > 200

let base = ''
let app = ''
before(async () => {
  if (!hay) return
  base = mkdtempSync(join(tmpdir(), 'hermit-editables-'))
  const dir = join(base, 'hecho')
  mkdirSync(join(dir, 'portada'), { recursive: true })
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x5f7080:s=320x180:r=30:d=8'],
    // Otro tono cada segundo (300, 500, 700…): lo que suena dice de qué segundo sale.
    ...['-f', 'lavfi', '-i', "aevalsrc='0.3*sin(2*PI*(300+200*floor(t))*t)':s=48000:d=8"],
    ...['-pix_fmt', 'yuv420p', '-shortest'],
    join(dir, 'video.mp4')
  ])
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=magenta:s=108x192', '-frames:v', '1'],
    join(dir, 'portada', '1-uno.png')
  ])
  for (const n of ['2-dos', '3-tres'])
    cpSync(join(dir, 'portada', '1-uno.png'), join(dir, 'portada', `${n}.png`), { preserveTimestamps: true })
  escribirCortes(dir, CORTES)
  await hacer(dir)
  // La app de prueba: el `unir.py` de verdad, sin la capa de Remotion.
  app = join(base, 'app')
  const scripts = join(app, 'skills', 'video-base', 'scripts')
  mkdirSync(scripts, { recursive: true })
  writeFileSync(
    join(scripts, 'unir.py'),
    `import sys\nsys.path.insert(0, ${JSON.stringify(SCRIPTS)})\nsys.modules.pop("unir", None)\n` +
      'import unir\nunir._render_overlay = lambda *_: False\nunir.main()\n'
  )
})
after(() => {
  if (base) rmSync(base, { recursive: true, force: true })
})

/** Una copia del proyecto hecho (con otras fechas y otra ruta) y la API del Editor sobre ella. */
async function abrir(t: TestContext, hecho = 'hecho') {
  const trabajo = mkdtempSync(join(base, 'trabajo-'))
  const dir = join(trabajo, 'clips')
  cpSync(join(base, hecho), dir, { recursive: true })
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'video-clips')
  assert.ok(card)
  const { api } = apiRecortes(
    app,
    () => [{ ...card, cwd: trabajo }],
    {} as Sessions,
    () => false,
    () => ''
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
    } catch (e) {
      if (!res.headersSent) responderError(res, e)
    }
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  t.after(async () => {
    await new Promise((listo) => {
      servidor.close(listo)
      servidor.closeAllConnections()
    })
  })
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  const responde = async (r: Response) => ({ status: r.status, cuerpo: await r.json() })
  const pedir = async (video: string, ruta = '/api/recortes', mas: Record<string, string> = {}) =>
    responde(await fetch(`${url}${ruta}?${new URLSearchParams({ proyecto: dir, video, ...mas })}`))
  const post = async (ruta: string, datos: object) =>
    responde(await fetch(`${url}${ruta}`, { method: 'POST', body: JSON.stringify({ proyecto: dir, ...datos }) }))
  return {
    ...{ dir, pedir, post },
    final: (video: string) => join(dir, 'out', 'redes', `${video}.mp4`),
    editor: (video: string, ...mas: string[]) => join(dir, 'editor', video, ...mas),
    guardar: async (video: string, recortes: object) => {
      const r = await post('/api/recortes', { video, recortes: { version: 2, clips: {}, ...recortes } })
      assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    },
    exportar: async (video: string, mas: object = {}) => {
      const r = await post('/api/recortes/rearmar', { video, ...mas })
      assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
      let e: { estado?: string } = { estado: 'corriendo' }
      for (let i = 0; i < 600 && e.estado === 'corriendo'; i++) {
        await new Promise((listo) => setTimeout(listo, 100))
        e = (await pedir(video, '/api/recortes/estado')).cuerpo
      }
      assert.equal(e.estado, 'listo', JSON.stringify(e))
    }
  }
}

test('el gancho y los subtítulos de un clip se abren como filas, con su texto, sus tiempos y su estilo', {
  skip
}, async (t) => {
  const c = await abrir(t)
  const { cuerpo: d } = await c.pedir('1-uno')
  assert.equal(d.modo, 'clips', 'las filas son del Editor: van con su clip')
  assert.match(d.clips[0].ruta, /editor\/1-uno\/revision\/maestro-01\.mp4$/)
  assert.equal(d.textos.length, 1)
  assert.deepEqual(
    (({ texto, desde, hasta, fuente, tamano, ref }) => ({ texto, desde, hasta, fuente, tamano, ref }))(d.textos[0]),
    { texto: 'El gancho de uno', desde: 0, hasta: 2.5, fuente: 'archivo', tamano: 59, ref: undefined }
  )
  // Tres palabras por línea (`top`), y la coma no corta la línea ni se quema.
  assert.deepEqual(
    d.subtitulos.map((s: { texto: string; inicio: number; fin: number }) => [s.texto, s.inicio, s.fin]),
    [
      ['Nadie esperaba esto', 0.3, 1.41],
      ['amigos', 1.41, 1.8]
    ]
  )
  assert.ok(d.subtitulos.every((s: { ref?: true; palabras: unknown[] }) => !s.ref && s.palabras.length))
  assert.equal(d.subtitulosAuto, undefined)
  assert.equal(d.subEstilo.fuente, 'anton')
  assert.equal(d.subEstilo.acento, '#4ade80', 'el `acento` del corte')

  const dos = (await c.pedir('2-dos')).cuerpo
  assert.deepEqual([dos.textos, dos.subtitulos], [[], []], 'sin gancho y con `ninguno`')
  const tres = (await c.pedir('3-tres')).cuerpo
  assert.deepEqual([tres.textos.length, tres.subtitulos], [1, []], 'sin voz')
  assert.equal(tres.subEstilo.fuente, 'archivo')
})

test('el clip sale terminado, y su copia va sin textos ni portada', { skip }, async (t) => {
  const c = await abrir(t)
  const limpia = c.editor('1-uno', 'revision', 'maestro-01.mp4')
  const [liso, hecho] = [await cuadro(limpia, 2.9), await cuadro(c.final('1-uno'), 1)]
  assert.ok(distancia(await cuadro(limpia, 1), liso) < 8, 'la copia no lleva textos')
  assert.ok(distancia(hecho, liso) > 60, 'el MP4 sí')
  assert.ok(esPortada(await cuadro(c.final('1-uno'), 0)))
  assert.ok(!esPortada(await cuadro(limpia, 0)))
  assert.deepEqual(readdirSync(join(c.dir, 'out', 'redes')).sort(), ['1-uno.mp4', '2-dos.mp4', '3-tres.mp4'])
})

for (const formato of ['vertical', 'horizontal'])
  test(`el acento va solo en la palabra que suena, igual en el clip terminado que exportado (${formato})`, {
    skip
  }, async (t) => {
    const dir = join(base, `karaoke-${formato}`)
    mkdirSync(dir)
    cpSync(join(base, 'hecho', 'video.mp4'), join(dir, 'video.mp4'))
    cpSync(join(base, 'hecho', 'portada', '1-uno.png'), join(dir, 'portada', '1-uno.png'))
    escribirCortes(dir, [{ desde: 0, hasta: 3, nombre: 'uno', subtitulos: 'top', acento: 'verde' }], formato)
    // Una línea con un silencio dentro: «Nadie sabe» y, tras él, «esto».
    const oido = [
      { start: 0.31, end: 1.21, text: 'Nadie sabe' },
      { start: 1.61, end: 2.41, text: 'esto' }
    ]
    await hacerOyendo({ '01': oido }, dir)
    const c = await abrir(t, `karaoke-${formato}`)
    const { subtitulos, textos, subEstilo } = (await c.pedir('1-uno')).cuerpo
    assert.equal(subtitulos.length, 1)
    const terminado = karaoke(c.final('1-uno'))
    await c.guardar('1-uno', { textos, subtitulos, subEstilo })
    await c.exportar('1-uno')
    const exportado = karaoke(c.final('1-uno'))
    assert.equal(terminado.length, exportado.length)

    const [nadie, sabe, esto] = subtitulos[0].palabras as { s: number; e: number }[]
    const en = (s: number) => terminado[Math.round(s * 30)]
    const [uno, dos, silencio, tres] = [nadie, sabe, { s: sabe.e, e: esto.s }, esto].map((w) => en((w.s + w.e) / 2))
    assert.ok(uno.acento && uno.tinta && uno.acento[1] < uno.tinta[0], 'las que faltan, en blanco')
    assert.ok(dos.acento && dos.tinta && dos.tinta[0] < dos.acento[0] && dos.acento[1] < dos.tinta[1], 'la del medio')
    assert.ok(tres.acento && tres.tinta && tres.tinta[1] < tres.acento[0], 'las ya dichas, en blanco')
    assert.equal(silencio.acento, null, 'en el silencio no suena ninguna')
    // La línea entera no se mueve: lo que empieza una palabra lo acaba la otra.
    assert.ok(Math.abs(uno.acento[0] - dos.tinta[0]) < 0.005 && Math.abs(tres.acento[1] - dos.tinta[1]) < 0.005)

    terminado.forEach((a, k) => {
      const b = exportado[k]
      const igual =
        a.acento && b.acento
          ? a.acento.every((x, i) => Math.abs(x - (b.acento?.[i] ?? 9)) < 0.02)
          : a.acento === b.acento
      assert.ok(igual, `cuadro ${k}: ${JSON.stringify([a.acento, b.acento])}`)
    })
  })

test('un gancho y una palabra cambiados salen en su MP4, sin doblar nada ni tocar los demás', { skip }, async (t) => {
  const c = await abrir(t)
  const limpia = c.editor('1-uno', 'revision', 'maestro-01.mp4')
  const copia = huella(limpia)
  const otros = ['2-dos', '3-tres'].flatMap((n) => [
    c.final(n),
    ...['recortes.json', 'revision/maestro.json', 'revision/maestro-01.mp4'].map((f) => c.editor(n, f))
  ])
  const antes = otros.map(huella)
  const { cuerpo: d } = await c.pedir('1-uno')
  const textos = [{ ...d.textos[0], texto: 'Otro gancho' }]
  const [s1, s2] = d.subtitulos
  // Como el Editor al cambiar el texto de una línea.
  const subtitulos = subtitulosTrasEdicion(
    { ajustes: {}, subtitulos: d.subtitulos },
    { ajustes: {}, subtitulos: [{ ...s1, texto: 'Todos esperaban esto', palabras: undefined }, s2] },
    d.clips
  )
  await c.guardar('1-uno', { textos, subtitulos, subEstilo: d.subEstilo })
  await c.exportar('1-uno')
  const ass = () => readFileSync(c.editor('1-uno', 'revision', 'subtitulos.ass'), 'utf8')
  // Las letras de cada diálogo, sin sus etiquetas.
  const dicho = ass()
    .replace(/\{[^}]*\}/g, '')
    .toUpperCase()
  assert.match(dicho, /OTRO GANCHO/)
  assert.match(dicho, /TODOS ESPERABAN ESTO/)
  assert.doesNotMatch(dicho, /GANCHO DE UNO|NADIE/)
  const uno = await cuadro(c.final('1-uno'), 1)
  assert.ok(esPortada(await cuadro(c.final('1-uno'), 0)), 'la portada sigue de primer cuadro')
  const guardado = leer(c.editor('1-uno', 'revision', 'maestro.json'))
  assert.equal(guardado.limpia, true)

  await c.exportar('1-uno')
  assert.ok(distancia(await cuadro(c.final('1-uno'), 1), uno) < 8, 'exportar otra vez da el mismo cuadro')
  assert.equal(huella(limpia), copia)
  assert.equal(leer(c.editor('1-uno', 'revision', 'maestro.json')).limpia, true)

  // Sin filas no queda ningún texto debajo: el quemado nunca es la fuente.
  await c.guardar('1-uno', { textos: [], subtitulos: [] })
  await c.exportar('1-uno')
  assert.ok(distancia(await cuadro(c.final('1-uno'), 1), await cuadro(limpia, 1)) < 8)
  assert.deepEqual(otros.map(huella), antes)
})

test('recortar el clip mueve sus subtítulos', { skip }, async (t) => {
  const c = await abrir(t)
  const { cuerpo: d } = await c.pedir('1-uno')
  const { textos, subtitulos, subEstilo } = d
  await c.guardar('1-uno', { clips: { '1-uno': { desde: 0.2 } }, textos, subtitulos, subEstilo })
  const lineas = (await c.pedir('1-uno')).cuerpo.subtitulos
  assert.ok(Math.abs(lineas[0].inicio - 0.1) < 0.011, JSON.stringify(lineas[0]))
  await c.exportar('1-uno')
  const enCapa = leer(c.editor('1-uno', 'revision', 'overlays.json')).subtitulos
  assert.ok(Math.abs(enCapa[0].inicio - 0.1) < 0.011)
})

test('el audio separado de un clip suena igual en dos exports seguidos, con sus textos una sola vez', {
  skip
}, async (t) => {
  const c = await abrir(t)
  const limpia = c.editor('1-uno', 'revision', 'maestro-01.mp4')
  const copia = huella(limpia)
  const { textos, subtitulos, subEstilo } = (await c.pedir('1-uno')).cuerpo
  // El clip desde el segundo 1 y su audio separado, que nombra el MP4 que el export escribe (#362).
  await c.guardar('1-uno', {
    ...{ textos, subtitulos, subEstilo },
    clips: { '1-uno': { desde: 1, silencio: true, audioSeparado: true, volumen: 0 } },
    audios: [
      {
        ...{ id: 'sep-1', nombre: 'Audio', src: c.final('1-uno'), origenClip: '1-uno' },
        ...{ inicio: 1, fin: 3, en: 0, volumen: 1 }
      }
    ]
  })
  const cuadros: Buffer[] = []
  // Con otros cuadros por segundo, el segundo no reutiliza el primero.
  for (const fps of [24, 25]) {
    await c.exportar('1-uno', { exportar: { resolucion: '720p', fps } })
    assert.deepEqual(tonosDe(c.final('1-uno')), [500, 700], `a ${fps}`)
    const capa = leer(c.editor('1-uno', 'revision', 'overlays.json'))
    const dicho = [...capa.textos, ...capa.subtitulos].map((x: { texto: string }) => x.texto)
    assert.equal(dicho[0], 'El gancho de uno')
    assert.equal(new Set(dicho).size, dicho.length, 'cada texto, una vez')
    assert.equal(huella(limpia), copia, 'la copia sigue sin textos')
    cuadros.push(await cuadro(c.final('1-uno'), 0.6))
    const ondas = [c.final('1-uno'), limpia].map((src) => c.pedir('1-uno', '/api/recortes/onda', { src }))
    const [delMp4, deLaCopia] = await Promise.all(ondas)
    assert.equal(delMp4.status, 200)
    assert.deepEqual(delMp4.cuerpo, deLaCopia.cuerpo, 'la onda también sale de la copia')
  }
  assert.ok(distancia(cuadros[0], cuadros[1]) < 8, 'la misma imagen')
})

test('sin la copia sin textos no hay filas sobre el MP4 que ya los lleva: ni se ve ni se exporta', {
  skip
}, async (t) => {
  const c = await abrir(t)
  rmSync(c.editor('1-uno', 'revision', 'maestro-01.mp4'))
  const antes = huella(c.final('1-uno'))
  const [ver, exportar] = [await c.pedir('1-uno'), await c.post('/api/recortes/rearmar', { video: '1-uno' })]
  const onda = await c.pedir('1-uno', '/api/recortes/onda', { src: c.final('1-uno') })
  for (const r of [ver, exportar, onda]) {
    assert.equal(r.status, 409)
    assert.match(r.cuerpo.error, /sin sus textos/)
  }
  assert.equal(huella(c.final('1-uno')), antes)
  assert.equal((await c.pedir('2-dos')).status, 200, 'los demás se abren')
})

test('un clip de antes se abre igual: sus textos son imagen y no salen filas', { skip }, async (t) => {
  const c = await abrir(t)
  rmSync(join(c.dir, 'editor'), { recursive: true })
  const { cuerpo: d } = await c.pedir('1-uno')
  assert.equal(d.modo, 'post')
  assert.equal(basename(d.clips[0].ruta), '1-uno.mp4')
  assert.deepEqual([d.textos, d.subtitulos], [[], []])
  const antes = huella(c.final('1-uno'))
  await c.exportar('1-uno')
  assert.equal(huella(c.editor('1-uno', 'revision', 'maestro-01.mp4')), antes)
  assert.equal(leer(c.editor('1-uno', 'revision', 'maestro.json')).limpia, undefined)
})

test('`limpia` pasa con la copia cuando la carpeta entera se reparte (#351)', { skip }, async (t) => {
  const c = await abrir(t)
  const suya = c.editor('1-uno', 'revision')
  renameSync(suya, join(c.dir, 'revision-de-todos'))
  rmSync(join(c.dir, 'editor'), { recursive: true })
  rmSync(join(c.dir, 'revision'), { recursive: true })
  renameSync(join(c.dir, 'revision-de-todos'), join(c.dir, 'revision'))
  const maestro = join(c.dir, 'revision', 'maestro.json')
  writeFileSync(maestro, JSON.stringify({ ...leer(maestro), salida: c.final('1-uno') }))
  assert.equal((await c.pedir('1-uno')).status, 200)
  assert.equal(leer(c.editor('1-uno', 'revision', 'maestro.json')).limpia, true)
})

test('lo editado con la carpeta entera llega a los de antes aunque ya haya un clip nuevo, que se queda con lo suyo', {
  skip
}, async (t) => {
  const c = await abrir(t)
  for (const n of ['1-uno', '2-dos']) rmSync(c.editor(n), { recursive: true })
  const clips = { '1-uno': { desde: 0.5 }, '3-tres': { desde: 0.5 } }
  writeFileSync(join(c.dir, 'recortes.json'), JSON.stringify({ version: 2, clips }))
  const nuevo = huella(c.editor('3-tres', 'recortes.json'))
  const { cuerpo: d } = await c.pedir('1-uno')
  assert.equal(d.modo, 'post')
  assert.equal(d.clips[0].desde, 0.5)
  assert.equal(huella(c.editor('3-tres', 'recortes.json')), nuevo)
})

test('al hacer los clips otra vez solo se rehace el que cambió, y lo editado se pregunta antes', {
  skip
}, async (t) => {
  const c = await abrir(t)
  const finales = () => ['1-uno', '2-dos', '3-tres'].map((n) => huella(c.final(n)))
  const de = finales()
  const [uno, dos, tres] = CORTES
  // Cambia el corte 3: los otros dos no se tocan.
  escribirCortes(c.dir, [uno, dos, { ...tres, gancho: 'Otro' }])
  await hacer(c.dir)
  const con3 = finales()
  assert.deepEqual(con3.slice(0, 2), de.slice(0, 2))
  assert.notEqual(con3[2], de[2])
  assert.equal(leer(c.editor('3-tres', 'recortes.json')).textos[0].texto, 'Otro')

  // La persona edita el 1 y el agente cambia su corte: se queda como está, y se dice.
  const editar = (texto: string) => {
    const r = leer(c.editor('1-uno', 'recortes.json'))
    writeFileSync(c.editor('1-uno', 'recortes.json'), JSON.stringify({ ...r, textos: [{ ...r.textos[0], texto }] }))
    return huella(c.editor('1-uno', 'recortes.json'))
  }
  const suyo = editar('Lo mío')
  escribirCortes(c.dir, [{ ...uno, gancho: 'Del agente' }, dos, { ...tres, gancho: 'Otro' }])
  const dice = await hacer(c.dir)
  assert.match(dice, /El clip 1 \(uno\) no se rehízo[^\n]*Pregúntale[^\n]*--otra-vez 1/)
  assert.deepEqual(finales(), con3)
  assert.equal(huella(c.editor('1-uno', 'recortes.json')), suyo)

  await hacer(c.dir, '--otra-vez', '1')
  assert.equal(huella(c.editor('1-uno', 'recortes.anterior.json')), suyo)
  assert.equal(leer(c.editor('1-uno', 'recortes.json')).textos[0].texto, 'Del agente')
  assert.deepEqual(finales().slice(1), con3.slice(1))
  // Otra vez: lo apartado primero no se pisa.
  const segundo = editar('Lo mío, otra vez')
  await hacer(c.dir, '--otra-vez', '1')
  assert.equal(huella(c.editor('1-uno', 'recortes.anterior.json')), suyo)
  assert.equal(huella(c.editor('1-uno', 'recortes.anterior-2.json')), segundo)
  assert.ok(!existsSync(c.editor('1-uno', 'recortes.anterior-3.json')))
})

test('la portada se pone otra vez solo si es otra, no por su fecha: una carpeta copiada no cambia sus clips', {
  skip
}, async (t) => {
  const c = await abrir(t)
  const nombres = ['1-uno', '2-dos', '3-tres']
  const portada = (n: string) => join(c.dir, 'portada', `${n}.png`)
  const fechar = (n: string, segundos: number) => {
    const f = new Date(Date.now() + segundos * 1000)
    utimesSync(portada(n), f, f)
  }
  const archivos = nombres.flatMap((n) => [c.final(n), c.editor(n, 'recortes.json')])
  const huellas = () => archivos.map(huella)
  const de = huellas()
  // Como queda al copiarla, restaurarla o sincronizarla: las portadas, más nuevas que los MP4.
  for (const n of nombres) fechar(n, 3600)
  await hacer(c.dir)
  assert.deepEqual(huellas(), de)

  // Una portada distinta, aunque su fecha sea vieja: solo cambia el MP4 de ese clip, y una vez.
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=lime:s=108x192', '-frames:v', '1'],
    portada('2-dos')
  ])
  fechar('2-dos', -3600)
  await hacer(c.dir)
  const con2 = huellas()
  assert.deepEqual(
    con2.map((h, i) => h !== de[i]),
    [false, false, true, false, false, false]
  )
  const [r, g] = await cuadro(c.final('2-dos'), 0)
  assert.ok(g > 200 && r < 60, 'lleva la nueva')
  await hacer(c.dir)
  assert.deepEqual(huellas(), con2)

  // Sin su archivo, el clip se queda con la que lleva.
  rmSync(portada('2-dos'))
  await hacer(c.dir)
  assert.deepEqual(huellas(), con2)
})
