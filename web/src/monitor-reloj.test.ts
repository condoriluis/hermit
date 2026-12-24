import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import type { EfectoEncima } from '../../shared/efectos.ts'
import type { SnapshotEdicion } from '../../shared/editor-clips.ts'
import type { DatosRecortes, MonitorRecortes, useRecortes } from './RecortesClip.tsx'

/**
 * Sonando, `MonitorRecortes` no se vuelve a dibujar: el segundo lo oyen sus capas, sus textos y su reloj, cada uno por su
 * cuenta, y los efectos que dependen de él (issue 460). Sin navegador, pero con el React de verdad sobre un DOM mínimo: lo
 * que se comprueba es cuándo dibuja él. La hora, los cuadros de pantalla y los videos los mueve el test.
 */
type Reloj = { get(): number; set(t: number): void; oir(f: () => void): () => void }
type Dibujo = { capa: 'imagenes' | 'efectos' | 'mandos'; t: number }
type PropsMonitor = Parameters<typeof MonitorRecortes>[0]

let ahora = 0
performance.now = () => ahora
let cuadros: (() => void)[] = []
const videos = new Set<Nodo>()

/** Lo que React y el monitor le piden a un elemento. */
class Nodo {
  nodeType: number
  nodeName: string
  tagName: string
  namespaceURI = 'http://www.w3.org/1999/xhtml'
  parentNode: Nodo | null = null
  childNodes: Nodo[] = []
  atributos: Record<string, string> = {}
  hidden = false
  complete = true
  texto = ''
  clases = new Set<string>()
  style: Record<string, unknown>
  classList = { toggle: (c: string, si: boolean) => (si ? this.clases.add(c) : this.clases.delete(c)) }
  constructor(nombre: string, tipo = 1) {
    this.nodeType = tipo
    this.nodeName = this.tagName = nombre.toUpperCase()
    const props: Record<string, string> = {}
    this.style = {
      setProperty(k: string, v: string) {
        props[k] = v
      },
      getPropertyValue: (k: string) => props[k] ?? ''
    }
  }
  get ownerDocument() {
    return documento
  }
  get firstChild(): Nodo | null {
    return this.childNodes[0] ?? null
  }
  get lastChild(): Nodo | null {
    return this.childNodes.at(-1) ?? null
  }
  get nextSibling(): Nodo | null {
    return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null
  }
  get textContent(): string {
    return this.nodeType === 3 ? this.texto : this.childNodes.map((h) => h.textContent).join('')
  }
  set textContent(v: string) {
    this.childNodes = []
    if (v) this.appendChild(documento.createTextNode(v))
  }
  get nodeValue() {
    return this.texto
  }
  set nodeValue(v: string) {
    this.texto = v
  }
  appendChild(h: Nodo) {
    return this.insertBefore(h, null)
  }
  insertBefore(h: Nodo, antes: Nodo | null) {
    h.parentNode?.removeChild(h)
    const i = antes ? this.childNodes.indexOf(antes) : this.childNodes.length
    this.childNodes.splice(i, 0, h)
    h.parentNode = this
    return h
  }
  removeChild(h: Nodo) {
    this.childNodes = this.childNodes.filter((x) => x !== h)
    h.parentNode = null
    return h
  }
  setAttribute(k: string, v: string) {
    this.atributos[k] = `${v}`
  }
  getAttribute(k: string) {
    return this.atributos[k] ?? null
  }
  removeAttribute(k: string) {
    delete this.atributos[k]
  }
  // React también oye los eventos de cada video; el monitor, solo la próxima búsqueda.
  addEventListener(tipo: string, f: () => void, o?: { once?: boolean }) {
    if (tipo === 'seeked' && o?.once) this.alBuscar.push(f)
  }
  removeEventListener() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 100, height: 10 }
  }

  // Un video: avanza con la hora del test mientras suena, y contesta a sus cargas y búsquedas con `contestar`.
  onloadedmetadata: (() => void) | null = null
  alBuscar: (() => void)[] = []
  readyState = 4
  paused = true
  duration = 60
  playbackRate = 1
  volume = 1
  muted = false
  ended = false
  segundo = 0
  get seeking() {
    return this.alBuscar.length > 0
  }
  get currentTime() {
    return this.segundo
  }
  set currentTime(t: number) {
    this.segundo = t
  }
  get src() {
    return this.atributos.src
  }
  set src(v: string) {
    this.atributos.src = v
  }
  play() {
    this.paused = false
    return Promise.resolve()
  }
  pause() {
    this.paused = true
  }
}
class Video extends Nodo {
  static HAVE_METADATA = 1
}
const documento = {
  nodeType: 9,
  createElement(nombre: string) {
    const n = nombre === 'video' ? new Video(nombre) : new Nodo(nombre)
    if (nombre === 'video') videos.add(n)
    return n
  },
  createElementNS: (_: string, nombre: string) => new Nodo(nombre),
  createTextNode(texto: string) {
    const n = new Nodo('#text', 3)
    n.texto = texto
    return n
  },
  addEventListener() {},
  removeEventListener() {},
  activeElement: null,
  defaultView: null as unknown
}

