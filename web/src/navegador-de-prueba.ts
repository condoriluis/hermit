/**
 * Solo para los tests: lo que comparten los que abren páginas en Chromium. La app no lo importa, así que no llega a la
 * que se vende (por eso no está en `server/chromium.ts`, que sí es de la app).
 */

/**
 * Lo que se espera a que algo pase en la página, en ms: el tope de Playwright. Es holgado a propósito, porque la
 * computadora más lenta del CI (Mac con Intel) tarda varias veces más que una normal, y solo se gasta entero cuando la
 * prueba falla de verdad. No sirve para medir velocidad ni para probar que algo no aparece: eso lleva su propio tope.
 */
export const ESPERA = 30_000
