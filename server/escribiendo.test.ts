/**
 * Lo que Hermit escribe sin agente (un render, un export del Editor o unos subtítulos) y quien pregunta por ello antes de
 * borrar o reiniciar: cómo se comparan las carpetas, «Reiniciar backend» (`ocupado`), «Espacio en disco» y eliminar un hilo
 * con sus archivos. El ✕ de una pieza está en `piezas-rutas.test.ts`; «Eliminar», de las redes, en
 * `redes-limpieza.test.ts`, y el de YouTube, en `youtube.test.ts`.
 *
 * `server/index.ts` arranca la app y no se puede importar: de ahí se lee su código, y `ocupado()` se corre suelta.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { stripTypeScriptTypes } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { type TestContext, test } from 'node:test'
import type { Card, Espacio, SessionMeta } from '../shared/types.ts'
import { carpetaDeVideo, seEscribe } from './carpetas.ts'
import { espacio } from './espacio.ts'
import { despachar } from './rutas.ts'
import type { Contexto } from './rutas/contexto.ts'
import { tabla } from './rutas/tabla.ts'
import type { Sessions } from './sessions.ts'
import { textos } from './textos/index.ts'

const INDEX = readFileSync(new URL('./index.ts', import.meta.url), 'utf8')
const POR_QUE = 'se está renderizando, exportando o subtitulando un video de su carpeta'

function carpeta(t: TestContext) {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-escribiendo-'))
  t.after(() => rm(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  return raiz
}
/** Un archivo de hace un día: uno recién escrito aún no cuenta como terminado. */
function poner(ruta: string) {
  mkdirSync(dirname(ruta), { recursive: true })
  writeFileSync(ruta, 'algo')
  const ayer = new Date(Date.now() - 86_400_000)
  utimesSync(ruta, ayer, ayer)
  return ruta
}

/** Un estilo con dos videos vecinos, `uno` y `uno-2`, y un hilo dueño de cada uno. */
function escena(t: TestContext) {
  const app = carpeta(t)
  const card = {
    id: 'estilo',
    title: 'Estilo',
    description: '',
    skill: 'estilo',
    produce: 'video',
    cwd: join(app, 'trabajo'),
    etapas: [{ nombre: 'Video', listo: 'out/final.mp4', muestra: 'out/final.mp4' }]
  } as Card
  const [uno, vecina] = ['uno', 'uno-2'].map((n) => join(card.cwd, n))
  for (const c of [uno, vecina]) {
    poner(join(c, 'out', 'final.mp4'))
    poner(join(c, 'out', 'partes', 'a.mp4'))
  }
  const hilos = ['uno', 'uno-2'].map(
    (n) => ({ id: n, cardId: 'estilo', title: n, cwd: card.cwd, carpeta: n, carpetasGeneradas: [n] }) as SessionMeta
  )
  const sessions = {
    list: () => hilos,
    meta: (id: string) => hilos.find((h) => h.id === id),
    primerUsuario: () => undefined,
    remove(id: string, borrarArchivos?: () => void) {
      borrarArchivos?.()
      hilos.splice(
        hilos.findIndex((h) => h.id === id),
        1
      )
    }
  } as unknown as Sessions
  return { app, card, uno, vecina, hilos, sessions, partes: (c: string) => existsSync(join(c, 'out', 'partes')) }
}
type Escena = ReturnType<typeof escena>

/** Lo que dice `escribiendo()` de `server/index.ts` en cada caso. */
const SIN_AGENTE: Record<string, (e: Escena) => string> = {
  'se renderiza': (e) => e.uno,
  'se exporta desde el Editor uno de sus videos': (e) => join(e.uno, 'editor', 'final'),
  'se le ponen subtítulos': (e) => join(e.uno, 'out', 'final.mp4')
}

// ——— Comparar carpetas ———

