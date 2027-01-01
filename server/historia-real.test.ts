import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import type { Card } from '../shared/types.ts'
import {
  conCapas,
  esSalida,
  huellaDeCapa,
  leerCaja,
  piezasDeTexto
} from '../skills/historia-real/plantilla/src/edicion.ts'
import { ESPERA } from '../web/src/navegador-de-prueba.ts'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * El estilo «Historia real» (issue 659): los nueve tratamientos en los dos formatos, lo que `--revisa` no deja pasar, los
 * capítulos, lo que el Editor puede cambiar y cómo queda la carpeta. Las dos historias de `pruebas-historia-real/` son
 * inventadas; no se genera voz ni imágenes ni se descarga nada.
 */

const RAIZ = join(import.meta.dirname, '..')
const SKILL = join(RAIZ, 'skills', 'historia-real')
const PRUEBAS = join(import.meta.dirname, 'pruebas-historia-real')
const CUADRO = { vertical: [1080, 1920], horizontal: [1920, 1080] } as const
const TRATAMIENTOS = ['capitulo', 'mapa', 'ano', 'documento', 'foto', 'clip', 'cifra', 'comparacion', 'frase']
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const sinNavegador = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const hayNumpy = spawnSync(rutaPython(), ['-I', '-c', 'import numpy']).status === 0
const falta = !hayFfmpeg ? 'sin FFmpeg' : !hayNumpy ? 'sin Python con numpy' : false

type Formato = keyof typeof CUADRO
type Momento = Record<string, unknown> & { palabra: string }
type Datos = { momentos: Momento[]; aspecto: Record<string, string> } & Record<string, unknown>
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
    `sys.path[:0] = ${JSON.stringify([join(SKILL, 'scripts'), join(SKILL, 'components'), join(RAIZ, 'skills', 'video-base', 'scripts')])}`
  ].join('\n')
  const salida = execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', `${cabeza}\n${programa}`, ...args], {
    encoding: 'utf8',
    maxBuffer: 1 << 26
  })
  return JSON.parse(salida.trim().split(/\r?\n/).at(-1) ?? 'null')
}

/** Una de las dos historias en una carpeta, con archivos vacíos en lugar de sus imágenes. */
function historia(cual: 'corta' | 'larga', cambia?: (dir: string) => void) {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-historia-'))
  const dir = join(casa, 'historia-prueba')
  execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', join(PRUEBAS, 'poner.py'), cual, dir, '--solo-texto'])
  mkdirSync(join(dir, 'fuentes', 'imagenes'), { recursive: true })
  for (const [, ruta] of leer(dir, 'fuentes/investigacion.md').matchAll(/- Imagen: (\S+)/g))
    writeFileSync(join(dir, ruta), '')
  cambia?.(dir)
  return { casa, dir, borrar: () => rmSync(casa, { recursive: true, force: true }) }
}

const leer = (dir: string, archivo: string) => readFileSync(join(dir, archivo), 'utf8').replaceAll('\r\n', '\n')
const cambiar = (dir: string, archivo: string, antes: string, despues: string) => {
  const texto = leer(dir, archivo)
  assert.ok(texto.includes(antes), `${archivo} ya no dice «${antes}»`)
  writeFileSync(join(dir, archivo), texto.replace(antes, despues))
}
const conDatos = (dir: string, f: (d: Datos) => void) => {
  const d = JSON.parse(leer(dir, 'momentos.json')) as Datos
  f(d)
  writeFileSync(join(dir, 'momentos.json'), JSON.stringify(d))
}

/** Lo que dice `hacer.py --revisa`, como lo corre el agente. */
function revisa(dir: string) {
  const r = spawnSync(
    rutaPython(),
    ['-I', '-B', '-X', 'utf8', join(SKILL, 'scripts', 'hacer.py'), '--en', dir, '--revisa'],
    {
      encoding: 'utf8'
    }
  )
  return { bien: r.status === 0, dice: `${r.stdout}${r.stderr}` }
}

test('historia real: las dos historias de prueba pasan la revisión', () => {
  for (const cual of ['corta', 'larga'] as const) {
    const h = historia(cual)
    try {
      const r = revisa(h.dir)
      assert.ok(r.bien, r.dice)
    } finally {
      h.borrar()
    }
  }
})

const INVESTIGACION = 'fuentes/investigacion.md'
// Lo que no puede salir: qué se rompe en la historia y qué tiene que decir la revisión.
const RECHAZA: [string, 'corta' | 'larga', (dir: string) => void, RegExp][] = [
  [
    'una cifra que no está en su hecho',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(x.momentos[1].cifra as object, { valor: 'De 3,900 a 140' })),
    /momento 2 .*no está en H1.*«3,900»/
  ],
  [
    'un punto de la gráfica que no está en su hecho',
    'corta',
    (d) =>
      conDatos(d, (x) =>
        Object.assign(x.momentos[8].cifra as object, {
          serie: [
            ['1940', 22],
            ['1961', 415]
          ]
        })
      ),
    /momento 9 .*«415» \(de la serie\)/
  ],
  [
    'un año sin decir de qué hecho sale',
    'corta',
    (d) => conDatos(d, (x) => delete x.momentos[3].hecho),
    /momento 4 .*no dice de qué `hecho` sale: «1931»/
  ],
  [
    'la fecha de una foto que no es la de su hecho',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(x.momentos[0], { fecha: 'Abril de 1978' })),
    /momento 1 .*«abr» \(el mes\)/
  ],
  [
    'una cita que no es la de la fuente',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(x.momentos[5], { frase: 'Una radio debería caber en un bolsillo' })),
    /momento 6 .*la frase, que es una cita/
  ],
  [
    'el titular de un documento cambiado',
    'corta',
    (d) =>
      conDatos(d, (x) =>
        Object.assign(x.momentos[2].documento as object, { titular: 'Se apagó la fábrica más grande' })
      ),
    /momento 3 .*el `titular`, que es una cita/
  ],
  [
    'un hecho con dos páginas del mismo sitio',
    'corta',
    (d) => cambiar(d, INVESTIGACION, 'https://archivo.example/albor/3', 'https://www.onda.example/otra'),
    /momento 4 .*H2 tiene una sola fuente/
  ],
  [
    'una acusación contada como un hecho',
    'corta',
    (d) => {
      cambiar(d, 'guion.md', 'Según la fiscalía, los directivos', 'Todos lo vieron: los directivos')
      conDatos(d, (x) => Object.assign(x.momentos[14], { palabra: 'Todos lo vieron' }))
    },
    /momento 15 .*H7 es una acusación/
  ],
  [
    'una persona viva sin decir si está probado',
    'corta',
    (d) => cambiar(d, INVESTIGACION, '- Dato: En 1966', '- Viva: sí\n- Dato: En 1966'),
    /H6: habla de una persona viva/
  ],
  [
    'un número dicho que no está en ningún hecho',
    'corta',
    (d) => cambiar(d, 'guion.md', 'que pesaran tanto', 'que pesaran 14 kilos'),
    /los subtítulos ponen en pantalla.*«14»/
  ],
  [
    'una imagen sin decir de quién es',
    'corta',
    (d) => cambiar(d, INVESTIGACION, '- Imagen: fuentes/imagenes/planta.jpg', '- Foto: fuentes/imagenes/planta.jpg'),
    /momento 8 .*no dice de quién es fuentes\/imagenes\/planta\.jpg/
  ],
  [
    'una imagen de archivo sin fecha ni lugar',
    'corta',
    (d) => conDatos(d, (x) => delete x.momentos[0].lugar),
    /momento 1 .*lleva `fecha` y `lugar`/
  ],
  [
    'dos tratamientos iguales seguidos',
    'corta',
    (d) => conDatos(d, (x) => x.momentos.splice(1, 3)),
    /momento 2 .*`foto` otra vez/
  ],
  [
    'lo mismo en pantalla demasiado tiempo',
    'corta',
    (d) => conDatos(d, (x) => x.momentos.splice(1, 2)),
    /momento 1 .*s \(estimados\) con lo mismo en pantalla/
  ],
  [
    'una historia sin su aspecto',
    'corta',
    (d) => conDatos(d, (x) => delete (x as Partial<Datos>).aspecto),
    /falta `aspecto`/
  ],
  ['la historia sin su error', 'corta', (d) => cambiar(d, 'guion.md', '## Error\n', ''), /en sus seis partes/],
  [
    'una pregunta de capítulo que nadie dice',
    'larga',
    (d) => conDatos(d, (x) => Object.assign(x.momentos[15], { pregunta: '¿Y quién pagó todo aquello?' })),
    /capítulo 2: su `pregunta` se dice antes de él/
  ],
  [
    'una larga sin capítulos',
    'larga',
    (d) => conDatos(d, (x) => x.momentos.splice(0, 99, ...x.momentos.filter((m) => !m.capitulo))),
    /la historia larga va en capítulos/
  ],
  [
    'capítulos en una corta',
    'corta',
    (d) =>
      conDatos(d, (x) =>
        Object.assign(x.momentos[3], {
          ano: undefined,
          que: undefined,
          hecho: undefined,
          capitulo: 'La cocina',
          pregunta: '¿Cómo empezó?'
        })
      ),
    /la historia corta no lleva capítulos/
  ]
]

