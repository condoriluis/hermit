import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { huellaDeCapa, piezasDeTexto } from '../shared/recortes.ts'
import {
  cabeEnSuCaja,
  conCapas,
  conFantasmas,
  corrimiento,
  esSalida,
  huellaDeCapa as huellaDeLaPlantilla,
  leerCaja,
  piezasDeTexto as piezasDeLaPlantilla,
  tamQueCabe
} from '../skills/video-top/plantilla/src/edicion.ts'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Las capas editables del top (Spec 15, S-TOP-2, issue 179): su plantilla funde lo que el Editor cambió
 * (`public/edicion.json` → `capas`, con `conCapas` de `plantilla/src/edicion.ts`) y su director las declara editables:
 * cada texto del puesto en su capa, el número y el titular de una tarjeta juntos en la `tarjeta`, y cada línea del
 * karaoke. La regla es la de Publicidad (15.P, `server/edicion-capas.test.ts`).
 */

type Capa = { id: string; f0: number; f1: number; html: string; pieza: string; editable?: boolean; z: number }
const capa = (id: string, f0: number, f1: number, html: string, pieza: string, editable = true): Capa => ({
  id,
  f0,
  f1,
  html,
  pieza,
  z: 10,
  ...(editable ? { editable: true } : {})
})

// Las capas como las escribe el director del top: el número del puesto, su titular, una tarjeta (número y titular
// juntos), una línea del karaoke y los adornos (el destello y el número fantasma), que no se editan.
const NUMERO = capa('c6', 60, 150, '<div id="pn1" class="top-num" style="top:144px">NÚMERO 3</div>', 'puesto')
const TITULAR = capa('c7', 60, 150, '<div id="pt1" class="top-tit" style="top:353px">EL ESFINGE</div>', 'titular')
const TARJETA = capa(
  'c16',
  225,
  300,
  '<div id="pn3" class="top-num" style="top:691px">NÚMERO 1</div><div id="pt3" class="top-tit">EL MAINE COON</div>',
  'tarjeta'
)
const LINEA = capa(
  'c24',
  6,
  54,
  '<div class="top-karaoke"><span class="w" id="w21">LOS</span> <span class="w" id="w22">GATOS</span></div>',
  'subtitulo'
)
const FLASH = capa('c8', 60, 75, '<div id="fl7" class="top-flash"></div>', 'flash', false)
// El fantasma de la tarjeta dice de qué tarjeta es (`data-tarjeta`): la plantilla le da su tramo y su texto.
const FANTASMA = capa(
  'c15',
  225,
  300,
  '<div class="top-ghost" data-tarjeta="c16" style="top:576px;font-size:259px;opacity:0.09">NÚMERO 1</div>',
  'ghost',
  false
)
const CLIPS = [NUMERO, TITULAR, FLASH, FANTASMA, TARJETA, LINEA]

/** Lo cambiado de una capa, con la huella de la versión del estilo sobre la que se hizo. */
const con = (c: Capa, cambio: Record<string, unknown>) => ({
  ...cambio,
  huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1)
})

test('top, fundir las capas: el texto de un titular entero en su pieza, con su HTML y su id intactos', () => {
  const { clips, corridas } = conCapas(CLIPS, { capas: { c7: con(TITULAR, { texto: 'EL GATO & <SIAMÉS>' }) } }, 360)
  assert.equal(clips[1].html, '<div id="pt1" class="top-tit" style="top:353px">EL GATO &amp; &lt;SIAMÉS&gt;</div>')
  assert.deepEqual(piezasDeLaPlantilla(clips[1].html), ['EL GATO & <SIAMÉS>'])
  assert.deepEqual([clips[1].f0, clips[1].f1], [60, 150])
  assert.deepEqual(corridas, {})
  for (const i of [0, 2, 3, 4, 5]) assert.equal(clips[i], CLIPS[i])
})

