import { type ReactNode, useState } from 'react'
import { Dialogo } from './Dialogo'
import { Icono } from './Iconos'

/** La URL con la que el servidor sirve una imagen adjunta (`data/attachments`). */
export function imageUrl(path: string): string {
  return `/api/attachments/${encodeURIComponent(path.split(/[\\/]/).pop() ?? '')}`
}

/** Una imagen adjunta: su ruta en el disco y de dónde se dibuja. */
export interface Attached {
  path: string
  src: string
}

/**
 * Algo a pantalla completa. Es un diálogo como los demás (`Dialogo.tsx`): Escape es suyo, y al cerrarlo el foco vuelve a
 * quien lo abrió. Un clic lo cierra, salvo en lo que lo pare (un video con sus controles).
 */
export function Ampliada({
  titulo = 'Imagen ampliada',
  onCerrar,
  children
}: {
  titulo?: string
  onCerrar(): void
  children: ReactNode
}) {
  return (
    <Dialogo titulo={titulo} clase="ampliada" onCerrar={onCerrar}>
      <div className="lightbox" onClick={onCerrar}>
        {children}
        {/* Su clic llega al fondo, que cierra. Enter apretado al abrir no la cierra en el acto. */}
        <button
          type="button"
          className="lightbox-x"
          aria-label="Cerrar"
          autoFocus
          onKeyDown={(e) => e.repeat && e.preventDefault()}
        >
          <Icono de="cerrar" />
        </button>
      </div>
    </Dialogo>
  )
}

/** Las miniaturas de las imágenes adjuntas, como en T3 Code. Clic la amplía; con `onRemove`, la × la quita. */
export function Thumbs({ images, onRemove }: { images: Attached[]; onRemove?(image: Attached): void }) {
  const [open, setOpen] = useState<string | null>(null)
  /** Cuál es, si hay varias. */
  const cual = (i: number) => `la imagen${images.length > 1 ? ` ${i + 1} de ${images.length}` : ''}`

  if (!images.length) return null
  return (
    <div className="thumbs">
      {images.map((image, i) => (
        <div key={image.path} className="thumb">
          <button type="button" onClick={() => setOpen(image.src)} title="Ampliar" aria-label={`Ampliar ${cual(i)}`}>
            <img src={image.src} alt="" />
          </button>
          {onRemove && (
            <button
              type="button"
              className="thumb-x"
              title="Quitar"
              aria-label={`Quitar ${cual(i)}`}
              onClick={() => onRemove(image)}
            >
              <Icono de="cerrar" />
            </button>
          )}
        </div>
      ))}
      {open && (
        <Ampliada onCerrar={() => setOpen(null)}>
          <img src={open} alt="" />
        </Ampliada>
      )}
    </div>
  )
}
