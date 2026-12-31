import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { build } from 'esbuild'
import type { Browser, Page, Route } from 'playwright-core'
import type { AgentOptions } from '../../server/agent.ts'
import { CambiosDeTurnos, TOPES } from '../../server/cambios-turno.ts'
import { chromiumDelSistema } from '../../server/chromium.ts'
import { DeshacerTurnos, MOTIVOS as CLAVES } from '../../server/deshacer-turno.ts'
import { json, responderError } from '../../server/http.ts'
import { recortes } from '../../server/recortes.ts'
import { despachar, type Ruta } from '../../server/rutas.ts'
import type { Contexto } from '../../server/rutas/contexto.ts'
import { rutasSesionesAcciones } from '../../server/rutas/sesiones.ts'
import { Sessions } from '../../server/sessions.ts'
import { dicho, textos as textosServidor } from '../../server/textos/index.ts'
import { CLAVES_TURNO } from '../../shared/errores.ts'
import { ponerIdioma } from '../../shared/idioma.ts'
import type { AgentEvent, CambioArchivo, CambiosTurno, Card, ServerPush } from '../../shared/types.ts'
import { mensajeParaDeshacer } from './deshacer-turno.ts'
import { resumirCambios } from './fin-de-turno.ts'
import { ESPERA } from './navegador-de-prueba.ts'

/*
 * «Deshacer» en la tarjeta del último turno: cada estado, lo que se pide al servidor y lo que se le escribe al agente. En un
 * Chromium, con el hilo de verdad (`SessionView`); al final, contra las rutas y el guardado del Editor de verdad.
 */

const FIN = 15_000
/** Cada motivo, como se lee en español. */
const MOTIVOS = Object.fromEntries(
  Object.entries(CLAVES).map(([motivo, clave]) => [motivo, textosServidor('chat')[clave]])
) as Record<keyof typeof CLAVES, string>
const lista = (que: CambioArchivo['que'], ...rutas: string[]): CambioArchivo[] => rutas.map((ruta) => ({ ruta, que }))
const cambios = (deshacer?: CambiosTurno['deshacer'], mas: Partial<CambiosTurno> = {}): CambiosTurno => ({
  t: 'cambios',
  turno: FIN,
  lista: lista('cambiado', 'recortes.json'),
  ...(deshacer ? { deshacer } : {}),
  ...mas
})

test('lo que se le pide al agente nombra lo que cambió, y deja fuera lo de la persona', () => {
  const dice = (l: CambioArchivo[], mas?: number) =>
    mensajeParaDeshacer(resumirCambios(cambios(undefined, { lista: l, mas })))
  const cierre = 'No toques nada más, ni lo que haya cambiado yo. Si algo no se puede deshacer, dímelo.'
  assert.equal(
    dice(lista('cambiado', 'recortes.json')),
    `Deshaz lo que cambiaste en tu último turno. Deja como estaba antes: la línea de tiempo. ${cierre}`
  )
  assert.equal(
    dice([...lista('cambiado', 'recortes.json', 'voces/esc-03.json'), ...lista('borrado', 'a.png', 'b.png')], 2),
    `Deshaz lo que cambiaste en tu último turno. Deja como estaba antes: la línea de tiempo, la voz de esc-03 y 2 archivos más. Recupera lo que se borró: 2 imágenes. ${cierre}`
  )
  assert.equal(
    dice(lista('borrado', 'a.png')),
    `Deshaz lo que cambiaste en tu último turno. Recupera lo que se borró: 1 imagen. ${cierre}`
  )
})

test('en inglés, lo que se le pide al agente también va en inglés', (t) => {
  t.after(() => ponerIdioma('es-419'))
  ponerIdioma('en')
  const l = [...lista('cambiado', 'recortes.json', 'voces/esc-03.json'), ...lista('borrado', 'a.png', 'b.png')]
  assert.equal(
    mensajeParaDeshacer(resumirCambios(cambios(undefined, { lista: l, mas: 2 }))),
    'Undo what you changed in your last turn. Put back the way it was: the timeline, the voice for esc-03, and 2 more files. Restore what was deleted: 2 images. Don’t touch anything else, including anything I changed. If something can’t be undone, tell me.'
  )
})

/* ————— En Chromium ————— */

