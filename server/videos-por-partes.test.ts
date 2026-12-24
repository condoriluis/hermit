/**
 * Los videos terminados de un estilo, sin detener el servidor (`videosPorPartes`, `server/piezas.ts`): los mismos que
 * `videosDe`, dejando pasar lo demás entre uno y otro.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { Card, PiezasDeTodos, VideoHecho } from '../shared/types.ts'
import { piezasApi, videosDe, videosPorPartes } from './piezas.ts'
import type { Sessions } from './sessions.ts'

const dir = mkdtempSync(join(tmpdir(), 'hermit-por-partes-'))
after(() => rmSync(dir, { recursive: true, force: true }))
const sessions = { list: () => [] } as unknown as Sessions
const etapas = [{ nombre: 'Video', listo: 'out/*.mp4', muestra: 'out/*.mp4' }]
const CUANTOS = 12

/** Un estilo con doce videos, y el último copiado en otra carpeta: ese sale una vez. */
function estilo(id: string): Card {
  const cwd = join(dir, id)
  for (let i = 0; i <= CUANTOS; i++) {
    const out = join(cwd, `v${i}`, 'out')
    mkdirSync(out, { recursive: true })
    const video = join(out, 'final.mp4')
    writeFileSync(video, `${id} ${Math.min(i, CUANTOS - 1)}`)
    const t = new Date(Date.UTC(2026, 0, 1 + i))
    utimesSync(video, t, t)
  }
  return { id, title: id, produce: 'video', cwd, etapas } as unknown as Card
}

/** Cuántas veces atendió el servidor lo demás mientras algo trabajaba. */
async function vueltas(hacer: () => Promise<unknown>) {
  let n = 0
  let sigue = true
  const contar = () => {
    n++
    if (sigue) setImmediate(contar)
  }
  setImmediate(contar)
  await hacer()
  sigue = false
  return n
}

test('salen los mismos que de una vez, en el mismo orden', async () => {
  const card = estilo('iguales')
  const videos = await videosPorPartes(card, sessions)
  assert.equal(videos.length, CUANTOS)
  assert.deepEqual(videos, videosDe(card, sessions))
})

test('en una máquina lenta, el servidor atiende lo demás entre un video y otro', async (t) => {
  // Cada mirada al reloj, un segundo: cada paso agota su rato.
  let ahora = 0
  t.mock.method(performance, 'now', () => (ahora += 1000))
  const card = estilo('lento')
  assert.ok((await vueltas(() => videosPorPartes(card, sessions))) >= CUANTOS)
  // También al pedir las galerías.
  let texto = ''
  const res = {
    writeHead: () => res,
    end: (t: string) => {
      texto = t
    }
  }
  const pedir = () =>
    piezasApi(
      { method: 'GET' } as IncomingMessage,
      res as unknown as ServerResponse,
      new URL('http://127.0.0.1/api/piezas'),
      sessions,
      [card]
    )
  assert.ok((await vueltas(pedir)) >= CUANTOS)
  assert.deepEqual(
    (JSON.parse(texto) as PiezasDeTodos).piezas.map((p) => p.ruta),
    videosDe(card, sessions).map((v: VideoHecho) => v.ruta)
  )
})
