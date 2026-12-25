/**
 * Lo que el servidor le dice a la persona con una card o una skill dentro, con la app en inglés y en español: el título de
 * la card va en su idioma, y el error de una skill que falta lleva su `clave`. Lo de las redes y YouTube está en sus tests.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { after, afterEach, test } from 'node:test'
import { ErrorConClave } from '../shared/errores.ts'
import { ponerIdioma } from '../shared/idioma.ts'
import type { AgentEvent, Card, SessionMeta } from '../shared/types.ts'
import type { AgentOptions } from './agent.ts'
import { conSkill } from './instrucciones.ts'
import { usarEnVideoApi } from './recortes/usar-en-video.ts'
import { despachar } from './rutas.ts'
import type { Contexto } from './rutas/contexto.ts'
import { rutasSesionesCrear } from './rutas/sesiones.ts'
import { Sessions } from './sessions.ts'
import { fallaAgente } from './textos/agentes/decir.ts'
import { enIdioma } from './textos/index.ts'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-nombres-ingles-'))
afterEach(() => ponerIdioma('es-419'))
after(() => rmSync(raiz, { recursive: true, force: true }))

const card = {
  id: 'reel',
  title: 'Reel de comedia',
  description: '',
  en: { title: 'Comedy reel', description: '' },
  cwd: join(raiz, 'reel'),
  produce: 'video',
  etapas: [{ nombre: 'Guion', listo: 'guion.md', fase: 'guion' }]
} as Card

/** Lo que contesta una ruta a `metodo ruta` con ese cuerpo. */
async function pedir(
  atender: (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<unknown>,
  metodo: string,
  ruta: string,
  cuerpo?: object
) {
  const datos = cuerpo ? [Buffer.from(JSON.stringify(cuerpo))] : []
  const req = Object.assign(Readable.from(datos), { method: metodo, headers: {} }) as unknown as IncomingMessage
  let texto = ''
  const res = {
    writeHead: () => res,
    end: (t: string) => {
      texto = t
      return res
    }
  } as unknown as ServerResponse
  await atender(req, res, new URL(ruta, 'http://localhost'))
  return JSON.parse(texto)
}

test('un hilo que empieza sin texto se llama como su card, en el idioma de la app', async () => {
  const c = {
    APP: raiz,
    cards: () => [{ ...card, produce: undefined }],
    sessions: { create: (m: object) => ({ id: 'h', ...m }), send: () => {}, meta: () => undefined }
  } as unknown as Contexto
  const crear = () =>
    pedir((req, res, url) => despachar(rutasSesionesCrear(c), req, res, url), 'POST', '/api/sessions', {
      cardId: 'reel',
      model: 'codex:gpt-prueba',
      text: ''
    })
  assert.equal((await crear()).title, 'Reel de comedia')
  ponerIdioma('en')
  assert.equal((await crear()).title, 'Comedy reel')
})

test('los videos donde usar una imagen dicen su estilo en el idioma de la app', async () => {
  mkdirSync(card.cwd, { recursive: true })
  const hilo = { id: 'h', cardId: 'reel', title: 'Mi reel', cwd: card.cwd, updatedAt: 1 } as SessionMeta
  const c = {
    app: raiz,
    cards: [card],
    sessions: { list: () => [hilo] },
    seAbre: () => true,
    videosDe: () => [],
    exportando: () => false
  } as unknown as Parameters<typeof usarEnVideoApi>[3]
  const estilo = async () =>
    (await pedir((req, res, url) => usarEnVideoApi(req, res, url, c), 'GET', '/api/recortes/enviadas/videos')).videos[0]
      .estilo
  assert.equal(await estilo(), 'Reel de comedia')
  ponerIdioma('en')
  assert.equal(await estilo(), 'Comedy reel')
})

test('una skill que falta se dice en el idioma de la app, con su clave', () => {
  const falla = (texto: string) => (e: unknown) => {
    assert.ok(e instanceof ErrorConClave)
    assert.deepEqual([e.message, e.clave, e.datos], [texto, 'agentes.sinSkill', ['no-esta']])
    return true
  }
  const mandar = () => conSkill('Hola', { name: 'no-esta', path: join(raiz, 'no-esta', 'SKILL.md') })
  assert.throws(mandar, falla('No se encontró la skill no-esta.'))
  ponerIdioma('en')
  assert.throws(mandar, falla('The no-esta skill wasn’t found.'))
})

/** El aviso que queda en el hilo cuando `/compact` esperó a que acabara el turno y el agente, ya cerrado, no abre. */
async function sinCompactar(error?: Error): Promise<Extract<AgentEvent, { t: 'info' }>> {
  const eventos: AgentEvent[] = []
  let opciones!: AgentOptions
  let abierto = false
  const sessions = new Sessions(
    mkdtempSync(join(raiz, 'hilo-')),
    (_, __, nuevos) => eventos.push(...nuevos),
    () => {},
    () => {},
    () => {},
    (opts) => {
      if (abierto && error) throw error
      abierto = true
      opciones = opts
      return { send() {}, steer() {}, async interrupt() {}, close() {} }
    }
  )
  const hilo = sessions.create({ cardId: 'hermit', cwd: raiz, title: 'Prueba', model: 'codex:gpt-prueba' })
  sessions.send(hilo.id, 'Trabaja')
  sessions.compactar(hilo.id)
  opciones.onEvent({ t: 'turn_end', at: Date.now(), ok: true })
  if (error) opciones.onExit?.()
  await new Promise((listo) => setTimeout(listo, 10))
  sessions.closeAll()
  const aviso = eventos.findLast((e) => e.t === 'info')
  assert.ok(aviso?.t === 'info')
  // Como vuelve del disco.
  return JSON.parse(JSON.stringify(aviso))
}

test('por qué no se pudo compactar, guardado en español, se lee entero en inglés', async () => {
  const casos: [Error | undefined, string, string][] = [
    [undefined, 'Este agente no admite compactación manual.', 'This agent can’t summarize the chat on request.'],
    [
      fallaAgente('esperaParaCompactar', 'Codex'),
      'Espera a que Codex termine antes de compactar.',
      'Wait for Codex to finish before summarizing the chat.'
    ],
    [new Error('spawn codex ENOENT'), 'spawn codex ENOENT', 'spawn codex ENOENT']
  ]
  for (const [error, es, en] of casos) {
    ponerIdioma('es-419')
    const aviso = await sinCompactar(error)
    assert.equal(aviso.text, `No se pudo compactar: ${es}`)
    assert.equal(enIdioma(aviso.text, aviso), aviso.text)
    ponerIdioma('en')
    assert.equal(enIdioma(aviso.text, aviso), `Couldn’t summarize the chat: ${en}`)
  }
})

test('un aviso de compactar guardado antes, con el motivo como texto, se sigue leyendo', () => {
  const texto = 'No se pudo compactar: Este agente no admite compactación manual.'
  const aviso = { clave: 'composer.sinCompactar', datos: ['Este agente no admite compactación manual.'] }
  assert.equal(enIdioma(texto, aviso), texto)
  ponerIdioma('en')
  assert.equal(enIdioma(texto, aviso), 'Couldn’t summarize the chat: Este agente no admite compactación manual.')
})
