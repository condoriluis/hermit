import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { type Dicho, ErrorConClave, errorDe, mensaje } from '../../shared/errores.ts'
import { dirname, join } from 'node:path'
import type { IdiomaPieza } from '../../shared/idioma.ts'
import { guardar } from '../disco.ts'
import { falla } from '../http.ts'
import { dicho, enIdioma, textos } from '../textos/index.ts'
import type { LecturaYoutube } from '../youtube.ts'
import { type DatosSubida, errorYoutube, subirYoutube, type SubidaYoutube } from '../youtube-subida.ts'
import { programarShort } from '../youtube-publicacion.ts'
import { SinSesion } from './navegador.ts'
import type { ModuloRed, Navegador, Sesion } from './modulo.ts'

/**
 * YouTube Shorts: los videos verticales de «Mis videos» suben por la API de YouTube con la misma conexión del canal de
 * los videos largos (Opciones → Redes → YouTube) y salen a su hora con `publishAt`, aunque Hermit esté apagado — el mismo
 * modelo que Instagram en la nube, pero la subida ocurre aquí, al programar, como en TikTok. A diferencia de los largos
 * no llevan miniatura revisada: YouTube saca la portada del propio video, y un vertical corto se clasifica como Short
 * solo. Cada publicación es una subida reanudable en `data/redes/youtube.json`, por su `ref`, para reintentar sin
 * repetir el video; el estado real se pregunta a la API cada minuto.
 */

/** La API de YouTube regala 10 000 unidades al día y cada video cuesta 1 600: caben ~6 subidas. El ritmo no deja más. */
export const SUBIDAS_POR_DIA = 6
/** La descripción de YouTube admite 5000 bytes; el texto de redes es corto, esto es solo por si acaso. */
const MAX_DESCRIPCION = 5000

interface Datos {
  /** Por `ref` de la publicación: la subida reanudable (sesión, avance, id del video, datos de la publicación). */
  subidas: Record<string, SubidaYoutube>
}

/** La sesión del canal ya no vale: las claves de `server/youtube-subida.ts` y `server/youtube.ts` o, sin ellas, sus palabras. */
const SIN_SESION = ['youtube.autorizacionCaducada', 'youtube.permisoRetirado', 'youtube.sinAutorizar']
const esDeSesion = (e: unknown) =>
  (e instanceof ErrorConClave && SIN_SESION.includes(e.clave ?? '')) ||
  (e instanceof Error && /autorización de YouTube caducó|autorizar el canal|retiró el permiso/.test(e.message))

/** El error que pausa la cola hasta que se vuelva a conectar el canal. */
function sinSesion(clave: 'youtubeSinSesion' | 'youtubeSinPermiso') {
  const { texto, ...suyo } = dicho('redes', clave)
  return new SinSesion(texto, suyo)
}

const fallo = (clave: 'youtubeNoSalio' | 'youtubeSinFecha' | 'youtubeBorrado') => {
  const { texto, ...suyo } = dicho('redes', clave)
  return { estado: 'error' as const, error: texto, ...suyo }
}

const iso = (cuando: string) => new Date(cuando.replace(' ', 'T')).toISOString()

/** Título (la primera línea del texto, como lo vería quien lo busca) y descripción (texto + hashtags). */
function datosDe(p: { texto: string; tags: string[]; idioma?: IdiomaPieza }, cuando: string): DatosSubida {
  const texto = p.texto.trim().replace(/[<>]/g, '')
  const primera =
    texto
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean) ?? ''
  const titulo = [...primera].slice(0, 100).join('').trim() || 'Video'
  const etiquetas = p.tags
    .map((t) => `#${t.replace(/#/g, '').trim()}`)
    .filter((t) => t !== '#')
    .join(' ')
  let descripcion = [texto, etiquetas].filter(Boolean).join('\n\n')
  while (Buffer.byteLength(descripcion, 'utf8') > MAX_DESCRIPCION && descripcion.length)
    descripcion = descripcion.slice(0, -50)
  return {
    titulo,
    descripcion: descripcion.trimEnd(),
    privacidad: 'private',
    infantil: false,
    sintetico: true,
    cuando,
    idioma: p.idioma
  }
}

