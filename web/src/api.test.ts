import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test, { afterEach, type TestContext } from 'node:test'
import { transformSync } from 'esbuild'
import { ponerIdioma } from '../../shared/idioma.ts'
import { api, avisarAlSalir, bajarArchivo, ErrorApi, RUTA_DESCONOCIDA, subirArchivo } from './api.ts'
import { componentes } from './react-de-prueba.ts'

const fetchReal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchReal
  ponerIdioma('es-419')
})

/** Un servidor de mentira que contesta siempre lo mismo, y lo que se le pidió. */
function simular(respuesta: Response | Error) {
  const llamadas: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    llamadas.push({ url, init })
    if (respuesta instanceof Error) throw respuesta
    return respuesta
  }) as typeof fetch
  return llamadas
}
const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status })
const archivo = new File(['x'], 'foto.png', { type: 'image/png' })

test('subirArchivo manda el archivo de cuerpo, una vez, y devuelve lo que contestó el servidor', async () => {
  const llamadas = simular(json({ llave: 'k', url: '/u' }))
  const r = await subirArchivo<{ llave: string; url: string }>('/api/x?tipo=image%2Fpng', archivo)
  assert.deepEqual(r, { ok: true, status: 200, datos: { llave: 'k', url: '/u' } })
  // Sin `headers`: el tipo lo pone el navegador con el del archivo.
  assert.deepEqual(llamadas, [{ url: '/api/x?tipo=image%2Fpng', init: { method: 'POST', body: archivo } }])
  assert.equal(llamadas[0].init?.body, archivo, 'el mismo archivo, no una copia')
})

test('subirArchivo manda el content-type que se le pide', async () => {
  const llamadas = simular(json({}))
  await subirArchivo('/api/x', archivo, 'audio/wav')
  assert.deepEqual(llamadas[0].init?.headers, { 'content-type': 'audio/wav' })
})

test('subirArchivo no lanza por una respuesta mala: con JSON trae su error y sin JSON, nada', async () => {
  const conJson = simular(json({ error: 'Pasa de 8 MB.' }, 413))
  assert.deepEqual(await subirArchivo('/api/x', archivo), {
    ok: false,
    status: 413,
    datos: { error: 'Pasa de 8 MB.' }
  })
  assert.equal(conJson.length, 1)
  for (const status of [200, 404, 502]) {
    const sinJson = simular(new Response('<html>', { status, headers: { 'content-type': 'text/html' } }))
    assert.deepEqual(await subirArchivo('/api/x', archivo), { ok: status === 200, status, datos: undefined })
    assert.equal(sinJson.length, 1)
  }
})

/** El error con que falla la promesa. */
const fallo = async (p: Promise<unknown>) =>
  p.then(
    () => assert.fail('debía fallar'),
    (e: ErrorApi) => e
  )

test('el error de `api` trae el texto del servidor, su estado y su clave, si la dio', async () => {
  simular(json({ error: 'Ya se está liberando espacio.', clave: 'espacio.ocupado' }, 409))
  const e = await fallo(api('/api/espacio', {}))
  assert.deepEqual([e.message, e.status, e.clave], ['Ya se está liberando espacio.', 409, 'espacio.ocupado'])
  simular(json({ error: 'Se rompió.' }, 500))
  assert.equal((await fallo(api('/api/x', {}))).clave, undefined)
})

test('una ruta que el servidor aún no conoce se reconoce por su clave, en los dos idiomas', async () => {
  const pagina = () => new Response('<html>', { headers: { 'content-type': 'text/html' } })
  simular(pagina())
  let e = await fallo(api('/api/x', {}))
  assert.equal(e.message, 'El servidor aún no conoce esta función: pulsa «Reiniciar backend».')
  assert.equal(e.clave, RUTA_DESCONOCIDA)
  ponerIdioma('en')
  simular(pagina())
  e = await fallo(api('/api/x', {}))
  assert.equal(e.message, 'The server doesn’t know this feature yet: click “Restart backend”.')
  assert.equal(e.clave, RUTA_DESCONOCIDA)
})

test('avisarAlSalir manda su JSON una vez, aunque la página se cierre, y un fallo no molesta a nadie', async () => {
  const llamadas = simular(new TypeError('Failed to fetch'))
  avisarAlSalir('/api/x', { token: 't' })
  await new Promise(setImmediate) // un rechazo sin atender haría fallar esta prueba
  const init = {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"token":"t"}',
    keepalive: true
  }
  assert.deepEqual(llamadas, [{ url: '/api/x', init }])
})

test('avisarAlSalir dice si cabe en lo que el navegador deja mandar al cerrarse, contando lo que ya va en camino', async () => {
  const keepalive = () => llamadas.map((l) => l.init?.keepalive)
  const llamadas = simular(json({ ok: true }))
  assert.equal(avisarAlSalir('/api/x', 'á'.repeat(20_000)), true)
  assert.equal(avisarAlSalir('/api/x', 'á'.repeat(20_000)), false, 'cuentan los bytes, no las letras')
  assert.deepEqual(keepalive(), [true, undefined], 'lo que no cabe va igual')
  await new Promise(setImmediate)
  assert.equal(avisarAlSalir('/api/x', 'á'.repeat(20_000)), true, 'lo que ya contestó no cuenta')
})

/** Sin red, se pide una vez y sale el error de `fetch` tal cual. `api()`, al leer, reintentaría cada 1,5 s. */
async function unaVez(pedir: () => Promise<unknown>) {
  const fallo = new TypeError('Failed to fetch')
  const llamadas = simular(fallo)
  const esperas: number[] = []
  const relojReal = globalThis.setTimeout
  // Con el reloj adelantado, los reintentos de 15 s se verían al momento.
  globalThis.setTimeout = ((f: () => void, ms: number) => (esperas.push(ms), relojReal(f, 0))) as typeof setTimeout
  try {
    // El mismo error de siempre, sin cambiarle el texto.
    await assert.rejects(pedir(), (e) => e === fallo)
  } finally {
    globalThis.setTimeout = relojReal
  }
  assert.equal(llamadas.length, 1, 'se pide una sola vez')
  assert.deepEqual(esperas, [], 'no espera para reintentar')
}

