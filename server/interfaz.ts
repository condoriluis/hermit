/**
 * La interfaz: lo que el servidor contesta a todo lo que no es de `/api` (ni lo atendió su tabla), con sus cabeceras de
 * CSP. En el repo la sirve Vite, que la recarga con cada cambio; en la app que se vende, `estaticos`, ya armada.
 * `server/index.ts` la arma una vez, antes de atender peticiones (`await interfaz(APP, server)`).
 */
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { VENTA } from '../shared/venta.ts'
import { estaticos } from './estaticos.ts'
import { conIdioma } from './idioma.ts'
import { COBRO } from './licencia.ts'

/**
 * La CSP que se aplica, paso 1: nada en `web/` usa `<object>`, `<embed>` ni `<base>`, y a la interfaz solo la enmarca
 * ella misma (Novedades). Va solo en la interfaz: las respuestas de `/api` no cambian.
 */
const CSP = "object-src 'none'; base-uri 'self'; frame-ancestors 'self'"

/** El Worker del cobro, de donde vienen las imágenes y los videos de la comunidad. Sin uno válido, ninguno. */
const NUBE = URL.canParse(COBRO) ? new URL(COBRO).origin : ''

/**
 * El resto, solo en reporte: nada se bloquea, los avisos salen en la consola del navegador para ver qué rompería una
 * política de verdad. Trae solo lo que la interfaz de verdad carga, para que el reporte enseñe problemas reales:
 * - las miniaturas de los videos de Ideas (`miniatura` de web/src/IdeasBase.tsx);
 * - las imágenes y los videos de la comunidad, del Worker del cobro;
 * - los marcos con su propia dirección (`shared/aparte.ts`), en el mismo puerto (Monitor, RecortesClip y Visor3D).
 * `unsafe-inline` en script y style hace falta hoy (el index trae un módulo en línea y los componentes usan estilos en
 * línea); afinarla es el paso siguiente cuando el reporte salga limpio. Lo que ya se aplica (`CSP`) no se repite aquí.
 */
const reporte = (puerto: number) =>
  [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://i.ytimg.com ${NUBE}`,
    `media-src 'self' blob: ${NUBE}`,
    "font-src 'self'",
    "connect-src 'self' ws: wss:",
    "worker-src 'self' blob:",
    `frame-src 'self' blob: http://*.localhost:${puerto}`,
    "form-action 'self'"
  ].join('; ')

/** `servir` con las dos CSP en lo que es de la interfaz; lo de `/api` que llega hasta aquí sale sin ellas. */
export function conCsp(servir: (req: IncomingMessage, res: ServerResponse) => void) {
  return (req: IncomingMessage, res: ServerResponse) => {
    if (!req.url?.startsWith('/api/')) {
      res.setHeader('Content-Security-Policy', CSP)
      res.setHeader('Content-Security-Policy-Report-Only', reporte(req.socket.localPort ?? 0))
    }
    servir(req, res)
  }
}

/** Lo que sirve la interfaz, con su CSP. `server`: el de Hermit, donde Vite engancha su recarga (HMR). */
export async function interfaz(app: string, server: Server) {
  // Compilada, la interfaz ya viene armada en `web/` (`scripts/compilar.mjs`); aquí la sirve Vite, que la recarga con cada cambio.
  // Vite se importa en esta rama, que la compilada descarta: importado dentro de la función, la app que se vende lo pedía.
  const servir = VENTA
    ? estaticos(join(app, 'web'))
    : await interfazDelRepo(app, server, await import('vite'), (await import('@vitejs/plugin-react')).default)
  return conCsp(servir)
}

/**
 * La interfaz del repo, con Vite: cada cambio en `web/` recarga la página. Con React de producción, como la que se vende:
 * el de desarrollo va dos o tres veces más lento en todo (escribir, cambiar de hilo, el streaming) y calienta la
 * computadora. Sin Fast Refresh, que solo funciona con el de desarrollo: el cambio se ve recargando, igual de rápido.
 * Vite y su plugin de React lo leen de `NODE_ENV` al arrancar; después vuelve a lo de antes, que es lo que heredan los
 * agentes y lo que lanzan.
 */
async function interfazDelRepo(
  app: string,
  server: Server,
  vite: typeof import('vite'),
  react: typeof import('@vitejs/plugin-react').default
) {
  const antes = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    const produccion = { 'process.env.NODE_ENV': '"production"' }
    const servidor = await vite.createServer({
      root: join(app, 'web'),
      configFile: false,
      // El `lang` de la página, en cada petición: `estaticos` hace lo mismo en la compilada.
      plugins: [react(), { name: 'hermit-idioma', transformIndexHtml: conIdioma }],
      define: produccion,
      // Las dependencias (React) también, aunque Vite las vuelva a armar más tarde, con `NODE_ENV` ya devuelto. Sin
      // `keepProcessEnv`, la huella de las dependencias armadas incluye `NODE_ENV`, que cambia al devolverlo: Vite las volvía
      // a armar en cada arranque, y recargaba la página.
      optimizeDeps: { rolldownOptions: { transform: { define: produccion } } },
      environments: { client: { keepProcessEnv: true } },
      server: { middlewareMode: true, hmr: { server } },
      appType: 'spa'
    })
    return servidor.middlewares
  } finally {
    // Vite lo dejaba en `development` cuando no venía puesto: así sigue para los agentes.
    process.env.NODE_ENV = antes ?? 'development'
  }
}
