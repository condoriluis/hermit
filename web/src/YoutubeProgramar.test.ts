import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import type { BorradorYoutube, CatalogoYoutube, VideoParaYoutube } from '../../shared/youtube'

// La ventana del navegador, para `Escape` y los avisos de senales.ts.
const ventana = new EventTarget()
Object.assign(globalThis, {
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  dispatchEvent: ventana.dispatchEvent.bind(ventana)
})
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null } })

/**
 * La revisión de YouTube, montada de verdad con un React mínimo que respeta `memo` y `useCallback`: una fila que no se
 * vuelve a dibujar conserva sus manejadores de antes, y aquí se pulsan esos. Lo que se publica en el canal tiene que ser
 * lo que se ve, aunque la fila lleve rato sin dibujarse.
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
export const useRef = (v) => hook(() => ({ current: v }))
export const useEffect = (f, deps) => {
  const h = hook(() => ({}))
  if (!cambio(h.deps, deps)) return
  h.deps = deps
  h.pendiente = f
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
    // «video»: en cuál está cada nodo, por la clave de su fila.
    const andar = (e, sitio, fila) => {
      if (Array.isArray(e)) return e.forEach((x, i) => andar(x, sitio + '/' + (x?.key ?? i), fila))
      if (e === null || typeof e !== 'object') return
      const video = /^h\\d+$/.test(e.key) ? e.key : fila
      const conMemo = e.type.tipo
      const tipo = conMemo ?? e.type
      if (typeof tipo !== 'function') {
        nodos.push({ type: tipo, props: e.props, video })
        return andar(e.props.children, sitio + '/' + String(tipo), video)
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
        alDibujar(tipo.name, e.key)
      }
      andar(s.salida, id, video)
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
    return nodos
  }
  return { pintar, quitar: () => (sitios.forEach(limpiar), sitios.clear()) }
}
`

type Evento = { target: { value?: string; checked?: boolean; files?: File[] } }
type Nodo = {
  type: string
  video?: string
  props: Record<string, unknown> & {
    value?: string
    checked?: boolean
    children?: unknown
    onClick?(): void
    onChange?(e: Evento): void
  }
}
type Modulo = {
  montar(e: unknown, alDibujar: (nombre: string, clave?: string) => void): { pintar(): Nodo[]; quitar(): void }
  jsx(tipo: unknown, props: object): unknown
  RevisionYoutube: unknown
}

async function modulo(): Promise<Modulo> {
  const salida = await build({
    stdin: {
      contents: `export { montar, jsx } from 'react'\nexport { RevisionYoutube } from './YoutubeProgramar'`,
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
          b.onResolve({ filter: /\.css$|^\.\/Confirm$/ }, () => ({ path: 'nada', namespace: 'vacio' }))
          b.onLoad({ filter: /.*/, namespace: 'minimo' }, () => ({ contents: REACT_MINIMO, loader: 'js' }))
          b.onLoad({ filter: /.*/, namespace: 'vacio' }, () => ({ contents: 'export const Confirm = () => null' }))
        }
      }
    ]
  })
  return import(`data:text/javascript;base64,${Buffer.from(salida.outputFiles[0].text).toString('base64')}`)
}

function videoDe(i: number): VideoParaYoutube {
  const base = { cardId: 'c', ruta: `/v/${i}.mp4`, huella: `h${i}` }
  const miniatura = { ruta: `/v/${i}.png`, nombre: `${i}.png`, src: `/m/${i}`, huella: `m${i}` }
  return {
    ...base,
    src: `/v/${i}`,
    titulo: `Video ${i}`,
    estilo: 'Documental',
    duracion: 60,
    formato: 'horizontal',
    miniaturas: [miniatura],
    borrador: {
      ...base,
      titulo: `Video ${i}`,
      descripcion: `Descripción ${i}`,
      privacidad: 'private',
      infantil: false,
      sintetico: false,
      cuando: `2099-01-0${i + 1}T12:00:00.000Z`,
      miniatura: miniatura.ruta,
      huellaMiniatura: miniatura.huella,
      revisado: true
    },
    alternativas: [`Alternativa ${i}`]
  }
}

