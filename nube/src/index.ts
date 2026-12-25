/**
 * La nube de Hermit para las redes: guarda en R2 los videos que van a Instagram y los publica a su hora con el cron (cada
 * minuto), aunque la computadora esté apagada. Hermit le habla con `SECRETO`; Instagram solo ve `/v/<ref>.mp4`, una ruta
 * al azar que nadie más conoce. Ver `docs/adr/0003-instagram-por-su-api.md`.
 *
 * En el bucket: `videos/<ref>.mp4` (hasta que sale), `cola/<ref>.json` (lo que falta, con `cuando` y `estado` en sus
 * metadatos para no abrirlo en cada minuto; también lo que ya salió y aún tiene su video), `hechas/<ref>.json` (lo que
 * ya salió) y `privado/token.json`.
 */

interface Env {
  VIDEOS: R2Bucket
  SECRETO: string
  /** La dirección de este Worker, para darle a Instagram la del video. */
  ORIGEN: string
}

/** `espera` hasta `ANTES` de su hora; `procesando` mientras Instagram lo baja y lo prepara; luego `publicado` o `error`. */
interface Item {
  ref: string
  caption: string
  /** Milisegundos (`Date.now()`). */
  cuando: number
  estado: 'espera' | 'procesando' | 'publicado' | 'error'
  contenedor?: string
  media?: string
  /** Por qué falló, en español; su `clave` y sus `datos`, al lado (`Fallo`). */
  error?: string
  clave?: string
  datos?: readonly (string | number)[]
  /** Fallos pasajeros seguidos (la red, un 500): con `INTENTOS` pasa a `error`. */
  intentos?: number
}

const API = 'https://graph.instagram.com/v25.0'
/** Instagram tarda unos minutos en bajar y procesar el video: se le da con este margen antes de su hora. */
const ANTES = 20 * 60000
const DIA = 24 * 3600000
const INTENTOS = 5
const REF = /^[0-9a-f-]{36}$/

/**
 * Un error que lee la persona. La nube no sabe el idioma de la app, y puede ser de otra versión: manda su frase en español,
 * como siempre, y al lado su `clave` y sus `datos`, con los que la app la dice en su idioma. Las claves son las de
 * `server/textos/redes/`, y la frase de aquí es la misma que la suya en español: una clave que ya salió no se cambia.
 */
