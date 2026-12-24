import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs, { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import fsPromesas, { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import { after, before, mock, test } from 'node:test'
import type { Card } from '../shared/types.ts'
import { json, responderError } from './http.ts'
import { recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * El reparto (issues 351 y 476): lo que se editó cuando la carpeta era un solo proyecto pasa una vez a la de cada video.
 * Escribe datos de la persona, así que aquí se mira el orden: primero todas las copias, después todos los JSON seguidos,
 * y si uno falla se quita lo escrito y la próxima petición lo intenta entero. Lo que reparte, en
 * `recortes-servidor.test.ts`. Sin FFmpeg se salta.
 */

const hay = !spawnSync('ffmpeg', ['-version']).error && !spawnSync('ffprobe', ['-version']).error
let raiz = ''
let trabajo = ''
/** Lo copiado y lo escrito en el proyecto, en orden, por su ruta dentro de él. */
let hecho: string[] = []
let dir = ''
/** Se llama antes de escribir cada archivo: los tests hacen fallar uno. */
let alEscribir = (_ruta: string) => {}

const dentro = (ruta: unknown) => {
  const rel = relative(dir, String(ruta)).replaceAll('\\', '/')
  return dir && !rel.startsWith('..') ? rel : undefined
}

before(() => {
  if (!hay) return
  raiz = mkdtempSync(join(tmpdir(), 'hermit-repartir-'))
  trabajo = join(raiz, 'trabajo')
  for (const [nombre, color] of [
    ['uno', 'red'],
    ['dos', 'blue'],
    ['original', 'green']
  ]) {
    const imagen = `color=c=${color}:s=64x64:r=10:d=1`
    const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', imagen, join(raiz, `${nombre}.mp4`)])
    assert.equal(r.status, 0, String(r.stderr))
  }
  const { copyFile } = fsPromesas
  mock.method(fsPromesas, 'copyFile', async (...a: Parameters<typeof copyFile>) => {
    const rel = dentro(a[1])
    if (rel) hecho.push(`copia ${rel}`)
    // Las copias tardan: lo que no las espere escribiría antes.
    await new Promise((listo) => setTimeout(listo, 20))
    return copyFile(...a)
  })
  const { writeFileSync: escribe } = fs
  mock.method(fs, 'writeFileSync', (...a: Parameters<typeof escribe>) => {
    const rel = dentro(a[0])
    if (rel?.endsWith('.tmp')) {
      hecho.push(`escribe ${rel.slice(0, -4)}`)
      alEscribir(rel.slice(0, -4))
    }
    return escribe(...a)
  })
  syncBuiltinESMExports()
})
after(async () => {
  mock.restoreAll()
  syncBuiltinESMExports()
  if (raiz) await rm(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

const audio = (id: string, en: number) => ({ id, src: `audio/${id}.wav`, inicio: 0, fin: 0.5, en, volumen: 1 })
const CONJUNTA = {
  version: 2,
  clips: { '1-uno': { desde: 0.1 }, '2-dos': { desde: 0.2 } },
  orden: ['1-uno', '2-dos'],
  audios: [audio('a', 0.1), audio('b', 1)]
}

/** Una carpeta con dos MP4, editada y exportada cuando era un solo proyecto: el primero es el export de los dos. */
function deAntes(nombre: string) {
  dir = ''
  const d = join(trabajo, nombre)
  const poner = (rel: string, contenido: unknown) => {
    mkdirSync(dirname(join(d, rel)), { recursive: true })
    writeFileSync(join(d, rel), typeof contenido === 'string' ? contenido : JSON.stringify(contenido))
  }
  for (const c of ['out/redes', 'revision']) mkdirSync(join(d, c), { recursive: true })
  const uno = join(d, 'out', 'redes', '1-uno.mp4')
  const dos = join(d, 'out', 'redes', '2-dos.mp4')
  copyFileSync(join(raiz, 'uno.mp4'), uno)
  copyFileSync(join(raiz, 'dos.mp4'), dos)
  copyFileSync(join(raiz, 'original.mp4'), join(d, 'revision', 'maestro-01.mp4'))
  copyFileSync(join(raiz, 'dos.mp4'), join(d, 'revision', 'maestro-02.mp4'))
  for (const id of ['a', 'b']) poner(`audio/${id}.wav`, id)
  poner('recortes.json', CONJUNTA)
  poner('revision/maestro.json', {
    modo: 'post',
    salida: uno,
    exportadoMtime: statSync(uno).mtimeMs,
    fuentes: [
      { nombre: '1-uno', origen: uno, maestro: 'revision/maestro-01.mp4', origenMtime: 5 },
      { nombre: '2-dos', origen: dos, maestro: 'revision/maestro-02.mp4', origenMtime: 6 }
    ]
  })
  dir = d
  hecho = []
  alEscribir = () => {}
  return { d, uno, leer: (rel: string) => JSON.parse(readFileSync(join(d, rel), 'utf8')) }
}

async function abrir() {
  const cards = [{ id: 'estilo', title: 'Estilo', produce: 'video', cwd: trabajo }] as Card[]
  const { api } = recortes(
    raiz,
    () => cards,
    {} as Sessions,
    () => false,
    () => ''
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://local')))) json(res, 404, {})
    } catch (e) {
      responderError(res, e)
    }
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/recortes`
  return {
    estado: async (video: string) => {
      const r = await fetch(`${base}/estado?${new URLSearchParams({ proyecto: dir, video })}`)
      return { status: r.status, datos: await r.json() }
    },
    cerrar: () => new Promise((listo) => servidor.close(listo).closeAllConnections())
  }
}

const COPIAS = [
  'copia editor/1-uno/audio/a.wav',
  'copia editor/1-uno/revision/maestro-01.mp4',
  'copia editor/2-dos/audio/b.wav'
]
const ESCRITOS = [
  'escribe editor/1-uno/revision/maestro.json',
  'escribe editor/1-uno/recortes.json',
  'escribe editor/2-dos/recortes.json'
]

test('primero copia todo y después escribe, una vez aunque se pida a la vez; lo de antes no cambia', {
  skip: !hay
}, async () => {
  const e = await abrir()
  try {
    const { d, uno, leer } = deAntes('una-vez')
    const antes = ['recortes.json', 'revision/maestro.json'].map((f) => readFileSync(join(d, f), 'utf8'))
    const todas = await Promise.all(['1-uno', '2-dos', '1-uno', '2-dos'].map(e.estado))
    assert.deepEqual(
      todas.map((r) => r.status),
      [200, 200, 200, 200]
    )
    assert.deepEqual(hecho, [...COPIAS, ...ESCRITOS])
    assert.deepEqual(
      ['recortes.json', 'revision/maestro.json'].map((f) => readFileSync(join(d, f), 'utf8')),
      antes
    )
    // La copia sin editar del que escribió el export, y la edición de cada uno.
    assert.deepEqual(leer('editor/1-uno/revision/maestro.json'), {
      modo: 'post',
      salida: uno,
      exportadoMtime: statSync(uno).mtimeMs,
      fuentes: [{ nombre: '1-uno', origen: uno, maestro: join('revision', 'maestro-01.mp4'), origenMtime: 5 }]
    })
    assert.deepEqual(
      readFileSync(join(d, 'editor/1-uno/revision/maestro-01.mp4')),
      readFileSync(join(raiz, 'original.mp4'))
    )
    for (const [video, desde, src] of [
      ['1-uno', 0.1, 'audio/a.wav'],
      ['2-dos', 0.2, 'audio/b.wav']
    ] as const) {
      const doc = leer(`editor/${video}/recortes.json`)
      assert.deepEqual(Object.keys(doc.clips), [video])
      assert.equal(doc.clips[video].desde, desde)
      assert.deepEqual(
        doc.audios.map((a: { src: string }) => a.src),
        [src]
      )
    }
    // Ya hecho, no se repite.
    hecho = []
    await e.estado('2-dos')
    assert.deepEqual(hecho, [])
  } finally {
    await e.cerrar()
  }
})

test('si falla a medias quita lo escrito, contesta el error y la próxima petición lo hace entero', {
  skip: !hay
}, async () => {
  const e = await abrir()
  try {
    const { d, leer } = deAntes('a-medias')
    alEscribir = (rel) => {
      if (rel === 'editor/2-dos/recortes.json') throw new Error('No queda disco')
    }
    assert.deepEqual(await e.estado('2-dos'), { status: 500, datos: { error: 'No queda disco' } })
    assert.deepEqual(hecho, [...COPIAS, ...ESCRITOS])
    for (const video of ['1-uno', '2-dos']) assert.equal(existsSync(join(d, 'editor', video, 'recortes.json')), false)
    assert.deepEqual(leer('recortes.json'), CONJUNTA)

    alEscribir = () => {}
    hecho = []
    assert.equal((await e.estado('2-dos')).status, 200)
    assert.deepEqual(hecho, [...COPIAS, ...ESCRITOS])
    assert.equal(leer('editor/1-uno/recortes.json').clips['1-uno'].desde, 0.1)
  } finally {
    await e.cerrar()
  }
})

test('lo que se guarda mientras se copia no se pisa', { skip: !hay }, async () => {
  const e = await abrir()
  try {
    const { d } = deAntes('mientras')
    const suyo = join(d, 'editor', '1-uno', 'recortes.json')
    const { copyFile } = fsPromesas
    // Al hacer la última copia, alguien guarda el primero.
    const espia = mock.method(fsPromesas, 'copyFile', async (...a: Parameters<typeof copyFile>) => {
      await copyFile(...a)
      if (basename(String(a[1])) === 'b.wav') writeFileSync(suyo, '{"version":2,"clips":{}}')
    })
    syncBuiltinESMExports()
    try {
      assert.equal((await e.estado('1-uno')).status, 200)
    } finally {
      espia.mock.restore()
      syncBuiltinESMExports()
    }
    assert.deepEqual(hecho, COPIAS)
    assert.equal(readFileSync(suyo, 'utf8'), '{"version":2,"clips":{}}')
    assert.equal(existsSync(join(d, 'editor', '2-dos', 'recortes.json')), false)
  } finally {
    await e.cerrar()
  }
})
