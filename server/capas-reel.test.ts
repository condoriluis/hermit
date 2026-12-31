import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { cabeEnSuCaja, cajasDePiezas, huellaDeCapa, lugarDe, piezasDeTexto, tamQueCabe } from '../shared/recortes.ts'
import {
  cabeEnSuCaja as cabeEnLaPlantilla,
  cajasDelReel,
  capaDelReel,
  conCapas,
  huellaDeCapa as huellaDeLaPlantilla,
  piezasDeTexto as piezasDeLaPlantilla,
  tamQueCabe as tamDeLaPlantilla,
  textosConCapas
} from '../skills/reel-collage/reel-de-antes/src/edicion.ts'
import { rutaPython } from './medios.ts'
import { guardarCapasDelEstilo, leerDeclaracion } from './recortes.ts'

/*
 * Las capas editables del «Reel de comedia» (Spec 15, S-REE-2, issue 196): su plantilla funde lo que el Editor cambió
 * (`public/edicion.json` → `capas`) con los comentarios y los letreros de su lista (`src/textos.json`), con la regla de
 * las demás plantillas (15.P y la caja de la issue 186): la misma parte común de `edicion.ts`, letra por letra. Cada
 * entrada es una capa del contrato, la misma en la plantilla (`capaDelReel`) y en `scripts/declarar.py`, así que la
 * huella de un cambio cae en ella. Se corre el paso real de la declaración sobre un reel sintético: sin render, sin voz,
 * sin generar nada y sin instalar nada (los módulos son los de la app, enlazados).
 */

const APP = join(import.meta.dirname, '..')
const SKILL = join(APP, 'skills', 'reel-collage')
// La plantilla con la que se hicieron los reels de antes de `escenas.json`: esos proyectos llevan su copia.
const DE_ANTES = join(SKILL, 'reel-de-antes')

type Entrada = {
  id: string
  tipo: string
  desde: number
  hasta: number
  texto: string
  usuario?: string
  hace?: string
  likes?: string
  y?: number
}

// Las entradas de la lista ya en fotogramas (`TEXTOS` de datos.ts): el comentario del gancho, un letrero y otro
// comentario abajo, sin «hace».
const COMENTARIO: Entrada = {
  id: 'comentario',
  tipo: 'tarjeta',
  desde: 0,
  hasta: 60,
  usuario: 'fer.garza_',
  hace: '4 d',
  texto: 'y aquí qué se supone que haces 💀😭',
  likes: '2,318'
}
const LETRERO: Entrada = { id: 'letrero', tipo: 'texto', desde: 15, hasta: 60, texto: '¿QUÉ HARÍAS TÚ?' }
const OTRO: Entrada = {
  id: 'otro',
  tipo: 'tarjeta',
  desde: 150,
  hasta: 201,
  usuario: 'otra.vez',
  hace: '',
  texto: 'ya valió & <todo>',
  likes: '12',
  y: 900
}
const LISTA = [COMENTARIO, LETRERO, OTRO]

/** Lo cambiado de una entrada, con la huella de su capa del estilo (la del servidor, la que escribe al guardar). */
const con = (t: Entrada, cambio: Record<string, unknown>, horizontal = false) => {
  const c = capaDelReel(t, horizontal)
  return { ...cambio, huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1) }
}

test('reel: la parte común de edicion.ts es la de las otras plantillas, letra por letra', () => {
  const INICIO = '// ---- Lo común de las cinco plantillas con capas editables'
  const FIN = '// ---- Fin de lo común'
  const comun = (s: string, casa = 'plantilla') => {
    const fuente = readFileSync(join(APP, 'skills', s, casa, 'src', 'edicion.ts'), 'utf8')
    const i = fuente.indexOf(INICIO)
    const f = fuente.indexOf(FIN)
    assert.ok(i >= 0 && f > i, `${s}: sin las marcas de lo común`)
    return fuente.slice(i, f)
  }
  const reel = comun('reel-collage')
  assert.equal(reel, comun('reel-collage', 'reel-de-antes'))
  for (const s of ['publicidad', 'video-crimen', 'video-top', 'video-politica', 'video-reddit'])
    assert.equal(reel, comun(s), `reel-collage difiere de ${s}`)
})

