import { useSyncExternalStore } from 'react'
import { filled, newId, type Saved } from './AppBase'
import type { Draft } from './Composer'
import { textoAHtml } from './markdown'
import { toast } from './Toast'

/**
 * Los borradores: lo que se escribió en un hilo nuevo sin mandarlo. Viven fuera del estado de React, como los eventos
 * (`eventos.ts`): cada tecla cambia uno, y solo lo pintan el inicio que lo escribe y su fila de la barra lateral. Se
 * guardan en localStorage en el mismo momento en que cambian, no después: lo último escrito sobrevive aunque la ventana
 * se cierre enseguida. Lo de un hilo ya creado va aparte (`guardarRespuesta`).
 *
 * Con Hermit abierta en varias ventanas, lo guardado es de todas: cada una lo vuelve a leer antes de cambiar algo y cuando
 * otra avisa, y pone encima solo su cambio. En el mismo borrador gana la última tecla (`at`). Lo que una ventana tiene en
 * su campo (`campo`) no lo cambia nadie mientras se escribe, y una ventana solo quita el texto que tiene a la vista.
 */
type Borradores = Record<string, Saved>

const CLAVE = 'drafts'

/**
 * Lo guardado, o `undefined` si no hay nada que se pueda leer: no deja la app en blanco, y tampoco es que otra ventana los
 * quitara (eso deja `{}`). A un borrador con texto al que le falte otra cosa se le pone, en vez de perderlo.
 */
function descifrar(crudo: string | null): Borradores | undefined {
  try {
    const guardado: unknown = JSON.parse(crudo ?? 'null')
    if (!guardado || typeof guardado !== 'object' || Array.isArray(guardado)) return undefined
    return Object.fromEntries(
      Object.entries(guardado as Record<string, Partial<Saved> | null>)
        .filter(([, d]) => typeof d?.text === 'string')
        .map(([id, d]) => [
          id,
          { ...d, html: d!.html ?? textoAHtml(d!.text!), images: d!.images ?? [], at: d!.at ?? 0 }
        ])
    ) as Borradores
  } catch {
    return undefined
  }
}

function leerCrudo(): string | null {
  try {
    return localStorage.getItem(CLAVE)
  } catch {
    return null
  }
}

/** Los que tienen algo escrito, del último que cambió al más viejo: así salen en la barra lateral. */
const ordenar = (b: Borradores) =>
  Object.entries(b)
    .filter(([, d]) => filled(d))
    .sort(([, a], [, z]) => z.at - a.at)
    .map(([id]) => id)

/** Lo guardado tal como se leyó o escribió la última vez: si sigue igual, no hay nada que volver a leer. */
let crudo = leerCrudo()
let todos = descifrar(crudo) ?? {}
let orden = ordenar(todos)
const oyentes = new Map<string, Set<() => void>>()
const oyentesOrden = new Set<() => void>()

/** El borrador que esta ventana tiene en su campo, tal como está en el campo. Sin `d`, el campo está en blanco. */
let campo: { id: string; d?: Saved } | undefined
/** Los que cambiaron aquí y no se pudieron guardar. */
const sinGuardar = new Set<string>()
/** Los que se quitaron aquí, con el `at` que tenían: si otra ventana los devuelve con su copia vieja, se vuelven a quitar. */
const quitados = new Map<string, number>()

/** Si es el mismo escrito: lo que cuenta como cambio al editar. */
const mismo = (a: Draft, b: Draft) =>
  a.html === b.html && a.images.length === b.images.length && a.images.every((m, i) => m.path === b.images[i].path)

/**
 * Si no se puede guardar (localStorage lleno), nada se para: lo escrito sigue en memoria y en pantalla, y el siguiente
 * cambio lo vuelve a intentar entero. Se dice una vez, no con cada tecla, y el aviso se queda hasta cerrarlo.
 */
