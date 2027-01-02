import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pythonDelSistema } from './medios.ts'

// La base de Python de las skills (skills/video-base/scripts): `ffmpeg()` vive solo en hermit.py, los JSON se escriben
// con `guardar_json` de disco.py, todo lo que una skill importa de la base existe y cada import halla su archivo (la regla
// de `sys.path` está en skills/video-base/LEEME.md). Solo la biblioteca estándar de Python; ningún script de las skills se
// corre: los imports se leen con `ast`.
const SKILLS = join(import.meta.dirname, '..', 'skills')
const BASE = join(SKILLS, 'video-base', 'scripts')

function python(programa: string, ...args: string[]) {
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa, ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr || String(r.error))
  return JSON.parse(r.stdout)
}

/**
 * Lee todos los .py de una carpeta de skills: dónde se definen las funciones que solo van en la base, qué se importa de la base que no existe y, siguiendo
 * los `sys.path` en el orden en que correrían, qué archivo toma cada import (`rutas`: lo que no cumple la regla).
 */
const LECTOR = `
import ast, functools, json, os, sys
from pathlib import Path

raiz = Path(sys.argv[1]).resolve()
# Las carpetas que añade un script con una forma propia, que no se lee en su línea.
propias = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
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


BASE = raiz / "video-base" / "scripts"
SKILLS = "os.environ.get('HERMIT_SKILLS')"
arboles, rutas, tomas = {}, {}, {}
llamadas = {}
# El texto de cada nodo, escrito una sola vez.
texto_de = functools.cache(ast.unparse)


def toca_path(n):
    """Las llamadas a sys.path de una instrucción, buscadas una sola vez: cada script pasa por ella en muchas corridas."""
    if n not in llamadas:
        llamadas[n] = [h for h in ast.walk(n) if isinstance(h, ast.Call) and texto_de(h.func).startswith("sys.path.")]
    return llamadas[n]


def ruta_de(p):
    return Path(os.path.relpath(p, raiz)).as_posix()


def valor(n, nombres):
    """El valor de una expresión de rutas (Path, texto o número), o None si no se sabe leyéndola."""
    if isinstance(n, ast.Constant):
        return n.value
    if isinstance(n, ast.Name):
        return nombres.get(n.id)
    if isinstance(n, ast.BoolOp):
        return next((v for v in (valor(h, nombres) for h in n.values) if v is not None), None)
    if isinstance(n, ast.BinOp) and isinstance(n.op, ast.Div):
        a, b = valor(n.left, nombres), valor(n.right, nombres)
        return Path(a) / b if isinstance(a, (str, Path)) and isinstance(b, (str, Path)) else None
    if isinstance(n, ast.Attribute) and n.attr == "parent":
        v = valor(n.value, nombres)
        return v.parent if isinstance(v, Path) else None
    if isinstance(n, ast.Subscript) and isinstance(n.value, ast.Attribute) and n.value.attr == "parents":
        v, i = valor(n.value.value, nombres), valor(n.slice, nombres)
        return v.parents[i] if isinstance(v, Path) and isinstance(i, int) else None
    if isinstance(n, ast.Call):
        f, args = texto_de(n.func), [valor(a, nombres) for a in n.args]
        if texto_de(n) == SKILLS:
            return raiz
        if isinstance(n.func, ast.Attribute) and n.func.attr == "resolve":
            return valor(n.func.value, nombres)
        if not args or not all(isinstance(a, (str, Path)) for a in args):
            return None
        if f in ("Path", "str", "os.path.abspath"):
            return Path(args[0])
        if f == "os.path.dirname":
            return Path(args[0]).parent
        if f == "os.path.join":
            return Path(*args)
    return None


class Corrida:
    """Los imports de un script y de lo que importa, en orden, con el sys.path que habría en cada uno."""

    def __init__(self, script, aislado):
        self.script, self.aislado = script, aislado
        self.path = [] if aislado else [script.parent]
        self.cargados, self.funciones, self.puso = {}, [], {}
        self.modulo(script)
        if script.parent != BASE and (linea := self.adelanta(script)) and any(d == script.parent for d, _, _ in self.puso[script]):
            self.mal(script, linea, "pone la base delante de su propia carpeta")
        # El cuerpo de una función corre después, con el sys.path que dejaron los módulos.
        while self.funciones:
            archivo, nombres, f = self.funciones.pop(0)
            antes = list(self.path), dict(self.cargados)
            self.cuerpo(f.body, archivo, dict(nombres))
            self.path, self.cargados = antes
        vistas = set()
        for d, linea, _ in self.puso.get(script, []):
            if d in vistas:
                self.mal(script, linea, f"pone otra vez {ruta_de(d)}")
            vistas.add(d)

    def mal(self, archivo, linea, que):
        rutas.setdefault((ruta_de(archivo), linea, que), "con -I" if self.aislado else "sin -I")

    def modulo(self, archivo):
        self.cuerpo(arboles[archivo].body, archivo, {"__file__": archivo})

    def cuerpo(self, lineas, archivo, nombres):
        for n in lineas:
            if isinstance(n, ast.Import):
                for a in n.names:
                    self.importar(a.name, n.lineno, archivo)
            elif isinstance(n, ast.ImportFrom):
                if n.level == 0:
                    self.importar(n.module, n.lineno, archivo)
            elif isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                self.funciones.append((archivo, nombres, n))
            elif hasattr(n, "body"):
                for parte in ("body", "handlers", "orelse", "finalbody"):
                    for h in getattr(n, parte, []):
                        self.cuerpo(h.body if isinstance(h, ast.ExceptHandler) else [h], archivo, nombres)
            else:
                if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name):
                    nombres[n.targets[0].id] = valor(n.value, nombres)
                for h in toca_path(n):
                    self.poner(h, archivo, nombres)

    def poner(self, n, archivo, nombres):
        """Una llamada a sys.path.insert(0, …) o sys.path.append(…)."""
        suya, carpeta = propias.get(ruta_de(archivo), {}), valor(n.args[-1], nombres)
        texto = texto_de(n.args[-1])
        if texto in suya:
            if suya[texto] is None:
                return
            carpeta = raiz / suya[texto]
        elif carpeta is None:
            return self.mal(archivo, n.lineno, f"no se sabe qué carpeta pone: {texto}")
        carpeta = Path(os.path.normpath(carpeta))
        if carpeta == BASE and texto not in suya and archivo.parent != BASE:
            # Con el nombre ya resuelto (BASE = …), la forma está en su asignación.
            forma = texto + "".join(texto_de(a) for a in arboles[archivo].body if isinstance(a, ast.Assign))
            if (SKILLS in forma) != ("plantilla" in archivo.relative_to(raiz).parts):
                self.mal(archivo, n.lineno, "halla la base " + ("por HERMIT_SKILLS y no desde su propia ruta"
                         if SKILLS in forma else "desde su propia ruta, y se copia a un proyecto: va por HERMIT_SKILLS"))
        donde = None if texto_de(n.func) == "sys.path.append" else n.args[0].value
        self.puso.setdefault(archivo, []).append((carpeta, n.lineno, donde))
        self.path.insert(len(self.path) if donde is None else donde, carpeta)

    def adelanta(self, archivo):
        """La línea con que un archivo pone la base la primera, sin su propia carpeta delante; None si no lo hace."""
        orden, propia = [], archivo.parent
        for d, linea, donde in self.puso.get(archivo, []):
            if donde is not None and d in (BASE, propia):
                orden.insert(donde, (d, linea))
        return orden[0][1] if orden and orden[0][0] == BASE else None

    def esperado(self, nombre, archivo):
        """El archivo de un import: el de su forma propia, el de su carpeta, el de su skill o el de la base."""
        skill = raiz / archivo.relative_to(raiz).parts[0]
        suyas = [raiz / c for c in propias.get(ruta_de(archivo), {}).values() if c]
        hay = [d / (nombre + ".py") for d in [*suyas, archivo.parent, *(d for d in self.path if skill in d.parents), BASE]]
        return next((Path(os.path.normpath(h)) for h in hay if h.exists()), None)

    def importar(self, nombre, linea, archivo):
        nombre = nombre.split(".")[0]
        if nombre not in locales:
            return
        toma = self.cargados.get(nombre)
        if toma is None:
            toma = next((d / (nombre + ".py") for d in self.path if (d / (nombre + ".py")).exists()), None)
        debe = self.esperado(nombre, archivo)
        tomas.setdefault(ruta_de(self.script), {}).setdefault(f"{ruta_de(archivo)}: {nombre}", {})[
            "con -I" if self.aislado else "sin -I"] = ruta_de(toma) if toma else None
        if toma != debe:
            falta = f"toma {ruta_de(toma)}" if toma else "no encuentra"
            if debe:
                falta += (" y no " if toma else " ") + ruta_de(debe)
            self.mal(archivo, linea, f"import {nombre}: {falta}")
        if toma is None or nombre in self.cargados:
            return
        self.cargados[nombre] = toma
        if toma in arboles:
            self.modulo(toma)
            if archivo.parent != BASE and (puesta := self.adelanta(toma)):
                self.mal(toma, puesta, "al importarlo, pone la base delante de la carpeta de quien lo importa")


definidos = {m: define(m) for m in MODULOS}
define_en, rotos, usos = {f: [] for f in ("ffmpeg", "entera", "segmentos_de")}, [], dict.fromkeys(MODULOS, 0)
for carpeta, hijas, archivos in os.walk(raiz):
    hijas[:] = sorted(h for h in hijas if h not in ("node_modules", "__pycache__", ".cache"))
    for nombre in sorted(archivos):
        if not nombre.endswith(".py"):
            continue
        archivo = Path(carpeta) / nombre
        ruta = archivo.relative_to(raiz).as_posix()
        arboles[archivo] = leer(archivo)
        for n in ast.walk(arboles[archivo]):
            if isinstance(n, ast.FunctionDef) and n.name in define_en:
                define_en[n.name].append(ruta)
            if isinstance(n, ast.ImportFrom) and n.level == 0 and n.module in definidos:
                usos[n.module] += 1
                hay = definidos[n.module]
                rotos += [f"{ruta}:{n.lineno}: {n.module}.{a.name}" for a in n.names if hay is None or a.name not in hay]
locales = {a.stem for a in arboles} - set(sys.stdlib_module_names)
for script in arboles:
    for aislado in (False, True):
        Corrida(script, aislado)
rutas = [f"{ruta}:{linea}: {que} ({como})" for (ruta, linea, que), como in sorted(rutas.items())]
print(json.dumps({"define_en": define_en, "rotos": rotos, "usos": usos, "rutas": rutas, "tomas": tomas}))
`

