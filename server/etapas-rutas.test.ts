/**
 * Lo que contesta cada ruta de un hilo (`etapasApi`): su estado y su cuerpo, a quién le toca cada dirección, lo que se
 * niega, lo que queda fuera de la carpeta, la edición a mano y el render sin agente. Los vigilantes están en
 * `etapas-vigilantes.test.ts`; los cuerpos, en `esquemas-editor.test.ts`; las capas de `edicion.json`, en
 * `edicion-capas.test.ts`; lo aislado, en `aislado.test.ts`.
 *
 * Ningún render se lanza: `spawn` va simulado, y también `watch`.
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { registerHooks } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, beforeEach, test } from 'node:test'
import type { Avance, Card, ServerPush, SessionMeta } from '../shared/types.ts'
import type { Sessions } from './sessions.ts'

type Hijo = EventEmitter & { stdout: EventEmitter; stderr: EventEmitter }
const lanzados: { args: string[]; opciones: { cwd: string; env: Record<string, string> }; hijo: Hijo }[] = []
/** Lanzar el programa falla en el acto, sin llegar a avisar con `error`. */
let noArranca = false
;(globalThis as Record<string, unknown>).__hermitEtapasPrueba = {
  spawn: (_programa: string, args: string[], opciones: (typeof lanzados)[number]['opciones']) => {
    if (noArranca) throw new Error('spawn ENOMEM')
    const hijo = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() })
    lanzados.push({ args, opciones, hijo })
    return hijo
  },
  watch: () => Object.assign(new EventEmitter(), { close() {} })
}
registerHooks({
  resolve(specifier, context, next) {
    const nombre = { 'node:child_process': 'spawn', 'node:fs': 'watch' }[specifier]
    if (!nombre || !/\/etapas\.ts$/.test(context.parentURL ?? '')) return next(specifier, context)
    const codigo = `export * from "${specifier}"\nexport const ${nombre} = (...a) => globalThis.__hermitEtapasPrueba.${nombre}(...a)`
    return { url: `data:text/javascript,${encodeURIComponent(codigo)}`, shortCircuit: true }
  }
})
const { avanceCorto, etapasApi, finalDe, carpetasRenderizando } = await import('./etapas.ts')
const { responderError } = await import('./http.ts')

const raiz = mkdtempSync(join(tmpdir(), 'hermit-etapas-rutas-'))
const trabajo = join(raiz, 'trabajo')
const caso = join(trabajo, 'caso')
const limpiar = () => rm(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })

/** Un estilo con editor y con su `final.py`. Sin `produce`: así un video terminado no se apunta en «Tu equipo». */
const estilo = {
  id: 'estilo',
  title: 'Estilo',
  cwd: trabajo,
  skill: 'video-el-diff',
  etapas: [
    { nombre: 'Guion', listo: 'guion.json' },
    { nombre: 'Revisión', listo: 'revision/*.jpg', muestra: 'revision/*.jpg' },
    { nombre: 'Video', fase: 'video', listo: 'out/*.mp4', muestra: 'out/*.mp4' }
  ],
  editor: {
    guion: 'guion.json',
    linea: 'linea.json',
    video: 'out/final.mp4',
    cuadros: 'revision/{id}_95.jpg',
    vivo: 'vivo/index.html',
    entradas: ['guion.json', 'src/**', '!src/hecho/**']
  }
} as unknown as Card
const sencillo = { ...estilo, id: 'sencillo', skill: undefined, editor: undefined } as Card
const libre = { id: 'libre', title: 'Libre', cwd: trabajo } as Card
const CARDS = [estilo, sencillo, libre]

let hilos: SessionMeta[] = []
let avisos: ServerPush[] = []
let mensajes: [string, string][] = []
let bloqueo: string | undefined
let miniatura: (f: string) => Promise<string>

const hilo = (id: string, mas: Partial<SessionMeta> = {}) =>
  ({ id, cardId: 'estilo', cwd: trabajo, carpeta: 'caso', title: id, createdAt: 1, ...mas }) as SessionMeta
