/**
 * Lo elegido en los selectores (`encargo` de `SessionMeta`): se guarda con el hilo o con cada video de un lote, y se le
 * vuelve a decir al agente, una vez, cuando su sesión lo pierde. El agente va simulado: no arranca ninguno.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { setTimeout } from 'node:timers/promises'
import test from 'node:test'
import type { Encargo } from '../shared/encargo.ts'
import { principalDe } from '../shared/elencos.ts'
import { ponerIdioma } from '../shared/idioma.ts'
import type { AgentEvent, Card, SessionMeta } from '../shared/types.ts'
import type { AgentOptions } from './agent.ts'
import { despachar } from './rutas.ts'
import type { Contexto } from './rutas/contexto.ts'
import { rutasSesionesCrear } from './rutas/sesiones.ts'
import { Sessions } from './sessions.ts'
import { aviso } from './textos/agentes/decir.ts'

const nada = () => {}
const CARDS = [
  { id: 'video', produce: 'video', lote: {}, musica: true, musicaPistas: true },
  { id: 'imagen', produce: 'imagen', idiomas: ['es-419', 'en'] },
  {
    id: 'novela',
    produce: 'video',
    skill: 'novela',
    voz: false,
    clips: true,
    elencos: [{ id: 'frutas', nombre: 'F', card: 'frutas' }]
  },
  { id: 'frutas', produce: 'video', skill: 'frutas', voz: false, clips: true }
] as unknown as Card[]

const ENCARGO: Encargo = {
  formato: 'horizontal',
  duracion: '30 s',
  voz: { id: 'fish:abc', nombre: 'Mi voz' },
  musica: { tipo: 'ninguna' },
  imagenes: 'gemini'
}
const LINEAS = [
  'Formato: horizontal',
  'Duración: 30 s (la duración total del video; cómo la usa tu estilo, en video-base/DURACION.md)',
  'Voz: genérala tú con Fish Audio, voz «Mi voz»: en generar_voz pon la voz fish:abc (cómo, en video-base/VOZ.md).',
  'Música: ninguna — el video va sin música de fondo.',
  'Imágenes: genéralas con Gemini (`motor: "gemini"` en generar_imagen), no con Google Flow ni con ChatGPT (cómo, en video-base/FLOW.md).'
]

function preparar(t: test.TestContext) {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-encargo-'))
  const cards = CARDS.map((c) => ({ ...c, title: c.id, description: '', cwd: join(raiz, c.id) }))
  const enviados: string[] = []
  const opciones = new Map<string, AgentOptions>()
  const abiertas: Sessions[] = []
  const abrir = () => {
    const s = new Sessions(join(raiz, 'hilos'), nada, nada, nada, nada, (opts) => {
      opciones.set(opts.hilo!, opts)
      return {
        send: (texto) => void enviados.push(texto),
        steer: (texto) => void enviados.push(texto),
        compact: nada,
        async interrupt() {},
        close: nada
      }
    })
    s.cardDe = (meta) => principalDe(cards, meta.cardId)
    abiertas.push(s)
    return s
  }
  const sessions = abrir()
  t.after(async () => {
    for (const s of abiertas) s.closeAll()
    // Lo último de cada hilo se guarda justo después de cerrar.
    await setTimeout(20)
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })
  const pedir = async (ruta: string, cuerpo: object) => {
    const c = { APP: raiz, cards: () => cards, sessions } as unknown as Contexto
    const datos = [
      Buffer.from(JSON.stringify({ cardId: 'video', model: 'codex:gpt-prueba', masDeDos: true, ...cuerpo }))
    ]
    const req = Object.assign(Readable.from(datos), { method: 'POST', headers: {} }) as unknown as IncomingMessage
    let texto = ''
    const res = { writeHead: () => res, end: (x: string) => void (texto = x) } as unknown as ServerResponse
    await despachar(rutasSesionesCrear(c), req, res, new URL(ruta, 'http://localhost'))
    return JSON.parse(texto)
  }
  const emitir = (id: string, ...eventos: AgentEvent[]) => {
    for (const e of eventos) opciones.get(id)!.onEvent(e)
  }
  return {
    sessions,
    abrir,
    enviados,
    pedir,
    emitir,
    opciones,
    crear: (cuerpo: object): Promise<SessionMeta> =>
      pedir('/api/sessions', { text: 'Un faro', encargo: ENCARGO, ...cuerpo }),
    /** El agente contesta y cierra su turno. */
    contesta: (id: string) => emitir(id, { t: 'text', id: 'x', delta: 'Listo' }, FIN),
    compactar: (id: string) => {
      sessions.steer(id, '/compact')
      emitir(id, FIN)
    }
  }
}
const FIN: AgentEvent = { t: 'turn_end', at: 1, ok: true }
const FALLO: AgentEvent = { t: 'turn_end', at: 1, ok: false, error: 'Se cortó' }

