import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import type { Card } from '../shared/types.ts'
import { conCapas, leerCaja, piezasDeTexto } from '../skills/video-crimen/plantilla/src/edicion.ts'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * Misterio y Crimen, rehecho (issue 712): los tratamientos en los dos formatos, lo que `--revisa` no deja pasar, los aspectos,
 * la música, el Editor, y que un proyecto de antes siga por su camino. Los dos casos de `pruebas-crimen/` son inventados; no se
 * genera voz ni imágenes ni se descarga nada. Las capas del estilo de antes están en `capas-crimen.test.ts`.
 */

const RAIZ = join(import.meta.dirname, '..')
const SKILL = join(RAIZ, 'skills', 'video-crimen')
const PRUEBAS = join(import.meta.dirname, 'pruebas-crimen')
const CUADRO = { vertical: [1080, 1920], horizontal: [1920, 1080] } as const
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const hayNumpy = spawnSync(rutaPython(), ['-I', '-c', 'import numpy']).status === 0
const falta = !hayFfmpeg ? 'sin FFmpeg' : !hayNumpy ? 'sin Python con numpy' : false

type Formato = keyof typeof CUADRO
type Momento = Record<string, unknown> & { palabra: string }
type Persona = Record<string, unknown>
type Datos = { momentos: Momento[]; aspecto: Record<string, string>; personas: Record<string, Persona> } & Record<
  string,
  unknown
>
type Capa = {
  id: string
  f0: number
  f1: number
  z: number
  html: string
  style: string
  cls?: string
  pieza: string
  editable?: boolean
}
type Edicion = {
  ancho: number
  alto: number
  duracion: number
  js: string
  css: string
  clips: Capa[]
  videos: (Capa & { src: string })[]
}

/** Un programa de Python con los módulos del estilo y de la base a mano; lo último que imprime es JSON. */
function python(programa: string, ...args: string[]) {
  const cabeza = [
    'import json, sys',
    'from pathlib import Path',
    `sys.path[:0] = ${JSON.stringify([join(SKILL, 'components'), join(RAIZ, 'skills', 'video-base', 'scripts'), join(SKILL, 'scripts')])}`
  ].join('\n')
  const salida = execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', `${cabeza}\n${programa}`, ...args], {
    encoding: 'utf8',
    maxBuffer: 1 << 26
  })
  return JSON.parse(salida.trim().split(/\r?\n/).at(-1) ?? 'null')
}

const leer = (dir: string, archivo: string) => readFileSync(join(dir, archivo), 'utf8').replaceAll('\r\n', '\n')
const cambiar = (dir: string, archivo: string, antes: string, despues: string) => {
  const texto = leer(dir, archivo)
  assert.ok(texto.includes(antes), `${archivo} ya no dice «${antes}»`)
  writeFileSync(join(dir, archivo), texto.replace(antes, despues))
}
const conDatos = (dir: string, f: (d: Datos) => void) => {
  const d = JSON.parse(leer(dir, 'expediente.json')) as Datos
  f(d)
  writeFileSync(join(dir, 'expediente.json'), JSON.stringify(d))
}
/** El primer momento con ese tratamiento. */
const de = (d: Datos, que: string) => d.momentos.find((m) => que in m) as Record<string, Record<string, unknown>>

/** Uno de los dos casos en un proyecto como lo deja `nuevo.py`, sin `node_modules` y con sus imágenes vacías. */
function caso(cual: 'corta' | 'larga', cambia?: (dir: string) => void) {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-crimen-'))
  const dir = join(casa, 'crimen-prueba')
  python(
    'import nuevo\nnuevo.crear(Path(sys.argv[1]), sys.argv[2] == "corta", con_modulos=False)\nprint("[]")',
    dir,
    cual
  )
  execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', join(PRUEBAS, 'poner.py'), cual, dir, '--solo-texto'])
  for (const [, ruta] of leer(dir, 'fuentes/investigacion.md').matchAll(/- Imagen: (\S+)/g))
    writeFileSync(join(dir, ruta), '')
  cambia?.(dir)
  return { casa, dir, borrar: () => rmSync(casa, { recursive: true, force: true }) }
}

function correr(script: string, dir: string, ...args: string[]) {
  const orden = ['-I', '-B', '-X', 'utf8', join(SKILL, 'scripts', script), ...args]
  const r = spawnSync(rutaPython(), orden, { encoding: 'utf8', cwd: dir })
  return { bien: r.status === 0, dice: `${r.stdout}${r.stderr}`.replaceAll('\r\n', '\n') }
}
const revisa = (dir: string) => correr('hacer.py', dir, '--en', dir, '--revisa')

test('crimen: los dos casos de prueba pasan la revisión', () => {
  for (const cual of ['corta', 'larga'] as const) {
    const h = caso(cual)
    try {
      const r = revisa(h.dir)
      assert.ok(r.bien, r.dice)
    } finally {
      h.borrar()
    }
  }
})

