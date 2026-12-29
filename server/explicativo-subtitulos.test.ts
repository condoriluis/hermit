/**
 * Los subtítulos del explicativo se leen: la frase entera desde su primera palabra, sin transparencia y a 4,5 a 1 o más
 * sobre su fondo, diga la voz lo que diga. Se dibuja la pieza de verdad (`Subtitulos.tsx`), sin navegador.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { build } from 'esbuild'
import { linea, proyecto, REPO } from './pruebas-explicativo/proyecto.ts'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-explicativo-subtitulos-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

/** Lo que usa la pieza de Remotion: el cuadro, la letra (a medio em por carácter) y las curvas. */
const REMOTION = `
const c = { f: 0 }; globalThis.__cuadro = c;
exports.useCurrentFrame = () => c.f;
exports.staticFile = (s) => s;
exports.Img = 'img';
exports.Easing = { bezier: () => (t) => t, inOut: (x) => x, cubic: (t) => t };
exports.spring = () => 1;
exports.interpolate = (v, [a, ...r], y) => { const b = r.at(-1); const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return y[0] + (y.at(-1) - y[0]) * t; };
exports.interpolateColors = (v, x, y) => (v < 0.5 ? y[0] : y.at(-1));
exports.measureText = ({ text, fontSize }) => ({ width: text.length * fontSize * 0.5 });
exports.loadFont = () => ({ fontFamily: 'letra', waitUntilDone: () => Promise.resolve() });
`
const ENTRADA = `
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Subtitulos } from './src/piezas/Subtitulos';
import { EdicionContexto } from './src/edicion-viva';
export { contraste } from './src/aspecto';
export { cuadro, FRASES, PALABRAS } from './src/tiempo';
export const dibuja = (f, texto, fondo, ed = {}) => {
  globalThis.__cuadro.f = f;
  return renderToStaticMarkup(createElement(EdicionContexto.Provider, { value: ed }, createElement(Subtitulos, { texto, fondo, tenue: '#8a8a8a' })));
};
`
type Palabra = { i: number; t: string; caja: boolean }
type Pieza = {
  contraste: (a: string, b: string) => number
  cuadro: (s: number) => number
  FRASES: { palabras: Palabra[] }[]
  PALABRAS: { s: number }[]
  dibuja: (f: number, texto: string, fondo: string, ed?: object) => string
}

let hechas = 0
async function pieza(letras: string, luz: string, formato: 'vertical' | 'horizontal' = 'vertical'): Promise<Pieza> {
  const dir = proyecto(raiz, `p${hechas++}`, 'corta', {
    formato,
    cambia: (m) => {
      m.aspecto = { ...(m.aspecto as object), letras }
      m.paleta = { ...(m.paleta as object), luz }
    }
  })
  linea(dir)
  const r = await build({
    stdin: { contents: ENTRADA, resolveDir: dir, loader: 'tsx' },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    logLevel: 'silent',
    jsx: 'automatic',
    nodePaths: [join(REPO, 'node_modules')],
    plugins: [
      {
        name: 'sin-remotion',
        setup(b) {
          b.onResolve({ filter: /^(remotion|@remotion\/.*)$/ }, () => ({ path: 'remotion', namespace: 'falso' }))
          b.onResolve({ filter: /\/(iconos|comun)$/ }, () => ({ path: 'iconos', namespace: 'falso' }))
          b.onLoad({ filter: /.*/, namespace: 'falso' }, (a) => ({
            contents: a.path === 'remotion' ? REMOTION : 'exports.esIcono = () => true; exports.Glifo = () => null',
            loader: 'js'
          }))
        }
      }
    ]
  })
  const salida = join(dir, 'pieza.cjs')
  writeFileSync(salida, r.outputFiles[0].contents)
  return createRequire(import.meta.url)(salida)
}

type Escrita = { t: string; color: string; opacidad: number }
const escritas = (html: string): Escrita[] =>
  [...html.matchAll(/<span style="([^"]*)">([^<]*)<\/span>/g)].map(([, estilo, t]) => ({
    t,
    color: /(?:^|;)color:([^;]+)/.exec(estilo)?.[1] ?? '',
    opacidad: Number(/opacity:([^;]+)/.exec(estilo)?.[1] ?? 1)
  }))

const LETRAS = ['redonda', 'cartel', 'prensa', 'maquina', 'pincel']
// La luz de noche sobre un fondo claro y la clara sobre uno oscuro: donde se perdía.
const FONDOS: [string, string][] = [
  ['#ffffff', '#0e1c2b'],
  ['#111111', '#dfe8e6'],
  ['#111111', '#f9f9f9'],
  ['#ffffff', '#4b2a63']
]

