import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fuentesDeProyecto, leerDeclaracion } from './recortes.ts'
import { rutaPython } from './medios.ts'
import { MEDIDAS_SUB } from '../shared/subtitulos.ts'
import {
  ajusteBase,
  bloquesDe,
  calcularPosiciones,
  clipsActivos,
  CORTE_SUTIL,
  DURACION_TRANSICION,
  fuenteEn,
  interpolarTransform,
  normalizarAnim,
  normalizarColor,
  exportSrt,
  factorDucking,
  normalizarEstiloSubtitulo,
  normalizarExport,
  normalizarOrden,
  normalizarRecortes,
  normalizarSubtitulos,
  normalizarTextos,
  ordenarClips,
  parseSrt,
  PLANTILLAS_SUB,
  repartirPalabras,
  segmentarSubtitulos,
  serializarRecortes,
  subtitulosAGuardar,
  subtitulosGuardados,
  sumaQuita,
  tramosDe,
  TRANSICIONES,
  TRANSICIONES_MENU,
  TRANSICIONES_UI,
  trocearSubtitulos,
  type ClipRecorte
} from '../shared/recortes.ts'

test('normalizarRecortes lee v1 y descarta basura', () => {
  const r = normalizarRecortes(
    {
      'esc-01': {
        desde: 1,
        hasta: 5,
        transicion: 'fade',
        quita: [
          [1, 2],
          ['x', 3]
        ],
        cortes: [{ t: 2, transicion: 'dissolve' }, { t: -1 }],
        volumen: 0.5
      },
      'esc-99': { desde: 1 }
    },
    new Set(['esc-01']),
    { 'esc-01': 8 }
  )
  assert.deepEqual(r['esc-01'].quita, [[1, 2]])
  assert.deepEqual(r['esc-01'].cortes, [{ t: 2, transicion: 'dissolve' }])
  assert.equal(r['esc-01'].volumen, 0.5)
  assert.equal(r['esc-01'].silencio, false)
  assert.equal(r['esc-99'], undefined)
})

test('serializarRecortes guarda v2 y omite vacíos', () => {
  const doc = serializarRecortes(
    {
      'esc-01': {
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
      },
      'esc-02': {
        desde: 1,
        hasta: 0,
        transicion: '',
        quita: [],
        cortes: [],
        volumen: 0.8,
        silencio: false,
        audioSeparado: true,
        audioOffset: -0.25,
        fadeIn: 0,
        fadeOut: 0
      }
    },
    new Set(['esc-01', 'esc-02']),
    [
      {
        id: 'a1',
        nombre: 'Audio 1',
        src: '/tmp/a.mp4',
        inicio: 0,
        fin: 3,
        en: 1.5,
        volumen: 0.8,
        silencio: false,
        fadeIn: 0,
        fadeOut: 0,
        origenClip: 'esc-02'
      }
    ],
    ['esc-02', 'esc-01', 'esc-02', 'esc-99']
  )
  assert.equal(doc.version, 2)
  assert.equal('esc-01' in doc.clips, false)
  assert.equal(doc.clips['esc-02'].volumen, 0.8)
  assert.equal(doc.clips['esc-02'].audioSeparado, true)
  assert.equal(doc.clips['esc-02'].audioOffset, -0.25)
  assert.deepEqual(doc.orden, ['esc-02', 'esc-01'])
  assert.equal(doc.audios?.[0].origenClip, 'esc-02')
  assert.equal(doc.audios?.[0].fadeIn, 0)
})

function clipBase(nombre: string, duracion = 10): ClipRecorte {
  return {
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
  }
}

test('subtítulos: sin clave = auto; `[]` solo al quitar los que había', () => {
  const sub = normalizarSubtitulos([{ id: 'sub-1', texto: 'hola', inicio: 0, fin: 1 }])
  assert.equal(subtitulosGuardados({ version: 2, clips: {} }), undefined)
  assert.equal(subtitulosGuardados({ subtitulos: null }), undefined)
  assert.deepEqual(subtitulosGuardados({ subtitulos: [] }), [])
  assert.deepEqual(subtitulosGuardados({ subtitulos: sub }), sub)
  // Lista vacía sin clave en el archivo: nada que quitar, sigue sin clave.
  assert.equal(subtitulosAGuardar([], undefined), undefined)
  // Quitar los que había, o seguir sin ellos a propósito: `[]`.
  assert.deepEqual(subtitulosAGuardar([], sub), [])
  assert.deepEqual(subtitulosAGuardar([], []), [])
  assert.deepEqual(subtitulosAGuardar(sub, undefined), sub)
  // Lo que no manda la lista no cambia lo guardado.
  assert.equal(subtitulosAGuardar(undefined, undefined), undefined)
  assert.deepEqual(subtitulosAGuardar(undefined, []), [])
  // `serializarRecortes` escribe la clave solo si hay lista.
  assert.equal('subtitulos' in serializarRecortes({}, new Set(), [], [], { subtitulos: undefined }), false)
  assert.deepEqual(serializarRecortes({}, new Set(), [], [], { subtitulos: [] }).subtitulos, [])
})

