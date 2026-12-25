/**
 * «Novela», una card con varios elencos (`shared/elencos.ts`): lo hecho con las dos cards de antes se abre, se exporta y se
 * publica igual y nadie toca sus archivos; lo nuevo nace en la carpeta de su elenco con la skill de «Novela»; y pide y
 * permite lo mismo. Con las cards del repo (`cards.json`) en una carpeta temporal. El agente va simulado y nada sale a la
 * red: ni se genera ni se cobra.
 */
import assert from 'node:assert/strict'
import fs, {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { after, afterEach, mock, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ponerIdioma } from '../shared/idioma.ts'
import type { Card, SessionMeta, VideoHecho } from '../shared/types.ts'
import type { SkillRef } from './agent.ts'
import { cardEnPantalla } from './cards.ts'
import { cerrarVigilantesOciosos, etapasApi } from './etapas.ts'
import { responderError } from './http.ts'
import { ideas } from './ideas/index.ts'
import { piezasApi } from './piezas.ts'
import { planDelEditor } from './recortes/plan.ts'
import { redes } from './redes/index.ts'
import { despachar } from './rutas.ts'
import type { Contexto } from './rutas/contexto.ts'
import { rutasSesionesCrear } from './rutas/sesiones.ts'
import { Sessions } from './sessions.ts'
import { readCards, skillRef } from './skills.ts'
import { pedidoParaTitulo } from './titulos.ts'
import { youtube } from './youtube.ts'

mock.timers.enable({ apis: ['setInterval'] })
mock.method(globalThis, 'fetch', async () => {
  throw new Error('sin red en las pruebas')
})

/** Los `fs.watch` abiertos y sin cerrar, como en `esquemas-estudio.test.ts`. */
const vigilando = new Set<fs.FSWatcher>()
const vigilar = fs.watch
const espia = mock.method(fs, 'watch', (...args: Parameters<typeof fs.watch>) => {
  const w = vigilar(...args)
  vigilando.add(w)
  w.once('close', () => vigilando.delete(w))
  return w
})
syncBuiltinESMExports()

const APP = fileURLToPath(new URL('..', import.meta.url))
const raiz = mkdtempSync(join(tmpdir(), 'hermit-novela-'))
const CARDS = readCards(join(APP, 'cards.json'), APP).map((c) => ({ ...c, cwd: join(raiz, c.id) }))
const card = (id: string): Card => CARDS.find((c) => c.id === id) ?? assert.fail(`cards.json no tiene ${id}`)
const viejas = ['frutinovela', 'devnovela']

const abiertas: Sessions[] = []
let cerrarIdeas: (() => void) | undefined
afterEach(() => ponerIdioma('es-419'))
after(async () => {
  for (const s of abiertas) s.closeAll()
  cerrarIdeas?.()
  // Mirar las etapas deja vigilada la carpeta de cada card, y la app la suelta a los cinco minutos sin uso. En Windows y
  // Mac ese vigilante sigue vivo aunque se borre la carpeta, y el proceso del test no acabaría.
  const reloj = mock.method(Date, 'now', () => new Date().getTime() + 6 * 60_000)
  cerrarVigilantesOciosos([])
  reloj.mock.restore()
  // Antes de borrar la carpeta: en Linux, borrarla ya los cierra y taparía el olvido.
  await new Promise((listo) => setImmediate(listo))
  const abiertos = vigilando.size
  // Lo último de cada hilo se guarda justo después de cerrar.
  await new Promise((listo) => setTimeout(listo, 50))
  rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  assert.ok(espia.mock.callCount() > 0, 'los tests vigilan carpetas')
  assert.equal(abiertos, 0, 'queda algún vigilante abierto')
})

/** Los hilos, con lo que le llega al agente. */
function hilos() {
  const mandado: { texto: string; skill?: string }[] = []
  const nada = () => {}
  const agente = {
    send: (texto: string, skill?: SkillRef) => void mandado.push({ texto, skill: skill?.name }),
    steer: nada,
    async interrupt() {},
    close: nada
  }
  const sessions = new Sessions(mkdtempSync(join(raiz, 'datos-')), nada, nada, nada, nada, () => agente)
  abiertas.push(sessions)
  return { sessions, mandado }
}

type Api = (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<unknown>
async function pedir(api: Api, ruta: string, cuerpo?: object) {
  const datos = cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []
  const req = Object.assign(Readable.from(datos), {
    method: cuerpo ? 'POST' : 'GET',
    url: ruta,
    headers: {}
  }) as unknown as IncomingMessage
  const r = { status: 0, texto: '' }
  const res = {
    writeHead: (status: number) => {
      r.status = status
      return res
    },
    end: (texto: string) => {
      r.texto = texto
      return res
    }
  } as unknown as ServerResponse
  try {
    assert.ok(await api(req, res, new URL(ruta, 'http://localhost')), `nadie atendió ${ruta}`)
  } catch (error) {
    responderError(res, error)
  }
  return { status: r.status, datos: JSON.parse(r.texto) }
}

/** Un capítulo terminado de una de antes, con sus personajes: lo que ya hay en la computadora de quien actualiza. */
function capitulo(id: string, nombre: string, haceMin: number) {
  const { cwd } = card(id)
  const proyecto = join(cwd, nombre)
  const video = join(proyecto, 'out', `${id}-${nombre}.mp4`)
  for (const [ruta, texto] of [
    [join(cwd, 'personajes', 'ELENCO.md'), `# Elenco de ${id}`],
    [join(cwd, 'personajes', 'rosaura.jpg'), 'hoja'],
    [join(proyecto, 'guion.md'), '# Guion'],
    [join(proyecto, 'cuadros', 'esc-01.jpg'), 'cuadro'],
    [join(proyecto, 'clips', 'esc-01.mp4'), 'clip'],
    [video, `video de ${nombre}`]
  ]) {
    mkdirSync(dirname(ruta), { recursive: true })
    writeFileSync(ruta, texto)
    // De hace rato: un MP4 recién escrito aún no cuenta como hecho.
    utimesSync(ruta, new Date(Date.now() - 3_600_000), new Date(Date.now() - 3_600_000))
  }
  const t = new Date(Date.now() - haceMin * 60_000)
  utimesSync(video, t, t)
  return { proyecto, video }
}
/** Cada archivo de una carpeta con lo que dice y su fecha. */
const foto = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name))
    .sort()
    .map((f) => [f, readFileSync(f, 'utf8'), statSync(f).mtimeMs])

