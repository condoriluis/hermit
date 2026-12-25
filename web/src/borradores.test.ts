import assert from 'node:assert/strict'
import test from 'node:test'
import { ponerIdioma } from '../../shared/idioma.ts'
import type { Draft } from './Composer.tsx'

const guardado = new Map<string, string>()
let escrituras = 0
/** Sin sitio en localStorage: guardar lanza, como en el navegador. */
let lleno = false
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (lleno) throw new DOMException('sin sitio', 'QuotaExceededError')
      escrituras++
      guardado.set(k, v)
    },
    removeItem: (k: string) => void guardado.delete(k)
  }
})

const { toast } = await import('./Toast.tsx')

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

test('si no se puede guardar, se sigue escribiendo y mandando, se dice una vez y el siguiente cambio lo guarda todo', async (t) => {
  t.after(() => void (lleno = false))
  const error = t.mock.method(toast, 'error', () => {})
  const b = await abrir('{}')
  const a = b.crear(campo('a'), 'c')
  const z = b.crear(campo('z'), 'c')
  const avisos = { a: 0, z: 0, orden: 0 }
  b.oir(a, () => avisos.a++)
  b.oir(z, () => avisos.z++)
  b.oirOrden(() => avisos.orden++)
  lleno = true
  assert.doesNotThrow(() => b.editar(a, campo('a sin sitio'), 'c'))
  // Quitar es lo que corre al mandar, antes de ir al hilo: si lanzara, no se vería el hilo recién creado.
  assert.doesNotThrow(() => b.quitar(z))
  assert.equal(b.ver(a)?.text, 'a sin sitio')
  assert.deepEqual(b.orden(), [a])
  assert.equal(avisos.a, 1)
  assert.equal(avisos.z, 1)
  assert.ok(avisos.orden >= 1)
  assert.equal(enDisco()[a].text, 'a', 'en el disco sigue lo de antes')
  assert.equal(error.mock.callCount(), 1)
  lleno = false
  const otro = b.crear(campo('otro'), 'c')
  assert.deepEqual(Object.keys(enDisco()).sort(), [a, otro].sort())
  assert.equal(enDisco()[a].text, 'a sin sitio')
  lleno = true
  b.editar(a, campo('otra vez'), 'c')
  assert.equal(error.mock.callCount(), 1)
})

/**
 * Dos ventanas: dos copias del almacén sobre el mismo localStorage. El navegador avisa con `storage` a las demás ventanas,
 * no a la que escribió, y más tarde: aquí, al llamar a `avisar`. Sin avisar, es una ventana dormida.
 */
type Almacen = Awaited<ReturnType<typeof abrir>>
const oidos = new Map<Almacen, Map<string, () => void>>()
async function ventana(drafts?: string) {
  const suyos = new Map<string, () => void>()
  Object.assign(globalThis, { addEventListener: (tipo: string, f: () => void) => void suyos.set(tipo, f) })
  try {
    const b = await abrir(drafts)
    oidos.set(b, suyos)
    return b
  } finally {
    Reflect.deleteProperty(globalThis, 'addEventListener')
  }
}
const avisar = (b: Almacen, tipo = 'storage') => oidos.get(b)!.get(tipo)?.()
const textos = () =>
  Object.values(enDisco() as Record<string, Draft>)
    .map((d) => d.text)
    .sort()

test('dos ventanas: escribir en un borrador no borra lo que se escribió en otro', async () => {
  const uno = await ventana('{}')
  const a = uno.crear(campo('a'), 'c')
  const z = uno.crear(campo('z'), 'c')
  const dos = await ventana()
  uno.editar(a, campo('a, desde la primera'), 'c')
  dos.editar(z, campo('z, desde la segunda'), 'c')
  uno.editar(a, campo('a, desde la primera otra vez'), 'c')
  assert.deepEqual(textos(), ['a, desde la primera otra vez', 'z, desde la segunda'])
})

