/**
 * El render de video-stickman por sus dos caminos, tal como se piden: `scripts/final.py` (el «Renderizar» del Editor) y el
 * `npm run render` del proyecto. Sin módulos, sin Chrome y sin FFmpeg: el dibujo, el volumen y la comprobación van de
 * mentira y anotan lo que reciben; lo demás de video-base es lo de verdad.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { pythonDelSistema } from './medios.ts'

const SKILLS = join(import.meta.dirname, '..', 'skills')
const PLANTILLA = join(SKILLS, 'video-stickman', 'plantilla')
const raiz = mkdtempSync(join(tmpdir(), 'hermit-stickman-final-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

const escribir = (ruta: string, texto: string) => {
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, texto)
}

const skills = join(raiz, 'skills')
const base = join(skills, 'video-base', 'scripts')
for (const f of readdirSync(join(SKILLS, 'video-base', 'scripts')).filter((f) => f.endsWith('.py')))
  cpSync(join(SKILLS, 'video-base', 'scripts', f), join(base, f))
for (const f of ['final.py', 'leer_video.py'])
  cpSync(join(SKILLS, 'video-stickman', 'scripts', f), join(skills, 'video-stickman', 'scripts', f))
// Lo que el short dice de sí mismo: aquí, su `medidas.json`.
escribir(
  join(skills, 'video-stickman', 'scripts', 'escribir.mjs'),
  "import { readFileSync } from 'node:fs'\nconsole.log(readFileSync('medidas.json', 'utf8'))\n"
)
escribir(
  join(base, 'render.cjs'),
  `const fs = require('node:fs')
fs.writeFileSync('recibido.json', JSON.stringify(process.argv.slice(3)))
fs.writeFileSync(process.argv[2], 'nuevo')
`
)
escribir(
  join(base, 'comprobar.mjs'),
  `import { writeFileSync } from 'node:fs'
writeFileSync('tamano.txt', process.argv.at(-1))
const mal = process.env.PRUEBA_FALLA === '1'
console.log(mal ? '✘ cuadros negros  0.00–0.07 s' : '✔ todo')
if (mal) console.log('· una línea larga'.repeat(200))
process.exit(mal ? 1 : 0)
`
)

/** Un proyecto recién hecho, con el video de un render anterior. */
function proyecto(nombre: string, ancho = 1080, alto = 1920) {
  const carpeta = join(raiz, nombre)
  for (const f of ['package.json', 'src/index.ts']) cpSync(join(PLANTILLA, f), join(carpeta, f))
  cpSync(join(PLANTILLA, 'tools'), join(carpeta, 'tools'), { recursive: true, filter: (f) => !f.endsWith('banco') })
  escribir(
    join(carpeta, 'tools', 'volumen.mjs'),
    `import { copyFileSync } from 'node:fs'
copyFileSync(process.argv[2], process.argv[3])
`
  )
  escribir(join(carpeta, 'medidas.json'), JSON.stringify({ ancho, alto }))
  escribir(join(carpeta, 'out', 'video.mp4'), 'el de antes')
  return carpeta
}

const temporal = join(raiz, 'tmp')
mkdirSync(temporal)
const entorno = (falla: boolean) => ({
  ...process.env,
  HERMIT_SKILLS: skills,
  // `final.py` barre los temporales viejos: que mire los de la prueba.
  TMPDIR: temporal,
  TEMP: temporal,
  TMP: temporal,
  PRUEBA_FALLA: falla ? '1' : '0'
})

const CAMINOS: Record<string, (cwd: string, falla: boolean) => ReturnType<typeof spawnSync>> = {
  'final.py': (cwd, falla) =>
    spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', join(skills, 'video-stickman', 'scripts', 'final.py')], {
      cwd,
      env: entorno(falla),
      encoding: 'utf8'
    }),
  // Como lo corre npm: el texto de `package.json` en la consola del sistema.
  'npm run render': (cwd, falla) =>
    spawnSync(JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')).scripts.render, {
      cwd,
      env: entorno(falla),
      encoding: 'utf8',
      shell: true
    })
}

