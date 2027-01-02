import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { conMaterial } from '../skills/video-propio/plantilla/src/material.ts'
import { finalDe } from './etapas.ts'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * «Video con tu material» lleva los subtítulos de la voz dentro de la composición y declara lo que dibuja (S-PRO-1,
 * issue 359): `armar()` de `scripts/hacer.py` (todo lo de antes del render) corre de verdad sobre un proyecto sintético,
 * con los tiempos de la voz dados, y el GET del Editor tiene que dar las líneas de subtítulos con su texto y sus tiempos,
 * los títulos, los pies de foto y las tarjetas como filas editables (S-PRO-2, `capas-propio.test.ts`), y las escenas, los videos y el sonido de
 * siempre. Y `final.py` dibuja otra vez el video, menos uno de antes que puede llevar los subtítulos quemados. Sin render,
 * sin Whisper, sin generar nada y sin instalar nada.
 */

const APP = join(import.meta.dirname, '..')
const SKILL = join(APP, 'skills', 'video-propio')
const PLANTILLA = join(SKILL, 'plantilla', 'src', 'Montaje.tsx')

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const conNumpy = spawnSync(rutaPython(), ['-I', '-c', 'import numpy']).status === 0
const falta = !hayFfmpeg ? 'sin FFmpeg' : !conNumpy ? 'sin Python con numpy' : false

const correr = (prog: string, args: string[], cwd?: string) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, { cwd }, (e, stdout, stderr) =>
      e ? falla(new Error(`${e.message}\n${stdout}\n${stderr}`)) : listo(stdout)
    )
  )
const ffmpeg = (...args: string[]) => correr('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', ...args])

/** Lo que el Whisper de Hermit daría de la voz: tres frases, con cada palabra del mismo largo para que el reparto sea exacto. */
const SEGMENTOS = [
  { start: 0, end: 2, text: 'Hoy fui con' },
  { start: 2, end: 4, text: 'Ana al mar.' },
  { start: 4, end: 6, text: 'Fin del día' }
]

const ESCENAS = [
  { tipo: 'foto', archivo: 'fuentes/a.jpg', segundos: 2, titulo: 'La playa & el sol', subtitulo: 'diciembre' },
  { tipo: 'video', archivo: 'fuentes/b.mp4', desde: 0, hasta: 1, titulo: '' },
  {
    tipo: 'collage',
    segundos: 2,
    titulo: 'La comida',
    fotos: [{ archivo: 'fuentes/a.jpg' }, { archivo: 'fuentes/a.jpg', pie: 'arepas' }]
  }
]

/** El plan del agente: intro (1 s), foto (2 s), video (1 s), collage (2 s) y cierre (2 s); la voz entra tras la intro. */
const PLAN = {
  intro: { titulo: 'Mi viaje', subtitulo: '2025', kicker: 'un video', segundos: 1 },
  cierre: { titulo: 'Gracias', segundos: 2 },
  musica: false,
  voz: 'fuentes/voz.wav',
  voz_desde: 1,
  escenas: ESCENAS
}

/** Un proyecto como el que deja `nuevo.py`, con una foto, un video y una voz sintéticos y su `plan.json`. */
async function proyecto(trabajo: string, plan: unknown, plantilla = readFileSync(PLANTILLA, 'utf8')) {
  const dir = join(trabajo, 'propio-caso')
  for (const d of ['src', 'public', 'fuentes', 'out', 'work']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'formato.txt'), 'vertical\n')
  writeFileSync(join(dir, 'src', 'Montaje.tsx'), plantilla)
  writeFileSync(join(dir, 'plan.json'), JSON.stringify(plan))
  await Promise.all([
    ffmpeg('-i', 'color=c=gray:s=64x36', '-frames:v', '1', join(dir, 'fuentes', 'a.jpg')),
    ffmpeg('-i', 'testsrc2=s=64x36:r=30:d=1', '-pix_fmt', 'yuv420p', join(dir, 'fuentes', 'b.mp4')),
    ffmpeg('-i', 'sine=duration=6', join(dir, 'fuentes', 'voz.wav'))
  ])
  return dir
}

