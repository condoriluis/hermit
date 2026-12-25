/**
 * Lo que contesta cada ruta de las galerías (`piezasApi`): su estado y su cuerpo, a quién le toca cada dirección, lo que
 * se niega y lo que queda fuera de las carpetas de las cards. La lista rápida y sus pausas están en
 * `lista-piezas.test.ts`; lo apartado y los nombres, en `papelera-imagenes.test.ts`; los cuerpos, en
 * `esquemas-editor.test.ts`.
 *
 * Nada llega a la papelera del sistema, a FFmpeg ni a `data/musica/`: `aLaPapelera` y `video-de-imagen.ts` van simulados.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { registerHooks } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { after, beforeEach, test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import type { Card, PiezasDeTodos, SessionMeta, VideoHecho } from '../shared/types.ts'
import type { Sessions } from './sessions.ts'

/** Lo simulado, y con qué se llamó. Cada test cambia lo suyo. */
const deMentira = {
  papelera: [] as string[][],
  /** Lo que la papelera no se deja llevar. */
  enUso: [] as string[],
  pedidos: [] as unknown[],
  falla: false,
  sonido: '' as string | undefined,
  aLaPapelera: async (rutas: string[]) => {
    deMentira.papelera.push(rutas)
    const quedan = rutas.filter((r) => deMentira.enUso.includes(r))
    for (const r of rutas) if (!quedan.includes(r)) rmSync(r, { recursive: true, force: true })
    return quedan
  },
  anotar: (...pedido: unknown[]) => {
    deMentira.pedidos.push(pedido)
    if (deMentira.falla) throw new Error('no se pudo')
    return deMentira.sonido
  }
}
;(globalThis as Record<string, unknown>).__hermitPiezasPrueba = deMentira

const SIMULADOS: Record<string, string> = {
  './disco.ts': 'export const aLaPapelera = (r) => m.aLaPapelera(r)',
  './video-de-imagen.ts': [
    'export const pistasDeBiblioteca = async () => [{ nombre: "a.mp3", titulo: "A", categoria: "General" }]',
    'export const CARPETA_MUSICA = "/la/musica"',
    'export const previaPista = async (...a) => m.anotar("previaPista", ...a)',
    'export const previaMusica = async (...a) => m.anotar("previaMusica", ...a)',
    'export const archivoDePista = (...a) => m.anotar("archivoDePista", ...a)',
    'export const subirPista = async (req, nombre) => { req.resume(); return m.anotar("subirPista", nombre) }',
    'export const ponerCategoria = (...a) => !!m.anotar("ponerCategoria", ...a)',
    'export const imagenAVideo = async (...a) => m.anotar("imagenAVideo", ...a)'
  ].join('\n')
}
registerHooks({
  resolve(specifier, context, next) {
    const simulado = SIMULADOS[specifier]
    if (!simulado || !/\/(etapas|piezas)\.ts$/.test(context.parentURL ?? '')) return next(specifier, context)
    const codigo = `export * from ${JSON.stringify(new URL(specifier, import.meta.url).href)}\nconst m = globalThis.__hermitPiezasPrueba\n${simulado}`
    return { url: `data:text/javascript,${encodeURIComponent(codigo)}`, shortCircuit: true }
  }
})
const { enPiezas, imagenPieza, piezasApi, trabajaEnPieza } = await import('./piezas.ts')
const { responderError } = await import('./http.ts')

const raiz = mkdtempSync(join(tmpdir(), 'hermit-piezas-rutas-'))
const limpiar = () => rm(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })

const VIDEO = [{ nombre: 'Video', listo: 'out/*.mp4', muestra: 'out/*.mp4' }]
const card = (id: string, produce?: Card['produce'], mas: Partial<Card> = {}) =>
  ({ id, title: id, produce, cwd: join(raiz, id), ...mas }) as Card
const videos = card('videos', 'video', { etapas: VIDEO })
const fotos = card('fotos', 'imagen', { videosExtra: join(raiz, 'extra') })
const articulos = card('articulos', 'articulo')
const presentaciones = card('presentaciones', 'presentacion')
const publicaciones = card('publicaciones', 'publicacion')
const herramienta = card('herramienta')
const CARDS = [videos, fotos, articulos, presentaciones, publicaciones, herramienta]

