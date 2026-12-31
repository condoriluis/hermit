import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { CARD, servirEditor } from '../scripts/editor-de-prueba.ts'
import { type ClipRecorte, type EstadoRearme, videoQueNombra } from '../shared/recortes.ts'
import { largo } from './disco.ts'
import { rutaPython } from './medios.ts'

/*
 * El audio separado de un MP4 terminado (issue 362): su pista nombra el MP4 de `out/`, que es el que el export escribe.
 * Tiene que leer siempre el video sin editar, como la imagen: en el export, en el de un audio solo y en la previa. Con
 * el `unir.py` de verdad y un MP4 que da un tono distinto cada segundo, así lo que suena dice de qué segundo sale.
 * Y lo mismo si después de exportar la carpeta se movió o se copió (issue 377): `maestro.json` y las pistas guardan las
 * rutas de antes, y nada se lee ni se escribe fuera de la carpeta de ahora.
 */

const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(rutaPython(), ['--version']).error

/** Los tonos del MP4 original, uno por segundo; los del que rehace el estilo, otros. */
const TONOS = [400, 600, 800, 1000, 1200, 1400]
const TONOS_NUEVOS = [500, 700, 900, 1100, 1300, 1500]
/** Lo que suena de la pista de los tests: los segundos 1 a 5. */
const tramo = (tonos: number[]) => tonos.slice(1, 5)

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { maxBuffer: 1 << 28 })
  assert.equal(r.status, 0, String(r.stderr))
  return r.stdout
}

/** Un MP4 terminado de 6 s, de hace `hace` segundos: sus fechas no se confunden con las del export. */
function mp4DeTonos(ruta: string, tonos: number[], hace: number) {
  mkdirSync(dirname(ruta), { recursive: true })
  const seno = tonos.map((hz, s) => `between(t,${s},${s + 1})*sin(2*PI*${hz}*t)`).join('+')
  ffmpeg(
    ...['-f', 'lavfi', '-i', `color=c=blue:s=108x192:r=30:d=${tonos.length}`],
    ...['-f', 'lavfi', '-i', `aevalsrc='0.4*(${seno})':s=48000:d=${tonos.length}`],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', ruta]
  )
  const t = new Date(Date.now() - hace * 1000)
  utimesSync(ruta, t, t)
}

/** El tono de cada segundo de un archivo, a las centenas (0: silencio), por los cruces por cero de su medio segundo
 *  central. */
