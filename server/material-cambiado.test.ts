import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { materialVigente, normalizarMaterial } from '../shared/recortes.ts'
import { cambiosDe, conMaterial, encuadre, sinPerdidos } from '../skills/publicidad/plantilla/src/material.ts'

/*
 * Cambiar una foto o un clip de un estilo desde el Editor (issue 662): la regla con que la plantilla dibuja el archivo del
 * usuario en su hueco. Es pura y va igual, letra por letra, en cada estilo que la tiene (`plantilla/src/material.ts`).
 */

const RAIZ = join(import.meta.dirname, '..')
/** Los estilos cuyo material se cambia desde el Editor. */
const ESTILOS = [
  ...['publicidad', 'video-reddit', 'historia-real'],
  ...['video-crimen', 'video-top', 'video-politica', 'video-documental', 'video-propio']
].map((s) => join(s, 'plantilla', 'src'))
// La que comparten los estilos que no llevan su copia (`mapas-animados`).
ESTILOS.push(join('video-base', 'capas'))

const FOTO = 'aaaaaaaa-111111'
const CLIP = 'bbbbbbbb-222222'
const SRC_FOTO = 'tuyo/medio-0123456789abcdef.jpg'
const SRC_CLIP = 'tuyo/medio-fedcba9876543210.mp4'
const DATOS = {
  fps: 30,
  huecos: {
    [FOTO]: { tipo: 'foto', ref: 'commons:File:A.jpg', fuente: 'e1-1' },
    [CLIP]: { tipo: 'clip', ref: 'mixkit:123', fuente: 'e2-1' }
  },
  clips: [
    {
      id: 'c1',
      f0: 0,
      f1: 30,
      hueco: FOTO,
      html: `<div class="pub-fill"><img id="img1" data-hueco="${FOTO}" src="material/a.jpg" style="left:-8%;transform-origin:30% 40%"></div>`
    },
    { id: 'c2', f0: 0, f1: 60, html: '<div>HOLA</div>' }
  ],
  videos: [
    { id: 'v1', f0: 30, f1: 60, src: 'material/b.mp4', desde: 45, velocidad: 0.6, hueco: CLIP },
    { id: 'v2', f0: 60, f1: 90, src: 'material/b.mp4', desde: 5, velocidad: 0.6, hueco: CLIP }
  ]
}
const foto = (mas = {}) => ({ src: SRC_FOTO, tipo: 'foto', nombre: 'yo.jpg', x: 0.5, y: 0.5, zoom: 1, ...mas })
const clip = (mas = {}) => ({ ...foto(), src: SRC_CLIP, tipo: 'clip', nombre: 'playa.mp4', desde: 2, dura: 10, ...mas })

test('material: la regla es la misma, letra por letra, en cada estilo que la lee', () => {
  const [primera, ...otras] = ESTILOS.map((s) => readFileSync(join(RAIZ, 'skills', s, 'material.ts'), 'utf8'))
  for (const o of otras) assert.equal(o, primera)
})

test('material: sin ningún cambio, las capas son las mismas (el mismo objeto): los cuadros no cambian', () => {
  for (const ed of [{}, null, { material: {} }, { capas: {} }, { material: [] }, { material: 'x' }]) {
    const r = conMaterial(DATOS, ed)
    assert.equal(r.clips, DATOS.clips)
    assert.equal(r.videos, DATOS.videos)
  }
  // Un video de antes, sin `huecos`, tampoco cambia aunque la edición traiga algo.
  const viejo = { ...DATOS, huecos: undefined }
  assert.equal(conMaterial(viejo, { material: { [FOTO]: foto() } }).clips, DATOS.clips)
})

test('material: una foto cambiada va en su <img>, con su encuadre y sin perder el movimiento ni el estilo', () => {
  const r = conMaterial(DATOS, { material: { [FOTO]: foto({ x: 1, y: 0, zoom: 2 }) } })
  assert.equal(
    r.clips[0].html,
    `<div class="pub-fill"><img id="img1" data-hueco="${FOTO}" src="${SRC_FOTO}" style="left:-8%;transform-origin:30% 40%;` +
      'object-fit:cover;object-position:100% 0%;object-view-box:inset(0% 0% 50% 50%)"></div>'
  )
  assert.deepEqual([r.clips[0].f0, r.clips[0].f1], [0, 30])
  assert.equal(r.clips[1], DATOS.clips[1])
  assert.equal(r.videos, DATOS.videos)
})

test('material: un clip cambiado va a velocidad normal, desde su segundo, y sigue de una toma a la otra', () => {
  const r = conMaterial(DATOS, { material: { [CLIP]: clip() } })
  assert.equal(r.clips, DATOS.clips)
  assert.deepEqual(
    r.videos.map((v) => [v.src, v.desde, v.velocidad, v.foto]),
    [
      [SRC_CLIP, 60, 1, undefined],
      [SRC_CLIP, 90, 1, undefined]
    ]
  )
  assert.deepEqual(r.videos[0].encuadre, encuadre(0.5, 0.5, 1))
})

