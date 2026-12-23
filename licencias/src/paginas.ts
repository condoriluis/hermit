/**
 * Las páginas sueltas del Worker, con los colores de Hermit (`pagina`): adonde se vuelve de PayPal (`/gracias`), el
 * enlace para pagar el año siguiente (`/renovar`) y lo que se lee antes de bajar la de Mac (`avisoMac`).
 */
import { deUnaVez, type Env, escapar, type Fila } from './comun.ts'
import type { Sistema, Ultima } from './descargas.ts'
import { renovar, REVISAR_PENDIENTE, vigencia } from './licencias.ts'
import { refrescar } from './paypal.ts'

/**
 * Adonde vuelve el cliente tras pagar en PayPal, o al salir sin pagar (`?s=` es su suscripción, que solo conocen él y PayPal).
 * Mientras no se confirme el pago, se recarga sola y vuelve a preguntar; confirmado, enseña la clave y el instalador de
 * cada sistema. Sin `s` viene de la app de antes, que espera abierta y se desbloquea sola.
 */
export async function gracias(env: Env, url: URL): Promise<Response> {
  const id = url.searchParams.get('s') ?? ''
  let fila = /^[\w-]{36}$/.test(id)
    ? await env.DB.prepare('SELECT * FROM licencias WHERE id = ?').bind(id).first<Fila>()
    : null
  if (fila?.estado === 'pending' && !(Date.now() - Date.parse(fila.revisada ?? '') < REVISAR_PENDIENTE)) {
    const vieja = fila
    fila = await refrescar(env, vieja).catch(() => vieja)
  }
  if (!fila)
    return pagina(
      '¡Listo!',
      `${correoAviso('tu correo')}<p>Tu clave te llega por correo en cuanto se confirme tu pago: pégala en Hermit, en Opciones.</p>`
    )
  if (vigencia(fila, Date.now()).activa)
    return pagina(
      '¡Gracias por apoyar a Hermit!',
      `<p>Esta es tu clave:</p>
<div class="clave"><code>${fila.clave}</code><button type="button" onclick="navigator.clipboard.writeText('${fila.clave}').then(()=>this.textContent='Copiada')">Copiar</button></div>
${correoAviso(escapar(fila.email))}
<a class="boton" href="/descargar">Descargar Hermit para Windows</a>
<p class="otros">También para <a href="/descargar?so=mac">Mac</a> y <a href="/descargar?so=linux">Linux</a>.</p>
<ol><li>Instálala. Si Windows dice «Windows protegió tu PC», da clic en <b>Más información</b> y luego en <b>Ejecutar de todas formas</b>.</li>
<li>Ábrela y pega tu clave en Opciones: deja de salirte el recordatorio. Sirve en dos computadoras a la vez.</li>
<li>Conecta tu cuenta de Claude, elige un estilo y escribe el tema.</li></ol>`
    )
  // Quien sale de PayPal sin pagar también vuelve aquí: puede volver al pago.
  if (fila.estado === 'pending')
    return pagina(
      'Esperando tu pago…',
      `<p>En cuanto PayPal lo confirme, aquí aparecen tu clave y el instalador. Suele tardar unos segundos.</p>${correoAviso(escapar(fila.email))}${fila.enlace ? `<p class="otros">¿Saliste sin pagar? <a href="${escapar(fila.enlace)}">Volver al pago</a></p>` : ''}`,
      5
    )
  return pagina(
    'PayPal no confirmó el pago',
    '<p>Vuelve a <a href="https://myhermit.vercel.app">myhermit.vercel.app</a> e inténtalo otra vez, o escríbenos desde ahí.</p>'
  )
}

/**
 * El enlace del correo de que se acaba el año (`?s=` es la fila, como en `/gracias`): abre el pago del año siguiente,
 * con la misma clave.
 */