test('sin respuesta, una subida va una sola vez y lanza el error de fetch', () =>
  unaVez(() => subirArchivo('/api/x', archivo)))

test('sin respuesta, una bajada va una sola vez y lanza el error de fetch', async () => {
  await unaVez(() => bajarArchivo('/a.mp3', 'blob'))
  await unaVez(() => bajarArchivo('/a.md', 'texto'))
})

test('bajarArchivo da el blob con su tipo, o el texto', async () => {
  const llamadas = simular(new Response('audio', { headers: { 'content-type': 'audio/mpeg' } }))
  const blob = await bajarArchivo('/a.mp3', 'blob')
  assert.equal(blob.type, 'audio/mpeg')
  assert.equal(await blob.text(), 'audio')
  assert.deepEqual(llamadas, [{ url: '/a.mp3', init: undefined }])
  simular(new Response('# Título\n'))
  assert.equal(await bajarArchivo('/a.md', 'texto'), '# Título\n')
})

test('bajarArchivo lanza con el estado si la respuesta es mala, y no da su cuerpo por bueno', async () => {
  for (const como of ['blob', 'texto'] as const) {
    const llamadas = simular(json({ error: 'no está' }, 404))
    await assert.rejects(
      bajarArchivo('/a', como as 'blob'),
      (e) => e instanceof ErrorApi && e.status === 404 && e.message === 'El servidor respondió 404'
    )
    assert.equal(llamadas.length, 1)
  }
})

test('bajarArchivo da los bytes o el JSON, y pasa la caché y el corte tal cual', async () => {
  const { signal } = new AbortController()
  let llamadas = simular(new Response('audio'))
  assert.equal(new TextDecoder().decode(await bajarArchivo('/a.wav', 'buffer', { signal })), 'audio')
  assert.deepEqual(llamadas, [{ url: '/a.wav', init: { signal } }])
  assert.equal(llamadas[0].init?.signal, signal, 'el mismo corte')
  llamadas = simular(json({ a: 1 }))
  assert.deepEqual(await bajarArchivo('/a.json', 'json', { cache: 'no-store' }), { a: 1 })
  assert.deepEqual(llamadas, [{ url: '/a.json', init: { cache: 'no-store' } }])
})

test('bajarArchivo no da por JSON un error ni la página', async () => {
  simular(json({ error: 'no está' }, 404))
  await assert.rejects(bajarArchivo('/a.json', 'json'), (e) => e instanceof ErrorApi && e.status === 404)
  simular(pagina())
  await assert.rejects(bajarArchivo('/a.json', 'json'), SyntaxError)
})

// ---------- Las peticiones del Editor ----------

/** La página de Hermit en vez de lo pedido: así contesta una ruta que el servidor aún no conoce. */
const pagina = (status = 200) =>
  new Response('<!doctype html><title>Hermit</title>', { status, headers: { 'content-type': 'text/html' } })
/** Todo lo que no es lo pedido: un error con su JSON, uno sin él, la página y ninguna respuesta. */
const FALLOS: [string, () => Response | Error][] = [
  ['404', () => json({ error: 'No existe' }, 404)],
  ['500', () => json({ error: 'se rompió' }, 500)],
  ['500 sin JSON', () => pagina(500)],
  ['la página con 200', () => pagina()],
  ['sin respuesta', () => new TypeError('Failed to fetch')]
]

/** Lo que un archivo de `web/src/` tiene dentro sin exportar, y lo que exporte `mas`. Los demás componentes no se cargan, salvo los avisos (`Toast`) y los textos (`idioma`). */
async function deDentro<T>(archivo: string, nombres: string[], mas = '') {
  const fuente = readFileSync(join(import.meta.dirname, archivo), 'utf8').replaceAll(', useSyncExternalStore', '')
  const { code } = transformSync(fuente, { loader: 'tsx', jsx: 'automatic' })
  const vacios = [...code.matchAll(/ from "\.\/([\w-]+)"/g)]
    .map((m) => m[1])
    .filter((m) => m !== 'Toast' && m !== 'idioma' && existsSync(join(import.meta.dirname, `${m}.tsx`)))
  return componentes<T>(`${code}\nexport { ${nombres.join(', ')} }\n${mas}`, new RegExp(`^\\./(${vacios.join('|')})$`))
}

test('un guion o una línea que no llegó no se pinta: se queda el de antes', async () => {
  type Leer = (url?: string) => unknown
  const { montar, jsx, useJson } = await deDentro<{ useJson: Leer }>('Editor.tsx', ['useJson'])
  const props = { url: '/guion?t=1' }
  let visto: unknown
  for (const [que, fallo] of FALLOS) {
    props.url = '/guion?t=1'
    const pieza = montar(
      jsx((p: { url: string }) => {
        visto = useJson(p.url)
      }, props)
    )
    const llamadas = simular(json({ parrafos: [] }))
    await pieza.ver()
    assert.deepEqual(visto, { parrafos: [] })
    assert.deepEqual(llamadas, [{ url: '/guion?t=1', init: undefined }])
    simular(fallo())
    props.url = '/guion?t=2'
    await pieza.ver()
    assert.deepEqual(visto, { parrafos: [] }, que)
    pieza.quitar()
  }
})

type Ed = { subtitulos?: { tamano?: number; fuente?: string }; escenas?: object }
type Edicion = { ed?: Ed | null; error: string; cambiar(fn: (e: Ed) => Ed): void }

type Contesta = Response | Error | Promise<Response | Error>
type Servidor = { leer(): Contesta; guardar(cuerpo: string): Contesta }

