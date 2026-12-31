import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import { servir } from '../servir.ts'
import { bytes, cuerpo, ErrorHttp, falla, json, responderError } from '../http.ts'
import { textos } from '../textos/index.ts'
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
      return responderError(res, falla(404, 'exportar', 'sinClips'))
    }
    const consulta = comoConsulta(donde)
    if (sub === '/ajustes') return json(res, 200, await ajustesDelDialogo(p.proyecto, p.cardId, consulta))
    if (sub === '/cuadro') {
      const t = Number(url.searchParams.get('t') ?? Number.NaN)
      if (!Number.isFinite(t)) return responderError(res, falla(400, 'exportar', 'faltaElSegundo'))
      const [{ pos }, { vertical }] = await Promise.all([
        lineaDelProyecto(p.proyecto),
        portadaDelExport(p.proyecto, p.cardId)
      ])
      const cuadro = cuadroEn(pos, t)
      const jpg = cuadro && (await sacarCuadro(cuadro, vertical))
      if (!jpg) return responderError(res, falla(404, 'exportar', 'sinCuadroAhi'))
      // La dirección lleva la versión de la línea de tiempo: el mismo segundo de la misma edición es el mismo cuadro.
      res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' })
      res.end(jpg)
      return true
    }
    if (sub === '/fuente') {
      const ruta = jsonDePortada((await portadaDelExport(p.proyecto, p.cardId)).destino)
      const letra = letraDe(ruta, leerAjustes(ruta)?.fuente ?? null)
      if (!letra) return responderError(res, falla(404, 'exportar', 'portadaSinLetra'))
      return servir(req, res, letra, 'no-cache')
    }
    if (esAplicar) {
      const r = await aplicarPortada(p.proyecto, p.cardId, d.ajustes)
      if (r instanceof ErrorHttp) return responderError(res, r)
      return json(res, 200, { ok: true, portada: infoPortada(r, consulta) })
    }
    if (req.method === 'GET') {
      const { actual } = await portadaDelExport(p.proyecto, p.cardId)
      if (!actual) return responderError(res, falla(404, 'exportar', 'sinPortada'))
      return servir(req, res, actual, 'no-cache')
    }
    if (esDeshacer) {
      const r = await deshacerPortada(p.proyecto)
      if (r instanceof ErrorHttp) return responderError(res, r)
      return json(res, 200, {
        ok: true,
        portada: infoPortada(await portadaDelExport(p.proyecto, p.cardId), consulta)
      })
    }
    const imagen = await bytes(req, { max: MAX_IMAGEN, aviso: textos('exportar').imagenMuyGrande })
    if (!imagen.length) return responderError(res, falla(400, 'exportar', 'imagenMuyGrande'))
    const r = await cambiarPortada(p.proyecto, p.cardId, imagen)
    if (r instanceof ErrorHttp) return responderError(res, r)
    return json(res, 200, { ok: true, portada: infoPortada(r, consulta) })
  }

  return { portadaApi }
}
