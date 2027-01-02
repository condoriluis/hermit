import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { cae, corre, ladea, peines, tabla } from '../skills/por-dentro/plantilla/src/gigante/mide.ts'
import { encuadra, planoEn, reloj } from '../skills/por-dentro/plantilla/src/gigante/plan.ts'
import { conCapas, huellaDeCapa, piezasDeTexto } from '../skills/video-base/capas/edicion.ts'
import { rutaPython } from './medios.ts'
import { cambiar, conJson, leer, python, RAIZ, SKILL, video } from './pruebas-por-dentro/proyecto.ts'

/*
 * El aspecto `gigante` de «Por dentro»: un video como los de `pruebas-por-dentro/gigantes/` sale solo de sus datos. Aquí se mira lo
 * que `--revisa` no deja pasar y lo que el montaje promete con cualquier voz: ningún encuadre de más de tres segundos ni repetido,
 * nada sobre una cara o una cifra, y lo que se mide, a su medida.
 */
const GIGANTES = ['puente', 'ascensor', 'edificio'] as const
type Cual = (typeof GIGANTES)[number]
const FORMATOS = ['vertical', 'horizontal'] as const
type Zona = { techo: number; piso: number }
/** Lo más abajo que puede quedar una barbilla o una cifra: la caja de lo que se dice empieza en 1432 y en 936. */
const TOPE = { vertical: 1432 - 26, horizontal: 936 - 15 }
type Vista = {
  nombre: { es: string; en: string }
  dura: number
  minimo?: number
  exagera?: boolean
  pelicula?: boolean
  ambiente?: [string, number]
  golpes?: [number, string, number][]
}
type Catalogo = {
  formas: Record<string, { es: string; en: string }>
  gigantes: Record<Cual, { valor: number; formas: Record<string, string[]>; vistas: Record<string, Vista> }>
}
const json = <T>(...ruta: string[]) => JSON.parse(readFileSync(join(SKILL, ...ruta), 'utf8')) as T
const CATALOGO = json<Catalogo>('components', 'gigantes.json')
const ZONAS = json<{ huella: string } & Record<(typeof FORMATOS)[number], Record<Cual, Record<string, Zona[]>>>>(
  'components',
  'zonas.json'
)

type Capa = { id: string; f0: number; f1: number; z: number; html: string; pieza: string; editable?: boolean }
type Plano = {
  f0: number
  f1: number
  forma: string
  vista: string
  valor: number
  acerca?: number
  otra?: number
  letrero?: boolean
  estados?: Record<string, number>
}
type Armado = {
  /** Cada palabra de la voz, con su segundo. */
  voz: [number, string][]
  avisos: string[]
  golpes: [number, string, number][]
  ed: {
    ancho: number
    alto: number
    duracion: number
    clips: Capa[]
    escenas: { nombre: string; f0: number; f1: number }[]
    gigante: { cual: Cual; planos: Plano[] }
    portada: { v: { renglones: string[] }; h: { renglones: string[] } }
  }
}

/** Si hay un efecto con ese nombre, del estilo o de la base. */
const suenan = (s: string) =>
  ['por-dentro/sfx', 'video-base/assets/sfx'].some((k) => existsSync(join(RAIZ, 'skills', k, `${s}.wav`)))

/** Lo que dice la revisión, en un texto. */
function revisa(dir: string, formato = '') {
  const [malos, avisos] = python(
    `
import gigante
leido, malos = gigante.revisar(Path(sys.argv[1]), sys.argv[2] or None)
print(json.dumps([[f"{a}: {x}" for a, xs in malos.items() for x in xs], leido.get("avisos", [])], ensure_ascii=False))`,
    dir,
    formato
  ) as string[][]
  return { bien: !malos.length, dice: malos.join('\n'), avisos }
}

