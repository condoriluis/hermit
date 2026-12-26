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
    `sys.path[:0] = ${JSON.stringify([join(RAIZ, 'skills', 'video-base', 'scripts'), join(SKILL, 'scripts'), join(SKILL, 'components')])}`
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
    /momento 1 .*no está en H1: «47»/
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
    (d) => conDatos(d, (x) => Object.assign(de(x, 'tablero'), { tablero: ['nora', 'taller', 'llaves'] })),
    /tablero\.abel: ningún momento `tablero` la pone/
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
    'menos de siete tratamientos en una larga',
    'larga',
    (d) => conDatos(d, (x) => x.momentos.splice(4, 13)),
    /7 tratamientos|siete|tratamientos distintos/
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
cues = expediente.cues_de(mt)
fx = [{"src": f"sonido/{n}.wav", "desde": round(t * 30), "hasta": round(t * 30) + 10, "volumen": g} for t, n, g in cues]
sonido = {"voz": {"src": "sonido/voz.wav", "desde": 0, "hasta": round(total * 30), "volumen": 1},
          "musica": {"src": "sonido/musica.wav", "desde": 0, "hasta": round(total * 30), "volumen": 0.1}, "sfx": fx}
expediente.armar(mt, archivos, dir, formato, datos, total, subs, sonido)
print(json.dumps({"tratamientos": [revisar.tratamiento_de(m) for m in mt], "t": [[m["t0"], m["t1"]] for m in mt],
                  "fx": [n for _, n, _ in cues]}))
`
function armada(dir: string, formato: Formato, epoca = '') {
  const r = python(ARMAR, dir, formato, epoca) as { tratamientos: string[]; t: [number, number][]; fx: string[] }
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

/** Dónde va una capa: su `left`, `top`, `width` y `height`, en píxeles; null si llena el cuadro. */
function sitio(estilo: string) {
  if (/inset:0/.test(estilo)) return null
  const n = (k: string) => Number(new RegExp(`(?:^|;)${k}:(-?[\\d.]+)px`).exec(estilo)?.[1])
  return { x: n('left'), y: n('top'), w: n('width'), h: n('height') }
}

const suyas = (doc: Edicion, k: number) =>
  [...doc.clips, ...doc.videos].filter((c) => c.z >= 10 + k * 10 && c.z < 20 + k * 10)

for (const formato of ['vertical', 'horizontal'] as const)
  test(`crimen: cada tratamiento se compone en ${formato}, con cada texto en su caja y dentro del cuadro`, () => {
    const h = caso(formato === 'vertical' ? 'corta' : 'larga')
    try {
      const [ancho, alto] = CUADRO[formato]
      const { doc, tratamientos, t } = armada(h.dir, formato)
      assert.deepEqual([doc.ancho, doc.alto], [ancho, alto])
      // Los propios del estilo están todos; los de la larga, además, en los dos formatos de la guía.
      const propios = python('import revisar\nprint(json.dumps(revisar.PROPIOS))') as string[]
      for (const p of propios) assert.ok(tratamientos.includes(p), `falta ${p}`)
      for (const [k, que] of tratamientos.entries()) {
        const donde = `${que} (momento ${k + 1})`
        const capas = suyas(doc, k)
        // Lo suyo entra en su palabra, no después.
        assert.equal(Math.min(...capas.map((c) => c.f0)), Math.round(t[k][0] * 30), donde)
        const letras = capas.filter((c) => c.pieza === 'texto' || c.pieza === 'tarjeta')
        assert.ok(letras.length, `${donde}: sin letras`)
        for (const c of letras) {
          assert.ok(c.editable, `${donde}: ${c.id} no se puede editar`)
          const s = sitio(c.style)
          if (!s) continue
          const cabe = s.x >= 0 && s.y >= 0 && s.x + s.w <= ancho && s.y + s.h <= alto
          assert.ok(cabe, `${donde}: ${c.id} se sale (${c.style})`)
          // En vertical, lo de abajo es de la red: ahí no va ninguna letra.
          if (formato === 'vertical') assert.ok(s.y + s.h <= alto - 480, `${donde}: ${c.id} cae en la franja de abajo`)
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
      assert.ok(doc.clips.some((c) => c.cls === 'exp-layer'))
      // Cada renglón de la línea anima una sola cosa, por su id.
      for (const r of doc.js.split('\n').filter(Boolean)) assert.match(r, /^tl\.(set|fromTo)\("#[\w-]+/)
    } finally {
      h.borrar()
    }
  })

test('crimen: el tablero se va llenando: lo que ya estaba no se mueve, y una sospecha va punteada', () => {
  const h = caso('larga')
  try {
    const { doc, tratamientos } = armada(h.dir, 'horizontal')
    const tableros = tratamientos.flatMap((que, k) => (que === 'tablero' ? [suyas(doc, k)] : []))
    const nombres = tableros.map((capas) => capas.flatMap((c) => piezasDeTexto(c.html)))
    assert.ok(tableros.length >= 4)
    for (const [k, n] of nombres.entries())
      if (k) for (const antes of nombres[k - 1]) assert.ok(n.includes(antes), `«${antes}» desapareció`)
    const sitios = tableros.map((capas) =>
      capas
        .map((c) => c.html)
        .join('')
        .match(/left:-?\d+px;top:-?\d+px/g)
    )
    for (const s of sitios[0] ?? []) assert.ok(sitios.at(-1)?.includes(s), `${s} se movió`)
    assert.match(
      tableros
        .at(-1)
        ?.map((c) => c.html)
        .join('') ?? '',
      /exp-hilo exp-duda/
    )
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
      return `${/--exp-titulo:"([^"]+)"/.exec(doc.css)?.[1]} ${doc.clips.find((c) => /exp-mesa/.test(c.html))?.html}`
    })
    assert.equal(new Set(vistas).size, epocas.length)
  } finally {
    h.borrar()
  }
})

/* ---------- Lo que suena ---------- */

test('crimen: la música cambia con el caso, se repite sin corte y nunca pisa la del usuario', { skip: falta }, () => {
  const h = caso('corta')
  try {
    const programa = `
import numpy as np, wave, caso
dir = Path(sys.argv[1])
datos = json.loads((dir / "expediente.json").read_text(encoding="utf-8"))
m = dir / "public" / "musica.wav"
def pon(**mas):
    caso.poner_musica(dir, {**datos, **mas})
    return caso.huella_de(m) if m.exists() else ""
a, b, c, d = pon(), pon(), pon(titulo="Otro caso"), pon(musica="piano")
with wave.open(str(m)) as w:
    x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels())[:, 0].astype(float)
salto, normal = abs(x[0] - x[-1]), float(np.abs(np.diff(x)).max())
nada = pon(musica="ninguno")
m.write_bytes(b"la del usuario")
suya = pon()
print(json.dumps([a == b, len({a, c, d}), bool(salto <= normal * 1.5), float(np.abs(x).max()) / 32768, nada, m.read_bytes().decode()]))`
    const [igual, distintas, sinCorte, pico, nada, suya] = python(programa, h.dir)
    assert.deepEqual([igual, distintas, sinCorte, nada, suya], [true, 3, true, '', 'la del usuario'])
    assert.ok(pico > 0.1 && pico < 1, `pico ${pico}`)
  } finally {
    h.borrar()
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
  skip: falta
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
