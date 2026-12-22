import assert from 'node:assert/strict'
import { execFile, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { type LineaVoz, tiemposDeVoz, VOZ_ENTRE_LINEAS, VOZ_INICIO } from '../shared/recortes.ts'
import { pythonDelSistema } from './medios.ts'

/*
 * La voz de una sola línea (Spec 15.D): `voz_tts.py linea <proyecto> <escena> <indice>` hace solo el WAV de esa línea
 * y vuelve a armar `revision/<escena>-voz.mp4`. La API de voz de Hermit nunca se llama de verdad: aquí la contesta un
 * servidor de mentira que escribe un tono corto con FFmpeg. Sin FFmpeg, lo que lo necesita se salta.
 */

const script = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts', 'voz_tts.py')
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error

/** Corre `codigo` con el módulo `voz_tts.py` cargado como `mod`, y devuelve lo que imprime en su última línea. */
function conModulo(codigo: string): unknown {
  const programa = [
    'import importlib.util, json',
    `spec = importlib.util.spec_from_file_location("voz_tts", ${JSON.stringify(script)})`,
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    codigo
  ].join('\n')
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout.trim().split('\n').at(-1) ?? 'null')
}

test('la regla de las líneas es la de voz_tts.py: sus constantes y su tiempos()', () => {
  assert.deepEqual(conModulo('print(json.dumps([mod.INICIO, mod.ENTRE_LINEAS]))'), [VOZ_INICIO, VOZ_ENTRE_LINEAS])
  const casos: [number[], number][] = [
    [[1.5, 2, 4], 7],
    [[0.8], 8],
    [[2.25, 0.5, 1.1, 3.3], 8.04],
    [[], 5]
  ]
  for (const [duraciones, total] of casos) {
    const py = conModulo(`print(json.dumps(mod.tiempos(${JSON.stringify(duraciones)}, ${total})))`) as number[][]
    const redondo = py.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000])
    assert.deepEqual(redondo, tiemposDeVoz(duraciones, total), `tiempos(${duraciones}, ${total})`)
  }
})

/** La API de voz de mentira: cada pedido a `/api/voz/generar` deja en `salida` un tono de FFmpeg, más largo cuanto
 *  más largo el texto, y queda anotado. */
let api: Server | undefined
let url = ''
const pedidos: { voz: string; texto: string }[] = []
let carpeta = ''

