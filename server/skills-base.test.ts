import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pythonDelSistema } from './medios.ts'

// La base de Python de las skills (skills/video-base/scripts): `ffmpeg()` vive solo en hermit.py, los JSON se escriben
// con `guardar_json` de disco.py y todo lo que una skill importa de la base existe. Solo la biblioteca estándar de
// Python; ningún script de las skills se corre: los imports se leen con `ast`.
const SKILLS = join(import.meta.dirname, '..', 'skills')
const BASE = join(SKILLS, 'video-base', 'scripts')

function python(programa: string, ...args: string[]) {
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa, ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr || String(r.error))
  return JSON.parse(r.stdout)
}

/** Lee todos los .py de una carpeta de skills: dónde se define `ffmpeg` y qué se importa de la base que no existe. */
const LECTOR = `
import ast, json, os, sys
from pathlib import Path

raiz = Path(sys.argv[1])
MODULOS = ("hermit", "momentos", "espacio", "remate", "disco")


class Nombres(ast.NodeVisitor):
    """Los nombres que un módulo deja al importarlo: lo de dentro de una función, una clase o una comprensión no sale."""

    def __init__(self):
        self.vistos = set()

    def visit_FunctionDef(self, n):
        self.vistos.add(n.name)

    visit_AsyncFunctionDef = visit_ClassDef = visit_FunctionDef

    def visit_Import(self, n):
        self.vistos.update((a.asname or a.name).split(".")[0] for a in n.names)

    visit_ImportFrom = visit_Import

    def visit_Name(self, n):
        if isinstance(n.ctx, ast.Store):
            self.vistos.add(n.id)

    def nada(self, n):
        pass

    visit_Lambda = visit_ListComp = visit_SetComp = visit_DictComp = visit_GeneratorExp = nada


def leer(archivo):
    return ast.parse(archivo.read_text(encoding="utf-8-sig"), str(archivo))


def define(modulo):
    archivo = raiz / "video-base" / "scripts" / (modulo + ".py")
    if not archivo.exists():
        return None
    nombres = Nombres()
    nombres.visit(leer(archivo))
    return nombres.vistos


definidos = {m: define(m) for m in MODULOS}
ffmpeg, rotos, usos = [], [], dict.fromkeys(MODULOS, 0)
for carpeta, hijas, archivos in os.walk(raiz):
    hijas[:] = sorted(h for h in hijas if h not in ("node_modules", "__pycache__", ".cache"))
    for nombre in sorted(archivos):
        if not nombre.endswith(".py"):
            continue
        archivo = Path(carpeta) / nombre
        ruta = archivo.relative_to(raiz).as_posix()
        for n in ast.walk(leer(archivo)):
            if isinstance(n, ast.FunctionDef) and n.name == "ffmpeg":
                ffmpeg.append(ruta)
            if isinstance(n, ast.ImportFrom) and n.level == 0 and n.module in definidos:
                usos[n.module] += 1
                hay = definidos[n.module]
                rotos += [f"{ruta}:{n.lineno}: {n.module}.{a.name}" for a in n.names if hay is None or a.name not in hay]
print(json.dumps({"ffmpeg": ffmpeg, "rotos": rotos, "usos": usos}))
`

test('ffmpeg() se define una sola vez, en hermit.py de video-base', () => {
  // unir.py es la única excepción: lo están cambiando otras ramas. Cuando importe el de hermit.py, sale de aquí.
  const EXCEPCIONES = ['video-base/scripts/unir.py']
  const { ffmpeg } = python(LECTOR, SKILLS)
  assert.deepEqual(
    ffmpeg.filter((f: string) => !EXCEPCIONES.includes(f)),
    ['video-base/scripts/hermit.py']
  )
})

test('lo que las skills importan de la base existe en la base', () => {
  const { rotos, usos } = python(LECTOR, SKILLS)
  assert.deepEqual(rotos, [])
  // Si un módulo no lo importa nadie, el lector dejó de ver los imports (o el módulo sobra).
  for (const [modulo, veces] of Object.entries(usos)) assert.ok(Number(veces) > 0, `nadie importa ${modulo}`)
})

test('un nombre que la base no define se dice con su archivo y su línea', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-skills-base-'))
  try {
    const base = join(raiz, 'video-base', 'scripts')
    const estilo = join(raiz, 'estilo', 'scripts')
    mkdirSync(base, { recursive: true })
    mkdirSync(estilo, { recursive: true })
    writeFileSync(
      join(base, 'hermit.py'),
      'import os as so\nA, (B, C) = 1, (2, 3)\nif A:\n    D: int = 4\nelse:\n    def e():\n        dentro = 1\nZ = [w for w in ()]\n'
    )
    writeFileSync(join(estilo, 'bien.py'), 'from hermit import A, B, C, D, e, so as otro\n')
    writeFileSync(
      join(estilo, 'mal.py'),
      'def f():\n    from hermit import A, ffmpg\nfrom hermit import dentro, w\nfrom disco import guardar_json\n'
    )
    assert.deepEqual(python(LECTOR, raiz).rotos.sort(), [
      'estilo/scripts/mal.py:2: hermit.ffmpg',
      'estilo/scripts/mal.py:3: hermit.dentro',
      'estilo/scripts/mal.py:3: hermit.w',
      'estilo/scripts/mal.py:4: disco.guardar_json'
    ])
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
})

