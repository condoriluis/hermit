import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, before, test } from 'node:test'
import { tiempoSrt } from '../shared/formato.ts'
import {
  ANIMACIONES_TEXTO,
  FUENTES_TEXTO,
  normalizarEstiloSubtitulo,
  PLANTILLAS_SUB,
  normalizarSubtitulos,
  normalizarTextos,
  serializarRecortes
} from '../shared/recortes.ts'
import {
  anchoEm,
  anchosDeRenglones,
  cuadroVideo,
  enCaja,
  entraEnFranjaBotones,
  estiloSub,
  type Ficha,
  fuenteDeAnchos,
  IDS_VIEJOS,
  idEstiloSub,
  letraEstilo,
  letraSubtitulos,
  letraTexto,
  letraTextos,
  MEDIDAS_SUB,
  type Pagina,
  paginarSubtitulos,
  tamanoTextoNuevo
} from '../shared/subtitulos.ts'
import {
  animResuelta,
  estadoAnim,
  piezasSub,
  piezasTexto,
  unidadSub,
  unidadTexto
} from '../skills/video-base/overlays/src/estado.mjs'
import { en } from '../web/src/textos/editor/en.ts'
import { es } from '../web/src/textos/editor/es.ts'
import { rutaPython } from './medios.ts'
import { agrupar, ass, corregir, nombreArchivo, srt, tiempoAss, tiempos, type Palabra } from './subtitulos.ts'

const dichas = (texto: string, desde = 0, paso = 0.3): Palabra[] =>
  texto.split(' ').map((text, i) => ({ text, start: desde + i * paso, end: desde + i * paso + 0.25 }))

test('la palabra resaltada va de tres en tres y corta en cada signo y cada silencio', () => {
  const palabras = [...dichas('hola a todos, hoy les cuento algo muy raro'), ...dichas('otra frase', 10)]
  const renglones = agrupar(palabras, 'resaltada').map((r) => r.palabras.map((p) => p.text).join(' '))
  assert.deepEqual(renglones, ['hola a todos,', 'hoy les cuento', 'algo muy raro', 'otra frase'])
})

test('los clásicos juntan la frase entera y solo cortan al acabarla', () => {
  const renglones = agrupar(dichas('hola a todos, hoy les cuento algo. Y otra cosa'), 'clasicos').map((r) =>
    r.palabras.map((p) => p.text).join(' ')
  )
  assert.deepEqual(renglones, ['hola a todos, hoy les cuento algo.', 'Y otra cosa'])
})

test('corregir conserva el tiempo de cada palabra si son las mismas, y si no lo reparte', () => {
  const r = agrupar(dichas('ola a todos'), 'resaltada')
  assert.deepEqual(corregir(r, ['hola a todos'])[0].palabras, [
    { text: 'hola', start: 0, end: 0.25 },
    { text: 'a', start: 0.3, end: 0.55 },
    { text: 'todos', start: 0.6, end: 0.85 }
  ])
  const repartidas = corregir(r, ['hola'])[0].palabras
  assert.deepEqual(repartidas, [{ text: 'hola', start: 0, end: 0.85 }])
  assert.deepEqual(corregir(r, ['  ']), [])
})

test('un renglón dura hasta el siguiente si el hueco es corto, y si no, un poco más que su última palabra', () => {
  const r = [{ palabras: dichas('a b', 0) }, { palabras: dichas('c', 0.8) }, { palabras: dichas('d', 5) }]
  assert.deepEqual(tiempos(r), [
    { inicio: 0, fin: 0.8 },
    { inicio: 0.8, fin: 1.35 },
    { inicio: 5, fin: 5.55 }
  ])
})

test('los tiempos del .srt y del .ass', () => {
  assert.equal(tiempoSrt(3725.5), '01:02:05,500')
  assert.equal(tiempoSrt(0.0004), '00:00:00,000')
  assert.equal(tiempoAss(3725.506), '1:02:05.51')
  assert.equal(srt([{ palabras: dichas('hola mundo') }]), '1\n00:00:00,000 --> 00:00:00,850\nhola mundo\n')
})

test('el .ass resalta en el color de Hermit la palabra que se dice y limpia lo que ASS leería como órdenes', () => {
  const texto = ass(
    [{ palabras: dichas('hola {mundo}') }],
    { estilo: 'resaltada', tamano: 'mediano', posicion: 'abajo' },
    { ancho: 1080, alto: 1920 }
  )
  const eventos = texto.split('\n').filter((l) => l.startsWith('Dialogue:'))
  assert.equal(eventos.length, 2)
  assert.match(eventos[0], /\{\\c&HBFD42D&\}HOLA\{\\c&HFFFFFF&\} MUNDO$/)
  assert.match(eventos[1], /HOLA \{\\c&HBFD42D&\}MUNDO\{\\c&HFFFFFF&\}$/)
  // Abajo en un vertical: por encima de los botones de la app de la red.
  assert.match(texto, /Style: Hermit,Arial Black,86,.*,2,86,86,384,1$/m)
  const clasicos = ass(
    [{ palabras: dichas('hola mundo') }],
    { estilo: 'clasicos', tamano: 'mediano', posicion: 'arriba' },
    { ancho: 1920, alto: 1080 }
  )
  assert.equal(clasicos.split('\n').filter((l) => l.startsWith('Dialogue:')).length, 1)
  assert.match(clasicos, /,8,154,154,86,1$/m)
})

test('el nombre de los archivos sale del video subido', () => {
  assert.equal(nombreArchivo('Mi Video (1).MOV'), 'mi-video-1')
  assert.equal(nombreArchivo('Canción ñoña.mp4'), 'cancion-nona')
  assert.equal(nombreArchivo('.mp4'), 'video')
})

// --- Editor de clips: tamaño, textos, renglones y franja de botones (Spec 22.B2, #210) ---------------------------
// La previa y la tabla (TS) contra `unir.py` (lo que dibujan Remotion y el ASS), con unir.py importado de una copia
// de video-base como en la app instalada. Sin Python, las pruebas de unir.py se saltan; no se instala nada.
// Pillow no siempre está (ni en el CI ni en la app instalada): lo que compara el ASS con las páginas corre también con
// Pillow bloqueado, con un `PIL` que no se deja importar primero en `PYTHONPATH`.

const REPO = join(import.meta.dirname, '..')
const VIDEO_BASE = join(REPO, 'skills', 'video-base')
const python = rutaPython()
const hayPython = !spawnSync(python, ['--version']).error
const hayPil = hayPython && spawnSync(python, ['-c', 'import PIL']).status === 0
/** Con Pillow (si está en esta máquina) y sin él. */
const PILS = hayPil ? [true, false] : [false]
let carpeta = ''
let scripts = ''
let sinPil = ''

before(() => {
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-subtitulos-b2-'))
  const base = join(carpeta, 'app', 'skills', 'video-base')
  cpSync(join(VIDEO_BASE, 'scripts'), join(base, 'scripts'), {
    recursive: true,
    filter: (f) => !f.includes('__pycache__')
  })
  cpSync(join(VIDEO_BASE, 'assets', 'fonts'), join(base, 'assets', 'fonts'), { recursive: true })
  scripts = join(base, 'scripts')
  // Un `PIL` que no se deja importar, como en una máquina sin Pillow.
  sinPil = join(carpeta, 'sin-pil')
  mkdirSync(join(sinPil, 'PIL'), { recursive: true })
  writeFileSync(join(sinPil, 'PIL', '__init__.py'), 'raise ImportError("sin Pillow")\n')
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/** El entorno de Python con Pillow tal como esté (`pil`) o bloqueado. */
function entornoPil(pil: boolean): NodeJS.ProcessEnv {
  if (pil) return process.env
  const antes = process.env.PYTHONPATH
  return { ...process.env, PYTHONPATH: antes ? `${sinPil}${delimiter}${antes}` : sinPil }
}

/** Corre `codigo` con `unir` importado y `datos` (JSON por la entrada); devuelve lo que imprime, leído como JSON. Con
 *  `pil` en falso, sin Pillow. */
function conUnir<T>(codigo: string, datos: unknown, pil = true): T {
  const prog = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'sys.argv = sys.argv[:1]',
    'import unir',
    'datos = json.loads(sys.stdin.read())',
    codigo
  ].join('\n')
  const dir = join(carpeta, 'proyecto')
  mkdirSync(dir, { recursive: true })
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', prog, scripts], {
    cwd: dir,
    env: entornoPil(pil),
    input: JSON.stringify(datos),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  })
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  return JSON.parse(r.stdout) as T
}

const sinPython = { skip: !hayPython && 'sin Python' }
const VERTICAL = { ancho: 1080, alto: 1920 }

