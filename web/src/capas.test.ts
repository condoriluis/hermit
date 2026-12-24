import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

/** Un documento de mentira con lo justo: quién es hijo de quién, quién está inerte y quién tiene el foco. */
class Nodo {
  inert = false
  disabled = false
  isConnected = true
  tabIndex = 0
  menuAbierto = false
  padre: Nodo | null = null
  nombre: string
  children: Nodo[]
  constructor(nombre: string, children: Nodo[] = []) {
    this.nombre = nombre
    this.children = children
    for (const h of children) h.padre = this
  }
  matches(s: string) {
    return s === ':disabled' ? this.disabled : s.split(', ').includes(this.nombre)
  }
  closest(): Nodo | null {
    return this.inert ? this : (this.padre?.closest() ?? null)
  }
  contains(o: Nodo | null): boolean {
    return !!o && (o === this || this.contains(o.padre))
  }
  querySelector(): Nodo | null {
    return this.menuAbierto ? this : null
  }
  querySelectorAll(): Nodo[] {
    return this.children
  }
  getClientRects() {
    return [1]
  }
  getAttribute() {
    return null
  }
  focus() {
    if (this.closest() || this.disabled || !this.isConnected) return
    doc.activeElement = this
    for (const f of oyentes.focusin ?? []) f({ target: this })
  }
}
type Oyente = (e: never) => void
const oyentes: Record<string, ((e: unknown) => void)[]> = {}
const boton = new Nodo('boton')
const menu = new Nodo('opcion')
const avisos = new Nodo('.hermit-toast-container')
const app = new Nodo('app', [boton, menu])
const raiz = new Nodo('root', [avisos, app])
const cuerpo = new Nodo('body', [raiz])
const doc = {
  body: cuerpo,
  activeElement: cuerpo,
  getElementById: () => raiz,
  addEventListener: (t: string, f: Oyente) => {
    oyentes[t] = [...(oyentes[t] ?? []), f as (e: unknown) => void]
  },
  removeEventListener: (t: string, f: Oyente) => {
    oyentes[t] = (oyentes[t] ?? []).filter((x) => x !== (f as unknown))
  }
}
Object.assign(globalThis, { document: doc, HTMLElement: Nodo })
const { abrirCapa, dejarVivo, devolverFoco } = await import('./capas.ts')

const tecla = (key: string, shiftKey = false) => {
  const e = {
    key,
    shiftKey,
    defaultPrevented: false,
    parada: false,
    preventDefault() {
      e.defaultPrevented = true
    },
    stopPropagation() {
      e.parada = true
    }
  }
  for (const f of oyentes.keydown ?? []) f(e)
  return e
}
/** Un diálogo con dos botones, ya en la página. */
function dialogo(nombre: string, suTecla?: (e: KeyboardEvent) => void) {
  const uno = new Nodo('uno')
  const dos = new Nodo('dos')
  const fondo = new Nodo(nombre, [uno, dos])
  cuerpo.children.push(fondo)
  let cierres = 0
  const quitar = abrirCapa({ fondo: fondo as unknown as HTMLElement, escape: () => cierres++, tecla: suTecla })
  return { uno, dos, fondo, quitar, cierres: () => cierres }
}
/** Un aviso con dos botones, dentro de la página y con algo al lado, como el de «Deshacer» en Imágenes. */
function aviso() {
  const deshacer = new Nodo('deshacer')
  const cerrar = new Nodo('cerrar')
  const caja = new Nodo('aviso', [deshacer, cerrar])
  const galeria = new Nodo('galeria')
  const pagina = new Nodo('pagina', [galeria, caja])
  pagina.padre = app
  app.children.push(pagina)
  const olvidar = dejarVivo(caja as unknown as HTMLElement)
  return { deshacer, cerrar, caja, galeria, pagina, olvidar }
}
const foco = (n: Nodo) => devolverFoco(n as unknown as HTMLElement)

beforeEach(() => {
  cuerpo.children = [raiz]
  app.children = [boton, menu]
  doc.activeElement = cuerpo
  boton.disabled = false
  menu.isConnected = true
})

test('con un diálogo abierto lo de detrás queda inerte, y los avisos no', () => {
  const d = dialogo('d')
  assert.deepEqual([app.inert, avisos.inert, raiz.inert, d.fondo.inert], [true, false, false, false])
  d.quitar()
  assert.equal(app.inert, false)
  assert.equal(oyentes.keydown.length, 0)
})

test('apilados: manda el de arriba, aunque se cierren sin orden', () => {
  const a = dialogo('a')
  const b = dialogo('b')
  assert.deepEqual([a.fondo.inert, b.fondo.inert], [true, false])
  tecla('Escape')
  assert.deepEqual([a.cierres(), b.cierres()], [0, 1])
  a.quitar()
  assert.equal(app.inert, true, 'sigue abierto el otro')
  b.quitar()
  assert.equal(app.inert, false)
})

