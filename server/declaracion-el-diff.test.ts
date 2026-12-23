import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * «El Diff» declara lo que pega encima de cada escena y sus subtítulos (S-DIF-1, issue 199): `declarar()` de
 * `scripts/hacer.py` lee `src/timeline.json` (lo que dibuja la plantilla, que no se toca) y escribe con
 * `declaracion.py` cada rótulo y sello como `texto`, cada logo y recorte como `material`, la mano que señala como
 * `adorno` y, en vertical, el gancho, el sello del programa y las páginas de subtítulos (`subtitulos[]`). El Editor las
 * muestra de solo lectura. Se corre el paso real de la declaración sobre un episodio sintético: sin render, sin generar
 * nada, sin agentes y sin instalar nada.
 */

const APP = join(import.meta.dirname, '..')
const SCRIPTS = join(APP, 'skills', 'video-el-diff', 'scripts')

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error

const correr = (prog: string, args: string[], cwd?: string) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, { cwd }, (e, stdout, stderr) =>
      e ? falla(new Error(`${e.message}\n${stderr}`)) : listo(stdout)
    )
  )

const p = (t: string, s: number, e: number) => ({ t, s, e })

/**
 * Dos beats de 2 s a 30 fps (120 cuadros). En el primero, la cifra entra en «empresa» (cuadro 15) y el logo desde el
 * principio, quieto, hasta el final del beat más el papel que cae encima del siguiente (61 cuadros: el beat más uno).
 * En el segundo, el sello en «falso» (cuadro 87), el recorte del cuadro 66 hasta «falso», la mano desde el principio y
 * la traducción desde un cuarto del beat (cuadro 75); el recorte que no llega a verse (entra después de salir) no es
 * capa.
 */
const BEATS = [
  {
    id: 'b01',
    inicio: 0,
    fin: 2,
    palabras: [p('Hoy', 0.1, 0.4), p('la', 0.4, 0.5), p('empresa', 0.5, 1), p('mintió.', 1, 1.5)],
    v: {
      tipo: 'titular',
      encima: [
        { tipo: 'rotulo', texto: '$6,300 M', estilo: 'crema', en: 'empresa', corre: 100 },
        { tipo: 'logo', img: 'logos/acme.png', t: 0, quieto: true }
      ]
    }
  },
  {
    id: 'b02',
    inicio: 2,
    fin: 4,
    palabras: [p('Dijo', 2.1, 2.4), p('que', 2.4, 2.6), p('era', 2.6, 2.9), p('«falso».', 2.9, 3.5)],
    v: {
      tipo: 'captura',
      entra: 'papel',
      encima: [
        { tipo: 'rotulo', estilo: 'sello', texto: 'falso', en: 'falso', color: 'roja' },
        { tipo: 'pegado', img: 'recortes/vocera.png', t: 0.1, hasta: 'falso' },
        { tipo: 'pegado', img: 'recortes/tarde.png', t: 0.95, hasta: 'falso' },
        { tipo: 'senal', x: 0.5, y: 0.5, t: 0 },
        { tipo: 'rotulo', estilo: 'traduccion', texto: 'Dato <uno>\ny segundo', t: 0.25 }
      ]
    }
  }
]

const linea = (formato: string, conEncima = true) => ({
  fps: 30,
  duracion: 4,
  formato,
  gancho: 'LA EMPRESA\nMINTIÓ',
  parrafos: [{ id: 'p1', src: 'voz/narracion.wav', inicio: 0, duracion: 4 }],
  beats: conEncima ? BEATS : BEATS.map((b) => ({ ...b, v: { tipo: b.v.tipo } }))
})

