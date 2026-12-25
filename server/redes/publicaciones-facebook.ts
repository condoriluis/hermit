import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join } from 'node:path'
import { z } from 'zod'
import { primeraLinea } from '../../shared/errores.ts'
import { fechaRitmo } from '../../shared/ritmo.ts'
import type { BorradorFB, Cuenta } from '../../shared/types.ts'
import { guardar as guardarArchivo } from '../disco.ts'
import { servir } from '../servir.ts'
import { bytes, cuerpo as body, json } from '../http.ts'
import type { ModuloRed } from './modulo.ts'
import { nube, nubeRespuesta } from './nube.ts'

/**
 * Los posts de Facebook sin video (texto, foto o enlace): su cola en la nube, sus borradores con su papelera y sus fotos.
 * `index.ts` pone lo que es de todas las redes (los datos, los destinos y sus huecos) y mira antes el permiso del creador
 * y si `redes.json` se pudo leer.
 *
 * Un post nunca sale dos veces. Su `ref` no se sortea: sale del borrador y de la página, así que reintentar (tras un
 * fallo, un reinicio u otro clic) vuelve a la misma `ref`, y la nube no guarda ni publica dos con la misma. Antes de
 * mandar se lee lo que ya tiene, y lo que está ahí no se toca. Si una respuesta se pierde, también se lee para saber.
 *
 * La foto se queda en el disco hasta programar, y cada post lleva a la nube su propia copia: la nube la borra cuando ese
 * post sale o se quita, y no hay otra forma de borrarla. Su nombre sale de la `ref` del post (`copiaDe`), así que
 * reintentar pisa la misma en vez de dejar otra suelta. Antes todas las páginas compartían una, y la perdían con la
 * primera que salía.
 */

/** La `ref` de lo que se manda, con la forma que pide la nube (la de un UUID): las mismas partes dan la misma. */
function refDe(...partes: unknown[]): string {
  const h = createHash('sha256').update(JSON.stringify(partes)).digest('hex')
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join('-')
}

/** La copia de la foto que lleva en la nube el post `ref`. */
const copiaDe = (ref: string) => refDe('foto', ref)
/** Una foto que subió a la nube al elegirla, como hacía Hermit antes. Las de ahora empiezan por `local-`. */
const subidaAntes = (foto: string) => /^[0-9a-f-]{36}$/.test(foto)

const enLista = new Intl.ListFormat('es', { type: 'conjunction' })
/** El motivo de un fallo, para ir dentro de otra frase: sin su punto final. */
const motivo = (err: unknown) => `(${primeraLinea(err).replace(/\.$/, '')})`

const EXT_FOTO: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
}
const TIPO_FOTO = Object.fromEntries(Object.entries(EXT_FOTO).map(([tipo, ext]) => [`.${ext}`, tipo]))
const SIN_FOTO = 'La foto ya no está en Hermit ni en la nube'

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

/** Un post que ya está en la nube, en una de las páginas elegidas. */
type Hecho = { ref: string; pagina: string; cuando: string }

/**
 * Apunta un post en el `publicacion.json` de su hilo. `ref`, `pagina` y `cuando` son los del último, que es lo que lee la
 * galería y lo único que tenían los archivos de antes; con más de una página, `posts` lleva el de cada una.
 */
function apuntar(hilo: string, hecho: Hecho) {
  const archivo = join(process.cwd(), 'facebook-posts', hilo, 'publicacion.json')
  if (!existsSync(archivo)) return
  try {
    const datos = JSON.parse(readFileSync(archivo, 'utf8'))
    const antes: Partial<Hecho>[] = Array.isArray(datos.posts) ? datos.posts : []
    if (datos.ref && !antes.some((p) => p.ref === datos.ref))
      antes.push({ ref: datos.ref, pagina: datos.pagina, cuando: datos.cuando })
    const posts = [...antes.filter((p) => p.pagina !== hecho.pagina), hecho]
    Object.assign(datos, hecho)
    if (posts.length > 1) datos.posts = posts
    else delete datos.posts
    guardarArchivo(archivo, JSON.stringify(datos, null, 2))
  } catch (err) {
    // El post ya está en la cola de la nube: se dice aquí, y la respuesta sigue siendo que se programó.
    console.error(`redes: no pude apuntar el post en ${archivo}:`, primeraLinea(err))
  }
}

