import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { Pieza, PiezasDeTodos } from '../../shared/types'
import { componentes } from './react-de-prueba'

/*
 * La lista de las galerías, con «Mis artículos» montada de verdad y un servidor simulado que contesta cuando la prueba
 * quiere. El reloj también es de la prueba: nada espera milisegundos.
 */

/** Una ventana nueva: la lista de otra prueba ya no oye nada. */
function ventana() {
  const v = new EventTarget()
  Object.assign(globalThis, {
    addEventListener: v.addEventListener.bind(v),
    removeEventListener: v.removeEventListener.bind(v),
    dispatchEvent: v.dispatchEvent.bind(v),
    IntersectionObserver: class {
      observe() {}
      disconnect() {}
    }
  })
}

type Modulo = {
  MisArticulos: unknown
  Mirar: unknown
  vistas: { datos: PiezasDeTodos | null; error: string }[]
  emitir(nombre: string, dato?: unknown): void
  ponerIdioma(idioma: string): void
}
const codigo = `
export { MisArticulos } from './MisArticulos'
export { emitir } from './senales'
export { ponerIdioma } from '../../shared/idioma'
import { usePiezas } from './Piezas'
export const vistas = []
/** Una galería que solo apunta lo que recibe en cada dibujo. */
export function Mirar({ cards, sessions }) {
  vistas.push(usePiezas(cards, sessions))
  return null
}`

const articulo = (nombre: string, titulo = nombre): Pieza =>
  ({ tipo: 'articulo', ruta: `/a/${nombre}`, archivo: `${nombre}.md`, titulo, t: 1, cardId: 'c' }) as Pieza

/** Cada prueba empieza con la app recién abierta: sin memoria. */
async function app(t: TestContext) {
  ventana()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const m = await componentes<Modulo>(
    `${codigo}\nexport const prueba = ${JSON.stringify(t.name)}`,
    /^\.\/(Confirm|Iconos)$/
  )
  const pedidos: ((r: Response) => void)[] = []
  t.mock.method(globalThis, 'fetch', (url: string) => {
    if (url === '/api/piezas/borrar')
      return Promise.resolve(
        a.noBorra
          ? Response.json({ error: 'Un agente trabaja en su carpeta.' }, { status: 409 })
          : Response.json({ ok: true })
      )
    assert.equal(url, '/api/piezas')
    return new Promise<Response>((r) => pedidos.push(r))
  })
  const abrir = (que: unknown = m.MisArticulos) => {
    const g = m.montar(m.jsx(que, { cards: [], sessions: [] }))
    t.after(g.quitar)
    return {
      ...g,
      /** Lo que se ve cuando ya no cambia nada, con lo que se dejó para el siguiente turno. */
      ver: async () => {
        await g.ver()
        t.mock.timers.tick(0)
        return g.ver()
      }
    }
  }
  const a = {
    ...m,
    noBorra: false,
    pedidos,
    abrir,
    /** Llega un aviso y pasa el rato en que se junta lo que llega a la vez. */
    async avisar(g: { ver(): Promise<unknown> }, nombre: string) {
      m.emitir(nombre)
      await g.ver()
      t.mock.timers.tick(300)
    },
    luego: () => t.mock.timers.tick(300),
    contestar: (i: number, piezas: Pieza[], redes?: PiezasDeTodos['redes']) =>
      pedidos[i](Response.json({ piezas, redes })),
    fallar: (i: number) => pedidos[i](Response.json({ error: 'se rompió' }, { status: 500 }))
  }
  return a
}
type App = Awaited<ReturnType<typeof app>>

/** Una galería ya vista y cerrada: la memoria tiene A y B. */
async function yaVista(a: App) {
  const g = a.abrir()
  await g.ver()
  a.contestar(0, [articulo('A'), articulo('B')])
  assert.match((await g.ver()).texto, /2 artículos.*A.*B/)
  g.quitar()
}

test('la primera visita dice que busca; la segunda enseña la última lista en el primer dibujo y pide otra', async (t) => {
  const a = await app(t)
  const g = a.abrir()
  assert.match((await g.ver()).texto, /Buscando/)
  a.contestar(0, [articulo('A')])
  assert.match((await g.ver()).texto, /1 artículo,.*A/)
  g.quitar()
  a.vistas.length = 0
  await a.abrir(a.Mirar).ver()
  assert.deepEqual(
    a.vistas[0].datos?.piezas.map((p) => p.titulo),
    ['A']
  )
  assert.equal(a.pedidos.length, 2)
})

