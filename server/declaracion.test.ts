import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { huellaDeCapa, PIEZAS_DECLARADAS, TIPOS_CAPA } from '../shared/recortes.ts'
import { pythonDelSistema } from './medios.ts'
import { leerDeclaracion } from './recortes.ts'

/*
 * El contrato de las capas de `src/edicion.json` (Spec 15.O, issue 171): los tipos que entiende el Editor, la tabla de
 * nombres de pieza de los 13 estilos, el ayudante que las escribe (`skills/video-base/scripts/declaracion.py`), el
 * `Comp` del motor que lo usa y `leerDeclaracion`, que hace de cada capa una fila de solo lectura.
 */

const RAIZ = join(import.meta.dirname, '..')
const BASE = join(RAIZ, 'skills', 'video-base', 'scripts')
const python = pythonDelSistema()

function py(programa: string, ...args: string[]) {
  const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', programa, BASE, ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

/** Un proyecto con su `src/edicion.json` y, si se piden, sus audios en `public/`. */
function proyecto(doc: unknown, audios: string[] = []): string {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-contrato-'))
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify(doc))
  for (const a of audios) {
    mkdirSync(dirname(join(dir, 'public', a)), { recursive: true })
    writeFileSync(join(dir, 'public', a), 'wav')
  }
  return dir
}

test('el ayudante escribe cada tipo de capa en la forma del contrato, de una vez', () => {
  const r = py(`
import json, os, shutil, sys, tempfile
sys.path.insert(0, sys.argv[1])
import declaracion as d
tmp = tempfile.mkdtemp()
os.chdir(tmp)
os.makedirs("src")
capas = [
    d.texto("c1", 0, 45, "<b>Hola</b>", pieza="titular", z=10, cls="x-layer"),
    d.tarjeta("c2", 45, 90, "<div>Caso <i>4</i></div>", z=1, cls="x-layer"),
    d.subtitulo("c3", 15, 60, '<span class="w">DOS</span>', pieza="subtitulos", z=85, style="bottom:9px"),
    d.material("c4", 0, 90, html='<div><img src="fotos/a.jpg"></div>', cls="x-layer"),
    d.adorno("c5", 0, 15, "<div></div>", pieza="flash", z=95),
]
videos = [d.material("v6", 30, 96, src="clips/a.mp4", desde=15, velocidad=0.6, filtro="sepia(0.4)", cls="x-layer"),
          d.material("v7", 96, 180, src="clips/b.mp4", pieza="fondo")]
subs = [d.subtitulo_medido("sub-1", [("Hola", 0.5, 1.2), (" ", 1.2, 1.3), ("mundo", 1.3, 2.5)])]
doc = {"fps": 30, "clips": capas, "videos": videos, "subtitulos": subs}
d.escribir("src/edicion.json", doc)
antes = open("src/edicion.json", "rb").read()
# Un fallo a medias (algo que no es JSON): el archivo de antes queda entero y el temporal no.
try:
    d.escribir("src/edicion.json", {"clips": [object()]})
    fallo = False
except TypeError:
    fallo = True
malos = []
for malo in (lambda: d.texto("x", 0, 1, "", pieza="material"), lambda: d.capa("x", 0, 1, "", pieza="inventada"),
             lambda: d.material("x", 0, 1), lambda: d.subtitulo_medido("x", [(" ", 0, 1)])):
    try:
        malo()
        malos.append(False)
    except ValueError:
        malos.append(True)
salida = {"doc": json.loads(antes.decode("utf-8")), "igual": open("src/edicion.json", "rb").read() == antes,
          "fallo": fallo, "src": sorted(os.listdir("src")), "malos": malos, "tipos": list(d.TIPOS)}
os.chdir(tempfile.gettempdir())
shutil.rmtree(tmp)
print(json.dumps(salida))
`)
  assert.deepEqual(r.tipos, [...TIPOS_CAPA])
  assert.deepEqual(r.doc, {
    fps: 30,
    clips: [
      { id: 'c1', f0: 0, f1: 45, z: 10, cls: 'x-layer', style: '', html: '<b>Hola</b>', pieza: 'titular' },
      { id: 'c2', f0: 45, f1: 90, z: 1, cls: 'x-layer', style: '', html: '<div>Caso <i>4</i></div>', pieza: 'tarjeta' },
      // El plural viejo se escribe en singular.
      {
        id: 'c3',
        f0: 15,
        f1: 60,
        z: 85,
        cls: '',
        style: 'bottom:9px',
        html: '<span class="w">DOS</span>',
        pieza: 'subtitulo'
      },
      {
        id: 'c4',
        f0: 0,
        f1: 90,
        z: 1,
        cls: 'x-layer',
        style: '',
        html: '<div><img src="fotos/a.jpg"></div>',
        pieza: 'material'
      },
      { id: 'c5', f0: 0, f1: 15, z: 95, cls: '', style: '', html: '<div></div>', pieza: 'flash' }
    ],
    videos: [
      {
        id: 'v6',
        f0: 30,
        f1: 96,
        z: 1,
        cls: 'x-layer',
        style: '',
        src: 'clips/a.mp4',
        desde: 15,
        velocidad: 0.6,
        filtro: 'sepia(0.4)',
        pieza: 'material'
      },
      {
        id: 'v7',
        f0: 96,
        f1: 180,
        z: 1,
        cls: '',
        style: '',
        src: 'clips/b.mp4',
        desde: 0,
        velocidad: null,
        filtro: null,
        pieza: 'fondo'
      }
    ],
    subtitulos: [
      {
        id: 'sub-1',
        inicio: 0.5,
        fin: 2.5,
        texto: 'Hola mundo',
        palabras: [
          { t: 'Hola', s: 0.5, e: 1.2 },
          { t: 'mundo', s: 1.3, e: 2.5 }
        ]
      }
    ]
  })
  assert.equal(r.fallo, true, 'escribir algo que no es JSON falla')
  assert.equal(r.igual, true, 'el archivo de antes queda entero')
  assert.deepEqual(r.src, ['edicion.json'], 'sin el temporal')
  // Un tipo que no es el de su pieza, una pieza fuera de la tabla, un material sin imagen ni clip, una línea vacía.
  assert.deepEqual(r.malos, [true, true, true, true])
})

