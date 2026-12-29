// La línea de tiempo del short, sin duplicarla: sus escenas (los planos), su duración y sus efectos viven en
// TypeScript (`src/mundo.tsx`, `src/Video.tsx`, `src/base.ts`), así que se compilan con el esbuild del propio
// proyecto —el mismo con que Remotion arma el render— y se vuelcan a JSON. Lo corre `declarar.py` desde la raíz
// del proyecto y escribe el JSON por la salida estándar: no es un segundo director, es el mismo director leído.
//
// Del paquete se sustituye lo que no hace falta para los números: `remotion`, `@remotion/three`, `@react-three/fiber`,
// `three` y sus ejemplos (la composición los usa al dibujar, pero aquí no se dibuja nada), las fuentes, y las piezas
// que ejecutan trabajo 3D al cargarse (`src/motor.tsx` arma la escena, `src/camara.ts`, `src/dibujo.ts`,
// `src/revisor.tsx`). Se conservan `src/base.ts`, `src/ficha.ts`, `src/palabras.ts` y la superficie de `src/mundo.tsx`
// (de donde salen `TT`, `PLANOS` y `ESCENAS`).

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Con `--camara` (`plan.py`) añade `plan.mirada`: los cuadros sin nadie, con el motor y la cámara del proyecto.
const raiz = process.cwd()

/** Los módulos que una plantilla de antes no tiene: vacíos si el proyecto no los trae. */
const EXTRA = [['Musica', 'musica'], ['Lugares', 'catalogo/lugares'], ['Aspectos', 'aspectos']]
  .map(([n, f]) =>
    existsSync(join(raiz, 'src', `${f}.ts`)) ? `import * as ${n} from "./src/${f}";` : `const ${n}: any = {};`
  )
  .join('\n')

/** Lo que se compila: los valores que el Editor necesita, ya en la forma de `src/edicion.json`. */
const ENTRADA = `
import { FPS, W, H } from "./src/base";
import { FICHA } from "./src/ficha";
import * as Mundo from "./src/mundo";
import * as Video from "./src/Video";
import { PALABRAS } from "./src/palabras";
${EXTRA}
const { ESCENAS } = Mundo;
const { DUR, EFECTOS, GRUPOS, SUB_TAM, SUB_COLORES } = Video;

// Los subtítulos palabra a palabra, una fila por grupo en pantalla (los mismos GRUPOS que dibuja el render): cada
// palabra con su segundo en la voz. Las marcas del karaoke (clave/caja/icono) no aplican: este estilo pinta los
// tres estados por tiempo (activa / resto / inactiva), no por marca.
const subtitulos = GRUPOS.map((g, n) => ({
  id: "sub-" + (n + 1),
  texto: g.palabras.map((w) => w[0]).join(" "),
  inicio: Math.round(g.a * 100) / 100,
  fin: Math.round(g.b * 100) / 100,
  palabras: g.palabras.map((w) => ({ t: w[0], s: w[1], e: w[2] })),
})).filter((s) => s.palabras.length);

// El estilo propio de los subtítulos del video (el karaoke de Video.tsx): tamaño, colores del karaoke y posición
// (src/cuadro.ts; una plantilla de antes no la dice). La línea de tiempo lo usa para la previa fiel y el Editor para saber
// que el estilo genérico no aplica; el render sigue saliendo de la plantilla, que lee su edición de public/.
const estiloSubtitulos = {
  posicionY: Video.SUB_Y ?? 0.65,
  tamano: SUB_TAM,
  colores: SUB_COLORES,
};

export const edicion = { fps: FPS, ancho: W, alto: H, duracion: DUR, escenas: ESCENAS, efectos: EFECTOS, musica: FICHA.musica !== false, subtitulos, estiloSubtitulos,
  // Los letreros del decorado, editables, y la curva de la música: un proyecto de antes no los tiene.
  capas: Mundo.CAPAS ?? [],
  volumenMusica: Musica.VOLUMEN_MUSICA ?? 0.16,
  ganancia: Musica.gananciasMusica?.(DUR),
  // Lo que mira \`plan.py\`.
  plan: {
    ficha: { ...FICHA, actores: undefined, destellos: undefined },
    animales: (FICHA.actores ?? []).filter((a) => a.animal).map(({ id, nombre, tipo, pedido }) => ({ id, nombre, tipo, pedido })),
    planos: FICHA.planos, tt: Mundo.TT, palabras: PALABRAS,
    lugares: Lugares.DATOS ?? {}, aspectos: Object.keys(Aspectos.ASPECTOS ?? {}),
  },
};
`

const REMOTION = `
export const AbsoluteFill = () => null;
export const Audio = () => null;
export const Sequence = () => null;
export const continueRender = () => {};
export const delayRender = () => 0;
export const staticFile = (s) => s;
export const getRemotionEnvironment = () => ({ isRendering: false });
export const useCurrentFrame = () => 0;
export const useVideoConfig = () => ({ fps: 30, durationInFrames: 1, width: 1080, height: 1920 });
`

const THREE = `
export const Vector2 = class {};
export const Vector3 = class {};
export const CanvasTexture = class {};
export const SRGBColorSpace = "";
export const RepeatWrapping = 0;
`

