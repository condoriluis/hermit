import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

/**
 * Los gestos de la línea de tiempo sobre la pista de clips, sin navegador: el componente se arma con un React mínimo que
 * devuelve el árbol de elementos, y el puntero se repite como lo despacha el navegador con React (primero el clip, luego
 * la vista que lo contiene; al terminar, React deja `currentTarget` en `null`). Lo que sigue al puntero después del
 * `pointerdown` corre más tarde: si lee el evento de React, lanza en cada movimiento (issue 114).
 */
const ARCHIVO = fileURLToPath(new URL('./LineaDeTiempo.tsx', import.meta.url))

// Un React que solo arma el árbol: `memo` deja la función, los hooks dan su valor inicial y no hay efectos.
const REACT_MINIMO = `
export const memo = (f) => f
export const useState = (v) => [typeof v === 'function' ? v() : v, () => {}]
export const useRef = (v) => ({ current: v })
export const useMemo = (f) => f()
export const useCallback = (f) => f
export const useSyncExternalStore = (_oir, leer) => leer()
export const useEffect = () => {}
export const useLayoutEffect = () => {}
export const Fragment = 'fragmento'
export const jsx = (type, props) => ({ type, props })
export const jsxs = jsx
`

type Props = Record<string, unknown>
type Elemento = { type: unknown; props: Props }
type Componente = (props: Props) => Elemento

async function componente(): Promise<Componente> {
  const salida = await build({
    entryPoints: [ARCHIVO],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    jsx: 'automatic',
    // Los componentes se buscan por nombre en el árbol.
    keepNames: true,
    logLevel: 'silent',
    plugins: [
      {
        name: 'aislar',
        setup(b) {
          b.onResolve({ filter: /^react(\/jsx-runtime)?$/ }, () => ({ path: 'react', namespace: 'minimo' }))
          b.onResolve({ filter: /\.css$/ }, () => ({ path: 'css', namespace: 'vacio' }))
          // Lo que no hace falta para armar el árbol (el monitor, las tiras, los iconos) queda vacío.
          b.onResolve({ filter: /^\.\/(Monitor|TiraClip|Iconos)$/ }, (a) => ({ path: a.path, namespace: 'vacio' }))
          b.onLoad({ filter: /.*/, namespace: 'minimo' }, () => ({ contents: REACT_MINIMO, loader: 'js' }))
          b.onLoad({ filter: /.*/, namespace: 'vacio' }, (a) => ({
            contents:
              a.path === 'css' ? '' : 'export const useTiempo = () => 0, TiraClip = () => null, Icono = () => null',
            loader: 'js'
          }))
        }
      }
    ]
  })
  const modulo = await import(
    `data:text/javascript;base64,${Buffer.from(salida.outputFiles[0].text).toString('base64')}`
  )
  return modulo.LineaDeTiempo
}
const LineaDeTiempo = await componente()

function buscar(el: unknown, si: (e: Elemento) => boolean, hallados: Elemento[] = []): Elemento[] {
  if (Array.isArray(el)) for (const h of el) buscar(h, si, hallados)
  else if (el && typeof el === 'object' && 'props' in el) {
    const e = el as Elemento
    if (si(e)) hallados.push(e)
    buscar(e.props.children, si, hallados)
  }
  return hallados
}
const conClase = (c: string) => (e: Elemento) =>
  typeof e.props.className === 'string' && e.props.className.split(' ').includes(c)

// Tres clips de 6 s; la vista empieza en x = 0 y, sin medir su ancho, va a 20 px por segundo.
const PX = 20
const ESCENAS = ['esc-01', 'esc-02', 'esc-03'].map((id, i) => ({
  id,
  marca: String(i + 1),
  nombre: id,
  desde: i * 6,
  hasta: i * 6 + 6
}))

