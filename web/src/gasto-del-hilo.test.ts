import assert from 'node:assert/strict'
import test from 'node:test'
import { ponerIdioma } from '../../shared/idioma.ts'
import type { Resumen } from './eventos.ts'
import { gastoDelHilo } from './gasto-del-hilo.ts'

const nada: Resumen = { cost: 0, read: 0, out: 0, ms: 0, sinCosto: 0, flowVideos: 0, flowCreditos: 0 }
const todo: Resumen = {
  ...nada,
  cost: 1.234,
  read: 1_500_000,
  out: 42_000,
  ms: 125_000,
  flowVideos: 2,
  flowCreditos: 20
}

test('un hilo que aún no gastó no enseña nada, ni un botón vacío', () => {
  assert.deepEqual(gastoDelHilo(nada), [])
})

test('el gasto va en su orden: tiempo, costo, Flow y tokens', () => {
  assert.deepEqual(
    gastoDelHilo(todo).map((d) => [d.nombre, d.valor, d.suelto ?? d.valor]),
    [
      ['Tiempo de trabajo', '2 min 5 s', '2 min 5 s'],
      ['Costo', '$1.23', '$1.23'],
      ['Google Flow', '20 créditos', '20 créditos de Flow'],
      ['Tokens leídos', '1.5 M', '1.5 M tokens leídos'],
      ['Tokens escritos', '42 k', '42 k tokens escritos']
    ]
  )
})

test('un turno sin costo deja el total en «lo menos que costó», y lo explica', () => {
  const [uno] = gastoDelHilo({ ...nada, sinCosto: 1 })
  assert.equal(uno.valor, '≥ $0.00')
  assert.match(uno.nota ?? '', /^Sin contar un turno sin costo/)
  assert.match(gastoDelHilo({ ...todo, sinCosto: 3 })[1].nota ?? '', /^Sin contar 3 turnos sin costo/)
  assert.equal(gastoDelHilo(todo)[1].nota, undefined)
})

test('el botón lleva el costo; sin costo, lo primero que haya', () => {
  const enBoton = (r: Resumen) =>
    gastoDelHilo(r)
      .filter((d) => d.enBoton)
      .map((d) => d.nombre)
  assert.deepEqual(enBoton(todo), ['Costo'])
  assert.deepEqual(enBoton({ ...nada, ms: 9000, out: 10 }), ['Tiempo de trabajo'])
  assert.deepEqual(enBoton({ ...nada, out: 10 }), ['Tokens escritos'])
})

test('en inglés sale igual, y el botón sigue llevando el costo', (t) => {
  t.after(() => ponerIdioma('es-419'))
  ponerIdioma('en')
  const datos = gastoDelHilo({ ...todo, sinCosto: 1, flowCreditos: 1 })
  assert.deepEqual(
    datos.map((d) => d.nombre),
    ['Working time', 'Cost', 'Google Flow', 'Tokens read', 'Tokens written']
  )
  assert.equal(datos[2].valor, '1 credit')
  assert.match(datos[1].nota ?? '', /^Not counting one turn with no cost/)
  assert.deepEqual(
    datos.filter((d) => d.enBoton).map((d) => d.nombre),
    ['Cost']
  )
})