/** Lo que suena de los bloques al revés, y lo que se le pide al servidor. */
const pedidos: string[] = []
let edicion: object = {}
class Audio extends Nodo {
  dataset = {}
  constructor() {
    super('audio')
  }
}
Object.assign(globalThis, {
  window: globalThis,
  document: documento,
  Audio,
  HTMLElement: Nodo,
  HTMLIFrameElement: class {},
  HTMLMediaElement: Video,
  HTMLVideoElement: Video,
  location: { port: '4848', hash: '' },
  localStorage: { getItem: () => null, setItem() {} },
  addEventListener() {},
  removeEventListener() {},
  requestAnimationFrame: (f: () => void) => cuadros.push(f),
  cancelAnimationFrame() {
    cuadros = []
  },
  requestIdleCallback: () => 0,
  cancelIdleCallback() {},
  ResizeObserver: class {
    constructor(private readonly medir: (e: object[]) => void) {}
    observe() {
      this.medir([{ contentRect: { width: 270, height: 480 } }])
    }
    disconnect() {}
  },
  AudioContext: class {
    state = 'running'
    destination = {}
    get currentTime() {
      return ahora / 1000
    }
    createGain = () => ({ gain: { value: 1 }, connect: () => {}, disconnect() {} })
    createMediaElementSource = () => ({ connect: (n: object) => n })
    createBufferSource = () => ({ connect: (n: object) => n, start() {}, stop() {} })
    decodeAudioData = async () => ({ sampleRate: 1000, numberOfChannels: 0 })
    close = async () => {}
  },
  fetch: async (url: string, o?: { body?: string }) => {
    pedidos.push(url)
    if (o?.body) {
      pedidos.push(o.body)
      for (let i = 0; i < 3; i++) await new Promise((r) => espera(r))
    }
    if (url.includes('/reves')) return new Response(new Uint8Array(4))
    if (url.includes('/proxies')) return Response.json({ proxies: {}, faltan: 0 })
    return Response.json(o?.body ? { huella: 'otra' } : edicion)
  }
})

