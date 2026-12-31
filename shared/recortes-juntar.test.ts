import assert from 'node:assert/strict'
import test from 'node:test'
import { claveSnapshot, crearGuardado, editorClipsReducer, estadoInicialEditor } from './editor-clips.ts'
import type { EfectoEncima } from './efectos.ts'
import { ponerIdioma } from './idioma.ts'
import {
  ajusteBase,
  type AjusteClip,
  type ClipRecorte,
  type ImagenEncima,
  type OverlayTexto,
  type PistaAudio,
  type SubtituloItem
} from './recortes.ts'
import { type EdicionConFuentes, juntarEdiciones } from './recortes-juntar.ts'

/*
 * Juntar lo que la persona tiene en el Editor con lo que otro guardó mientras tanto (issue 361): elemento por elemento,
 * contra lo último guardado. Lo que cambió uno solo se queda; lo que cambiaron los dos, como lo tiene la persona, y se
 * dice cuál.
 */

const clip = (nombre: string, duracion = 5): ClipRecorte => ({
  ...ajusteBase(),
  nombre,
  ruta: `/p/clips/${nombre}.mp4`,
  duracion
})
const CLIPS = [clip('esc-01'), clip('esc-02'), clip('esc-03')]
const ajuste = (cambio: Partial<AjusteClip> = {}): AjusteClip => ({ ...ajusteBase(), ...cambio })
const texto = (id: string, cambio: Partial<OverlayTexto> = {}): OverlayTexto => ({
  id,
  texto: `Texto ${id}`,
  desde: 0,
  hasta: 2,
  ...cambio
})
const audio = (id: string, cambio: Partial<PistaAudio> = {}): PistaAudio => ({
  id,
  nombre: `Audio ${id}`,
  src: `audio/${id}.mp3`,
  inicio: 0,
  fin: 3,
  en: 0,
  volumen: 1,
  silencio: false,
  fadeIn: 0,
  fadeOut: 0,
  ...cambio
})
const imagen = (id: string, src: string): ImagenEncima => ({ id, src, desde: 0, hasta: 3, x: 0.5, y: 0.5, ancho: 0.5 })
const efecto = (id: string, cambio: Partial<EfectoEncima> = {}): EfectoEncima => ({
  id,
  tipo: 'vineta',
  desde: 0,
  hasta: 3,
  ...cambio
})
/** Una línea anclada a su clip: de 1 a 2 s de su fuente, en el segundo `en` de la salida. */
const linea = (id: string, enClip: string, en: number, dice = id): SubtituloItem => ({
  id,
  texto: dice,
  inicio: en,
  fin: en + 1,
  palabras: [{ t: dice, s: en, e: en + 1 }],
  ancla: { clip: enClip, palabras: [{ t: dice, s: 1, e: 2 }] }
})
const BASE: EdicionConFuentes = {
  ajustes: { 'esc-01': ajuste(), 'esc-02': ajuste(), 'esc-03': ajuste() },
  orden: [],
  audios: [audio('a1'), audio('a2')],
  textos: [texto('t1'), texto('t2')],
  imagenes: [],
  subtitulos: [linea('s1', 'esc-01', 1), linea('s2', 'esc-02', 6), linea('s3', 'esc-03', 11)]
}
const juntar = (mia: EdicionConFuentes, suya: EdicionConFuentes, base = BASE, clips = CLIPS) => {
  const r = juntarEdiciones(base, [mia], suya, { clips, conAnclas: true })
  return { edicion: r.juntas[0], choques: r.choques, clips: r.clips }
}
const ids = (l: { id: string }[] | undefined) => l?.map((x) => x.id)

