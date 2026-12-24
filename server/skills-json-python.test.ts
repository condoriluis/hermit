import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { pythonDelSistema } from './medios.ts'

// Los scripts de Python de las skills escriben sus JSON con `guardar_json` (skills/video-base/scripts/disco.py), que
// nunca deja uno a medias. Solo la biblioteca estándar de Python: las skills se leen con `ast`, y lo que se corre de un
// `hacer.py` va con la voz y la transcripción simuladas.
const SKILLS = join(import.meta.dirname, '..', 'skills')

function python(programa: string, ...args: string[]) {
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa, ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr || String(r.error))
  return JSON.parse(r.stdout.trim().split('\n').at(-1) ?? 'null')
}

/**
 * Las escrituras directas de JSON de cada .py: `json.dump(…)`, y `write_text`, `write_bytes`, `write` o `writelines` con
 * un `json.dumps(…)` dentro o con una variable que lo guarda. Una huella (`…hexdigest()`) no es un JSON.
 */
const LECTOR = `
import ast, json, os, sys
from pathlib import Path

raiz = Path(sys.argv[1])
ESCRIBEN = ("write_text", "write_bytes", "write", "writelines")
AMBITOS = (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)


def nodos(ambito):
    """Los nodos de un módulo o de una función, sin los de las funciones de dentro."""
    for n in ast.iter_child_nodes(ambito):
        yield n
        if not isinstance(n, AMBITOS):
            yield from nodos(n)


def leer(archivo):
    arbol = ast.parse(archivo.read_text(encoding="utf-8-sig"), str(archivo))
    modulos, funciones = set(), {}
    for n in ast.walk(arbol):
        if isinstance(n, ast.Import):
            modulos |= {a.asname or a.name for a in n.names if a.name == "json"}
        elif isinstance(n, ast.ImportFrom) and n.module == "json":
            funciones.update({a.asname or a.name: a.name for a in n.names})

    def es(n, cual):
        if not isinstance(n, ast.Call):
            return False
        f = n.func
        if isinstance(f, ast.Attribute):
            return f.attr == cual and isinstance(f.value, ast.Name) and f.value.id in modulos
        return isinstance(f, ast.Name) and funciones.get(f.id) == cual

    def lleva(n, textos):
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr == "hexdigest":
            return False
        if es(n, "dumps") or isinstance(n, ast.Name) and n.id in textos:
            return True
        return any(lleva(h, textos) for h in ast.iter_child_nodes(n))

    lineas = []

    def mirar(ambito, de_fuera):
        dentro = list(nodos(ambito))
        textos = set(de_fuera)
        for n in dentro:
            if isinstance(n, (ast.Assign, ast.AnnAssign, ast.NamedExpr)) and n.value and lleva(n.value, ()):
                destinos = n.targets if isinstance(n, ast.Assign) else [n.target]
                textos |= {d.id for d in destinos if isinstance(d, ast.Name)}
        for n in dentro:
            if isinstance(n, AMBITOS):
                mirar(n, textos)
            elif es(n, "dump"):
                lineas.append(n.lineno)
            elif isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr in ESCRIBEN:
                if any(lleva(a, textos) for a in [*n.args, *(k.value for k in n.keywords)]):
                    lineas.append(n.lineno)

    mirar(arbol, ())
    return sorted(lineas)


directas = {}
for carpeta, hijas, archivos in os.walk(raiz):
    hijas[:] = sorted(h for h in hijas if h not in ("node_modules", "__pycache__", ".cache"))
    for nombre in sorted(archivos):
        if nombre.endswith(".py"):
            archivo = Path(carpeta) / nombre
            if lineas := leer(archivo):
                directas[archivo.relative_to(raiz).as_posix()] = lineas
print(json.dumps(directas))
`

// Los que faltan (fases 12.D y 12.F de la Spec 12), con cuántas escrituras directas tienen. Solo puede encoger: al
// pasar un archivo a `guardar_json`, sale de aquí (o baja su número). Uno nuevo no entra.
const PENDIENTES: Record<string, number> = {
  'publicidad/components/comp.py': 1,
  'video-base/scripts/portada_ia.py': 1,
  'video-base/scripts/unir.py': 5,
  'video-base/scripts/vectores_vivo.py': 1,
  'video-base/scripts/voz_viva.py': 1,
  'video-crimen/components/comp.py': 1,
  'video-documental/components/director.py': 1,
  'video-documental/components/ev1_devices.py': 1,
  'video-documental/ejemplo/build.py': 2,
  'video-documental/ejemplo/work/pass2_prep.py': 1,
  'video-documental/ejemplo/work/prep.py': 1,
  'video-documental/scripts/buscar.py': 1,
  'video-documental/scripts/material.py': 2,
  'video-el-diff/scripts/final.py': 1,
  'video-explicativo/scripts/hacer.py': 3,
  'video-politica/components/comp.py': 1,
  'video-reddit/components/comp.py': 1,
  'video-stickman/ejemplo/scripts/acelerar.py': 1,
  'video-stickman/ejemplo/scripts/alinear.py': 3,
  'video-top/components/comp.py': 1
}