/** Un subtítulo con sus palabras, cada una con su tiempo. */
function subDe(id: string, texto: string, inicio = 0, paso = 0.3) {
  const palabras = texto.split(' ').map((t, i) => ({ t, s: inicio + i * paso, e: inicio + i * paso + 0.25 }))
  return { id, inicio, fin: inicio + palabras.length * paso, texto, palabras }
}

const LARGO =
  '¿Qué pasó aquí? Esta es una línea larga de subtítulos que ocupa varios renglones en el cuadro vertical y baja demasiado'
const SUBS = [
  subDe('a', LARGO, 0),
  subDe('b', 'hola mundo', 40),
  subDe('c', 'Un subtítulo mediano que seguro llega a ocupar más de dos renglones de largo', 50),
  { id: 'd', inicio: 70, fin: 76, texto: 'sin tiempos por palabra pero con muchas palabras para partir en páginas' }
]

test('la animación por omisión de un texto es la misma en la previa, en Remotion y en el ASS', sinPython, () => {
  assert.equal(MEDIDAS_SUB.animacion, 'pop')
  // La previa: el texto sin animación se normaliza con la de la tabla.
  assert.equal(normalizarTextos([{ texto: 'hola' }])[0].animacion, MEDIDAS_SUB.animacion)
  // Remotion: unir.py le pasa los textos con la de la tabla si no dicen la suya (antes no animaba nada).
  const props = conUnir<{ textos: { animacion?: string }[] }>(
    'print(json.dumps(unir.props_overlays(1080, 1920, 30, 5, "vertical", None, {}, datos)))',
    [{ id: 't', texto: 'hola', desde: 0, hasta: 2 }]
  )
  assert.equal(props.textos[0].animacion, MEDIDAS_SUB.animacion)
  // …y el ASS hace la misma: la de antes de 22.C2, que crece desde 0,75 (como la previa).
  const ass = conUnir<string>('print(json.dumps(unir.ass([], 1080, 1920, textos=datos)))', [
    { id: 't', texto: 'hola', desde: 0, hasta: 2 }
  ])
  assert.match(ass, /\\fscy75\.00\\t\(0,120,\\fscy93\.75\)/)
})

test('un texto nuevo tiene su propio tamaño y su ancho, sin depender de los subtítulos', sinPython, () => {
  const propio = tamanoTextoNuevo(VERTICAL)
  assert.equal(propio, 72.5) // el mismo que tenía un texto con la letra de omisión
  // No cambia con el tamaño de los subtítulos (antes, 0,9 × el suyo).
  assert.equal(letraTexto(VERTICAL, { tamano: propio }, 110), 72.5)
  assert.equal(letraTexto(VERTICAL, { tamano: 100 }, 50), 100)
  const enPython = conUnir<number[]>(
    'print(json.dumps([unir.letra_texto(1080, 1920, {"tamano": 72.5}, 110), unir.letra_texto(1080, 1920, {"tamano": 100}, 50)]))',
    null
  )
  assert.deepEqual(enPython, [72.5, 100])
  // El tamaño se guarda.
  assert.equal(normalizarTextos([{ texto: 'hola', tamano: 100 }])[0].tamano, 100)
  // Sin el 50 % que dejaba `left: 50%`: la previa y Remotion le dan el `textosAncho` del cuadro, y el ASS los mismos
  // márgenes.
  for (const archivo of [
    join(REPO, 'web', 'src', 'RecortesClip.tsx'),
    join(VIDEO_BASE, 'overlays', 'src', 'Video.tsx')
  ]) {
    assert.match(
      readFileSync(archivo, 'utf8'),
      /width: 'max-content', maxWidth: `\$\{(MEDIDAS_SUB|MEDIDAS)\.textosAncho \* 100\}%`/
    )
  }
  // El ASS parte los renglones donde los parte el navegador (#219): en el `textosAncho` del cuadro, sin el relleno ni
  // el borde de la plantilla (`box-sizing: border-box`), y la caja llega a lo que miden sus letras.
  const pill = MEDIDAS_SUB.plantillasTexto.pill
  for (const pil of PILS) {
    const [corto, largo] = conUnir<Caja[]>(
      'print(json.dumps([unir.caja_texto(ov, 1080, 1920, 110) for ov in datos]))',
      ['hola', LARGO].map((texto) => ({ texto, plantilla: 'pill', tamano: 72.5 })),
      pil
    )
    const util = 1080 * MEDIDAS_SUB.textosAncho - 2 * (pill.rellenoX + pill.borde)
    assert.equal(corto.letra, 72.5)
    assert.ok(Math.abs(corto.util - util) < 1e-6, `${corto.util} ≠ ${util}`)
    assert.equal(corto.renglones.length, 1)
    assert.ok(Math.abs(corto.ancho - (corto.renglones[0][1] + 2 * (pill.rellenoX + pill.borde))) < 1e-6)
    assert.ok(largo.renglones.length > 2)
    for (const [, w] of largo.renglones) assert.ok(w <= util, `un renglón de ${w} px en ${util}`)
    // Partido, llena el ancho que tiene, como un bloque que se encoge hasta su contenido.
    assert.ok(Math.abs(largo.ancho - 1080 * MEDIDAS_SUB.textosAncho) < 1e-6)
    assert.ok(
      Math.abs(
        largo.alto - largo.renglones.length * MEDIDAS_SUB.interlineadoTextos * 72.5 - 2 * (pill.rellenoY + pill.borde)
      ) < 1e-6
    )
  }
})

/** La caja de un texto en el ASS (`caja_texto` de unir.py): su letra, el ancho de sus renglones y el de la caja. */
type Caja = { letra: number; util: number; renglones: [string, number][]; ancho: number; alto: number }

test('un texto de antes sigue con la letra de los subtítulos y sus márgenes', sinPython, () => {
  assert.equal(letraTexto(VERTICAL, {}, 100), letraTextos(VERTICAL, 100))
  assert.equal(normalizarTextos([{ texto: 'hola' }])[0].tamano, undefined)
  // Sin tamaño propio, la caja llega del sitio del texto al borde derecho del cuadro (lo que le deja `left`), como en
  // la previa y en Remotion: el mismo texto parte en más renglones que uno nuevo.
  const pill = MEDIDAS_SUB.plantillasTexto.pill
  for (const pil of PILS) {
    const [centro, izquierda, nuevo] = conUnir<Caja[]>(
      'print(json.dumps([unir.caja_texto(ov, 1080, 1920, 100) for ov in datos]))',
      [
        { texto: LARGO, plantilla: 'pill', x: 0.5 },
        { texto: LARGO, plantilla: 'pill', x: 0.1 },
        { texto: LARGO, plantilla: 'pill', tamano: 90 }
      ],
      pil
    )
    assert.equal(centro.letra, letraTextos(VERTICAL, 100))
    assert.ok(Math.abs(centro.util - (1080 * 0.5 - 2 * (pill.rellenoX + pill.borde))) < 1e-6)
    assert.ok(Math.abs(izquierda.util - (1080 * MEDIDAS_SUB.textosAncho - 2 * (pill.rellenoX + pill.borde))) < 1e-6)
    assert.ok(centro.renglones.length > nuevo.renglones.length)
  }
})

test('el control de tamaño muestra la letra que sale en el MP4', sinPython, () => {
  const editor = readFileSync(join(REPO, 'web', 'src', 'Editor.tsx'), 'utf8')
  assert.doesNotMatch(editor, /est\.tamano \?\? 74/)
  assert.match(editor, /\{tx\.tamanoLetra\(letraSub\)\}/)
  assert.equal(es.tamanoLetra(80), 'Tamaño (80)')
  assert.equal(en.tamanoLetra(80), 'Size (80)')
  assert.match(editor, /const letraSub = letraSubtitulos\(cuadro, est\.tamano\)/)
  // Sin tamaño guardado, en vertical: el 7,5 % del ancho (81), a pasos de 2,5: 80.
  assert.equal(letraSubtitulos(cuadroVideo('vertical', '1080p')), 80)
  // Lo que muestra el control para cada tamaño guardado es lo que dibuja unir.py con ese tamaño ya guardado (el
  // normalizador lo redondea a px enteros): en los tres formatos y resoluciones.
  const casos: { ancho: number; alto: number; tamano?: number; muestra: number }[] = []
  for (const formato of ['vertical', 'horizontal', 'cuadrado']) {
    for (const res of ['720p', '1080p', '1440p']) {
      const cuadro = cuadroVideo(formato, res)
      for (const t of [undefined, 40, 42.5, 74, 81, 82.5, 97.5, 120]) {
        const muestra = letraSubtitulos(cuadro, t)
        const guardado = normalizarEstiloSubtitulo(t === undefined ? {} : { tamano: muestra })?.tamano
        casos.push({ ...cuadro, tamano: guardado, muestra })
      }
    }
  }
  const exportadas = conUnir<number[]>(
    'print(json.dumps([unir.letra_subtitulos(c["ancho"], c["alto"], c.get("tamano")) for c in datos]))',
    casos
  )
  assert.deepEqual(
    exportadas,
    casos.map((c) => c.muestra)
  )
})