/** `useEdicion` montado, con un servidor que contesta lo que diga `leer` y `guardar`, y los avisos que salen de él. */
async function edicion(
  t: TestContext,
  preparar?: (s: Servidor) => void,
  modulo = () => deDentro<{ useEdicion(id: string): Edicion }>('Editor.tsx', ['useEdicion'])
) {
  t.mock.timers.reset()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ventana = new EventTarget()
  const avisos: { nombre: string; dato: unknown }[] = []
  const pedidas: { url: string; init?: RequestInit }[] = []
  Object.assign(globalThis, {
    addEventListener: ventana.addEventListener.bind(ventana),
    removeEventListener: ventana.removeEventListener.bind(ventana),
    dispatchEvent: (e: CustomEvent) => {
      avisos.push({ nombre: e.type, dato: e.detail })
      return ventana.dispatchEvent(e)
    }
  })
  const servidor: Servidor = {
    leer: () => json({ escenas: { a: { entrada: 'fundido' } } }),
    guardar: () => json({ ok: true })
  }
  preparar?.(servidor)
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    pedidas.push({ url, init })
    const r = await (init?.method === 'POST' ? servidor.guardar(String(init.body)) : servidor.leer())
    if (r instanceof Error) throw r
    return r
  }) as typeof fetch
  const { montar, jsx, useEdicion } = await modulo()
  const panel = { actual: undefined as unknown as Edicion, dibujos: 0 }
  const abrir = async () => {
    const pieza = montar(
      // Con `memo`: solo se dibuja si cambió su estado.
      jsx(
        {
          tipo: () => {
            panel.dibujos++
            panel.actual = useEdicion('s1')
          }
        },
        {}
      )
    )
    t.after(() => pieza.quitar())
    await pieza.ver()
    return pieza
  }
  const pieza = await abrir()
  let abierta = true
  const cerrar = () => {
    abierta = false
    pieza.quitar()
  }
  /** Pasa el rato que el guardado espera a que se deje de tocar. */
  const guardar = async () => {
    t.mock.timers.tick(300)
    if (abierta) await pieza.ver()
    else for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r))
  }
  const guardadas = () => pedidas.filter((p) => p.init?.method === 'POST')
  return { panel, pieza, abrir, cerrar, servidor, avisos, pedidas, guardadas, guardar }
}
const conTamano =
  (tamano: number) =>
  (e: Ed): Ed => ({ ...e, subtitulos: { ...e.subtitulos, tamano } })

test('la edición se lee, se manda al monitor, se guarda y se avisa, en ese orden', async (t) => {
  const { panel, pieza, avisos, pedidas, guardar } = await edicion(t)
  assert.deepEqual(panel.actual.ed, { escenas: { a: { entrada: 'fundido' } } })
  assert.equal(panel.dibujos, 2, 'uno al montar y otro con lo leído')
  // Varios cambios seguidos: cada uno al monitor en el acto; al disco, solo el último.
  panel.actual.cambiar(conTamano(80))
  panel.actual.cambiar(conTamano(90))
  const nueva = { escenas: { a: { entrada: 'fundido' } }, subtitulos: { tamano: 90 } }
  assert.deepEqual(avisos, [
    { nombre: 'hermit-edicion-viva', dato: { sessionId: 's1', edicion: { ...nueva, subtitulos: { tamano: 80 } } } },
    { nombre: 'hermit-edicion-viva', dato: { sessionId: 's1', edicion: nueva } }
  ])
  await pieza.ver()
  assert.equal(panel.dibujos, 3, 'los dos cambios seguidos, uno solo')
  await guardar()
  assert.deepEqual(avisos.slice(2), [{ nombre: 'hermit-edicion', dato: 's1' }], 'al guardar, un solo aviso')
  const leer = {
    url: '/api/sessions/s1/archivo?ruta=public%2Fedicion.json',
    init: { cache: 'no-store' }
  }
  const headers = { 'content-type': 'application/json' }
  const escribir = {
    url: '/api/sessions/s1/edicion',
    init: { method: 'POST', headers, body: JSON.stringify(nueva) }
  }
  assert.deepEqual(pedidas, [leer, escribir, leer])
  assert.equal(panel.actual.error, '')
  assert.equal(panel.dibujos, 4, 'y otro con lo guardado')
})

test('un guardado que falló no se da por hecho: lo dice, no avisa y no pierde lo cambiado', async (t) => {
  const { panel, servidor, avisos, guardadas, guardar } = await edicion(t)
  for (const [que, fallo] of FALLOS) {
    const antes = guardadas().length
    servidor.guardar = fallo
    panel.actual.cambiar(conTamano(80))
    await guardar()
    const suTexto = { '404': 'No existe', '500': 'se rompió' }[que] ?? 'No se pudo guardar'
    assert.equal(panel.actual.error, suTexto, que)
    assert.equal(guardadas().length, antes + 1, `${que}: se manda una sola vez`)
    assert.equal(panel.actual.ed?.subtitulos?.tamano, 80, que)
  }
  assert.ok(!avisos.some((a) => a.nombre === 'hermit-edicion'), 'nadie relee como si se hubiera guardado')
  // El siguiente cambio lleva también lo que no se pudo guardar, y quita el error.
  servidor.guardar = () => json({ ok: true })
  panel.actual.cambiar((e) => ({ ...e, subtitulos: { ...e.subtitulos, fuente: 'inter' } }))
  await guardar()
  assert.deepEqual(JSON.parse(String(guardadas().at(-1)?.init?.body)).subtitulos, { tamano: 80, fuente: 'inter' })
  assert.equal(panel.actual.error, '')
})

/** Un servidor con su archivo: guarda lo que le mandan y lo da al leer, salvo que `falla` diga otra cosa. */
async function conArchivo(
  t: TestContext,
  archivo: Ed,
  falla?: () => Response | Error,
  modulo?: Parameters<typeof edicion>[2]
) {
  const disco = { archivo, falla }
  const e = await edicion(
    t,
    (servidor) => {
      servidor.leer = () => disco.falla?.() ?? json(disco.archivo)
      servidor.guardar = (cuerpo) => {
        disco.archivo = JSON.parse(cuerpo)
        return json({ ok: true })
      }
    },
    modulo
  )
  return { ...e, disco }
}
const GUARDADA: Ed = { escenas: { a: { entrada: 'fundido' } }, subtitulos: { fuente: 'inter' } }
const SIN_GUARDAR = 'No se pudo leer la edición guardada. El cambio no se guardó: inténtalo otra vez.'
// Un 404 es que aún no hay archivo: una edición vacía, no un fallo.
const SIN_LECTURA = FALLOS.filter(([que]) => que !== '404')

