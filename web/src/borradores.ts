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
 */
type Borradores = Record<string, Saved>

const CLAVE = 'drafts'

/**
 * Lo guardado. Algo que no se puede leer no deja la app en blanco: se salta. A un borrador con texto al que le falte otra
 * cosa se le pone, en vez de perderlo.
 */
function leer(): Borradores {
  try {
    const guardado: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '{}')
    if (!guardado || typeof guardado !== 'object' || Array.isArray(guardado)) return {}
    return Object.fromEntries(
      Object.entries(guardado as Record<string, Partial<Saved> | null>)
        .filter(([, d]) => typeof d?.text === 'string')
        .map(([id, d]) => [id, { ...d, html: d!.html ?? textoAHtml(d!.text!), images: d!.images ?? [] }])
    ) as Borradores
  } catch {
    return {}
  }
}

/** Los que tienen algo escrito, del último que cambió al más viejo: así salen en la barra lateral. */
const ordenar = (b: Borradores) =>
  Object.entries(b)
    .filter(([, d]) => filled(d))
    .sort(([, a], [, z]) => z.at - a.at)
    .map(([id]) => id)

let todos = leer()
let orden = ordenar(todos)
const oyentes = new Map<string, Set<() => void>>()
const oyentesOrden = new Set<() => void>()

/**
 * Si no se puede guardar (localStorage lleno), nada se para: lo escrito sigue en memoria y en pantalla, y el siguiente
 * cambio lo vuelve a intentar entero. Se dice una vez, no con cada tecla, y el aviso se queda hasta cerrarlo.
 */
let avisado = false
function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(todos))
  } catch {
    if (avisado) return
    avisado = true
    toast.error('Tus borradores no se están guardando', {
      descripcion: 'No queda espacio para guardarlos. Manda o copia lo que escribiste antes de cerrar Hermit.',
      duracion: 0
    })
  }
}

/** Guarda y avisa: a quien mira cada borrador que cambió, y a la lista solo si cambió cuáles hay o su orden. */
function poner(nuevos: Borradores) {
  const antes = todos
  todos = nuevos
  guardar()
  const lista = ordenar(todos)
  const otroOrden = lista.length !== orden.length || lista.some((id, i) => id !== orden[i])
  if (otroOrden) orden = lista
  for (const [id, set] of oyentes) if (antes[id] !== todos[id]) for (const f of [...set]) f()
  if (otroOrden) for (const f of [...oyentesOrden]) f()
}

export const borradores = {
  ver: (id: string): Saved | undefined => todos[id],
  orden: () => orden,

  /** Uno ya escrito (la idea de «Hacer con…»). Devuelve su id. */
  crear(d: Draft, cardId: string) {
    const id = newId()
    poner({ ...todos, [id]: { ...d, cardId, at: Date.now() } })
    return id
  },

  /** Lo que hay en el campo, en cada cambio. Abrirlo no lo cambia: así no salta al principio de la lista solo por mirarlo. */
  editar(id: string, d: Draft, cardId: string) {
    const old = todos[id]
    if (old ? old.html === d.html && old.images.length === d.images.length : !filled(d)) return
    poner({ ...todos, [id]: { ...old, ...d, cardId, at: Date.now() } })
  },

  elegirCard(id: string, cardId: string) {
    if (todos[id]) poner({ ...todos, [id]: { ...todos[id], cardId } })
  },

  quitar(id: string) {
    if (!todos[id]) return
    const { [id]: _, ...resto } = todos
    poner(resto)
  },

  /** Tira los vacíos, menos el abierto. */
  limpiar(abierto: string | null) {
    const quedan = Object.entries(todos).filter(([id, d]) => id === abierto || filled(d))
    if (quedan.length !== Object.keys(todos).length) poner(Object.fromEntries(quedan))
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

/** Solo la card de un borrador: escribir en él no vuelve a dibujar a quien la usa. */
export function useCardDeBorrador(id: string | null): string | undefined {
  return useSyncExternalStore(
    (f) => (id ? borradores.oir(id, f) : () => {}),
    () => (id ? todos[id]?.cardId : undefined)
  )
}

/** Los ids de los que salen en la barra lateral, en su orden. */
export const useOrdenBorradores = (): string[] => useSyncExternalStore(borradores.oirOrden, borradores.orden)