function tonosDe(archivo: string): number[] {
  const RATE = 16000
  const crudo = ffmpeg('-i', archivo, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-')
  const pcm = new Int16Array(crudo.buffer, crudo.byteOffset, crudo.length >> 1)
  return Array.from({ length: Math.round(pcm.length / RATE) }, (_, s) => {
    const medio = pcm.subarray((s + 0.25) * RATE, (s + 0.75) * RATE)
    if (Math.max(...medio) < 300) return 0
    let cruces = 0
    for (let i = 1; i < medio.length; i++) if (medio[i - 1] < 0 !== medio[i] < 0) cruces++
    return Math.round(cruces / 100) * 100
  })
}

type Datos = { proyecto: string; clips: ClipRecorte[]; audios: { id: string; src: string }[] }

/** El Editor sobre una carpeta de MP4 terminados; `video`, cuál, si hay varios. */
async function abrir(t: TestContext) {
  // Con su nombre de verdad: `unir.py` escribe así la carpeta, y la temporal de Mac es un enlace y la de Windows, corta.
  const raiz = largo(mkdtempSync(join(tmpdir(), 'hermit-maestro-')))
  const suyo = join(raiz, 'trabajo', CARD, 'terminado')
  mkdirSync(suyo, { recursive: true })
  const app = await servirEditor(join(raiz, 'trabajo'))
  t.after(async () => {
    await app.cerrar()
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  })
  /** La carpeta que se pide: cambia cuando el test la mueve o la copia. */
  let suya = suyo
  const pedir = (ruta: string, video?: string, mas: Record<string, string> = {}) =>
    fetch(`${app.base}${ruta}?${new URLSearchParams({ proyecto: suya, ...(video ? { video } : {}), ...mas })}`)
  const datos = async (video?: string): Promise<Datos> => (await pedir('/api/recortes', video)).json()
  /** El archivo que pide la previa para la pista `i`, con la cuenta de `MonitorRecortes`. */
  const previa = async (video?: string, i = 0) => {
    const d = await datos(video)
    const guardada = d.audios[i].src
    const src = /^[a-z]:\//i.test(guardada) ? guardada : resolve(d.proyecto, guardada)
    return resolve(videoQueNombra(src, d.clips)?.ruta ?? src)
  }
  /** La onda de un archivo, como la pide el Editor. */
  const ondaDe = async (src: string, video?: string) => {
    const r = await pedir('/api/recortes/onda', video, { src })
    assert.equal(r.status, 200)
    return r.text()
  }
  /** La onda de la pista, que el servidor saca del archivo que nombra. */
  const onda = async (video?: string) => ondaDe((await datos(video)).audios[0].src, video)
  /** Lo que el Editor manda por POST (guardar, las acciones del agente). */
  const mandar = async (ruta: string, cuerpo: object) => {
    const r = await fetch(`${app.base}${ruta}`, {
      method: 'POST',
      body: JSON.stringify({ proyecto: suya, ...cuerpo })
    })
    assert.equal(r.status, 200, await r.clone().text())
  }
  const exportar = async (pedido: object, video?: string) => {
    const r = await fetch(`${app.base}/api/recortes/rearmar`, {
      method: 'POST',
      body: JSON.stringify({ proyecto: suya, video, ...pedido })
    })
    assert.equal(r.status, 200, await r.text())
    let e: EstadoRearme & { log?: string } = { estado: 'corriendo' }
    for (let i = 0; i < 1200 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 50))
      e = await (await pedir('/api/recortes/estado', video)).json()
    }
    assert.equal(e.estado, 'listo', e.log ?? '')
    return e
  }
  const pasarA = (carpeta: string) => {
    suya = carpeta
  }
  return { suyo, pedir, datos, previa, onda, ondaDe, mandar, exportar, pasarA }
}

/** La edición de la issue: el clip desde el segundo 2 y su audio separado, con los segundos 1 a 5 de `src`. */
const edicion = (clip: string, src: string) =>
  JSON.stringify({
    version: 2,
    clips: { [clip]: { desde: 2, silencio: true, audioSeparado: true, volumen: 0 } },
    audios: [{ id: 'sep-1', nombre: 'Audio', src, inicio: 1, fin: 5, en: 0, volumen: 1, origenClip: clip }]
  })

/** Cada export con otros cuadros por segundo: ninguno se reutiliza. */
const conFps = (fps: number) => ({ exportar: { resolucion: '720p', fps } })

test('el audio separado de un MP4 terminado suena igual en cada export, solo y en la previa', {
  skip: !hay
}, async (t) => {
  const { suyo, previa, onda, exportar } = await abrir(t)
  const mp4 = join(suyo, 'out', 'final.mp4')
  const copia = join(suyo, 'revision', 'maestro-01.mp4')
  const guardado = join(suyo, 'recortes.json')
  mp4DeTonos(mp4, TONOS, 60)
  writeFileSync(guardado, edicion('video-01', mp4.replaceAll('\\', '/')))
  const original = readFileSync(mp4)
  const antes = readFileSync(guardado)

  // Sin exportar todavía no hay copia: el MP4 es el original.
  assert.equal(await previa(), mp4)
  const ondaDelOriginal = await onda()

  for (const fps of [24, 25, 30]) {
    await exportar(conFps(fps))
    assert.deepEqual(tonosDe(mp4), tramo(TONOS), `el MP4 a ${fps}`)
    assert.ok(readFileSync(copia).equals(original), 'la copia es el original')
    assert.equal(await previa(), copia)
    assert.equal(await onda(), ondaDelOriginal)
  }
  // Lo que se escribe no cuenta como un cambio: el mismo pedido se reutiliza.
  assert.match((await exportar(conFps(30))).log ?? '', /Nada cambió desde el último export/)

  const solo = await exportar({ ...conFps(30), soloAudio: 'wav', audioId: 'sep-1' })
  assert.deepEqual(tonosDe(solo.salidaAudio ?? ''), tramo(TONOS), 'el audio solo')
  assert.ok(readFileSync(guardado).equals(antes), 'lo guardado no se toca')

  // El estilo rehace su video: la pista lo sigue, nombre el MP4 o su copia, que hasta el export es la de antes.
  mp4DeTonos(mp4, TONOS_NUEVOS, -60)
  assert.equal(await previa(), mp4)
  writeFileSync(guardado, edicion('video-01', 'revision/maestro-01.mp4'))
  assert.equal(await previa(), mp4)
  assert.notEqual(await onda(), ondaDelOriginal)
  for (const fps of [24, 25]) {
    await exportar(conFps(fps))
    assert.deepEqual(tonosDe(mp4), tramo(TONOS_NUEVOS), `el video nuevo a ${fps}`)
    assert.equal(await previa(), copia)
  }
})