test('la frase se ve entera desde su primera palabra, y ninguna palabra se apaga', async () => {
  for (const formato of ['vertical', 'horizontal'] as const) {
    const p = await pieza('cartel', '#ffb347', formato)
    let vistas = 0
    for (const [n, fr] of p.FRASES.entries()) {
      const de = p.cuadro(p.PALABRAS[fr.palabras[0].i].s)
      const sigue = p.FRASES[n + 1]
      const a = sigue ? p.cuadro(p.PALABRAS[sigue.palabras[0].i].s) - 2 : de + 40
      for (let f = de + 5; f < a; f += 3) {
        const van = escritas(p.dibuja(f, '#ffffff', '#0e1c2b'))
        const dice = van.map((w) => w.t)
        for (const w of fr.palabras) assert.ok(dice.includes(w.t), `cuadro ${f}: falta «${w.t}» de «${dice.join(' ')}»`)
        for (const w of van) assert.equal(w.opacidad, 1, `cuadro ${f}: «${w.t}» a ${w.opacidad}`)
        vistas++
      }
    }
    assert.ok(vistas > 200)
  }
})

test('toda palabra se lee a 4,5 a 1 sobre su fondo, y la que se dice se distingue', async () => {
  for (const [k, letras] of LETRAS.entries()) {
    const p = await pieza(letras, ['#ffb347', '#1b2a6b', '#7fd1b9', '#d11f3a', '#ffe08a'][k])
    for (const [texto, fondo] of FONDOS)
      for (const fr of p.FRASES.slice(0, 12)) {
        const marcada = new Set(fr.palabras.filter((w) => w.caja).map((w) => w.t))
        for (const w of fr.palabras) {
          const van = escritas(p.dibuja(p.cuadro(p.PALABRAS[w.i].s) + 5, texto, fondo))
          for (const v of van) {
            if (marcada.has(v.t)) continue // va sobre su marca: el test de abajo
            assert.ok(p.contraste(v.color, fondo) >= 4.5, `${letras}, ${fondo}: «${v.t}» ${v.color}`)
          }
          const normales = new Set(van.filter((v) => !marcada.has(v.t)).map((v) => v.color))
          if (!marcada.has(w.t) && van.length > marcada.size + 1)
            assert.equal(normales.size, 2, `«${w.t}» no se distingue`)
        }
      }
  }
})

test('la palabra marcada se lee también sobre su caja, su placa o su tinta', async () => {
  for (const [k, letras] of LETRAS.entries())
    for (const luz of ['#ffb347', '#1b2a6b']) {
      const p = await pieza(letras, luz)
      const fr = p.FRASES.find((x) => x.palabras.some((w) => w.caja))!
      const w = fr.palabras.find((x) => x.caja)!
      for (const [texto, fondo] of FONDOS) {
        const html = p.dibuja(p.cuadro(p.PALABRAS[w.i].s) + 8, texto, fondo)
        const suya = escritas(html).find((v) => v.t === w.t)!
        // Lo que hay detrás: una placa o una tinta enteras; la raya y el pincel van debajo de la palabra.
        const detras = /<div style="[^"]*background:(#[0-9a-f]{6})"?[^>]*><\/div>/.exec(html)?.[1]
        const sobre = ['cartel', 'maquina'].includes(letras) ? [detras!] : [fondo]
        for (const s of sobre)
          assert.ok(p.contraste(suya.color, s) >= 4.5, `${letras} ${k} ${luz} ${fondo}: ${suya.color} sobre ${s}`)
      }
    }
})

test('lo que el usuario cambió en el Editor se respeta: su color, su tamaño y sus frases', async () => {
  const p = await pieza('redonda', '#ffb347')
  const frases = [
    {
      palabras: [
        { t: 'uno', s: 0, e: 0.4 },
        { t: 'dos', s: 0.4, e: 0.9 }
      ]
    }
  ]
  const van = escritas(p.dibuja(20, '#ffffff', '#0e1c2b', { subtitulos: { tamano: 50, color: '#00ff00', frases } }))
  assert.deepEqual(
    van.map((v) => v.t),
    ['uno', 'dos']
  )
  assert.match(p.dibuja(20, '#ffffff', '#0e1c2b', { subtitulos: { tamano: 50, frases } }), /font-size:50px/)
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(van[0].color.slice(i, i + 2), 16))
  assert.ok(g > 180 && g > r * 2 && g > b * 2, van[0].color)
})