const INVESTIGACION = 'fuentes/investigacion.md'
const VIVA = (d: string) => cambiar(d, INVESTIGACION, '- Estado: acusación', '- Estado: acusación\n- Viva: sí')
// Lo que no puede salir: qué se rompe en el caso y qué tiene que decir la revisión.
const RECHAZA: [string, 'corta' | 'larga', (dir: string) => void, RegExp][] = [
  [
    'una hora que no está en su hecho',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(de(x, 'hora'), { hora: '23:47' })),
    /momento 3 .*no está en H1: «47»/
  ],
  [
    'un recorte que no dice lo que dice la fuente',
    'corta',
    (d) =>
      conDatos(d, (x) => Object.assign(de(x, 'recorte').recorte, { titular: 'Nadie se va sin sus llaves de casa' })),
    /el `titular`, que es una cita/
  ],
  [
    'lo que un testigo no dijo',
    'corta',
    (d) =>
      conDatos(d, (x) =>
        Object.assign((de(x, 'testimonios').testimonios as unknown as Persona[])[1], {
          dice: 'Había un coche parado y dos hombres.'
        })
      ),
    /lo que dice Marta Solís/
  ],
  [
    'una página de un informe cambiada',
    'corta',
    (d) =>
      conDatos(d, (x) =>
        Object.assign(de(x, 'documento').documento, {
          paginas: ['La última persona en entrar, según el portero, fue su socio.']
        })
      ),
    /la página 1/
  ],
  [
    'un acusado sin acusación en su hecho',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(x.personas.abel, { estado: 'condenado' })),
    /personas\.abel: `estado` condenado, y su hecho no lo dice/
  ],
  [
    'un sospechoso contado como un hecho probado',
    'corta',
    (d) => cambiar(d, INVESTIGACION, '- Estado: acusación', '- Estado: probado'),
    /personas\.abel: sospechoso: nadie lo ha probado/
  ],
  [
    'llamar asesino a quien no tiene condena',
    'corta',
    (d) => cambiar(d, 'guion.md', 'Nunca hubo cargos', 'Rondán es el asesino. Nunca hubo cargos'),
    /da por culpable a Abel Rondán, que es sospechoso/
  ],
  [
    'una persona viva sin decirlo en su hecho',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(x.personas.abel, { viva: true })),
    /personas\.abel: es una persona viva: su hecho lleva `- Viva: sí`/
  ],
  [
    'una persona viva con una sola fuente',
    'corta',
    (d) => {
      VIVA(d)
      cambiar(d, INVESTIGACION, 'auto de archivo — https://archivo.example/nora/8', 'otra — https://faro.example/2')
      conDatos(d, (x) => Object.assign(x.personas.abel, { viva: true }))
    },
    /personas\.abel: de una persona viva solo va lo publicado en dos fuentes/
  ],
  [
    'un menor con su nombre',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(x.personas.nora, { menor: true })),
    /personas\.nora: era menor: su `nombre` es una inicial/
  ],
  [
    'la foto de una víctima sin licencia',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(x.personas.nora, { foto: 'fuentes/evidencia/taller.jpg' })),
    /personas\.nora: una foto suya pide su `licencia`/
  ],
  [
    'una descripción morbosa',
    'corta',
    (d) => cambiar(d, 'guion.md', 'con la luz encendida', 'con la luz encendida y sangre en el suelo'),
    /guion\.md: «sangre» describe la violencia/
  ],
  [
    'un número dicho que no está en ningún hecho',
    'corta',
    (d) => cambiar(d, 'guion.md', 'Un taxista la vio', 'Un taxista, a 90 pasos, la vio'),
    /los subtítulos ponen en pantalla.*«90»/
  ],
  [
    'un caso sin sus preguntas al final',
    'corta',
    (d) => conDatos(d, (x) => x.momentos.pop()),
    /el caso acaba con lo que sigue abierto/
  ],
  [
    'una pregunta que ninguna fuente deja abierta',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(x.momentos.at(-1) as Momento, { preguntas: ['¿Fue su socio?'] })),
    /«¿Fue su socio\?» no está en `## Preguntas abiertas`/
  ],
  [
    'una sola teoría',
    'corta',
    (d) => conDatos(d, (x) => x.momentos.splice(x.momentos.indexOf(de(x, 'teoria') as unknown as Momento), 1)),
    /dos momentos `teoria` o más/
  ],
  [
    'una pieza del tablero que nadie pone',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(de(x, 'tablero'), { tablero: ['nora', 'taller'] })),
    /tablero\.llaves: ningún momento `tablero` la pone/
  ],
  [
    'el caso sin sus teorías en el guion',
    'corta',
    (d) => cambiar(d, 'guion.md', '## Las teorías\n', ''),
    /el caso va en cuatro partes/
  ],
  [
    'una imagen sin decir de quién es',
    'corta',
    (d) => cambiar(d, INVESTIGACION, '- Imagen: fuentes', '- Foto: fuentes'),
    /no dice de quién es fuentes\/evidencia\/taller\.jpg/
  ],
  [
    'dos pantallas seguidas de solo letras',
    'corta',
    (d) =>
      conDatos(d, (x) => {
        const k = x.momentos.findIndex((m) => Array.isArray(m.tablero))
        x.momentos.splice(k, 1)
      }),
    /`recorte` y `documento` seguidos son dos pantallas de letras/
  ],
  [
    'una teoría sin su dibujo',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(de(x, 'teoria').teoria, { dibujo: undefined })),
    /cada teoría lleva su `dibujo`/
  ],
  [
    'un argumento de una teoría sin su dibujo',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(de(x, 'teoria').teoria, { favor: [{ que: 'Sacó dinero ese lunes' }] })),
    /`favor`.*dibujo/
  ],
  [
    'un caso que no enseña toda la mesa antes de sus preguntas',
    'corta',
    (d) => conDatos(d, (x) => x.momentos.splice(x.momentos.indexOf(de(x, 'mesa') as unknown as Momento), 1)),
    /antes de las preguntas va un momento `"mesa": true`/
  ],
  [
    'una larga que casi nunca llena el cuadro',
    'larga',
    (d) => conDatos(d, (x) => x.momentos.splice(0, 99, ...x.momentos.filter((m) => !m.clip && !m.plano))),
    /momentos llenan el cuadro: en la larga es uno de cada tres/
  ],
  [
    'menos de siete tratamientos en una larga',
    'larga',
    (d) => conDatos(d, (x) => x.momentos.splice(4, 13)),
    /7 tratamientos|siete|tratamientos distintos/
  ],
  [
    'una imagen genérica que hace de una persona',
    'larga',
    (d) =>
      conDatos(d, (x) => {
        const m = x.momentos.filter((q) => 'foto' in q)[0]
        delete m.fecha
        delete m.lugar
        Object.assign(m, { ilustra: true, muestra: 'persona', persona: Object.keys(x.personas)[0] })
      }),
    /momento 2 .*una imagen genérica \(`ilustra`\) no hace de nadie/
  ],
  [
    'una larga sin capítulos',
    'larga',
    (d) => conDatos(d, (x) => x.momentos.splice(0, 99, ...x.momentos.filter((m) => !m.capitulo))),
    /la larga va en capítulos/
  ]
]

for (const [que, cual, rompe, dice] of RECHAZA)
  test(`crimen: la revisión no deja pasar ${que}`, () => {
    const h = caso(cual, rompe)
    try {
      const r = revisa(h.dir)
      assert.ok(!r.bien, 'pasó')
      assert.match(r.dice, dice)
      assert.doesNotMatch(r.dice, /Traceback/)
    } finally {
      h.borrar()
    }
  })

test('crimen: culpar se para solo si cae sobre alguien con nombre y sin condena, en español y en inglés', () => {
  const programa = `
import revisar
gente = {"a": {"nombre": "Abel Rondán", "estado": "sospechoso"}, "b": {"nombre": "Brian Cole", "estado": "condenado"},
         "c": {"nombre": "Carl Dunn", "estado": "absuelto"}}
print(json.dumps([len(revisar._respeto("x", o, gente)) for o in json.loads(sys.argv[1])]))`
  const van = [
    'Nunca se halló al asesino.',
    'El asesino sigue sin nombre.',
    'The killer was never found.',
    'Someone killed the lights.',
    'Según la fiscalía, Abel Rondán mató a su socia.',
    'Su hermana declaró: «Rondán es el asesino».',
    'Prosecutors said Dunn murdered her.',
    'Abel Rondán no mató a nadie.',
    'Dunn was never found guilty.',
    'Nadie ha probado que Rondán sea culpable.',
    '¿Mató Rondán a su socia?',
    'Brian Cole killed her.'
  ]
  const no = ['Abel Rondán la mató.', 'Rondán es el asesino.', 'Nadie vio que Rondán la mató.', 'Dunn murdered her.']
  const r = python(programa, JSON.stringify([...van, ...no])) as number[]
  assert.deepEqual(r, [...van.map(() => 0), ...no.map(() => 1)])
})

