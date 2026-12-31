// La línea de tiempo del reel, sin duplicarla: sus escenas, su duración y sus textos en pantalla viven en TypeScript
// (`src/datos.ts`, que solo lee `public/voz.json` y la lista `src/textos.json`, con sus momentos ya en fotogramas), así
// que se compilan con el esbuild del propio proyecto —el mismo con que Remotion arma el render— y se vuelcan a JSON. Lo
// corre `declarar.py` desde la raíz del proyecto y escribe el JSON por la salida estándar: no es una segunda verdad, es
// la misma declaración leída. Un reel de antes de la lista no trae `TEXTOS`: sus textos son `[]`.

import { rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const raiz = process.cwd()

/** Lo que se compila: los valores que el Editor necesita, ya en la forma de `src/edicion.json`. */
const ENTRADA = `
import * as datos from "./src/datos";
const { FPS, W, H, DURACION, ESCENAS } = datos;
export const edicion = { fps: FPS, ancho: W, alto: H, duracion: DURACION, escenas: ESCENAS, textos: datos.TEXTOS ?? [] };
`

async function main() {
  // El esbuild del proyecto: el mismo con que Remotion arma sus renders, así no hace falta otro.
  const esbuild = createRequire(join(raiz, 'package.json'))('esbuild')
  const r = await esbuild.build({
    stdin: { contents: ENTRADA, resolveDir: raiz, sourcefile: 'hermit-edicion.ts', loader: 'ts' },
    absWorkingDir: raiz,
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node18',
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent'
  })
  const salida = join(tmpdir(), `hermit-edicion-${process.pid}.mjs`)
  writeFileSync(salida, r.outputFiles[0].contents)
  try {
    const { edicion } = await import(pathToFileURL(salida).href)
    process.stdout.write(JSON.stringify(edicion))
  } finally {
    rmSync(salida, { force: true })
  }
}

main().catch((e) => {
  const x = e?.errors?.[0]
  const mensaje = x ? `${x.location ? `${x.location.file}:${x.location.line}: ` : ''}${x.text}` : String(e?.message ?? e)
  process.stderr.write(`✗ ${mensaje}\n`)
  process.exit(1)
})
