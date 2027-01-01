import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  globSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { casaDe } from './espacio.ts'
import { pythonDelSistema } from './medios.ts'

// Un script no vive dos veces: ni igual en el `ejemplo/` y la `plantilla/` de una skill, ni el `node_modules` compartido
// en `comun.py` de El Diff y en `espacio.py` de la base. Todo pasa en carpetas inventadas, con otra casa y otro temporal,
// y con un `npm ci` simulado: nada se instala, se baja ni toca los módulos de esta computadora.
const SKILLS = join(import.meta.dirname, '..', 'skills')
const BASE = join(SKILLS, 'video-base', 'scripts')
const DIFF = join(SKILLS, 'video-el-diff', 'scripts')
const WINDOWS = process.platform === 'win32'

test('ningún .py del ejemplo de una skill es igual al de su plantilla', () => {
  const iguales = globSync('*/ejemplo/**/*.py', { cwd: SKILLS }).filter((r) => {
    const otro = join(SKILLS, r.replace(/([\\/])ejemplo([\\/])/, '$1plantilla$2'))
    return existsSync(otro) && readFileSync(join(SKILLS, r)).equals(readFileSync(otro))
  })
  assert.deepEqual(iguales, [])
})

type Caso = { after(fn: () => void): void }

/** Una computadora inventada: su carpeta de módulos (`local`), su temporal, una plantilla y la carpeta de los videos. */
function computadora(t: Caso) {
  const raiz = realpathSync.native(mkdtempSync(join(tmpdir(), 'hermit-copias-')))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  for (const d of ['local', 'tmp', 'plantilla', 'videos/uno']) mkdirSync(join(raiz, d), { recursive: true })
  const lock = (nombre: string, paquetes = { 'node_modules/remotion': { version: '1.0.0' } }) =>
    JSON.stringify({ name: nombre, packages: { '': { name: nombre }, ...paquetes } })
  /** Un node_modules inventado y completo en `ruta`, con su package-lock al lado. */
  const instalado = (ruta: string, texto: string, candado = lock(texto)) => {
    for (const paquete of ['remotion', '@remotion/cli']) {
      mkdirSync(join(raiz, ruta, 'node_modules', paquete), { recursive: true })
      writeFileSync(join(raiz, ruta, 'node_modules', paquete, 'index.js'), texto)
    }
    writeFileSync(join(raiz, ruta, 'package-lock.json'), candado)
  }
  writeFileSync(join(raiz, 'plantilla', 'package.json'), '{}')
  writeFileSync(join(raiz, 'plantilla', 'package-lock.json'), lock('plantilla'))
  const huella = createHash('sha1').update(lock('plantilla')).digest('hex').slice(0, 10)

  /** Corre `cuerpo` (Python) desde `videos/`. Devuelve lo que imprime en su última línea, un JSON. */
  const correr = (cuerpo: string) => {
    const programa = `
import json, os, subprocess, sys
from pathlib import Path
sys.path[:0] = [${JSON.stringify(DIFF)}, ${JSON.stringify(BASE)}]
raiz = Path(sys.argv[1])
uno, plantilla = raiz / "videos" / "uno", raiz / "plantilla"
de_verdad, npm = subprocess.run, []

def simulado(orden, *args, **kw):
    if not str(orden).startswith("npm"):
        return de_verdad(orden, *args, **kw)
    npm.append(str(kw["cwd"]))
    for p in ("remotion", "@remotion/cli"):
        (Path(kw["cwd"]) / "node_modules" / p).mkdir(parents=True)
        (Path(kw["cwd"]) / "node_modules" / p / "index.js").write_text("npm")

subprocess.run = simulado
import comun, espacio
comun.PLANTILLA = plantilla
ENLAZAR = {
    "video-el-diff": lambda: comun.enlazar_modulos(uno),
    "video-top": lambda: espacio.enlazar_modulos(uno, "video-top", plantilla),
}
${cuerpo}
`
    const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa, raiz], {
      cwd: join(raiz, 'videos'),
      encoding: 'utf8',
      env: {
        ...process.env,
        LOCALAPPDATA: join(raiz, 'local'),
        HOME: raiz,
        USERPROFILE: raiz,
        TMPDIR: join(raiz, 'tmp'),
        TEMP: join(raiz, 'tmp'),
        TMP: join(raiz, 'tmp')
      }
    })
    assert.equal(r.status, 0, r.stderr || String(r.error))
    return JSON.parse(r.stdout.trim().split('\n').at(-1) ?? 'null')
  }
  const casas: Record<string, string> = {
    'video-el-diff': join('local', 'video-el-diff', 'modulos', huella),
    'video-top': join('local', 'hermit-modulos', `video-top-${huella}`)
  }
  const propio = join(raiz, 'videos', 'uno', 'node_modules')
  /** Que el video esté enlazado a la carpeta compartida de su estilo, y que esa tenga lo que dice `texto`. */
  const enlazado = (estilo: string, texto: string) => {
    assert.ok(lstatSync(propio).isSymbolicLink(), 'el node_modules del video no es un enlace')
    assert.equal(realpathSync.native(propio), realpathSync.native(join(raiz, casas[estilo], 'node_modules')))
    assert.equal(readFileSync(join(propio, 'remotion', 'index.js'), 'utf8'), texto)
  }
  return { raiz, lock, instalado, correr, casas, propio, enlazado }
}

