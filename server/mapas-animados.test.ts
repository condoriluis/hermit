import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  type Escena,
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
  bordes,
  COLORES,
  Escenario,
  FILTRO,
  filtroEn,
  HORAS,
  mirada,
  quienes,
  reparte
} from '../skills/mapas-animados/plantilla/src/escena.ts'
import { redondo } from '../skills/mapas-animados/plantilla/src/suelo.ts'
import { MEDIOS, PIEZAS, pieza } from '../skills/mapas-animados/plantilla/src/piezas.ts'
import {
  type Armado,
  type Aspecto,
  armar,
  type Capa,
  conJson,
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
const MINIMA = { vertical: 36, horizontal: 34 }

const montajes = new Map<string, Armado>()
/** Un video de prueba tal como viene, montado una sola vez para todos los tests que solo lo miran. */
function montado(cual: 'vuelta' | 'roma', formato: Formato, aspecto?: Aspecto): Armado {
  const clave = [cual, formato, aspecto ?? ''].join()
  const ya = montajes.get(clave)
  if (ya) return ya
  const v = video(cual)
  try {
    const a = armar(v.dir, formato, aspecto)
    montajes.set(clave, a)
    return a
  } finally {
    v.borrar()
  }
}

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

/** Que nadie sitúe mal un lugar: cada nombre junto al suyo, y su línea sin cruzar otro nombre ni otra línea. */
function seSitua(a: Armado, que: string) {
  type Raya = [number, number, number, number]
  const cruza = ([ax, ay, bx, by]: Raya, [cx, cy, dx, dy]: Raya) => {
    const lado = (px: number, py: number, qx: number, qy: number, x: number, y: number) =>
      (qx - px) * (y - py) - (qy - py) * (x - px) > 0
    return (
      lado(ax, ay, bx, by, cx, cy) !== lado(ax, ay, bx, by, dx, dy) &&
      lado(cx, cy, dx, dy, ax, ay) !== lado(cx, cy, dx, dy, bx, by)
    )
  }
  const todos = nombres(a)
  const ns = todos.filter((n) => !/ma-(territorio|zona|valor)"/.test(n.c.html))
  let lineas = 0
  for (const n of ns) {
    const [dx, dy, w, h] = (/data-corre="([^"]+)"/.exec(n.c.html)?.[1] ?? '').split(' ').map(Number)
    const [cx, cy] = [Math.min(Math.max(0, dx), dx + w), Math.min(Math.max(0, dy), dy + h)]
    const lejos = Math.hypot(cx, cy)
    assert.ok(
      lejos <= Math.min(a.ed.ancho, a.ed.alto) * 0.125,
      `${que}: «${n.texto}» a ${Math.round(lejos)} px de su lugar`
    )
    if (!n.c.html.includes('ma-hilo')) continue
    lineas++
    const raya = (m: (typeof ns)[number], f: number): Raya => {
      const [mx, my, mw, mh] = m.caja(f)
      const [ex, ey] = (/data-corre="([^"]+)"/.exec(m.c.html)?.[1] ?? '').split(' ').map(Number)
      const [px, py] = [mx - ex, my - ey]
      return [px, py, Math.min(Math.max(px, mx), mx + mw), Math.min(Math.max(py, my), my + mh)]
    }
    for (let f = n.c.f0 + 8; f < n.c.f1 - 8; f += 9)
      for (const o of todos) {
        if (o === n || f < o.c.f0 + 8 || f >= o.c.f1 - 8) continue
        const suya = raya(n, f)
        const [x, y, ow, oh] = o.caja(f)
        const dice = `${que}: la línea de «${n.texto}» cruza, en el cuadro ${f},`
        assert.ok(
          !cruza(suya, [x, y, x + ow, y + oh]) && !cruza(suya, [x, y + oh, x + ow, y]),
          `${dice} el nombre «${o.texto}»`
        )
        if (o.c.html.includes('ma-hilo')) assert.ok(!cruza(suya, raya(o, f)), `${dice} la de «${o.texto}»`)
      }
  }
  return lineas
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
  recuento: 'escenas',
  escena: 'escenas',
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
        // Los dos videos bajan a sus lugares; aquí uno se queda en tarjeta y otro en frase, para que estén todos.
        if (cual === 'roma')
          conJson(v.dir, 'momentos.json', (x) => {
            const en = (palabra: string) => x.momentos.findIndex((m: { palabra: string }) => m.palabra === palabra)
            const { escena: _, ...zama } = x.momentos[en('202')]
            x.momentos[en('202')] = { ...zama, texto: 'Aníbal pierde la batalla que decide la guerra' }
            x.momentos[en('gobernaba')] = { palabra: 'gobernaba', texto: 'A pie, a caballo y en barco de vela' }
          })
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
    const dia = (iso: string) => Number(iso.slice(0, 4)) + (Number(iso.slice(5, 7)) - 1) / 12
    const vistas = reloj.marcas.map((m) => {
      const [x, y] = puntoEn(r.ps, ls, rutaEn(r, m.f))
      const i = mapa.rutas.vuelta.paradas.findIndex(
        (q: { lugar: string; fecha?: string }) =>
          !!q.fecha && cerca(x, y, mapa.lugares[q.lugar]) && Math.abs(dia(q.fecha) - m.v) < 0.09
      )
      assert.ok(i >= 0, `en el cuadro ${m.f} (${m.texto}) va por ${x}, ${y}`)
      return i
    })
    // Las que no llevan fecha no tienen marca: por ahí se pasa.
    assert.deepEqual(
      [...new Set(vistas)],
      mapa.rutas.vuelta.paradas.flatMap((q: { fecha?: string }, i: number) => (q.fecha ? [i] : []))
    )
    const xs = r.ps.filter((_, i) => i % 2 === 0)
    assert.ok(Math.abs(xs[xs.length - 1] - xs[0] + 360) < 0.01, 'una vuelta al mundo son 360 grados')
    for (let i = 1; i < xs.length; i++) assert.ok(Math.abs(xs[i] - xs[i - 1]) < 12, 'un salto en la ruta')
  } finally {
    v.borrar()
  }
})

test('mapas: quien viaja no se sale de lo que se ve, tampoco al dar la vuelta al mundo', () => {
  for (const formato of FORMATOS) {
    const { ed } = montado('vuelta', formato)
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
  }
})

test('mapas: una vuelta al mundo acaba con todas sus paradas a la vista, dure lo que dure', () => {
  const v = video('vuelta')
  try {
    const { lugares, rutas } = JSON.parse(leer(v.dir, 'mapa.json'))
    for (const formato of FORMATOS)
      for (const cola of [1.8, 2.8]) {
        const { ed } = armar(v.dir, formato, undefined, cola)
        const cam = camaraEn(ed.mapa.camara, ed.duracion - 1)
        for (const { lugar } of rutas.vuelta.paradas) {
          const { lon, lat } = lugares[lugar]
          const x = proyecta(cam, ed.ancho, ed.alto, lon + 360 * Math.round((cam.x - lon) / 360), mercator(lat))[0]
          assert.ok(x > 0 && x < ed.ancho, `${formato}, ${cola} s: ${lugar} en ${Math.round(x)}`)
        }
      }
  } finally {
    v.borrar()
  }
})