test('top, fundir las capas: los tiempos mueven la capa, y solo un inicio movido corre sus animaciones', () => {
  const { clips, corridas } = conCapas(
    CLIPS,
    { capas: { c6: con(NUMERO, { f0: 70, f1: 140 }), c16: con(TARJETA, { f0: 230 }), c24: con(LINEA, { f1: 40 }) } },
    360
  )
  assert.deepEqual([clips[0].f0, clips[0].f1], [70, 140])
  assert.deepEqual([clips[4].f0, clips[4].f1], [230, 300])
  assert.deepEqual([clips[5].f0, clips[5].f1], [6, 40])
  assert.deepEqual(corridas, { c6: 10, c16: 5 })
  // El destello del corte no es del puesto que se movió: se queda en su golpe.
  assert.equal(clips[2], FLASH)
})

test('top, fundir las capas: cada texto de una tarjeta, y las palabras de una línea del karaoke', () => {
  const { clips } = conCapas(
    CLIPS,
    { capas: { c16: con(TARJETA, { textos: ['NÚMERO UNO', 3] }), c24: con(LINEA, { texto: 'LOS GATOS RAROS' }) } },
    360
  )
  // Lo que no es texto (`3`) deja el del estilo; los ids del número y del titular siguen ahí para su animación.
  assert.deepEqual(piezasDeLaPlantilla(clips[4].html), ['NÚMERO UNO', 'EL MAINE COON'])
  assert.match(clips[4].html, /id="pn3"[^>]*>NÚMERO UNO</)
  assert.match(clips[4].html, /id="pt3"/)
  const demas = conCapas(CLIPS, { capas: { c16: con(TARJETA, { textos: ['A', 'B', 'DE MÁS'] }) } }, 360).clips[4]
  assert.deepEqual(piezasDeLaPlantilla(demas.html), ['A', 'B'])
  // La palabra de más va en su copia de la última pieza, con su espacio: no se apiña con la anterior.
  assert.equal(
    clips[5].html,
    '<div class="top-karaoke"><span class="w" id="w21">LOS</span> <span class="w" id="w22">GATOS</span> ' +
      '<span class="w" id="w22-2" data-de="w22">RAROS</span></div>'
  )
  const corta = conCapas(CLIPS, { capas: { c24: con(LINEA, { texto: 'SOLO' }) } }, 360).clips[5]
  assert.deepEqual(piezasDeLaPlantilla(corta.html), ['SOLO'])
})

test('top, fundir las capas: un id desconocido, un tipo malo o un cambio huérfano se ignoran', () => {
  const malos: unknown[] = [
    { capas: { nadie: con(TITULAR, { texto: 'X' }) } },
    { capas: { c8: con(FLASH, { f0: 61 }) } },
    { capas: { c15: con(FANTASMA, { texto: 'NO SE EDITA' }) } },
    { capas: { c7: con(TITULAR, { texto: 5, textos: 'x', f0: 'a', f1: -3 }) } },
    { capas: { c7: con(TITULAR, { f0: 150, f1: 120 }) } },
    { capas: { c7: con(TITULAR, { f1: 361 }) } },
    { capas: { c7: con(TITULAR, { f0: 61.5 }) } },
    { capas: { c7: { texto: 'SIN HUELLA' } } },
    { capas: { c7: { texto: 'OTRA', huella: 'x' } } },
    { capas: { c7: con(NUMERO, { texto: 'LA DEL NÚMERO' }) } },
    { capas: { c7: [1, 2] } },
    { capas: { c7: null } },
    { capas: [] },
    { capas: 'x' },
    {}
  ]
  for (const ed of malos) {
    const r = conCapas(CLIPS, ed as never, 360)
    assert.deepEqual(r.clips, CLIPS, JSON.stringify(ed))
    assert.deepEqual(r.corridas, {})
  }
  // Rehecho el video, `c7` es otra capa: el cambio viejo no cae en ella.
  const otra = { ...TITULAR, html: '<div id="pt1" class="top-tit">OTRO PUESTO</div>' }
  const r = conCapas([otra], { capas: { c7: con(TITULAR, { texto: 'VIEJO' }) } }, 360)
  assert.equal(r.clips[0], otra)
})

test('top: un proyecto de antes (sin `capas`) da a la plantilla las mismas capas, una por una', () => {
  const r = conCapas(CLIPS, { escenas: { 'Puesto 3': { entrada: 'fundido' } } }, 360)
  assert.equal(r.clips.length, CLIPS.length)
  for (const [i, c] of r.clips.entries()) assert.equal(c, CLIPS[i])
  assert.deepEqual(r.corridas, {})
})