test('la tabla de nombres es una sola: la del documento, la del ayudante y la del servidor', () => {
  const r = py(`
import json, sys
sys.path.insert(0, sys.argv[1])
import declaracion as d
print(json.dumps(d.PIEZAS))
`)
  assert.deepEqual(r, PIEZAS_DECLARADAS)
  // La tabla del documento: cada fila de «Los nombres de cada pieza» lleva sus nombres y su tipo entre comillas.
  const doc = readFileSync(join(RAIZ, 'docs', 'agents', 'editor-declaracion.md'), 'utf8')
  const seccion = doc.split('### Los nombres de cada pieza')[1]?.split(/\n#{2,3} /)[0] ?? ''
  const tabla: Record<string, string> = {}
  for (const fila of seccion.split('\n').filter((l) => l.startsWith('| `'))) {
    const [nombres, tipo] = fila.split('|').slice(1, 3)
    for (const n of nombres.match(/`[^`]+`/g) ?? []) tabla[n.slice(1, -1)] = tipo.trim().slice(1, -1)
  }
  assert.deepEqual(tabla, PIEZAS_DECLARADAS)
  for (const tipo of Object.values(PIEZAS_DECLARADAS)) assert.ok(TIPOS_CAPA.includes(tipo), tipo)
})

test('el Comp del motor escribe sus capas por el ayudante: nombres del contrato, y falla con uno que no lo es', () => {
  const r = py(`
import json, os, shutil, sys, tempfile
sys.path.insert(0, sys.argv[1])
from comp import Comp
tmp = tempfile.mkdtemp()
os.chdir(tmp)
os.makedirs("src")
open("t.css", "w").write("")
c = Comp(4, 1080, 1920, cid="x")
c.clip(0, 1, "<b>a</b>", 1, pieza="subtitulos")
c.clip(1, 2, "<b>b</b>", 1, pieza="textos")
c.clip(2, 3, "<b>c</b>", 1, pieza="puesto")
c.video(0, 4, "clips/a.mp4", 0, 1, pieza="fondo")
try:
    c.clip(0, 1, "<b>x</b>", 1, pieza="inventada")
    fallo = False
except ValueError:
    fallo = True
c.write("src/edicion.json", tokens="t.css")
doc = json.load(open("src/edicion.json", encoding="utf-8"))
os.chdir(tempfile.gettempdir())
shutil.rmtree(tmp)
print(json.dumps({"piezas": [x["pieza"] for x in doc["clips"] + doc["videos"]], "fallo": fallo}))
`)
  assert.deepEqual(r.piezas, ['subtitulo', 'texto', 'puesto', 'fondo'])
  assert.equal(r.fallo, true)
})

/** Una declaración del motor escrita con el `Comp` de la base, en la carpeta `dir`, como la de sus cinco estilos. */
function declaracionDelMotor(dir: string) {
  py(
    `
import os, sys
sys.path.insert(0, sys.argv[1])
from comp import Comp
os.chdir(sys.argv[2])
os.makedirs("src", exist_ok=True)
open("tokens.css", "w").write(":root{}")
c = Comp(10, 1080, 1920, cid="cri")
c.escena("Tarjeta 1", 0, 3)
c.escena("Escena 2", 3, 10)
c.clip(0, 3, '<div class="cri-card"><div class="cri-quote">EXPEDIENTE &amp; CASO 4</div></div>', 1, pieza="tarjeta")
c.clip(3, 6, '<div class="pub-fill"><img id="img1" src="material/foto-1.jpg"></div>', 1, pieza="material")
c.video(6, 10, "material/clip-2.mp4", 1.5, 1, pieza="material")
c.clip(3, 10, '<div class="pol-titular">ÚLTIMA HORA</div>', 20, pieza="titular")
c.clip(3, 4, '<div class="top-flash"></div>', 95, pieza="flash")
c.clip(0, 10, '<div class="pub-marca">ACME</div>', 8, pieza="marca")
c.clip(8, 10, '<div class="pub-pill"><span><i class="pub-brillo"></i>COMPRA YA</span></div>', 10, pieza="cta")
c.clip(0.5, 1.5, '<div class="k"><span class="w" id="w1">HOLA</span> <span class="w" id="w2">MUNDO</span></div>', 85,
       pieza="subtitulo")
c.clip(1.5, 2.5, '<div class="k"><span class="w">OTRA</span></div>', 85, pieza="subtitulos")
c.clip(0, 10, '<div class="vineta"></div>', 5, pieza="vignette")
c.write("src/edicion.json", tokens="tokens.css", title="Motor",
        sonido={"voz": {"src": "sonido/voz.wav", "desde": 0, "hasta": 300, "volumen": 1}})
print("{}")
`,
    dir
  )
}

test('una declaración del motor: cada capa con contenido es una fila de solo lectura, con su texto y su tiempo', () => {
  const dir = proyecto({}, ['sonido/voz.wav'])
  try {
    declaracionDelMotor(dir)
    const d = leerDeclaracion(dir, 'video-01')
    assert.ok(d)
    const filas = d.textos.map((t) => [t.id, t.capa ?? 'texto', t.texto, t.desde, t.hasta, t.ref])
    assert.deepEqual(filas, [
      ['c1', 'tarjeta', 'EXPEDIENTE & CASO 4', 0, 3, true],
      // El material muestra el nombre de su archivo: la imagen de su <img>, el clip de su `src`.
      ['c2', 'material', 'foto-1.jpg', 3, 6, true],
      ['c4', 'texto', 'ÚLTIMA HORA', 3, 10, true],
      // El destello y la viñeta (adornos) no son filas: no tienen nada que mostrar ni que cambiar.
      ['c6', 'texto', 'ACME', 0, 10, true],
      ['c7', 'texto', 'COMPRA YA', 8, 10, true],
      ['v3', 'material', 'clip-2.mp4', 6, 10, true]
    ])
    // Los subtítulos de la composición son filas de subtítulo, el plural viejo también.
    assert.deepEqual(
      d.subtitulos.map((s) => [s.id, s.texto, s.inicio, s.fin, s.ref]),
      [
        ['c8', 'HOLA MUNDO', 0.5, 1.5, true],
        ['c9', 'OTRA', 1.5, 2.5, true]
      ]
    )
    assert.deepEqual(d.escenas, [
      { nombre: 'Tarjeta 1', desde: 0, hasta: 3 },
      { nombre: 'Escena 2', desde: 3, hasta: 10 }
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('los nombres viejos se siguen leyendo: «textos» y «subtitulos» de proyectos ya hechos', () => {
  const dir = proyecto({
    fps: 30,
    duracion: 300,
    clips: [
      { id: 'c1', f0: 0, f1: 60, pieza: 'textos', html: '<div>Oferta <b>2x1</b></div>' },
      { id: 'c2', f0: 30, f1: 90, pieza: 'subtitulos', html: '<span class="w">hola</span> <span>a todos</span>' },
      { id: 'c3', f0: 0, f1: 300, pieza: 'fondo', html: '<div style="background:#000"></div>' },
      { id: 'c4', f0: 0, f1: 30, pieza: 'nadie-lo-conoce', html: '<div>no sale</div>' }
    ],
    videos: [{ id: 'v1', f0: 0, f1: 300, src: 'fondo/clip.mp4', desde: 0, pieza: 'fondo' }]
  })
  try {
    const d = leerDeclaracion(dir)
    assert.ok(d)
    // El fondo de color (material sin archivo) y la pieza fuera de la tabla no son filas.
    assert.deepEqual(
      d.textos.map((t) => [t.id, t.capa ?? 'texto', t.texto]),
      [
        ['c1', 'texto', 'Oferta 2x1'],
        ['v1', 'material', 'clip.mp4']
      ]
    )
    assert.deepEqual(
      d.subtitulos.map((s) => [s.id, s.texto, s.inicio, s.fin]),
      [['c2', 'hola a todos', 1, 3]]
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('con subtítulos medidos (`subtitulos[]`), las capas de subtítulo no se suman: saldrían dobles', () => {
  const dir = proyecto({
    fps: 30,
    duracion: 90,
    clips: [{ id: 'c1', f0: 0, f1: 30, pieza: 'subtitulo', html: '<span>hola</span>' }],
    subtitulos: [{ id: 'sub-1', texto: 'hola', inicio: 0, fin: 1, palabras: [{ t: 'hola', s: 0, e: 1 }] }]
  })
  try {
    assert.deepEqual(
      leerDeclaracion(dir)?.subtitulos.map((s) => s.id),
      ['sub-1']
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// Lo que `leerDeclaracion` devolvía antes de la 15.O para la declaración del explicativo y la del stickman, tal cual.
const VIEJOS: [unknown, string][] = [
  [
    {
      titulo: 'Explicativo',
      fps: 30,
      ancho: 1080,
      alto: 1920,
      duracion: 300,
      escenas: [
        { nombre: 'b01', f0: 0, f1: 150 },
        { nombre: 'b02', f0: 150, f1: 300 }
      ],
      subtitulos: [
        {
          id: 'sub-1',
          texto: 'Paso uno',
          inicio: 0.5,
          fin: 1.5,
          palabras: [
            { t: 'Paso', s: 0.5, e: 1, clave: true },
            { t: 'uno', s: 1, e: 1.5 }
          ]
        }
      ],
      clips: [{ id: 'txt-1', f0: 30, f1: 90, pieza: 'textos', html: '<div class="t">Paso <b>1</b></div>' }],
      estiloSubtitulos: { posicionY: 0.6, tamano: 64, cajaColor: '#2f80ed' },
      sonido: {
        voz: { src: 'sonido/voz.wav', desde: 0, hasta: 300, volumen: 1 },
        musica: { src: 'sonido/musica.wav', desde: 0, hasta: 300, volumen: 0.08 }
      }
    },
    '{"audios":[{"id":"dec-voz","nombre":"Voz","src":"public/sonido/voz.wav","inicio":0,"fin":10,"en":0,"volumen":1,"silencio":false,"fadeIn":0,"fadeOut":0,"carril":0,"origenClip":"video-01"},{"id":"dec-musica","nombre":"Música","src":"public/sonido/musica.wav","inicio":0,"fin":10,"en":0,"volumen":0.08,"silencio":false,"fadeIn":0,"fadeOut":0,"carril":1}],"textos":[{"id":"txt-1","texto":"Paso 1","desde":1,"hasta":3,"plantilla":"titulo","animacion":"pop","x":0.5,"y":0.22,"escala":1,"color":"#ffffff","ref":true}],"subtitulos":[{"id":"sub-1","inicio":0.5,"fin":1.5,"texto":"Paso uno","palabras":[{"t":"Paso","s":0.5,"e":1,"clave":true},{"t":"uno","s":1,"e":1.5}],"ref":true}],"escenas":[{"nombre":"b01","desde":0,"hasta":5},{"nombre":"b02","desde":5,"hasta":10}],"estiloSubtitulos":{"tamano":64,"cajaColor":"#2f80ed","posicionY":0.6}}'
  ],
  [
    {
      titulo: 'Stickman',
      fps: 30,
      ancho: 1080,
      alto: 1920,
      duracion: 240,
      escenas: [{ nombre: 'Plano 1', f0: 0, f1: 240 }],
      subtitulos: [{ id: 'sub-1', texto: 'Hola', inicio: 0, fin: 1, palabras: [{ t: 'Hola', s: 0, e: 1 }] }],
      clips: [],
      estiloSubtitulos: { posicionY: 0.7, tamano: 74 },
      sonido: { voz: { src: 'sonido/voz.wav', desde: 0, hasta: 240 } }
    },
    '{"audios":[{"id":"dec-voz","nombre":"Voz","src":"public/sonido/voz.wav","inicio":0,"fin":8,"en":0,"volumen":1,"silencio":false,"fadeIn":0,"fadeOut":0,"carril":0,"origenClip":"video-01"}],"textos":[],"subtitulos":[{"id":"sub-1","inicio":0,"fin":1,"texto":"Hola","palabras":[{"t":"Hola","s":0,"e":1}],"ref":true}],"escenas":[{"nombre":"Plano 1","desde":0,"hasta":8}],"estiloSubtitulos":{"tamano":74,"posicionY":0.7}}'
  ]
]

test('un proyecto viejo sin capas nuevas se abre exactamente como antes', () => {
  for (const [doc, antes] of VIEJOS) {
    const dir = proyecto(doc, ['sonido/voz.wav', 'sonido/musica.wav'])
    try {
      assert.equal(JSON.stringify(leerDeclaracion(dir, 'video-01')), antes)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

// Spec 15.P (issue 173): un estilo cuyo render lee las capas cambiadas (`public/edicion.json` → `capas`) lo dice en cada
// capa que se puede editar (`editable: true`). Sin esa marca, la fila sigue siendo de solo lectura (X6).

test('el Comp de un estilo que lee las capas marca editables solo las de texto, tarjeta y subtítulo', () => {
  const r = py(`
import json, os, shutil, sys, tempfile
sys.path.insert(0, sys.argv[1])
from comp import Comp
import declaracion as d
tmp = tempfile.mkdtemp()
os.chdir(tmp)
os.makedirs("src")
open("t.css", "w").write("")
docs = {}
for editables in (False, True):
    c = Comp(4, 1080, 1920, cid="x", editables=editables)
    c.clip(0, 1, "<b>a</b>", 1, pieza="textos")
    c.clip(1, 2, "<b>b</b>", 1, pieza="tarjeta")
    c.clip(1, 2, "<b>c</b>", 1, pieza="subtitulo")
    c.clip(0, 4, '<img src="a.jpg">', 1, pieza="material")
    c.clip(0, 1, "<i></i>", 1, pieza="flash")
    c.video(0, 4, "clips/a.mp4", 0, 1)
    c.write("src/edicion.json", tokens="t.css")
    doc = json.load(open("src/edicion.json", encoding="utf-8"))
    docs[str(editables)] = [x.get("editable") for x in doc["clips"] + doc["videos"]]
os.chdir(tempfile.gettempdir())
shutil.rmtree(tmp)
print(json.dumps({"docs": docs, "editables": list(d.EDITABLES),
                  "ayudante": d.texto("c1", 0, 1, "<b>x</b>", editable=True).get("editable")}))
`)
  // Sin la marca, la capa sale como antes, sin la clave.
  assert.deepEqual(r.docs.False, [null, null, null, null, null, null])
  assert.deepEqual(r.docs.True, [true, true, true, null, null, null])
  assert.deepEqual(r.editables, ['texto', 'tarjeta', 'subtitulo'])
  assert.equal(r.ayudante, true)
})

/** Las capas de una declaración editable (y una que no lo es). */
const EDITABLES = [
  { id: 'c1', f0: 0, f1: 30, pieza: 'tarjeta', editable: true, html: '<div>CASO 4</div><i></i><div>HOY</div>' },
  { id: 'c2', f0: 30, f1: 60, pieza: 'texto', editable: true, html: '<div class="t">ÚLTIMA HORA</div>' },
  { id: 'c3', f0: 0, f1: 90, pieza: 'marca', html: '<div>ACME</div>' },
  { id: 'c4', f0: 0, f1: 90, pieza: 'material', editable: true, html: '<img src="a.jpg">' },
  {
    id: 'c5',
    f0: 6,
    f1: 27,
    pieza: 'subtitulo',
    editable: true,
    html: '<span class="w">HOLA</span> <span class="w">YA</span>'
  }
]

/** Lo cambiado de la capa `id` de `EDITABLES`, con la huella de su versión del estilo. */
const con = (id: string, cambio: Record<string, unknown>) => {
  const c = EDITABLES.find((x) => x.id === id)
  assert.ok(c)
  return { ...cambio, huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1) }
}

/** Una declaración con capas editables (y una que no lo es), y lo cambiado en `public/edicion.json`. */
function proyectoEditable(capas?: unknown): string {
  const dir = proyecto({ fps: 30, duracion: 90, clips: EDITABLES })
  if (capas !== undefined) {
    mkdirSync(join(dir, 'public'), { recursive: true })
    writeFileSync(join(dir, 'public', 'edicion.json'), JSON.stringify({ capas }))
  }
  return dir
}

test('una capa editable sale editable, con la versión del estilo; la marca y el material no', () => {
  const dir = proyectoEditable()
  try {
    const d = leerDeclaracion(dir)
    assert.ok(d)
    assert.deepEqual(
      d.textos.map((t) => [t.id, t.texto, t.editable ?? false, t.textos, t.estilo]),
      [
        [
          'c1',
          'CASO 4 HOY',
          true,
          ['CASO 4', 'HOY'],
          { texto: 'CASO 4 HOY', desde: 0, hasta: 1, textos: ['CASO 4', 'HOY'] }
        ],
        ['c2', 'ÚLTIMA HORA', true, undefined, { texto: 'ÚLTIMA HORA', desde: 1, hasta: 2 }],
        ['c3', 'ACME', false, undefined, undefined],
        ['c4', 'a.jpg', false, undefined, undefined]
      ]
    )
    assert.deepEqual(
      d.subtitulos.map((s) => [s.id, s.texto, s.editable, s.estilo]),
      [['c5', 'HOLA YA', true, { texto: 'HOLA YA', inicio: 0.2, fin: 0.9 }]]
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('lo cambiado en `capas` se ve en las filas; lo desconocido, lo mal formado y lo no editable se ignora', () => {
  const dir = proyectoEditable({
    c1: con('c1', { textos: ['CASO 5', 7] }),
    c2: con('c2', { texto: 'OTRA HORA', f0: 36, f1: 66 }),
    c3: con('c3', { texto: 'NO EDITABLE' }),
    c4: con('c4', { texto: 'TAMPOCO' }),
    c5: con('c5', { texto: 'HOLA YA MISMO', f0: 9, f1: 3 }),
    nadie: con('c2', { texto: 'X' }),
    c9: 'nada'
  })
  try {
    const d = leerDeclaracion(dir)
    assert.ok(d)
    assert.deepEqual(
      d.textos.map((t) => [t.id, t.texto, t.desde, t.hasta, t.textos]),
      [
        ['c1', 'CASO 5 HOY', 0, 1, ['CASO 5', 'HOY']],
        ['c2', 'OTRA HORA', 1.2, 2.2, undefined],
        ['c3', 'ACME', 0, 3, undefined],
        ['c4', 'a.jpg', 0, 3, undefined]
      ]
    )
    // El tramo al revés no se aplica: la línea queda en el suyo, con su texto nuevo.
    assert.deepEqual(
      d.subtitulos.map((s) => [s.id, s.texto, s.inicio, s.fin]),
      [['c5', 'HOLA YA MISMO', 0.2, 0.9]]
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('una declaración de Publicidad de antes (sin `editable`) se abre igual aunque haya `capas` en la edición', () => {
  const doc = {
    fps: 30,
    duracion: 90,
    clips: [
      {
        id: 'c1',
        f0: 0,
        f1: 30,
        pieza: 'textos',
        html: '<div class="pub-tit">HOLA</div><div class="pub-sub">YA</div>'
      },
      { id: 'c2', f0: 6, f1: 27, pieza: 'subtitulo', html: '<span class="w">HOLA</span>' }
    ]
  }
  const sin = proyecto(doc)
  const con = proyecto(doc)
  try {
    mkdirSync(join(con, 'public'), { recursive: true })
    writeFileSync(join(con, 'public', 'edicion.json'), JSON.stringify({ capas: { c1: { texto: 'X' }, c2: { f0: 0 } } }))
    const antes = JSON.stringify(leerDeclaracion(sin))
    assert.equal(
      antes,
      '{"audios":[],"textos":[{"id":"c1","texto":"HOLA YA","desde":0,"hasta":1,"plantilla":"titulo","animacion":"pop","x":0.5,"y":0.22,"escala":1,"color":"#ffffff","ref":true}],"subtitulos":[{"id":"c2","inicio":0.2,"fin":0.9,"texto":"HOLA","ref":true}],"escenas":[]}'
    )
    assert.equal(JSON.stringify(leerDeclaracion(con)), antes)
  } finally {
    rmSync(sin, { recursive: true, force: true })
    rmSync(con, { recursive: true, force: true })
  }
})

test('un hueco con `nombre` se enseña con él, limpio; sin uno que valga, con el de su archivo', () => {
  const SRC = 'tuyo/medio-0123456789abcdef.jpg'
  const casos: [unknown, string][] = [
    ['La playa.jpg', 'La playa.jpg'],
    ['/home/ana/fotos/playa.jpg', 'playa.jpg'],
    ['C:\\Users\\Ana\\playa.jpg', 'playa.jpg'],
    ['otra/playa.jpg', 'playa.jpg'],
    ['una\nfoto\u0000\u202e.jpg', 'una foto .jpg'],
    ['x'.repeat(5000), 'x'.repeat(120)],
    ...[undefined, '', '  ', '/', 7, null, ['a.jpg'], { a: 1 }].map((n): [unknown, string] => [n, '8d8bfff715.jpg'])
  ]
  const id = (i: number) => `aaaaaaaa-${String(i).padStart(6, '0')}`
  const dir = proyecto({
    fps: 30,
    huecos: Object.fromEntries(casos.map(([nombre], i) => [id(i), { tipo: 'foto', ref: 'r', fuente: 'e1-1', nombre }])),
    clips: casos.map((_, i) => ({
      ...{ id: `c${i}`, f0: i * 30, f1: i * 30 + 30, pieza: 'material', hueco: id(i) },
      html: '<img src="media/8d8bfff715.jpg">'
    }))
  })
  try {
    // El nombre no decide nada: de tres que se llaman igual cambia solo el del id.
    mkdirSync(join(dir, 'public'), { recursive: true })
    const suyo = { src: SRC, tipo: 'foto', nombre: 'yo.jpg' }
    writeFileSync(join(dir, 'public', 'edicion.json'), JSON.stringify({ material: { [id(2)]: suyo } }))
    const filas = leerDeclaracion(dir)?.textos ?? []
    assert.deepEqual(
      filas.map((t) => t.texto),
      casos.map(([, dice]) => dice)
    )
    assert.deepEqual(
      filas.filter((t) => t.material).map((t) => [t.id, t.material?.nombre]),
      [['c2', 'yo.jpg']]
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
