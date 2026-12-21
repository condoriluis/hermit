import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { Browser, Locator, Page } from 'playwright-core'
import { paginaNueva } from '../chromium.ts'
import {
  AVISO_FRENADA,
  creditosDe,
  esFalloDeNavegador,
  FORMATOS_VIDEO,
  gastoDeRechazo,
  PALABRA_CREDITOS,
  type Saldo,
  saldoDe,
  saldoDeRpc
} from '../../shared/flow.ts'

/**
 * Lo que se hace en la página de Google Flow. Se usan los iconos (el nombre de cada `mat-icon`), no los textos: Flow sale
 * en el idioma de la cuenta y los iconos son iguales en todos. Comprobado el 1 de noviembre de 2026 en `flow.google.com`,
 * con el Edge sin ventana: una imagen tarda unos 60 s por el agente de Flow y un video Lite de 8 s, unos 50 s.
 *
 * Con la ventana angosta Flow enseña su compositor directo, que dice qué se genera y cuánto cuesta. Con la ancha enseña
 * un chat con un agente, que decide por su cuenta y no da el costo: por eso `ANCHO`.
 *
 * Un video se hace en uno de dos modos del panel: «Ingredientes» (texto y, si hay, referencias: los personajes) o
 * «Fotogramas» (empieza en una imagen y, si se pide, acaba en otra). Los dos aceptan todos los modelos y cuestan igual
 * (comprobado el 3 de diciembre de 2026, sin generar: Lite 10, Omni 1.2 Flash 24 en 720p y 8 en 360p; las imágenes, 0;
 * Veo sale siempre en 720p y Omni, si no se elige, en 360p). Los huecos de los fotogramas se vacían al recargar el
 * proyecto, y cada pedido lo recarga.
 */

/** Flow no empezó a generar, así que no gastó: el pedido puede ir a otra cuenta. `sesion` es si acabó en la de entrar. */
export class SinEmpezar extends Error {
  constructor(
    mensaje: string,
    readonly sesion = false,
    /** Lo que dijo la página al no empezar (el aviso de Vids, por ejemplo): no decide el motivo, lo matiza. */
    readonly aviso = ''
  ) {
    super(mensaje)
  }
}

/**
 * La página de Flow no respondió (un clic tapado por otro panel, un timeout de Playwright, una pestaña que se cerró). No es
 * una frenada de Google: no se gastó nada, y el pedido puede ir a otra cuenta tras un descanso corto.
 */
export class FalloNavegador extends SinEmpezar {}

/**
 * Flow recibió el pedido y no arrancó (ni tarjeta ni aviso en `APARECE` segundos): el único «no empezó» que sí puede ser
 * un freno de Google. Todo lo que falla antes de enviarlo es del navegador o de la página, no de la cuenta.
 */
export class NoArranco extends SinEmpezar {}

/**
 * Flow empezó el pedido y lo rechazó en su tarjeta (por ejemplo, «Notamos actividad inusual»). `aviso` es lo que dice la
 * tarjeta; `gasto`, lo que bajó el saldo de la cuenta (0 si nada), o `null` si no se supo; `saldo`, el de después.
 */
export class Rechazado extends Error {
  constructor(
    mensaje: string,
    readonly aviso: string,
    readonly gasto: number | null = null,
    readonly saldo: Saldo | null = null
  ) {
    super(mensaje)
  }
}

export const URL_FLOW = 'https://flow.google.com/'
const ANCHO = 800
const ALTO = 1000
/** Lo que espera a que salga la tarjeta del pedido: si no sale, Flow lo rechazó (sin créditos, o el pedido no pasó). */
const APARECE = 45_000
const TERMINA = 10 * 60_000
/** Lo que tarda el interruptor en enseñar lo guardado: al abrir el menú dibuja `false` aunque esté encendido. */
const ASIENTA = 3500

export interface PedidoFlow {
  tipo: 'imagen' | 'video'
  prompt: string
  formato: string
  modelo: string
  /** Solo en Omni (`RESOLUCIONES_OMNI`): Veo no deja elegirla. */
  resolucion?: string
  /** Lo más que puede costar: si cuesta más, no se genera. */
  tope: number
  /** Las imágenes de referencia, en rutas absolutas. Quien las pide ya confirmó sus derechos (ver `subir`). */
  referencias?: string[]
  /** Un video que empieza en la primera imagen y, si hay segunda, acaba en ella («Fotogramas»). Sin referencias. */
  cuadros?: string[]
}

export const paginaFlow = async (b: Browser): Promise<Page> => paginaNueva(b, { ancho: ANCHO, alto: ALTO })

