/**
 * Las imágenes encima del video en el Editor (Spec 15.J2), sin React: los gestos de sus mandos en el monitor (mover,
 * cambiar de tamaño, girar, imán y guías), sus filas en la línea de tiempo y cómo entra, se duplica o cambia una. Lo
 * dibuja `ImagenesEncima.tsx` y lo prueba `imagenes-encima.test.ts`.
 *
 * Un solo juego de números: la caja es la de `cajaDeImagen`, en píxeles del monitor, y un gesto da otra caja.
 * `conCaja` pasa la diferencia a los valores propios de la imagen, que es lo que se guarda. Por eso arrastrar una imagen
 * con keyframes mueve su recorrido entero: los keyframes van encima de sus valores y se cambian en el Inspector, uno a
 * uno, como los de un clip.
 */
import {
  type CajaDeImagen,
  type ImagenEncima,
  normalizarImagenes,
  RANGOS_IMAGEN,
  TOPE_IMAGENES
} from '../../shared/recortes'

export type Medida = { ancho: number; alto: number }
export type Punto = { x: number; y: number }
/** Una esquina de la caja: el lado de su eje horizontal (-1, izquierda) y del vertical (-1, arriba). */
export type Esquina = { sx: 1 | -1; sy: 1 | -1 }
/** Dónde van las guías del imán en el cuadro: líneas verticales (`x`) y horizontales (`y`). */
export type Guias = { x: number[]; y: number[] }
export type Gesto = { caja: CajaDeImagen; guias: Guias }

/** A cuántos píxeles de pantalla agarra el imán. */
export const IMAN = 6
/** Los grados de cada paso al girar con Shift. */
export const PASO_GIRO = 15

/**
 * Un punto de la pantalla en píxeles de un cuadro de `marco`, mida lo que mida ahora en la pantalla (`cuadro`). Un gesto
 * cuenta siempre con el marco en que empezó: si el monitor cambia de tamaño a medias, sigue bajo el puntero.
 */
export const enMarco = (
  { x, y }: Punto,
  cuadro: { left: number; top: number; width: number; height: number },
  marco: Medida
): Punto => ({
  x: ((x - cuadro.left) / cuadro.width) * marco.ancho,
  y: ((y - cuadro.top) / cuadro.height) * marco.alto
})

/** Las guías en porcentajes del cuadro, para dibujarlas en su sitio aunque cambie de tamaño. */
export const enPorcentajes = ({ x, y }: Guias, marco: Medida): Guias => ({
  x: x.map((n) => (n / marco.ancho) * 100),
  y: y.map((n) => (n / marco.alto) * 100)
})

const SIN_GUIAS: Guias = { x: [], y: [] }

/** El punto (`x`, `y`) girado `grados` a la derecha, como en CSS. */
function girado({ x, y }: Punto, grados: number): Punto {
  const r = (grados * Math.PI) / 180
  return { x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) }
}

/** Dónde cae en el cuadro un punto de la caja, dado desde su centro y sin girar. */
export function enElCuadro(caja: CajaDeImagen, local: Punto): Punto {
  const p = girado(local, caja.rotacion)
  return { x: caja.x + p.x, y: caja.y + p.y }
}

export const puntoDeEsquina = (caja: CajaDeImagen, { sx, sy }: Esquina): Punto =>
  enElCuadro(caja, { x: (sx * caja.ancho) / 2, y: (sy * caja.alto) / 2 })

/** Los bordes y el centro del cuadro en un eje de `largo` píxeles. */
const lineas = (largo: number) => [0, largo / 2, largo]
const cerca = (a: number, b: number) => Math.abs(a - b) < 0.01

/* ---------- Los gestos ---------- */

