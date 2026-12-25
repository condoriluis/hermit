import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { files, listos } from '../../server/carpetas.ts'
import { etapasEnPantalla } from '../../server/cards.ts'
import { readCards } from '../../server/skills.ts'
import type { Archivo, Avance, Card } from '../../shared/types'
import { componentes, type Nodo } from './react-de-prueba'

/*
 * La caja de la entrega de una pieza que no es video (`EntregaPieza.tsx`), montada de verdad: qué enseña de cada tipo, y
 * de dónde saca un artículo su dirección pública.
 */

// Lo que el estudio pide al navegador al montarse.
Object.assign(globalThis, {
  window: globalThis,
  addEventListener() {},
  removeEventListener() {},
  location: { hash: '', search: '', pathname: '/', port: '4848', origin: 'http://localhost:4848' },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
})

const { montar, jsx, EntregaPieza, Estudio, textos, ponerIdioma } = await componentes<{
  EntregaPieza: unknown
  Estudio: unknown
  textos: typeof import('./textos/index.ts').textos
  ponerIdioma: typeof import('../../shared/idioma').ponerIdioma
}>(
  `export { EntregaPieza } from './EntregaPieza'
   export { Estudio } from './Estudio'
   export { textos } from './textos/index.ts'
   export { ponerIdioma } from '../../shared/idioma'`,
  /^\.\/Editor$/
)

const VISTA = 'vista-previa.html'
const sinArchivo = () => Response.json({ error: 'No existe' }, { status: 404 })
const enDisco = (url: unknown) => () => Response.json({ id: 7, estado: 'PUBLISHED', url })

/**
 * La caja de una card que hace `produce`, con su Entrega hecha si trae algo. `poner` cambia lo que recibe, y
 * `registro.contesta`, su `publicado.json`.
 * `ver` da `undefined` si no hay caja.
 */
function caja(t: TestContext, produce: string, rutas: string[], contesta: () => Response | Promise<Response>) {
  const registro = { contesta, pedidos: 0 }
  // Como el navegador: el servidor manda los archivos con `immutable`, y una dirección ya leída no se vuelve a pedir.
  const guardados = new Map<string, Response>()
  let ahora = 1000
  t.mock.method(Date, 'now', () => ++ahora)
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(new URL(url, 'http://hermit').searchParams.get('ruta'), 'publicado.json')
    registro.pedidos++
    const res = guardados.get(url) ?? (await registro.contesta())
    if (res.ok) guardados.set(url, res.clone())
    return res
  })
  const archivos = (nuevas: string[], sello = 1): Archivo[] => nuevas.map((ruta) => ({ ruta, t: sello }))
  const props = {
    session: { id: 's', running: false },
    card: { produce },
    carpeta: '/c',
    archivos: archivos(rutas),
    entregada: !!rutas.length
  }
  const pantalla = montar(jsx(EntregaPieza, props))
  t.after(pantalla.quitar)
  return {
    registro,
    poner(nuevas: string[], sello: number, entregada = !!nuevas.length) {
      props.archivos = archivos(nuevas, sello)
      props.entregada = entregada
    },
    trabaja: (running: boolean) => (props.session = { ...props.session, running }),
    async ver() {
      const { texto, nodos } = await pantalla.ver()
      if (!nodos.length) return undefined
      const de = (tipo: string) => nodos.filter((n) => n.type === tipo)
      const enlace = (n: Nodo) => ({ href: n.props.href, baja: n.props.download, clase: n.props.className?.trim() })
      return {
        texto,
        enlaces: de('a').map(enlace),
        botones: de('button').map((n) => [n.props.children].flat().filter((x) => typeof x === 'string')[0])
      }
    }
  }
}
const vivo = (href: string) => ({ href, baja: undefined, clase: 'final-boton principal' })

const TEXTO_ARTICULO =
  'Artículo listoVer en producción ↗Ver en la carpeta¿Algún cambio?Reescribe el artículoCambia el tonoMejora el SEOHaz otra versión'

