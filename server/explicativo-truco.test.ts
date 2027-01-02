/**
 * El aspecto `truco` del explicativo: un truco del huerto o de la cocina que sale solo de sus datos. Aquí corre el plan de verdad
 * (`truco/src/escenario/`, sin three ni navegador) y se mira lo que promete con cualquier guion: golpea en el primer segundo, la última
 * imagen es la primera, `--revisa` dice cómo arreglar lo que no se entiende, y todo lo que se lee se cambia en el Editor.
 */
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { Arma, MASCOTA, medidor } from '../skills/video-explicativo/truco/src/escenario/arma.ts'
import { COSAS } from '../skills/video-explicativo/truco/src/escenario/cosas.ts'
import { type Doc, PASOS, PLANTAS, Plan, proyecta, QUE } from '../skills/video-explicativo/truco/src/escenario/plan.ts'
import { centro, sitios } from '../skills/video-explicativo/truco/src/escenario/rotula.ts'
import { aguanta, escritura, type resumen } from '../skills/video-explicativo/truco/src/escenario/revisa.ts'
import { type Datos, escribe, lee, python, SKILL } from './pruebas-explicativo/proyecto.ts'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-explicativo-truco-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

const EJEMPLOS = ['milpa', 'olla', 'cilantro'] as const
const FORMATOS = ['vertical', 'horizontal'] as const
type Formato = (typeof FORMATOS)[number]
type Momento = Datos & { paso: string; palabra: string }
type Truco = Datos & { momentos: Momento[]; cosas: Record<string, Datos> }

let n = 0
/** Un proyecto con los tres archivos de un ejemplo, cambiados por `cambia`. */
function proyecto(ejemplo: string, cambia?: (m: Truco, dir: string) => void, formato: Formato = 'vertical') {
  const dir = join(raiz, `${ejemplo}-${n++}`)
  mkdirSync(join(dir, 'src', 'datos'), { recursive: true })
  for (const f of ['guion.md', 'momentos.json', 'hechos.json'])
    cpSync(join(SKILL, 'truco', 'ejemplos', ejemplo, f), join(dir, f))
  for (const f of ['remotion.config.ts', '.listo']) writeFileSync(join(dir, f), '')
  escribe(join(dir, 'package.json'), { name: 'prueba', hermit: { hechos: true } })
  escribe(join(dir, 'src', 'datos', 'formato.json'), { formato })
  if (cambia) {
    const m = lee(join(dir, 'momentos.json')) as Truco
    cambia(m, dir)
    escribe(join(dir, 'momentos.json'), m)
  }
  return dir
}
const revisa = (dir: string) => python(dir, join(SKILL, 'scripts', 'hacer.py'), '--revisa')

// Lo que `truco.py` arma para la escena y para el Editor, con los segundos de quien lee.
const ARMA = `
import json, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import truco as T
raiz, fo = Path.cwd(), sys.argv[2]
m = {**json.loads((raiz / "momentos.json").read_text(encoding="utf-8")), "sin_voz": True}
texto = " ".join(l for l in (raiz / "guion.md").read_text(encoding="utf-8").splitlines() if l.strip() and not l.startswith("#"))
vistas = T.palabras_vistas(texto, False)
lugares, _ = T.entradas(m, vistas)
total = round((T.con_segundos(m, vistas, lugares, T.a_la_lectura(vistas)) + T.RESPIRO) * T.FPS) / T.FPS
doc = T.armar(m, fo, [0.0, *(max(0.0, vistas[i]["s"] - 0.1) for i in lugares[1:])], total)
r = T._node(raiz, doc)
print(json.dumps({"doc": doc, "r": r, "clips": T.capas(m, fo, vistas, lugares, r["rotulos"], total)}))
`
type Clip = { id: string; f0: number; f1: number; html: string; pieza: string; editable?: boolean }
type Armado = { doc: Doc; r: ReturnType<typeof resumen>; clips: Clip[] }
const hechos = new Map<string, Armado>()
function armado(ejemplo: string, formato: Formato): Armado {
  const k = `${ejemplo} ${formato}`
  let a = hechos.get(k)
  if (!a) {
    const dir = proyecto(ejemplo, undefined, formato)
    const r = python(dir, '-c', ARMA, join(SKILL, 'scripts'), formato)
    assert.ok(r.ok, r.dice)
    a = JSON.parse(r.dice) as Armado
    hechos.set(k, a)
  }
  return a
}
const cadaUno = (haz: (que: string, a: Armado) => void) => {
  for (const e of EJEMPLOS) for (const f of FORMATOS) haz(`${e} ${f}`, armado(e, f))
}
const planDe = (doc: Doc) => new Plan(doc, medidor())