const espera = setImmediate
const dibujos: Dibujo[] = []
Object.assign(globalThis, { dibujos })
type Modulo = {
  MonitorRecortes: typeof MonitorRecortes
  useRecortes: typeof useRecortes
  createElement(tipo: unknown, props?: object | null): unknown
  createRoot(n: Nodo): { render(e: unknown): void; unmount(): void }
}
async function modulo(): Promise<Modulo> {
  const salida = await build({
    stdin: {
      contents: `export { MonitorRecortes, useRecortes } from './RecortesClip'
        export { createElement } from 'react'
        export { createRoot } from 'react-dom/client'`,
      resolveDir: fileURLToPath(new URL('.', import.meta.url))
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    jsx: 'automatic',
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    plugins: [
      {
        name: 'aislar',
        setup(b) {
          // Las capas de imágenes y efectos solo apuntan el segundo con que se dibujan: lo que pintan tiene sus tests.
          b.onResolve({ filter: /^\.\/(ImagenesEncima|EfectosEncima)$|\.css$/ }, (a) => ({
            path: a.path,
            namespace: 'vacio'
          }))
          b.onLoad({ filter: /.*/, namespace: 'vacio' }, (a) => ({
            contents: a.path.endsWith('.css')
              ? ''
              : `const capa = (capa) => ({ t }) => (globalThis.dibujos.push({ capa, t }), null)
                 export const CapaImagenes = capa('imagenes'), MandosImagen = capa('mandos'), CapaEfectos = capa('efectos')`,
            loader: 'js'
          }))
        }
      }
    ]
  })
  return import(`data:text/javascript;base64,${Buffer.from(salida.outputFiles[0].text).toString('base64')}`)
}
const m = await modulo()

/** Lo que React tenga pendiente: sus renders van en microtareas y sus efectos, en tareas. */
const asentar = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => espera(r))
}
/** Un cuadro de pantalla: la hora, los videos que suenan y lo que pidió `requestAnimationFrame`. */
async function cuadro(ms = 1000 / 60) {
  ahora += ms
  for (const v of videos) if (!v.paused) v.segundo += (ms / 1000) * v.playbackRate
  const tocan = cuadros
  cuadros = []
  for (const f of tocan) f()
  await asentar()
}

/** Los videos terminan de cargar y de buscar lo que se les pidió. */
async function contestar() {
  for (const v of videos) {
    v.onloadedmetadata?.()
    for (const f of v.alBuscar.splice(0)) f()
  }
  await cuadro(0)
}

const clases = (n: Nodo, c: string): Nodo[] => [
  ...(`${n.atributos.class ?? ''}`.split(' ').includes(c) ? [n] : []),
  ...n.childNodes.flatMap((h) => clases(h, c))
]
const propsDe = (n: Nodo) => {
  const k = Object.keys(n).find((x) => x.startsWith('__reactProps$'))
  return (n as unknown as Record<string, Record<string, (e?: object) => void>>)[k ?? '']
}

function crearReloj(): Reloj {
  let t = 0
  const oyentes = new Set<() => void>()
  return {
    get: () => t,
    set(v) {
      if (v === t) return
      t = v
      for (const f of [...oyentes]) f()
    },
    oir(f) {
      oyentes.add(f)
      return () => void oyentes.delete(f)
    }
  }
}

// Dos clips de 4 s, el segundo al revés. Un texto de 1 a 2 s y un subtítulo de 2 a 3 s.
const clip = (nombre: string) => ({ nombre, ruta: `/p/clips/${nombre}.mp4`, duracion: 4, mtime: 1, audio: true })
const DATOS = {
  proyecto: '/p',
  modo: 'clips',
  clips: [clip('esc-01'), clip('esc-02')],
  estado: { estado: 'nada' },
  audios: []
} as unknown as DatosRecortes
const EFECTOS = [{ id: 'e', tipo: 'vineta', desde: 0, hasta: 8 }] as unknown as EfectoEncima[]

/** Las veces que se dibuja el monitor: los hooks de `Contado` son los suyos. */
let raiz = 0
function Contado(p: PropsMonitor) {
  raiz++
  return m.MonitorRecortes(p)
}

