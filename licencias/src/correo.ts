/**
 * Los correos del cobro: la clave al confirmarse el primer pago (`bienvenida`), los avisos de cobro, la cuenta gratis y
 * la cancelación. Salen por Resend o, si falla o no hay llave, por la Gmail API de la cuenta de soporte, con la misma
 * plantilla y el pie de quién vende (`PROVEEDOR`). Las fechas y las cifras, en el idioma de la app (`IDIOMA`).
 */
import { type Env, escapar, type Fila } from './comun.ts'

/** Quién vende, al pie de cada correo (Ley N.º 453, de Bolivia): su nombre, domicilio y contacto están en los términos de la página, no aquí. */
/** El idioma de las fechas y cifras de los correos: el mismo que la app (`shared/idioma.ts`). */
export const IDIOMA = 'es-419'
const PROVEEDOR = 'Hermit, de luchodev · Quién vende, su domicilio y su contacto: https://myhermit.vercel.app/terminos'

/** La clave y cómo empezar, al confirmarse el primer pago. `manual`: cobrado a mano (QR), no por PayPal. */
export function bienvenida(env: Env, f: Fila, medio: 'paypal' | 'manual' = 'paypal') {
  return correo(env, f.email, `Tu clave de Hermit: ${f.clave}`, [
    'Hola:',
    medio === 'paypal'
      ? 'PayPal confirmó tu pago: gracias por apoyar a Hermit. Guarda este correo, es donde queda tu clave.'
      : 'Confirmamos tu pago: gracias por apoyar a Hermit. Guarda este correo, es donde queda tu clave.',
    `Tu clave: ${f.clave}`,
    `Pégala en Hermit, en Opciones, y deja de salirte el recordatorio. Si aún no la tienes, descárgala en ${env.ORIGEN}/descargar (Mac: ${env.ORIGEN}/descargar?so=mac; Linux: ${env.ORIGEN}/descargar?so=linux). La clave sirve en dos computadoras a la vez.`,
    'Hermit trabaja con tu propia cuenta de IA (Claude, ChatGPT, Gemini, Devin y más), que pagas aparte a su proveedor. Si tienes dudas, responde a este correo.'
  ])
}

/**
 * Manda un correo. Prueba Resend si hay llave y, si falla o no la hay, la Gmail API de la cuenta de soporte
 * (`correoGmail`): así los correos salen aunque el dominio de Resend no esté verificado. `false` si no hay
 * ninguna de las dos cuentas: se anota y no se marca como enviado.
 */
export async function correo(env: Env, para: string, asunto: string, parrafos: string[]): Promise<boolean> {
  const metodos: ((env: Env, para: string, asunto: string, parrafos: string[]) => Promise<boolean>)[] = []
  if (env.RESEND_API_KEY) metodos.push(correoResend)
  if (env.GOOGLE_REFRESH_TOKEN && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_EMAIL_ADDRESS)
    metodos.push(correoGmail)
  if (!metodos.length) {
    console.log('Correo sin mandar (falta RESEND_API_KEY y la cuenta de Gmail):', asunto)
    return false
  }
  let ultimo: unknown
  for (const metodo of metodos) {
    try {
      if (await metodo(env, para, asunto, parrafos)) return true
    } catch (e) {
      ultimo = e
      console.error(`Correo por ${metodo.name} falló:`, e instanceof Error ? e.message : e)
    }
  }
  throw ultimo
}

