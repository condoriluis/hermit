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
 *
 * Un error que lee la persona se lanza con `falla(409, 'espacio', 'ocupado')`: sale en el idioma de la app y con su `clave`.
 */
import { createWriteStream, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { type Dicho, ErrorConClave, errorDe } from '../shared/errores.ts'
import { idioma } from '../shared/idioma.ts'
import type { Clave, Datos } from '../shared/textos/diccionarios.ts'
import { type Areas, dicho, textos } from './textos/index.ts'

/** El tope de un cuerpo JSON cuando la ruta no pide otro. */
export const MAX_JSON = 1024 * 1024

/** Un error que se contesta con su estado HTTP en vez de 500. */
export class ErrorHttp extends ErrorConClave {
  readonly status: number
  constructor(status: number, texto: string, dicho?: Dicho) {
    super(texto, dicho)
    this.name = 'ErrorHttp'
    this.status = status
  }
}

/**
 * El error de un área (`server/textos/<area>/`), con los datos que pide su frase: `throw falla(409, 'espacio', 'ocupado')`.
 * Un área, una clave o un dato que no son los suyos no pasan `npm run typecheck`.
 */
export function falla<A extends keyof Areas, C extends Clave<Areas[A]['es']>>(
  status: number,
  area: A,
  clave: C,
  ...datos: Datos<Areas[A]['es'][C]>
): ErrorHttp {
  const { texto, ...suyo } = dicho(area, clave, ...datos)
  return new ErrorHttp(status, texto, suyo)
}

/** Contesta el error de una ruta: `ErrorHttp` con su estado, lo demás con 500. `{ error }`, con `clave` y `datos` si los trae. */
export function responderError(res: ServerResponse, error: unknown): true {
  const status = error instanceof ErrorHttp ? error.status : 500
  return json(res, status, errorDe(error))
}

/** Los mensajes de zod, salvo los que el esquema ya trae: esos van como función (`{ error: () => textos(…).x }`). */
const DE_ZOD = { es: z.locales.es().localeError, en: z.locales.en().localeError }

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

// Los de un cuerpo mal hecho van sin `clave`: nadie los guarda ni los compara, y se contestan como siempre.
const demasiadoGrande = ({ max, aviso }: Tope) =>
  new ErrorHttp(413, aviso ?? textos('base').demasiadoGrande(legible(max)))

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

/** El cuerpo crudo, en memoria. */
export async function bytes(req: IncomingMessage, tope: Tope): Promise<Buffer> {
  const trozos: Buffer[] = []
  for await (const trozo of contados(req, tope)) trozos.push(trozo)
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
 * No hay otra forma de leer un cuerpo: sin esquema o sin tope, o a mano, lo para un test (`server/http.test.ts`).
 */
export async function cuerpo<E extends z.ZodType>(
  req: IncomingMessage,
  esquema: E,
  { max = MAX_JSON }: { max?: number } = {}
): Promise<z.output<E>> {
  const texto = (await bytes(req, { max })).toString('utf8')
  let datos: unknown
  try {
    datos = texto ? JSON.parse(texto) : {}
  } catch {
    throw new ErrorHttp(400, textos('base').jsonInvalido)
  }
  const leido = esquema.safeParse(datos, { error: idioma() === 'en' ? DE_ZOD.en : DE_ZOD.es })
  if (leido.success) return leido.data
  const [fallo] = leido.error.issues
  throw new ErrorHttp(400, `${fallo.path.join('.') || textos('base').cuerpo}: ${fallo.message}`)
}

/** Si la petición trae un cuerpo que todavía está llegando. */
const llegando = (req: IncomingMessage | undefined) =>
  !!req &&
  !req.complete &&
  !req.destroyed &&
  (Number(req.headers['content-length'] ?? 0) > 0 || 'transfer-encoding' in req.headers)

/**
 * Contesta JSON.
 *
 * Si el cuerpo aún está llegando (la ruta se negó antes de leerlo, o a medias), la respuesta sale entera ya, pero no se
 * acaba hasta descartar lo que falta (#330): con `Connection: close`, acabarla cierra la conexión, y quien manda todo
 * antes de leer (`urllib`, el de los scripts de las skills) recibía un corte en vez de la respuesta.
 */
export function json(res: ServerResponse, status: number, datos: unknown): true {
  const { req } = res
  const texto = JSON.stringify(datos)
  if (!llegando(req)) {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(texto)
    return true
  }
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(texto) })
  res.write(texto)
  const acabar = () => res.end()
  req.once('end', acabar).once('close', acabar).resume()
  return true
}