test('los tres trucos pasan la revisión en los dos formatos', () => {
  for (const e of EJEMPLOS)
    for (const f of FORMATOS) {
      const r = revisa(proyecto(e, undefined, f))
      assert.ok(r.ok && r.dice.includes('✓'), `${e} ${f}: ${r.dice}`)
    }
})

test('algo golpea y suena antes de 0,8 s, y la primera frase se lee entera desde el primer cuadro', () => {
  cadaUno((que, { doc, r, clips }) => {
    const p = planDe(doc)
    assert.ok(
      p.golpes.some((g) => g.t <= 0.8 && g.f >= 0.5),
      `${que}: nada golpea`
    )
    assert.ok(
      r.suena.some(([t]) => t <= 0.8),
      `${que}: nada suena`
    )
    const sub = clips.filter((c) => c.pieza === 'subtitulo')[0]
    assert.equal(sub?.f0, 0, que)
  })
})

test('el último cuadro es el primero: nada salta al repetirse', () => {
  cadaUno((que, { doc }) => {
    const a = new Arma(planDe(doc))
    const foto = (t: number) => {
      a.arma(t, Object.keys(doc.cosas))
      return [a.M, a.W].map((m) => ({ nv: m.nv, p: Array.from(m.p.subarray(0, m.nv * 3)) }))
    }
    const [de, al] = [foto(0), foto(doc.dura)]
    de.forEach((m, i) => {
      assert.equal(al[i].nv, m.nv, `${que}: no están las mismas cosas al final`)
      const lejos = m.p.reduce((x, v, k) => Math.max(x, Math.abs(v - al[i].p[k])), 0)
      assert.ok(lejos < 0.08, `${que}: algo está a ${lejos.toFixed(2)} de donde empezó`)
    })
    const [c0, c1] = [a.plan.camara(0), a.plan.camara(doc.dura)]
    assert.ok(
      c0.every((v, k) => Math.abs(v - c1[k]) < 0.02),
      `${que}: la cámara no vuelve`
    )
  })
})

test('un cuadro sale igual aunque se dibuje suelto o en otro navegador', () => {
  const { doc } = armado('milpa', 'vertical')
  const [a, b] = [new Arma(planDe(doc)), new Arma(planDe(doc))]
  for (const t of [3, 20, 11]) b.arma(t)
  a.arma(11)
  assert.deepEqual(a.M.p.subarray(0, a.M.nv * 3), b.M.p.subarray(0, b.M.nv * 3))
})

test('los subtítulos no se pisan y cada texto se cambia en el Editor', () => {
  cadaUno((que, { doc, clips }) => {
    const subs = clips.filter((c) => c.pieza === 'subtitulo')
    subs.forEach((c, i) => {
      assert.ok(c.f1 > c.f0 && (!subs[i + 1] || c.f1 <= subs[i + 1].f0), `${que}: ${c.id}`)
    })
    assert.ok(
      clips.every((c) => c.editable),
      que
    )
    const rotulos = doc.pasos.flatMap((p) => p.rotulos ?? [])
    assert.equal(clips.length - subs.length, rotulos.length, que)
  })
})

test('ningún paso se queda sin cambio más de lo que aguanta, y cada efecto existe', () => {
  const r = python(
    raiz,
    '-c',
    'import json, sys; sys.path.insert(0, sys.argv[1]); import truco_sonido as S; print(json.dumps(list(S.EFECTOS)))',
    join(SKILL, 'scripts')
  )
  const hay: string[] = JSON.parse(r.dice)
  cadaUno((que, { doc, r }) => {
    const plan = new Plan(doc, medidor())
    for (const [i, p] of doc.pasos.slice(0, -1).entries()) assert.ok(p.z - p.a <= aguanta(plan, i), `${que}: ${p.paso}`)
    for (const [, s] of r.suena) assert.ok(hay.includes(s), `${que}: no hay «${s}»`)
  })
})

