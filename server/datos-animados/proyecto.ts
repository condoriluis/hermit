import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { pythonDelSistema } from '../medios.ts'

/* Los proyectos de prueba de «Datos animados» (datos inventados, y lo dicen) y su montaje, para los tests del estilo. */

export const SKILL = join(import.meta.dirname, '..', '..', 'skills', 'datos-animados')
export const PROYECTOS = import.meta.dirname
// biome-ignore lint/suspicious/noExplicitAny: el JSON de un proyecto, que cada caso rompe a su manera
export type Suelto = any

/** La edición que arma el director con un proyecto de prueba, a 0.36 s por palabra, sin voz ni render. */
export function edicionDePrueba(nombre: string, formato: string, cambia = ''): Suelto {
  const programa = `
import json, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(SKILL, 'scripts'))})
import hacer as h
raiz = Path(sys.argv[1])
def leer(r, n="momentos.json"):
    doc = json.loads((r / n).read_text(encoding="utf-8"))
    ${cambia || 'pass'}
    return doc
h.leer = leer
doc, tramos, paises, formato = h.comprobar(raiz, sys.argv[2])
t, segmentos = 0.3, []
for frase in h.texto_guion(raiz).replace("?", "?|").replace(". ", ".| ").split("|"):
    n = len(frase.split())
    if n:
        segmentos.append({"start": t, "end": t + n * 0.36, "text": frase})
        t += n * 0.36 + 0.3
momentos = [m for tr in tramos for m in tr]
escenas = h.tiempos_de_escenas([{k: m[k] for k in ("palabra", "vez") if k in m} for m in momentos], segmentos, t)
ed, golpes = h.director.componer(doc, tramos, escenas, h.palabras_tiempo(segmentos, 0), *h.FORMATOS[formato], t, paises)
print(json.dumps([ed, golpes]))
`
  const r = spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', '-c', programa, join(PROYECTOS, nombre), formato], {
    encoding: 'utf8'
  })
  assert.equal(r.status, 0, r.stderr)
  const [ed, golpes] = JSON.parse(r.stdout)
  return { ...ed, golpes }
}
