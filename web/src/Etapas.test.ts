import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { AgentEvent, Avance } from '../../shared/types'
import type { Pasos } from './Etapas'
import { componentes } from './react-de-prueba'

/*
 * Los textos que enseña una etapa, montada de verdad. El guion se copia y se lee en voz alta: lo que contesta el servidor
 * cuando no puede dar el archivo no es su texto, y no se enseña ni se copia.
 */

type Eventos = typeof import('./eventos').eventos
const { montar, jsx, EtapaCuerpo, usePasos, eventos } = await componentes<{
  EtapaCuerpo: unknown
  usePasos: (sessionId: string, avance: Avance | null, working: boolean) => Pasos
  eventos: Eventos
}>(
  `export { EtapaCuerpo, usePasos } from './Etapas'\nexport { eventos } from './eventos'`,
  /^\.\/(Composer|Images|Voz|items)$/
)

const VITE = () => new Response('<!doctype html><title>Hermit</title>', { headers: { 'content-type': 'text/html' } })
/** Lo que no es el archivo: lo que contesta Hermit si no está, un fallo, la página de Vite y nadie que conteste. */
const MALAS: Record<string, () => Response> = {
  'un 404': () => Response.json({ error: 'No existe' }, { status: 404 }),
  'un 500': () => Response.json({ error: 'Fallo interno' }, { status: 500 }),
  'una página en HTML': VITE,
  'sin respuesta': () => {
    throw new TypeError('Failed to fetch')
  }
}
const bien = (texto: string) => () => new Response(texto, { headers: { 'content-type': 'text/markdown' } })

type Archivos = Avance['etapas'][number]['archivos']

/** Una etapa con estos archivos. `servidor` contesta a cada uno; `pedidos`, las veces que se pidió. */
function etapa(t: TestContext, archivos: Archivos, servidor: Record<string, () => Response | Promise<Response>>) {
  const pedidos: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const ruta = new URL(url, 'http://hermit').searchParams.get('ruta')!
    pedidos.push(ruta)
    return servidor[ruta]()
  })
  const e = { nombre: 'Guion', hecha: true, copiar: true, archivos }
  const p = { etapas: [e], recibido: [], state: () => 'hecha', espera: () => false }
  const pantalla = montar(jsx(EtapaCuerpo, { sessionId: 's', p: p as unknown as Pasos, i: 0 }))
  t.after(pantalla.quitar)
  const ver = async () => {
    const { texto, nodos } = await pantalla.ver()
    return { texto, copiar: nodos.some((n) => n.props.className?.startsWith('etapa-copiar')) }
  }
  return { ver, pedidos, poner: (nuevos: Archivos) => (e.archivos = nuevos) }
}

test('el guion que se lee bien se puede copiar', async (t) => {
  const { ver } = etapa(t, [{ ruta: 'guion.md', t: 1 }], { 'guion.md': bien('Hola') })
  const v = await ver()
  assert.equal(v.copiar, true)
  assert.doesNotMatch(v.texto, /No se pudo leer/)
})

for (const [nombre, mala] of Object.entries(MALAS)) {
  test(`${nombre} no es el guion: se dice y no hay nada que copiar`, async (t) => {
    const { ver } = etapa(t, [{ ruta: 'guion.md', t: 1 }], { 'guion.md': mala })
    const v = await ver()
    assert.match(v.texto, /No se pudo leer este texto\./)
    assert.equal(v.copiar, false)
  })

  test(`${nombre} no es un JSON de la etapa`, async (t) => {
    const { ver } = etapa(t, [{ ruta: 'datos.json', t: 1 }], { 'datos.json': mala })
    const { texto } = await ver()
    assert.match(texto, /No se pudo leer este texto\.$/)
  })

  test(`${nombre} no es el prompt de la imagen: no sale su insignia`, async (t) => {
    const { ver } = etapa(t, [{ ruta: 'imagen-prompt.md', t: 1 }], { 'imagen-prompt.md': mala })
    assert.doesNotMatch((await ver()).texto, /Prompt de imagen/)
  })
}

