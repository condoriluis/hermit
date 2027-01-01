import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import fsp from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { IncomingMessage } from 'node:http'
import { after, test } from 'node:test'
import {
  catalogoSonidos,
  conNombresDeCopias,
  copiarAlProyecto,
  copiarImagenAlProyecto,
  esCopia,
  importarAudio,
  importarMedio,
  limpiarCopias,
  SIN_LICENCIA
} from './biblioteca-medios.ts'
import { SKILLS } from './skills.ts'

/*
 * El panel Medios del Editor: el catálogo de sonidos de las skills, la copia de la música y los sonidos a `audio/` del
 * proyecto (una por contenido, solo lo que se usa) y la limpieza de las copias que ya nadie usa, al abrir el proyecto.
 */

const carpetas: string[] = []
after(() => {
  for (const c of carpetas) rmSync(c, { recursive: true, force: true })
})
function temporal(): string {
  const c = mkdtempSync(join(tmpdir(), 'hermit-medios-'))
  carpetas.push(c)
  return c
}

/** Un WAV PCM de `segundos` de silencio, mono a 8 kHz, con un byte de marca para que cada uno sea distinto. */
function wav(segundos: number, marca = 0): Buffer {
  const datos = Buffer.alloc(Math.round(segundos * 8000) * 2)
  if (datos.length) datos[0] = marca
  const cab = Buffer.alloc(44)
  cab.write('RIFF', 0, 'ascii')
  cab.writeUInt32LE(36 + datos.length, 4)
  cab.write('WAVE', 8, 'ascii')
  cab.write('fmt ', 12, 'ascii')
  cab.writeUInt32LE(16, 16)
  cab.writeUInt16LE(1, 20)
  cab.writeUInt16LE(1, 22)
  cab.writeUInt32LE(8000, 24)
  cab.writeUInt32LE(16000, 28)
  cab.writeUInt16LE(2, 32)
  cab.writeUInt16LE(16, 34)
  cab.write('data', 36, 'ascii')
  cab.writeUInt32LE(datos.length, 40)
  return Buffer.concat([cab, datos])
}

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')

