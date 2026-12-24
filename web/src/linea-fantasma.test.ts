import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

/**
 * La línea fantasma y la guía del snap se pintan solas (issue 457): mover el puntero no renderiza la línea de tiempo.
 * Sin navegador: un React mínimo que sí vuelve a renderizar, por componente, cuando cambia su estado o un almacén al que
 * está suscrito, y que cuenta cuántas veces lo hace cada uno.
 */
const ARCHIVO = fileURLToPath(new URL('./LineaDeTiempo.tsx', import.meta.url))

const REACT_CON_ESTADO = `
let actual, turno
const sucias = new Set()
export const renders = {}
const hueco = (crear) => {
  const { huecos } = actual
  if (turno === huecos.length) huecos.push(crear())
  return huecos[turno++]
}
const ensuciar = (yo) => () => sucias.add(yo)
export const memo = (f) => f
export const useState = (v) => {
  const yo = actual
  const h = hueco(() => {
    const c = { v: typeof v === 'function' ? v() : v }
    c.poner = (n) => {
      const nuevo = typeof n === 'function' ? n(c.v) : n
      if (!Object.is(nuevo, c.v)) (c.v = nuevo), ensuciar(yo)()
    }
    return c
  })
  return [h.v, h.poner]
}
export const useSyncExternalStore = (oir, leer) => {
  const yo = actual
  const h = hueco(() => {
    const c = {}
    oir(() => Object.is(c.v, c.leer()) || ensuciar(yo)())
    return c
  })
  h.leer = leer
  return (h.v = leer())
}
export const useRef = (v) => hueco(() => ({ current: v }))
export const useMemo = (f) => f()
export const useCallback = (f) => f
export const useEffect = () => {}
export const useLayoutEffect = () => {}
export const Fragment = 'fragmento'
export const jsx = (type, props, key) => ({ type, props, key })
export const jsxs = jsx

const pintar = (yo) => {
  sucias.delete(yo)
  renders[yo.tipo.name] = (renders[yo.tipo.name] ?? 0) + 1
  actual = yo
  turno = 0
  yo.salida = armar(yo.tipo(yo.props), yo, '')
}
const armar = (el, padre, ruta) => {
  if (Array.isArray(el)) return el.map((h, i) => armar(h, padre, ruta + '/' + (h?.key ?? i)))
  if (!el || typeof el !== 'object') return el
  if (typeof el.type !== 'function')
    return { type: el.type, props: el.props, hijos: armar(el.props.children, padre, ruta + '/' + el.type) }
  const donde = ruta + '/' + el.type.name
  const yo = (padre.hijas[donde] ??= { tipo: el.type, huecos: [], hijas: {} })
  yo.props = el.props
  pintar(yo)
  return yo
}
export const montar = (tipo, props) => {
  const raiz = { tipo, props, huecos: [], hijas: {} }
  pintar(raiz)
  return raiz
}
export const asentar = () => {
  while (sucias.size) pintar([...sucias][0])
}
`

type Nodo = { type: string; props: Record<string, unknown>; hijos: unknown }
type Modulo = {
  LineaDeTiempo: unknown
  montar(tipo: unknown, props: Record<string, unknown>): unknown
  asentar(): void
  renders: Record<string, number>
}

async function modulo(): Promise<Modulo> {
  const salida = await build({
    stdin: {
      contents: `export { LineaDeTiempo } from ${JSON.stringify(ARCHIVO)}
        export { montar, asentar, renders } from 'react'`,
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
          b.onResolve({ filter: /^react(\/jsx-runtime)?$/ }, () => ({ path: 'react', namespace: 'minimo' }))
          b.onResolve({ filter: /^react-dom$/ }, () => ({ path: 'react-dom', namespace: 'vacio' }))
          b.onResolve({ filter: /\.css$/ }, () => ({ path: 'css', namespace: 'vacio' }))
          b.onResolve({ filter: /^\.\/(Monitor|TiraClip|Iconos)$/ }, (a) => ({ path: a.path, namespace: 'vacio' }))
          b.onLoad({ filter: /.*/, namespace: 'minimo' }, () => ({ contents: REACT_CON_ESTADO, loader: 'js' }))
          b.onLoad({ filter: /.*/, namespace: 'vacio' }, (a) => ({
            contents:
              a.path === 'css'
                ? ''
                : 'export const useTiempo = () => 0, TiraClip = () => null, Icono = () => null, createPortal = () => null',
            loader: 'js'
          }))
        }
      }
    ]
  })
  return import(`data:text/javascript;base64,${Buffer.from(salida.outputFiles[0].text).toString('base64')}`)
}
const { LineaDeTiempo, montar, asentar, renders } = await modulo()