for (const [que, cual, rompe, dice] of RECHAZA)
  test(`historia real: la revisión no deja pasar ${que}`, () => {
    const h = historia(cual, rompe)
    try {
      const r = revisa(h.dir)
      assert.ok(!r.bien, 'pasó')
      assert.match(r.dice, dice)
      assert.doesNotMatch(r.dice, /Traceback/)
    } finally {
      h.borrar()
    }
  })

test('historia real: el aspecto de una historia de al lado se avisa, y no para: puede ser una serie', () => {
  const h = historia('corta', (d) => {
    mkdirSync(join(dirname(d), 'historia-otra'))
    writeFileSync(join(dirname(d), 'historia-otra', 'momentos.json'), leer(d, 'momentos.json'))
  })
  try {
    const r = revisa(h.dir)
    assert.ok(r.bien, r.dice)
    assert.match(r.dice, /Aviso: aspecto: «historia-otra» ya lleva letra cartel con color oxido.*libres: /)
  } finally {
    h.borrar()
  }
})

test('historia real: con `aspecto_fijo` no avisa del aspecto de al lado, y sí del orden', () => {
  const h = historia('corta', (d) => {
    mkdirSync(join(dirname(d), 'historia-otra'))
    writeFileSync(join(dirname(d), 'historia-otra', 'momentos.json'), leer(d, 'momentos.json'))
    conDatos(d, (x) => Object.assign(x, { aspecto_fijo: true }))
  })
  try {
    const r = revisa(h.dir)
    assert.ok(r.bien, r.dice)
    assert.doesNotMatch(r.dice, /Aviso: aspecto/)
    assert.match(r.dice, /Aviso: orden/)
  } finally {
    h.borrar()
  }
})

test('historia real: un proyecto de antes, sin la marca de los hechos, sigue siendo estricto', () => {
  const FICHA = JSON.stringify({ name: 'historia-real' })
  for (const [rompe, dice] of [
    [(d: string) => rmSync(join(d, INVESTIGACION)), /✗ .*\n {2}falta fuentes\/investigacion\.md/],
    [(d: string) => writeFileSync(join(d, INVESTIGACION), 'Notas.'), /✗ [^]*no tiene hechos/],
    [(d: string) => cambiar(d, INVESTIGACION, '1931', '1932'), /✗ [^]*«1931»/]
  ] as [(d: string) => void, RegExp][]) {
    const h = historia('corta', (d) => {
      writeFileSync(join(d, 'package.json'), FICHA)
      rompe(d)
    })
    try {
      const r = revisa(h.dir)
      assert.ok(!r.bien, 'pasó')
      assert.match(r.dice.replaceAll('\r\n', '\n'), dice)
    } finally {
      h.borrar()
    }
  }
})

test('historia real: con `monetizar`, avisa del guion corto y para si la voz no dura de 65 a 90 s; a la larga no le toca', {
  skip: falta
}, () => {
  const h = historia('corta', (d) => conDatos(d, (x) => Object.assign(x, { monetizar: true })))
  const larga = historia('larga', (d) => conDatos(d, (x) => Object.assign(x, { monetizar: true })))
  const voz = (s: number) => {
    mkdirSync(join(h.dir, 'fuentes', 'voz'), { recursive: true })
    const args = [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `sine=r=8000:d=${s}`,
      join(h.dir, 'fuentes', 'voz', 'voz.wav')
    ]
    execFileSync('ffmpeg', args)
    return revisa(h.dir)
  }
  try {
    assert.match(revisa(h.dir).dice, /Aviso: el guion narra \d+ palabras/)
    const corta = voz(61)
    assert.ok(!corta.bien)
    assert.match(corta.dice, /dura 61\.03 s y para monetizar va de 65 a 90 s/)
    assert.ok(voz(71).bien)
    assert.match(revisa(larga.dir).dice, /`monetizar` es para la corta/)
  } finally {
    h.borrar()
    larga.borrar()
  }
})

test('historia real: las cifras se comparan por lo que valen, no por cómo se escriben', () => {
  const casos: [string, string, string[]][] = [
    ['3,500 obreros', 'Eran 3.500 obreros', []],
    ['3 500', 'Eran 3500', []],
    ['6.750 millones', 'debía 6,750 millones de dólares', []],
    ['6,750 mil', 'debía 6,750 millones', ['«6,750 mil»']],
    ['40 %', 'el 40 por ciento', []],
    ['1,5 millones', '1.5 millones', []],
    ['En 1998', 'En 1999', ['«1998»']],
    ['5 de mayo de 1998', 'el 5 mayo 1998', []],
    ['«se acabó»', 'dijo que se acabó', []],
    ['«se acabó todo»', 'dijo que se acabó', ['la cita «se acabó todo»']]
  ]
  const r = python(
    'from hechos import sin_respaldo\nprint(json.dumps([sin_respaldo(a, b) for a, b in json.loads(sys.argv[1])]))',
    JSON.stringify(casos.map(([a, b]) => [a, b]))
  )
  assert.deepEqual(
    r,
    casos.map((c) => c[2])
  )
})

/* ---------- El director: los nueve tratamientos, en los dos formatos ---------- */