test('lo que cambió uno solo se queda, sea de quien sea', () => {
  const { edicion, choques } = juntar(
    {
      ...BASE,
      ajustes: { ...BASE.ajustes, 'esc-01': ajuste({ volumen: 0.5 }) },
      audios: [BASE.audios[0], audio('a2', { en: 4 })],
      textos: [texto('t1', { texto: 'De la persona' }), texto('t2')],
      formato: 'cuadrado'
    },
    {
      ...BASE,
      ajustes: { ...BASE.ajustes, 'esc-02': ajuste({ velocidad: 2 }) },
      audios: [audio('a1', { volumen: 0.2 }), BASE.audios[1], audio('a3')],
      textos: [texto('t1'), texto('t2'), texto('t3', { texto: 'Del agente' })],
      imagenes: [imagen('img-1', 'imagenes/a.png')],
      subEstilo: { plantilla: 'halo' }
    }
  )
  assert.deepEqual(choques, [])
  assert.equal(edicion.ajustes['esc-01'].volumen, 0.5)
  assert.equal(edicion.ajustes['esc-02'].velocidad, 2)
  assert.deepEqual(
    edicion.audios.map((a) => [a.id, a.en, a.volumen]),
    [
      ['a1', 0, 0.2],
      ['a2', 4, 1],
      ['a3', 0, 1]
    ]
  )
  assert.deepEqual(
    edicion.textos?.map((t) => t.texto),
    ['De la persona', 'Texto t2', 'Del agente']
  )
  assert.deepEqual(ids(edicion.imagenes), ['img-1'])
  assert.equal(edicion.formato, 'cuadrado')
  assert.equal(edicion.subEstilo?.plantilla, 'halo')
})

test('lo que cambiaron los dos se queda como lo tiene la persona, y se dice qué fue', () => {
  const { edicion, choques } = juntar(
    {
      ...BASE,
      ajustes: { ...BASE.ajustes, 'esc-01': ajuste({ volumen: 0.5 }) },
      textos: [texto('t1', { texto: 'Mío' }), texto('t2')],
      formato: 'cuadrado'
    },
    {
      ...BASE,
      ajustes: { ...BASE.ajustes, 'esc-01': ajuste({ velocidad: 2 }) },
      textos: [texto('t1', { texto: 'Suyo' }), texto('t2')],
      formato: 'horizontal'
    }
  )
  assert.deepEqual(edicion.ajustes['esc-01'], ajuste({ volumen: 0.5 }))
  assert.equal(edicion.textos?.[0].texto, 'Mío')
  assert.equal(edicion.formato, 'cuadrado')
  assert.deepEqual(choques, ['el clip «esc-01»', 'el texto «Mío»', 'el formato'])
})

test('el mismo cambio en los dos no es un choque, aunque uno venga redondeado por el servidor', () => {
  const mia = { ...BASE, ajustes: { ...BASE.ajustes, 'esc-01': ajuste({ volumen: 0.501234, audioOffset: 0.001 }) } }
  const suya = { ...BASE, ajustes: { ...BASE.ajustes, 'esc-01': ajuste({ volumen: 0.5 }) } }
  assert.deepEqual(juntar(mia, suya).choques, [])
})

test('quitado por uno y cambiado por el otro: vale lo de la persona, y se dice', () => {
  const sin = { ...BASE, textos: [BASE.textos![1]] }
  const cambiado = { ...BASE, textos: [texto('t1', { texto: 'Otro' }), BASE.textos![1]] }
  const quito = juntar(sin, cambiado)
  assert.deepEqual(ids(quito.edicion.textos), ['t2'])
  assert.deepEqual(quito.choques, ['el texto «Otro»'])
  const cambio = juntar(cambiado, sin)
  assert.deepEqual(ids(cambio.edicion.textos), ['t1', 't2'])
  assert.deepEqual(cambio.choques, ['el texto «Otro»'])
  // Quitado sin que el otro lo tocara: se va, lo quite quien lo quite.
  assert.deepEqual(ids(juntar(sin, { ...BASE, audios: [] }).edicion.textos), ['t2'])
  assert.deepEqual(ids(juntar({ ...BASE, audios: [] }, sin).edicion.textos), ['t2'])
})