test('tras una lectura que falló, un cambio no borra lo que había guardado', async (t) => {
  for (const [que, fallo] of SIN_LECTURA) {
    const { panel, pieza, disco, avisos, guardar } = await conArchivo(t, GUARDADA)
    panel.actual.cambiar(conTamano(80))
    // Se guarda bien, y falla la lectura que sigue a todo guardado.
    disco.falla = fallo
    await guardar()
    const con80 = { ...GUARDADA, subtitulos: { fuente: 'inter', tamano: 80 } }
    assert.deepEqual(disco.archivo, con80, que)
    assert.equal(panel.actual.error, '')

    // Sin poder leer, nada se escribe encima: el cambio se quita y se dice.
    avisos.length = 0
    panel.actual.cambiar(conTamano(90))
    await guardar()
    assert.deepEqual(disco.archivo, con80, `${que}: el archivo sigue entero`)
    assert.deepEqual(panel.actual.ed, con80, `${que}: el campo enseña lo que hay`)
    assert.equal(panel.actual.error, SIN_GUARDAR)
    assert.equal(avisos.length, 0, 'ni el monitor ni los demás paneles ven un cambio que no fue')

    // Otra ventana lo cambió mientras. Al volver a leer, los cambios van encima de eso, los dos y en orden.
    disco.archivo = { escenas: { b: { entrada: 'destello' } }, subtitulos: { tamano: 60 } }
    disco.falla = undefined
    panel.actual.cambiar(conTamano(100))
    panel.actual.cambiar((e) => ({ ...e, subtitulos: { ...e.subtitulos, fuente: 'anton', tamano: 110 } }))
    await guardar()
    assert.deepEqual(disco.archivo, {
      escenas: { b: { entrada: 'destello' } },
      subtitulos: { tamano: 110, fuente: 'anton' }
    })
    assert.deepEqual(panel.actual.ed, disco.archivo)
    assert.equal(panel.actual.error, '')
    assert.deepEqual(
      avisos.map((a) => a.dato),
      [{ sessionId: 's1', edicion: disco.archivo }, 's1']
    )
    pieza.quitar()
  }
})

test('sin haber podido leer nunca, no se enseña una edición vacía ni se guarda encima', async (t) => {
  for (const [que, fallo] of SIN_LECTURA) {
    const { panel, pieza, disco, guardadas, guardar } = await conArchivo(t, GUARDADA, fallo)
    assert.equal(panel.actual.ed, null, que)
    panel.actual.cambiar(conTamano(80))
    await guardar()
    assert.equal(guardadas().length, 0, que)
    assert.deepEqual([panel.actual.ed, panel.actual.error], [null, SIN_GUARDAR])
    // El mensaje se va en cuanto una lectura vale, también si la pidió otro panel.
    disco.falla = undefined
    dispatchEvent(new CustomEvent('hermit-edicion', { detail: 's1' }))
    await pieza.ver()
    assert.deepEqual([panel.actual.ed, panel.actual.error], [GUARDADA, ''])
    panel.actual.cambiar(conTamano(80))
    await guardar()
    assert.deepEqual(disco.archivo, { ...GUARDADA, subtitulos: { fuente: 'inter', tamano: 80 } })
    pieza.quitar()
  }
})

test('lo cambiado antes de la primera lectura llega también al monitor', async (t) => {
  const { panel, pieza, disco, avisos, guardar } = await conArchivo(t, GUARDADA, () => new TypeError('sin red'))
  panel.actual.cambiar(conTamano(80))
  assert.equal(avisos.length, 0, 'todavía no se sabe qué hay debajo')
  // La lectura buena llega por otro lado antes de que toque guardar.
  disco.falla = undefined
  dispatchEvent(new CustomEvent('hermit-edicion', { detail: 's1' }))
  await pieza.ver()
  avisos.length = 0
  await guardar()
  const nueva = { ...GUARDADA, subtitulos: { fuente: 'inter', tamano: 80 } }
  assert.deepEqual(
    avisos.map((a) => a.dato),
    [{ sessionId: 's1', edicion: nueva }, 's1']
  )
  assert.deepEqual(disco.archivo, nueva)
})

test('sin archivo todavía, la edición empieza vacía y se guarda', async (t) => {
  const { panel, disco, guardar } = await conArchivo(t, {}, () => json({ error: 'No existe' }, 404))
  assert.deepEqual(panel.actual.ed, {})
  panel.actual.cambiar(conTamano(80))
  await guardar()
  assert.deepEqual(disco.archivo, { subtitulos: { tamano: 80 } })
  assert.equal(panel.actual.error, '')
})

test('lo que se cambia mientras llega una lectura se queda, en orden', async (t) => {
  const { panel, pieza, servidor, disco, guardar } = await conArchivo(t, GUARDADA, () => new TypeError('sin red'))
  const leer = servidor.leer
  let contestar = () => {}
  servidor.leer = () =>
    new Promise((r) => {
      contestar = () => r(leer())
    })
  disco.falla = undefined
  panel.actual.cambiar(conTamano(80))
  await guardar()
  // La lectura de antes de guardar sigue en camino.
  panel.actual.cambiar((e) => ({ ...e, subtitulos: { ...e.subtitulos, tamano: (e.subtitulos?.tamano ?? 0) + 5 } }))
  contestar()
  await pieza.ver()
  servidor.leer = leer
  await guardar()
  assert.deepEqual(disco.archivo, { ...GUARDADA, subtitulos: { fuente: 'inter', tamano: 85 } })
  assert.deepEqual(panel.actual.ed, disco.archivo)
})

