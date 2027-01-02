import assert from 'node:assert/strict'
import { cpSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { guardar } from './disco.ts'
import { type Cual, cambiar, conJson, leer, revisa, video } from './pruebas-por-dentro/proyecto.ts'

/*
 * Lo que `hacer.py --revisa` no deja pasar en «Por dentro» (issue 704): datos sin fuente, cifras que no están en los hechos,
 * simplificaciones sin anotar, consejos de salud, cuadros quietos y tratamientos que no enseñan nada.
 */

test('por dentro: los dos videos de prueba pasan la revisión, en los dos formatos', () => {
  for (const cual of ['candado', 'corazon'] as const) {
    const v = video(cual)
    try {
      for (const formato of ['vertical', 'horizontal']) assert.equal(revisa(v.dir, formato).dice, '')
    } finally {
      v.borrar()
    }
  }
})

test('por dentro: lo simplificado va a FUENTES.md y no hace falta avisarlo en el video', () => {
  const v = video('candado')
  try {
    cambiar(v.dir, 'guion.md', 'Este modelo está simplificado, pero el truco', 'Este modelo es bonito, y el truco')
    // Uno de antes, con las palabras con que lo avisaba.
    conJson(v.dir, 'hechos.json', (x) => (x.simplificado[0].se_dice = 'este modelo está simplificado'))
    assert.equal(revisa(v.dir, 'vertical').dice, '')
  } finally {
    v.borrar()
  }
})

// biome-ignore lint/suspicious/noExplicitAny: se rompe a propósito
type Json = any
const momento = (dir: string, i: number, f: (m: Json) => void) => conJson(dir, 'momentos.json', (d) => f(d.momentos[i]))
// Lo que no puede salir: qué se rompe y qué tiene que decir la revisión.
const RECHAZA: [string, Cual, (dir: string) => void, RegExp][] = [
  [
    'un hecho sin fuente',
    'candado',
    (d) => conJson(d, 'hechos.json', (x) => delete x.hechos[0].fuente),
    /hechos\.json: hecho «traba»: sin fuente/
  ],
  [
    'un hecho con una fuente que no existe',
    'candado',
    (d) => conJson(d, 'hechos.json', (x) => (x.hechos[1].fuente = 'nadie')),
    /hecho «linea»: sin fuente/
  ],
  [
    'una fuente sin su página',
    'candado',
    (d) => conJson(d, 'hechos.json', (x) => delete x.fuentes.yale.url),
    /fuente «yale»: lleva `nombre` y `url`/
  ],
  [
    'un mecanismo que ningún hecho sostiene',
    'candado',
    (d) => momento(d, 3, (m) => delete m.hecho),
    /momento 4.*un `mecanismo` dice cómo funciona algo/
  ],
  [
    'un hecho que no está',
    'candado',
    (d) => momento(d, 3, (m) => (m.hecho = 'otro')),
    /momento 4.*el hecho «otro» no está en hechos\.json/
  ],
  [
    'una cifra de la voz que no está en los hechos',
    'corazon',
    (d) => cambiar(d, 'guion.md', 'unos siete mil litros', 'unos nueve mil litros'),
    /guion\.md:.*nueve mil/
  ],
  [
    'un año de la pantalla que no está en los hechos',
    'candado',
    (d) => cambiar(d, 'momentos.json', 'Una idea de 1861', 'Una idea de 1871'),
    /1871/
  ],
  [
    'nada dicho de lo que se simplificó',
    'candado',
    (d) => conJson(d, 'hechos.json', (x) => delete x.simplificado),
    /`simplificado` dice qué se simplificó/
  ],
  [
    'un consejo en un video de salud',
    'corazon',
    (d) => cambiar(d, 'guion.md', 'Pero la idea es la misma.', 'Pero la idea es la misma. Consulta a tu médico.'),
    /«consulta» suena a consejo o a diagnóstico/
  ],
  [
    'una pieza que no existe',
    'candado',
    (d) => momento(d, 4, (m) => (m.detalle = ['resorte'])),
    /«resorte» no está en objeto\.json/
  ],
  [
    'un rótulo de algo que no existe',
    'candado',
    (d) => momento(d, 4, (m) => (m.nombres = ['resorte'])),
    /`nombres`: «resorte» no es una pieza ni un punto/
  ],
  [
    'un corte que no existe',
    'corazon',
    (d) => momento(d, 6, (m) => (m.corte = 'diagonal')),
    /`corte` es uno de `cortes` de objeto\.json \(derecho, izquierdo, cuatro\)/
  ],
  [
    'un camino que no existe',
    'corazon',
    (d) => momento(d, 7, (m) => (m.flujo = ['linfa'])),
    /`flujo`: «linfa» no está/
  ],
  [
    'un «¿y si…?» sin nada que cambie',
    'candado',
    (d) => momento(d, 5, (m) => (m.cambio = 'sin-llave')),
    /`cambio` es una de `variantes`/
  ],
  [
    'una comparación sin la medida del objeto',
    'candado',
    (d) => conJson(d, 'objeto.json', (x) => delete x.medida),
    /`escala` pide `medida`/
  ],
  [
    'una pieza que se mueve con otra que no está',
    'candado',
    (d) => conJson(d, 'objeto.json', (x) => (x.piezas['perno-1'].mueve[0].apoya.sobre = 'nada')),
    /pieza «perno-1»: se mueve con «nada»/
  ],
  [
    'un material que no se sabe dibujar',
    'candado',
    (d) => conJson(d, 'objeto.json', (x) => (x.piezas.arco.material = 'queso')),
    /no hay material «queso»/
  ],
  [
    'una variable que el objeto no tiene',
    'candado',
    (d) => momento(d, 0, (m) => (m.vars = { vuela: 1 })),
    /`vars`: «vuela» no está en `variables`/
  ],
  [
    'dos tratamientos con una clave que no va',
    'candado',
    (d) => momento(d, 0, (m) => (m.zoom = 2)),
    /momento 1.*«zoom» no va/
  ],
  [
    'un plano que se queda quieto',
    'candado',
    (d) => momento(d, 8, (m) => delete m.pasos),
    /momento 9.*sin que pase nada nuevo/
  ],
  [
    'un video que abre con un letrero',
    'candado',
    (d) => momento(d, 0, (m) => Object.assign(m, { texto: 'Un candado', titulo: undefined, entero: undefined })),
    /el video abre con el objeto, no con un texto/
  ],
  [
    'dos letreros seguidos',
    'corazon',
    (d) => momento(d, 3, (m) => Object.assign(m, { texto: 'Un puño', escala: undefined })),
    /son dos letreros seguidos/
  ],
  [
    'una larga sin capítulos',
    'corazon',
    (d) => conJson(d, 'momentos.json', (x) => (x.momentos = x.momentos.filter((m: Json) => !m.capitulo))),
    /la larga va por capítulos y tiene 0/
  ],
  [
    'pocos tratamientos',
    'candado',
    (d) => conJson(d, 'momentos.json', (x) => (x.momentos = x.momentos.slice(0, 3))),
    /solo hay 3 tratamientos distintos/
  ],
  [
    'un guion sin su pregunta',
    'candado',
    (d) => cambiar(d, 'guion.md', '¿Cómo sabe un candado que es tu llave? No', 'Un candado sabe cuál es tu llave. No'),
    /no pregunta nada/
  ],
  [
    'un guion sin una de sus partes',
    'candado',
    (d) => cambiar(d, 'guion.md', '## Funciona', ''),
    /le falta ## Funciona/
  ],
  [
    'un escenario que no hay',
    'candado',
    (d) => conJson(d, 'momentos.json', (x) => (x.escenario = 'playa')),
    /`escenario` es noche, taller/
  ]
]

for (const [que, cual, rompe, dice] of RECHAZA)
  test(`por dentro: no pasa ${que}`, () => {
    const v = video(cual)
    try {
      rompe(v.dir)
      const r = revisa(v.dir)
      assert.ok(!r.bien, 'pasó')
      assert.match(r.dice, dice)
    } finally {
      v.borrar()
    }
  })

test('por dentro: todos los fallos salen juntos, cada uno con su archivo', () => {
  const v = video('candado')
  try {
    conJson(v.dir, 'hechos.json', (x) => (x.hechos[0].fuente = 'nadie'))
    momento(v.dir, 0, (m) => (m.az = 'mucho'))
    writeFileSync(join(v.dir, 'guion.md'), leer(v.dir, 'guion.md').replace('## Abrir', '## Piezas'))
    const { dice } = revisa(v.dir)
    for (const x of [
      /hechos\.json: hecho «traba»/,
      /momentos\.json: momento 1.*`az` es un número/,
      /guion\.md: .*no es una parte/
    ])
      assert.match(dice, x)
  } finally {
    v.borrar()
  }
})

/** Un proyecto que nació con `nuevo.py`, que es quien pide sus fechas y sus citas. */
const nacido = (dir: string) => guardar(join(dir, 'package.json'), '{"name":"por-dentro","hermit":{"hechos":true}}')

for (const [que, nota, dice] of [
  ['un mes que no está en sus hechos', 'En julio pasó todo', /«jul» \(el mes\) no está en hechos\.json/],
  ['una cita que nadie dijo', 'Dijo: «nunca más»', /la cita «nunca más».* no está en hechos\.json/]
] as const)
  test(`por dentro: ${que} no pasa, y en un proyecto de antes solo se avisa`, () => {
    const v = video('candado')
    try {
      conJson(v.dir, 'momentos.json', (x) => (x.momentos[1].nota = nota))
      const antes = revisa(v.dir)
      assert.ok(antes.bien, antes.dice)
      assert.match(antes.dice, /Aviso: este proyecto es de antes y no para/)
      assert.match(antes.dice, dice)
      nacido(v.dir)
      const ahora = revisa(v.dir)
      assert.ok(!ahora.bien, 'pasó')
      assert.match(ahora.dice, dice)
    } finally {
      v.borrar()
    }
  })

test('por dentro: avisa de lo que repite del video de al lado, y no para', () => {
  const v = video('candado')
  try {
    nacido(v.dir)
    assert.doesNotMatch(revisa(v.dir).dice, /Aviso/)
    cpSync(v.dir, join(v.dir, '..', 'vecino'), { recursive: true })
    const r = revisa(v.dir)
    assert.ok(r.bien, r.dice)
    assert.match(r.dice, /Aviso: aspecto: «vecino» ya lleva aspecto estudio con escenario taller/)
    assert.match(r.dice, /Aviso: orden: /)
    // Una serie conserva el suyo: del aspecto no se dice nada.
    conJson(v.dir, 'momentos.json', (x) => (x.aspecto_fijo = true))
    assert.doesNotMatch(revisa(v.dir).dice, /Aviso: aspecto/)
  } finally {
    v.borrar()
  }
})

test('por dentro: si el usuario pide otra duración, el guion se mide con ella', () => {
  const v = video('corazon')
  try {
    conJson(v.dir, 'momentos.json', (x) => (x.dura = 900))
    const r = revisa(v.dir)
    assert.ok(!r.bien)
    assert.match(r.dice, /la larga dura de 765 a 1035/)
  } finally {
    v.borrar()
  }
})