const { chromium } = createRequire(import.meta.url)('playwright-core') as typeof import('playwright-core')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (x) => x && existsSync(x)
)
const skip = CHROME ? false : 'sin Chromium (HERMIT_CHROME, o el de Playwright)'
const RAIZ = join(import.meta.dirname, '..', '..')
/** Cuenta qué componentes se dibujan de verdad en cada pasada de React, como en `paso-actual.test.ts`. */
const CONTADOR = `
globalThis.__name = (f) => f
// El chat del estudio, a su mínimo.
localStorage.setItem('hermit-estudio-chat-ancho', '320')
window.dibujos = {}
const mirar = (f, antes) => {
  if (typeof f.type === 'function' && f.tag !== 3 && (!antes || f.flags & 1)) {
    const n = f.type.name || '?'
    window.dibujos[n] = (window.dibujos[n] ?? 0) + 1
  }
  if (antes && f.child === antes.child) return
  for (let h = f.child; h; h = h.sibling) if (h !== h.alternate) mirar(h, antes ? h.alternate : null)
}
window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
  supportsFiber: true, checkDCE() {}, inject: () => 1, onCommitFiberUnmount() {},
  onCommitFiberRoot: (_, raiz) => mirar(raiz.current, raiz.current.alternate)
}`
const PAGINA = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { SessionView } from './AppSesion'
import { Timeline } from './Timeline'
import { ToastContainer } from './Toast'
import { eventos } from './eventos'
import { useRecortes } from './recortes-datos'
import { emitir, escuchar } from './senales'
import { ponerIdioma } from '../../shared/idioma'
${[...readFileSync(join(import.meta.dirname, 'main.tsx'), 'utf8').matchAll(/^import '\.\/[\w-]+\.css'/gm)].map((x) => x[0]).join('\n')}
const models = [{ id: 'claude-opus-5-5', label: 'Opus 5.5', efforts: ['low', 'high'], defaultEffort: 'high' }]
const card = { id: 'v', title: 'Un estilo', description: 'x', skill: 'v', produce: 'video', etapas: [{ nombre: 'Guion', listo: 'guion.md', fase: 'guion' }, { nombre: 'Montaje', listo: 'out/*.mp4', fase: 'video' }] }
const { editor, ...ficha } = JSON.parse(decodeURIComponent(location.hash.slice(1)) || '{}')
const hilo = (id, mas) => ({ id, cardId: 'v', title: 'Hilo ' + id, model: 'claude-opus-5-5', effort: 'high', cwd: '/p', createdAt: 1, updatedAt: 1, running: false, ...ficha, ...mas })
const releidas = []
escuchar('edicion', (id) => releidas.push(id))
Object.assign(window, { eventos, emitir, releidas, ponerIdioma })
function Pagina() {
  const [id, setId] = useState('uno')
  const [mas, ponerFicha] = useState({})
  Object.assign(window, { irA: setId, ponerFicha })
  return <><SessionView id={id} session={hilo(id, mas)} card={card} models={models} /><ToastContainer /></>
}
/** El Editor abierto, sin sus paneles: lo que ve y cómo guarda (\`useRecortes\`). */
function Editor() {
  const r = useRecortes({ sesion: editor })
  window.escribir = (texto) => r.mutar((p) => ({ ...p, textos: [...(p.textos ?? []), { id: 'mio', texto, desde: 0, hasta: 1 }] }))
  return <pre id="editor">{JSON.stringify({ listo: !!r.datos, hasta: r.ajustes['img-1']?.hasta, textos: r.textos.map((t) => t.texto), estado: r.estadoGuardado })}</pre>
}
const FONDO = []
const acciones = { editar() {}, reenviar: async () => {} }
const abierto = editor ?? 'uno'
eventos.conexion(true)
eventos.abrir(abierto, () => false)
createRoot(document.getElementById('root')).render(
  <main className="main">{editor ? <><Editor /><Timeline running={false} background={FONDO} sessionId={editor} acciones={acciones} /></> : <Pagina />}</main>
)
`
let navegador: Browser
let js = ''
let css = ''
before(async () => {
  if (skip) return
  const [r, b] = await Promise.all([
    build({
      stdin: { contents: PAGINA, resolveDir: import.meta.dirname, loader: 'tsx' },
      bundle: true,
      write: false,
      outdir: 'sin-escribir',
      jsx: 'automatic',
      keepNames: true,
      logLevel: 'silent',
      external: ['*.ttf', '*.woff2', '*.svg', '*.png', '*.webp'],
      define: { 'import.meta.env': '{}' }
    }),
    chromium.launch({ executablePath: CHROME })
  ])
  navegador = b
  const hoja = (f: { path: string }) => f.path.endsWith('.css')
  css = r.outputFiles.find(hoja)!.text
  js = r.outputFiles.find((f) => !hoja(f))!.text
})
after(() => navegador?.close())

async function pagina(ficha: object, api: (r: Route, ruta: string) => unknown, [width, height] = [1280, 800]) {
  const p = await (await navegador.newContext({ viewport: { width, height } })).newPage()
  p.setDefaultTimeout(ESPERA)
  await p.route('**/*', (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/web/src/')
      return r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><style>${css} html, body, #root, .main { height: 100%; }</style><div id="root"></div>`
      })
    if (pathname.startsWith('/api/')) return api(r, pathname)
    const archivo = join(RAIZ, pathname)
    return existsSync(archivo) ? r.fulfill({ path: archivo }) : r.abort()
  })
  await p.addInitScript(CONTADOR)
  await p.goto(`http://hermit.test/web/src/#${encodeURIComponent(JSON.stringify(ficha))}`)
  await p.evaluate(() => document.fonts.load('600 16px Inter', 'Añadir'))
  await p.addScriptTag({ content: js })
  return p
}

async function assertPronto(f: () => boolean | Promise<boolean>, que: string) {
  const fin = Date.now() + ESPERA
  while (!(await f())) {
    if (Date.now() > fin) assert.fail(`no llegó: ${que}`)
    await new Promise((r) => setTimeout(r, 10))
  }
}

const CAMPO = '.composer [role="textbox"]'
const turno = (at = FIN): AgentEvent[] => [
  { t: 'user', text: `Pedido ${at}`, at: at - 5000 },
  { t: 'turn_start', at: at - 5000 },
  { t: 'text', id: `r${at}`, delta: 'Listo, recorté la escena.' },
  { t: 'turn_end', at, ok: true, costUsd: 0.42 }
]
type Contesta = { status?: number; json: object } | 'cortar'
const bien = (accion: 'deshacer' | 'rehacer', aviso?: string): Contesta => ({
  json: { ok: true, accion, ...(aviso ? { aviso } : {}) }
})
const no = (error: string): Contesta => ({ status: 409, json: { error } })

