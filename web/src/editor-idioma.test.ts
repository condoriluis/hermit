import assert from 'node:assert/strict'
import { afterEach, type TestContext, test } from 'node:test'
import { NOMBRES_EFECTO, NOMBRES_EFECTO_AGENTE } from '../../shared/efectos.ts'
import { type Idioma, ponerIdioma } from '../../shared/idioma.ts'
import { NOMBRES_MOVIMIENTO } from '../../shared/imagen-video.ts'
import {
  ajusteBase,
  ANIMACIONES_CLIP,
  ANIMACIONES_TEXTO,
  CURVAS_ANIM,
  editarLineaVoz,
  FILTROS_VISUALES,
  PLANTILLAS_SUB,
  TRANSICIONES_UI
} from '../../shared/recortes.ts'
import { aplicarAccionTimeline } from '../../shared/recortes-acciones.ts'
import { OPCIONES_SUBTITULOS } from '../../shared/subtitulos.ts'
import { componentes, type Nodo } from './react-de-prueba'

/**
 * El Editor y su Inspector en los dos idiomas (issue 559): se traduce el nombre que se lee, nunca lo que se guarda, y
 * cambiar de idioma no toca lo elegido ni lo que se puede deshacer. Sin navegador: el Editor de verdad, con la edición
 * que contestaría el servidor; del dibujo solo salen el Inspector y lo que recibe la línea de tiempo.
 */
