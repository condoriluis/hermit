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
import type { Card, SessionMeta } from '../shared/types.ts'
import { conSkill } from './instrucciones.ts'
import { usarEnVideoApi } from './recortes/usar-en-video.ts'
import { despachar } from './rutas.ts'
import type { Contexto } from './rutas/contexto.ts'
import { rutasSesionesCrear } from './rutas/sesiones.ts'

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