test('el catálogo: los 108 sonidos únicos de las skills, sin los 2 sin licencia ni duplicados', async () => {
  const sonidos = await catalogoSonidos(SKILLS)
  const hashes = sonidos.map((s) => sha(readFileSync(s.ruta)))
  // Sin duplicados por contenido ni por id.
  assert.equal(new Set(hashes).size, sonidos.length, 'dos sonidos con el mismo contenido')
  assert.equal(new Set(sonidos.map((s) => s.id)).size, sonidos.length)
  // Los dos sin licencia (y cualquier copia suya) no están.
  const fuera = new Set(SIN_LICENCIA.map((r) => sha(readFileSync(join(SKILLS, r)))))
  assert.equal(fuera.size, 2)
  assert.ok(!hashes.some((h) => fuera.has(h)), 'un sonido sin licencia está en el catálogo')
  // 108 únicos en las carpetas de sonido; fuera los 2 sin licencia, quedan 106.
  assert.equal(sonidos.length + fuera.size, 108)
  assert.equal(sonidos.length, 106)
  // Cada uno tiene nombre, grupo y duración, y vive en una carpeta de sonidos de las skills.
  for (const s of sonidos) {
    assert.ok(s.nombre && s.grupo, `${s.ruta} sin nombre o grupo`)
    assert.ok(s.segundos > 0, `${s.ruta} sin duración`)
    assert.match(s.ruta.replaceAll('\\', '/'), /\/(sfx|sonidos|banco)\//)
  }
  assert.equal(new Set(sonidos.map((s) => s.nombre)).size, sonidos.length, 'dos sonidos con el mismo nombre')
  // Cada uno cae en un grupo con nombre: ninguno queda en «Otros».
  assert.deepEqual(
    sonidos.filter((s) => s.grupo === 'Otros').map((s) => s.ruta),
    [],
    'sonidos sin grupo'
  )
  assert.ok(sonidos.some((s) => s.ruta.replaceAll('\\', '/').endsWith('video-base/assets/sfx/golpe.wav')))
})

test('el catálogo se arma de los archivos: una carpeta nueva de skills se lee igual', async () => {
  const raiz = temporal()
  mkdirSync(join(raiz, 'a', 'sfx'), { recursive: true })
  mkdirSync(join(raiz, 'b', 'plantilla', 'sonidos'), { recursive: true })
  mkdirSync(join(raiz, 'b', 'public'), { recursive: true })
  writeFileSync(join(raiz, 'a', 'sfx', 'impact_1.wav'), wav(0.5, 1))
  writeFileSync(join(raiz, 'b', 'plantilla', 'sonidos', 'impact_9.wav'), wav(0.5, 1)) // copia byte a byte
  writeFileSync(join(raiz, 'b', 'plantilla', 'sonidos', 'whoosh.wav'), wav(1, 2))
  writeFileSync(join(raiz, 'b', 'public', 'voz.wav'), wav(2, 3)) // fuera de una carpeta de sonidos
  const sonidos = await catalogoSonidos(raiz)
  assert.deepEqual(
    sonidos.map((s) => [s.grupo, s.nombre, s.segundos]),
    [
      ['Golpes e impactos', 'Impacto', 0.5],
      ['Transiciones', 'Barrido', 1]
    ]
  )
  assert.ok(sonidos[0].ruta.endsWith(join('a', 'sfx', 'impact_1.wav')), 'de dos copias queda la de ruta más corta')
})

test('añadir lo mismo dos veces deja una sola copia, con el nombre de su contenido', async () => {
  const proyecto = temporal()
  const biblio = temporal()
  writeFileSync(join(biblio, 'tema.wav'), wav(1.5, 7))
  writeFileSync(join(biblio, 'tema-copia.wav'), wav(1.5, 7))
  const a = await copiarAlProyecto(proyecto, join(biblio, 'tema.wav'), 'Tema')
  const b = await copiarAlProyecto(proyecto, join(biblio, 'tema.wav'), 'Tema')
  // El mismo contenido desde otro archivo (otra pestaña, otra carpeta) reusa la copia.
  const c = await copiarAlProyecto(proyecto, join(biblio, 'tema-copia.wav'), 'Tema copia')
  assert.equal(a.src, b.src)
  assert.equal(a.src, c.src)
  assert.match(a.src, /^audio\/medio-[0-9a-f]{16}\.wav$/)
  assert.equal(a.duracion, 1.5)
  assert.deepEqual(readdirSync(join(proyecto, 'audio')), [a.src.slice('audio/'.length)])
  // Solo se copió lo que se usó: la biblioteca tenía dos archivos y el proyecto tiene uno.
  assert.equal(readdirSync(biblio).length, 2)
})

test('con el reloj parado, añadir la misma imagen dos veces a la vez deja una copia entera y ningún temporal', async (t) => {
  const proyecto = temporal()
  const galeria = temporal()
  writeFileSync(join(galeria, 'gato.png'), 'un gato')
  t.mock.method(Date, 'now', () => 1_800_000_000_000)
  // Las dos copias ya están escritas cuando la primera toma su nombre; la segunda va detrás.
  const { rename } = fsp
  let listas = () => {}
  let cuantas = 0
  let turno: Promise<unknown> = new Promise<void>((ok) => {
    listas = ok
  })
  t.after(() => syncBuiltinESMExports())
  const espia = t.mock.method(fsp, 'rename', (de: string, a: string) => {
    if (++cuantas === 2) listas()
    const mia = turno.then(() => rename(de, a))
    turno = mia.catch(() => {})
    return mia
  })
  syncBuiltinESMExports()
  const copiar = () => copiarImagenAlProyecto(proyecto, join(galeria, 'gato.png'), 'Gato')
  const fines = await Promise.allSettled([copiar(), copiar()])
  espia.mock.restore()
  assert.equal(cuantas, 2)
  assert.deepEqual(
    fines.map((f) => (f.status === 'rejected' ? String(f.reason) : 'bien')),
    ['bien', 'bien']
  )
  const copias = readdirSync(join(proyecto, 'imagenes'))
  assert.equal(copias.length, 1)
  assert.match(copias[0], /^medio-[0-9a-f]{16}\.png$/)
  assert.equal(readFileSync(join(proyecto, 'imagenes', copias[0]), 'utf8'), 'un gato')
})

test('al abrir, una copia que nadie usa se borra; clips, archivos del agente e importados no', async () => {
  const proyecto = temporal()
  const biblio = temporal()
  writeFileSync(join(biblio, 'usada.wav'), wav(1, 1))
  writeFileSync(join(biblio, 'huerfana.wav'), wav(1, 2))
  writeFileSync(join(biblio, 'absoluta.wav'), wav(1, 3))
  const usada = await copiarAlProyecto(proyecto, join(biblio, 'usada.wav'), 'Usada')
  const huerfana = await copiarAlProyecto(proyecto, join(biblio, 'huerfana.wav'), 'Huérfana')
  const absoluta = await copiarAlProyecto(proyecto, join(biblio, 'absoluta.wav'), 'Absoluta')
  // Lo que no es del panel: un clip, la música que puso el agente y un audio importado, ninguno en `recortes.json`.
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  mkdirSync(join(proyecto, 'musica'), { recursive: true })
  writeFileSync(join(proyecto, 'clips', 'esc-01.mp4'), 'clip')
  writeFileSync(join(proyecto, 'musica', 'fondo.wav'), wav(1, 4))
  writeFileSync(join(proyecto, 'audio', 'mi-grabacion.wav'), wav(1, 5))
  writeFileSync(join(proyecto, 'audio', 'medio-final.wav'), wav(1, 6)) // parecido, pero no es una copia
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({
      version: 2,
      audios: [
        { id: 'a1', nombre: 'Usada', src: usada.src, inicio: 0, fin: 1, en: 0 },
        { id: 'a2', src: join(proyecto, absoluta.src), inicio: 0, fin: 1, en: 0 }
      ]
    })
  )
  // La pestaña Proyecto muestra cada copia usada con el nombre de su audio, y no las que nadie usa.
  const lista = [usada, huerfana, absoluta, { nombre: 'mi-grabacion', src: 'audio/mi-grabacion.wav', duracion: 1 }]
  assert.deepEqual(
    conNombresDeCopias(proyecto, lista).map((a) => a.nombre),
    ['Usada', 'Absoluta', 'mi-grabacion']
  )
  const borradas = await limpiarCopias(proyecto)
  assert.deepEqual(borradas, [huerfana.src.slice('audio/'.length)])
  assert.ok(!existsSync(join(proyecto, huerfana.src)))
  for (const f of [
    usada.src,
    absoluta.src,
    'clips/esc-01.mp4',
    'musica/fondo.wav',
    'audio/mi-grabacion.wav',
    'audio/medio-final.wav'
  ])
    assert.ok(existsSync(join(proyecto, f)), `${f} se borró`)
  // Otra vez no borra nada más.
  assert.deepEqual(await limpiarCopias(proyecto), [])
})

