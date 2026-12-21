import assert from 'node:assert/strict'
import childProcess, { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { CLIPS, crearLazo, hacerProyecto, recorrer, servirEditor } from '../scripts/editor-de-prueba.ts'
import { ajusteBase } from '../shared/recortes.ts'

/*
 * La API del Editor (`server/recortes.ts`) sobre el proyecto de `npm run medir-editor`: lo que contesta cada ruta,
 * comparado con lo que dice ffprobe del disco, y que atenderlo no detenga el servidor (Spec 14, fase A). Sin FFmpeg,
 * se salta.
 */

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
let carpeta = ''
let proyecto = ''
let editor: Awaited<ReturnType<typeof servirEditor>> | undefined

before(async () => {
  if (!hayFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-editor-'))
  proyecto = await hacerProyecto(join(carpeta, 'trabajo'))
  editor = await servirEditor(join(carpeta, 'trabajo'))
})

after(async () => {
  await editor?.cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

function base(): string {
  if (!editor) throw new Error('La API del Editor no arrancó')
  return editor.base
}
const q = () => `proyecto=${encodeURIComponent(proyecto)}`
async function pedir(ruta: string, init?: RequestInit) {
  const r = await fetch(`${base()}${ruta}`, init)
  return { status: r.status, tipo: r.headers.get('content-type'), cuerpo: Buffer.from(await r.arrayBuffer()) }
}
const json = async (ruta: string, init?: RequestInit) => JSON.parse((await pedir(ruta, init)).cuerpo.toString('utf8'))

/** Lo que ffprobe dice del archivo, como lo preguntaba `recortes.ts` antes de Spec 14. */
function ffprobe(ruta: string, args: string[]): string {
  return spawnSync('ffprobe', ['-v', 'error', ...args, ruta], { encoding: 'utf8' }).stdout ?? ''
}
const duracionDelVideo = (ruta: string) =>
  ffprobe(ruta, [
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=duration:format=duration',
    '-of',
    'default=nw=1:nk=1'
  ])
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)[0] ?? 0
const duracion = (ruta: string) =>
  Math.max(0, Number(ffprobe(ruta, ['-show_entries', 'format=duration', '-of', 'csv=p=0']).trim()) || 0)

// Va primero, con todo en frío: lo que el servidor ya midió no cuenta.
test('atender las peticiones del Editor no detiene el servidor más de 50 ms', { skip: !hayFfmpeg }, async (t) => {
  // Ningún programa lanzado de forma síncrona mientras tanto: esos detienen todo lo que dure el programa.
  const sincronos: string[] = []
  const originales = new Map<string, unknown>()
  for (const f of ['spawnSync', 'execFileSync', 'execSync'] as const) {
    const original = childProcess[f] as (...a: unknown[]) => unknown
    originales.set(f, original)
    Object.assign(childProcess, {
      [f]: (...a: unknown[]) => {
        sincronos.push(`${f} ${String(a[0])}`)
        return original(...a)
      }
    })
  }
  syncBuiltinESMExports()
  try {
    const { pasos, total } = await recorrer(base(), proyecto, crearLazo())
    const detalle = pasos
      .map((p) => `${p.nombre}: ${Math.round(p.ms)} ms, bloqueo ${Math.round(p.bloqueo)} ms`)
      .join('\n')
    const cuales = [...new Set(sincronos)].join(', ')
    assert.equal(sincronos.length, 0, `${sincronos.length} programas lanzados sin soltar el servidor (${cuales})`)
    t.diagnostic(`bloqueo máx. ${Math.round(total.max)} ms\n${detalle}`)
    assert.ok(total.max < 50, `el servidor se detuvo ${Math.round(total.max)} ms:\n${detalle}`)
  } finally {
    Object.assign(childProcess, Object.fromEntries(originales))
    syncBuiltinESMExports()
    // Lo que guardó el recorrido (un recorte) no entra en las demás pruebas.
    rmSync(join(proyecto, 'recortes.json'), { force: true })
  }
})

test('GET /api/recortes contesta los clips con la duración y la fecha de su archivo', {
  skip: !hayFfmpeg
}, async () => {
  const nombres = readdirSync(join(proyecto, 'clips')).sort()
  assert.equal(nombres.length, CLIPS)
  const clips = nombres.map((f) => {
    const ruta = join(proyecto, 'clips', f)
    return {
      nombre: f.replace('.mp4', ''),
      ruta: ruta.replaceAll('\\', '/'),
      duracion: duracionDelVideo(ruta),
      mtime: Math.round(statSync(ruta).mtimeMs),
      ...ajusteBase()
    }
  })
  const d = await json(`/api/recortes?${q()}`)
  assert.deepEqual(d, {
    proyecto,
    modo: 'clips',
    clips,
    audios: [],
    textos: [],
    subtitulos: [],
    estado: { estado: 'listo' }
  })
  // Otra vez, igual: lo que ya se midió se reusa sin cambiar la respuesta.
  assert.deepEqual(await json(`/api/recortes?${q()}`), d)
})

test('guardar un recorte cambia lo que contestan el GET y la línea de tiempo', { skip: !hayFfmpeg }, async () => {
  const recortes = { version: 2, clips: { 'esc-02': { desde: 1, hasta: 4 } }, orden: ['esc-02', 'esc-01'] }
  const g = await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
  assert.equal(g.ok, true)
  const d = await json(`/api/recortes?${q()}`)
  const c = d.clips.find((x: { nombre: string }) => x.nombre === 'esc-02')
  assert.equal(c.desde, 1)
  assert.equal(c.hasta, 4)
  assert.equal(d.orden[0], 'esc-02')
  const t = await json(`/api/recortes/timeline?${q()}`)
  assert.equal(t.clips.length, CLIPS)
  assert.equal(t.bloques[0].clip, 'esc-02')
  assert.equal(t.bloques[0].duracion, 3)
  rmSync(join(proyecto, 'recortes.json'), { force: true })
})

test('los audios del proyecto y su onda', { skip: !hayFfmpeg }, async () => {
  const musica = join(proyecto, 'audio', 'musica.wav')
  assert.deepEqual(await json(`/api/recortes/audios?${q()}`), {
    audios: [{ nombre: 'musica', src: musica.replaceAll('\\', '/'), duracion: duracion(musica) }]
  })
  const onda = await json(`/api/recortes/onda?${q()}&src=audio/musica.wav`)
  assert.equal(onda.porSegundo, 50)
  assert.ok(Math.abs(onda.picos.length - 30 * 50) <= 2, `${onda.picos.length} picos`)
})

test('las tiras: un índice por fuente, hojas con caché larga, y recortar no rehace nada', {
  skip: !hayFfmpeg
}, async () => {
  // El recorrido de la primera prueba ya dejó hechos los índices.
  const { fuentes } = await json(`/api/recortes/tiras?${q()}`)
  assert.equal(Object.keys(fuentes).length, CLIPS)
  const ruta = join(proyecto, 'clips', 'esc-03.mp4')
  const f = fuentes['esc-03']
  // 720×1280 a 80 px de alto: 45 px, que FFmpeg deja en 46 (par). Un cuadro cada medio segundo.
  assert.deepEqual(
    { ...f, v: '' },
    {
      v: '',
      cada: 0.5,
      n: Math.ceil(duracionDelVideo(ruta) / 0.5),
      porHoja: 60,
      ancho: 46,
      alto: 80,
      listas: [0],
      pendientes: 0
    }
  )
  const hoja = await fetch(`${base()}/api/recortes/tiras/hoja?${q()}&v=${f.v}&hoja=0`)
  assert.equal(hoja.status, 200)
  assert.equal(hoja.headers.get('content-type'), 'image/jpeg')
  assert.match(hoja.headers.get('cache-control') ?? '', /immutable/)
  const jpg = Buffer.from(await hoja.arrayBuffer())
  assert.equal(jpg.subarray(0, 2).toString('hex'), 'ffd8')
  assert.equal((await pedir(`/api/recortes/tiras/hoja?${q()}&v=${f.v}&hoja=1`)).status, 404)
  assert.equal((await pedir(`/api/recortes/tiras/hoja?${q()}&v=../x&hoja=0`)).status, 400)
  // Recortar no cambia el índice: la web ya tiene lo que necesita.
  const recortes = { version: 2, clips: { 'esc-03': { desde: 2, hasta: 4 } } }
  await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
  assert.deepEqual((await json(`/api/recortes/tiras?${q()}`)).fuentes['esc-03'], f)
  rmSync(join(proyecto, 'recortes.json'), { force: true })
})