/** El texto y el HTML del correo: los párrafos y el pie (`PROVEEDOR · correo de respuesta`). */
export function cuerpoCorreo(env: Env, parrafos: string[]): { texto: string; html: string } {
  const pie = `${PROVEEDOR} · ${env.CORREO_RESPUESTA}`
  const texto = [...parrafos, '', pie].join('\n\n')
  // Tablas e estilos en línea: es lo que entienden todos los clientes de correo. Una columna fluida = responsive.
  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f2f4f7">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f7;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid #e4e7ec;border-radius:16px;overflow:hidden">
<tr><td style="padding:18px 28px;border-bottom:3px solid #2dd4bf">
<img src="${env.ORIGEN}/correo-logo.png" width="40" height="40" alt="Hermit" style="display:inline-block;vertical-align:middle;border:0">
<span style="font:700 17px/1 system-ui,-apple-system,sans-serif;color:#0f172a;letter-spacing:-0.02em;vertical-align:middle;margin-left:10px">Hermit</span>
</td></tr>
<tr><td style="padding:26px 28px 8px;font:15px/1.7 system-ui,-apple-system,sans-serif;color:#1f2937">
${parrafos.map((p) => `<p style="margin:0 0 16px">${enlazar(p)}</p>`).join('')}
</td></tr>
<tr><td style="padding:0 28px 26px;font:12px/1.6 system-ui,-apple-system,sans-serif;color:#8b97a5">
${escapar(pie)}
</td></tr>
</table></td></tr></table>
</body></html>`
  return { texto, html }
}

/** El párrafo escapado, con sus enlaces (http/https) convertidos en <a> del mismo color de acento. La puntuación que sigue a uno no es suya. */
function enlazar(p: string): string {
  return escapar(p).replace(
    /https?:\/\/[^\s<]*[^\s<.,;:!?)]/g,
    (url) => `<a href="${url}" style="color:#0d9488">${url}</a>`
  )
}

/** Manda un correo con Resend. */
async function correoResend(env: Env, para: string, asunto: string, parrafos: string[]): Promise<boolean> {
  const { texto, html } = cuerpoCorreo(env, parrafos)
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    // Resend pide un User-Agent, y el fetch de un Worker no manda ninguno.
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      'content-type': 'application/json',
      'user-agent': 'hermit-licencias'
    },
    body: JSON.stringify({
      from: env.CORREO_DE,
      to: [para],
      reply_to: env.CORREO_RESPUESTA,
      subject: asunto,
      text: texto,
      html
    })
  })
  if (!r.ok) throw new Error(`Resend respondió ${r.status}: ${(await r.text()).slice(0, 200)}`)
  return true
}

/** El access token de la cuenta de Gmail, canjeado del refresh token. Se guarda mientras valga (el isolate lo reusa). */
let tokenGmail: { valor: string; hasta: number } | undefined

async function accesoGmail(env: Env): Promise<string> {
  if (tokenGmail && Date.now() < tokenGmail.hasta) return tokenGmail.valor
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      refresh_token: env.GOOGLE_REFRESH_TOKEN!,
      grant_type: 'refresh_token'
    })
  })
  const texto = await r.text()
  let j: { access_token?: string; expires_in?: number; error?: string } = {}
  try {
    j = JSON.parse(texto)
  } catch {}
  if (!r.ok || !j.access_token) throw new Error(`Google no dio acceso (${r.status}): ${j.error ?? texto.slice(0, 120)}`)
  tokenGmail = { valor: j.access_token, hasta: Date.now() + ((j.expires_in ?? 3600) - 60) * 1000 }
  return j.access_token
}

/** base64url de bytes, como lo pide la Gmail API. */
export function base64Url(datos: Uint8Array | string): string {
  const bytes = typeof datos === 'string' ? new TextEncoder().encode(datos) : datos
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * base64 estándar (el de MIME: `+`, `/` y `=` de relleno), envuelto a 76 columnas como pide RFC 2045.
 * No es `base64Url`: los clientes de correo decodifican las partes con el alfabeto de siempre.
 */
export function base64Mime(datos: Uint8Array | string): string {
  const bytes = typeof datos === 'string' ? new TextEncoder().encode(datos) : datos
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/.{1,76}/g, '$&\r\n')
}

/**
 * Manda un correo con la Gmail API desde la cuenta de soporte (`GOOGLE_EMAIL_ADDRESS`), por OAuth2: no hace falta
 * dominio verificado. Sale como multipart/alternative (texto + HTML), la misma plantilla que Resend.
 */
async function correoGmail(env: Env, para: string, asunto: string, parrafos: string[]): Promise<boolean> {
  const { texto, html } = cuerpoCorreo(env, parrafos)
  const limite = 'hermit-correo'
  const mime = [
    `From: Hermit <${env.GOOGLE_EMAIL_ADDRESS}>`,
    `To: ${para}`,
    `Reply-To: ${env.CORREO_RESPUESTA}`,
    `Subject: =?UTF-8?B?${base64Mime(asunto).replace(/\r\n/g, '')}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${limite}"`,
    '',
    `--${limite}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    base64Mime(texto),
    `--${limite}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    base64Mime(html),
    `--${limite}--`,
    ''
  ].join('\r\n')
  const token = await accesoGmail(env)
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ raw: base64Url(mime) })
  })
  if (!r.ok) throw new Error(`Gmail respondió ${r.status}: ${(await r.text()).slice(0, 200)}`)
  return true
}

/** «21 de noviembre de 2026», en la hora de La Paz. */
export function fecha(iso: string): string {
  return new Date(iso).toLocaleDateString(IDIOMA, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/La_Paz'
  })
}
