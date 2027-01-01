import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { proyecta, rincones, type V3 } from '../skills/datos-animados/plantilla/src/mundo/encuadre.ts'
import { estorbos, QUIETO } from '../skills/datos-animados/plantilla/src/mundo/estorbos.ts'
import { Plan, type Toma } from '../skills/datos-animados/plantilla/src/mundo/plan.ts'
import { letrasDe, type Puesta } from '../skills/datos-animados/plantilla/src/mundo/puestas.ts'
import { edicionDePrueba, PROYECTOS, SKILL, type Suelto } from './datos-animados/proyecto.ts'
import { pythonDelSistema } from './medios.ts'

/*
 * Las escenas armadas del aspecto `mundo` (desfile, causa, mesa, interior y relieve): cada cosa en proporción a su dato, lo
 * que se dice siempre legible y dentro de su hueco en los dos formatos, y un `--revisa` que dice cómo arreglar lo que no va.
 */

const ESCENAS = ['desfile', 'causa', 'mesa', 'interior', 'relieve']
const ediciones = new Map<string, Suelto>()
const edicion = (f: string): Suelto => {
  if (!ediciones.has(f)) ediciones.set(f, edicionDePrueba('mundo-escenas', f))
  return ediciones.get(f)
}
type Caja = [number, number, number, number]

