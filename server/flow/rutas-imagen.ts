import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { open, readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { mensaje } from '../../shared/errores.ts'
import { type EstiloImagen, ESTILOS_IMAGEN, type ImagenEstudio, MODELO_SUBIDA } from '../../shared/estilos-imagen.ts'
import { FORMATOS_IMAGEN, tipoDeArchivo } from '../../shared/flow.ts'
import { guardar } from '../disco.ts'
import { cuerpo, json } from '../http.ts'
import { type Apartadero, limpiarNombre, NOMBRE_MAXIMO, PedidoNombre, PedidoToken } from '../papelera-imagenes.ts'
import { servir } from '../servir.ts'
import { imagenAVideo, MODOS_IMAGEN_VIDEO, previaMusica, SEGUNDOS_VIDEO, segundosVideo } from '../video-de-imagen.ts'
import { type EstudioImagenes, ID_IMAGEN } from './estudio.ts'

/**
 * Lo que se hace con cada imagen del estudio (`/api/flow/estudio/…`): su música y «Pasar a video», subir una tuya,
 * borrarla con «Deshacer», renombrarla y verla entera o en pequeño. No genera nada ni gasta.
 */

/** El nombre de carpeta de un video del estudio, de su prompt: minúsculas, sin acentos ni signos, corto. */
const slugDeImagen = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
const MAX_SUBIDA = 25 * 1024 * 1024

/** El ancho y el alto de un PNG o de un JPEG, leídos de sus cabeceras (sin decodificarlo). */
function tamanoDeImagen(b: Uint8Array): { ancho: number; alto: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b[0] === 0x89) return b.length >= 24 ? { ancho: v.getUint32(16), alto: v.getUint32(20) } : null
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const marca = b[i + 1]!
    if (marca === 0xff) {
      i++
      continue
    }
    // Marcas sin longitud: SOI, EOI, RSTn y TEM.
    if (marca === 0x01 || marca === 0xd8 || marca === 0xd9 || (marca >= 0xd0 && marca <= 0xd7)) {
      i += 2
      continue
    }
    // SOF0 a SOF15, sin DHT (c4), JPG (c8) ni DAC (cc): ahí van el alto y el ancho.
    if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc)
      return { alto: v.getUint16(i + 5), ancho: v.getUint16(i + 7) }
    i += 2 + v.getUint16(i + 2)
  }
  return null
}

/** El formato de la galería (`FORMATOS_IMAGEN`) cuya proporción se parece más a la de la imagen subida. */
function formatoMasCercano({ ancho, alto }: { ancho: number; alto: number }): string {
  const proporcion = Math.log(ancho / alto)
  return Object.keys(FORMATOS_IMAGEN).reduce(
    (mejor, f) => {
      const [w, h] = f.split(':').map(Number) as [number, number]
      const distancia = Math.abs(proporcion - Math.log(w / h))
      return distancia < mejor.distancia ? { f, distancia } : mejor
    },
    { f: '1:1', distancia: Infinity }
  ).f
}

/** `POST /api/flow/estudio/video`: «Pasar a video», con su música, su duración y su movimiento. */
const ImagenAVideo = z.object({
  id: z.string(),
  musica: z.boolean().optional(),
  pista: z.string().optional(),
  segundos: z.number().optional(),
  modo: z.number().optional(),
  volumen: z.number().optional()
})

/** `POST /api/flow/estudio/subir`: la ruta de la imagen ya subida a `data/attachments` y, si lo trae, su nombre. */
const ImagenSubida = z.object({ ruta: z.string(), nombre: z.string().optional() })