/** El video montado como lo hace `hacer.py`, con una voz `ritmo` veces más lenta que la de prueba. */
function armar(dir: string, formato: string, ritmo = 1): Armado {
  return python(
    `
import gigante
from momentos import tiempos_de_escenas
from subtitulos import palabras_tiempo
raiz, k = Path(sys.argv[1]), float(sys.argv[3])
leido, malos = gigante.revisar(raiz, sys.argv[2])
voz = [{**s, "start": s["start"] * k, "end": s["end"] * k} for s in json.loads((raiz / "revision" / "transcripcion.json").read_text(encoding="utf-8"))]
total = voz[-1]["end"] + gigante.RESPIRO
escenas = tiempos_de_escenas([{c: p[c] for c in ("palabra", "vez") if c in p} for p in leido["planos"]], voz, total, de="momentos.json")
h = gigante.componer(leido, escenas, palabras_tiempo(voz, 0.0), total)
print(json.dumps({"ed": h.edicion, "avisos": h.fallos, "golpes": h.golpes, "voz": [[a, w] for a, _, w in palabras_tiempo(voz, 0.0)]}, ensure_ascii=False))`,
    dir,
    formato,
    String(ritmo)
  )
}

function con<T>(cual: Cual, f: (dir: string) => T): T {
  const v = video(`gigantes/${cual}`)
  try {
    return f(v.dir)
  } finally {
    v.borrar()
  }
}

test('gigante: los tres videos de prueba pasan la revisión, en los dos formatos', () => {
  for (const cual of GIGANTES)
    con(cual, (dir) => {
      for (const formato of FORMATOS) assert.equal(revisa(dir, formato).dice, '', `${cual} ${formato}`)
    })
})

// biome-ignore lint/suspicious/noExplicitAny: se rompe a propósito
type Json = any
const momento = (i: number, f: (m: Json) => void) => (dir: string) =>
  conJson(dir, 'momentos.json', (d) => f(d.momentos.at(i)))
