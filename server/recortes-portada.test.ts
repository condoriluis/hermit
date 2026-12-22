import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { mensaje } from '../shared/errores.ts'
import { json } from './http.ts'
import { portadaDe, recortes, RUTAS_PORTADA } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * La portada en el Editor (Spec 15.B.1): la busca donde la busca `unir.py` al exportar, la cambia por una imagen
 * escalada y recortada a su tamaño, manda la de antes a la Papelera (aquí, a una carpeta del test) y la devuelve con
 * «Deshacer». Sin FFmpeg, las pruebas que escalan se saltan.
 */

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const UNIR = join(APP, 'skills', 'video-base', 'scripts', 'unir.py')
const execFileP = promisify(execFile)
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const python = ['python3', 'python'].find((p) => !spawnSync(p, ['--version']).error)

/** La lista de `unir.py` tal cual, con `{final.stem}` cambiado por el nombre del video. */
function listaDeUnir(stem: string): string[] {
  const codigo = readFileSync(UNIR, 'utf8')
  const m = /portada = next\(\(PROYECTO \/ p for p in \[([\s\S]*?)\]/.exec(codigo)
  assert.ok(m, 'unir.py ya no busca la portada con `next(... for p in [...])`')
  return [...m[1].matchAll(/f?"([^"]+)"/g)].map((x) => x[1].replaceAll('{final.stem}', stem))
}

test('la portada se busca en el mismo orden que unir.py', () => {
  assert.deepEqual(RUTAS_PORTADA('frutinovela-abc'), listaDeUnir('frutinovela-abc'))
  // Y solo en vertical: en horizontal `portada.png` es la miniatura de YouTube y no entra al video.
  assert.match(readFileSync(UNIR, 'utf8'), /if alto > ancho:\s*\n\s*portada = next\(/)
})

test('portadaDe elige el mismo archivo que unir.py con cualquier mezcla de candidatos', { skip: !python }, () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-portada-lista-'))
  try {
    const stem = 'frutinovela-abc'
    const todas = RUTAS_PORTADA(stem)
    // El trozo de `unir.py` que la elige, corrido por Python sobre la misma carpeta.
    const codigo = readFileSync(UNIR, 'utf8')
    const expr =
      /(portada = next\(\(PROYECTO \/ p for p in \[[\s\S]*?\]\s*if \(PROYECTO \/ p\)\.is_file\(\)\), None\))/.exec(
        codigo
      )
    assert.ok(expr, 'no encuentro en unir.py la línea que elige la portada')
    const script = `import sys\nfrom pathlib import Path\nPROYECTO = Path(sys.argv[1])\nfinal = Path(sys.argv[2])\n${expr[1].replace(/\n\s*/g, ' ')}\nprint(portada.relative_to(PROYECTO).as_posix() if portada else '')`
    for (let mascara = 0; mascara < 1 << todas.length; mascara += 5) {
      const proyecto = join(carpeta, String(mascara))
      todas.forEach((rel, i) => {
        if (!(mascara & (1 << i))) return
        mkdirSync(dirname(join(proyecto, rel)), { recursive: true })
        writeFileSync(join(proyecto, rel), 'x')
      })
      mkdirSync(proyecto, { recursive: true })
      const py = spawnSync(python as string, ['-c', script, proyecto, join(proyecto, 'out', `${stem}.mp4`)], {
        encoding: 'utf8'
      })
      assert.equal(py.status, 0, py.stderr)
      const nuestra = portadaDe(proyecto, stem)
      assert.equal(
        nuestra ? nuestra.slice(proyecto.length + 1).replaceAll('\\', '/') : '',
        py.stdout.trim(),
        `mezcla ${mascara}`
      )
    }
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})

let carpeta = ''
let proyecto = ''
let base = ''
let cerrar = async () => {}
/** Lo que se mandó a la «Papelera» del test: cada archivo, movido a `papelera/`. */
const enPapelera: string[] = []

before(async () => {
  if (!hayFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-portada-'))
  const trabajo = join(carpeta, 'trabajo')
  proyecto = join(trabajo, 'frutinovela', 'mi-video')
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  // El Editor solo pide que haya clips; su duración no importa aquí.
  writeFileSync(join(proyecto, 'clips', 'esc-01.mp4'), '')
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'frutinovela')
  if (!card) throw new Error('cards.json no tiene la card frutinovela')
  const cards = [{ ...card, cwd: join(trabajo, 'frutinovela') }]
  const papelera = join(carpeta, 'papelera')
  mkdirSync(papelera)
  const { api } = recortes(
    APP,
    () => cards,
    {} as Sessions,
    () => false,
    () => '',
    undefined,
    {
      papelera: async (rutas) => {
        for (const r of rutas) {
          const destino = join(papelera, `${enPapelera.length}-${basename(r)}`)
          renameSync(r, destino)
          enPapelera.push(destino)
        }
        return rutas.filter((r) => existsSync(r))
      }
    }
  )
  const servidor = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (!(await api(req, res, url))) json(res, 404, { error: 'No existe' })
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: mensaje(e) })
    }
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  cerrar = () =>
    new Promise((listo) => {
      servidor.close(() => listo())
      servidor.closeAllConnections()
    })
})