/** La pantalla abierta con `n` videos, el último subiendo, para que el catálogo se vuelva a leer. */
async function abrir(t: TestContext, n: number) {
  const videos = Array.from({ length: n }, (_, i) => videoDe(i))
  const subiendo = videos[n - 1]
  subiendo.subida = { estado: 'subiendo', enviados: 1, total: 100, datos: subiendo.borrador }
  const servidor = { videos, posts: [] as { ruta: string; cuerpo: { borradores: BorradorYoutube[] } }[] }
  const relojes = new Set<() => void>()
  t.mock.method(globalThis, 'setInterval', (f: () => void) => (relojes.add(f), f))
  t.mock.method(globalThis, 'clearInterval', (f: () => void) => void relojes.delete(f))
  t.mock.method(globalThis, 'fetch', async (ruta: string, opciones?: RequestInit) => {
    if (ruta.startsWith('/api/upload')) return Response.json({ path: '/adjuntos/nueva.png' })
    if (ruta === '/api/youtube/elegir-miniatura')
      return Response.json({ ruta: '/adjuntos/nueva.png', nombre: 'nueva.png', src: '/m/nueva', huella: 'mn' })
    if (opciones?.method === 'POST') {
      servidor.posts.push({ ruta, cuerpo: JSON.parse(String(opciones.body)) })
      return Response.json({ encolados: 1 })
    }
    if (ruta === '/api/state') return Response.json({ models: [] })
    return Response.json({
      conexion: { cliente: true, cuenta: null, conectando: false, programar: true },
      videos: servidor.videos,
      verticales: 0,
      ritmo: { porDia: 1, cadaDias: 1, inicio: '2026-01-01', desde: '09:00', cadaMin: 60 },
      ocupadas: []
    } satisfies CatalogoYoutube)
  })
  const { montar, jsx, RevisionYoutube } = await modulo()
  let dibujadas: string[] = []
  const pantalla = montar(jsx(RevisionYoutube, { cerrar() {} }), (nombre, clave) => {
    if (nombre === 'FilaYoutube') dibujadas.push(clave!)
  })
  t.after(() => pantalla.quitar())
  const ver = async () => {
    for (let i = 0; i < 12; i++) {
      pantalla.pintar()
      await new Promise((r) => setImmediate(r))
    }
    return pantalla.pintar()
  }
  const buscar = async (que: string, cumple: (n: Nodo) => boolean) => {
    const nodo = (await ver()).find(cumple)
    assert.ok(nodo, `está ${que}`)
    return nodo
  }
  const campo = (nombre: string) => buscar(nombre, (n) => n.props['aria-label'] === nombre)
  const enFila = (i: number, que: string, cumple: (n: Nodo) => boolean) =>
    buscar(`${que} del video ${i}`, (n) => n.video === `h${i}` && cumple(n))
  // La etiqueta «Título y miniatura revisados» lleva dentro la casilla.
  const revisado = async (i: number) => {
    const etiqueta = await enFila(i, 'revisado', (n) => String(n.props.className).startsWith('youtube-revisado'))
    return (etiqueta.props.children as Nodo[])[0]
  }
  await ver()
  return {
    servidor,
    ver,
    campo,
    enFila,
    revisado,
    /** Las filas que dibuja `hacer`, con repetición. */
    async dibuja(hacer: () => unknown) {
      await ver()
      dibujadas = []
      await hacer()
      await ver()
      return dibujadas
    },
    leerCatalogo: () => {
      for (const f of relojes) f()
    },
    async programar() {
      const boton = await buscar('Programar', (n) => n.type === 'button' && /^Programar/.test(String(n.props.children)))
      assert.equal(boton.props.disabled, false, 'se puede programar')
      boton.props.onClick?.()
      await ver()
      return servidor.posts.find((p) => p.ruta === '/api/youtube/programar')!.cuerpo.borradores
    }
  }
}

const escribir = (n: Nodo, value: string) => n.props.onChange!({ target: { value } })
const marcar = (n: Nodo, checked: boolean) => n.props.onChange!({ target: { checked } })