const ARMAR = `
import revisar, director, nuevo
from momentos import tiempos_de_escenas
from subtitulos import grupos_de_lineas, palabras_tiempo
dir, formato = Path(sys.argv[1]), sys.argv[2]
leido, errores = revisar.revisar(dir)
assert not errores, errores
nuevo.piezas(dir)
seg = json.loads((dir / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
total = seg[-1]["end"] + 0.9
mt = tiempos_de_escenas(leido["momentos"], seg, total)
a = leido["datos"]["aspecto"]
if len(sys.argv) > 3:
    a = {**a, "letra": sys.argv[3]}
archivos = [[dir / str(i.get("foto", i.get("clip"))) for i in revisar.archivos_de(m)] for m in mt]
subs = grupos_de_lineas(palabras_tiempo(seg, 0.0), director.estilo_de_subtitulos(a), *revisar.FORMATOS[formato])
(dir / "src").mkdir(exist_ok=True)
fx = [{"src": f"sonido/{n}.wav", "desde": round(t * 30), "hasta": round(t * 30) + 10, "volumen": g} for t, n, g in director.cues_de(mt)]
sonido = {"voz": {"src": "sonido/voz.wav", "desde": 0, "hasta": round(total * 30), "volumen": 1},
          "musica": {"src": "sonido/musica.wav", "desde": 0, "hasta": round(total * 30), "volumen": 0.1}, "sfx": fx}
director.armar(mt, archivos, dir, formato, a, leido["hechos"], total, subs, sonido, "Prueba")
print(json.dumps({"tratamientos": [revisar.tratamiento_de(m) for m in mt], "t": [[m["t0"], m["t1"]] for m in mt], "fx": len(fx),
                  "capitulos": revisar.capitulos(mt, "Prueba")}))
`
function armada(dir: string, formato: Formato, letra?: string) {
  const r = python(ARMAR, dir, formato, ...(letra ? [letra] : [])) as {
    tratamientos: string[]
    t: [number, number][]
    fx: number
    capitulos: string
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

/** Dónde va una capa: su `left`, `top`, `width` y `height`, en píxeles; null si llena el cuadro. */
function sitio(estilo: string) {
  if (/inset:0/.test(estilo)) return null
  const n = (k: string) => Number(new RegExp(`(?:^|;)${k}:(-?[\\d.]+)px`).exec(estilo)?.[1])
  return { x: n('left'), y: n('top'), w: n('width'), h: n('height') }
}

for (const formato of ['vertical', 'horizontal'] as const)
  test(`historia real: los nueve tratamientos se componen en ${formato}, con cada texto en su caja y dentro del cuadro`, () => {
    const h = historia('larga')
    try {
      const [ancho, alto] = CUADRO[formato]
      const { doc, tratamientos, t } = armada(h.dir, formato)
      assert.deepEqual([doc.ancho, doc.alto], [ancho, alto])
      assert.deepEqual([...new Set(tratamientos)].sort(), [...TRATAMIENTOS].sort())
      // Las imágenes que solo ilustran van solas, sin ninguna letra.
      const { momentos } = JSON.parse(leer(h.dir, 'momentos.json')) as Datos
      const solas = new Set(momentos.flatMap((m, k) => (m.ilustra ? [k] : [])))
      for (const [k, que] of tratamientos.entries()) {
        const f0 = Math.round(t[k][0] * 30)
        const suyas = [...doc.clips, ...doc.videos].filter((c) => c.z >= 10 + k * 10 && c.z < 20 + k * 10)
        const donde = `${que} (momento ${k + 1})`
        assert.ok(suyas.length >= (solas.has(k) ? 1 : 2), `${donde}: sin capas`)
        // Algo suyo entra en su palabra, no después.
        assert.equal(Math.min(...suyas.map((c) => c.f0)), f0, donde)
        const letras = suyas.filter((c) => c.pieza === 'texto' || c.pieza === 'tarjeta')
        assert.equal(letras.length > 0, !solas.has(k), `${donde}: sus letras`)
        for (const c of letras) {
          assert.ok(c.editable, `${donde}: ${c.id} no se puede editar`)
          const s = sitio(c.style)
          if (!s) continue
          assert.ok(
            s.x >= 0 && s.y >= 0 && s.x + s.w <= ancho && s.y + s.h <= alto,
            `${donde}: ${c.id} se sale (${c.style})`
          )
          // En vertical, lo de abajo es de la red: ahí no va ninguna letra.
          if (formato === 'vertical') assert.ok(s.y + s.h <= alto - 480, `${donde}: ${c.id} cae en la franja de abajo`)
        }
        const imagenes = suyas.filter((c) => c.pieza === 'material').length
        const pide = { foto: 1, clip: 1, comparacion: 2 }[que] ?? 0
        assert.equal(imagenes, pide, `${donde}: sus imágenes`)
      }
      for (const c of doc.clips) {
        if (c.pieza === 'adorno')
          assert.ok(
            !c.html
              .replace(/<b [^>]*>\d+<\/b>/g, '')
              .replace(/<[^>]+>/g, '')
              .trim(),
            `${c.id}: un adorno con texto`
          )
        if (!c.editable) continue
        assert.deepEqual(sinCaja(c.html), [], `${c.id}: textos sin caja`)
        for (const [, v] of c.html.matchAll(/data-caja="([^"]*)"/g)) {
          const caja = leerCaja(v)
          assert.ok(caja && caja.ancho > 0 && caja.ancho <= ancho, `${c.id}: ${v}`)
        }
      }
    } finally {
      h.borrar()
    }
  })

type Anima = { sel: string; desde: Record<string, unknown>; vars: Record<string, unknown>; t: number }

/** Las animaciones de la línea de GSAP que escribió el director, sin GSAP. */
function animaciones(js: string): Anima[] {
  const tws: Anima[] = []
  const tl = {
    set: (sel: string, vars: Record<string, unknown>, t: number) => tws.push({ sel, desde: {}, vars, t }),
    fromTo: (sel: string, desde: Record<string, unknown>, vars: Record<string, unknown>, t: number) =>
      tws.push({ sel, desde, vars, t })
  }
  new Function('gsap', 'tl', js)({}, tl)
  return tws
}
const idDe = (a: Anima) => a.sel.split(/[\s,.:[]/)[0].slice(1)

test('historia real: tras cada barrido ya se ve lo del momento, y no solo el fondo', () => {
  for (const [cual, formato] of [
    ['corta', 'vertical'],
    ['larga', 'horizontal'],
    ['larga', 'vertical']
  ] as const) {
    const h = historia(cual)
    try {
      const { doc, tratamientos, t } = armada(h.dir, formato)
      const anima = animaciones(doc.js)
      let barridos = 0
      for (const [k, que] of tratamientos.entries()) {
        const suyas = doc.clips.filter((c) => c.z >= 10 + k * 10 && c.z < 20 + k * 10)
        const panel = suyas.find((c) => c.z === 10 + k * 10)
        if (!panel) continue
        barridos++
        const [t0] = t[k]
        const fin = t0 + 13 / 30
        const encima = suyas.filter((c) => c.z > 11 + k * 10)
        const seVe = (c: Capa) => {
          const ids = new Set([c.id, ...[...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])])
          const entran = anima.filter((a) => ids.has(idDe(a)) && a.desde.opacity === 0)
          // Cuánto lleva cada entrada al acabar el barrido (`power3.out`, la de los textos).
          const va = entran.map((a) => 1 - (1 - Math.min(1, Math.max(0, (fin - a.t) / Number(a.vars.duration)))) ** 3)
          return c.f0 / 30 <= fin && Math.max(...va, entran.length ? 0 : 1) >= 0.7
        }
        assert.ok(
          encima.some((c) => ['tarjeta', 'texto', 'material'].includes(c.pieza) && seVe(c)),
          `${cual} ${formato}: ${que} (momento ${k + 1}) sale vacío`
        )
        // Y se descubre con su suelo, ni antes ni después: el mismo recorte, contado desde donde está cada capa.
        const recorte = (c: Capa) => anima.find((a) => a.sel === `#${c.id}` && a.desde.clipPath)
        const suelo = suyas.find((c) => c.z === 11 + k * 10)
        const el = suelo && recorte(suelo)
        assert.ok(el)
        for (const c of encima) {
          const suyo = recorte(c)
          assert.ok(
            suyo && suyo.t === el.t && suyo.vars.duration === el.vars.duration,
            `${que}: ${c.id} no va con el barrido`
          )
        }
      }
      assert.ok(barridos > 8)
    } finally {
      h.borrar()
    }
  }
})

test('historia real: las barras y los puntos de una gráfica crecen desde su sitio, no desde fuera', () => {
  const h = historia('larga')
  try {
    for (const formato of ['vertical', 'horizontal'] as const) {
      const { doc } = armada(h.dir, formato)
      const anima = animaciones(doc.js)
      let barras = 0
      for (const c of doc.clips) {
        const eje = Number(/class="his-base" d="M[\d.]+ ([\d.]+)H/.exec(c.html)?.[1])
        for (const [, id, x, y, alto] of c.html.matchAll(
          /<rect id="([^"]+)" class="his-barra[^"]*" x="(\d+)" y="(\d+)" width="\d+" height="(\d+)"/g
        )) {
          barras++
          assert.ok(Math.abs(Number(y) + Number(alto) - eje) <= 1, `${id} no se apoya en el eje`)
          const crece = anima.find((a) => a.sel === `#${id}`)
          assert.equal(crece?.desde.svgOrigin, `${x} ${eje}`)
        }
        // Dentro de un dibujo, GSAP cuenta `transform-origin` desde la pieza, no desde el dibujo.
        for (const [svg] of c.html.matchAll(/<svg viewBox[\s\S]*?<\/svg>/g))
          assert.doesNotMatch(svg, /transform-origin/)
      }
      assert.ok(barras > 8)
    }
  } finally {
    h.borrar()
  }
})

/** El contraste de dos colores [r, g, b], como lo mide la norma. */
const medir = (a: number[], b: number[]) => {
  const luz = (c: number[]) => {
    const [r, g, z] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * z
  }
  const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

/** Unas letras puestas sobre lo que sea, y en la imagen que sale, su color contra el que tienen justo encima. */
async function contrastes(page: import('playwright-core').Page, html: string, letras: string) {
  await page.setContent(html)
  await page.evaluate(() => Promise.all([...document.images].map((im) => im.decode().catch(() => null))))
  const foto = (await page.screenshot()).toString('base64')
  return page.evaluate(
    async ([src, donde]) => {
      const im = new Image()
      im.src = `data:image/png;base64,${src}`
      await im.decode()
      const lienzo = new OffscreenCanvas(im.width, im.height)
      const c = lienzo.getContext('2d')
      c?.drawImage(im, 0, 0)
      return [...document.querySelectorAll<HTMLElement>(donde)].map((el) => {
        const r = el.getBoundingClientRect()
        const punto = c?.getImageData(Math.round(r.left + r.width / 2), Math.round(r.top + 2), 1, 1).data ?? []
        const letra = (getComputedStyle(el).color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
        return { texto: el.textContent ?? '', letra, detras: [...punto].slice(0, 3) }
      })
    },
    [foto, letras] as const
  )
}

test('historia real: el subtítulo se lee con 4,5:1 o más sobre una foto, un papel y el barrido, también la palabra que se dice', {
  skip: sinNavegador
}, async () => {
  const h = historia('corta')
  const navegador = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  try {
    const colores = python('import aspecto\nprint(json.dumps(aspecto.COLORES))') as Record<
      string,
      Record<string, string>
    >
    const page = await navegador.newPage({ viewport: { width: 1080, height: 1920 } })
    page.setDefaultTimeout(ESPERA)
    await page.addInitScript('globalThis.__name = (f) => f')
    let medidos = 0
    for (const [color, c] of Object.entries(colores)) {
      conDatos(h.dir, (d) => Object.assign(d.aspecto, { color }))
      const { doc } = armada(h.dir, 'vertical')
      const capa = doc.clips.find((x) => x.pieza === 'subtitulo' && (x.html.match(/class="w"/g)?.length ?? 0) > 2)
      assert.ok(capa)
      const dicho = capa.html.replace('class="w"', 'class="w on"')
      const css = doc.css.replace(/@font-face \{[^}]*\}/g, '')
      for (const detras of [c.acento, c.fondo, c.papel, '#ffffff', '#000000']) {
        const html = `<style>${css}</style><body style="margin:0"><div class="his-frame" style="width:1080px;height:1920px;background:${detras}">${dicho}</div>`
        for (const m of await contrastes(page, html, '.his-subtitulo .w')) {
          medidos++
          const hay = medir(m.letra, m.detras)
          assert.ok(hay >= 4.5, `${color}, «${m.texto}» sobre ${detras}: ${hay.toFixed(2)}:1`)
        }
      }
      // Ningún momento le cambia el aspecto a mitad de camino.
      assert.ok(!animaciones(doc.js).some((a) => String(a.vars.className ?? '').startsWith('his-')))
    }
    assert.ok(medidos > 130)
  } finally {
    await navegador.close()
    h.borrar()
  }
})

test('historia real: el mapa, las frases y las portadas de capítulo se mueven de principio a fin, y cada nombre va con su punto', () => {
  for (const [cual, formato] of [
    ['corta', 'vertical'],
    ['corta', 'horizontal'],
    ['larga', 'vertical'],
    ['larga', 'horizontal']
  ] as const) {
    const h = historia(cual)
    try {
      const [ancho] = CUADRO[formato]
      const { doc, tratamientos, t } = armada(h.dir, formato)
      const anima = animaciones(doc.js)
      for (const [k, que] of tratamientos.entries()) {
        if (!['mapa', 'frase', 'capitulo'].includes(que)) continue
        const donde = `${cual} ${formato}, ${que} (${t[k][0]} s)`
        const suyas = doc.clips.filter((c) => c.z >= 10 + k * 10 && c.z < 20 + k * 10)
        const camaras = anima.filter(
          (a) =>
            suyas.some((c) => a.sel === `#${c.id} ${que === 'mapa' ? '.his-camara' : '.his-columna'}`) &&
            a.vars.ease === 'none' &&
            a.vars.scale !== undefined
        )
        // En una portada de capítulo, el número y el título.
        if (que === 'capitulo') assert.equal(camaras.length, 2, `${donde}: algo no se mueve`)
        const cam = camaras[0]
        assert.ok(cam, `${donde}: sin cámara`)
        assert.ok(cam.t <= t[k][0] + 0.05 && cam.t + Number(cam.vars.duration) >= t[k][1] - 0.05, `${donde}: se para`)
        const s = Number(cam.vars.scale)
        // Lo que se mueve el borde del dibujo o del texto en un segundo: se nota.
        assert.ok(((s - 1) * ancho) / 2 / Number(cam.vars.duration) >= 3, `${donde}: ${s} casi no se nota`)
        if (que !== 'mapa') continue
        const [ox, oy] = (String(cam.desde.transformOrigin).match(/[-\d.]+/g) ?? []).map(Number)
        const pines = suyas.flatMap((c) => [...c.html.matchAll(/his-pin" cx="([-\d.]+)" cy="([-\d.]+)"/g)])
        const nombres = suyas.filter((c) => /his-lugar/.test(c.html))
        assert.equal(nombres.length, pines.length)
        for (const [n, c] of nombres.entries()) {
          const va = anima.find((a) => a.sel === `#${c.id} .his-columna`)
          assert.ok(va && va.t === cam.t && va.vars.duration === cam.vars.duration && va.vars.ease === 'none', donde)
          assert.ok(
            Math.abs(Number(va.vars.x) - (Number(pines[n][1]) - ox) * (s - 1)) < 1,
            `${donde}: se aparta de su punto`
          )
          assert.ok(
            Math.abs(Number(va.vars.y) - (Number(pines[n][2]) - oy) * (s - 1)) < 1,
            `${donde}: se aparta de su punto`
          )
          const b = sitio(c.style)
          assert.ok(
            b && b.x + Number(va.vars.x) >= 30 && b.x + b.w + Number(va.vars.x) <= ancho - 30,
            `${donde}: un nombre se sale`
          )
        }
      }
    } finally {
      h.borrar()
    }
  }
})

test('historia real: detrás de cada frase hay una foto en movimiento, la del cierre es la del arranque, y la letra se lee', {
  skip: sinNavegador
}, async () => {
  const h = historia('corta')
  const navegador = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  try {
    const page = await navegador.newPage({ viewport: { width: 1080, height: 1920 } })
    page.setDefaultTimeout(ESPERA)
    await page.addInitScript('globalThis.__name = (f) => f')
    const colores = Object.keys(python('import aspecto\nprint(json.dumps(aspecto.COLORES))'))
    const liso = (c: string) =>
      `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="16"><rect width="9" height="16" fill="${c}"/></svg>`)}`
    for (const color of colores) {
      conDatos(h.dir, (d) => Object.assign(d.aspecto, { color }))
      const { doc, tratamientos } = armada(h.dir, 'vertical')
      const anima = animaciones(doc.js)
      const css = doc.css.replace(/@font-face \{[^}]*\}/g, '')
      for (const [k, que] of tratamientos.entries()) {
        if (que !== 'frase') continue
        const suyas = doc.clips.filter((c) => c.z > 10 + k * 10 && c.z < 20 + k * 10)
        const img = /class="his-nitida"><img id="(\w+)"(?: data-nitida="[^"]+")? src="([^"]+)"/.exec(
          suyas.map((c) => c.html).join('')
        )
        assert.ok(img, `${color}: una frase sin foto detrás`)
        assert.ok(
          anima.some((a) => a.sel === `#${img[1]}` && a.vars.scale !== a.desde.scale),
          'la foto no se mueve'
        )
        if (k === tratamientos.length - 1) assert.match(img[2], /fabrica\.jpg$/)
        // Con la peor foto posible, toda blanca o toda negra.
        for (const foto of ['#ffffff', '#000000']) {
          const capas: string = suyas
            .map((c) => `<div class="his-layer" style="${c.style}">${c.html.replace(img[2], liso(foto))}</div>`)
            .join('')
          const html: string = `<style>${css}</style><body style="margin:0"><div class="his-frame" style="width:1080px;height:1920px">${capas}</div>`
          for (const m of await contrastes(page, html, '.his-frase, .his-idea, .his-credito')) {
            const hay = medir(m.letra, m.detras)
            assert.ok(hay >= 4.5, `${color}, «${m.texto}» sobre una foto ${foto}: ${hay.toFixed(2)}:1`)
          }
        }
      }
    }
  } finally {
    await navegador.close()
    h.borrar()
  }
})