type Palabra = { t: string; s: number; e: number }
type Linea = { id: string; inicio: number; fin: number; texto: string; palabras: Palabra[] }
type Capa = { id: string; f0: number; f1: number; html: string; pieza: string; editable?: boolean }
type Montaje = {
  ancho: number
  alto: number
  escenas: { id: string; desde: number; hasta: number }[]
  subtitulos?: { letra: number; margen: number; contorno: number; sombra: number; espaciado: number; lineas: Linea[] }
}
type Doc = {
  clips?: Capa[]
  videos: { id: string; f0: number; f1: number; src: string; pieza: string }[]
  subtitulos?: Linea[]
  estiloSubtitulos?: unknown
  escenas: { nombre: string; f0: number; f1: number }[]
  sonido?: { voz?: { desde: number; hasta: number }; sfx?: unknown[] }
}

/**
 * Lo de `hacer.py` antes del render, de verdad: lee el plan y corre `armar`. Lo único dado es lo que oiría el Whisper;
 * `oidas` dice cuántas veces se le pidió en dos corridas seguidas.
 */
async function armar(dir: string) {
  const programa = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import hacer',
    'oidas = []',
    'def transcribir(voz):',
    '    oidas.append(voz.name)',
    '    return {"segmentos": json.loads(sys.argv[2])}',
    'hacer.transcribir = transcribir',
    'for _ in range(2):',
    '    plan, errores = hacer.leer_plan()',
    '    assert not errores, errores',
    '    hacer.armar(plan, 8.0)',
    'print(json.dumps({"oidas": oidas}))'
  ].join('\n')
  const args = ['-I', '-B', '-X', 'utf8', '-c', programa, join(SKILL, 'scripts'), JSON.stringify(SEGMENTOS)]
  const salida = await correr(rutaPython(), args, dir)
  const leer = (n: string) => JSON.parse(readFileSync(join(dir, 'src', n), 'utf8'))
  return {
    oidas: JSON.parse(salida.trim().split('\n').at(-1) ?? '').oidas as string[],
    montaje: leer('montaje.json') as Montaje,
    doc: leer('edicion.json') as Doc
  }
}

const cardDePropio = () => {
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'video-propio')
  assert.ok(card, 'video-propio')
  return card
}

