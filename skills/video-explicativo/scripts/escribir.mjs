// La línea de tiempo del explicativo, sin duplicarla: sus escenas, sonidos, subtítulos y textos viven en TypeScript
// (`src/director/guion.ts`, `src/tiempo.ts`, `src/tema.ts`), así que se compilan con el esbuild del propio proyecto
// —el mismo con que Remotion arma el render— y se vuelcan a JSON. Lo corre `hacer.py` desde la raíz del proyecto y
// escribe el JSON por la salida estándar: no es un segundo director, es el mismo director leído.
//
// Del paquete se sustituye lo que no hace falta para los números: `remotion` y sus fuentes (el módulo los usa al
// cargarse, pero aquí no se dibuja nada) y los componentes 3D de `src/modelos` y `src/piezas` (no se llaman; lo que
// se lee es `CAJAS`, que sale de `src/director/modelos.ts`).

import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const raiz = process.cwd()
// La copia de la plantilla de un video de antes no trae las capas editables, los sonidos de cada suceso ni los capítulos.
const conCapas = existsSync(join(raiz, 'src', 'director', 'capas.ts'))

/**
 * Lo que se compila: la línea de tiempo del explicativo tal como el Editor la necesita, ya en la forma de
 * `src/edicion.json`. Todo sale del director (`guion.ts`) y de la voz ya medida (`tiempo.ts`): no se reescribe nada.
 */
const ENTRADA = `
import { TRAMOS_ESCENA, SONIDOS, PASOS, conTarjeta, saleTarjeta, etiqueta } from "./src/director/guion";
import { DURACION, FRASES, PALABRAS, cuadro } from "./src/tiempo";
import * as tema from "./src/tema";
${
  conCapas
    ? `import { ASPECTO, LETRAS_DE } from "./src/aspecto";
import { CAPAS } from "./src/director/capas";
import { EFECTOS } from "./src/director/sonidos";`
    : 'const ASPECTO = null, LETRAS_DE = null, CAPAS = [], EFECTOS = [];'
}
import { temaEn } from "./src/capitulos";

const { FPS, ANCHO, ALTO, ZONA, AZUL } = tema;
// La copia de la plantilla de un video viejo puede no traer SUBTAM: el 74 es el del estilo.
const SUBTAM = tema.SUBTAM ?? 74;

const seg = (f) => Math.round((f / FPS) * 100) / 100;

// Los subtítulos palabra a palabra: una frase por línea, con el tiempo de cada palabra que midió la voz y sus
// marcas del karaoke (clave = negrita, caja = la palabra con la caja de selección, icono = el glifo que la precede).
// El color sale del tema de la escena en que cae la frase, igual que en el render (temaEn de capitulos.ts).
const subtitulos = FRASES.map((fr, n) => {
  const palabras = fr.palabras.filter((p) => PALABRAS[p.i]).map((p) => ({
    t: p.t,
    s: PALABRAS[p.i].s,
    e: PALABRAS[p.i].e,
    ...(p.clave ? { clave: true } : {}),
    ...(p.caja ? { caja: true } : {}),
    ...(p.icono ? { icono: p.icono } : {}),
  }));
  if (!palabras.length) return null;
  const medio = cuadro((palabras[0].s + palabras[palabras.length - 1].e) / 2);
  return {
    id: "sub-" + (n + 1),
    texto: palabras.map((p) => p.t).join(" "),
    inicio: seg(palabras[0].s * FPS),
    fin: seg(palabras[palabras.length - 1].e * FPS),
    palabras,
    color: temaEn(medio).color("texto"),
  };
}).filter(Boolean);

// El estilo propio de los subtítulos del video (el karaoke de Subtitulos.tsx): posición, tamaño y color de la caja.
// La línea de tiempo lo usa para la previa fiel y el Editor para saber que el estilo genérico no aplica; el render
// sigue saliendo de la plantilla, que lee sus propios valores y la edición a mano de public/edicion.json.
const estiloSubtitulos = {
  posicionY: Math.round((ZONA.texto.centro / ALTO) * 1000) / 1000,
  tamano: SUBTAM,
  cajaColor: ASPECTO && LETRAS_DE.marca !== "color" ? tema.PALETA.luz : AZUL,
};

// Los textos que el render quema: una capa de referencia por tarjeta, del cuadro en que entra al que sale.
// En un video con \`aspecto\` son las capas de capas.ts, que se editan: el titular, los letreros, las tarjetas y el cierre.
const textos = ASPECTO ? CAPAS : PASOS.filter((p) => p.tarjeta && conTarjeta(p)).map((p) => ({
  id: "txt-" + (p.i + 1),
  f0: p.desde,
  f1: saleTarjeta(p),
  pieza: "textos",
  html: etiqueta(p.tarjeta),
}));

export const edicion = {
  fps: FPS,
  ancho: ANCHO,
  alto: ALTO,
  duracion: DURACION,
  escenas: TRAMOS_ESCENA.map((t) => ({ nombre: t.escena, f0: t.desde, f1: t.hasta })),
  sonidos: SONIDOS,
  subtitulos,
  estiloSubtitulos,
  clips: textos,
  ...(ASPECTO ? { efectos: EFECTOS } : {}),
};
`

