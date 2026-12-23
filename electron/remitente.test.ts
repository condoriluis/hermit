import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { soloHermit, soloHermitResponde } from './remitente.ts'

/** Un marco simulado: su dirección y su origen (el de `about:blank` es el de quien lo abrió). */
const marco = (url: string, origin = new URL(url).origin) => ({ url, origin })
type Marco = ReturnType<typeof marco>
/** Lo que llega por IPC: el marco que lo mandó y el de arriba de su página. */
const evento = (frame: Marco | null, arriba: Marco | null = frame) => ({
  senderFrame: frame,
  sender: { mainFrame: arriba }
})

/** Simula la app que se vende (`PORT`) o el repo (`HERMIT_VENTANA`) durante la prueba. */
function entorno(t: TestContext, env: { PORT?: string; HERMIT_VENTANA?: string }) {
  const antes = { PORT: process.env.PORT, HERMIT_VENTANA: process.env.HERMIT_VENTANA }
  for (const [k, v] of Object.entries(env)) process.env[k] = v
  if (!('HERMIT_VENTANA' in env)) delete process.env.HERMIT_VENTANA
  t.after(() => {
    for (const [k, v] of Object.entries(antes))
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
  })
}

/** Cuenta cuántas veces corre el handler de `on` y el de `handle` con cada evento. */
function corre(e: unknown) {
  let veces = 0
  soloHermit(() => void veces++)(e as never)
  let respondio = true
  try {
    soloHermitResponde(() => veces++)(e as never)
  } catch {
    respondio = false
  }
  return { veces, respondio }
}

const PROPIO = 'http://localhost:4848'

test('en la app que se vende solo corre lo que manda el marco de arriba de Hermit', (t) => {
  entorno(t, { PORT: '4848' })
  const hermit = marco(`${PROPIO}/`)
  assert.deepEqual(corre(evento(hermit)), { veces: 2, respondio: true })
  assert.deepEqual(corre(evento(marco(`${PROPIO}/hilo/abc?x=1`))), { veces: 2, respondio: true })

  const nada = { veces: 0, respondio: false }
  // Otro origen.
  assert.deepEqual(corre(evento(marco('https://ejemplo.test/'))), nada)
  assert.deepEqual(corre(evento(marco('http://localhost:4849/'))), nada)
  // El alias de loopback de los marcos aislados.
  assert.deepEqual(corre(evento(marco('http://127.0.0.1:4848/'))), nada)
  // Un marco hijo de Hermit, aunque sea de su mismo origen.
  assert.deepEqual(corre(evento(marco(`${PROPIO}/api/trabajo/x.html`), hermit)), nada)
  assert.deepEqual(corre(evento(marco('http://127.0.0.1:4848/x.html'), hermit)), nada)
  // Sin marco (ya se fue) o sin marco de arriba.
  assert.deepEqual(corre(evento(null, hermit)), nada)
  assert.deepEqual(corre(evento(null, null)), nada)
  assert.deepEqual(corre({}), nada)
  // La ventana oculta de `about:blank` que abre Hermit hereda su origen y su preload, pero no es Hermit.
  assert.deepEqual(corre(evento(marco('about:blank', PROPIO))), nada)
  // Un origen que dice ser Hermit con una dirección que no lo es, o al revés.
  assert.deepEqual(corre(evento(marco(`${PROPIO}/`, 'https://ejemplo.test'))), nada)
  assert.deepEqual(corre(evento(marco('https://ejemplo.test/', PROPIO))), nada)
})

test('en el repo, Hermit es la dirección de HERMIT_VENTANA', (t) => {
  entorno(t, { PORT: '4848', HERMIT_VENTANA: 'http://localhost:5173' })
  assert.deepEqual(corre(evento(marco('http://localhost:5173/'))), { veces: 2, respondio: true })
  assert.deepEqual(corre(evento(marco(`${PROPIO}/`))), { veces: 0, respondio: false })
  assert.deepEqual(corre(evento(marco('http://127.0.0.1:5173/'))), { veces: 0, respondio: false })
})

test('los argumentos y la respuesta pasan tal cual', async (t) => {
  entorno(t, { PORT: '4848' })
  const e = evento(marco(`${PROPIO}/`))
  let recibido: unknown[] = []
  soloHermit((_e, ...a: unknown[]) => {
    recibido = a
  })(e as never, 'hilo', 'https://ejemplo.test/')
  assert.deepEqual(recibido, ['hilo', 'https://ejemplo.test/'])
  assert.equal(await soloHermitResponde(async (_e, n: number) => n * 2)(e as never, 21), 42)
})

test('todo ipcMain.on/handle de electron/ pasa por remitente.ts', () => {
  const dir = import.meta.dirname
  const fuentes = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'remitente.ts')
  const canales: string[] = []
  for (const f of fuentes) {
    const codigo = readFileSync(join(dir, f), 'utf8')
    // Ningún otro uso de ipcMain que registre algo (addListener, once, handleOnce…).
    for (const [uso] of codigo.matchAll(/ipcMain\.\w+/g))
      assert.match(uso, /^ipcMain\.(on|handle)$/, `${f}: ${uso} no pasa por remitente.ts`)
    for (const m of codigo.matchAll(/ipcMain\.(on|handle)\(\s*'([^']+)',\s*(\w+)\(/g)) {
      assert.equal(
        m[3],
        m[1] === 'on' ? 'soloHermit' : 'soloHermitResponde',
        `${f}: '${m[2]}' no pasa por remitente.ts`
      )
      canales.push(m[2])
    }
    const usos = codigo.match(/ipcMain\.(on|handle)\(/g)?.length ?? 0
    const envueltos = [...codigo.matchAll(/ipcMain\.(on|handle)\(\s*'[^']+',\s*soloHermit(Responde)?\(/g)].length
    assert.equal(usos, envueltos, `${f}: un ipcMain.on/handle no pasa por remitente.ts`)
  }
  // Los mismos canales que pide la interfaz (preload.ts), ni uno menos: nadie se queda sin respuesta.
  const pedidos = [...readFileSync(join(dir, 'preload.ts'), 'utf8').matchAll(/ipcRenderer\.(send|invoke)\('([^']+)'/g)]
  assert.deepEqual(
    [...new Set(pedidos.map((m) => m[2]))].sort(),
    [...canales].sort(),
    'los canales de preload.ts y los de main.ts y navegador.ts no son los mismos'
  )
  assert.equal(canales.length, 14)
})
