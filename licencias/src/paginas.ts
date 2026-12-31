/**
 * Las páginas sueltas del Worker, con los colores de Hermit (`pagina`): adonde se vuelve de PayPal (`/gracias`), el
 * enlace para pagar el año siguiente (`/renovar`) y lo que se lee antes de bajar la de Mac (`avisoMac`). Van en el idioma
 * de su fila de `licencias`; sin fila, en el de quien pide la página (`idioma`).
 */
import { deUnaVez, type Env, escapar, type Fila } from './comun.ts'
import type { Sistema, Ultima } from './descargas.ts'
import { renovar, REVISAR_PENDIENTE, vigencia } from './licencias.ts'
import { refrescar } from './paypal.ts'
import { type Idioma, textos } from './textos.ts'

/**
 * Adonde vuelve el cliente tras pagar en PayPal, o al salir sin pagar (`?s=` es su suscripción, que solo conocen él y PayPal).
 * Mientras no se confirme el pago, se recarga sola y vuelve a preguntar; confirmado, enseña la clave y el instalador de
 * cada sistema. Sin `s` viene de la app de antes, que espera abierta y se desbloquea sola.
 */
export async function gracias(env: Env, url: URL, idioma?: Idioma): Promise<Response> {
  const id = url.searchParams.get('s') ?? ''
  let fila = /^[\w-]{36}$/.test(id)
    ? await env.DB.prepare('SELECT * FROM licencias WHERE id = ?').bind(id).first<Fila>()
    : null
  if (fila?.estado === 'pending' && !(Date.now() - Date.parse(fila.revisada ?? '') < REVISAR_PENDIENTE)) {
    const vieja = fila
    fila = await refrescar(env, vieja).catch(() => vieja)
  }
  const suyo = fila ? fila.idioma : idioma
  const t = textos(suyo).paginas
  if (!fila) return pagina(t.listo.titulo, `${correoAviso(t.tuCorreo, suyo)}${t.listo.cuerpo}`, undefined, suyo)
  if (vigencia(fila, Date.now()).activa)
    return pagina(
      t.gracias.titulo,
      `${t.gracias.clave}
<div class="clave"><code>${fila.clave}</code><button type="button" onclick="navigator.clipboard.writeText('${fila.clave}').then(()=>this.textContent='${t.gracias.copiada}')">${t.gracias.copiar}</button></div>
${correoAviso(escapar(fila.email), suyo)}
<a class="boton" href="/descargar">${t.gracias.descargar}</a>
<p class="otros">${t.gracias.otros}</p>
<ol>${t.gracias.pasos}</ol>`,
      undefined,
      suyo
    )
  // Quien sale de PayPal sin pagar también vuelve aquí: puede volver al pago.
  if (fila.estado === 'pending')
    return pagina(
      t.esperando.titulo,
      `${t.esperando.cuerpo}${correoAviso(escapar(fila.email), suyo)}${fila.enlace ? `<p class="otros">${t.esperando.volver(escapar(fila.enlace))}</p>` : ''}`,
      5,
      suyo
    )
  return pagina(t.sinPago.titulo, t.sinPago.cuerpo, undefined, suyo)
}

/**
 * El enlace del correo de que se acaba el año (`?s=` es la fila, como en `/gracias`): abre el pago del año siguiente,
 * con la misma clave.
 */
export async function renovacion(env: Env, url: URL, idioma?: Idioma): Promise<Response> {
  const id = url.searchParams.get('s') ?? ''
  const fila = /^[\w-]{36}$/.test(id)
    ? await env.DB.prepare('SELECT * FROM licencias WHERE id = ?').bind(id).first<Fila>()
    : null
  if (!fila || !deUnaVez(fila) || fila.estado !== 'pagado') {
    const suyo = fila ? fila.idioma : idioma
    const { titulo, cuerpo } = textos(suyo).paginas.enlaceViejo
    return pagina(titulo, cuerpo, undefined, suyo)
  }
  return Response.redirect(await renovar(env, fila), 303)
}

