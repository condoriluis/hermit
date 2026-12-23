import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { tiempoSrt } from '../shared/formato.ts'
import {
  FUENTES_TEXTO,
  normalizarEstiloSubtitulo,
  normalizarSubtitulos,
  normalizarTextos,
  serializarRecortes
} from '../shared/recortes.ts'
import {
  anchosDeRenglones,
  cuadroVideo,
  entraEnFranjaBotones,
  letraSubtitulos,
  letraTexto,
  letraTextos,
  MEDIDAS_SUB,
  type Pagina,
  paginarSubtitulos,
  tamanoTextoNuevo
} from '../shared/subtitulos.ts'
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
  // Abajo en un vertical: por encima de los botones de TikTok.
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

const REPO = join(import.meta.dirname, '..')
const VIDEO_BASE = join(REPO, 'skills', 'video-base')
const python = rutaPython()
const hayPython = !spawnSync(python, ['--version']).error
let carpeta = ''
let scripts = ''

before(() => {
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-subtitulos-b2-'))
  const base = join(carpeta, 'app', 'skills', 'video-base')
  cpSync(join(VIDEO_BASE, 'scripts'), join(base, 'scripts'), {
    recursive: true,
    filter: (f) => !f.includes('__pycache__')
  })
  cpSync(join(VIDEO_BASE, 'assets', 'fonts'), join(base, 'assets', 'fonts'), { recursive: true })
  scripts = join(base, 'scripts')
})