test('historia real: ninguna letra baja de 40 px, tampoco la fuente', () => {
  const h = historia('larga')
  try {
    for (const formato of ['vertical', 'horizontal'] as const)
      for (const letra of ['prensa', 'cartel', 'maquina', 'titular']) {
        const { doc } = armada(h.dir, formato, letra)
        for (const c of doc.clips)
          for (const [, tam] of c.html.matchAll(/font-size:(\d+)px/g))
            assert.ok(Number(tam) >= 40, `${letra} ${formato} ${c.id}: ${tam} px`)
      }
    assert.match(readFileSync(join(SKILL, 'assets', 'tokens.css'), 'utf8'), /\.his-pista b \{[^}]*400 40px/)
  } finally {
    h.borrar()
  }
})

test('historia real: una imagen que solo ilustra no lleva letrero, y la copia queda en el medio', () => {
  for (const forma of ['plena', 'copia'])
    for (const formato of ['vertical', 'horizontal'] as const) {
      const h = historia('larga', (dir) =>
        conDatos(dir, (d) => {
          for (const m of d.momentos.filter((x) => 'foto' in x || 'clip' in x)) {
            delete m.fecha
            delete m.lugar
            m.ilustra = true
            if ('foto' in m) m.forma = forma
          }
        })
      )
      try {
        const { doc, tratamientos, t } = armada(h.dir, formato)
        assert.doesNotMatch(JSON.stringify(doc), /ilustrativ|illustrative|his-ilustra/i)
        const suyas = t.filter((_, k) => ['foto', 'clip'].includes(tratamientos[k]))
        assert.ok(suyas.length >= 3)
        for (const [t0, t1] of suyas)
          for (const c of doc.clips.filter((x) => x.f0 >= t0 * 30 - 1 && x.f1 <= t1 * 30 + 1 && x.pieza === 'tarjeta'))
            assert.deepEqual(piezasDeTexto(c.html), [], `${forma} ${formato} ${c.id}`)
        const copias = doc.clips.flatMap((c) => [
          ...c.html.matchAll(/class="his-copia"[^>]*left:(\d+)px;top:\d+px;width:(\d+)px/g)
        ])
        assert.equal(copias.length > 0, forma === 'copia')
        for (const [, x, w] of copias) assert.ok(Math.abs(Number(x) + Number(w) / 2 - doc.ancho / 2) <= 1)
      } finally {
        h.borrar()
      }
    }
})

