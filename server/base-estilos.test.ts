import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { pythonDelSistema } from './medios.ts'

/*
 * Lo que `video-base` da a cualquier estilo (issue 710): los hechos contra su fuente (`hechos.py`), los tratamientos, el
 * aspecto y los videos vecinos (`variedad.py`), las dos versiones con sus capítulos (`capitulos.py`) y «Para monetizar» en
 * una llamada (`monetizar.comprobar`). Aquí las usa un estilo inventado, que no es ninguno de los de Hermit; «Historia real»
 * y «Datos animados» tienen sus tests. Sin voz, sin red y sin render.
 */

const SKILLS = join(import.meta.dirname, '..', 'skills')
const BASE = join(SKILLS, 'video-base', 'scripts')
const raiz = mkdtempSync(join(tmpdir(), 'hermit-base-estilos-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
const sinFfmpeg = ['ffmpeg', 'ffprobe'].some((p) => spawnSync(p, ['-version']).error)

function correr(programa: string, args: string[]) {
  const cabeza = `import json, sys\nfrom pathlib import Path\nsys.path.insert(0, ${JSON.stringify(BASE)})\n`
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', cabeza + programa, ...args], {
    encoding: 'utf8'
  })
  return { codigo: r.status, sale: r.stdout.replaceAll('\r\n', '\n'), falla: r.stderr.replaceAll('\r\n', '\n') }
}
/** Lo último que imprime el programa, que es JSON. */
function python(programa: string, ...args: unknown[]) {
  const r = correr(
    programa,
    args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
  )
  assert.equal(r.codigo, 0, r.falla)
  return JSON.parse(r.sale.trim().split('\n').at(-1) ?? 'null')
}

let cuantas = 0
/** Una carpeta de videos nueva, con estos archivos dentro. */
function carpeta(archivos: Record<string, string> = {}) {
  const casa = join(raiz, String(cuantas++))
  mkdirSync(casa)
  for (const [ruta, texto] of Object.entries(archivos)) {
    mkdirSync(dirname(join(casa, ruta)), { recursive: true })
    writeFileSync(join(casa, ruta), texto)
  }
  return casa
}

/* ---------- Los hechos ---------- */

const INVESTIGACION = `# El puente de Arenal (inventado)

## H1 · La apertura
- Dato: El puente abrió el 4 de mayo de 1931 y costó 2,500 millones de pesos.
- Fuente: Diario del Río, 5 may 1931 — https://diario.example/a
- Fuente: Archivo de Arenal — https://archivo.example/b

## H2 · La frase
- Cita: «Este puente no lo mueve nadie»
- Fuente: Diario del Río, 6 may 1931 — https://diario.example/c

## H3 · El desvío
- Dato: El contratista desvió 40 toneladas de acero.
- Viva: sí
- Estado: acusación
- Fuente: Diario del Río — https://diario.example/d
- Fuente: La Tarde — https://tarde.example/e

- Imagen: fuentes/puente.jpg — Archivo de Arenal, dominio público, https://archivo.example/foto
`
const GUION = 'El puente abrió en mayo de 1931. Según la fiscalía, faltaban 40 toneladas de acero. Nadie lo movió.'
const BIEN = [
  { que: 'portada', textos: ['El puente que nadie movió'] },
  { que: 'escena 1', palabra: 'El puente', textos: ['4 de mayo de 1931'], hecho: 'H1', pide: 2 },
  {
    que: 'escena 1, pie',
    palabra: 'El puente',
    textos: ['$2.500 millones'],
    hecho: 'H1',
    imagen: 'fuentes/puente.jpg'
  },
  { que: 'escena 2', palabra: 'Según la', textos: ['40 toneladas'], hecho: ['H3'], pide: 2 },
  { que: 'escena 3', palabra: 'Nadie', textos: ['«no lo mueve nadie»'], hecho: 'H2', imagen: 'commons:File:P.jpg' }
]
const REVISAR = `
import hechos
r = hechos.revisar(Path(sys.argv[1]), sys.argv[2], json.loads(sys.argv[3]), *json.loads(sys.argv[4]))
print(json.dumps({"errores": r.errores, "avisos": r.avisos, "hechos": list(r.hechos), "imagenes": list(r.imagenes)}))`
type Revision = { errores: string[]; avisos: string[]; hechos: string[]; imagenes: string[] }
const revisar = (casa: string, guion: string, pantalla: object[], ...exige: boolean[]): Revision =>
  python(REVISAR, casa, guion, pantalla, exige)