export function youtubeShorts(app: string, yt: LecturaYoutube): ModuloRed {
  const archivo = join(app, 'data', 'redes', 'youtube.json')
  let datos: Datos = { subidas: {} }
  let roto: (Dicho & { texto: string }) | undefined
  try {
    if (existsSync(archivo)) {
      const d = JSON.parse(readFileSync(archivo, 'utf8')) as Datos
      if (!d || typeof d !== 'object' || !d.subidas || typeof d.subidas !== 'object' || Array.isArray(d.subidas))
        throw new Error(textos('redes').datosInvalidos)
      datos = d
    }
  } catch (e) {
    roto = dicho('redes', 'youtubeRoto', mensaje(e))
    // La pantalla lo dice en llano; cuál es y por qué, en la consola.
    console.error(roto.texto, archivo, mensaje(e))
  }
  function guardarDatos() {
    mkdirSync(dirname(archivo), { recursive: true })
    guardar(archivo, JSON.stringify(datos, null, 1))
  }
  // La sesión caída (o el permiso que falta) pausa la cola como en las demás redes: el video vuelve a «cola» y sale
  // solo al reconectar, en vez de quedar cada uno en «Falló». Los errores de YouTube que no son de sesión suben tal cual.
  const token = async () => {
    try {
      return await yt.token()
    } catch (e) {
      throw e instanceof Error ? new SinSesion(e.message, errorDe(e)) : sinSesion('youtubeSinSesion')
    }
  }
  const pedir = async (url: string, init: RequestInit = {}) => {
    const res = await fetch(url, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${await token()}` },
      signal: AbortSignal.timeout(30_000)
    })
    if (!res.ok) throw await errorYoutube(res)
    return res
  }

  return {
    id: 'youtube',
    nombre: 'YouTube',
    // La gestión a mano es YouTube Studio; el canal se conecta en la sección YouTube de esta misma pantalla.
    abrir: { url: 'https://studio.youtube.com', nombre: 'YouTube Studio', externo: true },
    // Solo se sube lo que sale en las próximas ~12 h: la API de YouTube tiene cupo diario (~6 videos), y así un lote
    // grande no lo agota de golpe — el resto espera en la cola, sin error, hasta que le toque. Lo ya subido (`tiene`)
    // entra siempre: cambiarle la fecha no gasta cupo.
    horizonteDias: 0.5,
    // `publishAt` se puede cambiar después: «Pasar al ritmo nuevo» lo reprograma sin subirlo otra vez.
    mueve: true,

    async cuenta(): Promise<Sesion> {
      const c = await yt.cuenta().catch(() => null)
      return {
        cuenta: c?.nombre ?? null,
        foto: c?.foto,
        // Sin el permiso de programación no se puede soltar a su hora: se avisa en la fila como un token por renovar.
        renovacion: c && !yt.programar() ? textos('redes').youtubeFaltaAutorizar : undefined
      }
    },

    // Sube el video (reanudable, por si se corta) y lo deja privado con su `publishAt`. Con el video ya arriba —un
    // reintento o «Pasar al ritmo nuevo»— solo cambia la fecha, sin volver a subirlo.
    async programar(
      _nav: Navegador,
      p: {
        ruta: string
        huella: string
        texto: string
        tags: string[]
        cuando: string
        ref: string
        reintento: boolean
        idioma?: IdiomaPieza
      }
    ) {
      if (roto) throw new ErrorConClave(enIdioma(roto.texto, roto), roto)
      if (!yt.programar()) throw sinSesion('youtubeSinPermiso')
      let s = datos.subidas[p.ref]
      if (!s) {
        let total: number
        try {
          total = statSync(p.ruta).size
        } catch {
          throw falla(500, 'redes', 'youtubeSinArchivo')
        }
        if (!total) throw falla(500, 'redes', 'videoVacio')
        s = datos.subidas[p.ref] = { estado: 'subiendo', enviados: 0, total, datos: datosDe(p, iso(p.cuando)) }
      }
      s.datos = datosDe(p, iso(p.cuando))
      try {
        if (!s.id) await subirYoutube(p.ruta, s, token, guardarDatos)
        await programarShort(s, token, guardarDatos)
      } catch (e) {
        if (e instanceof SinSesion) throw e
        if (esDeSesion(e)) throw sinSesion('youtubeSinSesion')
        throw e
      }
    },

    // La red ya tiene el video de esta `ref` (subido): reintentar o cambiarle la hora no necesita el archivo, que pudo
    // irse a la Papelera. Antes de subirlo sí hace falta.
    tiene: (ref) => !!datos.subidas[ref]?.id,

    // Lo que se dejó con esa `ref` se borra del canal: si aún no salió, ya no sale. Si ya no estaba, también está bien.
    async quitar(ref) {
      const s = datos.subidas[ref]
      if (s?.id) {
        const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(s.id)}`, {
          method: 'DELETE',
          headers: { authorization: `Bearer ${await token()}` },
          signal: AbortSignal.timeout(30_000)
        })
        if (!res.ok && res.status !== 404) throw await errorYoutube(res)
      }
      delete datos.subidas[ref]
      guardarDatos()
    },

    // Lo que pasó en el canal, por `ref`: publicado cuando YouTube dice que ya es público; error si el video ya no está,
    // quedó privado sin fecha, o su hora pasó y sigue privado (YouTube no lo soltó).
    async estados() {
      const porId = new Map<string, string>()
      for (const [ref, s] of Object.entries(datos.subidas)) if (s.id) porId.set(s.id, ref)
      const salida: Awaited<ReturnType<NonNullable<ModuloRed['estados']>>> = {}
      const ids = [...porId.keys()]
      for (let i = 0; i < ids.length; i += 50) {
        const tanda = ids.slice(i, i + 50)
        const res = await pedir(
          `https://www.googleapis.com/youtube/v3/videos?part=status&id=${tanda.map(encodeURIComponent).join(',')}`
        )
        const j = (await res.json()) as {
          items?: { id: string; status: { privacyStatus?: string; publishAt?: string } }[]
        }
        const vistos = new Set<string>()
        for (const it of j.items ?? []) {
          vistos.add(it.id)
          const ref = porId.get(it.id)
          if (!ref) continue
          const st = it.status
          if (st.privacyStatus === 'public' || st.privacyStatus === 'unlisted') salida[ref] = { estado: 'publicado' }
          else if (st.privacyStatus === 'private') {
            if (st.publishAt && Date.parse(st.publishAt) < Date.now() - 30 * 60000)
              salida[ref] = fallo('youtubeNoSalio')
            else if (!st.publishAt) salida[ref] = fallo('youtubeSinFecha')
          }
        }
        for (const id of tanda) {
          const ref = porId.get(id)
          if (ref && !vistos.has(id)) salida[ref] = fallo('youtubeBorrado')
        }
      }
      return salida
    }
  }
}