test('se escribe en una carpeta si es la misma, algo de dentro o la que la contiene, y no si es la vecina', (t) => {
  const raiz = carpeta(t)
  const uno = join(raiz, 'uno')
  for (const r of [uno, join(uno, 'editor', 'final'), join(uno, 'out', 'final.mp4'), raiz, uno.toUpperCase()])
    assert.equal(seEscribe(uno, [join(raiz, 'otro'), r]), true, r)
  for (const r of [`${uno}-2`, join(raiz, 'dos'), join(raiz, 'un')]) assert.equal(seEscribe(uno, [r]), false, r)
  assert.equal(seEscribe(uno, []), false)
})

test('la misma carpeta por un enlace (o un nombre corto de Windows) es la misma', (t) => {
  const raiz = carpeta(t)
  mkdirSync(join(raiz, 'de-verdad', 'uno'), { recursive: true })
  symlinkSync(join(raiz, 'de-verdad'), join(raiz, 'enlace'), 'junction')
  assert.equal(seEscribe(join(raiz, 'de-verdad', 'uno'), [join(raiz, 'enlace', 'uno')]), true)
  assert.equal(seEscribe(join(raiz, 'enlace', 'uno'), [join(raiz, 'de-verdad', 'uno')]), true)
  assert.equal(seEscribe(join(raiz, 'de-verdad', 'dos'), [join(raiz, 'enlace', 'uno')]), false)
  // También lo que aún no existe: el proyecto de una exportación que acaba de empezar.
  const nuevo = join('uno', 'editor', 'final')
  assert.equal(seEscribe(join(raiz, 'de-verdad', 'uno'), [join(raiz, 'enlace', nuevo)]), true)
  assert.equal(seEscribe(join(raiz, 'enlace', nuevo), [join(raiz, 'de-verdad', 'uno')]), true)
  assert.equal(seEscribe(join(raiz, 'de-verdad', 'dos'), [join(raiz, 'enlace', nuevo)]), false)
})

test('la carpeta de un video es la de antes de su `out/`, aunque más arriba haya otra que se llame igual', () => {
  assert.equal(carpetaDeVideo('/x/out/estilo/uno/out/redes/a.mp4'), '/x/out/estilo/uno')
  assert.equal(carpetaDeVideo('C:\\x\\uno\\out\\a.mp4'), 'C:\\x\\uno')
  assert.equal(carpetaDeVideo(join('x', 'uno', 'video.mp4')), join('x', 'uno'))
})

// ——— Reiniciar, limpiar solo, «Tu equipo» y yt-dlp ———

/** `ocupado()` de `server/index.ts`, con la lista de la que sale y todo quieto salvo lo que se diga. */
function ocupado(trabaja: { renders?: string[]; exports?: string[] } = {}): string | null {
  const codigo = ['conectandoCuenta', 'trabajos', 'ocupado']
    .map((f) => {
      const suya = new RegExp(`^function ${f}\\(\\)[\\s\\S]*?^\\}`, 'm').exec(INDEX)?.[0]
      assert.ok(suya, `no encuentro ${f}() en server/index.ts`)
      return suya
    })
    .join('\n')
  const quieto = { ocupado: () => null }
  const nadie = () => null
  const alcance: Record<string, unknown> = {
    sessions: { anyRunning: () => false },
    textos,
    carpetasRenderizando: () => trabaja.renders ?? [],
    proyectosExportando: () => trabaja.exports ?? []
  }
  for (const n of ['publicar', 'subirLargos', 'idear', 'narrar', 'generarFlow', 'acciones3d', 'enVivoApi'])
    alcance[n] = quieto
  for (const n of ['subtitular', 'maquina']) alcance[n] = quieto
  for (const n of ['instalandoAlgo', 'bajandoAgente', 'conectando', 'conectandoCodex']) alcance[n] = nadie
  for (const n of ['conectandoOpenCode', 'conectandoOtro']) alcance[n] = nadie
  return new Function(...Object.keys(alcance), `${stripTypeScriptTypes(codigo)}\nreturn ocupado()`)(
    ...Object.values(alcance)
  )
}