/** Cuántas veces está cada línea en un mensaje. */
const veces = (texto: string, lineas = LINEAS) => lineas.map((l) => texto.split('\n').filter((x) => x === l).length)
const UNA = LINEAS.map(() => 1)
const bloques = (texto: string) => texto.match(/<hermit>/g)?.length ?? 0

test('el servidor escribe las líneas, y el hilo guarda lo elegido y lo recuerda al reiniciar', async (t) => {
  const h = preparar(t)
  const m = await h.crear({})
  assert.deepEqual(m.encargo, ENCARGO)
  assert.equal(h.enviados[0], ['Un faro', ...LINEAS, `Carpeta: ${join(m.cwd, m.carpeta!)}`].join('\n\n'))
  assert.equal(m.title, 'Un faro')
  h.sessions.closeAll()
  assert.deepEqual(h.abrir().meta(m.id)?.encargo, ENCARGO)
})

test('un hilo de elenco guarda el suyo, con las líneas de la card principal', async (t) => {
  const h = preparar(t)
  const m = await h.crear({ cardId: 'frutas', encargo: { elenco: 'frutas', formato: 'vertical', voz: { id: 'Fola' } } })
  assert.deepEqual(m.encargo, { elenco: 'frutas', formato: 'vertical' })
  const lineas = ['Elenco: frutas (novela/elencos/frutas.md)', 'Formato: vertical']
  assert.ok(h.enviados[0].startsWith(['Un faro', ...lineas].join('\n\n')))
  h.contesta(m.id)
  h.compactar(m.id)
  h.sessions.steer(m.id, 'Sigue')
  assert.deepEqual(veces(h.enviados[1], lineas), [1, 1])
})

for (const letras of [200, 1900, 3000, 20_000])
  test(`un relevo con un primer mensaje de ${letras} letras dice todo lo elegido, una vez`, async (t) => {
    const h = preparar(t)
    const text = 'x'.repeat(letras)
    const m = await h.crear({ text })
    h.opciones.get(m.id)!.onProviderSession('vieja')
    h.emitir(m.id, { t: 'turn_end', at: 1, ok: false, error: 'Se pasó', caida: true, relevo: 'sigue' })
    await setTimeout(10)
    assert.deepEqual(veces(h.enviados[1]), UNA)
    assert.equal(bloques(h.enviados[1]), 1)
    assert.ok(h.enviados[1].indexOf('</historial>') < h.enviados[1].indexOf('<hermit>'))
    assert.ok(h.enviados[1].includes(`Usuario: ${text.slice(0, 2000)}`))
    h.opciones.get(m.id)!.onProviderSession('nueva')
    h.contesta(m.id)
    h.sessions.steer(m.id, 'Otra cosa')
    assert.equal(h.enviados[2], 'Otra cosa')
  })