/** Escribe un archivo con su fecha (segundos desde 2026) y devuelve su ruta. */
function escribir(ruta: string, texto = ruta, t = 0) {
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, texto)
  const cuando = new Date(Date.UTC(2026, 0, 1) + t * 1000)
  utimesSync(ruta, cuando, cuando)
  return ruta
}

const VIDEO_UNO = join(videos.cwd, 'uno', 'out', 'uno.mp4')
const FOTO = join(fotos.cwd, 'lote', 'gato.png')
const EXTRA = join(raiz, 'extra', 'perro', 'perro-video.mp4')

let hilos: SessionMeta[] = []
let cards = CARDS
let estados: Record<string, { estado: string }[]> = {}
let marcados: VideoHecho[][] = []
/** Dónde escribe Hermit sin agente. */
let escribiendo: string[] = []
/** Lo que pasa mientras se miran las marcas de las redes. */
let marcar = () => {}
/** Las miniaturas: el archivo pequeño que dan, o nada para que fallen. */
let pequeno: string | undefined

const sessions = { list: () => hilos } as unknown as Sessions
const hilo = (mas: Partial<SessionMeta>) =>
  ({ id: 'h', cardId: 'videos', cwd: videos.cwd, carpeta: 'uno', title: 'Hilo', createdAt: 1, ...mas }) as SessionMeta
const achicar = async () => {
  if (!pequeno) throw new Error('no hay miniatura')
  return pequeno
}

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x')
  try {
    const atendida = await piezasApi(
      req,
      res,
      url,
      sessions,
      cards,
      async (lista) => {
        marcados.push(lista)
        marcar()
        return { publicaciones: estados } as never
      },
      achicar,
      achicar,
      achicar,
      undefined,
      () => escribiendo
    )
    if (!atendida) {
      res.writeHead(418)
      res.end('{}')
    }
  } catch (error) {
    responderError(res, error)
  }
})
await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
after(async () => {
  await new Promise((ok) => servidor.close(ok).closeAllConnections())
  await limpiar()
})

beforeEach(async () => {
  await limpiar()
  escribir(VIDEO_UNO, 'video uno', 10)
  escribir(FOTO, 'una foto', 20)
  escribir(EXTRA, 'video de un perro', 30)
  hilos = []
  cards = CARDS
  estados = {}
  marcados = []
  escribiendo = []
  marcar = () => {}
  pequeno = undefined
  Object.assign(deMentira, { papelera: [], enUso: [], pedidos: [], falla: false, sonido: undefined })
})

/** Lo que contesta una ruta: su estado, su cuerpo y sus cabeceras. */
async function pedir(ruta: string, cuerpo?: unknown, method = cuerpo === undefined ? 'GET' : 'POST') {
  const r = await fetch(base + ruta, {
    method,
    signal: AbortSignal.timeout(20_000),
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
  })
  const texto = await r.text()
  let datos: any
  try {
    datos = JSON.parse(texto)
  } catch {}
  return { estado: r.status, texto, datos, cabeceras: r.headers }
}
const estadoYCuerpo = async (...pedido: Parameters<typeof pedir>) => {
  const { estado, datos } = await pedir(...pedido)
  return [estado, datos]
}
/** El error que contestan las galerías: su frase, su clave y los datos de la frase. */
const dice = (clave: string, error: string, ...datos: number[] | string[]) => ({
  error,
  clave: `galerias.${clave}`,
  ...(datos.length ? { datos } : {})
})
const archivo = (ruta: string, mas = '') => `/api/piezas/archivo?ruta=${encodeURIComponent(ruta)}${mas}`

test('cada ruta contesta solo a su dirección y a su método', async () => {
  const NADIE = 418
  for (const [metodo, ruta] of [
    ['POST', '/api/piezas'],
    ['GET', '/api/piezas/'],
    ['POST', '/api/piezas/archivo'],
    ['GET', '/api/piezas/borrar'],
    ['GET', '/api/piezas/deshacer'],
    ['GET', '/api/piezas/soltar'],
    ['GET', '/api/piezas/nombre'],
    ['GET', '/api/piezas/video'],
    ['POST', '/api/piezas/musica'],
    ['POST', '/api/piezas/adjuntar'],
    ['POST', '/api/musica'],
    ['POST', '/api/musica/previa'],
    ['POST', '/api/musica/sonido'],
    ['GET', '/api/musica/subir'],
    ['GET', '/api/musica/categoria'],
    ['POST', '/api/cards/videos/videos'],
    ['GET', '/api/cards/videos/videos/otra'],
    ['GET', '/api/cards/con%20espacio/videos']
  ])
    assert.equal((await pedir(ruta, metodo === 'POST' ? {} : undefined)).estado, NADIE, `${metodo} ${ruta}`)
  assert.deepEqual(deMentira.pedidos, [])
})

