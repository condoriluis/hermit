import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, globSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { rutaPython } from './medios.ts'

/*
 * El pico del video terminado de un estilo. El master deja `sonido.wav` bien, pero al comprimirlo a AAC una mezcla de
 * golpes secos pasaba de −1 dBTP, y `hacer.py` acababa en «no pasa la comprobación» después de dibujarlo todo. Quien pega
 * el sonido a un video lo hace con `pico_audio.py`, el mismo arreglo del Editor (`unir-pico.test.ts`).
 */

const SKILLS = join(import.meta.dirname, '..', 'skills')
const SCRIPTS = join(SKILLS, 'video-base', 'scripts')
const python = rutaPython()
const hay = !spawnSync('ffmpeg', ['-version']).error && !spawnSync(python, ['--version']).error
let carpeta = ''

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return `${r.stdout}${r.stderr}`
}

const pegado = ['-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000']

/** Un proyecto con su video mudo, su `public/sonido.wav` ya masterizado y `siempre.mp4`, lo que salía de juntarlos. */
function proyecto(nombre: string, mezcla: string) {
  const dir = join(carpeta, nombre)
  mkdirSync(join(dir, 'public'), { recursive: true })
  const crudo = join(carpeta, `${nombre}-crudo.wav`)
  const sonido = join(dir, 'public', 'sonido.wav')
  const mudo = join(dir, 'mudo.mp4')
  ffmpeg('-f', 'lavfi', '-i', `aevalsrc='${mezcla}':d=6:s=48000`, '-ac', '2', crudo)
  spawnSync('node', [join(SCRIPTS, 'masterizar.mjs'), crudo, sonido, '--pico', '-1.5'])
  ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=108x192:r=30:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', mudo)
  ffmpeg('-i', mudo, '-i', sonido, ...pegado, '-movflags', '+faststart', join(dir, 'siempre.mp4'))
}

before(() => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-estilos-pico-'))
  // Una voz (un tono que sube y baja) con golpes de ruido de 20 ms encima, y la misma sin golpes.
  const voz = '0.3*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*3*t))'
  proyecto('golpes', `${voz}+0.9*lt(mod(t+0.125,0.5),0.02)*(2*random(1)-1)`)
  proyecto('normal', `${voz}+0.1*sin(2*PI*660*t)`)
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

function mide(archivo: string) {
  const dice = ffmpeg('-i', archivo, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-')
  const resumen = dice.slice(dice.lastIndexOf('Summary:'))
  return {
    lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(resumen)?.[1]),
    pico: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(resumen)?.[1])
  }
}

/** La imagen de un video, paquete a paquete: la misma huella es la misma imagen, sin recodificar. */
const imagen = (archivo: string) =>
  spawnSync('ffmpeg', ['-v', 'error', '-i', archivo, '-map', '0:v', '-c', 'copy', '-f', 'framemd5', '-'], {
    encoding: 'utf8'
  }).stdout

/** Corre `codigo` (Python, con `BASE` en la ruta) en el proyecto `nombre`. */
function corre(nombre: string, codigo: string) {
  const dir = join(carpeta, nombre)
  const programa = `import sys\nfrom pathlib import Path\nsys.path.insert(0, sys.argv[1])\nraiz = Path(sys.argv[2])\n${codigo}`
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', programa, SCRIPTS, dir], { encoding: 'utf8' })
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  return { dir, dicho: r.stdout }
}

const CON_SONIDO = 'from entrega import con_sonido\ncon_sonido(raiz, raiz / "mudo.mp4", raiz / "final.mp4")'
// Uno que ya salió con su sonido (el render de Remotion, el short de Stickman): se arregla en su sitio.
const REVISAR =
  'import shutil\nfrom pico_audio import revisar\nshutil.copyfile(raiz / "siempre.mp4", raiz / "final.mp4")\nrevisar(raiz / "final.mp4")'

