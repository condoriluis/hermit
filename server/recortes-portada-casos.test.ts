import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { ServerPush } from '../shared/types.ts'
import { json, responderError } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Lo de la portada que no cubría `recortes-portada.test.ts` (issue 411): cuándo no se cambia (con un export en curso o
 * una Papelera que falla), cuándo no se deshace, a quién avisa, el recorte del clip en el cuadro y cómo se dibuja con
 * Node. Corre la API del Editor sobre una app de mentira: su `unir.py` espera a que el test lo suelte, y su
 * `portada_sin_ia.mjs` copia el cuadro sin abrir Chrome.
 */

const APP = fileURLToPath(new URL('..', import.meta.url))
const python = rutaPython()
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(python, ['--version']).error

let carpeta = ''
let base = ''
let cerrar = async () => {}
let papeleraFalla = false
const avisos: ServerPush[] = []

const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args])

/** Una imagen de un solo color, de 90×160. */
function imagen(nombre: string, color: string): Buffer {
  const ruta = join(carpeta, nombre)
  ffmpeg('-f', 'lavfi', '-i', `color=c=${color}:s=90x160`, '-frames:v', '1', ruta)
  return readFileSync(ruta)
}

/** El color de la imagen, reducida a un píxel. */
function colorDe(bytes: Buffer): 'rojo' | 'verde' | 'azul' {
  const ruta = join(carpeta, 'color.img')
  writeFileSync(ruta, bytes)
  const [r, g, b] = execFileSync('ffmpeg', [
    ...['-v', 'error', '-nostdin', '-i', ruta, '-vf', 'scale=1:1'],
    ...['-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']
  ])
  return r >= g && r >= b ? 'rojo' : g >= b ? 'verde' : 'azul'
}

/** Un proyecto con un clip de 1 s: la mitad de arriba roja y la de abajo azul. */
function nuevoProyecto(nombre: string): string {
  const proyecto = join(carpeta, 'trabajo', 'frutinovela', nombre)
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  ffmpeg(
    ...['-f', 'lavfi', '-i', 'color=c=red:s=90x80:r=30:d=1', '-f', 'lavfi', '-i', 'color=c=blue:s=90x80:r=30:d=1'],
    ...['-filter_complex', 'vstack', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'],
    join(proyecto, 'clips', 'esc-01.mp4')
  )
  return proyecto
}

before(async () => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-portada-casos-'))
  const app = join(carpeta, 'app')
  const scripts = join(app, 'skills', 'video-base', 'scripts')
  mkdirSync(scripts, { recursive: true })
  // El export espera a que el test deje el archivo `suelta` (30 s como mucho).
  writeFileSync(
    join(scripts, 'unir.py'),
    `import os, time\nfor _ in range(600):\n    if os.path.exists(${JSON.stringify(join(carpeta, 'suelta'))}): break\n    time.sleep(0.05)\n`
  )
  // La portada: la imagen de fondo tal cual; con el título «falla», cinco líneas de error y nada más.
  writeFileSync(
    join(scripts, 'portada_sin_ia.mjs'),
    `import { appendFileSync, copyFileSync } from 'node:fs'
appendFileSync(${JSON.stringify(join(carpeta, 'dibujos.txt'))}, process.argv[3] + '\\n')
if (process.argv.includes('--titulo=falla')) {
  console.error('uno\\ndos\\ntres\\ncuatro\\ncinco')
  process.exit(3)
}
if (!process.argv.includes('--titulo=vacia')) copyFileSync(process.argv[2], process.argv[3])
`
  )
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'frutinovela')
  if (!card) throw new Error('cards.json no tiene la card frutinovela')
  const cards = [{ ...card, cwd: join(carpeta, 'trabajo', 'frutinovela') }]
  const { api } = recortes(
    app,
    () => cards,
    {} as Sessions,
    () => false,
    () => '',
    (m) => avisos.push(m),
    {
      papelera: async (rutas) => {
        if (papeleraFalla) return rutas
        for (const r of rutas) renameSync(r, join(carpeta, `tirada-${Date.now()}-${Math.random()}`))
        return []
      }
    }
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) json(res, 404, { error: 'No existe' })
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
  if (carpeta) rmSync(carpeta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
})

