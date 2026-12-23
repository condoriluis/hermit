/**
 * La entrada del Worker del cobro de Hermit: `fetch` pasa cada petición a la tabla de `rutas.ts` (a lo que la página de
 * Hermit llama desde el navegador, `PUBLICAS`, le pone el CORS) y `scheduled` corre lo de cada mañana. Cada área, en su
 * módulo:
 * - `licencias.ts`: las cuentas, los planes, el precio y la clave que revisa la app (`server/licencia.ts`);
 * - `paypal.ts`: el cobro con PayPal, sus suscripciones, las órdenes del año y sus avisos;
 * - `correo.ts`: los correos (Resend o la Gmail API); `paginas.ts`: las páginas sueltas (`/gracias`, `/renovar`, Mac);
 * - `descargas.ts`: el instalador y las actualizaciones de la app; la comunidad (`/comunidad/*`, en `comunidad.ts`), de
 *   quien tiene una licencia activa; el dictado (`dictado.ts`) y las estadísticas (`estadisticas.ts`);
 * - `comun.ts`: lo que comparten (el `Env`, las filas, `json`, `Rechazo`…).
 *
 * Ningún módulo importa esta entrada.
 */
import { type Env, DIA } from './comun.ts'
import { olvidarDictado } from './dictado.ts'
import { avisarCobros } from './licencias.ts'
import { atender, PUBLICAS } from './rutas.ts'

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url)
    if (!PUBLICAS.has(url.pathname)) return atender(req, env, ctx, url)
    // La página de Hermit (myhermit.vercel.app) enseña el precio y la versión, y suscribe: también sus errores se leen.
    const r =
      req.method === 'OPTIONS'
        ? new Response(null, {
            status: 204,
            headers: {
              'access-control-allow-methods': 'GET, POST',
              'access-control-allow-headers': 'content-type',
              'access-control-max-age': '86400'
            }
          })
        : await atender(req, env, ctx, url)
    r.headers.set('access-control-allow-origin', '*')
    return r
  },

  /** Cada mañana: el aviso de los cobros que vienen. */
  async scheduled(_evento: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(avisarCobros(env).catch((e) => console.error('Avisos de cobro', e instanceof Error ? e.message : e)))
    ctx.waitUntil(
      env.DB.prepare('DELETE FROM cupos WHERE creado < ?')
        .bind(new Date(Date.now() - 2 * DIA).toISOString())
        .run()
    )
    ctx.waitUntil(
      olvidarDictado(env).catch((e) => console.error('Uso del dictado', e instanceof Error ? e.message : e))
    )
  }
} satisfies ExportedHandler<Env>
