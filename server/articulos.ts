/**
 * Dónde publica la card «Artículos»: la API del blog de cada quien y, si la tiene, su Cloudinary para la portada.
 * Vive en `data/articulos.json` (sobrevive a las actualizaciones, es del usuario) y lo leen los scripts de la skill
 * `articulo-blog`, que lo buscan en `<app>/data/` — en desarrollo, la raíz del repo; en la app instalada, la suya.
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { mensaje } from '../shared/errores.ts'
import { dirname, join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import type { ArticulosConfig } from '../shared/types.ts'
import { cuerpo, json } from './http.ts'
import { guardar } from './disco.ts'

/**
 * Lo que manda `web/src/Articulos.tsx` al guardar y al probar (`ArticulosConfig`). Sin topes de largo: `limpiar` recorta
 * cada campo, como antes.
 */
const Config = z.object({
  apiUrl: z.string().optional(),
  apiKey: z.string().optional(),
  authHeader: z.string().optional(),
  headers: z.record(z.string(), z.string()).optional(),
  endpoint: z.string().optional(),
  method: z.enum(['POST', 'PUT', 'PATCH']).optional(),
  plantilla: z.string().optional(),
  respuesta: z.object({ ok: z.string(), id: z.string(), slug: z.string() }).partial().optional(),
  estados: z.object({ borrador: z.string(), publicado: z.string() }).partial().optional(),
  cloudinary: z
    .object({ cloudName: z.string(), apiKey: z.string(), apiSecret: z.string(), folder: z.string() })
    .partial()
    .optional(),
  categoryId: z.union([z.number(), z.string()]).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED']).optional()
}) satisfies z.ZodType<ArticulosConfig>

const vacio = (s: unknown, max = 500) => (typeof s === 'string' ? s.trim().slice(0, max) : '')

