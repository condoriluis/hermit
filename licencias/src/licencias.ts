/**
 * Las cuentas, los planes y la clave de Hermit. Hermit es gratis: el apoyo mensual o anual es opcional y quita el
 * recordatorio de la app. La página (myhermit.vercel.app) suscribe desde el navegador (`POST /suscribir`, que da el
 * enlace de pago de PayPal) y, pagada, `/gracias` enseña la clave y el instalador; la clave llega también por correo. La
 * app crea una cuenta gratis con su `equipo` (`plan: 'gratis'`, que da una de plan `cuenta`) para entrar a la comunidad;
 * su clave solo llega por correo (`unirse`).
 * Al abrir y cada pocas horas, Hermit pregunta cómo va su clave (`POST /licencia`). La respuesta va firmada con `FIRMA`
 * (Ed25519): Hermit la guarda y, sin internet, vale hasta su `hasta` sin que se pueda alargar a mano.
 * En D1, `licencias` (una por suscripción o lugar gratis) y `equipos` (las computadoras de cada clave, `EQUIPOS` como
 * mucho). El cobro mismo, con PayPal, está en `paypal.ts`.
 *
 * El apoyo cuesta lo mismo para todos (`PRECIO_MENSUAL` o `PRECIO_ANUAL`). Las `FUNDADORES` primeras personas que apoyan
 * son fundadoras (`fundador`) para siempre: más beneficios que quien llega después. Cada suscripción conserva el monto
 * y la moneda con que se creó: las nuevas, en `MONEDA`.
 * Cuando Hermit se vendía, las primeras personas se unieron gratis de por vida (plan `gratis`, `GRATIS` como mucho): son
 * fundadoras como las primeras que apoyan (`esFundador`) y no tienen el recordatorio. Ya no se dan.
 *
 * Un cobro recurrente: suscribirse
 * exige aceptar el cobro automático y los términos (se guarda cuándo y qué versión), cancelar da un folio, y el cron de
 * cada mañana avisa por correo (Resend) al menos 5 días antes de cada cobro. El año pagado de una vez no tiene cobro
 * automático: se aceptan sus términos y el pago único.
 *
 * La clave: su forma (`CLAVE`, `EQUIPO`, `letras`), hasta cuándo abre (`vigencia`), quién es fundadora para siempre
 * (`esFundador`) y si quien pregunta apoya hoy (`apoya`).
 */
import {
  type Cuenta,
  cuerpo,
  cupo,
  DIA,
  deUnaVez,
  type Env,
  type Fila,
  iguales,
  json,
  type Plan,
  Rechazo
} from './comun.ts'
import { bienvenida, correo, fecha, IDIOMA } from './correo.ts'
import {
  cobrarOrden,
  ordenPaypal,
  paypal,
  planPaypal,
  refrescar,
  type SuscripcionPaypal,
  suscripcionPaypal
} from './paypal.ts'

/** Sin internet, Hermit sigue abierta hasta una semana desde la última respuesta. */
const SIN_CONEXION = 7 * DIA
/** 32 letras y números sin los que se confunden (0, 1, I, O). */
const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const CLAVE = /^HERMIT(-[2-9A-HJ-NP-Z]{4}){4}$/
export const EQUIPO = /^[\w-]{8,64}$/
/**
 * Si una fila de `licencias` hace fundadora a su correo, para siempre: un apoyo de los primeros que se llegó a pagar, o
 * un lugar gratis de por vida que sigue en pie. `t` es el nombre de la tabla en la consulta.
 */
export function esFundador(t: string) {
  return `((${t}.fundador = 1 AND ${t}.autorizada IS NOT NULL) OR (${t}.plan = 'gratis' AND ${t}.estado = 'gratis'))`
}
/**
 * Si quien pregunta apoya hoy: la app manda su clave y su computadora (`x-hermit-clave`, `x-hermit-equipo`), y la clave
 * es de un apoyo vigente (mensual, anual o un lugar gratis de por vida), en esa computadora.
 */
export async function apoya(req: Request, env: Env): Promise<boolean> {
  const clave = (req.headers.get('x-hermit-clave') ?? '').replace(/\s+/g, '').toUpperCase()
  const equipo = req.headers.get('x-hermit-equipo') ?? ''
  if (!CLAVE.test(clave) || !EQUIPO.test(equipo)) return false
  const f = await env.DB.prepare(
    "SELECT l.estado, l.pagado_hasta FROM licencias l JOIN equipos e ON e.clave = l.clave WHERE l.clave = ? AND e.equipo = ? AND l.plan IN ('mensual', 'anual', 'gratis')"
  )
    .bind(clave, equipo)
    .first<Pick<Fila, 'estado' | 'pagado_hasta'>>()
  return !!f && vigencia(f, Date.now()).activa
}