test('dos ventanas: crear, escribir, mandar y quitar en una se ve en la otra, y no vuelve de su memoria', async () => {
  const uno = await ventana('{}')
  const dos = await ventana()
  const avisos = { a: 0, orden: 0 }
  dos.oirOrden(() => avisos.orden++)
  const a = uno.crear(campo('a'), 'c')
  dos.oir(a, () => avisos.a++)
  avisar(dos)
  assert.deepEqual(dos.orden(), [a])
  uno.editar(a, campo('aa'), 'c')
  avisar(dos)
  assert.equal(dos.ver(a)?.text, 'aa')
  assert.deepEqual(avisos, { a: 2, orden: 1 }, 'una tecla en la otra ventana solo dibuja la fila de ese borrador')
  // Lo mismo guardado otra vez no avisa a nadie.
  avisar(dos)
  assert.deepEqual(avisos, { a: 2, orden: 1 })
  uno.quitar(a)
  avisar(dos)
  assert.deepEqual(dos.orden(), [])
  dos.crear(campo('otro'), 'c')
  assert.deepEqual(textos(), ['otro'])
})

test('dos ventanas: en el mismo borrador gana la última tecla, y el campo abierto no cambia hasta volver a él', async () => {
  const uno = await ventana('{}')
  const a = uno.crear(campo('hola'), 'c')
  const otro = uno.crear(campo('otro'), 'c')
  uno.abrir(a)
  const dos = await ventana()
  dos.abrir(a)
  const enPantalla = dos.enCampo(a)
  uno.editar(a, campo('hola, sigo aquí'), 'c')
  avisar(dos)
  assert.equal(dos.ver(a)?.text, 'hola, sigo aquí', 'la lista lo enseña')
  assert.equal(dos.enCampo(a), enPantalla, 'el campo no: es el mismo objeto y no se vuelve a dibujar')
  // Volver a la ventana trae lo último al campo, una vez, y desde ahí se sigue.
  assert.equal(dos.traerAlCampo(a), true)
  assert.equal(dos.traerAlCampo(a), false)
  assert.equal(dos.enCampo(a)?.text, 'hola, sigo aquí')
  dos.editar(a, campo('hola, sigo aquí y allí'), 'c')
  avisar(uno)
  assert.equal(uno.enCampo(a)?.text, 'hola, sigo aquí')
  // Sin volver, gana la última tecla, y solo en ese borrador.
  uno.editar(a, campo('la última'), 'c')
  assert.deepEqual(textos(), ['la última', 'otro'])
  assert.equal(uno.ver(otro)?.text, 'otro')
})

test('dos ventanas: gana la última tecla aunque el reloj se atrase', async (t) => {
  let ahora = 1000
  t.mock.method(Date, 'now', () => ahora)
  const uno = await ventana('{}')
  const a = uno.crear(campo('uno'), 'c')
  const dos = await ventana()
  ahora = 10
  dos.editar(a, campo('dos'), 'c')
  avisar(uno)
  assert.equal(uno.ver(a)?.text, 'dos')
  assert.deepEqual(textos(), ['dos'])
})

test('dos ventanas: lo mandado en una no vuelve solo, y el campo de la otra conserva su texto y su card', async () => {
  const uno = await ventana('{}')
  const a = uno.crear(campo('a mandar'), 'mia')
  uno.abrir(a)
  const dos = await ventana()
  const cerrar = dos.abrir(a)
  uno.quitar(a)
  // El campo se vacía al mandar: eso no lo devuelve.
  uno.editar(a, campo(''), 'mia')
  avisar(dos)
  assert.deepEqual(dos.orden(), [])
  assert.equal(dos.traerAlCampo(a), false)
  assert.equal(dos.enCampo(a)?.text, 'a mandar')
  assert.equal(dos.enCampo(a)?.cardId, 'mia')
  // Ni mirarlo ni cambiar otras cosas lo devuelve.
  dos.editar(a, campo('a mandar'), 'mia')
  dos.crear(campo('otro'), 'c')
  dos.elegirCard(a, 'nueva')
  assert.equal(dos.enCampo(a)?.cardId, 'nueva')
  assert.deepEqual(textos(), ['otro'])
  // Seguir escribiendo en él, sí: entero, no solo la tecla.
  dos.editar(a, campo('a mandar otra vez'), 'nueva')
  avisar(uno)
  assert.deepEqual(textos(), ['a mandar otra vez', 'otro'])
  assert.equal(uno.ver(a)?.text, 'a mandar otra vez')
  cerrar()
  assert.equal(dos.enCampo(a), dos.ver(a))
})

