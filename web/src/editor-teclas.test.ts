// Las flechas del Editor: cada una mueve un cuadro (un segundo con Shift) desde donde dejó el cabezal la anterior,
// aunque la vista previa siga buscando el fotograma de la anterior. Las dos vistas, sin navegador: el monitor (`m.ir`,
// que pone el reloj al pedir) y el editor de clips en pausa (`verFrame`, que solo pinta su fotograma y no toca el
// reloj).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { irConFlecha, type Reloj } from './Monitor.tsx'

const FPS = 30
const CUADRO = 1 / FPS
const DURA = 8

function crearReloj(): Reloj {
  let t = 0
  const oyentes = new Set<() => void>()
  return {
    get: () => t,
    set(v) {
      if (v === t) return
      t = v
      for (const f of oyentes) f()
    },
    oir(f) {
      oyentes.add(f)
      return () => void oyentes.delete(f)
    }
  }
}

/**
 * Una vista previa cuyo video busca de fondo: lo pedido llega a la imagen después, y entre tanto llegan más flechas. El
 * monitor pone el reloj al pedir (`ir` de `Monitor.tsx`); el editor de clips en pausa no (`verFrame`).
 */
function vistaPrevia(reloj: Reloj, modo: 'monitor' | 'clips') {
  const pedidos: number[] = []
  return {
    pedidos,
    ir(t: number) {
      pedidos.push(t)
      if (modo === 'monitor') reloj.set(t)
    }
  }
}

const cuadros = (t: number) => Math.round(t * FPS)

for (const modo of ['monitor', 'clips'] as const) {
  test(`${modo}: 5 flechas seguidas, con la búsqueda a medias, avanzan 5 cuadros`, () => {
    const reloj = crearReloj()
    const v = vistaPrevia(reloj, modo)
    for (let i = 0; i < 5; i++) irConFlecha(reloj, CUADRO, DURA, v.ir)
    assert.deepEqual(v.pedidos.map(cuadros), [1, 2, 3, 4, 5])
    assert.equal(cuadros(reloj.get()), 5)
    assert.equal(cuadros(v.pedidos.at(-1) ?? Number.NaN), 5, 'la imagen acaba donde el reloj')
  })

  test(`${modo}: Shift ×3 avanza 3 s y ← ×10 vuelve 10 cuadros`, () => {
    const reloj = crearReloj()
    const v = vistaPrevia(reloj, modo)
    for (let i = 0; i < 3; i++) irConFlecha(reloj, 1, DURA, v.ir)
    assert.equal(cuadros(reloj.get()), 90)
    for (let i = 0; i < 10; i++) irConFlecha(reloj, -CUADRO, DURA, v.ir)
    assert.equal(cuadros(reloj.get()), 80)
    assert.equal(cuadros(v.pedidos.at(-1) ?? Number.NaN), 80)
  })

  test(`${modo}: en 0 y en el final se queda`, () => {
    const reloj = crearReloj()
    const v = vistaPrevia(reloj, modo)
    for (let i = 0; i < 3; i++) irConFlecha(reloj, -CUADRO, DURA, v.ir)
    assert.equal(reloj.get(), 0)
    for (let i = 0; i < 12; i++) irConFlecha(reloj, 1, DURA, v.ir)
    assert.equal(reloj.get(), DURA)
    irConFlecha(reloj, CUADRO, DURA, v.ir)
    assert.equal(reloj.get(), DURA)
    irConFlecha(reloj, -CUADRO, DURA, v.ir)
    assert.equal(cuadros(reloj.get()), DURA * FPS - 1)
  })
}

test('sin duración conocida, solo se para en 0', () => {
  const reloj = crearReloj()
  const v = vistaPrevia(reloj, 'clips')
  irConFlecha(reloj, 1, 0, v.ir)
  irConFlecha(reloj, 1, 0, v.ir)
  assert.equal(reloj.get(), 2)
  for (let i = 0; i < 3; i++) irConFlecha(reloj, -1, 0, v.ir)
  assert.equal(reloj.get(), 0)
})
