/**
 * La biblioteca de Imágenes (`MisImagenes.tsx`, incrustada en `EstudioImagenes.tsx`): las del estudio y las de los
 * chats en una sola lista, de la más nueva a la más vieja, con su barra de búsqueda, origen, forma y orden. Aquí está lo
 * que no dibuja nada: cómo se unen las dos fuentes mientras las del estudio llegan por páginas, qué deja ver cada
 * filtro, cuándo hace falta otra página, el total de la cabecera, la vecina del visor y del editor, las teclas del
 * editor y las flechas de la rejilla. También lo de borrar con «Deshacer» (las que se ocultan, el aviso que espera y a
 * dónde va el foco) y el nombre nuevo.
 */
import type { Dicho } from '../../shared/errores'
import { idioma } from '../../shared/idioma'
import { nombreDeArchivo } from './archivos'
import { type FiltroForma, FORMA_INICIAL, textoImagenes } from './estudio-imagenes-cabecera'
import { recordado, recordar } from './recordado'
import type { VideoParaImagen } from '../../shared/recortes'
import type { Forma } from './estudio-imagenes-tamano'
import { textos } from './textos/index.ts'

export type Origen = 'estudio' | 'chat'
export type FiltroOrigen = 'todas' | Origen
export type Orden = 'nuevas' | 'antiguas'
export interface Filtros {
  origen: FiltroOrigen
  forma: FiltroForma
  orden: Orden
}
export const FILTROS_INICIALES: Filtros = { origen: 'todas', forma: FORMA_INICIAL, orden: 'nuevas' }
export const CLAVE_FILTROS = 'imagenes:filtros'

/** Lo que la biblioteca necesita saber de una imagen, venga de donde venga. */
export interface Elemento {
  /** El id del estudio, o `chat:<ruta>` para una de los chats: es lo que va en `#/imagenes/ver/<clave>`. */
  clave: string
  origen: Origen
  /** Cuándo se creó, en ms. */
  fecha: number
  /** El prompt (estudio) o el título (chats). */
  titulo: string
  prompt?: string
  /** Sin medir todavía (una de los chats sin tamaño), `undefined`: se ve con cualquier forma. */
  forma?: Forma
}

export const claveChat = (ruta: string) => `chat:${ruta}`

/** De la más nueva a la más vieja; a igual fecha, siempre en el mismo orden. */
const masNueva = (a: Elemento, b: Elemento) => b.fecha - a.fecha || (a.clave < b.clave ? 1 : a.clave > b.clave ? -1 : 0)

/**
 * Las del estudio (por páginas, de la más nueva a la más vieja) y las de los chats (todas de una vez) en una lista. Si
 * aún faltan páginas del estudio, una de los chats más vieja que la última que llegó se guarda para luego: podría ir
 * detrás de una del estudio que todavía no está, y la lista no puede cambiar de orden por arriba al llegar más.
 */
export function unir<T extends Elemento>(estudio: T[], chats: T[], estudioCompleto: boolean): T[] {
  const ultima = estudio.length ? Math.min(...estudio.map((e) => e.fecha)) : Number.POSITIVE_INFINITY
  const listas = estudioCompleto ? chats : chats.filter((c) => c.fecha >= ultima)
  return [...estudio, ...listas].sort(masNueva)
}

/** Para buscar: sin mayúsculas, sin tildes y sin espacios de más. */
export const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Si algo deja fuera imágenes: la búsqueda, el origen o la forma. El orden no quita ninguna. */
export const filtrando = (f: Filtros, busqueda: string) =>
  f.origen !== 'todas' || f.forma !== 'todas' || !!normalizar(busqueda)

/**
 * Si hacen falta todas las páginas del estudio: para ordenar de la más vieja a la más nueva, o para que una búsqueda o
 * un filtro cuenten bien («12 de 79»). Son solo datos (las miniaturas se piden al verse), así que se traen enteras.
 */
export const hayQueCargarTodo = (f: Filtros, busqueda: string) => f.orden === 'antiguas' || filtrando(f, busqueda)

