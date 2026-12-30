import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, type TestContext, test } from 'node:test'
import { setTimeout as dormir } from 'node:timers/promises'
import { guardar } from '../server/disco.ts'
import { arrancarIdioma, yaSeUsaba } from '../server/idioma.ts'
// @ts-expect-error: es JavaScript, sin tipos
import { armarVentana } from '../scripts/electron.mjs'
import { alCambiarIdioma, idioma, ponerIdioma } from '../shared/idioma.ts'
import { seguirIdioma, textos } from './textos.ts'

/** El idioma de la ventana de Hermit: lo decide con la función del servidor y sigue al que él guarda. */
afterEach(() => ponerIdioma('es-419'))

const guardado = (app: string) => JSON.parse(readFileSync(join(app, 'data', 'idioma.json'), 'utf8')).idioma

/** Una carpeta de Hermit con esas cosas (`/` al final, una carpeta vacía). `sigue` la mira hasta que acaba el test. */
function casa(t: TestContext, cosas: Record<string, string> = {}) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-idioma-ventana-'))
  for (const [cosa, texto] of Object.entries(cosas)) {
    mkdirSync(join(app, cosa.endsWith('/') ? cosa : dirname(cosa)), { recursive: true })
    if (!cosa.endsWith('/')) writeFileSync(join(app, cosa), texto)
  }
  const dejar: (() => void)[] = []
  t.after(() => {
    for (const f of dejar) f()
    rmSync(app, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  })
  return {
    app,
    guarda: (i: string) => guardar(join(app, 'data', 'idioma.json'), JSON.stringify({ idioma: i })),
    sigue: (sistema: string, usada = yaSeUsaba(app)) => dejar.push(seguirIdioma(app, { usada, sistema }, 20))
  }
}

/** Lo que deja la 0.7.8 que se vende con solo abrirla una vez: ni un hilo ni una cuenta. No conoce `idioma.json`. */
const ABIERTA_UNA_VEZ = {
  'data/ventana/Preferences': '{}',
  'data/ventana/Local Storage/leveldb/CURRENT': 'MANIFEST-000001',
  'data/navegador-integrado.json': '{"puerto":1}',
  'data/hermit.log': 'Hermit en http://localhost:4848',
  'data/skills.txt': '0.7.8',
  'data/skills-originales.json': '{}',
  'data/ventana.json': '{"x":0,"y":0,"width":1200,"height":800,"maximizada":false}',
  'data/sessions/': '',
  'skills/video-base/LEEME.md': ''
}

test('la ventana y el servidor deciden lo mismo, abra quien abra primero', (t) => {
  t.mock.method(console, 'error', () => {})
  const roto = { ...ABIERTA_UNA_VEZ, 'data/idioma.json': '{ roto' }
  const casos: [que: string, cosas: Record<string, string>, sistema: string, espero: string][] = [
    ['nueva, en inglés', {}, 'en-US', 'en'],
    ['nueva, en francés', {}, 'fr', 'en'],
    ['nueva, en español de México', {}, 'es-MX', 'es-419'],
    ['nueva, en español de España', {}, 'es-ES', 'es-419'],
    ['nueva, con las carpetas vacías', { 'data/': '', 'trabajo/': '' }, 'en-US', 'en'],
    ['la 0.7.8 abierta una vez', ABIERTA_UNA_VEZ, 'en-US', 'es-419'],
    ['con una cuenta y sin hilos', { 'data/agentes.json': '{}' }, 'en-US', 'es-419'],
    ['con opciones y sin hilos', { 'data/licencia.json': '{}' }, 'en-US', 'es-419'],
    ['con un hilo', { 'data/sessions/uno.json': '{}' }, 'en-US', 'es-419'],
    ['solo con videos', { 'trabajo/uno/guion.md': '' }, 'en-US', 'es-419'],
    ['cortada al guardarlo', { 'data/idioma.json.tmp': '{"idi' }, 'en-US', 'es-419'],
    ['con el idioma roto', roto, 'en-US', 'es-419'],
    ['con un idioma que no existe', { 'data/idioma.json': '{"idioma":"klingon"}' }, 'en-US', 'es-419'],
    ['con el idioma ilegible', { 'data/idioma.json/': '' }, 'en-US', 'es-419'],
    ['con los datos ilegibles', { data: '' }, 'en-US', 'es-419'],
    ['ya elegido el inglés', { ...ABIERTA_UNA_VEZ, 'data/idioma.json': '{"idioma":"en"}' }, 'es-MX', 'en'],
    ['ya elegido el español', { 'data/idioma.json': '{"idioma":"es-419"}' }, 'en-US', 'es-419']
  ]
  for (const [que, cosas, sistema, espero] of casos) {
    const otro = espero === 'en' ? 'es-419' : 'en'
    // La que se vende: decide la ventana, crea lo suyo y levanta el servidor con lo que decidió.
    const suya = casa(t, cosas)
    ponerIdioma(otro)
    const usada = yaSeUsaba(suya.app)
    if (que !== 'con los datos ilegibles') mkdirSync(join(suya.app, 'data', 'ventana'), { recursive: true })
    suya.sigue(sistema, usada)
    const ventana = idioma()
    assert.equal(ventana, espero, `la ventana: ${que}`)
    ponerIdioma(otro)
    arrancarIdioma(suya.app, { sistema, decidido: ventana })
    assert.equal(idioma(), espero, `el servidor tras la ventana: ${que}`)

    // `npm start`: decide el servidor, y la ventana llega con la carpeta ya usada.
    const repo = casa(t, cosas)
    ponerIdioma(otro)
    arrancarIdioma(repo.app, { sistema })
    assert.equal(idioma(), espero, `el servidor solo: ${que}`)
    ponerIdioma(otro)
    repo.sigue(sistema)
    assert.equal(idioma(), espero, `la ventana tras el servidor: ${que}`)
  }
})

