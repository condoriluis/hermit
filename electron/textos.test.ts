import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, type TestContext, test } from 'node:test'
import { setTimeout as dormir } from 'node:timers/promises'
import { guardar } from '../server/disco.ts'
// @ts-expect-error: es JavaScript, sin tipos
import { armarVentana } from '../scripts/electron.mjs'
import { alCambiarIdioma, idioma, ponerIdioma } from '../shared/idioma.ts'
import { seguirIdioma, textos } from './textos.ts'

/** El idioma de la ventana de Hermit: el que guarda el servidor y, mientras no está, el que él va a elegir. */
afterEach(() => ponerIdioma('es-419'))

/** Una carpeta de Hermit. `sigue` la mira hasta que acaba el test. */
function casa(t: TestContext) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-idioma-ventana-'))
  mkdirSync(join(app, 'data', 'sessions'), { recursive: true })
  const dejar: (() => void)[] = []
  t.after(() => {
    for (const f of dejar) f()
    rmSync(app, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  })
  return {
    app,
    guarda: (i: string) => guardar(join(app, 'data', 'idioma.json'), JSON.stringify({ idioma: i })),
    sigue: (sistema: string) => dejar.push(seguirIdioma(app, sistema, 20))
  }
}

test('manda el guardado; sin él, el de la computadora, y español para quien ya tenía hilos', (t) => {
  const c = casa(t)
  c.sigue('en-US')
  assert.equal(idioma(), 'en')
  c.sigue('es-MX')
  assert.equal(idioma(), 'es-419')
  c.sigue('de-DE')
  assert.equal(idioma(), 'en')

  writeFileSync(join(c.app, 'data', 'sessions', 'uno.json'), '{}')
  c.sigue('en-US')
  assert.equal(idioma(), 'es-419')

  c.guarda('en')
  c.sigue('es-MX')
  assert.equal(idioma(), 'en')
})

test('sigue al que se elige en Opciones y avisa; uno roto lo deja como estaba', async (t) => {
  const c = casa(t)
  c.sigue('es-MX')
  assert.equal(textos('electron').menu.ver, 'Ver')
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

/** Un Electron de mentira, en una computadora en inglés: dice cómo se llama el menú de Hermit y sale. */
const ELECTRON = `
const Module = require('node:module')
const nada = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 'x' : k === 'then' ? undefined : nada),
  apply: () => nada,
  construct: () => nada
})
const app = new Proxy({
  isPackaged: true,
  getLocale: () => 'en-US',
  getPath: () => __dirname,
  requestSingleInstanceLock: () => true,
  whenReady: () => Promise.resolve()
}, { get: (o, k) => o[k] ?? nada })
const Menu = {
  buildFromTemplate: (opciones) => opciones,
  setApplicationMenu(opciones) {
    process.stdout.write(opciones.map((o) => o.label ?? o.role).join())
    process.exit(0)
  }
}
const cargar = Module._load
const electron = new Proxy({ app, Menu }, { get: (o, k) => o[k] ?? nada })
Module._load = (que, ...a) => (que === 'electron' ? electron : cargar(que, ...a))
require('./main.cjs')
`

test('la ventana que se vende sigue en español, como el servidor, hasta que el idioma se elija; la del repo, no', async (t) => {
  const c = casa(t)
  const menu = async (venta: boolean) => {
    const dir = join(c.app, String(venta))
    await armarVentana(dir, { venta })
    writeFileSync(join(dir, 'prueba.cjs'), ELECTRON)
    const r = spawnSync(process.execPath, [join(dir, 'prueba.cjs')], {
      encoding: 'utf8',
      timeout: 60_000,
      env: { ...process.env, HERMIT_APP: c.app, HERMIT_VENTANA: 'http://localhost:4848' }
    })
    return r.stdout || r.stderr
  }
  assert.match(await menu(true), /Editar,Ver/)
  assert.match(await menu(false), /Edit,View/)
})
