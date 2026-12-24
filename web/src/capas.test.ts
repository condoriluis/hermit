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
const { abrirCapa, devolverFoco, lugarDeMenu } = await import('./capas.ts')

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
function dialogo(nombre: string) {
  const uno = new Nodo('uno')
  const dos = new Nodo('dos')
  const fondo = new Nodo(nombre, [uno, dos])
  cuerpo.children.push(fondo)
  let cierres = 0
  const quitar = abrirCapa({ fondo: fondo as unknown as HTMLElement, escape: () => cierres++ })
  return { uno, dos, fondo, quitar, cierres: () => cierres }
}
const foco = (n: Nodo) => devolverFoco(n as unknown as HTMLElement)

beforeEach(() => {
  cuerpo.children = [raiz]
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

test('un menú no se sale de la ventana ni por la izquierda ni por arriba', () => {
  const uso = { ancho: 320, comodo: 520 }
  // El chat de 380 px en una ventana de 900×600: junto al borde del compositor, no sobre la línea de tiempo.
  assert.deepEqual(lugarDeMenu({ left: 537, top: 474, right: 835, bottom: 584 }, uso, { ancho: 900, alto: 600 }), {
    izquierda: 537,
    ancho: 320,
    max: 454,
    abajo: 134
  })
  // Más estrecha que el menú: se encoge.
  const chica = lugarDeMenu({ left: 0, top: 270, right: 300, bottom: 380 }, uso, { ancho: 300, alto: 400 })
  assert.deepEqual([chica.izquierda, chica.ancho, chica.max], [12, 276, 250])
  // Pegado arriba, sale hacia abajo.
  const alta = lugarDeMenu({ left: 40, top: 50, right: 400, bottom: 80 }, uso, { ancho: 900, alto: 600 })
  assert.deepEqual([alta.arriba, alta.abajo, alta.max], [88, undefined, 500])
})
