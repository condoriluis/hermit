/**
 * El sitio de cada rótulo, con las mismas cuentas que dibujan el video (`plantilla/src/plan.ts`), y si se ve lo que se mira.
 *
 *     node --experimental-strip-types rotular.mjs <pedido.json> <respuesta.json> [<public/ del proyecto>]
 *
 * El pedido lo escribe `components/director.py`: `{objeto, cajas, plan, tandas: [{rotulos, libre, ocupado}], miradas: [{id, f, ids}]}`.
 * Con la carpeta de las mallas se mira cada pieza como es; sin ella, como su caja.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { guardar } from '../../video-base/scripts/disco.mjs'
import { conTodas } from '../plantilla/src/mecanismo.ts'
import { leerMallas } from '../plantilla/src/objeto.ts'
import { Guion, real, rotular } from '../plantilla/src/plan.ts'
import { deCajas, mapa } from '../plantilla/src/vista.ts'

const [de, a, casa] = process.argv.slice(2)
const { objeto, cajas, plan, tandas, miradas = [] } = JSON.parse(readFileSync(de, 'utf8'))
let mallas = deCajas(cajas)
if (casa && existsSync(join(casa, 'mallas.bin'))) {
  const b = readFileSync(join(casa, 'mallas.bin'))
  mallas = leerMallas(JSON.parse(readFileSync(join(casa, 'mallas.json'), 'utf8')), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}
const guion = new Guion(conTodas(objeto), cajas, plan)
const vistos = new Map()
const ve = (f) => {
  if (!vistos.has(f)) {
    const e = guion.en(f)
    vistos.set(f, { e, m: mapa(e, mallas, plan.ancho, plan.alto) })
  }
  return vistos.get(f)
}
const fuera = tandas.map((t) => {
  const r = rotular(ve, plan, t.rotulos, t.libre, t.ocupado)
  vistos.clear()
  return r
})
// Lo que se mira tiene que verse: una pieza encerrada en otra no enseña nada.
const tapadas = miradas.flatMap(({ id, f, ids }) => {
  const { e, m } = ve(f)
  const van = new Set([...m.quien].filter((q) => q >= 0).map((q) => m.ids[q].split('#')[0]))
  return ids.filter((x) => !van.has(real(e, x)) && !((e.fantasma[x] ?? 0) > 0.5)).map((x) => `${id}|${x}`)
})
guardar(a, JSON.stringify({ puestos: fuera.flatMap((x) => x.puestos), mal: fuera.flatMap((x) => x.mal), tapadas }))
