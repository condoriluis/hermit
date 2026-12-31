/**
 * «Documental contigo a cámara»: los cuatro aspectos, la toma larga, el material de otros y las cifras contra su página (#728).
 * Las historias («PRUEBA …») son inventadas; aquí no se graba, ni se baja, ni se genera nada.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { after, before, test } from 'node:test'
import { rutaPython } from './medios.ts'

const RAIZ = join(import.meta.dirname, '..')
const DOC = join(RAIZ, 'skills', 'video-documental')
const PYTHON = rutaPython()
const leer = (...ruta: string[]) => readFileSync(join(DOC, ...ruta), 'utf8').replaceAll('\r\n', '\n')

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
M = {"aspecto": "microfilm", "sin_paginas": "prueba", "sin_clips": "prueba", "cara_libre": "prueba", "material": {"torre": {"archivo": "torre.jpg"}}, "momentos": [
  {"palabra": "PRUEBA", "ve": "torre", "grande": "312 kilos"},
  {"palabra": "nadie", "ve": "negro"},
  {"palabra": "vio", "ve": "dibujo", "dibujo": {"cuenta": 312, "de": "kilos"}},
  {"palabra": "pero yo", "ve": "cara", "mega": "encontré"}]}
`

test('un lugar admite dibujos y la cifra en números de lo que se dijo; lo que no se dice, para', () => {
  const r = py(`${dichas}${GUION}
import copy, director
bien = director.plan(copy.deepcopy(M), dichas(TEXTO))["errores"]
otra = copy.deepcopy(M); otra["momentos"][0]["grande"] = "321 kilos"; otra["momentos"][2]["dibujo"]["cuenta"] = 321
sin = copy.deepcopy(M); del sin["momentos"][0]["grande"]
mal = copy.deepcopy(M); mal["aspecto"] = "sepia"
cap = copy.deepcopy(M); cap["momentos"][2]["capitulo"] = "Uno"
tapa = copy.deepcopy(M); tapa["momentos"][3]["grande"] = "plano"; tapa["momentos"][2]["grande"] = "vio"
lam = copy.deepcopy(M); lam["momentos"][0] = {"palabra": "PRUEBA", "ve": "dibujo", "dibujo": {"cuenta": 312}}
print(json.dumps({k: director.plan(v, dichas(TEXTO))["errores"] if k != "bien" else bien for k, v in {"bien": M, "otra": otra, "sin": sin, "mal": mal, "cap": cap, "tapa": tapa, "lam": lam}.items()}))`)
  assert.deepEqual(r.bien, [])
  assert.match(r.otra.join('\n'), /321 kilos.*no se dice/)
  assert.match(r.otra.join('\n'), /el dibujo enseña 321 y no se dice/)
  assert.match(r.sin.join('\n'), /el primer segundo ya dice de qué va/)
  assert.match(r.cap.join('\n'), /se lee sobre una foto o un clip/)
  assert.match(r.tapa.join('\n'), /te taparía la cara/)
  assert.equal(r.tapa.filter((e: string) => e.includes('va sobre una foto o un clip')).length, 2)
  assert.deepEqual(r.lam, [], 'una lámina ya dice de qué va')
  assert.match(r.mal.join('\n'), /`microfilm`.*no hay «sepia»/)
})

test('la cabeza no se come la palabra roja: por encima asoman tres cuartos de cada letra, también en horizontal', () => {
  const r = py(`${dichas}
import director, miradas, tempfile, os, re, ev1_devices
os.chdir(tempfile.mkdtemp())
os.makedirs("public")
TEXTO = "PRUEBA la torre pesa trescientos doce kilos y nadie la vio moverse pero yo encontré el plano"
fuera = []
for aspecto in miradas.LUGARES:
    for palabra in ("moverse", "encontré"):
        for desde in (0.03, 0.094, 0.2):
            miradas.cabeza = lambda ruta: desde
            m = {"aspecto": aspecto, "sin_paginas": "prueba", "sin_clips": "prueba", "cara_libre": "prueba", "material": {}, "momentos": [
              {"palabra": "PRUEBA", "ve": "dibujo", "dibujo": {"cuenta": 312}},
              {"palabra": "nadie", "ve": "cara", "mega": palabra}]}
            words = dichas(TEXTO)
            p = director.plan(m, words)
            p["momentos"][1]["recorte_archivo"] = "assets/media/recorte.webm"
            c = director.Comp(p["dur"], editables=True)
            c.huecos = {}
            director.armar_mirada(c, director.Estado(c), m, p, [[], []])
            roja = next(x["html"] for x in c.els if ">" + palabra.upper() + "<" in x["html"])
            tam = float(re.search(r"font-size:(\\d+)px", roja)[1])
            y = float(re.search(r"top:(-?\\d+)px", roja)[1])
            persona = next(v for v in c.vids if "recorte" in v["src"] and "brightness(0)" not in v["style"])
            baja = float(re.search(r"top:(-?\\d+)px", persona["style"])[1])
            fuera.append([aspecto, palabra, desde, tam, y, baja, miradas.H])
print(json.dumps(fuera))`)
  assert.ok(r.length >= 12)
  for (const [aspecto, palabra, desde, tam, y, baja, alto] of r) {
    const cual = `${aspecto}, ${palabra}, cabeza a ${desde}`
    const arriba = y - 0.36 * tam
    const cabeza = desde * alto + baja
    assert.ok(
      (cabeza - arriba) / (0.72 * tam) > 0.55,
      `${cual}: asoma ${((cabeza - arriba) / (0.72 * tam)).toFixed(2)} de la letra`
    )
    assert.ok(arriba - (palabra === 'encontré' ? 0.2 * tam : 0) > 0, `${cual}: se sale por arriba`)
    assert.ok(tam >= 150, `${cual}: queda a ${tam} px`)
  }
})

test('un proyecto de antes, sin aspecto, no conoce los dibujos: se revisa como siempre', () => {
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

// ---------- Lo que pidió la revisión de los cuadros ----------

test('un subtítulo junta de dos a cuatro palabras por sentido: ni una suelta ni un artículo al final', () => {
  const g = py(
    `${dichas}
import miradas
caben = lambda t: [" ".join(w for w, _, _ in g) for g in miradas.grupos_mirada([(w["w"], w["s"], w["e"]) for w in dichas(t)])]
print(json.dumps([caben(t) for t in ("Debajo, dos rieles.", "Cuando el lago se congela de golpe canta con una voz muy aguda", "La torre, no.", "Nadie.", "They moved it by hand, one turn at a time.")]))`,
    true
  )
  assert.deepEqual(g[0], ['Debajo, dos rieles.'])
  assert.deepEqual(g[2], ['La torre, no.'])
  assert.deepEqual(g[3], ['Nadie.'], 'sola, porque el momento no dice más')
  for (const linea of [...g[1], ...g[4]]) {
    const palabras = linea.split(' ').length
    assert.ok(palabras >= 2 && palabras <= 4, linea)
    assert.doesNotMatch(linea, / (el|la|una|de|con|se|by|a|at)$/i)
  }
})

test('los miles y los decimales se escriben como en el idioma del guion, y así se leen', () => {
  const n = py(`
import dibujos
print(json.dumps({k: [dibujos.lee(v, k) for v in (312, 12500, 0.4, 1234.5)] for k in ("es", "es-419", "en", "es-ES")} | {
  "lee": [dibujos.llano("12.500,5 m", "es-ES"), dibujos.llano("12,500.5 m", "es")],
  "lamina": ["12.500" in dibujos.lamina(lambda p: p, {"trayecto": 12500}, 900, 1200, 1000, miradas.DE["luz"]["tema"], miradas.DE["luz"], [], 0, 2, "luz", "es-ES")[0] for miradas in [__import__("miradas")]]}))`)
  assert.deepEqual(n.es, ['312', '12,500', '0.4', '1,234.5'])
  assert.deepEqual(n['es-419'], n.es)
  assert.deepEqual(n.en, n.es)
  assert.deepEqual(n['es-ES'], ['312', '12.500', '0,4', '1.234,5'])
  assert.deepEqual(n.lee, ['12,500.5 m', '12,500.5 m'])
  assert.deepEqual(n.lamina, [true])
})

const conCv2 = spawnSync(PYTHON, ['-I', '-c', 'import numpy, cv2']).status === 0
test('una palabra grande va al cielo de la foto, no encima de lo que enseña', {
  skip: !conCv2 && 'sin Python con numpy y OpenCV (mide la foto)'
}, () => {
  const s = py(
    `
import cv2, numpy as np, os, miradas
os.makedirs("public", exist_ok=True)
im = np.full((1240, 944, 3), 190, np.uint8)
im[60:900, 240:430] = 60          # la torre, a la izquierda del centro
im[60:900:40, 240:430] = 200
im[900:, :] = 90
cv2.imwrite("public/torre.png", im)
class C:
    editables = False
    def __init__(s): s.css, s.pre, s.n = [], [], 0
    def uid(s, p): s.n += 1; return p + str(s.n)
L = miradas.Microfilm(C(), 10.0)
L.nueva(0.0, 3.0, lambda *a: None)
x, y, tam, ancho, n, tapa = L.sitio_libre("312 metros", 190, "torre.png", 0.5, 3.0)
print(json.dumps([x, y, tam, ancho, n, tapa]))`,
    true
  )
  const [x, y, tam, ancho, , tapa] = s
  assert.ok(x - ancho / 2 > 480, `empieza a la derecha de la torre: ${s}`)
  assert.ok(y < 1100 && tam >= 90, `arriba y grande: ${s}`)
  assert.ok(tapa < 0.1, `no tapa nada: ${s}`)
})

test('detrás de la palabra roja un solo cuadro de la tira llena el ancho, y la palabra cae dentro', () => {
  for (const vertical of [true, false]) {
    const [arriba, izquierda, derecha] = py(
      `
import miradas
class C:
    def __init__(s): s.css, s.pre = [], []
L = miradas.Microfilm(C(), 10.0)
L.nueva(0.0, 3.0, lambda *a: None)
L.tras_palabra(3.0, 5.0)
x, y, s = L.cam.donde_esta(3.2)
px, py_, _ = L.sitio(L.k)
print(json.dumps([miradas.H / 2 + s * (py_ - L.h / 2 - y), miradas.W / 2 + s * (px - L.w / 2 - x), miradas.W / 2 + s * (px + L.w / 2 - x)]))`,
      vertical
    )
    const w = vertical ? 1080 : 1920
    assert.ok(arriba < 70, `el cuadro empieza por encima de la palabra: ${arriba}`)
    assert.ok(izquierda < w * 0.06 && derecha > w * 0.94, `${izquierda} a ${derecha}`)
  }
})

test('en una ráfaga cada imagen se ve su rato: ningún trozo del video se queda sin imagen', () => {
  for (const mirada of ['microfilm', 'proyector', 'luz', 'pantalla']) {
    const [ve, a, b] = py(`
import miradas
class C:
    def __init__(s): s.css, s.pre, s.n = [], [], 0
    def at(s, x): pass
    def uid(s, p): s.n += 1; return p + str(s.n)
    def clip(s, *a, **k): return s.uid("c")
    video = clip
L = miradas.LUGARES["${mirada}"](C(), 8.0)
ve = []
L.imagen = lambda h: (lambda t0, t1, p: ve.append([t0, t1]))
L.vacia = lambda *a: None
L.nueva(0.0, 2.0, L.imagen({}))
L.rafaga([{}] * 6, 2.0, 5.0)
L.nueva(5.0, 8.0, L.imagen({}))
L.termina()
print(json.dumps([ve, 2.0, 5.0]))`)
    for (let t = a + 0.02; t < b; t += 0.1)
      assert.ok(
        ve.some(([de, hasta]: number[]) => de <= t && t < hasta + 0.07),
        `${mirada}: segundo ${t.toFixed(1)} sin imagen, ${JSON.stringify(ve)}`
      )
    assert.ok(
      ve.slice(1, 7).every(([de, hasta]: number[]) => hasta - de > 0.3),
      `${mirada}: ${JSON.stringify(ve)}`
    )
  }
})

test('al dejar atrás una página, su letra sigue sin pasar por debajo del subtítulo hasta que llega la siguiente', () => {
  const franjas = py(`
import miradas
fr = []
class C:
    n = 0
    css, pre = [], []
    def at(s, x): pass
    def uid(s, p): s.n += 1; return p + str(s.n)
    def clip(s, a, b, html, *r, **k):
        if 'id="fh' in html: fr.append([a, b])
        return s.uid("c")
    video = clip
L = miradas.LUGARES["luz"](C(), 8.0)
L.nueva(0.0, 2.0, lambda *a: None)
L.bajo_pagina(2.0, 5.0)
L.nueva(2.0, 5.0, lambda *a: None, tipo='hoja')
L.nueva(5.0, 8.0, lambda *a: None)
print(json.dumps(fr))`) as number[][]
  assert.equal(franjas.length, 2, JSON.stringify(franjas))
  assert.ok(franjas[1][0] === 5 && franjas[1][1] > 5.3, JSON.stringify(franjas))
})

test('el pie oscuro deja el subtítulo en 4,5:1 o más hasta sobre una foto blanca, en los dos formatos', () => {
  const peores = py(`
import re, miradas
class C:
    n = 0
    css, pre = [], []
    capas = []
    def at(s, x): pass
    def uid(s, p): s.n += 1; return p + str(s.n)
    def clip(s, a, b, html, *r, **k): s.capas.append(k.get("style", "")); return s.uid("c")
    video = clip
lin = lambda v: v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4
fuera = {}
for vertical in (True, False):
    miradas.VERTICAL = vertical
    for nombre in ("pantalla", "microfilm", "proyector"):
        c = C(); c.capas = []
        L = miradas.LUGARES[nombre](c, 8.0)
        c.capas.clear()
        L.acabado()
        pie = next(h for h in c.capas if "linear-gradient(180deg" in h)
        puntos = [(float(y) / 100, float(a)) for a, y in re.findall(r"rgba\\([\\d,]+,([\\d.]+)\\) ([\\d.]+)%", pie)]
        centro = float(L.sub_y("foto").rstrip("%")) / 100
        peor = 99
        for y in (centro - .018, centro, centro + .018):
            (y0, a0), (y1, a1) = next(z for z in zip(puntos, puntos[1:]) if z[0][0] <= y <= z[1][0])
            a = a0 + (a1 - a0) * (y - y0) / (y1 - y0)
            peor = min(peor, (.85 + .05) / (lin(1 - a) + .05))
        fuera[f"{nombre} {'vertical' if vertical else 'horizontal'}"] = round(peor, 2)
print(json.dumps(fuera))`) as Record<string, number>
  for (const [cual, c] of Object.entries(peores)) assert.ok(c >= 4.5, `${cual}: ${c}`)
})

test('los módulos del estilo se cargan sin NumPy, OpenCV ni Pillow: solo los pide lo que de verdad los usa', () => {
  const cargados = py(`
import builtins
de_verdad = builtins.__import__
def sin(nombre, *a, **k):
    if nombre.split('.')[0] in ('numpy', 'cv2', 'PIL', 'soundfile'): raise ImportError(nombre)
    return de_verdad(nombre, *a, **k)
builtins.__import__ = sin
import director, miradas, dibujos, cuidado, nuevo
print(json.dumps([m.__name__ for m in (director, miradas, dibujos, cuidado, nuevo)]))`)
  assert.equal(cargados.length, 5)
})

test('cada función del estilo importa el NumPy, el soundfile o el OpenCV que usa, en su cuerpo o arriba del archivo', () => {
  const faltan = py(`
import ast
from pathlib import Path
CUALES = {"np", "sf", "cv2"}
def trae(nodos):
    return {(a.asname or a.name).split(".")[0] for n in nodos if isinstance(n, (ast.Import, ast.ImportFrom)) for a in n.names}
def propios(nodo):
    # Lo de esta función, sin entrar en las que lleva dentro.
    for h in ast.iter_child_nodes(nodo):
        yield h
        if not isinstance(h, (ast.FunctionDef, ast.AsyncFunctionDef)):
            yield from propios(h)
def mira(nodo, hay, donde):
    dentro = list(propios(nodo))
    hay = hay | trae(dentro)
    for n in dentro:
        if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load) and n.id in CUALES - hay:
            faltan.append(f"{donde}:{n.lineno} {n.id}")
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)):
            mira(n, hay, donde)
faltan, vistos = [], 0
for f in sorted(Path(${JSON.stringify(DOC)}).glob("*/*.py")):
    mira(ast.parse(f.read_text(encoding="utf-8")), set(), f.name); vistos += 1
