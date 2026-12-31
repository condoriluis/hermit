/**
 * La lista de las galerías (`GET /api/piezas`, `server/piezas.ts`): lo que recuerda de cada archivo, cuándo se salta el
 * glob y las paradas que deja para lo demás. La lista es la misma que mirándolo todo cada vez.
 */
import assert from 'node:assert/strict'
import fs, { globSync, mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, type TestContext, test } from 'node:test'
import type { Card, Pieza, PiezasDeTodos, SessionMeta } from '../shared/types.ts'
import { articulosDe, imagenesDe, piezasApi, piezasDe } from './piezas.ts'
import { esVertical, terminados } from './carpetas.ts'
import { deChats } from './papelera-imagenes.ts'
import type { Sessions } from './sessions.ts'
import { porVersion, tamImagen } from './tamano-imagen.ts'

const dir = mkdtempSync(join(tmpdir(), 'hermit-lista-'))
after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
const sinHilos = { list: () => [] } as unknown as Sessions
const VIEJO = new Date(Date.UTC(2026, 0, 1))

/** Escribe un archivo con su fecha, y crea su carpeta. */
function escribir(ruta: string, texto: string | Buffer, t = VIEJO) {
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, texto)
  utimesSync(ruta, t, t)
  return ruta
}

/** La cabecera de un PNG de ese tamaño, con `sobra` bytes detrás. */
function png(ancho: number, alto: number, sobra = 8) {
  const b = Buffer.alloc(24 + sobra)
  b.writeUInt32BE(0x89504e47, 0)
  b.writeUInt32BE(ancho, 16)
  b.writeUInt32BE(alto, 20)
  return b
}

/** Un JPEG con un EXIF de ese largo antes de su tamaño. */
function jpeg(ancho: number, alto: number, exif: number[]) {
  const segmentos = exif.map((n) => {
    const s = Buffer.alloc(2 + n)
    s.writeUInt16BE(0xffe1, 0)
    s.writeUInt16BE(n, 2)
    return s
  })
  const sof = Buffer.alloc(32)
  sof.writeUInt16BE(0xffc0, 0)
  sof.writeUInt16BE(17, 2)
  sof.writeUInt16BE(alto, 5)
  sof.writeUInt16BE(ancho, 7)
  return Buffer.concat([Buffer.from([0xff, 0xd8]), ...segmentos, sof])
}

/** Un MP4 con lo justo para saber si es vertical: el `tkhd` de su pista. */
function mp4(ancho: number, alto: number, sobra = 0) {
  const caja = (tipo: string, dentro: Buffer) => {
    const b = Buffer.alloc(8)
    b.writeUInt32BE(8 + dentro.length, 0)
    b.write(tipo, 4, 'latin1')
    return Buffer.concat([b, dentro])
  }
  const medidas = Buffer.alloc(8)
  medidas.writeUInt32BE(ancho * 65536, 0)
  medidas.writeUInt32BE(alto * 65536, 4)
  return Buffer.concat([caja('moov', caja('trak', caja('tkhd', medidas))), caja('free', Buffer.alloc(sobra))])
}

/** Cuántas veces se llama a una función de `node:fs` mientras se hace algo. */
function contar(t: TestContext, nombre: 'openSync' | 'globSync', hacer: () => unknown) {
  const espia = t.mock.method(fs, nombre)
  syncBuiltinESMExports()
  try {
    hacer()
    return espia.mock.callCount()
  } finally {
    espia.mock.restore()
    syncBuiltinESMExports()
  }
}

const card = (id: string, produce: Card['produce'], mas: Partial<Card> = {}) =>
  ({ id, title: id, produce, cwd: join(dir, id), ...mas }) as Card

/** `GET /api/piezas`, contestado en la misma prueba. */
async function pedir(cards: Card[], sessions = sinHilos, imagenes = deChats): Promise<Pieza[]> {
  let texto = ''
  let estado = 0
  const res = {
    writeHead: (n: number) => {
      estado = n
      return res
    },
    end: (s: string) => {
      texto = s
    }
  }
  await piezasApi(
    { method: 'GET' } as IncomingMessage,
    res as unknown as ServerResponse,
    new URL('http://127.0.0.1/api/piezas'),
    sessions,
    cards,
    undefined,
    undefined,
    undefined,
    undefined,
    imagenes
  )
  assert.equal(estado, 200)
  return (JSON.parse(texto) as PiezasDeTodos).piezas
}