let edicion: object = {}
let guardado: Record<string, any> | undefined
let guardados = 0
const ventana = new EventTarget()
Object.assign(globalThis, {
  window: globalThis,
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  requestAnimationFrame: (f: () => void) => f(),
  location: { hash: '', search: '', pathname: '/' },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  fetch: async (url: string, o?: { body?: unknown }) => {
    if (`${url}` === '/api/recortes' && o?.body) {
      guardado = JSON.parse(`${o.body}`).recortes
      guardados++
    }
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

type Elemento = { type: unknown; props: Record<string, any> }
const {
  montar,
  jsx,
  Editor,
  LineaDeTiempo,
  ponerIdioma: ponerEnLaPantalla
} = await componentes<{
  Editor(props: object): Elemento
  LineaDeTiempo(props: object): Elemento
  ponerIdioma: typeof ponerIdioma
}>(
  `export { Editor } from './Editor'
  export { LineaDeTiempo } from './LineaDeTiempo'
  export { ponerIdioma } from '../../shared/idioma'`,
  /^\.\/(Iconos)$/
)

/** La pantalla va en su propio paquete, con su propia copia del idioma. */
const enIdioma = (i: Idioma) => {
  ponerIdioma(i)
  ponerEnLaPantalla(i)
}
afterEach(() => enIdioma('es-419'))

const buscar = (e: unknown, es: (el: Elemento) => boolean): Elemento | undefined => {
  if (Array.isArray(e)) return e.map((x) => buscar(x, es)).find(Boolean)
  if (!e || typeof e !== 'object') return undefined
  const el = e as Elemento
  return es(el) ? el : buscar(el.props?.children, es)
}

const CLIPS = ['a', 'b'].map((nombre) => ({ nombre, ruta: `/p/clips/${nombre}.mp4`, desde: 0, hasta: 0, duracion: 5 }))

async function editor(t: TestContext, resto: object = {}) {
  edicion = { proyecto: '/p', modo: 'clips', clips: CLIPS, ...resto }
  guardado = undefined
  guardados = 0
  let linea!: Record<string, any>
  let dibujos = 0
  const soloInspector = (p: object) => {
    const raiz = Editor(p)
    linea = buscar(raiz, (el) => el.type === LineaDeTiempo)?.props ?? {}
    return buscar(raiz, (el) => !!el.props?.inspector)?.props.inspector
  }
  const app = montar(
    // Con memo, el Editor solo se dibuja cuando cambia su estado, como en la app.
    jsx(
      { tipo: soloInspector },
      {
        sessionId: `s-${t.name}`,
        card: { title: 'x' },
        avance: { etapas: [] },
        p: { etapas: [], items: [] },
        deVideo: [],
        visible: true,
        trabaja: false,
        onVer() {}
      }
    ),
    (nombre) => {
      if (nombre === 'soloInspector') dibujos++
    }
  )
  t.after(() => app.quitar())
  let visto = await app.ver()
  const ver = async () => {
    visto = await app.ver()
    return visto.texto
  }
  return {
    ver,
    linea: () => linea,
    dibujos: () => dibujos,
    /** El botón del Inspector que dice `texto`. */
    async pulsar(texto: string) {
      await ver()
      const dice = (hijo: unknown): string =>
        Array.isArray(hijo)
          ? hijo.map(dice).join('')
          : hijo && typeof hijo === 'object'
            ? dice((hijo as Elemento).props?.children)
            : `${hijo ?? ''}`
      const boton = visto.nodos.find((n: Nodo) => n.type === 'button' && dice(n.props.children).trim() === texto)
      assert.ok(boton, `está «${texto}»`)
      boton.props.onClick?.()
      return ver()
    }
  }
}
/** El Editor guarda solo, un momento después del último cambio. */
async function loGuardado(ed: { ver(): Promise<string> }) {
  for (let i = 0; i < 100 && !guardado; i++) {
    await new Promise((r) => setTimeout(r, 50))
    await ed.ver()
  }
  assert.ok(guardado, 'se guarda solo')
  return guardado
}

const SUBTITULOS = [{ id: 's1', desde: 0, hasta: 2, texto: 'Hola a todos' }]

for (const [idioma, nombre] of [
  ['es-419', 'Susurro'],
  ['en', 'Whisper']
] as const)
  test(`en ${idioma}, un estilo de subtítulos se llama «${nombre}» y se guarda el mismo id`, async (t) => {
    enIdioma(idioma)
    const ed = await editor(t, { subtitulos: SUBTITULOS })
    ed.linea().editar.onAbrirSubtitulos()
    await ed.pulsar(nombre)
    assert.deepEqual((await loGuardado(ed)).subEstilo, { plantilla: 'susurro' })
  })

test('cambiar de idioma deja lo elegido y el historial, sin un paso de deshacer ni guardar nada', async (t) => {
  const ed = await editor(t)
  ed.linea().onEscena(ed.linea().escenas[0])
  const antes = await ed.ver()
  ed.linea().editar.onDuplicar()
  await ed.ver()
  await loGuardado(ed)
  const clips = () => ed.linea().escenas.map((e: { id: string }) => e.id)
  const [elegida, conCopia, hechos] = [ed.linea().elegida, clips(), guardados]
  assert.ok(elegida)
  assert.equal(conCopia.length, 3)
  assert.equal(ed.linea().editar.canUndo, true)

  enIdioma('en')
  assert.notEqual(await ed.ver(), antes, 'el Inspector cambia al momento')
  assert.equal(ed.linea().elegida, elegida)
  assert.deepEqual(clips(), conCopia)
  await new Promise((r) => setTimeout(r, 400))
  assert.equal(guardados, hechos)

  ed.linea().editar.undo()
  await ed.ver()
  assert.equal(clips().length, 2, 'el primer deshacer quita la copia')
  assert.equal(ed.linea().editar.canUndo, false, 'no hay un paso más')
})

test('mientras corre el reloj el Editor no se dibuja, y un cambio de idioma lo dibuja una vez', async (t) => {
  const ed = await editor(t, { subtitulos: SUBTITULOS })
  ed.linea().onEscena(ed.linea().escenas[0])
  await ed.ver()
  const dibujosDe = async (hacer: () => void) => {
    const antes = ed.dibujos()
    hacer()
    await ed.ver()
    return ed.dibujos() - antes
  }
  assert.equal(await dibujosDe(() => {}), 0)
  const corriendo = await dibujosDe(() => {
    for (let n = 1; n < 30; n++) ed.linea().reloj.set(n / 30)
  })
  assert.equal(corriendo, 0, 'el reloj lo oye solo quien lo enseña')
  assert.equal(await dibujosDe(() => enIdioma('en')), 1)
})

/** Lo que se lee de cada tabla, con su id. */
const TABLAS = () => ({
  estilos: PLANTILLAS_SUB.map((p) => [p.id, p.nombre]),
  animacionesTexto: ANIMACIONES_TEXTO.map((a) => [a.id, a.nombre]),
  curvas: CURVAS_ANIM.map((c) => [c.id, c.nombre]),
  animacionesClip: ANIMACIONES_CLIP.map((a) => [a.id, a.nombre]),
  filtros: FILTROS_VISUALES.map(([id, nombre]) => [id, nombre]),
  transiciones: TRANSICIONES_UI.map(([id, nombre]) => [id, nombre]),
  efectos: Object.entries(NOMBRES_EFECTO),
  movimientos: [...NOMBRES_MOVIMIENTO].map((n, i) => [i, n]),
  subtitulos: Object.values(OPCIONES_SUBTITULOS).flatMap((os) => os.map((o) => [o.value, o.label]))
})

test('las tablas de shared dicen sus nombres en el idioma de ahora, con los mismos ids', () => {
  const es = TABLAS()
  enIdioma('en')
  const en = TABLAS()
  for (const t of Object.keys(es) as (keyof typeof es)[]) {
    assert.deepEqual(
      en[t].map(([id]) => id),
      es[t].map(([id]) => id),
      t
    )
    assert.notDeepEqual(en[t], es[t], `${t} se traduce`)
    assert.ok(
      en[t].flat().every((x) => x !== undefined),
      t
    )
  }
  assert.equal(PLANTILLAS_SUB[2].nombre, 'Whisper')
  enIdioma('es-419')
  assert.deepEqual(TABLAS(), es)
})

test('lo que lee el agente se queda en español', () => {
  enIdioma('en')
  assert.equal(NOMBRES_EFECTO_AGENTE.cine, 'Barras de cine')
  assert.notEqual(NOMBRES_EFECTO.cine, NOMBRES_EFECTO_AGENTE.cine)
  const voces = { personajes: {}, escenas: {} } as unknown as Parameters<typeof editarLineaVoz>[0]
  const error = (hacer: () => unknown) => {
    try {
      hacer()
    } catch (e) {
      return (e as Error).message
    }
  }
  const enIngles = error(() => editarLineaVoz(voces, 'a', 0, {}))
  enIdioma('es-419')
  assert.ok(enIngles)
  assert.equal(
    enIngles,
    error(() => editarLineaVoz(voces, 'a', 0, {}))
  )
})

test('la respuesta de una acción del agente nombra en español la animación que sale', () => {
  const clipsBase = [{ ...ajusteBase(), nombre: 'a', ruta: '/a.mp4', duracion: 10 }]
  const poner = (doc: Parameters<typeof aplicarAccionTimeline>[0]['doc'], animacion: 'acercar' | 'alejar') =>
    aplicarAccionTimeline({ clipsBase, doc }, { tipo: 'setAnimation', clipId: 'a', animacion })
  const { doc } = poner({ version: 2, clips: {} }, 'acercar')
  const { detalle } = poner(doc, 'alejar')
  assert.match(detalle, /sale Acercar, que choca con ella/)
  enIdioma('en')
  assert.equal(poner(doc, 'alejar').detalle, detalle)
})