test('«Reiniciar backend» espera a un render y a un export, dice a cuál, y al acabar deja', () => {
  assert.equal(ocupado(), null)
  assert.equal(ocupado({ renders: ['/x/uno'] }), 'Se está renderizando un video. Espera a que termine.')
  assert.equal(
    ocupado({ exports: ['/x/uno'] }),
    'Se está exportando un video en el Editor. Espera a que termine o cancélalo.'
  )
  assert.equal(ocupado({ renders: [], exports: [] }), null)
})

test('todo lo que borra pregunta a la misma lista de `server/index.ts`', () => {
  assert.match(INDEX, /const subirLargos = youtube\([^;]*?\bescribiendo\n?\s*\)\n/)
  assert.match(INDEX, /const disco = espacio\(\{[^}]*\bescribiendo\b/)
  assert.match(INDEX, /const contexto: Contexto = \{[\s\S]*?\n {2}escribiendo,\n/)
  assert.equal(INDEX.match(/\.\.\.carpetasRenderizando\(\)/g)?.length, 1, 'una sola lista')
})

// ——— Espacio en disco ———

const abrirEspacio = (e: Escena, escribiendo: () => string[]) =>
  espacio({
    app: e.app,
    sessions: { list: () => [] } as unknown as Sessions,
    cards: () => [e.card],
    ocupado: () => null,
    python: async () => null,
    escribiendo
  })
const pedazos = (r: Espacio) => r.grupos.find((g) => g.id === 'renders')?.cuantos

for (const [que, donde] of Object.entries(SIN_AGENTE))
  test(`«Espacio en disco» no toca la carpeta mientras ${que}, dice por qué y libera la vecina; al acabar, también`, async (t) => {
    const e = escena(t)
    let escribiendo = [donde(e)]
    const d = abrirEspacio(e, () => escribiendo)
    assert.equal(pedazos(await d.revisar()), 1)
    const r = await d.liberar(['renders'])
    assert.deepEqual([e.partes(e.uno), e.partes(e.vecina)], [true, false])
    assert.match(r.motivo ?? '', new RegExp(POR_QUE))
    escribiendo = []
    assert.equal((await d.liberar(['renders'])).motivo, undefined)
    assert.equal(e.partes(e.uno), false)
    assert.ok(existsSync(join(e.uno, 'out', 'final.mp4')))
  })

test('una carpeta con fecha por delante del reloj (Windows por milésimas, o copiada de otro equipo) también se libera', async (t) => {
  const e = escena(t)
  const luego = new Date(Date.now() + 3_600_000)
  utimesSync(e.uno, luego, luego)
  await abrirEspacio(e, () => []).liberar(['renders'])
  assert.deepEqual([e.partes(e.uno), e.partes(e.vecina)], [false, false])
})

test('si un render empieza cuando «Espacio en disco» ya hizo su lista, su carpeta se queda', async (t) => {
  const e = escena(t)
  // En cuanto se borra la primera, empieza el render de la otra.
  const enteras = () => [e.uno, e.vecina].filter(e.partes)
  await abrirEspacio(e, () => (enteras().length === 1 ? enteras() : [])).liberar(['renders'])
  assert.equal(enteras().length, 1)
})

test('«Espacio en disco» no toca lo suelto de la raíz del estilo mientras se renderiza uno de sus videos', async (t) => {
  const e = escena(t)
  const suelto = poner(join(e.card.cwd, 'nota.py'))
  let escribiendo = [e.uno]
  const d = abrirEspacio(e, () => escribiendo)
  await d.liberar(['sueltos'])
  assert.ok(existsSync(suelto))
  escribiendo = []
  await d.liberar(['sueltos'])
  assert.ok(!existsSync(suelto))
})

test('«Espacio en disco» deja los temporales mientras se renderiza o trabaja un agente: no se sabe de quién son', async (t) => {
  const e = escena(t)
  // Una carpeta temporal solo de esta prueba: `tmpdir()` la lee del entorno en cada llamada.
  const temporal = join(e.app, 'temporal')
  const antes = ['TMPDIR', 'TEMP', 'TMP'].map((n) => [n, process.env[n]] as const)
  t.after(() => {
    for (const [n, v] of antes)
      if (v === undefined) delete process.env[n]
      else process.env[n] = v
  })
  for (const [n] of antes) process.env[n] = temporal
  const viejo = dirname(poner(join(temporal, 'remotion-webpack-bundle-1', 'bundle.js')))
  const ayer = new Date(Date.now() - 86_400_000)
  utimesSync(viejo, ayer, ayer)
  let escribiendo = [e.uno]
  let hilos: SessionMeta[] = []
  const d = espacio({
    app: e.app,
    sessions: { list: () => hilos } as unknown as Sessions,
    cards: () => [e.card],
    ocupado: () => null,
    python: async () => null,
    escribiendo: () => escribiendo
  })
  await d.liberar(['temporales'])
  assert.ok(existsSync(viejo), 'con un render')
  escribiendo = []
  hilos = [{ ...e.hilos[0], running: true }]
  await d.liberar(['temporales'])
  assert.ok(existsSync(viejo), 'con un agente')
  hilos = []
  await d.liberar(['temporales'])
  assert.ok(!existsSync(viejo), 'sin nada en marcha')
})

// ——— Las rutas, por la tabla de verdad ———

/** Pide a la tabla de rutas del servidor, con un contexto que solo tiene lo de borrar. */
async function pedir(e: Escena, escribiendo: () => string[], ruta: string, cuerpo: object = {}) {
  const c = {
    sessions: e.sessions,
    cards: () => [e.card],
    conEtapas: () => true,
    escribiendo,
    publicar: { rutasEnCola: () => [] },
    porBorrar: { anotar: () => {}, reintentar: async () => [] }
  } as unknown as Contexto
  const rutas = tabla(c).filter((r) => r.nombre === 'piezas' || r.nombre.startsWith('sesiones.'))
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(cuerpo))]), { method: 'POST', headers: {} })
  let estado = 0
  let texto = ''
  const res = {
    writeHead: (n: number) => {
      estado = n
      return res
    },
    end: (x: string) => {
      texto = x
    }
  }
  const url = new URL(ruta, 'http://127.0.0.1')
  await despachar(rutas, req as unknown as IncomingMessage, res as unknown as ServerResponse, url)
  return { estado, ...(JSON.parse(texto) as { ok?: boolean; error?: string }) }
}

