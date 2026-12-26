import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  anoEn,
  camaraEn,
  comparacionEn,
  frenteEn,
  largos,
  proyecta,
  puntoEn,
  relojEn,
  rutaEn,
  territorioEn
} from '../skills/mapas-animados/plantilla/src/mapa.ts'
import {
  type Armado,
  armar,
  type Capa,
  CUADRO,
  type Formato,
  leer,
  mercator,
  python,
  RAIZ,
  SKILL,
  suelta,
  sueltos,
  video
} from './pruebas-mapas-animados/proyecto.ts'

/*
 * El estilo «Mapas animados» (issue 703): cada tratamiento en los dos formatos, dónde cae cada cosa contra sus coordenadas
 * y los casos difíciles de un mapa. Lo que `--revisa` no deja pasar está en `mapas-animados-revision.test.ts`; lo del Editor,
 * en `mapas-animados-capas.test.ts`. No se genera voz ni imágenes ni se descarga nada.
 */

const FORMATOS = ['vertical', 'horizontal'] as const
// Lo que las redes no tapan, y lo que se lee cómodo en YouTube: x, y, x del final, y del final.
const SEGURO = { vertical: [80, 220, 920, 1440], horizontal: [96, 54, 1824, 1026] }
const MINIMA = { vertical: 36, horizontal: 28 }

// ——— Lo que compone el director

type Caja = [number, number, number, number]
const numero = (html: string, que: string) => Number(new RegExp(`[;"]${que}:(-?[\\d.]+)px`).exec(html)?.[1])

/** Los nombres del mapa, con su caja en cada cuadro. */
function nombres({ ed }: Armado) {
  return ed.clips
    .filter((c) => c.html.includes('data-ancla'))
    .map((c) => {
      const [x, y] = (/data-ancla="([^"]+)"/.exec(c.html)?.[1] ?? '').split(' ').map(Number)
      const [dx, dy, w, h] = (/data-corre="([^"]+)"/.exec(c.html)?.[1] ?? '').split(' ').map(Number)
      const caja = (f: number): Caja => {
        const cam = camaraEn(ed.mapa.camara, f)
        const [px, py] = proyecta(cam, ed.ancho, ed.alto, x + 360 * Math.round((cam.x - x) / 360), y)
        return [px + dx, py + dy, w, h]
      }
      return { c, texto: /ma-rotulo[^>]*>([^<]*)</.exec(c.html)?.[1] ?? '', tam: numero(c.html, 'font-size'), caja }
    })
}
const chocan = (a: Caja, b: Caja) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]

/** Que todo se lea: ningún nombre encima de otro ni fuera de lo seguro, y ninguna letra chica. */
function seLee(a: Armado, formato: Formato, que: string) {
  assert.deepEqual(
    a.fallos.filter((f) => !f.startsWith('aviso')),
    [],
    que
  )
  const [x0, y0, x1, y1] = SEGURO[formato]
  const ns = nombres(a)
  for (const n of ns) {
    assert.ok(n.tam >= MINIMA[formato] * 0.79, `${que}: «${n.texto}» a ${n.tam} px`)
    // El colchón es lo que tarda en entrar y en irse: ahí todavía no se lee.
    for (let f = n.c.f0 + 8; f < n.c.f1 - 8; f += 9) {
      const [x, y, w, h] = n.caja(f)
      const dice = `${que}: «${n.texto}» en el cuadro ${f}: ${[x, y, w, h].map(Math.round)}`
      assert.ok(x >= x0 - 24 && y >= y0 - 24 && x + w <= x1 + 24 && y + h <= y1 + 24, dice)
      for (const o of ns)
        if (o !== n && f >= o.c.f0 + 8 && f < o.c.f1 - 8)
          assert.ok(!chocan([x + 5, y + 5, w - 10, h - 10], o.caja(f)), `${dice}, encima de «${o.texto}»`)
    }
  }
  for (const c of a.ed.clips)
    for (const [, t] of c.html.matchAll(/font-size:([\d.]+)px/g))
      assert.ok(Number(t) >= MINIMA[formato] * 0.79, `${que}: letra de ${t} px en ${c.html.slice(0, 80)}`)
}

