/**
 * El explicativo con `aspecto`, su versión larga y sus reglas (issue 721), leídos de proyectos de verdad con las historias
 * inventadas de `pruebas-explicativo/`: sin dibujar, sin voz y sin red.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import * as plantilla from '../skills/video-explicativo/plantilla/src/edicion.ts'
import { huellaDeCapa } from '../shared/recortes.ts'
import {
  type Datos,
  lee,
  type Linea,
  linea,
  type Mirada,
  mirada,
  proyecto as enCarpeta,
  python,
  reglas,
  REPO,
  SKILL
} from './pruebas-explicativo/proyecto.ts'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-explicativo-capas-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
// Cada uno en su card, para que no se vean entre ellos (`variedad.avisos`).
const proyecto = (
  nombre: string,
  ...a: Parameters<typeof enCarpeta> extends [string, string, ...infer R] ? R : never
) => enCarpeta(join(raiz, nombre), 'video', ...a)
type Historia = 'corta' | 'larga'
type Formato = 'vertical' | 'horizontal'
type Leido = { dir: string; linea: Linea; mirada?: Mirada }
const leidos = new Map<string, Leido>()
/**
 * Una historia tal como viene, montada una sola vez para todos los tests que solo la miran: leer la línea de tiempo o la
 * cámara de una larga son varios segundos de cuentas.
 */
function leido(historia: Historia, formato: Formato): Leido {
  const clave = `${historia}-${formato}`
  const ya = leidos.get(clave)
  if (ya) return ya
  const dir = proyecto(clave, historia, { formato })
  const nuevo: Leido = { dir, linea: linea(dir) }
  leidos.set(clave, nuevo)
  return nuevo
}
/** La cámara de esa historia, seguida una sola vez. */
function camara(historia: Historia, formato: Formato): Mirada {
  const de = leido(historia, formato)
  de.mirada ??= mirada(de.dir)
  return de.mirada
}
type Momento = Datos & { palabra: string; tarjeta?: Datos; capitulo?: string }
const momentos = (m: Datos) => m.momentos as Momento[]

test('un proyecto de antes da la misma línea de tiempo que antes de este cambio, dato por dato', () => {
  const dir = proyecto('antes', 'antes')
  const l = linea(dir)
  assert.deepEqual(l, lee(join(REPO, 'server', 'pruebas-explicativo', 'antes', 'linea.json')))
})

test('y no se le exige nada de lo nuevo, aunque su copia de la plantilla sea la vieja', () => {
  const dir = proyecto('antes-2', 'antes')
  const l = linea(dir)
  assert.equal(l.efectos, undefined)
  assert.ok(l.clips.every((c) => !c.editable))
  // Ni aspecto ni hechos: nada de lo nuevo lo para. Su copia de la plantilla puede ser la vieja.
  assert.deepEqual(reglas(dir), [[], []])
  rmSync(join(dir, 'src', 'director', 'capas.ts'))
  rmSync(join(dir, 'src', 'director', 'sonidos.ts'))
  assert.deepEqual(linea(dir), l)
})

test('una copia vieja de la plantilla no acepta en silencio lo que no sabe dibujar', () => {
  const dir = proyecto('vieja', 'antes', {
    cambia: (m) => (m.aspecto = { letras: 'prensa', tarjetas: 'papel', cierre: 'placa' })
  })
  rmSync(join(dir, 'src', 'aspecto.ts'))
  assert.match(reglas(dir)[0].join('\n'), /su copia de la plantilla no tiene `aspecto` ni la versión larga/)
})

