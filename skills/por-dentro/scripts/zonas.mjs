/**
 * zonas.mjs [proyecto] — vuelve a medir dónde quedan las caras y las cifras de cada vista de los gigantes y lo deja en
 * `components/zonas.json`. Se corre al cambiar una vista (`plantilla/src/gigante/`), con la ruta de un proyecto de «Por dentro» que
 * tenga sus módulos: trae esbuild con Remotion, y three. Mide las vistas de esta copia de la skill, no las del proyecto.
 */
import { createHash } from 'node:crypto'
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { guardar } from '../../video-base/scripts/disco.mjs'

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..')
const SUYOS = join(SKILL, 'plantilla', 'src', 'gigante')
/** Los archivos de los que salen las medidas: si cambia uno, hay que volver a medir. */
export const MIRA = ['ascensor.ts', 'base.ts', 'edificio.ts', 'forma.ts', 'mide.ts', 'mundos.ts', 'plan.ts', 'puente.ts', 'reparto.ts', 'zonas.ts']
export const huella = () => {
  const h = createHash('sha256')
  for (const f of MIRA) h.update(readFileSync(join(SUYOS, f), 'utf8').replaceAll('\r\n', '\n'))
  h.update(JSON.stringify(Object.entries(catalogo().gigantes).map(([g, d]) => [g, d.valor, Object.entries(d.vistas).map(([v, x]) => [v, x.dura])])))
  return h.digest('hex').slice(0, 16)
}
const catalogo = () => JSON.parse(readFileSync(join(SKILL, 'components', 'gigantes.json'), 'utf8'))

async function medir(proyecto) {
  const de = createRequire(join(proyecto, 'package.json'))
  const esbuild = createRequire(de.resolve('@remotion/bundler'))('esbuild')
  const casa = mkdtempSync(join(tmpdir(), 'hermit-zonas-'))
  try {
    cpSync(SUYOS, join(casa, 'gigante'), { recursive: true })
    cpSync(join(SKILL, '..', 'datos-animados', 'plantilla', 'src', 'mundo'), join(casa, 'mundo'), { recursive: true })
    const outfile = join(casa, 'zonas.mjs')
    await esbuild.build({
      entryPoints: [join(casa, 'gigante', 'zonas.ts')],
      bundle: true,
      outfile,
      format: 'esm',
      platform: 'node',
      logLevel: 'error',
      nodePaths: [join(proyecto, 'node_modules')]
    })
    const { zona } = await import(pathToFileURL(outfile).href)
    const fuera = { huella: huella(), vertical: {}, horizontal: {} }
    for (const [formato, ancho, alto] of [['vertical', 1080, 1920], ['horizontal', 1920, 1080]])
      for (const [g, d] of Object.entries(catalogo().gigantes))
        fuera[formato][g] = Object.fromEntries(Object.entries(d.vistas).map(([v, x]) => [v, [0, 1, 2].map((otra) => zona(g, v, x.dura, d.valor, ancho, alto, otra))]))
    return fuera
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const salida = join(SKILL, 'components', 'zonas.json')
  const d = await medir(resolve(process.argv[2] ?? '.'))
  const filas = (q) => Object.entries(q).map(([g, v]) => `  "${g}": {\n${Object.entries(v).map(([k, z]) => `   "${k}": ${JSON.stringify(z)}`).join(',\n')}\n  }`).join(',\n')
  const texto = `{\n "huella": "${d.huella}",\n "vertical": {\n${filas(d.vertical)}\n },\n "horizontal": {\n${filas(d.horizontal)}\n }\n}\n`
  guardar(salida, texto)
  console.log(`listo: ${salida}`)
}