test('un artículo publicado enseña su enlace, su carpeta y sus cambios, sin nada que bajar', async (t) => {
  const v = await caja(t, 'articulo', [VISTA], enDisco('https://blog.test/blog/uno')).ver()
  assert.deepEqual(v?.enlaces, [vivo('https://blog.test/blog/uno')])
  assert.equal(v?.texto, TEXTO_ARTICULO)
  assert.deepEqual(v?.botones, [
    'Ver en la carpeta',
    'Reescribe el artículo',
    'Cambia el tono',
    'Mejora el SEO',
    'Haz otra versión'
  ])
})

test('sin publicar no hay caja, y sale al publicarlo, sin recargar', async (t) => {
  const c = caja(t, 'articulo', [], sinArchivo)
  assert.equal(await c.ver(), undefined)
  c.registro.contesta = enDisco('https://blog.test/blog/uno')
  c.poner([VISTA], 1)
  assert.deepEqual((await c.ver())?.enlaces, [vivo('https://blog.test/blog/uno')])
})

test('publicado otra vez en otra dirección, el enlace es el nuevo', async (t) => {
  const c = caja(t, 'articulo', [VISTA], enDisco('https://blog.test/blog/uno'))
  await c.ver()
  c.registro.contesta = enDisco('https://blog.test/blog/dos')
  c.poner([VISTA], 2)
  assert.deepEqual((await c.ver())?.enlaces, [vivo('https://blog.test/blog/dos')])
  // Y si el agente solo corrige `publicado.json`, al acabar su turno.
  c.registro.contesta = enDisco('https://blog.test/blog/tres')
  c.trabaja(true)
  await c.ver()
  c.trabaja(false)
  assert.deepEqual((await c.ver())?.enlaces, [vivo('https://blog.test/blog/tres')])
  // Sin la dirección, tampoco se queda la de antes.
  c.registro.contesta = enDisco(undefined)
  c.poner([VISTA], 3)
  assert.deepEqual((await c.ver())?.enlaces, [])
  // Sin `publicado.json`, la Entrega ya no está hecha: no hay caja.
  c.registro.contesta = sinArchivo
  c.poner([VISTA], 3, false)
  assert.equal(await c.ver(), undefined)
})

test('lo que contesta tarde no pisa la dirección nueva', async (t) => {
  let llega!: (r: Response) => void
  const c = caja(t, 'articulo', [VISTA], () => new Promise((r) => (llega = r)))
  await c.ver()
  c.registro.contesta = enDisco('https://blog.test/blog/dos')
  c.poner([VISTA], 2)
  await c.ver()
  llega(enDisco('https://blog.test/blog/uno')())
  assert.deepEqual((await c.ver())?.enlaces, [vivo('https://blog.test/blog/dos')])
})

test('publicado.json se lee una vez mientras no cambie nada', async (t) => {
  const c = caja(t, 'articulo', [VISTA], enDisco('https://blog.test/blog/uno'))
  await c.ver()
  // La lista es otra, pero dice lo mismo: el estudio la arma cada vez que se dibuja.
  c.poner([VISTA], 1)
  await c.ver()
  assert.equal(c.registro.pedidos, 1)
})

test('solo se enlaza una dirección http o https', async (t) => {
  for (const url of ['http://blog.test/a', 'HTTPS://blog.test/a'])
    assert.deepEqual((await caja(t, 'articulo', [VISTA], enDisco(url)).ver())?.enlaces, [vivo(url)], url)
  for (const url of [
    'javascript:alert(1)',
    'file:///etc/passwd',
    'data:text/html,hola',
    'httpx://blog.test',
    '/blog/uno',
    '',
    undefined,
    null,
    7,
    ['https://blog.test/a']
  ]) {
    const v = await caja(t, 'articulo', [VISTA], enDisco(url)).ver()
    assert.deepEqual(v?.enlaces, [], String(url))
    assert.equal(v?.texto, TEXTO_ARTICULO.replace('Ver en producción ↗', ''))
  }
})