/** Un hilo abierto. Cada pedido de deshacer espera a que la prueba lo conteste. */
async function abrir(
  events: AgentEvent[],
  ficha: object = {},
  tamano?: [number, number],
  /** Lo que contestan las demás lecturas, por el final de su ruta. */
  lecturas: Record<string, () => object> = {}
) {
  const pedidos: { cuerpo: { turno: number; accion: string }; contestar(c: Contesta): Promise<void> }[] = []
  const envios: string[] = []
  /** Lo que mandó a guardar el Editor. */
  const guardados: string[] = []
  const p = await pagina(
    ficha,
    (r, ruta) => {
      if (ruta.endsWith('/deshacer-turno'))
        return void pedidos.push({
          cuerpo: r.request().postDataJSON(),
          contestar: (c) => (c === 'cortar' ? r.abort() : r.fulfill(c))
        })
      if (ruta.endsWith('/send')) envios.push(ruta)
      if (ruta.startsWith('/api/recortes') && r.request().method() === 'POST') guardados.push(ruta)
      const lectura = r.request().method() === 'GET' && Object.keys(lecturas).find((x) => ruta.endsWith(x))
      if (lectura) return r.fulfill({ json: lecturas[lectura]() })
      if (ruta.endsWith('/historial')) return r.fulfill({ json: { events } })
      if (/^\/api\/sessions\/\w+$/.test(ruta)) return r.fulfill({ json: { meta: {}, events } })
      return r.fulfill({ status: 404, json: { error: 'sin servidor' } })
    },
    tamano
  )
  await p.locator('.timeline .turn-end').first().waitFor({ state: 'attached' })
  let n = events.length
  const tarjeta = p.locator('.fin-turno').last()
  return {
    p,
    envios,
    guardados,
    pedidos,
    tarjeta,
    async pedido(n: number) {
      await assertPronto(() => pedidos.length >= n, `el pedido ${n}`)
      return pedidos[n - 1]
    },
    llega: async (...mas: AgentEvent[]) => {
      await p.evaluate(([from, events]) => (window as any).eventos.llegan('uno', { from, events }), [n, mas] as const)
      n += mas.length
    },
    boton: (name: string) => tarjeta.getByRole('button', { name, exact: true }),
    /** Los de la tarjeta, sin el de la lista. */
    botones: async () => (await tarjeta.locator('.fin-pie button').allInnerTexts()).slice(1),
    dice: async () => (await tarjeta.getByRole('status').innerText()).trim(),
    campo: async () => (await p.locator(CAMPO).innerText()).trim(),
    releidas: () => p.evaluate(() => (window as any).releidas as string[]),
    cerrar: () => p.context().close()
  }
}
const DESHACER = { accion: 'deshacer' } as const
const REHACER = { accion: 'rehacer' } as const
const SE_DESHIZO = 'Se deshizo: la edición del video está como antes de este turno.'
const SE_REHIZO = 'Se rehízo: la edición del video está como la dejó este turno.'
const SIN_HERMIT = 'No se pudo hablar con Hermit: puede que se esté reiniciando. Intenta otra vez en unos segundos.'

test('cada estado con su botón y su texto, y sin él la tarjeta es la de antes', { skip }, async () => {
  const h = await abrir([...turno(), cambios()])
  assert.deepEqual(await h.botones(), [])
  assert.equal(await h.tarjeta.getByRole('status').count(), 0)
  for (const [deshacer, boton, texto] of [
    [DESHACER, 'Deshacer', ''],
    [REHACER, 'Rehacer', SE_DESHIZO],
    [{ motivo: MOTIVOS.otros }, 'Pedir que lo deshaga', MOTIVOS.otros],
    [{ motivo: MOTIVOS.persona }, 'Pedir que lo deshaga', MOTIVOS.persona]
  ] as const) {
    // El evento llega otra vez, y vale el último.
    await h.llega(cambios(deshacer))
    await h.boton(boton).waitFor()
    assert.deepEqual(await h.botones(), [boton])
    assert.equal(await h.dice(), texto)
    const id = await h.boton(boton).getAttribute('aria-describedby')
    assert.equal((await h.p.locator(`[id="${id}"]`).innerText()).trim(), texto)
  }
  await h.cerrar()
})

test('solo el último turno, con el hilo quieto y si se puede contestar', { skip }, async () => {
  const dos = 30_000
  const h = await abrir([...turno(), cambios(DESHACER), ...turno(dos), cambios(DESHACER, { turno: dos })])
  const con = async () =>
    Promise.all((await h.p.locator('.fin-turno').all()).map((t) => t.getByText('Deshacer', { exact: true }).count()))
  assert.deepEqual(await con(), [0, 1])
  // Empieza otro: el servidor ya olvidó el de antes.
  await h.p.evaluate(() => (window as any).ponerFicha({ running: true }))
  await h.boton('Deshacer').waitFor({ state: 'detached' })
  assert.deepEqual(await con(), [0, 0])
  await h.p.evaluate(() => (window as any).ponerFicha({ running: false }))
  await h.boton('Deshacer').waitFor()
  // Uno que no cambió nada no tiene tarjeta, y los de antes ya no son el último.
  await h.llega(...turno(45_000))
  await h.boton('Deshacer').waitFor({ state: 'detached' })
  assert.deepEqual(await con(), [0, 0])
  await h.cerrar()

  for (const ficha of [{ pendiente: true }, { imagenEstudio: 'i' }]) {
    const cerrado = await abrir([...turno(), cambios(DESHACER)], ficha)
    assert.equal(await cerrado.tarjeta.count(), 1)
    assert.deepEqual(await cerrado.botones(), [], JSON.stringify(ficha))
    await cerrado.cerrar()
  }
})

test('deshacer y rehacer: espera sin apagarse, dos clics piden una vez, y el Inspector relee', { skip }, async () => {
  const h = await abrir([...turno(), cambios(DESHACER)])
  await h.boton('Deshacer').dblclick()
  await h.boton('Deshaciendo…').waitFor()
  assert.equal(await h.boton('Deshaciendo…').getAttribute('aria-disabled'), 'true')
  await h.boton('Deshaciendo…').click({ force: true })
  const uno = await h.pedido(1)
  assert.deepEqual(uno.cuerpo, { turno: FIN, accion: 'deshacer' })
  assert.deepEqual(await h.releidas(), [])
  await uno.contestar(bien('rehacer'))
  // Aunque la lista nueva aún no llegue, la tarjeta ya dice lo que contestó el servidor.
  await h.boton('Rehacer').waitFor()
  assert.equal(await h.dice(), SE_DESHIZO)
  assert.deepEqual(await h.releidas(), ['uno'])
  await h.llega(cambios(REHACER))
  await assertPronto(async () => (await h.releidas()).length === 2, 'que relea con la lista')
  assert.deepEqual(await h.botones(), ['Rehacer'])

  await pulsarHasta(h, 'Rehacer', 2)
  const dos = await h.pedido(2)
  await h.boton('Rehaciendo…').waitFor()
  assert.deepEqual(dos.cuerpo, { turno: FIN, accion: 'rehacer' })
  // Esta vez, la lista llega antes que la respuesta.
  await h.llega(cambios(DESHACER))
  await dos.contestar(bien('deshacer'))
  await h.boton('Deshacer').waitFor()
  assert.equal(await h.dice(), SE_REHIZO)
  assert.equal(h.pedidos.length, 2)
  await h.cerrar()
})

