import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

/**
 * Solo para los tests: monta componentes de verdad sin navegador. La app no lo importa, así que no llega a la web
 * compilada.
 *
 * Es un React mínimo que guarda el estado de cada componente por su sitio en el árbol, corre sus efectos cuando cambian
 * sus dependencias y los limpia al quitarlo. Respeta `memo` y `useCallback`: lo que no se vuelve a dibujar conserva sus
 * manejadores de antes. El resultado es el texto y los nodos.
 */
const REACT_MINIMO = `
let actual
const hook = (crear) => {
  const i = actual.n++
  return (actual.hooks[i] ??= crear())
}
const cambio = (a, b) => !a || !b || a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]))
export const useState = (v) =>
  hook(() => {
    const sitio = actual
    const h = [typeof v === 'function' ? v() : v, (x) => {
      const nuevo = typeof x === 'function' ? x(h[0]) : x
      if (!Object.is(nuevo, h[0])) (h[0] = nuevo), (sitio.sucio = true)
    }]
    return h
  })
export const useReducer = (f, v, crear) => {
  const [estado, poner] = useState(() => (crear ? crear(v) : v))
  return [estado, (accion) => poner((e) => f(e, accion))]
}
export const useSyncExternalStore = (oir, leer) => {
  const [, poner] = useState(leer)
  useEffect(() => (poner(leer()), oir(() => poner(leer()))), [oir])
  return leer()
}
export const flushSync = (f) => f()
export const useId = () => 'id'
// Un contexto solo da su valor inicial.
export const createContext = (v) => ({ v, Provider: ({ children }) => children })
export const useContext = (c) => c.v
export const useRef = (v) => hook(() => ({ current: v }))
export const useEffect = (f, deps) => {
  const h = hook(() => ({}))
  if (!cambio(h.deps, deps)) return
  h.deps = deps
  h.pendiente = f
}
export const useLayoutEffect = useEffect
export const useMemo = (f, deps) => {
  const h = hook(() => ({}))
  if (cambio(h.deps, deps)) (h.deps = deps), (h.v = f())
  return h.v
}
export const useCallback = (f, deps) => {
  const h = hook(() => ({}))
  if (cambio(h.deps, deps)) (h.deps = deps), (h.f = f)
  return h.f
}
export const memo = (tipo) => ({ tipo })
export const createPortal = (hijo) => hijo
export const Fragment = 'fragmento'
export const jsx = (type, props, key) => ({ type, props, key })
export const jsxs = jsx

export function montar(elemento, alDibujar) {
  const sitios = new Map()
  const limpiar = (s) => s.hooks.forEach((h) => h.limpiar?.())
  const pintar = () => {
    const vistos = new Set()
    const nodos = []
    let texto = ''
    const andar = (e, sitio) => {
      if (Array.isArray(e)) return e.forEach((x, i) => andar(x, sitio + '/' + (x?.key ?? i)))
      if (e === null || e === undefined || typeof e === 'boolean') return
      if (typeof e !== 'object') return void (texto += e)
      const conMemo = e.type?.tipo
      const tipo = conMemo ?? e.type
      if (typeof tipo !== 'function') {
        nodos.push({ type: tipo, props: e.props, sitio })
        return andar(e.props.children, sitio + '/' + String(tipo))
      }
      const id = sitio + '/' + tipo.name
      vistos.add(id)
      if (!sitios.has(id)) sitios.set(id, { hooks: [] })
      const s = sitios.get(id)
      const claves = Object.keys(e.props)
      const mismas = s.props && claves.length === Object.keys(s.props).length &&
        claves.every((k) => Object.is(e.props[k], s.props[k]))
      if (!conMemo || s.sucio || !mismas) {
        s.sucio = false
        s.props = e.props
        s.n = 0
        actual = s
        s.salida = tipo(e.props)
        alDibujar?.(tipo.name, e.key)
      }
      andar(s.salida, id)
    }
    andar(elemento, '')
    for (const [id, s] of sitios) if (!vistos.has(id)) limpiar(s), sitios.delete(id)
    for (const s of sitios.values())
      for (const h of s.hooks) {
        if (!h.pendiente) continue
        h.limpiar?.()
        const f = h.pendiente
        h.pendiente = undefined
        h.limpiar = f() || undefined
      }
    return { texto, nodos }
  }
  // Deja contestar a los servidores simulados y vuelve a pintar hasta que ya no cambia nada.
  const ver = async () => {
    for (let i = 0; i < 12; i++) pintar(), await new Promise((r) => setImmediate(r))
    return pintar()
  }
  return { ver, quitar: () => (sitios.forEach(limpiar), sitios.clear()) }
}
`

/** Lo que mira del navegador un diálogo (`Dialogo.tsx`, `capas.ts`) al abrirse. Lo que ya puso la prueba se queda. */
function navegadorMinimo() {
  const g = globalThis as unknown as Record<string, any>
  g.HTMLElement ??= class {}
  g.document ??= {}
  g.document.addEventListener ??= () => {}
  g.document.removeEventListener ??= () => {}
}

type Evento = { target: { value?: string; checked?: boolean; files?: File[] } }
export type Nodo = {
  type: string
  /** Los componentes, etiquetas y claves que lo contienen, separados por `/`. */
  sitio: string
  props: Record<string, unknown> & {
    className?: string
    value?: string
    checked?: boolean
    children?: unknown
    onClick?(): void
    onChange?(e: Evento): void
  }
}
type Montado = { ver(): Promise<{ texto: string; nodos: Nodo[] }>; quitar(): void }
type Montar = {
  /** `alDibujar` recibe cada componente que se dibuja, con su clave. */
  montar(elemento: unknown, alDibujar?: (nombre: string, clave?: string) => void): Montado
  jsx(tipo: unknown, props: object): unknown
}

/**
 * Lo que exporta `codigo` (sus rutas parten de `web/src/`), con el React de arriba. Los estilos y los
 * módulos que cumplen `sinDibujar` no se cargan: de sus componentes solo se ve lo que llevan dentro.
 */
export async function componentes<T>(codigo: string, sinDibujar: RegExp): Promise<T & Montar> {
  navegadorMinimo()
  const salida = await build({
    stdin: {
      contents: `export { montar, jsx } from 'react'\n${codigo}`,
      resolveDir: fileURLToPath(new URL('.', import.meta.url))
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    jsx: 'automatic',
    keepNames: true,
    logLevel: 'silent',
    plugins: [
      {
        name: 'aislar',
        setup(b) {
          b.onResolve({ filter: /^react(-dom|\/jsx-runtime)?$/ }, () => ({ path: 'react', namespace: 'minimo' }))
          for (const filter of [/\.css$/, sinDibujar])
            b.onResolve({ filter }, (a) => ({ path: a.path, namespace: 'vacio' }))
          b.onLoad({ filter: /.*/, namespace: 'minimo' }, () => ({ contents: REACT_MINIMO, loader: 'js' }))
          b.onLoad({ filter: /.*/, namespace: 'vacio' }, () => ({
            contents: 'module.exports = {}',
            loader: 'js'
          }))
        }
      }
    ]
  })
  return import(`data:text/javascript;base64,${Buffer.from(salida.outputFiles[0].text).toString('base64')}`)
}
