/**
 * Las copias de un video que suben a la nube (`server/redes/nube.ts`): Instagram y Facebook suben el mismo a la vez, y cada
 * una hace la suya, con el índice al principio. Con el reloj parado, ninguna pisa a la otra, y no queda nada en la carpeta
 * temporal, acabe bien o mal. FFmpeg es el de verdad; la nube es de mentira y nada sale a internet.
 */
import assert from 'node:assert/strict'
import proceso, { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, mock, test, type TestContext } from 'node:test'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-nube-'))
/** La carpeta temporal de estas pruebas: aquí solo hay lo que deja `subir`. */
const temporales = join(raiz, 'temporales')
const video = join(raiz, 'video.mp4')
const DE_AQUI = { APPDATA: raiz, TMPDIR: temporales, TEMP: temporales, TMP: temporales }
const antes = Object.fromEntries(Object.keys(DE_AQUI).map((k) => [k, process.env[k]]))
const deNube = process.env.HERMIT_NUBE
let subir: typeof import('./redes/nube.ts').subir

const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args])

before(async () => {
  mkdirSync(temporales)
  // Sin `faststart`, FFmpeg deja el índice al final: es el video que hay que copiar.
  ffmpeg('-f', 'lavfi', '-i', 'testsrc=s=320x240:d=2:r=30', '-c:v', 'mpeg4', video)
  Object.assign(process.env, DE_AQUI)
  // En Windows la dirección la guardaría un PowerShell, que aquí no se lanza.
  const lanzar = mock.method(proceso, 'execFileSync', () => '')
  syncBuiltinESMExports()
  const { escribir } = await import('./opciones.ts')
  escribir('HERMIT_NUBE', 'https://nube.prueba')
  subir = (await import('./redes/nube.ts')).subir
  lanzar.mock.restore()
  syncBuiltinESMExports()
})
after(() => {
  for (const [k, v] of Object.entries({ ...antes, HERMIT_NUBE: deNube }))
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  rmSync(raiz, { recursive: true, force: true, maxRetries: 5 })
})
beforeEach(() => assert.deepEqual(readdirSync(temporales), []))

/** La nube: guarda lo que llega de cada `ref`. `empezar` corre antes de contestar que una subida empieza. */
function nubeFalsa(t: TestContext, empezar: (ref: string) => unknown = () => {}) {
  const partes: Record<string, Buffer[]> = {}
  const acabadas: string[] = []
  t.mock.method(globalThis, 'fetch', async (entrada: string, init: RequestInit = {}) => {
    const url = new URL(entrada)
    assert.equal(url.host, 'nube.prueba')
    const ref = url.pathname.replace('/videos/', '')
    if (init.method === 'PUT') {
      partes[ref] ??= []
      partes[ref].push(Buffer.from(await (init.body as Blob).arrayBuffer()))
      return Response.json({ parte: partes[ref].length })
    }
    if (url.searchParams.has('subida')) {
      acabadas.push(ref)
      return Response.json({ ok: true })
    }
    await empezar(ref)
    return Response.json({ subida: `s-${ref}` })
  })
  return { llego: (ref: string) => Buffer.concat(partes[ref] ?? []), acabadas }
}

test('con el reloj parado, dos subidas del mismo video a la vez mandan cada una el video entero', async (t) => {
  const entero = join(raiz, 'entero.mp4')
  ffmpeg('-i', video, '-c', 'copy', '-movflags', '+faststart', entero)
  t.mock.method(Date, 'now', () => 1_800_000_000_000)
  // La de Facebook no manda nada hasta que la de Instagram acaba y borra su copia.
  let primera: Promise<void> | undefined
  const nube = nubeFalsa(t, (ref) => (ref === 'facebook' ? primera : undefined))
  primera = subir('instagram', video)
  const fines = await Promise.allSettled([primera, subir('facebook', video)])
  assert.deepEqual(
    fines.map((f) => (f.status === 'rejected' ? String(f.reason) : 'bien')),
    ['bien', 'bien']
  )
  for (const ref of ['instagram', 'facebook'])
    assert.ok(nube.llego(ref).equals(readFileSync(entero)), `${ref} manda el video entero`)
  assert.deepEqual(nube.acabadas, ['instagram', 'facebook'])
  assert.deepEqual(readdirSync(temporales), [])
})

test('un video con el índice al principio sube tal cual, sin copia, y sigue en su sitio', async (t) => {
  const listo = join(raiz, 'listo.mp4')
  ffmpeg('-i', video, '-c', 'copy', '-movflags', '+faststart', listo)
  const nube = nubeFalsa(t, () => assert.deepEqual(readdirSync(temporales), []))
  await subir('instagram', listo)
  assert.ok(existsSync(listo))
  assert.ok(nube.llego('instagram').equals(readFileSync(listo)))
})

test('si la nube rechaza la subida, la copia se borra', async (t) => {
  let copias = 0
  nubeFalsa(t, () => {
    copias = readdirSync(temporales).length
    throw new Error('sin red')
  })
  await assert.rejects(subir('instagram', video), /sin red/)
  assert.equal(copias, 1)
  assert.deepEqual(readdirSync(temporales), [])
})

test('si FFmpeg falla a medias, su copia no se queda y el error es el suyo', async (t) => {
  // Un MOV con un códec que no cabe en un MP4: FFmpeg ya abrió la copia cuando se da cuenta.
  const raro = join(raiz, 'raro.mov')
  ffmpeg('-f', 'lavfi', '-i', 'testsrc=s=64x64:d=0.2:r=10', '-c:v', 'qtrle', raro)
  const nube = nubeFalsa(t)
  await assert.rejects(subir('instagram', raro), (e: Error & { code?: number; stderr?: string }) => {
    assert.match(e.message, /^Command failed: ffmpeg -nostdin -v error -y -i .*hermit-instagram-[\w-]+\.mp4\n/)
    assert.match(e.stderr ?? '', /qtrle/)
    assert.ok(e.code)
    return true
  })
  assert.deepEqual(nube.acabadas, [])
  assert.deepEqual(readdirSync(temporales), [])
})
