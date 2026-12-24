import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  AJUSTES_VACIOS,
  alternarPalabra,
  conTitulo,
  cuadroVecino,
  limitarTamano,
  portadaDelFormato,
  palabrasDe,
  posicionDesdePuntero,
  rangoResaltado,
  resaltarDe,
  restablecer,
  zonaDe
} from './portada-titulo.ts'

/* El título de la portada desde un cuadro (Spec 15.B.2): las cuentas del diálogo, sin React ni navegador. */

const vertical = zonaDe(false)

test('la zona del título es la de PORTADA.md: 300–1350 × 120–860, o la mitad izquierda en horizontal', () => {
  assert.deepEqual(vertical, { arriba: 300, abajo: 1350, izquierda: 120, derecha: 860 })
  assert.deepEqual(zonaDe(true), { arriba: 64, abajo: 656, izquierda: 64, derecha: 640 })
})

test('arrastrar el título lo deja dentro de la zona: el centro del bloque se vuelve su posición', () => {
  // Un bloque de 300 px de alto en la zona de 1050: sobran 750.
  assert.equal(posicionDesdePuntero(825, 300, vertical), 0.5)
  assert.equal(posicionDesdePuntero(450, 300, vertical), 0)
  assert.equal(posicionDesdePuntero(1200, 300, vertical), 1)
  // Fuera de la zona, al borde; nunca fuera.
  assert.equal(posicionDesdePuntero(0, 300, vertical), 0)
  assert.equal(posicionDesdePuntero(1920, 300, vertical), 1)
  assert.equal(posicionDesdePuntero(600, 300, vertical), 0.2)
  // Si el bloque llena la zona, no hay a dónde moverlo: centrado.
  assert.equal(posicionDesdePuntero(400, 1200, vertical), 0.5)
})

test('el tamaño queda entre sus límites y, si el bloque no cabe en la zona, baja hasta que cabe', () => {
  assert.equal(limitarTamano(500, undefined, vertical), 280)
  assert.equal(limitarTamano(10, undefined, vertical), 40)
  assert.equal(limitarTamano(150.6, undefined, vertical), 151)
  // Medido a 200 px, el bloque ocupa 1400 de alto: a 200 no cabe en los 1050 de la zona.
  assert.equal(limitarTamano(200, { px: 200, alto: 1400 }, vertical), 150)
  // Si cabe, se queda como está.
  assert.equal(limitarTamano(120, { px: 200, alto: 1400 }, vertical), 120)
  // En horizontal la zona mide 592.
  assert.equal(limitarTamano(200, { px: 100, alto: 400 }, zonaDe(true)), 148)
  // La palabra más ancha tampoco sale de la zona: medida a 100 px ocupa 400 y la zona horizontal tiene 576 de ancho,
  // menos un 5 % de holgura (547).
  assert.equal(limitarTamano(150, { px: 100, alto: 100, palabra: 400 }, zonaDe(true)), 136)
  assert.equal(limitarTamano(120, { px: 100, alto: 100, palabra: 400 }, zonaDe(true)), 120)
})

test('las palabras del título, y el resaltado como el script lo busca', () => {
  assert.deepEqual(
    palabrasDe(' Nadie  lo vio ').map((p) => p.texto),
    ['Nadie', 'lo', 'vio']
  )
  assert.deepEqual(rangoResaltado('Nadie lo vio venir', 'LO VIO'), [1, 2])
  assert.equal(rangoResaltado('Nadie lo vio venir', 'nada'), null)
  assert.equal(rangoResaltado('Nadie lo vio venir', ''), null)
  assert.equal(resaltarDe('Nadie  lo vio venir', [1, 2]), 'lo vio')
  assert.equal(resaltarDe('Nadie lo vio', null), '')
})

test('un clic en una palabra la resalta, alarga el tramo o lo acorta', () => {
  assert.deepEqual(alternarPalabra(null, 2), [2, 2])
  assert.equal(alternarPalabra([2, 2], 2), null)
  assert.deepEqual(alternarPalabra([2, 2], 4), [2, 4])
  assert.deepEqual(alternarPalabra([2, 4], 0), [0, 4])
  assert.deepEqual(alternarPalabra([0, 4], 0), [1, 4])
  assert.deepEqual(alternarPalabra([1, 4], 4), [1, 3])
  // En medio del tramo: solo esa.
  assert.deepEqual(alternarPalabra([1, 4], 2), [2, 2])
})

test('al cambiar el texto, el resaltado sigue si sus palabras siguen; si no, se quita', () => {
  const a = { ...AJUSTES_VACIOS, titulo: 'Nadie lo vio', resaltar: 'vio' }
  assert.equal(conTitulo(a, 'Nadie lo vio venir').resaltar, 'vio')
  assert.equal(conTitulo(a, 'Nadie lo sabe').resaltar, '')
  assert.equal(conTitulo(a, 'Nadie lo sabe').titulo, 'Nadie lo sabe')
})

test('«Restablecer» vuelve al título del agente con el aspecto de siempre, en el mismo cuadro', () => {
  const editado = {
    ...AJUSTES_VACIOS,
    propuesto: 'Lo que nadie vio',
    titulo: 'Otro',
    t: 4,
    color: 'gold',
    tamano: 200,
    posicion: 0.1,
    contorno: 0,
    sombra: 0,
    resaltar: 'Otro'
  }
  assert.deepEqual(restablecer(editado), {
    ...editado,
    titulo: 'Lo que nadie vio',
    tamano: null,
    posicion: 0.5,
    contorno: 0.09,
    sombra: 0.6,
    resaltar: ''
  })
})

test('paso a paso por cuadros: uno con las flechas, un segundo con Shift, sin salir del video', () => {
  assert.equal(cuadroVecino(1, 30, 1, 10), 31 / 30)
  assert.equal(cuadroVecino(1, 30, -30, 10), 0)
  assert.equal(cuadroVecino(0, 30, -1, 10), 0)
  // El último cuadro que se ve es el de antes del final.
  assert.equal(cuadroVecino(9.99, 30, 30, 10), 299 / 30)
  // Cae siempre en un cuadro.
  assert.equal(cuadroVecino(1.01, 30, 0, 10), 1)
  assert.equal(cuadroVecino(1.01, 25, 1, 10), 1.04)
})

test('la portada sigue al formato de salida que el Editor tiene ahora, no al que trajo el GET', () => {
  const vieja = { existe: true, url: '/api/recortes/portada?sesion=a&v=1', vertical: true }
  assert.deepEqual(portadaDelFormato(vieja, 'horizontal'), { ...vieja, vertical: false })
  // 1:1 sale como el servidor la trata: no es vertical, así que es la miniatura de 1280×720.
  assert.equal(portadaDelFormato(vieja, 'cuadrado')?.vertical, false)
  assert.equal(portadaDelFormato({ existe: false, vertical: false }, 'vertical')?.vertical, true)
  // Sin formato elegido manda el del servidor (el que sacó del video).
  assert.equal(portadaDelFormato(vieja, undefined), vieja)
  assert.equal(portadaDelFormato(undefined, 'vertical'), undefined)
  // Si no cambia nada, el mismo objeto: no repinta.
  assert.equal(portadaDelFormato(vieja, 'vertical'), vieja)
})
