import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import type { ServerResponse } from 'node:http'
import { dirname, join, resolve, sep } from 'node:path'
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
import { ErrorHttp, falla, json, responderError } from '../http.ts'
import { conIdPropio, textosDeclarados } from './declaracion.ts'
import type { exportDelEditor } from './exportar.ts'
import { videoDeCarpeta } from './fuentes.ts'
import { medioDelProyecto } from './medios.ts'
import { paraElAgente } from './peticion.ts'
import type { portadaDelEditor } from './portada.ts'
import { huellaGuardada, leerDocumento, olvidarMedidas } from './proyecto.ts'
import type { vozDelEditor } from './regenerar.ts'
import { escribirVoces, leerVoces } from './voz.ts'

/**
 * Las acciones del agente sobre la línea de tiempo (`/api/recortes/acciones`), un lote cada vez. Qué hace cada una está
 * en `shared/recortes-acciones.ts`. Este archivo nunca importa `server/recortes.ts`.
 *
 * Una acción se apunta en `revision/acciones.jsonl` cuando ya está hecha, y su `idempotencyKey` hace que no se repita
 * (issue 486). Si el servidor se para entre hacerla y apuntarla, repetir el lote la hace otra vez: un cambio doble se ve y
 * se deshace; apuntada antes, se perdería sin que nadie lo supiera.
 */

type Resultado = {
  tipo: string
  idempotencyKey?: string
  cambiado: boolean
  idempotente: boolean
  detalle: string
  id?: string
}

/** Lo que tiene que salir bien para que una acción esté hecha; una línea de voz es su propio paso. */
type Paso = 'documento' | 'voces' | 'portada' | 'render' | { clip: string; indice: number }

/**
 * Las llaves ya apuntadas. Una línea a medias (el disco se llenó, el servidor se paró) no tapa las demás. Las de un turno
 * que la persona deshizo no cuentan, salvo que lo rehiciera (`server/deshacer-turno.ts`): su cambio ya no está.
 */
function llavesApuntadas(registro: string): Set<string> {
  const llaves = new Set<string>()
  let texto = ''
  try {
    texto = readFileSync(registro, 'utf8')
  } catch {}
  for (const ln of texto.split(/\r?\n/)) {
    try {
      const { idempotencyKey: llave, tipo, llaves: delTurno } = JSON.parse(ln)
      if (tipo === 'deshacerTurno') for (const l of delTurno) llaves.delete(l)
      if (tipo === 'rehacerTurno') for (const l of delTurno) llaves.add(l)
      if (typeof llave === 'string' && llave) llaves.add(llave)
    } catch {}
  }
  return llaves
}