/** Lo que pone `index.ts`. */
interface Redes<D> {
  datos: { facebook: { paginas: Cuenta[]; borradores: BorradorFB[]; papelera: BorradorFB[] } }
  /** Escribe `redes.json`, si cambió, y avisa a la interfaz. */
  guardar: () => void
  /** Avisa a la interfaz si cambió algo de lo que enseña, los posts incluidos. */
  avisarCambio: () => void
  destinos: () => D[]
  /** El primer hueco libre de un destino; con `posts`, el del ritmo de sus posts. */
  hueco: (d: D, tomados?: Set<string>, posts?: boolean) => string
  enFecha: (s: string) => number
  miniatura?: (imagen: string) => Promise<string>
  previa?: (imagen: string) => Promise<string>
}

export function publicacionesFacebook<D extends { red: ModuloRed; cuenta?: Cuenta }>(
  app: string,
  { datos, guardar, avisarCambio, destinos, hueco, enFecha, miniatura, previa }: Redes<D>
) {
  // Las fotos de Facebook, por su `ref`: la que se eligió (`local-…`), que sube a la nube al programar, y la copia de cada post, para
  // que su tarjeta no espere a la nube y siga viéndose después de publicarse.
  const fotosFb = join(app, 'data', 'redes', 'fotos')
  function fotoLocal(ref: string): string | undefined {
    if (!/^[\w-]+$/.test(ref)) return undefined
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
    // La copia de un post cambia de tipo si se eligió otra foto antes de reintentar.
    for (const otra of Object.values(EXT_FOTO))
      if (otra !== ext) rmSync(join(fotosFb, `${ref}.${otra}`), { force: true })
    return f
  }
  const guardarRespuesta = async (ref: string, r: Response) =>
    guardarFoto(ref, r.headers.get('content-type') ?? 'image/jpeg', new Uint8Array(await r.arrayBuffer()))
  /** La foto de la nube, bajada una sola vez: las siguientes veces sale del disco aunque la nube ya la haya borrado. */
  async function bajarFoto(ref: string): Promise<string | undefined> {
    const r = await nubeRespuesta(`/fb/fotos/${ref}`)
    if (!r.ok || !r.body) return undefined
    return guardarRespuesta(ref, r)
  }
  /** La foto en el disco, bajada si solo está en la nube; `undefined` si no está en ninguno, y falla si no se sabe. */
  async function buscarFoto(ref: string): Promise<string | undefined> {
    if (!/^[\w-]+$/.test(ref)) return undefined
    const local = fotoLocal(ref)
    if (local) return local
    const r = await nubeRespuesta(`/fb/fotos/${ref}`)
    if (r.status === 404) return undefined
    if (!r.ok) throw new Error(`La nube de Hermit respondió ${r.status}`)
    return guardarRespuesta(ref, r)
  }
  /** Deja en la nube, como `ref`, la foto de `archivo`. Repetirlo la pisa. */
  async function subirFoto(ref: string, archivo: string) {
    const crudo = new Uint8Array(readFileSync(archivo))
    const tipo = TIPO_FOTO[extname(archivo)]
    await nube(`/fb/fotos/${ref}`, { method: 'PUT', body: new Blob([crudo], { type: tipo }) })
    try {
      guardarFoto(ref, tipo, crudo)
    } catch (err) {
      // Es solo para la tarjeta: si el disco no deja, la baja de la nube la primera vez que se mire.
      console.error('redes: no pude guardar la foto de Facebook en disco:', primeraLinea(err))
    }
    return ref
  }
  /** La foto por lo que tiene, no por su `ref`: la skill la sube otra vez en cada intento. */
  function huellaFoto(foto?: string): string | undefined {
    const local = foto ? fotoLocal(foto) : undefined
    return local ? createHash('sha256').update(readFileSync(local)).digest('hex') : foto
  }
  let postsFb: PostFB[] = []
  const traerPostsFb = async () => (postsFb = aPostsFb(await nube<Parameters<typeof aPostsFb>[0]>('/fb/posts')))
  /** Lee la cola de publicaciones de Facebook de la nube; la usan `sincronizar` y los endpoints que la necesitan fresca. */
  async function leerPostsFb() {
    try {
      await traerPostsFb()
    } catch {
      return /* sin nube o sin Facebook: los posts simplemente no cuentan todavía */
    }
    avisarCambio()
  }

  // Programar va de uno en uno: el segundo de dos clics seguidos ya encuentra lo que dejó el primero.
  let turno: Promise<unknown> = Promise.resolve()
  function enTurno<T>(f: () => Promise<T>): Promise<T> {
    const mio = turno.then(f)
    turno = mio.catch(() => {})
    return mio
  }

  type Contenido = Pick<PostFB, 'tipo' | 'texto' | 'link' | 'foto'>
  interface Envio {
    paginas: { id: string; ref: string; contenido: Contenido }[]
    /** Cuándo se escribió el borrador, si viene de uno. */
    creado?: number
    hilo?: string
  }
  /**
   * Deja el post en cada página, en su siguiente hueco. Lo que ya está en la nube se queda como está y cuenta como hecho.
   * Al primer fallo no se manda nada más. `error` lo cuenta todo en una frase, y `pendientes` son las que no quedaron.
   */
  async function programar({ paginas, creado, hilo }: Envio) {
    const posts: Hecho[] = []
    const faltan: string[] = []
    const dudosas: string[] = []
    const rechazadas: { id: string; error?: string }[] = []
    let causa = ''
    let sinFoto = false
    /** Deja en la nube, como `ref`, la foto del disco. Si no se puede, apunta la causa y no devuelve nada. */
    const llevarFoto = async (ref: string, foto: string) => {
      const archivo = fotoLocal(foto)
      try {
        if (!archivo) throw new Error(SIN_FOTO)
        return await subirFoto(ref, archivo)
      } catch (err) {
        if (!causa) {
          causa = primeraLinea(err)
          sinFoto = !archivo
        }
        return undefined
      }
    }
    const pendientes = () => paginas.map((p) => p.id).filter((id) => !posts.some((h) => h.pagina === id))

    let enNube: PostFB[]
    try {
      enNube = await traerPostsFb()
    } catch (err) {
      // Sin saber qué hay ya, mandar podría repetir un post o pisar la hora de otro.
      const error = `No programé nada, porque no pude leer lo que ya espera en la nube ${motivo(err)}: inténtalo otra vez.`
      return { posts, pendientes: pendientes(), error }
    }
    for (const { id, ref, contenido } of paginas) {
      // Antes las `ref` eran al azar: un post igual en la misma página, dejado después de escribir el borrador, es el suyo.
      const buscar = () =>
        enNube.find((p) => p.ref === ref) ??
        enNube.find(
          (p) =>
            creado !== undefined &&
            (p.creado ?? 0) >= creado &&
            p.pagina === id &&
            p.tipo === contenido.tipo &&
            p.texto === contenido.texto &&
            (p.link || undefined) === contenido.link &&
            // La foto compartida de antes. La copia propia de un post dice que es de otro borrador, aunque sea igual.
            (p.foto === contenido.foto ||
              (p.foto !== copiaDe(p.ref) && huellaFoto(p.foto) === huellaFoto(contenido.foto)))
        )
      const anotar = (p: Hecho) => {
        const hecho = { ref: p.ref, pagina: id, cuando: p.cuando }
        posts.push(hecho)
        if (hilo) apuntar(hilo, hecho)
      }
      const previo = buscar()
      if (previo?.estado === 'error') {
        rechazadas.push({ id, error: previo.error })
        continue
      }
      if (previo) {
        // Si comparte la foto de antes con otro que ya salió, la nube la borró con él: sin ella, este fallaría a su hora.
        const suya = previo.estado === 'espera' && previo.foto !== copiaDe(previo.ref) ? previo.foto : undefined
        if (suya && enNube.some((p) => p.foto === suya && p.estado === 'publicado')) {
          if (!(await llevarFoto(suya, suya))) {
            faltan.push(id)
            continue
          }
        }
        anotar(previo)
        continue
      }
      const d = destinos().find((x) => x.red.id === 'facebook' && x.cuenta?.id === id)
      if (!d) causa ||= 'la página ya no está conectada'
      if (causa || !d) {
        faltan.push(id)
        continue
      }
      const cuando = hueco(d, undefined, true)
      const enviado = { ...contenido }
      if (contenido.foto) {
        // La que ya estaba en la nube va con el primer post: si no, no se borraría nunca.
        const { foto } = contenido
        const libre = subidaAntes(foto) && !enNube.some((p) => p.foto === foto)
        enviado.foto = await llevarFoto(libre ? foto : copiaDe(ref), foto)
        if (!enviado.foto) {
          faltan.push(id)
          continue
        }
      }
      try {
        const { publicado } = await nube<{ publicado?: boolean }>(`/fb/posts/${ref}`, {
          method: 'PUT',
          body: JSON.stringify({ ...enviado, cuando: enFecha(cuando), pagina: id })
        })
        const nuevo: PostFB = { ref, ...enviado, cuando, pagina: id, estado: publicado ? 'publicado' : 'espera' }
        postsFb.push(nuevo)
        // Son la misma lista, si nadie leyó la nube mientras tanto.
        if (enNube !== postsFb) enNube.push(nuevo)
        anotar({ ref, pagina: id, cuando })
      } catch (err) {
        // Un fallo no dice si la nube lo guardó: pudo perderse solo la respuesta.
        try {
          enNube = await traerPostsFb()
        } catch {
          causa = primeraLinea(err)
          dudosas.push(id)
          continue
        }
        const quedo = buscar()
        if (quedo) anotar(quedo)
        else {
          causa = primeraLinea(err)
          faltan.push(id)
        }
      }
    }
    if (posts.length === paginas.length) return { posts, pendientes: [], error: '' }
    if (paginas.length === 1 && faltan.length && !sinFoto) return { posts, pendientes: faltan, error: causa }

    const nombres = (ids: string[]) =>
      enLista.format(ids.map((id) => `«${datos.facebook.paginas.find((p) => p.id === id)?.nombre ?? id}»`))
    const partes = [
      posts.length ? `quedó programada en ${nombres(posts.map((p) => p.pagina))}` : '',
      dudosas.length ? `no sé si llegó a ${nombres(dudosas)}` : '',
      faltan.length ? `falta en ${nombres(faltan)}` : ''
    ].filter(Boolean)
    if (causa) partes[partes.length - 1] += ` ${motivo(sinFoto ? causa[0].toLowerCase() + causa.slice(1) : causa)}`
    for (const r of rechazadas)
      partes.push(`Facebook la rechazó en ${nombres([r.id])}${r.error ? ` ${motivo(r.error)}` : ''}`)
    const consejos = [
      dudosas.length
        ? 'si la programas otra vez, lo compruebo y solo va a las que falten'
        : sinFoto
          ? 'elígela otra vez y prográmala'
          : faltan.length
            ? 'si la programas otra vez, solo va a las que faltan'
            : '',
      rechazadas.length ? 'para repetirla ahí, mira que no haya salido y quita antes la que falló' : ''
    ].filter(Boolean)
    const frase = `${enLista.format(partes)}: ${consejos.join('; ')}.`
    return { posts, pendientes: pendientes(), error: frase[0].toUpperCase() + frase.slice(1) }
  }

  /** Las rutas `/api/redes/facebook/…` de los posts. Devuelve si atendió la petición. */
  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const path = url.pathname
    const post = req.method === 'POST'

    // Publicaciones de Facebook (texto, foto, enlace): la cola vive en la nube con los tokens, así que
    // salen a su hora aunque este PC esté apagado. La foto viaja cruda al bucket `videos` como `fb/fotos/…`, justo antes.
    if (path === '/api/redes/facebook/posts' && req.method === 'GET') {
      try {
        const lista = await nube<Parameters<typeof aPostsFb>[0]>('/fb/posts')
        postsFb = aPostsFb(lista)
        avisarCambio()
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
      // Antes de la `ref`, que sale de lo que tiene la foto.
      let archivo: string | undefined
      try {
        archivo = tipo === 'foto' && foto ? await buscarFoto(foto) : undefined
      } catch (err) {
        return json(res, 502, { error: primeraLinea(err) })
      }
      // El mismo post, en la misma página y a la misma hora, es el mismo pedido otra vez.
      const que = [tipo, texto?.trim() ?? '', link?.trim() ?? '', huellaFoto(foto) ?? '']
      const ref = refDe('suelto', pagina, cuandoMs, ...que)
      const esta = () => postsFb.some((p) => p.ref === ref)
      const error = await enTurno(async () => {
        await leerPostsFb()
        if (esta()) return ''
        if (tipo === 'foto' && foto && !archivo) return `${SIN_FOTO}: elígela otra vez y prográmala.`
        try {
          const enviado = {
            tipo,
            texto: texto?.trim() || undefined,
            link: link?.trim() || undefined,
            foto: archivo ? await subirFoto(copiaDe(ref), archivo) : foto
          }
          await nube(`/fb/posts/${ref}`, {
            method: 'PUT',
            body: JSON.stringify({ ...enviado, cuando: cuandoMs, pagina })
          })
          postsFb.push({
            ref,
            tipo,
            texto: enviado.texto ?? '',
            ...(enviado.link ? { link: enviado.link } : {}),
            ...(enviado.foto ? { foto: enviado.foto } : {}),
            cuando: fechaRitmo(new Date(cuandoMs)),
            pagina: pagina!,
            estado: 'espera'
          })
        } catch (err) {
          // Pudo perderse solo la respuesta: si la nube lo tiene, quedó.
          await leerPostsFb()
          if (!esta()) return primeraLinea(err)
        }
        return ''
      })
      avisarCambio()
      return error ? json(res, 502, { error }) : json(res, 200, { ok: true, ref })
    }
    const postFb = /^\/api\/redes\/facebook\/posts\/([\w-]+)$/.exec(path)
    if (postFb && post) {
      try {
        await nube(`/fb/posts/${postFb[1]}`, { method: 'DELETE' })
        postsFb = postsFb.filter((p) => p.ref !== postFb[1])
        avisarCambio()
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
    // `borrador` es su id (el de «Mis publicaciones», o uno del diálogo si se escribe a mano): con él, reintentar es el
    // mismo post aunque se retoque. Sin él vale el del borrador del `hilo`, y si no hay, lo que lleva el post. Si alguna
    // página no quedó, contesta 502 con lo que sí (`posts`), las que no (`pendientes`) y la frase para la pantalla.
    if (path === '/api/redes/facebook/programar' && post) {
      const { texto, link, foto, paginas, porPagina, hilo, borrador } = await body(
        req,
        z.object({
          texto: z.string().optional(),
          link: z.string().optional(),
          foto: z.string().optional(),
          paginas: z.array(z.string()).optional(),
          porPagina: z.record(z.string(), z.string()).optional(),
          hilo: z.string().optional(),
          borrador: z.string().optional()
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
      // La foto, en el disco antes de nada: sin borrador, la `ref` sale de lo que tiene.
      try {
        if (foto) await buscarFoto(foto)
      } catch (err) {
        return json(res, 502, { error: primeraLinea(err), posts: [], pendientes: ids })
      }
      const suyo = datos.facebook.borradores.find((b) => (borrador ? b.id === borrador : hilo && b.hilo === hilo))
      const clave = borrador ?? suyo?.id
      const contenido = (id: string): Contenido => ({
        tipo,
        texto: textos.get(id) ?? '',
        ...(link?.trim() ? { link: link.trim() } : {}),
        ...(foto ? { foto } : {})
      })
      const refEn = (id: string) => {
        if (clave) return refDe('borrador', clave, id)
        const { texto, link } = contenido(id)
        return refDe('sin borrador', hilo ?? '', id, tipo, texto, link ?? '', huellaFoto(foto) ?? '')
      }
      const envio = {
        paginas: ids.map((id) => ({ id, ref: refEn(id), contenido: contenido(id) })),
        creado: suyo?.creado,
        hilo
      }
      const { posts, pendientes, error } = await enTurno(() => programar(envio)).finally(() => avisarCambio())
      return error ? json(res, 502, { error, posts, pendientes }) : json(res, 200, { ok: true, posts })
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
        // `?previa`: la foto con su proporción real, en pequeño (`ALTO_PREVIA`), para la previa del post en la tarjeta.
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
      // No sube todavía: en la nube, la foto de un borrador que nadie programa no se borraría nunca.
      const ref = `local-${randomUUID()}`
      try {
        guardarFoto(ref, contentType, crudo)
      } catch (err) {
        return json(res, 500, { error: `No pude guardar la foto en el disco: ${primeraLinea(err)}` })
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
