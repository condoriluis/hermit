/**
 * La base común del Worker del cobro (`index.ts` es la entrada): el `Env`, las filas de `licencias`, el día, el rechazo
 * con su estado, la llave del creador, el cupo del día y las respuestas en JSON. También lo que usan a la vez el cobro,
 * los correos y las páginas: si una fila es de un año pagado de una vez (`deUnaVez`) y el texto escapado para HTML
 * (`escapar`). La usan todos los módulos de `src/`; ninguno importa `index.ts`, que los importa a ellos.
 */
import { type ClaveError, type DatosError, type DichoError, fraseError, type Idioma } from './textos.ts'

export interface Env {
  DB: D1Database
  DESCARGAS: R2Bucket
  /** La llave de `npm run publicar`. */
  PUBLICAR?: string
  /** `prueba` cobra en el sandbox de PayPal; `produccion`, de verdad. Las llaves son las de la app de PayPal de ese modo. */
  PAYPAL_MODO: 'prueba' | 'produccion'
  PAYPAL_CLIENT_ID?: string
  PAYPAL_SECRET?: string
  /** El id del webhook de esa app: con él, PayPal confirma que un aviso es suyo. */
  PAYPAL_WEBHOOK_ID?: string
  /** La llave privada Ed25519 en PKCS8 y base64. */
  FIRMA: string
  /** La dirección de este Worker, para la página a la que vuelve el cliente tras pagar. */
  ORIGEN: string
  PRECIO_MENSUAL: number
  PRECIO_ANUAL: number
  /** La moneda de esos precios, con su código de PayPal. */
  MONEDA: string
  /** Los lugares gratis de por vida que se dieron cuando Hermit se vendía: ya no se dan. */
  GRATIS: number
  /** Las primeras personas que apoyan, fundadoras (hasta `FUNDADORES_HASTA` si se pone, una fecha ISO). */
  FUNDADORES: number
  FUNDADORES_HASTA?: string
  /** Para los correos (avisos de cobro y folios). Sin ella, se usa la cuenta de Gmail de abajo; sin ninguna, no se mandan. */
  RESEND_API_KEY?: string
  /** De quién salen por Resend (`Hermit <avisos@TU-DOMINIO-VERIFICADO>`, dominio verificado en Resend). */
  CORREO_DE: string
  CORREO_RESPUESTA: string
  /** Plan B de los correos: la Gmail API con la cuenta de soporte, por OAuth2 (los mismos secretos del backend de BotFlow). */
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  GOOGLE_REFRESH_TOKEN?: string
  /** La cuenta Gmail que los manda: `Hermit <esa-cuenta>`. */
  GOOGLE_EMAIL_ADDRESS?: string
  /**
   * Las llaves de Deepgram de Hermit para el dictado de quien apoya (`dictado.ts`): `DEEPGRAM_API_KEY` y, si hay más,
   * `DEEPGRAM_API_KEY_2`, `_3`… (con rol Admin u Owner, que dejan leer el saldo). `DICTADO_MINUTOS` es el tope de cada
   * quien al día (30 si no se pone) y `DICTADO_SALDO_MINIMO`, el saldo en dólares por debajo del que una llave se da
   * por agotada (0.05 si no se pone).
   */
  DEEPGRAM_API_KEY?: string
  DICTADO_MINUTOS?: string
  DICTADO_SALDO_MINIMO?: string
}

/** `gratis`: un lugar gratis de por vida, de cuando Hermit se vendía; `cuenta`: una cuenta gratis, sin apoyo. */
export type Plan = 'mensual' | 'anual' | 'gratis' | 'cuenta'
/**
 * `gratis` para un lugar gratis de por vida o una cuenta (para quitárselos, `cancelled`) y `pagado` para un año pagado
 * de una vez, que vale hasta `pagado_hasta` sin renovarse.
 */
export type Estado = 'pending' | 'authorized' | 'paused' | 'cancelled' | 'gratis' | 'pagado'

