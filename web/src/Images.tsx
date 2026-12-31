import { type ReactNode, useState } from 'react'
import { Dialogo } from './Dialogo'
import { Icono } from './Iconos'
import { useTextos } from './idioma'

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
export function Ampliada({ titulo, onCerrar, children }: { titulo?: string; onCerrar(): void; children: ReactNode }) {
  const t = useTextos('marco')
  const base = useTextos('base')
  return (
    <Dialogo titulo={titulo ?? t.imagenAmpliada} clase="ampliada" onCerrar={onCerrar}>
      <div className="lightbox" onClick={onCerrar}>
        {children}
        {/* Su clic llega al fondo, que cierra. Enter apretado al abrir no la cierra en el acto. */}
        <button
          type="button"
          className="lightbox-x"
          aria-label={base.cerrar}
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
  const t = useTextos('marco')
  const base = useTextos('base')
  const [open, setOpen] = useState<string | null>(null)

  if (!images.length) return null
  return (
    <div className="thumbs">
      {images.map((image, i) => (
        <div key={image.path} className="thumb">
          <button
            type="button"
            onClick={() => setOpen(image.src)}
            title={t.ampliar}
            aria-label={t.ampliarImagen(i + 1, images.length)}
          >
            <img src={image.src} alt="" />
          </button>
          {onRemove && (
            <button
              type="button"
              className="thumb-x"
              title={base.quitar}
              aria-label={t.quitarImagen(i + 1, images.length)}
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
