import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

/**
 * Ningún módulo de `server/` ni de `shared/` se importa en círculo, tampoco solo por un tipo: un ciclo obliga a leer sus
 * archivos juntos, y uno de valores depende de cuál se cargue primero. Se arregla llevando lo que comparten a un módulo
 * suyo, del que importen los dos.
 */

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const CARPETAS = ['server', 'shared']

/** Los grupos que aún tienen ciclos, cada uno con sus archivos en orden. Al quitar uno se borra de aquí. */
const PENDIENTES = [
  ['server/ideas/investigar.ts', 'server/ideas/transcribir.ts', 'server/ideas/vectores.ts'],
  [
    'server/redes/cloudflare.ts',
    'server/redes/facebook.ts',
    'server/redes/index.ts',
    'server/redes/instagram.ts',
    'server/redes/tiktok.ts',
    'server/redes/youtube.ts'
  ]
]

/** `import … from`, `export … from` e `import '…'`, con comentarios entre los nombres. Solo rutas relativas. */
const DECLARADO =
  /^(?:import|export)\b(?:(?:[\w$*\s{},]|\/\/[^\n]*|\/\*[\s\S]*?\*\/)+?\bfrom\b)?\s*(['"])(\.{1,2}\/[^'"\n]+)\1/gm
/** `import('…')`, también como tipo. No cuenta el que va en una línea de comentario. */
const EN_LINEA = /^(?!\s*(?:\/\/|\/?\*)).*?\bimport\(\s*(['"])(\.{1,2}\/[^'"\n]+)\1/gm

function importa(codigo: string): string[] {
  return [...codigo.matchAll(DECLARADO), ...codigo.matchAll(EN_LINEA)].map((m) => m[2])
}

/** Cada archivo con los que importa, por su ruta desde la raíz y con `/` en todos los sistemas. */
function leerGrafo(): Map<string, string[]> {
  const archivos = CARPETAS.flatMap((carpeta) =>
    readdirSync(posix.join(RAIZ, carpeta), { recursive: true, encoding: 'utf8' })
      .filter((ruta) => /\.(ts|mjs)$/.test(ruta))
      .map((ruta) => `${carpeta}/${ruta.replaceAll('\\', '/')}`)
  )
  const hay = new Set(archivos)
  return new Map(
    archivos.sort().map((archivo) => {
      const rutas = importa(readFileSync(posix.join(RAIZ, archivo), 'utf8'))
      return [archivo, rutas.map((r) => posix.join(posix.dirname(archivo), r)).filter((r) => hay.has(r))]
    })
  )
}

/** Todo lo que se alcanza desde un archivo, él mismo solo si se vuelve a él. */
function alcanza(grafo: Map<string, string[]>, desde: string): Set<string> {
  const vistos = new Set<string>()
  const faltan = [desde]
  for (let a = faltan.pop(); a !== undefined; a = faltan.pop())
    for (const b of grafo.get(a) ?? []) {
      if (vistos.has(b)) continue
      vistos.add(b)
      faltan.push(b)
    }
  return vistos
}

/** Los grupos en ciclo: los archivos que se alcanzan unos a otros, en orden. */
function ciclos(grafo: Map<string, string[]>): string[][] {
  const alcances = new Map([...grafo.keys()].map((a) => [a, alcanza(grafo, a)]))
  const grupos = new Map<string, string[]>()
  for (const [a, alcance] of alcances) {
    if (!alcance.has(a)) continue
    const grupo = [...alcance].filter((b) => alcances.get(b)?.has(a)).sort()
    grupos.set(grupo[0], grupo)
  }
  return [...grupos.values()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
}

test('lee todas las formas de importar', () => {
  const codigo = [
    "import './a.ts'",
    "import type { B } from './b.ts'",
    'import {',
    "  c, // con ' en el comentario",
    '  type D',
    '} from "../c.ts"',
    "export { e } from './e.ts'",
    "export * as f from './f.ts'",
    "const g = await import('./g.ts')",
    "type H = import('./h.ts').H",
    "import { join } from 'node:path'",
    "// import('./no.ts')",
    "// import { no } from './no.ts'",
    " * import('./no.ts')"
  ].join('\n')
  assert.deepEqual(importa(codigo), ['./a.ts', './b.ts', '../c.ts', './e.ts', './f.ts', './g.ts', './h.ts'])
})

test('encuentra los grupos en ciclo', () => {
  const grafo = new Map([
    ['a', ['b', 'd']],
    ['b', ['c']],
    ['c', ['a']],
    ['d', ['e']],
    ['e', []],
    ['f', ['f']]
  ])
  assert.deepEqual(ciclos(grafo), [['a', 'b', 'c'], ['f']])
})

test('server/ y shared/ no tienen más ciclos de importación que los pendientes', () => {
  const texto = (grupos: string[][]) => grupos.map((g) => g.join(' ↔ '))
  const hay = texto(ciclos(leerGrafo()))
  const pendientes = texto(PENDIENTES)
  const nuevos = hay.filter((g) => !pendientes.includes(g))
  const resueltos = pendientes.filter((g) => !hay.includes(g))
  assert.deepEqual(nuevos, [], `Ciclos de importación:\n${nuevos.join('\n')}`)
  assert.deepEqual(resueltos, [], `Ya no están así: actualiza PENDIENTES.\n${resueltos.join('\n')}`)
})
