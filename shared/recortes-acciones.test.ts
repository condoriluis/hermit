import test from 'node:test'
import assert from 'node:assert/strict'
import {
  aplicarAccionTimeline,
  conAnimacion,
  conTransicion,
  cortarAudioEnEdicion,
  editarCapa,
  conDuracion,
  duracionMaxima,
  enlazarAudioEnEdicion,
  moverBorde,
  exportNegado,
  fuentesDelDoc,
  parchearAudioEnEdicion,
  pideRender,
  quitarAudiosEnEdicion,
  recortarAudioEnEdicion,
  restaurarCapa,
  separarAudioEnEdicion,
  TIPOS_ACCION
} from './recortes-acciones.ts'
import { editorClipsReducer, estadoInicialEditor, type SnapshotEdicion } from './editor-clips.ts'
import {
  type AjusteClip,
  type ClipRecorte,
  ajusteBase,
  ANIMACIONES_CLIP,
  capaCambiada,
  duracionAlElegir,
  duracionTransicion,
  durPista,
  type GrupoAnimacion,
  keyframesDeAnimacion,
  type KeyframeTransform,
  normalizarAudios,
  normalizarRecortes,
  type OverlayTexto,
  type PistaAudio,
  type RecortesDoc,
  serializarRecortes,
  type SubtituloItem,
  TRANSICIONES_MENU,
  calcularPosiciones,
  proyectarSubtitulos
} from './recortes.ts'
import { SEGUNDOS_VIDEO } from './imagen-video.ts'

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
  // El fundido de entrada va al empezar cada bloque, no tras el `quita`.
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
      ['sep-esc-01-2', 3, 5, 7.98, 0.8, 0, 'clips/esc-01.mp4', 'esc-01'],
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
  // Con el volumen que tenía antes de separarlo (lo guardan sus pistas), no al 100 %.
  assert.equal(e.doc.clips['esc-01'].volumen, 0.8)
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

/** Las pistas sin id (cada camino nombra las suyas) y redondeadas al centésimo. */
const sinId = (audios: PistaAudio[]) =>
  audios.map(({ id: _id, ...a }) => ({ ...a, inicio: r2(a.inicio), fin: r2(a.fin), en: r2(a.en) }))
const r2 = (n: number) => Math.round(n * 100) / 100

test('los cuatro caminos de separar (botón, corte, arrastre y agente) dan las mismas pistas, con velocidad y quita', () => {
  // esc-02 a 2× y con [1, 2] quitado: dos tramos, de 0,5 s y 2 s en la línea, en 8 y 8,5.
  const clipsBase = [clip('esc-01', 8), clip('esc-02', 6)]
  const doc: RecortesDoc = { version: 2, clips: { 'esc-02': { velocidad: 2, quita: [[1, 2]], volumen: 0.8 } } }
  const nombres = new Set(clipsBase.map((c) => c.nombre))
  const ed = {
    ajustes: normalizarRecortes(doc, nombres, Object.fromEntries(clipsBase.map((c) => [c.nombre, c.duracion]))),
    audios: [] as PistaAudio[],
    orden: [] as string[]
  }
  const idDe = (k: number) => `p-${k}`
  const esperado = [
    { inicio: 0, fin: 1, en: 8, velocidad: 2 },
    { inicio: 2, fin: 6, en: 8.5, velocidad: 2 }
  ].map((x) => ({
    nombre: 'Audio esc-02',
    src: 'clips/esc-02.mp4',
    ...x,
    volumen: 0.8,
    silencio: false,
    fadeIn: 0,
    fadeOut: 0,
    origenClip: 'esc-02'
  }))

  // El botón «Separar audio».
  const boton = separarAudioEnEdicion(clipsBase, ed, 'esc-02', idDe)
  assert.deepEqual(sinId(boton.audios), esperado)
  assert.deepEqual(
    boton.audios.map((a) => durPista(a)),
    [0.5, 2]
  )
  const mudo = boton.ajustes['esc-02']
  assert.deepEqual([mudo.audioSeparado, mudo.silencio, mudo.volumen], [true, true, 0])

  // La acción `detachAudio` del agente: lo mismo, guardado.
  const agente = aplicarAccionTimeline({ clipsBase, doc }, { tipo: 'detachAudio', clipId: 'esc-02' })
  assert.deepEqual(sinId(agente.doc.audios ?? []), esperado)

  // El arrastre (volumen o fundido) sobre el tramo enlazado que empieza en 8,5: separa y cambia solo ese tramo.
  const arrastre = parchearAudioEnEdicion(clipsBase, ed, { origenClip: 'esc-02', en: 8.5 }, idDe, (x) => ({
    ...x,
    volumen: 0.5
  }))
  assert.deepEqual(sinId(arrastre.audios), [esperado[0], { ...esperado[1], volumen: 0.5 }])
  assert.deepEqual(arrastre.ajustes['esc-02'], mudo)

  // El corte en 9,5 s (1 s de línea = 2 s de fuente a 2×): separa y parte el segundo tramo en [2, 4] y [4, 6].
  const corte = cortarAudioEnEdicion(clipsBase, ed, { origenClip: 'esc-02', en: 8.5 }, 9.5, idDe, 'der')
  assert.deepEqual(sinId(corte.audios), [
    esperado[0],
    { ...esperado[1], fin: 4 },
    { ...esperado[1], inicio: 4, en: 9.5 }
  ])
  assert.equal(corte.audios[2].id, 'der')
  assert.deepEqual(corte.ajustes['esc-02'], mudo)
  // Partir una pista ya separada es lo mismo.
  const otraVez = cortarAudioEnEdicion(clipsBase, boton, { id: 'p-1' }, 9.5, idDe, 'der')
  assert.deepEqual(sinId(otraVez.audios), sinId(corte.audios))

  // «Quitar» a un lado de la marca: a la derecha deja [2, 4]; a la izquierda, [4, 6] desde 9,5.
  const der = recortarAudioEnEdicion(clipsBase, ed, { origenClip: 'esc-02', en: 8.5 }, 9.5, 'der', idDe)
  assert.deepEqual(sinId(der.audios), [esperado[0], { ...esperado[1], fin: 4 }])
  const izq = recortarAudioEnEdicion(clipsBase, ed, { origenClip: 'esc-02', en: 8.5 }, 9.5, 'izq', idDe)
  assert.deepEqual(sinId(izq.audios), [esperado[0], { ...esperado[1], inicio: 4, en: 9.5 }])
  assert.deepEqual(izq.ajustes['esc-02'], mudo)
})

test('en una escena con voz generada, lo separado es esa voz; enlazar la deja como estaba', () => {
  const tts = { ...clip('esc-02', 6), voz: 'revision/esc-02-voz.mp4' }
  const clipsBase = [clip('esc-01', 8), tts]
  const doc: RecortesDoc = {
    version: 2,
    clips: { 'esc-02': { volumen: 0.8, fadeIn: 0.2 }, 'esc-02~c1': { fuente: 'esc-02' } },
    orden: ['esc-01', 'esc-02', 'esc-02~c1']
  }
  const r = aplicarAccionTimeline({ clipsBase, doc }, { tipo: 'detachAudio', clipId: 'esc-02' })
  assert.deepEqual(
    r.doc.audios?.map((a) => [a.src, a.inicio, a.fin, a.en]),
    [['revision/esc-02-voz.mp4', 0, 6, 8]]
  )
  // Una copia de la escena (`fuente`) no lleva la voz: `unir.py` solo la pone en la escena misma.
  const c = aplicarAccionTimeline({ clipsBase, doc: r.doc }, { tipo: 'detachAudio', clipId: 'esc-02~c1' })
  assert.deepEqual(
    c.doc.audios?.filter((a) => a.origenClip === 'esc-02~c1').map((a) => a.src),
    ['clips/esc-02.mp4']
  )
  // Enlazar de nuevo: la escena queda como antes de separarla (suena su voz con su volumen y fundidos).
  const e = aplicarAccionTimeline({ clipsBase, doc: c.doc }, { tipo: 'detachAudio', clipId: 'esc-02', separar: false })
  const { volumen, fadeIn, silencio, audioSeparado } = e.doc.clips['esc-02']
  assert.deepEqual(
    { volumen, fadeIn, silencio, audioSeparado },
    { volumen: 0.8, fadeIn: 0.2, silencio: false, audioSeparado: false }
  )
  assert.equal(
    e.doc.audios?.some((a) => a.origenClip === 'esc-02'),
    false
  )
})