test('una lectura que llega tarde no tapa la que se pidió después', async (t) => {
  const { panel, pieza, servidor, disco, guardar } = await conArchivo(t, GUARDADA)
  const leer = servidor.leer
  const vieja = structuredClone(GUARDADA)
  let contestar = () => {}
  servidor.leer = () =>
    new Promise((r) => {
      contestar = () => r(json(vieja))
    })
  const releer = () => dispatchEvent(new CustomEvent('hermit-edicion', { detail: 's1' }))
  releer()
  // Otra ventana guarda, se vuelve a leer, y esa lectura contesta antes que la primera.
  servidor.leer = leer
  disco.archivo = { escenas: { b: { entrada: 'destello' } }, subtitulos: { tamano: 60 } }
  releer()
  await pieza.ver()
  contestar()
  await pieza.ver()
  assert.deepEqual(panel.actual.ed, disco.archivo)
  panel.actual.cambiar((e) => ({ ...e, subtitulos: { ...e.subtitulos, fuente: 'anton' } }))
  await guardar()
  assert.deepEqual(disco.archivo, {
    escenas: { b: { entrada: 'destello' } },
    subtitulos: { tamano: 60, fuente: 'anton' }
  })
})

test('lo que falló con el panel cerrado se ve al abrirlo, y no se pierde', async (t) => {
  const { panel, abrir, cerrar, servidor, disco, guardadas, guardar } = await conArchivo(t, GUARDADA)
  const bien = servidor.guardar
  servidor.guardar = () => json({ error: 'se rompió' }, 500)
  panel.actual.cambiar(conTamano(80))
  cerrar()
  await guardar()
  assert.equal(guardadas().length, 1)
  const otra = await abrir()
  assert.equal(panel.actual.ed?.subtitulos?.tamano, 80)
  assert.equal(panel.actual.error, 'se rompió')
  // Con otro panel abierto a la vez, lo dice uno solo: ahora, el primero que se abrió.
  const primero = panel.actual
  const segunda = await abrir()
  assert.deepEqual([primero.error, panel.actual.error], ['se rompió', ''])
  segunda.quitar()
  panel.actual = primero
  // El agente cambia otra cosa después de que el panel leyera: el siguiente guardado va encima.
  disco.archivo = { ...GUARDADA, escenas: { b: { entrada: 'destello' } } }
  servidor.guardar = bien
  panel.actual.cambiar((e) => ({ ...e, subtitulos: { ...e.subtitulos, fuente: 'anton' } }))
  await guardar()
  assert.deepEqual(disco.archivo, {
    escenas: { b: { entrada: 'destello' } },
    subtitulos: { tamano: 80, fuente: 'anton' }
  })
  await otra.ver()
  assert.equal(panel.actual.error, '')
})

type Pildora = { estadoGuardado: string; errorGuardado?: string; onGuardarAhora(): Promise<boolean> }
/** La píldora del autoguardado junto a un panel abierto, con el mismo servidor. */
async function conPildora(t: TestContext) {
  const modulo = await deDentro<{
    useEdicion(id: string): Edicion
    PildoraGuardado(p: object): unknown
    toast: { error?(titulo: string, o: { descripcion: string }): void }
  }>('PildoraGuardado.tsx', ['toast'], "export { useEdicion } from './edicion'")
  const e = await conArchivo(t, GUARDADA, undefined, async () => modulo)
  const avisosVistos: string[] = []
  modulo.toast.error = (_titulo, o) => void avisosVistos.push(o.descripcion)
  const linea: Pildora = { estadoGuardado: 'guardado', onGuardarAhora: async () => true }
  let dibujos = 0
  const montada = modulo.montar(
    modulo.jsx(() => modulo.jsx({ tipo: modulo.PildoraGuardado }, { donde: DONDE, ...linea }), {}),
    (nombre) => {
      if (nombre === 'PildoraGuardado') dibujos++
    }
  )
  t.after(() => montada.quitar())
  const pildora = async () => {
    const { texto, nodos } = await montada.ver()
    const nodo = nodos.find((n) => n.props.className?.startsWith('rec-guardado '))
    assert.ok(nodo)
    return { texto, titulo: nodo.props.title, pulsar: nodo.props.onClick }
  }
  await pildora()
  return { ...e, avisosVistos, linea, pildora, dibujos: () => dibujos }
}
const DONDE = { sesion: 's1' }

test('la píldora dice la verdad de la edición a mano: pendiente, guardando y guardada', async (t) => {
  const { panel, servidor, guardar, pildora, dibujos, pedidas } = await conPildora(t)
  assert.equal((await pildora()).texto, 'Guardado')
  const antes = dibujos()
  panel.actual.cambiar(conTamano(80))
  panel.actual.cambiar(conTamano(90))
  assert.equal((await pildora()).texto, 'Sin guardar')
  let contestar = () => {}
  const bien = servidor.guardar
  servidor.guardar = (cuerpo) =>
    new Promise((r) => {
      contestar = () => r(bien(cuerpo))
    })
  await guardar()
  assert.equal((await pildora()).texto, 'Guardando…')
  contestar()
  assert.equal((await pildora()).texto, 'Guardado')
  assert.equal(dibujos() - antes, 3, 'uno por estado, no por cambio')
  assert.equal(pedidas.length, 3, 'leer, guardar y leer')
})

test('si la edición no se guardó, la píldora lo dice con el panel cerrado, y reintenta sobre lo de ahora', async (t) => {
  for (const [que, fallo] of FALLOS) {
    const { panel, cerrar, servidor, disco, guardar, pildora, pedidas } = await conPildora(t)
    const bien = servidor.guardar
    servidor.guardar = fallo
    panel.actual.cambiar(conTamano(80))
    cerrar()
    await guardar()
    assert.equal(pedidas.length, 2, 'leer y guardar')
    let p = await pildora()
    assert.equal(p.texto, 'Error · Reintentar', que)
    assert.equal(p.titulo, { '404': 'No existe', '500': 'se rompió' }[que] ?? 'No se pudo guardar')
    // Otro intento que tampoco puede: sin poder leer, no se escribe encima.
    servidor.guardar = bien
    disco.falla = () => new TypeError('sin red')
    p.pulsar?.()
    p = await pildora()
    assert.equal(p.texto, 'Error · Reintentar', que)
    assert.deepEqual(disco.archivo, GUARDADA, que)
    // Vuelve el servidor, y mientras el agente cambió lo suyo: quedan las dos cosas.
    disco.falla = undefined
    disco.archivo = { escenas: { b: { entrada: 'destello' } }, subtitulos: { fuente: 'anton' } }
    p.pulsar?.()
    assert.equal((await pildora()).texto, 'Guardado', que)
    assert.deepEqual(disco.archivo, {
      escenas: { b: { entrada: 'destello' } },
      subtitulos: { fuente: 'anton', tamano: 80 }
    })
  }
})

