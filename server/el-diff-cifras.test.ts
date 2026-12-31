/**
 * La cifra que corre en un rótulo de El Diff (`corrido`, en `escenas/Encima.tsx`). Se empaqueta el archivo de verdad con
 * lo que importa de mentira, y se le piden los cuadros 0 a 22, los que tarda en llegar (`CORRE`).
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { build } from 'esbuild'

const ENCIMA = join(import.meta.dirname, '..', 'skills/video-el-diff/plantilla/src/escenas/Encima.tsx')
const CORRE = 22
const raiz = mkdtempSync(join(tmpdir(), 'hermit-el-diff-cifras-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

const r = await build({
  entryPoints: [ENCIMA],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  logLevel: 'silent',
  plugins: [
    {
      name: 'de-mentira',
      setup(b) {
        // React, Remotion, los colores y las piezas: `corrido` no usa nada de eso.
        b.onResolve({ filter: /.*/ }, (a) =>
          a.kind === 'entry-point' ? undefined : { path: a.path, namespace: 'falso' }
        )
        b.onLoad({ filter: /.*/, namespace: 'falso' }, () => ({ contents: 'exports.COLOR = {}', loader: 'js' }))
      }
    }
  ]
})
const salida = join(raiz, 'encima.cjs')
writeFileSync(salida, r.outputFiles[0].contents)
const { corrido } = createRequire(import.meta.url)(salida) as {
  corrido: (texto: string, desde: number, avance: number) => string
}
const cuadros = (texto: string, desde = 0) =>
  Array.from({ length: CORRE + 1 }, (_, f) => corrido(texto, desde, f / CORRE))

for (const texto of [
  '$1,234.50',
  '1.234,50 €',
  '3.1416',
  '007',
  '25.12.2026',
  '1.2.3',
  '12,34,567',
  '0.125',
  '1234.567',
  '1.234.567,8',
  '12345678901234567890'
])
  test(`«${texto}» acaba como se escribió`, () => {
    for (const desde of [0, 5000]) assert.equal(cuadros(texto, desde).at(-1), texto)
    // Pasado el último cuadro ahí se queda.
    assert.equal(corrido(texto, 0, 3), texto)
  })

test('los miles con decimales y los decimales largos corren como el número que son', () => {
  const casos: [string, string[]][] = [
    ['$1,234.50', ['$0.00', '$160.80', '$916.37', '$1,234.38']],
    ['1.234,50 €', ['0,00 €', '160,80 €', '916,37 €', '1.234,38 €']],
    ['3.1416', ['0.0000', '0.4092', '2.3320', '3.1413']],
    ['0.125', ['0.000', '0.016', '0.093', '0.125']],
    ['1234.567', ['0.000', '160.814', '916.418', '1234.451']]
  ]
  for (const [texto, esperados] of casos) {
    const c = cuadros(texto)
    assert.deepEqual([c[0], c[1], c[8], c[21]], esperados)
  }
})

test('lo que no es una sola cantidad se queda quieto desde el primer cuadro', () => {
  for (const texto of ['007', '007.5', '25.12.2026', '1.2.3', 'v1.2.3', '12,34,567', '1,234,5', '0,123,456'])
    assert.deepEqual([...new Set(cuadros(texto))], [texto])
})

test('contando desde cero, ningún cuadro se pasa de la cifra final ni retrocede', () => {
  // Cada texto con sus separadores de miles y su signo decimal, para leer lo que se ve.
  const casos: [string, string, string, string][] = [
    ['$1,234.50', ',', '.', '1234.5'],
    ['1.234,50 €', '.', ',', '1234.5'],
    ['3.1416', '', '.', '3.1416'],
    ['$6,300 M', ',', '', '6300'],
    ['27,5 %', '', ',', '27.5'],
    ['600+', '', '', '600']
  ]
  for (const [texto, miles, coma, final] of casos) {
    let antes = 0
    for (const s of cuadros(texto)) {
      const cifra = s.replace(/[^\d.,]/g, '')
      const n = Number((miles ? cifra.replaceAll(miles, '') : cifra).replace(coma || '.', '.'))
      assert.ok(n >= antes && n <= Number(final), `«${texto}» pasa por «${s}»`)
      antes = n
    }
    assert.equal(antes, Number(final))
  }
})

// Los cuadros de antes de este arreglo, copiados tal cual: lo que ya corría bien no cambia en ninguno.
const DE_SIEMPRE: [string, number, string][] = [
  [
    '$6,300 M',
    0,
    '$0 M|$821 M|$1,567 M|$2,242 M|$2,849 M|$3,393 M|$3,877 M|$4,303 M|$4,676 M|$5,000 M|$5,278 M|$5,513 M|$5,708 M|$5,869 M|$5,997 M|$6,097 M|$6,172 M|$6,226 M|$6,262 M|$6,284 M|$6,295 M|$6,299 M|$6,300 M'
  ],
  [
    '27,5 %',
    0,
    '0,0 %|3,6 %|6,8 %|9,8 %|12,4 %|14,8 %|16,9 %|18,8 %|20,4 %|21,8 %|23,0 %|24,1 %|24,9 %|25,6 %|26,2 %|26,6 %|26,9 %|27,2 %|27,3 %|27,4 %|27,5 %|27,5 %|27,5 %'
  ],
  [
    '1,234,567',
    0,
    '0|160,814|307,019|439,310|558,384|664,936|759,662|843,257|916,418|979,839|1,034,217|1,080,246|1,118,623|1,150,044|1,175,204|1,194,798|1,209,523|1,220,074|1,227,147|1,231,437|1,233,639|1,234,451|1,234,567'
  ],
  [
    '600+',
    0,
    '0+|78+|149+|214+|271+|323+|369+|410+|445+|476+|503+|525+|544+|559+|571+|581+|588+|593+|596+|598+|600+|600+|600+'
  ],
  [
    '12.500',
    0,
    '0|1.628|3.109|4.448|5.654|6.732|7.692|8.538|9.279|9.921|10.471|10.938|11.326|11.644|11.899|12.097|12.246|12.353|12.425|12.468|12.491|12.499|12.500'
  ],
  [
    '1,234,567',
    2000000,
    '2,000,000|1,900,295|1,809,648|1,727,627|1,653,801|1,587,739|1,529,009|1,477,179|1,431,820|1,392,499|1,358,785|1,330,246|1,306,452|1,286,971|1,271,372|1,259,224|1,250,094|1,243,553|1,239,168|1,236,508|1,235,142|1,234,639|1,234,567'
  ]
]
for (const [texto, desde, esperados] of DE_SIEMPRE)
  test(`«${texto}» desde ${desde} corre igual que siempre, cuadro por cuadro`, () => {
    assert.deepEqual(cuadros(texto, desde), esperados.split('|'))
  })

test('un texto sin cifra no cambia en ningún cuadro', () => {
  assert.deepEqual([...new Set(cuadros('SIN CIFRA'))], ['SIN CIFRA'])
})