/** Deja `Path` como en Python 3.11 o menos. */
const SIN_JUNCTION = `
import pathlib
for clase in (pathlib.Path, *pathlib.Path.__mro__):
    if "is_junction" in vars(clase):
        del clase.is_junction
assert not hasattr(uno, "is_junction")`

const ESTILOS = ['video-el-diff', 'video-top']
/** Una unión en Windows (sin permisos de administrador) y un enlace simbólico en Mac y Linux, como los de las skills. */
const enlazar = (destino: string, enlace: string) => symlinkSync(destino, enlace, WINDOWS ? 'junction' : 'dir')

test('espacio.py da la misma carpeta que Hermit a cada plantilla: la de siempre de El Diff y la de los demás', () => {
  const plantillas = globSync('*/plantilla/package-lock.json', { cwd: SKILLS }).map((r) => dirname(dirname(r)))
  assert.ok(plantillas.includes('video-el-diff') && plantillas.length > 1)
  const programa = `
import json, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(BASE)})
from espacio import casa_de
print(json.dumps({s: str(casa_de(s, Path(sys.argv[1]) / s / "plantilla")) for s in sys.argv[2:]}))`
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa, SKILLS, ...plantillas], {
    encoding: 'utf8'
  })
  assert.equal(r.status, 0, r.stderr || String(r.error))
  const local = process.env.LOCALAPPDATA || join(homedir(), '.cache')
  const casas = JSON.parse(r.stdout)
  for (const s of plantillas) {
    const huella = createHash('sha1')
      .update(readFileSync(join(SKILLS, s, 'plantilla', 'package-lock.json')))
      .digest('hex')
      .slice(0, 10)
    const espera =
      s === 'video-el-diff'
        ? join(local, 'video-el-diff', 'modulos', huella)
        : join(local, 'hermit-modulos', `${s}-${huella}`)
    assert.equal(casas[s], espera)
    assert.equal(casaDe(s, join(SKILLS, s, 'plantilla')), espera)
  }
})

test('antes de cada render se podan las cachés de webpack: repetir un video no las amontona', (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-caches-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  const tipo = join(raiz, 'node_modules', '.cache', 'webpack', 'remotion-production-4.0.0')
  const ahora = Date.now() / 1000
  // una por hora, de la más vieja a la más nueva; la última, y otra más, de hace un momento
  const hace = { a: 9000, b: 8000, c: 7000, d: 6000, e: 60, f: 30, g: 10 }
  for (const [k, s] of Object.entries(hace)) {
    mkdirSync(join(tipo, k), { recursive: true })
    writeFileSync(join(tipo, k, '0.pack'), 'x')
    utimesSync(join(tipo, k), ahora - s, ahora - s)
  }
  const programa = `
import sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(BASE)})
from espacio import comprobar_disco
comprobar_disco(Path(sys.argv[1]), 0)`
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa, raiz], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr || String(r.error))
  // quedan las de ahora mismo, que pueden ser de otro render, y ninguna vieja
  assert.deepEqual(readdirSync(tipo).sort(), ['e', 'f', 'g'])
})

test('El Diff usa el disco de la base, sin una copia propia', (t) => {
  const { correr } = computadora(t)
  const suyas = correr(`
import ast
nombres = [n.name for n in ast.parse(Path(comun.__file__).read_text(encoding="utf-8")).body if isinstance(n, ast.FunctionDef)]
print(json.dumps([n for n in nombres if hasattr(espacio, n) and n != "enlazar_modulos"]))`)
  assert.deepEqual(suyas, [])
})

