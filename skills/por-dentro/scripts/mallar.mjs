/**
 * Las mallas del objeto, hechas una vez antes de dibujar: `public/objeto.json`, `public/mallas.json` y `public/mallas.bin`.
 * El navegador solo las carga, así que cada pestaña del render abre al instante.
 *
 *     node --experimental-strip-types mallar.mjs <proyecto> [objeto.json]
 *
 * Sin otro, lee el `objeto.json` de la raíz del proyecto. Cada pieza se guarda por su huella en `work/mallas/`: solo se rehace la que
 * cambió. Un sólido vacío o abierto para aquí, con su nombre.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { deserialize, serialize } from 'node:v8'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

const raiz = resolve(isMainThread ? process.argv[2] : workerData.raiz)
const CAMPOS = ['pos', 'nor', 'pos2', 'nor2', 'idx']

async function taller(objeto) {
  const suyo = join(raiz, 'node_modules', 'manifold-3d', 'manifold.js')
  const w = await (await import(pathToFileURL(suyo).href)).default()
  w.setup()
  const { Taller } = await import(pathToFileURL(join(raiz, 'src', 'formas.ts')).href)
  const organos = Object.fromEntries(Object.entries(objeto.piezas).flatMap(([id, p]) => (p.solido.forma === 'organo' ? [[id, p.solido]] : [])))
  return new Taller(w, organos)
}

/** Lo de una pieza: entera y partida por cada corte que la alcanza. */
function una(t, objeto, id) {
  const p = objeto.piezas[id]
  const entera = t.malla(p.solido)
  if (!entera.idx.length) throw new Error('sale vacía')
  const cortes = {}
  for (const [c, corte] of Object.entries(objeto.cortes ?? {})) {
    if (p.corta === false || corte.deja?.includes(id)) continue
    const r = t.parte(p.solido, corte.pantalla)
    if (r) cortes[c] = r
  }
  for (const r of Object.values(cortes)) if (r.atras) r.atras.cerco = cerco(r.atras.pos)
  return { entera, cortes, cerco: cerco(entera.pos) }
}

/** Los puntos más salidos en cada rumbo: con ellos se encuadra justo, y no con la caja. */
function cerco(pos) {
  const N = 90
  const mejor = new Float64Array(N).fill(-Infinity)
  const cual = new Int32Array(N)
  const rumbos = Array.from({ length: N }, (_, k) => {
    const y = 1 - (2 * (k + 0.5)) / N
    const g = k * 2.39996
    return [Math.cos(g) * Math.sqrt(1 - y * y), y, Math.sin(g) * Math.sqrt(1 - y * y)]
  })
  for (let i = 0; i < pos.length; i += 3)
    for (let k = 0; k < N; k++) {
      const d = pos[i] * rumbos[k][0] + pos[i + 1] * rumbos[k][1] + pos[i + 2] * rumbos[k][2]
      if (d > mejor[k]) [mejor[k], cual[k]] = [d, i]
    }
  return [...new Set(cual)].map((i) => [pos[i], pos[i + 1], pos[i + 2]].map((v) => Math.round(v * 1e4) / 1e4))
}

const atomico = (ruta, datos) => {
  writeFileSync(`${ruta}.tmp`, datos)
  renameSync(`${ruta}.tmp`, ruta)
}

if (!isMainThread) {
  const t = await taller(workerData.objeto)
  parentPort.on('message', ({ id, archivo }) => {
    try {
      atomico(archivo, serialize(una(t, workerData.objeto, id)))
      parentPort.postMessage({ id })
    } catch (e) {
      parentPort.postMessage({ id, error: e instanceof Error ? e.message : String(e) })
    }
  })
  parentPort.postMessage({})
} else {
  const { conTodas } = await import(pathToFileURL(join(raiz, 'src', 'mecanismo.ts')).href)
  const objeto = conTodas(JSON.parse(readFileSync(process.argv[3] ?? join(raiz, 'objeto.json'), 'utf8')))
  const casa = join(raiz, 'work', 'mallas')
  mkdirSync(casa, { recursive: true })
  mkdirSync(join(raiz, 'public'), { recursive: true })
  const codigo = ['formas', 'organo', 'valvulas'].map((f) => readFileSync(join(raiz, 'src', `${f}.ts`), 'utf8')).join('')
  const archivos = {}
  const faltan = []
  for (const [id, p] of Object.entries(objeto.piezas)) {
    const sobre = p.solido.forma === 'vasos' ? objeto.piezas[p.solido.sobre]?.solido : null
    const h = createHash('sha1').update(JSON.stringify([p.solido, p.corta, sobre, objeto.cortes ?? null]) + id + codigo)
    archivos[id] = join(casa, `${h.digest('hex')}.v10`)
    if (!existsSync(archivos[id])) faltan.push(id)
  }
  if (faltan.length) {
    const errores = []
    await Promise.all(
      Array.from({ length: Math.min(faltan.length, Math.max(1, availableParallelism() - 1)) }, () => {
        return new Promise((listo, mal) => {
          const w = new Worker(new URL(import.meta.url), { workerData: { raiz, objeto } })
          w.on('error', mal)
          w.on('message', ({ id, error }) => {
            if (error) errores.push(`${id}: ${error}`)
            const sigue = faltan.shift()
            if (sigue) w.postMessage({ id: sigue, archivo: archivos[sigue] })
            else void w.terminate().then(listo)
          })
        })
      })
    )
    if (errores.length) {
      console.error(`✗ objeto.json: estas piezas no salen:\n  ${errores.join('\n  ')}`)
      process.exit(1)
    }
  }
  // Todo en un archivo: el índice dice dónde empieza cada lista.
  const trozos = []
  let va = 0
  const pon = (m) => {
    if (!m) return undefined
    const f = { min: m.min, max: m.max, ...(m.capa === undefined ? {} : { capa: m.capa }), ...(m.cerco ? { cerco: m.cerco } : {}) }
    for (const c of CAMPOS)
      if (m[c]) {
        const b = Buffer.from(m[c].buffer, m[c].byteOffset, m[c].byteLength)
        f[c] = [va, m[c].length]
        trozos.push(b)
        va += b.length
      }
    return f
  }
  const indice = {}
  for (const [id, a] of Object.entries(archivos)) {
    const { entera, cortes, cerco } = deserialize(readFileSync(a))
    indice[id] = { ...pon(entera), cerco, cortes: Object.fromEntries(Object.entries(cortes).map(([c, r]) => [c, { atras: pon(r.atras), frente: pon(r.frente) }])) }
  }
  atomico(join(raiz, 'public', 'mallas.bin'), Buffer.concat(trozos))
  atomico(join(raiz, 'public', 'mallas.json'), JSON.stringify(indice))
  atomico(join(raiz, 'public', 'objeto.json'), JSON.stringify(objeto))
  console.log(`  las piezas del objeto: ${Object.keys(archivos).length}, ${(va / 1e6).toFixed(1)} MB`)
}
