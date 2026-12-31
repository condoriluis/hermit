/**
 * El idioma de un short de stickman (`idioma` de su src/ficha.ts). Se empaqueta la plantilla de verdad con lo que dibuja
 * (Remotion, three, el motor 3D) de mentira, y se lee el HTML de sus cuadros, lo que pinta un cartel y lo que va al
 * Editor. Lo de Python (idioma.py, declarar.py) y `npm run revisar` corren tal cual, sin voz, sin render y sin red.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { build, type Plugin } from 'esbuild'
import { pythonDelSistema } from './medios.ts'

const REPO = join(import.meta.dirname, '..')
const SKILL = join(REPO, 'skills', 'video-stickman')
const PLANTILLA = join(SKILL, 'plantilla')
const raiz = mkdtempSync(join(tmpdir(), 'hermit-stickman-idioma-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
let hechos = 0

// ——— Un proyecto ———

const GUION = `# The soldier who didn't stop

A soldier is still fighting World War Two. It ended twenty-nine years ago.
Planes drop leaflets. "Fake," he says. So they send his old commander, on March ninth, nineteen seventy-four.
The war was over. His orders weren't.
`
const DICE = `"Fake," said Dr. Smith. What? The U.S. sent leaflets.`

/** La ficha de la plantilla con este `idioma` (tal cual en TypeScript) y un plano libre al final. */
const ficha = (idioma?: string) =>
  readFileSync(join(PLANTILLA, 'src', 'ficha.ts'), 'utf8')
    .replace(/(FICHA: Ficha = \{\r?\n)/, idioma === undefined ? '$1' : `$1  idioma: ${idioma},\n`)
    .replace(/(altura: "alto", mov: "quieto" \},)/, '$1\n    { t: 4.5, libre: { pos: [0, 30, 0], look: [0, 0, 0] } },')

/** src/palabras.ts, con dos palabras por segundo. */
const voz = (dice: string) =>
  `export const PALABRAS: [string, number, number][] = ${JSON.stringify(
    dice
      .split(' ')
      .filter(Boolean)
      .map((w, i) => [w, i / 2, (i + 1) / 2])
  )};\n`

const conCartel = (codigo: string) => ({ 'src/catalogo/tienda.tsx': codigo })

/** Un proyecto con la plantilla de verdad y estos archivos encima. */
function proyecto(idioma?: string, archivos: Record<string, string> = {}, dice = '') {
  const carpeta = join(raiz, `proyecto-${hechos++}`)
  for (const parte of ['src', 'scripts', 'tools'])
    cpSync(join(PLANTILLA, parte), join(carpeta, parte), {
      recursive: true,
      filter: (f) => !/[\\/](banco|__pycache__)$/.test(f)
    })
  const todos: Record<string, string> = {
    'package.json': '{"type":"module"}',
    'guion.md': GUION,
    'src/ficha.ts': ficha(idioma),
    'src/palabras.ts': voz(dice),
    ...archivos
  }
  for (const [ruta, texto] of Object.entries(todos)) {
    mkdirSync(dirname(join(carpeta, ruta)), { recursive: true })
    writeFileSync(join(carpeta, ruta), texto)
  }
  return carpeta
}

/** Lo que dijo un programa, con `\n` en todos los sistemas: Python escribe `\r\n` en Windows. */
const dicho = (r: { stdout: string; stderr: string }) => (r.stdout + r.stderr).replaceAll('\r\n', '\n')
const python = (cwd: string, ...args: string[]) => {
  const r = spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', ...args], { cwd, encoding: 'utf8' })
  return { ok: r.status === 0, dice: dicho(r).trim() }
}
const revisa = (carpeta: string) => python(carpeta, join(carpeta, 'scripts', 'idioma.py'))

// ——— El revisor ———

test('un short en inglés bien escrito pasa la revisión, y uno en español no se mira', () => {
  const carteles = conCartel(
    '<Cartel lineas={["LOST DOG", "Reward: $12,500", `Room 4`]} />; c.fillText("March 9, 1974", 0, 0)'
  )
  assert.deepEqual(revisa(proyecto('"en"', carteles, DICE)), { ok: true, dice: '✓ sin palabras fijas en español' })
  const espanol = { 'guion.md': 'Sígueme: ¿69 %?', ...conCartel('<Cartel lineas={["PATENTE"]} />') }
  for (const idioma of [undefined, '"es-419"']) assert.ok(revisa(proyecto(idioma, espanol)).ok)
})

