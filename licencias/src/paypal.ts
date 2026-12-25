/**
 * El cobro con PayPal. PayPal manda: cada aviso (`POST /webhook/paypal`) y cada revisión vuelven a leer la suscripción o
 * la orden de su API, así que un aviso perdido o repetido solo cambia cuándo se entera Hermit. El mensual es una
 * suscripción (`paypal`) a un plan de su monto, que se crea la primera vez (`paypal_ids`).
 *
 * El anual es una orden de PayPal (`orden`) que se cobra una vez: no se renueva sola (estado `pagado`). Cada cobro de la
 * fila suma un año, y el cron avisa antes de que se acabe con un enlace para pagar el siguiente (`/renovar`), con la
 * misma clave. Lo cobrado de cada orden se guarda en `paypal_pagos`, así que un aviso repetido no suma dos veces. La
 * orden aprobada hay que cobrarla (`capture`): lo hace quien se entere primero, `/gracias` o el aviso.
 *
 * Del 24 al 28 de octubre de 2026 también se pudo pagar con Stripe; nadie llegó a pagar y se quitó. De entonces queda
 * la columna `stripe`, vacía.
 *
 * Las cuentas y los planes que abren estos cobros están en `licencias.ts`; el correo con la clave, en `correo.ts`.
 */
import { deUnaVez, type Env, type Estado, type Fila, Rechazo, rechazo } from './comun.ts'
import { bienvenida } from './correo.ts'
import { textos } from './textos.ts'

/** Lo que el cobro guarda de una suscripción o de los pagos del año. `hasta`: su próximo cobro o su fin, si se sabe. */
export interface Lectura {
  estado: Estado
  hasta?: string
}

/** Una suscripción de PayPal, con lo que se lee de ella. `approve` (en `links`) es adonde va el cliente. */
export interface SuscripcionPaypal {
  id: string
  status: string
  plan_id?: string
  custom_id?: string
  subscriber?: { email_address?: string }
  billing_info?: { next_billing_time?: string }
  links?: { rel: string; href: string }[]
}

/** Una orden de PayPal: `payer-action` (en `links`) es adonde va el cliente; `custom_id`, su fila. */
interface OrdenPaypal {
  id: string
  status: string
  links?: { rel: string; href: string }[]
  purchase_units?: {
    custom_id?: string
    payments?: {
      captures?: { status: string; amount: { value: string; currency_code: string }; create_time?: string }[]
    }
  }[]
}

/** Un aviso de PayPal: solo dice qué cambió. */
interface AvisoPaypal {
  event_type?: string
  resource?: {
    id?: string
    custom_id?: string
    billing_agreement_id?: string
    purchase_units?: { custom_id?: string }[]
    supplementary_data?: { related_ids?: { order_id?: string } }
  }
}

/** Un pago de un año pagado de una vez: lo cobrado de una orden de PayPal. */
export interface Pago {
  status: string
  transaction_amount: number
  currency_id: string
  date_approved?: string | null
}

const PAYPAL = { produccion: 'https://api-m.paypal.com', prueba: 'https://api-m.sandbox.paypal.com' }
/** Los pagos que valen: aprobados, o en reclamo mientras no se resuelva en contra (entonces pasan a `charged_back`). */
const VALEN = new Set(['approved', 'in_mediation'])
/** El estado de un cobro de PayPal, con el nombre que entiende `leerPagos`. */
const COBRO_PAYPAL: Record<string, string> = {
  COMPLETED: 'approved',
  PARTIALLY_REFUNDED: 'approved',
  PENDING: 'pending',
  REFUNDED: 'refunded',
  REVERSED: 'charged_back',
  DECLINED: 'rejected',
  FAILED: 'rejected'
}

/**
 * Lo que el botón de PayPal de la página necesita para abrirse ahí mismo: el client id (público por diseño, va en el
 * JavaScript de cualquier sitio que cobre con PayPal) y el plan mensual. El año sigue con su orden y su enlace.
 */
export async function configPaypal(env: Env) {
  const plan = await idPaypal(env, `${env.PAYPAL_MODO}:mensual:${env.MONEDA}:${Number(env.PRECIO_MENSUAL)}`)
  if (!plan || !env.PAYPAL_CLIENT_ID) throw rechazo(503, 'licencias.paypalNoDisponible')
  return { client_id: env.PAYPAL_CLIENT_ID, plan }
}