const REMOTION = `
export const Easing = {
  step0: (t) => (t > 0 ? 1 : 0), step1: (t) => (t >= 1 ? 1 : 0), linear: (t) => t, ease: (t) => t,
  quad: (t) => t, cubic: (t) => t, poly: () => (t) => t, sin: (t) => t, circle: (t) => t, exp: (t) => t,
  elastic: () => (t) => t, back: () => (t) => t, bounce: (t) => t, bezier: () => (t) => t,
  in: (f) => f, out: (f) => f, inOut: (f) => f,
};
export const interpolate = (v, entrada, salida) => {
  const n = Math.min(entrada.length, salida.length);
  if (!n) return v;
  if (v <= entrada[0]) return salida[0];
  for (let i = 1; i < n; i++)
    if (v <= entrada[i]) {
      const d = entrada[i] - entrada[i - 1] || 1;
      return salida[i - 1] + (salida[i] - salida[i - 1]) * ((v - entrada[i - 1]) / d);
    }
  return salida[n - 1];
};
export const spring = () => 1;
const _hex = (c) => [1, 3, 5].map((i) => parseInt(String(c).slice(i, i + 2), 16));
export const interpolateColors = (v, entrada, salida) => {
  const n = Math.min(entrada.length, salida.length);
  if (!n) return "#000000";
  if (v <= entrada[0]) return salida[0];
  for (let i = 1; i < n; i++) {
    if (v <= entrada[i]) {
      const k = (v - entrada[i - 1]) / (entrada[i] - entrada[i - 1] || 1);
      const a = _hex(salida[i - 1]);
      const b = _hex(salida[i]);
      return "#" + a.map((x, j) => Math.round(x + (b[j] - x) * k).toString(16).padStart(2, "0")).join("");
    }
  }
  return salida[n - 1];
};
export const staticFile = (s) => s;
export const random = (s) => s;
export const delayRender = () => 0;
export const continueRender = () => {};
export const useCurrentFrame = () => 0;
export const useVideoConfig = () => ({ fps: 30, durationInFrames: 1, width: 1080, height: 1920 });
`

const FUENTES = `
export const loadFont = () => ({ fontFamily: "Figtree", waitUntilDone: () => Promise.resolve(), fonts: {} });
export const getAvailableFonts = () => [];
export const getFonts = () => [];
`

/** El esbuild del proyecto: el mismo con que Remotion arma sus renders, así no hace falta otro. */
function esbuildDe() {
  return createRequire(join(raiz, 'package.json'))('esbuild')
}

const IMAGENES = Object.fromEntries(
  ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.woff', '.woff2', '.ttf', '.otf'].map((e) => [e, 'dataurl'])
)

async function main() {
  const esbuild = esbuildDe()
  const plugin = {
    name: 'hermit-edicion',
    setup(b) {
      b.onResolve({ filter: /^remotion$/ }, () => ({ path: 'remotion', namespace: 'hermit' }))
      b.onResolve({ filter: /^@remotion\// }, () => ({ path: 'fuentes', namespace: 'hermit' }))
      // Los componentes de modelo y de pieza no se llaman: solo se lee `CAJAS` de `src/director/modelos.ts`.
      b.onResolve({ filter: /^\.\.\/(modelos|piezas)\// }, () => ({ path: 'componente', namespace: 'hermit' }))
      b.onLoad({ filter: /.*/, namespace: 'hermit' }, (a) => {
        if (a.path === 'remotion') return { contents: REMOTION, loader: 'js', resolveDir: raiz }
        if (a.path === 'fuentes') return { contents: FUENTES, loader: 'js', resolveDir: raiz }
        return { contents: 'module.exports = {};', loader: 'js', resolveDir: raiz }
      })
    }
  }
  const r = await esbuild.build({
    stdin: { contents: ENTRADA, resolveDir: raiz, sourcefile: 'hermit-edicion.ts', loader: 'tsx' },
    absWorkingDir: raiz,
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node18',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: IMAGENES,
    logLevel: 'silent',
    plugins: [plugin]
  })
  const salida = join(tmpdir(), `hermit-edicion-${process.pid}.mjs`)
  writeFileSync(salida, r.outputFiles[0].contents)
  try {
    const { edicion } = await import(pathToFileURL(salida).href)
    process.stdout.write(JSON.stringify(edicion))
  } finally {
    rmSync(salida, { force: true })
  }
}

main().catch((e) => {
  const x = e?.errors?.[0]
  const mensaje = x ? `${x.location ? `${x.location.file}:${x.location.line}: ` : ''}${x.text}` : String(e?.message ?? e)
  process.stderr.write(`✗ ${mensaje}\n`)
  process.exit(1)
})
