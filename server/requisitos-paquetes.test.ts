import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { rutaPython } from './medios.ts'
import { PAQUETES, paquetes } from './requisitos.ts'

/**
 * Los paquetes de Python que pide la card de cada estilo son los que su camino normal importa. Nadie los apunta aquí: se
 * leen los imports, sin correr ni instalar nada, desde `nuevo.py`, `hacer.py`, `final.py` y los scripts que nombra la guía
 * de la skill (sus `.md`), siguiendo lo que importan y lo que lanzan, también en `video-base`, función por función.
 *
 * No cuentan: lo que nadie de ese camino alcanza (los scripts de taller), lo que está en un `try` que sigue sin el paquete
 * y lo que corre el Python de Hermit, que trae los suyos.
 */
const LECTOR = String.raw`
import ast, json, os, re, sys
from functools import lru_cache
from pathlib import Path

SKILLS = Path(sys.argv[1])
BASE = SKILLS / "video-base"
ENTRADAS = ("nuevo.py", "hacer.py", "final.py")
SUBCARPETAS = ("scripts", "components", "plantilla/scripts", "plantilla/audio", "plantilla/tools", "plantilla")
FALTA = {"ImportError", "ModuleNotFoundError", "Exception", "BaseException"}
FALLA = {"CalledProcessError", "SubprocessError"}
SALE = {"exit", "SystemExit", "_exit"}
IMPORTA = (ast.Import, ast.ImportFrom)
DEFINE = (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)


@lru_cache(None)
def texto(f):
    return f.read_text(encoding="utf-8-sig")


@lru_cache(None)
def arbol(f):
    t = ast.parse(texto(f))
    t.partes = {n.name: n for n in t.body if isinstance(n, DEFINE)}
    t.importa = [n for n in ast.walk(t) if isinstance(n, IMPORTA)]
    return t


@lru_cache(None)
def carpetas(f, skill):
    """Donde un script encuentra a los suyos: su carpeta, su skill, la que lo usa, la base y las otras que nombra."""
    otras = [SKILLS / s for s in re.findall(r"""["'/]([a-z0-9]+(?:-[a-z0-9]+)+)["'/]""", texto(f))]
    suya = SKILLS / f.relative_to(SKILLS).parts[0]
    return [f.parent, *(d / s for d in dict.fromkeys([suya, skill, BASE, *otras]) for s in SUBCARPETAS)]


@lru_cache(None)
def busca(nombre, f, skill):
    nombre = re.split(r"[\\/]", nombre)[-1]
    return next((d / nombre for d in carpetas(f, skill) if (d / nombre).is_file()), None)


def nombres(n):
    return {x.id for x in ast.walk(n) if isinstance(x, ast.Name)} | {x.attr for x in ast.walk(n) if isinstance(x, ast.Attribute)}


def sigue(t, errores):
    """El try atrapa esos errores y ni relanza ni sale: hay cómo seguir."""
    for h in t.handlers:
        if h.type is None or nombres(h.type) & errores:
            cuerpo = ast.Module(h.body, [])
            return not any(isinstance(x, ast.Raise) for x in ast.walk(cuerpo)) and not nombres(cuerpo) & SALE
    return False


def corre(cuerpo, principal):
    """Los nodos que corren, sin lo que tiene cómo seguir si falta."""
    pila = list(cuerpo)
    while pila:
        n = pila.pop()
        if isinstance(n, ast.If) and "__name__" in nombres(n.test) and not principal:
            pila += n.orelse
            continue
        if isinstance(n, ast.Try):
            pila += [*n.handlers, *n.orelse, *n.finalbody]
            if sigue(n, FALTA):
                continue
            # Un script aparte que puede fallar: de ahí solo se quita lo que lanza.
            lanza = not sigue(n, FALLA)
            pila += [x for b in n.body for x in ([b] if lanza else ast.walk(b)) if lanza or isinstance(x, (*IMPORTA, ast.Name))]
            continue
        yield n
        pila += ast.iter_child_nodes(n)


@lru_cache(None)
def de_otros(f, skill):
    """Lo que un script trae de los demás: cómo lo llama → (su archivo, su parte)."""
    ajenos = {}
    for n in arbol(f).importa:
        for a in n.names:
            de = a.name if isinstance(n, ast.Import) else n.module or a.name
            if otro := busca(de.split(".")[0] + ".py", f, skill):
                ajenos[a.asname or a.name.split(".")[0]] = (otro, None if isinstance(n, ast.Import) else a.name)
    return ajenos


def paquetes(skill, entradas):
    """{paquete: "archivo:línea"} de lo que corre desde esas entradas."""
    hallados, vistos = {}, set()
    pila = [(e, None, True) for e in entradas]
    while pila:
        paso = f, parte, principal = pila.pop()
        if paso in vistos:
            continue
        vistos.add(paso)
        t = arbol(f)
        ajenos = de_otros(f, skill)
        if parte is None:
            cuerpo = [n for n in t.body if not isinstance(n, DEFINE)]
        elif parte in t.partes:
            cuerpo = [t.partes[parte]]
        else:
            if parte in ajenos:
                pila.append((*ajenos[parte], False))
            continue
        for n in corre(cuerpo, principal):
            if isinstance(n, IMPORTA):
                for de in [a.name for a in n.names] if isinstance(n, ast.Import) else [n.module or ""]:
                    de = de.split(".")[0]
                    if not de or de in sys.stdlib_module_names:
                        continue
                    if otro := busca(de + ".py", f, skill):
                        pila.append((otro, None, False))
                        if isinstance(n, ast.ImportFrom) and n.names[0].name == "*":
                            pila += [(otro, p, False) for p in arbol(otro).partes]
                    else:
                        hallados.setdefault(de, f"{f.relative_to(SKILLS).as_posix()}:{n.lineno}")
            elif isinstance(n, ast.Name):
                if n.id in t.partes:
                    pila.append((f, n.id, False))
                elif n.id in ajenos and ajenos[n.id][1]:
                    pila.append((*ajenos[n.id], False))
            elif isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id in ajenos:
                otro, p = ajenos[n.value.id]
                pila.append((otro, p or n.attr, False))
            # Lo que lanza aparte, por su nombre; lo de hermit.py lo abre el Python de Hermit.
            elif isinstance(n, ast.Constant) and isinstance(n.value, str) and f != BASE / "scripts" / "hermit.py":
                if re.fullmatch(r"[\w./\\-]+\.(py|[mc]js)", n.value) and (otro := busca(n.value, f, skill)):
                    lanza = [otro] if otro.suffix == ".py" else [
                        busca(x, otro, skill) for x in re.findall(r"""['"]([\w./-]+\.py)['"]""", texto(otro))]
                    pila += [(x, None, True) for x in lanza if x]
    return hallados


donde = {}
for d, dentro, archivos in os.walk(SKILLS):
    dentro[:] = [x for x in dentro if x not in ("node_modules", "ejemplo", "__pycache__")]
    for x in archivos:
        if x.endswith(".py"):
            donde.setdefault(x, []).append(Path(d) / x)


def manda(skill, vistas=()):
    """Los scripts que nombra su guía: los suyos, los de la base o los de la única skill que los tiene."""
    for guia in sorted(skill.glob("*.md")):
        # Los que la guía dice que son solo de los proyectos de antes no los corre nadie en uno nuevo.
        for x in re.findall(r"([\w-]+\.py)\b", re.sub(r"De los proyectos de antes:.*", "", texto(guia))):
            suyo = next((d / s / x for d in (skill, BASE) for s in SUBCARPETAS if (d / s / x).is_file()), None)
            if suyo or len(donde.get(x, ())) == 1:
                yield suyo or donde[x][0]
        # La que manda seguir la guía de otra (frutinovela, la de novela-clips).
        for otra in re.findall(r"\]\(\.\./([\w-]+)/SKILL\.md\)", texto(guia)):
            if otra not in vistas:
                yield from manda(SKILLS / otra, (*vistas, skill.name))


print(json.dumps({
    s.name: paquetes(s, sorted({e for e in (s / "scripts" / x for x in ENTRADAS) if e.is_file()} | set(manda(s))))
    for s in sorted(SKILLS.iterdir()) if s.is_dir() and s != BASE
}))
`