/** Cuántas veces atendió el servidor lo demás mientras algo trabajaba. */
async function vueltas(hacer: () => Promise<unknown>) {
  let n = 0
  let sigue = true
  const contarVuelta = () => {
    n++
    if (sigue) setImmediate(contarVuelta)
  }
  setImmediate(contarVuelta)
  await hacer()
  sigue = false
  return n
}

/** Cada mirada al reloj, un segundo: cada paso agota su rato, como en una máquina muy lenta. */
function relojLento(t: TestContext) {
  let ahora = 0
  t.mock.method(performance, 'now', () => (ahora += 1000))
}

test('una imagen que no cambió no se vuelve a leer', (t) => {
  const c = card('una-vez', 'imagen')
  for (let i = 0; i < 5; i++) escribir(join(c.cwd, 'lote', `${i}.png`), png(100 + i, 50))
  const primera = imagenesDe(c, sinHilos)
  assert.equal(primera.length, 5)
  let segunda: unknown
  const abiertos = contar(t, 'openSync', () => (segunda = imagenesDe(c, sinHilos)))
  assert.equal(abiertos, 0)
  assert.deepEqual(segunda, primera)
})

test('una imagen cambiada, reemplazada, renombrada o borrada sale bien en la siguiente lista', () => {
  const c = card('cambios', 'imagen')
  const en = (n: string) => join(c.cwd, 'lote', n)
  const lista = () =>
    Object.fromEntries(imagenesDe(c, sinHilos).map((i) => [i.archivo, i.ancho && `${i.ancho}x${i.alto}`]))
  for (const n of ['fecha', 'tamano', 'nombre', 'borrada', 'cruzada']) escribir(en(`${n}.png`), png(10, 20))
  escribir(en('otra.png'), png(30, 40, 99))
  lista()
  // La misma fecha con otro tamaño, y el mismo tamaño con otra fecha.
  escribir(en('tamano.png'), png(11, 21, 9))
  escribir(en('fecha.png'), png(12, 22), new Date(+VIEJO + 1))
  renameSync(en('nombre.png'), en('nueva.png'))
  rmSync(en('borrada.png'))
  renameSync(en('otra.png'), en('cruzada.png'))
  assert.deepEqual(lista(), {
    'fecha.png': '12x22',
    'tamano.png': '11x21',
    'nueva.png': '10x20',
    'cruzada.png': '30x40'
  })
  // Una borrada que vuelve es la que vuelve.
  escribir(en('borrada.png'), png(13, 23), new Date(+VIEJO + 1))
  assert.equal(lista()['borrada.png'], '13x23')
})

test('lo que acaba de cambiar no se recuerda: su fecha puede no moverse con el siguiente cambio', () => {
  // Dentro de una hora: así es reciente por lenta que vaya la máquina.
  const ahora = new Date(Date.now() + 3_600_000)
  const ruta = escribir(join(dir, 'reciente.png'), png(10, 20), ahora)
  assert.deepEqual(tamImagen(ruta), { ancho: 10, alto: 20 })
  escribir(ruta, png(20, 10), ahora)
  assert.deepEqual(tamImagen(ruta), { ancho: 20, alto: 10 })
})

test('lo que no se dejó leer se vuelve a intentar, y lo recordado tiene un tope', () => {
  const leidas: string[] = []
  let falla = true
  const leer = porVersion((ruta) => {
    leidas.push(ruta)
    if (falla) throw new Error('ocupado')
    return ruta.length
  }, 2)
  const [a, b, c] = ['a', 'b', 'c'].map((n) => escribir(join(dir, 'tope', n), n))
  assert.equal(leer(a), undefined)
  falla = false
  assert.equal(leer(a), a.length)
  leer(b)
  leer(a)
  assert.deepEqual(leidas, [a, a, b])
  // El tercero echa al más viejo: `a` se lee otra vez, `c` no.
  leer(c)
  leer(c)
  leer(a)
  assert.deepEqual(leidas, [a, a, b, c, a])
  assert.equal(leer(join(dir, 'tope', 'no-existe')), undefined)
  assert.equal(leidas.length, 5)
})

