import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { conCapas, esSalida, huellaDeCapa, piezasDeTexto } from '../skills/video-top/plantilla/src/edicion.ts'
import { rutaPython } from './medios.ts'

/*
 * El top con `puestos` (issue 713): una gráfica propia en cada puesto, el criterio dicho y verdadero, las cinco estructuras,
 * los aspectos, lo que el Editor cambia, y los tops de antes, que siguen igual. Los dos tops de `pruebas-video-top/` son
 * inventados; no se genera voz ni imágenes ni se descarga nada.
 */

const RAIZ = join(import.meta.dirname, '..')
const SKILL = join(RAIZ, 'skills', 'video-top')
const PRUEBAS = join(import.meta.dirname, 'pruebas-video-top')
const PROPIOS = ['escala', 'cifra', 'mapa', 'antes_ahora', 'dibujo', 'detalle']
const CUADRO = { vertical: [1080, 1920], horizontal: [1920, 1080] } as const

type Formato = keyof typeof CUADRO
type Puesto = Record<string, unknown> & { puesto: number; nombre: string }
type Momento = Record<string, unknown> & { palabra: string }
type Datos = Record<string, unknown> & {
  estructura: string
  aspecto: Record<string, string>
  criterio: Record<string, unknown>
  puestos: Puesto[]
  momentos: Momento[]
}
type Capa = { id: string; f0: number; f1: number; html: string; style: string; pieza: string; editable?: boolean }
type Edicion = {
  ancho: number
  alto: number
  duracion: number
  js: string
  clips: Capa[]
  videos: Capa[]
  mundo?: string
}

/** Un programa de Python con los módulos del estilo y de la base a mano; lo último que imprime es JSON. */
function python(programa: string, ...args: string[]) {
  const rutas = [join(SKILL, 'scripts'), join(SKILL, 'components'), join(RAIZ, 'skills', 'video-base', 'scripts')]
  const cabeza = `import json, sys\nfrom pathlib import Path\nsys.path[:0] = ${JSON.stringify(rutas)}`
  const salida = execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', `${cabeza}\n${programa}`, ...args], {
    encoding: 'utf8',
    maxBuffer: 1 << 27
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
  const d = JSON.parse(leer(dir, 'top.json')) as Datos
  f(d)
  writeFileSync(join(dir, 'top.json'), JSON.stringify(d))
}
const momento = (d: Datos, palabra: string) => {
  const m = d.momentos.find((x) => x.palabra.startsWith(palabra))
  assert.ok(m, `no hay un momento «${palabra}»`)
  return m
}
const quita = (d: Datos, palabra: string) => d.momentos.splice(d.momentos.indexOf(momento(d, palabra)), 1)