/** Los que no son un nombre: cada uno dentro de lo seguro. */
function dentro(clips: Capa[], formato: Formato, alto: number) {
  const [x0, y0, x1, y1] = SEGURO[formato]
  for (const c of clips) {
    if (c.html.includes('data-ancla')) continue
    const [, primero] = /^(<div[^>]*>)/.exec(c.html) ?? []
    assert.ok(primero, c.html)
    const [x, w] = [
      numero(primero, 'left'),
      numero(primero, 'max-width') || Number(/;width:(\d+)px/.exec(primero)?.[1])
    ]
    const [arriba, abajo] = [numero(primero, 'top'), numero(primero, 'bottom')]
    assert.ok(x >= x0 && x + w <= x1 + 1, `${formato}: de ${x} a ${x + w}: ${primero}`)
    assert.ok(Number.isNaN(arriba) ? alto - abajo <= y1 + 1 : arriba >= y0 && arriba < y1, `${formato}: ${primero}`)
  }
}

const TRATA = {
  territorio: 'territorios',
  ruta: 'rutas',
  flujo: 'flujos',
  frente: 'frentes',
  comparacion: 'comparaciones',
  lugares: 'pines',
  lugar: 'guias',
  foto: 'guias',
  texto: 'velos',
  capitulo: 'velos'
} as const

for (const formato of FORMATOS)
  test(`mapas: cada tratamiento se compone en ${formato}, con sus letras enteras y sin tapar otras`, () => {
    const vistos = new Set<string>()
    for (const cual of ['vuelta', 'roma'] as const) {
      const v = video(cual)
      try {
        const a = armar(v.dir, formato)
        const { ed } = a
        assert.deepEqual([ed.ancho, ed.alto], CUADRO[formato])
        seLee(a, formato, `${cual} en ${formato}`)
        dentro(ed.clips, formato, ed.alto)
        const { momentos } = JSON.parse(leer(v.dir, 'momentos.json')) as { momentos: Record<string, unknown>[] }
        assert.equal(ed.escenas.length, momentos.length)
        momentos.forEach((mo, k) => {
          const tipo = (Object.keys(TRATA) as (keyof typeof TRATA)[]).find(
            (t) => t in mo && !(t === 'texto' && 'lugar' in mo)
          )
          assert.ok(tipo)
          vistos.add(tipo)
          const { f0, f1 } = ed.escenas[k]
          const suyo = (ed.mapa[TRATA[tipo]] as { f0: number; f1: number }[]).filter((x) => x.f0 >= f0 && x.f0 < f1)
          assert.ok(suyo.length, `${cual}, momento ${k + 1} (${tipo}): no pinta nada`)
        })
      } finally {
        v.borrar()
      }
    }
    assert.deepEqual([...vistos].sort(), Object.keys(TRATA).sort())
  })

test('mapas: la plantilla pone cada punto donde el director', () => {
  const casos = [
    [
      [0, 0, 5, 0],
      [12, 41]
    ],
    [
      [-70, -30, 40, 0.5],
      [-68, -16]
    ],
    [
      [170, 10, 12, 0.3],
      [189, -20]
    ]
  ]
  const suyos = python(
    `import plano
print(json.dumps([plano.proyecta(tuple(c), 1920, 1080, plano.punto(*p)) for c, p in json.loads(sys.argv[1])]))`,
    JSON.stringify(casos)
  ) as [number, number][]
  casos.forEach(([[x, y, s, t], [lon, lat]], i) => {
    const mio = proyecta({ x, y, s, t }, 1920, 1080, lon, mercator(lat))
    assert.ok(Math.hypot(mio[0] - suyos[i][0], mio[1] - suyos[i][1]) < 0.01, `${mio} y ${suyos[i]}`)
  })
})

