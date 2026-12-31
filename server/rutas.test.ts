import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, request, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { puerta } from './origen.ts'
import { despachar, encontrar, type Ruta } from './rutas.ts'
import type { Contexto } from './rutas/contexto.ts'
import { soloQue } from './rutas/sistema.ts'
import { tabla } from './rutas/tabla.ts'

/**
 * Las rutas de `/api` que contestaba `api()` en `server/index.ts` (Spec 4.A, #3), sacadas de su código antes de moverlas
 * a la tabla. Fijan el camino, el método y el orden: no cambian mientras dura la Spec 4. Una ruta nueva entra en su
 * módulo, no aquí. `*`: la ruta no mira el método (se prueba con PUT).
 */
const RUTAS: readonly [metodo: string, ruta: string, nombre: string][] = [
  ['GET', '/api/state', 'sistema.estado'],
  ['GET', '/api/trabajo', 'sistema.trabajo'],
  ['POST', '/api/trabajo', 'sistema.cambiar-trabajo'],
  ['POST', '/api/trabajo/abrir', 'sistema.abrir-trabajo'],
  ['PUT', '/api/dictado', 'sistema.dictado'],
  ['PUT', '/api/admin/dictado', 'sistema.dictado-admin'],
  ['GET', '/api/opciones', 'sistema.opciones'],
  ['GET', '/api/codex/cuenta', 'agentes.codex-cuenta'],
  ['POST', '/api/codex/conectar', 'agentes.codex-conectar'],
  ['GET', '/api/opencode/cuenta', 'agentes.opencode-cuenta'],
  ['POST', '/api/opencode/conectar', 'agentes.opencode'],
  ['POST', '/api/opencode/cancelar', 'agentes.opencode'],
  ['POST', '/api/opencode/usar', 'agentes.opencode'],
  ['POST', '/api/opencode/quitar', 'agentes.opencode'],
  ['GET', '/api/grok/cuenta', 'agentes.otro-cuenta'],
  ['POST', '/api/antigravity/conectar', 'agentes.otro'],
  ['POST', '/api/cursor/cancelar', 'agentes.otro'],
  ['POST', '/api/devin/salir', 'agentes.otro'],
  ['POST', '/api/pi/llaves', 'agentes.otro'],
  ['POST', '/api/opciones/youtube', 'sistema.opciones-llave'],
  ['POST', '/api/opciones/meta', 'sistema.opciones-llave'],
  ['GET', '/api/claude/cuenta', 'agentes.claude-cuenta'],
  ['POST', '/api/claude/conectar', 'agentes.claude-conectar'],
  ['POST', '/api/claude/acceso', 'agentes.acceso'],
  ['POST', '/api/codex/acceso', 'agentes.acceso'],
  ['POST', '/api/deepseek/acceso', 'agentes.acceso'],
  ['POST', '/api/gemini/acceso', 'agentes.acceso'],
  ['GET', '/api/claude/limites', 'agentes.limites'],
  ['GET', '/api/requisitos', 'sistema.requisitos'],
  ['POST', '/api/requisitos/instalar', 'sistema.instalar-requisitos'],
  ['GET', '/api/agentes', 'agentes.estado'],
  ['POST', '/api/codex/descargar', 'agentes.descargar'],
  ['GET', '/api/opencode/version', 'agentes.version'],
  ['GET', '/api/agentes/al-dia', 'agentes.al-dia'],
  ['POST', '/api/agentes/actualizar', 'agentes.actualizar'],
  ['GET', '/api/cards/mi-card/series', 'cards.series'],
  ['GET', '/api/cards/mi-card/marcas', 'cards.marcas'],
  ['GET', '/api/cards/mi-card/cambios', 'cards.cambios'],
  ['POST', '/api/cards/mi-card/original', 'cards.cambios'],
  ['POST', '/api/cards/mi-card/duplicate', 'cards.duplicar-borrar'],
  ['POST', '/api/cards/mi-card/delete', 'cards.duplicar-borrar'],
  ['POST', '/api/sessions', 'sesiones.crear'],
  ['POST', '/api/lotes', 'sesiones.lote'],
  ['POST', '/api/lotes/lote-1/seguir', 'sesiones.seguir-lote'],
  ['POST', '/api/sessions/hilo-1/version', 'sesiones.version-confirmar'],
  ['GET', '/api/sessions/hilo-1', 'sesiones.meta'],
  ['GET', '/api/sessions/hilo-1/historial', 'sesiones.historial'],
  ['GET', '/api/sessions/hilo-1/salida', 'sesiones.salida'],
  ['PUT', '/api/sessions/hilo-1/archive', 'sesiones.archivar'],
  ['PUT', '/api/sessions/hilo-1/proyecto', 'sesiones.proyecto'],
  ['PUT', '/api/sessions/hilo-1/rename', 'sesiones.renombrar'],
  ['GET', '/api/sessions/hilo-1/borrado', 'sesiones.borrado'],
  ['POST', '/api/sessions/hilo-1/borrado', 'sesiones.borrado'],
  ['POST', '/api/sessions/hilo-1/delete', 'sesiones.eliminar'],
  ['POST', '/api/sessions/hilo-1/compactar', 'sesiones.compactar'],
  ['POST', '/api/sessions/hilo-1/deshacer-turno', 'sesiones.deshacer-turno'],
  ['PUT', '/api/sessions/hilo-1/send', 'sesiones.enviar'],
  ['PUT', '/api/sessions/hilo-1/empezar', 'sesiones.empezar'],
  ['PUT', '/api/sessions/hilo-1/stop', 'sesiones.detener'],
  ['PUT', '/api/sessions/hilo-1/model', 'sesiones.modelo'],
  ['POST', '/api/sessions/hilo-1/encargo', 'sesiones.encargo'],
  ['POST', '/api/piezas/adjuntar', 'archivos.adjuntar-pieza'],
  ['POST', '/api/upload', 'archivos.subir'],
  ['GET', '/api/attachments/foto%20uno.png', 'archivos.adjunto'],
  ['POST', '/api/open', 'sistema.abrir'],
  ['POST', '/api/restart', 'sistema.reiniciar']
]

