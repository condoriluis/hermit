import type { ImagenEstudio } from '../../shared/estilos-imagen'
import { rico, useIdioma, useTextos } from './idioma'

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
  const t = useTextos('retoque')
  const idioma = useIdioma()
  const fecha = new Date(imagen.creada)
  if (!Number.isFinite(fecha.getTime())) return null
  const dia = new Intl.DateTimeFormat(idioma, { dateStyle: 'medium' })
  const conHora = new Intl.DateTimeFormat(idioma, { dateStyle: 'medium', timeStyle: 'short' }).format(fecha)
  return (
    <small className="imagen-metadatos" title={imagen.origen ? t.editadaEl(conHora) : t.creadaEl(conHora)}>
      {quien && `${quien} · `}
      {rico(imagen.origen ? t.editada : t.creada, {
        fecha: () => <time dateTime={fecha.toISOString()}>{corta ? dia.format(fecha) : conHora}</time>
      })}
    </small>
  )
}
