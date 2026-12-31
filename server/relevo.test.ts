import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import test from 'node:test'
import { type IdiomaPieza, lineaIdioma } from '../shared/idioma.ts'
import type { AgentEvent } from '../shared/types.ts'
import type { AgentOptions } from './agent.ts'
import { resumenDelHilo } from './relevo.ts'
import { Sessions } from './sessions.ts'

const at = 1

test('el resumen lleva el encargo, lo último de cada turno y los archivos, y no el error', () => {
  const r = resumenDelHilo(
    [
      { t: 'user', text: 'Haz el video', at },
      { t: 'turn_start', at },
      { t: 'text', id: '1:0', delta: 'Empiezo' },
      { t: 'tool', id: 't', name: 'Write', input: { file_path: 'C:/v/guion.md' } },
      { t: 'text', id: '1:1', delta: 'Guion ' },
      { t: 'text', id: '1:1', delta: 'listo' },
      { t: 'turn_end', at, ok: true },
      { t: 'user', text: 'Sigue', at },
      { t: 'turn_start', at },
      { t: 'text', id: '2:0', delta: 'Requested token count exceeds…' },
      { t: 'turn_end', at, ok: false }
    ],
    'C:/v'
  )
  assert.match(
    r,
    /Usuario: Haz el video\n\nTú: Guion listo\n\nUsuario: Sigue\n\nCarpeta del trabajo: C:\/v\n\nArchivos que tocaste: C:\/v\/guion\.md/
  )
  assert.doesNotMatch(r, /Empiezo|Requested/)
})

test('un hilo enorme cabe: se queda con el encargo y lo más reciente', () => {
  const events: AgentEvent[] = Array.from({ length: 300 }, (_, i) => ({
    t: 'user',
    text: `${i} ${'x'.repeat(5000)}`,
    at
  }))
  const r = resumenDelHilo(events)
  assert.ok(r.length < 26_000)
  assert.match(r, /Usuario: 0 /)
  assert.match(r, /Usuario: 299 /)
  assert.match(r, /mensajes omitidos/)
})

test('los mensajes que van detrás del resumen no se repiten en él, y de los viejos se dice sobre qué eran', () => {
  const estudio = { t: 12.4, escena: { n: 3, desde: 10, hasta: 15 } }
  const eventos: AgentEvent[] = [
    { t: 'user', text: 'Haz el video', at },
    { t: 'text', id: '1', delta: 'Listo' },
    { t: 'turn_end', at, ok: true },
    { t: 'user', text: 'Quita esto', at, estudio, images: ['/a.png'] },
    { t: 'text', id: '2', delta: 'Quitado' },
    { t: 'user', text: 'Más corto', at, estudio },
    { t: 'user', text: 'Y sin música', at }
  ]
  const r = resumenDelHilo(eventos, '/t/el-mango', 2)
  assert.match(
    r,
    /Usuario: Haz el video\n\nTú: Listo\n\nUsuario: Quita esto\n\(sobre: escena 3\)\n\(Adjuntó: \/a\.png\)\n\nTú: Quitado\n\nCarpeta/
  )
  assert.doesNotMatch(r, /Más corto|sin música|12\.4/)
  assert.match(
    resumenDelHilo(eventos, '/t/el-mango'),
    /Usuario: Más corto\n\(sobre: escena 3\)\n\nUsuario: Y sin música/
  )
})

test('la ruta completa llega aunque el encargo que la nombra se corte', () => {
  const r = resumenDelHilo([{ t: 'user', text: `${'x'.repeat(3000)} Carpeta: /t/el-mango`, at }], '/t/el-mango')
  assert.match(r, /\n\nCarpeta del trabajo: \/t\/el-mango\n/)
})

/** Un encargo largo, con lo que Hermit le pone detrás: la línea del idioma se va en el corte. */
const encargo = (idioma: IdiomaPieza): AgentEvent[] => [
  { t: 'user', text: `${'x'.repeat(3000)}\n\n${lineaIdioma(idioma)}\n\nCarpeta: /t/faro`, at },
  { t: 'text', id: '1', delta: 'Listo' },
  { t: 'turn_end', at, ok: true }
]

test('el resumen de un hilo sin idioma es el de siempre, letra por letra', () => {
  const esperado = `(Tu sesión anterior ya no daba más y Hermit te abrió esta. Abajo está lo que se habló, resumido. Lo que hiciste sigue en los archivos: revísalos antes de rehacer nada.)

<historial>

Usuario: ${'x'.repeat(2000)}…

Tú: Listo

Carpeta del trabajo: /t/faro

</historial>`
  assert.equal(resumenDelHilo(encargo('es-419'), '/t/faro'), esperado)
})

