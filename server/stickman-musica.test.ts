/**
 * «Sin música» en Stickman: `musica: false` en la ficha. Se mira en lo que suena en la composición (la vista previa y el
 * render son la misma), en lo que se declara al Editor y, si esta máquina ya tiene los módulos y el navegador del estilo,
 * en un render de verdad con un tono en el lugar de la voz. No instala ni descarga nada: sin ellos, el render se salta.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { build } from 'esbuild'
import { pythonDelSistema } from './medios.ts'

const REPO = join(import.meta.dirname, '..')
const SKILLS = join(REPO, 'skills')
const SKILL = join(SKILLS, 'video-stickman')
const PLANTILLA = join(SKILL, 'plantilla')
const raiz = mkdtempSync(join(tmpdir(), 'hermit-stickman-musica-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
let hechos = 0

/** Un proyecto con la plantilla de verdad y esta `musica` (tal cual en TypeScript) en su ficha. */
function proyecto(musica?: string) {
  const carpeta = join(raiz, `proyecto-${hechos++}`)
  cpSync(PLANTILLA, carpeta, { recursive: true, filter: (f) => !/[\\/](banco|__pycache__|node_modules)$/.test(f) })
  const ficha = join(carpeta, 'src', 'ficha.ts')
  if (musica)
    writeFileSync(ficha, readFileSync(ficha, 'utf8').replace(/(FICHA: Ficha = \{)/, `$1\n  musica: ${musica},`))
  const palabras = [
    ['Uno', 0.4, 1.4],
    ['dos.', 2.6, 3.4]
  ]
  writeFileSync(
    join(carpeta, 'src', 'palabras.ts'),
    `export const PALABRAS: [string, number, number][] = ${JSON.stringify(palabras)};\n`
  )
  return carpeta
}

/** Lo que suena en la composición: cada `<Audio>` que dibuja, con lo que no es sonido de mentira. */
async function suena(carpeta: string): Promise<string[]> {
  const MENTIRA = `
    const nada = new Proxy(function () {}, { get: (o, k) => (k in o ? o[k] : nada), apply: () => nada, construct: () => nada });
    module.exports = new Proxy({
      staticFile: (s) => s, delayRender: () => 0, continueRender: () => {}, useCurrentFrame: () => 0,
      Audio: (p) => { globalThis.__suena.push(p.src); return null; },
      AbsoluteFill: (p) => p.children, Sequence: (p) => p.children, ThreeCanvas: () => null,
      camaraPorPlanos: () => ({ pos: { distanceTo: () => 0 }, plano: { t: 0 }, indice: 0 }),
      montar: () => ({ sujetos: {}, Mundo: () => null })
    }, { get: (o, k) => (k in o ? o[k] : k === '__esModule' ? undefined : nada) });`
  const r = await build({
    stdin: {
      contents: `import React from 'react'
        import { renderToStaticMarkup } from 'react-dom/server'
        import { Video } from './src/Video'
        export const dibuja = () => renderToStaticMarkup(<Video />)`,
      resolveDir: carpeta,
      loader: 'tsx'
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    nodePaths: [join(REPO, 'node_modules')],
    logLevel: 'silent',
    plugins: [
      {
        name: 'de-mentira',
        setup(b) {
          b.onResolve(
            { filter: /^(remotion|@remotion\/|@react-three\/|three(\/|$))|^\.\/(motor|camara|dibujo|revisor)$/ },
            () => ({ path: 'mentira', namespace: 'falso' })
          )
          b.onLoad({ filter: /.*/, namespace: 'falso' }, () => ({ contents: MENTIRA, loader: 'js' }))
        }
      }
    ]
  })
  const salida = join(raiz, `video-${hechos++}.cjs`)
  writeFileSync(salida, r.outputFiles[0].contents)
  const g = globalThis as unknown as { __suena: string[] }
  g.__suena = []
  createRequire(import.meta.url)(salida).dibuja()
  return g.__suena
}

const python = (cwd: string, script: string) => {
  const r = spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', join(SKILL, 'scripts', script)], {
    cwd,
    encoding: 'utf8'
  })
  return { ok: r.status === 0, dice: (r.stdout + r.stderr).replaceAll('\r\n', '\n') }
}

const MUSICA = 'stickman/sonidos/musica.wav'

test('con `musica: false` la composición no la suena; sin declararlo, suena como siempre', async () => {
  assert.deepEqual(await suena(proyecto()), ['voz.wav', MUSICA])
  assert.deepEqual(await suena(proyecto('false')), ['voz.wav'])
})