test('el tamaño sale igual esté donde esté en el archivo', () => {
  const casos: [string, Buffer, { ancho: number; alto: number } | undefined][] = [
    ['corta.png', png(7, 9, 1), { ancho: 7, alto: 9 }],
    ['grande.png', png(7, 9, 700_000), { ancho: 7, alto: 9 }],
    ['sin-exif.jpg', jpeg(300, 200, []), { ancho: 300, alto: 200 }],
    ['exif.jpg', jpeg(301, 200, [30_000]), { ancho: 301, alto: 200 }],
    ['dos-exif.jpg', jpeg(302, 200, [65_000, 65_000]), { ancho: 302, alto: 200 }],
    // Más allá de los primeros 512 KB no se busca.
    ['lejos.jpg', jpeg(303, 200, Array(9).fill(65_000)), undefined],
    ['texto.png', Buffer.from('no es una imagen'), undefined],
    ['vacia.png', Buffer.alloc(0), undefined]
  ]
  for (const [nombre, bytes, tam] of casos)
    assert.deepEqual(tamImagen(escribir(join(dir, 'tamanos', nombre), bytes)), tam, nombre)
})

test('un video cambiado por otro con la misma fecha dice su forma, no la de antes', () => {
  const ruta = escribir(join(dir, 'forma.mp4'), mp4(90, 160))
  assert.equal(esVertical(ruta), true)
  escribir(ruta, mp4(160, 90, 5))
  assert.equal(esVertical(ruta), false)
})

test('un nombre fijo no pasa por el glob; un patrón, sí', (t) => {
  const c = card('fijos', 'articulo')
  for (let i = 0; i < 3; i++) escribir(join(c.cwd, `a${i}`, 'articulo.md'), '# hola')
  escribir(join(c.cwd, 'a0', 'portada.png'), png(1, 1))
  let hechos: ReturnType<typeof articulosDe> = []
  assert.equal(
    contar(t, 'globSync', () => (hechos = articulosDe(c, sinHilos))),
    0
  )
  assert.equal(hechos.length, 3)
  assert.equal(hechos.filter((a) => a.portada === join(c.cwd, 'a0', 'portada.png')).length, 1)
  const conPatron = (p: string) => ({ etapas: [{ nombre: 'Video', listo: p, muestra: p }] }) as unknown as Card
  for (const p of ['out/*.mp4', 'out/a?.mp4', '{out,otra}/a.mp4', 'out/[ab].mp4', '**/a.mp4', 'out/!(b).mp4'])
    assert.ok(contar(t, 'globSync', () => terminados(conPatron(p), join(c.cwd, 'a0'))) > 0, p)
})

test('cada patrón encuentra lo mismo que el glob, en este sistema', () => {
  const folder = join(dir, 'patrones')
  for (const n of ['a.mp4', 'b.mp4', '[ab].mp4', 'con espacio.mp4', 'más#1!.mp4', '{x}.mp4', '(1).mp4', 'v1+2@3.mp4'])
    escribir(join(folder, 'out', n), n)
  escribir(join(folder, 'suelto.mp4'), 'suelto')
  const patrones = [
    ...['out/a.mp4', 'out/con espacio.mp4', 'out/más#1!.mp4', 'out/v1+2@3.mp4', 'suelto.mp4', 'out/no-esta.mp4'],
    // Mayúsculas y separadores: lo que diga el sistema.
    ...['OUT/a.mp4', 'out/A.mp4', 'Suelto.mp4', 'out\\a.mp4', 'out\\*.mp4'],
    ...[
      'out/[ab].mp4',
      'out/{a,b}.mp4',
      'out/{x}.mp4',
      'out/(1).mp4',
      'out/?.mp4',
      'out/*.mp4',
      '**/*.mp4',
      '**/a.mp4'
    ],
    ...['./out/a.mp4', 'out/./a.mp4', 'out/../suelto.mp4', 'out//a.mp4', 'suelto.mp4/a.mp4', 'no-esta/a.mp4']
  ]
  let conAlgo = 0
  for (const p of patrones) {
    const c = { etapas: [{ nombre: 'Video', listo: p, muestra: p }] } as unknown as Card
    const suyos = terminados(c, folder).map((a) => a.ruta)
    const delGlob = globSync(p, { cwd: folder }).map((r) => r.replaceAll('\\', '/'))
    assert.deepEqual(suyos.sort(), delGlob.sort(), p)
    if (suyos.length) conAlgo++
  }
  assert.ok(conAlgo >= 14, `solo ${conAlgo} patrones encontraron algo`)
})