test('borrar un audio separado no devuelve el sonido al clip; el clip sin pistas queda enlazado y mudo', () => {
  const clipsBase = [clip('esc-01', 8)]
  const ajustes = normalizarRecortes(
    { version: 2, clips: { 'esc-01': { quita: [[2, 3]], volumen: 0.7 } } },
    new Set(['esc-01']),
    { 'esc-01': 8 }
  )
  const sep = separarAudioEnEdicion(clipsBase, { ajustes, audios: [] }, 'esc-01', (k) => `p-${k}`)
  assert.equal(sep.audios.length, 2)
  // Borrar una de las dos: la otra sigue y el clip sigue mudo (si sonara, se oiría doble).
  const una = quitarAudiosEnEdicion(sep, ['p-0'])
  assert.deepEqual(
    una.audios.map((a) => a.id),
    ['p-1']
  )
  assert.deepEqual(una.ajustes['esc-01'], sep.ajustes['esc-01'])
  // Borrar la última: el audio ya no está separado de nada, pero tampoco vuelve a sonar.
  const todas = quitarAudiosEnEdicion(una, ['p-1'])
  assert.deepEqual(todas.audios, [])
  const aj = todas.ajustes['esc-01']
  assert.deepEqual([aj.audioSeparado, aj.silencio, aj.volumen], [false, true, 0.7])
  // La música no toca ningún clip.
  const musica: PistaAudio = { ...sep.audios[0], id: 'm', origenClip: undefined }
  assert.equal(quitarAudiosEnEdicion({ ajustes, audios: [musica] }, ['m']).ajustes, ajustes)
})

test('con audioOffset, lo separado queda donde sonaba enlazado (como `unir.py`), por los cuatro caminos; enlazar lo devuelve', () => {
  // `unir.py` toma para cada tramo [a, b] del video el audio [a - off, b - off] de la fuente, dentro del archivo, con
  // silencio donde no hay. esc-02 (6 s) va a 2× con [1, 2] quitado y el audio 0,5 s atrasado: sus tramos [0, 1] y
  // [2, 6] suenan [0, 0,5] (tras 0,25 s de silencio, en 8,25) y [1,5, 5,5] (en 8,5).
  const clipsBase = [clip('esc-01', 8), clip('esc-02', 6)]
  const doc: RecortesDoc = { version: 2, clips: { 'esc-02': { velocidad: 2, quita: [[1, 2]], audioOffset: 0.5 } } }
  const nombres = new Set(clipsBase.map((c) => c.nombre))
  const ed = {
    ajustes: normalizarRecortes(doc, nombres, Object.fromEntries(clipsBase.map((c) => [c.nombre, c.duracion]))),
    audios: [] as PistaAudio[],
    orden: [] as string[]
  }
  const idDe = (k: number) => `p-${k}`
  const tramos = (audios: PistaAudio[]) => audios.map((a) => [r2(a.inicio), r2(a.fin), r2(a.en)])
  const esperado = [
    [0, 0.5, 8.25],
    [1.5, 5.5, 8.5]
  ]
  const boton = separarAudioEnEdicion(clipsBase, ed, 'esc-02', idDe)
  assert.deepEqual(tramos(boton.audios), esperado)
  const agente = aplicarAccionTimeline({ clipsBase, doc }, { tipo: 'detachAudio', clipId: 'esc-02' })
  assert.deepEqual(tramos(agente.doc.audios ?? []), esperado)
  const arrastre = parchearAudioEnEdicion(clipsBase, ed, { origenClip: 'esc-02', en: 8.5 }, idDe, (x) => x)
  assert.deepEqual(tramos(arrastre.audios), esperado)
  // El corte en 9,5 s: 1 s de línea tras 8,5 son 2 s de fuente.
  const corte = cortarAudioEnEdicion(clipsBase, ed, { origenClip: 'esc-02', en: 8.5 }, 9.5, idDe, 'der')
  assert.deepEqual(tramos(corte.audios), [esperado[0], [1.5, 3.5, 8.5], [3.5, 5.5, 9.5]])
  // Adelantado (offset negativo): el final del archivo deja silencio al final, no corre el tramo.
  const adelantado = separarAudioEnEdicion(
    [clip('esc-01', 4)],
    {
      ajustes: normalizarRecortes({ version: 2, clips: { 'esc-01': { audioOffset: -1 } } }, new Set(['esc-01']), {
        'esc-01': 4
      }),
      audios: []
    },
    'esc-01',
    idDe
  )
  assert.deepEqual(tramos(adelantado.audios), [[1, 4, 0]])
  // El clip guarda su `audioOffset` mientras está separado: enlazar lo devuelve tal cual.
  assert.equal(boton.ajustes['esc-02'].audioOffset, 0.5)
  const en = aplicarAccionTimeline(
    { clipsBase, doc: agente.doc },
    { tipo: 'detachAudio', clipId: 'esc-02', separar: false }
  )
  assert.equal(en.doc.clips['esc-02'].audioOffset, 0.5)
  assert.equal(en.doc.clips['esc-02'].silencio, false)
})

test('el audio separado de un clip al revés sigue al revés: cortarlo o quitar un lado deja lo que sonaba ahí', () => {
  // esc-02 (6 s) al revés, a 2× y sin [1, 2]: en la línea suena [2, 6] del 6 al 2 (en 8) y luego [0, 1] (en 10).
  const clipsBase = [clip('esc-01', 8), clip('esc-02', 6)]
  const doc: RecortesDoc = {
    version: 2,
    clips: { 'esc-02': { reversa: true, velocidad: 2, quita: [[1, 2]], volumen: 0.8 } }
  }
  const estado = { clipsBase, doc }
  const agente = aplicarAccionTimeline(estado, { tipo: 'detachAudio', clipId: 'esc-02' })
  const ver = (audios: PistaAudio[] = []) => audios.map((a) => [a.id, a.inicio, a.fin, a.en, a.velocidad, a.reversa])
  assert.deepEqual(ver(agente.doc.audios), [
    ['sep-esc-02', 2, 6, 8, 2, true],
    ['sep-esc-02-2', 0, 1, 10, 2, true]
  ])
  const ajustes = normalizarRecortes(doc, new Set(['esc-01', 'esc-02']), { 'esc-01': 8, 'esc-02': 6 })
  const ed = { ajustes, audios: [] as PistaAudio[] }
  const idDe = (k: number) => `p-${k}`
  const ref = { origenClip: 'esc-02', en: 8 }
  assert.deepEqual(sinId(separarAudioEnEdicion(clipsBase, ed, 'esc-02', idDe).audios), sinId(agente.doc.audios ?? []))
  // En 8,5 s va por el segundo 5 de la fuente: a la izquierda queda [5, 6], y a la derecha [2, 5].
  const partido = cortarAudioEnEdicion(clipsBase, ed, ref, 8.5, idDe, 'der')
  assert.deepEqual(ver(partido.audios), [
    ['p-0', 5, 6, 8, 2, true],
    ['der', 2, 5, 8.5, 2, true],
    ['p-1', 0, 1, 10, 2, true]
  ])
  const lado = (l: 'izq' | 'der') => ver(recortarAudioEnEdicion(clipsBase, ed, ref, 8.5, l, idDe).audios)[0]
  assert.deepEqual(lado('izq'), ['p-0', 2, 5, 8.5, 2, true])
  assert.deepEqual(lado('der'), ['p-0', 5, 6, 8, 2, true])
  // El agente recorta con el tramo de la fuente: quitar lo de antes de 8,5 s es bajar su `fin`.
  const movida = aplicarAccionTimeline(
    { clipsBase, doc: agente.doc },
    { tipo: 'move', audioId: 'sep-esc-02', fin: 5, en: 8.5 }
  )
  assert.deepEqual(sinId(movida.doc.audios?.slice(0, 1) ?? []), [
    sinId(recortarAudioEnEdicion(clipsBase, ed, ref, 8.5, 'izq', idDe).audios)[0]
  ])
  // Enlazarlo lo deja como estaba.
  const en = aplicarAccionTimeline(
    { clipsBase, doc: agente.doc },
    { tipo: 'detachAudio', clipId: 'esc-02', separar: false }
  )
  assert.deepEqual(en.doc.audios ?? [], [])
  const { reversa, velocidad, volumen, silencio, audioSeparado } = en.doc.clips['esc-02']
  assert.deepEqual([reversa, velocidad, volumen, silencio, audioSeparado], [true, 2, 0.8, false, false])
  // Sin su `fin` no se sabe por dónde empieza: el agente lo oye, en vez de dejarla hacia delante.
  assert.throws(
    () => aplicarAccionTimeline({ clipsBase, doc: agente.doc }, { tipo: 'move', audioId: 'sep-esc-02', fin: 0 }),
    /al revés/
  )
})

