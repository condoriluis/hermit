/**
 * Acciones tipadas e idempotentes para controlar el editor de clips (F6: API HTTP y MCP `editor`).
 * Comparte exactamente las mismas reglas de normalización/serialización que la UI (`shared/recortes.ts`).
 */
import {
  ajusteBase,
  ajusteDe,
  calcularPosiciones,
  clipsActivos,
  limpiarAjuste,
  limpiarAudio,
  normalizarAudios,
  normalizarExport,
  normalizarFormato,
  normalizarOrden,
  normalizarRecortes,
  normalizarTextos,
  serializarRecortes,
  TRANSICIONES,
  type AjusteClip,
  type AnimacionTexto,
  type ClipRecorte,
  type EstadoPista,
  type EstadoPistaAudio,
  type EstiloSubtitulo,
  type ExportPreset,
  type FormatoVideo,
  type KeyframeTransform,
  type OverlayTexto,
  type PistaAudio,
  type PlantillaTexto,
  type Quita,
  type RecortesDoc,
  type ResultadoPosiciones,
  type SubtituloItem
} from './recortes.ts'

export type AccionTimeline =
  | {
      idempotencyKey?: string
      tipo: 'split'
      clipId: string
      /** Segundo de corte (en la fuente del clip por defecto, o de salida si `enSalida: true`). */
      t: number
      enSalida?: boolean
      transicion?: string
      transicionDur?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'trim'
      clipId: string
      desde?: number
      hasta?: number
      quitar?: [number, number]
    }
  | {
      idempotencyKey?: string
      tipo: 'move'
      clipId?: string
      indice?: number
      audioOffset?: number
      audioId?: string
      en?: number
      inicio?: number
      fin?: number
      textoId?: string
      desde?: number
      hasta?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'delete'
      clipId?: string
      corteEn?: number
      audioId?: string
      textoId?: string
      ripple?: boolean
    }
  | {
      idempotencyKey?: string
      tipo: 'duplicate'
      clipId: string
      nuevoId?: string
      congelarEn?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'reorder'
      orden: string[]
    }
  | {
      idempotencyKey?: string
      tipo: 'detachAudio'
      clipId: string
      separar?: boolean
      audioId?: string
    }
  | {
      idempotencyKey?: string
      tipo: 'setVolume'
      clipId?: string
      audioId?: string
      volumen?: number
      silencio?: boolean
      ducking?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'setFade'
      clipId?: string
      audioId?: string
      fadeIn?: number
      fadeOut?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'setTransition'
      clipId: string
      transicion: string
      transicionDur?: number
      corteEn?: number
    }
  | {
      idempotencyKey?: string
      tipo: 'setSpeed'
      clipId: string
      velocidad?: number
      reversa?: boolean
    }
  | {
      idempotencyKey?: string
      tipo: 'addText'
      id?: string
      texto: string
      desde: number
      hasta: number
      plantilla?: PlantillaTexto
      animacion?: AnimacionTexto
      x?: number
      y?: number
      escala?: number
      color?: string
      fondo?: string
    }
  | {
      idempotencyKey?: string
      tipo: 'setKeyframes'
      clipId: string
      keyframes: KeyframeTransform[]
    }
  | {
      idempotencyKey?: string
      tipo: 'render'
      formato?: FormatoVideo
      exportar?: ExportPreset
    }
  | {
      idempotencyKey?: string
      tipo: 'setCover'
      /** Una imagen dentro de la carpeta del proyecto (relativa a ella o absoluta): pasa a ser la portada. */
      archivo: string
    }

export const TIPOS_ACCION = new Set<string>([
  'split',
  'trim',
  'move',
  'delete',
  'duplicate',
  'reorder',
  'detachAudio',
  'setVolume',
  'setFade',
  'setTransition',
  'setSpeed',
  'addText',
  'setKeyframes',
  'render',
  'setCover'
])

export type EstadoTimelineMutable = {
  clipsBase: ClipRecorte[]
  doc: RecortesDoc
}

