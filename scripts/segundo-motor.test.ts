import assert from 'node:assert/strict'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from 'esbuild'

// `segundo-motor/` es la evaluación de la Spec 18: solo existe en Hermit dev, y borrarla no rompe nada (sin la carpeta,
// las dos últimas pruebas se saltan).
const REPO = join(import.meta.dirname, '..')
const CARPETA = join(REPO, 'segundo-motor')
const leer = (ruta: string) => readFileSync(join(REPO, ruta), 'utf8')
const NOMBRE = /segundo-motor|hyperframes/i

test('nada de la app ni de lo que la compila toca la evaluación del segundo motor', () => {
  const fuentes = globSync(
    '{server,shared,web/src,electron,scripts,nube/src,licencias/src}/**/*.{ts,tsx,mjs,cjs,jsx}',
    {
      cwd: REPO,
      exclude: ['**/node_modules/**', 'scripts/segundo-motor.test.ts']
    }
  )
  assert.ok(fuentes.length > 200, 'el patrón ya no encuentra las fuentes')
  assert.deepEqual(
    fuentes.filter((f) => NOMBRE.test(leer(f))),
    []
  )
  assert.doesNotMatch(leer('cards.json'), NOMBRE)
})

test('los paquetes del repo no traen el segundo motor: solo el comando que lo mide lo nombra', () => {
  assert.doesNotMatch(leer('package-lock.json'), NOMBRE)
  const { scripts, dependencies, devDependencies } = JSON.parse(leer('package.json')) as Record<
    string,
    Record<string, string>
  >
  assert.doesNotMatch(JSON.stringify([dependencies, devDependencies]), NOMBRE)
  assert.deepEqual(
    Object.keys(scripts).filter((s) => NOMBRE.test(scripts[s])),
    existsSync(CARPETA) ? ['medir-motores'] : []
  )
})

/** `motor.ts` armado como lo arma `scripts/compilar.mjs`: con `__VENTA__` puesta o, en dev, sin ella. */
async function motorArmado(venta: boolean) {
  const r = await build({
    entryPoints: [join(CARPETA, 'motor.ts')],
    bundle: true,
    format: 'esm',
    write: false,
    minifySyntax: true,
    define: venta ? { __VENTA__: 'true' } : {}
  })
  const codigo = r.outputFiles?.[0].text ?? ''
  return import(`data:text/javascript;base64,${Buffer.from(codigo).toString('base64')}`)
}

test('en la app que se vende solo hay Remotion, lo pida quien lo pida', { skip: !existsSync(CARPETA) }, async () => {
  const { motores, motorDe } = await motorArmado(true)
  assert.deepEqual(motores(), ['remotion'])
  assert.equal(motorDe({ motor: 'hyperframes' }), 'remotion')
})

test('en Hermit dev se puede pedir el segundo, y un estilo que no dice nada sigue en Remotion', {
  skip: !existsSync(CARPETA)
}, async () => {
  const { motorDe } = await motorArmado(false)
  assert.equal(motorDe({ motor: 'hyperframes' }), 'hyperframes')
  for (const estilo of [undefined, {}, { motor: 'otro' }]) assert.equal(motorDe(estilo), 'remotion')
})