test('mapas: de camino, el reloj dice de cuándo a cuándo; la fecha exacta, solo parado en ella', () => {
  for (const [cual, formato] of [
    ['vuelta', 'vertical'],
    ['vuelta', 'horizontal'],
    ['roma', 'horizontal']
  ] as const) {
    const { ed } = montado(cual, formato)
    let vistos = 0
    for (const reloj of ed.mapa.relojes.filter((r) => r.tipo === 'fecha')) {
      const r = ed.mapa.rutas.find((x) => x.viaja && x.f0 === reloj.f0)
      const frente = ed.mapa.frentes.find((x) => x.f0 === reloj.f0)
      const pasos = r?.marcas.map((m) => [m.f, m.u]) ?? frente?.marcas.map((m) => [m.f, m.i]) ?? []
      pasos.slice(1).forEach(([f, u], i) => {
        if (u === pasos[i][1]) return
        vistos++
        // A mitad de camino entre dos paradas: un tramo, o el año si las dos son del mismo. Nunca un día.
        const { texto } = relojEn(reloj, Math.round((f + pasos[i][0]) / 2))
        const [antes, luego] = [relojEn(reloj, pasos[i][0] - 1).texto, texto]
        assert.doesNotMatch(texto, /^\d+ [a-z]{3} \d{4}$/, `${cual}, cuadro ${f}: va de camino y dice «${texto}»`)
        assert.ok(/ – /.test(texto) || antes === luego, `${cual}, cuadro ${f}: de «${antes}» a «${luego}»`)
        // Cada tramo dura lo que tarda en leerse.
        const cambios = reloj.marcas.filter((m, j) => m.texto !== reloj.marcas[j - 1]?.texto)
        cambios.slice(1).forEach((m, j) => {
          assert.ok(m.f - cambios[j].f >= 10, `${cual}: «${cambios[j].texto}» dura ${m.f - cambios[j].f} cuadros`)
        })
      })
    }
    assert.ok(vistos >= 3, `solo ${vistos} trayectos`)
  }
})

test('mapas: un tramo de fechas dice una vez lo que comparten, y nada que no se sepa', () => {
  const casos = [
    ['1519-09-20', '1520-03-31', 'sep 1519 – mar 1520', 'Sep 1519 – Mar 1520'],
    ['1521-04-27', '1521-11-08', 'abr – nov 1521', 'Apr – Nov 1521'],
    ['1521-04-01', '1521-04-27', 'abr 1521', 'Apr 1521'],
    [1497, 1498, '1497 – 1498', '1497 – 1498'],
    [1497, '1498-05', '1497 – may 1498', '1497 – May 1498'],
    [1521, '1521-11-08', '1521', '1521'],
    [-218, -216, '218 – 216 a. C.', '218 – 216 BC'],
    [-1, 9, '1 a. C. – 9 d. C.', '1 BC – 9 AD']
  ]
  const dichos = python(
    `import datos as D
print(json.dumps([[D.tramo_dicho(D.fecha(a), D.fecha(b), i) for i in ("es-419", "en")] for a, b, *_ in json.loads(sys.argv[1])]))`,
    JSON.stringify(casos)
  )
  assert.deepEqual(
    dichos,
    casos.map((c) => c.slice(2))
  )
})

test('mapas: en los tres aspectos se lee la fuente, lejos de los subtítulos, y ningún nombre tapa a otro', () => {
  for (const aspecto of ['atlas', 'noche', 'cartel'] as const)
    for (const formato of FORMATOS) {
      const a = montado('vuelta', formato, aspecto)
      seLee(a, formato, `vuelta en ${aspecto} y ${formato}`)
      const de = (cls: string) => a.ed.clips.filter((c) => c.html.includes(`"${cls}"`))
      const karaoke = de('ma-karaoke')[0].html
      const [arriba, letra] = [numero(karaoke, 'top'), numero(karaoke, 'font-size')]
      for (const e of a.ed.escenas) {
        const suya = de('ma-fuente').find((c) => c.f0 === e.f0)
        assert.match(suya?.html ?? '', /Fuente: \p{L}/u, `${aspecto}, ${formato}: «${e.nombre}» va sin fuente`)
        assert.doesNotMatch(suya?.html ?? '', / \+\d/)
        // Entre los dos cabe más de un renglón de la fuente.
        const piso = a.ed.alto - numero(suya?.html ?? '', 'bottom')
        const suTam = numero(suya?.html ?? '', 'font-size')
        assert.ok(suTam >= MINIMA[formato] * 0.79, `${aspecto}, ${formato}: la fuente, a ${suTam} px`)
        const aire = formato === 'vertical' ? arriba - piso : piso - suTam * 1.14 - arriba - letra * 1.2
        assert.ok(aire > suTam, `${aspecto}, ${formato}: a ${aire.toFixed(0)} px de los subtítulos`)
      }
    }
})

test('mapas: la Antártida no llena el cuadro si la historia no va allí, y sale si va', () => {
  const alSur = (geo: Armado['geo']) =>
    geo.tierra.some((t) => Math.max(...suelta(t, geo.q).map(([, y]) => y)) < mercator(-60))
  for (const formato of FORMATOS) {
    assert.equal(alSur(montado('vuelta', formato).geo), false, formato)
  }
  const lugares = { base: { nombre: 'McMurdo', lon: 166.67, lat: -77.85, fuente: 'f' } }
  assert.ok(alSur(sueltos({ lugares }, [{ lugar: 'base', texto: 'Una base en el hielo' }], 'vertical').geo))
})

test('mapas: la cámara viaja con quien viaja, sin correr tanto que maree', () => {
  for (const formato of FORMATOS) {
    const { ed } = montado('vuelta', formato)
    for (const r of ed.mapa.rutas.filter((x) => x.viaja)) {
      let quieta = 0
      let cuadros = 0
      // Los primeros cuadros son el vuelo desde el momento anterior.
      for (let f = r.f0 ? r.f0 + 80 : 3; f + 3 < Math.min(r.f1, ed.duracion); f += 3) {
        const [a, b] = [camaraEn(ed.mapa.camara, f), camaraEn(ed.mapa.camara, f + 3)]
        const corre = (Math.hypot(a.x - b.x, a.y - b.y) * a.s * 10) / ed.ancho
        assert.ok(corre < 1.1, `${formato}, cuadro ${f}: el mapa corre ${corre.toFixed(2)} anchos por segundo`)
        if (f >= (r.posa ?? r.f1)) continue // junto a la foto, espera
        cuadros++
        if (corre + Math.abs(Math.log(a.s / b.s)) * 10 < 0.02) quieta++
      }
      assert.ok(quieta < cuadros * 0.3, `${formato}, ruta del cuadro ${r.f0}: quieta ${quieta} de ${cuadros}`)
    }
  }
})

test('mapas: el año del reloj es siempre el de las fronteras que se ven', () => {
  const { ed } = montado('roma', 'horizontal')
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
})

test('mapas: el video arranca con el mapa ya puesto, y su primera forma no se enseña como recién ganada', () => {
  const { ed } = montado('roma', 'horizontal')
  const primero = ed.mapa.territorios.find((t) => t.f0 === 0)
  assert.ok(primero)
  const e = territorioEn(primero, 0)
  assert.deepEqual([e?.k, e?.antes], [1, -1])
  for (const c of ed.clips.filter((x) => x.f0 === 0 && x.html.includes('data-ancla')))
    assert.match(c.html, /data-entra=""/)
})