test('sigue al que se elige en Opciones y avisa; uno roto lo deja como estaba', async (t) => {
  const c = casa(t)
  c.sigue('es-MX')
  assert.equal(textos('electron').menu.ver, 'Ver')
  assert.equal(guardado(c.app), 'es-419')
  const cambio = () =>
    new Promise<void>((ok) => {
      const dejar = alCambiarIdioma(() => {
        dejar()
        ok()
      })
    })
  // `seguirIdioma` no mantiene vivo el proceso: esto sí, hasta que avise.
  const vivo = setInterval(() => {}, 1000)
  t.after(() => clearInterval(vivo))

  let avisado = cambio()
  c.guarda('en')
  await avisado
  assert.equal(textos('electron').menu.ver, 'View')

  writeFileSync(join(c.app, 'data', 'idioma.json'), '{ roto')
  await dormir(150)
  assert.equal(idioma(), 'en')

  avisado = cambio()
  c.guarda('es-419')
  await avisado
  assert.equal(textos('electron').menu.ver, 'Ver')
})

/**
 * Un Electron de mentira, en una computadora en inglés. Como el de verdad, crea su perfil en cuanto se le dice dónde va. No
 * lanza nada: al ir a levantar el servidor, dice cómo se llama su menú y con qué idioma lo iba a levantar, y sale.
 */
const ELECTRON = `
const Module = require('node:module')
const { mkdirSync } = require('node:fs')
const { join } = require('node:path')
const nada = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 'x' : k === 'then' ? undefined : nada),
  apply: () => nada,
  construct: () => nada
})
process.execPath = join(process.env.CASA, 'Hermit.exe')
process.resourcesPath = join(process.env.CASA, 'resources')
let perfil
const app = new Proxy({
  isPackaged: true,
  getLocale: () => 'en-US',
  getVersion: () => '0.8.0',
  setPath: (_, ruta) => mkdirSync((perfil = ruta), { recursive: true }),
  getPath: () => perfil,
  requestSingleInstanceLock: () => true,
  whenReady: () => Promise.resolve()
}, { get: (o, k) => o[k] ?? nada })
let menu
const Menu = {
  buildFromTemplate: (opciones) => opciones,
  setApplicationMenu: (opciones) => (menu = opciones.map((o) => o.label ?? o.role).join())
}
const screen = {
  getAllDisplays: () => [],
  getPrimaryDisplay: () => ({ workAreaSize: { width: 1200, height: 800 } })
}
const hijos = {
  ...require('node:child_process'),
  spawnSync: () => ({}),
  spawn(_programa, _args, { env, cwd }) {
    process.stdout.write(JSON.stringify({ menu, idioma: env.HERMIT_IDIOMA, cwd }))
    process.exit(0)
  }
}
const cargar = Module._load
const electron = new Proxy({ app, Menu, screen }, { get: (o, k) => o[k] ?? nada })
Module._load = (que, ...a) =>
  que === 'electron' ? electron : /^(node:)?child_process$/.test(que) ? hijos : cargar(que, ...a)
require('./main.cjs')
`