const sessions = {
  meta: (id: string) => hilos.find((h) => h.id === id),
  list: () => hilos,
  setCarpeta: (id: string, carpeta: string) => {
    const h = hilos.find((x) => x.id === id)
    if (h) h.carpeta = carpeta
  },
  bloqueoEspera: () => bloqueo,
  steer: (id: string, texto: string) => mensajes.push([id, texto])
} as unknown as Sessions

/** Espera el siguiente aviso de ese hilo, sin contar los de antes. */
const oyentes = new EventEmitter()
const siguienteAviso = (id: string) =>
  new Promise<void>((ok) => {
    const mirar = (a: ServerPush) => {
      if (a.type !== 'etapas' || a.sessionId !== id) return
      oyentes.off('aviso', mirar)
      ok()
    }
    oyentes.on('aviso', mirar)
  })

const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x')
    const avisar = (a: ServerPush) => {
      avisos.push(a)
      oyentes.emit('aviso', a)
    }
    if (await etapasApi(req, res, url, sessions, CARDS, avisar, (f) => miniatura(f))) return
    res.writeHead(418)
    res.end('{}')
  } catch (error) {
    responderError(res, error)
  }
})
await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
after(async () => {
  await new Promise((ok) => servidor.close(ok).closeAllConnections())
  await limpiar()
})

/** Escribe un archivo del caso, cambiado hace esos segundos. */
function poner(ruta: string, texto = ruta, hace = 60, carpeta = caso) {
  const f = join(carpeta, ruta)
  mkdirSync(dirname(f), { recursive: true })
  writeFileSync(f, texto)
  const cuando = new Date(Date.now() - hace * 1000)
  utimesSync(f, cuando, cuando)
  return f
}

beforeEach(async () => {
  await limpiar()
  mkdirSync(caso, { recursive: true })
  hilos = [
    hilo('h1'),
    hilo('sin-carpeta', { carpeta: undefined }),
    hilo('libre', { cardId: 'libre', carpeta: undefined })
  ]
  avisos = []
  mensajes = []
  bloqueo = undefined
  lanzados.length = 0
  noArranca = false
  miniatura = async (f) => f
})

async function pedir(ruta: string, cuerpo?: unknown, method = cuerpo === undefined ? 'GET' : 'POST') {
  const r = await fetch(`${base}/api/sessions/${ruta}`, {
    method,
    signal: AbortSignal.timeout(20_000),
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
  })
  const texto = await r.text()
  let datos: any
  try {
    datos = JSON.parse(texto)
  } catch {}
  return { estado: r.status, texto, datos, cabeceras: r.headers }
}
const estadoYCuerpo = async (...pedido: Parameters<typeof pedir>) => {
  const { estado, datos } = await pedir(...pedido)
  return [estado, datos]
}
const con = (ruta: string) => `ruta=${encodeURIComponent(ruta)}`
const FUERA = [403, { error: 'Fuera de la carpeta' }]
const SIN_CARPETA = [400, { error: 'Este hilo no tiene una carpeta de video propia' }]

test('cada ruta contesta solo a su dirección y a su método; de un hilo que no existe, 404', async () => {
  const NADIE = 418
  for (const [metodo, ruta] of [
    ['POST', 'h1/etapas'],
    ['GET', 'h1/etapas/otra'],
    ['POST', 'h1/archivo'],
    ['GET', 'h1/archivo/otra'],
    ['POST', 'h1/imagen'],
    ['POST', 'h1/onda'],
    ['POST', 'h1/motor'],
    ['GET', 'h1/vivo'],
    ['POST', 'h1/vivo/index.html'],
    ['GET', 'h1/version'],
    ['GET', 'h1/edicion'],
    ['POST', 'h1/carpeta/otra'],
    ['POST', 'h1/renderizar/otra'],
    ['GET', 'h1/otra'],
    ['GET', 'h1']
  ])
    assert.equal((await pedir(ruta, metodo === 'POST' ? {} : undefined)).estado, NADIE, `${metodo} ${ruta}`)
  for (const [metodo, ruta] of [
    ...['etapas', 'archivo', 'imagen', 'onda', 'motor', 'motor/motor.js', 'vivo/x', 'carpeta', 'renderizar'].map(
      (r) => ['GET', r]
    ),
    ...['carpeta', 'version', 'edicion', 'renderizar'].map((r) => ['POST', r])
  ])
    assert.deepEqual(
      await estadoYCuerpo(`no-esta/${ruta}`, metodo === 'POST' ? {} : undefined),
      [404, { error: 'No existe' }],
      `${metodo} ${ruta}`
    )
})

