import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Objeto } from '../../skills/por-dentro/plantilla/src/mecanismo.ts'
import type { Cajas, Plan } from '../../skills/por-dentro/plantilla/src/plan.ts'
import { guardar } from '../disco.ts'
import { rutaPython } from '../medios.ts'

export const RAIZ = join(import.meta.dirname, '..', '..')
export const SKILL = join(RAIZ, 'skills', 'por-dentro')
export const CUADRO = { vertical: [1080, 1920], horizontal: [1920, 1080] } as const
export type Cual = 'candado' | 'corazon'
export type Formato = keyof typeof CUADRO
export type Aspecto = 'estudio' | 'lamina' | 'cristal'

export type Capa = {
  id: string
  f0: number
  f1: number
  z: number
  html: string
  pieza: string
  editable?: boolean
  hueco?: string
}
export type Edicion = {
  ancho: number
  alto: number
  duracion: number
  fps: number
  css: string
  clips: Capa[]
  escenas: { nombre: string; f0: number; f1: number }[]
  dentro: Plan
  aspecto: Aspecto
  escenario: string
  portada: { f: number; v: { tam: number; renglones: string[] }; h: { tam: number; renglones: string[] } }
}
export type Paso = { momento: number; paso: number; tipo: string; f0: number; f1: number }
export type Armado = {
  ed: Edicion
  objeto: Objeto
  cajas: Cajas
  fallos: string[]
  golpes: [number, string, number][]
  pasos: Paso[]
}

/** Un programa de Python con los módulos del estilo y de la base a mano; lo último que imprime es JSON. */
export function python(programa: string, ...args: string[]) {
  const rutas = [join(SKILL, 'scripts'), join(SKILL, 'components'), join(RAIZ, 'skills', 'video-base', 'scripts')]
  const cabeza = `import json, sys\nfrom pathlib import Path\nsys.path[:0] = ${JSON.stringify(rutas)}`
  const salida = execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', `${cabeza}\n${programa}`, ...args], {
    encoding: 'utf8',
    maxBuffer: 1 << 28
  })
  return JSON.parse(salida.trim().split(/\r?\n/).at(-1) ?? 'null')
}

/** Uno de los videos de prueba en una carpeta, sin tono ni dibujos. */
export function video(cual: Cual | `gigantes/${string}`) {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-dentro-'))
  const dir = join(casa, 'dentro-prueba')
  mkdirSync(dir)
  const poner = join(import.meta.dirname, 'poner.py')
  execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', poner, cual, dir, '--solo-texto'])
  return { dir, borrar: () => rmSync(casa, { recursive: true, force: true }) }
}

export const leer = (dir: string, archivo: string) => readFileSync(join(dir, archivo), 'utf8').replaceAll('\r\n', '\n')
export function cambiar(dir: string, archivo: string, antes: string, despues: string) {
  const texto = leer(dir, archivo)
  assert.ok(texto.includes(antes), `${archivo} ya no dice «${antes}»`)
  writeFileSync(join(dir, archivo), texto.replace(antes, despues))
}
// biome-ignore lint/suspicious/noExplicitAny: el archivo se rompe a propósito
export function conJson(dir: string, archivo: string, f: (d: any) => void) {
  const d = JSON.parse(leer(dir, archivo))
  f(d)
  guardar(join(dir, archivo), JSON.stringify(d))
}

/** Lo que dice la revisión, sin las mallas: los errores de los cuatro archivos y los avisos, en un texto. */
export function revisa(dir: string, formato = '') {
  const [malos, avisos] = python(
    `
import montaje
leido, malos = montaje.revisar(Path(sys.argv[1]), sys.argv[2] or None)
print(json.dumps([[f"{a}: {x}" for a, xs in malos.items() for x in xs], [f"Aviso: {x}" for x in leido.get("avisos", [])]], ensure_ascii=False))`,
    dir,
    formato
  ) as string[][]
  return { bien: !malos.length, dice: [...malos, ...avisos].join('\n') }
}

/**
 * El video entero montado por el director, con los tiempos de su transcripción. Las piezas son las cajas de `cajas.json`
 * (`cajas.py` las saca de las mallas): Manifold no está en el repo. Por eso aquí no se mira si una pieza tapa a otra; eso se
 * prueba en un objeto de cajas, y el video de verdad, con `cuadros.py`.
 */
export function armar(cual: Cual, dir: string, formato: Formato, aspecto?: Aspecto): Armado {
  return python(
    `
import director, mallas, montaje
from momentos import tiempos_de_escenas
from subtitulos import palabras_tiempo
raiz = Path(sys.argv[1])
leido, malos = montaje.revisar(raiz, sys.argv[2])
if sys.argv[3]: leido["aspecto"] = sys.argv[3]
cajas = json.loads(Path(sys.argv[4]).read_text(encoding="utf-8"))
leido["objeto"] = mallas.al_lado(mallas.con_escala(leido["objeto"], leido["momentos"]), cajas)
voz = json.loads((raiz / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
total = voz[-1]["end"] + 2
escenas = tiempos_de_escenas([{k: p[k] for k in ("palabra", "vez") if k in p} for p in leido["planos"]], voz, total, de="momentos.json")
h = director.componer(leido, cajas, escenas, palabras_tiempo(voz, 0.0), total)
pasos = [{"momento": p["momento"], "paso": p["paso"], "tipo": leido["momentos"][p["momento"]]["tipo"], "f0": round(e["t0"] * 30), "f1": round(e["t1"] * 30)} for p, e in zip(leido["planos"], escenas)]
print(json.dumps({"ed": h.edicion, "objeto": leido["objeto"], "cajas": cajas, "fallos": h.fallos, "golpes": h.golpes, "pasos": pasos}, ensure_ascii=False))`,
    dir,
    formato,
    aspecto ?? '',
    join(import.meta.dirname, cual, 'cajas.json')
  )
}