// Escrituras que se quedan directas, con su motivo. Un archivo puede tener además otra pendiente arriba.
const EXCEPCIONES: Record<string, number> = {
  // La propia guardar_json.
  'video-base/scripts/disco.py': 2,
  // Mensajes por un socket, no un archivo.
  'video-base/scripts/hermit.py': 2,
  'video-base/scripts/vectores_vivo.py': 1,
  'video-base/scripts/voz_viva.py': 1,
  // El candado se crea en exclusiva (`O_EXCL`): escribirlo aparte y reemplazarlo dejaría pasar a dos.
  'video-base/scripts/candado.py': 1,
  // JSON por líneas, no un JSON.
  'video-base/scripts/banco.py': 1,
  'video-base/scripts/huellas.py': 2,
  // La plantilla de El Diff la afina el usuario a mano y no se toca.
  'video-el-diff/plantilla/voz/adaptar.py': 1,
  // Una ruta entre comillas dentro de un atajo de Node.
  'video-el-diff/scripts/nuevo.py': 1
}

test('las skills de Python no escriben JSON directo: los pendientes solo bajan', () => {
  const directas = python(LECTOR, SKILLS) as Record<string, number[]>
  const permitidas = { ...PENDIENTES }
  for (const [archivo, cuantas] of Object.entries(EXCEPCIONES))
    permitidas[archivo] = (permitidas[archivo] ?? 0) + cuantas
  for (const [archivo, lineas] of Object.entries(directas))
    assert.ok(
      lineas.length <= (permitidas[archivo] ?? 0),
      `skills/${archivo} escribe JSON directo (líneas ${lineas.join(', ')}): usa guardar_json, de video-base/scripts/disco.py`
    )
  for (const [archivo, cuantas] of Object.entries(permitidas))
    assert.equal(
      directas[archivo]?.length ?? 0,
      cuantas,
      `skills/${archivo} ya tiene menos: baja su número en la lista`
    )
})

test('el lector ve cada forma de escribir un JSON directo, y nada más', () => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-skills-json-'))
  try {
    writeFileSync(
      join(raiz, 'mal.py'),
      [
        'import json, json as j',
        'from json import dump as volcar, dumps',
        'json.dump({}, f)',
        'volcar({}, f)',
        'p.write_text(json.dumps({}) + "\\n", encoding="utf-8")',
        'p.write_bytes(j.dumps({}).encode())',
        'def a():',
        '    texto = dumps({})',
        '    with open(p, "w") as f:',
        '        f.write(texto)',
        'def b():',
        '    p.write_text(data="".join(json.dumps(x) for x in y))'
      ].join('\n')
    )
    writeFileSync(
      join(raiz, 'bien.py'),
      [
        'import json, hashlib',
        'from disco import guardar_json',
        'guardar_json(p, {})',
        'print(json.dumps({}))',
        'huella = hashlib.sha1(json.dumps({}).encode()).hexdigest()',
        'p.write_text(huella)',
        'def a():',
        '    texto = json.dumps({})',
        'def b():',
        '    texto = "hola"',
        '    p.write_text(texto)'
      ].join('\n')
    )
    assert.deepEqual(python(LECTOR, raiz), { 'mal.py': [3, 4, 5, 6, 10, 12] })
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
})

/**
 * Corre el `hacer.py` de un estilo hasta que termina el paso de la transcripción, con un proyecto mínimo: lo que lee del
 * proyecto y lo que mide la voz van simulados, y `transcribir` cuenta sus llamadas y devuelve siempre `SEGMENTOS`.
 */
