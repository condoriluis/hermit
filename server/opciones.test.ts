import assert from 'node:assert/strict'
import proceso, { execFileSync } from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import test from 'node:test'
import { ErrorConClave } from '../shared/errores.ts'
import { ponerIdioma } from '../shared/idioma.ts'
import { guardarMeta, guardarYoutube, leer, variablesDeReg, variablesListas } from './opciones.ts'

test('de la respuesta de reg salen todas las variables, con sus espacios', () => {
  const salida =
    '\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    C:\\Program Files\\Hermit;%USERPROFILE%\\bin\r\n    TEMP    REG_EXPAND_SZ    %USERPROFILE%\\Temp\r\n    HERMIT_VACIA    REG_SZ    \r\n    MI LLAVE    REG_SZ    abc def\r\n\r\n'
  assert.deepEqual(variablesDeReg(salida), [
    ['Path', 'C:\\Program Files\\Hermit;%USERPROFILE%\\bin'],
    ['TEMP', '%USERPROFILE%\\Temp'],
    ['HERMIT_VACIA', ''],
    ['MI LLAVE', 'abc def']
  ])
})

test('en Windows, leer contesta sin lanzar nada lo mismo que preguntarle a reg', {
  skip: process.platform !== 'win32'
}, async (t) => {
  await variablesListas
  const salida = execFileSync('reg', ['query', 'HKCU\\Environment', '/v', 'TEMP'], {
    encoding: 'utf8',
    windowsHide: true
  })
  const lanzar = t.mock.method(proceso, 'execFileSync')
  syncBuiltinESMExports()
  assert.equal(leer('TEMP'), /REG_\w+\s+(.+)$/m.exec(salida)?.[1].trim())
  assert.equal(leer('HERMIT_ESTA_NO_EXISTE'), '')
  assert.equal(lanzar.mock.callCount(), 0, 'la que no está no lanza reg')
})

test('una llave que no vale no se guarda, y se dice por qué en los dos idiomas, con lo que contestó Google', async (t) => {
  t.after(() => ponerIdioma('es-419'))
  // Contestan Google y Meta de prueba: con un no, la llave no llega a escribirse.
  const contesta = (status: number, cuerpo: unknown) =>
    t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(cuerpo), { status }))
  const falla = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => assert.fail('la dio por buena'),
      (e: unknown) => e
    )
    assert.ok(e instanceof ErrorConClave)
    return [e.message, e.clave]
  }
  contesta(400, { error: { message: 'API key not valid' } })
  assert.deepEqual(await falla(guardarYoutube('mala')), [
    'Google no aceptó esa llave: API key not valid',
    'opciones.llaveRechazadaPor'
  ])
  ponerIdioma('en')
  assert.deepEqual(await falla(guardarYoutube('mala')), [
    'Google didn’t accept that key: API key not valid',
    'opciones.llaveRechazadaPor'
  ])
  contesta(500, {})
  assert.deepEqual(await falla(guardarYoutube('x')), ['Google responded with 500.', 'opciones.googleRespondio'])
  contesta(400, { error: { code: 190, message: 'expired' } })
  assert.deepEqual(await falla(guardarMeta('viejo')), [
    'Meta didn’t accept that token: it expired or isn’t valid.',
    'opciones.tokenCaducado'
  ])
})
