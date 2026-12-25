/**
 * La tabla de rutas del Worker del cobro (`atender`): cada ruta, a su módulo. Un `Rechazo` sale con su estado y su
 * mensaje, en el idioma de quien pide si lo dijo (`textos.ts`); cualquier otro error, con un 500 que no dice más.
 * `PUBLICAS` son las que la página de Hermit llama desde el navegador: la entrada (`index.ts`) les pone el CORS.
 */
import { cuerpo, type Env, errorDe, json, Rechazo, rechazo } from './comun.ts'
import { comunidad, creditos } from './comunidad.ts'
import { actualizaciones, podar, publicar, servir, sistema, ultimaLigera, ultimaPara } from './descargas.ts'
import { dictado } from './dictado.ts'
import { datos, descarga, panel, visita } from './estadisticas.ts'
import { apoyoManual, cancelar, licencia, pago, precios, suscribir, suscripcion } from './licencias.ts'
import { avisoMac, gracias, renovacion } from './paginas.ts'
import { configPaypal, webhookPaypal } from './paypal.ts'
import { idiomaDe, idiomaDelNavegador, idiomaDicho } from './textos.ts'

/** Lo que la página de Hermit llama desde el navegador. */
export const PUBLICAS = new Set(['/precio', '/version', '/suscribir', '/suscripcion', '/paypal', '/creditos', '/mide'])

export async function atender(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  // El que dijo quien pide, si lo dijo: en él van los errores. Las páginas, si no, en el de su navegador.
  let idioma = idiomaDicho(req, url)
  try {
    if (req.method === 'GET' && url.pathname === '/precio') return json(await precios(env))
    // El logo de los correos (un PNG del isotipo: los clientes de correo no leen SVG), guardado en DESCARGAS.
    if (req.method === 'GET' && url.pathname === '/correo-logo.png') {
      const obj = await env.DESCARGAS.get('correo/logo.png')
      if (!obj) return new Response('No está.', { status: 404 })
      return new Response(obj.body, {
        headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400', etag: obj.httpEtag }
      })
    }
    // Los Fundadores que pidieron salir en los créditos de la página.
    if (req.method === 'GET' && url.pathname === '/creditos') return json({ fundadores: await creditos(env) })
    if (req.method === 'GET' && url.pathname === '/version')
      return json(await ultimaPara(req, env, sistema(url.searchParams.get('so'))))
    if (req.method === 'GET' && url.pathname === '/ultima')
      return await ultimaLigera(req, env, ctx, sistema(url.searchParams.get('so')))
    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/descargar') {
      const so = sistema(url.searchParams.get('so'))
      const u = await ultimaPara(req, env, so)
      // `?so=mac` (el enlace de la página y de los correos) deja elegir entre la de Apple Silicon y la de Intel; la que
      // aún no va firmada por Apple dice antes cómo se abre la primera vez.
      if ((so === 'mac' || so === 'mac-arm64') && !url.searchParams.has('visto')) {
        const arm = so === 'mac-arm64' ? u : await ultimaPara(req, env, 'mac-arm64').catch(() => undefined)
        const intel = so === 'mac' ? u : undefined
        if ([intel, arm].some((m) => m && !m.firmada) || (intel && arm))
          return avisoMac(intel, arm, idioma ?? idiomaDelNavegador(req))
      }
      // La descarga de verdad cuenta para las estadísticas; el aviso de arriba y los rangos de una misma no.
      if (req.method === 'GET' && !req.headers.get('range')) ctx.waitUntil(descarga(req, env, so).catch(() => {}))
      return servir(req, env, u.archivo, u.bytes, { 'content-disposition': `attachment; filename="${u.archivo}"` })
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname.startsWith('/actualizaciones/'))
      return await actualizaciones(req, env, url)
    if (url.pathname.startsWith('/publicar/')) return await publicar(req, env, url)
    if (req.method === 'POST' && url.pathname === '/podar') return await podar(req, env, url.searchParams.has('seco'))
    if (req.method === 'GET' && url.pathname === '/gracias')
      return await gracias(env, url, idioma ?? idiomaDelNavegador(req))
    if (req.method === 'GET' && url.pathname === '/renovar')
      return await renovacion(env, url, idioma ?? idiomaDelNavegador(req))
    if (req.method === 'POST' && url.pathname === '/webhook/paypal') return await webhookPaypal(req, env, ctx)
    if (req.method === 'GET' && url.pathname === '/paypal') return json(await configPaypal(env))
    if (req.method === 'POST' && (url.pathname === '/suscribir' || url.pathname === '/suscripcion')) {
      const c = await cuerpo(req)
      idioma = idiomaDe(c.idioma) ?? idioma
      // El de la cuenta que se crea. Una app (manda su `equipo`) que no lo dice es de antes: español, no el de su navegador.
      const suyo = idioma ?? (c.equipo === undefined ? idiomaDelNavegador(req) : 'es-419')
      return await (url.pathname === '/suscribir' ? suscribir : suscripcion)(env, c, await conexion(req), suyo)
    }
    if (req.method === 'POST' && url.pathname === '/licencia') return await licencia(env, await cuerpo(req))
    if (req.method === 'POST' && url.pathname === '/cancelar') return await cancelar(env, await cuerpo(req))
    if (req.method === 'POST' && url.pathname === '/pago') return await pago(env, await cuerpo(req))
    if (req.method === 'POST' && url.pathname === '/admin/apoyo') return await apoyoManual(req, env)
    if (url.pathname === '/dictado' || url.pathname.startsWith('/dictado/'))
      return await dictado(req, env, ctx, url, idioma)
    if (url.pathname === '/comunidad' || url.pathname.startsWith('/comunidad/'))
      return await comunidad(req, env, url, idioma)
    // Las estadísticas de la página y de las descargas (src/estadisticas.ts): `/mide` es público, el panel pide la llave.
    if (req.method === 'POST' && url.pathname === '/mide') return await visita(req, env)
    if (req.method === 'GET' && url.pathname === '/panel') return await panel(req, env, url)
    if (req.method === 'GET' && url.pathname === '/estadisticas/datos') return await datos(req, env, url)
    throw rechazo(404, 'licencias.noExiste')
  } catch (error) {
    if (error instanceof Rechazo) return json(errorDe(error, idioma), error.status)
    console.error(url.pathname, error instanceof Error ? error.message : error)
    return json(errorDe(rechazo(500, 'licencias.fallo'), idioma), 500)
  }
}

/** La conexión de quien pide, resumida: para su cupo, sin guardar su IP. */
async function conexion(req: Request): Promise<string> {
  const ip = new TextEncoder().encode(`hermit:${req.headers.get('cf-connecting-ip') ?? ''}`)
  return `ip:${[...new Uint8Array(await crypto.subtle.digest('SHA-256', ip))]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')}`
}