test('normalizarOrden y ordenarClips deduplican y conservan faltantes', () => {
  const orden = normalizarOrden(
    { orden: ['esc-03', 'esc-01', 'esc-03', 'esc-99', 42] },
    new Set(['esc-01', 'esc-02', 'esc-03'])
  )
  assert.deepEqual(orden, ['esc-03', 'esc-01'])
  const ordenados = ordenarClips([clipBase('esc-01'), clipBase('esc-02'), clipBase('esc-03')], orden)
  assert.deepEqual(
    ordenados.map((c) => c.nombre),
    ['esc-03', 'esc-01', 'esc-02']
  )
})

test('tramosDe, sumaQuita y fuenteEn calculan rangos tras cortes y quita', () => {
  const clip = clipBase('esc-01', 10)
  const quita = sumaQuita(
    [[2, 3.5]],
    [
      [3.4, 5],
      [7, 7.1]
    ]
  )
  assert.deepEqual(quita, [
    [2, 5],
    [7, 7.1]
  ])

  const segs = tramosDe(clip, { desde: 1, hasta: 9, quita })
  assert.deepEqual(segs, [
    [1, 2],
    [5, 7],
    [7.1, 9]
  ])
  assert.equal(fuenteEn(segs, 0.5), 1.5)
  assert.equal(fuenteEn(segs, 1.5), 5.5)
  assert.equal(fuenteEn(segs, 3.5), 7.6)
})

test('bloquesDe parte un clip en cortes y respeta transición por corte', () => {
  const clip = clipBase('esc-01', 10)
  const aj = {
    ...ajusteBase(),
    desde: 0,
    hasta: 9,
    cortes: [{ t: 3, transicion: 'fade' }, { t: 6 }],
    transicion: 'dissolve'
  }
  const bloques = bloquesDe(clip, aj)
  assert.equal(bloques.length, 3)
  assert.deepEqual(bloques[0].segs, [[0, 3]])
  assert.equal(bloques[0].transicion, 'fade')
  assert.equal(bloques[0].corteD, 0)
  assert.deepEqual(bloques[1].segs, [[3, 6]])
  assert.equal(bloques[1].corteA, 0)
  assert.equal(bloques[1].corteD, 1)
  assert.equal(bloques[1].transicion, '')
  assert.deepEqual(bloques[2].segs, [[6, 9]])
  assert.equal(bloques[2].transicion, 'dissolve')
})

test('calcularPosiciones aplica solape de transición, corte sutil y orden', () => {
  const c1 = clipBase('esc-01', 4)
  const c2 = clipBase('esc-02', 4)
  const c3 = clipBase('esc-03', 4)
  const res = calcularPosiciones(
    [c1, c2, c3],
    {
      'esc-02': { transicion: 'fade' },
      'esc-01': { transicion: '' }
    },
    ['esc-02', 'esc-01', 'esc-03']
  )
  assert.deepEqual(
    res.eff.map((e) => e.c.nombre),
    ['esc-02', 'esc-01', 'esc-03']
  )
  assert.deepEqual(res.trans, [DURACION_TRANSICION, 0, 0])
  assert.ok(Math.abs(res.S[0] - 0) < 1e-6)
  assert.ok(Math.abs(res.S[1] - (4 - DURACION_TRANSICION)) < 1e-6)
  assert.ok(Math.abs(res.S[2] - (4 - DURACION_TRANSICION + 4 - CORTE_SUTIL)) < 1e-6)
  assert.ok(Math.abs(res.total - (12 - DURACION_TRANSICION - CORTE_SUTIL)) < 1e-6)
})

test('serializarRecortes conserva ducking y fades de pistas de música/audio', () => {
  const doc = serializarRecortes({}, new Set(['esc-01']), [
    {
      id: 'm1',
      nombre: 'BGM',
      src: 'audio/bgm.mp3',
      inicio: 1,
      fin: 15,
      en: 0,
      volumen: 0.35,
      silencio: false,
      fadeIn: 0.4,
      fadeOut: 0.6,
      ducking: 0.65
    }
  ])
  assert.equal(doc.audios?.[0].ducking, 0.65)
  assert.equal(doc.audios?.[0].fadeIn, 0.4)
  assert.equal(doc.audios?.[0].fadeOut, 0.6)
})