/** Lo que el GET del Editor da de un proyecto con su MP4 en `out/` (sin `final.py`: no dibuja nada). */
async function abrir(trabajo: string, dir: string) {
  if (!existsSync(join(dir, 'out', 'final.mp4')))
    await ffmpeg(
      ...['-i', 'color=c=black:s=36x64:r=30:d=8', '-f', 'lavfi', '-i', 'sine=duration=8', '-pix_fmt', 'yuv420p'],
      ...['-c:a', 'aac', '-shortest', join(dir, 'out', 'final.mp4')]
    )
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-propio-'))
  mkdirSync(join(app, 'skills', 'video-base', 'scripts'), { recursive: true })
  const { api } = apiRecortes(
    app,
    () => [{ ...cardDePropio(), cwd: trabajo }],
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
  try {
    const puerto = await new Promise<number>((listo) =>
      servidor.listen(0, '127.0.0.1', () => listo((servidor.address() as AddressInfo).port))
    )
    const r = await fetch(`http://127.0.0.1:${puerto}/api/recortes?proyecto=${encodeURIComponent(dir)}`)
    assert.equal(r.status, 200)
    return await r.json()
  } finally {
    await new Promise((listo) => {
      servidor.close(listo)
      servidor.closeAllConnections()
    })
    rmSync(app, { recursive: true, force: true })
  }
}

/** Corre `f` en una carpeta de trabajo propia, que se borra al acabar. */
async function enTrabajo(f: (trabajo: string) => Promise<void>) {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-propio-'))
  try {
    await f(trabajo)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
}

type Fila = { id: string; capa?: string; texto: string; desde: number; hasta: number; editable?: boolean }

test('los subtítulos de la voz van en el montaje y el Editor los da con su texto y sus tiempos', { skip: falta }, () =>
  enTrabajo(async (trabajo) => {
    const dir = await proyecto(trabajo, PLAN)
    const { montaje, doc, oidas } = await armar(dir)
    // Una voz se oye una vez, aunque `hacer.py` corra otra vez.
    assert.deepEqual(oidas, ['voz.wav'])
    // Corridos por `voz_desde` (1 s), de hasta 4 palabras y cortados tras el punto. La tarjeta de cierre empieza en 6 s:
    // la palabra que la cruza acaba ahí y lo que se dice después no va.
    const lineas = montaje.subtitulos?.lineas ?? []
    assert.deepEqual(
      lineas.map((l) => [l.id, l.texto, l.inicio, l.fin]),
      [
        ['sub-1', 'HOY FUI CON ANA', 1, 3.75],
        ['sub-2', 'AL MAR.', 3.75, 5],
        ['sub-3', 'FIN DEL', 5, 6]
      ]
    )
    assert.deepEqual(lineas[0].palabras[1], { t: 'FUI', s: 1.67, e: 2.33 })
    // Lo declarado son las mismas líneas que dibuja la plantilla, y el Editor las da editables, con los cuadros en que
    // se ven: la del corte en 3,75 s (el cuadro 112,5) se va en el 113.
    assert.deepEqual(doc.subtitulos, lineas)
    // Sin estilo propio: la plantilla aún no lee los subtítulos cambiados, y el Editor no puede ofrecerlo.
    assert.equal(doc.estiloSubtitulos, undefined)
    const d = await abrir(trabajo, dir)
    assert.deepEqual(
      d.subtitulos.map((s: Linea & { ref?: boolean; editable?: boolean }) => [
        ...[s.id, s.texto, s.inicio, s.fin, s.ref, s.editable, s.palabras.length]
      ]),
      lineas.map((l) => [
        ...[l.id, l.texto, l.inicio === 3.75 ? 3.77 : l.inicio, l.fin === 3.75 ? 3.77 : l.fin, true, true],
        l.palabras.length
      ])
    )
  })
)

test(
  'los títulos, los pies de foto y las tarjetas son filas editables; lo demás, como antes',
  {
    skip: falta
  },
  () =>
    enTrabajo(async (trabajo) => {
      const dir = await proyecto(trabajo, PLAN)
      const { doc } = await armar(dir)
      const d = await abrir(trabajo, dir)
      assert.deepEqual(
        (d.textos as Fila[]).filter((t) => t.capa !== 'material').map((t) => [t.id, t.capa, t.texto, t.desde, t.hasta]),
        [
          ['intro-tarjeta', 'tarjeta', 'un video Mi viaje 2025', 0, 1],
          ['e1-titulo', undefined, 'La playa & el sol', 1, 3],
          ['e1-subtitulo', undefined, 'diciembre', 1, 3],
          ['e3-pie-2', undefined, 'arepas', 4, 6],
          ['e3-titulo', undefined, 'La comida', 4, 6],
          ['cierre-tarjeta', 'tarjeta', 'Gracias', 6, 8]
        ]
      )
      for (const t of d.textos as Fila[]) assert.equal(!!t.editable, t.capa !== 'material', t.id)
      // Un id por capa en todo el archivo.
      const ids = [...(doc.clips ?? []), ...doc.videos].map((c) => c.id)
      assert.equal(new Set(ids).size, ids.length)
      // Las escenas, los videos y el sonido, los de siempre.
      assert.deepEqual(
        d.escenas.map((e: { nombre: string; desde: number; hasta: number }) => [e.nombre, e.desde, e.hasta]),
        [
          ['Mi viaje', 0, 1],
          ['La playa & el sol', 1, 3],
          ['Video 3', 3, 4],
          ['La comida', 4, 6],
          ['Gracias', 6, 8]
        ]
      )
      assert.deepEqual(
        doc.videos.map((v) => [v.id, v.f0, v.f1, v.pieza]),
        [['v3', 90, 120, 'material']]
      )
      assert.ok(existsSync(join(dir, 'public', doc.videos[0].src)))
      const audios = d.audios as { id: string; en: number; fin: number }[]
      assert.deepEqual(
        audios.filter((a) => a.id === 'dec-voz').map((a) => [a.en, a.fin]),
        [[1, 6]]
      )
      assert.equal(audios.filter((a) => a.id.startsWith('dec-sfx-')).length, 6)
    })
)

test('sin voz no hay subtítulos, y con `subtitulos: false` la voz va sin ellos', { skip: falta }, () =>
  enTrabajo(async (trabajo) => {
    const antes = 'la plantilla de un proyecto de antes'
    const { voz: _voz, ...sinVoz } = PLAN
    const mudo = await armar(await proyecto(join(trabajo, 'mudo'), sinVoz, antes))
    assert.equal(mudo.montaje.subtitulos, undefined)
    assert.equal(mudo.doc.subtitulos, undefined)
    assert.deepEqual(mudo.oidas, [])
    // También sin subtítulos la plantilla de antes se cambia: no leería lo que el Editor cambie en los títulos.
    const suyo = (...n: string[]) => readFileSync(join(trabajo, 'mudo', 'propio-caso', ...n), 'utf8')
    assert.equal(suyo('src', 'Montaje.tsx'), readFileSync(PLANTILLA, 'utf8'))
    assert.equal(suyo('src', 'edicion.ts'), readFileSync(join(PLANTILLA, '..', 'edicion.ts'), 'utf8'))
    assert.equal(suyo('work', 'Montaje-antes.tsx'), antes)
    const quitados = await armar(await proyecto(join(trabajo, 'quitados'), { ...PLAN, subtitulos: false }))
    assert.deepEqual(quitados.montaje.subtitulos?.lineas, [])
    assert.equal(quitados.doc.subtitulos, undefined)
    assert.deepEqual(quitados.oidas, [])
  })
)

test('los subtítulos salen con las líneas y las medidas con que los quemaba `subtitulos.py`', { skip: falta }, () =>
  enTrabajo(async (trabajo) => {
    const dir = await proyecto(trabajo, PLAN)
    const { montaje } = await armar(dir)
    const programa = [
      'import json, sys',
      'sys.path.insert(0, sys.argv[1])',
      'import subtitulos as s',
      'palabras = [(a, min(b, 6.0), t) for a, b, t in s.palabras_tiempo(json.loads(sys.argv[2]), 1.0) if a < 6.0]',
      'print(s.ass(palabras, s.ESTILOS["propio"], 1080, 1920))'
    ].join('\n')
    const base = join(APP, 'skills', 'video-base', 'scripts')
    const ass = await correr(
      rutaPython(),
      ['-I', '-B', '-X', 'utf8', '-c', programa, base, JSON.stringify(SEGMENTOS)],
      dir
    )
    const estilo = /^Style: (.*)$/m.exec(ass)?.[1].split(',') ?? []
    const s = montaje.subtitulos
    // Fontsize, Spacing, Outline, Shadow y MarginV de la línea `Style`.
    assert.deepEqual(
      [s?.letra, s?.espaciado, s?.contorno, s?.sombra, s?.margen],
      [2, 13, 16, 17, 21].map((i) => Number(estilo[i]))
    )
    const dichas = [...ass.matchAll(/^Dialogue: 0,(\S+?),(\S+?),Sub,,0,0,0,,(.*)$/gm)].map((m) => [
      ...[m[1], m[2]].map((t) => t.split(':').reduce((a, x) => a * 60 + Number(x), 0)),
      m[3].replace(/\{[^}]*\}/g, '').trim()
    ])
    assert.deepEqual(
      s?.lineas.map((l) => [l.inicio, l.fin, l.texto]),
      dichas
    )
    // La plantilla dibuja ese bloque encima de todo, y la skill ya no manda quemarlos.
    assert.match(
      readFileSync(PLANTILLA, 'utf8'),
      /\{D\.subtitulos && <LineasDeLaVoz subs=\{D\.subtitulos\} lineas=\{lineas\} \/>\}/
    )
    assert.ok(!readFileSync(join(SKILL, 'SKILL.md'), 'utf8').includes('--estilo propio'))
  })
)

test(
  'un proyecto de antes se abre igual, y al rehacerlo con `hacer.py` su plantilla ya dibuja los subtítulos',
  {
    skip: falta
  },
  () =>
    enTrabajo(async (trabajo) => {
      const antes = 'la plantilla de un proyecto de antes'
      const dir = await proyecto(trabajo, PLAN, antes)
      // La declaración que dejaba `hacer.py`: escenas, videos y sonido.
      const vieja = {
        ...{ titulo: 'propio-caso', fps: 30, ancho: 1080, alto: 1920, duracion: 240 },
        escenas: [{ nombre: 'Mi viaje', f0: 0, f1: 30 }],
        videos: []
      }
      writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify(vieja))
      const d = await abrir(trabajo, dir)
      assert.deepEqual([d.textos, d.subtitulos, d.escenas.length], [[], [], 1])
      await armar(dir)
      assert.equal(readFileSync(join(dir, 'src', 'Montaje.tsx'), 'utf8'), readFileSync(PLANTILLA, 'utf8'))
      assert.equal(readFileSync(join(dir, 'work', 'Montaje-antes.tsx'), 'utf8'), antes)
    })
)

