import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import type { ServerPush } from '../../shared/types.ts'
import { enIdioma } from '../textos/index.ts'
import { cuerpo, ErrorHttp, falla, json, responderError } from '../http.ts'
import { DONDE, dondeDeUrl, type proyectosDelEditor } from './peticion.ts'
import { cambioEnMedio, clipsMedidos, huellaGuardada } from './proyecto.ts'
import type { vozDelEditor } from './regenerar.ts'
import { escribirVoces, leerVoces, vocesAGuardar, vozEnMp4 } from './voz.ts'

/**
 * Las rutas de la voz generada (`/api/recortes/voz…`). Lo que hacen está en `voz.ts` y `regenerar.ts`. Este archivo
 * nunca importa `server/recortes.ts`.
 */

const PedidoVoz = z.object({
  ...DONDE,
  voces: z.unknown().optional(),
  clip: z.unknown().optional(),
  indice: z.unknown().optional(),
  huella: z.string().optional()
})

export function rutasDeVoz({
  proyectoDePeticion,
  regenerando,
  regenerarLinea,
  avisar
}: Pick<ReturnType<typeof proyectosDelEditor>, 'proyectoDePeticion'> &
  ReturnType<typeof vozDelEditor> & { avisar?: (msg: ServerPush) => void }) {
  // La voz generada: guardar las líneas y el elenco, regenerar una línea y cómo va.
  async function vozApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const dondeDe = dondeDeUrl(url)
    const sub = url.pathname.slice('/api/recortes/voz'.length)
    const esEstadoVoz = sub === '/estado' && req.method === 'GET'
    const esRegenerar = sub === '/regenerar' && req.method === 'POST'
    const esGuardarVoz = sub === '' && req.method === 'POST'
    if (!esEstadoVoz && !esRegenerar && !esGuardarVoz) return false
    const d: z.output<typeof PedidoVoz> = esEstadoVoz ? {} : await cuerpo(req, PedidoVoz)
    const p = await proyectoDePeticion(dondeDe(d))
    if (!p) return responderError(res, falla(404, 'exportar', 'sinClips'))
    if (esEstadoVoz) {
      const r = regenerando.get(p.proyecto)
      return json(res, 200, { regenerando: r ? { ...r, etapa: enIdioma(r.etapa, r.etapaDicho) } : null })
    }
    if (esRegenerar) {
      const r = await regenerarLinea(p.proyecto, d.clip, d.indice)
      return r instanceof ErrorHttp ? responderError(res, r) : json(res, 200, { ok: true })
    }
    const { clips } = await clipsMedidos(p.proyecto)
    const actual = leerVoces(
      p.proyecto,
      clips.map((c) => c.nombre)
    )
    if (!actual) return responderError(res, falla(404, 'exportar', 'sinVoz'))
    const nuevas = vocesAGuardar(actual, d.voces, await vozEnMp4(p.proyecto, actual))
    const cambio = cambioEnMedio(p.proyecto, d.huella)
    if (cambio) return json(res, 409, cambio)
    if ('error' in nuevas) return json(res, 400, nuevas)
    const escrito = escribirVoces(p.proyecto, actual, nuevas)
    const huella = huellaGuardada(p.proyecto)
    if (escrito) avisar?.({ type: 'recortes', proyecto: p.proyecto, evento: 'timeline', huella })
    return json(res, 200, { ok: true, voces: nuevas, huella })
  }

  return { vozApi }
}
