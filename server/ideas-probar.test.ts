import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

/**
 * `probar.py` de la skill `ideas-youtube`, con un yt-dlp de mentira: las vistas abreviadas («12 mil») no se leen como 12.
 * Las respuestas son inventadas.
 */
const dir = mkdtempSync(join(tmpdir(), 'hermit-probar-'))
after(() => rmSync(dir, { recursive: true, force: true }))
writeFileSync(
  join(dir, 'yt_dlp.py'),
  `import json, os, sys
en = "youtube:lang=en" in sys.argv
print("busca", "en" if en else "es", file=sys.stderr)
caso = json.loads(os.environ["CASO"])
if en and caso["en"] is None:
    sys.exit(1)
v = caso["en" if en else "es"]
print(json.dumps({"entries": [{"id": k, "title": ("Translated " if en else "Título ") + k, "duration": 600, "channel_id": k, "channel": k, "view_count": n, **caso.get("mas", {})} for k, n in v.items()]}))
`
)
// Para que las pausas del script no se esperen, y para contar las búsquedas.
writeFileSync(
  join(dir, 'correr.py'),
  `import runpy, subprocess, sys, time
time.sleep = lambda s: None
de_verdad = subprocess.run
def run(*a, **k):
    r = de_verdad(*a, **k)
    print("BUSCA", file=sys.stderr)
    return r
subprocess.run = run
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name="__main__")
`
)
const python = ['python', 'python3', 'py'].find((p) => spawnSync(p, ['-c', 'import json']).status === 0)
const skip = python ? false : 'sin Python'
function probar(caso: object) {
  const r = spawnSync(python!, [join(dir, 'correr.py'), 'skills/ideas-youtube/scripts/probar.py', 'crear videos'], {
    cwd: join(import.meta.dirname, '..'),
    encoding: 'utf8',
    env: { ...process.env, APPDATA: dir, PYTHONPATH: dir, PYTHONIOENCODING: 'utf-8', CASO: JSON.stringify(caso) }
  })
  assert.equal(r.status, 0, r.stderr)
  return { dicho: r.stdout, busquedas: r.stderr.match(/BUSCA/g)?.length }
}
const ES = { a: 12, b: 1_200_000, c: 345 }

test('«12 mil» son 12 mil: la búsqueda abreviada se repite en inglés y se casa por id', { skip }, () => {
  const { dicho, busquedas } = probar({ es: ES, en: { c: 345, b: 1_200_000, a: 12_000 } })
  assert.match(dicho, /3 videos largos de 3 canales · mediana 12 mil · el más visto: «Título b» \(1\.2 M/)
  assert.equal(busquedas, 2)
})

test('la que falta en inglés no entra en la mediana, y si el inglés falla lo dice', { skip }, () => {
  assert.match(probar({ es: ES, en: { a: 12_000 } }).dicho, /2 videos largos/)
  assert.match(probar({ es: ES, en: null }).dicho, /YouTube abrevió las vistas/)
})

test('con las vistas enteras no busca dos veces', { skip }, () => {
  const { dicho, busquedas } = probar({ es: ES, en: null, mas: { description: null } })
  assert.match(dicho, /mediana 345/)
  assert.equal(busquedas, 1)
})