test('la cámara cambia de tamaño y de altura, entra donde se ve por qué, y alguien chiquito acompaña', () => {
  cadaUno((que, { doc }) => {
    const plan = new Plan(doc, medidor())
    const arma = new Arma(plan)
    const de = plan.tomas.flatMap((t) => [t.de, ...t.medio.map(([, c]) => c), t.hasta])
    const lejos = de.map((c) => c[3])
    assert.ok(Math.max(...lejos) / Math.min(...lejos) > 3, `${que}: todas las tomas son del mismo tamaño`)
    let veces = 0
    for (let t = 0.5; t < doc.dura - 1.5; t += 0.5) if (arma.gesto(t, arma.aire(t))) veces++
    assert.ok(veces > doc.dura * 0.9, `${que}: casi no sale nadie (${veces})`)
  })
})

test('lo comparado que no vuelve a salir se va entero del cuadro', () => {
  cadaUno((que, { doc }) => {
    const plan = new Plan(doc, medidor())
    for (const [i, p] of doc.pasos.entries()) {
      const o = plan.ser(p.contra)
      if (!o || doc.lugar.es !== 'cocina') continue
      assert.ok(!doc.pasos.slice(i + 1).some((x) => JSON.stringify(x).includes(`"${o.id}"`)), que)
      const q = plan.donde(o, doc.pasos[i + 1].a + 0.5)
      const [x, y] = proyecta(plan.camara(doc.pasos[i + 1].a + 0.5), doc.ancho / doc.alto, q)
      assert.ok(x < -0.2 || x > 1.2 || y < -0.2 || y > 1.2, `${que}: «${o.id}» se queda asomado`)
    }
  })
})

test('lo que se marchita queda acostado en la mesa, y lo que va al refri no sale del cuadro', () => {
  for (const formato of FORMATOS) {
    const { doc } = armado('cilantro', formato)
    const plan = new Plan(doc, medidor())
    const c = doc.pasos.find((p) => p.paso === 'compara') as (typeof doc.pasos)[number]
    const suelto = new Arma(plan).estado(plan.ser(c.contra) as never, c.a + (c.z - c.a) * 0.45)
    assert.ok(Math.abs(Math.sin(suelto.vuelca)) > 0.9 && suelto.mustia > 0.95, formato)
    const p = doc.pasos.find((x) => x.en === 'refri') as (typeof doc.pasos)[number]
    const vaso = plan.ser('vaso') as never
    for (let t = p.a; t < p.a + 1.2; t += 0.05) {
      const [x, y] = proyecta(plan.camara(t), doc.ancho / doc.alto, plan.donde(vaso, t))
      assert.ok(
        x > 0.02 && x < 0.98 && y > 0.1 && y < 1,
        `${formato}: a los ${t.toFixed(2)} s el vaso está en ${x}, ${y}`
      )
    }
  }
})

test('la tierra le llega al cuello a la olla cuando se dice, y sus raíces crecen hasta rodearla', () => {
  const { doc } = armado('olla', 'vertical')
  const plan = new Plan(doc, medidor())
  const olla = plan.ser('olla') as NonNullable<ReturnType<typeof plan.ser>>
  const tomate = plan.ser('tomate') as typeof olla
  const paso = (x: string) => doc.pasos.find((p) => p.paso === x) as (typeof doc.pasos)[number]
  assert.ok(olla.flojo.en(paso('muestra').a) > 0.95)
  assert.ok(olla.flojo.en(paso('muestra').z) < 0.02)
  assert.ok(olla.flojo.en(doc.dura) < 0.01, 'el final empalma con el principio')
  assert.ok(tomate.busca.en(paso('corte').a + 0.2) < 0.2)
  assert.ok(tomate.busca.en(paso('corte').z) > 0.95)
})

test('sale con la calidad de todos los estilos, dure lo que dure, y con un tope de datos (#850)', () => {
  const r = python(
    raiz,
    '-c',
    'import json, sys; sys.path.insert(0, sys.argv[1]); import truco; print(json.dumps(truco.CALIDAD))',
    join(SKILL, 'scripts')
  )
  const op = JSON.parse(r.dice) as string[]
  assert.ok(!op.some((x) => x.startsWith('--crf=')), 'la calidad es la de video-base (partes.py)')
  // Un minuto no llega a 180 MB.
  const tope = Number(op.find((x) => x.startsWith('--tope-kbps='))?.split('=')[1])
  assert.ok(tope >= 20000 && ((tope + 200) * 60 * 1.12) / 8000 < 180, `${tope} kbit/s`)
})

/** Un doc mínimo con esos pasos, de dos segundos y medio cada uno. */
const docDe = (lugar: string, cosas: Doc['cosas'], pasos: Datos[]): Doc =>
  ({
    ancho: 1080,
    alto: 1920,
    dura: pasos.length * 2.5,
    lugar: { es: lugar },
    cosas,
    pasos: pasos.map((p, i) => ({ ...p, a: i * 2.5, z: (i + 1) * 2.5 }))
  }) as unknown as Doc