/** El primer elemento con esa clase, tal como está pintado ahora. */
function conClase(n: unknown, clase: string): Nodo | undefined {
  if (Array.isArray(n)) {
    for (const h of n) {
      const hallado = conClase(h, clase)
      if (hallado) return hallado
    }
    return undefined
  }
  if (!n || typeof n !== 'object') return undefined
  if ('salida' in n) return conClase(n.salida, clase)
  const nodo = n as Nodo
  if (`${nodo.props.className ?? ''}`.split(' ').includes(clase)) return nodo
  return conClase(nodo.hijos, clase)
}

// Tres clips de 6 s; la vista empieza en x = 0 y, sin medir su ancho, va a 20 px por segundo.
const PX = 20
function linea(editar: Record<string, unknown> = {}) {
  const arbol = montar(LineaDeTiempo, {
    sessionId: 's',
    duracion: 18,
    reloj: { get: () => 0, set: () => {} },
    playing: false,
    escenas: [0, 1, 2].map((i) => ({ id: `e${i}`, marca: `${i}`, nombre: `e${i}`, desde: i * 6, hasta: i * 6 + 6 })),
    piezas: [],
    pistas: [],
    sinEscenas: '',
    onIr: () => {},
    onRango: () => {},
    onEscena: () => {},
    onPieza: () => {},
    editar: { onBorde: () => {}, onUnion: () => {}, onMarca: () => {}, snapPuntos: [6, 12], ...editar }
  })
  const vista = conClase(arbol, 'linea-scroll')
  assert.ok(vista)
  const caja = {
    scrollLeft: 0,
    clientWidth: 1000,
    getBoundingClientRect: () => ({ left: 0, right: 1000 }),
    setPointerCapture: () => {}
  }
  ;(vista.props.ref as { current: unknown }).current = caja
  const mandar = (tipo: string, clientX = 0, shiftKey = false) => {
    const target = { closest: () => null }
    const ev = { clientX, shiftKey, button: 0, pointerId: 1, target, currentTarget: caja, preventDefault: () => {} }
    const manejador = conClase(arbol, 'linea-scroll')?.props[tipo] as ((e: unknown) => void) | undefined
    assert.ok(manejador)
    manejador(ev)
    asentar()
  }
  const izquierda = (clase: string) => (conClase(arbol, clase)?.props.style as { left: number } | undefined)?.left
  return {
    mover: (x: number, shift = false) => mandar('onPointerMove', x, shift),
    apretar: (x: number) => mandar('onPointerDown', x),
    soltar: (x: number) => mandar('onPointerUp', x),
    salir: () => mandar('onPointerLeave'),
    fantasma: () => izquierda('linea-fantasma'),
    guia: () => izquierda('linea-snap')
  }
}

test('mover el puntero 100 veces no renderiza la línea de tiempo, y la línea fantasma lo sigue', () => {
  const l = linea()
  const antes = renders.LineaDeTiempo
  for (let x = 1; x <= 100; x++) {
    l.mover(x)
    assert.equal(l.fantasma(), x)
  }
  assert.equal(renders.LineaDeTiempo - antes, 0)
})

test('con el snap, la línea y su guía caen en el punto; con Mayús, no', () => {
  const l = linea({ snap: true })
  l.mover(6 * PX + 3)
  assert.equal(l.fantasma(), 6 * PX)
  assert.equal(l.guia(), 6 * PX)
  l.mover(6 * PX + 3, true)
  assert.equal(l.fantasma(), 6 * PX + 3)
  assert.equal(l.guia(), undefined)
  l.mover(9.5 * PX)
  assert.equal(l.fantasma(), 9.5 * PX)
  assert.equal(l.guia(), undefined)
})

test('al salir se van las dos, y al apretar la línea sigue al puntero sin snap', () => {
  const l = linea({ snap: true })
  l.mover(6 * PX + 3)
  l.salir()
  assert.equal(l.fantasma(), undefined)
  assert.equal(l.guia(), undefined)
  l.mover(6 * PX + 3)
  l.apretar(6 * PX + 3)
  l.mover(6 * PX + 4)
  assert.equal(l.fantasma(), 6 * PX + 4)
  assert.equal(l.guia(), undefined)
})

test('soltar quita la guía y deja la línea fantasma donde estaba', () => {
  const l = linea({ snap: true })
  l.apretar(6 * PX + 3)
  l.soltar(6 * PX + 3)
  l.mover(6 * PX + 3)
  l.apretar(6 * PX + 3)
  assert.equal(l.guia(), 6 * PX)
  l.soltar(6 * PX + 3)
  assert.equal(l.guia(), undefined)
  assert.equal(l.fantasma(), 6 * PX)
})

test('la guía de lo que se recorta o se arrastra manda sobre la del puntero', () => {
  const l = linea({ snap: true, snapGuia: 12 })
  assert.equal(l.guia(), 12 * PX)
  l.mover(6 * PX + 3)
  assert.equal(l.guia(), 12 * PX)
  l.salir()
  assert.equal(l.guia(), 12 * PX)
})
