import { useEffect, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { deTipo, type ImagenHecha, type PiezasDeTodos } from '../../shared/types'
import { api } from './api'
import { Dialogo } from './Dialogo'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import { urlPieza } from './archivos'

/**
 * «De Mis imágenes»: el selector del compositor para adjuntar una imagen que ya está en la galería. Al elegirla, el
 * servidor la copia a `data/attachments` (`POST /api/piezas/adjuntar`) y el compositor la trata como una subida más:
 * viaja como `Imagen adjunta:` y se ve en miniatura. Solo imágenes — el servidor vuelve a comprobar que la ruta es una
 * pieza terminada, así que ninguna otra del disco entra. Con `onElegir`, quien lo abre recibe la ruta y hace lo suyo (el
 * Editor, para ponerla en lugar de una foto del estilo), y `ayuda` dice para qué es.
 */
export function ElegirImagen({
  onCerrar,
  onAdjuntar,
  onElegir,
  ayuda
}: {
  onCerrar(): void
  onAdjuntar?(p: { path: string; nombre: string; bytes: number }): void
  onElegir?(ruta: string): Promise<void>
  ayuda?: string
}) {
  const { elegirImagen: t, cerrarEsc } = useTextos('marco')
  const base = useTextos('base')
  const [imagenes, setImagenes] = useState<ImagenHecha[] | null>(null)
  const [error, setError] = useState('')
  const [yendo, setYendo] = useState('')

  useEffect(() => {
    api<PiezasDeTodos>('/api/piezas')
      .then((d) => setImagenes(deTipo(d.piezas, 'imagen')))
      .catch((e) => setError(mensaje(e)))
  }, [])

  async function elegir(i: ImagenHecha) {
    if (yendo) return
    setYendo(i.ruta)
    setError('')
    try {
      if (onElegir) return await onElegir(i.ruta)
      const r = await api<{ path: string; size: number }>('/api/piezas/adjuntar', { ruta: i.ruta })
      onAdjuntar?.({ path: r.path, nombre: i.titulo, bytes: r.size })
    } catch (e) {
      setError(mensaje(e))
      setYendo('')
    }
  }

  const src = (i: ImagenHecha) => urlPieza(i.ruta, { t: Math.round(i.t) })

  return (
    <Dialogo titulo={t.titulo} clase="elegir-img" onCerrar={onCerrar}>
      <header className="elegir-img-head">
        <div>
          <h2>{t.titulo}</h2>
          <p className="muted small">{ayuda ?? t.ayuda}</p>
        </div>
        <button className="elegir-cerrar" title={cerrarEsc} aria-label={base.cerrar} onClick={onCerrar}>
          <Icono de="cerrar" />
        </button>
      </header>
      {error && <p className="bad small elegir-img-error">{error}</p>}
      {!imagenes ? (
        !error && (
          <div className="elegir-img-rejilla">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="elegir-img-tile esqueleto" />
            ))}
          </div>
        )
      ) : !imagenes.length ? (
        <p className="elegir-img-vacio">{t.vacio}</p>
      ) : (
        <div className="elegir-img-rejilla">
          {imagenes.map((i) => (
            <button
              key={i.ruta}
              className={`elegir-img-tile${yendo === i.ruta ? ' yendo' : ''}`}
              disabled={!!yendo}
              title={i.titulo}
              onClick={() => elegir(i)}
            >
              <span className="elegir-img-marco">
                <img src={src(i)} alt="" loading="lazy" />
              </span>
              <span className="elegir-img-nombre">{i.titulo}</span>
            </button>
          ))}
        </div>
      )}
    </Dialogo>
  )
}
