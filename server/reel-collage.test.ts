import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { conCapas, huellaDeCapa, piezasDeTexto } from '../skills/reel-collage/plantilla/src/edicion.ts'
import { rutaPython } from './medios.ts'

/*
 * La comedia en collage (issue 726): lo que `--revisa` no deja pasar, que cada acción y cada estructura se compongan en los
 * dos formatos, que lo escrito en pantalla se cambie desde el Editor, y que nada del usuario esté en el repo. Los dos
 * proyectos de `collage/` son inventados. No se imprime papel ni se dibuja video: de cada pieza solo se calcula su tamaño.
 */

const RAIZ = join(import.meta.dirname, '..')
const SKILL = join(RAIZ, 'skills', 'reel-collage')
const PRUEBAS = join(import.meta.dirname, 'collage')
const FORMATOS = { vertical: [1080, 1920], horizontal: [1920, 1080] } as const
type Formato = keyof typeof FORMATOS
type Escena = Record<string, unknown> & { palabra: string; accion: string }
type Datos = Record<string, unknown> & {
  escenas: Escena[]
  elenco: Record<string, string>
  aspecto: Record<string, string>
}
type Capa = {
  id: string
  f0: number
  f1: number
  z: number
  html: string
  style: string
  pieza: string
  editable?: boolean
}
type Edicion = { ancho: number; alto: number; duracion: number; js: string; css: string; clips: Capa[] }

const hayPython =
  spawnSync(rutaPython(), ['-I', '-c', 'import numpy, PIL']).status === 0 ? false : 'sin Python con numpy y Pillow'
const lista = (carpeta: string) => readdirSync(join(SKILL, 'assets', carpeta)).map((f) => f.replace('.webp', ''))

/** Un proyecto en su carpeta, con lo que se le cambie. */
function proyecto(cual: string, cambia?: (d: Datos, dir: string) => void) {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-collage-'))
  const dir = join(casa, 'reel-prueba')
  cpSync(join(PRUEBAS, cual), dir, { recursive: true })
  const datos = JSON.parse(readFileSync(join(dir, 'escenas.json'), 'utf8')) as Datos
  cambia?.(datos, dir)
  writeFileSync(join(dir, 'escenas.json'), JSON.stringify(datos))
  return { casa, dir, borrar: () => rmSync(casa, { recursive: true, force: true }) }
}

/**
 * Lo que dice `hacer.py --revisa`, como lo corre el agente. Sin NumPy ni Pillow (el Ubuntu de GitHub), la misma revisión
 * directa de `escenas.py`, que no los usa.
 */
function revisa(dir: string, ...mas: string[]) {
  if (hayPython) {
    const sola = `import sys; sys.path.insert(0, sys.argv[1])
import escenas
leido, mal = escenas.revisar(escenas.Path(sys.argv[2]), sys.argv[4] if len(sys.argv) > 4 else None)  # [3] es --formato
print("\\n".join(["· Aviso: " + a for a in leido.get("avisos", [])] + mal)); sys.exit(1 if mal else 0)`
    const r = spawnSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', sola, join(SKILL, 'scripts'), dir, ...mas], {
      encoding: 'utf8'
    })
    return { bien: r.status === 0, dice: `${r.stdout}${r.stderr}` }
  }
  const hacer = join(SKILL, 'scripts', 'hacer.py')
  const r = spawnSync(rutaPython(), ['-I', '-B', '-X', 'utf8', hacer, '--en', dir, '--revisa', ...mas], {
    encoding: 'utf8'
  })
  return { bien: r.status === 0, dice: `${r.stdout}${r.stderr}` }
}

test('collage: los dos proyectos de prueba pasan la revisión en los dos formatos', () => {
  for (const cual of ['cucaracha', 'despertador'])
    for (const formato of Object.keys(FORMATOS)) {
      const p = proyecto(cual)
      try {
        const r = revisa(p.dir, '--formato', formato)
        assert.ok(r.bien, `${cual} ${formato}: ${r.dice}`)
      } finally {
        p.borrar()
      }
    }
})

