import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CELDA_PX,
  CLAVE_TAMANO,
  formaDe,
  formaDeFormato,
  guardarTamano,
  leerTamano,
  TAMANOS_CELDA,
  tamanoDe
} from './estudio-imagenes-tamano.ts'
import { textos } from './textos/index.ts'

/** Un `localStorage` de mentira: un mapa, o uno que falla como el de una ventana sin permiso. */
const usar = (localStorage: object) =>
  Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true })
function almacen(inicial: Record<string, string> = {}) {
  const datos = new Map(Object.entries(inicial))
  usar({ getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) })
  return datos
}
const roto = {
  getItem: (): string | null => {
    throw new Error('sin permiso')
  },
  setItem: () => {
    throw new Error('sin permiso')
  }
}

test('tres tamaños de celda, de menor a mayor, y el mediano por defecto', () => {
  assert.deepEqual(TAMANOS_CELDA, ['pequeno', 'mediano', 'grande'])
  assert.ok(CELDA_PX.pequeno < CELDA_PX.mediano && CELDA_PX.mediano < CELDA_PX.grande)
  almacen()
  assert.equal(leerTamano(), 'mediano')
})

test('lo guardado que no es un tamaño vuelve al mediano: nunca una celda sin ancho', () => {
  for (const v of [null, undefined, '', 'enorme', 'GRANDE', '200', 3, {}, ['grande']])
    assert.equal(tamanoDe(v), 'mediano')
  assert.equal(tamanoDe('pequeno'), 'pequeno')
  assert.equal(tamanoDe('grande'), 'grande')
  almacen({ [CLAVE_TAMANO]: 'gigante' })
  assert.equal(leerTamano(), 'mediano')
})

test('el tamaño elegido se recuerda en esta computadora', () => {
  const datos = almacen()
  guardarTamano('grande')
  assert.equal(datos.get(CLAVE_TAMANO), 'grande')
  assert.equal(leerTamano(), 'grande')
  guardarTamano('pequeno')
  assert.equal(leerTamano(), 'pequeno')
})

test('sin almacenamiento la galería sigue: lee el mediano y guardar no rompe', () => {
  usar(roto)
  assert.equal(leerTamano(), 'mediano')
  assert.doesNotThrow(() => guardarTamano('grande'))
})

test('la forma del sello es la misma en las dos secciones: Cuadrada, Vertical u Horizontal', () => {
  assert.equal(formaDe(1080, 1920), 'vertical')
  assert.equal(formaDe(1920, 1080), 'horizontal')
  assert.equal(formaDe(1024, 1024), 'cuadrada')
  // Un par de píxeles de diferencia sigue siendo cuadrada.
  assert.equal(formaDe(1024, 1040), 'cuadrada')
  assert.deepEqual(
    ['1:1', '9:16', '16:9', '4:3', '3:4'].map((f) => textos('imagenes').formas[formaDeFormato(f)]),
    ['Cuadrada', 'Vertical', 'Horizontal', 'Horizontal', 'Vertical']
  )
  // Un formato que no se entiende se dibuja cuadrado, como su marco.
  assert.equal(formaDeFormato('raro'), 'cuadrada')
})