/** La página de PayPal en el idioma de la fila, sin dirección de envío, y de vuelta a `/gracias` al pagar o al salir. */
function experiencia(env: Env, f: Fila, accion: 'PAY_NOW' | 'SUBSCRIBE_NOW') {
  const vuelta = `${env.ORIGEN}/gracias?s=${f.id}`
  return {
    brand_name: 'Hermit',
    locale: textos(f.idioma).paypal.locale,
    shipping_preference: 'NO_SHIPPING',
    user_action: accion,
    return_url: vuelta,
    cancel_url: vuelta
  }
}

/** El enlace `rel` de lo que dio PayPal. */
export function enlacePaypal(links: { rel: string; href: string }[] | undefined, rel: string): string {
  const href = links?.find((l) => l.rel === rel)?.href
  if (!href) throw rechazo(502, 'licencias.paypalSinEnlace', rel)
  return href
}

/** La suscripción mensual en PayPal, al plan de su monto. Lleva la fila en `custom_id`. */
export async function suscripcionPaypal(env: Env, f: Fila): Promise<{ id: string; enlace: string }> {
  const s = await paypal<SuscripcionPaypal>(env, 'POST', '/v1/billing/subscriptions', {
    plan_id: await planPaypal(env, f.monto, f.moneda),
    custom_id: f.id,
    subscriber: { email_address: f.email },
    application_context: experiencia(env, f, 'SUBSCRIBE_NOW')
  })
  return { id: s.id, enlace: enlacePaypal(s.links, 'approve') }
}

/** Un año pagado de una vez: una orden de PayPal con la fila en `custom_id`, que se cobra cuando el cliente la aprueba. */
export async function ordenPaypal(env: Env, f: Fila): Promise<{ id: string; enlace: string }> {
  const o = await paypal<OrdenPaypal>(env, 'POST', '/v2/checkout/orders', {
    intent: 'CAPTURE',
    purchase_units: [
      {
        custom_id: f.id,
        description: textos(f.idioma).paypal.anual,
        soft_descriptor: 'HERMIT',
        amount: { currency_code: f.moneda, value: f.monto.toFixed(2) }
      }
    ],
    payment_source: { paypal: { experience_context: experiencia(env, f, 'PAY_NOW') } }
  })
  return { id: o.id, enlace: enlacePaypal(o.links, 'payer-action') }
}

/** El plan mensual de PayPal de `monto` en `moneda`, que se crea la primera vez (y el producto «Hermit», también una vez). */
export async function planPaypal(env: Env, monto: number, moneda: string): Promise<string> {
  const llave = `${env.PAYPAL_MODO}:mensual:${moneda}:${monto}`
  const plan = await idPaypal(env, llave)
  if (plan) return plan
  const deProducto = `${env.PAYPAL_MODO}:producto`
  const producto =
    (await idPaypal(env, deProducto)) ??
    (await guardarIdPaypal(
      env,
      deProducto,
      (
        await paypal<{ id: string }>(env, 'POST', '/v1/catalogs/products', {
          name: 'Hermit',
          type: 'SERVICE',
          category: 'SOFTWARE'
        })
      ).id
    ))
  const nuevo = await paypal<{ id: string }>(env, 'POST', '/v1/billing/plans', {
    product_id: producto,
    // El mismo plan para todos, en los dos idiomas.
    name: 'Hermit - plan mensual',
    status: 'ACTIVE',
    billing_cycles: [
      {
        frequency: { interval_unit: 'MONTH', interval_count: 1 },
        tenure_type: 'REGULAR',
        sequence: 1,
        total_cycles: 0,
        pricing_scheme: { fixed_price: { value: monto.toFixed(2), currency_code: moneda } }
      }
    ],
    // Un cobro que falla se reintenta; tras tres, PayPal la suspende (`paused`) y vale hasta lo pagado.
    payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 3 }
  })
  return guardarIdPaypal(env, llave, nuevo.id)
}

async function idPaypal(env: Env, llave: string): Promise<string | undefined> {
  return (await env.DB.prepare('SELECT id FROM paypal_ids WHERE llave = ?').bind(llave).first<{ id: string }>())?.id
}

