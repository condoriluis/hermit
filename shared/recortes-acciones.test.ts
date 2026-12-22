import test from 'node:test'
import assert from 'node:assert/strict'
import {
  aplicarAccionTimeline,
  cortarAudioEnEdicion,
  enlazarAudioEnEdicion,
  exportNegado,
  parchearAudioEnEdicion,
  pideRender,
  quitarAudiosEnEdicion,
  recortarAudioEnEdicion,
  separarAudioEnEdicion
} from './recortes-acciones.ts'
import {
  type AjusteClip,
  type ClipRecorte,
  durPista,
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
