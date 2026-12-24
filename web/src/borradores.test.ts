import assert from 'node:assert/strict'
import test from 'node:test'
import type { Draft } from './Composer.tsx'

const guardado = new Map<string, string>()
let escrituras = 0
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => (escrituras++, void guardado.set(k, v)),
    removeItem: (k: string) => void guardado.delete(k)
  }
})

/** Abrir Hermit otra vez: el módulo se vuelve a cargar y lee lo que haya en localStorage. */
let vez = 0
const abrir = async (drafts?: string) => {
  if (drafts !== undefined) guardado.set('drafts', drafts)
  return ((await import(`./borradores.ts?vez=${++vez}`)) as typeof import('./borradores.ts')).borradores
}
const campo = (text: string, images: Draft['images'] = []) => ({ text, html: text, images })
const enDisco = () => JSON.parse(guardado.get('drafts') ?? '{}')

test('crear, editar y quitar se guardan en el momento, y sobreviven a recargar', async () => {
  const b = await abrir('{}')
  const id = b.crear(campo('una idea'), 'tarjeta')
  assert.deepEqual(b.orden(), [id])
  b.editar(id, campo('una idea mejor'), 'tarjeta')
  // Sin esperar nada: es lo que queda si la ventana se cierra justo después de la tecla.
  assert.equal(enDisco()[id].text, 'una idea mejor')
  b.elegirCard(id, 'otra')
  const tras = await abrir()
  assert.equal(tras.ver(id)?.text, 'una idea mejor')
  assert.equal(tras.ver(id)?.cardId, 'otra')
  tras.quitar(id)
  assert.equal(tras.ver(id), undefined)
  assert.deepEqual(enDisco(), {})
})

test('abre los que guardó la versión de antes, en el orden de la barra, y no los toca al abrir', async () => {
  const antes = JSON.stringify({
    viejo: { html: 'uno<br>dos', text: 'uno\ndos', images: [], cardId: 'c1', at: 1 },
    nuevo: { html: '', text: '', images: [{ path: '/a.png', src: '/api/a.png' }], cardId: 'c2', at: 2 },
    vacio: { html: '', text: ' ', images: [], cardId: 'c1', at: 3 }
  })
  const b = await abrir(antes)
  assert.deepEqual(b.orden(), ['nuevo', 'viejo'])
  assert.deepEqual(b.ver('viejo'), JSON.parse(antes).viejo)
  assert.deepEqual(b.ver('nuevo'), JSON.parse(antes).nuevo)
  assert.equal(guardado.get('drafts'), antes)
})

test('lo guardado roto no deja la app en blanco, y lo que sí se lee se queda', async () => {
  for (const roto of ['{"a":', 'null', '[]', '3', '"x"']) assert.deepEqual((await abrir(roto)).orden(), [], roto)
  const b = await abrir('{"a":null,"b":{"at":1},"c":{"text":"solo texto","cardId":"x","at":2}}')
  assert.deepEqual(b.orden(), ['c'])
  assert.deepEqual(b.ver('c')?.images, [])
  assert.match(b.ver('c')?.html ?? '', /solo texto/)
})

test('escribir en uno no avisa a quien mira otro ni a la lista', async (t) => {
  let ahora = 100
  t.mock.method(Date, 'now', () => ahora++)
  const b = await abrir('{}')
  const a = b.crear(campo('a'), 'c')
  const z = b.crear(campo('z'), 'c')
  const avisos = { a: 0, z: 0, orden: 0 }
  const dejar = [b.oir(a, () => avisos.a++), b.oir(z, () => avisos.z++), b.oirOrden(() => avisos.orden++)]
  const lista = b.orden()
  b.editar(z, campo('zz'), 'c')
  b.editar(z, campo('zzz'), 'c')
  assert.deepEqual(avisos, { a: 0, z: 2, orden: 0 })
  assert.equal(b.orden(), lista, 'la misma lista: React no la vuelve a dibujar')
  // El que se edita pasa arriba: eso sí cambia la lista, una sola vez.
  b.editar(a, campo('aa'), 'c')
  b.editar(a, campo('aaa'), 'c')
  assert.deepEqual(b.orden(), [a, z])
  assert.deepEqual(avisos, { a: 2, z: 2, orden: 1 })
  // Vaciarlo lo saca de la lista; quitarlo avisa a quien lo miraba.
  b.editar(a, campo(''), 'c')
  assert.deepEqual(b.orden(), [z])
  b.quitar(z)
  assert.deepEqual(avisos, { a: 3, z: 3, orden: 3 })
  for (const f of dejar) f()
  b.editar(a, campo('otra vez'), 'c')
  assert.deepEqual(avisos, { a: 3, z: 3, orden: 3 })
})

test('abrir uno sin cambiarlo no lo guarda ni lo sube, y uno nuevo en blanco no se crea', async () => {
  const b = await abrir('{"a":{"text":"a","html":"a","images":[],"cardId":"c","at":1}}')
  escrituras = 0
  b.editar('a', campo('a'), 'otra')
  b.editar('nuevo', campo('  '), 'c')
  b.elegirCard('nuevo', 'c')
  b.quitar('nuevo')
  b.limpiar(null)
  assert.equal(escrituras, 0)
  assert.equal(b.ver('a')?.at, 1)
  assert.equal(b.ver('nuevo'), undefined)
  // Añadir una imagen sí cuenta, aunque el texto sea el mismo.
  b.editar('a', campo('a', [{ path: '/i.png', src: '/api/i.png', chip: false }]), 'c')
  assert.equal(enDisco().a.images.length, 1)
})

test('limpiar tira los vacíos, menos el que está abierto', async () => {
  const b = await abrir('{}')
  const [x, y, lleno] = [b.crear(campo(''), 'c'), b.crear(campo(''), 'c'), b.crear(campo('algo'), 'c')]
  b.limpiar(x)
  assert.deepEqual(Object.keys(enDisco()).sort(), [x, lleno].sort())
  assert.equal(b.ver(y), undefined)
})
