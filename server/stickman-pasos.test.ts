/**
 * Los pasos de SKILL.md de video-stickman que corren un programa, tal como están escritos: desde la carpeta de un proyecto
 * que vive fuera de la skill. Sin voz, sin render y sin red: la voz es inventada, y `npx` y Pillow van de mentira.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  cpSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { pythonDelSistema } from './medios.ts'

const SKILL = join(import.meta.dirname, '..', 'skills', 'video-stickman')
const raiz = mkdtempSync(join(tmpdir(), 'hermit-stickman-pasos-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

/** Un proyecto nuevo con estas partes de la plantilla y estos archivos encima. */
function proyecto(nombre: string, partes: string[], archivos: Record<string, string> = {}) {
  const carpeta = join(raiz, nombre)
  for (const parte of partes) cpSync(join(SKILL, 'plantilla', parte), join(carpeta, parte), { recursive: true })
  for (const [ruta, texto] of Object.entries(archivos)) {
    mkdirSync(dirname(join(carpeta, ruta)), { recursive: true })
    writeFileSync(join(carpeta, ruta), texto)
  }
  return carpeta
}

/** Un programa de Python desde esa carpeta. Lo que dice, con `\n` en todos los sistemas: en Windows escribe `\r\n`. */
function python(cwd: string, args: string[], env = process.env) {
  const r = spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', ...args], { cwd, env, encoding: 'utf8' })
  return { ok: r.status === 0, dice: (r.stdout + r.stderr).replaceAll('\r\n', '\n').trim() }
}

/** Cada archivo de la skill con su tamaño y su fecha: si un paso escribe ahí, cambia. */
const laSkill = () =>
  globSync('**/*', { cwd: SKILL, exclude: (f) => f === '__pycache__' || f === 'node_modules' })
    .map((f) => ({ f, s: statSync(join(SKILL, f)) }))
    .filter(({ s }) => s.isFile())
    .map(({ f, s }) => `${f} ${s.size} ${s.mtimeMs}`)
    .sort()

test('paso 4: escribir_palabras.py lee la voz del proyecto y escribe ahí, sin tocar la skill', () => {
  const palabras = ['¿Qué?', '¡Sí!', 'Costó', 'un', '"ojo"', 'de', 'cara.'].map((w, i) => ({ w, s: i, e: i + 0.456 }))
  const voz = JSON.stringify({ duracion: 8, palabras })
  const carpeta = proyecto('mi señal', [], { 'src/datos/voz.json': voz })
  const antes = laSkill()
  const paso = () => python(carpeta, [join(SKILL, 'scripts', 'escribir_palabras.py')])

  const r = paso()
  assert.ok(r.ok, r.dice)
  assert.match(r.dice, /^7 palabras -> /)
  assert.equal(
    readFileSync(join(carpeta, 'src', 'palabras.ts'), 'utf8'),
    `// Palabras de la voz (tiempos en segundos). Lo genera scripts/escribir_palabras.py desde
// src/datos/voz.json: no editar a mano, se pisa en cada voz nueva.
export const PALABRAS: [string, number, number][] = [
  ["¿Qué?", 0.00, 0.46], ["¡Sí!", 1.00, 1.46], ["Costó", 2.00, 2.46], ["un", 3.00, 3.46], ["\\"ojo\\"", 4.00, 4.46], ["de", 5.00, 5.46],
  ["cara.", 6.00, 6.46]
];
`
  )

  // Sin la voz sigue parando con el mismo aviso.
  rmSync(join(carpeta, 'src', 'datos', 'voz.json'))
  assert.deepEqual(paso(), {
    ok: false,
    dice: 'falta src/datos/voz.json: primero alinear.py (y acelerar.py si acelera la voz)'
  })
  assert.deepEqual(laSkill(), antes)
})

// Pillow de mentira: solo abre la letra, como el de verdad, y dice cuál es dentro del proyecto.
const PIL = `
from pathlib import Path
from unittest.mock import MagicMock

Image, ImageDraw, ImageFont = MagicMock(), MagicMock(), MagicMock()
ImageDraw.Draw.return_value.textbbox.return_value = (0, 0, 10, 10)


def letra(ruta, tam):
    Path(ruta).read_bytes()
    print("letra:", Path(ruta).resolve().relative_to(Path.cwd().resolve()).as_posix())


ImageFont.truetype = letra
`

test('tools/portada.py escribe el título con una letra que ya trae el proyecto, en cualquier sistema', () => {
  const carpeta = proyecto('portada', ['tools/portada.py', 'public/fonts'])
  const falsos = proyecto('falsos', [], {
    'PIL/__init__.py': PIL,
    npx: '#!/bin/sh\nexit 0\n',
    'npx.cmd': '@exit /b 0\r\n'
  })
  chmodSync(join(falsos, 'npx'), 0o755)
  // En Windows la variable se llama `Path`: con dos nombres, manda cualquiera.
  const clave = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  const env = { ...process.env, PYTHONPATH: falsos, [clave]: `${falsos}${delimiter}${process.env[clave]}` }
  const r = python(carpeta, [join('tools', 'portada.py'), 'video.mp4', 'El soldado'], env)
  assert.deepEqual(r, { ok: true, dice: 'letra: public/fonts/Arimo-Bold.ttf\nportada.png lista' })
})
