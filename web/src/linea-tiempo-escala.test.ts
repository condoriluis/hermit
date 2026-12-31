import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import {
  type AccionEditorClips,
  editorClipsReducer,
  estadoInicialEditor,
  type SnapshotEdicion
} from '../../shared/editor-clips.ts'
import { componentes, type Nodo } from './react-de-prueba'

/**
 * La línea de tiempo no cambia de escala mientras dura un gesto y se ajusta una vez al terminar (issue 459). Sin
 * navegador: la línea de verdad sobre el historial de verdad (`editorClipsReducer`), que es quien dice si hay un gesto.
 */
const ventana = new EventTarget()
Object.assign(globalThis, {
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  requestAnimationFrame: (f: () => void) => f(),
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})
const enVentana = (tipo: string, datos = {}) =>
  ventana.dispatchEvent(Object.assign(new Event(tipo), { pointerId: 1, buttons: 1, ...datos }))

/** Lo que mide la vista. Tres clips de 10 s: ajustada, va a 20 px por segundo. */
const ANCHO = 600
const { montar, jsx, LineaDeTiempo } = await componentes<{ LineaDeTiempo(props: object): Elemento }>(
  `export { LineaDeTiempo } from './LineaDeTiempo'`,
  /^\.\/(TiraClip|Iconos)$/
)

type Elemento = { props: { className?: string; ref?: { current: unknown }; children?: Elemento[] } }
type Fase = 'inicio' | 'mover' | 'fin'

async function linea(t: TestContext) {
  const largos = { a: 10, b: 10, c: 10 }
  const inicial: SnapshotEdicion = { ajustes: {}, orden: Object.keys(largos), audios: [] }
  let st = editorClipsReducer(estadoInicialEditor(), { type: 'INIT', proyecto: 'p', snapshot: inicial })
  const hacer = (a: AccionEditorClips) => {
    st = editorClipsReducer(st, a)
  }
  /** Lo que dura el clip `id`, dentro del gesto abierto o, con `MUTAR`, fuera de él. */
  const durar = (id: string, s: number, type: 'ARRASTRE_MOVER' | 'MUTAR' = 'ARRASTRE_MOVER') =>
    hacer({ type, fn: (p) => ({ ...p, ajustes: { ...p.ajustes, [id]: { hasta: s } as never } }) })
  const bordes: [Fase, number, number | undefined][] = []
  const editar = {
    onBorde: (id: string, _: string, dt: number, fase: Fase, opt?: { porSeg: number }) => {
      bordes.push([fase, Math.round(dt * 100) / 100, opt?.porSeg])
      if (fase === 'inicio') return hacer({ type: 'ARRASTRE_INICIO' })
      durar(id, 10 + dt)
      if (fase === 'fin') hacer({ type: 'ARRASTRE_FIN' })
    },
    onUnion: () => {},
    onMarca: () => {}
  }
  const caja = {
    scrollLeft: 0,
    scrollTop: 0,
    clientWidth: ANCHO,
    offsetHeight: 200,
    clientHeight: 200,
    getBoundingClientRect: () => ({ left: 0, right: ANCHO, top: 0, bottom: 200 }),
    addEventListener: () => {},
    removeEventListener: () => {},
    setPointerCapture: () => {}
  }
  const reloj = { get: () => 0, set: () => {}, oir: () => () => {} }
  // La línea con su vista ya puesta: sus efectos la miden nada más dibujarse.
  const conVista = (props: object) => {
    const raiz = LineaDeTiempo(props)
    const vista = raiz.props.children?.find((h) => h?.props?.className === 'linea-scroll')
    if (vista?.props.ref) vista.props.ref.current = caja
    return raiz
  }
  const arbol = () => {
    let desde = 0
    const escenas = st.present.orden.map((id) => {
      const hasta = desde + ((st.present.ajustes[id] as { hasta?: number })?.hasta ?? 10)
      const c = { id, marca: id, nombre: id, desde, hasta }
      desde = hasta
      return c
    })
    return jsx(conVista, {
      sessionId: 's',
      duracion: desde,
      gesto: !!st.dragBase,
      reloj,
      playing: false,
      escenas,
      piezas: [],
      pistas: [],
      sinEscenas: '',
      onIr: () => {},
      onRango: () => {},
      onEscena: () => {},
      onPieza: () => {},
      editar
    })
  }
  const app = montar(jsx(arbol, {}))
  t.after(() => app.quitar())
  const clase = (n: Nodo, c: string) => `${n.props.className ?? ''}`.split(' ').includes(c)
  let nodos: Nodo[] = []
  const ver = async () => {
    nodos = (await app.ver()).nodos
  }
  /** Los píxeles por segundo con que se ve ahora: donde empieza el segundo clip, entre lo que dura el primero. */
  const escala = async () => {
    await ver()
    const clips = nodos.filter((n) => clase(n, 'clip')).map((n) => n.props.style as { left: number })
    const largo = (st.present.ajustes.a as { hasta?: number })?.hasta ?? 10
    return Math.round((clips[1].left / largo) * 100) / 100
  }
  await ver()
  return {
    escala,
    durar,
    hacer,
    bordes,
    caja,
    /** Aprieta el borde final del clip `i` en `x`, como lo despacha React: la vista lo ve bajar y el borde lo oye. */
    async apretar(i: number, x: number) {
      await ver()
      const clip = { dataset: { id: st.present.orden[i] } }
      const borde = {
        ...caja,
        closest: (s: string) => (s === '.clip' ? clip : s.startsWith('.clip-borde') ? {} : null)
      }
      const e = { button: 0, clientX: x, pointerId: 1, target: borde, preventDefault() {}, stopPropagation() {} }
      const vista = nodos.find((n) => clase(n, 'linea-scroll'))
      ;(vista?.props.onPointerDownCapture as ((e: object) => void) | undefined)?.({ ...e, currentTarget: caja })
      const manija = nodos.filter((n) => clase(n, 'clip-borde') && clase(n, 'fin'))[i]
      ;(manija.props.onPointerDown as (e: object) => void)({ ...e, currentTarget: borde })
    },
    /** Lo que ve la vista cuando el puntero pasa por `x`; con un gesto, el movimiento le llega también a ella. */
    async pasar(x: number) {
      await ver()
      const e = { clientX: x, shiftKey: true, pointerId: 1 }
      const vista = nodos.find((n) => clase(n, 'linea-scroll'))
      ;(vista?.props.onPointerMove as ((e: object) => void) | undefined)?.(e)
    },
    async fantasma() {
      await ver()
      return (nodos.find((n) => clase(n, 'linea-fantasma'))?.props.style as { left: number } | undefined)?.left
    },
    async pulsar(nombre: string) {
      await ver()
      nodos.find((n) => n.props['aria-label'] === nombre)?.props.onClick?.()
    }
  }
}