interface Dicho {
  error: string
  clave?: string
  datos?: (string | number)[]
}
class Fallo extends Error {
  constructor(readonly dicho: Dicho) {
    super(dicho.error)
  }
}
class Pasajero extends Fallo {}
/** Lo atrapado, para contestarlo o guardarlo. */
const errorDe = (e: unknown): Dicho => (e instanceof Fallo ? e.dicho : { error: mensaje(e) })

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url)
    const [, que, ref] = url.pathname.split('/')
    const json = (datos: unknown, status = 200) => Response.json(datos, { status })

    // Lo que baja Instagram o Meta: sin secreto, pero solo con la ruta exacta.
    if (que === 'v' && (req.method === 'GET' || req.method === 'HEAD')) return servir(env, ref, req)
    // La vuelta del inicio de sesión de Facebook: con la app de Meta publicada solo valen direcciones https,
    // así que el redirect_uri es esta del Worker y aquí se devuelve al servidor local de Hermit con su consulta.
    if (que === 'fb' && ref === 'oauth' && req.method === 'GET')
      return Response.redirect(`http://localhost:4815/${url.search}`, 302)
    if (!(await esHermit(req, env))) return json({ error: 'No', clave: 'redes.nubeNo' }, 401)

    // Facebook: las páginas conectadas y sus videos programados (ver el resto del archivo, `facebook`).
    if (que === 'fb') return facebook(req, env, url)

    try {
      // Con cuándo caduca el token (si Instagram lo dijo al renovarlo) y por qué falló la última renovación: Hermit avisa.
      if (que === 'cuenta' && req.method === 'GET') {
        const t = await vigente(env)
        const y = t ? await yo(t.token) : null
        return json({
          cuenta: y ? `@${y.username}` : null,
          foto: y?.profile_picture_url,
          caduca: t?.caduca,
          renovacion: t?.error,
          renovacionDicho: t?.clave ? { clave: t.clave, datos: t.datos } : undefined
        })
      }
      if (que === 'token' && req.method === 'PUT') {
        const { token } = await req.json<{ token: string }>()
        const cuenta = await yo(token).catch((e) => {
          const { error, clave, datos } = errorDe(e)
          throw new Fallo({
            error: `Instagram no aceptó ese token (${error}). Cópialo entero, sin espacios.`,
            // Las de `ig`, que tienen cada una su frase para el token.
            clave: clave && `${clave}Token`,
            datos
          })
        })
        // Pedir el límite de publicaciones necesita el mismo permiso que publicar: así se sabe antes de la primera.
        await ig(`/${cuenta.user_id}/content_publishing_limit`, token).catch(() => {
          throw new Fallo({
            error: 'Ese token no tiene permiso para publicar. Genéralo con instagram_business_content_publish marcado.',
            clave: 'redes.tokenSinPermiso'
          })
        })
        await env.VIDEOS.put('privado/token.json', JSON.stringify({ token, renovado: Date.now() } satisfies Token))
        return json({ cuenta: `@${cuenta.username}` })
      }
      if (que === 'token' && req.method === 'DELETE') {
        await env.VIDEOS.delete('privado/token.json')
        return json({ cuenta: null })
      }

      // El video se sube por partes: un Worker no recibe más de 100 MB de una vez.
      if (que === 'videos' && REF.test(ref)) {
        const key = `videos/${ref}.mp4`
        const subida = url.searchParams.get('subida')
        if (req.method === 'HEAD') return new Response(null, { status: (await env.VIDEOS.head(key)) ? 200 : 404 })
        if (req.method === 'POST' && !subida)
          return json({
            subida: (await env.VIDEOS.createMultipartUpload(key, { httpMetadata: { contentType: 'video/mp4' } }))
              .uploadId
          })
        if (req.method === 'PUT' && subida && req.body) {
          const parte = await env.VIDEOS.resumeMultipartUpload(key, subida).uploadPart(
            Number(url.searchParams.get('parte')),
            req.body
          )
          return json(parte)
        }
        if (req.method === 'POST' && subida) {
          const { partes } = await req.json<{ partes: R2UploadedPart[] }>()
          await env.VIDEOS.resumeMultipartUpload(key, subida).complete(partes)
          return json({ ok: true })
        }
      }

      // Dejar (o volver a dejar, si falló) un video con su texto y su hora. Lo que ya salió no se toca: vuelto a `espera`,
      // sin su `media`, el cron lo publicaría otra vez.
      if (que === 'publicaciones' && REF.test(ref) && req.method === 'PUT') {
        const { caption, cuando } = await req.json<{ caption: string; cuando: number }>()
        const previo = await (await env.VIDEOS.get(`cola/${ref}.json`))?.json<Item>()
        if (previo?.media || previo?.estado === 'publicado' || (await env.VIDEOS.head(`hechas/${ref}.json`)))
          return json({ publicado: true })
        if (!(await env.VIDEOS.head(`videos/${ref}.mp4`)))
          return json({ error: 'Ese video no está en la nube.', clave: 'redes.nubeSinVideo' }, 409)
        await guardar(env, { ref, caption, cuando, estado: 'espera' })
        return json({ ok: true })
      }
      // Quitar uno que aún no sale: su video se borra con él.
      if (que === 'publicaciones' && REF.test(ref) && req.method === 'DELETE') {
        await env.VIDEOS.delete([`cola/${ref}.json`, `videos/${ref}.mp4`])
        return json({ ok: true })
      }
      if (que === 'publicaciones' && !ref && req.method === 'GET') {
        const items: Item[] = []
        for (const prefijo of ['cola/', 'hechas/'])
          for (const o of (await env.VIDEOS.list({ prefix: prefijo })).objects) {
            const item = await (await env.VIDEOS.get(o.key))?.json<Item>()
            if (item) items.push({ ...item, caption: item.caption.slice(0, 80) })
          }
        return json(items)
      }
    } catch (e) {
      return json(errorDe(e), 400)
    }
    return json({ error: 'No existe', clave: 'redes.nubeNoExiste' }, 404)
  },

  async scheduled(_evento, env): Promise<void> {
    const t = (await vigente(env))?.token
    const ahora = Date.now()
    for (const o of (await env.VIDEOS.list({ prefix: 'cola/', include: ['customMetadata'] })).objects) {
      const m = o.customMetadata ?? {}
      const cuando = Number(m.cuando)
      // Sin abrirlo: lo que ya falló, lo que aún no toca, y lo que Instagram procesa pero aún no es su hora.
      if (
        m.estado === 'error' ||
        (m.estado === 'espera' && cuando - ANTES > ahora) ||
        (m.estado === 'procesando' && cuando > ahora)
      )
        continue
      const item = await (await env.VIDEOS.get(o.key))?.json<Item>()
      if (!item) continue
      // Lo `publicado` que sigue en la cola ya salió y falta borrar su video: eso lo hace `guardar`, sin tocar Instagram.
      if (item.estado !== 'publicado')
        try {
          if (!t)
            throw new Fallo({
              error: 'Falta el token de Instagram: pégalo en Hermit, en ⚙ Opciones → Redes.',
              clave: 'redes.nubeSinToken'
            })
          await avanzar(env, t, item)
          delete item.intentos
        } catch (e) {
          item.intentos = (item.intentos ?? 0) + 1
          if (!(e instanceof Pasajero) || item.intentos >= INTENTOS)
            Object.assign(item, { estado: 'error', ...errorDe(e) })
        }
      await guardar(env, item)
    }

    // Facebook: a diferencia de Instagram no hay procesamiento previo — Meta baja el video al publicar—, así que sale
    // a su hora exacta. Mismo reparto de errores pasajeros que arriba.
    const fb = await facebookGuardada(env)
    if (fb)
      for (const o of (await env.VIDEOS.list({ prefix: 'fb/cola/', include: ['customMetadata'] })).objects) {
        const m = o.customMetadata ?? {}
        if (m.estado === 'error' || Number(m.cuando) > ahora) continue
        const item = await (await env.VIDEOS.get(o.key))?.json<FbItem>()
        if (!item) continue
        // El `publicado` que sigue en la cola ya salió y solo falta borrar su video: eso lo hace `fbGuardar`.
        if (item.estado !== 'publicado')
          try {
            await avanzarFb(env, fb, item)
            delete item.intentos
          } catch (e) {
            item.intentos = (item.intentos ?? 0) + 1
            if (!(e instanceof Pasajero) || item.intentos >= INTENTOS)
              Object.assign(item, { estado: 'error', error: mensaje(e) })
          }
        await fbGuardar(env, item)
      }

    // Publicaciones de texto, foto o enlace: misma cadencia y reparto de errores que los videos.
    if (fb)
      for (const o of (await env.VIDEOS.list({ prefix: 'fb/posts/cola/', include: ['customMetadata'] })).objects) {
        const m = o.customMetadata ?? {}
        if (m.estado === 'error' || Number(m.cuando) > ahora) continue
        const post = await (await env.VIDEOS.get(o.key))?.json<FbPost>()
        if (!post) continue
        if (post.estado !== 'publicado')
          try {
            await avanzarPost(env, fb, post)
            delete post.intentos
          } catch (e) {
            post.intentos = (post.intentos ?? 0) + 1
            if (!(e instanceof Pasajero) || post.intentos >= INTENTOS)
              Object.assign(post, { estado: 'error', error: mensaje(e) })
          }
        await fbGuardarPost(env, post)
      }

    // Comentarios y contadores de las páginas de Facebook: su propio ritmo dentro del mismo cron.
    if (fb) await sondearComentarios(env).catch(() => {})
  }
} satisfies ExportedHandler<Env>

/** Un paso: darle el video a Instagram; cuando lo tiene listo y llegó la hora, publicarlo. El video lo borra `guardar`. */
async function avanzar(env: Env, t: string, item: Item) {
  const cuenta = await yo(t)
  if (item.estado === 'espera') {
    const { id } = await ig<{ id: string }>(`/${cuenta.user_id}/media`, t, {
      media_type: 'REELS',
      video_url: `${env.ORIGEN}/v/${item.ref}.mp4`,
      caption: item.caption,
      share_to_feed: 'true'
    })
    Object.assign(item, { estado: 'procesando', contenedor: id })
    return
  }
  if (item.estado !== 'procesando' || item.cuando > Date.now()) return
  const c = await ig<{ status_code: string; status?: string }>(`/${item.contenedor}?fields=status_code,status`, t)
  if (c.status_code === 'IN_PROGRESS') return
  if (c.status_code === 'ERROR' || c.status_code === 'EXPIRED')
    throw new Fallo({
      error: `Instagram no pudo procesar el video: ${c.status ?? c.status_code}`,
      clave: 'redes.instagramNoProceso',
      datos: [c.status ?? c.status_code]
    })
  // Si ya salió (un minuto anterior publicó y no alcanzó a guardarlo), no se publica otra vez.
  if (c.status_code !== 'PUBLISHED')
    item.media = (await ig<{ id: string }>(`/${cuenta.user_id}/media_publish`, t, { creation_id: item.contenedor! })).id
  item.estado = 'publicado'
}

