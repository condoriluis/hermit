import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { huellaDeCapa, piezasDeTexto } from '../shared/recortes.ts'
import {
  cabeEnSuCaja,
  conCapas,
  corrimiento,
  huellaDeCapa as huellaDeLaPlantilla,
  leerCaja,
  piezasDeTexto as piezasDeLaPlantilla,
  tamQueCabe
} from '../skills/video-reddit/plantilla/src/edicion.ts'
import { pythonDelSistema } from './medios.ts'
import { guardarCapasDelEstilo, leerDeclaracion } from './recortes.ts'

/*
 * Las capas editables del estilo de historias narradas (Spec 15, S-NAR-2, issue 181): su plantilla funde lo que el
 * Editor cambió (`public/edicion.json` → `capas`) con la tarjeta del post y las líneas de karaoke, con la misma regla
 * que Publicidad (15.P, `server/edicion-capas.test.ts`): la huella de la versión del estilo, las piezas de texto y las
 * palabras de más de una línea en copias de su última pieza. El director marca editables la tarjeta y las líneas; el
 * fondo (el clip) y la viñeta, no.
 */

const RAIZ = join(import.meta.dirname, '..')
const DIRECTOR = join(RAIZ, 'skills', 'video-reddit', 'components')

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

// La forma de las capas del estilo: la tarjeta del post (varios textos, iconos SVG sin texto), una línea de karaoke
// (una pieza por palabra, con su id) y la viñeta, que no se edita.
const TARJETA = capa(
  'c3',
  0,
  105,
  '<div id="tw1" class="tw" style="top:20%"><div id="t2" class="t"><div class="cab">' +
    '<div class="ico"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="10"/></svg></div>' +
    '<div class="meta"><div class="sub">r/Historias</div><div class="autor">u/ana • hace 4 h</div></div></div>' +
    '    <div class="tit">¿Qué te pasó ayer?</div><div class="pie"><div class="pill"><svg></svg>' +
    '<span>14.2k</span><svg></svg></div><div class="pill"><span>1.8k</span></div></div></div></div>',
  'tarjeta'
)
const LINEA = capa(
  'c6',
  96,
  129,
  '<div class="k" style="top:50%;font-size:80px;"><span class="w" id="w4">ME</span> <span class="w" id="w5">FUI</span></div>',
  'subtitulo'
)
const VINETA = capa('c2', 0, 300, '<div id="vignette1" class="vin"></div>', 'vignette', false)
const CLIPS = [VINETA, TARJETA, LINEA]

/** Lo cambiado de una capa, con la huella de la versión del estilo sobre la que se hizo. */
const con = (c: Capa, cambio: Record<string, unknown>) => ({
  ...cambio,
  huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1)
})

test('relato: la tarjeta cambia cada texto en su sitio, con sus iconos y sus ids intactos', () => {
  assert.deepEqual(piezasDeLaPlantilla(TARJETA.html), [
    'r/Historias',
    'u/ana • hace 4 h',
    '¿Qué te pasó ayer?',
    '14.2k',
    '1.8k'
  ])
  const { clips, corridas } = conCapas(
    CLIPS,
    { capas: { c3: con(TARJETA, { textos: [undefined, 7, '¿Y hoy <qué>?', '99k'] }) } },
    300
  )
  assert.deepEqual(piezasDeLaPlantilla(clips[1].html), [
    'r/Historias',
    'u/ana • hace 4 h',
    '¿Y hoy <qué>?',
    '99k',
    '1.8k'
  ])
  assert.match(clips[1].html, /<div class="tit">¿Y hoy &lt;qué&gt;\?<\/div>/)
  assert.match(clips[1].html, /<div id="tw1" class="tw" style="top:20%"><div id="t2" class="t">/)
  assert.match(clips[1].html, /<circle cx="10" cy="10" r="10"\/>/)
  assert.deepEqual([clips[1].f0, clips[1].f1], [0, 105])
  assert.deepEqual(corridas, {})
  assert.equal(clips[0], VINETA)
  assert.equal(clips[2], LINEA)
})