test('si el corte se llevó la línea del idioma, vuelve detrás del encargo; si no, el resumen no cambia', () => {
  for (const idioma of ['es-419', 'en'] as const) {
    const linea = lineaIdioma(idioma)
    const lineas = (r: string) => r.match(/^Idioma: .*$/gm)
    const r = resumenDelHilo(encargo(idioma), '/t/faro', 0, idioma)
    assert.ok(r.includes(`Usuario: ${'x'.repeat(2000)}…\n\n${linea}\n\nTú: Listo`))
    assert.deepEqual(lineas(r), [linea])
    // Lo que sigue no cambia: la línea es la del encargo.
    const pegada: AgentEvent = { t: 'user', text: `${'y'.repeat(3000)}\n\n${linea}`, at }
    assert.deepEqual(lineas(resumenDelHilo([...encargo(idioma), pegada], '/t/faro', 0, idioma)), [linea])
    const corto: AgentEvent[] = [{ t: 'user', text: `Un faro\n\n${linea}`, at }, ...encargo(idioma).slice(1)]
    assert.equal(resumenDelHilo(corto, '/t/faro', 0, idioma), resumenDelHilo(corto, '/t/faro'))
  }
})

test('un hilo relevado con un encargo largo sigue sabiendo el idioma de su pieza', async (t) => {
  const h = preparar(t, 'en')
  h.sessions.send(h.meta.id, `${'x'.repeat(3000)}\n\n${lineaIdioma('en')}`)
  h.sesion('vieja')
  h.emitir({ t: 'turn_end', at, ok: false, error: 'Se pasó', caida: true, relevo: 'sigue' })
  await setTimeout(10)
  assert.match(h.enviados[1], /<historial>[\s\S]*\n\nIdioma: inglés \(en\)\n\n[\s\S]*<\/historial>/)
})

function preparar(t: test.TestContext, idioma?: IdiomaPieza) {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-relevo-'))
  const eventos: AgentEvent[] = []
  const enviados: string[] = []
  const reanudar: (string | undefined)[] = []
  let opciones!: AgentOptions
  let cierres = 0
  const sessions = new Sessions(
    dir,
    (_, __, events) => eventos.push(...events),
    () => {},
    () => {},
    () => {},
    (opts) => {
      opciones = opts
      reanudar.push(opts.resume)
      return {
        send(text) {
          enviados.push(text)
        },
        steer() {},
        async interrupt() {},
        close() {
          cierres++
        }
      }
    }
  )
  const meta = sessions.create({ cardId: 'hermit', cwd: dir, title: 'Prueba', model: 'antigravity:x', idioma })
  t.after(() => {
    sessions.closeAll()
    rmSync(dir, { recursive: true, force: true })
  })
  return {
    sessions,
    meta,
    eventos,
    enviados,
    reanudar,
    cierres: () => cierres,
    emitir: (e: AgentEvent) => opciones.onEvent(e),
    sesion: (id: string) => opciones.onProviderSession(id)
  }
}

test('una sesión agotada se cambia por otra, con el resumen, y el hilo sigue solo', async (t) => {
  const h = preparar(t)
  h.sessions.send(h.meta.id, 'Haz el video')
  h.sesion('vieja')
  h.emitir({ t: 'turn_end', at, ok: false, error: 'Se pasó', caida: true, relevo: 'sigue' })
  await setTimeout(10)
  assert.equal(h.cierres(), 1)
  assert.deepEqual(h.reanudar, [undefined, undefined])
  assert.equal(h.meta.running, true)
  assert.match(
    h.enviados[1],
    /<historial>[\s\S]*Usuario: Haz el video[\s\S]*<\/historial>\n\nSigue con lo que estabas haciendo/
  )
  h.sesion('nueva')
  assert.equal(h.meta.resumir, undefined)
  // La siguiente vez ya no lleva resumen.
  h.emitir({ t: 'turn_end', at, ok: true })
  h.sessions.send(h.meta.id, 'Otra cosa')
  assert.equal(h.enviados[2], 'Otra cosa')
  assert.deepEqual(h.reanudar, [undefined, undefined])
})

test('sin retomar para siempre: tras dos relevos seguidos espera a que le escribas', async (t) => {
  const h = preparar(t)
  h.sessions.send(h.meta.id, 'Haz el video')
  for (let i = 0; i < 3; i++) {
    h.emitir({ t: 'turn_end', at, ok: false, error: 'Se pasó', caida: true, relevo: 'sigue' })
    await setTimeout(10)
  }
  assert.equal(h.enviados.length, 3)
  assert.equal(h.meta.running, false)
  assert.ok(h.eventos.some((e) => e.t === 'info' && e.text.startsWith('Tu próximo mensaje')))
  h.sessions.send(h.meta.id, 'Vuelve')
  assert.match(h.enviados[3], /<historial>[\s\S]*\n\nVuelve$/)
})

test('un relevo que espera no arranca solo: lo lleva el siguiente mensaje', async (t) => {
  const h = preparar(t)
  h.sessions.send(h.meta.id, 'Haz el video')
  h.sesion('vieja')
  h.emitir({ t: 'turn_end', at, ok: false, error: 'lo detuviste', relevo: 'espera' })
  await setTimeout(10)
  assert.equal(h.enviados.length, 1)
  assert.equal(h.meta.running, false)
  h.sessions.send(h.meta.id, 'Cámbialo')
  assert.match(h.enviados[1], /<historial>[\s\S]*Cámbialo$/)
})