test('arrastrar un borde de una pista, o cambiar su duración, quita o devuelve lo que suena por ese lado', () => {
  // De una fuente de 10 s, el tramo [2, 8] a 2× desde el segundo 5: 3 s de línea.
  const delante = { inicio: 2, fin: 8, en: 5, velocidad: 2 }
  const reves = { ...delante, reversa: true }
  const borde = (a: typeof delante, lado: 'ini' | 'fin', dt: number) => moverBorde(a, lado, dt, 10)
  assert.deepEqual(borde(delante, 'ini', 1), { inicio: 4, en: 6 })
  assert.deepEqual(borde(reves, 'ini', 1), { fin: 6, en: 6 })
  assert.deepEqual(borde(delante, 'fin', -1), { fin: 6 })
  assert.deepEqual(borde(reves, 'fin', -1), { inicio: 4 })
  // Por los dos lados: queda el medio, [4, 6].
  assert.deepEqual(borde({ ...reves, fin: 6, en: 6 }, 'fin', -1), { inicio: 4 })
  // Hacia fuera, hasta donde llega el archivo por ese lado.
  assert.deepEqual(borde(delante, 'ini', -4), { inicio: 0, en: 4 })
  assert.deepEqual(borde(reves, 'ini', -4), { fin: 10, en: 4 })
  assert.deepEqual(borde(delante, 'fin', 9), { fin: 10 })
  assert.deepEqual(borde(reves, 'fin', 9), { inicio: 0 })
  // Quedan 0,2 s de fuente como poco.
  assert.deepEqual(borde(reves, 'ini', 9), { fin: 2.2, en: 7.9 })
  assert.deepEqual(borde(reves, 'fin', -9), { inicio: 7.8 })
  // El campo «Duración», y lo que admite.
  assert.deepEqual([conDuracion(delante, 1), conDuracion(reves, 1)], [{ fin: 4 }, { inicio: 6 }])
  assert.deepEqual([duracionMaxima(delante, 10), duracionMaxima(reves, 10)], [4, 4])
})

test('al separar, los fundidos del clip van en las puntas de cada bloque, no en sus cortes de dentro', () => {
  const clipsBase = [clip('esc-01', 9)]
  const suyo = { quita: [[1, 2]], cortes: [{ t: 5 }], fadeIn: 0.4, fadeOut: 0.6 }
  const fundidos = (mas: object) => {
    const doc = { version: 2, clips: { 'esc-01': { ...suyo, ...mas } } } as unknown as RecortesDoc
    const r = aplicarAccionTimeline({ clipsBase, doc }, { tipo: 'detachAudio', clipId: 'esc-01' })
    return r.doc.audios?.map((a) => [a.inicio, a.fin, a.fadeIn, a.fadeOut])
  }
  assert.deepEqual(fundidos({}), [
    [0, 1, 0.4, 0],
    [2, 5, 0, 0.6],
    [5, 9, 0.4, 0.6]
  ])
  assert.deepEqual(fundidos({ reversa: true }), [
    [2, 5, 0.4, 0],
    [0, 1, 0, 0.6],
    [5, 9, 0.4, 0.6]
  ])
})

test('una pista separada de un clip al revés antes de la issue 343 sigue como se oía: hacia delante', () => {
  const clipsBase = [clip('esc-01', 6)]
  const vieja = { id: 'v', nombre: 'v', src: 'clips/esc-01.mp4', inicio: 0, fin: 6, en: 0, origenClip: 'esc-01' }
  const doc = {
    version: 2,
    clips: { 'esc-01': { reversa: true, audioSeparado: true, silencio: true, volumen: 0 } },
    audios: [vieja]
  } as unknown as RecortesDoc
  const r = aplicarAccionTimeline({ clipsBase, doc }, { tipo: 'setVolume', audioId: 'v', volumen: 0.5 })
  const [a] = r.doc.audios ?? []
  assert.deepEqual([a.inicio, a.fin, a.en, 'reversa' in a], [0, 6, 0, false])
})

test('setVoiceLine cambia el texto o quién dice una línea de voz, con las reglas del Editor', () => {
  const clipsBase = [clip('esc-01', 8)]
  const doc: RecortesDoc = { version: 2, clips: {} }
  const voces = {
    personajes: { Ana: 'voz-a', Beto: 'voz-b' },
    escenas: {
      'esc-01': [
        { quien: 'Ana', texto: 'Hola.' },
        { quien: 'Beto', texto: '¿Qué tal?' }
      ]
    }
  }
  const r = aplicarAccionTimeline(
    { clipsBase, doc, voces },
    { tipo: 'setVoiceLine', clip: 'esc-01', indice: 1, texto: ' ¿Y tú? ', quien: 'Ana' }
  )
  assert.equal(r.cambiado, true)
  assert.equal(r.doc, doc, 'recortes.json no cambia')
  assert.deepEqual(r.voces?.escenas['esc-01'][1], { quien: 'Ana', texto: '¿Y tú?' })
  assert.deepEqual(voces.escenas['esc-01'][1], { quien: 'Beto', texto: '¿Qué tal?' })
  // Lo mismo otra vez no cambia nada.
  const otra = aplicarAccionTimeline(
    { clipsBase, doc, voces: r.voces },
    {
      tipo: 'setVoiceLine',
      clip: 'esc-01',
      indice: 1,
      texto: '¿Y tú?'
    }
  )
  assert.equal(otra.cambiado, false)
  // Ni personajes nuevos ni líneas que no existen ni escenas sin voz.
  const mal = (a: Record<string, unknown>) =>
    assert.throws(() => aplicarAccionTimeline({ clipsBase, doc, voces }, { tipo: 'setVoiceLine', ...a } as never))
  mal({ clip: 'esc-01', indice: 0, quien: 'Carla' })
  mal({ clip: 'esc-01', indice: 5, texto: 'x' })
  mal({ clip: 'esc-02', indice: 0, texto: 'x' })
  mal({ clip: 'esc-01', indice: 0, texto: '' })
  mal({ clip: 'esc-01', indice: 0 })
  assert.throws(
    () => aplicarAccionTimeline({ clipsBase, doc }, { tipo: 'setVoiceLine', clip: 'esc-01', indice: 0, texto: 'x' }),
    /voz generada/
  )
})

test('regenVoiceLine pide regenerar una línea que existe, sin tocar recortes.json', () => {
  const clipsBase = [clip('esc-01', 8)]
  const doc: RecortesDoc = { version: 2, clips: {} }
  const voces = { personajes: { Ana: 'voz-a' }, escenas: { 'esc-01': [{ quien: 'Ana', texto: 'Hola.' }] } }
  const r = aplicarAccionTimeline({ clipsBase, doc, voces }, { tipo: 'regenVoiceLine', clip: 'esc-01', indice: 0 })
  assert.deepEqual(r.regenerarVoz, { clip: 'esc-01', indice: 0 })
  assert.equal(r.cambiado, false)
  assert.equal(r.doc, doc)
  assert.throws(
    () => aplicarAccionTimeline({ clipsBase, doc, voces }, { tipo: 'regenVoiceLine', clip: 'esc-01', indice: 1 }),
    /línea 1/
  )
  assert.throws(
    () => aplicarAccionTimeline({ clipsBase, doc, voces }, { tipo: 'regenVoiceLine', clip: 'esc-02', indice: 0 }),
    /esc-02/
  )
})

// Spec 15.M (issue 165, decisión D3 c): un proyecto `post` con varios MP4 terminados no se exporta; abrirlo, sí.
test('exportNegado: solo un proyecto post con más de un MP4 terminado, con un mensaje claro', () => {
  assert.equal(exportNegado('post', 1), undefined)
  assert.equal(exportNegado('post', 0), undefined)
  assert.equal(exportNegado('clips', 5), undefined)
  assert.equal(exportNegado(undefined, 3), undefined)
  const m = exportNegado('post', 2)
  assert.ok(m)
  assert.match(m, /2 videos/)
  assert.match(m, /Exportar/)
})

test('pideRender: un lote con la acción render, y nada más la cuenta', () => {
  assert.equal(pideRender([{ tipo: 'trim', clipId: 'a' }]), false)
  assert.equal(pideRender([{ tipo: 'trim', clipId: 'a' }, { tipo: 'render' }]), true)
  assert.equal(pideRender([null, 'render', { tipo: 'Render' }]), false)
  assert.equal(pideRender([]), false)
})