test('un recortes.json que no se lee no borra nada', async () => {
  const proyecto = temporal()
  const biblio = temporal()
  writeFileSync(join(biblio, 'x.wav'), wav(1, 9))
  const x = await copiarAlProyecto(proyecto, join(biblio, 'x.wav'), 'X')
  writeFileSync(join(proyecto, 'recortes.json'), '{ roto')
  assert.deepEqual(await limpiarCopias(proyecto), [])
  assert.ok(existsSync(join(proyecto, x.src)))
})

test('un importado con nombre de copia se renombra: la limpieza nunca lo toca', async () => {
  const proyecto = temporal()
  const cuerpo = wav(0.5, 1)
  const req = Object.assign(Readable.from([cuerpo]), {
    headers: { 'content-length': String(cuerpo.length) }
  }) as unknown as IncomingMessage
  const r = await importarAudio(req, proyecto, 'medio-0123456789abcdef.wav')
  // Sin FFmpeg la comprobación de audio no pasa y no queda nada: solo se mira el nombre si se guardó.
  if (!r) return
  assert.ok(!esCopia(r.src.slice('audio/'.length)), r.src)
  assert.deepEqual(await limpiarCopias(proyecto), [])
})

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error

/** El cuerpo crudo de un POST, como lo manda el panel Medios: los bytes del archivo y su largo. */
const subida = (cuerpo: Buffer, largo = cuerpo.length) =>
  Object.assign(Readable.from([cuerpo]), { headers: { 'content-length': String(largo) } }) as unknown as IncomingMessage

