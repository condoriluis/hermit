/**
 * El tamaño leído de la cabecera (`server/cabecera-mp4.ts`) contra el de ffprobe, con videos pequeños hechos aquí con
 * FFmpeg. La forma decide a qué redes va un video: la cabecera dice lo mismo que ffprobe o no dice nada.
 */
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, mock, test } from 'node:test'
import { promisify } from 'node:util'
import { tamanoDeCabecera, tamanoRapido } from './cabecera-mp4.ts'
import { esVertical } from './etapas.ts'
import { type Tamano, tamanoDelVideo } from './medios.ts'

const execFileP = promisify(execFile)
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const dir = mkdtempSync(join(tmpdir(), 'hermit-cabecera-'))
after(() => rmSync(dir, { recursive: true, force: true }))

const color = (medida: string, mas = '') => ['-f', 'lavfi', '-i', `color=s=${medida}:d=0.3:r=10${mas}`]
const SONIDO = ['-f', 'lavfi', '-i', 'anullsrc=d=0.3']
const H264 = ['-c:v', 'libx264', '-preset', 'ultrafast']

/** Cada clase de archivo: cómo se hace, y si la cabecera basta (si no, tiene que quedar para ffprobe). */
const CLASES: Record<string, { args: string[]; cabecera: boolean; ext?: string }> = {
  vertical: { args: [...color('90x160'), ...H264], cabecera: true },
  horizontal: { args: [...color('160x90'), ...H264], cabecera: true },
  cuadrado: { args: [...color('96x96'), ...H264], cabecera: true },
  'casi cuadrado': { args: [...color('102x100'), ...H264], cabecera: true },
  '1080 con recorte': { args: [...color('1080x1920'), ...H264], cabecera: true },
  'índice al principio': { args: [...color('90x160'), ...H264, '-movflags', '+faststart'], cabecera: true },
  'píxel ancho': { args: [...color('90x160', ',setsar=4/1'), ...H264], cabecera: true },
  'píxel alto': { args: [...color('160x90', ',setsar=1/4'), ...H264], cabecera: true },
  'medidas impares (4:4:4)': { args: [...color('91x161', ',format=yuv444p'), ...H264], cabecera: true },
  '4:2:2': { args: [...color('90x161', ',format=yuv422p'), ...H264], cabecera: true },
  gris: { args: [...color('90x160', ',format=gray'), ...H264], cabecera: true },
  '10 bits': { args: [...color('90x160', ',format=yuv420p10le'), ...H264], cabecera: true },
  'perfil base': { args: [...color('90x160'), ...H264, '-profile:v', 'baseline'], cabecera: true },
  'matrices propias': { args: [...color('90x160'), ...H264, '-x264-params', 'cqm=jvt:8x8dct=1'], cabecera: true },
  entrelazado: { args: [...color('160x100'), ...H264, '-x264-params', 'interlaced=1'], cabecera: true },
  'con sonido': { args: [...color('90x160'), ...SONIDO, ...H264, '-c:a', 'aac'], cabecera: true },
  'sonido primero': {
    args: [...color('90x160'), ...SONIDO, '-map', '1', '-map', '0', ...H264, '-c:a', 'aac'],
    cabecera: true
  },
  'dos videos': {
    args: [...color('90x160'), ...color('160x90'), '-map', '1', '-map', '0', ...H264],
    cabecera: true
  },
  'con portada pegada': {
    args: [
      ...color('90x160'),
      ...color('160x90'),
      '-map',
      '0',
      '-map',
      '1',
      ...H264,
      '-c:v:1',
      'mjpeg',
      '-frames:v:1',
      '1',
      '-pix_fmt:v:1',
      'yuvj420p',
      '-disposition:v:1',
      'attached_pic'
    ],
    cabecera: true
  },
  'en fragmentos': {
    args: [...color('90x160'), ...H264, '-movflags', '+frag_keyframe+empty_moov'],
    cabecera: false
  },
  'ficha avc3': { args: [...color('90x160'), ...H264, '-tag:v', 'avc3'], cabecera: false },
  mpeg4: { args: [...color('160x90'), '-c:v', 'mpeg4'], cabecera: false },
  'solo sonido': { args: [...SONIDO, '-c:a', 'aac'], cabecera: false },
  'un matroska con otro nombre': { args: [...color('90x160'), ...H264, '-f', 'matroska'], cabecera: false }
}

