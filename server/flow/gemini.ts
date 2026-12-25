import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, Page } from 'playwright-core'
import { paginaNueva } from '../chromium.ts'
import { FalloNavegador, SinEmpezar } from './pagina.ts'

/**
 * Las imágenes de Gemini (`gemini.google.com`), con la misma cuenta de Google que ya tiene la sesión en su Edge:
 * Gemini no tiene API para esto y la web es la misma para todos los idiomas de la cuenta, así que los botones se
 * buscan por su nombre en español y en inglés. Comprobado el 30 de noviembre de 2026: el compositor es un
 * `div.ql-editor` de Quill, «Crear imagen» es una casilla de «Cargas y herramientas», y la imagen bajada por su
 * botón «Descargar imagen» llega como JPEG (~10–60 s). La proporción no tiene botón: va dicha en el prompt.
 */

export const URL_GEMINI = 'https://gemini.google.com/app'
/** Lo que espera a que Gemini termine la imagen: más que en Flow, que suele tardar un minuto. */
const TERMINA = 4 * 60_000
/** Cada cuánto se mira si la página ya contestó con un límite o un «no puedo». */
const REVISAR = 5_000

/**
 * Gemini frenó a la cuenta por pedir demasiado (su límite propio, no el de Flow): no es un fallo del pedido ni
 * de la página, así que `index.ts` la descansa con motivo `limite` y el pedido pasa a otra cuenta.
 */
export class LimiteGemini extends SinEmpezar {}

export const paginaGemini = async (b: Browser): Promise<Page> => paginaNueva(b, { ancho: 1000, alto: 1200 })

/** La proporción pedida, dicha en el prompt: Gemini no tiene botón de formato y la saca del texto. */
const ASPECTO: Record<string, string> = {
  '9:16': 'vertical 9:16 portrait orientation',
  '16:9': 'horizontal 16:9 landscape orientation',
  '1:1': 'square 1:1 orientation',
  '4:3': 'landscape 4:3 orientation',
  '3:4': 'vertical 3:4 portrait orientation'
}

/** Los textos con que Gemini dice que no por la cuenta: el límite propio de imágenes, no un rechazo del pedido. */
const LIMITE =
  /l[ií]mite|rate.?limit|too many|has alcanzado|int[ée]ntalo (de nuevo )?m[aá]s tarde|try again later|cuota|quota/i
/** Los textos con que se niega por el contenido: eso es del pedido, no de la cuenta — no se reintenta en otra. */
const NEGATIVA =
  /no puedo (crear|generar|ayudar|producir)|can'?t (create|generate|help)|no estoy en condiciones|viola|inappropriate/i

async function ir(page: Page) {
  for (let i = 0; i < 2; i++) {
    await page.goto(URL_GEMINI, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {})
    if (page.url().startsWith('https://accounts.google.com/'))
      throw new SinEmpezar('Gemini ya no tiene la sesión de esta cuenta de Google: vuelve a conectarla.', true)
    if (!page.url().startsWith('https://consent.google.com/')) return
    await page
      .getByRole('button', { name: /accept|aceptar/i })
      .last()
      .click({ timeout: 10_000 })
      .catch(() => {})
    await page.waitForLoadState('domcontentloaded', { timeout: 30_000 }).catch(() => {})
  }
}

/** Cierra lo que tape el compositor (avisos, tours, diálogos), como `despejar` de Flow. */
async function despejar(page: Page) {
  await page.keyboard.press('Escape').catch(() => {})
  const boton = page.locator('[role=dialog] button, [role=alertdialog] button').last()
  if (await boton.isVisible().catch(() => false)) await boton.click({ timeout: 2000 }).catch(() => {})
}

/** El botón «Cargas y herramientas» (o «Upload and tools»). */
const cargas = (page: Page) =>
  page.getByRole('button', { name: /Cargas y herramientas|Upload and tools|Tools/i }).first()

/**
 * Deja «Crear imagen» encendida: sin ella Gemini contesta con texto en vez de imagen. La casilla vive en el menú de
 * cargas; si ya estaba, no se toca.
 */