test('en inglés, el artículo dice lo mismo', async (t) => {
  t.after(() => ponerIdioma('es-419'))
  ponerIdioma('en')
  const v = await caja(t, 'articulo', [VISTA], enDisco('https://blog.test/blog/uno')).ver()
  assert.equal(
    v?.texto,
    'Article readyView live ↗Show in folderAny changes?Rewrite the articleChange the toneImprove the SEOMake another version'
  )
})

/** Lo que enseñan las otras tres, que no leen `publicado.json`: con algo que bajar, su caja; sin nada, ninguna. */
const baja = (ruta: string, clase = 'final-boton') => {
  const nombre = ruta.slice(ruta.lastIndexOf('/') + 1)
  return {
    href: `/api/sessions/s/archivo?ruta=${encodeURIComponent(ruta)}&t=1&descarga=${encodeURIComponent(nombre)}`,
    baja: nombre,
    clase
  }
}
const PRINCIPAL = 'final-boton principal'

test('la presentación baja su PowerPoint, el principal, y su PDF', async (t) => {
  const c = caja(t, 'presentacion', ['a.pdf', 'z.pptx', 'exportado.json'], sinArchivo)
  const v = await c.ver()
  assert.deepEqual(v?.enlaces, [baja('z.pptx', PRINCIPAL), baja('a.pdf')])
  assert.equal(
    v?.texto,
    'Presentación listaDescargar PowerPointDescargar PDFVer en la carpeta¿Algún cambio?Hazla más cortaMás visualCambia el estiloHaz otra versión'
  )
  assert.equal(c.registro.pedidos, 0)
})

test('las imágenes se bajan todas, y la primera es la principal', async (t) => {
  const c = caja(t, 'imagen', ['img/b.PNG', 'img/a.webp'], sinArchivo)
  const v = await c.ver()
  assert.deepEqual(v?.enlaces, [baja('img/a.webp', PRINCIPAL), baja('img/b.PNG')])
  assert.equal(
    v?.texto,
    'Imágenes listasDescargar imagenDescargar imagenVer en la carpeta¿Algún cambio?Genera otraCambia el estiloHaz otra versión'
  )
  assert.equal(c.registro.pedidos, 0)
})

test('la publicación baja su imagen', async (t) => {
  const c = caja(t, 'publicacion', ['imagen.jpg', 'publicado.json'], sinArchivo)
  const v = await c.ver()
  assert.deepEqual(v?.enlaces, [baja('imagen.jpg', PRINCIPAL)])
  assert.equal(
    v?.texto,
    'Publicación listaDescargar imagenVer en la carpeta¿Algún cambio?Reescribe el textoCambia la imagenCambia el tonoHaz otra versión'
  )
  assert.equal(c.registro.pedidos, 0)
})

test('la presentación y la imagen, sin nada que bajar, no tienen caja', async (t) => {
  for (const produce of ['presentacion', 'imagen'])
    for (const rutas of [[], [VISTA]])
      assert.equal(await caja(t, produce, rutas, sinArchivo).ver(), undefined, `${produce} ${rutas}`)
})

/*
 * El estudio entero de una publicación, con las etapas de su card de verdad (`cards.json`) y los archivos que deja su
 * skill en una carpeta: lo mismo que contesta el servidor en `/etapas`.
 */
const APP = join(import.meta.dirname, '..', '..')
const FACEBOOK = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'facebook-posts') as Card