let avisado = false
function guardar() {
  const json = JSON.stringify(todos)
  try {
    localStorage.setItem(CLAVE, json)
    crudo = json
    sinGuardar.clear()
  } catch {
    if (avisado) return
    avisado = true
    toast.error('Tus borradores no se están guardando', {
      descripcion: 'No queda espacio para guardarlos. Manda o copia lo que escribiste antes de cerrar Hermit.',
      duracion: 0
    })
  }
}

/** Cambia lo que hay, lo guarda y avisa: a quien mira cada borrador que cambió, y a la lista solo si cambió cuáles hay o su orden. */
function poner(nuevos: Borradores, conGuardar = true) {
  const antes = todos
  todos = nuevos
  if (conGuardar) guardar()
  const lista = ordenar(todos)
  const otroOrden = lista.length !== orden.length || lista.some((id, i) => id !== orden[i])
  if (otroOrden) orden = lista
  for (const id of [...oyentes.keys()]) if (antes[id] !== todos[id]) avisar(id)
  if (otroOrden) for (const f of [...oyentesOrden]) f()
}

function avisar(id: string) {
  for (const f of [...(oyentes.get(id) ?? [])]) f()
}

/**
 * Trae lo que guardaron las otras ventanas. De cada borrador queda lo último que se escribió: leer y escribir no es un solo
 * paso, y otra ventana pudo guardar encima con una copia de un momento antes. Si por eso falta algo de aquí, se repone.
 */
function ponerseAlDia() {
  const ahora = leerCrudo()
  if (ahora === crudo) return
  crudo = ahora
  const disco = descifrar(ahora)
  // Vacío o roto, no dice que se quitaran: siguen aquí, y el siguiente cambio los guarda todos.
  if (!disco) return
  const nuevos: Borradores = {}
  let reponer = false
  for (const [id, d] of Object.entries(disco)) {
    const mio = todos[id]
    if ((quitados.get(id) ?? -1) >= d.at) reponer = true
    else if (mio && (mio.at > d.at || (mio.at === d.at && sinGuardar.has(id)))) {
      nuevos[id] = mio
      reponer = true
    } else nuevos[id] = mio && mio.at === d.at && mio.cardId === d.cardId && mismo(mio, d) ? mio : d
  }
  for (const id of sinGuardar)
    if (!disco[id] && todos[id]) {
      nuevos[id] = todos[id]
      reponer = true
    }
  poner(nuevos, reponer)
}

/** Un cambio de esta ventana, encima de lo guardado ahora (`ponerseAlDia` va antes). Sin `d`, lo quita. */
function cambiar(id: string, d?: Saved) {
  const { [id]: antes, ...resto } = todos
  if (d) sinGuardar.add(id)
  else if (antes) quitados.set(id, antes.at)
  poner(d ? { ...todos, [id]: d } : resto)
}

/** El `at` de un cambio: ahora, y siempre después de lo que se cambia, aunque el reloj del equipo se atrase. */
const siguiente = (id: string) =>
  Math.max(Date.now(), 1 + Math.max(todos[id]?.at ?? 0, borradores.enCampo(id)?.at ?? 0, quitados.get(id) ?? 0))

// `storage` solo llega a las ventanas que no escribieron. Al volver a una se mira también: pudo estar dormida.
if (typeof addEventListener === 'function') {
  addEventListener('storage', ponerseAlDia)
  addEventListener('focus', ponerseAlDia)
}

