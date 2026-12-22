import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'
import { pythonDelSistema } from './medios.ts'

// exportar.py (skills/presentaciones/scripts) arregla los textos de presentacion.json antes de exportar. `_MOJIBAKE`
// guarda las firmas de un carácter cuyo UTF-8 se leyó con un código de un byte y perdió un byte como «?». Aquí se
// carga el módulo de verdad, con PIL, pptx y fpdf de mentira (no se usan), y cada firma sale de los bytes reales.
const script = join(import.meta.dirname, '..', 'skills', 'presentaciones', 'scripts', 'exportar.py')

const programa = [
  'import ast, importlib.util, json, sys, types',
  'class Falso(types.ModuleType):',
  '    def __getattr__(self, nombre): return object()',
  'for m in ["PIL", "pptx", "pptx.enum", "pptx.enum.shapes", "pptx.enum.text", "pptx.util", "pptx.dml", "pptx.dml.color", "fpdf"]:',
  '    sys.modules[m] = Falso(m)',
  `spec = importlib.util.spec_from_file_location("exportar", ${JSON.stringify(script)})`,
  'mod = importlib.util.module_from_spec(spec)',
  'spec.loader.exec_module(mod)',
  // Las claves tal como están escritas: en un dict, una clave repetida pisa a la otra sin avisar.
  `arbol = ast.parse(open(${JSON.stringify(script)}, encoding="utf-8").read())`,
  'tabla = next(n.value for n in arbol.body if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") == "_MOJIBAKE")',
  'escritas = [ast.literal_eval(k) for k in tabla.keys]',
  // Las dos lecturas: latin-1 y luego cp1252 con «?», o cp1252 (los 5 bytes sin definir pasan como U+0081…, como en
  // Windows) y luego latin-1 con «?».
  'def latin1_cp1252(b): return b.decode("latin-1").encode("cp1252", "replace").decode("cp1252")',
  'def cp1252_latin1(b): return "".join(chr(x) if x in (0x81, 0x8D, 0x8F, 0x90, 0x9D) else bytes([x]).decode("cp1252") for x in b).encode("latin-1", "replace").decode("latin-1")',
  'firmas = {c: sorted({f(c.encode("utf-8")) for f in (latin1_cp1252, cp1252_latin1)}) for c in "•…€™–—“”‘’→"}',
  'arreglos = {f: mod.arreglar(f"a {f} b") for fs in firmas.values() for f in fs}',
  'print(json.dumps({"escritas": escritas, "tabla": mod._MOJIBAKE, "firmas": firmas, "arreglos": arreglos}))'
].join('\n')

test('cada firma de _MOJIBAKE sale de los bytes de su carácter, sin claves repetidas ni inventadas', () => {
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  const { escritas, tabla, firmas, arreglos } = JSON.parse(r.stdout.trim().split('\n').at(-1) ?? 'null') as {
    escritas: string[]
    tabla: Record<string, string>
    firmas: Record<string, string[]>
    arreglos: Record<string, string>
  }
  assert.equal(new Set(escritas).size, escritas.length, `claves repetidas: ${escritas.join(' ')}`)
  for (const [firma, caracter] of Object.entries(tabla))
    assert.ok(firmas[caracter]?.includes(firma), `«${firma}» no es lo que dejan los bytes de «${caracter}»`)
  // «™» (E2 84 A2) deja la misma firma que «•» (E2 80 A2): gana «•», el de los puntos. «–», «—», «“», «‘», «’» y
  // «→» se vuelven «â??» con otros mil caracteres: no se adivina, el texto queda como estaba.
  assert.deepEqual(arreglos, { 'â?¢': 'a • b', 'â?¦': 'a … b', 'â?¬': 'a € b', 'â?\x9d': 'a ” b', 'â??': 'a â?? b' })
})
