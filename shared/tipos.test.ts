/*
 * Los tipos viven por dominio en `shared/tipos/`, y `shared/types.ts` solo los reúne (Spec 9.A, #296). Estas pruebas
 * impiden que vuelva a crecer, que un archivo quede sin reexportar y que los de `tipos/` se importen en círculo.
 */
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const TIPOS = join(import.meta.dirname, 'tipos')

/** Los archivos de `shared/tipos/`, en orden. */
function archivos(): string[] {
  const todos = existsSync(TIPOS) ? readdirSync(TIPOS).sort() : []
  assert.ok(todos.length > 0, 'no hay archivos en shared/tipos/')
  return todos
}

const leer = (archivo: string) => readFileSync(join(TIPOS, archivo), 'utf8')

/** De dónde importa o reexporta un archivo, también con `import('…')`. */
const origenes = (codigo: string) =>
  [...codigo.matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)].map((m) => m[1])

/** Las líneas de `types.ts` que no son comentarios ni están vacías. */
const lineas = () =>
  readFileSync(join(import.meta.dirname, 'types.ts'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'))

test('types.ts solo tiene comentarios y reexporta los archivos de tipos/', () => {
  for (const linea of lineas()) assert.match(linea, /^export \* from '\.\/tipos\/[a-z-]+\.ts'$/)
})

test('cada archivo de tipos/ se reexporta en types.ts, una sola vez', () => {
  const reexportados = lineas().map((l) => /'\.\/tipos\/([^']+)'/.exec(l)?.[1])
  assert.deepEqual(reexportados.sort(), archivos())
})

test('ningún archivo de tipos/ importa types.ts', () => {
  for (const archivo of archivos())
    for (const origen of origenes(leer(archivo)))
      assert.ok(!/(^|\/)types(\.ts)?$/.test(origen), `${archivo} importa ${origen}`)
})

test('los archivos de tipos/ no se importan en círculo', () => {
  const vistos = new Set<string>()
  const seguir = (archivo: string, camino: string[]) => {
    assert.ok(!camino.includes(archivo), `en círculo: ${[...camino, archivo].join(' → ')}`)
    if (vistos.has(archivo)) return
    for (const origen of origenes(leer(archivo)))
      if (origen.startsWith('./')) seguir(origen.slice(2), [...camino, archivo])
    vistos.add(archivo)
  }
  for (const archivo of archivos()) seguir(archivo, [])
})