test('la lista: las piezas de cada tipo, enteras y de la más nueva a la más vieja, con las marcas de los videos', async () => {
  const deArticulo = join(articulos.cwd, 'nota')
  escribir(join(deArticulo, 'articulo.md'), '# x', 40)
  escribir(join(deArticulo, 'articulo.json'), '{"title":" La nota "}', 41)
  escribir(join(deArticulo, 'portada.png'), 'p', 42)
  escribir(join(deArticulo, 'publicado.json'), '{"status":"DRAFT","url":"https://x.test/n"}', 43)
  const deCharla = join(presentaciones.cwd, 'charla')
  escribir(join(deCharla, 'diapositivas.md'), '# x', 50)
  escribir(join(deCharla, 'presentacion.json'), '{"titulo":"La charla"}', 51)
  escribir(join(deCharla, 'presentacion.pptx'), 'x', 52)
  escribir(join(deCharla, 'presentacion.pdf'), 'x', 53)
  const dePost = join(publicaciones.cwd, 'post')
  escribir(join(dePost, 'publicacion.md'), 'x', 60)
  escribir(
    join(dePost, 'publicacion.json'),
    '{"texto":" Hola ","ref":"r1","pagina":"p1","cuando":"2026-02-01T00:00:00Z"}',
    61
  )
  escribir(join(publicaciones.cwd, 'borrador', 'publicacion.json'), '{"texto":"sin programar"}', 70)
  escribir(join(fotos.cwd, 'lote', 'lista.json'), '{"imagenes":[{"archivo":"gato.png","prompt":"un gato"}]}')
  escribir(join(fotos.cwd, 'lote', '_a-medias.png'))
  escribir(join(videos.cwd, 'uno', 'portada', 'uno.png'))
  escribir(join(videos.cwd, 'uno', 'portada.png'))
  escribir(join(herramienta.cwd, 'x', 'foto.png'))
  hilos = [
    hilo({}),
    hilo({ id: 'despues', title: 'Llegó después', createdAt: 9 }),
    hilo({
      id: 'p',
      cardId: 'publicaciones',
      cwd: publicaciones.cwd,
      carpeta: undefined,
      lote: { carpeta: 'post' } as never
    })
  ]
  const t = (s: number) => Date.UTC(2026, 0, 1) + s * 1000
  const { estado, datos } = await pedir('/api/piezas')
  assert.equal(estado, 200)
  const { piezas, redes } = datos as PiezasDeTodos
  assert.deepEqual(piezas, [
    {
      titulo: 'Hilo',
      texto: 'Hola',
      archivo: 'publicacion.md',
      ruta: dePost,
      t: t(60),
      sessionId: 'p',
      cardId: 'publicaciones',
      ref: 'r1',
      pagina: 'p1',
      cuando: Date.UTC(2026, 1, 1),
      tipo: 'publicacion'
    },
    {
      titulo: 'La charla',
      archivo: 'diapositivas.md',
      ruta: deCharla,
      t: t(52),
      cardId: 'presentaciones',
      pptx: join(deCharla, 'presentacion.pptx'),
      pdf: join(deCharla, 'presentacion.pdf'),
      tipo: 'presentacion'
    },
    {
      titulo: 'La nota',
      archivo: 'articulo.md',
      ruta: deArticulo,
      t: t(40),
      cardId: 'articulos',
      portada: join(deArticulo, 'portada.png'),
      publicado: { estado: 'DRAFT', url: 'https://x.test/n' },
      tipo: 'articulo'
    },
    {
      src: `/api/piezas/archivo?ruta=${encodeURIComponent(EXTRA)}&t=${t(30)}`,
      titulo: 'perro',
      archivo: 'perro/perro-video.mp4',
      ruta: EXTRA,
      t: t(30),
      cardId: 'fotos',
      preview: true,
      tipo: 'video'
    },
    {
      titulo: 'gato',
      archivo: 'gato.png',
      ruta: FOTO,
      t: t(20),
      cardId: 'fotos',
      prompt: 'un gato',
      tipo: 'imagen'
    },
    {
      src: `/api/piezas/archivo?ruta=${encodeURIComponent(VIDEO_UNO)}&t=${t(10)}`,
      titulo: 'Hilo',
      archivo: 'out/uno.mp4',
      ruta: VIDEO_UNO,
      t: t(10),
      sessionId: 'h',
      cardId: 'videos',
      portada: join(videos.cwd, 'uno', 'portada', 'uno.png'),
      recortable: false,
      tipo: 'video'
    }
  ])
  assert.deepEqual(redes, { publicaciones: {} })
  assert.deepEqual(
    marcados.map((l) => l.map((v) => v.ruta)),
    [[EXTRA, VIDEO_UNO]],
    'las redes ven los videos una vez, y nada más'
  )
})

