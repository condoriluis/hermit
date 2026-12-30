import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  cercano,
  claveEn,
  type Duelo,
  duelo,
  ejeDe,
  encaja,
  escribe,
  type Fila,
  type Formato,
  type Linea,
  linea,
  type Mapa,
  mapa,
  mide,
  type Pais,
  type Partes,
  partes,
  posicion,
  posicionConPausas,
  type Ranking,
  ranking,
  type Silueta,
  silueta,
  type Tamanos,
  tamanos,
  type Tira,
  tira,
  type Zona
} from '../skills/datos-animados/plantilla/src/graficas.ts'
import { rotulosDe } from '../skills/datos-animados/plantilla/src/edicion.ts'
import { edicionDePrueba } from './datos-animados/proyecto.ts'

/*
 * Las gráficas de «Datos animados» contra sus datos: cada barra, cada punto y cada área se compara con el valor que
 * representa, en los dos formatos y con lo que suele romperlas (empates, negativos, valores enormes junto a mínimos, dos
 * filas y veinte, nombres muy largos, datos que faltan). Son funciones puras: aquí no se renderiza nada.
 */

const fuentes = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'skills', 'video-base', 'assets', 'fonts', 'anchos.json'), 'utf8')
)
const l = {
  otro: fuentes.fuentes['inter-700'].otro as number,
  anchos: Object.fromEntries(
    [...(fuentes.caracteres as string)].map((c, i) => [c, fuentes.fuentes['inter-700'].anchos[i]])
  ) as Record<string, number>
}
const FORMATOS: [string, boolean, Zona][] = [
  ['vertical', true, { x: 80, y: 520, w: 840, h: 654 }],
  ['horizontal', false, { x: 668, y: 96, w: 1156, h: 790 }]
]
const F: Formato = { dec: 1, miles: ',', coma: '.', antes: '', despues: '' }
const NOMBRE_LARGO = 'República Autónoma de los Valles Altos del Norte y sus Islas'
const fila = (id: string, valores: (number | null)[], color = -1): Fila => ({
  id,
  color,
  valores,
  textos: valores.map((v) => (v === null ? null : escribe(v, F)))
})
const base = (zona: Zona, vertical: boolean, filas: Fila[], periodos: string[] = []) => ({
  id: 'g1',
  f0: 0,
  f1: 300,
  zona,
  vertical,
  rotulos: 'c1',
  formato: F,
  filas,
  periodos,
  marcas: periodos.length
    ? [
        { f: 40, p: 0 },
        { f: 280, p: periodos.length - 1 }
      ]
    : [{ f: 0, p: 0 }]
})
const rotulo = (k: string) => (k.endsWith('largo') ? NOMBRE_LARGO : k.split(':')[1])
const casi = (a: number, b: number, que: string, margen = 1e-6) =>
  assert.ok(Math.abs(a - b) <= margen * Math.max(1, Math.abs(b)), `${que}: ${a} y se esperaba ${b}`)
const dentro = (z: Zona, x0: number, x1: number, y0: number, y1: number, que: string, aire = 12) => {
  assert.ok(x0 >= z.x - aire && x1 <= z.x + z.w + aire, `${que}: ${x0}–${x1} se sale de ${z.x}–${z.x + z.w}`)
  assert.ok(y0 >= z.y - aire && y1 <= z.y + z.h + aire, `${que}: ${y0}–${y1} se sale de ${z.y}–${z.y + z.h}`)
}
const separados = (bloques: { y: number; h: number }[], que: string) => {
  const o = [...bloques].sort((a, b) => a.y - b.y)
  for (let i = 1; i < o.length; i++) assert.ok(o[i].y >= o[i - 1].y + o[i - 1].h - 0.5, `${que}: ${i - 1} tapa a ${i}`)
}

const rank = (zona: Zona, vertical: boolean, filas: Fila[], mas: Partial<Ranking> = {}): Ranking => ({
  ...base(zona, vertical, filas),
  forma: 'ranking',
  visibles: Math.min(10, filas.length),
  orden: 'mayor',
  claves: [{ f: 0 }],
  ...mas
})

