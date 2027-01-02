import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { rutaPython } from './medios.ts'

/*
 * El pico del audio ya comprimido (#352). El master deja el WAV en −1 dBTP, pero el AAC de una mezcla de golpes secos lo
 * subía hasta 4 dB. `mezclar` de `unir.py` mide el AAC y, solo si se pasa, masteriza más bajo y comprime otra vez. Una
 * mezcla normal se comprime una vez, y su AAC es el de siempre byte a byte. Sin FFmpeg ni Python, se salta.
 */

const SCRIPTS = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts')
const python = rutaPython()
const hay = !spawnSync('ffmpeg', ['-version']).error && !spawnSync(python, ['--version']).error
let carpeta = ''

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-y', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return r.stderr
}

before(() => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-unir-pico-'))
  // Golpes de ruido de 20 ms, y una mezcla normal: un tono que sube y baja como una voz sobre otro seguido.
  const golpes = '0.9*lt(mod(t+0.125,0.25),0.02)*(2*random(1)-1)'
  const normal = '0.3*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*3*t))+0.1*sin(2*PI*660*t)'
  ffmpeg('-f', 'lavfi', '-i', `aevalsrc='${golpes}':d=3:s=48000`, '-ac', '2', join(carpeta, 'golpes.wav'))
  ffmpeg('-f', 'lavfi', '-i', `aevalsrc='${normal}':d=3:s=48000`, '-ac', '2', join(carpeta, 'normal.wav'))
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/** `mezclar` de verdad sobre `<mezcla>.wav`, tras `antes` (Python): su M4A, lo que dijo y cuántas veces hizo cada cosa. */
function mezclar(caso: string, mezcla: string, tasa: string, antes: string[] = []) {
  const dir = join(carpeta, caso)
  mkdirSync(dir)
  const programa = [
    'import subprocess, sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'import unir',
    'veces = {"masteres": 0, "aac": 0}',
    'class Popen(subprocess.Popen):',
    '    def __init__(self, args, *a, **k):',
    '        veces["masteres"] += str(args[1]).endswith("masterizar.mjs")',
    '        veces["aac"] += "aac" in args',
    '        super().__init__(args, *a, **k)',
    'subprocess.Popen = Popen',
    ...antes,
    'mezcla, dir, tasa = sys.argv[2:]',
    'unir.mezclar((["-i", mezcla], "[0:a]anull[a]", "[a]"), Path(dir), True, "m4a", tasa, Path(dir) / "sale.m4a")',
    'print("VECES", veces["masteres"], veces["aac"])'
  ].join('\n')
  const wav = join(carpeta, `${mezcla}.wav`)
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', programa, SCRIPTS, wav, dir, tasa], { encoding: 'utf8' })
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  assert.deepEqual(readdirSync(dir), ['sale.m4a'], 'no deja restos')
  const [, masteres, aac] = /^VECES (\d+) (\d+)/m.exec(r.stdout) ?? []
  return { m4a: join(dir, 'sale.m4a'), dicho: r.stdout, masteres: Number(masteres), aac: Number(aac) }
}

/** El AAC de siempre: un master y una compresión, sin medir. */
function deSiempre(mezcla: string, tasa: string) {
  const crudo = join(carpeta, `crudo-${mezcla}.wav`)
  const master = join(carpeta, `master-${mezcla}.wav`)
  const m4a = join(carpeta, `siempre-${mezcla}-${tasa}.m4a`)
  ffmpeg('-i', join(carpeta, `${mezcla}.wav`), '-c:a', 'pcm_s16le', crudo)
  spawnSync('node', [join(SCRIPTS, 'masterizar.mjs'), crudo, master])
  ffmpeg('-i', master, '-c:a', 'aac', '-b:a', tasa, '-f', 'mp4', m4a)
  return m4a
}

const pico = (archivo: string) => {
  const dice = ffmpeg('-i', archivo, '-af', 'ebur128=peak=true', '-f', 'null', '-')
  return Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(dice.slice(dice.lastIndexOf('Summary:')))?.[1])
}

test('el AAC de una mezcla de golpes secos no pasa de −1 dBTP, a cualquier tasa', { skip: !hay }, (t) => {
  const antes: number[] = []
  for (const tasa of ['128k', '192k', '320k']) {
    antes.push(pico(deSiempre('golpes', tasa)))
    const m = mezclar(`golpes-${tasa}`, 'golpes', tasa)
    t.diagnostic(`${tasa}: de ${antes.at(-1)} a ${pico(m.m4a)} dBTP en ${m.aac} compresiones`)
    assert.ok(pico(m.m4a) <= -1.1, `${tasa}: ${pico(m.m4a)} dBTP`)
    assert.equal(m.aac > 1, (antes.at(-1) ?? 0) > -1.1, 'solo se repite si se pasa')
  }
  assert.ok(Math.max(...antes) > -1, `esta mezcla ya no enseña el fallo: ${antes} dBTP`)
})

test('una mezcla normal se comprime una sola vez y su AAC es el de siempre, byte a byte', { skip: !hay }, () => {
  const m = mezclar('normal', 'normal', '192k')
  assert.deepEqual([m.masteres, m.aac], [1, 1])
  assert.ok(readFileSync(m.m4a).equals(readFileSync(deSiempre('normal', '192k'))))
  assert.doesNotMatch(m.dicho, /Al comprimirlo/)
})

test('si no hay forma de llegar, o una vuelta falla, sale el AAC de menos pico', { skip: !hay }, () => {
  // Lo que «mide» cada compresión: ninguna llega, y la tercera es la que menos se pasa. Se guarda la que toca.
  const mide = [
    'picos = [2.0, 1.0, 0.2, 0.9, 0.5, 0.7]',
    'vistos = []',
    'def pico_de(ruta):',
    '    vistos.append(ruta.read_bytes())',
    '    return picos[len(vistos) - 1]',
    'unir.pico_de = pico_de'
  ]
  const comprueba = [
    'normal = unir.bajar_pico',
    'def bajar_pico(*a):',
    '    dicho = normal(*a)',
    '    assert a[3].read_bytes() == vistos[2]',
    '    return dicho',
    'unir.bajar_pico = bajar_pico'
  ]
  const lejos = mezclar('lejos', 'golpes', '192k', [...mide, ...comprueba])
  assert.deepEqual([lejos.masteres, lejos.aac], [6, 6])
  assert.match(lejos.dicho, /pasaba a 2\.0 dBTP: masterizado más bajo, queda en 0\.2/)

  // El segundo master se rompe sin dejar su WAV.
  const rompe = [
    'unir.pico_de = lambda ruta: 1.0',
    'master = unir.correr_master',
    'def correr_master(crudo, sonido, *mas):',
    '    return (1, [], "se rompió") if mas else master(crudo, sonido)',
    'unir.correr_master = correr_master'
  ]
  const roto = mezclar('roto', 'golpes', '192k', rompe)
  assert.ok(readFileSync(roto.m4a).equals(readFileSync(deSiempre('golpes', '192k'))))
  assert.match(roto.dicho, / → ahora /)
})
