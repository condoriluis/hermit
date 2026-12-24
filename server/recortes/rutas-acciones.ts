import { appendFileSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import type { ServerResponse } from 'node:http'
import { join, resolve, sep } from 'node:path'
import { mensaje } from '../../shared/errores.ts'
import { calcularPosiciones, largoDelProyecto, normalizarSoloAudio } from '../../shared/recortes.ts'
import {
  type AccionTimeline,
  aplicarAccionTimeline,
  fuentesDelDoc,
  type PedidoRender
} from '../../shared/recortes-acciones.ts'
import type { ServerPush } from '../../shared/types.ts'
import { guardar } from '../disco.ts'
import { json } from '../http.ts'
import { conIdPropio, textosDeclarados } from './declaracion.ts'
import type { exportDelEditor } from './exportar.ts'
import { videoDeCarpeta } from './fuentes.ts'
import { medioDelProyecto } from './medios.ts'
import type { portadaDelEditor } from './portada.ts'
import { huellaGuardada, leerDocumento, olvidarMedidas } from './proyecto.ts'
import type { vozDelEditor } from './regenerar.ts'
import { escribirVoces, leerVoces } from './voz.ts'

/**
 * Las acciones del agente sobre la línea de tiempo (`/api/recortes/acciones`), un lote cada vez. Qué hace cada una está
 * en `shared/recortes-acciones.ts`. Este archivo nunca importa `server/recortes.ts`.
 */
export function accionesDelEditor({
  regenerarLinea,
  cambiarPortada,
  lanzarRearme,
  avisar
}: Pick<ReturnType<typeof vozDelEditor>, 'regenerarLinea'> &
  Pick<ReturnType<typeof portadaDelEditor>, 'cambiarPortada'> &
  ReturnType<typeof exportDelEditor> & { avisar?: (msg: ServerPush) => void }) {
  async function aplicarAcciones(
    res: ServerResponse,
    proyecto: string,
    cardId: string | undefined,
    accionesBody: { accion?: AccionTimeline; acciones?: AccionTimeline[] } | undefined
  ): Promise<boolean> {
    const lista = Array.isArray(accionesBody?.acciones)
      ? accionesBody!.acciones
      : accionesBody?.accion
        ? [accionesBody.accion]
        : []
    if (!lista.length) return (json(res, 400, { error: 'Envía `accion` o `acciones`.' }), true)

    const revision = join(proyecto, 'revision')
    const logAcc = join(revision, 'acciones.jsonl')
    const llavesPrevias = new Set<string>()
    try {
      for (const ln of readFileSync(logAcc, 'utf8').split(/\r?\n/)) {
        if (!ln.trim()) continue
        const obj = JSON.parse(ln)
        if (typeof obj.idempotencyKey === 'string' && obj.idempotencyKey) llavesPrevias.add(obj.idempotencyKey)
      }
    } catch {}

    // Lo que espera va antes de leer el documento: lo que dura cada archivo que añade `addMedia`, por su ruta relativa
    // (`medioDelProyecto`). Leído el documento, nada espera hasta escribirlo, y lo que la persona guarde mientras no se
    // pisa (issue 361).
    const largos: Record<string, number> = {}
    const rutas = new Map<AccionTimeline, string>()
    try {
      for (const a of lista)
        if (a?.tipo === 'addMedia' && !llavesPrevias.has(String(a.idempotencyKey ?? '').trim()))
          rutas.set(a, await medioDelProyecto(proyecto, a, largos))
    } catch (e) {
      return (json(res, 400, { error: mensaje(e) }), true)
    }
    let leido: { huella: string; documento: Awaited<ReturnType<typeof leerDocumento>> }
    do leido = { huella: huellaGuardada(proyecto), documento: await leerDocumento(proyecto) }
    while (leido.huella !== huellaGuardada(proyecto))
    const { clipsBase, doc: inicial } = leido.documento
    if (!clipsBase.length && !inicial.fuentes)
      return (json(res, 404, { error: 'Ese proyecto no tiene clips para recortar.' }), true)
    mkdirSync(revision, { recursive: true })

    let docActual = inicial
    // Los ids de las capas del estilo: un texto propio no toma uno (se vería como la capa y guardar lo dejaría caer).
    const declaradosAcc = textosDeclarados(proyecto)
    let renderPedido: PedidoRender | undefined
    let portadaPedida: string | undefined
    // La voz generada: `setVoiceLine` la cambia (se escribe en `voces/` al final) y `regenVoiceLine` pide una línea.
    const vocesIniciales = leerVoces(
      proyecto,
      clipsBase.map((c) => c.nombre)
    )
    let vocesActuales = vocesIniciales
    let docCambiado = false
    const regenPedidas: { clip: string; indice: number }[] = []
    const resultados: {
      tipo: string
      idempotencyKey?: string
      cambiado: boolean
      idempotente: boolean
      detalle: string
      id?: string
    }[] = []

    try {
      for (const a of lista) {
        const ik = typeof a?.idempotencyKey === 'string' ? a.idempotencyKey.trim() : ''
        if (ik && llavesPrevias.has(ik)) {
          resultados.push({
            tipo: a.tipo,
            idempotencyKey: ik,
            cambiado: false,
            idempotente: true,
            detalle: `Ya aplicada (${ik})`
          })
          continue
        }
        const accion = a?.tipo === 'addMedia' ? { ...a, ruta: rutas.get(a) ?? a.ruta } : a
        const r = aplicarAccionTimeline(
          { clipsBase, doc: docActual, voces: vocesActuales, largos },
          conIdPropio(accion, docActual.textos ?? [], declaradosAcc)
        )
        if (r.voces) vocesActuales = r.voces
        else if (r.cambiado) docCambiado = true
        if (r.regenerarVoz) regenPedidas.push(r.regenerarVoz)
        if (r.portada) {
          // `setCover`: solo una imagen que ya esté dentro de la carpeta del proyecto (la de todos, si es un video suelto).
          const carpetas = [proyecto, videoDeCarpeta(proyecto)?.padre ?? proyecto].map((c) => resolve(c))
          const abs = carpetas
            .map((c) => resolve(c, r.portada as string))
            .find((f) => statSync(f, { throwIfNoEntry: false })?.isFile())
          if (!abs || !carpetas.some((c) => abs.startsWith(c + sep)))
            throw new Error(`La portada tiene que ser una imagen dentro del proyecto: «${r.portada}» no lo es.`)
          portadaPedida = abs
        }
        docActual = r.doc
        if (r.render) renderPedido = r.render
        if (ik) llavesPrevias.add(ik)
        resultados.push({
          tipo: a.tipo,
          ...(ik ? { idempotencyKey: ik } : {}),
          cambiado: r.cambiado,
          idempotente: false,
          detalle: r.detalle,
          ...(r.id ? { id: r.id } : {})
        })
        appendFileSync(
          logAcc,
          JSON.stringify({
            ts: Date.now(),
            ...(ik ? { idempotencyKey: ik } : {}),
            tipo: a.tipo,
            cambiado: r.cambiado,
            detalle: r.detalle,
            accion: a
          }) + '\n',
          'utf8'
        )
      }
    } catch (e) {
      return (json(res, 400, { error: mensaje(e) }), true)
    }

    if (docCambiado) {
      guardar(join(proyecto, 'recortes.json'), JSON.stringify(docActual, null, 1))
      olvidarMedidas(proyecto)
    }
    const vocesCambiadas = !!vocesIniciales && !!vocesActuales && escribirVoces(proyecto, vocesIniciales, vocesActuales)
    if (docCambiado || vocesCambiadas)
      avisar?.({ type: 'recortes', proyecto, evento: 'timeline', huella: huellaGuardada(proyecto) })

    // Las líneas que pidió regenerar, de una en una y con lo de arriba ya escrito (la línea nueva es la que suena).
    for (const rv of regenPedidas) {
      const rr = await regenerarLinea(proyecto, rv.clip, rv.indice)
      if ('error' in rr) return json(res, rr.status, { error: rr.error, resultados })
    }

    // La portada antes que el render: un `setCover` y un `render` en el mismo lote exportan ya con la nueva.
    if (portadaPedida) {
      const rp = await cambiarPortada(proyecto, cardId, await readFile(portadaPedida))
      if ('error' in rp) return json(res, rp.status, { error: rp.error, resultados })
    }

    let renderResp: { ok?: boolean; error?: string } | undefined
    if (renderPedido) {
      const rr = await lanzarRearme(proyecto, cardId, { ...renderPedido, audio: normalizarSoloAudio(renderPedido) })
      if ('error' in rr) return (json(res, rr.status, { error: rr.error, resultados }), true)
      renderResp = { ok: true }
    }

    const pos = calcularPosiciones(fuentesDelDoc(clipsBase, docActual, largos), docActual.clips, docActual.orden)
    return (
      json(res, 200, {
        ok: true,
        resultados,
        total: Math.round(largoDelProyecto(pos.total, docActual) * 100) / 100,
        ...(renderResp ? { render: renderResp } : {})
      }),
      true
    )
  }

  return { aplicarAcciones }
}