/** Las que no son de ninguna ruta propia: otro método, o un `:otro`/`:proveedor` que no está en su conjunto. */
const DE_NADIE: readonly [metodo: string, ruta: string][] = [
  ['HEAD', '/api/state'],
  ['POST', '/api/state'],
  ['DELETE', '/api/opciones'],
  ['GET', '/api/upload'],
  ['GET', '/api/no-existe'],
  ['GET', '/api/codex/conectar'],
  ['POST', '/api/codex/cuenta'],
  ['POST', '/api/opencode/cuenta'],
  ['GET', '/api/opencode/usar'],
  ['GET', '/api/voz/cuenta'],
  ['POST', '/api/redes/conectar'],
  ['POST', '/api/grok/cuenta'],
  ['GET', '/api/grok/conectar'],
  ['GET', '/api/opciones/youtube'],
  ['POST', '/api/openai/acceso'],
  ['GET', '/api/claude/acceso'],
  ['GET', '/api/foo/limites'],
  ['POST', '/api/claude/limites'],
  ['POST', '/api/voz/descargar'],
  ['GET', '/api/foo/version'],
  ['POST', '/api/claude/version'],
  ['POST', '/api/cards/mi-card/series'],
  ['GET', '/api/cards/mi-card/duplicate'],
  ['GET', '/api/lotes'],
  ['GET', '/api/sessions'],
  ['GET', '/api/sessions/hilo-1/version'],
  ['POST', '/api/sessions/hilo-1/historial'],
  ['POST', '/api/sessions/hilo-1'],
  ['PUT', '/api/sessions/hilo-1/borrado'],
  ['GET', '/api/sessions/hilo-1/delete'],
  ['GET', '/api/sessions/hilo-1/compactar'],
  ['GET', '/api/sessions/hilo-1/deshacer-turno'],
  ['GET', '/api/sessions/hilo-1/accion-rara'],
  ['GET', '/api/piezas/adjuntar'],
  ['GET', '/api/attachments/carpeta/foto.png'],
  ['GET', '/api/open'],
  ['GET', '/api/restart']
]

/** El orden entero de la tabla, con los enrutadores de los módulos (`→`) y su guarda por petición (`?`). */
const ORDEN = [
  'sistema.estado',
  '→ espacio',
  'sistema.trabajo',
  'sistema.cambiar-trabajo',
  'sistema.abrir-trabajo',
  '→ equipo',
  '→ voz',
  '→ flow',
  '→ articulos ?',
  '→ en-vivo ?',
  'sistema.dictado',
  'sistema.dictado-admin',
  'sistema.opciones',
  'sistema.idioma',
  'sistema.cambiar-idioma',
  'agentes.codex-cuenta',
  'agentes.codex-conectar',
  'agentes.opencode-cuenta',
  'agentes.opencode',
  'agentes.otro-cuenta',
  'agentes.otro',
  'sistema.opciones-llave',
  'agentes.claude-cuenta',
  'agentes.claude-conectar',
  'agentes.acceso',
  'agentes.limites',
  'sistema.requisitos',
  'sistema.instalar-requisitos',
  'agentes.estado',
  'agentes.descargar',
  'agentes.version',
  'agentes.al-dia',
  'agentes.actualizar',
  'cards.series',
  'cards.marcas',
  'cards.cambios',
  'cards.duplicar-borrar',
  'sesiones.crear',
  'sesiones.lote',
  'sesiones.seguir-lote',
  'sesiones.version-confirmar',
  '→ etapas',
  '→ piezas',
  '→ redes ?',
  '→ youtube ?',
  '→ previas',
  '→ ideas ?',
  '→ modelos3d-acciones',
  '→ modelos3d',
  '→ subtitulos',
  '→ radar',
  '→ comunidad',
  '→ enlaces',
  '→ recortes',
  'sesiones.historial',
  'sesiones.salida',
  'sesiones.meta',
  'sesiones.archivar',
  'sesiones.proyecto',
  'sesiones.renombrar',
  'sesiones.borrado',
  'sesiones.eliminar',
  'sesiones.compactar',
  'sesiones.deshacer-turno',
  'sesiones.enviar',
  'sesiones.empezar',
  'sesiones.detener',
  'sesiones.modelo',
  'sesiones.encargo',
  'archivos.adjuntar-pieza',
  'archivos.subir',
  'archivos.adjunto',
  'sistema.abrir',
  'sistema.reiniciar',
  'sistema.ocupado',
  'sistema.cerrar'
]

