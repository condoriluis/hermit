import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mensaje, primeraLinea } from './errores.ts'

/*
 * Las copias que había antes de `errores.ts` (Spec 3), tal cual, para comprobar que lo nuevo escribe lo mismo.
 */
const antes = {
  // server/sessions.ts, web/src/Composer.tsx… (≈130 sitios)
  conString: (e: unknown) => (e instanceof Error ? e.message : String(e)),
  // server/flow/pagina.ts, web/src/Timeline.tsx… (dentro de `${…}`)
  enPlantilla: (e: unknown) => `${e instanceof Error ? e.message : e}`,
  // server/flow/index.ts, server/voz/index.ts, server/voz/apis.ts
  primeraLineaString: (e: unknown) => String(e instanceof Error ? e.message : e).split('\n')[0],
  // server/redes/index.ts, server/ideas/index.ts
  primeraLineaParen: (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n')[0],
  // web/src/Musica.tsx, web/src/MisImagenes.tsx, server/youtube.ts
  conOtro: (e: unknown, otro: string) => (e instanceof Error ? e.message : otro),
  // server/comunidad.ts, server/redactar.ts
  conVacio: (e: unknown) => (e instanceof Error ? e.message : '')
}

class ErrorPropio extends Error {}

const entradas: [string, unknown][] = [
  ['Error', new Error('falló')],
  ['Error de varios renglones', new Error('uno\ndos\ntres')],
  ['Error sin texto', new Error('')],
  ['subclase de Error', new ErrorPropio('propio')],
  ['TypeError', new TypeError('mal tipo')],
  ['texto', 'texto suelto'],
  ['texto de varios renglones', 'a\nb'],
  ['texto vacío', ''],
  ['número', 42],
  ['cero', 0],
  ['booleano', false],
  ['objeto', { a: 1 }],
  ['objeto con toString', { toString: () => 'yo' }],
  ['arreglo', [1, 2]],
  ['null', null],
  ['undefined', undefined]
]

for (const [nombre, e] of entradas) {
  test(`errores: ${nombre} sale igual que antes`, () => {
    assert.equal(mensaje(e), antes.conString(e))
    assert.equal(mensaje(e), antes.enPlantilla(e))
    assert.equal(primeraLinea(e), antes.primeraLineaString(e))
    assert.equal(primeraLinea(e), antes.primeraLineaParen(e))
    assert.equal(mensaje(e, 'No pude'), antes.conOtro(e, 'No pude'))
    assert.equal(mensaje(e, ''), antes.conVacio(e))
  })
}

test('errores: sin texto de reserva, un valor que no es Error se dice como texto', () => {
  assert.equal(mensaje(undefined), 'undefined')
  assert.equal(mensaje(null), 'null')
  assert.equal(mensaje(undefined, ''), '')
})
