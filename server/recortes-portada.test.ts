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
import { calcularPosiciones, type ClipRecorte } from '../shared/recortes.ts'
// @ts-expect-error: un script de la skill, sin tipos
import { opciones } from '../skills/video-base/scripts/ffmpeg.mjs'
// @ts-expect-error: un script de la skill, sin tipos
import * as portadaHtml from '../skills/video-base/scripts/portada_html.mjs'
import { json, responderError } from './http.ts'
import { cuadroEn, portadaDe, recortes, RUTAS_PORTADA } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * La portada en el Editor (Spec 15.B.1): la busca donde la busca `unir.py` al exportar, la cambia por una imagen
 * escalada y recortada a su tamaño, manda la de antes a la Papelera (aquí, a una carpeta del test) y la devuelve con
 * «Deshacer». Sin FFmpeg, las pruebas que escalan se saltan.
 *
 * Y desde un cuadro del video (Spec 15.B.2): el HTML de `portada_html.mjs` es el de siempre con las banderas de
 * siempre, `portada.json` se lee y se escribe limpio, y las rutas sacan el cuadro del clip bajo el cabezal y aplican la
 * portada. Chrome no se abre: el test pone su propio `ejecutarPortada`, que deja una imagen y anota sus argumentos.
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
/** Los argumentos de cada portada que se dibujó (el script, el cuadro, la salida y las banderas). */
const ejecuciones: string[][] = []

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
      },
      // En vez de Chrome: una imagen del tamaño de la portada, y los argumentos anotados.
      ejecutarPortada: async (args) => {
        ejecuciones.push(args)
        if (args.includes('--titulo=Falla del render')) throw new Error('Chrome no abrió')
        const [w, h] = args.includes('--horizontal') ? [1280, 720] : [1080, 1920]
        await execFileP('ffmpeg', [
          '-v',
          'error',
          '-nostdin',
          '-y',
          '-f',
          'lavfi',
          '-i',
          `color=c=magenta:s=${w}x${h}`,
          '-frames:v',
          '1',
          args[2]
        ])
      }
    }
  )
  const servidor = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (!(await api(req, res, url))) json(res, 404, { error: 'No existe' })
    } catch (e) {
      if (!res.headersSent) responderError(res, e)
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

test('cada video de una carpeta con varios tiene su portada, y la de todos no se toca (#351)', {
  skip: !hayFfmpeg
}, async () => {
  const dir = join(proyecto, '..', 'varios')
  const redes = join(dir, 'out', 'redes')
  mkdirSync(redes, { recursive: true })
  for (const n of ['uno', 'dos', 'tres']) writeFileSync(join(redes, `${n}.mp4`), '')
  mkdirSync(join(dir, 'portada'))
  const [verde, roja] = [await imagen('v.png', 1080, 1920, 'green'), await imagen('r.png', 1080, 1920, 'red')]
  const [deTodos, deUno, deDos] = ['portada.png', 'portada/uno.png', 'portada/dos.png'].map((f) => join(dir, f))
  writeFileSync(deTodos, readFileSync(verde))
  writeFileSync(deUno, readFileSync(roja))
  const pide = async (ruta: string, video: string, body?: string | Uint8Array<ArrayBuffer>) => {
    const donde = new URLSearchParams({ proyecto: dir, video })
    const r = await fetch(`${base}/api/recortes${ruta}?${donde}`, body ? { method: 'POST', body } : {})
    return { status: r.status, cuerpo: await r.json() }
  }
  const guardada = await pide(
    '',
    'uno',
    JSON.stringify({ proyecto: dir, video: 'uno', recortes: { version: 2, formato: 'vertical' } })
  )
  assert.equal(guardada.status, 200, JSON.stringify(guardada.cuerpo))
  await pide('', 'dos', JSON.stringify({ proyecto: dir, video: 'dos', recortes: { version: 2, formato: 'vertical' } }))

  const vista = async (video: string) => {
    const { url } = (await pide('', video)).cuerpo.portada
    assert.match(url, new RegExp(`video=${video}&`))
    return Buffer.from(await (await fetch(`${base}${url}`)).arrayBuffer())
  }
  assert.deepEqual(await vista('uno'), readFileSync(roja))
  assert.deepEqual(await vista('dos'), readFileSync(verde), 'sin la suya se ve la de todos')

  // Cambiar la de `dos` escribe la suya: nada va a la Papelera, y deshacer vuelve a la de todos.
  const tiradas = enPapelera.length
  const azul = readFileSync(await imagen('a.png', 1080, 1920, 'blue'))
  const cambiada = await pide('/portada', 'dos', azul)
  assert.equal(cambiada.status, 200, JSON.stringify(cambiada.cuerpo))
  assert.equal(await tamano(deDos), '1080x1920')
  assert.equal(enPapelera.length, tiradas)
  assert.deepEqual(await vista('uno'), readFileSync(roja))
  assert.deepEqual(readFileSync(deTodos), readFileSync(verde))
  const r = await pide('/portada/deshacer', 'dos', JSON.stringify({ proyecto: dir, video: 'dos' }))
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.equal(existsSync(deDos), false)
  assert.deepEqual(await vista('dos'), readFileSync(verde))

  // La que ya era suya sí va a la Papelera, como en cualquier proyecto.
  assert.equal((await pide('/portada', 'uno', azul)).status, 200)
  assert.deepEqual(readFileSync(enPapelera.at(-1) as string), readFileSync(roja))
  rmSync(dir, { recursive: true })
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

/* ---------- 15.B.2: la portada desde un cuadro del video ---------- */

/**
 * El HTML que armaba `portada_sin_ia.mjs` antes de la 15.B.2, copiado tal cual de su código: el módulo compartido tiene
 * que dar, con las mismas banderas, esta misma página letra por letra.
 */
function htmlDeAntes(o: Record<string, unknown>, cuadro: string, fuente: string | null): string {
  const horizontal = !!o.horizontal
  const [W, H] = horizontal ? [1280, 720] : [1080, 1920]
  const ZONA = horizontal
    ? { arriba: 64, abajo: 656, izquierda: 64, derecha: 640 }
    : { arriba: 300, abajo: 1350, izquierda: 120, derecha: 860 }
  const titulo = o.titulo as string
  const escapar = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
  const resaltar = typeof o.resaltar === 'string' ? o.resaltar.trim() : ''
  const color = typeof o.color === 'string' ? o.color : '#fff'
  const golpe = resaltar ? (typeof o.color === 'string' ? o.color : '#ffe600') : color
  let tituloHtml = escapar(titulo.trim())
  const i = resaltar ? titulo.toLowerCase().indexOf(resaltar.toLowerCase()) : -1
  if (i >= 0) {
    tituloHtml = `${escapar(titulo.slice(0, i))}<span class="acento">${escapar(titulo.slice(i, i + resaltar.length))}</span>${escapar(titulo.slice(i + resaltar.length))}`
  }
  return `<!doctype html><meta charset="utf-8"><style>
${fuente ? `@font-face { font-family: Estilo; src: url("${fuente}"); }` : ''}
html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; background: #000; }
body { background: url("data:image/jpeg;base64,${cuadro}") center / cover; }
.sombra { position: absolute; inset: 0; background: ${horizontal ? 'linear-gradient(90deg, rgba(0,0,0,.6), rgba(0,0,0,.1) 65%)' : 'radial-gradient(ellipse at 45% 42%, rgba(0,0,0,.15), rgba(0,0,0,.55))'}; }
.titulo {
  position: absolute; left: ${ZONA.izquierda}px; width: ${ZONA.derecha - ZONA.izquierda}px; top: ${ZONA.arriba}px;
  height: ${ZONA.abajo - ZONA.arriba}px; display: flex; align-items: center; justify-content: center; text-align: center;
  font-family: ${fuente ? 'Estilo, ' : ''}'Arial Black', Impact, sans-serif; font-weight: 900; line-height: 1.02;
  color: ${resaltar ? '#fff' : color}; -webkit-text-stroke: 0.09em #000; paint-order: stroke fill;
  text-shadow: 0 0.06em 0.12em rgba(0,0,0,.6); overflow-wrap: break-word;
}
.acento { color: ${golpe}; }
</style><div class="sombra"></div><div class="titulo"><span id="t">${tituloHtml}</span></div>`
}

test('el HTML compartido es el de antes con las banderas de antes', () => {
  const cuadro = Buffer.from('un cuadro cualquiera').toString('base64')
  const casos: { banderas: string[]; fuente: string | null }[] = [
    { banderas: ['v.mp4', 'p.png', '--titulo', 'Nadie lo vio venir'], fuente: null },
    { banderas: ['v.mp4', 'p.png', '--titulo', '  Con espacios  ', '--color', '#ffd84a'], fuente: null },
    {
      banderas: ['v.mp4', 'p.png', '--titulo', 'El secreto del ÁRBOL', '--resaltar', 'árbol', '--color', 'red'],
      fuente: 'file:///letras/Anton.ttf'
    },
    { banderas: ['v.mp4', 'p.png', '--titulo', 'Sin color', '--resaltar', 'color'], fuente: null },
    { banderas: ['v.mp4', 'p.png', '--titulo', 'No está', '--resaltar', 'nada'], fuente: null },
    { banderas: ['v.mp4', 'p.png', '--titulo', 'Vacío', '--resaltar'], fuente: null },
    { banderas: ['v.mp4', 'p.png', '--titulo', '<b>"A & B"</b>', '--t', '3', '--horizontal'], fuente: null },
    {
      banderas: ['v.mp4', 'p.png', '--titulo=Uno = dos', '--color=#fff', '--resaltar=dos', '--horizontal'],
      fuente: 'file:///C:/letras/x.woff2'
    }
  ]
  for (const { banderas, fuente } of casos) {
    const o = opciones(banderas)
    const nuevo = portadaHtml.htmlPortada({
      ...portadaHtml.opcionesDeBanderas(o),
      fondo: `data:image/jpeg;base64,${cuadro}`,
      fuente
    })
    assert.equal(nuevo, htmlDeAntes(o, cuadro, fuente), banderas.join(' '))
  }
})

test('las banderas nuevas cambian solo lo suyo, siempre dentro de sus límites', () => {
  const base = { titulo: 'Hola mundo', fondo: 'x.jpg', fuente: null }
  const antes = portadaHtml.htmlPortada(base)
  const o = portadaHtml.opcionesDeBanderas(
    opciones(['v', 'p', '--titulo=Hola mundo', '--tamano=999', '--posicion=-3', '--contorno=0.5', '--sombra=0'])
  )
  assert.deepEqual([o.tamano, o.posicion, o.contorno, o.sombra], [280, 0, 0.2, 0])
  const html = portadaHtml.htmlPortada({ ...base, ...o })
  assert.ok(html.startsWith(antes.slice(0, antes.indexOf('</style>'))), 'lo de siempre queda igual, delante')
  assert.match(html, /\.titulo \{ font-size: 280px; \}/)
  assert.match(html, /\.titulo::before \{ content: ''; flex: 0 1 0; \}/)
  assert.match(html, /-webkit-text-stroke: 0\.2em #000; \}/)
  assert.match(html, /\.titulo \{ text-shadow: none; \}/)
})

test('las banderas de unos ajustes, leídas como las lee el script, dan las mismas opciones', () => {
  const ajustes = portadaHtml.normalizarAjustes({
    propuesto: 'Lo que nadie vio',
    titulo: '--Lo que = nadie vio',
    t: 4.2,
    color: '#ffd84a',
    tamano: 150,
    posicion: 0.25,
    contorno: 0.05,
    sombra: 0.3,
    resaltar: 'nadie vio'
  })
  const delScript = portadaHtml.opcionesDeBanderas(opciones(['v', 'p', ...portadaHtml.banderasDe(ajustes)]))
  assert.deepEqual(delScript, portadaHtml.opcionesDeAjustes(ajustes, false))
  assert.equal(delScript.titulo, '--Lo que = nadie vio')
  assert.deepEqual(
    [delScript.tamano, delScript.posicion, delScript.contorno, delScript.sombra, delScript.resaltar],
    [150, 0.25, 0.05, 0.3, 'nadie vio']
  )
  // Sin tamaño, el script ajusta la letra él mismo: no va la bandera.
  assert.ok(!portadaHtml.banderasDe({ ...ajustes, tamano: null }).some((b: string) => b.startsWith('--tamano')))
})

test('portada.json se lee limpio: lo que falta o no vale toma su valor de siempre', () => {
  assert.equal(portadaHtml.normalizarAjustes(null), null)
  assert.equal(portadaHtml.normalizarAjustes([1]), null)
  assert.deepEqual(portadaHtml.normalizarAjustes({ propuesto: 'Hola' }), {
    version: 1,
    propuesto: 'Hola',
    titulo: 'Hola',
    t: null,
    fuente: null,
    color: null,
    tamano: null,
    posicion: 0.5,
    contorno: 0.09,
    sombra: 0.6,
    resaltar: ''
  })
  const raro = portadaHtml.normalizarAjustes({
    propuesto: 7,
    titulo: '',
    t: -2,
    color: 'red; } body { display: none',
    tamano: 10,
    posicion: 2,
    contorno: 'x',
    sombra: 5,
    fuente: '  letras/a.ttf ',
    resaltar: '  hola '
  })
  assert.deepEqual(
    [raro.propuesto, raro.titulo, raro.t, raro.color, raro.tamano, raro.posicion, raro.contorno, raro.sombra],
    ['', '', null, null, 40, 1, 0.09, 1]
  )
  assert.equal(raro.fuente, 'letras/a.ttf')
  assert.equal(raro.resaltar, 'hola')
  // Lo que deja el script: su título es el propuesto y el editado.
  const delScript = portadaHtml.ajustesDeBanderas(opciones(['v', 'p', '--titulo', ' Gran final ', '--color', '#0f0']), {
    t: 3.5,
    fuente: 'fonts/a.ttf'
  })
  assert.deepEqual(
    [delScript.propuesto, delScript.titulo, delScript.t, delScript.fuente, delScript.color, delScript.tamano],
    ['Gran final', 'Gran final', 3.5, 'fonts/a.ttf', '#0f0', null]
  )
})

/** Un clip de prueba de 2 s, sin ajustes. */
const clipDe = (ruta: string): ClipRecorte => ({
  nombre: basename(ruta, '.mp4'),
  ruta,
  duracion: 2,
  desde: 0,
  hasta: 0,
  transicion: '',
  quita: [],
  cortes: [],
  volumen: 1,
  silencio: false,
  audioSeparado: false,
  fadeIn: 0,
  fadeOut: 0
})

test('cuadroEn da el clip bajo el cabezal y su segundo, con el orden, los recortes y la velocidad', () => {
  const a = clipDe('/p/clips/esc-01.mp4')
  const b = clipDe('/p/clips/esc-02.mp4')
  // b primero; a empieza en 0,5 (`desde`) y va al doble.
  const pos = calcularPosiciones([a, b], { 'esc-01': { desde: 0.5, velocidad: 2 } }, ['esc-02', 'esc-01'])
  assert.deepEqual(cuadroEn(pos, 0.25), { ruta: '/p/clips/esc-02.mp4', t: 0.25, crop: undefined })
  const enA = cuadroEn(pos, 2.25)
  assert.equal(enA?.ruta, '/p/clips/esc-01.mp4')
  assert.ok(Math.abs((enA?.t ?? 0) - 1) < 1e-9, `${enA?.t}`)
  // Pasado el final, el último cuadro de lo que se ve; antes del principio, el primero.
  assert.equal(cuadroEn(pos, 99)?.ruta, '/p/clips/esc-01.mp4')
  assert.equal(cuadroEn(pos, -1)?.t, 0)
  // Un congelado da siempre su cuadro; al revés, se cuenta desde el final.
  const c = clipDe('/p/clips/esc-03.mp4')
  assert.equal(cuadroEn(calcularPosiciones([c], { 'esc-03': { congelarEn: 1.5 } }), 0.7)?.t, 1.5)
  const r = cuadroEn(calcularPosiciones([a], { 'esc-01': { reversa: true } }), 0.5)
  assert.ok(Math.abs((r?.t ?? 0) - 1.5) < 1e-9, `${r?.t}`)
  assert.equal(cuadroEn(calcularPosiciones([], {}), 1), null)
})

/** El proyecto de los cuadros: dos clips de 2 s de un solo color, en otra carpeta de la misma card. */
let cuadros = ''
const qc = () => `proyecto=${encodeURIComponent(cuadros)}`

/** El color que más pesa en una imagen: la reduce a un píxel. */
async function colorDe(imagen: Buffer): Promise<'rojo' | 'verde' | 'azul'> {
  const ruta = join(carpeta, `color-${Date.now()}.jpg`)
  writeFileSync(ruta, imagen)
  const { stdout } = await execFileP(
    'ffmpeg',
    ['-v', 'error', '-i', ruta, '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
    {
      encoding: 'buffer'
    }
  )
  const [r, g, b] = stdout as unknown as Buffer
  return r >= g && r >= b ? 'rojo' : g >= b ? 'verde' : 'azul'
}

async function proyectoDeCuadros() {
  if (cuadros) return
  cuadros = join(carpeta, 'trabajo', 'frutinovela', 'cuadros')
  mkdirSync(join(cuadros, 'clips'), { recursive: true })
  for (const [n, c] of [
    ['esc-01', 'red'],
    ['esc-02', 'blue']
  ])
    await execFileP('ffmpeg', [
      ...['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', `color=c=${c}:s=90x160:r=30:d=2`],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(cuadros, 'clips', `${n}.mp4`)]
    ])
}

const ajustesDe = async () => (await fetch(`${base}/api/recortes/portada/ajustes?${qc()}`)).json()

async function aplicar(ajustes: unknown) {
  const r = await fetch(`${base}/api/recortes/portada/aplicar`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ proyecto: cuadros, ajustes })
  })
  return { status: r.status, cuerpo: await r.json() }
}

test('sin portada.json, los ajustes empiezan sin título y con lo de siempre; con él, con lo guardado', {
  skip: !hayFfmpeg
}, async () => {
  await proyectoDeCuadros()
  let d = await ajustesDe()
  assert.equal(d.guardados, false)
  assert.equal(d.vertical, true)
  assert.equal(d.fps, 30)
  assert.ok(Math.abs(d.duracion - 4) < 0.1, `${d.duracion}`)
  assert.deepEqual(
    [d.ajustes.propuesto, d.ajustes.titulo, d.ajustes.t, d.ajustes.tamano, d.ajustes.posicion],
    ['', '', null, null, 0.5]
  )
  assert.equal(d.fuente, null)
  // Lo que dejó el agente: su título propuesto, el segundo y su letra (relativa a la carpeta del JSON).
  mkdirSync(join(cuadros, 'letras'), { recursive: true })
  writeFileSync(join(cuadros, 'letras', 'estilo.ttf'), 'no es una letra de verdad')
  writeFileSync(
    join(cuadros, 'portada.json'),
    JSON.stringify({ propuesto: 'El final', t: 2.5, fuente: 'letras/estilo.ttf', color: '#ffd84a', sombra: 0.2 })
  )
  d = await ajustesDe()
  assert.equal(d.guardados, true)
  assert.deepEqual(
    [d.ajustes.propuesto, d.ajustes.titulo, d.ajustes.t, d.ajustes.color, d.ajustes.sombra],
    ['El final', 'El final', 2.5, '#ffd84a', 0.2]
  )
  assert.match(d.fuente, /^\/api\/recortes\/portada\/fuente\?proyecto=.+&v=\d+$/)
  const letra = await fetch(`${base}${d.fuente}`)
  assert.equal(letra.status, 200)
  assert.equal(await letra.text(), 'no es una letra de verdad')
  rmSync(join(cuadros, 'portada.json'))
  rmSync(join(cuadros, 'letras'), { recursive: true })
})

test('el cuadro sale del clip bajo el cabezal, con el orden del Editor, al tamaño de la portada', {
  skip: !hayFfmpeg
}, async () => {
  await proyectoDeCuadros()
  const cuadro = async (t: number) => {
    const r = await fetch(`${base}/api/recortes/portada/cuadro?${qc()}&t=${t}`)
    assert.equal(r.status, 200)
    assert.equal(r.headers.get('content-type'), 'image/jpeg')
    return Buffer.from(await r.arrayBuffer())
  }
  assert.equal(await colorDe(await cuadro(0.5)), 'rojo')
  assert.equal(await colorDe(await cuadro(3)), 'azul')
  const img = join(carpeta, 'cuadro.jpg')
  writeFileSync(img, await cuadro(1))
  assert.equal(await tamano(img), '1080x1920')
  // Con el orden del Editor cambiado, bajo el cabezal hay otro clip.
  writeFileSync(join(cuadros, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, orden: ['esc-02', 'esc-01'] }))
  assert.equal(await colorDe(await cuadro(0.5)), 'azul')
  // Horizontal: la miniatura.
  writeFileSync(
    join(cuadros, 'recortes.json'),
    JSON.stringify({ version: 2, clips: {}, orden: ['esc-02', 'esc-01'], formato: 'horizontal' })
  )
  writeFileSync(img, await cuadro(1))
  assert.equal(await tamano(img), '1280x720')
  rmSync(join(cuadros, 'recortes.json'))
  assert.equal((await fetch(`${base}/api/recortes/portada/cuadro?${qc()}&t=abc`)).status, 400)
})

