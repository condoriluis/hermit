import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { build, type Plugin } from 'esbuild'
import type { Objeto } from '../skills/por-dentro/plantilla/src/mecanismo.ts'
import { RAIZ, SKILL } from './pruebas-por-dentro/proyecto.ts'

// Lo que se mira de lo que recibe `Estudio.dibuja`. No es su tipo `Toma`: el estudio usa three, que solo está en un proyecto.
type Toma = { ve: Record<string, number>; posturas: Record<string, unknown>; camara: unknown }

/*
 * El banco de «Por dentro» (issue 808): las vistas de `banco` se escriben con las palabras de momentos.json, y `fuera` quita
 * una pieza para mirar lo de dentro. Aquí corre `Banco.tsx` de verdad, sin navegador: React, Remotion y el 3D son de mentira,
 * y se mira lo que el banco le manda dibujar al estudio.
 */

const MENTIRA: Record<string, string> = {
  react: `const { B } = globalThis
export const useState = (v) => { const i = B.i++; if (!(i in B.s)) B.s[i] = typeof v === 'function' ? v() : v; return [B.s[i], (x) => { B.s[i] = x }] }
export const useRef = (v) => { const i = B.i++; B.s[i] ??= { current: B.i === 1 ? {} : v }; return B.s[i] }
export const useEffect = (f) => { B.efectos.push(f) }`,
  'react/jsx-runtime': 'export const jsx = () => null, jsxs = jsx, Fragment = null',
  remotion: `const { B } = globalThis
export const AbsoluteFill = null, continueRender = () => {}, delayRender = () => 1, staticFile = (x) => x
export const useCurrentFrame = () => 0, useVideoConfig = () => ({ width: B.ancho, height: B.alto, fps: 30 })`,
  './estudio.ts': 'export class Estudio { dibuja(t) { globalThis.B.toma = t } }',
  './objeto.ts': 'export const cargarObjeto = async () => globalThis.B.cargado'
}
const deMentira: Plugin = {
  name: 'de-mentira',
  setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (a.path in MENTIRA ? { path: a.path, namespace: 'mentira' } : undefined))
    b.onLoad({ filter: /.*/, namespace: 'mentira' }, (a) => ({ contents: MENTIRA[a.path], loader: 'js' }))
  }
}
const hecho = build({
  entryPoints: [join(SKILL, 'plantilla', 'src', 'Banco.tsx')],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'Hecho',
  jsx: 'automatic',
  plugins: [deMentira]
})

const objeto = JSON.parse(
  readFileSync(join(RAIZ, 'server', 'pruebas-por-dentro', 'candado', 'objeto.json'), 'utf8')
) as Objeto
// El cuerpo del candado es lo más grande: con él, la cámara se queda lejos de lo que lleva dentro.
const mallas = Object.fromEntries(
  Object.keys(objeto.piezas).map((id) => {
    const m = id === 'cuerpo' ? 2 : 0.3
    return [id, { min: [-m, -m, -m], max: [m, m, m] }]
  })
)

async function toma(vista: object, [ancho, alto]: number[]): Promise<Toma> {
  const codigo = (await hecho).outputFiles[0].text
  const B = {
    ...{ i: 0, s: [], efectos: [] as (() => void)[], ancho, alto, toma: null as Toma | null },
    cargado: { objeto: { ...objeto, banco: { una: vista } }, mallas }
  }
  // La primera vuelta pide el objeto; la segunda ya lo tiene y dibuja.
  const pinta = new Function('globalThis', `${codigo};return Hecho.Banco`)({ B }) as (p: object) => unknown
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    B.i = 0
    B.efectos = []
    pinta({ estado: 'una', aspecto: 'estudio', escenario: 'noche' })
    for (const f of B.efectos) f()
    await new Promise((listo) => setImmediate(listo))
  }
  assert.ok(B.toma, 'el banco no dibujó nada')
  return B.toma
}

for (const [formato, tamano] of Object.entries({ vertical: [1080, 1920], horizontal: [1920, 1080] }))
  test(`${formato}, el banco quita lo que diga \`fuera\`, y la cámara se acerca a lo que queda`, async () => {
    const entero = await toma({ vars: { fuera: 0 } }, tamano)
    const abierto = await toma({ vars: { fuera: 0 }, fuera: ['cuerpo', 'arco'] }, tamano)
    assert.deepEqual(entero.ve, {})
    assert.deepEqual(abierto.ve, { cuerpo: 0, arco: 0 })
    const quedan = Object.keys(abierto.posturas).filter((id) => id !== 'cuerpo' && id !== 'arco')
    const mirando = await toma({ vars: { fuera: 0 }, mira: quedan }, tamano)
    assert.deepEqual(abierto.camara, mirando.camara)
    assert.notDeepEqual(abierto.camara, entero.camara)
    // `quita`, como lo llamaba solo el banco, sigue valiendo en los objetos ya hechos.
    assert.deepEqual(await toma({ vars: { fuera: 0 }, quita: ['cuerpo', 'arco'] }, tamano), abierto)
  })
