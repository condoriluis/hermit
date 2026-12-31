import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { after, test } from 'node:test'
import { capaCambiada, leFaltan, type MaterialCambiado, normalizarTextos } from '../shared/recortes.ts'
import { cambiarMaterial, restaurarCapa } from '../shared/recortes-acciones.ts'
import { copiarMaterial, importarMaterial, limpiarCopias, medirImagen } from './biblioteca-medios.ts'
import { materialQueFalta } from './recortes/declaracion.ts'
import { huellaGuardada } from './recortes/proyecto.ts'
import { guardarCapasDelEstilo, leerDeclaracion } from './recortes.ts'

/*
 * Cambiar una foto o un clip del estilo desde el Editor (issue 662), del lado del servidor: las filas que se pueden
 * cambiar, lo que se guarda, el archivo que entra (medido como se ve, también si un celular lo guardó de lado) y la
 * limpieza. La regla con que se dibuja está en `material-cambiado.test.ts`.
 */

const hayFfmpeg = !spawnSync('ffmpeg', ['-version']).error && !spawnSync('ffprobe', ['-version']).error
const carpetas: string[] = []
after(() => {
  for (const c of carpetas) rmSync(c, { recursive: true, force: true })
})
function temporal(): string {
  const c = mkdtempSync(join(tmpdir(), 'hermit-material-'))
  carpetas.push(c)
  return c
}

const FOTO = 'aaaaaaaa-111111'
const CLIP = 'bbbbbbbb-222222'
const HUECOS = {
  [FOTO]: { tipo: 'foto', ref: 'commons:File:A.jpg', fuente: 'e1-1' },
  [CLIP]: { tipo: 'clip', ref: 'mixkit:1', fuente: 'e2-1' }
}
const DOC = {
  fps: 30,
  duracion: 150,
  huecos: HUECOS,
  clips: [
    { id: 'c1', pieza: 'fondo', f0: 0, f1: 30, hueco: FOTO, html: `<img data-hueco="${FOTO}" src="material/a.jpg">` },
    { id: 'c2', pieza: 'texto', f0: 0, f1: 30, html: '<div>HOLA</div>', editable: true },
    { id: 'c3', pieza: 'logo', f0: 0, f1: 150, html: '<img src="marca/logo.png">' }
  ],
  videos: [
    { id: 'v1', pieza: 'fondo', f0: 30, f1: 90, src: 'material/b.mp4', hueco: CLIP },
    { id: 'v2', pieza: 'fondo', f0: 90, f1: 150, src: 'material/b.mp4', hueco: CLIP }
  ]
}
const SRC = 'tuyo/medio-0123456789abcdef.jpg'
const mia: MaterialCambiado = { src: SRC, tipo: 'foto', nombre: 'yo.jpg', x: 0.5, y: 0.5, zoom: 1 }

function proyecto(edicion?: unknown, doc: unknown = DOC): string {
  const dir = temporal()
  mkdirSync(join(dir, 'src'), { recursive: true })
  mkdirSync(join(dir, 'public', 'tuyo'), { recursive: true })
  writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify(doc))
  if (edicion) writeFileSync(join(dir, 'public', 'edicion.json'), JSON.stringify(edicion))
  return dir
}
const edicionDe = (dir: string) => JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8'))
const filas = (dir: string) => leerDeclaracion(dir)?.textos ?? []

test('un material con hueco se puede cambiar; el logo, el texto y un video de antes siguen como estaban', () => {
  const dir = proyecto()
  assert.deepEqual(
    filas(dir).map((t) => [t.id, t.hueco, t.soloFoto, t.editable]),
    [
      ['c1', FOTO, true, undefined],
      ['c2', undefined, undefined, true],
      ['c3', undefined, undefined, undefined],
      ['v1', CLIP, undefined, undefined],
      ['v2', CLIP, undefined, undefined]
    ]
  )
  const { huecos: _, ...viejo } = DOC
  const deAntes = proyecto({ material: { [FOTO]: mia } }, viejo)
  assert.deepEqual(
    filas(deAntes).map((t) => [t.hueco, t.material]),
    Array.from({ length: 5 }, () => [undefined, undefined])
  )
  assert.equal(guardarCapasDelEstilo(deAntes, filas(deAntes), []), false)
})

test('se guarda en `material`, se relee, y restaurar lo quita y deja lo demás de la edición', () => {
  const dir = proyecto({ sfx: false, capas: {} })
  const antes = huellaGuardada(dir)
  const cambiado = cambiarMaterial({ textos: filas(dir) }, CLIP, { ...mia, zoom: 9 })
  // Las dos tomas del clip cambian juntas, y se marcan.
  assert.deepEqual(
    cambiado.textos?.map((t) => capaCambiada(t)),
    [false, false, false, true, true]
  )
  assert.equal(guardarCapasDelEstilo(dir, cambiado.textos, []), true)
  assert.deepEqual(edicionDe(dir), { sfx: false, material: { [CLIP]: { ...mia, zoom: 3, unico: true } } })
  assert.notEqual(huellaGuardada(dir), antes)
  assert.deepEqual(filas(dir)[3].material, { ...mia, zoom: 3, unico: true })
  // Guardar otra vez lo mismo no escribe nada.
  assert.equal(guardarCapasDelEstilo(dir, filas(dir), []), false)
  const restaurado = restaurarCapa({ textos: filas(dir) }, 'v2')
  assert.equal(guardarCapasDelEstilo(dir, restaurado.textos, []), true)
  assert.deepEqual(edicionDe(dir), { sfx: false })
  // Unas filas que no llegan (otra ventana, una acción del agente) no quitan nada.
  guardarCapasDelEstilo(dir, cambiado.textos, [])
  assert.equal(guardarCapasDelEstilo(dir, [], []), false)
})

