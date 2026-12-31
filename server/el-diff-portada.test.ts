/**
 * La portada de El Diff sin IA (`portada_diff.py`): el título va sobre una imagen limpia del episodio. Antes iba sobre un
 * cuadro suyo, con el gancho, la cita y el subtítulo debajo.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { pythonDelSistema } from './medios.ts'

const SCRIPTS = join(import.meta.dirname, '..', 'skills', 'video-el-diff', 'scripts')
const CROMO = process.env.HERMIT_CHROME
const dir = mkdtempSync(join(tmpdir(), 'hermit-el-diff-portada-'))
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

let hechos = 0
/** Hace la portada de un episodio con esas escenas y devuelve su JSON y el color de unos puntos, y si queda el fondo. */
function portada(escenas: Record<string, unknown>[], material: Record<string, string>) {
  const raiz = join(dir, `e${hechos++}`)
  mkdirSync(join(raiz, 'src'), { recursive: true })
  writeFileSync(join(raiz, 'src', 'Video.tsx'), '')
  writeFileSync(join(raiz, 'src', 'formato.json'), '{"formato": "vertical"}')
  const beats = escenas.map((v, i) => ({ id: `b0${i + 1}`, say: 'x', v }))
  const codigo = `import json, subprocess, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(SCRIPTS)})
import hacer
from PIL import Image, ImageDraw
for archivo, color in json.loads(sys.argv[2]).items():
    f = Path("public") / archivo
    f.parent.mkdir(parents=True, exist_ok=True)
    if f.suffix == ".mp4":
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"color={color}:s=640x360:d=3", str(f)], check=True)
    else:
        im = Image.new("RGBA", (400, 500))
        ImageDraw.Draw(im).rectangle((50, 60, 350, 500), fill=color)
        im.save(f)
m = {"gancho": "NUNCA SE CAE / DURÓ UN DÍA", "portada_titulo": "La nube que nunca cae", "momentos": []}
error = hacer.portada(m, {"parrafos": [{"beats": json.loads(sys.argv[1])}]}, True)
im = Image.open("portada.png").convert("RGB") if not error else None
print(json.dumps({"error": error, "tamano": im and im.size, "json": im and json.loads(Path("portada.json").read_text(encoding="utf8")),
                  "puntos": im and [im.getpixel((540, y)) for y in (150, 1450, 1800)], "sobra": Path("portada/fondo.png").exists()}))`
  const args = ['-B', '-X', 'utf8', '-c', codigo, JSON.stringify(beats), JSON.stringify(material)]
  const r = spawnSync(pythonDelSistema(), args, {
    cwd: raiz,
    encoding: 'utf8',
    env: { ...process.env, CHROME: CROMO, HERMIT_SKILLS: join(SCRIPTS, '..', '..') }
  })
  assert.equal(r.status, 0, r.stderr)
  const p = JSON.parse(r.stdout.trim().split('\n').at(-1) ?? '')
  assert.equal(p.error, null)
  assert.deepEqual(p.tamano, [1080, 1920])
  assert.equal(p.json.titulo, 'La nube que nunca cae')
  assert.equal(p.sobra, false)
  return p as { json: { posicion: number }; puntos: [number, number, number][] }
}
const oscuro = (c: number[]) => Math.max(...c) < 30
const sinPillow = spawnSync(pythonDelSistema(), ['-I', '-c', 'import PIL']).status !== 0 && 'sin Python con Pillow'
const saltarse = { skip: (!CROMO && 'sin Chromium (HERMIT_CHROME)') || sinPillow }
const CAPTURA = { tipo: 'captura', img: 'web/blog.png', marcas: [{ texto: 'no se cae nunca' }] }

test('con una persona recortada, va entera abajo y el título arriba; la página citada no sale', saltarse, () => {
  const { json, puntos } = portada([CAPTURA, { ...CAPTURA, encima: [{ tipo: 'pegado', img: 'recortes/ana.png' }] }], {
    'web/blog.png': 'white',
    'recortes/ana.png': 'lime'
  })
  assert.equal(json.posicion, 0)
  assert.ok(oscuro(puntos[0]), String(puntos[0]))
  for (const [r, g, b] of puntos.slice(1)) assert.ok(g > 90 && r < 40 && b < 40, `${r},${g},${b}`)
})

test('sin recorte, el clip a cuadro completo tal cual', saltarse, () => {
  const { puntos } = portada([CAPTURA, { tipo: 'captura', clip: 'videos/sala.mp4', desde: 1 }], {
    'web/blog.png': 'white',
    'videos/sala.mp4': 'blue'
  })
  for (const [r, g, b] of puntos) assert.ok(b > 90 && r < 30 && g < 30, `${r},${g},${b}`)
})

test('solo con páginas, el fondo del estilo: ni la captura ni un cuadro del video', saltarse, () => {
  const { puntos } = portada([CAPTURA], { 'web/blog.png': 'white' })
  assert.ok(oscuro(puntos[0]), String(puntos[0]))
  const [r, , b] = puntos[1]
  assert.ok(r > 120 && b < 60, `la franja no es del estilo: ${puntos[1]}`)
})
