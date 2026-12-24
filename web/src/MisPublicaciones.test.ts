import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { componentes, type Nodo } from './react-de-prueba'

/*
 * La foto de «Nueva publicación», montada de verdad: lo que se sube es la foto que se eligió, nunca lo que contesta el
 * servidor cuando no puede dar la de la galería.
 */

const ventana = new EventTarget()
Object.assign(globalThis, {
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  dispatchEvent: ventana.dispatchEvent.bind(ventana)
})

const { montar, jsx, MisPublicaciones } = await componentes<{ MisPublicaciones: unknown }>(
  `export { MisPublicaciones } from './MisPublicaciones'`,
  /^\.\/(Composer|Confirm|FacebookPreview|Redes|avisos)$/
)

const FOTOS = '/api/redes/facebook/fotos'
const ERROR_GALERIA = 'No pude leer esa imagen de la galería'
const VITE = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
const sinRespuesta = () => {
  throw new TypeError('Failed to fetch')
}

/** El formulario abierto, con una foto en la galería (`galeria` la contesta) y la nube simulada (`subida`). */
async function abrir(
  t: TestContext,
  {
    galeria = VITE,
    subida = () => Response.json({ ref: 'f1' })
  }: { galeria?: () => Response | Promise<Response>; subida?: () => Response } = {}
) {
  const subidas: RequestInit[] = []
  const programados: { foto?: string }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/piezas/archivo')) return galeria()
    if (url === '/api/piezas')
      return Response.json({ piezas: [{ tipo: 'imagen', ruta: '/i/a.png', archivo: 'a.png', titulo: 'Foto A', t: 1 }] })
    if (url === '/api/redes') return Response.json([{ id: 'facebook', cuentas: [{ id: 'p1', nombre: 'Página' }] }])
    if (url === FOTOS) {
      subidas.push(init!)
      return subida()
    }
    if (url === '/api/redes/facebook/programar') {
      programados.push(JSON.parse(String(init!.body)))
      // Se queda aquí: lo que sigue (avisar y cerrar) no es lo que se prueba.
      return Response.json({ error: 'alto' }, { status: 400 })
    }
    if (url.startsWith('/api/redes/facebook/huecos')) return Response.json({ paginas: {} })
    return Response.json(url.endsWith('/analisis') ? {} : [])
  })
  const pantalla = montar(jsx(MisPublicaciones, { cards: [], sessions: [] }))
  t.after(pantalla.quitar)
  /** El texto de la pantalla, tras hacer algo con el primer nodo que cumple `cual`. */
  const con = async (cual: (n: Nodo) => boolean | undefined, hacer: (n: Nodo) => void) => {
    // Las piezas se piden con un `setTimeout`.
    await new Promise((r) => setTimeout(r, 5))
    const nodo = (await pantalla.ver()).nodos.find(cual)
    assert.ok(nodo, 'no está en la pantalla')
    hacer(nodo)
    return (await pantalla.ver()).texto
  }
  const pulsar = (cual: (n: Nodo) => boolean | undefined) => con(cual, (n) => n.props.onClick!())
  await pulsar((n) => n.props.title === 'Escribir y programar una publicación a mano')
  await pulsar((n) => n.props.className === 'pagina-elegir')
  return {
    subidas,
    programados,
    delDisco: (f: File) =>
      con(
        (n) => n.props.type === 'file',
        (n) => n.props.onChange!({ target: { files: [f] } })
      ),
    async deLaGaleria() {
      const { nodos } = await pantalla.ver()
      if (!nodos.some((n) => n.props.className === 'publicacion-galeria-item'))
        await pulsar((n) => n.props.title === 'Elegir una imagen de «Mis imágenes»')
      return pulsar((n) => n.props.className === 'publicacion-galeria-item')
    },
    quitar: () => pulsar((n) => n.type === 'button' && n.props.children === 'Quitar'),
    texto: async () => (await pantalla.ver()).texto,
    programar: () => pulsar((n) => n.props.className === 'primary')
  }
}

const mia = new File(['mi foto'], 'mia.webp', { type: 'image/webp' })