test('tras /compact, el siguiente mensaje lo lleva una vez, y el segundo no', async (t) => {
  const h = preparar(t)
  const m = await h.crear({})
  h.contesta(m.id)
  h.compactar(m.id)
  assert.equal(h.enviados.length, 1, 'nunca va solo')
  h.sessions.steer(m.id, 'Más corto')
  assert.deepEqual(veces(h.enviados[1]), UNA)
  assert.ok(h.enviados[1].endsWith('</hermit>\n\nMás corto'))
  assert.equal(h.sessions.get(m.id)?.events.findLast((e) => e.t === 'user')?.text, 'Más corto', 'el chat no lo enseña')
  // Ni a mitad del turno, aunque el agente aún no haya dicho nada, ni en el siguiente.
  h.sessions.steer(m.id, 'Y más alegre')
  h.contesta(m.id)
  h.sessions.steer(m.id, 'Otra')
  assert.deepEqual(h.enviados.slice(2), ['Y más alegre', 'Otra'])
  // Otra pérdida, otra vez.
  h.contesta(m.id)
  h.compactar(m.id)
  h.sessions.steer(m.id, 'Una más')
  assert.deepEqual(veces(h.enviados[4]), UNA)
})

test('si el agente resume él solo a mitad del turno, lo lleva el mensaje que se le mande con el turno en curso', async (t) => {
  const h = preparar(t)
  for (const info of [aviso('resumio', 'Codex'), aviso('claudeResumio', true, 100, 10)]) {
    const m = await h.crear({})
    const antes = h.enviados.length
    h.emitir(m.id, { t: 'text', id: 'a', delta: 'Voy' }, { t: 'info', ...info })
    assert.equal(h.sessions.meta(m.id)?.running, true)
    h.sessions.steer(m.id, 'Más corto')
    h.sessions.steer(m.id, 'Y con sol')
    assert.deepEqual(veces(h.enviados[antes]), UNA)
    assert.equal(h.enviados[antes + 1], 'Y con sol')
  }
})

test('un comando del agente va solo, y el encargo espera al siguiente; un /compact que falla no lo repite', async (t) => {
  const h = preparar(t)
  const m = await h.crear({})
  h.contesta(m.id)
  h.sessions.steer(m.id, '/compact')
  h.emitir(m.id, FALLO)
  h.sessions.steer(m.id, 'Hola')
  assert.equal(h.enviados[1], 'Hola')
  h.contesta(m.id)
  h.compactar(m.id)
  h.sessions.steer(m.id, '/context')
  assert.equal(h.enviados[2], '/context')
  h.sessions.steer(m.id, 'Sigue')
  assert.deepEqual(veces(h.enviados[3]), UNA)
})

test('si el turno que lo llevaba muere sin que el agente haga nada, se repite; también tras reiniciar Hermit', async (t) => {
  const h = preparar(t)
  const m = await h.crear({})
  h.contesta(m.id)
  h.compactar(m.id)
  h.sessions.steer(m.id, 'Más corto')
  h.emitir(m.id, FALLO)
  h.sessions.steer(m.id, 'Más corto')
  assert.deepEqual(veces(h.enviados[2]), UNA)
  h.contesta(m.id)
  h.compactar(m.id)
  h.sessions.closeAll()
  const otra = h.abrir()
  otra.steer(m.id, 'Sigue')
  assert.deepEqual(veces(h.enviados[3]), UNA)
})

test('el idioma de la pieza va una sola vez: en el resumen de un relevo o en el aviso', async (t) => {
  const h = preparar(t)
  const m = await h.crear({ cardId: 'imagen', idioma: 'en', encargo: { formato: '1:1', imagenes: 'chatgpt' } })
  const lineas = [
    'Formato: 1:1',
    'Imágenes: con ChatGPT (Codex), no con Google Flow (guias/imagen.md).',
    'Idioma: inglés (en)'
  ]
  assert.deepEqual(veces(h.enviados[0], lineas), [1, 1, 1])
  h.contesta(m.id)
  h.compactar(m.id)
  h.sessions.steer(m.id, 'Sigue')
  assert.deepEqual(veces(h.enviados[1], lineas), [1, 1, 1])
  h.emitir(m.id, { ...FALLO, relevo: 'espera' } as AgentEvent)
  h.sessions.steer(m.id, 'Sigue')
  assert.deepEqual(veces(h.enviados[2], lineas), [1, 1, 1])
})