test('todas las listas dejan que el servidor atienda lo demás entre una pieza y otra', async (t) => {
  relojLento(t)
  const N = 8
  const hechas: [Card, string, string | Buffer][] = [
    [card('p-imagenes', 'imagen'), 'x.png', png(1, 1)],
    [card('p-articulos', 'articulo'), 'articulo.md', '# x'],
    [card('p-presentaciones', 'presentacion'), 'diapositivas.md', '# x'],
    [card('p-publicaciones', 'publicacion'), 'publicacion.json', JSON.stringify({ ref: 'r' })]
  ]
  for (const [c, archivo, bytes] of hechas) {
    for (let i = 0; i < N; i++) escribir(join(c.cwd, `c${i}`, archivo), bytes, new Date(+VIEJO + i * 1000))
    let piezas: Pieza[] = []
    const n = await vueltas(async () => {
      piezas = await pedir([c])
    })
    assert.ok(n >= N, `${c.id}: ${n} vueltas`)
    assert.deepEqual(piezas, JSON.parse(JSON.stringify(piezasDe(c, sinHilos))), c.id)
    assert.equal(piezas.length, N)
  }
  // Muchas imágenes en una sola carpeta también se reparten.
  const una = card('p-una-carpeta', 'imagen')
  for (let i = 0; i < N; i++) escribir(join(una.cwd, 'lote', `${i}.png`), png(1, 1))
  assert.ok((await vueltas(() => pedir([una]))) >= N, una.id)
})

test('si entre dos pausas se va un archivo, una carpeta o un hilo, la lista sale igual y sin lo que ya no está', async (t) => {
  const imagenes = card('v-imagenes', 'imagen')
  const videos = card('v-videos', 'video', {
    etapas: [{ nombre: 'Video', listo: 'out/*.mp4', muestra: 'out/*.mp4' }]
  } as Partial<Card>)
  const en = (n: string) => join(imagenes.cwd, 'lote', n)
  for (const n of ['a.png', 'b.png', 'c.png']) escribir(en(n), png(1, 1))
  for (const n of ['v1', 'v2', 'v3'])
    escribir(join(videos.cwd, n, 'out', 'final.mp4'), Buffer.concat([mp4(9, 16), Buffer.from(n)]))
  const hilos = [
    { id: 'h1', cardId: videos.id, cwd: videos.cwd, carpeta: 'v1', title: 'Uno', createdAt: 1 },
    { id: 'h2', cardId: imagenes.id, cwd: imagenes.cwd, carpeta: 'lote', title: 'Dos', createdAt: 1 }
  ] as SessionMeta[]
  const nombres: Record<string, string> = {}
  const deEstos = { ...deChats, nombres: { todos: () => ({ ...nombres }) } as unknown as typeof deChats.nombres }
  // Al cuarto vistazo al reloj, el recorrido se detiene con las imágenes de la carpeta ya listadas y sin leer.
  let vistazos = 0
  t.mock.method(performance, 'now', () => {
    if (++vistazos === 4) {
      for (const n of ['a.png', 'b.png']) rmSync(en(n))
      rmSync(join(videos.cwd, 'v2'), { recursive: true })
      hilos.length = 0
      nombres[en('c.png')] = 'Con otro nombre'
    }
    return vistazos * 1000
  })
  const piezas = await pedir([imagenes, videos], { list: () => [...hilos] } as unknown as Sessions, deEstos)
  assert.ok(vistazos > 4)
  assert.deepEqual(piezas.map((p) => [p.ruta, p.titulo]).sort(), [
    [en('c.png'), 'Con otro nombre'],
    [join(videos.cwd, 'v1', 'out', 'final.mp4'), 'v1'],
    [join(videos.cwd, 'v3', 'out', 'final.mp4'), 'v3']
  ])
})