const q = (proyecto: string) => `proyecto=${encodeURIComponent(proyecto)}`
const pedir = async (ruta: string, body: Buffer | object) => {
  const r = await fetch(`${base}/api/recortes${ruta}`, {
    method: 'POST',
    body: Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body)
  })
  return { status: r.status, cuerpo: await r.json() }
}
const importar = (proyecto: string, bytes: Buffer) => pedir(`/portada?${q(proyecto)}`, bytes)
const deshacer = (proyecto: string) => pedir('/portada/deshacer', { proyecto })
const aplicar = (proyecto: string, ajustes: object) => pedir('/portada/aplicar', { proyecto, ajustes })

test('con un export en curso no se cambia la portada, ni importada ni desde un cuadro', { skip: !hay }, async () => {
  const proyecto = nuevoProyecto('exportando')
  assert.equal((await pedir('/rearmar', { proyecto })).status, 200)
  const cuerpo = {
    error: 'Se está exportando el video: cambia la portada cuando termine.',
    clave: 'exportar.portadaMientrasExporta'
  }
  assert.deepEqual(await importar(proyecto, imagen('a.png', 'green')), { status: 409, cuerpo })
  assert.deepEqual(await aplicar(proyecto, { titulo: 'Hola', t: 0 }), { status: 409, cuerpo })
  assert.equal(existsSync(join(proyecto, 'portada.png')), false)
  writeFileSync(join(carpeta, 'suelta'), '')
  for (let i = 0; i < 300; i++) {
    const { estado } = await (await fetch(`${base}/api/recortes/estado?${q(proyecto)}`)).json()
    if (estado !== 'corriendo') break
    await new Promise((listo) => setTimeout(listo, 100))
  }
  assert.equal((await importar(proyecto, imagen('a.png', 'green'))).status, 200, 'al acabar, sí')
})

test('si la Papelera no puede con la portada, ni se cambia ni se deshace', { skip: !hay }, async () => {
  const proyecto = nuevoProyecto('papelera')
  const portada = join(proyecto, 'portada.png')
  assert.equal((await importar(proyecto, imagen('v.png', 'green'))).status, 200)
  const verde = readFileSync(portada)
  papeleraFalla = true
  try {
    const r = await importar(proyecto, imagen('z.png', 'blue'))
    assert.equal(r.status, 409)
    assert.match(r.cuerpo.error, /^No pude mandar la portada de antes a la Papelera/)
    const d = await deshacer(proyecto)
    assert.equal(d.status, 409)
    assert.match(d.cuerpo.error, /^No pude mandar la portada a la Papelera/)
    assert.deepEqual(readFileSync(portada), verde)
  } finally {
    papeleraFalla = false
  }
  // El cambio que no se pudo deshacer se deshace cuando la Papelera vuelve.
  assert.equal((await deshacer(proyecto)).status, 200)
  assert.equal(existsSync(portada), false)
})

test('una portada que cambió por fuera ya no se deshace', { skip: !hay }, async () => {
  const proyecto = nuevoProyecto('por-fuera')
  const portada = join(proyecto, 'portada.png')
  assert.equal((await importar(proyecto, imagen('v.png', 'green'))).status, 200)
  writeFileSync(portada, 'la del agente')
  assert.deepEqual(await deshacer(proyecto), {
    status: 409,
    cuerpo: {
      error: 'La portada cambió después: ese cambio ya no se puede deshacer.',
      clave: 'exportar.portadaCambioDespues'
    }
  })
  assert.equal(readFileSync(portada, 'utf8'), 'la del agente')
  assert.deepEqual((await deshacer(proyecto)).cuerpo, {
    error: 'No hay un cambio de portada que deshacer.',
    clave: 'exportar.sinCambioDePortada'
  })
})

test('dos imágenes a la vez entran de una en una, y «Deshacer» vuelve a la primera', { skip: !hay }, async () => {
  const proyecto = nuevoProyecto('a-la-vez')
  const portada = join(proyecto, 'portada.png')
  avisos.length = 0
  const [verde, azul] = [imagen('v.png', 'green'), imagen('z.png', 'blue')]
  const estados = (await Promise.all([importar(proyecto, verde), importar(proyecto, azul)])).map((r) => r.status)
  assert.deepEqual(estados, [200, 200])
  const ultima = colorDe(readFileSync(portada))
  assert.equal((await deshacer(proyecto)).status, 200)
  assert.equal(colorDe(readFileSync(portada)), ultima === 'azul' ? 'verde' : 'azul')
  // Cada cambio, y el deshacer, avisa al Editor.
  assert.deepEqual(avisos, Array(3).fill({ type: 'recortes', proyecto, evento: 'timeline' }))
})

