import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { CLAVES_TURNO } from '../shared/errores.ts'
import { ponerIdioma } from '../shared/idioma.ts'
import { PROVEEDORES } from '../shared/providers.ts'
import type { AgentEvent } from '../shared/types.ts'
import { errorLlano } from '../web/src/items.ts'
import { en } from './textos/agentes/en.ts'
import { es } from './textos/agentes/es.ts'

// Las piezas van a una carpeta de prueba: `agentes.ts` la lee al importarse.
const appdata = mkdtempSync(join(tmpdir(), 'hermit-agentes-'))
process.env.APPDATA = appdata
const { bajandoAgente, cabe, conAgente, descartarRoto, estadoAgente, masNueva, rutaAgente, versionVisible } =
  await import('./agentes.ts')
test.after(() => rmSync(appdata, { recursive: true, force: true }))

// Grok no viene en la app: solo se busca en lo bajado.
const plataforma = `${process.platform}-${process.arch}`
const arm = process.platform === 'darwin' && process.arch === 'arm64'
const raiz = join(appdata, 'hermit', 'piezas', arm ? 'agentes-arm64' : 'agentes', 'grok')
const carpeta = join(raiz, '1.0.70')
const exe = join(
  carpeta,
  'node_modules',
  '@xai-official',
  `grok-${plataforma}`,
  'bin',
  process.platform === 'win32' ? 'grok.exe' : 'grok'
)

function bajado() {
  rmSync(raiz, { recursive: true, force: true })
  mkdirSync(join(exe, '..'), { recursive: true })
  writeFileSync(exe, 'a medias')
}

test('lo que se cortó a media descarga no cuenta como bajado', () => {
  bajado()
  assert.equal(rutaAgente('grok'), exe)
  writeFileSync(join(carpeta, '.bajando'), '')
  assert.equal(rutaAgente('grok'), null)
})

test('un programa que no arranca por no ser programa se borra; otro error, no', () => {
  bajado()
  assert.equal(descartarRoto('grok', Object.assign(new Error('spawn EBUSY'), { code: 'EBUSY' })), false)
  assert.equal(rutaAgente('grok'), exe)
  assert.equal(descartarRoto('grok', Object.assign(new Error('spawn EFTYPE'), { code: 'EFTYPE' })), true)
  assert.equal(existsSync(raiz), false)
  assert.equal(rutaAgente('grok'), null)
})

test('«Actualizar los agentes» solo sube dentro de las cifras que fija Hermit', () => {
  assert.equal(cabe('0.3.317', '0.3.311', 2), true)
  assert.equal(cabe('0.4.0', '0.3.311', 2), false)
  assert.equal(cabe('0.166.0', '0.164.0', 1), true)
  assert.equal(cabe('0.3.311', '0.3.311', 2), false)
  assert.equal(masNueva('0.3.10', '0.3.9'), true)
  assert.equal(masNueva('', '0.3.9'), false)
  assert.equal(masNueva('0.3.9', ''), true)
})

test('de Claude Code va el más nuevo: el de la app o el que se actualizó', () => {
  const versiones = join(appdata, 'hermit', 'piezas', arm ? 'agentes-arm64' : 'agentes', 'claude', 'versiones')
  const bajar = (v: string) => {
    const dir = join(versiones, v)
    const paquete = join(dir, 'node_modules', '@anthropic-ai', `claude-agent-sdk-${plataforma}`)
    mkdirSync(paquete, { recursive: true })
    writeFileSync(join(paquete, 'package.json'), JSON.stringify({ version: v }))
    writeFileSync(join(paquete, process.platform === 'win32' ? 'claude.exe' : 'claude'), '')
    writeFileSync(join(dir, 'version.txt'), `2.${v}`)
    return join(paquete, process.platform === 'win32' ? 'claude.exe' : 'claude')
  }
  const app = rutaAgente('claude')
  // Una más vieja que la de la app no la tapa.
  bajar('0.0.1')
  assert.equal(rutaAgente('claude'), app)
  const nueva = bajar('99.0.0')
  assert.equal(rutaAgente('claude'), nueva)
  assert.equal(versionVisible('claude'), '2.99.0.0')
  rmSync(versiones, { recursive: true, force: true })
})

