import type { ImagenEstudio } from '../../shared/estilos-imagen'
import { IDIOMA } from '../../shared/idioma'

const fechaLarga = new Intl.DateTimeFormat(IDIOMA, { dateStyle: 'medium', timeStyle: 'short' })
const fechaCorta = new Intl.DateTimeFormat(IDIOMA, { dateStyle: 'medium' })

/**
 * «Creada» o «Editada» y su fecha. Con `quien` (el modelo, o el estilo que la hizo) va delante: «Modelo · Creada 21 nov
 * 2026». `corta` deja solo el día, para la tarjeta de la galería; la hora queda en su ayuda.
 */
export function MetadatosImagen({
  imagen,
  quien,
  corta = false
}: {
  imagen: Pick<ImagenEstudio, 'creada' | 'origen'>
  quien?: string
  corta?: boolean
}) {
  const fecha = new Date(imagen.creada)
  if (!Number.isFinite(fecha.getTime())) return null
  const accion = imagen.origen ? 'Editada' : 'Creada'
  return (
    <small className="imagen-metadatos" title={`${accion} el ${fechaLarga.format(fecha)}`}>
      {quien && `${quien} · `}
      {accion} <time dateTime={fecha.toISOString()}>{(corta ? fechaCorta : fechaLarga).format(fecha)}</time>
    </small>
  )
}