const REGLA = 2
// Lo que no puede salir: qué se rompe en el puente y qué tiene que decir la revisión.
const RECHAZA: [string, (dir: string) => void, RegExp][] = [
  ['un gigante que no existe', (d) => conJson(d, 'momentos.json', (x) => (x.gigante = 'presa')), /`gigante` es puente/],
  ['una forma que no existe', momento(1, (m) => (m.forma = 'dron')), /momento 2.*`forma` es gancho/],
  ['una vista de otro gigante', momento(1, (m) => (m.vista = 'cunas')), /la `vista` «cunas» no es de este gigante/],
  ['un campo inventado', momento(1, (m) => (m.camara = 'sube')), /«camara» no va aquí/],
  ['un gancho sin letrero', momento(0, (m) => delete m.letrero), /momento 1: sin `letrero`/],
  ['abrir sin gente', momento(0, (m) => (m.forma = 'entero')), /abre con un `gancho`/],
  ['acabar sin pregunta', momento(-1, (m) => (m.forma = 'entero')), /el último momento es `pregunta`/],
  ['una regla sin su hecho', momento(REGLA, (m) => delete m.hecho), /momento 3.*pon en `hecho`/],
  [
    'una regla cuyo hecho no lleva medida',
    (d) => conJson(d, 'hechos.json', (x) => delete x.hechos[0].medida),
    /el `hecho` lleva `"medida"/
  ],
  [
    'una medida que no cabe en su regla',
    (d) => conJson(d, 'hechos.json', (x) => (x.hechos[0].medida.valor = 84)),
    /84 m no se ven en su regla/
  ],
  ['un video sin regla', momento(REGLA, (m) => (m.forma = 'entero')), /sin `regla`/],
  [
    'la regla fuera de su momento',
    momento(1, (m) => (m.vista = 'regla')),
    /la regla solo sale en un momento de forma `regla`/
  ],
  [
    'la cifra sobre una vista que exagera',
    momento(1, (m) => (m.letrero = ['8,4 metros', 'de lado'])),
    /momento 2.*la vista lo enseña más grande/
  ],
  [
    'la cifra dicha sobre una vista que exagera',
    (d) => cambiar(d, 'guion.md', 'un gigante de acero', 'un gigante de 8,4 metros'),
    /momento 2.*la vista lo enseña más grande/
  ],
  [
    'una cifra que no está en los hechos',
    (d) => cambiar(d, 'guion.md', '8,4 metros', '9,7 metros'),
    /guion\.md: «9,7» no está en hechos\.json/
  ],
  [
    'un año de un letrero que no está en los hechos',
    (d) => cambiar(d, 'momentos.json', '"letrero": "1940"', '"letrero": "1950"'),
    /1950/
  ],
  [
    'un nombre que no está en los hechos',
    (d) => cambiar(d, 'guion.md', 'este puente', 'el puente Brunela'),
    /«Brunela» es un nombre y no está en hechos\.json/
  ],
  ['un hecho sin fuente', (d) => conJson(d, 'hechos.json', (x) => delete x.hechos[1].fuente), /hecho «cuelga»: sin/],
  ['un aviso en pantalla', momento(1, (m) => (m.letrero = ['Movimiento', 'exagerado'])), /suena a aviso/],
  [
    'el mismo encuadre dos veces seguidas',
    momento(REGLA, (m) => (m.vista = m.pasos[0].vista = 'regla')),
    /la vista «regla» es el mismo encuadre que se acaba de ver/
  ],
  [
    'una frase que no se alcanza a ver',
    (d) => cambiar(d, 'guion.md', 'En 1940 este se torció sin control hasta', 'En 1940 hasta'),
    /no alcanzan para ver/
  ],
  [
    'un letrero que no cabe',
    momento(1, (m) => (m.letrero = ['Extraordinariamente', 'incomprensible', 'desproporcionado'])),
    /el letrero taparía una cara o una cifra, o no cabe/
  ],
  [
    'un letrero sobre una cara',
    (d) =>
      momento(0, (m) => {
        m.vista = 'cara'
        m.letrero = ['Se mueve', 'pero nunca', 'se cae']
      })(d),
    /el letrero taparía una cara/
  ],
  [
    'el lente tan cerrado que el subtítulo tapa una cara',
    momento(-1, (m) => (m.acerca = 2)),
    /`acerca` va de 1 a 1\.35/
  ],
  [
    'nombrar el frío con los autos ya delante de los dientes',
    momento(-2, (m) => m.pasos.push({ palabra: 'con frío', vista: 'junta' })),
    /«frio» se dice cuando ya no se ve «Los dientes de acero»/
  ],
  ['una hora que no existe', momento(1, (m) => (m.hora = 25)), /`hora` va de 0 a 3/],
  ['un escenario', (d) => conJson(d, 'momentos.json', (x) => (x.escenario = 'mar')), /sin `escenario`/],
  [
    'una portada que no se lee',
    (d) => conJson(d, 'momentos.json', (x) => (x.portada_titulo = 'Extraordinariamente incomprensible')),
    /`portada_titulo` no cabe/
  ]
]

test('gigante: la revisión no deja pasar lo que no es cierto, lo que tapa ni lo que se repite', () => {
  for (const [que, rompe, dice] of RECHAZA)
    con('puente', (dir) => {
      rompe(dir)
      const r = revisa(dir, 'vertical')
      assert.match(r.dice, dice, que)
    })
})

test('gigante: con cualquier voz, ningún encuadre pasa de tres segundos ni se repite, y la regla solo sale con su cifra', () => {
  for (const cual of GIGANTES)
    con(cual, (dir) => {
      for (const ritmo of [0.87, 1, 1.12]) {
        const { ed } = armar(dir, 'vertical', ritmo)
        const { planos } = ed.gigante
        const q = `${cual}, ritmo ${ritmo}`
        assert.equal(planos[0].f0, 0)
        assert.equal(planos.at(-1)?.f1, ed.duracion)
        for (const [i, p] of planos.entries()) {
          // Con la voz de verdad, un plano aguanta cuatro décimas antes que poner otro que no toca. El que cambia con lo que se
          // dice, desde cada cambio.
          const cambia = [0, ...Object.values(p.estados ?? {}), (p.f1 - p.f0) / 30]
          const dura = Math.max(...cambia.slice(1).map((x, k) => x - cambia[k]))
          assert.ok(dura <= 3.45, `${q}: «${p.vista}» dura ${dura} s`)
          if (ritmo === 1) assert.ok(dura <= 3.2, `${q}: «${p.vista}» dura ${dura} s`)
          if (i) assert.equal(p.f0, planos[i - 1].f1, `${q}: hay un hueco antes de «${p.vista}»`)
          if (i) assert.notEqual(p.vista, planos[i - 1].vista, `${q}: «${p.vista}» va dos veces seguidas`)
          if (CATALOGO.gigantes[cual].formas.regla.includes(p.vista)) assert.equal(p.forma, 'regla', q)
        }
        const veces = new Map<string, number[]>()
        for (const p of planos) veces.set(p.vista, [...(veces.get(p.vista) ?? []), p.otra ?? 0])
        for (const [v, lados] of veces)
          for (const [i, l] of lados.entries())
            if (i) assert.notEqual(l, lados[i - 1], `${q}: «${v}» vuelve desde el mismo lado`)
        assert.ok(veces.size >= 12, `${q}: solo ${veces.size} vistas distintas`)
      }
    })
})

test('gigante: los dientes se cierran al decir «calor» y se abren al decir «frío», sin que otra vista los tape', () =>
  con('puente', (dir) => {
    for (const formato of FORMATOS)
      for (const ritmo of [0.87, 1, 1.12]) {
        const { ed, voz, golpes, avisos } = armar(dir, formato, ritmo)
        const q = `${formato}, ritmo ${ritmo}`
        assert.deepEqual(avisos, [], q)
        const dice = (w: RegExp) => voz.find(([, x]) => w.test(x))?.[0] ?? Number.NaN
        const p = ed.gigante.planos.find((x) => x.vista === 'dientes')
        assert.ok(p?.estados, q)
        const [desde, hasta] = [p.f0 / 30, p.f1 / 30]
        // La frase entera es suya: de «dientes» a «abren».
        assert.ok(Math.abs(desde - dice(/^dientes/i)) < 0.05 && hasta > dice(/^abren/i) + 0.3, q)
        for (const [estado, palabra] of [
          ['calor', /^calor/i],
          ['frio', /^frío/i]
        ] as const) {
          const en = dice(palabra)
          assert.ok(Math.abs(desde + p.estados[estado] - en) < 0.04, `${q}: «${estado}» entra fuera de su palabra`)
          assert.ok(
            golpes.some(([t, s]) => s === 'desliza' && t >= en && t < en + 0.15),
            `${q}: «${estado}» no suena con su palabra`
          )
        }
        assert.ok(hasta - dice(/^frío/i) >= 1, `${q}: el frío se ve ${hasta - dice(/^frío/i)} s`)
        // Y lo que se dibuja: abiertos hasta «calor», cerrados y sin frío hasta «frío», abiertos y helados después.
        const ve = (t: number) => peines(t - desde, p.estados ?? {})
        assert.deepEqual(ve(dice(/^calor/i) - 0.02), { abre: 0.4, frio: 0 }, q)
        const cerrados = ve(dice(/^frío/i) - 0.1)
        assert.ok(cerrados.abre < 0.06 && cerrados.frio === 0, `${q}: ${JSON.stringify(cerrados)}`)
        const abiertos = ve(dice(/^frío/i) + 0.9)
        assert.ok(abiertos.abre > 0.39 && abiertos.frio === 1, `${q}: ${JSON.stringify(abiertos)}`)
      }
  }))

test('gigante: nada tapa una cara ni una cifra, en los dos formatos, y cada letrero cabe en su cuadro', () => {
  const px = (html: string, que: string) => Number(new RegExp(`${que}:(-?[\\d.]+)px`).exec(html)?.[1])
  for (const cual of GIGANTES)
    con(cual, (dir) => {
      for (const formato of FORMATOS) {
        const { ed, golpes } = armar(dir, formato)
        const medio = ed.alto / 2
        for (const c of ed.clips.filter((x) => /pd-placa/.test(x.html))) {
          const p = ed.gigante.planos.find((x) => c.f0 >= x.f0 && c.f0 < x.f1)
          assert.ok(p?.letrero, `${cual} ${formato}: un letrero en un plano que no le deja sitio`)
          const techo = medio + (ZONAS[formato][cual][p.vista][p.otra ?? 0].techo * ed.alto - medio) * (p.acerca ?? 1)
          assert.ok(
            px(c.html, 'top') < techo,
            `${cual} ${formato}: «${piezasDeTexto(c.html)}» cae sobre una cara en ${p.vista}`
          )
        }
        for (const c of ed.clips.filter((x) => x.pieza === 'subtitulo'))
          for (const p of ed.gigante.planos.filter((x) => x.f0 < c.f1 && x.f1 > c.f0)) {
            const piso = medio + (ZONAS[formato][cual][p.vista][p.otra ?? 0].piso * ed.alto - medio) * (p.acerca ?? 1)
            assert.ok(piso <= TOPE[formato], `${cual} ${formato}: lo que se dice tapa ${p.vista}`)
          }
        for (const [, suena] of golpes) assert.ok(suenan(suena), `falta ${suena}.wav`)
        assert.ok(ed.portada.v.renglones.length && ed.portada.h.renglones.length)
      }
    })
})

test('gigante: en ninguna vista, tampoco cuando vuelve, queda una cara o una cifra bajo el subtítulo', () => {
  for (const f of FORMATOS)
    for (const cual of GIGANTES)
      for (const [v, lados] of Object.entries(ZONAS[f][cual])) {
        assert.equal(lados.length, 3, v)
        for (const [k, z] of lados.entries())
          assert.ok(z.piso * (f === 'vertical' ? 1920 : 1080) <= TOPE[f], `${cual} ${v}, vez ${k + 1}, ${f}: la tapa`)
      }
})

test('gigante: cada número de una regla va en su raya, y la tabla lo lleva entero', () => {
  const ancho = (x: string) => x.length * 0.6
  for (const [valor, dice] of [
    [0.03, '0 1 2 3'],
    [0.6, '0 20 40 60'],
    [8.4, '0 2 4 6 8']
  ] as const) {
    const r = tabla(valor, valor * 0.3, ancho)
    assert.equal(r.numeros.map((n) => n.dice).join(' '), dice)
    for (const [i, n] of r.numeros.entries()) {
      assert.ok(Math.abs(n.x - Number(n.dice) / (valor < 1 ? 100 : 1)) < 1e-9, `${n.dice} no está en su raya`)
      const medio = (ancho(n.dice) * r.k) / 2
      assert.ok(n.x - medio > -r.sobra && n.x + medio < valor + r.sobra, `${n.dice} se sale de la tabla`)
      const antes = r.numeros[i - 1]
      if (antes) assert.ok(n.x - medio > antes.x + (ancho(antes.dice) * r.k) / 2, `${n.dice} choca con el de antes`)
    }
  }
})

test('gigante: lo que se ve junto a una regla llega a la medida de su hecho y no pasa de ahí', () => {
  for (const [que, mueve, valores] of [
    ['el puente', ladea, [3, 8.4, 12]],
    ['la cabina', (t: number, v: number) => cae(t, v).y, [0.3, 1.2, 2.4]],
    ['el edificio', corre, [0.2, 0.6, 1.5]]
  ] as const)
    for (const valor of valores) {
      const ve = Array.from({ length: 120 }, (_, f) => mueve(f / 30, valor))
      assert.ok(Math.max(...ve) <= valor + 1e-9, `${que}: se mueve ${Math.max(...ve)} de ${valor}`)
      assert.ok(Math.max(...ve) >= valor * 0.999, `${que}: no llega a ${valor}`)
      assert.ok(Math.min(...ve) >= 0, que)
    }
})

test('gigante: el plan dice qué se ve en cada cuadro, y a lo ancho le deja sitio al letrero', () => {
  const planos = [
    { f0: 0, f1: 30, forma: 'gancho', vista: 'autos' },
    { f0: 30, f1: 60, forma: 'regla', vista: 'regla' }
  ]
  assert.deepEqual(
    [0, 29, 30, 99].map((f) => planoEn(planos, f).vista),
    ['autos', 'autos', 'regla', 'regla']
  )
  // El último cuadro empata con el primero: el video se repite sin salto.
  const vuelta = reloj(1800, 30, 1800) / (45 / 14)
  assert.ok(Math.abs(vuelta - Math.round(vuelta)) < 1e-9)
  const c = { pos: [0, 0, 5], mira: [0, 0, 0], fov: 50, corre: [0, 0] } as Parameters<typeof encuadra>[0]
  assert.ok(encuadra(c, { letrero: true }, 1920, 1080).corre[0] > encuadra(c, {}, 1920, 1080).corre[0])
  // Una vista que vuelve rodea lo que mira, a la misma distancia.
  for (const otra of [1, 2]) {
    const q = encuadra(c, { otra }, 1080, 1920)
    assert.ok(Math.abs(q.pos[0]) > 1 && Math.abs(Math.hypot(...q.pos) - 5) < 1e-9)
  }
  assert.ok(encuadra(c, { acerca: 1.3 }, 1080, 1920).fov < encuadra(c, {}, 1080, 1920).fov)
})

test('gigante: el catálogo, la plantilla, la guía y los sonidos hablan de lo mismo, en los dos idiomas', () => {
  const guia = readFileSync(join(SKILL, 'GIGANTE.md'), 'utf8')
  for (const [forma, nombre] of Object.entries(CATALOGO.formas)) {
    assert.ok(nombre.es && nombre.en, forma)
    assert.ok(guia.includes(`\`${forma}\``), `la guía no cuenta la forma ${forma}`)
  }
  for (const cual of GIGANTES) {
    const { formas, vistas } = CATALOGO.gigantes[cual]
    const suyo = readFileSync(join(SKILL, 'plantilla', 'src', 'gigante', `${cual}.ts`), 'utf8')
    assert.deepEqual(Object.keys(formas), Object.keys(CATALOGO.formas), cual)
    const usadas = new Set(Object.values(formas).flat())
    assert.deepEqual([...usadas].sort(), Object.keys(vistas).sort(), `${cual}: vistas que ninguna forma usa`)
    for (const [v, x] of Object.entries(vistas)) {
      assert.match(suyo, new RegExp(`\\n {2}${v}(?:: |,|\\()`), `${cual}: la vista ${v} no está dibujada`)
      assert.ok(guia.includes(`\`${v}\``), `la guía no cuenta la vista ${v}`)
      assert.ok(x.nombre.es && x.nombre.en && x.dura <= 3 && (x.minimo ?? 1) <= x.dura, `${cual} ${v}`)
      for (const f of FORMATOS) assert.ok(ZONAS[f][cual][v], `${cual} ${v}: sin medir en ${f}`)
      for (const s of [x.ambiente?.[0], ...(x.golpes ?? []).map((g) => g[1])].filter(Boolean))
        assert.ok(suenan(s as string), `${cual} ${v}: falta ${s}.wav`)
    }
    for (const v of formas.regla) assert.ok(!vistas[v].exagera, `${cual}: la regla ${v} no puede exagerar`)
  }
})