test('F3: velocidad, copias virtuales, freeze, formato y keyframes', () => {
  const c1 = clipBase('esc-01', 8)
  const doc = serializarRecortes(
    {
      'esc-01': {
        ...ajusteBase(),
        velocidad: 2,
        reversa: true,
        crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
        keyframes: [
          { t: 0, escala: 1, opacidad: 0.5 },
          { t: 2, escala: 1.5, opacidad: 1 }
        ]
      },
      'esc-01~fz1': { ...ajusteBase(), fuente: 'esc-01', congelarEn: 3.2, desde: 0, hasta: 2.5 }
    },
    new Set(['esc-01']),
    [],
    ['esc-01', 'esc-01~fz1'],
    { formato: 'cuadrado', pistaVideo: { oculta: true }, pistaAudio: { bloqueada: true } }
  )
  assert.equal(doc.formato, 'cuadrado')
  assert.equal(doc.pistaVideo?.oculta, true)
  assert.equal(doc.pistaAudio?.bloqueada, true)
  assert.equal(doc.clips['esc-01~fz1'].fuente, 'esc-01')

  const norm = normalizarRecortes(doc, new Set(['esc-01']), { 'esc-01': 8 })
  assert.equal(norm['esc-01'].velocidad, 2)
  assert.equal(norm['esc-01'].reversa, true)
  assert.equal(norm['esc-01~fz1'].congelarEn, 3.2)

  const activos = clipsActivos([c1], norm, doc.orden)
  assert.deepEqual(
    activos.map((c) => c.nombre),
    ['esc-01', 'esc-01~fz1']
  )

  const pos = calcularPosiciones([c1], norm, doc.orden)
  assert.equal(pos.eff.length, 2)
  assert.equal(pos.eff[0].d, 4) // 8s a 2x = 4s
  assert.equal(pos.eff[1].d, 2.5) // freeze frame 2.5s
  assert.equal(pos.eff[1].congelarEn, 3.2)

  const mid = interpolarTransform(norm['esc-01'].keyframes, 1)
  assert.ok(Math.abs(mid.escala - 1.25) < 1e-5)
  assert.ok(Math.abs(mid.opacidad - 0.75) < 1e-5)
})

