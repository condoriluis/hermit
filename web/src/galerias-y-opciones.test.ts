import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

/**
 * Lo que hace que las galerías, las publicaciones y Opciones quepan en cualquier ancho (Spec 19): las filas bajan de línea
 * en vez de empujar, y cada página mira su propio ancho y no el de la ventana.
 */
const leer = (f: string) => readFileSync(join(import.meta.dirname, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const [piezas, modelos, opciones, redes, facebook] = [
  'Piezas.css',
  'Modelos3D.css',
  'Opciones.css',
  'Redes.css',
  'FacebookPreview.css'
].map(leer)

/** Las declaraciones de la primera regla con ese selector exacto. */
function regla(css: string, selector: string) {
  const con = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].trim() === selector)
  assert.ok(con, `falta la regla «${selector}»`)
  return con[2]
}

test('la cabecera es una sola para las galerías y Modelos 3D, y sus acciones bajan de línea', () => {
  assert.match(regla(piezas, '.galeria-head, .m3d-cabeza'), /flex-wrap: wrap/)
  assert.match(regla(piezas, '.galeria-head > :first-child, .m3d-cabeza > :first-child'), /flex: 1 1 280px/)
  assert.match(regla(piezas, '.galeria-acciones'), /flex-wrap: wrap/)
})

test('las galerías llegan a 1920 px; Opciones, que se lee, se queda en 1060', () => {
  assert.match(regla(piezas, '.galeria-dentro'), /max-width: 1920px/)
  assert.match(modelos, /\.m3d > [^{]*\{ width: 100%; max-width: 1920px/)
  assert.match(regla(opciones, '.opciones-dentro'), /max-width: 1060px/)
})

test('una fila de Opciones le guarda 200 px al nombre y lo que no cabe baja', () => {
  assert.match(regla(opciones, '.fila'), /flex-wrap: wrap/)
  assert.match(regla(opciones, '.fila-nombre'), /flex: 1 1 200px/)
  assert.match(regla(opciones, '.opcion-fila'), /flex-wrap: wrap/)
  assert.match(regla(opciones, '.grupo-titulo'), /flex-wrap: wrap/)
  assert.match(regla(redes, '.redes-cabeza'), /flex-wrap: wrap/)
})

test('lo que va suelto en un panel, sin fila, no toca su borde', () => {
  assert.match(regla(opciones, '.panel > p, .cuentas-red > :is(p, .fila-extra)'), /padding: 14px 16px/)
  assert.match(regla(opciones, '.item.fila'), /justify-content: flex-start/)
  const tsx = readFileSync(join(import.meta.dirname, 'Redes.tsx'), 'utf8')
  assert.match(tsx, /<form className="item fila-extra"/)
  assert.doesNotMatch(tsx, /<form className="item red"/)
})

test('Opciones y Modelos 3D miran su ancho, no el de la ventana, y solo con los pasos comunes', () => {
  assert.doesNotMatch(opciones, /@media/)
  // En Modelos 3D, `@media` es solo para la ficha, que es una ventana sobre la app.
  const media = modelos.slice(modelos.indexOf('@media'))
  assert.doesNotMatch(media, /m3d-(cabeza|busca|barra|tipos|orden|teclas)/)
  const pasos = [...(opciones + modelos).matchAll(/@container[^{]*?(\d+)px/g)].map((m) => Number(m[1]))
  assert.ok(pasos.length >= 3)
  assert.deepEqual(
    pasos.filter((p) => ![480, 720, 960].includes(p)),
    []
  )
})

test('la tira de secciones de Opciones desvanece el borde donde hay más', () => {
  assert.match(opciones, /animation-timeline: scroll\(self inline\)/)
  assert.match(opciones, /mask-image: linear-gradient\(to right, transparent, #000 var\(--mas-izq\)/)
  assert.match(opciones, /\.opciones-nav-item\.on \{ scroll-initial-target: nearest;/, 'la elegida, a la vista')
})

test('el texto recortado de un post no lleva relleno abajo: por ahí asomaba media línea', () => {
  const texto = regla(facebook, '.fb-previa.compacta .fb-previa-texto')
  assert.match(texto, /line-clamp: 2/)
  assert.match(texto, /padding: 0;/)
  assert.doesNotMatch(facebook, /compacta[^{}]*\.fb-previa-texto \{[^}]*padding-bottom/)
})

test('el título de un video va solo en su renglón: el estilo, fuera de él', () => {
  const tsx = readFileSync(join(import.meta.dirname, 'MisVideos.tsx'), 'utf8')
  assert.match(tsx, /<span className="pieza-titulo">\{video\.titulo\}<\/span>/)
  assert.match(tsx, /<span className="pieza-titulo video-estilo"/)
})