test('la píldora enseña lo peor de la línea y la edición, y guarda solo lo que falta', async (t) => {
  const { panel, linea, servidor, guardadas, guardar, pildora } = await conPildora(t)
  let lineas = 0
  linea.onGuardarAhora = async () => {
    lineas++
    return true
  }
  linea.estadoGuardado = 'guardando'
  assert.equal((await pildora()).texto, 'Guardando…')
  panel.actual.cambiar(conTamano(80))
  assert.equal((await pildora()).texto, 'Sin guardar')
  linea.estadoGuardado = 'error'
  linea.errorGuardado = 'el disco'
  let p = await pildora()
  assert.deepEqual([p.texto, p.titulo], ['Error · Reintentar', 'el disco'])
  linea.estadoGuardado = 'guardado'
  linea.errorGuardado = ''
  p = await pildora()
  p.pulsar?.()
  assert.equal((await pildora()).texto, 'Guardado')
  assert.deepEqual([lineas, guardadas().length], [0, 1], 'la línea ya estaba guardada')
  await guardar()
  assert.equal(guardadas().length, 1, 'lo ya guardado no se manda otra vez')
  // Con la línea al día, un fallo de la edición también es un fallo.
  const bien = servidor.guardar
  servidor.guardar = () => new TypeError('sin red')
  panel.actual.cambiar(conTamano(90))
  await guardar()
  linea.estadoGuardado = 'pendiente'
  p = await pildora()
  assert.equal(p.texto, 'Error · Reintentar')
  servidor.guardar = bien
  p.pulsar?.()
  await pildora()
  linea.estadoGuardado = 'guardado'
  assert.equal((await pildora()).texto, 'Guardado')
  assert.equal(lineas, 1)
})

test('lo cambiado mientras se guarda va después, también si ese guardado falló', async (t) => {
  for (const falla of [false, true]) {
    const { panel, pieza, servidor, disco, guardadas, guardar } = await conArchivo(t, GUARDADA)
    const bien = servidor.guardar
    let contestar = () => {}
    servidor.guardar = (cuerpo) =>
      new Promise((r) => {
        contestar = () => r(falla ? new TypeError('sin red') : bien(cuerpo))
      })
    panel.actual.cambiar(conTamano(80))
    await guardar()
    servidor.guardar = bien
    panel.actual.cambiar((e) => ({ ...e, subtitulos: { ...e.subtitulos, fuente: 'anton' } }))
    await guardar()
    assert.equal(guardadas().length, 1, 'uno a la vez')
    contestar()
    await pieza.ver()
    assert.equal(guardadas().length, 2)
    assert.deepEqual(disco.archivo, { ...GUARDADA, subtitulos: { fuente: 'anton', tamano: 80 } })
    assert.deepEqual([panel.actual.ed, panel.actual.error], [disco.archivo, ''])
    pieza.quitar()
  }
})

/** El servidor de verdad no acepta más de 500 líneas: dice 400, y el archivo sigue como estaba. */
function conTope(servidor: Servidor) {
  const bien = servidor.guardar
  servidor.guardar = (cuerpo) =>
    (JSON.parse(cuerpo).subtitulos?.frases?.length ?? 0) > 500
      ? json({ error: 'no vale', clave: 'estudio.edicionMala' }, 400)
      : bien(cuerpo)
}
const LARGA = Array.from({ length: 501 }, (_, i) => ({ palabras: [{ t: 'a', s: i, e: i + 1 }] }))
const conFrases = (e: Ed): Ed => ({ ...e, subtitulos: { ...e.subtitulos, frases: LARGA } as Ed['subtitulos'] })
const SOBRAN = 'Son 501 líneas y caben 500: junta algunas o importa menos.'

test('un cambio que el servidor no acepta se quita y se dice, y lo siguiente se guarda', async (t) => {
  const { panel, servidor, disco, avisos, guardadas, guardar, pildora } = await conPildora(t)
  conTope(servidor)
  panel.actual.cambiar(conFrases)
  await guardar()
  assert.deepEqual([panel.actual.ed, panel.actual.error], [GUARDADA, SOBRAN])
  assert.equal(guardadas().length, 1)
  assert.deepEqual(avisos.at(-1)?.dato, { sessionId: 's1', edicion: GUARDADA }, 'el monitor vuelve a lo guardado')
  assert.equal((await pildora()).texto, 'No se guardó · Ver', 'reintentar lo mismo no serviría')
  panel.actual.cambiar(conTamano(80))
  await guardar()
  assert.equal(guardadas().length, 2, 'el rechazado ya no va')
  assert.deepEqual(disco.archivo, { ...GUARDADA, subtitulos: { fuente: 'inter', tamano: 80 } })
  assert.equal(panel.actual.error, '')
  assert.equal((await pildora()).texto, 'Guardado')
})

test('de varios cambios a la vez, solo se quita el que el servidor no acepta', async (t) => {
  const { panel, pieza, servidor, disco, guardar, guardadas, pildora } = await conPildora(t)
  conTope(servidor)
  panel.actual.cambiar(conTamano(80))
  panel.actual.cambiar(conFrases)
  panel.actual.cambiar((e) => ({ ...e, escenas: { b: { entrada: 'destello' } } }))
  await guardar()
  const quedan = { escenas: { b: { entrada: 'destello' } }, subtitulos: { fuente: 'inter', tamano: 80 } }
  assert.deepEqual(disco.archivo, quedan)
  assert.deepEqual([panel.actual.ed, panel.actual.error], [quedan, SOBRAN])

  // Si a medias se cae la red, lo bueno que falta espera, y el motivo no se pierde.
  const bien = servidor.guardar
  let van = guardadas().length
  servidor.guardar = (cuerpo) => (guardadas().length - van > 2 ? new TypeError('sin red') : bien(cuerpo))
  panel.actual.cambiar(conFrases)
  panel.actual.cambiar(conTamano(90))
  await guardar()
  let p = await pildora()
  assert.deepEqual([p.texto, disco.archivo], ['Error · Reintentar', quedan])
  van = Infinity
  p.pulsar?.()
  p = await pildora()
  await pieza.ver()
  assert.equal(p.texto, 'No se guardó · Ver')
  assert.equal(panel.actual.error, SOBRAN)
  assert.deepEqual(disco.archivo, { ...quedan, subtitulos: { fuente: 'inter', tamano: 90 } })
})

