import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  cabeEnSuCaja as cabeEnElServidor,
  huellaDeCapa,
  piezasDeTexto,
  tamQueCabe as tamDelServidor
} from '../shared/recortes.ts'
import { restaurarCapa } from '../shared/recortes-acciones.ts'
import {
  cabeEnSuCaja,
  conCapas,
  corrimiento,
  esSalida,
  huellaDeCapa as huellaDeLaPlantilla,
  leerCaja,
  piezasDeTexto as piezasDeLaPlantilla,
  tamQueCabe
} from '../skills/video-documental/plantilla/src/edicion.ts'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Las capas editables de «Documental» (Spec 15, S-DOC-2, issue 194): lo mismo que la 15.P hizo en Publicidad y S-CRI-2
 * en Crimen. La plantilla funde lo que el Editor cambió (`public/edicion.json` → `capas`) con su composición
 * (`conCapas`, en `plantilla/src/edicion.ts`), y el director declara editables la palabra grande (`texto`) y cada línea
 * de subtítulos (`subtitulo`), cada una con su caja (#186). La cita tecleada sigue siendo un adorno. Las líneas medidas
 * palabra a palabra (`subtitulos[]`) son las de sus capas: el GET las da editables.
 */

const APP = join(import.meta.dirname, '..')
const SKILL = join(APP, 'skills', 'video-documental')

type Capa = { id: string; f0: number; f1: number; html: string; pieza: string; editable?: boolean; z: number }
const capa = (id: string, f0: number, f1: number, html: string, pieza: string, editable = true): Capa => ({
  id,
  f0,
  f1,
  html,
  pieza,
  z: 1,
  ...(editable ? { editable: true } : {})
})

// Las capas como las escribe el director: la palabra grande (un texto en su caja, centrada), una foto (material: no
// se edita), una línea de subtítulos (una pieza por palabra, cada una encendida en su inicio) y la cita tecleada (un
// adorno: cada letra en su pieza).
const PALABRA = capa(
  'c1',
  0,
  45,
  '<div style="position:absolute;left:0;top:540px;width:1920px;height:0;display:flex;justify-content:center;' +
    'align-items:center;transform:translateX(0px)"><div id="k1" class="ev1-key" style="font-size:150px;"' +
    ' data-caja="1728 150 0.56 1">mundo</div></div>',
  'texto'
)
const FOTO = capa(
  'c2',
  0,
  90,
  '<div class="ev1-fill"><img src="assets/m/a.jpg" class="ev1-fill"></div>',
  'material',
  false
)
const LINEA = capa(
  'c3',
  10,
  40,
  '<div class="ev1-cap" style="" data-caja="1740 62 0.58 1"><span id="w4" class="w">esto</span>' +
    '<span id="w5" class="w">es</span><span id="w6" class="w">el</span></div>',
  'subtitulo'
)
const CITA = capa(
  'c7',
  60,
  90,
  '<div class="ev1-type"><span>U</span><span>n</span><span>a</span></div>',
  'adorno',
  false
)
const CLIPS = [PALABRA, FOTO, LINEA, CITA]

/** Lo cambiado de una capa, con la huella de la versión del estilo sobre la que se hizo. */
const con = (c: Capa, cambio: Record<string, unknown>) => ({
  ...cambio,
  huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1)
})

test('documental: la palabra grande cambia en su sitio, con su HTML y su caja intactos', () => {
  const { clips, corridas } = conCapas(CLIPS, { capas: { c1: con(PALABRA, { texto: 'todo & <nada>' }) } }, 90)
  assert.deepEqual(piezasDeLaPlantilla(clips[0].html), ['todo & <nada>'])
  assert.match(clips[0].html, /data-caja="1728 150 0\.56 1">todo &amp; &lt;nada&gt;<\/div>/)
  assert.deepEqual(corridas, {})
  assert.equal(clips[1], FOTO)
  assert.equal(clips[2], LINEA)
  assert.equal(clips[3], CITA)
  // Lo que no es texto deja el del estilo.
  for (const texto of [7, '   ', null]) {
    const r = conCapas(CLIPS, { capas: { c1: con(PALABRA, { texto }) } }, 90).clips[0]
    assert.equal(r, PALABRA, JSON.stringify(texto))
  }
})