test('F4: SRT, reparto de palabras, overlay de texto y duración de transiciones', () => {
  // Un nombre para cada transición, y ninguna falta ni se repite (sin contar el corte, «»).
  const conNombre = TRANSICIONES_UI.filter(([id]) => id)
  assert.deepEqual(conNombre.map(([id]) => id).sort(), [...TRANSICIONES].sort())
  assert.ok(TRANSICIONES_UI.every(([, nombre]) => nombre.trim()))
  assert.equal(TRANSICIONES.size, 17)
  for (const t of TRANSICIONES) {
    assert.ok(TRANSICIONES_UI.some(([id]) => id === t) || TRANSICIONES_MENU.some(([id]) => id === t))
  }

  const srtText =
    '1\n00:00:01,250 --> 00:00:03,500\nHola mundo viral\n\n2\n00:00:04,000 --> 00:00:06,000\nSegunda línea\ncon salto\n'
  const parsed = parseSrt(srtText)
  assert.equal(parsed.length, 2)
  assert.equal(parsed[0].inicio, 1.25)
  assert.equal(parsed[0].fin, 3.5)
  assert.equal(parsed[0].texto, 'Hola mundo viral')
  assert.equal(parsed[0].palabras?.length, 3)
  assert.equal(parsed[1].texto, 'Segunda línea con salto')

  const exported = exportSrt(parsed)
  const reparsed = parseSrt(exported)
  assert.equal(reparsed.length, 2)
  assert.equal(reparsed[0].texto, 'Hola mundo viral')
  assert.ok(Math.abs(reparsed[0].inicio - 1.25) < 0.01)

  const palabras = repartirPalabras('uno dos', 1, 3)
  assert.deepEqual(palabras, [
    { t: 'uno', s: 1, e: 2 },
    { t: 'dos', s: 2, e: 3 }
  ])

  const textos = normalizarTextos([
    {
      id: 't1',
      texto: 'Hook fuerte',
      desde: 0.5,
      hasta: 4,
      plantilla: 'pill',
      animacion: 'pop',
      x: 0.5,
      y: 0.2,
      escala: 1.2
    },
    { id: 't2', texto: '   ', desde: 0, hasta: 2 }
  ])
  assert.equal(textos.length, 1)
  assert.equal(textos[0].plantilla, 'pill')
  assert.equal(textos[0].animacion, 'pop')

  const subs = normalizarSubtitulos([
    {
      id: 's1',
      inicio: 0,
      fin: 2,
      texto: 'Hola Clip',
      palabras: [
        { t: 'Hola', s: 0, e: 1 },
        { t: 'Clip', s: 1, e: 2 },
        { t: '', s: 0, e: 1 }
      ]
    }
  ])
  assert.equal(subs.length, 1)
  assert.equal(subs[0].palabras?.length, 2)

  const estilo = normalizarEstiloSubtitulo({ plantilla: 'impacto', tamano: 48, posicionY: 0.8 })
  assert.ok(estilo)
  assert.equal(estilo.plantilla, 'impacto')
  assert.equal(estilo.tamano, 48)
  assert.equal(estilo.posicionY, 0.8)

  const c1 = clipBase('esc-01', 5)
  const c2 = clipBase('esc-02', 5)
  const doc = serializarRecortes(
    {
      'esc-01': {
        ...ajusteBase(),
        transicion: 'dissolve',
        transicionDur: 1.2,
        cortes: [{ t: 2.5, transicion: 'circleopen', transicionDur: 0.8 }]
      }
    },
    new Set(['esc-01', 'esc-02']),
    undefined,
    undefined,
    { textos, subtitulos: subs, subEstilo: estilo }
  )
  assert.equal(doc.textos?.length, 1)
  assert.equal(doc.subtitulos?.length, 1)
  assert.equal(doc.subEstilo?.plantilla, 'impacto')

  const norm = normalizarRecortes(doc, new Set(['esc-01', 'esc-02']), { 'esc-01': 5, 'esc-02': 5 })
  assert.equal(norm['esc-01'].transicionDur, 1.2)
  assert.equal(norm['esc-01'].cortes[0].transicionDur, 0.8)

  const pos = calcularPosiciones([c1, c2], norm)
  // Tramo 1: 2.5s, transition circleopen 0.8s, Tramo 2: 2.5s -> overlap 0.8 -> c2 empieza en (2.5 + 2.5 - 0.8) - 1.2 = 3.0
  assert.equal(pos.eff.length, 3)
  assert.ok(Math.abs(pos.trans[0] - 0.8) < 1e-5)
  assert.ok(Math.abs(pos.trans[1] - 1.2) < 1e-5)
  assert.ok(Math.abs(pos.S[2] - 3.0) < 1e-5)
})

test('F5: color, filtros con intensidad, keyframes de color y preset de exportación', () => {
  const col = normalizarColor({
    brillo: 0.15,
    contraste: 1.25,
    saturacion: 1.4,
    filtro: 'cinematografico',
    intensidad: 0.85
  })
  assert.deepEqual(col, { brillo: 0.15, contraste: 1.25, saturacion: 1.4, filtro: 'cinematografico', intensidad: 0.85 })
  assert.equal(normalizarColor({ brillo: 0, contraste: 1, saturacion: 1, filtro: 'ninguno' }), undefined)

  const exp = normalizarExport({ resolucion: '1440p', fps: 60, bitrate: 'alta' })
  assert.deepEqual(exp, { resolucion: '1440p', fps: 60, bitrate: 'alta' })
  assert.equal(normalizarExport({ resolucion: '8k', fps: 99, bitrate: 'x' }), undefined)

  const doc = serializarRecortes(
    {
      'esc-01': {
        ...ajusteBase(),
        color: col,
        keyframes: [
          { t: 0, escala: 1, brillo: 0, intensidad: 0.2 },
          { t: 2, escala: 1.2, brillo: 0.2, intensidad: 0.8 }
        ]
      }
    },
    new Set(['esc-01']),
    undefined,
    undefined,
    { formato: 'horizontal', exportar: exp }
  )
  assert.equal(doc.formato, 'horizontal')
  assert.deepEqual(doc.exportar, exp)

  const norm = normalizarRecortes(doc, new Set(['esc-01']), { 'esc-01': 6 })
  assert.deepEqual(norm['esc-01'].color, col)

  const mid = interpolarTransform(norm['esc-01'].keyframes, 1, norm['esc-01'].color)
  assert.ok(Math.abs(mid.brillo - 0.1) < 1e-5)
  assert.ok(Math.abs(mid.intensidad - 0.5) < 1e-5)
  assert.ok(Math.abs(mid.contraste - 1.25) < 1e-5)
  assert.ok(Math.abs(mid.saturacion - 1.4) < 1e-5)
})