/** Un archivo de prueba hecho aquí con FFmpeg y lavfi (nada se descarga): `args` son los de su salida. */
function hecho(carpeta: string, nombre: string, entrada: string, args: string[]): Buffer {
  const ruta = join(carpeta, nombre)
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', entrada, ...args, ruta])
  assert.equal(r.status, 0, String(r.stderr))
  return readFileSync(ruta)
}

test('importar un video y una foto: cada uno a su carpeta, el video con su tamaño y sus cuadros por segundo', {
  skip: !hayFfmpeg
}, async () => {
  const proyecto = temporal()
  const fuera = temporal()
  const mp4 = hecho(fuera, 'toma.mp4', 'testsrc=size=64x96:rate=25:duration=1', ['-pix_fmt', 'yuv420p'])
  const png = hecho(fuera, 'foto.png', 'color=c=blue:s=48x32', ['-frames:v', '1'])

  const v = await importarMedio(subida(mp4), proyecto, 'Mi toma.mp4')
  assert.ok(v)
  assert.equal(v.medio, 'video')
  assert.equal(v.src, 'videos/Mi-toma.mp4')
  assert.equal(v.nombre, 'Mi-toma')
  assert.deepEqual([v.ancho, v.alto, v.fps], [64, 96, 25])
  assert.ok(Math.abs(v.duracion - 1) < 0.05, String(v.duracion))
  assert.deepEqual(readFileSync(join(proyecto, v.src)), mp4)

  const f = await importarMedio(subida(png), proyecto, 'foto.png')
  assert.ok(f)
  assert.equal(f.medio, 'imagen')
  assert.equal(f.src, 'imagenes/foto.png')
  assert.equal(f.fps, undefined)
  // El mismo nombre otra vez no pisa al primero.
  const g = await importarMedio(subida(png), proyecto, 'foto.png')
  assert.equal(g?.src, 'imagenes/foto-2.png')

  // Un audio sigue yendo a `audio/`, como antes.
  const a = await importarMedio(subida(wav(0.5, 3)), proyecto, 'voz.wav')
  assert.equal(a?.medio, 'audio')
  assert.equal(a?.src, 'audio/voz.wav')
})

test('importar: lo que no es video, foto ni audio no entra, y nada cae fuera del proyecto', {
  skip: !hayFfmpeg
}, async () => {
  const raiz = temporal()
  const proyecto = join(raiz, 'proyecto')
  mkdirSync(proyecto)
  const fuera = temporal()
  const png = hecho(fuera, 'foto.png', 'color=c=red:s=16x16', ['-frames:v', '1'])
  // Una extensión que no se importa, y un texto que se hace pasar por video o por foto.
  assert.equal(await importarMedio(subida(png), proyecto, 'foto.gif'), undefined)
  assert.equal(await importarMedio(subida(Buffer.from('no es un video')), proyecto, 'x.mp4'), undefined)
  assert.equal(await importarMedio(subida(Buffer.from('no es una foto')), proyecto, 'x.png'), undefined)
  // Más de 100 MB, aunque lo diga solo la cabecera.
  assert.equal(await importarMedio(subida(png, 100_000_001), proyecto, 'grande.png'), undefined)
  assert.deepEqual(
    readdirSync(proyecto).flatMap((d) => readdirSync(join(proyecto, d))),
    []
  )
  // Un nombre que sube de carpeta se queda con su nombre, dentro de `imagenes/`.
  const r = await importarMedio(subida(png), proyecto, '../../fuera.png')
  assert.equal(r?.src, 'imagenes/fuera.png')
  assert.deepEqual(readdirSync(raiz), ['proyecto'])
  // Uno con el nombre de una copia del panel se renombra: la limpieza nunca lo toca.
  const c = await importarMedio(subida(png), proyecto, 'medio-0123456789abcdef.png')
  assert.ok(c && !c.src.includes('/medio-'), String(c?.src))
})