/** Guarda el id, o se queda con el que otra petición guardó antes. */
async function guardarIdPaypal(env: Env, llave: string, id: string): Promise<string> {
  await env.DB.prepare('INSERT OR IGNORE INTO paypal_ids (llave, id) VALUES (?, ?)').bind(llave, id).run()
  return (await idPaypal(env, llave)) ?? id
}

/**
 * Un aviso de PayPal. Se comprueba con PayPal que es suyo, se contesta enseguida y luego se lee de su API lo que cambió:
 * la suscripción (sus cambios, y sus cobros con `billing_agreement_id`) o la orden del año (aprobada, que falta cobrar,
 * o su cobro, que trae la orden; uno sin ella, como un reembolso, vuelve a leer todas las de su fila).
 */
export async function webhookPaypal(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const texto = await req.text()
  if (!(await firmaDePaypal(req.headers, texto, env).catch(() => false)))
    return new Response('Firma inválida', { status: 401 })
  const a = JSON.parse(texto) as AvisoPaypal
  ctx.waitUntil(
    avisoPaypal(env, a).catch((e) => console.error('Aviso de PayPal', a.event_type, e instanceof Error ? e.message : e))
  )
  return new Response('ok')
}

async function avisoPaypal(env: Env, a: AvisoPaypal) {
  const tipo = a.event_type ?? ''
  const r = a.resource ?? {}
  const suscripcion = tipo.startsWith('BILLING.SUBSCRIPTION.') ? r.id : r.billing_agreement_id
  if (suscripcion) {
    const fila = await env.DB.prepare('SELECT * FROM licencias WHERE paypal = ?').bind(suscripcion).first<Fila>()
    if (fila) await refrescar(env, fila)
    return
  }
  const referencia = r.custom_id ?? r.purchase_units?.[0]?.custom_id
  const fila = referencia
    ? await env.DB.prepare('SELECT * FROM licencias WHERE id = ?').bind(referencia).first<Fila>()
    : null
  if (!fila || !deUnaVez(fila)) return
  const orden = tipo.startsWith('CHECKOUT.ORDER.') ? r.id : r.supplementary_data?.related_ids?.order_id
  const ordenes = orden
    ? [orden]
    : (
        await env.DB.prepare('SELECT orden FROM paypal_pagos WHERE licencia = ?').bind(fila.id).all<{ orden: string }>()
      ).results.map((p) => p.orden)
  await refrescar(env, fila, { ordenes })
}

/**
 * La firma de un aviso de PayPal la comprueba PayPal mismo, con el id del webhook. El aviso va tal cual llegó: vuelto a
 * escribir, cambiaría y no pasaría.
 */
async function firmaDePaypal(h: Headers, texto: string, env: Env): Promise<boolean> {
  if (!env.PAYPAL_WEBHOOK_ID) return false
  const datos = {
    auth_algo: h.get('paypal-auth-algo'),
    cert_url: h.get('paypal-cert-url'),
    transmission_id: h.get('paypal-transmission-id'),
    transmission_sig: h.get('paypal-transmission-sig'),
    transmission_time: h.get('paypal-transmission-time'),
    webhook_id: env.PAYPAL_WEBHOOK_ID
  }
  if (Object.values(datos).some((v) => !v)) return false
  const cuerpo = `${JSON.stringify(datos).slice(0, -1)},"webhook_event":${texto}}`
  return (
    (await paypal<{ verification_status?: string }>(env, 'POST', '/v1/notifications/verify-webhook-signature', cuerpo))
      .verification_status === 'SUCCESS'
  )
}

/**
 * Vuelve a leer la suscripción o los pagos del año pagado de una vez, y la guarda. `otros.ordenes`: las de PayPal que
 * trajo un aviso, por si no es la última orden de la fila.
 */
export async function refrescar(env: Env, fila: Fila, otros: { ordenes?: string[] } = {}): Promise<Fila> {
  if (deUnaVez(fila)) return guardarEstado(env, fila, leerPagos(await pagosDelAño(env, fila, otros), fila))
  if (fila.paypal)
    return guardarEstado(
      env,
      fila,
      leerPaypal(
        await paypal<SuscripcionPaypal>(env, 'GET', `/v1/billing/subscriptions/${encodeURIComponent(fila.paypal)}`)
      )
    )
  return fila
}

