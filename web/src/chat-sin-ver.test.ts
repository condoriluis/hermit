import assert from 'node:assert/strict'
import test from 'node:test'
import type { AgentEvent } from '../../shared/types.ts'
import { chatSinVer, vistoAlAbrir } from './chat-sin-ver.ts'

const user: AgentEvent = { t: 'user', text: 'Haz un video', at: 1 }
const texto = (id: string, delta: string, parent?: string): AgentEvent => ({ t: 'text', id, delta, parent })
const fin = (ok = true): AgentEvent => ({ t: 'turn_end', at: 2, ok })
const paso: AgentEvent = { t: 'tool', id: 'h1', name: 'Bash', input: {} }
const PREGUNTA = [texto('p', '¿Sigo?\n\n<opcio'), texto('p', 'nes>\nSí\nNo\n</opciones>'), fin()]

test('un mensaje del agente con el chat cerrado queda sin ver, y verlo lo quita', () => {
  const antes = [user, texto('a', 'Voy'), fin()]
  const luego = [...antes, texto('b', 'Listo'), fin()]
  assert.equal(chatSinVer(antes, antes.length), null)
  assert.equal(chatSinVer(luego, antes.length), 'mensaje')
  assert.equal(chatSinVer(luego, luego.length), null)
})

test('una pregunta del agente se dice como tal, hasta que se ve o se contesta', () => {
  const antes = [user, texto('a', 'Voy')]
  const pregunta = [...antes, ...PREGUNTA]
  assert.equal(chatSinVer(pregunta, antes.length), 'pregunta')
  assert.equal(chatSinVer(pregunta, pregunta.length), null)
  assert.equal(chatSinVer([...pregunta, user], pregunta.length), null)
})

test('un turno que se corta con un error también se dice', () => {
  assert.equal(chatSinVer([user, fin(false)], 1), 'mensaje')
})

test('lo que no es un mensaje del agente no marca nada: sus pasos, sus subagentes y lo que escribes tú', () => {
  assert.equal(chatSinVer([user, paso, texto('s', 'Miro', 'h1'), fin()], 0), null)
})

test('al abrir un hilo solo queda sin ver la pregunta que nadie contestó', () => {
  const terminado = [user, texto('a', 'Listo'), fin()]
  assert.equal(chatSinVer(terminado, vistoAlAbrir(terminado)), null)
  const espera = [user, texto('a', 'Voy'), ...PREGUNTA]
  assert.equal(chatSinVer(espera, vistoAlAbrir(espera)), 'pregunta')
  const contestada = [...espera, user, texto('b', 'Sigo'), fin()]
  assert.equal(chatSinVer(contestada, vistoAlAbrir(contestada)), null)
  assert.equal(vistoAlAbrir([]), 0)
})