/** La tabla de avances de las fuentes, la que leen la previa y `unir.py`. */
const ANCHOS_JSON = join(VIDEO_BASE, 'assets', 'fonts', 'anchos.json')
const TABLA = JSON.parse(readFileSync(ANCHOS_JSON, 'utf8')) as {
  caracteres: string
  fuentes: Record<string, { anchos: (number | null)[] }>
}
/** El ajuste entre pares de letras (kerning) de las fuentes, aparte: solo lo leen `unir.py` y estos tests (#219). */
const AJUSTES_JSON = join(VIDEO_BASE, 'assets', 'fonts', 'ajustes.json')
const AJUSTES = JSON.parse(readFileSync(AJUSTES_JSON, 'utf8')) as {
  fuentes: Record<string, [string, string, number][]>
}
const PARES = new Map(
  Object.entries(AJUSTES.fuentes).map(([f, grupos]) => [
    f,
    new Map(grupos.flatMap(([a, derechas, v]) => Array.from(derechas, (b): [string, number] => [a + b, v])))
  ])
)
/** `anchoEm` más el ajuste entre cada par de letras: lo que mide el ASS sin Pillow. */
const anchoConAjuste = (texto: string, espaciado: number, fuente: string) => {
  const letras = Array.from(texto)
  const pares = PARES.get(fuente)
  let suma = 0
  for (let k = 1; k < letras.length; k++) suma += pares?.get(letras[k - 1] + letras[k]) ?? 0
  return anchoEm(texto, espaciado, fuente) + suma
}
/** El ancho medio de las mayúsculas de cada fuente, para elegir la más ancha y la más angosta. */
const mediaMayus = (k: string) => {
  const ws = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').map(
    (c) => TABLA.fuentes[k].anchos[Array.from(TABLA.caracteres).indexOf(c)] ?? 0
  )
  return ws.reduce((a, b) => a + b, 0) / ws.length
}
const PORANCHO = Object.keys(TABLA.fuentes)
  .filter((k) => !k.startsWith('inter-'))
  .sort((a, b) => mediaMayus(a) - mediaMayus(b))
const ANGOSTA = PORANCHO[0]
const ANCHA = PORANCHO[PORANCHO.length - 1]
/** Una palabra más ancha que cualquier renglón: se parte. */
const ENORME = `${'Electroencefalografista'.repeat(3)}`
const CON_ENORME = subDe('e', `una palabra ${ENORME} y sigue`, 80)

test('las tablas de anchos y de ajustes salen de los TTF de las fuentes, tal cual están en el repo', sinPython, () => {
  for (const [opcion, archivo] of [
    ['--salida', ANCHOS_JSON],
    ['--ajustes', AJUSTES_JSON]
  ]) {
    const r = spawnSync(python, ['-B', '-X', 'utf8', join(VIDEO_BASE, 'scripts', 'anchos_fuentes.py'), opcion, '-'], {
      encoding: 'utf8'
    })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout, readFileSync(archivo, 'utf8'), archivo)
  }
  // La previa importa anchos.json: lleva solo los avances, y el kerning va en ajustes.json.
  for (const f of Object.values(TABLA.fuentes)) assert.deepEqual(Object.keys(f), ['archivo', 'otro', 'anchos'])
  assert.deepEqual(Object.keys(AJUSTES.fuentes), Object.keys(TABLA.fuentes))
  // En Windows la salida de texto de Python cambia cada `\n` por `\r\n`: el script la escribe tal cual el archivo.
  const comoWindows = spawnSync(
    python,
    [
      ...['-B', '-X', 'utf8', '-c'],
      [
        'import runpy, sys',
        'sys.stdout.reconfigure(newline="\\r\\n")',
        'sys.argv = [sys.argv[1], "--salida", "-"]',
        'runpy.run_path(sys.argv[0], run_name="__main__")'
      ].join('\n'),
      join(VIDEO_BASE, 'scripts', 'anchos_fuentes.py')
    ],
    { encoding: 'utf8' }
  )
  assert.equal(comoWindows.status, 0, comoWindows.stderr)
  assert.ok(!comoWindows.stdout.includes('\r'), 'la tabla sale con \\r\\n')
  assert.equal(comoWindows.stdout, readFileSync(ANCHOS_JSON, 'utf8'))
  // Las 17 de `FUENTES_TEXTO` (Inter, por peso), con su ancho real: Anton o Bebas no miden como Archivo Black.
  assert.deepEqual(
    new Set([...FUENTES_TEXTO.map((f) => f.id).filter((id) => id !== 'inter'), 'inter-700', 'inter-800', 'inter-900']),
    new Set(Object.keys(TABLA.fuentes))
  )
  assert.equal(ANGOSTA, 'bebas')
  assert.equal(ANCHA, 'archivo')
  assert.ok(mediaMayus(ANCHA) > 1.8 * mediaMayus(ANGOSTA))
})

test('sin Pillow, el ASS mide cada palabra con el ajuste entre pares de letras de su fuente, como Pillow (#219)', {
  skip: !hayPil && 'sin Python con Pillow: no hay con qué comparar'
}, () => {
  // ajustes.json lleva el ajuste de cada par de letras (kerning) leído del mismo TTF que los avances: sin Pillow,
  // la píldora de Marcador y la caja de un texto miden lo que miden con él. Las páginas siguen con los avances solos.
  const fuentes = ['inter-700', 'inter-800', 'inter-900', 'anton', 'lilita', 'figtree', 'archivo', 'bebas', 'marcador']
  const palabras = ['¿QUÉ', 'PASÓ', 'AQUÍ?', 'AÑO', '2025,', 'SEÑAL', 'ÚNICA!', 'AVATAR', 'Tomás', 'Wave', 'LTA']
  const medidas = conUnir<[number, number, number][][]>(
    [
      'from PIL import ImageFont',
      'out = []',
      'for f in datos["fuentes"]:',
      '    ttf = unir.SKILL / "assets" / "fonts" / unir._tabla_anchos()["fuentes"][f]["archivo"]',
      '    fm = ImageFont.truetype(str(ttf), 80)',
      '    out.append([[fm.getlength(p), unir.ancho_em(p, 0, f, ajuste=True) * 80, unir.ancho_em(p, 0, f) * 80]',
      '                for p in datos["palabras"]])',
      'print(json.dumps(out))'
    ].join('\n'),
    { fuentes, palabras }
  )
  let ajustadas = 0
  fuentes.forEach((f, i) => {
    palabras.forEach((p, k) => {
      const [pillow, conAjuste, avances] = medidas[i][k]
      assert.ok(
        Math.abs(conAjuste - pillow) <= 0.25,
        `${f} «${p}»: ${conAjuste} px con la tabla y ${pillow} con Pillow`
      )
      if (Math.abs(avances - pillow) > 0.25) ajustadas++
    })
  })
  // Sin el ajuste, la tabla no medía igual (con «AVATAR» o «Wave», hasta un 4 % más ancha).
  assert.ok(ajustadas > 10, `${ajustadas} palabras con ajuste`)
  // Las mismas tablas leídas desde aquí miden igual que en unir.py, con el ajuste y sin él.
  fuentes.forEach((f, i) => {
    palabras.forEach((p, k) => {
      assert.ok(Math.abs(anchoConAjuste(p, 0, f) * 80 - medidas[i][k][1]) < 1e-6, `${f} «${p}» con ajuste`)
      assert.ok(Math.abs(anchoEm(p, 0, f) * 80 - medidas[i][k][2]) < 1e-6, `${f} «${p}»`)
    })
  })
})