async function ir(page: Page, url: string) {
  for (let i = 0; i < 2; i++) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {})
    if (page.url().startsWith('https://accounts.google.com/'))
      throw new SinEmpezar(
        'Flow ya no tiene la sesión de esta cuenta de Google: vuelve a conectarla (la de la voz en Opciones → Voz; las demás, agregándola otra vez en Opciones → Google Flow).',
        true
      )
    // En un perfil nuevo Google puede intercalar su página de consentimiento antes de Flow: se acepta y se reintenta.
    if (!page.url().startsWith('https://consent.google.com/')) return
    await page
      .getByRole('button', { name: /accept|aceptar/i })
      .last()
      .click({ timeout: 10_000 })
      .catch(() => {})
    await page.waitForLoadState('domcontentloaded', { timeout: 30_000 }).catch(() => {})
  }
}

const icono = (page: Page | Locator, nombre: string) => page.locator(`button:has(mat-icon:text-is("${nombre}"))`)

/** Lo que dice el aviso de Flow, si enseña uno, para explicar por qué no generó. */
async function avisos(page: Page): Promise<string> {
  const texto = await page
    .evaluate(() =>
      [...document.querySelectorAll('[role=alert], [role=status], mat-snack-bar-container')]
        .map((d) => (d as HTMLElement).innerText.trim())
        .filter(Boolean)
        .join(' · ')
    )
    .catch(() => '')
  return texto ? `: ${texto}` : ''
}

/** Los paneles que pueden tapar la página: el de la cuenta, un modal, un menú (todos viven en la capa de overlays). */
const paneles = (page: Page) =>
  page.locator(
    '.cdk-overlay-backdrop, .cdk-overlay-container .mat-mdc-menu-panel, .cdk-overlay-container .mat-menu-panel, .cdk-overlay-container [role=menu], mat-dialog-container, [role=dialog], [role=alertdialog]'
  )
const panelAbierto = (page: Page) =>
  paneles(page)
    .first()
    .isVisible()
    .catch(() => false)

/** Cierra avisos, modales, tours o diálogos que bloqueen los clics en la página de Flow. */
async function despejar(page: Page) {
  await page.keyboard.press('Escape').catch(() => {})
  // El tour de bienvenida del rediseño («Welcome to the new Flow homepage») pone un escudo que traga los clics y solo
  // se quita con su Skip/Next; Escape no lo cierra.
  const tour = page
    .locator('.cdk-overlay-container .walkthrough-click-shield, .cdk-overlay-container .walkthrough-text')
    .first()
  for (let i = 0; i < 8 && (await tour.isVisible().catch(() => false)); i++) {
    const boton = page
      .locator(
        '.cdk-overlay-container button:has-text("Skip"), .cdk-overlay-container button:has-text("Omitir"), .cdk-overlay-container button:has-text("Saltar"), .cdk-overlay-container [role=button]:has-text("Skip"), .cdk-overlay-container [role=button]:has-text("Next"), .cdk-overlay-container [role=button]:has-text("Siguiente")'
      )
      .first()
    if (!(await boton.isVisible().catch(() => false))) break
    await boton.click({ timeout: 2000 }).catch(() => {})
    await page.waitForTimeout(400)
  }
  const dialogos = page.locator('[role=dialog], [role=alertdialog], mat-dialog-container, .cdk-overlay-backdrop')
  if (await dialogos.count().catch(() => 0)) {
    const boton = page
      .locator(
        'button:has(mat-icon:text-is("close")), button[aria-label*="errar"], button[aria-label*="lose"], button:has-text("Entendido"), button:has-text("Got it"), button:has-text("Aceptar"), button:has-text("Dismiss"), button:has-text("Continuar")'
      )
      .first()
    if (await boton.isVisible().catch(() => false)) {
      await boton.click({ timeout: 2000 }).catch(() => {})
    }
  }
}

/**
 * Cierra el panel de la cuenta (y cualquier modal) y comprueba que de verdad se cerró: si queda abierto, tapa el
 * compositor y el clic de después muere a los 10 s, que es lo que pasaba.
 */
async function cerrarDialogoUsuario(page: Page) {
  // Escape cierra el menú de la cuenta y los modales de Flow; se insiste por si el foco estaba en otro lado.
  for (let i = 0; i < 4; i++) {
    if (!(await panelAbierto(page))) return
    await page.keyboard.press('Escape').catch(() => {})
    await page.waitForTimeout(150)
  }
  // Si sigue abierto el menú de la cuenta, su mismo botón lo cierra.
  const menu = page
    .locator(
      '.cdk-overlay-container .mat-mdc-menu-panel, .cdk-overlay-container .mat-menu-panel, .cdk-overlay-container [role=menu]'
    )
    .first()
  if (await menu.isVisible().catch(() => false)) {
    await page
      .locator('.header-user-button')
      .first()
      .click({ timeout: 2000 })
      .catch(() => {})
    await page.waitForTimeout(200)
  }
}

/**
 * Enciende o apaga «Ayudar a mejorar Flow» (que Google use lo que generas para mejorar sus productos), en el menú
 * principal. Lee lo guardado con calma, y al acabar recarga y vuelve a leer: si no quedó como se pidió, falla.
 */