/**
 * Guarda el item donde va según su estado, con `cuando` y `estado` a la vista en los metadatos. Lo que salió pasa a
 * `hechas/` con su video ya borrado. Si borrarlo falla, lo publicado no se deshace: sigue en la cola como `publicado`, y el
 * minuto siguiente lo vuelve a intentar.
 */
async function guardar(env: Env, item: Item) {
  const hecho =
    item.estado === 'publicado' &&
    (await env.VIDEOS.delete(`videos/${item.ref}.mp4`).then(
      () => true,
      () => false
    ))
  await env.VIDEOS.put(`${hecho ? 'hechas' : 'cola'}/${item.ref}.json`, JSON.stringify(item), {
    customMetadata: { cuando: String(item.cuando), estado: item.estado }
  })
  if (hecho) await env.VIDEOS.delete(`cola/${item.ref}.json`)
}

/** El video para Instagram, con rangos (lo baja por partes). */
async function servir(env: Env, archivo: string | undefined, req: Request): Promise<Response> {
  const ref = archivo?.replace(/\.mp4$/, '')
  if (!ref || !REF.test(ref)) return new Response('No existe', { status: 404 })
  const o = await env.VIDEOS.get(`videos/${ref}.mp4`, { range: req.headers })
  if (!o) return new Response('No existe', { status: 404 })
  const headers = new Headers({ 'content-type': 'video/mp4', 'accept-ranges': 'bytes', etag: o.httpEtag })
  const r = o.range as { offset?: number; length?: number; suffix?: number } | undefined
  let status = 200
  if (req.headers.has('range') && r) {
    const desde = r.suffix !== undefined ? o.size - r.suffix : (r.offset ?? 0)
    const largo = r.suffix ?? r.length ?? o.size - desde
    headers.set('content-range', `bytes ${desde}-${desde + largo - 1}/${o.size}`)
    headers.set('content-length', String(largo))
    status = 206
  } else headers.set('content-length', String(o.size))
  return new Response(req.method === 'HEAD' ? null : o.body, { status, headers })
}

/**
 * El token de Instagram en `privado/token.json`. `renovado` es la última renovación buena; `caduca`, cuándo vence, si
 * Instagram lo dijo. Tras una renovación fallida: cuántas van seguidas (`fallos`), por qué (`error`, con su `clave` y sus
 * `datos`) y cuándo se vuelve a intentar (`reintento`).
 */
interface Token {
  token: string
  renovado: number
  caduca?: number
  fallos?: number
  error?: string
  clave?: string
  datos?: (string | number)[]
  reintento?: number
}

/**
 * El token, renovado una vez al día: cada renovación le da otros 60 días, así que no caduca mientras el cron corra. Solo
 * cuenta como renovado si Instagram dio un token nuevo. Si falla, el de antes sigue sirviendo hasta que caduque, y se
 * vuelve a intentar en 5 minutos, luego 10, 20… hasta cada 6 horas: ni un día perdido ni una llamada cada minuto.
 */
async function vigente(env: Env): Promise<Token | null> {
  const guardado = await (await env.VIDEOS.get('privado/token.json'))?.json<Token>()
  const ahora = Date.now()
  if (!guardado || ahora - guardado.renovado < DIA || (guardado.reintento ?? 0) > ahora) return guardado ?? null
  type Respuesta = { access_token?: string; expires_in?: number; error?: { message?: string }; dicho?: Dicho }
  const r: Respuesta = await fetch(
    `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(guardado.token)}`
  ).then(
    (x) =>
      x.json<Respuesta>().catch(() => ({
        dicho: {
          error: `Instagram no renovó el token: respondió ${x.status}`,
          clave: 'redes.renovarRespondio',
          datos: [x.status]
        }
      })),
    (e) => ({
      dicho: {
        error: `Instagram no renovó el token: no llegué (${mensaje(e)})`,
        clave: 'redes.renovarSinLlegar',
        datos: [mensaje(e)]
      }
    })
  )
  let nuevo: Token
  if (typeof r.access_token === 'string' && r.access_token) {
    nuevo = { token: r.access_token, renovado: ahora, ...(r.expires_in ? { caduca: ahora + r.expires_in * 1000 } : {}) }
  } else {
    const fallos = (guardado.fallos ?? 0) + 1
    const espera = Math.min(6 * 3600000, 5 * 60000 * 2 ** (fallos - 1))
    const causa = r.error?.message
    const dicho: Dicho =
      r.dicho ??
      (causa == null
        ? { error: 'Instagram no renovó el token: respondió sin token', clave: 'redes.renovarSinToken' }
        : { error: `Instagram no renovó el token: ${causa}`, clave: 'redes.renovarDijo', datos: [causa] })
    nuevo = {
      ...guardado,
      fallos,
      // `datos` va siempre: así no quedan los del intento de antes.
      datos: undefined,
      ...dicho,
      reintento: ahora + espera
    }
  }
  await env.VIDEOS.put('privado/token.json', JSON.stringify(nuevo))
  return nuevo
}

const yo = (t: string) =>
  ig<{ user_id: string; username: string; profile_picture_url?: string }>(
    '/me?fields=user_id,username,profile_picture_url',
    t
  )

async function ig<T = unknown>(ruta: string, token: string, datos?: Record<string, string>): Promise<T> {
  const headers = { authorization: `Bearer ${token}` }
  const res = await fetch(
    `${API}${ruta}`,
    datos ? { method: 'POST', headers, body: new URLSearchParams(datos) } : { headers }
  ).catch((e) => {
    throw new Pasajero({
      error: `No llegué a Instagram: ${mensaje(e)}`,
      clave: 'redes.instagramSinLlegar',
      datos: [mensaje(e)]
    })
  })
  const json = await res
    .json<{ error?: { message?: string; error_user_msg?: string; is_transient?: boolean } }>()
    .catch(() => ({ error: undefined }))
  if (res.ok && !json.error) return json as T
  const causa = json.error?.error_user_msg ?? json.error?.message
  const dicho: Dicho =
    causa == null
      ? { error: `Instagram: respondió ${res.status}`, clave: 'redes.instagramRespondio', datos: [res.status] }
      : { error: `Instagram: ${causa}`, clave: 'redes.instagramDijo', datos: [causa] }
  throw res.status >= 500 || json.error?.is_transient ? new Pasajero(dicho) : new Fallo(dicho)
}

