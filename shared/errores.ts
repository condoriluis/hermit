/**
 * Cómo se dice el error de algo que se atrapó con `catch`, que llega como `unknown`. Lo usan el servidor, la web y
 * Electron, para no escribir cada vez `e instanceof Error ? e.message : String(e)`.
 */

/** El texto del error: `e.message` si es un `Error`; si no, `otro` (si se da) o el valor tal cual como texto. */
export const mensaje = (e: unknown, otro?: string): string => (e instanceof Error ? e.message : (otro ?? String(e)))

/** Solo el primer renglón del texto del error, para avisos de una línea. */
export const primeraLinea = (e: unknown): string => mensaje(e).split('\n')[0]
