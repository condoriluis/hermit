/**
 * Guardia de marcas: Hermit no nombra productos de otros en sus archivos. La lista guarda el sha256 de cada palabra
 * prohibida (en minúsculas), nunca la palabra, y el test falla si algún archivo de texto del repo tiene una palabra que
 * la contenga, también dentro de un identificador (`modoX`, `x-panel`). Para añadir una: el sha256 de la palabra en
 * minúsculas y su largo en letras.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

interface Prohibida {
  largo: number
  sha256: string
}

const PROHIBIDAS: Prohibida[] = [
  { largo: 6, sha256: '32161e08e0f2abdf7c0fb1869be703ffcf11500aa031aa0e0c5a0cf98d034259' }
]

const RAIZ = join(import.meta.dirname, '..')

const sha = (texto: string) => createHash('sha256').update(texto).digest('hex')

/** Las palabras del texto, en minúsculas: tramos de letras y números (el `_`, el `-` y el camelCase no las cortan en
 *  pedazos que escondan la palabra, porque se busca dentro de cada una). */
const palabras = (texto: string) => texto.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** Las palabras que contienen alguna prohibida. */
function buscar(todas: Iterable<string>, prohibidas: Prohibida[]): string[] {
  const hallados: string[] = []
  for (const palabra of todas) {
    for (const { largo, sha256 } of prohibidas) {
      for (let i = 0; i + largo <= palabra.length; i++) {
        if (sha(palabra.slice(i, i + largo)) === sha256) {
          hallados.push(palabra)
          break
        }
      }
    }
  }
  return hallados
}

test('la búsqueda halla la palabra dentro de un identificador, sin escribirla', () => {
  const marca: Prohibida = { largo: 4, sha256: sha('zorp') }
  const texto = 'const modoZorp = 1; .zorp-panel {} site_zorp nada que ver'
  assert.deepEqual(buscar(new Set(palabras(texto)), [marca]), ['modozorp', 'zorp'])
  assert.deepEqual(buscar(['zor', 'zopr'], [marca]), [])
})

test('ningún archivo del repo nombra una marca de la lista', () => {
  const archivos = execFileSync('git', ['ls-files', '-z'], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 64 << 20 })
    .split('\0')
    .filter(Boolean)
  const textos = new Map<string, string[]>()
  for (const archivo of archivos) {
    let datos: Buffer
    try {
      datos = readFileSync(join(RAIZ, archivo))
    } catch {
      continue // borrado en la copia de trabajo, sin commit aún
    }
    if (datos.subarray(0, 8000).includes(0)) continue // binario, como lo decide git
    textos.set(archivo, palabras(datos.toString('utf8')))
  }
  // Cada palabra distinta se mira una vez; luego, los archivos que tienen las halladas (sin imprimir la palabra).
  const halladas = new Set(buscar(new Set([...textos.values()].flat()), PROHIBIDAS))
  const archivosMal = [...textos].filter(([, ps]) => ps.some((p) => halladas.has(p))).map(([a]) => a)
  assert.deepEqual(archivosMal, [], `Nombran una marca prohibida: ${archivosMal.join(', ')}`)
})
