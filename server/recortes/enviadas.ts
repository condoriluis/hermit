import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ImagenEnviada } from '../../shared/recortes.ts'
import { guardar } from '../disco.ts'
import { textos } from '../textos/index.ts'

/**
 * Las imágenes que la persona mandó a un video con «Usar en video», desde la biblioteca de Imágenes: las que el panel
 * Medios enseña en «De este video». La copia es la de siempre (`imagenes/medio-<hash>.ext`, `copiarImagenAlProyecto`);
 * aquí solo se recuerda cuáles se mandaron y con qué nombre, en `imagenes/enviadas.json` del proyecto: archivo → nombre y
 * cuándo. Va aparte de `recortes.json`, que el Editor guarda entero, con su huella y su deshacer.
 *
 * Mientras una esté apuntada, la limpieza al abrir (`limpiarCopias`) no borra su copia, la use la línea o no. Si el
 * archivo no se lee, cuentan como mandadas todas las copias que hay: no se borra ni se deja de enseñar ninguna.
 */

/** La carpeta de las fotos dentro del proyecto. */
export const CARPETA_IMAGENES = 'imagenes'
/** Las copias de la biblioteca en `imagenes/`: `medio-` y 16 cifras hexadecimales del contenido. */
export const PATRON_COPIA_IMAGEN = /^medio-[0-9a-f]{16}\.(png|jpe?g|webp)$/i

type Apuntadas = Record<string, { nombre: string; t: number }>

const listaDe = (proyecto: string) => join(proyecto, CARPETA_IMAGENES, 'enviadas.json')

/** Las apuntadas, por el nombre de su copia. */
export function leerEnviadas(proyecto: string): Apuntadas {
  try {
    const datos: unknown = JSON.parse(readFileSync(listaDe(proyecto), 'utf8'))
    // texto-fijo: nadie lo lee, lo atrapa el `catch` de abajo
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new Error('no es una lista')
    return Object.fromEntries(
      Object.entries(datos as Record<string, { nombre?: unknown; t?: unknown } | null>)
        .filter(([archivo]) => PATRON_COPIA_IMAGEN.test(archivo))
        .map(([archivo, v]) => [
          archivo,
          {
            nombre: typeof v?.nombre === 'string' ? v.nombre : textos('exportar').imagen,
            t: typeof v?.t === 'number' ? v.t : 0
          }
        ])
    )
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {}
    try {
      const copias = readdirSync(join(proyecto, CARPETA_IMAGENES)).filter((f) => PATRON_COPIA_IMAGEN.test(f))
      return Object.fromEntries(copias.map((f) => [f, { nombre: textos('exportar').imagen, t: 0 }]))
    } catch {
      return {}
    }
  }
}

const escribir = (proyecto: string, apuntadas: Apuntadas) => {
  mkdirSync(join(proyecto, CARPETA_IMAGENES), { recursive: true })
  guardar(listaDe(proyecto), `${JSON.stringify(apuntadas, null, 2)}\n`)
}

/** Las que se pueden usar, de la última mandada a la primera. Una sin su copia no sale. */
export const imagenesEnviadas = (proyecto: string): ImagenEnviada[] =>
  Object.entries(leerEnviadas(proyecto))
    .filter(([archivo]) => existsSync(join(proyecto, CARPETA_IMAGENES, archivo)))
    .sort(([, a], [, b]) => b.t - a.t)
    .map(([archivo, { nombre }]) => ({ nombre, src: `${CARPETA_IMAGENES}/${archivo}` }))

/** Apunta una copia ya hecha. Dice si es nueva: una que ya estaba conserva su sitio y toma el nombre de ahora. */
export function apuntarEnviada(proyecto: string, archivo: string, nombre: string): boolean {
  const apuntadas = leerEnviadas(proyecto)
  const antes = apuntadas[archivo]
  escribir(proyecto, { ...apuntadas, [archivo]: { nombre, t: antes?.t ?? Date.now() } })
  return !antes
}

/**
 * La quita de «De este video». Su copia se queda: la línea o el deshacer pueden estar usándola, y la limpieza la borra
 * al abrir el proyecto si ya nadie la usa. `false` si no estaba.
 */
export function quitarEnviada(proyecto: string, src: string): boolean {
  const apuntadas = leerEnviadas(proyecto)
  const archivo = src.startsWith(`${CARPETA_IMAGENES}/`) ? src.slice(CARPETA_IMAGENES.length + 1) : ''
  if (!Object.hasOwn(apuntadas, archivo)) return false
  delete apuntadas[archivo]
  escribir(proyecto, apuntadas)
  return true
}