export type ResultadoAccion = {
  doc: RecortesDoc
  cambiado: boolean
  detalle: string
  render?: { formato?: FormatoVideo; exportar?: ExportPreset }
  /** `setCover`: la imagen que el servidor escala a la portada (no vive en `recortes.json`). */
  portada?: string
}

/** Las imágenes que pueden ser portada: las que FFmpeg abre y `PORTADA.md` usa. */
export const EXT_PORTADA = ['.png', '.jpg', '.jpeg', '.webp']

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN)
const round2 = (v: number) => Math.round(v * 100) / 100

function asegurarClip(
  id: string,
  ajustes: Record<string, AjusteClip>,
  basePorNombre: Map<string, ClipRecorte>
): { clipBase: ClipRecorte; ajuste: AjusteClip } {
  const real = basePorNombre.get(id)
  if (real) {
    return { clipBase: real, ajuste: { ...ajusteBase(), ...(ajustes[id] ?? {}) } }
  }
  const copia = ajustes[id]
  const orig = copia?.fuente ? basePorNombre.get(copia.fuente) : undefined
  if (!orig || !copia) {
    throw new Error(`No existe el clip «${id}».`)
  }
  return { clipBase: orig, ajuste: { ...ajusteBase(), ...copia } }
}

function guardarSnapshot(
  clipsBase: ClipRecorte[],
  ajustes: Record<string, AjusteClip>,
  orden: string[],
  audios: PistaAudio[],
  extras: {
    textos?: OverlayTexto[]
    subtitulos?: SubtituloItem[]
    subEstilo?: EstiloSubtitulo
    formato?: FormatoVideo
    exportar?: ExportPreset
    pistaVideo?: EstadoPista
    pistaAudio?: EstadoPista
    audioPistas?: Record<string, EstadoPistaAudio>
  }
): RecortesDoc {
  const nombres = new Set(clipsBase.map((c) => c.nombre))
  return serializarRecortes(ajustes, nombres, audios, orden, extras)
}

/**
 * Separa el audio enlazado del clip `nombre`, como la interfaz al cortar o arrastrar su audio: una pista por tramo que
 * suena (respeta `quita` y los `cortes`), cada una en su segundo de salida, y el clip queda mudo. Con el clip mudo,
 * `unir.py` calla también la voz de una escena TTS, así que su audio no se dobla: lo reemplaza la pista separada.
 * `pos` es `calcularPosiciones` del proyecto, el mismo que la línea de tiempo del Editor; `idDe(k)` nombra la pista
 * k-ésima. Lo usan `separarAudioEnEdicion` y, por ella, el Editor y la acción `detachAudio`.
 */
export function separarAudioDeClip(
  pos: Pick<ResultadoPosiciones, 'eff' | 'S'>,
  nombre: string,
  src: string,
  ajuste: AjusteClip,
  idDe: (k: number) => string
): { pistas: PistaAudio[]; ajuste: AjusteClip } {
  const pistas: PistaAudio[] = []
  pos.eff.forEach((e, i) => {
    if (e.c.nombre !== nombre) return
    let off = 0
    for (const [inicio, fin] of e.segs) {
      pistas.push({
        id: idDe(pistas.length),
        nombre: `Audio ${nombre}`,
        src,
        inicio,
        fin,
        en: Math.max(0, pos.S[i] + off),
        volumen: ajuste.volumen ?? 1,
        silencio: !!ajuste.silencio,
        fadeIn: ajuste.fadeIn ?? 0,
        fadeOut: ajuste.fadeOut ?? 0,
        origenClip: nombre
      })
      off += fin - inicio
    }
  })
  return { pistas, ajuste: { ...ajuste, audioSeparado: true, silencio: true, volumen: 0 } }
}

/** Vuelve a enlazar el audio de un clip, como «Enlazar audio» de la interfaz: suena otra vez, con su volumen o al 100 %. */
export function enlazarAudioDeClip(ajuste: AjusteClip): AjusteClip {
  return { ...ajuste, audioSeparado: false, silencio: false, volumen: ajuste.volumen > 0.001 ? ajuste.volumen : 1 }
}

/** Lo que cambian separar y enlazar audio: las pistas, los ajustes por clip y el orden de los clips. */
export type EdicionAudio = { ajustes: Record<string, AjusteClip>; audios: PistaAudio[]; orden?: string[] }