for (const [que, donde] of Object.entries(SIN_AGENTE)) {
  test(`eliminar un hilo con sus archivos: no mientras ${que}, y dice por qué; al acabar, sí`, async (t) => {
    const e = escena(t)
    let escribiendo = [donde(e)]
    const borrar = (id: string) => pedir(e, () => escribiendo, `/api/sessions/${id}/borrado`)
    const no = await borrar('uno')
    assert.equal(no.estado, 409)
    assert.match(no.error ?? '', new RegExp(POR_QUE))
    assert.ok(existsSync(join(e.uno, 'out', 'final.mp4')))
    assert.ok(e.sessions.meta('uno'), 'el hilo se queda')
    assert.equal((await borrar('uno-2')).estado, 200)
    assert.ok(!existsSync(e.vecina), 'la vecina no tiene nada en marcha')
    escribiendo = []
    assert.equal((await borrar('uno')).estado, 200)
    assert.ok(!existsSync(e.uno))
  })
  test(`el ✕ de un video, por la tabla del servidor, se niega mientras ${que}`, async (t) => {
    const e = escena(t)
    const ruta = join(e.uno, 'out', 'final.mp4')
    const no = await pedir(e, () => [donde(e)], '/api/piezas/borrar', { ruta })
    assert.equal(no.estado, 409)
    assert.match(no.error ?? '', new RegExp(POR_QUE))
    assert.ok(existsSync(ruta))
  })
}

test('quitar solo el hilo, sin sus archivos, se puede con un render en marcha', async (t) => {
  const e = escena(t)
  assert.equal((await pedir(e, () => [e.uno], '/api/sessions/uno/delete')).estado, 200)
  assert.ok(existsSync(join(e.uno, 'out', 'final.mp4')))
})