test('una pieza de dos cards que miran la misma carpeta sale una vez, con la primera', async () => {
  cards = [videos, { ...videos, id: 'copia' }]
  const { piezas } = (await pedir('/api/piezas')).datos as PiezasDeTodos
  assert.deepEqual(
    piezas.map((p) => [p.ruta, p.cardId]),
    [[VIDEO_UNO, 'videos']]
  )
})

test('el archivo de una pieza se sirve, y nada de fuera de las carpetas de las cards que producen', async () => {
  const bien = await pedir(archivo(VIDEO_UNO))
  assert.deepEqual([bien.estado, bien.texto], [200, 'video uno'])
  assert.equal(bien.cabeceras.get('content-type'), 'video/mp4')
  assert.equal(bien.cabeceras.get('cache-control'), 'no-cache')
  assert.equal((await pedir(archivo(EXTRA))).texto, 'video de un perro', 'lo de `videosExtra` también')
  assert.equal((await pedir(archivo(join(videos.cwd, 'uno', 'no-esta.mp4')))).estado, 404)

  const FUERA = [403, dice('fueraDePiezas', 'Fuera de las carpetas de tus piezas')]
  for (const ruta of [
    escribir(join(raiz, 'suelto.png')),
    escribir(join(videos.cwd, 'suelto.png')),
    escribir(join(videos.cwd, '.oculta', 'x.png')),
    escribir(join(videos.cwd, 'node_modules', 'x.png')),
    escribir(join(herramienta.cwd, 'x', 'foto.png')),
    join(videos.cwd, 'uno'),
    `${join(videos.cwd, 'uno')}/../../suelto.png`,
    ''
  ])
    assert.deepEqual(await estadoYCuerpo(archivo(ruta)), FUERA, ruta)
  assert.deepEqual(await estadoYCuerpo('/api/piezas/archivo'), FUERA, 'sin ruta')
  assert.deepEqual(await estadoYCuerpo(archivo(join(raiz, 'suelto.png'), '&mini')), FUERA, 'tampoco en pequeño')
})

test('en pequeño: el cuadro, la previa y la miniatura; si fallan, un video no da nada y una imagen va entera', async () => {
  pequeno = escribir(join(raiz, 'mini.webp'), 'en pequeño')
  for (const modo of ['cuadro', 'previa', 'mini']) {
    const r = await pedir(archivo(FOTO, `&${modo}`))
    assert.deepEqual([r.estado, r.texto, r.cabeceras.get('cache-control')], [200, 'en pequeño', 'no-cache'], modo)
  }
  pequeno = undefined
  assert.deepEqual(await estadoYCuerpo(archivo(VIDEO_UNO, '&cuadro')), [404, dice('noExiste', 'No existe')])
  assert.equal((await pedir(archivo(FOTO, '&previa'))).texto, 'una foto')
  assert.equal((await pedir(archivo(FOTO, '&mini'))).texto, 'una foto')
})

test('el ✕ manda a la papelera solo el archivo del video', async () => {
  const otro = escribir(join(videos.cwd, 'uno', 'guion.md'))
  assert.deepEqual(await estadoYCuerpo('/api/piezas/borrar', { ruta: VIDEO_UNO }), [200, { ok: true }])
  assert.deepEqual(deMentira.papelera, [[VIDEO_UNO]])
  assert.ok(existsSync(otro))
})