test('un clip no entra en el hueco de una foto', () => {
  const p = { textos: filas(proyecto()) }
  const clip = { ...mia, tipo: 'clip' as const, src: 'tuyo/medio-0123456789abcdef.mp4' }
  assert.equal(cambiarMaterial(p, FOTO, clip), p)
  assert.notEqual(cambiarMaterial(p, CLIP, clip), p)
})

test('la foto que el agente cambió después manda: la de la persona se guarda y se dice que no va', () => {
  const dir = proyecto({ material: { 'cccccccc-111111': { ...mia, unico: true } } })
  assert.equal(filas(dir)[0].material, undefined)
  assert.equal(filas(dir)[0].sinSitio, 'yo.jpg')
  assert.equal(filas(dir)[3].sinSitio, undefined)
  const p = cambiarMaterial({ textos: filas(dir) }, CLIP, mia)
  guardarCapasDelEstilo(dir, p.textos, [])
  assert.deepEqual(Object.keys(edicionDe(dir).material), ['cccccccc-111111', CLIP])
})

test('si el agente movió la escena, guardar pasa el cambio a su hueco de ahora', () => {
  const dir = proyecto({ material: { 'aaaaaaaa-999999': { ...mia, unico: true } } })
  assert.equal(filas(dir)[0].material?.nombre, 'yo.jpg')
  const p = cambiarMaterial({ textos: filas(dir) }, FOTO, { ...mia, zoom: 2 })
  guardarCapasDelEstilo(dir, p.textos, [])
  assert.deepEqual(Object.keys(edicionDe(dir).material), [FOTO])
})

test('un archivo que ya no está se dice en su fila, y solo se nombran los que el video usa', () => {
  const dir = proyecto({ material: { [FOTO]: mia, 'cccccccc-777777': { ...mia, nombre: 'otra.jpg' } } })
  assert.equal(filas(dir)[0].falta, true)
  assert.deepEqual(materialQueFalta(dir), ['yo.jpg'])
  writeFileSync(join(dir, 'public', SRC), 'x')
  assert.equal(filas(dir)[0].falta, undefined)
  assert.deepEqual(materialQueFalta(dir), [])
  assert.deepEqual(materialQueFalta(temporal()), [])
})

test('las filas viajan al Editor y vuelven sin perder su hueco, y una propia no lo gana', () => {
  const [f] = filas(proyecto({ material: { [FOTO]: mia } }))
  assert.deepEqual(normalizarTextos([f]), [f])
  const [propia] = normalizarTextos([{ ...f, ref: undefined, id: 'txt-1' }])
  assert.equal(propia.hueco, undefined)
  assert.equal(propia.material, undefined)
})

test('a un clip corto le faltan segundos, contando desde donde empieza', () => {
  const clip: MaterialCambiado = { ...mia, tipo: 'clip', dura: 5, desde: 2 }
  assert.equal(leFaltan(clip, 4), 1)
  assert.equal(leFaltan(clip, 3), 0)
  assert.equal(leFaltan(mia, 99), 0)
})

test('la limpieza borra solo las copias que ya nadie nombra y tienen más de un día', async () => {
  const usada = 'medio-aaaaaaaaaaaaaaaa.jpg'
  const guardada = 'medio-bbbbbbbbbbbbbbbb.mp4'
  const vieja = 'medio-cccccccccccccccc.jpg'
  const nueva = 'medio-dddddddddddddddd.jpg'
  const amedias = '_subiendo-x.mp4'
  const suya = 'mi-foto.jpg'
  const dir = proyecto({
    material: {
      [FOTO]: { ...mia, src: `tuyo/${usada}` },
      'cccccccc-1': { ...mia, tipo: 'clip', src: `tuyo/${guardada}` }
    }
  })
  const tuyo = join(dir, 'public', 'tuyo')
  const hace = new Date(Date.now() - 48 * 3600_000)
  for (const f of [usada, guardada, vieja, nueva, amedias, suya]) {
    writeFileSync(join(tuyo, f), f)
    if (f !== nueva) utimesSync(join(tuyo, f), hace, hace)
  }
  const otro = proyecto()
  writeFileSync(join(otro, 'public', 'tuyo', vieja), 'x')
  utimesSync(join(otro, 'public', 'tuyo', vieja), hace, hace)
  assert.deepEqual((await limpiarCopias(dir)).sort(), [amedias, vieja].sort())
  assert.deepEqual(readdirSync(tuyo).sort(), [usada, guardada, nueva, suya].sort())
  assert.ok(existsSync(join(otro, 'public', 'tuyo', vieja)))
  // Una edición que no se lee no dice qué se usa: no se borra nada.
  writeFileSync(join(dir, 'public', 'edicion.json'), '{roto')
  assert.deepEqual(await limpiarCopias(dir), [])
})