test('el avance de un hilo con editor, entero', { timeout: 20_000 }, async () => {
  poner('guion.json', '{}', 300)
  poner('linea.json', '{}', 290)
  poner('revision/1-a_95.jpg', 'x', 280)
  poner('revision/hoja.jpg', 'x', 270)
  poner('vivo/index.html', 'x', 260)
  poner('vivo/vivo.js', 'x', 250)
  poner('out/final.mp4', 'x', 200)
  poner('out/corto.mp4', 'x', 210)
  poner('out/_a-medias.mp4', 'x', 190)
  poner('src/Escena.tsx', 'x', 100)
  poner('src/hecho/x.ts', 'x', 50)
  poner('out/_render.progreso', '42', 1)
  poner('fuentes/a/_progreso.json', '{"fase":"bajando","pct":10}', 9)
  poner('fuentes/b/_progreso.json', '{"fase":"transcribiendo","pct":20}', 5)
  const aviso = siguienteAviso('h1')
  const { estado, datos } = await pedir('h1/etapas')
  assert.equal(estado, 200)
  const a = datos as Avance
  assert.equal(a.carpeta, caso)
  assert.deepEqual(
    a.etapas.map((e) => [e.nombre, e.hecha, typeof e.hechaEn, e.archivos.map((f) => f.ruta)]),
    [
      ['Guion', true, 'number', []],
      ['Revisión', true, 'number', ['revision/1-a_95.jpg', 'revision/hoja.jpg']],
      ['Video', true, 'number', ['out/corto.mp4', 'out/final.mp4', 'out/_a-medias.mp4']]
    ]
  )
  assert.equal(a.editor?.guion?.ruta, 'guion.json')
  assert.equal(a.editor?.linea?.ruta, 'linea.json')
  assert.deepEqual(
    Object.entries(a.editor?.cuadros ?? {}).map(([id, f]) => [id, f.ruta]),
    [['1-a', 'revision/1-a_95.jpg']]
  )
  assert.equal(a.progresoRender, 42)
  assert.deepEqual(a.fuente, { fase: 'transcribiendo', pct: 20 }, 'la fuente que cambió hace menos')
  assert.equal(a.monitor?.motor, undefined, 'sin Remotion instalado no hay motor')
  assert.equal(a.monitor?.vivo?.url, '/api/sessions/h1/vivo/vivo/index.html')
  assert.deepEqual(
    a.monitor?.renders.map((r) => [r.ruta, r.viejo?.ruta]),
    [
      ['out/final.mp4', 'src/Escena.tsx'],
      ['out/corto.mp4', undefined]
    ]
  )
  assert.deepEqual(
    a.finales?.map((f) => [f.ruta, f.nombre]),
    [
      ['out/corto.mp4', 'caso - corto.mp4'],
      ['out/final.mp4', 'caso - final.mp4']
    ]
  )
  // Con un render o una fuente en marcha se vuelve a avisar, para que su % se vea llenarse.
  await aviso
})

test('el avance sin editor, sin etapas y sin nada hecho', async () => {
  hilos.push(hilo('s', { cardId: 'sencillo' }))
  poner('out/uno.mp4')
  poner('out/dos/uno.mp4')
  poner('out/caso.mp4', 'x', 30)
  const conVideo = (await pedir('s/etapas')).datos as Avance
  assert.equal(conVideo.editor, undefined)
  assert.deepEqual(
    conVideo.monitor?.renders.map((r) => r.ruta),
    ['out/caso.mp4', 'out/uno.mp4']
  )
  assert.deepEqual(
    conVideo.finales?.map((f) => f.nombre),
    ['caso - uno.mp4', 'caso.mp4'],
    'el que se llama como su carpeta no la repite'
  )
  const suelto = (await pedir('libre/etapas')).datos as Avance
  assert.deepEqual(suelto, { carpeta: trabajo, etapas: [] })
})