test('tras un error, el archivo rehecho se vuelve a leer', async (t) => {
  const servidor = { 'datos.json': MALAS['un 500'] }
  const { ver, poner } = etapa(t, [{ ruta: 'datos.json', t: 1 }], servidor)
  assert.match((await ver()).texto, /No se pudo leer/)
  servidor['datos.json'] = () => Response.json({ titulo: 'El vagón 4' })
  poner([{ ruta: 'datos.json', t: 2 }])
  const { texto } = await ver()
  assert.match(texto, /El vagón 4/)
  assert.doesNotMatch(texto, /No se pudo leer/)
})

test('la respuesta tardía del archivo anterior no tapa la del actual, ni si es un error', async (t) => {
  for (const tardia of [Response.json({ titulo: 'viejo' }), MALAS['un 500']()]) {
    let soltar = (_: Response) => {}
    const { ver, poner } = etapa(t, [{ ruta: 'viejo.json', t: 1 }], {
      'viejo.json': () => new Promise<Response>((r) => (soltar = r)),
      'nuevo.json': () => Response.json({ titulo: 'nuevo' })
    })
    await ver()
    poner([{ ruta: 'nuevo.json', t: 1 }])
    assert.match((await ver()).texto, /nuevo/)
    soltar(tardia)
    const { texto } = await ver()
    assert.match(texto, /nuevo/)
    assert.doesNotMatch(texto, /viejo|No se pudo leer/)
    t.mock.restoreAll()
  }
})

test('el prompt de la imagen se pide una vez por versión del archivo', async (t) => {
  const servidor = { 'imagen-prompt.md': bien('un gato\n') }
  const { ver, poner, pedidos } = etapa(t, [{ ruta: 'imagen-prompt.md', t: 1 }], servidor)
  assert.match((await ver()).texto, /Prompt de imagenun gato$/)
  // Otra lectura del avance trae los mismos archivos en objetos nuevos.
  poner([{ ruta: 'imagen-prompt.md', t: 1 }])
  await ver()
  assert.equal(pedidos.length, 1)
  servidor['imagen-prompt.md'] = bien('un perro')
  poner([{ ruta: 'imagen-prompt.md', t: 2 }])
  assert.match((await ver()).texto, /un perro$/)
  assert.equal(pedidos.length, 2)
})

test('los pasos son el mismo objeto hasta que cambia algo suyo: un archivo entregado, el avance o si trabaja', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ events: [{ t: 'turn_start', at: 1 }] }))
  const voz = { nombre: 'Voz', listo: 'voz.wav', espera: 'Graba tu voz', hecha: false, archivos: [] }
  const guion = { nombre: 'Guion', listo: 'guion.md', hecha: true, hechaEn: 5, archivos: [] }
  const caso = { avance: { carpeta: '/p', etapas: [guion, voz] } as Avance, trabaja: false }
  let p!: Pasos
  function Prueba() {
    p = usePasos('uno', caso.avance, caso.trabaja)
    return null
  }
  eventos.conexion(true)
  eventos.abrir('uno', () => true)
  const pantalla = montar(jsx(Prueba, {}))
  t.after(pantalla.quitar)
  /** Si al llegar esto los pasos son los de antes. */
  const siguen = async (...events: AgentEvent[]) => {
    const antes = p
    eventos.llegan('uno', { from: eventos.lista('uno')?.length ?? 0, events })
    await pantalla.ver()
    return p === antes
  }
  await pantalla.ver()
  assert.equal(p.state(1), 'espera')
  assert.equal(
    await siguen({ t: 'text', id: 'a', delta: 'Hola' }, { t: 'tool', id: 'h', name: 'Bash', input: {} }),
    true
  )
  // Uno de antes de esa etapa no es para ella.
  assert.equal(await siguen({ t: 'user', text: '"/home/ana/vieja.wav"', at: 3 }), true)
  assert.equal(await siguen({ t: 'user', text: 'Va: "/home/ana/mi voz.wav"', at: 9 }), false)
  assert.equal(p.recibido[1], '/home/ana/mi voz.wav')
  assert.equal(p.state(1), 'recibido')
  assert.equal(await siguen({ t: 'text', id: 'a', delta: ' otra vez' }), true)
  caso.trabaja = true
  assert.equal(await siguen(), false)
  assert.equal(p.state(1), 'en curso')
  caso.avance = { ...caso.avance, etapas: [guion, { ...voz, hecha: true }] }
  assert.equal(await siguen(), false)
  assert.equal(p.current, -1)
})
