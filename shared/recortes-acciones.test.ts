import test from 'node:test'
import assert from 'node:assert/strict'
import { aplicarAccionTimeline } from './recortes-acciones.ts'
import type { ClipRecorte, RecortesDoc } from './recortes.ts'

const clip = (nombre: string, duracion = 8): ClipRecorte => ({
  nombre,
  ruta: `clips/${nombre}.mp4`,
  duracion,
  desde: 0,
  hasta: 0,
  transicion: '',
  quita: [],
  cortes: [],
  volumen: 1,
  silencio: false,
  audioSeparado: false,
  fadeIn: 0,
  fadeOut: 0
})

test('F6: acciones tipadas del editor son válidas e idempotentes', () => {
  const clipsBase = [clip('esc-01', 8), clip('esc-02', 6), clip('esc-03', 5)]
  let doc: RecortesDoc = { version: 2, clips: {} }

  const run = (accion: Parameters<typeof aplicarAccionTimeline>[1]) => {
    const r = aplicarAccionTimeline({ clipsBase, doc }, accion)
    doc = r.doc
    return r
  }

  // split + idempotencia
  assert.equal(
    run({ tipo: 'split', clipId: 'esc-01', t: 3.5, transicion: 'dissolve', transicionDur: 0.6 }).cambiado,
    true
  )
  assert.equal(
    run({ tipo: 'split', clipId: 'esc-01', t: 3.5, transicion: 'dissolve', transicionDur: 0.6 }).cambiado,
    false
  )

  // trim
  assert.equal(run({ tipo: 'trim', clipId: 'esc-01', desde: 0.5, hasta: 7.5, quitar: [4.5, 5.0] }).cambiado, true)
  assert.equal(doc.clips['esc-01'].desde, 0.5)
  assert.equal(doc.clips['esc-01'].hasta, 7.5)
  assert.deepEqual(doc.clips['esc-01'].quita, [[4.5, 5]])

  // duplicate (virtual y freeze)
  assert.equal(run({ tipo: 'duplicate', clipId: 'esc-02', nuevoId: 'esc-02~dup1' }).cambiado, true)
  assert.equal(run({ tipo: 'duplicate', clipId: 'esc-02', nuevoId: 'esc-02~dup1' }).cambiado, false)

  // reorder + move
  assert.equal(run({ tipo: 'reorder', orden: ['esc-03', 'esc-01', 'esc-02', 'esc-02~dup1'] }).cambiado, true)
  assert.equal(run({ tipo: 'move', clipId: 'esc-03', indice: 1, audioOffset: 0.25 }).cambiado, true)
  assert.equal(doc.orden?.[1], 'esc-03')
  assert.equal(doc.clips['esc-03'].audioOffset, 0.25)

  // detachAudio + setVolume + setFade + move audio
  assert.equal(run({ tipo: 'detachAudio', clipId: 'esc-02', audioId: 'aud-sep-2' }).cambiado, true)
  assert.equal(run({ tipo: 'setVolume', audioId: 'aud-sep-2', volumen: 0.4, ducking: 0.5 }).cambiado, true)
  assert.equal(run({ tipo: 'setFade', audioId: 'aud-sep-2', fadeIn: 0.3, fadeOut: 0.5 }).cambiado, true)
  assert.equal(run({ tipo: 'move', audioId: 'aud-sep-2', en: 2.0 }).cambiado, true)
  assert.equal(doc.audios?.[0].en, 2)
  assert.equal(doc.audios?.[0].ducking, 0.5)

  // setTransition + setSpeed + addText + move text + setKeyframes + delete + render
  assert.throws(() => run({ tipo: 'setTransition', clipId: 'esc-01', transicion: 'zoomin' }))
  assert.equal(
    run({ tipo: 'setTransition', clipId: 'esc-01', transicion: 'fadeblack', transicionDur: 0.9 }).cambiado,
    true
  )
  assert.equal(doc.clips['esc-01'].transicion, 'fadeblack')
  assert.equal(doc.clips['esc-01'].transicionDur, 0.9)

  assert.equal(run({ tipo: 'setSpeed', clipId: 'esc-01', velocidad: 1.5, reversa: true }).cambiado, true)
  assert.equal(doc.clips['esc-01'].velocidad, 1.5)
  assert.equal(doc.clips['esc-01'].reversa, true)

  assert.equal(
    run({
      tipo: 'addText',
      id: 'txt-hook',
      texto: 'Hook viral',
      desde: 0,
      hasta: 2.5,
      plantilla: 'pill',
      animacion: 'pop'
    }).cambiado,
    true
  )
  assert.equal(run({ tipo: 'move', textoId: 'txt-hook', desde: 0.5, hasta: 3.0 }).cambiado, true)
  assert.equal(doc.textos?.[0].desde, 0.5)

  assert.equal(
    run({
      tipo: 'setKeyframes',
      clipId: 'esc-01',
      keyframes: [
        { t: 0, escala: 1 },
        { t: 2, escala: 1.3 }
      ]
    }).cambiado,
    true
  )
  assert.equal(doc.clips['esc-01'].keyframes?.length, 2)

  const ren = run({ tipo: 'render', formato: 'cuadrado', exportar: { resolucion: '1440p', fps: 60, bitrate: 'alta' } })
  assert.equal(ren.cambiado, true)
  assert.equal(ren.render?.formato, 'cuadrado')
  assert.equal(doc.exportar?.fps, 60)

  assert.equal(run({ tipo: 'delete', textoId: 'txt-hook' }).cambiado, true)
  assert.equal(run({ tipo: 'delete', clipId: 'esc-02~dup1' }).cambiado, true)
  assert.equal(doc.orden?.includes('esc-02~dup1'), false)
})

test('22.C2: addText acepta las animaciones nuevas y sus parámetros, con el mismo normalizador', () => {
  const r = aplicarAccionTimeline(
    { clipsBase: [clip('esc-01', 8)], doc: { version: 2, clips: {} } },
    {
      tipo: 'addText',
      id: 'txt-maquina',
      texto: 'Escribiendo',
      desde: 0,
      hasta: 2,
      animacion: 'maquina',
      anim: { letras: 12, cursor: true, dur: 'larga' as never }
    }
  )
  assert.equal(r.cambiado, true)
  assert.equal(r.doc.textos?.[0].animacion, 'maquina')
  assert.deepEqual(r.doc.textos?.[0].anim, { letras: 15, cursor: true })
})