test('top: las piezas de texto y la huella son las mismas para el servidor y para la plantilla', () => {
  for (const c of CLIPS) {
    assert.deepEqual(piezasDeLaPlantilla(c.html), piezasDeTexto(c.html), c.html)
    assert.equal(huellaDeLaPlantilla(c.pieza, c.html, c.f0, c.f1), huellaDeCapa(c.pieza, c.html, c.f0, c.f1))
  }
  for (const html of ['<div>A&nbsp;B</div><div>&quot;C&quot; &#39;D&#39; &#233;</div>', '<div>   </div>', ''])
    assert.deepEqual(piezasDeLaPlantilla(html), piezasDeTexto(html), html)
  const raros: [unknown, unknown, unknown, unknown][] = [
    ['puesto', '<b>ÑANDÚ &amp; 🦜</b>', 0, 1],
    [undefined, undefined, undefined, undefined],
    ['titular', 7, '3', null]
  ]
  for (const c of raros) assert.equal(huellaDeLaPlantilla(...c), huellaDeCapa(...c), JSON.stringify(c))
})

test('top: el fantasma de una tarjeta sin cambios queda como estaba, el mismo objeto', () => {
  for (const ed of [{}, { capas: { c7: con(TITULAR, { texto: 'OTRO' }) } }]) {
    const fundidas = conCapas(CLIPS, ed, 360).clips
    const r = conFantasmas(fundidas, 1080, 1920)
    for (const [i, c] of r.entries()) assert.equal(c, fundidas[i], JSON.stringify(ed))
  }
})

test('top: una tarjeta movida mueve su fantasma, con el mismo texto', () => {
  const fundidas = conCapas(CLIPS, { capas: { c16: con(TARJETA, { f0: 240, f1: 290 }) } }, 360).clips
  const fantasma = conFantasmas(fundidas, 1080, 1920)[3]
  assert.deepEqual([fantasma.f0, fantasma.f1], [240, 290])
  assert.equal(fantasma.html, FANTASMA.html)
  assert.equal(fantasma.editable, undefined)
})

test('top: el número cambiado de una tarjeta cambia su fantasma, a la medida que cabe en el ancho', () => {
  const fundidas = conCapas(
    CLIPS,
    { capas: { c16: con(TARJETA, { textos: ['NÚMERO UNO & <B>', 'EL MAINE COON'] }) } },
    360
  ).clips
  const fantasma = conFantasmas(fundidas, 1080, 1920)[3]
  assert.deepEqual(piezasDeTexto(fantasma.html), ['NÚMERO UNO & <B>'])
  // La medida del director: min(alto · 0,42; ancho · 0,92 / (letras · 0,48)), para 16 letras.
  assert.equal(
    fantasma.html,
    '<div class="top-ghost" data-tarjeta="c16" style="top:576px;font-size:129px;opacity:0.09">' +
      'NÚMERO UNO &amp; &lt;B&gt;</div>'
  )
  assert.deepEqual([fantasma.f0, fantasma.f1], [225, 300])
  // Un fantasma de una tarjeta que no está (o sin tarjeta) queda igual.
  const solo = conFantasmas([FANTASMA], 1080, 1920)
  assert.equal(solo[0], FANTASMA)
})

/* ---------- El director de verdad, y el Editor sobre lo que escribe ---------- */

const hayFfmpeg = !spawnSync('ffmpeg', ['-version']).error && !spawnSync('ffprobe', ['-version']).error

const correr = (prog: string, args: string[]) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, (e, stdout, stderr) => (e ? falla(new Error(`${e.message}\n${stderr}`)) : listo(stdout)))
  )

/**
 * Un proyecto del top hecho por su director (`armar`, sin agente ni red): una tarjeta de título, un puesto con foto y
 * clip, uno sin titular, el #1 en tarjeta y un cierre con foto, con dos líneas de karaoke. El MP4 de `out/` es negro.
 */
