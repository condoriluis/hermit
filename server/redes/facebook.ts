import { spawn } from 'node:child_process'
import { createServer, type Server, type ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mensaje } from '../../shared/errores.ts'
import { textoAHtml } from '../../shared/html.ts'
import { fechaRitmo } from '../../shared/ritmo.ts'
import { huella } from '../disco.ts'
import { leer } from '../opciones.ts'
import { direccionDe } from '../origen.ts'
import type { ModuloRed, Sesion } from './modulo.ts'
import { hayNube, NUBE, nube, subir } from './nube.ts'

/**
 * Facebook: las páginas se conectan una vez con el inicio de sesión de Facebook (OAuth) y los videos suben a la nube de
 * Hermit, que las publica a su hora con la API de Meta aunque esta computadora esté apagada. Cada página es un destino
 * con su cola y su ritmo, como las cuentas de TikTok. Los tokens de página viven en el Worker (`nube/`), nunca aquí.
 *
 * La app de Meta (developers.facebook.com) es tuya: su App ID y App Secret van en las variables `FACEBOOK_APP_ID` y
 * `FACEBOOK_APP_SECRET`, que se pegan en la propia fila de Opciones → Redes.
 */
export const FB_APP_ID = 'FACEBOOK_APP_ID'
export const FB_APP_SECRET = 'FACEBOOK_APP_SECRET'
export const hayAppMeta = () => !!(leer(FB_APP_ID) && leer(FB_APP_SECRET))

const GRAPH = 'https://graph.facebook.com/v25.0'
/**
 * A dónde vuelve Facebook tras el inicio de sesión: un servidor de un solo uso que abre `conectarFacebook` en este
 * puerto fijo. Meta no acepta `http://localhost` con la app publicada, así que el `redirect_uri` del diálogo es la
 * dirección https del Worker (`/fb/oauth`), que devuelve aquí con el `code` y el `state`. En la app de Meta
 * (Facebook Login → URIs de redirección válidos) se registra esa dirección del Worker, no esta.
 */
export const REDIRECT_FB = 'http://localhost:4815/'
const PUERTO_VUELTA = 4815
/** El `redirect_uri` que ve Meta: la página del Worker que rebota a `REDIRECT_FB`. Es lo que cada usuario registra en su app. */
export const redirectOAuthFb = () => `${leer(NUBE).replace(/\/$/, '')}/fb/oauth`
const SCOPES =
  'pages_show_list,pages_manage_posts,pages_read_engagement,pages_manage_engagement,business_management,pages_read_user_content'
// Menos que el `requestTimeout` del servidor (5 min): la respuesta de `/conectar` llega cuando el ingreso termina.
const ESPERA_MS = 4 * 60000

const enFecha = (s: string) => new Date(s.replace(' ', 'T')).getTime()

interface PaginaNube {
  id: string
  nombre: string
}

export const facebook: ModuloRed = {
  id: 'facebook',
  nombre: 'Facebook',
  enLaNube: true,
  mueve: true,
  abrir: { url: 'https://business.facebook.com/latest/posts', nombre: 'Meta Business Suite', externo: true },

  // `cuenta` es el usuario de Facebook; `paginas`, las páginas a las que publica (sus destinos). `caduca` y
  // `renovacion` avisan cuando el acceso está por vencer o la última renovación falló.
  async cuenta(): Promise<Sesion> {
    const r = await nube<{ cuenta: string | null; caduca?: number; renovacion?: string; paginas?: PaginaNube[] }>(
      '/fb/cuenta'
    )
    return { cuenta: r.cuenta, caduca: r.caduca, renovacion: r.renovacion, paginas: r.paginas }
  },

  // `p.cuenta` es el id de la página: el video va a la cola de esa página en la nube.
  async programar(_nav, p) {
    if (!p.cuenta) throw new Error('Elige la página de Facebook antes de programar.')
    const caption = [p.texto, p.tags.map((x) => `#${x}`).join(' ')].filter(Boolean).join('\n\n')
    if (p.reintento) {
      const ya = (
        await nube<{ ref: string; estado: string; media?: string; cuando: number }[]>('/fb/publicaciones')
      ).find((i) => i.ref === p.ref)
      if (ya && (ya.estado !== 'error' || ya.media)) {
        const cuando = enFecha(p.cuando)
        if (ya.cuando === cuando) return
        if (ya.media || ya.estado === 'publicado' || ya.cuando - Date.now() < 5 * 60000)
          return { cuando: fechaRitmo(new Date(ya.cuando)) }
        await nube(`/fb/publicaciones/${p.ref}`, {
          method: 'PUT',
          body: JSON.stringify({ caption, cuando, pagina: p.cuenta })
        })
        return
      }
    }
    const arriba =
      p.reintento &&
      (await nube(`/videos/${p.ref}`, { method: 'HEAD' }).then(
        () => true,
        () => false
      ))
    if (!arriba && huella(p.ruta) !== p.huella)
      throw new Error('La nube no tiene el video, y en el disco ya no está (o cambió): no se puede reintentar.')
    if (!arriba) await subir(p.ref, p.ruta)
    await nube(`/fb/publicaciones/${p.ref}`, {
      method: 'PUT',
      body: JSON.stringify({ caption, cuando: enFecha(p.cuando), pagina: p.cuenta })
    })
  },

  async quitar(ref) {
    await nube(`/fb/publicaciones/${ref}`, { method: 'DELETE' })
  },

  async estados() {
    const items = await nube<{ ref: string; estado: string; error?: string; media?: string }[]>('/fb/publicaciones')
    const estados: Awaited<ReturnType<NonNullable<ModuloRed['estados']>>> = {}
    for (const i of items)
      if (i.estado === 'publicado' || i.media) estados[i.ref] = { estado: 'publicado' }
      else if (i.estado === 'error') estados[i.ref] = { estado: 'error', error: i.error ?? 'Falló en la nube' }
    return estados
  }
}