test(
  'con máximo de renglones, la previa y unir.py parten las mismas páginas con los mismos renglones, en cada fuente',
  sinPython,
  () => {
    const estilos = [1, 2, 3].flatMap((renglones) =>
      ['nitido', 'marcador', 'susurro', 'bloque', 'placa', 'una-a-una'].flatMap((plantilla) =>
        [undefined, 'anton', 'bebas', 'archivo', 'caveat', 'silkscreen', 'playfair'].flatMap((fuente) =>
          [undefined, 110].map((tamano) => ({ renglones, plantilla, fuente, tamano }))
        )
      )
    )
    const subs = [...SUBS, CON_ENORME]
    const enPython = conUnir<unknown[]>(
      'print(json.dumps([unir.paginar_subtitulos(datos["subs"], 1080, 1920, e) for e in datos["estilos"]]))',
      { subs, estilos: estilos.map((e) => JSON.parse(JSON.stringify(e))) }
    )
    estilos.forEach((estilo, i) => {
      const previa = paginarSubtitulos(subs, VERTICAL, estilo)
      assert.deepEqual(enPython[i], previa, JSON.stringify(estilo))
      for (const p of previa) assert.ok('lineas' in p && p.lineas.length <= estilo.renglones)
      assert.ok(previa.length > subs.length)
    })
    // La fuente cuenta: la misma frase en Bebas (angosta) ocupa menos páginas que en Archivo Black (ancha).
    const contar = (fuente: string) => paginarSubtitulos([SUBS[0]], VERTICAL, { renglones: 2, fuente }).length
    assert.ok(contar('bebas') < contar('archivo'), `${contar('bebas')} contra ${contar('archivo')}`)
    // Los renglones son parejos: «hola mundo» va en uno, y en una página de dos ninguno lleva el doble que el otro.
    const dos = paginarSubtitulos(SUBS, VERTICAL, { renglones: 2 })
    assert.deepEqual((dos.find((p) => p.id === 'b') as { lineas: number[] }).lineas, [2])
    for (const p of dos as { lineas: number[] }[]) {
      if (p.lineas.length === 2) assert.ok(Math.max(...p.lineas) <= 2 * Math.min(...p.lineas) + 1, String(p.lineas))
    }
  }
)

test('ningún renglón pasa del ancho de la caja, ni con la fuente más ancha ni con la más angosta', () => {
  for (const fuente of [ANCHA, ANGOSTA, undefined]) {
    for (const plantilla of ['nitido', 'marcador', 'susurro', 'bloque', 'placa', 'una-a-una']) {
      for (const tamano of [40, undefined, 120]) {
        for (const renglones of [1, 2, 3]) {
          const estilo = { renglones, plantilla, fuente, tamano }
          for (const p of paginarSubtitulos([...SUBS, CON_ENORME], VERTICAL, estilo) as Pagina<
            (typeof SUBS)[number]
          >[]) {
            const { anchos, util } = anchosDeRenglones(p, VERTICAL, estilo)
            for (const w of anchos) assert.ok(w <= util, `${JSON.stringify(estilo)} «${p.texto}»: ${w} > ${util}`)
          }
        }
      }
    }
  }
  // La palabra más ancha que el renglón se parte en trozos pegados, cada uno con su palabra; no se pierde ninguna
  // letra, y cada página dura algo aunque empiece a media palabra.
  const pags = paginarSubtitulos([CON_ENORME], VERTICAL, { renglones: 2, fuente: ANCHA }) as Pagina<typeof CON_ENORME>[]
  const fichas = pags.flatMap((p) => p.fichas)
  assert.ok(fichas.filter((f) => f.pegada).length >= 2)
  assert.equal(pags.flatMap((p) => p.fichas.map((f) => `${f.t}`)).join(''), CON_ENORME.texto.replaceAll(' ', ''))
  for (const p of pags) {
    assert.ok(p.fin > p.inicio, `${p.id}: ${p.inicio}-${p.fin}`)
    for (const f of p.fichas) assert.ok(ENORME.includes(f.t) ? p.palabras[f.p ?? -1].t === ENORME : true)
  }
})

/** Los dibujos (`\\p1`) de los diálogos de la capa 0 de un ASS con el estilo `nombre` (`Tarjeta` o `Pildora`), en
 *  orden: de cada uno, su x (la de `\\pos`) y su ancho (la x más grande de su trazo). */