/** Mueve la caja. Con `iman`, sus bordes (los de lo que ocupa girada) van a los del cuadro, y su centro, al centro. */
export function mover(caja: CajaDeImagen, { x, y }: Punto, marco: Medida, iman: boolean): Gesto {
  const r = (caja.rotacion * Math.PI) / 180
  const [cos, sin] = [Math.abs(Math.cos(r)), Math.abs(Math.sin(r))]
  const eje = (centro: number, medio: number, largo: number) => {
    const imanes = [
      { linea: largo / 2, en: largo / 2 },
      { linea: 0, en: medio },
      { linea: largo, en: largo - medio }
    ]
    const suyo = iman
      ? imanes
          .filter((i) => Math.abs(i.en - centro) <= IMAN)
          .sort((a, b) => Math.abs(a.en - centro) - Math.abs(b.en - centro))[0]
      : undefined
    const en = suyo?.en ?? centro
    return { en, guias: suyo ? imanes.filter((i) => cerca(i.en, en)).map((i) => i.linea) : [] }
  }
  const h = eje(caja.x + x, (caja.ancho * cos + caja.alto * sin) / 2, marco.ancho)
  const v = eje(caja.y + y, (caja.ancho * sin + caja.alto * cos) / 2, marco.alto)
  return { caja: { ...caja, x: h.en, y: v.en }, guias: { x: h.guias, y: v.guias } }
}

/** Lo que puede medir la caja, en píxeles, sin que sus valores salgan de `RANGOS_IMAGEN`. */
export type Limites = { ancho: readonly [number, number]; alto: readonly [number, number] }

/** El alto propio de la imagen en partes del cuadro, también cuando lo da la proporción de su archivo. */
const altoPropio = (im: ImagenEncima, marco: Medida, archivo: Medida) =>
  im.alto ?? (im.ancho * marco.ancho * archivo.alto) / archivo.ancho / marco.alto

export function limitesDe(
  im: ImagenEncima,
  caja: CajaDeImagen,
  marco: Medida,
  archivo: Medida,
  libre: boolean
): Limites {
  const de = (px: number, propio: number, [min, max]: readonly [number, number]) =>
    [(px * min) / propio, (px * max) / propio] as const
  return {
    ancho: de(caja.ancho, im.ancho, RANGOS_IMAGEN.ancho),
    // Con la proporción del archivo el alto no se guarda: no tiene rango.
    alto:
      libre || im.alto !== undefined
        ? de(caja.alto, altoPropio(im, marco, archivo), RANGOS_IMAGEN.alto)
        : [0, Number.POSITIVE_INFINITY]
  }
}

const entre = (n: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, n))

/**
 * Arrastra una esquina: la de enfrente se queda en su sitio, también girada. Guarda la proporción, salvo con `libre`. Con
 * `iman`, la esquina va a los bordes y al centro del cuadro.
 */
export function escalar(
  caja: CajaDeImagen,
  esquina: Esquina,
  { x, y }: Punto,
  o: { marco: Medida; iman: boolean; libre: boolean; limites: Limites }
): Gesto {
  const { sx, sy } = esquina
  const fija = puntoDeEsquina(caja, { sx: -sx as 1 | -1, sy: -sy as 1 | -1 })
  const antes = puntoDeEsquina(caja, esquina)
  const p = { x: antes.x + x, y: antes.y + y }
  let [ancho, alto] = [0, 0]
  if (o.libre) {
    const alIman = (n: number, largo: number) =>
      (o.iman ? lineas(largo).find((l) => Math.abs(l - n) <= IMAN) : undefined) ?? n
    const local = girado(
      { x: alIman(p.x, o.marco.ancho) - fija.x, y: alIman(p.y, o.marco.alto) - fija.y },
      -caja.rotacion
    )
    ancho = entre(sx * local.x, o.limites.ancho)
    alto = entre(sy * local.y, o.limites.alto)
  } else {
    // La esquina corre por la diagonal de la caja: `f` es cuánto crece.
    const d = { x: antes.x - fija.x, y: antes.y - fija.y }
    const largo2 = d.x ** 2 + d.y ** 2
    const rango = [
      Math.max(o.limites.ancho[0] / caja.ancho, o.limites.alto[0] / caja.alto),
      Math.min(o.limites.ancho[1] / caja.ancho, o.limites.alto[1] / caja.alto)
    ] as const
    const f = entre(((p.x - fija.x) * d.x + (p.y - fija.y) * d.y) / largo2, rango)
    const imanes = o.iman
      ? [
          ...lineas(o.marco.ancho).map((l) => (l - fija.x) / d.x),
          ...lineas(o.marco.alto).map((l) => (l - fija.y) / d.y)
        ]
          .filter((g) => g >= rango[0] && g <= rango[1] && Math.abs(g - f) * Math.sqrt(largo2) <= IMAN)
          .sort((a, b) => Math.abs(a - f) - Math.abs(b - f))
      : []
    const final = imanes[0] ?? f
    ancho = caja.ancho * final
    alto = caja.alto * final
  }
  const centro = girado({ x: (sx * ancho) / 2, y: (sy * alto) / 2 }, caja.rotacion)
  const nueva = { ...caja, x: fija.x + centro.x, y: fija.y + centro.y, ancho, alto }
  if (!o.iman) return { caja: nueva, guias: SIN_GUIAS }
  const q = puntoDeEsquina(nueva, esquina)
  return {
    caja: nueva,
    guias: {
      x: lineas(o.marco.ancho).filter((l) => cerca(l, q.x)),
      y: lineas(o.marco.alto).filter((l) => cerca(l, q.y))
    }
  }
}