async function crearImagen(page: Page) {
  await cargas(page).click({ timeout: 15_000 })
  const casilla = page.getByRole('menuitemcheckbox', { name: /Crear imagen|Create image/i }).first()
  await casilla.waitFor({ timeout: 10_000 })
  if ((await casilla.getAttribute('aria-checked')) !== 'true') await casilla.click({ timeout: 5000 })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
}

/**
 * Sube las referencias por «Subir archivos»: caen como fichas en el compositor, y con ellas Gemini sigue a los
 * personajes o el estilo pedido (como las `referencias` de Flow).
 */
async function subir(page: Page, rutas: string[]) {
  for (const ruta of rutas) {
    await cargas(page).click({ timeout: 15_000 })
    const opcion = page.getByRole('menuitem', { name: /Subir archivos|Upload files/i }).first()
    await opcion.waitFor({ timeout: 10_000 })
    const [selector] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 15_000 }),
      opcion.click({ timeout: 10_000 })
    ])
    const ext = ruta.toLowerCase()
    await selector.setFiles({
      name: `hermit${ext.slice(ext.lastIndexOf('.'))}`,
      mimeType: ext.endsWith('.png') ? 'image/png' : ext.endsWith('.webp') ? 'image/webp' : 'image/jpeg',
      buffer: readFileSync(ruta)
    })
    // La ficha tarda un poco en subir; sin ella el prompt saldría sin la referencia.
    await page.waitForTimeout(2500)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
  }
}

/** Lo que dice la página ahora, para reconocer un límite o una negativa sin leer toda la respuesta. */
const textoDe = (page: Page) =>
  page.evaluate(() => (document.body?.innerText ?? '').replace(/\s+/g, ' ')).catch(() => '')

/**
 * Genera una imagen en Gemini y la deja en `bajada` (una carpeta por pedido, como en Flow). Devuelve su ruta.
 * Lanza `SinEmpezar` si no llegó a mandarse (sesión, página), `FalloNavegador` si la página no respondió,
 * `LimiteGemini` si la cuenta llegó a su límite; un «no puedo» por el contenido es un error del pedido.
 */
export async function generarImagenGemini(
  page: Page,
  pedido: { prompt: string; formato: string; referencias: string[] },
  bajada: string
): Promise<string> {
  await ir(page)
  await despejar(page)
  const editor = page.locator('div.ql-editor[contenteditable=true]').first()
  await editor.waitFor({ timeout: 30_000 })
  if (pedido.referencias.length) await subir(page, pedido.referencias)
  await crearImagen(page)

  const aspecto = ASPECTO[pedido.formato] ? `\n\nAspect ratio: ${ASPECTO[pedido.formato]}.` : ''
  await editor.click({ timeout: 10_000 })
  await page.keyboard.insertText(`${pedido.prompt}${aspecto}`)
  await page.waitForTimeout(400)
  await page.keyboard.press('Enter')

  const descargar = page.getByRole('button', { name: /Descargar imagen|Download image/i }).last()
  const limite = Date.now() + TERMINA
  let revisar = 0
  while (Date.now() < limite) {
    await page.waitForTimeout(1000)
    if (await descargar.isVisible().catch(() => false)) break
    if (Date.now() >= revisar) {
      revisar = Date.now() + REVISAR
      const texto = (await textoDe(page)).slice(-3000)
      if (LIMITE.test(texto))
        throw new LimiteGemini('Gemini frenó a la cuenta por límite de imágenes. No se generó nada.')
      if (NEGATIVA.test(texto) && !/Creando|Generando|Creating|Generando tu/i.test(texto))
        throw new Error('Gemini no quiso generar esa imagen (su contenido). No es de la cuenta: cambia el pedido.')
    }
  }
  if (!(await descargar.isVisible().catch(() => false)))
    throw new FalloNavegador('Gemini no terminó la imagen a tiempo. No se generó nada.')

  mkdirSync(bajada, { recursive: true })
  const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), descargar.click()])
  const temporal = await descarga.path()
  if (!temporal) throw new FalloNavegador('La descarga de Gemini no dejó archivo.')
  const archivo = join(bajada, 'imagen.jpg')
  copyFileSync(temporal, archivo)
  return archivo
}
