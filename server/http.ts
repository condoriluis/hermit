/**
 * Leer y contestar JSON en las rutas de `/api`.
 *
 * Todo cuerpo se lee con tope, contado mientras llega (con `content-length` o sin él):
 * - `cuerpo(req, esquema, { max })`: JSON comprobado con un esquema de zod; 1 MB si no se pide otro tope.
 * - `bytes(req, { max })`: el cuerpo crudo, en memoria.
 * - `guardarCuerpo(req, destino, { max })`: el cuerpo a disco sin cargarlo entero; si pasa el tope, borra lo escrito.
 *
 * Lo que pasa del tope es `ErrorHttp(413)`, con el texto de siempre o el `aviso` que pide la ruta; un JSON mal escrito
 * o con otra forma, `ErrorHttp(400)`. La ruta no los atrapa: `responderError`, en `server/index.ts`, los contesta con
 * su estado, y cualquier otro error sigue en 500.
 */
import { createWriteStream, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { mensaje } from '../shared/errores.ts'

/** El tope de un cuerpo JSON cuando la ruta no pide otro. */
export const MAX_JSON = 1024 * 1024

/** Un error que se contesta con su estado HTTP en vez de 500. */
export class ErrorHttp extends Error {
  readonly status: number
  constructor(status: number, texto: string) {
    super(texto)
    this.name = 'ErrorHttp'
    this.status = status
  }
}

/**
 * Contesta el error de una ruta: `ErrorHttp` con su estado, lo demás con 500. Siempre `{ error }`.
 *
 * Si el cuerpo aún está llegando, la respuesta sale entera ya, pero no se acaba hasta descartar lo que falta (#330): con
 * `Connection: close`, acabarla cierra la conexión, y quien manda todo antes de leer (`urllib`, el de los scripts de las
 * skills) recibía un corte en vez del error.
 */
export function responderError(res: ServerResponse, error: unknown): true {
  const status = error instanceof ErrorHttp ? error.status : 500
  const datos = { error: mensaje(error) }
  const { req } = res
  if (!req || req.complete || req.destroyed) return json(res, status, datos)
  const texto = JSON.stringify(datos)
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(texto) })
  res.write(texto)
  const acabar = () => res.end()
  req.once('end', acabar).once('close', acabar).resume()
  return true
}

/** Los mensajes de zod en español, salvo los que el esquema ya trae escritos. */
const EN_ESPANOL = z.locales.es().localeError

const UNIDADES = [
  ['GB', 1024 ** 3],
  ['MB', 1024 ** 2],
  ['KB', 1024]
] as const

/** El tope en la unidad más grande que cabe: «2 GB», «1 MB», «512 KB». */
function legible(max: number): string {
  for (const [unidad, tamano] of UNIDADES) if (max >= tamano) return `${Math.round(max / tamano)} ${unidad}`
  return `${max} bytes`
}

/** El tope de una lectura y, si la ruta lo quiere, el texto de su 413 en vez del de siempre. */
type Tope = { max: number; aviso?: string }

const demasiadoGrande = ({ max, aviso }: Tope) =>
  new ErrorHttp(413, aviso ?? `Es demasiado grande: el límite es de ${legible(max)}.`)

/**
 * Los trozos del cuerpo, contados al llegar. Si pasan del tope, o lo anuncia `content-length`, corta con 413. Al cortar
 * no destruye la petición: lo que falta se descarta, y el cliente lee el 413 en vez de un corte de la conexión.
 */
async function* contados(req: IncomingMessage, tope: Tope): AsyncGenerator<Buffer> {
  if (Number(req.headers['content-length'] ?? 0) > tope.max) throw demasiadoGrande(tope)
  let recibidos = 0
  try {
    for await (const trozo of req.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
      recibidos += trozo.length
      if (recibidos > tope.max) throw demasiadoGrande(tope)
      yield trozo
    }
  } finally {
    req.resume()
  }
}

/** El cuerpo crudo. Sin tope se lee entero como antes: solo lo hace el `cuerpo<T>` sin esquema, hasta la fase 5.7. */
export async function bytes(req: IncomingMessage, tope?: Tope): Promise<Buffer> {
  const trozos: Buffer[] = []
  for await (const trozo of tope ? contados(req, tope) : req) trozos.push(trozo as Buffer)
  return Buffer.concat(trozos)
}

/** Escribe el cuerpo en `destino` a medida que llega. Si falla o pasa de `max`, no deja el archivo a medias. */
export async function guardarCuerpo(req: IncomingMessage, destino: string, tope: Tope): Promise<void> {
  const archivo = createWriteStream(destino)
  try {
    await pipeline(contados(req, tope), archivo)
  } catch (error) {
    // El archivo se abre sin esperar, y puede aparecer después del error: se borra cuando ya está cerrado.
    if (!archivo.closed) await new Promise((cerrado) => archivo.once('close', cerrado))
    rmSync(destino, { force: true })
    throw error
  }
}

/**
 * El cuerpo JSON, comprobado con `esquema`. Sin cuerpo es `{}`, que también pasa por el esquema. Une los bytes antes
 * de leerlos: una letra con acento puede quedar partida entre dos trozos.
 *
 * Sin esquema (`cuerpo<T>(req)`) es la lectura de antes, sin tope ni comprobación: queda hasta la fase 5.7 y no debe
 * usarse en código nuevo (lo vigila un test en `server/http.test.ts`).
 */
export async function cuerpo<T>(req: IncomingMessage): Promise<T>
export async function cuerpo<E extends z.ZodType>(
  req: IncomingMessage,
  esquema: E,
  opciones?: { max?: number }
): Promise<z.output<E>>
export async function cuerpo(req: IncomingMessage, esquema?: z.ZodType, { max = MAX_JSON } = {}): Promise<unknown> {
  if (!esquema) {
    const texto = (await bytes(req)).toString('utf8')
    return texto ? JSON.parse(texto) : {}
  }
  const texto = (await bytes(req, { max })).toString('utf8')
  let datos: unknown
  try {
    datos = texto ? JSON.parse(texto) : {}
  } catch {
    throw new ErrorHttp(400, 'JSON inválido')
  }
  const leido = esquema.safeParse(datos, { error: EN_ESPANOL })
  if (leido.success) return leido.data
  const [fallo] = leido.error.issues
  throw new ErrorHttp(400, `${fallo.path.join('.') || 'cuerpo'}: ${fallo.message}`)
}

export function json(res: ServerResponse, status: number, datos: unknown): true {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(datos))
  return true
}