test('con `musica: false` el Editor no recibe pista de música, aunque el archivo esté', () => {
  const declara = (musica?: string) => {
    const carpeta = proyecto(musica)
    // El esbuild y el React del proyecto son los del repo.
    for (const [paquete, archivo, que] of [
      ['esbuild', 'index.js', 'esbuild'],
      ['react', 'index.js', 'react'],
      ['react', 'jsx-runtime.js', 'react/jsx-runtime']
    ]) {
      const sitio = join(carpeta, 'node_modules', paquete)
      mkdirSync(sitio, { recursive: true })
      writeFileSync(join(sitio, 'package.json'), '{"type":"commonjs"}')
      const suyo = JSON.stringify(createRequire(import.meta.url).resolve(que))
      writeFileSync(join(sitio, archivo), `module.exports = require(${suyo})`)
    }
    const r = python(carpeta, 'declarar.py')
    assert.ok(r.ok, r.dice)
    assert.ok(existsSync(join(carpeta, 'public', MUSICA)))
    const { sonido } = JSON.parse(readFileSync(join(carpeta, 'src', 'edicion.json'), 'utf8'))
    return { sonido, dice: r.dice }
  }
  const con = declara()
  const { ganancia, ...pista } = con.sonido.musica
  // La última palabra acaba en 3,4 s y el video sigue 1,5 s más.
  assert.deepEqual(pista, { src: MUSICA, desde: 0, hasta: 147, volumen: 0.3 })
  // Bajo la voz queda en 0,16; en la pausa de 1,2 s sube, y en el último cuadro ya no suena.
  const suena = (s: number) => Math.round(0.3 * ganancia[s * 20] * 100) / 100
  assert.deepEqual([suena(1), suena(2.1), suena(3), suena(4.1), suena(4.9)], [0.16, 0.3, 0.16, 0.3, 0])
  assert.match(con.dice, /, voz, música/)
  const sin = declara('false')
  assert.deepEqual(Object.keys(sin.sonido), ['voz', 'sfx'])
  assert.deepEqual(sin.sonido.voz, con.sonido.voz)
  assert.match(sin.dice, /, voz$/m)
})

// ——— El render de verdad ———

/** Los módulos del estilo, si algún video de esta máquina ya los puso (`casa_de` de espacio.py), con su navegador. */
const huella = createHash('sha1')
  .update(readFileSync(join(PLANTILLA, 'package-lock.json')))
  .digest('hex')
  .slice(0, 10)
const LOCAL = process.env.LOCALAPPDATA || join(homedir(), '.cache')
const modulos = join(LOCAL, 'hermit-modulos', `video-stickman-${huella}`, 'node_modules')
const falta = !existsSync(join(modulos, '@remotion', 'renderer'))
  ? 'sin los módulos de Stickman en esta máquina'
  : !existsSync(join(modulos, '.remotion', 'chrome-headless-shell', 'VERSION'))
    ? 'sin el navegador de Remotion en esta máquina'
    : spawnSync('ffmpeg', ['-version']).status !== 0 && 'sin FFmpeg'

/** El volumen medio de ese tramo, en dB (−91 es el silencio de 16 bits). */
function volumen(video: string, desde: number, dura: number) {
  const r = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-nostdin', '-ss', `${desde}`, '-t', `${dura}`, '-i', video, '-vn', '-af', 'volumedetect'].concat([
      '-c:a',
      'pcm_s16le',
      '-f',
      'null',
      '-'
    ]),
    { encoding: 'utf8' }
  )
  return Number(/mean_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1])
}

test('un short sin música, renderizado de verdad, calla donde no hay voz', {
  skip: falta,
  timeout: 20 * 60_000
}, () => {
  const render = (musica?: string) => {
    const carpeta = proyecto(musica)
    // En un lienzo chico: el sonido es el mismo, y sin tarjeta de video el 3D a tamaño completo tarda minutos.
    const base = join(carpeta, 'src', 'base.ts')
    writeFileSync(base, readFileSync(base, 'utf8').replace('[1080, 1920]', '[270, 480]'))
    symlinkSync(modulos, join(carpeta, 'node_modules'), 'junction')
    // La voz: un tono en los segundos de cada palabra, y silencio en lo demás.
    const tono = 'aevalsrc=0.4*sin(2*PI*220*t)*(between(t\\,0.4\\,1.4)+between(t\\,2.6\\,3.4)):s=48000:d=4.2'
    const voz = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      tono,
      join(carpeta, 'public', 'voz.wav')
    ]
    assert.equal(spawnSync('ffmpeg', voz).status, 0)
    // Los dos pasos de `npm run render` y de `final.py`, con el master de sonido.
    const video = join(carpeta, 'out', 'video.mp4')
    const crudo = join(carpeta, 'out', '_sin_volumen.mp4')
    for (const paso of [
      [join(SKILLS, 'video-base', 'scripts', 'render.cjs'), crudo, '--id=Video'],
      [join('tools', 'volumen.mjs'), crudo, video]
    ]) {
      const env = { ...process.env, HERMIT_SKILLS: SKILLS }
      const r = spawnSync(process.execPath, paso, { cwd: carpeta, env, encoding: 'utf8' })
      assert.equal(r.status, 0, (r.stdout + r.stderr).slice(-2000))
    }
    return { voz: volumen(video, 0.6, 0.6), callado: [volumen(video, 1.7, 0.6), volumen(video, 3.65, 0.4)] }
  }
  const sin = render('false')
  assert.ok(sin.voz > -30, JSON.stringify(sin))
  for (const v of sin.callado) assert.ok(v < -70, JSON.stringify(sin))
  // Sin declararlo, la música del kit suena ahí: el silencio de arriba es por `musica: false`.
  const con = render()
  for (const v of con.callado) assert.ok(v > -50, JSON.stringify(con))
})