test('con varios MP4 terminados, el audio separado de cada uno sale de su propio original', {
  skip: !hay
}, async (t) => {
  const { suyo, previa, onda, exportar } = await abrir(t)
  const redes = join(suyo, 'out', 'redes')
  const [uno, dos] = ['1-uno', '2-dos'].map((n) => join(redes, `${n}.mp4`))
  mp4DeTonos(uno, TONOS, 60)
  mp4DeTonos(dos, TONOS_NUEVOS, 60)
  const carpeta = join(suyo, 'editor', '1-uno')
  mkdirSync(carpeta, { recursive: true })
  writeFileSync(join(carpeta, 'recortes.json'), edicion('1-uno', uno))
  const elOtro = readFileSync(dos)
  for (const fps of [24, 25]) {
    await exportar(conFps(fps), '1-uno')
    assert.deepEqual(tonosDe(uno), tramo(TONOS), `el primero a ${fps}`)
  }
  assert.ok(readFileSync(dos).equals(elOtro), 'el otro no se toca')
  const copia = join(carpeta, 'revision', 'maestro-01.mp4')
  assert.equal(await previa('1-uno'), copia)

  // Una pista de cuando la carpeta era un solo proyecto nombra la copia de esa carpeta: es el mismo video.
  const deAntes = join(suyo, 'revision', 'maestro-01.mp4')
  mkdirSync(dirname(deAntes))
  copyFileSync(copia, deAntes)
  const { mtimeMs } = statSync(uno)
  const fuente = { nombre: 'video-01', origen: uno, maestro: join('revision', 'maestro-01.mp4'), origenMtime: mtimeMs }
  writeFileSync(
    join(suyo, 'revision', 'maestro.json'),
    JSON.stringify({ modo: 'post', salida: uno, exportadoMtime: mtimeMs, fuentes: [fuente] })
  )
  writeFileSync(join(carpeta, 'recortes.json'), edicion('1-uno', deAntes))
  assert.equal(await previa('1-uno'), copia)
  await onda('1-uno')
})

/** Cada archivo de una carpeta, con sus bytes y su fecha. */
const contenido = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name))
    .sort()
    .map((f) => [f, createHash('sha256').update(readFileSync(f)).digest('hex'), statSync(f).mtimeMs])

/** La carpeta con uno o varios MP4 terminados, ya exportada una vez con el audio separado. */
async function exportada(t: TestContext, varios: boolean) {
  const app = await abrir(t)
  const video = varios ? '1-uno' : undefined
  const mp4 = varios ? join('out', 'redes', '1-uno.mp4') : join('out', 'final.mp4')
  const carpeta = varios ? join('editor', '1-uno') : ''
  const maestro = join(carpeta, 'revision', 'maestro.json')
  const copia = join(carpeta, 'revision', 'maestro-01.mp4')
  const guardado = join(carpeta, 'recortes.json')
  mp4DeTonos(join(app.suyo, mp4), TONOS, 60)
  if (varios) mp4DeTonos(join(app.suyo, 'out', 'redes', '2-dos.mp4'), TONOS_NUEVOS, 60)
  mkdirSync(join(app.suyo, carpeta), { recursive: true })
  const src = join(app.suyo, mp4).replaceAll('\\', '/')
  writeFileSync(join(app.suyo, guardado), edicion(video ?? 'video-01', src))
  await app.exportar(conFps(24), video)
  return { ...app, video, mp4, maestro, copia, guardado, ondaDeAntes: await app.onda(video) }
}