test('dos cosas nuevas con el mismo id son dos: la del otro toma uno libre', () => {
  const mia = { ...BASE, imagenes: [imagen('img-1', 'imagenes/mia.png')], textos: [...BASE.textos!, texto('txt-3')] }
  const suya = {
    ...BASE,
    imagenes: [imagen('img-1', 'imagenes/suya.png')],
    textos: [...BASE.textos!, texto('txt-3', { texto: 'Del agente' })]
  }
  const { edicion, choques } = juntar(mia, suya)
  assert.deepEqual(edicion.imagenes?.map((i) => `${i.id} ${i.src}`).sort(), [
    'img-1 imagenes/mia.png',
    'img-1-2 imagenes/suya.png'
  ])
  assert.deepEqual(edicion.textos?.map((t) => t.texto).sort(), ['Del agente', 'Texto t1', 'Texto t2', 'Texto txt-3'])
  assert.deepEqual(choques, [])
})

test('dos videos importados a la vez con el mismo id: cada uno con su archivo', () => {
  const base = { ...BASE, fuentes: [] }
  const con = (ruta: string, hasta: number): EdicionConFuentes => ({
    ...base,
    ajustes: { ...BASE.ajustes, 'video-1': ajuste({ hasta }) },
    orden: ['esc-01', 'esc-02', 'esc-03', 'video-1'],
    fuentes: [{ id: 'video-1', ruta, tipo: 'video' }]
  })
  const suyos = [...CLIPS, { ...clip('video-1', 7), ruta: '/p/videos/suyo.mp4', tipo: 'video' as const }]
  const { edicion, clips } = juntar(con('videos/mio.mp4', 4), con('videos/suyo.mp4', 7), base, suyos)
  assert.deepEqual(edicion.fuentes?.map((f) => `${f.id} ${f.ruta}`).sort(), [
    'video-1 videos/mio.mp4',
    'video-2 videos/suyo.mp4'
  ])
  assert.equal(edicion.ajustes['video-1'].hasta, 4)
  assert.equal(edicion.ajustes['video-2'].hasta, 7)
  assert.ok(edicion.orden.includes('video-1') && edicion.orden.includes('video-2'))
  assert.equal(clips.find((c) => c.nombre === 'video-2')?.ruta, '/p/videos/suyo.mp4')
})

test('una fuente que quitó el otro sigue si la persona cambió su clip', () => {
  const base: EdicionConFuentes = {
    ...BASE,
    ajustes: { ...BASE.ajustes, 'video-1': ajuste({ hasta: 4 }) },
    fuentes: [{ id: 'video-1', ruta: 'videos/a.mp4', tipo: 'video' }]
  }
  const { edicion, choques } = juntar(
    { ...base, ajustes: { ...base.ajustes, 'video-1': ajuste({ hasta: 3 }) } },
    { ...BASE, fuentes: [] },
    base
  )
  assert.equal(edicion.ajustes['video-1'].hasta, 3)
  assert.deepEqual(ids(edicion.fuentes), ['video-1'])
  assert.deepEqual(choques, ['el clip «video-1»'])
})

test('el orden: uno mueve los clips y el otro añade uno, y valen las dos cosas', () => {
  const mia = { ...BASE, orden: ['esc-03', 'esc-01', 'esc-02'] }
  const suya = {
    ...BASE,
    ajustes: { ...BASE.ajustes, 'esc-01~dup1': ajuste({ fuente: 'esc-01' }) },
    orden: ['esc-01', 'esc-01~dup1', 'esc-02', 'esc-03']
  }
  const { edicion, choques } = juntar(mia, suya)
  assert.deepEqual(edicion.orden, ['esc-03', 'esc-01', 'esc-01~dup1', 'esc-02'])
  assert.deepEqual(choques, [])
  const dos = juntar(mia, { ...BASE, orden: ['esc-02', 'esc-01', 'esc-03'] })
  assert.deepEqual(dos.edicion.orden, mia.orden)
  assert.deepEqual(dos.choques, ['el orden de los clips'])
})