async function esHermit(req: Request, env: Env) {
  // Sin el secreto puesto, nadie pasa: si no, `Bearer undefined` abriría la puerta.
  if (!env.SECRETO) return false
  const dado = new TextEncoder().encode(req.headers.get('authorization') ?? '')
  const esperado = new TextEncoder().encode(`Bearer ${env.SECRETO}`)
  return dado.byteLength === esperado.byteLength && crypto.subtle.timingSafeEqual(dado, esperado)
}

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e))

/* -------------------------------- Facebook -------------------------------- */

/** Lo que guarda `PUT /fb/token`: el usuario de Facebook y sus páginas, cada una con su token de página. */
interface FbCuenta {
  user: { id: string; nombre: string }
  paginas: { id: string; nombre: string; token: string }[]
  renovado: number
  caduca?: number
  fallos?: number
  error?: string
  reintento?: number
}

/** Un video para una página de Facebook: mismo `ref` que en Instagram, pero en `fb/cola` y `fb/hechas`. */
interface FbItem {
  ref: string
  caption: string
  cuando: number
  pagina: string
  estado: 'espera' | 'publicado' | 'error'
  media?: string
  error?: string
  intentos?: number
}

/** Una publicación de texto, foto o enlace para una página de Facebook, en `fb/posts/`. `foto` es el `ref` de la imagen en `fb/fotos/`. */
interface FbPost {
  ref: string
  tipo: 'texto' | 'foto' | 'enlace'
  texto: string
  link?: string
  foto?: string
  cuando: number
  /** Cuándo se dejó en la cola (para ordenar «Mis publicaciones» por lo último creado, no por la hora programada). */
  creado?: number
  pagina: string
  estado: 'espera' | 'publicado' | 'error'
  media?: string
  error?: string
  intentos?: number
}

/** Un comentario de una página de Facebook, tal como lo trae el sondeo de `/feed`. */
interface FbComentario {
  id: string
  de: string
  mensaje: string
  creado: number
  oculto: boolean
  /** Lo escribió la propia página (una respuesta nuestra o del Community Manager). */
  mio: boolean
  /** Id del comentario padre cuando es una respuesta a otro comentario. */
  padre?: string
}

/** Los comentarios y contadores de un post publicado, en `fb/comentarios/<pagina>/<post>.json`. */
interface FbPostComentarios {
  post: string
  pagina: string
  texto: string
  cuando: number
  actualizado: number
  likes: number
  shares: number
  /** Cuántos comentarios reporta Meta (`comments.summary.total_count`); si no cambia entre sondeos no se vuelven a pedir. */
  total?: number
  comentarios: FbComentario[]
}

/** Lo que devuelve `/{pagina}/feed` con los campos que pide el sondeo. */
interface FbFeedPost {
  id: string
  message?: string
  created_time?: string
  likes?: { summary?: { total_count?: number } }
  comments?: { summary?: { total_count?: number } }
  shares?: { count?: number } | number
}

/** Una página de `/{post}/comments` de la Graph API (los comentarios no caben en el feed: Meta no deja pedir el edge `comments` dos veces). */
interface FbCommentsPage {
  data?: {
    id: string
    message?: string
    created_time?: string
    is_hidden?: boolean
    from?: { id?: string; name?: string }
    parent?: { id?: string }
  }[]
}

const FB_API = 'https://graph.facebook.com/v25.0'
const FB_JSON = 'privado/facebook.json'
/** Cuándo se sondearon comentarios por última vez y el índice comentario → post para responder sin recorrer todo. */
const FB_SONDEO = 'privado/comentarios.json'
const FB_INDICE = 'privado/indice-comentarios.json'
/** El sondeo corre en el cron de cada minuto pero solo actúa cada 30 min. */
const SONDEO_CADA = 30 * 60000
/** Posts del feed que se miran por página en cada sondeo (los más recientes). */
const SONDEO_POSTS = 15
/** Las fotos de perfil de las páginas ya resueltas, por id de página (la URL firmada de Meta dura semanas). */
const fotosPagina = new Map<string, { t: number; url: string }>()