test('todas las cosas y las plantas de la biblioteca se dibujan sin romperse', () => {
  for (const [es, lugar] of [
    ...Object.entries(COSAS).map(([k, c]) => [k, c.lugar === 'huerto' ? 'huerto' : 'cocina']),
    ...Object.keys(PLANTAS).map((k) => [k, 'huerto'])
  ]) {
    const doc = docDe(lugar, { a: { es, x: 0, ...(es in PLANTAS && lugar === 'huerto' ? { etapa: 0.5 } : {}) } }, [
      { paso: 'gancho', cosa: 'a' },
      { paso: 'muestra', cosa: 'a' },
      { paso: 'cierre', cosas: ['a'] }
    ])
    assert.deepEqual(escritura(doc), [], es)
    const a = new Arma(planDe(doc))
    a.arma(4, ['a'])
    const v = a.M.nv + a.T.nv + a.W.nv
    assert.ok(v > 20, `${es}: no se dibuja`)
    for (const m of [a.M, a.T, a.W])
      assert.ok(
        m.p.subarray(0, m.nv * 3).every((x) => Number.isFinite(x) && Math.abs(x) < 60),
        `${es}: un punto perdido`
      )
  }
})

test('cada paso enseña lo que nombra, esté ya en la mesa o llegue con él', () => {
  const cocina: Doc['cosas'] = {
    trapo: { es: 'trapo', x: -0.9 },
    mancha: { es: 'mancha', x: 0 },
    olla: { es: 'olla', x: 1.6, lleno: 0.6 },
    hielo: { es: 'hielo', x: -2 },
    tomate: { es: 'tomate', x: 3 },
    cuchillo: { es: 'cuchillo' },
    platano: { es: 'platano', x: 3.9 },
    frasco: { es: 'frasco', x: 0.2 },
    botella: { es: 'botella', lleno: 0.8 },
    limon: { es: 'limon', x: 0.9 },
    naranja: { es: 'naranja', x: 1.7 }
  }
  const huerto: Doc['cosas'] = {
    lechuga: { es: 'lechuga', x: 0 },
    seca: { es: 'lechuga', x: 1.1 },
    zanahoria: { es: 'zanahoria', x: -1.1, etapa: 0.5 },
    paja: { es: 'paja' },
    maceta: { es: 'maceta', x: 2.2 }
  }
  const casos = [
    docDe('cocina', cocina, [
      { paso: 'gancho', cosa: 'trapo' },
      { paso: 'limpia', cosa: 'mancha', con: 'trapo' },
      { paso: 'calienta', cosa: 'olla' },
      { paso: 'derrite', cosa: 'hielo' },
      { paso: 'corta', cosa: 'tomate', con: 'cuchillo' },
      { paso: 'peligro', que: 'moscas', cosa: 'platano' },
      { paso: 'vierte', en: 'frasco', con: 'botella' },
      { paso: 'tapa', cosa: 'frasco' },
      { paso: 'destapa', cosa: 'frasco' },
      { paso: 'compara', cosa: 'limon', contra: 'naranja', que: 'mustia' },
      { paso: 'espera', cosa: 'limon', dias: 3 },
      { paso: 'cierre', cosas: ['frasco', 'limon'] }
    ]),
    docDe('huerto', huerto, [
      { paso: 'gancho', cosa: 'lechuga' },
      { paso: 'entierra', cosa: 'lechuga' },
      { paso: 'riega', cosa: 'lechuga' },
      { paso: 'crece', cosa: 'lechuga', hasta: 0.7 },
      { paso: 'peligro', que: 'pulgones', cosa: 'lechuga', frena: 'zanahoria' },
      { paso: 'peligro', que: 'maleza', cosa: 'lechuga', frena: 'paja' },
      { paso: 'corte', cosa: 'zanahoria', que: 'raices' },
      { paso: 'muestra', cosa: 'maceta' },
      { paso: 'resultado', cosas: ['lechuga', 'zanahoria', 'maceta'] },
      { paso: 'cierre', cosas: ['lechuga'] }
    ])
  ]
  for (const doc of casos) {
    assert.deepEqual(escritura(doc), [])
    const a = new Arma(planDe(doc))
    doc.pasos.forEach((p, i) => {
      const t = mezcla(p.a, p.z, i === doc.pasos.length - 1 ? 0.4 : 0.7)
      for (const id of [p.cosa, p.en, p.contra, ...(p.cosas ?? [])]) {
        if (!id || (p.paso === 'limpia' && id === p.cosa)) continue
        a.arma(t, [id])
        assert.ok(a.M.nv + a.T.nv > 20, `${p.paso}: «${id}» no está`)
      }
    })
  }
})
const mezcla = (a: number, z: number, k: number) => a + (z - a) * k

