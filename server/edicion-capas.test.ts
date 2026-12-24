import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  cabeEnSuCaja,
  conCapas,
  corrimiento,
  esSalida,
  huellaDeCapa as huellaDeLaPlantilla,
  leerCaja,
  piezasDeTexto as piezasDeLaPlantilla,
  tamQueCabe
} from '../skills/publicidad/plantilla/src/edicion.ts'
import { huellaDeCapa, piezasDeTexto } from '../shared/recortes.ts'
import type { Card, SessionMeta } from '../shared/types.ts'
import { etapasApi } from './etapas.ts'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { guardarCapasDelEstilo, leerDeclaracion } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * Las capas editables del estilo (Spec 15.P, issue 173): lo que cambia el Editor va en `public/edicion.json` (`capas`,
 * por el id de cada capa declarada) y la plantilla de Publicidad lo funde con su composición (`conCapas`, en
 * `plantilla/src/edicion.ts`). La declaración (`src/edicion.json`) no se escribe nunca. Cada cambio lleva la huella de
 * la versión del estilo sobre la que se hizo: si la declaración se rehace y la capa con ese id ya es otra, no se aplica.
 */

const RAIZ = join(import.meta.dirname, '..')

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

const TITULAR = capa('c2', 30, 60, '<div id="pt3" class="pub-tit" style="top:9px">ÚLTIMA HORA</div>', 'texto')
const TARJETA = capa(
  'c4',
  0,
  30,
  '<div id="pt1" class="t">CASO 4</div><div class="l"></div><div class="s">HOY</div>',
  'tarjeta'
)
const LINEA = capa(
  'c5',
  6,
  27,
  '<div class="k"><span class="w" id="w1">HOLA</span> <span class="w" id="w2">YA</span></div>',
  'subtitulo'
)
const MARCA = capa('c6', 0, 60, '<div class="pub-marca">ACME</div>', 'marca', false)
const CLIPS = [TITULAR, TARJETA, LINEA, MARCA]

/** Lo cambiado de una capa, con la huella de la versión del estilo sobre la que se hizo. */
const con = (c: Capa, cambio: Record<string, unknown>) => ({
  ...cambio,
  huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1)
})

test('fundir las capas: el texto de un título, con su HTML y su id intactos', () => {
  const { clips, corridas } = conCapas(CLIPS, { capas: { c2: con(TITULAR, { texto: 'ADIÓS & <ADIÓS>' }) } }, 60)
  assert.equal(clips[0].html, '<div id="pt3" class="pub-tit" style="top:9px">ADIÓS &amp; &lt;ADIÓS&gt;</div>')
  assert.deepEqual(piezasDeLaPlantilla(clips[0].html), ['ADIÓS & <ADIÓS>'])
  assert.deepEqual([clips[0].f0, clips[0].f1], [30, 60])
  assert.deepEqual(corridas, {})
  // Las demás capas, las mismas.
  assert.equal(clips[1], TARJETA)
  assert.equal(clips[3], MARCA)
})

test('fundir las capas: los tiempos mueven la capa y dicen cuánto se corre su animación', () => {
  const { clips, corridas } = conCapas(
    CLIPS,
    { capas: { c2: con(TITULAR, { f0: 40, f1: 58 }), c5: con(LINEA, { f1: 20 }) } },
    60
  )
  assert.deepEqual([clips[0].f0, clips[0].f1], [40, 58])
  assert.deepEqual([clips[2].f0, clips[2].f1], [6, 20])
  // Solo el inicio arrastra sus animaciones (la entrada, el karaoke): recortar el final no las corre.
  assert.deepEqual(corridas, { c2: 10 })
})