/** Lo que dura la imagen de un MP4, en segundos. */
const duraImagen = (archivo: string) =>
  Number(
    spawnSync('ffprobe', [
      ...['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0'],
      archivo
    ]).stdout
  )

for (const varios of [false, true])
  for (const como of ['movida', 'copiada', 'copiada sin sus fechas'])
    test(`la carpeta ${como} con ${varios ? 'varios MP4' : 'un MP4'} se edita y se exporta sola`, {
      skip: !hay
    }, async (t) => {
      const c = await exportada(t, varios)
      const nueva = join(dirname(c.suyo), 'otra')
      const copiada = como !== 'movida'
      const original = readFileSync(join(c.suyo, c.copia))
      if (copiada) cpSync(c.suyo, nueva, { recursive: true, preserveTimestamps: como === 'copiada' })
      else renameSync(c.suyo, nueva)
      if (como === 'copiada sin sus fechas') utimesSync(join(nueva, c.mp4), new Date(), new Date(Date.now() - 30_000))
      const antes = copiada ? contenido(c.suyo) : []
      c.pasarA(nueva)

      // Se abre sobre el original, y abrirla no reescribe lo guardado.
      const guardados = [c.maestro, c.guardado].map((f) => readFileSync(join(nueva, f), 'utf8'))
      const [clip] = (await c.datos(c.video)).clips
      assert.equal(resolve(clip.ruta), join(nueva, c.copia))
      assert.equal(await c.previa(c.video), join(nueva, c.copia))
      assert.equal(await c.onda(c.video), c.ondaDeAntes)
      assert.deepEqual(
        [c.maestro, c.guardado].map((f) => readFileSync(join(nueva, f), 'utf8')),
        guardados
      )

      // El segundo export ya no tiene la ruta de antes en `maestro.json`, pero la pista la sigue nombrando.
      for (const fps of [25, 30]) {
        await c.exportar(conFps(fps), c.video)
        if (copiada) assert.deepEqual(contenido(c.suyo), antes, 'la carpeta original no cambia ni un byte')
        assert.deepEqual(tonosDe(join(nueva, c.mp4)), tramo(TONOS), `a ${fps}`)
        assert.ok(Math.abs(duraImagen(join(nueva, c.mp4)) - 4) < 0.1, 'la imagen, recortada una sola vez')
        assert.ok(readFileSync(join(nueva, c.copia)).equals(original), 'la copia sin editar')
        assert.equal(await c.previa(c.video), join(nueva, c.copia))
        assert.equal(await c.onda(c.video), c.ondaDeAntes)
      }
      const doc = JSON.parse(readFileSync(join(nueva, c.maestro), 'utf8'))
      assert.deepEqual(
        [doc.salida, doc.fuentes[0].origen].map((f) => resolve(f)),
        [join(nueva, c.mp4), join(nueva, c.mp4)]
      )

      // El estilo rehace el video en la carpeta nueva: es el original de ahora.
      mp4DeTonos(join(nueva, c.mp4), TONOS_NUEVOS, -60)
      await c.exportar(conFps(24), c.video)
      assert.deepEqual(tonosDe(join(nueva, c.mp4)), tramo(TONOS_NUEVOS), 'el video nuevo')

      if (copiada) assert.deepEqual(contenido(c.suyo), antes, 'la carpeta original no cambia ni un byte')
      else assert.ok(!existsSync(c.suyo), 'la carpeta de antes no vuelve')
    })