test('mapas: proyeccion.py da cada línea una vez y adelgaza sin mover las esquinas', () => {
  const [costas, fronteras, alturas, delgada] = python(`
import proyeccion as P
c, f = P.trazos()
linea = [[i / 10, 0.0] for i in range(101)] + [[10.0, 5.0]]
print(json.dumps([len(c), len(f), [P.mercator(x) for x in (0, 60, -60, 90, 84)], P.adelgaza(linea, 0.01)]))`)
  assert.ok(costas > 100 && fronteras > 100, `${costas} costas y ${fronteras} fronteras`)
  assert.ok(Math.abs(alturas[0]) < 1e-9 && Math.abs(alturas[1] - mercator(60)) < 1e-9)
  assert.ok(Math.abs(alturas[1] + alturas[2]) < 1e-9 && alturas[3] === alturas[4], 'los polos no se van al infinito')
  assert.deepEqual(delgada, [
    [0, 0],
    [10, 0],
    [10, 5]
  ])
})

test('mapas: los lugares y las paradas caen en sus coordenadas, y quien viaja llega a cada una en su fecha', () => {
  const v = video('vuelta')
  try {
    const { ed } = armar(v.dir, 'vertical')
    const mapa = JSON.parse(leer(v.dir, 'mapa.json'))
    const cerca = (x: number, y: number, l: { lon: number; lat: number }) =>
      Math.hypot(((((x - l.lon) % 360) + 540) % 360) - 180, y - mercator(l.lat)) < 0.01
    for (const p of ed.mapa.pines)
      assert.ok(
        Object.values(mapa.lugares as Record<string, { lon: number; lat: number }>).some((l) => cerca(p.x, p.y, l)),
        `nadie está en ${p.x}, ${p.y}`
      )
    // La vuelta entera: pasa por sus paradas en orden, y da la vuelta al mundo sin saltos.
    const r = ed.mapa.rutas.find((x) => x.viaja)
    const reloj = ed.mapa.relojes[0]
    assert.ok(r && reloj)
    const ls = largos(r.ps)
    for (const m of reloj.marcas) {
      const [x, y] = puntoEn(r.ps, ls, rutaEn(r, m.f))
      const p = mapa.rutas.vuelta.paradas.find(
        (q: { lugar: string }, i: number) => cerca(x, y, mapa.lugares[q.lugar]) && i === reloj.marcas.indexOf(m)
      )
      assert.ok(p, `en el cuadro ${m.f} (${m.texto}) va por ${x}, ${y}`)
    }
    const xs = r.ps.filter((_, i) => i % 2 === 0)
    assert.ok(Math.abs(xs[xs.length - 1] - xs[0] + 360) < 0.01, 'una vuelta al mundo son 360 grados')
    for (let i = 1; i < xs.length; i++) assert.ok(Math.abs(xs[i] - xs[i - 1]) < 12, 'un salto en la ruta')
  } finally {
    v.borrar()
  }
})

test('mapas: quien viaja no se sale de lo que se ve, tampoco al dar la vuelta al mundo', () => {
  for (const formato of FORMATOS) {
    const v = video('vuelta')
    try {
      const { ed } = armar(v.dir, formato)
      const [x0, y0, x1, y1] = SEGURO[formato]
      for (const r of ed.mapa.rutas.filter((x) => x.viaja)) {
        const ls = largos(r.ps)
        // Los primeros cuadros son el vuelo desde el momento anterior.
        for (let f = r.f0 ? r.f0 + 60 : 0; f < r.f1; f++) {
          const cam = camaraEn(ed.mapa.camara, f)
          const [a, b] = puntoEn(r.ps, ls, rutaEn(r, f))
          const [x, y] = proyecta(cam, ed.ancho, ed.alto, a + 360 * Math.round((cam.x - a) / 360), b)
          const dice = `${formato}, cuadro ${f}: ${Math.round(x)}, ${Math.round(y)}`
          assert.ok(x > x0 - 30 && x < x1 + 30 && y > y0 && y < y1, dice)
        }
      }
    } finally {
      v.borrar()
    }
  }
})