after(() => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

/** Corre `codigo` con `unir` importado y `datos` (JSON por la entrada); devuelve lo que imprime, leído como JSON. */
function conUnir<T>(codigo: string, datos: unknown): T {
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
  // …y el ASS hace la misma.
  const ass = conUnir<string>('print(json.dumps(unir.ass([], 1080, 1920, textos=datos)))', [
    { id: 't', texto: 'hola', desde: 0, hasta: 2 }
  ])
  assert.match(ass, /\\t\(0,160,/)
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
  const ass = conUnir<string>('print(json.dumps(unir.ass([], 1080, 1920, sub_estilo={"tamano": 110}, textos=datos)))', [
    { id: 't', texto: 'hola', desde: 0, hasta: 2, animacion: 'ninguna', tamano: 72.5 }
  ])
  const margen = Math.round((1080 * (1 - MEDIDAS_SUB.textosAncho)) / 2)
  assert.match(ass, new RegExp(`Overlay,,${margen},${margen},0,,`))
})

test('un texto de antes sigue con la letra de los subtítulos y sus márgenes', sinPython, () => {
  assert.equal(letraTexto(VERTICAL, {}, 100), letraTextos(VERTICAL, 100))
  assert.equal(normalizarTextos([{ texto: 'hola' }])[0].tamano, undefined)
  const ass = conUnir<string>('print(json.dumps(unir.ass([], 1080, 1920, sub_estilo={"tamano": 100}, textos=datos)))', [
    { id: 't', texto: 'hola', desde: 0, hasta: 2, animacion: 'ninguna' }
  ])
  assert.match(ass, /Overlay,,0,0,0,,/)
})

test('el control de tamaño muestra la letra que sale en el MP4', sinPython, () => {
  const editor = readFileSync(join(REPO, 'web', 'src', 'Editor.tsx'), 'utf8')
  assert.doesNotMatch(editor, /est\.tamano \?\? 74/)
  assert.match(editor, /Tamaño \(\{letraSub\}\)/)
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

test('la tabla de anchos sale de los TTF de las fuentes, tal cual está en el repo', sinPython, () => {
  const r = spawnSync(python, ['-B', '-X', 'utf8', join(VIDEO_BASE, 'scripts', 'anchos_fuentes.py'), '--salida', '-'], {
    encoding: 'utf8'
  })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout, readFileSync(ANCHOS_JSON, 'utf8'))
  // Las 17 de `FUENTES_TEXTO` (Inter, por peso), con su ancho real: Anton o Bebas no miden como Archivo Black.
  assert.deepEqual(
    new Set([
      ...FUENTES_TEXTO.map((f) => f.id).filter((id) => id !== 'inter'),
      'inter-700',
      'inter-750',
      'inter-850',
      'inter-900'
    ]),
    new Set(Object.keys(TABLA.fuentes))
  )
  assert.equal(ANGOSTA, 'bebas')
  assert.equal(ANCHA, 'archivo')
  assert.ok(mediaMayus(ANCHA) > 1.8 * mediaMayus(ANGOSTA))
})

test(
  'con máximo de renglones, la previa y unir.py parten las mismas páginas con los mismos renglones, en cada fuente',
  sinPython,
  () => {
    const estilos = [1, 2, 3].flatMap((renglones) =>
      ['clasico', 'karaoke', 'minimal', 'tiktok', 'caja'].flatMap((plantilla) =>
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
    for (const plantilla of ['clasico', 'karaoke', 'minimal', 'tiktok', 'caja']) {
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

test('el ASS y Remotion dibujan las páginas con sus renglones', sinPython, () => {
  for (const estilo of [{ renglones: 2 }, { renglones: 2, fuente: 'anton' }, { renglones: 1, fuente: ANCHA }]) {
    const subs = [SUBS[0], CON_ENORME]
    const paginas = paginarSubtitulos(subs, VERTICAL, estilo) as Pagina<(typeof subs)[number]>[]
    // Remotion recibe las páginas tal cual (con sus fichas y `lineas`).
    const props = conUnir<{ subtitulos: unknown[] }>(
      'print(json.dumps(unir.props_overlays(1080, 1920, 30, 90, "vertical", datos["subs"], datos["e"], [])))',
      { subs, e: estilo }
    )
    assert.deepEqual(props.subtitulos, paginas)
    // El ASS: en cada página, un diálogo por renglón con las fichas de ese renglón (los trozos, pegados).
    const ass = conUnir<string>(
      'print(json.dumps(unir.ass([], 1080, 1920, sub_estilo=datos["e"], subs_palabras=unir.paginar_subtitulos(datos["subs"], 1080, 1920, datos["e"]))))',
      { subs, e: estilo }
    )
    const dialogos = ass.split('\n').filter((l) => l.startsWith('Dialogue: 0,'))
    for (const p of paginas) {
      let k = 0
      for (const n of p.lineas) {
        const renglon = p.fichas
          .slice(k, k + n)
          .map((f, j) => (j > 0 && !f.pegada ? ' ' : '') + f.t.toUpperCase())
          .join('')
        k += n
        assert.ok(
          dialogos.some((d) => d.replace(/\{[^}]*\}/g, '').endsWith(`,,${renglon}`)),
          `falta el renglón «${renglon}»`
        )
      }
    }
  }
  // Remotion y la previa ponen un salto en cada renglón, fuera de la palabra, y no dejan que el navegador parta otro.
  for (const archivo of [
    join(REPO, 'web', 'src', 'RecortesClip.tsx'),
    join(VIDEO_BASE, 'overlays', 'src', 'Video.tsx')
  ]) {
    const fuente = readFileSync(archivo, 'utf8')
    assert.match(fuente, /cortes\.has\(idx\) \? <br \/> : idx > 0 && !f\.pegada \? ' ' : null/)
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
  // El ASS de ese proyecto es el de antes de 22.B2: los subtítulos, sin páginas (igual que sin pasar por ellas), y los
  // estilos y el texto, letra a letra los que daba `unir.py` en b196411.
  const doc = JSON.parse(viejo)
  const [conPaginas, sinPaginas] = conUnir<string[]>(
    [
      'e = datos["subEstilo"]',
      'subs = datos["subs"]',
      'print(json.dumps([unir.ass([], 1080, 1920, sub_estilo=e, textos=datos["textos"], subs_palabras=p)',
      '                  for p in (unir.paginar_subtitulos(subs, 1080, 1920, e), subs)]))'
    ].join('\n'),
    { ...doc, subs: [...SUBS, ...doc.subtitulos] }
  )
  assert.equal(conPaginas, sinPaginas)
  assert.ok(conPaginas.includes(ASS_VIEJO), conPaginas)
  assert.ok(conPaginas.includes(ASS_VIEJO_TEXTO), conPaginas)
})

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
  assert.match(editor, /\{enFranja && \(/)
  // Los subtítulos nuevos nacen con el máximo de renglones de la tabla.
  assert.match(editor, /renglones: MEDIDAS_SUB\.renglones/)
})

/** Los estilos y el texto del ASS del proyecto de antes, como los daba `unir.py` en b196411 (antes de 22.B2). */
const ASS_VIEJO = [
  'Style: Base,Inter ExtraBold,90.75,&H00FFFFFF&,&H0000E6FF&,&H00000000,&HAA000000&,1,0,0,0,100,100,0.75,0,3,11,0,2,65,65,576,1',
  'Style: Overlay,Inter ExtraBold,81.67,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,8,0,5,30,30,30,1'
].join('\n')
const ASS_VIEJO_TEXTO =
  'Dialogue: 1,0:00:01.00,0:00:03.00,Overlay,,0,0,0,,{\\pos(432,576)\\an5\\fscx100\\fscy100\\fnInter ExtraBold\\fs81.67\\c&H00FFFFFF&\\move(432,621,432,576,0,220)\\fad(120,120)\\3c&H00110E0B&\\bord21\\shad0}Título'