test('hechos: un estilo da su guion y sus textos, y lo que tiene su fuente pasa, también con finales de línea de Windows', () => {
  for (const texto of [INVESTIGACION, INVESTIGACION.replaceAll('\n', '\r\n'), `\ufeff${INVESTIGACION}`]) {
    const r = revisar(carpeta({ 'fuentes/investigacion.md': texto }), GUION, BIEN, true)
    assert.deepEqual([r.errores, r.avisos], [[], []])
    assert.deepEqual(r.hechos, ['H1', 'H2', 'H3'])
    assert.deepEqual(r.imagenes, ['fuentes/puente.jpg'])
  }
})

test('hechos: todo lo que falla sale de una vez, cada cosa con su nombre', () => {
  const casa = carpeta({ 'fuentes/investigacion.md': INVESTIGACION })
  const { errores } = revisar(
    casa,
    `${GUION} Pesaba 900 toneladas.`,
    [
      { que: 'cifra', textos: ['Costó 2,600 millones'], hecho: 'H1' },
      { que: 'fecha', textos: ['4 de junio de 1931'], hecho: 'H1' },
      { que: 'cita', textos: ['«No lo mueve ni el río»'], hecho: 'H2' },
      { que: 'titular', textos: [], citas: { 'el titular': 'Se cayó el puente' }, hecho: 'H2' },
      { que: 'medio', textos: [], nombres: { 'el medio «La Voz»': 'La Voz' }, hecho: 'H2' },
      { que: 'gráfica', textos: [], serie: [['1931', 7]], hecho: 'H1' },
      { que: 'dos fuentes', textos: ['Nadie lo mueve'], hecho: 'H2', pide: 2 },
      { que: 'sin hecho', textos: ['Abrió en 1931'] },
      { que: 'pide hecho', textos: ['El puente'], pide: 1 },
      { que: 'hecho raro', textos: ['El puente'], hecho: 'H9' },
      { que: 'acusación', palabra: 'Nadie', textos: ['40 toneladas'], hecho: 'H3' },
      { que: 'imagen', textos: [], imagen: ['fuentes/puente.jpg', 'fuentes/otra.jpg'] }
    ],
    true
  )
  const espera = [
    /^guion\.md dice.*«900»$/,
    /^cifra: no está en H1: «2,600 millones»$/,
    /^fecha: .*«jun» \(el mes\)$/,
    /^cita: .*la cita «No lo mueve ni el río»$/,
    /^titular: .*el titular, que es una cita/,
    /^medio: .*el medio «La Voz»$/,
    /^gráfica: .*«7» \(de la serie\)$/,
    /^dos fuentes: H2 tiene una sola fuente/,
    /^sin hecho: no dice de qué `hecho` sale: «1931»$/,
    /^pide hecho: falta `hecho`/,
    /^hecho raro: `hecho` «H9» no está en/,
    /^acusación: H3 es una acusación/,
    /^imagen: .*no dice de quién es fuentes\/otra\.jpg/
  ]
  assert.equal(errores.length, espera.length, errores.join('\n'))
  for (const [k, re] of espera.entries()) assert.match(errores[k], re)
})

test('hechos: de una persona viva se dice si está probado, con dos fuentes', () => {
  const con = (antes: string, despues: string) =>
    revisar(
      carpeta({ 'fuentes/investigacion.md': INVESTIGACION.replace(antes, despues) }),
      GUION,
      BIEN,
      true
    ).errores.join('\n')
  assert.match(con('- Estado: acusación\n', ''), /H3: habla de una persona viva: escribe su `- Estado:`/)
  assert.match(con('https://tarde.example/e', 'https://www.diario.example/e'), /escena 2: H3 tiene una sola fuente/)
})

