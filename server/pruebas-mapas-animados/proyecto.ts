import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Geometria, Mapa } from '../../skills/mapas-animados/plantilla/src/mapa.ts'
import { guardar } from '../disco.ts'
import { rutaPython } from '../medios.ts'

export const RAIZ = join(import.meta.dirname, '..', '..')
export const SKILL = join(RAIZ, 'skills', 'mapas-animados')
export const CUADRO = { vertical: [1080, 1920], horizontal: [1920, 1080] } as const
export type Formato = keyof typeof CUADRO
export type Aspecto = 'atlas' | 'noche' | 'cartel'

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
  mapa: Mapa
  aspecto: Aspecto
  portada: { f: number; cam: number[]; v: { renglones: string[] }; h: { renglones: string[] } }
}
export type Armado = { ed: Edicion; geo: Geometria; fallos: string[]; golpes: [number, string, number][] }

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

/** Uno de los dos videos en una carpeta, sin tono ni dibujos. */
export function video(cual: 'vuelta' | 'roma') {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-mapas-'))
  const dir = join(casa, 'mapas-prueba')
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

/** Lo que dice `hacer.py --revisa`, como lo corre el agente. */
export function revisa(dir: string, ...mas: string[]) {
  const orden = ['-I', '-B', '-X', 'utf8', join(SKILL, 'scripts', 'hacer.py'), '--en', dir, '--revisa', ...mas]
  const r = spawnSync(rutaPython(), orden, { encoding: 'utf8' })
  return { bien: r.status === 0, dice: `${r.stdout}${r.stderr}` }
}

const FUERA =
  'print(json.dumps({"ed": h.edicion, "geo": h.geometria, "fallos": h.fallos, "golpes": h.golpes}, ensure_ascii=False))'

/** El video entero montado por el director, con los tiempos de su transcripción y `cola` segundos tras la voz. */
export function armar(dir: string, formato: Formato, aspecto?: Aspecto, cola = 1.7): Armado {
  return python(
    `
import director, montaje
from momentos import tiempos_de_escenas
from subtitulos import palabras_tiempo
raiz = Path(sys.argv[1])
leido, malos = montaje.revisar(raiz, sys.argv[2])
if sys.argv[3]: leido["aspecto"] = sys.argv[3]
voz = json.loads((raiz / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
total = voz[-1]["end"] + float(sys.argv[4])
escenas = tiempos_de_escenas([{k: m[k] for k in ("palabra", "vez") if k in m} for m in leido["momentos"]], voz, total, de="momentos.json")
fotos = {k: "material/x.jpg" for k, m in enumerate(leido["momentos"]) if m.get("foto")}
for k in fotos: leido["momentos"][k]["_hueco"] = f"foto{k}-aaa"
h = director.componer(leido, escenas, palabras_tiempo(voz, 0.0), total, fotos)
${FUERA}`,
    dir,
    formato,
    aspecto ?? '',
    String(cola)
  )
}

/** Unos momentos sueltos, de seis segundos cada uno, sin guion: para mirar un caso en el mapa. */
export function sueltos(mapa: object, momentos: object[], formato: Formato, aspecto: Aspecto = 'atlas'): Armado {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-mapas-'))
  try {
    const fuentes = { f: { nombre: 'Fuente', url: 'https://ejemplo.org/x' } }
    guardar(
      join(casa, 'mapa.json'),
      JSON.stringify({ fuentes, hechos: [{ id: 'h1', dato: 'x', fuente: 'f' }], ...mapa })
    )
    return python(
      `
import datos, director, montaje
mapa, malos = datos.leer(Path(sys.argv[1]))
assert not malos, malos
momentos, previos = [], {}
for mo in json.loads(sys.argv[2]):
    mo = {"palabra": "x", **mo}
    tipo = montaje.tipo_de(mo)
    momentos.append({**mo, "tipo": tipo, "g": montaje._uno(mapa, mo, tipo, "es-419", previos)})
leido = {"mapa": mapa, "doc": {"portada_titulo": "Un caso"}, "momentos": momentos, "partes": [], "formato": sys.argv[3], "version": "corta",
         "idioma": "es-419", "aspecto": sys.argv[4], "avisos": []}
h = director.componer(leido, [{"t0": k * 6.0, "t1": k * 6.0 + 6} for k in range(len(momentos))], [], len(momentos) * 6.0)
${FUERA}`,
      casa,
      JSON.stringify(momentos),
      formato,
      aspecto
    )
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
}

/** Un trazo de `geometria.json`, en grados del plano. */
export function suelta(v: number[], q: number): [number, number][] {
  let [x, y] = [0, 0]
  const fuera: [number, number][] = []
  for (let i = 0; i < v.length; i += 2) {
    x += v[i]
    y += v[i + 1]
    fuera.push([x / q, y / q])
  }
  return fuera
}

/** La altura de una latitud en el plano (Mercator), en grados. */
export const mercator = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI
