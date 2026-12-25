import { open } from 'node:fs/promises'
import { fila, type Tamano, tamanoDelVideo } from './medios.ts'

/**
 * El tamaño de un video leído de la cabecera de su MP4, sin lanzar ffprobe: con 200 videos, uno por video tardaba
 * segundos al abrir «Mis videos». La forma decide a qué redes va un video, así que aquí no se adivina: da lo mismo que
 * `tamanoDelVideo`, o nada, y entonces se le pregunta a ffprobe (`tamanoRapido`).
 *
 * Solo contesta con lo que entiende entero: un MP4 con su índice y sus datos completos, cuya primera pista de video es
 * H.264 y dice el mismo tamaño dos veces, en su ficha (`avc1`) y en su SPS. Como ffprobe, da los píxeles guardados: no
 * aplica el giro de la matriz ni la proporción del píxel. Lo que falte, sobre o no cuadre es `undefined`.
 *
 * El archivo se lee por ventanas de 64 KiB, saltando de caja en caja, y a lo más un MiB de su índice: lo que diga una
 * caja dañada no reserva memoria.
 */

const VENTANA = 64 * 1024
/** De sobra para el índice de un video con varias pistas; uno que pida más está dañado o es de otra clase. */
const MAX_CAJAS = 400
/** Lo que se lee de las tablas del índice. Un video de más de una hora pasa de aquí: ese, a ffprobe. */
const MAX_TABLAS = 1024 * 1024

interface Caja {
  tipo: string
  /** Dónde empieza y dónde acaba su contenido, en el archivo. */
  ini: number
  fin: number
}

class NoSeEntiende extends Error {}
function exigir(bien: unknown): asserts bien {
  if (!bien) throw new NoSeEntiende()
}

/** Las cajas del nivel de arriba que no cambian qué pistas hay. */
const ARRIBA = new Set(['ftyp', 'moov', 'mdat', 'free', 'skip', 'wide'])
/** Lo que puede ir en el `moov` antes de la pista de video. La portada de un `udta` contaría como la primera. */
const ANTES_DEL_VIDEO = new Set(['mvhd', 'iods', 'trak', 'free'])
/** Lo que puede acompañar a la ficha `avc1`. Un recorte (`clap`) o una pista cifrada son de ffprobe. */
const EN_LA_FICHA = new Set(['avcC', 'pasp', 'colr', 'btrt', 'fiel'])

/** Un `dref` con una sola entrada `url ` que dice «aquí mismo». */
const EN_ESTE_ARCHIVO = Buffer.from('00000000000000010000000c75726c2000000001', 'hex')

/** Tras la configuración del AAC: que no lleva SBR. */
const SIN_SBR = Buffer.from('56e500', 'hex')

/** El tamaño que daría ffprobe, o `undefined` si la cabecera no lo deja claro. */
export async function tamanoDeCabecera(ruta: string): Promise<Tamano | undefined> {
  const archivo = await open(ruta, 'r').catch(() => undefined)
  if (!archivo) return undefined
  try {
    const total = (await archivo.stat()).size
    const ventana = Buffer.alloc(Math.min(VENTANA, total))
    let desde = 0
    let hay = 0
    /** `n` bytes de `pos`, de la ventana. Valen hasta la siguiente lectura. */
    const leer = async (pos: number, n: number) => {
      exigir(n <= VENTANA && pos + n <= total)
      if (pos < desde || pos + n > desde + hay) {
        desde = pos
        hay = (await archivo.read(ventana, 0, Math.min(ventana.length, total - pos), pos)).bytesRead
        exigir(n <= hay)
      }
      return ventana.subarray(pos - desde, pos - desde + n)
    }
    return await buscarTamano(leer, total)
  } catch {
    return undefined
  } finally {
    await archivo.close().catch(() => {})
  }
}

type Leer = (pos: number, n: number) => Promise<Buffer>