/** Un episodio sintético: su `src/timeline.json`, su marca, la voz, la música y el MP4 entregado. */
async function episodio(trabajo: string, timeline: unknown) {
  const dir = join(trabajo, 'episodio-prueba')
  for (const d of ['src', 'public/voz', 'public/audio', 'out']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'src', 'timeline.json'), JSON.stringify(timeline))
  writeFileSync(join(dir, 'src', 'marca.json'), JSON.stringify({ nombre: 'El Noticiero', sello: 'EL NOTICIERO' }))
  for (const wav of ['voz/narracion.wav', 'audio/musica.wav'])
    await correr('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=4', join(dir, 'public', wav)])
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=108x192:r=30:d=4'],
    ...['-f', 'lavfi', '-i', 'sine=duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac'],
    ...['-shortest', join(dir, 'out', 'el-diff-final.mp4')]
  ])
  return dir
}

/** El paso real de la declaración: `declarar()` de `hacer.py`, desde la raíz del episodio, como lo llama su `main`. */
async function declarar(dir: string, gancho = 'La empresa mintió') {
  const codigo = `import sys; sys.path.insert(0, ${JSON.stringify(SCRIPTS)}); import hacer; hacer.declarar({"gancho": ${JSON.stringify(gancho)}})`
  await correr(rutaPython(), ['-B', '-X', 'utf8', '-c', codigo], dir)
  return JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
}

