/**
 * «Novela» con personajes de diseño propio, mundos y el video largo (#725). Aquí nada se genera: los clips son de prueba,
 * dibujados por FFmpeg, y las historias («PRUEBA …») son inventadas.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { aplicarAccionTimeline } from '../shared/recortes-acciones.ts'
import {
  type ClipRecorte,
  limpiarAjuste,
  normalizarAudios,
  normalizarOrden,
  normalizarSubtitulos,
  normalizarTextos,
  type RecortesDoc,
  type SubtituloItem
} from '../shared/recortes.ts'
import { rutaPython } from './medios.ts'
import { requisitos } from './requisitos.ts'

const SKILLS = join(import.meta.dirname, '..', 'skills')
const NOVELA = join(SKILLS, 'novela-clips')
const leer = (...ruta: string[]) => readFileSync(join(SKILLS, ...ruta), 'utf8').replaceAll('\r\n', '\n')
const GUIAS = readdirSync(NOVELA, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.md'))
  .map((f) => join('novela-clips', f))

// ---------- La guía ----------

test('ninguna guía ni pedido nombra un estudio, ni pide un logo oficial', () => {
  const estudios = /\b(pixar|disney|dreamworks|illumination|ghibli|laika|aardman|sony pictures|nickelodeon|marvel)\b/i
  for (const f of [...GUIAS, 'video-base/NOVELA.md', 'frutinovela/SKILL.md', 'devnovela/SKILL.md'])
    assert.doesNotMatch(leer(f), estudios, f)
  for (const f of GUIAS) {
    for (const [, pedido] of leer(f).matchAll(/```text\n([\s\S]*?)```/g)) {
      assert.doesNotMatch(pedido, /official|logo head|brand/i, f)
      for (const m of pedido.matchAll(/(\w+) logos?\b/gi)) assert.match(m[1], /^(no|extra)$/i, `${f}: ${m[0]}`)
    }
  }
  const guia = leer('novela-clips/elencos/herramientas.md')
  // Solo se nombra para lo que se hace si el usuario insiste, y ahí se avisa.
  assert.equal(guia.match(/logo oficial/gi)?.length, 1)
  assert.match(guia, /insiste en el logo oficial\*\*, díselo en una línea[^\n]*tiene dueño/)
  const cards = readFileSync(join(SKILLS, '..', 'cards.json'), 'utf8')
  assert.doesNotMatch(cards, /cabeza de su logo|with their logo/)
})

const tabla = () =>
  leer('novela-clips/elencos/herramientas.md')
    .split('\n')
    .filter((l) => l.startsWith('| '))
    .slice(2)
    .map((l) =>
      l
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim())
    )

test('la tabla trae doce herramientas o más, cada una entera y distinta de las demás', () => {
  const filas = tabla()
  assert.ok(filas.length >= 12, `${filas.length}`)
  const signos = filas.map((f) => f[4].replaceAll('`', ''))
  for (const [n, f] of filas.entries()) {
    assert.equal(f.length, 6, f[0])
    assert.ok(
      f.every((c) => c.length > 0),
      f[0]
    )
    assert.match(signos[n].replaceAll(' ', ''), /^\S{1,3}$/, `el signo de ${f[0]}`)
    // Las celdas se copian en el pedido: sin el nombre de la herramienta, que haría dibujar su logo.
    const pedido = [f[1], f[2], f[3], f[5]].join(' ').toLowerCase()
    assert.ok(!pedido.split(/\W+/).includes(f[0].toLowerCase()), f[0])
    assert.doesNotMatch(pedido, /logo|official|brand/, f[0])
  }
  for (const columna of [signos, filas.map((f) => f[1]), filas.map((f) => f[2])])
    assert.equal(new Set(columna).size, filas.length)
  const guia = leer('novela-clips/elencos/herramientas.md')
  const plantilla = /```text\n([\s\S]*?)```/.exec(guia)![1]
  for (const hueco of ['HEAD', 'COLORS', 'MATERIAL', 'SIGN', 'CLOTHES']) {
    assert.ok(plantilla.includes(`<${hueco}>`), hueco)
    assert.ok(guia.includes(`(\`${hueco}\`)`), `la columna de ${hueco}`)
  }
  // El signo no choca con «sin texto»: es lo único escrito. Y quien ya tenía su diseño lo conserva.
  assert.match(plantilla, /only writing in the whole image/)
  assert.match(leer('video-base/NOVELA.md'), /La única excepción es un signo que sea parte del cuerpo/)
  assert.match(guia, /ya está en `ELENCO\.md`, no leas la regla de diseño para él/)
})

test('hay tres mundos o más, con su material, su luz y su paleta', () => {
  const mundos = leer('novela-clips/MUNDOS.md').split(/^## `/m).slice(1)
  assert.ok(mundos.length >= 3)
  for (const m of mundos) {
    const pedido = /```text\n([\s\S]*?)```/.exec(m)?.[1] ?? ''
    for (const parte of [/light/i, /Palette: /, /\d+ mm look/]) assert.match(pedido, parte, m.slice(0, 20))
    assert.match(m, /\*\*Para\*\*/)
  }
  assert.match(leer('novela-clips/SKILL.md'), /\]\(MUNDOS\.md\)/)
})

// ---------- Los scripts ----------