for (const [como, codigo] of Object.entries({ con_sonido: CON_SONIDO, revisar: REVISAR })) {
  test(`${como}: una mezcla con golpes secos sale a −14 LUFS y no pasa de −1 dBTP, sin tocar la imagen`, {
    skip: !hay
  }, (t) => {
    const { dir, dicho } = corre('golpes', codigo)
    const antes = mide(join(dir, 'siempre.mp4'))
    const sale = mide(join(dir, 'final.mp4'))
    t.diagnostic(`de ${antes.pico} dBTP y ${antes.lufs} LUFS a ${sale.pico} y ${sale.lufs}`)
    assert.ok(antes.pico > -0.9, `esta mezcla ya no enseña el fallo: ${antes.pico} dBTP`)
    assert.ok(sale.pico <= -1.1, `${sale.pico} dBTP`)
    assert.ok(Math.abs(sale.lufs + 14) <= 1, `${sale.lufs} LUFS`)
    assert.equal(imagen(join(dir, 'final.mp4')), imagen(join(dir, 'mudo.mp4')))
    assert.match(dicho, /Al comprimirlo, el pico pasaba a/)
    assert.deepEqual(readdirSync(dir).sort(), ['final.mp4', 'mudo.mp4', 'public', 'siempre.mp4'], 'no deja restos')
  })

  test(`${como}: lo que ya pasaba sale igual, byte a byte`, { skip: !hay }, () => {
    const { dir, dicho } = corre('normal', codigo)
    assert.ok(readFileSync(join(dir, 'final.mp4')).equals(readFileSync(join(dir, 'siempre.mp4'))))
    assert.equal(dicho, '')
  })
}

test('el que sale justo en −1 dBTP baja hasta dejar margen, y el que ya lo deja no se toca', { skip: !hay }, (t) => {
  // La mezcla normal, subida o bajada hasta que su AAC mide eso (#847). Lo que mide depende de la versión de FFmpeg, y de
  // una décima a otra puede saltar: «con margen» vale cualquiera que lo deje.
  const normal = join(carpeta, 'normal')
  for (const [nombre, desde, hasta] of [
    ['justo', -1, -1],
    ['con-margen', -1.4, -1.1]
  ] as const) {
    const dir = join(carpeta, nombre)
    mkdirSync(join(dir, 'public'), { recursive: true })
    copyFileSync(join(normal, 'mudo.mp4'), join(dir, 'mudo.mp4'))
    const centro = (desde + hasta) / 2 - mide(join(normal, 'siempre.mp4')).pico
    let pico = NaN
    for (let i = 0; i < 21 && !(pico >= desde && pico <= hasta); i++) {
      const sonido = join(dir, 'public', 'sonido.wav')
      const sube = centro + Math.ceil(i / 2) * 0.03 * (i % 2 ? 1 : -1)
      ffmpeg('-i', join(normal, 'public', 'sonido.wav'), '-af', `volume=${sube}dB`, '-c:a', 'pcm_s24le', sonido)
      ffmpeg('-i', join(dir, 'mudo.mp4'), '-i', sonido, ...pegado, '-movflags', '+faststart', join(dir, 'siempre.mp4'))
      pico = mide(join(dir, 'siempre.mp4')).pico
    }
    assert.ok(pico >= desde && pico <= hasta, `la mezcla de la prueba «${nombre}»: ${pico} dBTP`)
  }
  for (const codigo of [CON_SONIDO, REVISAR]) {
    const { dir } = corre('justo', codigo)
    const sale = mide(join(dir, 'final.mp4')).pico
    t.diagnostic(`de −1 a ${sale} dBTP`)
    assert.ok(sale <= -1.1, `${sale} dBTP`)
    const ya = corre('con-margen', codigo).dir
    assert.ok(readFileSync(join(ya, 'final.mp4')).equals(readFileSync(join(ya, 'siempre.mp4'))))
  }
})

test('ningún estilo pega el sonido por su cuenta: todos usan pico_audio.py', () => {
  // Los que copian la imagen y comprimen el sonido en la misma orden. `terminar.py` de video-propio: una pista muda.
  const sueltos = globSync('*/{scripts,components}/*.py', { cwd: SKILLS }).filter((f) =>
    /"-c:v",\s*"copy",\s*"-c:a",\s*"aac"/.test(readFileSync(join(SKILLS, f), 'utf8'))
  )
  assert.deepEqual(sueltos.map((f) => f.replaceAll('\\', '/')).sort(), [
    'video-base/scripts/pico_audio.py',
    'video-propio/scripts/terminar.py'
  ])
})