test('el mensaje entero y lo que escribió el usuario (`visto`) llegan al agente que aún se está bajando', async (t) => {
  assert.equal(rutaAgente('muse'), null)
  // No se baja nada: el instalador que «contesta» la red no hace nada, y el programa lo deja la prueba.
  let contestar!: (r: Response) => void
  t.mock.method(globalThis, 'fetch', () => new Promise<Response>((r) => (contestar = r)))
  const recibido: unknown[] = []
  const arrancado = new Promise<void>((listo) => {
    const run = conAgente('muse', { onEvent() {} } as unknown as Parameters<typeof conAgente>[1], () => {
      setImmediate(listo)
      return {
        send: (...x: unknown[]) => void recibido.push(['send', ...x]),
        steer: (...x: unknown[]) => void recibido.push(['steer', ...x]),
        async interrupt() {},
        close() {}
      }
    })
    run.send('<estudio>…</estudio>\n\nhazlo más corto', undefined, undefined, 'hazlo más corto')
    run.steer('<estudio>…</estudio>\n\ny sin música', undefined, 'y sin música')
  })
  assert.deepEqual(recibido, [])
  const dir = join(appdata, 'hermit', 'piezas', arm ? 'agentes-arm64' : 'agentes')
  const suya = readdirSync(dir, { recursive: true, encoding: 'utf8' }).find((f) => f.endsWith('muse') && f !== 'muse')
  assert.ok(suya)
  writeFileSync(join(dir, suya, `muse-bin-1.0-R1${process.platform === 'win32' ? '.exe' : ''}`), '')
  contestar(new Response('exit 0'))
  await arrancado
  assert.deepEqual(recibido, [
    ['send', '<estudio>…</estudio>\n\nhazlo más corto', undefined, undefined, 'hazlo más corto'],
    ['steer', '<estudio>…</estudio>\n\ny sin música', undefined, 'y sin música']
  ])
  rmSync(join(dir, 'muse'), { recursive: true, force: true })
})

test('una descarga que falla acaba el turno con su clave, y Opciones la dice en el idioma de ahora', async (t) => {
  t.after(() => ponerIdioma('es-419'))
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }))
  const eventos: AgentEvent[] = []
  await new Promise<void>((listo) => {
    const opts = { onEvent: (e: AgentEvent) => eventos.push(e), onExit: listo }
    const run = conAgente('muse', opts as unknown as Parameters<typeof conAgente>[1], () => assert.fail('no arranca'))
    run.send('hola')
    assert.equal(bajandoAgente(), 'Se está descargando Muse Code. Espera a que termine.')
  })
  const [aviso, fin] = eventos as [Extract<AgentEvent, { t: 'info' }>, Extract<AgentEvent, { t: 'turn_end' }>]
  assert.deepEqual(aviso, {
    t: 'info',
    text: 'Descargando Muse Code (420 MB). Solo pasa la primera vez.',
    clave: 'agentes.descargando',
    datos: ['Muse Code', '420 MB']
  })
  assert.equal(fin.error, 'No se pudo descargar Muse Code: Meta respondió 503 al pedir su instalador.')
  assert.equal(fin.clave, 'agentes.sinBajar')
  assert.equal(estadoAgente('muse').error, fin.error)
  // También el motivo de dentro.
  ponerIdioma('en')
  assert.equal(
    estadoAgente('muse').error,
    'Muse Code couldn’t be downloaded: Meta responded with 503 when asked for its installer.'
  )
})

test('un error de Hermit sale en el chat con el mismo título en los dos idiomas', () => {
  // Las de `CLAVES_TURNO` las reconoce el chat por su clave; las demás, por sus palabras.
  const suyas = Object.values(CLAVES_TURNO).map((c) => c.replace('agentes.', ''))
  // Estas no acaban un turno: avisan de que el agente lo intenta otra vez.
  const avisos = ['opencodeSinUsoGratis', 'opencodeSaturado', 'piSaturado']
  const decir = (x: unknown) => (typeof x === 'function' ? x(...Array(x.length).fill('x')) : x) as string
  for (const [clave, texto] of Object.entries(es)) {
    if (suyas.includes(clave) || avisos.includes(clave)) continue
    for (const p of PROVEEDORES)
      assert.equal(
        errorLlano(decir(en[clave as keyof typeof en]), false, p).titulo,
        errorLlano(decir(texto), false, p).titulo,
        clave
      )
  }
})
