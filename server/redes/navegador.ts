import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { chromiumParaGoogle, lanzarChromium, SIN_CHROMIUM } from '../chromium.ts'
import { conectarCDP } from '../playwright.ts'
import { NAVEGADOR_REDES } from '../../shared/types.ts'
import { integrado } from '../navegador-agente.ts'

/**
 * El navegador de las redes, donde viven las sesiones de TikTok y de las redes que vengan. Hermit lo maneja por CDP,
 * como lo harías tú a mano. TikTok no tiene API abierta para publicar en público sin una auditoría (ver `docs/adr/`),
 * así que se usa su página web. Instagram sí la tiene y no lo usa.
 *
 * Cada cuenta de TikTok tiene su sesión en su propio perfil, para que varias convivan a la vez:
 *
 * - En la ventana de Hermit, una página del navegador integrado por cuenta: la «principal» es `NAVEGADOR_REDES`
 *   (`persist:redes`, la de siempre, que también usa Facebook para los lives) y las demás son `redes:<id>`
 *   (`persist:redes-<id>`), en `electron/navegador.ts`. Se ven en Opciones → Redes.
 * - Sin la ventana (Hermit en Edge), un Edge por cuenta con su perfil (`data/redes/perfil` la principal,
 *   `data/redes/perfiles/<id>` las demás) y su puerto de depuración, que elige el propio Edge
 *   (`DevToolsActivePort` en el perfil).
 *
 * Google no deja iniciar sesión dentro de una app («el navegador no es seguro»): si la página de la app va a Google, ese
 * paso se da en Edge (`conGoogle`), y la sesión de la red pasa a la app al entrar (`pasarDeEdge`).
 */

/**
 * La red cerró la sesión. No es un fallo del video: lo que espera en la cola de esa red se queda ahí hasta que se vuelva a
 * conectar, y la barra lateral lo avisa.
 */
export class SinSesion extends Error {}

/** La sesión de cada cuenta: su navegador (Edge o la página de la app), si esta es la de la app y su perfil de Edge. */
interface Conexion {
  browser: Browser
  enApp: boolean
  perfil?: string
}
/** Las sesiones abiertas, por cuenta (`''` la principal y la de Facebook, que comparten `persist:redes`). */
const conexiones = new Map<string, Conexion>()
/** Si el contexto es de la app (una sola página) o de Edge (una pestaña por trabajo). */
const enAppDe = new WeakMap<BrowserContext, boolean>()
/** Trabajos de fondo sobre el contexto de una cuenta (la foto de su perfil): mientras haya, su navegador no se suelta. */
const ocupados = new WeakMap<BrowserContext, number>()
/** Marca el contexto como ocupado por un trabajo de fondo; se libera con `liberarContexto` al acabar. */
export const ocuparContexto = (ctx: BrowserContext) => void ocupados.set(ctx, (ocupados.get(ctx) ?? 0) + 1)
export const liberarContexto = (ctx: BrowserContext) => {
  const n = (ocupados.get(ctx) ?? 1) - 1
  if (n > 0) ocupados.set(ctx, n)
  else ocupados.delete(ctx)
}

/** La cuenta de una `Publicacion.cuenta`/`Cuenta.id` a la llave de sesión: `undefined` y `'principal'`, la de siempre. */
const claveDe = (cuenta?: string) => (cuenta && cuenta !== 'principal' ? cuenta : '')

/** El perfil de Edge de una cuenta (la principal, el de siempre). */
const perfilDe = (app: string, cuenta?: string) =>
  claveDe(cuenta) ? join(app, 'data', 'redes', 'perfiles', cuenta!) : join(app, 'data', 'redes', 'perfil')

/** El puerto de depuración que el Edge de ese perfil dejó escrito (`DevToolsActivePort`), si sigue vivo. */
async function puertoDe(perfil: string): Promise<number | null> {
  try {
    const puerto = Number(readFileSync(join(perfil, 'DevToolsActivePort'), 'utf8').split('\n')[0])
    if (!(puerto > 0)) return null
    const r = await fetch(`http://127.0.0.1:${puerto}/json/version`)
    return r.ok ? puerto : null
  } catch {
    return null
  }
}

