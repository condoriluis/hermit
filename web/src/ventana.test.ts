import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { alElegir, CONTENEDOR, ESTRECHA, estaPlegada, type Plegado, VENTANA } from './ventana.ts'

const WEB = import.meta.dirname
const leer = (f: string) => readFileSync(join(WEB, f), 'utf8')

/**
 * Los cortes de antes, en pantallas que arreglan otras issues de la Spec 19 (#26). Solo encoge: al quitar uno de su
 * archivo se quita también de aquí, y ninguno nuevo entra.
 */
const PENDIENTES: Record<string, string[]> = {
  // Nuevo chat
  'AppNuevo.tsx': ['ventana max-height: 860px'],
  'Nuevo.css': [
    'ventana max-height: 640px',
    'ventana max-height: 760px',
    'ventana max-height: 640px',
    'contenedor min-width: 560px'
  ],
  // Galerías y Opciones
  'Clips.css': [
    'ventana max-width: 980px',
    'ventana max-width: 640px',
    'ventana min-width: 981px',
    'contenedor max-width: 560px',
    'ventana max-width: 980px',
    'ventana max-width: 640px'
  ],
  'Comunidad.css': ['ventana max-width: 1080px', 'ventana max-width: 720px'],
  'Dialogos.css': ['ventana max-width: 640px'],
  'Escribir.css': ['ventana max-width: 720px'],
  'Ideas.css': ['ventana max-width: 900px'],
  'Modelos3D.css': ['ventana max-width: 860px'],
  'Modelos3DAcciones.css': ['ventana max-width: 760px'],
  'Opciones.css': ['ventana max-width: 760px'],
  'Piezas.css': ['ventana max-width: 860px', 'ventana max-width: 980px'],
  'Redes.css': ['ventana max-width: 720px'],
  'Visor3D.tsx': ['ventana max-width: 860px'],
  'Youtube.css': ['ventana max-width: 1050px', 'ventana max-width: 700px'],
  // Diálogos
  'Bienvenida.css': ['ventana max-width: 720px'],
  // Estudio y chat
  'Estudio.css': ['contenedor max-width: 640px', 'contenedor max-width: 720px'],
  'Final.css': ['contenedor max-width: 680px'],
  // Imágenes
  'EstudioImagenes.css': [
    'contenedor max-width: 495px',
    'contenedor max-width: 380px',
    'contenedor max-width: 340px',
    'contenedor max-width: 650px',
    'contenedor max-width: 345px',
    'ventana max-width: 720px'
  ],
  // El Editor
  'EditorPortada.css': ['ventana max-width: 720px'],
  'PanelMedios.css': ['ventana max-height: 800px'],
  'PanelMedios.tsx': ['ventana innerWidth >= VENTANA_ESTRECHA'],
  'Recortes.css': [
    'contenedor max-width: 680px',
    'ventana max-width: 980px',
    'contenedor max-width: 720px',
    'contenedor max-width: 600px',
    'contenedor max-width: 520px',
    'contenedor max-width: 480px',
    'contenedor max-width: 780px',
    'contenedor max-width: 680px',
    'contenedor max-width: 600px',
    'contenedor max-width: 520px',
    'contenedor max-width: 480px',
    'contenedor max-width: 440px'
  ]
}

const { estrecha, ancha, baja } = VENTANA
const conMenorYDesde = (eje: string, n: number) => [`${eje} < ${n}px`, `${eje} >= ${n}px`]
const PERMITIDOS = new Set([
  ...[estrecha, ancha].flatMap((n) => conMenorYDesde('width', n)).map((c) => `ventana ${c}`),
  ...conMenorYDesde('height', baja).map((c) => `ventana ${c}`),
  ...CONTENEDOR.flatMap((n) => conMenorYDesde('width', n)).map((c) => `contenedor ${c}`)
])

/** Las medidas de una condición: «(max-width: 900px)» o «(480px <= width < 720px)», una por una. */
function medidas(condicion: string): string[] {
  const vieja = [
    ...condicion.matchAll(/\b(?:min|max)-(?:(?:device-)?(?:width|height)|(?:inline|block)-size)\s*:\s*[^)]+/g)
  ]
  const nueva = [...condicion.matchAll(/\(([^()]*[<>=][^()]*)\)/g)]
  return [...vieja.map((m) => m[0]), ...nueva.map((m) => m[1])].map((m) => m.replace(/\s+/g, ' ').trim())
}