for (const [formato, vertical, zona] of FORMATOS) {
  const alto = zona.h
  test(`${formato}, ranking: cada barra sale de cero y mide lo que su valor, y nada se tapa ni se sale`, () => {
    const juegos: Record<string, number[]> = {
      dos: [3, 1],
      extremos: [9_800_000, 12.5, 0.4, 0],
      negativos: [-40, 12, 55.5, -3],
      'solo negativos': [-40, -12, -3],
      ceros: [0, 0, 0],
      diez: Array.from({ length: 10 }, (_, i) => 1000 - i * 37)
    }
    for (const [que, vs] of Object.entries(juegos)) {
      const g = rank(
        zona,
        vertical,
        vs.map((v, i) => fila(i ? `f${i}` : 'largo', [v]))
      )
      const r = ranking(g, 200, l)
      for (const [i, q] of r.filas.entries()) {
        casi(q.barra.w, Math.abs(vs[i]) * r.escala, `${que}, fila ${i}`)
        casi(vs[i] < 0 ? q.barra.x + q.barra.w : q.barra.x, r.cero, `${que}, la base de ${i}`)
        assert.equal(q.cifra.texto, escribe(vs[i], F))
        dentro(
          zona,
          Math.min(q.barra.x, q.cifra.x),
          Math.max(q.barra.x + q.barra.w, q.cifra.x + q.cifra.w),
          q.y,
          q.y + q.h,
          que
        )
        // El nombre cabe en su hueco, y no pisa la barra ni la cifra.
        const n = encaja(rotulo(`fila:${q.id}`), q.nombre.w, q.nombre.tam, q.nombre.renglones, l)
        for (const t of n.renglones) assert.ok(mide(t, n.tam, l) <= q.nombre.w + 0.01, `${que}: «${t}» no cabe`)
        assert.ok(n.tam >= 17, `${que}: letra de ${n.tam}`)
        if (vertical) assert.ok(q.nombre.y + n.tam * 0.36 <= q.barra.y + 1, `${que}: el nombre pisa su barra`)
        else assert.ok(q.nombre.x + q.nombre.w <= Math.min(q.barra.x, q.cifra.x), `${que}: el nombre pisa la barra`)
      }
      separados(r.filas, que)
      const orden = [...r.filas].sort((a, b) => a.y - b.y).map((q) => q.valor ?? 0)
      assert.deepEqual(
        orden,
        [...orden].sort((a, b) => b - a),
        que
      )
    }
  })

  test(`${formato}, ranking: los empates miden igual y llevan el mismo puesto`, () => {
    const r = ranking(
      rank(
        zona,
        vertical,
        [7, 9, 7, 2].map((v, i) => fila(`f${i}`, [v]))
      ),
      200,
      l
    )
    assert.deepEqual(
      r.filas.map((q) => q.puesto),
      ['2', '1', '2', '4']
    )
    assert.equal(r.filas[0].barra.w, r.filas[2].barra.w)
  })

  test(`${formato}, ranking: con veinte filas la lista pasa entera, y a la vista nunca se tapan`, () => {
    const filas = Array.from({ length: 20 }, (_, i) => fila(`f${i}`, [100 - i * 3]))
    const g = rank(zona, vertical, filas, { visibles: 8, desliza: [30, 250] })
    const vistas = new Set<string>()
    const escalas = new Set<number>()
    for (let f = 0; f <= 300; f += 5) {
      const r = ranking(g, f, l)
      const claras = r.filas.filter((q) => q.alfa > 0.5)
      assert.ok(claras.length >= 7 && claras.length <= 9, `${claras.length} filas en el cuadro ${f}`)
      separados(claras, `cuadro ${f}`)
      for (const q of claras) dentro(zona, q.barra.x, q.barra.x + q.barra.w, q.y, q.y + q.h, `cuadro ${f}`, q.h / 2 + 1)
      for (const q of r.filas.filter((x) => x.alfa > 0.99)) vistas.add(q.id)
      escalas.add(Math.round(r.escala * 1e6))
    }
    assert.equal(vistas.size, 20)
    assert.equal(escalas.size, 1, 'la escala no cambia mientras la lista pasa')
    assert.equal([...ranking(g, 300, l).filas].sort((a, b) => a.y - b.y).find((q) => q.alfa === 1)?.id, 'f0')
  })

  test(`${formato}, ranking que corre: se adelantan sin saltos, y en cada periodo la cifra es la de los datos`, () => {
    const filas = [
      fila('a', [90, 70, 40, 30.5]),
      fila('b', [20, 60, 80, 97.2]),
      fila('c', [50, null, null, 65]),
      fila('d', [10, 20, 41, 41])
    ]
    const g = rank(zona, vertical, filas, base(zona, vertical, filas, ['2000', '2001', '2002', '2003']))
    for (let p = 0; p < 4; p++) {
      const r = ranking(g, 40 + p * 80, l)
      assert.equal(r.periodo, String(2000 + p))
      for (const [i, q] of r.filas.entries()) {
        assert.equal(q.cifra.texto, filas[i].textos[p] ?? '')
        casi(q.barra.w, (filas[i].valores[p] ?? 0) * r.escala, `${q.id} en ${2000 + p}`)
        if (filas[i].valores[p] === null) assert.deepEqual([q.valor, q.hay, q.puesto], [null, 0, '–'])
      }
    }
    // De un cuadro al siguiente ninguna fila salta más de un quinto de lo que tiene que correr, y ninguna cifra sale de entre sus datos.
    let antes = ranking(g, 0, l)
    for (let f = 1; f <= 300; f++) {
      const r = ranking(g, f, l)
      for (const [i, q] of r.filas.entries()) {
        assert.ok(Math.abs(q.y - antes.filas[i].y) <= q.h * 3 * 0.2, `${q.id} salta en el cuadro ${f}`)
        const vs = filas[i].valores.filter((v) => v !== null)
        if (q.valor !== null) assert.ok(q.valor >= Math.min(...vs) && q.valor <= Math.max(...vs))
      }
      antes = r
    }
    separados(ranking(g, 300, l).filas, 'al final')
  })

  test(`${formato}, ranking que corre: ningún rótulo queda cortado, los protagonistas van delante y casi siempre están quietas`, () => {
    // La carrera de la muestra de bicicletas, con sus tiempos, y otra inventada para que casi todas se crucen a la vez.
    const deLaMuestra = edicionDePrueba('bicicletas', formato).graficos.find((x: Ranking) => x.forma === 'ranking')
    const revuelta = [3, 7, 1, 9, 5, 2, 8, 6, 4, 10].map((v, i) =>
      fila(`r${i}`, [v, 11 - v, v, (v * 7) % 11], [0, 1][i] ?? -1)
    )
    const inventada = rank(zona, vertical, revuelta, {
      ...base(zona, vertical, revuelta, ['1', '2', '3', '4']),
      visibles: 7,
      claves: [{ f: 0 }, { f: 150, foco: ['r0', 'r1', 'r3', 'r4'] }]
    })
    for (const [g, quietas] of [
      [deLaMuestra, 0.75],
      [inventada, 0.55]
    ] as [Ranking, number][]) {
      let [reposo, todas] = [0, 0]
      let antes = ranking(g, g.f0, l)
      const [desde, hasta] = [g.marcas.findLast((m) => m.p === g.marcas[0].p)?.f ?? 0, g.marcas[g.marcas.length - 1].f]
      for (let f = g.f0; f < g.f1; f++) {
        const r = ranking(g, f, l)
        const vistas = r.filas.filter((q) => q.alfa * q.rotulo > 0.05).sort((a, b) => a.y - b.y)
        // Lo que ocupa el nombre con su barra: la fila sin el aire de arriba y de abajo.
        for (let i = 1; i < vistas.length; i++)
          assert.ok(
            vistas[i].y - vistas[i - 1].y >= vistas[i].h * (vertical ? 0.82 : 0.89),
            `${g.id}, cuadro ${f}: ${vistas[i - 1].id} y ${vistas[i].id} se tapan`
          )
        for (const [i, q] of r.filas.entries()) {
          if (f > desde && f <= hasta && q.alfa > 0.5) {
            todas++
            if (Math.abs(q.y - antes.filas[i].y) < 0.5) reposo++
          }
          if (g.filas[i].color < 0) continue
          // Un protagonista siempre está a la vista, delante, y solo cede su rótulo a otro protagonista.
          assert.ok(q.alfa > 0.99, `${q.id} no se ve en el cuadro ${f}`)
          const encima = r.filas.filter(
            (o) => o !== q && o.alfa > 0.05 && o.delante >= q.delante && Math.abs(o.y - q.y) < q.h * 0.8
          )
          assert.ok(
            encima.every((o) => o.color >= 0),
            `algo tapa a ${q.id} en el cuadro ${f}`
          )
          if (q.rotulo < 1) {
            const [a, b] = [ranking(g, f - 12, l), ranking(g, f + 12, l)]
            const cruzados = g.filas.filter(
              (o, k) => o.color >= 0 && a.filas[k].y < a.filas[i].y !== b.filas[k].y < b.filas[i].y
            )
            assert.ok(cruzados.length, `${q.id} se apaga sin cruzarse con otro protagonista`)
          }
        }
        antes = r
      }
      assert.ok(reposo / todas > quietas, `quietas ${Math.round((reposo / todas) * 100)} % del tiempo`)
    }
  })

  test(`${formato}: el periodo, las cifras y los puestos que se leen son siempre de la misma columna de la tabla`, () => {
    const ed = edicionDePrueba('bicicletas', formato)
    const carrera: Ranking = ed.graficos.find((x: Ranking) => x.forma === 'ranking')
    for (let f = carrera.f0; f < carrera.f1; f++) {
      const r = ranking(carrera, f, l)
      const k = carrera.periodos.indexOf(r.periodo)
      for (const [i, q] of r.filas.entries()) {
        const suyo = carrera.filas[i].valores[k]
        if (q.hay > 0) assert.equal(q.cifra.texto, carrera.filas[i].textos[k], `${q.id} en ${r.periodo}`)
        const mejores = carrera.filas.filter((o) => suyo !== null && (o.valores[k] ?? -1) > suyo).length
        assert.equal(q.puesto, suyo === null ? '–' : String(mejores + 1))
      }
    }
    const lin: Linea = ed.graficos.find((x: Linea) => x.forma === 'linea')
    let quieta = 0
    for (let f = lin.f0; f < lin.f1; f++) {
      if (Number.isInteger(posicionConPausas(lin.marcas, f))) quieta++
      const k = cercano(posicionConPausas(lin.marcas, f))
      const i = Math.floor(posicionConPausas(lin.marcas, f) + 1e-6)
      for (const q of linea(lin, f, l, rotulo).rotulos) {
        // La del dato más cercano; al volver de un hueco, cuando la línea llega.
        const textos = lin.filas.find((x) => x.id === q.id)?.textos ?? []
        assert.equal(q.cifra, textos[i] === null ? null : textos[k], `${q.id} en ${lin.periodos[k]}`)
      }
    }
    assert.ok(quieta / (lin.f1 - lin.f0) > 0.4, 'la punta para en cada dato')
  })

  test(`${formato}, línea: cada punto en su valor, y lo que falta no se une ni se inventa`, () => {
    const filas = [
      fila('largo', [10, 20, null, null, 50], 0),
      fila('b', [5, 5, 5, 5, 5], 1),
      fila('c', [80, 60, 40, 20, 0])
    ]
    const g: Linea = {
      ...base(zona, vertical, filas, ['1990', '1995', '2000', '2010', '2020']),
      forma: 'linea',
      xs: [1990, 1995, 2000, 2010, 2020],
      eventos: [{ p: 1 }, { p: 1 }, { p: 2 }, { p: 4 }],
      claves: [{ f: 0, d: [0, 4] }]
    }
    const r = linea(g, 300, l, (k) => (k.startsWith('evento') ? 'Se firma el acuerdo de las tres regiones' : rotulo(k)))
    const [a, b] = r.series
    assert.deepEqual(
      a.trozos.map((t) => t.length),
      [2, 1]
    )
    assert.equal(a.huecos.length, 1)
    casi(a.huecos[0][0], r.px(1995), 'el hueco empieza en el último dato')
    casi(a.huecos[0][1], r.px(2020), 'y acaba en el siguiente')
    for (const [i, x] of [1990, 1995, 2000, 2010, 2020].entries()) {
      casi(b.puntos[i][0], r.px(x), 'x')
      casi(b.puntos[i][1], r.py(5), 'y')
    }
    // Los años guardan su distancia: de 2000 a 2010 hay el doble que de 1990 a 1995.
    casi(r.px(2010) - r.px(2000), 2 * (r.px(1995) - r.px(1990)), 'el tiempo a escala')
    assert.equal(r.desde, null)
    casi(r.py(0), r.plano.y + r.plano.h, 'el cero, abajo')
    separados(
      r.rotulos.map((q) => ({ y: q.y - q.h / 2, h: q.h })),
      'los nombres'
    )
    for (const q of r.rotulos) dentro(zona, q.x, q.x + q.w, q.y - q.h / 2, q.y + q.h / 2, 'un nombre', 16)
    // Los eventos se separan en carriles y ninguno se sale.
    for (const [i, e] of r.eventos.entries()) {
      dentro(zona, e.x, e.x + e.ancho, e.y - e.tam, e.y + e.tam * 1.2, `evento ${i}`)
      for (const o of r.eventos.slice(i + 1))
        assert.ok(o.carril !== e.carril || o.x >= e.x + e.ancho || e.x >= o.x + o.ancho, 'dos eventos se tapan')
    }
    // Hasta que llega un evento, su carril es de las líneas (aquí llegan dos a la vez); se abre poco a poco y antes de que se lea.
    const alto = (f: number) => linea(g, f, l, rotulo).plano.h
    assert.ok(alto(0) >= zona.h - 80, 'un hueco arriba sin eventos')
    assert.ok(alto(300) < alto(0) - 60)
    for (let f = 1; f <= 300; f++) assert.ok(Math.abs(alto(f) - alto(f - 1)) <= 2 * 14, `salto en ${f}`)
    for (let f = 0; f <= 300; f++) {
      const q = linea(g, f, l, rotulo)
      assert.equal(q.series[1].huecos.length, 0, `«sin dato» en una línea que los tiene todos, en ${f}`)
      for (const e of q.eventos) if (q.series[1].puntos.length > e.p) casi(e.alfa, 1, `el evento, a medias en ${f}`)
      for (const e of q.eventos)
        if (e.alfa > 0) assert.ok(e.y + e.tam * 0.3 <= q.plano.y, `un evento sobre las líneas en ${f}`)
    }
    // A medio hueco: la punta se queda en su último dato y dice que falta.
    const medio = linea(g, 40 + 60 * 2.5, l, rotulo).series[0]
    assert.equal(medio.falta, true)
    casi(medio.punta?.[1] ?? 0, linea(g, 40 + 60 * 2.5, l, rotulo).py(20), 'la punta')
  })

  test(`${formato}, línea: el eje empieza en cero o lo dice, y los negativos caben`, () => {
    const de = (vs: number[]): Linea => ({
      ...base(zona, vertical, [fila('a', vs, 0)], ['1', '2', '3']),
      forma: 'linea',
      xs: [0, 1, 2],
      eventos: [],
      claves: [{ f: 0, d: [0, 2] }]
    })
    const alta = linea(de([1000, 1010, 1020]), 300, l, rotulo)
    assert.equal(alta.desde?.texto, '1,000')
    assert.equal(linea(de([2, 9, 4]), 300, l, rotulo).desde, null)
    const mixta = linea(de([-20, 9, 4]), 300, l, rotulo)
    assert.ok(mixta.ticks.some((t) => t.cero))
    for (const [, y] of mixta.series[0].puntos) assert.ok(y <= mixta.plano.y + mixta.plano.h && y >= mixta.plano.y)
    for (const plana of [
      [0, 0, 0],
      [7, 7, 7],
      [-3, -3, -3]
    ]) {
      const e = ejeDe(de(plana), { f: 0, d: [0, 2] })
      assert.ok(e[0] < e[e.length - 1] && e.includes(0), `${plana} da ${e}`)
    }
  })

  test(`${formato}, tamaños: el área guarda la proporción de los valores en todo momento`, () => {
    for (const figura of ['circulo', 'cuadro'] as const) {
      const vs = [0.4, 12, 13, 900, 905, 40000]
      const g: Tamanos = {
        ...base(
          zona,
          vertical,
          vs.map((v, i) => fila(i ? `f${i}` : 'largo', [v]))
        ),
        forma: 'tamanos',
        figura,
        claves: vs.map((_, i) => ({ f: i * 45, n: i + 1 }))
      }
      for (let f = 0; f <= 300; f += 9) {
        const r = tamanos(g, f, l, rotulo)
        const area = (d: number) => (figura === 'cuadro' ? d * d : (Math.PI * d * d) / 4)
        for (const o of r.figuras)
          casi(area(o.d) / o.valor, area(r.figuras[0].d) / vs[0], `${figura} ${o.id} en ${f}`, 1e-6)
        // La que llega solo se ve cuando ya cabe: ninguna se sale del sitio ni se corta.
        for (const o of r.figuras)
          if (o.alfa > 0) dentro(zona, o.x, o.x + o.d, o.y, o.y + o.d, `${figura} ${o.id} en ${f}`, 31)
        const { b, k } = claveEn(g.claves, f)
        if (k >= 1) casi(r.figuras[b.n - 1].d, r.D, 'la mayor llena el sitio')
        separados(
          r.rotulos.map((q) => ({ y: q.y - q.h / 2, h: q.h })),
          `nombres en ${f}`
        )
        for (const q of r.rotulos) {
          dentro(zona, q.x, q.x + q.w, q.y - q.h / 2, q.y + q.h / 2, `nombre en ${f}`)
          for (const t of q.renglones) assert.ok(mide(t, q.tam, l) <= q.w + 0.01)
        }
      }
    }
  })

  test(`${formato}, partes: cada trozo tiene el alto de lo suyo y juntos son el total`, () => {
    for (const vs of [
      [60, 40],
      [70, 12, 9, 4, 3, 1, 0.9, 0.1],
      [25, 25, 25, 25]
    ]) {
      const g: Partes = {
        ...base(
          zona,
          vertical,
          vs.map((v, i) => fila(i ? `f${i}` : 'largo', [v]))
        ),
        forma: 'partes',
        total: { valor: 100, texto: 'Total: 100' },
        porcientos: vs.map((v) => `${v} %`),
        parte: 30,
        claves: [{ f: 0 }, { f: 150, foco: 'f1' }]
      }
      for (const f of [100, 200]) {
        const r = partes(g, f, l, rotulo)
        for (const [i, t] of r.trozos.entries()) casi(t.h / vs[i], r.trozos[0].h / vs[0], `trozo ${i}`)
        separados(r.trozos, 'los trozos')
        separados(
          r.rotulos.map((q) => ({ y: q.y - q.h / 2, h: q.h })),
          'sus nombres'
        )
        for (const q of r.rotulos) dentro(zona, q.x, q.x + q.w, q.y - q.h / 2, q.y + q.h / 2, 'un nombre')
      }
      const cerrado = partes(g, 0, l, rotulo)
      casi(
        cerrado.trozos.reduce((s, t) => s + t.h, 0),
        cerrado.columna.h,
        'antes de abrirse, la columna entera'
      )
    }
  })

  test(`${formato}, duelo: las dos barras de una ronda a la misma escala, y ninguna ronda tapa a otra`, () => {
    const rondas = [
      [42.5, 28],
      [1800, 460],
      [6, 6],
      [0, 3],
      [null, 9],
      [0, 0]
    ]
    const g: Duelo = {
      ...base(
        zona,
        vertical,
        rondas.map((v, i) => fila(i ? `r${i}` : 'largo', v))
      ),
      forma: 'duelo',
      gana: [1, 1, -1, 1, -1, -1],
      claves: rondas.map((_, i) => ({ f: i * 40, ronda: i }))
    }
    for (const f of [0, 60, 130, 300]) {
      const r = duelo(g, f, l, rotulo)
      separados(r.rondas, `rondas en ${f}`)
      for (const q of r.rondas) {
        dentro(zona, zona.x, zona.x + zona.w, q.y, q.y + q.h, 'una ronda')
        const libre = Math.max(...q.lados.map((s) => mide(s.texto ?? '', q.tam * 1.25, l))) + q.tam * 1.25
        for (const t of q.nombre.renglones)
          assert.ok(mide(t, q.nombre.tam, l) / 2 <= zona.w / 2 - libre, `«${t}» pisa una cifra`)
      }
    }
    const r = duelo(g, 300, l, rotulo)
    casi(r.rondas[0].lados[1].barra.w / r.rondas[0].lados[0].barra.w, 28 / 42.5, 'el precio')
    assert.equal(r.rondas[2].lados[0].barra.w, r.rondas[2].lados[1].barra.w)
    assert.deepEqual(
      r.rondas[2].lados.map((s) => s.gana),
      [true, true]
    )
    assert.deepEqual(
      [r.rondas[4].lados[0].texto, r.rondas[4].lados[0].gana, r.rondas[4].lados[0].barra.w],
      [null, false, 0]
    )
    // Las barras salen del centro.
    for (const q of r.rondas) {
      const [a, b] = q.lados
      casi(a.barra.x + a.barra.w, r.medio - 3, 'la izquierda')
      casi(b.barra.x, r.medio + 3, 'la derecha')
    }
  })

  test(`${formato}, mapa: el encuadre, los números sin taparse y el orden de la lista`, () => {
    const paises: Record<string, Pais> = {
      AA: { d: 'M0,0H10V10H0Z', c: [500, 400], b: [490, 390, 510, 410] },
      BB: { d: 'M0,0H10V10H0Z', c: [503, 401], b: [493, 391, 513, 411] },
      CC: { c: [1500, 300], b: [1500, 300, 1500, 300] }
    }
    const g: Mapa = {
      ...base(zona, vertical, [fila('AA', [3]), fila('BB', [9]), fila('CC', [null])]),
      forma: 'mapa',
      clases: [0, 4, -1],
      leyenda: ['< 5', '≥ 5'],
      divide: false,
      claves: [
        { f: 0, caja: [0, 0, 2000, 938], resalta: ['BB', 'AA', 'CC'] },
        { f: 100, caja: [400, 330, 600, 470], resalta: ['BB', 'AA'] }
      ]
    }
    const lejos = mapa(g, 90, paises, l, 'sin dato', rotulo)
    const cerca = mapa(g, 200, paises, l, 'sin dato', rotulo)
    assert.ok(cerca.escala > lejos.escala * 3)
    for (const r of [lejos, cerca])
      for (const [i, a] of r.lista.entries())
        for (const b of r.lista.slice(i + 1))
          assert.ok(Math.hypot(a.pin[0] - b.pin[0], a.pin[1] - b.pin[1]) >= 2 * r.r, 'dos números se tapan')
    assert.deepEqual(
      lejos.lista.map((p) => [p.n, p.id, p.texto]),
      [
        [1, 'BB', '9.0'],
        [2, 'AA', '3.0'],
        [3, 'CC', null]
      ]
    )
    assert.ok(lejos.plano.h < alto)
  })

  test(`${formato}, mapa: con nombres de dos y tres renglones, las filas de la lista de al lado no se pisan`, () => {
    const ids = ['AA', 'BB', 'CC', 'DD', 'EE']
    const nombres: Record<string, string> = {
      AA: 'República Democrática del Congo',
      BB: 'República Centroafricana del Norte',
      CC: 'República de Sudáfrica y sus islas',
      DD: 'Mozambique y la costa del canal',
      EE: 'Zambia'
    }
    // De norte a sur: la lista va al lado del mapa.
    const paises = Object.fromEntries(
      ids.map((id, i): [string, Pais] => [id, { c: [500, 100 + i * 200], b: [400, 20 + i * 200, 600, 180 + i * 200] }])
    )
    const con = (cuantos: number): Mapa => ({
      ...base(
        zona,
        vertical,
        ids.map((id, i) => fila(id, [i === 3 ? null : 100.5 * (i + 1)]))
      ),
      forma: 'mapa',
      clases: [0, 1, 2, -1, 4],
      leyenda: ['< 50', '≥ 50', '≥ 90', '≥ 120', '≥ 200'],
      divide: false,
      claves: [{ f: 0, caja: [400, 0, 600, 1000], resalta: ids.slice(0, cuantos) }]
    })
    const suyo = (k: string) => nombres[k.slice(5)] ?? ''
    const nombre = vertical ? 32 : 28
    for (let cuantos = 1; cuantos <= 5; cuantos++) {
      const r = mapa(con(cuantos), 200, paises, l, 'sin dato', suyo)
      assert.ok(r.alLado)
      assert.equal(r.filas.length, cuantos)
      for (const [i, q] of r.filas.entries()) {
        assert.equal(q.nombre.renglones.join(' '), nombres[q.id], 'el nombre va entero')
        assert.ok(q.nombre.tam >= nombre && q.tamCifra > q.nombre.tam, 'se lee, y la cifra manda')
        for (const t of q.nombre.renglones) assert.ok(mide(t, q.nombre.tam, l) <= q.w - 58 + 0.01)
        // La fila mide lo que miden sus renglones y su cifra, y empieza donde acaba la de antes.
        assert.ok(q.h >= q.nombre.renglones.length * q.nombre.tam * 1.12 + q.tamCifra * 1.1 - 0.01, `${q.id} no cabe`)
        assert.ok(q.yCifra <= q.y + q.h && q.yNombre - q.nombre.tam * 0.96 >= q.y - 0.01)
        const sigue = r.filas[i + 1]
        if (sigue) assert.ok(q.y + q.h <= sigue.y + 0.01, `«${q.id}» pisa a «${sigue.id}»`)
        dentro({ ...zona, h: r.plano.h }, q.x, q.x + q.w, q.y, q.y + q.h, 'una fila')
      }
    }
    // Lo que ya cabía se queda como estaba: filas iguales, con su letra de siempre.
    const cortos = mapa(con(3), 200, paises, l, 'sin dato', () => 'Zambia')
    for (const q of cortos.filas) {
      assert.equal(q.nombre.tam, vertical ? 38 : 44)
      assert.equal(q.tamCifra, vertical ? 84 : 100)
    }
  })

  test(`${formato}, línea: «el eje empieza en…» va fuera del plano y no tapa nada`, () => {
    const periodos = ['2000', '2004', '2008', '2012', '2016', '2020', '2024']
    const filas = [
      fila('a', [70.6, 71.4, 73, 75.5, 77, 79.5, 82.4], 0),
      fila('b', [76, 76.2, null, 74.1, 72.8, 71.2, 70.4], 1)
    ]
    const g: Linea = {
      ...base(zona, vertical, filas, periodos),
      forma: 'linea',
      xs: periodos.map(Number),
      eventos: [{ p: 1 }],
      claves: [{ f: 0, d: [0, 6] }]
    }
    for (let f = 0; f < g.f1; f += 10) {
      const r = linea(g, f, l, rotulo)
      assert.ok(r.desde && r.desde.texto === '70' && r.desde.alfa === 1)
      const arriba = r.desde.y - r.tEje * 0.8
      assert.ok(arriba >= r.plano.y + r.plano.h + 16, 'la nota pisa el plano')
      assert.ok(arriba >= r.yTiempos + r.tEje * 0.2, 'la nota pisa los periodos')
      assert.ok(r.desde.y <= zona.y + zona.h, 'la nota se sale')
      for (const q of r.rotulos) assert.ok(q.y + q.h / 2 <= arriba, 'la nota pisa el nombre de una línea')
    }
    // Un eje que sale de cero no la lleva, ni le guarda sitio.
    const cero = linea({ ...g, filas: [fila('a', [0, 1, 2, 3, 4, 5, 6], 0)], eventos: [] }, 200, l, rotulo)
    assert.equal(cero.desde, null)
    casi(cero.plano.h, zona.h - 62, 'el plano de siempre')
  })

  test(`${formato}, línea: un nombre largo va en dos renglones, entero y sin pisar a los demás`, () => {
    const ed = edicionDePrueba('bicicletas', formato)
    const g = ed.graficos.find((x: { forma: string }) => x.forma === 'linea')
    const largo = (k: string) => (k.startsWith('fila:') ? 'Great Lighthouse' : 'Un hecho')
    for (let f = g.f0; f < g.f1; f += 10) {
      const r = linea(g, f, l, largo)
      for (const q of r.rotulos) {
        assert.equal(q.renglones.join(' '), 'Great Lighthouse')
        for (const t of q.renglones) assert.ok(mide(t, q.tam, l) <= q.w + 0.01)
        dentro(g.zona, q.x, q.x + q.w, q.y - q.h / 2, q.y + q.h / 2, 'un nombre', 16)
      }
      separados(
        r.rotulos.map((q) => ({ y: q.y - q.h / 2, h: q.h })),
        `línea ${f}`
      )
    }
  })

  test(`${formato}: ninguna letra baja de lo que se lee en un teléfono, y en el duelo el eje no toca el texto`, () => {
    const [nota, eje, nombre] = vertical ? [36, 32, 32] : [28, 28, 28]
    for (const proyecto of ['bicicletas', 'frutas']) {
      const ed = edicionDePrueba(proyecto, formato)
      for (const g of ed.graficos) {
        const sinTocarse = (xs: { x: number; w: number; y?: number }[], que: string) => {
          for (const [i, p] of xs.entries())
            for (const q of xs.slice(i + 1))
              if (p.y === q.y) assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x, `${g.id}: ${que} se tocan`)
        }
        for (let f = g.f0; f < g.f1; f += 15) {
          if (g.forma === 'ranking')
            for (const q of ranking(g, f, l).filas) assert.ok(Math.min(q.nombre.tam, q.cifra.tam) >= nombre)
          if (g.forma === 'linea') {
            const r = linea(g, f, l, rotulo)
            assert.ok(r.tEje >= eje && r.eventos.every((e) => e.tam >= nota) && r.rotulos.every((q) => q.tam >= nombre))
            const fechas = r.tiempos.map((t, i) => {
              const w = mide(t.texto, r.tEje, l)
              return { x: i ? t.x - w / 2 : t.x, w }
            })
            sinTocarse(fechas, 'los periodos')
          }
          if (g.forma === 'mapa') {
            const r = mapa(g, f, ed.paises, l, 'sin dato', rotulo)
            assert.ok(r.leyenda.every((q) => q.tam >= nota))
            const textos = r.leyenda.map((q) => ({ x: q.x, w: mide(q.t, q.tam, l), y: q.yTexto }))
            sinTocarse(textos, 'la leyenda')
            for (const q of textos) dentro(g.zona, q.x, q.x + q.w, q.y - nota, q.y, 'la leyenda')
            // La lista va al lado del mapa o debajo de la leyenda: nunca encima de ninguno de los dos.
            if (r.alLado) assert.ok(r.plano.x + r.plano.w <= r.xLista && r.xLista + r.wLista <= g.zona.x + g.zona.w + 1)
            else assert.ok(Math.max(...textos.map((q) => q.y)) + 8 <= r.yLista, 'la leyenda pisa la lista')
            const cuantos = Math.max(...g.claves.map((c: { resalta: string[] }) => c.resalta.length))
            const filas = vertical ? cuantos : 1
            if (r.alLado) for (const q of r.filas) dentro(g.zona, q.x, q.x + q.w, q.y, q.y + q.h, 'una fila')
            else assert.ok(r.yLista + r.altoFila * filas <= g.zona.y + g.zona.h + 1, 'la lista se sale')
          }
          if (g.forma === 'partes')
            assert.ok(partes(g, f, l, rotulo).rotulos.every((q) => Math.min(q.tam, q.tamCifra) >= nombre))
        }
      }
    }
    // Con las rondas que admite cada formato y nombres en dos renglones, los textos no tocan el eje ni la barra de arriba.
    const largas = Array.from({ length: vertical ? 4 : 6 }, (_, i) => fila(`largo`, [1800 + i, 460]))
    const g: Duelo = {
      ...base(zona, vertical, largas),
      forma: 'duelo',
      gana: largas.map(() => 0),
      claves: largas.map((_, ronda) => ({ f: ronda * 40, ronda }))
    }
    for (let f = 0; f < 300; f += 5) {
      const { rondas } = duelo(g, f, l, () => 'Agua que lleva cada una, litros por kilo')
      for (const [i, q] of rondas.entries()) {
        assert.ok(q.nombre.tam >= nota)
        const { y } = q.lados[0].barra
        assert.ok(q.yTexto + q.nombre.tam * 0.24 <= y, 'el eje toca el texto')
        const arriba = q.yTexto - (q.nombre.renglones.length - 1) * q.nombre.tam * 1.12 - q.nombre.tam * 0.74
        if (i)
          assert.ok(rondas[i - 1].lados[0].barra.y + rondas[i - 1].lados[0].barra.h + 6 <= arriba, `ronda ${i} en ${f}`)
      }
    }
  })

  test(`${formato}: en las muestras ningún nombre va cortado ni pegado a su cifra, y nada va y viene`, () => {
    for (const proyecto of ['bicicletas', 'frutas']) {
      const ed = edicionDePrueba(proyecto, formato)
      const dice = (g: { rotulos: string }) => {
        const clip = ed.clips.find((c: { id: string }) => c.id === g.rotulos)
        const suyos = rotulosDe(clip.html)
        return (k: string) => suyos[k]
      }
      for (const g of ed.graficos) {
        let ejeAntes = 0
        for (let f = g.f0; f < g.f1; f += 3) {
          if (g.forma === 'ranking') {
            const r = ranking(g, f, l)
            for (const q of r.filas) {
              if (q.alfa < 0.5) continue
              const n = encaja(dice(g)(`fila:${q.id}`), q.nombre.w, q.nombre.tam, q.nombre.renglones, l)
              assert.ok(!n.renglones.join().includes('…'), `${g.id}: «${n.renglones}» cortado`)
              assert.ok(n.tam >= (vertical ? 32 : 28), `${g.id}: «${n.renglones}» a ${n.tam} px`)
              // En vertical van en el mismo renglón: con aire entre los dos, y la barra debajo sin tocarlos.
              if (!vertical) continue
              const fin = q.nombre.x + Math.max(...n.renglones.map((t) => mide(t, n.tam, l)))
              assert.ok(q.cifra.x - fin >= 24, `${g.id}, ${q.id} en ${f}: la cifra va pegada al nombre`)
              assert.ok(q.barra.y >= q.cifra.y + q.cifra.tam * 0.36, `${g.id}, ${q.id}: la barra toca la cifra`)
            }
            // El eje no tiembla mientras la lista pasa: su largo solo cambia, poco a poco, al cambiar de vista.
            if (ejeAntes) assert.ok(Math.abs(r.eje.h - ejeAntes) < 60, `${g.id}: el eje salta en ${f}`)
            ejeAntes = r.eje.h
          }
          if (g.forma === 'partes') {
            // Un nombre de 24 letras cabe entero al lado de su cifra, también con ocho trozos en vertical.
            const r = partes(g, f, l, () => 'Arroz blanco con verdura')
            for (const q of r.rotulos) assert.equal(q.renglones.join(' '), 'Arroz blanco con verdura')
            separados(
              r.rotulos.map((q) => ({ y: q.y - q.h / 2, h: q.h })),
              `partes en ${f}`
            )
          }
          if (g.forma === 'duelo')
            for (const q of duelo(g, f, l, dice(g)).rondas)
              assert.ok(!q.nombre.renglones.join().includes('…'), `«${q.nombre.renglones}» cortado en ${f}`)
          if (g.forma === 'linea') {
            const xs = linea(g, f, l, dice(g)).tiempos.map((t) => t.x)
            const pasos = xs.slice(1).map((x, i) => x - xs[i])
            if (f >= g.claves[g.claves.length - 1].f + 30)
              assert.ok(Math.max(...pasos) - Math.min(...pasos) < 2, `${g.id}: periodos disparejos en el eje`)
          }
          if (g.forma === 'mapa' && f > g.f0 + 45) {
            const { a, b } = claveEn(g.claves as Mapa['claves'], f)
            for (const p of mapa(g, f, ed.paises, l, 'sin dato', rotulo).lista)
              if (a.resalta.includes(p.id) && a.resalta.indexOf(p.id) === b.resalta.indexOf(p.id))
                assert.equal(p.alfa, 1, `${p.id} se va y vuelve en ${f}`)
          }
        }
      }
    }
  })

  test(`${formato}: la gráfica manda en el cuadro, y lo que la voz nombra se destaca al decirse`, () => {
    for (const proyecto of ['bicicletas', 'frutas']) {
      const ed = edicionDePrueba(proyecto, formato)
      // El pie es el renglón del subtítulo y, en vertical, lo que tapan las redes (480 px, `ZONAS` de hoja.mjs).
      assert.ok(ed.alto - ed.pie <= (vertical ? 480 + 100 : 168), `un pie de ${ed.alto - ed.pie} px`)
      const letra = (c: { html: string }) => Number(/font-size:(\d+)px/.exec(c.html)?.[1])
      const lineas = ed.clips.filter((c: { pieza: string }) => c.pieza === 'subtitulo')
      assert.ok(lineas.every((c: { html: string }) => letra(c) >= (vertical ? 68 : 60)))
      for (const g of ed.graficos) {
        // Del título a la fuente no queda sitio sin usar: lo que gana uno se lo queda la gráfica.
        if (vertical && !['silueta', 'tira', 'tamanos'].includes(g.forma))
          assert.ok(g.zona.h >= 660, `${g.forma}: ${g.zona.h} px de alto`)
        if (g.forma === 'mapa') {
          const con = g.filas
            .filter((q: Fila) => q.valores[0] !== null)
            .map((q: Fila) => ed.paises[q.id].b as [number, number, number, number])
          const [x0, x1] = [Math.min(...con.map((b: number[]) => b[0])), Math.max(...con.map((b: number[]) => b[2]))]
          const r = mapa(g, g.f0 + 60, ed.paises, l, 'sin dato', rotulo)
          assert.ok((x1 - x0) * r.escala >= r.plano.w * 0.7, 'los países con dato llenan el mapa')
          assert.ok(r.plano.w + r.wLista >= g.zona.w * 0.9, 'el mapa y su lista llenan el ancho')
          assert.deepEqual(
            g.nombra.map((q: { id: string }) => q.id),
            ['BR', 'CO', 'VE']
          )
          for (const q of g.nombra) {
            const dice = mapa(g, q.f + 10, ed.paises, l, 'sin dato', rotulo).lista.map((p) => [p.id, p.dice])
            assert.deepEqual(
              dice.filter((p) => p[1]),
              [[q.id, 1]]
            )
          }
        }
        if (g.forma === 'linea') {
          // «En 2010» la línea llega a 2010 cuando se dice, no tres segundos después.
          const dice = lineas.find((c: { html: string }) => c.html.includes('2010')).f0
          const llega = g.marcas.find((m: { p: number }) => m.p === g.periodos.indexOf('2010'))
          assert.ok(llega && Math.abs(llega.f - dice) <= 45, `se dice en ${dice} y llega en ${llega?.f}`)
        }
        if (g.forma === 'partes') {
          assert.ok(g.claves.some((c: { foco?: string }) => c.foco === 'arroz'))
          const r = partes(g, g.f1 - 1, l, (k) => k)
          const ys = r.rotulos.map((q) => q.y)
          for (let i = 1; i < ys.length; i++)
            assert.ok(ys[i] - ys[i - 1] >= r.rotulos[i].tam * 1.5, 'filas amontonadas')
        }
      }
    }
  })

  test(`${formato}, tira y silueta: cada punto en su valor y cada columna con su alto`, () => {
    const vs = [0, 25, 50, 50, 50, 100, -100]
    const g: Tira = {
      ...base(
        { ...zona, h: 330 },
        vertical,
        vs.map((v, i) => fila(i === 5 ? 'largo' : `f${i}`, [v], i === 5 ? 0 : -1))
      ),
      forma: 'tira'
    }
    const r = tira(g, 300, l, rotulo)
    const de = (v: number) => r.puntos.filter((p) => p.valor === v)
    casi(de(0)[0].x, r.eje.cero, 'el cero')
    casi(de(50)[0].x - de(0)[0].x, (de(100)[0].x - de(0)[0].x) / 2, 'la mitad')
    for (const [i, a] of de(50).entries())
      for (const b of de(50).slice(i + 1)) assert.ok(Math.abs(a.y - b.y) >= 2 * a.r, 'dos empatados se tapan')
    const [a, b] = r.rotulos
    assert.ok(a.x + a.ancho <= b.x, 'los nombres de los extremos no se tocan')
    dentro({ ...zona, h: 330 }, a.x, b.x + b.ancho, a.y, a.y + a.tam, 'los nombres')

    const s: Silueta = {
      ...base(
        zona,
        vertical,
        [1, 4, 2, 0].map((v, i) => fila(`f${i}`, [v]))
      ),
      forma: 'silueta'
    }
    const cols = silueta(s, 300)
    casi(cols[1].h, zona.h, 'la mayor')
    // Mientras dura la tarjeta no deja de crecer, y nunca se sale de su proporción.
    for (let f = 40; f < 300; f += 30) {
      const [ahora, luego] = [silueta(s, f), silueta(s, f + 30)]
      assert.ok(luego[1].h > ahora[1].h + 1, `la silueta se queda quieta en ${f}`)
      casi(ahora[0].h, ahora[1].h / 4, 'la proporción')
    }
    casi(cols[0].h, zona.h / 4, 'la cuarta parte')
    assert.equal(cols[3].h, 0)
    for (let i = 1; i < 4; i++) assert.ok(cols[i].x > cols[i - 1].x + cols[i - 1].w)
  })
}