/** `w`×`h` de ffprobe, o nada si no pudo. */
const deFfprobe = async (ruta: string): Promise<Tamano | undefined> => {
  const t = await tamanoDelVideo(ruta).catch(() => undefined)
  return t?.w && t.h ? t : undefined
}
const dice = (t: Tamano | undefined) => (t ? `${t.w}x${t.h}` : '—')
const rutaDe = (clase: string) => join(dir, `${clase.replace(/\W+/g, '-')}.mp4`)

before(async () => {
  if (!hayFfmpeg) return
  const faltan = Object.entries(CLASES)
  const hacer = async () => {
    for (let c = faltan.pop(); c; c = faltan.pop())
      await execFileP('ffmpeg', ['-v', 'error', ...c[1].args, '-y', rutaDe(c[0])])
  }
  await Promise.all([hacer(), hacer(), hacer(), hacer()])
})

for (const [clase, { cabecera }] of Object.entries(CLASES))
  test(`${clase}: ${cabecera ? 'lo mismo que ffprobe' : 'se le deja a ffprobe'}`, { skip: !hayFfmpeg }, async (t) => {
    const suyo = await deFfprobe(rutaDe(clase))
    const nuestro = await tamanoDeCabecera(rutaDe(clase))
    t.diagnostic(`| ${clase} | ${dice(nuestro)} | ${dice(suyo)} |`)
    if (cabecera) assert.ok(suyo)
    assert.deepEqual(nuestro, cabecera ? suyo : undefined)
    assert.deepEqual(
      await tamanoRapido(rutaDe(clase)).catch(() => undefined),
      await tamanoDelVideo(rutaDe(clase)).catch(() => undefined)
    )
  })

/** El archivo con otros bytes, hecho a partir de uno bueno. */
function cambiado(clase: string, nombre: string, cambio: (b: Buffer) => Buffer | undefined) {
  const b = readFileSync(rutaDe(clase))
  const ruta = join(dir, `${nombre}.mp4`)
  writeFileSync(ruta, cambio(b) ?? b)
  return ruta
}
/** Dónde empieza una caja: su largo, y detrás su tipo (el `ftyp` del principio también nombra `avc1`). */
const caja = (b: Buffer, tipo: string) => b.indexOf(tipo, 32, 'latin1') - 4

/** Los giros, como los guarda un celular: los cuatro números de la matriz del `tkhd` (`a`, `b`, `c` y `d`). */
const GIROS = { 90: [0, 1, -1, 0], 180: [-1, 0, 0, -1], 270: [0, -1, 1, 0] }
for (const [giro, [a, b, c, d]] of Object.entries(GIROS))
  test(`girado ${giro}° por la matriz: lo mismo que ffprobe`, { skip: !hayFfmpeg }, async (t) => {
    const ruta = cambiado('horizontal', `giro-${giro}`, (mp4) => {
      const matriz = caja(mp4, 'tkhd') + 8 + 40
      for (const [i, n] of [a, b, 0, c, d].entries()) mp4.writeInt32BE(n * 0x10000, matriz + i * 4)
    })
    const { stdout } = await execFileP('ffprobe', ['-v', 'error', '-show_streams', ruta])
    assert.match(stdout, /rotation=-?(90|180)/, 'el archivo no quedó girado')
    const nuestro = await tamanoDeCabecera(ruta)
    t.diagnostic(`| girado ${giro}° | ${dice(nuestro)} | ${dice(await deFfprobe(ruta))} |`)
    assert.deepEqual(nuestro, { w: 160, h: 90 })
    assert.deepEqual(nuestro, await deFfprobe(ruta))
  })

test('un `mdat` con el largo en 64 bits se lee igual', { skip: !hayFfmpeg }, async (t) => {
  // FFmpeg deja un `free` de 8 bytes justo antes, para esto.
  const ruta = cambiado('vertical', 'largo-64', (b) => {
    const p = caja(b, 'mdat')
    assert.equal(caja(b, 'free'), p - 8)
    const largo = b.readUInt32BE(p)
    b.writeUInt32BE(1, p - 8)
    b.write('mdat', p - 4, 'latin1')
    b.writeBigUInt64BE(BigInt(largo + 8), p)
  })
  const nuestro = await tamanoDeCabecera(ruta)
  t.diagnostic(`| \`mdat\` de 64 bits | ${dice(nuestro)} | ${dice(await deFfprobe(ruta))} |`)
  assert.deepEqual(nuestro, { w: 90, h: 160 })
  assert.deepEqual(nuestro, await deFfprobe(ruta))
  assert.equal(esVertical(ruta, 1), true)
})

