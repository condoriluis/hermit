import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { huellaDeCapa, piezasDeTexto } from '../shared/recortes.ts'
import { restaurarCapa } from '../shared/recortes-acciones.ts'
import type { Card } from '../shared/types.ts'
import {
  cabeEnSuCaja,
  conCapas,
  corrimiento,
  esSalida,
  huellaDeCapa as huellaDeLaPlantilla,
  leerCaja,
  piezasDeTexto as piezasDeLaPlantilla,
  tamQueCabe
} from '../skills/video-crimen/plantilla/src/edicion.ts'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * Las capas editables de Misterio y Crimen (Spec 15, S-CRI-2, issue 178): lo mismo que la 15.P hizo en Publicidad. La
 * plantilla funde lo que el Editor cambió (`public/edicion.json` → `capas`) con su composición (`conCapas`, en
 * `plantilla/src/edicion.ts`), y el director declara editables la tarjeta del expediente y cada línea del karaoke.
 */

type Capa = { id: string; f0: number; f1: number; html: string; pieza: string; editable?: boolean; z: number }
const capa = (id: string, f0: number, f1: number, html: string, pieza: string, editable = true): Capa => ({
  id,
  f0,
  f1,
  html,
  pieza,
  z: 1,
  ...(editable ? { editable: true } : {})
})

// Las capas como las escribe el director del estilo: la tarjeta de expediente (un texto, con sus renglones), la foto
// (material: no se edita) y una línea del karaoke, una pieza por palabra.
const TARJETA = capa(
  'c1',
  0,
  45,
  '<div class="cri-fill cri-card"><div class="cri-doc"><i></i><i></i><i></i><i></i>' +
    '<div class="cri-quote" id="q0" style="font-size:54px">11:42 PM\nMARTES</div></div></div>',
  'tarjeta'
)
const FOTO = capa(
  'c2',
  45,
  90,
  '<div class="cri-evidencia"><div class="cri-fill"><img id="img3" src="material/e2-1-a.jpg"></div>' + '</div>',
  'material',
  false
)
const LINEA = capa(
  'c4',
  10,
  40,
  '<div class="cri-karaoke" style="font-size:67px"><span class="w" id="w5">LA</span> ' +
    '<span class="w" id="w6">ÚLTIMA</span> <span class="w" id="w7">VEZ</span></div>',
  'subtitulo'
)
const CLIPS = [TARJETA, FOTO, LINEA]

/** Lo cambiado de una capa, con la huella de la versión del estilo sobre la que se hizo. */
const con = (c: Capa, cambio: Record<string, unknown>) => ({
  ...cambio,
  huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1)
})

test('crimen: el texto de la tarjeta cambia en su sitio, con su HTML y sus marcas intactos', () => {
  const { clips, corridas } = conCapas(CLIPS, { capas: { c1: con(TARJETA, { textos: ['3:10 AM & <LUNES>'] }) } }, 90)
  assert.equal(
    clips[0].html,
    '<div class="cri-fill cri-card"><div class="cri-doc"><i></i><i></i><i></i><i></i>' +
      '<div class="cri-quote" id="q0" style="font-size:54px">3:10 AM &amp; &lt;LUNES&gt;</div></div></div>'
  )
  assert.deepEqual(piezasDeLaPlantilla(clips[0].html), ['3:10 AM & <LUNES>'])
  assert.deepEqual(corridas, {})
  assert.equal(clips[1], FOTO)
  assert.equal(clips[2], LINEA)
  // Lo que no es texto deja el del estilo; los de más se ignoran.
  const r = conCapas(CLIPS, { capas: { c1: con(TARJETA, { textos: [7, 'DE MÁS'] }) } }, 90).clips[0]
  assert.equal(r, TARJETA)
})