function revisa(cambia: (m: Suelto, d: Suelto) => void): { bien: boolean; dice: string } {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-escenas-'))
  const dir = join(casa, 'datos-prueba')
  try {
    cpSync(join(PROYECTOS, 'mundo-escenas'), dir, { recursive: true })
    const [m, d] = ['momentos.json', 'datos.json'].map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')) as Suelto)
    cambia(m, d)
    writeFileSync(join(dir, 'momentos.json'), JSON.stringify(m))
    writeFileSync(join(dir, 'datos.json'), JSON.stringify(d))
    const args = ['-B', '-X', 'utf8', join(SKILL, 'scripts', 'hacer.py'), '--en', dir, '--revisa']
    const r = spawnSync(pythonDelSistema(), args, { encoding: 'utf8' })
    return { bien: r.status === 0, dice: r.stdout + r.stderr }
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
}

test('cada cosa va en proporción a su dato, desde cero, y dice la cifra de la tabla', () => {
  const tomas = (edicion('vertical').mundo.tomas as Toma[]).filter((t) => t.puesta)
  assert.deepEqual(
    tomas.map((t) => t.forma),
    ESCENAS
  )
  for (const t of tomas)
    for (const f of (t.puesta as Puesta).filas)
      assert.equal(`${Math.round(f.u * 100)} %`, f.dice, `${t.forma}: ${f.nombre}`)
})

for (const formato of ['vertical', 'horizontal'])
  test(`${formato}: lo que se cuenta cabe en su hueco, lejos de los textos`, () => {
    const ed = edicion(formato)
    const plan = new Plan(ed.mundo, ed.ancho, ed.alto, ed.duracion)
    const [W, H] = [ed.ancho, ed.alto]
    for (const t of ed.mundo.tomas as Toma[]) {
      const textos = t.textos as Caja[]
      for (const [i, a] of textos.entries())
        for (const b of textos.slice(i + 1))
          assert.ok(
            a[0] >= b[0] + b[2] || b[0] >= a[0] + a[2] || a[1] >= b[1] + b[3] || b[1] >= a[1] + a[3],
            `${t.forma}: se montan ${a} y ${b}`
          )
      if (!t.puesta) continue
      const q = t.puesta
      for (const [k, p] of t.planos.entries()) {
        const fin = (t.planos[k + 1]?.f0 ?? t.f1) - 1
        const e = plan.en(fin)
        const foco = p.grupo ?? -1
        const suyos = letrasDe(q, foco, p.vista).renglones
        const [x, y, w, h] = (p.zona ?? t.zona) as Caja
        for (const r of suyos)
          for (const punto of rincones([r.x, r.y, r.z] as V3, r.ancho, r.alto, 0.1, r.ry)) {
            const v = proyecta(e.cam, punto, W / H)
            assert.ok(
              v.x * W > x - 12 && v.x * W < x + w + 12 && v.y * H > y - 12 && v.y * H < y + h + 12,
              `${t.forma}, plano ${k + 1}: «${r.texto}» se sale de su hueco: ${Math.round(v.x * W)}, ${Math.round(v.y * H)}`
            )
          }
      }
    }
  })

test('ningún encuadre se queda más de tres segundos ni se repite, y el título se va a los dos', () => {
  for (const nombre of ['mundo-escenas', 'mundo-campo', 'mundo-ciudad']) {
    const ed = edicionDePrueba(nombre, 'vertical')
    for (const t of ed.mundo.tomas as Toma[]) {
      if (t.velo) continue
      const como = t.planos.map((p) => [p.tipo, p.grupo, p.vista, p.gente, p.lado].join())
      for (const [k, p] of t.planos.entries()) {
        const donde = `${nombre}, ${t.forma}, plano ${k + 1}`
        const dura = (t.planos[k + 1]?.f0 ?? t.f1) - p.f0
        assert.ok(dura <= QUIETO, `${donde}: dura ${dura} cuadros`)
        assert.notEqual(como[k], como[k - 1], donde)
        // Ya sin título, lo que se cuenta crece hasta arriba.
        if (p.textos && !p.gente && p.vista !== 'cara')
          assert.ok((p.zona ?? t.zona)[3] > t.zona[3], `${donde}: no crece`)
      }
    }
    const quietas = (ed.mundo.tomas as Toma[]).filter((t) => t.velo || t.forma === 'paisaje')
    const titulos = (ed.clips as Suelto[]).filter(
      (c) => String(c.html).includes('class="da-titulo') && !quietas.some((t) => c.f0 >= t.f0 && c.f0 < t.f1)
    )
    assert.ok(titulos.length, nombre)
    for (const c of titulos)
      assert.ok(c.f1 - c.f0 <= QUIETO, `${nombre}: un título de ${c.f1 - c.f0} cuadros en ${c.f0}`)
  }
})

test('cada país se ve de otra manera, y lo que se llena sale de donde iba el anterior', () => {
  const ed = edicion('vertical')
  const t = (ed.mundo.tomas as Toma[]).find((x) => x.forma === 'desfile') as Toma
  const suyos = t.planos.filter((p) => (p.grupo ?? -1) >= 0)
  for (const [i, p] of suyos.entries())
    assert.ok(p.vista && p.vista !== suyos[i - 1]?.vista, `plano ${i + 1}: ${p.vista}`)
  const plan = new Plan(ed.mundo, ed.ancho, ed.alto, ed.duracion)
  const otro = suyos.find((p, i) => i && p.grupo !== suyos[i - 1].grupo) as Toma['planos'][0]
  const e = plan.en(otro.f0).puesta
  assert.ok(e?.primera && (e.antes ?? -1) >= 0)
})

test('un foco enorme lo prende alguien en el primer segundo, se ve de dónde le llega y al final lo apaga', () => {
  const ed = edicionDePrueba(
    'mundo-escenas',
    'vertical',
    `doc["momentos"][0] |= {"objeto": "foco", "viene": "termica"}; doc["momentos"][-1] = {"palabra": doc["momentos"][-1]["palabra"], "forma": "tarjeta", "texto": "¿Y el tuyo?", "objeto": "foco"}`
  )
  const plan = new Plan(ed.mundo, ed.ancho, ed.alto, ed.duracion)
  const tomas = ed.mundo.tomas as Toma[]
  const [abre, cierra] = [tomas[0], tomas[tomas.length - 1]]
  assert.ok((abre.gigante?.prende ?? 99) <= 20)
  assert.equal(plan.en(2).gente[0]?.gesto, 'prende')
  assert.ok(abre.planos.some((p) => p.vista === 'humo'))
  assert.ok(cierra.gigante?.apaga && cierra.gigante.apaga > cierra.f1 - 30 && cierra.gigante.apaga < cierra.f1)
  assert.equal(cierra.planos[cierra.planos.length - 1].vista, 'interruptor')
  assert.ok(!cierra.planos.some((p) => p.textos), 'la pregunta se queda hasta el final')
})

test('quien reacciona a la cifra no es el mismo dos veces seguidas, y nunca sale a medias', () => {
  for (const formato of ['vertical', 'horizontal']) {
    const ed = edicion(formato)
    const plan = new Plan(ed.mundo, ed.ancho, ed.alto, ed.duracion)
    for (const t of (ed.mundo.tomas as Toma[]).filter((x) => x.gesto))
      for (const [i, p] of t.planos.entries()) {
        assert.ok(p.gente && p.gente !== t.planos[i - 1]?.gente, `plano ${i + 1}: ${p.gente}`)
        const fin = (t.planos[i + 1]?.f0 ?? t.f1) - 1
        for (let f = p.f0; f <= fin; f += 9) {
          const e = plan.en(f)
          assert.equal(e.gente.length, 1)
          for (const q of e.gente) {
            assert.ok(Math.abs(q.y - 0.12) < 0.4, `${formato}, cuadro ${f}: los pies en ${q.y.toFixed(2)}`)
            const c = proyecta(e.cam, [q.x, q.y + 1.47 * q.s, q.z], ed.ancho / ed.alto)
            assert.ok(c.x > 0.06 && c.x < 0.96 && c.y > 0.3 && c.y < 0.7, `${formato}, ${f}: la cara en ${c.x}, ${c.y}`)
          }
        }
      }
  }
})

test('nada que mirar queda bajo los subtítulos: ni caras, ni manos, ni cifras', () => {
  for (const nombre of ['mundo-escenas', 'mundo-campo', 'mundo-ciudad'])
    for (const formato of ['vertical', 'horizontal']) {
      const ed = edicionDePrueba(nombre, formato)
      assert.deepEqual(estorbos(ed.mundo, ed.ancho, ed.alto, ed.duracion), [], `${nombre}, ${formato}`)
    }
  // Y si se encima, lo dice: un subtítulo más arriba, a la altura de lo que se mira.
  const ed = structuredClone(edicion('vertical'))
  for (const t of ed.mundo.tomas as Toma[]) t.zona[3] += 420
  const que = new Set(estorbos(ed.mundo, ed.ancho, ed.alto, ed.duracion).map((x) => x.que))
  assert.ok(que.has('cifra') || que.has('cara'), [...que].join())
})

test('el tercio de abajo nunca es suelo pelón: cada plano lleva su primer plano, sin repetir, y flores en dos a lo más', () => {
  for (const nombre of ['mundo-escenas', 'mundo-campo']) {
    const van = (edicionDePrueba(nombre, 'vertical').mundo.tomas as Toma[])
      .filter((t) => !t.velo && !['mesa', 'relieve', 'desfile'].includes(t.forma))
      .flatMap((t) =>
        t.planos
          .filter((p) => p.gente !== 'cara' && !['humo', 'filamento'].includes(p.vista ?? ''))
          .map((p) => p.primer)
      )
    for (const [i, p] of van.entries()) assert.ok(p && p !== van[i - 1], `${nombre}, plano ${i + 1}: ${p}`)
    for (const t of edicionDePrueba(nombre, 'vertical').mundo.tomas as Toma[])
      if (t.forma === 'interior')
        assert.ok(!t.planos.some((p) => ['agua', 'camino'].includes(p.primer ?? '')), 'un estanque dentro de la casa')
    assert.ok(van.filter((p) => p === 'flores').length <= 2, `${nombre}: ${van}`)
  }
})

test('bajo el título va un solo renglón: lo que vale cada cosa dos segundos, y la fuente una vez por dato', () => {
  const ed = edicion('vertical')
  const capas = (clase: string) => (ed.clips as Suelto[]).filter((c) => String(c.html).includes(`class="${clase}`))
  const [escalas, unidades, fuentes] = ['da-escala', 'da-unidad', 'da-fuente'].map(capas)
  assert.ok(escalas.length && unidades.length && fuentes.length)
  for (const e of escalas) {
    assert.ok(e.f1 - e.f0 <= 75, `la escala dura ${e.f1 - e.f0} cuadros`)
    assert.ok(!unidades.some((u) => u.f0 < e.f1 && u.f1 > e.f0), 'la escala y la unidad, a la vez')
  }
  for (const [i, f] of fuentes.entries()) {
    assert.ok(f.f1 - f.f0 <= 120)
    assert.notEqual(f.html, fuentes[i - 1]?.html)
  }
})

test('--revisa: el proyecto de las escenas pasa, y lo que no se puede contar dice cómo arreglarlo', () => {
  assert.ok(revisa(() => {}).bien, revisa(() => {}).dice)
  const casos: [string, (m: Suelto, d: Suelto) => void, RegExp][] = [
    ['lugar', (m) => (m.lugar = 'puerto'), /`desfile` va en la ciudad o en el campo/],
    ['origen', (m) => delete m.momentos[4].origenes.rio, /`origenes` dice de cada fila .* falta «rio»/],
    ['cuarto repetido', (m) => (m.momentos[6].cuartos.agua = 'cocina'), /cada fila va en su propio cuarto/],
    ['país', (m) => (m.momentos[7].tabla = 'casa'), /código de dos letras de un país/],
    ['objeto', (m) => (m.momentos[1].objeto = 'auto'), /en desfile, `objeto` es tanque o foco/],
    ['gesto', (m) => (m.momentos[9].gesto = 'baila'), /`gesto`, lo que hace quien ve la cifra/],
    ['viene', (m) => (m.momentos[0].viene = 'luna'), /`viene`, de dónde le llega la luz al `foco`/],
    ['pocas filas', (m) => (m.momentos[5].filas = ['MX']), /`mesa` lleva de 2 a 3 `filas`/],
    [
      'fuera',
      (m) => m.momentos.splice(6, 0, { palabra: 'compara', enfoca: ['AR'] }),
      /`enfoca` nombra una de las `filas`/
    ],
    ['más que el total', (_, d) => (d.tablas.quema.filas[0].valor = 174), /no cabe en lo que se llena/],
    [
      'la misma escena',
      (m) => m.momentos.splice(6, 0, { ...m.momentos[5], palabra: 'compara' }),
      /se vería igual que la escena de antes/
    ]
  ]
  for (const [que, cambia, dice] of casos) {
    const r = revisa(cambia)
    assert.ok(!r.bien && dice.test(r.dice), `${que}: ${r.dice}`)
  }
})