const EJEMPLOS = `
export const EffectComposer = class {};
export const RenderPass = class {};
export const UnrealBloomPass = class {};
export const OutputPass = class {};
export const mergeGeometries = (partes) => partes[0];
`

const FIBER = `
export const useFrame = () => {};
export const useThree = () => ({});
export const ThreeCanvas = () => null;
`

// `@remotion/three`: el lienzo 3D de la composición; aquí no se dibuja nada.
const THREE_REMOTION = `
export const ThreeCanvas = () => null;
`

const MOTOR = `
export const montar = () => ({ sujetos: {}, Mundo: () => null });
export const Entorno = () => null;
`

const CAMARA = `
export const camaraPorPlanos = () => ({ pos: {}, look: {}, fov: 40 });
`

const FONT = `
export const ARCHIVO_BLACK = "vdlt-black";
export const loadVdltFonts = () => Promise.resolve();
`

const REVISOR = `
export const Revisor = () => null;
`

const DIBUJO = `
export const crearDibujo = () => ({});
`

/** Los cuadros sin nadie (`src/vacios.ts`), con el motor y la cámara de verdad. Una plantilla de antes no lo trae. */
const VACIOS = `
import "three";
import { vacios } from "./src/vacios";
export const mirada = vacios();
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
  const decir = (contenido) => ({ contents: contenido, loader: 'js', resolveDir: raiz })
  const plugin = (deVerdad) => ({
    name: 'hermit-edicion',
    setup(b) {
      // Paquetes de render y 3D: no se dibuja nada, solo se leen los números.
      b.onResolve({ filter: /^remotion$/ }, () => ({ path: 'remotion', namespace: 'hermit' }))
      b.onResolve({ filter: /^@remotion\// }, () => ({ path: 'remotion-three', namespace: 'hermit' }))
      b.onResolve({ filter: /^@react-three\// }, () => ({ path: 'fiber', namespace: 'hermit' }))
      b.onResolve({ filter: /^three$/ }, () => ({ path: 'three', namespace: 'hermit' }))
      b.onResolve({ filter: /^three\/examples\// }, () => ({ path: 'ejemplos', namespace: 'hermit' }))
      // Piezas que ejecutan trabajo 3D al cargarse: la ficha y los planos son datos, no escena.
      if (!deVerdad) {
        b.onResolve({ filter: /^\.\/motor$/ }, () => ({ path: 'motor', namespace: 'hermit' }))
        b.onResolve({ filter: /^\.\/camara$/ }, () => ({ path: 'camara', namespace: 'hermit' }))
      }
      b.onResolve({ filter: /^\.\/revisor$/ }, () => ({ path: 'revisor', namespace: 'hermit' }))
      b.onResolve({ filter: /^\.\/dibujo$/ }, () => ({ path: 'dibujo', namespace: 'hermit' }))
      b.onResolve({ filter: /^\.\/fonts\// }, () => ({ path: 'font', namespace: 'hermit' }))
      b.onLoad({ filter: /.*/, namespace: 'hermit' }, (a) => {
        if (a.path === 'remotion') return decir(REMOTION)
        if (a.path === 'three') return decir(deVerdad ? readFileSync(join(import.meta.dirname, 'three-de-numeros.cjs'), 'utf8') : THREE)
        if (a.path === 'ejemplos') return decir(EJEMPLOS)
        if (a.path === 'fiber') return decir(FIBER)
        if (a.path === 'remotion-three') return decir(THREE_REMOTION)
        if (a.path === 'motor') return decir(MOTOR)
        if (a.path === 'camara') return decir(CAMARA)
        if (a.path === 'font') return decir(FONT)
        if (a.path === 'revisor') return decir(REVISOR)
        if (a.path === 'dibujo') return decir(DIBUJO)
        return decir('export default {};')
      })
    }
  })
  /** compila `entrada` y devuelve lo que exporta */
  const lee = async (entrada, deVerdad = false) => {
    const r = await esbuild.build({
      stdin: { contents: entrada, resolveDir: raiz, sourcefile: 'hermit-edicion.ts', loader: 'tsx' },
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
      plugins: [plugin(deVerdad)]
    })
    const salida = join(tmpdir(), `hermit-edicion-${process.pid}${deVerdad ? '-camara' : ''}.mjs`)
    writeFileSync(salida, r.outputFiles[0].contents)
    try {
      return await import(pathToFileURL(salida).href)
    } finally {
      rmSync(salida, { force: true })
    }
  }
  const { edicion } = await lee(ENTRADA)
  if (process.argv.includes('--camara') && existsSync(join(raiz, 'src', 'vacios.ts'))) {
    try {
      edicion.plan.mirada = (await lee(VACIOS, true)).mirada
    } catch (e) {
      edicion.plan.mirada = { falla: String(e?.errors?.[0]?.text ?? e?.message ?? e) }
    }
  }
  process.stdout.write(JSON.stringify(edicion))
}

main().catch((e) => {
  const x = e?.errors?.[0]
  const mensaje = x ? `${x.location ? `${x.location.file}:${x.location.line}: ` : ''}${x.text}` : String(e?.message ?? e)
  process.stderr.write(`✗ ${mensaje}\n`)
  process.exit(1)
})
