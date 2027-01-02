/**
 * Solo para los tests: la composición de cada estilo, con sus archivos de verdad, dibujada en una página de Chromium sin
 * instalar nada. Remotion, GSAP y el 3D son de mentira; lo que se ve es una foto lisa que llega a los cuatro bordes, con una
 * figura oscura en el centro y dos en esquinas opuestas, de otro color cada una: si la foto sale reflejada, se nota. Así se
 * mide qué hace una entrada con el cuadro y con su borde (`entrada-desenfoque.test.ts`).
 */
import { readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { build, type OnLoadArgs, type OnResolveArgs, type Plugin } from 'esbuild'
import type { Page } from 'playwright-core'

const RAIZ = join(import.meta.dirname, '..')
export const TAMANOS = { vertical: [1080, 1920], horizontal: [1920, 1080] } as const
export type Formato = keyof typeof TAMANOS
/** El cuadro en que empieza la escena que entra, y el nombre con que la busca `edicion.json`. */
export const EMPIEZA = 30
const DURACION = 90
const LISO = '#f4e9d0'

export type Estilo = {
  /** La composición, desde `skills/`. */
  archivo: string
  /** Lo que exporta. */
  nombre: string
  /** El JSON del que dibuja; sin él, la composición monta un mundo 3D y sus módulos son de mentira. */
  datos?: (ancho: number, alto: number) => object
  /** Los módulos de mentira de un estilo con datos: los que pintan su mundo en un lienzo. */
  lienzo?: RegExp
  /** Dónde está lo que el estilo instala y este repo no (three). Sin ella, three es un módulo vacío. */
  modulos?: string
  /** La escena, si no se llama `dos`. */
  escena?: string
}

const foto = (ancho: number, alto: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" style="position:absolute;left:0;top:0"><rect width="100%" height="100%" fill="${LISO}"/>${[
    [0.4, 0.4, '#20304a'],
    [0.12, 0.12, '#b3261e'],
    [0.68, 0.68, '#1e6bb3']
  ]
    .map(([x, y, color]) => `<rect x="${ancho * +x}" y="${alto * +y}" width="20%" height="20%" fill="${color}"/>`)
    .join('')}</svg>`
const comun = (ancho: number, alto: number) => ({ titulo: 'Prueba', fps: 30, ancho, alto, duracion: DURACION })

/** La edición de un estilo por capas: una foto entera, por debajo de donde iría una entrada mal apilada. */
const porCapas =
  (marco: string, mas: object = {}) =>
  (ancho: number, alto: number) => ({
    ...comun(ancho, alto),
    css: `.${marco}{position:relative;overflow:hidden}.capa{position:absolute;inset:0}`,
    clips: [
      { id: 'foto', f0: 0, f1: DURACION, z: 5, cls: 'capa', style: '', pieza: 'material', html: foto(ancho, alto) }
    ],
    videos: [],
    pre: '',
    js: '',
    escenas: [
      { nombre: 'una', f0: 0, f1: EMPIEZA },
      { nombre: 'dos', f0: EMPIEZA, f1: DURACION }
    ],
    audio: null,
    ...mas
  })

const montaje = (ancho: number, alto: number) => ({
  ...comun(ancho, alto),
  // La barra de avance, del color de la foto: desenfocada, no cambia el borde de arriba.
  acento: LISO,
  escenas: ['una', 'dos'].map((nombre, i) => ({
    ...{ tipo: 'plano', nombre, src: 'foto', video: false, mov: 'acercar' },
    ...{ desde: i * EMPIEZA, hasta: i ? DURACION : EMPIEZA }
  }))
})

const tema = (ancho: number, alto: number) => {
  const letra = { familia: 'Prueba', archivo: 'x.ttf', alto: 1, juntas: 0, mayus: false }
  return {
    ...comun(ancho, alto),
    ...{ tema: 'producto', luz: 'clara', semilla: 1, golpes: [], letras: { titulo: letra, rotulo: letra } },
    colores: { fondo: '#101010', papel: LISO, tinta: '#101010', tenue: '#555555', acento: '#aa3311', sobre: '#ffffff' },
    escenas: ['una', 'dos'].map((nombre, i) => ({
      ...{ id: nombre, nombre, desde: i * EMPIEZA, hasta: i ? DURACION : EMPIEZA, entra: { tipo: 'corte', n: 0 } },
      piezas: [
        {
          ...{ material: 'foto', src: 'foto', nat: [ancho, alto], caja: [0, 0, ancho, alto], giro: 0, forma: 'sangre' },
          ...{ turno: 0, planos: [{ f0: 0, f1: DURACION, de: [0, 0, 1, 1], a: [0, 0, 1, 1] }] }
        }
      ]
    }))
  }
}

const capas = (skill: string, nombre: string, marco: string, mas?: object): Estilo => ({
  archivo: `${skill}/plantilla/src/${nombre}.tsx`,
  nombre,
  datos: porCapas(marco, mas)
})

/** Cada composición que ofrece «Desenfoque» para entrar a una escena. */
export const ESTILOS: Estilo[] = [
  capas('datos-animados', 'Datos', 'da-cuadro', { aspecto: 'noche', graficos: [], paises: {}, textos: {}, letra: {} }),
  capas('historia-real', 'Historia', 'his-frame'),
  {
    ...capas('mapas-animados', 'Mapas', 'ma-cuadro', { mapa: { camara: [], relojes: [], escenas: [], velos: [] } }),
    lienzo: /^\.\/(mapa|escena|pinta|suelo)$/
  },
  {
    ...capas('por-dentro', 'Dentro', 'pd-cuadro', { aspecto: 'cristal', dentro: {} }),
    lienzo: /^\.\/((camara|escenarios|estudio|objeto|plan|gigante\/placas)\.ts|gigante\/Mundo)$/
  },
  capas('publicidad', 'Publicidad', 'pub-frame'),
  capas('reel-collage', 'Collage', 'col-frame'),
  capas('video-crimen', 'Crimen', 'cri-frame'),
  capas('video-crimen', 'Expediente', 'exp-frame'),
  capas('video-documental', 'Documental', 'ev1-frame'),
  capas('video-politica', 'Politica', 'pol-frame'),
  capas('video-reddit', 'Reddit', 'reddit-frame'),
  capas('video-top', 'Top', 'top-frame'),
  capas('video-top', 'Puestos', 'pst-frame', { mundo: 'faro' }),
  { archivo: 'video-propio/plantilla/src/Montaje.tsx', nombre: 'Montaje', datos: montaje },
  { archivo: 'video-propio/plantilla/src/Tema.tsx', nombre: 'Tema', datos: tema },
  { archivo: 'video-explicativo/plantilla/src/Video.tsx', nombre: 'Video' },
  { archivo: 'video-stickman/plantilla/src/Video.tsx', nombre: 'Video', escena: 'plano-2' }
]

/** El ejemplo de Stickman no tiene entradas: su desenfoque es solo el del barrido de la cámara. */
export const EJEMPLO: Estilo = { archivo: 'video-stickman/ejemplo/src/Video.tsx', nombre: 'Video' }

const REMOTION = `
import { createElement as h } from 'react'
const juntos = (p) => ({ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%', display: 'flex', flexDirection: 'column', ...p.style })
const limite = (x) => Math.min(1, Math.max(0, x))
const { P } = globalThis
export const AbsoluteFill = ({ style, ...p }) => h('div', { ...p, style: juntos({ style }) })
export const Audio = () => null
export const OffthreadVideo = () => null
export const Img = (p) => h('img', p)
export const Sequence = ({ from = 0, durationInFrames = Infinity, layout, style, children }) =>
  P.cuadro < from || P.cuadro >= from + durationInFrames ? null : layout === 'none' ? children : h(AbsoluteFill, { style }, children)
export const useCurrentFrame = () => P.cuadro
export const useVideoConfig = () => ({ fps: 30, durationInFrames: ${DURACION}, width: P.ancho, height: P.alto })
export const getRemotionEnvironment = () => ({ isRendering: true })
export const delayRender = () => { P.esperas++; return P.esperas }
export const continueRender = () => { P.esperas-- }
export const staticFile = (s) => P.publicos[s] ?? 'data:,'
export const spring = () => 1
export const Easing = { bezier: () => limite, inOut: (f) => f, out: (f) => f, in: (f) => f, cubic: limite, sin: limite, quad: limite }
export const interpolate = (x, de, a) => {
  const i = Math.max(1, de.findIndex((v) => x <= v))
  return x >= de.at(-1) ? a.at(-1) : a[i - 1] + limite((x - de[i - 1]) / (de[i] - de[i - 1])) * (a[i] - a[i - 1])
}`

const GSAP = `
const linea = { getChildren: () => [], seek() {}, set() {} }
export default { config() {}, timeline: () => linea, context: (f) => { f(); return { revert() {} } } }`

/** Lo que el explicativo y Stickman usan de sus módulos para dibujar el cuadro; lo demás no pinta nada. */
const MUNDO = `
import { createContext, createElement as h } from 'react'
const { P } = globalThis
const Foto = () => h('img', { src: P.publicos.foto, style: { position: 'absolute', left: 0, top: 0 } })
const nada = () => null
const contexto = createContext(null)
const camara = (t) => ({ pos: { distanceTo: () => P.barrido }, plano: { t: ${EMPIEZA / 30} }, indice: 1, giro: 0, llegando: true })
export const valores = {
  CamaraContexto: contexto, TemaContexto: contexto, EdicionContexto: contexto, useEdicion: () => P.edicion,
  CAPITULOS: [{ Escena: nada }], CAPITULOS_V: [], PLANOS: [], CAPAS: [], PALABRAS: [], FICHA: {}, LANG: 'es',
  ESCENAS: [], TRAMOS_ESCENA: [{ escena: 'una', desde: 0, hasta: ${EMPIEZA} }, { escena: 'dos', desde: ${EMPIEZA}, hasta: ${DURACION} }],
  temaEn: () => ({ n: 0, tema: 'oscuro', borroso: P.capitulo, color: () => '#101010' }),
  camaraDe: () => ({}), rapidezDe: () => P.barrido, useHastaTitular: () => 0,
  ASPECTO: { subtitulos: {}, filtro: 'none' }, PALETA: {}, DURACION: ${DURACION}, HORIZONTAL: P.ancho > P.alto, FPS: 30, W: P.ancho, H: P.alto,
  FUENTES: Promise.resolve(), loadVdltFonts: async () => {}, loadFuentes: async () => {},
  letrerosEn: () => ({}), TT: { FIN: 3 }, camara, clamp: (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  Mundo: Foto, ThreeCanvas: Foto,
  // Lo que «Mapas animados» y «Por dentro» pintan en su lienzo, debajo de sus capas.
  Pintor: class { pinta() {} }, Estudio: class { dibuja() {} }, Guion: class { en() { return {} } posa() { return {} } }, ESCENARIOS: {},
  camaraEn: () => ({}), cargarRelieve: async () => ({}), cargarObjeto: async () => ({}), tope: (x) => Math.min(1, Math.max(0, x))
}
export const falso = (n) => (n in valores ? valores[n] : n[0] === n[0].toUpperCase() && n !== n.toUpperCase() ? nada : undefined)`

/** Un módulo del mundo de un estilo: lo que pide quien lo importa, de mentira. */
const deMundo = (a: OnResolveArgs) => {
  const pedido = readFileSync(a.importer, 'utf8').matchAll(/^import \{([^}]*)\} from "([^"]+)"/gm)
  const nombres = [...pedido]
    .filter((m) => m[2] === a.path)
    .flatMap((m) => m[1].split(',').map((n) => n.trim()))
    .filter((n) => n && !n.startsWith('type '))
  // Uno por quien lo pide: dos archivos del estilo pueden pedirle nombres distintos al mismo módulo.
  return { path: `${a.path} ${basename(a.importer)}`, namespace: 'mundo', pluginData: nombres }
}
const falsos = (a: OnLoadArgs) => ({
  contents: `import { falso } from 'mundo'\n${a.pluginData.map((n: string) => `export const ${n} = falso('${n}')`).join('\n')}\nexport default {}`,
  resolveDir: RAIZ
})

/** Lo de mentira en el paquete de una composición: Remotion, GSAP, sus datos y, si va en 3D, los módulos de su mundo. */
const deMentira = (e: Estilo, ancho: number, alto: number): Plugin => ({
  name: 'de-mentira',
  setup(b) {
    const fijos: Record<string, string> = { remotion: REMOTION, gsap: GSAP, mundo: MUNDO }
    b.onResolve({ filter: /^(remotion|gsap|mundo)$/ }, (a) => ({ path: a.path, namespace: 'fijo' }))
    b.onLoad({ filter: /.*/, namespace: 'fijo' }, (a) => ({ contents: fijos[a.path], resolveDir: RAIZ }))
    // El mundo de «Datos animados» se carga aparte, y solo si su edición lo lleva.
    if (e.datos && !e.modulos && !e.lienzo) {
      b.onResolve({ filter: /^three($|\/)/ }, (a) => ({ path: a.path, namespace: 'vacio' }))
      b.onLoad({ filter: /.*/, namespace: 'vacio' }, () => ({ contents: 'module.exports = {}' }))
    }
    if (e.lienzo) {
      // Lo común de las capas, que `comunes()` de `plantilla.py` pone en cada proyecto.
      b.onResolve({ filter: /^\.\/(capas|edicion|material)$/ }, (a) => ({
        path: join(RAIZ, 'skills', 'video-base', 'capas', `${a.path}${a.path === './capas' ? '.tsx' : '.ts'}`)
      }))
      b.onResolve({ filter: e.lienzo }, deMundo)
      b.onLoad({ filter: /.*/, namespace: 'mundo' }, falsos)
    }
    if (e.datos) {
      const datos = JSON.stringify(e.datos(ancho, alto))
      b.onLoad({ filter: /[\\/](edicion|montaje|geometria)\.json$/ }, () => ({ contents: datos, loader: 'json' }))
      return
    }
    b.onResolve({ filter: /^\.|^three|^@re/ }, (a) =>
      // `./cuadro` son las medidas de los subtítulos de Stickman, solo números: van las de verdad.
      /^\.\/(edicion|cuadro)$/.test(a.path) || !/[\\/]skills[\\/].*\.tsx?$/.test(a.importer) ? undefined : deMundo(a)
    )
    b.onLoad({ filter: /.*/, namespace: 'mundo' }, falsos)
  }
})

/** El paquete de una composición, listo para una página. */
export async function empaquetar(e: Estilo, formato: Formato): Promise<string> {
  const [ancho, alto] = TAMANOS[formato]
  const r = await build({
    stdin: {
      contents: `import { createRoot } from 'react-dom/client'\nimport { ${e.nombre} as Video } from './${e.archivo}'\ncreateRoot(document.getElementById('video')).render(<Video />)`,
      resolveDir: join(RAIZ, 'skills'),
      loader: 'tsx'
    },
    bundle: true,
    write: false,
    format: 'iife',
    jsx: 'automatic',
    nodePaths: [join(RAIZ, 'node_modules'), ...(e.modulos ? [e.modulos] : [])],
    // Un solo React, el de aquí, aunque la plantilla tenga el suyo instalado.
    alias: { react: join(RAIZ, 'node_modules', 'react') },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
    plugins: [deMentira(e, ancho, alto)]
  })
  return r.outputFiles[0].text
}

export type Cuadro = {
  cuadro?: number
  entrada?: 'desenfoque' | 'destello' | 'fundido'
  /** Cuánto dura aún el desenfoque de un cambio de capítulo, de 0 a 1 (explicativo). */
  capitulo?: number
  /** La rapidez de la cámara (explicativo y Stickman). */
  barrido?: number
  /** Un desenfoque puesto desde fuera al cuadro entero, en px: con qué comparar el centro. */
  filtro?: number
  /** Archivos de `public/` que la composición pide, como `data:`. */
  publicos?: Record<string, string>
  /** A qué tamaño se enseña el cuadro, como lo encoge el Player en la previa del Editor. Sin ella, entero. */
  escala?: number
}

/** Un cuadro de una composición ya empaquetada, en PNG. */
export async function dibujar(page: Page, js: string, e: Estilo, formato: Formato, c: Cuadro = {}): Promise<Buffer> {
  const [ancho, alto] = TAMANOS[formato]
  const edicion = c.entrada ? { escenas: { [e.escena ?? 'dos']: { entrada: c.entrada } } } : {}
  const escala = c.escala ?? 1
  await page.setViewportSize({ width: Math.round(ancho * escala), height: Math.round(alto * escala) })
  await page.goto('about:blank')
  await page.setContent(
    `<!doctype html><body style="margin:0;background:#000;overflow:hidden"><div style="width:${ancho}px;height:${alto}px;transform:scale(${escala});transform-origin:0 0"><div id="video" style="position:relative;width:100%;height:100%;overflow:hidden${c.filtro ? `;filter:blur(${c.filtro}px)` : ''}"></div></div>`
  )
  const P = {
    ...{ cuadro: c.cuadro ?? EMPIEZA, ancho, alto, esperas: 0, edicion },
    ...{ capitulo: c.capitulo ?? 0, barrido: c.barrido ?? 0 },
    publicos: {
      ...c.publicos,
      foto: `data:image/svg+xml,${encodeURIComponent(foto(ancho, alto))}`,
      'edicion.json': `data:application/json,${encodeURIComponent(JSON.stringify(edicion))}`
    }
  }
  await page.addScriptTag({ content: `globalThis.P = ${JSON.stringify(P)}` })
  await page.addScriptTag({ content: js })
  await page.waitForFunction(
    'P.esperas === 0 && document.querySelector("#video svg, #video img, #video [class$=-portada], #video canvas") && [...document.images].every((i) => i.complete)'
  )
  return page.screenshot({ animations: 'disabled' })
}