test('mover un clip no es cambiar sus subtítulos: lo que el otro corrigió en una línea se queda, en su segundo nuevo', () => {
  // La persona recorta el primer clip un segundo: todas las líneas de detrás se adelantan.
  const mia = {
    ...BASE,
    ajustes: { ...BASE.ajustes, 'esc-01': ajuste({ hasta: 4 }) },
    subtitulos: [linea('s1', 'esc-01', 1), linea('s2', 'esc-02', 5), linea('s3', 'esc-03', 10)]
  }
  const suya = {
    ...BASE,
    subtitulos: [BASE.subtitulos![0], linea('s2', 'esc-02', 6, 'corregido'), BASE.subtitulos![2]]
  }
  const { edicion, choques } = juntar(mia, suya)
  assert.deepEqual(choques, [])
  assert.deepEqual(
    edicion.subtitulos?.map((s) => [s.id, s.texto, s.inicio]),
    [
      ['s1', 's1', 1],
      ['s2', 'corregido', 5],
      ['s3', 's3', 10]
    ]
  )
})

test('el otro parte un clip que la persona cambió: su mitad se va con ese cambio, y lo que metió en medio se queda', () => {
  const suya: EdicionConFuentes = {
    ...BASE,
    ajustes: {
      ...BASE.ajustes,
      'esc-01': ajuste({ hasta: 1 }),
      'esc-01~p1': ajuste({ desde: 1, fuente: 'esc-01' }),
      'imagen-1': ajuste({ hasta: 2 })
    },
    orden: ['esc-01', 'imagen-1', 'esc-01~p1', 'esc-02', 'esc-03'],
    fuentes: [{ id: 'imagen-1', ruta: 'imagenes/a.png', tipo: 'imagen' }],
    subtitulos: [linea('s1', 'esc-01~p1', 3), linea('s2', 'esc-02', 8), linea('s3', 'esc-03', 13)]
  }
  const mia = { ...BASE, ajustes: { ...BASE.ajustes, 'esc-01': ajuste({ volumen: 0.5 }) } }
  const { edicion, choques } = juntar(mia, suya)
  assert.deepEqual(edicion.ajustes['esc-01'], ajuste({ volumen: 0.5 }))
  assert.deepEqual(edicion.orden, ['esc-01', 'imagen-1', 'esc-02', 'esc-03'])
  assert.equal(edicion.ajustes['esc-01~p1'], undefined)
  assert.deepEqual(
    edicion.subtitulos?.map((s) => [s.id, s.inicio]),
    [
      ['s1', 1],
      ['s2', 8],
      ['s3', 13]
    ],
    'la línea que quedó en su mitad sigue en el clip entero'
  )
  assert.deepEqual(choques, ['el clip «esc-01»'])
})

test('la voz se junta línea por línea', () => {
  const voces = (uno: string, dos: string, ana = 'v1') => ({
    personajes: { ana },
    escenas: {
      'esc-01': [
        { quien: 'ana', texto: uno },
        { quien: 'ana', texto: dos }
      ]
    }
  })
  const base = { ...BASE, voces: voces('uno', 'dos') }
  const a = juntar(
    { ...base, voces: voces('uno mío', 'dos') },
    { ...base, voces: voces('uno', 'dos suyo', 'v2') },
    base
  )
  assert.deepEqual(a.edicion.voces, voces('uno mío', 'dos suyo', 'v2'))
  assert.deepEqual(a.choques, [])
  const b = juntar({ ...base, voces: voces('mío', 'dos') }, { ...base, voces: voces('suyo', 'dos') }, base)
  assert.deepEqual(b.edicion.voces, voces('mío', 'dos'))
  assert.deepEqual(b.choques, ['la línea de voz «mío»'])
})

