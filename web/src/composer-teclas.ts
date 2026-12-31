import type { AgentEvent, Entrega, SessionMeta } from '../../shared/types'
import { textos } from './textos/index.ts'

/**
 * Las teclas del campo del chat y la marca de un mensaje mandado a mitad del turno. Sin React ni página, probado en
 * `composer-teclas.test.ts`: `Composer.tsx` hace lo que dice `queHace`, y `MensajeUsuario.tsx` pinta lo que dice `marcas`.
 */

/** Lo que se mira de una tecla (un `KeyboardEvent`). */
export type Tecla = Pick<
  KeyboardEvent,
  'key' | 'keyCode' | 'isComposing' | 'repeat' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'
>

/** Cómo está el campo al pulsarla. */
export interface Campo {
  /** No hay nada: ni texto, ni un salto de línea, ni un adjunto subido o subiendo. */
  vacio: boolean
  /** El agente trabaja, en su turno o en segundo plano, y se puede parar. */
  trabaja: boolean
  /** Hay algo abierto encima (`algoEncima`), o el chat mismo está encima del estudio: el Escape no es del campo. */
  encima: boolean
  /** Ya se pulsó Escape una vez, y el aviso sigue a la vista. */
  avisado: boolean
}

/**
 * - `mandar`: manda lo escrito.
 * - `avisar`: el primer Escape. Dice que otro para al agente; no para nada.
 * - `parar`: el segundo.
 * - `traer`: vuelve a poner el último mensaje.
 * - `igual`: no hace nada, y si había aviso, sigue.
 * - `nada`: lo de siempre en un campo de texto; si había aviso, se olvida.
 */
export type Accion = 'mandar' | 'avisar' | 'parar' | 'traer' | 'igual' | 'nada'

/** Cuánto espera el segundo Escape. */
export const ESPERA_ESC = 3000

export function queHace(t: Tecla, c: Campo): Accion {
  // Un acento o un teclado asiático a medias: la tecla es de la composición. Safari la da ya acabada, con el código 229.
  if (t.isComposing || t.keyCode === 229) return 'igual'
  if (t.key === 'Enter') return t.shiftKey ? 'nada' : 'mandar'
  if (t.shiftKey || t.ctrlKey || t.altKey || t.metaKey) return 'nada'
  if (t.key === 'Escape') {
    if (!c.trabaja || c.encima) return 'nada'
    // Dejarla apretada no es pulsarla dos veces.
    if (t.repeat) return 'igual'
    return c.avisado ? 'parar' : 'avisar'
  }
  return t.key === 'ArrowUp' && c.vacio ? 'traer' : 'nada'
}

/** Lo que se abre encima de la app: diálogos (`capas.ts`), menús, y una imagen ampliada. */
export const ENCIMA =
  '.picker-menu, :popover-open, .menu-backdrop, .lightbox, .modal-backdrop, .navegador-lleno, [role="dialog"], [aria-modal="true"]'

/** El chat encima del estudio (ventanas estrechas): su Escape lo cierra (`Estudio.tsx`), y no para al agente. */
const CHAT_ENCIMA = '[data-chat="encima"]'

/** Si el Escape es de otra cosa que está abierta, y no del campo. */
export const algoEncima = (campo: Element) => !!campo.closest(CHAT_ENCIMA) || !!document.querySelector(ENCIMA)

/** Un mensaje como lo escribió el usuario, para copiarlo, corregirlo o mandarlo otra vez. */
export type Escrito = { text: string; images: string[] }

/**
 * El primer mensaje de un hilo, sin la línea que Hermit le puso detrás (`server/rutas/sesiones.ts`): `Carpeta:` con la
 * del video, y en un lote, `Lote: video 1 de 3. Carpeta:`. Una que escribió el usuario, con otra carpeta, se queda.
 */
