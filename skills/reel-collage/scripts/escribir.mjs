// La línea de tiempo del reel, sin duplicarla: sus escenas y su duración viven en TypeScript (`src/datos.ts`, que solo
// lee `public/voz.json`), y lo que dibuja en pantalla, en su composición (`src/Reel.tsx`). Se compilan con el esbuild
// del propio proyecto —el mismo con que Remotion arma el render— y se vuelcan a JSON. Lo corre `declarar.py` desde la
// raíz del proyecto y escribe el JSON por la salida estándar: no es una segunda verdad, es la misma composición leída.
//
// Los textos en pantalla (`capas`) salen de dibujar la composición cuadro a cuadro a HTML, sin navegador: cada
// `Comentario` (la tarjeta del gancho) con sus textos, y cada letrero (todo otro texto que dibuje) con el suyo, del
// cuadro en que aparece al cuadro en que se va. De `remotion` se sustituye lo que no hace falta para eso: el video, el
// audio y las fuentes no se dibujan. Si la composición no se deja leer así, las escenas y la voz se declaran igual y
// `avisoCapas` dice por qué faltan los textos.

import { rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const raiz = process.cwd()

/** Lo que se compila: los valores que el Editor necesita, ya en la forma de `src/edicion.json`. */
const ENTRADA = `
import { FPS, W, H, DURACION, ESCENAS } from "./src/datos";
export const edicion = { fps: FPS, ancho: W, alto: H, duracion: DURACION, escenas: ESCENAS };
`

/**
 * Los textos en pantalla: la composición (`Reel`) dibujada a HTML en cada cuadro. Un texto es una capa del cuadro en
 * que aparece (`f0`) al primero en que ya no está (`f1`); si vuelve después, es otra capa.
 */
const CAPAS = `
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { __hermit } from "remotion";
import { DURACION, FPS, H, W } from "./src/datos";
import { Reel } from "./src/Reel";

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decodificar = (t) => t.replace(/&(#x[0-9a-f]+|#\\d+|[a-z]+);/gi, (e, c) =>
  c[0] === "#" ? String.fromCodePoint(c[1] === "x" || c[1] === "X" ? parseInt(c.slice(2), 16) : Number(c.slice(1)))
    : (ENTIDADES[c.toLowerCase()] ?? e));

// Las etiquetas que van dentro de un renglón: no parten un letrero en dos ("¿QUÉ <b>HARÍAS</b>?" es uno).
const EN_LINEA = /<\\/?(a|abbr|b|bdi|bdo|cite|code|em|i|kbd|mark|q|s|small|span|strong|sub|sup|u|wbr)\\b[^>]*>/gi;

/** Los letreros de un cuadro: cada bloque de texto de su HTML, con sus espacios juntos en uno. */
const letreros = (html) => html
  .replace(/<!--[\\s\\S]*?-->/g, "")
  .replace(/<(style|script)\\b[\\s\\S]*?<\\/\\1>/gi, "")
  .replace(/<br\\b[^>]*>/gi, " ")
  .replace(EN_LINEA, "")
  .split(/<[^>]*>/)
  .map((t) => decodificar(t).replace(/\\s+/g, " ").trim())
  .filter(Boolean);

const tarjeta = (p) => ({
  tipo: "tarjeta",
  usuario: String(p.usuario ?? ""),
  ...(p.hace != null ? { hace: String(p.hace) } : {}),
  texto: String(p.texto ?? ""),
  ...(p.likes != null ? { likes: String(p.likes) } : {}),
});

export function capas() {
  __hermit.config = { fps: FPS, width: W, height: H, durationInFrames: DURACION, id: "Reel" };
  const vivas = new Map();
  const hechas = [];
  const cerrar = (f, siguen) => {
    for (const [k, c] of vivas) if (!siguen.has(k)) { hechas.push({ ...c, f1: f }); vivas.delete(k); }
  };
  for (let f = 0; f < DURACION; f++) {
    __hermit.cuadro = f;
    __hermit.tarjetas = [];
    const html = renderToStaticMarkup(createElement(Reel));
    const ahora = new Map();
    for (const p of __hermit.tarjetas) { const c = tarjeta(p); ahora.set(JSON.stringify(c), c); }
    for (const texto of letreros(html)) { const c = { tipo: "texto", texto }; ahora.set(JSON.stringify(c), c); }
    cerrar(f, ahora);
    for (const [k, c] of ahora) if (!vivas.has(k)) vivas.set(k, { ...c, f0: f });
  }
  cerrar(DURACION, new Map());
  return hechas.sort((a, b) => a.f0 - b.f0 || a.f1 - b.f1);
}
`

/**
 * `remotion` para dibujar un cuadro a HTML: el cuadro es `__hermit.cuadro`, y `Sequence`, `Series`, `Loop` y `Freeze`
 * lo corren como en el render. El video, el audio y las composiciones no dibujan nada. Va como CommonJS: un nombre que
 * la composición importe y no esté aquí no rompe la compilación (es `undefined`, y solo falla si se dibuja).
 */
const REMOTION = `
const React = require("react");
const h = React.createElement;
const __hermit = { cuadro: 0, tarjetas: [], config: { fps: 30, width: 1080, height: 1920, durationInFrames: 1, id: "Reel" } };
const Desfase = React.createContext(0);
const useCurrentFrame = () => __hermit.cuadro - React.useContext(Desfase);
const Sequence = ({ from = 0, durationInFrames = Infinity, children }) => {
  const d = React.useContext(Desfase);
  const f = __hermit.cuadro - d;
  if (f < from || f >= from + durationInFrames) return null;
  return h(Desfase.Provider, { value: d + from }, children);
};
const Loop = ({ durationInFrames, times = Infinity, children }) => {
  const d = React.useContext(Desfase);
  const vuelta = Math.floor((__hermit.cuadro - d) / durationInFrames);
  if (vuelta < 0 || vuelta >= times) return null;
  return h(Desfase.Provider, { value: d + vuelta * durationInFrames }, children);
};
const Freeze = ({ frame, active = true, children }) =>
  active === false ? children : h(Desfase.Provider, { value: __hermit.cuadro - frame }, children);
const Series = ({ children }) => {
  let desde = 0;
  return React.Children.toArray(children).map((c, i) => {
    const { durationInFrames = Infinity, offset = 0, children: dentro } = c.props || {};
    desde += offset;
    const s = h(Sequence, { key: i, from: desde, durationInFrames }, dentro);
    desde += durationInFrames;
    return s;
  });
};
Series.Sequence = ({ children }) => children;
const nada = () => null;
const lineal = (t) => t;
const Easing = new Proxy({}, { get: () => (x) => (typeof x === "function" ? x : typeof x === "number" ? x : lineal) });
const interpolate = (v, entrada, salida, o = {}) => {
  const n = Math.min(entrada.length, salida.length);
  if (!n) return v;
  let i = 1;
  while (i < n - 1 && v > entrada[i]) i++;
  const a = entrada[i - 1], b = entrada[i] ?? a;
  let k = b === a ? 0 : (v - a) / (b - a);
  if (k < 0 && o.extrapolateLeft === "clamp") k = 0;
  if (k > 1 && o.extrapolateRight === "clamp") k = 1;
  return salida[i - 1] + ((salida[i] ?? salida[i - 1]) - salida[i - 1]) * k;
};
const random = (s) => {
  let x = 2166136261;
  for (const c of String(s)) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  return ((x >>> 0) % 100000) / 100000;
};
module.exports = {
  __hermit, useCurrentFrame, Sequence, Loop, Freeze, Series, Easing, interpolate, random,
  useVideoConfig: () => __hermit.config,
  AbsoluteFill: ({ style, className, children }) => h("div", { style: { position: "absolute", inset: 0, ...style }, className }, children),
  Img: ({ src, style, className }) => h("img", { src, style, className }),
  Audio: nada, Html5Audio: nada, Video: nada, Html5Video: nada, OffthreadVideo: nada, IFrame: nada,
  Composition: nada, Still: nada, Folder: ({ children }) => children,
  interpolateColors: (v, entrada, salida) => salida[0],
  spring: () => 1, measureSpring: () => 0,
  staticFile: (s) => s, getInputProps: () => ({}), registerRoot: () => {},
  delayRender: () => 0, continueRender: () => {}, cancelRender: () => {},
  useCurrentScale: () => 1, getRemotionEnvironment: () => ({ isRendering: true, isStudio: false, isPlayer: false }),
};
`

/** `@remotion/*` (las fuentes, el volumen de la voz): nada que dibujar. */
const PAQUETES = `
module.exports = {
  loadFont: () => ({ fontFamily: "", waitUntilDone: () => Promise.resolve(), fonts: {} }),
  getAvailableFonts: () => [],
  useAudioData: () => null, getAudioData: async () => null, useWindowedAudioData: () => ({ audioData: null, dataOffsetInSeconds: 0 }),
  visualizeAudio: () => [], visualizeAudioWaveform: () => [], createSmoothSvgPath: () => "",
};
`

/** La tarjeta del gancho: en vez de dibujarse, anota sus textos en el cuadro. Lo demás de `piezas`, el de verdad. */
const piezas = (real) => `
export * from ${JSON.stringify(real)};
import { __hermit } from "remotion";
export const Comentario = (p) => { __hermit.tarjetas.push(p); return null; };
`

const ARCHIVOS = Object.fromEntries(
  ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.mp4', '.webm', '.mov', '.wav', '.mp3', '.woff', '.woff2', '.ttf', '.otf', '.css'].map(
    (e) => [e, 'empty']
  )
)