/**
 * Separar el audio de `nombre` en una edición entera: el único camino, el del Editor (cortar, arrastrar, «Separar
 * audio») y el de la acción `detachAudio`. Las posiciones salen de `calcularPosiciones` sobre `clips` (los del disco;
 * una copia o freeze suena con el archivo de su `fuente`). Si su audio ya tiene pistas separadas o no suena en la
 * línea, devuelve `audios` y `ajustes` sin tocar (los mismos objetos).
 */
export function separarAudioEnEdicion(
  clips: ClipRecorte[],
  ed: EdicionAudio,
  nombre: string,
  idDe: (k: number) => string
): { audios: PistaAudio[]; ajustes: Record<string, AjusteClip> } {
  const igual = { audios: ed.audios, ajustes: ed.ajustes }
  if (ed.audios.some((a) => a.origenClip === nombre)) return igual
  const clip = clips.find((c) => c.nombre === nombre) ?? clips.find((c) => c.nombre === ed.ajustes[nombre]?.fuente)
  if (!clip) return igual
  const pos = calcularPosiciones(clips, ed.ajustes, ed.orden)
  const sep = separarAudioDeClip(pos, nombre, clip.ruta, ajusteDe(ed.ajustes, nombre), idDe)
  if (!sep.pistas.length) return igual
  return { audios: [...ed.audios, ...sep.pistas], ajustes: { ...ed.ajustes, [nombre]: sep.ajuste } }
}

/** Volver a enlazar el audio de `nombre` en una edición entera: quita todas sus pistas separadas y el clip suena. */
export function enlazarAudioEnEdicion(
  ed: EdicionAudio,
  nombre: string
): { audios: PistaAudio[]; ajustes: Record<string, AjusteClip> } {
  return {
    audios: ed.audios.filter((a) => a.origenClip !== nombre),
    ajustes: { ...ed.ajustes, [nombre]: enlazarAudioDeClip(ajusteDe(ed.ajustes, nombre)) }
  }
}