print(json.dumps([vistos, faltan]))`)
  assert.ok(faltan[0] > 15, `solo miró ${faltan[0]} archivos`)
  assert.deepEqual(faltan[1], [])
})

const conSonido = spawnSync(PYTHON, ['-I', '-c', 'import numpy, soundfile']).status === 0
test('las piezas que dibujan una onda la dibujan de verdad con un WAV corto', {
  skip: !conSonido && 'sin Python con numpy y soundfile (leen el WAV)'
}, () => {
  const alturas = py(`
import re, numpy as np, soundfile as sf
sf.write("onda.wav", (np.sin(np.arange(48000 * 4) / 20) * np.linspace(.05, .9, 48000 * 4)).astype("float32"), 48000)
from ev1_more import Comp, silence_cut, edit_timeline, bed_wave
def alturas(pinta):
    c = Comp(6.0)
    pinta(c)
    html = "".join(str(e) for e in c.els)
    return len({h for h in re.findall(r"height:([\\d.]+)px", html)})
print(json.dumps([
    alturas(lambda c: silence_cut(c, 0, 3, "onda.wav", (0, 4), [(1.0, 1.5)], [1.0], 5)),
    alturas(lambda c: edit_timeline(c, 0, 3, (0, 4), [(0, 2, "a.jpg"), (2, 4, "b.jpg")], [("hola", 0.2, 0.6)], [2.0], 5, wav="onda.wav")),
    alturas(lambda c: bed_wave(c, 0, 1, "onda.wav", 1.5, 5)),
]))`)
  // Una onda que crece tiene muchas alturas distintas; sin ella quedan las cuatro o cinco del marco.
  for (const [k, n] of alturas.entries()) assert.ok(n > 30, `pieza ${k}: ${n} alturas`)
})

const CROMO = process.env.HERMIT_CHROME
test('la página de una placa no empieza a medio renglón, y su marca baja lo mismo', {
  skip: !CROMO && 'sin Chromium (HERMIT_CHROME)'
}, () => {
  // El título empieza 273 px por encima de la marca, y la captura deja la marca a 253: lo partiría.
  const pagina = join(casa, 'pagina.html')
  writeFileSync(
    pagina,
    `<body style="margin:0;height:4000px;font:20px/24px sans-serif"><p style="position:absolute;margin:0;top:1000px;font-size:32px;line-height:40px">El título</p><p style="position:absolute;margin:0;top:1273px">dura 19 días</p>`
  )
  const pedido = { url: pathToFileURL(pagina).href, w: 432, h: 768, dsf: 1, wait: 100, marca: '19 días' }
  const fuera = join(casa, 'capturas')
  writeFileSync(
    join(casa, 'pedidos.json'),
    JSON.stringify([
      { ...pedido, name: 'antes' },
      { ...pedido, name: 'placa', renglon: true }
    ])
  )
  const r = spawnSync(process.execPath, [join(DOC, 'scripts', 'capture.mjs'), join(casa, 'pedidos.json'), fuera], {
    encoding: 'utf8',
    timeout: 60_000,
    env: { ...process.env, CHROME: CROMO, HERMIT_SKILLS: join(DOC, '..') }
  })
  assert.equal(r.status, 0, r.stderr)
  const y = (n: string) => JSON.parse(readFileSync(join(fuera, `${n}.marcas.json`), 'utf8'))[0][1]
  assert.ok(y('antes') < 262, `sin placa, donde siempre: ${y('antes')}`)
  assert.ok(y('placa') >= 280, `en su placa, el título entero: ${y('placa')}`)
})

test('lo resaltado sale entero en su placa aunque caiga al pie de una página corta', {
  skip: !CROMO && 'sin Chromium (HERMIT_CHROME)'
}, () => {
  // La página acaba justo debajo de la frase, que va en dos renglones: no se puede bajar para subirla, y el renglón que
  // parte el borde de arriba la empujaba fuera por abajo.
  const pagina = join(casa, 'corta.html')
  const renglon = (y: number, texto: string) =>
    `<p style="position:absolute;margin:0;left:20px;top:${y}px;width:250px">${texto}</p>`
  writeFileSync(
    pagina,
    `<body style="margin:0;height:1000px;font:27px/36px sans-serif">${renglon(400, 'Un renglón que se queda a medias arriba')}${renglon(890, 'Hoy canta un tercio menos')}`
  )
  const pedido = { url: pathToFileURL(pagina).href, w: 432, h: 540, dsf: 1, wait: 100, marca: 'un tercio menos' }
  const fuera = join(casa, 'cortas')
  const lista = join(casa, 'cortos.json')
  writeFileSync(lista, JSON.stringify([{ ...pedido, name: 'placa', renglon: true }]))
  const r = spawnSync(process.execPath, [join(DOC, 'scripts', 'capture.mjs'), lista, fuera], {
    encoding: 'utf8',
    timeout: 60_000,
    env: { ...process.env, CHROME: CROMO, HERMIT_SKILLS: join(DOC, '..') }
  })
  assert.equal(r.status, 0, r.stderr)
  const marcas: number[][] = JSON.parse(readFileSync(join(fuera, 'placa.marcas.json'), 'utf8'))
  assert.equal(marcas.length, 2, 'la frase va en dos renglones')
  for (const [, y, , alto] of marcas)
    assert.ok(y >= 8 && y + alto <= 540 * 0.92, `cortada: de ${y} a ${y + alto} de 540`)
})

test('dos subtítulos nunca se ven a la vez, tampoco cuando la palabra roja alarga su momento', () => {
  // «encontré» se dice al final: la palabra roja se queda 0,9 s y el momento siguiente empieza cuando ya se dice «Los».
  const lineas = py(`${dichas}