const subida = (b: Buffer) => Object.assign(Readable.from([b]), { headers: {} }) as unknown as IncomingMessage
function hecho(dir: string, nombre: string, args: string[]): string {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args, join(dir, nombre)])
  assert.equal(r.status, 0, String(r.stderr))
  return join(dir, nombre)
}
const TOMA = ['-f', 'lavfi', '-i', 'testsrc=size=192x108:rate=25:duration=1', '-pix_fmt', 'yuv420p']

test('importar: una copia por contenido en public/tuyo, medida ya girada como la guarda un celular', {
  skip: !hayFfmpeg
}, async () => {
  const fuera = temporal()
  const dir = proyecto()
  const plano = hecho(fuera, 'plano.mp4', TOMA)
  // Un celular guarda el clip vertical acostado, con su giro aparte.
  const girado = hecho(fuera, 'girado.mp4', ['-display_rotation', '90', '-i', plano, '-c', 'copy'])
  assert.deepEqual([(await medirImagen(plano))?.ancho, (await medirImagen(plano))?.alto], [192, 108])
  const m = await importarMaterial(subida(readFileSync(girado)), dir, 'Mi playa.MP4')
  assert.ok(m)
  assert.match(m.src, /^tuyo\/medio-[0-9a-f]{16}\.mp4$/)
  assert.deepEqual([m.tipo, m.nombre, m.ancho, m.alto, m.dura], ['clip', 'Mi playa.MP4', 108, 192, 1])
  assert.deepEqual(readFileSync(join(dir, 'public', m.src)), readFileSync(girado))
  // Lo mismo otra vez es la misma copia, y vuelve a contar desde hoy.
  const hace = new Date(Date.now() - 48 * 3600_000)
  utimesSync(join(dir, 'public', m.src), hace, hace)
  assert.deepEqual(await importarMaterial(subida(readFileSync(girado)), dir, 'Mi playa.MP4'), m)
  assert.deepEqual(readdirSync(join(dir, 'public', 'tuyo')), [m.src.slice(5)])
  assert.deepEqual(await limpiarCopias(dir), [])
})

test('importar: una foto de lado (EXIF) se mide como se ve', { skip: !hayFfmpeg }, async () => {
  const dir = proyecto()
  const jpg = readFileSync(hecho(temporal(), 'a.jpg', [...TOMA.slice(0, 4), '-frames:v', '1']))
  // El EXIF mínimo: un solo dato, la orientación 6 (girar 90° a la derecha).
  const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex')
  const deLado = Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)])
  const m = await importarMaterial(subida(deLado), dir, 'foto.jpg')
  assert.deepEqual([m?.tipo, m?.ancho, m?.alto, m?.dura], ['foto', 108, 192, undefined])
})

test('importar: un clip que el navegador no siempre reproduce pasa a H.264, ya derecho', {
  skip: !hayFfmpeg
}, async () => {
  const fuera = temporal()
  const dir = proyecto()
  const raro = hecho(fuera, 'a.mov', ['-f', 'lavfi', '-i', 'testsrc=size=64x36:rate=25:duration=1', '-c:v', 'mpeg4'])
  const girado = hecho(fuera, 'b.mov', ['-display_rotation', '90', '-i', raro, '-c', 'copy'])
  const m = await importarMaterial(subida(readFileSync(girado)), dir, 'b.mov')
  assert.ok(m)
  assert.match(m.src, /\.mp4$/)
  assert.deepEqual([m.ancho, m.alto], [36, 64])
  const queda = await medirImagen(join(dir, 'public', m.src))
  assert.deepEqual([queda?.codec, queda?.ancho, queda?.alto], ['h264', 36, 64])
})

test('importar: lo que no es una foto ni un clip de verdad no entra ni deja restos', { skip: !hayFfmpeg }, async () => {
  const dir = proyecto()
  for (const nombre of ['a.jpg', 'a.mp4', 'a.txt', 'a.mp3', '../../fuera.jpg'])
    assert.equal(await importarMaterial(subida(Buffer.from('no soy eso')), dir, nombre), undefined, nombre)
  assert.deepEqual(readdirSync(join(dir, 'public', 'tuyo')), [])
  const png = hecho(temporal(), 'g.png', ['-f', 'lavfi', '-i', 'color=c=blue:s=48x32', '-frames:v', '1'])
  const m = await copiarMaterial(dir, png, 'De la galería')
  assert.deepEqual([m?.tipo, m?.nombre, m?.ancho, m?.alto], ['foto', 'De la galería', 48, 32])
})