after(async () => {
  await cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

const q = () => `proyecto=${encodeURIComponent(proyecto)}`
const formato = (f: 'vertical' | 'horizontal') =>
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, formato: f }))

/** Una imagen de prueba de `w`×`h` y un color, en el formato que diga su extensión. */
async function imagen(nombre: string, w: number, h: number, color: string): Promise<string> {
  const ruta = join(carpeta, nombre)
  await execFileP('ffmpeg', [
    '-v',
    'error',
    '-nostdin',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `color=c=${color}:s=${w}x${h}`,
    '-frames:v',
    '1',
    ruta
  ])
  return ruta
}

async function tamano(ruta: string): Promise<string> {
  const { stdout } = await execFileP('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height',
    '-of',
    'csv=p=0:s=x',
    ruta
  ])
  return stdout.trim()
}

type Info = { existe: boolean; url?: string; vertical: boolean }
const leer = async (): Promise<Info> => (await (await fetch(`${base}/api/recortes?${q()}`)).json()).portada

async function importar(ruta: string) {
  const r = await fetch(`${base}/api/recortes/portada?${q()}&nombre=${basename(ruta)}`, {
    method: 'POST',
    body: readFileSync(ruta)
  })
  return { status: r.status, cuerpo: await r.json() }
}

const deshacer = async () => {
  const r = await fetch(`${base}/api/recortes/portada/deshacer`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ proyecto })
  })
  return { status: r.status, cuerpo: await r.json() }
}

test('el GET del Editor dice si hay portada, su dirección con versión y si es vertical', {
  skip: !hayFfmpeg
}, async () => {
  formato('vertical')
  assert.deepEqual(await leer(), { existe: false, vertical: true })
  const png = await imagen('fija.png', 64, 64, 'red')
  writeFileSync(join(proyecto, 'portada.png'), readFileSync(png))
  const info = await leer()
  assert.equal(info.existe, true)
  assert.equal(info.vertical, true)
  assert.match(info.url ?? '', /^\/api\/recortes\/portada\?proyecto=.+&v=\d+$/)
  const servida = await fetch(`${base}${info.url}`)
  assert.equal(servida.status, 200)
  assert.equal(servida.headers.get('content-type'), 'image/png')
  formato('horizontal')
  assert.equal((await leer()).vertical, false)
  rmSync(join(proyecto, 'portada.png'))
})