// Lo que no puede salir: qué se rompe y qué tiene que decir la revisión.
const RECHAZA: [string, string, (d: Datos, dir: string) => void, RegExp][] = [
  [
    'una frase sin su acción',
    'cucaracha',
    (_, dir) => {
      const f = join(dir, 'guion.md')
      writeFileSync(f, readFileSync(f, 'utf8').replace('Ella dio', 'Pasó un rato muy largo. Ella dio'))
    },
    /«Pasó un rato muy largo\.» no tiene acción propia/
  ],
  [
    'una escalada que baja',
    'cucaracha',
    (d) => {
      const [a, b] = d.escenas.filter((e) => e.marca && e.que)
      ;[a.que, b.que] = ['canon', 'escoba']
    },
    /la escalada no sube: «escoba» \(fuerza 2\) va después de «canon»/
  ],
  ['un arranque sin letrero', 'cucaracha', (d) => delete d.escenas[0].letrero, /el gancho lleva `letrero`/],
  [
    'un arranque donde no pasa nada',
    'cucaracha',
    (d) => Object.assign(d.escenas[0], { accion: 'habla', a: undefined }),
    /el gancho es una escena donde algo pasa/
  ],
  [
    'un juicio sin veredicto',
    'despertador',
    (d) => {
      for (const e of d.escenas.filter((x) => x.accion === 'sella')) Object.assign(e, { accion: 'celebra' })
    },
    /juicio pide una escena `sella`/
  ],
  [
    'un instructivo sin armar nada',
    'cucaracha',
    (d) => Object.assign(d, { estructura: 'instructivo' }),
    /instructivo pide una escena `arma`/
  ],
  [
    'un duelo sin puntos',
    'cucaracha',
    (d) => Object.assign(d, { estructura: 'duelo' }),
    /un duelo se cuenta con `punto`/
  ],
  [
    'la larga con una sola situación',
    'despertador',
    (d) => {
      for (const e of d.escenas) delete e.situacion
    },
    /de 65 a 90 s son dos situaciones/
  ],
  [
    'una cosa que no hay',
    'cucaracha',
    (d) => Object.assign(d.escenas[1], { que: 'tanque' }),
    /no hay «tanque» en la biblioteca: .*cohete/
  ],
  [
    'una foto sin su licencia',
    'cucaracha',
    (d, dir) => {
      mkdirSync(join(dir, 'fuentes', 'imagenes'))
      writeFileSync(join(dir, 'fuentes', 'imagenes', 'mapa.jpg'), '')
      const e = d.escenas[2]
      for (const k of ['a', 'quien']) delete e[k]
      Object.assign(e, { accion: 'muestra', que: 'lupa', foto: 'fuentes/imagenes/mapa.jpg' })
    },
    /fuentes\/imagenes\/mapa\.jpg/
  ],
  [
    'al usuario sin sus recortes',
    'cucaracha',
    (d) => Object.assign(d.elenco, { yo: 'mio' }),
    /"mio" son los recortes del usuario, y no hay ninguno/
  ],
  [
    'un golpe que no se dice en su escena',
    'cucaracha',
    (d) => Object.assign(d.escenas[1], { golpe: 'cohete' }),
    /su `golpe` «cohete» no se dice mientras se ve/
  ],
  [
    'un letrero que no se lee',
    'cucaracha',
    (d) => Object.assign(d.escenas[4], { letrero: 'x'.repeat(27) }),
    /26 letras/
  ]
]
for (const [que, cual, rompe, dice] of RECHAZA)
  test(`collage: la revisión no deja pasar ${que}`, () => {
    const p = proyecto(cual, rompe)
    try {
      const r = revisa(p.dir)
      assert.ok(!r.bien, 'pasó')
      assert.match(r.dice, dice)
      assert.doesNotMatch(r.dice, /Traceback/)
    } finally {
      p.borrar()
    }
  })

