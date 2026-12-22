import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { pythonDelSistema } from './medios.ts'

// El `Comp` del motor declarativo es uno solo, en skills/video-base/scripts/comp.py: lo usan los cinco estilos cuyo
// director escribe la composición entera en `src/edicion.json`. Antes cada uno tenía su copia en components/comp.py;
// el documento esperado de abajo es el que escribían esas copias con estas mismas llamadas (con el `filtro` nulo que
// tres de ellas no escribían; ver la issue #166).
const SKILLS = join(import.meta.dirname, '..', 'skills')
const BASE = join(SKILLS, 'video-base', 'scripts')
const python = pythonDelSistema()

/** Los estilos del motor: los que tienen un `components/director.py` que importa `Comp`, con el prefijo de sus capas. */
function estilos(): { carpeta: string; cid: string }[] {
  return readdirSync(SKILLS)
    .filter((s) => existsSync(join(SKILLS, s, 'components', 'director.py')))
    .flatMap((s) => {
      const director = readFileSync(join(SKILLS, s, 'components', 'director.py'), 'utf8')
      if (!/^from comp import Comp\b/m.test(director)) return []
      const cid = /\bComp\(.*\bcid="(\w+)"\)/.exec(director)?.[1] ?? ''
      return [{ carpeta: join(SKILLS, s), cid }]
    })
}

/** Las llamadas que hace un director, con el `Comp` de la base, en una carpeta temporal; devuelve lo que escribió. */
const PROGRAMA = `
import json, os, shutil, sys, tempfile
cid = sys.argv[2]
sys.path.insert(0, sys.argv[1])
from comp import Comp
tmp = tempfile.mkdtemp()
os.chdir(tmp)
os.makedirs("public/assets/estilo"); os.makedirs("src")
open("public/assets/estilo/tokens.css", "w", encoding="utf-8").write(":root{--a:1}")
open("public/sonido.wav", "wb").write(b"RIFF")
os.utime("public/sonido.wav", (1700000000, 1700000000))
c = Comp(12.345, 1080, 1920, cid=cid)
c.clip(0, 1.5, f'<div class="{cid}-fill">Política & «tú»</div>', 2, pieza="tarjeta")
c.clip(1.5, 3.0, "<b>x</b>", 5, cls="otra", style="opacity:0")
c.video(1.0, 3.2, "clips/a.mp4", 0.5, 1, velocidad=0.6, filtro="sepia(0.4)", pieza="material")
c.video(3.2, 6.0, "clips/b.mp4", 0, 1, velocidad=1.0, pieza="fondo")
c.escena("dos", 2, 4)
c.escena("uno", 0, 2)
c.at('tl.set("#c1",{opacity:1},0.0000);')
c.at('tl.set("#c1",{opacity:0},1.0000);')
c.css.append(".x{color:red}")
c.pre.append("const k = 1;")
c.write("src/edicion.json", tokens="public/assets/estilo/tokens.css", audio="sonido.wav", title="Título",
        sonido={"voz": {"src": "sonido/voz.wav"}, "musica": {"src": "sonido/m.wav", "ganancia": [[0, 0.3]]}})
with open("src/edicion.json", encoding="utf-8") as f:
    salida = {"doc": json.load(f), "src": sorted(os.listdir("src"))}
os.chdir(tempfile.gettempdir())
shutil.rmtree(tmp)
print(json.dumps(salida))
`

const esperado = (cid: string) => ({
  titulo: 'Título',
  fps: 30,
  ancho: 1080,
  alto: 1920,
  duracion: 370,
  css: ':root{--a:1}\n.x{color:red}',
  clips: [
    {
      id: 'c1',
      f0: 0,
      f1: 45,
      z: 2,
      cls: `${cid}-layer`,
      style: '',
      html: `<div class="${cid}-fill">Política & «tú»</div>`,
      pieza: 'tarjeta'
    },
    { id: 'c2', f0: 45, f1: 90, z: 5, cls: 'otra', style: 'opacity:0', html: '<b>x</b>', pieza: 'capa' }
  ],
  videos: [
    {
      id: 'v3',
      f0: 30,
      f1: 96,
      z: 1,
      cls: `${cid}-layer`,
      style: '',
      src: 'clips/a.mp4',
      desde: 15,
      velocidad: 0.6,
      filtro: 'sepia(0.4)',
      pieza: 'material'
    },
    {
      id: 'v4',
      f0: 96,
      f1: 180,
      z: 1,
      cls: `${cid}-layer`,
      style: '',
      src: 'clips/b.mp4',
      desde: 0,
      velocidad: null,
      filtro: null,
      pieza: 'fondo'
    }
  ],
  pre: 'const k = 1;',
  js: 'tl.set("#c1",{opacity:1},0.0000);\ntl.set("#c1",{opacity:0},1.0000);',
  escenas: [
    { nombre: 'uno', f0: 0, f1: 60 },
    { nombre: 'dos', f0: 60, f1: 120 }
  ],
  audio: 'sonido.wav?v=1700000000',
  sonido: { voz: { src: 'sonido/voz.wav' }, musica: { src: 'sonido/m.wav', ganancia: [[0, 0.3]] } }
})

test('los cinco estilos del motor usan el Comp de la base y no guardan copia', () => {
  const todos = estilos()
  assert.equal(todos.length, 5)
  for (const { carpeta, cid } of todos) {
    assert.ok(cid, `${carpeta}: el director pasa a Comp el prefijo de sus capas (cid)`)
    assert.equal(existsSync(join(carpeta, 'components', 'comp.py')), false, `${carpeta}: copia vieja de comp.py`)
    // El director pone video-base/scripts en el camino, como con los demás scripts de la base.
    const programa = `import sys\nsys.path.insert(0, ${JSON.stringify(join(carpeta, 'components'))})\nimport director, comp\nprint(comp.__file__)`
    const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', programa], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(realpathSync(r.stdout.trim()), realpathSync(join(BASE, 'comp.py')))
  }
})

test('el Comp de la base escribe, para cada estilo, la misma composición que su copia', () => {
  for (const { carpeta, cid } of estilos()) {
    const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', PROGRAMA, BASE, cid], { encoding: 'utf8' })
    assert.equal(r.status, 0, `${carpeta}: ${r.stderr}`)
    const { doc, src } = JSON.parse(r.stdout)
    assert.deepEqual(doc, esperado(cid), carpeta)
    assert.deepEqual(src, ['edicion.json'], 'sin el temporal de la escritura atómica')
  }
})

test('sin el archivo de tokens, el Comp de la base falla en vez de escribir una composición sin estilo', () => {
  const programa = `import os, sys, tempfile\nsys.path.insert(0, ${JSON.stringify(BASE)})\nfrom comp import Comp\nwith tempfile.TemporaryDirectory() as tmp:\n    os.chdir(tmp)\n    os.makedirs("src")\n    try:\n        Comp(1, 1080, 1920, cid="x").write("src/edicion.json", tokens="no-existe.css", title="x")\n    finally:\n        os.chdir(tempfile.gettempdir())`
  const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', programa], { encoding: 'utf8' })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /FileNotFoundError/)
})