test('reel: la regla de la plantilla y la del servidor dicen lo mismo (piezas, huella y caja)', () => {
  for (const horizontal of [false, true])
    for (const t of LISTA) {
      const c = capaDelReel(t, horizontal)
      assert.deepEqual(piezasDeLaPlantilla(c.html), piezasDeTexto(c.html))
      assert.equal(huellaDeLaPlantilla(c.pieza, c.html, c.f0, c.f1), huellaDeCapa(c.pieza, c.html, c.f0, c.f1))
    }
  // Los textos de la capa son los de la entrada, en orden; los vacíos no cuentan (como en `declarar.py`).
  assert.deepEqual(piezasDeTexto(capaDelReel(COMENTARIO, false).html), [
    'fer.garza_',
    '4 d',
    'y aquí qué se supone que haces 💀😭',
    '2,318'
  ])
  assert.deepEqual(piezasDeTexto(capaDelReel(OTRO, false).html), ['otra.vez', 'ya valió & <todo>', '12'])
  const textos = [
    'fer.garza_',
    'y aquí qué se supone que haces 💀😭',
    'X'.repeat(60),
    'UNO\nDOS\nTRES',
    'A B '.repeat(40)
  ]
  for (const horizontal of [false, true])
    for (const caja of Object.values(cajasDelReel(horizontal)))
      for (const t of textos) {
        assert.equal(tamDeLaPlantilla(t, caja), tamQueCabe(t, caja))
        assert.equal(cabeEnLaPlantilla(t, caja), cabeEnSuCaja(t, caja))
      }
})

test('reel: cada texto lleva su caja, dentro del cuadro, y la tarjeta y el letrero su lugar', () => {
  for (const horizontal of [false, true]) {
    const cajas = cajasDelReel(horizontal)
    const c = capaDelReel(COMENTARIO, horizontal)
    assert.deepEqual(cajasDePiezas(c.html), [cajas.usuario, cajas.hace, cajas.texto, cajas.likes])
    assert.deepEqual(cajasDePiezas(capaDelReel(LETRERO, horizontal).html), [cajas.letrero])
    for (const caja of Object.values(cajas)) assert.ok(caja.ancho <= (horizontal ? 1920 : 1080))
    // El usuario, la palomita y el «hace» van en un renglón de la columna del texto.
    assert.ok(cajas.usuario.ancho + cajas.hace.ancho < cajas.texto.ancho)
    assert.equal(lugarDe(c.html), horizontal ? 'top:80px' : 'top:300px')
  }
  assert.equal(lugarDe(capaDelReel(OTRO, false).html), 'top:900px')
})

test('reel: la tarjeta cambia cada texto en su sitio, con su letra; el letrero, con sus saltos', () => {
  const r = textosConCapas(
    LISTA,
    {
      capas: {
        comentario: con(COMENTARIO, { textos: [undefined, 7, 'otra <cosa> & "más"', '99k'] }),
        letrero: con(LETRERO, { texto: '¿Y AHORA?\nDILO' })
      }
    },
    201,
    false
  )
  const [c, l, o] = r
  assert.deepEqual(
    [c.usuario, c.hace, c.texto, c.likes, c.desde, c.hasta],
    ['fer.garza_', '4 d', 'otra <cosa> & "más"', '99k', 0, 60]
  )
  // Solo los textos cambiados llevan su letra (la del estilo, si cabe).
  assert.deepEqual(c.letras, { texto: { fontSize: '31px' }, likes: { fontSize: '22px' } })
  assert.equal(l.texto, '¿Y AHORA?\nDILO')
  assert.deepEqual(l.letras, { texto: { fontSize: '44px' } })
  assert.equal(o, OTRO)
})

test('reel: un texto que no cabe baja la letra lo justo, y si ni con la mínima, va recortado en su caja', () => {
  const cajas = cajasDelReel(false)
  // Un comentario de 151 caracteres no cabe en tres renglones con la letra del estilo (31 px), sí con una menor.
  const largo = 'palabra '.repeat(19).trim()
  const r = textosConCapas([COMENTARIO], { capas: { comentario: con(COMENTARIO, { textos: [] }) } }, 201, false)
  assert.equal(r[0], COMENTARIO)
  const achica = textosConCapas(
    [COMENTARIO],
    { capas: { comentario: con(COMENTARIO, { textos: [undefined, undefined, largo] }) } },
    201,
    false
  )[0]
  const tam = tamQueCabe(largo, cajas.texto)
  assert.ok(tam < cajas.texto.tam && cabeEnSuCaja(largo, cajas.texto))
  assert.equal(achica.texto, largo)
  assert.deepEqual(achica.letras, { texto: { fontSize: `${tam}px` } })
  const nunca = textosConCapas(
    [COMENTARIO],
    { capas: { comentario: con(COMENTARIO, { textos: ['u'.repeat(200)] }) } },
    201,
    false
  )[0]
  assert.deepEqual(nunca.letras, {
    usuario: {
      fontSize: `${Math.ceil(cajas.usuario.tam * 0.7)}px`,
      overflow: 'hidden',
      maxWidth: `${cajas.usuario.ancho}px`,
      maxHeight: '1lh',
      display: 'inline-block'
    }
  })
  const letrero = textosConCapas(
    [LETRERO],
    { capas: { letrero: con(LETRERO, { texto: 'NO '.repeat(80) }) } },
    201,
    false
  )[0]
  assert.equal(letrero.letras?.texto?.marginInline, 'auto')
  assert.equal(letrero.letras?.texto?.maxHeight, '2lh')
  // El lugar lo pone el componente: no viaja en la letra.
  assert.equal(letrero.letras?.texto?.top, undefined)
})