test('collage: avisa si el último de la carpeta lleva la misma estructura o el mismo papel, y no para', () => {
  const p = proyecto('cucaracha')
  try {
    mkdirSync(join(p.casa, 'reel-otro'))
    const otro = JSON.parse(readFileSync(join(p.dir, 'escenas.json'), 'utf8')) as Datos
    writeFileSync(join(p.casa, 'reel-otro', 'escenas.json'), JSON.stringify(otro))
    writeFileSync(join(p.casa, 'reel-otro', 'guion.md'), 'Otra cosa muy distinta empieza por aquí mismo.')
    const r = revisa(p.dir)
    assert.ok(r.bien, r.dice)
    assert.match(
      r.dice,
      /Aviso: estructura: «reel-otro», el último, también es escalada: prueba duelo, juicio, instructivo/
    )
    assert.match(r.dice, /Aviso: papel: .*también es kraft/)
    assert.match(r.dice, /Aviso: orden/)
    const mio = { ...otro, estructura_fija: true, aspecto_fijo: true }
    writeFileSync(join(p.dir, 'escenas.json'), JSON.stringify(mio))
    assert.doesNotMatch(revisa(p.dir).dice, /Aviso: (estructura|papel|aspecto)/)
  } finally {
    p.borrar()
  }
})

/* ---------- El director ---------- */