test('documental: una línea de subtítulos cambiada lleva una palabra por pieza, y las de más en copias de la última', () => {
  const misma = conCapas(CLIPS, { capas: { c3: con(LINEA, { texto: 'esto fue el' }) } }, 90).clips[2]
  assert.deepEqual(piezasDeLaPlantilla(misma.html), ['esto', 'fue', 'el'])
  assert.match(misma.html, /<span id="w5" class="w">fue<\/span>/)
  // Con más palabras, cada una en su copia de la última pieza (`data-de`), que la composición enciende con ella.
  const larga = conCapas(CLIPS, { capas: { c3: con(LINEA, { texto: '  esto  es el mundo\nentero ' }) } }, 90).clips[2]
  assert.deepEqual(piezasDeLaPlantilla(larga.html), ['esto', 'es', 'el', 'mundo', 'entero'])
  assert.match(larga.html, /<span id="w6-2" data-de="w6" class="w">mundo<\/span>/)
  assert.doesNotMatch(larga.html, /<br>/)
  // Menos palabras que piezas: las que faltan quedan vacías.
  const menos = conCapas(CLIPS, { capas: { c3: con(LINEA, { texto: 'nada' }) } }, 90).clips[2]
  assert.deepEqual(piezasDeLaPlantilla(menos.html), ['nada'])
})

test('documental: los tiempos mueven la palabra y la línea, y dicen cuánto se corre su animación', () => {
  const { clips, corridas, finales } = conCapas(
    CLIPS,
    { capas: { c1: con(PALABRA, { f0: 5, f1: 50 }), c3: con(LINEA, { f1: 30 }) } },
    90
  )
  assert.deepEqual([clips[0].f0, clips[0].f1], [5, 50])
  assert.deepEqual([clips[2].f0, clips[2].f1], [10, 30])
  assert.deepEqual(corridas, { c1: 5 })
  assert.deepEqual(finales, { c1: 5, c3: -10 })
  // La entrada de la palabra (su desenfoque) y el encendido de cada palabra van con el inicio; no son salidas.
  const entrada = { opacity: 1, filter: 'blur(0px)', scale: 1, duration: 0.2 }
  assert.equal(esSalida(entrada), false)
  assert.equal(corrimiento(entrada, 'c1', { corridas, finales }), 5)
  assert.equal(corrimiento({ opacity: 1 }, 'c3', { corridas, finales }), 0)
  // Un tramo que sale del video o se da vuelta no vale.
  for (const malo of [{ f0: 50, f1: 40 }, { f0: 0, f1: 91 }, { f0: -1 }, { f0: 2.5 }, { f0: '3' }]) {
    const r = conCapas(CLIPS, { capas: { c1: con(PALABRA, malo) } }, 90)
    assert.equal(r.clips[0], PALABRA, JSON.stringify(malo))
    assert.deepEqual([r.corridas, r.finales], [{}, {}])
  }
})

test('documental: lo desconocido, mal formado, sin la marca o huérfano no se aplica', () => {
  const malos: unknown[] = [
    { capas: { c9: con(PALABRA, { texto: 'NO EXISTE' }) } },
    { capas: { c2: con(FOTO, { texto: 'EL MATERIAL NO SE EDITA', f0: 50 }) } },
    { capas: { c7: con(CITA, { texto: 'LA CITA NO SE EDITA' }) } },
    { capas: { c1: { texto: 'SIN HUELLA' } } },
    { capas: { c1: { texto: 'OTRA', huella: 'x' } } },
    { capas: { c1: { texto: 'OTRA', huella: 5 } } },
    { capas: { c1: con(LINEA, { texto: 'LA DE OTRA CAPA' }) } },
    { capas: { c3: con(LINEA, { texto: 5, textos: 'x', f1: '9' }) } },
    { capas: { c1: [1, 2] } },
    { capas: { c1: null } },
    { capas: { toString: con(PALABRA, { texto: 'X' }) } },
    { capas: [] },
    { capas: 'x' },
    {}
  ]
  for (const ed of malos) {
    const r = conCapas(CLIPS, ed as never, 90)
    for (const [i, c] of r.clips.entries()) assert.equal(c, CLIPS[i], JSON.stringify(ed))
    assert.deepEqual([r.corridas, r.finales], [{}, {}])
  }
  // La declaración rehecha: `c1` ya es otra palabra y el cambio viejo no cae en ella.
  const otra = capa('c1', 0, 45, '<div class="ev1-key">otra</div>', 'texto')
  assert.equal(conCapas([otra], { capas: { c1: con(PALABRA, { texto: 'VIEJO' }) } }, 90).clips[0], otra)
})

test('documental: un proyecto viejo (sin `capas` ni la marca) da a la plantilla las mismas capas, una por una', () => {
  const viejas = CLIPS.map(({ editable, ...c }) => c)
  for (const clips of [CLIPS, viejas]) {
    const r = conCapas(clips, { escenas: { Hola: { entrada: 'fundido' } } }, 90)
    for (const [i, c] of r.clips.entries()) assert.equal(c, clips[i])
    assert.deepEqual(r.corridas, {})
  }
  const r = conCapas(viejas, { capas: { c1: con(PALABRA, { texto: 'NUEVO' }) } }, 90)
  for (const [i, c] of r.clips.entries()) assert.equal(c, viejas[i])
})

/* ---------- Lo común: igual que en las otras cinco plantillas y que el servidor ---------- */