import director, miradas
from types import SimpleNamespace as S
m = {"aspecto": "luz", "material": {"plano": {"archivo": "plano.jpg"}}, "momentos": [
  {"palabra": "Yo", "ve": "cara", "mega": "encontré"}, {"palabra": "Los", "ve": "plano"}]}
p = director.plan(m, dichas("Yo busqué todo el año y encontré uno. Los rieles seguían debajo de la torre.", 0.3))
a, b = p["momentos"]
assert a["t1"] > b["palabras"][0][1], "el caso ya no alarga el momento"
puestas = []
miradas.subtitulo_mirada = lambda c, ps, fin, y, **k: puestas.append([ps[0][1], fin, " ".join(w for w, _ in ps)]) or str(len(puestas))
e = S(c=None, cortes=[], tramos=[])
director.subtitulos_mirada(e, S(sub_y=lambda s: "50%"), p["momentos"], None, {0: {"encontre"}})
print(json.dumps(puestas))`)
  assert.ok(lineas.length >= 3, JSON.stringify(lineas))
  for (const [k, l] of lineas.slice(1).entries())
    assert.ok(l[0] >= lineas[k][1] - 1e-6, `«${lineas[k][2]}» acaba en ${lineas[k][1]} y «${l[2]}» entra en ${l[0]}`)
})

// ---------- La portada sin IA ----------

test('la portada dice el título del video sobre la grabación limpia, y en horizontal quien habla queda a la derecha', {
  skip: !CROMO && 'sin Chromium (HERMIT_CHROME)'
}, () => {
  const proyecto = join(casa, 'con-portada')
  mkdirSync(join(proyecto, 'public', 'assets', 'media'), { recursive: true })
  // La «grabación»: una columna blanca en medio, donde estaría la cabeza, sobre gris.
  const camara = join(proyecto, 'public', 'assets', 'media', 'cam_raw.mp4')
  const filtro = 'color=gray:s=1280x720:d=2:r=10,drawbox=x=600:y=0:w=80:h=720:color=white:t=fill'
  spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', filtro, '-pix_fmt', 'yuv420p', camara])
  process.env.CHROME ??= CROMO
  const r = py(
    `
