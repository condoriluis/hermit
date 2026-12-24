import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { z } from 'zod'
import { primeraLinea } from '../../shared/errores.ts'
import { fechaRitmo } from '../../shared/ritmo.ts'
import type { AvisoRedes, BorradorFB, Cuenta, ServerPush } from '../../shared/types.ts'
import { guardar as guardarArchivo } from '../disco.ts'
import { servir } from '../etapas.ts'
import { bytes, cuerpo as body, json } from '../http.ts'
import type { ModuloRed } from './modulo.ts'
import { nube, nubeRespuesta } from './nube.ts'

/**
 * Los posts de Facebook sin video (texto, foto o enlace): su cola en la nube, sus borradores con su papelera y sus fotos.
 * `index.ts` pone lo que es de todas las redes (los datos, los destinos y sus huecos) y mira antes el permiso del creador
 * y si `redes.json` se pudo leer.
 */

const EXT_FOTO: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
}

/** Un post de texto/foto/enlace que espera (o ya salió) en la nube, con su hora en hora local. */
type PostFB = {
  ref: string
  tipo: 'texto' | 'foto' | 'enlace'
  texto: string
  link?: string
  foto?: string
  cuando: string
  creado?: number
  pagina: string
  estado: 'espera' | 'publicado' | 'error'
  error?: string
}
const aPostsFb = (
  lista: {
    ref: string
    tipo: 'texto' | 'foto' | 'enlace'
    texto: string
    link?: string
    foto?: string
    cuando: number
    creado?: number
    pagina: string
    estado: 'espera' | 'publicado' | 'error'
    error?: string
  }[]
): PostFB[] => lista.map((p) => ({ ...p, cuando: fechaRitmo(new Date(p.cuando)) }))

/** Lo que pone `index.ts`. */
interface Redes<D> {
  datos: { facebook: { paginas: Cuenta[]; borradores: BorradorFB[]; papelera: BorradorFB[] } }
  /** Escribe `redes.json` y avisa a la interfaz. */
  guardar: () => void
  avisar: (msg: ServerPush) => void
  aviso: () => AvisoRedes
  destinos: () => D[]
  /** El primer hueco libre de un destino; con `posts`, el del ritmo de sus posts. */
  hueco: (d: D, tomados?: Set<string>, posts?: boolean) => string
  enFecha: (s: string) => number
  miniatura?: (imagen: string) => Promise<string>
  previa?: (imagen: string) => Promise<string>
}

