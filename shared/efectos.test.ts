import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { claveSnapshot, editorClipsReducer, estadoInicialEditor } from './editor-clips.ts'
import {
  colorDeEfecto,
  DURACION_EFECTO,
  type EfectoEncima,
  mascaraDeEfecto,
  normalizarEfectos,
  PARAMS_EFECTO,
  ritmoDeEfecto,
  TIPOS_EFECTO,
  TOPE_EFECTOS
} from './efectos.ts'
import {
  type ClipRecorte,
  enOrdenDeDibujo,
  largoDelProyecto,
  type RecortesDoc,
  serializarRecortes
} from './recortes.ts'
import { type AccionTimeline, aplicarAccionTimeline, TIPOS_ACCION } from './recortes-acciones.ts'

test('los efectos se guardan en su rango, sin lo de por defecto, y lo que no vale se cae', () => {
  const buenos: EfectoEncima[] = [
    { id: 'ef-1', tipo: 'vineta', desde: 0, hasta: 5, params: { intensidad: 0.7, respira: true } },
    { id: 'ef-2', tipo: 'cine', desde: 1.25, hasta: 3, params: { alto: 0.2, color: '#102030' }, fila: 2 },
    { id: 'ef-3', tipo: 'estelas', desde: 2, hasta: 2.3 },
    { id: 'ef-4', tipo: 'barrido', desde: 4, hasta: 4.33 }
  ]
  assert.deepEqual(normalizarEfectos(buenos), buenos)
  assert.deepEqual(normalizarEfectos({ efectos: buenos }), buenos)
  assert.deepEqual(
    normalizarEfectos([
      // Los valores por defecto no se guardan, ni un ajuste de otro efecto, ni uno que no vale.
      { id: 'a', tipo: 'vineta', params: { intensidad: 0.42, respira: false, color: '#ffffff' }, fila: 0 },
      { id: 'b', tipo: 'cine', desde: -3, hasta: -2, params: { alto: 0.9, color: 'red' }, fila: 99 },
      { id: 'c', tipo: 'barrido', desde: 1.006, params: { color: '#FFD23F' } },
      { id: 'a', tipo: 'cine', desde: 0, hasta: 1 },
      { id: 'con espacio', tipo: 'cine' },
      { id: 'd', tipo: 'toString' },
      null
    ]),
    [
      { id: 'a', tipo: 'vineta', desde: 0, hasta: DURACION_EFECTO.vineta },
      { id: 'b', tipo: 'cine', desde: 0, hasta: 0.1, fila: 23 },
      { id: 'c', tipo: 'barrido', desde: 1.01, hasta: 1.34, params: { color: '#ffd23f' } }
    ]
  )
  for (const nada of [undefined, null, {}, { efectos: 'x' }]) assert.deepEqual(normalizarEfectos(nada), [])
  const muchos = Array.from({ length: TOPE_EFECTOS + 5 }, (_, i) => ({ id: `e${i}`, tipo: 'cine' }))
  assert.equal(normalizarEfectos(muchos).length, TOPE_EFECTOS)
  assert.deepEqual(
    enOrdenDeDibujo(buenos).map((e) => e.id),
    ['ef-1', 'ef-3', 'ef-4', 'ef-2']
  )
})

test('un proyecto sin efectos se guarda como antes, uno no alarga el video y deshacer lo cuenta', () => {
  const efectos: EfectoEncima[] = [{ id: 'ef-1', tipo: 'cine', desde: 0, hasta: 9 }]
  assert.equal('efectos' in serializarRecortes({}, undefined, [], [], { efectos: [] }), false)
  assert.deepEqual(serializarRecortes({}, undefined, [], [], { efectos }).efectos, efectos)
  const textos = [{ id: 't', texto: 'x', desde: 0, hasta: 2 }]
  assert.equal(largoDelProyecto(0, { textos, efectos } as RecortesDoc), 2)

  const vacio = { ajustes: {}, orden: [], audios: [] }
  assert.equal(claveSnapshot({ ...vacio, efectos: [] }), claveSnapshot(vacio))
  assert.notEqual(claveSnapshot({ ...vacio, efectos }), claveSnapshot(vacio))
  let st = editorClipsReducer(estadoInicialEditor(), { type: 'INIT', proyecto: '/tmp/p', snapshot: vacio })
  st = editorClipsReducer(st, { type: 'MUTAR', fn: (p) => ({ ...p, efectos }) })
  assert.deepEqual(st.present.efectos, efectos)
  assert.equal(editorClipsReducer(st, { type: 'UNDO' }).present.efectos, undefined)
})