const raiz = mkdtempSync(join(tmpdir(), 'hermit-paquetes-'))
after(() => rmSync(raiz, { recursive: true, force: true }))
const SKILLS = resolve(import.meta.dirname, '../skills')
const python = rutaPython()
const opciones = { skip: !!spawnSync(python, ['--version']).error && 'sin Python' }

type Usos = Record<string, Record<string, string>>
function leer(skills: string): Usos {
  const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', LECTOR, skills], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

/** Una carpeta de skills de mentira: ruta → contenido. */
function inventar(nombre: string, archivos: Record<string, string>) {
  for (const [ruta, texto] of Object.entries(archivos)) {
    mkdirSync(dirname(join(raiz, nombre, ruta)), { recursive: true })
    writeFileSync(join(raiz, nombre, ruta), texto)
  }
  return join(raiz, nombre)
}

test('cada estilo pide los paquetes de Python que importan sus scripts', opciones, () => {
  const faltan = Object.entries(leer(SKILLS)).flatMap(([skill, usa]) =>
    Object.entries(usa)
      .filter(([modulo]) => !PAQUETES[modulo]?.skills.includes(skill))
      .map(([modulo, archivo]) => `${skill}: ${archivo} importa ${modulo}`)
  )
  assert.deepEqual(faltan, [], 'falta apuntarlo en PAQUETES (server/requisitos.ts)')
})

test('ningún estilo pide un paquete que sus scripts no importan', opciones, () => {
  const usan = leer(SKILLS)
  const sobran = Object.entries(PAQUETES).flatMap(([modulo, { skills }]) =>
    // Un estilo que todavía vive en otra rama no se puede leer: no cuenta.
    skills
      .filter((skill) => existsSync(join(SKILLS, skill)) && !usan[skill]?.[modulo])
      .map((skill) => `${skill}: ${modulo}`)
  )
  assert.deepEqual(sobran, [], 'sobra en PAQUETES (server/requisitos.ts)')
})

test('el lector ve lo que se usa de verdad, y no lo de taller ni lo que tiene cómo seguir', opciones, () => {
  const usa = leer(
    inventar('lector', {
      'video-base/scripts/base.py': `import json
def con():
    import enfuncion
def sin():
    import nousada
class Clase:
    def pinta(self):
        from declase.dentro import x
`,
      'video-base/scripts/aparte.py': 'import lanzado\n',
      'video-base/scripts/puede.py': 'import opcionallanzado\n',
      'video-base/scripts/hoja.mjs': "run('python', ['hoja.py'])\n",
      'video-base/scripts/hoja.py': 'if __name__ == "__main__":\n    import desdejs\n',
      'uno/scripts/hacer.py': `import subprocess
from base import con, sin, Clase
import directo.sub
try:
    import opcional
except ImportError:
    opcional = None
try:
    import exigido
except ImportError:
    raise SystemExit("falta")
def main():
    con(); Clase()
    subprocess.run(["python", "aparte.py"], check=True)
    subprocess.run(["node", "hoja.mjs"])
    try:
        subprocess.run(["python", "puede.py"], check=True)
    except subprocess.CalledProcessError:
        print("sale sin eso")
main()
`,
      'uno/scripts/taller.py': 'import detaller\n',
      'uno/SKILL.md': 'Corre `<skill>/scripts/guiado.py`.\n\nDe los proyectos de antes: `viejo.py`.\n',
      'uno/scripts/viejo.py': 'import deantes\n',
      'uno/scripts/guiado.py': 'import deguia\n',
      'dos/SKILL.md': 'Sigue [la otra](../uno/SKILL.md).\n'
    })
  )
  assert.deepEqual(
    Object.keys(usa.uno).sort(),
    ['declase', 'deguia', 'desdejs', 'directo', 'enfuncion', 'exigido', 'lanzado'].sort()
  )
  assert.equal(usa.uno.enfuncion, 'video-base/scripts/base.py:3')
  assert.deepEqual(Object.keys(usa.dos), ['deguia'])
})

// ---------- Lo que dicen los scripts cuando falta uno ----------

/** Corre un script, en un proceso de verdad, como si no estuvieran `faltan`; y sin red: conectar falla al instante. */
function sin(faltan: string[], guion: string, ...args: string[]) {
  const codigo = `import sys, runpy, socket, time
def sin_red(*a, **k): raise OSError('sin red')
socket.socket.connect = socket.getaddrinfo = sin_red
time.sleep = lambda s: None
for m in ${JSON.stringify(faltan)}: sys.modules[m] = None
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name='__main__')`
  return spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', codigo, guion, ...args], { encoding: 'utf8', cwd: raiz })
}

test('sin un paquete, los scripts dicen cuál y dónde se instala, sin traza', opciones, () => {
  const casos: [string, string, string, ...string[]][] = [
    ['video-base/scripts/huellas.py', 'numpy', 'NumPy'],
    ['video-base/scripts/comprobar_voz.py', 'numpy', 'NumPy'],
    ['video-base/scripts/synth-golpe.py', 'numpy', 'NumPy'],
    ['video-base/scripts/recorte.py', 'PIL', 'Pillow'],
    ['video-base/scripts/dividir_contacto.py', 'PIL', 'Pillow'],
    ['video-base/scripts/detectar.py', 'cv2', 'OpenCV', 'nada.mp4'],
    ['video-base/scripts/musica.py', 'numpy', 'NumPy', '3', join(raiz, 'nada.wav')],
    // Lo importa al dibujar la hoja, cuando los bancos ya contestaron (aquí, nada).
    ['video-documental/scripts/buscar.py', 'PIL', 'Pillow', 'foto:un faro'],
    ['video-documental/scripts/material.py', 'cv2', 'OpenCV'],
    ['video-documental/scripts/matte.py', 'numpy', 'NumPy'],
    ['video-documental/scripts/bed-mix.py', 'numpy', 'NumPy'],
    ['video-documental/scripts/prueba.py', 'numpy', 'NumPy'],
    ['video-documental/scripts/transcribir.py', 'numpy', 'NumPy'],
    ['imagenes/scripts/marca.py', 'PIL', 'Pillow'],
    ['presentaciones/scripts/exportar.py', 'PIL', 'Pillow'],
    ['video-el-diff/scripts/final.py', 'PIL', 'Pillow'],
    ['video-el-diff/scripts/imagen.py', 'PIL', 'Pillow'],
    ['video-el-diff/scripts/cuadros.py', 'PIL', 'Pillow'],
    ['video-el-diff/scripts/sincronia.py', 'numpy', 'NumPy']
  ]
  for (const [guion, modulo, nombre, ...args] of casos) {
    const r = sin([modulo], join(SKILLS, guion), ...args)
    assert.match(r.stderr, new RegExp(`^✗ Falta ${nombre}\\b.*Opciones → Tu equipo`, 'm'), `${guion}: ${r.stderr}`)
    assert.doesNotMatch(r.stderr, /Traceback/, guion)
    assert.equal(r.status, 69, guion)
  }
})

test(
  'si el que falla es un script que lanzó otro, se dice una sola vez; otro error sale con su traza',
  opciones,
  () => {
    const base = join(SKILLS, 'video-base', 'scripts')
    const cabeza = `import subprocess, sys\nsys.path.insert(0, ${JSON.stringify(base)})\nimport hermit\n`
    const lanza = (hijo: string, mas = '') =>
      `${cabeza}subprocess.run([sys.executable, '-I', '-B', '-X', 'utf8', ${JSON.stringify(join(raiz, 'hook', hijo))}], check=True${mas})\n`
    const dir = inventar('hook', {
      'hijo.py': `${cabeza}sys.modules['scipy'] = None\nfrom scipy.io import wavfile\n`,
      'padre.py': lanza('hijo.py'),
      'padre-callado.py': lanza('hijo.py', ', capture_output=True'),
      'abuelo.py': lanza('padre.py'),
      'roto.py': `${cabeza}import modulo_que_nadie_conoce\n`,
      'padre-roto.py': lanza('roto.py')
    })
    const correr = (guion: string) =>
      spawnSync(python, ['-I', '-B', '-X', 'utf8', join(dir, guion)], { encoding: 'utf8' })
    // Procesos de verdad: el que lo necesita, el que lo lanzó (también si se guarda su salida) y el que lanzó a ese.
    for (const guion of ['hijo.py', 'padre.py', 'padre-callado.py', 'abuelo.py']) {
      const { status, stdout, stderr } = correr(guion)
      assert.deepEqual(
        { status, stdout, stderr: stderr.replaceAll('\r', '') },
        {
          status: 69,
          stdout: '',
          stderr: '✗ Falta SciPy, que este paso necesita: se instala en Hermit, en Opciones → Tu equipo.\n'
        },
        guion
      )
    }
    const roto = correr('padre-roto.py')
    assert.equal(roto.status, 1)
    assert.match(roto.stderr, /Traceback[\s\S]*modulo_que_nadie_conoce[\s\S]*CalledProcessError/)
  }
)

test('los scripts llaman a cada paquete como la app', opciones, () => {
  const codigo = `import json, sys; sys.path.insert(0, sys.argv[1]); import hermit; print(json.dumps(hermit.PAQUETES))`
  const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', codigo, join(SKILLS, 'video-base', 'scripts')], {
    encoding: 'utf8'
  })
  assert.deepEqual(
    JSON.parse(r.stdout),
    Object.fromEntries(Object.entries(PAQUETES).map(([modulo, p]) => [modulo, p.nombre]))
  )
})

test('la card dice para qué son, sin repetir y en los dos idiomas', (t) => {
  t.after(() => ponerIdioma('es-419'))
  const para = (...modulos: string[]) => paquetes(modulos).textos().para
  assert.equal(para('numpy'), 'NumPy: imágenes y sonido.')
  assert.equal(para('PIL', 'numpy', 'scipy'), 'Pillow, NumPy y SciPy: imágenes y sonido.')
  ponerIdioma('en')
  assert.equal(para('numpy'), 'NumPy: images and sound.')
  assert.equal(para('PIL', 'numpy', 'scipy'), 'Pillow, NumPy, and SciPy: images and sound.')
})