// Carpetas que un script pone con una forma propia, que no se lee en su línea (`null`: está fuera de las skills).
const PROPIAS: Record<string, Record<string, string | null>> = {
  // Se copia al proyecto y halla la base por HERMIT_SKILLS o subiendo desde él; si no está, dice qué falta.
  'video-stickman/plantilla/scripts/alinear.py': { 'str(BASE)': 'video-base/scripts' },
  // El `ubicar.py` de cada episodio, que lee su public/.
  'video-el-diff/scripts/director.py': { 'str(RAIZ)': null },
  // El ejemplo es un proyecto: la skill está en su kit.json.
  'video-documental/ejemplo/build.py': {
    "os.path.join(json.load(open('kit.json'))['skill'], 'components')": 'video-documental/components'
  },
  'video-documental/ejemplo/work/prep.py': { SK: 'video-documental/scripts', BASE: 'video-base/scripts' },
  'video-documental/ejemplo/work/pass2_prep.py': { BASE: 'video-base/scripts' },
  // Los procesos de Python de Hermit, que están fuera de las skills.
  'video-base/scripts/voz_viva.py': { 'str(PROCESOS)': '../python/procesos' },
  'video-base/scripts/vectores_vivo.py': { 'str(PROCESOS)': '../python/procesos' }
}