export async function renovacion(env: Env, url: URL): Promise<Response> {
  const id = url.searchParams.get('s') ?? ''
  const fila = /^[\w-]{36}$/.test(id)
    ? await env.DB.prepare('SELECT * FROM licencias WHERE id = ?').bind(id).first<Fila>()
    : null
  if (!fila || !deUnaVez(fila) || fila.estado !== 'pagado')
    return pagina(
      'Este enlace ya no sirve',
      '<p>Para apoyar a Hermit, entra a <a href="https://myhermit.vercel.app">myhermit.vercel.app</a>, o responde al correo y te ayudamos.</p>'
    )
  return Response.redirect(await renovar(env, fila), 303)
}

/**
 * Lo que se lee antes de bajar la de Mac: cuál de las dos, si están la de Apple Silicon (`arm`) y la de Intel
 * (`intel`), y cómo se abre la primera vez la que aún no lleva la firma de Apple (docs/adr/0006-mac-y-linux.md): sin
 * ella, macOS no la deja abrir a la primera ni se actualiza sola.
 */
export function avisoMac(intel: Ultima | undefined, arm: Ultima | undefined): Response {
  const boton = (u: Ultima, so: Sistema, cual: string, principal: boolean) =>
    `<a class="${principal ? 'boton' : 'boton otro'}" href="/descargar?so=${so}&amp;visto">Descargar Hermit ${u.version} para ${cual}</a>`
  const elegir = intel && arm
  const sinFirma = [intel, arm].some((u) => u && !u.firmada)
  const pasos = sinFirma
    ? `<ol><li>Abre el archivo que se baja y arrastra <b>Hermit</b> a <b>Aplicaciones</b>.</li>
<li>Ábrela. macOS dirá que no puede comprobarla: cierra ese aviso, ve a <b>Configuración del Sistema → Privacidad y seguridad</b> y pulsa <b>«Abrir de todos modos»</b>. Solo la primera vez.</li>
<li>Cuando salga una versión nueva, Hermit te avisa y la bajas aquí otra vez, encima de la que tienes: tus videos y tus hilos se quedan.</li></ol>`
    : `<ol><li>Abre el archivo que se baja y arrastra <b>Hermit</b> a <b>Aplicaciones</b>.</li>
<li>Ábrela. Las versiones nuevas se ponen solas: Hermit te avisa y basta con «Actualizar».</li></ol>`
  return pagina(
    'Hermit para Mac',
    `${elegir ? '<p>Elige la de tu Mac: en el menú de Apple → <b>Acerca de esta Mac</b>, si dice <b>Chip Apple M1</b> o más nuevo, es Apple Silicon; si dice <b>Procesador Intel</b>, es Intel. Las dos piden macOS 13 o más nuevo.</p>' : '<p>Pide macOS 13 o más nuevo.</p>'}
${sinFirma ? `<p>${elegir && intel?.firmada ? 'La de Apple Silicon' : elegir && arm?.firmada ? 'La de Intel' : 'Hermit para Mac'} todavía no lleva la firma de Apple: macOS pide un paso más la primera vez.</p>` : ''}
${arm ? boton(arm, 'mac-arm64', elegir ? 'Mac con Apple Silicon (M1 o más nuevo)' : 'Mac', true) : ''}
${intel ? boton(intel, 'mac', elegir ? 'Mac con Intel (i5, i7 o i9)' : 'Mac', !arm) : ''}
${pasos}
${!elegir && intel ? '<p class="otros">Para Mac con Intel. En un Mac con M1 o más nuevo también abre: la primera vez, macOS pide instalar Rosetta.</p>' : ''}`
  )
}

/** Que la clave llega también por correo, bien a la vista: es lo que queda si se cierra la página. */
function correoAviso(para: string): string {
  return `<div class="correo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg><div><b>Tu clave también te llega a ${para}</b>, con el enlace para descargar Hermit. Puedes cerrar esta página: la tienes ahí. Si no la ves en unos minutos, revisa spam o promociones.</div></div>`
}

/** Una página suelta con los colores de Hermit. Con `recargar`, se recarga sola cada tantos segundos. */
export function pagina(titulo: string, cuerpo: string, recargar?: number): Response {
  return new Response(
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">${recargar ? `<meta http-equiv="refresh" content="${recargar}">` : ''}<title>${titulo} · Hermit</title>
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