test('crimen: los tiempos mueven la tarjeta y la línea, y dicen cuánto se corre su animación', () => {
  const { clips, corridas } = conCapas(
    CLIPS,
    { capas: { c1: con(TARJETA, { f0: 5, f1: 50 }), c4: con(LINEA, { f1: 30 }) } },
    90
  )
  assert.deepEqual([clips[0].f0, clips[0].f1], [5, 50])
  assert.deepEqual([clips[2].f0, clips[2].f1], [10, 30])
  // Solo el inicio arrastra el sello de la tarjeta y el karaoke: recortar el final no los corre.
  assert.deepEqual(corridas, { c1: 5 })
  // Un tramo que sale del video o se da vuelta no vale.
  for (const malo of [{ f0: 50, f1: 40 }, { f0: 0, f1: 91 }, { f0: -1 }, { f0: 2.5 }]) {
    const r = conCapas(CLIPS, { capas: { c1: con(TARJETA, malo) } }, 90)
    assert.equal(r.clips[0], TARJETA, JSON.stringify(malo))
    assert.deepEqual(r.corridas, {})
  }
})

test('crimen: una línea del karaoke cambiada lleva una palabra por pieza, con los espacios de siempre', () => {
  const corta = conCapas(CLIPS, { capas: { c4: con(LINEA, { texto: 'LA PRIMERA VEZ' }) } }, 90).clips[2]
  assert.equal(corta.html, LINEA.html.replace('ÚLTIMA', 'PRIMERA'))
  // Las palabras de más van cada una en su copia de la última pieza (`data-de`), separadas como las demás.
  const larga = conCapas(CLIPS, { capas: { c4: con(LINEA, { texto: '  NADIE  LA VIO JAMÁS ' }) } }, 90).clips[2]
  assert.equal(
    larga.html,
    '<div class="cri-karaoke" style="font-size:67px"><span class="w" id="w5">NADIE</span> ' +
      '<span class="w" id="w6">LA</span> <span class="w" id="w7">VIO</span> ' +
      '<span class="w" id="w7-2" data-de="w7">JAMÁS</span></div>'
  )
  assert.deepEqual(piezasDeLaPlantilla(larga.html), ['NADIE', 'LA', 'VIO', 'JAMÁS'])
  // Menos palabras que piezas: las que faltan quedan vacías, sin palabras pegadas.
  const menos = conCapas(CLIPS, { capas: { c4: con(LINEA, { texto: 'NUNCA' }) } }, 90).clips[2]
  assert.deepEqual(piezasDeLaPlantilla(menos.html), ['NUNCA'])
})

test('crimen: lo desconocido, mal formado, sin la marca o huérfano no se aplica', () => {
  const malos: unknown[] = [
    { capas: { c9: con(TARJETA, { textos: ['NO EXISTE'] }) } },
    { capas: { c2: con(FOTO, { texto: 'EL MATERIAL NO SE EDITA', f0: 50 }) } },
    { capas: { c1: { textos: ['SIN HUELLA'] } } },
    { capas: { c1: { textos: ['OTRA'], huella: 'x' } } },
    { capas: { c1: { textos: ['OTRA'], huella: 5 } } },
    { capas: { c1: con(LINEA, { textos: ['LA DE OTRA CAPA'] }) } },
    { capas: { c1: con(TARJETA, { textos: 'NO ES LISTA', texto: 5, f0: '3' }) } },
    { capas: { c4: con(LINEA, { texto: '   ' }) } },
    { capas: { c1: [1, 2] } },
    { capas: { c1: null } },
    { capas: { toString: con(TARJETA, { textos: ['X'] }) } },
    { capas: [] },
    { capas: 'x' },
    {}
  ]
  for (const ed of malos) {
    const r = conCapas(CLIPS, ed as never, 90)
    for (const [i, c] of r.clips.entries()) assert.equal(c, CLIPS[i], JSON.stringify(ed))
    assert.deepEqual(r.corridas, {})
  }
  // La declaración rehecha: `c1` ya es otra tarjeta y el cambio viejo no cae en ella.
  const otra = capa('c1', 0, 45, '<div class="cri-quote">OTRO CASO</div>', 'tarjeta')
  const r = conCapas([otra], { capas: { c1: con(TARJETA, { textos: ['VIEJO'] }) } }, 90)
  assert.equal(r.clips[0], otra)
})

