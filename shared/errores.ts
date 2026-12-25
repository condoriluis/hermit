/**
 * Cómo se dice el error de algo que se atrapó con `catch`, que llega como `unknown`. Lo usan el servidor, la web y
 * Electron, para no escribir cada vez `e instanceof Error ? e.message : String(e)`.
 */

/** El texto del error: `e.message` si es un `Error`; si no, `otro` (si se da) o el valor tal cual como texto. */
export const mensaje = (e: unknown, otro?: string): string => (e instanceof Error ? e.message : (otro ?? String(e)))

/** Solo el primer renglón del texto del error, para avisos de una línea. */
export const primeraLinea = (e: unknown): string => mensaje(e).split('\n')[0]

/** Lo que cabe en los `datos` de una frase guardada: tiene que sobrevivir a JSON. */
export type Dato = string | number | boolean | readonly string[]

/**
 * Qué se dijo, aparte de cómo: `clave` (`espacio.ocupado`) y los `datos` de la frase, en orden. Va al lado del texto en
 * todo lo que se guarda o se manda. El código compara `clave`, nunca el texto, que cambia de idioma; lo de antes no la trae.
 */
export interface Dicho {
  clave?: string
  datos?: readonly Dato[]
}

/** Un error que sabe su `clave`. Se hace con `falla` (`server/http.ts`). */
export class ErrorConClave extends Error {
  readonly clave?: string
  readonly datos?: readonly Dato[]
  constructor(texto: string, { clave, datos }: Dicho = {}) {
    super(texto)
    this.clave = clave
    this.datos = datos
  }
}

/** Lo atrapado, para contestarlo o guardarlo: `{ error }` y, si la trae, su `clave` y sus `datos`. */
export function errorDe(e: unknown): Dicho & { error: string } {
  const { clave, datos } = e instanceof ErrorConClave ? e : {}
  return { error: mensaje(e), ...(clave ? { clave } : {}), ...(datos ? { datos } : {}) }
}

/**
 * Las claves de los errores que cortan un turno y el chat explica a su manera (`errorLlano`, `web/src/items.ts`). Las
 * escriben `server/sessions.ts` (`chat`) y los adaptadores (`agentes`), que las tienen en su diccionario del servidor con
 * este nombre, y las lee la interfaz: están aquí para que nadie espere a nadie. Lo que dice el proveedor llega sin
 * `clave`, y se sigue reconociendo por sus palabras, como los hilos de antes.
 */
export const CLAVES_TURNO = {
  /** El servidor se cerró a mitad del turno. */
  caida: 'chat.caida',
  /** Lo detuvo la persona. */
  detenido: 'agentes.detenido',
  sinCuentaOpenCode: 'agentes.sinCuentaOpenCode',
  /** Se acabó el uso gratis de OpenCode. */
  sinUsoGratis: 'agentes.sinUsoGratis',
  /** El modelo gratis de OpenCode está saturado. */
  modeloSaturado: 'agentes.modeloSaturado',
  /** Se acabó la cuota de Antigravity. */
  sinCuota: 'agentes.sinCuota'
} as const