export async function ponerAportar(page: Page, quiere: boolean) {
  const leer = async () => {
    await ir(page, URL_FLOW)
    await icono(page, 'more_vert').first().click({ timeout: 20_000 })
    const opcion = page.getByRole('menuitemcheckbox').first()
    await opcion.waitFor({ timeout: 10_000 })
    await page.waitForTimeout(ASIENTA)
    return { opcion, puesto: (await opcion.getAttribute('aria-checked')) === 'true' }
  }
  const { opcion, puesto } = await leer()
  if (puesto === quiere) return page.keyboard.press('Escape')
  await opcion.click({ timeout: 10_000 })
  // Al apagarlo pide confirmar, y sin eso no se guarda. Confirmar es el último botón del diálogo.
  const confirmar = page.locator('[role=dialog] button, [role=alertdialog] button, mat-dialog-container button').last()
  await confirmar.click({ timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(3000)
  if ((await leer()).puesto !== quiere) throw new Error('No pude cambiar «Ayudar a mejorar Flow». No se generó nada.')
  await page.keyboard.press('Escape')
}

/**
 * Un intento de leer el saldo: abre el menú de la cuenta y devuelve lo que dijo. `fallo` es en qué paso se quedó si no
 * salió; `texto`, lo que enseñó el menú cuando sí abrió (para ver por qué `saldoDe` no lo entendió).
 */
async function intentoSaldo(page: Page): Promise<{ saldo: Saldo | null; texto?: string; fallo?: string }> {
  await despejar(page)
  // En equipos justos la página tarda en pintar el botón: se espera a que exista antes de clicar, así el error dice
  // si nunca llegó a aparecer o si estaba y no se pudo clicar.
  const boton = page.locator('.header-user-button').first()
  await boton.waitFor({ state: 'visible', timeout: 30_000 })
  await boton.click({ timeout: 15_000 })
  // Los dos renglones de créditos: los de Google Flow (`movie_filter_auto`) y los de IA comprados (`credit-token-img`),
  // que solo salen si la cuenta los tiene. Con solo el primero, una de pago sin créditos de Flow no se leía.
  const suyo = page.locator('mat-icon:text-is("movie_filter_auto"), img.credit-token-img').first()
  if (
    !(await suyo.waitFor({ timeout: 10_000 }).then(
      () => true,
      () => false
    ))
  ) {
    await cerrarDialogoUsuario(page)
    return { saldo: null, fallo: 'el menú de la cuenta no llegó a abrirse' }
  }
  const texto = await suyo.evaluate((d) => {
    // Los iconos del mismo menú, y de cada uno su renglón: sube hasta dar con el número.
    const menu = d.closest('[role=dialog]') ?? document.body
    const iconos = [...menu.querySelectorAll<HTMLElement>('mat-icon, img.credit-token-img')].filter(
      (i) => i.tagName === 'IMG' || i.textContent?.trim() === 'movie_filter_auto'
    )
    const renglones = new Set<HTMLElement>()
    for (const icono of iconos) {
      let e = icono
      for (let i = 0; i < 2 && e.parentElement && !/\d/.test(e.innerText); i++) e = e.parentElement
      renglones.add(e)
    }
    return [...renglones].map((e) => e.innerText).join('\n')
  })
  await cerrarDialogoUsuario(page)
  return { saldo: saldoDe(texto, Date.now()), texto }
}

/**
 * Lo que le queda a la cuenta, del menú que abre su botón arriba a la derecha («Detalles de la cuenta»), en la página que
 * esté (el inicio o un proyecto). Sus renglones llevan el icono `movie_filter_auto` (los de Google Flow) y, si la cuenta
 * tiene, `credit-token-img` (los de IA). `null` si no lo dice; con `diag` queda
 * en `dicho` en qué paso falló o qué texto no se pudo leer, para que el error diga la causa y no un «sin leer» mudo.
 * Un menú que no abrió se intenta otra vez (un aviso o un clic tapado son pasajero); uno que abrió y no se entendió, no.
 */
export async function leerSaldo(page: Page, diag?: { dicho?: string; archivo?: string }): Promise<Saldo | null> {
  let ultimo: { saldo: Saldo | null; texto?: string; fallo?: string } = { saldo: null }
  for (let intento = 0; intento < 2 && !ultimo.saldo; intento++) {
    try {
      if (intento) await page.waitForTimeout(2000)
      const r = await intentoSaldo(page)
      ultimo = r
      if (r.fallo === undefined) break // el menú abrió: si no se entendió, repetir lo mismo no lo arregla
    } catch (e) {
      ultimo = {
        saldo: null,
        fallo: String(e instanceof Error ? e.message : e)
          .split('\n')[0]
          .slice(0, 160)
      }
      await cerrarDialogoUsuario(page).catch(() => {})
    }
  }
  if (diag && !ultimo.saldo) {
    // Qué se veía al fallar: el texto de la página dice si fue una bienvenida de Flow, un error o una página en blanco,
    // y la captura lo enseña tal cual. Sin esto, «sin leer» no distingue una laptop lenta de una página distinta.
    const partes = [ultimo.fallo]
    const pantalla = await page
      .evaluate(() => (document.body?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 140))
      .catch(() => '')
    if (pantalla) partes.push(`pantalla: «${pantalla}»`)
    if (ultimo.texto) partes.push(`menú: «${ultimo.texto.replace(/\s+/g, ' ').trim().slice(0, 140)}»`)
    if (diag.archivo) {
      await page.screenshot({ path: diag.archivo }).catch(() => {})
      partes.push(`captura: ${diag.archivo}`)
    }
    diag.dicho = partes.filter(Boolean).join(' · ').slice(0, 290) || undefined
  }
  return ultimo.saldo
}

/**
 * El saldo sin generar nada: en el inicio de Flow. Primero se lee la respuesta `nzlxg` que la propia página pide al
 * cargar (`saldoDeRpc`): es la fuente de verdad y no depende del menú, del idioma ni de que la pantalla haya terminado
 * de pintar — en equipos justos o con una bienvenida de por medio, el clic al menú podía no llegar nunca. Si esa
 * llamada no llega o no se entiende, se lee el menú como antes.
 */
export async function saldoEnFlow(
  page: Page,
  diag?: { dicho?: string; archivo?: string; sinSesion?: boolean }
): Promise<Saldo | null> {
  const respuesta = page
    .waitForResponse(
      (r) => {
        try {
          return (new URL(r.url()).searchParams.get('rpcids') ?? '').split(',').includes('nzlxg')
        } catch {
          return false
        }
      },
      { timeout: 45_000 }
    )
    .catch(() => null)
  await ir(page, URL_FLOW)
  const res = await respuesta
  const saldo = res ? saldoDeRpc(await res.text().catch(() => ''), Date.now()) : null
  if (saldo) return saldo
  const menu = await leerSaldo(page, diag)
  if (menu) return menu
  // Si la página quedó en el inicio público de Flow, la cuenta no entró: es sesión caída, no un fallo de lectura.
  // Las cookies lo dicen: `SAPISID` es la de Google y `OSID` la del flujo con Flow; sin ellas el menú nunca llega.
  if (diag) {
    const cookies = await page
      .context()
      .cookies()
      .catch(() => [] as { name: string; domain: string }[])
    const dominio = (d: string) => d.replace(/^\./, '')
    const google = cookies.some((c) => c.name === 'SAPISID' && /(^|\.)google\.com$/.test(dominio(c.domain)))
    const flujo = cookies.some((c) => /^(OSID|__Secure-OSID)$/.test(c.name) && dominio(c.domain) === 'flow.google.com')
    diag.sinSesion = !(google && flujo)
  }
  return null
}

/** Entra al proyecto de Hermit en Flow; si no hay (o se borró), crea uno. Devuelve su dirección. */
async function entrar(page: Page, proyecto: string | undefined): Promise<string> {
  const caja = page.locator('.base-prompt-box [role=textbox]').first()
  if (proyecto) {
    await ir(page, proyecto)
    await despejar(page)
    if (
      await caja.waitFor({ timeout: 15_000 }).then(
        () => true,
        () => false
      )
    )
      return proyecto
  }
  await ir(page, URL_FLOW)
  await despejar(page)
  await icono(page, 'add')
    .last()
    .click({ timeout: 20_000 })
    .catch(() => {
      throw new Error(
        'Flow no dejó crear un proyecto. Si es la primera vez, ábrelo una vez con esta cuenta (Opciones → Google Flow → Abrir Flow) y acepta su aviso.'
      )
    })
  await page.waitForURL(/\/project\//, { timeout: 30_000 })
  await caja.waitFor({ timeout: 30_000 })
  // El recorrido de bienvenida del primer proyecto.
  await despejar(page)
  return page.url().split('?')[0]
}

/**
 * Mueve la barra de la duración con las flechas hasta que diga `segundos`. Se lee lo que enseña («8 s»), no su valor: la
 * barra va de 0 a 7 y no dice qué duración es cada paso.
 */
async function ponerSegundos(page: Page, segundos: number) {
  const barra = page.getByRole('slider').first()
  const dice = () =>
    barra.evaluate((d) => {
      let e = d as HTMLElement
      while (e.parentElement && !/\d+\s*s\b/.test(e.innerText)) e = e.parentElement
      return Number(e.innerText.match(/(\d+)\s*s\b/)?.[1] ?? NaN)
    })
  await barra.focus({ timeout: 5000 })
  for (let i = 0; i < 12; i++) {
    const ahora = await dice()
    if (ahora === segundos) return
    if (Number.isNaN(ahora)) break
    await page.keyboard.press(ahora < segundos ? 'ArrowRight' : 'ArrowLeft')
    await page.waitForTimeout(150)
  }
  throw new Error(`No pude poner el video en ${segundos} s en Flow. No se generó nada.`)
}

/**
 * Elige `modelo` en el menú de modelos ya abierto. Si Flow ya no lo tiene (el 5 de diciembre de 2026 quitó Veo 3.1 Fast,
 * Quality y Omni 1.1), falla diciendo cuáles hay: si no, el clic vencía, parecía la red y se reintentaba en vano.
 */
export async function elegirModelo(page: Page, modelo: string) {
  const opciones = page.getByRole('menuitem')
  await opciones.first().waitFor({ timeout: 10_000 })
  const suya = opciones.filter({ hasText: modelo }).first()
  if (await suya.count()) return suya.click({ timeout: 10_000 })
  // Cada opción es su nombre y, debajo, un aviso («Dejará de estar disponible…»); el 🍌 de Nano Banana va antes.
  const hay = (await opciones.allInnerTexts()).map((t) =>
    t
      .trim()
      .split('\n')[0]
      .replace(/^[^\p{L}\p{N}]+/u, '')
      .trim()
  )
  await page.keyboard.press('Escape')
  throw new Error(`Flow ya no tiene ${modelo}. Hoy tiene: ${hay.join(', ')}. No se generó nada.`)
}

/** Elige en el panel del compositor lo pedido y devuelve lo que cuesta. Cierra el panel. */
async function elegir(page: Page, p: PedidoFlow): Promise<number> {
  await despejar(page)
  const botonCrop = page.locator('.base-prompt-box button:has(mat-icon:text-matches("^crop_"))').first()
  const yaAbierto = await page
    .locator('[role=radio]')
    .first()
    .isVisible()
    .catch(() => false)
  if (!yaAbierto) {
    await botonCrop.click({ timeout: 15_000 })
  }
  const radio = (icon: string) => page.locator(`[role=radio]:has(mat-icon:text-is("${icon}"))`)
  await radio(p.tipo === 'video' ? 'videocam' : 'image').click({ timeout: 10_000 })
  // Fotogramas o Ingredientes: sin elegirlo, queda el de la última vez.
  if (p.tipo === 'video') await radio(p.cuadros?.length ? 'crop_free' : 'chrome_extension').click({ timeout: 10_000 })
  if (p.tipo === 'video') {
    // En video la proporción sigue siendo un radio con icono crop_*.
    await radio(FORMATOS_VIDEO[p.formato]).click({ timeout: 10_000 })
  } else {
    // En imagen (5 de diciembre de 2026) la proporción dejó de ser un radio: es un desplegable
    // («Relación de aspecto: 9:16») con opciones «9:16\nHistorias», «1:1\nPerfil»…
    await page
      .locator('button[aria-label*="aspect" i], button[aria-label*="Relación" i]')
      .first()
      .click({ timeout: 10_000 })
    await page
      .getByRole('menuitemradio')
      .filter({ hasText: new RegExp(`^${p.formato.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) })
      .first()
      .click({ timeout: 10_000 })
  }
  await page.getByRole('radio', { name: 'x1', exact: true }).click({ timeout: 10_000 })
  // El de modelo ya no es el primer arrow_drop_down (el de la proporción va antes): se busca por su nombre.
  await page
    .locator('button[aria-label*="model" i], button[aria-label*="familia" i]')
    .first()
    .click({ timeout: 10_000 })
  await elegirModelo(page, p.modelo)
  // Omni enseña además la resolución (sin elegirla, 360p) y la duración, una barra de 3 a 10 s: se eligen siempre, y 8 s
  // como Veo.
  if (p.resolucion) {
    await page.getByRole('radio', { name: p.resolucion, exact: true }).click({ timeout: 10_000 })
    await ponerSegundos(page, 8)
  }
  // El costo se rehace tras elegir: se lee cuando dos lecturas seguidas coinciden.
  const panel = () =>
    page
      .locator('[role=radio]')
      .first()
      .evaluate((d, palabra) => {
        let e = d as HTMLElement
        while (e.parentElement && !new RegExp(palabra, 'i').test(e.innerText)) e = e.parentElement
        return e.innerText
      }, PALABRA_CREDITOS.source)
  let costo = creditosDe(await panel())
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(500)
    const otro = creditosDe(await panel())
    if (i && otro === costo) break
    costo = otro
  }
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  if (costo === null) throw new Error('Flow no dijo cuánto cuesta. No se generó nada.')
  return costo
}

const fotos = (page: Page) => page.locator('.base-prompt-box .prompt-top-row img')

/**
 * Sube una imagen en el panel que abre `hueco` (el + de las referencias o un hueco de fotograma) y la elige. Va con un
 * nombre propio, para reconocerla en la lista, y al subir Flow puede pedir aceptar «Derechos para usar esta imagen»: eso
 * lo declaró el usuario en Hermit (`server/flow/index.ts`), y por eso aquí se acepta. `false` si no subió.
 *
 * Flow ya no tiene panel de subida propio: el + abre los recursos del proyecto, la imagen sube ahí (su opción sale con
 * un `mat-spinner` mientras procesa) y hay que elegirla en la lista para que entre al compositor. Elegirla antes de que
 * termine no hace nada.
 */
async function subir(page: Page, hueco: Locator, ruta: string): Promise<boolean> {
  await hueco.click({ timeout: 10_000 })
  const panel = page
    .locator('.cdk-overlay-pane')
    .filter({ has: page.locator('mat-icon:text-is("upload")') })
    .last()
  const [selector] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 15_000 }),
    panel.locator('button:has(mat-icon:text-is("upload"))').click({ timeout: 10_000 })
  ])
  const ext = extname(ruta).toLowerCase()
  const nombre = `hermit-${randomBytes(4).toString('hex')}${ext}`
  await selector.setFiles({
    name: nombre,
    mimeType: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg',
    buffer: readFileSync(ruta)
  })
  await page
    .locator('mat-dialog-container button')
    .last()
    .click({ timeout: 3000 })
    .catch(() => {})
  const item = panel.locator('button[role=option]').filter({ hasText: nombre }).first()
  const enLaLista = await item.waitFor({ timeout: 60_000 }).then(
    () => true,
    () => false
  )
  if (!enLaLista) return false
  const lista = await item
    .locator('mat-spinner')
    .waitFor({ state: 'detached', timeout: 60_000 })
    .then(
      () => true,
      () => false
    )
  if (!lista) return false
  await item.click({ timeout: 10_000 })
  return true
}

/** Pone las referencias en el compositor («Ingredientes»), tras quitar las que hubiera. */
async function adjuntar(page: Page, rutas: string[]) {
  for (let i = await fotos(page).count(); i > 0; i--) {
    await page.locator('.base-prompt-box button:has(mat-icon:text-is("cancel"))').first().click({ timeout: 5000 })
    await page.waitForTimeout(300)
  }
  for (const [i, ruta] of rutas.entries()) {
    const subida = await subir(page, page.locator('.base-prompt-box button:has(mat-icon:text-is("add"))').first(), ruta)
    if (
      !subida ||
      !(await fotos(page)
        .nth(i)
        .waitFor({ timeout: 15_000 })
        .then(
          () => true,
          () => false
        ))
    )
      throw new Error(`Flow no tomó la referencia ${ruta}${await avisos(page)}.`)
  }
}

/**
 * Pone el primer fotograma y, si hay, el último («Fotogramas»). Sus huecos son dos botones vacíos («Iniciar» y
 * «Finalizar», en el idioma de la cuenta): el primero vacío es siempre el que toca, y al llenarse deja de estar vacío.
 */
async function ponerCuadros(page: Page, rutas: string[]) {
  const vacios = page.locator('.base-prompt-box button.empty-chip')
  if ((await vacios.count()) !== 2) throw new Error('Flow no enseñó los huecos de los fotogramas. No se generó nada.')
  for (const [i, ruta] of rutas.entries()) {
    const subida = await subir(page, vacios.first(), ruta)
    const puesta =
      subida &&
      (await page
        .waitForFunction((n) => document.querySelectorAll('.base-prompt-box button.empty-chip').length === n, 1 - i, {
          timeout: 15_000
        })
        .then(
          () => true,
          () => false
        ))
    if (!puesta) throw new Error(`Flow no tomó el ${i ? 'último' : 'primer'} fotograma, ${ruta}${await avisos(page)}.`)
  }
}

/** Espera a que acabe la tarjeta del pedido: al salir enseña su % y, al acabar, su imagen o su botón de reproducir. */
async function esperar(page: Page, tarjeta: Locator, tipo: PedidoFlow['tipo'], antes: string) {
  const firma = () =>
    tarjeta.evaluate((d) => `${(d as HTMLElement).innerText} ${d.querySelector('img')?.src ?? ''}`).catch(() => '')
  const salio = Date.now() + APARECE
  while ((await firma()) === antes) {
    const aviso = await avisos(page)
    if (aviso && AVISO_FRENADA.test(aviso)) {
      throw new Rechazado(`Flow rechazó el pedido${aviso}`, aviso, 0)
    }
    if (Date.now() > salio) {
      throw new NoArranco(`Flow no empezó a generar${aviso}.`)
    }
    await page.waitForTimeout(1000)
  }
  const fin = Date.now() + TERMINA
  let sinAvance = Date.now()
  while (Date.now() < fin) {
    const e = await tarjeta.evaluate((d, video) => {
      const texto = (d as HTMLElement).innerText
      const img = d.querySelector('img')
      // Listo = hay <video> o un icono play_* (Flow los renombra en cada rediseño: play_arrow → play_circle) y nada
      // girando. El % manda: mientras haya, no está lista aunque se vea un play.
      const lista = /\d+\s*%/.test(texto)
        ? false
        : video
          ? (!!d.querySelector('video') || /\bplay_[a-z_]+\b/i.test(texto)) &&
            !d.querySelector('mat-spinner, [class*=spinner], [role=progressbar]')
          : !!img?.complete && img.naturalWidth > 0
      return { avanza: /\d+\s*%/.test(texto), lista, texto }
    }, tipo === 'video')
    if (e.lista) return
    if (e.avanza) sinAvance = Date.now()
    else {
      if (AVISO_FRENADA.test(e.texto)) {
        const dicho = e.texto.replace(/\s+/g, ' ').slice(0, 200)
        throw new Rechazado(`Flow no lo generó: ${dicho}`, dicho, 0)
      }
      if (Date.now() - sinAvance > 60_000) {
        // Sin % y sin resultado: Flow lo rechazó y deja la tarjeta con su motivo. Casi siempre dice que no cobró, pero se
        // compara el saldo para saberlo: si cobró, no se puede reintentar en otra cuenta sin avisar.
        const dicho = e.texto.replace(/\s+/g, ' ').slice(0, 200)
        throw new Rechazado(`Flow no lo generó: ${dicho}`, dicho)
      }
    }
    await page.waitForTimeout(2000)
  }
  throw new Error(`Flow no acabó en ${TERMINA / 60_000} minutos.`)
}

/**
 * Cuando Flow falla o se retrasa, deja evidencia en `carpeta`: captura de la página y de qué dice la tarjeta (texto,
 * iconos, HTML). Así el próximo cambio de interfaz se diagnostica mirando archivos, no adivinando.
 */
async function evidencia(page: Page, tarjeta: Locator, carpeta: string | undefined, nombre: string) {
  if (!carpeta) return
  try {
    mkdirSync(carpeta, { recursive: true })
    const base = join(carpeta, `${new Date().toISOString().replace(/[:.]/g, '-')}-${nombre}`)
    await page.screenshot({ path: `${base}.png` }).catch(() => {})
    const datos = await tarjeta
      .evaluate((d) => ({
        texto: (d as HTMLElement).innerText,
        iconos: [...d.querySelectorAll('mat-icon, .material-icons, [class*=icon]')]
          .map((i) => (i.textContent || '').trim())
          .filter(Boolean),
        html: d.outerHTML.slice(0, 20000)
      }))
      .catch(() => null)
    if (datos) writeFileSync(`${base}.txt`, JSON.stringify(datos, null, 1))
  } catch {
    // La evidencia nunca puede tumbar el flujo.
  }
}

/** Baja lo de la tarjeta, con la opción de su menú, a `carpeta`. Devuelve la ruta. */
async function bajar(page: Page, b: Browser, tarjeta: Locator, carpeta: string): Promise<string> {
  mkdirSync(carpeta, { recursive: true })
  const cdp = await b.newBrowserCDPSession()
  await cdp.send('Browser.setDownloadBehavior', {
    behavior: 'allowAndName',
    downloadPath: carpeta,
    eventsEnabled: true
  })
  const bajada = new Promise<string>((ok, mal) => {
    let guid = ''
    cdp.on('Browser.downloadWillBegin', (e) => void (guid ||= e.guid))
    cdp.on('Browser.downloadProgress', (e) => {
      if (e.guid !== guid) return
      if (e.state === 'completed') ok(join(carpeta, guid))
      if (e.state === 'canceled') mal(new Error('Edge canceló la descarga.'))
    })
  })
  await tarjeta.click({ button: 'right', timeout: 15_000 })
  await page
    .getByRole('menuitem')
    .filter({ has: page.locator('mat-icon:text-is("download")') })
    .or(page.getByRole('menuitem').filter({ hasText: /download|descargar/i }))
    .first()
    .click({ timeout: 10_000 })
  // El rediseño pregunta la calidad antes de bajar («270p GIF animado», «720p Tamaño original», «1080p/4K
  // Reescalado»): se toma la original; si no hay menú, la descarga ya arrancó y esto no encuentra nada.
  const opciones =
    '.cdk-overlay-container [role=menuitem], .cdk-overlay-container [role=menuitemradio], .cdk-overlay-container button'
  const calidad = page
    .locator(opciones)
    .filter({ hasText: /tamaño original|original size/i })
    .or(page.locator(opciones).filter({ hasText: /^\s*\d{3,4}p(?!\s*(gif|anim|reescal))/i }))
    .first()
  if (await calidad.isVisible({ timeout: 4000 }).catch(() => false))
    await calidad.click({ timeout: 5000 }).catch(() => {})
  return Promise.race([
    bajada,
    new Promise<string>((_, mal) =>
      setTimeout(() => mal(new Error('Lo generado no bajó en 2 minutos.')), 120_000).unref()
    )
  ])
}

/**
 * Deja el compositor listo para generar, sin generar: entra al proyecto, elige lo pedido, comprueba el costo y pone las
 * imágenes. Devuelve lo que costará.
 */
export async function prepararEnFlow(
  page: Page,
  proyecto: string | undefined,
  p: PedidoFlow,
  alEntrar: (proyecto: string) => void
): Promise<number> {
  alEntrar(await entrar(page, proyecto))
  const creditos = await elegir(page, p)
  if (creditos > p.tope) throw new Error(`Cuesta ${creditos} créditos y el tope es ${p.tope}. No se generó nada.`)
  if (p.cuadros?.length) await ponerCuadros(page, p.cuadros)
  else await adjuntar(page, p.referencias ?? [])
  return creditos
}

/**
 * Genera lo pedido en el proyecto de Hermit y lo baja a `carpeta`. Si cuesta más que `tope`, no genera. Los pedidos van de
 * uno en uno: la tarjeta nueva es la primera del proyecto. `alEntrar` recibe el proyecto en cuanto se sabe, para no crear
 * otro si lo demás falla. `saldoAntes` es el saldo leído antes de preparar (en el inicio de Flow), para medir lo que gastó
 * un rechazo: no se vuelve a abrir el menú de la cuenta justo antes de enviar, porque su panel tapa el compositor.
 */
export async function generarEnFlow(
  b: Browser,
  page: Page,
  proyecto: string | undefined,
  p: PedidoFlow,
  carpeta: string,
  alEntrar: (proyecto: string) => void,
  saldoAntes: Saldo | null = null,
  alAvanzar?: (paso: 'configurar' | 'generar' | 'descargar') => void,
  diag?: string
) {
  let creditos: number
  alAvanzar?.('configurar')
  try {
    creditos = await prepararEnFlow(page, proyecto, p, alEntrar)
  } catch (e) {
    const aviso = await avisos(page).catch(() => '')
    const msg = e instanceof Error ? e.message : String(e)
    if (AVISO_FRENADA.test(aviso) || AVISO_FRENADA.test(msg)) {
      throw new Rechazado(`Flow frenó la cuenta al preparar: ${msg}${aviso}`, aviso || msg, 0)
    }
    if (esFalloDeNavegador(msg)) throw new FalloNavegador(`Flow no preparó el pedido (${msg})${aviso}.`)
    if (e instanceof SinEmpezar) throw e
    throw new SinEmpezar(`Flow no preparó el pedido (${msg})${aviso}.`)
  }
  // Después de preparar: cada imagen subida también es una tarjeta del proyecto.
  const tarjeta = page.locator('flow-tile-container').first()
  const antes = (await tarjeta.count())
    ? await tarjeta.evaluate((d) => `${(d as HTMLElement).innerText} ${d.querySelector('img')?.src ?? ''}`)
    : ''
  await despejar(page)
  try {
    const caja = page.locator('.base-prompt-box [role=textbox]').first()
    await caja.waitFor({ timeout: 15_000 })
    // Si un panel quedó abierto (el de la cuenta tras leer el saldo, un modal), tapa la caja: no se clickea a ciegas.
    if (await panelAbierto(page)) {
      await cerrarDialogoUsuario(page)
      if (await panelAbierto(page)) throw new FalloNavegador('Flow dejó un panel abierto encima del compositor.')
    }
    await caja.click({ timeout: 10_000 })
    await page.keyboard.insertText(p.prompt.split(/\s+/).join(' '))
    await page.waitForTimeout(500)
    await icono(page, 'arrow_forward').last().click({ timeout: 10_000 })
  } catch (e) {
    const aviso = await avisos(page).catch(() => '')
    const msg = e instanceof Error ? e.message : String(e)
    if (AVISO_FRENADA.test(aviso) || AVISO_FRENADA.test(msg)) {
      throw new Rechazado(`Flow frenó la cuenta al enviar el prompt: ${msg}${aviso}`, aviso || msg, 0)
    }
    if (esFalloDeNavegador(msg)) throw new FalloNavegador(`Flow no envió el prompt (${msg})${aviso}.`)
    if (e instanceof SinEmpezar) throw e
    throw new SinEmpezar(`Flow no envió el prompt (${msg})${aviso}.`)
  }
  alAvanzar?.('generar')
  try {
    await esperar(page, tarjeta, p.tipo, antes)
  } catch (e) {
    await evidencia(page, tarjeta, diag, 'esperar')
    if (!(e instanceof Rechazado)) throw e
    const saldo = await leerSaldo(page).catch(() => null)
    throw new Rechazado(e.message, e.aviso, gastoDeRechazo(saldoAntes, saldo), saldo)
  }
  alAvanzar?.('descargar')
  try {
    return { creditos, archivo: await bajar(page, b, tarjeta, carpeta) }
  } catch (e) {
    await evidencia(page, tarjeta, diag, 'bajar')
    throw e
  }
}