test('hechos: un proyecto nuevo sin su investigación no se hace; uno de antes solo avisa', () => {
  const ficha = JSON.stringify({ name: 'estilo-inventado', dependencies: { remotion: '4' } })
  const MARCA = 'import hechos\nhechos.preparar(Path(sys.argv[1]))\nprint(hechos.los_pide(sys.argv[1]) and "true")'
  const nuevo = carpeta({ 'package.json': ficha })
  assert.equal(python(MARCA, nuevo), true)
  assert.deepEqual(JSON.parse(readFileSync(join(nuevo, 'package.json'), 'utf8')), {
    ...JSON.parse(ficha),
    hermit: { hechos: true }
  })
  assert.match(revisar(nuevo, GUION, BIEN).errores.join(), /^falta fuentes\/investigacion\.md/)
  mkdirSync(join(nuevo, 'fuentes'))
  writeFileSync(join(nuevo, 'fuentes', 'investigacion.md'), 'Notas sueltas.')
  assert.match(revisar(nuevo, GUION, BIEN).errores.join(), /no tiene hechos/)
  writeFileSync(join(nuevo, 'fuentes', 'investigacion.md'), INVESTIGACION)
  assert.deepEqual(revisar(nuevo, GUION, BIEN).errores, [])

  const mala = [{ que: 'escena 1', textos: ['En 1950'], hecho: 'H1' }]
  for (const [archivos, dice] of [
    [{}, /es de antes y no tiene/],
    [{ 'package.json': ficha }, /es de antes y no tiene/],
    [{ 'package.json': ficha, 'fuentes/investigacion.md': '# Notas\n\nLo que leí.' }, /no lleva sus hechos/],
    [
      { 'package.json': ficha, 'fuentes/investigacion.md': INVESTIGACION },
      /no para, pero algo no cuadra.*escena 1: .*«1950»»?$/
    ]
  ] as [Record<string, string>, RegExp][]) {
    const r = revisar(carpeta(archivos), GUION, mala)
    assert.deepEqual(r.errores, [])
    assert.equal(r.avisos.length, 1)
    assert.match(r.avisos[0], dice)
  }
  // Con muchos fallos, sigue siendo una línea; y sin ninguno, nada. Un estilo que siempre los pidió para igual.
  const viejo = carpeta({ 'fuentes/investigacion.md': INVESTIGACION })
  const { avisos } = revisar(viejo, `${GUION} Pesaba 900 toneladas.`, [...mala, ...mala, ...mala, ...mala])
  assert.equal(avisos.length, 1)
  assert.match(avisos[0], /5 cosas no cuadran con .*«900» · escena 1: .* · escena 1: .* \(y 2 más\)$/)
  assert.doesNotMatch(avisos[0], /\n/)
  assert.deepEqual(revisar(viejo, GUION, BIEN).avisos, [])
  assert.equal(revisar(viejo, GUION, mala, true).errores.length, 1)
  assert.match(revisar(carpeta({ 'package.json': ficha }), GUION, mala, true).errores.join(), /^falta fuentes/)
})

test('hechos: un video en inglés: sus cifras, fechas, citas y acusaciones', () => {
  const texto = `# The bridge

## H1 · The opening
- Dato: The bridge opened on May 4, 1931, cost $2,500.75 million and moved 6.75 billion tons, 40 percent of the total.
- Fuente: River Daily, 5 May 1931 — https://river.example/a
- Fuente: Arenal Archive — https://archive.example/b

## H2 · The line
- Cita: “Nobody moves this bridge, and they won’t”
- Fuente: River Daily — https://river.example/c

## H3 · The steel
- Dato: The contractor diverted 12,000 tons in January 1932.
- Estado: acusación
- Fuente: River Daily — https://river.example/d
- Fuente: The Evening — https://evening.example/e
`
  const casa = carpeta({ 'fuentes/investigacion.md': texto })
  const guion =
    'It opened on May 4th, 1931. According to prosecutors, 12,000 tons were missing. He may say 40 per cent.'
  const bien = [
    {
      que: 'a',
      palabra: 'It opened',
      textos: ['May 4, 1931', '$2,500.75 million', '6.75 billion', '40%'],
      hecho: 'H1'
    },
    {
      que: 'b',
      palabra: 'According',
      textos: ['12,000 tons', 'Jan. 1932'],
      hecho: 'H3',
      pide: 2
    },
    { que: 'c', textos: ['"Nobody moves this bridge"', "“they won't”"], hecho: 'H2' }
  ]
  assert.deepEqual(revisar(casa, guion, bien, true).errores, [])
  const malos = revisar(
    casa,
    guion,
    [
      { que: 'mes', textos: ['June 4, 1931'], hecho: 'H1' },
      { que: 'decimales', textos: ['2,500.70 million'], hecho: 'H1' },
      { que: 'escala', textos: ['6.75 million'], hecho: 'H1' },
      { que: 'cita', textos: ['“Nobody moved this bridge”'], hecho: 'H2' },
      { que: 'acusación', dicho: 'It opened on May 4th.', textos: ['12,000 tons'], hecho: 'H3' }
    ],
    true
  ).errores
  const espera = [
    /^mes: .*«jun» \(el mes\)$/,
    /«2,500\.70 millones»$/,
    /«6\.75 millones»$/,
    /la cita «Nobody moved/,
    /es una acusación/
  ]
  assert.equal(malos.length, espera.length, malos.join('\n'))
  for (const [k, re] of espera.entries()) assert.match(malos[k], re)
})

