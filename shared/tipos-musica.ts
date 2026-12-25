import { idioma } from './idioma.ts'
import { textos } from './textos/index.ts'

/** La categoría por defecto de una pista de `data/musica/` sin asignar en `categorias.json`. */
export const CATEGORIA_GENERAL = 'General'

/**
 * El orden en que se enseñan las categorías de la biblioteca (las demás, al final por nombre). Son las palabras que se
 * guardan, en cualquier idioma: cómo se enseñan lo dice `nombreCategoria`.
 */
export const ORDEN_CATEGORIAS = ['Enérgica', 'De fondo', 'Neutra', 'Cinemática', CATEGORIA_GENERAL]

/** El peso de una categoría en ese orden: las que no están, detrás de todas. */
export const pesoCategoria = (c: string) => {
  const i = ORDEN_CATEGORIAS.indexOf(c)
  return i === -1 ? ORDEN_CATEGORIAS.length : i
}

/** Cómo se enseña una categoría en el idioma de ahora. La que escribió la persona sale tal cual. */
export const nombreCategoria = (c: string): string => {
  const nombres: Record<string, string> = textos('medios').categorias
  return Object.hasOwn(nombres, c) ? nombres[c] : c
}

/** Y al revés: la que se guarda para lo que se eligió o se escribió. */
export const categoriaPorNombre = (nombre: string): string =>
  ORDEN_CATEGORIAS.find((c) => nombreCategoria(c) === nombre) ?? nombre

/** El orden de las categorías al enseñarlas: las de siempre primero, luego por el nombre que se ve. */
export const ordenCategoria = (a: string, b: string) =>
  pesoCategoria(a) - pesoCategoria(b) || nombreCategoria(a).localeCompare(nombreCategoria(b), idioma())
