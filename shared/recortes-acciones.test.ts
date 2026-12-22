import test from 'node:test'
import assert from 'node:assert/strict'
import { aplicarAccionTimeline } from './recortes-acciones.ts'
import {
  type AjusteClip,
  ajusteBase,
  type ClipRecorte,
  calcularPosiciones,
  limpiarAudio,
  normalizarRecortes,
  type PistaAudio,
  type RecortesDoc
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

/** El camino de la interfaz hoy (`conAudioSeparado`, `web/src/Editor.tsx`), copiado solo como referencia del test:
 *  una pista por tramo que suena, en su posición de salida, y el clip mudo. Se quita cuando la interfaz use
 *  `separarAudioDeClip` (Spec 15.C). */
function separarComoInterfaz(clipsBase: ClipRecorte[], doc: RecortesDoc, nombre: string) {
  const ajustes = normalizarRecortes(
    doc,
    new Set(clipsBase.map((c) => c.nombre)),
    Object.fromEntries(clipsBase.map((c) => [c.nombre, c.duracion]))
  )
  const recPos = calcularPosiciones(clipsBase, ajustes, doc.orden)
  const clip = clipsBase.find((c) => c.nombre === nombre) as ClipRecorte
  const aj = ajustes[nombre] ?? ajusteBase()
  const nuevas: Omit<PistaAudio, 'id'>[] = []
  recPos.eff.forEach((e, i) => {
    if (e.c.nombre !== nombre) return
    let off = 0
    for (const seg of e.segs) {
      nuevas.push({
        nombre: `Audio ${nombre}`,
        src: clip.ruta,
        inicio: seg[0],
        fin: seg[1],
        en: Math.max(0, recPos.S[i] + off),
        volumen: aj.volumen ?? 1,
        silencio: !!aj.silencio,
        fadeIn: aj.fadeIn ?? 0,
        fadeOut: aj.fadeOut ?? 0,
        origenClip: nombre
      })
      off += seg[1] - seg[0]
    }
  })
  return { audios: nuevas, ajuste: { ...aj, audioSeparado: true, silencio: true, volumen: 0 } }
}

/** Si `unir.py` deja sonar el audio enlazado de una pieza (`mudo_c`, `unir.py:1300`); en una escena TTS ese audio es
 *  la voz generada, y `audioSeparado` solo no la calla. */
const suenaEnExport = (r: Partial<AjusteClip>, tts: boolean) =>
  !(r.silencio || (r.audioSeparado && !tts) || (r.volumen ?? 1) <= 0.001)

const sinId = ({ id: _id, ...resto }: PistaAudio) => resto

test('detachAudio separa como la interfaz: una pista por tramo, en su salida, y el clip mudo (también con TTS)', () => {
  // esc-02 va primero y es una escena TTS; esc-01 tiene un `quita` y un corte con transición: tres tramos que suenan.
  const clipsBase = [clip('esc-01', 8), clip('esc-02', 6)]
  const base: RecortesDoc = {
    version: 2,
    orden: ['esc-02', 'esc-01'],
    clips: {
      'esc-01': { quita: [[2, 3]], cortes: [{ t: 5, transicion: 'dissolve' }], volumen: 0.8, fadeIn: 0.2 }
    }
  }

  const r = aplicarAccionTimeline({ clipsBase, doc: base }, { tipo: 'detachAudio', clipId: 'esc-01' })
  assert.equal(r.cambiado, true)
  const ui = separarComoInterfaz(clipsBase, base, 'esc-01')
  assert.deepEqual(
    (r.doc.audios ?? []).map(sinId),
    ui.audios.map((a) => limpiarAudio({ id: 'x', ...a }) as PistaAudio).map(sinId)
  )
  // Las posiciones a mano: esc-02 dura 6 s; con una transición en el proyecto cada unión resta 0,02 s, y la
  // disolvencia del corte en 5 s solapa 0,4 s.
  assert.deepEqual(
    r.doc.audios?.map((a) => [a.inicio, a.fin, a.en]),
    [
      [0, 2, 5.98],
      [3, 5, 7.98],
      [5, 8, 9.58]
    ]
  )
  assert.deepEqual(
    r.doc.audios?.map((a) => a.id),
    ['sep-esc-01', 'sep-esc-01-2', 'sep-esc-01-3']
  )
  assert.equal(r.doc.audios?.[0].volumen, 0.8)
  const aj = r.doc.clips['esc-01']
  assert.deepEqual([aj.audioSeparado, aj.silencio, aj.volumen], [ui.ajuste.audioSeparado, true, 0])
  assert.equal(suenaEnExport(aj, false), false)

  // Idempotente: separar otra vez no duplica.
  const r2 = aplicarAccionTimeline({ clipsBase, doc: r.doc }, { tipo: 'detachAudio', clipId: 'esc-01' })
  assert.equal(r2.cambiado, false)
  assert.equal(r2.doc.audios?.length, 3)

  // Escena TTS: tras separar, su voz enlazada ya no suena en el export (sin audio doble).
  const t = aplicarAccionTimeline({ clipsBase, doc: r.doc }, { tipo: 'detachAudio', clipId: 'esc-02' })
  assert.equal(suenaEnExport(t.doc.clips['esc-02'], true), false)
  const tUi = separarComoInterfaz(clipsBase, r.doc, 'esc-02')
  assert.deepEqual(
    t.doc.audios?.filter((a) => a.origenClip === 'esc-02').map(sinId),
    tUi.audios.map((a) => limpiarAudio({ id: 'x', ...a }) as PistaAudio).map(sinId)
  )
  assert.deepEqual(
    t.doc.audios?.filter((a) => a.origenClip === 'esc-02').map((a) => [a.inicio, a.fin, a.en]),
    [[0, 6, 0]]
  )

  // Enlazar de nuevo: quita sus pistas y el clip vuelve a sonar con su volumen.
  const e = aplicarAccionTimeline({ clipsBase, doc: t.doc }, { tipo: 'detachAudio', clipId: 'esc-01', separar: false })
  assert.equal(
    e.doc.audios?.some((a) => a.origenClip === 'esc-01'),
    false
  )
  assert.deepEqual([e.doc.clips['esc-01'].audioSeparado, e.doc.clips['esc-01'].silencio], [false, false])
  assert.equal(e.doc.clips['esc-01'].volumen, 1)
  assert.equal(suenaEnExport(e.doc.clips['esc-01'], false), true)
})