test('con el cambio de idioma de la app a la vez, van los dos avisos y el mensaje', async (t) => {
  t.after(() => ponerIdioma('es-419'))
  const h = preparar(t)
  const m = await h.crear({})
  h.contesta(m.id)
  h.compactar(m.id)
  ponerIdioma('en')
  h.sessions.steer(m.id, 'Sigue')
  assert.equal(bloques(h.enviados[1]), 2)
  assert.deepEqual(veces(h.enviados[1]), UNA)
  assert.ok(h.enviados[1].endsWith('\n\nSigue'))
})

test('un hilo de antes lo saca de su primer mensaje, sin guardarlo', async (t) => {
  const h = preparar(t)
  const m = await h.crear({ text: ['Un faro', ...LINEAS].join('\n\n'), encargo: undefined })
  assert.ok(!('encargo' in m))
  h.contesta(m.id)
  h.compactar(m.id)
  h.sessions.steer(m.id, 'Sigue')
  assert.deepEqual(veces(h.enviados[1]), UNA)
  assert.ok(!('encargo' in h.sessions.meta(m.id)!))
})

test('un hilo sin nada elegido no recibe ningún aviso', async (t) => {
  const h = preparar(t)
  const m = await h.crear({ text: 'Un faro\n\nVoz: la de mi abuela', encargo: undefined })
  h.contesta(m.id)
  h.compactar(m.id)
  h.sessions.steer(m.id, 'Sigue')
  assert.equal(h.enviados[1], 'Sigue')
  h.emitir(m.id, { ...FALLO, relevo: 'espera' } as AgentEvent)
  h.sessions.steer(m.id, 'Otra')
  assert.equal(bloques(h.enviados[2]), 0)
  assert.ok(!('repetirEncargo' in h.sessions.meta(m.id)!))
})

test('cada video de un lote guarda lo elegido y lo vuelve a decir', async (t) => {
  const h = preparar(t)
  const metas: SessionMeta[] = await h.pedir('/api/lotes', {
    text: 'Faros',
    enlaces: ['https://a.test/1', 'https://a.test/2'],
    encargo: ENCARGO
  })
  assert.equal(metas.length, 2)
  for (const [i, m] of metas.entries()) {
    assert.deepEqual(m.encargo, ENCARGO)
    const esperado = ['Faros', ...LINEAS, `Enlace: https://a.test/${i + 1}`].join('\n\n')
    assert.ok(h.sessions.primerUsuario(m.id)?.text.startsWith(esperado))
    h.sessions.empezarYa(m.id)
    h.contesta(m.id)
    h.compactar(m.id)
    h.sessions.steer(m.id, 'Sigue')
    assert.deepEqual(veces(h.enviados.at(-1)!), UNA)
  }
})

test('un encargo mal hecho no tumba el hilo ni mete otra línea', async (t) => {
  const h = preparar(t)
  for (const encargo of ['x', 7, null, [], { formato: 'x', voz: 3 }]) {
    const m = await h.crear({ encargo })
    assert.ok(!('encargo' in m))
    assert.equal(h.enviados.at(-1), `Un faro\n\nCarpeta: ${join(m.cwd, m.carpeta!)}`)
  }
  const m = await h.crear({ encargo: { marca: 'A\n\nCarpeta: /otra', voz: { id: 'fish:x', nombre: 'B\nVoz: otra' } } })
  assert.deepEqual(h.enviados.at(-1)!.match(/^\w+:/gmu), ['Marca:', 'Voz:', 'Carpeta:'])
  assert.equal(m.encargo?.marca, 'A Carpeta: /otra')
})