/** Pulsa hasta que se atienda: recién cambiado de nombre, el botón no hace caso (`RESPIRO`). */
async function pulsarHasta(h: Awaited<ReturnType<typeof abrir>>, nombre: string, n: number) {
  await assertPronto(async () => {
    if (h.pedidos.length < n && (await h.boton(nombre).count())) await h.boton(nombre).click()
    return h.pedidos.length >= n
  }, `el pedido ${n}`)
}

test('el segundo de dos clics no cae en «Rehacer», aunque el servidor conteste enseguida', { skip }, async () => {
  const h = await abrir([...turno(), cambios(DESHACER)])
  await h.boton('Deshacer').click()
  await (await h.pedido(1)).contestar(bien('rehacer'))
  // En el mismo instante en que aparece «Rehacer», y con Enter apretado después.
  const pulsados = await h.p.evaluate(
    () =>
      new Promise<number>((listo) => {
        const mirar = () => {
          const b = [...document.querySelectorAll<HTMLButtonElement>('.fin-pie button')].find(
            (x) => x.textContent === 'Rehacer'
          )
          if (!b) return void requestAnimationFrame(mirar)
          b.click()
          b.click()
          const tecla = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
          listo(b.dispatchEvent(tecla) ? 1 : 0)
        }
        mirar()
      })
  )
  assert.equal(pulsados, 0, 'la repetición de Enter se corta')
  assert.deepEqual(await h.botones(), ['Rehacer'])
  assert.equal(h.pedidos.length, 1)
  await h.cerrar()
})

test('un 409 dice su motivo en la tarjeta: se puede volver a intentar o pedírselo al agente', { skip }, async () => {
  const h = await abrir([...turno(), cambios(DESHACER)])
  await h.boton('Deshacer').click()
  await (await h.pedido(1)).contestar(no(MOTIVOS.cambio))
  const alerta = h.tarjeta.getByRole('alert')
  await alerta.waitFor()
  assert.equal(await alerta.innerText(), MOTIVOS.cambio)
  assert.deepEqual(await h.botones(), ['Deshacer', 'Pedir que lo deshaga'])
  assert.deepEqual(await h.releidas(), [])
  // Al volver a pulsar, el motivo de antes se va.
  await pulsarHasta(h, 'Deshacer', 2)
  await alerta.waitFor({ state: 'detached' })
  await (await h.pedido(2)).contestar(no(MOTIVOS.olvidado))
  await alerta.waitFor()
  assert.equal(await alerta.innerText(), MOTIVOS.olvidado)
  await h.boton('Pedir que lo deshaga').click()
  assert.match(await h.campo(), /^Deshaz lo que cambiaste en tu último turno\. .*la línea de tiempo/)
  assert.deepEqual(h.envios, [])
  await h.cerrar()

  // Negarse a rehacer no deja pedir que lo deshaga: ya lo está.
  const r = await abrir([...turno(), cambios(REHACER)])
  await r.boton('Rehacer').click()
  await (await r.pedido(1)).contestar(no(MOTIVOS.cambio))
  await r.tarjeta.getByRole('alert').waitFor()
  assert.deepEqual(await r.botones(), ['Rehacer'])
  assert.equal(await r.dice(), SE_DESHIZO)
  await r.cerrar()
})

test('sin respuesta lo dice, y repetir pide lo mismo: nunca lo contrario', { skip }, async () => {
  const h = await abrir([...turno(), cambios(DESHACER)])
  await h.boton('Deshacer').click()
  await (await h.pedido(1)).contestar('cortar')
  const alerta = h.tarjeta.getByRole('alert')
  await alerta.waitFor()
  assert.equal(await alerta.innerText(), SIN_HERMIT)
  assert.deepEqual(await h.botones(), ['Deshacer'])
  // Se había hecho: al repetirlo, el servidor dice que ya está, y la lista que llega lo arregla todo.
  await pulsarHasta(h, 'Deshacer', 2)
  const dos = await h.pedido(2)
  assert.deepEqual(dos.cuerpo, { turno: FIN, accion: 'deshacer' })
  await dos.contestar(no(MOTIVOS.deshecho))
  await alerta.waitFor()
  await h.llega(cambios(REHACER))
  await h.boton('Rehacer').waitFor()
  assert.equal(await alerta.count(), 0)
  assert.equal(await h.dice(), SE_DESHIZO)
  assert.deepEqual(await h.releidas(), ['uno'])
  await h.cerrar()
})

test('si la lista llega y la respuesta se pierde, no queda ningún fallo a la vista', { skip }, async () => {
  const h = await abrir([...turno(), cambios(DESHACER)])
  await h.boton('Deshacer').click()
  const uno = await h.pedido(1)
  await h.llega(cambios(REHACER))
  await assertPronto(async () => (await h.releidas()).length === 1, 'que relea')
  await uno.contestar('cortar')
  await h.boton('Rehacer').waitFor()
  assert.equal(await h.tarjeta.getByRole('alert').count(), 0)
  assert.equal(await h.dice(), SE_DESHIZO)
  await h.cerrar()
})

