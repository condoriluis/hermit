import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, truncate, utimes, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { promisify } from 'node:util'
import type { Card } from '../shared/types.ts'
import { miniaturas } from './miniaturas.ts'
import { piezasApi } from './piezas.ts'
import type { Sessions } from './sessions.ts'
import { tamImagen } from './tamano-imagen.ts'

/**
 * Las portadas en pequeño de «Mis videos», «Mis artículos» y «Mis presentaciones» (`&previa`), con el FFmpeg de verdad y
 * por la ruta que las sirve: su tamaño, que nunca se ve una vieja y que, si no se puede hacer, va el original.
 */

const ejecuta = promisify(execFile)
/** Un PNG de `ancho`×`alto` de un solo color. */
const imagen = (file: string, ancho: number, alto: number, color = 'red') =>
  ejecuta('ffmpeg', [
    ...['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', `color=${color}:s=${ancho}x${alto}`],
    ...['-frames:v', '1', file]
  ])

let raiz: string
let base: string
let hechas: string
const servidor = createServer((req, res) => void atender(req, res))
let atender: (req: IncomingMessage, res: ServerResponse) => Promise<unknown>

before(async () => {
  raiz = await mkdtemp(join(tmpdir(), 'hermit-portadas-'))
  hechas = join(raiz, 'miniaturas')
  const { previa } = miniaturas(hechas)
  const cards = [{ id: 'videos', cwd: raiz, produce: 'video' } as Card]
  atender = (req, res) =>
    piezasApi(
      req,
      res,
      new URL(req.url ?? '/', 'http://x'),
      {} as Sessions,
      cards,
      undefined,
      undefined,
      undefined,
      previa
    )
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
})
after(async () => {
  servidor.closeAllConnections()
  await new Promise((listo) => servidor.close(listo))
  await rm(raiz, { recursive: true, force: true })
})

/** Una portada nueva en la carpeta de una pieza. */
async function portada(nombre: string) {
  await mkdir(join(raiz, nombre), { recursive: true })
  return join(raiz, nombre, 'portada.png')
}
async function pedir(file: string, etag?: string) {
  const r = await fetch(`${base}/api/piezas/archivo?ruta=${encodeURIComponent(file)}&previa&t=1`, {
    headers: etag ? { 'if-none-match': etag } : {}
  })
  return {
    estado: r.status,
    tipo: r.headers.get('content-type'),
    etag: r.headers.get('etag') ?? '',
    cuerpo: Buffer.from(await r.arrayBuffer())
  }
}
async function medida(cuerpo: Buffer) {
  const file = join(raiz, 'recibida.webp')
  await writeFile(file, cuerpo)
  const t = tamImagen(file)
  return t && [t.ancho, t.alto]
}

test('la portada sale entera, con su proporción y al menos el doble de alta que la tarjeta más alta', async () => {
  // `--pieza-alto`: lo más alto que se dibuja una tarjeta. Si crece, la miniatura deja de verse nítida a 2×.
  const css = await readFile(join(import.meta.dirname, '..', 'web', 'src', 'Nuevo.css'), 'utf8')
  const tope = Number(/\.videos \{ --pieza-alto: clamp\([^)]*?(\d+)px\)/.exec(css)?.[1])
  assert.ok(768 >= 2 * tope, `la tarjeta llega a ${tope} px`)
  for (const [nombre, ancho, alto, sale] of [
    ['horizontal', 1920, 1080, [1365, 768]],
    ['vertical', 1080, 1920, [432, 768]],
    ['cuadrada', 1000, 1000, [768, 768]]
  ] as const) {
    const file = await portada(nombre)
    await imagen(file, ancho, alto)
    const r = await pedir(file)
    assert.deepEqual([r.estado, r.tipo], [200, 'image/webp'], nombre)
    assert.deepEqual(await medida(r.cuerpo), sale, nombre)
  }
})

test('una portada más pequeña que la miniatura no se agranda', async () => {
  const file = await portada('chica')
  await imagen(file, 322, 182)
  assert.deepEqual(await medida((await pedir(file)).cuerpo), [322, 182])
})

test('una portada cambiada se ve al pedirla otra vez, y volver a la de antes también', async () => {
  const file = await portada('cambia')
  const otra = await portada('otra')
  await imagen(file, 800, 450, 'red')
  await imagen(otra, 800, 450, 'blue')
  const [roja, azul] = await Promise.all([readFile(file), readFile(otra)])
  const fecha = new Date('2026-01-01T00:00:00Z')
  await utimes(file, fecha, fecha)
  const una = await pedir(file)
  assert.equal((await pedir(file, una.etag)).estado, 304, 'sin cambios, el navegador usa la que tiene')
  // Más vieja que la miniatura ya hecha: no basta con comparar fechas.
  await writeFile(file, azul)
  await utimes(file, new Date('2025-01-01T00:00:00Z'), new Date('2025-01-01T00:00:00Z'))
  const dos = await pedir(file, una.etag)
  assert.equal(dos.estado, 200)
  assert.notDeepEqual(dos.cuerpo, una.cuerpo)
  await writeFile(file, roja)
  await utimes(file, fecha, fecha)
  const tres = await pedir(file, dos.etag)
  assert.deepEqual([tres.estado, tres.cuerpo.equals(una.cuerpo)], [200, true])
})

test('una portada que falta da 404 y una rota va tal cual, sin dejar una miniatura a medias', async () => {
  const file = await portada('rota')
  assert.equal((await pedir(file)).estado, 404)
  await imagen(file, 1280, 720)
  await truncate(file, Math.floor((await stat(file)).size / 2))
  const antes = existsSync(hechas) ? await readdir(hechas) : []
  const r = await pedir(file)
  assert.deepEqual([r.estado, r.tipo], [200, 'image/png'])
  assert.ok(r.cuerpo.equals(await readFile(file)))
  assert.deepEqual(
    (await readdir(hechas)).filter((f) => !antes.includes(f) && !f.startsWith('_')),
    []
  )
  // Al arreglarla, su miniatura.
  await imagen(file, 1280, 720)
  assert.equal((await pedir(file)).tipo, 'image/webp')
})

test('la miniatura `entera` de un dibujo no le quita la cabeza y guarda lo transparente', async () => {
  const alto = join(raiz, 'alto.png')
  await ejecuta('ffmpeg', [
    ...['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=red@0.0:s=400x1600,format=rgba'],
    ...['-frames:v', '1', alto]
  ])
  const { miniatura } = miniaturas(hechas)
  const tam = (f: string) => Object.values(tamImagen(f) ?? {})
  assert.deepEqual(tam(await miniatura(alto)), [640, 480])
  const entera = await miniatura(alto, true)
  assert.deepEqual(tam(entera), [192, 768])
  assert.match((await readFile(entera)).toString('latin1'), /VP8X|ALPH/)
})