export interface Fila {
  id: string
  clave: string
  email: string
  plan: Plan
  monto: number
  /** La moneda de `monto`, con su código de PayPal: la de `MONEDA` al crearse. */
  moneda: string
  fundador: number
  enlace: string | null
  estado: Estado
  pagado_hasta: string | null
  autorizada: string | null
  creada: string
  revisada: string | null
  acepto: string | null
  terminos: string | null
  folio: string | null
  cancelada: string | null
  avisado_para: string | null
  /** El `PAYPAL_MODO` con que se creó. */
  modo: string
  /** La suscripción mensual de PayPal. */
  paypal: string | null
  /** Un año pagado de una vez con PayPal: la última orden que se abrió para ella. */
  orden: string | null
  /** El idioma de sus correos y sus páginas (migración 0015): el de quien la creó. */
  idioma: string
}

/** Cuántos se han unido: los lugares gratis tomados y las suscripciones pagadas alguna vez (de ellas, las de fundador). */
export interface Cuenta {
  fundadores: number
  /** Las que apoyan hoy: pagadas y sin vencer, aunque ya cancelaran. */
  apoyan: number
}

export const DIA = 24 * 3600_000
export class Rechazo extends Error {
  status: number
  /** Qué error es, para decirlo en otro idioma. Sin él, lo que dijo PayPal: va tal cual. */
  dicho?: DichoError
  constructor(status: number, mensaje: string, dicho?: DichoError) {
    super(mensaje)
    this.status = status
    this.dicho = dicho
  }
}

/** Un `Rechazo` con uno de los errores de `textos.ts` y sus datos: `throw rechazo(409, 'licencias.muchasComputadoras', 2)`. */
export function rechazo<C extends ClaveError>(status: number, clave: C, ...datos: DatosError<C>): Rechazo {
  const dicho = { clave, datos }
  return new Rechazo(status, fraseError(dicho), dicho)
}

/**
 * Lo que se contesta de un rechazo: su frase, en el idioma que dijo quien pide o, si no lo dijo, en español, y siempre su
 * `clave` (y sus `datos`, si lleva). Una app de antes solo lee `error`.
 */
export function errorDe({ message, dicho }: Rechazo, idioma?: Idioma) {
  if (!dicho) return { error: message }
  const { clave, datos } = dicho
  return { error: fraseError(dicho, idioma), clave, ...(datos.length ? { datos } : {}) }
}

/** La llave de publicar: la del creador. Con ella, siempre la última versión. */
export const conLlave = (req: Request, env: Env) =>
  !!env.PUBLICAR && iguales(req.headers.get('authorization') ?? '', `Bearer ${env.PUBLICAR}`)
export const delCreador = (req: Request, env: Env) => conLlave(req, env)

/**
 * Anota algo que `quien` hizo (`tipo`) si en el último día lleva menos de `max`: contar y anotar es un solo paso, así
 * que varias peticiones a la vez no se lo saltan, y borrar lo hecho no lo devuelve (migración 0012).
 */
export const CUPO =
  'INSERT INTO cupos (quien, tipo, creado) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM cupos WHERE quien = ?1 AND tipo = ?2 AND creado > ?4) < ?5'

export async function cupo(env: Env, quien: string, tipo: string, max: number): Promise<boolean> {
  const ahora = Date.now()
  const r = await env.DB.prepare(CUPO)
    .bind(quien, tipo, new Date(ahora).toISOString(), new Date(ahora - DIA).toISOString(), max)
    .run()
  return r.meta.changes > 0
}

/** Compara sin cortar en la primera diferencia: el tiempo no dice cuánto se acertó. */
export function iguales(a: string, b: string): boolean {
  let distinta = a.length ^ b.length
  for (let i = 0; i < a.length; i++) distinta |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0)
  return distinta === 0
}

export async function cuerpo(req: Request): Promise<Record<string, unknown>> {
  const c = await req.json().catch(() => null)
  if (!c || typeof c !== 'object') throw rechazo(400, 'licencias.peticionInvalida')
  return c as Record<string, unknown>
}

export function json(datos: unknown, status = 200, cabeceras: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(datos), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...cabeceras }
  })
}

/** Un año pagado de una vez con PayPal: no se renueva solo. */
export const deUnaVez = (f: Pick<Fila, 'orden'>) => !!f.orden

export function escapar(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
