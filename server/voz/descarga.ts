/**
 * El botón con que AI Studio baja la voz ya hecha. La página lo cambia sin avisar: el 29 de diciembre de 2026 la voz
 * salió y Hermit no lo encontró. Por eso vale cualquier control a la vista, también dentro de un marco, que diga
 * «download» en su nombre, en su ayuda o en su icono, que la página puede esconder a los lectores de pantalla.
 */
import type { Locator, Page } from 'playwright-core'

const CONTROL = 'button, a, [role="button"], [role="menuitem"]'
const DICE = [
  '[aria-label*="download" i]',
  '[title*="download" i]',
  '[mattooltip*="download" i]',
  ':has-text("download")'
].join(', ')

/** Lo espera hasta `ms`; `null` si no sale. */
export async function botonDeBajar(page: Page, ms: number): Promise<Locator | null> {
  for (const hasta = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 300))) {
    for (const marco of page.frames()) {
      const boton = marco.locator(CONTROL).and(marco.locator(DICE)).filter({ visible: true }).first()
      if (await boton.count().catch(() => 0)) return boton
    }
    if (Date.now() >= hasta) return null
  }
}

/**
 * Los controles a la vista, uno por renglón, para saber cómo se llama ahora el que faltó. Sin los que llevan un correo
 * (el de la cuenta).
 */
export async function controlesALaVista(page: Page): Promise<string> {
  const deCadaMarco = page.frames().map((marco) =>
    marco
      .locator(CONTROL)
      .filter({ visible: true })
      .evaluateAll((todos) =>
        todos.map((c) =>
          [
            c.tagName.toLowerCase(),
            ...['aria-label', 'title', 'mattooltip'].map((a) => c.getAttribute(a)),
            c.textContent
          ]
            .map((t) => (t ?? '').replace(/\s+/g, ' ').trim())
            .join(' | ')
        )
      )
      .catch(() => [])
  )
  return (await Promise.all(deCadaMarco))
    .flat()
    .filter((t) => !t.includes('@'))
    .map((t) => t.slice(0, 200))
    .join('\n')
}