test('Escape es del diálogo y no llega a los atajos de la app; con un menú abierto dentro, es del menú', () => {
  const d = dialogo('d')
  assert.equal(tecla('Escape').parada, true)
  assert.equal(d.cierres(), 1)
  d.fondo.menuAbierto = true
  assert.equal(tecla('Escape').parada, false)
  assert.equal(d.cierres(), 1)
  d.fondo.menuAbierto = false
  d.quitar()
})

test('con un diálogo abierto no corren los atajos de la app: Supr no borra el clip de detrás', () => {
  const d = dialogo('d')
  for (const k of ['Delete', 's', 'k']) {
    const e = tecla(k)
    assert.deepEqual([k, e.parada, e.defaultPrevented], [k, true, false])
  }
  d.quitar()
  assert.equal(tecla('Delete').parada, false)
})

test('Tab da la vuelta dentro del diálogo', () => {
  const d = dialogo('d')
  d.dos.focus()
  tecla('Tab')
  assert.equal(doc.activeElement, d.uno)
  tecla('Tab', true)
  assert.equal(doc.activeElement, d.dos)
  // En medio, lo mueve el navegador.
  assert.equal(tecla('Tab', true).defaultPrevented, false)
  d.quitar()
})

test('un aviso con botones sigue a mano con un diálogo abierto, y lo que tiene al lado no', () => {
  const v = aviso()
  const d = dialogo('d')
  assert.deepEqual(
    [app, v.pagina, v.caja, boton, v.galeria].map((n) => n.inert),
    [false, false, false, true, true]
  )
  v.olvidar()
  assert.deepEqual([app.inert, boton.inert], [true, false], 'sin aviso, queda inerte la página entera')
  d.quitar()
  assert.deepEqual([app.inert, v.galeria.inert], [false, false])
})

test('un aviso que llega con el diálogo ya abierto (borrar desde el visor) también queda a mano', () => {
  const d = dialogo('d')
  const v = aviso()
  v.deshacer.focus()
  assert.equal(doc.activeElement, v.deshacer)
  assert.equal(v.galeria.inert, true)
  v.olvidar()
  d.quitar()
})

test('Tab va del diálogo al aviso y de vuelta, sin pasar por la página', () => {
  const v = aviso()
  const d = dialogo('d')
  const pasos: [Nodo, boolean, Nodo][] = [
    [d.dos, false, v.deshacer],
    [v.cerrar, false, d.uno],
    [d.uno, true, v.cerrar],
    [v.deshacer, true, d.dos]
  ]
  for (const [de, atras, a] of pasos) {
    de.focus()
    tecla('Tab', atras)
    assert.equal((doc.activeElement as Nodo).nombre, a.nombre)
  }
  // Sin foco en ninguno, se entra por el diálogo.
  doc.activeElement = cuerpo
  tecla('Tab')
  assert.equal(doc.activeElement, d.uno)
  v.olvidar()
  d.quitar()
})

test('de un grupo de opciones, Tab solo para en la marcada: la última sin marcar no es el borde', () => {
  const d = dialogo('d')
  const marcada = Object.assign(new Nodo('radio'), { name: 'video' })
  const form = { querySelectorAll: () => [marcada] }
  const suelta = Object.assign(new Nodo('input[type="radio"]:not(:checked)'), { name: 'video', form })
  d.fondo.children = [d.uno, marcada, suelta]
  for (const n of d.fondo.children) n.padre = d.fondo
  marcada.focus()
  tecla('Tab')
  assert.equal(doc.activeElement, d.uno)
  d.quitar()
})

test('las demás teclas son solo de la capa de arriba: Ctrl+Z con «Usar en video» sobre el visor no deshace', () => {
  const dichas: string[] = []
  const visor = dialogo('visor', (e) => dichas.push(`visor ${e.key}`))
  assert.equal(tecla('ArrowRight').parada, true)
  const usar = dialogo('usar')
  tecla('ArrowRight')
  tecla('z')
  usar.quitar()
  tecla('z')
  // Escape y Tab ya los lleva la pila.
  tecla('Escape')
  tecla('Tab')
  assert.deepEqual(dichas, ['visor ArrowRight', 'visor z'])
  visor.quitar()
})

test('al cerrar, el foco vuelve a quien lo abrió; si era una opción de un menú que ya no está, al anterior', async () => {
  boton.focus()
  menu.focus()
  doc.activeElement = cuerpo
  foco(menu)
  await Promise.resolve()
  assert.equal(doc.activeElement, menu)
  menu.isConnected = false
  doc.activeElement = cuerpo
  foco(menu)
  await Promise.resolve()
  assert.equal(doc.activeElement, boton)
})

test('si otro tomó el foco mientras se cerraba, se queda con él', async () => {
  const otro = new Nodo('otro')
  boton.focus()
  foco(boton)
  otro.focus()
  await Promise.resolve()
  assert.equal(doc.activeElement, otro)
})
