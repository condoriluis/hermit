import type { ServerPush } from '../../shared/types'
import type { Soltado } from './Composer'

/**
 * Los avisos entre pantallas que no se conocen: quién avisa y quién oye solo comparten el nombre y lo que lleva, que están
 * aquí con su tipo. Viajan como eventos de la ventana, con los nombres de siempre: los dos archivos
 * que aún usan `dispatchEvent` a mano (`MisImagenes.tsx` y `EstudioImagenes.tsx`, Spec 23) se siguen entendiendo con estos.
 */

type Push<T extends ServerPush['type']> = Extract<ServerPush, { type: T }>

/** Cada aviso y lo que lleva; `undefined`, nada. */
export interface Senales {
  // Lo que llega del servidor por el WebSocket, que reparte App.
  /** Cambió la carpeta de un hilo; sin hilo (al reconectar), la de cualquiera. */
  etapas: string | undefined
  ideas: Push<'ideas'>
  /** Se publicó o se fijó algo en la comunidad. */
  comunidad: undefined
  /** El estado del live; `null`, se cerró. */
  envivo: Push<'envivo'>['vivo']
  'envivo-texto': Push<'envivo-texto'>
  /** El Editor de clips: cambió la línea de tiempo de un proyecto, o el avance de su export. */
  recortes: Push<'recortes'>
  /** Cambió algo de lo programado, con lo que pide atención. */
  redes: Push<'redes'>['aviso']
  'red-foto': NonNullable<Push<'redes'>['foto']>

  // Lo que se dicen las pantallas.
  /** Cambió algo de lo programado desde aquí: quien lo enseña lo vuelve a leer. Lo que pide atención no cambia. */
  'redes-releer': undefined
  /** Cambiaron las piezas terminadas (se borró o se hizo una). */
  videos: undefined
  youtube: undefined
  /** Se leyeron los avisos de la comunidad. */
  'comunidad-avisos': undefined
  /** Hay un video para compartir, o una publicación para abrir, en `sessionStorage` (`Comunidad.tsx`). */
  'comunidad-compartir': undefined
  'comunidad-abrir': undefined
  bienvenida: undefined
  'novedades-abrir': undefined
  'cuenta-conectada': undefined
  /** El hilo cuya edición a mano (`public/edicion.json`) se acaba de guardar: quien tiene una copia la vuelve a leer. */
  edicion: string
  /**
   * La edición a mano que acaba de cambiar el Inspector (`useEdicion` de Editor.tsx), entera y antes de guardarla: el
   * monitor de ese hilo se la pasa a la vista en vivo en el acto.
   */
  'edicion-viva': { sessionId: string; edicion: object }
  /** El id del subtítulo elegido, para borrarlo o duplicarlo: lo hace el panel de subtítulos, que conoce la edición. */
  'sub-eliminar': string
  'sub-duplicar': string
  /** El texto que la conversación le pasa citado al compositor. */
  cita: string
  /** El hilo del que sale una mejora, y lo que pasó en él. */
  'pedir-mejora': { hilo: string; cita?: string }
  /** Lo que se soltó en el inicio, fuera del compositor. */
  soltar: Soltado
}
type Nombre = keyof Senales

/** Los que en la ventana no se llaman `hermit-<nombre>`. */
const OTROS: Partial<Record<Nombre, string>> = {
  cita: 'hermit:cita',
  'pedir-mejora': 'hermit:pedir-mejora',
  soltar: 'hermit:soltar',
  'comunidad-compartir': 'comunidad:compartir',
  'comunidad-abrir': 'comunidad:abrir'
}
const enVentana = (nombre: Nombre) => OTROS[nombre] ?? `hermit-${nombre}`

/** Avisa a quien oiga. Lo que lleva el aviso solo se puede omitir si admite no llevar nada. */
export function emitir<N extends Nombre>(
  nombre: N,
  ...dato: undefined extends Senales[N] ? [dato?: Senales[N]] : [dato: Senales[N]]
) {
  // Un `CustomEvent` sin nada lleva `null`; un `Event`, `undefined`, que es lo que dice su tipo.
  dispatchEvent(
    dato[0] === undefined ? new Event(enVentana(nombre)) : new CustomEvent(enVentana(nombre), { detail: dato[0] })
  )
}

/** Oye un aviso. Devuelve cómo dejar de oírlo, para devolverlo en un `useEffect`. */
export function escuchar<N extends Nombre>(nombre: N, fn: (dato: Senales[N]) => void): () => void {
  const oir = (e: Event) => fn((e as CustomEvent<Senales[N]>).detail)
  addEventListener(enVentana(nombre), oir)
  return () => removeEventListener(enVentana(nombre), oir)
}