test('un MP4 que se sigue escribiendo aún no cuenta, y se avisa cuando deja de estar fresco', {
  timeout: 20_000
}, async () => {
  // Le faltan dos segundos para contar.
  poner('out/final.mp4', 'x', 3)
  const meta = hilos[0]
  const { avance, fresco } = avanceCorto(meta, estilo)
  assert.equal(avance.hechas, 0)
  assert.ok(fresco && fresco > Date.now(), 'la barra lateral sabe cuándo volver a mirar')
  const aviso = siguienteAviso('h1')
  const antes = (await pedir('h1/etapas')).datos as Avance
  assert.equal(antes.etapas[2].hecha, false)
  await aviso
  const despues = (await pedir('h1/etapas')).datos as Avance
  assert.equal(despues.etapas[2].hecha, true)
  assert.equal(avanceCorto(meta, estilo).fresco, undefined, 'ya no queda nada fresco')
})

test('la carpeta del hilo: cuál es, las que hay y cambiarla solo por una que existe', async () => {
  for (const [n, hace] of [
    ['vieja', 900],
    ['Nueva', 1]
  ] as const) {
    mkdirSync(join(trabajo, n))
    const cuando = new Date(Date.now() - hace * 1000)
    utimesSync(join(trabajo, n), cuando, cuando)
  }
  const cuando = new Date(Date.now() - 100_000)
  utimesSync(caso, cuando, cuando)
  mkdirSync(join(trabajo, '.oculta'))
  mkdirSync(join(trabajo, 'node_modules'))
  writeFileSync(join(trabajo, 'archivo'), '')
  assert.deepEqual(await estadoYCuerpo('h1/carpeta'), [
    200,
    { actual: 'caso', carpetas: [{ nombre: 'Nueva' }, { nombre: 'caso', hilo: 'h1' }, { nombre: 'vieja' }] }
  ])
  for (const carpeta of ['no-esta', '..', '../trabajo', 'caso/..', '.oculta', 'node_modules', 'archivo', ''])
    assert.deepEqual(await estadoYCuerpo('h1/carpeta', { carpeta }), [
      400,
      { error: `No hay una carpeta «${carpeta}» en ${trabajo}` }
    ])
  assert.equal(hilos[0].carpeta, 'caso')
  assert.deepEqual(avisos, [])
  assert.deepEqual(await estadoYCuerpo('h1/carpeta', { carpeta: 'nueva' }), [200, { actual: 'Nueva' }])
  assert.equal(hilos[0].carpeta, 'Nueva', 'con el nombre del disco')
  assert.deepEqual(avisos, [{ type: 'etapas', sessionId: 'h1' }])
  for (const cuerpo of [undefined, { carpeta: 'caso' }])
    assert.deepEqual(await estadoYCuerpo('libre/carpeta', cuerpo), [
      400,
      { error: 'Este hilo no tiene carpeta de video' }
    ])
})