test('una foto de «Mis imágenes» se copia por contenido a imagenes/, y la limpieza guarda la que usa una fuente', async () => {
  const proyecto = temporal()
  const galeria = temporal()
  writeFileSync(join(galeria, 'gato.png'), Buffer.from('png del gato'))
  writeFileSync(join(galeria, 'gato-otra.png'), Buffer.from('png del gato'))
  writeFileSync(join(galeria, 'perro.jpg'), Buffer.from('jpg del perro'))
  const a = await copiarImagenAlProyecto(proyecto, join(galeria, 'gato.png'), 'Gato')
  const b = await copiarImagenAlProyecto(proyecto, join(galeria, 'gato-otra.png'), 'Gato otra vez')
  const p = await copiarImagenAlProyecto(proyecto, join(galeria, 'perro.jpg'), 'Perro')
  assert.equal(a.src, b.src)
  assert.match(a.src, /^imagenes\/medio-[0-9a-f]{16}\.png$/)
  assert.equal(a.src, `imagenes/medio-${sha(Buffer.from('png del gato')).slice(0, 16)}.png`)
  assert.equal(a.nombre, 'Gato')
  assert.match(p.src, /^imagenes\/medio-[0-9a-f]{16}\.jpg$/)
  // Lo que importó el usuario a `imagenes/` no es una copia del panel.
  writeFileSync(join(proyecto, 'imagenes', 'mia.png'), 'mía')
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({ version: 2, clips: {}, fuentes: [{ id: 'imagen-1', ruta: a.src, tipo: 'imagen' }] })
  )
  // Al abrir: la del gato la usa una fuente y se queda; la del perro no la usa nadie y se borra.
  assert.deepEqual(await limpiarCopias(proyecto), [p.src.slice('imagenes/'.length)])
  assert.ok(existsSync(join(proyecto, a.src)))
  assert.ok(existsSync(join(proyecto, 'imagenes', 'mia.png')))
  assert.ok(!existsSync(join(proyecto, p.src)))
  // Una que no es foto no se copia.
  writeFileSync(join(galeria, 'texto.txt'), 'hola')
  await assert.rejects(copiarImagenAlProyecto(proyecto, join(galeria, 'texto.txt'), 'Texto'))
})

test('la copia que solo usa una imagen encima sigue tras abrir el proyecto dos veces; sin ella, se limpia', async () => {
  const proyecto = temporal()
  const galeria = temporal()
  writeFileSync(join(galeria, 'logo.png'), Buffer.from('png del logo'))
  const logo = await copiarImagenAlProyecto(proyecto, join(galeria, 'logo.png'), 'Logo')
  const guardar = (imagenes: object[]) =>
    writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, fuentes: [], imagenes }))
  guardar([{ id: 'img-1', src: logo.src, desde: 0, hasta: 2, x: 0.5, y: 0.5, ancho: 0.5 }])
  for (const vez of ['la primera', 'la segunda']) {
    assert.deepEqual(await limpiarCopias(proyecto), [], vez)
    assert.ok(existsSync(join(proyecto, logo.src)), vez)
  }
  guardar([])
  assert.deepEqual(await limpiarCopias(proyecto), [logo.src.slice('imagenes/'.length)])
  assert.ok(!existsSync(join(proyecto, logo.src)))
})