/**
 * Si abre Hermit y hasta cuándo, sin volver a preguntar. Autorizada, abre mientras PayPal la mantenga así
 * (reintentan los cobros que fallan y la cancela si no puede); cancelada, en pausa o pagada de una vez, hasta el fin de
 * lo pagado. Un lugar gratis abre siempre.
 */
export function vigencia(f: Pick<Fila, 'estado' | 'pagado_hasta'>, ahora: number): { activa: boolean; hasta: number } {
  const pagado = f.pagado_hasta ? Date.parse(f.pagado_hasta) : 0
  if (f.estado === 'authorized' || f.estado === 'gratis') return { activa: true, hasta: ahora + SIN_CONEXION }
  if (pagado > ahora) return { activa: true, hasta: Math.min(pagado, ahora + SIN_CONEXION) }
  return { activa: false, hasta: ahora }
}

/** `n` letras y números al azar de `ALFABETO` (5 bits cada uno). */
export function letras(n: number): string {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ALFABETO[b % 32]).join('')
}

type Tarifas = Pick<Env, 'FUNDADORES' | 'FUNDADORES_HASTA' | 'PRECIO_MENSUAL' | 'PRECIO_ANUAL' | 'MONEDA'>

/** Cada cuánto se vuelve a leer de PayPal una suscripción al revisarla; pendiente, casi siempre (esperan el pago). */
const REVISAR = 6 * 3600_000
export const REVISAR_PENDIENTE = 10_000
/** Las computadoras que pueden usar una clave a la vez: las que preguntaron en los últimos `VISTO`. */
const EQUIPOS = 2
const VISTO = 30 * DIA
/** Las cuentas gratis que se piden (o se vuelven a pedir) desde una misma conexión en un día. */
const CUENTAS_AL_DIA = 5
/** Los pagos que una conexión puede abrir al día (cada uno puede crear una suscripción u orden en PayPal). */
const PAGOS_AL_DIA = 20
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** La versión de los términos que acepta el cliente: la fecha de su «Última actualización» (myhermit.vercel.app/terminos). */
const TERMINOS = /^\d{4}-\d{2}-\d{2}$/
/** Se avisa del cobro cuando faltan esto o menos días: el cron corre cada mañana, así que el aviso llega con 6 o 7. */
const AVISO = 7 * DIA

/** El precio de hoy. Las suscripciones de prueba y las cuentas gratis no cuentan: solo las pagadas de verdad y los lugares gratis de por vida. */
export async function precios(env: Env) {
  const c = await env.DB.prepare(
    `SELECT COUNT(CASE WHEN autorizada IS NOT NULL AND fundador = 1 THEN 1 END) AS fundadores,
            COUNT(CASE WHEN julianday(pagado_hasta) > julianday('now') THEN 1 END) AS apoyan
     FROM licencias WHERE plan IN ('mensual', 'anual') AND modo = 'produccion'`
  ).first<Cuenta>()
  return tarifa(c ?? { fundadores: 0, apoyan: 0 }, env)
}

/** El precio, el mismo para todos. `quedan`: los lugares de fundador que quedan; `apoyan`, para las metas del roadmap. */
export function tarifa(c: Cuenta, env: Tarifas, ahora = Date.now()) {
  const abierto = !env.FUNDADORES_HASTA || ahora < Date.parse(env.FUNDADORES_HASTA)
  return {
    quedan: abierto ? Math.max(0, Number(env.FUNDADORES) - c.fundadores) : 0,
    mensual: Number(env.PRECIO_MENSUAL),
    anual: Number(env.PRECIO_ANUAL),
    moneda: env.MONEDA,
    apoyan: c.apoyan
  }
}

/**
 * Crea la suscripción mensual en PayPal, o la orden del año, pendiente de pago, y da el enlace donde el cliente paga. Desde la página, sin `equipo`, nada más: la clave se ve en `/gracias` cuando se confirma el pago, nunca antes, porque cualquiera puede
 * escribir el correo de otro. Desde la app de antes, con su `equipo`, también la clave, que espera el pago. Con `plan`
 * `gratis`, una cuenta gratis (solo desde la app): la clave, ya activa.
 */