/** Las que se ven con estos filtros y esta búsqueda, en el orden elegido. `lista` viene de `unir`. */
export function filtrar<T extends Elemento>(lista: T[], f: Filtros, busqueda: string): T[] {
  const palabras = normalizar(busqueda).split(' ').filter(Boolean)
  const quedan = lista.filter((e) => {
    if (f.origen !== 'todas' && e.origen !== f.origen) return false
    if (f.forma !== 'todas' && e.forma && e.forma !== f.forma) return false
    if (!palabras.length) return true
    const texto = normalizar(`${e.titulo} ${e.prompt ?? ''}`)
    return palabras.every((p) => texto.includes(p))
  })
  return f.orden === 'antiguas' ? quedan.reverse() : quedan
}

/**
 * Si hay que pedir otra página del estudio: faltan páginas y, o hacen falta todas (`hayQueCargarTodo`), o lo que se ve
 * (`largo`) no llega a lo que «Mostrar más» quiere enseñar (`limite`).
 */
export const pedirOtraPagina = (p: { completo: boolean; largo: number; limite: number; todo: boolean }) =>
  !p.completo && (p.todo || p.largo < p.limite)

/** El total de la cabecera: «79 imágenes», o «12 de 79 imágenes» con un filtro o una búsqueda. */
export const textoCuenta = (total: number, coinciden?: number) =>
  coinciden === undefined ? textoImagenes(total) : textos('imagenes').imagenesDe(coinciden, total)

/**
 * La vecina en el visor y en el editor (`paso` 1 o -1) sobre la lista filtrada y ordenada: su índice; `'cargar'` si
 * hacia adelante se acabó lo que llegó y faltan páginas; `null` en las puntas (no se da la vuelta). `sirve` salta las
 * que no se pueden abrir ahí: el editor solo abre las del estudio.
 */
export function vecino(
  indice: number,
  paso: number,
  largo: number,
  completo: boolean,
  sirve: (j: number) => boolean = () => true
): number | 'cargar' | null {
  if (indice < 0 || indice >= largo) return null
  for (let j = indice + paso; j >= 0 && j < largo; j += paso) if (sirve(j)) return j
  return paso > 0 && !completo ? 'cargar' : null
}

/** Lo que hace una tecla en el editor de una imagen (`EditorImagen.tsx`). */
export type TeclaEditor = 'cerrar' | 'salir' | 'anterior' | 'siguiente' | null

/**
 * Esc y las flechas en el editor. Un menú o un diálogo abierto (`capaAbierta`) los atiende primero. Escribiendo, Esc
 * solo deja el campo, sin perder lo escrito, y las flechas son del texto. Con una edición en marcha o algo sin mandar
 * (`ocupado`), las flechas no cambian de imagen. Con Ctrl, Alt o Cmd son atajos de otros.
 */
export function teclaEditor(t: {
  tecla: string
  modificador: boolean
  escribiendo: boolean
  capaAbierta: boolean
  ocupado: boolean
}): TeclaEditor {
  if (t.modificador || t.capaAbierta) return null
  if (t.tecla === 'Escape') return t.escribiendo ? 'salir' : 'cerrar'
  if (t.escribiendo || t.ocupado) return null
  return t.tecla === 'ArrowLeft' ? 'anterior' : t.tecla === 'ArrowRight' ? 'siguiente' : null
}

/**
 * La celda a la que va el foco con una tecla en una rejilla de `columnas` columnas y `largo` celdas; `null` si la tecla
 * no mueve. Sin vuelta en los bordes; bajo una celda sin nada debajo pero con otra fila, a la última.
 */
export function moverEnRejilla(indice: number, tecla: string, columnas: number, largo: number): number | null {
  if (largo <= 0) return null
  const cols = Math.max(1, columnas)
  const i = Math.min(Math.max(indice, 0), largo - 1)
  switch (tecla) {
    case 'ArrowRight':
      return Math.min(i + 1, largo - 1)
    case 'ArrowLeft':
      return Math.max(i - 1, 0)
    case 'ArrowDown':
      if (i + cols < largo) return i + cols
      return Math.floor((largo - 1) / cols) > Math.floor(i / cols) ? largo - 1 : i
    case 'ArrowUp':
      return i - cols >= 0 ? i - cols : i
    case 'Home':
      return 0
    case 'End':
      return largo - 1
    default:
      return null
  }
}