test('ningún rótulo tapa lo que se nombra a la vez, tampoco mientras cae o la cámara se acerca', () => {
  // En la milpa, «calabaza» caía encima de las semillas (#847): tapaba más de un 18 %. Un roce del borde se deja.
  for (const f of FORMATOS) {
    const { doc } = armado('milpa', f)
    const plan = planDe(doc)
    const arma = new Arma(plan)
    const van = plan.rotulos.filter((r) => r.paso === 0)
    assert.equal(van.length, 3)
    for (const r of van) {
      const s = sitios(plan).get(r.id)
      assert.ok(s && !s.choca)
      for (let t = r.a; t < r.z; t += 0.2) {
        const cam = plan.camara(t)
        const enPx = (p: [number, number, number]) => {
          const q = proyecta(cam, doc.ancho / doc.alto, p)
          return [q[0] * doc.ancho, q[1] * doc.alto]
        }
        const [px, py] = enPx(r.punto(t))
        const [X, Y] = centro(plan, s, px, py)
        for (const cosa of [...van.map((o) => o.cosa), MASCOTA]) {
          arma.arma(t, [cosa])
          let bajo = 0
          for (let i = 0; i < arma.M.nv; i++) {
            const [x, y] = enPx([arma.M.p[i * 3], arma.M.p[i * 3 + 1], arma.M.p[i * 3 + 2]])
            bajo += Number(Math.abs(x - X) < s.ancho / 2 && Math.abs(y - Y) < s.alto / 2)
          }
          assert.ok(
            bajo / Math.max(1, arma.M.nv) < 0.05,
            `${f}, ${t.toFixed(1)} s: «${r.texto}» tapa el ${Math.round((100 * bajo) / arma.M.nv)} % de ${cosa}`
          )
        }
      }
    }
  }
})

test('--revisa dice qué arreglar', () => {
  const casos: [string, (m: Truco, dir: string) => void, RegExp][] = [
    ['sin gancho', (m) => Object.assign(m.momentos[0], { paso: 'muestra' }), /gancho/],
    ['una cosa que no hay', (m) => Object.assign(m.cosas.olla, { es: 'holla' }), /no hay «holla»/],
    ['un paso que no hay', (m) => Object.assign(m.momentos[2], { paso: 'explota' }), /explota/],
    ['una razón sin su hecho', (m) => delete m.momentos[5].hecho, /hecho/],
    [
      'un rótulo de algo que no está',
      (m) => Object.assign(m.momentos[2], { rotulos: [{ texto: 'chorro', cosa: 'regadera' }] }),
      /«chorro» apunta a algo que todavía no está/
    ],
    [
      'un rótulo fuera del cuadro',
      (m) => Object.assign(m.momentos[2], { rotulos: [{ texto: 'hoja', cosa: 'tomate', punto: 'hoja' }] }),
      /«hoja» apunta fuera/
    ],
    ['un paso eterno', (m) => m.momentos.splice(1, 5), /sin que cambie nada/],
    ['una cifra sin fuente', (_, dir) => cambiaGuion(dir, 'cada vez que baje', 'cada 37 días'), /37/],
    ['una promesa', (_, dir) => cambiaGuion(dir, 'cada vez que baje', 'y siempre funciona'), /promete/],
    ['un remedio', (_, dir) => cambiaGuion(dir, 'cada vez que baje', 'que cura el dolor'), /promete|salud/],
    ['una mezcla', (_, dir) => cambiaGuion(dir, 'cada vez que baje', 'con cloro'), /peligrosos/],
    [
      'una primera frase larga',
      (_, dir) => cambiaGuion(dir, 'esta olla,', 'esta olla que tenías guardada hace años en tu casa,'),
      /primera frase/
    ]
  ]
  for (const [que, cambia, dice] of casos) {
    const r = revisa(
      proyecto('olla', (m, dir) => {
        m.sin_voz = que !== 'un paso eterno'
        if (que === 'un paso eterno') for (const x of m.momentos) delete x.segundos
        cambia(m, dir)
      })
    )
    assert.ok(!r.ok, `${que}: pasó`)
    assert.match(r.dice, dice, que)
  }
})