test('mapas: el año del reloj es siempre el de las fronteras que se ven', () => {
  const v = video('roma')
  try {
    const { ed } = armar(v.dir, 'horizontal')
    let miradas = 0
    for (const r of ed.mapa.relojes.filter((x) => x.tipo === 'ano')) {
      const t = ed.mapa.territorios.find((x) => x.f0 === r.f0 && !x.apagado)
      assert.ok(t)
      // Cada forma está entera justo en el cuadro en que el reloj da su año.
      for (const e of t.etapas.slice(1)) {
        const m = r.marcas.find((x) => x.f === e.b)
        assert.ok(m, `la forma del cuadro ${e.b} no tiene año`)
        assert.equal(territorioEn(t, e.b)?.k, 1)
        assert.ok(Math.abs(anoEn(r, e.b) - m.v) < 1e-6)
        miradas++
      }
      const anos = Array.from({ length: r.f1 - r.f0 }, (_, i) => anoEn(r, r.f0 + i))
      for (let i = 1; i < anos.length; i++) assert.ok(anos[i] >= anos[i - 1], 'el reloj no va hacia atrás')
    }
    assert.ok(miradas > 15, `${miradas}`)
  } finally {
    v.borrar()
  }
})

test('mapas: el video arranca con el mapa ya puesto, y su primera forma no se enseña como recién ganada', () => {
  const v = video('roma')
  try {
    const { ed } = armar(v.dir, 'horizontal')
    const primero = ed.mapa.territorios.find((t) => t.f0 === 0)
    assert.ok(primero)
    const e = territorioEn(primero, 0)
    assert.deepEqual([e?.k, e?.antes], [1, -1])
    for (const c of ed.clips.filter((x) => x.f0 === 0 && x.html.includes('data-ancla')))
      assert.match(c.html, /data-entra=""/)
  } finally {
    v.borrar()
  }
})

test('mapas: no hubo año cero, y un año de los primeros siglos dice su era', () => {
  const r = {
    f0: 0,
    f1: 100,
    tipo: 'ano' as const,
    marcas: [
      { f: 0, v: -2 },
      { f: 90, v: 2 }
    ],
    limites: [-2, 2] as [number, number],
    cortes: []
  }
  const dice = Array.from({ length: 91 }, (_, f) => relojEn(r, f))
  assert.deepEqual(dice[0], { texto: '2', era: 0 })
  assert.deepEqual(dice[90], { texto: '2', era: 1 })
  assert.ok(dice.every((d) => d.texto !== '0'))
  assert.equal(relojEn({ ...r, marcas: [{ f: 0, v: 1821 }] }, 5).era, -1)
})

test('mapas: la cámara va de principio a fin sin cortes ni tirones', () => {
  for (const [cual, formato] of [
    ['vuelta', 'vertical'],
    ['roma', 'horizontal']
  ] as const) {
    const v = video(cual)
    try {
      const { ed } = armar(v.dir, formato)
      let antes = camaraEn(ed.mapa.camara, 0)
      for (let f = 1; f < ed.duracion; f++) {
        const c = camaraEn(ed.mapa.camara, f)
        const pasa = Math.hypot(c.x - antes.x, c.y - antes.y) * Math.min(c.s, antes.s)
        assert.ok(pasa < ed.ancho * 0.09, `${cual}, cuadro ${f}: ${pasa.toFixed(0)} px de golpe`)
        assert.ok(Math.abs(Math.log(c.s / antes.s)) < 0.12, `${cual}, cuadro ${f}: de ${antes.s} a ${c.s}`)
        antes = c
      }
    } finally {
      v.borrar()
    }
  }
})

// ——— Los casos difíciles