// Arma sin imprimir: de cada pieza se calcula lo que mide, que es lo que la composición necesita.
const ARMAR = `
import json, sys
from pathlib import Path
sys.path[:0] = json.loads(sys.argv[3])
import director, papel
from PIL import Image

def imprimir(im, alto, tinta, semilla=0, filo=9, recorta=False):
    im = im.convert("RGBA")
    if recorta and (caja := im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()):
        im = im.crop(caja)
    return Image.new("RGBA", (max(1, round(im.width * alto / im.height)) + 2 * papel.AIRE, alto + 2 * papel.AIRE))

def guarda(self, clave, hace, q=90):
    if clave[0] == "hoja" or clave[0].startswith("sombra"):
        return "material/collage/x.webp", 1, 1
    im = hace()
    return "material/collage/x.webp", im.width, im.height

papel.imprimir, director.Arte._guarda = imprimir, guarda
from hacer import montar
from escenas import segmentos_estimados
from nuevo import piezas
dir, casos = Path(sys.argv[1]), json.loads(sys.argv[2])
(dir / "src").mkdir(exist_ok=True)
piezas(dir)
fuera = []
for formato, datos, guion in casos:
    seg = segmentos_estimados(guion)
    leido = {"formato": formato, "datos": datos, "escenas": datos["escenas"], "guion": guion}
    h = montar(dir, leido, seg, seg[-1]["end"] + 1.1, [[] for _ in datos["escenas"]])
    fuera.append({"doc": json.loads((dir / "src" / "edicion.json").read_text(encoding="utf-8")), "cues": h["cues"], "cortes": h["cortes"], "total": h["total"]})
print(json.dumps(fuera))
`
type Armado = { doc: Edicion; cues: [number, string, number][]; cortes: number[]; total: number }
function armar(dir: string, casos: [Formato, Datos, string][], codigo = ARMAR) {
  const rutas = [join(SKILL, 'scripts'), join(SKILL, 'components'), join(RAIZ, 'skills', 'video-base', 'scripts')]
  const args = ['-I', '-B', '-X', 'utf8', '-c', codigo, dir, JSON.stringify(casos), JSON.stringify(rutas)]
  const salida = execFileSync(rutaPython(), args, { encoding: 'utf8', maxBuffer: 1 << 28 })
  return JSON.parse(salida.trim().split(/\r?\n/).at(-1) ?? 'null') as Armado[]
}
const guionDe = (dir: string) =>
  readFileSync(join(dir, 'guion.md'), 'utf8').replace(/^#.*$/gm, '').replace(/\s+/g, ' ').trim()

/** Una escena de cada acción, con una frase para cada una. */
const TODAS = [
  { accion: 'entra', quien: 'yo', que: 'refri', letrero: 'Empieza' },
  { accion: 'persigue', quien: 'yo', a: 'rival', que: 'escoba', marca: true },
  { accion: 'golpea', quien: 'yo', a: 'rival', que: 'martillo', resultado: 'aplastado', punto: 'yo' },
  { accion: 'lanza', quien: 'yo', a: 'rival', que: 'silla', resultado: 'igual' },
  { accion: 'patea', quien: 'yo', a: 'rival', que: 'caja', resultado: 'vuela', marca: true, punto: 'rival' },
  { accion: 'dispara', quien: 'yo', a: 'rival', que: 'canon', resultado: 'esquiva' },
  { accion: 'aplasta', quien: 'yo', a: 'rival', que: 'yunque' },
  { accion: 'vuela', quien: 'yo', que: 'cohete', a: 'rival' },
  { accion: 'cae', quien: 'rival', que: 'paraguas' },
  { accion: 'cae', quien: 'yo', que: 'mesa' },
  { accion: 'habla', quien: 'yo', que: 'telefono' },
  { accion: 'discute', quien: 'yo', a: 'rival', que: 'recibo' },
  { accion: 'muestra', que: 'lupa', quien: 'yo' },
  { accion: 'crece', quien: 'yo', que: 'recibo', cuantos: 26, marca: true },
  { accion: 'cuenta', quien: 'yo', valor: '$12,500' },
  { accion: 'arma', partes: ['mesa', 'silla', 'planta'], quien: 'yo' },
  { accion: 'sella', a: 'rival', letrero: 'Culpable', quien: 'yo' },
  { accion: 'celebra', quien: 'rival', que: 'trofeo', a: 'yo' }
]
const LUGARES = [
  'cocina',
  'sala',
  'recamara',
  'calle',
  'parque',
  'cielo',
  'oficina',
  'tribunal',
  'ring',
  'taller',
  'mesa'
]
const NUMEROS = [
  ...['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece'],
  ...['catorce', 'quince', 'dieciseis', 'diecisiete', 'dieciocho']
]
const GUION = NUMEROS.map((n) => `Aqui ${n} hacemos algo bastante grande con golpe${n} delante de todos.`).join(' ')
const completo = (estructura: string, papel: string, letra: string, idioma: string): Datos => ({
  titulo: 'Todas',
  portada_titulo: 'Todas las acciones',
  estructura,
  idioma,
  aspecto: { papel, letra },
  elenco: { yo: 'remedios', rival: 'mosquito' },
  escenas: TODAS.map((e, k) => ({
    ...e,
    palabra: `Aqui ${NUMEROS[k]}`,
    golpe: `golpe${NUMEROS[k]}`,
    lugar: LUGARES[k % LUGARES.length]
  }))
})

for (const formato of ['vertical', 'horizontal'] as const)
  test(`collage: todas las acciones, lugares, papeles y estructuras se componen en ${formato}`, {
    skip: hayPython
  }, () => {
    const p = proyecto('cucaracha')
    try {
      const casos: [Formato, Datos, string][] = [
        [formato, completo('escalada', 'cartulina', 'cartel', 'es'), GUION],
        [formato, completo('duelo', 'riso', 'manual', 'en'), GUION],
        [formato, completo('juicio', 'periodico', 'imprenta', 'en'), GUION],
        [formato, completo('instructivo', 'plano', 'taller', 'es'), GUION]
      ]
      const [ancho, alto] = FORMATOS[formato]
      const hechos = armar(p.dir, casos)
      const js = hechos.map((h) => h.doc.js)
      for (const [n, { doc, cues, cortes, total }] of hechos.entries()) {
        const de = String(casos[n][1].estructura)
        assert.deepEqual([doc.ancho, doc.alto], [ancho, alto])
        const ids = doc.clips.flatMap((c) => [c.id, ...[...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])])
        assert.equal(new Set(ids).size, ids.length, `${de}: ids repetidos`)
        // Lo que la línea mueve existe, y ninguna medida salió sin número.
        for (const [, id] of doc.js.matchAll(/"#([\w-]+)/g)) assert.ok(ids.includes(id), `${de}: #${id} no está`)
        assert.doesNotMatch(
          doc.js + doc.clips.map((c) => c.style + c.html).join(''),
          /\bnan\b|\bNone\b|\binf\b|undefined/
        )
        for (const c of doc.clips) {
          assert.ok(c.f0 >= 0 && c.f1 > c.f0 && c.f1 <= doc.duracion + 1, `${de}: ${c.id} (${c.f0} a ${c.f1})`)
          // Lo que dice algo es una capa que el Editor cambia.
          if (piezasDeTexto(c.html).length && c.pieza !== 'tarjeta') assert.ok(c.editable, `${de}: ${c.pieza} ${c.id}`)
        }
        // Ningún plano se queda más de cuatro segundos, y no duran todos lo mismo.
        const duran = [...cortes, total].slice(1).map((t, i) => t - cortes[i])
        assert.ok(Math.max(...duran) <= 4, `${de}: un plano de ${Math.max(...duran).toFixed(1)} s`)
        assert.ok(new Set(duran.map((s) => s.toFixed(1))).size > 5, `${de}: todos los planos duran igual`)
        for (const [t, nombre, g] of cues) {
          assert.ok(existsSync(join(SKILL, 'assets', 'efectos', `${nombre}.wav`)), nombre)
          assert.ok(t >= 0 && t < total && g > 0 && g <= 1, `${nombre} en ${t}`)
        }
      }
      assert.equal(new Set(js).size, 4)
      // Las palabras fijas, en el idioma del video.
      const dice = hechos.map(({ doc }) => doc.clips.flatMap((c) => piezasDeTexto(c.html)).join('|'))
      assert.match(dice[0], /INTENTO 1/)
      assert.match(dice[2], /EXHIBIT A/)
      assert.match(dice[3], /PASO 1 DE 3/)
      assert.doesNotMatch(dice[1] + dice[2], /PRUEBA|INTENTO|ASALTO|PASO/)
    } finally {
      p.borrar()
    }
  })

test('collage: la palabra del golpe sale entera, encima de los subtítulos y sin taparle la cara a nadie', {
  skip: hayPython
}, () => {
  const p = proyecto('cucaracha')
  try {
    const suyo = JSON.parse(readFileSync(join(p.dir, 'escenas.json'), 'utf8')) as Datos
    const casos = (['vertical', 'horizontal'] as const).flatMap((f): [Formato, Datos, string][] => [
      [f, suyo, guionDe(p.dir)],
      [f, completo('escalada', 'cartulina', 'cartel', 'es'), GUION],
      [f, completo('duelo', 'riso', 'manual', 'en'), GUION]
    ])
    // Qué parte de cada cara queda debajo de la estrella, de media mientras se lee.
    const mirando = ARMAR.replace(
      'fuera = []',
      `fuera, caras = [], []
import numpy as np
colocar = getattr(director.Toma, "_sitio_libre", None)
def coloca(o, t, fin, cerca, w, h):
    cx, cy, escala = colocar(o, t, fin, cerca, w, h)
    for f in (f for f in o.figs if f.sitio and not f.objeto):
        tapa = []
        for ti in np.linspace(t, fin, 7):
            dx, dy = f.donde(ti)
            a, b, s = o._en_pantalla(f.sitio[0] + dx, f.sitio[1] + dy, ti)
            xs, ys = np.meshgrid(a + f.w * s * np.linspace(.36, .64, 12), b + f.h * s * np.linspace(.2, .42, 12))
            fuera_ = (xs < 0) | (xs > o.A) | (ys < 0) | (ys > o.H)
            tapa.append(float(((((xs - cx) / (w * escala * .42)) ** 2 + ((ys - cy) / (h * escala * .42)) ** 2 < 1) & ~fuera_).mean()))
        caras.append(sum(tapa) / len(tapa))
    return cx, cy, escala
# Lo que ocupa cada palabra tal como se ve: en mayúsculas.
def anchos(dir, datos):
    fuente = director.aspecto.LETRAS[datos.get("aspecto", {}).get("letra", "taller")]["titulo"]
    clips = json.loads((dir / "src" / "edicion.json").read_text(encoding="utf-8"))["clips"]
    pums = {c["id"]: re.search(r'col-pum-letra"[^>]*font-size:([0-9.]+)px[^>]*>([^<]+)<', c["html"]) for c in clips if "col-pum-letra" in c["html"]}
    return {i: director._mide_texto(fuente, float(m[1]), html.unescape(m[2]).upper()) for i, m in pums.items()}
if colocar:
    director.Toma._sitio_libre = coloca`
    )
      .replace('"total": h["total"]}', '"total": h["total"], "caras": list(caras), "anchos": anchos(dir, datos)}')
      .replace('import json, sys', 'import json, html, re, sys')
    const px = (html: string, k: string) => Number(new RegExp(`${k}:(-?[\\d.]+)px`).exec(html)?.[1])
    for (const [n, hecho] of armar(p.dir, casos, mirando).entries()) {
      const { doc } = hecho
      const formato = casos[n][0]
      const golpes = doc.clips.filter((c) => c.html.includes('col-pum-letra'))
      assert.ok(golpes.length >= 2, `${formato}: ${golpes.length} golpes`)
      // Los globos de una discusión, igual.
      const globos = doc.clips.filter((c) => c.html.includes('col-globo'))
      assert.ok(globos.length, `${formato}, caso ${n}: sin globos`)
      for (const c of [...golpes, ...globos]) {
        const donde = `${formato}, caso ${n}, ${c.id}`
        // La cámara no se la lleva: corta a un plano cerrado mientras se lee.
        assert.doesNotMatch(c.html, /col-cam/, donde)
        const [x, y, w, h] = ['left', 'top', 'width', 'height'].map((k) => px(c.html, k))
        assert.ok(x >= 0 && x + w <= doc.ancho, `${donde}: de ${x} a ${x + w}`)
        assert.ok(y >= 0 && y + h <= (formato === 'vertical' ? 1345 : 945), `${donde}: de ${y} a ${y + h}`)
        if (golpes.includes(c)) {
          assert.ok(c.editable, donde)
          // Entera sobre lo rojo de la estrella: los signos son claros, como su borde.
          const ancho = (hecho as Armado & { anchos: Record<string, number> }).anchos[c.id]
          assert.ok(
            ancho > w * 0.3 && ancho <= w * 0.54,
            `${donde}: la palabra ocupa ${(ancho / w).toFixed(2)} de la estrella`
          )
        }
        // Ni el letrero ni lo que cuenta la estructura.
        for (const q of doc.clips.filter((q) => q.f0 < c.f1 && q.f1 > c.f0 && /col-letrero/.test(q.html))) {
          const [a, b, l, m] = ['left', 'top', 'width', 'height'].map((k) => px(q.html, k))
          const [dx, dy] = [
            Math.max(a - (x + w / 2), 0, x + w / 2 - a - l),
            Math.max(b - (y + h / 2), 0, y + h / 2 - b - m)
          ]
          assert.ok(Math.hypot(dx, dy) >= w * 0.4, `${donde}: tapa el letrero`)
        }
      }
      for (const tapada of (hecho as Armado & { caras: number[] }).caras)
        assert.ok(tapada < 0.34, `${formato}, caso ${n}: tapa ${Math.round(tapada * 100)} % de una cara`)
    }
  } finally {
    p.borrar()
  }
})

test('collage: la portada se compone con el título del video y los dos, y la que puso el usuario no se toca', {
  skip: hayPython
}, () => {
  // `cuadro.cjs` no corre: se mira la composición que se le pasa.
  const PORTADA = `${ARMAR.slice(0, ARMAR.indexOf('fuera = []'))}
import hacer, types
hacer.subprocess = types.SimpleNamespace(run=lambda *a, **k: None, DEVNULL=None)
fuera = []
for formato, datos, guion in casos:
    ed = dir / "src" / "edicion.json"
    hacer.dibujar_portada(dir, datos, formato, datos["escenas"][0])
    fuera.append({"doc": json.loads(ed.read_text(encoding="utf-8")) if ed.exists() else None})
print(json.dumps(fuera))
`
  for (const formato of ['vertical', 'horizontal'] as const) {
    const p = proyecto('cucaracha')
    try {
      const datos = JSON.parse(readFileSync(join(p.dir, 'escenas.json'), 'utf8')) as Datos
      const [{ doc }] = armar(p.dir, [[formato, datos, '']], PORTADA)
      const textos = doc.clips.flatMap((c) => piezasDeTexto(c.html)).join(' ')
      assert.equal(textos.replace(/\s+/g, ' '), 'YO CONTRA UNA CUCARACHA')
      // Una del usuario: sin ficha, o con la ficha que deja el Editor al cambiarla.
      for (const ficha of [null, { version: 1, propuesto: 'X', titulo: 'El mío' }]) {
        rmSync(join(p.dir, 'src', 'edicion.json'), { force: true })
        writeFileSync(join(p.dir, 'portada.png'), 'la suya')
        if (ficha) writeFileSync(join(p.dir, 'portada.json'), JSON.stringify(ficha))
        assert.equal(armar(p.dir, [[formato, datos, '']], PORTADA)[0].doc, null)
      }
    } finally {
      p.borrar()
    }
  }
})

test('collage: lo que el Editor cambia de un letrero o de un subtítulo se dibuja, y lo demás no se toca', {
  skip: hayPython
}, () => {
  const p = proyecto('cucaracha')
  try {
    const datos = JSON.parse(readFileSync(join(p.dir, 'escenas.json'), 'utf8')) as Datos
    const [{ doc }] = armar(p.dir, [['vertical', datos, guionDe(p.dir)]])
    for (const pieza of ['texto', 'subtitulo']) {
      const c = doc.clips.find((x) => x.pieza === pieza && x.editable && piezasDeTexto(x.html).length)
      assert.ok(c, pieza)
      const cambio = { texto: 'Cambiado', huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1) }
      const { clips: despues } = conCapas(doc.clips, { capas: { [c.id]: cambio } }, doc.duracion)
      const suya = despues.find((x) => x.id === c.id)
      assert.match(suya?.html ?? '', /Cambiado/)
      assert.deepEqual(
        despues.filter((x) => x.id !== c.id),
        doc.clips.filter((x) => x.id !== c.id)
      )
    }
  } finally {
    p.borrar()
  }
})

test('collage: con los recortes del usuario salen los suyos, también con los nombres de las bibliotecas de antes', {
  skip: hayPython
}, () => {
  const p = proyecto('cucaracha', (d, dir) => {
    d.elenco.yo = 'mio'
    mkdirSync(join(dir, 'personaje'))
    for (const [pose, de] of [
      ['parado', 'parado'],
      ['explicando', 'explica'],
      ['sorprendido', 'sorpresa'],
      ['patada', 'patea'],
      ['hablando', 'busto-cerrada']
    ])
      cpSync(join(SKILL, 'assets', 'personas', 'rulo', `${de}.webp`), join(dir, 'personaje', `${pose}.webp`))
    const f = join(dir, 'fuentes', 'investigacion.md')
    writeFileSync(f, `${readFileSync(f, 'utf8')}\n## Imágenes\n- Imagen: personaje/ — fotos del usuario, suyas\n`)
  })
  try {
    const r = revisa(p.dir)
    assert.ok(r.bien, r.dice)
    const datos = JSON.parse(readFileSync(join(p.dir, 'escenas.json'), 'utf8')) as Datos
    assert.ok(armar(p.dir, [['vertical', datos, guionDe(p.dir)]])[0].doc.clips.length > 100)
  } finally {
    p.borrar()
  }
})

/* ---------- La biblioteca y lo que no puede estar ---------- */

test('collage: los cuatro presentadores tienen las mismas poses, y nada del usuario está en el repo', () => {
  const personas = readdirSync(join(SKILL, 'assets', 'personas'))
  assert.equal(personas.length, 4)
  const poses = lista(join('personas', personas[0])).sort()
  assert.ok(poses.length >= 15)
  for (const q of personas) assert.deepEqual(lista(join('personas', q)).sort(), poses, q)
  const rastreado = spawnSync('git', ['ls-files', 'skills/reel-collage/personaje'], { cwd: RAIZ, encoding: 'utf8' })
  assert.equal(rastreado.stdout.trim(), '')
})

test('collage: la guía solo nombra acciones, lugares, papeles y cosas que existen', () => {
  const guia = readFileSync(join(SKILL, 'ESCENAS.md'), 'utf8')
  const hay = JSON.parse(
    execFileSync(
      rutaPython(),
      [
        ...['-I', '-B', '-c'],
        `import sys, json; sys.path.insert(0, sys.argv[1])
import actos, catalogo, aspecto
print(json.dumps({"acciones": sorted(actos.HACE), "pide": sorted(actos.ACCIONES), "lugares": sorted(catalogo.LUGARES), "papeles": sorted(aspecto.PAPELES), "letras": sorted(aspecto.LETRAS)}))`,
        join(SKILL, 'components')
      ],
      { encoding: 'utf8' }
    )
  )
  assert.deepEqual(hay.acciones, hay.pide)
  assert.deepEqual([...guia.matchAll(/^\| `(\w+)` \| `/gm)].map((m) => m[1]).sort(), hay.acciones)
  for (const n of [...hay.lugares, ...hay.papeles, ...hay.letras]) assert.ok(guia.includes(`\`${n}\``), n)
})
