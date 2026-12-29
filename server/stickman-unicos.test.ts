import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { build } from 'esbuild'
import { pythonDelSistema } from './medios.ts'

/*
 * El estilo «Stickman» con más lugares, aspectos y melodías, y en horizontal (issue 720): lo que `plan.py` para, cómo nace un
 * proyecto, que las melodías no se repiten y que los letreros se cambian desde el Editor. Las tres historias de
 * `pruebas-stickman/` son inventadas; no se genera voz, no se dibuja nada y no se descarga nada.
 */

const RAIZ = join(import.meta.dirname, '..')
const SKILLS = join(RAIZ, 'skills')
const SKILL = join(SKILLS, 'video-stickman')
const PLANTILLA = join(SKILL, 'plantilla')
const PONER = join(import.meta.dirname, 'pruebas-stickman', 'poner.py')
const casa = mkdtempSync(join(tmpdir(), 'hermit-stickman-unicos-'))
after(() => rmSync(casa, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
let hechos = 0

function python(args: string[], cwd = casa) {
  const r = spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', ...args], { cwd, encoding: 'utf8', maxBuffer: 1 << 26 })
  return { ok: r.status === 0, dice: (r.stdout + r.stderr).replaceAll('\r\n', '\n') }
}
const programa = (codigo: string, ...args: string[]) => {
  const cabeza = `import json, sys\nsys.path[:0] = ${JSON.stringify([join(PLANTILLA, 'tools'), join(SKILL, 'scripts'), join(SKILLS, 'video-base', 'scripts')])}\n`
  const r = python(['-c', cabeza + codigo, ...args])
  assert.ok(r.ok, r.dice)
  return JSON.parse(r.dice.trim().split('\n').at(-1) ?? 'null')
}

type Formato = 'vertical' | 'horizontal'
/** Un proyecto de `nuevo.py` de verdad, sin instalar sus módulos: el esbuild y el React son los del repo. */
function nuevo(formato: Formato = 'vertical', carpeta = join(casa, `solo-${hechos++}`)) {
  const dir = join(carpeta, `video-${hechos++}`)
  mkdirSync(carpeta, { recursive: true })
  const r = python([
    '-c',
    `import runpy, sys
sys.path.insert(0, ${JSON.stringify(join(SKILLS, 'video-base', 'scripts'))})
import espacio, hermit
espacio.enlazar_modulos = lambda *a, **k: None
hermit.calentar_vectores = lambda *a, **k: None
sys.argv = ["nuevo.py", *sys.argv[1:]]
runpy.run_path(${JSON.stringify(join(SKILL, 'scripts', 'nuevo.py'))}, run_name="__main__")`,
    dir,
    '--formato',
    formato
  ])
  assert.ok(r.ok, r.dice)
  const pide = createRequire(import.meta.url)
  for (const [paquete, archivo, que] of [
    ['esbuild', 'index.js', 'esbuild'],
    ['react', 'index.js', 'react'],
    ['react', 'jsx-runtime.js', 'react/jsx-runtime']
  ]) {
    const sitio = join(dir, 'node_modules', paquete)
    mkdirSync(sitio, { recursive: true })
    writeFileSync(join(sitio, 'package.json'), '{"type":"commonjs"}')
    writeFileSync(join(sitio, archivo), `module.exports = require(${JSON.stringify(pide.resolve(que))})`)
  }
  return dir
}
/** Una de las tres historias inventadas, puesta en un proyecto recién creado. */
function historia(cual: 'maestra' | 'sopa' | 'mascotas', formato: Formato = 'vertical', carpeta?: string) {
  const dir = nuevo(formato, carpeta)
  const r = python([PONER, cual, dir])
  assert.ok(r.ok, r.dice)
  return dir
}
const cambia = (dir: string, archivo: string, ...pares: [string | RegExp, string][]) => {
  let texto = readFileSync(join(dir, archivo), 'utf8')
  for (const [de, a] of pares) {
    const otro = texto.replace(de, a)
    assert.notEqual(otro, texto, `${archivo}: no está «${de}»`)
    texto = otro
  }
  writeFileSync(join(dir, archivo), texto)
}
const plan = (dir: string, ...args: string[]) => python([join(SKILL, 'scripts', 'plan.py'), ...args], dir)
const json = (...ruta: string[]) => JSON.parse(readFileSync(join(...ruta), 'utf8'))
/** Un módulo de la plantilla, tal como lo lee el render. */
async function modulo(dir: string, archivo: string, alias: Record<string, string> = {}) {
  const r = await build({
    entryPoints: [join(dir, 'src', archivo)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    nodePaths: [join(RAIZ, 'node_modules')],
    logLevel: 'silent',
    alias,
    plugins: [
      {
        name: 'sin-remotion',
        setup(b) {
          b.onResolve({ filter: /^(remotion|@remotion\/.*|@react-three\/.*|three\/examples\/.*)$/ }, () => ({
            path: 'remotion',
            namespace: 'falso'
          }))
          b.onLoad({ filter: /.*/, namespace: 'falso' }, () => ({
            contents: 'module.exports = { mergeGeometries: (partes) => partes[0] }'
          }))
        }
      }
    ]
  })
  const salida = join(casa, `modulo-${hechos++}.cjs`)
  writeFileSync(salida, r.outputFiles[0].contents)
  return createRequire(import.meta.url)(salida)
}

test('las tres historias pasan el plan en los dos formatos, y cada una se declara en su cuadro', () => {
  for (const cual of ['maestra', 'sopa', 'mascotas'] as const)
    for (const [formato, ancho, alto] of [
      ['vertical', 1080, 1920],
      ['horizontal', 1920, 1080]
    ] as const) {
      const dir = historia(cual, formato)
      const r = plan(dir)
      assert.ok(r.ok, `${cual} ${formato}: ${r.dice}`)
      const p = json(dir, 'plan.json')
      assert.equal(p.formato, formato)
      assert.ok(p.lugares.length >= (cual === 'maestra' ? 3 : 2))
      if (cual === 'maestra') assert.ok(p.dura >= 65 && p.dura <= 90, `dura ${p.dura}`)
      assert.ok(python([join(SKILL, 'scripts', 'declarar.py')], dir).ok)
      const e = json(dir, 'src', 'edicion.json')
      assert.deepEqual([e.ancho, e.alto], [ancho, alto])
      // Apaisado, los subtítulos van más abajo que en vertical y por encima de la barra del reproductor.
      const y = e.estiloSubtitulos.posicionY
      assert.ok(formato === 'vertical' ? y > 0.65 && y < 0.75 : y > 0.75 && y < 0.9, `subtítulos en ${y}`)
    }
})

test('un plano repetido para el video y dice cuál repite; volver con otro ángulo vale', () => {
  const dir = historia('sopa')
  const deLaDoctora = 'sujeto: "doctora", tipo: "medio", angulo: "dcha"'
  cambia(dir, 'src/ficha.ts', [
    /\{ t: cuando\("escribe una"\), sala: "hospital", sujeto: "receta".*/,
    `{ t: cuando("escribe una"), sala: "hospital", ${deLaDoctora} },`
  ])
  const r = plan(dir)
  assert.equal(r.ok, false)
  assert.match(r.dice, /el plano 11 \(.*doctora, medio dcha\) repite el plano 10 .*: cambia su `angulo` o su `tipo`/)
  cambia(dir, 'src/ficha.ts', [
    `cuando("escribe una"), sala: "hospital", ${deLaDoctora}`,
    `cuando("escribe una"), sala: "hospital", ${deLaDoctora.replace('dcha', 'izq')}`
  ])
  assert.ok(plan(dir).ok)
})

test('una pareja en el cuadro es otro plano que uno solo, y es la misma se diga en el orden que se diga', () => {
  const dir = historia('mascotas')
  assert.ok(plan(dir).ok)
  cambia(dir, 'src/ficha.ts', [
    /\{ t: cuando\("Solo el perro"\), sala.*/,
    '{ t: cuando("Solo el perro"), sala: "avenida", sujeto: "nube", con: "perro", tipo: "medio", angulo: "perfilIzq" },'
  ])
  const r = plan(dir)
  assert.equal(r.ok, false)
  assert.match(r.dice, /nube con perro, medio perfilIzq\) repite .*perro con nube, medio perfilIzq/)
})

test('para lo que dura, hay un mínimo de lugares y de planos', () => {
  const dir = historia('sopa')
  const ficha = readFileSync(join(dir, 'src', 'ficha.ts'), 'utf8')
  const planos = ficha.split('  planos: [\n')[1].split('  ],')[0]
  const deLaCocina = planos.split('\n').filter((l) => l.includes('"cocina"'))
  writeFileSync(
    join(dir, 'src', 'ficha.ts'),
    ficha.replace(planos, `${deLaCocina.join('\n').replace(/t: [^,]*(, sala)/, 't: 0$1')}\n`)
  )
  const { ok, dice } = plan(dir)
  assert.equal(ok, false)
  assert.match(dice, /pasa en 1 lugar y dura 3\d\.\d s: lleva 2 o más/)
  assert.match(dice, /tiene 9 planos y dura 3\d\.\d s: lleva 12 o más/)
  assert.match(dice, /se queda \d+\.\d s: 5\.0 s como mucho/)
})

test('los hechos: una cifra sin fuente y una acusación suelta paran; la ficción se dice en la descripción', () => {
  const dir = historia('maestra')
  cambia(dir, 'guion.md', ['900 vecinos', '950 vecinos'])
  assert.match(plan(dir).dice, /✗[\s\S]*950/)
  cambia(dir, 'guion.md', ['950 vecinos', '900 vecinos'])
  cambia(dir, 'src/ficha.ts', [', hecho: "H2"', ''])
  assert.match(plan(dir).dice, /H2 es una acusación y ningún plano dice que la cuenta/)
  // Una cifra con palabras se le escapa a la comprobación: se avisa.
  cambia(dir, 'guion.md', ['900 vecinos', 'novecientos vecinos'])
  assert.match(plan(dir).dice, /Aviso: el guion lleva cifras con palabras \(novecientos\)/)

  const cuento = historia('sopa')
  rmSync(join(cuento, 'descripcion.md'))
  assert.match(plan(cuento).dice, /`ficcion: true` y la descripción no lo cuenta/)
})

test('`monetizar: true` para solo un video que no dura de 65 a 90 s', () => {
  const dir = historia('sopa')
  cambia(dir, 'src/ficha.ts', ['  ficcion: true,', '  ficcion: true,\n  monetizar: true,'])
  const r = plan(dir)
  assert.equal(r.ok, false)
  assert.match(r.dice, /65/)
})

test('dos videos de la misma carpeta con el mismo aspecto y la misma melodía se avisan; el mismo en el otro formato, no', () => {
  const junto = join(casa, 'vecinos')
  const uno = historia('sopa', 'vertical', junto)
  assert.doesNotMatch(plan(uno).dice, /Aviso: (aspecto|orden)/)
  assert.doesNotMatch(plan(historia('sopa', 'horizontal', junto)).dice, /Aviso: (aspecto|orden)/)
  const otro = historia('maestra', 'vertical', junto)
  assert.doesNotMatch(plan(otro).dice, /Aviso: aspecto/)
  cambia(otro, 'src/ficha.ts', ['aspecto: "tinta"', 'aspecto: "comic"'], ['musica: "intriga"', 'musica: "travesura"'])
  assert.match(plan(otro).dice, /Aviso: aspecto: .*comic con musica travesura/)
})

test('un proyecto de antes no para ni cambia: solo se avisa', () => {
  const dir = historia('maestra')
  const paquete = json(dir, 'package.json')
  delete paquete.hermit
  writeFileSync(join(dir, 'package.json'), JSON.stringify(paquete))
  cambia(dir, 'src/ficha.ts', ['  aspecto: "tinta",\n', ''], ['  musica: "intriga",\n', ''])
  const r = plan(dir, '--render')
  assert.ok(r.ok, r.dice)
  assert.match(r.dice, /Aviso: falta `aspecto`/)
  assert.equal(existsSync(join(dir, 'plan.json')), false)
})

test('sin las piezas nuevas, la declaración es la de antes: ni curva de música ni tarjetas', () => {
  const dir = historia('sopa')
  // `mundo.tsx` y `Video.tsx` de antes no exportan esto: el Editor recibe lo mismo que recibía.
  cambia(dir, 'src/mundo.tsx', [/^export const CAPAS = /m, 'const CAPAS_ = '])
  cambia(dir, 'src/Video.tsx', ['import { CAPAS, Entorno', 'const CAPAS: never[] = [];\nimport { Entorno'])
  for (const a of ['Video.tsx'])
    cambia(dir, `src/${a}`, [
      /import \{[^}]*\} from "\.\/musica";/,
      'const gananciaMusica = (_t: number, _f: number) => 1, VOLUMEN_MUSICA = 0.16;'
    ])
  rmSync(join(dir, 'src', 'musica.ts'))
  const r = python([join(SKILL, 'scripts', 'declarar.py')], dir)
  assert.ok(r.ok, r.dice)
  const e = json(dir, 'src', 'edicion.json')
  assert.equal(e.sonido.musica.volumen, 0.16)
  assert.equal('ganancia' in e.sonido.musica, false)
  assert.equal('clips' in e, false)
})

test('hay ocho lugares nuevos, cada uno con su luz y sus puntos de cámara, y todos están en la guía', async () => {
  const { DATOS } = await modulo(PLANTILLA, 'catalogo/lugares.ts')
  const motor = readFileSync(join(PLANTILLA, 'src', 'motor.tsx'), 'utf8')
  const guia = readFileSync(join(SKILL, 'LUGARES.md'), 'utf8')
  const nuevos = ['avenida', 'juzgado', 'hospital', 'cocina', 'escuela', 'despacho', 'tienda', 'carretera']
  const dibujos = new Map(
    [...motor.matchAll(/^ {2}(\w+): \{\n {4}pieza: (\w+),\n {4}amb: (.*),$/gm)].map((m) => [m[1], m.slice(2)])
  )
  assert.deepEqual([...dibujos.keys()].sort(), Object.keys(DATOS).sort())
  for (const n of [...nuevos, 'casaVigilante']) assert.ok(Object.keys(DATOS[n].puntos).length >= 6, n)
  // Ninguno repite el dibujo ni la luz de otro: `casaVigilante` era el dormitorio.
  assert.equal(new Set([...dibujos.values()].map((d) => d[0])).size, dibujos.size)
  assert.equal(new Set([...dibujos.values()].map((d) => d[1])).size, dibujos.size)
  assert.equal(new Set(Object.values(DATOS as Record<string, { sala: string }>).map((d) => d.sala)).size, dibujos.size)
  for (const [n, d] of Object.entries(DATOS as Record<string, { puntos: object; rotulos: object }>)) {
    const fila = guia.split('\n').find((l) => l.startsWith(`| \`${n}\` |`))
    assert.ok(fila, `${n} no está en LUGARES.md`)
    for (const id of [...Object.keys(d.puntos), ...Object.keys(d.rotulos)])
      assert.ok(fila.includes(`\`${id}\``), `${n}: falta ${id}`)
  }
  const cosas = readFileSync(join(PLANTILLA, 'src', 'catalogo', 'cosas.tsx'), 'utf8')
  for (const [, cosa] of cosas.matchAll(/^ {2}(\w+): \{ tam:/gm))
    assert.ok(guia.includes(`\`${cosa}\``), `falta la cosa ${cosa}`)
})

test('la guía cuenta los aspectos y las melodías que hay, y ninguno más', async () => {
  const { ASPECTOS } = await modulo(PLANTILLA, 'aspectos.ts')
  const guia = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
  const tabla = guia.split('| `aspecto` |')[1].split('\n\n')[0]
  assert.deepEqual([...tabla.matchAll(/^ *\| `(\w+)` \|/gm)].map((m) => m[1]).sort(), Object.keys(ASPECTOS).sort())
  assert.ok(Object.keys(ASPECTOS).length >= 4)
  // Cada uno con su línea y su letra.
  const datos = Object.values(ASPECTOS as Record<string, { tinta: number[]; subtitulos: { fuente: string } }>)
  assert.equal(new Set(datos.map((a) => a.subtitulos.fuente)).size, datos.length)
  assert.equal(new Set(datos.map((a) => String(a.tinta))).size, datos.length)
  const melodias = programa('from melodias import MELODIAS\nprint(json.dumps(list(MELODIAS)))')
  assert.ok(melodias.length >= 3)
  for (const m of [...melodias, 'marimba']) assert.ok(guia.includes(`\`${m}\` (`), `la guía no dice para qué es «${m}»`)
})

test('ninguna melodía repite un tramo en 90 s, y todas cierran donde se calla la voz', () => {
  const r = programa(`
from melodias import MELODIAS, compases
fuera = {}
for n in MELODIAS:
    c = [json.dumps([x["melodia"], x["acorde"], x["voz"], x["base"]]) for x in compases(n, 90)]
    solo = [json.dumps(x["melodia"]) for x in compases(n, 90)]
    ventanas = lambda l, k: [tuple(l[i:i + k]) for i in range(len(l) - k + 1)]
    fuera[n] = [len(v) - len(set(v)) for v in (ventanas(c, 1), ventanas(c, 4), ventanas(solo, 4))]
print(json.dumps(fuera))`)
  for (const [n, repetidos] of Object.entries(r)) assert.deepEqual(repetidos, [0, 0, 0], n)
})

test('los subtítulos se leen en un teléfono: contraste de sobra en cada aspecto, también lo que aún no se dice', async () => {
  const { ASPECTOS } = await modulo(PLANTILLA, 'aspectos.ts')
  const luz = (hex: string) => {
    assert.match(hex, /^#[0-9a-f]{6}$/i, `un color translúcido no asegura su contraste: ${hex}`)
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  for (const [nombre, { subtitulos: s }] of Object.entries(
    ASPECTOS as Record<string, { subtitulos: Record<string, string> & { tam: number } }>
  )) {
    for (const cual of ['activa', 'resto', 'inactiva']) {
      const [claro, oscuro] = [luz(s[cual]), luz(s.borde)].sort((a, b) => b - a)
      const razon = (claro + 0.05) / (oscuro + 0.05)
      assert.ok(razon >= 4.5, `${nombre}, ${cual}: ${razon.toFixed(1)}:1`)
    }
    assert.ok(s.sombra.includes(s.borde), `${nombre}: el borde no es el que se mide`)
    assert.ok(s.tam >= 88, `${nombre}: ${s.tam} px`)
  }
})

test('el revisor caza la cabeza que parte el borde, y más la de quien nombra la frase', async () => {
  const { caraCortada, nombrados } = await modulo(PLANTILLA, 'cortadas.ts')
  const actores = [
    { id: 'tenderoTienda' },
    { id: 'elena' },
    { id: 'nino3' },
    { id: 'medica', nombre: 'la doctora Ruiz' }
  ]
  const voz = [
    ['El', 1, 1.1],
    ['tendero', 1.2, 1.5],
    ['señala', 1.6, 2],
    ['Elena:', 2.5, 3],
    ['12', 3.5, 4],
    ['niños.', 4, 4.3],
    ['Doctora', 5, 5.4]
  ]
  assert.deepEqual(nombrados(actores, voz, 1, 2.4), ['tenderoTienda'])
  assert.deepEqual(nombrados(actores, voz, 2.5, 3.4), ['elena'])
  assert.deepEqual(nombrados(actores, voz, 3.5, 4.9), [], '«12 niños» es la clase, no uno')
  assert.deepEqual(nombrados(actores, voz, 5, 6), ['medica'])
  const cabeza = { x: 0, y: 0.4, rx: 0.3, ry: 0.2, nombrada: false, deFrente: true, sostiene: false }
  assert.equal(caraCortada(cabeza), null)
  // El caso que se escapó: el tendero nombrado y señalando, con la frente fuera del cuadro.
  assert.equal(caraCortada({ ...cabeza, y: 0.95, nombrada: true }), 'arriba')
  assert.equal(caraCortada({ ...cabeza, y: 1.1, nombrada: true, deFrente: false }), 'arriba')
  assert.equal(caraCortada({ ...cabeza, x: -0.9 }), 'un lado')
  // Rozar el borde, estar fuera o pasar de espaldas sin que nadie lo nombre no es un corte.
  assert.equal(caraCortada({ ...cabeza, y: 0.82 }), null)
  assert.equal(caraCortada({ ...cabeza, y: 1.19, nombrada: true }), null)
  assert.equal(caraCortada({ ...cabeza, y: 0.95, deFrente: false }), null)
  assert.equal(caraCortada({ ...cabeza, x: -0.95, rx: 0.1, ry: 0.07 }), null, 'gente del fondo')
  // Lo que lleva en las manos, en detalle: la cara puede quedar fuera, pero no solo la frente.
  assert.equal(caraCortada({ ...cabeza, y: 1.1, sostiene: true }), null)
  assert.equal(caraCortada({ ...cabeza, y: 0.95, sostiene: true }), 'arriba')
})

test('en el aula hay 12 pupitres sin pisarse, cada uno con su asiento detrás', async () => {
  const { PUPITRES } = await modulo(PLANTILLA, 'catalogo/aula.ts')
  assert.equal(PUPITRES.length, 12)
  for (const [i, a] of PUPITRES.entries()) {
    assert.ok(a.asiento[2] > a.tablero[2] && a.asiento[0] === a.tablero[0])
    for (const b of PUPITRES.slice(i + 1))
      assert.ok(Math.abs(a.tablero[0] - b.tablero[0]) > 1.2 || Math.abs(a.tablero[2] - b.tablero[2]) > 1.2)
  }
})

test('un letrero se cambia desde el Editor, y un cambio sobre otra versión del video no se aplica', async () => {
  const dir = historia('sopa')
  assert.ok(python([join(SKILL, 'scripts', 'declarar.py')], dir).ok)
  const e = json(dir, 'src', 'edicion.json')
  const ids = e.clips.map((c: { id: string }) => c.id)
  assert.ok(ids.includes('rotulos-tienda') && ids.includes('rotulos-carretera'), ids.join())
  writeFileSync(
    join(dir, 'src', 'prueba.ts'),
    'export * from "./letreros";\nexport { huellaDeCapa } from "./edicion";\n'
  )
  const { letrerosEn, huellaDeCapa } = await modulo(dir, 'prueba.ts')
  const tienda = e.clips.find((c: { id: string }) => c.id === 'rotulos-tienda')
  const huella = huellaDeCapa(tienda.pieza, tienda.html, tienda.f0, tienda.f1)
  const con = (o: object) => letrerosEn(e.clips, { capas: { 'rotulos-tienda': o } }, tienda.f0)
  assert.equal(con({ huella })['tienda.oferta'], 'OFERTA')
  assert.equal(con({ huella, textos: ['CERRADO', 'BEBIDAS', 'FRUTA'] })['tienda.oferta'], 'CERRADO')
  assert.equal(con({ huella: 'otra', textos: ['CERRADO', 'BEBIDAS', 'FRUTA'] })['tienda.oferta'], 'OFERTA')
  assert.equal(con({ huella, f0: tienda.f0 + 10, f1: tienda.f1 })['tienda.oferta'], null)
})

test('la card ofrece los dos formatos', () => {
  const cards = json(RAIZ, 'cards.json')
  const card = (Array.isArray(cards) ? cards : cards.cards).find((c: { id: string }) => c.id === 'video-stickman')
  assert.deepEqual(card.formatos, ['vertical', 'horizontal'])
})

test('de perfil, la nariz de cualquiera sale del mismo trazo que la cara: ni suelta ni aplastada', async () => {
  const { perfilDe, CAB } = await modulo(PLANTILLA, 'dibujoPersonaje.ts', { three: NUMEROS })
  for (const cabeza of ['redonda', 'ovalada', 'cuadrada'])
    for (const nombre of ['soldado', 'maestra', 'nina', 'abuelo', 'rey', 'doctora', 'joven', 'obrero']) {
      const cara = (perfilDe(nombre, { cabeza }, 'perfil') as [number, number][])
        .map(([x, y]) => [(x - CAB.cx) / CAB.R, (CAB.cy - y) / CAB.R])
        .filter(([x]) => x > 0.6)
      const saca = (de: number, a: number) => Math.max(...cara.filter(([, y]) => y >= de && y <= a).map(([x]) => x))
      const nariz = saca(-0.24, 0)
      // en el entrecejo y en el labio el contorno vuelve a la cara
      assert.ok(nariz - saca(0.05, 0.09) > 0.09, `${nombre} ${cabeza}: la nariz no sale del entrecejo`)
      assert.ok(nariz - saca(-0.4, -0.3) > 0.09, `${nombre} ${cabeza}: la nariz no vuelve al labio`)
      // y de frente no lleva ninguna en el borde
      const xs = (perfilDe(nombre, { cabeza }, 'frente') as [number, number][]).map(([x]) => x - CAB.cx)
      assert.ok(Math.abs(Math.max(...xs) + Math.min(...xs)) < 1, `${nombre} ${cabeza}: de frente no es simétrica`)
    }
})

test('la guía cuenta las caras, las prendas, los peinados y los gorros que hay', () => {
  const tipos = readFileSync(join(PLANTILLA, 'src', 'dibujoPersonaje.ts'), 'utf8')
  const guia = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
  const de = (linea: RegExp) => [...(tipos.match(linea)?.[1] ?? '').matchAll(/"(\w+)"/g)].map((m) => m[1])
  const caras = de(/type GestoCara = (.*);/)
  assert.equal(caras.length, 10)
  for (const c of caras) assert.ok(guia.includes(`\`${c}\``), `la cara ${c} no está en SKILL.md`)
  const propio = guia.slice(guia.indexOf('## Personaje propio')).split('\n## ')[0]
  for (const linea of [/ {2}prenda: (.*);/, / {2}pelo\?: .*forma: (.*) \};/, / {2}gorro\?: .*forma: (.*) \};/]) {
    const lista = de(linea)
    assert.ok(lista.length >= 6)
    for (const n of lista) assert.match(propio, new RegExp(`\\b${n}\\b`), `«${n}» no está en «Personaje propio»`)
  }
})

test('no queda ningún conejo: ni en la plantilla, ni en la guía, ni en el ejemplo', () => {
  const con: string[] = []
  const mira = (dir: string) => {
    for (const x of readdirSync(dir, { withFileTypes: true })) {
      const sitio = join(dir, x.name)
      if (x.name === 'node_modules') continue
      if (x.isDirectory()) mira(sitio)
      else if (/\.(ts|tsx|md|py|mjs|json|txt)$/.test(x.name) && /conejo|rabbit/i.test(readFileSync(sitio, 'utf8')))
        con.push(sitio)
    }
  }
  mira(SKILL)
  assert.deepEqual(con, [])
})

test('el perro llega a la rodilla de un adulto, el gato queda bien por debajo y sus cabezas no son de muñeco', async () => {
  const { alturas, esqueleto, postura } = await modulo(PLANTILLA, 'animales.ts')
  const RODILLA = 0.5
  const perro = alturas('perro')
  const gato = alturas('gato')
  assert.ok(perro.lomo >= RODILLA && perro.lomo <= RODILLA * 1.3, `el lomo del perro, a ${perro.lomo.toFixed(2)}`)
  assert.ok(gato.lomo < RODILLA * 0.75, `el lomo del gato, a ${gato.lomo.toFixed(2)}`)
  for (const [e, a] of [
    ['perro', perro],
    ['gato', gato]
  ] as const) {
    const craneo = esqueleto(e, { postura: postura(e, 'parado') }).huesos.find(
      (h: { parte: string }) => h.parte === 'craneo'
    )
    // Antes la cabeza era casi tan larga como el cuerpo entero.
    assert.ok((craneo.ra * 2) / a.largo < 0.34, `${e}: cabeza de ${craneo.ra * 2} en ${a.largo}`)
    assert.ok(a.largo > a.lomo, `${e}: un cuadrúpedo es más largo que alto`)
  }
})

test('cada animal tiene tres pelajes o más, y uno de la otra especie se dice', async () => {
  const { pelajesDe, pelajeDe } = await modulo(PLANTILLA, 'animales.ts')
  for (const e of ['perro', 'gato']) {
    assert.ok(pelajesDe(e).length >= 3, e)
    assert.equal(new Set(pelajesDe(e).map((n: string) => JSON.stringify(pelajeDe(e, n)))).size, pelajesDe(e).length)
    assert.equal(pelajeDe(e), pelajeDe(e, pelajesDe(e)[0]))
  }
  assert.throws(() => pelajeDe('perro', 'gris'), /El perro no tiene el pelaje «gris»\. Los que hay: canela/)
  const guia = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
  for (const n of [...pelajesDe('perro'), ...pelajesDe('gato')]) assert.ok(guia.includes(`\`${n}\``), n)
})

test('al paso levanta una pata cada vez, en su orden; al trote, por diagonales', async () => {
  const { pisadas } = await modulo(PLANTILLA, 'animales.ts')
  type Pisadas = Record<string, { en: number; alto: number }>
  const orden = (marcha: string, zancada: number) => {
    const fuera: string[] = []
    // Un ciclo entero de en medio, donde ya no arranca ni frena.
    for (let i = 0; i < 400; i++) {
      const p: Pisadas = pisadas(zancada * (2.5 + i / 400), zancada * 6, zancada, marcha)
      const arriba = Object.keys(p)
        .filter((k) => p[k].alto > 0.001)
        .sort()
        .join('+')
      if (arriba && fuera.at(-1) !== arriba) fuera.push(arriba)
    }
    return fuera
  }
  assert.deepEqual(orden('paso', 0.44), ['TI', 'DI', 'TD', 'DD'])
  assert.deepEqual(orden('trote', 0.7), ['DD+TI', 'DI+TD'])
})

test('la pata que pisa no resbala, ninguna se queda corta y el camino acaba de pie', async () => {
  const { MEDIDAS, PATAS, descanso, esqueleto, pisadas, postura } = await modulo(PLANTILLA, 'animales.ts')
  for (const e of ['perro', 'gato']) {
    const d = MEDIDAS[e]
    const total = d.paso * 5
    const pie = postura(e, 'parado')
    const planta: Record<string, number> = {}
    for (let i = 0; i <= 600; i++) {
      const s = (total * i) / 600
      const paso = pisadas(s, total, d.paso, 'paso')
      const pies = Object.fromEntries(
        PATAS.map((p: string) => {
          const r = descanso(e, pie, p)
          return [p, { p: [r[0], 0, r[2] + paso[p].en - s], alto: paso[p].alto }]
        })
      )
      const { patas } = esqueleto(e, { postura: pie, pies })
      for (const p of PATAS) {
        assert.ok(patas[p].falta < 0.02, `${e} ${p} no llega por ${patas[p].falta} en ${s}`)
        if (paso[p].alto > 0) {
          delete planta[p]
          continue
        }
        // Dónde está la planta en la sala: el cuerpo ha andado \`s\`.
        const en = patas[p].p[2] - patas[p].falta + s
        planta[p] ??= en
        assert.ok(Math.abs(en - planta[p]) < 0.02, `${e} ${p} resbala ${en - planta[p]} en ${s}`)
      }
    }
    const fin = pisadas(total, total, d.paso, 'paso')
    for (const p of PATAS) assert.ok(Math.abs(fin[p].en - total) < 1e-6 && fin[p].alto < 1e-6, `${e} ${p}`)
  }
})

test('ninguna postura hunde un hueso en el suelo', async () => {
  const { esqueleto, postura } = await modulo(PLANTILLA, 'animales.ts')
  type Hueso = { parte: string; a: number[]; b: number[]; ra: number; rb: number }
  for (const e of ['perro', 'gato'])
    for (const cual of ['parado', 'sentado', 'echado', 'dormido'])
      for (const h of esqueleto(e, { postura: postura(e, cual) }).huesos as Hueso[])
        for (const [p, r] of [
          [h.a, h.ra],
          [h.b, h.rb]
        ] as const)
          assert.ok(p[1] - r > -0.03, `${e} ${cual} ${h.parte}: ${(p[1] - r).toFixed(3)}`)
})

test('echados, los codos y las manos descansan en el suelo, por delante del pecho', async () => {
  const { esqueleto, postura } = await modulo(PLANTILLA, 'animales.ts')
  type Hueso = { parte: string; pieza: string; a: number[]; b: number[]; ra: number; rb: number }
  for (const e of ['perro', 'gato'])
    for (const cual of ['echado', 'dormido']) {
      const { huesos, patas } = esqueleto(e, { postura: postura(e, cual) })
      const de = (parte: string): Hueso => huesos.find((h: Hueso) => h.parte === parte && h.pieza === 'delD')
      const codo = de('del1')
      assert.ok(codo.b[1] - codo.rb < 0.02, `${e} ${cual}: el codo, a ${(codo.b[1] - codo.rb).toFixed(3)} del suelo`)
      assert.ok(codo.b[2] < codo.a[2] - 0.02, `${e} ${cual}: el codo va detrás del hombro`)
      assert.ok(patas.DD.falta < 0.001, `${e} ${cual}: la mano no llega`)
    }
})

test('un animal que mira a alguien sale también en el cuadro justo de su clave', async () => {
  // con `mezcla: 0`, en ese cuadro la cabeza salía sin número y no se dibujaba nada más que su sombra
  const { poseDe } = await modulo(PLANTILLA, 'motor.tsx', { three: NUMEROS })
  const canelo = { id: 'c', tipo: 'perro', animal: true, claves: [{ t: 0, pose: 'sentado', mira: 'nino', mezcla: 0 }] }
  for (const t of [0, 0.03]) {
    const { giro, cabeceo } = poseDe(canelo, t, () => [1, 1, 1]).cabeza
    assert.ok(Number.isFinite(giro) && Number.isFinite(cabeceo), `en ${t} s mira a ${giro}, ${cabeceo}`)
  }
})

test('una pareja (`con`) cabe entera, llena el cuadro y ningún subtítulo le tapa la cara', async () => {
  const pareja = {
    perro: {
      p: [-2.9, 0.68, -5],
      mira: 0,
      actor: true,
      talla: 0.52,
      cuerpo: { pisa: [-2.9, 0, -5], radio: 0.37, cara: 0.19 }
    },
    nube: {
      p: [-3.9, 0.36, -4.8],
      mira: 0,
      actor: true,
      talla: 0.36,
      cuerpo: { pisa: [-3.9, 0, -4.8], radio: 0.26, cara: 0.15 }
    },
    ventana: { p: [-1.6, 2.7, -8.3], mira: 0, tam: 3 },
    // El fondo muy lejos de quien está delante: la cuenta tiene que cuadrar igual.
    lejos: { p: [-7, 2.7, -11], mira: 0, tam: 2.3 }
  }
  for (const formato of ['vertical', 'horizontal'] as const) {
    const tan = Math.tan(Math.PI / 9)
    const { encuadraPareja } = await modulo(PLANTILLA, 'pareja.ts')
    const asp = formato === 'vertical' ? 9 / 16 : 16 / 9
    const cuadro = await modulo(PLANTILLA, 'cuadro.ts')
    const [subs, abajo] = (formato === 'vertical' ? cuadro.VERTICAL : cuadro.APAISADO).subs
    for (const otro of ['nube', 'ventana', 'lejos'] as const)
      for (const giro of [0, 0.62, -0.62]) {
        const { look, d } = encuadraPareja(pareja.perro, pareja[otro], giro, 0.06, {
          horizontal: formato === 'horizontal',
          tan
        })
        const f = [Math.sin(giro) * Math.cos(0.06), Math.sin(0.06), Math.cos(giro) * Math.cos(0.06)]
        const r = [Math.cos(giro), 0, -Math.sin(giro)]
        const u = [-f[1] * Math.sin(giro), Math.cos(0.06), -f[1] * Math.cos(giro)]
        const ve = (p: number[]) => {
          const q = p.map((v, i) => v - look[i])
          const por = (e: number[]) => q.reduce((a, v, i) => a + v * e[i], 0)
          return [por(r) / ((d - por(f)) * tan * asp), por(u) / ((d - por(f)) * tan)]
        }
        const como = `${formato}, con ${otro}, giro ${giro}`
        const alturas: number[] = []
        for (const s of [pareja.perro, ...(otro === 'nube' ? [pareja.nube] : [])]) {
          const [x, y] = ve(s.p)
          const barbilla = ve([s.p[0], s.p[1] - s.cuerpo.cara, s.p[2]])[1]
          const pies = ve(s.cuerpo.pisa)[1]
          assert.ok(Math.abs(x) < 0.9 && y < 0.9, `${como}: la cara se sale (${x.toFixed(2)}, ${y.toFixed(2)})`)
          assert.ok(barbilla > subs, `${como}: los subtítulos tapan una cara`)
          assert.ok(pies > -0.9, `${como}: los pies, en ${pies.toFixed(2)}`)
          alturas.push(pies)
        }
        // Los pies bajan hasta los subtítulos o más: debajo no queda medio cuadro de suelo.
        assert.ok(Math.min(...alturas) < abajo + 0.35, `${como}: sobra suelo (${Math.min(...alturas).toFixed(2)})`)
      }
  }
})

test('un perro o un gato que nadie nombra se avisa; si lo pide el encargo, no', () => {
  const dir = historia('sopa')
  assert.doesNotMatch(plan(dir).dice, /no va de adorno/)
  const gato = `{ id: "michi", tipo: "gato", animal: true, claves: [{ t: 0, pose: "sentado", pos: [3, 0, -5] }] },`
  cambia(dir, 'src/ficha.ts', ['  actores: [\n', `  actores: [\n    ${gato}\n`])
  const r = plan(dir)
  assert.ok(r.ok, r.dice)
  assert.match(r.dice, /Aviso: sale un gato \(`michi`\) y el guion no lo nombra: un animal no va de adorno/)
  cambia(dir, 'src/ficha.ts', ['id: "michi",', 'id: "michi", pedido: "que salga mi gato en la cocina",'])
  assert.doesNotMatch(plan(dir).dice, /no va de adorno/)
  // El otro video sí va de ellos.
  const suyos = historia('mascotas')
  assert.doesNotMatch(plan(suyos).dice, /no va de adorno/)
  // Nombrar al perro no trae al gato.
  cambia(suyos, 'guion.md', ['el gato que le roba', 'la ladrona que le roba'], ['el gato duerme', 'ella duerme'])
  cambia(suyos, 'src/ficha.ts', ['id: "nube"', 'id: "sombra"'], [/id: "nubeCama"/, 'id: "sombraCama"'])
  const { dice } = plan(suyos)
  assert.match(dice, /sale un gato \(`sombra`\)/)
  assert.doesNotMatch(dice, /sale un perro/)
})

test('un proyecto de antes con su conejo se abre, se declara y conserva sus archivos', () => {
  const dir = historia('sopa')
  const paquete = json(dir, 'package.json')
  delete paquete.hermit
  writeFileSync(join(dir, 'package.json'), JSON.stringify(paquete))
  // Lo que traía su copia de la plantilla.
  cambia(dir, 'src/personaje.tsx', [
    'export const ASPECTO = {\n',
    'export const ASPECTO = {\n  conejo: { ropa: "#7a8a5a", prenda: "camisa" },\n'
  ])
  const conejo = '{ id: "copo", tipo: "conejo", animal: true, claves: [{ t: 0, pose: "acostado", pos: [3, 0, -5] }] },'
  cambia(dir, 'src/ficha.ts', ['  actores: [\n', `  actores: [\n    ${conejo}\n`])
  const suyos = ['ficha.ts', 'personaje.tsx', 'motor.tsx', 'dibujoPersonaje.ts', 'revisor.tsx']
  const antes = suyos.map((a) => readFileSync(join(dir, 'src', a), 'utf8'))
  const r = plan(dir, '--render')
  assert.ok(r.ok, r.dice)
  assert.doesNotMatch(r.dice, /conejo/)
  assert.ok(python([join(SKILL, 'scripts', 'declarar.py')], dir).ok)
  assert.deepEqual(
    suyos.map((a) => readFileSync(join(dir, 'src', a), 'utf8')),
    antes
  )
})

const NUMEROS = join(SKILL, 'scripts', 'three-de-numeros.cjs')
const sinFichaDeAlLado = (dice: string) =>
  dice
    .split('\n')
    .filter((l) => !/^· Aviso: (aspecto|orden|arranque|musica\.wav)/.test(l))
    .join('\n')

test('la cámara nunca pasa por donde no hay nadie, y menos al empezar una frase', () => {
  for (const cual of ['maestra', 'sopa', 'mascotas'] as const)
    for (const formato of ['vertical', 'horizontal'] as const) {
      const dir = historia(cual, formato)
      const r = spawnSync('node', [join(SKILL, 'scripts', 'escribir.mjs'), '--camara'], { cwd: dir, encoding: 'utf8' })
      assert.equal(r.status, 0, r.stderr)
      const { mirada } = JSON.parse(r.stdout).plan
      assert.deepEqual(mirada, { huecos: [], postales: [], lejos: null }, `${cual} ${formato}`)
    }
})

test('`plan.py` para un plano que empieza sin su sujeto y avisa de un general sin nadie', () => {
  const dir = historia('mascotas')
  // La ficha manda deslizarse de Lía al perro, que está fuera del cuadro: la cámara cruzaría la calle vacía.
  const suyo =
    't: cuando("Solo el perro"), sala: "avenida", sujeto: "perro", tipo: "primer", angulo: "izq", mov: "acercar", entrada: '
  cambia(dir, 'src/ficha.ts', [`${suyo}"corte"`, `${suyo}"deslizar"`])
  const r = plan(dir)
  assert.ok(!r.ok, r.dice)
  assert.match(r.dice, /no hay nadie en el cuadro, justo cuando empieza a hablar, en el plano 13 .*perro/)

  const sola = historia('maestra')
  cambia(sola, 'src/ficha.ts', [
    'sujeto: "elenaAvenida", con: "cafe", tipo: "general"',
    'sujeto: "cafe", tipo: "general"'
  ])
  const p = plan(sola)
  assert.ok(p.ok, p.dice)
  assert.match(sinFichaDeAlLado(p.dice), /el plano 19 .* enseña el lugar sin nadie/)
})

test('si el plan no puede recorrer la cámara, lo dice y no para; una plantilla de antes ni lo intenta', () => {
  const dir = historia('sopa')
  cambia(dir, 'src/vacios.ts', ['export const vacios = ', 'throw new Error("no puedo");\nexport const vacios = '])
  const r = plan(dir)
  assert.ok(r.ok, r.dice)
  assert.match(r.dice, /no pude recorrer la cámara.*no puedo/)
  rmSync(join(dir, 'src', 'vacios.ts'))
  const antes = plan(dir)
  assert.ok(antes.ok, antes.dice)
  assert.doesNotMatch(antes.dice, /recorrer la cámara/)
})

type P3 = { x: number; y: number; z: number }
type Tomada = { pos: P3; look: P3; fov: number; llegando: boolean; giro: number }
/** La cámara de la plantilla y dónde cae en el cuadro (de −1 a 1) un punto de la sala. */
async function camara(formato: Formato) {
  const dir = nuevo(formato)
  const { camaraPorPlanos } = await modulo(dir, 'camara.ts', { three: NUMEROS })
  const { enSala } = await modulo(dir, 'base.ts', { three: NUMEROS })
  const cae = (c: Tomada, sala: string, p: number[]) => {
    const q = enSala(sala, p).sub(c.pos)
    const [fx, fy, fz] = [c.look.x - c.pos.x, c.look.y - c.pos.y, c.look.z - c.pos.z]
    const largo = Math.hypot(fx, fy, fz)
    const llano = Math.hypot(fx, fz)
    const z = (q.x * fx + q.y * fy + q.z * fz) / largo
    const tan = Math.tan((c.fov * Math.PI) / 360)
    const ancho = formato === 'vertical' ? 9 / 16 : 16 / 9
    return {
      x: (-q.x * fz + q.z * fx) / llano / (z * tan * ancho),
      y: (q.y * llano - (q.x * fx + q.z * fz) * (fy / llano)) / largo / (z * tan),
      z
    }
  }
  return { camaraPorPlanos, cae }
}
const alguien = (pisa: number[]) => ({
  p: [pisa[0], pisa[1] + 1.55, pisa[2]],
  mira: 0,
  actor: true,
  cuerpo: { pisa, radio: 0.4, cara: 0.4 }
})

test('de un lugar a otro, el nuevo entra justo con la voz y con su sujeto ya en el cuadro', async () => {
  for (const formato of ['vertical', 'horizontal'] as const) {
    const { camaraPorPlanos, cae } = await camara(formato)
    const planos = [
      { t: 0, sala: 'oficina', sujeto: 'ana', tipo: 'medio' },
      { t: 2, sala: 'dormitorio', sujeto: 'ana', tipo: 'medio' }
    ]
    const ver = (t: number) => camaraPorPlanos(planos, t, () => alguien([0, 0, -5])) as Tomada
    for (const t of [2, 2 + 1 / 30, 2.1, 2.2]) {
      const { x, z } = cae(ver(t), 'dormitorio', [0, 1.55, -5])
      assert.ok(z > 0 && Math.abs(x) < 0.8, `${formato}, ${t}: ${x.toFixed(2)}`)
    }
    // El giro del lugar que se deja va antes, y dura un par de décimas.
    assert.ok(ver(1.95).giro > 0.3 && ver(1.75).giro === 0)
    assert.ok(Math.abs(cae(ver(1.85), 'oficina', [0, 1.55, -5]).x) < 1)
  }
})

test('si la ficha se lleva a quien se miraba, la cámara no lo persigue', async () => {
  const { camaraPorPlanos, cae } = await camara('vertical')
  const planos = [
    { t: 0, sala: 'oficina', sujeto: 'perro', con: 'lia', tipo: 'entero' },
    { t: 2, sala: 'oficina', sujeto: 'perro', tipo: 'medio' }
  ]
  const donde = (_: string, id: string, t: number) =>
    alguien(id === 'lia' ? (t < 2 ? [1, 0, -6] : [0, 0, 9]) : [0, 0, -4])
  for (let t = 2; t < 2.6; t += 1 / 30) {
    const c = camaraPorPlanos(planos, t, donde) as Tomada
    const { x, z } = cae(c, 'oficina', [0, 1.55, -4])
    assert.ok(Math.abs(x) < 0.9 && z > 0 && z < 9, `${t.toFixed(2)}: x ${x.toFixed(2)}, a ${z.toFixed(1)} m`)
  }
})

test('dentro de un lugar, solo se desliza hacia quien ya se ve; hacia otro, corta', async () => {
  const { camaraPorPlanos } = await camara('vertical')
  const donde = (_: string, id: string) => alguien(id === 'lejos' ? [6, 0, -4] : [0, 0, -4])
  const llega = (sujeto: string, mas = {}) =>
    (
      camaraPorPlanos(
        [
          { t: 0, sala: 'oficina', sujeto: 'ana', tipo: 'entero' },
          { t: 2, sala: 'oficina', sujeto, tipo: 'medio', ...mas }
        ],
        2.1,
        donde
      ) as Tomada
    ).llegando
  assert.equal(llega('ana'), true)
  assert.equal(llega('lejos'), false)
  assert.equal(llega('lejos', { entrada: 'deslizar' }), true)
})

test('quien sale entero pisa encima de los subtítulos y le cabe la cabeza, en los dos formatos', async () => {
  const cuadro = await modulo(PLANTILLA, 'cuadro.ts')
  for (const formato of ['vertical', 'horizontal'] as const) {
    const { camaraPorPlanos, cae } = await camara(formato)
    const [subs] = (formato === 'vertical' ? cuadro.VERTICAL : cuadro.APAISADO).subs
    for (const tipo of ['entero', 'general'])
      for (const mov of ['acercar', 'alejar', 'quieto'])
        for (const t of [0, 1, 2, 2.9]) {
          const planos = [{ t: 0, sala: 'oficina', sujeto: 'ana', tipo, mov }]
          const c = camaraPorPlanos(planos, t, () => alguien([0, 0, -5])) as Tomada
          const como = `${formato}, ${tipo}, ${mov}, ${t}`
          assert.ok(cae(c, 'oficina', [0, 0, -5]).y > subs, `${como}: el texto le pisa los pies`)
          assert.ok(cae(c, 'oficina', [0, 1.95, -5]).y < 0.95, `${como}: se le corta la cabeza`)
        }
  }
})

test('los subtítulos van en un renglón, por encima de los botones, y entran sin transparentarse', async () => {
  const cuadro = await modulo(PLANTILLA, 'cuadro.ts')
  assert.ok(cuadro.VERTICAL.pie <= 1920 - 480 && cuadro.APAISADO.pie <= 1080 - 110)
  const { ASPECTOS } = await modulo(PLANTILLA, 'aspectos.ts')
  for (const [formato, c, alto] of [
    ['vertical', cuadro.VERTICAL, 1920],
    ['horizontal', cuadro.APAISADO, 1080]
  ] as const) {
    const ficha = historia('maestra', formato)
    assert.ok(python([join(SKILL, 'scripts', 'declarar.py')], ficha).ok)
    const { subtitulos } = json(ficha, 'src', 'edicion.json')
    const { tam, ancho } = ASPECTOS.tinta.subtitulos
    const letra = formato === 'vertical' ? 1 : 0.88
    const caben = ((formato === 'vertical' ? 1080 : 1920) - c.lado * 2) / (Math.round(tam * letra) * ancho)
    for (const { texto } of subtitulos as { texto: string }[])
      assert.ok(texto.replace(/[.,]$/, '').length <= caben, `${formato}: «${texto}» no cabe en un renglón`)
    // La franja que respetan la cámara y el revisor es la que de verdad ocupa el texto, con la letra más alta.
    const mayor =
      letra *
      Math.max(
        ...Object.values(ASPECTOS as Record<string, { subtitulos: { tam: number } }>).map((a) => a.subtitulos.tam)
      )
    assert.ok(1 - (2 * (c.pie - mayor * 0.95)) / alto <= c.subs[0] + 0.02 && 1 - (2 * c.pie) / alto >= c.subs[1])
  }
  const video = readFileSync(join(PLANTILLA, 'src', 'Video.tsx'), 'utf8')
  const texto = video.slice(video.indexOf('const Subtitulos'), video.indexOf('const Entrada'))
  assert.doesNotMatch(texto, /opacity/)
})

test('sin cambios del Editor, el paquete del render lleva una edición vacía: nadie pide un archivo que no está', () => {
  const raiz = join(casa, 'paquete')
  mkdirSync(join(raiz, 'node_modules', '@remotion', 'bundler'), { recursive: true })
  mkdirSync(join(raiz, 'public'))
  writeFileSync(join(raiz, 'package.json'), '{}')
  writeFileSync(
    join(raiz, 'node_modules', '@remotion', 'bundler', 'index.js'),
    `const fs = require('node:fs'), path = require('node:path')
exports.bundle = async ({ outDir, publicDir }) => (fs.cpSync(publicDir, path.join(outDir, 'public'), { recursive: true }), outDir)`
  )
  const guion = join(casa, 'empaqueta.cjs')
  writeFileSync(
    guion,
    `const fs = require('node:fs'), path = require('node:path')
const { empaquetar } = require(${JSON.stringify(join(SKILLS, 'video-base', 'scripts', 'remotion.cjs'))})
empaquetar(process.argv[2]).then(({ serveUrl, soltar }) => {
  console.log(fs.readFileSync(path.join(serveUrl, 'public', 'edicion.json'), 'utf8'))
  soltar()
})`
  )
  const lleva = () => {
    const r = spawnSync('node', [guion, raiz], {
      encoding: 'utf8',
      env: { ...process.env, TMPDIR: casa, TEMP: casa, TMP: casa }
    })
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
  }
  assert.deepEqual(lleva(), {})
  assert.ok(!existsSync(join(raiz, 'public', 'edicion.json')), 'el proyecto no se toca')
  writeFileSync(join(raiz, 'public', 'edicion.json'), '{"subtitulos":{"tamano":70}}')
  assert.deepEqual(lleva(), { subtitulos: { tamano: 70 } })
})

test('un video que abre de lejos no pasa: el primer segundo es de quien sale, de cerca', () => {
  const dir = historia('mascotas')
  cambia(dir, 'src/ficha.ts', [
    'sujeto: "perroCocina", tipo: "primer", angulo: "perfilIzq"',
    'sujeto: "perroCocina", con: "ventanal", tipo: "entero", angulo: "perfilIzq"'
  ])
  const r = plan(dir)
  assert.ok(!r.ok, r.dice)
  assert.match(r.dice, /abre de lejos.*tiene que ocupar un tercio/)
})

test('un animal cabe entero, de la nariz a la cola, y en un primer plano no se le corta la cara', async () => {
  for (const formato of ['vertical', 'horizontal'] as const) {
    const { camaraPorPlanos, cae } = await camara(formato)
    // Mira a la derecha de la sala: la cabeza va por delante de donde pisa.
    const perro = () => ({
      p: [0.35, 0.8, -5],
      mira: Math.PI / 2,
      actor: true,
      talla: 0.55,
      cuerpo: { pisa: [0, 0, -5], radio: 0.34, cara: 0.2 }
    })
    for (const tipo of ['primer', 'medio', 'entero', 'general'])
      for (const angulo of ['izq', 'dcha', 'perfilIzq', 'perfilDcha'])
        for (const t of [0, 1.5, 2.9]) {
          const c = camaraPorPlanos([{ t: 0, sala: 'oficina', sujeto: 'perro', tipo, angulo }], t, perro) as Tomada
          const como = `${formato}, ${tipo}, ${angulo}, ${t}`
          assert.ok(Math.abs(cae(c, 'oficina', [0.35, 0.8, -5]).x) < 0.85, `${como}: la cara`)
          if (tipo === 'primer') continue
          for (const x of [-0.34, 0.55]) {
            const a = cae(c, 'oficina', [x, 0.4, -5]).x
            assert.ok(Math.abs(a) < 0.98, `${como}: ${x > 0 ? 'la nariz' : 'la cola'} en ${a.toFixed(2)}`)
          }
        }
  }
})