const pais = (nombre: string, ...paises: string[]) => ({ territorios: { t: { nombre, paises, fuente: 'f' } } })
/** Dónde queda en pantalla la forma de un territorio, con la cámara ya quieta. */
function enPantalla({ ed, geo }: Armado, f: number): Caja {
  const t = ed.mapa.territorios[0]
  const cam = camaraEn(ed.mapa.camara, f)
  const ps = geo.formas[t.etapas[0].forma]
    .map((p) => suelta(p[0], geo.q))
    .map((r) => {
      const [x, n] = [r.reduce((s, q) => s + q[0], 0) / r.length, r.length]
      const gira = 360 * Math.round((cam.x - x) / 360)
      return { n, ps: r.map(([a, b]) => proyecta(cam, ed.ancho, ed.alto, a + gira, b)) }
    })
  // El trozo más grande: los islotes de un país no deciden su sitio.
  const grande = ps.sort((a, b) => b.n - a.n)[0].ps
  const [xs, ys] = [grande.map((p) => p[0]), grande.map((p) => p[1])]
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
}

for (const formato of FORMATOS) {
  test(`mapas, ${formato}: un país que cruza los 180 grados se ve junto y entero`, () => {
    for (const [nombre, iso] of [
      ['Rusia', 'RU'],
      ['Fiyi', 'FJ']
    ]) {
      const a = sueltos(pais(nombre, iso), [{ territorio: 't', titulo: nombre }], formato)
      for (const f of a.geo.formas)
        for (const p of f) {
          const ps = suelta(p[0], a.geo.q)
          for (let i = 1; i < ps.length; i++)
            assert.ok(Math.abs(ps[i][0] - ps[i - 1][0]) < 90, `${nombre}: una raya que cruza el mapa`)
          const xs = f.flatMap((q) => suelta(q[0], a.geo.q).map((v) => v[0]))
          assert.ok(Math.max(...xs) - Math.min(...xs) < 200, `${nombre}: repartido en las dos puntas del mapa`)
        }
      const [x, y, w, h] = enPantalla(a, 150)
      assert.ok(x > -5 && x + w < a.ed.ancho + 5 && y > 0 && y + h < a.ed.alto, `${nombre}: ${[x, y, w, h]}`)
      seLee(a, formato, nombre)
    }
  })

  test(`mapas, ${formato}: una isla diminuta se señala, y su nombre no la tapa`, () => {
    const a = sueltos(pais('Nauru', 'NR'), [{ territorio: 't', titulo: 'Nauru' }], formato)
    const [x, y, w, h] = enPantalla(a, 150)
    assert.ok(x > 80 && x + w < a.ed.ancho - 80 && y > 80 && y + h < a.ed.alto - 80)
    const n = nombres(a)
    assert.equal(n.length, 1)
    assert.ok(!chocan(n[0].caja(150), [x, y, w, h]), 'el nombre tapa la isla')
    seLee(a, formato, 'Nauru')
  })

  test(`mapas, ${formato}: un territorio enorme cabe`, () => {
    // El Imperio mongol en su mayor tamaño.
    const mapa = { territorios: { t: { nombre: 'Imperio mongol', de: 'Mongol Empire', fuente: 'f' } } }
    const a = sueltos(mapa, [{ territorio: 't', desde: 1250, hasta: 1250, titulo: 'El más grande de tierra' }], formato)
    const [x, y, w, h] = enPantalla(a, 150)
    assert.ok(x > 0 && x + w < a.ed.ancho && y > 0 && y + h < a.ed.alto, `${[x, y, w, h]}`)
    assert.ok(w > a.ed.ancho * 0.2, 'y no se queda chico')
    seLee(a, formato, 'mongoles')
  })

  test(`mapas, ${formato}: nombres largos y quince a la vez, todos puestos`, () => {
    const lugares = Object.fromEntries(
      [
        ['Santa Cruz de la Sierra', -63.18, -17.78],
        ['San Salvador de Jujuy', -65.3, -24.18],
        ['San Miguel de Tucumán', -65.22, -26.82],
        ['La Paz', -68.15, -16.5],
        ['Lima', -77.04, -12.05],
        ['Quito', -78.47, -0.18],
        ['Bogotá', -74.07, 4.71],
        ['Caracas', -66.9, 10.49],
        ['Manaos', -60.02, -3.1],
        ['Brasilia', -47.88, -15.79],
        ['Río de Janeiro', -43.2, -22.91],
        ['Asunción', -57.58, -25.26],
        ['Montevideo', -56.16, -34.9],
        ['Buenos Aires', -58.38, -34.6],
        ['Santiago de Chile', -70.67, -33.45]
      ].map(([nombre, lon, lat], i) => [`l${i}`, { nombre, lon, lat, fuente: 'f' }])
    )
    const a = sueltos({ lugares }, [{ lugares: Object.keys(lugares), titulo: 'Quince ciudades' }], formato)
    assert.equal(nombres(a).filter((n) => Object.values(lugares).some((l) => l.nombre === n.texto)).length, 15)
    seLee(a, formato, 'quince')
  })
}