/** Quita una página de las conectadas: deja de recibir videos; para volver, se reconecta la cuenta. */
export const quitarPaginaFacebook = (pagina: string) => nube(`/fb/paginas/${pagina}`, { method: 'DELETE' })

/** Desconecta la cuenta de Facebook entera: la nube olvida el usuario y todas sus páginas. */
export const desconectarFacebook = () => nube('/fb/token', { method: 'DELETE' })

/**
 * El ingreso con Facebook: abre el diálogo de la app de Meta en el navegador y espera la vuelta a
 * `http://localhost:4815/`. Canjea el código por tokens, pide las páginas que el usuario administra y se los
 * entrega a la nube. Devuelve con quién quedó y qué páginas trajo.
 */
export async function conectarFacebook(): Promise<{ cuenta: string; paginas: PaginaNube[] }> {
  const appId = leer(FB_APP_ID)
  const appSecret = leer(FB_APP_SECRET)
  if (!appId || !appSecret)
    throw new Error(
      'Falta la app de Meta: crea una en developers.facebook.com, añade «Facebook Login» y pega aquí su App ID y su App Secret.'
    )
  if (!hayNube()) throw new Error('Primero monta tu nube de Cloudflare: es el botón de esta misma sección.')

  const state = randomUUID()
  const redirectUri = redirectOAuthFb()
  const code = await esperarCodigo(appId, state, redirectUri)

  const corto = await graph<{ access_token: string }>('/oauth/access_token', {
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code
  })
  const largo = await graph<{ access_token: string }>('/oauth/access_token', {
    grant_type: 'fb_exchange_token',
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: corto.access_token
  })
  const yo = await graph<{ id: string; name: string }>('/me', { fields: 'id,name', access_token: largo.access_token })
  const cuentas = await graph<{ data: { id: string; name: string; access_token: string }[] }>('/me/accounts', {
    fields: 'id,name,access_token,category',
    access_token: largo.access_token
  })
  if (!cuentas.data.length)
    throw new Error(
      'Tu cuenta de Facebook no administra ninguna página: crea una o que te den acceso a una en Meta Business Suite.'
    )

  // Cuándo vence el acceso: el `expires_at` de cada token de página (segundos), el más próximo manda.
  let caduca: number | undefined
  const paginas = await Promise.all(
    cuentas.data.map(async (p) => {
      const d = await graph<{ data?: { expires_at?: number } }>('/debug_token', {
        input_token: p.access_token,
        access_token: `${appId}|${appSecret}`
      }).catch(() => null)
      const vence = d?.data?.expires_at ? d.data.expires_at * 1000 : undefined
      if (vence && (!caduca || vence < caduca)) caduca = vence
      return { id: p.id, nombre: p.name, token: p.access_token }
    })
  )

  return await nube<{ cuenta: string; paginas: PaginaNube[] }>('/fb/token', {
    method: 'PUT',
    body: JSON.stringify({ user: { id: yo.id, nombre: yo.name }, paginas, ...(caduca ? { caduca } : {}) })
  })
}

