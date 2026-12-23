import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { hacerProyecto, servirEditor } from '../scripts/editor-de-prueba.ts'
import type { EstadoRearme } from '../shared/recortes.ts'
import { rutaPython } from './medios.ts'

/*
 * El avance de «Exportar MP4» (Spec 21.E): el porcentaje solo sube, los tramos que salen de la caché cuentan como hechos
 * al momento y lo que falta (`restan`) sale de la velocidad medida, y no se dice hasta tener con qué medirla. Corre el
 * `unir.py` de verdad sobre clips de un segundo en modo `--post` (sin Whisper ni capa), y el servidor con un `unir.py`
 * de mentira que escribe lo que el de verdad. Sin FFmpeg ni Python, se salta.
 */

const VIDEO_BASE = join(import.meta.dirname, '..', 'skills', 'video-base')
const python = rutaPython()
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(python, ['--version']).error
let carpeta = ''
let unir = ''

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}

before(() => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-unir-progreso-'))
  const base = join(carpeta, 'app', 'skills', 'video-base')
  cpSync(join(VIDEO_BASE, 'scripts'), join(base, 'scripts'), {
    recursive: true,
    filter: (f) => !f.includes('__pycache__')
  })
  for (const n of ['src', 'render.mjs', 'clave.mjs', 'package.json', 'remotion.config.ts'])
    cpSync(join(VIDEO_BASE, 'overlays', n), join(base, 'overlays', n), { recursive: true })
  unir = join(base, 'scripts', 'unir.py')
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/** Lo que falta según `resta` de `unir.py`, para cada `[hechos, falta, segundos]`. */
function resta(casos: [number, number, number][]): (number | null)[] {
  const r = spawnSync(
    python,
    [
      '-B',
      '-c',
      'import json, sys; sys.path.insert(0, sys.argv[1]); import unir;' +
        ' print(json.dumps([unir.resta(*c) for c in json.loads(sys.argv[2])]))',
      join(unir, '..'),
      JSON.stringify(casos)
    ],
    { encoding: 'utf8', cwd: carpeta }
  )
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

test('lo que falta no se dice hasta tener con qué medirlo, y luego sale de la velocidad', { skip: !hay }, () => {
  // 900 cuadros por hacer. Al empezar, sin nada hecho o con muy poco tiempo, no hay estimación.
  const [nada, pronto, poco, medido, despues, fin] = resta([
    [0, 900, 0],
    [60, 900, 0.5],
    [10, 900, 5],
    [90, 900, 3],
    [450, 900, 15],
    [900, 900, 30]
  ])
  assert.equal(nada, null)
  assert.equal(pronto, null, 'menos de 2 s: la velocidad aún no dice nada')
  assert.equal(poco, null, 'menos del 5 % hecho')
  // 90 cuadros en 3 s son 30 por segundo: faltan 810, 27 s.
  assert.equal(medido, 27)
  assert.equal(despues, 15)
  assert.equal(fin, 0)
})

/** Un proyecto de `n` clips de un segundo en `trabajo/<nombre>`. */
function proyectoDe(nombre: string, n: number): string {
  const dir = join(carpeta, 'trabajo', nombre)
  mkdirSync(join(dir, 'clips'), { recursive: true })
  const ids = Array.from({ length: n }, (_, i) => `esc-${String(i + 1).padStart(2, '0')}`)
  for (const [i, id] of ids.entries())
    ffmpeg(
      ...['-f', 'lavfi', '-i', `testsrc2=size=360x640:rate=30:duration=1,hue=h=${i * 70}`],
      ...['-f', 'lavfi', '-i', `sine=f=${300 + i * 80}:d=1`],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
      join(dir, 'clips', `${id}.mp4`)
    )
  writeFileSync(
    join(dir, 'fuentes.json'),
    JSON.stringify(ids.map((id) => ({ id, ruta: join(dir, 'clips', `${id}.mp4`) })))
  )
  return dir
}

type Avance = { pct: number; etapa: string; linea: number }

/** Exporta en modo post y devuelve cada avance y en qué línea de la salida salió cada estimación. */
function exportar(dir: string, clips: Record<string, object>): { avances: Avance[]; restas: number[] } {
  writeFileSync(join(dir, 'recortes.json'), JSON.stringify({ version: 2, clips, formato: 'vertical' }))
  rmSync(join(dir, 'revision', 'exportar.clave'), { force: true })
  const r = spawnSync(
    python,
    [
      ...['-B', '-X', 'utf8', unir, 'video', '--estilo', 'prueba', '--en', dir, '--formato', 'vertical'],
      ...['--resolucion', '720p', '--post', '--fuentes', join(dir, 'fuentes.json')],
      ...['--salida', join(dir, 'out', 'video.mp4')]
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  const lineas = r.stdout.split('\n')
  const avances: Avance[] = []
  const restas: number[] = []
  for (const [linea, l] of lineas.entries()) {
    const p = /^HERMIT_PROGRESO: (\d+)\|(.+)$/.exec(l)
    if (p) avances.push({ pct: Number(p[1]), etapa: p[2], linea })
    if (/^HERMIT_RESTA: /.test(l)) restas.push(linea)
  }
  return { avances, restas }
}

test('el avance de unir.py solo sube, y los tramos de la caché cuentan como hechos al momento', { skip: !hay }, () => {
  const dir = proyectoDe('avance', 4)
  const primero = exportar(dir, {})
  const pcts = primero.avances.map((a) => a.pct)
  assert.deepEqual(
    pcts,
    [...pcts].sort((a, b) => a - b),
    `el avance baja: ${pcts}`
  )
  assert.equal(pcts.at(-1), 100)
  // Lo que falta solo se dice componiendo y codificando: antes no hay velocidad que medir.
  const empieza = primero.avances.find((a) => a.etapa.startsWith('Componiendo y codificando'))
  assert.ok(empieza, 'la etapa de los tramos')
  for (const l of primero.restas) assert.ok(l > empieza.linea, 'una estimación antes de medir nada')
  // Cambia solo el último clip: 3 de los 4 tramos (90 de 120 cuadros) salen de la caché y cuentan ya hechos.
  const segundo = exportar(dir, { 'esc-04': { color: { brillo: 0.2 } } })
  const tramos = segundo.avances.find((a) => a.etapa.startsWith('Componiendo y codificando'))
  assert.equal(tramos?.etapa, 'Componiendo y codificando 1 de 4 tramos')
  assert.ok((tramos?.pct ?? 0) >= 30 + Math.floor((62 * 90) / 120), `empieza en ${tramos?.pct} %`)
  const otros = segundo.avances.map((a) => a.pct)
  assert.deepEqual(
    otros,
    [...otros].sort((a, b) => a - b)
  )
})

/** Un `unir.py` de mentira: escribe su avance con pausas, y una vez un porcentaje que baja. */
const UNIR = `import time
def linea(s):
    print(s, flush=True)
    time.sleep(0.5)
linea("HERMIT_PROGRESO: 10|Leyendo clips")
linea("HERMIT_PROGRESO: 40|Componiendo y codificando 4 de 4 tramos")
linea("HERMIT_PROGRESO: 35|Componiendo y codificando video")
linea("HERMIT_RESTA: 12")
linea("HERMIT_PROGRESO: 70|Componiendo y codificando video")
linea("HERMIT_RESTA: -")
linea("HERMIT_PROGRESO: 96|Guardando el MP4")
`

test('el servidor guarda un avance que solo sube y lo que falta solo cuando unir.py lo midió', {
  skip: !hay
}, async () => {
  const app = join(carpeta, 'mentira')
  mkdirSync(join(app, 'skills', 'video-base', 'scripts'), { recursive: true })
  writeFileSync(join(app, 'skills', 'video-base', 'scripts', 'unir.py'), UNIR)
  const trabajo = join(carpeta, 'trabajo-servidor')
  const proyecto = await hacerProyecto(trabajo, 1)
  const editor = await servirEditor(trabajo, app)
  try {
    const r = await fetch(`${editor.base}/api/recortes/rearmar`, {
      method: 'POST',
      body: JSON.stringify({ proyecto })
    })
    assert.equal(r.status, 200, await r.text())
    const vistos: (EstadoRearme & { restan?: number })[] = []
    let e: EstadoRearme & { restan?: number; log?: string } = { estado: 'corriendo' }
    for (let i = 0; i < 400 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 40))
      e = await (await fetch(`${editor.base}/api/recortes/estado?proyecto=${encodeURIComponent(proyecto)}`)).json()
      vistos.push(e)
    }
    assert.equal(e.estado, 'listo', e.log ?? '')
    const pcts = vistos.map((v) => v.progreso ?? 0)
    assert.deepEqual(
      pcts,
      [...pcts].sort((a, b) => a - b),
      `el avance baja: ${pcts}`
    )
    assert.ok(!pcts.includes(35), 'el 35 tras el 40 no se enseña')
    const restan = vistos.map((v) => v.restan)
    const primero = restan.findIndex((x) => x !== undefined)
    assert.ok(primero > 0, 'al principio no hay estimación')
    assert.equal(restan[primero], 12)
    assert.equal(e.restan, undefined, 'al acabar ya no falta nada')
    assert.ok(
      vistos.some((v, i) => i > primero && v.restan === undefined && v.estado === 'corriendo'),
      'unir.py la quita cuando ya no la puede medir'
    )
  } finally {
    await editor.cerrar()
  }
})