test('otra versión: cuándo no, y la carpeta nueva que se le da al agente', async () => {
  assert.deepEqual(await estadoYCuerpo('libre/version', {}), SIN_CARPETA)
  assert.deepEqual(await estadoYCuerpo('sin-carpeta/version', {}), SIN_CARPETA)
  const SIGUE = [409, { error: 'El agente sigue con este video: espera a que termine.' }]
  for (const mas of [{ running: true }, { background: [{}] }, { pendiente: {} }]) {
    hilos[0] = hilo('h1', mas as Partial<SessionMeta>)
    assert.deepEqual(await estadoYCuerpo('h1/version', {}), SIGUE)
  }
  hilos[0] = hilo('h1')
  bloqueo = 'Falta tu voz.'
  assert.deepEqual(await estadoYCuerpo('h1/version', {}), [409, { error: 'Falta tu voz.' }])
  assert.deepEqual([mensajes, avisos], [[], []])

  bloqueo = undefined
  hilos.push(hilo('otro', { carpeta: 'Caso-V2' }))
  assert.deepEqual(await estadoYCuerpo('h1/version', {}), [200, { carpeta: 'caso-v3' }], 'la v2 ya es de otro hilo')
  assert.ok(existsSync(join(trabajo, 'caso-v3')))
  assert.equal(hilos[0].carpeta, 'caso-v3')
  assert.deepEqual(avisos, [{ type: 'etapas', sessionId: 'h1' }])
  assert.equal(mensajes.length, 1)
  assert.equal(mensajes[0][0], 'h1')
  assert.match(mensajes[0][1], /^Haz otra versión de este video.*se queda en la carpeta «caso»: .* carpeta «caso-v3»/)
  assert.deepEqual(await estadoYCuerpo('h1/version', {}), [200, { carpeta: 'caso-v4' }], 'sigue la cuenta, sin -v3-v2')
  mkdirSync(join(trabajo, 'gpt-v5'))
  hilos[0] = hilo('h1', { carpeta: 'gpt-v5' })
  assert.deepEqual(await estadoYCuerpo('h1/version', {}), [200, { carpeta: 'gpt-v5-v2' }], '`-v5` es su tema')
})

const palabra = { t: 'Hola', s: 0, e: 1 }
const edicion = () => readFileSync(join(caso, 'public', 'edicion.json'), 'utf8')

test('la edición a mano: se guarda lo que se conoce, y se avisa a la línea de tiempo', async () => {
  assert.deepEqual(await estadoYCuerpo('libre/edicion', {}), SIN_CARPETA)
  assert.deepEqual(await estadoYCuerpo('sin-carpeta/edicion', {}), SIN_CARPETA)
  const manda = {
    subtitulos: {
      tamano: 80,
      color: '#ff00AA',
      fuente: 'mono',
      desplazaX: -600,
      desplazaY: 600,
      cajaColor: '#000000',
      colores: { activa: '#111111', inactiva: '#222222', otra: 'x' },
      frases: [{ palabras: [{ ...palabra, clave: 1, caja: false, icono: 7, otra: 1 }], otra: 1 }],
      otra: 1
    },
    escenas: { uno: { entrada: 'fundido', otra: 1 }, dos: {} },
    otra: 1
  }
  assert.deepEqual(await estadoYCuerpo('h1/edicion', manda), [200, { ok: true }])
  const queda = {
    subtitulos: {
      color: '#ff00AA',
      fuente: 'jbmono',
      cajaColor: '#000000',
      colores: { activa: '#111111', inactiva: '#222222' },
      frases: [{ palabras: [{ ...palabra, clave: true, icono: '7' }] }],
      tamano: 80,
      desplazaX: -600,
      desplazaY: 600
    },
    escenas: { uno: { entrada: 'fundido' } }
  }
  assert.equal(edicion(), `${JSON.stringify(queda, null, 2)}\n`)
  assert.deepEqual(avisos, [{ type: 'recortes', proyecto: caso, evento: 'timeline' }])
  assert.deepEqual(await estadoYCuerpo('h1/edicion', { subtitulos: { colores: {} } }), [200, { ok: true }])
  assert.deepEqual(JSON.parse(edicion()), { subtitulos: {} }, 'unos colores vacíos no quedan')
})