type Tomas = Record<string, Record<string, Record<'con -I' | 'sin -I', string | null>>>
type Leido = {
  define_en: Record<string, string[]>
  rotos: string[]
  usos: Record<string, number>
  rutas: string[]
  tomas: Tomas
}
const leerRutas = (raiz: string, propias = {}) => python(LECTOR, raiz, JSON.stringify(propias)) as Leido

let leidas: Leido | undefined
/** Las skills de verdad, leídas una sola vez para todos los tests que las miran: cada lectura repasa más de 300 scripts. */
const skills = () => (leidas ??= leerRutas(SKILLS, PROPIAS))

test('ffmpeg() se define una sola vez, en hermit.py de video-base', () => {
  const { define_en } = skills()
  assert.deepEqual(define_en.ffmpeg, ['video-base/scripts/hermit.py'])
})

test('lo que rehace una transcripción dañada está una sola vez, en la base', () => {
  const { define_en } = skills()
  assert.deepEqual(define_en.entera, ['video-base/scripts/disco.py'])
  assert.deepEqual(define_en.segmentos_de, ['video-base/scripts/momentos.py'])
  for (const estilo of ['publicidad', 'video-crimen', 'video-politica', 'video-top', 'video-reddit', 'historia-real'])
    assert.doesNotMatch(readFileSync(join(SKILLS, estilo, 'scripts', 'hacer.py'), 'utf8'), /está dañada/, estilo)
})