test('gigante: las zonas de las caras están medidas con las vistas de ahora', async () => {
  const { huella } = await import(pathToFileURL(join(SKILL, 'scripts', 'zonas.mjs')).href)
  assert.equal(huella(), ZONAS.huella, 'cambió una vista: node skills/por-dentro/scripts/zonas.mjs <proyecto>')
})

test('gigante: el motor 3D es uno, el de Datos animados, y cada proyecto recibe su copia', () => {
  const suyo = join(RAIZ, 'skills', 'datos-animados', 'plantilla', 'src', 'mundo')
  assert.ok(!existsSync(join(SKILL, 'plantilla', 'src', 'mundo')), 'el mundo no se copia al repo')
  const casa = mkdtempSync(join(tmpdir(), 'hermit-gigante-'))
  try {
    // Un proyecto de antes de este aspecto también lo recibe.
    mkdirSync(join(casa, 'src'))
    python('import hacer\nhacer.al_dia(Path(sys.argv[1]))\nprint("[]")', casa)
    const van = readdirSync(suyo).filter((f) => /\.tsx?$/.test(f))
    assert.deepEqual(readdirSync(join(casa, 'src', 'mundo')).sort(), van.sort())
    for (const f of van) assert.equal(leer(casa, `src/mundo/${f}`), leer(suyo, f))
    for (const f of ['Dentro.tsx', 'Portada.tsx', 'gigante/Mundo.tsx', 'gigante/puente.ts'])
      assert.equal(leer(casa, `src/${f}`), leer(join(SKILL, 'plantilla'), `src/${f}`))
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('gigante: detrás de un Suspense, la espera del render se pide ya montado', () => {
  // Pedida al empezar, la de un intento que React deja a medias no la suelta nadie, y el cuadro no llega nunca.
  for (const f of ['por-dentro/plantilla/src/gigante/Lienzo.tsx', 'datos-animados/plantilla/src/mundo/Lienzo.tsx']) {
    const codigo = readFileSync(join(RAIZ, 'skills', f), 'utf8')
    assert.match(codigo, /delayRender\(/, f)
    assert.doesNotMatch(codigo, /useState\(\(\) => delayRender\(/, f)
  }
  for (const f of ['por-dentro/plantilla/src/Dentro.tsx', 'datos-animados/plantilla/src/Datos.tsx']) {
    const espera = /const Espera: FC = [\s\S]+?\n};/.exec(readFileSync(join(RAIZ, 'skills', f), 'utf8'))?.[0] ?? ''
    assert.match(espera, /useLayoutEffect\(\(\) => \{[\s\S]*delayRender\(/, f)
    assert.doesNotMatch(espera, /useState/, f)
  }
})

test('gigante: en el Editor se cambia cada letrero, y sigue colgado', () =>
  con('puente', (dir) => {
    const { ed } = armar(dir, 'vertical')
    // Los tramos se leen: ni una palabra del código.
    assert.deepEqual(
      ed.escenas.slice(0, 3).map((e) => e.nombre),
      ['01 Lo que asusta', '02 El gigante entero', '03 Cuánto mide de verdad']
    )
    const placas = ed.clips.filter((c) => /pd-placa/.test(c.html))
    assert.ok(placas.length > 10 && placas.every((c) => c.editable && ['titular', 'texto'].includes(c.pieza)))
    const suya = placas.find((c) => piezasDeTexto(c.html).join(' ').toUpperCase() === 'MOVERSE')
    assert.ok(suya)
    const huella = huellaDeCapa(suya.pieza, suya.html, suya.f0, suya.f1)
    const { clips } = conCapas(ed.clips, { capas: { [suya.id]: { huella, texto: 'BAILAR' } } }, ed.duracion)
    const html = clips.find((c) => c.id === suya.id)?.html ?? ''
    assert.ok(html.includes('BAILAR') && /data-placa/.test(html))
  }))

test('gigante: lo que se exagera sale en FUENTES.md, y en el video no', () =>
  con('puente', (dir) => {
    python(
      'import gigante, hacer\nr = Path(sys.argv[1])\nhacer.anotar_fuentes(r, gigante.revisar(r, None)[0])\nprint("[]")',
      dir
    )
    const fuentes = leer(dir, 'FUENTES.md')
    assert.match(fuentes, /se ve más grande y más rápido que el de verdad/)
    assert.match(fuentes, /8\.4 metros y ni uno más/)
    const visto = armar(dir, 'vertical')
      .ed.clips.flatMap((c) => piezasDeTexto(c.html))
      .join(' ')
    assert.doesNotMatch(visto, /exagera|ilustrativ|escala/i)
  }))

test('gigante: el ambiente cruza de un lugar a otro sin cortes y dura lo que el video', () =>
  con('ascensor', (dir) => {
    const [dura, total, salto] = python(
      `
import gigante, wave, array
raiz = Path(sys.argv[1])
leido, _ = gigante.revisar(raiz, "vertical")
ed = {"duracion": 240, "fps": 30, "gigante": {"planos": [{"f0": 0, "f1": 90, "vista": "caida"}, {"f0": 90, "f1": 170, "vista": "edificio"}, {"f0": 170, "f1": 240, "vista": "llegada"}]}}
with wave.open(str(gigante.ambiente(leido, ed, raiz / "a.wav"))) as w:
    n, r, c = w.getnframes(), w.getframerate(), w.getnchannels()
    x = array.array("h", w.readframes(n))[::c]
print(json.dumps([n / r, 8, max(abs(b - a) for a, b in zip(x, x[1:])) / 32768]))`,
      dir
    ) as number[]
    assert.ok(dura >= total && dura < total + 1, `dura ${dura}`)
    assert.ok(salto < 0.2, `un salto de ${salto}`)
  }))

test('gigante: cada sonido suyo sale de su receta', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-gigante-'))
  try {
    writeFileSync(join(casa, 'nada'), '')
    const salen = python('import sonidos\nprint(json.dumps(sorted(sonidos.GIGANTES)))') as string[]
    const hay = readdirSync(join(SKILL, 'sfx')).map((f) => f.replace(/\.wav$/, ''))
    for (const s of ['viento', 'hueco', 'temblor', 'metal', 'freno', 'derrumbe'])
      assert.ok(salen.includes(s) && hay.includes(s), s)
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('gigante: hacer.py --revisa lo comprueba desde fuera, sin objeto.json', () =>
  con('edificio', (dir) => {
    mkdirSync(join(dir, 'public'), { recursive: true })
    assert.ok(!existsSync(join(dir, 'objeto.json')))
    const dice = execFileSync(
      rutaPython(),
      ['-I', '-B', '-X', 'utf8', join(SKILL, 'scripts', 'hacer.py'), '--en', dir, '--revisa'],
      { encoding: 'utf8' }
    )
    assert.match(dice, /✓ hechos\.json, guion\.md y momentos\.json bien/)
    assert.ok(!existsSync(join(dir, 'node_modules')), 'revisar no instala nada')
  }))

test('un gigante sale con la calidad de todos los estilos, también al rehacerlo desde el Editor (#850)', () => {
  const op = python('import hacer\nprint(json.dumps(hacer.calidad({"aspecto": "gigante"})))') as string[]
  assert.deepEqual(op, ['--navegadores=auto'])
  const final = readFileSync(join(import.meta.dirname, '..', 'skills', 'por-dentro', 'scripts', 'final.py'), 'utf8')
  assert.match(final, /calidad=\("--navegadores=auto",\) if gigante/)
})