export async function suscribir(env: Env, c: Record<string, unknown>, desde: string): Promise<Response> {
  const email = String(c.email ?? '')
    .trim()
    .toLowerCase()
  if (!EMAIL.test(email) || email.length > 254) throw new Rechazo(400, 'Escribe un correo válido.')
  const plan: Plan = c.plan === 'gratis' ? 'gratis' : c.plan === 'anual' ? 'anual' : 'mensual'
  const equipo = c.equipo === undefined && plan !== 'gratis' ? undefined : equipoDe(c)
  // El consentimiento expreso de los términos y, si se paga, del cobro automático (Ley N.º 453, Bolivia), con la versión aceptada.
  // La versión publicada la manda la página (`TERMINOS` en landing/lib/cobro.ts); la app no la fija y no manda ninguna, así
  // que vale el día en que aceptó. Una versión vieja se sigue aceptando: solo se comprueba que sea una fecha.
  const acepto = new Date().toISOString()
  const terminos = String(c.terminos ?? '') || acepto.slice(0, 10)
  if (c.acepto !== true || !TERMINOS.test(terminos))
    throw new Rechazo(
      400,
      plan === 'gratis'
        ? 'Para unirte, acepta los términos.'
        : 'Para suscribirte, acepta el cobro automático y los términos.'
    )
  if (plan === 'gratis') return unirse(env, email, equipo!, acepto, terminos, desde, c.porCorreo === true)
  if (!(await cupo(env, desde, 'pago', PAGOS_AL_DIA)))
    throw new Rechazo(429, 'Desde esta conexión ya se hicieron muchos pagos hoy. Prueba mañana.')
  // Con una ya pagada, otra cobraría dos veces; con un lugar gratis de por vida, no hace falta. Con una cuenta, sí se apoya.
  await sinOtra(env, email, true)
  const p = await precios(env)
  // Un doble clic, o volver a abrir el pago: la misma suscripción pendiente de la última hora, si sigue en la moneda de hoy.
  const previa = await env.DB.prepare(
    "SELECT * FROM licencias WHERE email = ? AND plan = ? AND moneda = ? AND estado = 'pending' AND enlace IS NOT NULL AND (paypal IS NOT NULL OR orden IS NOT NULL) AND creada > ? ORDER BY creada DESC LIMIT 1"
  )
    .bind(email, plan, p.moneda, new Date(Date.now() - 3600_000).toISOString())
    .first<Fila>()
  if (previa) {
    await env.DB.prepare('UPDATE licencias SET acepto = ?, terminos = ? WHERE id = ?')
      .bind(acepto, terminos, previa.id)
      .run()
    return json(equipo ? { clave: previa.clave, enlace: previa.enlace } : { enlace: previa.enlace })
  }

  const fila = await crearPendiente(env, email, plan, p, acepto, terminos)
  // Dónde se paga y en qué columna queda: la orden del año o la suscripción mensual.
  let abierto: { columna: 'orden' | 'paypal'; id: string; enlace: string }
  try {
    abierto =
      plan === 'anual'
        ? { columna: 'orden', ...(await ordenPaypal(env, fila)) }
        : { columna: 'paypal', ...(await suscripcionPaypal(env, fila)) }
  } catch (error) {
    await env.DB.prepare('DELETE FROM licencias WHERE id = ?').bind(fila.id).run()
    throw error instanceof Rechazo
      ? new Rechazo(502, 'PayPal no pudo abrir el pago. Revisa tu correo e intenta otra vez.')
      : error
  }
  await env.DB.prepare(`UPDATE licencias SET ${abierto.columna} = ?, enlace = ?, revisada = ? WHERE id = ?`)
    .bind(abierto.id, abierto.enlace ?? null, new Date().toISOString(), fila.id)
    .run()
  if (!equipo) return json({ enlace: abierto.enlace })
  await recordarEquipo(env, fila.clave, equipo, Date.now())
  return json({ clave: fila.clave, enlace: abierto.enlace })
}

/** La fila `pending` de un apoyo por PayPal, antes de abrir su cobro (orden del año o suscripción mensual). */
async function crearPendiente(
  env: Env,
  email: string,
  plan: 'mensual' | 'anual',
  p: Awaited<ReturnType<typeof precios>>,
  acepto: string,
  terminos: string
): Promise<Fila> {
  const fila: Fila = {
    id: crypto.randomUUID(),
    clave: nuevaClave(),
    email,
    plan,
    monto: plan === 'anual' ? p.anual : p.mensual,
    moneda: p.moneda,
    fundador: p.quedan > 0 ? 1 : 0,
    enlace: null,
    estado: 'pending',
    pagado_hasta: null,
    autorizada: null,
    creada: acepto,
    revisada: null,
    acepto,
    terminos,
    folio: null,
    cancelada: null,
    avisado_para: null,
    modo: env.PAYPAL_MODO,
    paypal: null,
    orden: null
  }
  await env.DB.prepare(
    'INSERT INTO licencias (id, clave, email, plan, monto, moneda, fundador, estado, creada, acepto, terminos, modo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      fila.id,
      fila.clave,
      email,
      plan,
      fila.monto,
      fila.moneda,
      fila.fundador,
      fila.estado,
      fila.creada,
      acepto,
      terminos,
      fila.modo
    )
    .run()
  return fila
}