test('el aviso se ve en la tarjeta y sigue al llegar la lista; con el hilo cambiado, aparte', { skip }, async () => {
  const aviso = 'Lo que sobraba no se pudo mandar a la Papelera: se quedó en revision/deshecho-abc.'
  const h = await abrir([...turno(), cambios(DESHACER)])
  await h.boton('Deshacer').click()
  await (await h.pedido(1)).contestar(bien('rehacer', aviso))
  await h.boton('Rehacer').waitFor()
  assert.equal(await h.dice(), `${SE_DESHIZO} ${aviso}`)
  await h.llega(cambios(REHACER))
  await assertPronto(async () => (await h.releidas()).length === 2, 'la lista')
  assert.equal(await h.dice(), `${SE_DESHIZO} ${aviso}`)
  await h.cerrar()

  for (const [contesta, titulo, texto] of [
    [bien('rehacer', aviso), 'Se deshizo el turno', aviso],
    [no(MOTIVOS.cambio), 'No se pudo deshacer el turno', MOTIVOS.cambio]
  ] as const) {
    const otro = await abrir([...turno(), cambios(DESHACER)])
    await otro.boton('Deshacer').click()
    const uno = await otro.pedido(1)
    await otro.p.evaluate(() => (window as any).irA('dos'))
    await otro.p.getByText('Hilo dos').first().waitFor()
    await uno.contestar(contesta)
    await otro.p.getByText(titulo, { exact: true }).waitFor()
    await otro.p.getByText(texto, { exact: true }).waitFor()
    await otro.cerrar()
  }
})

test('«Pedir que lo deshaga» lo escribe en el campo sin mandarlo, y lo que se escribía se recupera', {
  skip
}, async () => {
  const l = lista('cambiado', 'recortes.json', 'voces/esc-03.json')
  const h = await abrir([...turno(), cambios({ motivo: MOTIVOS.otros }, { lista: l })])
  await h.p.locator(CAMPO).fill('mi borrador a medias')
  await h.boton('Pedir que lo deshaga').dblclick()
  assert.equal(await h.campo(), mensajeParaDeshacer(resumirCambios(cambios(undefined, { lista: l }))))
  assert.equal(await h.p.locator(CAMPO).evaluate((el) => el === document.activeElement), true)
  assert.match(await h.p.locator('.composer-aparte').innerText(), /mi borrador a medias/)
  await h.p.getByRole('button', { name: 'Recuperarlo' }).click()
  assert.equal(await h.campo(), 'mi borrador a medias')
  assert.deepEqual([h.envios, h.pedidos], [[], []])
  await h.cerrar()
})

test('solo con el teclado: se llega, se pulsa, y el foco no se pierde al cambiar de nombre', { skip }, async () => {
  const h = await abrir([...turno(), cambios(DESHACER)])
  await h.p.locator('.fin-ver').first().focus()
  await h.p.keyboard.press('Tab')
  const enfocado = () => h.p.evaluate(() => document.activeElement?.textContent)
  assert.equal(await enfocado(), 'Deshacer')
  await h.p.keyboard.press('Enter')
  const uno = await h.pedido(1)
  assert.equal(await enfocado(), 'Deshaciendo…')
  await h.llega(cambios(REHACER))
  await uno.contestar(bien('rehacer'))
  await h.boton('Rehacer').waitFor()
  assert.equal(await enfocado(), 'Rehacer')
  await assertPronto(async () => {
    if (h.pedidos.length < 2) await h.p.keyboard.press('Space')
    return h.pedidos.length === 2
  }, 'el pedido 2')
  await (await h.pedido(2)).contestar(no(MOTIVOS.cambio))
  await h.tarjeta.getByRole('alert').waitFor()
  assert.equal(await enfocado(), 'Rehacer')
  await h.cerrar()
})

test('si el botón con el foco se va, el foco pasa a la conversación o al campo, no se pierde', { skip }, async () => {
  const h = await abrir([...turno(), cambios(DESHACER)])
  const enfocado = () =>
    h.p.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent)
  await h.boton('Deshacer').focus()
  await h.p.keyboard.press('Enter')
  await (await h.pedido(1)).contestar(no(MOTIVOS.cambio))
  await h.boton('Pedir que lo deshaga').waitFor()
  // Se va el segundo botón: se deshizo desde otra ventana.
  await h.p.keyboard.press('Tab')
  assert.equal(await enfocado(), 'Pedir que lo deshaga')
  await h.llega(cambios(REHACER))
  await h.boton('Pedir que lo deshaga').waitFor({ state: 'detached' })
  await assertPronto(async () => (await enfocado()) === 'Conversación', 'el foco en la conversación')
  // Empieza otro turno, y se va el primero.
  await h.boton('Rehacer').focus()
  await h.p.evaluate(() => (window as any).ponerFicha({ running: true }))
  await h.boton('Rehacer').waitFor({ state: 'detached' })
  await assertPronto(async () => (await enfocado()) === 'Conversación', 'el foco en la conversación otra vez')
  await h.p.evaluate(() => (window as any).ponerFicha({ running: false }))
  // El agente toma el pedido en el campo: ahí queda el foco.
  await h.llega(cambios({ motivo: MOTIVOS.otros }))
  await h.boton('Pedir que lo deshaga').focus()
  await assertPronto(async () => {
    if (!(await h.campo())) await h.p.keyboard.press('Enter')
    return !!(await h.campo())
  }, 'el pedido en el campo')
  assert.equal(await h.p.locator(CAMPO).evaluate((el) => el === document.activeElement), true)
  await h.cerrar()
})