/**
 * ¿Está abierto el navegador de una cuenta? Para saber de la sesión sin abrir una ventana. El de la app siempre: no abre
 * ninguna (la página nace escondida al conectarse). Sin `cuenta`, si hay alguno.
 */
export async function abierto(app: string, cuenta?: string): Promise<boolean> {
  if (cuenta !== undefined) {
    const c = conexiones.get(claveDe(cuenta))
    if (c?.browser.isConnected()) return true
    if ((await puertoDe(perfilDe(app, cuenta))) !== null) return true
    return !!integrado()?.redes
  }
  for (const c of conexiones.values()) if (c.browser.isConnected()) return true
  if (integrado()?.redes) return true
  for (const cuenta2 of cuentasEdge(app)) if ((await puertoDe(perfilDe(app, cuenta2))) !== null) return true
  return (await puertoDe(perfilDe(app))) !== null
}

/** Las cuentas con perfil de Edge propio, para `abierto()` sin saber sus ids: las carpetas de `data/redes/perfiles`. */
function* cuentasEdge(app: string): Generator<string> {
  try {
    for (const d of readdirSync(join(app, 'data', 'redes', 'perfiles'), { withFileTypes: true }))
      if (d.isDirectory()) yield d.name
  } catch {
    // Sin la carpeta, no hay cuentas extra.
  }
}

/** El navegador de una cuenta, abriéndolo si hace falta. `url` es la página con la que se abre (por ejemplo, la de iniciar sesión). */
export async function navegador(app: string, url = 'about:blank', cuenta?: string): Promise<BrowserContext> {
  const clave = claveDe(cuenta)
  const c = conexiones.get(clave)
  if (c?.browser.isConnected()) return c.browser.contexts()[0]
  const ventana = integrado()
  if (ventana?.redes) {
    // La «principal» es la página de siempre; las demás, una por cuenta.
    const hilo = clave ? `${NAVEGADOR_REDES}:${clave}` : NAVEGADOR_REDES
    const browser = await conectarCDP(`ws://127.0.0.1:${ventana.puerto}/${ventana.secreto}/${hilo}`)
    // Playwright, al conectarse, pone la página en tema claro; se deja en el de la app, que es el que tenía.
    await Promise.all(
      browser
        .contexts()[0]
        .pages()
        .map((p) => p.emulateMedia({ colorScheme: null }))
    )
    conexiones.set(clave, { browser, enApp: true })
    enAppDe.set(browser.contexts()[0], true)
    return browser.contexts()[0]
  }
  const browser = await abrirEdge(app, url, cuenta)
  conexiones.set(clave, { browser, enApp: false, perfil: perfilDe(app, cuenta) })
  enAppDe.set(browser.contexts()[0], false)
  return browser.contexts()[0]
}

