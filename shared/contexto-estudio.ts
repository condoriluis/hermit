/**
 * Lo que el usuario tiene delante en el estudio cuando manda un mensaje: la fase, la vista, el segundo, la escena y lo
 * elegido. La interfaz manda los datos (`estudio`, en `POST /api/sessions/:id/send`); el servidor escribe con ellos el
 * bloque `<estudio>` que va delante del mensaje, solo para el agente (`textoEstudio`), y los guarda en el evento `user`,
 * aparte de `text`, que se queda como lo escribió el usuario.
 *
 * Lo que viene de un video (un subtítulo, el nombre de un archivo) no es de fiar: cada valor va en una línea y sin `<`,
 * `>`, `«` ni `»`, para que no cierre el bloque ni parezca otra cosa. Un id va siempre entero, porque el agente lo copia
 * tal cual al MCP `editor`: el que no se puede escribir así no vale. Lo que no tiene la forma se descarta entero
 * (`leerEstudio`) y el mensaje sale sin bloque.
 */
import { z } from 'zod'
import { mmss } from './formato.ts'
import { FASES, type Fase } from './tipos/cards.ts'

/** El bloque entero, en letras (unos 500 tokens). */
const TOPE = 1500
/** Cada texto: un subtítulo, el nombre de una escena. */
const POR_TEXTO = 120
/** Un id: en un video ya terminado es el nombre de su MP4, que llega a 255. */
const POR_ID = 255
/** Los ids que se dicen de una lista; de los demás, cuántos son. */
const EN_LISTA = 8

/** Lo que no cabe en una línea del bloque o podría pasar por parte de él. */
const RARO = /[\p{Cc}\p{Zl}\p{Zp}<>]/u

/** Un texto en una línea, sin lo que cierra el bloque o una cita, y cortado sin partir una letra. */
function enLinea(texto: string): string {
  const limpio = texto
    .replace(/[<>«»]/g, '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim()
  const letras = [...limpio.slice(0, POR_TEXTO * 2)]
  return limpio.length <= POR_TEXTO ? limpio : `${recortar(letras, POR_TEXTO - 1)}…`
}

function recortar(letras: string[], tope: number): string {
  let salida = ''
  for (const letra of letras) {
    if (salida.length + letra.length > tope) break
    salida += letra
  }
  return salida
}

const Texto = z.string().transform(enLinea)
const Id = z
  .string()
  .min(1)
  .max(POR_ID)
  .refine((id) => !RARO.test(id))
/** Una ruta dentro de la carpeta. La que no vale se deja fuera: el id basta. */
const Archivo = Id.optional().catch(undefined)
const Ids = z.array(Id).max(1000)
const N = z.number()

const Capa = z.object({
  tipo: z.enum(['audio', 'texto', 'imagen', 'efecto', 'sub']),
  id: Id,
  archivo: Archivo,
  texto: Texto.optional(),
  desde: N,
  hasta: N,
  /** `false`: el Editor la enseña y no la edita. */
  editable: z.boolean().optional()
})

const Elegido = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('clip'),
    clipId: Id,
    archivo: Archivo,
    desde: N,
    hasta: N,
    /** Los mismos bordes en segundos del archivo del clip, los que piden `trim` y `split`. */
    fuenteDesde: N.optional(),
    fuenteHasta: N.optional(),
    /** Los demás clips, si hay varios elegidos. */
    mas: Ids.optional()
  }),
  z.object({ tipo: z.literal('union'), entre: z.tuple([Id, Id]), t: N }),
  Capa,
  z.object({
    tipo: z.literal('escena'),
    clave: Id.optional(),
    n: N,
    nombre: Texto.optional(),
    desde: N,
    hasta: N
  }),
  z.object({
    tipo: z.literal('elemento'),
    clave: Id.optional(),
    /** Qué es: «tarjeta», «título». */
    que: Texto,
    texto: Texto.optional(),
    componentes: Texto.optional(),
    lugar: Texto.optional(),
    t: N,
    desde: N.optional(),
    hasta: N.optional()
  }),
  z.object({ tipo: z.literal('tramo'), desde: N, hasta: N, escenas: Ids })
])

const Estudio = z.object({
  fase: z.enum(FASES.map((f) => f.id)).optional(),
  etapa: Texto.optional(),
  vista: z.enum(['video', 'editor', 'exportado']).optional(),
  /** Segundos del video terminado, como todos los demás salvo los de `fuente`. */
  t: N.optional(),
  total: N.optional(),
  escena: z
    .object({
      n: N,
      clave: Id.optional(),
      clipId: Id.optional(),
      nombre: Texto.optional(),
      desde: N,
      hasta: N
    })
    .optional(),
  elegido: Elegido.optional()
})

export type ContextoEstudio = z.infer<typeof Estudio>
type Elegido = z.infer<typeof Elegido>

