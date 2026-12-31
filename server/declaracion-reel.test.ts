import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * «Reel de comedia» declara sus textos en pantalla como datos (S-REE-1, issue 190, decisión b): los comentarios y los
 * letreros van en una lista (`src/textos.json`) que la composición dibuja y que `scripts/declarar.py` (el paso que
 * corre `final.py` tras el render) escribe como capas del contrato (`tarjeta` y `texto`) con `declaracion.py`. El
 * Editor las muestra de solo lectura. Se corre el paso real de la declaración sobre un reel sintético: sin render, sin
 * generar nada y sin instalar nada (los módulos son los de la app, enlazados).
 */

const APP = join(import.meta.dirname, '..')
const SKILL = join(APP, 'skills', 'reel-collage')
// La plantilla con la que se hicieron los reels de antes de `escenas.json`: esos proyectos llevan su copia.
const DE_ANTES = join(SKILL, 'reel-de-antes', 'src')

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error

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
  const palabras = ws.map((w, k) => ({ w, a: inicio + k * d, b: inicio + (k + 1) * d }))
  return { i, texto, inicio, fin, palabras }
}

// 30 fps: «ahora» en el cuadro 15, el gancho acaba en la frase 2 (cuadro 60), la patada en el cuadro 105 (sale en el
// 117), la carga en el 150 y el reel dura 6,5 s más la cola (195 + 6 = 201 cuadros).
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

/** La lista del reel: el comentario del gancho, un letrero desde «ahora» y otro comentario desde la carga. */
const LISTA = [
  {
    id: 'comentario',
    tipo: 'tarjeta',
    hasta: { ini: 2 },
    usuario: 'fer.garza_',
    hace: '4 d',
    texto: 'y aquí qué se supone que haces 💀😭',
    likes: '2,318'
  },
  { id: 'letrero', tipo: 'texto', desde: { palabra: [0, 'ahora'] }, hasta: { fin: 1 }, texto: '¿QUÉ HARÍAS TÚ?' },
  {
    id: 'otro',
    tipo: 'tarjeta',
    desde: { palabra: [4, 'carga'] },
    usuario: 'otra.vez',
    hace: '1 h',
    texto: 'ya valió & <todo>',
    likes: '12'
  }
]

/**
 * `src/datos.ts` de un reel de antes de la lista: el de la plantilla sin sus textos (sin el import de `textos.json` ni
 * lo que va desde «Los textos en pantalla»).
 */
function datosDeAntes(ruta: string) {
  const texto = readFileSync(ruta, 'utf8')
  const corte = texto.indexOf('// ---- Los textos en pantalla')
  assert.ok(corte > 0, 'la plantilla ya no marca sus textos en datos.ts')
  writeFileSync(ruta, texto.slice(0, corte).replace(/^import lista from "\.\/textos\.json";\n/m, ''))
}

/**
 * Un reel sintético con la plantilla de la skill y su voz medida: con `lista`, esa es su `src/textos.json`; sin ella, es
 * un reel de antes (sin lista). `node_modules` es el de la app (esbuild): nada se instala.
 */
async function reel(trabajo: string, lista?: unknown[]) {
  const dir = join(trabajo, 'reel-prueba')
  mkdirSync(join(dir, 'public'), { recursive: true })
  cpSync(DE_ANTES, join(dir, 'src'), { recursive: true })
  for (const n of ['package.json', 'tsconfig.json']) cpSync(join(SKILL, 'plantilla', n), join(dir, n))
  symlinkSync(join(APP, 'node_modules'), join(dir, 'node_modules'), 'junction')
  writeFileSync(join(dir, 'public', 'voz.json'), JSON.stringify(VOZ))
  if (lista) writeFileSync(join(dir, 'src', 'textos.json'), JSON.stringify(lista))
  else {
    rmSync(join(dir, 'src', 'textos.json'), { force: true })
    datosDeAntes(join(dir, 'src', 'datos.ts'))
  }
  await correr('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'sine=duration=6.5',
    join(dir, 'public', 'voz.wav')
  ])
  mkdirSync(join(dir, 'out'), { recursive: true })
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=108x192:r=30:d=6.7'],
    ...['-f', 'lavfi', '-i', 'sine=duration=6.7', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac'],
    ...['-shortest', join(dir, 'out', 'reel-prueba.mp4')]
  ])
  return dir
}

/** El paso real de la declaración: `scripts/declarar.py` desde la raíz del proyecto, como lo corre `final.py`. */
async function declarar(dir: string) {
  await correr(rutaPython(), ['-B', '-X', 'utf8', join(SKILL, 'scripts', 'declarar.py')], dir)
  return JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
}

