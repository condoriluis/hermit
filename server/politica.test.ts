import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import {
  conCapas,
  esSalida,
  huellaDeCapa,
  leerCaja,
  piezasDeTexto
} from '../skills/video-politica/plantilla/src/edicion.ts'
import { ESPERA } from '../web/src/navegador-de-prueba.ts'
import { rutaPython } from './medios.ts'

/*
 * Los análisis de «Política sin filtro» (issue 711): lo que `--revisa` no deja pasar, los doce tratamientos en los cinco
 * diseños y los dos formatos, lo que el Editor puede cambiar, y que un video de antes se siga haciendo igual. Los dos
 * análisis de `pruebas-politica/` son inventados; no se genera voz ni imágenes ni se descarga nada.
 */

const RAIZ = join(import.meta.dirname, '..')
const SKILL = join(RAIZ, 'skills', 'video-politica')
const PRUEBAS = join(import.meta.dirname, 'pruebas-politica')
const CUADRO = { vertical: [1080, 1920], horizontal: [1920, 1080] } as const
const FORMATOS = ['vertical', 'horizontal'] as const
const INVESTIGACION = 'fuentes/investigacion.md'
const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = process.env.HERMIT_CHROME ?? chromium.executablePath()
const sinNavegador = existsSync(CHROME) ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'

type Formato = keyof typeof CUADRO
type Escena = Record<string, Record<string, unknown>> & { palabra: string; hecho?: unknown }
type Datos = { escenas: Escena[]; aspecto: { diseno: string; color: string } } & Record<string, unknown>
type Capa = {
  id: string
  f0: number
  f1: number
  z: number
  html: string
  style: string
  pieza: string
  editable?: boolean
}
type Edicion = { ancho: number; alto: number; duracion: number; js: string; css: string; clips: Capa[] }

/** Un programa de Python con los módulos del estilo y de la base a mano; lo último que imprime es JSON. */
function python(programa: string, ...args: string[]) {
  const cabeza = [
    'import json, sys',
    'from pathlib import Path',
    `sys.path[:0] = ${JSON.stringify([join(SKILL, 'scripts'), join(SKILL, 'components'), join(RAIZ, 'skills', 'video-base', 'scripts')])}`
  ].join('\n')
  const salida = execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', `${cabeza}\n${programa}`, ...args], {
    encoding: 'utf8',
    maxBuffer: 1 << 28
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
  const d = JSON.parse(leer(dir, 'montaje.json')) as Datos
  f(d)
  writeFileSync(join(dir, 'montaje.json'), JSON.stringify(d))
}
/** Cambia unos campos del tratamiento de la escena `n` (desde 1), como los cuenta la revisión. */
const en =
  (n: number, que: string, campos: Record<string, unknown>) =>
  (dir: string): void =>
    conDatos(dir, (d) => Object.assign(d.escenas[n - 1][que], campos))

/** Uno de los dos análisis en una carpeta, con archivos vacíos en lugar de sus imágenes. */
function analisis(cual: 'corta' | 'larga', cambia?: (dir: string) => void) {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-politica-'))
  const dir = join(casa, 'politica-prueba')
  execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', join(PRUEBAS, 'poner.py'), cual, dir, '--solo-texto'])
  for (const [, ruta] of leer(dir, INVESTIGACION).matchAll(/- Imagen: (\S+)/g)) writeFileSync(join(dir, ruta), '')
  cambia?.(dir)
  return { casa, dir, borrar: () => rmSync(casa, { recursive: true, force: true }) }
}

/** Lo que dice `hacer.py --revisa`, como lo corre el agente. */
function revisa(dir: string) {
  const r = spawnSync(
    rutaPython(),
    ['-I', '-B', '-X', 'utf8', join(SKILL, 'scripts', 'hacer.py'), '--en', dir, '--revisa'],
    { encoding: 'utf8' }
  )
  return { bien: r.status === 0, dice: `${r.stdout}${r.stderr}`.replaceAll('\r\n', '\n') }
}

/* ---------- La revisión ---------- */

test('política: los dos análisis de prueba pasan la revisión', () => {
  for (const cual of ['corta', 'larga'] as const) {
    const h = analisis(cual)
    try {
      const r = revisa(h.dir)
      assert.ok(r.bien, r.dice)
      // La larga lleva elecciones: dice qué comprobar, y no para.
      assert.equal(/Aviso: hay elecciones: .*veda.*encuestas/.test(r.dice), cual === 'larga')
    } finally {
      h.borrar()
    }
  }
})