test('crimen: de quien vive y no tiene condena se dice en qué quedó donde sale su nombre', () => {
  const vive = (d: string, mas: Persona) => {
    VIVA(d)
    conDatos(d, (x) => Object.assign(x.personas.abel, { viva: true, ...mas }))
  }
  const casos: [string, (d: string) => void, RegExp | null][] = [
    ['sin desenlace', (d) => vive(d, {}), /personas\.abel: vive y no tiene condena: falta `desenlace`/],
    ['uno que no lo dice', (d) => vive(d, { desenlace: 'Nadie sabe' }), /`desenlace` dice en qué quedó/],
    [
      'nombrado sin decirlo',
      (d) => vive(d, { desenlace: 'Nunca fue acusado' }),
      /sale Abel Rondán, que vive y no tiene condena, sin decir ahí mismo en qué quedó/
    ],
    [
      'dicho ahí mismo',
      (d) => {
        vive(d, { desenlace: 'Nunca fue acusado' })
        cambiar(d, 'guion.md', 'Abel Rondán, mintió sobre la hora.', 'Abel Rondán, mintió, y nunca fue acusado.')
      },
      null
    ]
  ]
  for (const [que, rompe, dice] of casos) {
    const h = caso('corta', rompe)
    try {
      const r = revisa(h.dir)
      if (dice) assert.match(r.dice, dice, que)
      else {
        assert.ok(r.bien, r.dice)
        assert.match(r.dice, /Aviso: Abel Rondán vive y no tiene condena: su nombre y su foto, solo si/)
        // Y en el tablero lo pone el estilo, junto a su nombre.
        assert.match(JSON.stringify(armada(h.dir, 'vertical').doc.clips), /Nunca fue acusado/)
      }
    } finally {
      h.borrar()
    }
  }
})

test('crimen: el aspecto de un caso de al lado se avisa, y con `aspecto_fijo` no', () => {
  const h = caso('corta', (d) => {
    mkdirSync(join(dirname(d), 'crimen-otra'))
    for (const f of ['expediente.json', 'package.json']) writeFileSync(join(dirname(d), 'crimen-otra', f), leer(d, f))
  })
  try {
    const r = revisa(h.dir)
    assert.ok(r.bien, r.dice)
    assert.match(r.dice, /Aviso: aspecto: «crimen-otra» ya lleva .*archivador.*ambar.*libres: /)
    conDatos(h.dir, (x) => Object.assign(x, { aspecto_fijo: true }))
    assert.doesNotMatch(revisa(h.dir).dice, /Aviso: aspecto/)
  } finally {
    h.borrar()
  }
})

/* ---------- Los proyectos de antes ---------- */