test('números: las cifras de un texto valen lo mismo en español y en inglés, con dígitos o con palabras', () => {
  const de = (texto: string, idioma: string) =>
    python(
      'from numeros import *\nprint(json.dumps([n["valor"] for n in numeros_de(sys.argv[1], sys.argv[2])]))',
      texto,
      idioma
    )
  assert.deepEqual(de('12,500 casas, 3.4 millones y ochenta y tres por ciento', 'es-419'), [12500, 3400000, 83])
  assert.deepEqual(
    de('12,500 homes, 3.4 million, 6.75 billion and twenty-one percent', 'en'),
    [12500, 3400000, 6750000000, 21]
  )
  // en español la coma también es de los decimales; con tres cifras detrás, de los miles
  assert.deepEqual(
    de('8,4 metros, 9,75 millones, 0,125 litros, $1,5, 12,500 casas y 2,500,000 pesos', 'es-419'),
    [8.4, 9750000, 0.125, 1.5, 12500, 2500000]
  )
  assert.deepEqual(de('en 2019, 2020 y 2021, unos 3, 4 o 5', 'es-419'), [2019, 2020, 2021, 3, 4, 5])
  assert.deepEqual(de('12,500 homes', 'en'), [12500])
})

test('medidas: con qué letra entra un texto en su hueco, y si no entra', () => {
  const de = (...args: unknown[]) =>
    python('from medidas import *\nprint(json.dumps(cabe(*json.loads(sys.argv[1]))))', args)
  assert.deepEqual(de('Un puente', 840, 68, 'archivo', 1), [68, ['Un puente'], true])
  const [tam, renglones, entra] = de('El puente que nadie movió en noventa años de historia', 840, 68, 'archivo', 2)
  assert.ok(tam < 68 && entra)
  assert.equal(renglones.length, 2)
  assert.equal(de('Un puente larguísimo', 100, 68, 'archivo', 1)[2], false)
})

/* ---------- Tratamientos, aspecto y vecinos ---------- */

test('medidas: la forma de una imagen se lee sin Pillow', { skip: sinFfmpeg && 'sin FFmpeg' }, () => {
  const casa = carpeta({ 'public/rota.png': 'esto no es una imagen' })
  const alta = join(casa, 'public', 'alta.png')
  const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=300x400', '-frames:v', '1', alta])
  assert.equal(r.status, 0, String(r.stderr))
  // Lo mismo con que Misterio y Crimen, Política y el top ponen cada foto en su marco.
  const formas = (skill: string, que: string) =>
    python(
      `sys.modules["PIL"] = None
sys.path.insert(0, sys.argv[1])
casa = Path(sys.argv[2])
${que}
print(json.dumps([de("alta.png"), de("rota.png"), de("no-esta.png")]))`,
      join(SKILLS, skill, 'components'),
      casa
    )
  const suya = 'from functools import partial\nimport'
  assert.deepEqual(formas('video-crimen', `${suya} expediente; de = partial(expediente.proporcion, casa)`), [
    0.75,
    4 / 3,
    4 / 3
  ])
  assert.deepEqual(formas('video-top', `${suya} puestos; de = partial(puestos.proporcion, casa)`), [0.75, 4 / 3, 4 / 3])
  assert.deepEqual(formas('video-politica', 'import analisis; de = analisis._proporcion(casa)'), [0.75, 0.77, 0.77])
})

test('subtítulos: sin Pillow las líneas se parten por el ancho de verdad de la letra', () => {
  // La de Misterio y Crimen, con sus cinco palabras: a ojo, «taller» parecía caber y la línea se salía de su ancho.
  const lineas = python(`sys.modules["PIL"] = None
import subtitulos
estilo = {"palabras": 5, "archivo": "CourierPrime-Bold.ttf", "tam_v": 0.054, "tam_h": 0.03}
palabras = [(i, i + 1, w) for i, w in enumerate("La policía encontró el taller cerrado".split())]
print(json.dumps([" ".join(p[2] for p in g) for g in subtitulos.grupos_de_lineas(palabras, estilo, 1080, 1920)]))`)
  assert.deepEqual(lineas, ['La policía encontró el', 'taller cerrado'])
})

test('variedad: pocos tratamientos distintos, o el mismo dos veces seguidas, no pasan', () => {
  const de = (lista: (string | null)[], minimo: number) =>
    python('import variedad\nprint(json.dumps(variedad.tratamientos(*json.loads(sys.argv[1]))))', [lista, minimo])
  assert.deepEqual(de(['foto', 'mapa', 'foto', 'cifra'], 3), [])
  // Uno que no se pudo leer no cuenta ni une a los de sus lados.
  assert.deepEqual(de(['foto', null, 'foto', 'mapa'], 2), [])
  const malos = de(['foto', 'foto', 'mapa', 'foto'], 3)
  assert.equal(malos.length, 2)
  assert.match(malos[0], /^momento 2: `foto` otra vez/)
  assert.match(malos[1], /^solo hay 2 tratamientos distintos \(foto, mapa\): este video lleva 3 o más$/)
})

