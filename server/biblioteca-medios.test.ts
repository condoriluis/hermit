import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import type { IncomingMessage } from 'node:http'
import { after, test } from 'node:test'
import {
  catalogoSonidos,
  conNombresDeCopias,
  copiarAlProyecto,
  esCopia,
  importarAudio,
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

test('el catálogo: los 56 sonidos únicos de las skills, sin los 2 sin licencia ni duplicados', async () => {
  const sonidos = await catalogoSonidos(SKILLS)
  const hashes = sonidos.map((s) => sha(readFileSync(s.ruta)))
  // Sin duplicados por contenido ni por id.
  assert.equal(new Set(hashes).size, sonidos.length, 'dos sonidos con el mismo contenido')
  assert.equal(new Set(sonidos.map((s) => s.id)).size, sonidos.length)
  // Los dos sin licencia (y cualquier copia suya) no están.
  const fuera = new Set(SIN_LICENCIA.map((r) => sha(readFileSync(join(SKILLS, r)))))
  assert.equal(fuera.size, 2)
  assert.ok(!hashes.some((h) => fuera.has(h)), 'un sonido sin licencia está en el catálogo')
  // 56 únicos en las carpetas de sonido; fuera los 2 sin licencia, quedan 54.
  assert.equal(sonidos.length + fuera.size, 56)
  assert.equal(sonidos.length, 54)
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
