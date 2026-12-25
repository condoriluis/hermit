/*
 * Archivos del servidor: subirlos (`/api/upload`) y armar la URL con que la web los pide (`…/archivo?ruta=`). Lo hacían
 * a mano 5 y 15 archivos de `web/src/` (Spec 3); aquí queda una sola vez, con las mismas URL de siempre.
 */
import { subirArchivo } from './api'
import { textos } from './textos/index.ts'

/**
 * Cómo contestó el servidor a una subida: `path` es dónde quedó el archivo (sin él, no hay nada que mandarle al agente)
 * y `error`, su texto. Cada uno viene solo si el servidor mandó texto.
 */
export type ResultadoSubida = { ok: boolean; status: number; path?: string; error?: string }

const texto = (v: unknown) => (typeof v === 'string' ? v : undefined)

/**
 * Sube `archivo` a `/api/upload` con el nombre `nombre` (`wav`: el servidor lo convierte a WAV, para la voz). No lanza
 * por una respuesta mala: devuelve lo que dijo el servidor y cada quien decide su texto de error. Una respuesta que no
 * es JSON cuenta como sin `path` ni `error`. Un `ok` sin `path` es un fallo para quien llama. Si el servidor no responde, `fetch` lanza como siempre.
 */
export async function subir(archivo: File, nombre: string, opciones: { wav?: boolean } = {}): Promise<ResultadoSubida> {
  const { ok, status, datos } = await subirArchivo<{ path: unknown }>(
    `/api/upload?name=${encodeURIComponent(nombre)}${opciones.wav ? '&wav' : ''}`,
    archivo
  )
  return { ok, status, path: texto(datos?.path), error: texto(datos?.error) }
}

/**
 * Lo mismo, pero devuelve la ruta o lanza «No se pudo subir «nombre»: …». Sin ruta no se manda nada: el agente
 * recibiría "undefined" como archivo.
 */
export async function subirRuta(archivo: File, nombre: string, opciones: { wav?: boolean } = {}): Promise<string> {
  const r = await subir(archivo, nombre, opciones)
  if (!r.ok || r.path === undefined) {
    const t = textos('marco')
    throw new Error(r.error === undefined ? t.noSubidoEstado(nombre, r.status) : t.noSubido(nombre, r.error))
  }
  return r.path
}

/**
 * Lo que se añade a la URL de un archivo, en este orden. `t` va tal cual (quien lo pide lo redondea si hace falta): es
 * el sello que fuerza a recargar cuando el archivo cambia. `previa` pide la miniatura; `descarga`, bajarlo con ese nombre.
 */
export type OpcionesArchivo = { previa?: boolean; t?: number; descarga?: string }

function url(base: string, ruta: string, { previa, t, descarga }: OpcionesArchivo): string {
  let u = `${base}/archivo?ruta=${encodeURIComponent(ruta)}`
  if (previa) u += '&previa'
  if (t !== undefined) u += `&t=${t}`
  if (descarga !== undefined) u += `&descarga=${encodeURIComponent(descarga)}`
  return u
}

/** Un archivo de las piezas (Mis videos, imágenes, publicaciones…): `/api/piezas/archivo`. */
export const urlPieza = (ruta: string, opciones: OpcionesArchivo = {}) => url('/api/piezas', ruta, opciones)

/** Un archivo de la carpeta de un hilo: `/api/sessions/<id>/archivo`. */
export const urlSesion = (sessionId: string, ruta: string, opciones: OpcionesArchivo = {}) =>
  url(`/api/sessions/${sessionId}`, ruta, opciones)

/** El nombre de un archivo sin su carpeta ni su extensión: `out/redes/1-uno.mp4` → `1-uno`. */
export const nombreDeArchivo = (ruta: string) => ruta.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '')

/** Cómo se nombra el proyecto en la API: por el hilo (`sesion`) o por el video terminado (`ruta`, desde «Mis videos»), y
 *  cuál de sus videos (`video`) si tiene varios. */
export type Donde = { sesion?: string; ruta?: string; video?: string }
export const params = (d: Donde & Record<string, string | undefined>) =>
  new URLSearchParams(Object.entries(d).filter((e): e is [string, string] => !!e[1])).toString()