async function proyectoDelTop(trabajo: string) {
  const dir = join(trabajo, 'gatos')
  for (const d of ['src', 'fuentes', 'out', join('public', 'assets', 'top')])
    mkdirSync(join(dir, d), { recursive: true })
  const skill = join(import.meta.dirname, '..', 'skills', 'video-top')
  writeFileSync(join(dir, 'public', 'assets', 'top', 'tokens.css'), readFileSync(join(skill, 'assets', 'tokens.css')))
  for (const n of ['a.jpg', 'b.jpg', 'c.mp4']) writeFileSync(join(dir, 'fuentes', n), 'x')
  const programa = [
    'import importlib.util, sys',
    'from pathlib import Path',
    'spec = importlib.util.spec_from_file_location("director", sys.argv[1])',
    'd = importlib.util.module_from_spec(spec); spec.loader.exec_module(d)',
    'escenas = [',
    '    {"t0": 0.0, "t1": 2.0, "titular": "LOS CINCO GATOS MÁS RAROS"},',
    '    {"t0": 2.0, "t1": 5.0, "numero": 3, "titular": "EL ESFINGE",',
    '     "material": [{"foto": "a"}, {"clip": "c", "desde": 1.5, "velocidad": 0.6}]},',
    '    {"t0": 5.0, "t1": 7.5, "numero": 2, "material": [{"foto": "b"}]},',
    '    {"t0": 7.5, "t1": 10.0, "numero": 1, "titular": "EL MAINE COON"},',
    '    {"t0": 10.0, "t1": 12.0, "titular": "¿CUÁL TE SORPRENDIÓ?", "material": [{"foto": "a"}]},',
    ']',
    'archivos = [[], ["fuentes/a.jpg", "fuentes/c.mp4"], ["fuentes/b.jpg"], [], ["fuentes/a.jpg"]]',
    'subs = [[(0.2, 0.6, "los"), (0.6, 1.1, "cinco"), (1.1, 1.8, "gatos")], [(2.1, 2.5, "número"), (2.5, 3.0, "tres")]]',
    'd.armar(escenas, archivos, Path(sys.argv[2]), 1080, 1920, 12.0, audio=None, subs=subs)',
    ''
  ].join('\n')
  await correr(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', programa, join(skill, 'components', 'director.py'), dir])
  await correr('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=108x192:r=30:d=12',
    ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'out', 'top-gatos.mp4')]
  ])
  return dir
}

type Declarada = { id: string; pieza: string; html: string; f0: number; f1: number; editable?: boolean }
const declaradas = (dir: string): Declarada[] =>
  JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')).clips

