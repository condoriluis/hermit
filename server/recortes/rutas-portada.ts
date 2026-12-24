import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import { servir } from '../etapas.ts'
import { bytes, cuerpo, json } from '../http.ts'
import { comoConsulta, DONDE, dondeDeUrl, type proyectosDelEditor } from './peticion.ts'
import type { planDelEditor } from './plan.ts'
import {
  cuadroEn,
  jsonDePortada,
  leerAjustes,
  letraDe,
  MAX_IMAGEN,
  type portadaDelEditor,
  sacarCuadro
} from './portada.ts'

/**
 * Las rutas de la portada (`/api/recortes/portada…`). Lo que hacen está en `portada.ts`. Este archivo nunca importa
 * `server/recortes.ts`.
 */

const PedidoPortada = z.object({ ...DONDE, ajustes: z.unknown().optional() })

export function rutasDePortada({
  proyectoDePeticion,
  portadaDelExport,
  portada
}: Pick<ReturnType<typeof proyectosDelEditor>, 'proyectoDePeticion'> &
  Pick<ReturnType<typeof planDelEditor>, 'portadaDelExport'> & { portada: ReturnType<typeof portadaDelEditor> }) {
  const { infoPortada, cambiarPortada, deshacerPortada, lineaDelProyecto, ajustesDelDialogo, aplicarPortada } = portada

  // La portada: verla, cambiarla por una imagen de la computadora (cuerpo crudo) y deshacer el último cambio. Y
  // hacerla desde un cuadro del video: sus ajustes, el cuadro, la letra y «Aplicar».
  async function portadaApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const dondeDe = dondeDeUrl(url)
    const sub = url.pathname.slice('/api/recortes/portada'.length)
    const esDeshacer = sub === '/deshacer' && req.method === 'POST'
    const esAplicar = sub === '/aplicar' && req.method === 'POST'
    const esLectura = ['/ajustes', '/cuadro', '/fuente'].includes(sub) && req.method === 'GET'
    if (sub !== '' && !esDeshacer && !esAplicar && !esLectura) return false
    const d: z.output<typeof PedidoPortada> = esDeshacer || esAplicar ? await cuerpo(req, PedidoPortada) : {}
    const donde = dondeDe(d)
    const p = await proyectoDePeticion(donde)
    if (!p) {
      req.resume()
      return json(res, 404, { error: 'Ese proyecto no tiene clips.' })
    }
    const consulta = comoConsulta(donde)
    if (sub === '/ajustes') return json(res, 200, await ajustesDelDialogo(p.proyecto, p.cardId, consulta))
    if (sub === '/cuadro') {
      const t = Number(url.searchParams.get('t') ?? Number.NaN)
      if (!Number.isFinite(t)) return json(res, 400, { error: 'Falta el segundo del cuadro.' })
      const [{ pos }, { vertical }] = await Promise.all([
        lineaDelProyecto(p.proyecto),
        portadaDelExport(p.proyecto, p.cardId)
      ])
      const cuadro = cuadroEn(pos, t)
      const jpg = cuadro && (await sacarCuadro(cuadro, vertical))
      if (!jpg) return json(res, 404, { error: 'No hay un cuadro en ese segundo.' })
      // La dirección lleva la versión de la línea de tiempo: el mismo segundo de la misma edición es el mismo cuadro.
      res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' })
      res.end(jpg)
      return true
    }
    if (sub === '/fuente') {
      const ruta = jsonDePortada((await portadaDelExport(p.proyecto, p.cardId)).destino)
      const letra = letraDe(ruta, leerAjustes(ruta)?.fuente ?? null)
      if (!letra) return json(res, 404, { error: 'La portada no tiene letra propia.' })
      return servir(req, res, letra, 'no-cache')
    }
    if (esAplicar) {
      const r = await aplicarPortada(p.proyecto, p.cardId, d.ajustes)
      if ('error' in r) return json(res, r.status, { error: r.error })
      return json(res, 200, { ok: true, portada: infoPortada(r, consulta) })
    }
    if (req.method === 'GET') {
      const { actual } = await portadaDelExport(p.proyecto, p.cardId)
      if (!actual) return json(res, 404, { error: 'El proyecto aún no tiene portada.' })
      return servir(req, res, actual, 'no-cache')
    }
    if (esDeshacer) {
      const r = await deshacerPortada(p.proyecto)
      if ('error' in r) return json(res, r.status, { error: r.error })
      return json(res, 200, {
        ok: true,
        portada: infoPortada(await portadaDelExport(p.proyecto, p.cardId), consulta)
      })
    }
    const imagen = await bytes(req, { max: MAX_IMAGEN, aviso: 'Sube una imagen de menos de 40 MB.' })
    if (!imagen.length) return json(res, 400, { error: 'Sube una imagen de menos de 40 MB.' })
    const r = await cambiarPortada(p.proyecto, p.cardId, imagen)
    if ('error' in r) return json(res, r.status, { error: r.error })
    return json(res, 200, { ok: true, portada: infoPortada(r, consulta) })
  }

  return { portadaApi }
}