test('la edición a mano con algo que no vale es 400 y no escribe nada', async () => {
  const frase = (p: object) => ({ subtitulos: { frases: [{ palabras: [{ ...palabra, ...p }] }] } })
  const malas: object[] = [
    ...[19, 201, '80'].map((tamano) => ({ subtitulos: { tamano } })),
    { subtitulos: { desplazaX: 601 } },
    { subtitulos: { desplazaY: -601 } },
    ...['rojo', '#fff', 5].map((color) => ({ subtitulos: { color } })),
    { subtitulos: { cajaColor: '#12345g' } },
    { subtitulos: { fuente: 'no-existe' } },
    ...[[], 'x', { activa: 'rojo' }].map((colores) => ({ subtitulos: { colores } })),
    ...['x', [{}], [{ palabras: [] }], [{ palabras: Array(61).fill(palabra) }]].map((frases) => ({
      subtitulos: { frases }
    })),
    { subtitulos: { frases: Array(501).fill({ palabras: [palabra] }) } },
    ...[{ t: 5 }, { t: 'x'.repeat(201) }, { s: -1 }, { s: '0' }, { e: 0 }, { e: null }].map(frase),
    { escenas: { uno: 'fundido' } },
    { escenas: { uno: [] } },
    { escenas: { uno: { entrada: 'otra' } } }
  ]
  for (const mala of malas)
    assert.deepEqual(
      await estadoYCuerpo('h1/edicion', mala),
      [400, { error: 'edicion.json no tiene la forma esperada' }],
      JSON.stringify(mala).slice(0, 200)
    )
  assert.equal(existsSync(join(caso, 'public')), false)
  assert.deepEqual(avisos, [])
})

test('renderizar sin agente: cuándo no se puede', async () => {
  hilos.push(hilo('s', { cardId: 'sencillo' }))
  const NO = [400, { error: 'Este video no se puede renderizar desde aquí' }]
  for (const id of ['libre', 'sin-carpeta', 's'])
    for (const cuerpo of [undefined, {}]) assert.deepEqual(await estadoYCuerpo(`${id}/renderizar`, cuerpo), NO, id)
  for (const mas of [{ running: true }, { background: [{}] }, { pendiente: {} }]) {
    hilos[0] = hilo('h1', mas as Partial<SessionMeta>)
    assert.deepEqual(await estadoYCuerpo('h1/renderizar', {}), [
      409,
      { error: 'El agente sigue con este video: espera a que termine.' }
    ])
  }
  hilos[0] = hilo('h1')
  poner('src/Escena.tsx', 'x', 60)
  poner('out/final.mp4', 'x', 30)
  assert.deepEqual(await estadoYCuerpo('h1/renderizar'), [
    200,
    { disponible: true, corriendo: false, al_dia: true, sin_video: false }
  ])
  assert.deepEqual(await estadoYCuerpo('h1/renderizar', {}), [
    409,
    { error: 'El video ya está renderizado con lo último: edita algo para que cambie.' }
  ])
  assert.equal(lanzados.length, 0)
  poner('src/Escena.tsx', 'x', 10)
  assert.equal((await pedir('h1/renderizar')).datos.entrada, 'src/Escena.tsx')
})

test('renderizar sin agente: uno a la vez, su avance, su final y su fallo', async () => {
  hilos = [hilo('r1'), hilo('r2'), hilo('ajeno', { carpeta: 'otra' })]
  assert.equal((await pedir('r1/renderizar')).datos.sin_video, true)
  assert.deepEqual(await estadoYCuerpo('r1/renderizar', {}), [202, { ok: true }])
  assert.equal(lanzados.length, 1)
  const { args, opciones, hijo } = lanzados[0]
  assert.deepEqual(args, ['-B', '-X', 'utf8', finalDe(estilo)])
  assert.equal(opciones.cwd, caso)
  assert.ok(opciones.env.HERMIT_SKILLS)
  assert.deepEqual(await estadoYCuerpo('r1/renderizar', {}), [409, { error: 'Ya hay un render en curso.' }])

  hijo.stdout.emit('data', Buffer.from('empieza\n30 % (faltan 1 min)\n\n'))
  const corre = (await pedir('r1/renderizar')).datos
  assert.deepEqual([corre.corriendo, corre.progreso, corre.fin, corre.sin_video], [true, 30, undefined, false])
  hijo.stderr.emit('data', Buffer.from('uno\ndos\n'))
  hijo.emit('close', 3)
  const fallo = (await pedir('r1/renderizar')).datos
  assert.deepEqual(
    [fallo.corriendo, fallo.codigo, fallo.error, typeof fallo.fin],
    [false, 3, '30 % (faltan 1 min) · uno · dos', 'number']
  )
  assert.deepEqual(
    avisos,
    ['r1', 'r2'].map((sessionId) => ({ type: 'etapas', sessionId })),
    'se enteran todos los hilos de esa carpeta'
  )

  assert.equal((await pedir('r1/renderizar', {})).estado, 202, 'tras un fallo se puede repetir')
  lanzados[1].hijo.emit('close', 7)
  assert.equal((await pedir('r1/renderizar')).datos.error, 'El render salió con código 7')
  assert.equal((await pedir('r1/renderizar', {})).estado, 202)
  lanzados[2].hijo.emit('error', new Error('no está'))
  // Node cierra también el que no arrancó: se queda el primer motivo.
  lanzados[2].hijo.emit('close', -2)
  const sinPrograma = (await pedir('r1/renderizar')).datos
  assert.deepEqual([sinPrograma.codigo, sinPrograma.error], [1, 'No se pudo lanzar el render: no está'])
  assert.equal((await pedir('r1/renderizar', {})).estado, 202)
  lanzados[3].hijo.emit('close', 0)
  const bien = (await pedir('r1/renderizar')).datos
  assert.deepEqual([bien.corriendo, bien.codigo, bien.error], [false, 0, undefined])
})