/** Solo lo que la config conoce, limpio: cualquier otro campo del cliente se tira. */
function limpiar(d: ArticulosConfig): ArticulosConfig {
  const c: ArticulosConfig = {}
  const apiUrl = vacio(d.apiUrl, 300)
  if (apiUrl) {
    try {
      const u = new URL(apiUrl)
      if (u.protocol === 'https:' || u.protocol === 'http:') c.apiUrl = u.origin + u.pathname.replace(/\/+$/, '')
    } catch {
      // Una dirección que no es URL se guarda tal cual: el script dirá que no responde.
      if (/^https?:\/\//.test(apiUrl)) c.apiUrl = apiUrl.replace(/\/+$/, '')
    }
  }
  const apiKey = vacio(d.apiKey, 500)
  if (apiKey) c.apiKey = apiKey
  const authHeader = vacio(d.authHeader, 100)
  if (authHeader && /^[\w-]+$/.test(authHeader)) c.authHeader = authHeader
  if (d.headers && typeof d.headers === 'object' && !Array.isArray(d.headers)) {
    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(d.headers).slice(0, 10)) {
      const nombre = vacio(k, 100)
      const valor = vacio(v, 500)
      if (nombre && /^[\w-]+$/.test(nombre) && valor) headers[nombre] = valor
    }
    if (Object.keys(headers).length) c.headers = headers
  }
  const endpoint = vacio(d.endpoint, 200)
  if (endpoint) c.endpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`
  const method = vacio(d.method, 10).toUpperCase()
  if (method === 'POST' || method === 'PUT' || method === 'PATCH') c.method = method
  const plantilla = vacio(d.plantilla, 8000)
  if (plantilla) {
    // La plantilla debe quedar como JSON válido una vez puestos los marcadores en null.
    try {
      JSON.parse(plantilla.replace(/\{\{[^}]*\}\}/g, 'null'))
      c.plantilla = plantilla
    } catch {
      // Una plantilla rota no se guarda: el script usaría el formato clásico.
    }
  }
  const ruta = (v: unknown) => {
    const s = vacio(v, 100)
    return /^[\w]+(\.[\w]+)*$/.test(s) ? s : ''
  }
  const resp = d.respuesta ?? {}
  const respuesta: NonNullable<ArticulosConfig['respuesta']> = {}
  for (const k of ['ok', 'id', 'slug'] as const) {
    const r = ruta(resp[k])
    if (r) respuesta[k] = r
  }
  if (Object.keys(respuesta).length) c.respuesta = respuesta
  const est = d.estados ?? {}
  const estados: NonNullable<ArticulosConfig['estados']> = {}
  const borrador = vacio(est.borrador, 60)
  const publicado = vacio(est.publicado, 60)
  if (borrador) estados.borrador = borrador
  if (publicado) estados.publicado = publicado
  if (Object.keys(estados).length) c.estados = estados
  const cl = d.cloudinary ?? {}
  const cloudinary = {
    cloudName: vacio(cl.cloudName, 100),
    apiKey: vacio(cl.apiKey, 100),
    apiSecret: vacio(cl.apiSecret, 100),
    folder: vacio(cl.folder, 100) || 'articulos'
  }
  if (cloudinary.cloudName || cloudinary.apiKey || cloudinary.apiSecret) c.cloudinary = cloudinary
  if (typeof d.categoryId === 'number' && Number.isFinite(d.categoryId) && d.categoryId > 0)
    c.categoryId = Math.floor(d.categoryId)
  else {
    const slug = vacio(d.categoryId, 100)
    if (slug) c.categoryId = slug
  }
  if (d.status === 'PUBLISHED' || d.status === 'DRAFT') c.status = d.status
  return c
}

export function articulos(app: string) {
  const archivo = join(app, 'data', 'articulos.json')
  const leer = (): ArticulosConfig => {
    try {
      return JSON.parse(readFileSync(archivo, 'utf8')) as ArticulosConfig
    } catch {
      return {}
    }
  }
  async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    if (path === '/api/articulos/config') {
      if (req.method === 'GET') return (json(res, 200, leer()), true)
      if (req.method === 'POST') {
        const c = limpiar(await cuerpo(req, Config))
        mkdirSync(dirname(archivo), { recursive: true })
        guardar(archivo, JSON.stringify(c, null, 1))
        return (json(res, 200, c), true)
      }
      return false
    }
    // «Probar conexión»: un GET de lectura al endpoint con la llave — nunca escribe ni publica nada.
    if (path === '/api/articulos/probar' && req.method === 'POST') {
      const d = await cuerpo(req, Config)
      const apiUrl = vacio(d.apiUrl, 300)
      const apiKey = vacio(d.apiKey, 500)
      if (!apiUrl || !apiKey) return (json(res, 200, { ok: false, detalle: 'Faltan la dirección o la llave.' }), true)
      let base = ''
      try {
        const u = new URL(apiUrl)
        if (u.protocol === 'https:' || u.protocol === 'http:') base = u.origin + u.pathname.replace(/\/+$/, '')
      } catch {
        // la dirección no es URL: cae al aviso
      }
      if (!base) return (json(res, 200, { ok: false, detalle: 'La dirección no es una URL http(s) válida.' }), true)
      const ep = vacio(d.endpoint, 200)
      const ruta = ep ? (ep.startsWith('/') ? ep : `/${ep}`) : '/api/articles'
      const auth = vacio(d.authHeader, 100)
      const cab = /^[\w-]+$/.test(auth) ? auth : 'x-api-key'
      const headers: Record<string, string> = { accept: 'application/json', 'user-agent': 'Hermit' }
      if (d.headers && typeof d.headers === 'object' && !Array.isArray(d.headers)) {
        for (const [k, v] of Object.entries(d.headers).slice(0, 10)) {
          const n = vacio(k, 100)
          const val = vacio(v, 500)
          if (n && /^[\w-]+$/.test(n) && val) headers[n] = val
        }
      }
      headers[cab] = apiKey
      try {
        const r = await fetch(base + ruta, {
          method: 'GET',
          headers,
          redirect: 'follow',
          signal: AbortSignal.timeout(10_000)
        })
        const muestra = (await r.text().catch(() => '')).slice(0, 300)
        if (r.ok)
          return (
            json(res, 200, {
              ok: true,
              estado: r.status,
              detalle: `La API respondió ${r.status} y aceptó la llave en la prueba de lectura.`,
              muestra
            }),
            true
          )
        if (r.status === 401 || r.status === 403)
          return (
            json(res, 200, {
              ok: false,
              estado: r.status,
              detalle: `La API respondió pero rechazó la llave (HTTP ${r.status}): revisa el header «${cab}» y su valor.`,
              muestra
            }),
            true
          )
        if (r.status === 404 || r.status === 405)
          return (
            json(res, 200, {
              ok: false,
              estado: r.status,
              detalle: `El servidor responde, pero ${ruta} no acepta lectura (HTTP ${r.status}). La llave no se pudo comprobar así: se confirmará al publicar.`,
              muestra
            }),
            true
          )
        return (
          json(res, 200, { ok: false, estado: r.status, detalle: `La API respondió HTTP ${r.status}.`, muestra }), true
        )
      } catch (e) {
        return (json(res, 200, { ok: false, detalle: `No se pudo conectar: ${mensaje(e)}` }), true)
      }
    }
    return false
  }
  return { api }
}