function dibujos(ass: string, nombre: string) {
  return ass
    .split('\n')
    .filter((l) => l.startsWith('Dialogue: 0,') && l.split(',')[3] === nombre)
    .map((l) => {
      const trazo = l.slice(l.indexOf('\\p1}') + 4, l.indexOf('{\\p0}'))
      const xs = trazo.match(/-?\d+(\.\d+)?/g)?.filter((_, i) => i % 2 === 0) ?? []
      return { x: Number(/\\pos\((-?[\d.]+),/.exec(l)?.[1]), ancho: Math.max(...xs.map(Number)) }
    })
}

/** Lo que miden con la tabla de anchos y su ajuste entre pares de letras (#219), en px de video: la placa de cada
 *  renglón (`renglon`), la tarjeta de cada página (`bloque`) o la píldora de cada palabra con su x (`pildora`), en el
 *  orden del ASS. Cada ficha se mide entera (con el ajuste entre sus letras si el estilo no lleva espaciado, como
 *  libass), y entre dos, un espacio. */
function fondosDeTabla(
  paginas: { fichas: Ficha[]; lineas: number[] }[],
  estilo: { renglones: number; plantilla?: string }
): { ancho: number; x?: number }[] {
  const e = estiloSub(estilo)
  const letra = letraEstilo(VERTICAL, undefined, e)
  const fuente = fuenteDeAnchos(e)
  const margen = e.fondo ? 2 * MEDIDAS_SUB.fondos[e.fondo].x : 0
  const pildora = e.activa === 'pildora' ? 2 * MEDIDAS_SUB.pildora.x : 0
  const medir = (t: string) =>
    (e.espaciado ? anchoEm(enCaja(t, e), e.espaciado, fuente) : anchoConAjuste(enCaja(t, e), 0, fuente)) + pildora
  const espacio = anchoEm(' ', e.espaciado, fuente)
  const ancho = (fichas: Ficha[]) => fichas.reduce((w, f, j) => w + (j > 0 && !f.pegada ? espacio : 0) + medir(f.t), 0)
  return paginas.flatMap((p) => {
    const renglones: Ficha[][] = []
    let k = 0
    for (const n of p.lineas) {
      renglones.push(p.fichas.slice(k, k + n))
      k += n
    }
    if (e.fondo === 'bloque') return [{ ancho: (Math.max(...renglones.map(ancho)) + margen) * letra }]
    if (e.fondo) return renglones.map((r) => ({ ancho: (ancho(r) + margen) * letra }))
    // La píldora de cada palabra: su ancho, y su x desde el borde izquierdo del renglón, centrado en 540.
    return renglones.flatMap((r) =>
      r.map((f, j) => ({
        x: 540 + (ancho(r.slice(0, j + 1)) - ancho([f]) - ancho(r) / 2) * letra,
        ancho: ancho([f]) * letra
      }))
    )
  })
}

test('el ASS y Remotion dibujan las páginas con sus renglones, con Pillow y sin él', sinPython, () => {
  const estilos = [
    { renglones: 2 },
    { renglones: 2, fuente: 'anton' },
    { renglones: 1, fuente: ANCHA },
    { renglones: 2, plantilla: 'placa' },
    { renglones: 3, plantilla: 'marcador' },
    { renglones: 2, plantilla: 'bloque' }
  ]
  for (const estilo of estilos) {
    const subs = [SUBS[0], CON_ENORME]
    const paginas = paginarSubtitulos(subs, VERTICAL, estilo) as Pagina<(typeof subs)[number]>[]
    // Remotion recibe las páginas tal cual (con sus fichas y `lineas`).
    const props = conUnir<{ subtitulos: unknown[] }>(
      'print(json.dumps(unir.props_overlays(1080, 1920, 30, 90, "vertical", datos["subs"], datos["e"], [])))',
      { subs, e: estilo }
    )
    assert.deepEqual(props.subtitulos, paginas)
    // El ASS: en cada página, un diálogo por renglón con las fichas de ese renglón (los trozos, pegados), con Pillow y
    // sin él; sin Pillow mide con la tabla de anchos, la misma de las páginas.
    const asses = PILS.map((pil) => {
      const ass = conUnir<string>(
        'print(json.dumps(unir.ass([], 1080, 1920, sub_estilo=datos["e"], subs_palabras=unir.paginar_subtitulos(datos["subs"], 1080, 1920, datos["e"]))))',
        { subs, e: estilo },
        pil
      )
      const que = `${JSON.stringify(estilo)} ${pil ? 'con' : 'sin'} Pillow`
      const dialogos = ass.split('\n').filter((l) => l.startsWith('Dialogue: 1,'))
      // El texto de cada diálogo, tras sus nueve campos y sin etiquetas.
      const textos = new Set(dialogos.map((d) => d.replace(/\{[^}]*\}/g, '').replace(/^(?:[^,]*,){9}/, '')))
      const renglones = paginas.flatMap((p) => {
        let k = 0
        return p.lineas.map((n) => {
          const renglon = p.fichas
            .slice(k, k + n)
            .map((f, j) => (j > 0 && !f.pegada ? ' ' : '') + (estiloSub(estilo).mayusculas ? f.t.toUpperCase() : f.t))
            .join('')
          k += n
          return renglon
        })
      })
      for (const renglon of renglones) assert.ok(textos.has(renglon), `${que}: falta el renglón «${renglon}»`)
      assert.equal(textos.size, new Set(renglones).size, `${que}: el ASS dibuja otros renglones: ${[...textos]}`)
      // El fondo: la placa de cada renglón, la tarjeta de cada página, y la píldora bajo cada palabra que suena.
      if (estilo.plantilla === 'placa') assert.equal(dibujos(ass, 'Tarjeta').length, renglones.length, que)
      if (estilo.plantilla === 'bloque') assert.equal(dibujos(ass, 'Tarjeta').length, paginas.length, que)
      if (estilo.plantilla === 'marcador') {
        const palabras = paginas.reduce((n, p) => n + p.fichas.length, 0)
        assert.equal(dibujos(ass, 'Pildora').length, palabras, que)
      }
      return ass
    })
    // Sin Pillow, cada fondo y cada píldora miden lo que la tabla con su ajuste entre pares de letras (kerning), como
    // libass, y la píldora cae en la x de su palabra.
    if (estilo.plantilla) {
      const esperados = fondosDeTabla(paginas, estilo)
      const sinPillow = dibujos(asses[asses.length - 1], estilo.plantilla === 'marcador' ? 'Pildora' : 'Tarjeta')
      assert.equal(sinPillow.length, esperados.length)
      esperados.forEach((f, i) => {
        const que = `${JSON.stringify(estilo)} sin Pillow, fondo ${i}`
        assert.ok(Math.abs(sinPillow[i].ancho - f.ancho) <= 0.1, `${que}: ${sinPillow[i].ancho} y ${f.ancho}`)
        if (f.x !== undefined) assert.ok(Math.abs(sinPillow[i].x - f.x) <= 0.1, `${que}: x ${sinPillow[i].x} y ${f.x}`)
      })
    }
  }
  // Remotion y la previa ponen un salto en cada renglón, fuera de la palabra, y no dejan que el navegador parta otro.
  for (const archivo of [
    join(REPO, 'web', 'src', 'RecortesClip.tsx'),
    join(VIDEO_BASE, 'overlays', 'src', 'Video.tsx')
  ]) {
    const fuente = readFileSync(archivo, 'utf8')
    assert.match(fuente, /piezasSub\(/)
    assert.match(fuente, /p\.antes === '\\n' \? <br \/> : p\.antes/)
    assert.match(fuente, /whiteSpace: 'nowrap'/)
  }
})

test('un proyecto sin renglones queda sin límite: los subtítulos vuelven tal cual', sinPython, () => {
  assert.equal(paginarSubtitulos(SUBS, VERTICAL, {}), SUBS)
  const props = conUnir<{ subtitulos: unknown[]; textos: unknown[] }>(
    'print(json.dumps(unir.props_overlays(1080, 1920, 30, 80, "vertical", datos["subs"], {"tamano": 74}, datos["textos"])))',
    { subs: SUBS, textos: [{ id: 't', texto: 'hola', desde: 0, hasta: 2, animacion: 'fade' }] }
  )
  assert.deepEqual(props.subtitulos, SUBS)
  assert.deepEqual(props.textos, [{ id: 't', texto: 'hola', desde: 0, hasta: 2, animacion: 'fade' }])
  assert.equal(normalizarEstiloSubtitulo({ tamano: 74 })?.renglones, undefined)
  assert.equal(normalizarEstiloSubtitulo({ renglones: 7 })?.renglones, 3)
  assert.equal(normalizarEstiloSubtitulo({ renglones: 2 })?.renglones, 2)
})

test('un proyecto de antes se guarda igual byte a byte y se exporta igual', sinPython, () => {
  // Lo que escribe el servidor al guardar (`serializarRecortes`, con sangría de 1) de lo que lee al abrir.
  const guardar = (crudo: unknown) =>
    JSON.stringify(
      serializarRecortes({}, undefined, [], [], {
        textos: normalizarTextos(crudo),
        subtitulos: normalizarSubtitulos(crudo),
        subEstilo: normalizarEstiloSubtitulo(crudo)
      }),
      null,
      1
    )
  const viejo = guardar({
    version: 2,
    clips: {},
    textos: [{ id: 't1', texto: 'Título', desde: 1, hasta: 3, plantilla: 'pill', animacion: 'slide', x: 0.4, y: 0.3 }],
    subtitulos: [{ id: 's1', inicio: 0, fin: 2, texto: LARGO }],
    subEstilo: { plantilla: 'caja', tamano: 74, posicionY: 0.7 }
  })
  assert.equal(guardar(JSON.parse(viejo)), viejo)
  assert.equal(JSON.parse(viejo).subEstilo.renglones, undefined)
  assert.equal(JSON.parse(viejo).textos[0].tamano, undefined)
  // Abre con el estilo que le toca a su plantilla de antes (`caja` → Placa), sin escribir nada nuevo en el archivo.
  assert.equal(JSON.parse(viejo).subEstilo.plantilla, 'caja')
  assert.equal(estiloSub(JSON.parse(viejo).subEstilo).id, 'placa')
  // Su ASS cambia solo en lo que 22.C1 arregla (auditoría 22.A): la placa de cada renglón es un dibujo redondeado de
  // la paleta (antes, la caja cuadrada de libass de 11 px y su color fijo), sin el espaciado de 0,75 px, con la letra
  // centrada en su renglón y el acento de Placa (#fbbf24 en vez de #ffe600). Sin Pillow, los renglones son los mismos
  // (#219: mide con el ajuste entre pares de letras de ajustes.json). Los textos encima se dibujan como en la previa (#219).
  const doc = JSON.parse(viejo)
  for (const pil of PILS) {
    const [conPaginas, sinPaginas] = conUnir<string[]>(
      [
        'e = datos["subEstilo"]',
        'subs = datos["subs"]',
        'print(json.dumps([unir.ass([], 1080, 1920, sub_estilo=e, textos=datos["textos"], subs_palabras=p)',
        '                  for p in (unir.paginar_subtitulos(subs, 1080, 1920, e), subs)]))'
      ].join('\n'),
      { ...doc, subs: [...SUBS, ...doc.subtitulos] },
      pil
    )
    assert.equal(conPaginas, sinPaginas)
    assert.ok(conPaginas.includes(ASS_VIEJO), conPaginas)
    assert.ok(conPaginas.includes(ASS_VIEJO_SUBS), conPaginas)
    comoLaPrevia(conPaginas, 'pill', 'Título', 'un proyecto de antes')
  }
})

/**
 * Lo que el ASS dibuja de un texto de la plantilla `p` que dice `texto` (#219), como la previa y Remotion: su letra en
 * la cara estática de Inter de la tabla, sin el contorno grueso de antes; debajo, su sombra difusa; y su caja (fondo o
 * borde), si la plantilla la tiene.
 */
function comoLaPrevia(
  ass: string,
  p: keyof typeof MEDIDAS_SUB.plantillasTexto,
  texto: string,
  que: string,
  escala = 1
) {
  const t = MEDIDAS_SUB.plantillasTexto[p]
  const dialogos = ass.split('\n').filter((l) => l.startsWith('Dialogue:') && l.includes(',Overlay,'))
  // Quieta, la sombra difusa de la plantilla (su radio, a la escala del texto).
  const difuso = `\\blur${((t.sombraDifuso / 2 / 0.84) * escala).toFixed(2)}`
  const conTexto = dialogos.filter((l) => l.replace(/\{[^}]*\}/g, '').endsWith(texto))
  const letra = conTexto.filter((l) => !l.includes('\\blur'))
  const sombra = conTexto.filter((l) => l.includes(difuso))
  assert.ok(letra.length, `${que}, ${p}: sin la letra`)
  assert.ok(sombra.length, `${que}, ${p}: sin su sombra difusa (${difuso})`)
  const cara = { 700: 'Inter Bold', 800: 'Inter ExtraBold', 900: 'Inter Black' }[t.peso]
  for (const l of [...letra, ...sombra]) {
    assert.ok(l.includes(`\\fn${cara}\\`), `${que}, ${p}: no va en ${cara}: ${l}`)
    assert.doesNotMatch(l, /\\bord[1-9]/, `${que}, ${p}: la letra lleva contorno: ${l}`)
  }
  const cajas = dialogos.filter((l) => l.includes('\\p1'))
  assert.equal(cajas.length > 0, t.fondoOpacidad > 0 || t.borde > 0, `${que}, ${p}: la caja`)
}