// Spec 15.P (issue 173): las capas editables del estilo se editan como los textos propios, con deshacer.
test('una capa del estilo: cambiar sus palabras, moverla, recortarla, restaurarla y deshacer', () => {
  const titular: OverlayTexto = {
    id: 'c2',
    texto: 'ÚLTIMA HORA',
    desde: 1,
    hasta: 2,
    ref: true,
    editable: true,
    estilo: { texto: 'ÚLTIMA HORA', desde: 1, hasta: 2 }
  }
  const tarjeta: OverlayTexto = {
    id: 'c1',
    texto: 'CASO 4 HOY',
    desde: 0,
    hasta: 1,
    ref: true,
    editable: true,
    capa: 'tarjeta',
    textos: ['CASO 4', 'HOY'],
    estilo: { texto: 'CASO 4 HOY', desde: 0, hasta: 1, textos: ['CASO 4', 'HOY'] }
  }
  const fija: OverlayTexto = { id: 'c3', texto: 'ACME', desde: 0, hasta: 2, ref: true }
  const linea: SubtituloItem = {
    id: 'c5',
    texto: 'HOLA YA',
    inicio: 0.2,
    fin: 0.9,
    ref: true,
    editable: true,
    estilo: { texto: 'HOLA YA', inicio: 0.2, fin: 0.9 }
  }
  const snap: SnapshotEdicion = {
    ajustes: {},
    orden: [],
    audios: [],
    textos: [titular, tarjeta, fija],
    subtitulos: [linea]
  }
  let st = editorClipsReducer(estadoInicialEditor(), { type: 'INIT', proyecto: 'p', snapshot: snap })
  const mutar = (fn: (p: SnapshotEdicion) => SnapshotEdicion) => {
    st = editorClipsReducer(st, { type: 'MUTAR', fn })
  }
  const fila = (id: string) => st.present.textos?.find((t) => t.id === id)

  // Las palabras: el texto de un título, un texto de la tarjeta (su fila dice todos) y una línea de subtítulos.
  mutar((p) => editarCapa(p, 'c2', { texto: 'ÚLTIMA NOTICIA' }))
  assert.equal(fila('c2')?.texto, 'ÚLTIMA NOTICIA')
  assert.equal(capaCambiada(fila('c2')), true)
  mutar((p) => editarCapa(p, 'c1', { textos: ['CASO 5', 'HOY'] }))
  assert.deepEqual(fila('c1')?.textos, ['CASO 5', 'HOY'])
  assert.equal(fila('c1')?.texto, 'CASO 5 HOY')
  mutar((p) => editarCapa(p, 'c5', { texto: 'HOLA YA MISMO' }))
  assert.equal(st.present.subtitulos?.[0].texto, 'HOLA YA MISMO')

  // Mover (el tramo entero) y recortar (un borde), en segundos; el subtítulo con sus `inicio` y `fin`.
  mutar((p) => editarCapa(p, 'c2', { desde: 1.5, hasta: 2.5 }))
  assert.deepEqual([fila('c2')?.desde, fila('c2')?.hasta], [1.5, 2.5])
  mutar((p) => editarCapa(p, 'c2', { hasta: 2.2 }))
  assert.deepEqual([fila('c2')?.desde, fila('c2')?.hasta], [1.5, 2.2])
  mutar((p) => editarCapa(p, 'c5', { desde: 0.3, hasta: 1 }))
  assert.deepEqual([st.present.subtitulos?.[0].inicio, st.present.subtitulos?.[0].fin], [0.3, 1])
  // Un tramo imposible (el fin antes del inicio) no se aplica.
  mutar((p) => editarCapa(p, 'c2', { hasta: 1 }))
  assert.deepEqual([fila('c2')?.desde, fila('c2')?.hasta], [1.5, 2.2])

  // Una capa que no es editable no cambia nunca.
  mutar((p) => editarCapa(p, 'c3', { texto: 'OTRA', desde: 1 }))
  assert.deepEqual(fila('c3'), fija)

  // Deshacer vuelve atrás de a un paso, y rehacer lo devuelve.
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.deepEqual([st.present.subtitulos?.[0].inicio, st.present.subtitulos?.[0].fin], [0.2, 0.9])
  st = editorClipsReducer(st, { type: 'REDO' })
  assert.deepEqual([st.present.subtitulos?.[0].inicio, st.present.subtitulos?.[0].fin], [0.3, 1])

  // Restaurar: la versión del estilo, entera, y ya no está cambiada; se deshace como lo demás.
  mutar((p) => restaurarCapa(p, 'c2'))
  assert.deepEqual(fila('c2'), titular)
  assert.equal(capaCambiada(fila('c2')), false)
  mutar((p) => restaurarCapa(p, 'c1'))
  assert.deepEqual(fila('c1'), tarjeta)
  mutar((p) => restaurarCapa(p, 'c5'))
  assert.deepEqual(st.present.subtitulos?.[0], linea)
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.equal(st.present.subtitulos?.[0].texto, 'HOLA YA MISMO')
})

/* ---------- addMedia: videos, imágenes y audios del proyecto (Spec 15.H) ---------- */

test('addMedia llena un proyecto vacío; trim, move, duplicate y delete van con los ids nuevos', () => {
  // Lo que mide el servidor de cada archivo antes de aplicar el lote (las imágenes no se miden).
  const largos = { 'medios/toma.mp4': 4, 'audio/musica.wav': 30 }
  let doc: RecortesDoc = { version: 2, clips: {}, fuentes: [], subtitulos: [], formato: 'vertical' }
  const run = (accion: Parameters<typeof aplicarAccionTimeline>[1]) => {
    const r = aplicarAccionTimeline({ clipsBase: [], doc, largos }, accion)
    doc = r.doc
    return r
  }
  const total = () => {
    const bases = (doc.fuentes ?? []).map((f) => ({
      ...clip(f.id, f.tipo === 'imagen' ? (doc.clips[f.id]?.hasta ?? 0) : largos['medios/toma.mp4']),
      ruta: f.ruta,
      tipo: f.tipo
    }))
    return calcularPosiciones(bases, doc.clips, doc.orden).total
  }

  const video = run({ tipo: 'addMedia', medio: 'video', ruta: 'medios/toma.mp4' })
  assert.equal(video.id, 'video-1')
  assert.deepEqual(doc.fuentes, [{ id: 'video-1', ruta: 'medios/toma.mp4', tipo: 'video' }])
  // Un video entra entero: su `hasta` es su largo, así el corte automático no lo toca.
  assert.equal(doc.clips['video-1'].hasta, 4)
  const foto = run({ tipo: 'addMedia', medio: 'imagen', ruta: 'medios/foto.png' })
  assert.equal(foto.id, 'imagen-1')
  assert.equal(doc.clips['imagen-1'].hasta, SEGUNDOS_VIDEO.porDefecto)
  assert.deepEqual(doc.orden, ['video-1', 'imagen-1'])
  run({ tipo: 'addMedia', medio: 'imagen', ruta: 'medios/foto.png', indice: 0, duracion: 2 })
  assert.deepEqual(doc.orden, ['imagen-2', 'video-1', 'imagen-1'])
  assert.equal(total(), 2 + 4 + SEGUNDOS_VIDEO.porDefecto)
  // Con `en`, entra en la unión que empieza ahí: a los 6 s, entre el video y la última imagen.
  run({ tipo: 'addMedia', medio: 'imagen', ruta: 'medios/foto.png', en: 6, duracion: 1 })
  assert.deepEqual(doc.orden, ['imagen-2', 'video-1', 'imagen-3', 'imagen-1'])

  const musica = run({ tipo: 'addMedia', medio: 'audio', ruta: 'audio/musica.wav', en: 1 })
  assert.equal(musica.id, 'mus-1')
  assert.deepEqual(doc.audios, [
    {
      id: 'mus-1',
      nombre: 'musica',
      src: 'audio/musica.wav',
      inicio: 0,
      fin: 30,
      en: 1,
      volumen: 0.35,
      silencio: false,
      fadeIn: 0.02,
      fadeOut: 0.02,
      ducking: 0.65
    }
  ])
  run({ tipo: 'addMedia', medio: 'audio', ruta: 'audio/musica.wav', duracion: 5 })
  assert.equal(doc.audios?.[1].fin, 5)
  assert.equal(doc.audios?.[1].en, 0)

  // Una imagen no tiene tope: alargarla solo cambia su `hasta`. Un video sí: su largo.
  assert.equal(run({ tipo: 'trim', clipId: 'imagen-1', hasta: 9 }).cambiado, true)
  assert.equal(doc.clips['imagen-1'].hasta, 9)
  run({ tipo: 'trim', clipId: 'video-1', hasta: 9 })
  assert.equal(doc.clips['video-1'].hasta, 4)
  run({ tipo: 'trim', clipId: 'video-1', desde: 0.5, hasta: 3 })
  assert.equal(doc.clips['video-1'].hasta, 3)
  assert.equal(total(), 2 + 2.5 + 1 + 9)

  assert.equal(run({ tipo: 'move', clipId: 'imagen-1', indice: 0 }).cambiado, true)
  assert.equal(doc.orden?.[0], 'imagen-1')
  assert.equal(run({ tipo: 'duplicate', clipId: 'imagen-1' }).cambiado, true)
  assert.equal(doc.clips['imagen-1~dup1'].fuente, 'imagen-1')
  assert.equal(doc.clips['imagen-1~dup1'].hasta, 9)
  assert.equal(run({ tipo: 'move', audioId: 'mus-1', en: 2 }).cambiado, true)
  assert.equal(doc.audios?.[0].en, 2)

  // Borrar una fuente declarada la quita entera (con sus copias), aunque sea la última: el proyecto puede quedar vacío.
  assert.equal(run({ tipo: 'delete', clipId: 'imagen-1' }).cambiado, true)
  assert.equal(doc.clips['imagen-1'], undefined)
  assert.equal(doc.clips['imagen-1~dup1'], undefined)
  for (const id of ['video-1', 'imagen-2', 'imagen-3']) run({ tipo: 'delete', clipId: id })
  assert.deepEqual(doc.fuentes, [])
  assert.deepEqual(doc.clips, {})
  assert.equal(doc.orden, undefined)
  assert.equal(run({ tipo: 'delete', audioId: 'mus-1' }).cambiado, true)
})