test('fuentesDeProyecto detecta modo clips, modo post-edición y maestro sin bucle', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-fuentes-'))
  try {
    // 1. Estilo con out/*.mp4 (cualquier plantilla Remotion o video final) -> modo post
    const outDir = join(dir, 'out')
    const revDir = join(dir, 'revision')
    mkdirSync(outDir, { recursive: true })
    mkdirSync(revDir, { recursive: true })
    const outVideo = join(outDir, 'reddit-historia.mp4')
    writeFileSync(outVideo, 'mp4-base')
    const rPost = await fuentesDeProyecto(dir)
    assert.equal(rPost.modo, 'post')
    assert.equal(rPost.fuentes[0]?.nombre, 'video-01')
    assert.equal(rPost.fuentes[0]?.ruta, outVideo)

    // 2. Si existe maestro.json cuyo exportadoMtime coincide con out/, lee revision/maestro-01.mp4 intacto
    const maestroMp4 = join(revDir, 'maestro-01.mp4')
    writeFileSync(maestroMp4, 'mp4-original')
    const mtimeOut = statSync(outVideo).mtimeMs
    writeFileSync(
      join(revDir, 'maestro.json'),
      JSON.stringify({
        modo: 'post',
        salida: outVideo,
        exportadoMtime: mtimeOut,
        fuentes: [
          { nombre: 'video-01', origen: outVideo, maestro: join('revision', 'maestro-01.mp4'), origenMtime: mtimeOut }
        ]
      })
    )
    const rMaestro = await fuentesDeProyecto(dir)
    assert.equal(rMaestro.modo, 'post')
    assert.equal(rMaestro.fuentes[0]?.ruta, maestroMp4)

    // 3. Si clips/esc-01.mp4 existe -> modo clips tiene prioridad
    const clipsDir = join(dir, 'clips')
    mkdirSync(clipsDir, { recursive: true })
    const esc1 = join(clipsDir, 'esc-01.mp4')
    writeFileSync(esc1, 'clip1')
    const rClips = await fuentesDeProyecto(dir)
    assert.equal(rClips.modo, 'clips')
    assert.equal(rClips.fuentes[0]?.nombre, 'esc-01')
    assert.equal(rClips.fuentes[0]?.ruta, esc1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('plantillas virales de subtítulos y segmentación en bloques cortos (≤3 palabras)', () => {
  assert.equal(PLANTILLAS_SUB.length, 8)
  for (const pl of PLANTILLAS_SUB) {
    const est = normalizarEstiloSubtitulo({ plantilla: pl.id })
    assert.equal(est?.plantilla, pl.id)
  }

  const larga = '¿Quién es Cereza y por qué te escribe Feliz Navidad, mi amor, con la foto de un bebé mango?'
  const bloques = segmentarSubtitulos([{ start: 0, end: 6, text: larga }], 3)
  assert.ok(bloques.length >= 6)
  for (const b of bloques) {
    assert.ok(b.texto.split(/\s+/).length <= 3)
    assert.ok(b.palabras && b.palabras.length === b.texto.split(/\s+/).length)
    assert.ok(b.fin > b.inicio)
  }
  assert.equal(bloques.map((b) => b.texto).join(' '), larga)

  const reagrupados = trocearSubtitulos([{ id: 's1', inicio: 1, fin: 4, texto: 'uno dos tres cuatro cinco' }], 3)
  assert.deepEqual(
    reagrupados.map((s) => s.texto),
    ['uno dos tres', 'cuatro cinco']
  )
})

/** Un proyecto de prueba con su `src/edicion.json` y, si se piden, sus audios en `public/`. */
function proyectoConDeclaracion(doc: unknown, audios: string[] = []): string {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-decl-'))
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify(doc))
  for (const a of audios) {
    const abs = join(dir, 'public', a)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, 'wav')
  }
  return dir
}

test('leerDeclaracion arma voz, música, efectos, textos, subtítulos y escenas del edicion.json', () => {
  const dir = proyectoConDeclaracion(
    {
      titulo: 'Demo',
      fps: 30,
      ancho: 1080,
      alto: 1920,
      duracion: 300,
      escenas: [
        { nombre: 'uno', f0: 0, f1: 150 },
        { nombre: 'dos', f0: 150, f1: 300 },
        { nombre: '  ', f0: 0, f1: 30 }
      ],
      sonido: {
        voz: { src: 'sonido/voz.wav', desde: 0, hasta: 300, volumen: 1 },
        musica: { src: 'sonido/musica.wav', desde: 0, hasta: 300, volumen: 0.08 },
        sfx: [{ src: 'sonido/sfx.wav', desde: 30, hasta: 60, volumen: 0.5 }]
      },
      clips: [
        { id: 't1', pieza: 'textos', html: '<span class="w">Hola</span> <b>mundo</b>', f0: 15, f1: 75 },
        { id: 'c1', pieza: 'capa', html: '<div>x</div>', f0: 0, f1: 30 }
      ],
      subtitulos: [
        {
          id: 'sub-1',
          texto: 'Hola mundo',
          inicio: 0.5,
          fin: 2.5,
          color: '#ffffff',
          palabras: [
            { t: 'Hola', s: 0.5, e: 1.2, clave: true, caja: true },
            { t: 'mundo', s: 1.2, e: 2.5, icono: 'logos/x.png' }
          ]
        },
        { texto: '', inicio: 3, fin: 4 }
      ],
      estiloSubtitulos: { posicionY: 0.17, tamano: 74, cajaColor: '#2f80ed' }
    },
    ['sonido/voz.wav', 'sonido/musica.wav', 'sonido/sfx.wav']
  )
  try {
    const d = leerDeclaracion(dir, 'video-01')
    assert.ok(d)
    // Voz (carril 0), música (1) y efecto (2), con su tiempo en segundos; la voz lleva la marca del clip origen.
    assert.deepEqual(
      d!.audios.map((a) => a.carril),
      [0, 1, 2]
    )
    assert.equal(d!.audios[0].src, 'public/sonido/voz.wav')
    assert.equal(d!.audios[0].en, 0)
    assert.equal(d!.audios[0].fin, 10)
    assert.equal(d!.audios[0].origenClip, 'video-01')
    assert.equal(d!.audios[1].nombre, 'Música')
    assert.equal(d!.audios[2].en, 1)
    assert.equal(d!.audios[2].fin, 1)
    assert.equal(d!.audios[2].volumen, 0.5)
    // Textos quemados: fila de referencia, con el texto plano del HTML y sin la capa que no es `textos`.
    assert.equal(d!.textos.length, 1)
    assert.equal(d!.textos[0].id, 't1')
    assert.equal(d!.textos[0].texto, 'Hola mundo')
    assert.equal(d!.textos[0].desde, 0.5)
    assert.equal(d!.textos[0].hasta, 2.5)
    assert.equal(d!.textos[0].ref, true)
    // Subtítulos palabra a palabra: el vacío se descarta y las palabras conservan su tiempo.
    assert.equal(d!.subtitulos.length, 1)
    assert.equal(d!.subtitulos[0].id, 'sub-1')
    assert.equal(d!.subtitulos[0].texto, 'Hola mundo')
    assert.equal(d!.subtitulos[0].inicio, 0.5)
    assert.equal(d!.subtitulos[0].fin, 2.5)
    assert.deepEqual(d!.subtitulos[0].palabras, [
      { t: 'Hola', s: 0.5, e: 1.2, clave: true, caja: true },
      { t: 'mundo', s: 1.2, e: 2.5, icono: 'logos/x.png' }
    ])
    assert.equal(d!.subtitulos[0].color, '#ffffff')
    // Los declarados son de referencia (`ref`), como los textos: no se guardan ni se dibujan en la previa.
    assert.equal(d!.subtitulos[0].ref, true)
    // El estilo propio declarado (el karaoke del explicativo) pasa entero a la previa y al flag del Editor.
    assert.deepEqual(d!.estiloSubtitulos, { posicionY: 0.17, tamano: 74, cajaColor: '#2f80ed' })
    // Escenas en cuadros -> segundos; la de nombre vacío se descarta.
    assert.deepEqual(d!.escenas, [
      { nombre: 'uno', desde: 0, hasta: 5 },
      { nombre: 'dos', desde: 5, hasta: 10 }
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

/** La música de una declaración de `dura` segundos con esa `ganancia`, como la abre el Editor. */
function musicaDeclarada(ganancia: unknown, dura: number, desde = 0) {
  const fps = 30
  const dir = proyectoConDeclaracion(
    {
      fps,
      duracion: dura * fps,
      sonido: {
        voz: { src: 'sonido/voz.wav', desde: 0, hasta: (dura - 1) * fps },
        musica: { src: 'sonido/musica.wav', desde: desde * fps, hasta: dura * fps, volumen: 0.08, ganancia }
      }
    },
    ['sonido/voz.wav', 'sonido/musica.wav']
  )
  try {
    const musica = leerDeclaracion(dir, 'video-01')?.audios.find((a) => a.id === 'dec-musica')
    assert.ok(musica)
    return musica
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const python = rutaPython()
const sinNumpy =
  (spawnSync('ffmpeg', ['-version']).error && 'sin FFmpeg') ||
  (spawnSync(python, ['-c', 'import numpy']).status !== 0 && 'sin Python con numpy')

test('la envolvente que mide ganancia_musica abre como los fundidos y el ducking de cada estilo', {
  skip: sinNumpy
}, (t) => {
  // Una voz inventada de 19 s, con sus sílabas y sus pausas, y los fundidos que pide el `hacer.py` de cada estilo.
  const estilos: [string, number, number][] = [
    ['Crimen y Política', 2.5, 3],
    ['Historia narrada', 1, 1.5],
    ['Video propio', 0.6, 1.6]
  ]
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-ganancia-'))
  try {
    const voz = join(carpeta, 'voz.wav')
    const habla = '0.4*sin(2*PI*160*t)*gt(abs(sin(2*PI*2.1*t)),0.35)*(0.5+0.5*abs(sin(2*PI*0.37*t)))*lt(mod(t,2.7),2.2)'
    const hecha = spawnSync(
      'ffmpeg',
      ['-nostdin', '-y', '-v', 'error', '-f', 'lavfi', '-i', `aevalsrc='${habla}':d=19:s=48000`, voz],
      { encoding: 'utf8' }
    )
    assert.equal(hecha.status, 0, hecha.stderr)
    const codigo = [
      'import json, sys',
      'sys.path.insert(0, sys.argv[1])',
      'from pistas import ganancia_musica',
      'print(json.dumps([ganancia_musica(sys.argv[2], 0.0, 20, a, b) for _, a, b in json.loads(sys.argv[3])]))'
    ].join('\n')
    const scripts = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts')
    const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', codigo, scripts, voz, JSON.stringify(estilos)], {
      encoding: 'utf8'
    })
    assert.equal(r.status, 0, r.stderr)
    const envolventes = JSON.parse(r.stdout) as number[][]
    for (const [i, [estilo, entra, sale]] of estilos.entries()) {
      const m = musicaDeclarada(envolventes[i], 20)
      const bajo = envolventes[i].slice(80, 320).sort((a, b) => a - b)[120]
      const dif = 20 * Math.log10(factorDucking(m, true) / bajo)
      t.diagnostic(`${estilo}: ${m.fadeIn} s, ${m.fadeOut} s, ducking ${m.ducking} (${dif.toFixed(1)} dB del estilo)`)
      // Los fundidos se deducen de una curva que también sigue a la voz: salen cerca, no exactos.
      assert.ok(Math.abs(m.fadeIn - entra) <= 0.35 * entra, `${estilo}: entra en ${m.fadeIn} s y no en ${entra}`)
      assert.ok(Math.abs(m.fadeOut - sale) <= 0.35 * sale, `${estilo}: sale en ${m.fadeOut} s y no en ${sale}`)
      // El ducking del Editor llega a −26 dB (`DUCKING_MAX`); una voz fuerte la baja en el estilo algo más.
      assert.ok(Math.abs(dif) <= 5, `${estilo}: bajo la voz queda a ${dif.toFixed(1)} dB del estilo`)
    }
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})

test('la envolvente se cuenta desde que entra la música, y una rota la deja como sin ella', () => {
  // La música entra al segundo 2 y la voz acaba en el 19: baja 12 dB en sus primeros 17 s, y sale en 1 s.
  const desdeDos = Array.from({ length: 361 }, (_, i) => Math.min(1, (18 - i * 0.05) / 1) * (i * 0.05 < 17 ? 0.25 : 1))
  const m = musicaDeclarada(
    desdeDos.map((g) => Math.max(0, g)),
    20,
    2
  )
  assert.deepEqual([m.en, m.fin, m.fadeIn, m.fadeOut, m.ducking], [2, 18, 0, 1, 0.75])
  const plana = musicaDeclarada(undefined, 20)
  assert.deepEqual([plana.fadeIn, plana.fadeOut, plana.ducking], [0, 0, undefined])
  for (const rota of [[], [1, 0.5], 'x', { a: 1 }, [[0, 0.3]], Array(401).fill(null)])
    assert.deepEqual(musicaDeclarada(rota, 20), plana, JSON.stringify(rota).slice(0, 40))
})

test('leerDeclaracion: sin archivos que existan o sin nada que mostrar devuelve null', () => {
  // Declaración vacía: ni audio, ni textos, ni subtítulos, ni escenas.
  const vacia = proyectoConDeclaracion({ fps: 30, duracion: 90, sonido: {}, clips: [], escenas: [], subtitulos: [] })
  try {
    assert.equal(leerDeclaracion(vacia), null)
  } finally {
    rmSync(vacia, { recursive: true, force: true })
  }
  // Solo subtítulos (sin sonido, textos ni escenas) ya es algo que mostrar: no es null.
  const soloSubs = proyectoConDeclaracion({
    fps: 30,
    duracion: 90,
    subtitulos: [{ id: 'sub-1', texto: 'hola', inicio: 0, fin: 1, palabras: [{ t: 'hola', s: 0, e: 1 }] }]
  })
  try {
    assert.equal(leerDeclaracion(soloSubs)?.subtitulos.length, 1)
  } finally {
    rmSync(soloSubs, { recursive: true, force: true })
  }
  // Audio declarado pero sin archivo en `public/`: la pista exige que su `src` exista, así que no entra.
  const sinArchivo = proyectoConDeclaracion({
    fps: 30,
    duracion: 90,
    sonido: { voz: { src: 'sonido/voz.wav', desde: 0, hasta: 90 } }
  })
  try {
    assert.equal(leerDeclaracion(sinArchivo), null)
  } finally {
    rmSync(sinArchivo, { recursive: true, force: true })
  }
  // Sin `src/edicion.json` no hay declaración que leer.
  const sinDoc = mkdtempSync(join(tmpdir(), 'hermit-decl-sindoc-'))
  try {
    assert.equal(leerDeclaracion(sinDoc), null)
  } finally {
    rmSync(sinDoc, { recursive: true, force: true })
  }
})

test('22.C2: los parámetros de una animación se guardan dentro de su rango, y lo que no es de su tipo se descarta', () => {
  for (const [k, [min, max]] of Object.entries(MEDIDAS_SUB.rangosAnim) as [
    keyof typeof MEDIDAS_SUB.rangosAnim,
    readonly [number, number]
  ][]) {
    assert.deepEqual(normalizarAnim({ [k]: min - 1 }), { [k]: min }, `${k} bajo el mínimo`)
    assert.deepEqual(normalizarAnim({ [k]: max + 1 }), { [k]: max }, `${k} sobre el máximo`)
    for (const malo of [String(min), 'x', null, {}, [], true, Number.NaN, Number.POSITIVE_INFINITY])
      assert.equal(normalizarAnim({ [k]: malo }), undefined, `${k}: ${String(malo)}`)
  }
  // Las medidas a centésimas; las letras por segundo, enteras.
  assert.deepEqual(normalizarAnim({ dur: 0.333, recorrido: 0.777, letras: 22.6 }), {
    dur: 0.33,
    recorrido: 0.78,
    letras: 23
  })
  // La curva, la dirección y el cursor, de su lista o sí/no.
  assert.deepEqual(normalizarAnim({ curva: 'pausada', direccion: 'abajo', cursor: false }), {
    curva: 'pausada',
    direccion: 'abajo',
    cursor: false
  })
  for (const malo of [{ curva: 'rebote' }, { direccion: 'izquierda' }, { cursor: 'sí' }, { cursor: 1 }, { otra: 1 }])
    assert.equal(normalizarAnim(malo), undefined, JSON.stringify(malo))
  for (const malo of [null, 'pop', 3, [0.2]]) assert.equal(normalizarAnim(malo), undefined)
})

test('22.C2: textos y subtítulos guardan su animación y sus parámetros; una que no existe no entra', () => {
  const [t] = normalizarTextos([
    { texto: 'hola', animacion: 'maquina', anim: { letras: 99, cursor: true, curva: 'x' } }
  ])
  assert.equal(t.animacion, 'maquina')
  assert.deepEqual(t.anim, { letras: 40, cursor: true })
  // Sin `anim`, nada nuevo en el texto; con una animación que no existe, la de omisión.
  assert.equal('anim' in normalizarTextos([{ texto: 'hola', animacion: 'fade' }])[0], false)
  assert.equal(normalizarTextos([{ texto: 'hola', animacion: 'rebotar' }])[0].animacion, MEDIDAS_SUB.animacion)
  for (const id of ['fade', 'pop', 'slide', 'zoom', 'palabras', 'maquina', 'ninguna'])
    assert.equal(normalizarTextos([{ texto: 'hola', animacion: id }])[0].animacion, id)
  assert.deepEqual(normalizarEstiloSubtitulo({ animacion: 'zoom', anim: { escala: 1.2, dur: 0.05 } }), {
    animacion: 'zoom',
    anim: { escala: 1.2, dur: 0.1 }
  })
  assert.equal(normalizarEstiloSubtitulo({ animacion: 'rebotar' }), undefined)
  assert.equal(normalizarEstiloSubtitulo({ anim: { dur: 'x' } }), undefined)
})