async function monitor(t: TestContext, otras: Partial<PropsMonitor> = {}, motor: object = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  ahora += 10_000
  cuadros = []
  videos.clear()
  pedidos.length = 0
  const reloj = crearReloj()
  const control = { current: null } as NonNullable<PropsMonitor['control']>
  const ordenes: string[] = []
  const mo = {
    reloj,
    modo: 'nada',
    playing: false,
    duracion: 0,
    silencio: false,
    setSilencio() {},
    ir(s: number) {
      ordenes.push(`ir ${s}`)
      reloj.set(s)
    },
    play: () => ordenes.push('play'),
    pausa: () => ordenes.push('pausa'),
    marcos: {},
    elems: { current: new Map() },
    ...motor
  }
  let props = {
    donde: { sesion: 's' },
    datos: DATOS,
    ajustes: { 'esc-02': { reversa: true } },
    orden: [],
    audios: [],
    textos: [{ id: 't', texto: 'hola', desde: 1, hasta: 2 }],
    subtitulos: [{ id: 's', texto: 'adiós', inicio: 2, fin: 3 }],
    encima: { imagenes: [] },
    efectos: EFECTOS,
    estadoGuardado: 'guardado',
    onGuardarAhora: async () => true,
    onTiempo: (s: number) => reloj.set(s),
    control,
    visible: true,
    motor: mo,
    ...otras
  } as unknown as PropsMonitor
  raiz = 0
  const caja = new Nodo('div')
  const app = m.createRoot(caja)
  const pintar = async (cambio: Partial<PropsMonitor> = {}, delMotor: object = {}) => {
    Object.assign(mo, delMotor)
    props = { ...props, ...cambio, motor: { ...mo } as unknown as PropsMonitor['motor'] }
    app.render(m.createElement(Contado, props))
    await asentar()
  }
  await pintar()
  t.after(async () => {
    app.unmount()
    await asentar()
  })
  const uno = (c: string) => clases(caja, c)[0]
  const pasar = async (ms: number) => {
    await asentar()
    t.mock.timers.tick(ms)
    await asentar()
  }
  await pasar(400)
  dibujos.length = 0
  return {
    reloj,
    ordenes,
    pintar,
    pasar,
    control: () => {
      assert.ok(control.current)
      return control.current
    },
    raiz: () => raiz,
    capa: (capa: Dibujo['capa']) => dibujos.filter((d) => d.capa === capa).map((d) => d.t),
    pulsar: async (c: string, e: object = {}) => {
      propsDe(uno(c)).onClick({ currentTarget: uno(c), ...e })
      await asentar()
    },
    hora: () => uno('transporte-reloj').textContent,
    texto: () => uno('monitor-texto')?.textContent,
    sub: () => uno('monitor-sub')?.textContent,
    barra: () => uno('rec-progreso').childNodes[0].style.transform,
    aviso: () => uno('monitor-vacio')?.textContent,
    reves: () => pedidos.filter((p) => p.includes('/reves'))
  }
}

test('60 cuadros sonando: el monitor no se dibuja, y cada capa va una vez por cuadro con su segundo', async (t) => {
  const v = await monitor(t)
  await v.pulsar('transporte-play')
  const antes = v.raiz()
  dibujos.length = 0
  const segundos: number[] = []
  const horas = new Set<string>()
  for (let i = 0; i < 60; i++) {
    await cuadro()
    segundos.push(v.reloj.get())
    horas.add(v.hora())
  }
  assert.ok(segundos[59] > 0.9 && segundos[59] < 1.1, `${segundos[59]}`)
  assert.deepEqual(v.capa('imagenes'), segundos)
  assert.deepEqual(v.capa('efectos'), segundos)
  assert.deepEqual(v.capa('mandos'), [])
  // El reloj, los textos y los subtítulos siguen a su ritmo: uno de cada tres cuadros.
  assert.equal(horas.size, 20)
  assert.equal(v.raiz() - antes, 0)
})

test('sonando, el texto y el subtítulo entran y salen a su hora', async (t) => {
  const v = await monitor(t)
  await v.pulsar('transporte-play')
  const vistos: string[] = []
  for (let i = 0; i < 200; i++) {
    await cuadro()
    const que = v.texto() ?? v.sub() ?? ''
    if (que !== vistos.at(-1)) vistos.push(que)
  }
  assert.deepEqual(vistos, ['', 'hola', 'adiós', ''])
})