function cortes(archivo: string, texto: string): string[] {
  const sin = texto.replace(/\/\*[\s\S]*?\*\//g, '')
  if (archivo.endsWith('.css'))
    return [...sin.matchAll(/@(media|container)([^{]*)\{/g)].flatMap(([, regla, condicion]) =>
      medidas(condicion).map((m) => `${regla === 'media' ? 'ventana' : 'contenedor'} ${m}`)
    )
  return [
    ...[...sin.matchAll(/['"`](\([^'"`\n]*\))['"`]/g)].flatMap((m) => medidas(m[1])),
    ...[...sin.matchAll(/\binner(?:Width|Height)\s*[<>]=?\s*[\w.]+/g)].map((m) => m[0])
  ].map((m) => `ventana ${m}`)
}

test('ningún corte de la interfaz se sale de los de ventana.ts, y los pendientes solo encogen', () => {
  const hallados: Record<string, string[]> = {}
  for (const f of readdirSync(WEB).filter((f) => /\.(css|tsx?)$/.test(f) && !/(\.test\.ts|^ventana\.ts)$/.test(f))) {
    const fuera = cortes(f, leer(f)).filter((c) => !PERMITIDOS.has(c))
    if (fuera.length) hallados[f] = fuera
  }
  assert.deepEqual(hallados, PENDIENTES)
})

test('el buscador de cortes ve las dos maneras de escribirlos, en CSS y en TS', () => {
  assert.deepEqual(
    cortes(
      'a.css',
      '/* @media (max-width: 1px) {} */ @media (max-width: 900px) { } @container x (480px <= width < 700px) {'
    ),
    ['ventana max-width: 900px', 'contenedor 480px <= width < 700px']
  )
  assert.deepEqual(cortes('a.css', '@media (prefers-reduced-motion: reduce) { a { width: 3px } }'), [])
  assert.deepEqual(cortes('a.ts', "const A = '(max-height: 860px)'; if (innerWidth < 1000) x()"), [
    'ventana max-height: 860px',
    'ventana innerWidth < 1000'
  ])
})

test('tokens.css explica los mismos cortes', () => {
  const nota = leer('tokens.css').match(/\/\* Los cortes[\s\S]*?\*\//)?.[0] ?? ''
  const numeros = [...nota.matchAll(/(?<!\d)\d{3,4}(?!\d)/g)].map((m) => Number(m[0]))
  assert.deepEqual(numeros, [estrecha, ancha, baja, ...CONTENEDOR])
})

test('la consulta de la ventana estrecha usa su corte', () => {
  assert.equal(ESTRECHA, '(width < 1200px)')
})

const barra = (elegido: Plegado, estrecha: boolean, asomada = false) => ({ elegido, estrecha, asomada })

test('sin haber elegido, la barra se pliega al estrechar la ventana y se abre al ensancharla', () => {
  assert.equal(estaPlegada(barra({}, true)), true)
  assert.equal(estaPlegada(barra({}, false)), false)
})

test('lo elegido a mano gana al ancho y se recuerda, cada uno en su ventana', () => {
  const abierta = alElegir(barra({}, true), false)
  assert.deepEqual(abierta, { estrecha: false })
  assert.equal(estaPlegada(barra(abierta, true)), false, 'abierta a mano, no se pliega sola')
  const plegada = alElegir(barra({}, false), true)
  assert.deepEqual(plegada, { ancha: true })
  assert.equal(estaPlegada(barra(plegada, false)), true, 'plegada a mano, no se abre sola')
  assert.equal(estaPlegada(barra(plegada, true)), true)
  assert.deepEqual(alElegir(barra(plegada, true), false), { ancha: true, estrecha: false })
})

test('lo que ya tenía guardado quien usa Hermit sigue valiendo', () => {
  assert.equal(estaPlegada(barra({ ancha: true }, false)), true)
  assert.equal(estaPlegada(barra({ estrecha: false }, true)), false)
  // «Abierta» en la ancha es lo de siempre, no un permiso para la estrecha.
  assert.equal(estaPlegada(barra({ ancha: false }, true)), true)
})

test('asomarse para buscar o renombrar abre la barra sin elegir nada', () => {
  assert.equal(estaPlegada(barra({}, true, true)), false)
  assert.equal(estaPlegada(barra({ ancha: true }, false, true)), false)
  assert.deepEqual(alElegir(barra({}, true, true), true), {}, 'plegarla mientras se asoma la deja como estaba')
})
