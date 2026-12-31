/**
 * El enrutador de `/api`: una tabla en orden (`server/rutas/tabla.ts`) que se recorre de arriba abajo, como la cadena de
 * `if` que había en `api()`. Gana la primera que coincide; un manejador que devuelve `false` dice «no es mía, sigue
 * buscando». Las entradas `delega` llaman al enrutador de un módulo, que por dentro sigue igual.
 *
 * El enrutador no lee el cuerpo ni escribe cabeceras: eso lo hace cada manejador, como antes (`/api/upload` lo lee a
 * trozos). Lo que lanza un manejador sube a quien llamó a `despachar`, que contesta el 500.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'

export type Metodo = 'GET' | 'POST' | '*'
/** `p`: los grupos de la ruta, si es un `RegExp`. `metodo`: el de la petición (`GET` si no trae). */
export type Peticion = { req: IncomingMessage; res: ServerResponse; url: URL; p: string[]; metodo: string }
/** `false`: no es mía, sigue buscando. Cualquier otra cosa: contestada. */
type Resultado = boolean | undefined | Promise<boolean | undefined>

export type Ruta =
  | {
      /** Lo que fija el test: `sesiones.enviar`. */
      nombre: string
      metodo: Metodo | readonly Metodo[]
      /** Exacta, o un `RegExp` con grupos, que llegan en `p`. */
      ruta: string | RegExp
      /** Para los conjuntos que la ruta sola no dice: `OTROS[p[0]]`, `PROVEEDORES.includes(p[0])`. */
      si?: (p: string[]) => boolean
      manejador: (q: Peticion) => Resultado
    }
  | {
      nombre: string
      /** El enrutador del módulo, igual por dentro: `true` si contestó. */
      delega: (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<boolean>
      /** Si se le pregunta en esta petición: `permite('clips')`, que se mira cada vez. */
      activa?: () => boolean
    }

/** Los grupos de `r` si coincide con este método y esta ruta; `null` si no. */
function coincide(r: Ruta, metodo: string, ruta: string): string[] | null {
  if ('delega' in r) return null
  const p = typeof r.ruta === 'string' ? (r.ruta === ruta ? [] : null) : (r.ruta.exec(ruta)?.slice(1) ?? null)
  if (!p) return null
  const metodos: readonly Metodo[] = typeof r.metodo === 'string' ? [r.metodo] : r.metodo
  if (!metodos.includes('*') && !metodos.includes(metodo as Metodo)) return null
  return !r.si || r.si(p) ? p : null
}

/** Solo compara, sin llamar a nada: el test la usa sin levantar el servidor. Las delegadas no se miran por dentro. */
export function encontrar(tabla: readonly Ruta[], metodo: string, ruta: string): Ruta | undefined {
  return tabla.find((r) => coincide(r, metodo, ruta))
}

/** Recorre la tabla en orden hasta que alguien conteste. `false`: nadie; sigue la interfaz. */
export async function despachar(
  tabla: readonly Ruta[],
  req: IncomingMessage,
  res: ServerResponse,
  url: URL
): Promise<boolean> {
  const metodo = req.method ?? 'GET'
  for (const r of tabla) {
    if ('delega' in r) {
      if ((!r.activa || r.activa()) && (await r.delega(req, res, url))) return true
      continue
    }
    const p = coincide(r, metodo, url.pathname)
    if (p && (await r.manejador({ req, res, url, p, metodo })) !== false) return true
  }
  return false
}