for (const formato of ['vertical', 'horizontal'] as const)
  test(`corta, ${formato}: cada texto es una capa que se edita, y cada escena suena a lo que pasa en ella`, () => {
    const { dir, linea: l } = leido('corta', formato)
    assert.deepEqual(reglas(dir), [[], []])
    const s = l.duracion / 30
    assert.ok(s >= 65 && s <= 90, `dura ${s} s`)
    const ids = l.clips.map((c) => c.id)
    assert.equal(ids[0], 'titular')
    assert.equal(ids.at(-1), 'cierre')
    for (const c of l.clips) {
      assert.ok(c.f1 > c.f0 && c.f1 <= l.duracion, c.id)
      assert.ok(c.editable, `${c.id} no se edita`)
      // Nada que se lea queda por debajo de 30 px en 1080: es lo que se ve en un teléfono.
      for (const [, tam] of c.html.matchAll(/font-size:(\d+)px/g)) assert.ok(Number(tam) >= 30, `${c.id}: ${tam} px`)
    }
    const efectos = l.efectos ?? []
    assert.ok(new Set(efectos.map((e) => e.s)).size >= 12, 'pocos sonidos distintos')
    const hay = new Set(readdirSync(join(SKILL, 'plantilla', 'public', 'sfx')))
    for (const [k, e] of efectos.entries()) {
      assert.ok(hay.has(`${e.s}.wav`), `falta ${e.s}.wav`)
      if (k && /-\d$/.test(e.s)) assert.notEqual(e.s, efectos[k - 1].s, `${e.s} dos veces seguidas en el cuadro ${e.f}`)
    }
  })

test('un texto cambiado en el Editor llega a su sitio, y uno más largo achica su letra sin pasar del mínimo', () => {
  const l = leido('corta', 'vertical').linea
  const cifra = l.clips.find((c) => c.id === 'txt-2') ?? assert.fail('sin txt-2')
  const antes = plantilla.textosDeCapa(cifra.html)
  assert.deepEqual([antes.valor.t, antes.nota.t], ['2:17', 'cada noche'])
  const cambio = (texto: string, nota: string) =>
    plantilla.textosDeCapa(
      plantilla.conCapas(
        [cifra],
        {
          capas: {
            'txt-2': { textos: [texto, nota], huella: huellaDeCapa(cifra.pieza, cifra.html, cifra.f0, cifra.f1) }
          }
        },
        l.duracion
      ).clips[0].html
    )
  const corta = cambio('3:05', 'en punto')
  assert.deepEqual([corta.valor.t, corta.nota.t], ['3:05', 'en punto'])
  assert.equal(corta.valor.tam, antes.valor.tam)
  const larga = cambio('3 horas y 5 minutos', 'en punto')
  assert.ok(larga.valor.tam < antes.valor.tam)
  assert.ok(larga.valor.tam >= antes.valor.tam * 0.7 - 1)
})

for (const formato of ['vertical', 'horizontal'] as const)
  test(`larga, ${formato}: de 8 a 12 minutos en un solo mundo, con un letrero por capítulo`, () => {
    const { dir, linea: l } = leido('larga', formato)
    assert.deepEqual(reglas(dir), [[], []])
    assert.ok(l.duracion / 30 >= 480 && l.duracion / 30 <= 720, `dura ${l.duracion / 30} s`)
    const letreros = l.clips.filter((c) => c.id.startsWith('capitulo-'))
    assert.deepEqual(
      letreros.map((c) => c.id),
      [2, 3, 4, 5, 6, 7, 8].map((n) => `capitulo-${n}`)
    )
    const efectos = l.efectos ?? []
    for (const c of letreros) {
      const x = plantilla.textosDeCapa(c.html).titulo
      assert.ok(!x.corta, `${c.id} no cabe`)
      assert.ok(
        efectos.some((e) => e.s === 'riser' && Math.abs(e.f - c.f0) < 45),
        `${c.id} no suena`
      )
      // Mientras se ve el letrero, ninguna tarjeta encima.
      assert.ok(!l.clips.some((t) => t.id.startsWith('txt-') && t.f0 < c.f1 - 14 && t.f1 > c.f0 + 12), c.id)
    }
  })

test('la larga: lo que no va, se dice de una vez y con su arreglo', () => {
  const dir = proyecto('larga-mal', 'larga', {
    cambia: (m) => {
      const todos = momentos(m)
      const abre = todos.filter((x) => x.capitulo)
      m.monetizar = true
      delete abre[1].escena
      abre[2].tarjeta = { tipo: 'boton', texto: 'Hola' }
      abre[3].capitulo = 'Un título de capítulo tan largo que no cabe en su letrero'
      todos[3].camara = { plano: 'medio', corte: true }
      delete todos[0].capitulo
    }
  })
  const dice = reglas(dir)[0].join('\n')
  for (const va of [
    /`monetizar` es para la corta/,
    /momento 1: en la larga abre el primer capítulo/,
    /dice su `escena`/,
    /no lleva tarjeta: primero se ve su letrero/,
    /tiene \d+ letras y su letrero lleva 42/,
    /recorrido sin cortes: quita `corte`/
  ])
    assert.match(dice, va)
})