export function rutasImagen({
  app,
  estudio,
  minis,
  metadatosEstudio,
  leerImagenEstudio,
  encargos,
  esperaEnFlow,
  quitarEncargo,
  carpetaDePedido,
  apartadas
}: Pick<
  EstudioImagenes,
  | 'estudio'
  | 'minis'
  | 'metadatosEstudio'
  | 'leerImagenEstudio'
  | 'encargos'
  | 'esperaEnFlow'
  | 'quitarEncargo'
  | 'carpetaDePedido'
> & {
  app: string
  apartadas: Apartadero
}) {
  /** El id de cada imagen apartada por su token, para devolverla entera a la galería al deshacer. */
  const apartadasPorToken = new Map<string, string>()

  return async function imagenApi(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
    const metodo = req.method ?? 'GET'
    // La música que sonaría en su video, para escucharla antes de «Pasar a video».
    if (path === '/api/flow/estudio/musica' && metodo === 'GET') {
      const id = new URL(req.url ?? path, 'http://localhost').searchParams.get('id') ?? ''
      if (!ID_IMAGEN.test(id)) return json(res, 400, { error: 'Esa imagen no existe.' })
      const fuente = join(estudio, `${id}.jpg`)
      if (!existsSync(fuente)) return json(res, 404, { error: 'Esa imagen ya no está.' })
      const seg = new URL(req.url ?? path, 'http://localhost').searchParams.get('seg')
      const wav = await previaMusica(fuente, seg === null ? undefined : Number(seg)).catch(() => undefined)
      if (!wav) return json(res, 404, { error: 'No pude generar la música.' })
      const bytes = await readFile(wav)
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': bytes.length, 'Cache-Control': 'no-cache' })
      res.end(bytes)
      return true
    }
    // «Pasar a video» en la galería del estudio: la imagen se vuelve un video de 6 s con acercamiento suave
    // (`imagenAVideo`) en `data/imagenes/videos/<slug>/` —su mp4, su copia y el `.txt` que el agente lee para escribirle
    // el texto de las redes— y entra en «Mis videos» como pieza de la card `imagenes` (su `videosExtra`). Si ya se pasó,
    // se rehace en su misma carpeta. `musica: false` lo saca sin sonido.
    if (path === '/api/flow/estudio/video' && metodo === 'POST') {
      const { id, musica, pista, segundos, modo, volumen } = await cuerpo(req, ImagenAVideo)
      if (!ID_IMAGEN.test(id)) return json(res, 400, { error: 'Esa imagen no existe.' })
      if (segundos !== undefined && (segundos < SEGUNDOS_VIDEO.min || segundos > SEGUNDOS_VIDEO.max)) {
        return json(res, 400, { error: `La duración va de ${SEGUNDOS_VIDEO.min} a ${SEGUNDOS_VIDEO.max} segundos.` })
      }
      if (modo !== undefined && (!Number.isInteger(modo) || modo < 0 || modo >= MODOS_IMAGEN_VIDEO.length)) {
        return json(res, 400, { error: 'Ese movimiento no existe.' })
      }
      if (volumen !== undefined && (volumen < 0 || volumen > 100)) {
        return json(res, 400, { error: 'El volumen va de 0 a 100.' })
      }
      const fuente = join(estudio, `${id}.jpg`)
      if (!existsSync(fuente)) return json(res, 404, { error: 'Esa imagen ya no está.' })
      const meta = (await leerImagenEstudio(`${id}.json`)) ?? ({} as Partial<ImagenEstudio>)
      const raiz = join(estudio, 'videos')
      mkdirSync(raiz, { recursive: true })
      // La carpeta de su video se reconoce por el id en la primera línea de su `.txt`.
      const dirs = readdirSync(raiz, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
      let slug = dirs.find((d) => {
        try {
          return readFileSync(join(raiz, d, `${d}.txt`), 'utf8').split('\n', 1)[0] === `Imagen: ${id}`
        } catch {
          return false
        }
      })
      if (!slug) {
        const base = slugDeImagen(typeof meta.prompt === 'string' ? meta.prompt : '') || 'imagen'
        slug = base
        for (let n = 2; dirs.includes(slug); n++) slug = `${base}-${n}`
      }
      const carpeta = join(raiz, slug)
      mkdirSync(carpeta, { recursive: true })
      copyFileSync(fuente, join(carpeta, `${slug}.jpg`))
      const estilo =
        typeof meta.estilo === 'string' && Object.hasOwn(ESTILOS_IMAGEN, meta.estilo)
          ? ESTILOS_IMAGEN[meta.estilo as EstiloImagen].nombre
          : ''
      guardar(
        join(carpeta, `${slug}.txt`),
        `Imagen: ${id}\nPrompt: ${meta.prompt ?? ''}\nEstilo: ${estilo}\nModelo: ${meta.modelo ?? ''}\nFormato: ${meta.formato ?? ''}\n`
      )
      try {
        return json(res, 200, {
          ok: true,
          video: await imagenAVideo(fuente, join(carpeta, `${slug}-video.mp4`), {
            conMusica: musica !== false,
            pista,
            segundos: segundosVideo(segundos),
            modo,
            volumen
          })
        })
      } catch (err) {
        return json(res, 500, {
          error: `No pude pasar la imagen a video: ${mensaje(err)}`
        })
      }
    }
    // Una imagen que el usuario sube (ya en `data/attachments` por `/api/upload`): entra a la galería como una más, lista
    // para editarla. Los archivos son los mismos que los de un pedido (`.jpg`, su `.huella` y su `.json`). La de un chat
    // que se abre en el editor trae su título (`nombre`): queda como su nombre, como si la hubieran renombrado, cortado a
    // `NOMBRE_MAXIMO`; ningún archivo cambia de nombre.
    if (path === '/api/flow/estudio/subir' && metodo === 'POST') {
      const { ruta, nombre: titulo } = await cuerpo(req, ImagenSubida)
      const archivo = resolve(ruta)
      const relativo = relative(join(app, 'data', 'attachments'), archivo)
      if (!ruta || relativo.startsWith('..') || isAbsolute(relativo))
        return json(res, 400, { error: 'Esa imagen no está subida a Hermit.' })
      const bytes = await readFile(archivo).catch(() => null)
      if (!bytes || bytes.length > MAX_SUBIDA)
        return json(res, 400, { error: 'La imagen no se pudo leer o pesa más de 25 MB.' })
      const tamano = tamanoDeImagen(bytes)
      if (tipoDeArchivo(bytes) !== 'imagen' || !tamano) return json(res, 400, { error: 'Sube una imagen PNG o JPG.' })
      const creada = Date.now()
      const id = `${creada}-${randomBytes(6).toString('hex')}`
      const imagen: ImagenEstudio = {
        id,
        prompt: 'Imagen subida',
        estilo: 'libre',
        modelo: MODELO_SUBIDA,
        formato: formatoMasCercano(tamano),
        creada
      }
      const nombre = (titulo ?? '').replace(/\s+/g, ' ').trim().slice(0, NOMBRE_MAXIMO).trim()
      if (nombre) imagen.nombre = nombre
      mkdirSync(estudio, { recursive: true })
      guardar(join(estudio, `${id}.jpg`), bytes)
      guardar(join(estudio, `${id}.jpg.huella`), MODELO_SUBIDA)
      guardar(join(estudio, `${id}.json`), JSON.stringify(imagen))
      return json(res, 200, imagen)
    }
    // Borrar una del estudio aparta sus archivos (la imagen, su `.huella`, su `.json`, su miniatura y la carpeta de su
    // pedido) para «Deshacer» (`server/papelera-imagenes.ts`); su video, si se pasó a video, se queda en «Mis videos». Un
    // pedido sin terminar no tiene nada que deshacer: lo suyo va a la papelera al momento. El que espera en la fila de
    // Google Flow sale de ella; de mirar si espera a quitarlo no hay ningún `await`: ninguna cuenta lo toma entre medias.
    const borrarImagen = /^\/api\/flow\/estudio\/(\d{13}-[a-f0-9]{12})\/borrar$/.exec(path)
    if (borrarImagen && metodo === 'POST') {
      const id = borrarImagen[1]
      const encargo = encargos.get(id)
      if ([...encargos.values()].some((p) => p.origen === id && p.estado !== 'error'))
        return json(res, 409, {
          error: 'Esta imagen se está usando para una edición. Espera a que termine para borrarla.'
        })
      if (encargo && encargo.estado !== 'en-fila' && encargo.estado !== 'error' && !esperaEnFlow(id))
        return json(res, 409, { error: 'Este pedido ya empezó. Podrás borrarlo cuando termine.' })
      const imagen = join(estudio, `${id}.jpg`)
      const terminada = existsSync(`${imagen}.huella`)
      if (!encargo && !terminada) return json(res, 404, { error: 'El pedido ya no está en la galería.' })
      let token: string
      try {
        token = apartadas.apartar(
          estudio,
          [
            imagen,
            `${imagen}.huella`,
            join(estudio, `${id}.json`),
            join(estudio, 'miniaturas', `${id}.webp`),
            ...carpetaDePedido(id)
          ],
          () => apartadasPorToken.delete(token)
        )
      } catch {
        return json(res, 409, { error: 'No pude moverla: puede que otro programa la tenga abierta.' })
      }
      apartadasPorToken.set(token, id)
      metadatosEstudio.delete(`${id}.json`)
      quitarEncargo(id)
      if (!terminada) {
        await apartadas.soltar(token)
        return json(res, 200, { ok: true })
      }
      return json(res, 200, { ok: true, deshacer: token })
    }
    // «Deshacer»: la apartada vuelve a su sitio, igual que estaba. 410 si ya se fue a la papelera.
    if (path === '/api/flow/estudio/deshacer' && metodo === 'POST') {
      const { token } = await cuerpo(req, PedidoToken)
      try {
        if (!apartadas.devolver(token)) return json(res, 410, { error: 'Ya está en la papelera de tu sistema.' })
      } catch (err) {
        return json(res, 409, { error: mensaje(err) })
      }
      const id = apartadasPorToken.get(token)
      apartadasPorToken.delete(token)
      return json(res, 200, { ok: true, imagen: id ? await leerImagenEstudio(`${id}.json`) : null })
    }
    // El aviso venció o la página se fue: lo apartado va ya a la papelera del sistema.
    if (path === '/api/flow/estudio/soltar' && metodo === 'POST') {
      const { token } = await cuerpo(req, PedidoToken)
      await apartadas.soltar(token)
      return json(res, 200, { ok: true })
    }
    // Renombrar: solo el nombre que se enseña, en su `.json`. La imagen no cambia ni de nombre ni de bytes.
    const renombrar = /^\/api\/flow\/estudio\/(\d{13}-[a-f0-9]{12})\/nombre$/.exec(path)
    if (renombrar && metodo === 'POST') {
      const nombre = limpiarNombre((await cuerpo(req, PedidoNombre)).nombre)
      if (typeof nombre !== 'string') return json(res, 400, nombre)
      const datos = `${renombrar[1]}.json`
      const actual = existsSync(join(estudio, `${renombrar[1]}.jpg.huella`)) ? await leerImagenEstudio(datos) : null
      if (!actual) return json(res, 404, { error: 'Esa imagen ya no está.' })
      const imagen: ImagenEstudio = { ...actual, nombre }
      guardar(join(estudio, datos), JSON.stringify(imagen))
      metadatosEstudio.delete(datos)
      return json(res, 200, { ok: true, imagen })
    }
    const foto = /^\/api\/flow\/estudio\/(\d{13}-[a-f0-9]{12})$/.exec(path)
    if (foto && metodo === 'GET') {
      const ruta = join(estudio, `${foto[1]}.jpg`)
      if (!existsSync(`${ruta}.huella`)) return json(res, 404, { error: 'No encuentro esta imagen.' })
      // `?mini`: la de la galería. Se revalida por su huella (`no-cache`), así que una imagen rehecha no se queda vieja.
      // Si FFmpeg falla, va la imagen entera.
      if (new URL(req.url ?? path, 'http://localhost').searchParams.has('mini')) {
        const mini = await minis.reducida(ruta, foto[1]).catch(() => null)
        if (mini) return servir(req, res, mini, 'private, no-cache')
      }
      const archivo = await open(ruta, 'r').catch(() => null)
      if (!archivo) return json(res, 404, { error: 'No encuentro esta imagen.' })
      try {
        const { size } = await archivo.stat()
        const firma = Buffer.alloc(8)
        await archivo.read(firma, 0, firma.length, 0)
        if (tipoDeArchivo(firma) !== 'imagen') return json(res, 404, { error: 'El archivo no es una imagen válida.' })
        const png = firma[0] === 0x89
        res.writeHead(200, {
          'Content-Type': png ? 'image/png' : 'image/jpeg',
          'Content-Length': size,
          'Content-Disposition': `inline; filename="hermit-${foto[1]}.${png ? 'png' : 'jpg'}"`,
          'Cache-Control': 'private, max-age=86400'
        })
        await pipeline(archivo.createReadStream({ start: 0, autoClose: false }), res).catch(() => {})
      } finally {
        await archivo.close()
      }
      return true
    }
    return false
  }
}