test('top: el director declara editables los textos del puesto, la tarjeta y el karaoke; los adornos no', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-top-'))
  try {
    const clips = declaradas(await proyectoDelTop(trabajo))
    const por = (pieza: string) => clips.filter((c) => c.pieza === pieza)
    // Cada texto en su capa: el número del puesto y su titular sobre el material, uno por capa (una sola capa con los
    // dos repartiría un texto nuevo como las palabras de una línea de karaoke).
    assert.deepEqual(
      por('puesto').map((c) => [piezasDeTexto(c.html), c.editable]),
      [
        [['NÚMERO 3'], true],
        [['NÚMERO 2'], true]
      ]
    )
    assert.deepEqual(
      por('titular').map((c) => [piezasDeTexto(c.html), c.editable]),
      [
        [['EL ESFINGE'], true],
        [['¿CUÁL TE SORPRENDIÓ?'], true]
      ]
    )
    // La tarjeta lleva sus textos, sin el fantasma (un adorno aparte) ni su fondo (que es `fondo`).
    assert.deepEqual(
      por('tarjeta').map((c) => [piezasDeTexto(c.html), c.editable]),
      [
        [['LOS CINCO GATOS MÁS RAROS'], true],
        [['NÚMERO 1', 'EL MAINE COON'], true]
      ]
    )
    assert.deepEqual(
      por('subtitulo').map((c) => [piezasDeTexto(c.html), c.editable]),
      [
        [['LOS', 'CINCO', 'GATOS'], true],
        [['NÚMERO', 'TRES'], true]
      ]
    )
    for (const p of ['ghost', 'fondo', 'flash', 'material'])
      for (const c of por(p)) assert.equal(c.editable, undefined, `${p} ${c.id}`)
    assert.deepEqual(
      por('ghost').map((c) => piezasDeTexto(c.html)),
      [['LOS CINCO GATOS MÁS RAROS'], ['NÚMERO 1']]
    )
    // Cada fantasma dice cuál es su tarjeta, que tiene su mismo tramo y su texto delante.
    for (const [i, g] of por('ghost').entries()) {
      const t = por('tarjeta')[i]
      assert.match(g.html, new RegExp(`data-tarjeta="${t.id}"`))
      assert.deepEqual([g.f0, g.f1, piezasDeTexto(g.html)[0]], [t.f0, t.f1, piezasDeTexto(t.html)[0]])
    }
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

/** La API del Editor sobre `trabajo`, con la card del top y una app vacía (nada de lo que corre está ahí). */
async function apiDelTop(trabajo: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-top-'))
  const APP = join(import.meta.dirname, '..')
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'video-top')
  assert.ok(card)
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
    if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
  })
  const base = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  return {
    base,
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

test('top: el GET muestra sus filas editables, un guardado vuelve igual, y restaurar lo quita', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-top-'))
  const p = await apiDelTop(trabajo)
  try {
    const dir = await proyectoDelTop(trabajo)
    const clips = declaradas(dir)
    const id = (pieza: string, i = 0) => clips.filter((c) => c.pieza === pieza)[i].id
    const url = `${p.base}/api/recortes?proyecto=${encodeURIComponent(dir)}`
    const declaracion = readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')
    type Fila = { id: string; texto: string; desde: number; hasta: number; editable?: boolean; textos?: string[] }
    type Linea = { id: string; texto: string; inicio: number; fin: number; editable?: boolean }
    // Un proyecto sin `public/edicion.json` se abre con los textos del estilo.
    const d = await (await fetch(url)).json()
    const editables = new Set(clips.filter((c) => c.editable).map((c) => c.id))
    for (const t of d.textos as Fila[]) assert.equal(!!t.editable, editables.has(t.id), t.id)
    assert.equal(d.textos.filter((t: Fila) => t.editable).length, 6)
    assert.deepEqual(
      (d.subtitulos as Linea[]).map((s) => [s.texto, s.editable]),
      [
        ['LOS CINCO GATOS', true],
        ['NÚMERO TRES', true]
      ]
    )
    const tarjeta = (d.textos as Fila[]).find((t) => t.id === id('tarjeta', 1))
    assert.deepEqual(tarjeta?.textos, ['NÚMERO 1', 'EL MAINE COON'])
    const guardar = async (textos: unknown[], subtitulos: unknown[]) => {
      const r = await fetch(`${p.base}/api/recortes`, {
        method: 'POST',
        body: JSON.stringify({ proyecto: dir, recortes: { version: 2, clips: {}, textos, subtitulos } })
      })
      assert.equal(r.status, 200, await r.text())
    }
    // Un titular con otro texto, la tarjeta del #1 movida y con otro número, y una línea del karaoke cambiada.
    const textos = (d.textos as Fila[]).map((t) =>
      t.id === id('titular')
        ? { ...t, texto: 'EL SPHYNX' }
        : t.id === id('tarjeta', 1)
          ? { ...t, textos: ['NÚMERO UNO', 'EL MAINE COON'], texto: 'NÚMERO UNO EL MAINE COON', desde: 8, hasta: 10 }
          : t
    )
    const subtitulos = (d.subtitulos as Linea[]).map((s, i) => (i === 0 ? { ...s, texto: 'LOS GATOS RAROS' } : s))
    await guardar(textos, subtitulos)
    const capa = (i: string) => clips.find((c) => c.id === i) as Declarada
    const con2 = (i: string, cambio: object) => ({ ...cambio, huella: huellaDeCapa(...piezaDe(capa(i))) })
    const piezaDe = (c: Declarada) => [c.pieza, c.html, c.f0, c.f1] as const
    const leer = () => JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8'))
    assert.deepEqual(leer().capas, {
      [id('titular')]: con2(id('titular'), { texto: 'EL SPHYNX' }),
      [id('tarjeta', 1)]: con2(id('tarjeta', 1), { textos: ['NÚMERO UNO', 'EL MAINE COON'], f0: 240 }),
      [id('subtitulo')]: con2(id('subtitulo'), { texto: 'LOS GATOS RAROS' })
    })
    assert.equal(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'), declaracion, 'src/edicion.json no cambia')
    // Lo guardado vuelve en el GET, y la plantilla lo funde igual que el servidor.
    const d2 = await (await fetch(url)).json()
    const fila = (i: string) => (d2.textos as Fila[]).find((t) => t.id === i)
    assert.equal(fila(id('titular'))?.texto, 'EL SPHYNX')
    assert.deepEqual(
      [fila(id('tarjeta', 1))?.textos, fila(id('tarjeta', 1))?.desde],
      [['NÚMERO UNO', 'EL MAINE COON'], 8]
    )
    assert.equal((d2.subtitulos as Linea[])[0].texto, 'LOS GATOS RAROS')
    const fundidas = conCapas(clips, leer(), 360)
    const html = (i: string) => (fundidas.clips.find((c) => c.id === i) as Declarada).html
    assert.deepEqual(piezasDeTexto(html(id('titular'))), ['EL SPHYNX'])
    assert.deepEqual(piezasDeTexto(html(id('tarjeta', 1))), ['NÚMERO UNO', 'EL MAINE COON'])
    assert.deepEqual(piezasDeTexto(html(id('subtitulo'))), ['LOS', 'GATOS', 'RAROS'])
    assert.deepEqual(fundidas.corridas, { [id('tarjeta', 1)]: 15 })
    // Restaurar todo a la versión del estilo quita `capas`.
    await guardar(
      (d2.textos as (Fila & { estilo?: Fila })[]).map((t) => (t.estilo ? { ...t, ...t.estilo } : t)),
      (d2.subtitulos as (Linea & { estilo?: Linea })[]).map((s) => ({ ...s, ...s.estilo }))
    )
    assert.equal(leer().capas, undefined)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

/* ---------- La caja de cada texto y la salida de cada capa (issue 186) ---------- */

type Doc = { ancho: number; duracion: number; fps: number; js: string; clips: Capa[] }

/** Los textos visibles de un HTML que no van dentro de un elemento con su caja (`data-caja`). */
function sinCaja(html: string): string[] {
  const pila: boolean[] = []
  const fuera: string[] = []
  for (const t of html.split(/(<[^>]*>)/)) {
    if (t.startsWith('</')) pila.pop()
    else if (t.startsWith('<')) {
      if (!t.endsWith('/>') && !/^<(br|img|hr)\b/i.test(t)) pila.push(/\sdata-caja="/.test(t))
    } else if (t.trim() && !pila.includes(true)) fuera.push(t.trim())
  }
  return fuera
}

/** Cada caja de un HTML, con la letra que lleva su elemento. */
const cajasDe = (html: string) =>
  [...html.matchAll(/<[^>]*\sdata-caja="([^"]*)"[^>]*>/g)].map(([tag, v]) => ({
    caja: leerCaja(v),
    tam: Number(/font-size:(\d+(?:\.\d+)?)px/.exec(tag)?.[1])
  }))

/**
 * Cada texto de cada capa editable va en su caja, dentro del cuadro; con un texto mucho más largo, la letra de cada
 * caja baja lo justo para caber (nunca pasa la del estilo). Dice cuántas cajas tuvieron que achicarse.
 */
function revisarCajas(doc: Doc): number {
  const largo = 'ESTE ES UN TEXTO MUCHO MÁS LARGO QUE EL QUE ESCRIBIÓ EL DIRECTOR PARA ESTA CAPA DEL VIDEO'
  let achicadas = 0
  for (const c of doc.clips.filter((x) => x.editable)) {
    assert.deepEqual(sinCaja(c.html), [], `${c.id}: textos sin caja`)
    const antes = cajasDe(c.html)
    assert.ok(antes.length, `${c.id}: sin caja`)
    for (const { caja } of antes) assert.ok(caja && caja.ancho <= doc.ancho, `${c.id}: caja fuera del cuadro`)
    const n = piezasDeLaPlantilla(c.html).length
    const cambio = c.pieza === 'tarjeta' ? { textos: Array.from({ length: n }, () => largo) } : { texto: largo }
    const r = conCapas(doc.clips, { capas: { [c.id]: con(c, cambio) } }, doc.duracion).clips.find((x) => x.id === c.id)
    assert.ok(r)
    for (const { caja, tam } of cajasDe(r.html)) {
      assert.ok(caja && tam <= caja.tam, `${c.id}: ${tam} pasa la letra del estilo`)
      assert.equal(tam, tamQueCabe(largo, caja), c.id)
      // Cabe, o se queda en la letra mínima (el 70 % de la del estilo), recortado en su caja y marcado.
      if (cabeEnSuCaja(largo, caja)) assert.ok([...largo].length * caja.em * tam <= caja.ancho * caja.renglones, c.id)
      else {
        assert.equal(tam, Math.ceil(caja.tam * 0.7), c.id)
        assert.match(r.html, /data-no-cabe/, c.id)
      }
      if (tam < caja.tam) achicadas++
    }
  }
  return achicadas
}

/** Las animaciones de la línea de GSAP que escribió el director (`js`), sin GSAP: cada `tl.to`, `tl.fromTo` y `tl.set`
 *  con su selector, lo que pone al final (`vars`, como las guarda GSAP) y su segundo. */
function animaciones(js: string) {
  const tws: { sel: string; vars: Record<string, unknown>; t: number }[] = []
  const tl = {
    to: (sel: string, vars: Record<string, unknown>, t: number) => tws.push({ sel, vars, t }),
    set: (sel: string, vars: Record<string, unknown>, t: number) => tws.push({ sel, vars, t }),
    fromTo: (sel: string, desde: unknown, vars: Record<string, unknown>, t: number) =>
      tws.push({ sel, vars: { ...vars, startAt: desde }, t })
  }
  new Function('gsap', 'tl', js)({}, tl)
  return tws
}

/** Las animaciones cuyo objetivo está dentro de la capa `c` (su id o uno de los ids de su HTML). */
const deLaCapa = (doc: Doc, c: Capa) => {
  const ids = new Set([c.id, ...[...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])])
  return animaciones(doc.js).filter((a) => ids.has(a.sel.split(/[\s,.:[]/)[0].slice(1)))
}

/**
 * El estilo no tiene salidas en sus capas editables (ninguna animación las apaga): alargar o acortar una capa no corre
 * nada, y moverla corre todo con su inicio.
 */
function sinSalidas(doc: Doc) {
  for (const c of doc.clips.filter((x) => x.editable)) {
    const suyas = deLaCapa(doc, c)
    for (const a of suyas) assert.equal(esSalida(a.vars), false, `${c.id}: ${a.sel} es una salida`)
    const f1 = c.f1 + 15 <= doc.duracion ? c.f1 + 15 : c.f1 - 1
    const r = conCapas(doc.clips, { capas: { [c.id]: con(c, { f1 }) } }, doc.duracion)
    assert.deepEqual(r.finales, { [c.id]: f1 - c.f1 })
    for (const a of suyas) assert.equal(corrimiento(a.vars, c.id, r), 0, `${c.id}: ${a.sel}`)
    if (c.f1 - c.f0 <= 3) continue
    const movida = conCapas(doc.clips, { capas: { [c.id]: con(c, { f0: c.f0 + 3 }) } }, doc.duracion)
    for (const a of suyas) assert.equal(corrimiento(a.vars, c.id, movida), 3, `${c.id}: ${a.sel}`)
  }
}

test('top: el director mide la caja de cada texto editable, uno mucho más largo cabe, y ninguna capa tiene salida', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-top-'))
  try {
    const dir = await proyectoDelTop(trabajo)
    const doc: Doc = JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
    // El número del puesto va en una línea; el titular puede partirse en dos, como deja su estilo.
    const puesto = doc.clips.find((c) => c.pieza === 'puesto')
    const titular = doc.clips.find((c) => c.pieza === 'titular')
    assert.ok(puesto && titular)
    assert.equal(cajasDe(puesto.html)[0].caja?.renglones, 1)
    assert.equal(cajasDe(titular.html)[0].caja?.renglones, 2)
    assert.ok(revisarCajas(doc) >= 4)
    // El golpe del número, la subida del titular y el karaoke son entradas: nada apaga una capa antes de su fin.
    sinSalidas(doc)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})