function cambiaGuion(dir: string, de: string, a: string) {
  const r = python(
    dir,
    '-c',
    'import sys; from pathlib import Path; p = Path("guion.md"); s = p.read_text(encoding="utf-8"); assert sys.argv[1] in s; p.write_text(s.replace(sys.argv[1], sys.argv[2]), encoding="utf-8")',
    de,
    a
  )
  assert.ok(r.ok, r.dice)
}

test('con la voz grabada, cada palabra sale cuando se dice y un paso algo corto no tira el video', () => {
  const dir = proyecto('olla')
  const r = python(
    dir,
    '-c',
    `
import json, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import truco as T
texto = " ".join(l for l in Path("guion.md").read_text(encoding="utf-8").splitlines() if l.strip() and not l.startswith("#"))
m = json.loads(Path("momentos.json").read_text(encoding="utf-8"))
vistas = T.palabras_vistas(texto, False)
# Una voz pareja y rápida, que se come una palabra y dice otra de otro modo.
voz = [{"w": "puesta" if k == 40 else v["w"], "s": k * 0.27, "e": k * 0.27 + 0.25} for k, v in enumerate(vistas) if k != 20]
fin = T.a_la_voz(vistas, voz)
lugares, _ = T.entradas(m, vistas)
doc = T.armar(m, "vertical", [0.0, *(vistas[i]["s"] - 0.1 for i in lugares[1:])], fin + T.RESPIRO)
print(json.dumps({"s": [v["s"] for v in vistas], "justo": T._node(Path.cwd(), doc)["fallos"], "con": T._node(Path.cwd(), {**doc, "holgura": 0.3})["fallos"]}))`,
    join(SKILL, 'scripts')
  )
  assert.ok(r.ok, r.dice)
  const { s, justo, con } = JSON.parse(r.dice) as { s: number[]; justo: string[]; con: string[] }
  assert.ok(s.every((v, i) => !i || v >= s[i - 1]))
  assert.ok(Math.abs(s[30] - 30 * 0.27) < 0.01)
  assert.ok(justo.length > 0)
  assert.deepEqual(con, [])
})

test('la plantilla del truco toma el sitio de la que trajo nuevo.py, sin pisar lo que alguien cambió', () => {
  const dir = join(raiz, 'nuevo')
  cpSync(join(SKILL, 'plantilla', 'src'), join(dir, 'src'), { recursive: true })
  const suyo = join(dir, 'src', 'aspecto.ts')
  writeFileSync(suyo, `${readFileSync(suyo, 'utf8')}// mío`)
  const r = python(
    dir,
    '-c',
    'import sys; from pathlib import Path; sys.path.insert(0, sys.argv[1]); import truco; truco.poner_plantilla(Path.cwd())',
    join(SKILL, 'scripts')
  )
  assert.ok(r.ok, r.dice)
  const hay = readdirSync(join(dir, 'src'))
  for (const f of [
    'index.ts',
    'Root.tsx',
    'Truco.tsx',
    'Portada.tsx',
    'capas.tsx',
    'edicion.ts',
    'aspecto.ts',
    'datos'
  ])
    assert.ok(hay.includes(f), `falta ${f}`)
  assert.match(readFileSync(join(dir, 'src', 'Root.tsx'), 'utf8'), /id="Truco"/)
  assert.ok(!hay.includes('Video.tsx') && !hay.includes('director'), hay.join(' '))
})

test('la guía nombra los mismos pasos y las mismas cosas que el código', () => {
  const guia = readFileSync(join(SKILL, 'TRUCO.md'), 'utf8')
  const dice = new Set([...guia.matchAll(/`([a-z_]+)`/g)].map((x) => x[1]))
  const hay = [...Object.keys(PASOS), ...Object.values(QUE).flat(), ...Object.keys(COSAS), ...Object.keys(PLANTAS)]
  assert.deepEqual(
    hay.filter((k) => !dice.has(k)),
    []
  )
})

test('lo que corre --revisa no llega a three ni al navegador', () => {
  const dir = join(SKILL, 'truco', 'src', 'escenario')
  const con = readdirSync(dir).filter((f) => /from '(three|react|remotion)/.test(readFileSync(join(dir, f), 'utf8')))
  assert.deepEqual(con, ['escena.ts'])
})