const PREGUNTA = '¿Qué iría primero: 28 comedores o un estadio?'
const pregunta = (texto: string) => en(8, 'cierre', { pregunta: { palabra: 'Si tu ciudad', texto } })
// Lo que no puede salir: qué se rompe en el análisis y qué tiene que decir la revisión.
const RECHAZA: [string, 'corta' | 'larga', (dir: string) => void, RegExp][] = [
  [
    'una cifra que no está en su hecho',
    'corta',
    en(3, 'cifra', { valor: '3.300' }),
    /escena 3 .*no está en H3.*«3\.300»/
  ],
  [
    'un punto de la gráfica que no está en su hecho',
    'corta',
    en(3, 'cifra', {
      serie: [
        ['2023', 1900],
        ['2025', 2350]
      ]
    }),
    /escena 3 .*«2350» \(de la serie\)/
  ],
  ['un resultado que nadie contó', 'corta', en(1, 'promesa', { logrado: 11 }), /escena 1 .*no está en H1.*«11»/],
  [
    'un documento que no dice eso',
    'corta',
    en(5, 'documento', {
      texto: 'El traslado se aprobó sin estudiar nada',
      marca: 'sin estudiar nada'
    }),
    /escena 5 .*el `texto`, que es una cita/
  ],
  ['una frase subrayada que no está en el documento', 'corta', en(5, 'documento', { marca: 'sin permiso' }), /`marca`/],
  [
    'una página que no es la de la fuente',
    'corta',
    en(5, 'documento', { pagina: 'p. 87' }),
    /escena 5 .*no está en H5.*«87»/
  ],
  [
    'palabras que esa persona no dijo',
    'corta',
    en(6, 'declaracion', { texto: 'Nos dejaron sin cocina' }),
    /escena 6 .*el `texto`, que es una cita/
  ],
  [
    'la respuesta de la otra parte cambiada',
    'corta',
    en(7, 'version', { texto: 'El estadio da más empleo que los comedores' }),
    /escena 7 .*el `texto`, que es una cita/
  ],
  [
    'una cifra con una sola fuente',
    'corta',
    (d) =>
      cambiar(
        d,
        INVESTIGACION,
        '- Fuente: Consejo Escolar, censo, may 2025 — https://consejoescolar.example/censo\n',
        ''
      ),
    /H3 tiene una sola fuente/
  ],
  [
    'un número dicho que no está en ningún hecho',
    'corta',
    (d) => cambiar(d, 'guion.md', 'una escuela de la lista', 'una de las 63 escuelas de la lista'),
    /los subtítulos ponen en pantalla.*«63»/
  ],
  [
    'un análisis sin la otra versión',
    'corta',
    (d) => conDatos(d, (x) => x.escenas.splice(6, 1)),
    /falta la escena `version` en «la otra versión»/
  ],
  [
    'un guion sin la otra versión',
    'corta',
    (d) => cambiar(d, 'guion.md', '## La otra versión\n', ''),
    /en sus seis partes/
  ],
  [
    'un delito que no dictó un tribunal',
    'corta',
    en(2, 'decisiones', { titulo: 'El fraude del estadio' }),
    /escena 2 .*en pantalla: dice «fraude» y su hecho no cita la decisión de un tribunal/
  ],
  [
    'una intención dicha en el guion',
    'corta',
    (d) => cambiar(d, 'guion.md', 'la alcaldía pasó 4,1 millones', 'la alcaldía pasó a propósito 4,1 millones'),
    /escena 2 .*en lo que se dice: dice «a proposito»/
  ],
  [
    'un delito cuando su hecho dice que no hay sentencia',
    'corta',
    (d) => {
      cambiar(
        d,
        INVESTIGACION,
        'En mayo de 2025 cerró el plan.',
        'En mayo de 2025 cerró el plan. No hay sentencia por fraude.'
      )
      en(2, 'decisiones', { titulo: 'El fraude del estadio' })(d)
    },
    /escena 2 .*dice «fraude»/
  ],
  [
    'un cierre que insinúa',
    'corta',
    pregunta('¿Negligencia o beneficio propio?'),
    /la pregunta insinúa \(«negligencia», «beneficio propio»\)/
  ],
  ['un cierre que no pregunta', 'corta', pregunta('28 comedores o un estadio'), /acaba en «\?»/],
  [
    'una portada que acusa',
    'corta',
    (d) => conDatos(d, (x) => Object.assign(x, { portada_titulo: 'Se lo robaron' })),
    /`portada_titulo` dice «robaron»/
  ],
  [
    'una imagen hecha con IA sin su marca',
    'corta',
    (d) =>
      conDatos(d, (x) => {
        const foto = { archivo: 'fuentes/imagenes/comedor.jpg', ilustra: true, titular: '40 comedores prometidos' }
        Object.assign(x.escenas[0], { palabra: 'Prometieron 40', foto })
        delete x.escenas[0].promesa
      }),
    /escena 1 .*se hizo con IA: márcala con `"ilustra": "ia"`/
  ],
  [
    'una imagen hecha con IA como prueba',
    'larga',
    (d) => cambiar(d, INVESTIGACION, 'informe.jpg — Página dibujada para la prueba', 'informe.jpg — Hecha con IA'),
    /escena 13 .*se hizo con IA: no puede ser un documento/
  ],
  ...[true, 'ia'].map((ilustra): (typeof RECHAZA)[number] => [
    `una acusación sobre una imagen genérica (ilustra: ${ilustra})`,
    'larga',
    (d) =>
      conDatos(d, (x) => {
        x.escenas[9].hecho = ['H6', 'H8']
        x.escenas[9].foto = { archivo: x.escenas[9].foto.archivo, ilustra }
      }),
    /escena 10 .*H8 es una acusación y con una imagen genérica/
  ]),
  [
    'una foto de archivo sin fecha ni lugar',
    'larga',
    (d) => conDatos(d, (x) => delete x.escenas[9].foto.lugar),
    /escena 10 .*lleva `fecha` y `lugar`/
  ],
  [
    'una acusación contada como un hecho',
    'larga',
    (d) => cambiar(d, 'guion.md', 'Según la fiscalía, 2 funcionarios', 'Y es que 2 funcionarios'),
    /H8 es una acusación/
  ],
  [
    'dos tratamientos iguales seguidos',
    'larga',
    (d) => conDatos(d, (x) => x.escenas.splice(1, 6)),
    /escena 2 .*`antes_despues` otra vez/
  ],
  [
    'pocos tratamientos',
    'corta',
    (d) =>
      conDatos(d, (x) => {
        x.escenas = x.escenas.filter((e) => 'documento' in e || 'promesa' in e || 'version' in e || 'cierre' in e)
      }),
    /5 tratamientos|cinco|4 tratamientos/
  ],
  [
    'lo mismo en pantalla demasiado tiempo',
    'corta',
    (d) => conDatos(d, (x) => x.escenas.splice(2, 1)),
    /escena 2 .*parte 3: .* s \(estimados\) sin que nada cambie/
  ],
  [
    'un texto que no cabe en su sitio',
    'corta',
    en(2, 'decisiones', {
      pasos: Array.from({ length: 5 }, (_, k) => ({
        fecha: 'Mar 2023',
        que: 'La comisión extraordinaria de presupuestos aprueba el plan',
        quien: `La comisión extraordinaria número ${k}`.slice(0, 34)
      }))
    }),
    /escena 2 .*no cabe «.*»/
  ],
  [
    'un análisis sin su aspecto',
    'corta',
    (d) => {
      writeFileSync(join(d, 'package.json'), JSON.stringify({ name: 'politica', hermit: { hechos: 1 } }))
      python('import hechos\nhechos.preparar(Path(sys.argv[1]))\nprint("[]")', d)
      conDatos(d, (x) => delete (x as Partial<Datos>).aspecto)
    },
    /falta `aspecto`/
  ],
  [
    'una acusación sin decir en qué va',
    'larga',
    (d) => cambiar(d, INVESTIGACION, '- Causa: en investigación, 22 ene 2025\n', ''),
    /H8 es una acusación: di en qué va, con la fecha/
  ],
  [
    'el estado de una causa sin su fecha',
    'larga',
    (d) => cambiar(d, INVESTIGACION, 'en investigación, 22 ene 2025', 'en juicio'),
    /H8: `Causa: en juicio` va con la fecha de lo último que se sabe/
  ],
  [
    'una causa que ya se archivó contada como si siguiera',
    'larga',
    (d) => cambiar(d, INVESTIGACION, 'Causa: en investigación', 'Causa: archivada'),
    /escena 14 .*la causa de H8 acabó en archivada: dilo/
  ],
  [
    'una respuesta que es una frase sola',
    'corta',
    (d) => conDatos(d, (x) => delete x.escenas[6].version.cifra),
    /la otra versión se cuenta con lo que la respalda/
  ],
  [
    'una otra versión de pasada',
    'corta',
    (d) =>
      writeFileSync(
        join(d, 'guion.md'),
        leer(d, 'guion.md').replace(/(## La otra versión\n)[\s\S]*?(\n## Cierre)/, '$1\nY la alcaldía respondió.\n$2')
      ),
    /«la otra versión» se lleva 4 de las \d+ palabras/
  ],
  [
    'dinero de años distintos sin decir si se descontó la inflación',
    'larga',
    (d) =>
      conDatos(d, (x) => {
        for (const e of x.escenas) for (const v of Object.values(e) as Record<string, unknown>[]) delete v?.precios
      }),
    /escena 1 .*pon `precios`[\s\S]*escena 5 .*pon `precios`[\s\S]*escena 7 .*pon `precios`/
  ],
  [
    'un porcentaje que no dice de qué',
    'corta',
    en(3, 'cifra', { valor: '30 %' }),
    /escena 3 .*un porcentaje dice de qué/
  ],
  [
    'dos pantallas seguidas de solo texto',
    'larga',
    (d) => conDatos(d, (x) => delete x.escenas[14].version.cifra),
    /escena 15 .*dos pantallas seguidas de solo texto/
  ],
  [
    'una pregunta sin contestar que no dice cuándo se hizo',
    'larga',
    (d) => conDatos(d, (x) => delete x.escenas[16].version.intentos),
    /escena 17 .*van los `intentos`/
  ],
  [
    'un nombre de verdad puesto en un sitio que ningún hecho dice',
    'larga',
    (d) =>
      conDatos(d, (x) => {
        x.escenas[3].mapa = { titulo: 'El canal', lugares: [{ nombre: 'Santa Olaya', lon: -6.29, lat: 36.53 }] }
      }),
    /escena 4 .*ningún hecho suyo dice dónde está «Santa Olaya»/
  ],
  [
    'un lugar inventado con las coordenadas de otro',
    'larga',
    (d) => conDatos(d, (x) => Object.assign((x.escenas[3].mapa.lugares as object[])[0], { lon: -6.29, lat: 36.53 })),
    /escena 4 .*«Santa Olaya» lleva `x` e `y`/
  ],
  [
    'una meta que no está en su hecho',
    'corta',
    en(3, 'cifra', { meta: { valor: 9500, que: 'decía el plan' } }),
    /escena 3 .*9500/
  ],
  [
    'una foto comparada con una cifra',
    'larga',
    (d) =>
      conDatos(d, (x) => (x.escenas[0].antes_despues.antes = { rotulo: 'Antes', foto: 'fuentes/imagenes/canal.jpg' })),
    /escena 1 .*los dos lados llevan lo mismo/
  ],
  [
    'uno largo sin capítulos',
    'larga',
    (d) =>
      conDatos(d, (x) => {
        x.escenas = x.escenas.filter((e) => !('capitulo' in e))
      }),
    /el análisis largo va en capítulos/
  ]
]
for (const [que, cual, rompe, dice] of RECHAZA)
  test(`política: la revisión no deja pasar ${que}`, () => {
    const h = analisis(cual, rompe)
    try {
      const r = revisa(h.dir)
      assert.ok(!r.bien, 'pasó')
      assert.match(r.dice, dice)
      assert.doesNotMatch(r.dice, /Traceback/)
    } finally {
      h.borrar()
    }
  })

test('política: lo que decidió un tribunal sí se dice, y las palabras de una ley o una estadística no acusan', () => {
  const deja = [
    (d: string) => {
      cambiar(
        d,
        INVESTIGACION,
        'En mayo de 2025 cerró el plan.',
        'En mayo de 2025 cerró el plan. La sentencia de 2025 lo declaró fraude.'
      )
      en(2, 'decisiones', { titulo: 'El fraude, con su sentencia' })(d)
    },
    en(2, 'decisiones', { titulo: 'La ley contra el fraude' }),
    en(2, 'decisiones', { titulo: 'Los delitos bajaron' }),
    pregunta(PREGUNTA)
  ]
  for (const [k, cambia] of deja.entries()) {
    const h = analisis('corta', cambia)
    try {
      const r = revisa(h.dir)
      assert.ok(r.bien, `${k}: ${r.dice}`)
    } finally {
      h.borrar()
    }
  }
})

test('política: citar, negar o atribuir un delito no es acusar, en español y en inglés; insinuarlo sí', () => {
  const [pasan, paran] = python(
    `import revisar
from hechos import leer_hechos
def dice(texto, hecho):
    hs, _ = leer_hechos("## H1 · x\\n" + hecho)
    e = {"palabra": "x", "hecho": "H1", "foto": {"titular": texto}}
    return revisar._justo([e], [0], texto, hs)
casos = json.loads(sys.argv[1])
print(json.dumps([[c for c in casos[k] if bool(dice(*c)) == mal] for k, mal in (("pasan", True), ("paran", False))]))`,
    JSON.stringify({
      pasan: [
        ['El ministro no fue acusado de fraude', '- Dato: x'],
        ['No hay pruebas de un soborno', '- Dato: x'],
        ['The minister was not charged with fraud', '- Dato: x'],
        ['There is no evidence of bribery', '- Dato: x'],
        ['La diputada dijo: «esto es corrupción»', '- Cita: Esto es corrupción'],
        ['The senator said: “this is corruption”', '- Cita: This is corruption'],
        ['La fiscalía lo acusa de fraude', '- Dato: x\n- Estado: acusación'],
        ['Prosecutors allege bribery', '- Dato: x\n- Estado: acusación'],
        ['He was convicted of fraud', '- Dato: He was convicted of fraud in 2024'],
        ['The law against corruption', '- Dato: x']
      ],
      paran: [
        ['El ministro cometió un fraude', '- Dato: x'],
        ['No solo fue acusado: robaron 3 millones', '- Dato: x'],
        ['No hay papeles. Fue un fraude', '- Dato: x'],
        ['No fue acusado, pero mintió', '- Dato: x'],
        ['The minister lied on purpose', '- Dato: x'],
        ['It was not only a bribe', '- Dato: x'],
        ['He took a bribe', '- Dato: He was acquitted in 2024']
      ]
    })
  ) as unknown[][]
  assert.deepEqual(pasan, [])
  assert.deepEqual(paran, [])
  const h = analisis('corta', pregunta('¿No fue un fraude?'))
  try {
    assert.match(revisa(h.dir).dice, /la pregunta insinúa \(«fraude»\)/)
  } finally {
    h.borrar()
  }
})

test('política: a un video de antes con `aspecto` puesto a mano se le dice qué le falta, de una vez', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-politica-'))
  try {
    writeFileSync(join(casa, 'a.jpg'), 'x')
    writeFileSync(join(casa, 'guion.md'), 'El puente costó 40 millones.')
    writeFileSync(
      join(casa, 'montaje.json'),
      JSON.stringify({
        aspecto: ASPECTOS[0],
        escenas: [{ palabra: 'El puente', imagen: 'a.jpg', titular: 'El puente' }]
      })
    )
    const r = revisa(casa)
    assert.ok(!r.bien)
    assert.match(r.dice, /son de un video de los de antes.*quita `aspecto` de montaje\.json\. Para pasarlo a análisis/)
    assert.equal(r.dice.trim().split('\n').length, 2, r.dice)
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('política: el aspecto de un análisis de al lado se avisa y no para, y con `aspecto_fijo` ni se avisa', () => {
  for (const fijo of [false, true]) {
    const h = analisis('corta', (d) => {
      mkdirSync(join(dirname(d), 'politica-otra'))
      writeFileSync(join(dirname(d), 'politica-otra', 'montaje.json'), leer(d, 'montaje.json'))
      if (fijo) conDatos(d, (x) => Object.assign(x, { aspecto_fijo: true }))
    })
    try {
      const r = revisa(h.dir)
      assert.ok(r.bien, r.dice)
      assert.equal(/Aviso: aspecto: «politica-otra» ya lleva .*gaceta.*imprenta.*libres: /.test(r.dice), !fijo, r.dice)
      assert.match(r.dice, /Aviso: orden/)
    } finally {
      h.borrar()
    }
  }
})

test('política: si el guion habla de elecciones y no se dijo nada, pregunta por ellas', () => {
  const h = analisis('larga', (d) => conDatos(d, (x) => delete x.elecciones))
  try {
    assert.match(revisa(h.dir).dice, /Aviso: el guion habla de elecciones: .*`"elecciones": true`/)
  } finally {
    h.borrar()
  }
})

test('política: con la voz de verdad se vuelve a medir el ritmo, y dice qué escena o qué parte es', () => {
  const h = analisis('larga')
  try {
    const [bien, lenta] = python(
      `
import analizar, revisar
dir = Path(sys.argv[1])
leido, _ = revisar.revisar(dir)
seg = json.loads((dir / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
def de(estira):
    s = [{**x, "start": x["start"] * estira, "end": x["end"] * estira} for x in seg]
    total = s[-1]["end"] + 0.9
    return revisar.ritmo_de_la_voz(analizar.con_tiempos(leido["escenas"], s, total), leido, total)
print(json.dumps([de(1), de(1.45)]))`,
      h.dir
    )
    assert.deepEqual(bien, [])
    assert.match(lenta.join('\n'), /escena 13 \(«El Tribunal de»\): 1\d\.\d s de voz sin que nada cambie/)
    assert.match(lenta.join('\n'), /la voz dura 2\d\d s/)
  } finally {
    h.borrar()
  }
})

/* ---------- Los videos de antes ---------- */

test('política: un video de antes no pide hechos ni aspecto, y sus escenas siguen siendo las suyas', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-politica-'))
  try {
    mkdirSync(join(casa, 'fuentes'))
    writeFileSync(join(casa, 'fuentes', 'caso.md'), 'El fraude: 40 millones.')
    writeFileSync(join(casa, 'package.json'), JSON.stringify({ name: 'video-politica' }))
    writeFileSync(join(casa, 'a.jpg'), 'x')
    writeFileSync(join(casa, 'guion.md'), 'El fraude costó 40 millones. ¿Negligencia o beneficio propio?')
    writeFileSync(
      join(casa, 'montaje.json'),
      JSON.stringify({
        formato: 'vertical',
        escenas: [{ palabra: 'El fraude', imagen: 'a.jpg', titular: 'Un fraude' }]
      })
    )
    const r = revisa(casa)
    assert.deepEqual(r, { bien: true, dice: '✓ montaje.json bien: ya puedes lanzar hacer.py de fondo\n' })
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('política: «Renderizar» dibuja por partes un análisis, y uno de antes de una vez y con sus cuadros', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-politica-'))
  try {
    writeFileSync(join(casa, 'montaje.json'), '{"escenas": []}')
    const programa = `
import os, remate, runpy, contextlib, io
dir, van = Path(sys.argv[1]), []
remate.rematar = lambda raiz, comp, prefijo, cuadros=None, por_partes=False: van.append([comp, prefijo, cuadros.parent.parent.name, por_partes])
os.chdir(dir)
final = str(Path(sys.argv[2]) / "scripts" / "final.py")
runpy.run_path(final, run_name="__main__")
(dir / "montaje.json").write_text('{"aspecto": {}, "escenas": []}', encoding="utf-8")
runpy.run_path(final, run_name="__main__")
print(json.dumps(van))`
    assert.deepEqual(python(programa, casa, SKILL), [
      ['Politica', 'politica-', 'video-politica', false],
      ['Politica', 'politica-', 'video-base', true]
    ])
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})

test('política: un proyecto nuevo nace pidiendo sus hechos, con las letras de todos los diseños', () => {
  const r = python(`
import ast, aspecto, inspect, nuevo, tempfile
with tempfile.TemporaryDirectory() as d:
    nuevo.piezas(Path(d))
    casa = Path(d) / "public" / "assets" / "politica"
    hay = sorted(p.relative_to(casa).as_posix() for p in casa.rglob("*") if p.is_file())
llama = [ast.unparse(n.func) for n in ast.walk(ast.parse(inspect.getsource(nuevo))) if isinstance(n, ast.Call)]
print(json.dumps([hay, sorted(f"fonts/{v[0]}" for v in aspecto.FUENTES.values()), "hechos.preparar" in llama]))`)
  assert.deepEqual(r[0], ['analisis.css', ...r[1]].sort())
  assert.ok(r[2], 'nuevo.py no llama a hechos.preparar')
})

/* ---------- El dibujo ---------- */

const ARMAR = `
import analisis, analizar, aspecto, revisar
from subtitulos import palabras_tiempo
dir = Path(sys.argv[1])
seg = json.loads((dir / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
total = seg[-1]["end"] + 0.9
`
type Armada = { doc: Edicion; tratamientos: string[]; t: [number, number][] }
/** El análisis de `dir` armado como lo arma `hacer.py`, con el aspecto que se pida. */
function armada(dir: string, formato: Formato, aspecto: { diseno: string; color: string }): Armada {
  const r = python(
    `${ARMAR}
import nuevo
nuevo.piezas(dir)
(dir / "src").mkdir(exist_ok=True)
leido, errores = revisar.revisar(dir, sys.argv[2])
errores += analisis.no_caben(leido)
assert not errores, errores
leido["datos"]["aspecto"] = json.loads(sys.argv[3])
et = analizar.con_tiempos(leido["escenas"], seg, total)
fx = [{"src": f"sonido/{n}.wav", "desde": round(t * 30), "hasta": round(t * 30) + 10, "volumen": g} for t, n, g in analisis.cues_de(et, leido)]
analisis.armar(et, [[dir / x["foto"] for x in revisar.archivos_de(e)] for e in et], dir, leido, total,
               analisis.lineas_de(palabras_tiempo(seg, 0.0), sys.argv[2], leido["datos"]["aspecto"]), {"voz": {"src": "sonido/voz.wav", "desde": 0, "hasta": 9, "volumen": 1}, "sfx": fx})
print(json.dumps({"tratamientos": [revisar.tratamiento_de(e) for e in et], "t": [[e["t0"], e["t1"]] for e in et]}))`,
    dir,
    formato,
    JSON.stringify(aspecto)
  )
  return { ...r, doc: JSON.parse(leer(dir, 'src/edicion.json')) }
}

const ASPECTOS = [
  { diseno: 'gaceta', color: 'imprenta' },
  { diseno: 'presupuesto', color: 'pizarra' },
  { diseno: 'pleno', color: 'ladrillo' },
  { diseno: 'auditoria', color: 'cielo' },
  { diseno: 'barrio', color: 'salvia' }
]
const suyasDe = (doc: Edicion, k: number) => doc.clips.filter((c) => c.z >= 10 + k * 20 && c.z < 30 + k * 20)
const sitio = (estilo: string) => {
  const n = (k: string) => Number(new RegExp(`(?:^|;)${k}:(-?[\\d.]+)px`).exec(estilo)?.[1])
  return { x: n('left'), y: n('top'), w: n('width'), h: n('height') }
}

for (const formato of FORMATOS)
  test(`política: los doce tratamientos se componen en ${formato}, cada texto editable, con su caja y donde la red no lo tapa`, () => {
    const h = analisis('larga')
    try {
      const [ancho, alto] = CUADRO[formato]
      const { doc, tratamientos, t } = armada(h.dir, formato, ASPECTOS[1])
      assert.deepEqual([doc.ancho, doc.alto], [ancho, alto])
      assert.equal(new Set(tratamientos).size, 12)
      for (const [k, que] of tratamientos.entries()) {
        const suyas = suyasDe(doc, k)
        const donde = `${que} (escena ${k + 1})`
        assert.ok(Math.abs(Math.min(...suyas.map((c) => c.f0)) - t[k][0] * 30) <= 0.51, donde)
        const letras = suyas.filter((c) => c.pieza === 'texto' || c.pieza === 'tarjeta')
        assert.ok(letras.length, `${donde}: sin letras`)
        // Con la prueba de la que sale: su sello y su fuente.
        const sello = suyas.find((c) => /po-franja|po-estampa/.test(c.html))
        assert.equal(!!sello, !['capitulo', 'cierre'].includes(que), donde)
        // Todo pasa en una mesa, y la carta de la otra versión no se abre antes de oírse.
        assert.ok(
          suyas.some((c) => c.html.includes('po-cam') && c.html.includes('<svg')),
          `${donde}: sin mesa`
        )
        const pliego = suyas.map((c) => /po-pliego" id="([^"]+)"/.exec(c.html)?.[1]).find(Boolean)
        assert.equal(!!pliego, que === 'version', donde)
        if (pliego) assert.match(doc.js, new RegExp(`"#${pliego}",{scaleY:0`))
        for (const c of letras) {
          assert.ok(c.editable, `${donde}: ${c.id} no se puede editar`)
          // Lo que está en la mesa se mide con su letra, más abajo.
          if (c.html.includes('po-cam')) continue
          const s = sitio(c.style)
          assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= ancho && s.y + s.h <= alto, `${donde}: ${c.id} se sale`)
          // Abajo van el subtítulo y, en vertical, los botones de la red.
          assert.ok(
            s.y + s.h <= (formato === 'vertical' ? alto - 560 : alto - 150),
            `${donde}: ${c.id} pisa el subtítulo`
          )
        }
      }
      for (const c of doc.clips) {
        // El número de un punto del mapa o de un hecho del cierre lo pone el director: su texto va al lado, y se edita.
        if (c.pieza === 'adorno')
          assert.match(c.html.replace(/<[^>]+>/g, ''), /^(\d*|\?)$/, `${c.id}: un adorno con texto`)
        for (const [, v] of c.html.matchAll(/data-caja="([^"]*)"/g)) {
          const caja = leerCaja(v)
          assert.ok(caja && caja.ancho > 0 && caja.ancho <= ancho, `${c.id}: ${v}`)
        }
      }
      const dicen = doc.clips.map((c) => piezasDeTexto(c.html).join(' '))
      assert.ok(
        dicen.some((x) => /Acusación 8/i.test(x) && /Investigada, (22 )?ene 2025/.test(x)),
        'la acusación no dice en qué va'
      )
      assert.equal(dicen.join(' ').split('Sin descontar la inflación').length, 4)
      // La franja no repite lo que ya dice el documento: solo su número.
      assert.ok(dicen.includes('PRUEBA 7'), dicen.filter((x) => /PRUEBA/.test(x)).join(' | '))
      assert.ok(
        dicen.some((x) => /No contestó/i.test(x)),
        'quien no contestó'
      )
    } finally {
      h.borrar()
    }
  })

test('política: un mapa de verdad pasa si un hecho de la escena da sus coordenadas, y nada de lo que se ve espera vacío', () => {
  const h = analisis('larga', (d) => {
    conDatos(d, (x) => {
      x.escenas[3].mapa = { titulo: 'El canal', lugares: [{ nombre: 'Santa Olaya', lon: -6.29, lat: 36.53 }] }
    })
    cambiar(
      d,
      INVESTIGACION,
      '- Dato: Santa Olaya',
      '- Dato: Santa Olaya está en 36,53 N, 6,29 O.\n- Dato: Santa Olaya'
    )
  })
  try {
    const { bien, dice } = revisa(h.dir)
    assert.ok(bien, dice)
    const { doc, tratamientos } = armada(h.dir, 'vertical', ASPECTOS[2])
    // Cada decisión llega, se firma y se sella; y lo que se levanta con ella, después.
    const k = tratamientos.indexOf('decisiones')
    const html = suyasDe(doc, k)
      .map((c) => c.html)
      .join('')
    for (const [, id] of html.matchAll(/<g id="([^"]+)"><circle/g)) assert.ok(doc.js.includes(`"#${id}"`), id)
    assert.equal((html.match(/pathLength="1"/g) ?? []).length, 4)
    assert.doesNotMatch(doc.clips.map((c) => c.html.replace(/<[^>]+>/g, ' ')).join(' '), /(^|\s)\?(\s|$)/)
  } finally {
    h.borrar()
  }
})

test('política: cada diseño se compone a su manera, y cada formato para sí', () => {
  const h = analisis('corta')
  try {
    const [vistos, lugares] = [new Set<string>(), new Set<string>()]
    for (const a of ASPECTOS) {
      const [v, x] = FORMATOS.map((f) => armada(h.dir, f, a).doc)
      const sitios = (d: Edicion) =>
        d.clips.filter((c) => c.pieza === 'tarjeta' && !c.html.includes('po-cam')).map((c) => c.style)
      assert.equal(sitios(v).filter((s) => sitios(x).includes(s)).length, 0, a.diseno)
      // Cómo pasa de una escena a otra y con qué letra: ninguno repite la de otro.
      vistos.add(`${/--po-titulo:"([^"]+)"/.exec(v.css)?.[1]}`)
      lugares.add(v.clips.find((c) => c.html.includes('po-cam'))?.html.replace(/>[^<]*<|#[0-9a-f]{6}/g, '') ?? '')
    }
    assert.equal(vistos.size, ASPECTOS.length)
    // Y ninguno comparte lugar con otro.
    assert.equal(lugares.size, ASPECTOS.length)
  } finally {
    h.borrar()
  }
})

test('política: una foto que solo ilustra o hecha con IA lleva su titular, sin letrero ni número de prueba; sin titular, ninguna letra', () => {
  for (const formato of FORMATOS)
    for (const [ilustra, titular] of [
      [true, 'El canal, hoy'],
      ['ia', 'El canal, hoy'],
      ['ia', undefined]
    ]) {
      const h = analisis('larga', en(10, 'foto', { ilustra, fecha: undefined, lugar: undefined, titular }))
      try {
        const { doc, tratamientos } = armada(h.dir, formato, ASPECTOS[0])
        assert.equal(tratamientos[9], 'foto')
        assert.doesNotMatch(JSON.stringify(doc), /ilustrativ|illustrative|hecha con IA|AI-generated/i)
        const suyas = suyasDe(doc, 9)
        assert.ok(!suyas.some((c) => /po-franja|po-cuenta/.test(c.html)))
        const letras = suyas.filter((c) => c.html.includes('po-columna'))
        assert.deepEqual(
          letras.map((c) => piezasDeTexto(c.html)),
          titular ? [[titular]] : []
        )
        // Su hecho se numera donde sale con su prueba, y a los números no les falta ninguno.
        const nums = doc.clips.flatMap((c) =>
          piezasDeTexto(c.html).flatMap((x) =>
            /^(PRUEBA|ACUSACI)/i.test(x) ? (x.match(/\d+/g) ?? []).map(Number) : []
          )
        )
        assert.deepEqual(
          [...new Set(nums)].sort((a, b) => a - b),
          Array.from({ length: Math.max(...nums) }, (_, k) => k + 1)
        )
      } finally {
        h.borrar()
      }
    }
})

test('política: en cada color se lee la letra sobre su fondo', () => {
  const colores = python('import aspecto\nprint(json.dumps(aspecto.COLORES))') as Record<string, Record<string, string>>
  const luz = (c: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = Number.parseInt(c.slice(i, i + 2), 16) / 255
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contraste = (a: string, b: string) => {
    const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m)
    return (x + 0.05) / (y + 0.05)
  }
  assert.ok(Object.keys(colores).length >= 6)
  for (const [n, c] of Object.entries(colores)) {
    assert.ok(contraste(c.letra, c.fondo) >= 7, `${n}: letra`)
    assert.ok(contraste(c.tinta, c.papel) >= 7, `${n}: tinta`)
    assert.ok(contraste(c.acento, c.fondo) >= 4.5, `${n}: acento`)
    assert.ok(contraste(c.sobre, c.acento) >= 4.5, `${n}: sobre el acento`)
    assert.ok(contraste(c['reves-acento'], c.reves) >= 4.5, `${n}: la otra versión`)
  }
})

/**
 * Los textos más largos que la revisión deja pasar, medidos en Chromium con su letra: ninguno se sale de su caja ni del
 * cuadro, ni pisa a otro, y ninguno baja de 40 px.
 */
test('política: con los textos más largos que deja la revisión, nada se sale ni se pisa en ningún diseño', {
  skip: sinNavegador
}, async () => {
  const h = analisis('larga')
  const navegador = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  try {
    python(
      `${ARMAR}
import nuevo
nuevo.piezas(dir)
css = (dir / "public" / "assets" / "politica" / "analisis.css").read_text(encoding="utf-8")
RELLENO = ("de la comisión extraordinaria de presupuestos y obras del ministerio que aprobó el gobierno anterior con los votos de la mayoría "
           "y sin publicar su informe económico en el plazo que pide la ley de contratos").split()
def largo(texto, tope):
    n, ps = 0, texto.split()
    while len(" ".join(ps + [RELLENO[n % len(RELLENO)]])) <= tope:
        ps.append(RELLENO[n % len(RELLENO)]); n += 1
    return " ".join(ps)
def llenar(d, regla):
    for k, (tipo, tope, _) in regla.items():
        if k in ("fecha", "pagina", "valor", "unidad", "palabra") or k not in d: continue
        if tipo == "t": d[k] = largo(d[k].rstrip("?"), tope - 1) + ("?" if d[k].endswith("?") else "")
        elif tipo == "obj": llenar(d[k], tope)
        elif tipo == "lista": [llenar(x, tope) for x in d[k]]
def recorta(d, mal):
    """Quita una palabra a cada texto que no cabe."""
    for k, v in (d.items() if isinstance(d, dict) else enumerate(d)):
        if isinstance(v, (dict, list)): recorta(v, mal)
        elif isinstance(v, str) and k != "palabra" and any(v.startswith(m) or m.startswith(v) or (len(m) > 9 and m in v) for m in mal) and len(v.split()) > 2:
            fin = "?" if v.endswith("?") else ""
            d[k] = " ".join(v.rstrip("?").split()[:-max(1, len(v.split()) // 7)]) + fin
import copy, re
n = 0
for formato in ("vertical", "horizontal"):
    base, _ = revisar.revisar(dir, formato)
    for diseno, color in json.loads(sys.argv[2]):
        leido = copy.deepcopy(base)
        leido["datos"]["aspecto"] = {"diseno": diseno, "color": color}
        for e in leido["escenas"]:
            t = revisar.tratamiento_de(e)
            if t == "version":
                e[t]["datos"] = {"texto": "Los datos"}
                if e[t].get("texto"): e[t]["cifra"] = {"valor": "22 %", "que": "del costo"}
            if t in ("cifra", "antes_despues"): e[t].update(precios=2025, de="del presupuesto")
            llenar(e[t], revisar.TRATAMIENTOS[t])
            if t == "documento": e[t]["marca"] = " ".join(e[t]["texto"].split()[2:9])
        for _ in range(60):
            dichos = analisis.no_caben(leido)
            mal = [re.search("«([^»]*)[^«]*» en este formato", m)[1].lstrip("«").removeprefix("Porcentaje ") for m in dichos if "en este formato" in m]
            if not mal: break
            for e in leido["escenas"]:
                t = revisar.tratamiento_de(e); recorta(e[t], mal)
                if t == "documento" and e[t]["marca"] not in e[t]["texto"]: e[t]["marca"] = " ".join(e[t]["texto"].split()[2:9])
        assert not dichos, (formato, diseno, analisis.no_caben(leido))
        et = [{**e, "t0": 6.0 * k, "t1": 6.0 * (k + 1), "golpes": [None] * len(revisar.trozos(e))} for k, e in enumerate(leido["escenas"])]
        c, _ = analisis.componer(leido, et, [["x.jpg"] * len(revisar.archivos_de(e)) for e in et], 6.0 * len(et), [])
        capas = "".join(f'<div class="capa" data-escena="{(x["z"] - 10) // 20}" data-pieza="{x["pieza"]}" style="position:absolute;{x["style"]}">{x["html"]}</div>' for x in c.els)
        (dir / "public" / "assets" / "politica" / f"{formato}-{diseno}.html").write_text(
            f"<!doctype html><meta charset=utf-8><style>{css}{chr(10).join(c.css)}</style><body style='margin:0;position:relative;width:{c.ancho}px;height:{c.alto}px'>{capas}", encoding="utf-8")
        n += 1
print(json.dumps(n))`,
      h.dir,
      JSON.stringify(ASPECTOS.map((a) => [a.diseno, a.color]))
    )
    const page = await navegador.newPage({ viewport: { width: 1920, height: 1920 } })
    page.setDefaultTimeout(ESPERA)
    // tsx le pone nombre a cada función con un ayudante suyo, que en la página no existe.
    await page.addInitScript('globalThis.__name = (f) => f')
    const todos: string[] = []
    for (const formato of FORMATOS)
      for (const { diseno } of ASPECTOS) {
        await page.goto(pathToFileURL(join(h.dir, 'public', 'assets', 'politica', `${formato}-${diseno}.html`)).href)
        const { malos, cuantos, sinLetra } = await page.evaluate(
          async ([ancho, alto]) => {
            await document.fonts.ready
            await Promise.all([...document.fonts].map((f) => f.load().catch(() => null)))
            const malos: string[] = []
            const cajas = [...document.querySelectorAll<HTMLElement>('[data-caja]')].map((el) => {
              const r = document.createRange()
              r.selectNodeContents(el)
              const de = el.closest<HTMLElement>('.capa')
              return {
                el,
                de,
                escena: de?.dataset.escena,
                t: r.getBoundingClientRect(),
                b: el.getBoundingClientRect(),
                c: de?.getBoundingClientRect()
              }
            })
            const nombre = (x: (typeof cajas)[number]) =>
              `escena ${Number(x.escena) + 1}, ${x.el.className}: «${x.el.textContent?.slice(0, 50)}»`
            for (const x of cajas) {
              if (Number.parseFloat(getComputedStyle(x.el).fontSize) < 40) malos.push(`${nombre(x)}: letra chica`)
              if (x.t.width > x.b.width + 2) malos.push(`${nombre(x)}: ${x.t.width} px en ${x.b.width}`)
              if (x.b.left < -1 || x.b.top < -1 || x.b.right > ancho + 1 || x.b.bottom > alto + 1)
                malos.push(`${nombre(x)}: fuera del cuadro`)
              // Lo de la mesa, por encima del subtítulo.
              if (x.el.closest('.po-cam') && x.t.bottom > (ancho < alto ? alto - 560 : alto - 130))
                malos.push(`${nombre(x)}: pisa el subtítulo (${Math.round(x.t.bottom)})`)
              if (x.c && x.de?.dataset.pieza === 'tarjeta' && (x.b.bottom > x.c.bottom + 14 || x.b.top < x.c.top - 14))
                malos.push(
                  `${nombre(x)}: se sale de su sitio (${Math.round(x.b.top)}–${Math.round(x.b.bottom)} en ${Math.round(x.c.top)}–${Math.round(x.c.bottom)})`
                )
            }
            for (const [i, x] of cajas.entries())
              for (const y of cajas.slice(i + 1)) {
                if (x.escena !== y.escena || x.el.contains(y.el) || y.el.contains(x.el)) continue
                // Lo que llega encima de lo de antes, y lo que ya se fue de la mesa cuando llega lo otro.
                const encima = '.po-tira, .po-nota, .po-en-foto, .po-sobre'
                if (x.de !== y.de && (x.el.closest(encima) || y.el.closest(encima))) continue
                if (x.el.closest('.po-se-va') || y.el.closest('.po-se-va')) continue
                const w = Math.min(x.b.right, y.b.right) - Math.max(x.b.left, y.b.left)
                const a = Math.min(x.b.bottom, y.b.bottom) - Math.max(x.b.top, y.b.top)
                if (w > 4 && a > 10) malos.push(`${nombre(x)} pisa ${nombre(y)} (${Math.round(w)}×${Math.round(a)})`)
              }
            // La letra se lee sobre su tarjeta: los colores se pintan en un punto, porque un `color-mix` no viene en rgb.
            const lienzo = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
            const luz = (color: string) => {
              if (!lienzo) return 0
              lienzo.clearRect(0, 0, 1, 1)
              lienzo.fillStyle = color
              lienzo.fillRect(0, 0, 1, 1)
              const [r, g, b] = [...lienzo.getImageData(0, 0, 1, 1).data].map((v) =>
                v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4
              )
              return 0.2126 * r + 0.7152 * g + 0.0722 * b
            }
            const transparente = (color: string) => /^(transparent|rgba\(0, 0, 0, 0\))$/.test(color)
            const fondos = [...document.querySelectorAll<HTMLElement>('.po-papel, .po-placa, .po-nota, .po-tira')]
              .map((el) => ({
                el,
                r: el.getBoundingClientRect(),
                de: el.closest<HTMLElement>('.capa'),
                color: getComputedStyle(el).backgroundColor
              }))
              .filter((f) => !transparente(f.color) && !f.el.querySelector('img'))
            for (const x of cajas) {
              if (x.el.closest('.po-franja, .po-chapa')) continue
              const [cx, cy] = [(x.t.left + x.t.right) / 2, (x.t.top + x.t.bottom) / 2]
              const debajo = fondos
                .filter(
                  (f) =>
                    f.de?.dataset.escena === x.escena &&
                    f.r.left <= cx &&
                    f.r.right >= cx &&
                    f.r.top <= cy &&
                    f.r.bottom >= cy
                )
                .at(-1)
              if (!debajo) continue
              const [a, b] = [luz(getComputedStyle(x.el).color), luz(debajo.color)].sort((m, n) => n - m)
              if ((a + 0.05) / (b + 0.05) < 3) malos.push(`${nombre(x)}: no se lee sobre ${debajo.el.className}`)
            }
            const sinLetra = [...document.fonts].filter((f) => f.status !== 'loaded').map((f) => f.family)
            return { malos, cuantos: cajas.length, sinLetra }
          },
          CUADRO[formato] as unknown as [number, number]
        )
        assert.deepEqual(sinLetra, [], `${diseno}: letras que no cargan`)
        assert.ok(cuantos > 60, `${cuantos} textos`)
        todos.push(...malos.map((m) => `${diseno} ${formato}: ${m}`))
      }
    assert.deepEqual(todos, [])
  } finally {
    await navegador.close()
    h.borrar()
  }
})

/* ---------- El Editor, los capítulos y la entrega ---------- */

test('política: ninguna animación apaga un texto, y lo que se cambia en el Editor llega a la plantilla', () => {
  const h = analisis('larga')
  try {
    const { doc } = armada(h.dir, 'horizontal', ASPECTOS[0])
    const tws: { sel: string; vars: Record<string, unknown> }[] = []
    const tl = {
      set: (sel: string, vars: Record<string, unknown>) => tws.push({ sel, vars }),
      fromTo: (sel: string, desde: unknown, vars: Record<string, unknown>) =>
        tws.push({ sel, vars: { ...vars, startAt: desde } })
    }
    new Function('gsap', 'tl', doc.js)({}, tl)
    assert.ok(tws.length > 100)
    for (const c of doc.clips.filter((x) => x.editable)) {
      const ids = new Set([c.id, ...[...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])])
      for (const a of tws.filter((x) => ids.has(x.sel.split(/[\s,.:[]/)[0].slice(1))))
        assert.equal(esSalida(a.vars), false, `${c.id}: ${a.sel}`)
    }
    // Cada renglón anima una sola cosa, por su id: la plantilla deja fuera los de las capas que no monta.
    for (const r of doc.js.split('\n')) assert.match(r, /^tl\.(set|fromTo)\("#[\w-]+/)
    const c = doc.clips.find((x) => piezasDeTexto(x.html).includes('Quién firmó cada cosa')) as Capa
    const textos = piezasDeTexto(c.html).map((x) => (x === 'Quién firmó cada cosa' ? 'Quién firmó' : x))
    const cambio = {
      f0: c.f0 + 3,
      f1: c.f1,
      textos,
      texto: textos.join(' '),
      huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1)
    }
    const [nueva] = conCapas([c], { capas: { [c.id]: cambio } }, doc.duracion).clips
    assert.deepEqual([nueva.f0, piezasDeTexto(nueva.html).includes('Quién firmó')], [c.f0 + 3, true])
  } finally {
    h.borrar()
  }
})

test('política: los capítulos y las fuentes de cada prueba salen listos para la descripción', () => {
  const h = analisis('larga')
  try {
    python(
      `${ARMAR}
from capitulos import escribir
leido, _ = revisar.revisar(dir)
et = analizar.con_tiempos(leido["escenas"], seg, total)
escribir(dir, revisar.entradas_de(et), leido["datos"]["titulo"], total)
analizar.anotar_fuentes(dir, {}, ["fuentes/imagenes/ferri.jpg"], leido["imagenes"], [leido["hechos"][x] for x in analisis.numeracion(et)], [leido["hechos"]["H6"]])
analizar.anotar_genericas(dir, ["commons:File:Nubes.jpg", "commons:File:Nubes.jpg"], ["fuentes/imagenes/aula.jpg"])
print("[]")`,
      h.dir
    )
    assert.match(leer(h.dir, 'capitulos.txt'), /^0:00 .+\n0:1\d Quién firmó cada cosa\n1:\d\d Lo probado y lo que no\n/)
    const fuentes = leer(h.dir, 'FUENTES.md')
    assert.match(fuentes, /`fuentes\/imagenes\/ferri\.jpg` \| Dibujo de prueba/)
    assert.match(
      fuentes,
      /\n## Imágenes genéricas\n\n.+\n\n- `commons:File:Nubes\.jpg`\n- `fuentes\/imagenes\/aula\.jpg` — hecha con IA\n$/
    )
    assert.match(fuentes, /\n- Autoridad Portuaria, horarios, mar 2025 — https:/)
    assert.match(fuentes, /- Prueba 7: Tribunal de Cuentas, informe 8, p\. 61, nov 2024 — https:/)
  } finally {
    h.borrar()
  }
})

test('política: la guía dice los mismos tratamientos, campos, diseños y colores que el código, y sus ejemplos valen', () => {
  const guia = readFileSync(join(SKILL, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n')
  const r = python(
    'import aspecto, revisar\nprint(json.dumps([revisar.TRATAMIENTOS, list(aspecto.DISENOS), list(aspecto.COLORES), list(revisar.PARTES)]))'
  ) as [Record<string, Record<string, unknown[]>>, string[], string[], string[]]
  const filas = new Map([...guia.matchAll(/^\| `(\w+)` \| (.+)$/gm)].map((m) => [m[1], m[2]]))
  assert.deepEqual([...filas.keys()].sort(), Object.keys(r[0]).sort())
  for (const [t, campos] of Object.entries(r[0]))
    for (const c of Object.keys(campos)) {
      if (['titulo', 'foco'].includes(c) && t !== 'mapa') continue
      // Con «●» entra en su `palabra`, y si se repite, en su `vez`.
      if (['palabra', 'vez'].includes(c) && filas.get(t)?.includes('●')) continue
      assert.ok(filas.get(t)?.includes(c), `${t}: la guía no dice \`${c}\``)
    }
  const lista = (re: RegExp) => [...(re.exec(guia)?.[1] ?? '').matchAll(/`(\w+)`/g)].map((m) => m[1])
  assert.deepEqual(lista(/- `diseno`:([\s\S]*?)\n- `color`/).sort(), r[1].sort())
  assert.deepEqual(lista(/- `color`:(.*)/).sort(), r[2].sort())
  for (const p of r[3]) assert.ok(guia.toLowerCase().includes(`## ${p}`), p)
  const ejemplo = JSON.parse(/```json\n([\s\S]*?)```/.exec(guia)?.[1] ?? 'null') as Datos
  const errores = python(
    'import revisar\nfuera = []\nfor e in json.loads(sys.argv[1]):\n    revisar._forma(Path("."), "x", revisar.tratamiento_de(e), e, fuera)\nprint(json.dumps(fuera))',
    JSON.stringify(ejemplo.escenas)
  )
  assert.deepEqual(errores, [])
  // De ningún lado: ni la guía ni la card nombran un país, un partido ni a nadie, y no traen un cierre que insinúe.
  assert.doesNotMatch(guia, /beneficio propio|izquierda|derecha|comunis|fascis|populis/i)
})

test('política: ninguna palabra se queda sola en su línea del subtítulo si es la misma frase', () => {
  const [v, h] = python(`import analisis
dichas = [(k * 0.3, k * 0.3 + 0.3, t) for k, t in enumerate("aquí hay firmas grandes de los 2. Son estos papeles".split())]
print(json.dumps([[" ".join(t for _, _, t in g) for g in analisis.lineas_de(dichas, f, {"diseno": "gaceta"})] for f in ("vertical", "horizontal")]))`)
  for (const lineas of [v, h] as string[][]) {
    assert.equal(lineas.join(' '), 'AQUÍ HAY FIRMAS GRANDES DE LOS 2. SON ESTOS PAPELES')
    for (const l of lineas) assert.ok(l.includes(' '), `sola: ${l}`)
  }
})

test('política: cada sonido que pide una escena existe', () => {
  const faltan = python(`import re, analizar
usados = set(re.findall(r'"((?:papel|sello|moneda|luz|madera|click|impact|riser|subboom|swish)_\\d)"', Path(analizar.analisis.__file__).read_text(encoding="utf-8")))
print(json.dumps([len(usados), [n for n in usados if not analizar.sonido_de(n).exists()]]))`) as [number, string[]]
  assert.ok(faltan[0] >= 5)
  assert.deepEqual(faltan[1], [])
})

test('política: la portada sin foto lleva la primera prueba en la mesa de su diseño', () => {
  const paginas = python(
    `import analisis, aspecto
escenas = json.loads(sys.argv[1])
print(json.dumps([analisis.fondo_de_portada({"diseno": d, "color": "tiza"}, escenas, *m) for d in aspecto.DISENOS for m in ((1080, 1920), (1280, 720))]))`,
    JSON.stringify(JSON.parse(leer(join(PRUEBAS, 'corta'), 'montaje.json')).escenas)
  ) as string[]
  assert.equal(new Set(paginas).size, 10)
  // 12 de 40 comedores: de los seis que se ven, dos encendidos.
  for (const p of paginas) {
    assert.equal(p.match(/href="#po-comedor-viva"/g)?.length, 2)
    assert.equal(p.match(/href="#po-comedor-oscura"/g)?.length, 4)
  }
})

/**
 * Con la cámara quieta, cada tarjeta con letras está entera o fuera, y ninguna debajo del subtítulo. Se mide en la edición ya
 * escrita (sus animaciones y sus cajas), no con las cuentas de `Toma.ajusta`.
 */
test('política: la cámara no se queda parada con una tarjeta cortada ni debajo del subtítulo', () => {
  const num = (s: string, k: string) => Number(new RegExp(`(?:^|[{,;])${k}:(-?[\\d.]+)`).exec(s)?.[1] ?? 0)
  for (const cual of ['corta', 'larga'] as const) {
    const h = analisis(cual)
    try {
      for (const formato of FORMATOS)
        for (const aspecto of ASPECTOS) {
          const { doc } = armada(h.dir, formato, aspecto)
          const [arriba, abajo] = formato === 'vertical' ? [1346, 1449] : [948, 1038]
          const tweens = [
            ...doc.js.matchAll(/fromTo\("#(\w+)",\{(.*?)\},\{(.*?),duration:([\d.]+),ease:"([^"]*)"\},([\d.]+)\)/g)
          ].map(([, id, , hasta, dura, curva, t]) => ({
            id,
            hasta,
            curva,
            t: Number(t),
            fin: Number(t) + Number(dura)
          }))
          let medidas = 0
          for (const capa of doc.clips) {
            const cam = /^<div class="po-cam" id="(\w+)"/.exec(capa.html)?.[1]
            if (!cam) continue
            const cajas = [
              ...capa.html.matchAll(
                /(?:<div class="po-cosa" id="(\w+)"[^>]*transform-origin[^>]*>)?<div class="po-(papel|placa|copia|nota)([^"]*)" id="(\w+)" style="([^"]*)"/g
              )
            ].filter((c) => !/po-debajo|po-llena|po-se-va|po-pliego|po-cara/.test(c[3]))
            for (const c of cajas) {
              const suyos = tweens.filter((w) => w.id === c[4] || (c[1] && w.id === c[1]))
              const puesta = Math.max(capa.f0 / 30, ...suyos.map((w) => w.fin))
              const [x, y, w, alto] = ['left', 'top', 'width', 'height'].map((k) => num(c[5], k))
              // Un documento se deja de mirar entero cuando la cámara entra en su frase.
              const frase = doc.clips.find((q) => q.z === capa.z + 4 && q.html.includes('po-penumbra'))
              const penumbra = /id="(\w+)"/.exec(frase?.html ?? '')?.[1]
              const luz = tweens.find((w) => w.id === penumbra)
              const quietos: { hasta: string; t: number; fin: number }[] = tweens.filter(
                (w) => w.id === cam && w.curva === 'none' && w.t >= puesta - 0.05
              )
              for (const q of quietos) {
                if (luz && q.fin > luz.t) continue
                const s = num(q.hasta, 'scale')
                const [a, b]: [number, number] = [num(q.hasta, 'x') + s * x, num(q.hasta, 'y') + s * y]
                const [d, e] = [a + s * w, b + s * alto]
                if (d <= 5 || a >= doc.ancho - 5 || e <= 5 || b >= doc.alto - 5) continue
                medidas++
                const donde = `${cual} ${formato} ${aspecto.diseno}, ${q.t} s, ${c[4]}: ${[a, b, d, e].map(Math.round)}`
                assert.ok(a >= -5 && d <= doc.ancho + 5 && b >= -5 && e <= doc.alto + 5, `cortada: ${donde}`)
                // La página fotografiada, en horizontal, se pierde en la sombra antes del subtítulo.
                if (formato === 'horizontal' && c[0].includes('po-papel') && capa.pieza === 'material') continue
                assert.ok(e <= arriba + 3 || b >= abajo - 3, `debajo del subtítulo: ${donde}`)
              }
            }
          }
          assert.ok(medidas > 8, `${cual} ${formato}: solo ${medidas} medidas`)
        }
    } finally {
      h.borrar()
    }
  }
})

test('política: el subtítulo no lleva comillas, y las monedas no tocan su rótulo', () => {
  const [textos, aires] = python(`import analisis
from comp import Comp
c = Comp(9, 1920, 1080, cid="x")
dichas = [(0, 1, "ninguno"), (1, 2, "«incluyó"), (2, 3, "“esto”"), (3, 4, "otras»")]
analisis.subtitulos(c, analisis.lineas_de(dichas, "horizontal", {"diseno": "pleno"}), "horizontal", "Archivo")
print(json.dumps([c.els[0]["html"], [[analisis._pie(k, n, 1060), min(1060 / n * 0.94, 270) * 0.86 * 0.16] for k in ("monedas",) for n in (2, 5, 12)]]))`) as [
    string,
    [number, number][]
  ]
  assert.doesNotMatch(textos.replace(/<[^>]*>/g, ''), /[«»“”"]/)
  for (const [aire, canto] of aires) assert.ok(aire - canto >= 30, `${aire} con un canto de ${canto}`)
})

/** Lo que cambia cada animación de una capa, con su segundo. */
const animaciones = (js: string) =>
  [...js.matchAll(/fromTo\("#(\w+)",\{(.*?)\},\{(.*?),duration:([\d.]+),ease:"([^"]*)"\},([\d.]+)\)/g)].map(
    ([, id, desde, hasta]) => ({ id, desde, hasta })
  )
const valor = (s: string, k: string, si: number) =>
  Number(new RegExp(`(?:^|[{,;])${k}:\\s*(-?[\\d.]+)`).exec(s)?.[1] ?? si)

test('política: ningún papel entra cruzando el subtítulo, ni se queda en su franja, en ningún diseño', () => {
  for (const cual of ['corta', 'larga'] as const) {
    const h = analisis(cual)
    try {
      for (const formato of FORMATOS)
        for (const aspecto of ASPECTOS) {
          const { doc } = armada(h.dir, formato, aspecto)
          const arriba = formato === 'vertical' ? 1346 : 948
          const anima = animaciones(doc.js)
          let medidos = 0
          for (const capa of doc.clips) {
            for (const [, clase, id, estilo] of capa.html.matchAll(
              /<div class="(po-(?:papel|carta-toda|tira|nota|placa|copia|sobre)[^"]*)" id="(\w+)"(?: style="([^"]*)")?/g
            )) {
              // Lo que llena su capa mide lo que ella, menos una tira, que dice su alto.
              const suyo = /left:/.test(estilo ?? '') ? estilo : capa.style
              const [x, y, w] = ['left', 'top', 'width'].map((k) => valor(suyo, k, 0))
              const alto = valor(estilo ?? '', 'height', valor(suyo, 'height', 0))
              // Lo que ya está más abajo (en vertical, los objetos de la mesa) no es de este caso.
              if (y + alto > arriba + 3) continue
              for (const a of anima.filter((q) => q.id === id && /[{,]?(x|y|scale):/.test(q.desde))) {
                medidos++
                const desdeAbajo = /transformOrigin:"50% 100%"/.test(a.desde)
                for (let k = 0; k <= 1; k += 0.05) {
                  const va = (que: string, si: number) => {
                    const [i, f] = [valor(a.desde, que, si), valor(a.hasta, que, si)]
                    return i + (f - i) * k
                  }
                  const crece = desdeAbajo ? 0 : ((va('scale', 1) - 1) * alto) / 2
                  const [dx, abajo] = [va('x', 0), y + alto + va('y', 0) + crece]
                  if (x + dx > doc.ancho || x + dx + w < 0) continue
                  assert.ok(
                    abajo <= arriba + 5,
                    `${cual} ${formato} ${aspecto.diseno}: ${clase} (${id}) llega a ${Math.round(abajo)} con ${JSON.stringify(a.desde)}`
                  )
                }
              }
            }
            // Las hojas dibujadas en la mesa del cierre, con su giro.
            if (!capa.html.includes('po-ficha-cierre')) continue
            for (const [, x, y, giro, w, alto] of capa.html.matchAll(
              /translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)"><rect[^>]*\/><rect width="(\d+)" height="(\d+)" rx="2"/g
            )) {
              const r = (Number(giro) * Math.PI) / 180
              // Un acta que asoma por debajo del subtítulo, o por la izquierda, donde él no llega, no lo toca.
              if (Number(x) + Number(w) <= 220) continue
              if (Number(y) - Number(w) * Math.abs(Math.sin(r)) >= doc.alto - 471) continue
              // Con la cámara en su plano más cercano de esta escena.
              const cerca = formato === 'vertical' ? 1.13 : 1.19
              const abajo = (Number(y) + Number(alto) * Math.cos(r) + Math.max(0, Number(w) * Math.sin(r))) * cerca
              medidos++
              assert.ok(abajo <= arriba, `${cual} ${formato}: una hoja del cierre llega a ${Math.round(abajo)}`)
            }
          }
          assert.ok(medidos > 15, `${cual} ${formato} ${aspecto.diseno}: solo ${medidos}`)
        }
    } finally {
      h.borrar()
    }
  }
})

test('política: la carta de la otra versión se abre con la cámara ya quieta, no con sus letras bajo el subtítulo', () => {
  const h = analisis('corta')
  try {
    const { doc } = armada(h.dir, 'horizontal', ASPECTOS[0])
    const capa = doc.clips.find((c) => c.html.includes('po-pliego'))
    const [cam, pliego] = [/class="po-cam" id="(\w+)"/, /po-pliego" id="(\w+)"/].map(
      (r) => r.exec(capa?.html ?? '')?.[1]
    )
    const de = (id?: string) =>
      [...doc.js.matchAll(/fromTo\("#(\w+)",.*?duration:([\d.]+),ease:"([^"]*)"\},([\d.]+)\)/g)]
        .filter((m) => m[1] === id)
        .map((m) => ({ curva: m[3], t: Number(m[4]), fin: Number(m[4]) + Number(m[2]) }))
    const abre = de(pliego)[0].t
    assert.ok(
      !de(cam).some((m) => m.curva !== 'none' && m.t < abre + 0.4 && m.fin > abre + 0.05),
      'la cámara va de camino'
    )
  } finally {
    h.borrar()
  }
})

/** El contraste de dos colores [r, g, b], como lo mide la norma. */
const contraste = (a: number[], b: number[]) => {
  const luz = (c: number[]) => {
    const [r, g, z] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * z
  }
  const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

/** Medido en los puntos de la imagen: lo que rodea a cada palabra contra su color, sobre un papel blanco y sobre uno negro. */
test('política: el subtítulo se lee con 4,5:1 o más encima de un papel blanco, en cada diseño y color', {
  skip: sinNavegador
}, async () => {
  const h = analisis('corta')
  const navegador = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
  try {
    const page = await navegador.newPage({ viewport: { width: 1920, height: 1080 } })
    page.setDefaultTimeout(ESPERA)
    await page.addInitScript('globalThis.__name = (f) => f')
    const colores = ['imprenta', 'pizarra', 'ladrillo', 'tiza', 'salvia', 'cielo']
    let medidos = 0
    for (const { diseno } of ASPECTOS)
      for (const color of colores) {
        const { doc } = armada(h.dir, 'horizontal', { diseno, color })
        const capa = doc.clips.find((c) => c.pieza === 'subtitulo' && c.html.includes('class="num"'))
        assert.ok(capa)
        const css = doc.css.replace(/@font-face \{[^}]*\}/g, '')
        for (const fondo of ['#ffffff', '#000000']) {
          await page.setContent(
            `<style>${css}</style><body style="margin:0"><div class="pol-frame" style="width:1920px;height:1080px;background:${fondo}">${capa.html}</div>`
          )
          const spans = await page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>('.po-subs span')].map((el) => {
              const r = el.getBoundingClientRect()
              return { x: r.left, y: r.top, w: r.width, h: r.height, color: getComputedStyle(el).color }
            })
          )
          const foto = (await page.screenshot()).toString('base64')
          for (const s of spans) {
            // Justo encima de la palabra, dentro de su renglón: lo que tiene detrás.
            const detras = await page.evaluate(
              async ([src, x, y]) => {
                const im = new Image()
                im.src = `data:image/png;base64,${src}`
                await im.decode()
                const c = new OffscreenCanvas(1, 1).getContext('2d')
                c?.drawImage(im, -Math.round(Number(x)), -Math.round(Number(y)))
                return [...(c?.getImageData(0, 0, 1, 1).data ?? [])].slice(0, 3)
              },
              [foto, s.x + s.w / 2, s.y + 3] as const
            )
            const letra = (s.color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
            medidos++
            const hay = contraste(letra, detras)
            assert.ok(hay >= 4.5, `${diseno} ${color} sobre ${fondo}: ${hay.toFixed(2)}:1`)
          }
        }
      }
    assert.ok(medidos > 100)
  } finally {
    await navegador.close()
    h.borrar()
  }
})

test('política: entre dos líneas seguidas la placa del subtítulo no se apaga', () => {
  for (const cual of ['corta', 'larga'] as const) {
    const h = analisis(cual)
    try {
      for (const formato of FORMATOS) {
        const subs = armada(h.dir, formato, ASPECTOS[0]).doc.clips.filter((c) => c.pieza === 'subtitulo')
        for (let i = 1; i < subs.length; i++) {
          const falta = subs[i].f0 - subs[i - 1].f1
          assert.ok(falta <= 0 || falta > 9, `${cual} ${formato}: tras ${subs[i - 1].id} se apaga ${falta} cuadros`)
        }
      }
    } finally {
      h.borrar()
    }
  }
})