for (const [camino, correr] of Object.entries(CAMINOS)) {
  test(`${camino}: pide yuv420p y bt709, y pone el video nuevo`, () => {
    const carpeta = proyecto(`bien ${camino}`)
    const r = correr(carpeta, false)
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`)
    const recibido: string[] = JSON.parse(readFileSync(join(carpeta, 'recibido.json'), 'utf8'))
    for (const opcion of ['--id=Video', '--pixel-format=yuv420p', '--color-space=bt709'])
      assert.ok(recibido.includes(opcion), `falta ${opcion}: ${recibido.join(' ')}`)
    assert.ok(
      recibido.some((o) => o.startsWith('--antes=') && o.endsWith('lienzo.cjs')),
      'falta lienzo.cjs'
    )
    assert.equal(readFileSync(join(carpeta, 'out', 'video.mp4'), 'utf8'), 'nuevo')
  })

  test(`${camino}: si la comprobación falla, queda el video de antes`, () => {
    const carpeta = proyecto(`mal ${camino}`)
    const r = correr(carpeta, true)
    assert.notEqual(r.status, 0)
    assert.match(`${r.stdout}${r.stderr}`, /queda el video de antes/)
    assert.match(String(r.stderr), /✘ cuadros negros/, 'no dice qué falló')
    assert.equal(readFileSync(join(carpeta, 'out', 'video.mp4'), 'utf8'), 'el de antes')
    for (const resto of ['_sin_volumen.mp4', '_video-listo.mp4', '.render.lock'])
      assert.equal(existsSync(join(carpeta, 'out', resto)), false, `quedó ${resto}`)
  })

  test(`${camino}: uno horizontal se comprueba a 1920x1080, esté declarado o no`, () => {
    const carpeta = proyecto(`apaisado ${camino}`, 1920, 1080)
    const mide = () => {
      const r = correr(carpeta, false)
      assert.equal(r.status, 0, `${r.stdout}${r.stderr}`)
      return readFileSync(join(carpeta, 'tamano.txt'), 'utf8')
    }
    assert.equal(mide(), '1920x1080', 'sin `src/edicion.json`')
    escribir(join(carpeta, 'src', 'edicion.json'), JSON.stringify({ ancho: 1920, alto: 1080 }))
    assert.equal(mide(), '1920x1080', 'declarado')
    // Uno viejo que ya no se puede leer se sigue dibujando, en vertical como hasta ahora.
    rmSync(join(carpeta, 'src', 'edicion.json'))
    rmSync(join(carpeta, 'medidas.json'))
    assert.equal(mide(), '1080x1920', 'sin leer')
  })
}

// `ThreeCanvas` dibuja una vez por fotograma. Si se monta antes que su escena, el primer cuadro de cada pestaña del
// render sale negro: 2 con dos pestañas, 4 con cuatro (medido).
for (const copia of ['plantilla', 'ejemplo'])
  test(`Video.tsx (${copia}): el lienzo 3D no se monta hasta tener su escena`, () => {
    const video = readFileSync(join(SKILLS, 'video-stickman', copia, 'src', 'Video.tsx'), 'utf8')
    assert.match(video, /\{ok \? \(\s*<ThreeCanvas [^\n]*>\s*<Escena [^\n]*\/>\s*<\/ThreeCanvas>\s*\) : null\}/)
  })

// Con `filter: blur()` a secas en el lienzo, sus bordes se mezclan con el fondo oscuro: un hilo gris en los cuatro lados. Y
// una capa de `backdrop-filter` encima refleja la imagen en la previa del Editor. Los dos dibujos se miden en
// `entrada-desenfoque.test.ts`, que sin navegador se salta; esto no.
for (const copia of ['plantilla', 'ejemplo'])
  test(`el desenfoque de la cámara deja el borde opaco (${copia})`, () => {
    const video = readFileSync(join(SKILLS, 'video-stickman', copia, 'src', 'Video.tsx'), 'utf8')
    assert.match(video, / blur\(\$\{blur\.toFixed\(1\)\}px\) url\(#opaco\)/)
    assert.match(video, /<filter id="opaco"/)
    assert.doesNotMatch(video, /backdropFilter/)
  })

const LIENZO = join(SKILLS, 'video-stickman', 'scripts', 'lienzo.cjs')
const deAntes = (salto: string) =>
  [
    '      <AbsoluteFill>',
    '        <ThreeCanvas width={W} height={H} gl={{ antialias: true }}>',
    '          {ok ? <Escena t={t} revisar={revisar} /> : null}',
    '        </ThreeCanvas>',
    '      </AbsoluteFill>'
  ].join(salto)

/** Corre `lienzo.cjs` como `render.cjs`, con un empaquetador de mentira que aplica las reglas que recibe a `Video.tsx`. */
async function empaquetado(nombre: string, video: string) {
  const carpeta = join(raiz, nombre)
  escribir(join(carpeta, 'package.json'), '{}')
  escribir(join(carpeta, 'src', 'Video.tsx'), video)
  escribir(
    join(carpeta, 'node_modules', '@remotion', 'bundler', 'index.js'),
    `const fs = require('node:fs')
exports.bundle = async (o) => {
  const archivo = require('node:path').join(o.rootDir, 'src', 'Video.tsx')
  let codigo = fs.readFileSync(archivo, 'utf8')
  for (const r of o.webpackOverride({ module: { rules: [] } }).module.rules)
    if (r.test.test(archivo)) for (const l of r.use) codigo = require(l)(codigo)
  fs.writeFileSync(o.outDir, codigo)
}
`
  )
  const paquete = join(carpeta, 'paquete.js')
  await createRequire(import.meta.url)(LIENZO)({ serveUrl: paquete, raiz: carpeta })
  assert.equal(readFileSync(join(carpeta, 'src', 'Video.tsx'), 'utf8'), video, 'tocó el archivo del usuario')
  return existsSync(paquete) ? readFileSync(paquete, 'utf8') : null
}

test('un short de antes: el paquete del render lleva el lienzo corregido y su Video.tsx no se toca', async () => {
  for (const [nombre, salto] of [
    ['lf', '\n'],
    ['crlf', '\r\n']
  ]) {
    const codigo = await empaquetado(`de antes ${nombre}`, deAntes(salto))
    assert.match(
      codigo ?? '',
      /\{ok \? \(<ThreeCanvas [^\n]*><Escena t=\{t\} revisar=\{revisar\} \/><\/ThreeCanvas>\) : null\}/
    )
  }
})

test('un short de ahora: no se empaqueta dos veces', async () => {
  assert.equal(await empaquetado('de ahora', readFileSync(join(PLANTILLA, 'src', 'Video.tsx'), 'utf8')), null)
})