test('fundir las capas: cada texto de una tarjeta, y las palabras de una línea de subtítulos', () => {
  const { clips } = conCapas(
    CLIPS,
    {
      capas: { c4: con(TARJETA, { textos: ['CASO 5', 7] }), c5: con(LINEA, { texto: 'HOLA YA MISMO' }) }
    },
    60
  )
  // El texto que no es texto (`7`) deja el del estilo; el hueco sin texto no cuenta.
  assert.deepEqual(piezasDeLaPlantilla(clips[1].html), ['CASO 5', 'HOY'])
  assert.match(clips[1].html, /<div class="l"><\/div>/)
  // Los textos de más no tienen dónde ir: se ignoran.
  const otra = conCapas(CLIPS, { capas: { c4: con(TARJETA, { textos: ['CASO 6', 'MAÑANA', 'DE MÁS'] }) } }, 60).clips[1]
  assert.deepEqual(piezasDeLaPlantilla(otra.html), ['CASO 6', 'MAÑANA'])
  // Una línea: una palabra por pieza (su resaltado del karaoke). Las que sobran no se apiñan en la última: cada una
  // va en su copia de esa pieza (`data-de`, que la plantilla enciende en su parte del tramo), con su espacio.
  assert.equal(
    clips[2].html,
    '<div class="k"><span class="w" id="w1">HOLA</span> <span class="w" id="w2">YA</span> ' +
      '<span class="w" id="w2-2" data-de="w2">MISMO</span></div>'
  )
  assert.deepEqual(piezasDeLaPlantilla(clips[2].html), ['HOLA', 'YA', 'MISMO'])
  // Sin id que copiar, la última pieza se las lleva.
  const sinId = capa('c8', 0, 30, '<div><span class="w">A</span> <span class="w">B</span></div>', 'subtitulo')
  const junta = conCapas([sinId], { capas: { c8: con(sinId, { texto: 'A B C' }) } }, 60).clips[0]
  assert.equal(junta.html, '<div><span class="w">A</span> <span class="w">B C</span></div>')
  const corta = conCapas(CLIPS, { capas: { c5: con(LINEA, { texto: 'SOLO' }) } }, 60).clips[2]
  assert.deepEqual(piezasDeLaPlantilla(corta.html), ['SOLO'])
  assert.match(corta.html, /id="w2"><\/span>/)
})

test('fundir las capas: lo desconocido o mal formado se ignora, nunca rompe el render', () => {
  const malos: unknown[] = [
    { capas: { nadie: con(TITULAR, { texto: 'X' }) } },
    { capas: { c6: con(MARCA, { texto: 'NO EDITABLE' }) } },
    { capas: { c2: con(TITULAR, { texto: 5, textos: 'x', f0: 'a', f1: -3 }) } },
    { capas: { c2: con(TITULAR, { f0: 50, f1: 40 }) } },
    { capas: { c2: con(TITULAR, { f1: 99 }) } },
    { capas: { c2: con(TITULAR, { f0: 1.5 }) } },
    // Sin huella, o con la de otra versión de la capa: no se sabe sobre qué se hizo.
    { capas: { c2: { texto: 'SIN HUELLA' } } },
    { capas: { c2: { texto: 'OTRA', huella: 'x' } } },
    { capas: { c2: { texto: 'OTRA', huella: 5 } } },
    { capas: { c2: con(TARJETA, { texto: 'LA DE OTRA CAPA' }) } },
    { capas: { c2: [1, 2] } },
    { capas: { c2: null } },
    { capas: [] },
    { capas: 'x' },
    {}
  ]
  for (const ed of malos) {
    const r = conCapas(CLIPS, ed as never, 60)
    assert.deepEqual(r.clips, CLIPS, JSON.stringify(ed))
    assert.deepEqual(r.corridas, {})
  }
})

test('un proyecto viejo (sin `capas`) da a la plantilla las mismas capas, una por una', () => {
  const r = conCapas(CLIPS, { escenas: { '1. Gancho': { entrada: 'fundido' } } }, 60)
  assert.equal(r.clips.length, CLIPS.length)
  for (const [i, c] of r.clips.entries()) assert.equal(c, CLIPS[i])
})

test('las piezas de texto son las mismas para el servidor y para la plantilla', () => {
  for (const html of [
    TITULAR.html,
    TARJETA.html,
    LINEA.html,
    '<div class="pill"><span><i class="b"></i>DON&#x27;T &amp; GO</span></div>',
    '<div>A&nbsp;B</div><div>&quot;C&quot; &#39;D&#39; &#233;</div>',
    '<div>   </div>',
    ''
  ])
    assert.deepEqual(piezasDeLaPlantilla(html), piezasDeTexto(html), html)
})

