import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import type { SessionMeta } from '../shared/types.ts'
import { etapasApi, finalDe } from './etapas.ts'
import { videosDe } from './piezas.ts'
import { regenerables } from './espacio.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Lo que el Editor guarda de cada video de una carpeta con varios (`editor/<nombre>/`, issue 351) no es del estilo: ni la
 * galería ni las redes lo ven como otro video, ni el render como algo cambiado, ni la limpieza lo toca.
 */

const APP = join(import.meta.dirname, '..')

function carpeta(t: TestContext, id: string) {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-sueltos-'))
  t.after(() => rmSync(trabajo, { recursive: true, force: true }))
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === id)
  assert.ok(card, id)
  const dir = join(trabajo, 'clips-de-prueba')
  /** Con `hace`, cambió hace esos segundos: un MP4 recién escrito aún no cuenta como terminado. */
  const poner = (ruta: string, hace = 0) => {
    mkdirSync(dirname(join(dir, ruta)), { recursive: true })
    writeFileSync(join(dir, ruta), ruta)
    const t = new Date(Date.now() - hace * 1000)
    utimesSync(join(dir, ruta), t, t)
  }
  return { card: { ...card, cwd: trabajo }, trabajo, dir, poner }
}

/** Todo lo que puede haber en la carpeta de un video. */
const DEL_EDITOR = [
  ...['recortes.json', 'revision/maestro.json', 'revision/maestro-01.mp4', 'revision/crudo.mkv', 'portada/uno.png'],
  ...['videos/clip.mp4', 'audio/golpe.wav', 'imagenes/foto.png', 'out/algo.mp4']
]

test('la galería, y con ella las redes, solo ve los MP4 terminados', (t) => {
  const { card, dir, poner } = carpeta(t, 'video-clips')
  poner('out/redes/uno.mp4', 60)
  poner('out/redes/dos.mp4', 60)
  for (const f of DEL_EDITOR) poner(`editor/uno/${f}`, 60)
  const sessions = { list: () => [] } as unknown as Sessions
  assert.deepEqual(
    videosDe(card, sessions)
      .map((v) => v.ruta)
      .sort(),
    ['dos', 'uno'].map((n) => join(dir, 'out', 'redes', `${n}.mp4`))
  )
  assert.deepEqual(regenerables(dir), [], 'nada de esto lo rehace un render: no se limpia')
})

test('editar un video no deja viejo el render del estilo; cambiar el estilo sí', async (t) => {
  const { card, trabajo, poner } = carpeta(t, 'video-el-diff')
  assert.ok(finalDe(card), 'la card de la prueba tiene `final.py`')
  for (const f of ['src/Video.tsx', 'out/uno.mp4', 'out/dos.mp4']) poner(f, 60)
  for (const f of DEL_EDITOR) poner(`editor/uno/${f}`)

  const meta = { id: 'hilo', cardId: card.id, title: '', cwd: trabajo, carpeta: 'clips-de-prueba' } as SessionMeta
  const sessions = { meta: () => meta, list: () => [meta] } as unknown as Sessions
  const estado = async () => {
    let texto = ''
    const res = { writeHead: () => res, end: (s: string) => (texto = s) } as unknown as ServerResponse
    const url = new URL('http://localhost/api/sessions/hilo/renderizar')
    await etapasApi(
      { method: 'GET' } as IncomingMessage,
      res,
      url,
      sessions,
      [card],
      () => {},
      async (f) => f
    )
    return JSON.parse(texto)
  }
  assert.equal((await estado()).al_dia, true, JSON.stringify(await estado()))
  poner('editor/escenas.ts')
  assert.equal((await estado()).al_dia, false, 'una carpeta `editor` del propio estilo sigue contando')
})