test('la memoria es una sola: diez visitas y la última lista, sin guardar las de antes', async (t) => {
  const a = await app(t)
  for (let i = 0; i < 10; i++) {
    const g = a.abrir()
    await g.ver()
    a.contestar(i, [articulo(`V${i}`)])
    await g.ver()
    g.quitar()
  }
  const { texto } = await a.abrir().ver()
  assert.match(texto, /1 artículo,.*V9/)
  assert.doesNotMatch(texto, /V[0-8]/)
})

test('lo cambiado y lo borrado fuera quedan bien en cuanto llega la lista nueva', async (t) => {
  const a = await app(t)
  await yaVista(a)
  const g = a.abrir()
  assert.match((await g.ver()).texto, /A.*B/)
  a.contestar(1, [articulo('A', 'Otro título')])
  const { texto } = await g.ver()
  assert.match(texto, /1 artículo,.*Otro título/)
  assert.doesNotMatch(texto, /B/)
})

test('la respuesta de un pedido viejo no quita la de uno nuevo', async (t) => {
  const a = await app(t)
  const g = a.abrir()
  await g.ver()
  await a.avisar(g, 'etapas')
  assert.equal(a.pedidos.length, 2)
  a.contestar(1, [articulo('Nueva')])
  assert.match((await g.ver()).texto, /Nueva/)
  a.contestar(0, [articulo('Vieja')])
  const { texto } = await g.ver()
  assert.match(texto, /Nueva/)
  assert.doesNotMatch(texto, /Vieja/)
})

test('un error deja la última lista y lo dice; con la siguiente buena se quita', async (t) => {
  const a = await app(t)
  await yaVista(a)
  const g = a.abrir()
  await g.ver()
  a.fallar(1)
  assert.match((await g.ver()).texto, /2 artículos.*No se pudo actualizar; ves la última lista\. se rompió.*A.*B/)
  await a.avisar(g, 'etapas')
  a.contestar(2, [articulo('A')])
  const { texto } = await g.ver()
  assert.match(texto, /1 artículo,/)
  assert.doesNotMatch(texto, /No se pudo/)
})

test('sin ninguna lista, el error se dice tal cual', async (t) => {
  const a = await app(t)
  const g = a.abrir()
  await g.ver()
  a.fallar(0)
  const { texto } = await g.ver()
  assert.match(texto, /se rompió/)
  assert.doesNotMatch(texto, /última lista/)
})

test('el error de un pedido viejo no se dice si hay otro en camino', async (t) => {
  const a = await app(t)
  const g = a.abrir()
  await g.ver()
  await a.avisar(g, 'etapas')
  a.fallar(0)
  assert.doesNotMatch((await g.ver()).texto, /se rompió/)
  a.contestar(1, [articulo('A')])
  assert.match((await g.ver()).texto, /1 artículo,.*A/)
})

test('tras un cambio propio, otra galería no enseña la lista de antes: espera a la nueva', async (t) => {
  const a = await app(t)
  await yaVista(a)
  // Un pedido que salió antes de borrar tampoco vale: aún trae lo borrado.
  const g = a.abrir()
  await g.ver()
  a.emitir('videos')
  g.quitar()
  const otra = a.abrir()
  assert.match((await otra.ver()).texto, /Buscando/)
  a.contestar(1, [articulo('A'), articulo('B')])
  assert.match((await otra.ver()).texto, /Buscando/)
  a.contestar(2, [articulo('A')])
  assert.match((await otra.ver()).texto, /1 artículo,.*A/)
})

test('la lista tras un cambio propio se pide aunque se salga de la galería; tras los demás avisos, no', async (t) => {
  const a = await app(t)
  await yaVista(a)
  for (const [aviso, pedidos] of [
    ['etapas', 2],
    ['videos', 4]
  ] as const) {
    const g = a.abrir()
    await g.ver()
    a.emitir(aviso)
    g.quitar()
    a.luego()
    assert.equal(a.pedidos.length, pedidos, aviso)
  }
})

