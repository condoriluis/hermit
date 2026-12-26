/**
 * «Documental contigo a cámara»: los cuatro aspectos, la toma larga, el material de otros y las cifras contra su página (#728).
 * Las historias («PRUEBA …») son inventadas; aquí no se graba, ni se baja, ni se genera nada.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { rutaPython } from './medios.ts'

const RAIZ = join(import.meta.dirname, '..')
const DOC = join(RAIZ, 'skills', 'video-documental')
const PYTHON = rutaPython()
const leer = (...ruta: string[]) => readFileSync(join(DOC, ...ruta), 'utf8').replaceAll('\r\n', '\n')
// El director arma con NumPy; la computadora de GitHub en Ubuntu no lo trae.
const conNumpy = spawnSync(PYTHON, ['-I', '-c', 'import numpy']).status === 0
const armar = { skip: !conNumpy && 'sin Python con numpy (lo pide el director)' }

let casa = ''
before(() => {
  casa = mkdtempSync(join(tmpdir(), 'documental-28m-'))
})
after(() => rmSync(casa, { recursive: true, force: true }))

/** Corre Python con los módulos del estilo a mano; lo que imprime, como JSON. */
function py(codigo: string, vertical = false, carpeta = casa) {
  writeFileSync(join(carpeta, 'formato.txt'), vertical ? 'vertical\n' : 'horizontal\n')
  const cabeza = [
    'import json, sys',
    `sys.path[:0] = [${JSON.stringify(join(DOC, 'components'))}, ${JSON.stringify(join(DOC, 'scripts'))}]`
  ].join('\n')
  const r = spawnSync(PYTHON, ['-I', '-B', '-X', 'utf8', '-c', `${cabeza}\n${codigo}`], {
    cwd: carpeta,
    encoding: 'utf8',
    timeout: 60_000
  })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

/** Las palabras de un texto a 0,5 s cada una, como las deja la transcripción. */
const dichas = `
def dichas(texto, paso=0.5):
    return [{"w": w, "s": round(k * paso, 3), "e": round(k * paso + paso * .9, 3)} for k, w in enumerate(texto.split())]
`

// ---------- Los aspectos ----------

test('hay cuatro aspectos y cada uno tiene su letra, su rejilla y su música: no son la misma con otro color', () => {
  const de = py(`
import miradas, os
from medidas import mide
print(json.dumps({"miden": [mide("Hola", 100, f[2]) for k in miradas.LUGARES for f in (miradas.DE[k]["grande"], miradas.DE[k]["texto"])], "miradas": miradas.MIRADAS, "para": list(miradas.PARA), "letra": [miradas.DE[k]["grande"][0] for k in miradas.MIRADAS if k in miradas.LUGARES],
  "placa": [list(miradas.DE[k]["placa"]) for k in miradas.LUGARES], "sitio": [list(miradas.LUGARES[k].sitio(miradas.LUGARES[k].__new__(miradas.LUGARES[k]), 1)) for k in ("microfilm", "luz")],
  "fuentes": [os.path.exists(miradas.BASE_FUENTES / f[1]) for k in miradas.LUGARES for f in (miradas.DE[k]["grande"], miradas.DE[k]["texto"]) if f[1]]}))`)
  assert.deepEqual(de.miradas, ['pantalla', 'microfilm', 'proyector', 'luz'])
  assert.deepEqual(de.para, de.miradas)
  assert.equal(new Set(de.letra).size, 4, 'cada lugar, su letra')
  assert.equal(new Set(de.placa.map(String)).size, 4, 'cada lugar, su placa')
  assert.notDeepEqual(de.sitio[0], de.sitio[1])
  assert.ok(de.fuentes.every(Boolean))
  assert.ok(de.miden.every((n: number) => n > 100))
})

test('ninguna letra lleva un número suelto en el nombre: en un SVG no cargaría y saldría una de repuesto', () => {
  const familias = py(`
import miradas
print(json.dumps([f[0] for k in miradas.LUGARES for f in (miradas.DE[k]["grande"], miradas.DE[k]["texto"])]))`)
  for (const f of familias) assert.doesNotMatch(f, /\s\d/, f)
})

const GUION = `
TEXTO = "PRUEBA la torre pesa trescientos doce kilos y nadie la vio moverse pero yo encontré el plano"
M = {"aspecto": "microfilm", "sin_paginas": "prueba", "sin_clips": "prueba", "cara_libre": "prueba", "momentos": [
  {"palabra": "PRUEBA", "ve": "dibujo", "dibujo": {"cuenta": 312, "de": "kilos"}, "grande": "312 kilos"},
  {"palabra": "nadie", "ve": "negro"},
  {"palabra": "vio", "ve": "dibujo", "dibujo": {"frase": "nadie la vio", "autor": "PRUEBA"}},
  {"palabra": "pero yo", "ve": "cara", "mega": "encontré"}]}
`

test('un lugar admite dibujos y la cifra en números de lo que se dijo; lo que no se dice, para', armar, () => {
  const r = py(`${dichas}${GUION}
import copy, director
bien = director.plan(copy.deepcopy(M), dichas(TEXTO))["errores"]
otra = copy.deepcopy(M); otra["momentos"][0]["grande"] = "321 kilos"; otra["momentos"][0]["dibujo"]["cuenta"] = 321
sin = copy.deepcopy(M); del sin["momentos"][0]["grande"]
mal = copy.deepcopy(M); mal["aspecto"] = "sepia"
cap = copy.deepcopy(M); cap["momentos"][0]["capitulo"] = "Uno"
print(json.dumps({k: director.plan(v, dichas(TEXTO))["errores"] if k != "bien" else bien for k, v in {"bien": M, "otra": otra, "sin": sin, "mal": mal, "cap": cap}.items()}))`)
  assert.deepEqual(r.bien, [])
  assert.match(r.otra.join('\n'), /321 kilos.*no se dice/)
  assert.match(r.otra.join('\n'), /el dibujo enseña 321 y no se dice/)
  assert.match(r.sin.join('\n'), /el primer segundo ya dice de qué va/)
  assert.match(r.cap.join('\n'), /se lee sobre una foto o un clip/)
  assert.match(r.mal.join('\n'), /`microfilm`.*no hay «sepia»/)
})

test('un proyecto de antes, sin aspecto, no conoce los dibujos: se revisa como siempre', armar, () => {
  const r = py(`${dichas}${GUION}
import director
del M["aspecto"]
print(json.dumps(director.plan(M, dichas(TEXTO))["errores"]))`)
  assert.match(r.join('\n'), /no hay «dibujo» en `material`/)
})

test('avisa si los videos de al lado llevan el mismo aspecto', () => {
  const lote = join(casa, 'lote')
  for (const [k, nombre] of ['uno', 'dos', 'tres'].entries()) {
    const v = join(lote, nombre)
    mkdirSync(v, { recursive: true })
    writeFileSync(join(v, 'package.json'), JSON.stringify({ name: 'video-documental' }))
    const momentos = Array.from({ length: 6 }, (_, i) => ({
      palabra: `p${k}${i}`,
      ve: ['cara', 'dibujo', 'x'][(i + k) % 3]
    }))
    writeFileSync(join(v, 'momentos.json'), JSON.stringify({ aspecto: 'luz', momentos }))
  }
  const r = py(
    `
import cuidado
from pathlib import Path
print(json.dumps(cuidado.parecido(Path.cwd())))`,
    false,
    join(lote, 'tres')
  )
  assert.match(r.join('\n'), /luz/)
})

// ---------- La toma larga ----------

test('una grabación se mide contra 65 a 90 s y se dice qué frases podrían irse, sin cortar nada', () => {
  const r = py(`${dichas}
import cuidado
frase = "La torre de piedra se movió hasta la loma en 1952. "
relleno = "Bueno pues entonces digamos que la torre se movió. "
corta = dichas("una frase corta y ya.")
buena = dichas(" ".join(f"palabra{k}" for k in range(150)))
larga = dichas((frase + relleno) * 20)
antes = json.dumps(larga)
print(json.dumps({"corta": cuidado.largo(corta), "buena": cuidado.largo(buena), "larga": cuidado.largo(larga), "igual": antes == json.dumps(larga),
  "muy": cuidado.largo(dichas("palabra " * 900))}))`)
  assert.match(r.corta[0], /faltan \d+/)
  assert.deepEqual(r.buena, [])
  assert.match(r.larga[0], /sobran \d+\. No se corta nada solo/)
  assert.ok(r.larga.slice(1).some((l: string) => l.includes('digamos')))
  assert.ok(
    r.larga.slice(1).every((l: string) => !l.includes('1952')),
    'una frase con una cifra no se ofrece'
  )
  assert.ok(r.igual)
  assert.match(r.muy[0], /video largo.*`capitulo`.*`capitulos.txt`/s)
})

test('un video largo pide capítulos y uno corto no los admite', () => {
  const r = py(`
import cuidado
def p(fin, inicios): return {"fin": fin, "momentos": [{"t0": t, "capitulo": f"Parte {k}"} for k, t in enumerate(inicios)] or [{"t0": 0}]}
print(json.dumps({"sin": cuidado.capitulos(p(400, [])), "con": cuidado.capitulos(p(400, [0, 130, 260])), "corto": cuidado.capitulos(p(75, [0, 30])),
  "entradas": cuidado.entradas(p(400, [0, 130]))}))`)
  assert.match(r.sin[0][0], /`capitulo`: pon uno/)
  assert.deepEqual(r.con[0], [])
  assert.match(r.corto[0][0], /es para un video largo/)
  assert.deepEqual(r.entradas, [
    [0, 'Parte 0'],
    [130, 'Parte 1']
  ])
})

// ---------- Lo que se dice y lo que se ve ----------

const PLAN = `
def plan(ve, material, palabras, a=10.0, b=12.5, fin=75):
    return {"fin": fin, "material": material, "momentos": [{"k": 0, "t0": 0, "t1": a, "ve": "cara", "palabras": []},
        {"k": 1, "t0": a, "t1": b, "ve": ve, "palabras": [(w, a + k * .3, a + k * .3 + .2) for k, w in enumerate(palabras.split())]}]}
`

test('una cifra que no está en la página que se ve es un aviso con su segundo; lo dicho no cambia', () => {
  const r = py(`${PLAN}
import cuidado
p = plan("acta", {"acta": {"pagina": "http://prueba.invalid"}}, "pesaba cuarenta y dos toneladas")
antes = json.dumps(p)
dice = lambda t: cuidado.cifras(p, {"acta": {"tipo": "pagina", "texto": t}})
print(json.dumps({"mal": dice("Pesaba 24 toneladas"), "bien": dice("Pesaba 42 toneladas"), "igual": antes == json.dumps(p)}))`)
  assert.equal(r.mal.length, 1)
  assert.match(r.mal[0], /segundo 10\.3: se dice «cuarenta y dos.*enseña 24.*Lo dicho no se toca/)
  assert.deepEqual(r.bien, [])
  assert.ok(r.igual)
})

test('lo de otros sin licencia: corto, uno y nunca al abrir, con los límites de «El Diff»', () => {
  const r = py(`${PLAN}
import cuidado
de = {"clip": "yt:PRUEBA", "desde": 3}
print(json.dumps({"bien": cuidado.ajeno(plan("v", {"v": de}, "a")), "largo": cuidado.ajeno(plan("v", {"v": de}, "a", 10, 15)),
  "abre": cuidado.ajeno(plan("v", {"v": de}, "a", 2, 4)), "permiso": cuidado.ajeno(plan("v", {"v": {**de, "licencia": "CC BY 4.0"}}, "a", 2, 9)),
  "banco": cuidado.ajeno(plan("v", {"v": {"clip": "mixkit:1"}}, "a", 2, 9)), "pagina": cuidado.ajeno(plan("v", {"v": {"pagina": "http://prueba.invalid"}}, "a", 2, 9)),
  "dos": cuidado.ajeno({"fin": 75, "material": {"v": de, "w": {"clip": "yt:OTRA"}}, "momentos": [{"k": 1, "t0": 10, "t1": 12, "ve": "v"}, {"k": 2, "t0": 40, "t1": 42, "ve": "w"}]})}))`)
  assert.deepEqual([r.bien, r.permiso, r.banco, r.pagina], [[], [], [], []])
  assert.match(r.largo[0], /se queda 5\.0 s: son 3/)
  assert.match(r.abre[0], /sale al abrir/)
  assert.match(r.dos[0], /ya hay otro/)
})

// ---------- La card y la guía ----------

test('la card dice que sales tú a cámara, en los dos idiomas', () => {
  const card = JSON.parse(readFileSync(join(RAIZ, 'cards.json'), 'utf8')).find(
    (c: { id: string }) => c.id === 'video-documental'
  )
  assert.match(card.title, /a cámara/)
  assert.match(card.en.title, /on camera/i)
})

test('la guía nombra lo que el código dibuja: los cuatro aspectos y cada dibujo', () => {
  const guia = leer('SKILL.md')
  const { miradas, tipos } = py(
    'import miradas, dibujos\nprint(json.dumps({"miradas": miradas.MIRADAS, "tipos": dibujos.TIPOS}))'
  )
  for (const m of miradas) assert.match(guia, new RegExp(`\\| \`${m}\` +\\|`))
  for (const t of tipos) assert.match(guia, new RegExp(`\\{"${t}"`))
})