async function buscarTamano(leer: Leer, total: number): Promise<Tamano> {
  let vistas = 0
  let leidas = 0
  /** Las cajas de un tramo, que tienen que llenarlo justo. */
  async function cajas(ini: number, fin: number): Promise<Caja[]> {
    const lista: Caja[] = []
    for (let pos = ini; pos < fin; ) {
      exigir(++vistas <= MAX_CAJAS && pos + 8 <= fin)
      const cab = await leer(pos, 8)
      const tipo = cab.toString('latin1', 4, 8)
      let largo = cab.readUInt32BE(0)
      let salto = 8
      // 1: el largo de verdad va detrás, en 64 bits. 0 (hasta el final del archivo) solo lo usa el `mdat`.
      if (largo === 1) {
        largo = Number((await leer(pos + 8, 8)).readBigUInt64BE(0))
        salto = 16
      } else if (largo === 0 && tipo === 'mdat' && fin === total) largo = fin - pos
      exigir(largo >= salto && pos + largo <= fin)
      lista.push({ tipo, ini: pos + salto, fin: pos + largo })
      pos += largo
    }
    return lista
  }
  /** La única caja de ese tipo. */
  const una = (lista: Caja[], tipo: string) => {
    const suyas = lista.filter((c) => c.tipo === tipo)
    exigir(suyas.length === 1)
    return suyas[0]
  }
  /** Una tabla del índice: pasa por `ver` cada fila (`campos` números de 32 bits), que la tienen que llenar justo. */
  const tabla = async (c: Caja, cabecera: number, campos: number, ver: (fila: number[]) => void) => {
    const n = (await leer(c.ini + cabecera - 4, 4)).readUInt32BE(0)
    const fila = campos * 4
    leidas += n * fila
    exigir(n > 0 && c.ini + cabecera + n * fila === c.fin && leidas <= MAX_TABLAS)
    const porVez = Math.floor(VENTANA / fila)
    for (let i = 0; i < n; i += porVez) {
      const cuantas = Math.min(porVez, n - i)
      const b = await leer(c.ini + cabecera + i * fila, cuantas * fila)
      for (let j = 0; j < cuantas; j++) ver(Array.from({ length: campos }, (_, k) => b.readUInt32BE(j * fila + k * 4)))
    }
    return n
  }

  /**
   * El índice de una pista: qué cuadros hay y dónde. No dice nada del tamaño, pero con uno roto ffprobe no abre el video
   * (y uno que no se abre no va a ninguna red): sus cuentas tienen que cuadrar entre sí y con el archivo.
   */
  async function indice(deStbl: Caja[]) {
    const stsz = una(deStbl, 'stsz')
    const [igual, cuadros] = await leer(stsz.ini + 4, 8).then((b) => [b.readUInt32BE(0), b.readUInt32BE(4)])
    let pesan = igual * cuadros
    if (igual) exigir(stsz.fin - stsz.ini === 12 && cuadros > 0)
    else await tabla(stsz, 12, 1, ([n]) => (pesan += n))
    exigir(pesan <= total)

    let conDuracion = 0
    await tabla(una(deStbl, 'stts'), 8, 2, ([n, dura]) => {
      exigir(n > 0 && dura < 2 ** 31)
      conDuracion += n
    })
    exigir(conDuracion === cuadros)
    // Las dos que no siempre vienen: cuánto se atrasa cada cuadro al mostrarlo y cuáles son clave.
    if (deStbl.some((c) => c.tipo === 'ctts')) {
      let conAtraso = 0
      await tabla(una(deStbl, 'ctts'), 8, 2, ([n]) => (conAtraso += n))
      exigir(conAtraso === cuadros)
    }
    if (deStbl.some((c) => c.tipo === 'stss')) {
      let clave = 0
      await tabla(una(deStbl, 'stss'), 8, 1, ([n]) => {
        exigir(n > clave && n <= cuadros)
        clave = n
      })
    }

    const largo64 = deStbl.some((c) => c.tipo === 'co64')
    const trozos = await tabla(una(deStbl, largo64 ? 'co64' : 'stco'), 8, largo64 ? 2 : 1, (f) =>
      exigir((largo64 ? f[0] * 2 ** 32 + f[1] : f[0]) < total)
    )
    // Cada fila vale desde su trozo hasta el de la siguiente.
    let repartidos = 0
    let antes = { desde: 1, n: 0 }
    let primera = true
    await tabla(una(deStbl, 'stsc'), 8, 3, ([desde, n, ficha]) => {
      exigir((primera ? desde === 1 : desde > antes.desde) && desde <= trozos && n > 0 && ficha === 1)
      repartidos += (desde - antes.desde) * antes.n
      antes = { desde, n }
      primera = false
    })
    exigir(repartidos + (trozos + 1 - antes.desde) * antes.n === cuadros)
  }

  /** La ficha del sonido: los bloques del `esds` van uno dentro de otro, y sus largos tienen que cuadrar. */
  async function comprobarSonido(ficha: Caja) {
    const esds = una(await cajas(ficha.ini + 28, ficha.fin), 'esds')
    const b = await leer(esds.ini, esds.fin - esds.ini)
    let p = 4
    const bloque = (clase: number, fin: number) => {
      exigir(b[p++] === clase)
      let largo = 0
      let byte = 0x80
      for (let i = 0; i < 4 && byte & 0x80; i++) {
        byte = b[p++]
        largo = largo * 128 + (byte & 0x7f)
      }
      exigir(!(byte & 0x80) && p + largo <= fin)
      return p + largo
    }
    const fin = bloque(3, b.length)
    exigir(fin === b.length && b[p + 2] === 0)
    p += 3
    const finConfig = bloque(4, fin)
    exigir(b[p] === 0x40 && b[p + 1] >> 2 === 5)
    p += 13
    exigir(bloque(5, finConfig) === finConfig)
    // El AAC de siempre (LC, de 1 a 7 canales), solo o con la coletilla que le añade FFmpeg.
    const aac = b.subarray(p, finConfig)
    exigir(aac[0] >> 3 === 2 && ((aac[0] & 7) << 1) + (aac[1] >> 7) <= 12)
    exigir(((aac[1] >> 3) & 15) >= 1 && ((aac[1] >> 3) & 15) <= 7 && (aac[1] & 7) === 0)
    exigir(aac.length === 2 || aac.subarray(2).equals(SIN_SBR))
  }

  /** Comprueba una pista (con una a medias, ffprobe no abre el archivo) y da su clase y su ficha. */
  async function pista(trak: Caja): Promise<{ clase: string; ficha: Caja }> {
    const deTrak = await cajas(trak.ini, trak.fin)
    una(deTrak, 'tkhd')
    const mdia = una(deTrak, 'mdia')
    const deMdia = await cajas(mdia.ini, mdia.fin)
    const mdhd = una(deMdia, 'mdhd')
    exigir((await leer(mdhd.ini, 1))[0] <= 1)
    const hdlr = una(deMdia, 'hdlr')
    const minf = una(deMdia, 'minf')
    const clase = (await leer(hdlr.ini, 12)).toString('latin1', 8, 12)
    const deMinf = await cajas(minf.ini, minf.fin)
    // Los datos, en este mismo archivo: con una pista que apunta a otro, ffprobe falla.
    const dinf = una(deMinf, 'dinf')
    const dref = una(await cajas(dinf.ini, dinf.fin), 'dref')
    exigir(dref.fin - dref.ini === 20 && (await leer(dref.ini, 20)).equals(EN_ESTE_ARCHIVO))
    const stbl = una(deMinf, 'stbl')
    const deStbl = await cajas(stbl.ini, stbl.fin)
    await indice(deStbl)
    const stsd = una(deStbl, 'stsd')
    exigir((await leer(stsd.ini, 8)).readUInt32BE(4) === 1)
    const fichas = await cajas(stsd.ini + 8, stsd.fin)
    exigir(fichas.length === 1)
    if (fichas[0].tipo === 'mp4a') await comprobarSonido(fichas[0])
    return { clase, ficha: fichas[0] }
  }

  const arriba = await cajas(0, total)
  exigir(arriba[0]?.tipo === 'ftyp' && arriba.every((c) => ARRIBA.has(c.tipo)))
  exigir(arriba.some((c) => c.tipo === 'mdat' && c.fin > c.ini))
  const moov = una(arriba, 'moov')
  const deMoov = await cajas(moov.ini, moov.fin)
  una(deMoov, 'mvhd')
  // `mvex`: un MP4 en fragmentos, con el índice repartido.
  exigir(deMoov.every((c) => c.tipo !== 'mvex'))
  let video: Caja | undefined
  for (const c of deMoov) {
    if (!video) exigir(ANTES_DEL_VIDEO.has(c.tipo))
    if (c.tipo !== 'trak') continue
    const { clase, ficha } = await pista(c)
    if (video) continue
    if (clase === 'vide' && ficha.tipo === 'avc1') video = ficha
    // Delante del video solo puede ir el sonido de siempre: de lo demás, ffprobe sabe si cuenta como video.
    else exigir(clase === 'soun' && ficha.tipo === 'mp4a')
  }
  exigir(video)

  const FICHA = 78
  const medidas = await leer(video.ini, FICHA)
  const w = medidas.readUInt16BE(24)
  const h = medidas.readUInt16BE(26)
  const deFicha = await cajas(video.ini + FICHA, video.fin)
  exigir(deFicha.every((c) => EN_LA_FICHA.has(c.tipo)))
  const avcC = una(deFicha, 'avcC')
  const sps = tamanoDelSps(await leer(avcC.ini, avcC.fin - avcC.ini))
  exigir(w > 0 && h > 0 && sps.w === w && sps.h === h)
  return { w, h }
}