/** Armar la tabla no toca nada de `index.ts`: cualquier cosa que se lea de este contexto lanza. */
const intocable = new Proxy({} as Contexto, {
  get(_, clave) {
    throw new Error(`La tabla leyó el contexto al armarse: ${String(clave)}`)
  }
})
const rutas = tabla(intocable)

test('cada ruta de api() la contesta la misma entrada de la tabla', () => {
  // Las 63 de 4.A, más «Haz otra versión», que solo contesta si hay que confirmar, «Deshacer» un turno y lo elegido.
  assert.equal(new Set(RUTAS.map(([m, r]) => `${m} ${r}`)).size, 66)
  for (const [metodo, ruta, nombre] of RUTAS)
    assert.equal(encontrar(rutas, metodo, ruta)?.nombre, nombre, `${metodo} ${ruta}`)
})

test('lo que no es de ninguna ruta propia sigue sin serlo', () => {
  for (const [metodo, ruta] of DE_NADIE)
    assert.equal(encontrar(rutas, metodo, ruta)?.nombre, undefined, `${metodo} ${ruta}`)
})

test('las que no miran el método contestan a cualquiera', () => {
  for (const metodo of ['GET', 'POST', 'DELETE'])
    for (const [, ruta, nombre] of RUTAS.filter(([m]) => m === 'PUT'))
      assert.equal(encontrar(rutas, metodo, ruta)?.nombre, nombre, `${metodo} ${ruta}`)
})

test('las rutas de un conjunto contestan a todos los suyos y a nadie más', () => {
  const otros = ['deepseek', 'grok', 'antigravity', 'gemini', 'cursor', 'muse', 'pi', 'devin']
  const proveedores = ['claude', 'codex', 'opencode', ...otros]
  for (const p of proveedores) {
    assert.equal(encontrar(rutas, 'GET', `/api/${p}/limites`)?.nombre, 'agentes.limites', p)
    assert.equal(encontrar(rutas, 'POST', `/api/${p}/descargar`)?.nombre, 'agentes.descargar', p)
    assert.equal(encontrar(rutas, 'GET', `/api/${p}/version`)?.nombre, 'agentes.version', p)
  }
  for (const p of otros) {
    assert.equal(encontrar(rutas, 'GET', `/api/${p}/cuenta`)?.nombre, 'agentes.otro-cuenta', p)
    assert.equal(encontrar(rutas, 'POST', `/api/${p}/conectar`)?.nombre, 'agentes.otro', p)
  }
  for (const p of ['voz', 'redes', 'flow', 'ideas', 'youtube', 'radar']) {
    assert.equal(encontrar(rutas, 'GET', `/api/${p}/limites`), undefined, p)
    assert.equal(encontrar(rutas, 'GET', `/api/${p}/cuenta`), undefined, p)
    assert.equal(encontrar(rutas, 'POST', `/api/${p}/salir`), undefined, p)
  }
})

test('la tabla va en el mismo orden, con los enrutadores de los módulos entre sus rutas', () => {
  const orden = rutas.map((r) => ('delega' in r ? `→ ${r.nombre}${r.activa ? ' ?' : ''}` : r.nombre))
  assert.deepEqual(orden, ORDEN)
})

/** Una petición de mentira: solo el método; el enrutador no lee el cuerpo ni escribe. */
const peticion = (method: string) => ({ method }) as IncomingMessage
const respuesta = {} as ServerResponse

