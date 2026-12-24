import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import type { AvisoRedes, CalendarioRed, EstadoRitmo } from '../../shared/types'
import { emitir, escuchar } from './senales'

// Los avisos viajan por la ventana: aquí la hace un `EventTarget`.
const ventana = new EventTarget()
Object.assign(globalThis, {
  document: { body: null },
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  dispatchEvent: ventana.dispatchEvent.bind(ventana)
})
for (const guardado of ['localStorage', 'sessionStorage'])
  Object.defineProperty(globalThis, guardado, { value: { getItem: () => null } })

test('quien escucha recibe lo que se emite, y al dejar de escuchar ya no', () => {
  const citas: string[] = []
  const hilos: unknown[] = []
  const dejarCita = escuchar('cita', (c) => citas.push(c))
  const dejarEtapas = escuchar('etapas', (id) => hilos.push(id))
  emitir('cita', 'uno')
  emitir('etapas', 'h1')
  emitir('etapas')
  assert.deepEqual(citas, ['uno'], 'cada aviso llega solo a los suyos')
  assert.deepEqual(hilos, ['h1', undefined], 'sin nada llega `undefined`, no `null`')
  dejarCita()
  emitir('cita', 'dos')
  emitir('etapas', 'h2')
  dejarEtapas()
  assert.deepEqual(citas, ['uno'])
  assert.deepEqual(hilos, ['h1', undefined, 'h2'], 'dejar uno no deja los demás')
})

test('se entiende con los eventos de la ventana de siempre, en los dos sentidos', () => {
  let veces = 0
  const dejar = escuchar('videos', () => veces++)
  dispatchEvent(new Event('hermit-videos'))
  assert.equal(veces, 1)
  dejar()

  const llegan: unknown[] = []
  const oir = (e: Event) => llegan.push((e as CustomEvent).detail)
  const nombres = ['hermit-recortes', 'hermit:cita', 'comunidad:abrir', 'hermit-envivo']
  for (const n of nombres) addEventListener(n, oir)
  const push = { type: 'recortes', proyecto: 'p', evento: 'timeline' } as const
  emitir('recortes', push)
  emitir('cita', 'uno')
  emitir('comunidad-abrir')
  emitir('envivo', null)
  for (const n of nombres) removeEventListener(n, oir)
  assert.deepEqual(llegan, [push, 'uno', undefined, null])
})

test('un nombre o un dato equivocado no pasa el typecheck', () => {
  // No se llama: lo comprueba `npm run typecheck`, que falla si una de estas líneas deja de ser un error.
  void (() => {
    // @ts-expect-error: no existe
    emitir('vidoes')
    // @ts-expect-error: no existe
    escuchar('vidoes', () => {})
    // @ts-expect-error: `redes` siempre lleva su aviso
    emitir('redes')
    // @ts-expect-error: `redes-releer` no lleva nada
    emitir('redes-releer', AVISO)
    // @ts-expect-error: una cita es texto
    emitir('cita', 1)
    // @ts-expect-error: lo que llega es texto
    escuchar('cita', (c: number) => c)
  })
})

test('en web/src, los avisos propios de la ventana pasan por senales.ts', () => {
  // Los que aún van a mano: los del editor (spec 22) y los de imágenes (spec 23). Al pasarlos, salen de aquí.
  const A_MANO = ['AppNuevo', 'Editor', 'RecortesClip', 'Monitor', 'EstudioImagenes', 'MisImagenes']
  const carpeta = new URL('./', import.meta.url)
  const sueltos = readdirSync(carpeta, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) && f !== 'senales.ts')
    .filter((f) => !A_MANO.includes(f.replace(/\.tsx$/, '')))
    .flatMap((f) => {
      const texto = readFileSync(new URL(f.replaceAll('\\', '/'), carpeta), 'utf8')
      // Un evento del navegador es una palabra en minúsculas («keydown»); un nombre con guion o dos puntos, o guardado en
      // una constante, es propio.
      const oye = /\b(?:add|remove)EventListener\(\s*(?!'[a-z]+')[^\s,]+/g
      const avisa = /\bnew (?:Custom)?Event\b(?!Source)/g
      return [...texto.matchAll(oye), ...texto.matchAll(avisa)].map((m) => `${f}: ${m[0]}`)
    })
  assert.deepEqual(sueltos, [], 'usa `emitir` y `escuchar` de senales.ts')
})