test('historia real: un lugar solo en el mapa lleva su país debajo, resaltado, y se puede decir otro o ninguno', () => {
  const h = historia('larga')
  try {
    const nombres = (pais?: string | boolean) => {
      conDatos(h.dir, (d) => {
        for (const m of d.momentos) {
          const lugares = (m.mapa as { lugares: Record<string, unknown>[] } | undefined)?.lugares
          if (lugares?.length === 1) Object.assign(lugares[0], { pais })
        }
      })
      return armada(h.dir, 'horizontal')
        .doc.clips.filter((c) => /his-lugar/.test(c.html))
        .map((c) => piezasDeTexto(c.html).join(' / '))
    }
    assert.ok(nombres().includes('Maldonado / Uruguay'), nombres().join(', '))
    assert.ok(nombres('Banda Oriental').includes('Maldonado / Banda Oriental'))
    assert.ok(nombres(false).includes('Maldonado'))
    // En una ruta van solos: dicen de dónde a dónde.
    assert.ok(nombres().includes('Montevideo'))
    assert.equal(armada(h.dir, 'horizontal').doc.clips.filter((c) => /his-pais-solo" d="M/.test(c.html)).length, 1)
  } finally {
    h.borrar()
  }
})

test('historia real: cada formato se compone para sí, no es el otro recortado', () => {
  const h = historia('corta')
  try {
    const sitios = (f: Formato) =>
      armada(h.dir, f)
        .doc.clips.filter((c) => c.pieza === 'tarjeta')
        .map((c) => c.style)
    const [v, a] = [sitios('vertical'), sitios('horizontal')]
    assert.equal(v.length, a.length)
    for (const [k, s] of v.entries()) if (s !== 'inset:0') assert.notEqual(s, a[k])
  } finally {
    h.borrar()
  }
})

test('historia real: ninguna letra de ningún aspecto es más ancha que su caja', {
  skip: spawnSync(rutaPython(), ['-I', '-c', 'import PIL']).status !== 0 && 'sin Pillow'
}, () => {
  const malos = python(`
import aspecto, director
fuera = []
for nombre, letra in aspecto.LETRAS.items():
    for texto in ("Internacionalización de la electrodomesticación", "De 3,200 a 140", "9 de noviembre de 1923", "EL FERROCARRIL TRANSCONTINENTAL"):
        for clase, ancho, tam in (("titulo", 860, 164), ("titulo", 640, 230), ("texto", 660, 62)):
            visto = texto.upper() if clase == "titulo" and letra["mayus"] else texto
            t = director.letra_que_cabe(visto, letra[clase], tam, ancho, 3)
            mide = director._medidor(letra[clase], t)
            fuera += [f"{nombre} {clase}: {p}" for p in visto.split() if mide(p) > ancho]
print(json.dumps(fuera))`)
  assert.deepEqual(malos, [])
})

test('historia real: en cada aspecto se lee la letra sobre su fondo', () => {
  const colores = python('import aspecto\nprint(json.dumps(aspecto.COLORES))') as Record<string, Record<string, string>>
  const luz = (c: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = Number.parseInt(c.slice(i, i + 2), 16) / 255
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contraste = (a: string, b: string) => {
    const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m)
    return (x + 0.05) / (y + 0.05)
  }
  assert.ok(Object.keys(colores).length >= 6)
  for (const [n, c] of Object.entries(colores)) {
    assert.ok(contraste(c.letra, c.fondo) >= 7, `${n}: letra`)
    assert.ok(contraste(c.tinta, c.papel) >= 7, `${n}: tinta`)
    assert.ok(contraste(c.sobre, c.acento) >= 4.5, `${n}: sobre el acento, ${contraste(c.sobre, c.acento).toFixed(2)}`)
    assert.ok(
      contraste(c.acento, c.fondo) >= 3,
      `${n}: el acento, que va en letras grandes, ${contraste(c.acento, c.fondo).toFixed(2)}`
    )
  }
})

test('historia real: dos historias con otra letra no comparten composición', () => {
  const h = historia('corta')
  try {
    const de = (letra: string) => {
      const { doc } = armada(h.dir, 'vertical', letra)
      return { html: doc.clips.map((c) => c.html).join('\n'), css: doc.css }
    }
    const [cartel, prensa] = [de('cartel'), de('prensa')]
    assert.match(cartel.html, /align-items:flex-start/)
    assert.match(prensa.html, /align-items:center/)
    assert.match(cartel.html, /his-rotulo-bloque/)
    assert.match(prensa.html, /his-rotulo-limpio/)
    assert.match(cartel.css, /--his-titulo:"His Anton"/)
    assert.match(prensa.css, /--his-titulo:"His Playfair Display"/)
  } finally {
    h.borrar()
  }
})

test('historia real: el subtítulo no repite la frase que ya está escrita en grande', () => {
  const h = historia('corta')
  try {
    const { doc, tratamientos, t } = armada(h.dir, 'vertical')
    const dichos = doc.clips
      .filter((c) => c.pieza === 'subtitulo')
      .map((c) => ({ f0: c.f0, texto: piezasDeTexto(c.html).join(' ') }))
    assert.ok(dichos.some((d) => d.texto.startsWith('En marzo de 1978')))
    const ultima = Math.round(t[tratamientos.lastIndexOf('frase')][0] * 30)
    const suyos = dichos.filter((d) => d.f0 >= ultima).map((d) => d.texto)
    // «No la mató una radio mejor: la mató un informe sin abrir», con lo segundo en pantalla.
    assert.ok(suyos.join(' ').startsWith('No la mató una radio mejor'), suyos.join(' '))
    assert.doesNotMatch(suyos.join(' '), /sin abrir/)
  } finally {
    h.borrar()
  }
})

/* ---------- Los capítulos ---------- */

test('historia real: los capítulos llevan el segundo en que entran, y el primero es 0:00', () => {
  const h = historia('larga')
  try {
    const { capitulos, tratamientos, t } = armada(h.dir, 'horizontal')
    const reloj = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
    const suyos = t.filter((_, k) => tratamientos[k] === 'capitulo').map(([t0]) => reloj(t0))
    assert.equal(capitulos, `0:00 Prueba\n${suyos[0]} El relojero\n${suyos[1]} La cuenta pendiente\n`)
  } finally {
    h.borrar()
  }
})