test('dos ventanas: mandar o borrar solo quita lo que se tenía a la vista', async () => {
  const uno = await ventana('{}')
  const a = uno.crear(campo('a'), 'c')
  uno.abrir(a)
  const dos = await ventana()
  dos.abrir(a)
  // Mientras uno lo manda, en la otra se sigue escribiendo: con el aviso ya recibido o sin él.
  for (const llega of [true, false]) {
    uno.traerAlCampo(a)
    const texto = `a, y algo que no se mandó (${llega})`
    dos.editar(a, campo(texto), 'c')
    if (llega) avisar(uno)
    uno.quitar(a)
    uno.editar(a, campo(''), 'c')
    assert.deepEqual(textos(), [texto])
    assert.deepEqual(uno.orden(), [a], 'se queda en la lista')
  }
  // Con una imagen cambiada por otra, tampoco es el mismo.
  const foto = (path: string) => campo('', [{ path, src: path, chip: false }])
  const b = uno.crear(foto('/1.png'), 'c')
  uno.abrir(b)
  dos.editar(b, foto('/2.png'), 'c')
  uno.quitar(b)
  assert.equal(enDisco()[b].images[0].path, '/2.png')
})

test('una ventana dormida no borra ni devuelve nada con su copia vieja', async () => {
  const uno = await ventana('{}')
  const [viejo, mandado, abierto] = ['viejo', 'mandado', 'abierto'].map((x) => uno.crear(campo(x), 'c'))
  const dos = await ventana()
  dos.abrir(abierto)
  uno.editar(viejo, campo('viejo, ya cambiado'), 'c')
  uno.quitar(mandado)
  uno.crear(campo('nuevo'), 'c')
  // Borra la fila que aún enseña lo de antes: no se borra lo que no se había visto, y la fila se pone al día.
  dos.quitar(viejo)
  assert.equal(dos.ver(viejo)?.text, 'viejo, ya cambiado')
  dos.editar(abierto, campo('abierto y despierto'), 'c')
  assert.deepEqual(textos(), ['abierto y despierto', 'nuevo', 'viejo, ya cambiado'])
  // Volver a la ventana basta para verlo todo, sin que llegue el aviso.
  uno.quitar(viejo)
  avisar(dos, 'focus')
  assert.equal(dos.orden().length, 2)
})

test('limpiar en una ventana no toca lo escrito en la otra, y el vacío que tiene abierto vuelve con su card', async () => {
  const uno = await ventana('{}')
  const dos = await ventana()
  const vacio = dos.crear(campo('se va a vaciar'), 'mia')
  dos.abrir(vacio)
  dos.editar(vacio, campo(''), 'mia')
  const lleno = dos.crear(campo('lleno'), 'c')
  uno.limpiar(null)
  assert.deepEqual(Object.keys(enDisco()), [lleno])
  avisar(dos)
  assert.equal(dos.enCampo(vacio)?.cardId, 'mia')
  dos.editar(vacio, campo('de nuevo'), 'mia')
  uno.limpiar(null)
  assert.deepEqual(textos(), ['de nuevo', 'lleno'])
})

test('dos ventanas abren lo de la versión de antes: cada una completa lo suyo y no se pisan', async () => {
  const uno = await ventana('{"a":{"text":"a","cardId":"c"},"b":{"text":"b","cardId":"c","at":2}}')
  const dos = await ventana()
  uno.editar('a', campo('a1'), 'c')
  dos.editar('b', campo('b2'), 'c')
  avisar(uno)
  assert.deepEqual(textos(), ['a1', 'b2'])
  assert.equal(uno.ver('b')?.text, 'b2')
})

