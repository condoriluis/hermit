import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { componentes, type Nodo } from './react-de-prueba'

/** Sin sitio, como en el navegador: leer y quitar funcionan, y guardar lanza. */
const guardado = new Map<string, string>()
let lleno = false
/** Sin permiso, el navegador lanza al nombrar el almacén: también al leer. */
let cerrado = false
const almacen = {
  getItem: (k: string) => guardado.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (lleno) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    guardado.set(k, v)
  },
  removeItem: (k: string) => void guardado.delete(k)
}
for (const nombre of ['localStorage', 'sessionStorage'])
  Object.defineProperty(globalThis, nombre, {
    get: () => {
      if (cerrado) throw new DOMException('Access is denied for this document.', 'SecurityError')
      return almacen
    }
  })
const ventana = new EventTarget()
Object.assign(globalThis, {
  window: globalThis,
  document: { body: null, visibilityState: 'visible' },
  location: { hash: '', host: 'prueba' },
  matchMedia: () => ({ matches: false }),
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  dispatchEvent: ventana.dispatchEvent.bind(ventana)
})

beforeEach(() => {
  guardado.clear()
  lleno = cerrado = false
})

const VISTO = `import { useEffect } from 'react'
import { useStored } from './AppBase'
export function Visto() {
  const [visto, setVisto] = useStored('seen', 0)
  // Como \`App\` con lo último visto de cada hilo.
  useEffect(() => { if (visto < 1) setVisto(1) }, [visto])
  return 'visto ' + visto
}`

test('con el almacén lleno, lo que se guarda desde un efecto cambia en pantalla y no la deja en blanco', async (t) => {
  lleno = true
  const { montar, jsx, Visto } = await componentes<{ Visto: unknown }>(VISTO, /^\.\/Composer$/)
  const app = montar(jsx(Visto, {}))
  t.after(app.quitar)
  assert.equal((await app.ver()).texto, 'visto 1')
  assert.equal(guardado.size, 0)
})

test('con sitio, se guarda con la clave y el formato de siempre, y se lee al volver', async (t) => {
  const { montar, jsx, Visto } = await componentes<{ Visto: unknown }>(VISTO, /^\.\/Composer$/)
  const app = montar(jsx(Visto, {}))
  t.after(app.quitar)
  assert.equal((await app.ver()).texto, 'visto 1')
  assert.deepEqual([...guardado], [['seen', '1']])
  guardado.set('seen', '5')
  const otra = montar(jsx(Visto, {}))
  t.after(otra.quitar)
  assert.equal((await otra.ver()).texto, 'visto 5')
})

for (const sinSitio of [true, false])
  test(`mandar crea el hilo ${sinSitio ? 'con el almacén lleno' : 'y recuerda la card, con sitio'}`, async (t) => {
    const mandados: unknown[] = []
    t.mock.method(globalThis, 'fetch', async (ruta: string, op?: RequestInit) => {
      if (ruta !== '/api/sessions') return new Response('{"error":"no hay"}', { status: 404 })
      mandados.push(JSON.parse(String(op?.body)))
      return Response.json({ id: 'h1' })
    })
    const { montar, jsx, NewSession } = await componentes<{ NewSession: unknown }>(
      `export { NewSession } from './AppNuevo'`,
      /^\.\/Composer$/
    )
    const card = { id: 'hermit', title: 'Hermit', icon: 'H', description: '', skill: '', etapas: [] }
    const creados: string[] = []
    const inicio = montar(
      jsx(NewSession, {
        card,
        cards: [card],
        sessions: [],
        models: [],
        onDraft() {},
        onPick() {},
        onCreated: (id: string) => creados.push(id)
      })
    )
    t.after(inicio.quitar)
    const { nodos } = await inicio.ver()
    const compositor = nodos.find((n) => n.props.onSend) as Nodo & {
      props: { onSend(texto: string, modelo: object, imagenes: string[]): Promise<unknown> }
    }
    lleno = sinSitio
    await compositor.props.onSend('hola', { model: 'm' }, [])
    assert.deepEqual(creados, ['h1'])
    assert.equal(mandados.length, 1)
    assert.equal(guardado.get('card'), sinSitio ? undefined : 'hermit')
  })

test('lo escrito en un hilo que no se pudo guardar sigue ahí al cambiar de hilo, y se dice una vez', async (t) => {
  const { toast } = await import('./Toast.tsx')
  const { guardarRespuesta, leerRespuesta } = await import('./AppBase.tsx')
  const error = t.mock.method(toast, 'error', () => {})
  const campo = (text: string) => ({ text, html: text, images: [] })
  guardarRespuesta('uno', campo('antes'))
  assert.equal(guardado.get('respuesta:uno'), JSON.stringify(campo('antes')))
  lleno = true
  guardarRespuesta('uno', campo('antes y'))
  guardarRespuesta('uno', campo('antes y después'))
  assert.equal(leerRespuesta('uno')?.text, 'antes y después')
  assert.equal(error.mock.callCount(), 1)
  lleno = false
  guardarRespuesta('uno', campo('ya cabe'))
  assert.equal(guardado.get('respuesta:uno'), JSON.stringify(campo('ya cabe')))
  lleno = true
  guardarRespuesta('uno', campo('otra vez'))
  guardarRespuesta('uno', campo(''))
  assert.equal(leerRespuesta('uno'), undefined)
  assert.equal(guardado.size, 0)
})

test('si el navegador no deja usar su almacén, se lee vacío y nada lanza', async (t) => {
  const { montar, jsx, Visto } = await componentes<{ Visto: unknown }>(VISTO, /^\.\/Composer$/)
  const { olvidar, recordado, recordar } = await import('./recordado.ts')
  cerrado = true
  assert.equal(recordar('a', '1'), false)
  assert.equal(recordado('a'), null)
  olvidar('a')
  const app = montar(jsx(Visto, {}))
  t.after(app.quitar)
  assert.equal((await app.ver()).texto, 'visto 1')
})

test('en web/src, todo lo que se guarda en el navegador pasa por `recordar`', () => {
  const carpeta = new URL('./', import.meta.url)
  const sueltos = readdirSync(carpeta, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) && f !== 'recordado.ts')
    .flatMap((f) => {
      const texto = readFileSync(new URL(f.replaceAll('\\', '/'), carpeta), 'utf8')
      // También sin `setItem`: `localStorage.clave = valor` guarda igual, y lanza igual.
      const directo = /\bsetItem\b|\b(?:local|session)Storage(?:\.\w+|\[[^\]]+\])\s*=(?!=)/g
      return [...texto.matchAll(directo)].map((m) => `${f}: ${m[0]}`)
    })
  assert.deepEqual(sueltos, [], 'usa `recordar` de recordado.ts, que no lanza con el almacén lleno')
})