test('una carpeta que viene de otro sistema, con sus rutas de Windows o de Mac, también es la de aquí', {
  skip: !hay
}, async (t) => {
  for (const varios of [false, true]) {
    const c = await exportada(t, varios)
    const doc = JSON.parse(readFileSync(join(c.suyo, c.maestro), 'utf8'))
    const [fuente] = doc.fuentes
    const mp4 = c.mp4.replaceAll('\\', '/')
    for (const [raiz, barra] of [
      ['C:/Users/ana/hermit/terminado', '\\'],
      ['/Users/ana/hermit/terminado', '/']
    ]) {
      const de = (ruta: string) => ruta.replaceAll('\\', '/').replaceAll('/', barra)
      const origen = de(`${raiz}/${mp4}`)
      const fuentes = [{ ...fuente, origen, maestro: de(fuente.maestro) }]
      const { mtimeMs } = statSync(join(c.suyo, c.mp4))
      const viejo = { ...doc, salida: origen, exportadoMtime: mtimeMs, fuentes }
      writeFileSync(join(c.suyo, c.maestro), JSON.stringify(viejo))
      const clip = c.video ?? 'video-01'
      writeFileSync(join(c.suyo, c.guardado), edicion(clip, `${raiz}/${c.copia.replaceAll('\\', '/')}`))
      assert.equal(await c.previa(c.video), join(c.suyo, c.copia), 'la pista nombra la copia')
      writeFileSync(join(c.suyo, c.guardado), edicion(clip, `${raiz}/${mp4}`))
      assert.equal(await c.previa(c.video), join(c.suyo, c.copia), 'la pista nombra el MP4')
      assert.equal(await c.onda(c.video), c.ondaDeAntes)
      await c.exportar(conFps(barra === '/' ? 25 : 30), c.video)
      assert.deepEqual(tonosDe(join(c.suyo, c.mp4)), tramo(TONOS), raiz)
    }
  }
})

test('un MP4 editado solo conserva lo suyo si la carpeta se copia y después aparece otro', {
  skip: !hay
}, async (t) => {
  const c = await exportada(t, false)
  const nueva = join(dirname(c.suyo), 'otra')
  cpSync(c.suyo, nueva, { recursive: true, preserveTimestamps: true })
  const antes = contenido(c.suyo)
  c.pasarA(nueva)
  mp4DeTonos(join(nueva, 'out', 'segundo.mp4'), TONOS_NUEVOS, -60)
  const suyo = basename(c.mp4, '.mp4')
  const copia = join(nueva, 'editor', suyo, 'revision', 'maestro-01.mp4')
  const { clips } = await c.datos(suyo)
  assert.deepEqual([resolve(clips[0].ruta), clips[0].desde], [copia, 2])
  assert.equal(await c.previa(suyo), copia)
  await c.exportar(conFps(25), suyo)
  assert.deepEqual(tonosDe(join(nueva, c.mp4)), tramo(TONOS))
  assert.deepEqual(contenido(c.suyo), antes)
})

test('con otra fecha, el MP4 es el del último export solo si su contenido es el mismo', { skip: !hay }, async (t) => {
  const c = await exportada(t, false)
  const [mp4, copia, maestro] = [c.mp4, c.copia, c.maestro].map((f) => join(c.suyo, f))
  const abre = async () => resolve((await c.datos()).clips[0].ruta)
  const fechar = (hace: number) => utimesSync(mp4, new Date(), new Date(Date.now() - hace * 1000))
  const exportado = readFileSync(mp4)
  fechar(100)
  assert.equal(await abre(), copia)

  // Otro video que pesa lo mismo es otro video.
  const otro = Buffer.from(exportado)
  otro[otro.length - 1] ^= 1
  writeFileSync(mp4, otro)
  fechar(200)
  assert.equal(await abre(), mp4)
  writeFileSync(mp4, exportado)
  fechar(300)
  assert.equal(await abre(), copia)

  // Un `maestro.json` de antes no anotó el contenido: solo vale la fecha, como siempre.
  const { exportado: _, ...deAntes } = JSON.parse(readFileSync(maestro, 'utf8'))
  writeFileSync(maestro, JSON.stringify(deAntes))
  assert.equal(await abre(), mp4)
  writeFileSync(maestro, JSON.stringify({ ...deAntes, exportadoMtime: statSync(mp4).mtimeMs }))
  assert.equal(await abre(), copia)
})

/*
 * Los demás audios (issue 378): la música de la pestaña Proyecto y el audio separado de una escena o de un video
 * declarado, que antes se guardaban con la ruta entera. Un proyecto de clips, con cada audio en su propio tono.
 */

/** Un tono fijo de 6 s, en WAV. */
function wavDe(ruta: string, hz: number) {
  mkdirSync(dirname(ruta), { recursive: true })
  ffmpeg('-f', 'lavfi', '-i', `aevalsrc='0.4*sin(2*PI*${hz}*t)':s=48000:d=6`, ruta)
}