/**
 * Lo que se lee antes de bajar la de Mac: cuál de las dos, si están la de Apple Silicon (`arm`) y la de Intel
 * (`intel`), y cómo se abre la primera vez la que aún no lleva la firma de Apple (docs/adr/0006-mac-y-linux.md): sin
 * ella, macOS no la deja abrir a la primera ni se actualiza sola.
 */
export function avisoMac(intel: Ultima | undefined, arm: Ultima | undefined, idioma?: Idioma): Response {
  const t = textos(idioma).paginas.mac
  const boton = (so: Sistema, texto: string, principal: boolean) =>
    `<a class="${principal ? 'boton' : 'boton otro'}" href="/descargar?so=${so}&amp;visto">${texto}</a>`
  const elegir = intel && arm
  const sinFirma = [intel, arm].some((u) => u && !u.firmada)
  // Con las dos y una sola sin firmar, cuál.
  const aviso = elegir && intel.firmada ? t.sinFirmaArm : elegir && arm.firmada ? t.sinFirmaIntel : t.sinFirma
  return pagina(
    t.titulo,
    `${elegir ? t.elige : t.pide}
${sinFirma ? aviso : ''}
${arm ? boton('mac-arm64', (elegir ? t.descargarArm : t.descargar)(arm.version), true) : ''}
${intel ? boton('mac', (elegir ? t.descargarIntel : t.descargar)(intel.version), !arm) : ''}
<ol>${sinFirma ? t.pasosSinFirma : t.pasos}</ol>
${!elegir && intel ? `<p class="otros">${t.soloIntel}</p>` : ''}`,
    undefined,
    idioma
  )
}

/** Que la clave llega también por correo, bien a la vista: es lo que queda si se cierra la página. */
function correoAviso(para: string, idioma?: string): string {
  return `<div class="correo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg><div>${textos(idioma).paginas.correo(para)}</div></div>`
}

/** Una página suelta con los colores de Hermit. Con `recargar`, se recarga sola cada tantos segundos. */
export function pagina(titulo: string, cuerpo: string, recargar?: number, idioma?: string): Response {
  return new Response(
    `<!doctype html><html lang="${textos(idioma).lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">${recargar ? `<meta http-equiv="refresh" content="${recargar}">` : ''}<title>${titulo} · Hermit</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0e11;color:#e8edf2;font:16px/1.55 system-ui,sans-serif}
main{max-width:460px;padding:32px}h1{font-size:22px;margin:0 0 10px}p,li{color:#8b97a5}p{margin:0 0 16px}b{color:#e8edf2}a{color:#5eead4}ol{margin:20px 0 0;padding-left:20px}li{margin:6px 0}
.clave{display:flex;gap:10px;align-items:center;margin:0 0 16px;padding:12px 14px;border:1px solid #232a33;border-radius:10px;background:#12161b}
.clave code{flex:1;font:600 17px/1.3 ui-monospace,Consolas,monospace;letter-spacing:.04em}
.clave button{padding:6px 12px;border:1px solid #232a33;border-radius:8px;background:#181d24;color:#e8edf2;font:inherit;font-size:14px;cursor:pointer}
.correo{display:flex;gap:12px;align-items:flex-start;margin:0 0 16px;padding:14px 16px;border:1px solid rgba(45,212,191,.45);border-radius:10px;background:rgba(45,212,191,.13);color:#e8edf2;font-size:15px}
.correo svg{flex:none;width:22px;height:22px;margin-top:1px;color:#5eead4}.correo b{color:#5eead4}
.boton{display:block;padding:14px;border-radius:10px;background:#2dd4bf;color:#04201c;font-weight:800;text-align:center;text-decoration:none}
.boton.otro{margin-top:10px;background:none;border:1px solid #2dd4bf;color:#5eead4}
.otros{margin:10px 0 0;font-size:14px;text-align:center}</style></head>
<body><main><h1>${titulo}</h1>${cuerpo}</main></body></html>`,
    // Con la clave a la vista: que no se guarde en ninguna caché.
    {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer'
      }
    }
  )
}