test('reel: los tiempos mueven la entrada dentro del reel', () => {
  const r = textosConCapas(
    LISTA,
    { capas: { comentario: con(COMENTARIO, { f0: 6, f1: 75 }), letrero: con(LETRERO, { f1: 40 }) } },
    201,
    false
  )
  assert.deepEqual([r[0].desde, r[0].hasta, r[0].texto, r[0].letras], [6, 75, COMENTARIO.texto, undefined])
  assert.deepEqual([r[1].desde, r[1].hasta], [15, 40])
  assert.equal(r[2], OTRO)
})

test('reel: lo desconocido, mal formado o huérfano se ignora, nunca rompe el render', () => {
  const malos: unknown[] = [
    { capas: { nadie: con(COMENTARIO, { textos: ['X'] }) } },
    { capas: { letrero: con(LETRERO, { texto: 5, textos: 'x', f0: 'a', f1: -3 }) } },
    { capas: { letrero: con(LETRERO, { texto: '   ' }) } },
    { capas: { comentario: con(COMENTARIO, { textos: 'no es lista' }) } },
    { capas: { letrero: con(LETRERO, { f0: 50, f1: 20 }) } },
    { capas: { letrero: con(LETRERO, { f1: 202 }) } },
    { capas: { letrero: con(LETRERO, { f0: 2.5 }) } },
    // Sin huella, con otra, con la de otra entrada o con la del otro formato: no se sabe sobre qué versión se hizo.
    { capas: { letrero: { texto: 'SIN HUELLA' } } },
    { capas: { letrero: { texto: 'OTRA', huella: '00000000' } } },
    { capas: { letrero: con(COMENTARIO, { texto: 'LA DEL COMENTARIO' }) } },
    { capas: { comentario: [1] } },
    { capas: { comentario: null } },
    { capas: [] },
    { capas: 'x' },
    {}
  ]
  for (const ed of malos) {
    const r = textosConCapas(LISTA, ed as never, 201, false)
    for (const [i, t] of r.entries()) assert.equal(t, LISTA[i], JSON.stringify(ed))
  }
  // Rehecha la lista (el letrero ahora dice otra cosa con el mismo id), el cambio viejo no cae en él.
  const ed = { capas: { letrero: con(LETRERO, { texto: 'OTRAS PALABRAS' }) } }
  const otro = { ...LETRERO, texto: '¿Y AHORA QUÉ?' }
  assert.equal(textosConCapas([otro], ed, 201, false)[0], otro)
  // Y un tramo movido de la entrada (el agente cambió su momento) también la hace otra.
  const movido = { ...LETRERO, desde: 20 }
  assert.equal(textosConCapas([movido], ed, 201, false)[0], movido)
})

test('reel: sin `capas` (un reel de antes), las mismas entradas, una por una', () => {
  for (const ed of [{}, { escenas: { gancho: { entrada: 'fundido' } } }]) {
    const r = textosConCapas(LISTA, ed as never, 201, true)
    for (const [i, t] of r.entries()) assert.equal(t, LISTA[i])
  }
  assert.deepEqual(textosConCapas([], { capas: {} }, 201, false), [])
})