const mango = capitulo('frutinovela', 'el-mango', 30)
const deploy = capitulo('devnovela', 'el-deploy', 20)
const HECHO = viejas.map((id) => [card(id).cwd, foto(card(id).cwd)] as const)

test('un hilo de antes se abre con su card, su avance, su video y el nombre con que se exporta', async () => {
  const { sessions } = hilos()
  for (const [id, elenco, { proyecto, video }] of [
    ['frutinovela', 'frutas', mango],
    ['devnovela', 'herramientas', deploy]
  ] as const) {
    const nombre = proyecto.slice(card(id).cwd.length + 1)
    const meta = sessions.create({ cardId: id, title: id, model: 'codex:x', cwd: card(id).cwd, carpeta: nombre })
    const api: Api = (req, res, url) =>
      etapasApi(
        req,
        res,
        url,
        sessions,
        CARDS,
        () => {},
        async (f) => f
      )
    const { status, datos } = await pedir(api, `/api/sessions/${meta.id}/etapas`)
    assert.equal(status, 200, JSON.stringify(datos))
    assert.deepEqual(
      datos.etapas.map((e: { nombre: string; hecha: boolean }) => [e.nombre, e.hecha]),
      ['Guion', 'Cuadros', 'Clips', 'Video', 'Portada'].map((n) => [n, n !== 'Portada'])
    )
    const { planDelExport } = planDelEditor({ cards: () => CARDS, cardDeProyecto: () => card(id) })
    const info = {} as Parameters<typeof planDelExport>[2]
    const plan = await planDelExport(proyecto, id, info, 'vertical')
    assert.deepEqual([plan.estilo, plan.nombre, plan.salida], [id, nombre, video])
    // Un hilo al que aún no se contestó nombra su skill de antes: sigue ahí, y manda a la nueva.
    const skill = readFileSync(skillRef(card(id).skill!)!.path!, 'utf8')
    assert.match(skill, new RegExp(`novela-clips/elencos/${elenco}\\.md`))
  }
})

test('un hilo nuevo nace en la carpeta de su elenco y siempre con la skill de «Novela»', async () => {
  const { sessions, mandado } = hilos()
  const c = { APP: raiz, cards: () => CARDS, sessions } as unknown as Contexto
  const api: Api = (req, res, url) => despachar(rutasSesionesCrear(c), req, res, url)
  for (const [id, linea] of [
    ['frutinovela', 'Elenco: frutas (novela-clips/elencos/frutas.md)'],
    ['devnovela', 'Elenco: herramientas (novela-clips/elencos/herramientas.md)'],
    ['novela-clips', 'Elenco: propio (novela-clips/elencos/propio.md)'],
    ['novela-clips', '']
  ]) {
    const text = [`La boda de ${id} ${linea.length}`, linea].filter(Boolean).join('\n\n')
    // `masDeDos`: aquí hay más de dos a la vez, y ese aviso no es lo que se prueba.
    const { datos } = await pedir(api, '/api/sessions', { cardId: id, model: 'codex:x', text, masDeDos: true })
    const meta = datos as SessionMeta
    assert.deepEqual([meta.cardId, meta.cwd], [id, card(id).cwd], JSON.stringify(datos))
    const { texto, skill } = mandado.at(-1)!
    assert.equal(skill, 'novela-clips')
    assert.ok(texto.includes(text), texto)
    assert.ok(texto.includes(`Carpeta: ${join(card(id).cwd, meta.carpeta!)}`), texto)
    assert.equal(pedidoParaTitulo(text), text.split('\n')[0], 'la línea del elenco no entra en el título')
  }
  // Las demás cards siguen con la suya.
  await pedir(api, '/api/sessions', { cardId: 'video-top', model: 'codex:x', text: 'Cinco', masDeDos: true })
  assert.equal(mandado.at(-1)!.skill, card('video-top').skill)
})

