import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'

// Las piezas van a una carpeta de prueba (`agentes.ts` la lee al importarse): ahí Devin nunca está bajado.
const appdata = mkdtempSync(join(tmpdir(), 'hermit-devin-'))
process.env.APPDATA = appdata
const { estadoAgente } = await import('./agentes.ts')
const { conectarDevin, cuentaDevin } = await import('./devin.ts')
test.after(() => rmSync(appdata, { recursive: true, force: true }))

/** Sin red: el `fetch` del manifiesto falla como sin conexión o tras un proxy. */
const fetchReal = globalThis.fetch
test.after(() => {
  globalThis.fetch = fetchReal
})

test('conectar Devin sin red deja el error en la cuenta, sin tumbar el proceso', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('fetch failed')
  }
  const sueltas: unknown[] = []
  const anotar = (e: unknown) => sueltas.push(e)
  process.on('unhandledRejection', anotar)
  try {
    const antes = await conectarDevin()
    assert.equal(antes.conectada, false)
    assert.ok(antes.conectando, 'mientras baja, Opciones lo ve conectando')
    // La descarga falla en el siguiente giro; se espera a que la conexión termine.
    for (let i = 0; i < 100 && cuentaDevin().conectando; i++) await new Promise((r) => setTimeout(r, 10))
    await new Promise((r) => setImmediate(r))
    assert.deepEqual(sueltas, [], 'ninguna promesa queda sin atender')
    const despues = cuentaDevin()
    assert.equal(despues.conectando, undefined)
    assert.equal(despues.error, 'No se pudo descargar Devin: fetch failed')
    assert.match(estadoAgente('devin').error ?? '', /No se pudo descargar Devin: fetch failed/)
    // Con otro idioma, el mismo fallo se vuelve a decir.
    ponerIdioma('en')
    assert.equal(cuentaDevin().error, 'Devin couldn’t be downloaded: fetch failed')
    assert.equal(cuentaDevin().clave, 'agentes.sinBajar')
    assert.equal(estadoAgente('devin').error, 'Devin couldn’t be downloaded: fetch failed')
  } finally {
    ponerIdioma('es-419')
    process.off('unhandledRejection', anotar)
  }
})

test('tras el fallo, conectar otra vez vuelve a intentarlo', async () => {
  let pedidos = 0
  globalThis.fetch = async () => {
    pedidos++
    throw new TypeError('fetch failed')
  }
  await conectarDevin()
  for (let i = 0; i < 100 && cuentaDevin().conectando; i++) await new Promise((r) => setTimeout(r, 10))
  assert.equal(pedidos, 1)
  assert.match(cuentaDevin().error ?? '', /fetch failed/)
})