/** Cuánto dura el aviso de «Deshacer» si nadie lo toca (el servidor las aparta hasta 60 s: hay margen). */
export const SEGUNDOS_DESHACER = 8
/** El nombre más largo; el mismo tope que el servidor (`NOMBRE_MAXIMO` en `server/papelera-imagenes.ts`). */
export const NOMBRE_MAXIMO = 120

/** Lo que el servidor apartó de un borrado: un token por imagen, de su fuente. */
export interface TokenBorrado {
  origen: Origen
  token: string
}
/** Un borrado que aún se puede deshacer: lo que su aviso devuelve con «Deshacer». */
export interface Borrado {
  id: number
  claves: string[]
  tokens: TokenBorrado[]
}

/** El texto del aviso: «Imagen borrada» o «N imágenes borradas». */
export const textoBorradas = (n: number) => textos('imagenes').borradas(n)

/** Las pausas de Google Flow: la del estudio y la de su fila. Su primer dato es hasta cuándo, en milisegundos. */
const PAUSAS = ['imagenes.pausa', 'flow.frenada']

/**
 * Si un pedido falló porque Google frenó la cuenta, el aviso corto con su hora; si no, `null`. Los pedidos de antes no
 * traen `clave`: se reconocen por su frase, y la hora se toma de ella.
 */
export function avisoDeImagen({ error = '', clave, datos }: Dicho & { error?: string }): string | null {
  const t = textos('imagenes')
  const hasta = datos?.[0]
  if (clave && PAUSAS.includes(clave)) return typeof hasta === 'number' ? t.pausadaHasta(t.hora(hasta)) : t.pausada
  if (!/actividad inusual|unusual activity|limitó temporalmente/i.test(error)) return null
  const hora = /(?:después de las|desde las)\s+(\d{1,2}:\d{2}(?:\s*[ap]\.\s*m\.)?)/i.exec(error)?.[1]
  return hora ? t.pausadaHasta(hora) : t.pausada
}

/** La lista sin las borradas (o en camino de borrarse). Sin ninguna, la misma lista. */
export const sinOcultas = <T extends { clave: string }>(lista: T[], ocultas: ReadonlySet<string>): T[] =>
  ocultas.size ? lista.filter((e) => !ocultas.has(e.clave)) : lista

/** Las ocultas sin las que vuelven al deshacer: vuelven a la lista en su sitio, por su fecha. */
export function alDeshacer(ocultas: ReadonlySet<string>, claves: string[]): Set<string> {
  const quedan = new Set(ocultas)
  for (const c of claves) quedan.delete(c)
  return quedan
}

/** Las ocultas que alguna fuente aún trae: las que ya no llegan se olvidan. Sin cambios, el mismo conjunto. */
export function podarOcultas(ocultas: ReadonlySet<string>, presentes: Iterable<string>): ReadonlySet<string> {
  const hay = new Set(presentes)
  const quedan = [...ocultas].filter((c) => hay.has(c))
  return quedan.length === ocultas.size ? ocultas : new Set(quedan)
}

/**
 * Un solo aviso a la vez: un borrado nuevo toma su lugar y el que esperaba se suelta (va a la papelera). Así «Deshacer»
 * y Ctrl+Z siempre deshacen el último.
 */
export const alBorrar = (aviso: Borrado | null, nuevo: Borrado) => ({ aviso: nuevo, soltar: aviso })

/**
 * A qué tarjeta va el foco tras borrar: la primera que no se borró desde el lugar de la primera borrada; si no queda
 * ninguna detrás, la última de antes. `antes`, las claves que se veían, en orden.
 */
export function focoTrasBorrar(antes: string[], borradas: ReadonlySet<string>): string | undefined {
  const i = antes.findIndex((c) => borradas.has(c))
  if (i < 0) return undefined
  return antes.slice(i).find((c) => !borradas.has(c)) ?? antes.slice(0, i).findLast((c) => !borradas.has(c))
}