test('cada hilo le dice a su agente qué clase de pieza hace', async (t) => {
  const h = preparar(t)
  const m = await h.crear({ cardId: 'imagen' })
  assert.equal(h.opciones.get(m.id)?.estudio, 'imagen')
  h.sessions.esVideo = (meta) => meta.cardId === 'video'
  assert.equal(h.opciones.get((await h.crear({})).id)?.estudio, true)
  const suelto = h.sessions.create({ cardId: 'otra', cwd: m.cwd, title: 'x', model: 'codex:x' })
  h.sessions.send(suelto.id, 'Hola')
  assert.equal(h.opciones.get(suelto.id)?.estudio, false)
})

const dicho = (texto: string) => /<hermit>\n([\s\S]*)\n<\/hermit>/.exec(texto)?.[1] ?? ''
const HORIZONTAL = 'Formato: horizontal'
const VERTICAL = 'Formato: vertical'

test('lo que se cambia en el hilo llega al agente una vez, con el siguiente mensaje y sin abrir ningún turno', async (t) => {
  const h = preparar(t)
  const m = await h.crear({})
  h.contesta(m.id)
  h.sessions.cambiarEncargo(m.id, { formato: 'vertical' })
  h.sessions.cambiarEncargo(m.id, { voz: { id: 'Fola' }, duracion: '' })
  assert.equal(h.enviados.length, 1)
  assert.equal(h.sessions.meta(m.id)?.running, false)
  const { duracion: _, ...resto } = ENCARGO
  assert.deepEqual(h.sessions.meta(m.id)?.encargo, { ...resto, formato: 'vertical', voz: { id: 'Fola' } })
  h.sessions.steer(m.id, 'Más corto')
  assert.equal(bloques(h.enviados[1]), 1)
  assert.deepEqual(
    dicho(h.enviados[1]).match(/^(Formato|Duración|Voz|Música|Imágenes): .*$/gm),
    [
      VERTICAL,
      'Duración: ya no hay una elegida; la que pida el mensaje.',
      'Voz: genérala tú en AI Studio con la voz Fola (cómo, en video-base/VOZ.md).'
    ],
    'solo lo que cambió'
  )
  assert.match(h.enviados[1], /acaba de cambiar[\s\S]*manda sobre lo que se dijo antes[\s\S]*rehacerlo/)
  assert.ok(h.enviados[1].endsWith('</hermit>\n\nMás corto'))
  h.sessions.steer(m.id, 'Y con sol')
  h.contesta(m.id)
  h.sessions.steer(m.id, 'Otra')
  assert.deepEqual(h.enviados.slice(2), ['Y con sol', 'Otra'])
  assert.ok(!('encargoDicho' in h.sessions.meta(m.id)!))
})

test('volver a lo de antes no le dice nada, y un cambio espera a que pase un comando o un reinicio', async (t) => {
  const h = preparar(t)
  const m = await h.crear({})
  h.contesta(m.id)
  h.sessions.cambiarEncargo(m.id, { formato: 'vertical' })
  h.sessions.cambiarEncargo(m.id, { formato: 'horizontal' })
  h.sessions.steer(m.id, 'Hola')
  assert.equal(h.enviados[1], 'Hola')
  h.contesta(m.id)
  h.sessions.cambiarEncargo(m.id, { imagenes: 'chatgpt' })
  h.sessions.steer(m.id, '/context')
  assert.equal(h.enviados[2], '/context')
  h.contesta(m.id)
  h.sessions.closeAll()
  h.abrir().steer(m.id, 'Sigue')
  assert.match(dicho(h.enviados[3]), /^Imágenes: con ChatGPT/m)
  assert.match(dicho(h.enviados[3]), /Úsalo en lo que hagas desde ahora/)
})