test('historia real: con la voz de verdad se vuelve a medir el ritmo, el largo y cada capítulo', () => {
  const programa = `
import revisar
def m(*xs):
    t, fuera = 0, []
    for que, dura in xs:
        fuera.append({"palabra": que, que: "x", "t0": t, "t1": t + dura}); t += dura
    return fuera, t
def de(version, *xs):
    mt, total = m(*xs)
    return revisar.ritmo_de_la_voz(mt, version, total, revisar.rango({}, version))
print(json.dumps([de("corta", *[("foto", 4), ("mapa", 4)] * 10), de("corta", ("foto", 7), *[("foto", 4), ("mapa", 4)] * 9),
                  de("corta", *[("foto", 4), ("mapa", 4)] * 20), de("larga", *([("capitulo", 6)] + [("foto", 6), ("mapa", 6)] * 7) * 6),
                  de("larga", *([("capitulo", 6)] + [("foto", 6), ("mapa", 6)] * 13) * 4),
                  de("larga", *([("capitulo", 6)] + [("foto", 6), ("mapa", 6)] * 3) * 13),
                  revisar.capitulos([{"palabra": "a", "capitulo": "Uno", "pregunta": "¿?", "t0": 3725.9}], "Todo")]))`
  const [bien, lenta, larga, buena, capituloLargo, capituloCorto, lista] = python(programa)
  assert.deepEqual([bien, buena], [[], []])
  assert.match(lenta.join('\n'), /momento 1 .*7\.0 s de voz/)
  assert.match(larga.join('\n'), /la voz dura 160 s/)
  assert.match(capituloLargo.join('\n'), /capítulo 1: 162 s/)
  assert.match(capituloCorto.join('\n'), /capítulo 1: 42 s/)
  assert.equal(lista, '0:00 Todo\n1:02:05 Uno\n')
})

/* ---------- El Editor ---------- */

async function editor(casa: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-historia-'))
  const cards = [{ id: 'historia-real', cwd: casa }] as unknown as Card[]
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
  return {
    base,
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

type Fila = { id: string; capa?: string; texto: string; textos?: string[]; editable?: boolean }

test('historia real: el Editor trae cada texto, subtítulo, imagen y sonido, y lo cambiado llega a la plantilla', {
  skip: falta
}, async () => {
  const h = historia('corta')
  const p = await editor(h.casa)
  try {
    const { doc, fx } = armada(h.dir, 'vertical')
    mkdirSync(join(h.dir, 'out'), { recursive: true })
    mkdirSync(join(h.dir, 'public', 'sonido'), { recursive: true })
    const color = ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=108x192:r=30:d=2', '-pix_fmt', 'yuv420p']
    execFileSync('ffmpeg', [...color, join(h.dir, 'out', 'historia-prueba.mp4')])
    const sonidos = new Set([
      'voz',
      'musica',
      ...[...JSON.stringify(doc).matchAll(/sonido\/(\w+)\.wav/g)].map((m) => m[1])
    ])
    for (const s of sonidos)
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'sine=d=0.4',
        join(h.dir, 'public', 'sonido', `${s}.wav`)
      ])
    const url = `${p.base}/api/recortes?proyecto=${encodeURIComponent(h.dir)}`
    const d = await (await fetch(url)).json()
    const filas = [...d.textos, ...d.subtitulos] as Fila[]
    // Todo lo que no es adorno es una fila.
    const deVer = [...doc.clips, ...doc.videos].filter((c) => c.pieza !== 'adorno')
    assert.deepEqual(filas.map((f) => f.id).sort(), deVer.map((c) => c.id).sort())
    for (const c of deVer) assert.equal(!!filas.find((f) => f.id === c.id)?.editable, c.pieza !== 'material', c.id)
    // Cada imagen de la historia, con su archivo.
    const fotos = JSON.stringify(JSON.parse(leer(h.dir, 'momentos.json'))).match(/imagenes\/\w+\.(jpg|mp4)/g) ?? []
    assert.equal(d.textos.filter((f: Fila) => f.capa === 'material').length, fotos.length)
    for (const f of fotos)
      assert.ok(
        d.textos.some((t: Fila) => t.texto.endsWith(f.slice(9))),
        f
      )
    const suena = JSON.stringify(d)
    for (const id of ['dec-voz', 'dec-musica', ...Array.from({ length: fx }, (_, k) => `dec-sfx-${k}`)])
      assert.ok(suena.includes(`"${id}"`), `sin la pista ${id}`)

    // Un titular de periódico cambiado y corrido, como lo guarda el Editor.
    const hoja = d.textos.find((t: Fila) => t.textos?.includes('El Puerto'))
    const textos = hoja.textos.map((x: string) => (x === 'El Puerto' ? 'El Muelle' : x))
    const r = await fetch(`${p.base}/api/recortes`, {
      method: 'POST',
      body: JSON.stringify({
        proyecto: h.dir,
        recortes: {
          version: 2,
          clips: {},
          textos: d.textos.map((t: Fila) => (t.id === hoja.id ? { ...t, textos, texto: textos.join(' ') } : t)),
          subtitulos: d.subtitulos
        }
      })
    })
    assert.equal(r.status, 200, await r.text())
    const { clips } = conCapas(doc.clips, JSON.parse(leer(h.dir, 'public/edicion.json')), doc.duracion)
    const nueva = clips.find((c) => c.id === hoja.id)
    assert.ok(
      nueva && piezasDeTexto(nueva.html).includes('El Muelle') && !piezasDeTexto(nueva.html).includes('El Puerto')
    )
  } finally {
    await p.cerrar()
    h.borrar()
  }
})