for (const estilo of ESTILOS) {
  const orden = `ENLAZAR["${estilo}"]()\nprint(json.dumps(npm))`

  test(`${estilo}: cambia un enlace a otra carpeta sin tocar lo que hay en ella`, (t) => {
    const { raiz, instalado, correr, casas, propio, enlazado } = computadora(t)
    instalado(casas[estilo], 'compartido')
    mkdirSync(join(raiz, 'ajena', 'remotion'), { recursive: true })
    writeFileSync(join(raiz, 'ajena', 'remotion', 'mio.txt'), 'no me borres')
    enlazar(join(raiz, 'ajena'), propio)
    assert.deepEqual(correr(orden), [])
    enlazado(estilo, 'compartido')
    assert.equal(readFileSync(join(raiz, 'ajena', 'remotion', 'mio.txt'), 'utf8'), 'no me borres')
  })

  test(`${estilo}: cambia un enlace roto`, (t) => {
    const { raiz, instalado, correr, casas, propio, enlazado } = computadora(t)
    instalado(casas[estilo], 'compartido')
    mkdirSync(join(raiz, 'borrada'))
    enlazar(join(raiz, 'borrada'), propio)
    rmSync(join(raiz, 'borrada'), { recursive: true })
    assert.deepEqual(correr(orden), [])
    enlazado(estilo, 'compartido')
  })

  test(`${estilo}: una copia propia completa se queda y una a medias se cambia por el enlace`, (t) => {
    const { raiz, instalado, correr, casas, propio, enlazado } = computadora(t)
    instalado(casas[estilo], 'compartido')
    instalado('videos/uno', 'propio')
    assert.deepEqual(correr(orden), [])
    assert.ok(!lstatSync(propio).isSymbolicLink())
    assert.equal(readFileSync(join(propio, 'remotion', 'index.js'), 'utf8'), 'propio')
    rmSync(join(raiz, 'videos/uno/node_modules/@remotion'), { recursive: true })
    assert.deepEqual(correr(orden), [])
    enlazado(estilo, 'compartido')
  })

  test(`${estilo}: sin una copia que sirva instala una sola vez, en su carpeta y con su turno`, (t) => {
    const { raiz, instalado, correr, casas, enlazado, lock } = computadora(t)
    // La de un árbol distinto no sirve.
    instalado('videos/viejo', 'otro árbol', lock('viejo', { 'node_modules/remotion': { version: '2.0.0' } }))
    const [casa, ...mas] = correr(orden)
    assert.equal(casa, join(raiz, casas[estilo]))
    assert.deepEqual(mas, [])
    enlazado(estilo, 'npm')
    assert.deepEqual(correr(orden), [])
    // Con el mismo candado de antes, una Hermit vieja y una nueva no instalan a la vez en la misma carpeta.
    const nombre = casas[estilo].split(/[\\/]/).at(-1)
    assert.deepEqual(readdirSync(join(raiz, 'tmp')), [`hermit-modulos-${nombre}.lock`])
  })

  test(`${estilo}: con un Python sin Path.is_junction (3.11 o menos) no borra lo enlazado`, (t) => {
    const { raiz, instalado, correr, casas, propio, enlazado } = computadora(t)
    instalado(casas[estilo], 'compartido')
    mkdirSync(join(raiz, 'ajena'))
    writeFileSync(join(raiz, 'ajena', 'mio.txt'), 'no me borres')
    enlazar(join(raiz, 'ajena'), propio)
    const error = correr(`${SIN_JUNCTION}
try:
    ENLAZAR["${estilo}"]()
    print("null")
except OSError as e:
    print(json.dumps(type(e).__name__))`)
    assert.equal(readFileSync(join(raiz, 'ajena', 'mio.txt'), 'utf8'), 'no me borres')
    // En Windows ese Python no distingue la unión y `rmtree` se niega a seguirla: avisa en vez de borrar.
    if (WINDOWS) assert.ok(error)
    else enlazado(estilo, 'compartido')
  })

  test(`${estilo}: con un Python sin Path.is_junction también enlaza un video nuevo`, (t) => {
    const { instalado, correr, enlazado } = computadora(t)
    instalado('videos/viejo', 'propio')
    const npm = correr(`${SIN_JUNCTION}\n${orden}`)
    // Con El Diff, además, busca una copia en los demás episodios.
    assert.equal(npm.length, estilo === 'video-el-diff' ? 0 : 1)
    enlazado(estilo, estilo === 'video-el-diff' ? 'propio' : 'npm')
  })
}

for (const [donde, ruta] of [
  ['otra huella de su carpeta compartida', 'local/video-el-diff/modulos/0123456789'],
  ['un episodio de la carpeta actual', 'videos/viejo'],
  ['un proyecto de la carpeta de arriba', 'viejo']
])
  test(`El Diff no baja los módulos si ya están en ${donde}`, (t) => {
    const { raiz, instalado, correr, enlazado } = computadora(t)
    instalado(ruta, 'ya instalado')
    assert.deepEqual(correr('ENLAZAR["video-el-diff"]()\nprint(json.dumps(npm))'), [])
    enlazado('video-el-diff', 'ya instalado')
    assert.equal(readFileSync(join(raiz, ruta, 'node_modules/remotion/index.js'), 'utf8'), 'ya instalado')
  })