test('crimen: un proyecto viejo (sin `capas`) da a la plantilla las mismas capas, una por una', () => {
  const viejas = CLIPS.map(({ editable, ...c }) => c)
  for (const clips of [CLIPS, viejas]) {
    const r = conCapas(clips, { escenas: { 'Escena 2': { entrada: 'fundido' } } }, 90)
    for (const [i, c] of r.clips.entries()) assert.equal(c, clips[i])
    assert.deepEqual(r.corridas, {})
  }
  // Una declaración de antes (sin la marca `editable`) no recibe nada, aunque la edición traiga capas.
  const r = conCapas(viejas, { capas: { c1: con(TARJETA, { textos: ['NUEVO'] }) } }, 90)
  for (const [i, c] of r.clips.entries()) assert.equal(c, viejas[i])
})

test('crimen: las piezas de texto y la huella son las mismas para el servidor y para la plantilla', () => {
  for (const html of [
    ...CLIPS.map((c) => c.html),
    '<div class="cri-quote">DON&#x27;T &amp; GO\nYA</div>',
    '<div>A&nbsp;B</div><div>&quot;C&quot; &#39;D&#39; &#233;</div>',
    '<div>   </div>',
    ''
  ])
    assert.deepEqual(piezasDeLaPlantilla(html), piezasDeTexto(html), html)
  const casos: [unknown, unknown, unknown, unknown][] = [
    ...CLIPS.map((c): [unknown, unknown, unknown, unknown] => [c.pieza, c.html, c.f0, c.f1]),
    ['tarjeta', '<div>ÑANDÚ &amp; 🦜</div>', 0, 1],
    [undefined, undefined, undefined, undefined],
    ['texto', 7, '3', null]
  ]
  for (const c of casos) {
    assert.match(huellaDeLaPlantilla(...c), /^[0-9a-f]{8}$/)
    assert.equal(huellaDeLaPlantilla(...c), huellaDeCapa(...c), JSON.stringify(c))
  }
})

/* ---------- El director de verdad y el GET del Editor ---------- */

const correr = (prog: string, args: string[]) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, (e, stdout, stderr) => (e ? falla(new Error(`${e.message}\n${stderr}`)) : listo(stdout)))
  )
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error

/**
 * Un proyecto de Misterio y Crimen terminado, con su `src/edicion.json` escrito por el `armar()` del director: una
 * tarjeta de expediente, una escena con una foto, su pie y dos líneas del karaoke. Su MP4 en `out/` es un color.
 */
async function proyectoDeCrimen(trabajo: string) {
  const dir = join(trabajo, 'crimen-caso')
  mkdirSync(join(dir, 'out'), { recursive: true })
  mkdirSync(join(dir, 'public', 'assets', 'crimen'), { recursive: true })
  mkdirSync(join(dir, 'public', 'material'), { recursive: true })
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'public', 'assets', 'crimen', 'tokens.css'), ':root{}')
  writeFileSync(join(dir, 'public', 'material', 'muelle.jpg'), 'jpg')
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=108x192:r=30:d=3'],
    ...['-f', 'lavfi', '-i', 'sine=duration=3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'],
    join(dir, 'out', 'crimen-caso.mp4')
  ])
  const programa = [
    'import sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'from director import armar',
    'escenas = [{"t0": 0, "t1": 1.5, "titular": "11:42 PM\\nMARTES"},',
    '           {"t0": 1.5, "t1": 3, "look": "sepia", "material": [{"foto": "x", "pie": "EL MUELLE, 1987"}]}]',
    'subs = [[(0.2, 0.5, "la"), (0.5, 0.9, "última"), (0.9, 1.3, "vez")], [(1.6, 2.0, "nadie"), (2.0, 2.6, "volvió")]]',
    'armar(escenas, [[], ["public/material/muelle.jpg"]], Path(sys.argv[2]), 1080, 1920, 3, audio=None, subs=subs)',
    ''
  ].join('\n')
  await correr(rutaPython(), [
    ...['-I', '-B', '-X', 'utf8', '-c', programa],
    join(import.meta.dirname, '..', 'skills', 'video-crimen', 'components'),
    dir
  ])
  return dir
}

