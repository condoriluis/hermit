import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs, { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { Sessions } from './sessions.ts'

/** Buscar un hilo por su historial (`Sessions.buscaEnHistorial`) y medir los datos sin tocarlos (`medir-datos`). */

const REPO = join(import.meta.dirname, '..')

function temporal(t: TestContext, nombre: string): string {
  const dir = mkdtempSync(join(tmpdir(), `hermit-${nombre}-`))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

/** Un `Sessions` con un hilo por historial, en ese orden. `null`: un hilo sin archivo de historial. */
function conHistoriales(t: TestContext, historiales: (string | null)[]) {
  const dir = temporal(t, 'buscar')
  const nada = () => {}
  const sessions = new Sessions(dir, nada, nada, nada, nada)
  t.after(() => sessions.closeAll())
  const ids = historiales.map((texto) => {
    const { id } = sessions.create({ cardId: 'prueba', title: 'Prueba', model: 'codex:prueba', cwd: dir })
    if (texto !== null) writeFileSync(join(dir, `${id}.jsonl`), texto)
    return id
  })
  return { sessions, ids }
}

const evento = (texto: string) => `${JSON.stringify({ t: 'text', id: 'x', delta: texto })}\n`

test('encuentra una ruta de Windows, que en el historial va con las barras escapadas', (t) => {
  const ruta = 'C:\\trabajo\\frutinovela\\episodio-1'
  const { sessions, ids } = conHistoriales(t, [evento('otra cosa'), evento(`Escribe ${ruta}\\guion.md`)])
  assert.equal(sessions.buscaEnHistorial(ruta), undefined)
  assert.equal(
    sessions.buscaEnHistorial(ruta, ruta.replaceAll('\\', '\\\\'), 'C:/trabajo/frutinovela/episodio-1'),
    ids[1]
  )
})

test('encuentra nombres con acentos, eñes y emojis', (t) => {
  const { sessions, ids } = conHistoriales(t, [
    evento('la cancion del nino'),
    evento('/trabajo/la canción del niño 🍓/guion.md')
  ])
  assert.equal(sessions.buscaEnHistorial('la canción del niño'), ids[1])
  assert.equal(sessions.buscaEnHistorial('niño 🍓'), ids[1])
})

test('gana el primer hilo que la menciona, con cualquiera de las agujas', (t) => {
  const { sessions, ids } = conHistoriales(t, [null, '', evento('uno'), evento('dos'), evento('uno y dos')])
  assert.equal(sessions.buscaEnHistorial('dos', 'uno'), ids[2])
  assert.equal(sessions.buscaEnHistorial('dos'), ids[3])
  assert.equal(sessions.buscaEnHistorial('uno y dos'), ids[4])
})

test('sin ninguna mención, o sin historial que leer, no devuelve nada', (t) => {
  const { sessions } = conHistoriales(t, [null, '', evento('uno')])
  assert.equal(sessions.buscaEnHistorial('no está'), undefined)
  assert.equal(sessions.buscaEnHistorial(), undefined)
})

test('busca sin convertir en texto cada historial entero: con 400 MB detenía el servidor', (t) => {
  const historial = evento('relleno con acentos: canción').repeat(5_000)
  const { sessions, ids } = conHistoriales(t, [historial, historial + evento('la aguja')])
  // Las dos formas de acabar con el historial entero en una cadena: leerlo ya como texto, o leer bytes y convertirlos.
  const enteros: string[] = []
  const { readFileSync: leer } = fs
  const { toString: convertir } = Buffer.prototype
  const apuntar = <T>(como: string, dato: T): T => {
    if (typeof dato === 'string' && dato.length > 100_000) enteros.push(como)
    return dato
  }
  t.after(() => {
    fs.readFileSync = leer
    Buffer.prototype.toString = convertir
    syncBuiltinESMExports()
  })
  fs.readFileSync = ((...args: Parameters<typeof leer>) => apuntar('readFileSync', leer(...args))) as typeof leer
  Buffer.prototype.toString = function (...args: Parameters<typeof convertir>) {
    return apuntar('toString', convertir.apply(this, args))
  }
  syncBuiltinESMExports()
  assert.equal(sessions.buscaEnHistorial('la aguja'), ids[1])
  assert.deepEqual(enteros, [])
})

/** Cada archivo y carpeta de `raiz`, con su fecha y su contenido. */
function foto(raiz: string): string[] {
  return readdirSync(raiz, { recursive: true, encoding: 'utf8' })
    .sort()
    .map((ruta) => {
      const s = statSync(join(raiz, ruta))
      return `${ruta}|${s.mtimeMs}|${s.isDirectory() ? '' : readFileSync(join(raiz, ruta), 'latin1')}`
    })
}

/** Un Hermit inventado, con «SECRETO» en cada nombre, texto, ruta y llave que `medir-datos` no debe enseñar. */
function hermitInventado(t: TestContext): string {
  const app = temporal(t, 'datos')
  const poner = (ruta: string, datos: unknown) => {
    mkdirSync(join(app, ruta, '..'), { recursive: true })
    writeFileSync(join(app, ruta), typeof datos === 'string' ? datos : JSON.stringify(datos))
  }
  for (const n of [1, 2, 3]) {
    const id = `SECRETO-hilo-${n}`
    // A medias (`running`): `Sessions` lo retomaría al abrirlo y escribiría en él. Medir no puede hacer eso.
    poner(`data/sessions/${id}.json`, {
      id,
      title: 'SECRETO',
      cwd: '/SECRETO',
      model: 'x',
      updatedAt: n,
      running: true
    })
    poner(`data/sessions/${id}.jsonl`, evento('SECRETO').repeat(100 * n))
  }
  poner('data/sessions/SECRETO-roto.json', '{"title": SECRETO')
  poner('data/redes/redes.json', {
    cuentas: { instagram: 'SECRETO' },
    publicaciones: [{ ref: 'SECRETO' }, { ref: 'SECRETO' }]
  })
  poner('data/redes/youtube.json', { subidas: { SECRETO: { url: 'SECRETO' } } })
  poner('data/youtube.json', '{"cuenta": SECRETO')
  poner('trabajo/ideas/SECRETO/canal.json', { nombre: 'SECRETO' })
  poner('trabajo/ideas/SECRETO/transcripciones/SECRETO.json', { texto: 'SECRETO' })
  return app
}

/** Corre el script con una carpeta temporal suya, para ver que tampoco ahí deja nada. */
function medir(t: TestContext, app: string) {
  const tmp = temporal(t, 'tmp')
  const r = spawnSync(process.execPath, ['--import', 'tsx', join(REPO, 'scripts', 'medir-datos.ts'), app], {
    cwd: REPO,
    encoding: 'utf8',
    env: { ...process.env, HERMIT_TRABAJO: join(app, 'trabajo'), TMPDIR: tmp, TEMP: tmp, TMP: tmp }
  })
  const quedan = readdirSync(tmp).filter((f) => f.startsWith('hermit-'))
  return { codigo: r.status, salida: r.stdout + r.stderr, quedan }
}

test('medir-datos no escribe nada en los datos ni enseña nada privado', (t) => {
  const app = hermitInventado(t)
  const antes = foto(app)
  const { codigo, salida, quedan } = medir(t, app)
  assert.equal(codigo, 0, salida)
  assert.deepEqual(foto(app), antes)
  assert.deepEqual(quedan, [], 'borra su archivo temporal')
  assert.doesNotMatch(salida, /SECRETO/)
  assert.ok(!salida.includes(app), 'no dice la carpeta')
  assert.ok(!salida.includes('[native]'), 'calla los avisos del servidor: el error de un módulo lleva su ruta')
  // Y midió de verdad lo que hay.
  assert.match(salida, /Hilos: 3 \(1 no se puede leer\)/)
  assert.match(salida, /redes\.json: 2 entradas/)
  assert.match(salida, /data\/redes\/youtube\.json: 1 entrada,/)
  assert.match(salida, /data\/youtube\.json: .*no se puede leer/)
  assert.match(salida, /Ideas: 1 canal, 2 archivos/)
  assert.match(salida, /buscaEnHistorial/)
  assert.match(salida, /fsync/)
})

test('medir-datos sin datos lo dice, sin la ruta', (t) => {
  const app = temporal(t, 'sin-datos')
  const { codigo, salida, quedan } = medir(t, app)
  assert.equal(codigo, 1, salida)
  assert.match(salida, /No hay datos de Hermit/)
  assert.ok(!salida.includes(app))
  assert.deepEqual([...readdirSync(app), ...quedan], [])
})
