// La ruta que da el sonido de un clip al revés por bloques: qué admite, qué archivos sirve, y que se para con quien la
// pidió. Con el servidor de verdad del Editor sobre un proyecto hecho con FFmpeg.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { CARD, servirEditor } from '../scripts/editor-de-prueba.ts'
import { argsReves, leerPedido, MAX_BLOQUE } from './sonido-reves.ts'

const sinFfmpeg = !!spawnSync('ffmpeg', ['-version']).error || !!spawnSync('ffprobe', ['-version']).error

const pedido = (q: string) => leerPedido(new URLSearchParams(q))

test('un bloque pide un tramo que existe, a una velocidad de clip y de pocos segundos', () => {
  assert.deepEqual(pedido('desde=1&hasta=3.5'), { desde: 1, hasta: 3.5, velocidad: 1 })
  // El tope es lo que dura al sonar: a 4× son cuatro veces más segundos de fuente.
  assert.ok(!('error' in pedido(`desde=0&hasta=${MAX_BLOQUE * 4}&velocidad=4`)))
  for (const q of [
    '',
    'desde=1',
    'desde=-1&hasta=2',
    'desde=2&hasta=2',
    'desde=a&hasta=2',
    'desde=0&hasta=Infinity&velocidad=4',
    'desde=0&hasta=1&velocidad=0',
    'desde=0&hasta=1&velocidad=5',
    `desde=0&hasta=${MAX_BLOQUE + 1}`,
    `desde=0&hasta=${MAX_BLOQUE}&velocidad=0.5`
  ])
    assert.ok('error' in pedido(q), q)
})

test('FFmpeg busca cerca del tramo, no lee el archivo entero, y encadena `atempo` como `unir.py`', () => {
  const filtros = (velocidad: number) => {
    const a = argsReves('a.mp4', { desde: 60, hasta: 62, velocidad })
    assert.equal(a[a.indexOf('-ss') + 1], '59.500')
    assert.ok(a.indexOf('-ss') < a.indexOf('-i') && a.indexOf('-t') < a.indexOf('-i'))
    return a[a.indexOf('-af') + 1].split('areverse')[1]
  }
  assert.equal(filtros(1), '')
  assert.equal(filtros(1.5), ',atempo=1.5000')
  assert.equal(filtros(3), ',atempo=2,atempo=1.5000')
  assert.equal(filtros(0.25), ',atempo=0.5,atempo=0.5000')
})

let carpeta = ''
let proyecto = ''
let editor: Awaited<ReturnType<typeof servirEditor>>

before(async () => {
  if (sinFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-reves-'))
  proyecto = join(carpeta, CARD, 'uno')
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  const ffmpeg = (...args: string[]) => {
    const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', ...args], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
  }
  const imagen = ['-f', 'lavfi', '-i', 'color=black:s=64x64:r=10:d=4']
  // Un segundo a cada tono: 300, 600, 900 y 1200 Hz.
  const tonos = ['-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*300*(1+floor(t))*t)':s=48000:d=4"]
  ffmpeg(...imagen, ...tonos, '-c:v', 'mpeg4', '-c:a', 'aac', join(proyecto, 'clips', 'esc-01.mp4'))
  ffmpeg(...imagen, '-c:v', 'mpeg4', join(proyecto, 'clips', 'esc-02.mp4'))
  ffmpeg(...tonos, join(carpeta, 'ajeno.wav'))
  editor = await servirEditor(carpeta)
})

after(async () => {
  await editor?.cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

const pedir = (q: Record<string, string | number>, init?: RequestInit) =>
  fetch(
    `${editor.base}/api/recortes/reves?${new URLSearchParams({ proyecto, src: 'clips/esc-01.mp4', desde: '0', hasta: '4', ...q })}`,
    init
  )

/** El tono (Hz) de una décima del WAV, mono como la fuente, en el segundo `t`, por sus cruces por cero; 0 si calla. */
function tono(wav: Buffer, t: number): number {
  const en = wav.indexOf('data') + 8 + Math.round(t * 48000) * 2
  const x = Array.from({ length: 4800 }, (_, i) => wav.readInt16LE(en + i * 2))
  if (Math.max(...x.map(Math.abs)) < 50) return 0
  return x.filter((v, i) => i && v < 0 !== x[i - 1] < 0).length * 5
}

const cerca = (da: number, pide: number) => assert.ok(Math.abs(da - pide) <= 15, `${da} Hz y no ${pide}`)

test('da el tramo al revés, a su velocidad y con su tono; pasado el final del archivo, silencio', {
  skip: sinFfmpeg
}, async () => {
  const r = await pedir({})
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('content-type'), 'audio/wav')
  const wav = Buffer.from(await r.arrayBuffer())
  assert.ok(Math.abs((wav.length - 44) / 96000 - 4) < 0.01)
  for (const [t, hz] of [
    [0.5, 1200],
    [1.5, 900],
    [2.5, 600],
    [3.5, 300]
  ])
    cerca(tono(wav, t), hz)
  const doble = Buffer.from(await (await pedir({ velocidad: 2 })).arrayBuffer())
  assert.ok(Math.abs((doble.length - 44) / 96000 - 2) < 0.05)
  cerca(tono(doble, 0.2), 1200)
  cerca(tono(doble, 1.7), 300)
  const pasa = Buffer.from(await (await pedir({ desde: 2, hasta: 6 })).arrayBuffer())
  assert.equal(tono(pasa, 0.5), 0)
  cerca(tono(pasa, 2.5), 1200)
})

test('solo archivos del proyecto con sonido: lo demás se contesta con su error', { skip: sinFfmpeg }, async () => {
  const casos: [Record<string, string>, number][] = [
    [{ src: join(carpeta, 'ajeno.wav') }, 403],
    [{ src: '../../ajeno.wav' }, 403],
    [{ src: 'https://example.com/a.wav' }, 400],
    [{ src: '' }, 400],
    [{ src: 'clips/no-esta.mp4' }, 404],
    [{ src: 'clips/esc-02.mp4' }, 404],
    [{ proyecto: carpeta }, 404],
    [{ hasta: '60' }, 400]
  ]
  for (const [q, estado] of casos) {
    const r = await pedir(q)
    assert.equal(r.status, estado, JSON.stringify(q))
    assert.ok((await r.json()).error)
  }
})

test('si el navegador se va, su FFmpeg se para y los que esperan turno no empiezan: el siguiente entra enseguida', {
  skip: sinFfmpeg
}, async () => {
  const corta = new AbortController()
  const idos = Array.from({ length: 12 }, () => pedir({}, { signal: corta.signal }).catch(() => 'cortado'))
  await new Promise((r) => setTimeout(r, 30))
  corta.abort()
  assert.deepEqual(await Promise.all(idos), Array(12).fill('cortado'))
  const r = await pedir({})
  assert.equal(r.status, 200)
  assert.ok((await r.arrayBuffer()).byteLength > 350_000)
})