test('mapas: un momento de fronteras abre con el mapa puesto, y sigue desde donde quedó el de antes', () => {
  const { ed } = montado('roma', 'horizontal')
  const suyos = ed.mapa.territorios
  let siguen = 0
  for (const t of suyos.filter((x) => x.f0)) {
    const e = territorioEn(t, t.f0)
    assert.equal(e?.k, 1, `${t.id} en el cuadro ${t.f0}: no está desde el primero`)
    const previo = suyos.find((x) => x.f1 === t.f0 && x.id === t.id)
    if (!t.viene) continue
    assert.ok(previo?.sigue)
    assert.equal(e?.etapa.forma, previo.etapas[previo.etapas.length - 1].forma, `${t.id}, cuadro ${t.f0}: salta`)
    siguen++
  }
  assert.ok(siguen > 6, `${siguen}`)
  // Dos nombres de datos para la misma tierra también siguen uno al otro.
  const territorios = {
    a: { nombre: 'Roma', de: 'Roman Republic', fuente: 'f' },
    b: { nombre: 'Roma', de: 'Roman Empire', fuente: 'f' }
  }
  const dos = sueltos(
    { territorios },
    [
      { territorio: 'a', desde: -50, hasta: -36 },
      { territorio: 'b', desde: -30, hasta: 14 }
    ],
    'horizontal'
  )
  const [antes, luego] = dos.ed.mapa.territorios
  assert.equal(luego.etapas[0].forma, antes.etapas[antes.etapas.length - 1].forma)
  assert.equal(dos.ed.mapa.relojes[1].marcas[0].v, -36)
})

test('mapas: quien viaja llega a cada parada cuando la voz la nombra', () => {
  const v = video('roma')
  try {
    const { ed } = armar(v.dir, 'horizontal')
    const { lugares } = JSON.parse(leer(v.dir, 'mapa.json'))
    for (const [dice, id] of [
      ['Ródano', 'rodano'],
      ['Alpes', 'alpes'],
      ['Trasimeno', 'trasimeno'],
      ['Cannas', 'cannas']
    ]) {
      const capa = ed.clips.find((c) => c.html.includes('ma-karaoke') && new RegExp(`>${dice}[.,]?<`).test(c.html))
      assert.ok(capa, dice)
      const f = capa.f0 + Number(new RegExp(`data-t="(\\d+) \\d+">${dice}`).exec(capa.html)?.[1])
      const r = ed.mapa.rutas.find((x) => x.viaja && f >= x.f0 && f < x.f1)
      assert.ok(r, dice)
      const ls = largos(r.ps)
      const l = lugares[id]
      const lejos = (g: number) => {
        const [x, y] = puntoEn(r.ps, ls, rutaEn(r, g))
        return Math.hypot(x - l.lon, y - mercator(l.lat))
      }
      const llega = Array.from({ length: r.f1 - r.f0 }, (_, i) => r.f0 + i).find((g) => lejos(g) < 0.02)
      assert.ok(llega && Math.abs(llega - f) < 24, `${dice} suena en el cuadro ${f} y se llega en el ${llega}`)
    }
    // Y la cifra de un flujo sale con su palabra, no antes.
    for (const [dice, cifra] of [
      ['ocho', '8'],
      ['cuatro', '4']
    ]) {
      const capa = ed.clips.find((c) => c.html.includes('ma-karaoke') && new RegExp(`>${dice}[.,]?<`).test(c.html))
      const f = (capa?.f0 ?? 0) + Number(new RegExp(`data-t="(\\d+) \\d+">${dice}`).exec(capa?.html ?? '')?.[1])
      const sale = ed.clips.find((c) => c.html.includes('ma-valor') && c.html.includes(`>${cifra}<`))?.f0
      assert.ok(sale !== undefined && Math.abs(sale - f) < 6, `«${dice}» suena en el cuadro ${f} y sale en el ${sale}`)
    }
  } finally {
    v.borrar()
  }
})

test('mapas: un punto del camino lleva siempre su nombre', () => {
  for (const cual of ['vuelta', 'roma'] as const)
    for (const formato of FORMATOS) {
      const a = montado(cual, formato)
      const ns = nombres(a)
      const { ed } = a
      let con = 0
      for (const p of ed.mapa.pines.filter((x) => !x.fuerte)) {
        const suyo = ns.find(
          (n) =>
            n.c.f0 === p.f0 &&
            n.c.f1 === Math.min(p.f1, ed.duracion) &&
            n.c.html.includes(`data-ancla="${p.x.toFixed(4)}`)
        )
        assert.ok(suyo, `${cual}, ${formato}: un punto sin nombre del cuadro ${p.f0} al ${p.f1}`)
        con++
      }
      assert.ok(con > 8, `${con}`)
    }
})

test('mapas: un territorio y su capital no se leen dos veces, y el nombre del imperio va sobre ella', () => {
  const { lugares } = JSON.parse(
    readFileSync(join(RAIZ, 'server', 'pruebas-mapas-animados', 'roma', 'mapa.json'), 'utf8')
  )
  for (const formato of FORMATOS) {
    const a = montado('roma', formato)
    const roma = nombres(a).filter((n) => />Roma</.test(n.c.html))
    assert.ok(roma.length > 8, `${roma.length}`)
    for (const [i, x] of roma.entries())
      for (const y of roma.slice(i + 1))
        assert.ok(x.c.f1 <= y.c.f0 || y.c.f1 <= x.c.f0, `${formato}: dos «Roma» del cuadro ${y.c.f0} al ${x.c.f1}`)
    const [lon, lat] = (/data-ancla="(\S+) (\S+)"/.exec(roma[0].c.html) ?? []).slice(1).map(Number)
    assert.ok(Math.hypot(lon - lugares.roma.lon, lat - mercator(lugares.roma.lat)) < 0.1, `${formato}: ${lon}, ${lat}`)
  }
})