test('la ventana que se vende: una nueva abre en inglés, una actualización sigue en español, y así levanta el servidor', async (t) => {
  const dir = casa(t).app
  await armarVentana(dir, { venta: true })
  writeFileSync(join(dir, 'prueba.cjs'), ELECTRON)
  const abrir = (cosas: Record<string, string>) => {
    // Dónde vive en cada sistema (`APP`, electron/main.ts).
    const { app: raiz } = casa(t, { 'resources/skills/': '', 'resources/hermit/': '' })
    const app =
      process.platform === 'win32'
        ? join(raiz, 'app')
        : process.platform === 'darwin'
          ? join(raiz, 'Library', 'Application Support', 'Hermit')
          : join(raiz, 'hermit')
    const suya = casa(t, cosas).app
    mkdirSync(dirname(app), { recursive: true })
    if (Object.keys(cosas).length) cpSync(suya, app, { recursive: true })
    const { HERMIT_VENTANA, HERMIT_APP, HERMIT_IDIOMA, APPIMAGE, ...env } = process.env
    const r = spawnSync(process.execPath, [join(dir, 'prueba.cjs')], {
      encoding: 'utf8',
      timeout: 60_000,
      env: { ...env, CASA: raiz, HOME: raiz, USERPROFILE: raiz, XDG_DATA_HOME: raiz }
    })
    assert.equal(r.status, 0, r.stderr)
    const dijo = JSON.parse(r.stdout) as { menu: string; idioma: string; cwd: string }
    assert.equal(dijo.cwd, app)
    assert.equal(guardado(app), dijo.idioma)
    return dijo
  }
  const nueva = abrir({})
  assert.match(nueva.menu, /Edit,View/)
  assert.equal(nueva.idioma, 'en')
  const actualizada = abrir(ABIERTA_UNA_VEZ)
  assert.match(actualizada.menu, /Editar,Ver/)
  assert.equal(actualizada.idioma, 'es-419')
})

test('otra compilación con el mismo número de versión estrena sus skills, y la misma no las vuelve a poner', async (t) => {
  const { app: raiz } = casa(t, { 'resources/hermit/server.txt': 'uno', 'resources/skills/una/SKILL.md': 'uno' })
  const app =
    process.platform === 'win32'
      ? join(raiz, 'app')
      : process.platform === 'darwin'
        ? join(raiz, 'Library', 'Application Support', 'Hermit')
        : join(raiz, 'hermit')
  const { HERMIT_VENTANA, HERMIT_APP, HERMIT_IDIOMA, APPIMAGE, ...env } = process.env
  const compilada = async (compilacion: string) => {
    const dir = casa(t).app
    await armarVentana(dir, { venta: true, compilacion })
    writeFileSync(join(dir, 'prueba.cjs'), ELECTRON)
    return () => {
      const r = spawnSync(process.execPath, [join(dir, 'prueba.cjs')], {
        encoding: 'utf8',
        timeout: 60_000,
        env: { ...env, CASA: raiz, HOME: raiz, USERPROFILE: raiz, XDG_DATA_HOME: raiz }
      })
      assert.equal(r.status, 0, r.stderr)
      return readFileSync(join(app, 'skills', 'una', 'SKILL.md'), 'utf8')
    }
  }
  const primera = await compilada('primera')
  assert.equal(primera(), 'uno')

  // La misma, abierta otra vez: lo que cambiaste en la skill sigue.
  writeFileSync(join(app, 'skills', 'una', 'SKILL.md'), 'mía')
  assert.equal(primera(), 'mía')

  // Otra con el mismo número: llegan sus skills, y lo tuyo queda en su copia.
  writeFileSync(join(raiz, 'resources', 'skills', 'una', 'SKILL.md'), 'dos')
  writeFileSync(join(raiz, 'resources', 'hermit', 'server.txt'), 'dos')
  assert.equal((await compilada('segunda'))(), 'dos')
  const copias = join(app, 'data', 'skills-tuyas')
  assert.deepEqual(
    readdirSync(copias, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('SKILL.md'))
      .map((f) => readFileSync(join(copias, f), 'utf8')),
    ['mía']
  )
  // En Windows el servidor lo pone el instalador.
  if (process.platform !== 'win32') assert.equal(readFileSync(join(app, 'server.txt'), 'utf8'), 'dos')
})