const python = rutaPython()
const hay = !spawnSync('ffmpeg', ['-version']).error && !spawnSync(python, ['--version']).error
const opciones = { skip: !hay && 'sin FFmpeg o sin Python' }
const conNumpy = !spawnSync(python, ['-I', '-c', 'import numpy']).status
const conMusica = { skip: opciones.skip || (!conNumpy && 'sin Python con numpy') }
let raiz = ''
let app = ''
before(() => {
  if (!hay) return
  raiz = mkdtempSync(join(tmpdir(), 'hermit-novela-28j-'))
  // Las skills de prueba, con la capa de subtítulos sin Remotion: `unir.py` los quema sin instalar nada.
  app = join(raiz, 'skills')
  const sinCache = { recursive: true, filter: (f: string) => !/__pycache__|node_modules/.test(f) }
  cpSync(NOVELA, join(app, 'novela-clips'), sinCache)
  for (const d of ['scripts', 'overlays', 'fx', join('assets', 'fonts')])
    cpSync(join(SKILLS, 'video-base', d), join(app, 'video-base', d), sinCache)
  mkdirSync(join(app, 'video-base', 'overlays', 'node_modules', 'remotion'), { recursive: true })
})
after(() => {
  if (raiz) rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

function correr(guion: string, ...args: string[]) {
  const de = guion === 'unir.py' ? 'video-base' : 'novela-clips'
  const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', join(app, de, 'scripts', guion), ...args], {
    cwd: raiz,
    encoding: 'utf8'
  })
  return { sale: r.status, dice: (r.stdout + r.stderr).replaceAll('\r\n', '\n') }
}
function bien(guion: string, ...args: string[]) {
  const { sale, dice } = correr(guion, ...args)
  assert.equal(sale, 0, dice)
  return dice
}
const json = (...ruta: string[]) => JSON.parse(readFileSync(join(...ruta), 'utf8'))
const escribir = (dir: string, archivos: Record<string, unknown>) => {
  for (const [ruta, que] of Object.entries(archivos)) {
    mkdirSync(join(dir, ruta, '..'), { recursive: true })
    writeFileSync(join(dir, ruta), typeof que === 'string' ? que : JSON.stringify(que))
  }
}

/** Una parte ya montada: cada escena es una línea de `s` segundos dicha con un tono de ese volumen. */
function parte(dir: string, titulo: string, lineas: string[], { db = 0, ancho = 180, alto = 320, s = 2 } = {}) {
  mkdirSync(join(dir, 'clips'), { recursive: true })
  const oido: Record<string, unknown> = {}
  for (const [n, linea] of lineas.entries()) {
    const id = `esc-0${n + 1}`
    const r = spawnSync(
      'ffmpeg',
      [
        ...['-nostdin', '-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=size=${ancho}x${alto}:rate=30:duration=4`],
        ...['-f', 'lavfi', '-i', `sine=frequency=${300 + 40 * n}:sample_rate=48000:duration=4`],
        ...['-af', `volume=${db}dB,volume=0:enable='gt(t,${s + 0.3})'`, '-c:v', 'libx264', '-preset', 'ultrafast'],
        // El comentario hace distinto cada archivo: dos partes no llevan el mismo clip por casualidad.
        ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', '-metadata', `comment=${titulo} ${id}`],
        join(dir, 'clips', `${id}.mp4`)
      ],
      { encoding: 'utf8' }
    )
    assert.equal(r.status, 0, r.stderr)
    oido[id] = { segmentos: [{ start: 0.3, end: s + 0.3, text: linea }] }
    escribir(dir, { [`dialogos/${id}.txt`]: linea })
  }
  escribir(dir, { 'guion.md': `# ${titulo}\n`, 'elenco.json': { elenco: 'propio', mundo: 'patio' } })
  // La huella que les pone `unir.py` al montar la parte: con ella no se vuelve a transcribir nada.
  const huellas = spawnSync(
    python,
    [
      ...['-I', '-B', '-X', 'utf8', '-c'],
      'import sys,json,pathlib; d=sys.argv[2]; sys.path.append(sys.argv[1]); sys.argv=["x"]; import unir\n' +
        'print(json.dumps({c.stem: unir._huella(c) for c in pathlib.Path(d,"clips").iterdir()}))',
      join(app, 'video-base', 'scripts'),
      dir
    ],
    { cwd: raiz, encoding: 'utf8' }
  )
  assert.equal(huellas.status, 0, huellas.stderr)
  for (const [id, huella] of Object.entries(JSON.parse(huellas.stdout)))
    Object.assign(oido[id] as object, { huella, fin: s + 0.65 })
  escribir(dir, { 'revision/transcripcion-clips.json': oido })
  return dir
}
const foto = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => statSync(join(dir, f)).isFile())
    .sort()
    .map((f) => [f, readFileSync(join(dir, f)).toString('base64'), statSync(join(dir, f)).mtimeMs])