test('relato: una línea de karaoke cambiada lleva una palabra por pieza, y las de más en copias con su espacio', () => {
  const { clips } = conCapas(CLIPS, { capas: { c6: con(LINEA, { texto: 'ME FUI LEJOS HOY' }) } }, 300)
  assert.equal(
    clips[2].html,
    '<div class="k" style="top:50%;font-size:80px;"><span class="w" id="w4">ME</span> <span class="w" id="w5">FUI</span> ' +
      '<span class="w" id="w5-2" data-de="w5">LEJOS</span> <span class="w" id="w5-3" data-de="w5">HOY</span></div>'
  )
  // Menos palabras: la pieza sobrante queda vacía (no se ve), la línea sigue en su sitio.
  const corta = conCapas(CLIPS, { capas: { c6: con(LINEA, { texto: '  YA  ' }) } }, 300).clips[2]
  assert.deepEqual(piezasDeLaPlantilla(corta.html), ['YA'])
  assert.match(corta.html, /id="w5"><\/span>/)
})

test('relato: los tiempos mueven la tarjeta y la línea, y solo el inicio corre sus animaciones', () => {
  const { clips, corridas, finales } = conCapas(
    CLIPS,
    { capas: { c3: con(TARJETA, { f0: 15, f1: 120 }), c6: con(LINEA, { f1: 110 }) } },
    300
  )
  assert.deepEqual([clips[1].f0, clips[1].f1], [15, 120])
  assert.deepEqual([clips[2].f0, clips[2].f1], [96, 110])
  assert.equal(clips[1].html, TARJETA.html)
  assert.deepEqual(corridas, { c3: 15 })
  // Lo que se corrió el fin: con él va la salida de la capa (`corrimiento`).
  assert.deepEqual(finales, { c3: 15, c6: -19 })
})

test('relato: lo desconocido, mal formado o huérfano se ignora, nunca rompe el render', () => {
  const malos: unknown[] = [
    { capas: { nadie: con(TARJETA, { textos: ['X'] }) } },
    { capas: { c2: con(VINETA, { texto: 'LA VIÑETA NO SE EDITA' }) } },
    { capas: { c6: con(LINEA, { texto: 5, textos: 'x', f0: 'a', f1: -3 }) } },
    { capas: { c6: con(LINEA, { texto: '   ' }) } },
    { capas: { c3: con(TARJETA, { textos: 'no es lista' }) } },
    { capas: { c6: con(LINEA, { f0: 120, f1: 100 }) } },
    { capas: { c6: con(LINEA, { f1: 301 }) } },
    { capas: { c6: con(LINEA, { f0: 2.5 }) } },
    // Sin huella, con otra, o con la de otra capa: no se sabe sobre qué versión se hizo.
    { capas: { c6: { texto: 'SIN HUELLA' } } },
    { capas: { c6: { texto: 'OTRA', huella: '00000000' } } },
    { capas: { c6: con(TARJETA, { texto: 'LA DE LA TARJETA' }) } },
    { capas: { c3: [1] } },
    { capas: { c3: null } },
    { capas: [] },
    { capas: 'x' },
    {}
  ]
  for (const ed of malos) {
    const r = conCapas(CLIPS, ed as never, 300)
    assert.deepEqual(r.clips, CLIPS, JSON.stringify(ed))
    assert.deepEqual(r.corridas, {})
    assert.deepEqual(r.finales, {})
  }
  // Rehecha la declaración (la línea ahora dice otra cosa con el mismo id), el cambio viejo no cae en ella.
  const ed = { capas: { c6: con(LINEA, { texto: 'OTRAS PALABRAS' }) } }
  const otra = { ...LINEA, html: LINEA.html.replace('FUI', 'VINE') }
  assert.equal(conCapas([otra], ed, 300).clips[0], otra)
})

