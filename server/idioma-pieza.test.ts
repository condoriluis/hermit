/**
 * El idioma de lo que se crea (`idioma` de `SessionMeta`): la línea `Idioma:` del primer mensaje, que sigue tras reiniciar
 * y no entra en el título ni en la carpeta. El agente va simulado: no arranca ninguno.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { after, afterEach, test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import type { Card, SessionMeta } from '../shared/types.ts'
import { despachar } from './rutas.ts'
import type { Contexto } from './rutas/contexto.ts'
import { rutasSesionesCrear } from './rutas/sesiones.ts'
import { Sessions } from './sessions.ts'
import { pedidoParaTitulo, tituloInicial } from './titulos.ts'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-idioma-pieza-'))
const abiertas: Sessions[] = []
afterEach(() => ponerIdioma('es-419'))
after(async () => {
  for (const s of abiertas) s.closeAll()
  // Lo último de cada hilo se guarda justo después de cerrar.
  await new Promise((listo) => setTimeout(listo, 50))
  rmSync(raiz, { recursive: true, force: true, maxRetries: 5 })
})

const ESPANOL = 'Idioma: español latino (es-419)'
const INGLES = 'Idioma: inglés (en)'
const CARDS = [
  { id: 'dos', title: 'Dos', description: '', produce: 'imagen', idiomas: ['es-419', 'en'], lote: {} },
  { id: 'una', title: 'Una', description: '', produce: 'imagen', lote: {} }
].map((c) => ({ ...c, cwd: join(raiz, c.id) })) as Card[]

/** Los hilos de una carpeta de datos, con lo que le llega al agente. */
function hilos(dir: string) {
  const mandado: string[] = []
  const nada = () => {}
  const sessions = new Sessions(dir, nada, nada, nada, nada, () => ({
    send: (texto: string) => void mandado.push(texto),
    steer: nada,
    async interrupt() {},
    close: nada
  }))
  abiertas.push(sessions)
  return { sessions, mandado }
}

async function pedir(sessions: Sessions, ruta: string, cuerpo: object) {
  const c = { APP: raiz, cards: () => CARDS, sessions } as unknown as Contexto
  const datos = [Buffer.from(JSON.stringify({ model: 'codex:gpt-prueba', ...cuerpo }))]
  const req = Object.assign(Readable.from(datos), { method: 'POST', headers: {} }) as unknown as IncomingMessage
  let texto = ''
  const res = {
    writeHead: () => res,
    end: (t: string) => {
      texto = t
    }
  } as unknown as ServerResponse
  await despachar(rutasSesionesCrear(c), req, res, new URL(ruta, 'http://localhost'))
  return JSON.parse(texto)
}
const crear = (s: Sessions, cuerpo: object): Promise<SessionMeta> => pedir(s, '/api/sessions', cuerpo)
const datos = () => mkdtempSync(join(raiz, 'datos-'))
const primero = (s: Sessions, id: string) => s.primerUsuario(id)?.text

test('con la app en inglés y la pieza en español, el primer mensaje lo dice y el hilo lo recuerda al reiniciar', async () => {
  ponerIdioma('en')
  const dir = datos()
  const { sessions, mandado } = hilos(dir)
  const hilo = await crear(sessions, { cardId: 'dos', text: 'Un faro\n\nFormato: 9:16', idioma: 'es-419' })
  const esperado = `Un faro\n\nFormato: 9:16\n\n${ESPANOL}\n\nCarpeta: ${join(raiz, 'dos', 'faro')}`
  assert.equal(primero(sessions, hilo.id), esperado)
  assert.deepEqual(mandado, [esperado])
  sessions.closeAll()
  const otra = hilos(dir).sessions
  assert.equal(otra.meta(hilo.id)?.idioma, 'es-419')
  assert.equal(primero(otra, hilo.id), esperado)
})

test('la línea no entra en el título ni en la carpeta, tampoco si viene pegada de otro hilo', async () => {
  const { sessions } = hilos(datos())
  for (const app of ['es-419', 'en'] as const)
    for (const [idioma, linea] of [
      ['es-419', ESPANOL],
      ['en', INGLES]
    ] as const) {
      ponerIdioma(app)
      const vacio = await crear(sessions, { cardId: 'dos', text: '', images: ['/a.png'], idioma })
      const pegado = await crear(sessions, { cardId: 'dos', text: `${INGLES}\n\nUn faro rojo`, idioma })
      for (const m of [vacio, pegado]) assert.doesNotMatch(`${m.title} ${m.carpeta}`, /idioma|ingl|419/i)
      assert.equal(pegado.title, 'Un faro rojo')
      assert.match(pegado.carpeta ?? '', /^faro-rojo/)
      // Una sola línea, la elegida.
      assert.deepEqual(primero(sessions, pegado.id)?.match(/^Idioma: .*$/gm), [linea])
    }
  assert.equal(pedidoParaTitulo(`Un faro\n\n${INGLES}`), 'Un faro')
  assert.equal(tituloInicial(`${ESPANOL}\n\nUn faro`, 'x'), 'Un faro')
  assert.equal(pedidoParaTitulo('Idioma: el de las abejas'), 'Idioma: el de las abejas', 'lo que escribe la persona')
})

test('sin elegir, o en una card de un solo idioma, el mensaje es el de siempre y el hilo no guarda nada', async () => {
  const { sessions } = hilos(datos())
  for (const cuerpo of [
    { cardId: 'una', text: 'Un faro\n\nFormato: 9:16' },
    { cardId: 'una', text: 'Un faro\n\nFormato: 9:16', idioma: 'en' },
    { cardId: 'dos', text: 'Un faro\n\nFormato: 9:16' }
  ]) {
    const m = await crear(sessions, cuerpo)
    assert.equal(
      primero(sessions, m.id),
      `Un faro\n\nFormato: 9:16\n\nCarpeta: ${join(raiz, cuerpo.cardId, m.carpeta ?? '')}`
    )
    assert.ok(!('idioma' in m))
  }
})

test('cada hilo de un lote lleva el idioma', async () => {
  const { sessions } = hilos(datos())
  mkdirSync(join(raiz, 'dos'), { recursive: true })
  const metas: SessionMeta[] = await pedir(sessions, '/api/lotes', {
    cardId: 'dos',
    text: 'Faros',
    enlaces: ['https://a.test/1', 'https://a.test/2'],
    idioma: 'en'
  })
  assert.equal(metas.length, 2)
  for (const [i, m] of metas.entries()) {
    assert.equal(m.idioma, 'en')
    assert.ok(primero(sessions, m.id)?.startsWith(`Faros\n\n${INGLES}\n\nEnlace: https://a.test/${i + 1}\n\nLote: `))
  }
})