test('variedad: el aspecto se elige entero, y con lo que el estilo tiene', () => {
  const de = (aspecto: unknown) =>
    python(
      'import variedad\nprint(json.dumps(variedad.aspecto_mal(json.loads(sys.argv[1]), {"letra": ("a", "b"), "color": ("x",)})))',
      aspecto === undefined ? null : aspecto
    )
  assert.deepEqual(de({ letra: 'a', color: 'x' }), [])
  assert.match(de(undefined)[0], /falta `aspecto`: \{"letra", "color"\}/)
  assert.match(de({ letra: 'z', color: 'x' })[0], /`letra` es a, b, no «z»/)
  assert.equal(de({ letra: 'a', trama: 'y' }).length, 2)
})

type Video = { aspecto: string; fijo?: boolean; formas: string[]; guion?: string; estilo?: string }
const AVISOS = `
import variedad
def huella(datos):
    return {"aspecto": datos["aspecto"], "orden": [e["forma"] for e in datos["escenas"]]}
print(json.dumps(variedad.avisos(Path(sys.argv[1]), "escenas.json", huella, {"aspecto": json.loads(sys.argv[2])})))`
/** Los avisos de `nuevo` junto a esos videos, del más viejo al más nuevo. */
function avisos(nuevo: Video, vecinos: Video[], aspectos = ['noche', 'papel', 'vivo'], extra = {}): string[] {
  const casa = carpeta(extra)
  for (const [k, v] of [...vecinos, nuevo].entries()) {
    const dir = join(casa, k < vecinos.length ? `video-${k + 1}` : 'nuevo')
    mkdirSync(dir)
    const datos = join(dir, 'escenas.json')
    writeFileSync(
      datos,
      JSON.stringify({ aspecto: v.aspecto, aspecto_fijo: v.fijo, escenas: v.formas.map((forma) => ({ forma })) })
    )
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: v.estilo ?? 'estilo-inventado' }))
    writeFileSync(
      join(dir, 'guion.md'),
      `# Título\r\n\r\n${v.guion ?? `Historia número ${k} de todas las que hay.`}\r\n`
    )
    utimesSync(datos, 1_700_000_000 + k * 60, 1_700_000_000 + k * 60)
  }
  return python(AVISOS, join(casa, 'nuevo'), aspectos)
}
const A = ['foto', 'mapa', 'cifra', 'frase', 'foto', 'mapa', 'cifra']
const B = ['cifra', 'frase', 'foto', 'cifra', 'mapa', 'frase', 'documento']

test('variedad: avisa si el video repite el aspecto de un vecino, y dice cuál está libre', () => {
  assert.deepEqual(avisos({ aspecto: 'noche', formas: A }, []), [])
  assert.deepEqual(avisos({ aspecto: 'noche', formas: A }, [{ aspecto: 'papel', formas: B }]), [])
  const [uno, ...mas] = avisos({ aspecto: 'noche', formas: A }, [{ aspecto: 'noche', formas: B }])
  assert.deepEqual(mas, [])
  assert.match(
    uno,
    /^aspecto: «video-1» ya lleva noche\. .*\(libres: papel, vivo\); si lo pidió el usuario .*`"aspecto_fijo": true`$/
  )
  // Usados todos: el que hace más que no sale.
  const usados = ['vivo', 'papel', 'noche', 'papel'].map((aspecto) => ({ aspecto, formas: B }))
  assert.match(avisos({ aspecto: 'noche', formas: A }, usados)[0], /el que hace más que no sale: vivo\);/)
  // El suyo nunca, aunque sea el que hace más que no sale entre los de al lado.
  const suyo = ['noche', 'vivo', 'papel'].map((aspecto) => ({ aspecto, formas: B }))
  assert.match(avisos({ aspecto: 'noche', formas: A }, suyo)[0], /el que hace más que no sale: vivo\);/)
  // Con un solo aspecto no hay otro que recomendar.
  const [solo] = avisos({ aspecto: 'noche', formas: A }, [{ aspecto: 'noche', formas: B }], ['noche'])
  assert.match(solo, /ya lleva noche\. Cámbialo; si lo pidió/)
})