test('`final.py` es el del estilo: dibuja otra vez con `terminar.py`, y no toca un MP4 que puede llevarlos quemados', () =>
  enTrabajo(async (trabajo) => {
    const final = join(SKILL, 'scripts', 'final.py')
    assert.equal(finalDe(cardDePropio()), final)
    // El `final.py` de verdad junto a un `terminar.py` que solo anota lo que recibe.
    const scripts = join(trabajo, 'skill', 'scripts')
    const dir = join(trabajo, 'propio-caso')
    for (const d of [scripts, join(dir, 'src'), join(dir, 'out')]) mkdirSync(d, { recursive: true })
    copyFileSync(final, join(scripts, 'final.py'))
    cpSync(join(SKILL, '..', 'video-base', 'scripts'), join(trabajo, 'video-base', 'scripts'), { recursive: true })
    writeFileSync(
      join(scripts, 'terminar.py'),
      'import json, sys\nopen("pedido.json", "w").write(json.dumps(sys.argv[1:]))\n'
    )
    writeFileSync(join(dir, 'out', 'final.mp4'), 'el video')
    const lanzar = (montaje: unknown, env: Record<string, string> = {}) => {
      rmSync(join(dir, 'pedido.json'), { force: true })
      writeFileSync(join(dir, 'src', 'montaje.json'), JSON.stringify(montaje))
      const { HERMIT_RENDER: _r, ...limpio } = process.env
      const args = ['-B', '-X', 'utf8', join(scripts, 'final.py')]
      const r = spawnSync(rutaPython(), args, { cwd: dir, encoding: 'utf8', env: { ...limpio, ...env } })
      const pedido = join(dir, 'pedido.json')
      return {
        codigo: r.status,
        salida: r.stdout,
        pedido: existsSync(pedido) && JSON.parse(readFileSync(pedido, 'utf8'))
      }
    }
    const voz = { voz: { src: 'sonido/voz.wav', desde: 0, hasta: 30, volumen: 1 } }
    // Sin `--sin-portada`: `terminar.py` le devuelve su portada al vertical.
    for (const montaje of [{ sonido: voz, subtitulos: { lineas: [] } }, { sonido: {} }, {}]) {
      const r = lanzar(montaje)
      assert.equal(r.codigo, 0, r.salida)
      assert.equal(r.pedido.length, 1)
    }
    // Con voz y sin el bloque, el video es de antes: «Renderizar» lo dice y «Exportar MP4» sigue con el que hay.
    const deAntes = lanzar({ sonido: voz })
    assert.deepEqual([deAntes.codigo, deAntes.pedido], [1, false])
    assert.match(deAntes.salida, /puede llevar los subtítulos quemados/)
    const exportar = lanzar({ sonido: voz }, { HERMIT_RENDER: 'editor' })
    assert.deepEqual([exportar.codigo, exportar.pedido], [0, false])
    assert.equal(readFileSync(join(dir, 'out', 'final.mp4'), 'utf8'), 'el video')
  }))