/** Los dañados: la cabecera no contesta, y vale lo que diga ffprobe. */
const DANADOS: Record<string, (b: Buffer) => Buffer | undefined> = {
  vacío: () => Buffer.alloc(0),
  'siete bytes': (b) => b.subarray(0, 7),
  'cortado a la mitad': (b) => b.subarray(0, b.length >> 1),
  'cortado en el índice': (b) => b.subarray(0, b.length - 100),
  'solo ceros': (b) => b.fill(0),
  'ficha con otro ancho': (b) => void b.writeUInt16BE(400, caja(b, 'avc1') + 8 + 24),
  'dos fichas': (b) => void b.writeUInt32BE(2, caja(b, 'stsd') + 12),
  '`moov` que dice medir 3 GiB': (b) => void b.writeUInt32BE(3 * 2 ** 30, caja(b, 'moov')),
  '`trak` que dice medir 3 GiB': (b) => void b.writeUInt32BE(3 * 2 ** 30, caja(b, 'trak')),
  '`avcC` que dice medir 3 GiB': (b) => void b.writeUInt32BE(3 * 2 ** 30, caja(b, 'avcC')),
  '`stsz` con filas de más': (b) => void b.writeUInt32BE(0xffffffff, caja(b, 'stsz') + 16),
  'índice que no cuadra': (b) => void b.writeUInt32BE(7, caja(b, 'stsc') + 16),
  'datos en otro archivo': (b) => void b.writeUInt32BE(0, caja(b, 'url ') + 8),
  '`moov` en 64 bits imposibles': (b) => {
    const p = caja(b, 'moov')
    b.writeUInt32BE(1, p)
    b.writeBigUInt64BE(2n ** 63n, p + 8)
  }
}
for (const [nombre, danar] of Object.entries(DANADOS))
  test(`dañado (${nombre}): se le deja a ffprobe`, { skip: !hayFfmpeg }, async (t) => {
    const ruta = cambiado('vertical', `danado-${nombre.replace(/\W+/g, '-')}`, danar)
    const nuestro = await tamanoDeCabecera(ruta)
    t.diagnostic(`| dañado: ${nombre} | ${dice(nuestro)} | ${dice(await deFfprobe(ruta))} |`)
    assert.equal(nuestro, undefined)
    const como = (f: (r: string) => Promise<Tamano>) => f(ruta).catch(() => 'falla')
    assert.deepEqual(await como(tamanoRapido), await como(tamanoDelVideo))
  })

test('un archivo que no está: ni la cabecera ni ffprobe', async () => {
  assert.equal(await tamanoDeCabecera(join(dir, 'no-esta.mp4')), undefined)
  await assert.rejects(tamanoRapido(join(dir, 'no-esta.mp4')))
})

test('cajas que mienten en un archivo enorme no hacen leer ni reservar mucho', { skip: !hayFfmpeg }, async () => {
  const GIB = 2 ** 30
  // 6 GiB de mentira (un hueco: no ocupan disco). En uno el `moov` dice medirlos; en el otro hay cajas de 8 bytes sin fin.
  const enorme = join(dir, 'enorme.mp4')
  const b = readFileSync(rutaDe('vertical'))
  const p = caja(b, 'moov')
  b.writeUInt32BE(3 * GIB, p)
  writeFileSync(enorme, b)
  truncateSync(enorme, 6 * GIB)
  const migajas = join(dir, 'migajas.mp4')
  const una = Buffer.from([0, 0, 0, 8, ...Buffer.from('free')])
  writeFileSync(migajas, Buffer.concat([b.subarray(0, 32), Buffer.alloc(2 ** 20, una)]))

  const prueba = await open(enorme, 'r')
  const leer = mock.method(Object.getPrototypeOf(prueba), 'read')
  const reservar = mock.method(Buffer, 'alloc')
  try {
    for (const ruta of [enorme, migajas]) {
      assert.equal(await tamanoDeCabecera(ruta), undefined)
      esVertical(ruta, 1)
    }
    const leidos = leer.mock.calls.reduce((n: number, c: { arguments: unknown[] }) => n + Number(c.arguments[2]), 0)
    assert.ok(leer.mock.callCount() > 0)
    assert.ok(leidos <= 512 * 1024, `leyó ${leidos} bytes`)
    const mayor = Math.max(...reservar.mock.calls.map((c) => Number(c.arguments[0])))
    assert.ok(mayor <= 64 * 1024, `reservó ${mayor} bytes`)
  } finally {
    leer.mock.restore()
    reservar.mock.restore()
    await prueba.close()
  }
})