test('el ✕ de un video de `videosExtra` se lleva su contexto y la copia de su imagen', async () => {
  const suyos = ['perro.txt', 'perro.jpg'].map((f) => escribir(join(dirname(EXTRA), f)))
  escribir(join(dirname(EXTRA), 'otro.txt'))
  assert.deepEqual(await estadoYCuerpo('/api/piezas/borrar', { ruta: EXTRA }), [200, { ok: true }])
  assert.deepEqual(deMentira.papelera, [[EXTRA], suyos])
})

test('el ✕ se niega: la pieza no está, un agente trabaja en ella, espera en una cola o está en uso', async () => {
  const borrar = (ruta: string) => estadoYCuerpo('/api/piezas/borrar', { ruta })
  const NO_ESTA = [404, dice('piezaNoEsta', 'Esa pieza ya no está.')]
  assert.deepEqual(await borrar(escribir(join(videos.cwd, 'uno', 'guion.md'))), NO_ESTA)
  assert.deepEqual(await borrar(escribir(join(raiz, 'suelto.mp4'))), NO_ESTA)
  assert.deepEqual(await estadoYCuerpo('/api/piezas/borrar', {}), NO_ESTA)

  const TRABAJA = [409, dice('agenteTrabaja', 'Un agente trabaja en su carpeta. Espera a que termine.')]
  hilos = [hilo({ running: true })]
  assert.deepEqual(await borrar(VIDEO_UNO), TRABAJA)
  hilos = [hilo({ background: [{}] as never })]
  assert.deepEqual(await borrar(VIDEO_UNO), TRABAJA)
  hilos = []

  for (const estado of ['cola', 'subiendo']) {
    estados = { [VIDEO_UNO]: [{ estado: 'publicado' }, { estado }] }
    assert.deepEqual(await borrar(VIDEO_UNO), [
      409,
      dice('enCola', 'Está en la cola de una red: descártalo ahí (✕ en su insignia) antes de borrarlo.')
    ])
  }
  estados = { [VIDEO_UNO]: [{ estado: 'publicado' }] }
  assert.deepEqual(deMentira.papelera, [])
  deMentira.enUso = [VIDEO_UNO]
  assert.deepEqual(await borrar(VIDEO_UNO), [
    409,
    dice('enUso', 'Tu sistema no lo dejó mover a la Papelera: puede que otro programa lo tenga abierto.')
  ])
  assert.deepEqual(deMentira.papelera, [[VIDEO_UNO]])
})

test('el ✕ se niega mientras en su carpeta se renderiza, se exporta o se subtitula, sin agente; la vecina, no', async () => {
  const uno = join(videos.cwd, 'uno')
  const vecino = escribir(join(videos.cwd, 'uno-2', 'out', 'dos.mp4'), 'video dos', 15)
  for (const donde of [uno, join(uno, 'editor', 'uno'), VIDEO_UNO]) {
    escribiendo = [donde]
    assert.deepEqual(await estadoYCuerpo('/api/piezas/borrar', { ruta: VIDEO_UNO }), [
      409,
      dice(
        'noSeBorro',
        'No se borró: se está renderizando, exportando o subtitulando un video de su carpeta. Espera a que termine.'
      )
    ])
  }
  assert.deepEqual(deMentira.papelera, [])
  assert.deepEqual(await estadoYCuerpo('/api/piezas/borrar', { ruta: vecino }), [200, { ok: true }])
  escribiendo = []
  assert.deepEqual(await estadoYCuerpo('/api/piezas/borrar', { ruta: VIDEO_UNO }), [200, { ok: true }])
  assert.deepEqual(deMentira.papelera, [[vecino], [VIDEO_UNO]])
})

test('en inglés, lo que se niega se dice en inglés, con la misma clave y el mismo estado', async (t) => {
  t.after(() => ponerIdioma('es-419'))
  ponerIdioma('en')
  const borrar = () => estadoYCuerpo('/api/piezas/borrar', { ruta: VIDEO_UNO })
  hilos = [hilo({ running: true })]
  assert.deepEqual(await borrar(), [
    409,
    dice('agenteTrabaja', 'An agent is working in its folder. Wait for it to finish.')
  ])
  hilos = []
  escribiendo = [VIDEO_UNO]
  const [estado, datos] = await borrar()
  assert.deepEqual([estado, datos.clave], [409, 'galerias.noSeBorro'])
  assert.match(datos.error, /^Not deleted: .+rendered, exported, or captioned/)
  assert.deepEqual(await estadoYCuerpo('/api/piezas/video', { ruta: FOTO, segundos: 4 }), [
    400,
    dice('duracion', 'The length must be between 5 and 20 seconds.', 5, 20)
  ])
  assert.deepEqual(deMentira.papelera, [])
})