/** Añade renglones al registro, en uno nuevo aunque el último quedara a medias. */
function anadirAlRegistro(registro: string, renglones: string) {
  mkdirSync(dirname(registro), { recursive: true })
  const aMedias = existsSync(registro) && !/(^|\n)$/.test(readFileSync(registro, 'utf8'))
  appendFileSync(registro, (aMedias ? '\n' : '') + renglones, 'utf8')
}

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
    // texto-fijo: lo lee el agente
    if (!lista.length) return (json(res, 400, { error: 'Envía `accion` o `acciones`.' }), true)

    const registro = join(proyecto, 'revision', 'acciones.jsonl')
    const antes = llavesApuntadas(registro)

    // Lo que espera va antes de leer el documento: lo que dura cada archivo que añade `addMedia`, por su ruta relativa
    // (`medioDelProyecto`). Leído el documento, nada espera hasta escribirlo, y lo que la persona guarde mientras no se
    // pisa (issue 361).
    const largos: Record<string, number> = {}
    const rutas = new Map<AccionTimeline, string>()
    try {
      for (const a of lista)
        if (a?.tipo === 'addMedia' && !antes.has(String(a.idempotencyKey ?? '').trim()))
          rutas.set(a, await medioDelProyecto(proyecto, a, largos))
    } catch (e) {
      return (json(res, 400, { error: mensaje(paraElAgente(e)) }), true)
    }
    let leido: { huella: string; documento: Awaited<ReturnType<typeof leerDocumento>> }
    do leido = { huella: huellaGuardada(proyecto), documento: await leerDocumento(proyecto) }
    while (leido.huella !== huellaGuardada(proyecto))
    const { clipsBase, doc: inicial } = leido.documento
    if (!clipsBase.length && !inicial.fuentes)
      return responderError(res, paraElAgente(falla(404, 'exportar', 'sinClipsParaRecortar')))
    // Otra vez, ya sin esperas: lo que otro lote con las mismas llaves hizo mientras tanto no se repite.
    const llaves = llavesApuntadas(registro)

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
    const resultados: Resultado[] = []
    /** Lo que aún no está hecho ni apuntado. */
    let pendientes: { paso: Paso; accion: AccionTimeline; resultado: Resultado }[] = []

    try {
      for (const a of lista) {
        const ik = typeof a?.idempotencyKey === 'string' ? a.idempotencyKey.trim() : ''
        if (ik && llaves.has(ik)) {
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
        if (r.portada) {
          // `setCover`: solo una imagen que ya esté dentro de la carpeta del proyecto (la de todos, si es un video suelto).
          const carpetas = [proyecto, videoDeCarpeta(proyecto)?.padre ?? proyecto].map((c) => resolve(c))
          const abs = carpetas
            .map((c) => resolve(c, r.portada as string))
            .find((f) => statSync(f, { throwIfNoEntry: false })?.isFile())
          if (!abs || !carpetas.some((c) => abs.startsWith(c + sep)))
            // texto-fijo: lo lee el agente
            throw new Error(`La portada tiene que ser una imagen dentro del proyecto: «${r.portada}» no lo es.`)
          portadaPedida = abs
        }
        docActual = r.doc
        if (r.render) renderPedido = r.render
        if (ik) llaves.add(ik)
        const resultado: Resultado = {
          tipo: a.tipo,
          ...(ik ? { idempotencyKey: ik } : {}),
          cambiado: r.cambiado,
          idempotente: false,
          detalle: r.detalle,
          ...(r.id ? { id: r.id } : {})
        }
        resultados.push(resultado)
        // De varias portadas o varios renders de un lote vale el último: todos quedan hechos con él.
        const paso =
          r.regenerarVoz ?? (r.portada ? 'portada' : r.render ? 'render' : r.voces ? 'voces' : ('documento' as const))
        pendientes.push({ paso, accion: a, resultado })
      }
    } catch (e) {
      return (json(res, 400, { error: mensaje(paraElAgente(e)) }), true)
    }

    let sinApuntar = ''
    let aviso: string | undefined
    /** Apunta las acciones de un paso que ya salió bien. Que no se pueda no deshace lo hecho: se avisa. */
    const apuntar = (paso: Paso) => {
      for (const { accion, resultado } of pendientes.filter((p) => p.paso === paso)) {
        const { idempotencyKey, tipo, cambiado, detalle } = resultado
        const renglon = {
          ts: Date.now(),
          ...(idempotencyKey ? { idempotencyKey } : {}),
          tipo,
          cambiado,
          detalle,
          accion
        }
        sinApuntar += `${JSON.stringify(renglon)}\n`
      }
      pendientes = pendientes.filter((p) => p.paso !== paso)
      if (!sinApuntar) return
      try {
        anadirAlRegistro(registro, sinApuntar)
        sinApuntar = ''
        aviso = undefined
      } catch (e) {
        aviso = `Lo que no está pendiente quedó hecho, pero no se pudo apuntar en revision/acciones.jsonl (${mensaje(e)}): no lo repitas, ni con la misma llave.`
      }
    }
    /** Algo se negó con el lote ya guardado: `pendiente` marca lo que falta, también en una llave repetida. */
    const negar = (e: unknown) => {
      const quedan = resultados.map((r) => {
        const falta = pendientes.find(
          ({ resultado: p }) => p === r || (r.idempotencyKey && p.idempotencyKey === r.idempotencyKey)
        )
        return falta ? { ...falta.resultado, pendiente: true } : r
      })
      const status = e instanceof ErrorHttp ? e.status : 500
      return json(res, status, { error: mensaje(paraElAgente(e)), resultados: quedan, ...(aviso ? { aviso } : {}) })
    }

    if (docCambiado) {
      // La carpeta de uno de varios videos nace al guardar.
      mkdirSync(proyecto, { recursive: true })
      guardar(join(proyecto, 'recortes.json'), JSON.stringify(docActual, null, 1))
      olvidarMedidas(proyecto)
    }
    apuntar('documento')

    let renderResp: { ok?: boolean; error?: string } | undefined
    try {
      let vocesCambiadas = false
      try {
        vocesCambiadas = !!vocesIniciales && !!vocesActuales && escribirVoces(proyecto, vocesIniciales, vocesActuales)
        apuntar('voces')
      } finally {
        if (docCambiado || vocesCambiadas)
          avisar?.({ type: 'recortes', proyecto, evento: 'timeline', huella: huellaGuardada(proyecto) })
      }

      // Las líneas que pidió regenerar, de una en una y con lo de arriba ya escrito (la línea nueva es la que suena).
      for (const { paso } of [...pendientes]) {
        if (typeof paso === 'string') continue
        const rr = await regenerarLinea(proyecto, paso.clip, paso.indice)
        if (rr instanceof ErrorHttp) return negar(rr)
        apuntar(paso)
      }

      // La portada antes que el render: un `setCover` y un `render` en el mismo lote exportan ya con la nueva.
      if (portadaPedida) {
        const rp = await cambiarPortada(proyecto, cardId, await readFile(portadaPedida))
        if (rp instanceof ErrorHttp) return negar(rp)
        apuntar('portada')
      }

      // El render está hecho cuando arranca; cómo acaba lo dice su estado (`/estado`).
      if (renderPedido) {
        const rr = await lanzarRearme(proyecto, cardId, { ...renderPedido, audio: normalizarSoloAudio(renderPedido) })
        if (rr instanceof ErrorHttp) return negar(rr)
        apuntar('render')
        renderResp = { ok: true }
      }
    } catch (e) {
      return negar(e)
    }

    const pos = calcularPosiciones(fuentesDelDoc(clipsBase, docActual, largos), docActual.clips, docActual.orden)
    return (
      json(res, 200, {
        ok: true,
        resultados,
        total: Math.round(largoDelProyecto(pos.total, docActual) * 100) / 100,
        ...(renderResp ? { render: renderResp } : {}),
        ...(aviso ? { aviso } : {})
      }),
      true
    )
  }

  return { aplicarAcciones }
}