const INICIO = '// ---- Lo común de las cinco plantillas con capas editables'
const FIN = '// ---- Fin de lo común'
const CON_CAPAS = ['publicidad', 'video-crimen', 'video-top', 'video-politica', 'video-reddit', 'video-documental']

test('documental: lo común de su `edicion.ts` es el de las otras cinco plantillas, letra por letra', () => {
  const comunes = CON_CAPAS.map((s) => {
    const fuente = readFileSync(join(APP, 'skills', s, 'plantilla', 'src', 'edicion.ts'), 'utf8')
    const i = fuente.indexOf(INICIO)
    const f = fuente.indexOf(FIN)
    assert.ok(i >= 0 && f > i, `${s}: sin las marcas de lo común`)
    return fuente.slice(i, f)
  })
  for (const [k, c] of comunes.entries()) assert.equal(c, comunes[0], `${CON_CAPAS[k]} difiere de ${CON_CAPAS[0]}`)
})

test('documental: las piezas, la huella y la medida de la plantilla son las del servidor', () => {
  for (const html of [
    ...CLIPS.map((c) => c.html),
    '<div class="ev1-key">DON&#x27;T &amp; GO</div>',
    '<div>A&nbsp;B</div><div>&quot;C&quot; &#39;D&#39; &#233;</div>',
    ''
  ])
    assert.deepEqual(piezasDeLaPlantilla(html), piezasDeTexto(html), html)
  const casos: [unknown, unknown, unknown, unknown][] = [
    ...CLIPS.map((c): [unknown, unknown, unknown, unknown] => [c.pieza, c.html, c.f0, c.f1]),
    ['texto', '<div>ÑANDÚ &amp; 🦜</div>', 0, 1],
    [undefined, undefined, undefined, undefined]
  ]
  for (const c of casos) assert.equal(huellaDeLaPlantilla(...c), huellaDeCapa(...c), JSON.stringify(c))
  for (const v of ['1728 150 0.56 1', '1740 62 0.58 1', '900 78 0.5 1', '972 560 0.68 1']) {
    const caja = leerCaja(v)
    assert.ok(caja, v)
    for (const texto of ['mundo', 'la empresa más grande', 'UNA PALABRA LARGUÍSIMA QUE NO CABE EN NINGÚN LADO', 'a\nb'])
      assert.deepEqual(
        [tamQueCabe(texto, caja), cabeEnSuCaja(texto, caja)],
        [tamDelServidor(texto, caja), cabeEnElServidor(texto, caja)],
        `${v}: ${texto}`
      )
  }
})

/* ---------- El director de verdad ---------- */

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const conNumpy = spawnSync(rutaPython(), ['-I', '-c', 'import numpy']).status === 0
const falta = !hayFfmpeg ? 'sin FFmpeg' : !conNumpy ? 'sin Python con numpy' : false

const correr = (prog: string, args: string[]) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, (e, stdout, stderr) => (e ? falla(new Error(`${e.message}\n${stderr}`)) : listo(stdout)))
  )

test('documental: el ancho de cada letra del estilo sale de `declaracion.EM`, sin copia propia', () => {
  const programa = [
    'import json, os, sys',
    'skill = sys.argv[1]',
    'sys.path.insert(0, os.path.join(skill, "components"))',
    'import ev1_devices',
    'import declaracion',
    'print(json.dumps({"em": ev1_devices._EM, "fuente": ev1_devices._FUENTE, "tabla": declaracion.EM}))',
    ''
  ].join('\n')
  const r = spawnSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', programa, SKILL], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  const { em, fuente, tabla } = JSON.parse(r.stdout) as {
    em: Record<string, number>
    fuente: Record<string, string>
    tabla: Record<string, number>
  }
  // Cada ancho es el de la tabla, por el nombre de su fuente; y son los de siempre.
  for (const [tipo, f] of Object.entries(fuente)) assert.equal(em[tipo], tabla[f], tipo)
  assert.deepEqual(em, { key: 0.56, title: 0.5, shock: 0.74, mega: 0.68, slap: 0.72 })
  // Ni el director ni los dispositivos guardan un ancho a mano.
  const devices = readFileSync(join(SKILL, 'components', 'ev1_devices.py'), 'utf8')
  assert.match(devices, /_EM = \{k: declaracion\.EM\[f\] for k, f in _FUENTE\.items\(\)\}/)
  const director = readFileSync(join(SKILL, 'components', 'director.py'), 'utf8')
  assert.doesNotMatch(director, /\* 0\.68\b/)
})

