import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { mensaje } from '../../shared/errores.ts'
import type { VideoParaImagen } from '../../shared/recortes'
import { api } from './api'
import { detalleDeVideo, enlaceAlEditor, filtrarVideos, nombreDeVideo } from './biblioteca-imagenes'
import { Icono } from './Iconos'
import './UsarEnVideo.css'

/** Cuántos videos se dibujan: con más, se busca. */
const A_LA_VISTA = 50
/** Desde cuántos videos sale la búsqueda. */
const CON_BUSQUEDA = 8

/**
 * «Usar en video», desde la tarjeta o el visor de la biblioteca de Imágenes: se elige uno de los videos que se abren en
 * el Editor (el más reciente arriba) y la imagen se copia a él (`POST /api/recortes/enviadas`). Queda en Medios ›
 * Imágenes, en «De este video»; en la línea de tiempo no se pone nada. Después ofrece abrirlo ahí. Sin videos, dice cómo
 * empezar uno.
 *
 * Es un modal como `Confirm`: Esc o un clic fuera lo cierran, Tab da la vuelta dentro y al cerrarse el foco vuelve a
 * donde estaba.
 */
export function UsarEnVideo(props: {
  imagen: { origen: 'estudio' | 'chat'; id: string; titulo: string }
  /** Va a otra página de la app, por su hash. */
  onIr(hash: string): void
  onClose(): void
}) {
  const [videos, setVideos] = useState<VideoParaImagen[] | null>(null)
  const [elegido, setElegido] = useState<VideoParaImagen>()
  const [busca, setBusca] = useState('')
  const [copiando, setCopiando] = useState(false)
  const [error, setError] = useState('')
  const [listo, setListo] = useState<{ yaEstaba: boolean }>()
  const caja = useRef<HTMLFormElement>(null)
  const idTitulo = useId()

  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    caja.current?.focus({ preventScroll: true })
    let vivo = true
    api<{ videos: VideoParaImagen[] }>('/api/recortes/enviadas/videos').then(
      (r) => {
        if (!vivo) return
        setVideos(r.videos)
        setElegido(r.videos[0])
      },
      (e) => vivo && setError(mensaje(e))
    )
    return () => {
      vivo = false
      antes?.focus?.({ preventScroll: true })
    }
  }, [])
  // El foco, a lo que toca en cada paso: el video elegido, «Crear un video» o «Abrir en el Editor». Tras un error, el
  // botón que lo tenía estuvo apagado mientras se copiaba y lo perdió.
  useEffect(() => {
    if ((videos || listo) && !copiando)
      caja.current
        ?.querySelector<HTMLElement>('input[type=radio]:checked, button.primary')
        ?.focus({ preventScroll: true })
  }, [videos, listo, copiando])

  const cerrar = () => !copiando && props.onClose()
  function tecla(e: KeyboardEvent) {
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      return cerrar()
    }
    if (e.key !== 'Tab') return
    const hay = [
      ...(caja.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not([type=radio]), input[type=radio]:checked'
      ) ?? [])
    ]
    const i = hay.indexOf(document.activeElement as HTMLElement)
    const j = e.shiftKey ? (i <= 0 ? hay.length - 1 : i - 1) : (i + 1) % hay.length
    e.preventDefault()
    hay[j]?.focus()
  }

  async function copiar() {
    if (!elegido || copiando) return
    setCopiando(true)
    setError('')
    try {
      const { sesion, video } = elegido
      const { origen, id } = props.imagen
      setListo(await api<{ yaEstaba: boolean }>('/api/recortes/enviadas', { sesion, video, origen, id }))
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setCopiando(false)
    }
  }
  const alEnviar = () => {
    if (listo && elegido) props.onIr(enlaceAlEditor(elegido))
    else if (videos && !videos.length) props.onIr('/new/video-manual')
    else void copiar()
  }

  const encontrados = filtrarVideos(videos ?? [], busca)
  const visibles = encontrados.slice(0, A_LA_VISTA)
  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: el fondo cierra al hacer clic; con el teclado, Esc hace lo mismo
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && cerrar()} onKeyDown={tecla}>
      <form
        ref={caja}
        className="modal usar-video"
        role="dialog"
        aria-modal
        aria-labelledby={idTitulo}
        tabIndex={-1}
        onSubmit={(e) => {
          e.preventDefault()
          alEnviar()
        }}
      >
        <h2 id={idTitulo}>{listo ? 'Lista en tu video' : 'Usar en video'}</h2>
        <div className="modal-body">
          {listo && elegido ? (
            <p role="status">
              «{props.imagen.titulo}» {listo.yaEstaba ? 'ya estaba en' : 'está en'} «{nombreDeVideo(elegido)}»: en el
              Editor, en Medios › Imágenes, «De este video». Desde ahí la pones donde quieras.
            </p>
          ) : !videos ? (
            !error && <p>Buscando tus videos…</p>
          ) : !videos.length ? (
            <p>
              Aún no tienes ningún video que se abra en el Editor. Crea uno con «Video manual», o pídeselo a un estilo
              de video, y vuelve a usar esta imagen.
            </p>
          ) : (
            <>
              <p>La imagen se copia al video que elijas. La tuya se queda igual en tu biblioteca.</p>
              {videos.length > CON_BUSQUEDA && (
                <input
                  type="search"
                  className="usar-video-busca"
                  placeholder="Buscar video"
                  aria-label="Buscar video"
                  value={busca}
                  onChange={(e) => {
                    const quedan = filtrarVideos(videos, e.currentTarget.value).slice(0, A_LA_VISTA)
                    setBusca(e.currentTarget.value)
                    // Siempre hay uno elegido entre los que se ven: Intro copia y Tab llega a la lista.
                    if (!elegido || !quedan.includes(elegido)) setElegido(quedan[0])
                  }}
                />
              )}
              <div className="usar-video-lista" role="radiogroup" aria-label="Videos, del más reciente al más antiguo">
                {visibles.map((v) => (
                  <label key={`${v.sesion}/${v.video ?? ''}`} className={v === elegido ? 'on' : ''}>
                    <input
                      type="radio"
                      name="video"
                      checked={v === elegido}
                      onChange={() => !copiando && setElegido(v)}
                    />
                    <span>
                      <b>{nombreDeVideo(v)}</b>
                      <small>{detalleDeVideo(v)}</small>
                    </span>
                    {v === elegido && <Icono de="palomita" />}
                  </label>
                ))}
              </div>
              {!visibles.length && <p>Ningún video coincide con «{busca.trim()}».</p>}
              {encontrados.length > visibles.length && (
                <p>Se ven los {A_LA_VISTA} más recientes: busca los demás por su nombre.</p>
              )}
              {elegido?.exportando && (
                <p>Este video se está exportando: la imagen se copia y no cambia lo que ya se exporta.</p>
              )}
            </>
          )}
        </div>
        {error && (
          <p className="bad small" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="ghost" disabled={copiando} onClick={cerrar}>
            {listo ? 'Cerrar' : 'Cancelar'}
          </button>
          <button type="submit" className="primary" disabled={copiando || !videos || (!!videos.length && !elegido)}>
            {listo
              ? 'Abrir en el Editor'
              : videos && !videos.length
                ? 'Crear un video'
                : copiando
                  ? 'Copiando…'
                  : 'Copiar al video'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  )
}
