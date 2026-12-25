import { useEffect, useId, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { VideoParaImagen } from '../../shared/recortes'
import { api } from './api'
import { detalleDeVideo, enlaceAlEditor, filtrarVideos, nombreDeVideo } from './biblioteca-imagenes'
import { Dialogo } from './Dialogo'
import { Icono } from './Iconos'
import './UsarEnVideo.css'

/** Sin nombre puesto, el título es el prompt entero: empujaba fuera de la vista a dónde fue la imagen. */
const corto = (n: string) => (n.length > 80 ? `${n.slice(0, 79)}…` : n)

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
 * Es un diálogo como los demás (`Dialogo.tsx`); mientras copia no se cierra.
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
  const formulario = useRef<HTMLFormElement>(null)
  const seguir = useRef<HTMLButtonElement>(null)
  const idFormulario = useId()

  useEffect(() => {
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
    }
  }, [])
  // El foco, a lo que toca en cada paso: el video elegido, «Crear un video» o «Abrir en el Editor». Tras un error, el
  // botón que lo tenía estuvo apagado mientras se copiaba y lo perdió.
  useEffect(() => {
    if ((!videos && !listo) || copiando) return
    const elegida = formulario.current?.querySelector<HTMLElement>('input[type=radio]:checked')
    ;(elegida ?? seguir.current)?.focus()
  }, [videos, listo, copiando])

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
  return (
    <Dialogo
      titulo={listo ? 'Lista en tu video' : 'Usar en video'}
      clase="usar-video"
      ocupado={copiando}
      onCerrar={props.onClose}
      aviso={
        error && (
          <p className="bad small" role="alert">
            {error}
          </p>
        )
      }
      pie={
        <>
          <button type="button" className="ghost" disabled={copiando} onClick={props.onClose}>
            {listo ? 'Cerrar' : 'Cancelar'}
          </button>
          <button
            ref={seguir}
            type="submit"
            form={idFormulario}
            className="primary"
            disabled={copiando || !videos || (!!videos.length && !elegido)}
          >
            {listo
              ? 'Abrir en el Editor'
              : videos && !videos.length
                ? 'Crear un video'
                : copiando
                  ? 'Copiando…'
                  : 'Copiar al video'}
          </button>
        </>
      }
    >
      <form
        ref={formulario}
        id={idFormulario}
        onSubmit={(e) => {
          e.preventDefault()
          alEnviar()
        }}
      >
        {listo && elegido ? (
          <p role="status">
            «{corto(props.imagen.titulo)}» {listo.yaEstaba ? 'ya estaba en' : 'está en'} «{nombreDeVideo(elegido)}»: en
            el Editor, en Medios › Imágenes, «De este video». Desde ahí la pones donde quieras.
          </p>
        ) : !videos ? (
          !error && <p>Buscando tus videos…</p>
        ) : !videos.length ? (
          <p>
            Aún no tienes ningún video que se abra en el Editor. Crea uno con «Video manual», o pídeselo a un estilo de
            video, y vuelve a usar esta imagen.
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
      </form>
    </Dialogo>
  )
}