test('escribir en un título solo dibuja su fila, y releer el catálogo solo las que cambiaron', async (t) => {
  const p = await abrir(t, 6)
  const teclas = await p.dibuja(async () => {
    for (const titulo of ['V', 'Vi', 'Vid']) escribir(await p.campo('Título de Video 2'), titulo)
  })
  assert.deepEqual(teclas, ['h2', 'h2', 'h2'])
  assert.deepEqual(await p.dibuja(p.leerCatalogo), [], 'una lectura igual no dibuja ninguna')

  const { videos } = p.servidor
  p.servidor.videos = videos.map((v) => (v.subida ? { ...v, subida: { ...v.subida, enviados: 50 } } : v))
  assert.deepEqual(await p.dibuja(p.leerCatalogo), ['h5'], 'solo la que avanzó')
  const avance = await p.enFila(5, 'avance', (n) => n.type === 'progress')
  assert.equal(avance.props.value, 50)
})

test('editar quita «revisado» solo a ese video, y uno cerrado enseña lo del servidor', async (t) => {
  const p = await abrir(t, 4)
  escribir(await p.campo('Descripción de Video 1'), 'Otra')
  assert.deepEqual(await Promise.all([0, 1, 2].map(async (i) => (await p.revisado(i)).props.checked)), [
    true,
    false,
    true
  ])
  // La fecha no es editorial: no lo quita.
  escribir(await p.campo('Fecha de Video 0'), '2099-02-01T10:00')
  assert.equal((await p.revisado(0)).props.checked, true)

  // El 1 pasa a la cola desde otro sitio: lo que se escribió aquí ya no vale.
  const { videos } = p.servidor
  const borrador = { ...videos[1].borrador, titulo: 'El del servidor' }
  p.servidor.videos = videos.map((v, i) =>
    i === 1 ? { ...v, borrador, subida: { estado: 'cola', enviados: 0, total: 1, datos: borrador } } : v
  )
  p.leerCatalogo()
  assert.equal((await p.campo('Título de Video 1')).props.value, 'El del servidor')
  assert.equal((await p.campo('Descripción de Video 1')).props.value, 'Descripción 1')
})

test('se programa lo que se ve, aunque los manejadores de la fila sean de hace rato', async (t) => {
  const p = await abrir(t, 5)
  // Los de la primera vez que se dibujó cada fila: se usan después de otros cambios, en su fila y en las demás.
  const titulo0 = await p.campo('Título de Video 0')
  const descripcion0 = await p.campo('Descripción de Video 0')
  const elegir1 = await p.campo('Seleccionar Video 1')
  const elegir2 = await p.campo('Seleccionar Video 2')
  const importar3 = await p.enFila(3, 'importar', (n) => n.props.type === 'file')
  const infantil3 = await p.enFila(3, 'para niños', (n) => n.props.type === 'checkbox' && n.props.checked === false)

  escribir(titulo0, 'Título nuevo')
  marcar(elegir1, false)
  await p.ver()
  escribir(descripcion0, 'Descripción nueva')
  marcar(elegir2, false)
  await p.ver()
  marcar(elegir1, true)
  marcar(infantil3, true)
  importar3.props.onChange!({ target: { value: '', files: [new File(['x'], 'nueva.png')] } })
  await p.ver()
  p.leerCatalogo()
  for (const i of [0, 3]) marcar(await p.revisado(i), true)

  const enviados = await p.programar()
  const b = (i: number) => videoDe(i).borrador
  assert.deepEqual(enviados, [
    { ...b(0), titulo: 'Título nuevo', descripcion: 'Descripción nueva' },
    b(1),
    { ...b(3), infantil: true, miniatura: '/adjuntos/nueva.png', huellaMiniatura: 'mn' }
  ])
  const guardados = p.servidor.posts.find((x) => x.ruta === '/api/youtube/borradores')!.cuerpo.borradores
  assert.deepEqual(guardados, [enviados[0], enviados[1], b(2), enviados[2]], 'y se guarda también lo no elegido')
})