/** Una suscripción de PayPal, con los estados que entiende Hermit. */
export function leerPaypal(s: Pick<SuscripcionPaypal, 'status' | 'billing_info'>): Lectura {
  const estado: Estado =
    s.status === 'ACTIVE'
      ? 'authorized'
      : s.status === 'SUSPENDED'
        ? 'paused'
        : s.status === 'CANCELLED' || s.status === 'EXPIRED'
          ? 'cancelled'
          : 'pending'
  return { estado, hasta: estado === 'authorized' ? s.billing_info?.next_billing_time : undefined }
}

/** Los pagos de un año pagado de una vez: lo cobrado de sus órdenes de PayPal. `otros.ordenes`: las que trajo un aviso. */
async function pagosDelAño(
  env: Env,
  f: Fila,
  otros: { ordenes?: string[] }
): Promise<Pick<Pago, 'status' | 'transaction_amount' | 'currency_id' | 'date_approved'>[]> {
  for (const orden of new Set([f.orden, ...(otros.ordenes ?? [])])) if (orden) await cobrarOrden(env, f, orden)
  const { results } = await env.DB.prepare(
    'SELECT estado AS status, monto AS transaction_amount, moneda AS currency_id, aprobado AS date_approved FROM paypal_pagos WHERE licencia = ?'
  )
    .bind(f.id)
    .all<Pick<Pago, 'status' | 'transaction_amount' | 'currency_id' | 'date_approved'>>()
  return results
}

/**
 * Lee una orden de PayPal de la fila, la cobra si el cliente ya la aprobó (sin eso, PayPal no cobra nada) y guarda
 * cómo va su cobro. Una orden de otra fila no se toca.
 */
export async function cobrarOrden(env: Env, f: Fila, id: string) {
  const ruta = `/v2/checkout/orders/${encodeURIComponent(id)}`
  let o = await paypal<OrdenPaypal>(env, 'GET', ruta)
  if (o.purchase_units?.[0]?.custom_id !== f.id) return
  // Si `/gracias` y el aviso la cobran a la vez, la segunda recibe un 422: ya está cobrada, basta con leerla.
  if (o.status === 'APPROVED')
    o = await paypal<OrdenPaypal>(env, 'POST', `${ruta}/capture`, {}, { 'paypal-request-id': `cobro-${id}` }).catch(
      (e) => {
        if (!(e instanceof Rechazo) || e.status !== 422) throw e
        return paypal<OrdenPaypal>(env, 'GET', ruta)
      }
    )
  const c = o.purchase_units?.[0]?.payments?.captures?.[0]
  if (!c) return
  const estado = COBRO_PAYPAL[c.status] ?? c.status.toLowerCase()
  await env.DB.prepare(
    'INSERT INTO paypal_pagos (orden, licencia, estado, monto, moneda, aprobado) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (orden) DO UPDATE SET estado = excluded.estado, aprobado = excluded.aprobado'
  )
    .bind(
      id,
      f.id,
      estado,
      Number(c.amount.value),
      c.amount.currency_code,
      VALEN.has(estado) ? (c.create_time ?? new Date().toISOString()) : null
    )
    .run()
}

/**
 * Un año pagado de una vez, como lo guarda el cobro: cada pago que vale, en su moneda y de su monto, suma un año desde
 * que se aprobó, o desde que acaba lo ya pagado si se renovó antes. Sin ninguno que valga: reembolsado o con contracargo,
 * se acabó; si no, espera el pago.
 */
export function leerPagos(
  pagos: Pick<Pago, 'status' | 'transaction_amount' | 'currency_id' | 'date_approved'>[],
  f: Pick<Fila, 'monto' | 'moneda'>
): Lectura {
  const aprobados = pagos
    .filter(
      (p) => VALEN.has(p.status) && p.currency_id === f.moneda && p.transaction_amount >= f.monto && p.date_approved
    )
    .map((p) => Date.parse(p.date_approved!))
    .sort((a, b) => a - b)
  let fin = 0
  for (const aprobado of aprobados) {
    const d = new Date(Math.max(fin, aprobado))
    fin = d.setUTCFullYear(d.getUTCFullYear() + 1)
  }
  if (fin) return { estado: 'pagado', hasta: new Date(fin).toISOString() }
  return { estado: pagos.some((p) => p.status === 'refunded' || p.status === 'charged_back') ? 'cancelled' : 'pending' }
}