test('un id repetido de un proyecto viejo no pierde ninguna fila', () => {
  const base = { ...BASE, textos: [texto('t1'), texto('t1', { texto: 'El otro t1' })] }
  const { edicion } = juntar({ ...base, audios: [] }, { ...base, textos: [...base.textos, texto('t9')] }, base)
  assert.deepEqual(
    edicion.textos?.map((t) => t.texto),
    ['Texto t1', 'El otro t1', 'Texto t9']
  )
})

test('los efectos encima se juntan uno por uno: se quedan los de los dos, y el de un id repetido toma uno libre', () => {
  const base = { ...BASE, efectos: [efecto('ef-1'), efecto('ef-2')] }
  const { edicion, choques } = juntar(
    {
      ...base,
      textos: [texto('t1', { texto: 'De la persona' }), texto('t2')],
      efectos: [efecto('ef-1', { hasta: 4 }), efecto('ef-2'), efecto('ef-3', { tipo: 'cine' })]
    },
    { ...base, efectos: [efecto('ef-1'), efecto('ef-2', { fila: 1 }), efecto('ef-3', { tipo: 'barrido' })] },
    base
  )
  assert.deepEqual(choques, [])
  assert.equal(edicion.textos?.[0].texto, 'De la persona')
  assert.deepEqual(edicion.efectos?.map((x) => [x.id, x.tipo, x.hasta, x.fila ?? 0]).sort(), [
    ['ef-1', 'vineta', 4, 0],
    ['ef-2', 'vineta', 3, 1],
    ['ef-3', 'cine', 3, 0],
    ['ef-3-2', 'barrido', 3, 0]
  ])
})

test('el mismo efecto cambiado por los dos: vale el de la persona, y se dice cuál', () => {
  const base = { ...BASE, efectos: [efecto('ef-1')] }
  const { edicion, choques } = juntar(
    { ...base, efectos: [efecto('ef-1', { params: { intensidad: 0.8 } })] },
    { ...base, efectos: [efecto('ef-1', { params: { intensidad: 0.2 } })] },
    base
  )
  assert.deepEqual(edicion.efectos, [efecto('ef-1', { params: { intensidad: 0.8 } })])
  assert.deepEqual(choques, ['el efecto «Viñeta»'])
})

/* ---------- En el Editor ---------- */

const abierto = () => editorClipsReducer(estadoInicialEditor(), { type: 'INIT', proyecto: '/p', snapshot: BASE })
const conTexto = (t: OverlayTexto) => ({
  type: 'MUTAR' as const,
  fn: (p: EdicionConFuentes): EdicionConFuentes => ({ ...p, textos: [...(p.textos ?? []), t] })
})
const deAgente = (textos: OverlayTexto[]) => ({
  type: 'JUNTAR' as const,
  suya: { ...BASE, textos: [...BASE.textos!, ...textos] },
  clips: CLIPS,
  conAnclas: true
})

test('JUNTAR: deshacer quita solo los pasos de la persona, y rehacer los devuelve con lo del agente', () => {
  let st = editorClipsReducer(abierto(), conTexto(texto('mio')))
  st = editorClipsReducer(st, { type: 'SELECCIONAR', seleccion: { tipo: 'texto', id: 'mio' } })
  st = editorClipsReducer(st, deAgente([texto('txt-3')]))
  assert.deepEqual(ids(st.present.textos)?.sort(), ['mio', 't1', 't2', 'txt-3'])
  assert.notEqual(claveSnapshot(st.present), st.savedKey, 'lo de la persona sigue sin guardar')
  assert.deepEqual(st.seleccion, { tipo: 'texto', id: 'mio' })
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.deepEqual(ids(st.present.textos), ['t1', 't2', 'txt-3'])
  assert.equal(claveSnapshot(st.present), st.savedKey, 'solo queda lo guardado')
  st = editorClipsReducer(st, { type: 'REDO' })
  assert.deepEqual(ids(st.present.textos)?.sort(), ['mio', 't1', 't2', 'txt-3'])
})