test('con el panel cerrado, la píldora guarda el motivo hasta que se ve', async (t) => {
  for (const [error, status, motivo] of [
    ['no vale', 400, 'Ese valor no se puede guardar en este video. Prueba con otro.'],
    ['Este hilo no tiene una carpeta de video propia', 400, 'Este hilo no tiene una carpeta de video propia'],
    ['Es demasiado grande: el límite es de 16 MB.', 413, 'Es demasiado grande: el límite es de 16 MB.']
  ] as const) {
    const { panel, cerrar, servidor, disco, guardar, pildora, avisosVistos } = await conPildora(t)
    const bien = servidor.guardar
    servidor.guardar = () => json({ error, ...(error === 'no vale' && { clave: 'estudio.edicionMala' }) }, status)
    panel.actual.cambiar(conTamano(80))
    cerrar()
    await guardar()
    let p = await pildora()
    assert.deepEqual([p.texto, p.titulo], ['No se guardó · Ver', motivo])
    assert.deepEqual(disco.archivo, GUARDADA)
    p.pulsar?.()
    p = await pildora()
    assert.equal(p.texto, 'Guardado')
    assert.deepEqual(avisosVistos, [motivo], 'se enseña al pulsarla')
    servidor.guardar = bien
  }
})

test('reintentar una línea de subtítulo no pisa las que cambió el agente mientras', async (t) => {
  const frase = (texto: string, s: number) => ({ palabras: [{ t: texto, s, e: s + 1 }] })
  type Frases = { subtitulos?: { frases?: object[] } }
  const modulo = await deDentro<{ useEdicion(id: string): Edicion; SubtitulosPropiosEditor: unknown }>('Editor.tsx', [
    'useEdicion',
    'SubtitulosPropiosEditor'
  ])
  const inicial = { subtitulos: { frases: [frase('uno', 0), frase('dos', 1), frase('tres', 2)] } }
  const { servidor, disco, guardar } = await conArchivo(t, inicial as Ed, undefined, async () => modulo)
  const props = { sessionId: 's1', donde: DONDE, items: [], selId: 'sub-2', palabraIdx: 0, seleccionar() {}, irA() {} }
  const editor = modulo.montar(modulo.jsx(modulo.SubtitulosPropiosEditor, props))
  t.after(() => editor.quitar())
  const bien = servidor.guardar
  const escribir = async (texto: string) => {
    const campo = (await editor.ver()).nodos.find((n) => n.type === 'input' && n.props.type === 'text')
    campo?.props.onChange?.({ target: { value: texto } })
    await editor.ver()
  }
  servidor.guardar = () => new TypeError('sin red')
  await escribir('DOS')
  await guardar()
  // El agente quita la primera y reescribe la última.
  disco.archivo = { subtitulos: { frases: [frase('dos', 1), frase('TRES', 2)] } } as Ed
  servidor.guardar = bien
  await escribir('DOS!')
  await guardar()
  const dichas = (disco.archivo as Frases).subtitulos?.frases as ReturnType<typeof frase>[]
  assert.deepEqual(
    dichas.map((f) => f.palabras.map((p) => p.t).join(' ')),
    ['DOS!', 'TRES']
  )
})

test('las subidas del Editor mandan lo de siempre, y un error o la página no cuentan como subidas', async () => {
  type Subir = (donde: object, archivo: File) => Promise<unknown>
  const { importarArchivo } = await deDentro<{ importarArchivo: Subir }>('PanelMedios.tsx', [])
  const medio = { ok: true, medio: 'imagen', src: 'imagenes/foto.png' }
  const llamadas = simular(json(medio))
  assert.deepEqual(await importarArchivo({ sesion: 's1' }, archivo), medio)
  const init = { method: 'POST', body: archivo }
  assert.deepEqual(llamadas, [{ url: '/api/recortes/importar?sesion=s1&nombre=foto.png', init }])

  type Portada = { nodo: { props: { children: [false | { props: { onImportar(f: File): Promise<void> } }, unknown] } } }
  const { montar, jsx, usePortada } = await deDentro<{
    usePortada(sesion: string, donde: object, inicial: object, trabaja: boolean): Portada & { abrir(): void }
  }>('EditorPortada.tsx', [])
  let portada!: ReturnType<typeof usePortada>
  const donde = { sesion: 's1' }
  const pieza = montar(
    jsx(() => {
      portada = usePortada('s1', donde, { existe: true, url: '/a', vertical: true }, false)
    }, {})
  )
  await pieza.ver()
  portada.abrir()
  await pieza.ver()
  const importar = (f: File) => {
    const dialogo = portada.nodo.props.children[0]
    assert.ok(dialogo)
    return dialogo.props.onImportar(f)
  }
  const cambiada = () => !!portada.nodo.props.children[1]
  for (const [que, fallo] of FALLOS) {
    simular(fallo())
    await assert.rejects(importarArchivo({ sesion: 's1' }, archivo), Error, `medio, ${que}`)
    simular(fallo())
    await assert.rejects(importar(archivo), Error, `portada, ${que}`)
    await pieza.ver()
    assert.equal(cambiada(), false, `${que}: no dice que cambió`)
  }
  const subidas = simular(json({ ok: true, portada: { existe: true, url: '/b', vertical: true } }))
  await importar(archivo)
  await pieza.ver()
  assert.equal(cambiada(), true)
  assert.deepEqual(subidas, [{ url: '/api/recortes/portada?sesion=s1&nombre=foto.png', init }])
  pieza.quitar()
})