test('addMedia en un proyecto de clips, y lo que no deja pasar', () => {
  const clipsBase = [clip('esc-01', 8), clip('esc-02', 6)]
  let doc: RecortesDoc = { version: 2, clips: {} }
  const largos = { 'medios/toma.mov': 3 }
  const run = (accion: Parameters<typeof aplicarAccionTimeline>[1]) => {
    const r = aplicarAccionTimeline({ clipsBase, doc, largos }, accion)
    doc = r.doc
    return r
  }
  run({ tipo: 'addMedia', medio: 'imagen', ruta: 'medios/foto.jpg', en: 8 })
  assert.deepEqual(doc.orden, ['esc-01', 'imagen-1', 'esc-02'])
  assert.deepEqual(doc.fuentes, [{ id: 'imagen-1', ruta: 'medios/foto.jpg', tipo: 'imagen' }])
  // Los clips descubiertos siguen como estaban: borrar el único sigue sin dejarse, y su id no se repite.
  run({ tipo: 'addMedia', medio: 'video', ruta: 'medios/toma.mov' })
  assert.deepEqual(doc.orden, ['esc-01', 'imagen-1', 'esc-02', 'video-1'])

  const falla = (accion: Record<string, unknown>, que: RegExp) =>
    assert.throws(() => run(accion as Parameters<typeof aplicarAccionTimeline>[1]), que)
  falla({ tipo: 'addMedia', medio: 'imagen', ruta: '../fuera.png' }, /dentro de la carpeta del proyecto/)
  falla({ tipo: 'addMedia', medio: 'imagen', ruta: '/home/ana/foto.png' }, /dentro de la carpeta del proyecto/)
  falla({ tipo: 'addMedia', medio: 'imagen', ruta: 'medios/toma.mov' }, /imagen/)
  falla({ tipo: 'addMedia', medio: 'video', ruta: 'medios/otro.mp4' }, /cuánto dura/)
  falla({ tipo: 'addMedia', medio: 'audio', ruta: 'audio/nada.wav' }, /cuánto dura/)
  // Las imágenes encima y los efectos son de otras fases: no hay `medio` para ellos todavía.
  falla({ tipo: 'addMedia', medio: 'efecto', ruta: 'medios/foto.png' }, /medio/)
})

/* ---------- render de solo el audio (Spec 15.L) ---------- */

test('render {soloAudio, audioId} pide el audio, entero o de un audio, sin cambiar la línea', () => {
  const clipsBase = [clip('esc-01', 8)]
  const audio: PistaAudio = {
    id: 'mus-1',
    nombre: 'musica',
    src: 'audio/musica.wav',
    inicio: 0,
    fin: 12,
    en: 0,
    volumen: 0.35,
    silencio: false,
    fadeIn: 0.02,
    fadeOut: 0.02,
    ducking: 0.65
  }
  const doc: RecortesDoc = { version: 2, clips: {}, audios: [audio] }
  const run = (accion: Parameters<typeof aplicarAccionTimeline>[1]) => aplicarAccionTimeline({ clipsBase, doc }, accion)
  const entero = run({ tipo: 'render', soloAudio: 'wav' })
  assert.equal(entero.cambiado, false)
  assert.deepEqual(entero.render, { formato: undefined, exportar: undefined, soloAudio: 'wav' })
  const uno = run({ tipo: 'render', soloAudio: 'm4a', audioId: 'mus-1' })
  assert.deepEqual(uno.render, { formato: undefined, exportar: undefined, soloAudio: 'm4a', audioId: 'mus-1' })
  assert.equal(uno.cambiado, false)
  assert.deepEqual(uno.doc.audios, doc.audios)
  // El MP4 se pide como siempre.
  assert.deepEqual(run({ tipo: 'render' }).render, { formato: undefined, exportar: undefined })
  // Lo que no se puede: MP3, un audio que no está o un id sin formato.
  assert.throws(() => run({ tipo: 'render', soloAudio: 'mp3' as 'wav' }), /wav.*m4a/)
  assert.throws(() => run({ tipo: 'render', soloAudio: 'wav', audioId: 'mus-9' }), /mus-9/)
  assert.throws(() => run({ tipo: 'render', audioId: 'mus-1' }), /soloAudio/)
})

test('setSubtitles pone la pista entera, anclada a los clips; setSubtitleStyle cambia su estilo', () => {
  const clipsBase = [clip('esc-01', 4), clip('esc-02', 6)]
  let doc: RecortesDoc = { version: 2, clips: {} }
  const run = (accion: Parameters<typeof aplicarAccionTimeline>[1]) => {
    const r = aplicarAccionTimeline({ clipsBase, doc }, accion)
    doc = r.doc
    return r
  }
  const lineas = [
    { texto: 'hola mundo', inicio: 5, fin: 6 },
    { texto: 'al principio', inicio: 0.5, fin: 1.5 }
  ]
  assert.equal(run({ tipo: 'setSubtitles', subtitulos: lineas }).cambiado, true)
  assert.equal(run({ tipo: 'setSubtitles', subtitulos: lineas }).cambiado, false)
  // En segundos de salida, ordenadas, y cada una anclada al clip que tiene debajo: un recorte después la mueve.
  assert.deepEqual(
    doc.subtitulos?.map((s) => [s.texto, s.inicio, s.fin, s.ancla?.clip]),
    [
      ['al principio', 0.5, 1.5, 'esc-01'],
      ['hola mundo', 5, 6, 'esc-02']
    ]
  )
  run({ tipo: 'trim', clipId: 'esc-01', desde: 1 })
  const pos = calcularPosiciones(clipsBase, normalizarRecortes(doc, new Set(['esc-01', 'esc-02'])), doc.orden)
  assert.deepEqual(
    proyectarSubtitulos(doc.subtitulos ?? [], pos).map((s) => [s.texto, s.inicio, s.fin]),
    // De «al principio» solo queda un trozo de «principio», sin ninguna palabra entera: se va.
    [['hola mundo', 4, 5]]
  )
  // `[]` es «sin subtítulos»: el export no los saca de la transcripción.
  assert.equal(run({ tipo: 'setSubtitles', subtitulos: [] }).cambiado, true)
  assert.deepEqual(doc.subtitulos, [])
  assert.throws(() => run({ tipo: 'setSubtitles' } as never), /subtitulos/)
  assert.throws(() => run({ tipo: 'setSubtitles', subtitulos: [{ texto: '', inicio: 0, fin: 1 }] }), /texto/)

  // El estilo: lo que se pide cambia y lo demás queda; un valor que no vale se niega.
  assert.equal(run({ tipo: 'setSubtitleStyle', estilo: { plantilla: 'placa', tamano: 70 } }).cambiado, true)
  assert.equal(run({ tipo: 'setSubtitleStyle', estilo: { color: '#ffd23f' } }).cambiado, true)
  assert.deepEqual(doc.subEstilo, { plantilla: 'placa', tamano: 70, color: '#ffd23f' })
  assert.equal(run({ tipo: 'setSubtitleStyle', estilo: { tamano: 70 } }).cambiado, false)
  assert.throws(() => run({ tipo: 'setSubtitleStyle', estilo: { plantilla: 'otra' } as never }), /plantilla/)
  assert.equal(TIPOS_ACCION.has('setSubtitles') && TIPOS_ACCION.has('setSubtitleStyle'), true)
})