test('JUNTAR con efectos: deshacer quita el de la persona y deja el del agente', () => {
  const base = { ...BASE, efectos: [efecto('ef-1')] }
  let st = editorClipsReducer(estadoInicialEditor(), { type: 'INIT', proyecto: '/p', snapshot: base })
  st = editorClipsReducer(st, {
    type: 'MUTAR',
    fn: (p) => ({ ...p, efectos: [efecto('ef-1', { hasta: 4 }), efecto('mio', { tipo: 'cine' })] })
  })
  const suya = { ...base, efectos: [efecto('ef-1', { hasta: 5 }), efecto('suyo', { tipo: 'estelas' })] }
  st = editorClipsReducer(st, { type: 'JUNTAR', suya, clips: CLIPS, conAnclas: true })
  const juntados = [
    ['ef-1', 4],
    ['mio', 3],
    ['suyo', 3]
  ]
  const de = () => st.present.efectos?.map((x) => [x.id, x.hasta]).sort()
  assert.deepEqual(de(), juntados)
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.deepEqual(st.present.efectos, suya.efectos, 'lo del agente, también en el que cambiaron los dos')
  assert.equal(claveSnapshot(st.present), st.savedKey)
  st = editorClipsReducer(st, { type: 'REDO' })
  assert.deepEqual(de(), juntados)
})

test('JUNTAR sin nada pendiente: se ve lo guardado, no hay nada que guardar y lo de antes se puede deshacer', () => {
  let st = editorClipsReducer(abierto(), conTexto(texto('mio')))
  st = editorClipsReducer(st, { type: 'MARCAR_GUARDADO' })
  const suya = { ...st.present, textos: [...st.present.textos!, texto('txt-4')] }
  st = editorClipsReducer(st, { type: 'JUNTAR', suya, clips: CLIPS, conAnclas: true })
  assert.equal(claveSnapshot(st.present), st.savedKey)
  assert.deepEqual(ids(st.present.textos), ['t1', 't2', 'mio', 'txt-4'])
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.deepEqual(ids(st.present.textos), ['t1', 't2', 'txt-4'])
})

test('JUNTAR: deshacer nunca devuelve algo que el agente cambió a como estaba antes', () => {
  const cambia = (dice: string) => ({
    type: 'MUTAR' as const,
    fn: (p: EdicionConFuentes) => ({
      ...p,
      textos: p.textos?.map((t) => (t.id === 't1' ? { ...t, texto: dice } : t))
    })
  })
  const t1 = (st: ReturnType<typeof abierto>) => st.present.textos?.find((t) => t.id === 't1')?.texto
  // Ya guardado lo de la persona, el agente cambia lo mismo: su paso sobre ese texto ya no deshace nada, y se va.
  let st = editorClipsReducer(abierto(), conTexto(texto('mio')))
  st = editorClipsReducer(st, cambia('Mío'))
  st = editorClipsReducer(st, { type: 'MARCAR_GUARDADO' })
  const suya = cambia('Del agente').fn(st.present)
  st = editorClipsReducer(st, { type: 'JUNTAR', suya, clips: CLIPS, conAnclas: true })
  assert.equal(st.undo.length, 1)
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.deepEqual([t1(st), ids(st.present.textos)], ['Del agente', ['t1', 't2']])

  // Sin guardar, a la vista queda lo de la persona, y deshacer da lo del agente y no lo de antes de los dos.
  st = editorClipsReducer(editorClipsReducer(abierto(), cambia('Mío 1')), cambia('Mío 2'))
  st = editorClipsReducer(st, {
    type: 'JUNTAR',
    suya: cambia('Del agente').fn(BASE),
    clips: CLIPS,
    conAnclas: true
  })
  assert.equal(t1(st), 'Mío 2')
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.equal(t1(st), 'Del agente')
  assert.equal(st.undo.length, 0)
  assert.equal(t1(editorClipsReducer(st, { type: 'REDO' })), 'Mío 2')
})