test('mientras se renderiza sin agente, su carpeta se está escribiendo; al acabar, bien o mal, ya no', async () => {
  hilos = [hilo('e1'), hilo('e2')]
  assert.deepEqual(carpetasRenderizando(), [])
  for (const acaba of [
    (h: Hijo) => h.emit('close', 0),
    (h: Hijo) => h.emit('close', 3),
    (h: Hijo) => h.emit('close', null),
    (h: Hijo) => h.emit('error', new Error('no está'))
  ]) {
    assert.equal((await pedir('e1/renderizar', {})).estado, 202)
    assert.deepEqual(carpetasRenderizando(), [caso])
    // Aunque al hilo le cambien la carpeta, o se borre: el render sigue donde empezó.
    hilos[0] = hilo('e1', { carpeta: 'otra' })
    assert.deepEqual(carpetasRenderizando(), [caso])
    hilos.shift()
    assert.deepEqual(carpetasRenderizando(), [caso])
    acaba(lanzados.at(-1)!.hijo)
    assert.deepEqual(carpetasRenderizando(), [])
    hilos.unshift(hilo('e1'))
  }
  // Dos hilos con la misma carpeta: hasta que acabe el último.
  for (const id of ['e1', 'e2']) assert.equal((await pedir(`${id}/renderizar`, {})).estado, 202)
  lanzados.at(-2)!.hijo.emit('close', 0)
  assert.deepEqual(carpetasRenderizando(), [caso])
  lanzados.at(-1)!.hijo.emit('close', 0)
  assert.deepEqual(carpetasRenderizando(), [])
})

test('un render cuyo programa ni se pudo lanzar no deja la carpeta ocupada, y se puede repetir', async () => {
  hilos = [hilo('n1')]
  noArranca = true
  assert.equal((await pedir('n1/renderizar', {})).estado, 500)
  assert.deepEqual(carpetasRenderizando(), [])
  assert.equal((await pedir('n1/renderizar')).datos.corriendo, false)
  noArranca = false
  assert.equal((await pedir('n1/renderizar', {})).estado, 202)
  lanzados[0].hijo.emit('close', 0)
  assert.deepEqual(carpetasRenderizando(), [])
})

test('la imagen que mira el agente: solo una imagen, y de donde trabaja su card', async () => {
  const deOtro = poner('foto.png', 'foto', 60, join(trabajo, 'otro'))
  const r = await pedir(`h1/imagen?${con(deOtro)}`)
  assert.deepEqual([r.estado, r.texto, r.cabeceras.get('cache-control')], [200, 'foto', 'no-cache'])
  const NO = [403, { error: 'No es una imagen de donde trabaja este hilo' }]
  for (const ruta of [
    poner('foto.png', 'foto', 60, raiz),
    poner('foto.png', 'foto', 60, `${trabajo}-2`),
    poner('nota.md'),
    `${trabajo}/../foto.png`
  ])
    assert.deepEqual(await estadoYCuerpo(`h1/imagen?${con(ruta)}`), NO, ruta)
  assert.deepEqual(await estadoYCuerpo('h1/imagen'), NO)
})