test('historia real: ninguna animación apaga una capa editable: moverla o alargarla no la deja a medias', () => {
  const h = historia('larga')
  try {
    const { doc } = armada(h.dir, 'horizontal')
    const tws: { sel: string; vars: Record<string, unknown>; t: number }[] = []
    const tl = {
      set: (sel: string, vars: Record<string, unknown>, t: number) => tws.push({ sel, vars, t }),
      fromTo: (sel: string, desde: unknown, vars: Record<string, unknown>, t: number) =>
        tws.push({ sel, vars: { ...vars, startAt: desde }, t })
    }
    new Function('gsap', 'tl', doc.js)({}, tl)
    assert.ok(tws.length > 100)
    for (const c of doc.clips.filter((x) => x.editable)) {
      const ids = new Set([c.id, ...[...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])])
      for (const a of tws.filter((x) => ids.has(x.sel.split(/[\s,.:[]/)[0].slice(1))))
        assert.equal(esSalida(a.vars), false, `${c.id}: ${a.sel}`)
      const cambio = { f0: c.f0, f1: c.f1 - 1, huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1) }
      assert.equal(conCapas([c], { capas: { [c.id]: cambio } }, doc.duracion).clips[0].f1, c.f1 - 1)
    }
    // Cada renglón de la línea anima una sola cosa, por su id: la plantilla deja fuera los de las capas que no monta.
    for (const r of doc.js.split('\n')) assert.match(r, /^tl\.(set|fromTo)\("#[\w-]+/)
  } finally {
    h.borrar()
  }
})

/* ---------- La carpeta, las partes y el sonido ---------- */

test('historia real: el proyecto entregado queda limpio', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-historia-'))
  try {
    const poner = (f: string) => {
      mkdirSync(dirname(join(casa, f)), { recursive: true })
      writeFileSync(join(casa, f), 'x')
    }
    const queda = [
      ...[
        'FUENTES.md',
        'capitulos.txt',
        'fuentes/voz/voz.wav',
        'guion.md',
        'node_modules/remotion/algo.huella',
        'out/historia-x.mp4'
      ],
      ...['portada.png', 'public/sonido.wav', 'revision/hoja.png', 'revision/transcripcion.json', 'src/edicion.json']
    ]
    const sobra = [
      ...[
        'out/_historia-x-video.mp4',
        'out/_historia-x.mp4',
        'out/partes/001.mp4',
        'out/tmp/remotion-1/a.js',
        'revision/mezcla.wav'
      ],
      ...['fuentes/voz/voz.huella']
    ]
    for (const f of [...queda, ...sobra]) poner(f)
    mkdirSync(join(casa, 'work'))
    python('import hacer\nhacer.limpiar(Path(sys.argv[1]))\nprint("[]")', casa)
    const hay = (readdirSync(casa, { recursive: true, withFileTypes: true }) as import('node:fs').Dirent[])
      .filter((f) => f.isFile())
      .map((f) =>
        join(f.parentPath, f.name)
          .slice(casa.length + 1)
          .replaceAll('\\', '/')
      )
    assert.deepEqual(hay.sort(), queda.sort())
    assert.ok(!existsSync(join(casa, 'work')) && !existsSync(join(casa, 'out', 'partes')))
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('historia real: lo que la transcripción oyó mal se escribe bien en los subtítulos', () => {
  const r = python(
    'import hacer\nprint(json.dumps(hacer.corregir([{"start": 0, "end": 1, "text": "Radio Alvor y alvorada"}], {"alvor": "Albor"})))'
  )
  assert.deepEqual(r, [{ start: 0, end: 1, text: 'Radio Albor y alvorada' }])
})

test('un video largo se parte en tramos de un minuto que no dejan ni repiten un cuadro', () => {
  const r = python(
    'from partes import tramos\nprint(json.dumps([tramos(n, 30) for n in (1, 900, 2145, 2700, 21600, 21653)]))'
  ) as [number, number][][]
  for (const [k, total] of [1, 900, 2145, 2700, 21600, 21653].entries()) {
    assert.equal(r[k][0][0], 0)
    assert.equal(r[k].at(-1)?.[1], total - 1)
    for (const [j, [a]] of r[k].entries()) if (j) assert.equal(a, r[k][j - 1][1] + 1)
    for (const [a, b] of r[k]) assert.ok(b - a + 1 <= 2700)
  }
  assert.deepEqual([r[0].length, r[2].length, r[4].length], [1, 1, 12])
})

test('un render por partes que se cortó sigue en la que faltaba, y con otra edición empieza de nuevo', {
  skip: falta
}, () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-partes-'))
  try {
    mkdirSync(join(casa, 'src'))
    mkdirSync(join(casa, 'public'))
    mkdirSync(join(casa, 'out'))
    writeFileSync(join(casa, 'src', 'edicion.json'), JSON.stringify({ duracion: 90, fps: 30, audio: 'sonido.wav?v=1' }))
    // En lugar de Remotion, una parte es un color con sus cuadros; la tercera falla la primera vez. Con sus fps a la
    // salida (`-r`): el `setpts` de FFmpeg 7.0 los pierde y codifica a 25, con unos cuadros perdidos y otros de más.
    const programa = `
import os, partes, subprocess
foto = Path(sys.argv[1]) / "public" / "foto.jpg"
foto.write_bytes(b"foto")
dir, hechas, falla = Path(sys.argv[1]), [], [True]
def render(raiz, salida, composicion, cuadros, frames=None):
    if frames[0] == 60 and falla:
        falla.pop()
        raise RuntimeError("se cortó")
    hechas.append(frames[0])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=64x64:r=30", "-vf", f"trim=start_frame={frames[0]},setpts=PTS-STARTPTS", "-r", "30", "-frames:v",
                    str(frames[1] - frames[0] + 1), "-c:v", "libx264", "-qp", "0", "-pix_fmt", "yuv420p", str(salida)], check=True)
partes._render, partes.comprobar_disco = render, lambda _: None
def va():
    try:
        partes.dibujar(dir, dir / "out" / "v.mp4", "X", segundos=1)
        return partes.fallo(dir / "out" / "v.mp4", 90, 30)
    except RuntimeError:
        return "cortado"
r = [va(), va(), (dir / "out" / "partes").exists()]
falla.append(True)
r.append(va())
# Al seguir, quien lo llama vuelve a escribir lo mismo: el sonido y los fondos, con otra fecha.
foto.write_bytes(b"foto"); os.utime(foto, (5, 5))
(dir / "src" / "edicion.json").write_text(json.dumps({"duracion": 90, "fps": 30, "audio": "sonido.wav?v=2"}))
r.append(va())
falla.append(True)
r.append(va())
foto.write_bytes(b"otra")
r.append(va())
(dir / "src" / "edicion.json").write_text(json.dumps({"duracion": 90, "fps": 30, "titulo": "otro"}))
r.append(va())
def cuadros(*entrada):
    x = subprocess.run(["ffmpeg", "-v", "error", *entrada, "-frames:v", "90", "-pix_fmt", "yuv420p", "-f", "framemd5", "-"], capture_output=True, text=True, check=True).stdout
    return [[c.strip() for c in l.split(",")][i] for l in x.splitlines() if l[:1] != "#" for i in (2, 5)]
print(json.dumps([r, hechas, cuadros("-i", str(dir / "out" / "v.mp4")), cuadros("-f", "lavfi", "-i", "testsrc=s=64x64:r=30")]))`
    const [pasos, hechas, unidos, seguidos] = python(programa, casa)
    assert.deepEqual(pasos, ['cortado', '', false, 'cortado', '', 'cortado', '', ''])
    assert.deepEqual(hechas, [0, 30, 60, 0, 30, 60, 0, 30, 0, 30, 60, 0, 30, 60])
    // Los mismos cuadros, en el mismo instante, que si se dibujara de una vez: ninguno falta ni se repite en las uniones.
    assert.equal(unidos.length, 180)
    assert.deepEqual(unidos, seguidos)
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

/** Un color con los cuadros y los fps que se pidan. Contarlos no dice a qué fps van. */
const COLOR = `
import partes, subprocess
dir = Path(sys.argv[1])
def color(video, fps, cuadros=30):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc=s=64x64:r={fps}", "-frames:v", str(cuadros), "-c:v", "libx264",
                    "-pix_fmt", "yuv420p", str(video)], check=True)
`

test('un render por partes no entrega una parte a otros fps: para y dice cuál, y al seguir solo dibuja lo que falta', {
  skip: falta
}, () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-partes-'))
  try {
    for (const c of ['src', 'public', 'out']) mkdirSync(join(casa, c))
    writeFileSync(join(casa, 'src', 'edicion.json'), JSON.stringify({ duracion: 90, fps: 30 }))
    const programa = `${COLOR}
def va(fps):
    hechas, salida = [], dir / "out" / "v.mp4"
    def render(raiz, parte, composicion, cuadros, frames):
        hechas.append(frames[0])
        color(parte, fps(frames[0]))
    partes._render, partes.comprobar_disco = render, lambda _: None
    try:
        partes.dibujar(dir, salida, "X", segundos=1)
        return ["", hechas, salida.exists()]
    except SystemExit as e:
        return [str(e), hechas, salida.exists()]
print(json.dumps([va(lambda desde: 25 if desde == 30 else 30), va(lambda _: 30)]))`
    const [mala, seguida] = python(programa, casa)
    assert.match(mala[0], /^✗ La parte 2 de 3 salió mal: el cuadro 1 está en 0\.040 s y va en 0\.033 s/)
    assert.deepEqual(mala.slice(1), [[0, 30], false])
    // La primera ya estaba; la mala, aunque está en su carpeta, se vuelve a dibujar.
    assert.deepEqual(seguida, ['', [30, 60], true])
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('al unir las partes, si un cuadro no queda en su instante no se entrega el video', { skip: falta }, () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-partes-'))
  try {
    const programa = `${COLOR}
archivos, salida = [dir / f"{k}.mp4" for k in range(3)], dir / "v.mp4"
for video, fps in zip(archivos, (30, 25, 30)):
    color(video, fps)
try:
    partes.unir(archivos, salida, 90, 30)
    dice = ""
except SystemExit as e:
    dice = str(e)
hay = salida.exists()
color(salida, 30, 29)
print(json.dumps([dice, hay, partes.fallo(salida, 30, 30), partes.fallo(dir / "nada.mp4", 30, 30), partes.fallo(salida, 29, 30)]))`
    const [dice, hay, ...otros] = python(programa, casa)
    assert.match(dice, /^✗ El video unido salió mal: el cuadro \d+ está en .+ Las partes siguen en /)
    assert.equal(hay, false)
    assert.deepEqual(otros, ['salieron 29 cuadros y son 30', 'no se puede leer', ''])
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('historia real: armar dos veces lo mismo deja la misma firma, y un render cortado sigue', { skip: falta }, () => {
  const h = historia('larga')
  try {
    const firma = () => python('import partes\nprint(json.dumps(partes.huella(Path(sys.argv[1]))))', h.dir)
    armada(h.dir, 'horizontal')
    const antes = firma()
    rmSync(join(h.dir, 'public', 'material'), { recursive: true, force: true })
    writeFileSync(join(h.dir, 'public', 'sonido.wav'), 'x')
    armada(h.dir, 'horizontal')
    assert.equal(firma(), antes)
    conDatos(h.dir, (d) => Object.assign(d.aspecto, { color: 'arena' }))
    armada(h.dir, 'horizontal')
    assert.notEqual(firma(), antes)
  } finally {
    h.borrar()
  }
})

test('el «Renderizar» de los demás estilos corre lo mismo de siempre: por partes solo va quien lo pide', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-remate-'))
  try {
    for (const f of ['src/edicion.json', 'public/sonido.wav', 'out/x']) {
      mkdirSync(dirname(join(casa, f)), { recursive: true })
      writeFileSync(join(casa, f), '{"ancho": 1920, "alto": 1080}')
    }
    const r = python(
      `
import remate, types, contextlib, io
dir, corridos, partes = Path(sys.argv[1]).resolve(), [], []
def correr(*orden, cwd=None, **_):
    corridos.append([str(x).replace(str(dir), "<raiz>").replace(str(remate.BASE), "<base>").replace("\\\\", "/") for x in orden])
    for x in orden:
        if str(x).endswith(".mp4"): Path(x).write_bytes(b"x")
def dibujar(raiz, salida, composicion, cuadros=None):
    partes.append(composicion); Path(salida).write_bytes(b"x")
remate.correr, remate.dibujar, remate.comprobar_disco = correr, dibujar, lambda _: None
remate.pegar = lambda mudo, sonido, salida: Path(salida).write_bytes(b"x")
remate.subprocess = types.SimpleNamespace(run=lambda *_, **__: types.SimpleNamespace(returncode=0, stdout="", stderr=""))
with contextlib.redirect_stdout(io.StringIO()):
    remate.rematar(dir, "Crimen", "crimen-")
    remate.rematar(dir, "Crimen", "crimen-", cuadros=Path("cuadros.cjs"))
    antes = len(partes)
    remate.rematar(dir, "Historia", "historia-", cuadros=Path("cuadros.cjs"), por_partes=True)
print(json.dumps([[c for c in corridos if c[0] == "node" and "render.cjs" in c[1]], antes, partes]))`,
      casa
    )
    const siempre = [
      ...[
        'node',
        '<base>/render.cjs',
        `<raiz>/out/_crimen-${casa.split(/[\\/]/).at(-1)}-video.mp4`,
        '--id=Crimen',
        '--muted'
      ],
      ...['--concurrency=66%', '--crf=18', '--x264-preset=veryfast', '--pixel-format=yuv420p', '--color-space=bt709']
    ]
    assert.deepEqual(r, [[siempre, [...siempre, '--antes=cuadros.cjs', '--props={"cuadros":true}']], 0, ['Historia']])
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('de un clip solo se sacan los cuadros de la parte que se dibuja, con los que la plantilla adelanta', () => {
  const { tramo } = createRequire(import.meta.url)('../skills/video-base/scripts/cuadros_render.cjs')
  const clip = { f0: 100, f1: 220 }
  assert.deepEqual(tramo(clip, 0, 999), [0, 120])
  assert.deepEqual(tramo(clip, 0, 149), [0, 50])
  assert.deepEqual(tramo(clip, 150, 299), [50, 120])
  assert.equal(tramo(clip, 220, 400), null)
  assert.equal(tramo(clip, 0, 50), null)
  // Entra al empezar la parte siguiente: su primer cuadro ya se pide en esta.
  assert.deepEqual(tramo(clip, 0, 90), [0, 1])
})

test('la mezcla por trozos pone cada efecto en su muestra, también a caballo de dos trozos, y la música cede a la voz', {
  skip: falta
}, () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-mezcla-'))
  try {
    const r = python(
      `
import subprocess, numpy as np, mezcla
d = Path(sys.argv[1])
def ff(*a): subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)
# La voz calla los primeros 8 s y habla los otros 8; el efecto cruza el segundo 10, donde acaba el primer trozo.
ff("-f", "lavfi", "-i", "aevalsrc='if(gt(t,8),0.3*sin(2*PI*200*t),0)':s=48000:d=16", str(d / "voz.wav"))
ff("-f", "lavfi", "-i", "aevalsrc=0.5|0.5:s=48000:d=1", str(d / "fx.wav"))
ff("-f", "lavfi", "-i", "sine=f=440:d=3:r=48000", "-ac", "2", str(d / "musica.wav"))
def leer(f):
    x = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(x, np.float32).reshape(-1, 2)
solo = leer(mezcla.mezclar(d / "voz.wav", 16, d / "a.wav"))
con = leer(mezcla.mezclar(d / "voz.wav", 16, d / "b.wav", [(9.5, d / "fx.wav", 0.5)]))
dif = np.abs(con - solo)[:, 0]
suena = np.nonzero(dif > 0.01)[0]
g = mezcla.ganancia(d / "voz.wav", 16)
v = mezcla.volumen_de_musica(d / "voz.wav", d / "musica.wav")
bajito = mezcla.volumen_de_musica(d / "voz.wav", d / "musica.wav", bajo=20)
print(json.dumps([len(solo), int(suena[0]), int(suena[-1]), float(dif[480000 - 5:480000 + 5].min()), g[0], max(g[60:150]), g[200], g[-1], v, bajito]))`,
      casa
    )
    assert.equal(r[0], 16 * 48000)
    assert.deepEqual([r[1], r[2]], [9.5 * 48000, 10.5 * 48000 - 1])
    assert.ok(Math.abs(r[3] - 0.25) < 0.01, `en la unión suena a ${r[3]}`)
    assert.equal(r[4], 0)
    assert.equal(r[7], 0)
    // Con voz baja entre 4 y 14 dB: ni la tapa ni desaparece.
    const cede = 20 * Math.log10(r[5] / r[6])
    assert.ok(cede > 4 && cede < 14, `cede ${cede.toFixed(1)} dB`)
    assert.ok(Math.abs(r[8] / r[9] - 10 ** 0.5) < 0.05)
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('historia real: la card es para todos, va en los dos idiomas y tiene su portada y su voz', () => {
  const card = (JSON.parse(readFileSync(join(RAIZ, 'cards.json'), 'utf8')) as Record<string, never>[]).find(
    (c) => c.id === 'historia-real'
  ) as
    | (Card & { en?: { title?: string; description?: string; etapas?: Record<string, { nombre: string }> } })
    | undefined
  assert.ok(card)
  assert.equal(card.soloCreador, undefined)
  assert.ok(card.en?.title && card.en.description)
  assert.deepEqual(
    Object.keys(card.en.etapas ?? {}),
    card.etapas?.map((e) => e.nombre)
  )
  assert.deepEqual([card.etapas?.at(-1)?.nombre, card.lote], ['Portada', { prefijo: 'historia-' }])
  assert.ok(card.voz)
})

test('historia real: la caja que mueve la cámara de un clip está desde que se arma la línea, no desde que el clip entra', () => {
  // Dentro del `Sequence` no existía aún, y el mismo cuadro salía con cámara o sin ella según dónde empezara el render.
  const tsx = readFileSync(join(SKILL, 'plantilla', 'src', 'Historia.tsx'), 'utf8')
  const caja = tsx.indexOf('<div className="his-clip">')
  assert.ok(caja > 0 && caja < tsx.indexOf('<Sequence from={v.f0}'))
})

test('historia real: entre dos líneas seguidas la placa del subtítulo no se apaga, y ninguna palabra se queda sola a media frase', () => {
  for (const cual of ['corta', 'larga'] as const) {
    const h = historia(cual)
    try {
      for (const formato of ['vertical', 'horizontal'] as const) {
        const subs = armada(h.dir, formato).doc.clips.filter((c) => c.pieza === 'subtitulo')
        const dice = subs.map((c) => c.html.replace(/<[^>]+>/g, ''))
        for (let i = 1; i < subs.length; i++) {
          const falta = subs[i].f0 - subs[i - 1].f1
          assert.ok(falta <= 0 || falta > 9, `${cual} ${formato}: «${dice[i - 1]}» se apaga ${falta} cuadros`)
        }
        const solas = dice.filter((t, i) => i && !/[ :]/.test(t) && dice[i - 1].split(' ').length > 2)
        assert.deepEqual(solas, [], `${cual} ${formato}`)
      }
    } finally {
      h.borrar()
    }
  }
})