test('la que va a un .jpg se escribe en JPG, y en un .png en PNG', { skip: !hay }, async () => {
  const proyecto = nuevoProyecto('formatos')
  const propia = join(proyecto, 'portada', 'frutinovela-formatos.jpg')
  mkdirSync(join(proyecto, 'portada'))
  writeFileSync(propia, 'la de antes')
  assert.equal((await importar(proyecto, imagen('v.png', 'green'))).status, 200)
  assert.equal(readFileSync(propia).subarray(0, 3).toString('hex'), 'ffd8ff')
  rmSync(propia)
  assert.equal((await importar(proyecto, imagen('v.jpg', 'green'))).status, 200)
  assert.equal(readFileSync(join(proyecto, 'portada.png')).subarray(1, 4).toString(), 'PNG')
})

test('el cuadro lleva el recorte del clip', { skip: !hay }, async () => {
  const proyecto = nuevoProyecto('recorte')
  const cuadro = async (crop: object) => {
    writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips: { 'esc-01': { crop } } }))
    const r = await fetch(`${base}/api/recortes/portada/cuadro?${q(proyecto)}&t=0.5`)
    assert.equal(r.status, 200)
    return colorDe(Buffer.from(await r.arrayBuffer()))
  }
  assert.equal(await cuadro({ x: 0, y: 0, w: 1, h: 0.4 }), 'rojo')
  assert.equal(await cuadro({ x: 0, y: 0.6, w: 1, h: 0.4 }), 'azul')
})

test('la portada desde un cuadro la dibuja Node, y si falla dice sus tres últimas líneas', { skip: !hay }, async () => {
  const proyecto = nuevoProyecto('dibujar')
  const r = await aplicar(proyecto, { titulo: 'Hola' })
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
  assert.equal(r.cuerpo.portada.existe, true)
  // Sin segundo, el 40 % de la línea de tiempo.
  assert.equal(JSON.parse(readFileSync(join(proyecto, 'portada.json'), 'utf8')).t, 0.4)
  assert.deepEqual(await aplicar(proyecto, { titulo: 'falla', t: 0 }), {
    status: 500,
    cuerpo: {
      error: 'No pude dibujar la portada: tres cuatro cinco',
      clave: 'exportar.portadaNoSale',
      datos: ['tres cuatro cinco']
    }
  })
  assert.deepEqual(await aplicar(proyecto, { titulo: 'vacia', t: 0 }), {
    status: 500,
    cuerpo: { error: 'No pude dibujar la portada: el navegador no dejó la imagen.', clave: 'exportar.portadaSinImagen' }
  })
  // Cada una se dibujó en su carpeta temporal, que ya no está.
  const dibujos = readFileSync(join(carpeta, 'dibujos.txt'), 'utf8').trim().split('\n')
  assert.equal(new Set(dibujos).size, 3)
  assert.deepEqual(
    dibujos.filter((f) => f.startsWith(proyecto) || existsSync(dirname(f))),
    []
  )
})

test('sin portada o sin letra propia, sus direcciones son 404', { skip: !hay }, async () => {
  const proyecto = nuevoProyecto('sin-nada')
  const ver = async (sub: string) => {
    const r = await fetch(`${base}/api/recortes/portada${sub}?${q(proyecto)}`)
    return { status: r.status, cuerpo: await r.json() }
  }
  assert.deepEqual(await ver(''), {
    status: 404,
    cuerpo: { error: 'El proyecto aún no tiene portada.', clave: 'exportar.sinPortada' }
  })
  assert.deepEqual(await ver('/fuente'), {
    status: 404,
    cuerpo: { error: 'La portada no tiene letra propia.', clave: 'exportar.portadaSinLetra' }
  })
  // Un archivo que no es una letra no se sirve, aunque lo diga `portada.json`.
  writeFileSync(join(proyecto, 'portada.json'), JSON.stringify({ fuente: 'recortes.json' }))
  writeFileSync(join(proyecto, 'recortes.json'), '{}')
  assert.equal((await ver('/fuente')).status, 404)
})