export const borradores = {
  ver: (id: string): Saved | undefined => todos[id],
  orden: () => orden,

  /** Uno ya escrito (la idea de «Hacer con…»). Devuelve su id. */
  crear(d: Draft, cardId: string) {
    ponerseAlDia()
    const id = newId()
    cambiar(id, { ...d, cardId, at: Date.now() })
    return id
  },

  /** El campo de esta ventana se abre con ese borrador. Devuelve cómo cerrarlo. */
  abrir(id: string) {
    const este = { id, d: todos[id] }
    campo = este
    return () => {
      if (campo === este) campo = undefined
    }
  },

  /** Lo que muestra el campo: lo de otra ventana no entra aquí hasta `traerAlCampo`. */
  enCampo: (id: string): Saved | undefined => (campo?.id === id ? campo.d : todos[id]),

  /**
   * Al volver a esta ventana: si en otra se siguió escribiendo el borrador del campo, el campo pasa a ser ese. Devuelve si
   * cambió. Si allí se mandó o se vació, el campo se queda como está: lo que se ve no desaparece solo.
   */
  traerAlCampo(id: string) {
    const d = todos[id]
    if (campo?.id !== id || !filled(d) || (campo.d && mismo(campo.d, d))) return false
    campo.d = d
    return true
  },

  /** Lo que hay en el campo, en cada cambio. Abrirlo no lo cambia: así no salta al principio de la lista solo por mirarlo. */
  editar(id: string, d: Draft, cardId: string) {
    const antes = borradores.enCampo(id)
    if (antes ? mismo(antes, d) : !filled(d)) return
    ponerseAlDia()
    const nuevo = { ...todos[id], ...d, cardId, at: siguiente(id) }
    if (campo?.id === id) campo.d = nuevo
    cambiar(id, nuevo)
  },

  elegirCard(id: string, cardId: string) {
    ponerseAlDia()
    // Lo del campo conserva su card aunque otra ventana haya quitado el borrador: vuelve con ella si se sigue escribiendo.
    if (campo?.id === id && campo.d) campo.d = { ...campo.d, cardId }
    if (todos[id]) cambiar(id, { ...todos[id], cardId })
    else avisar(id)
  },

  /**
   * Al mandarlo o borrarlo. Quita solo lo que esta ventana tiene a la vista: si en otra se escribió algo más mientras tanto,
   * eso no se mandó ni se vio, y se queda en la lista.
   */
  quitar(id: string) {
    const visto = borradores.enCampo(id)
    if (campo?.id === id) campo.d = undefined
    ponerseAlDia()
    const hay = todos[id]
    if (visto && hay && mismo(visto, hay)) cambiar(id)
    else avisar(id)
  },

  /** Tira los vacíos, menos el abierto. Si otra ventana tiene uno en su campo, vuelve en cuanto se escribe en él. */
  limpiar(abierto: string | null) {
    ponerseAlDia()
    const quedan = Object.entries(todos).filter(([id, d]) => id === abierto || filled(d))
    if (quedan.length === Object.keys(todos).length) return
    for (const [id, d] of Object.entries(todos)) if (id !== abierto && !filled(d)) quitados.set(id, d.at)
    poner(Object.fromEntries(quedan))
  },

  /** Avisa cuando cambia ese borrador. Devuelve cómo dejar de oír. */
  oir(id: string, f: () => void) {
    let set = oyentes.get(id)
    if (!set) {
      set = new Set()
      oyentes.set(id, set)
    }
    set.add(f)
    return () => {
      set.delete(f)
      if (!set.size && oyentes.get(id) === set) oyentes.delete(id)
    }
  },

  /** Avisa cuando cambia qué borradores hay en la lista o su orden, no su texto. */
  oirOrden(f: () => void) {
    oyentesOrden.add(f)
    return () => void oyentesOrden.delete(f)
  }
}

export function useBorrador(id: string): Saved | undefined {
  return useSyncExternalStore(
    (f) => borradores.oir(id, f),
    () => todos[id]
  )
}

/** El del campo de esta ventana: lo que otra escriba en el mismo borrador no lo vuelve a dibujar. */
export function useCampo(id: string): Saved | undefined {
  return useSyncExternalStore(
    (f) => borradores.oir(id, f),
    () => borradores.enCampo(id)
  )
}

/** Solo la card de un borrador: escribir en él no vuelve a dibujar a quien la usa. */
export function useCardDeBorrador(id: string | null): string | undefined {
  return useSyncExternalStore(
    (f) => (id ? borradores.oir(id, f) : () => {}),
    () => (id ? (todos[id] ?? borradores.enCampo(id))?.cardId : undefined)
  )
}

/** Los ids de los que salen en la barra lateral, en su orden. */
export const useOrdenBorradores = (): string[] => useSyncExternalStore(borradores.oirOrden, borradores.orden)