test('variedad: solo cuentan los últimos seis, del mismo estilo y que se puedan leer', () => {
  const nuevo = { aspecto: 'noche', formas: A }
  const papeles = (n: number) => Array.from({ length: n }, () => ({ aspecto: 'papel', formas: B }))
  assert.equal(avisos(nuevo, [nuevo, ...papeles(5)]).length, 2)
  assert.deepEqual(avisos(nuevo, [nuevo, ...papeles(6)]), [])
  assert.deepEqual(avisos(nuevo, [{ ...nuevo, estilo: 'otro-estilo' }]), [])
  // Rotos, a medias, de una versión vieja del estilo sin lo que lee la huella, o copiados sin su package.json.
  const ficha = JSON.stringify({ name: 'estilo-inventado' })
  const rotos: Record<string, string> = {}
  for (const [k, datos] of [
    '',
    '{',
    '[]',
    'null',
    '{"aspecto": "noche"}',
    '{"aspecto": "noche", "escenas": 7}',
    '{"aspecto": "noche", "escenas": [{}]}',
    '{"aspecto": ["noche"], "escenas": [{"forma": {"a": 1}}, {"forma": [2]}, {"forma": 3}]}'
  ].entries())
    Object.assign(rotos, { [`roto-${k}/escenas.json`]: datos, [`roto-${k}/package.json`]: ficha })
  rotos['sin-ficha/escenas.json'] = JSON.stringify({ aspecto: 'noche', escenas: A.map((forma) => ({ forma })) })
  assert.deepEqual(avisos(nuevo, [], undefined, rotos), [])
  assert.match(avisos(nuevo, [nuevo], undefined, rotos)[0], /«video-1»/)
})

test('variedad: con cientos de videos al lado abre solo los últimos', () => {
  const casa = carpeta()
  for (let k = 0; k < 300; k++) {
    const dir = join(casa, `video-${k}`)
    mkdirSync(dir)
    writeFileSync(join(dir, 'escenas.json'), '{"aspecto": "noche", "escenas": []}')
    writeFileSync(join(dir, 'package.json'), '{"name": "estilo-inventado"}')
  }
  const leidos = python(
    `${AVISOS.replace('import variedad', 'import variedad\nleidos, lee = [], Path.read_text\nPath.read_text = lambda f, *a, **k: (leidos.append(f), lee(f, *a, **k))[1]')}\nprint(len(leidos))`,
    join(casa, 'video-0'),
    ['noche']
  )
  // Tres archivos por video: su ficha, sus datos y su guion.
  assert.ok(leidos <= 3 * 7, `abrió ${leidos}`)
})

test('variedad: si el aspecto es a propósito no lo dice, y del orden y del arranque sí avisa', () => {
  const nuevo = { aspecto: 'noche', formas: A }
  assert.deepEqual(avisos({ ...nuevo, fijo: true }, [{ aspecto: 'noche', formas: B }]), [])
  const [orden, ...mas] = avisos({ ...nuevo, fijo: true }, [nuevo])
  assert.match(orden, /^orden: /)
  assert.deepEqual(mas, [])
  // Lo dice cada video: que el vecino lo lleve a propósito no perdona al nuevo.
  assert.match(avisos(nuevo, [{ aspecto: 'noche', formas: B, fijo: true }])[0], /^aspecto: /)
})

test('variedad: avisa si repite el orden de los tratamientos o el arranque de un vecino', () => {
  const nuevo = { aspecto: 'noche', formas: A, guion: '¿Quién construyó este puente? Nadie lo sabe.' }
  const vecino = (formas: string[], guion?: string) => [{ aspecto: 'papel', formas, guion }]
  assert.match(avisos(nuevo, vecino(A)).join(), /^orden: .*casi en el mismo orden que en «video-1»/)
  assert.match(avisos(nuevo, vecino([...A, 'documento'])).join(), /^orden: /)
  const abre = [...A.slice(0, 3), 'documento', 'clip', 'documento', 'clip']
  assert.match(avisos(nuevo, vecino(abre)).join(), /^arranque: abre con lo mismo que «video-1» \(foto, mapa, cifra\)/)
  assert.match(
    avisos(nuevo, vecino(B, '¡Quién construyó ESTE puente, y cuándo!')).join(),
    /^arranque: el guion empieza con las mismas palabras que «video-1»/
  )
  assert.deepEqual(avisos(nuevo, vecino(B, '¿Quién construyó la torre?')), [])
})

test('variedad: con varios ejes propone aspectos distintos entre sí', () => {
  const r = python(
    'import variedad\nprint(json.dumps(variedad.libres({"letra": "abc", "color": "xyz"}, [("a", "x"), ("b", "x")])))'
  ) as string[][]
  assert.equal(r.length, 3)
  assert.equal(new Set(r.map(([letra]) => letra)).size, 3)
  assert.deepEqual(r[0][0], 'c')
  for (const a of r) assert.ok(!['ax', 'bx'].includes(a.join('')))
})

/* ---------- La versión larga y sus capítulos ---------- */