/** Gira la caja lo que gira el puntero alrededor de su centro, de `desde` a `hasta`. Con `aPasos`, de 15° en 15°. */
export function girar(caja: CajaDeImagen, desde: Punto, hasta: Punto, aPasos: boolean): Gesto {
  const angulo = (p: Punto) => (Math.atan2(p.y - caja.y, p.x - caja.x) * 180) / Math.PI
  const libre = caja.rotacion + angulo(hasta) - angulo(desde)
  const rotacion = aPasos ? Math.round(libre / PASO_GIRO) * PASO_GIRO : libre
  return { caja: { ...caja, rotacion }, guias: SIN_GUIAS }
}

/** Los mismos grados entre -180 y 180, como se guardan. */
export const grados = (g: number) => ((((g + 180) % 360) + 360) % 360) - 180

/** La imagen cambiada, con lo que se guarda: cada campo en su rango y redondeado, sin lo de por defecto. */
export const conCambio = (im: ImagenEncima, cambio: Partial<ImagenEncima>): ImagenEncima =>
  normalizarImagenes([{ ...im, ...cambio }])[0] ?? im

/** La imagen con sus valores cambiados para que su caja pase de `antes` a `despues`. */
export function conCaja(
  im: ImagenEncima,
  antes: CajaDeImagen,
  despues: CajaDeImagen,
  marco: Medida,
  archivo: Medida
): ImagenEncima {
  const [fx, fy] = [despues.ancho / antes.ancho, despues.alto / antes.alto]
  const estirada = im.alto !== undefined || Math.abs(fx - fy) > 1e-6
  return conCambio(im, {
    x: im.x + (despues.x - antes.x) / marco.ancho,
    y: im.y + (despues.y - antes.y) / marco.alto,
    ancho: im.ancho * fx,
    ...(estirada ? { alto: altoPropio(im, marco, archivo) * fy } : {}),
    rotacion: grados((im.rotacion ?? 0) + despues.rotacion - antes.rotacion)
  })
}

/**
 * Dónde va el mando de girar, desde el centro de la caja y sin girar: a `lejos` píxeles de su borde de arriba y, si ahí
 * queda fuera del cuadro, del de abajo o por dentro. En una imagen más grande que el cuadro, arriba al centro de él.
 */
export function lugarDeGirar(caja: CajaDeImagen, marco: Medida, lejos: number): Punto {
  const medio = caja.alto / 2
  const sitio = [-medio - lejos, medio + lejos, -medio + lejos]
    .map((y) => ({ x: 0, y }))
    .find((l) => {
      const p = enElCuadro(caja, l)
      return p.x >= 0 && p.x <= marco.ancho && p.y >= 0 && p.y <= marco.alto
    })
  return sitio ?? girado({ x: marco.ancho / 2 - caja.x, y: lejos - caja.y }, -caja.rotacion)
}

/** Mueve la imagen `d` píxeles del video (de `video`), a píxeles enteros: muchos pasos seguidos no acumulan redondeos. */
export const empujar = (im: ImagenEncima, d: Punto, video: Medida): ImagenEncima =>
  conCambio(im, {
    ...(d.x && { x: (Math.round(im.x * video.ancho) + d.x) / video.ancho }),
    ...(d.y && { y: (Math.round(im.y * video.alto) + d.y) / video.alto })
  })

/* ---------- La línea de tiempo ---------- */

const seSolapan = (a: ImagenEncima, b: ImagenEncima) => a.desde < b.hasta - 1e-6 && b.desde < a.hasta - 1e-6