test('mapas: lo que se compara conserva su tamaño real', () => {
  const a = sueltos({}, [{ comparacion: { este: 'GL', sobre: 'CD' }, titulo: 'Groenlandia' }], 'horizontal')
  const c = a.ed.mapa.comparaciones[0]
  const km2 = (r: number[]) => {
    let s = 0
    const lat = (y: number) => 2 * Math.atan(Math.exp((y * Math.PI) / 180)) - Math.PI / 2
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length
      s += (((r[j] - r[i]) * Math.PI) / 180) * (2 + Math.sin(lat(r[i + 1])) + Math.sin(lat(r[j + 1])))
    }
    return Math.abs((s * 6371 ** 2) / 2)
  }
  const mide = (f: number) => comparacionEn(c, f).reduce((s, r) => s + km2(r), 0)
  const [casa, alla] = [mide(c.a - 1), mide(c.b + 1)]
  // En el mapa Groenlandia parece del tamaño de África: mide 2,17 millones de km².
  assert.ok(Math.abs(casa / 2.17e6 - 1) < 0.08, `${casa}`)
  assert.ok(Math.abs(alla / casa - 1) < 0.02, `cambió de tamaño: ${casa} → ${alla}`)
})

test('mapas: el frente llega a cada línea en su fecha, y una zona en disputa de hoy se nombra', () => {
  const v = video('roma')
  try {
    const { ed } = armar(v.dir, 'horizontal')
    const f = ed.mapa.frentes[0]
    const reloj = ed.mapa.relojes.find((r) => r.f0 === f.f0)
    assert.ok(reloj)
    assert.deepEqual(
      reloj.marcas.map((m) => m.texto),
      ['122 d. C.', '142 d. C.', '162 d. C.']
    )
    reloj.marcas.forEach((m, i) => {
      if (i)
        frenteEn(f, m.f).linea.forEach((v, j) => {
          assert.ok(Math.abs(v - f.lineas[i][j]) < 1e-9)
        })
    })
    // El último momento lleva las fronteras de hoy: las disputas salen con su nombre y la línea lo explica.
    const { f0 } = ed.escenas[ed.escenas.length - 1]
    const final = ed.clips.filter((c) => c.f1 > f0 && c.f0 >= f0)
    assert.ok(final.some((c) => /Crimea/.test(c.html) && /en disputa/.test(c.html)))
    assert.ok(final.some((c) => /Rayado: zona en disputa/.test(c.html)))
    // Y las de Roma se dicen aproximadas, con su crédito.
    assert.ok(ed.clips.some((c) => c.f0 === 0 && /Fronteras aproximadas: Cliopatria \(CC BY 4\.0\)/.test(c.html)))
  } finally {
    v.borrar()
  }
})