/** Corre `cuerpo` (Python) con `archivo` = un JSON que ya existe, y devuelve lo que quedó en su carpeta. */
function escribir(cuerpo: string) {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-disco-'))
  const archivo = join(carpeta, 'datos.json')
  writeFileSync(archivo, '{"antes": true}\n')
  try {
    const salida = python(
      [
        'import json, os, sys',
        'from pathlib import Path',
        `sys.path.insert(0, ${JSON.stringify(BASE)})`,
        'archivo = Path(sys.argv[1])',
        'def error(f, *args, **kw):',
        '    try:',
        '        f(*args, **kw)',
        '    except Exception as e:',
        '        return type(e).__name__',
        cuerpo
      ].join('\n'),
      archivo
    )
    return { salida, texto: readFileSync(archivo, 'utf8'), archivos: readdirSync(carpeta).sort() }
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
}

test('guardar_json escribe UTF-8 con LF, con la sangría pedida y sin dejar el temporal', () => {
  const r = escribir(
    [
      'from disco import guardar_json',
      'guardar_json(archivo, {"título": ["ñ", 1]})',
      'guardar_json(str(archivo.with_name("junto.json")), {"a": [1]}, indent=None)',
      'print(json.dumps(archivo.with_name("junto.json").read_bytes().decode("utf-8")))'
    ].join('\n')
  )
  assert.equal(r.texto, '{\n "título": [\n  "ñ",\n  1\n ]\n}\n')
  assert.equal(r.salida, '{"a": [1]}\n')
  assert.deepEqual(r.archivos, ['datos.json', 'junto.json'])
})

// Los dos nombres: el de la base y el de siempre, que lo llama.
for (const [modulo, nombre] of [
  ['disco', 'guardar_json'],
  ['momentos', 'guardar']
]) {
  test(`${modulo}.${nombre} deja el archivo de antes si no puede escribir el nuevo`, () => {
    // Un objeto que no es JSON falla al convertirlo; media pareja UTF-16 falla ya escribiendo el temporal.
    for (const [datos, error] of [
      ['{"a": object()}', 'TypeError'],
      [String.raw`{"a": "x" * 100000 + "\ud83d"}`, 'UnicodeEncodeError']
    ]) {
      const r = escribir(
        `from ${modulo} import ${nombre} as guardar\nprint(json.dumps(error(guardar, archivo, ${datos})))`
      )
      assert.equal(r.salida, error)
      assert.equal(r.texto, '{"antes": true}\n')
      assert.deepEqual(r.archivos, ['datos.json'])
    }
  })
}

test('guardar_json escribe directo si Windows no deja reemplazar el archivo, como guardar() del servidor', () => {
  const r = escribir(
    [
      'import disco',
      'def ocupado(*a):',
      '    raise PermissionError(13, "lo tiene abierto otro programa")',
      'disco.os.replace = ocupado',
      'disco.guardar_json(archivo, {"b": 2})',
      'print("null")'
    ].join('\n')
  )
  assert.equal(r.texto, '{\n "b": 2\n}\n')
  assert.deepEqual(r.archivos, ['datos.json'])
})

test('guardar_json avisa y no deja el temporal si tampoco puede escribir directo', () => {
  const r = escribir(
    [
      'from disco import guardar_json',
      'ocupada = archivo.with_name("ocupada.json")',
      'ocupada.mkdir()',
      'print(json.dumps(error(guardar_json, ocupada, {"b": 2}) is not None))'
    ].join('\n')
  )
  assert.equal(r.salida, true)
  assert.deepEqual(r.archivos, ['datos.json', 'ocupada.json'])
})

test('guardar_json no crea la carpeta que falta; momentos.guardar sí, como siempre', () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-disco-'))
  try {
    const falta = join(carpeta, 'borrada', 'datos.json')
    const correr = (linea: string) =>
      python(`import sys\nsys.path.insert(0, ${JSON.stringify(BASE)})\nfrom pathlib import Path\n${linea}`, falta)
    const aviso = correr(
      'from disco import guardar_json\ntry:\n    guardar_json(Path(sys.argv[1]), {})\n    print("false")\nexcept FileNotFoundError:\n    print("true")'
    )
    assert.equal(aviso, true)
    assert.equal(existsSync(join(carpeta, 'borrada')), false)
    correr('from momentos import guardar\nguardar(Path(sys.argv[1]), {"c": 3})\nprint("null")')
    assert.equal(readFileSync(falta, 'utf8'), '{\n "c": 3\n}\n')
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})