/** Los diálogos del ASS que empiezan de `desde` a `hasta` s (los de un texto), con la cabecera. */
function entre(ass: string, desde: number, hasta: number) {
  return ass
    .split('\n')
    .filter((l) => {
      if (!l.startsWith('Dialogue:')) return true
      const [h, m, seg] = l.split(',')[1].split(':').map(Number)
      const t = h * 3600 + m * 60 + seg
      return t >= desde && t < hasta
    })
    .join('\n')
}

test(
  'un proyecto de antes con textos de cada plantilla se guarda igual byte a byte y su ASS los dibuja como la previa (#219)',
  sinPython,
  () => {
    const guardar = (crudo: unknown) =>
      JSON.stringify(serializarRecortes({}, undefined, [], [], { textos: normalizarTextos(crudo) }), null, 1)
    const textos = (['titulo', 'etiqueta', 'pill', 'minimal'] as const).map((plantilla, k) => ({
      id: `t-${plantilla}`,
      texto: 'Título',
      desde: 1 + 3 * k,
      hasta: 3 + 3 * k,
      plantilla,
      animacion: ['fade', 'pop', 'slide', 'ninguna'][k],
      x: 0.4,
      y: 0.3,
      ...(k === 1 ? { color: '#fbbf24', fondo: '#12161b', escala: 1.2 } : {}),
      ...(k === 2 ? { fuente: 'inter' } : {})
    }))
    const viejo = guardar({ version: 2, clips: {}, textos })
    assert.equal(guardar(JSON.parse(viejo)), viejo)
    // Nada nuevo en el archivo.
    assert.deepEqual(
      JSON.parse(viejo).textos.map((t: Record<string, unknown>) => Object.keys(t).sort()),
      normalizarTextos(textos).map((t) => Object.keys(t).sort())
    )
    for (const t of JSON.parse(viejo).textos) assert.equal(t.tamano, undefined)
    for (const pil of PILS) {
      const ass = conUnir<string>(
        'print(json.dumps(unir.ass([], 1080, 1920, sub_estilo={"tamano": 74}, textos=datos)))',
        JSON.parse(viejo).textos,
        pil
      )
      for (const t of textos)
        comoLaPrevia(
          entre(ass, t.desde, t.hasta),
          t.plantilla,
          'Título',
          pil ? 'con Pillow' : 'sin Pillow',
          t.escala ?? 1
        )
    }
  }
)

test('el Editor avisa cuando la caja de subtítulos entra en la franja de botones', () => {
  const corto = [subDe('a', 'hola a todos')]
  const largo = [subDe('a', LARGO)]
  assert.equal(entraEnFranjaBotones(corto, VERTICAL, { renglones: 2 }), false)
  // El subtítulo largo de un proyecto sin límite baja hasta los botones (T7)…
  assert.equal(entraEnFranjaBotones(largo, VERTICAL, {}), true)
  // …con dos renglones como mucho, no; pero sí si se baja la posición.
  assert.equal(entraEnFranjaBotones(largo, VERTICAL, { renglones: 2 }), false)
  assert.equal(entraEnFranjaBotones(largo, VERTICAL, { renglones: 2, posicionY: 0.8 }), true)
  // Solo en vertical.
  assert.equal(entraEnFranjaBotones(largo, { ancho: 1920, alto: 1080 }, {}), false)
  const editor = readFileSync(join(REPO, 'web', 'src', 'Editor.tsx'), 'utf8')
  assert.match(editor, /const enFranja = entraEnFranjaBotones\(/)
  assert.match(editor, /\{enFranja && <span/)
  // Los subtítulos nuevos nacen con el máximo de renglones de la tabla.
  assert.match(editor, /renglones: MEDIDAS_SUB\.renglones/)
})

/** Los estilos y el comienzo de los subtítulos del ASS del proyecto de antes, desde 22.C1. */
const ASS_VIEJO = [
  'Style: Base,Inter ExtraBold,90.75,&H00FFFFFF&,&H0024BFFB&,&H00000000&,&HFF000000&,1,0,0,0,100,100,0.0,0,1,0.0,0,5,65,65,576,1',
  'Style: Tarjeta,Inter ExtraBold,90.75,&H14110E0B&,&HFF000000&,&HFF000000&,&HFF000000&,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1',
  'Style: Overlay,Inter ExtraBold,81.67,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1'
].join('\n')
const ASS_VIEJO_SUBS = [
  'Dialogue: 0,0:00:00.00,0:00:06.30,Tarjeta,,0,0,0,,{\\an7\\pos(70.7,1019.6)\\p1}m 13.5 0.0 l 925.1 0.0 b 932.6 0.0 938.6 6.0 938.6 13.5 l 938.6 95.2 b 938.6 102.7 932.6 108.7 925.1 108.7 l 13.5 108.7 b 6.0 108.7 0.0 102.7 0.0 95.2 l 0.0 13.5 b 0.0 6.0 6.0 0.0 13.5 0.0{\\p0}',
  'Dialogue: 1,0:00:00.00,0:00:00.25,Base,,0,0,0,,{\\an5\\pos(540,1074)}{\\c&H0024BFFB&}¿QUÉ {\\c&H00FFFFFF&}PASÓ AQUÍ? ESTA'
].join('\n')

// --- Spec 22.C1: los 8 estilos --------------------------------------------------------------------------------------

test('los estilos son los 8 de 22.C1, con su fuente de FUENTES_TEXTO y sus colores de la paleta', () => {
  assert.deepEqual(
    PLANTILLAS_SUB.map((p) => p.id),
    ['nitido', 'placa', 'susurro', 'marcador', 'halo', 'relieve', 'bloque', 'una-a-una']
  )
  assert.deepEqual(
    Object.keys(MEDIDAS_SUB.estilos),
    PLANTILLAS_SUB.map((p) => p.id)
  )
  const fuentes = new Set(FUENTES_TEXTO.map((f) => f.id))
  // Los colores de la paleta de Hermit (`web/src/tokens.css`), en #rrggbb.
  const tokens = readFileSync(join(REPO, 'web', 'src', 'tokens.css'), 'utf8')
  const largo = (h: string) => (h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join('')}` : h).toLowerCase()
  const paleta = new Set([...tokens.matchAll(/#[0-9a-f]{3,6}\b/gi)].map((m) => largo(m[0])))
  const deLaPaleta = (c: string, que: string) =>
    assert.ok(paleta.has(c.toLowerCase()), `${que}: ${c} no está en tokens.css`)
  deLaPaleta(MEDIDAS_SUB.color, 'color')
  deLaPaleta(MEDIDAS_SUB.trazoColor, 'trazo')
  deLaPaleta(MEDIDAS_SUB.pildora.letra, 'letra de la píldora')
  for (const [id, e] of Object.entries(MEDIDAS_SUB.estilos)) {
    assert.ok(fuentes.has(e.fuente), `${id}: la fuente ${e.fuente} no es de FUENTES_TEXTO`)
    deLaPaleta(e.acento, `${id}, acento`)
    deLaPaleta(e.fondoColor, `${id}, fondo`)
    // El trazo y la sombra en `em` de la letra, dentro de su rango.
    for (const k of ['trazo', 'sombra', 'sombraDist', 'fondoOpacidad', 'fondoRadio', 'espaciado'] as const) {
      const [min, max] = MEDIDAS_SUB.rangos[k]
      assert.ok(e[k] >= min && e[k] <= max, `${id}: ${k} ${e[k]} fuera de [${min}, ${max}]`)
    }
  }
  // Lo que distingue a cada estilo.
  const de = (id: string) => estiloSub({ plantilla: id })
  assert.equal(de('placa').fondo, 'renglon')
  assert.equal(de('susurro').fondo, 'banda')
  assert.equal(de('susurro').mayusculas, false)
  assert.equal(de('marcador').activa, 'pildora')
  assert.equal(de('halo').activa, 'halo')
  assert.equal(de('relieve').fuente, 'lilita')
  assert.equal(de('bloque').fondo, 'bloque')
  assert.equal(de('una-a-una').activa, 'sola')
  assert.ok(de('una-a-una').escala > 1)
})

test('las 4 plantillas de texto, en caras estáticas de Inter y con los colores de la paleta (#219)', () => {
  const ids = ['titulo', 'etiqueta', 'pill', 'minimal']
  assert.deepEqual(Object.keys(MEDIDAS_SUB.plantillasTexto), ids)
  assert.deepEqual(
    normalizarTextos([...ids, 'otra'].map((plantilla) => ({ texto: 'a', plantilla }))).map((t) => t.plantilla),
    [...ids, 'titulo']
  )
  // Los colores de tokens.css con su opacidad: los #rrggbb, opacos, y los rgba().
  const tokens = readFileSync(join(REPO, 'web', 'src', 'tokens.css'), 'utf8')
  const hex = (n: number) => n.toString(16).padStart(2, '0')
  const paleta = new Set([
    ...[...tokens.matchAll(/#([0-9a-f]{6})\b/gi)].map((m) => `#${m[1].toLowerCase()} 1`),
    ...[...tokens.matchAll(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/g)].map(
      (m) => `#${hex(+m[1])}${hex(+m[2])}${hex(+m[3])} ${+m[4]}`
    )
  ])
  const deLaPaleta = (color: string, opacidad: number, que: string) =>
    assert.ok(paleta.has(`${color} ${opacidad}`), `${que}: ${color} al ${opacidad * 100} % no está en tokens.css`)
  for (const [id, t] of Object.entries(MEDIDAS_SUB.plantillasTexto)) {
    // Inter en una de las caras estáticas que quema el ASS (Bold, ExtraBold, Black).
    assert.ok([700, 800, 900].includes(t.peso), `${id}: peso ${t.peso}`)
    deLaPaleta('#000000', t.sombraOpacidad, `${id}, sombra`)
    if (t.fondoOpacidad > 0) deLaPaleta(t.fondoColor, t.fondoOpacidad, `${id}, fondo`)
    if (t.borde > 0) deLaPaleta(t.bordeColor, 1, `${id}, borde`)
  }
  assert.equal(MEDIDAS_SUB.interlineadoTextos, 1.15)
})