test('lo guardado que se borra o se rompe con Hermit abierta no se lleva lo escrito: el siguiente cambio lo guarda todo', async () => {
  for (const roto of [undefined, '{"a":', 'null', '[]']) {
    const b = await ventana('{}')
    const a = b.crear(campo('a'), 'c')
    if (roto === undefined) guardado.delete('drafts')
    else guardado.set('drafts', roto)
    avisar(b)
    assert.equal(b.ver(a)?.text, 'a', String(roto))
    b.crear(campo('otro'), 'c')
    assert.deepEqual(textos(), ['a', 'otro'], String(roto))
  }
})

test('si otra ventana guarda encima con una copia de un momento antes, se repone lo de aquí', async () => {
  const uno = await ventana('{}')
  const [a, z] = [uno.crear(campo('a'), 'c'), uno.crear(campo('z'), 'c')]
  const dos = await ventana()
  const antes = guardado.get('drafts')!
  uno.editar(a, campo('a nueva'), 'c')
  uno.quitar(z)
  // La otra leyó `antes` y guardó justo después de `uno`: trae la `a` vieja, `z` otra vez, y su cambio.
  guardado.set('drafts', JSON.stringify({ ...JSON.parse(antes), otro: { ...campo('otro'), cardId: 'c', at: 5 } }))
  avisar(uno)
  assert.deepEqual(textos(), ['a nueva', 'otro'])
  // Y ahí se quedan: la otra lo acepta y nadie vuelve a escribir.
  escrituras = 0
  avisar(dos)
  avisar(uno)
  assert.equal(dos.ver(a)?.text, 'a nueva')
  assert.equal(escrituras, 0)
})

test('sin sitio para guardar, lo que cambia otra ventana llega y lo de aquí no se pierde', async (t) => {
  t.after(() => void (lleno = false))
  t.mock.method(toast, 'error', () => {})
  const uno = await ventana('{}')
  const [a, z, fuera] = ['a', 'z', 'fuera'].map((x) => uno.crear(campo(x), 'c'))
  const dos = await ventana()
  lleno = true
  dos.editar(a, campo('a sin sitio'), 'c')
  dos.crear(campo('nuevo sin sitio'), 'c')
  dos.quitar(fuera)
  lleno = false
  uno.editar(z, campo('z cambiada'), 'c')
  lleno = true
  avisar(dos)
  assert.equal(dos.ver(z)?.text, 'z cambiada')
  assert.equal(dos.ver(a)?.text, 'a sin sitio')
  assert.equal(dos.orden().length, 3)
  lleno = false
  dos.editar(z, campo('z otra vez'), 'c')
  assert.deepEqual(textos(), ['a sin sitio', 'nuevo sin sitio', 'z otra vez'])
})

test('con 100 borradores, una tecla guarda una vez y no vuelve a leer los demás', async (t) => {
  const muchos = Object.fromEntries(
    Array.from({ length: 100 }, (_, i) => [`b${i}`, { ...campo('x'.repeat(500)), cardId: 'c', at: i }])
  )
  const b = await ventana(JSON.stringify(muchos))
  escrituras = 0
  const leer = t.mock.method(JSON, 'parse')
  for (let i = 1; i <= 20; i++) b.editar('b5', campo('t'.repeat(i)), 'c')
  assert.equal(leer.mock.callCount(), 0)
  leer.mock.restore()
  assert.equal(escrituras, 20)
  assert.equal(enDisco().b5.text.length, 20)
})

test('en inglés, el aviso de que no se guardan sale en inglés', async (t) => {
  t.after(() => ((lleno = false), ponerIdioma('es-419')))
  const error = t.mock.method(toast, 'error', () => {})
  const b = await abrir('{}')
  lleno = true
  ponerIdioma('en')
  b.crear(campo('a'), 'c')
  assert.equal(error.mock.calls[0].arguments[0], 'Your drafts aren’t being saved')
})