// ——— Cambiar el material (issue 667)

type ConMaterial = {
  fps: number
  escenas: { id: string; material?: string; fotos?: { material?: string }[] }[]
  material: { id: string; f0: number; src: string; desde: number; hueco: string }[]
  huecos: Record<string, { tipo: string; ref?: string; fuente?: string; nombre?: string }>
}
const JPG = 'tuyo/medio-0123456789abcdef.jpg'
const MP4 = 'tuyo/medio-fedcba9876543210.mp4'

test('cada foto y cada video del plan se puede cambiar, también los del collage', { skip: falta }, () =>
  enTrabajo(async (trabajo) => {
    const dir = await proyecto(trabajo, PLAN)
    const { montaje, doc } = await armar(dir)
    const m = montaje as unknown as ConMaterial
    const { huecos, ...declarado } = doc as Doc & { huecos: ConMaterial['huecos'] }
    // Una fila por sitio, con el mismo hueco en el montaje (lo que dibuja la plantilla) y en la declaración.
    assert.deepEqual(
      m.material.map((x) => [x.id, m.huecos[x.hueco]?.tipo, huecos[x.hueco]?.nombre]),
      [
        ['e1-foto', 'foto', 'a.jpg'],
        ['v3', 'clip', 'b.mp4'],
        ['e3-foto-1', 'foto', 'a.jpg'],
        ['e3-foto-2', 'foto', 'a.jpg']
      ]
    )
    // De cada archivo va solo su nombre, y el montaje no lleva ni eso: la ruta de la persona se queda en `plan.json`.
    for (const [id, h] of Object.entries(huecos)) {
      assert.deepEqual(m.huecos[id], { tipo: h.tipo })
      assert.deepEqual([h.ref, h.fuente], [h.nombre, h.nombre])
    }
    assert.equal(Object.keys(m.huecos).length, Object.keys(huecos).length)
    for (const f of ['edicion.json', 'montaje.json'])
      assert.doesNotMatch(readFileSync(join(dir, 'src', f), 'utf8'), /fuentes[\\/]/, f)
    assert.equal(new Set(m.material.map((x) => x.hueco)).size, 4)
    const filas = [...(declarado.clips ?? []), ...declarado.videos] as (Capa & { hueco?: string })[]
    for (const x of m.material) assert.equal(filas.find((f) => f.id === x.id)?.hueco, x.hueco, x.id)
    assert.deepEqual(
      m.escenas.flatMap((e) => e.fotos?.map((f) => f.material) ?? e.material ?? []),
      m.material.map((x) => x.id)
    )
    // El Editor las da con su hueco, y las deja cambiar.
    const d = await abrir(trabajo, dir)
    const material = (d.textos as (Fila & { hueco?: string })[]).filter((t) => t.capa === 'material')
    assert.deepEqual(material.map((t) => `${t.id} ${t.texto}`).sort(), [
      'e1-foto a.jpg',
      'e3-foto-1 a.jpg',
      'e3-foto-2 a.jpg',
      'v3 b.mp4'
    ])

    // La plantilla las cambia con la regla de todos los estilos.
    const [una, clip] = m.material.map((x) => x.hueco)
    const material2 = {
      [una]: { src: JPG, tipo: 'foto', nombre: 'yo.jpg' },
      [clip]: { src: MP4, tipo: 'clip', desde: 2, nombre: 'mar.mp4' }
    }
    const datos = { fps: m.fps, clips: [], videos: m.material, huecos: m.huecos }
    const r = conMaterial(datos, { material: material2 }).videos
    assert.deepEqual(
      r.map((v) => [v.src === m.material.find((x) => x.id === v.id)?.src, v.desde, !!v.foto]),
      [
        [false, 0, true],
        [false, 60, false],
        [true, 0, false],
        [true, 0, false]
      ]
    )
    // Y hacer el video otra vez no se las lleva, aunque el video del plan se recorte de otra manera.
    mkdirSync(join(dir, 'public', 'tuyo'), { recursive: true })
    for (const n of [JPG, MP4]) writeFileSync(join(dir, 'public', n), 'x')
    writeFileSync(join(dir, 'public', 'edicion.json'), JSON.stringify({ material: material2 }))
    const otro = {
      ...PLAN,
      escenas: ESCENAS.map((e) => (e.tipo === 'video' ? { ...e, desde: 0.1, hasta: 1 } : e))
    }
    writeFileSync(join(dir, 'plan.json'), JSON.stringify(otro))
    const n = (await armar(dir)).montaje as unknown as ConMaterial
    const suyos = conMaterial({ ...datos, videos: n.material, huecos: n.huecos }, { material: material2 }).videos
    assert.deepEqual(
      suyos.map((v) => v.src).filter((s) => s.startsWith('tuyo/')),
      [JPG, MP4]
    )
    // `FUENTES.md` lo dice, también sin la ruta.
    const fuentes = readFileSync(join(dir, 'FUENTES.md'), 'utf8')
    assert.match(fuentes, /yo\.jpg \| `a\.jpg` \|/)
    assert.doesNotMatch(fuentes, /fuentes[\\/]/)
    // Si falta el archivo, se para y dice cuál.
    rmSync(join(dir, 'public', JPG))
    await assert.rejects(armar(dir), /Falta un archivo .*«yo\.jpg»/)
  })
)