test('el ✕ se niega si el render empieza mientras se miraban las redes', async () => {
  // `marcas` es lo único que se espera antes de borrar.
  marcar = () => {
    escribiendo = [join(videos.cwd, 'uno')]
  }
  assert.equal((await pedir('/api/piezas/borrar', { ruta: VIDEO_UNO })).estado, 409)
  assert.deepEqual(deMentira.papelera, [])
})

test('deshacer o soltar algo que ya no está apartado, y un nombre que no vale', async () => {
  assert.deepEqual(await estadoYCuerpo('/api/piezas/deshacer', { token: 'x' }), [
    410,
    dice('yaEnPapelera', 'Ya está en la papelera de tu sistema.')
  ])
  assert.deepEqual(await estadoYCuerpo('/api/piezas/soltar', { token: 'x' }), [200, { ok: true }])
  assert.deepEqual(await estadoYCuerpo('/api/piezas/nombre', { ruta: VIDEO_UNO, nombre: 'Hola' }), [
    404,
    dice('imagenNoEsta', 'Esa imagen ya no está.')
  ])
})

test('la biblioteca de música: la lista, la previa, el archivo, subir una y su categoría', async () => {
  assert.deepEqual(await estadoYCuerpo('/api/musica'), [
    200,
    { pistas: [{ nombre: 'a.mp3', titulo: 'A', categoria: 'General' }], carpeta: '/la/musica' }
  ])
  const NO_ESTA = [404, dice('pistaNoEsta', 'Esa pista no está.')]
  assert.deepEqual(await estadoYCuerpo('/api/musica/previa?pista=a.mp3&seg=7'), NO_ESTA)
  assert.deepEqual(await estadoYCuerpo('/api/musica/sonido?pista=a.mp3'), NO_ESTA)
  assert.deepEqual(await estadoYCuerpo('/api/musica/categoria', { pista: 'a.mp3', categoria: 'Épica' }), NO_ESTA)
  const malSubida = await pedir('/api/musica/subir?name=a.exe', {})
  assert.equal(malSubida.estado, 400)
  assert.match(malSubida.datos.error, /^Sube un audio de verdad/)
  assert.equal(malSubida.datos.clave, 'exportar.pistaNoVale')

  deMentira.sonido = escribir(join(raiz, 'a.wav'), 'suena')
  for (const ruta of ['/api/musica/previa?pista=a.mp3&seg=7', '/api/musica/sonido?pista=a.mp3']) {
    const r = await pedir(ruta)
    assert.deepEqual([r.estado, r.texto, r.cabeceras.get('cache-control')], [200, 'suena', 'no-cache'])
  }
  assert.deepEqual(await estadoYCuerpo('/api/musica/subir?name=a.wav', {}), [
    200,
    { ok: true, pista: deMentira.sonido }
  ])
  assert.deepEqual(await estadoYCuerpo('/api/musica/categoria', { pista: 'a.mp3', categoria: 'Épica' }), [
    200,
    { ok: true }
  ])
  assert.deepEqual(deMentira.pedidos, [
    ['previaPista', 'a.mp3', 7],
    ['archivoDePista', 'a.mp3'],
    ['ponerCategoria', 'a.mp3', 'Épica'],
    ['subirPista', 'a.exe'],
    ['previaPista', 'a.mp3', 7],
    ['archivoDePista', 'a.mp3'],
    ['subirPista', 'a.wav'],
    ['ponerCategoria', 'a.mp3', 'Épica']
  ])
  deMentira.falla = true
  assert.deepEqual(await estadoYCuerpo('/api/musica/previa?pista=a.mp3'), NO_ESTA, 'si la previa falla')
})