export function publicacionesFacebook<D extends { red: ModuloRed; cuenta?: Cuenta }>(
  app: string,
  { datos, guardar, avisar, aviso, destinos, hueco, enFecha, miniatura, previa }: Redes<D>
) {
  // La copia local de las fotos de Facebook: la tarjeta de «Mis publicaciones» no espera a bajarlas de la nube, y siguen
  // viéndose después de publicarse (la nube borra la foto al salir). La llave es la `ref`, que no se repite.
  const fotosFb = join(app, 'data', 'redes', 'fotos')
  function fotoLocal(ref: string): string | undefined {
    for (const ext of ['jpg', 'png', 'webp', 'gif']) {
      const f = join(fotosFb, `${ref}.${ext}`)
      if (existsSync(f)) return f
    }
    return undefined
  }
  function guardarFoto(ref: string, tipo: string, crudo: Uint8Array): string {
    const ext = EXT_FOTO[tipo.split(';')[0].trim().toLowerCase()] ?? 'jpg'
    const f = join(fotosFb, `${ref}.${ext}`)
    mkdirSync(fotosFb, { recursive: true })
    guardarArchivo(f, crudo)
    return f
  }
  /** La foto de la nube, bajada una sola vez: las siguientes veces sale del disco aunque la nube ya la haya borrado. */
  async function bajarFoto(ref: string): Promise<string | undefined> {
    const r = await nubeRespuesta(`/fb/fotos/${ref}`)
    if (!r.ok || !r.body) return undefined
    return guardarFoto(ref, r.headers.get('content-type') ?? 'image/jpeg', new Uint8Array(await r.arrayBuffer()))
  }
  let postsFb: PostFB[] = []
  /** Lee la cola de publicaciones de Facebook de la nube; la usan `sincronizar` y los endpoints que la necesitan fresca. */
  async function leerPostsFb() {
    try {
      postsFb = aPostsFb(await nube<Parameters<typeof aPostsFb>[0]>('/fb/posts'))
    } catch {
      /* sin nube o sin Facebook: los posts simplemente no cuentan todavía */
    }
  }

  /** Las rutas `/api/redes/facebook/…` de los posts. Devuelve si atendió la petición. */
  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const path = url.pathname
    const post = req.method === 'POST'

    // Publicaciones de Facebook (texto, foto, enlace): la cola vive en la nube con los tokens, así que
    // salen a su hora aunque este PC esté apagado. La foto viaja cruda al bucket `videos` como `fb/fotos/…`.
    if (path === '/api/redes/facebook/posts' && req.method === 'GET') {
      try {
        const lista = await nube<Parameters<typeof aPostsFb>[0]>('/fb/posts')
        postsFb = aPostsFb(lista)
        return json(res, 200, lista)
      } catch (err) {
        return json(res, 502, { error: primeraLinea(err) })
      }
    }
    if (path === '/api/redes/facebook/posts' && post) {
      const { tipo, texto, link, foto, cuando, pagina } = await body(
        req,
        z.object({
          tipo: z.string().optional(),
          texto: z.string().optional(),
          link: z.string().optional(),
          foto: z.string().optional(),
          cuando: z.string().optional(),
          pagina: z.string().optional()
        })
      )
      if (tipo !== 'texto' && tipo !== 'foto' && tipo !== 'enlace')
        return json(res, 400, { error: 'Tipo de publicación no válido' })
      if (!texto?.trim() && !link?.trim() && !foto)
        return json(res, 400, { error: 'Falta el texto, el enlace o la foto' })
      if (!/^[\w-]{1,64}$/.test(pagina ?? '')) return json(res, 400, { error: 'Falta la página de Facebook' })
      const cuandoMs = Date.parse(cuando ?? '')
      if (!Number.isFinite(cuandoMs) || cuandoMs < Date.now() - 60_000)
        return json(res, 400, { error: 'La fecha de publicación no es válida' })
      const ref = randomUUID()
      try {
        await nube(`/fb/posts/${ref}`, {
          method: 'PUT',
          body: JSON.stringify({
            tipo,
            texto: texto?.trim() || undefined,
            link: link?.trim() || undefined,
            foto,
            cuando: cuandoMs,
            pagina
          })
        })
        postsFb.push({
          ref,
          tipo,
          texto: texto?.trim() ?? '',
          ...(link?.trim() ? { link: link.trim() } : {}),
          ...(foto ? { foto } : {}),
          cuando: fechaRitmo(new Date(cuandoMs)),
          pagina: pagina!,
          estado: 'espera'
        })
      } catch (err) {
        return json(res, 502, { error: primeraLinea(err) })
      }
      return json(res, 200, { ok: true, ref })
    }
    const postFb = /^\/api\/redes\/facebook\/posts\/([\w-]+)$/.exec(path)
    if (postFb && post) {
      try {
        await nube(`/fb/posts/${postFb[1]}`, { method: 'DELETE' })
        postsFb = postsFb.filter((p) => p.ref !== postFb[1])
        return json(res, 200, { ok: true })
      } catch (err) {
        return json(res, 502, { error: primeraLinea(err) })
      }
    }
    // Los borradores de la card «Publicación para Facebook»: posts escritos por el agente que esperan en «Mis
    // publicaciones» hasta que alguien los programe, como un video espera en «Mis videos». El POST crea o actualiza:
    // con el `hilo` (la carpeta) del que viene, el mismo hilo pisa su propio borrador al iterar.
    if (path === '/api/redes/facebook/borradores' && !post) return json(res, 200, datos.facebook.borradores)
    if (path === '/api/redes/facebook/borradores' && post) {
      // `link` y `foto` en `null` (la skill, `lista.mjs`) quitan los que tenía.
      const b = await body(
        req,
        z.object({
          id: z.string().optional(),
          hilo: z.string().optional(),
          titulo: z.string().optional(),
          texto: z.string().optional(),
          link: z.string().nullish(),
          foto: z.string().nullish()
        })
      )
      if (!b.texto?.trim() && !b.link?.trim() && !b.foto)
        return json(res, 400, { error: 'El borrador no tiene texto, enlace ni foto.' })
      if (b.link?.trim() && !/^https?:\/\//.test(b.link.trim()))
        return json(res, 400, { error: 'El enlace tiene que empezar por http:// o https://' })
      const previo = datos.facebook.borradores.find((x) => (b.id && x.id === b.id) || (b.hilo && x.hilo === b.hilo))
      const borrador: BorradorFB = {
        id: previo?.id ?? b.id ?? randomUUID(),
        ...(b.hilo ? { hilo: b.hilo } : {}),
        titulo: b.titulo?.trim() || previo?.titulo || 'Publicación',
        texto: b.texto?.trim() ?? previo?.texto ?? '',
        ...(b.link === null
          ? {}
          : b.link?.trim()
            ? { link: b.link.trim() }
            : previo?.link
              ? { link: previo.link }
              : {}),
        ...(b.foto === null ? {} : b.foto ? { foto: b.foto } : previo?.foto ? { foto: previo.foto } : {}),
        creado: previo?.creado ?? Date.now()
      }
      datos.facebook.borradores = [...datos.facebook.borradores.filter((x) => x.id !== borrador.id), borrador].sort(
        (a, b2) => b2.creado - a.creado
      )
      guardar()
      avisar({ type: 'redes', aviso: aviso() })
      return json(res, 200, { ok: true, borrador })
    }
    // Los borradores eliminados van a la papelera interna (se pueden restaurar; se borran a los 7 días).
    // `{ definitivo: true }` es distinto: el borrador se consumió (se programó o publicó) y no tiene nada que
    // restaurar — se quita del todo en vez de ensuciar la papelera con cosas que el usuario no descartó.
    const borradorFb = /^\/api\/redes\/facebook\/borradores\/([\w-]+)$/.exec(path)
    if (borradorFb && post) {
      const { definitivo } = await body(req, z.object({ definitivo: z.boolean().optional() }))
      const borrador = datos.facebook.borradores.find((b) => b.id === borradorFb[1])
      if (borrador) {
        datos.facebook.borradores = datos.facebook.borradores.filter((b) => b.id !== borradorFb[1])
        if (!definitivo)
          datos.facebook.papelera = [...datos.facebook.papelera, { ...borrador, eliminado: Date.now() }].slice(-50)
        guardar()
        avisar({ type: 'redes', aviso: aviso() })
      }
      return json(res, 200, { ok: true })
    }
    // La papelera de borradores de Facebook: se pueden restaurar o borrar para siempre.
    if (path === '/api/redes/facebook/papelera' && !post) return json(res, 200, datos.facebook.papelera)
    const papeleraFb = /^\/api\/redes\/facebook\/papelera\/([\w-]+)$/.exec(path)
    if (papeleraFb && post) {
      const { accion } = await body(req, z.object({ accion: z.enum(['restaurar', 'borrar']).optional() }))
      const borrador = datos.facebook.papelera.find((b) => b.id === papeleraFb[1])
      if (!borrador) return json(res, 404, { error: 'Ese borrador ya no está en la papelera.' })
      if (accion === 'restaurar') {
        datos.facebook.papelera = datos.facebook.papelera.filter((b) => b.id !== papeleraFb[1])
        datos.facebook.borradores = [
          ...datos.facebook.borradores,
          {
            id: borrador.id,
            hilo: borrador.hilo,
            titulo: borrador.titulo,
            texto: borrador.texto,
            link: borrador.link,
            foto: borrador.foto,
            creado: borrador.creado
          }
        ].sort((a, b) => b.creado - a.creado)
      } else {
        datos.facebook.papelera = datos.facebook.papelera.filter((b) => b.id !== papeleraFb[1])
      }
      guardar()
      avisar({ type: 'redes', aviso: aviso() })
      return json(res, 200, { ok: true })
    }
    // El siguiente hueco libre del ritmo de cada página elegida, para que la interfaz lo enseñe antes de programar.
    if (path === '/api/redes/facebook/huecos' && !post) {
      const ids = (new URL(req.url ?? '', 'http://x').searchParams.get('paginas') ?? '').split(',').filter(Boolean)
      await leerPostsFb()
      const salida: Record<string, string> = {}
      for (const id of ids) {
        const d = destinos().find((x) => x.red.id === 'facebook' && x.cuenta?.id === id)
        if (d) salida[id] = hueco(d, undefined, true)
      }
      return json(res, 200, { paginas: salida })
    }
    // Programar un post en las páginas elegidas: cada una toma su siguiente hueco libre del ritmo, sin pisar videos ni posts.
    if (path === '/api/redes/facebook/programar' && post) {
      const { texto, link, foto, paginas, porPagina, hilo } = await body(
        req,
        z.object({
          texto: z.string().optional(),
          link: z.string().optional(),
          foto: z.string().optional(),
          paginas: z.array(z.string()).optional(),
          porPagina: z.record(z.string(), z.string()).optional(),
          hilo: z.string().optional()
        })
      )
      const linkOk = !link?.trim() || /^https?:\/\//.test(link.trim())
      if (!linkOk) return json(res, 400, { error: 'El enlace tiene que empezar por http:// o https://' })
      const ids = [...new Set(paginas ?? [])].filter((id) => datos.facebook.paginas.some((p) => p.id === id))
      if (!ids.length) return json(res, 400, { error: 'Elige al menos una página de Facebook' })
      // Cada página puede llevar su propio texto (`porPagina`); la que no tenga usa el general. El texto solo es
      // obligatorio cuando el post es solo texto: una foto o un enlace se publican sin pie (la imagen ya dice todo).
      const textos = new Map(ids.map((id) => [id, porPagina?.[id]?.trim() || texto?.trim() || '']))
      const tipo = foto ? 'foto' : link?.trim() ? 'enlace' : 'texto'
      if (tipo === 'texto') {
        const vacia = ids.find((id) => !textos.get(id))
        if (vacia)
          return json(res, 400, {
            error: `Falta el texto de «${datos.facebook.paginas.find((p) => p.id === vacia)?.nombre ?? vacia}»`
          })
      }
      await leerPostsFb()
      const hechos: { ref: string; pagina: string; cuando: string }[] = []
      try {
        for (const id of ids) {
          const d = destinos().find((x) => x.red.id === 'facebook' && x.cuenta?.id === id)
          if (!d) continue
          const cuando = hueco(d, undefined, true)
          const ref = randomUUID()
          const suyo = textos.get(id)!
          await nube(`/fb/posts/${ref}`, {
            method: 'PUT',
            body: JSON.stringify({
              tipo,
              texto: suyo,
              ...(link?.trim() ? { link: link.trim() } : {}),
              ...(foto ? { foto } : {}),
              cuando: enFecha(cuando),
              pagina: id
            })
          })
          postsFb.push({
            ref,
            tipo,
            texto: suyo,
            ...(link?.trim() ? { link: link.trim() } : {}),
            ...(foto ? { foto } : {}),
            cuando,
            pagina: id,
            estado: 'espera'
          })
          hechos.push({ ref, pagina: id, cuando })
          // Si viene de un borrador con hilo, guarda el ref en publicacion.json para que se cree la pieza programada.
          if (hilo) {
            const carpeta = join(process.cwd(), 'facebook-posts', hilo)
            const jsonFile = join(carpeta, 'publicacion.json')
            if (existsSync(jsonFile)) {
              try {
                const datosJson = JSON.parse(readFileSync(jsonFile, 'utf8'))
                datosJson.ref = ref
                datosJson.pagina = id
                datosJson.cuando = cuando
                guardarArchivo(jsonFile, JSON.stringify(datosJson, null, 2))
              } catch (err) {
                // El post ya está en la cola de la nube: se dice aquí, y la respuesta sigue siendo que se programó.
                console.error(`redes: no pude apuntar el post en ${jsonFile}:`, primeraLinea(err))
              }
            }
          }
        }
      } catch (err) {
        return json(res, 502, { error: primeraLinea(err) })
      }
      return json(res, 200, { ok: true, posts: hechos })
    }
    // El agente escribe el texto de una publicación a partir del tema, una por página (cada una tiene su nicho).
    // La hora la pone el ritmo, no el texto.
    // DESHABILITADO: el flujo manual ya no se usa; los posts se generan desde la card «Publicación para Facebook».
    if (path === '/api/redes/facebook/borrador' && post) {
      return json(res, 501, {
        error: 'Esta función ya no está disponible. Usa la card «Publicación para Facebook» para generar posts.'
      })
    }
    // Fin del bloque deshabilitado (antes: pasosFb, pasoDe, borradores...)
    // La imagen de una publicación de Facebook, para su tarjeta en «Mis publicaciones».
    const fotoPost = /^\/api\/redes\/facebook\/fotos\/([\w-]+)$/.exec(path)
    if (fotoPost && !post) {
      const ref = fotoPost[1]
      try {
        const local = fotoLocal(ref) ?? (await bajarFoto(ref))
        if (!local) return json(res, 502, { error: 'La foto ya no está en la nube.' })
        // `?previa`: la foto con su proporción real, escalada a 400 px de alto, para la previa del post en la tarjeta.
        // `?mini`: el recorte 4:3 en WebP, del tamaño que se ve la tarjeta. La foto entera solo se manda al abrirla.
        if (url.searchParams.has('previa') && previa) return servir(req, res, await previa(local).catch(() => local))
        if (url.searchParams.has('mini') && miniatura)
          return servir(req, res, await miniatura(local).catch(() => local))
        return servir(req, res, local)
      } catch (err) {
        return json(res, 502, { error: primeraLinea(err) })
      }
    }
    if (path === '/api/redes/facebook/fotos' && post) {
      const contentType = String(req.headers['content-type'] ?? '')
      if (!contentType.startsWith('image/')) return json(res, 400, { error: 'Solo imágenes' })
      // El límite es el de la nube: si aquí se aceptara más, la subida fallaría después con un error más confuso.
      const crudo = await bytes(req, { max: 8 * 1024 * 1024, aviso: 'La imagen pasa de 8 MB: Facebook no la acepta.' })
      if (!crudo.length) return json(res, 400, { error: 'No llegó la imagen' })
      const ref = randomUUID()
      try {
        await nube(`/fb/fotos/${ref}`, {
          method: 'PUT',
          body: new Blob([new Uint8Array(crudo)], { type: contentType })
        })
      } catch (err) {
        return json(res, 502, { error: primeraLinea(err) })
      }
      // La copia local es solo para que la tarjeta abra rápido: si el disco no deja, la publicación sigue igual y la
      // foto se baja de la nube la primera vez que se mire.
      try {
        guardarFoto(ref, contentType, crudo)
      } catch (err) {
        console.error('redes: no pude guardar la foto de Facebook en disco:', primeraLinea(err))
      }
      return json(res, 200, { ref })
    }

    // La foto de perfil de una página de Facebook para su fila: la nube la resuelve y aquí se redirige a Meta.
    const fotoFb = /^\/api\/redes\/facebook\/foto\/([\w-]+)$/.exec(path)
    if (fotoFb && !post) {
      try {
        const { url } = await nube<{ url?: string }>(`/fb/foto/${fotoFb[1]}`)
        if (!url) return json(res, 502, { error: 'Facebook no devolvió la foto.' })
        res.writeHead(302, { location: url })
        res.end()
        return true
      } catch (err) {
        return json(res, 502, { error: primeraLinea(err) })
      }
    }

    return false
  }

  /** `posts`: los de la última vez que se leyó la nube, más los programados desde entonces. */
  return { api, leerPostsFb, posts: () => postsFb }
}
