import { type ReactNode, useEffect, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { createPortal } from 'react-dom'
import type { ConexionYoutube } from '../../shared/youtube'
import { api } from './api'
import { rico, useIdioma, useTextos } from './idioma'
import { Logo } from './Logos'
import { FotoCuenta } from './Redes'
import { textos } from './textos'
import { RevisionYoutube } from './YoutubeProgramar'
import './Youtube.css'

/** Una marca de los textos que abre una página de Google aparte. */
const enlaceA = (href: string) => (dentro: ReactNode) => (
  <a href={href} target="_blank" rel="noreferrer">
    {dentro}
  </a>
)

/** YouTube: la conexión OAuth en Opciones y el acceso a la revisión desde Entrega y las galerías. */
export function YoutubeOpciones() {
  const t = useTextos('youtube')
  const lengua = useIdioma()
  const [conexion, setConexion] = useState<ConexionYoutube | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [enlace, setEnlace] = useState('')
  const fichero = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let vivo = true
    const mirar = () =>
      api<ConexionYoutube>('/api/youtube').then(
        (c) => {
          if (vivo) setConexion(c)
        },
        (e) => {
          if (vivo) setError(e.message)
        }
      )
    mirar()
    return () => {
      vivo = false
    }
    // Lo que falló de la conexión llega dicho: al cambiar de idioma se pide otra vez.
  }, [lengua])
  // La foto del canal puede llegar después de conectar: se mira despacio siempre, no solo mientras se conecta.
  useEffect(() => {
    const t = setInterval(
      () =>
        api<ConexionYoutube>('/api/youtube').then(
          (c) => setConexion(c),
          () => {}
        ),
      30000
    )
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (!conexion?.conectando) return
    let vivo = true
    const t = setInterval(
      () =>
        api<ConexionYoutube>('/api/youtube').then(
          (c) => {
            if (vivo) setConexion(c)
          },
          (e) => {
            if (vivo) setError(e.message)
          }
        ),
      3000
    )
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [conexion?.conectando])
  async function importar(file?: File) {
    if (!file) return
    setError('')
    setOcupado(true)
    try {
      if (file.size > 64_000) throw new Error(textos('youtube').jsonGrande)
      const cliente = JSON.parse(await file.text())
      setConexion(await api<ConexionYoutube>('/api/youtube/cliente', { cliente }))
      setEnlace('')
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado(false)
      if (fichero.current) fichero.current.value = ''
    }
  }
  async function conectar() {
    // Abre la pestaña en el clic para que el navegador no bloquee la autorización como ventana emergente.
    const ventana = window.open('about:blank', '_blank')
    if (ventana) ventana.opener = null
    setOcupado(true)
    setError('')
    try {
      const r = await api<{ url: string }>('/api/youtube/conectar', {})
      setEnlace(r.url)
      if (ventana) ventana.location.href = r.url
      setConexion(await api<ConexionYoutube>('/api/youtube'))
    } catch (e) {
      ventana?.close()
      setError(mensaje(e))
    } finally {
      setOcupado(false)
    }
  }
  async function desconectar() {
    setOcupado(true)
    setError('')
    try {
      setConexion(await api<ConexionYoutube>('/api/youtube/desconectar', {}))
      setEnlace('')
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado(false)
    }
  }
  return (
    <div className="item" id="youtube-canal">
      <div className="fila">
        {conexion?.cuenta?.foto ? (
          <FotoCuenta src={conexion.cuenta.foto} de="youtube" />
        ) : (
          <Logo de="youtube" nombre="YouTube" />
        )}
        <div className="fila-nombre">
          <strong>{t.videosLargos}</strong>
          <span>{t.tuCanal}</span>
          <button className={`resumen ${abierto ? 'on' : ''}`} onClick={() => setAbierto(!abierto)}>
            {t.conexionYAyuda}
          </button>
        </div>
        <span className={`estado ${conexion?.conectando ? 'moviendo' : conexion?.cuenta ? '' : 'apagado'}`}>
          {conexion?.conectando ? t.esperandoGoogle : (conexion?.cuenta?.nombre ?? t.sinConectar)}
        </span>
        {conexion?.cliente ? (
          <button className="boton" disabled={ocupado} onClick={conectar}>
            {conexion.cuenta ? (conexion.programar ? t.cambiarCanal : t.autorizarProgramacion) : t.conectarCanal}
          </button>
        ) : (
          <button className="primary" disabled={ocupado || !conexion} onClick={() => setAbierto(true)}>
            {t.configurar}
          </button>
        )}
      </div>
      {abierto && (
        <div className="fila-extra">
          <p>{t.tuApp}</p>
          <ol className="youtube-pasos">
            <li>
              {rico(t.pasoProyecto, {
                proyecto: enlaceA('https://console.cloud.google.com/projectcreate'),
                api: enlaceA('https://console.cloud.google.com/apis/library/youtube.googleapis.com')
              })}
            </li>
            <li>{rico(t.pasoApp, { plataforma: enlaceA('https://console.cloud.google.com/auth/overview') })}</li>
            <li>{rico(t.pasoPublico, { publico: enlaceA('https://console.cloud.google.com/auth/audience') })}</li>
            <li>
              {rico(t.pasoCliente, { clientes: enlaceA('https://console.cloud.google.com/auth/clients/create') })}
            </li>
            <li>{t.pasoConectar}</li>
          </ol>
          <div className="opcion-fila">
            <input
              ref={fichero}
              type="file"
              accept=".json,application/json"
              hidden
              aria-label={t.credenciales}
              onChange={(e) => importar(e.target.files?.[0])}
            />
            <button
              className="boton"
              disabled={ocupado || conexion?.conectando}
              onClick={() => fichero.current?.click()}
            >
              {conexion?.cliente ? t.cambiarJson : t.importarJson}
            </button>
            {conexion?.cuenta && (
              <button className="ghost" disabled={ocupado} onClick={desconectar}>
                {t.desconectar}
              </button>
            )}
          </div>
          {conexion?.conectando && enlace && (
            <a href={enlace} target="_blank" rel="noreferrer">
              {t.continuarEnGoogle}
            </a>
          )}
        </div>
      )}
      {(error || conexion?.error) && <p className="fila-extra bad small">{error || conexion?.error}</p>}
      {conexion?.cuenta && !conexion.programar && <p className="fila-extra small">{t.faltaAutorizar}</p>}
    </div>
  )
}

type VideoYoutube = { cardId: string; ruta: string; titulo: string }

export function YoutubeBoton({
  video,
  disabled,
  chico,
  nombre
}: {
  video: VideoYoutube
  disabled?: boolean
  chico?: boolean
  nombre?: string
}) {
  const t = useTextos('youtube')
  const [abierto, setAbierto] = useState(false)
  return (
    <>
      <button
        type="button"
        className={chico ? 'youtube-boton' : 'final-boton'}
        title={video.ruta}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation()
          setAbierto(true)
        }}
      >
        {nombre ? t.revisarUno(nombre) : t.revisar}
      </button>
      {abierto &&
        createPortal(
          <RevisionYoutube cardId={video.cardId} ruta={video.ruta} cerrar={() => setAbierto(false)} />,
          document.body
        )}
    </>
  )
}