test('relato: un proyecto de antes (sin `capas`) da a la plantilla las mismas capas, una por una', () => {
  const r = conCapas(CLIPS, { escenas: { Relato: { entrada: 'fundido' } } }, 300)
  for (const [i, c] of r.clips.entries()) assert.equal(c, CLIPS[i])
  assert.deepEqual(r.corridas, {})
})

test('relato: las piezas de texto y la huella son las mismas para el servidor y para la plantilla', () => {
  for (const html of [
    TARJETA.html,
    LINEA.html,
    VINETA.html,
    '<div>DON&#x27;T &amp; GO&nbsp;YA</div><div>&quot;C&quot; &#39;D&#39; &#233;</div>',
    '<div>   </div>',
    ''
  ])
    assert.deepEqual(piezasDeLaPlantilla(html), piezasDeTexto(html), html)
  const casos: [unknown, unknown, unknown, unknown][] = [
    [TARJETA.pieza, TARJETA.html, TARJETA.f0, TARJETA.f1],
    [LINEA.pieza, LINEA.html, LINEA.f0, LINEA.f1],
    ['subtitulo', '<span>ÑANDÚ &amp; 🦜</span>', 0, 1],
    [undefined, undefined, undefined, undefined],
    ['tarjeta', 7, '3', null]
  ]
  for (const c of casos) assert.equal(huellaDeLaPlantilla(...c), huellaDeCapa(...c), JSON.stringify(c))
})

