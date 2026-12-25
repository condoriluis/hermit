/**
 * Las cards y las etapas en los dos idiomas: lo que ve la persona cambia; los ids, los videos que cuentan como terminados
 * y lo que lee el agente, no. Las cards son las de verdad (`cards.json`). Lo que contestan las rutas de un hilo está en
 * `etapas-rutas.test.ts`.
 */
import assert from 'node:assert/strict'
import fs, { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, test, type TestContext } from 'node:test'
import { textoEstudio } from '../shared/contexto-estudio.ts'
import { ponerIdioma } from '../shared/idioma.ts'
import { type Card, FASES, type ServerPush, type SessionMeta } from '../shared/types.ts'
import { cardEnPantalla, cardsDe } from './cards.ts'
import { avanceCorto, esperaDe, finalesDe, queFalta } from './etapas.ts'
import { duplicateCard, readCards } from './skills.ts'

afterEach(() => ponerIdioma('es-419'))

const APP = join(import.meta.dirname, '..')
const cards = readCards(join(APP, 'cards.json'), APP)
const card = (id: string) => cards.find((c) => c.id === id)!

function carpeta(t: TestContext, archivos: string[] = []) {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-etapas-idioma-'))
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  // De hace un minuto: un MP4 recién escrito aún no cuenta.
  const antes = new Date(Date.now() - 60_000)
  for (const a of archivos) {
    mkdirSync(dirname(join(dir, a)), { recursive: true })
    writeFileSync(join(dir, a), 'x')
    utimesSync(join(dir, a), antes, antes)
  }
  return { dir, meta: { cwd: dir } as SessionMeta }
}

/** Lo mismo en español y en inglés. */
function enLosDos<T>(leer: () => T): [T, T] {
  ponerIdioma('es-419')
  const es = leer()
  ponerIdioma('en')
  return [es, leer()]
}

test('en inglés, los videos terminados son los mismos y la etapa se llama «Script»', (t) => {
  const explicativo = card('video-explicativo')
  const { meta } = carpeta(t, ['fuentes/investigacion.md', 'out/tema.mp4', 'out/_a-medias.mp4'])
  const [es, en] = enLosDos(() => finalesDe(meta, explicativo).map((f) => f.ruta))
  assert.deepEqual(es, ['out/tema.mp4'])
  assert.deepEqual(en, es)

  const empezado = carpeta(t, ['fuentes/investigacion.md']).meta
  const etapas = enLosDos(() => avanceCorto(empezado, explicativo).avance)
  assert.deepEqual(
    etapas.map((a) => a.etapa),
    ['Guion', 'Script']
  )
  assert.deepEqual({ ...etapas[0], etapa: '' }, { ...etapas[1], etapa: '' })
})

test('al agente se le dicen las etapas y las fases con su nombre de siempre; a la persona, en su idioma', (t) => {
  const explicativo = card('video-explicativo')
  const { meta } = carpeta(t, ['fuentes/investigacion.md'])
  const [enEspanol, enIngles] = enLosDos(() => queFalta(meta, explicativo))
  const suyos = ['Guion', 'Tu voz', 'Voz lista', 'Revisión', 'Video', 'Portada']
  assert.deepEqual(enEspanol, { nombres: suyos, rotulos: suyos })
  assert.deepEqual(enIngles, {
    nombres: suyos,
    rotulos: ['Script', 'Your voice', 'Voice ready', 'Review', 'Video', 'Cover']
  })

  const [es, en] = enLosDos(() => textoEstudio({ fase: 'sonido', etapa: 'Tu voz' }))
  assert.match(es, /fase Sonido y voz.*«Tu voz»/)
  assert.equal(en, es)
  assert.deepEqual(
    enLosDos(() => FASES.map((f) => f.nombre)),
    [
      ['Idea', 'Guion', 'Sonido y voz', 'Video', 'Entrega'],
      ['Idea', 'Script', 'Audio', 'Video', 'Delivery']
    ]
  )

  const conGuion = carpeta(t, ['fuentes/investigacion.md', 'guion.md']).meta
  const espera = { archivo: 'fuentes/voz/original.wav', voz: true }
  assert.deepEqual(
    enLosDos(() => esperaDe(conGuion, explicativo)),
    [
      { etapa: 'Tu voz', ...espera },
      { etapa: 'Your voice', ...espera }
    ]
  )
})