test('la huella de una capa es la misma para el servidor y para la plantilla, y cambia con su versión', () => {
  const casos: [unknown, unknown, unknown, unknown][] = [
    [TITULAR.pieza, TITULAR.html, TITULAR.f0, TITULAR.f1],
    [TARJETA.pieza, TARJETA.html, TARJETA.f0, TARJETA.f1],
    [LINEA.pieza, LINEA.html, LINEA.f0, LINEA.f1],
    ['texto', '<div>ÑANDÚ &amp; 🦜</div>', 0, 1],
    [undefined, undefined, undefined, undefined],
    ['texto', 7, '3', null]
  ]
  for (const c of casos) {
    assert.match(huellaDeCapa(...c), /^[0-9a-f]{8}$/)
    assert.equal(huellaDeLaPlantilla(...c), huellaDeCapa(...c), JSON.stringify(c))
  }
  const h = huellaDeCapa('texto', '<b>HOLA</b>', 0, 30)
  // Solo cuenta lo que se ve: el mismo texto con otro HTML es la misma versión.
  assert.equal(huellaDeCapa('texto', '<i class="x">HOLA</i>', 0, 30), h)
  for (const otra of [
    huellaDeCapa('tarjeta', '<b>HOLA</b>', 0, 30),
    huellaDeCapa('texto', '<b>ADIÓS</b>', 0, 30),
    huellaDeCapa('texto', '<b>HOLA</b>', 1, 30),
    huellaDeCapa('texto', '<b>HOLA</b>', 0, 31)
  ])
    assert.notEqual(otra, h)
})

test('rehecha la declaración, un cambio viejo no cae en la capa que ahora tiene su id', () => {
  const ed = {
    capas: { c4: con(TARJETA, { textos: ['CASO 5', 'AYER'], f0: 3 }), c5: con(LINEA, { texto: 'OTRAS PALABRAS' }) }
  }
  // Ahora `c4` es un titular y `c5` la misma línea en otro tramo: ninguna es la versión sobre la que se hizo el cambio.
  const otraC4 = capa('c4', 0, 30, '<div class="pub-tit">OTRA COSA</div>', 'texto')
  const otraC5 = { ...LINEA, f0: 12, f1: 33 }
  const rehechas = [TITULAR, otraC4, otraC5, MARCA]
  const r = conCapas(rehechas, ed, 60)
  for (const [i, c] of r.clips.entries()) assert.equal(c, rehechas[i])
  assert.deepEqual(r.corridas, {})
  // Con la declaración de antes, sí.
  assert.deepEqual(piezasDeLaPlantilla(conCapas(CLIPS, ed, 60).clips[1].html), ['CASO 5', 'AYER'])
})

/** Un hilo de Publicidad con su carpeta `caso/`, su declaración editable y la API de etapas encima. */
async function hiloDePublicidad() {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-v8-'))
  const dir = join(trabajo, 'caso')
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(
    join(dir, 'src', 'edicion.json'),
    JSON.stringify({
      fps: 30,
      duracion: 60,
      clips: CLIPS,
      videos: [],
      escenas: [{ nombre: '1. Gancho', f0: 0, f1: 60 }]
    })
  )
  const meta = {
    id: 's1',
    cwd: trabajo,
    carpeta: 'caso',
    cardId: 'publicidad',
    title: 'Caso'
  } as unknown as SessionMeta
  const sessions = { meta: (id: string) => (id === 's1' ? meta : undefined), list: () => [meta] } as unknown as Sessions
  const cards = [
    { id: 'publicidad', etapas: [{ id: 'video', nombre: 'Video', listo: 'out/*.mp4' }] }
  ] as unknown as Card[]
  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (
      !(await etapasApi(
        req,
        res,
        url,
        sessions,
        cards,
        () => {},
        async (f) => f
      ))
    )
      responder(res, 404, {})
  })
  const base = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  return {
    dir,
    base,
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(trabajo, { recursive: true, force: true })
    }
  }
}

