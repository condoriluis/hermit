import assert from 'node:assert/strict'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import test from 'node:test'
import type { AgentEvent } from '../shared/types.ts'
import type { AgentOptions } from './agent.ts'
import { Sessions } from './sessions.ts'

test('cada herramienta guarda cuándo empezó; una de antes, sin su hora, se queda sin ella al reabrir el hilo', async (t) => {
  const base = resolve('data')
  mkdirSync(base, { recursive: true })
  const dir = mkdtempSync(join(base, 'prueba-sesiones-hora-'))
  let emitir!: AgentOptions['onEvent']
  const enviados: AgentEvent[] = []
  const nada = () => {}
  const crear = () =>
    new Sessions(
      dir,
      (_, __, events) => enviados.push(...events),
      nada,
      nada,
      nada,
      (opts) => {
        emitir = opts.onEvent
        return { send() {}, steer() {}, async interrupt() {}, close() {} }
      }
    )
  const abiertas: Sessions[] = []
  const abrir = () => {
    const s = crear()
    abiertas.push(s)
    return s
  }
  t.after(() => {
    for (const s of abiertas) s.closeAll()
    // Windows no suelta la carpeta hasta que el agente acaba de salir.
    return rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const paso = (events: AgentEvent[], id: string) =>
    events.find((e): e is Extract<AgentEvent, { t: 'tool' }> => e.t === 'tool' && e.id === id)!

  const a = abrir()
  const meta = a.create({ cardId: 'prueba', title: 'Prueba', model: 'codex:prueba', cwd: dir })
  const registro = join(dir, `${meta.id}.jsonl`)
  a.send(meta.id, 'Hola')
  const antes = Date.now()
  emitir({ t: 'tool', id: 'nueva', name: 'Bash', input: {} })
  const { at } = paso(enviados, 'nueva')
  assert.ok(at !== undefined && at >= antes && at <= Date.now(), 'la que llega a la ventana lleva su hora')
  emitir({ t: 'turn_end', at: Date.now(), ok: true })
  a.closeAll()
  // Como la guardaba un Hermit de antes.
  appendFileSync(registro, `${JSON.stringify({ t: 'tool', id: 'vieja', name: 'Bash', input: {} })}\n`)
  const guardado = readFileSync(registro, 'utf8')

  const b = abrir()
  for (const events of [(await b.historial(meta.id))!.events as AgentEvent[], b.get(meta.id)!.events]) {
    assert.equal(paso(events, 'nueva').at, at, 'reabrir el hilo no le cambia la hora')
    assert.equal('at' in paso(events, 'vieja'), false, 'a la de antes no se le inventa una')
  }
  // Retomarlo tampoco vuelve a escribir lo que ya había.
  b.send(meta.id, 'Sigue')
  assert.ok(readFileSync(registro, 'utf8').startsWith(guardado))
  assert.equal('at' in paso(b.get(meta.id)!.events, 'vieja'), false)
})