test('crimen: un proyecto de antes va por su camino, sin avisos nuevos, y no acepta un expediente', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-crimen-'))
  try {
    const poner = (f: string, texto: string) => {
      mkdirSync(dirname(join(casa, f)), { recursive: true })
      writeFileSync(join(casa, f), texto)
    }
    poner('package.json', '{"name": "video-crimen"}')
    poner('fuentes/caso.md', 'Notas sueltas, sin hechos.')
    poner('guion.md', 'A las 11:42 sonó el teléfono. Nadie contestó.')
    poner('escenas.json', '{"formato": "vertical", "escenas": [{"palabra": "A las 11:42", "titular": "11:42 PM"}]}')
    const r = revisa(casa)
    assert.ok(r.bien, r.dice)
    assert.equal(r.dice, '✓ escenas.json bien: ya puedes lanzar hacer.py de fondo\n')
    poner('expediente.json', leer(join(PRUEBAS, 'corta'), 'expediente.json'))
    const mezclado = revisa(casa)
    assert.ok(!mezclado.bien)
    assert.match(mezclado.dice, /Este proyecto es de antes.*crea otro con nuevo\.py/)
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('crimen: `Renderizar` corre lo de siempre en uno de antes, y por partes en un caso nuevo', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-crimen-'))
  try {
    const programa = `
import remate, runpy, os
pide = []
remate.rematar = lambda *a, **k: pide.append([*map(str, a[1:]), {x: str(y).replace("\\\\", "/").split("/skills/")[-1] for x, y in k.items()}])
os.chdir(sys.argv[1])
runpy.run_path(sys.argv[2])
Path("expediente.json").write_text("{}")
runpy.run_path(sys.argv[2])
print(json.dumps(pide))`
    assert.deepEqual(python(programa, casa, join(SKILL, 'scripts', 'final.py')), [
      ['Crimen', 'crimen-', { cuadros: 'video-crimen/scripts/cuadros_render.cjs' }],
      ['Crimen', 'crimen-', { cuadros: 'video-base/scripts/cuadros_render.cjs', por_partes: 'True' }]
    ])
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

/* ---------- El director: los tratamientos, en los dos formatos ---------- */

const ARMAR = `
import revisar, expediente, nuevo
from momentos import tiempos_de_escenas
from subtitulos import grupos_de_lineas, palabras_tiempo
dir, formato, epoca = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
datos = json.loads((dir / "expediente.json").read_text(encoding="utf-8"))
if epoca:
    datos["aspecto"]["epoca"] = epoca
    (dir / "expediente.json").write_text(json.dumps(datos), encoding="utf-8")
leido, errores = revisar.revisar(dir)
assert not errores, errores
nuevo.piezas(dir)
seg = json.loads((dir / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
total = seg[-1]["end"] + 0.9
mt = tiempos_de_escenas(leido["momentos"], seg, total)
personas = datos["personas"]
archivos = [[dir / str(i.get("foto", i.get("clip"))) for i in revisar.archivos_de(m, personas)] for m in mt]
subs = grupos_de_lineas(palabras_tiempo(seg, 0.0), expediente.estilo_de_subtitulos(datos["aspecto"]), *revisar.FORMATOS[formato])
expediente.poner_entradas(mt, palabras_tiempo(seg, 0.0), datos)
cues = expediente.cues_de(mt)
fx = [{"src": f"sonido/{n}.wav", "desde": round(t * 30), "hasta": round(t * 30) + 10, "volumen": g} for t, n, g in cues]
sonido = {"voz": {"src": "sonido/voz.wav", "desde": 0, "hasta": round(total * 30), "volumen": 1},
          "musica": {"src": "sonido/musica.wav", "desde": 0, "hasta": round(total * 30), "volumen": 0.1}, "sfx": fx}
hecho = expediente.armar(mt, archivos, dir, formato, datos, total, subs, sonido)
print(json.dumps({"camara": hecho["camara"], "sitios": hecho["sitios"], "donde": hecho["donde"], "tratamientos": [revisar.tratamiento_de(m) for m in mt], "t": [[m["t0"], m["t1"]] for m in mt],
                  "entra": [m.get("entra") for m in mt],
                  "fx": [n for _, n, _ in cues]}))
`
function armada(dir: string, formato: Formato, epoca = '', antes = '') {
  const r = python(`${antes}\n${ARMAR}`, dir, formato, epoca) as {
    tratamientos: string[]
    t: [number, number][]
    entra: (number[] | null)[]
    fx: string[]
    camara: [number, number, Vista, Vista, string][]
    sitios: (Caja | null)[]
    donde: Record<string, Caja>
  }
  return { ...r, doc: JSON.parse(leer(dir, 'src/edicion.json')) as Edicion }
}

/** Los textos de un HTML que no van dentro de un elemento con su caja (`data-caja`). */
function sinCaja(html: string): string[] {
  const pila: boolean[] = []
  const fuera: string[] = []
  for (const t of html.split(/(<[^>]*>)/)) {
    if (t.startsWith('</')) pila.pop()
    else if (t.startsWith('<')) {
      if (!t.endsWith('/>') && !/^<(br|img|hr)\b/i.test(t)) pila.push(/\sdata-caja="/.test(t))
    } else if (t.trim() && !pila.includes(true)) fuera.push(t.trim())
  }
  return fuera
}

/** Una vista de la cámara: el punto de la mesa que está en medio del cuadro y a qué tamaño. Una caja: x, y, ancho y alto. */
type Vista = [number, number, number]
type Caja = [number, number, number, number]
/** Las vistas en que la cámara para o de las que sale entre dos segundos. */
const vistas = (camara: [number, number, Vista, Vista, string][], desde: number, hasta: number) =>
  camara
    .filter(([a, b]) => b > desde + 0.01 && a < hasta - 0.01)
    .flatMap(([a, b, de, va]) => [...(a >= desde ? [de] : []), ...(b <= hasta + 0.01 ? [va] : [])])
/** Una caja de la mesa, como cae en el cuadro. */
const enCuadro = ([x, y, w, h]: Caja, [cx, cy, k]: Vista, [ancho, alto]: readonly [number, number]): Caja => [
  ancho / 2 + (x - cx) * k,
  alto / 2 + (y - cy) * k,
  w * k,
  h * k
]
const asoma = ([x, y, w, h]: Caja, [ancho, alto]: readonly [number, number]) =>
  x < ancho && y < alto && x + w > 0 && y + h > 0

const suyas = (doc: Edicion, k: number) =>
  [...doc.clips, ...doc.videos].filter((c) => c.z >= 10 + k * 10 && c.z < 20 + k * 10)

for (const formato of ['vertical', 'horizontal'] as const)
  test(`crimen: cada tratamiento se compone en ${formato}, con cada texto en su caja y dentro del cuadro`, () => {
    const h = caso(formato === 'vertical' ? 'corta' : 'larga')
    try {
      const [ancho, alto] = CUADRO[formato]
      const { doc, tratamientos, t, camara, donde: cajas } = armada(h.dir, formato)
      assert.deepEqual([doc.ancho, doc.alto], [ancho, alto])
      const { momentos } = JSON.parse(leer(h.dir, 'expediente.json')) as Datos
      // Los propios del estilo están todos; los de la larga, además, en los dos formatos de la guía.
      const propios = python('import revisar\nprint(json.dumps(revisar.PROPIOS))') as string[]
      for (const p of propios) assert.ok(tratamientos.includes(p), `falta ${p}`)
      for (const [k, que] of tratamientos.entries()) {
        const donde = `${que} (momento ${k + 1})`
        const capas = suyas(doc, k)
        // Lo suyo entra en su palabra, no después.
        if (que === 'mesa') continue
        assert.equal(Math.min(...capas.map((c) => c.f0)), Math.round(t[k][0] * 30), donde)
        const letras = capas.filter((c) => c.pieza === 'texto' || c.pieza === 'tarjeta')
        // Una imagen que solo ilustra va sola, sin ninguna letra.
        assert.equal(letras.length > 0, !momentos[k].ilustra, `${donde}: sus letras`)
        for (const c of letras) {
          assert.ok(c.editable, `${donde}: ${c.id} no se puede editar`)
          const caja = cajas[c.id]
          const ve = vistas(camara, t[k][0], t[k][1]).map((v) => enCuadro(caja, v, CUADRO[formato]))
          // Una hoja entera llena el cuadro y se sale de él; lo demás se ve entero en algún momento del suyo.
          if (ve.some((s) => s[2] >= ancho * 0.95)) continue
          // En vertical, lo de abajo es de la red: ahí no va ninguna letra.
          const suelo = formato === 'vertical' ? alto - 480 : alto
          const cabe = ve.some(([x, y, w, h]) => x >= 0 && y >= 0 && x + w <= ancho && y + h <= suelo)
          assert.ok(cabe, `${donde}: ${c.id} no se ve entero nunca (${ve.map((s) => s.map(Math.round)).join(' | ')})`)
        }
      }
      for (const c of doc.clips) {
        const dice = c.html.replace(/<[^>]+>/g, '').trim()
        if (c.pieza === 'adorno') assert.equal(dice, '', `${c.id}: un adorno con texto`)
        if (!c.editable) continue
        assert.deepEqual(sinCaja(c.html), [], `${c.id}: textos sin caja`)
        for (const [, v] of c.html.matchAll(/data-caja="([^"]*)"/g)) {
          const caja = leerCaja(v)
          assert.ok(caja && caja.ancho > 0 && caja.ancho <= ancho, `${c.id}: ${v}`)
        }
        for (const [, tam] of c.html.matchAll(/font-size:(\d+)px/g)) assert.ok(Number(tam) >= 40, `${c.id}: ${tam} px`)
      }
      // La plantilla sabe por estas capas que el caso es de los nuevos.
      assert.ok(doc.clips.some((c) => /^exp-layer/.test(c.cls ?? '')))
      // Cada renglón de la línea anima una sola cosa, por su id.
      for (const r of doc.js.split('\n').filter(Boolean)) assert.match(r, /^tl\.(set|fromTo)\("#[\w-]+/)
    } finally {
      h.borrar()
    }
  })

test('crimen: todo pasa en una sola mesa: cada momento tiene su sitio, se ven sus vecinos y al final se ve entera', () => {
  for (const [cual, formato] of [
    ['corta', 'vertical'],
    ['corta', 'horizontal'],
    ['larga', 'vertical'],
    ['larga', 'horizontal']
  ] as const) {
    const h = caso(cual)
    try {
      const { doc, tratamientos, t, camara, sitios, donde } = armada(h.dir, formato)
      const medida = CUADRO[formato]
      const hay = sitios.flatMap((s) => (s ? [s] : []))
      // Nada cae encima de otra cosa.
      for (const [i, a] of hay.entries())
        for (const b of hay.slice(i + 1)) {
          const pisa = a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]
          assert.ok(!pisa, `${cual} ${formato}: ${a} pisa ${b}`)
        }
      // La cámara no salta: cada tramo sale de donde acabó el anterior, y el último acaba con el video.
      for (const [i, [desde, , de]] of camara.entries())
        if (i) assert.deepEqual([desde, de], [camara[i - 1][1], camara[i - 1][3]])
      assert.ok(Math.abs((camara.at(-1)?.[1] ?? 0) - doc.duracion / 30) < 0.1 || camara.at(-1)?.[1] === doc.duracion)
      // Tres tamaños: la mesa, la pieza y el detalle.
      const k = vistas(camara, 0, 1e9).map((v) => v[2])
      const pieza = k.filter((x) => x > 0.9 && x < 1.4).length
      assert.ok(
        Math.min(...k) < 0.4 && pieza > 5 && Math.max(...k) > 1.6,
        `${cual}: ${Math.min(...k)} a ${Math.max(...k)}`
      )
      // De la mitad de los momentos para arriba se ve también algo de otro.
      const conVecino = tratamientos.filter((_, j) =>
        vistas(camara, t[j][0], t[j][1]).some((v) =>
          sitios.some((s, i) => s && i < j && asoma(enCuadro(s, v, medida), medida))
        )
      )
      assert.ok(conVecino.length * 2 >= tratamientos.length, `${conVecino.length} de ${tratamientos.length}`)
      // La mesa entera, justo antes de las preguntas: con todo lo que hubo, y todavía puesto.
      const j = tratamientos.indexOf('mesa')
      assert.equal(j, tratamientos.length - 2)
      const entera = vistas(camara, t[j][0], t[j][1])
      for (const s of sitios.slice(0, j))
        if (s)
          assert.ok(
            entera.some((v) => {
              const [x, y, w, a] = enCuadro(s, v, medida)
              // Y por encima de los subtítulos.
              return (
                x >= 0 && y >= 0 && x + w <= medida[0] && y + a <= medida[1] * (formato === 'vertical' ? 0.68 : 0.85)
              )
            }),
            `${cual} ${formato}: ${s} se queda fuera`
          )
      for (const c of doc.clips)
        if (donde[c.id] && c.f0 < t[j][0] * 30) assert.ok(c.f1 >= t[j][1] * 30 - 1, `${c.id} se va antes`)
    } finally {
      h.borrar()
    }
  }
})

test('crimen: de quien se dice que nunca tuvo cargos se ve su nombre y su estado en ese momento', () => {
  const h = caso('corta')
  try {
    const { doc, t, camara, donde } = armada(h.dir, 'vertical')
    const seg = JSON.parse(leer(h.dir, 'revision/transcripcion.json')) as { start: number; text: string }[]
    const dice = seg.find((s) => s.text.startsWith('Nunca hubo cargos'))?.start ?? 0
    const k = t.findIndex(([a, b]) => dice >= a - 0.1 && dice < b)
    const pieza = suyas(doc, k).find((c) => /Abel Rondán/.test(c.html) && /Bajo sospecha/.test(c.html)) as Capa
    const [v] = vistas(camara, t[k][0] + 0.9, t[k][1])
    const [x, y, w, a] = enCuadro(donde[pieza.id], v, CUADRO.vertical)
    assert.ok(x >= 0 && y >= 0 && x + w <= 1080 && y + a <= 1440 && w > 600, `${[x, y, w, a]}`)
  } finally {
    h.borrar()
  }
})

test('crimen: cada cosa de `prueba` tiene su cuerpo, y quien no tiene foto sale como una silueta distinta en todo el video', () => {
  const [trazo, cuerpo, siluetas] = python(
    'import dibujos, objetos, retratos\nprint(json.dumps([list(dibujos.OBJETOS), list(objetos.COSAS), [retratos.silueta({}, "campo", n, "x") for n in range(12)]]))'
  ) as string[][]
  assert.deepEqual([...cuerpo].sort(), [...trazo].sort())
  assert.equal(new Set(siluetas).size, 12)
  const h = caso('corta')
  try {
    const { doc, tratamientos } = armada(h.dir, 'vertical')
    const pelo = (html: string) => /class="exp-s-pelo">(.*?)<\/g>/.exec(html)?.[1]
    const deNora = doc.clips
      .filter((c) => pelo(c.html) && /DESAPARICIÓN|Nora Valdés/i.test(c.html))
      .map((c) => pelo(c.html))
    const enSuFicha = suyas(doc, tratamientos.indexOf('ficha')).flatMap((c) => pelo(c.html) ?? [])
    assert.deepEqual(new Set([...deNora, ...enSuFicha]).size, 1)
    assert.ok(new Set(doc.clips.flatMap((c) => pelo(c.html) ?? [])).size >= 4)
    assert.ok(!doc.clips.some((c) => c.html.includes('id="undefined')))
  } finally {
    h.borrar()
  }
})

test('crimen: el tablero se va llenando: cada pieza entra una vez y se queda, y cada pieza y cada hilo es su capa', () => {
  const h = caso('larga')
  try {
    const { doc, tratamientos } = armada(h.dir, 'horizontal')
    const tableros = tratamientos.flatMap((que, k) => (que === 'tablero' ? [suyas(doc, k)] : []))
    const piezas = tableros.map((capas) =>
      capas.filter((c) => c.pieza === 'tarjeta').map((c) => piezasDeTexto(c.html)[0])
    )
    assert.deepEqual(
      piezas.map((p) => p.length),
      [3, 1, 2, 1]
    )
    assert.equal(new Set(piezas.flat()).size, 7)
    const hilos = tableros.flat().filter((c) => /exp-hilo[ "]/.test(c.html))
    assert.equal(hilos.length, 6)
    assert.equal(hilos.filter((c) => /exp-hilo exp-duda/.test(c.html)).length, 2)
  } finally {
    h.borrar()
  }
})

test('crimen: cada cosa entra cuando la voz la nombra, y en su orden', () => {
  const h = caso('larga')
  try {
    const { tratamientos, t, entra } = armada(h.dir, 'horizontal')
    const seg = JSON.parse(leer(h.dir, 'revision/transcripcion.json')) as { start: number; end: number; text: string }[]
    /** Cuándo empieza la frase que dice `algo`, y cuándo acaba. */
    const dicha = (algo: string) => seg.find((s) => s.text.includes(algo)) as { start: number; end: number }
    const k = tratamientos.indexOf('mapa')
    const [, loicas, manso] = entra[k] as number[]
    for (const [x, algo] of [
      [loicas, 'Las Loicas'],
      [manso, 'Río Manso']
    ] as const) {
      const s = dicha(algo)
      assert.ok(t[k][0] + x > s.start - 0.4 && t[k][0] + x < s.end, `${algo}: ${t[k][0] + x}`)
    }
    for (const [j, suyas] of entra.entries()) {
      if (!suyas) continue
      const dura = t[j][1] - t[j][0]
      for (const x of suyas) assert.ok(x >= 0 && x < dura, `${tratamientos[j]} ${j + 1}: ${x} de ${dura}`)
      assert.equal(new Set(suyas).size, suyas.length)
      if (['mapa', 'cronologia', 'preguntas'].includes(tratamientos[j]))
        assert.deepEqual(
          suyas,
          [...suyas].sort((a, b) => a - b)
        )
    }
  } finally {
    h.borrar()
  }
})

test('crimen: la cámara no para mientras se lee, y las preguntas del cierre se escriben con la voz', () => {
  for (const [cual, formato] of [
    ['corta', 'vertical'],
    ['larga', 'horizontal']
  ] as const) {
    const h = caso(cual)
    try {
      const { doc, camara, t, entra, tratamientos } = armada(h.dir, formato)
      // En cada parada larga, la cámara se acerca a paso parejo: sin frenar al llegar ni al irse.
      const paradas = camara.filter(([a, b, de, va]) => b - a > 1.2 && de[0] === va[0] && de[1] === va[1])
      assert.ok(paradas.length > 5)
      for (const [a, b, de, va, curva] of paradas) {
        assert.equal(curva, 'none', `de ${a} a ${b}`)
        const ritmo = (va[2] / de[2] - 1) / (b - a)
        assert.ok(ritmo > 0.0195 || va[2] / de[2] > 1.099, `de ${a} a ${b}: ${ritmo} por segundo`)
      }
      const anima = (id: string) => {
        const r = doc.js.split('\n').find((x) => x.startsWith(`tl.fromTo("#${id}",`))
        const [, dura, cuando] = /duration:([\d.]+)[^}]*\},([\d.]+)\);$/.exec(r ?? '') ?? []
        return { r, dura: Number(dura), t: Number(cuando) }
      }
      const j = tratamientos.indexOf('preguntas')
      const hojas = doc.clips.filter((c) => c.f0 >= t[j][0] * 30 - 1 && /exp-pluma/.test(c.html))
      assert.equal(hojas.length, entra[j]?.length)
      for (const [n, c] of hojas.entries()) {
        const palabras = [...c.html.matchAll(/<span id="(\w+)">/g)].map((x) => anima(x[1]))
        assert.ok(palabras.length >= 3 && palabras.every((x) => x.r?.includes('opacity:0')))
        for (const [k, x] of palabras.slice(1).entries()) {
          const pausa = x.t - palabras[k].t
          assert.ok(pausa >= 0 && pausa < 1.5, `pregunta ${n + 1}: ${pausa} s entre dos palabras`)
        }
        const raya = anima(/class="exp-pluma" id="(\w+)"/.exec(c.html)?.[1] ?? '')
        const fin = palabras.at(-1)?.t ?? 99
        assert.ok(
          raya.t > fin && raya.t + raya.dura <= t[j][1],
          `${cual}, pregunta ${n + 1}: ${fin}, ${raya.t} + ${raya.dura} de ${t[j][1]}`
        )
      }
      // La ficha de una teoría se subraya hasta que llega su primera razón.
      const teoria = tratamientos.indexOf('teoria')
      const ficha = doc.clips.find((c) => Math.abs(c.f0 - t[teoria][0] * 30) <= 1 && /exp-pluma/.test(c.html))
      const raya = anima(/class="exp-pluma" id="(\w+)"/.exec(ficha?.html ?? '')?.[1] ?? '')
      assert.ok(raya.r && raya.t - t[teoria][0] < 1)
      assert.ok(raya.t + raya.dura > t[teoria][0] + Math.min(...(entra[teoria] ?? [99])) - 0.1)
    } finally {
      h.borrar()
    }
  }
})

test('crimen: en vertical, la última hora no toca el subtítulo ni se pega al borde con la cámara más cerca', () => {
  const h = caso('corta')
  try {
    const { doc, camara, t, tratamientos } = armada(h.dir, 'vertical')
    const [a, b] = t[tratamientos.indexOf('cronologia')]
    const cerca = vistas(camara, b - 0.4, b).sort((p, q) => q[2] - p[2])[0]
    const suyas = doc.clips.filter((c) => /exp-etiqueta/.test(c.html) && c.f0 >= a * 30 - 1 && c.f0 < b * 30)
    assert.ok(suyas.length >= 4)
    for (const c of suyas) {
      const [x, y, w, alto] = ['left', 'top', 'width', 'height'].map((k) =>
        Number(new RegExp(`${k}:(-?[\\d.]+)px`).exec(c.style ?? '')?.[1])
      )
      const [izq, arriba, ancho, largo] = enCuadro([x, y, w, alto], cerca, [1080, 1920])
      // El subtítulo empieza en el píxel 1.325.
      assert.ok(arriba + largo <= 1300, `baja hasta ${Math.round(arriba + largo)}`)
      assert.ok(izq + ancho <= 1045, `llega hasta ${Math.round(izq + ancho)} de 1080`)
    }
  } finally {
    h.borrar()
  }
})

test('crimen: en la larga la luz cambia de capítulo en capítulo, y la cámara nunca se queda quieta', () => {
  const h = caso('larga')
  try {
    const { doc, camara } = armada(h.dir, 'horizontal')
    const luces = doc.clips.flatMap((c) => /exp-lado-(\d)/.exec(c.html)?.[1] ?? [])
    assert.ok(new Set(luces).size >= 3, luces.join())
    for (const [desde, hasta, de, va] of camara)
      assert.ok(hasta - desde < 0.2 || de.some((x, i) => x !== va[i]), `quieta de ${desde} a ${hasta}`)
    // La mesa y lo que está por delante de ella se mueven con el mismo reloj: así no resbalan.
    const tramos = (id: string) => doc.js.split('\n').filter((r) => r.startsWith(`tl.fromTo("#${id}",`))
    assert.equal(tramos('mundo').length, camara.length)
    assert.equal(tramos('cerca').length, camara.length)
  } finally {
    h.borrar()
  }
})

test('crimen: sospechoso, acusado, condenado y absuelto se leen distintos', () => {
  const r = python('import expediente, revisar\nprint(json.dumps([expediente.LETREROS, list(revisar.PERSONAS)]))') as [
    Record<string, Record<string, string>>,
    string[]
  ]
  for (const [idioma, letreros] of Object.entries(r[0]))
    assert.equal(new Set(r[1].map((e) => letreros[e])).size, r[1].length, idioma)
})

test('crimen: cada formato se compone para sí, no es el otro recortado', () => {
  const h = caso('larga')
  try {
    conDatos(h.dir, (d) => Object.assign(d, { version: 'larga' }))
    const sitios = (f: Formato) =>
      armada(h.dir, f)
        .doc.clips.filter((c) => c.pieza === 'tarjeta')
        .map((c) => c.style)
    const [v, a] = [sitios('vertical'), sitios('horizontal')]
    for (const s of v) if (s !== 'inset:0') assert.ok(!a.includes(s), s)
  } finally {
    h.borrar()
  }
})

test('crimen: una imagen que solo ilustra no lleva letrero, en ninguna forma', () => {
  for (const forma of ['plena', 'mesa', 'lupa'])
    for (const formato of ['vertical', 'horizontal'] as const) {
      const h = caso('larga', (dir) =>
        conDatos(dir, (d) => {
          const suyas = d.momentos.filter((x) => 'foto' in x || 'clip' in x)
          for (const m of suyas) {
            delete m.fecha
            delete m.lugar
            m.ilustra = true
            // Solo una en la mesa: las demás llenan el cuadro, que la larga lo pide.
            if ('foto' in m) m.forma = m === suyas.find((x) => 'foto' in x) ? forma : 'plena'
          }
        })
      )
      try {
        const { doc, tratamientos } = armada(h.dir, formato)
        assert.ok(tratamientos.includes('foto') && tratamientos.includes('clip'))
        assert.doesNotMatch(JSON.stringify(doc), /ilustrativ|illustrative/i)
        assert.ok(!doc.clips.some((c) => c.html.includes('exp-etiqueta-foto')), `${forma} ${formato}`)
      } finally {
        h.borrar()
      }
    }
})

test('crimen: los papeles compuestos y los croquis se dicen en FUENTES.md, no en el video', () => {
  const h = caso('larga')
  try {
    python(
      `import caso, revisar
dir = Path(sys.argv[1])
caso.anotar_dibujado(dir, revisar.revisar(dir)[0]["momentos"])
print("[]")`,
      h.dir
    )
    const fuentes = leer(h.dir, 'FUENTES.md')
    assert.match(
      fuentes,
      /\n## Documentos compuestos\n\n.+\n\n- La Llanura: Un sello entero.+\n- Compañía del Sur: Inventario de carga\n/
    )
    assert.match(fuentes, /\n## Croquis\n\n.+sin escala\.\n\n- El vagón 4\n$/)
  } finally {
    h.borrar()
  }
})

test('crimen: hay cuatro aspectos o más, cada uno con sus letras, y en todos se lee', () => {
  const r = python('import aspecto\nprint(json.dumps([aspecto.EPOCAS, aspecto.COLORES]))') as Record<
    string,
    Record<string, string>
  >[]
  const [epocas, colores] = r
  assert.ok(Object.keys(epocas).length >= 4 && Object.keys(colores).length >= 4)
  assert.equal(new Set(Object.values(epocas).map((e) => `${e.titulo} ${e.texto}`)).size, Object.keys(epocas).length)
  assert.equal(new Set(Object.values(epocas).map((e) => e.musica)).size, Object.keys(epocas).length)
  const luz = (c: string) => {
    const [x, y, z] = [1, 3, 5].map((i) => {
      const v = Number.parseInt(c.slice(i, i + 2), 16) / 255
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * x + 0.7152 * y + 0.0722 * z
  }
  const contraste = (a: string, b: string) => {
    const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m)
    return (x + 0.05) / (y + 0.05)
  }
  for (const [n, c] of Object.entries(colores)) {
    const pares: [string, string, number][] = [
      ['letra', 'mesa', 7],
      ['tinta', 'papel', 7],
      ['pluma', 'papel', 4.5],
      ['sobre', 'acento', 4.5],
      ['acento', 'mesa', 4.5]
    ]
    for (const [a, b, pide] of pares)
      assert.ok(contraste(c[a], c[b]) >= pide, `${n}: ${a} sobre ${b}, ${contraste(c[a], c[b]).toFixed(2)}`)
    assert.ok(contraste(c.vivo, '#0b0b0c') >= 7, `${n}: la palabra que se dice`)
  }
})

test('crimen: con cada época el mismo caso cambia de letras y de mesa, y todo sigue cabiendo', () => {
  const h = caso('corta')
  try {
    const epocas = python('import aspecto\nprint(json.dumps(list(aspecto.EPOCAS)))') as string[]
    const vistas = epocas.map((e) => {
      const { doc } = armada(h.dir, 'vertical', e)
      for (const c of doc.clips)
        for (const [, tam] of c.html.matchAll(/font-size:(\d+)px/g))
          assert.ok(Number(tam) >= 40, `${e} ${c.id}: ${tam} px`)
      assert.ok((doc.css.match(/@font-face \{ font-family: "Exp /g) ?? []).length <= 2, `${e}: más de dos familias`)
      return `${/--exp-titulo:"([^"]+)"/.exec(doc.css)?.[1]} ${/exp-luz-(\w+)/.exec(JSON.stringify(doc.clips))?.[1]}`
    })
    assert.equal(new Set(vistas).size, epocas.length)
  } finally {
    h.borrar()
  }
})

/* ---------- Lo que suena ---------- */

test('crimen: la música cambia con el caso, dura lo que el video, acaba en silencio y nunca pisa la del usuario', {
  skip: falta
}, () => {
  const h = caso('corta')
  try {
    const programa = `
import numpy as np, wave, caso
dir = Path(sys.argv[1])
datos = json.loads((dir / "expediente.json").read_text(encoding="utf-8"))
m = dir / "public" / "musica.wav"
def pon(**mas):
    caso.poner_musica(dir, {**datos, **mas}, 80.0, [(0.0, 0.45), (30.0, 1.0)])
    return caso.huella_de(m) if m.exists() else ""
a, b, c, d = pon(), pon(), pon(titulo="Otro caso"), pon(musica="piano")
with wave.open(str(m)) as w:
    x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels())[:, 0].astype(float)
fin, dura = float(np.abs(x[-2400:]).max()) / 32768, len(x) / 48000
salto, normal = float(np.abs(np.diff(x[48000 * 63:48000 * 65])).max()), float(np.abs(np.diff(x[:48000 * 62])).max())
nada = pon(musica="ninguno")
m.write_bytes(b"la del usuario")
suya = pon()
print(json.dumps([a == b, len({a, c, d}), bool(salto <= normal * 1.5), float(np.abs(x).max()) / 32768, round(dura, 1), fin, nada, m.read_bytes().decode()]))`
    const [igual, distintas, sinCorte, pico, dura, fin, nada, suya] = python(programa, h.dir)
    assert.deepEqual([igual, distintas, sinCorte, dura, nada, suya], [true, 3, true, 80, '', 'la del usuario'])
    assert.ok(fin < 0.01, `acaba en ${fin}`)
    assert.ok(pico > 0.1 && pico < 1, `pico ${pico}`)
  } finally {
    h.borrar()
  }
})

test('crimen: sin NumPy el caso se dibuja y suena con su voz, y dice qué falta y dónde se instala', {
  skip: hayFfmpeg ? false : 'sin FFmpeg'
}, () => {
  const h = caso('corta')
  try {
    const { doc } = armada(h.dir, 'vertical', '', "sys.modules['numpy'] = None")
    assert.ok(doc.clips.length > 100)
    const programa = `
sys.modules["numpy"] = None
import caso, shutil, subprocess, struct
dir = Path(sys.argv[1])
def lee(f):
    b = f.read_bytes()
    return [b[:8] == b"\\x89PNG\\r\\n\\x1a\\n", *struct.unpack(">II", b[16:24])]
t = dir / "public" / "assets" / "expediente" / "texturas"
voz = dir / "revision" / "prueba.wav"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=d=2", str(voz)], check=True)
pistas = caso.solo_la_voz(dir, voz, 3.0)
print(json.dumps([lee(t / "mesa.png"), lee(t / "papel.png"), pistas["voz"]["hasta"], pistas["sfx"], round(caso.duracion(dir / "public" / "sonido.wav"), 1), caso.SIN_NUMPY]))`
    const [mesa, papel, hasta, sfx, dura, dice] = python(programa, h.dir)
    assert.deepEqual([mesa, papel, hasta, sfx, dura], [[true, 256, 256], [true, 1, 1], 60, [], 3])
    assert.match(dice, /Falta NumPy.*Opciones → Tu equipo/)
  } finally {
    h.borrar()
  }
})

test('crimen: el plano se construye y las horas van por su camino, con lo que se halló', () => {
  const h = caso('corta')
  try {
    const { doc, tratamientos, t } = armada(h.dir, 'vertical')
    const de = (cual: string) => {
      const [a, b] = t[tratamientos.indexOf(cual)].map((s) => Math.round(s * 30))
      return doc.clips.filter((c) => c.f0 >= a - 1 && c.f0 < b - 1).map((c) => c.html)
    }
    const plano = de('plano').join('')
    for (const que of ['exp-m-canto', 'exp-m-hoja', 'exp-m-bajo', 'exp-m-oscuro', 'exp-de-bulto'])
      assert.ok(plano.includes(que), `el plano no lleva ${que}`)
    const horas = de('cronologia').join('')
    for (const que of ['exp-n-tejado', 'exp-n-nada', 'exp-reloj', 'exp-n-bombilla']) assert.ok(horas.includes(que), que)
    // Una teoría se cuenta con cosas de bulto, no con dibujos de trazo.
    assert.ok(!de('teoria').join('').includes('exp-carta-dibujo'))
  } finally {
    h.borrar()
  }
  type Plano = Record<'salas' | 'muebles' | 'marcas', object[]>
  const pieza = (ms: Momento[], cual: string) => ms.find((m) => cual in m)?.[cual] as Plano
  const malos: [(m: Momento[]) => void, RegExp][] = [
    [(ms) => Object.assign(pieza(ms, 'plano').salas[0], { suelo: 'lava' }), /`suelo` es madera/],
    [(ms) => Object.assign(pieza(ms, 'plano').muebles[0], { mueble: 'trono' }), /`mueble` es prensa/],
    [(ms) => Object.assign(pieza(ms, 'plano').marcas[0], { dibujo: 'trono' }), /marca 1: `dibujo` es/],
    [(ms) => Object.assign(pieza(ms, 'cronologia'), { camino: 'rio' }), /`camino` es hilo, calle, via/]
  ]
  for (const [rompe, dice] of malos) {
    const m = caso('corta', (d) => conDatos(d, (x) => rompe(x.momentos)))
    try {
      assert.match(revisa(m.dir).dice, dice)
    } finally {
      m.borrar()
    }
  }
})

test('crimen: el ambiente va de principio a fin y los efectos existen en el estilo', { skip: falta }, () => {
  const h = caso('corta')
  try {
    const { fx } = armada(h.dir, 'vertical')
    for (const n of new Set(fx)) assert.ok(existsSync(join(SKILL, 'sfx', `${n}.wav`)), n)
    const programa = `
import caso, ambiente
dir = Path(sys.argv[1])
datos = json.loads((dir / "expediente.json").read_text(encoding="utf-8"))
(dir / "work").mkdir(exist_ok=True)
c = caso.cues_del_lugar(dir, datos, 95)
print(json.dumps([[t for t, _, _ in c], ambiente.LUGAR_S, all(p.exists() for _, p, _ in c), len(caso.cues_del_lugar(dir, {**datos, "ambiente": "ninguno"}, 95))]))`
    const [desde, dura, estan, ninguno] = python(programa, h.dir) as [number[], number, boolean, number]
    assert.ok(estan)
    assert.equal(ninguno, 0)
    assert.equal(desde[0], 0)
    for (const [k, t] of desde.entries()) if (k) assert.ok(t < desde[k - 1] + dura, 'deja un hueco')
    assert.ok((desde.at(-1) ?? 0) + dura >= 95)
  } finally {
    h.borrar()
  }
})

/* ---------- El Editor y la carpeta ---------- */

type Fila = { id: string; capa?: string; texto: string; textos?: string[]; editable?: boolean }

test('crimen: el Editor trae cada texto, imagen y sonido del caso, y lo cambiado llega a la plantilla', {
  skip: hayFfmpeg ? false : 'sin FFmpeg'
}, async () => {
  const h = caso('corta')
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-crimen-'))
  const cards = [{ id: 'video-crimen', cwd: h.casa }] as unknown as Card[]
  const { api } = apiRecortes(
    app,
    () => cards,
    {} as Sessions,
    () => false,
    () => ''
  )
  const servidor = createServer(async (req, res) => {
    if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
  })
  const base = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  try {
    const { doc, fx } = armada(h.dir, 'vertical')
    mkdirSync(join(h.dir, 'public', 'sonido'), { recursive: true })
    const color = ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=108x192:r=30:d=2', '-pix_fmt', 'yuv420p']
    execFileSync('ffmpeg', [...color, join(h.dir, 'out', 'crimen-prueba.mp4')])
    const tono = join(h.dir, 'public', 'sonido', 'voz.wav')
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=0.4', tono])
    for (const s of ['musica', ...new Set(fx)])
      writeFileSync(join(h.dir, 'public', 'sonido', `${s}.wav`), readFileSync(tono))
    const url = `${base}/api/recortes?proyecto=${encodeURIComponent(h.dir)}`
    const d = await (await fetch(url)).json()
    const filas = [...d.textos, ...d.subtitulos] as Fila[]
    const letras = doc.clips.filter((c) => ['tarjeta', 'texto', 'subtitulo'].includes(c.pieza))
    for (const c of letras) assert.ok(filas.find((f) => f.id === c.id)?.editable, `${c.id} no está en el Editor`)
    assert.ok(d.textos.some((f: Fila) => f.capa === 'material' && f.texto.endsWith('taller.jpg')))
    const suena = JSON.stringify(d)
    for (const id of ['dec-voz', 'dec-musica', ...fx.map((_, k) => `dec-sfx-${k}`)])
      assert.ok(suena.includes(`"${id}"`), `sin la pista ${id}`)
    // El nombre del diario, cambiado como lo guarda el Editor.
    const hoja = d.textos.find((t: Fila) => t.textos?.includes('El Faro de Puerto Calma'))
    const textos = hoja.textos.map((x: string) => (x === 'El Faro de Puerto Calma' ? 'El Vigía' : x))
    const cambiadas = d.textos.map((t: Fila) => (t.id === hoja.id ? { ...t, textos, texto: textos.join(' ') } : t))
    const r = await fetch(`${base}/api/recortes`, {
      method: 'POST',
      body: JSON.stringify({
        proyecto: h.dir,
        recortes: { version: 2, clips: {}, textos: cambiadas, subtitulos: d.subtitulos }
      })
    })
    assert.equal(r.status, 200, await r.text())
    const { clips } = conCapas(doc.clips, JSON.parse(leer(h.dir, 'public/edicion.json')), doc.duracion)
    const nueva = piezasDeTexto(clips.find((c) => c.id === hoja.id)?.html ?? '')
    assert.ok(nueva.includes('El Vigía') && !nueva.includes('El Faro de Puerto Calma'))
  } finally {
    await new Promise((listo) => {
      servidor.close(listo)
      servidor.closeAllConnections()
    })
    rmSync(app, { recursive: true, force: true })
    h.borrar()
  }
})

test('crimen: el proyecto entregado queda limpio y conserva lo suyo', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-crimen-'))
  try {
    const queda = [
      'expediente.json',
      'fuentes/voz/voz.wav',
      'out/crimen-x.mp4',
      'public/musica.wav',
      'revision/musica.json'
    ]
    const sobra = [
      'out/_crimen-x.mp4',
      'out/partes/001.mp4',
      'out/tmp/a.js',
      'work/ambiente-lluvia.wav',
      'revision/mezcla.wav'
    ]
    for (const f of [...queda, ...sobra]) {
      mkdirSync(dirname(join(casa, f)), { recursive: true })
      writeFileSync(join(casa, f), 'x')
    }
    python('import caso\ncaso.limpiar(Path(sys.argv[1]))\nprint("[]")', casa)
    const hay = readdirSync(casa, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) =>
        join(f.parentPath, f.name)
          .slice(casa.length + 1)
          .replaceAll('\\', '/')
      )
    assert.deepEqual(hay.sort(), queda.sort())
    assert.ok(!existsSync(join(casa, 'work')))
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})
