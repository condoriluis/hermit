import test from 'node:test'
import assert from 'node:assert/strict'
import {
  type AccionEditorClips,
  claveSnapshot,
  crearGuardado,
  editorClipsReducer,
  type EstadoEditorClips,
  estadoInicialEditor,
  snapTiempo,
  type SnapshotEdicion
} from './editor-clips.ts'
import { ajusteBase } from './recortes.ts'

function snapBase(desde = 0): SnapshotEdicion {
  return {
    ajustes: { 'esc-01': { ...ajusteBase(), desde } },
    orden: ['esc-01'],
    audios: []
  }
}

test('editorClipsReducer unifica undo/redo para clips, orden y audios', () => {
  let st = editorClipsReducer(estadoInicialEditor(), {
    type: 'INIT',
    proyecto: '/tmp/p1',
    snapshot: snapBase(0)
  })
  assert.equal(st.undo.length, 0)
  assert.equal(st.redo.length, 0)

  // Mutación de audio entra en el mismo historial de undo/redo
  st = editorClipsReducer(st, {
    type: 'MUTAR',
    fn: (p) => ({
      ...p,
      audios: [
        {
          id: 'a1',
          nombre: 'Audio 1',
          src: 'clips/esc-01.mp4',
          inicio: 0,
          fin: 3,
          en: 0,
          volumen: 1,
          silencio: false,
          fadeIn: 0,
          fadeOut: 0,
          origenClip: 'esc-01'
        }
      ]
    })
  })
  assert.equal(st.undo.length, 1)
  assert.equal(st.present.audios.length, 1)

  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.equal(st.present.audios.length, 0)
  assert.equal(st.redo.length, 1)

  st = editorClipsReducer(st, { type: 'REDO' })
  assert.equal(st.present.audios.length, 1)
  assert.equal(st.redo.length, 0)
})

test('editorClipsReducer agrupa todo un arrastre en un solo punto de deshacer', () => {
  let st = editorClipsReducer(estadoInicialEditor(), {
    type: 'INIT',
    proyecto: '/tmp/p1',
    snapshot: snapBase(0)
  })
  st = editorClipsReducer(st, { type: 'ARRASTRE_INICIO' })
  st = editorClipsReducer(st, {
    type: 'ARRASTRE_MOVER',
    fn: () => snapBase(0.5)
  })
  st = editorClipsReducer(st, {
    type: 'ARRASTRE_MOVER',
    fn: () => snapBase(1.2)
  })
  assert.equal(st.undo.length, 0)
  st = editorClipsReducer(st, { type: 'ARRASTRE_FIN' })
  assert.equal(st.undo.length, 1)
  assert.equal(st.present.ajustes['esc-01'].desde, 1.2)

  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.equal(st.present.ajustes['esc-01'].desde, 0)
})

test('editorClipsReducer mantiene selección única y clara', () => {
  let st = estadoInicialEditor()
  st = editorClipsReducer(st, { type: 'SELECCIONAR', seleccion: { tipo: 'audio', id: 'a1' } })
  assert.deepEqual(st.seleccion, { tipo: 'audio', id: 'a1' })
  st = editorClipsReducer(st, { type: 'MARCAR', t: 2.5, clipId: 'esc-01' })
  assert.equal(st.marca, 2.5)
  assert.deepEqual(st.seleccion, { tipo: 'clip', id: 'esc-01' })
  st = editorClipsReducer(st, { type: 'MARCAR' })
  assert.equal(st.marca, undefined)
})

test('claveSnapshot ignora el orden de claves de ajustes y detecta cambios reales', () => {
  const a: SnapshotEdicion = {
    ajustes: {
      'esc-02': { ...ajusteBase(), desde: 1 },
      'esc-01': { ...ajusteBase(), desde: 0.5 }
    },
    orden: [],
    audios: []
  }
  const b: SnapshotEdicion = {
    ajustes: {
      'esc-01': { ...ajusteBase(), desde: 0.5 },
      'esc-02': { ...ajusteBase(), desde: 1 }
    },
    orden: [],
    audios: []
  }
  assert.equal(claveSnapshot(a), claveSnapshot(b))
})