test('al recortar, la escala no cambia hasta soltar, y entonces se ajusta', async (t) => {
  const l = await linea(t)
  assert.equal(await l.escala(), 20)
  await l.apretar(1, 400)
  for (const x of [390, 340, 300, 460]) {
    enVentana('pointermove', { clientX: x })
    assert.equal(await l.escala(), 20, `con el puntero en ${x}`)
  }
  enVentana('pointermove', { clientX: 300 })
  enVentana('pointerup', { clientX: 300, buttons: 0 })
  assert.equal(await l.escala(), 24, '25 s en 600 px')
  assert.deepEqual(l.bordes.at(-1), ['fin', -5, 20], 'cae en el mismo segundo, con la misma escala para el imán')
})

for (const [como, terminar] of [
  ['cancelado', () => enVentana('pointercancel', { clientX: 300 })],
  ['sin el foco de la ventana', () => enVentana('blur')],
  ['soltado donde no se oye', () => enVentana('pointermove', { clientX: 300, buttons: 0 })]
] as const)
  test(`un recorte ${como} también se ajusta`, async (t) => {
    const l = await linea(t)
    await l.apretar(1, 400)
    enVentana('pointermove', { clientX: 300 })
    assert.equal(await l.escala(), 20)
    terminar()
    assert.equal(await l.escala(), 24)
    enVentana('pointermove', { clientX: 200 })
    assert.equal(await l.escala(), 24, 'el gesto ya no sigue')
  })

test('con un deslizador, la escala espera a que se suelte; lo que se teclea ajusta en cada paso', async (t) => {
  const l = await linea(t)
  l.hacer({ type: 'ARRASTRE_INICIO' })
  l.durar('b', 40, 'MUTAR')
  assert.equal(await l.escala(), 20)
  l.durar('b', 4, 'MUTAR')
  assert.equal(await l.escala(), 20)
  l.hacer({ type: 'ARRASTRE_FIN' })
  assert.equal(await l.escala(), 25)
  l.durar('b', 10, 'MUTAR')
  assert.equal(await l.escala(), 20)
})

test('un gesto que empieza y cambia la duración en el mismo dibujo parte de la escala de antes', async (t) => {
  const l = await linea(t)
  await l.escala()
  l.hacer({ type: 'ARRASTRE_INICIO' })
  l.durar('b', 40)
  assert.equal(await l.escala(), 20)
})

test('el zoom a mano sigue igual durante el gesto y después', async (t) => {
  const l = await linea(t)
  await l.pulsar('Acercar')
  assert.equal(await l.escala(), 30)
  await l.apretar(2, 500)
  enVentana('pointermove', { clientX: 800 })
  assert.equal(await l.escala(), 30)
  assert.equal(l.caja.scrollLeft, 150, 'la vista sigue donde la dejó el zoom')
  enVentana('pointerup', { clientX: 800, buttons: 0 })
  assert.equal(await l.escala(), 30)
})

test('el borde de un clip que crece más allá de la vista se sigue viendo, y la vista vuelve al soltar', async (t) => {
  const l = await linea(t)
  await l.apretar(2, 600)
  enVentana('pointermove', { clientX: 700 })
  await l.escala()
  assert.equal(l.caja.scrollLeft, 100, 'el final (35 s, 700 px) queda en el borde de la vista')
  enVentana('pointermove', { clientX: 560 })
  await l.escala()
  assert.equal(l.caja.scrollLeft, 0)
  enVentana('pointermove', { clientX: 640 })
  await l.escala()
  assert.equal(l.caja.scrollLeft, 40)
  enVentana('pointerup', { clientX: 640, buttons: 0 })
  await l.escala()
  assert.equal(l.caja.scrollLeft, 0)
})

test('la línea fantasma no se queda lejos del puntero cuando la escala se ajusta', async (t) => {
  const l = await linea(t)
  await l.pasar(400)
  await l.apretar(1, 400)
  enVentana('pointermove', { clientX: 300 })
  await l.pasar(300)
  assert.equal(await l.fantasma(), 300)
  enVentana('pointerup', { clientX: 300, buttons: 0 })
  assert.equal(await l.fantasma(), undefined)
  await l.pasar(300)
  assert.equal(await l.fantasma(), 300)
  // Un gesto que no cambia la escala la deja donde estaba.
  l.hacer({ type: 'ARRASTRE_INICIO' })
  await l.escala()
  l.hacer({ type: 'ARRASTRE_FIN' })
  assert.equal(await l.fantasma(), 300)
})