/**
 * Registra la suscripción mensual que el botón de PayPal de la página acaba de aprobar: la fila queda pendiente y la
 * clave se da en `/gracias` cuando PayPal la confirme, igual que con el enlace. Antes se comprueba en PayPal que sea
 * nuestro plan y que no esté cancelada ni vencida; si ya estaba registrada (un reintento del botón), la misma fila.
 */
export async function suscripcion(env: Env, c: Record<string, unknown>, desde: string): Promise<Response> {
  const email = String(c.email ?? '')
    .trim()
    .toLowerCase()
  if (!EMAIL.test(email) || email.length > 254) throw new Rechazo(400, 'Escribe un correo válido.')
  const acepto = new Date().toISOString()
  const terminos = String(c.terminos ?? '') || acepto.slice(0, 10)
  if (c.acepto !== true || !TERMINOS.test(terminos))
    throw new Rechazo(400, 'Para suscribirte, acepta el cobro automático y los términos.')
  const id = String(c.suscripcion ?? '')
  if (!/^I-[A-Z0-9]+$/i.test(id)) throw new Rechazo(400, 'Suscripción inválida.')
  if (!(await cupo(env, desde, 'pago', PAGOS_AL_DIA)))
    throw new Rechazo(429, 'Desde esta conexión ya se hicieron muchos pagos hoy. Prueba mañana.')
  const ya = await env.DB.prepare('SELECT id FROM licencias WHERE paypal = ?').bind(id).first<{ id: string }>()
  if (ya) return json({ id: ya.id })
  // Si ya hay un apoyo activo con ese correo no se registra otra: la recién aprobada se cancela en PayPal para que no
  // cobre todos los meses sin fila que la respalde.
  try {
    await sinOtra(env, email, true)
  } catch (error) {
    await paypal(env, 'POST', `/v1/billing/subscriptions/${id}/cancel`, {
      reason: 'Ya tiene otra suscripción de Hermit'
    }).catch(() => {})
    throw error
  }
  const p = await precios(env)
  const s = await paypal<SuscripcionPaypal>(env, 'GET', `/v1/billing/subscriptions/${id}`)
  if (s.plan_id !== (await planPaypal(env, p.mensual, p.moneda)))
    throw new Rechazo(400, 'Esa suscripción no es del plan de Hermit.')
  if (s.status !== 'ACTIVE' && s.status !== 'APPROVAL_PENDING')
    throw new Rechazo(400, 'Esa suscripción ya no está vigente. Vuelve a pagarla desde la página.')
  const pagador = s.subscriber?.email_address?.trim().toLowerCase()
  if (pagador && pagador !== email) throw new Rechazo(400, 'La suscripción está a nombre de otro correo.')
  const fila = await crearPendiente(env, email, 'mensual', p, acepto, terminos)
  await env.DB.prepare('UPDATE licencias SET paypal = ?, revisada = ? WHERE id = ?')
    .bind(id, new Date().toISOString(), fila.id)
    .run()
  return json({ id: fila.id })
}

/**
 * Abre el pago del año siguiente de un año pagado de una vez: la misma fila y la misma clave. Antes guarda lo cobrado
 * de la orden que deja de ser la última. Da adónde ir a pagar.
 */
export async function renovar(env: Env, f: Fila): Promise<string> {
  if (f.orden) await cobrarOrden(env, f, f.orden)
  const o = await ordenPaypal(env, f)
  await env.DB.prepare('UPDATE licencias SET orden = ?, enlace = ? WHERE id = ?').bind(o.id, o.enlace, f.id).run()
  return o.enlace
}

/**
 * Una cuenta gratis, para la comunidad, activa desde ya. Su clave solo va al correo: así cada cuenta es de un correo
 * de verdad, y quien escribe uno ajeno no entra. Pedirla otra vez la vuelve a mandar. La misma computadora (reinstaló
 * Hermit) recupera la suya, y también un lugar gratis de por vida que ya tuviera. `desde` (su conexión) pide pocas al
 * día. La app de antes no manda `porCorreo` y espera la clave: se le dice dónde escribirla.
 */