const HASTA_LA_TRANSCRIPCION = `
import contextlib, importlib.util, io, json, sys
from pathlib import Path

script, proyecto = sys.argv[1:3]
sys.argv = [script, "--en", proyecto]
spec = importlib.util.spec_from_file_location("hacer", script)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
veces, dicho = [], io.StringIO()


class Parar(Exception):
    pass


class Reloj:
    ultimo = ""

    def __init__(self, proyecto):
        pass

    def paso(self, texto):
        if "transcripción" in self.ultimo:
            raise Parar
        self.ultimo = texto

    def nota(self, clave, valor):
        pass


def transcribir(voz):
    veces.append(str(voz))
    return {"segmentos": json.loads(${JSON.stringify(JSON.stringify([{ start: 0, end: 1.5, text: 'El año que cambió todo' }]))})}


m.Reloj, m.transcribir, m.duracion = Reloj, transcribir, lambda *_: 10.0
for nombre in ("leer_escenas", "leer_montaje", "leer_top", "leer_publicidad", "leer_marca", "leer_post", "leer_material"):
    if hasattr(m, nombre):
        setattr(m, nombre, lambda *_: ({"escenas": []}, []))
m.anclar = lambda escenas, *_: (escenas, [])
m.traer_fondo = lambda *_: Path(proyecto) / "fondo.mp4"
try:
    with contextlib.redirect_stdout(dicho):
        m.main()
except Parar:
    print(json.dumps({"veces": len(veces), "dicho": dicho.getvalue()}))
`
const SEGMENTOS = [{ start: 0, end: 1.5, text: 'El año que cambió todo' }]

/** Un proyecto con su voz y, si se pide, una transcripción de antes, más nueva que la voz. */
function transcripcion(estilo: string, antes: string | null) {
  const proyecto = mkdtempSync(join(tmpdir(), 'hermit-transcripcion-'))
  const cache = join(proyecto, 'revision', 'transcripcion.json')
  try {
    for (const f of ['fuentes/caso.md', 'guion.md', 'escenas.json', 'montaje.json', 'top.json', 'publicidad.json']) {
      mkdirSync(dirname(join(proyecto, f)), { recursive: true })
      writeFileSync(join(proyecto, f), '{}')
    }
    const voz = join(proyecto, 'fuentes', 'voz', 'voz.wav')
    mkdirSync(dirname(voz))
    writeFileSync(voz, '')
    utimesSync(voz, 1000, 1000)
    mkdirSync(dirname(cache))
    if (antes !== null) writeFileSync(cache, antes)
    const salida = python(HASTA_LA_TRANSCRIPCION, join(SKILLS, estilo, 'scripts', 'hacer.py'), proyecto)
    return { ...salida, texto: readFileSync(cache, 'utf8'), temporal: existsSync(`${cache}.tmp`) } as {
      veces: number
      dicho: string
      texto: string
      temporal: boolean
    }
  } finally {
    rmSync(proyecto, { recursive: true, force: true })
  }
}

// Los mismos bytes de siempre: sangría de 1 y sin salto al final.
const BYTES = JSON.stringify(SEGMENTOS, null, 1)

for (const estilo of ['publicidad', 'video-crimen', 'video-politica', 'video-top', 'video-reddit']) {
  test(`${estilo}: una transcripción dañada se hace otra vez, y una buena se aprovecha`, () => {
    for (const rota of [BYTES.slice(0, -9), '']) {
      const r = transcripcion(estilo, rota)
      assert.equal(r.veces, 1)
      assert.match(r.dicho, /dañada/)
      assert.equal(r.texto, BYTES)
    }
    const buena = transcripcion(estilo, '[]')
    assert.deepEqual([buena.veces, buena.texto], [0, '[]'])
    const nueva = transcripcion(estilo, null)
    assert.deepEqual([nueva.veces, nueva.dicho, nueva.texto, nueva.temporal], [1, '', BYTES, false])
  })
}

/**
 * Corre un `fuente.py` con un video que ya está bajado. Lo que baja no se puede llamar, y `proceso` cuenta las veces que
 * transcribe y devuelve siempre `HABLADO`.
 */
const FUENTE = `
import contextlib, io, json, os, runpy, sys, types
from pathlib import Path

script, base, raiz, url = sys.argv[1:5]
veces, dicho = [], io.StringIO()


def proceso(nombre, args, opciones):
    veces.append(nombre)
    return json.loads(${JSON.stringify(JSON.stringify({ idioma: 'es', segmentos: [{ start: 0, end: 1.5, text: 'El año que cambió todo' }] }))})


def nunca(*_, **__):
    raise AssertionError("no tiene que bajar ni convertir nada")


falso = types.ModuleType("hermit")
falso.BANDERAS, falso.MODELOS, falso.PROCESOS = [], Path(raiz), Path(raiz) / "python" / "procesos"
falso.proceso = proceso
falso.hermit = falso.python_hermit = falso.turno_youtube = falso.wav16k = nunca
sys.modules["hermit"] = sys.modules["comun"] = falso
sys.path.insert(0, base)
os.chdir(Path(raiz) / "trabajo" / "card" / "mio")
sys.argv = [script, url, "fuentes/tema"]
with contextlib.redirect_stdout(dicho):
    runpy.run_path(script, run_name="fuente")
print(json.dumps({"veces": len(veces), "dicho": dicho.getvalue()}))
`
const HABLADO = { idioma: 'es', segmentos: SEGMENTOS }
const BYTES_HABLADO = JSON.stringify(HABLADO, null, 1)