/** La API del Editor sobre `trabajo`, con la card del reel y una app de prueba (sin `final.py`: no dibuja nada). */
async function apiDelReel(trabajo: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-reel-'))
  mkdirSync(join(app, 'skills', 'video-base', 'scripts'), { recursive: true })
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'reel-collage')
  assert.ok(card, 'reel-collage')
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
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
    } catch (e) {
      if (!res.headersSent) responder(res, 500, { error: String(e) })
    }
  })
  const base = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  return {
    leer: async (dir: string) => (await fetch(`${base}/api/recortes?proyecto=${encodeURIComponent(dir)}`)).json(),
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

type Capa = { id: string; f0: number; f1: number; html: string; pieza: string; editable?: boolean }
type Fila = {
  id: string
  capa?: string
  texto: string
  desde: number
  hasta: number
  ref?: boolean
  editable?: boolean
}

const ESCENAS = [
  { nombre: 'gancho', f0: 0, f1: 60 },
  { nombre: 'fondo', f0: 60, f1: 117 },
  { nombre: 'pared', f0: 117, f1: 201 }
]

test('la lista del reel se declara como capas del contrato, con sus ids, su texto y sus cuadros', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-reel-'))
  try {
    const doc = await declarar(await reel(trabajo, LISTA))
    // Lo de antes sigue igual: el tamaño, la duración, las escenas de datos.ts y la voz.
    assert.deepEqual([doc.fps, doc.ancho, doc.alto, doc.duracion, doc.titulo], [30, 1080, 1920, 201, 'prueba'])
    assert.deepEqual(doc.escenas, ESCENAS)
    assert.match(doc.sonido.voz.src, /^sonido\/voz.*\.wav$/)
    // Sin `desde`, desde el principio; sin `hasta`, hasta el final. Los momentos son los de la voz.
    const clips: Capa[] = doc.clips
    assert.deepEqual(
      clips.map((c) => [c.id, c.pieza, c.f0, c.f1, !!c.editable]),
      [
        ['comentario', 'tarjeta', 0, 60, true],
        ['letrero', 'texto', 15, 60, true],
        ['otro', 'tarjeta', 150, 201, true]
      ]
    )
    assert.match(clips[0].html, /fer\.garza_.*4 d.*y aquí qué se supone que haces 💀😭.*2,318/)
    assert.match(clips[1].html, />¿QUÉ HARÍAS TÚ\?</)
    assert.match(clips[2].html, /ya valió &amp; &lt;todo&gt;/)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('el Editor muestra el comentario y el letrero del reel editables', { skip: !hayFfmpeg }, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-reel-'))
  const api = await apiDelReel(trabajo)
  try {
    const dir = await reel(trabajo, LISTA)
    await declarar(dir)
    const d = await api.leer(dir)
    assert.equal(d.modo, 'post')
    assert.deepEqual(
      d.textos.map((t: Fila) => [t.id, t.capa ?? 'texto', t.texto, t.desde, t.hasta, !!t.ref, !!t.editable]),
      [
        ['comentario', 'tarjeta', 'fer.garza_ 4 d y aquí qué se supone que haces 💀😭 2,318', 0, 2, true, true],
        ['letrero', 'texto', '¿QUÉ HARÍAS TÚ?', 0.5, 2, true, true],
        ['otro', 'tarjeta', 'otra.vez 1 h ya valió & <todo> 12', 5, 6.7, true, true]
      ]
    )
  } finally {
    await api.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('un reel de antes, sin lista, se declara y se abre como siempre', { skip: !hayFfmpeg }, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-reel-'))
  const api = await apiDelReel(trabajo)
  try {
    const dir = await reel(trabajo)
    const doc = await declarar(dir)
    // Las mismas claves, en el mismo orden y el mismo formato que escribía `final.py` antes de la lista, sin `clips`.
    assert.deepEqual(Object.keys(doc), ['fps', 'ancho', 'alto', 'duracion', 'escenas', 'titulo', 'sonido'])
    // (`guardar` de momentos.py: indent 1 y el volumen como lo escribe Python, 1.0).
    const comoAntes = `${JSON.stringify(doc, null, 1)}\n`.replace('"volumen": 1\n', '"volumen": 1.0\n')
    assert.equal(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'), comoAntes)
    assert.deepEqual(doc.escenas, ESCENAS)
    const d = await api.leer(dir)
    assert.deepEqual(d.textos, [])
    assert.deepEqual(
      d.audios.map((a: { id: string }) => a.id),
      ['dec-voz']
    )
  } finally {
    await api.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('la plantilla dibuja los comentarios y los letreros solo desde la lista', () => {
  const reel = readFileSync(join(DE_ANTES, 'Reel.tsx'), 'utf8')
  const piezas = readFileSync(join(DE_ANTES, 'piezas.tsx'), 'utf8')
  // En el sketch no hay ningún comentario ni letrero escrito a mano: los dibuja `Textos`, y nada más.
  assert.doesNotMatch(reel, /<(Comentario|Letrero)\b/)
  assert.match(reel, /<Textos \/>/)
  const dibujos = [...piezas.matchAll(/<(Comentario|Letrero)\b/g)].map((m) => m.index ?? 0)
  const textos = piezas.indexOf('export const Textos')
  assert.ok(textos > 0, 'piezas.tsx no trae Textos')
  assert.equal(dibujos.length, 2)
  assert.ok(
    dibujos.every((i) => i > textos),
    'un Comentario o un Letrero fuera de Textos'
  )
  // La lista de ejemplo trae el comentario del gancho del sketch de ejemplo.
  const lista = JSON.parse(readFileSync(join(DE_ANTES, 'textos.json'), 'utf8'))
  assert.deepEqual(
    lista.map((t: { id: string; tipo: string }) => [t.id, t.tipo]),
    [['comentario', 'tarjeta']]
  )
})

test('una entrada de la lista sin uno de sus campos no se dibuja ni se declara: falla y dice cuál', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-reel-'))
  try {
    // Sin `hace`, el video dibujaría el «5 d» del componente y la fila no lo diría: no puede pasar.
    const { hace: _, ...sinHace } = LISTA[0]
    await assert.rejects(declarar(await reel(trabajo, [sinHace])), /"comentario".*hace/)
    rmSync(join(trabajo, 'reel-prueba'), { recursive: true, force: true })
    const letrero = { id: 'letrero', tipo: 'texto' }
    await assert.rejects(declarar(await reel(trabajo, [letrero])), /"letrero".*texto/)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})