async function unirse(
  env: Env,
  email: string,
  equipo: string,
  acepto: string,
  terminos: string,
  desde: string,
  porCorreo: boolean
): Promise<Response> {
  const suya = await env.DB.prepare(
    "SELECT l.clave FROM licencias l JOIN equipos e ON e.clave = l.clave WHERE e.equipo = ? AND l.estado = 'gratis' LIMIT 1"
  )
    .bind(equipo)
    .first<{ clave: string }>()
  if (suya) return json({ clave: suya.clave })
  if (!(await cupo(env, desde, 'cuenta', CUENTAS_AL_DIA)))
    throw new Rechazo(429, 'Desde esta conexión ya se pidieron muchas cuentas hoy. Prueba mañana.')
  let clave = (
    await env.DB.prepare(
      "SELECT clave FROM licencias WHERE email = ? AND plan = 'cuenta' AND estado = 'gratis' LIMIT 1"
    )
      .bind(email)
      .first<{ clave: string }>()
  )?.clave
  const nueva = !clave
  if (nueva) {
    await sinOtra(env, email, false)
    clave = nuevaClave()
  }
  // El correo va antes de guardar: si no sale, no queda una cuenta con una clave que nadie recibió.
  const enviada = await correo(env, email, 'Tu cuenta de Hermit', [
    'Hola:',
    'Ya tienes tu cuenta de Hermit: con ella entras a la comunidad. Hermit es gratis y lo seguirá siendo.',
    `Tu clave es ${clave}. Escríbela en Hermit para entrar, y guárdala: con ella entras desde otra computadora (dos a la vez). También queda en Opciones de Hermit.`,
    'Hermit trabaja con tu propia cuenta de IA (Claude, ChatGPT, Gemini, Devin y más), que pagas aparte a su proveedor. Si tienes dudas, responde a este correo.'
  ]).catch((e) => (console.error('Correo de la cuenta', e instanceof Error ? e.message : e), false))
  if (!enviada) throw new Rechazo(502, 'No pudimos mandarte el correo con tu clave. Prueba en un rato.')
  if (nueva)
    await env.DB.prepare(
      `INSERT INTO licencias (id, clave, email, plan, monto, fundador, estado, autorizada, creada, acepto, terminos, modo)
       VALUES (?, ?, ?, 'cuenta', 0, 0, 'gratis', ?, ?, ?, ?, ?)`
    )
      .bind(crypto.randomUUID(), clave, email, acepto, acepto, acepto, terminos, env.PAYPAL_MODO)
      .run()
  if (!porCorreo)
    throw new Rechazo(409, `Te mandamos tu clave a ${email}. Escríbela en Opciones de Hermit, en «Ya apoyo».`)
  return json({ enviada: true })
}

/**
 * Un correo con un apoyo activo (también un año pagado que no se acaba) o con un lugar gratis de por vida no se
 * suscribe ni se une otra vez. Con una cuenta gratis, sí apoya (`apoyar`), pero no abre otra cuenta.
 */
async function sinOtra(env: Env, email: string, apoyar: boolean) {
  const { results } = await env.DB.prepare(
    "SELECT plan, estado FROM licencias WHERE email = ? AND (estado IN ('authorized', 'gratis') OR (estado = 'pagado' AND julianday(pagado_hasta) > julianday('now')))"
  )
    .bind(email)
    .all<Pick<Fila, 'plan' | 'estado'>>()
  if (results.some((f) => f.plan === 'gratis'))
    throw new Rechazo(
      409,
      'Ese correo ya tiene Hermit gratis de por vida. Usa su clave: está en Opciones de Hermit, en la computadora donde te uniste.'
    )
  if (results.some((f) => f.estado === 'authorized' || f.estado === 'pagado'))
    throw new Rechazo(
      409,
      'Ya hay un apoyo activo con ese correo. Usa su clave: te la mandamos por correo y está en Opciones de Hermit.'
    )
  if (!apoyar && results.length)
    throw new Rechazo(
      409,
      'Ese correo ya tiene una cuenta de Hermit. Su clave te llegó por correo, en «Tu cuenta de Hermit».'
    )
}

/** Si la clave sigue activa en esta computadora, firmado. Lee la suscripción o los pagos de PayPal si hace rato que no. */
export async function licencia(env: Env, c: Record<string, unknown>): Promise<Response> {
  const equipo = equipoDe(c)
  let fila = await porClave(env, c.clave)
  const ahora = Date.now()
  const revisada = fila.revisada ? Date.parse(fila.revisada) : 0
  // Si PayPal no contesta, vale lo último que dijo.
  if ((fila.paypal || deUnaVez(fila)) && ahora - revisada > (fila.estado === 'pending' ? REVISAR_PENDIENTE : REVISAR))
    fila = await refrescar(env, fila).catch(() => fila)
  if (!(await recordarEquipo(env, fila.clave, equipo, ahora)))
    throw new Rechazo(
      409,
      `Esta clave ya se usa en ${EQUIPOS} computadoras. Si cambiaste de computadora, escríbenos y la liberamos.`
    )
  return firmada(env, fila, equipo, ahora)
}