test('la larga que no llega a ocho minutos para antes de pagar la voz', () => {
  const dir = proyecto('larga-breve', 'larga', {
    cambia: (m) => (m.momentos = momentos(m).slice(0, 36))
  })
  const guion = readFileSync(join(dir, 'guion.md'), 'utf8')
  writeFileSync(join(dir, 'guion.md'), guion.slice(0, guion.indexOf('La maestra se llamaba')))
  assert.match(reglas(dir)[0].join('\n'), /la larga/)
})

test('un video nuevo no sale sin aspecto ni con una cifra, una cita o una acusación sin su fuente', () => {
  const mal = (cambia: (m: Datos) => void, nombre: string) =>
    reglas(proyecto(nombre, 'corta', { cambia }))[0].join('\n')
  assert.match(
    mal((m) => delete m.aspecto, 'sin-aspecto'),
    /falta `aspecto`: \{"letras", "tarjetas", "cierre"\}/
  )
  assert.match(
    mal((m) => (m.aspecto = { letras: 'gotica', tarjetas: 'papel', cierre: 'placa' }), 'aspecto-mal'),
    /`letras` es redonda, cartel, prensa, maquina, pincel, no «gotica»/
  )
  assert.match(
    mal((m) => ((momentos(m)[1].tarjeta as Datos).valor = '3:40'), 'cifra-sin'),
    /momento 2 .*la tarjeta `cifra`: no está en H1: «3»/
  )
  assert.match(
    mal((m) => delete momentos(m)[1].hecho, 'sin-hecho'),
    /momento 2 .*`hecho`/
  )
  assert.match(
    mal((m) => (m.portada_titulo = 'Se apagó 900 veces'), 'portada-sin'),
    /la portada.*900/
  )
  const sin = proyecto('sin-hechos', 'corta')
  rmSync(join(sin, 'fuentes', 'investigacion.md'))
  assert.match(reglas(sin)[0].join('\n'), /falta fuentes\/investigacion\.md/)
})