/** Los lugares de los tres audios de `deClips`, y lo que suena de ellos: dos segundos de cada uno, seguidos. */
const LUGARES = ['clips/esc-01.mp4', 'videos/toma.mp4', 'audio/fondo.wav']
const SUENA = [600, 800, 700, 900, 2000, 2000]

/** `recortes.json` de `deClips`, con los audios guardados con la ruta entera de cuando la carpeta era `raiz`. */
const edicionDeClips = (raiz: string, solo = LUGARES) =>
  JSON.stringify({
    version: 2,
    clips: Object.fromEntries(
      ['esc-01', 'video-1'].map((c) => [c, { hasta: 6, silencio: true, audioSeparado: true, volumen: 0 }])
    ),
    fuentes: [{ id: 'video-1', ruta: 'videos/toma.mp4', tipo: 'video' }],
    audios: [
      { id: 'sep-1', origenClip: 'esc-01', inicio: 1, fin: 3, en: 0 },
      { id: 'sep-2', origenClip: 'video-1', inicio: 1, fin: 3, en: 2 },
      { id: 'mus-1', inicio: 0, fin: 2, en: 4 }
    ]
      .map((a, i) => ({ nombre: 'Audio', volumen: 1, ...a, src: `${raiz.replaceAll('\\', '/')}/${LUGARES[i]}` }))
      .filter((_, i) => solo.includes(LUGARES[i])),
    subtitulos: []
  })

/** Un proyecto de clips en `dir`; con `otros`, sus mismos archivos suenan distinto. */
function deClips(dir: string, otros = false) {
  const mudo = TONOS.map(() => 300)
  mp4DeTonos(join(dir, LUGARES[0]), otros ? mudo : TONOS, 60)
  mp4DeTonos(join(dir, LUGARES[1]), otros ? mudo : TONOS_NUEVOS, 60)
  wavDe(join(dir, LUGARES[2]), otros ? 300 : 2000)
}

const leido = (dir: string) => JSON.parse(readFileSync(join(dir, 'recortes.json'), 'utf8'))
const srcs = (audios: { src: string }[]) => audios.map((a) => a.src)
/** Los tonos de los 6 s del MP4 que dejó el export de un proyecto de clips. */
const suenaEn = (dir: string) => {
  const [mp4] = readdirSync(join(dir, 'out')).filter((f) => f.endsWith('.mp4'))
  return tonosDe(join(dir, 'out', mp4)).slice(0, 6)
}

for (const como of ['movida', 'copiada'])
  test(`la carpeta ${como} suena con su música y con el audio de sus escenas`, { skip: !hay }, async (t) => {
    const c = await abrir(t)
    const nueva = join(dirname(c.suyo), 'otra')
    deClips(c.suyo)
    writeFileSync(join(c.suyo, 'recortes.json'), edicionDeClips(c.suyo))
    if (como === 'copiada') {
      cpSync(c.suyo, nueva, { recursive: true })
      deClips(c.suyo, true)
    } else renameSync(c.suyo, nueva)
    const antes = como === 'copiada' ? contenido(c.suyo) : []
    const guardado = readFileSync(join(nueva, 'recortes.json'), 'utf8')
    c.pasarA(nueva)

    // El segundo export no depende de lo que el primero reescribe.
    for (const fps of [24, 25]) {
      await c.exportar(conFps(fps))
      assert.deepEqual(suenaEn(nueva), SUENA, `el MP4 a ${fps}`)
    }
    for (const [i, lugar] of LUGARES.entries()) {
      assert.equal(await c.previa(undefined, i), join(nueva, lugar))
      // Da igual que se pida la onda con la ruta de ahora o con la guardada.
      const suya = await c.ondaDe(lugar)
      assert.equal(await c.ondaDe((await c.datos()).audios[i].src), suya)
      assert.equal(await c.ondaDe(JSON.parse(guardado).audios[i].src), suya)
    }
    const solo = await c.exportar({ ...conFps(25), soloAudio: 'wav' })
    assert.deepEqual(tonosDe(solo.salidaAudio ?? '').slice(0, 6), SUENA, 'solo el audio')
    const musica = await c.exportar({ ...conFps(25), soloAudio: 'wav', audioId: 'mus-1' })
    assert.ok(tonosDe(musica.salidaAudio ?? '').includes(2000), 'solo la música')

    assert.equal(readFileSync(join(nueva, 'recortes.json'), 'utf8'), guardado, 'abrir y exportar no lo reescriben')
    if (como === 'copiada') assert.deepEqual(contenido(c.suyo), antes, 'la carpeta original no cambia')
    else assert.ok(!existsSync(c.suyo), 'la carpeta de antes no vuelve')
  })

