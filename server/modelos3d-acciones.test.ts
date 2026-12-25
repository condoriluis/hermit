import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import test from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { MODELO3D_CARD } from '../shared/modelos3d.ts'
import type { SessionMeta } from '../shared/types.ts'
import { responderError } from './http.ts'
import { idDe, mensajeNuevo, modelos3dAcciones } from './modelos3d-acciones.ts'

test('el id sale del nombre, sin acentos ni signos', () => {
  assert.equal(idDe('Caja Fuerte Mágica!'), 'caja-fuerte-magica')
  assert.equal(idDe('¡¡'), 'modelo')
})

test('el primer mensaje lleva lo pedido y apunta a la skill', () => {
  const m = mensajeNuevo('  Una caja fuerte que se abre ', true)
  assert.match(m, /skill modelos-3d/)
  assert.match(m, /imagen que te mando/)
  assert.match(m, /\n\nUna caja fuerte que se abre$/)
  assert.doesNotMatch(mensajeNuevo('x', false), /imagen/)
})

/** Un servidor con las rutas, una biblioteca de mentira y sesiones que apuntan lo que se les manda. */
async function montar() {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-m3d-'))
  const biblioteca = join(dir, 'skills', 'modelos-3d')
  mkdirSync(join(biblioteca, 'modelos', 'moneda'), { recursive: true })
  writeFileSync(join(biblioteca, 'modelos', 'moneda', 'modelo.json'), '{}')
  const adjuntos = join(dir, 'adjuntos')
  mkdirSync(adjuntos)
  const trabajo = join(dir, 'trabajo', 'modelos-3d')
  const hilos: { meta: SessionMeta; texto?: string; imagenes?: string[] }[] = []
  const corridas: { args: string[]; cwd: string; glb: string }[] = []
  const api = modelos3dAcciones({
    sessions: {
      create: (i) => {
        const meta = { id: `h${hilos.length + 1}`, ...i, createdAt: 0, updatedAt: 0, running: false } as SessionMeta
        hilos.push({ meta })
        return meta
      },
      send: (_id, texto, _skill, imagenes) => Object.assign(hilos[hilos.length - 1], { texto, imagenes })
    },
    skillRef: (name) => ({ name, path: '/skills/modelos-3d/SKILL.md' }),
    modelo: (p) => ({ model: p.model ?? 'claude-x', effort: p.effort }),
    adjuntos,
    biblioteca,
    trabajo,
    python: () => 'python',
    ejecutar: async (_p, args, cwd) => {
      const glb = args[args.indexOf('importar') + 1]
      corridas.push({ args, cwd, glb: readFileSync(glb, 'latin1') })
      // Como modelos.py: arma el proyecto de prueba dentro de la carpeta temporal.
      mkdirSync(join(args[args.indexOf('--proyecto') + 1], 'public'), { recursive: true })
      return args.includes('falla')
        ? { codigo: 1, salida: 'uno\nEl .glb pide KHR_x' }
        : { codigo: 0, salida: `vista\nimportado: ${idDe(args[args.indexOf('--nombre') + 1])}\n` }
    }
  })
  // Los errores se contestan como en `server/index.ts`.
  const server: Server = createServer(async (req, res) => {
    try {
      if (!(await api.api(req, res, new URL(req.url!, 'http://x')))) res.writeHead(404).end('{}')
    } catch (error) {
      responderError(res, error)
    }
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const cerrar = async () => {
    await new Promise((ok) => server.close(ok))
    rmSync(dir, { recursive: true, force: true })
  }
  return { base, hilos, corridas, adjuntos, trabajo, cerrar }
}

const post = (url: string, cuerpo: unknown) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) })

test('POST /nuevo abre un hilo de la card oculta, cada uno en su carpeta', async () => {
  const m = await montar()
  try {
    const imagen = join(m.adjuntos, '1-ref.png')
    writeFileSync(imagen, 'png')
    assert.equal(
      (
        await post(`${m.base}/api/modelos3d/nuevo`, {
          descripcion: 'Caja fuerte con rueda',
          referencia: imagen,
          model: 'claude-y'
        })
      ).status,
      200
    )
    assert.equal((await post(`${m.base}/api/modelos3d/nuevo`, { descripcion: 'Caja fuerte con rueda' })).status, 200)
    const [a, b] = m.hilos
    assert.equal(a.meta.cardId, MODELO3D_CARD.id)
    assert.equal(a.meta.model, 'claude-y')
    assert.deepEqual(a.imagenes, [imagen])
    assert.match(a.texto ?? '', /Caja fuerte con rueda/)
    // Dos hilos a la vez no comparten proyecto.
    assert.equal(basename(a.meta.cwd), 'caja-fuerte-con-rueda')
    assert.equal(basename(b.meta.cwd), 'caja-fuerte-con-rueda-2')
    assert.ok(existsSync(a.meta.cwd) && existsSync(b.meta.cwd))
    // Sin descripción, o con una imagen que no se subió desde Hermit, no abre nada.
    assert.equal((await post(`${m.base}/api/modelos3d/nuevo`, { descripcion: '  ' })).status, 400)
    assert.equal(
      (
        await post(`${m.base}/api/modelos3d/nuevo`, {
          descripcion: 'x',
          referencia: join(m.adjuntos, '..', 'fuera.png')
        })
      ).status,
      400
    )
    assert.equal(
      (await post(`${m.base}/api/modelos3d/nuevo`, { descripcion: 'x', referencia: join(m.adjuntos, 'no-esta.png') }))
        .status,
      400
    )
    assert.equal(m.hilos.length, 2)
  } finally {
    await m.cerrar()
  }
})