/** La API del Editor sobre `trabajo`, con la card de El Diff y una app de prueba (sin `final.py`: no dibuja nada). */
async function apiDelDiff(trabajo: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-diff-'))
  mkdirSync(join(app, 'skills', 'video-base', 'scripts'), { recursive: true })
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'video-el-diff')
  assert.ok(card, 'video-el-diff')
  const { api } = apiRecortes(
    app,
    () => [{ ...card, cwd: trabajo }],
    {} as Sessions,
    () => false,
    () => '',
    undefined,
    { finalDe: () => undefined }
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
    } catch (e) {
      if (!res.headersSent) responder(res, 500, { error: String(e) })
    }
  })
  const base = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  return {
    leer: async (dir: string) => (await fetch(`${base}/api/recortes?proyecto=${encodeURIComponent(dir)}`)).json(),
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

type Capa = { id: string; f0: number; f1: number; html: string; pieza: string; editable?: boolean }
type Fila = {
  id: string
  capa?: string
  texto: string
  desde: number
  hasta: number
  ref?: boolean
  editable?: boolean
}
type Linea = { id: string; inicio: number; fin: number; texto: string; palabras: { t: string; s: number; e: number }[] }

const ESCENAS = [
  { nombre: 'b01 · titular', f0: 0, f1: 60 },
  { nombre: 'b02 · captura', f0: 60, f1: 120 }
]

/** Lo de encima de los dos beats, en cualquier formato: id, pieza y cuadros. */
const ENCIMA = [
  ['b01-rotulo-1', 'texto', 15, 61],
  ['b01-logo-2', 'logo', 0, 61],
  ['b02-rotulo-1', 'texto', 87, 120],
  ['b02-pegado-2', 'material', 66, 87],
  ['b02-senal-4', 'adorno', 60, 120],
  ['b02-rotulo-5', 'texto', 75, 120]
]

test('El Diff vertical declara sus rótulos, sellos, logos, recortes, el gancho, su sello y sus subtítulos', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-diff-'))
  try {
    const dir = await episodio(trabajo, linea('vertical'))
    const antes = readFileSync(join(dir, 'src', 'timeline.json'))
    const doc = await declarar(dir)
    // Lo que el render lee no cambia: la declaración solo escribe src/edicion.json.
    assert.deepEqual(readFileSync(join(dir, 'src', 'timeline.json')), antes)
    // Lo de antes sigue igual, y en el mismo orden: el tamaño, la duración, las escenas y el sonido.
    assert.deepEqual(Object.keys(doc), [
      'titulo',
      'fps',
      'ancho',
      'alto',
      'duracion',
      'escenas',
      'sonido',
      'clips',
      'subtitulos'
    ])
    assert.deepEqual(
      [doc.titulo, doc.fps, doc.ancho, doc.alto, doc.duracion],
      ['La empresa mintió', 30, 1080, 1920, 120]
    )
    assert.deepEqual(doc.escenas, ESCENAS)
    assert.deepEqual(Object.keys(doc.sonido), ['voz', 'musica'])
    const clips: Capa[] = doc.clips
    assert.deepEqual(
      clips.map((c) => [c.id, c.pieza, c.f0, c.f1]),
      [['gancho', 'titular', 0, 120], ['sello', 'marca', 0, 120], ...ENCIMA]
    )
    // De solo lectura: ninguna es editable todavía.
    assert.ok(clips.every((c) => !('editable' in c)))
    const html = Object.fromEntries(clips.map((c) => [c.id, c.html]))
    assert.match(html.gancho, />LA EMPRESA<br>MINTIÓ</)
    assert.match(html.sello, />EL NOTICIERO</)
    // La cifra que corre se declara con la suya, la final; el sello y los rótulos, en mayúsculas como se ven.
    assert.match(html['b01-rotulo-1'], />\$6,300 M</)
    assert.match(html['b02-rotulo-1'], />FALSO</)
    assert.match(html['b01-logo-2'], /<img src="logos\/acme\.png">/)
    assert.match(html['b02-pegado-2'], /<img src="recortes\/vocera\.png">/)
    // La traducción va como se escribió (sin mayúsculas), escapada y con sus renglones.
    assert.match(html['b02-rotulo-5'], />Dato &lt;uno&gt;<br>y segundo</)
    // Las páginas de subtítulos de la plantilla (`paginasDe`): las palabras limpias en mayúsculas, con sus tiempos, y la
    // página desde un poco antes de su primera palabra hasta la siguiente (o el final).
    const subs: Linea[] = doc.subtitulos
    assert.deepEqual(
      subs.map((s) => [s.id, s.texto, s.inicio, s.fin]),
      [
        ['sub-1', 'HOY LA EMPRESA MINTIÓ', 0.04, 2.04],
        ['sub-2', 'DIJO QUE ERA FALSO', 2.04, 4]
      ]
    )
    assert.deepEqual(subs[1].palabras, [
      p('DIJO', 2.1, 2.4),
      p('QUE', 2.4, 2.6),
      p('ERA', 2.6, 2.9),
      p('FALSO', 2.9, 3.5)
    ])
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('El Diff horizontal declara lo de encima sin gancho, sin sello del programa y sin subtítulos', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-diff-'))
  try {
    const doc = await declarar(await episodio(trabajo, linea('horizontal')))
    assert.deepEqual([doc.ancho, doc.alto], [1920, 1080])
    assert.deepEqual(
      doc.clips.map((c: Capa) => [c.id, c.pieza, c.f0, c.f1]),
      ENCIMA
    )
    assert.equal(doc.subtitulos, undefined)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('el Editor muestra los rótulos, los materiales y los subtítulos de El Diff, de solo lectura', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-diff-'))
  const api = await apiDelDiff(trabajo)
  try {
    const dir = await episodio(trabajo, linea('vertical'))
    await declarar(dir)
    const d = await api.leer(dir)
    assert.equal(d.modo, 'post')
    assert.deepEqual(
      d.textos.map((t: Fila) => [t.id, t.capa ?? 'texto', t.texto, t.desde, t.hasta, !!t.ref, !!t.editable]),
      [
        ['gancho', 'texto', 'LA EMPRESA MINTIÓ', 0, 4, true, false],
        ['sello', 'texto', 'EL NOTICIERO', 0, 4, true, false],
        ['b01-rotulo-1', 'texto', '$6,300 M', 0.5, 2.03, true, false],
        ['b01-logo-2', 'material', 'acme.png', 0, 2.03, true, false],
        ['b02-rotulo-1', 'texto', 'FALSO', 2.9, 4, true, false],
        ['b02-pegado-2', 'material', 'vocera.png', 2.2, 2.9, true, false],
        ['b02-rotulo-5', 'texto', 'Dato <uno> y segundo', 2.5, 4, true, false]
      ]
    )
    assert.deepEqual(
      d.subtitulos.map((s: Linea & { ref?: boolean }) => [s.texto, s.inicio, s.fin, !!s.ref, s.palabras.length]),
      [
        ['HOY LA EMPRESA MINTIÓ', 0.04, 2.04, true, 4],
        ['DIJO QUE ERA FALSO', 2.04, 4, true, 4]
      ]
    )
    assert.deepEqual(
      d.audios.map((a: { id: string }) => a.id),
      ['dec-voz', 'dec-musica']
    )
  } finally {
    await api.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('un episodio de antes, sin nada encima ni subtítulos, se declara y se abre como siempre', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-diff-'))
  const api = await apiDelDiff(trabajo)
  try {
    const dir = await episodio(trabajo, { ...linea('horizontal', false), formato: undefined })
    // Lo que escribía `declarar()` antes de las capas: las mismas claves, en el mismo orden, sin `clips` ni `subtitulos`.
    const doc = await declarar(dir)
    assert.deepEqual(Object.keys(doc), ['titulo', 'fps', 'ancho', 'alto', 'duracion', 'escenas', 'sonido'])
    assert.deepEqual(doc.escenas, ESCENAS)
    const d = await api.leer(dir)
    assert.deepEqual([d.textos, d.subtitulos], [[], []])
    // Y la declaración que ya tiene en disco un episodio de antes (escrita por el `declarar()` de antes) se abre igual.
    const vieja = { ...doc, sonido: { voz: doc.sonido.voz } }
    writeFileSync(join(dir, 'src', 'edicion.json'), `${JSON.stringify(vieja, null, 1)}\n`)
    const v = await api.leer(dir)
    assert.deepEqual([v.textos, v.subtitulos], [[], []])
    assert.deepEqual(
      v.audios.map((a: { id: string }) => a.id),
      ['dec-voz']
    )
  } finally {
    await api.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('la huella del render de El Diff no cambia con src/edicion.json y sí con lo demás de src/', async () => {
  // `huella_base` de `final.py`: lo que lee el render. La declaración es del Editor, no del render; cambiarla no debe
  // volver a renderizar los tramos (docs/agents/editor-declaracion.md, F2).
  const dir = mkdtempSync(join(tmpdir(), 'hermit-diff-huella-'))
  try {
    mkdirSync(join(dir, 'src'))
    writeFileSync(join(dir, 'src', 'timeline.json'), JSON.stringify({ fps: 30, duracion: 1, parrafos: [], beats: [] }))
    writeFileSync(join(dir, 'src', 'edicion.json'), '{"a":1}')
    writeFileSync(join(dir, 'src', 'Video.tsx'), 'uno')
    const codigo = [
      'import sys, json, types',
      'from pathlib import Path',
      // Pillow solo lo usa la hoja del final: sin él (el CI, la app instalada) la huella se calcula igual.
      'try:\n    import PIL  # noqa: F401\nexcept ImportError:\n    sys.modules["PIL"] = types.SimpleNamespace(Image=None)',
      `sys.path.insert(0, ${JSON.stringify(SCRIPTS)})`,
      'import final',
      'r = Path(".")',
      'print(final.huella_base(r, json.loads((r / "src" / "timeline.json").read_text())).hexdigest())'
    ].join('\n')
    const huella = async () => (await correr(rutaPython(), ['-B', '-X', 'utf8', '-c', codigo], dir)).trim()
    const antes = await huella()
    writeFileSync(join(dir, 'src', 'edicion.json'), '{"a":1,"clips":[]}')
    assert.equal(await huella(), antes, 'src/edicion.json cambió la huella del render')
    writeFileSync(join(dir, 'src', 'Video.tsx'), 'dos')
    assert.notEqual(await huella(), antes, 'otro archivo de src/ ya no cambia la huella')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