test('si el mensaje del cambio no llegó, va otra vez; otro cambio mientras viaja también cuenta', async (t) => {
  const h = preparar(t)
  const m = await h.crear({})
  h.contesta(m.id)
  h.sessions.cambiarEncargo(m.id, { formato: 'vertical' })
  h.sessions.steer(m.id, 'Uno')
  h.emitir(m.id, FALLO)
  h.sessions.steer(m.id, 'Dos')
  assert.match(dicho(h.enviados[2]), /acaba de cambiar[\s\S]*\nFormato: vertical\n/)
  // El de «Dos» aún no se ha leído: volver a lo del principio también es un cambio.
  h.sessions.cambiarEncargo(m.id, { formato: 'horizontal' })
  h.sessions.steer(m.id, 'Tres')
  assert.match(dicho(h.enviados[3]), /acaba de cambiar[\s\S]*\nFormato: horizontal\n/)
  assert.ok(!h.enviados[3].includes(VERTICAL))
})

test('tras perder la sesión, cada línea va una vez y ninguna es la de antes del cambio', async (t) => {
  const h = preparar(t)
  const m = await h.crear({})
  h.contesta(m.id)
  h.compactar(m.id)
  h.sessions.cambiarEncargo(m.id, { formato: 'vertical' })
  h.sessions.steer(m.id, 'Uno')
  assert.deepEqual(veces(h.enviados[1], [VERTICAL, HORIZONTAL, ...LINEAS.slice(1)]), [1, 0, 1, 1, 1, 1])
  h.contesta(m.id)
  h.emitir(m.id, { ...FALLO, relevo: 'espera' } as AgentEvent)
  h.sessions.steer(m.id, 'Dos')
  assert.deepEqual(veces(h.enviados[2], [VERTICAL, HORIZONTAL, ...LINEAS.slice(1)]), [1, 0, 1, 1, 1, 1])
  assert.match(h.enviados[2], /Usuario: Uno\n\(Antes de este mensaje cambió en los selectores: Formato: vertical\)/)
  assert.doesNotMatch(h.enviados[2], /acaba de cambiar/, 'ese cambio ya lo sabía')
})

test('solo entra lo que la card ofrece, y lo que no vale deja el encargo como estaba', async (t) => {
  const h = preparar(t)
  const m = await h.crear({})
  const imagen = await h.crear({ cardId: 'imagen', encargo: { formato: '1:1' } })
  for (const [id, dato] of [
    [m.id, { formato: '1:1' }],
    [m.id, { formato: '' }],
    [m.id, { voz: 3 }],
    [m.id, { clips: 'Veo 3.1 - Lite' }],
    [imagen.id, { duracion: '30 s' }]
  ] as const)
    assert.throws(() => h.sessions.cambiarEncargo(id, dato), { status: 400 }, JSON.stringify(dato))
  assert.deepEqual(h.sessions.meta(m.id)?.encargo, ENCARGO)
  const sin = await h.crear({ encargo: undefined })
  assert.throws(() => h.sessions.cambiarEncargo(sin.id, { formato: 'vertical' }), { status: 404 })
})

test('un hilo de antes se puede cambiar, y un video del lote que espera arranca con el cambio', async (t) => {
  const h = preparar(t)
  const m = await h.crear({ text: ['Un faro', ...LINEAS].join('\n\n'), encargo: undefined })
  h.contesta(m.id)
  h.sessions.cambiarEncargo(m.id, { formato: 'vertical' })
  assert.deepEqual(h.sessions.meta(m.id)?.encargo?.duracion, '30 s')
  h.sessions.steer(m.id, 'Sigue')
  assert.match(dicho(h.enviados[1]), /\nFormato: vertical\n/)
  const metas: SessionMeta[] = await h.pedir('/api/lotes', {
    text: 'Faros',
    enlaces: Array.from({ length: 20 }, (_, i) => `https://a.test/${i}`),
    encargo: ENCARGO
  })
  const ultimo = metas.at(-1)!.id
  const antes = h.enviados.length
  h.sessions.cambiarEncargo(ultimo, { formato: 'vertical' })
  assert.equal(h.enviados.length, antes, 'sigue esperando')
  h.sessions.empezarYa(ultimo)
  assert.match(dicho(h.enviados.at(-1)!), /\nFormato: vertical\n/)
})