test('la música que sonaría en el video de una imagen', async () => {
  const pide = (ruta: string, mas = '') => estadoYCuerpo(`/api/piezas/musica?ruta=${encodeURIComponent(ruta)}${mas}`)
  assert.deepEqual(await pide(VIDEO_UNO), [404, dice('imagenNoEsta', 'Esa imagen ya no está.')])
  assert.deepEqual(deMentira.pedidos, [])
  const SIN_MUSICA = [404, dice('sinMusica', 'No pude generar la música.')]
  assert.deepEqual(await pide(FOTO), SIN_MUSICA)
  deMentira.falla = true
  assert.deepEqual(await pide(FOTO, '&seg=9'), SIN_MUSICA)
  assert.deepEqual(deMentira.pedidos, [
    ['previaMusica', FOTO, undefined],
    ['previaMusica', FOTO, 9]
  ])
  Object.assign(deMentira, { falla: false, sonido: escribir(join(raiz, 'a.wav'), 'suena') })
  assert.equal((await pedir(`/api/piezas/musica?ruta=${encodeURIComponent(FOTO)}`)).texto, 'suena')
})

test('«Pasar a video»: lo que se niega antes de empezar, lo que se le pide y su fallo', async () => {
  const pide = (mas: object) => estadoYCuerpo('/api/piezas/video', { ruta: FOTO, ...mas })
  assert.deepEqual(await pide({ ruta: VIDEO_UNO }), [404, dice('imagenNoEsta', 'Esa imagen ya no está.')])
  for (const segundos of [4, 21])
    assert.deepEqual(await pide({ segundos }), [400, dice('duracion', 'La duración va de 5 a 20 segundos.', 5, 20)])
  for (const modo of [-1, 1.5, 999])
    assert.deepEqual(await pide({ modo }), [400, dice('movimientoNoExiste', 'Ese movimiento no existe.')])
  for (const volumen of [-1, 101])
    assert.deepEqual(await pide({ volumen }), [400, dice('volumen', 'El volumen va de 0 a 100.')])
  assert.deepEqual(deMentira.pedidos, [], 'nada de eso llega a hacerse')

  deMentira.sonido = '/el/video.mp4'
  assert.deepEqual(await pide({}), [200, { ok: true, video: '/el/video.mp4' }])
  await pide({ musica: false, pista: 'a.mp3', segundos: 9, modo: 0, volumen: 50 })
  assert.deepEqual(deMentira.pedidos, [
    [
      'imagenAVideo',
      FOTO,
      undefined,
      { conMusica: true, pista: undefined, segundos: 6, modo: undefined, volumen: undefined }
    ],
    ['imagenAVideo', FOTO, undefined, { conMusica: false, pista: 'a.mp3', segundos: 9, modo: 0, volumen: 50 }]
  ])
  deMentira.falla = true
  assert.deepEqual(await pide({}), [
    500,
    dice('noPasoAVideo', 'No pude pasar la imagen a video: no se pudo', 'no se pudo')
  ])
})

test('los videos de un estilo, por el id de su card', async () => {
  const { estado, datos } = await pedir('/api/cards/videos/videos')
  assert.equal(estado, 200)
  assert.deepEqual(
    (datos as VideoHecho[]).map((v) => [v.ruta, v.titulo]),
    [[VIDEO_UNO, 'uno']]
  )
  assert.deepEqual(await estadoYCuerpo('/api/cards/no-esta/videos'), [404, dice('noExiste', 'No existe')])
})

test('de quién es un archivo: si es pieza, si es una imagen de la galería y si un agente trabaja en él', () => {
  assert.equal(enPiezas(CARDS, VIDEO_UNO), true)
  assert.equal(enPiezas(CARDS, `${join(videos.cwd, 'uno')}-otra`), false, 'otra carpeta que empieza igual')
  assert.equal(enPiezas([herramienta], join(herramienta.cwd, 'x', 'foto.png')), false)

  const imagen = imagenPieza(CARDS, sessions, FOTO, { de: () => undefined } as never)
  assert.deepEqual([imagen?.ruta, imagen?.titulo], [FOTO, basename(FOTO, '.png')])
  assert.equal(imagenPieza(CARDS, sessions, VIDEO_UNO, { de: () => undefined } as never), undefined)

  const trabaja = (mas: Partial<SessionMeta>) => {
    hilos = [hilo(mas)]
    return trabajaEnPieza(CARDS, sessions, VIDEO_UNO)
  }
  assert.equal(trabaja({ running: true }), true)
  assert.equal(trabaja({ running: true, carpeta: undefined }), true, 'un hilo sin carpeta trabaja en todas')
  assert.equal(trabaja({ running: true, carpeta: 'dos' }), false)
  assert.equal(trabaja({ running: true, cardId: 'herramienta' }), false)
  assert.equal(trabaja({}), false)
})