test('aplicar dibuja la portada del cuadro con sus ajustes, guarda portada.json y se deshace', {
  skip: !hayFfmpeg
}, async () => {
  await proyectoDeCuadros()
  const portada = join(cuadros, 'portada.png')
  const json = join(cuadros, 'portada.json')
  // La de antes, del agente, con su portada.json.
  writeFileSync(portada, readFileSync(await imagen('del-agente.png', 1080, 1920, 'green')))
  const delAgente = JSON.stringify({ propuesto: 'Lo que nadie vio', t: 1 })
  writeFileSync(json, delAgente)
  const antes = ejecuciones.length
  const enviados = {
    propuesto: 'Otro propuesto que no cuenta',
    titulo: 'Nadie lo vio venir',
    t: 3,
    tamano: 999,
    posicion: 0.2,
    contorno: 0.04,
    sombra: 0,
    resaltar: 'venir'
  }
  let r = await aplicar(enviados)
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.equal(r.cuerpo.portada.existe, true)
  assert.equal(ejecuciones.length, antes + 1)
  const [script, fondo, salida, ...banderas] = ejecuciones.at(-1) as string[]
  assert.match(script, /portada_sin_ia\.mjs$/)
  assert.match(fondo, /\.jpg$/)
  assert.match(salida, /\.png$/)
  assert.ok(!salida.startsWith(cuadros), 'se dibuja fuera del proyecto y luego se pone en su sitio')
  assert.deepEqual(banderas, [
    '--titulo=Nadie lo vio venir',
    '--resaltar=venir',
    '--tamano=280',
    '--posicion=0.2',
    '--contorno=0.04',
    '--sombra=0'
  ])
  // El temporal ya no está, y la portada nueva es la que dibujó (magenta), en el archivo que lee unir.py.
  assert.equal(existsSync(fondo), false)
  assert.equal(await tamano(portada), '1080x1920')
  // El propuesto no lo cambia el Editor: sigue siendo el del agente.
  const guardado = JSON.parse(readFileSync(json, 'utf8'))
  assert.deepEqual(
    [guardado.propuesto, guardado.titulo, guardado.t, guardado.tamano, guardado.resaltar],
    ['Lo que nadie vio', 'Nadie lo vio venir', 3, 280, 'venir']
  )
  // La de antes, a la Papelera; «Deshacer» devuelve la portada y su portada.json.
  assert.deepEqual(readFileSync(enPapelera.at(-1) as string), readFileSync(join(carpeta, 'del-agente.png')))
  r = await deshacerEn(cuadros)
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.deepEqual(readFileSync(portada), readFileSync(join(carpeta, 'del-agente.png')))
  assert.equal(readFileSync(json, 'utf8'), delAgente)
  rmSync(portada)
  rmSync(json)

  // Sin portada.json antes: deshacer lo quita. Y en horizontal, la miniatura con `--horizontal`.
  writeFileSync(join(cuadros, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, formato: 'horizontal' }))
  r = await aplicar({ titulo: 'Mira esto', t: 0.5 })
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.ok((ejecuciones.at(-1) as string[]).includes('--horizontal'))
  assert.equal(await tamano(portada), '1280x720')
  assert.equal(JSON.parse(readFileSync(json, 'utf8')).propuesto, '')
  r = await deshacerEn(cuadros)
  assert.equal(r.status, 200)
  assert.equal(existsSync(portada), false)
  assert.equal(existsSync(json), false)
  rmSync(join(cuadros, 'recortes.json'))
})

test('aplicar sin título o con un render que falla no cambia nada', { skip: !hayFfmpeg }, async () => {
  await proyectoDeCuadros()
  const antes = ejecuciones.length
  let r = await aplicar({ titulo: '   ', t: 1 })
  assert.equal(r.status, 400)
  assert.equal(ejecuciones.length, antes)
  r = await aplicar('no son ajustes')
  assert.equal(r.status, 400)
  // El render que no deja imagen (Chrome no abrió): un error y la portada como estaba.
  r = await aplicar({ titulo: 'Falla del render', t: 1 })
  assert.equal(r.status, 500, JSON.stringify(r.cuerpo))
  assert.equal(existsSync(join(cuadros, 'portada.png')), false)
  assert.equal(existsSync(join(cuadros, 'portada.json')), false)
})

const deshacerEn = async (p: string) => {
  const r = await fetch(`${base}/api/recortes/portada/deshacer`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ proyecto: p })
  })
  return { status: r.status, cuerpo: await r.json() }
}