test('despachar: la primera que contesta gana; `false` sigue buscando; una delegada inactiva no se pregunta', async () => {
  const visto: string[] = []
  /** Anota que la llamaron y devuelve `sale`. */
  const anota = (quien: string, sale: boolean | undefined) => {
    visto.push(quien)
    return sale
  }
  const prueba: Ruta[] = [
    { nombre: 'apagada', activa: () => false, delega: async () => !!anota('apagada', true) },
    { nombre: 'modulo', delega: async () => !!anota('modulo', false) },
    { nombre: 'paso', metodo: 'POST', ruta: /^\/api\/x\/(\w+)$/, manejador: ({ p }) => anota(`paso ${p[0]}`, false) },
    { nombre: 'otro método', metodo: 'GET', ruta: /^\/api\/x\/(\w+)$/, manejador: () => anota('get', true) },
    {
      nombre: 'contesta',
      metodo: '*',
      ruta: '/api/x/uno',
      manejador: ({ metodo }) => anota(`contesta ${metodo}`, undefined)
    },
    { nombre: 'tarde', metodo: '*', ruta: '/api/x/uno', manejador: () => anota('tarde', true) }
  ]
  assert.equal(await despachar(prueba, peticion('POST'), respuesta, new URL('http://h/api/x/uno')), true)
  assert.deepEqual(visto, ['modulo', 'paso uno', 'contesta POST'])
  visto.length = 0
  assert.equal(await despachar(prueba, peticion('POST'), respuesta, new URL('http://h/api/y')), false)
  assert.deepEqual(visto, ['modulo'])
})

test('cerrar y preguntar qué trabaja, como el servidor de verdad: otra página no puede, y se cierra antes de contestar', async (t) => {
  const pasos: string[] = []
  const motivos = ['Hay un agente trabajando. Espera a que termine.']
  // Los enrutadores de los módulos no contestan: aquí solo cuentan las rutas propias.
  const contexto = new Proxy({} as Record<string, unknown>, {
    get: (_, clave) =>
      ({
        ocupado: () => motivos[0] ?? null,
        trabajos: () => motivos,
        cerrar: () => pasos.push('cerrar'),
        esperarCorte: () => pasos.push('quieto'),
        reiniciar: () => pasos.push('reiniciar')
      })[String(clave)]
  }) as unknown as Contexto
  const propias = tabla(contexto).filter((r) => !('delega' in r))
  let puerto = 0
  // La misma puerta que `server/index.ts`.
  const servidor = createServer((req, res) => {
    if (!puerta(req, res, puerto)) return void res.writeHead(403).end('{}')
    void despachar(propias, req, res, new URL(req.url ?? '/', 'http://h'))
  })
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
  t.after(() => (servidor.closeAllConnections(), servidor.close()))
  puerto = (servidor.address() as AddressInfo).port
  const pedir = (method: string, path: string, headers: Record<string, string> = {}) =>
    new Promise<[number | undefined, unknown]>((ok, mal) =>
      request({ port: puerto, host: '127.0.0.1', method, path, headers }, (r) => {
        let texto = ''
        r.on('data', (d) => (texto += d)).on('end', () => ok([r.statusCode, JSON.parse(texto)]))
      })
        .on('error', mal)
        .end()
    )
  for (const ajena of [
    { origin: 'https://ejemplo.test' },
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
    { host: `ejemplo.test:${puerto}` },
    { host: `hilo-1.localhost:${puerto}` }
  ] as Record<string, string>[])
    for (const [metodo, ruta] of [
      ['POST', '/api/cerrar'],
      ['GET', '/api/ocupado'],
      ['POST', '/api/restart']
    ])
      assert.equal((await pedir(metodo, ruta, ajena))[0], 403, `${ruta} ${JSON.stringify(ajena)}`)
  assert.deepEqual(pasos, [])
  assert.deepEqual(await pedir('GET', '/api/ocupado'), [200, { trabajos: ['Hay un agente trabajando.'] }])
  // «Reiniciar backend» sigue sin poder con algo trabajando; cerrar ya lo preguntó la ventana.
  assert.deepEqual(await pedir('POST', '/api/restart'), [409, { error: motivos[0] }])
  assert.deepEqual(await pedir('POST', '/api/cerrar'), [200, { ok: true }])
  assert.deepEqual(pasos, ['cerrar', 'quieto'])
  assert.equal(encontrar(rutas, 'GET', '/api/cerrar'), undefined, 'un enlace no la cierra')
})

test('de cada motivo queda lo que trabaja, sin decir qué hacer', () => {
  for (const [motivo, dicho] of [
    [
      'Se está exportando un video en el Editor. Espera a que termine o cancélalo.',
      'Se está exportando un video en el Editor.'
    ],
    ['Hay un live de Clips grabando. Ciérralo antes de reiniciar.', 'Hay un live de Clips grabando.'],
    ['Se está instalando Node.js. Espera a que termine.', 'Se está instalando Node.js.'],
    ['Actualizando Codex… Espera a que termine.', 'Actualizando Codex…'],
    ['Hay algo sin punto', 'Hay algo sin punto']
  ])
    assert.equal(soloQue(motivo), dicho)
})