export function sinCarpeta(text: string, hilo: Pick<SessionMeta, 'cwd' | 'carpeta' | 'lote'>): string {
  const linea = /(?:^|\n+)(?:Lote: video \d+ de \d+\. )?Carpeta: ([^\n]+?)\s*$/.exec(text)
  const suyas = [hilo.carpeta, hilo.lote?.carpeta].filter(Boolean)
  if (!linea || !suyas.length) return text
  const [, dentroDe, nombre] = /^(?:(.*)[\\/])?([^\\/]*)$/.exec(linea[1])!
  // El hilo pudo cambiar luego de carpeta: la de entonces también estaba en su `cwd`.
  return dentroDe === hilo.cwd.replace(/[\\/]$/, '') || suyas.includes(nombre) ? text.slice(0, linea.index) : text
}

/** El último mensaje del hilo, para volver a mandarlo. Sin lo que había delante en el estudio: irá lo de ahora. */
export function ultimoMensaje(events: AgentEvent[] = [], limpiar = (primero: string) => primero): Escrito | undefined {
  const i = events.findLastIndex((e) => e.t === 'user')
  const e = events[i]
  if (e?.t !== 'user') return undefined
  const primero = events.findIndex((e) => e.t === 'user') === i
  return { text: primero ? limpiar(e.text) : e.text, images: e.images ?? [] }
}

/** Un archivo adjunto viaja en el texto como su ruta entre comillas. Los grupos: la ruta y su nombre. */
export const ARCHIVO = /"([^"]*[\\/]data[\\/]attachments[\\/](?:\d+-)?([^"\\/]+))"/

/** Lo que dice la marca de un mensaje. Solo lo que se sabe de ese agente (`Entrega`). */
export const TEXTO_MARCA: Record<Entrega, string> = {
  get 'entre-pasos'() {
    return textos('composer').marcas.entrePasos
  },
  get 'al-acabar'() {
    return textos('composer').marcas.alAcabar
  },
  get enviado() {
    return textos('composer').marcas.enviado
  }
}

/**
 * Los mensajes que el agente aún no leyó, por la clave de su fila en el chat (`buildTimeline`: `u` y su lugar). Se van al acabar el turno, o cuando se ve
 * que lo leyó: uno que va entre pasos, cuando acaba lo que tenía en marcha y el agente sigue con otra cosa; uno en cola,
 * cuando su adaptador lo saca de ella (`leido`). Lo de los subagentes no cuenta: el mensaje es para quien los lanzó.
 */
export function marcas(events: AgentEvent[]): Map<string, Entrega> {
  const sin = new Map<string, Entrega>()
  // Solo los del último turno pueden estar sin leer.
  const desde = events.findLastIndex((e) => e.t === 'turn_end') + 1
  const abiertas = new Set<string>()
  const vistos = new Set<string>()
  /** Los mensajes que ya vieron acabar un paso: lo siguiente que haga el agente lo hace habiéndolos leído. */
  let listos: string[] = []
  const sigue = () => {
    if (abiertas.size) return
    for (const i of listos) sin.delete(i)
    listos = []
  }
  for (let i = desde; i < events.length; i++) {
    const e = events[i]
    if (e.t === 'user') {
      if (e.entrega) sin.set(`u${i}`, e.entrega)
    } else if (e.t === 'leido') {
      const primero = [...sin].find(([, v]) => v === 'al-acabar')
      if (primero) sin.delete(primero[0])
    } else if (e.t === 'tool' && !e.parent) {
      sigue()
      abiertas.add(e.id)
    } else if (e.t === 'tool_update' && e.done && abiertas.delete(e.id)) {
      if (!abiertas.size) listos = [...sin].filter(([, v]) => v === 'entre-pasos').map(([k]) => k)
    } else if ((e.t === 'text' || e.t === 'thinking') && !e.parent && !vistos.has(e.id)) {
      vistos.add(e.id)
      sigue()
    }
  }
  return sin
}