test('una palabra fija o una cifra en español no pasa: dice dónde está y qué escribir', () => {
  const linea = (donde: string, dice: string, va: string) =>
    `${donde}: «${dice}» está en español y el video va en inglés: escribe «${va}»`
  const falla = (archivos: Record<string, string>, dice: string, ...lineas: string[]) => {
    const r = revisa(proyecto('"en"', archivos, dice))
    assert.ok(!r.ok, `pasó: ${lineas}`)
    assert.equal(r.dice, `✗ El short va en inglés:\n  ${lineas.join('\n  ')}`)
  }
  falla(
    { 'guion.md': '# Title\n\nSígueme.\nIt cost 3 mil millones, ¿right? It is five por\nciento.\n' },
    '',
    linea('guion.md:3', '3 mil millones', 'billion'),
    linea('guion.md:3', 'por ciento', 'percent'),
    linea('guion.md:3', 'sigueme', 'follow me'),
    linea('guion.md:3', '¿', 'comillas “ ”, y ? y ! solo al final')
  )
  falla({}, 'It cost sesenta por ciento more.', linea('src/palabras.ts', 'por ciento', 'percent'))
  for (const [texto, dice, va] of [
    ['PATENTE', 'patente', 'patent'],
    ['Jeringuilla desechable', 'jeringuilla desechable', 'disposable syringe'],
    ['Only 500 mil', '500 mil', 'thousand» o «K'],
    ['69 %', '69 %', '69%'],
    ['8 €', '8 €', '€8'],
    ['3,5', '3,5', '3.5'],
    ['31 155', '31 155', '31,155'],
    ['1.234.567,8', '1.234.567,8', '1,234,567.8'],
    ['9 de marzo de 1974', '9 de marzo de 1974', 'March 9, 1974'],
    ['Miércoles', 'miercoles', 'Wednesday']
  ]) {
    const sitio = linea('src/catalogo/tienda.tsx:4', dice, va)
    falla(conCartel(`/* un\n   cartel */\n<Cartel lineas={["OK",\n  "${texto}"]} />`), '', sitio)
    falla(conCartel(`\n\n\nc.fillText('${texto}', 0, 0)`), '', sitio)
  }
})

test('solo cuentan palabras fijas enteras: un nombre, una palabra inglesa, un id o un comentario no fallan', () => {
  const tienda = `// lineas={["PATENTE"]}
/* fillText("LISTO, 69 %") */
<Caja nombre="patente" /> // «¡ojo!»
<Cartel lineas={["Avenida 9 de Julio", "Patented in 1,234 towns", "https://a.b/c"]} />`
  const guion = 'Domingo ate mayo on 5 de Mayo Street. Millsap drank mil-spec milk, 5 mil thick.\n\nPatente\n\nDomingo'
  assert.equal(
    revisa(proyecto('"en"', { 'guion.md': guion, ...conCartel(tienda) }, guion)).dice,
    '✓ sin palabras fijas en español'
  )
})