test('JUNTAR: si la persona había partido el clip que cambió el agente, deshacer no lo repite', () => {
  const partido: EdicionConFuentes = {
    ...BASE,
    ajustes: {
      ...BASE.ajustes,
      'esc-01': ajuste({ hasta: 2 }),
      'esc-01~p1': ajuste({ desde: 2, fuente: 'esc-01' })
    },
    orden: ['esc-01', 'esc-01~p1', 'esc-02', 'esc-03']
  }
  const suya = { ...BASE, ajustes: { ...BASE.ajustes, 'esc-01': ajuste({ volumen: 0.3 }) } }
  const { juntas } = juntarEdiciones(BASE, [BASE, partido], suya, { clips: CLIPS, conAnclas: true })
  assert.deepEqual(juntas[1].ajustes, suya.ajustes)
  assert.deepEqual(juntas[1].orden, ['esc-01', 'esc-02', 'esc-03'])
})

test('JUNTAR a mitad de un arrastre: sigue, y es un solo paso de deshacer', () => {
  let st = editorClipsReducer(abierto(), { type: 'ARRASTRE_INICIO' })
  const mover = (en: number) => ({
    type: 'ARRASTRE_MOVER' as const,
    fn: (p: EdicionConFuentes) => ({ ...p, audios: p.audios.map((a) => (a.id === 'a1' ? { ...a, en } : a)) })
  })
  st = editorClipsReducer(st, mover(1))
  st = editorClipsReducer(st, deAgente([texto('txt-3')]))
  st = editorClipsReducer(st, mover(2))
  st = editorClipsReducer(st, { type: 'ARRASTRE_FIN' })
  assert.equal(st.present.audios[0].en, 2)
  assert.equal(st.undo.length, 1)
  st = editorClipsReducer(st, { type: 'UNDO' })
  assert.equal(st.present.audios[0].en, 0)
  assert.deepEqual(ids(st.present.textos), ['t1', 't2', 'txt-3'])
})

test('crearGuardado: tras juntar guarda lo que se ve ahora, una vez', async () => {
  let st = editorClipsReducer(abierto(), conTexto(texto('mio')))
  const escrito: (string[] | undefined)[] = []
  let intentos = 0
  const bien = await crearGuardado().todo(
    () => st.present,
    async (s) => {
      if (intentos++ === 0) {
        st = editorClipsReducer(st, deAgente([texto('txt-3')]))
        return 'juntada'
      }
      escrito.push(ids(s.textos)?.sort())
      return true
    }
  )
  assert.equal(bien, true)
  assert.deepEqual(escrito, [['mio', 't1', 't2', 'txt-3']])
})

test('lo que cambiaron los dos se dice en el idioma de la app, y lo que escribió la persona, igual en los dos', (t) => {
  t.after(() => ponerIdioma('es-419'))
  const con = (dice: string, volumen: number, formato: 'vertical' | 'horizontal'): EdicionConFuentes => ({
    ...BASE,
    ajustes: { ...BASE.ajustes, 'esc-01': ajuste({ volumen }) },
    textos: [texto('t1', { texto: dice }), texto('t2')],
    formato
  })
  const dicho = () => juntar(con('Mi título', 0.5, 'vertical'), con('Otro', 0.2, 'horizontal')).choques
  assert.deepEqual(dicho(), ['el clip «esc-01»', 'el texto «Mi título»', 'el formato'])
  ponerIdioma('en')
  assert.deepEqual(dicho(), ['the clip “esc-01”', 'the text “Mi título”', 'the format'])
})