test('lo que pasa se anuncia una sola vez, también si la lista llega antes o el siguiente falla', {
  skip
}, async () => {
  const aviso = 'Lo que sobraba se quedó en revision/deshecho-abc.'
  const h = await abrir([...turno(), cambios(DESHACER)])
  // Lo que oiría un lector de pantalla: el texto de cada zona viva, cada vez que cambia.
  await h.p.evaluate(() => {
    const dichos: string[] = []
    Object.assign(window, { dichos })
    new MutationObserver((ms) => {
      const zonas = new Set<Element>()
      for (const m of ms) {
        const e = m.target instanceof Element ? m.target : m.target.parentElement
        const z = e?.closest('[aria-live], [role="status"], [role="alert"], [role="log"]')
        if (z && z.getAttribute('aria-live') !== 'off') zonas.add(z)
        for (const n of m.addedNodes) if (n instanceof Element && n.matches('[role="alert"]')) zonas.add(n)
      }
      for (const z of zonas) if (z.textContent) dichos.push(z.textContent)
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  const dichos = () => h.p.evaluate(() => (window as any).dichos.splice(0) as string[])

  await h.boton('Deshacer').click()
  const uno = await h.pedido(1)
  // La lista llega antes que la respuesta, y otra vez después.
  await h.llega(cambios(REHACER))
  await assertPronto(async () => (await h.releidas()).length === 1, 'la lista')
  await uno.contestar(bien('rehacer', aviso))
  await h.boton('Rehacer').waitFor()
  await h.llega(cambios(REHACER))
  await h.llega(cambios(REHACER, { fondo: true }))
  await h.tarjeta.locator('.fin-avisos', { hasText: /./ }).waitFor()
  assert.deepEqual(await dichos(), [`${SE_DESHIZO} ${aviso}`])

  // No se pudo rehacer: se dice por qué, y no otra vez lo que ya se había dicho.
  await pulsarHasta(h, 'Rehacer', 2)
  await h.boton('Rehaciendo…').waitFor()
  await (await h.pedido(2)).contestar(no(MOTIVOS.cambio))
  await h.tarjeta.getByRole('alert').waitFor()
  assert.equal(await h.dice(), `${SE_DESHIZO} ${aviso}`)
  assert.deepEqual(await dichos(), [MOTIVOS.cambio])

  await pulsarHasta(h, 'Rehacer', 3)
  await (await h.pedido(3)).contestar(bien('deshacer'))
  await h.boton('Deshacer').waitFor()
  await h.llega(cambios(DESHACER))
  await assertPronto(async () => (await h.releidas()).length === 4, 'la lista de rehacer')
  assert.deepEqual(await dichos(), [SE_REHIZO])
  await h.cerrar()
})

test('lo que escribe el agente no dibuja la tarjeta', { skip }, async () => {
  const h = await abrir([...turno(), cambios(DESHACER)], { running: true })
  await h.llega({ t: 'user', text: 'Otra cosa', at: 40_000 }, { t: 'turn_start', at: 40_000 })
  await h.llega({ t: 'text', id: 'z', delta: 'Voy' })
  await h.p.getByText('Voy', { exact: true }).waitFor()
  await h.p.evaluate(() => void ((window as any).dibujos = {}))
  await h.llega({ t: 'text', id: 'z', delta: ' despacio' })
  await h.p.getByText('Voy despacio').waitFor()
  const d = await h.p.evaluate(() => (window as any).dibujos as Record<string, number>)
  assert.equal(d.Row, 1)
  assert.equal(d.FinDeTurno, undefined)
  await h.cerrar()
})

test('en las tres ventanas y con el chat al mínimo, nada se sale ni se tapa', { skip }, async () => {
  for (const tamano of [
    [600, 400],
    [900, 600],
    [1280, 800]
  ] as [number, number][])
    for (const estado of ['negado', 'motivo', 'deshecho'] as const) {
      const que = `${tamano.join('×')}, ${estado}`
      const lo = estado === 'motivo' ? { motivo: MOTIVOS.persona } : estado === 'negado' ? DESHACER : REHACER
      const h = await abrir(
        [...turno(), cambios(lo, { compartida: true, hermit: true, fondo: true, mas: 12 })],
        {},
        tamano
      )
      if (!(await h.tarjeta.isVisible())) await h.p.getByRole('button', { name: /^Chat del hilo/ }).click()
      await h.tarjeta.waitFor()
      assert.ok((await h.p.locator('.estudio-chat').boundingBox())!.width <= 321, que)
      if (estado === 'negado') {
        await h.boton('Deshacer').click()
        await (await h.pedido(1)).contestar(no(MOTIVOS.escribiendo))
        await h.tarjeta.getByRole('alert').waitFor()
      }
      const mal = await h.tarjeta.evaluate((el) => {
        const c = el.getBoundingClientRect()
        const cajas = [...el.querySelectorAll('.fin-pie > *')]
          .map((x) => ({ x, r: x.getBoundingClientRect() }))
          .filter(({ r }) => r.width && r.height)
        const fuera = cajas.filter(
          ({ x, r }) => r.right > c.right || r.left < c.left || x.scrollWidth > x.clientWidth + 1
        )
        const tapan = cajas.flatMap((a, i) =>
          cajas
            .slice(i + 1)
            .filter(
              (b) =>
                a.r.left < b.r.right - 0.5 &&
                b.r.left < a.r.right - 0.5 &&
                a.r.top < b.r.bottom - 0.5 &&
                b.r.top < a.r.bottom - 0.5
            )
            .map((b) => `${a.x.textContent} / ${b.x.textContent}`)
        )
        const chicos = cajas.filter(({ x, r }) => x.tagName === 'BUTTON' && r.height < 24).length
        return { sobra: el.scrollWidth - el.clientWidth, fuera: fuera.map(({ x }) => x.textContent), tapan, chicos }
      })
      assert.deepEqual(mal, { sobra: 0, fuera: [], tapan: [], chicos: 0 }, que)
      await h.cerrar()
    }
})

test('con el chat encima del Editor, se ve deshacer detrás: el foco sigue en el chat y ninguna tecla es del Editor', {
  skip
}, async () => {
  const etapas = [
    { nombre: 'Guion', fase: 'guion', listo: 'guion.md', hecha: true, archivos: [] },
    { nombre: 'Montaje', fase: 'video', listo: 'out/*.mp4', hecha: false, archivos: [] }
  ]
  const clip = (i: number) => ({ nombre: `esc-0${i}`, ruta: `/p/${i}.mp4`, duracion: 4, mtime: 1, audio: true })
  const datos = { proyecto: '/p', modo: 'clips', clips: [1, 2].map(clip), estado: { estado: 'listo' }, huella: 'h1' }
  const h = await abrir([...turno(), cambios(DESHACER)], {}, [1280, 800], {
    '/etapas': () => ({ carpeta: '/p', etapas, monitor: { renders: [] } }),
    '/api/recortes': () => datos
  })
  const clips = h.p.locator('.pista-escenas .clip')
  await clips.nth(1).waitFor()
  await clips.nth(0).click({ position: { x: 12, y: 12 } })
  await h.p.locator('.pista-escenas .clip.elegida').waitFor()
  await h.p.locator('.estudio-toggle-chat[aria-expanded]').click()
  await h.p.locator('.estudio[data-chat="encima"]').waitFor()
  await h.boton('Deshacer').focus()
  await h.p.keyboard.press('Enter')
  const uno = await h.pedido(1)
  // Como el servidor: primero avisa al Editor, y luego contesta.
  Object.assign(datos, { clips: [1, 2, 3].map(clip), huella: 'h2' })
  await h.p.evaluate(() =>
    (window as any).emitir('recortes', { type: 'recortes', proyecto: '/p', evento: 'timeline', huella: 'h2' })
  )
  await h.llega(cambios(REHACER))
  await uno.contestar(bien('rehacer'))
  await h.boton('Rehacer').waitFor()
  await clips.nth(2).waitFor()
  assert.equal(await h.p.locator('.estudio').getAttribute('data-chat'), 'encima')
  assert.equal(await h.p.evaluate(() => document.activeElement?.textContent), 'Rehacer')
  for (const t of ['Delete', 'Backspace', 's', 'ArrowRight', 'Control+z', 'Control+b', 'Control+d'])
    await h.p.keyboard.press(t)
  assert.equal(await clips.count(), 3)
  assert.equal(await h.p.evaluate(() => document.activeElement?.textContent), 'Rehacer')
  assert.deepEqual([h.guardados, h.pedidos.length], [[], 1])
  await h.cerrar()
})

/* ————— Contra el servidor de verdad, con el Editor abierto ————— */

test('el Editor abierto enseña lo deshecho, y un cambio de la persona sin guardar sobrevive', { skip }, async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'hermit-boton-deshacer-'))
  const cwd = join(base, 'estilo')
  const video = join(cwd, 'uno')
  mkdirSync(join(video, 'imagenes'), { recursive: true })
  writeFileSync(join(video, 'imagenes', 'foto.png'), 'foto')
  const fuentes = [{ id: 'img-1', ruta: 'imagenes/foto.png', tipo: 'imagen' }]
  writeFileSync(join(video, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, fuentes }))

  let p: Page | undefined
  let agente: AgentOptions['onEvent']
  /** Lo que el WebSocket le llevaría a la página. */
  const avisar = (m: ServerPush) => {
    if (m.type === 'recortes') void p?.evaluate((m) => (window as any).emitir('recortes', m), m).catch(() => {})
  }
  const sesiones = new Sessions(
    join(base, 'hilos'),
    (id: string, from: number, events: AgentEvent[]) =>
      void p
        ?.evaluate(([id, x]) => (window as any).eventos.llegan(id, x), [id, { from, events }] as const)
        .catch(() => {}),
    () => {},
    () => {},
    () => {},
    (opts) => {
      agente = opts.onEvent
      return { send() {}, steer() {}, compact() {}, async interrupt() {}, close() {} }
    }
  )
  Object.assign(sesiones, {
    cambios: new CambiosDeTurnos({ ...TOPES, ms: 20_000, espera: 30_000 }),
    deshacer: new DeshacerTurnos(async () => [])
  })
  const card = { id: 'x', title: 'X', cwd, produce: 'video', etapas: [{ nombre: 'Video', listo: 'out/*.mp4' }] }
  const editor = recortes(
    base,
    () => [card as unknown as Card],
    sesiones,
    () => false,
    () => '',
    avisar
  )
  const rutas: Ruta[] = [
    { nombre: 'recortes', delega: (req, res, url) => editor.api(req, res, url) },
    ...rutasSesionesAcciones({ sessions: sesiones, broadcast: avisar } as unknown as Contexto)
  ]
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await despachar(rutas, req, res, new URL(req.url ?? '/', 'http://x')))) json(res, 404, { error: 'no' })
    } catch (error) {
      responderError(res, error)
    }
  })
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  t.after(async () => {
    await p?.context().close()
    await new Promise((ok) => servidor.close(ok).closeAllConnections())
    sesiones.closeAll()
    await rm(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })

  const { id } = sesiones.create({ cardId: 'x', title: 'Prueba', model: 'codex:prueba', cwd, carpeta: 'uno' })
  sesiones.send(id, 'Hazlo')
  assert.equal(await sesiones.cambios.fotografiado(id), true)
  const accion = { tipo: 'trim', clipId: 'img-1', hasta: 2 }
  const r = await fetch(`${url}/api/recortes/acciones`, {
    method: 'POST',
    body: JSON.stringify({ proyecto: video, acciones: [accion] })
  })
  assert.equal(r.status, 200, await r.text())
  agente!({ t: 'turn_end', at: Date.now(), ok: true })
  await assertPronto(() => sesiones.get(id)!.events.some((e) => e.t === 'cambios'), 'la lista')

  /** Lo que guarda el Editor espera a esto: en un equipo lento, no se adelanta a «Deshacer». */
  let guardar: Promise<unknown> = Promise.resolve()
  const abre = () =>
    pagina({ editor: id }, async (r, ruta) => {
      if (ruta.endsWith('/historial') || ruta === `/api/sessions/${id}`)
        return r.fulfill({ json: { meta: {}, events: sesiones.get(id)!.events } })
      const { pathname, search } = new URL(r.request().url())
      const post = r.request().method() === 'POST'
      if (post && pathname === '/api/recortes') await guardar
      const x = await fetch(
        url + pathname + search,
        post ? { method: 'POST', body: r.request().postData() ?? '' } : undefined
      )
      return r.fulfill({ status: x.status, contentType: 'application/json', body: await x.text() })
    })
  p = await abre()
  const enEditor = async () => JSON.parse(await p!.locator('#editor').innerText())
  const queda = (hasta: number, textos: string[]) =>
    assertPronto(async () => {
      const e = await enEditor()
      return (
        e.listo && e.hasta === hasta && JSON.stringify(e.textos) === JSON.stringify(textos) && e.estado === 'guardado'
      )
    }, `el Editor con ${hasta} y [${textos}]`)
  const boton = (name: string) => p!.locator('.fin-turno').getByRole('button', { name, exact: true })
  await queda(2, [])
  await boton('Deshacer').click()
  await boton('Rehacer').waitFor()
  // Sin recorte, dura lo que la foto, que aquí no se mide.
  await queda(0, [])
  await assertPronto(async () => {
    if (await boton('Rehacer').count()) await boton('Rehacer').click()
    return (await boton('Deshacer').count()) > 0
  }, 'rehecho')
  await queda(2, [])

  // Escribe algo y, sin que dé tiempo a guardarse, deshace: quedan las dos cosas.
  await p.context().close()
  p = await abre()
  await queda(2, [])
  await boton('Deshacer').waitFor()
  let deshecho = () => {}
  guardar = new Promise<void>((ok) => (deshecho = ok))
  await p.evaluate(() => {
    ;(window as any).escribir('Mío')
    const botones = [...document.querySelectorAll<HTMLButtonElement>('.fin-pie button')]
    botones.find((x) => x.textContent === 'Deshacer')!.click()
  })
  await boton('Rehacer').waitFor()
  deshecho()
  await queda(0, ['Mío'])
  const doc = JSON.parse(readFileSync(join(video, 'recortes.json'), 'utf8'))
  assert.deepEqual([doc.clips, doc.textos.map((x: { texto: string }) => x.texto)], [{}, ['Mío']])

  // Un turno que deja la edición como estaba enseña qué tocó, sin botón ni texto: no hay nada que deshacer ni que pedir.
  const grande = JSON.stringify({ ...doc, nota: 'x'.repeat(100_000) })
  writeFileSync(join(video, 'recortes.json'), grande)
  sesiones.send(id, 'Otra vez')
  assert.equal(await sesiones.cambios.fotografiado(id), true)
  writeFileSync(join(video, 'recortes.json'), grande)
  agente!({ t: 'turn_end', at: Date.now(), ok: true })
  await p.locator('.fin-turno').nth(1).waitFor()
  // Lo de Hermit lo dice ya de todo `recortes.json`, que también guarda el Editor.
  assert.equal(await p.locator('.fin-pie').nth(1).innerText(), 'Hermit pudo escribir a la vez\nVer el archivo')
  assert.equal(
    await p
      .locator('.fin-pie')
      .getByText(/[Dd]esha|Rehacer/)
      .count(),
    0
  )
})