/** Aplica una acción validada e idempotente sobre el documento `RecortesDoc`. */
export function aplicarAccionTimeline(estado: EstadoTimelineMutable, accion: AccionTimeline): ResultadoAccion {
  if (!accion || typeof accion !== 'object' || !TIPOS_ACCION.has((accion as any).tipo)) {
    throw new Error(`Acción desconocida: ${String((accion as any)?.tipo ?? '')}`)
  }

  const basePorNombre = new Map(estado.clipsBase.map((c) => [c.nombre, c]))
  const nombresBase = new Set(estado.clipsBase.map((c) => c.nombre))
  const duraciones = Object.fromEntries(estado.clipsBase.map((c) => [c.nombre, c.duracion]))

  const ajustes = normalizarRecortes(estado.doc, nombresBase, duraciones)
  const activosIniciales = clipsActivos(estado.clipsBase, ajustes, estado.doc.orden)
  let orden = normalizarOrden(
    estado.doc.orden?.length ? estado.doc.orden : activosIniciales.map((c) => c.nombre),
    new Set(activosIniciales.map((c) => c.nombre))
  )
  let audios = normalizarAudios(estado.doc)
  let textos = [...(estado.doc.textos ?? [])]
  let formato = estado.doc.formato
  let exportar = estado.doc.exportar

  const emitir = (cambiado: boolean, detalle: string, render?: ResultadoAccion['render']): ResultadoAccion => ({
    doc: guardarSnapshot(estado.clipsBase, ajustes, orden, audios, {
      textos,
      subtitulos: estado.doc.subtitulos,
      subEstilo: estado.doc.subEstilo,
      formato,
      exportar,
      pistaVideo: estado.doc.pistaVideo,
      pistaAudio: estado.doc.pistaAudio,
      audioPistas: estado.doc.audioPistas
    }),
    cambiado,
    detalle,
    ...(render ? { render } : {})
  })

  switch (accion.tipo) {
    case 'split': {
      const { clipBase, ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const tVal = num(accion.t)
      if (!Number.isFinite(tVal) || tVal <= 0.05) throw new Error('`t` inválido para split.')
      const desde = ajuste.desde || 0
      const hasta = ajuste.hasta > 0 ? ajuste.hasta : (clipBase.finAuto ?? clipBase.duracion)
      const tFuente = round2(accion.enSalida ? desde + tVal * (ajuste.velocidad ?? 1) : tVal)
      if (tFuente <= desde + 0.1 || tFuente >= Math.min(clipBase.duracion, hasta) - 0.1) {
        throw new Error(
          `El punto de corte ${tFuente} s queda fuera del rango útil (${desde.toFixed(2)}..${hasta.toFixed(2)} s).`
        )
      }
      const tr =
        typeof accion.transicion === 'string' && TRANSICIONES.has(accion.transicion) ? accion.transicion : undefined
      const td = num(accion.transicionDur)
      const trDur = Number.isFinite(td) ? Math.min(2, Math.max(0.15, round2(td))) : undefined
      const previo = ajuste.cortes.find((c) => Math.abs(c.t - tFuente) < 0.05)
      if (previo) {
        if ((tr === undefined || previo.transicion === tr) && (trDur === undefined || previo.transicionDur === trDur)) {
          return emitir(false, `Corte ya presente en ${accion.clipId} @ ${previo.t}s`)
        }
        previo.transicion = tr
        previo.transicionDur = trDur
      } else {
        ajuste.cortes = [
          ...ajuste.cortes,
          { t: tFuente, ...(tr ? { transicion: tr } : {}), ...(trDur ? { transicionDur: trDur } : {}) }
        ].sort((a, b) => a.t - b.t)
      }
      ajustes[accion.clipId] = ajuste
      return emitir(true, `Corte en ${accion.clipId} @ ${tFuente}s`)
    }

    case 'trim': {
      const { clipBase, ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      let cambio = false
      if (accion.desde !== undefined) {
        const d = round2(Math.max(0, Math.min(clipBase.duracion - 0.2, num(accion.desde))))
        if (!Number.isFinite(d)) throw new Error('`desde` inválido.')
        if (Math.abs((ajuste.desde ?? 0) - d) >= 0.01) {
          ajuste.desde = d
          cambio = true
        }
      }
      if (accion.hasta !== undefined) {
        const h = round2(Math.max(0, Math.min(clipBase.duracion, num(accion.hasta))))
        if (!Number.isFinite(h)) throw new Error('`hasta` inválido.')
        if (Math.abs((ajuste.hasta ?? 0) - h) >= 0.01) {
          ajuste.hasta = h
          cambio = true
        }
      }
      if (Array.isArray(accion.quitar) && accion.quitar.length === 2) {
        const a = round2(Math.max(0, num(accion.quitar[0])))
        const b = round2(Math.min(clipBase.duracion, num(accion.quitar[1])))
        if (!Number.isFinite(a) || !Number.isFinite(b) || b - a < 0.1) throw new Error('Rango `quitar` inválido.')
        const ya = ajuste.quita.some(([qa, qb]) => Math.abs(qa - a) < 0.05 && Math.abs(qb - b) < 0.05)
        if (!ya) {
          ajuste.quita = [...ajuste.quita, [a, b] as Quita].sort((x, y) => x[0] - y[0])
          cambio = true
        }
      }
      if (cambio) ajustes[accion.clipId] = ajuste
      return emitir(cambio, `Recorte en ${accion.clipId}`)
    }

    case 'move': {
      if (accion.audioId) {
        const idx = audios.findIndex((a) => a.id === accion.audioId)
        if (idx < 0) throw new Error(`No existe pista de audio «${accion.audioId}».`)
        const prev = audios[idx]
        const next: PistaAudio = {
          ...prev,
          ...(accion.en !== undefined ? { en: Math.max(0, round2(num(accion.en))) } : {}),
          ...(accion.inicio !== undefined ? { inicio: Math.max(0, round2(num(accion.inicio))) } : {}),
          ...(accion.fin !== undefined ? { fin: Math.max(0, round2(num(accion.fin))) } : {})
        }
        const limpio = limpiarAudio(next)
        if (!limpio) throw new Error('Posición de audio inválida.')
        const igual = limpio.en === prev.en && limpio.inicio === prev.inicio && limpio.fin === prev.fin
        audios[idx] = limpio
        return emitir(!igual, `Movido audio ${accion.audioId} a ${limpio.en}s`)
      }
      if (accion.textoId) {
        const idx = textos.findIndex((t) => t.id === accion.textoId)
        if (idx < 0) throw new Error(`No existe overlay de texto «${accion.textoId}».`)
        const prev = textos[idx]
        const desde = accion.desde !== undefined ? Math.max(0, round2(num(accion.desde))) : prev.desde
        const hasta =
          accion.hasta !== undefined
            ? Math.max(desde + 0.1, round2(num(accion.hasta)))
            : Math.max(desde + 0.1, prev.hasta)
        const igual = desde === prev.desde && hasta === prev.hasta
        textos[idx] = { ...prev, desde, hasta }
        return emitir(!igual, `Movido texto ${accion.textoId} (${desde}..${hasta}s)`)
      }
      if (accion.clipId) {
        const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
        let cambio = false
        if (accion.indice !== undefined && Number.isInteger(accion.indice)) {
          const curIdx = orden.indexOf(accion.clipId)
          if (curIdx >= 0) {
            const target = Math.max(0, Math.min(orden.length - 1, accion.indice))
            if (target !== curIdx) {
              orden = [...orden]
              const [el] = orden.splice(curIdx, 1)
              orden.splice(target, 0, el)
              cambio = true
            }
          }
        }
        if (accion.audioOffset !== undefined) {
          const rawOff = num(accion.audioOffset)
          const off = Number.isFinite(rawOff) ? Math.min(600, Math.max(-600, round2(rawOff))) : 0
          if (Math.abs((ajuste.audioOffset ?? 0) - off) >= 0.01) {
            ajuste.audioOffset = off === 0 ? undefined : off
            ajustes[accion.clipId] = ajuste
            cambio = true
          }
        }
        return emitir(cambio, `Movido clip ${accion.clipId}`)
      }
      throw new Error('`move` requiere `clipId`, `audioId` o `textoId`.')
    }

    case 'delete': {
      if (accion.audioId) {
        const antes = audios.length
        audios = audios.filter((a) => a.id !== accion.audioId)
        return emitir(audios.length !== antes, `Eliminado audio ${accion.audioId}`)
      }
      if (accion.textoId) {
        const antes = textos.length
        textos = textos.filter((t) => t.id !== accion.textoId)
        return emitir(textos.length !== antes, `Eliminado texto ${accion.textoId}`)
      }
      if (accion.clipId) {
        const { clipBase, ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
        if (accion.corteEn !== undefined) {
          const ct = num(accion.corteEn)
          const antes = ajuste.cortes.length
          ajuste.cortes = ajuste.cortes.filter((c) => Math.abs(c.t - ct) >= 0.05)
          if (ajuste.cortes.length !== antes) {
            ajustes[accion.clipId] = ajuste
            return emitir(true, `Eliminado corte en ${accion.clipId}`)
          }
          return emitir(false, `Sin corte en ${ct}s`)
        }
        if (!nombresBase.has(accion.clipId)) {
          delete ajustes[accion.clipId]
          orden = orden.filter((n) => n !== accion.clipId)
          return emitir(true, `Eliminada copia ${accion.clipId}`)
        }
        // Para clip base: quitarlo de `orden` explícitamente si está en >1 clips o vaciar tramo si ripple=false.
        if (orden.length <= 1) throw new Error('No se puede eliminar el único clip del proyecto.')
        if (!orden.includes(accion.clipId)) return emitir(false, `Clip ${accion.clipId} ya eliminado del orden`)
        orden = orden.filter((n) => n !== accion.clipId)
        // Marca rango mínimo si hiciera falta o confía en orden: unir/posiciones omiten si quita cubre todo!
        ajuste.quita = [[0, clipBase.duracion]]
        ajustes[accion.clipId] = ajuste
        return emitir(true, `Eliminado clip ${accion.clipId}${accion.ripple === false ? '' : ' (ripple)'}`)
      }
      throw new Error('`delete` requiere `clipId`, `audioId` o `textoId`.')
    }

    case 'duplicate': {
      const { clipBase, ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const fuente = nombresBase.has(accion.clipId) ? accion.clipId : (ajuste.fuente ?? accion.clipId)
      const pref = accion.congelarEn !== undefined ? 'fz' : 'dup'
      const nuevoId =
        accion.nuevoId?.trim() ||
        (() => {
          let i = 1
          while (ajustes[`${fuente}~${pref}${i}`] || nombresBase.has(`${fuente}~${pref}${i}`)) i++
          return `${fuente}~${pref}${i}`
        })()
      if (ajustes[nuevoId]) {
        return emitir(false, `Copia ${nuevoId} ya existe`)
      }
      const copia = limpiarAjuste(
        {
          ...ajuste,
          fuente,
          ...(accion.congelarEn !== undefined
            ? {
                congelarEn: Math.max(0, Math.min(clipBase.duracion, round2(num(accion.congelarEn)))),
                desde: 0,
                hasta: 2.5,
                quita: [],
                cortes: []
              }
            : {})
        },
        clipBase.duracion
      )
      if (!copia) throw new Error('No se pudo crear la copia.')
      copia.fuente = fuente
      ajustes[nuevoId] = copia
      const posOrig = orden.indexOf(accion.clipId)
      if (posOrig >= 0) orden.splice(posOrig + 1, 0, nuevoId)
      else orden.push(nuevoId)
      return emitir(true, `Duplicado ${accion.clipId} -> ${nuevoId}`)
    }

    case 'reorder': {
      if (!Array.isArray(accion.orden) || !accion.orden.length) throw new Error('`orden` no puede estar vacío.')
      const permitidos = new Set([...nombresBase, ...Object.keys(ajustes)])
      const nuevo = normalizarOrden(accion.orden, permitidos)
      for (const n of orden) {
        if (!nuevo.includes(n) && permitidos.has(n)) nuevo.push(n)
      }
      const igual = nuevo.length === orden.length && nuevo.every((v, i) => v === orden[i])
      orden = nuevo
      return emitir(!igual, `Orden actualizado (${orden.length} clips)`)
    }

    case 'detachAudio': {
      const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const aid = accion.audioId || `sep-${accion.clipId}`
      const propias = (a: PistaAudio) => a.origenClip === accion.clipId || a.id === aid || a.id.startsWith(`${aid}-`)
      if (accion.separar !== false) {
        if (audios.some(propias)) return emitir(false, `El audio de ${accion.clipId} ya está separado`)
        const sep = separarAudioEnEdicion(estado.clipsBase, { ajustes, audios, orden }, accion.clipId, (k) =>
          k ? `${aid}-${k + 1}` : aid
        )
        if (sep.audios === audios) return emitir(false, `${accion.clipId} no suena en la línea de tiempo`)
        const tramos = sep.audios.length - audios.length
        audios = sep.audios
        ajustes[accion.clipId] = sep.ajustes[accion.clipId]
        return emitir(true, `Audio separado en ${accion.clipId} (${tramos} tramos)`)
      }
      const antes = audios.length
      const en = enlazarAudioEnEdicion({ ajustes, audios, orden }, accion.clipId)
      // Además de las de su `origenClip`, las que nombra `audioId`.
      audios = en.audios.filter((a) => !propias(a))
      const enlazado = en.ajustes[accion.clipId]
      const cambio =
        audios.length !== antes ||
        ajuste.audioSeparado ||
        ajuste.silencio !== enlazado.silencio ||
        ajuste.volumen !== enlazado.volumen
      ajustes[accion.clipId] = enlazado
      return emitir(cambio, `Audio enlazado en ${accion.clipId}`)
    }

    case 'setVolume': {
      if (accion.audioId) {
        const idx = audios.findIndex((a) => a.id === accion.audioId)
        if (idx < 0) throw new Error(`No existe pista de audio «${accion.audioId}».`)
        const prev = audios[idx]
        const next: PistaAudio = {
          ...prev,
          ...(accion.volumen !== undefined ? { volumen: Math.min(2, Math.max(0, round2(num(accion.volumen)))) } : {}),
          ...(accion.silencio !== undefined ? { silencio: !!accion.silencio } : {}),
          ...(accion.ducking !== undefined ? { ducking: Math.min(0.95, Math.max(0, round2(num(accion.ducking)))) } : {})
        }
        const limpio = limpiarAudio(next)
        if (!limpio) throw new Error('Volumen inválido.')
        const igual =
          limpio.volumen === prev.volumen && limpio.silencio === prev.silencio && limpio.ducking === prev.ducking
        audios[idx] = limpio
        return emitir(!igual, `Volumen de ${accion.audioId}: ${Math.round(limpio.volumen * 100)}%`)
      }
      if (accion.clipId) {
        const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
        const v = accion.volumen !== undefined ? Math.min(2, Math.max(0, round2(num(accion.volumen)))) : ajuste.volumen
        const s = accion.silencio !== undefined ? !!accion.silencio : v <= 0.001
        const igual = Math.abs(v - ajuste.volumen) < 0.005 && s === ajuste.silencio
        ajuste.volumen = v
        ajuste.silencio = s
        ajustes[accion.clipId] = ajuste
        return emitir(!igual, `Volumen de ${accion.clipId}: ${s ? 'silencio' : `${Math.round(v * 100)}%`}`)
      }
      throw new Error('`setVolume` requiere `clipId` o `audioId`.')
    }

    case 'setFade': {
      if (accion.audioId) {
        const idx = audios.findIndex((a) => a.id === accion.audioId)
        if (idx < 0) throw new Error(`No existe pista de audio «${accion.audioId}».`)
        const prev = audios[idx]
        const next: PistaAudio = {
          ...prev,
          ...(accion.fadeIn !== undefined ? { fadeIn: Math.min(10, Math.max(0, round2(num(accion.fadeIn)))) } : {}),
          ...(accion.fadeOut !== undefined ? { fadeOut: Math.min(10, Math.max(0, round2(num(accion.fadeOut)))) } : {})
        }
        const igual = next.fadeIn === prev.fadeIn && next.fadeOut === prev.fadeOut
        audios[idx] = next
        return emitir(!igual, `Fades en ${accion.audioId}: in=${next.fadeIn}s out=${next.fadeOut}s`)
      }
      if (accion.clipId) {
        const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
        const fi = accion.fadeIn !== undefined ? Math.min(10, Math.max(0, round2(num(accion.fadeIn)))) : ajuste.fadeIn
        const fo =
          accion.fadeOut !== undefined ? Math.min(10, Math.max(0, round2(num(accion.fadeOut)))) : ajuste.fadeOut
        const igual = fi === ajuste.fadeIn && fo === ajuste.fadeOut
        ajuste.fadeIn = fi
        ajuste.fadeOut = fo
        ajustes[accion.clipId] = ajuste
        return emitir(!igual, `Fades en ${accion.clipId}: in=${fi}s out=${fo}s`)
      }
      throw new Error('`setFade` requiere `clipId` o `audioId`.')
    }

    case 'setTransition': {
      const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const tr = accion.transicion === '' ? '' : TRANSICIONES.has(accion.transicion) ? accion.transicion : null
      if (tr === null) throw new Error(`Transición no válida: «${accion.transicion}».`)
      const tdRaw = accion.transicionDur !== undefined ? num(accion.transicionDur) : undefined
      const td = tdRaw !== undefined && Number.isFinite(tdRaw) ? Math.min(2, Math.max(0.15, round2(tdRaw))) : undefined
      if (accion.corteEn !== undefined) {
        const ct = num(accion.corteEn)
        const c = ajuste.cortes.find((x) => Math.abs(x.t - ct) < 0.05)
        if (!c) throw new Error(`No hay corte en ${ct}s dentro de ${accion.clipId}.`)
        const igual = (c.transicion ?? '') === tr && (td === undefined || c.transicionDur === td)
        if (tr) c.transicion = tr
        else delete c.transicion
        if (td !== undefined) c.transicionDur = td
        ajustes[accion.clipId] = ajuste
        return emitir(!igual, `Transición en corte ${accion.clipId}@${c.t}s: ${tr || 'corte'}`)
      }
      const igual = ajuste.transicion === tr && (td === undefined || ajuste.transicionDur === td)
      ajuste.transicion = tr
      if (td !== undefined) ajuste.transicionDur = td
      ajustes[accion.clipId] = ajuste
      return emitir(!igual, `Transición en ${accion.clipId}: ${tr || 'corte'}`)
    }

    case 'setSpeed': {
      const { ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      let cambio = false
      if (accion.velocidad !== undefined) {
        const v = Math.min(4, Math.max(0.25, round2(num(accion.velocidad))))
        if (!Number.isFinite(v)) throw new Error('`velocidad` inválida (0.25..4).')
        if (Math.abs((ajuste.velocidad ?? 1) - v) >= 0.01) {
          ajuste.velocidad = v === 1 ? undefined : v
          cambio = true
        }
      }
      if (accion.reversa !== undefined && !!ajuste.reversa !== !!accion.reversa) {
        ajuste.reversa = !!accion.reversa || undefined
        cambio = true
      }
      ajustes[accion.clipId] = ajuste
      return emitir(
        cambio,
        `Velocidad en ${accion.clipId}: ${ajuste.velocidad ?? 1}x${ajuste.reversa ? ' (reversa)' : ''}`
      )
    }

    case 'addText': {
      const id = accion.id?.trim() || `txt-${textos.length + 1}`
      const cand = normalizarTextos([
        {
          id,
          texto: accion.texto,
          desde: accion.desde,
          hasta: accion.hasta,
          plantilla: accion.plantilla,
          animacion: accion.animacion,
          x: accion.x,
          y: accion.y,
          escala: accion.escala,
          color: accion.color,
          fondo: accion.fondo
        }
      ])[0]
      if (!cand) throw new Error('Overlay de texto inválido.')
      const idx = textos.findIndex((t) => t.id === cand.id)
      if (idx >= 0) {
        const igual = JSON.stringify(textos[idx]) === JSON.stringify(cand)
        textos[idx] = cand
        return emitir(!igual, `Texto actualizado ${cand.id}`)
      }
      textos.push(cand)
      return emitir(true, `Texto añadido ${cand.id}`)
    }

    case 'setKeyframes': {
      const { clipBase, ajuste } = asegurarClip(accion.clipId, ajustes, basePorNombre)
      const temp = limpiarAjuste({ ...ajuste, keyframes: accion.keyframes }, clipBase.duracion)
      const nextKfs = temp?.keyframes ?? []
      const igual = JSON.stringify(ajuste.keyframes ?? []) === JSON.stringify(nextKfs)
      ajuste.keyframes = nextKfs.length ? nextKfs : undefined
      ajustes[accion.clipId] = ajuste
      return emitir(!igual, `Keyframes en ${accion.clipId} (${nextKfs.length})`)
    }

    case 'render': {
      const fmt = accion.formato !== undefined ? normalizarFormato(accion.formato) : undefined
      const exp = accion.exportar !== undefined ? normalizarExport(accion.exportar) : undefined
      let cambio = false
      if (fmt && fmt !== formato) {
        formato = fmt
        cambio = true
      }
      if (exp && JSON.stringify(exp) !== JSON.stringify(exportar)) {
        exportar = exp
        cambio = true
      }
      return emitir(cambio, `Render solicitado (${formato ?? 'actual'})`, { formato, exportar })
    }

    case 'setCover': {
      const archivo = typeof accion.archivo === 'string' ? accion.archivo.trim() : ''
      const ext = archivo.slice(archivo.lastIndexOf('.')).toLowerCase()
      if (!archivo || /^[a-z][a-z0-9+.-]*:\/\//i.test(archivo) || !EXT_PORTADA.includes(ext))
        throw new Error('`setCover` requiere `archivo`: una imagen del proyecto (.png, .jpg o .webp).')
      // La portada es un archivo aparte: el documento queda tal cual.
      return { doc: estado.doc, cambiado: false, detalle: `Portada desde ${archivo}`, portada: archivo }
    }
  }
}
