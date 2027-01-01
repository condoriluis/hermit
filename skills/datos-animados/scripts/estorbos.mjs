/**
 * estorbos.mjs <edicion.json> — lo que se encima en un video del aspecto `mundo`, en JSON (`plantilla/src/mundo/estorbos.ts`).
 * Se corre en la carpeta del proyecto, que trae esbuild con Remotion; sin sus módulos todavía, no dice nada.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [cual] = process.argv.slice(2)
if (!cual) {
  console.error('uso: node estorbos.mjs <edicion.json>')
  process.exit(1)
}
let esbuild
try {
  const de = createRequire(join(process.cwd(), 'package.json'))
  esbuild = createRequire(de.resolve('@remotion/bundler'))('esbuild')
} catch {
  console.log('[]')
  process.exit(0)
}
const entrada = join(dirname(fileURLToPath(import.meta.url)), '..', 'plantilla', 'src', 'mundo', 'estorbos.ts')
const { outputFiles } = await esbuild.build({ entryPoints: [entrada], bundle: true, write: false, format: 'esm', platform: 'node' })
const { estorbos } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`)
const e = JSON.parse(readFileSync(cual, 'utf8'))
console.log(JSON.stringify(e.mundo ? estorbos(e.mundo, e.ancho, e.alto, e.duracion) : []))