test('snapTiempo ajusta a playhead/bordes o a rejilla adaptativa según zoom', () => {
  // Cerca de un borde de clip (3.0) a zoom medio (porSeg = 40 -> umbral = 7/40 = 0.175s)
  const r1 = snapTiempo(3.11, { activo: true, puntos: [3.0, 5.2], porSeg: 40, max: 10 })
  assert.equal(r1.snapped, true)
  assert.equal(r1.t, 3.0)
  assert.equal(r1.tipo, 'marca')

  // Cerca de segundo entero cuando no hay marca dentro del umbral
  const r2 = snapTiempo(4.04, { activo: true, puntos: [1.5], porSeg: 80, max: 10 })
  assert.equal(r2.snapped, true)
  assert.equal(r2.t, 4)
  assert.equal(r2.tipo, 'rejilla')

  // A zoom muy alto (porSeg = 300), ajusta a frame de 30fps (1/30)
  const frame10 = 10 / 30
  const r3 = snapTiempo(frame10 + 0.005, { activo: true, puntos: [], porSeg: 300, fps: 30, max: 10 })
  assert.equal(r3.snapped, true)
  assert.equal(r3.tipo, 'rejilla')

  // Desactivado no modifica
  const r4 = snapTiempo(3.11, { activo: false, puntos: [3.0], porSeg: 40, max: 10 })
  assert.equal(r4.snapped, false)
  assert.equal(r4.t, 3.11)
})

test('deshacer cubre las líneas de voz en el mismo orden que las ediciones de la línea de tiempo', () => {
  const voces = (texto: string) => ({
    personajes: { Ana: 'voz-a' },
    escenas: { 'esc-01': [{ quien: 'Ana', texto }] }
  })
  let st = editorClipsReducer(estadoInicialEditor(), {
    type: 'INIT',
    proyecto: '/tmp/p1',
    snapshot: { ...snapBase(0), voces: voces('Hola.') }
  })
  const pasos: ((p: SnapshotEdicion) => SnapshotEdicion)[] = [
    (p) => ({ ...p, voces: voces('Hola, Beto.') }),
    (p) => ({ ...p, ajustes: { 'esc-01': { ...p.ajustes['esc-01'], desde: 1 } } }),
    (p) => ({ ...p, voces: voces('Adiós.') })
  ]
  for (const fn of pasos) st = editorClipsReducer(st, { type: 'MUTAR', fn })
  // La voz cuenta como un cambio: el guardado lo ve.
  assert.notEqual(claveSnapshot(st.present), claveSnapshot({ ...st.present, voces: voces('Hola.') }))
  const ver = () => [st.present.voces?.escenas['esc-01'][0].texto, st.present.ajustes['esc-01'].desde]
  assert.deepEqual(ver(), ['Adiós.', 1])
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.deepEqual(ver(), ['Hola, Beto.', 1])
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.deepEqual(ver(), ['Hola, Beto.', 0])
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.deepEqual(ver(), ['Hola.', 0])
  st = editorClipsReducer(st, { type: 'REDO' })
  assert.deepEqual(ver(), ['Hola, Beto.', 0])
  // Una línea elegida es una selección más.
  st = editorClipsReducer(st, { type: 'SELECCIONAR', seleccion: { tipo: 'voz', clip: 'esc-01', indice: 0 } })
  assert.deepEqual(st.seleccion, { tipo: 'voz', clip: 'esc-01', indice: 0 })
})

test('deshacer cubre las imágenes encima, y sin ninguna la foto es la de antes', () => {
  const im = { id: 'img-1', src: 'imagenes/logo.png', desde: 0, hasta: 2, x: 0.5, y: 0.5, ancho: 0.5 }
  assert.equal(claveSnapshot({ ...snapBase(), imagenes: [] }), claveSnapshot(snapBase()))
  let st = editorClipsReducer(estadoInicialEditor(), { type: 'INIT', proyecto: '/tmp/p1', snapshot: snapBase() })
  st = editorClipsReducer(st, { type: 'MUTAR', fn: (p) => ({ ...p, imagenes: [im] }) })
  st = editorClipsReducer(st, { type: 'MUTAR', fn: (p) => ({ ...p, imagenes: [{ ...im, x: 0.2 }] }) })
  assert.equal(st.undo.length, 2)
  assert.notEqual(claveSnapshot(st.present), st.savedKey)
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.deepEqual(st.present.imagenes, [im])
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.equal(st.present.imagenes, undefined)
  assert.equal(claveSnapshot(st.present), st.savedKey)
  st = editorClipsReducer(st, { type: 'REDO' })
  assert.deepEqual(st.present.imagenes, [im])
})

