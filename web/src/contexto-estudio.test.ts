import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import { type ContextoEstudio, leerEstudio, textoEstudio } from '../../shared/contexto-estudio.ts'
import type * as Idiomas from '../../shared/idioma.ts'
import type * as Contexto from './contexto-estudio.ts'
import type * as Mandar from './mandar.ts'
import { componentes, type Nodo } from './react-de-prueba'

/**
 * Lo que el Editor dice que hay delante al mandar un mensaje (issue 499). Sin navegador: el Editor de verdad, con la
 * edición que contestaría el servidor, y al lado la etiqueta del chat. Lo que lee el agente se escribe con la función del
 * servidor (`textoEstudio`), que además comprueba la forma.
 */
const ventana = new EventTarget()
let edicion: object = {}
/** Lo que la app le manda al servidor, en orden, y si el guardado de la edición sale bien. */
const escrito: { url: string; cuerpo: any }[] = []
let guardaBien = true
Object.assign(globalThis, {
  window: globalThis,
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  requestAnimationFrame: (f: () => void) => f(),
  location: { hash: '', search: '', pathname: '/', port: '4848', origin: 'http://localhost:4848' },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  fetch: async (url: string, o?: { body?: string }) => {
    if (o?.body) {
      escrito.push({ url: `${url}`, cuerpo: JSON.parse(o.body) })
      if (`${url}` === '/api/recortes' && !guardaBien) return Response.json({ error: 'disco lleno' }, { status: 500 })
      return Response.json({ ok: true, huella: 'h2' })
    }
    if (`${url}`.startsWith('/api/recortes/audios?')) return Response.json({ audios: [] })
    return Response.json(`${url}`.startsWith('/api/recortes?') ? edicion : { fuentes: {} })
  },
  document: { elementsFromPoint: () => [], hidden: false },
  Image: class {},
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

type Linea = {
  escenas: { id: string }[]
  piezas: object[]
  reloj: { set(t: number): void }
  onEscena(c: object): void
  onRango(r?: [number, number], fin?: boolean): void
  onTexto(c: object): void
  onAudio(c: object): void
  textos: { id: string }[]
  audios: { id: string }[]
  imagenes: { id: string }[]
  efectos: { id: string }[]
  editar?: {
    onUnion(i: number): void
    onBorde(id: string, lado: 'fin', dt: number, fase: 'inicio' | 'mover' | 'fin'): void
  }
  voz?: { lineas: { clip: string }[]; onElegir(l: object): void }
}
type Elemento = { type: unknown; props: { children?: unknown } }
const m = await componentes<
  typeof Contexto &
    typeof Mandar &
    Pick<typeof Idiomas, 'ponerIdioma'> & {
      Editor(p: object): Elemento
      LineaDeTiempo: unknown
      Etiqueta: unknown
    }
>(
  `import { memo } from 'react'
   import { ReferenciaVideo } from './Referencia'
   export { Editor } from './Editor'
   export { LineaDeTiempo } from './LineaDeTiempo'
   export * from './contexto-estudio'
   export * from './mandar'
   export { ponerIdioma } from '../../shared/idioma'
   export const Etiqueta = memo(ReferenciaVideo)`,
  /^\.\/(Iconos)$/
)

const buscar = (e: unknown, tipo: unknown): Elemento | undefined => {
  if (Array.isArray(e)) return e.map((x) => buscar(x, tipo)).find(Boolean)
  if (!e || typeof e !== 'object') return undefined
  const el = e as Elemento
  return el.type === tipo ? el : buscar(el.props?.children, tipo)
}

const clip = (nombre: string, resto: object = {}) => ({
  nombre,
  ruta: `/p/clips/${nombre}.mp4`,
  duracion: 8,
  desde: 0,
  hasta: 0,
  ...resto
})
// 0–5, 5–10 y 10–15 s. El tercero, del segundo 0,8 al 5,8 de su archivo.
const NOVELA = {
  proyecto: '/p',
  modo: 'clips',
  clips: [
    clip('esc-01', { desde: 0, hasta: 5 }),
    clip('esc-02', { desde: 1, hasta: 6 }),
    clip('esc-03', { desde: 0.8, hasta: 5.8 })
  ],
  textos: [{ id: 'txt-2', texto: 'Nadie lo vio venir', desde: 11.2, hasta: 14 }],
  subtitulos: [{ id: 'sub-14', texto: 'y entonces abrió la puerta', inicio: 12.1, fin: 13.9 }],
  audios: [
    { id: 'mus-1', nombre: 'Tema', src: '/p/audio/tema.mp3', inicio: 0, fin: 9, en: 2, volumen: 1, silencio: false }
  ],
  imagenes: [{ id: 'img-1', src: 'fotos/a.png', nombre: 'a.png', desde: 1, hasta: 3, x: 0.5, y: 0.5, ancho: 0.4 }],
  efectos: [{ id: 'efe-1', tipo: 'vineta', desde: 4, hasta: 6 }]
}

const DIFF = {
  datos: { proyecto: '', clips: [] },
  avance: { etapas: [], monitor: { motor: { url: '/motor/index.html', v: 1 }, renders: [] } }
}

async function editor(t: TestContext, datos: object, extra: object = {}) {
  edicion = datos
  let linea!: Linea
  const dibujos: string[] = []
  const soloLinea = (p: object) => {
    const e = buscar(m.Editor(p), m.LineaDeTiempo)
    assert.ok(e)
    linea = e.props as unknown as Linea
    return null
  }
  const app = m.montar(
    [
      m.jsx(soloLinea, {
        sessionId: 's',
        card: { title: 'x' },
        avance: { etapas: [] },
        p: { etapas: [], items: [] },
        deVideo: [],
        visible: true,
        trabaja: false,
        onVer() {},
        ...extra
      }),
      m.jsx(m.Etiqueta, { sessionId: 's' })
    ],
    (nombre) => dibujos.push(nombre)
  )
  let quitado = false
  const quitar = () => {
    if (!quitado) app.quitar()
    quitado = true
  }
  t.after(() => {
    m.ponerReferencia('s')
    quitar()
  })
  let nodos: Nodo[] = []
  const ver = async () => {
    nodos = (await app.ver()).nodos
  }
  await ver()
  return {
    ver,
    quitar,
    dibujos,
    linea: () => linea,
    leer: () => m.leerContexto('s')!,
    /** Lo que se lee en la etiqueta, y su X. */
    etiqueta: () => nodos.find((n) => n.props.className === 'referencia-nombre')?.props.children,
    async quitarEtiqueta() {
      nodos.find((n) => n.props['aria-label'] === 'Quitar lo elegido')?.props.onClick?.()
      await ver()
    },
    async elegir(hacer: (l: Linea) => void) {
      hacer(linea)
      await ver()
    }
  }
}

const linea = (ctx: ContextoEstudio | undefined, empieza: string) => {
  const datos = leerEstudio(JSON.parse(JSON.stringify(ctx)))
  assert.ok(datos, 'el servidor acepta la forma')
  return textoEstudio(datos)
    .split('\n')
    .find((l) => l.startsWith(empieza))
}
const elegido = (ctx?: ContextoEstudio) => linea(ctx, 'Elegido:')

test('un clip elegido viaja con su clipId y sus segundos de archivo', async (t) => {
  const e = await editor(t, NOVELA)
  e.linea().reloj.set(12.4)
  await e.elegir((l) => l.onEscena(l.escenas[2]))
  assert.equal(
    elegido(e.leer()),
    'Elegido: clip · clipId=esc-03 · archivo=/p/clips/esc-03.mp4 · 10.00–15.00 s · fuente 0.80–5.80 s'
  )
  assert.equal(linea(e.leer(), 'Vista:'), 'Vista: Editor')
  assert.equal(linea(e.leer(), 'Segundo:'), 'Segundo: 0:12.40 (12.40 s de 15.00 s)')
  assert.equal(linea(e.leer(), 'Escena'), 'Escena aquí: 3 «esc-03» · clipId=esc-03 · 10.00–15.00 s')
})

test('un clip partido manda el pedazo elegido con el clipId que pide el MCP, no el del bloque', async (t) => {
  const e = await editor(t, {
    ...NOVELA,
    clips: [clip('esc-01', { desde: 0, hasta: 5, cortes: [{ t: 2 }] }), clip('esc-02', { desde: 1, hasta: 6 })]
  })
  await e.elegir((l) => l.onEscena(l.escenas[1]))
  assert.equal(
    elegido(e.leer()),
    'Elegido: clip · clipId=esc-01 · archivo=/p/clips/esc-01.mp4 · 2.00–5.00 s · fuente 2.00–5.00 s'
  )
})

test('cada cosa que se elige en la línea va con el id que copia el agente', async (t) => {
  const e = await editor(t, NOVELA)
  const casos: [(l: Linea) => void, string, string][] = [
    [
      (l) => l.onTexto(l.textos[0]),
      'texto · textoId=txt-2 · «Nadie lo vio venir» · 11.20–14.00 s',
      'Texto «Nadie lo vio venir»'
    ],
    [
      (l) => l.onTexto(l.textos[1]),
      'subtítulo · id=sub-14 · «y entonces abrió la puerta» · 12.10–13.90 s',
      'Subtítulo «y entonces abrió la puerta»'
    ],
    [
      (l) => l.onAudio(l.audios.find((a) => a.id === 'mus-1')!),
      'audio · audioId=mus-1 · archivo=/p/audio/tema.mp3 · «Tema» · 2.00–11.00 s',
      'Audio «Tema»'
    ],
    [(l) => l.onTexto(l.imagenes[0]), 'imagen · imagenId=img-1 · «a.png» · 1.00–3.00 s', 'Imagen «a.png»'],
    [(l) => l.onTexto(l.efectos[0]), 'efecto · efectoId=efe-1 · «Viñeta» · 4.00–6.00 s', 'Efecto «Viñeta»'],
    [(l) => l.editar!.onUnion(1), 'unión · entre esc-02 y esc-03 · 10.00 s', 'Unión de esc-02 y esc-03'],
    [(l) => l.onEscena(l.escenas[0]), '', 'Clip esc-01']
  ]
  for (const [elegir, dice, etiqueta] of casos) {
    await e.elegir(elegir)
    if (dice) assert.equal(elegido(e.leer()), `Elegido: ${dice}`)
    assert.equal(e.etiqueta(), etiqueta)
  }
})

test('la X de la etiqueta lo deselecciona en el Editor, y ya no viaja', async (t) => {
  const e = await editor(t, NOVELA)
  await e.elegir((l) => l.onEscena(l.escenas[2]))
  assert.equal(e.etiqueta(), 'Clip esc-03')
  await e.quitarEtiqueta()
  assert.equal(e.etiqueta(), undefined)
  assert.equal(elegido(e.leer()), 'Elegido: nada. Si dice «esto» o «aquí», es la escena de este segundo.')
})

test('la referencia manda sobre lo elegido en el Editor, y al quitarla vuelve lo del Editor', async (t) => {
  const e = await editor(t, NOVELA)
  await e.elegir((l) => l.onEscena(l.escenas[2]))
  m.ponerReferencia('s', {
    nombre: 'Tramo 0:01 – 0:04',
    elegido: { tipo: 'tramo', desde: 1, hasta: 4, escenas: ['1'] }
  })
  await e.ver()
  assert.equal(e.etiqueta(), 'Tramo 0:01 – 0:04')
  await e.quitarEtiqueta()
  assert.equal(e.etiqueta(), 'Clip esc-03')
})

test('mover el cabezal no dibuja nada en el chat, ni lee nada hasta mandar', async (t) => {
  const e = await editor(t, NOVELA)
  await e.elegir((l) => l.onEscena(l.escenas[2]))
  const chat = () => e.dibujos.filter((n) => n === 'ReferenciaVideo').length
  const antes = chat()
  assert.ok(antes > 0)
  for (let i = 0; i < 40; i++) {
    e.linea().reloj.set(i / 3)
    await e.ver()
  }
  assert.equal(chat(), antes)
  assert.equal(e.leer().t, 13)
})

for (const bien of [true, false])
  test(`una edición sin guardar ${bien ? 'se guarda antes de mandar, y el mensaje va con lo que se ve' : 'que no se puede guardar para el mensaje: no sale nada'}`, async (t) => {
    const e = await editor(t, NOVELA)
    await e.elegir((l) => l.onEscena(l.escenas[2]))
    escrito.length = 0
    guardaBien = bien
    t.after(() => (guardaBien = true))
    await e.elegir((l) => l.editar!.onBorde('esc-03', 'fin', 0, 'inicio'))
    await e.elegir((l) => l.editar!.onBorde('esc-03', 'fin', -2, 'mover'))
    await e.elegir((l) => l.editar!.onBorde('esc-03', 'fin', -2, 'fin'))
    assert.equal(escrito.length, 0, 'aún no se guardó sola')
    const envio = m.mandar('s', { text: 'hazlo más corto' })
    if (bien) await envio
    else await assert.rejects(envio, /No pude guardar lo que editaste/)
    const urls = escrito.map((x) => x.url)
    assert.deepEqual(urls, bien ? ['/api/recortes', '/api/sessions/s/send'] : ['/api/recortes'])
    if (bien)
      assert.equal(
        elegido(escrito[1].cuerpo.estudio),
        'Elegido: clip · clipId=esc-03 · archivo=/p/clips/esc-03.mp4 · 10.00–13.00 s · fuente 0.80–3.80 s'
      )
  })

test('Escape con el foco fuera del chat quita la referencia', async (t) => {
  const e = await editor(t, NOVELA)
  m.ponerReferencia('s', { nombre: 'Tramo', elegido: { tipo: 'tramo', desde: 1, hasta: 4, escenas: [] } })
  await e.ver()
  const target = { isContentEditable: false, closest: () => null }
  const tecla = new Event('keydown', { cancelable: true })
  Object.defineProperties(tecla, { code: { value: 'Escape' }, key: { value: 'Escape' }, target: { value: target } })
  ventana.dispatchEvent(tecla)
  await e.ver()
  assert.equal(m.referenciaDe('s'), undefined)
  assert.equal(e.etiqueta(), undefined)
})

test('con el teclado en el chat, las teclas no son del Editor aunque el foco no esté en ninguna parte', async (t) => {
  const e = await editor(t, NOVELA)
  t.after(() => m.darTeclado('s', false))
  await e.elegir((l) => l.onEscena(l.escenas[1]))
  const supr = async () => {
    const tecla = new Event('keydown', { cancelable: true })
    const target = { tagName: 'BODY', isContentEditable: false, closest: () => null }
    Object.defineProperties(tecla, { code: { value: 'Delete' }, key: { value: 'Delete' }, target: { value: target } })
    ventana.dispatchEvent(tecla)
    await e.ver()
    return tecla.defaultPrevented
  }
  m.darTeclado('s', true)
  assert.equal(await supr(), false)
  assert.equal(e.leer().elegido?.tipo, 'clip', 'el clip sigue elegido')
  // El de otro hilo no cuenta.
  m.darTeclado('s', false)
  m.darTeclado('otro', true)
  assert.equal(await supr(), true)
  assert.equal(e.leer().elegido, undefined)
  m.darTeclado('otro', false)
})

test('elegir un clip quita el tramo que se eligió antes: manda lo último', async (t) => {
  const e = await editor(t, NOVELA)
  m.ponerReferencia('s', { nombre: 'Tramo', elegido: { tipo: 'tramo', desde: 1, hasta: 4, escenas: [] } })
  await e.elegir((l) => l.onEscena(l.escenas[1]))
  assert.equal(m.referenciaDe('s'), undefined)
  assert.equal(e.leer().elegido?.tipo, 'clip')
})

test('al salir del hilo no queda nada suyo: ni la etiqueta ni qué leer', async (t) => {
  const e = await editor(t, NOVELA)
  await e.elegir((l) => l.onEscena(l.escenas[2]))
  e.quitar()
  assert.equal(m.leerContexto('s'), undefined)
})

test('«Motor» y «En vivo» van como `video`; el MP4, como `exportado`; en otra fase no se ve ninguno', async (t) => {
  const monitor = (o: object) => ({ avance: { etapas: [], monitor: { renders: [], ...o } } })
  const vivo = await editor(t, DIFF.datos, monitor({ motor: { url: '/motor/index.html', v: 1 } }))
  assert.equal(vivo.leer().vista, 'video')
  vivo.quitar()
  const pagina = await editor(t, DIFF.datos, monitor({ vivo: { url: '/vivo/index.html', t: 1 } }))
  assert.equal(pagina.leer().vista, 'video')
  pagina.quitar()
  const mp4 = await editor(t, DIFF.datos, monitor({ renders: [{ ruta: 'out/video.mp4', t: 1 }] }))
  assert.equal(mp4.leer().vista, 'exportado')
  mp4.quitar()
  const otra = await editor(t, NOVELA, { visible: false })
  assert.equal(otra.leer().vista, undefined)
})

test('en un estilo con escenas, la escena y el tramo llevan su clave, no una frase', async (t) => {
  const e = await editor(t, {
    proyecto: '/p',
    clips: [],
    escenas: [
      { nombre: 'El hielo', desde: 0, hasta: 22 },
      { nombre: 'El hielo se rompe', desde: 22, hasta: 27.5 }
    ]
  })
  await e.elegir((l) => l.onEscena(l.escenas[1]))
  assert.equal(e.etiqueta(), 'Escena 2 · El hielo se rompe')
  assert.deepEqual(m.referenciaDe('s')?.elegido, {
    tipo: 'escena',
    n: 2,
    nombre: 'El hielo se rompe',
    desde: 22,
    hasta: 27.5
  })
  await e.elegir((l) => l.onRango([10, 25], true))
  assert.deepEqual(m.referenciaDe('s')?.elegido, { tipo: 'tramo', desde: 10, hasta: 25, escenas: ['1', '2'] })
})

test('una línea de voz va con su clip y sus segundos; un cuadro congelado, sin segundos de archivo', () => {
  const base = { audios: [], capas: [], voz: [] }
  const eff = [{ id: 'a', c: clip('a'), d: 2, segs: [[0, 2]], congelarEn: 3 }] as unknown as NonNullable<
    Parameters<typeof m.elegidoEnEditor>[1]['bloques']
  >['eff']
  assert.deepEqual(m.elegidoEnEditor({ tipo: 'clip', id: 'a' }, { ...base, bloques: { eff, S: [0] } }), {
    tipo: 'clip',
    clipId: 'a',
    archivo: '/p/clips/a.mp4',
    desde: 0,
    hasta: 2
  })
  const voz = {
    clip: 'esc-03',
    indice: 1,
    quien: 'ana',
    texto: 'No abras',
    inicio: 0,
    fin: 1,
    sinRegenerar: false,
    tramos: [{ en: 11, fin: 12.5 }]
  }
  const e = m.elegidoEnEditor({ tipo: 'voz', clip: 'esc-03', indice: 1 }, { ...base, voz: [voz] })
  assert.equal(
    elegido({ elegido: e }),
    'Elegido: elemento · línea de voz «No abras» · línea 2 del clip esc-03 · se ve 11.00–12.50 s'
  )
})

test('el globo: lo elegido con su segundo; sin nada elegido, la escena que se veía', () => {
  const escena = { n: 3, clipId: 'esc-03', nombre: 'esc-03', desde: 10, hasta: 15 }
  const casos: [ContextoEstudio | undefined, string | undefined][] = [
    [undefined, undefined],
    [{ fase: 'guion' }, undefined],
    [{ t: 12, escena }, 'Escena 3 · 0:10'],
    [
      { escena, elegido: { tipo: 'clip', clipId: 'esc-02', desde: 5, hasta: 10, mas: ['a', 'b'] } },
      'Clip esc-02 y 2 más · 0:05'
    ],
    [{ elegido: { tipo: 'tramo', desde: 10, hasta: 22, escenas: [] } }, 'Tramo · 0:10 – 0:22'],
    [{ elegido: { tipo: 'elemento', que: 'tarjeta', texto: '42 %', t: 22.4 } }, 'Tarjeta «42 %» · 0:22']
  ]
  for (const [ctx, texto] of casos) assert.equal(m.etiquetaDe(ctx)?.texto, texto)
})

test('las sugerencias siguen el bloqueo del chat, y la escena y el tramo tienen las suyas', async (t) => {
  t.after(() => m.ponerReferencia('b'))
  const ver = async (elegido: Contexto.Referencia['elegido'], bloqueo?: string) => {
    m.ponerReferencia('b', { nombre: 'x', elegido })
    const app = m.montar(m.jsx(m.Etiqueta, { sessionId: 'b', bloqueo }))
    const { nodos } = await app.ver()
    app.quitar()
    return nodos.filter((n) => n.props.className === 'referencia-sugerencia').map((n) => n.props)
  }
  const escena = await ver({ tipo: 'escena', n: 1, desde: 0, hasta: 2 })
  const tramo = await ver({ tipo: 'tramo', desde: 0, hasta: 2, escenas: [] })
  for (const suyas of [escena, tramo]) {
    assert.ok(suyas.length >= 2 && suyas.length <= 3)
    assert.ok(suyas.every((b) => !b.disabled))
  }
  assert.notDeepEqual(
    escena.map((b) => b.children),
    tramo.map((b) => b.children)
  )
  const bloqueadas = await ver({ tipo: 'tramo', desde: 0, hasta: 2, escenas: [] }, 'Falta «Voz»')
  assert.ok(bloqueadas.length && bloqueadas.every((b) => b.disabled && b.title === 'Falta «Voz»'))
})

test('en inglés, la etiqueta y las sugerencias van en inglés, y lo que lee el agente no cambia', async (t) => {
  t.after(() => (m.ponerReferencia('b'), m.ponerIdioma('es-419')))
  const voz: ContextoEstudio = { elegido: { tipo: 'elemento', que: 'línea de voz', texto: 'No abras', t: 11 } }
  const agente = textoEstudio(voz)
  m.ponerIdioma('en')
  assert.equal(textoEstudio(voz), agente)
  assert.equal(m.etiquetaDe(voz)?.texto, 'Voice line “No abras” · 0:11')
  assert.equal(
    m.nombreElegido({ tipo: 'clip', clipId: 'esc-02', desde: 5, hasta: 10, mas: ['a', 'b'] }),
    'Clip esc-02 and 2 more'
  )
  m.ponerReferencia('b', { nombre: 'x', elegido: { tipo: 'tramo', desde: 0, hasta: 2, escenas: [] } })
  const app = m.montar(m.jsx(m.Etiqueta, { sessionId: 'b' }))
  const { texto } = await app.ver()
  app.quitar()
  assert.match(texto, /Remove this section/)
})
