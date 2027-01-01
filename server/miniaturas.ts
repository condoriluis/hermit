import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { fila } from './medios.ts'

/**
 * Las miniaturas de las imágenes que el panel de etapas enseña en rejilla. Una captura de página entera mide 1200×40 000
 * px: sesenta de ellas son más de un giga al decodificarlas, y el navegador se traba al dibujarlas en cuadritos de 120 px.
 * FFmpeg saca de cada una, una sola vez, el mismo recorte 4:3 del centro que dibujaba la rejilla, en WebP (que guarda la
 * transparencia de un recorte), y queda en `data/miniaturas`. Si FFmpeg falla, se sirve la imagen entera.
 *
 * La galería del estudio de Imágenes usa `reducida`: la imagen entera, con su proporción, en `LADO` px por su lado
 * largo, guardada junto a las imágenes con el nombre de cada una (`data/imagenes/miniaturas/<id>.webp`). Se rehace si la
 * imagen es más nueva que ella y se borra con la imagen (`quitar`).
 */

const execFileP = promisify(execFile)

/** Nítida en la columna más ancha de la rejilla (unos 350 px en el estudio) con la pantalla escalada hasta el 175 %. */
const ANCHO = 640
const ALTO = 480
/** Al arrancar se borran las de hace más de un mes, y lo que quedó a medias. La que se vuelva a pedir se rehace. */
const VIDA = 30 * 24 * 3600 * 1000
/**
 * Cuántos FFmpeg a la vez, entre todas las carpetas de miniaturas: la primera vez llegan decenas, y un render puede estar
 * ocupando la máquina.
 */
const turno = fila(3)
/** El lado largo de las miniaturas de la galería del estudio: nítida en una celda de unos 240 px con la pantalla al 200 %. */
const LADO = 480

/**
 * Las miniaturas que se guardan en `dir`. Al arrancar se borran las de más de `vida` ms (las del estudio no caducan: se
 * borran con su imagen).
 */
export function miniaturas(dir: string, vida = VIDA) {
  try {
    for (const f of readdirSync(dir))
      if (f.startsWith('_') || Date.now() - statSync(join(dir, f)).mtimeMs > vida) rmSync(join(dir, f), { force: true })
  } catch {}

  // Dos peticiones de la misma esperan al mismo FFmpeg.
  const enCurso = new Map<string, Promise<string>>()

  const hacer = (origen: string, destino: string, filtro: string) =>
    turno(async () => {
      mkdirSync(dir, { recursive: true })
      // Con otro nombre mientras se escribe: si el servidor se cae a medias, no queda una miniatura rota.
      const tmp = join(dir, `_${Math.random().toString(36).slice(2)}.webp`)
      // Un hilo cada uno: para un solo cuadro, repartirlo entre todos los núcleos tarda más (106 ms frente a 84 en un 1080p) y
      // le quita la máquina a la interfaz mientras se hacen las de una galería entera.
      await execFileP(
        'ffmpeg',
        [
          '-nostdin',
          '-v',
          'error',
          '-y',
          '-threads',
          '1',
          '-filter_threads',
          '1',
          '-i',
          origen,
          '-vf',
          filtro,
          '-frames:v',
          '1',
          '-c:v',
          'libwebp',
          '-threads',
          '1',
          '-quality',
          '80',
          tmp
        ],
        { timeout: 30_000 }
      )
      renameSync(tmp, destino)
    })

  function unaVez(origen: string, destino: string, filtro: string): Promise<string> {
    let hecha = enCurso.get(destino)
    if (!hecha) {
      hecha = hacer(origen, destino, filtro).then(() => destino)
      enCurso.set(destino, hecha)
      hecha.finally(() => enCurso.delete(destino)).catch(() => {})
    }
    return hecha
  }

  /**
   * La ruta de lo hecho de `file` con `filtro`, hecho si aún no lo estaba. Su nombre cambia si cambia el archivo o lo que
   * se hace (`clave`).
   */
  async function hecho(file: string, filtro: string, clave: string): Promise<string> {
    const st = statSync(file)
    const destino = join(
      dir,
      `${createHash('sha1').update(`${file}|${st.mtimeMs}|${st.size}|${clave}`).digest('hex').slice(0, 16)}.webp`
    )
    if (existsSync(destino)) return destino
    return unaVez(file, destino, filtro)
  }

  return {
    /** La miniatura de una imagen: su recorte 4:3 del centro o, `entera`, con su proporción (un dibujo no pierde la cabeza). */
    miniatura: (file: string, entera = false) =>
      entera
        ? hecho(
            file,
            `scale=w='min(${ALTO_PREVIA},iw)':h='min(${ALTO_PREVIA},ih)':force_original_aspect_ratio=decrease`,
            `entera ${ALTO_PREVIA}`
          )
        : hecho(
            file,
            `scale=${ANCHO}:${ALTO}:force_original_aspect_ratio=increase,crop=${ANCHO}:${ALTO}`,
            `${ANCHO}x${ALTO}`
          ),
    /**
     * El primer cuadro de un video con su proporción real, a `ALTO_CUADRO` px de alto: lo que enseña su tarjeta en las
     * galerías hasta que pasas el ratón. Antes cada tarjeta era un video que bajaba y decodificaba su primer cuadro en
     * 1080p: abrir «Mis videos» costaba segundos de CPU.
     */
    cuadro: (video: string) => hecho(video, `scale=-2:${ALTO_CUADRO}`, `cuadro ${ALTO_CUADRO}`),
    /**
     * Una imagen entera, con su proporción: la portada de una tarjeta de las galerías o la foto de un post, que se
     * enseña como se verá en el feed. A `ALTO_PREVIA` px de alto, o al suyo si mide menos.
     */
    previa: (imagen: string) => hecho(imagen, `scale=w=-1:h='min(ih,${ALTO_PREVIA})'`, `previa ${ALTO_PREVIA}`),
    /**
     * La miniatura de `file` para una galería: entera, con su proporción, en `LADO` px por su lado largo (nunca más
     * grande que el original), guardada como `<nombre>.webp`. Si la imagen cambió después, se rehace en el mismo sitio.
     */
    async reducida(file: string, nombre: string): Promise<string> {
      const destino = join(dir, `${nombre}.webp`)
      const [imagen, hecha] = await Promise.all([stat(file), stat(destino).catch(() => null)])
      if (hecha && hecha.mtimeMs >= imagen.mtimeMs) return destino
      const filtro = `scale=w='min(${LADO},iw)':h='min(${LADO},ih)':force_original_aspect_ratio=decrease`
      return unaVez(file, destino, filtro)
    },
    /** Borra la miniatura `<nombre>.webp` de `reducida`, cuando se borra su imagen. */
    quitar: (nombre: string) => rm(join(dir, `${nombre}.webp`), { force: true })
  }
}

/** Las tarjetas de video miden 200 px de alto: nítido con la pantalla escalada al 200 %. */
const ALTO_CUADRO = 400
/**
 * El doble de la tarjeta más alta de las galerías (380 px, `--pieza-alto` de `web/src/Nuevo.css`): nítida al 200 %. No 760:
 * con 768, una portada 9:16 mide 432 px justos; redondeada a 428, Chromium corría su recorte 1 px.
 */
const ALTO_PREVIA = 768