/** Un proyecto armado por el director de verdad (`armar`), con un post, su fondo y tres líneas de karaoke. */
function proyectoDelDirector(): {
  dir: string
  doc: { clips: Capa[]; videos: Capa[]; duracion: number; fps: number; js: string }
} {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-capas-relato-'))
  mkdirSync(join(dir, 'src'), { recursive: true })
  const r = spawnSync(
    pythonDelSistema(),
    [
      '-I',
      '-B',
      '-X',
      'utf8',
      '-c',
      `
import os, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import director
os.chdir(sys.argv[2])
post = {"subreddit": "r/Historias", "autor": "u/ana", "tiempo": "hace 4 h", "titulo": "¿Qué te pasó ayer?",
        "votos": "14.2k", "comentarios": "1.8k"}
subs = [[(0.4, 0.8, "Hola,"), (0.8, 1.6, "gente")],
        [(3.2, 3.7, "me"), (3.7, 4.3, "fui")],
        [(5.0, 5.5, "y"), (5.5, 6.2, "volví!")]]
director.armar(post, "fondos/fondo.mp4", 4.0, Path(sys.argv[2]), 1080, 1920, 10.0, subs=subs, t_tarjeta=3.0)
`,
      DIRECTOR,
      dir
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
  return { dir, doc: JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')) }
}

test('relato: el director marca editables la tarjeta y las líneas; el fondo y la viñeta no', () => {
  const { dir, doc } = proyectoDelDirector()
  try {
    const editables = doc.clips.filter((c) => c.editable).map((c) => c.pieza)
    assert.deepEqual(editables, ['tarjeta', 'subtitulo', 'subtitulo', 'subtitulo'])
    for (const c of doc.clips) if (!c.editable) assert.equal(c.pieza, 'vignette')
    assert.ok(doc.videos.length > 0)
    for (const v of doc.videos) assert.deepEqual([v.pieza, v.editable], ['fondo', undefined])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('relato: el servidor muestra sus filas editables, guarda un cambio y la plantilla lo dibuja igual', () => {
  const { dir, doc } = proyectoDelDirector()
  try {
    const declaracion = readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')
    const filas = leerDeclaracion(dir)
    assert.ok(filas)
    const tarjeta = filas.textos.find((t) => t.capa === 'tarjeta')
    assert.ok(tarjeta?.editable)
    assert.deepEqual(tarjeta.textos, ['r/Historias', 'u/ana • hace 4 h', '¿Qué te pasó ayer?', '14.2k', '1.8k'])
    // El fondo (el clip) es material: se ve, de solo lectura.
    assert.ok(filas.textos.some((t) => t.capa === 'material' && !t.editable))
    assert.equal(filas.subtitulos.length, 3)
    for (const s of filas.subtitulos) assert.equal(s.editable, true)
    assert.deepEqual(
      filas.subtitulos.map((s) => s.texto),
      ['HOLA, GENTE', 'ME FUI', 'Y VOLVÍ!']
    )

    // El Editor cambia el título del post, mueve la tarjeta y reescribe una línea.
    const textos = filas.textos.map((t) =>
      t.id === tarjeta.id
        ? { ...t, textos: ['r/Historias', 'u/ana • hace 4 h', '¿Y hoy?', '14.2k', '1.8k'], desde: 0.5, hasta: 4 }
        : t
    )
    const linea = filas.subtitulos[1]
    const subtitulos = filas.subtitulos.map((s) => (s.id === linea.id ? { ...s, texto: 'ME FUI LEJOS' } : s))
    assert.equal(guardarCapasDelEstilo(dir, textos, subtitulos), true)
    const capas = JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8')).capas
    assert.deepEqual(Object.keys(capas).sort(), [tarjeta.id, linea.id].sort())
    assert.equal(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'), declaracion, 'src/edicion.json no cambia')

    // Ida y vuelta: el GET lo muestra cambiado, con la versión del estilo para restaurar.
    const otra = leerDeclaracion(dir)
    assert.ok(otra)
    const t2 = otra.textos.find((t) => t.id === tarjeta.id)
    assert.deepEqual([t2?.textos?.[2], t2?.desde, t2?.hasta], ['¿Y hoy?', 0.5, 4])
    assert.equal(t2?.estilo?.textos?.[2], '¿Qué te pasó ayer?')
    assert.equal(otra.subtitulos.find((s) => s.id === linea.id)?.texto, 'ME FUI LEJOS')

    // La plantilla funde lo mismo que guardó el servidor.
    const { clips, corridas } = conCapas(doc.clips, { capas }, doc.duracion)
    const c3 = clips.find((c) => c.id === tarjeta.id)
    assert.ok(c3)
    assert.deepEqual(piezasDeLaPlantilla(c3.html)[2], '¿Y hoy?')
    assert.deepEqual([c3.f0, c3.f1], [15, 120])
    assert.deepEqual(corridas, { [tarjeta.id]: 15 })
    const c6 = clips.find((c) => c.id === linea.id)
    assert.deepEqual(piezasDeLaPlantilla(c6?.html ?? ''), ['ME', 'FUI', 'LEJOS'])
    assert.match(c6?.html ?? '', /<\/span> <span class="w" id="(w\d+)-2" data-de="\1">LEJOS<\/span>/)

    // Restaurada la tarjeta y la línea, el cambio sale.
    assert.equal(guardarCapasDelEstilo(dir, filas.textos, filas.subtitulos), true)
    assert.equal(JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8')).capas, undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('relato: un proyecto de antes (sin la marca `editable`) se abre de solo lectura, aunque haya `capas`', () => {
  const { dir, doc } = proyectoDelDirector()
  try {
    const viejas = doc.clips.map(({ editable: _, ...c }) => c)
    writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify({ ...doc, clips: viejas }))
    const linea = viejas.find((c) => c.pieza === 'subtitulo')
    assert.ok(linea)
    mkdirSync(join(dir, 'public'), { recursive: true })
    const capas = { [linea.id]: con(linea as Capa, { texto: 'NO VA' }) }
    writeFileSync(join(dir, 'public', 'edicion.json'), JSON.stringify({ capas }))
    const filas = leerDeclaracion(dir)
    assert.ok(filas)
    assert.ok(filas.textos.every((t) => !t.editable))
    assert.ok(filas.subtitulos.every((s) => !s.editable && s.texto !== 'NO VA'))
    const r = conCapas(viejas, { capas }, doc.duracion)
    for (const [i, c] of r.clips.entries()) assert.equal(c, viejas[i])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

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

test('relato: la salida de la tarjeta sigue a su fin, alargada, acortada o movida; la entrada sigue a su inicio', () => {
  const { dir, doc } = proyectoDelDirector()
  try {
    const tarjeta = doc.clips.find((c) => c.pieza === 'tarjeta')
    assert.ok(tarjeta)
    const dentro = (sel: string) => tarjeta.html.includes(`id="${sel.slice(1)}"`)
    const suyas = animaciones(doc.js).filter((a) => dentro(a.sel))
    // La tarjeta entra (fromTo a opacidad 1) y se apaga antes de su fin (to a opacidad 0).
    const entra = suyas.find((a) => a.vars.opacity === 1)
    const sale = suyas.find((a) => a.vars.opacity === 0)
    assert.ok(entra && sale)
    const fin = tarjeta.f1 / doc.fps
    const antesDelFin = fin - sale.t
    const dondeQueda = (cambio: Record<string, unknown>) => {
      const r = conCapas(doc.clips, { capas: { [tarjeta.id]: con(tarjeta, cambio) } }, doc.duracion)
      const c = r.clips.find((x) => x.id === tarjeta.id)
      assert.ok(c)
      const mover = (a: { vars: Record<string, unknown>; t: number }) =>
        a.t + corrimiento(a.vars, tarjeta.id, r) / doc.fps
      return { f0: c.f0, f1: c.f1, entra: mover(entra), sale: mover(sale) }
    }
    const cerca = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`)
    // Alargada: se apaga a la misma distancia de su nuevo fin, no en el de antes (y quedaría invisible en pantalla).
    const larga = dondeQueda({ f1: tarjeta.f1 + 45 })
    cerca(larga.f1 / doc.fps - larga.sale, antesDelFin)
    cerca(larga.entra, entra.t)
    // Acortada: también, así no se corta sin apagarse.
    const corta = dondeQueda({ f1: tarjeta.f1 - 15 })
    cerca(corta.f1 / doc.fps - corta.sale, antesDelFin)
    cerca(corta.entra, entra.t)
    // Movida entera: las dos con ella.
    const movida = dondeQueda({ f0: tarjeta.f0 + 15, f1: tarjeta.f1 + 15 })
    cerca(movida.entra, entra.t + 0.5)
    cerca(movida.sale, sale.t + 0.5)
    // Sin cambio, ninguna animación se corre.
    const igual = conCapas(doc.clips, {}, doc.duracion)
    for (const a of animaciones(doc.js)) assert.equal(corrimiento(a.vars, tarjeta.id, igual), 0)
    // El karaoke de una línea recortada no se corre: encender y apagar una palabra no es una salida.
    const linea = doc.clips.find((c) => c.pieza === 'subtitulo')
    assert.ok(linea)
    const r = conCapas(doc.clips, { capas: { [linea.id]: con(linea, { f1: linea.f1 - 3 }) } }, doc.duracion)
    for (const a of animaciones(doc.js).filter((x) => linea.html.includes(`id="${x.sel.slice(1)}"`)))
      assert.equal(corrimiento(a.vars, linea.id, r), 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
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

test('relato: el director mide la caja de cada texto editable, y uno mucho más largo cabe en el cuadro', () => {
  const { dir, doc } = proyectoDelDirector()
  try {
    // El título del post se parte en renglones dentro de la tarjeta; lo demás de la tarjeta y cada línea, en uno.
    const tarjeta = (doc as unknown as Doc).clips.find((c) => c.pieza === 'tarjeta')
    assert.ok(tarjeta)
    assert.deepEqual(
      cajasDe(tarjeta.html).map(({ caja }) => (caja?.renglones ?? 0) > 1),
      [false, false, true, false, false]
    )
    assert.ok(revisarCajas(doc as unknown as Doc) >= 3)
    // Un título largo partido a mano guarda su salto; la letra baja solo si un renglón no cabe.
    const r = conCapas(
      doc.clips,
      { capas: { [tarjeta.id]: con(tarjeta, { textos: [undefined, undefined, 'UNO\nDOS'] }) } },
      300
    )
    assert.match(r.clips.find((c) => c.id === tarjeta.id)?.html ?? '', />UNO<br>DOS<\/div>/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