/**
 * La fila de cada imagen en la línea de tiempo, sin huecos: la suya o, si a esa hora hay otra detrás (`enOrdenDeDibujo`),
 * una más abajo que ella. Así dos que se ven a la vez nunca comparten fila, y la de más abajo es la que va delante.
 */
export function filasDeImagenes(imagenes: ImagenEncima[]): number[] {
  const filas: number[] = []
  const puestas: number[] = []
  const orden = imagenes.map((_, i) => i).sort((a, b) => (imagenes[a].fila ?? 0) - (imagenes[b].fila ?? 0))
  for (const i of orden) {
    const debajo = puestas.filter((j) => seSolapan(imagenes[i], imagenes[j])).map((j) => filas[j] + 1)
    filas[i] = Math.max(imagenes[i].fila ?? 0, ...debajo)
    puestas.push(i)
  }
  const usadas = [...new Set(filas)].sort((a, b) => a - b)
  return filas.map((f) => usadas.indexOf(f))
}

/**
 * La lista con la imagen `id` movida a `desde` y a la fila `fila` de las que se ven. En una fila ocupada a esa hora,
 * subir la pone detrás de la que estaba, y bajar, delante. `imagenes` es la lista como estaba al empezar a arrastrar:
 * pasar por encima de otra no la cambia.
 */
export function moverEnLinea(imagenes: ImagenEncima[], id: string, desde: number, fila: number): ImagenEncima[] {
  const i = imagenes.findIndex((im) => im.id === id)
  if (i < 0) return imagenes
  const filas = filasDeImagenes(imagenes)
  const im = imagenes[i]
  const movida = conCambio(im, { desde, hasta: Math.max(0, desde) + im.hasta - im.desde, fila })
  const conFilas = imagenes.map((x, j) => (j === i ? movida : conCambio(x, { fila: filas[j] })))
  if (fila === filas[i]) return conFilas
  const otras = conFilas.filter((x) => x !== movida)
  return fila < filas[i] ? [movida, ...otras] : [...otras, movida]
}

/** La lista con la imagen `id` cambiada. */
export const cambiarImagen = (imagenes: ImagenEncima[], id: string, cambio: (im: ImagenEncima) => ImagenEncima) =>
  imagenes.map((im) => (im.id === id ? cambio(im) : im))

/** Cómo se llama una imagen en el Editor: su nombre o, sin él, el de su archivo. */
export const nombreDeImagen = (im: Pick<ImagenEncima, 'nombre' | 'src'>) =>
  im.nombre || im.src.slice(im.src.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '')

/** El primer id libre, como el que pone `addMedia` del agente. */
function idNuevo(imagenes: ImagenEncima[]): string {
  let n = 1
  while (imagenes.some((im) => im.id === `img-${n}`)) n++
  return `img-${n}`
}

/** Añade una imagen delante de las que se ven a su hora. `undefined` si ya no caben más. */
function anadir(
  imagenes: ImagenEncima[],
  nueva: Omit<Partial<ImagenEncima>, 'id'>
): { imagenes: ImagenEncima[]; imagen: ImagenEncima } | undefined {
  const [im] = normalizarImagenes([{ ...nueva, id: idNuevo(imagenes) }])
  if (!im || imagenes.length >= TOPE_IMAGENES) return undefined
  const fila = Math.max(im.fila ?? 0, ...imagenes.filter((x) => seSolapan(x, im)).map((x) => x.fila ?? 0))
  const imagen = conCambio(im, { fila })
  return { imagenes: [...imagenes, imagen], imagen }
}

/** Pone una imagen nueva desde el segundo `en`, con lo de por defecto (`normalizarImagenes`), como `addMedia`. */
export const ponerEncima = (imagenes: ImagenEncima[], archivo: { src: string; nombre: string }, en: number) =>
  anadir(imagenes, { ...archivo, desde: en })

/** Duplica la imagen `id`: la copia entra justo después, con todo lo suyo. */
export function duplicarImagen(imagenes: ImagenEncima[], id: string) {
  const im = imagenes.find((x) => x.id === id)
  return im && anadir(imagenes, { ...im, desde: im.hasta, hasta: im.hasta + im.hasta - im.desde })
}