/** Cancela la suscripción en PayPal. Lo ya pagado sigue valiendo hasta su fecha. */
export async function cancelar(env: Env, c: Record<string, unknown>): Promise<Response> {
  const equipo = equipoDe(c)
  let fila = await porClave(env, c.clave)
  if (fila.paypal && fila.estado !== 'cancelled') {
    // Un 422 de PayPal es casi siempre que ya estaba cancelada (desde la cuenta del cliente, o tras cobros rechazados):
    // basta con volver a leerla.
    const yaEstaba = (e: unknown) => {
      if (!(e instanceof Rechazo) || e.status !== 422) throw e
    }
    await paypal(env, 'POST', `/v1/billing/subscriptions/${encodeURIComponent(fila.paypal)}/cancel`, {
      reason: 'Cancelada desde Hermit'
    }).catch(yaEstaba)
    fila = await refrescar(env, fila)
    if (fila.estado !== 'cancelled')
      throw new Rechazo(502, 'PayPal no pudo cancelar la suscripción. Intenta otra vez en un momento.')
  }
  // El comprobante de la cancelación (Profeco pide dar un folio), una sola vez.
  if (fila.estado === 'cancelled' && !fila.folio) {
    fila = { ...fila, folio: `C-${letras(8)}`, cancelada: new Date().toISOString() }
    await env.DB.prepare('UPDATE licencias SET folio = ?, cancelada = ? WHERE id = ?')
      .bind(fila.folio, fila.cancelada, fila.id)
      .run()
    const hasta =
      fila.pagado_hasta && Date.parse(fila.pagado_hasta) > Date.now()
        ? ` Hermit sigue abierta hasta el ${fecha(fila.pagado_hasta)}, lo que ya pagaste.`
        : ''
    await correo(env, fila.email, `Cancelaste tu suscripción a Hermit · folio ${fila.folio}`, [
      'Hola:',
      `Cancelamos tu suscripción a Hermit. Tu folio de cancelación es ${fila.folio}. PayPal ya no te hará más cobros.${hasta}`,
      'Si no fuiste tú, responde a este correo.'
    ]).catch((e) => console.error('Correo de cancelación', e instanceof Error ? e.message : e))
  }
  return firmada(env, fila, equipo, Date.now())
}

/**
 * Adónde se va a pagar desde Hermit: con un año pagado de una vez, el pago del año siguiente. La tarjeta de la
 * suscripción mensual se cambia en la cuenta de PayPal del cliente.
 */
export async function pago(env: Env, c: Record<string, unknown>): Promise<Response> {
  const equipo = equipoDe(c)
  const fila = await porClave(env, c.clave)
  if (!deUnaVez(fila) || fila.estado !== 'pagado')
    throw new Rechazo(400, 'Esta suscripción se paga con PayPal: cambia tu tarjeta desde tu cuenta de PayPal.')
  if (!(await recordarEquipo(env, fila.clave, equipo, Date.now())))
    throw new Rechazo(
      409,
      `Esta clave ya se usa en ${EQUIPOS} computadoras. Si cambiaste de computadora, escríbenos y la liberamos.`
    )
  return json({ enlace: await renovar(env, fila) })
}

/**
 * Un apoyo cobrado a mano —el QR de Bolivia, tras ver el comprobante en la banca— con la llave `PUBLICAR`
 * (`scripts/apoyo.mjs`). Queda como pagado de una vez (`pagado` hasta `pagado_hasta`, sin cobro solo); si el correo ya
 * tiene uno, se le suma el periodo. La clave sale por el correo de siempre y también en la respuesta, por si hay que
 * dársela a mano.
 */