async function guardarEstado(env: Env, fila: Fila, l: Lectura): Promise<Fila> {
  const estado = l.estado
  const ahora = new Date().toISOString()
  const nueva: Fila = {
    ...fila,
    estado,
    // Lo pagado de una vez sale entero de sus pagos: uno reembolsado deja de contar.
    pagado_hasta: deUnaVez(fila) ? (l.hasta ?? null) : (l.hasta ?? fila.pagado_hasta),
    autorizada: fila.autorizada ?? (estado === 'authorized' || estado === 'pagado' ? ahora : null),
    revisada: ahora
  }
  // El primer pago: la clave por correo, una sola vez aunque el aviso y `/gracias` lleguen a la vez. Si el correo no
  // salió (Resend caído o sin llave), `autorizada` se suelta y el próximo chequeo la vuelve a intentar.
  if (!fila.autorizada && nueva.autorizada) {
    const r = await env.DB.prepare('UPDATE licencias SET autorizada = ? WHERE id = ? AND autorizada IS NULL')
      .bind(ahora, fila.id)
      .run()
    if (r.meta.changes) {
      const mandada = await bienvenida(env, nueva).catch(
        (e) => (console.error('Correo con la clave', e instanceof Error ? e.message : e), false)
      )
      if (!mandada) await env.DB.prepare('UPDATE licencias SET autorizada = NULL WHERE id = ?').bind(fila.id).run()
    }
  }
  await env.DB.prepare(
    'UPDATE licencias SET estado = ?, pagado_hasta = ?, autorizada = COALESCE(autorizada, ?), revisada = ? WHERE id = ?'
  )
    .bind(estado, nueva.pagado_hasta, nueva.autorizada, ahora, fila.id)
    .run()
  return nueva
}

/** El acceso a PayPal, que dura horas: se reusa mientras viva este Worker. */
let accesoPaypal: { token: string; vence: number; modo: string } | undefined

async function tokenPaypal(env: Env): Promise<string> {
  if (accesoPaypal?.modo === env.PAYPAL_MODO && Date.now() < accesoPaypal.vence) return accesoPaypal.token
  if (!env.PAYPAL_CLIENT_ID || !env.PAYPAL_SECRET)
    // texto-fijo: va al registro del Worker
    throw new Error(`Faltan las llaves de PayPal del modo ${env.PAYPAL_MODO}.`)
  const r = await fetch(`${PAYPAL[env.PAYPAL_MODO]}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_SECRET}`)}`,
      'content-type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  })
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number }
  // texto-fijo: va al registro del Worker
  if (!r.ok || !j.access_token) throw new Error(`PayPal no dio acceso: ${r.status}`)
  accesoPaypal = {
    token: j.access_token,
    vence: Date.now() + ((j.expires_in ?? 600) - 60) * 1000,
    modo: env.PAYPAL_MODO
  }
  return j.access_token
}

/** Una llamada a PayPal. `cuerpo` en texto va tal cual (el aviso que se comprueba); si no, en JSON. */
export async function paypal<T>(
  env: Env,
  metodo: string,
  ruta: string,
  cuerpo?: unknown,
  extra: Record<string, string> = {}
): Promise<T> {
  const r = await fetch(`${PAYPAL[env.PAYPAL_MODO]}${ruta}`, {
    method: metodo,
    headers: { authorization: `Bearer ${await tokenPaypal(env)}`, 'content-type': 'application/json', ...extra },
    body: cuerpo === undefined ? undefined : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)
  })
  // Cancelar contesta 204, sin cuerpo.
  const datos = (await r.json().catch(() => ({}))) as {
    name?: string
    message?: string
    details?: { issue?: string }[]
  }
  if (!r.ok) {
    // Solo el estado y el error: nada del cliente.
    console.error(
      'PayPal',
      metodo,
      ruta.replace(/\/[\w-]{12,}(?=\/|$)/g, '/…'),
      r.status,
      datos.name ?? '',
      datos.details?.[0]?.issue ?? ''
    )
    throw datos.message
      ? new Rechazo(r.status, datos.message)
      : rechazo(r.status, 'licencias.paypalRespondio', r.status)
  }
  return datos as T
}