test('mapas: las marcas de la línea de tiempo se distinguen: las que caerían juntas van en una', () => {
  for (const formato of FORMATOS) {
    const { ed } = montado('roma', formato)
    const ancho = ed.mapa.reloj.pista[2]
    let largas = 0
    for (const r of ed.mapa.relojes) {
      const [a, b] = r.limites
      for (const [i, [x, y]] of r.cortes.entries()) {
        assert.ok(y >= x)
        if (y > x) largas++
        if (i) assert.ok(((x - r.cortes[i - 1][1]) / (b - a)) * ancho >= 16, `${formato}: ${r.cortes[i - 1]} y ${x}`)
      }
    }
    assert.ok(largas > 1)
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
    const { ed } = montado(cual, formato)
    let antes = camaraEn(ed.mapa.camara, 0)
    for (let f = 1; f < ed.duracion; f++) {
      const c = camaraEn(ed.mapa.camara, f)
      const pasa = Math.hypot(c.x - antes.x, c.y - antes.y) * Math.min(c.s, antes.s)
      assert.ok(pasa < ed.ancho * 0.09, `${cual}, cuadro ${f}: ${pasa.toFixed(0)} px de golpe`)
      assert.ok(Math.abs(Math.log(c.s / antes.s)) < 0.12, `${cual}, cuadro ${f}: de ${antes.s} a ${c.s}`)
      antes = c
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

  test(`mapas, ${formato}: nombres largos y quince a la vez, cada uno junto a su lugar`, () => {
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
    // Entre los del sur no hay sitio para todos sin que una línea cruce a otro: falta uno, y se avisa.
    const puestos = nombres(a).map((n) => n.texto)
    const faltan = Object.values(lugares).filter((l) => !puestos.includes(String(l.nombre)))
    assert.ok(faltan.length < 2, `faltan ${faltan.map((l) => l.nombre)}`)
    for (const l of faltan) assert.ok(a.fallos.some((f) => f.startsWith('aviso') && f.includes(`«${l.nombre}»`)))
    seLee(a, formato, 'quince')
    seSitua(a, `quince, ${formato}`)
  })
}

test('mapas: en un video entero, ningún nombre se aleja de su lugar ni su línea cruza a otro', () => {
  let lineas = 0
  for (const cual of ['vuelta', 'roma'] as const)
    for (const formato of FORMATOS) lineas += seSitua(montado(cual, formato), `${cual}, ${formato}`)
  assert.ok(lineas > 4, `${lineas} líneas`)
})

test('mapas: donde no caben todos los nombres falta el que menos importa, y se avisa', () => {
  // Doce pueblos en un palmo, con otro lejos que obliga a verlos de lejos.
  const lugares: Record<string, object> = {}
  for (let i = 0; i < 12; i++)
    lugares[`p${i}`] = {
      nombre: `Pueblo largo ${'ABCDEFGHIJKL'[i]}`,
      lon: 2 + (i % 4) * 0.7,
      lat: 46 + Math.floor(i / 4) * 0.6,
      fuente: 'f'
    }
  lugares.lejos = { nombre: 'Lejos', lon: 60, lat: 30, fuente: 'f' }
  const arma = () =>
    sueltos({ lugares }, [{ lugares: ['lejos', ...Object.keys(lugares).slice(0, 12)], titulo: 'Un palmo' }], 'vertical')
  const a = arma()
  const puestos = nombres(a)
    .map((n) => n.texto)
    .filter((n) => /^(Pueblo|Lejos)/.test(n))
  const faltan = Object.values(lugares)
    .map((l) => (l as { nombre: string }).nombre)
    .filter((n) => !puestos.includes(n))
  assert.ok(faltan.length > 0 && faltan.length < 10, `faltan ${faltan.length}`)
  // Los primeros de la lista son los que más pesan.
  for (const n of ['Lejos', 'Pueblo largo A']) assert.ok(puestos.includes(n), `falta «${n}»`)
  for (const n of faltan)
    assert.ok(
      a.fallos.some((f) => f.startsWith('aviso') && f.includes(`«${n}»`) && /menos lugares|vista/.test(f)),
      n
    )
  // Sin su nombre, tampoco sale su punto.
  assert.equal(a.ed.mapa.pines.length, puestos.length)
  seSitua(a, 'un palmo')
  assert.deepEqual(arma().ed, a.ed, 'los mismos datos dan siempre lo mismo')
})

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
  const { ed } = montado('roma', 'horizontal')
  const f = ed.mapa.frentes[ed.mapa.frentes.length - 1]
  const reloj = ed.mapa.relojes.find((r) => r.f0 === f.f0)
  assert.ok(reloj)
  assert.deepEqual(
    reloj.marcas.map((m) => m.texto),
    ['122 d. C.', '122 – 142 d. C.', '142 d. C.', '142 – 162 d. C.', '162 d. C.']
  )
  // Al llegar y al salir de cada fecha, la línea es la suya.
  reloj.marcas.forEach((m, i) => {
    frenteEn(f, m.f).linea.forEach((v, j) => {
      assert.ok(Math.abs(v - f.lineas[i >> 1][j]) < 1e-9)
    })
  })
  // El último momento lleva las fronteras de hoy: las disputas salen con su nombre y la línea lo explica.
  const { f0 } = ed.escenas[ed.escenas.length - 1]
  const final = ed.clips.filter((c) => c.f1 > f0 && c.f0 >= f0)
  assert.ok(final.some((c) => /Crimea/.test(c.html) && /en disputa/.test(c.html)))
  assert.ok(final.some((c) => /Rayado: zona en disputa/.test(c.html)))
  // Y las de Roma llevan el crédito que pide su licencia.
  assert.ok(ed.clips.some((c) => c.f0 === 0 && /Fronteras: Cliopatria \(CC BY 4\.0\)/.test(c.html)))
})

test('mapas: FUENTES.md lleva cada fuente y el crédito que pide la licencia; capitulos.txt empieza en 0:00', () => {
  const v = video('roma')
  try {
    const cap = python(
      `
import capitulos, guion, hacer, montaje
raiz = Path(sys.argv[1])
leido, _ = montaje.revisar(raiz)
hacer.anotar_fuentes(raiz, leido, {})
next(e for m in leido["momentos"] for c in m["g"].get("cuales", []) for e in c["etapas"]).update(clio=False, aproximada=True)
(raiz / "otra").mkdir()
hacer.anotar_fuentes(raiz / "otra", leido, {})
dichas = guion.palabras(leido["partes"])
escenas, _, _ = guion.parejo(guion.donde_entra(leido["momentos"], dichas), dichas)
print(json.dumps(capitulos.lista([(e["t0"], m["capitulo"]) for m, e in zip(leido["momentos"], escenas) if m["tipo"] == "capitulo"], "Roma")))`,
      v.dir
    ) as string
    const fuentes = leer(v.dir, 'FUENTES.md')
    for (const f of Object.values(JSON.parse(leer(v.dir, 'mapa.json')).fuentes as Record<string, { nombre: string }>))
      assert.ok(fuentes.includes(f.nombre), f.nombre)
    assert.match(fuentes, /Cliopatria.*creativecommons\.org\/licenses\/by\/4\.0.*simplificadas.*aproximadas/)
    assert.doesNotMatch(fuentes, /dibujadas para el video/)
    assert.match(leer(v.dir, 'otra/FUENTES.md'), /Las fronteras dibujadas para el video.*aproximadas/)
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

test('mapas: los subtítulos se leen a 4,5 a 1 aunque pasen por encima de lo más claro', () => {
  const css = readFileSync(join(SKILL, 'assets', 'tokens.css'), 'utf8')
  // El trazo que rodea cada letra es lo que tiene detrás: se mide sobre blanco, el peor fondo.
  const trazo = Number(/\.ma-karaoke \{ -webkit-text-stroke: (?:9|1\d)px rgba\(var\(--h\), (\.\d+)\)/.exec(css)?.[1])
  const luz = (c: number[]) =>
    [0.2126, 0.7152, 0.0722].reduce((s, k, i) => {
      const v = c[i] / 255
      return s + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    }, 0)
  for (const aspecto of ['atlas', 'noche', 'cartel']) {
    const bloque = css.split(`[data-aspecto="${aspecto}"] {`)[1].split('}')[0]
    const h = (/--h: ([\d, ]+)/.exec(bloque)?.[1] ?? '').split(',').map(Number)
    const fondo = luz(h.map((v) => v * trazo + 255 * (1 - trazo)))
    for (const letra of ['letra', 'acento']) {
      const hex = new RegExp(`--${letra}: (#[0-9a-f]{6})`).exec(bloque)?.[1] ?? ''
      const suya = luz([1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)))
      const hay = (Math.max(suya, fondo) + 0.05) / (Math.min(suya, fondo) + 0.05)
      assert.ok(hay >= 4.5, `${aspecto}, ${letra}: ${hay.toFixed(2)}`)
    }
  }
})

test('mapas: en un lugar por dentro, el nombre, la fecha, la cifra y la fuente se leen a 4,5 a 1 sobre lo más claro de su cielo', () => {
  const css = readFileSync(join(SKILL, 'assets', 'tokens.css'), 'utf8')
  const rgb = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16))
  const luz = (c: number[]) =>
    [0.2126, 0.7152, 0.0722].reduce((s, k, i) => {
      const v = c[i] / 255
      return s + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    }, 0)
  for (const aspecto of ['atlas', 'noche', 'cartel'] as const) {
    const bloque = css.split(`[data-aspecto="${aspecto}"] {`)[1].split('}')[0]
    const de = (k: string) => rgb(new RegExp(`--${k}: (#[0-9a-f]{6})`).exec(bloque)?.[1] ?? '')
    // En `cartel`, tinta; en los otros, crema y oro.
    const enTinta = aspecto === 'cartel' && /cartel"\] :is\([^{]*\.ma-cuando[^{]*\{ color: var\(--tinta\)/.test(css)
    const letras = enTinta ? ['tinta'] : ['letra', 'acento']
    const base = COLORES[aspecto]
    const horas = aspecto === 'noche' ? [base, ...Object.values(HORAS).map((h) => ({ ...base, ...h }))] : [base]
    const detras = horas.flatMap((c) => [...c.cielo, c.nube, c.sol, c.arena, c.nieve, ...c.mar])
    for (const formato of FORMATOS)
      for (const e of montado('vuelta', formato, aspecto).ed.mapa.escenas) {
        assert.ok(e.letras && e.letras > 200, 'la escena no dice hasta dónde baja lo escrito')
        const alto = CUADRO[formato][1]
        for (const y of [60, e.letras / 2, e.letras]) {
          const k = filtroEn(aspecto, y, e.letras, alto)
          const color = rgb(FILTRO[aspecto].color)
          for (const h of detras) {
            const fondo = luz(rgb(h).map((v, i) => v * (1 - k) + color[i] * k))
            for (const letra of letras) {
              const suya = luz(de(letra))
              const hay = (Math.max(suya, fondo) + 0.05) / (Math.min(suya, fondo) + 0.05)
              assert.ok(hay >= 4.5, `${aspecto}, ${letra} sobre ${h}: ${hay.toFixed(2)}`)
            }
          }
        }
      }
  }
})

test('mapas: sobre el mapa, el título y la fecha llevan un trazo que los deja leer a 4,5 a 1 hasta encima del hielo', () => {
  const css = readFileSync(join(SKILL, 'assets', 'tokens.css'), 'utf8')
  const luz = (c: number[]) =>
    [0.2126, 0.7152, 0.0722].reduce((s, k, i) => {
      const v = c[i] / 255
      return s + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    }, 0)
  const trazo = Number(
    /\.ma-titulo, \.ma-reloj \{ -webkit-text-stroke: \d+px rgba\(var\(--h\), ([.\d]+)\)/.exec(css)?.[1] ?? 0
  )
  for (const aspecto of ['atlas', 'noche', 'cartel']) {
    const bloque = css.split(`[data-aspecto="${aspecto}"] {`)[1].split('}')[0]
    const h = (/--h: ([\d, ]+)/.exec(bloque)?.[1] ?? '').split(',').map(Number)
    const fondo = luz(h.map((v) => 255 * (1 - trazo) + v * trazo))
    for (const letra of ['letra', 'acento']) {
      const hex = new RegExp(`--${letra}: #([0-9a-f]{6})`).exec(bloque)?.[1] ?? ''
      const suya = luz([0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)))
      const hay = (suya + 0.05) / (fondo + 0.05)
      assert.ok(hay >= 4.5, `${aspecto}, ${letra}: ${hay.toFixed(2)}`)
    }
  }
})

test('mapas: la cifra de un recuento es lo más grande de la pantalla, y la fuente se lee en un teléfono', () => {
  for (const formato of FORMATOS) {
    const { ed } = montado('vuelta', formato)
    assert.ok((ed.mapa.cuenta?.tam ?? 0) >= 200, `${formato}: ${ed.mapa.cuenta?.tam}`)
    // Y el «a. C.» de la fecha, que sin él se entiende otro año.
    const era = Number(
      /\.ma-reloj small \{ font-size: ([.\d]+)em/.exec(readFileSync(join(SKILL, 'assets', 'tokens.css'), 'utf8'))?.[1]
    )
    assert.ok(era * ed.mapa.reloj.tam >= 36, `${formato}: la era a ${era * ed.mapa.reloj.tam}`)
    for (const c of ed.clips.filter((x) => x.html.includes('"ma-fuente"')))
      assert.ok(numero(c.html, 'font-size') >= (formato === 'vertical' ? 36 : 32), c.html.slice(0, 120))
  }
})

test('mapas: los cortes rectos se suavizan en las fronteras de otro tiempo, nunca en las de hoy', () => {
  const { geo, ed } = montado('roma', 'horizontal')
  const antiguas = new Set(geo.antiguas)
  const deTerritorios = ed.mapa.territorios.filter((t) => t.clio).flatMap((t) => t.etapas.map((e) => e.forma))
  assert.ok(deTerritorios.length > 10)
  for (const n of deTerritorios) assert.ok(antiguas.has(n), `forma ${n}`)
  const [brasil] = ed.mapa.comparaciones
  assert.ok(!antiguas.has(brasil.sobre))
})

test('mapas: Roma no sale dueña de Numidia, su aliada, antes de serlo', () => {
  const { geo, ed } = montado('roma', 'horizontal')
  // Cirta, su capital, y Madauros, al este. Fue provincia romana en 46 a. C.
  const ciudades = [
    [6.61, mercator(36.37)],
    [7.9, mercator(36.08)]
  ]
  let miradas = 0
  for (const t of ed.mapa.territorios.filter((t) => t.id === 'roma_t')) {
    const reloj = ed.mapa.relojes.find((r) => r.tipo === 'ano' && r.f0 === t.f0)
    if (!reloj) continue
    for (const e of t.etapas) {
      const ano = anoEn(reloj, Math.max(e.b, t.f0))
      if (ano > -60) continue
      for (const [x, y] of ciudades) {
        let dentro = false
        for (const [anillo] of geo.formas[e.forma]) {
          const r = suelta(anillo, geo.q)
          for (let i = 0, j = r.length - 1; i < r.length; j = i++)
            if (
              r[i][1] > y !== r[j][1] > y &&
              x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]
            )
              dentro = !dentro
        }
        assert.ok(!dentro, `cuadro ${e.b}, año ${ano}`)
      }
      miradas++
    }
  }
  assert.ok(miradas > 10, `${miradas}`)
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

test('mapas: la card es para todos, va en los dos idiomas y tiene su portada y su voz', () => {
  const cards = JSON.parse(readFileSync(join(RAIZ, 'cards.json'), 'utf8'))
  const c = (Array.isArray(cards) ? cards : cards.cards).find((x: { id: string }) => x.id === 'mapas-animados')
  assert.ok(!c.soloCreador && c.voz.propia && c.en.voz.propia && c.en.title && c.en.description)
  assert.equal(c.lote.prefijo, 'mapas-')
  assert.deepEqual(Object.keys(c.en.etapas).sort(), c.etapas.map((e: { nombre: string }) => e.nombre).sort())
  assert.match(readFileSync(join(RAIZ, 'web', 'src', 'Iconos.tsx'), 'utf8'), new RegExp(`\\n  ${c.icon}: \\[`))
})

test('mapas: una ruta por mar de la época del vapor va en un vapor, y las de antes, a vela', () => {
  const lugares = {
    a: { nombre: 'Nueva York', lon: -74, lat: 40.6, fuente: 'f' },
    b: { nombre: 'Colón', lon: -79.9, lat: 9.4, fuente: 'f' }
  }
  const medio = (con: string, sale: unknown, llega: unknown) => {
    const paradas = [
      { lugar: 'a', ...(sale ? { fecha: sale } : {}) },
      { lugar: 'b', ...(llega ? { fecha: llega } : {}) }
    ]
    const rutas = { r: { nombre: 'Un viaje', medio: con, fuente: 'f', paradas } }
    return sueltos({ lugares, rutas }, [{ ruta: 'r', titulo: 'Un viaje' }], 'vertical').ed.mapa.rutas[0].medio
  }
  assert.equal(medio('barco', '1914-08-01', '1914-08-15'), 'vapor')
  assert.equal(medio('barco', null, 1869), 'vapor')
  assert.equal(medio('barco', 1519, 1522), 'barco')
  assert.equal(medio('barco', 1805, null), 'barco')
  assert.equal(medio('barco', null, null), 'barco')
  assert.equal(medio('vapor', null, null), 'vapor') // sin fecha, se pide
  assert.equal(medio('galera', 1900, null), 'galera')
  // Su maqueta es otra: con chimenea y humo, y sin una sola vela.
  const telas = (m: string) => new Set(pieza(MEDIOS[m].pieza).caras.map((c) => c.m))
  assert.ok(telas('barco').has('vela'))
  assert.ok(!telas('vapor').has('vela') && !telas('vapor').has('vela2') && telas('vapor').has('humo'))
  assert.ok(MEDIOS.vapor.agua)
})

// Tres sitios de un canal de 80 km, y el camino entre ellos.
const CANAL = {
  lugares: {
    colon: { nombre: 'Colón', lat: 9.36, lon: -79.9, fuente: 'f' },
    gamboa: { nombre: 'Gamboa', lat: 9.12, lon: -79.7, fuente: 'f' },
    panama: { nombre: 'Panamá', lat: 8.93, lon: -79.55, fuente: 'f' }
  },
  rutas: {
    canal: {
      nombre: 'Por el canal',
      medio: 'barco',
      fuente: 'f',
      paradas: [
        { lugar: 'colon', fecha: 1914 },
        { lugar: 'panama', fecha: 1914, por: [[-79.7, 9.12]] }
      ]
    }
  },
  territorios: {
    lux: { nombre: 'Luxemburgo', paises: ['LU'], fuente: 'f' },
    andorra: { nombre: 'Andorra', paises: ['AD'], fuente: 'f' },
    navarra: { nombre: 'Navarra', de: 'Kingdom of Navarre', fuente: 'f' }
  }
}

for (const formato of FORMATOS)
  test(`mapas, ${formato}: a lo pequeño la cámara se acerca más, hasta que se lee`, () => {
    const [w, h] = CUADRO[formato]
    const a = sueltos(
      CANAL,
      [
        { lugares: ['colon', 'gamboa', 'panama'], titulo: 'Tres puertos' },
        { ruta: 'canal', titulo: 'Ochenta kilómetros' },
        { lugar: 'gamboa', texto: 'El corte más hondo', km: 80 },
        { territorio: 'andorra', titulo: 'Un país pequeño' }
      ],
      formato
    )
    const ancho = (f: number, x0: number, x1: number, lat: number) => {
      const c = camaraEn(a.ed.mapa.camara, f)
      return proyecta(c, w, h, x1, mercator(lat))[0] - proyecta(c, w, h, x0, mercator(lat))[0]
    }
    const corto = Math.min(w, h)
    assert.ok(ancho(170, -79.9, -79.55, 9.12) > corto * 0.13, 'los tres puertos no se separan')
    assert.ok(ancho(350, -79.9, -79.55, 9.12) > corto * 0.13, 'el canal no se ve')
    assert.ok(ancho(530, -80.06, -79.34, 9.12) > corto * 0.3, 'el lugar de la tarjeta no se ve')
    assert.ok(ancho(710, 1.42, 1.74, 42.5) > corto * 0.08, 'el país no se ve')
  })

test('mapas: lo que ya se leía se mira desde donde siempre, y lo aproximado no se acerca más', () => {
  const lugares = {
    roma: { nombre: 'Roma', lat: 41.9, lon: 12.5, fuente: 'f' },
    cartago: { nombre: 'Cartago', lat: 36.85, lon: 10.32, fuente: 'f' }
  }
  for (const [formato, tope] of [
    ['vertical', 76],
    ['horizontal', 118]
  ] as const) {
    const cerca = (mapa: object, momento: object) => {
      const { ed, geo } = sueltos(mapa, [momento], formato)
      assert.equal(geo.q, 100, 'sin acercarse, la geometría es la de siempre')
      return camaraEn(ed.mapa.camara, 170).s
    }
    assert.ok(cerca({ lugares }, { lugares: ['roma', 'cartago'], titulo: 'Dos ciudades' }) <= tope)
    assert.ok(cerca({ lugares }, { lugar: 'roma', texto: 'Una ciudad' }) <= tope * 0.42)
    assert.ok(cerca(CANAL, { territorio: 'navarra', desde: 1200, hasta: 1200, titulo: 'Navarra' }) <= tope)
  }
})

test('mapas: de cerca, las costas y las fronteras son curvas, y dos países comparten la misma', () => {
  const { geo } = sueltos(CANAL, [{ territorio: 'lux', titulo: 'Un país pequeño', fronteras: 'hoy' }], 'vertical')
  const giros = (ps: [number, number][]) =>
    ps.slice(1, -1).map((p, i) => {
      const [a, b] = [ps[i], ps[i + 2]]
      const g = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0])
      return Math.abs(Math.atan2(Math.sin(g), Math.cos(g)))
    })
  // Las líneas que tocan Luxemburgo: su forma, la tierra de cada vecino y la frontera que se dibuja encima.
  const forma = suelta(geo.formas[0][0][0], geo.q)
  const suaves = giros(forma)
  assert.ok(suaves.filter((g) => g > 0.9).length <= 3, 'el contorno sigue teniendo esquinas')
  const fronteras = geo.fronteras.map((l) => suelta(l, geo.q))
  const suyas = fronteras.filter((l) =>
    l.every(([x, y]) => x > 5.6 && x < 6.7 && y > mercator(49.3) && y < mercator(50.3))
  )
  assert.ok(suyas.length >= 3, 'faltan sus fronteras con tres países')
  // Al píxel de la cámara más cercana: la frontera va por el borde de la forma, sin huecos.
  for (const l of suyas) for (const p of l) assert.ok(aLaLinea(p, forma) < 1 / 400, 'la frontera y la forma se separan')
})

/** Lo lejos que queda un punto de una línea. */
function aLaLinea([x, y]: [number, number], ps: [number, number][]): number {
  return Math.min(
    ...ps.slice(1).map(([bx, by], i) => {
      const [ax, ay] = ps[i]
      const [dx, dy] = [bx - ax, by - ay]
      const k = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
      return Math.hypot(x - ax - dx * k, y - ay - dy * k)
    })
  )
}

test('mapas: de muy cerca, el relieve se lee sin cuadros: ni saltos ni quiebros de una celda a otra', () => {
  const w = 12
  const g = { w, h: 8, d: Uint8Array.from({ length: w * 8 }, (_, i) => (i * 97) % 256) }
  const e = 1e-3
  for (let x = 0; x < w; x++) {
    const va = (redondo(g, x + 2 * e, 3.4) - redondo(g, x + e, 3.4)) / e
    const venia = (redondo(g, x - e + w, 3.4) - redondo(g, x - 2 * e + w, 3.4)) / e
    assert.ok(Math.abs(va - venia) < 2, `quiebro en la celda ${x}`)
  }
  // Donde el dato es llano, da el dato: no aclara ni oscurece.
  assert.ok(Math.abs(redondo({ w, h: 8, d: new Uint8Array(w * 8).fill(140) }, 5.3, 0.2) - 140) < 1e-9)
})

test('mapas: las piezas que `--revisa` deja pedir son las que la plantilla sabe dibujar', () => {
  const [piezas, medios, suelos] = python(
    'import json, montaje, datos; print(json.dumps([sorted(montaje.PIEZAS), sorted(datos.MEDIOS), list(montaje.SUELOS)]))'
  ) as string[][]
  const deMapa = new Set(Object.values(MEDIOS).map((m) => m.pieza))
  assert.deepEqual(
    piezas.filter((p) => !(p in PIEZAS)),
    []
  )
  // Las que no se piden para un lugar solo viajan por el mapa.
  for (const p of Object.keys(PIEZAS)) assert.ok(piezas.includes(p) || deMapa.has(p), p)
  assert.deepEqual(medios, Object.keys(MEDIOS).sort())
  for (const p of piezas) assert.ok(pieza(p).caras.length > 3, p)
  // En cada suelo y en los dos formatos, cada pieza que se pide tiene su sitio, delante de la cámara.
  for (const suelo of suelos)
    for (const vertical of [true, false]) {
      const puestas = reparte({ f0: 0, f1: 90, suelo: suelo as 'mar', piezas: piezas.map((p) => [p, 2]) }, vertical)
      assert.equal(puestas.filter((p) => p.papel !== 'borde').length, piezas.length * 2)
      for (const p of puestas) assert.ok(Number.isFinite(p.x) && p.y > 3, `${suelo}: ${JSON.stringify([p.x, p.y])}`)
    }
})

test('mapas: en un lugar, la gente y sus animales salen enteros todo el rato, mueva lo que se mueva la cámara', () => {
  const mira = (e: Escena, ancho: number, alto: number, que: string) => {
    let grupos = 0
    for (let f = e.f0; f < e.f1; f += 6) {
      const m = mirada(e, f, ancho, alto)
      for (const p of quienes(e, f, ancho, alto)) {
        if (!/^(uno|otro|centro)$/.test(p.papel ?? '')) continue
        grupos++
        const [a, b] = bordes(p, m)
        assert.ok(
          a >= 0 && b <= ancho,
          `${que}, cuadro ${f - e.f0}: ${p.nombre} de ${Math.round(a)} a ${Math.round(b)}`
        )
      }
    }
    return grupos
  }
  // Al hacerles sitio, los dos bandos de una batalla no se mezclan ni tapan al capitán.
  const aparte = (e: Escena, ancho: number, alto: number, que: string) => {
    const f = e.f1 - 1
    const m = mirada(e, f, ancho, alto)
    const ps = quienes(e, f, ancho, alto)
    const de = (papel: string) => ps.filter((p) => p.papel === papel && !/estandarte|elefante/.test(p.nombre))
    const centros = (papel: string) => de(papel).map((p) => m.proyecta([p.x, p.y, 0])[0])
    if (e.suelo === 'campo' && de('uno').length && de('otro').length)
      assert.ok(Math.max(...centros('uno')) < Math.min(...centros('otro')), `${que}: los bandos se mezclan`)
    for (const c of ps.filter((p) => p.nombre === 'capitan')) {
      const [x] = m.proyecta([c.x, c.y, 0])
      const tapan = ps.filter(
        (p) =>
          p.papel === 'uno' && p.y < c.y && Math.abs(m.proyecta([p.x, p.y, 0])[0] - x) < m.mide([p.x, p.y, 0]) * 0.3
      )
      assert.deepEqual(
        tapan.map((p) => p.nombre),
        [],
        `${que}: tapan al capitán`
      )
    }
  }
  let vistos = 0
  for (const cual of ['vuelta', 'roma'] as const)
    for (const formato of FORMATOS) {
      const { ed } = montado(cual, formato)
      for (const e of ed.mapa.escenas) {
        vistos += mira(e, ed.ancho, ed.alto, `${cual}, ${formato}, ${e.suelo}`)
        aparte(e, ed.ancho, ed.alto, `${cual}, ${formato}, ${e.suelo}`)
      }
    }
  assert.ok(vistos > 1000, `${vistos}`)
  // Y con lo más que se puede pedir.
  for (const [w, h] of [
    [1080, 1920],
    [1920, 1080]
  ])
    for (const suelo of ['campo', 'playa', 'frontera', 'puerto', 'nieve'] as const)
      for (const piezas of [
        [
          ['legionario', 30],
          ['elefante', 4],
          ['guerrero', 12]
        ],
        [
          ['camello', 3],
          ['marinero', 4]
        ],
        [
          ['capitan', 1],
          ['hueste', 2],
          ['legion', 2]
        ]
      ] as [string, number][][])
        mira({ f0: 90, f1: 330, suelo, piezas }, w, h, `${suelo} con ${piezas[0]} en ${w}×${h}`)
})

/** De dónde a dónde va en pantalla una pieza de una escena. */
function enEscena(p: Parameters<typeof bordes>[0], m: Parameters<typeof bordes>[1]): Caja {
  const [cos, sen, s] = [Math.cos(p.a ?? 0), Math.sin(p.a ?? 0), p.s ?? 1]
  const ps = p.malla.v.map(([x, y, z]) =>
    m.proyecta([p.x + (x * cos - y * sen) * s, p.y + (x * sen + y * cos) * s, (p.z ?? 0) + z * s])
  )
  const [xs, ys] = [ps.map((q) => q[0]), ps.map((q) => q[1])]
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

test('mapas: en vertical, una batalla llena el alto: gente grande de los dos bandos bajo los subtítulos, y la demás detrás', () => {
  let batallas = 0
  for (const cual of ['vuelta', 'roma'] as const) {
    const { ed } = montado(cual, 'vertical')
    for (const e of ed.mapa.escenas) {
      const hay = new Set(quienes(e, e.f0, ed.ancho, ed.alto).map((p) => p.papel))
      if (e.cuenta || !hay.has('uno') || !hay.has('otro')) continue
      batallas++
      // Ya abajo del todo, a la mitad y al final.
      for (const f of [e.f0 + 50, Math.round((e.f0 + e.f1) / 2), e.f1 - 1]) {
        const m = mirada(e, f, ed.ancho, ed.alto)
        const cajas = quienes(e, f, ed.ancho, ed.alto)
          .filter((p) => /^(uno|otro)$/.test(p.papel))
          .map((p) => ({ papel: p.papel, c: enEscena(p, m) }))
        const que = `${cual}, ${e.suelo}, cuadro ${f - e.f0}`
        const alto = Math.max(...cajas.map(({ c }) => c[3])) - Math.min(...cajas.map(({ c }) => c[1]))
        assert.ok(
          alto > ed.alto * (e.suelo === 'playa' ? 0.35 : 0.4),
          `${que}: usa el ${Math.round((alto / ed.alto) * 100)} % del alto`
        )
        assert.ok(
          cajas.every(({ c }) => c[3] <= ed.alto),
          `${que}: a alguien se le cortan los pies`
        )
        // En la playa, los de enfrente llegan del agua y se quedan al fondo.
        for (const papel of e.suelo === 'playa' ? ['uno'] : ['uno', 'otro']) {
          const suyas = cajas.filter((x) => x.papel === papel).map((x) => x.c)
          const cerca = suyas.filter((c) => c[3] > 1500 && c[3] - c[1] > ed.alto * 0.13)
          assert.ok(cerca.length >= 4, `${que}: ${cerca.length} de «${papel}» cerca y grandes`)
          assert.ok(suyas.filter((c) => c[3] < 1420).length >= 8, `${que}: detrás no queda nadie de «${papel}»`)
        }
      }
    }
  }
  assert.equal(batallas, 3)
})

test('mapas: en vertical, los subtítulos van por un hueco entre los de delante y los de detrás, no encima de nadie', () => {
  let batallas = 0
  for (const cual of ['vuelta', 'roma'] as const) {
    const { ed } = montado(cual, 'vertical')
    // El renglón del subtítulo, de su primera letra alta a su última baja.
    const karaoke = ed.clips.find((c) => c.html.includes('"ma-karaoke"'))?.html ?? ''
    const [y, tam] = [numero(karaoke, 'top'), numero(karaoke, 'font-size')]
    const [y0, y1] = [y + tam * 0.15, y + tam * 1.05]
    for (const e of ed.mapa.escenas) {
      const hay = new Set(quienes(e, e.f0, ed.ancho, ed.alto).map((p) => p.papel))
      if (e.cuenta || !hay.has('uno') || !hay.has('otro')) continue
      batallas++
      for (let f = e.f0 + 40; f < e.f1; f += 10) {
        const m = mirada(e, f, ed.ancho, ed.alto)
        const encima = quienes(e, f, ed.ancho, ed.alto)
          .filter((p) => /^(uno|otro|centro)$/.test(p.papel))
          .map((p) => ({ nombre: p.nombre, c: enEscena(p, m).map(Math.round) }))
          .filter(({ c }) => c[1] < y1 && c[3] > y0)
        assert.deepEqual(encima, [], `${cual}, ${e.suelo}, cuadro ${f - e.f0}: entre ${y0} y ${y1}`)
      }
    }
  }
  assert.equal(batallas, 3)
})

test('mapas: en vertical, ni una roca ni un fardo tapan a la gente ni a sus animales', () => {
  for (const cual of ['vuelta', 'roma'] as const) {
    const { ed } = montado(cual, 'vertical')
    for (const e of ed.mapa.escenas) {
      if (e.cuenta) continue
      for (let f = e.f0 + 40; f < e.f1; f += 10) {
        const m = mirada(e, f, ed.ancho, ed.alto)
        const ps = quienes(e, f, ed.ancho, ed.alto)
        for (const o of ps.filter((p) => /^(primero|borde)$/.test(p.papel)))
          for (const p of ps.filter((q) => /^(uno|otro|centro)$/.test(q.papel) && q.y > o.y)) {
            const [a, b] = [enEscena(o, m), enEscena(p, m)]
            const [x, y] = [Math.min(a[2], b[2]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[1], b[1])]
            assert.ok(x <= 0 || y <= 0, `${cual}, ${e.suelo}, cuadro ${f - e.f0}: ${o.nombre} tapa a ${p.nombre}`)
          }
      }
    }
  }
})

test('mapas: en vertical, lo que cuenta un mapa llega hasta su fuente y llena el ancho o el alto', () => {
  const a = montado('roma', 'vertical')
  const { ed, geo } = a
  const mira = (k: number) => {
    const { f1, nombre } = ed.escenas[k]
    const f = f1 - 20
    const cam = camaraEn(ed.mapa.camara, f)
    const ps: [number, number][] = []
    const vivo = (x: { f0: number; f1: number }) => x.f0 <= f && f < x.f1
    for (const p of ed.mapa.pines.filter(vivo)) ps.push([p.x, p.y])
    if (!ps.length)
      for (const t of ed.mapa.territorios.filter((x) => vivo(x) && !x.apagado)) {
        const formas = geo.formas[t.etapas[t.etapas.length - 1].forma].map((p) => suelta(p[0], geo.q))
        // Los trozos que cuentan: ni los islotes ni lo que queda a medio mundo.
        const mayor = Math.max(...formas.map((r) => r.length))
        for (const r of formas) if (r.length > mayor / 4) ps.push(...r)
      }
    const pts = ps.map(([x, y]) => proyecta(cam, ed.ancho, ed.alto, x, y))
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
    return { nombre, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
  }
  // Más grande, pero sin que ninguno se quede por el camino.
  const red = ed.escenas[16]
  assert.equal(ed.mapa.pines.filter((p) => p.f0 >= red.f0 && p.f1 === red.f1).length, 15)
  for (const n of [1, 2, 7, 13, 14, 16, 17, 24, 28, 29]) {
    const { nombre, x0, x1, y0, y1 } = mira(n - 1)
    const que = `${nombre}: de ${[x0, y0, x1, y1].map(Math.round)}`
    if (process.env.MIRA) console.log(que)
    assert.ok((x1 - x0) / ed.ancho > 0.7 || (y1 - y0) / ed.alto > 0.27, `${que}: se queda chico`)
    assert.ok(y1 > ed.alto * 0.54, `${que}: deja vacío lo de abajo`)
    assert.ok(y1 < ed.alto * 0.68, `${que}: se mete en los subtítulos`)
  }
})

test('mapas: tras un viaje, el mapa sigue donde se llegó, y quien llegó no desaparece en la foto', () => {
  for (const formato of FORMATOS) {
    const { ed } = montado('vuelta', formato)
    const rutas = ed.mapa.rutas.filter((r) => r.viaja)
    // La foto de Tidore: la nave sigue en el mapa hasta que sale de ahí.
    const foto = rutas.findIndex((r, i) => i && rutas[i + 1]?.f0 < r.f1)
    assert.ok(foto > 0, 'entre un viaje y el siguiente, la nave parpadea')
    // Los 240 se cuentan en Sanlúcar, y de ahí se sale otra vez.
    const cuenta = ed.mapa.escenas.find((e) => e.cuenta)
    const cam = camaraEn(ed.mapa.camara, (cuenta?.f1 ?? 0) - 8)
    assert.ok(Math.abs(((((cam.x + 6.35) % 360) + 540) % 360) - 180) < 1, `el mapa queda en ${cam.x}`)
  }
})

test('mapas: en un capítulo, el mapa apagado va hacia lo que viene', () => {
  const { ed } = montado('roma', 'horizontal')
  assert.ok(ed.mapa.velos.length > 2)
  for (const v of ed.mapa.velos.slice(0, -1)) {
    const [fin, luego] = [camaraEn(ed.mapa.camara, v.f1 - 8), camaraEn(ed.mapa.camara, v.f1 + 90)]
    assert.ok(Math.abs(fin.x - luego.x) < 25, `del cuadro ${v.f1}: de ${fin.x} a ${luego.x}`)
  }
})

test('mapas: de cinco naves llega una, y cada una se pierde al dejar su parada', () => {
  for (const formato of FORMATOS) {
    const { ed } = montado('vuelta', formato)
    const [toda] = ed.mapa.rutas.filter((r) => r.viaja)
    assert.equal(toda.van, 5)
    assert.equal(toda.pierde?.length, 4)
    // Cada una en su parada, y no antes de que lleguen a ella.
    for (const [i, u] of (toda.donde ?? []).entries()) assert.ok(rutaEn(toda, toda.pierde?.[i] ?? 0) >= u)
    assert.deepEqual(toda.como, ['naufraga', 'deserta', 'arde', 'queda'])
    assert.deepEqual(
      toda.pierde,
      [...(toda.pierde ?? [])].sort((a, b) => a - b)
    )
    // Entre los momentos del medio, cada pérdida se ve una vez: ni se repite ni se la salta el corte.
    const medio = ed.mapa.rutas.filter((r) => r.viaja).slice(1, -1)
    assert.deepEqual(
      medio.flatMap((r) => r.como ?? []),
      toda.como
    )
    for (const r of medio)
      for (const f of r.pierde ?? []) assert.ok(f >= r.f0 && f < r.f1, `${f} no está en su momento`)
    const ultima = ed.mapa.rutas.filter((r) => r.viaja).at(-1)
    assert.equal((ultima?.van ?? 1) - (ultima?.pierde?.length ?? 0), 1)
  }
})

test('mapas: el recuento empieza con todos y acaba con los que quedan', () => {
  const { ed } = montado('vuelta', 'vertical')
  const e = ed.mapa.escenas.find((x) => x.cuenta)
  assert.ok(e?.cuenta)
  assert.equal(Escenario.quedan(e, e.f0), 240)
  assert.equal(Escenario.quedan(e, e.f1 - 1), 18)
  let antes = 240
  for (let f = e.f0; f < e.f1; f++) {
    const n = Escenario.quedan(e, f)
    assert.ok(n <= antes, `cuadro ${f}: de ${antes} a ${n}`)
    antes = n
  }
  assert.ok(e.f1 - e.cuenta.f1 > 40, 'los que quedan se ven más de un segundo')
})