test('un proyecto de clips que viene de Windows o de Mac suena con lo suyo', { skip: !hay }, async (t) => {
  const c = await abrir(t)
  deClips(c.suyo)
  for (const [fps, raiz, barra] of [
    [24, 'C:/Users/ana/hermit/novela', '\\'],
    [25, 'C:/Users/ana/hermit/novela', '/'],
    [30, '/Users/ana/hermit/novela', '/']
  ] as const) {
    const doc = JSON.parse(edicionDeClips(raiz))
    for (const a of doc.audios) a.src = a.src.replaceAll('/', barra)
    writeFileSync(join(c.suyo, 'recortes.json'), JSON.stringify(doc))
    await c.exportar(conFps(fps))
    assert.deepEqual(suenaEn(c.suyo), SUENA, `${raiz} con ${barra}`)
    for (const [i, lugar] of LUGARES.entries()) assert.equal(await c.previa(undefined, i), join(c.suyo, lugar))
  }
})

test('con solo música, la carpeta de antes la dice su último export, también tras exportar en la nueva', {
  skip: !hay
}, async (t) => {
  const c = await abrir(t)
  const nueva = join(dirname(c.suyo), 'otra')
  deClips(c.suyo)
  writeFileSync(join(c.suyo, 'recortes.json'), edicionDeClips(c.suyo, [LUGARES[2]]))
  await c.exportar(conFps(24))
  cpSync(c.suyo, nueva, { recursive: true })
  deClips(c.suyo, true)
  c.pasarA(nueva)
  for (const fps of [25, 30]) {
    await c.exportar(conFps(fps))
    assert.deepEqual(suenaEn(nueva).slice(4), [2000, 2000], `a ${fps}`)
    assert.equal(await c.previa(), join(nueva, LUGARES[2]))
  }
})

test('un audio de fuera del proyecto se lee de donde está, aunque aquí haya otro con su nombre', {
  skip: !hay
}, async (t) => {
  const c = await abrir(t)
  deClips(c.suyo)
  const ajeno = resolve(c.suyo, '..', '..', '..', 'biblioteca', 'audio', 'fondo.wav')
  wavDe(ajeno, 1600)
  // La carpeta viene de otro lugar: se sabe cuál, y el audio de fuera no estaba ahí.
  const doc = JSON.parse(edicionDeClips('/Users/ana/novela'))
  doc.audios[2].src = ajeno.replaceAll('\\', '/')
  writeFileSync(join(c.suyo, 'recortes.json'), JSON.stringify(doc))
  assert.equal(await c.previa(undefined, 2), ajeno)
  await c.exportar(conFps(24))
  assert.deepEqual(suenaEn(c.suyo), [...SUENA.slice(0, 4), 1600, 1600])
  // Guardar tampoco lo cambia. Lo de la carpeta de antes pasa a su lugar en esta.
  await c.mandar('/api/recortes', { recortes: { ...doc, audios: (await c.datos()).audios } })
  assert.deepEqual(srcs(leido(c.suyo).audios), [LUGARES[0], LUGARES[1], doc.audios[2].src])
})

test('sin nada que diga dónde estuvo la carpeta, no se adivina: el export avisa y sigue', { skip: !hay }, async (t) => {
  const c = await abrir(t)
  deClips(c.suyo)
  writeFileSync(join(c.suyo, 'recortes.json'), edicionDeClips('/Users/ana/novela', [LUGARES[2]]))
  assert.deepEqual(srcs((await c.datos()).audios), ['/Users/ana/novela/audio/fondo.wav'])
  assert.match((await c.exportar(conFps(25))).log ?? '', /audio no encontrado, se omite: \/Users\/ana/)
})