test('una cifra se escribe con el formato de su tabla, también negativa y cuando el redondeo la deja en cero', () => {
  const f: Formato = { dec: 2, miles: ',', coma: '.', antes: '$', despues: ' M' }
  assert.equal(escribe(1234567.891, f), '$1,234,567.89 M')
  assert.equal(escribe(-0.5, f), '−$0.50 M')
  assert.equal(escribe(-0.001, f), '$0.00 M')
  assert.equal(escribe(999.999, { ...f, dec: 0 }), '$1,000 M')
})

test('un texto en su hueco nunca se sale: baja hasta la que se lee y, si no, acaba en puntos', () => {
  const r = encaja('Supercalifragilisticoespialidoso', 120, 40, 1, l)
  assert.equal(r.tam, 28)
  assert.match(r.renglones[0], /…$/)
  assert.ok(mide(r.renglones[0], r.tam, l) <= 120)
  assert.deepEqual(encaja('Mango', 400, 40, 1, l), { tam: 40, renglones: ['Mango'] })
})

test('el tiempo de los datos: quieto antes y después, y seguido en medio', () => {
  const m = [
    { f: 10, p: 0 },
    { f: 20, p: 5 }
  ]
  assert.deepEqual(
    [0, 10, 15, 20, 99].map((f) => posicion(m, f)),
    [0, 0, 2.5, 5, 5]
  )
})