/** Un guardado de prueba: cada escritura espera a `acabar`, y `escrito` son los `desde` que llegaron al archivo. */
function guardadoLento() {
  const escrito: number[] = []
  const pendientes: ((bien: boolean) => void)[] = []
  return {
    escrito,
    guardar: (s: SnapshotEdicion) => {
      escrito.push(s.ajustes['esc-01'].desde)
      return new Promise<boolean>((listo) => pendientes.push(listo))
    },
    acabar: async (bien = true) => {
      pendientes.shift()?.(bien)
      await new Promise((listo) => setTimeout(listo))
    }
  }
}

test('crearGuardado: quien espera un guardado en camino espera también a lo editado mientras tanto', async () => {
  const guardado = crearGuardado()
  const disco = guardadoLento()
  let edicion: SnapshotEdicion | null = snapBase(1)
  const ver = () => edicion
  const automatico = guardado.todo(ver, disco.guardar)
  // El cambio de video llega con el autoguardado en camino, y la persona edita antes de que acabe.
  let listo = false
  const cambio = guardado.todo(ver, disco.guardar).then((bien) => {
    listo = true
    return bien
  })
  edicion = snapBase(2)
  await disco.acabar()
  assert.equal(listo, false, 'aún falta la segunda edición')
  assert.deepEqual(disco.escrito, [1, 2], 'cada una se escribe una vez')
  await disco.acabar()
  assert.deepEqual(await Promise.all([automatico, cambio]), [true, true])
  assert.equal(guardado.ocupado(), false)
})

test('crearGuardado: no escribe lo de otro proyecto, y un fallo se cuenta', async () => {
  const guardado = crearGuardado()
  const disco = guardadoLento()
  let edicion: SnapshotEdicion | null = snapBase(1)
  const uno = guardado.todo(() => edicion, disco.guardar)
  edicion = null
  await disco.acabar()
  assert.equal(await uno, true)
  assert.deepEqual(disco.escrito, [1])
  edicion = snapBase(3)
  const dos = guardado.todo(() => edicion, disco.guardar)
  await disco.acabar(false)
  assert.equal(await dos, false)
  assert.equal(guardado.ocupado(), false)
})

const abierto = (snapshot = snapBase(0)) =>
  editorClipsReducer(estadoInicialEditor(), { type: 'INIT', proyecto: '/tmp/p1', snapshot })
const aplicar = (st: EstadoEditorClips, ...acciones: AccionEditorClips[]) => acciones.reduce(editorClipsReducer, st)
const velocidad = (v: number): AccionEditorClips => ({
  type: 'MUTAR',
  fn: (p) => ({ ...p, ajustes: { ...p.ajustes, 'esc-01': { ...p.ajustes['esc-01'], velocidad: v } } })
})
const conTexto = (texto: string, id = 't1'): AccionEditorClips => ({
  type: 'MUTAR',
  fn: (p) => ({
    ...p,
    textos: [...(p.textos ?? []).filter((x) => x.id !== id), { id, texto, desde: 0, hasta: 2 }]
  })
})
/** Las letras de `texto`, una a una, como llegan de un campo que se sigue escribiendo con la misma `racha`. */
const escribir = (texto: string, racha: string, id?: string): AccionEditorClips[] =>
  [...texto].flatMap((_, i) => [{ type: 'RACHA', racha } as const, conTexto(texto.slice(0, i + 1), id)])

test('80 pasos de un deslizador son un deshacer, y lo de antes sigue en el historial', () => {
  const antes = aplicar(abierto(), { type: 'MUTAR', fn: () => snapBase(0.5) }, { type: 'MUTAR', fn: () => snapBase(1) })
  const original = antes.present
  const pasos = Array.from({ length: 80 }, (_, i) => velocidad(1 + (i + 1) / 40))
  const medio = aplicar(antes, { type: 'ARRASTRE_INICIO' }, ...pasos)
  assert.equal(medio.undo.length, 2, 'durante el gesto no entra ningún paso')
  const fin = aplicar(medio, { type: 'ARRASTRE_FIN' })
  assert.equal(fin.present.ajustes['esc-01'].velocidad, 3)
  assert.equal(fin.undo.length, 3)

  const deshecho = aplicar(fin, { type: 'UNDO' })
  assert.equal(deshecho.present, original)
  assert.equal(aplicar(deshecho, { type: 'REDO' }).present, fin.present)
  const todo = aplicar(deshecho, { type: 'UNDO' }, { type: 'UNDO' })
  assert.equal(todo.present.ajustes['esc-01'].desde, 0)
  assert.equal(todo.undo.length, 0)
})