test('la lista nueva no cierra lo que está abierto ni cambia su pieza', async (t) => {
  const a = await app(t)
  await yaVista(a)
  const g = a.abrir()
  const nodo = async (title: string, i = 0) =>
    (await g.ver()).nodos.filter((n) => n.props.title === title)[i].props.onClick?.()
  // La confirmación de B abierta: el diálogo no se dibuja aquí, pero sí lo que lleva dentro.
  await nodo('Borrar este artículo', 1)
  assert.match((await g.ver()).texto, /Su carpeta entera/)
  a.contestar(1, [articulo('Nueva'), articulo('A'), articulo('B')])
  const { texto, nodos } = await g.ver()
  assert.match(texto, /3 artículos/)
  assert.equal(nodos.filter((n) => n.props.title === '¿Borrar «B»?').length, 1)
})

test('que una red esté subiendo no se recuerda: solo lo dice una lista nueva', async (t) => {
  const a = await app(t)
  const subiendo = { publicaciones: {}, verticales: [], enNavegador: true } as unknown as PiezasDeTodos['redes']
  const g = a.abrir(a.Mirar)
  await g.ver()
  a.contestar(0, [articulo('A')], subiendo)
  await g.ver()
  assert.equal(a.vistas.at(-1)?.datos?.redes?.enNavegador, true)
  g.quitar()
  const otra = a.abrir(a.Mirar)
  await otra.ver()
  assert.equal(a.vistas.at(-1)?.datos?.redes?.enNavegador, false)
  a.contestar(1, [articulo('A')], subiendo)
  await otra.ver()
  assert.equal(a.vistas.at(-1)?.datos?.redes?.enNavegador, true)
})

/** Pulsa la ✕ de la pieza `i` y confirma. */
async function borrar(g: ReturnType<App['abrir']>, i: number) {
  const x = (await g.ver()).nodos.filter((n) => n.props.title === 'Borrar este artículo')[i]
  x.props.onClick?.()
  const confirma = (await g.ver()).nodos.find((n) => typeof n.props.onConfirm === 'function')
  assert.ok(confirma, 'no preguntó')
  await (confirma.props.onConfirm as () => Promise<void>)()
}

test('la que se borra aquí sale en el acto y no vuelve con una lista pedida antes', async (t) => {
  const a = await app(t)
  await yaVista(a)
  const g = a.abrir()
  await g.ver()
  await borrar(g, 1)
  assert.match((await g.ver()).texto, /1 artículo,.*A/)
  // La que se pidió al abrir salió antes de borrar: aún trae B.
  a.contestar(1, [articulo('A'), articulo('B')])
  assert.match((await g.ver()).texto, /1 artículo,.*A/)
  g.quitar()
  // Otra galería la enseña ya sin B, sin esperar.
  a.vistas.length = 0
  await a.abrir(a.Mirar).ver()
  assert.deepEqual(
    a.vistas[0].datos?.piezas.map((p) => p.titulo),
    ['A']
  )
})

test('la borrada que vuelve a estar (se recuperó de la Papelera) sale con la lista siguiente', async (t) => {
  const a = await app(t)
  await yaVista(a)
  const g = a.abrir()
  await g.ver()
  await borrar(g, 1)
  a.luego()
  a.contestar(2, [articulo('A'), articulo('B')])
  assert.match((await g.ver()).texto, /2 artículos,.*A.*B/)
})

test('si el servidor no la borró, se queda', async (t) => {
  const a = await app(t)
  await yaVista(a)
  const g = a.abrir()
  await g.ver()
  a.noBorra = true
  await assert.rejects(borrar(g, 1), /Un agente trabaja/)
  assert.match((await g.ver()).texto, /2 artículos,.*A.*B/)
})

test('al cambiar de idioma la galería sigue ahí, el aviso se traduce y la lista se pide otra vez', async (t) => {
  const a = await app(t)
  await yaVista(a)
  const g = a.abrir(a.Mirar)
  await g.ver()
  a.fallar(1)
  await g.ver()
  const ultima = () => a.vistas[a.vistas.length - 1]
  assert.equal(ultima().error, 'No se pudo actualizar; ves la última lista. se rompió')
  a.ponerIdioma('en')
  await g.ver()
  assert.equal(ultima().error, 'Couldn’t refresh; you’re seeing the last list. se rompió')
  assert.equal(ultima().datos?.piezas.length, 2)
  a.luego()
  assert.equal(a.pedidos.length, 3)
})
