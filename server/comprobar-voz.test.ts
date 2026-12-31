import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'
import { pythonDelSistema } from './medios.ts'

// comprobar_voz.py (skills/video-base/scripts) mide el tono de cada línea de un clip de Veo. Aquí, sin audio: cómo nombra
// a quien debía hablar (con el aspecto del prompt, que es lo que se busca en el clip) y qué veredicto da a cada tono.
const scripts = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts')
const python = pythonDelSistema()
const sinNumpy = spawnSync(python, ['-I', '-c', 'import numpy']).status !== 0 && 'sin Python con numpy'

/** Corre `codigo` con comprobar_voz importado como `cv` y devuelve lo que imprime en JSON. */
function enPython(codigo: string): unknown {
  const programa = `import json, sys\nsys.path.insert(0, ${JSON.stringify(scripts)})\nimport comprobar_voz as cv\nprint(json.dumps(${codigo}))`
  const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', programa], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout.trim().split('\n').at(-1) ?? 'null')
}

test('comprobar_voz nombra a quien habla con su aspecto, si lo trae', { skip: sinNumpy }, () => {
  assert.deepEqual(
    enPython(
      '[cv.etiqueta({"quien": "Rosaura", "aspecto": "the pineapple woman in the green dress, on the right"}), cv.etiqueta({"quien": "Julián"}), cv.etiqueta({"quien": "Julián", "aspecto": "  "})]'
    ),
    ['Rosaura («the pineapple woman in the green dress, on the right»)', 'Julián', 'Julián']
  )
})

test('comprobar_voz falla la voz grave en una ficha de mujer, y no falla sin género en la ficha', {
  skip: sinNumpy
}, () => {
  const [mujerGrave, mujerAguda, hombreAgudo, hombreGrave, zona, sinGenero] = enPython(
    '[cv.veredicto(cv._ficha("adult female voice, high, quick"), 103), cv.veredicto("aguda", 210), cv.veredicto("grave", 240), cv.veredicto("grave", 110), cv.veredicto("aguda", 170), cv.veredicto(cv._ficha("warm, quick"), 103)]'
  ) as [string, boolean][]
  assert.equal(mujerGrave[1], true)
  assert.match(mujerGrave[0], /^FALLA: sonó grave/)
  assert.deepEqual(mujerAguda, ['OK', false])
  assert.equal(hombreAgudo[1], true)
  assert.deepEqual(hombreGrave, ['OK', false])
  assert.deepEqual(zona, ['dudoso (tono en la zona compartida)', false])
  assert.equal(sinGenero[1], false)
  assert.match(sinGenero[0], /^sin medir/)
})
