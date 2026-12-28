import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { rutaPython } from './medios.ts'

/*
 * Con qué calidad pide su video cada estilo del motor (issue 726). El «Renderizar» del Editor (`final.py`) corre de verdad
 * hasta el render, que no llega a salir: se anota lo que se le pide a `render.cjs` y ahí para.
 */

const SKILLS = join(import.meta.dirname, '..', 'skills')
const BASE = ['--muted', '--concurrency=66%', '--crf=18', '--x264-preset=veryfast']
const COLOR = ['--pixel-format=yuv420p', '--color-space=bt709']
const DE_SIEMPRE = [...BASE, ...COLOR]
const COLLAGE = [...DE_SIEMPRE, '--crf=23', '--x264-preset=medium']

// Corre el script (o llama a `dibujar_video` de un hacer.py) con el render cambiado por uno que solo se anota.
const ANOTA = `
import json, runpy, subprocess, sys
from pathlib import Path
de_verdad = subprocess.run
def anota(cmd, *a, **k):
    if isinstance(cmd, list) and any(str(c).endswith("render.cjs") for c in cmd):
        print("PIDE" + json.dumps([str(c) for c in cmd]), flush=True)
        raise SystemExit(0)
    return de_verdad(cmd, *a, **k)
subprocess.run = anota
script = sys.argv[-1]
sys.argv = [script]
if script.endswith("hacer.py"):
    m = runpy.run_path(script, run_name="collage")
    m["dibujar_video"](Path.cwd(), Path("out/_mudo.mp4"))
else:
    runpy.run_path(script, run_name="__main__")
`

/** Las opciones que `script` le pasa al render en un proyecto de `segundos`, sin la salida, la composición ni los cuadros. */
function pide(estilo: string, script: string, prefijo: string, segundos: number): string[] {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-calidad-'))
  try {
    const dir = join(casa, `${prefijo}prueba`)
    for (const d of ['src', 'public', 'out']) mkdirSync(join(dir, d), { recursive: true })
    const edicion = { ancho: 1080, alto: 1920, fps: 30, duracion: segundos * 30, clips: [], videos: [] }
    writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify(edicion))
    writeFileSync(join(dir, 'escenas.json'), '{}')
    writeFileSync(join(dir, 'public', 'sonido.wav'), '')
    const archivo = join(SKILLS, estilo, 'scripts', script)
    const r = spawnSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', ANOTA, '--', archivo], {
      cwd: dir,
      encoding: 'utf8'
    })
    const linea = r.stdout.split('\n').find((l) => l.startsWith('PIDE'))
    assert.ok(linea, `${estilo}/${script}: no llegó al render\n${r.stdout}${r.stderr}`)
    const cmd = JSON.parse(linea.slice(4)) as string[]
    return cmd.slice(3).filter((o) => !/^--(id|antes|props|frames)=/.test(o))
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
}

const OTROS: [string, string][] = [
  ['video-crimen', 'crimen-'],
  ['video-top', 'top-'],
  ['publicidad', 'publicidad-'],
  ['datos-animados', 'datos-'],
  ['video-reddit', 'reddit-'],
  ['historia-real', 'historia-'],
  ['video-politica', 'politica-'],
  ['mapas-animados', 'mapas-'],
  ['por-dentro', 'dentro-']
]

for (const [estilo, prefijo] of OTROS)
  test(`${estilo}: su «Renderizar» pide la calidad de siempre`, () => {
    assert.deepEqual(pide(estilo, 'final.py', prefijo, 80), DE_SIEMPRE)
  })

test('collage: el «Renderizar» pide la calidad del estilo, de una vez y por partes', () => {
  // La última opción repetida es la que cuenta en `render.cjs`.
  assert.deepEqual(pide('reel-collage', 'final.py', 'reel-', 40), COLLAGE)
  assert.deepEqual(pide('reel-collage', 'final.py', 'reel-', 120), COLLAGE)
})

test('collage: hacer.py pide lo mismo que el «Renderizar»', {
  skip:
    spawnSync(rutaPython(), ['-I', '-c', 'import numpy, PIL']).status === 0 ? false : 'sin Python con numpy y Pillow'
}, () => {
  assert.deepEqual(pide('reel-collage', 'hacer.py', 'reel-', 80), pide('reel-collage', 'final.py', 'reel-', 80))
})

test('las partes ya hechas con otra calidad no se aprovechan, y sin calidad propia la marca es la de antes', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-calidad-'))
  try {
    mkdirSync(join(casa, 'src'))
    writeFileSync(join(casa, 'src', 'edicion.json'), JSON.stringify({ fps: 30, duracion: 3600 }))
    const r = spawnSync(
      rutaPython(),
      [
        '-I',
        '-B',
        '-X',
        'utf8',
        '-c',
        `
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import partes
def para(*a, **k): raise KeyboardInterrupt
partes._render, partes.comprobar_disco = para, lambda *a: None
raiz = Path.cwd()
def marca(**k):
    try: partes.dibujar(raiz, raiz / "v.mp4", "X", **k)
    except KeyboardInterrupt: pass
    return (raiz / "out/partes/huella.txt").read_text(encoding="utf-8")
assert marca() == partes.huella(raiz)
(raiz / "out/partes/001.mp4").write_bytes(b"x")
marca()
assert (raiz / "out/partes/001.mp4").exists()
assert marca(calidad=("--crf=23",)) != partes.huella(raiz)
assert not (raiz / "out/partes/001.mp4").exists()
`,
        join(SKILLS, 'video-base', 'scripts')
      ],
      { cwd: casa, encoding: 'utf8' }
    )
    assert.equal(r.status, 0, r.stderr)
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})
