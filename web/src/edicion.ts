import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { enIdioma } from '../../server/textos/index.ts'
import type { EstadoGuardado } from '../../shared/editor-clips'
import { type Dato, mensaje } from '../../shared/errores.ts'
import { alCambiarIdioma } from '../../shared/idioma.ts'
import { api, bajarArchivo, ErrorApi } from './api'
import { urlSesion } from './archivos'
import { useIdioma } from './idioma'
import { emitir, escuchar } from './senales'
import { textos } from './textos/index.ts'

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

/**
 * Lo que dice algo que falló, en el idioma de ahora. Se guarda el error y no su frase, y se lee al enseñarlo: uno del
 * servidor con su `clave` cambia de idioma con la app, y uno sin ella sale como llegó.
 */
export function textoDe(e: unknown): string {
  if (!(e instanceof ErrorApi)) return mensaje(e)
  return enIdioma(e.message, { clave: e.clave, datos: e.datos?.datos as Dato[] | undefined })
}
/** Por qué no se guardó, dicho al leerlo. Dos motivos son el mismo si son la misma función, no por lo que dicen. */
type Motivo = () => string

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
  fallo?: Motivo
  /** Por qué el servidor no aceptó un cambio, que ya se quitó: reintentarlo no serviría. Queda hasta que se vea. */
  rechazo?: Motivo
  /** Lo que dicen los paneles: el fallo o el rechazo, hasta que otro guardado o, si fue al leer, otra lectura valga. */
  error?: Motivo
  /** Cómo se pone al día cada panel abierto. */
  paneles: Set<() => void>
  /** El panel que cambió algo por última vez: solo él dice el error. Si se cerró, lo dice uno de los que se abran. */
  autor?: () => void
}
/** Al día con el idioma: `Editor.tsx` la lee al dibujar. */
export let SIN_LEER = textos('linea').sinLeer
alCambiarIdioma(() => {
  SIN_LEER = textos('linea').sinLeer
})
const sinGuardar: Motivo = () => textos('linea').sinLeerNiGuardar