test('un id de antes abre con el estilo que le toca, y uno que no se conoce, con Nítido', sinPython, () => {
  assert.deepEqual(IDS_VIEJOS, {
    clasico: 'nitido',
    impacto: 'nitido',
    caja: 'placa',
    minimal: 'susurro',
    karaoke: 'marcador',
    neon: 'halo',
    // La 7.ª plantilla de antes (su id es una llave de IDS_VIEJOS: `server/sin-marcas.test.ts`).
    [Object.keys(IDS_VIEJOS)[6]]: 'bloque',
    contorno: 'relieve'
  })
  for (const [viejo, nuevo] of Object.entries(IDS_VIEJOS)) {
    assert.equal(idEstiloSub(viejo), nuevo)
    assert.deepEqual(estiloSub({ plantilla: viejo }), estiloSub({ plantilla: nuevo }))
    // Se guarda tal cual: el archivo del proyecto no cambia al abrirlo.
    assert.equal(normalizarEstiloSubtitulo({ plantilla: viejo })?.plantilla, viejo)
  }
  for (const raro of [undefined, '', 'otra', 'toString', '__proto__']) assert.equal(idEstiloSub(raro), 'nitido')
  assert.equal(normalizarEstiloSubtitulo({ plantilla: 'otra' }), undefined)
  // unir.py lleva la misma tabla y resuelve igual.
  assert.deepEqual(conUnir('print(json.dumps(unir.IDS_VIEJOS))', null), IDS_VIEJOS)
})

test('la previa, Remotion y unir.py resuelven el mismo estilo de lo que dice el proyecto', sinPython, () => {
  const pedidos: Record<string, unknown>[] = [
    {},
    { plantilla: 'otra' },
    ...PLANTILLAS_SUB.map((p) => ({ plantilla: p.id })),
    ...Object.keys(IDS_VIEJOS).map((plantilla) => ({ plantilla })),
    { plantilla: 'nitido', fuente: 'anton' },
    { plantilla: 'susurro', fuente: 'inter' },
    { plantilla: 'relieve', fuente: 'inter' },
    { plantilla: 'nitido', fondoOpacidad: 0.5, fondoColor: '#12161b' },
    { plantilla: 'placa', fondoOpacidad: 0, trazo: 0.1, sombra: 0, mayusculas: false, espaciado: 0.05 },
    { plantilla: 'bloque', color: '#fbbf24', acento: '#ffffff', trazoColor: '#12161b', sombraDist: 0.1 },
    { plantilla: 'halo', fondoRadio: 0.5, fondoOpacidad: 0.3 }
  ]
  const enPython = conUnir<unknown[]>('print(json.dumps([unir.estilo_sub(p) for p in datos]))', pedidos)
  pedidos.forEach((p, i) => {
    assert.deepEqual(enPython[i], estiloSub(p), JSON.stringify(p))
  })
  // Un proyecto sin los campos nuevos dibuja su estilo tal cual.
  assert.deepEqual(estiloSub({ plantilla: 'placa', tamano: 74 } as never), estiloSub({ plantilla: 'placa' }))
  // Un fondo en un estilo sin fondo es una placa por renglón; sin opacidad, nada.
  assert.equal(estiloSub({ plantilla: 'nitido', fondoOpacidad: 0.5 }).fondo, 'renglon')
  assert.equal(estiloSub({ plantilla: 'placa', fondoOpacidad: 0 }).fondo, 'renglon')
  assert.equal(estiloSub({ plantilla: 'nitido' }).fondo, '')
  // Remotion recibe el estilo resuelto de unir.py.
  const props = conUnir<{ estilo: unknown }>(
    'print(json.dumps(unir.props_overlays(1080, 1920, 30, 10, "vertical", [], datos, [])))',
    { plantilla: 'caja', trazo: 0.12 }
  )
  assert.deepEqual(props.estilo, estiloSub({ plantilla: 'caja', trazo: 0.12 }))
})

test('cada parámetro nuevo se guarda dentro de su rango', () => {
  const rangos = MEDIDAS_SUB.rangos
  for (const k of ['trazo', 'sombra', 'sombraDist', 'fondoOpacidad', 'fondoRadio', 'espaciado'] as const) {
    const [min, max] = rangos[k]
    assert.equal(normalizarEstiloSubtitulo({ [k]: min - 1 })?.[k], min, `${k} bajo el mínimo`)
    assert.equal(normalizarEstiloSubtitulo({ [k]: max + 1 })?.[k], max, `${k} sobre el máximo`)
    const medio = (min + max) / 2
    assert.equal(normalizarEstiloSubtitulo({ [k]: medio })?.[k], Math.round(medio * 1000) / 1000, `${k} en medio`)
    for (const malo of [String(medio), 'x', null, {}, Number.NaN, Number.POSITIVE_INFINITY])
      assert.equal(normalizarEstiloSubtitulo({ [k]: malo }), undefined)
  }
  // Las opacidades a centésimas; las medidas en `em`, a milésimas.
  assert.equal(normalizarEstiloSubtitulo({ sombra: 0.333 })?.sombra, 0.33)
  assert.equal(normalizarEstiloSubtitulo({ trazo: 0.0444 })?.trazo, 0.044)
  // Los rangos: el trazo hasta 0,15 em, la sombra y el fondo de 0 a 1, las esquinas hasta media letra.
  assert.deepEqual(rangos, {
    trazo: [0, 0.15],
    sombra: [0, 1],
    sombraDist: [0, 0.15],
    fondoOpacidad: [0, 1],
    fondoRadio: [0, 0.5],
    espaciado: [-0.02, 0.1]
  })
  assert.equal(normalizarEstiloSubtitulo({ mayusculas: false })?.mayusculas, false)
  assert.equal(normalizarEstiloSubtitulo({ mayusculas: 'no' }), undefined)
  for (const k of ['trazoColor', 'fondoColor'] as const) {
    assert.equal(normalizarEstiloSubtitulo({ [k]: '#12161b' })?.[k], '#12161b')
    for (const malo of ['red', '#fff', 'url(x)', 3]) assert.equal(normalizarEstiloSubtitulo({ [k]: malo }), undefined)
  }
})

// --- Spec 22.C2: las 6 animaciones ----------------------------------------------------------------------------------