test('al pausar, las capas, los mandos y el reloj se quedan en el mismo segundo', async (t) => {
  const v = await monitor(t)
  await v.pulsar('transporte-play')
  for (let i = 0; i < 31; i++) await cuadro()
  dibujos.length = 0
  await v.pulsar('transporte-play')
  const s = v.reloj.get()
  for (const capa of ['imagenes', 'efectos', 'mandos'] as const) assert.equal(v.capa(capa).at(-1), s, capa)
  assert.match(v.hora(), /^0:00[.,]5/)
  // En pausa ya no corre nada, y al seguir sale de ahí.
  await cuadro()
  assert.equal(v.reloj.get(), s)
  v.control().toggle()
  await asentar()
  await cuadro()
  assert.ok(Math.abs(v.reloj.get() - s) < 0.03, `${v.reloj.get()} tras ${s}`)
})

test('ir a un segundo en pausa lo enseña en todas partes, y se reproduce desde ahí', async (t) => {
  const v = await monitor(t)
  dibujos.length = 0
  // La barra mide 100 px y el video 8 s.
  await v.pulsar('rec-progreso', { clientX: 18.75 })
  for (const capa of ['imagenes', 'efectos', 'mandos'] as const) assert.equal(v.capa(capa).at(-1), 1.5, capa)
  assert.equal(v.reloj.get(), 1.5)
  assert.equal(v.texto(), 'hola')
  assert.equal(v.barra(), 'scaleX(0.1875)')
  v.control().ir(2.5)
  await asentar()
  assert.equal(v.texto(), undefined)
  assert.equal(v.sub(), 'adiós')
  await v.pulsar('monitor')
  await cuadro()
  assert.ok(Math.abs(v.reloj.get() - 2.5) < 0.04, `${v.reloj.get()}`)
  // Sonando, una flecha sigue sonando desde su segundo.
  v.control().ir(1.2)
  await asentar()
  await cuadro()
  assert.ok(Math.abs((v.capa('efectos').at(-1) ?? 0) - 1.2) < 0.04)
})

test('una orden del Editor (`ver`) mueve la vista previa, no el reloj de la línea', async (t) => {
  const v = await monitor(t)
  v.reloj.set(3)
  await v.pintar({ ver: 1.5 })
  await v.pasar(120)
  assert.equal(v.reloj.get(), 3)
  for (const capa of ['imagenes', 'efectos', 'mandos'] as const) assert.equal(v.capa(capa).at(-1), 1.5, capa)
  assert.equal(v.texto(), 'hola')
})

test('recorrer enseña el último segundo pedido', async (t) => {
  const v = await monitor(t)
  for (const s of [0.5, 0.8, 1.5]) {
    v.control().recorrer(s)
    v.reloj.set(s)
    ahora += 60
    await contestar()
  }
  await contestar()
  assert.equal(v.capa('imagenes').at(-1), 1.5)
  assert.equal(v.texto(), 'hola')
})

test('al acabar: el aviso, el total en el reloj y la barra llena; y vuelve a empezar de cero', async (t) => {
  const v = await monitor(t)
  v.control().ir(7.9)
  await asentar()
  await v.pulsar('transporte-play')
  for (let i = 0; i < 12; i++) await cuadro()
  assert.match(v.aviso() ?? '', /^Fin del video/)
  assert.equal(v.barra(), 'scaleX(1)')
  assert.equal(v.capa('efectos').at(-1), 8)
  assert.match(v.hora(), /^0:08[.,]00/)
  await v.pulsar('transporte-play')
  await cuadro()
  assert.equal(v.aviso(), undefined)
  assert.ok(v.reloj.get() < 0.05)
})

test('en pausa se pide el sonido al revés que sigue al cabezal, 150 ms después de que se quede quieto', async (t) => {
  // El segundo clip empieza en el 4, y se pide con 5 s de adelanto: con uno de por medio de 8 s, solo de cerca.
  const datos = { ...DATOS, clips: [{ ...clip('esc-01'), duracion: 12 }, clip('esc-02')] } as unknown as DatosRecortes
  const v = await monitor(t, { datos })
  assert.equal(v.reves().length, 0)
  v.control().ir(10)
  await v.pasar(100)
  v.control().ir(11)
  await v.pasar(100)
  assert.equal(v.reves().length, 0, 'se movió antes de los 150 ms')
  await v.pasar(60)
  assert.equal(v.reves().length, 1)
  assert.match(v.reves()[0], /esc-02/)
  // Sonando lo pide la reproducción, y nada queda esperando.
  await v.pulsar('transporte-play')
  await cuadro()
  await v.pasar(500)
  assert.equal(v.reves().length, 1)
})