/** Las rutas de `/fb/…`, ya con el secreto de Hermit comprobado. */
async function facebook(req: Request, env: Env, url: URL): Promise<Response> {
  const json = (datos: unknown, status = 200) => Response.json(datos, { status })
  // texto-fijo: Facebook es solo del creador: sus errores van en español y sin clave
  const no = (error: string, status = 400) => json({ error }, status)
  const [, , ...resto] = url.pathname.split('/')
  const ruta = `/${resto.join('/')}`
  try {
    // La conexión la hace Hermit (canjea el código de OAuth con la app de Meta): aquí solo se guarda lo que trajo.
    if (ruta === '/token' && req.method === 'PUT') {
      const datos = await req.json<{
        user: { id: string; nombre: string }
        paginas: { id: string; nombre: string; token: string }[]
        caduca?: number
      }>()
      if (!datos.user?.nombre || !datos.paginas?.length) return no('Facebook no devolvió páginas a las que publicar.')
      await env.VIDEOS.put(FB_JSON, JSON.stringify({ ...datos, renovado: Date.now() } satisfies FbCuenta))
      return json({ cuenta: datos.user.nombre, paginas: datos.paginas.map(({ id, nombre }) => ({ id, nombre })) })
    }
    if (ruta === '/token' && req.method === 'DELETE') {
      await env.VIDEOS.delete(FB_JSON)
      return json({ cuenta: null })
    }
    if (ruta === '/cuenta' && req.method === 'GET') {
      const fb = await facebookGuardada(env)
      return json({
        cuenta: fb?.user.nombre ?? null,
        caduca: fb?.caduca,
        renovacion: fb?.error,
        paginas: (fb?.paginas ?? []).map(({ id, nombre }) => ({ id, nombre }))
      })
    }
    // La foto de perfil de una página, para pintarla en Opciones → Redes: se pide a Meta al momento
    // porque su URL caduca; por eso no se guarda.
    const fotoPagina = /^\/foto\/([\w-]+)$/.exec(ruta)
    if (fotoPagina && req.method === 'GET') {
      const fb = await facebookGuardada(env)
      const p = fb?.paginas.find((x) => x.id === fotoPagina[1])
      if (!p) return no('Esa página ya no está conectada.', 404)
      // La URL firmada de Meta dura semanas y la foto casi no cambia: se resuelve una vez al día.
      const guardada = fotosPagina.get(p.id)
      if (guardada && Date.now() - guardada.t < 86400000) return json({ url: guardada.url })
      const r = await fetch(
        `${FB_API}/${p.id}/picture?redirect=false&type=large&access_token=${encodeURIComponent(p.token)}`
      ).then((x) => x.json<{ data?: { url?: string } }>())
      const url = r.data?.url
      if (!url) return no('Facebook no devolvió la foto de esa página.')
      fotosPagina.set(p.id, { t: Date.now(), url })
      return json({ url })
    }
    // Se quita una página: deja de recibir videos; para volver a tenerla se reconecta la cuenta de Facebook.
    const pagina = /^\/paginas\/([\w-]+)$/.exec(ruta)
    if (pagina && req.method === 'DELETE') {
      const fb = await facebookGuardada(env)
      if (!fb?.paginas.some((p) => p.id === pagina[1])) return no('Esa página ya no está conectada.', 404)
      fb.paginas = fb.paginas.filter((p) => p.id !== pagina[1])
      await env.VIDEOS.put(FB_JSON, JSON.stringify(fb))
      return json({ ok: true })
    }

    const publicacion = /^\/publicaciones\/([0-9a-f-]{36})$/.exec(ruta)
    // Dejar (o volver a dejar) un video en una página, con su texto y su hora.
    if (publicacion && req.method === 'PUT') {
      const { caption, cuando, pagina: pid } = await req.json<{ caption: string; cuando: number; pagina: string }>()
      const ref = publicacion[1]
      const previo = await (await env.VIDEOS.get(`fb/cola/${ref}.json`))?.json<FbItem>()
      if (previo?.media || previo?.estado === 'publicado' || (await env.VIDEOS.head(`fb/hechas/${ref}.json`)))
        return json({ publicado: true })
      if (!(await env.VIDEOS.head(`videos/${ref}.mp4`))) return no('Ese video no está en la nube.', 409)
      const fb = await facebookGuardada(env)
      if (!fb?.paginas.some((p) => p.id === pid)) return no('Esa página ya no está conectada a Facebook.')
      await fbGuardar(env, { ref, caption, cuando, pagina: pid, estado: 'espera' })
      return json({ ok: true })
    }
    // Quitar uno que aún no sale: su video se borra con él.
    if (publicacion && req.method === 'DELETE') {
      await env.VIDEOS.delete([
        `fb/cola/${publicacion[1]}.json`,
        `fb/hechas/${publicacion[1]}.json`,
        `videos/${publicacion[1]}.mp4`
      ])
      return json({ ok: true })
    }
    if (ruta === '/publicaciones' && req.method === 'GET') {
      const items: FbItem[] = []
      for (const prefijo of ['fb/cola/', 'fb/hechas/'])
        for (const o of (await env.VIDEOS.list({ prefix: prefijo })).objects) {
          const item = await (await env.VIDEOS.get(o.key))?.json<FbItem>()
          if (item) items.push({ ...item, caption: item.caption.slice(0, 80) })
        }
      return json(items)
    }

    /* ---- Publicaciones de texto, foto o enlace (no video) ---- */

    // La imagen de una publicación de foto: cuerpo crudo, como los videos pero sin partes (Meta pide menos de 8 MB).
    const foto = /^\/fotos\/([0-9a-f-]{36})$/.exec(ruta)
    if (foto && req.method === 'PUT') {
      const tipo = req.headers.get('content-type') ?? ''
      if (!tipo.startsWith('image/')) return no('Eso no es una imagen.')
      if (!req.body) return no('La imagen llegó vacía.')
      const bytes = await new Response(req.body).arrayBuffer()
      if (bytes.byteLength > 8 * 1024 * 1024) return no('La imagen pasa de 8 MB: Facebook no la acepta.')
      await env.VIDEOS.put(`fb/fotos/${foto[1]}`, bytes, { httpMetadata: { contentType: tipo } })
      return json({ ok: true })
    }
    // La imagen de una publicación, para enseñarla en «Mis publicaciones» mientras espera su hora.
    if (foto && req.method === 'GET') {
      const objeto = await env.VIDEOS.get(`fb/fotos/${foto[1]}`)
      if (!objeto) return no('La foto ya no está en la nube.', 404)
      return new Response(objeto.body, {
        headers: {
          'content-type': objeto.httpMetadata?.contentType ?? 'image/jpeg',
          'cache-control': 'private, max-age=3600'
        }
      })
    }
    // Dejar (o volver a dejar) una publicación con su página y su hora.
    const post = /^\/posts\/([0-9a-f-]{36})$/.exec(ruta)
    if (post && req.method === 'PUT') {
      const { tipo, texto, link, foto: fid, cuando, pagina: pid } = await req.json<Partial<FbPost>>()
      if (!['texto', 'foto', 'enlace'].includes(tipo ?? '')) return no('El tipo tiene que ser texto, foto o enlace.')
      if (typeof cuando !== 'number' || !Number.isFinite(cuando)) return no('Falta la hora de publicación.')
      const fb = await facebookGuardada(env)
      const pagina = fb?.paginas.find((p) => p.id === pid)
      if (!pagina) return no('Esa página ya no está conectada a Facebook.')
      if (tipo === 'texto' && !texto?.trim()) return no('La publicación no tiene texto.')
      if (tipo === 'enlace' && !/^https?:\/\//.test(link ?? ''))
        return no('El enlace tiene que empezar por http:// o https://.')
      if (tipo === 'foto') {
        if (typeof fid !== 'string' || !(await env.VIDEOS.head(`fb/fotos/${fid}`)))
          return no('Falta la foto: súbela primero.')
      }
      const previo = await (await env.VIDEOS.get(`fb/posts/cola/${post[1]}.json`))?.json<FbPost>()
      if (previo?.media || previo?.estado === 'publicado' || (await env.VIDEOS.head(`fb/posts/hechas/${post[1]}.json`)))
        return json({ publicado: true })
      const item: FbPost = {
        ref: post[1],
        tipo: tipo as FbPost['tipo'],
        texto: texto ?? '',
        ...(link ? { link } : {}),
        ...(fid ? { foto: fid } : {}),
        cuando,
        creado: previo?.creado ?? Date.now(),
        pagina: pid!,
        estado: 'espera'
      }
      await fbGuardarPost(env, item)
      return json({ ok: true })
    }
    // Quitar una que aún no sale: su foto se borra con ella.
    if (post && req.method === 'DELETE') {
      const viejo = await (await env.VIDEOS.get(`fb/posts/cola/${post[1]}.json`))?.json<FbPost>()
      await env.VIDEOS.delete([
        `fb/posts/cola/${post[1]}.json`,
        `fb/posts/hechas/${post[1]}.json`,
        ...(viejo?.foto ? [`fb/fotos/${viejo.foto}`] : [])
      ])
      return json({ ok: true })
    }
    if (ruta === '/posts' && req.method === 'GET') {
      const items: FbPost[] = []
      for (const prefijo of ['fb/posts/cola/', 'fb/posts/hechas/'])
        for (const o of (await env.VIDEOS.list({ prefix: prefijo, include: ['customMetadata'] })).objects) {
          const m = o.customMetadata ?? {}
          // Leer el JSON completo para obtener el texto completo (los metadatos lo truncan a 80 caracteres).
          const item = await (await env.VIDEOS.get(o.key))?.json<FbPost>()
          if (item) {
            items.push({
              ...item,
              ref: o.key.slice(prefijo.length).replace(/\.json$/, '')
            })
            continue
          }
          // Fallback: si no se puede leer el JSON, usar los metadatos (texto truncado).
          if (m.tipo) {
            items.push({
              ref: o.key.slice(prefijo.length).replace(/\.json$/, ''),
              tipo: m.tipo as FbPost['tipo'],
              texto: m.texto ?? '',
              ...(m.link ? { link: m.link } : {}),
              ...(m.foto ? { foto: m.foto } : {}),
              cuando: Number(m.cuando),
              pagina: m.pagina ?? '',
              estado: (m.estado as FbPost['estado']) ?? 'espera',
              ...(m.media ? { media: m.media } : {}),
              ...(m.error ? { error: m.error } : {})
            })
          }
        }
      return json(items)
    }

    /* ---- Comentarios y contadores de las páginas ---- */

    // Los posts con sus comentarios, tal como los dejó el último sondeo del cron.
    if (ruta === '/comentarios' && req.method === 'GET') {
      const items: FbPostComentarios[] = []
      for (const o of (await env.VIDEOS.list({ prefix: 'fb/comentarios/' })).objects) {
        if (o.key.split('/').length !== 4) continue
        const item = await (await env.VIDEOS.get(o.key))?.json<FbPostComentarios>()
        if (item) items.push(item)
      }
      return json(items.sort((a, b) => b.actualizado - a.actualizado))
    }
    // Pedir un sondeo ya, sin esperar al cron: tras publicar o para mirar la bandeja al momento. `?pagina=<id>`
    // limita el sondeo a una sola página. Devuelve los errores por página para que se vean en vez de quedar en silencio.
    if (ruta === '/comentarios/sondear' && req.method === 'POST') {
      return json(
        await sondearComentarios(
          env,
          true,
          url.searchParams.get('pagina') ?? undefined,
          url.searchParams.get('fresco') === '1'
        )
      )
    }
    // Actuar sobre un comentario: responder, ocultar/mostrar o borrar. El token es el de su página.
    const comentario = /^\/comentarios\/(responder|ocultar|borrar)$/.exec(ruta)
    if (comentario && req.method === 'POST') {
      const {
        comentario: cid,
        mensaje,
        oculto
      } = await req.json<{ comentario?: string; mensaje?: string; oculto?: boolean }>()
      if (!cid || !/^[\w]+$/.test(cid)) return no('Falta el comentario.')
      const fb = await facebookGuardada(env)
      const dueno = (await (await env.VIDEOS.get(FB_INDICE))?.json<Record<string, { p: string; m: string }>>())?.[cid]
      const pagina = fb?.paginas.find((p) => p.id === dueno?.p)
      if (!pagina) return no('Ese comentario ya no está en la nube: que corra el sondeo otra vez.', 404)
      const operacion = comentario[1]
      if (operacion === 'responder') {
        if (!mensaje?.trim()) return no('La respuesta está vacía.')
        await fbGraph(`/${cid}/comments`, pagina.token, { message: mensaje.trim() })
      } else if (operacion === 'ocultar') {
        await fbGraph(`/${cid}`, pagina.token, { is_hidden: oculto ? 'true' : 'false' })
        if (dueno) await marcarComentario(env, dueno.p, dueno.m, cid, { oculto: !!oculto })
      } else {
        await fbGraph(`/${cid}`, pagina.token, undefined, 'DELETE')
        if (dueno) await marcarComentario(env, dueno.p, dueno.m, cid, { borrado: true })
      }
      return json({ ok: true })
    }
  } catch (e) {
    return json({ error: mensaje(e) }, 400)
  }
  return no('No existe', 404)
}

const facebookGuardada = async (env: Env) => (await env.VIDEOS.get(FB_JSON))?.json<FbCuenta>() ?? null

/** Publica el video en la página a su hora: Meta baja el archivo de `/v/<ref>.mp4` y crea el post. */
async function avanzarFb(env: Env, fb: FbCuenta, item: FbItem) {
  const pagina = fb.paginas.find((p) => p.id === item.pagina)
  // texto-fijo: Facebook es solo del creador
  if (!pagina) throw new Error('Esa página ya no está conectada a Facebook: vuelve a conectarla en Hermit.')
  const { id } = await fbGraph<{ id: string }>(`/${pagina.id}/videos`, pagina.token, {
    file_url: `${env.ORIGEN}/v/${item.ref}.mp4`,
    description: item.caption
  })
  Object.assign(item, { estado: 'publicado', media: id })
}

/** Como `guardar`, pero en `fb/`: lo que salió pasa a `fb/hechas/` con su video ya borrado. */
async function fbGuardar(env: Env, item: FbItem) {
  const hecho =
    item.estado === 'publicado' &&
    (await env.VIDEOS.delete(`videos/${item.ref}.mp4`).then(
      () => true,
      () => false
    ))
  await env.VIDEOS.put(`${hecho ? 'fb/hechas' : 'fb/cola'}/${item.ref}.json`, JSON.stringify(item), {
    customMetadata: { cuando: String(item.cuando), estado: item.estado }
  })
  if (hecho) await env.VIDEOS.delete(`fb/cola/${item.ref}.json`)
}

/** Publica la publicación en la página a su hora: texto y enlace van al feed; la foto se sube desde R2 como `source`. */
async function avanzarPost(env: Env, fb: FbCuenta, post: FbPost) {
  const pagina = fb.paginas.find((p) => p.id === post.pagina)
  // texto-fijo: Facebook es solo del creador
  if (!pagina) throw new Error('Esa página ya no está conectada a Facebook: vuelve a conectarla en Hermit.')
  if (post.tipo === 'foto') {
    const objeto = await env.VIDEOS.get(`fb/fotos/${post.foto}`)
    // texto-fijo: Facebook es solo del creador
    if (!objeto) throw new Error('La foto ya no está en la nube: programa la publicación otra vez.')
    const ext =
      { 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[objeto.httpMetadata?.contentType ?? ''] ?? 'jpg'
    const form = new FormData()
    form.set('source', await objeto.blob(), `foto.${ext}`)
    if (post.texto.trim()) form.set('caption', post.texto)
    // Meta devuelve el id de la foto y el del post del feed (`post_id`); las tarjetas de comentarios buscan por el
    // id del post, así que hay que quedarse con ese. Si no viene, se pregunta por la foto y, en último caso, se mira
    // el feed de la página: el post que acaba de salir es el último.
    const { id, post_id } = await fbGraph<{ id: string; post_id?: string }>(`/${pagina.id}/photos`, pagina.token, form)
    let media = post_id
    if (!media) media = (await fbGraph<{ post_id?: string }>(`/${id}`, pagina.token, { fields: 'post_id' })).post_id
    if (!media) {
      const feed = await fbGraph<{ data?: { id: string; message?: string }[] }>(
        `/${pagina.id}/feed?fields=id,message&limit=5`,
        pagina.token
      )
      const postsDelFeed = feed.data ?? []
      media =
        postsDelFeed.find((p) => post.texto.trim() && (p.message ?? '').includes(post.texto.trim().slice(0, 40)))?.id ??
        postsDelFeed[0]?.id
    }
    Object.assign(post, { estado: 'publicado', media: media ?? id })
    return
  }
  const datos: Record<string, string> = {}
  if (post.texto.trim()) datos.message = post.texto
  if (post.tipo === 'enlace') datos.link = post.link ?? ''
  const { id } = await fbGraph<{ id: string }>(`/${pagina.id}/feed`, pagina.token, datos)
  Object.assign(post, { estado: 'publicado', media: id })
}

/** Como `fbGuardar`, pero en `fb/posts/` y borrando la foto cuando la publicación ya salió. */
async function fbGuardarPost(env: Env, post: FbPost) {
  const hecho =
    post.estado === 'publicado' &&
    (post.foto
      ? await env.VIDEOS.delete(`fb/fotos/${post.foto}`).then(
          () => true,
          () => false
        )
      : true)
  await env.VIDEOS.put(`${hecho ? 'fb/posts/hechas' : 'fb/posts/cola'}/${post.ref}.json`, JSON.stringify(post), {
    // Lo que enseña la tarjeta, para que `GET /posts` arme la lista sin bajar cada objeto. Se recorta para no pasar el
    // límite de 2 KB de los metadatos de R2.
    customMetadata: {
      cuando: String(post.cuando),
      estado: post.estado,
      tipo: post.tipo,
      texto: post.texto.slice(0, 80),
      pagina: post.pagina,
      ...(post.link ? { link: post.link.slice(0, 400) } : {}),
      ...(post.foto ? { foto: post.foto } : {}),
      ...(post.media ? { media: post.media } : {}),
      ...(post.error ? { error: post.error.slice(0, 200) } : {})
    }
  })
  if (hecho) await env.VIDEOS.delete(`fb/posts/cola/${post.ref}.json`)
}

/* ---- Comentarios de Facebook ---- */

/**
 * Lee el feed de cada página conectada y guarda los comentarios y contadores de sus posts recientes en
 * `fb/comentarios/<pagina>/<post>.json`. Un GET por página para el feed (likes, shares y el contador de comentarios)
 * y un GET extra por post que tenga comentarios (`/{post}/comments`, la misma llamada que usa el otro proyecto en
 * producción). Corre en el cron pero solo actúa cada `SONDEO_CADA`; `forzar` lo pide ya (Hermit, tras publicar o al
 * abrir la bandeja). Un fallo de una página no frena a las demás.
 */
async function sondearComentarios(
  env: Env,
  forzar = false,
  soloPagina?: string,
  fresco = false
): Promise<{ errores: string[] }> {
  const errores: string[] = []
  const ahora = Date.now()
  const marca = await (await env.VIDEOS.get(FB_SONDEO))?.json<{ ultima: number }>()
  if (!forzar && marca && ahora - marca.ultima < SONDEO_CADA) return { errores }
  // La marca solo se mueve con el sondeo completo: pedir una sola página no retrasa al cron de las demás.
  if (!soloPagina) await env.VIDEOS.put(FB_SONDEO, JSON.stringify({ ultima: ahora }))
  const fb = await facebookGuardada(env)
  if (!fb) return { errores }
  // `soloPagina` viene de «Sondear ahora» con una página elegida: solo esa gasta llamadas a Meta.
  const paginas = soloPagina ? fb.paginas.filter((p) => p.id === soloPagina) : fb.paginas
  const indice: Record<string, { p: string; m: string }> =
    (await (await env.VIDEOS.get(FB_INDICE))?.json<Record<string, { p: string; m: string }>>()) ?? {}
  // Las páginas y los posts son independientes: todo en paralelo para que el sondeo tarde lo que tarda la llamada
  // más lenta a Meta, no la suma de todas.
  const porPagina = await Promise.all(
    paginas.map(async (pagina) => {
      try {
        const r = await fbGraph<{ data?: FbFeedPost[] }>(
          `/${pagina.id}/feed?fields=id,message,created_time,likes.summary(true),shares,comments.summary(true)&limit=${SONDEO_POSTS}`,
          pagina.token
        )
        return await Promise.all(
          (r.data ?? []).map(async (p) => {
            // Los comentarios se piden aparte: la Graph API no permite expandir `comments` con datos y con summary
            // en la misma consulta del feed. Si el contador no cambió desde el último sondeo se reusan los guardados
            // y no se gasta la llamada a Meta — así «Actualizar» solo trabaja donde hubo movimiento.
            const totalComentarios = p.comments?.summary?.total_count ?? 0
            let comentarios: FbComentario[] | null = null
            // `filter=stream` trae también las respuestas (con su `parent`): sin él la API solo devuelve los
            // comentarios de primer nivel y las contestaciones de la página nunca aparecerían en la bandeja.
            // `fresco` (tras responder desde la app) fuerza el refetch aunque el contador no se haya movido aún.
            if (totalComentarios > 0) {
              const viejo = fresco
                ? null
                : await (await env.VIDEOS.get(`fb/comentarios/${pagina.id}/${p.id}.json`))?.json<FbPostComentarios>()
              if (viejo?.total === totalComentarios) comentarios = viejo.comentarios
            }
            if (comentarios === null && totalComentarios > 0) {
              try {
                const c = await fbGraph<FbCommentsPage>(
                  `/${p.id}/comments?fields=id,message,created_time,is_hidden,from,parent{id}&filter=stream&limit=100`,
                  pagina.token
                )
                comentarios = (c.data ?? []).map((x) => ({
                  id: x.id,
                  de: x.from?.name ?? 'Alguien',
                  mensaje: x.message ?? '',
                  creado: x.created_time ? Date.parse(x.created_time) : ahora,
                  oculto: !!x.is_hidden,
                  mio: x.from?.id === pagina.id,
                  ...(x.parent?.id ? { padre: x.parent.id } : {})
                }))
              } catch (e) {
                // Si los comentarios de un post fallan no se pisa lo guardado: se conserva lo anterior y se reporta.
                errores.push(`${pagina.nombre} · ${p.id}: ${mensaje(e)}`)
                return null
              }
            }
            return { pagina, p, comentarios: comentarios ?? [], total: totalComentarios }
          })
        )
      } catch (e) {
        // Una página que falla (permisos, rate limit de Meta) no frena el sondeo de las demás, pero el error se reporta.
        errores.push(`${pagina.nombre}: ${mensaje(e)}`)
        return [] as ({
          pagina: (typeof fb.paginas)[number]
          p: FbFeedPost
          comentarios: FbComentario[]
          total: number
        } | null)[]
      }
    })
  )
  const guardados = porPagina
    .flat()
    .filter(
      (x): x is { pagina: (typeof fb.paginas)[number]; p: FbFeedPost; comentarios: FbComentario[]; total: number } =>
        !!x
    )
  await Promise.all(
    guardados.map(async ({ pagina, p, comentarios, total }) => {
      const datos: FbPostComentarios = {
        post: p.id,
        pagina: pagina.id,
        texto: (p.message ?? '').replace(/\s+/g, ' ').slice(0, 300),
        cuando: p.created_time ? Date.parse(p.created_time) : ahora,
        actualizado: ahora,
        likes: p.likes?.summary?.total_count ?? 0,
        shares: typeof p.shares === 'number' ? p.shares : (p.shares?.count ?? 0),
        total,
        comentarios
      }
      await env.VIDEOS.put(`fb/comentarios/${pagina.id}/${p.id}.json`, JSON.stringify(datos))
      for (const c of comentarios) indice[c.id] = { p: pagina.id, m: p.id }
    })
  )
  // Las fotos publicadas antes de guardar el id del post conservaban el de la foto (sin `pagina_` delante): si el
  // feed trae un post con el mismo texto y página, se les corrige `media` para que comentarios y contadores hagan match.
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
  const hechas = (await env.VIDEOS.list({ prefix: 'fb/posts/hechas/', include: ['customMetadata'] })).objects
  for (const { pagina, p } of guardados) {
    const textoFeed = norm(p.message ?? '').slice(0, 50)
    if (!textoFeed) continue
    const candidato = hechas.find((o) => {
      const m = o.customMetadata ?? {}
      return (
        m.pagina === pagina.id &&
        m.estado === 'publicado' &&
        typeof m.media === 'string' &&
        !m.media.includes('_') &&
        norm(m.texto ?? '').slice(0, 50) === textoFeed
      )
    })
    if (!candidato) continue
    const post = await (await env.VIDEOS.get(candidato.key))?.json<FbPost>()
    if (!post || post.media?.includes('_')) continue
    post.media = p.id
    await fbGuardarPost(env, post)
  }
  await env.VIDEOS.put(FB_INDICE, JSON.stringify(indice))
  return { errores }
}

/** Marca un comentario en su JSON guardado (oculto o borrado) sin esperar al próximo sondeo. */
async function marcarComentario(
  env: Env,
  pagina: string,
  post: string,
  cid: string,
  cambio: { oculto?: boolean; borrado?: boolean }
) {
  const objeto = await env.VIDEOS.get(`fb/comentarios/${pagina}/${post}.json`)
  const datos = await objeto?.json<FbPostComentarios>()
  if (!datos) return
  if (cambio.borrado) datos.comentarios = datos.comentarios.filter((c) => c.id !== cid)
  else {
    const c = datos.comentarios.find((x) => x.id === cid)
    if (c && cambio.oculto !== undefined) c.oculto = cambio.oculto
  }
  datos.actualizado = Date.now()
  await env.VIDEOS.put(`fb/comentarios/${pagina}/${post}.json`, JSON.stringify(datos))
}

async function fbGraph<T = unknown>(
  ruta: string,
  token: string,
  datos?: Record<string, string> | FormData,
  metodo?: string
): Promise<T> {
  const res = await fetch(`${FB_API}${ruta}`, {
    method: metodo ?? (datos ? 'POST' : 'GET'),
    headers: { authorization: `Bearer ${token}` },
    ...(datos ? { body: datos instanceof FormData ? datos : new URLSearchParams(datos) } : {})
  }).catch((e) => {
    // texto-fijo: Facebook es solo del creador
    throw new Pasajero({ error: `No llegué a Facebook: ${mensaje(e)}` })
  })
  const json = await res
    .json<{ error?: { message?: string; is_transient?: boolean } }>()
    .catch(() => ({ error: undefined }))
  if (res.ok && !json.error) return json as T
  const texto = `Facebook: ${json.error?.message ?? `respondió ${res.status}`}`
  throw res.status >= 500 || json.error?.is_transient ? new Pasajero({ error: texto }) : new Error(texto)
}
