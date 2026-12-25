import type { Dicho } from '../../shared/errores.ts'
import { fechaRitmo } from '../../shared/ritmo.ts'
import { huella } from '../disco.ts'
import { falla } from '../http.ts'
import { dicho, enIdioma } from '../textos/index.ts'
import type { ModuloRed } from './modulo.ts'
import { hayNube, NUBE, nube, SECRETO, subir } from './nube.ts'

export { hayNube, NUBE, SECRETO }

/**
 * Instagram: el video sube a la nube de Hermit (`nube/`, un Worker de Cloudflare con un bucket R2) con su texto y su hora,
 * y de ahí sale como Reel aunque esta computadora esté apagada. La API de Instagram no programa ni acepta el archivo, así
 * que el Worker se lo sirve y lo publica a su hora (ver `docs/adr/0003-instagram-por-su-api.md`). El token de Instagram
 * también vive en el Worker, que lo renueva solo.
 */

const enFecha = (s: string) => new Date(s.replace(' ', 'T')).getTime()

export const instagram: ModuloRed = {
  id: 'instagram',
  nombre: 'Instagram',
  enLaNube: true,
  mueve: true,

  // `caduca` y `renovacion` llegan solo desde la versión de la nube que los da (ver nube/src/index.ts).
  async cuenta() {
    const r = await nube<{
      cuenta: string | null
      caduca?: number
      renovacion?: string
      renovacionDicho?: Dicho
      foto?: string
    }>('/cuenta')
    const renovacion = r.renovacion && enIdioma(r.renovacion, r.renovacionDicho)
    return { cuenta: r.cuenta, caduca: r.caduca, renovacion, foto: r.foto }
  },

  async token(nuevo) {
    const r = nuevo
      ? await nube<{ cuenta: string }>('/token', { method: 'PUT', body: JSON.stringify({ token: nuevo }) })
      : await nube<{ cuenta: null }>('/token', { method: 'DELETE' })
    return r.cuenta
  },

  // La `ref` es el nombre del video y de su publicación en la nube.
  async programar(_nav, p) {
    // Un reintento puede ser de algo que ya llegó (se perdió la respuesta, o Hermit se cerró a la mitad). Si la nube lo
    // tiene y no falló, está programado o ya salió: subirlo y dejarlo otra vez lo publicaría dos veces. Con `media` ya
    // salió, aunque diga que falló (lo de después de publicar).
    const caption = [p.texto, p.tags.map((x) => `#${x}`).join(' ')].filter(Boolean).join('\n\n')
    if (p.reintento) {
      const ya = (await nube<{ ref: string; estado: string; media?: string; cuando: number }[]>('/publicaciones')).find(
        (i) => i.ref === p.ref
      )
      if (ya && (ya.estado !== 'error' || ya.media)) {
        // Cambió de hora («Pasar al ritmo nuevo», `mueve`) y aún no sale: se deja otra vez con la nueva, sin subirlo. A
        // pocos minutos de su hora se queda la que tenía: podría estar saliendo.
        const cuando = enFecha(p.cuando)
        if (ya.cuando === cuando) return
        if (ya.media || ya.estado === 'publicado' || ya.cuando - Date.now() < 5 * 60000)
          return { cuando: fechaRitmo(new Date(ya.cuando)) }
        await nube(`/publicaciones/${p.ref}`, { method: 'PUT', body: JSON.stringify({ caption, cuando }) })
        return
      }
    }
    // En un reintento el video puede estar ya arriba: no se sube otra vez. Si no, se sube el del disco, que tiene que ser
    // el mismo que se puso en la cola: el texto es de ese.
    const arriba =
      p.reintento &&
      (await nube(`/videos/${p.ref}`, { method: 'HEAD' }).then(
        () => true,
        () => false
      ))
    if (!arriba && huella(p.ruta) !== p.huella) throw falla(500, 'redes', 'sinVideoEnNingunLado')
    if (!arriba) await subir(p.ref, p.ruta)
    await nube(`/publicaciones/${p.ref}`, {
      method: 'PUT',
      body: JSON.stringify({ caption, cuando: enFecha(p.cuando) })
    })
  },

  // Se borra de la nube con su video: si aún no salió, ya no sale.
  async quitar(ref) {
    await nube(`/publicaciones/${ref}`, { method: 'DELETE' })
  },

  async estados() {
    const items =
      await nube<({ ref: string; estado: string; error?: string; media?: string } & Dicho)[]>('/publicaciones')
    const estados: Awaited<ReturnType<NonNullable<ModuloRed['estados']>>> = {}
    // Con `media` ya salió: una nube de antes lo dejaba en `error` si después no podía borrar el video.
    for (const i of items)
      if (i.estado === 'publicado' || i.media) estados[i.ref] = { estado: 'publicado' }
      else if (i.estado === 'error') {
        // Tal como lo mandó la nube, con su clave si la trae: se dice en el idioma de la app al enseñarlo.
        const { texto, ...suyo } = i.error
          ? { texto: i.error, clave: i.clave, datos: i.datos }
          : dicho('redes', 'falloEnLaNube')
        estados[i.ref] = { estado: 'error', error: texto, ...suyo }
      }
    return estados
  }
}