test('el agente pone, cambia, mueve, recorta y quita un efecto, y lo que no vale se niega con lo que vale', () => {
  const clipsBase: ClipRecorte[] = [{ nombre: 'esc-01', ruta: 'clips/esc-01.mp4', duracion: 4 } as ClipRecorte]
  let doc: RecortesDoc = { version: 2, clips: {} }
  const hace = (accion: object) => {
    const r = aplicarAccionTimeline({ clipsBase, doc }, accion as AccionTimeline)
    doc = r.doc
    return r
  }
  const falla = (accion: object, dice: RegExp) => assert.throws(() => hace(accion), dice)
  for (const t of ['addEffect', 'setEffect']) assert.ok(TIPOS_ACCION.has(t), t)

  assert.equal(hace({ tipo: 'addEffect', efecto: 'vineta' }).id, 'ef-1')
  assert.equal(
    hace({ tipo: 'addEffect', efecto: 'cine', desde: 1, hasta: 3, params: { alto: 0.2 }, fila: 1 }).id,
    'ef-2'
  )
  assert.deepEqual(doc.efectos, [
    { id: 'ef-1', tipo: 'vineta', desde: 0, hasta: 5 },
    { id: 'ef-2', tipo: 'cine', desde: 1, hasta: 3, params: { alto: 0.2 }, fila: 1 }
  ])
  // Otra acción no los pierde.
  hace({ tipo: 'trim', clipId: 'esc-01', hasta: 3 })
  assert.equal(doc.efectos?.length, 2)

  assert.equal(hace({ tipo: 'setEffect', efectoId: 'ef-2', params: { color: '#ff0000' }, fila: 0 }).cambiado, true)
  assert.equal(hace({ tipo: 'setEffect', efectoId: 'ef-2', params: { color: '#ff0000' } }).cambiado, false)
  hace({ tipo: 'move', efectoId: 'ef-2', desde: 4 })
  assert.deepEqual(doc.efectos?.[1], {
    id: 'ef-2',
    tipo: 'cine',
    desde: 4,
    hasta: 6,
    params: { alto: 0.2, color: '#ff0000' }
  })
  hace({ tipo: 'trim', efectoId: 'ef-2', hasta: 5 })
  assert.deepEqual([doc.efectos?.[1].desde, doc.efectos?.[1].hasta], [4, 5])

  falla({ tipo: 'addEffect', efecto: 'grano' }, /No hay un efecto «grano».*vineta, cine, estelas, barrido/)
  falla({ tipo: 'addEffect', efecto: 'cine', desde: 2, hasta: 1 }, /El efecto no puede ir de 2 a 1 s.*0\.1 s/)
  falla({ tipo: 'addEffect', efecto: 'cine', desde: '2' }, /El efecto no puede ir/)
  falla({ tipo: 'addEffect', efecto: 'vineta', params: { respira: 'sí' } }, /`respira` de «vineta».*true o false/)
  falla(
    { tipo: 'setEffect', efectoId: 'ef-2', params: { alto: 0.9 } },
    /`alto` de «cine» no vale 0.9: va de 0.01 a 0.5/
  )
  falla({ tipo: 'setEffect', efectoId: 'ef-2', params: { color: 'rojo' } }, /#rrggbb/)
  falla(
    { tipo: 'setEffect', efectoId: 'ef-2', params: { intensidad: 1 } },
    /«cine» no lleva `intensidad`: lleva alto, color/
  )
  falla({ tipo: 'setEffect', efectoId: 'ef-2', params: [1] }, /`params` son los ajustes de «cine»/)
  falla({ tipo: 'setEffect', efectoId: 'ef-2', fila: 1.5 }, /entero de 0 a 23/)
  falla({ tipo: 'setEffect', efectoId: 'ef-2' }, /falta alguno/)
  falla({ tipo: 'setEffect', efectoId: 'ef-9', params: {} }, /No existe el efecto «ef-9»/)
  falla({ tipo: 'move', efectoId: 'ef-2' }, /necesita `desde`/)
  falla({ tipo: 'move', efectoId: 'ef-2', desde: 1, hasta: 2 }, /`trim`/)
  falla({ tipo: 'trim', efectoId: 'ef-2' }, /Falta `desde` o `hasta`/)
  assert.equal(doc.efectos?.length, 2)

  hace({ tipo: 'delete', efectoId: 'ef-1' })
  hace({ tipo: 'delete', efectoId: 'ef-2' })
  assert.equal('efectos' in doc, false)
})

test('cada efecto dibuja lo suyo: dónde tapa, cuánto y cuándo', () => {
  const [W, H] = [108, 192]
  const de = (tipo: (typeof TIPOS_EFECTO)[number], t: number, dur: number, params = {}) => {
    const m = mascaraDeEfecto(tipo, params, t, dur, W, H)
    return (x: number, y: number) => m[Math.min(H - 1, Math.floor(y * H)) * W + Math.min(W - 1, Math.floor(x * W))]
  }
  // La viñeta: nada en el centro, más en las esquinas, y late si respira.
  const v = de('vineta', 0, 5, { intensidad: 1 })
  assert.equal(v(0.5, 0.5), 0)
  assert.ok(v(0, 1) > v(0.2, 1) && v(0, 1) > 80)
  const late = (t: number) => de('vineta', t, 9, { intensidad: 1, respira: true })(0, 1)
  assert.ok(Math.abs(late(0.75) - v(0, 1)) <= 1 && late(2.25) < late(0.75) * 0.75)
  assert.equal(late(0.75), late(3.75))
  // Las barras: nada al empezar, enteras al medio segundo y ahí se quedan.
  const barra = (t: number, y: number) => de('cine', t, 5, { alto: 0.25 })(0.5, y)
  assert.equal(barra(0, 0), 0)
  for (const t of [0.5, 4])
    assert.deepEqual([barra(t, 0.24), barra(t, 0.26), barra(t, 0.74), barra(t, 0.76)], [255, 0, 0, 255])
  assert.deepEqual([barra(0.1, 0.05), barra(0.1, 0.24)], [255, 0])
  // Los de corte, nada al empezar y casi nada al acabar.
  for (const tipo of ['estelas', 'barrido'] as const) {
    const suma = (t: number) => mascaraDeEfecto(tipo, {}, t, 0.3, W, H).reduce((s, x) => s + x, 0)
    assert.equal(suma(0), 0, tipo)
    assert.ok(suma(0.15) > 10 * suma(0.2999), tipo)
  }
  assert.ok(de('estelas', 0.15, 0.3)(0.5, 0.5) > 190)
  const mayor = (t: number) => {
    const m = de('barrido', t, 0.33)
    const fila = Array.from({ length: W }, (_, i) => m((i + 0.5) / W, 0.5))
    return fila.indexOf(Math.max(...fila)) / W
  }
  assert.ok(mayor(0.14) < mayor(0.17) && mayor(0.17) < mayor(0.19), 'cruza de izquierda a derecha')
  assert.equal(colorDeEfecto('estelas'), '#ffffff')
  assert.equal(colorDeEfecto('cine', { color: '#123456' }), '#123456')
})

test('el ritmo de un efecto dice de verdad desde cuándo se repite, y la máscara no depende de lo que se pidió antes', () => {
  const [W, H] = [90, 160]
  for (const [tipo, params] of [
    ['vineta', {}],
    ['vineta', { respira: true }],
    ['cine', {}]
  ] as const) {
    const { cambia, repite } = ritmoDeEfecto(tipo, params)
    const en = (t: number) => Buffer.from(mascaraDeEfecto(tipo, params, t, 60, W, H))
    for (const t of [0, 0.4, 7.3]) assert.deepEqual(en(cambia + t), en(repite ? t : cambia), `${tipo} a ${t}`)
  }
  for (const tipo of TIPOS_EFECTO) {
    const antes = Buffer.from(mascaraDeEfecto(tipo, {}, 0.15, 0.3, W, H))
    mascaraDeEfecto(tipo, {}, 0.1, 0.4, H, W)
    const destino = new Uint8Array(W * H).fill(77)
    assert.deepEqual(Buffer.from(mascaraDeEfecto(tipo, {}, 0.15, 0.3, W, H, destino)), antes, tipo)
    assert.ok(Object.keys(PARAMS_EFECTO[tipo]).length > 0)
  }
})

test('las piezas del kit dibujan con la misma función, y la copia de su demo es la del kit', () => {
  const kit = join(import.meta.dirname, '../skills/video-base/fx')
  const piezas = {
    vineta: 'efectos/Viñeta',
    cine: 'efectos/Letterbox',
    estelas: 'cortes/ZoomCorte',
    barrido: 'cortes/BarridoCorte'
  }
  for (const [tipo, pieza] of Object.entries(piezas))
    assert.ok(readFileSync(join(kit, 'src', `${pieza}.tsx`), 'utf8').includes(`<Mascara tipo="${tipo}"`), pieza)
  const archivos = (dir: string) =>
    readdirSync(join(kit, dir), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name).slice(join(kit, dir).length))
      .sort()
  assert.deepEqual(archivos('prueba/src/fx'), archivos('src'))
  for (const f of archivos('src'))
    assert.equal(readFileSync(join(kit, 'prueba/src/fx', f), 'utf8'), readFileSync(join(kit, 'src', f), 'utf8'), f)
})
