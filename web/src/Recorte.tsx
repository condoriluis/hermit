import { type ComponentProps, useState } from 'react'
import { quitarMagenta, rodea } from './magenta'

/** Lo más que mide el lienzo: nítido ampliado, sin que un dibujo de 7500 px trabe la pantalla. */
const LADO = 1600
/** Para saber qué rodea al dibujo basta con verlo pequeño: por aquí pasan todas las imágenes del chat. */
const LADO_DE_MUESTRA = 200

/** La imagen en un lienzo que mide como mucho `lado`. */
function enLienzo(img: HTMLImageElement, lado: number) {
  const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight))
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.max(1, Math.round(img.naturalWidth * escala))
  lienzo.height = Math.max(1, Math.round(img.naturalHeight * escala))
  const cx = lienzo.getContext('2d', { willReadFrequently: true })
  if (!cx) return
  cx.drawImage(img, 0, 0, lienzo.width, lienzo.height)
  return { lienzo, cx, puntos: cx.getImageData(0, 0, lienzo.width, lienzo.height) }
}

/** Lo que se enseña de una imagen ya cargada, y si es un recorte. Solo se rehace la que trae el fondo magenta. */
function mirar(img: HTMLImageElement): { src: string; recorte: boolean } {
  const muestra = enLienzo(img, LADO_DE_MUESTRA)
  const que = muestra ? rodea(muestra.puntos.data, muestra.lienzo.width, muestra.lienzo.height) : 'dibujo'
  const grande = que === 'magenta' && enLienzo(img, LADO)
  if (!grande) return { src: img.src, recorte: que === 'nada' }
  const { lienzo, cx, puntos } = grande
  quitarMagenta(puntos.data, lienzo.width, lienzo.height)
  cx.putImageData(puntos, 0, 0)
  return { src: lienzo.toDataURL(), recorte: true }
}

/**
 * Una imagen que puede ser un dibujo para recortar: su fondo magenta no se ve nunca, ni mientras carga. Un recorte lleva
 * la clase `recorte` (entero y sobre el panel); lo demás se ve como cualquier imagen.
 */
export function Recorte({ src, className = '', ...resto }: ComponentProps<'img'> & { src: string }) {
  const [vista, setVista] = useState<{ de: string; src: string; recorte: boolean } | null>(null)
  const lista = vista?.de === src ? vista : null
  return (
    // biome-ignore lint/a11y/useAltText: su `alt` viene en `resto`, y el tipo de quien lo usa lo lleva.
    <img
      {...resto}
      src={lista?.src ?? src}
      className={`${className}${lista?.recorte ? ' recorte' : ''}`.trim() || undefined}
      style={lista ? undefined : { visibility: 'hidden' }}
      onLoad={(e) => {
        if (!lista) setVista({ de: src, ...mirar(e.currentTarget) })
      }}
    />
  )
}