/** GET a la API de Graph con los parámetros en la dirección; un error de Meta se devuelve como `Error` con su texto. */
async function graph<T = unknown>(ruta: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${GRAPH}${ruta}?${new URLSearchParams(params)}`)
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string }; data?: unknown } & T
  if (!res.ok || json.error) throw new Error(`Facebook: ${json.error?.message ?? `respondió ${res.status}`}`)
  return json
}

/** La página que se ve al volver de Facebook. `detalle` puede venir de la dirección: se escribe como texto, y nada corre. */
function paginaVuelta(res: ServerResponse, titulo: string, detalle: string) {
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'content-security-policy':
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  })
  const [t, d] = [titulo, detalle].map(textoAHtml)
  res.end(
    `<!doctype html><meta charset="utf-8"><title>${t}</title><body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>${t}</h2><p>${d}</p><p>Ya puedes cerrar esta pestaña.</p></div></body>`
  )
}

/**
 * El servidor de un solo uso que recibe la vuelta de Facebook: al primer pedido se cierra, contesta con su página y
 * entrega a `alVolver` el `code`, o el error si el `state` no es el que se mandó o Facebook no devolvió código. Quien
 * lo crea lo pone a escuchar.
 */
export function servidorVuelta(state: string, alVolver: (vuelta: string | Error) => void): Server {
  const server = createServer((req, res) => {
    const u = direccionDe(req)
    // Una dirección que no se lee no es la vuelta de Facebook: se la sigue esperando.
    if (!u) return void res.writeHead(400).end()
    const done = (vuelta: string | Error, titulo: string, detalle: string) => {
      server.close()
      paginaVuelta(res, titulo, detalle)
      alVolver(vuelta)
    }
    if (u.searchParams.get('state') !== state)
      return done(
        new Error('El inicio de sesión no es válido: vuelve a intentarlo desde Hermit.'),
        'Inicio no válido',
        'Vuelve a intentarlo desde Hermit.'
      )
    const error = u.searchParams.get('error_description') ?? u.searchParams.get('error')
    if (error) return done(new Error(`Facebook: ${error}`), 'No se pudo conectar', error)
    const code = u.searchParams.get('code')
    if (!code)
      return done(
        new Error('Facebook no devolvió el código.'),
        'No se pudo conectar',
        'Vuelve a intentarlo desde Hermit.'
      )
    done(code, 'Listo', 'Hermit ya tiene tus páginas de Facebook.')
  })
  return server
}

/** Abre el diálogo de Facebook y espera su vuelta: resuelve con el `code`, o rechaza con su error o tras `ESPERA_MS`. */
function esperarCodigo(appId: string, state: string, redirectUri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = servidorVuelta(state, (vuelta) => {
      clearTimeout(t)
      if (vuelta instanceof Error) reject(vuelta)
      else resolve(vuelta)
    })
    const t = setTimeout(() => {
      server.close()
      reject(new Error('Se agotó el tiempo para entrar en Facebook. Vuelve a intentarlo.'))
    }, ESPERA_MS)
    server.on('error', (e) => {
      clearTimeout(t)
      reject(new Error(`No pude abrir el puerto ${PUERTO_VUELTA} para la vuelta de Facebook: ${e.message}`))
    })
    server.listen(PUERTO_VUELTA, '127.0.0.1', () => {
      // `rerequest`: Meta vuelve a preguntar TODOS los permisos aunque se hayan negado antes — al reconectar
      // hace falta para que el permiso nuevo (responder/ocultar comentarios) se pida de verdad.
      const url = `https://www.facebook.com/v25.0/dialog/oauth?${new URLSearchParams({ client_id: appId, redirect_uri: redirectUri, response_type: 'code', auth_type: 'rerequest', scope: SCOPES, state })}`
      // El navegador de siempre del sistema, no el de Hermit: ahí está la sesión de Facebook del usuario.
      const [cmd, args]: [string, string[]] =
        process.platform === 'win32'
          ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]
          : process.platform === 'darwin'
            ? ['open', [url]]
            : ['xdg-open', [url]]
      const noAbrio = (e: unknown) => {
        clearTimeout(t)
        server.close()
        reject(new Error(`No pude abrir el navegador: ${mensaje(e)}`))
      }
      try {
        spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', noAbrio).unref()
      } catch (e) {
        noAbrio(e)
      }
    })
  })
}