/** El esbuild del proyecto: el mismo con que Remotion arma sus renders, así no hace falta otro. */
const esbuildDe = () => createRequire(join(raiz, 'package.json'))('esbuild')

/** Compila `contents` y devuelve lo que exporta. */
async function compilar(contents, opciones = {}) {
  const r = await esbuildDe().build({
    stdin: { contents, resolveDir: raiz, sourcefile: 'hermit-edicion.tsx', loader: 'tsx' },
    absWorkingDir: raiz,
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node18',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
    ...opciones
  })
  const salida = join(tmpdir(), `hermit-edicion-${process.pid}.mjs`)
  writeFileSync(salida, r.outputFiles[0].contents)
  try {
    return await import(`${pathToFileURL(salida).href}?${Date.now()}`)
  } finally {
    rmSync(salida, { force: true })
  }
}

const sustituir = {
  name: 'hermit-capas',
  setup(b) {
    b.onResolve({ filter: /^remotion$/ }, () => ({ path: 'remotion', namespace: 'hermit' }))
    b.onResolve({ filter: /^@remotion\// }, () => ({ path: 'paquetes', namespace: 'hermit' }))
    b.onResolve({ filter: /^\.\/piezas(\.tsx)?$/ }, (a) =>
      a.namespace === 'hermit' ? undefined : { path: 'piezas', namespace: 'hermit', pluginData: a.resolveDir }
    )
    b.onLoad({ filter: /.*/, namespace: 'hermit' }, (a) => {
      if (a.path === 'remotion') return { contents: REMOTION, loader: 'js', resolveDir: raiz }
      if (a.path === 'paquetes') return { contents: PAQUETES, loader: 'js', resolveDir: raiz }
      return { contents: piezas(join(a.pluginData, 'piezas.tsx')), loader: 'js', resolveDir: a.pluginData }
    })
  }
}

const mensajeDe = (e) => {
  const x = e?.errors?.[0]
  return x ? `${x.location ? `${x.location.file}:${x.location.line}: ` : ''}${x.text}` : String(e?.message ?? e)
}

async function main() {
  const { edicion } = await compilar(ENTRADA)
  try {
    // react-dom/server pide los módulos de Node con `require`, que un ESM no trae: se lo da el banner.
    const banner = { js: 'import { createRequire as hermitRequire } from "node:module"; const require = hermitRequire(import.meta.url);' }
    const { capas } = await compilar(CAPAS, { plugins: [sustituir], loader: ARCHIVOS, banner })
    edicion.capas = capas()
  } catch (e) {
    edicion.avisoCapas = mensajeDe(e)
  }
  process.stdout.write(JSON.stringify(edicion))
}

main().catch((e) => {
  process.stderr.write(`✗ ${mensajeDe(e)}\n`)
  process.exit(1)
})
