import assert from 'node:assert/strict'
import { cpSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { guardar } from './disco.ts'
import { cambiar, conJson, python, revisa, video } from './pruebas-mapas-animados/proyecto.ts'

/*
 * Lo que `hacer.py --revisa` no deja pasar en «Mapas animados» (issue 703): datos sin fuente, cifras y años que no están en
 * los datos, fronteras que no son de su fecha y videos que no cuentan una historia.
 */

test('mapas: los dos videos de prueba pasan la revisión sin avisos', () => {
  for (const cual of ['vuelta', 'roma'] as const) {
    const v = video(cual)
    try {
      const r = revisa(v.dir)
      assert.ok(r.bien, r.dice)
      assert.doesNotMatch(r.dice, /Aviso/, r.dice)
    } finally {
      v.borrar()
    }
  }
})

// Lo que no puede salir: qué se rompe y qué tiene que decir la revisión.
const RECHAZA: [string, 'vuelta' | 'roma', (dir: string) => void, RegExp][] = [
  [
    'una ruta sin fuente',
    'vuelta',
    (d) => conJson(d, 'mapa.json', (x) => delete x.rutas.vuelta.fuente),
    /rutas\.vuelta: sin `fuente`/
  ],
  [
    'un territorio sin fuente',
    'roma',
    (d) => conJson(d, 'mapa.json', (x) => delete x.territorios.roma_t.fuente),
    /territorios\.roma_t.*sin `fuente`/
  ],
  [
    'una etapa de un territorio sin fuente',
    'roma',
    (d) =>
      conJson(d, 'mapa.json', (x) => {
        x.territorios.roma_t = {
          nombre: 'Roma',
          etapas: [
            { ano: -500, de: 'Roman Republic', fuente: 'clio' },
            { ano: -36, de: 'Roman Republic' }
          ]
        }
      }),
    /territorios\.roma_t, etapa 2: sin `fuente`/
  ],
  [
    'un lugar con una fuente que no existe',
    'vuelta',
    (d) => conJson(d, 'mapa.json', (x) => (x.lugares.guam.fuente = 'nadie')),
    /lugares\.guam: la fuente «nadie» no está/
  ],
  [
    'un hecho sin fuente',
    'vuelta',
    (d) => conJson(d, 'mapa.json', (x) => delete x.hechos[0].fuente),
    /hechos, h1: sin `fuente`/
  ],
  [
    'una cifra de la voz que no está en los datos',
    'vuelta',
    (d) => cambiar(d, 'guion.md', 'unos 240 hombres', 'unos 265 hombres'),
    /guion\.md:.*265/
  ],
  [
    'una fecha de la pantalla que no está en los datos',
    'vuelta',
    (d) => cambiar(d, 'momentos.json', 'Abril de 1521', 'Abril de 1531'),
    /momento 7.*1531/
  ],
  [
    'unas fronteras que no hay para ese año',
    'roma',
    (d) => cambiar(d, 'momentos.json', '"desde": -500,', '"desde": -900,'),
    /va de -900 a .* solo hay fronteras de -\d+ a/
  ],
  [
    'un Estado del pasado que no existe, con los que se le parecen',
    'roma',
    (d) => cambiar(d, 'mapa.json', '"Roman Empire"', '"Imperio Roman"'),
    /«Imperio Roman» no está en las fronteras del pasado: ¿.*Roman/
  ],
  [
    'latitud y longitud al revés',
    'vuelta',
    (d) => conJson(d, 'mapa.json', (x) => Object.assign(x.lugares.guam, { lon: 13.45, lat: 144.75 })),
    /lugares\.guam:.*\[longitud, latitud\]/
  ],
  [
    'un recuento que ningún hecho respalda',
    'vuelta',
    (d) =>
      conJson(
        d,
        'momentos.json',
        (x) => (x.momentos.find((m: { recuento?: { de: number } }) => m.recuento).recuento.de = 250)
      ),
    /ningún `hecho` del momento dice 250/
  ],
  [
    'una pieza que no sabe dibujar',
    'vuelta',
    (d) => cambiar(d, 'momentos.json', '"palmera": 6', '"dragon": 6'),
    /no hay pieza «dragon»/
  ],
  [
    'una hora que no existe',
    'roma',
    (d) => cambiar(d, 'momentos.json', '"hora": "tormenta"', '"hora": "mediodia"'),
    /la `hora` es atardecer, tormenta, noche/
  ],
  [
    'una nave que se pierde sin decir cómo',
    'vuelta',
    (d) => conJson(d, 'mapa.json', (x) => delete x.rutas.vuelta.paradas[2].pierde),
    /`pierde` dice cómo se perdió/
  ],
  [
    'más naves de las que venían',
    'vuelta',
    (d) => conJson(d, 'mapa.json', (x) => (x.rutas.vuelta.paradas[2].quedan = 5)),
    /`quedan` es cuántos siguen/
  ],
  [
    'una foto del proyecto sin su licencia',
    'vuelta',
    (d) => conJson(d, 'mapa.json', (x) => (x.imagenes = {})),
    /momento 9.*no dice de quién es/
  ],
  [
    'un video que no empieza con una pregunta',
    'vuelta',
    (d) => cambiar(d, 'guion.md', '¿Quién dio la primera vuelta al mundo?', 'Quién dio la primera vuelta al mundo.'),
    /no pregunta nada/
  ],
  [
    'una lista de fechas',
    'vuelta',
    (d) =>
      cambiar(
        d,
        'guion.md',
        'Sin él,',
        `${'En 1519 salen de Sanlúcar. En 1520 llegan al sur. En 1521 llegan a Guam. '.repeat(4)}Sin él,`
      ),
    /es una lista, no una historia/
  ],
  [
    'las fronteras de hoy como si fueran de Roma',
    'roma',
    (d) => cambiar(d, 'momentos.json', '"titulo": "Roma, encima de Brasil"', '"titulo": "Roma", "fronteras": "hoy"'),
    /parecería que las de hoy son de 117/
  ]
]

for (const [que, cual, rompe, dice] of RECHAZA)
  test(`mapas: la revisión no deja pasar ${que}`, () => {
    const v = video(cual)
    try {
      rompe(v.dir)
      const r = revisa(v.dir)
      assert.ok(!r.bien, 'pasó')
      assert.match(r.dice, dice)
      assert.doesNotMatch(r.dice, /Traceback/)
    } finally {
      v.borrar()
    }
  })

// Lo que se avisa sin parar: el video sale, pero cuenta peor.
const AVISA: [string, 'vuelta' | 'roma', (dir: string) => void, RegExp][] = [
  [
    'un lugar que la voz nombra cuando el mapa enseña otra cosa',
    'roma',
    (d) =>
      conJson(d, 'momentos.json', (x) => {
        const [una, otra] = x.momentos.filter((m: { ruta?: string }) => m.ruta === 'anibal')
        una.hasta = 'alpes'
        Object.assign(otra, { vez: 2, desde: 'alpes' })
      }),
    /la voz dice «Trebia» en el momento 9 .* el mapa lo enseña en el 10: adelanta/
  ],
  [
    'dos tarjetas de texto seguidas',
    'roma',
    (d) =>
      conJson(d, 'momentos.json', (x) => {
        const k = x.momentos.findIndex((m: { ruta?: string }) => m.ruta === 'escipion')
        x.momentos[k] = { palabra: 'rinde', texto: 'Roma lleva la guerra a África' }
        x.momentos[k + 1] = { palabra: '202', texto: 'Aníbal pierde en Zama' }
      }),
    /los momentos 11 y 12 son dos tarjetas de texto seguidas/
  ],
  [
    'más textos de la cuenta',
    'vuelta',
    (d) =>
      conJson(d, 'momentos.json', (x) => {
        x.momentos[4] = { palabra: 'encuentran', texto: 'El paso entre dos océanos' }
        x.momentos[1] = { palabra: x.momentos[1].palabra, texto: 'Buscaban las especias' }
      }),
    /2 momentos de `texto` y caben 1/
  ]
]

for (const [que, cual, rompe, dice] of AVISA)
  test(`mapas: la revisión avisa de ${que}`, () => {
    const v = video(cual)
    try {
      rompe(v.dir)
      const r = revisa(v.dir)
      assert.ok(r.bien, r.dice)
      assert.match(r.dice, /Aviso/)
      assert.match(r.dice, dice)
    } finally {
      v.borrar()
    }
  })

test('mapas: un año de `salta` que no es de su forma no pasa', () => {
  const v = video('roma')
  try {
    conJson(v.dir, 'mapa.json', (x) => (x.territorios.roma_t.salta = [-211]))
    const r = revisa(v.dir)
    assert.ok(!r.bien)
    assert.match(r.dice, /`salta` lleva años en que cambia la forma.*-211/)
  } finally {
    v.borrar()
  }
})

for (const medio of ['barco', 'vapor'])
  test(`mapas: un ${medio} que cruza tierra se avisa`, () => {
    const v = video('vuelta')
    try {
      conJson(v.dir, 'mapa.json', (x) => {
        x.rutas.vuelta.medio = medio
        delete x.rutas.vuelta.paradas[7].por
      })
      const r = revisa(v.dir)
      assert.ok(r.bien, r.dice)
      assert.match(r.dice, /de esperanza a sanlucar el barco cruza tierra/)
      assert.doesNotMatch(r.dice, /sin fechas/)
    } finally {
      v.borrar()
    }
  })

test('mapas: una ruta en barco sin ninguna fecha se avisa: no se sabe si va a vela o es de vapor', () => {
  const v = video('vuelta')
  try {
    conJson(v.dir, 'mapa.json', (x) => {
      for (const p of x.rutas.vuelta.paradas) delete p.fecha
    })
    const avisos = python(
      'import montaje; print(json.dumps(montaje.revisar(Path(sys.argv[1]))[0]["avisos"]))',
      v.dir
    ) as string[]
    assert.ok(
      avisos.some((a) => /sin fechas, el `barco` va a vela.*vapor/.test(a)),
      avisos.join('\n')
    )
  } finally {
    v.borrar()
  }
})

/** Un proyecto que nació con `nuevo.py`, que es quien pide sus fechas y sus citas. */
const nacido = (dir: string) => guardar(join(dir, 'package.json'), '{"name":"mapas-animados","hermit":{"hechos":true}}')

for (const [que, nota, dice] of [
  ['un mes que no está en sus hechos', 'En julio pasó todo', /«jul» \(el mes\) no está en mapa\.json/],
  ['una cita que nadie dijo', 'Dijo: «nunca más»', /la cita «nunca más».* no está en mapa\.json/]
] as const)
  test(`mapas: ${que} no pasa, y en un proyecto de antes solo se avisa`, () => {
    const v = video('vuelta')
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

test('mapas: avisa de lo que repite del video de al lado, y no para', () => {
  const v = video('vuelta')
  try {
    nacido(v.dir)
    assert.doesNotMatch(revisa(v.dir).dice, /Aviso/)
    cpSync(v.dir, join(v.dir, '..', 'vecino'), { recursive: true })
    const r = revisa(v.dir)
    assert.ok(r.bien, r.dice)
    assert.match(r.dice, /Aviso: aspecto: «vecino» ya lleva atlas/)
    assert.match(r.dice, /Aviso: orden: /)
    // Una serie conserva el suyo: del aspecto no se dice nada.
    conJson(v.dir, 'momentos.json', (x) => (x.aspecto_fijo = true))
    assert.doesNotMatch(revisa(v.dir).dice, /Aviso: aspecto/)
  } finally {
    v.borrar()
  }
})

test('mapas: si el usuario pide otra duración, el guion se mide con ella', () => {
  const v = video('roma')
  try {
    conJson(v.dir, 'momentos.json', (x) => (x.dura = 900))
    const r = revisa(v.dir)
    assert.ok(!r.bien)
    assert.match(r.dice, /la larga dura de 765 a 1035/)
  } finally {
    v.borrar()
  }
})

test('mapas: `km` dice cuánto mide el lugar de una tarjeta, y nada más', () => {
  const v = video('roma')
  try {
    for (const km of [0, -3, 'ochenta', true]) {
      conJson(v.dir, 'momentos.json', (d) => {
        const lugar = d.momentos.find((m: { lugar?: string }) => m.lugar)
        delete lugar.escena
        lugar.km = km
      })
      const r = revisa(v.dir)
      assert.ok(!r.bien)
      assert.match(r.dice, /`km` es cuántos kilómetros mide el lugar/)
    }
  } finally {
    v.borrar()
  }
})