test('reel: los tipos de datos.ts y edicion.ts de la plantilla, con el TypeScript de la app y sin instalar nada', () => {
  // Lo demás de la plantilla pide los módulos de Remotion (`comprobar-skills` lo mira con los de un video); estos dos
  // no importan nada de ellos, así que se miran siempre, con la configuración de la plantilla.
  const dir = mkdtempSync(join(tmpdir(), 'hermit-tipos-reel-'))
  try {
    mkdirSync(join(dir, 'src'))
    mkdirSync(join(dir, 'public'))
    for (const n of ['datos.ts', 'edicion.ts', 'textos.json']) cpSync(join(DE_ANTES, 'src', n), join(dir, 'src', n))
    cpSync(join(DE_ANTES, 'voz.json'), join(dir, 'public', 'voz.json'))
    cpSync(join(SKILL, 'plantilla', 'tsconfig.json'), join(dir, 'tsconfig.plantilla.json'))
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({ extends: './tsconfig.plantilla.json', include: ['src/datos.ts', 'src/edicion.ts'] })
    )
    const tsc = join(APP, 'node_modules', 'typescript', 'bin', 'tsc')
    const r = spawnSync(process.execPath, [tsc, '--noEmit', '--pretty', 'false', '-p', 'tsconfig.json'], {
      cwd: dir,
      encoding: 'utf8'
    })
    assert.equal(r.status, 0, r.stdout + r.stderr)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

/* ---------- El paso real de la declaración y el Editor ---------- */

const correr = (prog: string, args: string[], cwd?: string) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, { cwd }, (e, stdout, stderr) =>
      e ? falla(new Error(`${e.message}\n${stderr}`)) : listo(stdout)
    )
  )

/** Una frase de la voz, con sus palabras repartidas a partes iguales en su tramo (segundos). */
function frase(i: number, texto: string, inicio: number, fin: number) {
  const ws = texto.split(' ')
  const d = (fin - inicio) / ws.length
  return { i, texto, inicio, fin, palabras: ws.map((w, k) => ({ w, a: inicio + k * d, b: inicio + (k + 1) * d })) }
}

// 30 fps: «ahora» en el cuadro 15, el gancho acaba en la frase 2 (cuadro 60), la carga en el 150 y el reel dura 6,5 s
// más la cola (201 cuadros): los mismos cuadros de las entradas de arriba.
const VOZ = {
  duracion: 6.5,
  frases: [
    frase(0, 'y ahora', 0, 1),
    frase(1, 'déjenme enseñarles', 1, 2),
    frase(2, 'primero la esperas tranquilo', 2, 3.5),
    frase(3, 'pateas', 3.5, 5),
    frase(4, 'cargas', 5, 6.5)
  ]
}
const LISTA_JSON = [
  { ...COMENTARIO, desde: undefined, hasta: { ini: 2 } },
  { ...LETRERO, desde: { palabra: [0, 'ahora'] }, hasta: { fin: 1 } },
  { ...OTRO, desde: { palabra: [4, 'carga'] }, hasta: undefined }
]

/** Un reel sintético con la plantilla de la skill, su voz medida (sin audio) y su lista, en el formato pedido. */
function reel(trabajo: string, horizontal = false) {
  const dir = join(trabajo, 'reel-prueba')
  mkdirSync(join(dir, 'public'), { recursive: true })
  cpSync(join(DE_ANTES, 'src'), join(dir, 'src'), { recursive: true })
  for (const n of ['package.json', 'tsconfig.json']) cpSync(join(SKILL, 'plantilla', n), join(dir, n))
  symlinkSync(join(APP, 'node_modules'), join(dir, 'node_modules'), 'junction')
  writeFileSync(join(dir, 'public', 'voz.json'), JSON.stringify(VOZ))
  writeFileSync(join(dir, 'src', 'textos.json'), JSON.stringify(LISTA_JSON))
  if (horizontal) {
    const datos = join(dir, 'src', 'datos.ts')
    writeFileSync(datos, readFileSync(datos, 'utf8').replace('FORMATO = "vertical"', 'FORMATO = "horizontal"'))
  }
  return dir
}

/** El paso real de la declaración: `scripts/declarar.py` desde la raíz del proyecto, como lo corre `final.py`. */
async function declarar(dir: string) {
  await correr(rutaPython(), ['-B', '-X', 'utf8', join(SKILL, 'scripts', 'declarar.py')], dir)
  return JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
}

type Capa = { id: string; f0: number; f1: number; html: string; pieza: string; editable?: boolean }

