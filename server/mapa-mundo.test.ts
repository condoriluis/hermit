import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { rutaPython } from './medios.ts'

/* El mapa del mundo que comparten los estilos (`skills/video-base/assets/mapa/LEEME.md`): su forma, que dibujan varios. */

const RUTA = join(import.meta.dirname, '..', 'skills', 'video-base', 'assets', 'mapa', 'mundo.json.gz')
type Mundo = {
  q: number
  arcos: number[][]
  paises: { iso: string | null; es: string; en: string; poligonos: number[][][] }[]
}
const mundo = JSON.parse(gunzipSync(readFileSync(RUTA)).toString()) as Mundo

const puntos = (i: number) => {
  const a = mundo.arcos[i < 0 ? ~i : i]
  const p = [[a[0], a[1]]]
  for (let k = 2; k < a.length; k += 2) p.push([p[p.length - 1][0] + a[k], p[p.length - 1][1] + a[k + 1]])
  return i < 0 ? p.reverse() : p
}
const anillo = (indices: number[]) => indices.flatMap((i, k) => puntos(i).slice(k ? 1 : 0))

test('el mapa: cada país lleva su código y sus dos nombres, y ninguno se repite', () => {
  assert.ok(statSync(RUTA).size < 1_000_000)
  const de = (iso: string) => mundo.paises.find((p) => p.iso === iso)
  assert.deepEqual(
    [de('BO')?.es, de('ES')?.es, de('ES')?.en, de('US')?.es],
    ['Bolivia', 'España', 'Spain', 'Estados Unidos']
  )
  assert.deepEqual(
    [de('CD')?.en, de('KR')?.es, de('XK')?.es],
    ['Democratic Republic of the Congo', 'Corea del Sur', 'Kosovo']
  )
  const codigos = mundo.paises.flatMap((p) => p.iso ?? [])
  assert.equal(new Set(codigos).size, codigos.length)
  assert.equal(new Set(mundo.paises.map((p) => p.es)).size, mundo.paises.length)
  for (const p of mundo.paises)
    assert.ok(p.es && p.en && p.poligonos.length && (p.iso === null || /^[A-Z]{2}$/.test(p.iso)), p.en)
  assert.equal(mundo.paises.filter((p) => p.iso === null).length, 5)
})

test('el mapa: cada anillo cierra, sus arcos se siguen y todo cae en el mundo', () => {
  for (const p of mundo.paises)
    for (const poligono of p.poligonos)
      for (const indices of poligono) {
        for (const [k, i] of indices.entries())
          assert.deepEqual(
            puntos(i).at(-1),
            puntos(indices[(k + 1) % indices.length])[0],
            `${p.en}: el arco ${i} no sigue`
          )
        for (const [x, y] of anillo(indices))
          assert.ok(Math.abs(x) <= 180 * mundo.q && Math.abs(y) <= 90 * mundo.q, p.en)
      }
})

test('el mapa: una ciudad cae en su país', () => {
  const dentro = (lon: number, lat: number, r: number[][]) => {
    let si = false
    for (const [k, [x1, y1]] of r.entries()) {
      const [x0, y0] = r.at(k - 1) as number[]
      if (y0 > lat !== y1 > lat && lon < ((x1 - x0) * (lat - y0)) / (y1 - y0) + x0) si = !si
    }
    return si
  }
  const pais = (lon: number, lat: number) =>
    mundo.paises.filter((p) =>
      p.poligonos.some((q) => q.reduce((si, r) => si !== dentro(lon * mundo.q, lat * mundo.q, anillo(r)), false))
    )
  const casos: [string, number, number][] = [
    ['BO', -66.16, -17.39],
    ['FR', 2.35, 48.85],
    ['NG', 7.4, 9.06],
    ['JP', 138.2, 36.2],
    ['LS', 28.2, -29.6]
  ]
  for (const [iso, lon, lat] of casos)
    assert.deepEqual(
      pais(lon, lat).map((p) => p.iso),
      [iso]
    )
})

test('el mapa: mundo.py da los países en grados, y a un anillo que cruza los 180 le quita el salto', () => {
  const base = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts')
  const programa = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'from mundo import pais_de, paises, seguido',
    'salto = lambda r: max(abs(b[0] - a[0]) for a, b in zip(r, r[1:]))',
    'fiyi = next(p for p in paises() if p.iso == "FJ")',
    'print(json.dumps([len(paises()), pais_de(-66.16, -17.39).es, pais_de(2.35, 48.85).en, pais_de(-30, 0),',
    '                  max(salto(seguido(q[0])) for q in fiyi.poligonos)]))'
  ].join('\n')
  const r = JSON.parse(
    execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', programa, base], { encoding: 'utf8' })
  )
  assert.deepEqual(r.slice(0, 4), [mundo.paises.length, 'Bolivia', 'France', null])
  assert.ok(r[4] < 5)
})