function publicacion(t: TestContext, rutas: string[]) {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-entrega-'))
  t.after(() => rmSync(carpeta, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const escribir = (nuevas: string[]) => {
    for (const ruta of nuevas) writeFileSync(join(carpeta, ruta), 'algo')
  }
  escribir(rutas)
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (!url.endsWith('/etapas')) return new Response('algo', { headers: { 'content-type': 'text/plain' } })
    const etapas = etapasEnPantalla(FACEBOOK).map((e) => ({
      ...e,
      hecha: listos(carpeta, e.listo).length > 0,
      archivos: files(carpeta, e.muestra ?? '')
    }))
    return Response.json({ carpeta, etapas } satisfies Partial<Avance>)
  })
  /** El estudio recién abierto. `imagenes`: las que enseña la fase que se ve. */
  const ver = async (session: object = {}) => {
    const pantalla = montar(
      jsx(Estudio, {
        session: { id: 's', running: false, ...session },
        card: FACEBOOK,
        head: () => null,
        chat: () => null
      })
    )
    const { nodos } = await pantalla.ver()
    pantalla.quitar()
    const cajas = nodos.filter((n) => n.props.className === 'final')
    const dentro = nodos.filter((n) => cajas.some((c) => n.sitio.startsWith(`${c.sitio}/`)))
    return {
      cajas: cajas.length,
      baja: dentro.filter((n) => n.type === 'a').map((n) => n.props.download),
      botones: dentro
        .filter((n) => n.type === 'button')
        .map((n) => ({
          texto: [n.props.children].flat().filter((x) => typeof x === 'string')[0],
          apagado: !!n.props.disabled
        })),
      imagenes: nodos.filter((n) => n.type === 'img').map((n) => n.props.alt)
    }
  }
  return { escribir, ver }
}
const BOTONES = ['Ver en la carpeta', 'Reescribe el texto', 'Cambia la imagen', 'Cambia el tono', 'Haz otra versión']
const encendidos = BOTONES.map((texto) => ({ texto, apagado: false }))
const ESCRITA = ['encargo.md', 'publicacion.md', 'publicacion.json']

test('una publicación con imagen, terminada: su caja la baja, y la imagen se ve una vez', async (t) => {
  const p = publicacion(t, [...ESCRITA, 'portada.png', 'imagen-prompt.md', 'lista.json'])
  assert.deepEqual(await p.ver(), {
    cajas: 1,
    baja: ['portada.png'],
    botones: encendidos,
    imagenes: ['portada.png']
  })
})

test('una publicación de solo texto, terminada: su carpeta y sus cambios, sin nada que bajar', async (t) => {
  const p = publicacion(t, [...ESCRITA, 'lista.json'])
  assert.deepEqual(await p.ver(), { cajas: 1, baja: [], botones: encendidos, imagenes: [] })
})

test('una publicación a medias no dice que está lista, y con un cambio pedido la caja se queda', async (t) => {
  const p = publicacion(t, ESCRITA)
  assert.equal((await p.ver()).cajas, 0, 'solo el texto')
  p.escribir(['portada.png'])
  assert.equal((await p.ver()).cajas, 0, 'con su imagen, sin dejarla lista')
  p.escribir(['lista.json'])
  assert.equal((await p.ver()).cajas, 1)
  // El agente rehace el texto: `lista.json` sigue ahí.
  p.escribir(['publicacion.md'])
  const cambiando = await p.ver({ running: true })
  assert.equal(cambiando.cajas, 1)
  assert.deepEqual(
    cambiando.botones.map((b) => b.apagado),
    [false, true, true, true, true]
  )
})

test('ningún cambio de un clic pide programar la publicación: queda como borrador', (t) => {
  t.after(() => ponerIdioma('es-419'))
  for (const idioma of ['es-419', 'en'] as const) {
    ponerIdioma(idioma)
    const { entrega } = textos('composer')
    for (const [tipo, { cierre, cambios }] of Object.entries(entrega))
      for (const pide of [cierre, ...Object.values(cambios).map((c) => c.pide)])
        assert.doesNotMatch(pide, /programar\.mjs/, `${idioma} ${tipo}`)
    assert.match(entrega.publicacion.cierre, /lista\.mjs/, idioma)
  }
})
