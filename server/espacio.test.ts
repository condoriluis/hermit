import assert from 'node:assert/strict'
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join, parse } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import type { Espacio } from '../shared/types.ts'
import {
  adjuntosSueltos,
  bajados,
  cachesPython,
  cachesViejas,
  compartir,
  espacio,
  mismoArbol,
  raizDelEstilo,
  regenerables
} from './espacio.ts'
import { responderError } from './http.ts'
import type { Sessions } from './sessions.ts'
import { cambiarTrabajo } from './trabajo.ts'

afterEach(() => ponerIdioma('es-419'))

function carpeta(t: { after(fn: () => void): void }) {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-espacio-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  const poner = (ruta: string, texto = 'x') => {
    mkdirSync(join(raiz, ruta, '..'), { recursive: true })
    writeFileSync(join(raiz, ruta), texto)
  }
  return { raiz, poner }
}

const lock = (paquetes: Record<string, unknown>, nombre = 'video') =>
  JSON.stringify({ name: nombre, lockfileVersion: 3, packages: { '': { name: nombre }, ...paquetes } })

test('de out/ solo cuenta lo que un render rehace, nunca el video final', (t) => {
  const { raiz, poner } = carpeta(t)
  poner('out/el-diff-final.mp4')
  poner('out/partes/tramo-1.mov')
  poner('out/redes/partes/a.mov')
  poner('out/redes/_bundle_rev/index.html')
  poner('out/_render-123.mp4')
  poner('out/_viejo-1-final.mp4')
  poner('out/video.mp4.remotion-in-progress')
  poner('public/partes/no.mov') // fuera de out/
  const hallados = regenerables(raiz)
    .map((r) => r.slice(raiz.length + 1).replaceAll('\\', '/'))
    .sort()
  assert.deepEqual(hallados, [
    'out/_render-123.mp4',
    'out/_viejo-1-final.mp4',
    'out/partes',
    'out/redes/_bundle_rev',
    'out/redes/partes',
    'out/video.mp4.remotion-in-progress'
  ])
})

test('los videos bajados se cuentan una vez aunque estén enlazados en dos carpetas', (t) => {
  const { raiz, poner } = carpeta(t)
  poner('a/fuentes/tema/video.mp4', '1234567890')
  poner('a/fuentes/tema/video.info.json', '{}')
  poner('a/fuentes/voz/video.mp4', 'mi voz') // sin video.info.json: no se bajó, se queda
  mkdirSync(join(raiz, 'b', 'fuentes', 'tema'), { recursive: true })
  linkSync(join(raiz, 'a/fuentes/tema/video.mp4'), join(raiz, 'b/fuentes/tema/video.mp4'))
  poner('b/fuentes/tema/video.info.json', '{}')
  const vistos = new Set<string>()
  const a = bajados(join(raiz, 'a'), vistos)
  const b = bajados(join(raiz, 'b'), vistos)
  assert.deepEqual(
    a.map((v) => v.bytes),
    [10]
  )
  assert.deepEqual(
    b.map((v) => v.bytes),
    [0]
  )
})

test('el mismo árbol de paquetes aunque cambie la raíz o el orden', (t) => {
  const { raiz, poner } = carpeta(t)
  poner('a.json', lock({ 'node_modules/remotion': { version: '4.0.532', resolved: 'r' } }, 'uno'))
  poner(
    'b.json',
    JSON.stringify({
      packages: { 'node_modules/remotion': { resolved: 'r', version: '4.0.532' }, '': { name: 'dos' } }
    })
  )
  poner('c.json', lock({ 'node_modules/remotion': { version: '4.0.533' } }))
  assert.ok(mismoArbol(join(raiz, 'a.json'), join(raiz, 'b.json')))
  assert.ok(!mismoArbol(join(raiz, 'a.json'), join(raiz, 'c.json')))
  assert.ok(!mismoArbol(join(raiz, 'a.json'), join(raiz, 'no-existe.json')))
})