test('lo que las skills importan de la base existe en la base', () => {
  const { rotos, usos } = skills()
  assert.deepEqual(rotos, [])
  // Si un módulo no lo importa nadie, el lector dejó de ver los imports (o el módulo sobra).
  for (const [modulo, veces] of Object.entries(usos)) assert.ok(Number(veces) > 0, `nadie importa ${modulo}`)
})

test('cada import de las skills halla su archivo: primero la carpeta del script y al final la base, también con -I', () => {
  const { rutas, tomas } = skills()
  assert.ok(Object.keys(tomas).length > 80, 'el lector dejó de ver los imports')
  assert.deepEqual(rutas, [], 'la regla de sys.path está en skills/video-base/LEEME.md')
})

test('la prueba del documental mezcla con su sonido.py, no con el sonido.py de la base', () => {
  const { tomas } = skills()
  const suyo = 'video-documental/scripts/sonido.py'
  assert.ok(existsSync(join(BASE, 'sonido.py')), 'sin el de la base, esta prueba sobra')
  assert.deepEqual(tomas['video-documental/scripts/prueba.py']['video-documental/scripts/prueba.py: sonido'], {
    'sin -I': suyo,
    'con -I': suyo
  })
})

test('el lector de rutas dice cada forma de faltar a la regla, y nada de lo que la cumple', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-skills-rutas-'))
  const PROPIA = 'sys.path.insert(0, str(Path(__file__).resolve().parent))'
  const RUTA = 'Path(__file__).resolve().parents[2] / "video-base" / "scripts"'
  const HERMIT =
    'Path(os.environ.get("HERMIT_SKILLS") or Path.home() / ".claude" / "skills") / "video-base" / "scripts"'
  const escribir = (archivo: string, ...lineas: string[]) => {
    mkdirSync(join(raiz, archivo, '..'), { recursive: true })
    writeFileSync(join(raiz, archivo), ['import os, sys', 'from pathlib import Path', ...lineas, ''].join('\n'))
  }
  try {
    escribir('video-base/scripts/disco.py')
    escribir('video-base/scripts/sonido.py')
    escribir('estilo/scripts/sonido.py')
    // Cumplen: las dos carpetas en su orden, `append` en lo que otros importan y HERMIT_SKILLS en lo que se copia.
    escribir('estilo/scripts/comun.py', `sys.path.append(str(${RUTA}))`, 'import disco')
    escribir(
      'estilo/scripts/bien.py',
      `BASE = ${RUTA}`,
      'sys.path.insert(0, str(BASE))',
      PROPIA,
      'import comun, disco, sonido'
    )
    escribir('estilo/scripts/luego.py', PROPIA, 'import comun', 'def f():', '    import sonido, disco')
    escribir('estilo/plantilla/scripts/copiado.py', `sys.path.append(str(${HERMIT}))`, 'import disco')
    assert.deepEqual(leerRutas(raiz).rutas, [])

    escribir('estilo/scripts/adelanta.py', `sys.path.insert(0, str(${RUTA}))`, 'import disco')
    escribir('estilo/scripts/aislado.py', 'import comun')
    escribir('estilo/scripts/choca.py', PROPIA, 'import adelanta', 'def f():', '    import sonido')
    escribir('estilo/scripts/copia.py', `sys.path.append(str(${HERMIT}))`, 'import disco')
    escribir('estilo/scripts/doble.py', PROPIA, 'def f():', `    ${PROPIA}`, '    import comun')
    escribir('estilo/scripts/orden.py', PROPIA, `sys.path.insert(0, str(${RUTA}))`, 'import disco')
    escribir('estilo/scripts/rara.py', 'sys.path.insert(0, str(donde()))')
    escribir(
      'estilo/plantilla/scripts/fija.py',
      'sys.path.append(str(Path(__file__).resolve().parents[3] / "video-base" / "scripts"))'
    )
    const { rutas, tomas } = leerRutas(raiz)
    assert.deepEqual(rutas, [
      'estilo/plantilla/scripts/fija.py:3: halla la base desde su propia ruta, y se copia a un proyecto: va por HERMIT_SKILLS (sin -I)',
      'estilo/scripts/adelanta.py:3: al importarlo, pone la base delante de la carpeta de quien lo importa (sin -I)',
      'estilo/scripts/aislado.py:3: import comun: no encuentra estilo/scripts/comun.py (con -I)',
      'estilo/scripts/choca.py:6: import sonido: toma video-base/scripts/sonido.py y no estilo/scripts/sonido.py (sin -I)',
      'estilo/scripts/copia.py:3: halla la base por HERMIT_SKILLS y no desde su propia ruta (sin -I)',
      'estilo/scripts/doble.py:5: pone otra vez estilo/scripts (sin -I)',
      'estilo/scripts/orden.py:4: pone la base delante de su propia carpeta (sin -I)',
      'estilo/scripts/rara.py:3: no se sabe qué carpeta pone: str(donde()) (sin -I)'
    ])
    assert.deepEqual(tomas['estilo/scripts/aislado.py']['estilo/scripts/aislado.py: comun'], {
      'sin -I': 'estilo/scripts/comun.py',
      'con -I': null
    })
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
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

test('guardar_json deja los permisos que tenía el archivo', { skip: process.platform === 'win32' }, () => {
  const r = escribir(
    [
      'from disco import guardar_json',
      'archivo.chmod(0o640)',
      'guardar_json(archivo, {"b": 2})',
      'print(json.dumps(oct(archivo.stat().st_mode & 0o777)))'
    ].join('\n')
  )
  assert.equal(r.salida, '0o640')
})

test('guardar_json con ascii=True escapa lo que no es ASCII, también una ruta que no es UTF-8', () => {
  const r = escribir(
    [
      'from disco import guardar_json',
      String.raw`guardar_json(archivo, {"ruta": "ñ\udcff"}, indent=None, salto=False, ascii=True)`,
      'print("null")'
    ].join('\n')
  )
  assert.equal(r.texto, String.raw`{"ruta": "\u00f1\udcff"}`)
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

test('ningún estilo dibuja un aviso sobre la imagen, el documento, el croquis o las fronteras', () => {
  const AVISO = new RegExp(
    [
      'imagen ilustrativa|illustrative image|imagen hecha con ia|ai-generated image|historia de ficción',
      'recreación con su texto|recreated with its original|compuesto aquí|typeset here',
      'croquis sin escala|not to scale|fronteras aproximadas|approximate borders'
    ].join('|'),
    'i'
  )
  const dicen = readdirSync(SKILLS, { recursive: true, encoding: 'utf8' })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => /^[^/]+\/(components|assets|plantilla\/src)\/.+\.(py|css|tsx?)$/.test(f))
    .filter((f) => AVISO.test(readFileSync(join(SKILLS, f), 'utf8')))
  // Solo el texto de `descripcion.txt`, que no sale en el video.
  assert.deepEqual(dicen, ['video-reddit/components/revisa_relato.py'])
})