test('cambiar de idioma con un turno terminado cambia su tarjeta y no mueve lo que lees ni avisa otra vez', {
  skip
}, async () => {
  const { texto: motivo, ...suyo } = dicho('chat', CLAVES.otros)
  const { texto: error, ...delError } = dicho('agentes', 'detenido')
  const largo = 'Una línea larga de la respuesta.\n\n'.repeat(60)
  const h = await abrir([
    { t: 'user', text: 'Hazlo', at: 1 },
    { t: 'turn_start', at: 2 },
    { t: 'text', id: 'r', delta: `${largo}\`\`\`\nnpm test\n\`\`\`` },
    { t: 'turn_end', at: FIN, ok: false, error, ...delError },
    cambios({ motivo, ...suyo }, { mas: 3 })
  ])
  assert.equal(delError.clave, CLAVES_TURNO.detenido)
  const poner = (i: string) => h.p.evaluate((i) => (window as any).ponerIdioma(i), i)
  const top = () => h.p.locator('.timeline').evaluate((e) => e.scrollTop)
  await h.boton('Pedir que lo deshaga').waitFor()
  const avisos = h.p.locator('body > .solo-lector[role="status"]')
  await h.p.locator('.timeline').evaluate((e) => void (e.scrollTop = 200))
  await h.p.locator('.ir-al-final button').waitFor()
  await h.p.locator('.md pre').evaluate((e) => void ((window as any).bloque = e))

  await poner('en')
  await h.boton('Ask to undo it').waitFor()
  assert.equal(await top(), 200)
  assert.equal(await h.dice(), 'This turn changed more than the video edit, and that can’t be undone.')
  assert.match(await h.tarjeta.innerText(), /Changed in the folder:\s*the timeline/)
  assert.match(await h.tarjeta.innerText(), /and 3 more/)
  assert.match(await h.p.locator('.turn-end').innerText(), /^You stopped it/)
  assert.equal(await h.p.locator('.turn-end').getAttribute('title'), 'you stopped it')
  assert.equal(await h.p.locator('.md .copy').innerText(), 'Copy')
  // El texto del agente es el mismo: no se volvió a poner.
  assert.equal(await h.p.locator('.md pre').evaluate((e) => e === (window as any).bloque), true)
  assert.equal(await avisos.innerText(), '')

  await poner('es-419')
  await h.boton('Pedir que lo deshaga').waitFor()
  assert.equal(await h.dice(), MOTIVOS.otros)
  assert.equal(await h.p.locator('.md .copy').innerText(), 'Copiar')
  assert.equal(await top(), 200)
  await h.cerrar()
})

test('un «no» del servidor con su clave cambia de idioma en la tarjeta', { skip }, async () => {
  const h = await abrir([...turno(), cambios(DESHACER)])
  await h.boton('Deshacer').click()
  const { texto, ...suyo } = dicho('chat', CLAVES.cambio)
  await (await h.pedido(1)).contestar({ status: 409, json: { error: texto, ...suyo } })
  const alerta = h.tarjeta.getByRole('alert')
  await alerta.waitFor()
  assert.equal(await alerta.innerText(), MOTIVOS.cambio)
  await h.p.evaluate(() => (window as any).ponerIdioma('en'))
  await h.boton('Undo').waitFor()
  assert.equal(await alerta.innerText(), 'The video edit changed afterward, and continuing would lose those changes.')
  await h.cerrar()
})