test('split, duplicate y addMedia no pierden ni repiten ninguna línea de subtítulos', () => {
  const clipsBase = [clip('esc-01', 4), clip('esc-02', 6)]
  const inicial = aplicarAccionTimeline(
    { clipsBase, doc: { version: 2, clips: {} } },
    {
      tipo: 'setSubtitles',
      subtitulos: [
        { texto: 'cuatro', inicio: 1.5, fin: 2 },
        { texto: 'hola mundo', inicio: 5, fin: 6 }
      ]
    }
  ).doc
  /** Las líneas que quema el export tras la acción. */
  const tras = (accion: Parameters<typeof aplicarAccionTimeline>[1]) => {
    const { doc } = aplicarAccionTimeline({ clipsBase, doc: inicial }, accion)
    const pos = calcularPosiciones(fuentesDelDoc(clipsBase, doc), doc.clips, doc.orden)
    return proyectarSubtitulos(doc.subtitulos ?? [], pos).map((s) => [s.texto, s.inicio, s.fin])
  }
  // El corte cae dentro de «cuatro», que es su línea entera: se queda en el lado donde más suena.
  assert.deepEqual(tras({ tipo: 'split', clipId: 'esc-01', t: 1.6 }), [
    ['cuatro', 1.6, 2],
    ['hola mundo', 5, 6]
  ])
  // La copia entra detrás de su clip, y la foto en una unión: las líneas siguen con su clip.
  assert.deepEqual(tras({ tipo: 'duplicate', clipId: 'esc-01' }), [
    ['cuatro', 1.5, 2],
    ['hola mundo', 9, 10]
  ])
  assert.deepEqual(tras({ tipo: 'addMedia', medio: 'imagen', ruta: 'imagenes/gato.png', en: 1.7 }), [
    ['cuatro', 1.5, 2],
    ['hola mundo', 11, 12]
  ])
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

/* ---------- Elegir una transición (Spec 22.D3) ---------- */

/** Un documento con `esc-01` partido en 3 s y lo que se le haga con acciones. */
function conAcciones(clips: RecortesDoc['clips'] = { 'esc-01': { cortes: [{ t: 3 }] } } as never) {
  const estado = { doc: { version: 2, clips } as RecortesDoc }
  const run = (accion: Parameters<typeof aplicarAccionTimeline>[1]) => {
    const r = aplicarAccionTimeline({ clipsBase: [clip('esc-01', 8), clip('esc-02', 6)], doc: estado.doc }, accion)
    estado.doc = r.doc
    return r
  }
  return { run, clip: () => estado.doc.clips['esc-01'], corte: (i = 0) => estado.doc.clips['esc-01'].cortes?.[i] }
}

test('22.D3: elegir un tipo en el Editor escribe lo que dura; el que ya tenía queda como estaba', () => {
  const base = { ...ajusteBase(), cortes: [{ t: 3 }, { t: 5 }] }
  for (const [tipo] of TRANSICIONES_MENU) {
    const enClip = conTransicion(base, undefined, tipo)
    const enCorte = conTransicion(base, 1, tipo)
    assert.equal(enClip.transicion, tipo)
    assert.equal(enCorte.cortes[1].transicion, tipo)
    // Lo que se ve y se exporta es lo de su tipo; se guarda solo si no es lo que duraría sin `transicionDur`.
    const guardada = duracionAlElegir(tipo) === duracionTransicion(tipo) ? undefined : duracionAlElegir(tipo)
    assert.equal(enClip.transicionDur, guardada, tipo)
    assert.equal(enCorte.cortes[1].transicionDur, guardada, tipo)
    assert.equal(enClip.transicionDur ?? duracionTransicion(tipo), duracionAlElegir(tipo), tipo)
    assert.deepEqual([enCorte.transicion, enCorte.cortes[0]], ['', { t: 3 }])
  }
  assert.equal(conTransicion(base, undefined, 'fadeblack').transicionDur, 0.6)

  // El tipo que ya tiene conserva lo suyo (también un «A negro» de antes, sin duración): ni siquiera es un cambio.
  const viejo = { ...base, transicion: 'fadeblack' }
  assert.equal(conTransicion(viejo, undefined, 'fadeblack'), viejo)
  const largo = conTransicion(base, 0, 'giro', { dur: 1.2, params: { fuerza: 0.9 } })
  assert.equal(conTransicion(largo, 0, 'giro'), largo)
  // Otro tipo toma la suya, y pierde los ajustes del de antes.
  assert.deepEqual(JSON.parse(JSON.stringify(conTransicion(largo, 0, 'fadewhite').cortes[0])), {
    t: 3,
    transicion: 'fadewhite',
    transicionDur: 0.3
  })
  assert.equal(conTransicion(largo, 0, 'zoom').cortes[0].transicionParams, undefined)
  // «Corte» quita la duración y los ajustes; en un corte que no está no pasa nada.
  assert.deepEqual(JSON.parse(JSON.stringify(conTransicion(largo, 0, '').cortes[0])), { t: 3 })
  const clipCorte = conTransicion(
    conTransicion(base, undefined, 'zoom', { dur: 1, params: { fuerza: 1 } }),
    undefined,
    ''
  )
  assert.deepEqual(
    [clipCorte.transicion, clipCorte.transicionDur, clipCorte.transicionParams],
    ['', undefined, undefined]
  )
  assert.equal(conTransicion(base, 7, 'zoom'), base)
})

test('22.D3: los ajustes de una unión cambian de uno en uno, y los de por defecto no se guardan', () => {
  const base = { ...ajusteBase(), cortes: [{ t: 3 }] }
  for (const j of [undefined, 0]) {
    const de = (a: typeof base) => (j === undefined ? a : a.cortes[j]) as AjusteClip
    let a = conTransicion(base, j, 'latigazo') as typeof base
    a = conTransicion(a, j, 'latigazo', { params: { dir: 'arriba' } }) as typeof base
    a = conTransicion(a, j, 'latigazo', { params: { fuerza: 0.8 } }) as typeof base
    a = conTransicion(a, j, 'latigazo', { dur: 0.7 }) as typeof base
    assert.deepEqual(de(a).transicionParams, { dir: 'arriba', fuerza: 0.8 })
    assert.equal(de(a).transicionDur, 0.7)
    a = conTransicion(a, j, 'latigazo', { params: { dir: 'izquierda' } }) as typeof base
    assert.deepEqual(de(a).transicionParams, { fuerza: 0.8 })
  }
})

test('22.D3: el agente escribe la duración del tipo al elegirlo, con `setTransition` y con `split`', () => {
  const { run, clip: c, corte } = conAcciones()
  assert.equal(run({ tipo: 'setTransition', clipId: 'esc-01', transicion: 'fadeblack' }).cambiado, true)
  assert.equal(c().transicionDur, 0.6)
  assert.equal(run({ tipo: 'setTransition', clipId: 'esc-01', transicion: 'fadeblack' }).cambiado, false)
  run({ tipo: 'setTransition', clipId: 'esc-01', transicion: 'fadeblack', transicionDur: 0.9 })
  run({ tipo: 'setTransition', clipId: 'esc-01', transicion: 'fadeblack' })
  assert.equal(c().transicionDur, 0.9)
  // Al cambiar de tipo, la de antes no se queda.
  run({ tipo: 'setTransition', clipId: 'esc-01', transicion: 'fadewhite' })
  assert.equal(c().transicionDur, 0.3)
  run({ tipo: 'setTransition', clipId: 'esc-01', transicion: '' })
  assert.deepEqual([c().transicion, c().transicionDur], ['', undefined])

  run({ tipo: 'setTransition', clipId: 'esc-01', transicion: 'fadeblack', corteEn: 3 })
  assert.deepEqual(corte(), { t: 3, transicion: 'fadeblack', transicionDur: 0.6 })
  run({ tipo: 'split', clipId: 'esc-01', t: 5, transicion: 'fadewhite' })
  assert.deepEqual(corte(1), { t: 5, transicion: 'fadewhite', transicionDur: 0.3 })
  // Un corte que ya está cambia de tipo con lo del nuevo, y pedirlo otra vez no cambia nada.
  run({ tipo: 'split', clipId: 'esc-01', t: 5, transicion: 'fadeblack' })
  assert.deepEqual(corte(1), { t: 5, transicion: 'fadeblack', transicionDur: 0.6 })
  assert.equal(run({ tipo: 'split', clipId: 'esc-01', t: 5, transicion: 'fadeblack' }).cambiado, false)
  assert.equal(run({ tipo: 'split', clipId: 'esc-01', t: 5 }).cambiado, false)
})

test('22.D3: `setTransition` y `split` guardan los ajustes de la transición y los sueltan al cambiar de tipo', () => {
  const { run, clip: c, corte } = conAcciones()
  const giro = { tipo: 'setTransition', clipId: 'esc-01', transicion: 'giro' } as const
  assert.equal(run({ ...giro, transicionParams: { dir: 'izquierda', fuerza: 0.9 } }).cambiado, true)
  assert.deepEqual(c().transicionParams, { dir: 'izquierda', fuerza: 0.9 })
  // Solo cambia lo pedido, y repetirlo no cambia nada.
  assert.equal(run({ ...giro, transicionParams: { curva: 'lineal' } }).cambiado, true)
  assert.deepEqual(c().transicionParams, { dir: 'izquierda', curva: 'lineal', fuerza: 0.9 })
  assert.equal(run({ ...giro, transicionParams: { fuerza: 0.9 } }).cambiado, false)
  run({ tipo: 'setTransition', clipId: 'esc-01', transicion: 'zoom' })
  assert.equal(c().transicionParams, undefined)

  const empuje = { tipo: 'setTransition', clipId: 'esc-01', transicion: 'empuje', corteEn: 3 } as const
  run({ ...empuje, transicionParams: { dir: 'abajo' } })
  assert.deepEqual(corte(), { t: 3, transicion: 'empuje', transicionParams: { dir: 'abajo' } })
  run({ ...empuje, transicion: '' })
  assert.deepEqual(corte(), { t: 3 })
  run({ tipo: 'split', clipId: 'esc-01', t: 5, transicion: 'latigazo', transicionParams: { dir: 'arriba' } })
  assert.deepEqual(corte(1), { t: 5, transicion: 'latigazo', transicionParams: { dir: 'arriba' } })
})

test('22.D3: un ajuste de transición que no vale se niega y dice qué vale', () => {
  const { run } = conAcciones()
  const negado = (transicion: string, transicionParams: unknown, dice: RegExp) => {
    const params = transicionParams as never
    assert.throws(
      () => run({ tipo: 'setTransition', clipId: 'esc-01', transicion, transicionParams: params }),
      dice,
      `setTransition ${transicion} ${JSON.stringify(transicionParams)}`
    )
    assert.throws(
      () => run({ tipo: 'split', clipId: 'esc-01', t: 5, transicion, transicionParams: params }),
      dice,
      `split ${transicion} ${JSON.stringify(transicionParams)}`
    )
  }
  negado('giro', { dir: 'arriba' }, /dir.*derecha, izquierda/)
  negado('empuje', { curva: 'rebote' }, /curva.*suave, lineal, pausada/)
  negado('zoom', { fuerza: 1.5 }, /fuerza.*0 a 1/)
  negado('zoom', { fuerza: '0.5' }, /fuerza.*0 a 1/)
  // Uno que ese tipo no lleva, o que no existe: dice cuáles lleva.
  negado('empuje', { fuerza: 0.5 }, /fuerza.*dir, curva/)
  negado('zoom', { dir: 'arriba' }, /dir.*curva, fuerza/)
  negado('zoom', { velocidad: 2 }, /velocidad.*curva, fuerza/)
  negado('fade', { curva: 'lineal' }, /no lleva ajustes/)
  negado('', { curva: 'lineal' }, /no lleva ajustes/)
  negado('zoom', 'fuerte', /objeto/)
  negado('zoomin', { fuerza: 1 }, /zoomin.*fade.*latigazo/)
})

test('una imagen encima se añade, se mueve, se recorta, se cambia y se quita por su id (15.J1)', () => {
  const clipsBase = [clip('esc-01')]
  let doc: RecortesDoc = { version: 2, clips: {} }
  const run = (accion: Parameters<typeof aplicarAccionTimeline>[1]) => {
    const r = aplicarAccionTimeline({ clipsBase, doc }, accion)
    doc = r.doc
    return r
  }
  const addMedia = (ruta: string, mas = {}) =>
    run({ tipo: 'addMedia', medio: 'imagenSuperpuesta', ruta, ...mas } as Parameters<typeof run>[0])
  const primera = addMedia('imagenes/logo.png')
  assert.equal(primera.id, 'img-1')
  const img1 = { id: 'img-1', src: 'imagenes/logo.png', desde: 0, x: 0.5, y: 0.5, ancho: 0.5, nombre: 'logo' }
  assert.deepEqual(doc.imagenes, [{ ...img1, hasta: SEGUNDOS_VIDEO.porDefecto }])
  assert.equal(doc.fuentes, undefined, 'no entra en la pista principal')
  assert.equal(addMedia('b.webp', { en: 2, duracion: 1.5 }).id, 'img-2')
  assert.equal(doc.imagenes?.[1].hasta, 3.5)

  // Mover la lleva con lo que dura; recortar cambia sus bordes. Repetir no cambia nada.
  assert.equal(run({ tipo: 'move', imagenId: 'img-2', desde: 4 }).cambiado, true)
  assert.equal(run({ tipo: 'move', imagenId: 'img-2', desde: 4 }).cambiado, false)
  assert.deepEqual([doc.imagenes?.[1].desde, doc.imagenes?.[1].hasta], [4, 5.5])
  run({ tipo: 'trim', imagenId: 'img-2', hasta: 5 })
  assert.deepEqual([doc.imagenes?.[1].desde, doc.imagenes?.[1].hasta], [4, 5])

  run({ tipo: 'setImage', imagenId: 'img-1', x: 0.25, ancho: 0.3, alto: 0.2, rotacion: 15, opacidad: 0.5, fadeIn: 1 })
  run({ tipo: 'setImage', imagenId: 'img-1', alto: null, fila: 2 })
  run({ tipo: 'setKeyframes', imagenId: 'img-1', keyframes: [{ t: 1, escala: 1.5, curva: 'suave' }, { t: 0 }] })
  assert.deepEqual(doc.imagenes?.[0], {
    ...img1,
    hasta: SEGUNDOS_VIDEO.porDefecto,
    x: 0.25,
    ancho: 0.3,
    rotacion: 15,
    opacidad: 0.5,
    fadeIn: 1,
    keyframes: [{ t: 0 }, { t: 1, escala: 1.5, curva: 'suave' }],
    fila: 2
  })
  // Otra acción cualquiera no las toca.
  const antes = doc.imagenes
  run({ tipo: 'setVolume', clipId: 'esc-01', volumen: 0.5 })
  assert.deepEqual(doc.imagenes, antes)
  assert.equal(run({ tipo: 'delete', imagenId: 'img-1' }).cambiado, true)
  assert.equal(run({ tipo: 'delete', imagenId: 'img-1' }).cambiado, false)
  assert.deepEqual(
    doc.imagenes?.map((im) => im.id),
    ['img-2']
  )
})

test('lo que no vale en una imagen encima se niega diciendo qué vale (15.J1)', () => {
  const imagen = { id: 'img-1', src: 'a.png', desde: 0, hasta: 2, x: 0.5, y: 0.5, ancho: 0.5 }
  const niega = (accion: object, porque: RegExp) =>
    assert.throws(
      () =>
        aplicarAccionTimeline(
          { clipsBase: [clip('esc-01')], doc: { version: 2, clips: {}, imagenes: [imagen] } },
          accion as Parameters<typeof aplicarAccionTimeline>[1]
        ),
      porque,
      JSON.stringify(accion)
    )
  const de = { imagenId: 'img-1' }
  niega({ tipo: 'addMedia', medio: 'imagenSuperpuesta', ruta: 'clips/a.mp4' }, /no es una imagen \(\.png, \.jpg/)
  niega({ tipo: 'addMedia', medio: 'imagenSuperpuesta', ruta: 'a.png', en: -1 }, /empieza en 0 o después/)
  niega({ tipo: 'addMedia', medio: 'imagenSuperpuesta', ruta: 'a.png', duracion: 0 }, /dura al menos 0\.1 s/)
  niega({ tipo: 'addMedia', medio: 'gif', ruta: 'a.gif' }, /«imagen», «audio» o «imagenSuperpuesta»/)
  niega({ tipo: 'setImage', ...de }, /cambia x, y, ancho, alto, rotacion, opacidad, fadeIn, fadeOut, fila/)
  niega({ tipo: 'setImage', ...de, color: 1 }, /no cambia `color`/)
  niega({ tipo: 'setImage', ...de, x: 7 }, /`x` no vale 7: va de -1 a 2/)
  niega({ tipo: 'setImage', ...de, rotacion: '90' }, /`rotacion` no vale "90": va de -180 a 180/)
  niega({ tipo: 'setImage', ...de, ancho: null }, /`ancho` no vale null: va de 0\.01 a 4/)
  niega({ tipo: 'setImage', imagenId: 'img-9', x: 0 }, /No existe la imagen encima «img-9»/)
  niega({ tipo: 'trim', ...de, hasta: 0 }, /dura al menos 0\.1 s/)
  niega({ tipo: 'trim', ...de }, /Falta `desde` o `hasta`/)
  niega({ tipo: 'move', ...de, desde: 'x' }, /empieza en 0 o después/)
  niega({ tipo: 'move', ...de, desde: 1, hasta: 2 }, /`trim`/)
  niega({ tipo: 'move', ...de }, /necesita `desde`/)
  niega({ tipo: 'setKeyframes', ...de }, /Falta `keyframes`/)
  niega({ tipo: 'setKeyframes', ...de, keyframes: [{ x: 0.1 }] }, /necesita `t`/)
  niega({ tipo: 'setKeyframes', ...de, keyframes: [{ t: 0, brillo: 0.2 }] }, /no lleva `brillo`: lleva t, x, y/)
  niega({ tipo: 'setKeyframes', ...de, keyframes: [{ t: 0, escala: 9 }] }, /`escala`.*de 0\.2 a 3/)
  niega({ tipo: 'setKeyframes', ...de, keyframes: [{ t: 0, curva: 'x' }] }, /`curva`.*suave/)
  niega({ tipo: 'trim' }, /`clipId`, `imagenId` o `efectoId`/)
})

/* ---------- Elegir una animación de clip (Spec 22.E2) ---------- */

const gruposDe = (kfs: KeyframeTransform[] | undefined) => [...new Set((kfs ?? []).map((k) => k.grupo ?? 'suelto'))]

test('22.E2: elegir una animación la pone con su duración, se suma a las que no chocan y quitarla deja lo demás', () => {
  const suelto: KeyframeTransform = { t: 1, rotacion: 10 }
  const base: AjusteClip = { ...ajusteBase(), keyframes: [suelto] }
  for (const { id } of ANIMACIONES_CLIP) {
    const con = conAnimacion(base, id, 3)
    assert.deepEqual(
      con.keyframes?.filter((k) => k.grupo),
      keyframesDeAnimacion(id, 3),
      id
    )
    // La que ya está queda como estaba: ni siquiera es un cambio. Quitarla deja el clip de antes.
    assert.equal(conAnimacion(con, id, 3), con)
    assert.deepEqual(conAnimacion(con, id, 3, { quitar: true }).keyframes, [suelto])
    assert.equal(conAnimacion(base, id, 3, { quitar: true }), base)
  }
  let a = ajusteBase() as AjusteClip
  for (const id of ['acercar', 'golpe', 'temblor', 'aparecer', 'desvanecer'] as const) a = conAnimacion(a, id, 3)
  assert.deepEqual(gruposDe(a.keyframes).sort(), ['acercar', 'aparecer', 'desvanecer', 'golpe', 'temblor'])
  // Alejar choca con las que mueven el tamaño: entra en su lugar, y al revés.
  a = conAnimacion(a, 'alejar', 3)
  assert.deepEqual(gruposDe(a.keyframes).sort(), ['alejar', 'desvanecer', 'temblor'])
  assert.deepEqual(gruposDe(conAnimacion(a, 'golpe', 3).keyframes).sort(), ['desvanecer', 'golpe', 'temblor'])
  // Sin ninguna, el clip se guarda como si nunca hubiera tenido.
  assert.equal(conAnimacion(conAnimacion(ajusteBase(), 'golpe', 3), 'golpe', 3, { quitar: true }).keyframes, undefined)
})

test('22.E2: la duración va de 0,1 s a lo que dura el bloque, y arrastrar el deslizador es un paso de deshacer', () => {
  const dura = (a: AjusteClip, id: GrupoAnimacion) => {
    const ts = (a.keyframes ?? []).filter((k) => k.grupo === id).map((k) => k.t)
    return Math.round((Math.max(...ts) - Math.min(...ts)) * 100) / 100
  }
  for (const { id } of ANIMACIONES_CLIP) {
    const a = conAnimacion(ajusteBase(), id, 3)
    for (const [pide, da] of [
      [0.02, 0.1],
      [1.3, 1.3],
      [9, 3]
    ])
      assert.equal(dura(conAnimacion(a, id, 3, { dur: pide }), id), da, `${id} ${pide}`)
    assert.equal(dura(conAnimacion(ajusteBase(), id, 3, { dur: 0.8 }), id), 0.8, id)
  }

  const foto: SnapshotEdicion = { ajustes: { 'esc-01': conAnimacion(ajusteBase(), 'golpe', 3) }, orden: [], audios: [] }
  let e = editorClipsReducer(estadoInicialEditor(), { type: 'INIT', proyecto: 'p', snapshot: foto })
  e = editorClipsReducer(e, { type: 'ARRASTRE_INICIO' })
  for (const dur of [0.5, 0.9, 1.4])
    e = editorClipsReducer(e, {
      type: 'ARRASTRE_MOVER',
      fn: (p) => ({ ...p, ajustes: { 'esc-01': conAnimacion(p.ajustes['esc-01'], 'golpe', 3, { dur }) } })
    })
  e = editorClipsReducer(e, { type: 'ARRASTRE_FIN' })
  assert.equal(dura(e.present.ajustes['esc-01'], 'golpe'), 1.4)
  e = editorClipsReducer(e, { type: 'UNDO' })
  assert.equal(dura(e.present.ajustes['esc-01'], 'golpe'), 0.4)
})

test('22.E2: `setAnimation` pone, cambia y quita una animación, con el largo del bloque donde suena', () => {
  // `esc-01` dura 8 s y se parte en 3: Golpe suena en los 3 primeros y Desvanecer en los 5 últimos.
  const { run, clip: c } = conAcciones()
  const poner = (animacion: GrupoAnimacion, mas: object = {}) =>
    run({ tipo: 'setAnimation', clipId: 'esc-01', animacion, ...mas })
  assert.ok(TIPOS_ACCION.has('setAnimation'))
  assert.equal(poner('golpe').cambiado, true)
  assert.deepEqual(c().keyframes, keyframesDeAnimacion('golpe', 3))
  assert.equal(poner('golpe').cambiado, false)
  assert.equal(poner('golpe', { dur: 3 }).cambiado, true)
  assert.throws(() => poner('golpe', { dur: 3.5 }), /0,1 a 3 s/)
  assert.equal(poner('desvanecer', { dur: 5 }).cambiado, true)
  assert.throws(() => poner('desvanecer', { dur: 5.5 }), /0,1 a 5 s/)
  // Una que choca sale, y la respuesta lo dice.
  assert.match(poner('alejar').detalle, /Golpe/)
  assert.deepEqual(gruposDe(c().keyframes).sort(), ['alejar', 'desvanecer'])
  assert.equal(poner('alejar', { quitar: true }).cambiado, true)
  assert.equal(poner('alejar', { quitar: true }).cambiado, false)
  poner('desvanecer', { quitar: true })
  assert.equal(c().keyframes, undefined)
})

test('22.E2: una animación que no vale se niega y dice qué vale', () => {
  const { run } = conAcciones()
  const negado = (mas: object, dice: RegExp) =>
    assert.throws(
      () => run({ tipo: 'setAnimation', clipId: 'esc-01', animacion: 'golpe', ...mas } as never),
      dice,
      JSON.stringify(mas)
    )
  negado({ animacion: 'rebote' }, /rebote.*acercar, alejar, golpe, temblor, aparecer, desvanecer/)
  negado({ animacion: undefined }, /acercar, alejar/)
  for (const dur of [0, 0.05, -1, '1', Number.NaN]) negado({ dur }, /dur.*0,1 a 3 s/)
  negado({ quitar: 'si' }, /quitar.*true/)
  negado({ clipId: 'esc-09' }, /esc-09/)
})

test('22.E2: mover, duplicar, recortar o acelerar un clip conserva sus animaciones como se guardaron', () => {
  const { run, clip: c } = conAcciones({ 'esc-01': {} } as never)
  run({ tipo: 'setAnimation', clipId: 'esc-01', animacion: 'acercar' })
  run({ tipo: 'setAnimation', clipId: 'esc-01', animacion: 'desvanecer' })
  const puestas = c().keyframes
  run({ tipo: 'move', clipId: 'esc-01', indice: 1 })
  run({ tipo: 'trim', clipId: 'esc-01', hasta: 1 })
  run({ tipo: 'setSpeed', clipId: 'esc-01', velocidad: 2 })
  const { doc } = run({ tipo: 'duplicate', clipId: 'esc-01', nuevoId: 'esc-01~dup1' })
  assert.deepEqual(doc.clips['esc-01'].keyframes, puestas)
  assert.deepEqual(doc.clips['esc-01~dup1'].keyframes, puestas)
})
