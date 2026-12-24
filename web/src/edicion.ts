import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { EstadoGuardado } from '../../shared/editor-clips'
import { api, bajarArchivo, ErrorApi } from './api'
import { urlSesion } from './archivos'
import { emitir, escuchar } from './senales'

/**
 * La edición a mano de un video (`public/edicion.json`, V8): una sola copia por hilo, de la que salen los paneles que la
 * tocan (`useEdicion`) y la píldora de guardado (`useEstadoEdicion`). No es de ningún panel: lo que falló al guardarse
 * sigue aquí al cerrarlos, y se puede volver a intentar (`guardarEdicion`). Sin paneles ni nada pendiente, se olvida.
 *
 * Se guarda la copia entera (POST …/edicion, que la valida y la escribe atómica), así que nunca sobre lo que no se ha
 * podido leer: tras cualquier fallo se lee otra vez y lo pendiente va encima de lo que haya ahora.
 */

/** Lo que el usuario puede retocar a mano; lo que no se dice, el estilo. */
type PalabraEdicion = { t: string; s: number; e: number; clave?: boolean; caja?: boolean; icono?: string | null }
export type FraseEdicion = { palabras: PalabraEdicion[] }
export type SubEdicion = {
  tamano?: number
  color?: string
  fuente?: string
  desplazaX?: number
  desplazaY?: number
  cajaColor?: string
  colores?: { activa?: string; resto?: string; inactiva?: string }
  frases?: FraseEdicion[]
}
export type EntradaEdicion = 'desenfoque' | 'destello' | 'fundido'
export type Edicion = { subtitulos?: SubEdicion; escenas?: Record<string, { entrada?: EntradaEdicion }> }
/** Un cambio parte de la edición que recibe, no de la que se veía: si algo falla, se repite sobre otra más nueva. */
export type CambioEdicion = (e: Edicion) => Edicion

/** Lo que se sabe de la edición de un hilo. */
type CopiaEdicion = {
  sessionId: string
  /** Lo último que se sabe que hay en el archivo; sin ello, aún no se ha podido leer. */
  leida?: Edicion
  /** Lo que se ve: lo leído, con lo cambiado encima. */
  actual: Edicion
  /** Lo cambiado que aún no consta como guardado, en orden. */
  pendientes: CambioEdicion[]
  /** No se pudo leer antes de guardar: el campo volvió a lo leído, y lo pendiente espera, sin verse, a otro intento. */
  apartados?: boolean
  /** Si lo leído vale. Si no, otro pudo cambiar el archivo: se lee antes de escribir encima. */
  alDia: boolean
  /** Hay algo cambiado que el monitor aún no ha recibido: esperaba a una lectura. */
  sinVer?: boolean
  /** La última lectura pedida, mientras no contesta: la única que cuenta. */
  lectura?: Promise<boolean>
  /** La espera a que se deje de tocar. */
  espera?: ReturnType<typeof setTimeout>
  /** El guardado en camino. */
  guardado?: Promise<boolean>
  /** Por qué no se guardó lo último que se intentó. */
  fallo: string
  /** Lo que dicen los paneles: el fallo, hasta que otro guardado o, si fue al leer, otra lectura valga. */
  error: string
  /** Cómo se pone al día cada panel abierto. */
  paneles: Set<() => void>
  /** El panel que cambió algo por última vez: solo él dice el error. Si se cerró, lo dice uno de los que se abran. */
  autor?: () => void
}
export const SIN_LEER = 'No se pudo leer la edición guardada.'
const SIN_GUARDAR = `${SIN_LEER} El cambio no se guardó: inténtalo otra vez.`

const copias = new Map<string, CopiaEdicion>()
function copiaDe(sessionId: string): CopiaEdicion {
  let c = copias.get(sessionId)
  if (!c) {
    c = { sessionId, actual: {}, pendientes: [], alDia: false, fallo: '', error: '', paneles: new Set() }
    copias.set(sessionId, c)
  }
  return c
}
/** La olvida si ya no la mira nadie y no le queda nada por guardar: al volver a abrir un panel, se lee de nuevo. */
function soltar(c: CopiaEdicion) {
  if (!c.paneles.size && !c.pendientes.length && !c.guardado) copias.delete(c.sessionId)
}

/** Quien enseña el estado del guardado. */
const oyentes = new Set<() => void>()
const oir = (f: () => void) => {
  oyentes.add(f)
  return () => void oyentes.delete(f)
}
const avisar = () => {
  for (const f of oyentes) f()
}
const mostrar = (c: CopiaEdicion) => {
  for (const f of c.paneles) f()
}

const conPendientes = (c: CopiaEdicion) =>
  c.apartados ? (c.leida ?? {}) : c.pendientes.reduce((ed, fn) => fn(ed), c.leida ?? {})

/**
 * Lee el archivo y le pone encima lo que está sin guardar. Que no exista es una edición vacía; otro fallo, no saberlo. Si
 * mientras se pidió otra lectura, esta ya no cuenta, diga lo que diga: vale lo que dé la última.
 */
function leer(c: CopiaEdicion): Promise<boolean> {
  const url = urlSesion(c.sessionId, 'public/edicion.json')
  const esta: Promise<boolean> = bajarArchivo<Edicion>(url, 'json', { cache: 'no-store' })
    .catch((e) => (e instanceof ErrorApi && e.status === 404 ? {} : undefined))
    .then((leida) => {
      if (c.lectura !== esta) return c.lectura ?? c.alDia
      c.lectura = undefined
      c.alDia = leida !== undefined
      if (leida === undefined) return false
      c.leida = leida ?? {}
      c.actual = conPendientes(c)
      if (c.error === SIN_GUARDAR) c.error = ''
      return true
    })
  c.lectura = esta
  return esta
}