/**
 * Un React mínimo que monta de verdad: guarda el estado de cada componente por su sitio en el árbol, corre sus efectos
 * cuando cambian sus dependencias y los limpia al quitarlo. Sin navegador: el resultado es el texto y los botones.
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
    const h = [typeof v === 'function' ? v() : v, (x) => void (h[0] = typeof x === 'function' ? x(h[0]) : x)]
    return h
  })
export const useRef = (v) => hook(() => ({ current: v }))
export const useEffect = (f, deps) => {
  const h = hook(() => ({}))
  if (!cambio(h.deps, deps)) return
  h.deps = deps
  h.pendiente = f
}
export const useMemo = (f, deps) => {
  const h = hook(() => ({}))
  if (cambio(h.deps, deps)) (h.deps = deps), (h.v = f())
  return h.v
}
export const useSyncExternalStore = (_, leer) => leer()
export const useLayoutEffect = useEffect, useCallback = (f) => f, memo = (f) => f
export const createContext = (v) => ({ v }), useContext = (c) => c.v, useId = () => 'id'
export const Fragment = 'fragmento'
export const createPortal = (hijo) => hijo
export const jsx = (type, props, key) => ({ type, props, key })
export const jsxs = jsx

export function montar(elemento) {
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
      if (typeof e.type !== 'function') return nodos.push(e), andar(e.props.children, sitio + '/' + String(e.type))
      const s = sitio + '/' + e.type.name
      vistos.add(s)
      if (!sitios.has(s)) sitios.set(s, { hooks: [] })
      actual = sitios.get(s)
      actual.n = 0
      andar(e.type(e.props), s)
    }
    andar(elemento, '')
    for (const [s, v] of sitios) if (!vistos.has(s)) limpiar(v), sitios.delete(s)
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
    for (let i = 0; i < 6; i++) pintar(), await new Promise((r) => setTimeout(r))
    return pintar()
  }
  return { ver, quitar: () => (sitios.forEach(limpiar), sitios.clear()) }
}
`

type Nodo = { type: string; props: { className?: string; children?: unknown; onClick?(): void } }
type Pantalla = { ver(): Promise<{ texto: string; nodos: Nodo[] }>; quitar(): void }
type Componentes = {
  montar(e: unknown): Pantalla
  jsx(tipo: unknown, props: object): unknown
  AvisoRedes: unknown
  RedesOpciones: unknown
  Ritmos: unknown
}

/** Los componentes de verdad de `Redes.tsx` y `Ritmos.tsx`, con el React de arriba. */
async function componentes(): Promise<Componentes> {
  const salida = await build({
    stdin: {
      contents: `export { montar, jsx } from 'react'
export { AvisoRedes, RedesOpciones } from './Redes'
export { Ritmos } from './Ritmos'`,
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
          b.onResolve({ filter: /\.css$/ }, () => ({ path: 'css', namespace: 'vacio' }))
          // Lo que no hace falta aquí no se dibuja.
          b.onResolve({ filter: /^\.\/(Composer|GuiaFacebook|Logos|Navegador|avisos)$/ }, (a) => ({
            path: a.path,
            namespace: 'vacio'
          }))
          b.onLoad({ filter: /.*/, namespace: 'minimo' }, () => ({ contents: REACT_MINIMO, loader: 'js' }))
          b.onLoad({ filter: /.*/, namespace: 'vacio' }, () => ({
            contents: 'module.exports = new Proxy({}, { get: () => () => null })',
            loader: 'js'
          }))
        }
      }
    ]
  })
  return import(`data:text/javascript;base64,${Buffer.from(salida.outputFiles[0].text).toString('base64')}`)
}

const AVISO: AvisoRedes = {
  fallos: [{ cardId: 'top', titulo: 'Top', n: 2 }],
  sinVideo: [{ red: 'instagram', estado: 'error', texto: '', tags: [], ruta: 'a.mp4', huella: 'h', t: 0 }],
  sinSesion: []
}
const RITMO: EstadoRitmo = {
  ritmo: { porDia: 1, cadaDias: 1, inicio: '2026-01-01', desde: '09:00', cadaMin: 60 },
  conectada: true,
  cambian: 3,
  fijas: 0
}

test('lo que falló en redes sigue a la vista cuando otra pantalla solo pide volver a leer', async (t) => {
  const pedidas: string[] = []
  const respuestas: Record<string, unknown> = {
    '/api/redes': [{ id: 'instagram', nombre: 'Instagram', cuenta: '@yo', ritmo: RITMO.ritmo, token: true }],
    '/api/redes/aviso': AVISO,
    '/api/redes/calendario': [
      { red: 'instagram', porDia: 1, dias: [], siguiente: '2026-01-02 09:00' }
    ] satisfies CalendarioRed[],
    '/api/redes/reacomodar': { ...RITMO, cambian: 0, movidas: 3 },
    '/api/youtube/ritmo': { ...RITMO, conectada: false }
  }
  t.mock.method(globalThis, 'fetch', async (ruta: string) => {
    pedidas.push(ruta)
    return Response.json(respuestas[ruta] ?? RITMO)
  })
  const { montar, jsx, AvisoRedes, RedesOpciones, Ritmos } = await componentes()
  const barra = montar(jsx(AvisoRedes, { connected: true }))
  const opciones = montar(jsx(RedesOpciones, {}))
  const ritmos = montar(jsx(Ritmos, {}))
  t.after(() => {
    for (const p of [barra, opciones, ritmos]) p.quitar()
  })
  const pulsar = async (texto: string) => {
    const { nodos } = await ritmos.ver()
    const botones = nodos.filter((n) => n.type === 'button' && n.props.className === 'primary')
    const boton = botones.findLast((n) => JSON.stringify(n.props.children).includes(texto))
    assert.ok(boton, `está el botón «${texto}»`)
    boton.props.onClick?.()
  }
  assert.match((await barra.ver()).texto, /2 fallaron en redes · Top/)
  const antes = (await opciones.ver()).texto
  assert.match(antes, /a\.mp4Falló en Instagram/)

  // «Pasar al ritmo nuevo»: el botón y su confirmación. Al terminar avisa a las demás pantallas para que vuelvan a leer.
  await pulsar('Pasar al ritmo nuevo')
  const calendarios = () => pedidas.filter((r) => r === '/api/redes/calendario').length
  const leidos = calendarios()
  await pulsar('Pasar al ritmo nuevo')
  assert.match((await ritmos.ver()).texto, /3 publicaciones cambiaron de hora/)
  assert.ok(calendarios() > leidos, 'las que solo leen sí vuelven a leer')
  assert.match((await barra.ver()).texto, /2 fallaron en redes · Top/, 'el aviso de la barra lateral sigue')
  assert.equal((await opciones.ver()).texto, antes, 'y el de Opciones también')
})
