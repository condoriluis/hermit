import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'
import { pythonDelSistema } from './medios.ts'

// exportar.py (skills/presentaciones/scripts) arregla los textos de presentacion.json antes de exportar. `_MOJIBAKE`
// guarda las firmas de un carácter cuyo UTF-8 se leyó con un código de un byte y perdió un byte como «?». Aquí se
// carga el módulo de verdad, con PIL, pptx y fpdf de mentira (no se usan), y cada firma sale de los bytes reales.
const script = join(import.meta.dirname, '..', 'skills', 'presentaciones', 'scripts', 'exportar.py')

const caracteres = '’‘“”–—•…€™→°·«»¿¡'

const programa = [
  'import ast, importlib.util, json, sys, types',
  'class Falso(types.ModuleType):',
  '    def __getattr__(self, nombre): return object()',
  'for m in ["PIL", "pptx", "pptx.enum", "pptx.enum.shapes", "pptx.enum.text", "pptx.util", "pptx.dml", "pptx.dml.color", "fpdf"]:',
  '    sys.modules[m] = Falso(m)',
  `spec = importlib.util.spec_from_file_location("exportar", ${JSON.stringify(script)})`,
  'mod = importlib.util.module_from_spec(spec)',
  'spec.loader.exec_module(mod)',
  'tabla_viva = dict(mod._MOJIBAKE)',
  // Las claves tal como están escritas: en un dict, una clave repetida pisa a la otra sin avisar.
  `arbol = ast.parse(open(${JSON.stringify(script)}, encoding="utf-8").read())`,
  'tabla = next(n.value for n in arbol.body if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") == "_MOJIBAKE")',
  'escritas = [ast.literal_eval(k) for k in tabla.keys]',
  // Las tres cadenas de exportar.py: A, latin-1 y luego cp1252 con «?»; B, cp1252 (los 5 bytes sin definir pasan como
  // U+0081…, como en Windows) y luego latin-1 con «?»; C, cp1252 y luego solo el «€» se vuelve «?».
  'def cp1252(b): return "".join(chr(x) if x in (0x81, 0x8D, 0x8F, 0x90, 0x9D) else bytes([x]).decode("cp1252") for x in b)',
  'cadenas = {',
  '    "A": lambda b: b.decode("latin-1").encode("cp1252", "replace").decode("cp1252"),',
  '    "B": lambda b: cp1252(b).encode("latin-1", "replace").decode("latin-1"),',
  '    "C": lambda b: cp1252(b).replace("€", "?"),',
  '}',
  `firmas = {n: {c: f(c.encode("utf-8")) for c in ${JSON.stringify(caracteres)}} for n, f in cadenas.items()}`,
  'arreglos = {n: {c: mod.arreglar(f"a {f} b") for c, f in fs.items()} for n, fs in firmas.items()}',
  // Con una clave corta delante de una larga en el dict, gana la larga.
  'mod._MOJIBAKE = {"â?": "X", "â?¦": "…"}',
  'sombra = mod.arreglar("a â?¦ b")',
  'print(json.dumps({"escritas": escritas, "tabla": tabla_viva, "firmas": firmas, "arreglos": arreglos, "sombra": sombra}))'
].join('\n')

// Lo que debe salir de cada carácter en cada cadena; null, que la firma queda como estaba (no se adivina).
const de = (iguales: string, cambios: Record<string, string | null>) =>
  Object.fromEntries([...caracteres].map((c) => [c, c in cambios ? cambios[c] : iguales.includes(c) ? c : null]))
// En A y B, «™» deja la firma de «•» (gana «•») y «–», «—», «“», «‘», «’», «→» dan «â??» con otros mil caracteres.
const esperado = {
  A: de('•…€°·«»¿¡', { '™': '•' }),
  B: de('•…€°·«»¿¡”', { '™': '•' }),
  C: de(caracteres, {})
}

test('cada firma de _MOJIBAKE sale de los bytes de su carácter, sin claves repetidas ni inventadas', () => {
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', programa], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  const { escritas, tabla, firmas, arreglos, sombra } = JSON.parse(r.stdout.trim().split('\n').at(-1) ?? 'null') as {
    escritas: string[]
    tabla: Record<string, string>
    firmas: Record<string, Record<string, string>>
    arreglos: Record<string, Record<string, string>>
    sombra: string
  }
  assert.equal(new Set(escritas).size, escritas.length, `claves repetidas: ${escritas.join(' ')}`)
  for (const [firma, caracter] of Object.entries(tabla))
    assert.ok(
      Object.values(firmas).some((fs) => fs[caracter] === firma),
      `«${firma}» no es lo que dejan los bytes de «${caracter}» en ninguna cadena`
    )
  for (const [cadena, porCaracter] of Object.entries(esperado))
    for (const [c, sale] of Object.entries(porCaracter))
      assert.equal(
        arreglos[cadena][c],
        `a ${sale ?? firmas[cadena][c]} b`,
        `cadena ${cadena}, «${c}» (${JSON.stringify(firmas[cadena][c])})`
      )
  assert.equal(sombra, 'a … b', 'una clave corta se comió a una larga')
})