test('un vecino con el mismo aspecto se avisa, sin parar, y dice cuáles están libres', () => {
  const card = join(raiz, 'vecinos')
  enCarpeta(card, 'uno', 'corta')
  const [errores, avisos] = reglas(enCarpeta(card, 'dos', 'corta'))
  assert.deepEqual(errores, [])
  assert.match(
    avisos.join('\n'),
    /«uno» ya lleva letras cartel con tarjetas papel con cierre boleto\. Cámbialo \(libres: /
  )
  const fijo = enCarpeta(card, 'tres', 'corta', { cambia: (m) => (m.aspecto_fijo = true) })
  assert.doesNotMatch(reglas(fijo)[1].join('\n'), /^aspecto:/m)
})

test('nuevo.py deja la marca de los hechos en el proyecto', () => {
  // Sin instalar nada: hasta la marca, que va justo después de copiar la plantilla.
  const pedido = `
import runpy, sys
nuevo, base, destino = sys.argv[1:]
sys.path.append(base)
import hermit
def para(*a, **k): raise SystemExit(0)
hermit.calentar_vectores = para
sys.argv = ["nuevo.py", destino]
runpy.run_path(nuevo, run_name="__main__")`
  const destino = join(raiz, 'recien')
  const r = python(
    raiz,
    '-c',
    pedido,
    join(SKILL, 'scripts', 'nuevo.py'),
    join(REPO, 'skills', 'video-base', 'scripts'),
    destino
  )
  assert.ok(r.ok, r.dice)
  assert.deepEqual((lee(join(destino, 'package.json')).hermit as Datos).hechos, true)
})

test('las cifras del guion van con números: se ven así y se dicen en palabras', () => {
  const pedido = `import json, sys; sys.path.insert(0, sys.argv[1]); from hablado import hablar; print(json.dumps([hablar(t, i) for t, i in json.loads(sys.argv[2])]))`
  const casos: [string, boolean, string][] = [
    ['A las 2:17 pagó $2.', false, 'A las dos diecisiete pagó dos dólares.'],
    ['En 1931, 63 noches', false, 'En mil novecientos treinta y uno, sesenta y tres noches'],
    ['El 69 % cae', false, 'El sesenta y nueve por ciento cae'],
    [
      '69% lost $1.5 million in 1984',
      true,
      'sixty-nine percent lost one point five million dollars in nineteen eighty-four'
    ],
    ['Sin cifras, igual.', false, 'Sin cifras, igual.']
  ]
  const r = python(raiz, '-c', pedido, join(SKILL, 'scripts'), JSON.stringify(casos.map(([t, i]) => [t, i])))
  assert.deepEqual(
    JSON.parse(r.dice),
    casos.map(([, , va]) => va)
  )
  const subtitulos = readFileSync(join(proyecto('cifras', 'corta'), 'subtitulos.txt'), 'utf8')
  assert.match(subtitulos, /2:17=dos_diecisiete/)
  assert.match(subtitulos, /1931=mil_novecientos_treinta_y_uno/)
  assert.doesNotMatch(subtitulos, /=\S*\d/)
})

test('años, miles, dinero, ordinales, rangos y medidas se dicen bien en los dos idiomas', () => {
  const casos: [string, boolean, string][] = [
    ['1 vez', false, 'una vez'],
    ['31 personas y 21 años', false, 'treinta y una personas y veintiún años'],
    ['12,500 personas', false, 'doce mil quinientas personas'],
    ['3,5 kg', false, 'tres punto cinco kilos'],
    ['$2.50', false, 'dos punto cincuenta dólares'],
    ['el 3er día y la 2.ª vez', false, 'el tercer día y la segunda vez'],
    ['10-12 días', false, 'diez a doce días'],
    ['25 °C a 180 km/h', false, 'veinticinco grados Celsius a ciento ochenta kilómetros por hora'],
    ['1 hora, 1 km y 5G', false, 'una hora, un kilómetro y cinco G'],
    ['1914-1918', true, 'nineteen fourteen to nineteen eighteen'],
    ['the 21st, the 2nd, the 30th', true, 'the twenty-first, the second, the thirtieth'],
    ['the 1980s and 2005', true, 'the nineteen eighties and two thousand five'],
    [
      '1,250 people, 72°F, 1 ft',
      true,
      'one thousand two hundred fifty people, seventy-two degrees Fahrenheit, one foot'
    ],
    ['12.5% of $1', true, 'twelve point five percent of one dollar']
  ]
  const seguras = casos.map(([t, i]) => [t, i])
  const inseguras: [string, boolean][] = [
    '12.500 personas',
    '3 000 euros',
    '$3M',
    '50k',
    '1/2 taza',
    '007',
    '40 USD',
    'USD 40',
    '1.º lugar',
    '21.º piso',
    'los 80s',
    '10x'
  ].map((t) => [t, false])
  inseguras.push(['$3M', true], ['1/2 cup', true], ['10x', true])
  const pedido = `import json, sys; sys.path.insert(0, sys.argv[1]); from hablado import dudas, hablar; a, b = json.loads(sys.argv[2]); print(json.dumps([[hablar(t, i) for t, i in a], [dudas(t, i) for t, i in a], [dudas(t, i) for t, i in b]]))`
  const r = python(raiz, '-c', pedido, join(SKILL, 'scripts'), JSON.stringify([seguras, inseguras]))
  const [dichas, sin, con] = JSON.parse(r.dice) as [string[], string[][], string[][]]
  assert.deepEqual(
    dichas,
    casos.map(([, , va]) => va)
  )
  assert.deepEqual(
    sin,
    casos.map(() => [])
  )
  for (const [k, d] of con.entries()) assert.equal(d.length, 1, `«${inseguras[k][0]}» no se avisa`)
  assert.match(con[0][0], /12,500/)
  const dir = proyecto('duda', 'corta')
  const guion = join(dir, 'guion.md')
  writeFileSync(guion, `${readFileSync(guion, 'utf8')}\nCostó $3M.\n`)
  assert.match(reglas(dir)[0].join('\n'), /guion\.md: «\$3M\.» se puede decir de varias maneras/)
})

test('cada momento se busca en la voz como se dice, también si la palabra sale dos veces', () => {
  const pedido = `
import json, sys
sys.path.insert(0, sys.argv[1])
import reglas
m = {"momentos": [{"palabra": "2 gatos"}, {"palabra": "12 días", "tarjeta": {"no": "2 gatos"}}, {"palabra": "gatos", "vez": 2}]}
reglas.a_lo_dicho(m, "Hay 2 gatos. Son 12 días y otros 22 gatos.")
print(json.dumps(m["momentos"]))`
  const r = python(raiz, '-c', pedido, join(SKILL, 'scripts'))
  assert.deepEqual(JSON.parse(r.dice), [
    { palabra: 'dos gatos' },
    { palabra: 'doce dias', tarjeta: { no: 'dos gatos' } },
    { palabra: 'gatos', vez: 2 }
  ])
})

test('las guías no nombran otros canales', () => {
  for (const f of ['SKILL.md', 'CINE.md', 'INGLES.md', 'REFERENCIAS.md'])
    assert.doesNotMatch(readFileSync(join(SKILL, f), 'utf8'), /(^|\s)@[a-z][\w.]{3,}/m, f)
})

for (const [historia, formato] of [
  ['corta', 'vertical'],
  ['corta', 'horizontal'],
  ['larga', 'vertical'],
  ['larga', 'horizontal']
] as const)
  test(`${historia}, ${formato}: la cámara nunca se mete en algo que se ve`, () => {
    // Rodeando la llave de la larga, la cámara cruzaba la torre: cinco segundos de una pared.
    assert.deepEqual(camara(historia, formato).dentro, [])
  })

test('un rótulo largo va en un renglón que cabe en su tarjeta, y lo que se ajusta a su texto tiene tope de ancho', () => {
  // «Tapa doblada: se queda fuera» se medía en dos renglones y se dibujaba en uno: tan ancho como el teléfono.
  const l = leido('larga', 'vertical').linea
  const html = l.clips.find((c) => c.html.includes('Tapa doblada'))!.html
  const tam = Number(/font-size:(\d+)px/.exec(html)![1])
  assert.ok(tam >= 46 && tam < 64, `${tam} px`)
  const tarjeta = readFileSync(join(SKILL, 'plantilla', 'src', 'director', 'TarjetaAspecto.tsx'), 'utf8')
  assert.match(tarjeta, /CABE: React\.CSSProperties = \{ maxWidth: ANCHO_TARJETA/)
  assert.equal(tarjeta.match(/estilo=\{(CABE|\{ \.\.\.CABE)/g)?.length, 2)
})

test('en horizontal, con el personaje en su esquina, la escena llena el cuadro y los subtítulos quedan debajo de ella', () => {
  for (const historia of ['corta', 'larga'] as const) {
    const van = camara(historia, 'horizontal').centros.filter((c) => c.rincon === 1 && !/letrero|cierre/.test(c.n))
    assert.ok(van.length > 4, `${van.length}`)
    for (const c of van) {
      const que = `${historia}, ${(c.f / 30).toFixed(1)} s (${c.n})`
      // El medio del cuadro es 960: el personaje, chico y abajo a la derecha, pide un poco menos.
      assert.ok(c.x > 790 && c.x < 1080, `${que}: la escena queda en ${Math.round(c.x)}`)
      assert.ok(Math.abs(c.texto - c.x) < 230, `${que}: los subtítulos en ${c.texto} y la escena en ${Math.round(c.x)}`)
    }
    // Una frase que empieza con él todavía grande no se corre: su final lo rozaba.
    const { corridas } = camara(historia, 'horizontal')
    assert.ok(corridas.some((c) => c.corre === 160) && corridas.some((c) => c.corre === 0))
    for (const c of corridas)
      assert.ok(
        c.corre <= 160 * c.rincon + 1,
        `${historia}, ${(c.desde / 30).toFixed(1)} s: se corre ${c.corre} con él grande`
      )
  }
})

test('el video arranca de cerca y en movimiento: en los tres primeros segundos la cámara no se queda quieta', () => {
  for (const [historia, formato] of [
    ['corta', 'vertical'],
    ['corta', 'horizontal'],
    ['larga', 'horizontal']
  ] as const) {
    const van = camara(historia, formato).arranque
    assert.ok(van[0].lejos < van[45].lejos * 0.8, `${historia} ${formato}: no arranca de cerca`)
    for (let f = 0; f + 30 < van.length; f += 6) {
      const [a, b] = [van[f], van[f + 30]]
      const gira = Math.abs(((b.giro - a.giro + 540) % 360) - 180)
      const cambia = Math.abs(b.lejos / a.lejos - 1) * 100
      assert.ok(gira + cambia > 12, `${historia} ${formato}, cuadro ${f}: ${gira.toFixed(1)}° y ${cambia.toFixed(1)} %`)
    }
  }
})

test('ninguna toma sostiene más de cinco segundos, por largo que sea su momento', () => {
  // Con un movimiento por momento, la larga se quedaba hasta siete segundos en el mismo encuadre: se va frenando.
  for (const [historia, formato] of [
    ['larga', 'horizontal'],
    ['larga', 'vertical'],
    ['corta', 'horizontal']
  ] as const) {
    const { tomas, cierre } = camara(historia, formato)
    const largas = tomas
      .filter((t) => t.en < cierre)
      .map((t, i) => ({ ...t, s: ((tomas[i + 1]?.en ?? cierre) - t.en) / 30 }))
      .filter((t) => t.s > 5)
    assert.deepEqual(largas, [], `${historia} ${formato}`)
  }
})

test('un letrero se desvanece al pasar a su lado: no desaparece de un cuadro al siguiente', () => {
  const { letreros } = camara('larga', 'horizontal')
  assert.equal(letreros.length, 7)
  for (const se of letreros) {
    assert.ok(se.at(-1)! < 0.2, `acaba viéndose ${se.at(-1)}`)
    assert.ok(se.filter((x) => x === 1).length > 70, 'se lee poco')
  }
  const escena = readFileSync(join(SKILL, 'plantilla', 'src', 'director', 'Escena.tsx'), 'utf8')
  assert.match(escena, /opacity: seVeLetrero\(f, capa\.f1\)/)
})

const pisa = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]

for (const historia of ['corta', 'larga'] as const)
  test(`${historia}, horizontal: la cosa y su tarjeta llenan el cuadro, y nada se encima`, () => {
    // El faro ocupaba el 40 % de lo alto con la tarjeta flotando al lado; en «Fue un fantasma» ella caía sobre el faro.
    const { alLado } = camara(historia, 'horizontal')
    assert.ok(alLado.length > 50)
    const mal: string[] = []
    const altos = new Map<number, number[]>()
    for (const { paso, f, caja, cosa, otras, rincon, seVa } of alLado) {
      if (!seVa && (cosa[0] < 0 || cosa[1] < 0)) mal.push(`${f}: la cosa sale del cuadro ${cosa.map(Math.round)}`)
      if (rincon < 1) mal.push(`${f}: el personaje no está en su esquina`)
      // En su esquina empieza en x 1500, y 700.
      if (pisa(caja, [1500, 700, 1920, 1080])) mal.push(`${f}: la tarjeta toca al personaje`)
      if (caja[0] < 0 || caja[1] < 40 || caja[2] > 1920) mal.push(`${f}: la tarjeta sale del cuadro`)
      if (pisa(caja, [cosa[0] + 30, cosa[1], cosa[2] - 30, cosa[3]])) mal.push(`${f}: la tarjeta va sobre su cosa`)
      for (const [id, o] of Object.entries(otras)) if (pisa(caja, o)) mal.push(`${f}: la tarjeta va sobre ${id}`)
      altos.set(paso, [...(altos.get(paso) ?? []), (cosa[3] - cosa[1]) / 786])
    }
    assert.deepEqual(mal, [])
    // De alto, la cosa pasa de la mitad de lo que hay sobre los subtítulos (los íconos y el tren son más anchos que altos).
    const medios = [...altos.values()].map((x) => x.reduce((a, b) => a + b, 0) / x.length)
    assert.ok(Math.min(...medios) > 0.6, medios.map((x) => x.toFixed(2)).join(' '))
  })

test('en vertical, la cosa y su tarjeta siguen como estaban: una sobre otra', () => {
  assert.deepEqual(camara('corta', 'vertical').alLado, [])
})

test('el color de un ícono dicho en #rrggbb se respeta, y la cifra que corre no encoge su tarjeta', () => {
  // El queso salía café: su amarillo se oscurecía hasta leerse como un texto. Y al pasar por el «41», la tarjeta daba un salto.
  const escena = readFileSync(join(SKILL, 'plantilla', 'src', 'director', 'Escena.tsx'), 'utf8')
  assert.match(escena, /const meta = vivo \? 1\.4 :/)
  assert.match(escena, /ASPECTO !== null && c\.color\?\.startsWith\("#"\)/)
  const tarjeta = readFileSync(join(SKILL, 'plantilla', 'src', 'director', 'TarjetaAspecto.tsx'), 'utf8')
  assert.match(tarjeta, /<Corriendo x=\{c\.corre\.escribe/)
  assert.match(tarjeta, /AL_LADO \? .*width: "1ch"/)
  const corta = lee(join(REPO, 'server', 'pruebas-explicativo', 'corta', 'momentos.json'))
  assert.match((corta.cosas as Record<string, Datos>).queso.color as string, /^#/)
})

test('la caja de una cosa son sus tres medidas', () => {
  const dir = proyecto('caja', 'corta')
  const con = (caja: unknown) => {
    const m = lee(join(dir, 'momentos.json'))
    ;(m.cosas as Record<string, Datos>).faro.caja = caja
    writeFileSync(join(dir, 'caja.json'), JSON.stringify(m))
    const pide =
      'import json, sys; sys.path.insert(0, sys.argv[1]); import hacer; ' +
      'print(chr(10).join(hacer.comprobar(json.load(open("caja.json", encoding="utf-8")), [], "el guion")))'
    const r = python(dir, '-c', pide, join(SKILL, 'scripts'))
    assert.ok(r.ok, r.dice)
    return r.dice
  }
  assert.doesNotMatch(con([1, 2, 1]), /`caja`/)
  assert.match(con([1, 2]), /cosa «faro»: `caja` son sus tres medidas/)
})

for (const [historia, formato] of [
  ['corta', 'vertical'],
  ['corta', 'horizontal'],
  ['larga', 'vertical'],
  ['larga', 'horizontal']
] as const)
  test(`${historia}, ${formato}: el personaje crece y vuelve sin saltos, y nunca se le ve la orilla de abajo`, () => {
    // Al salir de su esquina en un remate, crecía un 18 % y subía 70 px de un cuadro al siguiente, y la foto se levantaba
    // hasta enseñar su borde cortado en recto (también con el celular del cierre).
    const { personaje } = camara(historia, formato)
    const remates = new Set(['ladra', 'lentes', 'susto', 'tapa'])
    const mal: string[] = []
    let vistos = 0
    personaje.forEach((x, f) => {
      if (x.sobra < 0) mal.push(`${f}: se le ve la orilla, ${Math.round(-x.sobra)} px arriba del pie`)
      const antes = personaje[f - 1]
      if (!antes) return
      const talla = Math.abs(x.alto - antes.alto)
      const cabeza = Math.abs(x.arriba - antes.arriba)
      const cambia = x.pose !== antes.pose
      // Una pose nueva se pega con un golpe, que es de un cuadro: menos al lado de una tarjeta, donde un remate no crece.
      const golpe = cambia && !(formato === 'horizontal' && remates.has(x.pose) && personaje[f + 4]?.rincon === 1)
      if (cambia && !golpe) vistos++
      if (talla > (golpe ? 0.3 : 0.12) || (!golpe && cabeza > 60))
        mal.push(`${f} (${x.pose}): de ${antes.alto.toFixed(2)} a ${x.alto.toFixed(2)}, ${Math.round(cabeza)} px`)
    })
    assert.deepEqual(mal, [])
    if (formato === 'horizontal') assert.ok(vistos > 1, 'ningún remate al lado de una tarjeta')
  })