/** El lector de efectos y `cv2`, si el Python de la prueba no los trae (como en `declaracion-documental.test.ts`). */
const SUPLENTES = {
  'soundfile.py': [
    'import wave',
    'import numpy as np',
    '',
    '',
    "def read(ruta, dtype='float32', always_2d=False):",
    '    with wave.open(str(ruta)) as w:',
    '        n, sr = w.getnchannels(), w.getframerate()',
    '        assert w.getsampwidth() == 2, ruta',
    "        x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float32) / 32768",
    '    x = x.reshape(-1, n)',
    '    return (x if always_2d or n > 1 else x[:, 0]), sr',
    ''
  ].join('\n'),
  'cv2.py': ''
}

/** La grabación: once palabras en cuatro segundos y medio. */
const PALABRAS = [
  ['Hola,', 0.1, 0.5],
  ['esto', 0.7, 0.95],
  ['es', 1.0, 1.1],
  ['el', 1.15, 1.25],
  ['mundo', 1.3, 1.7],
  ['entero.', 1.75, 2.2],
  ['Nada', 2.5, 2.9],
  ['más', 3.0, 3.3],
  ['dice', 3.5, 3.8],
  ['la', 3.85, 3.95],
  ['cita.', 4.0, 4.4]
].map(([w, s, e]) => ({ w, s, e }))

/** Qué se ve en cada palabra: la cara, una foto con la palabra grande, un negro y la cita tecleada. */
const MOMENTOS = {
  titulo: 'Prueba',
  material: { foto: { foto: 'https://ejemplo.invalid/a.jpg' } },
  momentos: [
    { palabra: 'Hola', ve: 'cara' },
    { palabra: 'esto', ve: 'foto', grande: { texto: 'mundo', tipo: 'clave' } },
    { palabra: 'Nada', ve: 'negro' },
    { palabra: 'dice', ve: 'maquina', texto: 'Una cita\nreal' }
  ]
}
const HECHO = { foto: { tipo: 'foto', lleno: 'assets/m/a.jpg', luz: 0.3 } }

/** Un proyecto de «Documental» con la voz, una foto y los tokens, y su MP4 terminado en `out/`. */
async function proyecto(trabajo: string) {
  const dir = join(trabajo, 'documental-caso')
  for (const d of ['public/assets/media', 'public/assets/m', 'public/assets/ev1', 'work/tx', 'src', 'out', 'shim'])
    mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'public/assets/ev1/tokens.css'), readFileSync(join(SKILL, 'assets', 'tokens.css')))
  writeFileSync(join(dir, 'work/tx/words.json'), JSON.stringify(PALABRAS))
  for (const [n, t] of Object.entries(SUPLENTES)) writeFileSync(join(dir, 'shim', n), t)
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=6'],
    ...['-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', join(dir, 'public/assets/media/vo.wav')]
  ])
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=64x36', '-frames:v', '1'],
    join(dir, 'public/assets/m/a.jpg')
  ])
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=64x36:r=30:d=5.5'],
    ...['-f', 'lavfi', '-i', 'sine=duration=5.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac'],
    ...['-shortest', join(dir, 'out', 'final.mp4')]
  ])
  return dir
}

type Doc = {
  ancho: number
  duracion: number
  fps: number
  js: string
  clips: Capa[]
  videos: (Omit<Capa, 'html'> & { src: string })[]
  subtitulos?: { id: string; texto: string; inicio: number; fin: number }[]
}

/**
 * El paso de la edición de `hacer.py`, de verdad y sin render: `director.plan` y `director.armar`. Con
 * `editables: false`, el `Comp` de los dispositivos va sin la marca, como antes de esta issue.
 */
async function armar(dir: string, { editables = true } = {}) {
  const programa = [
    'import json, os, sys',
    'skill, dir = sys.argv[1], sys.argv[2]',
    'os.chdir(dir)',
    'for m in ("soundfile", "cv2"):',
    '    try:',
    '        __import__(m)',
    '    except ImportError:',
    '        sys.path.append(os.path.join(dir, "shim"))',
    'sys.path.insert(0, os.path.join(skill, "components"))',
    'import director, ev1_devices',
    'class SinMarca(ev1_devices.Comp):',
    '    def __init__(self, *a, **k):',
    '        super().__init__(*a, **{**k, "editables": False})',
    'if sys.argv[5] == "no":',
    '    director.Comp = SinMarca',
    'm = json.loads(sys.argv[3]); hecho = json.loads(sys.argv[4])',
    'words = director.despegar(json.load(open("work/tx/words.json", encoding="utf-8")))',
    'director.armar(m, words, hecho, director.plan(m, words))',
    ''
  ].join('\n')
  await correr(rutaPython(), [
    ...['-I', '-B', '-X', 'utf8', '-c', programa, SKILL, dir],
    ...[JSON.stringify(MOMENTOS), JSON.stringify(HECHO), editables ? 'si' : 'no']
  ])
  return JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')) as Doc
}