test('un idioma que no hay para y dice qué escribir, en la revisión y en la plantilla', async () => {
  // Nunca cae al español en silencio: tampoco si el campo está y no se puede leer.
  const base = readFileSync(join(PLANTILLA, 'src', 'ficha.ts'), 'utf8')
  const escrita = (campo: string) =>
    proyecto(undefined, { 'src/ficha.ts': base.replace(/(FICHA: Ficha = \{)/, `$1 ${campo}`) })
  for (const bien of [`idioma: 'en', // "es-419"`, '"idioma": /* inglés */ "en",', "idioma:\n 'en',"])
    assert.equal(revisa(escrita(bien)).dice, '✓ sin palabras fijas en español', bien)
  for (const [campo, mal] of [
    ['idioma: "ingles",', '"ingles"'],
    ["idioma: 'fr',", "'fr'"],
    ['idioma: IDIOMA,', 'IDIOMA'],
    ['["idioma"]: "EN",', '"EN"'],
    ['idioma, ', 'una variable']
  ]) {
    const r = revisa(escrita(campo))
    assert.ok(!r.ok, campo)
    assert.equal(
      r.dice,
      `✗ src/ficha.ts: \`idioma\` es ${mal}: escribe "en" (inglés) o "es-419" (español), o quítalo: sin él va en español.`
    )
  }
  await assert.rejects(plantilla('"ingles"'), /`idioma` es "ingles"\. Escribe "en"/)
})

test('un proyecto de antes del inglés no sigue en inglés con su plantilla en español', () => {
  const viejo = proyecto('"en"')
  rmSync(join(viejo, 'src', 'idioma.ts'))
  assert.match(revisa(viejo).dice, /^✗ Este proyecto es de antes del inglés/)
  // En español sigue como estaba, aunque un personaje se llame «idioma».
  writeFileSync(join(viejo, 'src', 'ficha.ts'), ficha().replaceAll('"protagonista"', '"idioma"'))
  assert.ok(revisa(viejo).ok)
})

/** Un paquete de node_modules que solo es el del repo (o este código). */
function paquete(carpeta: string, nombre: string, codigo?: string) {
  const sitio = join(carpeta, 'node_modules', nombre)
  mkdirSync(sitio, { recursive: true })
  writeFileSync(
    join(sitio, 'package.json'),
    codigo ? '{"type":"module","exports":"./index.js"}' : '{"type":"commonjs"}'
  )
  const suyo = (que: string) =>
    `module.exports = require(${JSON.stringify(createRequire(import.meta.url).resolve(que))})`
  writeFileSync(join(sitio, 'index.js'), codigo ?? suyo(nombre))
  if (nombre === 'react') writeFileSync(join(sitio, 'jsx-runtime.js'), suyo('react/jsx-runtime'))
}

test('`npm run revisar` no llega a renderizar un short en inglés con palabras fijas en español', () => {
  const corre = (idioma: string | undefined, archivos = {}) => {
    const carpeta = proyecto(idioma, archivos)
    paquete(carpeta, '@remotion/bundler', "export const bundle = async () => { throw new Error('a renderizar') }")
    paquete(carpeta, '@remotion/renderer', 'export const renderFrames = 0, selectComposition = 0')
    const r = spawnSync(process.execPath, ['tools/revisar.mjs'], { cwd: carpeta, encoding: 'utf8' })
    return dicho(r)
  }
  const mala = conCartel('<Cartel lineas={["PATENTE"]} />')
  const parado = corre('"en"', mala)
  assert.match(parado, /tienda\.tsx:1: «patente» está en español .* escribe «patent»/)
  assert.doesNotMatch(parado, /a renderizar/)
  assert.match(corre('"en"'), /✓ sin palabras fijas en español[\s\S]*a renderizar/)
  // En español ni se mira.
  const espanol = corre(undefined, mala)
  assert.match(espanol, /a renderizar/)
  assert.doesNotMatch(espanol, /español/)
})

/** `declarar.py` en ese proyecto: lo que dice y los nombres de sus escenas en src/edicion.json. */
function declara(carpeta: string) {
  paquete(carpeta, 'esbuild')
  paquete(carpeta, 'react')
  const r = python(carpeta, join(SKILL, 'scripts', 'declarar.py'))
  const escenas = () =>
    (JSON.parse(readFileSync(join(carpeta, 'src', 'edicion.json'), 'utf8')).escenas as { nombre: string }[]).map(
      (e) => e.nombre
    )
  return { ...r, escenas: r.ok ? escenas() : [] }
}

test('la declaración del Editor nombra los planos en el idioma del short, y no sale con palabras en español', () => {
  assert.deepEqual(declara(proyecto('"en"', {}, DICE)).escenas, [
    'sala · wide',
    'protagonista · medium',
    'protagonista · close-up',
    'cama · medium',
    'map'
  ])
  const espanol = ['sala · general', 'protagonista · medio', 'protagonista · primer', 'cama · medio', 'mapa']
  assert.deepEqual(declara(proyecto(undefined, {}, DICE)).escenas, espanol)
  const mala = declara(proyecto('"en"', { 'guion.md': 'Suscríbete' }, DICE))
  assert.ok(!mala.ok)
  assert.match(mala.dice, /guion\.md:1: «suscribete» .* escribe «subscribe»/)
})

// ——— Lo que se ve ———

const REMOTION = `
const React = require('react');
exports.staticFile = (s) => s;
exports.delayRender = () => 0;
exports.continueRender = () => {};
exports.useCurrentFrame = () => globalThis.__cuadro;
exports.AbsoluteFill = (p) => React.createElement('div', p);
exports.Audio = exports.ThreeCanvas = () => null;
exports.Sequence = (p) => p.children;
exports.useFrame = exports.useThree = () => {};
`
// three y el motor 3D: aquí no se dibuja nada. Cada clase de three que nombra la plantilla es la misma pieza vacía.
const CLASES = new Set(
  globSync('src/**/*.{ts,tsx}', { cwd: PLANTILLA }).flatMap((f) =>
    [...readFileSync(join(PLANTILLA, f), 'utf8').matchAll(/\bTHREE\.(\w+)/g)].map((m) => m[1])
  )
)
const TRES = `
const nada = new Proxy(function () {}, { get: (o, k) => (k in o ? o[k] : nada), apply: () => nada, construct: () => nada });
for (const c of ${JSON.stringify([...CLASES])}) exports[c] = nada;
exports.camaraPorPlanos = () => ({ pos: { distanceTo: () => 0 }, plano: { t: 0 }, indice: 0 });
exports.montar = () => ({ sujetos: {}, Mundo: () => null });
exports.Entorno = exports.Revisor = exports.Palo = () => null;
`
const ENTRADA = `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GRUPOS, Video } from './src/Video';
import { Patente } from './src/objetos';
export const cuadro = (f) => { globalThis.__cuadro = f; return renderToStaticMarkup(<Video />); };
export const grupos = GRUPOS.map((g) => g.palabras.map((w) => w[0]).join(' '));
export const inicios = GRUPOS.map((g) => g.a);
export const patente = () => {
  const pintado = [];
  const c = new Proxy({}, { get: (_, k) => k === 'canvas' ? {} : k === 'fillText' ? (t) => pintado.push(t) : () => ({ width: 1 }), set: () => true });
  globalThis.document = { createElement: () => ({ getContext: () => c }) };
  try { renderToStaticMarkup(<Patente pos={[0, 0, 0]} />); } finally { delete globalThis.document; }
  return pintado;
};
`
type Video = { cuadro: (f: number) => string; grupos: string[]; inicios: number[]; patente: () => string[] }

/** La plantilla con ese `idioma` y una voz que dice eso. */
async function plantilla(idioma?: string, dice = DICE): Promise<Video> {
  const deMentira: Plugin = {
    name: 'de-mentira',
    setup(b) {
      b.onResolve({ filter: /^(remotion|@remotion\/three|@react-three\/fiber)$/ }, () => ({
        path: 'remotion',
        namespace: 'falso'
      }))
      b.onResolve({ filter: /^three(\/|$)|^\.\/(motor|camara|dibujo|revisor|personaje)$/ }, () => ({
        path: 'tres',
        namespace: 'falso'
      }))
      b.onLoad({ filter: /.*/, namespace: 'falso' }, (a) => ({
        contents: { remotion: REMOTION, tres: TRES }[a.path],
        loader: 'js',
        resolveDir: REPO
      }))
    }
  }
  const r = await build({
    stdin: { contents: ENTRADA, resolveDir: proyecto(idioma, {}, dice), loader: 'tsx' },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    nodePaths: [join(REPO, 'node_modules')],
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
    plugins: [deMentira]
  })
  const salida = join(raiz, `plantilla-${hechos++}.cjs`)
  writeFileSync(salida, r.outputFiles[0].contents)
  return createRequire(import.meta.url)(salida)
}

/** Las palabras de cada grupo de subtítulos, como se ven. */
const vistos = (v: Video) =>
  v.inicios.map((s) =>
    [...v.cuadro(Math.round(s * 30) + 5).matchAll(/<span[^>]*>([^<]*)</g)].map((m) => m[1]).join(' ')
  )

test('en inglés, la plantilla pone `lang`, corta los subtítulos por sus signos y escribe sus palabras en inglés', async () => {
  const v = await plantilla('"en"')
  assert.match(v.cuadro(0), /^<div lang="en"/)
  assert.deepEqual(v.grupos, ['"Fake,"', 'said Dr. Smith.', 'What?', 'The U.S. sent', 'leaflets.'])
  assert.deepEqual(vistos(v), ['&quot;Fake&quot;', 'said Dr. Smith', 'What?', 'The U.S. sent', 'leaflets'])
  assert.deepEqual(v.patente(), ['PATENT', 'disposable syringe'])
})

test('sin `idioma`, o con «es-419», la plantilla escribe en español', async () => {
  const v = await plantilla()
  assert.doesNotMatch(v.cuadro(0), /lang=/)
  // «"Fake," said Dr.» no cabe en un renglón: «Dr.» baja con su apellido.
  assert.deepEqual(v.grupos, ['"Fake," said', 'Dr. Smith.', 'What?', 'The U.S. sent', 'leaflets.'])
  assert.deepEqual(vistos(v), ['&quot;Fake,&quot; said', 'Dr Smith', 'What?', 'The U.S sent', 'leaflets'])
  assert.deepEqual(v.patente(), ['PATENTE', 'jeringuilla desechable'])
  const explicito = await plantilla('"es-419"')
  for (let f = 0; f < 180; f += 10) assert.equal(explicito.cuadro(f), v.cuadro(f))
})

test('en español, `?` y `!` cierran un subtítulo y el punto de una abreviatura no', async () => {
  const grupos = async (dice: string) => (await plantilla(undefined, dice)).grupos
  for (const [dice, ...van] of [
    ['¿Qué? ¡Sí! Costó mil.', '¿Qué?', '¡Sí!', 'Costó mil.'],
    ['Dijo «¡no!» y salió. ¿Y “qué?” Nada.', 'Dijo «¡no!»', 'y salió.', '¿Y “qué?”', 'Nada.'],
    ['el Dr. García llega.', 'el Dr. García', 'llega.'],
    ['la Sra. Ruiz, doña de EE. UU. desde 1920.', 'la Sra. Ruiz,', 'doña de', 'EE. UU.', 'desde 1920.'],
    ['En EE. UU. nadie. En EE.UU. todos.', 'En EE. UU.', 'nadie.', 'En EE.UU. todos.'],
    ['John F. Kennedy murió a. C. o d. C. nunca.', 'John F. Kennedy', 'murió a. C.', 'o d. C.', 'nunca.'],
    ['a las 8 p. m. salió.', 'a las 8', 'p. m. salió.'],
    // Lo que se parece a una abreviatura y no lo es sigue cerrando: un siglo, un rey, unas siglas sin puntos, unos puntos.
    [
      'Carlos V. Siglo XX. La TV. No. Hay más... Sí, etc. Fin…',
      'Carlos V.',
      'Siglo XX.',
      'La TV.',
      'No.',
      'Hay más...',
      'Sí,',
      'etc.',
      'Fin…'
    ],
    // Y lo demás, como siempre: la coma y los dos puntos cierran; el punto y coma y las comillas tras el punto, no (aquí
    // corta antes de «cuatro», que en el mismo renglón no cabe).
    ['Mira: uno, dos; tres «cuatro.» cinco', 'Mira:', 'uno,', 'dos; tres', '«cuatro.»', 'cinco']
  ])
    assert.deepEqual(await grupos(dice), van)
})

test('un subtítulo no separa un tratamiento de su nombre ni deja una palabra corta sola al final', async () => {
  for (const [idioma, dice, ...van] of [
    ['"en"', 'He left with Dr. Jones.', 'He left with', 'Dr. Jones.'],
    ['"en"', 'She gave him food.', 'She gave', 'him food.'],
    [undefined, 'Vio a la Sra. Ruiz.', 'Vio a la', 'Sra. Ruiz.'],
    [undefined, 'Bruno levanta las manos.', 'Bruno levanta', 'las manos.'],
    // Una palabra larga se lee sola, y la de antes no se queda corta y sola por acompañar a otra.
    [undefined, 'Llevaba 3 días perdido.', 'Llevaba 3 días', 'perdido.'],
    [undefined, 'Es extraordinario eso.', 'Es', 'extraordinario', 'eso.']
  ] as [string | undefined, string, ...string[]][])
    assert.deepEqual((await plantilla(idioma, dice)).grupos, van)
})