test('de las cachés de webpack quedan las dos más nuevas de cada tipo', (t) => {
  const { raiz, poner } = carpeta(t)
  const nm = join(raiz, 'node_modules')
  ;['vieja', 'media', 'nueva'].forEach((h, i) => {
    poner(`node_modules/.cache/webpack/remotion-production-4.0.532/${h}/0.pack`)
    const d = join(nm, '.cache/webpack/remotion-production-4.0.532', h)
    utimesSync(d, new Date(1e12 + i * 1e6), new Date(1e12 + i * 1e6))
  })
  poner('node_modules/.cache/webpack/remotion-development-4.0.532/sola/0.pack')
  assert.deepEqual(
    cachesViejas(nm).map((d) => d.split(/[\\/]/).pop()),
    ['vieja']
  )
})

test('una copia propia de node_modules pasa a ser la compartida y luego se enlaza', async (t) => {
  const { raiz, poner } = carpeta(t)
  for (const f of ['package.json', 'package-lock.json']) poner(`plantilla/${f}`, '{}')
  for (const v of ['uno', 'dos']) {
    poner(`${v}/node_modules/remotion/index.js`, v)
    poner(`${v}/node_modules/@remotion/cli/index.js`)
  }
  const casa = join(raiz, 'casa')
  await compartir(join(raiz, 'uno', 'node_modules'), casa, join(raiz, 'plantilla'))
  // La primera no copia: la suya pasa a la casa, y la del segundo se borra y se enlaza a esa.
  assert.equal(readFileSync(join(casa, 'node_modules/remotion/index.js'), 'utf8'), 'uno')
  await compartir(join(raiz, 'dos', 'node_modules'), casa, join(raiz, 'plantilla'))
  for (const v of ['uno', 'dos']) {
    assert.ok(lstatSync(join(raiz, v, 'node_modules')).isSymbolicLink())
    assert.equal(
      realpathSync(join(raiz, v, 'node_modules')).toLowerCase(),
      realpathSync(join(casa, 'node_modules')).toLowerCase()
    )
  }
  assert.equal(readFileSync(join(raiz, 'dos/node_modules/remotion/index.js'), 'utf8'), 'uno')
  assert.ok(existsSync(join(casa, 'package-lock.json')))
})

test('la raíz del estilo: lo oculto y vacío se va solo, lo demás a revisión, marca.json no', (t) => {
  const { raiz, poner } = carpeta(t)
  mkdirSync(join(raiz, '.gemini'), { recursive: true }) // vacío: lo crean las herramientas del agente
  mkdirSync(join(raiz, '.claude', 'skills'), { recursive: true }) // con contenido: a revisar
  mkdirSync(join(raiz, '.git'), { recursive: true }) // control de versiones: no se toca
  mkdirSync(join(raiz, 'episodio-1'), { recursive: true }) // carpeta visible: episodio o recurso, no se toca
  poner('marca.json', '{}')
  poner('edit_readme_voice.py')
  poner('.env', 'x')
  const { vacios, sueltos } = raizDelEstilo(raiz)
  assert.deepEqual(
    vacios.map((r) => r.split(/[\\/]/).pop()),
    ['.gemini']
  )
  assert.deepEqual(sueltos.map((r) => r.split(/[\\/]/).pop()).sort(), ['.claude', '.env', 'edit_readme_voice.py'])
})

test('los __pycache__ y .pyc de un episodio se regeneran solos', (t) => {
  const { raiz, poner } = carpeta(t)
  poner('episodio/voz/adaptar.py')
  poner('episodio/voz/__pycache__/adaptar.cpython-312.pyc')
  poner('episodio/__pycache__/x.pyc')
  poner('episodio/public/hola.pyc') // .pyc suelto también cuenta
  poner('episodio/node_modules/no-se-baja.pyc') // node_modules no se recorre
  poner('episodio/out/__pycache__/no.pyc') // out tampoco: es del render
  const hallados = cachesPython(join(raiz, 'episodio'))
    .map((r) => r.slice(raiz.length + 1).replaceAll('\\', '/'))
    .sort()
  assert.deepEqual(hallados, ['episodio/__pycache__', 'episodio/public/hola.pyc', 'episodio/voz/__pycache__'])
})