before(async () => {
  if (!hayFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-voz-linea-'))
  api = createServer((req, res) => {
    let cuerpo = ''
    req.on('data', (c) => {
      cuerpo += c
    })
    req.on('end', () => {
      if (req.url !== '/api/voz/generar') {
        res.writeHead(404).end('{}')
        return
      }
      const d = JSON.parse(cuerpo) as { voz: string; texto: string; salida: string }
      pedidos.push({ voz: d.voz, texto: d.texto })
      const dur = (0.4 + d.texto.length * 0.02).toFixed(2)
      execFile(
        'ffmpeg',
        ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${dur}`, d.salida],
        (e) => {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify(e ? { estado: 'error', error: String(e) } : { estado: 'lista' }))
        }
      )
    })
  })
  await new Promise<void>((listo) => api?.listen(0, '127.0.0.1', listo))
  url = `http://127.0.0.1:${(api.address() as AddressInfo).port}`
})

after(async () => {
  if (api) await new Promise((listo) => api?.close(listo))
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/** Un proyecto con un clip de 6 s, su elenco y las líneas de `esc-01`. */
function proyectoCon(nombre: string, lineas: LineaVoz[]): string {
  const proyecto = join(carpeta, nombre)
  for (const c of ['clips', 'voces', 'revision']) mkdirSync(join(proyecto, c), { recursive: true })
  const r = spawnSync('ffmpeg', [
    ...['-v', 'error', '-nostdin', '-y'],
    ...['-f', 'lavfi', '-i', 'testsrc2=size=180x320:rate=30:duration=6'],
    ...['-f', 'lavfi', '-i', 'sine=frequency=220:duration=6'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
    join(proyecto, 'clips', 'esc-01.mp4')
  ])
  assert.equal(r.status, 0, String(r.stderr))
  writeFileSync(join(proyecto, 'voces', 'personajes.json'), JSON.stringify({ Ana: 'voz-a', Beto: 'voz-b' }))
  escribirLineas(proyecto, lineas)
  return proyecto
}
const escribirLineas = (proyecto: string, lineas: LineaVoz[]) =>
  writeFileSync(join(proyecto, 'voces', 'esc-01.json'), JSON.stringify(lineas))

/** `voz_tts.py` con la API de mentira: la entrada de una línea, o lo que se le pase a Python. */
function correr(args: string[]): Promise<{ codigo: number | null; salida: string }> {
  return new Promise((listo) => {
    const p = spawn(pythonDelSistema(), ['-B', '-X', 'utf8', ...(args[0] === '-c' ? args : [script, ...args])], {
      env: { ...process.env, HERMIT_URL: url }
    })
    let salida = ''
    p.stdout.on('data', (c) => {
      salida += c
    })
    p.stderr.on('data', (c) => {
      salida += c
    })
    p.on('close', (codigo) => listo({ codigo, salida }))
  })
}
/** Todo el montaje de la voz, como lo corre `unir.py`: `preparar()` sobre el clip. */
const prepararTodo = (proyecto: string) =>
  correr([
    '-c',
    [
      'import importlib.util',
      'from pathlib import Path',
      `spec = importlib.util.spec_from_file_location("voz_tts", ${JSON.stringify(script)})`,
      'mod = importlib.util.module_from_spec(spec)',
      'spec.loader.exec_module(mod)',
      `p = Path(${JSON.stringify(proyecto)})`,
      'mod.preparar(p, [p / "clips" / "esc-01.mp4"], p / "revision")'
    ].join('\n')
  ]).then((r) => assert.equal(r.codigo, 0, r.salida))

const manifiesto = (proyecto: string) =>
  JSON.parse(readFileSync(join(proyecto, 'revision', 'esc-01-voz.json'), 'utf8')) as {
    lineas: { voz: string | null; texto: string | null; wav: string | null; dur: number }[]
  }

const guion: LineaVoz[] = [
  { quien: 'Ana', texto: 'Hola, Beto.' },
  { quien: 'Beto', texto: '¿Qué haces aquí?' },
  { quien: 'Ana', texto: 'Te buscaba.' }
]

test('el montaje deja junto al MP4 de la voz lo que suena en él, línea por línea', { skip: !hayFfmpeg }, async () => {
  const proyecto = proyectoCon('manifiesto', guion)
  pedidos.length = 0
  await prepararTodo(proyecto)
  assert.equal(pedidos.length, 3)
  const m = manifiesto(proyecto)
  assert.deepEqual(
    m.lineas.map((l) => [l.voz, l.texto]),
    guion.map((l) => [l.quien === 'Ana' ? 'voz-a' : 'voz-b', l.texto])
  )
  for (const l of m.lineas) {
    assert.ok(l.wav && existsSync(join(proyecto, 'revision', 'voz', l.wav)), `${l.wav} existe`)
    assert.ok(l.dur > 0.3, `${l.wav} dura ${l.dur}`)
  }
  assert.ok(existsSync(join(proyecto, 'revision', 'esc-01-voz.mp4')))
})

test('regenerar una línea pide solo esa y rehace el MP4 de la voz', { skip: !hayFfmpeg }, async () => {
  const proyecto = proyectoCon('una-linea', guion)
  await prepararTodo(proyecto)
  const mp4 = join(proyecto, 'revision', 'esc-01-voz.mp4')
  const antes = statSync(mp4).mtimeMs
  const previo = manifiesto(proyecto)
  // Cambian dos líneas, pero se regenera solo la 1: la 0 sigue sonando como estaba, y queda sin regenerar.
  escribirLineas(proyecto, [
    { quien: 'Ana', texto: 'Hola, hermano.' },
    { quien: 'Beto', texto: '¿Y tú qué haces aquí tan tarde?' },
    guion[2]
  ])
  // La huella que deja la API junto al WAV viejo de la línea 1, y lo de otra escena, que no se toca.
  const carpetaWav = join(proyecto, 'revision', 'voz')
  const viejo = previo.lineas[1].wav as string
  writeFileSync(join(carpetaWav, `${viejo}.huella`), 'x')
  writeFileSync(join(carpetaWav, 'esc-02-0123456789ab.wav'), '')
  pedidos.length = 0
  const r = await correr(['linea', proyecto, 'esc-01', '1'])
  assert.equal(r.codigo, 0, r.salida)
  assert.deepEqual(pedidos, [{ voz: 'voz-b', texto: '¿Y tú qué haces aquí tan tarde?' }])
  assert.match(r.salida, /HERMIT_PROGRESO: \d+\|/)
  const m = manifiesto(proyecto)
  assert.deepEqual(m.lineas[0], previo.lineas[0], 'la línea 0 no se pidió: suena lo de antes')
  assert.equal(m.lineas[1].texto, '¿Y tú qué haces aquí tan tarde?')
  assert.ok(m.lineas[1].dur > previo.lineas[1].dur, 'la línea nueva dura lo de su WAV')
  assert.deepEqual(m.lineas[2], previo.lineas[2])
  assert.ok(statSync(mp4).mtimeMs > antes, 'el MP4 de la voz se rehízo')
  // Sin basura: de esta escena quedan solo los WAV que suenan en el MP4 nuevo; el viejo de la línea 1 se va con su
  // huella, y lo de otra escena se queda.
  const quedan = readdirSync(carpetaWav).sort()
  assert.deepEqual(
    quedan.filter((f) => f.startsWith('esc-01-')),
    m.lineas.map((l) => l.wav as string).sort()
  )
  assert.ok(!existsSync(join(carpetaWav, viejo)) && !existsSync(join(carpetaWav, `${viejo}.huella`)))
  assert.ok(quedan.includes('esc-02-0123456789ab.wav'))
  // Otra vez la misma: ya está, no se pide nada.
  pedidos.length = 0
  assert.equal((await correr(['linea', proyecto, 'esc-01', '1'])).codigo, 0)
  assert.deepEqual(pedidos, [])
})

test('regenerar una línea que no existe para sin tocar nada', { skip: !hayFfmpeg }, async () => {
  const proyecto = proyectoCon('fuera', guion)
  pedidos.length = 0
  const r = await correr(['linea', proyecto, 'esc-01', '7'])
  assert.notEqual(r.codigo, 0)
  assert.match(r.salida, /línea 7/)
  assert.deepEqual(pedidos, [])
  assert.ok(!existsSync(join(proyecto, 'revision', 'esc-01-voz.mp4')))
})