test('material: un comienzo pasado del final se queda en el último cuadro del clip', () => {
  const r = conMaterial(DATOS, { material: { [CLIP]: clip({ desde: 99, dura: 3 }) } })
  assert.deepEqual(
    r.videos.map((v) => v.desde),
    [89, 89]
  )
})

test('material: en el hueco de un clip vale una foto; en el de una foto, un clip no', () => {
  const r = conMaterial(DATOS, { material: { [CLIP]: foto(), [FOTO]: clip() } })
  assert.equal(r.clips, DATOS.clips)
  assert.deepEqual(
    r.videos.map((v) => [v.src, v.foto]),
    [
      [SRC_FOTO, true],
      [SRC_FOTO, true]
    ]
  )
})

test('material: lo que no es una copia del usuario, o está mal formado, se ignora y no rompe el render', () => {
  for (const malo of [
    null,
    [],
    'x',
    foto({ src: '../fuera.jpg' }),
    foto({ src: 'https://x.y/a.jpg' }),
    foto({ src: 'tuyo/otra.jpg' }),
    foto({ src: SRC_CLIP }),
    foto({ src: `${SRC_FOTO}" onerror="x` }),
    foto({ tipo: 'otra' })
  ])
    assert.equal(conMaterial(DATOS, { material: { [FOTO]: malo } }).clips, DATOS.clips, JSON.stringify(malo))
  // Unos números rotos valen lo de siempre: al centro y sin acercar.
  const r = conMaterial(DATOS, { material: { [FOTO]: foto({ x: 'a', y: null, zoom: -3 }) } })
  assert.match(r.clips[0].html, /object-position:50% 50%;object-view-box:inset\(0% 0% 0% 0%\)/)
  assert.deepEqual(encuadre(7, -2, 99), encuadre(1, 0, 3))
})

test('material: si el agente mueve la única escena de una foto, el cambio va con ella', () => {
  const movida = { ...DATOS, huecos: { 'aaaaaaaa-999999': { tipo: 'foto' } } }
  assert.deepEqual(Object.keys(cambiosDe(movida.huecos, { material: { [FOTO]: foto({ unico: true }) } })), [
    'aaaaaaaa-999999'
  ])
  // El agente puso otra foto: vale la suya, y lo del usuario no cae en ella.
  assert.deepEqual(
    cambiosDe({ 'cccccccc-111111': { tipo: 'foto' } }, { material: { [FOTO]: foto({ unico: true }) } }),
    {}
  )
})

test('material: la misma foto en dos momentos: el cambio de uno no salta nunca al otro', () => {
  const a = 'aaaaaaaa-111111'
  const b = 'aaaaaaaa-222222'
  const material = { [b]: foto() }
  // Se añade otro uso antes: sigue en el suyo.
  assert.deepEqual(Object.keys(cambiosDe({ 'aaaaaaaa-000000': {}, [a]: {}, [b]: {} }, { material })), [b])
  // Se quita su escena: no pasa a la que queda.
  assert.deepEqual(cambiosDe({ [a]: {} }, { material }), {})
  // Era la única y ahora hay dos, ninguna en su momento: no se sabe cuál es.
  assert.deepEqual(
    cambiosDe({ 'aaaaaaaa-333333': {}, 'aaaaaaaa-444444': {} }, { material: { [b]: foto({ unico: true }) } }),
    {}
  )
})

test('material: el servidor lee los mismos cambios que la plantilla', () => {
  const casos: [Record<string, object>, Record<string, unknown>][] = [
    [DATOS.huecos, { [FOTO]: foto({ zoom: 9 }), [CLIP]: clip() }],
    [DATOS.huecos, { [FOTO]: clip(), [CLIP]: foto({ x: 'a' }) }],
    [{ 'aaaaaaaa-9': { tipo: 'foto' } }, { [FOTO]: foto({ unico: true }) }],
    [{ 'aaaaaaaa-9': { tipo: 'foto' }, 'aaaaaaaa-8': { tipo: 'foto' } }, { [FOTO]: foto({ unico: true }) }],
    [DATOS.huecos, { [FOTO]: foto({ src: 'x' }) }]
  ]
  for (const [huecos, material] of casos)
    assert.deepEqual(
      Object.keys(materialVigente(huecos as never, material)),
      Object.keys(cambiosDe(huecos, { material })),
      JSON.stringify(material)
    )
  assert.deepEqual(normalizarMaterial(foto({ x: 2, zoom: 0.2, de: 'mas' })), foto({ x: 1, zoom: 1 }))
})

test('material: en el monitor, un archivo que ya no está deja ver el del estilo', async () => {
  const material = { [FOTO]: foto(), [CLIP]: clip() }
  const pedidas: string[] = []
  const ed = await sinPerdidos({ material, capas: { c2: {} } }, async (src: string) => {
    pedidas.push(src)
    return src === SRC_CLIP
  })
  assert.deepEqual(ed, { material: { [CLIP]: clip() }, capas: { c2: {} } })
  assert.deepEqual(pedidas.sort(), [SRC_FOTO, SRC_CLIP].sort())
  const nada = { capas: {} }
  assert.equal(await sinPerdidos(nada, async () => assert.fail('sin material no se pregunta nada')), nada)
})
