import type { IncomingMessage, ServerResponse } from 'node:http'
import { nombreAparte } from '../shared/aparte.ts'

type Peticion = Pick<IncomingMessage, 'headers' | 'method' | 'url'>

/** `<nombre>.localhost`: la dirección propia del código que Hermit no escribió (`shared/aparte.ts`). */
const APARTE = /^([a-z0-9.-]+)\.localhost(?::\d+)?$/

/**
 * Solo admite la ventana de Hermit y los scripts locales. Host corta el DNS rebinding; Sec-Fetch-Site y Origin impiden
 * que otra página use la API o abra el WebSocket. Google puede volver solo a YouTube OAuth como navegación de documento:
 * ese adaptador comprueba además el state único y PKCE antes de guardar una cuenta o sus permisos.
 */
export function peticionDeConfianza(req: Peticion, puerto: number | string): boolean {
  const propios = [`localhost:${puerto}`, `127.0.0.1:${puerto}`]
  const host = req.headers.host ?? ''
  const sitio = req.headers['sec-fetch-site']
  if (!propios.includes(host)) {
    // En la dirección propia de un hilo (o del visor 3D) solo se lee lo suyo, nunca la API ni el WebSocket. Lo pide su
    // misma página, o la abre como marco la ventana de Hermit: lo dice su `Referer`.
    const nombre = host.endsWith(`:${puerto}`) ? APARTE.exec(host)?.[1] : undefined
    const ruta = direccionDe(req)?.pathname ?? ''
    if (!nombre || !['GET', 'HEAD'].includes(req.method ?? '') || nombreAparte(ruta) !== nombre) return false
    const marcoDeHermit =
      req.headers['sec-fetch-dest'] === 'iframe' &&
      propios.some((p) => (req.headers.referer ?? '').startsWith(`http://${p}/`))
    return !sitio || sitio === 'same-origin' || sitio === 'none' || marcoDeHermit
  }
  const origen = req.headers.origin
  const propio = !origen || propios.some((p) => origen === `http://${p}`)
  const retornoYoutube =
    req.method === 'GET' &&
    req.url?.split('?')[0] === '/api/youtube/oauth' &&
    req.headers['sec-fetch-mode'] === 'navigate' &&
    req.headers['sec-fetch-dest'] === 'document'
  if (retornoYoutube && (propio || origen === 'https://accounts.google.com')) return true
  if (sitio && sitio !== 'same-origin' && sitio !== 'none') return false
  return propio
}

/**
 * La dirección que se pide, o nada si no se puede leer (`//`). Con `new URL`, fuera de un `try`, esa petición cerraba el
 * servidor entero.
 */
export const direccionDe = (req: Pick<IncomingMessage, 'url'>, base = 'http://x'): URL | null =>
  URL.parse(req.url ?? '/', base)

/**
 * La puerta del servidor: si atiende la petición. Toda respuesta sale con `nosniff`: el navegador usa el tipo que se le
 * dice, y un archivo que no es HTML no se abre como HTML.
 */
export function puerta(req: IncomingMessage, res: ServerResponse, puerto: number | string): boolean {
  res.setHeader('x-content-type-options', 'nosniff')
  return peticionDeConfianza(req, puerto)
}

/**
 * La CSP de un archivo que Hermit no escribió, si es de los que corren código (HTML y SVG); vale también abierto solo, sin
 * su marco. En la dirección de Hermit se ve sin scripts y sin su origen, y sus enlaces abren otra pestaña. En su dirección
 * propia (`shared/aparte.ts`) corre con su origen, que no es el de Hermit.
 */
export function cspAjena(tipo: string, host = ''): Record<string, string> {
  if (!/^(text\/html|image\/svg\+xml)\b/.test(tipo)) return {}
  const permisos = APARTE.test(host) ? 'allow-scripts allow-same-origin' : 'allow-popups allow-popups-to-escape-sandbox'
  return { 'content-security-policy': `sandbox ${permisos}` }
}