test('guardar una entrada de escena o el estilo de los subtítulos (V8) no borra lo cambiado en las capas', async () => {
  const h = await hiloDePublicidad()
  try {
    const declaracion = readFileSync(join(h.dir, 'src', 'edicion.json'), 'utf8')
    // El Editor guarda un título cambiado y movido: va a `public/edicion.json`, en `capas`.
    const filas = leerDeclaracion(h.dir)
    assert.ok(filas)
    const textos = filas.textos.map((t) => (t.id === 'c2' ? { ...t, texto: 'OTRA HORA', desde: 1.5, hasta: 2 } : t))
    assert.equal(guardarCapasDelEstilo(h.dir, textos, filas.subtitulos), true)
    const capas = { c2: con(TITULAR, { texto: 'OTRA HORA', f0: 45 }) }
    const leer = () => JSON.parse(readFileSync(join(h.dir, 'public', 'edicion.json'), 'utf8'))
    assert.deepEqual(leer().capas, capas)
    // El inspector de la escena guarda su copia de la edición, que no trae `capas` (o trae unas viejas).
    for (const cuerpo of [
      { escenas: { '1. Gancho': { entrada: 'fundido' } } },
      { subtitulos: { tamano: 80 }, capas: { c2: { texto: 'VIEJA' } } }
    ]) {
      const r = await fetch(`${h.base}/api/sessions/s1/edicion`, { method: 'POST', body: JSON.stringify(cuerpo) })
      assert.equal(r.status, 200, await r.text())
      assert.deepEqual(leer().capas, capas, JSON.stringify(cuerpo))
    }
    assert.deepEqual(leer().subtitulos, { tamano: 80 })
    assert.equal(readFileSync(join(h.dir, 'src', 'edicion.json'), 'utf8'), declaracion, 'src/edicion.json no cambia')
  } finally {
    await h.cerrar()
  }
})