test('un archivo de la carpeta se sirve o se descarga; nada de fuera de ella', async () => {
  poner('nota.md', 'hola')
  const r = await pedir(`h1/archivo?${con('nota.md')}`)
  assert.deepEqual([r.estado, r.texto], [200, 'hola'])
  assert.equal(r.cabeceras.get('cache-control'), 'max-age=31536000, immutable')
  assert.equal(r.cabeceras.get('content-disposition'), null)
  const NO_ESTA = [404, { error: 'No existe', clave: 'galerias.noExiste' }]
  const baja = await pedir(`h1/archivo?${con('nota.md')}&descarga=mi.md`)
  assert.match(baja.cabeceras.get('content-disposition') ?? '', /^attachment; filename="mi\.md"/)
  assert.deepEqual(await estadoYCuerpo(`h1/archivo?${con('no-esta.md')}`), NO_ESTA)

  poner('nota.md', 'ajena', 60, trabajo)
  poner('nota.md', 'ajena', 60, `${caso}-2`)
  for (const ruta of ['../nota.md', '../caso-2/nota.md', join(trabajo, 'nota.md'), '.', ''])
    for (const que of ['archivo', 'onda'])
      assert.deepEqual(await estadoYCuerpo(`h1/${que}?${con(ruta)}`), FUERA, `${que} ${ruta}`)
  assert.equal(
    (await pedir(`libre/archivo?${con('nota.md')}`)).texto,
    'ajena',
    'sin etapas, su carpeta es la de la card'
  )
  assert.deepEqual(await estadoYCuerpo(`h1/onda?${con('no-esta.wav')}`), [
    404,
    { error: 'No existe', clave: 'exportar.noExiste' }
  ])
})

test('una imagen en pequeño; sin miniatura, a medio bajar o si no es imagen, va entera', async (t) => {
  poner('foto.png', 'grande')
  poner('_foto.png', 'a medias')
  poner('nota.md', 'texto')
  const pequena = poner('mini.webp', 'chica', 60, raiz)
  const pedidas: string[] = []
  miniatura = async (f) => {
    pedidas.push(f)
    return pequena
  }
  const mini = async (f: string) => (await pedir(`h1/archivo?${con(f)}&mini`)).texto
  assert.equal(await mini('foto.png'), 'chica')
  assert.equal(await mini('_foto.png'), 'a medias')
  assert.equal(await mini('nota.md'), 'texto')
  assert.deepEqual(pedidas, [join(caso, 'foto.png')])
  miniatura = async () => {
    throw new Error('rota')
  }
  const errores = t.mock.method(console, 'error', () => {})
  assert.equal(await mini('foto.png'), 'grande')
  assert.equal(errores.mock.callCount(), 1)
  assert.equal(await mini('no-esta.png'), '{"error":"No existe","clave":"galerias.noExiste"}')
  assert.equal(errores.mock.callCount(), 1, 'de una que ya no está no se dice nada')
})

test('la vista en vivo va por ruta, sin guardarse y sin salir de la carpeta; el motor, con su página', async () => {
  poner('vivo/mi página.html', '<p>hola')
  poner('nota.md', 'ajena', 60, trabajo)
  const r = await pedir(`h1/vivo/vivo/${encodeURIComponent('mi página.html')}`)
  assert.deepEqual([r.estado, r.texto, r.cabeceras.get('cache-control')], [200, '<p>hola', 'no-cache'])
  assert.deepEqual(await estadoYCuerpo('h1/vivo/..%2Fnota.md'), FUERA)
  const motor = await pedir('h1/motor')
  assert.equal(motor.estado, 200)
  assert.match(motor.texto, /remotion_staticBase = "\/api\/sessions\/h1\/vivo\/public"/)
  const guion = await pedir('h1/motor/motor.js')
  assert.deepEqual([guion.estado, guion.texto], [404, 'Aún no está armado'])
})