/** Edge con el perfil de la cuenta, abriéndolo con `url` si no estaba. */
async function abrirEdge(app: string, url: string, cuenta?: string): Promise<Browser> {
  const perfil = perfilDe(app, cuenta)
  let puerto = await puertoDe(perfil)
  if (puerto === null) {
    // Edge si está y, si no (lo normal en Mac y Linux), Chrome: Google deja entrar en los dos.
    const edge = chromiumParaGoogle(false)
    if (!edge)
      throw new Error(
        process.platform === 'win32'
          ? 'No encontré Microsoft Edge ni Chrome: son los navegadores con los que Hermit publica. Instala uno o bájalo desde Herramientas de Hermit.'
          : SIN_CHROMIUM
      )
    mkdirSync(perfil, { recursive: true })
    // `--disable-sync` evita el diálogo «Se están sincronizando los datos» de Edge, que bloquea la ventana visible.
    // Puerto 0: el que elija Edge va a `DevToolsActivePort` del perfil, así dos cuentas no se pelean por el 9334.
    lanzarChromium(
      edge,
      [
        `--remote-debugging-port=0`,
        `--user-data-dir=${perfil}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-sync',
        url
      ],
      true
    )
    for (let i = 0; i < 40 && (puerto = await puertoDe(perfil)) === null; i++)
      await new Promise((r) => setTimeout(r, 500))
    if (puerto === null) throw new Error('Edge no abrió su depuración: no pude conectar con él.')
  }
  return conectarCDP(`http://127.0.0.1:${puerto}`)
}

/** La página va a iniciar sesión con Google, que no lo deja hacer dentro de la app. */
export const deGoogle = (url: string) => url.startsWith('https://accounts.google.com/')

/** El Edge donde inicias sesión con Google mientras conectas una cuenta en la app, por cuenta y desde cuándo. */
const google = new Map<string, { edge: Browser; desde: number }>()
/** ¿Esa cuenta (o cualquiera, sin `cuenta`) está entrando con Google en Edge? Pasados 15 minutos sin entrar, ya no cuenta. */
export function enGoogle(cuenta?: string): boolean {
  const ahora = Date.now()
  for (const [k, g] of google) {
    if (cuenta !== undefined && k !== claveDe(cuenta)) continue
    if (g.edge.isConnected() && ahora - g.desde < 15 * 60_000) return true
  }
  return false
}

/** Abre en Edge la página de iniciar sesión de la red (`login`), para entrar con Google ahí. Al cerrarlo, se olvida. */
export async function conGoogle(app: string, login: string, cuenta?: string) {
  const clave = claveDe(cuenta)
  const g = google.get(clave)
  if (g?.edge.isConnected() && Date.now() - g.desde < 15 * 60_000) return
  google.delete(clave)
  const edge = await abrirEdge(app, login, cuenta)
  const ctx = edge.contexts()[0]
  if (!ctx.pages().some((p) => p.url().startsWith(login)))
    await (await ctx.newPage()).goto(login, { waitUntil: 'commit' })
  google.set(clave, { edge, desde: Date.now() })
  edge.on('disconnected', () => google.get(clave)?.edge === edge && google.delete(clave))
}

/** El contexto del Edge de Google de esa cuenta, para mirar ahí si ya entraste. */
export const contextoDeGoogle = (cuenta?: string) => google.get(claveDe(cuenta))!.edge.contexts()[0]

/**
 * Ya entraste en Edge: las cookies de la red (las de su dominio, `login`) pasan al navegador de la app, y Edge se cierra.
 */
export async function pasarDeEdge(app: string, login: string, cuenta?: string) {
  const clave = claveDe(cuenta)
  const g = google.get(clave)
  if (!g) return
  const nombre = new URL(login).hostname.split('.').slice(-2)[0]
  const cookies = (await g.edge.contexts()[0].cookies()).filter((c) => c.domain.includes(nombre))
  const ctx = await navegador(app, undefined, cuenta)
  await ctx.addCookies(cookies)
  google.delete(clave)
  const cdp = await g.edge.newBrowserCDPSession()
  await cdp.send('Browser.close').catch(() => {})
  const page = ctx.pages()[0]
  if (page)
    await sinAviso(page)
      .then(() => page.reload({ waitUntil: 'commit' }))
      .catch(() => {})
}

/** Va en la página del navegador integrado de esa cuenta: lo que se abre en él se ve en la app, no en otra ventana. */
export const deLaApp = (cuenta?: string) => {
  const c = conexiones.get(claveDe(cuenta))
  return c?.browser.isConnected() ? c.enApp : !!integrado()?.redes
}

/** Una pestaña para trabajar: en el navegador integrado, su única página. */
export async function pestana(ctx: BrowserContext) {
  if (!enAppDe.get(ctx)) return ctx.newPage()
  const page = ctx.pages()[0] ?? (await ctx.waitForEvent('page'))
  await sinAviso(page)
  return page
}

/**
 * Quita el «¿Salir del sitio?» de la página (TikTok Studio lo pone): en la app nadie lo contesta, y la ventana cancela
 * cualquier navegación. Va antes de llevarla a otra; las ventanas nuevas ya no lo hacen (`electron/navegador.ts`).
 */
export const sinAviso = (page: Page) =>
  page
    .evaluate("onbeforeunload = null; addEventListener('beforeunload', (e) => e.stopImmediatePropagation(), true)")
    .catch(() => {})

/**
 * Cierra Edge cuando ya no hace falta, al acabar la cola de esa cuenta: solo si le quedan pestañas en blanco. Con otra
 * página abierta (la de iniciar sesión, o una tuya) se queda. La sesión de cada cuenta vive en su perfil y sigue al
 * volver a abrirlo. Del navegador integrado solo se desconecta: su página se cierra sola cuando nadie la ve.
 */
export async function soltar(cuenta?: string) {
  const clave = claveDe(cuenta)
  const c = conexiones.get(clave)
  if (!c) return
  if (c.enApp) {
    const page = c.browser.contexts()[0]?.pages()[0]
    if (page)
      await sinAviso(page)
        .then(() => page.goto('about:blank'))
        .catch(() => {})
    await desconectar(cuenta)
    return
  }
  if (c.browser.contexts().some((x) => x.pages().some((p) => p.url() !== 'about:blank'))) return
  const cdp = await c.browser.newBrowserCDPSession()
  await cdp.send('Browser.close').catch(() => {})
  conexiones.delete(clave)
  // Hasta que se va del todo: si algo lo pide justo ahora, abre uno nuevo en vez de conectarse al que se está cerrando.
  for (let i = 0; i < 20 && c.perfil && (await puertoDe(c.perfil)) !== null; i++)
    await new Promise((r) => setTimeout(r, 250))
}

/**
 * Suelta las sesiones de la app de las cuentas que `suelta` marca (las que ya no suben ni inician sesión): sin nadie
 * conectado ni mirándolas, sus páginas se cierran solas. La llave es la de `conexiones` (`''` la principal).
 */
export async function desconectarMarcadas(suelta: (cuenta: string) => boolean) {
  for (const [k, c] of [...conexiones]) {
    const ctx = c.enApp ? c.browser.contexts()[0] : undefined
    if (c.enApp && suelta(k) && !(ctx && ocupados.get(ctx))) await desconectar(k || undefined)
  }
}

/**
 * Suelta el navegador de la app de una cuenta sin tocar su página (puedes estar iniciando sesión en ella): sin nadie
 * conectado ni mirándola, se cierra sola. Con Edge, nada.
 */
export async function desconectar(cuenta?: string) {
  const clave = claveDe(cuenta)
  const c = conexiones.get(clave)
  if (!c || !c.enApp) return
  conexiones.delete(clave)
  await c.browser.close().catch(() => {})
}

/**
 * Cierra una pestaña sin dejar Edge vacío: si fuera la última, Edge se cerraría entero. La del navegador integrado no se
 * cierra: queda en blanco.
 */
export async function cerrar(page: Page) {
  const ctx = page.context()
  if (enAppDe.get(ctx))
    return void (await sinAviso(page)
      .then(() => page.goto('about:blank'))
      .catch(() => {}))
  if (ctx.pages().length < 2) await ctx.newPage()
  await page.close({ runBeforeUnload: false }).catch(() => {})
}

/**
 * Elige un archivo en un `<input type=file>` pasándole la ruta por CDP. Playwright, conectado a un navegador que no
 * lanzó él, no manda archivos de más de 50 MB.
 */
export async function elegirArchivo(page: Page, selector: string, archivo: string) {
  const cdp = await page.context().newCDPSession(page)
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `document.querySelector(${JSON.stringify(selector)})`
  })
  if (!result.objectId) throw new Error('No encontré dónde elegir el archivo.')
  await cdp.send('DOM.setFileInputFiles', { files: [archivo], objectId: result.objectId })
  await cdp.detach()
}
