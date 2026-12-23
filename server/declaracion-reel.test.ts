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
 * «Reel de comedia» declara sus escenas como datos (S-REE-1, issue 190): el comentario del gancho (`Comentario`) y los
 * letreros que dibuja su composición son capas del contrato (`tarjeta` y `texto`, con su texto y sus cuadros), escritas
 * con `declaracion.py` en `src/edicion.json`. El Editor las muestra de solo lectura. Se corre el paso real de la
 * declaración (`scripts/declarar.py`, el mismo que llama `final.py` tras el render) sobre un reel sintético: sin render,
 * sin generar nada y sin instalar nada (los módulos son los de la app, enlazados).
 */

const APP = join(import.meta.dirname, '..')
const SKILL = join(APP, 'skills', 'reel-collage')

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

// 30 fps: el gancho acaba en la frase 2 (cuadro 60), la patada en el cuadro 105 (sale en el 117), la carga en el 150 y
// el reel dura
// 6,5 s más la cola (195 + 6 = 201 cuadros).
const VOZ = {
  duracion: 6.5,
  frases: [
    frase(0, 'y ahora qué hago', 0, 1),
    frase(1, 'déjenme enseñarles', 1, 2),
    frase(2, 'primero la esperas tranquilo', 2, 3.5),
    frase(3, 'pateas', 3.5, 5),
    frase(4, 'cargas', 5, 6.5)
  ]
}

/** Cambia `antes` por `despues` en un archivo del proyecto; falla si la plantilla ya no trae `antes`. */
function cambiar(ruta: string, antes: string, despues: string) {
  const texto = readFileSync(ruta, 'utf8')
  assert.ok(texto.includes(antes), `la plantilla ya no trae: ${antes}`)
  writeFileSync(ruta, texto.replace(antes, despues))
}

/**
 * Un reel sintético con la plantilla de la skill: su voz medida, un letrero sobre el clip del gancho (desde el cuadro
 * 15) y un segundo comentario en el sketch (desde la carga). `node_modules` es el de la app (react, react-dom y
 * esbuild): nada se instala.
 */
async function reel(trabajo: string) {
  const dir = join(trabajo, 'reel-prueba')
  mkdirSync(join(dir, 'public'), { recursive: true })
  for (const n of ['src', 'package.json', 'tsconfig.json'])
    cpSync(join(SKILL, 'plantilla', n), join(dir, n), { recursive: true })
  symlinkSync(join(APP, 'node_modules'), join(dir, 'node_modules'), 'junction')
  writeFileSync(join(dir, 'public', 'voz.json'), JSON.stringify(VOZ))
  const reelTsx = join(dir, 'src', 'Reel.tsx')
  cambiar(
    reelTsx,
    '<Comentario {...COMENTARIO} />',
    '<Comentario {...COMENTARIO} />\n      {f >= 15 && <div style={{ position: "absolute", top: 120 }}>¿QUÉ <b>HARÍAS</b> TÚ?</div>}'
  )
  const fondo =
    '<Img src={staticFile(src)} style={{ position: "absolute", width: W, height: H, objectFit: "cover", objectPosition: encuadre }} />'
  cambiar(
    reelTsx,
    fondo,
    `${fondo}\n      {f >= CARGA && <Comentario usuario="otra.vez" texto="ya valió & <todo>" hace="1 h" />}`
  )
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

test('el reel declara su comentario y sus letreros como capas del contrato, con su texto y sus cuadros', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-reel-'))
  try {
    const doc = await declarar(await reel(trabajo))
    // Lo de antes sigue igual: el tamaño, la duración, las escenas de datos.ts y la voz.
    assert.deepEqual([doc.fps, doc.ancho, doc.alto, doc.duracion, doc.titulo], [30, 1080, 1920, 201, 'prueba'])
    assert.deepEqual(doc.escenas, [
      { nombre: 'gancho', f0: 0, f1: 60 },
      { nombre: 'fondo', f0: 60, f1: 117 },
      { nombre: 'pared', f0: 117, f1: 201 }
    ])
    assert.match(doc.sonido.voz.src, /^sonido\/voz.*\.wav$/)
    // El comentario del gancho dura su Sequence (hasta la primera frase del sketch); el letrero entra en el cuadro 15
    // y sale con el gancho; el segundo comentario, de la carga al final.
    const clips: Capa[] = doc.clips
    assert.deepEqual(
      clips.map((c) => [c.id, c.pieza, c.f0, c.f1, !!c.editable]),
      [
        ['c1', 'tarjeta', 0, 60, false],
        ['c2', 'texto', 15, 60, false],
        ['c3', 'tarjeta', 150, 201, false]
      ]
    )
    assert.match(clips[0].html, /fer\.garza_.*4 d.*y aquí qué se supone que haces 💀😭.*2,318/)
    assert.match(clips[1].html, />¿QUÉ HARÍAS TÚ\?</)
    assert.match(clips[2].html, /ya valió &amp; &lt;todo&gt;/)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('el Editor muestra el comentario y los letreros del reel de solo lectura, y un reel de antes se abre igual', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-reel-'))
  const api = await apiDelReel(trabajo)
  try {
    const dir = await reel(trabajo)
    const doc = await declarar(dir)
    const d = await api.leer(dir)
    assert.equal(d.modo, 'post')
    assert.deepEqual(
      d.textos.map((t: Fila) => [t.id, t.capa ?? 'texto', t.texto, t.desde, t.hasta, !!t.ref, !!t.editable]),
      [
        ['c1', 'tarjeta', 'fer.garza_ 4 d y aquí qué se supone que haces 💀😭 2,318', 0, 2, true, false],
        ['c2', 'texto', '¿QUÉ HARÍAS TÚ?', 0.5, 2, true, false],
        ['c3', 'tarjeta', 'otra.vez 1 h ya valió & <todo>', 5, 6.7, true, false]
      ]
    )

    // Un reel de antes: la misma declaración sin capas, como la escribía `final.py`. Se abre como siempre, sin filas de
    // texto, y todo lo demás (escenas, voz, video) es lo mismo que con las capas.
    const { clips: _, ...vieja } = doc
    writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify(vieja))
    const antes = await api.leer(dir)
    assert.deepEqual(antes.textos, [])
    assert.deepEqual({ ...d, textos: [] }, antes)
  } finally {
    await api.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('si la composición no se deja leer, el reel declara igual sus escenas y su voz, sin textos, y lo avisa', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-reel-'))
  try {
    const dir = await reel(trabajo)
    // Una composición que falla al dibujarse fuera del render (aquí, a propósito, en el cuadro 30).
    cambiar(
      join(dir, 'src', 'Reel.tsx'),
      '<Comentario {...COMENTARIO} />',
      '{f === 30 && (null as never as () => null)()}'
    )
    const salida = await correr(rutaPython(), ['-B', '-X', 'utf8', join(SKILL, 'scripts', 'declarar.py')], dir)
    assert.match(salida, /sin los textos en pantalla/)
    const doc = JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
    assert.equal(doc.clips, undefined)
    assert.equal(doc.avisoCapas, undefined)
    assert.deepEqual(
      doc.escenas.map((e: { nombre: string }) => e.nombre),
      ['gancho', 'fondo', 'pared']
    )
    assert.ok(doc.sonido.voz.src)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})