test('capitulos: capitulos.txt va como lo pide YouTube, y dice lo que no le valdría', () => {
  const casa = carpeta()
  const escribir = (entradas: [number, string][], total: number): string[] =>
    python(
      'import capitulos\nprint(json.dumps(capitulos.escribir(Path(sys.argv[1]), json.loads(sys.argv[2]), "El puente", json.loads(sys.argv[3]))))',
      casa,
      entradas,
      total
    )
  const lista = () => readFileSync(join(casa, 'capitulos.txt'), 'utf8')
  const bien: [number, string][] = [
    [42.9, 'El  origen'],
    [130, 'La caída'],
    [3725.9, 'Hoy']
  ]
  assert.deepEqual(escribir(bien, 3800), [])
  assert.equal(lista(), '0:00 El puente\n0:42 El origen\n2:10 La caída\n1:02:05 Hoy\n')
  // Si un capítulo abre el video, el 0:00 es suyo.
  escribir([[0, 'La noche'], ...bien], 3800)
  assert.match(lista(), /^0:00 La noche\n0:42 /)
  assert.match(escribir([[60, 'Uno']], 200).join(), /hay 2 con el arranque y YouTube pide 3/)
  assert.match(
    escribir(
      [
        [6, 'Uno'],
        [90, 'Dos']
      ],
      95
    ).join('\n'),
    /«El puente» dura 6 s.*\n.*«Dos» dura 5 s/
  )
  // La corta no los lleva: se va el de antes.
  assert.deepEqual(escribir([], 80), [])
  assert.ok(!existsSync(join(casa, 'capitulos.txt')))
})

test('capitulos: cuánto dura cada versión, cuántas palabras pide y lo que dura cada capítulo', () => {
  const r = python(`
from capitulos import *
print(json.dumps([version_de({}, "horizontal"), version_de({}, "vertical"), version_de({"version": "larga"}, "vertical"),
                  rango({}, "corta"), rango({}, "larga"), [round(x) for x in rango({"dura": 200}, "larga")], palabras(rango({}, "larga")),
                  guion_mal(1500, DURA["larga"]), guion_mal(600, DURA["larga"]), voz_mal(600, DURA["larga"]), voz_mal(300, DURA["larga"]),
                  capitulos_mal([20, 110], 200), capitulos_mal([20, 60], 300)]))`)
  assert.deepEqual(r.slice(0, 7), ['larga', 'corta', 'larga', [65, 90], [480, 720], [170, 230], [1296, 1944]])
  assert.deepEqual([r[7], r[9], r[11]], [[], [], []])
  assert.match(r[8][0], /600 palabras son unos 222 s y el video va de 480 a 720 s \(de 1296 a 1944 palabras\)/)
  assert.match(r[10][0], /la voz dura 300 s y el video va de 480 a 720 s/)
  assert.deepEqual(
    r[12].map((x: string) => x.slice(0, 16)),
    ['capítulo 1: 40 s', 'capítulo 2: 240 ']
  )
})

test('capitulos: un estilo da sus propias medidas', () => {
  const r = python(`
from capitulos import *
mias = {**DURA, "larga": (300, 600)}
print(json.dumps([rango({}, "larga", mias), rango({"dura": 200}, "larga", mias)[0], rango({}, "corta", mias),
                  capitulos_mal([20, 65], 110), capitulos_mal([20, 65], 110, cada=(45, 90)), capitulos_mal([20, 50], 110, cada=(45, 90)),
                  guion_mal(900, rango({}, "larga", mias)), DURA["larga"]]))`)
  assert.deepEqual([r[0], r[1], r[2], r[4], r[6], r[7]], [[300, 600], 170, [65, 90], [], [], [480, 720]])
  assert.equal(r[3].length, 2)
  assert.match(r[5].join(), /^capítulo 1: 30 s \(estimados\); cada uno va de 45 a 90 s$/)
})

/* ---------- Para monetizar ---------- */