/** Uno de los dos tops en una carpeta, con archivos vacíos en lugar de sus imágenes. */
function conTop(cual: 'corta' | 'larga', haz: (dir: string, casa: string) => void) {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-puestos-'))
  try {
    const dir = join(casa, 'top-prueba')
    execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', join(PRUEBAS, 'poner.py'), cual, dir, '--solo-texto'])
    mkdirSync(join(dir, 'fuentes', 'imagenes'), { recursive: true })
    for (const [, ruta] of leer(dir, 'fuentes/investigacion.md').matchAll(/- Imagen: (\S+)/g))
      writeFileSync(join(dir, ruta), '')
    haz(dir, casa)
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
}

/** Lo que dice `hacer.py --revisa`, como lo corre el agente. */
function revisa(dir: string) {
  const orden = ['-I', '-B', '-X', 'utf8', join(SKILL, 'scripts', 'hacer.py'), '--en', dir, '--revisa']
  const r = spawnSync(rutaPython(), orden, { encoding: 'utf8' })
  return { bien: r.status === 0, dice: `${r.stdout}${r.stderr}` }
}

/* ---------- Las otras tres estructuras, sacadas de los faros ---------- */

const ESTRUCTURAS: Record<string, (dir: string) => void> = {
  eliminacion: (dir) =>
    conDatos(dir, (d) => {
      d.estructura = 'eliminacion'
      d.momentos.splice(2, 0, { palabra: 'del suelo a', tablero: true })
    }),
  oculto: (dir) =>
    conDatos(dir, (d) => {
      d.estructura = 'oculto'
      d.momentos[0] = { palabra: 'Estos son', pista: 'Desde el mar se ve antes que la tierra', hecho: 'H7' }
      d.momentos[d.momentos.indexOf(momento(d, 'Por eso las'))] = {
        palabra: 'Por eso las',
        pista: 'Lo que falta es mucho más alto',
        hecho: 'H7'
      }
    }),
  categorias: (dir) => {
    cambiar(dir, 'guion.md', 'Los ordenamos por su altura en metros, según', 'Van por categorías, con las medidas de')
    // Cada categoría la gana uno, y lo que gana lleva dos fuentes.
    let n = 0
    const doble = leer(dir, 'fuentes/investigacion.md').replace(/^- Fuente: .*$/gm, (x) => {
      n += 1
      return `${x}\n- Fuente: Registro ${n}, 4 abr 2021 — https://registro${n}.example/${n}`
    })
    writeFileSync(join(dir, 'fuentes', 'investigacion.md'), doble)
    conDatos(dir, (d) => {
      d.estructura = 'categorias'
      d.criterio = { texto: 'Un ganador por categoría' }
      momento(d, 'Los ordenamos por').palabra = 'Van por categorías'
      const cuales = ['El que más alumbra', 'El más hondo', 'El más viejo', 'El de más niebla', 'El más visto']
      for (const p of d.puestos) p.categoria = { nombre: cuales[p.puesto - 1], mide: 'altura', unidad: 'm' }
    })
  }
}

test('top: los dos de prueba y las otras tres estructuras pasan la revisión', () => {
  for (const cual of ['corta', 'larga'] as const)
    conTop(cual, (dir) => {
      const r = revisa(dir)
      assert.ok(r.bien, r.dice)
    })
  for (const [nombre, poner] of Object.entries(ESTRUCTURAS))
    conTop('corta', (dir) => {
      poner(dir)
      const r = revisa(dir)
      assert.ok(r.bien, `${nombre}: ${r.dice}`)
    })
})

// Lo que no puede salir: qué se rompe en el top y qué tiene que decir la revisión.
const RECHAZA: [string, 'corta' | 'larga', (dir: string) => void, RegExp][] = [
  [
    'un puesto con solo su foto',
    'corta',
    (dir) =>
      conDatos(dir, (d) => {
        quita(d, 'Sus cimientos bajan')
      }),
    /puesto 2 \(«Faro Lobera»\): no lleva ninguna gráfica propia/
  ],
  [
    'el contendiente de un duelo sin gráfica',
    'larga',
    (dir) =>
      conDatos(dir, (d) => {
        for (const p of ['El peso baja', 'Y tiene una']) quita(d, p)
      }),
    /puesto 3 \(«Puente Molle»\): no lleva ninguna gráfica propia/
  ],
  [
    'dos puestos seguidos con la misma receta',
    'corta',
    (dir) =>
      conDatos(dir, (d) => {
        const m = momento(d, 'De cada 10')
        delete m.cifra
        Object.assign(m, { detalle: { foto: 'fuentes/imagenes/ceniza.png', foco: [0.5, 0.3, 0.1], que: 'Hay niebla' } })
        const n = momento(d, 'En 1931')
        delete n.antes_ahora
        Object.assign(n, { mapa: { nombre: 'Dos Bahías', lon: -73, lat: -40 } })
      }),
    /los puestos 4 y 3 se cuentan igual \(mapa, detalle\)/
  ],
  ['sin criterio', 'corta', (dir) => conDatos(dir, (d) => Reflect.deleteProperty(d, 'criterio')), /falta `criterio`/],
  [
    'el criterio no se cuenta',
    'corta',
    (dir) => conDatos(dir, (d) => void quita(d, 'Los ordenamos por')),
    /falta el momento `criterio`/
  ],
  [
    'la voz no dice qué se mide',
    'corta',
    (dir) => cambiar(dir, 'guion.md', 'su altura en metros', 'lo que nos gusta'),
    /no dice qué se mide \(«altura en metros»\)/
  ],
  [
    'el criterio sin fuente',
    'corta',
    (dir) => conDatos(dir, (d) => Reflect.deleteProperty(d.criterio, 'hecho')),
    /Los ordenamos por.*hecho/
  ],
  [
    'un orden que no sale de la medida',
    'corta',
    (dir) => conDatos(dir, (d) => Object.assign(d.criterio, { orden: 'menor' })),
    /con ese criterio es al revés/
  ],
  [
    'un empate',
    'corta',
    (dir) => conDatos(dir, (d) => Object.assign(d.puestos[0], { valor: 52 })),
    /los puestos 4 y 5 miden lo mismo/
  ],
  [
    'un valor que no está en su hecho',
    'corta',
    (dir) => conDatos(dir, (d) => Object.assign(d.puestos[4], { valor: 98 })),
    /no está en H7.*98/
  ],
  [
    'una selección que promete «los más»',
    'corta',
    (dir) =>
      conDatos(dir, (d) => {
        d.criterio = { seleccion: true, texto: 'Los que más nos gustaron' }
        for (const p of d.puestos) delete p.valor
      }),
    /`titulo` dice «los 5 faros mas altos» y no hay una medida detrás/
  ],
  [
    'una selección que la voz no dice',
    'corta',
    (dir) =>
      conDatos(dir, (d) => {
        d.criterio = { seleccion: true, texto: 'Los que más nos gustaron' }
        for (const p of d.puestos) delete p.valor
      }),
    /no dice que es una selección/
  ],
  [
    'el primero con una sola fuente',
    'corta',
    (dir) => {
      const texto = leer(dir, 'fuentes/investigacion.md')
      const [antes, suyo] = texto.split('## H7')
      writeFileSync(
        join(dir, 'fuentes/investigacion.md'),
        `${antes}## H7${suyo.replace(/(- Fuente: .*\n)- Fuente: .*\n/, '$1')}`
      )
    },
    /puesto 1: H7 tiene una sola fuente/
  ],
  [
    'una medida de la escala inventada',
    'corta',
    (dir) =>
      conDatos(dir, (d) => {
        const e = momento(d, 'Junto a una').escala as { cosas: { mide: number }[] }
        e.cosas[0].mide = 2.4
      }),
    /Junto a una.*2\.4/
  ],
  [
    'una escala sin nada conocido',
    'corta',
    (dir) =>
      conDatos(dir, (d) => {
        const e = momento(d, 'Junto a una').escala as { cosas: Record<string, unknown>[] }
        delete e.cosas[0].conocida
      }),
    /lleva `"conocida": true`/
  ],
  [
    'una cifra sin su gráfica',
    'corta',
    (dir) =>
      conDatos(dir, (d) => {
        delete (momento(d, 'De cada 10').cifra as Record<string, unknown>).partes
      }),
    /la cifra lleva su gráfica/
  ],
  [
    'la cuenta desordenada',
    'corta',
    (dir) =>
      conDatos(dir, (d) => {
        momento(d, 'Número 5').puesto = 4
        momento(d, 'Número 4').puesto = 5
      }),
    /los puestos salen del 5 al 1/
  ],
  [
    'una eliminación sin su tablero',
    'corta',
    (dir) => conDatos(dir, (d) => void Object.assign(d, { estructura: 'eliminacion' })),
    /va un `tablero` con todos/
  ],
  [
    'el primero escondido, nombrado antes',
    'corta',
    (dir) => {
      ESTRUCTURAS.oculto(dir)
      cambiar(dir, 'guion.md', 'Sus cimientos bajan', 'Como el Faro Vela Alta, sus cimientos bajan')
    },
    /el guion nombra «Faro Vela Alta» antes de descubrirlo/
  ],
  [
    'el primero escondido, con su foto antes',
    'corta',
    (dir) => {
      ESTRUCTURAS.oculto(dir)
      conDatos(dir, (d) =>
        Object.assign(momento(d, 'Mira la baranda').detalle as object, { foto: 'fuentes/imagenes/vela-alta.png' })
      )
    },
    /la foto del 1 .* sale antes de descubrirlo/
  ],
  [
    'el primero escondido sin pistas',
    'corta',
    (dir) => conDatos(dir, (d) => void Object.assign(d, { estructura: 'oculto' })),
    /van 2 `pista` o más/
  ],
  [
    'un duelo que gana el que mide menos',
    'larga',
    (dir) => conDatos(dir, (d) => Object.assign(momento(d, 'Vamos con los'), { gana: 4 })),
    /entre el 4 y el 3 gana el 3/
  ],
  [
    'un duelo que no cierra',
    'larga',
    (dir) => conDatos(dir, (d) => void quita(d, 'Los metros')),
    /no dijo quién `gana`/
  ],
  [
    'un aspecto que no existe',
    'corta',
    (dir) => conDatos(dir, (d) => Object.assign(d.aspecto, { mundo: 'neon' })),
    /mundo.*neon|neon.*mundo/
  ],
  [
    'una imagen sin dueño',
    'corta',
    (dir) => {
      writeFileSync(join(dir, 'fuentes/imagenes/otra.png'), '')
      conDatos(dir, (d) => Object.assign(d.puestos[0], { foto: 'fuentes/imagenes/otra.png' }))
    },
    /otra\.png/
  ],
  [
    'un guion que no da para el tiempo',
    'corta',
    (dir) => conDatos(dir, (d) => void Object.assign(d, { dura: 300 })),
    /guion\.md: \d+ palabras/
  ]
]

test('top: lo que no puede salir se dice antes de pedir la voz, y se dice cuál es', () => {
  const callan: string[] = []
  for (const [que, cual, rompe, dice] of RECHAZA)
    conTop(cual, (dir) => {
      rompe(dir)
      const r = revisa(dir)
      if (r.bien || !dice.test(r.dice)) callan.push(`${que}: ${r.dice}`)
      assert.doesNotMatch(r.dice, /Traceback/, que)
    })
  assert.deepEqual(callan, [])
})

test('top: el número de un puesto no pide un hecho, y una hora o una cifra sí', () => {
  const dichos = ['Número 4: el faro', 'los 5 faros', 'top 5', 'a las 5 de la tarde', 'los 41 metros', 'el puesto 3,5']
  assert.deepEqual(
    python(
      'import ranking\nprint(json.dumps([ranking.sin_puestos(x, 5) for x in json.loads(sys.argv[1])]))',
      JSON.stringify(dichos)
    ),
    ['Número cuatro: el faro', 'los cinco faros', 'top cinco', 'a las 5 de la tarde', 'los 41 metros', 'el puesto 3,5']
  )
})

test('top: con todos los puestos igual de largos, o con el 1 más corto, se avisa', () => {
  const r = python(`
import ranking
datos = {"estructura": "cuenta", "puestos": [{"puesto": n} for n in (3, 2, 1)], "momentos": [{"puesto": n} for n in (3, 2, 1)]}
print(json.dumps([ranking._reparto(datos, d, "s") for d in ([10, 10, 10.5], [14, 12, 8], [10, 12, 16])]))`) as string[][]
  assert.match(r[0][0], /duran lo mismo/)
  assert.match(r[1][0], /el puesto 1 es el que menos dura/)
  assert.deepEqual(r[2], [])
})

test('top: el orden vale de más a menos, de menos a más, por fecha, por votos y con empates dichos; al revés, no', () => {
  const r = python(`
import ranking
def dice(valores, **criterio):
    tabla = {n + 1: {"puesto": n + 1, "nombre": f"P{n + 1}", "valor": v} for n, v in enumerate(valores)}
    datos, errores = {"estructura": "cuenta", "criterio": {"mide": "lo que mide", "hecho": "H1", **criterio}, "puestos": list(tabla.values())}, []
    ranking._criterio(datos, tabla, errores)
    return [errores, ranking.valor_de(datos, tabla[1])]
print(json.dumps([
    dice([96, 77, 64], unidad="m", orden="mayor"), dice([3, 5, 9], unidad="s", orden="menor"), dice([64, 77, 96], unidad="m", orden="mayor"),
    dice([1820, 1931, 1960], fecha=True, orden="menor"), dice([12040, 9000, 800], unidad="votos", orden="mayor"),
    dice([96, 64, 64], unidad="m", orden="mayor"), dice([96, 64, 64], unidad="m", orden="mayor", empates=True), dice([1820.5, 1931, 1960], fecha=True, orden="menor")]))`) as [
    string[],
    string
  ][]
  for (const k of [0, 1, 3, 4, 6]) assert.deepEqual(r[k][0], [], String(k))
  assert.match(r[2][0].join(), /es al revés/)
  assert.match(r[5][0].join(), /miden lo mismo.*empates/)
  assert.match(r[7][0].join(), /es un año/)
  assert.deepEqual([r[3][1], r[4][1]], ['1820', '12,040 votos'])
})

test('top: una selección que se vende como «la que más» para en el título, y lo dudoso o lo de la voz se avisa', () => {
  const r = python(`
import ranking
from ranking import llano
dichos = ["Los puentes más caros", "Los 5 países menos poblados", "The deadliest storms", "The most expensive cars", "The 5 tallest towers",
          "Los que más nos gustaron", "Cinco puentes que elegimos", "The forest we chose", "Mejores playas", "Los mejores momentos"]
print(json.dumps([[bool(ranking.SUPERLATIVO.search(llano(d))), bool(ranking.PARECE.search(llano(d)))] for d in dichos]))`) as boolean[][]
  assert.deepEqual(
    r.map(([seguro, parece]) => (seguro ? 'para' : parece ? 'avisa' : 'pasa')),
    ['para', 'para', 'para', 'para', 'para', 'pasa', 'pasa', 'pasa', 'avisa', 'avisa']
  )
  conTop('corta', (dir) => {
    cambiar(dir, 'guion.md', 'Los ordenamos por su altura en metros', 'Es nuestra selección de los faros más altos')
    conDatos(dir, (d) => {
      d.titulo = 'Cinco faros que elegimos'
      d.portada_titulo = 'Faros que elegimos'
      d.criterio = { seleccion: true, texto: 'Los que elegimos en la redacción' }
      for (const p of d.puestos) delete p.valor
      momento(d, 'Los ordenamos por').palabra = 'Es nuestra selección'
      momento(d, 'Estos son').titulo = 'Cinco faros que elegimos'
    })
    const { dice } = revisa(dir)
    assert.match(dice, /el guion dice .*«los faros mas altos».*es una selección/)
    assert.doesNotMatch(dice, /no hay una medida detrás/)
  })
})

test('top: el aspecto y el orden de un top de al lado se avisan, y no paran', () => {
  conTop('corta', (dir, casa) => {
    const otro = join(casa, 'top-otro')
    execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', join(PRUEBAS, 'poner.py'), 'corta', otro, '--solo-texto'])
    const r = revisa(dir)
    assert.ok(r.bien, r.dice)
    assert.match(r.dice, /Aviso: .*top-otro/)
    conDatos(otro, (d) => Object.assign(d.aspecto, { mundo: 'revista', color: 'uva' }))
    assert.doesNotMatch(revisa(dir).dice, /Aviso: .*aspecto/)
  })
})

/* ---------- El aspecto y las siluetas ---------- */

const luz = (c: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(c.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contraste = (a: string, b: string) => {
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('top: cinco mundos con otra letra, y en cada color se lee lo que se escribe', () => {
  const { mundos, colores } = python(`
import aspecto
print(json.dumps({"mundos": {k: [m["titulo"], m["texto"], m["pasa"]] for k, m in aspecto.MUNDOS.items()},
                  "colores": {f"{m} {c}": aspecto.tonos({"mundo": m, "color": c}) for m in aspecto.MUNDOS for c in aspecto.COLORES}}))`) as {
    mundos: Record<string, string[]>
    colores: Record<string, Record<string, string>>
  }
  assert.ok(Object.keys(mundos).length >= 4)
  for (const k of [0, 1, 2])
    assert.equal(new Set(Object.values(mundos).map((m) => m[k])).size, Object.keys(mundos).length)
  for (const [cual, t] of Object.entries(colores)) {
    assert.ok(contraste(t.letra, t.fondo) >= 7, `${cual}: letra`)
    assert.ok(contraste(t.acento, t.fondo) >= 4.5, `${cual}: acento`)
    assert.ok(contraste(t.sobre, t.acento) >= 4.5, `${cual}: sobre el acento`)
    assert.ok(contraste(t.otro, t.fondo) >= 4.5, `${cual}: el otro`)
  }
})

test('top: a escala, cada cosa mide en pantalla lo que mide de verdad', () => {
  // Una silueta que no llenara su caja mentiría en el tamaño: se recorre su contorno entero, curvas y arcos.
  const r = python(`
import math, re, formas
def contorno(d):
    x = y = x0 = y0 = cx = cy = 0.0
    puntos = []
    cuantos = {"M": 2, "L": 2, "H": 1, "V": 1, "Q": 4, "T": 2, "A": 7, "C": 6}
    for letra, cola in re.findall(r"([MLHVQTACZ])([^A-Za-z]*)", d, re.I):
        g, rel = letra.upper(), letra.islower()
        if g == "Z":
            x, y = x0, y0
            continue
        n = [float(v) for v in re.findall(r"-?(?:\\d+\\.?\\d*|\\.\\d+)", cola)]
        for k in range(0, len(n), cuantos[g]):
            v, ox, oy = n[k:k + cuantos[g]], x if rel else 0, y if rel else 0
            if g == "H": x = v[0] + ox
            elif g == "V": y = v[0] + oy
            elif g in "ML":
                x, y = v[0] + ox, v[1] + oy
                if g == "M" and k == 0: x0, y0 = x, y
            elif g in "QT":
                qx, qy = (v[0] + ox, v[1] + oy) if g == "Q" else (2 * x - cx, 2 * y - cy)
                fx, fy = v[-2] + ox, v[-1] + oy
                puntos += [((1-s)**2*x + 2*s*(1-s)*qx + s*s*fx, (1-s)**2*y + 2*s*(1-s)*qy + s*s*fy) for s in (i / 40 for i in range(41))]
                x, y, cx, cy = fx, fy, qx, qy
            elif g == "C":
                q = [(x, y), *((v[i] + ox, v[i + 1] + oy) for i in (0, 2, 4))]
                puntos += [tuple((1-s)**3*q[0][e] + 3*s*(1-s)**2*q[1][e] + 3*s*s*(1-s)*q[2][e] + s**3*q[3][e] for e in (0, 1)) for s in (i / 40 for i in range(41))]
                x, y = q[3]
            else:
                rx, ry, giro, grande, sentido, fx, fy = v
                assert giro == 0
                fx, fy = fx + ox, fy + oy
                dx, dy = (x - fx) / 2, (y - fy) / 2
                crece = max(1, math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2)); rx *= crece; ry *= crece
                w = (dx / rx) ** 2 + (dy / ry) ** 2
                h = math.sqrt(max(0, 1 / w - 1)) * (-1 if grande == sentido else 1) if w else 0
                mx, my = h * rx * dy / ry + (x + fx) / 2, -h * ry * dx / rx + (y + fy) / 2
                a0, a1 = math.atan2((y - my) / ry, (x - mx) / rx), math.atan2((fy - my) / ry, (fx - mx) / rx)
                if sentido and a1 < a0: a1 += 2 * math.pi
                if not sentido and a1 > a0: a1 -= 2 * math.pi
                puntos += [(mx + rx * math.cos(a0 + (a1 - a0) * i / 40), my + ry * math.sin(a0 + (a1 - a0) * i / 40)) for i in range(41)]
                x, y = fx, fy
            if g not in "QT": cx, cy = x, y
            puntos.append((x, y))
    return puntos
fuera = []
for nombre, f in formas.FORMAS.items():
    p = contorno(f.lleno)
    xs, ys = [a for a, _ in p], [b for _, b in p]
    caja, dice = [min(xs), min(ys), max(xs), max(ys)], [f.x, f.y, f.x + f.ancho, f.y + f.alto]
    if any(abs(a - b) > 0.02 * max(f.ancho, f.alto) for a, b in zip(caja, dice)):
        fuera.append([nombre, [round(v, 1) for v in caja], dice])
print(json.dumps([len(formas.FORMAS), fuera]))`) as [number, unknown[]]
  assert.ok(r[0] >= 30)
  assert.deepEqual(r[1], [])
})

/* ---------- El director ---------- */

const ARMAR = `
import importlib.util
import contar, puestos, ranking
poner_py = sys.argv.pop()
from momentos import tiempos_de_escenas
from subtitulos import grupos_de_lineas, palabras_tiempo
dir, formato = Path(sys.argv[1]), sys.argv[2]
leido, errores = ranking.revisar(dir)
assert not errores, errores
datos = leido["datos"]
if len(sys.argv) > 3:
    datos["aspecto"] = {"mundo": sys.argv[3], "color": sys.argv[4]}
contar.piezas(dir, datos["aspecto"])
ficha = importlib.util.spec_from_file_location("poner_historia", poner_py)
poner = importlib.util.module_from_spec(ficha); ficha.loader.exec_module(poner)
poner.voz(dir, (dir / "guion.md").read_text(encoding="utf-8"), False)
seg = json.loads((dir / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
total = seg[-1]["end"] + puestos.COLA
mt = tiempos_de_escenas(datos["momentos"], seg, total, de="top.json")
archivos = [[dir / str(i.get("foto", i.get("clip"))) for i in ranking.fotos_de(datos, m)] for m in mt]
subs = grupos_de_lineas(palabras_tiempo(seg, 0.0), puestos.estilo_de_subtitulos(datos["aspecto"]), *ranking.FORMATOS[formato])
(dir / "src").mkdir(exist_ok=True)
edicion, cues = puestos.montar(mt, archivos, dir, formato, datos, total, subs, leido["hechos"])
puestos.guardar(dir, edicion, datos, None)
puestos.armar_portada(dir, formato, datos, None)
print(json.dumps({"t": [[m["t0"], m["t1"]] for m in mt], "voz": ranking.con_la_voz(leido, mt, total)[0], "cues": cues, "dichas": palabras_tiempo(seg, 0.0),
                  "capitulos": [x for _, x in ranking.entradas_de(mt, datos)]}))
`
function armada(dir: string, formato: Formato, ...aspecto: string[]) {
  const r = python(ARMAR, dir, formato, ...aspecto, join(import.meta.dirname, 'pruebas-historia-real', 'poner.py')) as {
    t: [number, number][]
    voz: string[]
    cues: [number, string, number][]
    dichas: [number, number, string][]
    capitulos: string[]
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

const nombres = (d: Datos) => d.puestos.map((p) => p.nombre)

for (const formato of ['vertical', 'horizontal'] as const)
  test(`top: los dos de prueba se componen en ${formato}: cada texto se edita, se lee y cae dentro del cuadro`, () => {
    for (const cual of ['corta', 'larga'] as const)
      conTop(cual, (dir) => {
        // El otro formato, con lo que dura este.
        conDatos(dir, (d) => Object.assign(d, { formato, version: cual }))
        const { doc, voz } = armada(dir, formato)
        assert.deepEqual(voz, [], 'con la voz de verdad también pasa')
        assert.deepEqual([doc.ancho, doc.alto], CUADRO[formato])
        const datos = JSON.parse(leer(dir, 'top.json')) as Datos
        const escrito = doc.clips.filter((c) => c.editable).flatMap((c) => piezasDeTexto(c.html))
        const junto = escrito.join(' ').replace(/\s+/g, ' ').toLowerCase()
        for (const n of nombres(datos)) assert.ok(junto.includes(n.toLowerCase()), `${cual} ${formato}: falta ${n}`)
        for (const c of doc.clips) {
          if (!['adorno', 'progreso', 'flash', 'material'].includes(c.pieza))
            assert.ok(c.editable, `${c.id} (${c.pieza}) no se edita`)
          const sueltos = c.pieza === 'subtitulo' ? [] : sinCaja(c.html)
          // Lo único suelto son los números de adorno y el «?» de lo que está tapado.
          for (const s of sueltos) assert.match(s, /^[\d?¿.,+×x\s]+$/, `${c.id}: «${s}» no lleva su caja`)
          for (const [, px] of c.html.matchAll(/font-size:([\d.]+)px/g))
            assert.ok(Number(px) >= 40, `${cual} ${formato} ${c.id}: letra de ${px} px`)
          const n = (k: string) => Number(new RegExp(`(?:^|;)${k}:(-?[\\d.]+)px`).exec(c.style)?.[1])
          if (c.editable && Number.isFinite(n('left')) && Number.isFinite(n('width'))) {
            assert.ok(n('left') >= 0 && n('left') + n('width') <= doc.ancho, `${c.id} se sale a lo ancho: ${c.style}`)
            assert.ok(n('top') >= 0 && n('top') + n('height') <= doc.alto, `${c.id} se sale a lo alto: ${c.style}`)
          }
        }
        assert.match(leer(dir, 'src/portada.json'), /pst-promesa/)
      })
  })

test('top: cada formato se compone para sí, no es el otro recortado', () => {
  conTop('corta', (dir) => {
    conDatos(dir, (d) => Object.assign(d, { version: 'corta' }))
    const sitios = (f: Formato) => armada(dir, f).doc.clips.filter((c) => c.pieza === 'tarjeta')
    const [v, h] = [sitios('vertical'), sitios('horizontal')]
    const iguales = v.filter((c) => h.some((x) => x.style === c.style))
    assert.ok(iguales.length < v.length / 4, `${iguales.length} de ${v.length} tarjetas caen en el mismo sitio`)
  })
})

test('top: lo que se nombra entra con su palabra, algo se ve en el primer cuadro y la última imagen se queda', () => {
  conTop('corta', (dir) => {
    const { doc, cues, dichas, t } = armada(dir, 'vertical')
    const cuando = (palabra: string) => dichas.find(([, , w]) => w.toLowerCase().startsWith(palabra))?.[0] ?? Number.NaN
    // «20 kilómetros en 1950, 45 en 1980 y 60 hoy»: cada escalón, con su cifra.
    const [ini] = t.at(-2) as [number, number]
    const deEscalon = [...doc.js.matchAll(/"#(u\d+)",\{scaleY:0.*\},([\d.]+)\);/g)]
      .filter((m) => Number(m[2]) > ini)
      .map((m) => m[1])
    const entra = (id: string) => Number(new RegExp(`"#${id}",\\{scaleY:0.*\\},([\\d.]+)\\);`).exec(doc.js)?.[1])
    assert.equal(deEscalon.length, 3)
    for (const [k, cifra] of ['45', '60'].entries())
      assert.ok(
        Math.abs(entra(deEscalon[k + 1]) - cuando(cifra)) < 0.9,
        `${cifra}: ${entra(deEscalon[k + 1])} y se dice en ${cuando(cifra)}`
      )
    assert.ok(entra(deEscalon[1]) > entra(deEscalon[0]) + 0.5)
    // En el primer cuadro nada empieza transparente.
    const primeros = doc.js.split('\n').filter((l) => /,0\.0+\);$/.test(l))
    assert.ok(primeros.length > 0)
    for (const l of primeros) assert.doesNotMatch(l, /opacity:0/)
    const fin = dichas.at(-1)?.[1] ?? 0
    assert.ok(doc.duracion / 30 - fin > 2, `${doc.duracion / 30 - fin} s tras la última palabra`)
    assert.ok(new Set(cues.map(([, nombre]) => nombre)).size >= 6, 'no suena siempre lo mismo')
  })
})

test('top: cada estructura dibuja lo suyo, y lo escondido no se lee antes de tiempo', () => {
  for (const [nombre, poner] of Object.entries(ESTRUCTURAS))
    conTop('corta', (dir) => {
      poner(dir)
      const { doc, t } = armada(dir, 'vertical')
      const datos = JSON.parse(leer(dir, 'top.json')) as Datos
      if (nombre !== 'oculto') return
      const abre = t[datos.momentos.findIndex((m) => m.puesto === 1)][0]
      const antes = doc.clips.filter((c) => c.f0 < Math.round(abre * 30) - 3)
      assert.ok(antes.length > 10)
      for (const c of antes) assert.doesNotMatch(piezasDeTexto(c.html).join(' '), /Vela Alta/i, c.id)
    })
})

test('top: una imagen que solo ilustra lleva lo que dice y ningún letrero', () => {
  for (const formato of ['vertical', 'horizontal'] as const)
    conTop('larga', (dir) => {
      conDatos(dir, (d) => {
        d.formato = formato
        for (const m of d.momentos.filter((x) => 'foto' in x || 'clip' in x)) m.ilustra = true
      })
      const { doc } = armada(dir, formato)
      assert.doesNotMatch(JSON.stringify(doc), /ilustrativ|illustrative|pst-ilustra/i)
      const dato = doc.clips.find((c) => c.html.includes('Con el viento'))
      assert.equal(piezasDeTexto(dato?.html ?? '').length, 1)
    })
})

test('top: los capítulos de la larga son uno por duelo, con sus nombres', () => {
  conTop('larga', (dir) =>
    assert.deepEqual(armada(dir, 'horizontal').capitulos, [
      'Puente Arrayán contra Puente Molle',
      'Puente Molle contra Puente Quilla',
      'Puente Quilla contra Puente Cóndor'
    ])
  )
})

test('top: el capítulo de lo escondido no lo destapa', () => {
  conTop('corta', (dir) => {
    ESTRUCTURAS.oculto(dir)
    assert.equal(armada(dir, 'vertical').capitulos.at(-1), 'Número 1')
  })
})

test('top: en los cinco mundos, mover o cambiar una letra desde el Editor no la deja a medias', () => {
  conTop('corta', (dir) => {
    const mundos = python('import aspecto\nprint(json.dumps(list(aspecto.MUNDOS)))') as string[]
    for (const mundo of mundos) {
      const { doc } = armada(dir, 'vertical', mundo, 'menta')
      const tws: { sel: string; vars: Record<string, unknown> }[] = []
      const tl = {
        set: (sel: string, vars: Record<string, unknown>) => tws.push({ sel, vars }),
        to: (sel: string, vars: Record<string, unknown>) => tws.push({ sel, vars }),
        fromTo: (sel: string, desde: unknown, vars: Record<string, unknown>) =>
          tws.push({ sel, vars: { ...vars, startAt: desde } })
      }
      new Function('gsap', 'tl', doc.js)({}, tl)
      assert.ok(tws.length > 100, mundo)
      for (const c of doc.clips.filter((x) => x.editable)) {
        const ids = new Set([c.id, ...[...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])])
        for (const a of tws.filter((x) => ids.has(x.sel.split(/[\s,.:[]/)[0].slice(1))))
          assert.equal(esSalida(a.vars), false, `${mundo} ${c.id}: ${a.sel}`)
      }
      const suya = doc.clips.find((c) => c.editable && piezasDeTexto(c.html).some((x) => /Punta Ceniza/i.test(x)))
      assert.ok(suya, mundo)
      const textos = piezasDeTexto(suya.html).map((x) => (/Punta Ceniza/i.test(x) ? 'Punta Bruma' : x))
      const cambio = {
        textos,
        f0: suya.f0,
        f1: suya.f1 - 1,
        huella: huellaDeCapa(suya.pieza, suya.html, suya.f0, suya.f1)
      }
      const [nueva] = conCapas([suya], { capas: { [suya.id]: cambio } }, doc.duracion).clips
      assert.equal(nueva.f1, suya.f1 - 1)
      assert.ok(piezasDeTexto(nueva.html).includes('Punta Bruma'), mundo)
    }
  })
})

test('top: cada foto se cambia desde el Editor, menos la de una lupa, que apunta a un sitio de ella', () => {
  conTop('corta', (dir) => {
    // Los huecos solo salen con una plantilla que los lee.
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'material.ts'), '')
    const doc = armada(dir, 'vertical').doc as Edicion & { huecos: Record<string, { ref: string; sigue?: boolean }> }
    const huecos = Object.values(doc.huecos)
    const datos = JSON.parse(leer(dir, 'top.json')) as Datos
    const suya = (momento(datos, 'Mira la baranda').detalle as { foto: string }).foto
    for (const f of [
      ...datos.puestos.map((p) => String(p.foto)),
      'fuentes/imagenes/mar.mp4',
      'fuentes/imagenes/olas.png'
    ])
      assert.ok(
        huecos.some((h) => h.ref === f),
        `sin hueco: ${f}`
      )
    for (const h of huecos) assert.equal(h.sigue === true, h.ref === suya, h.ref)
  })
})

test('top: con un nombre largo la letra sigue siendo legible en cada mundo, y uno que no cabe se dice', () => {
  conTop('corta', (dir) => {
    ESTRUCTURAS.eliminacion(dir)
    const nombre = 'Hidroeléctrica de la Bahía'
    conDatos(dir, (d) => {
      d.puestos[1].nombre = nombre
      d.version = 'corta'
    })
    cambiar(dir, 'guion.md', 'el Faro Ceniza, con', `la ${nombre}, con`)
    cambiar(dir, 'fuentes/investigacion.md', 'El Faro Ceniza mide', `La ${nombre} mide`)
    const mundos = python('import aspecto\nprint(json.dumps(list(aspecto.MUNDOS)))') as string[]
    for (const mundo of mundos)
      for (const formato of ['vertical', 'horizontal'] as const) {
        const { doc } = armada(dir, formato, mundo, 'coral')
        assert.ok(doc.clips.some((c) => c.html.includes(nombre)))
        for (const c of doc.clips)
          for (const [, px] of c.html.matchAll(/font-size:([\d.]+)px/g))
            assert.ok(Number(px) >= 34, `${mundo} ${formato} ${c.id}: ${px} px`)
      }
    conDatos(dir, (d) => Object.assign(d.puestos[1], { nombre: 'Internacionalización' }))
    assert.match(revisa(dir).dice, /«Internacionalización» tiene 20 letras/)
  })
})

test('top: en vertical, la apertura, el criterio, las tarjetas y el cierre llenan el cuadro hasta abajo', () => {
  conTop('corta', (dir) => {
    const mundos = python('import aspecto\nprint(json.dumps(list(aspecto.MUNDOS)))') as string[]
    const datos = JSON.parse(leer(dir, 'top.json')) as Datos
    for (const mundo of mundos) {
      const { doc, t } = armada(dir, 'vertical', mundo, 'coral')
      const px = (c: Capa, k: string) => Number(new RegExp(`(?:^|;)${k}:(-?[\\d.]+)px`).exec(c.style)?.[1])
      const tarjetas = new Set<string>()
      for (const [k, m] of datos.momentos.entries()) {
        if (!('titulo' in m || 'criterio' in m || 'puesto' in m || 'cierre' in m)) continue
        const suyas = doc.clips.filter((c) => Math.abs(c.f0 - Math.round(t[k][0] * 30)) <= 1)
        const donde = `${mundo}, momento ${k + 1}`
        // Lo que se dibuja encima del suelo toca el borde de abajo; en el criterio, lo toca el lugar: su regla acaba antes.
        const abajo = suyas.filter((c) =>
          ('criterio' in m ? /pst-lugar|pst-retrato|pst-tapado/ : /pst-retrato|pst-tapado|pst-dibujo/).test(c.html)
        )
        assert.ok(
          abajo.some((c) => px(c, 'top') + px(c, 'height') >= 1920),
          `${donde}: nada llega abajo`
        )
        // Las letras, por encima de los subtítulos o, si caben, entre ellos y la franja que tapa la red.
        for (const c of suyas.filter((x) => x.editable && x.pieza !== 'subtitulo'))
          assert.ok(
            px(c, 'top') + px(c, 'height') <= 1340 || (px(c, 'top') >= 1430 && px(c, 'top') + px(c, 'height') <= 1612),
            `${donde}: ${c.id} baja a ${c.style}`
          )
        if ('puesto' in m) tarjetas.add(abajo[0].style)
      }
      // La derecha, la izquierda, desde abajo y la del 1.
      assert.ok(tarjetas.size >= 4, `${mundo}: ${tarjetas.size} tarjetas distintas`)
    }
  })
})

test('top: la apertura no se apaga: el «?» va con su recuadro, los demás se siguen viendo y cada uno llena el cuadro', () => {
  // Lo que se mueve en una capa: cuándo, y hasta qué opacidad si la cambia.
  const mueve = (js: string, c: Capa) =>
    [...js.matchAll(/^tl\.fromTo\("#([\w-]+)[^"]*",\{.*?\},\{(.*)\},([\d.]+)\);$/gm)]
      .filter(([, id]) => id === c.id || c.html.includes(`id="${id}"`))
      .map(([, , a, s]) => `${s} ${/opacity:([\d.]+)/.exec(a)?.[1] ?? ''}`)
  // Con lo que dura en la de prueba, y con menos: ahí no caben todos a cuadro entero, y van los que caben.
  for (const corta of [false, true])
    conTop('larga', (dir) => {
      if (corta)
        conDatos(dir, (d) => {
          d.momentos[1].palabra = 'a medir de'
        })
      for (const formato of ['vertical', 'horizontal'] as const) {
        const { doc, t } = armada(dir, formato)
        const donde = `${formato}, ${corta ? 'corta' : 'larga'}: ${t[0][1]} s`
        const suyas = doc.clips.filter((c) => c.f0 < Math.round(t[0][1] * 30) - 2 && c.pieza !== 'subtitulo')
        const caja = suyas.find((c) => c.f0 === 0 && c.html.includes('pst-tapado'))
        const signo = suyas.find((c) => c.f0 === 0 && c.html.includes('pst-signo-chico'))
        assert.ok(caja && signo, donde)
        assert.deepEqual(mueve(doc.js, caja), mueve(doc.js, signo), `${donde}: el recuadro y su «?» no van a la vez`)
        for (const c of suyas.filter((x) => x.f0 === 0 && /pst-tapado|pst-retrato/.test(x.html)))
          for (const x of mueve(doc.js, c))
            assert.ok(Number(x.split(' ')[1] || 1) >= 0.6, `${donde}: ${c.id} se apaga (${x})`)
        // La tarjeta no aguanta sola más de 4 s, y después ninguno dura más de 3.
        const cortes = [0, ...suyas.filter((c) => c.html.includes('pst-desfila')).map((c) => c.f0 / 30), t[0][1]]
        assert.ok(corta ? cortes.length >= 4 && cortes.length < 6 : cortes.length === 6, `${donde}: ${cortes}`)
        assert.match(suyas.filter((c) => c.html.includes('pst-desfila')).at(-1)?.html ?? '', /pst-tapado/)
        assert.ok(cortes[1] <= 4, `${donde}: la tarjeta dura ${cortes[1]}`)
        for (let k = 2; k < cortes.length; k++) assert.ok(cortes[k] - cortes[k - 1] <= 3, `${donde}: ${cortes}`)
      }
    })
})

test('top: el nombre del que gana va en su placa, con contraste medido en cada mundo y cada color', () => {
  const css = readFileSync(join(SKILL, 'assets', 'puestos.css'), 'utf8')
  const tonos = python(`import aspecto
print(json.dumps({f"{m} {c}": aspecto.tonos({"mundo": m, "color": c}) for m in aspecto.MUNDOS for c in aspecto.COLORES}))`) as Record<
    string,
    Record<string, string>
  >
  for (const que of ['nombre', 'valor']) {
    const regla = new RegExp(
      `\\.pst-triunfo \\.pst-${que} \\{[^}]*background: var\\(--pst-(\\w+)\\); color: var\\(--pst-(\\w+)\\)`
    ).exec(css)
    assert.ok(regla, `el ${que} del que gana va sin placa sobre la foto`)
    for (const [cual, t] of Object.entries(tonos)) {
      const c = contraste(t[regla[1]], t[regla[2]])
      assert.ok(c >= 4.5, `${cual}: el ${que} queda en ${c.toFixed(2)}:1`)
    }
  }
  // Y nada de la foto pasa por delante de él ni del sello.
  conTop('larga', (dir) => {
    for (const formato of ['vertical', 'horizontal'] as const) {
      const { clips } = armada(dir, formato).doc
      const gana = clips.findIndex((c) => c.html.includes('pst-triunfo'))
      const z = (c: Capa) => Number((c as Capa & { z: number }).z)
      const sello = clips.findIndex((c, k) => k > gana && c.html.includes('pst-sello-gana'))
      assert.ok(gana >= 0 && sello >= 0, formato)
      for (const [k, c] of clips.entries())
        if (c.pieza === 'material' && c.f0 === clips[gana].f0)
          for (const j of [gana, sello])
            assert.ok(
              z(c) < z(clips[j]) || (z(c) === z(clips[j]) && k < j),
              `${formato}: la foto ${c.id} tapa ${clips[j].id}`
            )
    }
  })
})

test('top: en vertical, la regla del criterio acaba encima de los subtítulos y deja sitio a los botones de la red', () => {
  for (const cual of ['corta', 'larga'] as const)
    conTop(cual, (dir) => {
      const datos = JSON.parse(leer(dir, 'top.json')) as Datos
      const { doc, t } = armada(dir, 'vertical')
      const px = (c: Capa, k: string) => Number(new RegExp(`(?:^|;)${k}:(-?[\\d.]+)px`).exec(c.style)?.[1])
      const k = datos.momentos.findIndex((m) => 'criterio' in m)
      const suyas = doc.clips.filter((c) => Math.abs(c.f0 - Math.round(t[k][0] * 30)) <= 1)
      const regla = suyas.find((c) => c.html.includes('pst-dibujo'))
      assert.ok(regla, cual)
      assert.ok(px(regla, 'top') + px(regla, 'height') <= 1300, `${cual}: baja a ${regla.style}`)
      // Las siluetas y las barras: ninguna llega a la columna de los botones.
      for (const [, x, w] of regla.html.matchAll(/<rect id="[^"]+"[^>]* x="(-?[\d.]+)"[^>]* width="([\d.]+)"/g))
        assert.ok(Number(x) + Number(w) <= 965, `${cual}: llega a ${Number(x) + Number(w)}`)
    })
})

test('top: lo que se cuenta espera entero en contorno, la raya del corto no cruza los nombres y en vertical nada tapa a los del duelo', () => {
  conTop('larga', (dir) => {
    const px = (c: Capa, k: string) => Number(new RegExp(`(?:^|;)${k}:(-?[\\d.]+)px`).exec(c.style)?.[1])
    for (const formato of ['vertical', 'horizontal'] as const) {
      const { doc, t } = armada(dir, formato)
      const todo = JSON.stringify(doc)
      // Una fila que se cuenta no se dibuja poco a poco: está desde el primer cuadro.
      const filas = doc.clips.filter((c) => (c.html.match(/pst-contorno/g) ?? []).length >= 5)
      assert.ok(filas.length >= 2, `${formato}: ${filas.length} gráficas que cuentan`)
      for (const c of filas)
        for (const [, i] of c.html.matchAll(/pst-contorno[^>]* id="([^"]+)"/g))
          assert.ok(!todo.includes(`#${i}\\"`), `${formato}: el contorno ${i} no está desde el principio`)
      const rayas = doc.clips.flatMap((c) =>
        [...c.html.matchAll(/class="pst-fin"[^>]* d="M[\d.]+ (-?[\d.]+)V(-?[\d.]+)"/g)].map((m) => ({
          c,
          de: px(c, 'top') + Math.min(Number(m[1]), Number(m[2])),
          a: px(c, 'top') + Math.max(Number(m[1]), Number(m[2]))
        }))
      )
      assert.ok(rayas.length >= 3, `${formato}: ${rayas.length} rayas`)
      for (const { c, de, a } of rayas)
        for (const n of doc.clips.filter((x) => x.f0 === c.f0 && x.html.includes('pst-en-fila')))
          assert.ok(
            de >= px(n, 'top') + px(n, 'height') || a <= px(n, 'top'),
            `${formato}: la raya va de ${de} a ${a} y cruza ${n.style}`
          )
      if (formato === 'horizontal') continue
      // Cada duelo: un nombre arriba y el otro al pie, entre los subtítulos y la franja de la red.
      // Sin los de la apertura, que solo se presentan.
      const abre = Math.round(t[0][1] * 30) - 2
      const placas = doc.clips.filter((c) => c.html.includes('pst-en-duelo') && c.f0 > abre)
      const abajo = placas.filter((c) => px(c, 'top') >= 1460 && px(c, 'top') + px(c, 'height') <= 1612)
      const arriba = placas.filter((c) => px(c, 'top') + px(c, 'height') <= 700)
      assert.deepEqual([placas.length, abajo.length, arriba.length], [6, 3, 3])
      // Las marcas caen en el cielo de la foto de lo alto: baja todo lo que puede.
      const altas = doc.clips.filter((c) => c.html.includes('pst-asoma'))
      assert.ok(altas.length >= 3)
      for (const c of altas) assert.match(c.html, /object-position:[\d.]+% 0%/)
    }
  })
})

/* ---------- Los de antes y la carpeta ---------- */

test('top: una escena con sus fuerzas, el `eje` de los duelos y el respiro se comprueban', () => {
  const mal: ['corta' | 'larga', (d: Datos) => void, RegExp][] = [
    [
      'larga',
      (d) => Reflect.deleteProperty(d.puestos[0], 'trazo'),
      /con `eje`, cada puesto lleva su `forma` o su `trazo`/
    ],
    ['larga', (d) => Object.assign(d.criterio, { eje: 'hondo' }), /`eje` es "largo" o "alto"/],
    ['larga', (d) => Object.assign(momento(d, 'El Quilla mide'), { respiro: 9 }), /`respiro` es el silencio/],
    [
      'corta',
      (d) => Object.assign(momento(d, 'Su lámpara gira').dibujo as object, { pasos: [] }),
      /`dibujo` no lleva pasos/
    ],
    [
      'corta',
      (d) => (momento(d, 'Su lámpara gira').dibujo as { escena: object[] }).escena.push({ fuerza: [[0.1, 0.2]] }),
      /`fuerza` es por dónde va, de 2 a 12 puntos/
    ]
  ]
  for (const [cual, romper, dice] of mal)
    conTop(cual, (dir) => {
      conDatos(dir, romper)
      const r = revisa(dir)
      assert.ok(!r.bien, `${dice} pasó`)
      assert.match(r.dice, dice)
    })
})

test('top: el respiro abre un hueco en la voz donde calla, corre lo que sigue y no toca lo de antes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-aire-'))
  try {
    const r = python(
      `
import array, math, wave
from aire import con_aire, respirar
ritmo = 48000
# Lo peor que puede pasar: una voz que no calla nunca, y hay que cortarla igual.
m = array.array("h", (round(9000 * math.sin(i * 0.05)) for i in range(round(2.4 * ritmo))))
de = Path(sys.argv[1]) / "voz.wav"
with wave.open(str(de), "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(ritmo); w.writeframes(m.tobytes())
seg = [{"start": 0.0, "end": 1.0, "text": "uno dos"}, {"start": 1.2, "end": 2.2, "text": "gana este"}]
van, cortes = respirar([{"palabra": "uno dos"}, {"palabra": "gana este", "respiro": 1.4}], seg)
sale = con_aire(de, cortes, Path(sys.argv[1]) / "aire.wav")
with wave.open(str(sale), "rb") as w:
    x = array.array("h", w.readframes(w.getnframes()))
salto = max(abs(b - a) for a, b in zip(x, x[1:]))
callado = max(abs(v) for v in x[round(1.3 * ritmo):round(2.3 * ritmo)])
print(json.dumps({"van": van, "dura": len(x) / ritmo, "salto": salto, "callado": callado, "igual": respirar([{"palabra": "uno"}], seg)[1]}))
`,
      dir
    ) as { van: { start: number; end: number }[]; dura: number; salto: number; callado: number; igual: unknown[] }
    assert.deepEqual([r.van[0].start, r.van[0].end], [0, 1])
    assert.ok(Math.abs(r.van[1].start - 2.6) < 0.05, `empieza en ${r.van[1].start}`)
    assert.ok(Math.abs(r.dura - 3.8) < 0.01)
    assert.equal(r.callado, 0)
    assert.ok(r.salto < 600, `un chasquido de ${r.salto}`)
    assert.deepEqual(r.igual, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('top: dos movimientos de una misma cosa no se pisan, y cada uno sale de donde quedó el anterior', () => {
  // Con dos a la vez, el video entero pierde el dibujo aunque un cuadro suelto salga bien; si no casan, da un salto.
  const valores = (texto: string) =>
    new Map(
      [...texto.matchAll(/\b(scale|scaleX|scaleY|x|y|rotation|opacity):(-?[\d.]+)/g)].map((m) => [m[1], Number(m[2])])
    )
  for (const cual of ['corta', 'larga'] as const)
    conTop(cual, (dir) => {
      for (const formato of ['vertical', 'horizontal'] as const) {
        const antes = new Map<string, { fin: number; vale: number }>()
        const van = [
          ...armada(dir, formato).doc.js.matchAll(/^tl\.fromTo\("([^"]+)",\{(.*?)\},\{(.*)\},([\d.]+)\);$/gm)
        ]
          .map(([, quien, de, a, t]) => ({
            quien,
            de: valores(de),
            a: valores(a),
            t: Number(t),
            texto: a,
            origen: de.includes('svgOrigin')
          }))
          // Lo que da vueltas (gajos del cristal, puntas de una fuerza) acaba en un borde y vuelve a salir por el otro.
          .filter(({ quien }) => !/^#(gajo|pta)/.test(quien))
          .sort((p, q) => p.t - q.t)
        assert.ok(van.length > 100)
        for (const { quien, de, a, t, texto, origen } of van) {
          // Puesto otra vez con la cámara ya movida, GSAP recalcula el origen y saca el dibujo del cuadro.
          if (origen && (de.has('x') || de.has('y')))
            assert.ok(!antes.has(`${quien} scale`), `${cual} ${formato}: ${quien} repite su origen en el segundo ${t}`)
          // Lo que no se ve puede cambiar de sitio.
          const oculto = de.get('opacity') === 0 && antes.get(`${quien} opacity`)?.vale === 0
          for (const [cual_, desde] of de) {
            const clave = `${quien} ${cual_}`
            const donde = `${cual} ${formato}: ${clave} en el segundo ${t}`
            const previo = antes.get(clave)
            const reposo = /^(x|y|rotation)$/.test(cual_) ? 0 : 1
            if (previo) assert.ok(t >= previo.fin - 0.002, `${donde}: se mueve dos veces a la vez`)
            // El primero ya está en su sitio de salida desde el principio, salvo que diga que espera.
            if (!oculto && (previo || texto.includes('immediateRender:false')))
              assert.ok(
                Math.abs(desde - (previo?.vale ?? reposo)) < 0.02,
                `${donde}: salta de ${previo?.vale ?? reposo} a ${desde}`
              )
            antes.set(clave, { fin: t + Number(/duration:([\d.]+)/.exec(texto)?.[1]), vale: a.get(cual_) ?? desde })
          }
        }
      }
    })
})

test('top: el lugar sigue detrás de cada gráfica y cambia con la foto de su tarjeta; los tres duelos no son el mismo', () => {
  conTop('corta', (dir) => {
    // Los huecos solo salen con una plantilla que los lee.
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'material.ts'), '')
    const e = armada(dir, 'vertical').doc
    const fondos = e.clips.filter((c) => c.html.includes('pst-lugar') && c.pieza === 'material') as (Capa & {
      hueco?: string
    })[]
    assert.ok(fondos.length >= 5, `solo ${fondos.length} gráficas con su lugar detrás`)
    const deTarjeta = new Set(
      e.clips
        .filter((c) => c.pieza === 'material' && !c.html.includes('pst-lugar'))
        .map((c) => (c as Capa & { hueco?: string }).hueco)
    )
    for (const f of fondos)
      assert.ok(f.hueco && deTarjeta.has(f.hueco), `el lugar de ${f.id} no es el hueco de ninguna tarjeta`)
  })
  conTop('larga', (dir) => {
    for (const formato of ['vertical', 'horizontal'] as const) {
      const e = armada(dir, formato).doc
      const juntas = e.clips.flatMap((c) => [...c.html.matchAll(/pst-junta-duelo"[^>]* d="([^"]+)"/g)].map((m) => m[1]))
      assert.ok(new Set(juntas).size >= 3, `${formato}: los cortes de los duelos se repiten`)
      // El que gana el último se queda con el cuadro entero.
      assert.equal(e.clips.filter((c) => c.html.includes('pst-triunfo')).length, 1)
    }
  })
})

const DE_ANTES = {
  formato: 'vertical',
  escenas: [
    { palabra: 'Esto casi', titular: 'Dos cosas raras' },
    { palabra: 'El número dos', numero: 2, titular: 'El lago', material: [{ foto: 'fuentes/material/a.jpg' }] },
    { palabra: 'Y el número uno', numero: 1, titular: 'La torre', material: [{ foto: 'fuentes/material/a.jpg' }] }
  ]
}

function conUnoDeAntes(haz: (dir: string) => void) {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-top-antes-'))
  try {
    const dir = join(casa, 'top-viejo')
    mkdirSync(join(dir, 'fuentes', 'material'), { recursive: true })
    writeFileSync(join(dir, 'fuentes', 'material', 'a.jpg'), '')
    writeFileSync(join(dir, 'top.json'), JSON.stringify(DE_ANTES))
    writeFileSync(
      join(dir, 'guion.md'),
      'Esto casi nadie lo sabe. El número dos es un lago que cambia de color. Y el número uno es una torre que se inclina.'
    )
    haz(dir)
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
}

test('top: uno de antes, con `escenas`, sigue su camino y no se le pide nada nuevo', () => {
  conUnoDeAntes((dir) => {
    const r = revisa(dir)
    assert.ok(r.bien, r.dice)
    assert.equal(r.dice.trim(), '✓ top.json bien: ya puedes lanzar hacer.py de fondo')
  })
})

test('top: uno recién creado no se hace con las escenas de antes', () => {
  conUnoDeAntes((dir) => {
    python('import hechos\nhechos.preparar(Path(sys.argv[1]))\nprint(1)', dir)
    const r = revisa(dir)
    assert.equal(r.bien, false)
    assert.match(r.dice, /estructura.*criterio.*puestos.*momentos/)
  })
  assert.match(leer(SKILL, 'scripts/nuevo.py'), /hechos\.preparar\(destino\)/)
})

test('top: uno de antes que pasa a `puestos` estrena la plantilla, y la suya se guarda', () => {
  conTop('corta', (dir) => {
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'Root.tsx'), '// la mía')
    const pone = 'import contar\nprint(json.dumps(contar.poner_plantilla(Path(sys.argv[1]))))'
    assert.equal(python(pone, dir), true)
    assert.equal(leer(dir, 'work/plantilla-antes/Root.tsx'), '// la mía')
    assert.equal(leer(dir, 'src/Puestos.tsx'), leer(SKILL, 'plantilla/src/Puestos.tsx'))
    // Una que ya los dibuja no se toca: puede llevar cambios.
    writeFileSync(join(dir, 'src', 'Root.tsx'), '// otra')
    assert.equal(python(pone, dir), false)
    assert.equal(leer(dir, 'src/Root.tsx'), '// otra')
  })
})

test('top: el `foco` de una foto deja lo que importa en el centro de su tira', () => {
  const x = python(
    'import puestos\nfrom types import SimpleNamespace as N\n' +
      'o = N(proporcion=lambda s: 4 / 3)\n' +
      'print(json.dumps([puestos.Cuadro.encuadre(o, p, "", 200, 1200, (0.5, 0.45))[0] * (1600 - 200) for p in ({}, {"foco": [0.6, 0.5]}, {"foco": [0.01, 0.5]})]))'
  ) as number[]
  // Lo que se corre la foto: su centro, el 60 % (960 − 100) y, junto al borde, nada.
  assert.deepEqual(x.map(Math.round), [700, 860, 0])
})

test('top: «Renderizar» dibuja uno de antes como siempre, y uno de ahora por partes', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-top-final-'))
  try {
    const final = (edicion: object) => {
      mkdirSync(join(casa, 'src'), { recursive: true })
      writeFileSync(join(casa, 'src', 'edicion.json'), JSON.stringify(edicion))
      return python(
        `
import os, remate, runpy
van = []
os.chdir(sys.argv[1])
remate.rematar = lambda raiz, comp, prefijo, **k: van.append([comp, prefijo, bool(k.get("por_partes")), Path(str(k.get("cuadros"))).parent.parent.name])
sys.argv = ["final.py", sys.argv[1]]
runpy.run_path(${JSON.stringify(join(SKILL, 'scripts', 'final.py'))}, run_name="__main__")
print(json.dumps(van[0]))`,
        casa
      ) as [string, string, boolean, string]
    }
    const antes = final({ ancho: 1080, alto: 1920 })
    const ahora = final({ ancho: 1080, alto: 1920, mundo: 'cartel' })
    assert.deepEqual(antes, ['Top', 'top-', false, 'video-top'])
    assert.deepEqual(ahora, ['Top', 'top-', true, 'video-base'])
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('top: la caja que mueve la cámara de un clip está desde que se arma la línea, no desde que el clip entra', () => {
  // Dentro del `Sequence` no existía aún, y el mismo cuadro salía con cámara o sin ella según dónde empezara el render.
  const tsx = leer(SKILL, 'plantilla/src/Puestos.tsx')
  const caja = tsx.indexOf('<div className="pst-clip">')
  assert.ok(caja > 0 && caja < tsx.indexOf('<Sequence from={v.f0}'))
})

test('top: la guía nombra cada estructura, cada tratamiento, cada mundo, cada color y cada silueta que hay', () => {
  const hay = python(`
import aspecto, formas, ranking
print(json.dumps([*ranking.ESTRUCTURAS, *ranking.TRATAMIENTOS, *aspecto.MUNDOS, *aspecto.COLORES, *formas.FORMAS]))`) as string[]
  const guia = leer(SKILL, 'SKILL.md')
  assert.ok(PROPIOS.every((p) => hay.includes(p)))
  assert.deepEqual(
    hay.filter((x) => !new RegExp(`(?<![\\w-])${x}(?![\\w-])`).test(guia)),
    []
  )
  assert.ok(existsSync(join(dirname(SKILL), 'video-top', 'assets', 'puestos.css')))
})
