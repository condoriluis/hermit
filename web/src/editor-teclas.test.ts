// Las flechas del Editor: cada una mueve un cuadro (un segundo con Shift) desde donde dejó el cabezal la anterior,
// aunque la vista previa siga buscando el fotograma de la anterior. El atajo es el de `Editor.tsx`: ir al reloj ± el
// paso. En el editor de clips en pausa, `ir` es `verFrame` (`RecortesClip.tsx`), que pasa por `verEnPausa`: pinta el
// fotograma (aquí queda pendiente, como un video que busca) y le da el segundo al reloj (`onTiempo`). En el monitor,
// `m.ir` pone el reloj al pedir.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { verEnPausa } from './reproduccion-clips.ts'

const FPS = 30
const CUADRO = 1 / FPS
const DURA = 8

function crearReloj() {
  let t = 0
  return {
    get: () => t,
    set(v: number) {
      t = v
    }
  }
}

type Reloj = ReturnType<typeof crearReloj>

/** La vista previa y su `ir`: lo pedido llega a la imagen después, cuando acaba de buscar. */
function vistaPrevia(reloj: Reloj, modo: 'monitor' | 'clips') {
  const pintados: number[] = []
  const ir =
    modo === 'clips'
      ? (t: number) => verEnPausa(t, DURA, (s) => pintados.push(s), reloj.set)
      : (t: number) => {
          const s = Math.max(0, Math.min(t, DURA))
          reloj.set(s)
          pintados.push(s)
        }
  return { pintados, ir }
}

/** El atajo de `Editor.tsx`: ←/→ un cuadro, con Shift un segundo, desde el reloj. */
const flecha = (reloj: Reloj, ir: (t: number) => void, derecha: boolean, shift = false) =>
  ir(reloj.get() + (derecha ? 1 : -1) * (shift ? 1 : CUADRO))

const cuadros = (t: number) => Math.round(t * FPS)
const ultimo = (xs: number[]) => xs.at(-1) ?? Number.NaN

for (const modo of ['monitor', 'clips'] as const) {
  test(`${modo}: 5 flechas seguidas, con la búsqueda a medias, avanzan 5 cuadros`, () => {
    const reloj = crearReloj()
    const v = vistaPrevia(reloj, modo)
    for (let i = 0; i < 5; i++) flecha(reloj, v.ir, true)
    assert.deepEqual(v.pintados.map(cuadros), [1, 2, 3, 4, 5])
    assert.equal(cuadros(reloj.get()), 5)
  })

  test(`${modo}: Shift ×3 avanza 3 s y ← ×10 vuelve 10 cuadros`, () => {
    const reloj = crearReloj()
    const v = vistaPrevia(reloj, modo)
    for (let i = 0; i < 3; i++) flecha(reloj, v.ir, true, true)
    assert.equal(cuadros(reloj.get()), 90)
    for (let i = 0; i < 10; i++) flecha(reloj, v.ir, false)
    assert.equal(cuadros(reloj.get()), 80)
    assert.equal(cuadros(ultimo(v.pintados)), 80, 'la imagen acaba donde el reloj')
  })

  test(`${modo}: en 0 y en el final se queda`, () => {
    const reloj = crearReloj()
    const v = vistaPrevia(reloj, modo)
    for (let i = 0; i < 3; i++) flecha(reloj, v.ir, false)
    assert.equal(reloj.get(), 0)
    for (let i = 0; i < 12; i++) flecha(reloj, v.ir, true, true)
    assert.equal(reloj.get(), DURA)
    flecha(reloj, v.ir, true)
    assert.equal(reloj.get(), DURA)
    flecha(reloj, v.ir, false)
    assert.equal(cuadros(reloj.get()), DURA * FPS - 1)
  })
}

test('la barra de progreso de los clips: el reloj va donde la imagen y la flecha sigue de ahí', () => {
  const reloj = crearReloj()
  const v = vistaPrevia(reloj, 'clips')
  v.ir(0.5 * DURA) // `irAlProgreso`: la mitad de la barra
  assert.equal(reloj.get(), 4)
  flecha(reloj, v.ir, true)
  assert.equal(cuadros(ultimo(v.pintados)), 121)
  assert.equal(cuadros(reloj.get()), 121)
})

test('una orden del Editor (tramo o marca) pinta su fotograma sin tocar el reloj', () => {
  const reloj = crearReloj()
  reloj.set(2)
  const pintados: number[] = []
  verEnPausa(1.5, DURA, (s) => pintados.push(s))
  assert.deepEqual(pintados, [1.5])
  assert.equal(reloj.get(), 2)
})
