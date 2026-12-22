import test from 'node:test'
import assert from 'node:assert/strict'
import { aplicarAccionTimeline, enlazarAudioEnEdicion, separarAudioEnEdicion } from './recortes-acciones.ts'
import {
  type AjusteClip,
  type ClipRecorte,
  normalizarAudios,
  normalizarRecortes,
  type PistaAudio,
  type RecortesDoc,
  serializarRecortes
} from './recortes.ts'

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

/** Lo que guarda el Editor al separar o enlazar: su edición (`SnapshotEdicion`) pasa por el mismo helper que la
 *  acción y se guarda como `POST /api/recortes` (normalizar y `serializarRecortes`). */
function guardadoDelEditor(
  clipsBase: ClipRecorte[],
  doc: RecortesDoc,
  cambio: (ed: { ajustes: Record<string, AjusteClip>; audios: PistaAudio[]; orden: string[] }) => {
    ajustes: Record<string, AjusteClip>
    audios: PistaAudio[]
  }
) {
  const nombres = new Set(clipsBase.map((c) => c.nombre))
  const ed = {
    ajustes: normalizarRecortes(doc, nombres, Object.fromEntries(clipsBase.map((c) => [c.nombre, c.duracion]))),
    audios: normalizarAudios(doc),
    orden: doc.orden ?? []
  }
  const r = cambio(ed)
  return serializarRecortes(r.ajustes, nombres, r.audios, ed.orden)
}

/** Si `unir.py` deja sonar el audio enlazado de una pieza (`mudo_c`, `unir.py:1300`); en una escena TTS ese audio es
 *  la voz generada, y `audioSeparado` solo no la calla. */
const suenaEnExport = (r: Partial<AjusteClip>, tts: boolean) =>
  !(r.silencio || (r.audioSeparado && !tts) || (r.volumen ?? 1) <= 0.001)

test('detachAudio separa por tramo, en su salida y con el clip mudo (también con TTS), igual que el Editor', () => {
  // esc-02 va primero y es una escena TTS; esc-01 tiene un `quita` y un corte con transición: tres tramos que suenan.
  const clipsBase = [clip('esc-01', 8), clip('esc-02', 6)]
  const base: RecortesDoc = {
    version: 2,
    orden: ['esc-02', 'esc-01'],
    clips: {
      'esc-01': { quita: [[2, 3]], cortes: [{ t: 5, transicion: 'dissolve' }], volumen: 0.8, fadeIn: 0.2 }
    }
  }
  const ids = (nombre: string) => (k: number) => (k ? `sep-${nombre}-${k + 1}` : `sep-${nombre}`)

  const r = aplicarAccionTimeline({ clipsBase, doc: base }, { tipo: 'detachAudio', clipId: 'esc-01' })
  assert.equal(r.cambiado, true)
  // Las posiciones a mano: esc-02 dura 6 s; con una transición en el proyecto cada unión resta 0,02 s, y la
  // disolvencia del corte en 5 s solapa 0,4 s.
  assert.deepEqual(
    r.doc.audios?.map((a) => [a.id, a.inicio, a.fin, a.en, a.volumen, a.fadeIn, a.src, a.origenClip]),
    [
      ['sep-esc-01', 0, 2, 5.98, 0.8, 0.2, 'clips/esc-01.mp4', 'esc-01'],
      ['sep-esc-01-2', 3, 5, 7.98, 0.8, 0.2, 'clips/esc-01.mp4', 'esc-01'],
      ['sep-esc-01-3', 5, 8, 9.58, 0.8, 0.2, 'clips/esc-01.mp4', 'esc-01']
    ]
  )
  const aj = r.doc.clips['esc-01']
  assert.deepEqual([aj.audioSeparado, aj.silencio, aj.volumen], [true, true, 0])
  assert.equal(suenaEnExport(aj, false), false)
  // El Editor guarda el mismo `recortes.json`.
  assert.deepEqual(
    guardadoDelEditor(clipsBase, base, (ed) => separarAudioEnEdicion(clipsBase, ed, 'esc-01', ids('esc-01'))),
    r.doc
  )

  // Idempotente: separar otra vez no duplica.
  const r2 = aplicarAccionTimeline({ clipsBase, doc: r.doc }, { tipo: 'detachAudio', clipId: 'esc-01' })
  assert.equal(r2.cambiado, false)
  assert.equal(r2.doc.audios?.length, 3)

  // Escena TTS: tras separar, su voz enlazada ya no suena en el export (sin audio doble).
  const t = aplicarAccionTimeline({ clipsBase, doc: r.doc }, { tipo: 'detachAudio', clipId: 'esc-02' })
  assert.equal(suenaEnExport(t.doc.clips['esc-02'], true), false)
  assert.deepEqual(
    t.doc.audios?.filter((a) => a.origenClip === 'esc-02').map((a) => [a.inicio, a.fin, a.en]),
    [[0, 6, 0]]
  )
  assert.deepEqual(
    guardadoDelEditor(clipsBase, r.doc, (ed) => separarAudioEnEdicion(clipsBase, ed, 'esc-02', ids('esc-02'))),
    t.doc
  )

  // Enlazar de nuevo: quita todas sus pistas y el clip vuelve a sonar con su volumen, igual en el Editor.
  const e = aplicarAccionTimeline({ clipsBase, doc: t.doc }, { tipo: 'detachAudio', clipId: 'esc-01', separar: false })
  assert.equal(e.cambiado, true)
  assert.equal(
    e.doc.audios?.some((a) => a.origenClip === 'esc-01'),
    false
  )
  assert.deepEqual([e.doc.clips['esc-01'].audioSeparado, e.doc.clips['esc-01'].silencio], [false, false])
  assert.equal(e.doc.clips['esc-01'].volumen, 1)
  assert.equal(suenaEnExport(e.doc.clips['esc-01'], false), true)
  assert.deepEqual(
    guardadoDelEditor(clipsBase, t.doc, (ed) => enlazarAudioEnEdicion(ed, 'esc-01')),
    e.doc
  )
})

test('setCover pide la portada desde una imagen del proyecto, sin tocar recortes.json', () => {
  const clipsBase = [clip('esc-01', 8)]
  const doc: RecortesDoc = { version: 2, clips: {} }
  const r = aplicarAccionTimeline({ clipsBase, doc }, { tipo: 'setCover', archivo: ' portada/nueva.jpg ' })
  assert.equal(r.portada, 'portada/nueva.jpg')
  assert.equal(r.cambiado, false)
  assert.deepEqual(r.doc, doc)
  // Solo una imagen, y solo un archivo: ni una dirección de internet ni un campo vacío.
  for (const archivo of ['', '   ', 'https://ejemplo.test/a.png', 'clips/esc-01.mp4', 'notas.txt']) {
    assert.throws(() => aplicarAccionTimeline({ clipsBase, doc }, { tipo: 'setCover', archivo }), /setCover/)
  }
  assert.throws(() => aplicarAccionTimeline({ clipsBase, doc }, { tipo: 'setCover' } as never), /setCover/)
})
