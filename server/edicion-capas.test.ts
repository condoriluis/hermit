import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  conCapas,
  huellaDeCapa as huellaDeLaPlantilla,
  piezasDeTexto as piezasDeLaPlantilla
} from '../skills/publicidad/plantilla/src/edicion.ts'
import { huellaDeCapa, piezasDeTexto } from '../shared/recortes.ts'
import type { Card, SessionMeta } from '../shared/types.ts'
import { etapasApi } from './etapas.ts'
import { json as responder } from './http.ts'
import { guardarCapasDelEstilo, leerDeclaracion } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * Las capas editables del estilo (Spec 15.P, issue 173): lo que cambia el Editor va en `public/edicion.json` (`capas`,
 * por el id de cada capa declarada) y la plantilla de Publicidad lo funde con su composición (`conCapas`, en
 * `plantilla/src/edicion.ts`). La declaración (`src/edicion.json`) no se escribe nunca. Cada cambio lleva la huella de
 * la versión del estilo sobre la que se hizo: si la declaración se rehace y la capa con ese id ya es otra, no se aplica.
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