/** La transcripción que ya había en la carpeta y, si se pide, la de otro vídeo que bajó el mismo video. */
function fuente(script: string, antes: string | null, otra?: string) {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-fuente-'))
  const carpeta = (video: string, transcripcion: string | null) => {
    const c = join(raiz, 'trabajo', 'card', video, 'fuentes', 'tema')
    mkdirSync(c, { recursive: true })
    writeFileSync(join(c, 'video.mp4'), '')
    writeFileSync(join(c, 'voz.wav'), '')
    // Con el `id` primero y un espacio, como lo escribe yt-dlp.
    writeFileSync(join(c, 'video.info.json'), '{"id": "abcdefghijk", "title": "Un video", "height": 1080}')
    if (transcripcion !== null) writeFileSync(join(c, 'transcripcion.json'), transcripcion)
    return join(c, 'transcripcion.json')
  }
  try {
    const mia = carpeta('mio', antes)
    const ajena = otra === undefined ? null : carpeta('otro', otra)
    const url = 'https://www.youtube.com/watch?v=abcdefghijk'
    const salida = python(FUENTE, join(SKILLS, script), join(SKILLS, 'video-base', 'scripts'), raiz, url)
    return {
      ...salida,
      texto: readFileSync(mia, 'utf8'),
      ajena: ajena && readFileSync(ajena, 'utf8'),
      temporal: existsSync(`${mia}.tmp`)
    } as { veces: number; dicho: string; texto: string; ajena: string | null; temporal: boolean }
  } finally {
    rmSync(raiz, { recursive: true, force: true })
  }
}

for (const script of ['video-base/scripts/fuente.py', 'video-el-diff/scripts/fuente.py']) {
  test(`${script}: una transcripción dañada se hace otra vez, y una buena se aprovecha`, () => {
    for (const rota of [BYTES_HABLADO.slice(0, -9), '']) {
      const r = fuente(script, rota)
      assert.equal(r.veces, 1)
      assert.match(r.dicho, /dañada/)
      assert.equal(r.texto, BYTES_HABLADO)
    }
    const corta = JSON.stringify({ idioma: 'es', segmentos: [] })
    const buena = fuente(script, corta)
    assert.deepEqual([buena.veces, buena.texto], [0, corta])
    const nueva = fuente(script, null)
    assert.deepEqual([nueva.veces, nueva.texto, nueva.temporal], [1, BYTES_HABLADO, false])
    assert.doesNotMatch(nueva.dicho, /dañada/)
  })

  test(`${script}: de otro vídeo solo se enlaza una transcripción entera`, () => {
    const rota = BYTES_HABLADO.slice(0, -9)
    const sana = fuente(script, rota, BYTES_HABLADO)
    assert.deepEqual([sana.veces, sana.texto, sana.ajena], [0, BYTES_HABLADO, BYTES_HABLADO])
    const danada = fuente(script, null, rota)
    assert.deepEqual([danada.veces, danada.texto, danada.ajena], [1, BYTES_HABLADO, rota])
  })
}

test('guardar_json escribe sin el salto del final con salto=False, también si va directo', () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-disco-'))
  try {
    python(
      [
        'import sys',
        `sys.path.insert(0, ${JSON.stringify(join(SKILLS, 'video-base', 'scripts'))})`,
        'from pathlib import Path',
        'import disco',
        'carpeta = Path(sys.argv[1])',
        'disco.guardar_json(carpeta / "junto.json", {"ñ": [1]}, indent=None, salto=False)',
        'def ocupado(*a):',
        '    raise PermissionError(13, "lo tiene abierto otro programa")',
        'disco.os.replace = ocupado',
        'disco.guardar_json(carpeta / "directo.json", {"ñ": [1]}, salto=False)',
        'print("null")'
      ].join('\n'),
      carpeta
    )
    assert.equal(readFileSync(join(carpeta, 'junto.json'), 'utf8'), '{"ñ": [1]}')
    assert.equal(readFileSync(join(carpeta, 'directo.json'), 'utf8'), '{\n "ñ": [\n  1\n ]\n}')
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})