test('POST /importar pasa el .glb a modelos.py y no deja nada temporal, salga bien o mal', async () => {
  const m = await montar()
  try {
    const glb = Buffer.from('glTF\x02\x00\x00\x00', 'latin1')
    const r = await fetch(
      `${m.base}/api/modelos3d/importar?nombre=${encodeURIComponent('Robot Rojo')}&categoria=Objetos&licencia=CC0`,
      { method: 'POST', body: glb }
    )
    assert.equal(r.status, 200)
    assert.deepEqual(await r.json(), { id: 'robot-rojo' })
    const { args, glb: recibido } = m.corridas[0]
    assert.equal(recibido, glb.toString('latin1'))
    assert.ok(args.includes('Robot Rojo') && args.includes('CC0') && args.includes('--proyecto'))

    const mal = await fetch(`${m.base}/api/modelos3d/importar?nombre=falla`, { method: 'POST', body: glb })
    assert.equal(mal.status, 500)
    assert.match(((await mal.json()) as { error: string }).error, /pide KHR_x/)
    // Ni la subida ni el proyecto de prueba se quedan: la única copia es la de la biblioteca.
    assert.deepEqual(readdirSync(m.trabajo), [])

    assert.equal((await fetch(`${m.base}/api/modelos3d/importar`, { method: 'POST', body: glb })).status, 400)
    assert.equal(
      (await fetch(`${m.base}/api/modelos3d/importar?nombre=Moneda`, { method: 'POST', body: glb })).status,
      409
    )
    assert.equal(m.corridas.length, 2)
  } finally {
    await m.cerrar()
  }
})

/** Un POST de `trozos` por trozos, o con el `content-length` que se diga. Si le cortan la conexión, falla. */
function subir(url: string, trozos: Iterable<Buffer>, cabeceras: Record<string, string> = {}) {
  return new Promise<{ status?: number; datos: unknown }>((ok, mal) => {
    const pedido = request(url, { method: 'POST', headers: cabeceras, agent: false }, async (res) => {
      let texto = ''
      for await (const trozo of res) texto += trozo
      ok({ status: res.statusCode, datos: JSON.parse(texto) })
      pedido.destroy()
    })
    pedido.on('error', mal)
    pedido.setTimeout(30_000, () => pedido.destroy(new Error('no contestó')))
    for (const trozo of trozos) pedido.write(trozo)
    pedido.end()
  })
}

test('POST /importar de más de 300 MB es 413 con su mensaje, no deja nada y se puede importar otro', async () => {
  const m = await montar()
  try {
    const url = `${m.base}/api/modelos3d/importar?nombre=Enorme`
    const max = 300 * 1024 * 1024
    const grande = { status: 413, datos: { error: 'El archivo pasa de 300 MB.' } }
    assert.deepEqual(await subir(url, [Buffer.alloc(1)], { 'content-length': String(max + 1) }), grande)
    // Los mismos bytes 300 veces, y uno más.
    const trozo = Buffer.alloc(1024 * 1024)
    assert.deepEqual(await subir(url, [...Array<Buffer>(300).fill(trozo), Buffer.alloc(1)]), grande)
    assert.equal(m.corridas.length, 0)
    assert.deepEqual(existsSync(m.trabajo) ? readdirSync(m.trabajo) : [], [])
    assert.equal((await subir(url, [Buffer.from('glTF')])).status, 200)
  } finally {
    await m.cerrar()
  }
})

test('en inglés, la card, el hilo y los errores van en inglés; lo que lee el agente no cambia', async (t) => {
  t.after(() => ponerIdioma('es-419'))
  assert.equal(MODELO3D_CARD.title, 'Modelo 3D')
  const m = await montar()
  try {
    const nuevo = () => post(`${m.base}/api/modelos3d/nuevo`, { descripcion: 'A safe' })
    await nuevo()
    ponerIdioma('en')
    await nuevo()
    assert.equal(MODELO3D_CARD.title, '3D model')
    assert.deepEqual(
      m.hilos.map((h) => h.meta.title),
      ['Modelo 3D: A safe', '3D model: A safe']
    )
    assert.equal(m.hilos[1].texto, m.hilos[0].texto)
    const repetido = await fetch(`${m.base}/api/modelos3d/importar?nombre=Moneda`, { method: 'POST', body: 'glTF' })
    assert.equal(repetido.status, 409)
    assert.deepEqual(await repetido.json(), {
      error: 'There’s already a model called “moneda” in the library: give this one another name.',
      clave: 'galerias.modeloRepetido',
      datos: ['moneda']
    })
  } finally {
    await m.cerrar()
  }
})