test('dos archivos que se llaman igual en carpetas distintas son dos huecos', () => {
  const programa = `
import json, os, sys, tempfile
from pathlib import Path
sys.path.insert(0, sys.argv[1])
with tempfile.TemporaryDirectory() as tmp:
    dir = Path(tmp).resolve()
    for r in ("src/material.ts", "uno/a.jpg", "dos/a.jpg"):
        (dir / r).parent.mkdir(exist_ok=True)
        (dir / r).write_text("lo mismo")
    import hacer
    hacer.RAIZ = dir
    plan = {"escenas": [{"tipo": "foto", "titulo": "Hoy", "origen": o} for o in ("uno/a.jpg", str(dir / "dos/a.jpg"))]}
    datos = {"escenas": [{"id": f"e{k}", "tipo": "plano", "src": "media/x.jpg", "desde": 0, "hasta": 30} for k in (1, 2)]}
    huecos = hacer.con_sus_huecos(plan, datos)
    print(json.dumps({"nombres": [h["nombre"] for h in huecos.values()], "archivos": [i.split("-")[0] for i in huecos],
                      "filas": [m["hueco"] for m in datos["material"]], "ids": list(huecos), "ruta": tmp in json.dumps([datos, huecos])}))
`
  const r = spawnSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', programa, join(SKILL, 'scripts')], {
    encoding: 'utf8'
  })
  assert.equal(r.status, 0, r.stderr)
  const d = JSON.parse(r.stdout)
  assert.deepEqual(d.nombres, ['a.jpg', 'a.jpg'])
  assert.notEqual(d.archivos[0], d.archivos[1])
  assert.deepEqual(d.filas, d.ids)
  assert.equal(d.ruta, false)
})

test('un montaje de antes, sin `material`, se dibuja como siempre', () => {
  const tsx = readFileSync(PLANTILLA, 'utf8')
  assert.match(tsx, /videos: D\.material \?\? \[\], huecos: D\.huecos/)
  // Sin nada suyo, cada sitio dibuja lo del plan con el estilo de su sitio.
  assert.match(tsx, /if \(!suyo\) return video \? <OffthreadVideo src=\{staticFile\(src\)\} muted style=\{estilo\} \/>/)
})