test('un proyecto sin los campos de 22.C2 se guarda igual byte a byte y su ASS no cambia', sinPython, () => {
  const guardar = (crudo: unknown) =>
    JSON.stringify(
      serializarRecortes({}, undefined, [], [], {
        textos: normalizarTextos(crudo),
        subtitulos: normalizarSubtitulos(crudo),
        subEstilo: normalizarEstiloSubtitulo(crudo)
      }),
      null,
      1
    )
  const texto = (animacion: string) => ({
    id: `t-${animacion}`,
    texto: 'Título',
    desde: 1,
    hasta: 3,
    plantilla: 'pill',
    animacion,
    x: 0.4,
    y: 0.3
  })
  for (const plantilla of Object.keys(IDS_VIEJOS)) {
    const viejo = guardar({
      version: 2,
      clips: {},
      textos: ['fade', 'pop', 'slide', 'ninguna'].map(texto),
      subtitulos: [{ id: 's1', inicio: 0, fin: 2, texto: LARGO }],
      subEstilo: { plantilla, tamano: 74, posicionY: 0.7 }
    })
    assert.equal(guardar(JSON.parse(viejo)), viejo, plantilla)
    // Nada nuevo en el archivo: ni `anim` en los textos, ni animación en los subtítulos.
    assert.ok(!viejo.includes('"anim"'), plantilla)
    assert.equal(JSON.parse(viejo).subEstilo.animacion, undefined)
  }
  // Los textos de antes se animan con sus números de antes, los de la previa (#219: con su aspecto): entran desde nada,
  // Pop desde 0,75 y Subir desde 45 px más abajo. Y los subtítulos de un estilo de antes, sin animar.
  const doc = {
    subEstilo: { plantilla: 'caja', tamano: 74, posicionY: 0.7 },
    textos: ['fade', 'pop', 'slide'].map((a, k) => ({ ...texto(a), desde: 1 + 3 * k, hasta: 3 + 3 * k }))
  }
  const quemado = conUnir<string>(
    'print(json.dumps(unir.ass([], 1080, 1920, sub_estilo=datos["subEstilo"], textos=datos["textos"])))',
    doc
  )
  const entrada = (desde: number) =>
    quemado
      .split('\n')
      .filter((l) => l.includes(`,${tiempoAss(desde)},`) && l.includes(',Overlay,') && !/\\blur|\\p1/.test(l))
  for (const [desde, pose] of [
    [1, /\\pos\(432,576(\.\d+)?\).*\\1a&HFF&/],
    [4, /\\(pos|move)\(432,576(\.\d+)?[,)].*\\fscy75\.00.*\\1a&HFF&/],
    [7, /\\move\(432,621(\.\d+)?,432,[\d.]+,0,\d+\).*\\1a&HFF&/]
  ] as const) {
    const letra = entrada(desde)
    assert.equal(letra.length, 1, quemado)
    assert.match(letra[0], pose)
    comoLaPrevia(entre(quemado, desde, desde + 2), 'pill', 'Título', 'antes')
  }
  const sinAnimar = conUnir<string[][]>(
    [
      'r = []',
      'for p in datos["estilos"]:',
      '    r.append([unir.ass([], 1080, 1920, sub_estilo=e, textos=[], subs_palabras=datos["subs"])',
      '              for e in ({"plantilla": p}, {"plantilla": p, "animacion": "ninguna"})])',
      'print(json.dumps(r))'
    ].join('\n'),
    {
      estilos: [...Object.keys(IDS_VIEJOS), ...PLANTILLAS_SUB.map((p) => p.id).filter((id) => id !== 'una-a-una')],
      subs: SUBS
    }
  )
  for (const [omision, ninguna] of sinAnimar) assert.equal(omision, ninguna)
})

test('las animaciones son las 6 de 22.C2 y «Ninguna», con sus nombres', () => {
  assert.deepEqual(
    ANIMACIONES_TEXTO.map((a) => [a.id, a.nombre]),
    [
      ['fade', 'Fundido'],
      ['pop', 'Pop'],
      ['slide', 'Subir'],
      ['zoom', 'Zoom suave'],
      ['palabras', 'Palabra a palabra'],
      ['maquina', 'Máquina de escribir'],
      ['ninguna', 'Ninguna']
    ]
  )
  assert.deepEqual(Object.keys(MEDIDAS_SUB.animaciones), ['fade', 'pop', 'slide', 'zoom', 'palabras', 'maquina'])
  assert.deepEqual(MEDIDAS_SUB.rangosAnim, {
    dur: [0.1, 0.6],
    rebote: [0, 0.15],
    recorrido: [0, 1.5],
    escala: [1.05, 1.3],
    porPalabra: [0.05, 0.5],
    letras: [15, 40]
  })
  // Cada una entra y sale en lo que dura por omisión, dentro de su rango.
  for (const a of Object.values(MEDIDAS_SUB.animaciones)) assert.ok(a.dur >= 0.1 && a.dur <= 0.6)
  // Por omisión los subtítulos no animan, salvo Una a una (su fundido por palabra), y un texto entra con Pop.
  for (const [id, e] of Object.entries(MEDIDAS_SUB.estilos))
    assert.equal(e.animacion, id === 'una-a-una' ? 'fade' : 'ninguna', id)
  assert.equal(MEDIDAS_SUB.animacion, 'pop')
})

test(
  'la previa, Remotion y unir.py animan igual: misma animación, mismas piezas, mismo estado a cada centésima',
  sinPython,
  () => {
    const pedidos: [string, Record<string, unknown> | undefined, boolean][] = []
    for (const { id } of ANIMACIONES_TEXTO)
      for (const texto of [false, true]) {
        pedidos.push([id, undefined, texto], [id, {}, texto])
        pedidos.push([
          id,
          { dur: 0.6, curva: 'pausada', rebote: 0.15, escala: 1.3, porPalabra: 0.05, letras: 40 },
          texto
        ])
        pedidos.push([id, { dur: 0.1, curva: 'lineal', direccion: 'abajo', recorrido: 1.5, cursor: true }, texto])
        pedidos.push([
          id,
          { dur: 9, curva: 'otra', direccion: 'izquierda', letras: 1, cursor: 'sí', rebote: '0.1' },
          texto
        ])
      }
    const enPython = conUnir<unknown[]>('print(json.dumps([unir.anim_resuelta(*p) for p in datos]))', pedidos)
    pedidos.forEach(([id, anim, texto], i) => {
      assert.deepEqual(enPython[i], animResuelta(id, anim, texto), JSON.stringify(pedidos[i]))
    })
    // El estado de cada animación resuelta, en un subtítulo (con tiempos por palabra y sin ellos) y en un texto.
    const nitido = estiloSub({ plantilla: 'nitido' })
    const subs = [
      subDe('a', '¿Qué pasó aquí? hola', 0.5),
      { id: 'b', inicio: 0.5, fin: 2.5, texto: 'sin tiempos de palabra' }
    ]
    const casos: { a: unknown; u: unknown; ts: number[] }[] = []
    const ts = Array.from({ length: 321 }, (_, k) => Math.round(k) / 100)
    const piezasT: { texto: string; a: unknown; js: unknown }[] = []
    pedidos.forEach(([id, anim, texto]) => {
      const a = animResuelta(id, anim, texto)
      if (!a || a.legado) return
      if (texto) {
        const ov = { desde: 0.5, hasta: 2.5, texto: 'Hola  a\ntodos ', animacion: id, anim }
        const pz = piezasTexto(ov, a)
        piezasT.push({ texto: ov.texto, a, js: pz })
        casos.push({ a, u: unidadTexto(ov, a, pz.piezas), ts })
      } else
        for (const sub of subs) {
          const pz = piezasSub(sub, [], nitido)
          casos.push({ a, u: unidadSub(sub, 1, nitido, pz), ts })
        }
    })
    const py = conUnir<{ piezas: unknown[]; estados: Record<string, unknown>[][] }>(
      [
        'pz = [unir.piezas_texto(p["texto"], p["a"]) for p in datos["piezas"]]',
        'es = [[unir.estado_anim(c["a"], c["u"], t) for t in c["ts"]] for c in datos["casos"]]',
        'print(json.dumps({"piezas": pz, "estados": es}))'
      ].join('\n'),
      { piezas: piezasT, casos }
    )
    piezasT.forEach((p, i) => {
      assert.deepEqual(py.piezas[i], p.js)
    })
    const cerca = (x: unknown, y: unknown, donde: string) => {
      if (typeof x === 'number') assert.ok(Math.abs(x - Number(y)) < 1e-4, `${donde}: ${x} ≠ ${y}`)
      else if (Array.isArray(x)) {
        assert.equal(x.length, (y as unknown[]).length, donde)
        x.forEach((v, k) => {
          cerca(v, (y as unknown[])[k], donde)
        })
      } else assert.deepEqual(x, y, donde)
    }
    casos.forEach((c, i) => {
      c.ts.forEach((t, k) => {
        const js = estadoAnim(c.a as never, c.u as never, t) as Record<string, unknown>
        const p = py.estados[i][k]
        assert.deepEqual(Object.keys(p).sort(), Object.keys(js).sort())
        for (const clave of Object.keys(js)) cerca(js[clave], p[clave], `${JSON.stringify(c.a)} a ${t} s, ${clave}`)
      })
    })
  }
)
