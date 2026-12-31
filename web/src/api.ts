import { textos } from './textos/index.ts'

/** El error de `api`, con el estado HTTP: 401 en la comunidad es que falta la cuenta gratis (`Licencia.tsx`). */
export class ErrorApi extends Error {
  constructor(
    mensaje: string,
    readonly status: number,
    readonly datos?: Record<string, unknown>
  ) {
    super(mensaje)
  }

  /** Qué error es, para compararlo (`espacio.ocupado`): el texto cambia de idioma. Falta si el servidor no la dio. */
  get clave() {
    return typeof this.datos?.clave === 'string' ? this.datos.clave : undefined
  }
}

/** La `clave` de `ErrorApi` cuando el servidor, de antes y sin reiniciar, no conoce la ruta. */
export const RUTA_DESCONOCIDA = 'base.rutaDesconocida'

/** Quien le pregunta al usuario si sigue, cuando el servidor pide confirmar (`AvisoVideos.tsx`). */
let preguntar: ((aviso: string) => Promise<boolean>) | undefined
export const alPreguntar = (f: typeof preguntar) => void (preguntar = f)

/**
 * Si el servidor se está levantando otra vez (tras «Reiniciar backend» o una caída, scripts/start.mjs), `fetch` falla
 * sin respuesta, «Failed to fetch». Lo que solo lee se vuelve a pedir durante unos 15 s; lo que cambia algo no, porque
 * pudo haber llegado.
 */
async function pedir(path: string, body?: unknown): Promise<Response> {
  for (let i = 0; ; i++) {
    try {
      return await fetch(
        path,
        body === undefined
          ? undefined
          : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      )
    } catch {
      if (body !== undefined || i >= 10) throw new Error(textos('base').sinHermit)
      await new Promise((r) => setTimeout(r, 1500))
    }
  }
}

export async function api<T = unknown>(path: string, body?: unknown): Promise<T> {
  const res = await pedir(path, body)
  // Sin JSON es que el servidor no conoce la ruta: casi siempre, un cambio en server/ que aún no se ha reiniciado. Vite
  // contesta esas rutas con la página (200, HTML) o con un 404.
  const data = await res.json().catch(() => {
    const desconocida = res.status === 404 || res.headers.get('content-type')?.includes('text/html')
    if (desconocida) throw new ErrorApi(textos('base').rutaDesconocida, res.status, { clave: RUTA_DESCONOCIDA })
    throw new Error(textos('base').respondio(res.status))
  })
  // Con un error vacío, quien llamó no enseña nada y el texto sigue en el campo: decir que no, no es un fallo.
  if (data.confirmar && preguntar) {
    if (await preguntar(data.error)) return api<T>(path, { ...(body as object), masDeDos: true })
    throw new ErrorApi('', res.status)
  }
  if (!res.ok) throw new ErrorApi(data.error ?? res.statusText, res.status, data)
  return data
}

/** Lo que el navegador deja mandar con la página cerrándose, en total (64 KiB), con un margen. */
const TOPE_AL_SALIR = 60_000
let alSalir = 0

/**
 * Manda algo sin esperar lo que conteste, y llega aunque la página se esté cerrando (`pagehide`). Va una sola vez, y nadie
 * se entera si falla: solo para lo que el servidor acaba haciendo por su cuenta, o lo que se puede perder diciéndolo. Da
 * `false` si no cabe: va como un pedido normal, que la página puede cortar al cerrarse.
 */
export function avisarAlSalir(path: string, body: unknown): boolean {
  const cuerpo = JSON.stringify(body)
  const bytes = new TextEncoder().encode(cuerpo).length
  const cabe = alSalir + bytes <= TOPE_AL_SALIR
  if (cabe) alSalir += bytes
  void fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: cuerpo,
    ...(cabe ? { keepalive: true } : {})
  })
    .catch(() => {})
    .finally(() => {
      if (cabe) alSalir -= bytes
    })
  return cabe
}

/** Cómo contestó el servidor a una subida. Sin `datos` si no mandó JSON: cada quien pone su texto. */
export type RespuestaSubida<T> = { ok: boolean; status: number; datos?: Partial<T> & { error?: string } }

/**
 * Sube un archivo tal cual, de cuerpo del pedido, y lee el JSON que contesta. No lanza por una respuesta mala: la
 * devuelve con su `ok` y su `status`. Va una sola vez, sin los reintentos de `pedir`, porque pudo haber llegado; si no
 * hay respuesta, lanza lo que lance `fetch`. Sin `tipo`, el navegador manda el del archivo.
 */
export async function subirArchivo<T>(path: string, archivo: Blob, tipo?: string): Promise<RespuestaSubida<T>> {
  const res = await fetch(path, {
    method: 'POST',
    ...(tipo ? { headers: { 'content-type': tipo } } : {}),
    body: archivo
  })
  const datos = await res.json().catch(() => undefined)
  return { ok: res.ok, status: res.status, datos: datos ?? undefined }
}

/** Lo que se le puede pedir a una bajada: saltarse la caché o poder cortarla. */
type OpcionesBajada = Pick<RequestInit, 'cache' | 'signal'>

/**
 * Baja un archivo entero, como blob, texto, bytes (`buffer`) o lo que dice su JSON. Tampoco reintenta. Con una respuesta
 * mala lanza `ErrorApi` con su estado; si no hay respuesta, o el JSON no lo es (la página en vez del archivo), lanza lo
 * que lance `fetch`.
 */
export async function bajarArchivo(url: string, como: 'blob', opciones?: OpcionesBajada): Promise<Blob>
export async function bajarArchivo(url: string, como: 'texto', opciones?: OpcionesBajada): Promise<string>
export async function bajarArchivo(url: string, como: 'buffer', opciones?: OpcionesBajada): Promise<ArrayBuffer>
export async function bajarArchivo<T>(url: string, como: 'json', opciones?: OpcionesBajada): Promise<T>
export async function bajarArchivo(url: string, como: 'blob' | 'texto' | 'buffer' | 'json', opciones?: OpcionesBajada) {
  const res = await fetch(url, opciones)
  if (!res.ok) throw new ErrorApi(textos('base').respondio(res.status), res.status)
  if (como === 'json') return res.json()
  if (como === 'buffer') return res.arrayBuffer()
  return como === 'blob' ? res.blob() : res.text()
}