test('lo que se guarda de un archivo del proyecto es su ruta dentro de él', { skip: !hay }, async (t) => {
  const c = await abrir(t)
  deClips(c.suyo)
  const doc = JSON.parse(edicionDeClips(c.suyo))
  writeFileSync(join(c.suyo, 'recortes.json'), JSON.stringify({ ...doc, clips: {}, audios: [] }))
  // La pestaña Proyecto.
  assert.deepEqual(srcs((await (await c.pedir('/api/recortes/audios')).json()).audios), [LUGARES[2]])
  // Separar el audio de una escena y de un video declarado.
  await c.mandar('/api/recortes/acciones', {
    acciones: ['esc-01', 'video-1'].map((clipId) => ({ tipo: 'detachAudio', clipId }))
  })
  assert.deepEqual(srcs(leido(c.suyo).audios), LUGARES.slice(0, 2))
  // Un guardado con rutas enteras (una página abierta antes de actualizar).
  await c.mandar('/api/recortes', { recortes: doc })
  assert.deepEqual(srcs(leido(c.suyo).audios), LUGARES)
})

for (const como of ['movida', 'copiada'])
  test(`abrir una carpeta ${como} no borra las copias de la biblioteca que usa`, { skip: !hay }, async (t) => {
    const c = await abrir(t)
    deClips(c.suyo)
    const [musica, sobra] = ['audio/medio-0123456789abcdef.wav', 'audio/medio-fedcba9876543210.wav']
    const fotos = ['imagenes/medio-0123456789abcdef.png', 'imagenes/medio-aaaaaaaaaaaaaaaa.png']
    wavDe(join(c.suyo, musica), 1600)
    wavDe(join(c.suyo, sobra), 300)
    mkdirSync(join(c.suyo, 'imagenes'))
    for (const f of fotos) ffmpeg('-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1', join(c.suyo, f))
    // Nada más dice dónde estuvo la carpeta: el nombre de una copia es el de su contenido.
    const doc = JSON.parse(edicionDeClips(c.suyo, [LUGARES[2]]))
    const entera = (f: string) => join(c.suyo, f).replaceAll('\\', '/')
    doc.audios[0].src = entera(musica)
    doc.imagenes = [{ id: 'img-1', src: entera(fotos[0]), desde: 0, hasta: 2, x: 0.5, y: 0.5, ancho: 0.5 }]
    doc.fuentes.push({ id: 'imagen-1', ruta: entera(fotos[1]), tipo: 'imagen' })
    writeFileSync(join(c.suyo, 'recortes.json'), JSON.stringify(doc))
    const nueva = join(dirname(c.suyo), 'otra')
    if (como === 'copiada') cpSync(c.suyo, nueva, { recursive: true })
    else renameSync(c.suyo, nueva)
    const antes = como === 'copiada' ? contenido(c.suyo) : []
    c.pasarA(nueva)
    assert.equal((await c.pedir('/api/recortes', undefined, { abrir: '1' })).status, 200)
    for (const f of [musica, ...fotos]) assert.ok(existsSync(join(nueva, f)), f)
    assert.ok(!existsSync(join(nueva, sobra)), 'la que no nombra nadie se limpia, como siempre')
    if (como === 'copiada') assert.deepEqual(contenido(c.suyo), antes, 'en la original no se borra nada')
    assert.equal(await c.previa(), join(nueva, musica))
    const { audios } = await (await c.pedir('/api/recortes/audios')).json()
    assert.ok(srcs(audios).includes(musica), 'sale en la pestaña Proyecto')
  })

test('al aparecer otro MP4, el audio separado sigue saliendo del video sin editar', { skip: !hay }, async (t) => {
  const c = await exportada(t, false)
  // Guardado desde el Editor: ya con la ruta de dentro del proyecto.
  await c.mandar('/api/recortes', { recortes: { ...leido(c.suyo), audios: (await c.datos()).audios } })
  assert.equal(leido(c.suyo).audios[0].src, 'out/final.mp4')
  mp4DeTonos(join(c.suyo, 'out', 'segundo.mp4'), TONOS_NUEVOS, -60)
  assert.equal(await c.previa('final'), join(c.suyo, 'editor', 'final', 'revision', 'maestro-01.mp4'))
  await c.exportar(conFps(25), 'final')
  assert.deepEqual(tonosDe(join(c.suyo, c.mp4)), tramo(TONOS))
  assert.ok(!existsSync(join(c.suyo, 'editor', 'final', 'out', 'final.mp4')), 'el MP4 exportado no se copia')
})
