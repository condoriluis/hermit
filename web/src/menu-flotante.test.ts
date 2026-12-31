import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

/** Lo justo de un elemento: quién lo contiene y si tiene el foco. */
class Nodo {
  padre: Nodo | null
  constructor(padre: Nodo | null = null) {
    this.padre = padre
  }
  contains(o: Nodo | null): boolean {
    return !!o && (o === this || this.contains(o.padre))
  }
  matches() {
    return true
  }
  focus() {
    foco = this
  }
}
let foco: Nodo | null = null
const oyentes: Record<string, (e: unknown) => void> = {}
Object.assign(globalThis, {
  document: {
    addEventListener: (t: string, f: (e: unknown) => void) => {
      oyentes[t] = f
    },
    removeEventListener: (t: string) => {
      delete oyentes[t]
    }
  }
})
const { anotarMenu, lugarDeMenu } = await import('./menu-flotante.ts')

const quitar: (() => void)[] = []
afterEach(() => {
  for (const q of quitar.splice(0)) q()
  assert.deepEqual(Object.keys(oyentes), [], 'sin menús no se queda escuchando')
})
function abrir(ancla: Nodo, menu: Nodo) {
  const m = { cierres: 0 }
  const q = anotarMenu({
    ancla: () => ancla as unknown as HTMLElement,
    menu: () => menu as unknown as HTMLElement,
    cerrar: () => {
      m.cierres++
      quitar.splice(quitar.indexOf(q), 1)
      q()
    }
  })
  quitar.push(q)
  return m
}
const pulsarEscape = () => {
  const e = {
    key: 'Escape',
    defaultPrevented: false,
    parada: false,
    preventDefault() {},
    stopPropagation() {
      e.parada = true
    }
  }
  oyentes.keydown?.(e)
  return e
}

test('un menú abierto dentro de otro: el clic y el primer Escape en él no cierran el de fuera', () => {
  const [boton, panel] = [new Nodo(), new Nodo()]
  const botonDentro = new Nodo(panel)
  // Su lista cuelga de otro sitio de la página, no del panel.
  const lista = new Nodo()
  const fuera = abrir(boton, panel)
  const dentro = abrir(botonDentro, lista)
  oyentes.pointerdown({ target: new Nodo(lista) })
  assert.deepEqual([fuera.cierres, dentro.cierres], [0, 0])
  assert.equal(pulsarEscape().parada, true)
  assert.deepEqual([fuera.cierres, dentro.cierres], [0, 1])
  assert.equal(foco, botonDentro)
  pulsarEscape()
  assert.equal(fuera.cierres, 1)
  assert.equal(foco, boton)
})

test('un clic en el panel cierra solo el de dentro; uno fuera, los dos; uno en su botón, ninguno', () => {
  const [boton, panel] = [new Nodo(), new Nodo()]
  const fuera = abrir(boton, panel)
  const uno = abrir(new Nodo(panel), new Nodo())
  oyentes.pointerdown({ target: panel })
  assert.deepEqual([fuera.cierres, uno.cierres], [0, 1])
  oyentes.pointerdown({ target: boton })
  assert.equal(fuera.cierres, 0)
  const dos = abrir(new Nodo(panel), new Nodo())
  oyentes.pointerdown({ target: new Nodo() })
  assert.deepEqual([fuera.cierres, dos.cierres], [1, 1])
})

const VENTANA = { ancho: 900, alto: 600 }
test('«Uso»: encima del compositor, sin pasar de su izquierda ni salirse de la ventana', () => {
  const uso = { alto: 520, derecha: true }
  // El chat de 380 px en una ventana de 900×600: no pisa la línea de tiempo, que acaba en 520.
  assert.deepEqual(lugarDeMenu({ left: 537, top: 474, right: 835, bottom: 584 }, 320, uso, VENTANA), {
    abajo: false,
    izquierda: 537,
    ancho: 320,
    max: 458,
    borde: 134
  })
  // Más estrecha que la tarjeta: se encoge.
  const chica = lugarDeMenu({ left: 0, top: 270, right: 300, bottom: 380 }, 320, uso, { ancho: 300, alto: 400 })
  assert.deepEqual([chica.izquierda, chica.ancho, chica.max], [12, 276, 254])
})

test('hacia arriba si cabe; si no, donde haya más sitio, y nunca más alto que ese sitio', () => {
  const boton = (top: number, left = 40) => ({ left, top, right: left + 100, bottom: top + 28 })
  assert.equal(lugarDeMenu(boton(500), 280, {}, VENTANA).abajo, false)
  assert.deepEqual(lugarDeMenu(boton(100), 280, {}, VENTANA), {
    abajo: true,
    izquierda: 40,
    ancho: 280,
    max: 360,
    borde: 136
  })
  assert.equal(lugarDeMenu(boton(180), 280, {}, { ancho: 600, alto: 400 }).max, 176)
  // En una página, hacia abajo desde que hay sitio para unas cuantas opciones.
  assert.equal(lugarDeMenu(boton(330), 280, { abajo: true }, VENTANA).abajo, true)
  assert.equal(lugarDeMenu(boton(500), 280, { abajo: true }, VENTANA).abajo, false)
  // Pegado a la derecha, se corre hacia dentro.
  assert.equal(lugarDeMenu(boton(500, 850), 280, {}, VENTANA).izquierda, 608)
})
