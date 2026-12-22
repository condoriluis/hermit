import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  bibliotecaVacia,
  cuentaDeForma,
  FORMA_INICIAL,
  plegarCompositor,
  textoImagenes,
  totalBiblioteca
} from './estudio-imagenes-cabecera.ts'

test('el total suma las del estudio y las de los chats, y espera a las dos', () => {
  assert.equal(totalBiblioteca(70, 9), 79)
  assert.equal(totalBiblioteca(0, 0), 0)
  assert.equal(totalBiblioteca(undefined, 9), undefined)
  assert.equal(totalBiblioteca(70, undefined), undefined)
})

test('el texto del total va en singular o en plural', () => {
  assert.equal(textoImagenes(0), '0 imágenes')
  assert.equal(textoImagenes(1), '1 imagen')
  assert.equal(textoImagenes(4), '4 imágenes')
  assert.equal(textoImagenes(1600), `${(1600).toLocaleString('es-419')} imágenes`)
})

test('la biblioteca está vacía solo cuando ya se sabe que no hay nada', () => {
  assert.equal(bibliotecaVacia({ estudio: 0, pedidos: 0, chats: 0 }), true)
  // Mientras una de las dos fuentes no ha respondido, no se sabe: no se enseña la portada.
  assert.equal(bibliotecaVacia({ estudio: undefined, pedidos: 0, chats: 0 }), false)
  assert.equal(bibliotecaVacia({ estudio: 0, pedidos: 0, chats: undefined }), false)
  // Un pedido en curso ya ocupa una celda.
  assert.equal(bibliotecaVacia({ estudio: 0, pedidos: 1, chats: 0 }), false)
  assert.equal(bibliotecaVacia({ estudio: 1, pedidos: 0, chats: 0 }), false)
  assert.equal(bibliotecaVacia({ estudio: 0, pedidos: 0, chats: 2 }), false)
})

test('la sección de los chats empieza en «Todas»', () => {
  assert.equal(FORMA_INICIAL, 'todas')
})

test('la cuenta de los chats concuerda en número con la forma', () => {
  assert.equal(cuentaDeForma(1, 'todas'), '1 imagen')
  assert.equal(cuentaDeForma(4, 'todas'), '4 imágenes')
  assert.equal(cuentaDeForma(1, 'vertical'), '1 imagen vertical')
  assert.equal(cuentaDeForma(4, 'vertical'), '4 imágenes verticales')
  assert.equal(cuentaDeForma(1, 'horizontal'), '1 imagen horizontal')
  assert.equal(cuentaDeForma(2, 'horizontal'), '2 imágenes horizontales')
  assert.equal(cuentaDeForma(1, 'cuadrada'), '1 imagen cuadrada')
  assert.equal(cuentaDeForma(0, 'cuadrada'), '0 imágenes cuadradas')
})

test('el compositor se pliega al pasar el umbral y solo se despliega arriba del todo', () => {
  assert.equal(plegarCompositor(false, 0, 100), false)
  assert.equal(plegarCompositor(false, 100, 100), false)
  assert.equal(plegarCompositor(false, 101, 100), true)
  // Plegado, sigue así aunque el scroll baje del umbral (al plegarse, la página se acorta): solo arriba se abre.
  assert.equal(plegarCompositor(true, 40, 100), true)
  assert.equal(plegarCompositor(true, 0, 100), false)
})