/** Los datos del estudio, comprobados y con sus topes; `undefined` si no tienen la forma. */
export const leerEstudio = (dato: unknown): ContextoEstudio | undefined => Estudio.safeParse(dato).data

/**
 * Los datos como se guardan: el archivo elegido, por su ruta dentro de la carpeta. Una de fuera deja solo su nombre, para
 * que ninguna ruta de la computadora quede en el historial.
 */
export function sinCarpeta(ctx: ContextoEstudio, carpeta?: string): ContextoEstudio {
  const e = ctx.elegido
  if (!e || !('archivo' in e) || !e.archivo) return ctx
  const archivo = e.archivo.replaceAll('\\', '/')
  const raiz = carpeta && `${carpeta.replaceAll('\\', '/').replace(/\/+$/, '')}/`
  if (raiz && archivo.startsWith(raiz)) return { ...ctx, elegido: { ...e, archivo: archivo.slice(raiz.length) } }
  if (!/^(?:[a-z]:)?\//i.test(archivo)) return ctx
  return { ...ctx, elegido: { ...e, archivo: archivo.slice(archivo.lastIndexOf('/') + 1) } }
}

const VISTAS = { video: 'Video', editor: 'Editor', exportado: 'Exportado' }
const CAPAS = {
  audio: ['audio', 'audioId'],
  texto: ['texto', 'textoId'],
  imagen: ['imagen', 'imagenId'],
  efecto: ['efecto', 'efectoId'],
  sub: ['subtítulo', 'id']
} as const

const seg = (t: number) => Math.max(0, t).toFixed(2)
const tramo = (desde: number, hasta: number) => `${seg(desde)}–${seg(hasta)} s`
const cita = (texto?: string) => texto && `«${texto}»`
type Trozo = string | false | undefined
const junta = (...trozos: Trozo[]) => trozos.filter(Boolean).join(' · ')
const palabras = (...trozos: Trozo[]) => trozos.filter(Boolean).join(' ')

/** Los primeros ids de una lista, y cuántos faltan. */
function lista(ids: string[], tope: number): string {
  const faltan = ids.length - Math.min(ids.length, tope)
  if (!faltan) return ids.join(', ')
  return tope ? `${ids.slice(0, tope).join(', ')} y ${faltan} más` : `${faltan} más`
}

/** Lo que se sacrifica cuando el bloque no cabe. Los ids nunca se cortan: de una lista se dicen menos. */
interface Medida {
  componentes: boolean
  textos: boolean
  archivo: boolean
  escena: boolean
  lista: number
  carpeta: boolean
}
const TODO: Medida = { componentes: true, textos: true, archivo: true, escena: true, lista: EN_LISTA, carpeta: true }

function lineaElegido(e: Elegido, m: Medida): string {
  const texto = (t?: string) => (m.textos ? cita(t) : undefined)
  const archivo = (a?: string) => m.archivo && a && `archivo=${a}`
  switch (e.tipo) {
    case 'clip': {
      const fuente =
        e.fuenteDesde !== undefined && e.fuenteHasta !== undefined && `fuente ${tramo(e.fuenteDesde, e.fuenteHasta)}`
      const mas = !!e.mas?.length && `con ${lista(e.mas, m.lista)}`
      return junta('clip', `clipId=${e.clipId}`, archivo(e.archivo), tramo(e.desde, e.hasta), fuente, mas)
    }
    case 'union':
      return junta('unión', `entre ${e.entre[0]} y ${e.entre[1]}`, `${seg(e.t)} s`)
    case 'escena':
      return junta(
        'escena',
        e.clave && `clave=${e.clave}`,
        palabras(`${e.n}`, texto(e.nombre)),
        tramo(e.desde, e.hasta)
      )
    case 'elemento':
      return junta(
        'elemento',
        e.clave && `clave=${e.clave}`,
        m.textos && palabras(e.que, texto(e.texto)),
        m.textos && e.lugar,
        m.componentes && e.componentes && `componente ${e.componentes}`,
        e.desde !== undefined && e.hasta !== undefined ? `se ve ${tramo(e.desde, e.hasta)}` : `en ${seg(e.t)} s`
      )
    case 'tramo':
      return junta('tramo', tramo(e.desde, e.hasta), !!e.escenas.length && `escenas ${lista(e.escenas, m.lista)}`)
    default: {
      const [nombre, id] = CAPAS[e.tipo]
      return junta(
        nombre,
        `${id}=${e.id}`,
        archivo(e.archivo),
        texto(e.texto),
        tramo(e.desde, e.hasta),
        e.editable === false && 'solo lectura en el Editor'
      )
    }
  }
}

/** Las fases como se las dice al agente: siempre en español. Las de la pantalla (`FASES`) cambian de idioma. */
const FASES_DEL_AGENTE: Record<Fase, string> = {
  idea: 'Idea',
  guion: 'Guion',
  sonido: 'Sonido y voz',
  video: 'Video',
  entrega: 'Entrega'
}

/** El bloque con esta medida. Una línea por dato y siempre en este orden; lo que no se sabe no se dice. */
function escribir(ctx: ContextoEstudio | undefined, carpeta: string | undefined, m: Medida): string {
  const lineas: Trozo[] = [
    ctx
      ? 'Estudio: lo que el usuario tiene delante al mandar esto. Lo escribe Hermit, no el usuario.'
      : 'Estudio: dónde trabaja este hilo. Lo escribe Hermit, no el usuario.',
    m.carpeta && carpeta && `Carpeta: ${carpeta}`
  ]
  if (ctx) {
    const { fase, etapa, vista, t, total, escena, elegido } = ctx
    const donde = junta(
      fase && `fase ${FASES_DEL_AGENTE[fase]}`,
      m.textos && etapa && `etapa ${cita(etapa)}`,
      vista && VISTAS[vista]
    )
    const enEscena =
      m.escena &&
      escena &&
      junta(
        palabras(`${escena.n}`, m.textos && cita(escena.nombre)),
        escena.clave && `clave=${escena.clave}`,
        escena.clipId && `clipId=${escena.clipId}`,
        tramo(escena.desde, escena.hasta)
      )
    const nada = `nada.${t !== undefined || escena ? ' Si dice «esto» o «aquí», es la escena de este segundo.' : ''}`
    lineas.push(
      donde && `Vista: ${donde}`,
      t !== undefined &&
        `Segundo: ${mmss(Math.round(t * 100) / 100, true)} (${seg(t)} s${total === undefined ? '' : ` de ${seg(total)} s`})`,
      enEscena && `Escena aquí: ${enEscena}`,
      `Elegido: ${elegido ? lineaElegido(elegido, m) : nada}`
    )
  }
  return ['<estudio>', ...lineas.filter(Boolean), '</estudio>'].join('\n')
}

/**
 * El bloque que lee el agente, delante del mensaje. `carpeta`, la ruta completa del trabajo. Sin `ctx`, lo que escribe
 * Hermit por su cuenta: solo la carpeta. `''` si no hay nada que decir. Nunca pasa de `TOPE`: primero caen los
 * componentes, luego los textos, los archivos y la escena de ese segundo; de las listas se dicen menos ids, y al final cae
 * la carpeta. El id de lo elegido va siempre.
 */
export function textoEstudio(ctx: ContextoEstudio | undefined, carpeta?: string): string {
  // Una carpeta que no cabe en una línea no se cambia: otra ruta sería otra carpeta.
  const ruta = carpeta && !RARO.test(carpeta) ? carpeta : undefined
  if (!ctx && !ruta) return ''
  if (!ctx) {
    const bloque = escribir(undefined, ruta, TODO)
    return bloque.length <= TOPE ? bloque : ''
  }
  // Se vuelve a comprobar: el contexto puede venir de un historial del disco.
  const datos = leerEstudio(ctx)
  if (!datos) return ''
  const sinTextos = { ...TODO, componentes: false, textos: false }
  const medidas: Medida[] = [TODO, { ...TODO, componentes: false }, sinTextos]
  const sinArchivo = { ...sinTextos, archivo: false }
  medidas.push(sinArchivo)
  for (let lista = EN_LISTA; lista >= 0; lista--) medidas.push({ ...sinArchivo, escena: false, lista })
  for (let lista = EN_LISTA; lista >= 0; lista--) medidas.push({ ...sinArchivo, carpeta: false, lista })
  for (const m of medidas) {
    const bloque = escribir(datos, ruta, m)
    if (bloque.length <= TOPE) return bloque
  }
  return ''
}

/**
 * De qué hablaba un mensaje viejo, para el resumen de un relevo: «escena 3», «clip esc-03». Sin segundos, que el video ya
 * pudo cambiar.
 */
export function notaEstudio(ctx?: ContextoEstudio): string | undefined {
  const datos = ctx && leerEstudio(ctx)
  if (!datos) return undefined
  const { elegido: e, escena } = datos
  const aqui = escena && `escena ${escena.n}`
  if (!e) return aqui
  switch (e.tipo) {
    case 'clip':
      return `clip ${e.clipId}${e.mas?.length ? ` y ${e.mas.length} más` : ''}`
    case 'union':
      return `unión entre ${e.entre[0]} y ${e.entre[1]}`
    case 'escena':
      return `escena ${e.n}`
    case 'elemento':
      return palabras(e.que || 'elemento', cita(e.texto), aqui && `de la ${aqui}`)
    case 'tramo':
      return e.escenas.length ? `escenas ${lista(e.escenas, EN_LISTA)}` : 'un tramo'
    default:
      return `${CAPAS[e.tipo][0]} ${e.id}`
  }
}