test('rehecha la declaración, el servidor no muestra el cambio viejo en otra capa, y al guardar lo quita', async () => {
  const h = await hiloDePublicidad()
  try {
    const filas = leerDeclaracion(h.dir)
    assert.ok(filas)
    const textos = filas.textos.map((t) =>
      t.id === 'c4' ? { ...t, textos: ['CASO 5', 'AYER'], texto: 'CASO 5 AYER' } : t
    )
    assert.equal(guardarCapasDelEstilo(h.dir, textos, filas.subtitulos), true)
    const leer = () => JSON.parse(readFileSync(join(h.dir, 'public', 'edicion.json'), 'utf8'))
    // Lo guardado lleva la huella de la versión del estilo sobre la que se hizo.
    assert.deepEqual(leer().capas, { c4: con(TARJETA, { textos: ['CASO 5', 'AYER'] }) })
    // El agente rehace el video en la misma carpeta: `c4` es ahora un titular.
    const otraC4 = capa('c4', 0, 30, '<div class="pub-tit">OTRA COSA</div>', 'texto')
    writeFileSync(
      join(h.dir, 'src', 'edicion.json'),
      JSON.stringify({ fps: 30, duracion: 60, clips: [TITULAR, otraC4, LINEA, MARCA], videos: [], escenas: [] })
    )
    const d = leerDeclaracion(h.dir)
    assert.ok(d)
    const c4 = d.textos.find((t) => t.id === 'c4')
    assert.deepEqual([c4?.texto, c4?.textos, c4?.desde, c4?.hasta], ['OTRA COSA', undefined, 0, 1])
    assert.deepEqual(c4?.estilo, { texto: 'OTRA COSA', desde: 0, hasta: 1 })
    // El siguiente guardado de las capas quita el cambio huérfano.
    assert.equal(guardarCapasDelEstilo(h.dir, d.textos, d.subtitulos), true)
    assert.equal(leer().capas, undefined)
  } finally {
    await h.cerrar()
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

/** Un anuncio hecho por el director de Publicidad (`armar`, sin agente ni red): un gancho con foto, una tarjeta de
 *  oferta, el cierre con la marca, el eslogan, el CTA y el sitio, y dos líneas de karaoke. */
function anuncioDelDirector() {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-capas-pub-'))
  mkdirSync(join(dir, 'fuentes'), { recursive: true })
  mkdirSync(join(dir, 'public', 'assets', 'pub'), { recursive: true })
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'fuentes', 'a.jpg'), 'x')
  writeFileSync(join(dir, 'public', 'assets', 'pub', 'tokens.css'), ':root{}')
  const programa = [
    'import importlib.util, sys',
    'from pathlib import Path',
    'spec = importlib.util.spec_from_file_location("director", sys.argv[1])',
    'd = importlib.util.module_from_spec(spec); spec.loader.exec_module(d)',
    'escenas = [',
    '    {"t0": 0.0, "t1": 2.0, "tipo": "gancho", "titular": "¿Café frío otra vez?", "sub": "Cada mañana igual",',
    '     "material": [{"foto": "a"}]},',
    '    {"t0": 2.0, "t1": 4.0, "tipo": "oferta", "titular": "Hoy 2x1", "sub": "Solo esta semana", "oferta": "-50%"},',
    '    {"t0": 4.0, "t1": 6.0, "tipo": "cierre", "titular": "Despierta mejor", "cta": "Pídelo ya"},',
    ']',
    'marca = {"nombre": "Acme", "color": "#ff5a1f", "sitio": "https://acme.test"}',
    'subs = [[(0.2, 0.6, "café"), (0.6, 1.1, "frío")], [(2.1, 2.5, "dos"), (2.5, 3.0, "por"), (3.0, 3.5, "uno")]]',
    'd.armar(escenas, [["fuentes/a.jpg"], [], []], Path(sys.argv[2]), 1080, 1920, 6.0, marca=marca, audio=None,',
    '        subs=subs)',
    ''
  ].join('\n')
  const r = spawnSync(
    rutaPython(),
    ['-I', '-B', '-X', 'utf8', '-c', programa, join(RAIZ, 'skills', 'publicidad', 'components', 'director.py'), dir],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
  return { dir, doc: JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')) as Doc }
}

test('Publicidad: el director mide la caja de cada texto editable, uno mucho más largo cabe, y ninguna capa tiene salida', () => {
  const { dir, doc } = anuncioDelDirector()
  try {
    // El eslogan, el nombre y el CTA los ajustaba ya el director al ancho: su caja es la misma (el 92 % del cuadro).
    const eslogan = doc.clips.find((c) => c.pieza === 'eslogan')
    assert.ok(eslogan)
    assert.deepEqual(cajasDe(eslogan.html)[0].caja, { ancho: 994, tam: 113, em: 0.48, renglones: 1 })
    assert.ok(revisarCajas(doc) >= 8)
    // Las entradas (el golpe del gancho, la subida, el pop del CTA) van con el inicio; no hay salidas.
    sinSalidas(doc)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('los saltos de línea: llegan al campo del Editor, vuelven al guardar, y en una línea de subtítulos son un espacio', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-capas-saltos-'))
  try {
    mkdirSync(join(dir, 'src'), { recursive: true })
    const TARJETA2 = capa('c7', 0, 30, '<div class="q" style="white-space:pre-line">11:42 PM\nMARTES</div>', 'tarjeta')
    const clips = [TITULAR, TARJETA2, LINEA]
    writeFileSync(
      join(dir, 'src', 'edicion.json'),
      JSON.stringify({ fps: 30, duracion: 60, clips, videos: [], escenas: [] })
    )
    const filas = leerDeclaracion(dir)
    assert.ok(filas)
    const t7 = filas.textos.find((t) => t.id === 'c7')
    assert.deepEqual([t7?.textos, t7?.estilo?.textos], [['11:42 PM\nMARTES'], ['11:42 PM\nMARTES']])
    // Sin tocarla no cambia nada: el salto es el del estilo.
    assert.equal(guardarCapasDelEstilo(dir, filas.textos, filas.subtitulos), false)
    // Un salto nuevo en un título y en la tarjeta se guarda; en una línea de subtítulos es un espacio.
    const textos = filas.textos.map((t) =>
      t.id === 'c2'
        ? { ...t, texto: 'ÚLTIMA\nHORA' }
        : t.id === 'c7'
          ? { ...t, textos: ['3:10 AM\nLUNES'], texto: '3:10 AM LUNES' }
          : t
    )
    const subtitulos = filas.subtitulos.map((s) => (s.id === 'c5' ? { ...s, texto: 'HOLA\nYA MISMO' } : s))
    assert.equal(guardarCapasDelEstilo(dir, textos, subtitulos), true)
    const capas = JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8')).capas
    assert.deepEqual(capas, {
      c2: con(TITULAR, { texto: 'ÚLTIMA\nHORA' }),
      c7: con(TARJETA2, { textos: ['3:10 AM\nLUNES'] }),
      c5: con(LINEA, { texto: 'HOLA YA MISMO' })
    })
    // Y vuelven igual al Editor.
    const otra = leerDeclaracion(dir)
    assert.equal(otra?.textos.find((t) => t.id === 'c2')?.texto, 'ÚLTIMA\nHORA')
    assert.deepEqual(otra?.textos.find((t) => t.id === 'c7')?.textos, ['3:10 AM\nLUNES'])
    assert.equal(otra?.subtitulos.find((s) => s.id === 'c5')?.texto, 'HOLA YA MISMO')
    // La plantilla dibuja cada salto como un renglón.
    const fundidas = conCapas(clips, { capas }, 60).clips
    assert.match(fundidas[0].html, />ÚLTIMA<br>HORA<\/div>/)
    assert.match(fundidas[1].html, />3:10 AM<br>LUNES<\/div>/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
