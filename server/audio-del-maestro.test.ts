import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { CARD, servirEditor } from '../scripts/editor-de-prueba.ts'
import { type ClipRecorte, type EstadoRearme, videoQueNombra } from '../shared/recortes.ts'
import { rutaPython } from './medios.ts'

/*
 * El audio separado de un MP4 terminado (issue 362): su pista nombra el MP4 de `out/`, que es el que el export escribe.
 * Tiene que leer siempre el video sin editar, como la imagen: en el export, en el de un audio solo y en la previa. Con
 * el `unir.py` de verdad y un MP4 que da un tono distinto cada segundo, así lo que suena dice de qué segundo sale.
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

type Datos = { proyecto: string; clips: ClipRecorte[]; audios: { src: string }[] }

/** El Editor sobre una carpeta de MP4 terminados; `video`, cuál, si hay varios. */
async function abrir(t: TestContext) {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-maestro-'))
  const suyo = join(raiz, 'trabajo', CARD, 'terminado')
  mkdirSync(suyo, { recursive: true })
  const app = await servirEditor(join(raiz, 'trabajo'))
  t.after(async () => {
    await app.cerrar()
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  })
  const pedir = (ruta: string, video?: string, mas: Record<string, string> = {}) =>
    fetch(`${app.base}${ruta}?${new URLSearchParams({ proyecto: suyo, ...(video ? { video } : {}), ...mas })}`)
  const datos = async (video?: string): Promise<Datos> => (await pedir('/api/recortes', video)).json()
  /** El archivo que pide la previa para la pista, con la cuenta de `MonitorRecortes`. */
  const previa = async (video?: string) => {
    const d = await datos(video)
    const src = resolve(d.proyecto, d.audios[0].src)
    return resolve(videoQueNombra(src, d.clips)?.ruta ?? src)
  }
  /** La onda de la pista, que el servidor saca del archivo que nombra. */
  const onda = async (video?: string) => {
    const r = await pedir('/api/recortes/onda', video, { src: (await datos(video)).audios[0].src })
    assert.equal(r.status, 200)
    return r.text()
  }
  const exportar = async (pedido: object, video?: string) => {
    const r = await fetch(`${app.base}/api/recortes/rearmar`, {
      method: 'POST',
      body: JSON.stringify({ proyecto: suyo, video, ...pedido })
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
  return { suyo, datos, previa, onda, exportar }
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