test('monetizar: un hacer.py lo comprueba con una llamada, antes de renderizar y con el video hecho', {
  skip: sinFfmpeg ? 'sin ffmpeg' : false
}, () => {
  const casa = carpeta({ 'guion.md': `# Título\r\n\r\n${'palabra '.repeat(150)}\r\n` })
  const comprobar = (datos: object, mas = '') =>
    correr(
      `import monetizar\nmonetizar.comprobar(Path(sys.argv[1]), json.loads(sys.argv[2]), True${mas})\nprint("sigue")`,
      [casa, JSON.stringify(datos)]
    )
  const sonido = (ruta: string, s: number) => {
    mkdirSync(dirname(join(casa, ruta)), { recursive: true })
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=r=8000:d=${s}`, join(casa, ruta)])
    assert.equal(r.status, 0)
  }
  const si = { monetizar: true }
  // Sin voz, avisa por el guion y sigue; sin `monetizar`, nada.
  assert.match(comprobar(si).sale, /^· Aviso: el guion narra 150 palabras.*\nsigue\n$/)
  assert.equal(comprobar({}).sale, 'sigue\n')
  assert.match(comprobar({ monetizar: 'sí' }).falla, /`monetizar` es true/)
  // Con ella, manda lo que mide, con el respiro del estilo y el cuadro de la portada.
  sonido('fuentes/voz/voz.wav', 64.5)
  assert.match(comprobar(si).falla, /^✗ Con esta voz, el video dura 64\.53 s/)
  assert.equal(comprobar(si, ', respiro=0.8').sale, 'sigue\n')
  // Al final, el video.
  sonido('out/video.wav', 91)
  const final = ', video=Path(sys.argv[1]) / "out" / "video.wav"'
  assert.match(comprobar(si, final).falla, /^✗ El video dura 91\.00 s .*sobran 1\.00 s/)
  assert.equal(comprobar({}, final).sale, 'sigue\n')
})

/* ---------- Los dos estilos que ya la usan ---------- */

test('datos animados: avisa del aspecto de un video vecino, y no para', () => {
  const casa = carpeta()
  for (const v of ['datos-uno', 'datos-dos'])
    cpSync(join(import.meta.dirname, 'datos-animados', 'frutas'), join(casa, v), { recursive: true })
  const r = spawnSync(
    pythonDelSistema(),
    [
      '-B',
      '-X',
      'utf8',
      join(SKILLS, 'datos-animados', 'scripts', 'hacer.py'),
      '--en',
      join(casa, 'datos-dos'),
      '--revisa'
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /· Aviso: aspecto: «datos-uno» ya lleva .*libres: /)
})

test('la investigación, los vecinos y los capítulos viven solo en la base', () => {
  assert.ok(!existsSync(join(SKILLS, 'historia-real', 'scripts', 'hechos.py')))
  for (const [archivo, no] of [
    ['historia-real/scripts/revisar.py', /def (_fuentes|_oracion|_dura_capitulo|rango|version_de)\(/],
    ['historia-real/components/aspecto.py', /def (repetido|errores)\(/],
    ['datos-animados/scripts/hacer.py', /def para_monetizar\(/],
    ['mapas-animados/components/montaje.py', /def (leer_guion|donde_entra|capitulos|numeros_de|errores_de)\(/],
    ['por-dentro/components/montaje.py', /def (leer_guion|donde_entra|capitulos|numeros_de|errores_de)\(/],
    ['mapas-animados/components/letras.py', /def (mide|parte)\(/],
    ['por-dentro/components/letras.py', /def (mide|parte)\(/],
    ['mapas-animados/scripts/hacer.py', /def (la_voz|corregir|sonar|portada|limpiar)\(/],
    ['por-dentro/scripts/hacer.py', /def (la_voz|corregir|sonar|portada)\(/]
  ] as const)
    assert.doesNotMatch(readFileSync(join(SKILLS, archivo), 'utf8'), no)
})

test('los efectos: el del estilo manda, los comunes salen de la base y los de después del final no suenan', () => {
  const { sale } = correr(
    `import narracion
van = narracion.efectos([(0.5, "click_1", 0.1), (1, "latido_1", 0.2), (9, "tick_1", 0.3)], 5, Path(sys.argv[1]))
print([(t, "/".join(a.parts[-4:-1]), a.name, a.exists(), g) for t, a, g in van])`,
    [join(SKILLS, 'por-dentro', 'sfx')]
  )
  assert.match(sale, /\(0\.5, 'video-base\/assets\/sfx', 'click_1\.wav', True, 0\.1\)/)
  assert.match(sale, /\(1, '[^']*por-dentro\/sfx', 'latido_1\.wav', True, 0\.2\)/)
  assert.doesNotMatch(sale, /tick_1/)
})

test('cada sonido que nombran los dos estilos que los toman de la base está en alguna de las dos carpetas', () => {
  for (const estilo of ['mapas-animados', 'por-dentro']) {
    const codigo = readFileSync(join(SKILLS, estilo, 'components', 'director.py'), 'utf8')
    const nombres = new Set([...codigo.matchAll(/"([a-z]+_[12])"/g)].map((m) => m[1]))
    assert.ok(nombres.size > 5)
    for (const n of nombres)
      assert.ok(
        [join(SKILLS, estilo, 'sfx'), join(SKILLS, 'video-base', 'assets', 'sfx')].some((d) =>
          existsSync(join(d, `${n}.wav`))
        ),
        `${estilo}: ${n}`
      )
  }
})