test('reel: declarar.py escribe la misma capa que la plantilla, letra por letra, editable, en los dos formatos', async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-reel-'))
  try {
    for (const horizontal of [false, true]) {
      const doc = await declarar(reel(join(trabajo, String(horizontal)), horizontal))
      assert.equal(doc.ancho > doc.alto, horizontal)
      assert.deepEqual(
        doc.clips,
        LISTA.map((t) => ({ ...capaDelReel(t, horizontal), z: 0, cls: '', style: '' })).map(
          ({ id, f0, f1, z, cls, style, html, pieza, editable }) => ({
            id,
            f0,
            f1,
            z,
            cls,
            style,
            html,
            pieza,
            editable
          })
        )
      )
    }
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('reel: el Editor muestra sus filas editables, guarda un cambio y la plantilla lo dibuja igual', async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-reel-'))
  try {
    const dir = reel(trabajo)
    const doc = await declarar(dir)
    const declaracion = readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')
    const filas = leerDeclaracion(dir)
    assert.ok(filas)
    assert.deepEqual(
      filas.textos.map((t) => [t.id, t.capa ?? 'texto', !!t.editable]),
      [
        ['comentario', 'tarjeta', true],
        ['letrero', 'texto', true],
        ['otro', 'tarjeta', true]
      ]
    )
    const comentario = filas.textos[0]
    assert.deepEqual(comentario.textos, ['fer.garza_', '4 d', 'y aquí qué se supone que haces 💀😭', '2,318'])

    // El Editor cambia el texto del comentario (con un salto de línea) y mueve el letrero.
    const textos = filas.textos.map((t) =>
      t.id === 'comentario'
        ? { ...t, textos: ['fer.garza_', '4 d', 'ok pero\nya en serio', '2,318'] }
        : t.id === 'letrero'
          ? { ...t, desde: 1, hasta: 3 }
          : t
    )
    assert.equal(guardarCapasDelEstilo(dir, textos, filas.subtitulos), true)
    const capas = JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8')).capas
    assert.deepEqual(Object.keys(capas).sort(), ['comentario', 'letrero'])
    assert.equal(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'), declaracion, 'src/edicion.json no cambia')

    // Ida y vuelta: el GET lo muestra cambiado, con la versión del estilo para restaurar.
    const otra = leerDeclaracion(dir)
    assert.ok(otra)
    const c2 = otra.textos.find((t) => t.id === 'comentario')
    assert.equal(c2?.textos?.[2], 'ok pero\nya en serio')
    assert.equal(c2?.estilo?.textos?.[2], 'y aquí qué se supone que haces 💀😭')
    const l2 = otra.textos.find((t) => t.id === 'letrero')
    assert.deepEqual([l2?.desde, l2?.hasta], [1, 3])

    // La plantilla funde lo mismo que guardó el servidor, desde su lista (no desde la declaración).
    const r = textosConCapas(LISTA, { capas }, doc.duracion, false)
    assert.deepEqual([r[0].texto, r[0].letras], ['ok pero\nya en serio', { texto: { fontSize: '31px' } }])
    assert.deepEqual([r[1].desde, r[1].hasta, r[1].texto], [30, 90, LETRERO.texto])
    assert.equal(r[2], OTRO)
    // Y la de la declaración da lo mismo con `conCapas` (la huella es la de la capa declarada).
    const clips = conCapas(doc.clips as Capa[], { capas }, doc.duracion).clips
    assert.match(clips[0].html, /<p [^>]*class="texto"[^>]*>ok pero<br>ya en serio<\/p>/)

    // Un texto que no cabe ni con la letra mínima: el GET lo avisa.
    const largo = filas.textos.map((t) =>
      t.id === 'letrero' ? { ...t, texto: 'ESTE LETRERO ES DEMASIADO LARGO '.repeat(6) } : t
    )
    assert.equal(guardarCapasDelEstilo(dir, largo, filas.subtitulos), true)
    const aviso = leerDeclaracion(dir)?.textos.find((t) => t.id === 'letrero')
    assert.equal(aviso?.noCabe, true)
    assert.equal(aviso?.lugar, 'top:300px')

    // Restaurado todo, el cambio sale.
    assert.equal(guardarCapasDelEstilo(dir, filas.textos, filas.subtitulos), true)
    assert.equal(JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8')).capas, undefined)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('reel: una declaración de antes (sin la marca `editable`) se abre de solo lectura, aunque haya `capas`', async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-reel-'))
  try {
    const dir = reel(trabajo)
    const doc = await declarar(dir)
    const viejas = (doc.clips as Capa[]).map(({ editable: _, ...c }) => c)
    writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify({ ...doc, clips: viejas }))
    writeFileSync(
      join(dir, 'public', 'edicion.json'),
      JSON.stringify({ capas: { letrero: con(LETRERO, { texto: 'NO VA' }) } })
    )
    const filas = leerDeclaracion(dir)
    assert.ok(filas)
    assert.ok(filas.textos.every((t) => !t.editable && t.texto !== 'NO VA'))
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})