test('documental: el director declara editables la palabra grande y los subtítulos; la cita y el material no', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-doc-'))
  try {
    const doc = await armar(await proyecto(trabajo))
    for (const c of doc.clips) {
      const debe = c.pieza === 'texto' || c.pieza === 'subtitulo'
      assert.equal(!!c.editable, debe, `${c.id} (${c.pieza})`)
    }
    assert.ok(doc.clips.some((c) => c.editable && c.pieza === 'texto' && />mundo</.test(c.html)))
    assert.equal(doc.clips.filter((c) => c.editable && c.pieza === 'subtitulo').length, 3)
    assert.ok(doc.clips.some((c) => !c.editable && c.pieza === 'adorno' && c.html.includes('ev1-cursor')))
    assert.ok(doc.videos.every((v) => !v.editable))
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('documental: sin la marca, el director da lo mismo que con ella, salvo la marca y las cajas', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-doc-'))
  try {
    // El mismo proyecto, armado sin la marca y luego con ella.
    const dir = await proyecto(trabajo)
    const sinMarca = await armar(dir, { editables: false })
    const conMarca = await armar(dir)
    assert.doesNotMatch(JSON.stringify(sinMarca), /"editable"|data-caja/)
    assert.match(JSON.stringify(conMarca), /data-caja/)
    const limpio = (d: Doc) =>
      JSON.parse(JSON.stringify(d).replace(/ data-caja=\\"[^"\\]*\\"/g, ''), (k, v) =>
        k === 'editable' ? undefined : v
      )
    // El audio lleva la hora de su archivo (`?v=`): no es de la edición.
    const sinHora = (d: Doc) => ({ ...limpio(d), audio: null })
    assert.deepEqual(sinHora(conMarca), sinHora(sinMarca))
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

/** Los textos visibles de un HTML que no van dentro de un elemento con su caja (`data-caja`). */
function sinCaja(html: string): string[] {
  const pila: boolean[] = []
  const fuera: string[] = []
  for (const t of html.split(/(<[^>]*>)/)) {
    if (t.startsWith('</')) pila.pop()
    else if (t.startsWith('<')) {
      if (!t.endsWith('/>') && !/^<(br|img|hr)\b/i.test(t)) pila.push(/\sdata-caja="/.test(t))
    } else if (t.trim() && !pila.includes(true)) fuera.push(t.trim())
  }
  return fuera
}

/** Cada caja de un HTML, con la letra que lleva su elemento (NaN si la toma de su clase). */
const cajasDe = (html: string) =>
  [...html.matchAll(/<[^>]*\sdata-caja="([^"]*)"[^>]*>/g)].map(([tag, v]) => ({
    caja: leerCaja(v),
    tam: Number(/font-size:(\d+(?:\.\d+)?)px/.exec(tag)?.[1])
  }))

/** Las animaciones de la línea de GSAP que escribió el director, sin GSAP. */
function animaciones(js: string) {
  const tws: { sel: string; vars: Record<string, unknown>; t: number }[] = []
  const tl = {
    to: (sel: string, vars: Record<string, unknown>, t: number) => tws.push({ sel, vars, t }),
    set: (sel: string, vars: Record<string, unknown>, t: number) => tws.push({ sel, vars, t }),
    fromTo: (sel: string, desde: unknown, vars: Record<string, unknown>, t: number) =>
      tws.push({ sel, vars: { ...vars, startAt: desde }, t })
  }
  new Function('gsap', 'tl', js)({}, tl)
  return tws
}

test('documental: cada texto editable va en su caja, uno mucho más largo cabe o se marca, y ninguna capa tiene salida', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-doc-'))
  try {
    const doc = await armar(await proyecto(trabajo))
    const largo = 'ESTE ES UN TEXTO MUCHO MÁS LARGO QUE EL QUE ESCRIBIÓ EL DIRECTOR PARA ESTA CAPA DEL VIDEO'
    const editables = doc.clips.filter((c) => c.editable)
    let achicadas = 0
    for (const c of editables) {
      assert.deepEqual(sinCaja(c.html), [], `${c.id}: textos sin caja`)
      const antes = cajasDe(c.html)
      assert.equal(antes.length, 1, `${c.id}: una caja`)
      for (const { caja } of antes) assert.ok(caja && caja.ancho <= doc.ancho, `${c.id}: caja fuera del cuadro`)
      const r = conCapas(doc.clips, { capas: { [c.id]: con(c, { texto: largo }) } }, doc.duracion).clips.find(
        (x) => x.id === c.id
      )
      assert.ok(r)
      for (const { caja, tam } of cajasDe(r.html)) {
        assert.ok(caja && tam <= caja.tam, `${c.id}: ${tam} pasa la letra del estilo`)
        assert.equal(tam, tamQueCabe(largo, caja), c.id)
        if (!cabeEnSuCaja(largo, caja)) {
          assert.equal(tam, Math.ceil(caja.tam * 0.7), c.id)
          assert.match(r.html, /data-no-cabe/, c.id)
        }
        if (tam < caja.tam) achicadas++
      }
    }
    assert.ok(achicadas >= 2)
    // La palabra grande: el ancho que le deja el director (el 90 % del cuadro), la letra que pidió y la de Arimo.
    const palabra = editables.find((c) => c.pieza === 'texto')
    assert.deepEqual(palabra && cajasDe(palabra.html)[0].caja, { ancho: 1728, tam: 150, em: 0.56, renglones: 1 })
    // Una línea de subtítulos: un renglón, entre los márgenes, con la letra del estilo (62 px, o 78 en cursiva).
    for (const c of editables.filter((c) => c.pieza === 'subtitulo')) {
      const caja = cajasDe(c.html)[0].caja
      assert.ok(caja && caja.renglones === 1 && caja.ancho === 1740 && [62, 78].includes(caja.tam), c.id)
    }
    // Ninguna animación de una capa editable la apaga: alargarla o acortarla no corre nada.
    const tws = animaciones(doc.js)
    for (const c of editables) {
      const ids = new Set([c.id, ...[...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])])
      const suyas = tws.filter((a) => ids.has(a.sel.split(/[\s,.:[]/)[0].slice(1)))
      assert.ok(suyas.length, `${c.id}: sin animaciones`)
      for (const a of suyas) assert.equal(esSalida(a.vars), false, `${c.id}: ${a.sel} es una salida`)
    }
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

/* ---------- El GET y el guardado del Editor ---------- */

/** La API del Editor sobre `trabajo`, con la card de «Documental» (sin `final.py`: no dibuja). */
async function apiDelEditor(trabajo: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-doc-'))
  mkdirSync(join(app, 'skills', 'video-base', 'scripts'), { recursive: true })
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'video-documental')
  assert.ok(card, 'video-documental')
  const { api } = apiRecortes(
    app,
    () => [{ ...card, cwd: trabajo }],
    {} as Sessions,
    () => false,
    () => '',
    undefined,
    { finalDe: () => undefined }
  )
  const servidor = createServer(async (req, res) => {
    if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
  })
  const base = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  return {
    get: async (dir: string) => (await fetch(`${base}/api/recortes?proyecto=${encodeURIComponent(dir)}`)).json(),
    guardar: async (dir: string, textos: unknown[], subtitulos: unknown[]) => {
      const r = await fetch(`${base}/api/recortes`, {
        method: 'POST',
        body: JSON.stringify({ proyecto: dir, recortes: { version: 2, clips: {}, textos, subtitulos } })
      })
      assert.equal(r.status, 200, await r.text())
    },
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

type Fila = { id: string; capa?: string; texto: string; desde: number; hasta: number; editable?: boolean }
type Palabra = { t: string; s: number; e: number }
type Linea = {
  id: string
  texto: string
  inicio: number
  fin: number
  editable?: boolean
  noCabe?: boolean
  palabras?: Palabra[]
  estilo?: { texto: string; inicio: number; fin: number }
}

test('documental: el GET trae la palabra y los subtítulos editables, y lo guardado vuelve y se restaura', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-doc-'))
  const p = await apiDelEditor(trabajo)
  try {
    const dir = await proyecto(trabajo)
    const doc = await armar(dir)
    const declaracion = join(dir, 'src', 'edicion.json')
    const antes = readFileSync(declaracion, 'utf8')
    const d = await p.get(dir)
    assert.equal(d.modo, 'post')
    const palabra = doc.clips.find((c) => c.pieza === 'texto')
    assert.ok(palabra)
    // La palabra es editable; el material no.
    for (const t of d.textos as Fila[]) assert.equal(!!t.editable, t.id === palabra.id, `${t.id} ${t.texto}`)
    assert.equal((d.textos as Fila[]).find((t) => t.id === palabra.id)?.texto, 'mundo')
    // Cada línea medida es la de su capa: editable, con su texto y el tramo de su capa (el que se guarda y se mueve),
    // y con sus palabras medidas.
    const subs = d.subtitulos as Linea[]
    const seg = (f: number) => Math.round((f / 30) * 100) / 100
    assert.deepEqual(
      subs.map((s) => [s.id, s.texto, s.inicio, s.fin, !!s.editable]),
      (doc.subtitulos ?? []).map((l) => {
        const c = doc.clips.find((x) => x.id === l.id)
        return [l.id, l.texto, seg(c?.f0 ?? -1), seg(c?.f1 ?? -1), true]
      })
    )
    for (const [i, s] of subs.entries()) {
      assert.deepEqual(s.palabras, (doc.subtitulos?.[i] as { palabras?: unknown } | undefined)?.palabras, s.id)
      assert.deepEqual(s.estilo, { texto: s.texto, inicio: s.inicio, fin: s.fin })
    }
    const [hola, linea] = subs
    // La palabra con otro texto y movida, una línea con otras palabras y otra solo movida.
    await p.guardar(
      dir,
      (d.textos as Fila[]).map((t) => (t.id === palabra.id ? { ...t, texto: 'todo', desde: t.desde + 0.5 } : t)),
      subs.map((s) =>
        s.id === linea.id ? { ...s, texto: 'esto fue el mundo' } : s.id === hola.id ? { ...s, fin: s.fin + 0.1 } : s
      )
    )
    const capaDe = (id: string) => {
      const c = doc.clips.find((x) => x.id === id)
      assert.ok(c, id)
      return c
    }
    const edicion = join(dir, 'public', 'edicion.json')
    const guardado = JSON.parse(readFileSync(edicion, 'utf8'))
    assert.deepEqual(Object.keys(guardado.capas).sort(), [palabra.id, hola.id, linea.id].sort())
    assert.deepEqual(guardado.capas[palabra.id], con(palabra, { texto: 'todo', f0: palabra.f0 + 15 }))
    assert.deepEqual(guardado.capas[linea.id], con(capaDe(linea.id), { texto: 'esto fue el mundo' }))
    assert.equal(readFileSync(declaracion, 'utf8'), antes, 'src/edicion.json no cambia')
    // Lo que el GET devuelve es lo que la plantilla dibujará con esa edición.
    const d2 = await p.get(dir)
    const fundidas = conCapas(doc.clips, guardado, doc.duracion).clips
    const p2 = (d2.textos as Fila[]).find((t) => t.id === palabra.id)
    const fp = fundidas.find((c) => c.id === palabra.id)
    assert.deepEqual([p2?.texto, piezasDeLaPlantilla(fp?.html ?? '')], ['todo', ['todo']])
    assert.equal(fp?.f0, palabra.f0 + 15)
    const subs2 = d2.subtitulos as Linea[]
    const l2 = subs2.find((s) => s.id === linea.id)
    assert.equal(l2?.texto, 'esto fue el mundo')
    assert.equal(piezasDeLaPlantilla(fundidas.find((c) => c.id === linea.id)?.html ?? '').join(' '), l2?.texto)
    // Las palabras medidas ya no son las de una línea cambiada (otro texto u otro tramo); las de las demás se quedan.
    const h2 = subs2.find((s) => s.id === hola.id)
    assert.ok(h2 && h2.fin > hola.fin, 'la línea movida')
    assert.deepEqual([l2?.palabras, h2?.palabras], [undefined, undefined])
    assert.deepEqual(subs2[2].palabras, subs[2].palabras)
    // «Restaurar la del estilo» en las tres, como el Editor: la edición queda sin `capas`, y las palabras vuelven.
    let restaurado = { textos: d2.textos, subtitulos: d2.subtitulos }
    for (const id of [palabra.id, hola.id, linea.id]) restaurado = restaurarCapa(restaurado, id)
    await p.guardar(dir, restaurado.textos ?? [], restaurado.subtitulos ?? [])
    assert.deepEqual(JSON.parse(readFileSync(edicion, 'utf8')), {})
    assert.equal(readFileSync(declaracion, 'utf8'), antes, 'src/edicion.json no cambia')
    assert.deepEqual((await p.get(dir)).subtitulos, d.subtitulos)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('documental: guardar las filas sin tocarlas no escribe cambios, y la plantilla dibuja lo mismo', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-doc-'))
  const p = await apiDelEditor(trabajo)
  try {
    const dir = await proyecto(trabajo)
    const doc = await armar(dir)
    const d = await p.get(dir)
    await p.guardar(dir, d.textos, d.subtitulos)
    // Una línea medida trae el tramo de su capa: si trajera el de sus palabras, guardarla tal cual la recortaría.
    const edicion = join(dir, 'public', 'edicion.json')
    const capas = existsSync(edicion) ? JSON.parse(readFileSync(edicion, 'utf8')).capas : undefined
    assert.equal(capas, undefined)
    const r = conCapas(doc.clips, { capas }, doc.duracion)
    for (const [i, c] of r.clips.entries()) assert.equal(c, doc.clips[i])
    assert.deepEqual([r.corridas, r.finales], [{}, {}])
    // La `huella` sí es otra: el primer guardado crea `recortes.json`.
    assert.deepEqual({ ...(await p.get(dir)), huella: d.huella }, d)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('documental: el GET marca la línea que no cabe ni en la letra mínima, como la plantilla', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-doc-'))
  const p = await apiDelEditor(trabajo)
  try {
    const dir = await proyecto(trabajo)
    const doc = await armar(dir)
    const d = await p.get(dir)
    for (const f of [...d.textos, ...d.subtitulos].filter((f: { editable?: boolean }) => f.editable)) {
      assert.equal(f.noCabe, undefined, f.id)
      assert.ok(Array.isArray(f.cajas) && f.cajas.some(Boolean), f.id)
    }
    await p.guardar(
      dir,
      d.textos,
      (d.subtitulos as Linea[]).map((s, i) =>
        i === 1 ? { ...s, texto: 'esto es el mundo entero y nadie lo vio venir desde el principio de la historia' } : s
      )
    )
    const d2 = await p.get(dir)
    const capas = JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8')).capas
    const fundidas = conCapas(doc.clips, { capas }, doc.duracion).clips
    for (const f of [...d2.textos, ...d2.subtitulos].filter((f: { editable?: boolean }) => f.editable)) {
      const c = fundidas.find((c) => c.id === f.id)
      assert.equal(!!f.noCabe, /data-no-cabe/.test(c?.html ?? ''), f.id)
    }
    assert.equal((d2.subtitulos as Linea[])[1].noCabe, true)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('documental: un proyecto de antes (sin la marca) se abre como antes, de solo lectura y con sus palabras', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-doc-'))
  const p = await apiDelEditor(trabajo)
  try {
    const dir = await proyecto(trabajo)
    const declaracion = join(dir, 'src', 'edicion.json')
    const doc = await armar(dir, { editables: false })
    const d = await p.get(dir)
    assert.ok([...d.textos, ...d.subtitulos].every((t: Fila) => !t.editable))
    assert.deepEqual(
      (d.subtitulos as Linea[]).map((s) => Object.keys(s).sort()),
      (doc.subtitulos ?? []).map(() => ['fin', 'id', 'inicio', 'palabras', 'ref', 'texto'])
    )
    // Guardar no escribe capas: el estilo de antes no las lee.
    await p.guardar(
      dir,
      (d.textos as Fila[]).map((t) => ({ ...t, texto: 'otro' })),
      d.subtitulos
    )
    assert.ok(!existsSync(join(dir, 'public', 'edicion.json')))
    assert.deepEqual(JSON.parse(readFileSync(declaracion, 'utf8')), doc)
    const r = conCapas(doc.clips, {}, doc.duracion)
    for (const [i, c] of r.clips.entries()) assert.equal(c, doc.clips[i])
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('las líneas medidas que no son capas editables salen como antes, aunque el estilo tenga otras editables', {
  skip: falta
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-doc-'))
  const p = await apiDelEditor(trabajo)
  try {
    const dir = join(trabajo, 'documental-medido')
    mkdirSync(join(dir, 'src'), { recursive: true })
    mkdirSync(join(dir, 'out'), { recursive: true })
    await correr('ffmpeg', [
      ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=64x36:r=30:d=3', '-c:v', 'libx264'],
      ...['-pix_fmt', 'yuv420p', join(dir, 'out', 'final.mp4')]
    ])
    const palabras = [
      { t: 'Hola', s: 0, e: 0.5 },
      { t: 'mundo', s: 0.5, e: 1 }
    ]
    const doc = {
      fps: 30,
      ancho: 1920,
      alto: 1080,
      duracion: 90,
      clips: [
        PALABRA,
        { ...LINEA, editable: undefined },
        capa('c8', 30, 60, '<div class="ev1-cap"><span>dos</span></div>', 'subtitulo')
      ],
      videos: [],
      subtitulos: [
        { id: 'sub-1', inicio: 0, fin: 1, texto: 'Hola mundo', palabras },
        { id: 'c3', inicio: 1, fin: 2, texto: 'esto es el', palabras }
      ]
    }
    writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify(doc))
    const d = await p.get(dir)
    // `sub-1` no es una capa, y `c3` es una capa que no es editable: las dos, de referencia y con sus palabras.
    assert.deepEqual(d.subtitulos, [
      { id: 'sub-1', inicio: 0, fin: 1, texto: 'Hola mundo', palabras, ref: true },
      { id: 'c3', inicio: 1, fin: 2, texto: 'esto es el', palabras, ref: true }
    ])
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('documental: la composición monta las capas fundidas, corre lo movido y enciende las palabras de más', () => {
  const tsx = readFileSync(join(SKILL, 'plantilla', 'src', 'Documental.tsx'), 'utf8')
  // Primero el material que cambió el usuario y, encima, sus palabras y sus tramos.
  assert.match(tsx, /const \{ clips, videos \} = conTratamiento\(datos, ed\)/)
  assert.match(tsx, /conCapas\(clips, ed, datos\.duracion\)/)
  assert.match(tsx, /leerEdicion\(staticFile\("edicion\.json"\)\)/)
  assert.match(tsx, /<Capas clips=\{vista\.clips\}/)
  assert.match(tsx, /correr\(tl, raiz\.current!, vista, datos\.fps\)/)
  assert.match(tsx, /repartir\(tl, raiz\.current!\)/)
  assert.doesNotMatch(tsx, /datos\.clips\.map/)
})
