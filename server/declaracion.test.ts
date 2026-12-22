import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { PIEZAS_DECLARADAS, TIPOS_CAPA } from '../shared/recortes.ts'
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