/** Los LUFS de un tramo. */
function volumen(video: string, a: number, b: number) {
  const args = ['-nostdin', '-hide_banner', '-ss', `${a}`, '-to', `${b}`, '-i', video]
  const r = spawnSync('ffmpeg', [...args, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number([...r.stderr.matchAll(/\bI:\s+(-?[\d.]+) LUFS/g)].at(-1)?.[1])
}

test('una historia en tres partes se junta en un largo sin repetir, igual de fuerte y sin tocarlas', opciones, () => {
  const casa = join(raiz, 'novela-clips')
  const partes = [
    parte(join(casa, 'p1'), 'PRUEBA La herencia · Parte 1 · El testamento', [
      'La casa es de quien firmó primero',
      'Esa firma la hizo mi hermana dormida',
      'Continuará en la parte dos'
    ]),
    parte(
      join(casa, 'p2'),
      'PRUEBA La herencia · Parte 2 · La firma falsa',
      [
        'Esa firma la hizo mi hermana dormida',
        'Dormida no podía sostener la pluma',
        'Entonces alguien le movió la mano'
      ],
      { db: 10 }
    ),
    parte(
      join(casa, 'p3'),
      'PRUEBA La herencia · Parte 3 · Quién tenía la pluma',
      ['En el capítulo anterior nadie habló', 'La pluma sigue en tu bolsillo', 'Y tu nombre en la última hoja'],
      { db: 5 }
    )
  ]
  // La segunda se editó: un pedazo menos, un texto suyo, el número de parte y una música que llega al final.
  const musica = join(partes[1], 'audio', 'musica.wav')
  mkdirSync(join(partes[1], 'audio'))
  spawnSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=110:duration=30', musica])
  escribir(partes[1], {
    'recortes.json': {
      version: 2,
      clips: { 'esc-02': { quita: [[1, 1.5]], transicion: 'fade', transicionDur: 0.5 } },
      textos: [
        { id: 't1', texto: 'Parte 2', desde: 0, hasta: 2 },
        { id: 't2', texto: 'Tres años antes', desde: 3, hasta: 4 }
      ],
      audios: [
        { id: 'm', nombre: 'música', src: 'audio/musica.wav', inicio: 0, fin: 0, en: 0, volumen: 0.1, silencio: false }
      ]
    }
  })
  const antes = partes.map(foto)
  const largo = join(casa, 'largo')

  const propone = bien('larga.py', 'nueva', largo, '--titulo', 'PRUEBA La herencia', ...partes)
  // Lo que se quita se enseña antes con sus segundos en la parte.
  assert.match(propone, /fuera esc-01, del segundo 0\.0 al 2\.\d de esa parte, «Esa firma[^»]*»: repite lo que se dice/)
  assert.match(propone, /fuera esc-03, del segundo [45]\.\d al [78]\.\d de esa parte, «Continuará/)
  const plan = json(largo, 'larga.json')
  assert.deepEqual(
    plan.partes.map((p: { titulo: string; fuera: object }) => [p.titulo, Object.keys(p.fuera)]),
    [
      ['El testamento', ['esc-03']],
      ['La firma falsa', ['esc-01']],
      ['Quién tenía la pluma', ['esc-01']]
    ]
  )
  // Un capítulo que se llama «Parte 2», o nada, no se arma.
  for (const titulo of ['Parte 2', '', 'El testamento']) {
    const partesMal = plan.partes.map((p: object, n: number) => (n === 1 ? { ...p, titulo } : p))
    escribir(largo, { 'larga.json': { ...plan, partes: partesMal } })
    const { sale, dice } = correr('larga.py', 'armar', largo)
    assert.equal(sale, 1)
    assert.match(dice, /`titulo`|mismo título/)
    assert.ok(!existsSync(join(largo, 'recortes.json')))
  }
  escribir(largo, { 'larga.json': plan })
  bien('larga.py', 'armar', largo)
  assert.deepEqual(partes.map(foto), antes, 'las partes siguen como estaban')

  const doc = json(largo, 'recortes.json')
  assert.deepEqual(doc.orden, ['esc-01', 'esc-02', 'esc-03', 'esc-04', 'esc-05', 'esc-06'])
  assert.deepEqual(
    doc.textos.map((t: { texto: string }) => t.texto),
    ['El testamento', 'La firma falsa', 'Tres años antes', 'Quién tenía la pluma'],
    'el número de la parte no sale: lo dice el título'
  )
  assert.equal(doc.clips['esc-02'].transicion, 'fadeblack')
  assert.equal(doc.clips['esc-06'].transicion, undefined)
  // El final se queda y se apaga: no se corta tras la última palabra.
  assert.ok(Math.abs(doc.clips['esc-06'].hasta - 3.85) < 0.05)
  assert.equal(doc.clips['esc-06'].fadeOut, 0.6)
  assert.deepEqual(doc.clips['esc-03'].quita, [[1, 1.5]])
  assert.equal(json(largo, 'elenco.json').aspecto_fijo, true)
  // El Editor lo abre entero: sus comprobaciones no quitan ni corrigen nada.
  assert.equal(normalizarSubtitulos(doc.subtitulos).length, doc.subtitulos.length)
  assert.deepEqual(normalizarOrden(doc.orden, new Set(Object.keys(doc.clips))), doc.orden)
  for (const [suyos, limpios] of [
    [doc.textos, normalizarTextos(doc.textos)],
    [doc.audios, normalizarAudios(doc.audios)],
    [Object.values(doc.clips), Object.values(doc.clips).map((c) => limpiarAjuste(c, 4))]
  ] as Record<string, unknown>[][][]) {
    assert.equal(limpios.length, suyos.length)
    for (const [n, x] of suyos.entries())
      assert.deepEqual(Object.fromEntries(Object.keys(x).map((k) => [k, limpios[n][k]])), x)
  }

  bien(
    'unir.py',
    ...['largo', '--en', largo, '--estilo', 'novela-clips', '--formato', 'vertical', '--resolucion', '720p']
  )
  // Nada se volvió a oír: cada subtítulo cae donde se dice su línea en el montaje de verdad.
  const donde = Object.fromEntries(
    [
      ...readFileSync(join(largo, 'revision', 'transcripcion.txt'), 'utf8').matchAll(/^(esc-\d+) \(([\d.]+)-([\d.]+)/gm)
    ].map((m) => [m[1], [Number(m[2]), Number(m[3])]])
  )
  assert.equal(Object.keys(donde).length, 6)
  for (const s of doc.subtitulos as SubtituloItem[]) {
    const [a, b] = donde[s.ancla!.clip]
    assert.ok(s.inicio >= a - 0.1 && s.fin <= b + 0.1, `${s.texto}: ${s.inicio}-${s.fin} en ${a}-${b}`)
  }
  const dicho = (doc.subtitulos as SubtituloItem[]).map((s) => s.texto).join(' ')
  assert.equal(dicho.match(/Esa firma la/g)?.length, 1, dicho)
  assert.doesNotMatch(dicho, /anterior|Continuará/)
  // La música de la segunda parte no se mete en la tercera.
  const [m] = doc.audios
  assert.ok(Math.abs(m.en - donde['esc-03'][0]) < 0.11)
  assert.ok(m.en + m.fin - m.inicio <= donde['esc-04'][1] + 0.11, JSON.stringify([m, donde]))

  const dice = bien('larga.py', 'capitulos', largo)
  assert.doesNotMatch(dice, /vuelve a correr unir/, 'el montaje dura lo que se calculó')
  const reloj = (s: number) => `0:${String(Math.floor(s + 0.05)).padStart(2, '0')}`
  assert.equal(
    readFileSync(join(largo, 'capitulos.txt'), 'utf8'),
    `0:00 El testamento\n${reloj(donde['esc-03'][0])} La firma falsa\n${reloj(donde['esc-05'][0])} Quién tenía la pluma\n`
  )
  const mp4 = join(largo, 'out', 'novela-clips-largo.mp4')
  const suena = [1, 3, 5].map((n) =>
    volumen(mp4, donde[`esc-0${n}`][0] + (n > 1 ? 0.7 : 0), donde[`esc-0${n + 1}`][1] - 0.7)
  )
  assert.ok(Math.max(...suena) - Math.min(...suena) < 1.5, `LUFS: ${suena}`)

  // Lo que se cambió en el Editor no se pisa sin pedirlo.
  writeFileSync(join(largo, 'recortes.json'), JSON.stringify({ ...doc, textos: [] }))
  assert.match(correr('larga.py', 'armar', largo).dice, /ya se editó en el Editor/)
  assert.deepEqual(json(largo, 'recortes.json').textos, [])
  bien('larga.py', 'armar', largo, '--rehacer')
  assert.equal(json(largo, 'recortes.json').textos.length, 4)
})

test('la línea de tiempo de una parte editada es la de unir.py', opciones, () => {
  const casa = join(raiz, 'montaje')
  const p = parte(join(casa, 'p1'), 'PRUEBA Montaje · El principio', ['uno dos tres', 'cuatro cinco', 'seis siete'])
  // Con su fin escrito y sin guion que comparar, `unir.py` no necesita oír nada: aquí no hay Whisper.
  rmSync(join(p, 'dialogos'), { recursive: true })
  escribir(p, {
    'recortes.json': {
      version: 2,
      clips: {
        'esc-01': { desde: 0.4, hasta: 3.1, velocidad: 1.5, cortes: [{ t: 1.2, transicion: 'zoom' }] },
        'esc-02': { hasta: 3.7, quita: [[1, 1.6]], transicion: 'circleopen', transicionDur: 0.5 },
        'esc-01-b': { fuente: 'esc-01', desde: 1, hasta: 2.5, reversa: true },
        'esc-03': { hasta: 2.65 },
        'esc-03-c': { fuente: 'esc-03', congelarEn: 1, desde: 0, hasta: 1.4 }
      },
      orden: ['esc-02', 'esc-01', 'esc-03-c', 'esc-03', 'esc-01-b'],
      subtitulos: []
    }
  })
  bien('unir.py', 'p1', '--en', p, '--estilo', 'montaje', '--formato', 'vertical', '--resolucion', '720p')
  const suyo = [
    ...readFileSync(join(p, 'revision', 'transcripcion.txt'), 'utf8').matchAll(/ \(([\d.]+)-[\d.]+ s, de/g)
  ].map((m) => Number(m[1]))
  const r = spawnSync(
    python,
    [
      ...['-I', '-B', '-X', 'utf8', '-c'],
      'import sys,json,pathlib; d=sys.argv[2]; sys.path.append(sys.argv[1]); sys.argv=["x"]; import larga\n' +
        'p=larga.Parte(pathlib.Path(d)); m=larga.montaje({**p.doc,"clips":p.clips},p.rutas,p.fin)\n' +
        'print(json.dumps([[b["clip"],b["S"]] for b in m]+[["fin",larga.final(m)]]))',
      join(app, 'novela-clips', 'scripts'),
      p
    ],
    { cwd: raiz, encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
  const mio: [string, number][] = JSON.parse(r.stdout)
  const primeros = [...new Map([...mio].reverse()).entries()].reverse()
  const inicios = ['esc-02', 'esc-01', 'esc-03-c', 'esc-03', 'esc-01-b'].map(
    (c) => primeros.find(([id]) => id === c)![1]
  )
  assert.equal(suyo.length, 5)
  for (const [n, s] of suyo.entries()) assert.ok(Math.abs(s - inicios[n]) < 0.06, `${suyo} y ${inicios}`)
  const dura = spawnSync('ffprobe', [
    ...['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0'],
    join(p, 'out', 'montaje-p1.mp4')
  ])
  assert.ok(Math.abs(Number(dura.stdout) - mio.at(-1)![1]) < 0.1, `${dura.stdout} y ${mio.at(-1)}`)
})

test('las voces fijas ya hechas se usan otra vez, y sin ellas no se pide ninguna', opciones, () => {
  const casa = join(raiz, 'voces')
  const [a, b] = ['uno', 'dos'].map((n) =>
    parte(join(casa, n), `PRUEBA Voces · Capítulo de ${n}`, [`Esto lo dice la parte ${n} y nadie más`])
  )
  const texto = 'Esto lo dice una voz fija'
  escribir(b, { 'voces/personajes.json': { Ana: 'Kore' }, 'voces/esc-01.json': [{ quien: 'Ana', texto }] })
  const largo = join(casa, 'largo')
  const falta = correr('larga.py', 'nueva', largo, '--titulo', 'PRUEBA Voces', a, b)
  assert.equal(falta.sale, 1)
  assert.match(falta.dice, /no está hecha/)
  // El nombre que le pone `voz_tts.py`: la voz y el texto.
  const wav = spawnSync(
    python,
    [
      ...['-I', '-B', '-c'],
      'import sys,pathlib; sys.path.append(sys.argv[1]); import voz_tts\n' +
        'print(voz_tts._wav_para(pathlib.Path("."),"esc-01","Kore",sys.argv[2]).name)',
      join(app, 'video-base', 'scripts'),
      texto
    ],
    { encoding: 'utf8' }
  ).stdout.trim()
  mkdirSync(join(b, 'revision', 'voz'), { recursive: true })
  const hecho = join(b, 'revision', 'voz', wav)
  spawnSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=200:duration=1.5', hecho])
  bien('larga.py', 'nueva', largo, '--titulo', 'PRUEBA Voces', a, b)
  bien('larga.py', 'armar', largo)
  assert.deepEqual(json(largo, 'voces', 'esc-02.json'), [{ quien: 'Ana', texto }])
  assert.ok(existsSync(join(largo, 'revision', 'voz', wav.replace('esc-01', 'esc-02'))))
  const ultimo = json(largo, 'recortes.json').subtitulos.at(-1)
  assert.equal(ultimo.ancla.clip, 'esc-02')
  assert.match(texto, new RegExp(`${ultimo.texto}$`))
})

test('no junta verticales con horizontales, y dos horizontales salen en horizontal', opciones, () => {
  const casa = join(raiz, 'formatos')
  const ancha = { ancho: 320, alto: 180 }
  const v = parte(join(casa, 'v'), 'PRUEBA Formatos · De pie', ['Esta parte va de pie'])
  const h1 = parte(join(casa, 'h1'), 'PRUEBA Formatos · Tumbada', ['Esta parte va tumbada'], ancha)
  const h2 = parte(join(casa, 'h2'), 'PRUEBA Formatos · Otra tumbada', ['Y esta de aquí también'], ancha)
  const mal = correr('larga.py', 'nueva', join(casa, 'x'), '--titulo', 'PRUEBA', v, h1)
  assert.equal(mal.sale, 1)
  assert.match(mal.dice, /verticales y horizontales/)
  bien('larga.py', 'nueva', join(casa, 'l'), '--titulo', 'PRUEBA Formatos', h1, h2)
  assert.match(bien('larga.py', 'armar', join(casa, 'l')), /horizontal/)
  assert.equal(json(casa, 'l', 'recortes.json').formato, 'horizontal')
  // Con dos capítulos YouTube no los enseña, y se dice.
  assert.match(bien('larga.py', 'capitulos', join(casa, 'l')), /YouTube pide 3/)
})

test(
  'banda.py pone música, ambiente y golpe bajo la voz, y las copias de un clip siguen en su sitio en el largo',
  conMusica,
  () => {
    const casa = join(raiz, 'banda')
    const lineas = ['uno dos tres', 'cuatro cinco seis', 'siete ocho nueve']
    const a = parte(join(casa, 'a'), 'PRUEBA Banda · La primera', lineas)
    const b = parte(join(casa, 'b'), 'PRUEBA Banda · La segunda', ['diez once doce'])

    // Las acciones que enseña la guía valen tal cual: cierran el plano y enseñan a quien escucha, sin otro clip.
    const guia = leer('video-base/NOVELA.md')
    const acciones = JSON.parse(/### Cortar sin pedir otro clip[\s\S]*?```json\n([\s\S]*?)```/.exec(guia)![1])
    const clipsBase = [1, 2, 3].map((n) => ({ nombre: `esc-0${n}`, duracion: 8 }) as ClipRecorte)
    let doc: RecortesDoc = { version: 2, clips: {} }
    for (const accion of acciones) {
      const r = aplicarAccionTimeline({ clipsBase, doc }, accion)
      assert.ok(r.cambiado, JSON.stringify(accion))
      doc = r.doc
    }
    assert.deepEqual(doc.orden, ['esc-01', 'esc-02', 'esc-03', 'esc-03-cerca', 'esc-03-oye'])
    for (const c of Object.values(doc.clips))
      for (const k of c.keyframes ?? []) assert.ok(Math.abs(k.x ?? 0) <= ((k.escala ?? 1) - 1) / 2 + 1e-9)

    // Las mismas copias en los clips de aquí, que duran 4 s, y en la segunda escena.
    escribir(a, {
      'recortes.json': {
        version: 2,
        clips: {
          'esc-02': { hasta: 1.4 },
          'esc-02-cerca': { fuente: 'esc-02', desde: 1.4, hasta: 2.4, keyframes: [{ t: 0, escala: 1.3, x: 0.15 }] },
          'esc-02-oye': { fuente: 'esc-02', desde: 2.5, hasta: 3.7, silencio: true }
        },
        orden: ['esc-01', 'esc-02', 'esc-02-cerca', 'esc-02-oye', 'esc-03']
      }
    })
    const pide = (que: object) => escribir(a, { 'banda.json': que })
    pide({ musica: [{ desde: 'esc-09', tono: 'triste' }] })
    const mal = correr('banda.py', '--en', a)
    assert.equal(mal.sale, 1)
    assert.match(mal.dice, /no es una escena[\s\S]*`tono` es tension/)
    const tramos = [
      { desde: 'esc-01', tono: 'enredo' },
      { desde: 'esc-03', tono: 'tension' }
    ]
    pide({ musica: tramos, golpes: ['esc-03'] })
    bien('banda.py', '--en', a)
    const audios = json(a, 'recortes.json').audios
    assert.deepEqual(
      audios.map((x: { id: string }) => x.id),
      ['banda-musica-1', 'banda-musica-2', 'banda-ambiente', 'banda-golpe-1']
    )
    const limpios = normalizarAudios(audios)
    for (const [n, x] of audios.entries())
      for (const k of Object.keys(x)) assert.deepEqual((limpios[n] as unknown as Record<string, unknown>)[k], x[k], k)
    assert.equal(audios[1].en, audios[3].en)
    assert.ok(audios[0].fin > audios[1].en, 'una entra mientras la otra sale')
    // Otra vez da lo mismo; si el Editor la cambió, no la pisa.
    bien('banda.py', '--en', a)
    assert.deepEqual(json(a, 'recortes.json').audios, audios)
    const cambiado = { ...json(a, 'recortes.json'), audios: audios.slice(1) }
    escribir(a, { 'recortes.json': cambiado })
    assert.match(correr('banda.py', '--en', a).dice, /--rehacer/)
    bien('banda.py', '--en', a, '--rehacer')

    const largo = join(casa, 'largo')
    bien('larga.py', 'nueva', largo, '--titulo', 'PRUEBA Banda', a, b)
    const plan = json(largo, 'larga.json')
    plan.partes[1].y = 0.3
    escribir(largo, { 'larga.json': plan })
    bien('larga.py', 'armar', largo)
    const junto = json(largo, 'recortes.json')
    assert.deepEqual(junto.orden, ['esc-01', 'esc-02', 'c1-esc-02-cerca', 'c1-esc-02-oye', 'esc-03', 'esc-04'])
    assert.deepEqual(
      junto.textos.map((t: { y: number }) => t.y),
      [0.16, 0.3]
    )
    // La música no se junta a trozos: el largo tiene una sola, con los tonos y los golpes de las partes.
    assert.deepEqual(json(largo, 'banda.json'), {
      musica: [...tramos, { desde: 'esc-04', tono: 'ninguno' }],
      golpes: ['esc-03']
    })
    assert.deepEqual(
      junto.audios.map((x: { id: string }) => x.id),
      ['banda-musica-1', 'banda-musica-2', 'banda-ambiente', 'banda-golpe-1']
    )
    // Armar otra vez da lo mismo. Si el Editor cambió la de una parte, cada una conserva la suya y sigue con la última cara.
    bien('larga.py', 'armar', largo)
    assert.deepEqual(json(largo, 'recortes.json').audios, junto.audios)
    escribir(b, { 'banda.json': { musica: [{ desde: 'esc-01', tono: 'pena' }] } })
    bien('banda.py', '--en', b)
    const suyo = json(b, 'recortes.json')
    suyo.audios[0].volumen = 0.05
    escribir(b, { 'recortes.json': suyo })
    const aparte = join(casa, 'aparte')
    bien('larga.py', 'nueva', aparte, '--titulo', 'PRUEBA Banda', a, b)
    bien('larga.py', 'armar', aparte)
    const deCada = json(aparte, 'recortes.json').audios
    assert.equal(deCada.length, 6)
    const suya = deCada.find((x: { id: string }) => x.id === 'c2-banda-musica-1')
    assert.ok(suya.fin - suya.inicio > suyo.audios[0].fin + 0.3, `${suya.fin} y sola ${suyo.audios[0].fin}`)

    // De verdad: en la reacción callada la música se oye, y queda por debajo de la voz.
    bien('unir.py', ...['largo', '--en', largo, '--estilo', 'banda', '--formato', 'vertical', '--resolucion', '720p'])
    const mp4 = join(largo, 'out', 'banda-largo.mp4')
    const [voz, sola] = [volumen(mp4, 0.4, 2.2), volumen(mp4, 5.3, 6)]
    assert.ok(sola < voz - 4 && sola > voz - 20, `voz ${voz}, música sola ${sola}`)
  }
)

test('sin NumPy, banda.py dice qué falta y no toca nada; con una pista propia no le hace falta', opciones, () => {
  const p = parte(join(raiz, 'sin-numpy', 'p'), 'PRUEBA Sin NumPy', ['uno dos tres'])
  const guion = join(app, 'novela-clips', 'scripts', 'banda.py')
  const sin = `import sys, runpy; sys.modules['numpy'] = None; sys.argv = ['banda.py', '--en', sys.argv[1]]; runpy.run_path(${JSON.stringify(guion)}, run_name='__main__')`
  const pide = (tramo: object) => {
    escribir(p, { 'banda.json': { musica: [{ desde: 'esc-01', ...tramo }] } })
    const antes = foto(p)
    const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', sin, p], { encoding: 'utf8' })
    return { ...r, igual: JSON.stringify(foto(p)) === JSON.stringify(antes) }
  }
  const falta = pide({ tono: 'pena' })
  assert.equal(falta.status, 1)
  assert.match(falta.stderr, /Falta NumPy[\s\S]*Tu equipo/)
  assert.doesNotMatch(falta.stderr, /Traceback/)
  assert.ok(falta.igual)
  cpSync(join(p, 'clips', 'esc-01.mp4'), join(p, 'mia.mp4'))
  const mia = pide({ pista: 'mia.mp4' })
  assert.equal(mia.status, 0, mia.stderr)
})

test(
  'la música no se repite, cada historia y cada tono tienen la suya, y deja hueco antes del golpe',
  conMusica,
  () => {
    const guion = join(raiz, 'oye.py')
    writeFileSync(
      guion,
      `import json, sys
sys.path[:0] = ${JSON.stringify([join(import.meta.dirname, 'pruebas-novela')])}
import numpy as np, musica
p, T, fuera = musica.partitura, 8 * musica.SR // 8, {}
db = lambda x, a, b: float(20 * np.log10(np.sqrt((x[:, int(a * p.SR):int(b * p.SR)] ** 2).mean()) + 1e-9))
for tono in p.TONOS:
    x, otra = musica.pieza(tono, 90, 3), musica.pieza(tono, 90, 4)
    a, b = musica.baja(x), musica.baja(otra)
    vuelta = np.tile(a[:T], 11)
    medios = [db(x, s / 2, s / 2 + 0.5) for s in range(1, 178)]
    fuera[tono] = {"forma": list(x.shape), "pico": float(np.abs(x).max()), "repite": musica.parecido(a, a, T), "vuelta": musica.parecido(vuelta, vuelta, T),
                   "otra": musica.parecido(a, b, T), "lados": float(np.corrcoef(x)[0, 1]), "minimo": min(medios), "empieza": db(x, 0, 15), "acaba": db(x, 70, 85),
                   "hueco": db(x, 36, 37.4), "golpe": db(x, 37.5, 39), "acorde": db(x, 88.6, 89.6), "con": sorted({n[0] for n in p.componer(tono, 90, 3, [37.5], [0, 30, 60], 88.6)}),
                   "igual": p.componer(tono, 30, 3) == p.componer(tono, 30, 3), "bpm": p.TONOS[tono]["bpm"], "escala": p.TONOS[tono]["escala"]}
print(json.dumps(fuera))
`
    )
    const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', guion], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    const oido = Object.entries(JSON.parse(r.stdout)) as [string, Record<string, any>][]
    assert.equal(oido.length, 4)
    for (const [tono, x] of oido) {
      const dice = `${tono} ${JSON.stringify(x)}`
      assert.deepEqual(x.forma, [2, 90 * 48000], dice)
      assert.ok(x.pico > 0.5 && x.pico < 0.9, dice)
      // La medida sí ve una vuelta de 8 s: por eso vale que aquí no la vea.
      assert.ok(x.vuelta > 0.99 && x.repite < 0.7 && x.otra < 0.7, dice)
      assert.ok(x.lados < 0.9, dice)
      assert.ok(x.minimo > -45, dice)
      assert.ok(x.acaba > x.empieza + 1 && x.golpe > x.hueco + 5 && x.acorde > x.empieza, dice)
      assert.ok(x.igual, dice)
    }
    for (const de of ['con', 'bpm', 'escala'])
      assert.equal(new Set(oido.map(([, x]) => JSON.stringify(x[de]))).size, 4, de)
  }
)

test('las tres novelas piden NumPy, para que la app ofrezca instalarlo', async () => {
  for (const skill of ['novela-clips', 'frutinovela', 'devnovela']) {
    const paquetes = (await requisitos(join(SKILLS, '..'), true, skill)).find((r) => r.id === 'paquetes')
    assert.ok(paquetes, skill)
    assert.match(JSON.stringify(paquetes), /NumPy|numpy/i)
  }
})

test('medir.py dice cuánto falta en segundos y en clips, y no toca nada', opciones, () => {
  const p = parte(join(raiz, 'medir', 'corta'), 'PRUEBA Corta', ['Dura muy poco'])
  escribir(p, { 'revision/transcripcion.txt': 'esc-01 (0.0-4.0 s, de 8.0): Dura muy poco\n' })
  const antes = foto(p)
  const { sale, dice } = correr('medir.py', join(p, 'clips', 'esc-01.mp4'))
  assert.equal(sale, 1)
  assert.match(dice, /dura 4\.0 s y va de 65 a 90 s: faltan 61\.0 s, unos 16 clips más/)
  assert.match(dice, /no pidas ninguno hasta que diga que sí/)
  assert.match(bien('medir.py', join(p, 'clips', 'esc-01.mp4'), '--dura', '4'), /^✓/)
  assert.deepEqual(foto(p), antes)
})

test('medir.py avisa de la escena que suena mucho menos que las demás, con el volumen que la iguala', opciones, () => {
  const p = parte(join(raiz, 'niveles', 'p'), 'PRUEBA Niveles', [
    'uno dos tres',
    'cuatro cinco seis',
    'siete ocho nueve'
  ])
  const mide = () => bien('medir.py', join(p, 'clips', 'esc-01.mp4'), '--dura', '4')
  assert.doesNotMatch(mide(), /Aviso/)
  escribir(p, { 'recortes.json': { version: 2, clips: { 'esc-02': { volumen: 0.4 } } } })
  const [, db, pon] = /esc-02 suena (\d+) dB por debajo de las demás: ponle volumen ([\d.]+)/.exec(mide())!
  assert.equal(db, '8')
  assert.ok(Math.abs(Number(pon) - 1) < 0.1, pon)
  escribir(p, { 'recortes.json': { version: 2, clips: { 'esc-02': { volumen: Number(pon) } } } })
  assert.doesNotMatch(mide(), /Aviso/)
  // Seis planos iguales son un metrónomo, y un clip que tarda en hablar se recorta.
  const seis = parte(join(raiz, 'niveles', 'seis'), 'PRUEBA Seis', ['a b', 'c d', 'e f', 'g h', 'i j', 'k l'])
  assert.match(bien('medir.py', join(seis, 'clips', 'esc-01.mp4'), '--dura', '4'), /los 6 planos duran casi lo mismo/)
  const oido = json(p, 'revision', 'transcripcion-clips.json')
  oido['esc-01'].segmentos[0].start = 1.4
  escribir(p, { 'revision/transcripcion-clips.json': oido })
  assert.match(mide(), /nadie habla hasta el segundo 1\.4: entra más tarde en esc-01 \(`trim`, `desde` 1\.2\)/)
  // Un corte a mitad de palabra le quita su subtítulo: dice a dónde moverlo, y ahí calla.
  const partido = (hasta: number, desde: number) =>
    escribir(p, {
      'recortes.json': {
        version: 2,
        clips: { 'esc-01': { hasta }, 'esc-01-b': { fuente: 'esc-01', desde, hasta: 2.5 } },
        orden: ['esc-01', 'esc-01-b', 'esc-02', 'esc-03']
      }
    })
  partido(1.9, 1.9)
  const mueve =
    /el corte de esc-01 en [\d.]+ parte «\S+», que se queda sin subtítulo: acaba uno en ([\d.]+) y empieza el otro en ([\d.]+)/.exec(
      mide()
    )
  assert.ok(mueve, mide())
  partido(Number(mueve[1]), Number(mueve[2]))
  assert.doesNotMatch(mide(), /el corte de/)
  // Sin lo que se oyó al montar no transcribe nada: calla.
  rmSync(join(p, 'revision'), { recursive: true })
  assert.doesNotMatch(mide(), /Aviso|Oyendo/)
})

test('revisar.py mira el mundo, las escenas y los personajes, y deja en paz a una de antes', opciones, () => {
  const casa = join(raiz, 'frutinovela')
  const fila = '| 1 | sala | Ana | medio | mira | «hola» |\n'
  const cabeza = '| N | Lugar | Quién sale | Plano | Qué hacen | Qué dicen |\n| --- | --- | --- | --- | --- | --- |\n'
  escribir(casa, {
    'de-antes/guion.md': '# Una de antes\n',
    'personajes/ELENCO.md': 'Ana · piña · `the pineapple woman in the green dress`',
    'uno/elenco.json': { elenco: 'frutas', mundo: 'patio' },
    'dos/elenco.json': { elenco: 'frutas', mundo: 'patio' },
    'dos/guion.md': `# PRUEBA\n\n${cabeza}${[1, 2, 3, 4, 5, 6, 7].map((n) => fila.replace('1', `${n}`)).join('')}`,
    'dos/dialogos/esc-01.json': [{ quien: 'Ana', aspecto: 'the pineapple woman in the green dress, on the right' }],
    'tres/elenco.json': { elenco: 'frutas', mundo: 'lluvia' },
    'tres/guion.md': `# PRUEBA\n\n${cabeza}| 1 | sala | Ana | entero | mira | «hola» |\n`,
    'tres/dialogos/esc-01.txt': 'Hola, me llamo Ana',
    'dos/dialogos/esc-02.json': [{ quien: 'Ana', aspecto: 'the pineapple lady in green, on the left' }],
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`dos/dialogos/esc-0${n}.txt`, 'Una línea corta'])),
    'sigue/elenco.json': { elenco: 'frutas', mundo: 'patio', aspecto_fijo: true },
    'mal/elenco.json': { elenco: 'frutas', mundo: 'marte' }
  })
  const revisar = (n: string) => correr('revisar.py', '--en', join(casa, n))
  assert.deepEqual(revisar('de-antes'), { sale: 0, dice: '✓ Sin avisos: mundo, escenas, personajes y duración\n' })
  assert.match(revisar('sigue').dice, /^✓/)
  const { sale, dice } = revisar('dos')
  assert.equal(sale, 0)
  for (const aviso of [
    /ya lleva patio/,
    /con 1 lugar/,
    /mismo lugar y el mismo plano/,
    /de 2 maneras/,
    /duran casi lo mismo/,
    /ninguna escena va en primer plano/,
    /Ana está a la derecha en esc-01 y a la izquierda en esc-02/,
    /dan unos \d+ s/
  ])
    assert.match(dice, aviso)
  assert.match(revisar('tres').dice, /abre en plano abierto[\s\S]*empieza presentándose/)
  const mal = revisar('mal')
  assert.equal(mal.sale, 1)
  assert.match(mal.dice, /`mundo` es taller, patio/)
})