test('importar una imagen la escala y recorta a 1080×1920, manda la anterior a la Papelera y se deshace', {
  skip: !hayFfmpeg
}, async () => {
  formato('vertical')
  const portada = join(proyecto, 'portada.png')
  // Sin portada: la nueva nace en `portada.png`, y deshacer la quita (a la Papelera).
  const ancha = await imagen('ancha.png', 600, 200, 'blue')
  let r = await importar(ancha)
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.equal(r.cuerpo.portada.existe, true)
  assert.equal(await tamano(portada), '1080x1920')
  r = await deshacer()
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.equal(existsSync(portada), false)
  assert.equal(r.cuerpo.portada.existe, false)
  assert.equal(enPapelera.length, 1)

  // Con portada: la de antes va a la Papelera (no se borra) y «Deshacer» la devuelve tal cual era.
  const vieja = await imagen('vieja.png', 1080, 1920, 'green')
  writeFileSync(portada, readFileSync(vieja))
  const jpg = await imagen('foto.jpg', 300, 900, 'yellow')
  r = await importar(jpg)
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.equal(await tamano(portada), '1080x1920')
  assert.notDeepEqual(readFileSync(portada), readFileSync(vieja))
  assert.deepEqual(readFileSync(enPapelera.at(-1) as string), readFileSync(vieja))
  r = await deshacer()
  assert.equal(r.status, 200)
  assert.deepEqual(readFileSync(portada), readFileSync(vieja))
  // Una sola vez: ya no queda nada que deshacer.
  assert.equal((await deshacer()).status, 409)
  // En la carpeta del proyecto no queda ningún temporal.
  assert.deepEqual(
    readdirSync(proyecto, { recursive: true }).filter((f) => /tmp|temp/i.test(String(f))),
    []
  )
  rmSync(portada)
})

test('en horizontal la miniatura sale de 1280×720', { skip: !hayFfmpeg }, async () => {
  formato('horizontal')
  const alta = await imagen('alta.png', 200, 800, 'purple')
  const r = await importar(alta)
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.equal(r.cuerpo.portada.vertical, false)
  assert.equal(await tamano(join(proyecto, 'portada.png')), '1280x720')
  rmSync(join(proyecto, 'portada.png'))
})

test('la nueva va al mismo archivo que leerá unir.py, aunque no sea portada.png', { skip: !hayFfmpeg }, async () => {
  formato('vertical')
  // Sin `out/`, el video se llama como la carpeta: `out/frutinovela-mi-video.mp4`.
  const propia = join(proyecto, 'portada', 'frutinovela-mi-video.jpg')
  mkdirSync(dirname(propia), { recursive: true })
  writeFileSync(propia, readFileSync(await imagen('propia.jpg', 1080, 1920, 'white')))
  writeFileSync(join(proyecto, 'portada.png'), readFileSync(await imagen('raiz.png', 1080, 1920, 'black')))
  const raiz = readFileSync(join(proyecto, 'portada.png'))
  const r = await importar(await imagen('otra.png', 500, 500, 'orange'))
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.equal(portadaDe(proyecto, 'frutinovela-mi-video'), propia)
  assert.equal(await tamano(propia), '1080x1920')
  assert.deepEqual(readFileSync(join(proyecto, 'portada.png')), raiz)
  rmSync(join(proyecto, 'portada'), { recursive: true })
  rmSync(join(proyecto, 'portada.png'))
})

test('lo que no es una imagen no cambia la portada', { skip: !hayFfmpeg }, async () => {
  formato('vertical')
  const falsa = join(carpeta, 'falsa.png')
  writeFileSync(falsa, 'esto no es una imagen')
  const r = await importar(falsa)
  assert.equal(r.status, 400)
  assert.equal(existsSync(join(proyecto, 'portada.png')), false)
})

test('la acción setCover del agente pone de portada una imagen del proyecto, y nada de fuera', {
  skip: !hayFfmpeg
}, async () => {
  formato('vertical')
  mkdirSync(join(proyecto, 'imagenes'), { recursive: true })
  writeFileSync(join(proyecto, 'imagenes', 'tapa.png'), readFileSync(await imagen('tapa.png', 720, 720, 'cyan')))
  const accion = async (archivo: string) => {
    const r = await fetch(`${base}/api/recortes/acciones`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ proyecto, accion: { tipo: 'setCover', archivo } })
    })
    return { status: r.status, cuerpo: await r.json() }
  }
  let r = await accion('imagenes/tapa.png')
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.equal(await tamano(join(proyecto, 'portada.png')), '1080x1920')
  r = await accion(join(carpeta, 'vieja.png'))
  assert.equal(r.status, 400)
  r = await accion('../../../fuera.png')
  assert.equal(r.status, 400)
  r = await accion('imagenes/no-esta.png')
  assert.equal(r.status, 400)
  rmSync(join(proyecto, 'portada.png'))
})