/** Los perfiles de H.264 cuyo SPS dice además su color (4:2:0, 4:4:4…). */
const PERFILES_CON_COLOR = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135])

/** El tamaño que dice el SPS de un `avcC` (ISO/IEC 14496-10, 7.3.2.1.1), ya sin los bordes que se recortan. */
function tamanoDelSps(avcC: Buffer): Tamano {
  // Un solo SPS: con varios, cuál vale lo dice cada cuadro.
  exigir(avcC.length > 8 && avcC[0] === 1 && (avcC[5] & 0x1f) === 1)
  const nal = avcC.subarray(8, 8 + avcC.readUInt16BE(6))
  exigir(nal.length > 4 && nal.length === avcC.readUInt16BE(6) && (nal[0] & 0x1f) === 7)
  // Un 3 tras dos ceros es relleno del formato, no un dato.
  const datos: number[] = []
  let ceros = 0
  for (const b of nal.subarray(1)) {
    if (ceros >= 2 && b === 3) {
      ceros = 0
      continue
    }
    ceros = b ? 0 : ceros + 1
    datos.push(b)
  }
  let p = 24
  const bit = () => {
    exigir(p < datos.length * 8)
    const b = (datos[p >> 3] >> (7 - (p & 7))) & 1
    p++
    return b
  }
  /** Un entero de Exp-Golomb sin signo. */
  const ue = () => {
    let n = 0
    while (!bit()) exigir(++n <= 31)
    let v = 1
    for (let i = 0; i < n; i++) v = v * 2 + bit()
    return v - 1
  }
  /** El mismo, con signo. */
  const se = () => {
    const v = ue()
    return v % 2 ? (v + 1) / 2 : -v / 2
  }
  /** Una matriz de cuantización, si viene: solo importa dónde acaba. */
  const saltarMatriz = (n: number) => {
    if (!bit()) return
    let ultimo = 8
    let siguiente = 8
    for (let i = 0; i < n; i++) {
      if (siguiente) siguiente = (ultimo + se() + 256) % 256
      if (siguiente) ultimo = siguiente
    }
  }

  ue() // el número del SPS
  let color = 1
  let porPlanos = 0
  if (PERFILES_CON_COLOR.has(datos[0])) {
    color = ue()
    exigir(color <= 3)
    if (color === 3) porPlanos = bit()
    ue() // la profundidad de la luz
    ue() // y la del color
    bit()
    const matrices = bit() ? (color === 3 ? 12 : 8) : 0
    for (let i = 0; i < matrices; i++) saltarMatriz(i < 6 ? 16 : 64)
  }
  ue()
  const orden = ue()
  exigir(orden <= 2)
  if (orden === 0) ue()
  else if (orden === 1) {
    bit()
    se()
    se()
    const n = ue()
    exigir(n <= 255)
    for (let i = 0; i < n; i++) se()
  }
  ue()
  bit()
  const ancho = (ue() + 1) * 16
  const filas = ue() + 1
  const porCuadro = bit()
  const alto = filas * 16 * (2 - porCuadro)
  if (!porCuadro) bit()
  bit()
  if (!bit()) return { w: ancho, h: alto }
  const [izquierda, derecha, arriba, abajo] = [ue(), ue(), ue(), ue()]
  // El recorte se cuenta en muestras de color: de dos en dos píxeles si el color va a la mitad.
  const conColor = !porPlanos
  const pasoX = conColor && (color === 1 || color === 2) ? 2 : 1
  const pasoY = (conColor && color === 1 ? 2 : 1) * (2 - porCuadro)
  return { w: ancho - (izquierda + derecha) * pasoX, h: alto - (arriba + abajo) * pasoY }
}

/** Unas pocas lecturas pequeñas por archivo: de ocho en ocho no llenan los hilos de disco de Node. */
const cabeceras = fila(8)

/** El tamaño del primer stream de video: de la cabecera del MP4 y, si no se entiende, de ffprobe. */
export const tamanoRapido = async (ruta: string): Promise<Tamano> =>
  (await cabeceras(() => tamanoDeCabecera(ruta))) ?? tamanoDelVideo(ruta)