/** La línea de tiempo en modo recorte, con lo que llama al padre anotado, y el puntero para manejarla. */
function montar() {
  const llamadas: { ir: [number, Props][]; reordenar: [string, number][]; marca: unknown[][] } = {
    ir: [],
    reordenar: [],
    marca: []
  }
  const editar = {
    onReordenar: (id: string, destino: number) => llamadas.reordenar.push([id, destino]),
    onMarca: (...a: unknown[]) => llamadas.marca.push(a),
    onBorde: () => {},
    onUnion: () => {},
    union: () => undefined
  }
  const arbol = LineaDeTiempo({
    sessionId: 's',
    duracion: 18,
    reloj: { get: () => 0, set: () => {} },
    playing: false,
    escenas: ESCENAS,
    piezas: [],
    pistas: [],
    sinEscenas: '',
    onIr: (t: number, o: Props) => llamadas.ir.push([t, o]),
    onRango: () => {},
    onEscena: () => {},
    onPieza: () => {},
    editar
  })
  const vista = buscar(arbol, conClase('linea-scroll'))[0]
  const nodoVista = {
    scrollLeft: 0,
    clientWidth: 1000,
    getBoundingClientRect: () => ({ left: 0, right: 1000, top: 0, bottom: 200 }),
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    hasPointerCapture: () => true
  }
  ;(vista.props.ref as { current: unknown }).current = nodoVista
  // La pista de escenas es un componente aparte: se arma con sus props.
  const pista = buscar(arbol, (e) => typeof e.type === 'function' && (e.type as { name: string }).name === 'Escenas')[0]
  const escenas = (pista.type as Componente)(pista.props)
  const clips = new Map(buscar(escenas, conClase('clip')).map((c) => [c.props['data-id'] as string, c]))

  const oyentes = new Map<string, Set<(ev: unknown) => void>>()
  const g = globalThis as unknown as Props
  g.addEventListener = (tipo: string, f: (ev: unknown) => void) => {
    if (!oyentes.has(tipo)) oyentes.set(tipo, new Set())
    oyentes.get(tipo)?.add(f)
  }
  g.removeEventListener = (tipo: string, f: (ev: unknown) => void) => oyentes.get(tipo)?.delete(f)
  const window = (tipo: string, ev: unknown) => {
    for (const f of [...(oyentes.get(tipo) ?? [])]) f(ev)
  }

  /** El evento de React de un gesto que empieza en `x`, sobre el clip `id` o fuera de los clips. */
  const evento = (x: number, id?: string, extra: Props = {}) => {
    const nodoClip = id && { dataset: { id }, closest: (s: string) => (s === '.clip' ? nodoClip : null) }
    return {
      button: 0,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      clientX: x,
      clientY: 100,
      pointerId: 1,
      target: { closest: (s: string) => (id && s === '.clip' ? nodoClip : s === '.linea-scroll' ? nodoVista : null) },
      currentTarget: null as unknown,
      preventDefault: () => {},
      stopPropagation: () => {},
      ...extra
    }
  }
  const puntero = {
    /** Como el navegador con React: el clip y luego la vista reciben el `pointerdown`; después no hay `currentTarget`. */
    abajo(x: number, id?: string, extra: Props = {}) {
      const e = evento(x, id, extra)
      const enClip = id ? (clips.get(id)?.props.onPointerDown as ((e: unknown) => void) | undefined) : undefined
      if (enClip) {
        e.currentTarget = { ...nodoVista, closest: (s: string) => (s === '.linea-scroll' ? nodoVista : null) }
        enClip(e)
      }
      e.currentTarget = nodoVista
      ;(vista.props.onPointerDown as (e: unknown) => void)(e)
      e.currentTarget = null
    },
    mover(x: number) {
      const ev = { pointerId: 1, clientX: x, clientY: 100, shiftKey: false }
      window('pointermove', ev)
      ;(vista.props.onPointerMove as (e: unknown) => void)({ ...evento(x), currentTarget: nodoVista })
    },
    arriba(x: number) {
      window('pointerup', { pointerId: 1, clientX: x, clientY: 100 })
      ;(vista.props.onPointerUp as (e: unknown) => void)({ ...evento(x), currentTarget: nodoVista })
    },
    cancelar() {
      window('pointercancel', { pointerId: 1 })
      ;(vista.props.onPointerCancel as (e: unknown) => void)({ ...evento(0), currentTarget: nodoVista })
    },
    tecla(key: string) {
      window('keydown', { key, preventDefault: () => {}, stopPropagation: () => {} })
    },
    oyentes: () => [...oyentes.values()].reduce((n, s) => n + s.size, 0),
    cerrar() {
      delete g.addEventListener
      delete g.removeEventListener
    }
  }
  return { llamadas, puntero }
}

