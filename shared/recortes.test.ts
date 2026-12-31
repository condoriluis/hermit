import assert from 'node:assert/strict'
import test from 'node:test'
import { ponerIdioma } from './idioma.ts'
import {
  AUDIO_INSERTADO,
  ajustesDeGanancia,
  argsSoloAudio,
  audioAlInsertar,
  FUNDIDO_AL_FINAL,
  PASO_GANANCIA,
  gananciaAlFinal,
  normalizarSoloAudio,
  salidaDeAudio,
  type AjusteClip,
  type ClipRecorte,
  cajaDeImagen,
  calcularPosiciones,
  cambioDeCapa,
  capaCambiada,
  durPista,
  editarLineaVoz,
  factorDucking,
  type LineaEnMp4,
  lineasDeVoz,
  limpiarAudio,
  enOrdenDeDibujo,
  type ImagenEncima,
  largoDelProyecto,
  normalizarImagenes,
  normalizarSubtitulos,
  normalizarTextos,
  type PistaAudio,
  piezasDeAudio,
  cajasDePiezas,
  lugarDe,
  noCabeLaFila,
  piezasConSaltos,
  seTapan,
  piezasDeTexto,
  rangosDeVoz,
  tiemposDeVoz,
  tipoDePieza,
  VOZ_ENTRE_LINEAS,
  VOZ_INICIO,
  type VocesProyecto,
  vocesDelElenco,
  vozEn,
  conFuentesDeclaradas,
  duracionesDe,
  type FuenteDeclarada,
  nombraClip,
  renombrarClip,
  sinExportPropio,
  soloDelClip,
  hastaAlInsertar,
  idDeFuenteNueva,
  normalizarFuentes,
  normalizarOrden,
  normalizarRecortes,
  rutaDeFuente,
  serializarRecortes,
  topeDeFuente,
  tramosDe,
  ajusteBase,
  anclarKeyframes,
  animacionesQueChocan,
  anclarSubtitulo,
  ANIMACIONES_CLIP,
  aplicarAnimacion,
  bloquesDe,
  curvaAnim,
  DURACION_POR_TRANSICION,
  duracionAlElegir,
  duracionTransicion,
  interpolarTransform,
  type GrupoAnimacion,
  duracionAnimacion,
  keyframesDeAnimacion,
  keyframesDeBloque,
  largoDeAnimacion,
  type KeyframeTransform,
  limpiarAjuste,
  MIN_LINEA_SUB,
  normalizarParamsTransicion,
  proyectarSubtitulos,
  quitarAnimacion,
  repartirPalabras,
  retemporizarAnimacion,
  segmentosDeVoz,
  type SubtituloItem,
  subtitulosDeClips,
  subtitulosTrasEdicion,
  TRANSICIONES,
  TRANSICIONES_MENU,
  TRANSICIONES_UI,
  avisoDeEscenas,
  leerEscenaDistinta,
  leerMotivo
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

const pista = (p: Partial<PistaAudio> & Pick<PistaAudio, 'id' | 'inicio' | 'fin' | 'en'>): PistaAudio => ({
  nombre: p.id,
  src: `audio/${p.id}.wav`,
  volumen: 1,
  silencio: false,
  fadeIn: 0,
  fadeOut: 0,
  ...p
})

test('una pista con velocidad dura en la línea lo que su tramo entre la velocidad, y se guarda', () => {
  assert.equal(durPista({ inicio: 2, fin: 6, velocidad: 2 }), 2)
  assert.equal(durPista({ inicio: 2, fin: 6 }), 4)
  assert.equal(durPista({ inicio: 2, fin: 0, velocidad: 2 }), 0)
  assert.equal(limpiarAudio({ id: 'a', src: 'x.wav', inicio: 0, fin: 4, en: 1, velocidad: 2 })?.velocidad, 2)
  // 1× no se escribe; fuera de 0,25–4 se recorta como la del clip.
  assert.equal(limpiarAudio({ id: 'a', src: 'x.wav', inicio: 0, fin: 4, en: 1, velocidad: 1 })?.velocidad, undefined)
  assert.equal(limpiarAudio({ id: 'a', src: 'x.wav', inicio: 0, fin: 4, en: 1, velocidad: 9 })?.velocidad, 4)
})

test('el audio enlazado de cada clip sigue a su imagen: velocidad, quita, orden y borrar', () => {
  const clips = [clip('esc-01', 8), clip('esc-02', 6)]
  const ajustes: Record<string, Partial<AjusteClip>> = { 'esc-02': { velocidad: 2, quita: [[1, 2]] } }
  const piezas = (aj: Record<string, Partial<AjusteClip>>, orden?: string[]) =>
    piezasDeAudio(calcularPosiciones(clips, aj, orden)).map((p) => [p.nombre, p.inicio, p.fin, p.en, p.velocidad])
  // A 2× cada tramo de esc-02 dura la mitad en la línea: 0,5 s y 2 s.
  assert.deepEqual(piezas(ajustes), [
    ['esc-01', 0, 8, 0, 1],
    ['esc-02', 0, 1, 8, 2],
    ['esc-02', 2, 6, 8.5, 2]
  ])
  // Moverlo (reordenar) mueve su audio con él.
  assert.deepEqual(piezas(ajustes, ['esc-02', 'esc-01']), [
    ['esc-02', 0, 1, 0, 2],
    ['esc-02', 2, 6, 0.5, 2],
    ['esc-01', 0, 8, 2.5, 1]
  ])
  // Recortarlo recorta su audio.
  assert.deepEqual(piezas({ ...ajustes, 'esc-01': { hasta: 5 } }).slice(0, 2), [
    ['esc-01', 0, 5, 0, 1],
    ['esc-02', 0, 1, 5, 2]
  ])
  // Borrarlo entero (todo en `quita`) se lleva su audio.
  assert.deepEqual(piezas({ ...ajustes, 'esc-01': { quita: [[0, 8]] } }), [
    ['esc-02', 0, 1, 0, 2],
    ['esc-02', 2, 6, 0.5, 2]
  ])
  // Un fotograma congelado no suena (`unir.py` le pone silencio): no tiene audio.
  assert.deepEqual(
    piezas({ 'esc-01': { congelarEn: 1, hasta: 2 } }).map((p) => p[0]),
    ['esc-02']
  )
})

test('una pista al revés se guarda como tal solo si es el audio de un clip y tiene su tramo', () => {
  const a = { id: 'a', src: 'x.mp4', inicio: 1, fin: 4, en: 1, origenClip: 'esc-01', reversa: true }
  assert.equal(limpiarAudio(a)?.reversa, true)
  // Sin el campo (lo que separaba el Editor hasta la issue 343) suena hacia delante, y no se le añade nada.
  for (const otra of [
    { ...a, reversa: undefined },
    { ...a, reversa: 'sí' },
    { ...a, origenClip: undefined },
    { ...a, fin: 0 }
  ])
    assert.ok(!('reversa' in (limpiarAudio(otra) ?? {})), JSON.stringify(otra))
})

test('el audio enlazado de un clip al revés cae donde suena: el último tramo primero, bloque a bloque', () => {
  const clips = [clip('esc-01', 8), clip('esc-02', 6)]
  const piezas = (a: Partial<AjusteClip>) => {
    const ajustes = { 'esc-02': { reversa: true, ...a } }
    return piezasDeAudio(calcularPosiciones(clips, ajustes), ajustes)
      .filter((p) => p.nombre === 'esc-02')
      .map((p) => [p.inicio, p.fin, p.en, p.velocidad, p.reversa])
  }
  assert.deepEqual(piezas({ velocidad: 2, quita: [[1, 2]] }), [
    [2, 6, 8, 2, true],
    [0, 1, 10, 2, true]
  ])
  // Partido en dos bloques, cada uno se da la vuelta en su sitio.
  assert.deepEqual(piezas({ cortes: [{ t: 4 }], quita: [[1, 2]] }), [
    [2, 4, 8, 1, true],
    [0, 1, 10, 1, true],
    [4, 6, 11, 1, true]
  ])
  // Con `audioOffset`, el silencio del principio de la fuente queda al final; el de su final, al principio.
  assert.deepEqual(piezas({ audioOffset: 1 }), [[0, 5, 8, 1, true]])
  assert.deepEqual(piezas({ audioOffset: -1 }), [[1, 6, 9, 1, true]])
})

test('las líneas de voz de un clip al revés caen donde suenan, igual enlazado que separado', () => {
  const clips = [{ ...clip('esc-01', 6), voz: 'revision/esc-01-voz.mp4' }]
  const voces = { personajes: { Ana: 'v' }, escenas: { 'esc-01': [{ quien: 'Ana', texto: 'Hola.' }] } }
  const mp4 = { 'esc-01': [{ voz: 'v', texto: 'Hola.', dur: 1 }] }
  const ajustes = { 'esc-01': { reversa: true, velocidad: 2 } }
  // La línea va de 0,3 a 1,3 de la fuente: al revés y a 2×, de (6 − 1,3) / 2 a (6 − 0,3) / 2.
  const tramos = [{ en: 2.35, fin: 2.85 }]
  assert.deepEqual(lineasDeVoz(calcularPosiciones(clips, ajustes), ajustes, voces, mp4)[0].tramos, tramos)
  const separado = { 'esc-01': { ...ajustes['esc-01'], audioSeparado: true } }
  const p = pista({ id: 'p', inicio: 0, fin: 6, en: 0, velocidad: 2, origenClip: 'esc-01', reversa: true })
  assert.deepEqual(lineasDeVoz(calcularPosiciones(clips, separado), separado, voces, mp4, [p])[0].tramos, tramos)
})

test('una sola regla de ducking: la música baja bajo la voz, la voz nunca bajo sí misma y los sonidos no bajan', () => {
  const clips = [clip('esc-01', 4), clip('esc-02', 4), clip('esc-03', 4)]
  // esc-02 va muda; el audio de esc-03 está separado (su pista es la voz que suena en 8–12).
  const ajustes: Record<string, Partial<AjusteClip>> = {
    'esc-02': { silencio: true },
    'esc-03': { audioSeparado: true, silencio: true, volumen: 0 }
  }
  const voz = pista({ id: 'sep-esc-03', inicio: 0, fin: 4, en: 8, origenClip: 'esc-03', ducking: 0.65 })
  const musica = pista({ id: 'musica', inicio: 0, fin: 30, en: 0, ducking: 0.65 })
  const sonido = pista({ id: 'golpe', inicio: 0, fin: 1, en: 1 })
  const rangos = rangosDeVoz(calcularPosiciones(clips, ajustes), ajustes, [voz, musica, sonido])
  assert.deepEqual(rangos, [
    [0, 4],
    [8, 12]
  ])
  assert.equal(vozEn(2, rangos), true)
  assert.equal(vozEn(6, rangos), false, 'esc-02 va muda: ahí no hay voz')
  assert.equal(vozEn(9, rangos), true, 'la voz separada también es voz')
  // La música baja su ducking bajo la voz, y vuelve fuera de ella.
  assert.equal(factorDucking(musica, vozEn(2, rangos)), 0.35)
  assert.equal(factorDucking(musica, vozEn(6, rangos)), 1)
  // La voz separada nunca baja, ni bajo su propio tramo, aunque traiga ducking.
  assert.equal(factorDucking(voz, vozEn(9, rangos)), 1)
  // Un sonido entra sin ducking: suena tal cual.
  assert.equal(factorDucking(sonido, vozEn(1.5, rangos)), 1)
  // El tope de `unir.py` (0,95).
  assert.equal(factorDucking({ ducking: 2 }, true), 0.05)
  // Con la pista de audio entera silenciada, no hay voz.
  assert.deepEqual(rangosDeVoz(calcularPosiciones(clips, ajustes), ajustes, [voz], { silencio: true }), [])
  // Una voz separada callada tampoco cuenta.
  assert.deepEqual(
    rangosDeVoz(calcularPosiciones(clips, ajustes), ajustes, [{ ...voz, silencio: true }]).map((r) => r[0]),
    [0]
  )
})

test('una imagen de la pista principal calla: la música no baja bajo ella, y bajo un clip con voz sí', () => {
  // 15.H: la imagen es un cuadro quieto con silencio en `unir.py`, así que su bloque no es voz.
  const imagen: ClipRecorte = { ...clip('imagen-1', 3), ruta: 'img/foto.png', tipo: 'imagen', hasta: 3 }
  const clips = [clip('esc-01', 4), imagen, clip('esc-02', 4)]
  const ajustes: Record<string, Partial<AjusteClip>> = { 'imagen-1': { hasta: 3 } }
  const musica = pista({ id: 'musica', inicio: 0, fin: 30, en: 0, ducking: 0.65 })
  const rangos = rangosDeVoz(calcularPosiciones(clips, ajustes), ajustes, [musica])
  assert.deepEqual(rangos, [
    [0, 4],
    [7, 11]
  ])
  assert.equal(factorDucking(musica, vozEn(5.5, rangos)), 1, 'bajo la imagen la música suena entera')
  assert.equal(factorDucking(musica, vozEn(2, rangos)), 0.35, 'bajo un clip con voz baja')
  assert.equal(factorDucking(musica, vozEn(9, rangos)), 0.35)
})

test('las líneas de voz van donde las pone voz_tts.py: INICIO, ENTRE_LINEAS y lo que dura cada WAV', () => {
  assert.equal(VOZ_INICIO, 0.3)
  assert.equal(VOZ_ENTRE_LINEAS, 0.35)
  // 0,3 + 1,5 + 0,35 = 2,15; la última no pasa del final del clip.
  assert.deepEqual(tiemposDeVoz([1.5, 2, 4], 7), [
    [0.3, 1.8],
    [2.15, 4.15],
    [4.5, 7]
  ])
})

/** Una escena con tres líneas, todas en el MP4 de su voz (1 s, 2 s y 1 s). */
const voces = (): VocesProyecto => ({
  personajes: { Ana: 'voz-a', Beto: 'voz-b' },
  escenas: {
    'esc-02': [
      { quien: 'Ana', texto: 'Hola.' },
      { quien: 'Beto', texto: '¿Qué tal?' },
      { quien: 'Ana', texto: 'Bien.' }
    ]
  }
})
const enMp4 = {
  'esc-02': [
    { voz: 'voz-a', texto: 'Hola.', dur: 1 },
    { voz: 'voz-b', texto: '¿Qué tal?', dur: 2 },
    { voz: 'voz-a', texto: 'Bien.', dur: 1 }
  ]
}

test('cada línea de voz en su segundo de salida: tras los recortes, la velocidad y el orden', () => {
  const clips = [clip('esc-01', 4), clip('esc-02', 8)]
  const tramos = (aj: Record<string, Partial<AjusteClip>>, orden?: string[]) =>
    lineasDeVoz(calcularPosiciones(clips, aj, orden), aj, voces(), enMp4).map((l) => [
      l.indice,
      l.quien,
      l.tramos.map((t) => [t.en, t.fin])
    ])
  // En la fuente: 0,3–1,3; 1,65–3,65; 4–5. esc-02 empieza en el segundo 4.
  assert.deepEqual(tramos({}), [
    [0, 'Ana', [[4.3, 5.3]]],
    [1, 'Beto', [[5.65, 7.65]]],
    [2, 'Ana', [[8, 9]]]
  ])
  // Primero en el orden, a 2× y sin su primer segundo: la línea 0 pierde lo que cae antes de `desde`.
  assert.deepEqual(tramos({ 'esc-02': { desde: 1, velocidad: 2 } }, ['esc-02', 'esc-01']), [
    [0, 'Ana', [[0, 0.15]]],
    [1, 'Beto', [[0.325, 1.325]]],
    [2, 'Ana', [[1.5, 2]]]
  ])
  // Un `quita` en medio de la línea 1 la parte en dos tramos; una línea que cae entera fuera no tiene tramos.
  assert.deepEqual(tramos({ 'esc-02': { quita: [[2, 3]], hasta: 3.9 } }), [
    [0, 'Ana', [[4.3, 5.3]]],
    [
      1,
      'Beto',
      [
        [5.65, 6],
        [6, 6.65]
      ]
    ],
    [2, 'Ana', []]
  ])
})

test('con el audio separado, cada línea va con la pista separada de su voz, aunque se haya movido', () => {
  const clips = [clip('esc-01', 4), clip('esc-02', 8)]
  const aj: Record<string, Partial<AjusteClip>> = { 'esc-02': { audioSeparado: true, silencio: true, volumen: 0 } }
  const pos = calcularPosiciones(clips, aj)
  // La voz de esc-02 separada en dos pistas: la primera movida 2 s antes, la segunda a 2× (dura la mitad).
  const audios = [
    { origenClip: 'esc-02', inicio: 0, fin: 2, en: 2 },
    { origenClip: 'esc-02', inicio: 2, fin: 8, en: 10, velocidad: 2 },
    { origenClip: 'esc-01', inicio: 0, fin: 4, en: 0 }
  ]
  assert.deepEqual(
    lineasDeVoz(pos, aj, voces(), enMp4, audios).map((l) => [l.indice, l.tramos.map((t) => [t.en, t.fin])]),
    [
      [0, [[2.3, 3.3]]],
      [
        1,
        [
          [3.65, 4],
          [10, 10.825]
        ]
      ],
      [2, [[11, 11.5]]]
    ]
  )
  // Sin las pistas, una escena separada no tiene dónde sonar.
  assert.deepEqual(
    lineasDeVoz(pos, aj, voces(), enMp4).map((l) => l.tramos),
    [[], [], []]
  )
})

test('una línea cambiada queda «sin regenerar» hasta que el MP4 de su voz la lleva', () => {
  const clips = [clip('esc-02', 8)]
  const pos = calcularPosiciones(clips, {})
  const sin = (v: VocesProyecto, mp4: Record<string, LineaEnMp4[]> = enMp4) =>
    lineasDeVoz(pos, {}, v, mp4).map((l) => l.sinRegenerar)
  assert.deepEqual(sin(voces()), [false, false, false])
  // Otro texto: solo esa. Los espacios de los bordes no cuentan (`strip()` de voz_tts.py).
  const v = voces()
  v.escenas['esc-02'][1] = { quien: 'Beto', texto: '¿Y tú?' }
  v.escenas['esc-02'][0] = { quien: 'Ana', texto: '  Hola. ' }
  assert.deepEqual(sin(v), [false, true, false])
  // Otra voz para Ana: sus dos líneas, en todas las escenas.
  assert.deepEqual(sin({ ...voces(), personajes: { Ana: 'voz-c', Beto: 'voz-b' } }), [true, false, true])
  // Sin MP4 armado, ninguna suena todavía. La que sigue sin regenerar ocupa el lugar de lo que suena en él.
  assert.deepEqual(sin(voces(), {}), [true, true, true])
  const l = lineasDeVoz(pos, {}, v, enMp4)[1]
  assert.deepEqual([l.inicio, l.fin], [1.65, 3.65])
})

test('editar una línea de voz: texto, quién la dice y la voz del personaje, sin inventar personajes ni voces', () => {
  const v = voces()
  const texto = editarLineaVoz(v, 'esc-02', 1, { texto: '  ¿Y tú? ' })
  assert.deepEqual(texto.escenas['esc-02'][1], { quien: 'Beto', texto: '¿Y tú?' })
  assert.deepEqual(v.escenas['esc-02'][1].texto, '¿Qué tal?', 'no toca el original')
  assert.deepEqual(editarLineaVoz(v, 'esc-02', 1, { quien: 'Ana' }).escenas['esc-02'][1].quien, 'Ana')
  // La voz es del personaje: cambia en todas sus líneas y escenas.
  assert.deepEqual(editarLineaVoz(v, 'esc-02', 0, { voz: 'voz-b' }).personajes, { Ana: 'voz-b', Beto: 'voz-b' })
  assert.throws(() => editarLineaVoz(v, 'esc-02', 0, { voz: 'otra' }), /voz/)
  // Una voz que ya no usa nadie pero aún suena en el MP4 (para deshacer «darle a Ana la voz de Beto»).
  const conocidas = vocesDelElenco({ ...v, personajes: { Ana: 'voz-b', Beto: 'voz-b' } }, enMp4)
  assert.deepEqual(conocidas, ['voz-a', 'voz-b'])
  assert.equal(
    editarLineaVoz({ ...v, personajes: { Ana: 'voz-b', Beto: 'voz-b' } }, 'esc-02', 0, { voz: 'voz-a' }, conocidas)
      .personajes.Ana,
    'voz-a'
  )
  assert.throws(() => editarLineaVoz(v, 'esc-02', 0, { quien: 'Carla' }), /Carla/)
  assert.throws(() => editarLineaVoz(v, 'esc-02', 3, { texto: 'x' }), /línea/)
  assert.throws(() => editarLineaVoz(v, 'esc-09', 0, { texto: 'x' }), /esc-09/)
  assert.throws(() => editarLineaVoz(v, 'esc-02', 0, { texto: '  ' }), /texto/)
  // Sin cambios devuelve el mismo objeto.
  assert.equal(editarLineaVoz(v, 'esc-02', 0, { texto: 'Hola.' }), v)
})

// Spec 15.O (issue 171): el contrato de las capas que declara un estilo.
test('tipoDePieza: cada nombre de la tabla tiene su tipo, y lo que no está en ella no tiene ninguno', () => {
  assert.equal(tipoDePieza('textos'), 'texto')
  assert.equal(tipoDePieza('puesto'), 'texto')
  assert.equal(tipoDePieza('subtitulos'), 'subtitulo')
  assert.equal(tipoDePieza('tarjeta'), 'tarjeta')
  assert.equal(tipoDePieza('fondo'), 'material')
  assert.equal(tipoDePieza('flash'), 'adorno')
  assert.equal(tipoDePieza('inventada'), undefined)
  assert.equal(tipoDePieza(undefined), undefined)
  // Las claves del prototipo de un objeto no son piezas.
  assert.equal(tipoDePieza('toString'), undefined)
})

test('normalizarTextos: la capa de una fila declarada pasa, y las de referencia no le quitan sitio a las propias', () => {
  const [tarjeta, material, mal, propia] = normalizarTextos([
    { id: 'c1', texto: 'Caso', desde: 0, hasta: 1, ref: true, capa: 'tarjeta' },
    { id: 'v2', texto: 'clip.mp4', desde: 0, hasta: 1, ref: true, capa: 'material' },
    { id: 'c3', texto: 'x', desde: 0, hasta: 1, ref: true, capa: 'adorno' },
    { id: 't4', texto: 'Mío', desde: 0, hasta: 1, capa: 'tarjeta' }
  ])
  assert.equal(tarjeta.capa, 'tarjeta')
  assert.equal(material.capa, 'material')
  // Un adorno no es fila, y un texto propio no tiene capa declarada.
  assert.equal(mal.capa, undefined)
  assert.equal(propia.capa, undefined)
  // Un video del motor trae muchas filas de referencia: las 40 propias siguen entrando detrás de ellas.
  const refs = Array.from({ length: 60 }, (_, i) => ({ id: `c${i}`, texto: 'ref', desde: 0, hasta: 1, ref: true }))
  const propias = Array.from({ length: 40 }, (_, i) => ({ id: `t${i}`, texto: 'mío', desde: 0, hasta: 1 }))
  const todas = normalizarTextos([...refs, ...propias])
  assert.equal(todas.filter((t) => !t.ref).length, 40)
  assert.equal(todas.filter((t) => t.ref).length, 60)
  const subs = normalizarSubtitulos([
    ...Array.from({ length: 210 }, (_, i) => ({ id: `c${i}`, texto: 'ref', inicio: i, fin: i + 1, ref: true })),
    { id: 'sub-mio', texto: 'mío', inicio: 0, fin: 1 }
  ])
  assert.ok(subs.some((s) => s.id === 'sub-mio'))
})

// Spec 15.P (issue 173): las capas editables del estilo, con sus palabras y sus tiempos.

test('las piezas de texto de una capa: cada texto visible de su HTML, en orden y sin entidades', () => {
  assert.deepEqual(piezasDeTexto('<div class="t">ÚLTIMA&nbsp;HORA</div>'), ['ÚLTIMA HORA'])
  assert.deepEqual(piezasDeTexto('<div><span class="w">HOLA</span> <span class="w">MUNDO</span></div>'), [
    'HOLA',
    'MUNDO'
  ])
  // Un hueco vacío (un brillo, una línea) no es pieza; las entidades de Python (`&#x27;`) se leen.
  assert.deepEqual(
    piezasDeTexto('<div class="pill"><span><i class="b"></i>DON&#x27;T &amp; GO</span></div><div class="l"></div>'),
    ["DON'T & GO"]
  )
  assert.deepEqual(piezasDeTexto('<div>A</div><div>B &lt;C&gt;</div>'), ['A', 'B <C>'])
  assert.deepEqual(piezasDeTexto(42), [])
})

test('las piezas con sus saltos (issue 186): las mismas piezas, con los renglones que se ven', () => {
  // La tarjeta del expediente parte sus renglones con `\n` (su `pre-line`): el campo del Editor los trae.
  const tarjeta = '<div class="q">11:42 PM\nMARTES</div><div class="s">  CASO   4 </div>'
  assert.deepEqual(piezasConSaltos(tarjeta), ['11:42 PM\nMARTES', 'CASO 4'])
  // La huella sigue leyendo las mismas piezas en una línea: los cambios guardados antes siguen cayendo en su capa.
  assert.deepEqual(piezasDeTexto(tarjeta), ['11:42 PM MARTES', 'CASO 4'])
  // Los espacios alrededor de un salto y los saltos repetidos son uno; un salto en el borde no cuenta.
  assert.deepEqual(piezasConSaltos('<b>\n A \n\n  B&nbsp;C \n</b><i>\n</i>'), ['A\nB C'])
  for (const html of [tarjeta, '<div><span>HOLA</span> <span>YA</span></div>', '<i></i>', '', 7])
    assert.equal(piezasConSaltos(html).length, piezasDeTexto(html).length)
})

test('la caja de cada pieza y dónde va la capa (issue 186)', () => {
  const html =
    '<div class="t" style="top:845px;font-size:58px" data-caja="994 58 0.48 1">HOY 2X1</div>' +
    '<div class="raya"></div><div class="s" style="top:1024px" data-caja="994 38 0.64 2"><b>SOLO</b> ESTA</div>' +
    '<p>SIN CAJA</p>'
  assert.deepEqual(cajasDePiezas(html), [
    { ancho: 994, tam: 58, em: 0.48, renglones: 1 },
    { ancho: 994, tam: 38, em: 0.64, renglones: 2 },
    { ancho: 994, tam: 38, em: 0.64, renglones: 2 },
    null
  ])
  assert.equal(cajasDePiezas(html).length, piezasDeTexto(html).length)
  // Dónde la dibuja el estilo: la posición que declara el elemento de fuera, en orden, sin la letra ni lo demás.
  assert.equal(lugarDe(html), 'top:845px')
  assert.equal(
    lugarDe('<div class="k" style="font-size:84px; transform:translateY(-50%) ;top:50%"><span>A</span></div>'),
    'top:50%;transform:translateY(-50%)'
  )
  assert.equal(lugarDe('<div class="k">A</div>'), '')
  assert.equal(lugarDe(7), '')
})

test('una fila editada que no cabe ni en la letra mínima (issue 186)', () => {
  const caja = { ancho: 1000, tam: 100, em: 0.5, renglones: 1 }
  const estilo = { texto: 'CORTO', desde: 0, hasta: 2 }
  // Sin cambios no se mide: es como la dejó el director.
  assert.equal(noCabeLaFila({ texto: 'CORTO', estilo, cajas: [caja] }), false)
  assert.equal(noCabeLaFila({ texto: 'X'.repeat(26), estilo, cajas: [caja] }), false)
  assert.equal(noCabeLaFila({ texto: 'X'.repeat(40), estilo, cajas: [caja] }), true)
  // Un salto escrito es un renglón más: en una caja de uno, no cabe.
  assert.equal(noCabeLaFila({ texto: 'UNO\nDOS', estilo, cajas: [caja] }), true)
  // Sin caja (un proyecto declarado antes), nunca.
  assert.equal(noCabeLaFila({ texto: 'X'.repeat(40), estilo }), false)
  // En una tarjeta, cada texto con la suya; solo cuenta el que cambió.
  const tarjeta = {
    texto: '',
    textos: ['HOY', 'X'.repeat(40)],
    estilo: { texto: '', desde: 0, hasta: 2, textos: ['HOY 2X1', 'X'.repeat(40)] },
    cajas: [caja, caja]
  }
  assert.equal(noCabeLaFila(tarjeta), false)
  assert.equal(noCabeLaFila({ ...tarjeta, textos: ['X'.repeat(41), 'X'.repeat(40)] }), true)
  // Una línea de subtítulos va en un renglón: su salto es un espacio.
  assert.equal(noCabeLaFila({ texto: 'UNO\nDOS', estilo, cajas: [caja], subtitulo: true }), false)
})

test('dos capas del estilo que se tapan: el mismo tipo, el mismo lugar y a la vez (issue 186)', () => {
  const fila = (id: string, tipo: string, lugar: string, desde: number, hasta: number) => ({
    id,
    tipo,
    lugar,
    desde,
    hasta
  })
  // Un subtítulo alargado sobre el siguiente, en el mismo lugar.
  assert.deepEqual(
    [...seTapan([fila('a', 'subtitulo', 'bottom:400px', 0, 2.5), fila('b', 'subtitulo', 'bottom:400px', 2, 3)])].sort(),
    ['a', 'b']
  )
  // Uno detrás del otro, sin tocarse: nada.
  assert.equal(
    seTapan([fila('a', 'subtitulo', 'bottom:400px', 0, 2), fila('b', 'subtitulo', 'bottom:400px', 2, 3)]).size,
    0
  )
  // Otro lugar (el karaoke del centro y el de abajo), u otro tipo: nada.
  assert.equal(seTapan([fila('a', 'subtitulo', 'bottom:384px', 0, 3), fila('b', 'subtitulo', 'top:50%', 1, 2)]).size, 0)
  assert.equal(seTapan([fila('a', 'texto', 'top:9px', 0, 3), fila('b', 'tarjeta', 'top:9px', 1, 2)]).size, 0)
  // Dos títulos del mismo tipo aunque sean de piezas distintas (un puesto y un titular), y uno sin lugar no cuenta.
  assert.deepEqual(
    [
      ...seTapan([
        fila('a', 'texto', 'top:9px', 0, 3),
        fila('b', 'texto', 'top:9px', 1, 2),
        fila('c', 'texto', '', 0, 3)
      ])
    ].sort(),
    ['a', 'b']
  )
})

test('el cambio de una capa: solo lo que tiene su tipo, y lo demás se ignora sin fallar', () => {
  assert.deepEqual(cambioDeCapa({ texto: '  Hola  ', f0: 3, f1: 40 }), { texto: 'Hola', f0: 3, f1: 40 })
  assert.deepEqual(cambioDeCapa({ textos: ['A', 7, 'B'] }), { textos: ['A', null, 'B'] })
  // Tipos malos: un número de texto, un cuadro negativo o con decimales, una lista que no es lista.
  assert.equal(cambioDeCapa({ texto: 5, f0: -1, f1: 2.5, textos: 'x' }), undefined)
  assert.equal(cambioDeCapa({ texto: '   ' }), undefined)
  assert.equal(cambioDeCapa('nada'), undefined)
  assert.equal(cambioDeCapa(null), undefined)
  // La huella de la versión del estilo viaja con el cambio; sola no es un cambio.
  assert.deepEqual(cambioDeCapa({ texto: 'A', huella: '0a1b2c3d' }), { texto: 'A', huella: '0a1b2c3d' })
  assert.deepEqual(cambioDeCapa({ texto: 'A', huella: 7 }), { texto: 'A' })
  assert.equal(cambioDeCapa({ huella: '0a1b2c3d' }), undefined)
})

test('una fila editable dice si cambió de la versión del estilo', () => {
  const estilo = { texto: 'ÚLTIMA HORA', desde: 1, hasta: 2 }
  const fila = { id: 'c2', texto: 'ÚLTIMA HORA', desde: 1, hasta: 2, ref: true, editable: true, estilo } as const
  assert.equal(capaCambiada(fila), false)
  assert.equal(capaCambiada({ ...fila, texto: 'OTRA' }), true)
  assert.equal(capaCambiada({ ...fila, desde: 1.5 }), true)
  const tarjeta = {
    ...fila,
    capa: 'tarjeta' as const,
    textos: ['A', 'B'],
    estilo: { texto: 'A B', desde: 1, hasta: 2, textos: ['A', 'B'] }
  }
  assert.equal(capaCambiada(tarjeta), false)
  assert.equal(capaCambiada({ ...tarjeta, textos: ['A', 'C'] }), true)
  const sub = { id: 'c5', texto: 'HOLA YA', inicio: 0.2, fin: 0.9, ref: true, editable: true }
  assert.equal(capaCambiada({ ...sub, estilo: { texto: 'HOLA YA', inicio: 0.2, fin: 0.9 } }), false)
  assert.equal(capaCambiada({ ...sub, estilo: { texto: 'HOLA YA', inicio: 0.2, fin: 1 } }), true)
  // Una fila que no es editable nunca está «cambiada».
  assert.equal(capaCambiada({ id: 'c9', texto: 'x', desde: 0, hasta: 1, ref: true }), false)
})

test('normalizar conserva lo de una capa editable (su marca, sus textos y la versión del estilo), solo en filas ref', () => {
  const [t] = normalizarTextos([
    {
      id: 'c1',
      texto: 'A B',
      desde: 0,
      hasta: 1,
      ref: true,
      capa: 'tarjeta',
      editable: true,
      textos: ['A', 'B'],
      estilo: { texto: 'A B', desde: 0, hasta: 1, textos: ['A', 'B'] }
    }
  ])
  assert.equal(t.editable, true)
  assert.deepEqual(t.textos, ['A', 'B'])
  assert.deepEqual(t.estilo, { texto: 'A B', desde: 0, hasta: 1, textos: ['A', 'B'] })
  const [propio] = normalizarTextos([{ id: 'txt-1', texto: 'Mío', desde: 0, hasta: 1, editable: true, textos: ['x'] }])
  assert.equal(propio.editable, undefined)
  assert.equal(propio.textos, undefined)
  const [s] = normalizarSubtitulos([
    {
      id: 'c5',
      texto: 'HOLA',
      inicio: 0,
      fin: 1,
      ref: true,
      editable: true,
      estilo: { texto: 'HOLA', inicio: 0, fin: 1 }
    }
  ])
  assert.equal(s.editable, true)
  assert.deepEqual(s.estilo, { texto: 'HOLA', inicio: 0, fin: 1 })
})

/* ---------- Fuentes declaradas e imágenes en la pista principal (Spec 15.H) ---------- */

test('las fuentes declaradas: tipo y extensión de acuerdo, ni un id de escena ni uno repetido', () => {
  const fuentes = normalizarFuentes({
    version: 2,
    clips: {},
    fuentes: [
      { id: 'imagen-1', ruta: 'medios/foto.png', tipo: 'imagen' },
      { id: 'video-1', ruta: './medios\\toma.mov', tipo: 'video' },
      // Un id de escena: la voz TTS va por el nombre del archivo y lo tomaría por la escena.
      { id: 'esc-03', ruta: 'medios/otra.mp4', tipo: 'video' },
      { id: 'ESC-7', ruta: 'medios/otra.mp4', tipo: 'video' },
      // Repetido: se queda el primero.
      { id: 'imagen-1', ruta: 'medios/otra.png', tipo: 'imagen' },
      // Un tipo que no es, o que no casa con su archivo.
      { id: 'x-1', ruta: 'medios/a.png', tipo: 'efecto' },
      { id: 'x-2', ruta: 'medios/a.mp4', tipo: 'imagen' },
      { id: 'x-3', ruta: 'medios/a.png', tipo: 'video' },
      // Ids que la línea de tiempo usa para otra cosa (`#` de los bloques, `~` de las copias).
      { id: 'x#1', ruta: 'medios/a.png', tipo: 'imagen' },
      { id: 'x~dup1', ruta: 'medios/a.png', tipo: 'imagen' }
    ]
  })
  assert.deepEqual(fuentes, [
    { id: 'imagen-1', ruta: 'medios/foto.png', tipo: 'imagen' },
    { id: 'video-1', ruta: 'medios/toma.mov', tipo: 'video' }
  ])
  // Sin la clave, nada (un proyecto de antes); con una lista vacía, un proyecto vacío.
  assert.equal(normalizarFuentes({ version: 2, clips: {} }), undefined)
  assert.deepEqual(normalizarFuentes({ version: 2, clips: {}, fuentes: [] }), [])
})

test('una fuente fuera del proyecto no entra: se guarda relativa a él y sin subir de carpeta', () => {
  assert.equal(rutaDeFuente('medios/foto.png'), 'medios/foto.png')
  assert.equal(rutaDeFuente(' ./medios\\foto.png '), 'medios/foto.png')
  for (const fuera of [
    '../foto.png',
    'medios/../../foto.png',
    '/home/ana/foto.png',
    'C:\\Users\\ana\\foto.png',
    'c:/foto.png',
    '\\\\servidor\\foto.png',
    'file:///foto.png',
    'https://ejemplo.com/foto.png',
    '',
    'medios/\u0000.png',
    42
  ])
    assert.equal(rutaDeFuente(fuera), undefined, String(fuera))
  const [f] =
    normalizarFuentes([
      { id: 'a', ruta: '../fuera.png', tipo: 'imagen' },
      { id: 'b', ruta: 'dentro.png', tipo: 'imagen' }
    ]) ?? []
  assert.equal(f.id, 'b')
})

test('las fuentes declaradas van detrás de las descubiertas, sin pisar un nombre que ya existe', () => {
  const descubiertas = [clip('esc-01'), clip('esc-02')]
  const declaradas = [
    { id: 'imagen-1', ruta: 'medios/foto.png', tipo: 'imagen' as const },
    { id: 'esc-02', ruta: 'medios/b.mp4', tipo: 'video' as const },
    { id: 'video-1', ruta: 'medios/c.mp4', tipo: 'video' as const }
  ]
  const todas = conFuentesDeclaradas(descubiertas, declaradas, (f) =>
    f.id === 'video-1' ? undefined : { ...clip(f.id), ruta: f.ruta, tipo: f.tipo }
  )
  // `esc-02` ya es de una descubierta y `video-1` no tiene archivo: no entran.
  assert.deepEqual(
    todas.map((c) => [c.nombre, c.ruta]),
    [
      ['esc-01', 'clips/esc-01.mp4'],
      ['esc-02', 'clips/esc-02.mp4'],
      ['imagen-1', 'medios/foto.png']
    ]
  )
  assert.equal(
    conFuentesDeclaradas(descubiertas, undefined, () => clip('x')),
    descubiertas
  )
})

test('un id nuevo no es de escena ni repite uno que ya existe', () => {
  assert.equal(idDeFuenteNueva('imagen', []), 'imagen-1')
  assert.equal(idDeFuenteNueva('imagen', ['imagen-1', 'imagen-2']), 'imagen-3')
  assert.equal(idDeFuenteNueva('video', ['video-1', 'esc-01']), 'video-2')
  assert.doesNotMatch(idDeFuenteNueva('video', []), /^esc-\d+$/)
})

test('al entrar, una imagen dura lo de «Pasar a video» y un video, su largo entero', () => {
  assert.equal(hastaAlInsertar('imagen', undefined), SEGUNDOS_VIDEO.porDefecto)
  assert.equal(hastaAlInsertar('imagen', undefined, 2.345), 2.35)
  assert.equal(hastaAlInsertar('imagen', undefined, 0), SEGUNDOS_VIDEO.porDefecto)
  assert.equal(hastaAlInsertar('video', 7.5), 7.5)
  assert.equal(hastaAlInsertar('video', 7.5, 3), 3)
  assert.equal(hastaAlInsertar('video', 7.5, 30), 7.5)
  assert.equal(hastaAlInsertar('video', undefined), undefined)
})

test('una imagen no tiene tope de fuente: alargarla solo cambia su `hasta`', () => {
  const foto: ClipRecorte = { ...clip('imagen-1', 6), ruta: 'medios/foto.png', tipo: 'imagen' }
  const video = clip('esc-01', 4)
  assert.equal(topeDeFuente(foto), Number.POSITIVE_INFINITY)
  assert.equal(topeDeFuente(video), 4)
  const duraciones = duracionesDe([foto, video])
  const ajustes = normalizarRecortes(
    { version: 2, clips: { 'imagen-1': { hasta: 10 }, 'esc-01': { hasta: 10 } } },
    new Set(['imagen-1', 'esc-01']),
    duraciones
  )
  assert.equal(ajustes['imagen-1'].hasta, 10)
  assert.equal(ajustes['esc-01'].hasta, 4)
  assert.deepEqual(tramosDe(foto, ajustes['imagen-1']), [[0, 10]])
  assert.equal(calcularPosiciones([video, foto], ajustes).total, 14)
})

test('un proyecto de antes se guarda igual, byte a byte; uno con `fuentes` las conserva', () => {
  const viejo = {
    version: 2,
    clips: { 'esc-01': { desde: 0.5, hasta: 4 }, 'esc-01~dup1': { fuente: 'esc-01', hasta: 2 } },
    orden: ['esc-01~dup1', 'esc-01'],
    subtitulos: [],
    formato: 'vertical'
  }
  const nombres = new Set(['esc-01'])
  const guardado = (doc: unknown, fuentes?: FuenteDeclarada[]) =>
    JSON.stringify(
      serializarRecortes(normalizarRecortes(doc, nombres), nombres, [], normalizarOrden(doc), {
        subtitulos: [],
        formato: 'vertical',
        ...(fuentes ? { fuentes } : {})
      })
    )
  // Lo que guardaba `serializarRecortes` antes de la Spec 15.H (f2412bd) con este mismo documento.
  const antes =
    '{"version":2,"clips":{"esc-01":{"desde":0.5,"hasta":4,"transicion":"","quita":[],"cortes":[],"volumen":1,' +
    '"silencio":false,"audioSeparado":false,"fadeIn":0,"fadeOut":0},"esc-01~dup1":{"desde":0,"hasta":2,' +
    '"transicion":"","quita":[],"cortes":[],"volumen":1,"silencio":false,"audioSeparado":false,"fadeIn":0,' +
    '"fadeOut":0,"fuente":"esc-01"}},"orden":["esc-01~dup1","esc-01"],"subtitulos":[],"formato":"vertical"}'
  assert.equal(guardado(viejo, normalizarFuentes(viejo)), antes)
  const manual = { version: 2, clips: {}, fuentes: [], subtitulos: [], formato: 'vertical' }
  assert.deepEqual(JSON.parse(guardado(manual, normalizarFuentes(manual))).fuentes, [])
})

test('el nombre de una fuente sobrevive a guardar y volver a leer, y no cambia nada más del documento', () => {
  const nombres = new Set(['imagen-1'])
  const foto = { id: 'imagen-1', ruta: 'imagenes/medio-0123456789abcdef.png', tipo: 'imagen' }
  const guardado = (fuente: object) => {
    const doc = { version: 2, clips: { 'imagen-1': { hasta: 6 } }, orden: ['imagen-1'], fuentes: [fuente] }
    return JSON.stringify(
      serializarRecortes(normalizarRecortes(doc, nombres), nombres, [], normalizarOrden(doc), {
        fuentes: normalizarFuentes(doc)
      })
    )
  }
  const con = JSON.parse(guardado({ ...foto, nombre: '  Gato en\n la ventana ' }))
  assert.deepEqual(normalizarFuentes(con), [{ ...foto, nombre: 'Gato en la ventana' }])
  // Un proyecto de antes no lo trae y se guarda igual, byte a byte (la clave de su export sigue valiendo); lo que no es
  // un texto, o está vacío, no entra.
  const sin = guardado(foto)
  assert.ok(sin.includes(`"fuentes":[${JSON.stringify(foto)}]`), sin)
  for (const nombre of ['', '  ', 7, null]) assert.equal(guardado({ ...foto, nombre }), sin)
  // Lo que arma el video (los clips, su orden, la ruta de cada fuente) es lo mismo con nombre y sin él.
  assert.deepEqual({ ...con, fuentes: [foto] }, JSON.parse(sin))
})

/* ---------- Solo el audio y los audios de un editor profesional (Spec 15.L) ---------- */

test('el pedido de solo el audio: WAV o M4A, y un audio con su id', () => {
  assert.deepEqual(normalizarSoloAudio({ soloAudio: 'wav' }), { soloAudio: 'wav' })
  assert.deepEqual(normalizarSoloAudio({ soloAudio: 'm4a', audioId: 'mus-1' }), { soloAudio: 'm4a', audioId: 'mus-1' })
  // Nada de MP3 todavía (decisión 8), ni un id sin formato, ni un id vacío.
  assert.equal(normalizarSoloAudio({ soloAudio: 'mp3' }), undefined)
  assert.equal(normalizarSoloAudio({ audioId: 'mus-1' }), undefined)
  assert.deepEqual(normalizarSoloAudio({ soloAudio: 'wav', audioId: ' ' }), { soloAudio: 'wav' })
  assert.equal(normalizarSoloAudio(undefined), undefined)
  // Lo que se le pasa a `unir.py`, y dónde deja el archivo: junto al MP4, con el id si es un audio.
  assert.deepEqual(argsSoloAudio({ soloAudio: 'wav' }), ['--solo-audio', 'wav'])
  assert.deepEqual(argsSoloAudio({ soloAudio: 'm4a', audioId: 'mus-1' }), [
    '--solo-audio',
    'm4a',
    '--audio-id',
    'mus-1'
  ])
  assert.deepEqual(argsSoloAudio(undefined), [])
  assert.equal(salidaDeAudio('/p/out/novela-casa.mp4', { soloAudio: 'wav' }), '/p/out/novela-casa.wav')
  assert.equal(
    salidaDeAudio('C:\\p\\out\\novela-casa.mp4', { soloAudio: 'm4a', audioId: 'mus-1' }),
    'C:\\p\\out\\novela-casa-mus-1.m4a'
  )
})

test('un audio entra entero, sin cortarse al largo del video, con los fundidos cortos de `AUDIO_INSERTADO`', () => {
  // Una canción de 2 min en un video de 30 s: entra de 2 min. Lo que pasa del final no suena (y se apaga con él).
  const musica = audioAlInsertar({ id: 'mus-1', nombre: 'canción', src: 'audio/c.mp3', duracion: 120, en: 4 })
  assert.deepEqual(musica, {
    id: 'mus-1',
    nombre: 'canción',
    src: 'audio/c.mp3',
    inicio: 0,
    fin: 120,
    en: 4,
    volumen: AUDIO_INSERTADO.volumen,
    silencio: false,
    fadeIn: AUDIO_INSERTADO.fundido,
    fadeOut: AUDIO_INSERTADO.fundido,
    ducking: AUDIO_INSERTADO.ducking
  })
  // Un sonido suena tal cual, sin ducking, con los mismos fundidos; y entra en su fila si se soltó en una.
  const sonido = audioAlInsertar({
    id: 'sfx-1',
    nombre: 'golpe',
    src: 'audio/g.wav',
    duracion: 0.8,
    en: 1,
    sonido: true,
    carril: 2
  })
  assert.equal(sonido.volumen, 1)
  assert.equal(sonido.ducking, 0)
  assert.equal(sonido.fadeOut, AUDIO_INSERTADO.fundido)
  assert.equal(sonido.carril, 2)
  assert.equal(audioAlInsertar({ id: 'm', nombre: 'm', src: 'm.wav', duracion: 7.456, en: -1 }).en, 0)
  assert.equal(audioAlInsertar({ id: 'm', nombre: 'm', src: 'm.wav', duracion: 7.456, en: 1 }).fin, 7.46)
})

test('la música que pasa del final del video se apaga con él; la que acaba antes, no', () => {
  const a = audioAlInsertar({ id: 'mus-1', nombre: 'm', src: 'm.wav', duracion: 20, en: 0 })
  const total = 10
  assert.equal(gananciaAlFinal(a, 5, total), 1)
  assert.equal(gananciaAlFinal(a, total - FUNDIDO_AL_FINAL, total), 1)
  assert.ok(Math.abs(gananciaAlFinal(a, total - FUNDIDO_AL_FINAL / 2, total) - 0.5) < 1e-9)
  assert.ok(gananciaAlFinal(a, total - 0.01, total) < 0.01)
  // Acaba antes del final, o sigue hasta él sin `fin`: suena entera, con sus fundidos.
  assert.equal(gananciaAlFinal({ ...a, fin: 8 }, 7.9, total), 1)
  assert.equal(gananciaAlFinal({ ...a, fin: 0 }, 9.9, total), 1)
  // Entra a medio segundo del final: el fundido es el 90 % de lo que suena, como en `unir.py`.
  const tarde = { ...a, en: 9.5 }
  assert.ok(Math.abs(gananciaAlFinal(tarde, total - 0.45 / 2, total) - 0.5) < 1e-9)
})

/* ---------- Las transiciones de la Spec 22.D1 ---------- */

test('el menú tiene las 8 de la decisión 2, y las 9 que salen siguen valiendo', () => {
  assert.deepEqual(TRANSICIONES_MENU, [
    ['fade', 'Fundido'],
    ['fadeblack', 'Fundido a negro'],
    ['fadewhite', 'Destello'],
    ['empuje', 'Empuje'],
    ['zoom', 'Zoom'],
    ['desenfoque', 'Desenfoque'],
    ['giro', 'Giro'],
    ['latigazo', 'Latigazo']
  ])
  const ocultas = ['dissolve', 'slideleft', 'slideright', 'slideup', 'slidedown', 'circleopen', 'circleclose']
  for (const id of [...ocultas, 'pixelize', 'radial', ...TRANSICIONES_MENU.map(([id]) => id)])
    assert.ok(TRANSICIONES.has(id), id)
  assert.equal(TRANSICIONES.size, 17)
  for (const id of ['dissolve', 'radial']) assert.equal(limpiarAjuste({ transicion: id })?.transicion, id)
})

test('cada transición tiene un solo nombre, y un proyecto con una que salió del menú abre y guarda igual', () => {
  const nombres = new Map(TRANSICIONES_UI)
  assert.equal(nombres.size, TRANSICIONES_UI.length, 'una transición está dos veces')
  assert.deepEqual(new Set(nombres.keys()), new Set(['', ...TRANSICIONES]))
  assert.equal(new Set(nombres.values()).size, nombres.size, 'dos transiciones se llaman igual')
  for (const [id, nombre] of TRANSICIONES_MENU) assert.equal(nombres.get(id), nombre)
  assert.equal(nombres.get('dissolve'), 'Disolver')

  const viejo = {
    version: 2,
    clips: {
      'esc-01': {
        transicion: 'circleopen',
        cortes: [
          { t: 2, transicion: 'slideleft', transicionDur: 0.8 },
          { t: 4, transicion: 'fadeblack' }
        ]
      }
    }
  }
  const abierto = normalizarRecortes(viejo, new Set(['esc-01', 'esc-02']))
  const guardado = serializarRecortes(abierto, new Set(['esc-01', 'esc-02']))
  assert.equal(guardado.clips['esc-01'].transicion, 'circleopen')
  assert.equal(guardado.clips['esc-01'].transicionDur, undefined)
  assert.deepEqual(guardado.clips['esc-01'].cortes, viejo.clips['esc-01'].cortes)
})

test('cada transición tiene su duración al elegirla; sin `transicionDur`, solo las nuevas toman la suya', () => {
  // Copia sin estrechar: `assert.deepEqual` deja el tipo de la tabla en el de su literal.
  const tabla: Record<string, number> = { ...DURACION_POR_TRANSICION }
  assert.deepEqual(DURACION_POR_TRANSICION, {
    fadewhite: 0.3,
    fade: 0.4,
    fadeblack: 0.6,
    empuje: 0.35,
    zoom: 0.4,
    desenfoque: 0.5,
    giro: 0.5,
    latigazo: 0.25
  })
  // Al elegirla en el menú (22.D3 la escribe en el clip), la de su tipo; las que salen del menú y el corte, 0,4 s.
  for (const [id] of TRANSICIONES_MENU) assert.equal(duracionAlElegir(id), tabla[id])
  assert.equal(duracionAlElegir('fadeblack'), 0.6)
  assert.equal(duracionAlElegir('fadewhite'), 0.3)
  for (const id of ['dissolve', 'pixelize', '', undefined]) assert.equal(duracionAlElegir(id), 0.4)
  // Sin `transicionDur`, las 12 de antes duran 0,4 s como siempre (un proyecto viejo no cambia); las 5 nuevas, la suya.
  for (const id of ['fade', 'fadeblack', 'fadewhite', 'dissolve', 'pixelize', '', undefined])
    assert.equal(duracionTransicion(id), 0.4, String(id))
  for (const id of ['empuje', 'zoom', 'desenfoque', 'giro', 'latigazo'])
    assert.equal(duracionTransicion(id), tabla[id], id)
  // Un Fundido a negro elegido ahora guarda sus 0,6 s; uno de 0,4 s es el de siempre y no se guarda.
  assert.equal(limpiarAjuste({ transicion: 'fadeblack', transicionDur: 0.6 })?.transicionDur, 0.6)
  assert.equal(limpiarAjuste({ transicion: 'fadeblack', transicionDur: 0.4 })?.transicionDur, undefined)
  assert.equal(limpiarAjuste({ transicion: 'fadewhite', transicionDur: 0.3 })?.transicionDur, 0.3)
  assert.equal(limpiarAjuste({ transicion: 'latigazo', transicionDur: 0.25 })?.transicionDur, undefined)
  assert.equal(limpiarAjuste({ transicion: 'empuje', transicionDur: 0.9 })?.transicionDur, 0.9)
  assert.equal(limpiarAjuste({ transicion: 'dissolve', transicionDur: 0.4 })?.transicionDur, undefined)
  const cortes = limpiarAjuste(
    {
      cortes: [
        { t: 1, transicion: 'giro', transicionDur: 0.5 },
        { t: 2, transicion: 'giro', transicionDur: 0.4 }
      ]
    },
    8
  )?.cortes
  assert.deepEqual(cortes, [
    { t: 1, transicion: 'giro' },
    { t: 2, transicion: 'giro', transicionDur: 0.4 }
  ])
  // En la línea de tiempo, sin `transicionDur`, la unión dura lo de su tipo; con él, lo suyo (y su tope, como hoy).
  const pos = calcularPosiciones([clip('esc-01', 4), clip('esc-02', 4), clip('esc-03', 4), clip('esc-04', 0.6)], {
    'esc-01': { transicion: 'latigazo' },
    'esc-02': { transicion: 'fadeblack', transicionDur: 1.1 },
    'esc-03': { transicion: 'desenfoque' }
  })
  // La tercera, 0,5 s, no cabe en el clip de 0,6 s: queda en su tope.
  assert.deepEqual(
    pos.trans.map((t) => Math.round(t * 1000) / 1000),
    [0.25, 1.1, 0.4, 0]
  )
  assert.equal(pos.eff[0].transicionDur, 0.25)
  assert.equal(pos.eff[2].transicionDur, 0.5)
})

test('`transicionParams` guarda solo lo que admite cada transición y no es su valor por defecto', () => {
  assert.deepEqual(normalizarParamsTransicion('empuje', { dir: 'arriba', curva: 'lineal', fuerza: 0.7, otro: 1 }), {
    dir: 'arriba',
    curva: 'lineal'
  })
  assert.equal(normalizarParamsTransicion('empuje', { dir: 'izquierda', curva: 'suave' }), undefined)
  assert.deepEqual(normalizarParamsTransicion('giro', { dir: 'arriba', fuerza: 1.7 }), { fuerza: 1 })
  assert.deepEqual(normalizarParamsTransicion('giro', { dir: 'izquierda', fuerza: 0.333 }), {
    dir: 'izquierda',
    fuerza: 0.33
  })
  assert.deepEqual(normalizarParamsTransicion('zoom', { dir: 'abajo', fuerza: -2, curva: 'rebote' }), { fuerza: 0 })
  assert.deepEqual(normalizarParamsTransicion('latigazo', { curva: 'suave', fuerza: 0.5 }), { curva: 'suave' })
  assert.equal(normalizarParamsTransicion('desenfoque', { fuerza: Number.NaN, curva: 'suave' }), undefined)
  assert.equal(normalizarParamsTransicion('fade', { curva: 'lineal' }), undefined)
  assert.equal(normalizarParamsTransicion('zoom', 'fuerte'), undefined)
  assert.equal(normalizarParamsTransicion('zoom', [0.9]), undefined)
  // En el clip y en cada corte, junto a su transición; una que no los lleva los pierde.
  const r = limpiarAjuste(
    {
      transicion: 'zoom',
      transicionParams: { fuerza: 0.8 },
      cortes: [
        { t: 1, transicion: 'empuje', transicionParams: { dir: 'abajo' } },
        { t: 2, transicion: 'dissolve', transicionParams: { dir: 'abajo' } }
      ]
    },
    8
  )
  assert.ok(r)
  assert.deepEqual(r.transicionParams, { fuerza: 0.8 })
  assert.deepEqual(r.cortes, [
    { t: 1, transicion: 'empuje', transicionParams: { dir: 'abajo' } },
    { t: 2, transicion: 'dissolve' }
  ])
  assert.equal(limpiarAjuste({ transicion: 'fade', transicionParams: { fuerza: 0.8 } })?.transicionParams, undefined)
  // Se guarda con el resto y llega a los bloques de la línea de tiempo.
  const doc = serializarRecortes({ 'esc-01': r }, new Set(['esc-01']))
  assert.deepEqual(doc.clips['esc-01'].transicionParams, { fuerza: 0.8 })
  const bloques = bloquesDe(clip('esc-01'), r)
  assert.deepEqual(
    bloques.map((b) => [b.transicion, b.transicionParams]),
    [
      ['empuje', { dir: 'abajo' }],
      ['dissolve', undefined],
      ['zoom', { fuerza: 0.8 }]
    ]
  )
  const pos = calcularPosiciones([clip('esc-01'), clip('esc-02')], { 'esc-01': r })
  assert.deepEqual(pos.eff[2].transicionParams, { fuerza: 0.8 })
})

/* ---------- Curvas de los keyframes y animaciones de clip (Spec 22.E1) ---------- */

const cerca = (a: number, b: number, msg?: string) => assert.ok(Math.abs(a - b) < 1e-9, msg ?? `${a} ≠ ${b}`)

test('cada curva da su avance en los tiempos de muestra', () => {
  const muestras: [string, number, number][] = [
    ['lineal', 0.25, 0.25],
    ['lineal', 0.75, 0.75],
    ['suave', 0.25, 0.578125],
    ['suave', 0.5, 0.875],
    ['suave', 0.75, 0.984375],
    ['pausada', 0.25, 0.0625],
    ['pausada', 0.5, 0.5],
    ['pausada', 0.75, 0.9375]
  ]
  for (const [c, u, v] of muestras) cerca(curvaAnim(c as 'suave', u), v, `${c} en ${u}: ${curvaAnim(c as 'suave', u)}`)
  for (const c of ['suave', 'lineal', 'pausada'] as const) {
    assert.equal(curvaAnim(c, -1), 0)
    assert.equal(curvaAnim(c, 2), 1)
  }
})

test('la curva de un keyframe da forma al tramo que acaba en él; sin ella, lineal como siempre', () => {
  const kfs = (curva?: string): KeyframeTransform[] => [
    { t: 1, escala: 1 },
    { t: 3, escala: 2, ...(curva ? { curva: curva as 'suave' } : {}) },
    { t: 5, escala: 1 }
  ]
  // A un cuarto del primer tramo (t = 1,5) y a un cuarto del segundo (t = 3,5), que no lleva curva.
  cerca(interpolarTransform(kfs(), 1.5).escala, 1.25)
  cerca(interpolarTransform(kfs('lineal'), 1.5).escala, 1.25)
  cerca(interpolarTransform(kfs('suave'), 1.5).escala, 1.578125)
  cerca(interpolarTransform(kfs('pausada'), 1.5).escala, 1.0625)
  for (const c of [undefined, 'suave', 'pausada']) {
    cerca(interpolarTransform(kfs(c), 3.5).escala, 1.75)
    cerca(interpolarTransform(kfs(c), 0).escala, 1)
    cerca(interpolarTransform(kfs(c), 3).escala, 2)
  }
  // La curva vale para todos los campos del tramo, también el color.
  const color = interpolarTransform(
    [
      { t: 0, opacidad: 1, brillo: 0 },
      { t: 1, opacidad: 0, brillo: 0.4, curva: 'pausada' }
    ],
    0.25
  )
  cerca(color.opacidad, 1 - 0.0625)
  cerca(color.brillo, 0.4 * 0.0625)
})

test('`curva` y `grupo` se guardan solo si valen; un keyframe de antes queda igual', () => {
  const r = limpiarAjuste({
    keyframes: [
      { t: 0, escala: 1, curva: 'suave', grupo: 'acercar' },
      { t: 1, escala: 1.2, curva: 'lineal', grupo: 'otro' },
      { t: 2, x: 0.1, curva: 'rebote', grupo: 'temblor' },
      { t: 3, opacidad: 0.5, curva: 'pausada' }
    ]
  })
  assert.deepEqual(r?.keyframes, [
    { t: 0, escala: 1, curva: 'suave', grupo: 'acercar' },
    { t: 1, escala: 1.2 },
    { t: 2, x: 0.1, grupo: 'temblor' },
    { t: 3, opacidad: 0.5, curva: 'pausada' }
  ])
  const viejo = { t: 0.5, escala: 1.1, x: 0, y: 0, rotacion: 0, opacidad: 1 }
  assert.deepEqual(limpiarAjuste({ keyframes: [viejo] })?.keyframes, [viejo])
  const doc = serializarRecortes({ 'esc-01': r as AjusteClip }, new Set(['esc-01']))
  assert.deepEqual(doc.clips['esc-01'].keyframes, r?.keyframes)
})

test('las 6 animaciones de clip, cada una con su duración por defecto', () => {
  assert.deepEqual(
    ANIMACIONES_CLIP.map((a) => [a.id, a.nombre, a.dur, !!a.salida]),
    [
      ['acercar', 'Acercar', 2, false],
      ['alejar', 'Alejar', 2, false],
      ['golpe', 'Golpe', 0.4, false],
      ['temblor', 'Temblor', 0.5, false],
      ['aparecer', 'Aparecer', 0.5, false],
      ['desvanecer', 'Desvanecer', 0.6, true]
    ]
  )
})

test('los keyframes de cada animación para un clip de 3 s', () => {
  assert.deepEqual(keyframesDeAnimacion('acercar', 3), [
    { t: 0, escala: 1, grupo: 'acercar' },
    { t: 2, escala: 1.15, curva: 'pausada', grupo: 'acercar' }
  ])
  assert.deepEqual(keyframesDeAnimacion('alejar', 3), [
    { t: 0, escala: 1.15, grupo: 'alejar' },
    { t: 2, escala: 1, curva: 'pausada', grupo: 'alejar' }
  ])
  assert.deepEqual(keyframesDeAnimacion('golpe', 3), [
    { t: 0, escala: 1, grupo: 'golpe' },
    { t: 0.12, escala: 1.12, curva: 'suave', grupo: 'golpe' },
    { t: 0.4, escala: 1, curva: 'pausada', grupo: 'golpe' }
  ])
  assert.deepEqual(keyframesDeAnimacion('temblor', 3), [
    { t: 0, x: 0, y: 0, grupo: 'temblor' },
    { t: 0.08, x: 0.02, y: -0.012, curva: 'suave', grupo: 'temblor' },
    { t: 0.17, x: -0.016, y: 0.01, curva: 'suave', grupo: 'temblor' },
    { t: 0.25, x: 0.012, y: 0.014, curva: 'suave', grupo: 'temblor' },
    { t: 0.33, x: -0.008, y: -0.01, curva: 'suave', grupo: 'temblor' },
    { t: 0.42, x: 0.004, y: 0.006, curva: 'suave', grupo: 'temblor' },
    { t: 0.5, x: 0, y: 0, curva: 'suave', grupo: 'temblor' }
  ])
  assert.deepEqual(keyframesDeAnimacion('aparecer', 3), [
    { t: 0, escala: 0.92, opacidad: 0, grupo: 'aparecer' },
    { t: 0.5, escala: 1, opacidad: 1, curva: 'suave', grupo: 'aparecer' }
  ])
  assert.deepEqual(keyframesDeAnimacion('desvanecer', 3), [
    { t: 2.4, opacidad: 1, grupo: 'desvanecer' },
    { t: 3, opacidad: 0, curva: 'pausada', grupo: 'desvanecer' }
  ])
  // Otra duración, y nunca más larga que el clip.
  assert.deepEqual(
    keyframesDeAnimacion('acercar', 3, 1.5).map((k) => k.t),
    [0, 1.5]
  )
  assert.deepEqual(
    keyframesDeAnimacion('acercar', 1.2).map((k) => k.t),
    [0, 1.2]
  )
  assert.deepEqual(
    keyframesDeAnimacion('desvanecer', 0.4).map((k) => k.t),
    [0, 0.4]
  )
  // Lo que da cada una ya es lo que se guarda: normalizarla no lo cambia.
  for (const a of ANIMACIONES_CLIP) {
    const kfs = keyframesDeAnimacion(a.id, 2.37)
    assert.deepEqual(limpiarAjuste({ keyframes: kfs })?.keyframes, kfs, a.id)
  }
})

test('aplicar una animación cambia las de su grupo; quitarla deja las demás y los keyframes sueltos', () => {
  const suelto: KeyframeTransform = { t: 1, rotacion: 10 }
  let kfs = aplicarAnimacion([suelto], 'acercar', 3)
  kfs = aplicarAnimacion(kfs, 'desvanecer', 3)
  kfs = aplicarAnimacion(kfs, 'acercar', 3, 1)
  assert.deepEqual(kfs, [
    { t: 0, escala: 1, grupo: 'acercar' },
    { t: 1, rotacion: 10 },
    { t: 1, escala: 1.15, curva: 'pausada', grupo: 'acercar' },
    { t: 2.4, opacidad: 1, grupo: 'desvanecer' },
    { t: 3, opacidad: 0, curva: 'pausada', grupo: 'desvanecer' }
  ])
  assert.deepEqual(quitarAnimacion(kfs, 'acercar'), [
    { t: 1, rotacion: 10 },
    { t: 2.4, opacidad: 1, grupo: 'desvanecer' },
    { t: 3, opacidad: 0, curva: 'pausada', grupo: 'desvanecer' }
  ])
  assert.deepEqual(quitarAnimacion(quitarAnimacion(kfs, 'acercar'), 'desvanecer'), [suelto])
  assert.deepEqual(quitarAnimacion(kfs, 'golpe'), kfs)
})

test('cambiar la duración de un grupo lo estira desde su inicio, o desde su final si es de salida', () => {
  const kfs = [...keyframesDeAnimacion('golpe', 3), { t: 2, x: 0.1 }, ...keyframesDeAnimacion('desvanecer', 3)]
  const golpe = retemporizarAnimacion(kfs, 'golpe', 0.8)
  assert.deepEqual(
    golpe.filter((k) => k.grupo === 'golpe').map((k) => [k.t, k.escala]),
    [
      [0, 1],
      [0.24, 1.12],
      [0.8, 1]
    ]
  )
  assert.deepEqual(
    golpe.filter((k) => k.grupo !== 'golpe'),
    kfs.filter((k) => k.grupo !== 'golpe')
  )
  const fuera = retemporizarAnimacion(kfs, 'desvanecer', 1.2)
  assert.deepEqual(
    fuera.filter((k) => k.grupo === 'desvanecer').map((k) => [k.t, k.opacidad]),
    [
      [1.8, 1],
      [3, 0]
    ]
  )
  // Nunca antes del inicio del clip, ni más allá de su largo si se da.
  assert.deepEqual(
    retemporizarAnimacion(kfs, 'desvanecer', 9)
      .filter((k) => k.grupo === 'desvanecer')
      .map((k) => k.t),
    [0, 3]
  )
  assert.deepEqual(
    retemporizarAnimacion(kfs, 'golpe', 9, 3)
      .filter((k) => k.grupo === 'golpe')
      .map((k) => k.t),
    [0, 0.9, 3]
  )
  assert.deepEqual(retemporizarAnimacion(kfs, 'temblor', 1), kfs)
})

test('Desvanecer sigue al final del clip cuando se recorta; los keyframes sueltos se quedan donde estaban', () => {
  const kfs = aplicarAnimacion([{ t: 2.5, rotacion: 20 }], 'desvanecer', 3)
  // Recortado a 2 s: el fundido acaba en el nuevo final.
  assert.deepEqual(anclarKeyframes(kfs, 2), [
    { t: 1.4, opacidad: 1, grupo: 'desvanecer' },
    { t: 2, opacidad: 0, curva: 'pausada', grupo: 'desvanecer' },
    { t: 2.5, rotacion: 20 }
  ])
  cerca(interpolarTransform(kfs, 2, undefined, 2).opacidad, 0)
  cerca(interpolarTransform(kfs, 1.4, undefined, 2).opacidad, 1)
  cerca(interpolarTransform(kfs, 1.7, undefined, 2).opacidad, 0.5)
  cerca(interpolarTransform(kfs, 2, undefined, 2).rotacion, 20)
  // Alargado a 4 s, también.
  cerca(interpolarTransform(kfs, 3, undefined, 4).opacidad, 1)
  cerca(interpolarTransform(kfs, 4, undefined, 4).opacidad, 0)
  // Sin Desvanecer, nada se mueve.
  const sueltos: KeyframeTransform[] = [
    { t: 0, opacidad: 1 },
    { t: 3, opacidad: 0 }
  ]
  assert.deepEqual(anclarKeyframes(sueltos, 2), sueltos)
  cerca(interpolarTransform(sueltos, 1.5, undefined, 2).opacidad, 0.5)
})

test('22.E2: una animación más larga que su bloque suena entera en lo que queda, sin cambiar lo guardado', () => {
  const kfs = [
    { t: 1.5, rotacion: 20 },
    ...keyframesDeAnimacion('acercar', 3),
    ...keyframesDeAnimacion('golpe', 3),
    ...keyframesDeAnimacion('desvanecer', 3)
  ]
  const guardado = structuredClone(kfs)
  const tiempos = (largo: number, grupo?: string) =>
    anclarKeyframes(kfs, largo)
      .filter((k) => k.grupo === grupo)
      .map((k) => k.t)
  // En 1 s, Acercar (2 s) cabe en 1; Golpe (0,4) y Desvanecer (0,6) ya cabían.
  assert.deepEqual(tiempos(1, 'acercar'), [0, 1])
  assert.deepEqual(tiempos(1, 'golpe'), [0, 0.12, 0.4])
  assert.deepEqual(tiempos(1, 'desvanecer'), [0.4, 1])
  // En 0,3 s ya no cabe ninguna, y las tres acaban con el bloque.
  assert.deepEqual(tiempos(0.3, 'acercar'), [0, 0.3])
  assert.deepEqual(tiempos(0.3, 'golpe'), [0, 0.09, 0.3])
  assert.deepEqual(tiempos(0.3, 'desvanecer'), [0, 0.3])
  // Un keyframe suelto se queda donde estaba, como siempre.
  assert.deepEqual(tiempos(0.3), [1.5])
  assert.deepEqual(kfs, guardado)
  cerca(interpolarTransform(keyframesDeAnimacion('acercar', 3), 1, undefined, 1).escala, 1.15)
  cerca(interpolarTransform(keyframesDeAnimacion('desvanecer', 3), 0, undefined, 0.3).opacidad, 1)
})

test('22.E2: las de inicio suenan en el primer bloque del clip y las de salida en el último; las sueltas, en todos', () => {
  const suelto: KeyframeTransform = { t: 0.5, rotacion: 20 }
  let kfs: KeyframeTransform[] = [suelto]
  for (const { id } of ANIMACIONES_CLIP) kfs = aplicarAnimacion(kfs, id, 3)
  const grupos = (primero: boolean, ultimo: boolean) => [
    ...new Set(keyframesDeBloque(kfs, primero, ultimo).map((k) => k.grupo ?? 'suelto'))
  ]
  const inicio = ANIMACIONES_CLIP.filter((a) => !a.salida).map((a) => a.id)
  assert.deepEqual(grupos(true, false).sort(), ['suelto', ...inicio].sort())
  assert.deepEqual(grupos(false, true).sort(), ['desvanecer', 'suelto'])
  assert.deepEqual(keyframesDeBloque(kfs, false, false), [suelto])
  assert.deepEqual(keyframesDeBloque(kfs, true, true), kfs)
  // El largo que cuenta para cada una es el de su bloque; un clip que no se ve no tiene.
  const c = { nombre: 'esc-01', duracion: 6 } as ClipRecorte
  const { eff } = calcularPosiciones([c], { 'esc-01': { cortes: [{ t: 1 }, { t: 4 }], velocidad: 2 } })
  assert.equal(largoDeAnimacion(eff, 'esc-01', 'golpe'), 0.5)
  assert.equal(largoDeAnimacion(eff, 'esc-01', 'desvanecer'), 1)
  assert.equal(largoDeAnimacion(eff, 'esc-02', 'golpe'), undefined)
})

test('22.E2: lo que dura una animación puesta es lo que cabe de lo guardado', () => {
  const kfs = [...keyframesDeAnimacion('acercar', 3), ...keyframesDeAnimacion('desvanecer', 3)]
  assert.equal(duracionAnimacion(kfs, 'acercar', 3), 2)
  assert.equal(duracionAnimacion(kfs, 'acercar', 1.234), 1.23)
  assert.equal(duracionAnimacion(kfs, 'desvanecer', 5), 0.6)
  assert.equal(duracionAnimacion(kfs, 'golpe', 3), undefined)
  assert.equal(duracionAnimacion(undefined, 'golpe', 3), undefined)
})

test('22.E2: Alejar choca con las otras que mueven el tamaño; las demás se suman', () => {
  const choca = (a: GrupoAnimacion) => animacionesQueChocan(a).sort()
  assert.deepEqual(choca('alejar'), ['acercar', 'aparecer', 'golpe'])
  for (const a of ['acercar', 'golpe', 'aparecer'] as const) assert.deepEqual(choca(a), ['alejar'])
  for (const a of ['temblor', 'desvanecer'] as const) assert.deepEqual(choca(a), [])
  // Lo que se vería juntas: al acabar la otra, el tamaño ya es el normal y Alejar no se aleja de nada.
  const escala = (ids: GrupoAnimacion[], t: number) =>
    interpolarTransform(
      ids.reduce<KeyframeTransform[]>((k, id) => aplicarAnimacion(k, id, 3), []),
      t,
      undefined,
      3
    ).escala
  assert.ok(escala(['alejar'], 0.6) > 1.1)
  for (const a of ['golpe', 'aparecer'] as const)
    for (const orden of [
      ['alejar', a],
      [a, 'alejar']
    ] as GrupoAnimacion[][])
      cerca(escala(orden, 0.6), 1)
  // Con Acercar, según el orden, salta de tamaño al empezar y al acabar: nunca hace las dos.
  cerca(escala(['acercar', 'alejar'], 1), 1.15)
  // Las que se suman hacen lo suyo: el golpe y, después, el acercamiento entero.
  cerca(escala(['acercar', 'golpe'], 0.12), 1.12)
  cerca(escala(['acercar', 'golpe'], 2), 1.15)
})

test('22.E2: cambiar la duración muchas veces no deforma la animación, y Desvanecer cabe en un clip que creció', () => {
  let kfs = keyframesDeAnimacion('temblor', 3)
  for (const d of [0.1, 0.35, 2, 0.1, 0.5]) kfs = retemporizarAnimacion(kfs, 'temblor', d, 3)
  assert.deepEqual(kfs, keyframesDeAnimacion('temblor', 3))
  // Puesto en un clip de 1 s que luego mide 4 s: 2 s de fundido, hasta su final de ahora.
  const fuera = retemporizarAnimacion(keyframesDeAnimacion('desvanecer', 1), 'desvanecer', 2, 4)
  assert.deepEqual(
    fuera.map((k) => k.t),
    [2, 4]
  )
})

test('los keyframes de una animación solo mueven sus campos: las demás siguen su curso', () => {
  const kfs = aplicarAnimacion(aplicarAnimacion([], 'acercar', 3), 'desvanecer', 3)
  // En el fundido, la escala sigue en 1,15 (no vuelve a 1) y en el acercamiento la opacidad sigue en 1.
  cerca(interpolarTransform(kfs, 2.7).escala, 1.15)
  cerca(interpolarTransform(kfs, 3).escala, 1.15)
  cerca(interpolarTransform(kfs, 1).opacidad, 1)
  cerca(interpolarTransform(kfs, 1).escala, 1.075)
  // El temblor no toca la escala de un Acercar.
  const con = aplicarAnimacion(aplicarAnimacion([], 'acercar', 3), 'temblor', 3)
  cerca(interpolarTransform(con, 0.25).escala, interpolarTransform(keyframesDeAnimacion('acercar', 3), 0.25).escala)
  cerca(interpolarTransform(con, 0.25).x, 0.012)
  // Un keyframe suelto sin un campo vale lo de por defecto en ese campo, como siempre.
  cerca(
    interpolarTransform(
      [
        { t: 0, escala: 2 },
        { t: 1, x: 0.5 }
      ],
      0.5
    ).escala,
    1.5
  )
})

/* ---------- La pista de subtítulos (Spec 15.E): una fuente, anclada al clip ---------- */

/** Lo que se oye en cada clip, en segundos de su fuente (lo que Whisper dejó en `revision/transcripcion-clips.json`). */
const OIDO = {
  'esc-01': [{ start: 0.5, end: 2, text: 'uno dos tres cuatro' }],
  'esc-02': [{ start: 1, end: 2, text: 'hola mundo' }]
}
const lineasDe = (subs: SubtituloItem[]) => subs.map((s) => [s.texto, s.inicio, s.fin])
const ajustesCon = (cambios: Record<string, Partial<AjusteClip>>): Record<string, AjusteClip> =>
  Object.fromEntries(Object.entries(cambios).map(([k, v]) => [k, { ...ajusteBase(), ...v }]))

test('la pista de un video recién hecho: lo que se oye en cada clip, en su segundo de salida', () => {
  const clips = [clip('esc-01', 4), clip('esc-02', 6)]
  const subs = subtitulosDeClips(calcularPosiciones(clips, {}), OIDO)
  // De tres palabras como mucho, con el tiempo repartido por lo largo de cada una (`segmentarSubtitulos`).
  assert.deepEqual(lineasDe(subs), [
    ['uno dos tres', 0.5, 1.5],
    ['cuatro', 1.5, 2],
    ['hola mundo', 5, 6]
  ])
  assert.deepEqual(subs[0].palabras, [
    { t: 'uno', s: 0.5, e: 0.8 },
    { t: 'dos', s: 0.8, e: 1.1 },
    { t: 'tres', s: 1.1, e: 1.5 }
  ])
  // Cada línea lleva su ancla: el clip y sus palabras en segundos de la fuente.
  assert.equal(subs[2].ancla?.clip, 'esc-02')
  assert.deepEqual(
    subs[2].ancla?.palabras.map((w) => [w.t, w.s, w.e]),
    [
      ['hola', 1, 1.44],
      ['mundo', 1.44, 2]
    ]
  )
  // Una copia del clip dice lo mismo, en su sitio; un clip en reversa o congelado no lleva subtítulos.
  const conCopia = calcularPosiciones(
    [...clips, clip('esc-03', 4)],
    ajustesCon({ 'esc-02~dup1': { fuente: 'esc-02' }, 'esc-03': { reversa: true } }),
    ['esc-01', 'esc-02', 'esc-02~dup1', 'esc-03']
  )
  const copia = subtitulosDeClips(conCopia, { ...OIDO, 'esc-03': [{ start: 0, end: 1, text: 'al revés' }] })
  assert.deepEqual(lineasDe(copia).at(-1), ['hola mundo', 11, 12])
  assert.equal(copia.at(-1)?.ancla?.clip, 'esc-02~dup1')
  assert.equal(
    copia.some((s) => s.texto === 'al revés'),
    false
  )
})

test('recortar, quitar o mover un clip mueve sus líneas, y la que se queda sin palabras se va', () => {
  const clips = [clip('esc-01', 4), clip('esc-02', 6)]
  const base = subtitulosDeClips(calcularPosiciones(clips, {}), OIDO)
  const con = (cambios: Record<string, Partial<AjusteClip>>, orden?: string[]) =>
    lineasDe(proyectarSubtitulos(base, calcularPosiciones(clips, ajustesCon(cambios), orden)))
  // Empieza un segundo más tarde: «uno» y «dos» quedan fuera, y todo lo demás llega un segundo antes.
  assert.deepEqual(con({ 'esc-01': { desde: 1 } }), [
    ['tres', 0.1, 0.5],
    ['cuatro', 0.5, 1],
    ['hola mundo', 4, 5]
  ])
  // La tijera se lleva «cuatro»: su línea se va, y «tres» acaba donde empieza lo quitado.
  assert.deepEqual(con({ 'esc-01': { quita: [[1.4, 2.1]] } }), [
    ['uno dos tres', 0.5, 1.4],
    ['hola mundo', 4.3, 5.3]
  ])
  // Movido: va con su clip.
  assert.deepEqual(con({}, ['esc-02', 'esc-01']), [
    ['hola mundo', 1, 2],
    ['uno dos tres', 6.5, 7.5],
    ['cuatro', 7.5, 8]
  ])
  // El ancla se queda con las palabras que siguen en el video.
  const recortado = proyectarSubtitulos(base, calcularPosiciones(clips, ajustesCon({ 'esc-01': { desde: 1 } })))
  assert.deepEqual(
    recortado[0].ancla?.palabras.map((w) => w.t),
    ['tres']
  )
  // Sin anclas, la lista es la misma: un proyecto de antes no cambia.
  const viejos = [{ id: 's1', texto: 'hola', inicio: 1, fin: 2 }]
  assert.equal(proyectarSubtitulos(viejos, calcularPosiciones(clips, {})), viejos)
})

test('tras un recorte, una línea sin palabras enteras se va, la corta va con su vecina y ninguna pisa a la siguiente', () => {
  // El proyecto de las capturas: «Hoy vamos a» empieza en 0,4 s y «a» cruza el segundo 1.
  const clips = [clip('esc-01', 4), clip('esc-02', 6)]
  const oido = {
    'esc-01': [{ start: 0.4, end: 3.6, text: 'Hoy vamos a ver cómo queda la pista de subtítulos' }],
    'esc-02': [{ start: 0.5, end: 2.5, text: 'Cada línea va con su clip' }]
  }
  const base = subtitulosDeClips(calcularPosiciones(clips, {}), oido)
  const recortado = proyectarSubtitulos(base, calcularPosiciones(clips, ajustesCon({ 'esc-01': { desde: 1 } })))
  // De «Hoy vamos a» solo queda «a», entera pero con 0,09 s: sola parpadearía, y va con la línea que sigue (#321).
  assert.deepEqual(lineasDe(recortado)[0], ['a ver cómo queda', 0.08, 1.14])
  assert.equal(
    recortado.some((s) => s.texto === 'a'),
    false
  )
  for (let i = 0; i + 1 < recortado.length; i++)
    assert.ok(recortado[i].fin <= recortado[i + 1].inicio, `${recortado[i].texto} pisa a ${recortado[i + 1].texto}`)
  for (const s of recortado) assert.ok(s.fin - s.inicio >= MIN_LINEA_SUB, `${s.texto} dura menos del mínimo`)

  // Dos líneas que se pisan: la primera acaba donde empieza la siguiente, sin estirar ninguna.
  const pos = calcularPosiciones(clips, {})
  const pisadas = proyectarSubtitulos(
    [
      { id: 'a', texto: 'primera', inicio: 0.5, fin: 2 },
      { id: 'b', texto: 'segunda', inicio: 1.5, fin: 2.5 }
    ].map((s) => anclarSubtitulo(s, pos)),
    pos
  )
  assert.deepEqual(lineasDe(pisadas), [
    ['primera', 0.5, 1.5],
    ['segunda', 1.5, 2.5]
  ])
  // Un trozo de palabra por debajo del mínimo no se estira: se va.
  const corta = proyectarSubtitulos(
    [anclarSubtitulo({ id: 'c', texto: 'uy', inicio: 0.9, fin: 1.3 }, pos)],
    calcularPosiciones(clips, ajustesCon({ 'esc-01': { hasta: 0.95 } }))
  )
  assert.deepEqual(corta, [])
})

test('a 2× las líneas del clip duran la mitad', () => {
  const clips = [clip('esc-01', 4), clip('esc-02', 6)]
  const base = subtitulosDeClips(calcularPosiciones(clips, {}), OIDO)
  const rapido = proyectarSubtitulos(base, calcularPosiciones(clips, ajustesCon({ 'esc-02': { velocidad: 2 } })))
  assert.deepEqual(lineasDe(rapido).at(-1), ['hola mundo', 4.5, 5])
  assert.deepEqual(rapido.at(-1)?.palabras, [
    { t: 'hola', s: 4.5, e: 4.72 },
    { t: 'mundo', s: 4.72, e: 5 }
  ])
})

test('editar una línea la ancla a su clip; las de antes, sin ancla, se anclan al primer cambio del montaje', () => {
  const clips = [clip('esc-01', 4), clip('esc-02', 6)]
  const base = subtitulosDeClips(calcularPosiciones(clips, {}), OIDO)
  const vieja: SubtituloItem = { id: 'vieja', texto: 'de antes', inicio: 5.2, fin: 5.8 }
  const fuera: SubtituloItem = { id: 'fuera', texto: 'tras el final', inicio: 20, fin: 21 }
  const antes = { ajustes: {}, orden: [] as string[], subtitulos: [...base, vieja, fuera] }
  // La persona cambia el texto de «hola mundo» en el inspector: su ancla vieja ya no vale.
  const editada = antes.subtitulos.map((s) =>
    s.texto === 'hola mundo'
      ? { ...s, texto: 'hola gente', palabras: repartirPalabras('hola gente', s.inicio, s.fin) }
      : s
  )
  const tras = { ...antes, subtitulos: subtitulosTrasEdicion(antes, { ...antes, subtitulos: editada }, clips) ?? [] }
  const nueva = tras.subtitulos.find((s) => s.texto === 'hola gente')
  assert.equal(nueva?.ancla?.clip, 'esc-02')
  assert.deepEqual(
    nueva?.ancla?.palabras.map((w) => w.t),
    ['hola', 'gente']
  )
  // Las que no tocó quedan como estaban (las de antes, todavía sin ancla).
  assert.equal(
    tras.subtitulos.find((s) => s.id === 'vieja'),
    vieja
  )
  // Ahora recorta el primer clip: todo lo del segundo llega un segundo antes, también la línea de antes.
  const recorte = { ...tras, ajustes: ajustesCon({ 'esc-01': { desde: 1 } }) }
  const movidas = subtitulosTrasEdicion(tras, recorte, clips) ?? []
  assert.deepEqual(lineasDe(movidas), [
    ['tres', 0.1, 0.5],
    ['cuatro', 0.5, 1],
    // Se pisaba con «de antes»: acaba donde esa empieza.
    ['hola gente', 4, 4.2],
    ['de antes', 4.2, 4.8],
    ['tras el final', 20, 21]
  ])
  assert.equal(movidas.find((s) => s.id === 'vieja')?.ancla?.clip, 'esc-02')
  // Lo que no cae sobre un clip no tiene a qué anclarse y no se mueve.
  assert.equal(movidas.find((s) => s.id === 'fuera')?.ancla, undefined)
  // Una línea anclada se ancla donde está: proyectarla la deja igual.
  const sola = anclarSubtitulo(vieja, calcularPosiciones(clips, {}))
  assert.deepEqual(lineasDe(proyectarSubtitulos([sola], calcularPosiciones(clips, {}))), [['de antes', 5.2, 5.8]])
})

test('poner una transición nueva, o cambiar su duración, corre las líneas ancladas de lo que sigue', () => {
  const clips = [clip('esc-01', 4), clip('esc-02', 6)]
  const base = { ajustes: ajustesCon({ 'esc-01': {} }), orden: [] as string[] }
  const antes = { ...base, subtitulos: subtitulosDeClips(calcularPosiciones(clips, {}), OIDO) }
  const conUnion = (union: Partial<AjusteClip>, de: typeof antes) => {
    const ajustes = ajustesCon({ 'esc-01': union })
    return { ...base, ajustes, subtitulos: subtitulosTrasEdicion(de, { ...de, ajustes }, clips) ?? [] }
  }
  const hola = (ed: typeof antes) => ed.subtitulos.find((s) => s.texto === 'hola mundo')?.inicio
  assert.equal(hola(antes), 5)
  // Giro dura 0,5 s sin `transicionDur`; una de antes, 0,4.
  const giro = conUnion({ transicion: 'giro' }, antes)
  assert.equal(hola(giro), 4.5)
  const largo = conUnion({ transicion: 'giro', transicionDur: 0.9 }, giro)
  assert.equal(hola(largo), 4.1)
  assert.equal(hola(conUnion({ transicion: 'fade' }, largo)), 4.6)
  assert.deepEqual(lineasDe(conUnion({}, largo).subtitulos), lineasDe(antes.subtitulos))
})

test('dividir un clip en medio de una palabra no se lleva su línea', () => {
  const clips = [clip('esc-01', 4), clip('esc-02', 6)]
  const base = subtitulosDeClips(calcularPosiciones(clips, {}), OIDO)
  const antes = { ajustes: ajustesCon({ 'esc-01': {} }), orden: [] as string[], subtitulos: base }
  const cortar = (t: number) =>
    subtitulosTrasEdicion(antes, { ...antes, ajustes: ajustesCon({ 'esc-01': { cortes: [{ t }] } }) }, clips) ?? []
  // «cuatro» (1,5–2) es su línea entera y el corte cae dentro: se queda en el lado donde más suena.
  assert.deepEqual(lineasDe(cortar(1.6)), [
    ['uno dos tres', 0.5, 1.5],
    ['cuatro', 1.6, 2],
    ['hola mundo', 5, 6]
  ])
  // Dentro de una línea de varias palabras no la parte: el clip sigue siendo el mismo.
  assert.deepEqual(lineasDe(cortar(0.9)), lineasDe(base))
})

/* ---------- Líneas demasiado cortas para verse solas (issue 321) ---------- */

/** Las líneas de la pista: ninguna pisa a la siguiente ni dura menos del mínimo, y dicen `palabras` en su orden. */
const pistaEntera = (subs: SubtituloItem[], palabras: string[], caso: string) => {
  assert.deepEqual(
    subs.flatMap((s) => s.texto.split(' ')),
    palabras,
    caso
  )
  subs.forEach((s, i) => {
    assert.ok(s.fin - s.inicio >= MIN_LINEA_SUB - 1e-9, `${caso}: «${s.texto}» dura ${s.fin - s.inicio}`)
    if (i) assert.ok(subs[i - 1].fin <= s.inicio, `${caso}: «${subs[i - 1].texto}» pisa a «${s.texto}»`)
  })
}

test('a 4× una línea que no llega al mínimo se alarga si hay sitio, y si no, se junta con su vecina', () => {
  const clips = [clip('esc-01', 8)]
  const pista = (segmentos: { start: number; end: number; text: string }[]) =>
    subtitulosDeClips(calcularPosiciones(clips, ajustesCon({ 'esc-01': { velocidad: 4 } })), { 'esc-01': segmentos })
  // «sí» dura 0,05 s en la salida y está sola: se ve el mínimo.
  assert.deepEqual(lineasDe(pista([{ start: 4, end: 4.2, text: 'sí' }])), [['sí', 1, 1.1]])
  // Al final del clip crece hacia atrás: no se ve sobre lo que sigue.
  const final = pista([{ start: 7.8, end: 8, text: 'sí' }])
  assert.deepEqual(lineasDe(final), [['sí', 1.9, 2]])
  // «cuatro» (0,08 s) toca a las dos de sus lados: va con la de antes.
  const juntas = pista([
    { start: 0, end: 2, text: 'uno dos tres' },
    { start: 2, end: 2.32, text: 'cuatro' },
    { start: 2.32, end: 4, text: 'cinco seis' }
  ])
  assert.deepEqual(lineasDe(juntas), [
    ['uno dos tres cuatro', 0, 0.58],
    ['cinco seis', 0.58, 1]
  ])
  // Sigue anclada con todas sus palabras: volver a ponerla da lo mismo.
  const pos = calcularPosiciones(clips, ajustesCon({ 'esc-01': { velocidad: 4 } }))
  assert.deepEqual(proyectarSubtitulos(juntas, pos), juntas)
  assert.deepEqual(proyectarSubtitulos(final, pos), final)
})

test('dividir antes de guardar los subtítulos no se lleva la línea de una palabra que cruza el corte', () => {
  const clips = [clip('esc-01', 4)]
  const con = (ajuste: Partial<AjusteClip>) =>
    lineasDe(
      subtitulosDeClips(calcularPosiciones(clips, ajustesCon({ 'esc-01': ajuste })), {
        'esc-01': [{ start: 1.5, end: 2, text: 'cuatro' }]
      })
    )
  // La misma línea que con los subtítulos ya guardados (`partirSubtitulos`): en el lado donde más suena.
  assert.deepEqual(con({ cortes: [{ t: 1.6 }] }), [['cuatro', 1.6, 2]])
  assert.deepEqual(con({ cortes: [{ t: 1.9 }] }), [['cuatro', 1.5, 1.9]])
  // Con un pedazo de la palabra quitado ya no se oye entera: se va, como siempre.
  assert.deepEqual(con({ cortes: [{ t: 1.6 }], quita: [[1.9, 2.5]] }), [])
  assert.deepEqual(con({ hasta: 1.9 }), [])
})

test('barrido: insertar o dividir donde sea no pierde ninguna palabra, a 0,5×, 1×, 2× y 4×', () => {
  // mulberry32: siempre los mismos casos.
  let semilla = 321
  const azar = () => {
    semilla = (semilla + 0x6d2b79f5) | 0
    let x = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  const cent = (n: number) => Math.round(n * 100) / 100
  const clips = [clip('esc-01', 12), clip('esc-02', 4)]
  for (const velocidad of [0.5, 1, 2, 4])
    for (let vuelta = 0; vuelta < 1500; vuelta++) {
      const oido: { start: number; end: number; text: string }[] = []
      let n = 0
      for (let t = azar(); t < 11; ) {
        const fin = cent(Math.min(12, t + 0.1 + azar() * 2.4))
        const cuantas = 1 + Math.floor(azar() * 5)
        oido.push({ start: cent(t), end: fin, text: Array.from({ length: cuantas }, () => `p${++n}`).join(' ') })
        t = fin + (azar() < 0.5 ? 0 : azar() * 0.8)
      }
      const trans = { 'esc-01': oido, 'esc-02': [{ start: 0, end: 1, text: 'final' }] }
      const palabras = [...Array.from({ length: n }, (_, k) => `p${k + 1}`), 'final']
      const ajuste = { ...ajusteBase(), hasta: 12, velocidad }
      const antes = { ajustes: { 'esc-01': ajuste } as Record<string, AjusteClip>, orden: ['esc-01', 'esc-02'] }
      const base = subtitulosDeClips(calcularPosiciones(clips, antes.ajustes, antes.orden), trans)
      const t = cent(0.01 + azar() * 11.98)
      const caso = `${velocidad}×, vuelta ${vuelta}, en ${t}`
      pistaEntera(base, palabras, `${caso}, sin tocar`)
      // Una foto en medio: la segunda mitad pasa a una copia (`insertarEnLinea`).
      const fuentes = [{ id: 'foto', ruta: 'imagenes/foto.png', tipo: 'imagen' as const }]
      const despues = {
        ajustes: {
          'esc-01': { ...ajuste, hasta: t },
          foto: { ...ajusteBase(), hasta: 3 },
          'esc-01~p1': { ...ajuste, fuente: 'esc-01', desde: t }
        },
        orden: ['esc-01', 'foto', 'esc-01~p1', 'esc-02'],
        fuentes,
        subtitulos: base
      }
      const tras = subtitulosTrasEdicion({ ...antes, subtitulos: base }, despues, clips) ?? []
      pistaEntera(tras, palabras, `${caso}, con una foto`)
      // Un corte, con la pista guardada y sin guardar. Un lado que no llega a pedazo se quita del video, y lo suyo con
      // él: sin guardar, solo cuentan los cortes que dejan los dos.
      const cortado = { ...antes, ajustes: { 'esc-01': { ...ajuste, cortes: [{ t }] } } }
      const guardada = subtitulosTrasEdicion({ ...antes, subtitulos: base }, { ...cortado, subtitulos: base }, clips)
      pistaEntera(guardada ?? [], palabras, `${caso}, dividido`)
      if (Math.min(t, 12 - t) / velocidad < 0.2 || Math.min(t, 12 - t) < 0.2) continue
      const pos = calcularPosiciones(clips, cortado.ajustes, cortado.orden)
      pistaEntera(subtitulosDeClips(pos, trans), palabras, `${caso}, dividido sin guardar`)
    }
})

test('las escenas con voz generada se subtitulan con su guion, donde suena cada línea', () => {
  const lineas = [
    { quien: 'Ana', texto: 'Hola.' },
    { quien: 'Beto', texto: '¿Qué tal?' }
  ]
  const enMp4: LineaEnMp4[] = [
    { voz: 'voz-a', texto: 'Hola.', dur: 1 },
    { voz: 'voz-b', texto: '¿Qué tal?', dur: 2 }
  ]
  // La regla de `voz_tts.py` (`tiemposDeVoz`): la primera a 0,3 s, cada una tras la anterior y 0,35 s.
  assert.deepEqual(segmentosDeVoz(lineas, enMp4, 6), [
    { start: VOZ_INICIO, end: 1.3, text: 'Hola.' },
    { start: 1.65, end: 3.65, text: '¿Qué tal?' }
  ])
})

/**
 * Lo que devolvió `ganancia_musica` (`pistas.py`), en diezmilésimas, con una voz de 11 s masterizada a −14 LUFS y con sus
 * pausas, en una música de 12 s con los fundidos de 2,5 y 3 s de Crimen y Política.
 */
const GANANCIA_REAL = [
  '0 200 400 27 24 32 40 50 60 72 85 99 114 124 141 160 109 123 137 154 171 190 211 134 148 163 180 182 180',
  '198 217 237 184 190 208 226 246 268 292 317 344 374 406 440 440 459 497 538 324 335 362 373 283 299 317',
  '336 356 376 399 305 294 311 329 349 369 391 414 438 464 492 521 551 584 618 655 693 734 778 823 872 903',
  '318 336 356 377 399 423 448 474 397 421 446 472 500 529 435 461 488 379 354 375 397 420 445 471 499 528',
  '311 299 317 335 355 376 398 422 447 473 501 382 360 381 403 427 452 479 293 310 329 348 368 390 413 438',
  '395 418 435 317 336 356 273 289 306 324 344 364 385 408 315 277 292 309 328 347 368 389 412 436 275 292',
  '309 327 346 367 288 286 303 320 339 359 381 403 375 397 420 445 472 499 529 560 593 628 654 681 708 737',
  '767 797 828 269 279 290 300 312 323 335 347 272 249 257 266 275 284 293 302 311 240 193 198 203 209 153',
  '157 160 164 167 170 173 116 101 102 103 104 104 104 104 103 102 100 98 95 92 87 82 76 69 61 52 41 29 15',
  '0'
]
  .join(' ')
  .split(' ')
  .map((n) => Number(n) / 1e4)

const enDb = (g: number) => 20 * Math.log10(g)

test('la envolvente de la música de un estilo se vuelve sus fundidos y su ducking', () => {
  const r = ajustesDeGanancia(GANANCIA_REAL, 12, [0, 11])
  assert.ok(r)
  assert.ok(Math.abs(r.fadeIn - 2.5) <= 0.3, `entra en ${r.fadeIn} s, y el estilo en 2,5`)
  assert.ok(Math.abs(r.fadeOut - 3) <= 0.3, `sale en ${r.fadeOut} s, y el estilo en 3`)
  // Con la voz a −14 LUFS el estilo baja la música unos 28 dB, y el Editor hasta 26 (`DUCKING_MAX`).
  const bajo = GANANCIA_REAL.slice(60, 170).sort((a, b) => a - b)[55]
  const editor = enDb(factorDucking(r, true))
  assert.ok(Math.abs(editor - enDb(bajo)) <= 3, `el Editor la baja ${editor} dB y el estilo ${enDb(bajo)}`)
  // Sin saber dónde suena la voz, lo que baja sigue siendo ducking y no un fundido larguísimo.
  const sinVoz = ajustesDeGanancia(GANANCIA_REAL, 12)
  assert.equal(sinVoz?.ducking, r.ducking)
  assert.ok(Math.abs((sinVoz?.fadeIn ?? 0) - 2.5) <= 0.3 && Math.abs((sinVoz?.fadeOut ?? 0) - 3) <= 0.5)
})

/** Una envolvente de `dura` segundos con sus fundidos, y `baja` dB menos entre los segundos de `voz`. */
const envolvente = (dura: number, entra: number, sale: number, baja = 0, voz: [number, number] = [0, 0]) =>
  Array.from({ length: Math.ceil(dura / PASO_GANANCIA) + 1 }, (_, i) => {
    const t = i * PASO_GANANCIA
    const fundido = Math.min(1, entra ? t / entra : 1, sale ? Math.max(0, (dura - t) / sale) : 1)
    return Math.round(fundido * (t >= voz[0] && t < voz[1] ? 10 ** (baja / 20) : 1) * 1e4) / 1e4
  })

test('de una envolvente sin voz salen solo los fundidos; con una voz a mitad, también lo que baja en ella', () => {
  assert.deepEqual(ajustesDeGanancia(envolvente(20, 0.6, 1.6), 20), { fadeIn: 0.6, fadeOut: 1.6 })
  assert.deepEqual(ajustesDeGanancia(envolvente(20, 0, 0), 20), { fadeIn: 0, fadeOut: 0 })
  assert.deepEqual(ajustesDeGanancia(envolvente(20, 1, 1.5, -12, [4, 15]), 20, [4, 15]), {
    fadeIn: 1,
    fadeOut: 1.5,
    ducking: 0.75
  })
})

test('una envolvente rota, vacía, callada o más corta que la música no da ajustes', () => {
  const sana = envolvente(10, 1, 1)
  const rotas: [string, unknown][] = [
    ['sin ella', undefined],
    ['null', null],
    ['un número', 0.5],
    ['un objeto', { 0: 1 }],
    ['vacía', []],
    ['un valor', [1]],
    ['corta', sana.slice(0, 150)],
    ['callada', sana.map(() => 0)],
    ['con un hueco', sana.with(20, null as unknown as number)],
    ['con un texto', sana.with(20, '0.5' as unknown as number)],
    ['con NaN', sana.with(20, Number.NaN)],
    ['negativa', sana.with(20, -0.1)],
    ['de más de 1', sana.with(20, 1.5)],
    ['en pares', sana.map((g, i) => [i, g])]
  ]
  for (const [que, g] of rotas) assert.equal(ajustesDeGanancia(g, 10, [0, 10]), null, que)
  assert.equal(ajustesDeGanancia(sana, 0), null)
  assert.ok(ajustesDeGanancia(sana, 10))
})

test('leerEscenaDistinta lee la línea de `unir.py`, y nada que no lo sea', () => {
  const escena = { clip: 'esc-02', guion: 'Mañana iré al «río».', oido: '' }
  // Como la escribe Python: las tildes escapadas, para que ningún trozo de la salida las parta.
  const linea =
    'HERMIT_GUION: {"clip": "esc-02", "guion": "Ma\\u00f1ana ir\\u00e9 al \\u00abr\\u00edo\\u00bb.", "oido": ""}\r'
  assert.deepEqual(leerEscenaDistinta(linea), escena)
  for (const otra of ['HERMIT_ETAPA: Montaje|2.5', 'HERMIT_GUION: {"clip": "esc-02"', 'HERMIT_GUION: {"clip": 2}', ''])
    assert.equal(leerEscenaDistinta(otra), null, otra)
})

test('leerMotivo lee por qué no salió el export, en una línea y sin pasar de su largo', () => {
  assert.equal(
    leerMotivo('HERMIT_MOTIVO: "No suena nada: a\\u00f1ade m\\u00fasica."\r'),
    'No suena nada: añade música.'
  )
  assert.equal(leerMotivo('HERMIT_MOTIVO: "uno\\n  dos"'), 'uno dos')
  const largo = leerMotivo(`HERMIT_MOTIVO: "${'palabra '.repeat(80)}"`) ?? ''
  assert.ok(largo.length <= 160 && largo.endsWith('…'), largo)
  for (const otra of ['No suena nada', 'HERMIT_MOTIVO: sin comillas', 'HERMIT_MOTIVO: 3', 'HERMIT_MOTIVO: " "', ''])
    assert.equal(leerMotivo(otra), null, otra)
})

test('el aviso nombra cada escena que no dice lo de su guion', () => {
  const con = (...clips: string[]) => avisoDeEscenas(clips.map((clip) => ({ clip, guion: 'a', oido: 'b' })))
  assert.equal(con('esc-02'), 'La escena 2 no dice lo que pide su guion')
  assert.equal(con('esc-02', 'esc-11'), 'Las escenas 2 y 11 no dicen lo que pide su guion')
  assert.equal(con('esc-01', 'esc-02', 'esc-11'), 'Las escenas 1, 2 y 11 no dicen lo que pide su guion')
})

test('el aviso de las escenas, en inglés', (t) => {
  t.after(() => ponerIdioma('es-419'))
  ponerIdioma('en')
  const con = (...clips: string[]) => avisoDeEscenas(clips.map((clip) => ({ clip, guion: 'a', oido: 'b' })))
  assert.equal(con('esc-02'), 'Scene 2 doesn’t say what its script asks for')
  assert.equal(con('esc-02', 'esc-11'), 'Scenes 2 and 11 don’t say what their scripts ask for')
  assert.equal(con('esc-01', 'esc-02', 'esc-11'), 'Scenes 1, 2, and 11 don’t say what their scripts ask for')
})

/* ---------- Imágenes encima del video (Spec 15.J1) ---------- */

const LOGO: ImagenEncima = { id: 'img-1', src: 'imagenes/logo.png', desde: 1, hasta: 3, x: 0.5, y: 0.5, ancho: 0.5 }

test('una imagen encima se guarda en sus rangos y sin lo que vale por defecto', () => {
  assert.deepEqual(
    normalizarImagenes([
      { ...LOGO, src: './imagenes\\logo.png', rotacion: 0, opacidad: 1, fadeIn: 0, fadeOut: 0, fila: 0, keyframes: [] }
    ]),
    [LOGO]
  )
  const keyframes = [{ t: 1, x: 0.1, escala: 2, curva: 'suave', brillo: 0.3 }, { t: 0 }, { x: 1 }]
  assert.deepEqual(
    normalizarImagenes({
      imagenes: [
        { ...LOGO, x: 9, y: -9, ancho: 0, alto: 0.333333, rotacion: 500, opacidad: -1, fadeIn: 99, fila: 40, keyframes }
      ]
    }),
    [
      {
        ...LOGO,
        x: 2,
        y: -1,
        ancho: 0.01,
        alto: 0.3333,
        rotacion: 180,
        opacidad: 0,
        fadeIn: 10,
        keyframes: [{ t: 0 }, { t: 1, escala: 2, x: 0.1, curva: 'suave' }],
        fila: 23
      }
    ],
    'los keyframes, en orden y sin color'
  )
  // Sin sus medidas: en el centro, a medio cuadro y lo que dura una foto al insertarse.
  assert.deepEqual(normalizarImagenes([{ id: 'a', src: 'b.JPG' }]), [
    { id: 'a', src: 'b.JPG', desde: 0, hasta: hastaAlInsertar('imagen', undefined), x: 0.5, y: 0.5, ancho: 0.5 }
  ])
  // Lo que no vale no entra: fuera del proyecto, otro tipo de archivo, sin id o con uno repetido.
  for (const src of ['/etc/logo.png', '../logo.png', 'C:\\logo.png', 'https://x.y/logo.png', 'clip.mp4', '', 7])
    assert.deepEqual(normalizarImagenes([{ ...LOGO, src }]), [], String(src))
  assert.deepEqual(normalizarImagenes([{ ...LOGO, id: '' }, LOGO, { ...LOGO, x: 0 }]), [LOGO])
  assert.deepEqual(normalizarImagenes(undefined), [])
  assert.equal(normalizarImagenes(Array.from({ length: 60 }, (_, i) => ({ ...LOGO, id: `i${i}` }))).length, 40)
})

test('las imágenes encima se guardan y se leen, y sin ninguna el documento es el de antes', () => {
  const con = serializarRecortes({}, new Set(), [], [], { imagenes: [LOGO] })
  assert.deepEqual(con.imagenes, [LOGO])
  assert.deepEqual(normalizarImagenes(JSON.parse(JSON.stringify(con))), [LOGO])
  assert.deepEqual(serializarRecortes({}, new Set(), [], [], { imagenes: [] }), { version: 2, clips: {} })
})

test('una imagen de una fila de más abajo va delante; en la misma, la que viene después', () => {
  const de = (id: string, fila?: number) => ({ ...LOGO, id, ...(fila ? { fila } : {}) })
  assert.deepEqual(
    enOrdenDeDibujo([de('abajo', 3), de('arriba'), de('arriba-2'), de('media', 1)]).map((im) => im.id),
    ['arriba', 'arriba-2', 'media', 'abajo']
  )
})

test('la caja de una imagen encima: su centro, su tamaño, su giro y su opacidad en cada momento', () => {
  const marco = { ancho: 1080, alto: 1920 }
  const foto = { ancho: 300, alto: 200 }
  const quieta = { x: 540, y: 960, ancho: 540, alto: 360, rotacion: 0, opacidad: 1 }
  assert.deepEqual(cajaDeImagen(LOGO, 1, marco, foto), quieta)
  // Se ve desde `desde` y hasta antes de `hasta`, aunque el tiempo del cuadro no sea exacto.
  assert.equal(cajaDeImagen(LOGO, 0.99, marco, foto), undefined)
  assert.equal(cajaDeImagen(LOGO, 3, marco, foto), undefined)
  assert.equal(cajaDeImagen({ ...LOGO, desde: 0.1, hasta: 0.3 }, 0.1 + 0.2, marco, foto), undefined)
  assert.ok(cajaDeImagen({ ...LOGO, desde: 0.3 }, 0.1 + 0.2 - 1e-9, marco, foto))
  // Estirada, no depende del archivo.
  assert.equal(cajaDeImagen({ ...LOGO, alto: 0.1 }, 1, marco, foto)?.alto, 192)
  // Los keyframes, en segundos desde que aparece y encima de lo suyo.
  const movida: ImagenEncima = {
    ...LOGO,
    rotacion: 10,
    opacidad: 0.5,
    keyframes: [{ t: 0 }, { t: 1, x: 0.1, y: -0.2, escala: 2, rotacion: 80, opacidad: 0.5, curva: 'suave' }]
  }
  const p = curvaAnim('suave', 0.5)
  const medio = cajaDeImagen(movida, 1.5, marco, foto)
  assert.ok(medio)
  const cerca = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} y ${b}`)
  cerca(medio.x, (0.5 + 0.1 * p) * 1080)
  cerca(medio.y, (0.5 - 0.2 * p) * 1920)
  cerca(medio.ancho, 540 * (1 + p))
  cerca(medio.alto, 360 * (1 + p))
  cerca(medio.rotacion, 10 + 80 * p)
  cerca(medio.opacidad, 0.5 * (1 - 0.5 * p))
  // Los fundidos multiplican; uno más largo que la imagen dura lo que ella.
  const fundida = { ...LOGO, opacidad: 0.8, fadeIn: 1, fadeOut: 9 }
  cerca(cajaDeImagen(fundida, 1.5, marco, foto)?.opacidad ?? 0, 0.8 * 0.5 * 0.75)
})

test('sin pista principal, el proyecto dura hasta lo último que suena o se ve, también una imagen encima', () => {
  const texto = normalizarTextos([{ id: 't', texto: 'Hola', desde: 0, hasta: 2 }])
  assert.equal(largoDelProyecto(0, {}), 0)
  assert.equal(largoDelProyecto(0, { textos: texto, imagenes: [LOGO] }), 3)
  assert.equal(largoDelProyecto(0, { textos: texto, imagenes: [{ ...LOGO, hasta: 1.5 }] }), 2)
  assert.equal(largoDelProyecto(1.2, { imagenes: [LOGO] }), 1.2, 'con pista principal, manda ella')
})

// Issue 344: en un proyecto armado a mano, su MP4 entraba delante como `video-01`. Lo guardado así se arregla solo.
const FOTOS: FuenteDeclarada[] = [
  { id: 'imagen-1', ruta: 'imagenes/a.png', tipo: 'imagen' },
  { id: 'imagen-2', ruta: 'imagenes/b.png', tipo: 'imagen' }
]
const conExport = [
  clip('video-01', 5),
  { ...clip('imagen-1', 2), tipo: 'imagen' as const },
  { ...clip('imagen-2', 3), tipo: 'imagen' as const }
]
const PROPIOS = new Set(['video-01'])
const fotos = { 'imagen-1': { hasta: 2 }, 'imagen-2': { hasta: 3 } }

test('sinExportPropio quita el clip del export con sus copias, su audio separado y su lugar en el orden', () => {
  const doc = {
    version: 2 as const,
    fuentes: FOTOS,
    formato: 'vertical' as const,
    clips: { ...fotos, 'video-01': { volumen: 0.5 }, 'video-01~dup1': { fuente: 'video-01', hasta: 2 } },
    orden: ['video-01', 'imagen-2', 'video-01~dup1', 'imagen-1'],
    audios: [
      pista({ id: 'sep', inicio: 0, fin: 5, en: 0, origenClip: 'video-01' }),
      pista({ id: 'mus', inicio: 0, fin: 9, en: 0 })
    ]
  }
  assert.ok(nombraClip(doc, PROPIOS))
  const limpio = sinExportPropio(doc, conExport, PROPIOS)
  assert.ok(!nombraClip(limpio, PROPIOS))
  assert.deepEqual(limpio, {
    version: 2,
    fuentes: FOTOS,
    formato: 'vertical',
    clips: fotos,
    orden: ['imagen-2', 'imagen-1'],
    audios: [doc.audios[1]]
  })
})

test('sinExportPropio deja cada audio, texto, imagen encima y subtítulo sobre lo que se veía', () => {
  const texto = (id: string, desde: number) => ({ id, texto: id, desde, hasta: desde + 1 })
  const palabra = (s: number) => [{ t: 'hola', s, e: s + 1 }]
  const doc = {
    version: 2 as const,
    fuentes: FOTOS,
    clips: fotos,
    orden: ['video-01', 'imagen-1', 'imagen-2'],
    // Sobre el export (0-5 s), el segundo es el del montaje; sobre una foto (5-7 y 7-10 s), va con ella.
    audios: [pista({ id: 'mus', inicio: 0, fin: 9, en: 7.5 })],
    textos: [texto('de-antes', 1), texto('sobre-la-foto', 5.5)],
    imagenes: [
      { ...LOGO, id: 'img-1', desde: 1, hasta: 3 },
      { ...LOGO, id: 'img-2', desde: 5.5, hasta: 9 }
    ],
    subtitulos: [
      { id: 'suelto', inicio: 8, fin: 9, texto: 'hola', palabras: palabra(8) },
      {
        id: 'en-el-export',
        inicio: 4,
        fin: 5,
        texto: 'hola',
        palabras: palabra(4),
        ancla: { clip: 'video-01', palabras: palabra(4) }
      },
      // «Auto» oyó lo mismo en el export y en su clip: queda la línea del clip.
      {
        id: 'repetido',
        inicio: 0,
        fin: 1,
        texto: 'hola',
        palabras: palabra(0),
        ancla: { clip: 'video-01', palabras: palabra(0) }
      },
      {
        id: 'en-la-foto',
        inicio: 5,
        fin: 6,
        texto: 'hola',
        palabras: palabra(5),
        ancla: { clip: 'imagen-1', palabras: palabra(0) }
      }
    ]
  }
  const limpio = sinExportPropio(doc, conExport, PROPIOS)
  assert.equal(limpio.audios?.[0].en, 2.5)
  assert.deepEqual(limpio.textos, [texto('de-antes', 1), texto('sobre-la-foto', 0.5)])
  assert.deepEqual(limpio.imagenes, [doc.imagenes[0], { ...LOGO, id: 'img-2', desde: 0.5, hasta: 4 }])
  assert.deepEqual(limpio.subtitulos, [
    { id: 'suelto', inicio: 3, fin: 4, texto: 'hola', palabras: palabra(3) },
    { id: 'en-el-export', inicio: 4, fin: 5, texto: 'hola', palabras: palabra(4) },
    doc.subtitulos[3]
  ])
})

// Issue 351: lo que se editó con la carpeta entera en una línea se reparte entre sus videos.
test('soloDelClip da a cada video lo suyo, en sus propios segundos', () => {
  const texto = (id: string, desde: number, hasta = desde + 1) => ({ id, texto: id, desde, hasta })
  const efecto = (id: string, desde: number, hasta: number) => ({ id, tipo: 'vineta' as const, desde, hasta })
  const palabra = (s: number) => [{ t: 'hola', s, e: s + 1 }]
  // La línea: dos (1-4 → 0-3 s), una foto de la persona (3-5 s), uno (5-10 s) y una copia de dos (10-11 s).
  const linea = [clip('uno', 5), clip('dos', 4), { ...clip('imagen-1', 2), tipo: 'imagen' as const }]
  const ancla = { clip: 'uno', palabras: palabra(2) }
  const doc = {
    version: 2 as const,
    formato: 'vertical' as const,
    fuentes: [FOTOS[0]],
    clips: { dos: { desde: 1 }, 'imagen-1': { hasta: 2 }, 'dos~dup1': { fuente: 'dos', hasta: 1 } },
    orden: ['dos', 'imagen-1', 'uno', 'dos~dup1'],
    audios: [
      pista({ id: 'mus', inicio: 0, fin: 9, en: 5.5 }),
      pista({ id: 'sep', inicio: 0, fin: 3, en: 6, origenClip: 'dos' })
    ],
    textos: [
      texto('en-dos', 1),
      texto('en-la-foto', 4),
      texto('en-uno', 7),
      texto('en-la-copia', 10.2),
      texto('al-final', 20)
    ],
    imagenes: [{ ...LOGO, id: 'img-1', desde: 5, hasta: 6 }],
    efectos: [efecto('ef-1', 1, 2), efecto('ef-2', 6, 9)],
    subtitulos: [
      { id: 'suelto', inicio: 8, fin: 9, texto: 'hola', palabras: palabra(8) },
      { id: 'anclado', inicio: 7, fin: 8, texto: 'hola', palabras: palabra(7), ancla }
    ]
  }
  assert.deepEqual(soloDelClip(doc, linea, 'uno'), {
    version: 2,
    formato: 'vertical',
    clips: {},
    orden: ['uno'],
    audios: [{ ...doc.audios[0], en: 0.5 }],
    textos: [texto('en-uno', 2)],
    imagenes: [{ ...LOGO, id: 'img-1', desde: 0, hasta: 1 }],
    efectos: [efecto('ef-2', 1, 4)],
    subtitulos: [{ id: 'suelto', inicio: 3, fin: 4, texto: 'hola', palabras: palabra(3) }, doc.subtitulos[1]]
  })
  assert.deepEqual(soloDelClip(doc, linea, 'dos'), {
    version: 2,
    formato: 'vertical',
    fuentes: [FOTOS[0]],
    clips: doc.clips,
    orden: ['dos', 'imagen-1', 'dos~dup1'],
    audios: [{ ...doc.audios[1], en: 0 }],
    textos: [texto('en-dos', 1), texto('en-la-foto', 4), texto('en-la-copia', 5.2), texto('al-final', 15)],
    imagenes: [],
    efectos: [efecto('ef-1', 1, 2)],
    subtitulos: []
  })
})

test('soloDelClip: un video quitado de la línea empieza limpio', () => {
  const doc = { version: 2 as const, clips: { uno: { quita: [[0, 5]] as [number, number][] }, dos: { desde: 1 } } }
  const linea = [clip('uno', 5), clip('dos', 4)]
  assert.deepEqual(soloDelClip(doc, linea, 'uno').clips, {})
  assert.deepEqual(soloDelClip(doc, linea, 'dos').clips, { dos: { desde: 1 } })
})

test('renombrarClip cambia el nombre en todo lo que lo nombra, y nada más', () => {
  const con = (n: string) => ({
    version: 2 as const,
    clips: { [n]: { desde: 1 }, otro: { desde: 2 }, 'c~dup1': { fuente: n } },
    orden: ['otro', n, 'c~dup1'],
    audios: [
      pista({ id: 'sep', inicio: 0, fin: 3, en: 0, origenClip: n }),
      pista({ id: 'm', inicio: 0, fin: 3, en: 0 })
    ],
    subtitulos: [{ id: 's', inicio: 0, fin: 1, texto: 'a', ancla: { clip: n, palabras: [] } }]
  })
  assert.deepEqual(renombrarClip(con('video-01'), 'video-01', 'final'), con('final'))
  assert.deepEqual(renombrarClip({ version: 2, clips: {} }, 'video-01', 'final'), { version: 2, clips: {} })
})