export async function apoyoManual(req: Request, env: Env): Promise<Response> {
  if (!env.PUBLICAR || !iguales(req.headers.get('authorization') ?? '', `Bearer ${env.PUBLICAR}`))
    throw new Rechazo(401, 'No autorizado.')
  const c = await cuerpo(req)
  const email = String(c.email ?? '')
    .trim()
    .toLowerCase()
  if (!EMAIL.test(email) || email.length > 254) throw new Rechazo(400, 'Falta un correo válido.')
  if (c.plan !== 'mensual' && c.plan !== 'anual') throw new Rechazo(400, 'El plan es «mensual» o «anual».')
  const plan = c.plan as 'mensual' | 'anual'
  const meses = plan === 'anual' ? 12 : 1
  const suma = (base: Date) => {
    const d = new Date(base)
    d.setMonth(d.getMonth() + meses)
    return d.toISOString()
  }
  const ahora = new Date()
  const { results } = await env.DB.prepare('SELECT * FROM licencias WHERE email = ?').bind(email).all<Fila>()
  const pagado = results.find((f) => f.estado === 'pagado')
  const vivo = results.find((f) => f.estado === 'authorized')
  if (vivo && !pagado)
    throw new Rechazo(
      409,
      'Ese correo ya tiene un apoyo de PayPal que se renueva solo: no se le suma otro pago a mano.'
    )
  const terminos = TERMINOS.test(String(c.terminos ?? '')) ? String(c.terminos) : '2026-11-07'

  // Renovar el que ya tiene: el periodo se suma desde donde quedó (o desde hoy si ya venció).
  if (pagado) {
    const base =
      pagado.pagado_hasta && Date.parse(pagado.pagado_hasta) > ahora.getTime() ? new Date(pagado.pagado_hasta) : ahora
    const hasta = suma(base)
    const p = await precios(env)
    const fila = {
      ...pagado,
      plan,
      monto: plan === 'anual' ? p.anual : p.mensual,
      moneda: p.moneda,
      pagado_hasta: hasta,
      revisada: ahora.toISOString()
    }
    await env.DB.prepare(
      'UPDATE licencias SET plan = ?, monto = ?, moneda = ?, pagado_hasta = ?, revisada = ? WHERE id = ?'
    )
      .bind(plan, fila.monto, fila.moneda, hasta, fila.revisada, pagado.id)
      .run()
    const correoOk = await bienvenida(env, fila, 'manual').catch(
      (e) => (console.error('Correo con la clave', e instanceof Error ? e.message : e), false)
    )
    return json({ clave: fila.clave, email, plan, pagadaHasta: hasta, correo: correoOk })
  }

  await sinOtra(env, email, true)
  const p = await precios(env)
  const fila: Fila = {
    id: crypto.randomUUID(),
    clave: nuevaClave(),
    email,
    plan,
    monto: plan === 'anual' ? p.anual : p.mensual,
    moneda: p.moneda,
    fundador: p.quedan > 0 ? 1 : 0,
    enlace: null,
    estado: 'pagado',
    pagado_hasta: suma(ahora),
    autorizada: ahora.toISOString(),
    creada: ahora.toISOString(),
    revisada: ahora.toISOString(),
    acepto: ahora.toISOString(),
    terminos,
    folio: null,
    cancelada: null,
    avisado_para: null,
    modo: env.PAYPAL_MODO,
    paypal: null,
    orden: null
  }
  await env.DB.prepare(
    'INSERT INTO licencias (id, clave, email, plan, monto, moneda, fundador, estado, pagado_hasta, autorizada, creada, revisada, acepto, terminos, modo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      fila.id,
      fila.clave,
      email,
      plan,
      fila.monto,
      fila.moneda,
      fila.fundador,
      fila.estado,
      fila.pagado_hasta,
      fila.autorizada,
      fila.creada,
      fila.revisada,
      fila.acepto,
      fila.terminos,
      fila.modo
    )
    .run()
  const correoOk = await bienvenida(env, fila, 'manual').catch(
    (e) => (console.error('Correo con la clave', e instanceof Error ? e.message : e), false)
  )
  return json({ clave: fila.clave, email, plan, pagadaHasta: fila.pagado_hasta, correo: correoOk })
}

/** Lo que guarda Hermit: `datos` tal cual se firmó (un JSON en texto) y su firma. */
async function firmada(env: Env, f: Fila, equipo: string, ahora: number): Promise<Response> {
  const { activa, hasta } = vigencia(f, ahora)
  // Fundador para siempre: un apoyo de su correo que entró entre los primeros y se llegó a pagar, o su lugar gratis de por vida.
  const fundador = !!(await env.DB.prepare(`SELECT 1 FROM licencias l WHERE l.email = ? AND ${esFundador('l')} LIMIT 1`)
    .bind(f.email)
    .first())
  const datos = JSON.stringify({
    clave: f.clave,
    equipo,
    email: f.email,
    plan: f.plan,
    monto: f.monto,
    estado: f.estado,
    activa,
    pagadaHasta: f.pagado_hasta ?? undefined,
    hasta: new Date(hasta).toISOString(),
    emitido: new Date(ahora).toISOString(),
    enlace: f.estado === 'pending' ? (f.enlace ?? undefined) : undefined,
    folio: f.folio ?? undefined,
    fundador: fundador || undefined
  })
  const llave = await crypto.subtle.importKey('pkcs8', base64(env.FIRMA), { name: 'Ed25519' }, false, ['sign'])
  const firma = await crypto.subtle.sign({ name: 'Ed25519' }, llave, new TextEncoder().encode(datos))
  return json({ datos, firma: btoa(String.fromCharCode(...new Uint8Array(firma))) })
}

