/**
 * El idioma de un video explicativo (`idioma` de su momentos.json). Se empaqueta la plantilla de verdad con lo que dibuja
 * (Remotion, three, Phosphor) de mentira, y se lee el HTML de sus cuadros: cifras, `lang` y palabras fijas. Lo de Python
 * (`hacer.py --revisa`, subtitulos.py, marca.py) corre tal cual, sin voz, sin modelos y sin red.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { build, type Plugin } from 'esbuild'
import { pythonDelSistema } from './medios.ts'

const REPO = join(import.meta.dirname, '..')
const SKILL = join(REPO, 'skills', 'video-explicativo')
const raiz = mkdtempSync(join(tmpdir(), 'hermit-explicativo-idioma-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

// ——— La plantilla, sin dibujar ———

const REMOTION = `
const React = require('react');
const paso = (v, e, s, o = {}) => {
  let i = 1;
  while (i < e.length - 1 && v > e[i]) i++;
  let t = (v - e[i - 1]) / (e[i] - e[i - 1] || 1);
  if (o.extrapolateLeft === 'clamp') t = Math.max(0, t);
  if (o.extrapolateRight === 'clamp') t = Math.min(1, t);
  return s[i - 1] + (s[i] - s[i - 1]) * t;
};
const curva = () => (t) => t;
exports.Easing = { bezier: curva, in: curva, out: curva, inOut: curva, cubic: 0, quad: 0 };
exports.interpolate = paso;
exports.interpolateColors = (v, e, s) => (v >= e[e.length - 1] ? s[s.length - 1] : s[0]);
exports.spring = ({ frame }) => Math.max(0, Math.min(1, frame / 10));
exports.staticFile = (s) => s;
exports.delayRender = () => 0;
exports.continueRender = () => {};
exports.useCurrentFrame = () => globalThis.__cuadro;
exports.useVideoConfig = () => ({ fps: 30, durationInFrames: 1, width: 1080, height: 1920 });
exports.AbsoluteFill = (p) => React.createElement('div', p);
exports.Img = (p) => React.createElement('img', p);
exports.Audio = () => null;
exports.Sequence = exports.Freeze = (p) => p.children;
exports.measureText = ({ text, fontSize }) => ({ width: text.length * fontSize * 0.5 });
exports.loadFont = () => ({ fontFamily: 'letra', waitUntilDone: () => Promise.resolve() });
`
const MUNDO = `
const React = require('react');
exports.K = 1000;
exports.CamaraContexto = React.createContext(null);
exports.useCamara = exports.camaraDe = () => ({});
exports.rapidezDe = () => 0;
exports.proyectar = () => ({ x: 0, y: 0, prof: 6 });
exports.vistaEn = () => ({ pos: { x: 0, y: 0, z: 6 } });
exports.planosDe = () => [];
exports.encuadra = () => ({ d: 6 });
exports.Mundo = exports.Escena3D = () => null;
exports.MODELOS = exports.PIEZAS = exports.CAJAS = {};
exports.FRENTES = new Set();
`
const ICONOS =
  'ArrowFatUp ChatCircle Check Globe InstagramLogo Link TelegramLogo TiktokLogo User WhatsappLogo XLogo YoutubeLogo Newspaper'
const PHOSPHOR = `
const React = require('react');
for (const n of '${ICONOS}'.split(' ')) exports[n] = () => React.createElement('svg', { 'data-icono': n });
`
/** Lo que se lee: el video entero en un cuadro, una pieza suelta del kit y las etiquetas que van al Editor. */
const ENTRADA = `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Cuadro } from './src/Video';
import { etiqueta, PASOS } from './src/director/guion';
import * as tarjetas from './src/piezas/tarjetas';
import * as reddit from './src/piezas/reddit';
import * as ui from './src/piezas/ui';
import * as comun from './src/escenas/comun';
const piezas = { ...tarjetas, ...reddit, ...ui, ...comun };
const html = (nodo, f) => { globalThis.__cuadro = f; return renderToStaticMarkup(nodo); };
export const cuadro = (f) => html(<Cuadro />, f);
export const pieza = (nombre, props, f = 1000) => html(React.createElement(piezas[nombre], props, 'x'), f);
export const etiquetas = PASOS.filter((p) => p.tarjeta).map((p) => etiqueta(p.tarjeta));
export const desde = PASOS.map((p) => p.desde);
`