test('cambiar un recorte vuelve al principio; cambiar solo un keyframe se queda en su segundo', async (t) => {
  const v = await monitor(t)
  v.control().ir(1.5)
  await asentar()
  const con = (ajuste: object) =>
    ({ ajustes: { 'esc-01': ajuste, 'esc-02': { reversa: true } } }) as unknown as Partial<PropsMonitor>
  const keyframes = [{ t: 0, escala: 1.2 }]
  await v.pintar(con({ keyframes }))
  assert.equal(v.texto(), 'hola')
  await v.pintar(con({ hasta: 3 }))
  assert.match(v.hora(), /^0:00[.,]00/)
  assert.equal(v.texto(), undefined)
})

const enMotor = (t: TestContext) =>
  monitor(
    t,
    { datos: { ...DATOS, modo: 'post' } as DatosRecortes, ajustes: {} },
    {
      motor: { v: 1 },
      modo: 'vivo',
      url: 'http://s.localhost/motor',
      duracion: 8
    }
  )

test('modo motor: 60 avisos no dibujan el monitor, y las capas, los textos, el reloj y la barra los siguen', async (t) => {
  const v = await enMotor(t)
  await v.pintar({}, { playing: true })
  const antes = v.raiz()
  dibujos.length = 0
  const segundos = Array.from({ length: 60 }, (_, i) => (i + 1) / 30)
  const horas = new Set<string>()
  let con = 0
  for (const s of segundos) {
    v.reloj.set(s)
    await asentar()
    assert.equal(v.barra(), `scaleX(${s / 8})`)
    horas.add(v.hora())
    if (v.texto()) con++
  }
  assert.deepEqual(v.capa('imagenes'), segundos)
  assert.deepEqual(v.capa('efectos'), segundos)
  assert.equal(horas.size, 60)
  assert.equal(con, 31)
  assert.equal(v.raiz() - antes, 0)
})

test('modo motor: el fin se dice al pararse en el final, se quita al volver atrás, y se reproduce desde el cabezal', async (t) => {
  const v = await enMotor(t)
  await v.pintar({}, { playing: true })
  v.reloj.set(8)
  await asentar()
  assert.equal(v.aviso(), undefined)
  await v.pintar({}, { playing: false })
  assert.match(v.aviso() ?? '', /^Fin del video/)
  v.ordenes.length = 0
  await v.pulsar('transporte-play')
  assert.deepEqual(v.ordenes, ['ir 0', 'play'])
  v.reloj.set(8)
  await asentar()
  assert.match(v.aviso() ?? '', /^Fin del video/)
  v.reloj.set(3)
  await asentar()
  assert.equal(v.aviso(), undefined)
  assert.equal(v.capa('mandos').at(-1), 3)
  v.ordenes.length = 0
  v.control().toggle()
  assert.deepEqual(v.ordenes, ['ir 3', 'play'])
})

let rec: ReturnType<typeof useRecortes> | undefined
/** Lo que dice la píldora, cada vez que cambia. */
const estados: string[] = []
const DONDE = { sesion: 's' }
function Lector() {
  rec = m.useRecortes(DONDE)
  if (rec.estadoGuardado !== estados.at(-1)) estados.push(rec.estadoGuardado)
  return null
}
/** El historial del Editor sobre una edición ya leída. `cuentas`: las veces que se vuelve a escribir para compararla. */
async function recortes(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  edicion = { ...DATOS, huella: 'una' }
  rec = undefined
  estados.length = 0
  const app = m.createRoot(new Nodo('div'))
  app.render(m.createElement(Lector))
  await asentar()
  pedidos.length = 0
  let cuentas = 0
  /** Un audio que dice cuándo lo escriben: cada comparación de la edición lo hace una vez. */
  const audio = (en: number) => ({
    id: 'a',
    src: 'a.mp3',
    en,
    toJSON() {
      cuentas++
      return { id: 'a', src: 'a.mp3', en }
    }
  })
  return {
    rec: () => {
      assert.ok(rec)
      return rec
    },
    cuentas: () => cuentas,
    quitar: async () => {
      app.unmount()
      await asentar()
    },
    poner: (en: number) => (p: SnapshotEdicion) => ({ ...p, audios: [audio(en)] }) as unknown as SnapshotEdicion,
    guardados: () => pedidos.filter((p) => p.startsWith('{')).map((p) => JSON.parse(p).recortes.audios[0]?.en),
    pasar: async (ms: number) => {
      t.mock.timers.tick(ms)
      await asentar()
    }
  }
}