const copias = new Map<string, CopiaEdicion>()
function copiaDe(sessionId: string): CopiaEdicion {
  let c = copias.get(sessionId)
  if (!c) {
    c = { sessionId, actual: {}, pendientes: [], alDia: false, paneles: new Set() }
    copias.set(sessionId, c)
  }
  return c
}
/** La olvida si ya no la mira nadie y no le queda nada por guardar: al volver a abrir un panel, se lee de nuevo. */
function soltar(c: CopiaEdicion) {
  if (c.paneles.size || c.pendientes.length || c.guardado) return
  c.alDia = false
  if (!c.rechazo) copias.delete(c.sessionId)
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
      if (c.error === sinGuardar) c.error = undefined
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

function fallar(c: CopiaEdicion, motivo: Motivo): false {
  c.fallo = c.error = motivo
  mostrar(c)
  return false
}

/** Lo que la persona puede hacer con un cambio que el servidor no aceptó (los topes, los de `edicionValida`, etapas.ts). */
function porQueNo(ed: Edicion, e: ErrorApi): Motivo {
  const frases = ed.subtitulos?.frases ?? []
  const larga = Math.max(0, ...frases.map((f) => f.palabras.length))
  if (frases.length > 500) return () => textos('linea').muchasLineas(frases.length)
  if (larga > 60) return () => textos('linea').lineaLarga(larga)
  if (frases.some((f) => !f.palabras.length)) return () => textos('linea').lineaVacia
  return () => (e.clave === 'estudio.edicionMala' ? textos('linea').valorNoVale : textoDe(e))
}

/**
 * Manda unos cambios sobre lo último guardado. Si el servidor no acepta lo que llevan (400 o 413), los parte en dos hasta
 * dar con el que sobra, lo quita y guarda los demás. Un fallo de otra clase lo lanza: lo que falte sigue pendiente.
 */
async function mandar(c: CopiaEdicion, cambios: CambioEdicion[]): Promise<void> {
  const nuevo = cambios.reduce((ed, fn) => fn(ed), c.leida ?? {})
  try {
    await api(`/api/sessions/${c.sessionId}/edicion`, nuevo)
    c.leida = nuevo
  } catch (e) {
    if (!(e instanceof ErrorApi && (e.status === 400 || e.status === 413))) throw e
    if (cambios.length > 1) {
      const mitad = cambios.length >> 1
      await mandar(c, cambios.slice(0, mitad))
      return mandar(c, cambios.slice(mitad))
    }
    c.rechazo = porQueNo(nuevo, e)
  }
  c.pendientes = c.pendientes.filter((p) => !cambios.includes(p))
}

/** Manda lo pendiente, y lo que llegue mientras si ya dejó de tocarse. */
async function enviar(c: CopiaEdicion): Promise<boolean> {
  // Un reintento lee siempre: desde el fallo, otro pudo guardar lo suyo, aunque un panel ya hubiera releído.
  if (c.fallo) c.alDia = false
  c.fallo = undefined
  let todo = true
  while (c.pendientes.length && c.espera === undefined) {
    // Una lectura en camino puede traer lo que acaba de guardar otro.
    if (c.lectura) await c.lectura
    if (!c.alDia) {
      c.apartados = false
      if (!(await leer(c))) {
        c.apartados = true
        c.actual = conPendientes(c)
        return fallar(c, sinGuardar)
      }
      mostrar(c)
    }
    if (c.sinVer) alMonitor(c)
    const enviados = [...c.pendientes]
    // Un rechazo de antes ya se vio si lo dijo un panel; el de ahora, todavía no.
    const visto = c.paneles.size && c.error === c.rechazo
    const antes = c.rechazo
    const { leida } = c
    c.rechazo = undefined
    try {
      await mandar(c, enviados)
    } catch (e) {
      c.rechazo ||= antes
      c.actual = conPendientes(c)
      // Pudo llegar o no, y otro puede guardar lo suyo: antes del siguiente se lee, y el monitor recibe el resultado.
      c.alDia = false
      c.sinVer = true
      // Lo que se cambió mientras y ya tocaba guardar aún no se ha intentado.
      if (c.pendientes.some((p) => !enviados.includes(p)) && c.espera === undefined) continue
      return fallar(c, () => (e instanceof ErrorApi && e.datos?.error ? textoDe(e) : textos('linea').noSePudoGuardar))
    }
    if (c.rechazo) {
      // Lo rechazado se quita también de la vista en vivo.
      todo = false
      c.actual = conPendientes(c)
      alMonitor(c)
    } else if (!visto) c.rechazo = antes
    if (c.error || c.rechazo) {
      c.error = c.rechazo
      mostrar(c)
    }
    if (c.leida !== leida) emitir('edicion', c.sessionId)
  }
  return todo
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

/** Hermit se va a cerrar: guarda ya lo de todos los hilos. `false` si algo no quedó guardado. */
export async function guardarEdiciones(): Promise<boolean> {
  const bien = await Promise.all([...copias.keys()].map(guardarEdicion))
  return bien.every(Boolean)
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
  const [error, setError] = useState<Motivo>()
  useIdioma()
  const yo = useRef<() => void>(undefined)

  useEffect(() => {
    const c = copiaDe(sessionId)
    let abierto = true
    const ver = () => {
      setEd(c.leida ? c.actual : null)
      if (!c.autor || !c.paneles.has(c.autor)) c.autor = ver
      setError(() => (c.autor === ver ? c.error : undefined))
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
  return { ed, error: error?.() ?? '', cambiar }
}

/** La persona ya vio por qué no se aceptó su cambio. */
export function rechazoVisto(sessionId: string | undefined) {
  const c = sessionId === undefined ? undefined : copias.get(sessionId)
  if (!c) return
  c.rechazo = undefined
  soltar(c)
  avisar()
}

/** Cómo va el guardado de la edición a mano de un hilo, y por qué falló o no se aceptó. Dibuja solo cuando cambia. */
export function useEstadoEdicion(sessionId: string | undefined) {
  const copia = () => (sessionId === undefined ? undefined : copias.get(sessionId))
  const estado = useSyncExternalStore(oir, (): EstadoGuardado => {
    const c = copia()
    return c?.guardado ? 'guardando' : c?.fallo ? 'error' : c?.pendientes.length ? 'pendiente' : 'guardado'
  })
  const fallo = useSyncExternalStore(oir, () => copia()?.fallo?.() ?? '')
  return { estado, fallo, rechazo: useSyncExternalStore(oir, () => copia()?.rechazo?.() ?? '') }
}
