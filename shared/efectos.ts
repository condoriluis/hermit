/**
 * Los efectos encima del video (Spec 15.K1): una viñeta, las barras de cine, las estelas o el barrido de luz, durante un
 * tramo de la línea de tiempo. Van delante de las imágenes encima y detrás de los textos y los subtítulos, y no son de
 * ningún clip: se quedan en su segundo, como un texto. La «Viñeta» de los filtros de color de un clip es otra cosa.
 *
 * Lo que dibuja cada uno en un momento está en `fx/src/mascaras.mjs`, la única definición: la usan el export, la vista
 * previa y las piezas del kit de los estilos. Aquí está lo que se guarda en `recortes.json`.
 */
import {
  colorDeEfecto,
  mascaraDeEfecto,
  PARAMS_EFECTO,
  type ParamsEfecto,
  paramsDeEfecto,
  paramsPropios,
  ritmoDeEfecto,
  type TipoEfecto,
  valeParam
} from '../skills/video-base/fx/src/mascaras.mjs'
import { clamp } from './formato.ts'
import { es } from './textos/editor/es.ts'
import { textos } from './textos/index.ts'

export {
  colorDeEfecto,
  mascaraDeEfecto,
  PARAMS_EFECTO,
  type ParamsEfecto,
  paramsDeEfecto,
  ritmoDeEfecto,
  type TipoEfecto,
  valeParam
}

export type EfectoEncima = {
  id: string
  tipo: TipoEfecto
  /** Entre qué segundos de salida se ve. */
  desde: number
  hasta: number
  /** Solo lo que no es su valor por defecto (`PARAMS_EFECTO`). */
  params?: ParamsEfecto
  /** Su fila: la 0 es la de arriba. Una de más abajo va delante; en la misma, el que viene después en la lista. */
  fila?: number
}

/** Los efectos, como los nombra la documentación del agente; los ids son los de `recortes.json`. */
export const TIPOS_EFECTO = Object.keys(PARAMS_EFECTO) as TipoEfecto[]
/** Cómo se llama cada uno en la interfaz, en el idioma de ahora. */
export const NOMBRES_EFECTO: Readonly<Record<TipoEfecto, string>> = {
  get vineta() {
    return textos('editor').efectos.vineta
  },
  get cine() {
    return textos('editor').efectos.cine
  },
  get estelas() {
    return textos('editor').efectos.estelas
  },
  get barrido() {
    return textos('editor').efectos.barrido
  }
}
/** Cómo se lo nombra al agente: siempre igual, en español. */
export const NOMBRES_EFECTO_AGENTE: Readonly<Record<TipoEfecto, string>> = es.efectos
/** Lo que dura cada uno si no se dice, en segundos: los de corte, lo que sus piezas del kit. */
export const DURACION_EFECTO: Record<TipoEfecto, number> = { vineta: 5, cine: 5, estelas: 0.3, barrido: 0.33 }
/** Lo menos que se ve un efecto, en segundos, cuántos caben y la última fila. */
export const MIN_EFECTO = 0.1
export const TOPE_EFECTOS = 40
export const FILA_MAX_EFECTO = 23

const ID_EFECTO = /^[\w-]{1,60}$/
const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const r2 = (n: number) => Math.round(n * 100) / 100

export const esTipoEfecto = (v: unknown): v is TipoEfecto =>
  typeof v === 'string' && (TIPOS_EFECTO as string[]).includes(v)

/**
 * Los efectos de un documento (o de una lista): de un tipo conocido, con un tramo que se ve, sin repetir id y con los
 * ajustes que valen. Lo que vale lo de por defecto no se guarda.
 */
export function normalizarEfectos(crudo: unknown): EfectoEncima[] {
  const doc = crudo as { efectos?: unknown } | undefined | null
  const lista = Array.isArray(crudo) ? crudo : Array.isArray(doc?.efectos) ? doc.efectos : []
  const out: EfectoEncima[] = []
  for (const v of lista) {
    if (!v || typeof v !== 'object' || out.length >= TOPE_EFECTOS) continue
    const o = v as Record<string, unknown>
    if (!esTipoEfecto(o.tipo)) continue
    if (typeof o.id !== 'string' || !ID_EFECTO.test(o.id) || out.some((x) => x.id === o.id)) continue
    const desde = r2(Math.max(0, esNumero(o.desde) ? o.desde : 0))
    const hasta = esNumero(o.hasta) ? o.hasta : desde + DURACION_EFECTO[o.tipo]
    const params = paramsPropios(o.tipo, o.params)
    const fila = esNumero(o.fila) ? clamp(Math.round(o.fila), 0, FILA_MAX_EFECTO) : 0
    out.push({
      id: o.id,
      tipo: o.tipo,
      desde,
      hasta: r2(Math.max(desde + MIN_EFECTO, hasta)),
      ...(Object.keys(params).length ? { params } : {}),
      ...(fila ? { fila } : {})
    })
  }
  return out
}