/** La API del Editor sobre la carpeta `trabajo`, con la card de Misterio y Crimen. */
async function apiDelEditor(trabajo: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-crimen-'))
  const cards = [{ id: 'video-crimen', cwd: trabajo }] as unknown as Card[]
  const { api } = apiRecortes(
    app,
    () => cards,
    {} as Sessions,
    () => false,
    () => ''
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

type Fila = { id: string; capa?: string; texto: string; desde: number; hasta: number; editable?: boolean }
type Linea = { id: string; texto: string; inicio: number; fin: number; editable?: boolean }

test('crimen: el director declara editables la tarjeta, el karaoke y el pie de la foto, y el material no', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-crimen-'))
  try {
    const dir = await proyectoDeCrimen(trabajo)
    const doc = JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
    assert.deepEqual(
      doc.clips.map((c: Capa) => [c.pieza, !!c.editable]),
      [
        ['tarjeta', true],
        ['material', false],
        ['subtitulo', true],
        ['subtitulo', true],
        // El pie va en su capa, la última: los ids de las demás no cambian.
        ['texto', true]
      ]
    )
    assert.ok(doc.videos.every((v: { editable?: boolean }) => !v.editable))
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('crimen: el GET trae sus filas editables, y lo guardado vuelve y se restaura', { skip: !hayFfmpeg }, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-crimen-'))
  const p = await apiDelEditor(trabajo)
  try {
    const dir = await proyectoDeCrimen(trabajo)
    const qd = `proyecto=${encodeURIComponent(dir)}`
    const declaracion = join(dir, 'src', 'edicion.json')
    const antes = readFileSync(declaracion, 'utf8')
    const d = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    assert.equal(d.modo, 'post')
    assert.deepEqual(
      d.textos.map((t: Fila) => [t.id, t.capa ?? 'texto', t.texto, !!t.editable]),
      [
        ['c1', 'tarjeta', '11:42 PM MARTES', true],
        ['c3', 'material', 'muelle.jpg', false],
        ['c11', 'texto', 'EL MUELLE, 1987', true]
      ]
    )
    assert.deepEqual(
      d.subtitulos.map((s: Linea) => [s.id, s.texto, s.inicio, s.fin, !!s.editable]),
      [
        ['c7', 'LA ÚLTIMA VEZ', 0.2, 1.3, true],
        ['c10', 'NADIE VOLVIÓ', 1.6, 2.6, true]
      ]
    )
    const guardar = async (textos: unknown[], subtitulos: unknown[]) => {
      const r = await fetch(`${p.base}/api/recortes`, {
        method: 'POST',
        body: JSON.stringify({ proyecto: dir, recortes: { version: 2, clips: {}, textos, subtitulos } })
      })
      assert.equal(r.status, 200, await r.text())
    }
    // La tarjeta con otro texto y movida, y una línea del karaoke con otras palabras.
    await guardar(
      d.textos.map((t: Fila) => (t.id === 'c1' ? { ...t, textos: ['3:10 AM'], texto: '3:10 AM', desde: 0.5 } : t)),
      d.subtitulos.map((s: Linea) => (s.id === 'c10' ? { ...s, texto: 'NADIE LO VIO JAMÁS' } : s))
    )
    const capas: Capa[] = JSON.parse(antes).clips
    const cambio = (id: string, c: Record<string, unknown>) => {
      const k = capas.find((x) => x.id === id)
      assert.ok(k)
      return con(k, c)
    }
    const edicion = join(dir, 'public', 'edicion.json')
    assert.deepEqual(JSON.parse(readFileSync(edicion, 'utf8')), {
      capas: {
        c1: cambio('c1', { textos: ['3:10 AM'], f0: 15 }),
        c10: cambio('c10', { texto: 'NADIE LO VIO JAMÁS' })
      }
    })
    assert.equal(readFileSync(declaracion, 'utf8'), antes, 'src/edicion.json no cambia')
    // Lo que el GET devuelve es lo mismo que la plantilla dibujará con esa edición.
    const d2 = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    const c1 = d2.textos.find((t: Fila) => t.id === 'c1')
    assert.deepEqual([c1.texto, c1.desde, c1.hasta], ['3:10 AM', 0.5, 1.5])
    const fundidas = conCapas(capas, JSON.parse(readFileSync(edicion, 'utf8')), JSON.parse(antes).duracion).clips
    assert.deepEqual(piezasDeLaPlantilla(fundidas[0].html), ['3:10 AM'])
    assert.deepEqual([fundidas[0].f0, fundidas[0].f1], [15, 45])
    assert.deepEqual(
      d2.subtitulos.map((s: Linea) => s.texto),
      ['LA ÚLTIMA VEZ', 'NADIE LO VIO JAMÁS']
    )
    assert.equal(piezasDeLaPlantilla(fundidas[3].html).join(' '), 'NADIE LO VIO JAMÁS')
    // «Restaurar la del estilo» en las dos, como el Editor: la edición queda sin `capas`.
    const restaurado = restaurarCapa(restaurarCapa({ textos: d2.textos, subtitulos: d2.subtitulos }, 'c1'), 'c10')
    await guardar(restaurado.textos ?? [], restaurado.subtitulos ?? [])
    assert.deepEqual(JSON.parse(readFileSync(edicion, 'utf8')), {})
    assert.equal(readFileSync(declaracion, 'utf8'), antes, 'src/edicion.json no cambia')
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('crimen: un proyecto viejo (sin la marca ni `capas`) se abre como antes, de solo lectura', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-crimen-'))
  const p = await apiDelEditor(trabajo)
  try {
    const dir = await proyectoDeCrimen(trabajo)
    const declaracion = join(dir, 'src', 'edicion.json')
    const doc = JSON.parse(readFileSync(declaracion, 'utf8'))
    for (const c of doc.clips) delete c.editable
    writeFileSync(declaracion, JSON.stringify(doc))
    const d = await (await fetch(`${p.base}/api/recortes?proyecto=${encodeURIComponent(dir)}`)).json()
    assert.deepEqual(
      [...d.textos, ...d.subtitulos].map((t: Fila) => [t.id, !!t.editable, (t as { ref?: boolean }).ref]),
      [
        ['c1', false, true],
        ['c3', false, true],
        ['c7', false, true],
        ['c10', false, true]
      ].toSpliced(2, 0, ['c11', false, true])
    )
    // Y la plantilla recibe las mismas capas.
    const r = conCapas(doc.clips, {}, doc.duracion)
    for (const [i, c] of r.clips.entries()) assert.equal(c, doc.clips[i])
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

test('crimen: el director mide la caja de cada texto editable, uno mucho más largo cabe, y ninguna capa tiene salida', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-crimen-'))
  try {
    const dir = await proyectoDeCrimen(trabajo)
    const doc: Doc = JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
    // La tarjeta parte renglones (su `pre-line`); el karaoke no (su `nowrap`), y es lo que se achica.
    const [tarjeta, linea] = [doc.clips[0], doc.clips[2]].map((c) => cajasDe(c.html)[0].caja)
    assert.ok(tarjeta && tarjeta.renglones > 2 && tarjeta.tam === 54)
    assert.ok(linea && linea.renglones === 1 && linea.ancho === 960)
    assert.ok(revisarCajas(doc) >= 2)
    // El sello del expediente entra con la tarjeta: no hay animación que la apague antes de su fin.
    sinSalidas(doc)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('crimen: la tarjeta de dos renglones va y vuelve con su salto, y un salto en una línea del karaoke es un espacio', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-crimen-'))
  const p = await apiDelEditor(trabajo)
  try {
    const dir = await proyectoDeCrimen(trabajo)
    const qd = `proyecto=${encodeURIComponent(dir)}`
    const antes = readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')
    const d = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    // El campo del Editor trae los dos renglones de la tarjeta, como se ven.
    const c1 = d.textos.find((t: Fila) => t.id === 'c1')
    assert.deepEqual([c1.textos, c1.estilo.textos], [['11:42 PM\nMARTES'], ['11:42 PM\nMARTES']])
    const guardar = async (textos: unknown[], subtitulos: unknown[]) => {
      const r = await fetch(`${p.base}/api/recortes`, {
        method: 'POST',
        body: JSON.stringify({ proyecto: dir, recortes: { version: 2, clips: {}, textos, subtitulos } })
      })
      assert.equal(r.status, 200, await r.text())
    }
    const edicion = join(dir, 'public', 'edicion.json')
    // Guardar sin tocarla no la marca cambiada: su salto es el del estilo.
    await guardar(d.textos, d.subtitulos)
    assert.ok(!existsSync(edicion) || JSON.parse(readFileSync(edicion, 'utf8')).capas === undefined)
    // Con otro texto en dos renglones, y una línea del karaoke con un salto escrito a mano.
    await guardar(
      d.textos.map((t: Fila) => (t.id === 'c1' ? { ...t, textos: ['3:10 AM\nLUNES'], texto: '3:10 AM LUNES' } : t)),
      d.subtitulos.map((s: Linea) => (s.id === 'c10' ? { ...s, texto: 'NADIE\nVOLVIÓ NUNCA' } : s))
    )
    const capas = JSON.parse(readFileSync(edicion, 'utf8')).capas
    assert.deepEqual([capas.c1.textos, capas.c10.texto], [['3:10 AM\nLUNES'], 'NADIE VOLVIÓ NUNCA'])
    const d2 = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    assert.deepEqual(d2.textos.find((t: Fila) => t.id === 'c1').textos, ['3:10 AM\nLUNES'])
    assert.equal(d2.subtitulos.find((s: Linea) => s.id === 'c10').texto, 'NADIE VOLVIÓ NUNCA')
    // La plantilla dibuja el salto de la tarjeta.
    const fundidas = conCapas(JSON.parse(antes).clips, { capas }, JSON.parse(antes).duracion).clips
    assert.match(fundidas[0].html, />3:10 AM<br>LUNES<\/div>/)
    assert.doesNotMatch(fundidas[3].html, /<br>/)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('crimen: el GET marca la fila que no cabe ni en la letra mínima, como la plantilla, y dice dónde va cada capa', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-crimen-'))
  const p = await apiDelEditor(trabajo)
  try {
    const dir = await proyectoDeCrimen(trabajo)
    const qd = `proyecto=${encodeURIComponent(dir)}`
    const doc = JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
    const d = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    // Sin cambios, nada se marca; cada fila editable trae la caja de cada pieza y su lugar.
    for (const f of [...d.textos, ...d.subtitulos].filter((f: { editable?: boolean }) => f.editable)) {
      assert.equal(f.noCabe, undefined, f.id)
      assert.ok(Array.isArray(f.cajas) && f.cajas.some(Boolean), f.id)
      assert.equal(typeof f.lugar, 'string', f.id)
    }
    const r = await fetch(`${p.base}/api/recortes`, {
      method: 'POST',
      body: JSON.stringify({
        proyecto: dir,
        recortes: {
          version: 2,
          clips: {},
          textos: d.textos,
          subtitulos: d.subtitulos.map((s: Linea, i: number) =>
            i === 0 ? { ...s, texto: 'LA ÚLTIMA VEZ QUE ALGUIEN LO VIO CON VIDA EN EL MUELLE VIEJO DEL PUEBLO' } : s
          )
        }
      })
    })
    assert.equal(r.status, 200, await r.text())
    const d2 = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    const capas = JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8')).capas
    const fundidas = conCapas(doc.clips, { capas }, doc.duracion).clips
    // El servidor y la plantilla dicen lo mismo, capa por capa.
    for (const f of [...d2.textos, ...d2.subtitulos].filter((f: { editable?: boolean }) => f.editable)) {
      const c = fundidas.find((c) => c.id === f.id)
      assert.equal(!!f.noCabe, /data-no-cabe/.test(c?.html ?? ''), f.id)
    }
    assert.equal(d2.subtitulos[0].noCabe, true)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})
