import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { conCapas, piezasDeTexto as piezasDeLaPlantilla } from '../skills/publicidad/plantilla/src/edicion.ts'
import { piezasDeTexto } from '../shared/recortes.ts'
import type { Card, SessionMeta } from '../shared/types.ts'
import { etapasApi } from './etapas.ts'
import { json as responder } from './http.ts'
import { guardarCapasDelEstilo, leerDeclaracion } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * Las capas editables del estilo (Spec 15.P, issue 173): lo que cambia el Editor va en `public/edicion.json` (`capas`,
 * por el id de cada capa declarada) y la plantilla de Publicidad lo funde con su composición (`conCapas`, en
 * `plantilla/src/edicion.ts`). La declaración (`src/edicion.json`) no se escribe nunca.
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

test('fundir las capas: el texto de un título, con su HTML y su id intactos', () => {
  const { clips, corridas } = conCapas(CLIPS, { capas: { c2: { texto: 'ADIÓS & <ADIÓS>' } } }, 60)
  assert.equal(clips[0].html, '<div id="pt3" class="pub-tit" style="top:9px">ADIÓS &amp; &lt;ADIÓS&gt;</div>')
  assert.deepEqual(piezasDeLaPlantilla(clips[0].html), ['ADIÓS & <ADIÓS>'])
  assert.deepEqual([clips[0].f0, clips[0].f1], [30, 60])
  assert.deepEqual(corridas, {})
  // Las demás capas, las mismas.
  assert.equal(clips[1], TARJETA)
  assert.equal(clips[3], MARCA)
})

test('fundir las capas: los tiempos mueven la capa y dicen cuánto se corre su animación', () => {
  const { clips, corridas } = conCapas(CLIPS, { capas: { c2: { f0: 40, f1: 58 }, c5: { f1: 20 } } }, 60)
  assert.deepEqual([clips[0].f0, clips[0].f1], [40, 58])
  assert.deepEqual([clips[2].f0, clips[2].f1], [6, 20])
  // Solo el inicio arrastra sus animaciones (la entrada, el karaoke): recortar el final no las corre.
  assert.deepEqual(corridas, { c2: 10 })
})

test('fundir las capas: cada texto de una tarjeta, y las palabras de una línea de subtítulos', () => {
  const { clips } = conCapas(CLIPS, { capas: { c4: { textos: ['CASO 5', 7] }, c5: { texto: 'HOLA YA MISMO' } } }, 60)
  // El texto que no es texto (`7`) deja el del estilo; el hueco sin texto no cuenta.
  assert.deepEqual(piezasDeLaPlantilla(clips[1].html), ['CASO 5', 'HOY'])
  assert.match(clips[1].html, /<div class="l"><\/div>/)
  // Los textos de más no tienen dónde ir: se ignoran.
  const otra = conCapas(CLIPS, { capas: { c4: { textos: ['CASO 6', 'MAÑANA', 'DE MÁS'] } } }, 60).clips[1]
  assert.deepEqual(piezasDeLaPlantilla(otra.html), ['CASO 6', 'MAÑANA'])
  // Una línea: una palabra por pieza (su resaltado del karaoke) y la última se lleva lo que sobra.
  assert.equal(
    clips[2].html,
    '<div class="k"><span class="w" id="w1">HOLA</span> <span class="w" id="w2">YA MISMO</span></div>'
  )
  const corta = conCapas(CLIPS, { capas: { c5: { texto: 'SOLO' } } }, 60).clips[2]
  assert.deepEqual(piezasDeLaPlantilla(corta.html), ['SOLO'])
  assert.match(corta.html, /id="w2"><\/span>/)
})

test('fundir las capas: lo desconocido o mal formado se ignora, nunca rompe el render', () => {
  const malos: unknown[] = [
    { capas: { nadie: { texto: 'X' } } },
    { capas: { c6: { texto: 'NO EDITABLE' } } },
    { capas: { c2: { texto: 5, textos: 'x', f0: 'a', f1: -3 } } },
    { capas: { c2: { f0: 50, f1: 40 } } },
    { capas: { c2: { f1: 99 } } },
    { capas: { c2: { f0: 1.5 } } },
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
    const capas = { c2: { texto: 'OTRA HORA', f0: 45 } }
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