/** Corre el gesto con la línea montada y la limpia aunque falle. */
function conLinea(f: (l: ReturnType<typeof montar>) => void) {
  const l = montar()
  try {
    f(l)
  } finally {
    l.puntero.cerrar()
  }
}

test('arrastrar un clip no lee el evento de React cuando React ya lo soltó (issue 114)', () => {
  conLinea(({ puntero }) => {
    puntero.abajo(2 * PX, 'esc-01')
    for (let x = 3 * PX; x <= 15 * PX; x += PX) puntero.mover(x)
    puntero.arriba(15 * PX)
  })
})

test('un clic en un clip, sin pasar el umbral, lleva el cabezal y marca el corte, sin reordenar', () => {
  conLinea(({ llamadas, puntero }) => {
    puntero.abajo(2 * PX, 'esc-01')
    puntero.mover(2 * PX + 5)
    puntero.arriba(2 * PX + 5)
    assert.deepEqual(llamadas.reordenar, [])
    assert.equal(llamadas.marca.length, 1)
    assert.deepEqual(llamadas.marca[0][1], 'video')
    assert.ok(llamadas.ir.at(-1)?.[1].fin, 'al soltar, el cabezal queda en el clic')
  })
})

test('pasado el umbral, el clip se suelta entre los clips y el cabezal se queda donde se apretó', () => {
  conLinea(({ llamadas, puntero }) => {
    puntero.abajo(2 * PX, 'esc-01')
    const antes = llamadas.ir.length
    for (const x of [3, 8, 13, 16]) puntero.mover(x * PX)
    // Sin recorrer mientras se mueve el clip: el único aviso es el del final, en el segundo donde se apretó.
    assert.equal(llamadas.ir.length, antes)
    puntero.arriba(16 * PX)
    assert.deepEqual(llamadas.reordenar, [['esc-01', 3]], 'tras la mitad del último clip: al final')
    assert.deepEqual(llamadas.ir.at(-1), [2, { recorriendo: true, fin: true }])
    assert.deepEqual(llamadas.marca, [], 'mover un clip no marca un corte')
    assert.equal(puntero.oyentes(), 0, 'al soltar no quedan oyentes')
  })
  conLinea(({ llamadas, puntero }) => {
    puntero.abajo(14 * PX, 'esc-03')
    puntero.mover(4 * PX)
    puntero.arriba(4 * PX)
    assert.deepEqual(llamadas.reordenar, [['esc-03', 1]], 'antes de la mitad del segundo clip: segundo')
  })
})

test('soltar el clip donde estaba no cambia nada', () => {
  for (const x of [1, 4, 7]) {
    conLinea(({ llamadas, puntero }) => {
      puntero.abajo(2 * PX, 'esc-01')
      puntero.mover(10 * PX)
      puntero.mover(x * PX)
      puntero.arriba(x * PX)
      assert.deepEqual(llamadas.reordenar, [], `soltado en ${x} s`)
    })
  }
})

test('Escape o un puntero perdido cancelan el arrastre sin cambios', () => {
  conLinea(({ llamadas, puntero }) => {
    puntero.abajo(2 * PX, 'esc-01')
    puntero.mover(16 * PX)
    puntero.tecla('Escape')
    puntero.mover(17 * PX)
    puntero.arriba(17 * PX)
    assert.deepEqual(llamadas.reordenar, [])
    assert.deepEqual(llamadas.marca, [])
    assert.equal(puntero.oyentes(), 0)
  })
  conLinea(({ llamadas, puntero }) => {
    puntero.abajo(2 * PX, 'esc-01')
    puntero.mover(16 * PX)
    puntero.cancelar()
    assert.deepEqual(llamadas.reordenar, [])
    assert.equal(puntero.oyentes(), 0)
  })
})

test('fuera de los clips, arrastrar recorre el video como siempre', () => {
  conLinea(({ llamadas, puntero }) => {
    puntero.abajo(2 * PX)
    for (const x of [4, 9, 12]) puntero.mover(x * PX)
    puntero.arriba(12 * PX)
    assert.deepEqual(
      llamadas.ir.map(([t]) => t),
      [2, 4, 9, 12, 12]
    )
    assert.deepEqual(llamadas.reordenar, [])
  })
})