test('un arrastre abierto dice «pendiente» con el primer cambio, no antes, y no vuelve a comparar la edición', async (t) => {
  const r = await recortes(t)
  t.after(r.quitar)
  assert.equal(r.rec().estadoGuardado, 'guardado')
  r.rec().arrastreInicio()
  await asentar()
  r.rec().arrastreMover((p) => ({ ...p }))
  await asentar()
  assert.equal(r.rec().estadoGuardado, 'guardado', 'nada cambió todavía')
  assert.equal(r.rec().dirty, false)
  r.rec().arrastreMover(r.poner(1))
  await asentar()
  assert.equal(r.rec().estadoGuardado, 'pendiente')
  const antes = r.cuentas()
  for (let i = 2; i < 40; i++) {
    r.rec().arrastreMover(r.poner(i))
    await asentar()
  }
  assert.equal(r.rec().dirty, true)
  // Con el arrastre abierto no se guarda; al soltar, sí, y lo último.
  await r.pasar(2000)
  assert.deepEqual(r.guardados(), [])
  const enArrastre = r.cuentas() - antes
  r.rec().arrastreFin()
  await asentar()
  await r.pasar(750)
  assert.deepEqual(r.guardados(), [39])
  assert.equal(r.rec().estadoGuardado, 'guardado')
  assert.equal(enArrastre, 0)
})

test('soltar donde estaba deja la edición guardada, sin guardarla otra vez', async (t) => {
  const r = await recortes(t)
  t.after(r.quitar)
  const inicial = r.rec().audios
  r.rec().arrastreInicio()
  r.rec().arrastreMover(r.poner(1))
  await asentar()
  r.rec().arrastreMover((p) => ({ ...p, audios: inicial }))
  r.rec().arrastreFin()
  await asentar()
  assert.equal(r.rec().estadoGuardado, 'guardado')
  await r.pasar(2000)
  assert.deepEqual(r.guardados(), [])
})

test('un guardado que acaba con un arrastre recién abierto deja «guardado»: aún no se movió nada', async (t) => {
  const r = await recortes(t)
  t.after(r.quitar)
  r.rec().mutar(r.poner(1))
  await asentar()
  estados.length = 0
  const guardando = r.rec().guardarAhora()
  r.rec().arrastreInicio()
  await asentar()
  await guardando
  await asentar()
  assert.deepEqual(r.guardados(), [1])
  assert.equal(r.rec().estadoGuardado, 'guardado')
  assert.deepEqual(estados, ['guardando', 'guardado'])
  r.rec().arrastreMover(r.poner(2))
  await asentar()
  assert.equal(r.rec().estadoGuardado, 'pendiente')
})

test('guardar con un arrastre abierto (cambiar de video, exportar) guarda lo que se ve', async (t) => {
  const r = await recortes(t)
  t.after(r.quitar)
  r.rec().arrastreInicio()
  r.rec().arrastreMover(r.poner(1))
  await asentar()
  r.rec().arrastreMover(r.poner(5))
  await asentar()
  assert.equal(r.rec().dirty, true)
  assert.equal(await r.rec().guardarAhora(), true)
  await asentar()
  assert.deepEqual(r.guardados(), [5])
  assert.equal(r.rec().estadoGuardado, 'guardado', 'lo que se ve es lo guardado, aunque siga el arrastre')
})