test('mapas: FUENTES.md lleva cada fuente y el crédito que pide la licencia; capitulos.txt empieza en 0:00', () => {
  const v = video('roma')
  try {
    const cap = python(
      `
import hacer, montaje
raiz = Path(sys.argv[1])
leido, _ = montaje.revisar(raiz)
hacer.anotar_fuentes(raiz, leido, {})
escenas, _, _ = hacer.guion_en_tiempo(leido)
print(json.dumps(montaje.capitulos([{**m, "t0": e["t0"]} for m, e in zip(leido["momentos"], escenas)], "Roma")))`,
      v.dir
    ) as string
    const fuentes = leer(v.dir, 'FUENTES.md')
    for (const f of Object.values(JSON.parse(leer(v.dir, 'mapa.json')).fuentes as Record<string, { nombre: string }>))
      assert.ok(fuentes.includes(f.nombre), f.nombre)
    assert.match(fuentes, /Cliopatria.*creativecommons\.org\/licenses\/by\/4\.0.*simplificadas.*aproximadas/)
    const lineas = cap.trim().split('\n')
    assert.match(lineas[0], /^0:00 /)
    assert.ok(lineas.length >= 5, cap)
  } finally {
    v.borrar()
  }
})

test('mapas: los datos de otros llevan su licencia al lado y pesan poco', () => {
  const casa = join(SKILL, 'assets', 'fronteras')
  assert.match(readFileSync(join(casa, 'LICENCIA.txt'), 'utf8'), /CC BY 4\.0[\s\S]*Changes made[\s\S]*Public domain/)
  assert.ok(readFileSync(join(casa, 'pasado.json.gz')).length < 700_000)
})

test('mapas: los tres protagonistas de cada aspecto se distinguen también con daltonismo', () => {
  const css = readFileSync(join(SKILL, 'assets', 'tokens.css'), 'utf8')
  // Machado, Oliveira y Fernandes (2009), con severidad 1, sobre RGB lineal.
  const VISTAS = {
    normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
    deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881]
  }
  const lab = (hex: string, m: number[]) => {
    const c = [1, 3, 5].map((i) => {
      const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    const [r, g, b] = [0, 3, 6].map((i) => Math.min(1, Math.max(0, m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2])))
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
    const [x, y, z] = [
      f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047),
      f(0.2126 * r + 0.7152 * g + 0.0722 * b),
      f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
    ]
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
  }
  for (const aspecto of ['atlas', 'noche', 'cartel']) {
    const bloque = css.split(`[data-aspecto="${aspecto}"] {`)[1].split('}')[0]
    const c = [0, 1, 2].map((i) => new RegExp(`--c${i}: (#[0-9a-f]{6})`).exec(bloque)?.[1] ?? '')
    for (const [vista, m] of Object.entries(VISTAS))
      for (const [i, j] of [
        [0, 1],
        [0, 2],
        [1, 2]
      ]) {
        const [p, q] = [lab(c[i], m), lab(c[j], m)]
        const de = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
        assert.ok(de > 20, `${aspecto}, ${vista}: ${c[i]} y ${c[j]} a ${de.toFixed(1)}`)
      }
  }
})

test('mapas: la card es solo del creador, va en los dos idiomas y tiene su portada y su voz', () => {
  const cards = JSON.parse(readFileSync(join(RAIZ, 'cards.json'), 'utf8'))
  const c = (Array.isArray(cards) ? cards : cards.cards).find((x: { id: string }) => x.id === 'mapas-animados')
  assert.ok(c.soloCreador && c.voz.propia && c.en.voz.propia && c.en.title && c.en.description)
  assert.equal(c.lote.prefijo, 'mapas-')
  assert.deepEqual(Object.keys(c.en.etapas).sort(), c.etapas.map((e: { nombre: string }) => e.nombre).sort())
  assert.match(readFileSync(join(RAIZ, 'web', 'src', 'Iconos.tsx'), 'utf8'), new RegExp(`\\n  ${c.icon}: \\[`))
})