/** Guarda que esta computadora usa la clave. `false` si ya la usan `EQUIPOS` otras. */
async function recordarEquipo(env: Env, clave: string, equipo: string, ahora: number): Promise<boolean> {
  const otros = await env.DB.prepare('SELECT COUNT(*) AS n FROM equipos WHERE clave = ? AND equipo != ? AND visto > ?')
    .bind(clave, equipo, new Date(ahora - VISTO).toISOString())
    .first<{ n: number }>()
  if ((otros?.n ?? 0) >= EQUIPOS) return false
  await env.DB.prepare(
    'INSERT INTO equipos (clave, equipo, visto) VALUES (?, ?, ?) ON CONFLICT (clave, equipo) DO UPDATE SET visto = excluded.visto'
  )
    .bind(clave, equipo, new Date(ahora).toISOString())
    .run()
  return true
}

async function porClave(env: Env, valor: unknown): Promise<Fila> {
  const clave = String(valor ?? '')
    .replace(/\s+/g, '')
    .toUpperCase()
  const fila = CLAVE.test(clave)
    ? await env.DB.prepare('SELECT * FROM licencias WHERE clave = ?').bind(clave).first<Fila>()
    : null
  if (!fila) throw new Rechazo(404, 'No encontramos esa clave. Revisa que esté bien escrita.')
  return fila
}

function equipoDe(c: Record<string, unknown>): string {
  const equipo = String(c.equipo ?? '')
  if (!EQUIPO.test(equipo)) throw new Rechazo(400, 'Falta el identificador de esta computadora.')
  return equipo
}

/** `HERMIT-XXXX-XXXX-XXXX-XXXX`: 80 bits al azar. */
function nuevaClave(): string {
  return `HERMIT-${letras(16).match(/.{4}/g)!.join('-')}`
}

function base64(texto: string): Uint8Array {
  return Uint8Array.from(atob(texto), (c) => c.charCodeAt(0))
}

/**
 * El aviso de cada cobro que viene (LFPC art. 76 Bis VIII: al menos 5 días naturales antes de cada renovación) y, de un
 * año pagado de una vez, de que se acaba, con el enlace para pagar el siguiente. Antes de avisar se vuelve a leer: si se
 * canceló, cambió la fecha o ya se renovó, no se avisa de algo que no va a pasar.
 */
export async function avisarCobros(env: Env, ahora = Date.now()) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM licencias WHERE estado IN ('authorized', 'pagado') AND pagado_hasta IS NOT NULL AND (avisado_para IS NULL OR avisado_para != pagado_hasta)"
  ).all<Fila>()
  for (const vieja of results) {
    if (!faltaAvisar(vieja, ahora)) continue
    const f = await refrescar(env, vieja).catch(() => null)
    if (!f || !faltaAvisar(f, ahora)) continue
    const cada = f.plan === 'anual' ? 'anual' : 'mensual'
    const enviado = await (f.estado === 'pagado'
      ? correo(env, f.email, `Tu año de Hermit se acaba el ${fecha(f.pagado_hasta!)}`, [
          'Hola:',
          `Tu año de apoyo a Hermit se acaba el ${fecha(f.pagado_hasta!)}. No se renueva solo: no te vamos a cobrar nada.`,
          `Si quieres seguir apoyando, paga el año siguiente (${f.monto.toLocaleString(IDIOMA)} ${f.moneda}, IVA incluido) con PayPal: ${env.ORIGEN}/renovar?s=${f.id}. Tu clave es la misma y el año nuevo empieza cuando se acabe este.`,
          'También lo renuevas desde Hermit: Opciones, Apoyo, «Renovar». Si tienes dudas, responde a este correo.'
        ])
      : correo(env, f.email, `Tu próximo cobro de Hermit: ${fecha(f.pagado_hasta!)}`, [
          'Hola:',
          `El ${fecha(f.pagado_hasta!)} PayPal te cobrará ${f.monto.toLocaleString(IDIOMA)} ${f.moneda} (IVA incluido) por tu suscripción ${cada} a Hermit.`,
          'Si no quieres que se renueve, cancélala antes de esa fecha en Hermit: Opciones, Suscripción, «Cancelar suscripción». También puedes responder a este correo o escribirnos por WhatsApp. Lo ya pagado sigue valiendo hasta su fecha.'
        ])
    ).catch((e) => (console.error('Aviso de cobro', e instanceof Error ? e.message : e), false))
    if (enviado)
      await env.DB.prepare('UPDATE licencias SET avisado_para = ? WHERE id = ?').bind(f.pagado_hasta, f.id).run()
  }
}

/** Si el próximo cobro de esta suscripción (o el fin del año pagado de una vez) ya está a `AVISO` o menos y aún no se le avisó. */
export function faltaAvisar(f: Pick<Fila, 'estado' | 'pagado_hasta' | 'avisado_para'>, ahora: number): boolean {
  if ((f.estado !== 'authorized' && f.estado !== 'pagado') || !f.pagado_hasta || f.avisado_para === f.pagado_hasta)
    return false
  const cobro = Date.parse(f.pagado_hasta)
  return cobro > ahora && cobro - ahora <= AVISO
}
