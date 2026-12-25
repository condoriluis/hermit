import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { Idioma } from '../../shared/idioma'
import type { BorradorYoutube, CatalogoYoutube, VideoParaYoutube } from '../../shared/youtube'
import { componentes, type Nodo } from './react-de-prueba'

/*
 * La revisión de YouTube, montada de verdad. Una fila que no se vuelve a dibujar conserva sus manejadores de antes, y
 * aquí se pulsan esos: lo que se publica en el canal tiene que ser lo que se ve, aunque la fila lleve rato sin dibujarse.
 */

// La ventana del navegador, para `Escape` y los avisos de senales.ts.
const ventana = new EventTarget()
Object.assign(globalThis, {
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  dispatchEvent: ventana.dispatchEvent.bind(ventana)
})
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null } })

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
  const { montar, jsx, RevisionYoutube, ponerIdioma } = await componentes<{
    RevisionYoutube: unknown
    ponerIdioma(i: Idioma): void
  }>(
    `export { RevisionYoutube } from './YoutubeProgramar'
    export { ponerIdioma } from '../../shared/idioma'`,
    /^\.\/Confirm$/
  )
  let dibujadas: string[] = []
  const pantalla = montar(jsx(RevisionYoutube, { cerrar() {} }), (nombre, clave) => {
    if (nombre === 'FilaYoutube') dibujadas.push(clave!)
  })
  t.after(() => pantalla.quitar())
  const buscar = async (que: string, cumple: (n: Nodo) => boolean) => {
    const nodo = (await pantalla.ver()).nodos.find(cumple)
    assert.ok(nodo, `está ${que}`)
    return nodo
  }
  const campo = (nombre: string) => buscar(nombre, (n) => n.props['aria-label'] === nombre)
  const enFila = (i: number, que: string, cumple: (n: Nodo) => boolean) =>
    buscar(`${que} del video ${i}`, (n) => n.sitio.includes(`/h${i}/`) && cumple(n))
  // La etiqueta «Título y miniatura revisados» lleva dentro la casilla.
  const revisado = async (i: number) => {
    const etiqueta = await enFila(i, 'revisado', (n) => String(n.props.className).startsWith('youtube-revisado'))
    return (etiqueta.props.children as Nodo[])[0]
  }
  await pantalla.ver()
  return {
    servidor,
    ver: pantalla.ver,
    ponerIdioma,
    campo,
    enFila,
    revisado,
    /** Las filas que dibuja `hacer`, con repetición. */
    async dibuja(hacer: () => unknown) {
      await pantalla.ver()
      dibujadas = []
      await hacer()
      await pantalla.ver()
      return dibujadas
    },
    leerCatalogo: () => {
      for (const f of relojes) f()
    },
    async programar() {
      const boton = await buscar('Programar', (n) => n.type === 'button' && /^Programar/.test(String(n.props.children)))
      assert.equal(boton.props.disabled, false, 'se puede programar')
      boton.props.onClick?.()
      await pantalla.ver()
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

test('al cambiar de idioma se vuelve a pedir lo que falló y no se pierde lo escrito', async (t) => {
  const p = await abrir(t, 3)
  escribir(await p.campo('Título de Video 0'), 'Lo que estoy escribiendo')
  marcar(await p.campo('Seleccionar Video 1'), false)
  assert.match((await p.ver()).texto, /0 de 1 seleccionados listos/)

  // El servidor ya contesta en inglés, y con una subida que falló.
  const { videos } = p.servidor
  p.servidor.videos = videos.map((v, i) =>
    i === 1 ? { ...v, subida: { estado: 'error', enviados: 0, total: 1, error: 'YouTube responded 500.' } } : v
  )
  p.ponerIdioma('en')
  const { texto } = await p.ver()
  assert.match(texto, /Review and schedule YouTube/)
  assert.match(texto, /Failed · You can retry/)
  assert.match(texto, /YouTube responded 500\./)
  assert.match(texto, /0 of 1 selected ready/)
  assert.equal((await p.campo('Title of Video 0')).props.value, 'Lo que estoy escribiendo')
  p.ponerIdioma('es-419')
  assert.match((await p.ver()).texto, /Falló · Puedes reintentar/)
})