test('los adjuntos viejos que ningún hilo nombra son los sueltos', async (t) => {
  const { raiz, poner } = carpeta(t)
  poner('data/attachments/1700000000001-foto.png')
  poner('data/attachments/1700000000002-otra foto.png')
  poner('data/attachments/1700000000003-portada.png')
  poner('data/attachments/1900000000004-nueva.png')
  poner('data/sessions/a.jsonl', '{"texto":"C:\\\\app\\\\data\\\\attachments\\\\1700000000001-foto.png"}')
  poner('data/redes.json', '{"miniatura":"1700000000003-portada.png"}')
  const viejo = new Date(1.7e12)
  for (const n of ['1700000000001-foto.png', '1700000000002-otra foto.png', '1700000000003-portada.png'])
    utimesSync(join(raiz, 'data/attachments', n), viejo, viejo)
  const sueltos = await adjuntosSueltos(raiz, 1.75e12)
  assert.deepEqual(
    sueltos.map((s) => s.split(/[\\/]/).pop()),
    ['1700000000002-otra foto.png']
  )
})

/** Pide a `/api/espacio` como `server/index.ts`: lo que lanza la ruta lo contesta `responderError`. */
function rutas(app: string) {
  const { api } = espacio({
    app,
    sessions: { list: () => [] } as unknown as Sessions,
    cards: () => [],
    ocupado: () => null,
    escribiendo: () => [],
    python: async () => null
  })
  return async (metodo: string, cuerpo?: unknown) => {
    const r = { status: 0, texto: '' }
    const res = {
      writeHead(n: number) {
        r.status = n
        return res
      },
      end(x: string) {
        r.texto = x
      }
    } as unknown as ServerResponse
    const trozos = cuerpo === undefined ? [] : [Buffer.from(JSON.stringify(cuerpo))]
    const req = Object.assign(Readable.from(trozos), { method: metodo, headers: {} }) as unknown as IncomingMessage
    await api(req, res, '/api/espacio').catch((e) => responderError(res, e))
    return { status: r.status, datos: JSON.parse(r.texto) }
  }
}

test('un error de «Espacio en disco» sale en el idioma de la app, con su `clave` y el mismo estado', async (t) => {
  const { raiz } = carpeta(t)
  const pedir = rutas(raiz)
  for (const [idioma, ocupado, grupo] of [
    ['es-419', 'Ya se está liberando espacio. Espera a que termine.', 'No conozco ese grupo.'],
    ['en', 'Space is already being freed up. Wait for it to finish.', 'I don’t know that group.']
  ] as const) {
    ponerIdioma(idioma)
    // Dos a la vez: la segunda llega mientras la primera borra.
    const [uno, dos] = await Promise.all([pedir('POST', { grupos: [] }), pedir('POST', { grupos: [] })])
    assert.equal(uno.status, 200)
    assert.deepEqual(dos, { status: 409, datos: { error: ocupado, clave: 'espacio.ocupado' } })
    assert.deepEqual(await pedir('POST', { grupos: ['x'] }), { status: 400, datos: { error: `grupos.0: ${grupo}` } })
  }
})

test('los nombres de lo que se borra salen en el idioma de la app; qué es seguro no cambia', async (t) => {
  const { raiz } = carpeta(t)
  const pedir = rutas(raiz)
  const leer = async () => ((await pedir('GET')).datos as Espacio).grupos
  const es = await leer()
  ponerIdioma('en')
  const en = await leer()
  assert.equal(es[0].nombre, 'Temporales de los renders')
  assert.equal(en[0].nombre, 'Temporary render files')
  const sinTexto = (grupos: Espacio['grupos']) => grupos.map(({ id, seguro }) => ({ id, seguro }))
  assert.deepEqual(sinTexto(en), sinTexto(es))
  assert.deepEqual(
    es.filter((g) => g.seguro).map((g) => g.id),
    ['temporales', 'renders', 'modulos', 'caches', 'perfiles', 'agentes']
  )
})

test('la carpeta de trabajo que no puede ser dice por qué, en el idioma de la app', (t) => {
  const { raiz } = carpeta(t)
  const disco = parse(raiz).root
  const malo = (texto: string) =>
    assert.throws(() => cambiarTrabajo(raiz, disco), { message: texto, clave: 'espacio.raizDelDisco', status: 400 })
  malo('Elige una carpeta, no la raíz del disco.')
  ponerIdioma('en')
  malo('Choose a folder, not the root of the disk.')
})
