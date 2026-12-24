import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import {
  type AjusteClip,
  calcularPosiciones,
  duracionesDe,
  normalizarFuentes,
  normalizarRecortes
} from '../../shared/recortes.ts'
import { componentes, type Nodo } from './react-de-prueba'

/**
 * El imán al recortar un clip y el arrastre que se cancela (issue 482), la foto que se alarga por su borde y los topes de
 * los bordes de audios y textos (issue 488). Sin navegador: el Editor y la línea de tiempo de verdad, con la edición que
 * contestaría el servidor; el puntero se repite como lo despachan React y la ventana.
 */
const ventana = new EventTarget()
let edicion: object = {}
/** Lo que dura cada archivo de audio, y lo último que el Editor guardó. */
let archivos: { src: string; duracion: number }[] = []
let guardado: Record<string, unknown> | undefined
Object.assign(globalThis, {
  window: globalThis,
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  requestAnimationFrame: (f: () => void) => f(),
  location: { hash: '', search: '', pathname: '/' },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  fetch: async (url: string, o?: { body?: unknown }) => {
    if (`${url}` === '/api/recortes' && o?.body) guardado = JSON.parse(`${o.body}`).recortes
    if (`${url}`.startsWith('/api/recortes/audios?')) return Response.json({ audios: archivos })
    return Response.json(`${url}`.startsWith('/api/recortes?') ? edicion : { fuentes: {} })
  },
  document: { elementsFromPoint: () => [] },
  Image: class {},
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

type Escena = { id: string; desde: number; hasta: number }
type PropsLinea = {
  duracion: number
  gesto: boolean
  escenas: Escena[]
  textos: Escena[]
  audios: Escena[]
  imagenes: Escena[]
  efectos: Escena[]
  reloj: { set(t: number): void }
  editar?: { snapGuia: number | null; undo(): void }
}
type Elemento = { type: unknown; props: { className?: string; ref?: { current: unknown }; children?: unknown } }
const { montar, jsx, Editor, LineaDeTiempo } = await componentes<{
  Editor(props: object): Elemento
  LineaDeTiempo(props: object): Elemento
}>(`export { Editor } from './Editor'\nexport { LineaDeTiempo } from './LineaDeTiempo'`, /^\.\/(Iconos)$/)

/** Lo que mide la vista: con 20 s de video va a 30 px por segundo. */
const ANCHO = 600
const caja = {
  scrollLeft: 0,
  scrollTop: 0,
  clientWidth: ANCHO,
  clientHeight: 200,
  offsetHeight: 200,
  getBoundingClientRect: () => ({ left: 0, right: ANCHO, top: 0, bottom: 200, width: ANCHO, height: 200 }),
  addEventListener: () => {},
  removeEventListener: () => {},
  setPointerCapture: () => {}
}

const buscar = (e: unknown, tipo: unknown): Elemento | undefined => {
  if (Array.isArray(e)) return e.map((x) => buscar(x, tipo)).find(Boolean)
  if (!e || typeof e !== 'object') return undefined
  const el = e as Elemento
  return el.type === tipo ? el : buscar(el.props?.children, tipo)
}

type ClipDePrueba = Partial<AjusteClip> & { nombre: string; duracion: number }

async function editor(t: TestContext, clips: ClipDePrueba[], resto: object = {}) {
  edicion = {
    proyecto: '/p',
    modo: 'clips',
    clips: clips.map((c) => ({ ruta: `/p/clips/${c.nombre}.mp4`, desde: 0, hasta: 0, ...c })),
    ...resto
  }
  let props!: PropsLinea
  const conVista = (p: object) => {
    const raiz = LineaDeTiempo(p)
    const hijos = [raiz.props.children].flat() as (Elemento | undefined)[]
    const vista = hijos.find((h) => h?.props?.className?.startsWith('linea-scroll'))
    if (vista?.props.ref) vista.props.ref.current = caja
    return raiz
  }
  // Del Editor solo se dibuja su línea de tiempo; el monitor y el inspector no pintan nada aquí.
  const soloLinea = (p: object) => {
    const linea = buscar(Editor(p), LineaDeTiempo)
    assert.ok(linea)
    props = linea.props as unknown as PropsLinea
    return jsx(conVista, props)
  }
  const app = montar(
    jsx(soloLinea, {
      sessionId: 's',
      card: { title: 'x' },
      avance: { etapas: [] },
      p: { etapas: [], items: [] },
      deVideo: [],
      visible: true,
      trabaja: false,
      onVer() {}
    })
  )
  t.after(() => app.quitar())
  let nodos: Nodo[] = []
  const ver = async () => {
    nodos = (await app.ver()).nodos
  }
  await ver()
  const clase = (n: Nodo, c: string) => `${n.props.className ?? ''}`.split(' ').includes(c)
  /** Los px por segundo al apretar: no cambian hasta soltar. */
  let porSeg = 0
  const red = (n: number) => Math.round(n * 100) / 100
  return {
    /** Dónde empieza y acaba el bloque `id` en la línea. */
    async bloque(id: string) {
      await ver()
      const e = props.escenas.find((x) => x.id === id)
      assert.ok(e, id)
      return [red(e.desde), red(e.hasta)]
    },
    /** El segundo de la guía que se dibuja, si hay una. */
    async guia() {
      await ver()
      const linea = nodos.find((n) => clase(n, 'linea-snap'))
      return linea ? red((linea.props.style as { left: number }).left / porSeg) : null
    },
    async abierto() {
      await ver()
      return props.gesto
    },
    cabezal: (t: number) => props.reloj.set(t),
    /** Dónde empieza el texto o la pieza de audio `id`. */
    async pieza(id: string) {
      await ver()
      const e = [...props.textos, ...props.audios].find((x) => x.id === id)
      assert.ok(e, id)
      return red(e.desde)
    },
    /** Dónde empieza y acaba el texto, el audio, la imagen o el efecto `id`. */
    async tramo(id: string) {
      await ver()
      const e = [...props.textos, ...props.audios, ...props.imagenes, ...props.efectos].find((x) => x.id === id)
      assert.ok(e, id)
      return [red(e.desde), red(e.hasta)]
    },
    deshacer: () => props.editar?.undo(),
    /** Aprieta el borde `lado` del bloque `id`, o la pieza `id` entera, y devuelve cómo mover ese puntero, en segundos
     *  desde donde se apretó. */
    async apretar(id: string, lado: 'ini' | 'fin' | 'pieza' = 'fin') {
      await ver()
      porSeg = ANCHO / props.duracion
      const suyo = nodos.find((n) => n.props['data-id'] === id)
      const esBorde = (n: Nodo) => (clase(n, 'clip-borde') || clase(n, 'audio-borde')) && clase(n, lado)
      const nodo = lado === 'pieza' ? suyo : nodos.find((n) => esBorde(n) && n.sitio.startsWith(`${suyo?.sitio}/`))
      const el = {
        ...caja,
        classList: { add() {}, remove() {} },
        closest: (q: string) =>
          lado === 'pieza' ? null : q === '.clip' ? { dataset: { id } } : q.startsWith('.clip-borde') ? {} : null
      }
      const e = { button: 0, clientX: 300, clientY: 50, pointerId: 1, preventDefault() {}, stopPropagation() {} }
      assert.ok(nodo, id)
      ;(nodo.props.onPointerDown as (e: object) => void)({ ...e, target: el, currentTarget: el })
      // La vista ve el puntero sobre el borde que se apretó.
      const suyo0 = [...props.escenas, ...props.textos, ...props.audios, ...props.imagenes, ...props.efectos].find(
        (x) => x.id === id
      )
      const puntero0 = (lado === 'ini' ? suyo0?.desde : suyo0?.hasta) ?? 0
      const enVentana = (tipo: string, datos: object) =>
        ventana.dispatchEvent(Object.assign(new Event(tipo), { pointerId: 1, buttons: 1, clientY: 50, ...datos }))
      return {
        // El movimiento le llega también a la vista, que lleva la guía del puntero.
        async mover(s: number, datos = {}) {
          enVentana('pointermove', { clientX: 300 + s * porSeg, ...datos })
          await ver()
          const vista = nodos.find((n) => clase(n, 'linea-scroll'))
          ;(vista?.props.onPointerMove as ((e: object) => void) | undefined)?.({
            clientX: (puntero0 + s) * porSeg,
            pointerId: 1,
            ...datos
          })
        },
        soltar: (s: number) => enVentana('pointerup', { clientX: 300 + s * porSeg, buttons: 0 }),
        cancelar: () => enVentana('pointercancel', { clientX: 0, clientY: 0, buttons: 0 }),
        sinFoco: () => ventana.dispatchEvent(new Event('blur'))
      }
    }
  }
}

/** Dos clips de 10 s de archivos de 17,3: la línea dura 20 s y al último le quedan 7,3. */
const DOS = [
  { nombre: 'a', duracion: 17.3, hasta: 10 },
  { nombre: 'b', duracion: 17.3, hasta: 10 }
]

test('con el imán, el último clip crece hasta el final de su archivo y ni un segundo más', async (t) => {
  const ed = await editor(t, DOS)
  const p = await ed.apretar('b')
  await p.mover(4.4)
  assert.deepEqual(await ed.bloque('b'), [10, 24.4])
  assert.equal(await ed.guia(), null)
  await p.mover(12)
  assert.deepEqual(await ed.bloque('b'), [10, 27.3])
  assert.equal(await ed.guia(), null, 'el segundo 32 de la rejilla no se alcanza')
  p.soltar(12)
  assert.deepEqual(await ed.bloque('b'), [10, 27.3])
  assert.equal(await ed.abierto(), false)
})

test('en un mismo arrastre, el último clip se acorta y vuelve', async (t) => {
  const ed = await editor(t, DOS)
  const p = await ed.apretar('b')
  await p.mover(-4.6)
  assert.deepEqual(await ed.bloque('b'), [10, 15.4])
  await p.mover(-1.4)
  assert.deepEqual(await ed.bloque('b'), [10, 18.6])
  await p.mover(3.4)
  assert.deepEqual(await ed.bloque('b'), [10, 23.4])
  p.soltar(0)
  assert.deepEqual(await ed.bloque('b'), [10, 20])
})

test('por el inicio, el último clip también crece hasta el principio de su archivo', async (t) => {
  const ed = await editor(t, [DOS[0], { nombre: 'b', duracion: 17.3, desde: 3.3, hasta: 13.3 }])
  const p = await ed.apretar('b', 'ini')
  await p.mover(-2.4)
  assert.deepEqual(await ed.bloque('b'), [10, 22.4])
  await p.mover(-6)
  assert.deepEqual(await ed.bloque('b'), [10, 23.3])
  assert.equal(await ed.guia(), null)
})

test('un cuadro congelado al final crece, se acorta y vuelve en un arrastre', async (t) => {
  const ed = await editor(t, [DOS[0], { nombre: 'b', duracion: 17.3, congelarEn: 3, hasta: 10 }])
  const p = await ed.apretar('b')
  await p.mover(-7.6)
  assert.deepEqual(await ed.bloque('b'), [10, 12.4])
  await p.mover(9.6)
  assert.deepEqual(await ed.bloque('b'), [10, 29.6])
  await p.mover(25)
  assert.deepEqual(await ed.bloque('b'), [10, 40], 'su tope son 30 s')
})

for (const [velocidad, tope] of [
  [2, 13.65],
  [0.5, 44.6]
])
  test(`a ${velocidad}×, el último clip crece hasta el final de su archivo`, async (t) => {
    const ed = await editor(t, [
      { ...DOS[0], hasta: 5 },
      { ...DOS[1], velocidad }
    ])
    const [desde, hasta] = await ed.bloque('b')
    const p = await ed.apretar('b')
    await p.mover(-2.4)
    assert.deepEqual(await ed.bloque('b'), [desde, hasta - 2.4])
    await p.mover(1.4)
    assert.deepEqual(await ed.bloque('b'), [desde, hasta + 1.4])
    await p.mover(40)
    assert.deepEqual(await ed.bloque('b'), [desde, Math.min(tope, 39.6)])
    assert.equal(await ed.guia(), null)
  })

test('a otra velocidad, un corte interior cae donde está el puntero y donde dice la guía', async (t) => {
  const ed = await editor(t, [{ nombre: 'a', duracion: 40, hasta: 40, velocidad: 2, cortes: [{ t: 20 }] }])
  assert.deepEqual(await ed.bloque('a#0'), [0, 10])
  const p = await ed.apretar('a#0')
  await p.mover(3.4)
  assert.deepEqual(await ed.bloque('a#0'), [0, 13.4])
  await p.mover(4.1)
  assert.deepEqual([await ed.bloque('a#0'), await ed.guia()], [[0, 14], 14])
})

test('el imán sigue pegando al cabezal, a los bordes de lo demás y a la rejilla, con su guía', async (t) => {
  const musica = { id: 'm', nombre: 'm', src: '/p/m.mp3', inicio: 0, fin: 2.6, en: 21, volumen: 1, silencio: false }
  const ed = await editor(t, DOS, { audios: [musica] })
  ed.cabezal(13.3)
  const p = await ed.apretar('b')
  for (const [mover, cae, que] of [
    [3.5, 23.6, 'el final de la música, más allá de lo que dura el video'],
    [2.1, 22, 'la rejilla'],
    [-6.8, 13.3, 'el cabezal'],
    [-9.85, 10.5, 'medio segundo de clip es lo mínimo: el borde del otro, en 10, no se alcanza']
  ] as const) {
    await p.mover(mover)
    assert.deepEqual(await ed.bloque('b'), [10, cae], que)
    assert.equal(await ed.guia(), cae === 10.5 ? null : cae, que)
  }
  await p.mover(3.5, { shiftKey: true })
  assert.deepEqual([await ed.bloque('b'), await ed.guia()], [[10, 23.5], null], 'con Mayús no pega')
  p.soltar(3.5)
  assert.deepEqual([await ed.bloque('b'), await ed.guia()], [[10, 23.6], null])
})

test('lo que está más allá del archivo no atrae el borde ni enseña su guía', async (t) => {
  const musica = { id: 'm', nombre: 'm', src: '/p/m.mp3', inicio: 0, fin: 6.4, en: 21, volumen: 1, silencio: false }
  const ed = await editor(t, DOS, { audios: [musica] })
  const p = await ed.apretar('b')
  await p.mover(7.25)
  assert.deepEqual([await ed.bloque('b'), await ed.guia()], [[10, 27.25], null])
})

test('dentro de un tramo quitado, el borde no se mueve y no hay guía', async (t) => {
  const ed = await editor(t, [DOS[0], { ...DOS[1], quita: [[8, 10]] }])
  const p = await ed.apretar('b')
  await p.mover(-1)
  assert.deepEqual([await ed.bloque('b'), await ed.guia()], [[10, 18], null])
  await p.mover(2)
  assert.deepEqual([await ed.bloque('b'), await ed.guia()], [[10, 20], 20])
})

for (const como of ['cancelar', 'sinFoco'] as const)
  test(`un recorte que se corta (${como}) se queda en la última posición del puntero`, async (t) => {
    const ed = await editor(t, DOS)
    const p = await ed.apretar('a')
    await p.mover(-2.4)
    await p.mover(-3.1, { shiftKey: true })
    p[como]()
    assert.deepEqual(await ed.bloque('a'), [0, 6.9], 'con el Mayús que llevaba')
    assert.equal(await ed.abierto(), false)
  })

for (const como of ['cancelar', 'sinFoco'] as const)
  test(`un texto y un audio que se arrastran y se cortan (${como}) se quedan donde estaba el puntero`, async (t) => {
    const textos = [{ id: 'x', texto: 'Hola', desde: 5, hasta: 8 }]
    const audios = [
      { id: 'm', nombre: 'm', src: '/p/m.mp3', inicio: 0, fin: 3, en: 5, volumen: 1, silencio: false, carril: 1 }
    ]
    const ed = await editor(t, DOS, { textos, audios })
    for (const id of ['x', 'm']) {
      const p = await ed.apretar(id, 'pieza')
      await p.mover(3.4, { shiftKey: true })
      p[como]()
      assert.equal(await ed.pieza(id), 8.4, id)
      assert.equal(await ed.abierto(), false)
    }
  })

test('sin haber movido el puntero, ni cancelar ni soltar llevan el clip a ninguna parte', async (t) => {
  const ed = await editor(t, [{ ...DOS[0], hasta: 9.9 }, DOS[1]])
  ;(await ed.apretar('a')).cancelar()
  assert.deepEqual(await ed.bloque('a'), [0, 9.9])
  ;(await ed.apretar('a')).soltar(0)
  assert.deepEqual(await ed.bloque('a'), [0, 9.9], 'el segundo 10 de la rejilla está al lado')
})

test('al soltar cuenta la posición de soltar, no la del último movimiento', async (t) => {
  const ed = await editor(t, DOS)
  const p = await ed.apretar('a')
  await p.mover(-2.4)
  p.soltar(-3.4)
  assert.deepEqual(await ed.bloque('a'), [0, 6.6])
})

/** Un video de 10 s y, al final, una foto de 6: un proyecto armado a mano. */
const FOTO = { nombre: 'imagen-1', ruta: 'imagenes/f.png', tipo: 'imagen' as const, duracion: 6, hasta: 6 }
const FUENTES = { fuentes: [{ id: 'imagen-1', ruta: 'imagenes/f.png', tipo: 'imagen' }] }

test('una foto de la pista principal crece por su borde final, con el imán y sin tope, y se deshace de una vez', async (t) => {
  const musica = { id: 'm', nombre: 'm', src: '/p/m.mp3', inicio: 0, fin: 8.6, en: 10, volumen: 1, silencio: false }
  const ed = await editor(t, [DOS[0], FOTO], { ...FUENTES, audios: [musica] })
  assert.deepEqual(await ed.bloque('imagen-1'), [10, 16])
  const p = await ed.apretar('imagen-1')
  await p.mover(1.4)
  assert.deepEqual([await ed.bloque('imagen-1'), await ed.guia()], [[10, 17.4], null])
  await p.mover(2.5)
  assert.deepEqual([await ed.bloque('imagen-1'), await ed.guia()], [[10, 18.6], 18.6], 'pega al final de la música')
  await p.mover(-20)
  assert.deepEqual([await ed.bloque('imagen-1'), await ed.guia()], [[10, 10.5], null], 'lo mínimo de un clip')
  await p.mover(45.4)
  p.soltar(45.4)
  assert.deepEqual(await ed.bloque('imagen-1'), [10, 61.4], 'no tiene los 30 s de un cuadro congelado')
  ed.deshacer()
  assert.deepEqual(await ed.bloque('imagen-1'), [10, 16])
})

test('una foto en medio empuja lo que sigue, y vuelve a crecer desde lo que ya creció', async (t) => {
  const ed = await editor(t, [FOTO, DOS[0]], FUENTES)
  for (const [mover, hasta] of [
    [3.4, 9.4],
    [4.1, 13.5]
  ]) {
    const p = await ed.apretar('imagen-1')
    await p.mover(mover, { shiftKey: true })
    p.cancelar()
    assert.deepEqual(await ed.bloque('imagen-1'), [0, hasta])
    assert.deepEqual(await ed.bloque('a'), [hasta, hasta + 10])
  }
})

test('por su inicio, una foto se acorta y vuelve, y no pasa de donde empieza', async (t) => {
  const ed = await editor(t, [DOS[0], FOTO], FUENTES)
  const p = await ed.apretar('imagen-1', 'ini')
  await p.mover(2.4)
  assert.deepEqual(await ed.bloque('imagen-1'), [10, 13.6])
  await p.mover(-3)
  assert.deepEqual([await ed.bloque('imagen-1'), await ed.guia()], [[10, 16], null])
})

test('una foto cortada crece por el borde de su última mitad', async (t) => {
  const ed = await editor(t, [DOS[0], { ...FOTO, cortes: [{ t: 2 }] }], FUENTES)
  const p = await ed.apretar('imagen-1#1')
  await p.mover(5.4)
  assert.deepEqual(await ed.bloque('imagen-1#0'), [10, 12])
  assert.deepEqual(await ed.bloque('imagen-1#1'), [12, 21.4])
})

test('lo que se guarda de una foto alargada dura en el servidor lo mismo que en la línea', async (t) => {
  const ed = await editor(t, [DOS[0], FOTO], FUENTES)
  const p = await ed.apretar('imagen-1')
  await p.mover(3.4)
  p.soltar(3.4)
  assert.deepEqual(await ed.bloque('imagen-1'), [10, 19.4])
  guardado = undefined
  for (let i = 0; i < 100 && !guardado; i++) {
    await new Promise((r) => setTimeout(r, 50))
    await ed.abierto()
  }
  assert.ok(guardado, 'se guarda solo')
  // Lo que hace `POST /api/recortes`: la foto no tiene tope aunque el servidor la midiera antes con 6 s.
  const clips = [DOS[0], FOTO].map((c) => ({ ruta: '', desde: 0, transicion: '', ...c }))
  const limpio = normalizarRecortes(guardado, new Set(['a', 'imagen-1']), duracionesDe(clips))
  assert.equal(limpio['imagen-1']?.hasta, 9.4)
  assert.equal(normalizarFuentes(guardado)?.[0].tipo, 'imagen')
  const pos = calcularPosiciones(clips as never, limpio, ['a', 'imagen-1'])
  assert.deepEqual([pos.S, pos.total], [[0, 10], 19.4])
})

/** Un audio de un archivo de 9,3 s: del 2 al 6, y entra en el segundo 5. */
const PISTA = {
  id: 'm',
  nombre: 'm',
  src: '/p/m.mp3',
  inicio: 2,
  fin: 6,
  en: 5,
  volumen: 1,
  silencio: false,
  carril: 1
}

for (const [que, cambio, lado, pasos] of [
  [
    'el final de un audio llega al final de su archivo y a 0,2 s',
    {},
    'fin',
    [
      [2.4, [5, 11.4], null],
      [2.1, [5, 11], 11],
      // El final del archivo cae en 12,3: el cabezal, en 12,4, está cerca pero no se alcanza.
      [3.25, [5, 12.25], null],
      [4, [5, 12.3], null],
      [-3.75, [5, 5.25], null],
      [-9, [5, 5.2], null]
    ]
  ],
  [
    'el inicio de un audio llega al principio de su archivo y a 0,2 s del final',
    {},
    'ini',
    [
      [-0.6, [4.4, 9], null],
      [-1.05, [4, 9], 4],
      [-2.1, [3, 9], null],
      [-3, [3, 9], null],
      [3.75, [8.75, 9], null],
      [6, [8.8, 9], null]
    ]
  ],
  ['el inicio de un audio no pasa del segundo 0', { en: 0.6 }, 'ini', [[-1.6, [0, 4.6], null]]],
  [
    'a 2×, el final de un audio llega a la mitad de su archivo',
    { velocidad: 2 },
    'fin',
    [
      [1.1, [5, 8], 8],
      [1.6, [5, 8.6], null],
      [2, [5, 8.65], null]
    ]
  ],
  [
    'al revés, el final de un audio llega al principio de su archivo',
    { reversa: true },
    'fin',
    [
      [1.1, [5, 10], 10],
      [3, [5, 11], null]
    ]
  ]
] as const)
  test(`${que}, y la guía solo sale donde llega`, async (t) => {
    archivos = [{ src: '/p/m.mp3', duracion: 9.3 }]
    const ed = await editor(t, DOS, { audios: [{ ...PISTA, ...cambio }] })
    ed.cabezal(12.4)
    const p = await ed.apretar('m', lado)
    for (const [mover, cae, guia] of pasos) {
      await p.mover(mover)
      assert.deepEqual([await ed.tramo('m'), await ed.guia()], [cae, guia], `${mover}`)
    }
    archivos = []
  })

const EFECTO = { id: 'x', tipo: 'vineta', desde: 5, hasta: 8 }
for (const [tipo, resto, min] of [
  ['un texto', { textos: [{ id: 'x', texto: 'Hola', desde: 5, hasta: 8 }] }, 0.2],
  ['un subtítulo', { subtitulos: [{ id: 'x', texto: 'Hola', inicio: 5, fin: 8 }] }, 0.2],
  ['una imagen encima', { imagenes: [{ id: 'x', src: 'imagenes/f.png', desde: 5, hasta: 8 }] }, 0.1],
  ['un efecto', { efectos: [EFECTO] }, 0.1]
] as const)
  test(`los bordes de ${tipo} van del segundo 0 a su mínimo, crecen sin tope y la guía solo sale donde llegan`, async (t) => {
    const ed = await editor(t, DOS, resto)
    const pasa = async (lado: 'ini' | 'fin', pasos: [number, number[], number | null][]) => {
      const p = await ed.apretar('x', lado)
      for (const [mover, cae, guia] of pasos) {
        await p.mover(mover)
        assert.deepEqual([await ed.tramo('x'), await ed.guia()], [cae, guia], `${lado} ${mover}`)
      }
      p.cancelar()
      ed.deshacer()
      assert.deepEqual(await ed.tramo('x'), [5, 8])
    }
    await pasa('fin', [
      [2.1, [5, 10], 10],
      [30.4, [5, 38.4], null],
      [-2.95, [5, 5 + min], null],
      [-6, [5, 5 + min], null]
    ])
    await pasa('ini', [
      [-1.1, [4, 8], 4],
      [-5.1, [0, 8], null],
      [-7, [0, 8], null],
      [2.95, [8 - min, 8], null],
      [6, [8 - min, 8], null]
    ])
  })

test('un clic en el borde de un audio o de un texto no lo lleva a la rejilla', async (t) => {
  const textos = [{ id: 'x', texto: 'Hola', desde: 5.1, hasta: 7.9 }]
  const ed = await editor(t, DOS, { textos, audios: [{ ...PISTA, en: 5.1, fin: 4.8 }] })
  for (const id of ['x', 'm'])
    for (const lado of ['ini', 'fin'] as const) {
      ;(await ed.apretar(id, lado)).soltar(0)
      assert.deepEqual(await ed.tramo(id), [5.1, 7.9], `${id} ${lado}`)
    }
})