/** Le pasa la edición a la vista en vivo, sin esperar a que se guarde ni recargarla. */
function alMonitor(c: CopiaEdicion) {
  c.sinVer = false
  emitir('edicion-viva', { sessionId: c.sessionId, edicion: c.actual })
}

function fallar(c: CopiaEdicion, motivo: string): false {
  c.fallo = c.error = motivo
  mostrar(c)
  return false
}

/** Manda lo pendiente, y lo que llegue mientras si ya dejó de tocarse. */
async function enviar(c: CopiaEdicion): Promise<boolean> {
  // Un reintento lee siempre: desde el fallo, otro pudo guardar lo suyo, aunque un panel ya hubiera releído.
  if (c.fallo) c.alDia = false
  c.fallo = ''
  while (c.pendientes.length && c.espera === undefined) {
    // Una lectura en camino puede traer lo que acaba de guardar otro.
    if (c.lectura) await c.lectura
    if (!c.alDia) {
      c.apartados = false
      if (!(await leer(c))) {
        c.apartados = true
        c.actual = conPendientes(c)
        return fallar(c, SIN_GUARDAR)
      }
      mostrar(c)
    }
    if (c.sinVer) alMonitor(c)
    const nuevo = c.actual
    const enviados = [...c.pendientes]
    try {
      await api(`/api/sessions/${c.sessionId}/edicion`, nuevo)
    } catch (e) {
      // Pudo llegar o no, y otro puede guardar lo suyo: antes del siguiente se lee, y el monitor recibe el resultado.
      c.alDia = false
      c.sinVer = true
      // Lo que se cambió mientras y ya tocaba guardar aún no se ha intentado.
      if (c.pendientes.length > enviados.length && c.espera === undefined) continue
      return fallar(c, String((e instanceof ErrorApi && e.datos?.error) || 'No se pudo guardar'))
    }
    c.leida = nuevo
    c.pendientes = c.pendientes.filter((p) => !enviados.includes(p))
    if (c.error) {
      c.error = ''
      mostrar(c)
    }
    emitir('edicion', c.sessionId)
  }
  return true
}

/** Guarda ya lo que quede de este hilo, uno a la vez; también lo que falló antes. `false` si no quedó guardado. */
export function guardarEdicion(sessionId: string | undefined): Promise<boolean> {
  const c = sessionId === undefined ? undefined : copias.get(sessionId)
  if (!c) return Promise.resolve(true)
  clearTimeout(c.espera)
  c.espera = undefined
  if (!c.guardado && c.pendientes.length) {
    c.guardado = enviar(c).finally(() => {
      c.guardado = undefined
      soltar(c)
      avisar()
    })
    avisar()
  }
  return c.guardado ?? Promise.resolve(true)
}

/** Un cambio de la persona: se ve en el acto y se guarda cuando deja de tocar. Da la edición ya cambiada. */
function cambiarEdicion(sessionId: string, fn: CambioEdicion, autor?: () => void): Edicion {
  const c = copiaDe(sessionId)
  c.autor = autor
  c.pendientes.push(fn)
  if (c.apartados) {
    c.apartados = false
    c.actual = conPendientes(c)
  } else c.actual = fn(c.actual)
  c.sinVer = true
  if (c.alDia) alMonitor(c)
  clearTimeout(c.espera)
  c.espera = setTimeout(() => void guardarEdicion(sessionId), 300)
  avisar()
  return c.actual
}

/**
 * La edición a mano, para un panel: la lee al abrirse y cada vez que alguien la guarda. `ed` es `null` si no se pudo
 * leer; sin él, aún no ha llegado.
 */
export function useEdicion(sessionId: string) {
  const [ed, setEd] = useState<Edicion | null>()
  const [error, setError] = useState('')
  const yo = useRef<() => void>(undefined)

  useEffect(() => {
    const c = copiaDe(sessionId)
    let abierto = true
    const ver = () => {
      setEd(c.leida ? c.actual : null)
      if (!c.autor || !c.paneles.has(c.autor)) c.autor = ver
      setError(c.autor === ver ? c.error : '')
    }
    yo.current = ver
    c.paneles.add(ver)
    const cargar = async () => {
      const bien = await leer(c)
      if (!abierto) return
      if (bien) ver()
      else setEd((e) => e ?? null)
    }
    void cargar()
    // La misma edición la pueden tocar dos paneles (la pieza y el inspector de subtítulos): al guardarse, los dos se
    // releen.
    const dejar = escuchar('edicion', (id) => {
      if (id === sessionId) void cargar()
    })
    return () => {
      abierto = false
      dejar()
      c.paneles.delete(ver)
      soltar(c)
    }
  }, [sessionId])

  const cambiar = useCallback((fn: CambioEdicion) => setEd(cambiarEdicion(sessionId, fn, yo.current)), [sessionId])
  return { ed, error, cambiar }
}

/** Cómo va el guardado de la edición a mano de un hilo, y por qué falló. Solo vuelve a dibujar cuando cambia. */
export function useEstadoEdicion(sessionId: string | undefined): { estado: EstadoGuardado; fallo: string } {
  const copia = () => (sessionId === undefined ? undefined : copias.get(sessionId))
  const estado = useSyncExternalStore(oir, (): EstadoGuardado => {
    const c = copia()
    return c?.guardado ? 'guardando' : c?.fallo ? 'error' : c?.pendientes.length ? 'pendiente' : 'guardado'
  })
  return { estado, fallo: useSyncExternalStore(oir, () => copia()?.fallo ?? '') }
}