import portada_propia as propia, miradas
from pathlib import Path
from PIL import Image
raiz = Path.cwd()
m = {"titulo": "El lago que canta", "aspecto": "luz", "momentos": [{"ve": "cara", "mega": "oírlo", "t0": 0.2, "t1": 1.4}]}
bien = propia.hacer(raiz, m, {**m, "fin": 2.0}, miradas.DE["luz"], False)
fila = Image.open("portada.png").convert("L").crop((700, 700, 1280, 701)).tobytes()
blancas = [700 + k for k, v in enumerate(fila) if v > 215]
print(json.dumps([bien, json.loads((raiz / "portada.json").read_text(encoding="utf-8")), sum(blancas) / max(1, len(blancas))]))`,
    false,
    proyecto
  )
  assert.equal(r[0], true)
  assert.equal(r[1].titulo, 'El lago que canta')
  assert.equal(r[1].resaltar, 'canta')
  // El título ocupa la mitad izquierda (hasta el píxel 640): la cabeza queda fuera de ella.
  assert.ok(r[2] > 860 && r[2] < 1000, `la cabeza cae en ${r[2]}`)
  // En vertical el título no le cae en la cara: con su recorte, ella empieza debajo de él; sin recorte, el título va abajo.
  const v = py(
    `
import portada_propia as propia, miradas, subprocess
from pathlib import Path
from PIL import Image
raiz = Path.cwd()
medios = raiz / "public" / "assets" / "media"
# Quien habla: una figura verde que empieza a un octavo del alto, con lo demás transparente.
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=black@0:s=540x960:d=1:r=10,format=yuva420p,drawbox=x=170:y=120:w=200:h=840:color=lime@1:t=fill:replace=1",
                "-c:v", "libvpx-vp9", "-auto-alt-ref", "0", str(medios / "recorte-x.webm")], check=True)