test('un deslizador que vuelve a donde estaba no deja paso ni borra lo que se podía rehacer', () => {
  const antes = aplicar(abierto(), velocidad(1), velocidad(2), { type: 'UNDO' })
  const fin = aplicar(antes, { type: 'ARRASTRE_INICIO' }, velocidad(3), velocidad(1), { type: 'ARRASTRE_FIN' })
  assert.equal(fin.undo.length, 1)
  assert.equal(fin.redo.length, 1)
})

test('diez letras seguidas en un campo son un deshacer, sin dejar un arrastre abierto', () => {
  const antes = aplicar(abierto(), velocidad(2))
  const st = aplicar(antes, ...escribir('diez letra', 'a'))
  assert.equal(st.dragBase, null, 'el guardado automático no espera')
  assert.equal(st.undo.length, 2)
  const deshecho = aplicar(st, { type: 'UNDO' })
  assert.equal(deshecho.present, antes.present)
  assert.equal(aplicar(deshecho, { type: 'REDO' }).present, st.present)
  // Se guarda a media palabra: sigue siendo el mismo paso.
  const guardado = aplicar(antes, ...escribir('diez', 'a'), { type: 'MARCAR_GUARDADO' }, ...escribir('diez letra', 'a'))
  assert.equal(guardado.undo.length, 2)
})

test('dos campos escritos seguidos, o el mismo tras una pausa, son dos pasos', () => {
  const st = aplicar(abierto(), ...escribir('uno', 'a', 't1'), ...escribir('dos', 'b', 't2'))
  assert.equal(st.undo.length, 2)
  assert.deepEqual(
    aplicar(st, { type: 'UNDO' }).present.textos?.map((t) => t.texto),
    ['uno']
  )
})

test('otra edición cierra lo que se escribía: ni la suya entra en ese paso, ni lo que se escribe después', () => {
  const otras: Record<string, AccionEditorClips[]> = {
    'un cambio sin racha': [velocidad(2)],
    'un arrastre': [{ type: 'ARRASTRE_INICIO' }, velocidad(2), { type: 'ARRASTRE_FIN' }]
  }
  for (const [nombre, otra] of Object.entries(otras)) {
    const st = aplicar(abierto(), ...escribir('uno', 'a'), ...otra, ...escribir('dos', 'a'))
    assert.equal(st.undo.length, 3, nombre)
  }
  // Elegir otra cosa también, con un clic en la línea (`MARCAR`) o sin él: su campo puede ser el mismo de la página.
  const elegir: AccionEditorClips[] = [
    { type: 'SELECCIONAR', seleccion: { tipo: 'texto', id: 't2' } },
    { type: 'MARCAR', t: 1, clipId: 'esc-02' }
  ]
  for (const otra of elegir)
    assert.equal(aplicar(abierto(), ...escribir('uno', 'a'), otra, ...escribir('dos', 'a')).undo.length, 2, otra.type)
})

test('un campo que no cambió nada no le presta su racha al cambio siguiente', () => {
  const st = aplicar(abierto(), ...escribir('uno', 'a'), { type: 'RACHA', racha: 'a' }, conTexto('uno'), velocidad(2))
  assert.equal(st.undo.length, 2)
  const soltada = aplicar(st, ...escribir('dos', 'b'), { type: 'RACHA', racha: 'b' }, { type: 'RACHA' }, velocidad(3))
  assert.equal(soltada.undo.length, 4)
})

test('deshacer a mitad de lo que se escribe no junta lo que sigue con un paso que ya no está', () => {
  const st = aplicar(abierto(), velocidad(2), ...escribir('uno', 'a'), { type: 'UNDO' }, ...escribir('dos', 'a'))
  assert.equal(st.undo.length, 2)
  assert.equal(aplicar(st, { type: 'UNDO' }).present.ajustes['esc-01'].velocidad, 2)
})

test('escribir y borrar lo escrito no deja un paso que no deshace nada', () => {
  const antes = aplicar(abierto(), conTexto('a'))
  const st = aplicar(antes, { type: 'RACHA', racha: 'r' }, conTexto('ab'), { type: 'RACHA', racha: 'r' }, conTexto('a'))
  assert.equal(st.undo.length, 1)
  const sigue = aplicar(st, { type: 'RACHA', racha: 'r' }, conTexto('ac'))
  assert.equal(sigue.undo.length, 2)
  assert.equal(aplicar(sigue, { type: 'UNDO' }).present.textos?.[0].texto, 'a')
})