test('cada card pública llega a la ventana en inglés, con sus ids de siempre', () => {
  const ids = (c: Card) => [
    c.id,
    c.skill,
    c.etapas?.map(({ nombre, listo, muestra, fase }) => [nombre, listo, muestra, fase]),
    c.modelos?.tareas?.map((x) => [x.nombre, x.model, x.effort])
  ]
  for (const c of cards.filter((x) => !x.soloCreador)) {
    const [es, en] = enLosDos(() => cardEnPantalla(c))
    assert.deepEqual([es.title, es.description, es.voz], [c.title, c.description, c.voz], c.id)
    assert.ok(!('en' in es) && !('en' in en), `${c.id}: el inglés no viaja aparte`)
    assert.deepEqual(ids(en), ids(c), c.id)
    assert.deepEqual([en.title, en.description], [c.en?.title, c.en?.description], c.id)
    for (const e of c.etapas ?? []) assert.ok(c.en?.etapas?.[e.nombre]?.nombre, `${c.id}: ${e.nombre}`)
    // En español alargado se ve qué texto falta por pasar: los suyos también se alargan.
    ponerIdioma('es-419-x-largo')
    assert.match(cardEnPantalla(c).title, /~$/, c.id)
  }
  ponerIdioma('en')
  const diff = cardEnPantalla(card('video-el-diff'))
  assert.equal(diff.title, 'El Diff', 'una marca no se traduce')
  assert.deepEqual([diff.modelos?.tareas?.[0].nombre, diff.modelos?.tareas?.[0].rotulo], ['captura', 'capture'])
})

test('una card tuya, sin inglés, sale entera con sus textos', () => {
  const tuya: Card = {
    id: 'mia',
    title: 'Mi estilo',
    description: 'Lo que hago yo.',
    cwd: '/p',
    tuya: true,
    voz: { propia: 'Mi voz' },
    etapas: [{ nombre: 'Guion', listo: 'guion.md', espera: 'Dame el guion.', fase: 'guion' }]
  }
  const [es, en] = enLosDos(() => cardEnPantalla(tuya))
  assert.deepEqual(en, es)
  assert.deepEqual(en, { ...tuya, etapas: [{ ...tuya.etapas![0], rotulo: 'Guion' }] })
  // A medio traducir, lo que falta sale en español.
  const mitad = { ...tuya, en: { title: 'My style' } }
  assert.deepEqual([cardEnPantalla(mitad).title, cardEnPantalla(mitad).description], ['My style', 'Lo que hago yo.'])
})

test('al duplicar una card, cada título dice que es una copia en su idioma', (t) => {
  const { dir } = carpeta(t)
  const archivo = join(dir, 'cards.json')
  writeFileSync(
    archivo,
    JSON.stringify([
      { id: 'a', title: 'Mío', en: { title: 'Mine' } },
      { id: 'b', title: 'Solo' }
    ])
  )
  duplicateCard(archivo, 'a')
  duplicateCard(archivo, 'b')
  ponerIdioma('en')
  duplicateCard(archivo, 'a')
  duplicateCard(archivo, 'b')
  const titulos = (JSON.parse(readFileSync(archivo, 'utf8')) as Card[]).map((c) => [c.id, c.title, c.en?.title])
  assert.deepEqual(titulos, [
    ['a', 'Mío', 'Mine'],
    ['a-3', 'Mío (copia)', 'Mine (copy)'],
    ['a-2', 'Mío (copia)', 'Mine (copy)'],
    ['b', 'Solo', undefined],
    ['b-3', 'Solo (copy)', undefined],
    ['b-2', 'Solo (copia)', undefined]
  ])
})

test('al cambiar de idioma, las cards se vuelven a mandar con sus textos nuevos', (t) => {
  const { dir } = carpeta(t)
  writeFileSync(join(dir, 'cards.json'), JSON.stringify([{ id: 'a', title: 'Mío', en: { title: 'Mine' } }]))
  t.mock.method(fs, 'watch', () => ({ close() {} }))
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  const mandados: string[] = []
  cardsDe(dir).vigilarCards((m: ServerPush) => m.type === 'cards' && mandados.push(m.cards[0].title))
  ponerIdioma('en')
  ponerIdioma('es-419')
  assert.deepEqual(mandados, ['Mine', 'Mío'])
})