test('pide, avisa y permite lo mismo que las dos de antes', () => {
  // Lo que cambia es quién es. Lo demás (clips con sus créditos, sin voz aparte, lotes, permisos…) es igual, campo a campo.
  const propios = ['id', 'title', 'description', 'en', 'skill', 'icon', 'muestra', 'elencos', 'cwd', 'etapas', 'cartel']
  const reglas = (c: Card) => Object.fromEntries(Object.entries(c).filter(([campo]) => !propios.includes(campo)))
  const etapas = (c: Card) => JSON.parse(JSON.stringify(c.etapas).replaceAll(`out/${c.skill}-`, 'out/X-'))
  const novela = card('novela-clips')
  assert.equal(novela.clips, true)
  assert.equal(novela.soloCreador, undefined)
  for (const id of viejas) {
    assert.deepEqual(reglas(novela), reglas(card(id)), id)
    assert.deepEqual(etapas(novela), etapas(card(id)), id)
  }
  // La advertencia de los créditos es la del proceso común, y ningún elenco la cambia.
  assert.match(readFileSync(join(APP, 'skills/video-base/NOVELA.md'), 'utf8'), /Gasta créditos de Flow del usuario/)
  for (const linea of ['skills/novela-clips/SKILL.md', ...elencos().map((e) => e.archivo)])
    assert.doesNotMatch(readFileSync(join(APP, linea), 'utf8'), /sin (?:pedir|avisar|decir)[^.]*crédito/i, linea)
})

const elencos = () =>
  (card('novela-clips').elencos ?? []).map((e) => ({ ...e, archivo: `skills/novela-clips/elencos/${e.id}.md` }))

test('cada elenco tiene su archivo, su nombre en los dos idiomas y una card que existe', () => {
  assert.deepEqual(
    elencos().map((e) => [e.id, e.card]),
    [
      ['frutas', 'frutinovela'],
      ['herramientas', 'devnovela'],
      ['propio', undefined]
    ]
  )
  assert.deepEqual(
    readdirSync(join(APP, 'skills/novela-clips/elencos')).sort(),
    elencos()
      .map((e) => `${e.id}.md`)
      .sort()
  )
  const nombres = () => cardEnPantalla(card('novela-clips')).elencos?.map((e) => e.nombre)
  assert.deepEqual(nombres(), ['Frutas', 'Herramientas de programación', 'Mis personajes'])
  ponerIdioma('en')
  assert.deepEqual(nombres(), ['Fruits', 'Programming tools', 'My own characters'])
  const principal = readFileSync(join(APP, 'skills/novela-clips/SKILL.md'), 'utf8')
  for (const e of elencos()) {
    assert.ok(principal.includes(`../${e.card ?? 'novela-clips'}/personajes/`), `dónde viven los de ${e.id}`)
    // Lo que NOVELA.md deja a cada estilo: su reparto, su cuenta de escenas, la hoja, el cierre del clip y la portada.
    const texto = readFileSync(join(APP, e.archivo), 'utf8')
    for (const parte of ['`ELENCO.md`', '## En los pasos', '**Cuento de escenas', '(paso 3)', '(paso 6)', '(paso 8)'])
      assert.ok(texto.includes(parte), `${e.archivo}: ${parte}`)
  }
  // Ya elegido se queda escrito en el proyecto: la parte 2 y un hilo que se retoma no lo vuelven a preguntar.
  assert.match(principal, /1\. `elenco\.json` en la carpeta del proyecto/)
})