/** El nombre que se guarda al renombrar: sin espacios de más y hasta `NOMBRE_MAXIMO`; vacío o igual, `null` (nada). */
export function nombreNuevo(texto: string, antes: string): string | null {
  const nombre = texto.replace(/\s+/g, ' ').trim().slice(0, NOMBRE_MAXIMO)
  return !nombre || nombre === antes ? null : nombre
}

/** Las que se renombraron en esta visita, con su nombre nuevo ya puesto, mientras su fuente lo trae. */
export function conNombres<T extends { clave: string; titulo: string }>(
  lista: T[],
  nombres: Record<string, string>
): T[] {
  if (!Object.keys(nombres).length) return lista
  return lista.map((e) => (nombres[e.clave] && nombres[e.clave] !== e.titulo ? { ...e, titulo: nombres[e.clave] } : e))
}

const de = <T extends string>(valor: unknown, validos: readonly T[], porDefecto: T): T =>
  validos.includes(valor as T) ? (valor as T) : porDefecto

/** Los filtros y el orden guardados; lo que no se entiende vuelve a lo de siempre. La búsqueda no se guarda. */
export function leerFiltros(): Filtros {
  try {
    const v = JSON.parse(recordado(CLAVE_FILTROS) ?? 'null') as Partial<Record<keyof Filtros, unknown>> | null
    if (!v || typeof v !== 'object') return FILTROS_INICIALES
    return {
      origen: de(v.origen, ['todas', 'estudio', 'chat'], FILTROS_INICIALES.origen),
      forma: de(v.forma, ['todas', 'vertical', 'horizontal', 'cuadrada'], FILTROS_INICIALES.forma),
      orden: de(v.orden, ['nuevas', 'antiguas'], FILTROS_INICIALES.orden)
    }
  } catch {
    return FILTROS_INICIALES
  }
}

/** Sin almacenamiento, los filtros duran lo que la página. */
export const guardarFiltros = (filtros: Filtros) => recordar(CLAVE_FILTROS, JSON.stringify(filtros))

/** El nombre de un video en «Usar en video»: el de su MP4 si su carpeta tiene varios; si no, el de su hilo. */
export const nombreDeVideo = (v: VideoParaImagen) => v.video ?? v.titulo

/** Lo que distingue a un video de otro con el mismo nombre: su hilo (si es uno de varios), su card y cuándo se usó. */
export function detalleDeVideo(v: VideoParaImagen, ahora = Date.now()): string {
  const t = textos('imagenes')
  const hoy = new Date(ahora).setHours(0, 0, 0, 0)
  const dia = new Date(v.t).setHours(0, 0, 0, 0)
  const cuando =
    dia >= hoy
      ? t.hoy
      : dia >= new Date(hoy).setDate(new Date(hoy).getDate() - 1)
        ? t.ayer
        : new Date(v.t).toLocaleDateString(idioma(), { day: 'numeric', month: 'short', year: 'numeric' })
  return [v.video && v.titulo, v.estilo, cuando, v.exportando && t.exportando].filter(Boolean).join(' · ')
}

/** Los videos que coinciden con lo que se busca, por su nombre, su hilo o su card. */
export function filtrarVideos(videos: VideoParaImagen[], busqueda: string): VideoParaImagen[] {
  const palabras = normalizar(busqueda).split(' ').filter(Boolean)
  return videos.filter((v) => {
    const texto = normalizar(`${v.video ?? ''} ${v.titulo} ${v.estilo}`)
    return palabras.every((p) => texto.includes(p))
  })
}

/** Abre un video en el Editor con Medios › Imágenes: `/s/<hilo>/<MP4, si hay varios>/imagenes`. */
export const enlaceAlEditor = (v: VideoParaImagen) => `/s/${v.sesion}/${encodeURIComponent(v.archivo ?? '')}/imagenes`

/** Si la dirección pide Medios › Imágenes del Editor (`enlaceAlEditor`). */
export const pideImagenes = (hash = location.hash) => /^#\/s\/[^/]+\/[^/]*\/imagenes$/.test(hash)

/** Cuál de los videos de la carpeta pide esa dirección, por el nombre de su MP4; ninguno si es de uno solo. */
export const videoPedido = (hash = location.hash): string | undefined =>
  (pideImagenes(hash) && nombreDeArchivo(decodeURIComponent(hash.split('/')[3]))) || undefined
