/** La categoría por defecto de una pista de `data/musica/` sin asignar en `categorias.json`. */
export const CATEGORIA_GENERAL = 'General'

/** El orden en que se enseñan las categorías de la biblioteca (las demás, al final por nombre). */
export const ORDEN_CATEGORIAS = ['Enérgica', 'De fondo', 'Neutra', 'Cinemática', CATEGORIA_GENERAL]

/** El peso de una categoría en ese orden: las que no están, detrás de todas. */
export const pesoCategoria = (c: string) => {
  const i = ORDEN_CATEGORIAS.indexOf(c)
  return i === -1 ? ORDEN_CATEGORIAS.length : i
}
