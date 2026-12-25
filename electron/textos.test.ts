import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, type TestContext, test } from 'node:test'
import { setTimeout as dormir } from 'node:timers/promises'
import { guardar } from '../server/disco.ts'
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