x = {"ve": "cara", "mega": "oírlo", "t0": 0.2, "t1": 1.4}
m = {"titulo": "El lago que canta", "aspecto": "luz", "momentos": [x]}
fuera = []
for suyo in ({"recorte_archivo": "assets/media/recorte-x.webm"}, {}):
    bien = propia.hacer(raiz, m, {"fin": 2.0, "momentos": [{**x, **suyo}]}, miradas.DE["luz"], True)
    im = Image.open("portada.png").convert("RGB")
    verdes = [y for y in range(0, 1920, 4) if (c := im.getpixel((560, y)))[1] > 60 and c[1] > 2 * max(c[0], c[2])]
    fuera.append([bien, im.size, json.loads((raiz / "portada.json").read_text(encoding="utf-8"))["posicion"], min(verdes, default=None)])
print(json.dumps(fuera))`,
    false,
    proyecto
  )
  assert.deepEqual(v[1], [true, [1080, 1920], 1, null])
  assert.deepEqual(v[0].slice(0, 3), [true, [1080, 1920], 0])
  // El título más alto que cabe acaba en el píxel 877 (portada_html.mjs).
  assert.ok(v[0][3] > 877 && v[0][3] < 960, `la cabeza empieza en ${v[0][3]}`)
  assert.match(leer('scripts', 'hacer.py'), /portada_propia\.hacer\(/)
})
