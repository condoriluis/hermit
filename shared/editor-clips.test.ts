import test from 'node:test'
import assert from 'node:assert/strict'
import {
  claveSnapshot,
  editorClipsReducer,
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