test('el agente ve un solo estilo de novela: las dos de antes solo se abren por su nombre', () => {
  for (const id of viejas) {
    const [, cabecera] = readFileSync(join(APP, 'skills', id, 'SKILL.md'), 'utf8').split('---\n')
    assert.match(cabecera, /^disable-model-invocation: true$/m, `${id} para Claude`)
    const codex = readFileSync(join(APP, 'skills', id, 'agents/openai.yaml'), 'utf8')
    assert.match(codex, /^policy:\n {2}allow_implicit_invocation: false$/m, `${id} para Codex`)
  }
  assert.doesNotMatch(readFileSync(join(APP, 'skills/novela-clips/SKILL.md'), 'utf8'), /disable-model-invocation/)
  // La guía de «Nuevo estilo» propone la nueva para copiar.
  const guia = readFileSync(join(APP, 'skills/crear-estilo/SKILL.md'), 'utf8')
  assert.match(guia, /- `novela-clips`:/)
  assert.doesNotMatch(guia, /frutinovela|devnovela/)
})

test('la galería de «Novela» lleva lo de sus elencos, cada video con su card, y la de otra no', async () => {
  const { sessions } = hilos()
  const api: Api = (req, res, url) => piezasApi(req, res, url, sessions, CARDS)
  const ver = async (id: string) =>
    ((await pedir(api, `/api/cards/${id}/videos`)).datos as VideoHecho[]).map((v) => [v.cardId, v.ruta])
  assert.deepEqual(await ver('novela-clips'), [
    ['devnovela', deploy.video],
    ['frutinovela', mango.video]
  ])
  assert.deepEqual(await ver('frutinovela'), [['frutinovela', mango.video]])
  assert.deepEqual(await ver('video-top'), [])
})

test('las redes de «Novela» juntan los hashtags de sus elencos y al cambiarlos no mezclan los de cada uno', async () => {
  const { sessions } = hilos()
  const { api } = redes(
    mkdtempSync(join(raiz, 'app-')),
    sessions,
    () => CARDS,
    () => {}
  )
  const tags = async (id: string) => (await pedir(api, `/api/redes/estilos/${id}`)).datos.ajustes.tags
  const poner = (id: string, tags: string[]) => pedir(api, `/api/redes/estilos/${id}`, { tags })
  await poner('frutinovela', ['frutas', 'novela'])
  await poner('devnovela', ['código', 'Novela'])
  assert.deepEqual(await tags('novela-clips'), ['frutas', 'novela', 'código'])
  // Quitar uno y poner otro: cada elenco conserva los demás suyos.
  const { datos } = await poner('novela-clips', ['novela', 'código', 'drama'])
  assert.deepEqual(new Set(datos.tags), new Set(['drama', 'novela', 'código']))
  assert.deepEqual(await tags('frutinovela'), ['novela', 'drama'])
  assert.deepEqual(await tags('devnovela'), ['código', 'Novela', 'drama'])
})

test('el catálogo de YouTube de «Novela» lleva los videos de sus elencos', async () => {
  const { sessions } = hilos()
  const app = mkdtempSync(join(raiz, 'app-'))
  const { api } = youtube(app, sessions, () => CARDS, 'http://127.0.0.1/api/youtube/oauth')
  const rutas = async (id: string) => {
    const { datos } = await pedir(api, `/api/youtube/catalogo?cardId=${id}`)
    return datos.videos.map((v: VideoHecho & { estilo: string }) => [v.estilo, v.ruta]).sort()
  }
  assert.deepEqual(
    await rutas('novela-clips'),
    [
      ['Novela', deploy.video],
      ['Novela', mango.video]
    ].sort()
  )
  assert.deepEqual(await rutas('video-top'), [])
})

test('una idea que se hace con «Novela» encuentra su hilo aunque nazca con la card de su elenco', async () => {
  const { sessions } = hilos()
  const i = ideas(
    mkdtempSync(join(raiz, 'app-')),
    sessions,
    () => {},
    undefined,
    () => CARDS
  )
  cerrarIdeas = i.cerrar
  const canal = (
    await pedir(i.api, '/api/ideas/canales', { semillas: [], vecinos: [], referencias: [], nombre: 'Mi canal' })
  ).datos
  const elegir = { ideaId: 'i1', estado: 'elegida', cardId: 'novela-clips' }
  assert.equal((await pedir(i.api, `/api/ideas/${canal.id}/elegir`, elegir)).status, 200)
  const { cwd } = card('frutinovela')
  const meta = sessions.create({ cardId: 'frutinovela', title: 'La idea', model: 'codex:x', cwd })
  sessions.send(meta.id, `Título: La idea\n\nIdea: ${canal.id}/i1`)
  const { datos } = await pedir(i.api, `/api/ideas/${canal.id}`)
  assert.deepEqual(
    datos.elegidas.i1.hilos.map((h: { id: string }) => h.id),
    [meta.id]
  )
})

test('nada de lo hecho se movió, cambió de nombre ni se volvió a escribir', () => {
  for (const [cwd, antes] of HECHO) {
    const ahora = new Map(foto(cwd).map((f) => [f[0], f]))
    for (const f of antes) assert.deepEqual(ahora.get(f[0]), f)
  }
})