type Datos = Record<string, unknown>
type Video = {
  cuadro: (f: number) => string
  pieza: (nombre: string, props: Datos, f?: number) => string
  etiquetas: string[]
  desde: number[]
}
let hechos = 0

/** La plantilla con estos momentos.json y marca.json, y una voz que dice `guion` a tres palabras por segundo. */
async function plantilla(momentos: Datos, guion = 'uno dos tres', marca: Datos = {}): Promise<Video> {
  const palabras = guion.split(' ').map((w, i) => ({ w, s: i / 3, e: (i + 1) / 3 }))
  const datos: Record<string, Datos> = {
    momentos: { cosas: {}, momentos: [], ...momentos },
    marca: { red: 'ninguna', nombre: '', personaje: 'ninguno', ...marca },
    personaje: { poses: {}, anclas: {} },
    formato: { formato: 'vertical' },
    voz: { duracion: palabras.length / 3, palabras, frases: [], boca: [] }
  }
  const deMentira: Plugin = {
    name: 'de-mentira',
    setup(b) {
      b.onResolve({ filter: /^(remotion|@remotion\/.*)$/ }, () => ({ path: 'remotion', namespace: 'falso' }))
      b.onResolve({ filter: /^@phosphor-icons\// }, () => ({ path: 'phosphor', namespace: 'falso' }))
      b.onResolve({ filter: /^three$|\/(camara|encuadra|Mundo|Escena3D|modelos)$|\/modelos\// }, () => ({
        path: 'mundo',
        namespace: 'falso'
      }))
      b.onResolve({ filter: /\/datos\/\w+\.json$/ }, (a) => ({ path: basename(a.path, '.json'), namespace: 'datos' }))
      b.onLoad({ filter: /.*/, namespace: 'datos' }, (a) => ({
        contents: JSON.stringify(datos[a.path]),
        loader: 'json'
      }))
      b.onLoad({ filter: /.*/, namespace: 'falso' }, (a) => ({
        contents: { remotion: REMOTION, phosphor: PHOSPHOR, mundo: MUNDO }[a.path],
        loader: 'js',
        resolveDir: REPO
      }))
      // El cuadro va detrás de la carga de las fuentes, que aquí no hay: se lee directo.
      b.onLoad({ filter: /[\\/]src[\\/]Video\.tsx$/ }, (a) => ({
        contents: readFileSync(a.path, 'utf8').replace('const Cuadro:', 'export const Cuadro:'),
        loader: 'tsx'
      }))
    }
  }
  const r = await build({
    stdin: { contents: ENTRADA, resolveDir: join(SKILL, 'plantilla'), loader: 'tsx' },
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

// ——— Un proyecto de verdad, en inglés ———

const CIERRE = 'For more like this, follow me on Instagram.'
const GUION = `The text looks real. It fools sixty-nine percent of people. Once you click, one point five million dollars are gone. Don't click. ${CIERRE}`

const valido = () => ({
  idioma: 'en',
  titular: 'The $1.5 million text',
  portada_titulo: 'Is your bank texting?',
  sin_fotos: 'es una prueba',
  contador: { nota: 'accounts emptied', prefijo: '$' },
  cosas: { moneda: { modelo: 'moneda', props: { texto: 'BANK' } } },
  momentos: [
    { palabra: 'The text', cosa: 'moneda', cuenta: 1234 },
    {
      palabra: 'sixty-nine percent',
      tarjeta: { tipo: 'cifra', valor: '69%', nota: 'clicked it', fuente: 'Bank test · 2025' } as Datos
    },
    {
      palabra: 'one point five',
      cuenta: 12500,
      tarjeta: { tipo: 'cifra', valor: '$12,500', nota: 'per person' } as Datos
    }
  ]
})
type Momentos = ReturnType<typeof valido>

const python = (cwd: string, ...args: string[]) => {
  const r = spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', ...args], { cwd, encoding: 'utf8' })
  // En Windows, Python imprime \r\n.
  return { ok: r.status === 0, dice: (r.stdout + r.stderr).replaceAll('\r\n', '\n') }
}

/** `hacer.py --revisa` en un proyecto con esto: lo que contesta, sin voz ni render. */
function revisa(momentos: Datos, { guion = GUION, cierre = {}, viejo = false } = {}) {
  const card = join(raiz, `card-${hechos++}`)
  const proyecto = join(card, 'proyecto')
  const archivos: Record<string, string> = {
    '../marca.json': JSON.stringify({
      cierre: { red: 'instagram', nombre: '@a', frase: CIERRE, frase_en: CIERRE, ...cierre }
    }),
    'remotion.config.ts': '',
    '.listo': '',
    'guion.md': `# The fake text\nCorte de datos: 5 nov 2026\n\n${guion}\n`,
    'momentos.json': JSON.stringify(momentos),
    'src/datos/personaje.json': '{"poses": {}, "anclas": {}}',
    ...(viejo ? {} : { 'src/idioma.ts': '' })
  }
  for (const [ruta, texto] of Object.entries(archivos)) {
    mkdirSync(dirname(join(proyecto, ruta)), { recursive: true })
    writeFileSync(join(proyecto, ruta), texto)
  }
  return python(proyecto, join(SKILL, 'scripts', 'hacer.py'), '--revisa')
}

/** El de siempre, con algo cambiado. */
function con(cambia: (m: Momentos) => void) {
  const m = valido()
  cambia(m)
  return m
}

test('un proyecto en inglés bien escrito pasa la revisión', () => {
  const r = revisa(valido())
  assert.match(r.dice, /^✓ momentos\.json bien/)
  assert.ok(r.ok)
})

test('una palabra fija o una cifra en español no pasa: dice dónde está y qué escribir', () => {
  const casos: [(m: Momentos) => void, string, string, string][] = [
    [(m) => (m.titular = 'Suscríbete ya'), 'titular', 'suscribete', 'subscribe'],
    [(m) => (m.portada_titulo = '¿Is it real?'), 'portada_titulo', '¿', 'comillas “ ”, y ? y ! solo al final'],
    [(m) => (m.contador.nota = 'en mi perfil'), 'contador.nota', 'en mi perfil', 'on my profile'],
    [(m) => (m.cosas.moneda.props.texto = 'LISTO'), 'cosas.moneda.props.texto', 'listo', 'done']
  ]
  const cifras: [string, string, string, string][] = [
    ['valor', '69 %', '69 %', '69%'],
    ['valor', '3,5', '3,5', '3.5'],
    ['valor', '31 155', '31 155', '31,155'],
    ['valor', '1.234.567,8', '1.234.567,8', '1,234,567.8'],
    ['valor', '8 €', '8 €', '€8'],
    ['valor', '$500 mil', '500 mil', 'thousand» o «K'],
    ['nota', '3 mil millones', '3 mil millones', 'billion'],
    ['nota', 'el 5 por ciento', 'por ciento', 'percent'],
    ['fuente', 'Bank test · 4 de julio de 2026', '4 de julio de 2026', 'July 4, 2026'],
    ['nota', 'Miércoles', 'miercoles', 'Wednesday']
  ]
  for (const [campo, texto, dice, va] of cifras)
    casos.push([
      (m) => Object.assign(m.momentos[1].tarjeta ?? {}, { [campo]: texto }),
      `momentos[1].tarjeta.${campo}`,
      dice,
      va
    ])
  const probar = (m: Momentos, donde: string, dice: string, va: string) => {
    const r = revisa(m)
    assert.ok(!r.ok, `${donde}: «${dice}» pasó`)
    const linea = `${donde}: «${dice}» está en español y el video va en inglés: escribe «${va}»`
    assert.equal(r.dice.trim(), `✗ momentos.json:\n  ${linea}`)
  }
  for (const [cambia, donde, dice, va] of casos) probar(con(cambia), donde, dice, va)

  const hablado = revisa(valido(), { guion: GUION.replace("Don't click.", 'Mándaselo a tu tía.') })
  assert.match(hablado.dice, /guion\.md: «mandaselo» está en español .* escribe «send this to»/)
})

test('solo cuentan palabras fijas enteras: un nombre propio, una palabra inglesa o un id no fallan', () => {
  const r = revisa(
    con((m) => {
      m.contador.nota = 'mil-spec milk, Millsap'
      m.momentos[1].tarjeta = {
        tipo: 'prueba',
        icono: undefined,
        fuente: 'Secretaría de Salud, Avenida 9 de Julio · 2025',
        antes: 'Domingo Julio ate mayo on 5 de Mayo Street: ',
        frase: 'a listote of 3, 4 and 1.234 Entrares'
      }
    })
  )
  assert.match(r.dice, /^✓/)
})

test('una palabra de botón solo cuenta si es todo el texto de un campo, y «mil», si acaba en ella', () => {
  const r = revisa(
    con((m) => {
      m.contador.nota = "Sal's Listo Tacos"
      m.momentos[1].tarjeta = { tipo: 'cifra', valor: '69%', nota: '5 mil thick', fuente: 'Seguir Bank' }
    }),
    { guion: GUION.replace("Don't click.", "Don't click at Sal's Listo Tacos. The plastic is 5 mil thick. Entrar.") }
  )
  assert.match(r.dice, /^✓/)
  for (const [texto, va] of [
    ['¡Listo!', 'done'],
    ['ENTRAR', 'visit'],
    ['Seguir', 'follow'],
    ['siguiendo', 'following'],
    ['Suscrito', 'subscribed']
  ])
    assert.match(revisa(con((m) => (m.contador.nota = texto))).dice, new RegExp(`contador\\.nota: .* escribe «${va}»`))
})

test('un idioma que no hay para y dice qué escribir, en la revisión y en la plantilla', async () => {
  const r = revisa({ ...valido(), idioma: 'ingles' })
  assert.ok(!r.ok)
  assert.match(r.dice, /`idioma` es "ingles": escribe "en" \(inglés\) o "es-419" \(español\), o quítalo/)
  await assert.rejects(plantilla({ idioma: 'ingles' }), /`idioma` es "ingles"\. Escribe "en"/)
})

test('un proyecto de antes del inglés no sigue en inglés con su plantilla en español', () => {
  assert.match(revisa(valido(), { viejo: true }).dice, /^✗ Este proyecto es de antes del inglés/)
})

test('el cierre en inglés es `frase_en` de la marca; sin ella para y dice cómo guardarla', () => {
  const enEspanol = 'Si quieres más así, sígueme en Instagram.'
  assert.match(revisa(valido(), { cierre: { frase: enEspanol, frase_en: CIERRE } }).dice, /^✓/)
  // Aunque el guion acabe con la de siempre: no sigue con ella en silencio.
  for (const [frase, guion] of [
    ['Mañana te cuento otra.', GUION.replace(CIERRE, 'Mañana te cuento otra.')],
    [CIERRE, GUION]
  ])
    assert.match(
      revisa(valido(), { guion, cierre: { frase, frase_en: undefined } }).dice,
      /^✗ La marca no tiene frase de cierre en inglés.*marca\.py guardar '\{"cierre": \{"frase_en": "…"\}\}'/
    )
  // En español, el aviso de siempre.
  const { idioma: _, ...espanol } = valido()
  const r = revisa(espanol, { cierre: { frase: enEspanol, frase_en: CIERRE } })
  assert.equal(r.dice.trim(), `✗ El guion no termina con la frase de la marca: «${enEspanol}»`)
})

test('guardar la marca no pierde `frase_en`', () => {
  const card = join(raiz, 'marca')
  mkdirSync(card)
  for (const cierre of [{ red: 'x', frase: 'Sígueme.', frase_en: CIERRE }, { red: 'instagram' }, { nombre: '@b' }])
    assert.ok(python(card, join(SKILL, 'scripts', 'marca.py'), 'guardar', JSON.stringify({ cierre })).ok)
  assert.deepEqual(JSON.parse(readFileSync(join(card, 'marca.json'), 'utf8')).cierre, {
    red: 'instagram',
    frase: 'Sígueme.',
    frase_en: CIERRE,
    nombre: '@b'
  })
})

test('los subtítulos en inglés llevan sus cifras y sus comillas; «once» no es un 11', () => {
  const carpeta = join(raiz, 'subtitulos')
  mkdirSync(carpeta)
  const lineas = (guion: string, momentos?: Datos) => {
    writeFileSync(join(carpeta, 'guion.md'), `# T\nCorte de datos: hoy\n${guion}\n`)
    if (momentos) writeFileSync(join(carpeta, 'momentos.json'), JSON.stringify(momentos))
    const r = python(carpeta, join(SKILL, 'scripts', 'subtitulos.py'), '--pisa')
    assert.ok(r.ok, r.dice)
    return readFileSync(join(carpeta, 'subtitulos.txt'), 'utf8').trim().split('\n').slice(1)
  }
  // Sin momentos.json todavía, y con uno sin `idioma`: español.
  const espanol = ['«Pagó 11,000=once_mil»?', 'El 69%=sesenta_y_nueve_por_ciento cae.']
  const guion = '"Pagó once mil"? El sesenta y nueve por ciento cae.'
  assert.deepEqual(lineas(guion), espanol)
  assert.deepEqual(lineas(guion, {}), espanol)

  assert.deepEqual(
    lineas(
      [
        'Once it fools sixty-nine percent, you pay.',
        '"Never," said Dr. Smith.',
        'The U.S. lost one point five million dollars!',
        'In nineteen eighty-four, two people left at seven forty.',
        'By twenty twenty-six, twelve thousand five hundred cards.',
        'It was the most expensive thing in the house.',
        'The twenty-first cost a hundred dollars.'
      ].join(' '),
      { idioma: 'en' }
    ),
    [
      'Once it fools 69%=sixty-nine_percent, you pay.',
      '“Never,” said Dr. Smith.',
      'The U.S. lost $1.5_million=one_point_five_million_dollars!',
      'In 1984=nineteen_eighty-four, two people left at 7:40=seven_forty.',
      'By 2026=twenty_twenty-six, 12,500=twelve_thousand_five_hundred cards.',
      'It was the most expensive thing',
      'in the house.',
      'The twenty-first cost $100=a_hundred_dollars.'
    ]
  )
})

test('una cifra en inglés no se corta por la mitad: una década va entera, y lo que no es un número, en letra', () => {
  const carpeta = join(raiz, 'decadas')
  mkdirSync(carpeta)
  writeFileSync(join(carpeta, 'momentos.json'), '{"idioma": "en"}')
  // Cada frase cabe en un renglón, así que sale como está escrita aquí.
  const frases = [
    'In the 1990s=nineteen_nineties.',
    "The 1980s=nineteen_eighties' best.",
    'The 2020s=twenty_twenties, so far.',
    'The 1800s=eighteen_hundreds.',
    'Back in the twenties.',
    "The nineteen ninety's look.",
    'Fifteen twenties in cash.',
    'Ten and a half million.',
    'One hundred and first.',
    'The twenty first of May.',
    'Open twenty-four seven.',
    'Two hundred thousandths.',
    'Ten point twenty-five.',
    'About thirty something.',
    'In 1984=nineteen_eighty-four two left.',
    'Wait 10=ten seconds.'
  ]
  const dichas = frases.map((f) => f.replace(/\S+=(\S+)/g, (_, d) => d.replace(/_/g, ' ')))
  writeFileSync(join(carpeta, 'guion.md'), `# T\n${dichas.join(' ')}\n`)
  assert.ok(python(carpeta, join(SKILL, 'scripts', 'subtitulos.py'), '--pisa').ok)
  assert.deepEqual(readFileSync(join(carpeta, 'subtitulos.txt'), 'utf8').trim().split('\n').slice(1), frases)
})

// ——— Lo que se ve ———

const DICE = `The text looks real It fools sixty-nine percent of people Once you click one point five million dollars are gone Don't click For more like this follow me on Instagram`
/** Los textos de un HTML, sin sus etiquetas. */
const textos = (html: string) =>
  html
    .split(/<[^>]*>/)
    .filter(Boolean)
    .join('|')
const REDES = ['telegram', 'whatsapp', 'instagram', 'tiktok', 'youtube', 'x', 'web']
/** Las piezas del kit que escriben algo por su cuenta. */
const kit = (v: Video) => ({
  calendario: textos(v.pieza('Calendario', { fechas: [[0, '2026-09-02']] })),
  barras: textos(v.pieza('Barras', { filas: [{ etiqueta: 'a', valor: 1234.5, color: '#fff', en: 0 }] })),
  votos: [900, 5285, 1_200_000].map((n) =>
    textos(v.pieza('Post', { sub: 'r/a', fecha: '', votos: [0, 1, n] }))
      .split('|')
      .at(-1)
  ),
  // Antes y después de pulsar.
  redes: REDES.map((red) =>
    [1, 99]
      .map((f) => textos(v.pieza('TarjetaCierre', { red, clic: 50, nombre: '@a' }, f)).replace('@a|', ''))
      .join(' > ')
  ),
  perfil: textos(v.pieza('Canal', { pero: 0, unete: 10, enlace: 20 }, 60))
    .split('|')
    .at(-1)
})
const conIconos = (idioma?: string) => ({
  ...valido(),
  idioma,
  momentos: [...valido().momentos, { palabra: "Don't", tarjeta: { tipo: 'iconos', iconos: ['Link', 'Globe'] } }]
})
const marca = { red: 'instagram', nombre: '@a' }

test('en inglés, la plantilla escribe las cifras, el `lang` y sus palabras fijas en inglés', async () => {
  const v = await plantilla(conIconos('en'), DICE, marca)
  const [, , cifra, iconos] = v.desde
  assert.match(v.cuadro(0), /^<div lang="en"/)
  // El titular no pierde el punto del 1.5.
  assert.match(textos(v.cuadro(12)), /THE\|\$1\.5\|MILLION\|TEXT/)
  assert.match(textos(v.cuadro(cifra + 40)), /\$12,500/)
  assert.match(textos(v.cuadro(iconos + 60)), /accounts emptied\|\$12,500/)
  assert.equal(v.etiquetas.at(-1), '2 icons')
  assert.deepEqual(kit(v), {
    calendario: 'SEPTEMBER|2026|2|WEDNESDAY',
    barras: 'a|1,234.5',
    votos: ['900', '5.3K', '1.2M'],
    redes: [
      'Telegram channel|JOIN > Telegram channel|JOINED',
      'WhatsApp channel|FOLLOW > WhatsApp channel|FOLLOWING',
      'on Instagram|FOLLOW > on Instagram|FOLLOWING',
      'on TikTok|FOLLOW > on TikTok|FOLLOWING',
      'on YouTube|SUBSCRIBE > on YouTube|SUBSCRIBED',
      'on X|FOLLOW > on X|FOLLOWING',
      'VISIT > DONE'
    ],
    perfil: 'on my profile'
  })
  // Una cifra corre hasta como se escribió; un año no corre.
  for (const [valor, alEntrar] of [
    ['$1.5 million', '$1.5 million'],
    ['$14.5 million', '$0.0 million'],
    ['1,234,567', '0'],
    ['1980s', '1980s'],
    ['24/7', '24/7']
  ]) {
    const m = { idioma: 'en', momentos: [{ palabra: 'The', tarjeta: { tipo: 'cifra', valor } }] }
    const corre = await plantilla(m, DICE)
    assert.equal(textos(corre.cuadro(1)).split('|')[0], alEntrar)
    assert.equal(textos(corre.cuadro(60)).split('|')[0], valor)
  }
})

test('sin `idioma`, o con «es-419», la plantilla sigue escribiendo lo mismo que siempre', async () => {
  const v = await plantilla(conIconos(), DICE, marca)
  assert.doesNotMatch(v.cuadro(0), /lang=/)
  assert.equal(v.etiquetas.at(-1), '2 íconos')
  assert.deepEqual(kit(v), {
    calendario: 'SEPTIEMBRE|2026|2|MIÉRCOLES',
    barras: 'a|1234.5',
    votos: ['900', '5.3 mil', '1200.0 mil'],
    redes: [
      'canal de Telegram|UNIRME > canal de Telegram|TE UNISTE',
      'canal de WhatsApp|UNIRME > canal de WhatsApp|TE UNISTE',
      'en Instagram|SEGUIR > en Instagram|SIGUIENDO',
      'en TikTok|SEGUIR > en TikTok|SIGUIENDO',
      'en YouTube|SUSCRIBIRME > en YouTube|SUSCRITO',
      'en X|SEGUIR > en X|SIGUIENDO',
      'ENTRAR > LISTO'
    ],
    perfil: 'en mi perfil'
  })
  const explicito = await plantilla(conIconos('es-419'), DICE, marca)
  for (let f = 0; f < 300; f += 10) assert.equal(explicito.cuadro(f), v.cuadro(f))
})

/** Lo que se lee en la cifra de esta tarjeta, a tantos cuadros de que entra: al correr, a mitad y ya quieta. */
async function cifraEn(idioma: string | undefined, tarjeta: Datos, cuadros = [1, 8, 60]) {
  const v = await plantilla({ idioma, momentos: [{ palabra: 'The', tarjeta: { tipo: 'cifra', ...tarjeta } }] }, DICE)
  return cuadros.map((f) => textos(v.cuadro(v.desde[0] + f)).split('|')[0])
}

test('una cifra acaba siempre como se escribió, y a medio camino lleva sus mismos signos', async () => {
  const casos: [string | undefined, string, string | null][] = [
    // El idioma, la escrita, y con qué empieza si corre (null: quieta).
    [undefined, '$12,500', '$0'],
    [undefined, '1,234,567', '0'],
    [undefined, '31 155', '0'],
    [undefined, '31\u00a0155', '0'],
    [undefined, '$14.5 M', '$0.0 M'],
    [undefined, '14,5 %', '0,0 %'],
    [undefined, '$1,234.50', '$0.00'],
    [undefined, '10 000,5', '0,0'],
    [undefined, '600+', '0+'],
    [undefined, '12500', '0'],
    [undefined, '-40 °C', '-0 °C'],
    // Un dígito, un año o lo que no es una cifra; y lo que se puede leer de dos maneras.
    [undefined, '3,5 %', null],
    [undefined, '1781', null],
    [undefined, '24/7', null],
    [undefined, '0,500', null],
    [undefined, '007', null],
    [undefined, '0012', null],
    [undefined, '12.500', null],
    [undefined, '1.234.567', null],
    [undefined, '1,234,5', null],
    ['en', '$12,500', '$0'],
    ['en', '12500', '0'],
    ['en', '1984', null],
    ['en', '0012', null],
    ['en', '31 155', null]
  ]
  for (const [idioma, valor, empieza] of casos) {
    const [entra, mitad, final] = await cifraEn(idioma, { valor })
    assert.equal(final, valor)
    assert.equal(entra, empieza ?? valor)
    // A medio camino no hay más letras que en la escrita, ni un signo que no traiga.
    assert.ok(mitad.length <= valor.length, `${valor}: ${mitad}`)
    assert.deepEqual(
      [...mitad].filter((c) => /\D/.test(c) && !valor.includes(c)),
      []
    )
    if (empieza) assert.notEqual(mitad, valor)
  }
})

test('con `cuenta`, la cifra corre de su primer número a `valor`, y acaba como se escribió', async () => {
  const casos: [Datos, string, string][] = [
    // La tarjeta, con qué empieza y en qué acaba.
    [{ valor: '$200', cuenta: [0, 200] }, '$0', '$200'],
    [{ valor: '200', cuenta: [0, 200], prefijo: '$', sufijo: ' al mes' }, '$0 al mes', '$200 al mes'],
    [{ valor: '$200', cuenta: [0, 200], prefijo: '$' }, '$0', '$200'],
    [{ valor: '0', cuenta: [200, 0] }, '200', '0'],
    [{ valor: '$12 500', cuenta: [20000, 12500] }, '$20 000', '$12 500'],
    [{ valor: '3,5 %', cuenta: [9, 3.5] }, '9,0 %', '3,5 %'],
    [{ valor: '2026', cuenta: [1990, 2026] }, '1990', '2026'],
    [{ valor: '-40 °C', cuenta: [20, -40] }, '20 °C', '-40 °C'],
    [{ valor: '−$1,500', cuenta: [0, -1500] }, '$0', '−$1,500'],
    [{ valor: '5', cuenta: [-10, 5] }, '-10', '5'],
    // La de `cuenta` es otra, o `valor` no es una cifra: quieta.
    [{ valor: '$200', cuenta: [0, 300] }, '$200', '$200'],
    [{ valor: 'Cero', cuenta: [200, 0] }, 'Cero', 'Cero'],
    // Sin `valor`, la de `cuenta`, con los signos del idioma.
    [{ valor: '', cuenta: [0, 12500], prefijo: '$' }, '$0', '$12,500']
  ]
  for (const [tarjeta, empieza, acaba] of casos) {
    // Llega en el cuadro 26 y ahí se queda.
    const [entra, llega, final] = await cifraEn(undefined, tarjeta, [1, 26, 60])
    assert.deepEqual([entra, llega, final], [empieza, acaba, acaba])
  }
})

test('el titular solo pierde los signos de las puntas de cada palabra', async () => {
  const titular = async (texto: string, idioma?: string) => {
    const v = await plantilla({ idioma, titular: texto }, 'uno dos tres cuatro cinco seis siete')
    return textos(v.cuadro(25)).split('|')
  }
  const casos: [string, string[]][] = [
    ['«Perdió $1.5 millones», dijo.', ['PERDIÓ', '$1.5', 'MILLONES', 'DIJO']],
    ['¿Sube 3,5? ¡Sí: $12,500!', ['SUBE', '3,5', 'SÍ', '$12,500']],
    ['A las 10:30, .5 más...', ['A', 'LAS', '10:30', '.5', 'MÁS']],
    ['EE.UU. a las 5 a.m.', ['EE.UU.', 'A', 'LAS', '5', 'A.M.']]
  ]
  for (const [texto, palabras] of casos) assert.deepEqual((await titular(texto)).slice(0, palabras.length), palabras)
  assert.deepEqual((await titular('The U.S. lost “$1.5M”.', 'en')).slice(0, 4), ['THE', 'U.S.', 'LOST', '$1.5M'])
})