// Qué vale como copia lo decide quien llama. El Diff acepta un enlace dentro de su carpeta compartida y, en Mac y Linux,
// un episodio enlazado: si dejara de hacerlo, bajaría otra vez lo que hoy copia.
test('El Diff copia de otra huella aunque su node_modules sea un enlace', (t) => {
  const { raiz, instalado, correr, enlazado } = computadora(t)
  instalado('local/video-el-diff/modulos/0123456789', 'enlazado')
  cpSync(join(raiz, 'local/video-el-diff/modulos/0123456789/node_modules'), join(raiz, 'afuera'), { recursive: true })
  rmSync(join(raiz, 'local/video-el-diff/modulos/0123456789/node_modules'), { recursive: true })
  enlazar(join(raiz, 'afuera'), join(raiz, 'local/video-el-diff/modulos/0123456789/node_modules'))
  assert.deepEqual(correr('ENLAZAR["video-el-diff"]()\nprint(json.dumps(npm))'), [])
  enlazado('video-el-diff', 'enlazado')
  assert.ok(existsSync(join(raiz, 'afuera', 'remotion', 'index.js')))
})

/** `videos/viejo`, un video del mismo árbol cuyo node_modules es un enlace a `afuera`. */
function vecinoEnlazado(t: Caso) {
  const pc = computadora(t)
  pc.instalado('videos/viejo', 'enlazado')
  cpSync(join(pc.raiz, 'videos/viejo/node_modules'), join(pc.raiz, 'afuera'), { recursive: true })
  rmSync(join(pc.raiz, 'videos/viejo/node_modules'), { recursive: true })
  enlazar(join(pc.raiz, 'afuera'), join(pc.raiz, 'videos/viejo/node_modules'))
  return pc
}

test('El Diff copia de un episodio con un enlace simbólico, pero no de uno con una unión', (t) => {
  const { raiz, correr, casas, enlazado } = vecinoEnlazado(t)
  const npm = correr('ENLAZAR["video-el-diff"]()\nprint(json.dumps(npm))')
  assert.deepEqual(npm, WINDOWS ? [join(raiz, casas['video-el-diff'])] : [])
  enlazado('video-el-diff', WINDOWS ? 'npm' : 'enlazado')
})

test('los demás estilos no copian de un video enlazado, y sí de uno con su copia', (t) => {
  const { raiz, instalado, correr, casas, enlazado } = vecinoEnlazado(t)
  const orden = `
viejo = raiz / "videos" / "viejo" / "node_modules"
espacio.enlazar_modulos(uno, "video-top", plantilla, [viejo])
print(json.dumps(npm))`
  assert.deepEqual(correr(orden), [join(raiz, casas['video-top'])])
  enlazado('video-top', 'npm')
  assert.ok(existsSync(join(raiz, 'afuera', 'remotion', 'index.js')))

  rmSync(join(raiz, casas['video-top']), { recursive: true })
  rmSync(join(raiz, 'videos/viejo'), { recursive: true })
  instalado('videos/viejo', 'propio')
  assert.deepEqual(correr(orden), [])
  enlazado('video-top', 'propio')
})

for (const [estilo, quedan] of [
  ['video-el-diff', ['a', 'b', 'c', 'd']],
  ['video-top', ['c', 'd']]
] as const)
  test(`${estilo}: al enlazar quedan ${quedan.length} de 4 cachés de webpack`, (t) => {
    // El Diff no borra las suyas: otro episodio puede estar renderizando con ellas. Las barre Hermit cuando nada trabaja.
    const { raiz, instalado, correr, casas, enlazado } = computadora(t)
    instalado(casas[estilo], 'compartido')
    const cache = join(raiz, casas[estilo], 'node_modules/.cache/webpack/remotion-production')
    for (const [i, variante] of ['a', 'b', 'c', 'd'].entries()) {
      mkdirSync(join(cache, variante), { recursive: true })
      utimesSync(join(cache, variante), 1_700_000_000 + i * 60, 1_700_000_000 + i * 60)
    }
    assert.deepEqual(correr(`ENLAZAR["${estilo}"]()\nprint(json.dumps(npm))`), [])
    enlazado(estilo, 'compartido')
    assert.deepEqual(readdirSync(cache).sort(), quedan)
  })
