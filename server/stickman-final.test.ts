/**
 * El render de video-stickman por sus dos caminos, tal como se piden: `scripts/final.py` (el «Renderizar» del Editor) y el
 * `npm run render` del proyecto. Sin módulos, sin Chrome y sin FFmpeg: el dibujo, el volumen y la comprobación van de
 * mentira y anotan lo que reciben; lo demás de video-base es lo de verdad.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
cpSync(join(SKILLS, 'video-stickman', 'scripts', 'final.py'), join(skills, 'video-stickman', 'scripts', 'final.py'))
escribir(
  join(base, 'render.cjs'),
  `const fs = require('node:fs')
fs.writeFileSync('recibido.json', JSON.stringify(process.argv.slice(3)))
fs.writeFileSync(process.argv[2], 'nuevo')
`
)
escribir(
  join(base, 'comprobar.mjs'),
  `const mal = process.env.PRUEBA_FALLA === '1'
console.log(mal ? '✘ cuadros negros  0.00–0.07 s' : '✔ todo')
process.exit(mal ? 1 : 0)
`
)

/** Un proyecto recién hecho, con el video de un render anterior. */
function proyecto(nombre: string) {
  const carpeta = join(raiz, nombre)
  for (const f of ['package.json', 'src/index.ts']) cpSync(join(PLANTILLA, f), join(carpeta, f))
  cpSync(join(PLANTILLA, 'tools'), join(carpeta, 'tools'), { recursive: true, filter: (f) => !f.endsWith('banco') })
  escribir(
    join(carpeta, 'tools', 'volumen.mjs'),
    `import { copyFileSync } from 'node:fs'
copyFileSync(process.argv[2], process.argv[3])
`
  )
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
    assert.equal(readFileSync(join(carpeta, 'out', 'video.mp4'), 'utf8'), 'nuevo')
  })

  test(`${camino}: si la comprobación falla, queda el video de antes`, () => {
    const carpeta = proyecto(`mal ${camino}`)
    const r = correr(carpeta, true)
    assert.notEqual(r.status, 0)
    assert.match(`${r.stdout}${r.stderr}`, /queda el video de antes/)
    assert.equal(readFileSync(join(carpeta, 'out', 'video.mp4'), 'utf8'), 'el de antes')
    for (const resto of ['_sin_volumen.mp4', '_video-listo.mp4', '.render.lock'])
      assert.equal(existsSync(join(carpeta, 'out', resto)), false, `quedó ${resto}`)
  })
}

// `ThreeCanvas` dibuja una vez por fotograma. Si se monta antes que su escena, el primer cuadro de cada pestaña del
// render sale negro: 2 con dos pestañas, 4 con cuatro (medido).
test('Video.tsx: el lienzo 3D no se monta hasta tener su escena', () => {
  const video = readFileSync(join(PLANTILLA, 'src', 'Video.tsx'), 'utf8')
  assert.match(video, /\{ok \? \(\s*<ThreeCanvas [^\n]*>\s*<Escena [^\n]*\/>\s*<\/ThreeCanvas>\s*\) : null\}/)
})