test('las ondas se piden igual que siempre', async () => {
  const { montar, jsx, OndaClip, Ondas } = await deDentro<{ OndaClip: unknown; Ondas: unknown }>('LineaDeTiempo.tsx', [
    'OndaClip',
    'Ondas'
  ])
  Object.assign(globalThis, { devicePixelRatio: 1 })
  const llamadas: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    llamadas.push({ url, init })
    return json({ error: 'se rompió' }, 500)
  }) as typeof fetch
  const clip = montar(jsx(OndaClip, { src: '/onda?a', porSeg: 10, duracion: 1, inicio: 0, fin: 1 }))
  const audios = [{ ruta: 'audio/a b.mp3', desde: 0, hasta: 1, recorte: 0 }]
  const pista = montar(jsx(Ondas, { sessionId: 's1', pistas: audios, porSeg: 10, izq: 0, ancho: 100 }))
  await clip.ver()
  await pista.ver()
  assert.deepEqual(
    llamadas.map((l) => l.url),
    ['/onda?a', '/api/sessions/s1/onda?ruta=audio%2Fa%20b.mp3']
  )
  assert.equal(llamadas[0].init, undefined)
  assert.deepEqual(Object.keys(llamadas[1].init ?? {}), ['signal'])
  clip.quitar()
  assert.equal(llamadas[1].init?.signal?.aborted, false)
  pista.quitar()
  assert.equal(llamadas[1].init?.signal?.aborted, true, 'al quitarse, corta la que iba')
})

test('Música: subir y categorizar mandan lo de siempre, y la página no es una pista añadida', async (t) => {
  let contesta: () => Response | Error = () => json({ ok: true, pista: 'nueva.mp3' })
  const mandadas: { url: string; init?: RequestInit }[] = []
  let leidas = 0
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') {
      leidas++
      return json({ pistas: [{ nombre: 'a.mp3', titulo: 'A', categoria: 'Calma' }] })
    }
    mandadas.push({ url, init })
    const r = contesta()
    if (r instanceof Error) throw r
    return r
  }) as typeof fetch
  const { montar, jsx, Musica } = await componentes<{ Musica: unknown }>(
    "export { Musica } from './Musica'",
    /^\.\/Reproductor$/
  )
  const pieza = montar(jsx(Musica, {}))
  t.after(() => pieza.quitar())
  const subir = async () => {
    const { nodos } = await pieza.ver()
    const campo = nodos.find((n) => n.props.type === 'file')
    const objetivo = { files: [archivo], value: '' }
    campo?.props.onChange?.({ target: objetivo, currentTarget: objetivo } as never)
    return (await pieza.ver()).nodos.find((n) => n.props.className === 'bad small')?.props.children
  }
  assert.equal(await subir(), undefined)
  assert.deepEqual(mandadas, [{ url: '/api/musica/subir?name=foto.png', init: { method: 'POST', body: archivo } }])
  assert.equal(leidas, 2, 'con la pista añadida, la lista se vuelve a leer')
  for (const [que, fallo] of FALLOS) {
    contesta = fallo
    assert.ok(await subir(), que)
  }
  assert.equal(leidas, 2, 'un fallo no cuenta como añadida')

  contesta = () => json({ ok: true })
  mandadas.length = 0
  const etiqueta = (await pieza.ver()).nodos.find((n) => n.props.list === 'musica-categorias')
  const objetivo = { value: 'Tensión' }
  assert.ok(etiqueta)
  const salir = etiqueta.props.onBlur as (e: object) => void
  salir({ target: objetivo, currentTarget: objetivo })
  await pieza.ver()
  const headers = { 'content-type': 'application/json' }
  const body = JSON.stringify({ pista: 'a.mp3', categoria: 'Tensión' })
  assert.deepEqual(mandadas, [{ url: '/api/musica/categoria', init: { method: 'POST', headers, body } }])
  const releidas = leidas
  for (const [que, fallo] of FALLOS) {
    contesta = fallo
    salir({ target: objetivo, currentTarget: objetivo })
    const { nodos } = await pieza.ver()
    assert.ok(nodos.find((n) => n.props.className === 'bad small')?.props.children, `categoría, ${que}`)
  }
  assert.equal(leidas, releidas, 'un fallo no cuenta como cambiada')
})

/**
 * ¿Usa el `fetch` del navegador? Lo dice esbuild, que entiende el código: cambia el `fetch` global por una marca, y no
 * toca comentarios, textos, `prefetch(`, `algo.fetch(` ni una variable de aquí que se llame igual.
 */
function usaFetch(codigo: string, loader: 'ts' | 'tsx' = 'tsx'): boolean {
  const marca = '__FETCH_DEL_NAVEGADOR__'
  const define = Object.fromEntries(['fetch', 'window.fetch', 'globalThis.fetch', 'self.fetch'].map((n) => [n, marca]))
  return transformSync(codigo, { loader, jsx: 'preserve', define }).code.includes(marca)
}

test('usaFetch no se confunde con comentarios, textos ni nombres parecidos', () => {
  for (const si of [
    "fetch('/a')",
    "const f = async () => (await fetch('/a')).json()",
    "window.fetch('/a')",
    "globalThis.fetch('/a')",
    'const pedir = fetch',
    "const a = <button onClick={() => void fetch('/a')}>Ir</button>",
    "fetch\n  ('/a')",
    "const u = 'https://a.b'; fetch(u)"
  ])
    assert.equal(usaFetch(si), true, si)
  for (const no of [
    "// fetch('/a')",
    "/* fetch('/a') */ const a = 1",
    "const a = <p>{/* fetch('/a') */} fetch('/a')</p>",
    'const a = "fetch(\'/a\')"',
    'const a = `fetch(${1})`',
    "prefetch('/a')",
    "cola.fetch('/a')",
    'const f = (fetch: () => void) => fetch()',
    'type F = typeof fetch'
  ])
    assert.equal(usaFetch(no), false, no)
})

test('nadie llama a fetch fuera de api.ts', () => {
  const web = import.meta.dirname
  const culpables = readdirSync(web, { recursive: true, encoding: 'utf8' })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== 'api.ts')
    .filter((f) => usaFetch(readFileSync(join(web, f), 'utf8'), f.endsWith('x') ? 'tsx' : 'ts'))
  assert.deepEqual(culpables, [], `usan fetch: ${culpables.join(', ')}. Pásalos a los ayudantes de web/src/api.ts`)
})