for (const [nombre, galeria] of Object.entries({
  'un 404': () => Response.json({ error: 'No existe' }, { status: 404 }),
  'un 500': () => Response.json({ error: 'Fallo interno' }, { status: 500 }),
  'una página en HTML': VITE,
  'sin respuesta': sinRespuesta
}))
  test(`${nombre} al elegir de la galería no es la foto: se dice y queda la de antes`, async (t) => {
    const p = await abrir(t, { galeria })
    await p.delDisco(mia)
    assert.match(await p.deLaGaleria(), new RegExp(ERROR_GALERIA))
    await p.programar()
    assert.equal(p.subidas.length, 1)
    assert.equal(p.subidas[0].body, mia)
  })

test('la foto de la galería se sube con su tipo', async (t) => {
  const p = await abrir(t, { galeria: () => new Response('png', { headers: { 'content-type': 'image/png' } }) })
  assert.doesNotMatch(await p.deLaGaleria(), new RegExp(ERROR_GALERIA))
  await p.programar()
  const { body, ...resto } = p.subidas[0]
  assert.deepEqual(resto, { method: 'POST', headers: { 'content-type': 'image/png' } })
  assert.equal((body as File).name, 'a.png')
  assert.equal(await (body as File).text(), 'png')
})

const png = (texto: string) => new Response(texto, { headers: { 'content-type': 'image/png' } })

test('gana lo último que se eligió, aunque la foto de la galería llegue después', async (t) => {
  for (const tardia of [() => png('tarde'), () => Response.json({ error: 'No existe' }, { status: 404 })])
    for (const luego of ['otra de la galería', 'una del disco', 'ninguna']) {
      const esperan: ((r: Response) => void)[] = []
      const p = await abrir(t, { galeria: () => new Promise((r) => esperan.push(r)) })
      await p.delDisco(new File(['antes'], 'antes.png', { type: 'image/png' }))
      await p.deLaGaleria()
      if (luego === 'una del disco') await p.delDisco(mia)
      else if (luego === 'ninguna') await p.quitar()
      else {
        await p.deLaGaleria()
        esperan[1](png('segunda'))
        await p.texto()
      }
      esperan[0](tardia())
      assert.doesNotMatch(await p.texto(), new RegExp(ERROR_GALERIA), luego)
      if (luego === 'ninguna') {
        // Sin foto hace falta otra cosa que publicar, y no la hay: el botón sigue apagado.
        assert.doesNotMatch(await p.texto(), /Quitar/)
      } else {
        await p.programar()
        assert.equal(await (p.subidas[0].body as File).text(), luego === 'una del disco' ? 'mi foto' : 'segunda')
      }
      t.mock.restoreAll()
    }
})

test('elegir una foto que sirve quita el aviso de la galería, no el error de programar', async (t) => {
  const respuestas = [new Response(null, { status: 404 }), png('a'), new Response(null, { status: 404 })]
  const p = await abrir(t, { galeria: () => respuestas.shift()! })
  assert.match(await p.deLaGaleria(), new RegExp(ERROR_GALERIA))
  assert.doesNotMatch(await p.deLaGaleria(), new RegExp(ERROR_GALERIA))
  assert.match(await p.deLaGaleria(), new RegExp(ERROR_GALERIA))
  assert.doesNotMatch(await p.delDisco(mia), new RegExp(ERROR_GALERIA))
  assert.match(await p.programar(), /alto/)
  assert.match(await p.delDisco(mia), /alto/)
})

test('la foto del disco se sube tal cual, y sin tipo va como JPEG', async (t) => {
  for (const [foto, tipo] of [
    [mia, 'image/webp'],
    [new File(['x'], 'rara'), 'image/jpeg']
  ] as const) {
    const p = await abrir(t)
    await p.delDisco(foto)
    await p.programar()
    assert.deepEqual(p.subidas, [{ method: 'POST', headers: { 'content-type': tipo }, body: foto }])
    assert.equal(p.subidas[0].body, foto)
    assert.equal(p.programados[0].foto, 'f1')
    t.mock.restoreAll()
  }
})

test('si la foto no se sube, se dice por qué y no se programa nada', async (t) => {
  for (const [subida, dice] of [
    [() => Response.json({ error: 'La nube no contesta' }, { status: 502 }), /La nube no contesta/],
    [() => new Response(null, { status: 404 }), /No pude subir la imagen/],
    [VITE, /No pude subir la imagen/],
    [sinRespuesta, /Failed to fetch/]
  ] as const) {
    const p = await abrir(t, { subida })
    await p.delDisco(mia)
    assert.match(await p.programar(), dice)
    assert.deepEqual(p.programados, [])
    t.mock.restoreAll()
  }
})
